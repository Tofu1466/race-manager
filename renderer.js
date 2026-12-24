/**
 * 2D Top-Down Diorama Renderer (ES-Modul, HTML5 Canvas)
 *
 * Zeichnet das Strecken-Template aus `maps/monaco.js` (sowie kompatible
 * künftige Strecken wie `maps/spa.js`) inklusive Live-State aus `engine.js`.
 *
 * Haupt-API:
 * - `createRaceRenderer(canvas, map, options)` / `new MonacoRenderer(canvas, map, options)`
 * - `renderer.render(snapshot, dtSeconds)`
 * - `renderer.setCameraMode('overview' | 'follow')`
 * - `renderer.toggleFollowPlayer()`
 * - `renderer.setShowLabels(bool)`
 * - `renderer.resize()`
 * - `renderer.destroy()`
 */

import {
  getTrackGeometry,
  isProgressInRange,
  normalizeProgress,
} from './maps/monaco.js';
import {
  TYRE_COMPOUNDS,
  TRACK_FLAGS,
  CAR_COLLISION,
  computeRacingLineOffsets,
} from './engine.js';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function normalizeAngleDiff(target, current) {
  let d = target - current;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function tracePolyline(ctx, points, closed = false) {
  if (!points || points.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    ctx.lineTo(points[i].x, points[i].y);
  }
  if (closed) ctx.closePath();
}

/**
 * Berechnet für jeden Spline-Stützpunkt die vorzeichenbehaftete Krümmung,
 * damit rot-weiße Curbs automatisch nur in Kurven gezeichnet werden.
 */
function computeCurvatures(samples) {
  const n = samples.length;
  const curvatures = new Float32Array(n);
  const windowStep = 3;
  for (let i = 0; i < n; i++) {
    const prev = samples[(i - windowStep + n) % n];
    const next = samples[(i + windowStep) % n];
    const da = normalizeAngleDiff(next.angle, prev.angle);
    curvatures[i] = da;
  }
  return curvatures;
}

export class MonacoRenderer {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {object} map - Streckendaten im Format von `maps/monaco.js`
   * @param {object} [options]
   * @param {'overview'|'follow'} [options.cameraMode='overview']
   * @param {boolean} [options.showLabels=true]
   * @param {boolean} [options.autoResize=true]
   */
  constructor(canvas, map, options = {}) {
    if (!canvas) {
      throw new Error('MonacoRenderer benötigt ein gültiges HTMLCanvasElement.');
    }
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.map = map;
    this.worldWidth = map.worldSize?.width ?? 1600;
    this.worldHeight = map.worldSize?.height ?? 1000;
    this.geometry = getTrackGeometry(map, {
      trackSamplesPerSegment: 24,
      pitSamplesPerSegment: 20,
    });
    this.curvatures = computeCurvatures(this.geometry.track.samples);
    this.racingLineOffsets = computeRacingLineOffsets(
      this.geometry.track.samples,
      map.trackWidth ?? 44
    );

    // Kamera-Zustand (in Weltkoordinaten)
    this.cameraMode = options.cameraMode === 'follow' ? 'follow' : 'overview';
    this.showLabels = options.showLabels ?? true;
    this.showRacingLineHighlight = options.showRacingLineHighlight ?? false;
    this.previewMode = options.previewMode ?? false;
    this.highlightedDriverId = null;
    this.camera = {
      x: this.worldWidth * 0.5,
      y: this.worldHeight * 0.5,
      zoom: 1,
      isPitZoomActive: false,
      freeMode: false,
    };

    // Viewport-Größe & DPR
    this.viewWidth = 1280;
    this.viewHeight = 720;
    this.dpr = 1;

    // Animations- & Effektzustand
    this.time = 0;
    this.particles = [];
    this.rainDrops = [];
    this.clouds = [];
    this.lastSnapshot = null;
    this.lastPlayerSpeedKmh = 0;
    this._initWeatherPools();

    // Erweitertes Hafenpolygon & echte Küstenlinie (für nahtloses Full-Bleed-Rendering)
    this.coastlinePoints = this._buildCoastlinePoints();
    this.extendedHarborPolygon = this._buildExtendedHarborPolygon();

    // Statisches Diorama auf Offscreen-Canvas vorrendern (für butterweiche 60 FPS)
    this.staticCanvas = null;
    this._buildStaticDiorama();

    // Initiale Größe
    this.resize();
    this._snapCameraToOverview();

    this._onResizeBound = () => this.resize();
    if (options.autoResize !== false && typeof window !== 'undefined') {
      window.addEventListener('resize', this._onResizeBound);
    }
  }

  _initWeatherPools() {
    const rand = seededRand(202605);
    this.rainDrops = Array.from({ length: 190 }, () => ({
      x: rand(),
      y: rand(),
      len: 10 + rand() * 14,
      speed: 0.72 + rand() * 0.55,
      alpha: 0.18 + rand() * 0.25,
    }));

    this.clouds = Array.from({ length: 6 }, (_, i) => ({
      x: rand() * this.worldWidth,
      y: rand() * this.worldHeight,
      rx: 180 + rand() * 170,
      ry: 105 + rand() * 95,
      speed: 14 + rand() * 12,
      phase: i * 1.1,
    }));
  }

  // --- Öffentliche Steuerungs-API ---

  setCameraMode(mode) {
    this.cameraMode = mode === 'follow' ? 'follow' : 'overview';
    this.camera.freeMode = false;
    return this.cameraMode;
  }

  resetCameraToMode(mode = this.cameraMode) {
    this.cameraMode = mode === 'follow' ? 'follow' : 'overview';
    this.camera.freeMode = false;
    return this.cameraMode;
  }

  toggleFollowPlayer() {
    if (this.camera.freeMode) {
      this.camera.freeMode = false;
      return this.cameraMode;
    }
    this.cameraMode = this.cameraMode === 'follow' ? 'overview' : 'follow';
    return this.cameraMode;
  }

  isFreeCamera() {
    return Boolean(this.camera.freeMode);
  }

  _clampFreeCameraCenter() {
    const padX = 280;
    const padY = 240;
    this.camera.x = clamp(this.camera.x, -padX, this.worldWidth + padX);
    this.camera.y = clamp(this.camera.y, -padY, this.worldHeight + padY);
  }

  panByScreenDelta(dx, dy) {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return;
    this.camera.freeMode = true;
    this.camera.isPitZoomActive = false;
    const z = Math.max(0.1, this.camera.zoom);
    this.camera.x -= dx / z;
    this.camera.y -= dy / z;
    this._clampFreeCameraCenter();
  }

  zoomAtScreenPoint(sx, sy, factor) {
    if (!Number.isFinite(factor) || factor <= 0) return this.camera.zoom;
    const overviewZoom = this._getOverviewZoom();
    const minZoom = Math.max(0.20, overviewZoom * 0.65);
    const maxZoom = Math.max(4.5, overviewZoom * 5.2);
    const oldZoom = this.camera.zoom;
    const newZoom = clamp(oldZoom * factor, minZoom, maxZoom);
    if (Math.abs(newZoom - oldZoom) < 1e-5) {
      this.camera.freeMode = true;
      this.camera.isPitZoomActive = false;
      return this.camera.zoom;
    }

    const worldBefore = this.screenToWorld(sx, sy);
    this.camera.zoom = newZoom;
    this.camera.x = worldBefore.x - (sx - this.viewWidth * 0.5) / newZoom;
    this.camera.y = worldBefore.y - (sy - this.viewHeight * 0.5) / newZoom;
    this.camera.freeMode = true;
    this.camera.isPitZoomActive = false;
    this._clampFreeCameraCenter();
    return this.camera.zoom;
  }

  getCameraMode() {
    return this.cameraMode;
  }

  setShowLabels(show) {
    this.showLabels = Boolean(show);
  }

  setShowRacingLineHighlight(show) {
    this.showRacingLineHighlight = Boolean(show);
  }

  setPreviewMode(enabled) {
    this.previewMode = Boolean(enabled);
  }

  setHighlightedDriver(driverId) {
    this.highlightedDriverId = driverId ? String(driverId) : null;
    return this.highlightedDriverId;
  }

  getHighlightedDriver() {
    return this.highlightedDriverId;
  }

  setMap(map) {
    if (!map || !Array.isArray(map.trackPoints) || !Array.isArray(map.pitLanePoints)) {
      throw new Error('MonacoRenderer.setMap benötigt ein gültiges Map-Objekt.');
    }
    this.map = map;
    this.worldWidth = map.worldSize?.width ?? 1600;
    this.worldHeight = map.worldSize?.height ?? 1000;
    this.geometry = getTrackGeometry(map, {
      trackSamplesPerSegment: 24,
      pitSamplesPerSegment: 20,
    });
    this.curvatures = computeCurvatures(this.geometry.track.samples);
    this.racingLineOffsets = computeRacingLineOffsets(
      this.geometry.track.samples,
      map.trackWidth ?? 44
    );
    this.particles = [];
    this.lastPlayerSpeedKmh = 0;
    this.coastlinePoints = this._buildCoastlinePoints();
    this.extendedHarborPolygon = this._buildExtendedHarborPolygon();
    this._frameHarborPoly = [];
    this._frameCoastLine = [];
    this._frameSouthWall = null;
    this._buildStaticDiorama();
    this._snapCameraToOverview();
  }

  resize(explicitWidth, explicitHeight) {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(explicitWidth || rect.width || this.canvas.width || 1280));
    const h = Math.max(1, Math.round(explicitHeight || rect.height || this.canvas.height || 720));
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);

    if (this.viewWidth !== w || this.viewHeight !== h || this.dpr !== dpr) {
      this.viewWidth = w;
      this.viewHeight = h;
      this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
  }

  worldToScreen(wx, wy) {
    return {
      x: (wx - this.camera.x) * this.camera.zoom + this.viewWidth * 0.5,
      y: (wy - this.camera.y) * this.camera.zoom + this.viewHeight * 0.5,
    };
  }

  screenToWorld(sx, sy) {
    return {
      x: (sx - this.viewWidth * 0.5) / this.camera.zoom + this.camera.x,
      y: (sy - this.viewHeight * 0.5) / this.camera.zoom + this.camera.y,
    };
  }

  destroy() {
    if (typeof window !== 'undefined' && this._onResizeBound) {
      window.removeEventListener('resize', this._onResizeBound);
    }
  }

  // --- Haupt-Render-Methode ---

  /**
   * Rendert einen vollständigen Frame des Monaco-Dioramas.
   * @param {object} snapshot - Output von `engine.getSnapshot()`
   * @param {number} [dtSeconds=0.016] - Vergangene Framezeit in Sekunden
   */
  render(snapshot, dtSeconds = 0.016) {
    const dt = clamp(Number(dtSeconds) || 0.016, 0.001, 0.08);
    this.time += dt;
    this.lastSnapshot = snapshot;

    // Auto-Resize bei Container-Wechsel (z. B. Split-Screen / Seitenleiste)
    const rect = this.canvas.getBoundingClientRect();
    if (
      rect.width > 0
      && rect.height > 0
      && (Math.abs(rect.width - this.viewWidth) > 1 || Math.abs(rect.height - this.viewHeight) > 1)
    ) {
      this.resize(rect.width, rect.height);
    }

    const weather = snapshot?.weather ?? { state: 'DRY', wetness: 0, rainIntensity: 0 };
    const ctx = this.ctx;

    // Kamera sanft aktualisieren
    this._updateCamera(snapshot, dt);

    // Partikel (Gischt, Rauch, Funken) erzeugen & fortschreiben
    if (snapshot?.drivers) {
      this._spawnParticles(snapshot, dt);
    }
    this._updateParticles(dt);

    // Viewport-Hintergrund (nahtlose Mittelmeer-Landbasis als Fallback)
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = this.map.palette?.land ?? '#d9d0be';
    ctx.fillRect(0, 0, this.viewWidth, this.viewHeight);

    // Welt-Transformation anwenden
    ctx.save();
    ctx.translate(this.viewWidth * 0.5, this.viewHeight * 0.5);
    ctx.scale(this.camera.zoom, this.camera.zoom);
    ctx.translate(-this.camera.x, -this.camera.y);

    // 0. Unendliches Umland (Land + Höhenlinien + Hafenmeer bis weit über den Viewport hinaus)
    const viewBounds = this._getVisibleWorldBounds(240);
    this._drawInfiniteLand(ctx, viewBounds);
    this._drawExtendedHarbor(ctx, viewBounds);
    this._drawAnimatedHarbor(ctx, weather, viewBounds);
    this._drawCoastlineQuay(ctx);

    // 1. Statisches Diorama (Parks, Stege, Pool, Asphalt, Curbs, Gebäude, Bäume — transparent!)
    if (this.staticCanvas) {
      ctx.drawImage(this.staticCanvas, 0, 0, this.worldWidth, this.worldHeight);
    }

    // 2. Schaukelnde Yachten im Port Hercule
    this._drawYachts(ctx);

    // 3. Dynamische Strecken-Overlays (Nässe-Glanz, DRS-Linie, Boxenstopp-Markierung, Gelbe Flagge)
    this._drawDynamicTrackOverlays(ctx, snapshot, weather);

    // 4. Partikel hinter den Autos (Gischt & Verbremser-Rauch)
    this._drawParticles(ctx, 'behind');

    // 5. Safety Car & 20 F1-Autos (unterhalb des Tunneldachs! In Vorschau optional versteckt)
    if (!this.previewMode) {
      this._drawVehicles(ctx, snapshot);
    }

    // 6. Halbtransparentes Tunneldach (über den Autos, rote Rücklichter scheinen durch!)
    this._drawTunnelRoof(ctx, this.previewMode ? null : snapshot);

    // 7. Funken / Effekte oberhalb
    this._drawParticles(ctx, 'front');

    // 8. Aufrechte Labels ("YOU", optional Kurvennamen)
    if (this.showLabels) {
      this._drawCornerLabels(ctx);
    }
    if (snapshot?.drivers && !this.previewMode) {
      this._drawCarLabels(ctx, snapshot);
    }

    // 9. Sanfte graue Regenwolken-Schatten im Weltkoordinatenraum
    if (weather.wetness > 0.10 || weather.rainIntensity > 0.05) {
      this._drawCloudShadows(ctx, weather);
    }

    ctx.restore();

    // 10. Bildschirm-Wetter-Overlay (Regentropfen, feuchtes Licht, SC-Randimpuls)
    this._drawScreenAtmosphere(ctx, snapshot, weather, dt);
  }

  // --- Kamera-System ---

  _getSafeInsets() {
    // Berücksichtigt angedockte Broadcast-Leisten oben & unten (damit Strecke nie dahinter klemmt)
    const isPortrait = this.viewHeight > this.viewWidth;
    if (isPortrait && this.viewWidth <= 640) {
      return { top: 96, bottom: 132, left: 10, right: 10 };
    }
    if (this.viewHeight <= 520) {
      return { top: 52, bottom: 60, left: 14, right: 14 };
    }
    return {
      top: 58,
      bottom: 72,
      left: 16,
      right: this.viewWidth >= 1040 ? 196 : 16,
    };
  }

  _getOverviewZoom() {
    const insets = this._getSafeInsets();
    const availW = Math.max(120, this.viewWidth - insets.left - insets.right);
    const availH = Math.max(120, this.viewHeight - insets.top - insets.bottom);
    const ob = this.map.overviewBounds;
    const trackSpanW = ob?.spanW ?? 1480;
    const trackSpanH = ob?.spanH ?? 920;
    const zx = availW / trackSpanW;
    const zy = availH / trackSpanH;
    return clamp(Math.min(zx, zy), 0.24, 3.0);
  }

  _getOverviewCenter() {
    const insets = this._getSafeInsets();
    const zoom = this._getOverviewZoom();
    const ob = this.map.overviewBounds;
    const trackCenterX = ob?.centerX ?? 760;
    const trackCenterY = ob?.centerY ?? 485;
    const offsetScreenX = (insets.left - insets.right) * 0.5;
    const offsetScreenY = (insets.top - insets.bottom) * 0.5;
    return {
      x: trackCenterX - offsetScreenX / zoom,
      y: trackCenterY - offsetScreenY / zoom,
    };
  }

  _snapCameraToOverview() {
    const center = this._getOverviewCenter();
    this.camera.x = center.x;
    this.camera.y = center.y;
    this.camera.zoom = this._getOverviewZoom();
    this.camera.freeMode = false;
  }

  _updateCamera(snapshot, dt) {
    if (this.camera.freeMode) {
      this.camera.isPitZoomActive = false;
      return;
    }

    const overviewZoom = this._getOverviewZoom();
    const overviewCenter = this._getOverviewCenter();
    const player = snapshot?.player;

    let targetX = overviewCenter.x;
    let targetY = overviewCenter.y;
    let targetZoom = overviewZoom;
    let smooth = 5.2;

    if (player && (player.inPitBox || player.inPitLane)) {
      // Automatischer, sanfter Kamera-Zoom direkt in die Boxengasse / Boxenstopp-Zone!
      this.camera.isPitZoomActive = true;
      const pitStopSample = this.geometry.pitLane.sampleAtProgress(
        this.map.pitStopProgress ?? 0.49
      );
      if (player.inPitBox) {
        targetX = pitStopSample.x + 12;
        targetY = pitStopSample.y;
        targetZoom = overviewZoom * 3.2;
        smooth = 4.6;
      } else {
        targetX = lerp(player.x, pitStopSample.x, 0.35);
        targetY = lerp(player.y, pitStopSample.y, 0.35);
        targetZoom = overviewZoom * 2.4;
        smooth = 4.2;
      }
    } else if (player && this.cameraMode === 'follow') {
      this.camera.isPitZoomActive = false;
      const lookAhead = clamp((player.speedKmh / 290) * 58, 12, 62);
      targetX = player.x + Math.cos(player.angle) * lookAhead;
      targetY = player.y + Math.sin(player.angle) * lookAhead;
      targetZoom = Math.max(overviewZoom * 2.25, 1.05);
      smooth = 5.5;
    } else {
      this.camera.isPitZoomActive = false;
    }

    const alpha = 1 - Math.exp(-smooth * dt);
    this.camera.x = lerp(this.camera.x, targetX, alpha);
    this.camera.y = lerp(this.camera.y, targetY, alpha);
    this.camera.zoom = lerp(this.camera.zoom, targetZoom, alpha);
  }

  // --- Full-Bleed Umland & Hafen (keine abgeschnittenen Rechteck-Kanten!) ---

  _getVisibleWorldBounds(margin = 200) {
    const halfW = (this.viewWidth * 0.5) / this.camera.zoom;
    const halfH = (this.viewHeight * 0.5) / this.camera.zoom;
    return {
      left: this.camera.x - halfW - margin,
      top: this.camera.y - halfH - margin,
      right: this.camera.x + halfW + margin,
      bottom: this.camera.y + halfH + margin,
    };
  }

  _buildCoastlinePoints() {
    const poly = this.map.harborPolygon;
    if (!Array.isArray(poly) || poly.length < 3) return [];
    if (this.map.seaMode === 'open_coast') {
      // Offene Küste: alle Punkte außer der äußersten SO-Ecke (worldWidth, worldHeight)
      return poly.filter((p) => !(p.x >= this.worldWidth - 1 && p.y >= this.worldHeight - 1));
    }
    const eastIdx = poly.findIndex((p) => p.x >= this.worldWidth - 1 && p.y < this.worldHeight - 10);
    const southIdx = poly.findIndex((p) => p.y >= this.worldHeight - 1 && p.x < this.worldWidth - 10);
    if (eastIdx === -1 || southIdx === -1) return poly;

    const ordered = [];
    for (let i = southIdx + 1; i < poly.length; i++) {
      ordered.push(poly[i]);
    }
    for (let i = 0; i <= eastIdx; i++) {
      ordered.push(poly[i]);
    }
    return ordered;
  }

  _buildSouthHarborWall(eastX) {
    const endX = Math.max(this.worldWidth + 60, eastX);
    return [
      { x: endX, y: 906 },
      { x: 1470, y: 924 },
      { x: 1260, y: 944 },
      { x: 955, y: 952 },
      { x: 690, y: 948 },
      { x: 486, y: 936 },
      { x: 422, y: 918 },
    ];
  }

  _buildExtendedHarborPolygon(bounds) {
    const coast = this.coastlinePoints;
    if (!Array.isArray(coast) || coast.length < 3) return this.map.harborPolygon ?? [];
    const last = coast[coast.length - 1];
    const eastX = bounds ? Math.max(this.worldWidth + 40, bounds.right + 80) : this.worldWidth + 600;
    const eastDy = Math.max(0, eastX - last.x) * 0.04;

    if (this.map.seaMode === 'open_coast') {
      const first = coast[0];
      const bottomY = bounds ? Math.max(this.worldHeight + 40, bounds.bottom + 80) : this.worldHeight + 600;
      const southDx = Math.max(0, bottomY - first.y) * 0.14;
      return [
        { x: first.x - southDx, y: bottomY },
        ...coast,
        { x: eastX, y: last.y - eastDy },
        { x: eastX, y: bottomY },
      ];
    }

    const southWall = this._buildSouthHarborWall(eastX);
    // Geschlossenes Hafenbecken (Südkai endet natürlich knapp unterhalb der letzten Yachten)
    return [
      ...coast,
      { x: eastX, y: last.y - eastDy },
      ...southWall,
    ];
  }

  _drawInfiniteLand(ctx, bounds) {
    const pal = this.map.palette ?? {};
    const w = bounds.right - bounds.left;
    const h = bounds.bottom - bounds.top;

    // Sanfter Hintergrund-Verlauf verankert in Weltkoordinaten
    const landGrad = ctx.createLinearGradient(bounds.left, bounds.top, bounds.right, bounds.bottom);
    landGrad.addColorStop(
      0,
      pal.landGradStart ?? (this.map.terrainStyle === 'desert' ? '#e5d4b4' : '#e3dac8')
    );
    landGrad.addColorStop(0.5, pal.land ?? '#d9d0be');
    landGrad.addColorStop(1, pal.landAccent ?? '#c9bfab');
    ctx.fillStyle = landGrad;
    ctx.fillRect(bounds.left, bounds.top, w, h);

    ctx.save();
    if (this.map.terrainStyle === 'desert') {
      const isNight = Boolean(this.map.isNightRace);
      // Sanfte Wüstendünen-Wellen (Lusail / Katar)
      ctx.strokeStyle = isNight
        ? 'rgba(148, 163, 184, 0.08)'
        : 'rgba(154, 122, 74, 0.14)';
      ctx.lineWidth = isNight ? 2.5 : 3;
      const x0 = bounds.left - 80;
      const x1 = bounds.right + 80;
      for (let i = -3; i < 14; i++) {
        const yBase = 20 + i * 94;
        if (yBase < bounds.top - 140 || yBase > bounds.bottom + 140) continue;
        ctx.beginPath();
        ctx.moveTo(x0, yBase);
        ctx.bezierCurveTo(
          x0 + w * 0.3,
          yBase - 34 + (i % 2) * 18,
          x0 + w * 0.65,
          yBase + 38 - (i % 2) * 18,
          x1,
          yBase - 12
        );
        ctx.stroke();
      }
      ctx.fillStyle = isNight
        ? 'rgba(180, 198, 224, 0.028)'
        : 'rgba(255, 246, 224, 0.10)';
      for (let i = -1; i < 8; i++) {
        const yBase = i * 168;
        if (yBase < bounds.top - 200 || yBase > bounds.bottom + 200) continue;
        ctx.beginPath();
        ctx.moveTo(x0, yBase + 48);
        ctx.quadraticCurveTo(x0 + w * 0.45, yBase - 24, x1, yBase + 54);
        ctx.lineTo(x1, yBase + 92);
        ctx.quadraticCurveTo(x0 + w * 0.45, yBase + 12, x0, yBase + 84);
        ctx.closePath();
        ctx.fill();
      }
    } else if (this.map.terrainStyle === 'urban') {
      // Feine diagonale Stadtboulevard-Achsen (Baku Boulevard-Raster)
      ctx.strokeStyle = 'rgba(128, 112, 90, 0.10)';
      ctx.lineWidth = 1.6;
      const step = 110;
      for (let x = Math.floor(bounds.left / step) * step - 200; x < bounds.right + 400; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, bounds.top);
        ctx.lineTo(x + (bounds.bottom - bounds.top) * 0.42, bounds.bottom);
        ctx.stroke();
      }
      for (let y = Math.floor(bounds.top / step) * step - 200; y < bounds.bottom + 400; y += step) {
        ctx.beginPath();
        ctx.moveTo(bounds.left, y + 120);
        ctx.lineTo(bounds.right, y - (bounds.right - bounds.left) * 0.42 + 120);
        ctx.stroke();
      }
    } else {
      // Durchgehende Höhenlinien im Norden/Westen (Mont Agel Terrassen)
      ctx.strokeStyle = 'rgba(128, 112, 90, 0.13)';
      ctx.lineWidth = 2;
      const x0 = bounds.left - 40;
      const x1 = bounds.right + 40;
      for (let i = -3; i < 12; i++) {
        const yBase = 40 + i * 82;
        if (yBase < bounds.top - 120 || yBase > bounds.bottom + 120) continue;
        ctx.beginPath();
        ctx.moveTo(x0, yBase + 38);
        ctx.quadraticCurveTo(this.worldWidth * 0.45, yBase - 28, x1, yBase + 62);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawExtendedHarbor(ctx, bounds) {
    const poly = this._buildExtendedHarborPolygon(bounds);
    if (poly.length < 4) {
      this._frameHarborPoly = [];
      this._frameCoastLine = [];
      this._frameSouthWall = null;
      return;
    }
    const pal = this.map.palette ?? {};
    const coast = this.coastlinePoints;
    const first = coast[0];
    const last = coast[coast.length - 1];
    const eastX = bounds ? Math.max(this.worldWidth + 40, bounds.right + 80) : this.worldWidth + 600;
    const eastDy = Math.max(0, eastX - last.x) * 0.04;

    const isOpenSea = this.map.seaMode === 'open_coast';
    const southWall = isOpenSea ? null : this._buildSouthHarborWall(eastX);
    const bottomY = bounds ? Math.max(this.worldHeight + 40, bounds.bottom + 80) : this.worldHeight + 600;
    const southDx = Math.max(0, bottomY - first.y) * 0.14;

    const coastExt = isOpenSea
      ? [
          { x: first.x - southDx, y: bottomY },
          ...coast,
          { x: eastX, y: last.y - eastDy },
        ]
      : [
          ...southWall,
          ...coast,
          { x: eastX, y: last.y - eastDy },
        ];

    const seaGrad = isOpenSea
      ? ctx.createLinearGradient(560, 480, 1420, 960)
      : ctx.createLinearGradient(520, 440, 1280, 940);
    seaGrad.addColorStop(0, isOpenSea ? '#259fb3' : '#2bb3c4');
    seaGrad.addColorStop(0.32, pal.harborShallow ?? '#1fa2b8');
    seaGrad.addColorStop(0.75, pal.harborDeep ?? '#106f8c');
    seaGrad.addColorStop(1, '#084960');

    ctx.save();
    tracePolyline(ctx, poly, true);
    ctx.fillStyle = seaGrad;
    ctx.fill();

    // Flaches türkises Küstenband & Mauerschatten entlang aller Ufer
    ctx.clip();
    tracePolyline(ctx, coastExt, false);
    ctx.lineWidth = 36;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(130, 226, 236, 0.25)';
    ctx.stroke();

    tracePolyline(ctx, coastExt, false);
    ctx.lineWidth = 11;
    ctx.strokeStyle = 'rgba(7, 46, 61, 0.36)';
    ctx.stroke();
    ctx.restore();

    // Merken für Wellen-Clip & Kaimauer im selben Frame
    this._frameHarborPoly = poly;
    this._frameCoastLine = coastExt;
    this._frameSouthWall = southWall;
  }

  _drawCoastlineQuay(ctx) {
    const coast = this._frameCoastLine ?? this.coastlinePoints;
    if (!Array.isArray(coast) || coast.length < 2) return;
    const pal = this.map.palette ?? {};
    ctx.save();
    // Sanfter Bodenschatten an der Südpromenade (nur falls Hafenmole vorhanden)
    if (Array.isArray(this._frameSouthWall) && this._frameSouthWall.length >= 2) {
      ctx.save();
      ctx.translate(0, 5);
      tracePolyline(ctx, this._frameSouthWall, false);
      ctx.lineWidth = 24;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(92, 78, 58, 0.16)';
      ctx.stroke();
      ctx.restore();
    }
    // Warme Naturstein-Kaimauer entlang der Küstenlinie
    tracePolyline(ctx, coast, false);
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = pal.quayStone ?? '#e2dacb';
    ctx.stroke();

    // Feine Promenade-Kante an der Wasserseite
    tracePolyline(ctx, coast, false);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(120, 108, 88, 0.28)';
    ctx.stroke();
    ctx.restore();
  }

  // --- Statisches Offscreen-Diorama ---

  _buildStaticDiorama() {
    if (typeof document === 'undefined') return;
    const off = document.createElement('canvas');
    off.width = this.worldWidth;
    off.height = this.worldHeight;
    const ctx = off.getContext('2d');
    const pal = this.map.palette ?? {};

    // Statisches Diorama auf transparentem Offscreen-Canvas (kein abgeschnittenes Rechteck!)
    // Feine Steinpflaster-Körnung nur im Kernbereich (sanft ausblendend)
    this._drawTerrainGrain(ctx);

    // Grünflächen / Parks (Casino-Gärten, Sainte Dévote, Baku Boulevard etc.)
    this._drawParks(ctx, pal);

    // Optionale Kiesbetten / Auslaufzonen (z. B. Lusail / Katar)
    if (Array.isArray(this.map.gravelTraps) && this.map.gravelTraps.length > 0) {
      ctx.save();
      for (const g of this.map.gravelTraps) {
        ctx.save();
        ctx.translate(g.x, g.y);
        ctx.rotate(g.rot ?? 0);
        ctx.fillStyle = pal.gravel ?? '#c9b086';
        ctx.strokeStyle = pal.gravelEdge ?? '#b0966a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 0, g.rx, g.ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Dezente Kiesrillen
        ctx.strokeStyle = 'rgba(130, 102, 62, 0.22)';
        ctx.lineWidth = 1.2;
        for (let r = 0.38; r <= 0.78; r += 0.2) {
          ctx.beginPath();
          ctx.ellipse(0, 0, g.rx * r, g.ry * r, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
      ctx.restore();
    }

    // Historische Stadtmauern (z. B. Icherisheher in Baku)
    if (Array.isArray(this.map.cityWalls)) {
      for (const cw of this.map.cityWalls) {
        this._drawCityWall(ctx, cw);
      }
    }

    // 3. Kaimauer-Stege / Piers
    if (Array.isArray(this.map.seaWalls)) {
      for (const wall of this.map.seaWalls) {
        this._drawSeaWall(ctx, wall, pal);
      }
    }

    // 4. Piscine Rainier III (Außenpool neben der Schwimmbad-Schikane)
    if (this.map.swimmingPool) {
      this._drawSwimmingPool(ctx, this.map.swimmingPool);
    }

    // 5. Boxengasse (unterhalb / neben der Hauptstrecke)
    this._drawStaticPitLane(ctx, pal);

    // 6. Hauptstrecke (Runoff, Leitplanken, Asphalt, Ideallinie, Curbs, Start/Ziel, Grid)
    this._drawStaticTrack(ctx, pal);

    // 7. Gebäude, Tribünen, Casino & Boxenanlage mit Diorama-Schatten
    if (Array.isArray(this.map.buildings)) {
      for (const b of this.map.buildings) {
        this._drawBuilding(ctx, b);
      }
    }

    // 8. Palmen, Pinien & Zypressen
    if (Array.isArray(this.map.trees)) {
      for (const t of this.map.trees) {
        this._drawTree(ctx, t);
      }
    }

    // 9. Optionale Flutlichtmasten (subtil angedeutet für Nachtrennen wie Lusail)
    if (Array.isArray(this.map.floodlights) && this.map.floodlights.length > 0) {
      const isNight = Boolean(this.map.isNightRace);
      ctx.save();
      for (const fl of this.map.floodlights) {
        const glowRadius = isNight ? 88 : 34;
        const glow = ctx.createRadialGradient(fl.x, fl.y, 2, fl.x, fl.y, glowRadius);
        if (isNight) {
          glow.addColorStop(0, 'rgba(255, 244, 204, 0.20)');
          glow.addColorStop(0.35, 'rgba(255, 236, 180, 0.08)');
          glow.addColorStop(1, 'rgba(255, 236, 180, 0)');
        } else {
          glow.addColorStop(0, 'rgba(255, 245, 210, 0.36)');
          glow.addColorStop(1, 'rgba(255, 245, 210, 0)');
        }
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(fl.x, fl.y, glowRadius, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = isNight ? '#1e293b' : '#334155';
        ctx.beginPath();
        ctx.arc(fl.x, fl.y, isNight ? 3.2 : 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = isNight ? '#fef08a' : '#fef3c7';
        ctx.beginPath();
        ctx.arc(fl.x, fl.y, isNight ? 1.8 : 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    this.staticCanvas = off;
  }

  _drawTerrainGrain(ctx) {
    ctx.save();
    // Dezente Steinpflaster-Körnung nur im Landbereich (spart Hafen aus)
    const poly = this.extendedHarborPolygon;
    const rand = seededRand(1337);
    ctx.save();
    // Rechteck minus Hafen: über evenodd-Regel sanft außerhalb des Wassers halten
    ctx.beginPath();
    ctx.rect(0, 0, this.worldWidth, this.worldHeight);
    if (Array.isArray(poly) && poly.length >= 3) {
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
      ctx.closePath();
    }
    ctx.clip('evenodd');
    const isNight = Boolean(this.map.isNightRace);
    for (let i = 0; i < 650; i++) {
      const x = rand() * this.worldWidth;
      const y = rand() * this.worldHeight;
      const r = 1 + rand() * 2.2;
      ctx.fillStyle = isNight
        ? (rand() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.16)')
        : (rand() > 0.5 ? 'rgba(255,255,255,0.14)' : 'rgba(110,96,76,0.07)');
      ctx.fillRect(x, y, r, r);
    }
    ctx.restore();
    ctx.restore();
  }

  _drawParks(ctx, pal) {
    const patches = Array.isArray(this.map.parks) && this.map.parks.length > 0
      ? this.map.parks
      : [
          { x: 760, y: 108, rx: 92, ry: 34, rot: -0.22 },
          { x: 325, y: 245, rx: 70, ry: 30, rot: -0.52 },
          { x: 660, y: 318, rx: 86, ry: 32, rot: -0.14 },
          { x: 162, y: 720, rx: 38, ry: 90, rot: 0.16 },
        ];
    ctx.save();
    for (const p of patches) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      const grad = ctx.createRadialGradient(0, 0, 6, 0, 0, p.rx);
      grad.addColorStop(0, pal.grassLight ?? '#76a45f');
      grad.addColorStop(1, pal.grass ?? '#5e8c4c');
      ctx.fillStyle = grad;
      if (p.shape === 'rect') {
        roundRectPath(ctx, -p.rx, -p.ry, p.rx * 2, p.ry * 2, Math.min(6, p.ry * 0.5));
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.ellipse(0, 0, p.rx, p.ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(232, 224, 206, 0.7)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  _drawCityWall(ctx, cw) {
    if (!Array.isArray(cw?.points) || cw.points.length < 2) return;
    ctx.save();
    ctx.lineCap = 'square';
    ctx.lineJoin = 'round';
    ctx.save();
    ctx.translate(2, 3);
    tracePolyline(ctx, cw.points, false);
    ctx.lineWidth = (cw.width ?? 6) + 2;
    ctx.strokeStyle = 'rgba(42, 32, 22, 0.25)';
    ctx.stroke();
    ctx.restore();

    tracePolyline(ctx, cw.points, false);
    ctx.lineWidth = cw.width ?? 6;
    ctx.strokeStyle = cw.color ?? '#b89f7d';
    ctx.stroke();

    // Zinnen-Akzente entlang der Altstadtmauer
    for (const pt of cw.points) {
      ctx.fillStyle = '#d4be9e';
      ctx.fillRect(pt.x - 4, pt.y - 4, 8, 8);
      ctx.strokeStyle = 'rgba(82, 62, 42, 0.4)';
      ctx.lineWidth = 1;
      ctx.strokeRect(pt.x - 4, pt.y - 4, 8, 8);
    }
    ctx.restore();
  }

  _drawStaticHarbor(ctx, pal) {
    const poly = this.map.harborPolygon;
    if (!Array.isArray(poly) || poly.length < 3) return;

    ctx.save();
    // Helle steinerne Kaimauer-Einfassung
    tracePolyline(ctx, poly, true);
    ctx.lineWidth = 22;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = pal.quayStone ?? '#e2dacb';
    ctx.stroke();

    // Schatten unterhalb der Kaimauer ins Wasser
    tracePolyline(ctx, poly, true);
    ctx.clip();

    const seaGrad = ctx.createLinearGradient(520, 520, this.worldWidth, this.worldHeight);
    seaGrad.addColorStop(0, '#2bb3c4');
    seaGrad.addColorStop(0.32, pal.harborShallow ?? '#1fa2b8');
    seaGrad.addColorStop(0.75, pal.harborDeep ?? '#106f8c');
    seaGrad.addColorStop(1, '#0b5169');
    ctx.fillStyle = seaGrad;
    ctx.fillRect(0, 0, this.worldWidth, this.worldHeight);

    // Flaches türkises Küstenband & leichter Mauerschatten
    tracePolyline(ctx, poly, true);
    ctx.lineWidth = 34;
    ctx.strokeStyle = 'rgba(130, 226, 236, 0.28)';
    ctx.stroke();

    tracePolyline(ctx, poly, true);
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(7, 46, 61, 0.34)';
    ctx.stroke();

    ctx.restore();
  }

  _drawSeaWall(ctx, wall, pal) {
    if (!wall?.points || wall.points.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Wasserschatten
    ctx.save();
    ctx.translate(4, 5);
    tracePolyline(ctx, wall.points, false);
    ctx.lineWidth = (wall.width ?? 14) + 3;
    ctx.strokeStyle = 'rgba(6, 38, 52, 0.35)';
    ctx.stroke();
    ctx.restore();

    // Hauptkörper
    tracePolyline(ctx, wall.points, false);
    ctx.lineWidth = wall.width ?? 14;
    ctx.strokeStyle = '#c8bfb0';
    ctx.stroke();

    // Helle Deckplatte
    tracePolyline(ctx, wall.points, false);
    ctx.lineWidth = Math.max(4, (wall.width ?? 14) - 5);
    ctx.strokeStyle = pal.quayStone ?? '#e9e2d4';
    ctx.stroke();

    ctx.restore();
  }

  _drawSwimmingPool(ctx, pool) {
    ctx.save();
    ctx.translate(pool.x, pool.y);
    ctx.rotate(pool.angle ?? 0);

    // Sonnendeck mit Schatten
    ctx.fillStyle = 'rgba(20, 25, 30, 0.22)';
    roundRectPath(ctx, -pool.width / 2 - 4 + 3, -pool.height / 2 - 4 + 4, pool.width + 8, pool.height + 8, 5);
    ctx.fill();

    ctx.fillStyle = pool.deckColor ?? '#ece5d6';
    roundRectPath(ctx, -pool.width / 2 - 5, -pool.height / 2 - 5, pool.width + 10, pool.height + 10, 5);
    ctx.fill();

    // Poolwasser
    ctx.fillStyle = pool.waterColor ?? '#2ec4d6';
    roundRectPath(ctx, -pool.width / 2, -pool.height / 2, pool.width, pool.height, 3);
    ctx.fill();

    // Schwimmbahnen
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.2;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(i * (pool.width * 0.26), -pool.height / 2 + 4);
      ctx.lineTo(i * (pool.width * 0.26), pool.height / 2 - 4);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawStaticPitLane(ctx, pal) {
    const samples = this.geometry.pitLane.samples;
    const pw = this.map.pitLaneWidth ?? 20;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Äußere Beton-Mauer / Auslaufzone
    tracePolyline(ctx, samples, false);
    ctx.lineWidth = pw + 10;
    ctx.strokeStyle = '#9aa3ad';
    ctx.stroke();

    // Dunkler Pit-Lane-Asphalt
    tracePolyline(ctx, samples, false);
    ctx.lineWidth = pw;
    ctx.strokeStyle = pal.pitAsphalt ?? '#2a2e35';
    ctx.stroke();

    // Helle Trennlinie + Team-Garagen-Buchten
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([6, 6]);
    tracePolyline(ctx, samples, false);
    ctx.stroke();
    ctx.setLineDash([]);

    // Boxenbuchten entlang `pitBoxRange`
    const startP = this.map.pitBoxRange?.start ?? 0.30;
    const endP = this.map.pitBoxRange?.end ?? 0.68;
    const bayCount = 10;
    const playerBayP = this._getPlayerPitBayProgress();
    for (let i = 0; i < bayCount; i++) {
      const p = lerp(startP, endP, (i + 0.5) / bayCount);
      const s = this.geometry.pitLane.sampleAtProgress(p);
      const isPlayerBay = Math.abs(p - playerBayP) < 1e-6;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.fillStyle = isPlayerBay ? 'rgba(56, 189, 248, 0.30)' : 'rgba(255, 255, 255, 0.08)';
      ctx.strokeStyle = isPlayerBay ? '#38bdf8' : 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = isPlayerBay ? 1.8 : 1;
      ctx.fillRect(-10, -pw * 0.42, 20, pw * 0.84);
      ctx.strokeRect(-10, -pw * 0.42, 20, pw * 0.84);
      ctx.restore();
    }

    // Tempolimit-Linie ("80") am Boxeneingang
    const limitIn = this.geometry.pitLane.sampleAtProgress(0.24);
    ctx.save();
    ctx.translate(limitIn.x, limitIn.y);
    ctx.rotate(limitIn.angle + Math.PI / 2);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-pw * 0.48, 0);
    ctx.lineTo(pw * 0.48, 0);
    ctx.stroke();
    ctx.restore();

    // Weiße Ausfahrtslinie am Boxenausgang
    const limitOut = this.geometry.pitLane.sampleAtProgress(0.82);
    ctx.save();
    ctx.translate(limitOut.x, limitOut.y);
    ctx.rotate(limitOut.angle + Math.PI / 2);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-pw * 0.48, 0);
    ctx.lineTo(pw * 0.48, 0);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  _drawStaticTrack(ctx, pal) {
    const samples = this.geometry.track.samples;
    const tw = this.map.trackWidth ?? 44;
    const kw = this.map.kerbWidth ?? 5;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. Leichter Diorama-Schatten unterhalb der Leitplanken
    ctx.save();
    ctx.translate(3, 4);
    tracePolyline(ctx, samples, true);
    ctx.lineWidth = tw + 16;
    ctx.strokeStyle = 'rgba(20, 22, 26, 0.16)';
    ctx.stroke();
    ctx.restore();

    // 2. Leitplanken-Kante (Armco-Barriere in Monaco)
    tracePolyline(ctx, samples, true);
    ctx.lineWidth = tw + 13;
    ctx.strokeStyle = '#9aa3ae';
    ctx.stroke();

    tracePolyline(ctx, samples, true);
    ctx.lineWidth = tw + 9;
    ctx.strokeStyle = pal.barrier ?? '#d0d7df';
    ctx.stroke();

    // 3. Dunkler Straßenrand / Asphalt-Untergrund
    tracePolyline(ctx, samples, true);
    ctx.lineWidth = tw + 3;
    ctx.strokeStyle = '#252930';
    ctx.stroke();

    // 4. Haupt-Asphaltfläche
    tracePolyline(ctx, samples, true);
    ctx.lineWidth = tw;
    ctx.strokeStyle = pal.asphalt ?? '#34383f';
    ctx.stroke();

    // 5. Subtile gummierte Ideallinie (Außen -> Apex innen -> Außen)
    ctx.beginPath();
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const off = this.racingLineOffsets?.[i] ?? 0;
      const rx = s.x + s.nx * off;
      const ry = s.y + s.ny * off;
      if (i === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.closePath();
    ctx.lineWidth = tw * 0.24;
    ctx.strokeStyle = 'rgba(18, 21, 26, 0.34)';
    ctx.stroke();

    // 6. Feine weiße Streckenbegrenzungslinien links & rechts
    const edgeOff = tw * 0.5 - 1.5;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      for (let i = 0; i < samples.length; i++) {
        const s = samples[i];
        const px = s.x + s.nx * side * edgeOff;
        const py = s.y + s.ny * side * edgeOff;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.72)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // 7. Automatische rot-weiße Curbs in allen Kurven (anhand Krümmung!)
    const n = samples.length;
    const kerbRed = pal.kerbA ?? '#d62828';
    const kerbWhite = pal.kerbB ?? '#f4f1ea';
    const kerbThreshold = 0.08;
    for (let i = 0; i < n; i++) {
      const k = this.curvatures[i];
      if (Math.abs(k) < kerbThreshold) continue;
      // Kurveninnenseite + Ausgangs-Außenseite betonen
      const s0 = samples[i];
      const s1 = samples[(i + 1) % n];
      const innerSide = Math.sign(k); // Canvas: +angle = Rechtskurve -> rechte Normale innen
      const isRed = Math.floor(i / 2) % 2 === 0;
      ctx.strokeStyle = isRed ? kerbRed : kerbWhite;
      ctx.lineWidth = kw;

      // Innen-Curb
      const offIn = tw * 0.5 - kw * 0.25;
      ctx.beginPath();
      ctx.moveTo(s0.x + s0.nx * innerSide * offIn, s0.y + s0.ny * innerSide * offIn);
      ctx.lineTo(s1.x + s1.nx * innerSide * offIn, s1.y + s1.ny * innerSide * offIn);
      ctx.stroke();

      // Bei stärkeren Kurven auch dezenter Außen-Curb
      if (Math.abs(k) > 0.20) {
        const offOut = tw * 0.5 - kw * 0.35;
        ctx.lineWidth = kw * 0.8;
        ctx.beginPath();
        ctx.moveTo(s0.x - s0.nx * innerSide * offOut, s0.y - s0.ny * innerSide * offOut);
        ctx.lineTo(s1.x - s1.nx * innerSide * offOut, s1.y - s1.ny * innerSide * offOut);
        ctx.stroke();
      }
    }

    // 8. DRS-Zonen-Markierungen (dezent grün/cyan am Streckenrand)
    if (Array.isArray(this.map.drsZones)) {
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.72)';
      ctx.lineWidth = 2.6;
      for (const z of this.map.drsZones) {
        for (const key of ['start', 'end']) {
          const p = this.geometry.track.sampleAtProgress(z[key]);
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.angle + Math.PI / 2);
          ctx.beginPath();
          ctx.moveTo(-tw * 0.48, 0);
          ctx.lineTo(tw * 0.48, 0);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 9. Start-/Ziel-Schachbrettlinie bei Progress 0.0
    const startPt = this.geometry.track.sampleAtProgress(0.0);
    ctx.save();
    ctx.translate(startPt.x, startPt.y);
    ctx.rotate(startPt.angle);
    const rows = 2;
    const cols = 10;
    const cellW = 4.2;
    const cellH = (tw - 2) / cols;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#111827';
        ctx.fillRect((r - 1) * cellW, -tw * 0.5 + 1 + c * cellH, cellW, cellH);
      }
    }
    ctx.restore();

    // 10. 20 gestaffelte Start-Grid-Boxen
    const slotSpacing = 0.0046;
    const maxLat = Math.max(10.5, tw * 0.5 - CAR_COLLISION.circleRadiusPx - 0.8);
    const gridLateral = Math.min(maxLat * 0.72, tw * 0.21);
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.62)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 20; i++) {
      const prog = normalizeProgress(0.996 - i * slotSpacing, true);
      const side = i % 2 === 0 ? -1 : 1;
      const gp = this.geometry.track.sampleWithOffset(prog, side * gridLateral);
      ctx.save();
      ctx.translate(gp.x, gp.y);
      ctx.rotate(gp.angle);
      ctx.beginPath();
      ctx.moveTo(4, -5);
      ctx.lineTo(8.5, -5);
      ctx.lineTo(8.5, 5);
      ctx.lineTo(4, 5);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  _drawBuilding(ctx, b) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle ?? 0);

    const w = b.width ?? 60;
    const h = b.height ?? 36;
    const floors = b.floors ?? 3;
    const shadowOff = 3 + floors * 1.3;

    // Gerichteter Diorama-Schatten (Sonne aus NW)
    ctx.fillStyle = 'rgba(30, 28, 24, 0.26)';
    roundRectPath(ctx, -w / 2 + shadowOff, -h / 2 + shadowOff + 1, w, h, 3);
    ctx.fill();

    // Hauskörper / Fassadenrand
    ctx.fillStyle = b.wallColor ?? '#efe7d6';
    roundRectPath(ctx, -w / 2, -h / 2, w, h, 3);
    ctx.fill();

    // Spezifische Dachdetails nach Typ
    if (b.type === 'casino') {
      // Ikonisches Casino de Monte-Carlo mit Kupfer-Kuppeln
      ctx.fillStyle = b.roofColor ?? '#5f8f8b';
      roundRectPath(ctx, -w / 2 + 4, -h / 2 + 4, w - 8, h - 8, 4);
      ctx.fill();
      ctx.fillStyle = '#76aba6';
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#efe7d6';
      ctx.lineWidth = 2;
      ctx.stroke();
      for (const tx of [-w * 0.3, w * 0.3]) {
        ctx.fillStyle = '#89bdb8';
        ctx.beginPath();
        ctx.arc(tx, 0, 7, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (b.type === 'grandstand') {
      // Tribünendach + abgestufte Sitzreihen
      ctx.fillStyle = b.wallColor ?? '#475569';
      roundRectPath(ctx, -w / 2 + 2, -h / 2 + 2, w - 4, h - 4, 2);
      ctx.fill();
      ctx.fillStyle = b.roofColor ?? '#d93a3a';
      roundRectPath(ctx, -w / 2 + 3, -h / 2 + 3, w - 6, h - 6, 2);
      ctx.fill();
      // Rippenstruktur
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1;
      const isTall = h > w;
      if (isTall) {
        for (let yy = -h / 2 + 12; yy < h / 2 - 8; yy += 12) {
          ctx.beginPath();
          ctx.moveTo(-w / 2 + 4, yy);
          ctx.lineTo(w / 2 - 4, yy);
          ctx.stroke();
        }
      } else {
        for (let xx = -w / 2 + 12; xx < w / 2 - 8; xx += 12) {
          ctx.beginPath();
          ctx.moveTo(xx, -h / 2 + 4);
          ctx.lineTo(xx, h / 2 - 4);
          ctx.stroke();
        }
      }
    } else if (b.type === 'pit_building') {
      // Boxengebäude mit Dach-Terrassen & Team-Dachboxen
      ctx.fillStyle = '#e2e8f0';
      roundRectPath(ctx, -w / 2 + 2, -h / 2 + 2, w - 4, h - 4, 2);
      ctx.fill();
      ctx.fillStyle = '#334155';
      for (let i = 0; i < 6; i++) {
        const yy = -h / 2 + 12 + i * ((h - 24) / 6);
        ctx.fillRect(-w / 2 + 4, yy, w - 8, 12);
      }
      // Rot-Weißer F1-Streifen auf der Dachkante
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(-w / 2 + 2, -h / 2 + 2, 3, h - 4);
    } else if (b.type === 'hotel') {
      // Großes Hotel mit Dachterrasse & kleinem Pool
      ctx.fillStyle = b.roofColor ?? '#8d99ae';
      roundRectPath(ctx, -w / 2 + 4, -h / 2 + 4, w - 8, h - 8, 3);
      ctx.fill();
      ctx.fillStyle = '#e2e8f0';
      roundRectPath(ctx, -w / 2 + 9, -h / 2 + 9, w - 18, h - 18, 2);
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-8, -5, 16, 10);
    } else if (b.type === 'gov_house') {
      // Monumentales Regierungsgebäude am Azadliq Square (symmetrische Flügel + Mittelkuppel)
      ctx.fillStyle = b.roofColor ?? '#c9b393';
      roundRectPath(ctx, -w / 2 + 3, -h / 2 + 3, w - 6, h - 6, 2);
      ctx.fill();
      ctx.fillStyle = '#e7dcc8';
      ctx.fillRect(-w * 0.44, -h * 0.34, w * 0.88, h * 0.68);
      ctx.fillStyle = '#b49a76';
      ctx.fillRect(-w * 0.16, -h * 0.42, w * 0.32, h * 0.84);
      ctx.fillStyle = '#3b82f6';
      ctx.beginPath();
      ctx.arc(0, 0, Math.min(w, h) * 0.18, 0, Math.PI * 2);
      ctx.fill();
    } else if (b.type === 'flame_tower') {
      // 3 ikonische geschwungene Baku Flame Towers aus der Vogelperspektive
      const towers = [
        { ox: -10, oy: -6, r: 9 },
        { ox: 10, oy: -4, r: 8.5 },
        { ox: 0, oy: 11, r: 9.5 },
      ];
      ctx.fillStyle = 'rgba(30, 41, 59, 0.18)';
      roundRectPath(ctx, -w / 2, -h / 2, w, h, 8);
      ctx.fill();
      for (const tw of towers) {
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(tw.ox + 2.5, tw.oy + 3, tw.r, 0, Math.PI * 2);
        ctx.fill();
        const fg = ctx.createLinearGradient(tw.ox - tw.r, tw.oy - tw.r, tw.ox + tw.r, tw.oy + tw.r);
        fg.addColorStop(0, '#38bdf8');
        fg.addColorStop(0.55, '#1d4ed8');
        fg.addColorStop(1, '#f97316');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.moveTo(tw.ox, tw.oy - tw.r);
        ctx.quadraticCurveTo(tw.ox + tw.r, tw.oy, tw.ox, tw.oy + tw.r);
        ctx.quadraticCurveTo(tw.ox - tw.r, tw.oy, tw.ox, tw.oy - tw.r);
        ctx.fill();
      }
    } else if (b.type === 'old_city') {
      // Warme Sandstein-Altstadthäuser mit kleinem Innenhof (Icherisheher)
      ctx.fillStyle = b.roofColor ?? '#c99f74';
      roundRectPath(ctx, -w / 2 + 2.5, -h / 2 + 2.5, w - 5, h - 5, 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(110, 78, 46, 0.28)';
      ctx.fillRect(-w * 0.16, -h * 0.16, w * 0.32, h * 0.32);
    } else {
      // Mediterrane / Kaspische Dächer mit Firstlinie
      ctx.fillStyle = b.roofColor ?? '#c26d4f';
      roundRectPath(ctx, -w / 2 + 3, -h / 2 + 3, w - 6, h - 6, 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 244, 224, 0.14)';
      ctx.fillRect(-w / 2 + 3, -h / 2 + 3, w - 6, (h - 6) * 0.45);
      ctx.strokeStyle = 'rgba(90, 44, 28, 0.35)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      if (w >= h) {
        ctx.moveTo(-w / 2 + 6, 0);
        ctx.lineTo(w / 2 - 6, 0);
      } else {
        ctx.moveTo(0, -h / 2 + 6);
        ctx.lineTo(0, h / 2 - 6);
      }
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(60, 50, 40, 0.28)';
    ctx.lineWidth = 1;
    roundRectPath(ctx, -w / 2, -h / 2, w, h, 3);
    ctx.stroke();
    ctx.restore();
  }

  _drawTree(ctx, t) {
    ctx.save();
    ctx.translate(t.x, t.y);
    const r = t.radius ?? 12;

    // Weicher Schatten
    ctx.fillStyle = 'rgba(22, 32, 20, 0.25)';
    ctx.beginPath();
    ctx.ellipse(3, 4, r * 0.95, r * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();

    if (t.type === 'palm') {
      // Sternförmige Palmenkrone
      const fronds = 7;
      for (let i = 0; i < fronds; i++) {
        const a = (i / fronds) * Math.PI * 2 + (t.x % 3);
        ctx.save();
        ctx.rotate(a);
        ctx.fillStyle = i % 2 === 0 ? (t.color ?? '#5c9347') : '#73ab56';
        ctx.beginPath();
        ctx.ellipse(r * 0.48, 0, r * 0.56, r * 0.21, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#3f6231';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
    } else if (t.type === 'cypress') {
      // Kompakte dunkle Zypresse
      ctx.fillStyle = t.color ?? '#325b32';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(130, 195, 110, 0.26)';
      ctx.beginPath();
      ctx.arc(-r * 0.22, -r * 0.22, r * 0.4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Mediterrane Pinie
      ctx.fillStyle = t.color ?? '#4a7f42';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(166, 214, 128, 0.28)';
      ctx.beginPath();
      ctx.arc(-r * 0.26, -r * 0.24, r * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  // --- Animierte Ebenen ---

  _drawAnimatedHarbor(ctx, weather, bounds) {
    const poly = this._frameHarborPoly ?? this.extendedHarborPolygon;
    if (!Array.isArray(poly) || poly.length < 3) return;

    ctx.save();
    tracePolyline(ctx, poly, true);
    ctx.clip();

    // Sichtbarer Hafenbereich für Wellen & Regentropfen (dynamisch anhand Küste)
    let coastMinX = 380;
    let coastMinY = 318;
    if (Array.isArray(this.coastlinePoints) && this.coastlinePoints.length > 0) {
      coastMinX = Math.min(...this.coastlinePoints.map((p) => p.x));
      coastMinY = Math.min(...this.coastlinePoints.map((p) => p.y));
    }
    const minX = Math.max(coastMinX, bounds ? bounds.left : coastMinX);
    const maxX = Math.max(this.worldWidth, bounds ? bounds.right : this.worldWidth);
    const minY = Math.max(coastMinY, bounds ? bounds.top : coastMinY);
    const maxY = this.map.seaMode === 'open_coast'
      ? Math.max(this.worldHeight, bounds ? bounds.bottom : this.worldHeight)
      : Math.min(960, Math.max(920, bounds ? bounds.bottom : 960));
    const spanW = Math.max(300, maxX - minX);
    const spanH = Math.max(240, maxY - minY);

    // Sanftes Wellen-Glitzern im gesamten sichtbaren Mittelmeer
    const shimmerAlpha = lerp(0.24, 0.08, weather.wetness ?? 0);
    ctx.strokeStyle = `rgba(215, 248, 255, ${shimmerAlpha})`;
    ctx.lineWidth = 1.6;
    const waveCount = Math.min(72, Math.max(34, Math.round((spanW * spanH) / 42000)));
    for (let i = 0; i < waveCount; i++) {
      const wx = minX + ((i * 173 + this.time * (10 + (i % 4) * 3)) % spanW);
      const wy = minY + 18 + ((i * 131) % Math.max(120, spanH - 28));
      const len = 18 + (i % 5) * 9;
      const sway = Math.sin(this.time * 1.4 + i) * 3;
      ctx.beginPath();
      ctx.moveTo(wx - len * 0.5, wy + sway);
      ctx.quadraticCurveTo(wx, wy - 2.5 + sway, wx + len * 0.5, wy + sway);
      ctx.stroke();
    }

    // Bei Regen: dezente kreisförmige Regentropfen-Ringe auf dem Wasser
    if (weather.rainIntensity > 0.1) {
      ctx.strokeStyle = `rgba(220, 245, 255, ${weather.rainIntensity * 0.35})`;
      ctx.lineWidth = 1;
      for (let i = 0; i < 24; i++) {
        const phase = (this.time * 1.2 + i * 0.43) % 1;
        const rx = minX + ((i * 197) % spanW);
        const ry = minY + 16 + ((i * 149) % Math.max(120, spanH - 24));
        ctx.globalAlpha = (1 - phase) * 0.65;
        ctx.beginPath();
        ctx.arc(rx, ry, 2 + phase * 10, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  _drawYachts(ctx) {
    if (!Array.isArray(this.map.yachts)) return;

    for (let i = 0; i < this.map.yachts.length; i++) {
      const y = this.map.yachts[i];
      const bob = Math.sin(this.time * 1.2 + i * 0.9) * 0.8;
      const rock = Math.sin(this.time * 0.85 + i * 1.3) * 0.015;
      const len = y.length ?? 64;
      const wid = y.width ?? 16;
      const hl = len * 0.5;
      const hw = wid * 0.5;

      ctx.save();
      ctx.translate(y.x, y.y + bob);
      ctx.rotate((y.angle ?? 0) + rock);

      // Sanfter Wasserschatten + weißer Schaumrand
      ctx.fillStyle = 'rgba(6, 36, 48, 0.30)';
      ctx.beginPath();
      ctx.moveTo(hl + 3, 4);
      ctx.quadraticCurveTo(hl * 0.45 + 3, hw + 4, -hl + 5, hw * 0.82 + 4);
      ctx.lineTo(-hl + 3, -hw * 0.82 + 4);
      ctx.quadraticCurveTo(hl * 0.45 + 3, -hw + 4, hl + 3, 4);
      ctx.closePath();
      ctx.fill();

      const traceHull = () => {
        ctx.beginPath();
        ctx.moveTo(hl, 0);
        ctx.quadraticCurveTo(hl * 0.45, hw, -hl + 3, hw * 0.82);
        ctx.lineTo(-hl, hw * 0.58);
        ctx.lineTo(-hl, -hw * 0.58);
        ctx.lineTo(-hl + 3, -hw * 0.82);
        ctx.quadraticCurveTo(hl * 0.45, -hw, hl, 0);
        ctx.closePath();
      };

      // Yacht-Rumpf (spitzer Bug vorne bei +X)
      ctx.fillStyle = y.color ?? '#ffffff';
      traceHull();
      ctx.fill();

      // Alle Decks, Kajüte & Fenster strikt innerhalb der Rumpfform zeichnen (kein Überstehen!)
      ctx.save();
      traceHull();
      ctx.clip();

      // Teakholz-Badeplattform & Achterdeck (sauber zentriert!)
      ctx.fillStyle = '#c9a976';
      ctx.fillRect(-hl, -hw * 0.72, len * 0.25, wid * 0.72);
      // Dezentes Teak-Vordeck
      ctx.fillStyle = '#d4b483';
      ctx.fillRect(hl * 0.34, -hw * 0.55, len * 0.32, wid * 0.55);

      // Feine Planken-Optik auf dem Achterdeck
      ctx.strokeStyle = 'rgba(120, 86, 46, 0.25)';
      ctx.lineWidth = 0.6;
      for (let py = -hw * 0.45; py <= hw * 0.45; py += hw * 0.3) {
        ctx.beginPath();
        ctx.moveTo(-hl + 1, py);
        ctx.lineTo(-hl + len * 0.25, py);
        ctx.stroke();
      }

      // Oberdeck / Kajüte
      ctx.fillStyle = '#f8fafc';
      roundRectPath(ctx, -hl * 0.46, -hw * 0.62, len * 0.58, wid * 0.62, 3.5);
      ctx.fill();

      // Getönte Brücken-Fenster (Akzentfarbe)
      ctx.fillStyle = y.accent ?? '#1e3a8a';
      roundRectPath(ctx, hl * 0.06, -hw * 0.46, len * 0.16, wid * 0.46, 2);
      ctx.fill();

      // Bei Megayachten: kleiner Pool & Heli-Pad sauber auf dem Oberdeck
      if (y.type === 'megayacht') {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(-hl * 0.64, -hw * 0.28, len * 0.12, wid * 0.28);
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(-hl * 0.18, 0, hw * 0.34, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();

      // Feine Rumpf-Kontur
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.55)';
      ctx.lineWidth = 0.85;
      traceHull();
      ctx.stroke();

      ctx.restore();
    }
  }

  _getPlayerPitBayProgress() {
    const startP = this.map.pitBoxRange?.start ?? 0.30;
    const endP = this.map.pitBoxRange?.end ?? 0.68;
    const playerStopP = this.map.pitStopProgress ?? 0.49;
    const bayCount = 10;
    let bestP = lerp(startP, endP, 0.5);
    let bestDist = Infinity;
    for (let i = 0; i < bayCount; i++) {
      const p = lerp(startP, endP, (i + 0.5) / bayCount);
      const dist = Math.abs(p - playerStopP);
      if (dist < bestDist) {
        bestDist = dist;
        bestP = p;
      }
    }
    return bestP;
  }

  _drawDynamicTrackOverlays(ctx, snapshot, weather) {
    const samples = this.geometry.track.samples;
    const tw = this.map.trackWidth ?? 40;

    // 1. Nässe-Glanz auf dem Asphalt
    if (weather.wetness > 0.08) {
      ctx.save();
      tracePolyline(ctx, samples, true);
      ctx.lineWidth = tw - 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = `rgba(120, 170, 200, ${weather.wetness * 0.24})`;
      ctx.stroke();
      ctx.restore();
    }

    // 1b. Hervorgehobene Ideallinie (z. B. in der Map-Vorschau)
    if (this.showRacingLineHighlight) {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < samples.length; i++) {
        const s = samples[i];
        const off = this.racingLineOffsets?.[i] ?? 0;
        const rx = s.x + s.nx * off;
        const ry = s.y + s.ny * off;
        if (i === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      }
      ctx.closePath();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.lineWidth = 4.0;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.92)';
      ctx.stroke();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
      ctx.setLineDash([8, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 2. Blau-Gelb blinkende Boxengasse + exakte Spieler-Boxenbucht (wie Safety-Car-Streckenblinken!)
    const pitCallActive = snapshot?.pitCall?.requested || snapshot?.player?.inPitBox;
    if (pitCallActive) {
      const pitSamples = this.geometry.pitLane.samples;
      const pw = this.map.pitLaneWidth ?? 18;
      // Wechselt sanft zwischen Blau (#38bdf8) und Gelb (#facc15)
      const wave = Math.sin(this.time * 5.2);
      const isBluePhase = wave >= 0;
      const alpha = 0.22 + Math.abs(wave) * 0.36;
      const blinkStroke = isBluePhase
        ? `rgba(56, 189, 248, ${alpha})`
        : `rgba(250, 204, 21, ${alpha})`;

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      tracePolyline(ctx, pitSamples, false);
      ctx.lineWidth = pw + 10;
      ctx.strokeStyle = blinkStroke;
      ctx.stroke();

      // Exakte eigene Boxenbucht im Takt hervorheben (keine verschobene Box mehr!)
      const bayP = this._getPlayerPitBayProgress();
      const bayPt = this.geometry.pitLane.sampleAtProgress(bayP);
      ctx.translate(bayPt.x, bayPt.y);
      ctx.rotate(bayPt.angle);
      ctx.fillStyle = isBluePhase
        ? `rgba(56, 189, 248, ${0.18 + Math.abs(wave) * 0.26})`
        : `rgba(250, 204, 21, ${0.18 + Math.abs(wave) * 0.26})`;
      ctx.strokeStyle = isBluePhase ? '#38bdf8' : '#facc15';
      ctx.lineWidth = 2.0;
      ctx.fillRect(-10, -pw * 0.42, 20, pw * 0.84);
      ctx.strokeRect(-10, -pw * 0.42, 20, pw * 0.84);
      ctx.restore();
    }

    // 3. Gelbe-Flagge-Sektor-Warnung
    if (snapshot?.flagState === TRACK_FLAGS.YELLOW && snapshot.yellowSectorProgress !== null) {
      const yPt = this.geometry.track.sampleAtProgress(snapshot.yellowSectorProgress);
      const pulse = 0.4 + Math.sin(this.time * 9) * 0.4;
      ctx.save();
      ctx.strokeStyle = `rgba(250, 204, 21, ${pulse})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(yPt.x, yPt.y, tw * 0.9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Safety-Car-Hinweis entlang der Leitplanken (leichtes Amber-Blinken)
    if (snapshot?.flagState === TRACK_FLAGS.SAFETY_CAR) {
      const pulse = 0.16 + Math.abs(Math.sin(this.time * 4.2)) * 0.22;
      ctx.save();
      tracePolyline(ctx, samples, true);
      ctx.lineWidth = tw + 11;
      ctx.strokeStyle = `rgba(245, 158, 11, ${pulse})`;
      ctx.stroke();
      ctx.restore();
    }

    // 5. Boxenstopp-Crew-Figuren exakt an der eigenen Boxenbucht
    if (snapshot?.player?.inPitBox || snapshot?.pitCall?.requested) {
      const stopPt = this.geometry.pitLane.sampleAtProgress(this._getPlayerPitBayProgress());
      const anim = snapshot?.player?.inPitBox ? Math.sin(this.time * 22) * 0.8 : 0;
      ctx.save();
      ctx.translate(stopPt.x, stopPt.y);
      ctx.rotate(stopPt.angle);
      const crewOffsets = [
        [-6, -11 - anim], [6, -11 + anim],
        [-6, 11 + anim], [6, 11 - anim],
        [13, 0],
      ];
      for (const [cx, cy] of crewOffsets) {
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(cx, cy, 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(cx, cy, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // --- Autos & Safety Car ---

  _drawVehicles(ctx, snapshot) {
    if (!snapshot) return;

    // 1. Safety Car zeichnen (falls aktiv)
    if (snapshot.safetyCar?.active) {
      this._drawSafetyCar(ctx, snapshot.safetyCar);
    }

    const drivers = snapshot.drivers ?? [];
    // Sortieren: DNF unten -> KI -> Spieler zuletzt obenauf
    const ordered = [...drivers].sort((a, b) => {
      if (a.isPlayer !== b.isPlayer) return a.isPlayer ? 1 : -1;
      if (a.dnf !== b.dnf) return a.dnf ? -1 : 1;
      return 0;
    });

    for (const d of ordered) {
      if (d.wreckRemoved) continue;
      this._drawF1Car(ctx, d);
    }
  }

  _drawSafetyCar(ctx, sc) {
    ctx.save();
    ctx.translate(sc.x, sc.y);
    ctx.rotate(sc.angle);
    ctx.scale(0.88, 0.88);

    // Schatten
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    roundRectPath(ctx, -10.5 + 2, -5.2 + 2.2, 21, 10.4, 2.8);
    ctx.fill();

    // Silberne GT-Karosserie
    ctx.fillStyle = '#e5e7eb';
    roundRectPath(ctx, -10.5, -5.0, 21, 10.0, 2.8);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // Rote Racing-Streifen & Flankenakzente
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-9.2, -1.1, 18.4, 2.2);
    ctx.fillRect(-8.5, -4.6, 5.5, 1.1);
    ctx.fillRect(-8.5, 3.5, 5.5, 1.1);

    // Heckflügel (dunkel)
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-11.2, -4.6, 2.0, 9.2);

    // Front-Scheinwerfer (warmweiß)
    ctx.fillStyle = '#fef9c3';
    ctx.fillRect(9.2, -3.9, 1.5, 2.1);
    ctx.fillRect(9.2, 1.8, 1.5, 2.1);

    // Rote Rücklichter
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(-10.8, -3.8, 1.2, 2.0);
    ctx.fillRect(-10.8, 1.8, 1.2, 2.0);

    // Getönte Windschutzscheibe & Dach
    ctx.fillStyle = '#0f172a';
    roundRectPath(ctx, -4.2, -3.7, 8.6, 7.4, 1.5);
    ctx.fill();

    // Alternierender oranger LED-Lichtbalken auf dem Dach
    const blinkPhase = Math.floor(this.time * 9) % 2;
    const leftAmber = blinkPhase === 0;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-1.5, -3.6, 3.0, 7.2);
    ctx.fillStyle = leftAmber ? '#f97316' : '#fde047';
    ctx.fillRect(-1.2, -3.3, 2.4, 3.1);
    ctx.fillStyle = leftAmber ? '#fde047' : '#f97316';
    ctx.fillRect(-1.2, 0.2, 2.4, 3.1);

    // Pulsierendes orangefarbenes Leucht-Halo
    const glowY = leftAmber ? -2.0 : 2.0;
    const g = ctx.createRadialGradient(0, glowY, 1, 0, glowY, 17);
    g.addColorStop(0, 'rgba(249, 115, 22, 0.65)');
    g.addColorStop(0.5, 'rgba(245, 158, 11, 0.25)');
    g.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, glowY, 17, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Kompaktes aufrechtes "SC"-Label über dem Safety Car
    const scaleFix = clamp(1 / Math.max(0.6, this.camera.zoom * 0.9), 0.55, 1.25);
    ctx.save();
    ctx.translate(sc.x, sc.y - 16 * scaleFix);
    ctx.scale(scaleFix, scaleFix);
    roundRectPath(ctx, -13, -7, 26, 13, 3.5);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
    ctx.fill();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.font = '800 8.5px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fde047';
    ctx.fillText('SC', 0, 0.4);
    ctx.restore();
  }

  _drawF1Car(ctx, d) {
    const tyreColor = TYRE_COMPOUNDS[d.tyreCompound]?.color ?? '#eab308';
    const isTunnel = Boolean(d.inTunnel);

    ctx.save();
    if (d.dnf) {
      ctx.globalAlpha = clamp(d.wreckAlpha ?? 1, 0, 1);
    }
    ctx.translate(d.x, d.y);
    ctx.rotate(d.angle);
    ctx.scale(CAR_COLLISION.visualScale, CAR_COLLISION.visualScale);

    const bodyColor = d.bodyColor ?? d.color ?? '#ef4444';
    const accentColor = d.accent ?? '#fde047';
    const wingColor = d.wingColor ?? accentColor;
    const noseAccent = d.noseAccent ?? null;
    const isHighlighted = Boolean(this.highlightedDriverId && d.id === this.highlightedDriverId);

    // Markierungs-Halo für per Rangliste ausgewähltes Auto (pulsierend in Teamfarbe)
    if (isHighlighted) {
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 6.4);
      const rx = 15.8 + pulse * 3.0;
      const ry = 10.2 + pulse * 2.2;
      ctx.strokeStyle = 'rgba(9, 13, 19, 0.78)';
      ctx.lineWidth = 4.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = d.color ?? '#fde047';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (d.isPlayer && !d.dnf) {
      // Dezenter Spieler-Fokus-Ring (auffälliger Cyan-Halo passend zu #00E5FF)
      const ringAlpha = 0.42 + Math.sin(this.time * 5.2) * 0.18;
      ctx.strokeStyle = `rgba(0, 229, 255, ${ringAlpha})`;
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.ellipse(0, 0, 14.5, 8.8, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Bodenschatten
    if (!isTunnel) {
      ctx.fillStyle = 'rgba(10, 12, 16, 0.38)';
      ctx.beginPath();
      ctx.ellipse(1.5, 2.2, 10.2, 4.9, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // --- 4 offene F1-Räder mit sichtbarer Reifenfarbe ---
    const wheels = [
      { x: 5.5, y: -4.8, w: 4.4, h: 2.3 }, // vorne links
      { x: 5.5, y: 4.8, w: 4.4, h: 2.3 },  // vorne rechts
      { x: -6.2, y: -5.0, w: 5.0, h: 2.8 }, // hinten links
      { x: -6.2, y: 5.0, w: 5.0, h: 2.8 },  // hinten rechts
    ];
    for (const wh of wheels) {
      ctx.fillStyle = '#14171c';
      roundRectPath(ctx, wh.x - wh.w / 2, wh.y - wh.h / 2, wh.w, wh.h, 0.9);
      ctx.fill();
      // Farbiger Reifenmischungs-Streifen (Rot / Gelb / Weiß / Grün)
      ctx.strokeStyle = tyreColor;
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(wh.x - wh.w * 0.35, wh.y + (wh.y < 0 ? -wh.h * 0.38 : wh.h * 0.38));
      ctx.lineTo(wh.x + wh.w * 0.35, wh.y + (wh.y < 0 ? -wh.h * 0.38 : wh.h * 0.38));
      ctx.stroke();
    }

    // --- Frontflügel ---
    ctx.fillStyle = wingColor;
    roundRectPath(ctx, 8.2, -5.6, 2.6, 11.2, 0.8);
    ctx.fill();
    ctx.fillStyle = bodyColor;
    ctx.fillRect(8.4, -3.4, 1.8, 6.8);

    // --- Heckflügel (öffnet leicht bei DRS) ---
    const wingW = d.drsActive ? 1.8 : 2.9;
    ctx.fillStyle = d.drsActive ? '#10b981' : wingColor;
    roundRectPath(ctx, -10.8, -4.6, wingW, 9.2, 0.6);
    ctx.fill();

    // --- Schlankes Chassis / Nase & Seitenkästen ---
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.moveTo(9.4, 0);
    ctx.lineTo(4.0, 2.1);
    ctx.lineTo(1.2, 4.1);
    ctx.lineTo(-5.8, 3.6);
    ctx.lineTo(-9.2, 1.6);
    ctx.lineTo(-9.2, -1.6);
    ctx.lineTo(-5.8, -3.6);
    ctx.lineTo(1.2, -4.1);
    ctx.lineTo(4.0, -2.1);
    ctx.closePath();
    ctx.fill();
    // Feine Außenkontur, damit weiße / hellgraue Autos kontrastreich bleiben
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.lineWidth = 0.7;
    ctx.stroke();

    // Team-Akzentstreifen auf der Nase / Motorabdeckung
    ctx.fillStyle = accentColor;
    ctx.fillRect(-5.5, -1.0, 10.5, 2.0);
    if (noseAccent) {
      ctx.fillStyle = noseAccent;
      ctx.fillRect(4.8, -1.1, 3.0, 2.2);
    }

    // Cockpit & Fahrerhelm
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(-0.4, 0, 2.9, 1.75, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = d.isPlayer ? '#fde047' : '#f8fafc';
    ctx.beginPath();
    ctx.arc(-0.1, 0, 1.35, 0, Math.PI * 2);
    ctx.fill();

    // Abdunkelung & leuchtende rote Rücklichter im Tunnel!
    if (isTunnel) {
      ctx.fillStyle = 'rgba(8, 12, 18, 0.48)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 11.2, 6.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Leuchtendes rotes ERS/Regen-Rücklicht + Glow
      const glow = ctx.createRadialGradient(-10.4, 0, 0.5, -10.4, 0, 10.5);
      glow.addColorStop(0, 'rgba(255, 40, 40, 0.98)');
      glow.addColorStop(0.35, 'rgba(239, 68, 68, 0.58)');
      glow.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(-10.4, 0, 10.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ff3b3b';
      ctx.fillRect(-11.2, -1.3, 2.0, 2.6);

      // Dezente Front-Reflektion auf dem Tunnelasphalt
      const frontGlow = ctx.createRadialGradient(11.5, 0, 0.5, 11.5, 0, 8.5);
      frontGlow.addColorStop(0, 'rgba(255, 248, 220, 0.35)');
      frontGlow.addColorStop(1, 'rgba(255, 248, 220, 0)');
      ctx.fillStyle = frontGlow;
      ctx.beginPath();
      ctx.arc(11.5, 0, 8.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // DNF / Unfall-Markierung
    if (d.dnf) {
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-4, -4);
      ctx.lineTo(4, 4);
      ctx.moveTo(4, -4);
      ctx.lineTo(-4, 4);
      ctx.stroke();
    }

    ctx.restore();
  }

  // --- Tunnel-Effekt (halbtransparentes Dach über `tunnelRange`) ---

  _drawTunnelRoof(ctx, snapshot) {
    const tr = this.map.tunnelRange;
    if (!tr) return;

    const samples = this.geometry.track.samples;
    const roofPts = samples.filter((s) => isProgressInRange(s.progress, tr));
    if (roofPts.length < 2) return;

    const tw = this.map.trackWidth ?? 44;

    ctx.save();
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';

    // 1. Dunkles Tunnel-Halbdunkel unter dem Dach (damit Autos darunter abgedunkelt wirken)
    tracePolyline(ctx, roofPts, false);
    ctx.lineWidth = tw + 4;
    ctx.strokeStyle = 'rgba(12, 16, 24, 0.44)';
    ctx.stroke();

    // 2. Halbtransparentes Betondach
    tracePolyline(ctx, roofPts, false);
    ctx.lineWidth = tw + 16;
    ctx.strokeStyle = 'rgba(84, 92, 104, 0.56)';
    ctx.stroke();

    // 3. Innere Dach-Kanten & Licht-Schlitze
    tracePolyline(ctx, roofPts, false);
    ctx.lineWidth = tw + 11;
    ctx.strokeStyle = 'rgba(148, 158, 172, 0.24)';
    ctx.stroke();

    // 4. Quer-Rippen / Lüftungsträger für Diorama-Architekturgefühl
    const step = Math.max(4, Math.floor(roofPts.length / 10));
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.32)';
    ctx.lineWidth = 2;
    for (let i = step; i < roofPts.length - 1; i += step) {
      const p = roofPts[i];
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle + Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(-(tw + 14) * 0.5, 0);
      ctx.lineTo((tw + 14) * 0.5, 0);
      ctx.stroke();
      ctx.restore();
    }

    // 5. Tunnel-Eingang & Ausgang Portale
    for (const portal of [roofPts[0], roofPts[roofPts.length - 1]]) {
      ctx.save();
      ctx.translate(portal.x, portal.y);
      ctx.rotate(portal.angle + Math.PI / 2);
      ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
      ctx.fillRect(-(tw + 16) * 0.5, -2.5, tw + 16, 5);
      ctx.restore();
    }

    // 6. Dezente Tunnel-Beschriftung entlang der Dach-Normale (in Map-Vorschau ausgeblendet)
    if (!this.previewMode) {
      const mid = roofPts[Math.floor(roofPts.length / 2)];
      ctx.font = '700 10px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(241, 245, 249, 0.80)';
      ctx.fillText('TUNNEL LOUIS II', mid.x, mid.y - 32);
    }

    // 7. Rote Rücklicht-Schimmer zusätzlich ÜBER dem halbtransparenten Dach
    const drivers = snapshot?.drivers ?? [];
    for (const d of drivers) {
      if (!d.inTunnel || d.dnf) continue;
      const rearOff = 10.5 * CAR_COLLISION.visualScale;
      const rx = d.x - Math.cos(d.angle) * rearOff;
      const ry = d.y - Math.sin(d.angle) * rearOff;
      const g = ctx.createRadialGradient(rx, ry, 0.5, rx, ry, 9.5);
      g.addColorStop(0, 'rgba(255, 55, 55, 0.82)');
      g.addColorStop(0.5, 'rgba(239, 68, 68, 0.30)');
      g.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(rx, ry, 9.5, 0, Math.PI * 2);
      ctx.fill();

      // Markiertes Auto auch im Tunnel klar sichtbar halten
      if (this.highlightedDriverId && d.id === this.highlightedDriverId) {
        ctx.save();
        ctx.translate(d.x, d.y);
        ctx.rotate(d.angle);
        ctx.scale(CAR_COLLISION.visualScale, CAR_COLLISION.visualScale);
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 6.4);
        ctx.strokeStyle = d.color ?? '#fde047';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(0, 0, 15.8 + pulse * 3.0, 10.2 + pulse * 2.2, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  // --- Labels ("YOU" & Kurvennamen) ---

  _drawCornerLabels(ctx) {
    const markers = this.map.cornerMarkers;
    if (!Array.isArray(markers)) return;
    const zoom = this.camera.zoom;
    const alpha = this.previewMode ? 0.96 : clamp(1 - (zoom - 1.2) * 0.45, 0.15, 0.80);
    if (alpha <= 0.16) return;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const m of markers) {
      if (m.name === 'Tunnel' && !this.previewMode) continue; // im Rennen über Tunneldach beschriftet
      const pt = this.geometry.track.sampleWithOffset(m.progress, m.offset ?? -34);

      if (this.previewMode && m.num) {
        const badgeText = m.num;
        const labelText = m.name;
        ctx.font = '800 9.5px ui-sans-serif, system-ui, sans-serif';
        const bw = Math.max(18, ctx.measureText(badgeText).width + 8);
        ctx.font = '700 10.5px ui-sans-serif, system-ui, sans-serif';
        const tw = ctx.measureText(labelText).width;
        const totalW = bw + tw + 10;

        ctx.fillStyle = 'rgba(11, 14, 19, 0.88)';
        roundRectPath(ctx, pt.x - totalW * 0.5, pt.y - 9.5, totalW, 19, 5);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = '#e10600';
        roundRectPath(ctx, pt.x - totalW * 0.5 + 2.5, pt.y - 7, bw, 14, 3.5);
        ctx.fill();

        ctx.font = '800 9px ui-sans-serif, system-ui, sans-serif';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(badgeText, pt.x - totalW * 0.5 + 2.5 + bw * 0.5, pt.y + 0.3);

        ctx.font = '700 10px ui-sans-serif, system-ui, sans-serif';
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(labelText, pt.x - totalW * 0.5 + 6 + bw + tw * 0.5, pt.y + 0.3);
      } else {
        const text = m.num && !m.name.includes(m.num) ? `${m.name} (${m.num})` : m.name;
        ctx.font = '600 10px ui-sans-serif, system-ui, sans-serif';
        ctx.fillStyle = `rgba(15, 23, 42, ${alpha * 0.78})`;
        ctx.fillText(text, pt.x + 0.8, pt.y + 0.8);
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.96})`;
        ctx.fillText(text, pt.x, pt.y);
      }
    }
    ctx.restore();
  }

  _drawCarLabels(ctx, snapshot) {
    const scaleFix = clamp(1 / Math.max(0.55, this.camera.zoom * 0.85), 0.52, 1.32);

    const drawTag = (driver, label, accentColor, isStrong = false) => {
      ctx.save();
      ctx.translate(driver.x, driver.y - (isStrong ? 21 : 17) * scaleFix);
      ctx.scale(scaleFix, scaleFix);

      ctx.font = '800 9.5px ui-sans-serif, system-ui, sans-serif';
      const textW = ctx.measureText(label).width;
      const w = Math.max(36, textW + 12);
      const h = isStrong ? 16 : 15;

      ctx.fillStyle = isStrong ? 'rgba(9, 13, 19, 0.96)' : 'rgba(15, 23, 42, 0.92)';
      roundRectPath(ctx, -w / 2, -h / 2, w, h, 3.5);
      ctx.fill();
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = isStrong ? 1.8 : 1.4;
      ctx.stroke();

      // Kleiner Zeigerpfeil nach unten
      ctx.fillStyle = accentColor;
      ctx.beginPath();
      ctx.moveTo(-3.5, h / 2 - 0.5);
      ctx.lineTo(3.5, h / 2 - 0.5);
      ctx.lineTo(0, h / 2 + 4.5);
      ctx.closePath();
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = driver.isPlayer ? '#fde047' : '#f8fafc';
      ctx.fillText(label, 0, 0.4);
      ctx.restore();
    };

    const player = snapshot.player;
    if (player) {
      const playerHl = Boolean(this.highlightedDriverId && player.id === this.highlightedDriverId);
      drawTag(player, 'YOU', '#00E5FF', playerHl);
    }

    if (this.highlightedDriverId && (!player || this.highlightedDriverId !== player.id)) {
      const target = snapshot.drivers?.find((d) => d.id === this.highlightedDriverId);
      if (target) {
        drawTag(target, `P${target.position} ${target.code}`, target.color ?? '#fde047', true);
      }
    }
  }

  // --- Partikel (Gischt bei Regen, Rauch & Funken bei Verbremsern / Crashes) ---

  _spawnParticles(snapshot, dt) {
    const weather = snapshot.weather ?? { wetness: 0 };
    const drivers = snapshot.drivers ?? [];
    const maxParticles = 340;
    if (this.particles.length >= maxParticles) return;

    for (const d of drivers) {
      if (this.particles.length >= maxParticles) break;

      // 1. Rauch über verunfallten Autos (nur solange noch nicht geräumt)
      if (d.dnf && d.crashed) {
        if (!d.wreckRemoved && (d.wreckAlpha ?? 1) > 0.2 && Math.random() < dt * 10) {
          this.particles.push({
            layer: 'front',
            type: 'smoke',
            x: d.x + (Math.random() - 0.5) * 6,
            y: d.y + (Math.random() - 0.5) * 6,
            vx: 8 + (Math.random() - 0.5) * 10,
            vy: -14 - Math.random() * 12,
            life: 0,
            maxLife: 0.9 + Math.random() * 0.6,
            size: 3.5 + Math.random() * 3.5,
            color: 'rgba(115, 120, 128, 0.52)',
          });
        }
        continue;
      }

      if (d.inPitBox || d.speedKmh < 55) continue;

      const rearOff = 10.5 * CAR_COLLISION.visualScale;
      const bx = d.x - Math.cos(d.angle) * rearOff;
      const by = d.y - Math.sin(d.angle) * rearOff;

      // 2. Weiße Gischt hinter den Autos auf nasser Strecke
      if (weather.wetness > 0.16 && !d.inTunnel) {
        const spawnChance = weather.wetness * (d.speedKmh / 240) * (d.isPlayer ? 28 : 11) * dt;
        if (Math.random() < spawnChance) {
          const spread = (Math.random() - 0.5) * 6.5;
          const nx = -Math.sin(d.angle);
          const ny = Math.cos(d.angle);
          this.particles.push({
            layer: 'behind',
            type: 'spray',
            x: bx + nx * spread,
            y: by + ny * spread,
            vx: -Math.cos(d.angle) * (14 + Math.random() * 16) + nx * spread * 1.4,
            vy: -Math.sin(d.angle) * (14 + Math.random() * 16) + ny * spread * 1.4,
            life: 0,
            maxLife: 0.34 + Math.random() * 0.25,
            size: 2.2 + weather.wetness * 3.8,
            color: 'rgba(241, 248, 255, 0.52)',
          });
        }
      }

      // 3. Kleiner Verbremser-Rauch (abgefahrene Reifen, starkes Abbremsen oder PUSH in Kurven)
      const isBrakingHard = d.isPlayer && (this.lastPlayerSpeedKmh - d.speedKmh > 18);
      const lowTyrePush = d.strategyMode === 'PUSH' && d.tyreLife < 45;
      if ((isBrakingHard || (lowTyrePush && Math.random() < 0.12)) && Math.random() < (d.isPlayer ? 0.55 : 0.08)) {
        this.particles.push({
          layer: 'behind',
          type: 'smoke',
          x: d.x + Math.cos(d.angle) * 4 + (Math.random() - 0.5) * 5,
          y: d.y + Math.sin(d.angle) * 4 + (Math.random() - 0.5) * 5,
          vx: -Math.cos(d.angle) * 8 + (Math.random() - 0.5) * 8,
          vy: -Math.sin(d.angle) * 8 + (Math.random() - 0.5) * 8,
          life: 0,
          maxLife: 0.42 + Math.random() * 0.28,
          size: 2.6 + Math.random() * 2.2,
          color: 'rgba(235, 238, 242, 0.48)',
        });
      }

      // 4. Kleine Funken auf Vollgas-Geraden / Tunnelausgang
      if (d.speedKmh > 230 && Math.random() < (d.isPlayer ? 0.35 : 0.06)) {
        this.particles.push({
          layer: 'front',
          type: 'spark',
          x: bx,
          y: by,
          vx: -Math.cos(d.angle) * (48 + Math.random() * 34) + (Math.random() - 0.5) * 16,
          vy: -Math.sin(d.angle) * (48 + Math.random() * 34) + (Math.random() - 0.5) * 16,
          life: 0,
          maxLife: 0.18 + Math.random() * 0.12,
          size: 1.5,
          color: Math.random() > 0.4 ? '#fde047' : '#fb923c',
        });
      }

      if (d.isPlayer) {
        this.lastPlayerSpeedKmh = d.speedKmh;
      }
    }
  }

  _updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.vy *= 0.96;
    }
  }

  _drawParticles(ctx, layer) {
    ctx.save();
    for (const p of this.particles) {
      if (p.layer !== layer) continue;
      const t = p.life / p.maxLife;
      const alpha = 1 - t;
      ctx.globalAlpha = alpha;
      if (p.type === 'spark') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.04, p.y - p.vy * 0.04);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 + t * 0.9), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // --- Wolken-Schatten & Bildschirm-Wetter ---

  _drawCloudShadows(ctx, weather) {
    const strength = clamp((weather.wetness - 0.05) * 0.34, 0, 0.24);
    if (strength <= 0.01) return;

    ctx.save();
    for (const c of this.clouds) {
      const x = ((c.x + this.time * c.speed) % (this.worldWidth + c.rx * 2)) - c.rx;
      const y = c.y + Math.sin(this.time * 0.15 + c.phase) * 28;
      const grad = ctx.createRadialGradient(x, y, 20, x, y, c.rx);
      grad.addColorStop(0, `rgba(45, 58, 72, ${strength})`);
      grad.addColorStop(1, 'rgba(45, 58, 72, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(x, y, c.rx, c.ry, -0.18, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawScreenAtmosphere(ctx, snapshot, weather, dt) {
    // Kühler, bedeckter Himmel-Ton bei Regen
    if (weather.wetness > 0.1) {
      ctx.fillStyle = `rgba(38, 60, 82, ${clamp(weather.wetness * 0.22, 0, 0.18)})`;
      ctx.fillRect(0, 0, this.viewWidth, this.viewHeight);
    }

    // Feine Regen-Streifen
    if (weather.rainIntensity > 0.05) {
      const activeCount = Math.floor(this.rainDrops.length * clamp(weather.rainIntensity, 0, 1));
      ctx.save();
      ctx.strokeStyle = 'rgba(220, 236, 250, 0.42)';
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      for (let i = 0; i < activeCount; i++) {
        const d = this.rainDrops[i];
        d.x = (d.x - dt * d.speed * 0.18 + 1) % 1;
        d.y = (d.y + dt * d.speed * 1.1) % 1;
        const px = d.x * this.viewWidth;
        const py = d.y * this.viewHeight;
        ctx.moveTo(px, py);
        ctx.lineTo(px - d.len * 0.22, py + d.len);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Leichte dunkle Diorama-Vignette (bei Nachtrennen atmosphärischer an den Rändern)
    const isNight = Boolean(this.map.isNightRace);
    const vig = ctx.createRadialGradient(
      this.viewWidth * 0.5,
      this.viewHeight * 0.5,
      Math.min(this.viewWidth, this.viewHeight) * (isNight ? 0.30 : 0.36),
      this.viewWidth * 0.5,
      this.viewHeight * 0.5,
      Math.max(this.viewWidth, this.viewHeight) * 0.72
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, isNight ? 'rgba(4, 7, 15, 0.48)' : 'rgba(6, 20, 30, 0.22)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, this.viewWidth, this.viewHeight);

    // Subtiler Amber-Rahmenpuls bei Safety Car
    if (snapshot?.flagState === TRACK_FLAGS.SAFETY_CAR) {
      const pulse = 0.25 + Math.abs(Math.sin(this.time * 4)) * 0.35;
      ctx.strokeStyle = `rgba(245, 158, 11, ${pulse})`;
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, this.viewWidth - 6, this.viewHeight - 6);
    }
  }
}

/**
 * Praktische Factory-Funktion zum Erstellen eines Renderers.
 */
export function createRaceRenderer(canvas, map, options = {}) {
  return new MonacoRenderer(canvas, map, options);
}

export default createRaceRenderer;
