/**
 * Circuit de Monaco — Streckendaten & Spline-Template (ES-Modul)
 *
 * Koordinatensystem:
 * - Logische Canvas-Welt: 1600 × 1000 px
 * - Orientierung & Proportionen am echten Circuit de Monaco orientiert
 *   (Start/Ziel schräg nach NO -> Sainte Dévote (1) als höchster Punkt ->
 *    Beau Rivage (2) schräg nach SO hinab -> Massenet (3) -> Casino (4) ->
 *    Mirabeau Haute (5) -> vertikale Haarnadel (6, nach Norden geöffnet) ->
 *    Mirabeau Bas (7) -> Portier (8) -> Tunnel (9) -> Nouvelle Chicane (10/11) ->
 *    Tabac (12) -> Louis Chiron (13/14) -> Piscine (15–17) -> La Rascasse (18) ->
 *    Anthony Noghès (19) -> Start/Ziel).
 * - Alle Progress-Werte (0..1) beziehen sich auf die bogenlängen-parametrisierte
 *   Catmull-Rom-Mittellinie ab Start/Ziel (Index 0).
 *
 * Hinweis für weitere Strecken (z. B. maps/spa.js):
 * Exportiere ein Objekt mit identischer Struktur (`id`, `name`, `laps`,
 * `worldSize`, `trackPoints`, `trackWidth`, `pitLanePoints`, `tunnelRange`,
 * `drsZones`, `overtakeDifficulty`, `safetyCarChance`, `harborPolygon`,
 * `yachts`, `buildings`, `trees`, `parks`, `palette`) – `engine.js` und
 * `renderer.js` können dann über die unten exportierten Hilfsfunktionen
 * jede Strecke laden.
 */

/**
 * Berechnet einen Punkt auf einem kubischen Catmull-Rom-Spline-Segment.
 */
export function catmullRomPoint(p0, p1, p2, p3, t, tension = 0.5) {
  const t2 = t * t;
  const t3 = t2 * t;
  const s = tension;

  const m1x = s * (p2.x - p0.x);
  const m1y = s * (p2.y - p0.y);
  const m2x = s * (p3.x - p1.x);
  const m2y = s * (p3.y - p1.y);

  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;

  return {
    x: h00 * p1.x + h10 * m1x + h01 * p2.x + h11 * m2x,
    y: h00 * p1.y + h10 * m1y + h01 * p2.y + h11 * m2y,
  };
}

/**
 * Normalisiert einen Progress-Wert in den Bereich [0, 1) (geschlossen)
 * bzw. klemmt ihn auf [0, 1] (offen).
 */
export function normalizeProgress(progress, closed = true) {
  if (closed) {
    const mod = progress % 1;
    return mod < 0 ? mod + 1 : mod;
  }
  return Math.max(0, Math.min(1, progress));
}

/**
 * Lineare Interpolation eines Winkels über den kürzesten Bogen.
 */
function lerpAngle(a, b, t) {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/**
 * Interpoliert einen Punktpfad (geschlossen oder offen) zu einer glatten
 * Liste von Stützpunkten inklusive Tangente, Normale, Winkel, kumulierter
 * Bogenlänge und Ziel-Geschwindigkeitsfaktor.
 */
export function sampleSpline(points, closed = true, samplesPerSegment = 20, tension = 0.5) {
  const n = points.length;
  if (n < 2) {
    throw new Error('Spline benötigt mindestens 2 Kontrollpunkte.');
  }

  const segmentCount = closed ? n : n - 1;
  const raw = [];

  for (let i = 0; i < segmentCount; i++) {
    const p0 = closed ? points[(i - 1 + n) % n] : points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = closed ? points[(i + 1) % n] : points[i + 1];
    const p3 = closed ? points[(i + 2) % n] : points[Math.min(n - 1, i + 2)];

    const sf1 = p1.speedFactor ?? 1;
    const sf2 = p2.speedFactor ?? 1;

    const steps = !closed && i === segmentCount - 1 ? samplesPerSegment + 1 : samplesPerSegment;
    for (let s = 0; s < steps; s++) {
      const t = s / samplesPerSegment;
      const pos = catmullRomPoint(p0, p1, p2, p3, t, tension);
      raw.push({
        x: pos.x,
        y: pos.y,
        speedFactor: sf1 + (sf2 - sf1) * t,
        segmentIndex: i,
        controlCorner: s === 0 ? (p1.corner ?? p1.name ?? null) : null,
      });
    }
  }

  let totalLength = 0;
  const lengths = [0];
  for (let i = 1; i < raw.length; i++) {
    totalLength += Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y);
    lengths.push(totalLength);
  }
  if (closed) {
    totalLength += Math.hypot(raw[0].x - raw[raw.length - 1].x, raw[0].y - raw[raw.length - 1].y);
  }

  const samples = raw.map((pt, i) => {
    const prev = closed ? raw[(i - 1 + raw.length) % raw.length] : raw[Math.max(0, i - 1)];
    const next = closed ? raw[(i + 1) % raw.length] : raw[Math.min(raw.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const mag = Math.hypot(dx, dy) || 1;
    const tx = dx / mag;
    const ty = dy / mag;
    // Rechte Normale in Fahrtrichtung (auf Canvas +Y nach unten)
    const nx = -ty;
    const ny = tx;
    return {
      x: pt.x,
      y: pt.y,
      tx,
      ty,
      nx,
      ny,
      angle: Math.atan2(ty, tx),
      speedFactor: pt.speedFactor,
      length: lengths[i],
      progress: totalLength > 0 ? lengths[i] / totalLength : 0,
      segmentIndex: pt.segmentIndex,
      controlCorner: pt.controlCorner,
    };
  });

  return { samples, totalLength, closed };
}

/**
 * Erstellt eine performante Lookup-Struktur mit gleichmäßiger
 * Bogenlängen-Interpolation für Physik (`engine.js`) und Grafik (`renderer.js`).
 */
export function buildTrackLookup(points, closed = true, samplesPerSegment = 20, tension = 0.5) {
  const { samples, totalLength } = sampleSpline(points, closed, samplesPerSegment, tension);
  const count = samples.length;

  function sampleAtProgress(progress) {
    const p = normalizeProgress(progress, closed);
    const targetLen = p * totalLength;

    let lo = 0;
    let hi = count - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (samples[mid].length <= targetLen) lo = mid;
      else hi = mid - 1;
    }

    const a = samples[lo];
    const isWrap = closed && lo === count - 1;
    const b = isWrap ? samples[0] : samples[Math.min(count - 1, lo + 1)];
    const segEndLen = isWrap ? totalLength : b.length;
    const segLen = Math.max(1e-6, segEndLen - a.length);
    const t = Math.max(0, Math.min(1, (targetLen - a.length) / segLen));

    const angle = lerpAngle(a.angle, b.angle, t);
    const tx = Math.cos(angle);
    const ty = Math.sin(angle);

    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      tx,
      ty,
      nx: -ty,
      ny: tx,
      angle,
      speedFactor: a.speedFactor + (b.speedFactor - a.speedFactor) * t,
      progress: p,
      distance: targetLen,
    };
  }

  function sampleWithOffset(progress, lateralOffset = 0) {
    const s = sampleAtProgress(progress);
    return {
      ...s,
      x: s.x + s.nx * lateralOffset,
      y: s.y + s.ny * lateralOffset,
    };
  }

  function findNearestProgress(x, y) {
    let bestIdx = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i < count; i++) {
      const dx = samples[i].x - x;
      const dy = samples[i].y - y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
    return {
      progress: samples[bestIdx].progress,
      distance: Math.sqrt(bestDistSq),
      sample: samples[bestIdx],
    };
  }

  return {
    samples,
    totalLength,
    closed,
    sampleAtProgress,
    sampleWithOffset,
    findNearestProgress,
  };
}

/**
 * Erzeugt sowohl Hauptstrecken- als auch Boxengassen-Lookup für ein Map-Objekt.
 */
export function getTrackGeometry(map = monacoMap, options = {}) {
  const trackSamplesPerSeg = options.trackSamplesPerSegment ?? 22;
  const pitSamplesPerSeg = options.pitSamplesPerSegment ?? 18;
  const tension = options.tension ?? 0.5;

  return {
    track: buildTrackLookup(map.trackPoints, true, trackSamplesPerSeg, tension),
    pitLane: buildTrackLookup(map.pitLanePoints, false, pitSamplesPerSeg, tension),
  };
}

/**
 * Prüft, ob ein normierter Progress-Wert innerhalb eines (ggf. wrappenden) Intervalls liegt.
 */
export function isProgressInRange(progress, range) {
  const p = normalizeProgress(progress, true);
  if (range.start <= range.end) {
    return p >= range.start && p <= range.end;
  }
  return p >= range.start || p <= range.end;
}

export const monacoMap = {
  id: 'monaco',
  name: 'Circuit de Monaco',
  shortName: 'MON',
  cityName: 'Monaco',
  grandPrixTitle: 'GRAND PRIX DE MONACO',
  country: 'Monaco',
  laps: 12,
  worldSize: { width: 1600, height: 1000 },
  trackLengthMeters: 3337,
  turnCountLabel: '1–19',

  // Realistisches schmales Monaco-Layout mit sauberem Überhol-Korridor
  trackWidth: 36,
  kerbWidth: 4.5,
  pitLaneWidth: 18,
  pitSpeedLimitFactor: 0.36,
  pitStopDurationMs: 2800,
  overtakeDifficulty: 0.9,
  overtakeDifficultyLabel: 'hoch',
  safetyCarChance: 0.55,
  weatherProfile: {
    baseTempC: 26,
    rainChance: 0.12,
  },

  // Start/Ziel liegt bei Progress 0.0 (Index 0 von trackPoints)
  startLineIndex: 0,
  startGridSlots: 20,

  // Sektoren entsprechend dem echten Circuit de Monaco
  sectors: [
    { id: 1, name: 'Sektor 1', start: 0.0, end: 0.266 },
    { id: 2, name: 'Sektor 2', start: 0.266, end: 0.688 },
    { id: 3, name: 'Sektor 3', start: 0.688, end: 1.0 },
  ],

  // Tunnel-Abschnitt (von Ausgang Portier entlang der Küstenbucht bis vor Nouvelle Chicane)
  tunnelRange: {
    start: 0.494,
    end: 0.612,
    label: 'Tunnel Louis II',
  },

  // DRS-Zone (Start/Ziel-Gerade von Anthony Noghès bis Sainte Dévote)
  drsZones: [
    {
      id: 'drs-1',
      name: 'Start/Ziel-Gerade',
      detection: 0.844, // vor La Rascasse (18)
      start: 0.930,     // Ausgang Anthony Noghès (19)
      end: 0.070,       // Anbremsen Sainte Dévote (1)
    },
  ],

  // Ein- & Ausfahrt der Boxengasse als Progress auf der Hauptstrecke (0..1)
  pitEntryProgress: 0.875, // zwischen La Rascasse (18) und Anthony Noghès (19)
  pitExitProgress: 0.049,  // direkt hinter Start/Ziel
  // Boxenstopp-Zone als normierter Bereich entlang `pitLanePoints` (0..1)
  pitBoxRange: {
    start: 0.30,
    end: 0.68,
  },
  pitStopProgress: 0.49,

  // Geschlossener Kontrollpfad für Catmull-Rom-Spline (im Uhrzeigersinn)
  // Safe-Zone: x ∈ [184..1260], y ∈ [146..809] -> komplett frei von Top-HUD,
  // rechtem Leaderboard und unterem Control-Deck!
  trackPoints: [
    // Start/Ziel-Gerade (Boulevard Albert 1er, steil nach NO wie im Original)
    { x: 320, y: 414, name: 'Start/Ziel', speedFactor: 1.0 },
    { x: 368, y: 328, speedFactor: 0.96 },
    { x: 418, y: 244, speedFactor: 0.88 },
    // 1 Sainte Dévote (höchster Punkt der Strecke)
    { x: 464, y: 174, speedFactor: 0.50 },
    { x: 516, y: 146, corner: 'Sainte Dévote (1)', speedFactor: 0.36 },
    { x: 568, y: 178, speedFactor: 0.62 },
    // 2 Beau Rivage (lange Diagonale nach SO hinab)
    { x: 642, y: 250, corner: 'Beau Rivage (2)', speedFactor: 0.88 },
    { x: 720, y: 320, speedFactor: 0.92 },
    { x: 794, y: 382, speedFactor: 0.80 },
    // 3 Massenet (scharfer Linksschwung unten hoch Richtung Casino)
    { x: 856, y: 416, corner: 'Massenet (3)', speedFactor: 0.62 },
    { x: 916, y: 398, speedFactor: 0.58 },
    { x: 944, y: 338, speedFactor: 0.66 },
    // 4 Casino Square (fast senkrechter Anstieg, dann Rechtsknick)
    { x: 948, y: 268, speedFactor: 0.62 },
    { x: 970, y: 212, corner: 'Casino (4)', speedFactor: 0.54 },
    { x: 1028, y: 196, speedFactor: 0.72 },
    // 5 Mirabeau Haute (Rechtskurve hinab in die Haarnadel)
    { x: 1094, y: 190, corner: 'Mirabeau Haute (5)', speedFactor: 0.44 },
    { x: 1134, y: 222, speedFactor: 0.38 },
    { x: 1110, y: 292, speedFactor: 0.42 },
    { x: 1076, y: 358, speedFactor: 0.42 },
    // 6 Grand Hotel / Fairmont Haarnadel (Schleife im Süden, Öffnung nach Norden!)
    { x: 1072, y: 422, corner: 'Haarnadel (6)', speedFactor: 0.24 },
    { x: 1118, y: 452, speedFactor: 0.24 },
    { x: 1158, y: 410, speedFactor: 0.38 },
    // 7 Mirabeau Bas (wieder nach NO hoch, weiche Rechtskurve nach SO zu Portier)
    { x: 1170, y: 342, speedFactor: 0.46 },
    { x: 1190, y: 280, corner: 'Mirabeau Bas (7)', speedFactor: 0.36 },
    { x: 1236, y: 284, speedFactor: 0.38 },
    { x: 1260, y: 334, speedFactor: 0.44 },
    // 8 Portier (Rechtskurve Richtung SW in den Tunnel)
    { x: 1260, y: 394, corner: 'Portier (8)', speedFactor: 0.42 },
    { x: 1226, y: 450, speedFactor: 0.68 },
    // 9 Tunnel Louis II (weiter Bogen entlang der Küstenbucht)
    { x: 1150, y: 510, speedFactor: 0.96 },
    { x: 1052, y: 556, corner: 'Tunnel (9)', speedFactor: 1.0 },
    { x: 948, y: 574, speedFactor: 1.0 },
    { x: 848, y: 552, speedFactor: 0.92 },
    { x: 770, y: 506, speedFactor: 0.78 },
    // 10/11 Nouvelle Chicane (nur noch ganz leicht angedeutet entlang der Hafengerade)
    { x: 704, y: 444, corner: 'Chicane (10/11)', speedFactor: 0.78 },
    { x: 644, y: 384, speedFactor: 0.80 },
    { x: 590, y: 330, speedFactor: 0.82 },
    // 12 Tabac (direkt unterhalb von Sainte Dévote)
    { x: 530, y: 268, corner: 'Tabac (12)', speedFactor: 0.58 },
    { x: 484, y: 290, speedFactor: 0.56 },
    // 13/14 Louis Chiron (diagonal SW rechts parallel zu Start/Ziel & Boxengasse)
    { x: 452, y: 356, corner: 'Louis Chiron (13/14)', speedFactor: 0.70 },
    { x: 428, y: 426, speedFactor: 0.66 },
    { x: 406, y: 492, speedFactor: 0.56 },
    // 15–17 Piscine / Schwimmbad-Schikane
    { x: 384, y: 556, corner: 'Piscine (15)', speedFactor: 0.52 },
    { x: 352, y: 604, corner: 'Piscine (16)', speedFactor: 0.48 },
    { x: 344, y: 668, corner: 'Piscine (17)', speedFactor: 0.56 },
    // Einfahrt La Rascasse leicht nach Osten (Fahrersicht: erst links, dann rechts)
    { x: 356, y: 740, speedFactor: 0.46 },
    // 18 La Rascasse (Haarnadel weiter östlich)
    { x: 332, y: 806, corner: 'La Rascasse (18)', speedFactor: 0.28 },
    { x: 266, y: 814, speedFactor: 0.34 }, // Boxeneinfahrt zwischen 18 & 19!
    { x: 204, y: 786, speedFactor: 0.38 },
    // 19 Anthony Noghès (Linksschwung zurück auf die Start/Ziel-Gerade)
    { x: 184, y: 724, corner: 'Anthony Noghès (19)', speedFactor: 0.44 },
    { x: 196, y: 660, speedFactor: 0.76 },
    { x: 226, y: 598, speedFactor: 0.94 },
    { x: 270, y: 508, speedFactor: 1.0 },
  ],

  // Offener Pfad für die Boxengasse (Einfahrt original zwischen 18 & 19, Ausfahrt hinter Start/Ziel)
  pitLanePoints: [
    { x: 278, y: 816, speedFactor: 0.40 }, // Boxeneinfahrt zwischen La Rascasse (18) & Anthony Noghès (19)
    { x: 272, y: 746, speedFactor: 0.36 },
    { x: 278, y: 672, speedFactor: 0.36 },
    { x: 288, y: 596, speedFactor: 0.36 }, // Tempolimit-Linie ("80")
    { x: 312, y: 522, speedFactor: 0.36 }, // Beginn Boxenstopp-Zone
    { x: 342, y: 450, speedFactor: 0.36 }, // Boxenstopp-Mitte (Teamgaragen)
    { x: 376, y: 378, speedFactor: 0.36 }, // Ende Boxenstopp-Zone
    { x: 402, y: 314, speedFactor: 0.38 },
    { x: 416, y: 248, speedFactor: 0.52 }, // Ausfahrt direkt hinter Start/Ziel
  ],

  // Markante Kurven- & Abschnittslabel (Kurven 1–19) für Diorama & Map-Vorschau
  cornerMarkers: [
    { name: 'Start/Ziel', progress: 0.0, offset: -36 },
    { name: 'Sainte Dévote', num: '1', progress: 0.087, offset: -32 },
    { name: 'Beau Rivage', num: '2', progress: 0.129, offset: -34 },
    { name: 'Massenet', num: '3', progress: 0.199, offset: 34 },
    { name: 'Casino', num: '4', progress: 0.266, offset: -34 },
    { name: 'Mirabeau H.', num: '5', progress: 0.298, offset: -34 },
    { name: 'Haarnadel', num: '6', progress: 0.371, offset: 60 },
    { name: 'Mirabeau B.', num: '7', progress: 0.440, offset: -56 },
    { name: 'Portier', num: '8', progress: 0.474, offset: -34 },
    { name: 'Tunnel', num: '9', progress: 0.543, offset: 34 },
    { name: 'Chicane', num: '10/11', progress: 0.642, offset: -34 },
    { name: 'Tabac', num: '12', progress: 0.706, offset: 32 },
    { name: 'Louis Chiron', num: '13/14', progress: 0.739, offset: -90 },
    { name: 'Piscine', num: '15–17', progress: 0.807, offset: -76 },
    { name: 'La Rascasse', num: '18', progress: 0.861, offset: -36 },
    { name: 'Anthony Noghès', num: '19', progress: 0.913, offset: -40 },
  ],

  // Grünflächen / Parks passend zur echten Topografie
  parks: [
    { x: 902, y: 144, rx: 66, ry: 28, rot: -0.18 },  // Casino-Gärten
    { x: 356, y: 174, rx: 56, ry: 28, rot: -0.58 },  // Sainte Dévote Hang
    { x: 760, y: 238, rx: 68, ry: 34, rot: 0.58 },   // Terrassen-Park über Beau Rivage
    { x: 130, y: 696, rx: 32, ry: 74, rot: 0.14 },   // Hang unter Le Rocher
    { x: 1392, y: 226, rx: 58, ry: 66, rot: 0.24 },  // Östliche Promenade
  ],

  // Mediterranes Diorama-Farbschema
  palette: {
    land: '#d9d0be',
    landAccent: '#c9bfab',
    cliff: '#b7aa94',
    grass: '#5e8c4c',
    grassLight: '#76a45f',
    harborDeep: '#106f8c',
    harborShallow: '#1fa2b8',
    harborFoam: '#a9e6ef',
    quayStone: '#e2dacb',
    asphalt: '#34383f',
    asphaltEdge: '#525864',
    pitAsphalt: '#2a2e35',
    kerbA: '#d62828',
    kerbB: '#f4f1ea',
    barrier: '#c8d0d8',
    tunnelRoof: '#4c525a',
    tunnelShadow: '#181c22',
  },

  // Port Hercule & Mittelmeer — füllt den gesamten Hafenbereich direkt unterhalb
  // von Tabac (12), Nouvelle Chicane (10/11), Tunnel (9), Portier (8) und rechts
  // neben Louis Chiron (13/14), Piscine (15–17) und La Rascasse (18)!
  harborPolygon: [
    { x: 522, y: 318 },
    { x: 572, y: 368 },
    { x: 618, y: 428 },
    { x: 664, y: 474 },
    { x: 742, y: 534 },
    { x: 834, y: 588 },
    { x: 948, y: 610 },
    { x: 1068, y: 590 },
    { x: 1172, y: 540 },
    { x: 1262, y: 478 },
    { x: 1356, y: 438 },
    { x: 1472, y: 416 },
    { x: 1600, y: 404 },
    { x: 1600, y: 1000 },
    { x: 400, y: 1000 },
    { x: 412, y: 896 },
    { x: 414, y: 794 },
    { x: 418, y: 698 },
    { x: 434, y: 590 },
    { x: 462, y: 478 },
    { x: 496, y: 382 },
  ],

  // Kaimauern / schräg nach NO gerichtete Yachtpiers (wie im echten Hafenbecken!)
  seaWalls: [
    // Nord-West-Pier unterhalb der Nouvelle Chicane (Tête de Chien / Quai des États-Unis)
    {
      points: [
        { x: 842, y: 592 },
        { x: 762, y: 744 },
      ],
      width: 15,
    },
    // Mittlerer Pier unterhalb des Tunnelausgangs
    {
      points: [
        { x: 1064, y: 592 },
        { x: 988, y: 778 },
      ],
      width: 17,
    },
    // Große östliche Hafenmole (Yacht Club de Monaco / Digue Semi-Flottante)
    {
      points: [
        { x: 1326, y: 452 },
        { x: 1290, y: 682 },
        { x: 1084, y: 794 },
      ],
      width: 18,
    },
    // Südliche Kaimauer am Schwimmbad (Quai Antoine 1er)
    {
      points: [
        { x: 416, y: 734 },
        { x: 582, y: 766 },
      ],
      width: 15,
    },
  ],

  // Ikonischer Außenpool "Piscine Rainier III" direkt rechts neben der Schwimmbad-Schikane
  swimmingPool: {
    x: 422,
    y: 576,
    width: 26,
    height: 70,
    angle: 0.34,
    waterColor: '#2ec4d6',
    deckColor: '#ece5d6',
  },

  // Luxusyachten im Port Hercule (alle sauber im Wasserbecken & fern von Strecke/Piers!)
  yachts: [
    // Nördlicher Abschnitt direkt vor Tabac / Chicane / Tunnel
    { x: 556, y: 444, angle: 0.56, length: 68, width: 17, color: '#f8f9fa', accent: '#1b365d', type: 'superyacht' },
    { x: 608, y: 500, angle: 0.54, length: 74, width: 18, color: '#ffffff', accent: '#0f766e', type: 'megayacht' },
    { x: 668, y: 556, angle: 0.52, length: 64, width: 16, color: '#f5f5f4', accent: '#b45309', type: 'superyacht' },
    { x: 744, y: 606, angle: 0.48, length: 78, width: 19, color: '#ffffff', accent: '#1e293b', type: 'megayacht' },
    { x: 912, y: 660, angle: 1.92, length: 82, width: 20, color: '#ffffff', accent: '#0f172a', type: 'megayacht' },
    { x: 974, y: 658, angle: 1.96, length: 62, width: 16, color: '#fafaf9', accent: '#991b1b', type: 'superyacht' },
    { x: 1132, y: 624, angle: 1.90, length: 88, width: 21, color: '#ffffff', accent: '#1d4ed8', type: 'megayacht' },
    { x: 1214, y: 590, angle: 1.88, length: 70, width: 17, color: '#f8f9fa', accent: '#0369a1', type: 'superyacht' },
    // Zentrales Becken
    { x: 518, y: 576, angle: 0.30, length: 66, width: 16, color: '#ffffff', accent: '#0284c7', type: 'superyacht' },
    { x: 624, y: 664, angle: -0.22, length: 78, width: 19, color: '#f8fafc', accent: '#1e3a8a', type: 'megayacht' },
    { x: 834, y: 760, angle: -0.30, length: 82, width: 20, color: '#ffffff', accent: '#334155', type: 'superyacht' },
    { x: 1188, y: 704, angle: -0.52, length: 80, width: 19, color: '#f9fafb', accent: '#0d9488', type: 'superyacht' },
    // Südliches Becken / Außenhafen
    { x: 506, y: 842, angle: -0.18, length: 76, width: 18, color: '#f8f9fa', accent: '#166534', type: 'superyacht' },
    { x: 696, y: 868, angle: 0.14, length: 92, width: 22, color: '#ffffff', accent: '#1e3a8a', type: 'megayacht' },
    { x: 938, y: 884, angle: -0.14, length: 94, width: 23, color: '#ffffff', accent: '#0c4a6e', type: 'megayacht' },
    { x: 1252, y: 866, angle: -0.46, length: 90, width: 22, color: '#ffffff', accent: '#0f172a', type: 'megayacht' },
    { x: 1432, y: 632, angle: 2.34, length: 102, width: 24, color: '#ffffff', accent: '#1f2937', type: 'megayacht' },
    { x: 1424, y: 828, angle: -2.36, length: 70, width: 17, color: '#f8fafc', accent: '#be123c', type: 'superyacht' },
  ],

  // Gebäude, Tribünen, Casino, Fairmont Hotel & mediterrane Altstadt
  buildings: [
    // --- Boxenanlage & Paddock (zwischen Boxengasse und Louis Chiron / Piscine) ---
    { x: 376, y: 462, width: 14, height: 70, angle: 0.36, type: 'pit_building', label: 'PIT / PADDOCK', roofColor: '#f1f5f9', wallColor: '#cbd5e1', floors: 2 },

    // --- Tribünen an Start/Ziel, Sainte Dévote & La Rascasse ---
    { x: 226, y: 424, width: 28, height: 118, angle: 0.48, type: 'grandstand', label: 'Haupttribüne', roofColor: '#d93a3a', wallColor: '#e5dfd2', floors: 3 },
    { x: 318, y: 266, width: 26, height: 86, angle: 0.52, type: 'grandstand', label: 'Tribüne B', roofColor: '#e5e7eb', wallColor: '#64748b', floors: 2 },
    { x: 424, y: 128, width: 64, height: 24, angle: -0.52, type: 'grandstand', label: 'Ste Dévote', roofColor: '#cbd5e1', wallColor: '#475569', floors: 2 },
    { x: 248, y: 882, width: 88, height: 26, angle: 0.04, type: 'grandstand', label: 'La Rascasse', roofColor: '#dc2626', wallColor: '#f5f0e6', floors: 2 },

    // --- Ikonische Wahrzeichen ---
    { x: 988, y: 116, width: 102, height: 40, angle: -0.10, type: 'casino', label: 'Casino de Monte-Carlo', roofColor: '#5f8f8b', wallColor: '#efe7d6', floors: 4 },
    { x: 1106, y: 112, width: 68, height: 36, angle: 0.06, type: 'hotel', label: 'Hôtel de Paris', roofColor: '#9b7b63', wallColor: '#f3ece0', floors: 5 },
    { x: 1122, y: 378, width: 28, height: 42, angle: 0.22, type: 'hotel', label: 'Fairmont Hotel', roofColor: '#8d99ae', wallColor: '#ede8dc', floors: 5 },

    // --- Innenstadtblock zwischen Beau Rivage / Massenet / Casino & Haarnadel ---
    { x: 874, y: 318, width: 42, height: 76, angle: 0.14, type: 'building', roofColor: '#c67954', wallColor: '#f1e7d5', floors: 4 },
    { x: 866, y: 230, width: 62, height: 42, angle: -0.22, type: 'building', roofColor: '#b76749', wallColor: '#ece0ca', floors: 5 },
    { x: 750, y: 170, width: 78, height: 44, angle: 0.44, type: 'building', roofColor: '#d08d62', wallColor: '#f4ebdc', floors: 4 },
    { x: 652, y: 118, width: 82, height: 42, angle: 0.40, type: 'building', roofColor: '#c2704e', wallColor: '#eee2cd', floors: 4 },
    { x: 1018, y: 294, width: 48, height: 68, angle: 0.08, type: 'building', roofColor: '#c87753', wallColor: '#f2e8d7', floors: 4 },
    { x: 1004, y: 400, width: 46, height: 58, angle: 0.18, type: 'building', roofColor: '#b9694b', wallColor: '#eadcc7', floors: 4 },
    { x: 960, y: 492, width: 78, height: 40, angle: -0.06, type: 'building', roofColor: '#d28f61', wallColor: '#f1e7d5', floors: 4 },
    { x: 842, y: 486, width: 66, height: 34, angle: 0.28, type: 'building', roofColor: '#bf6d50', wallColor: '#efe3cf', floors: 3 },

    // --- Mediterrane Altstadt / Terrassenhäuser (Westen & Norden) ---
    { x: 120, y: 540, width: 58, height: 92, angle: 0.34, type: 'building', roofColor: '#c26d4f', wallColor: '#efe4cf', floors: 4 },
    { x: 92, y: 716, width: 56, height: 78, angle: 0.08, type: 'building', roofColor: '#d08b5f', wallColor: '#f2e9d8', floors: 3 },
    { x: 112, y: 856, width: 76, height: 52, angle: 0.20, type: 'building', roofColor: '#b9694b', wallColor: '#eadcc7', floors: 4 },
    { x: 186, y: 314, width: 60, height: 78, angle: 0.44, type: 'building', roofColor: '#d28f61', wallColor: '#f1e7d5', floors: 4 },
    { x: 254, y: 174, width: 76, height: 54, angle: -0.44, type: 'building', roofColor: '#b86a4d', wallColor: '#ebe0cc', floors: 3 },
    { x: 358, y: 92, width: 80, height: 46, angle: -0.34, type: 'building', roofColor: '#cc7f57', wallColor: '#f3e9d9', floors: 4 },
    { x: 522, y: 68, width: 84, height: 42, angle: 0.06, type: 'building', roofColor: '#bf6d50', wallColor: '#efe3cf', floors: 4 },
    { x: 766, y: 74, width: 84, height: 42, angle: -0.10, type: 'building', roofColor: '#d49469', wallColor: '#f5ecdd', floors: 3 },

    // --- Östliches Stadtviertel (hinter Mirabeau & Portier) ---
    { x: 1212, y: 122, width: 76, height: 44, angle: 0.24, type: 'building', roofColor: '#c87753', wallColor: '#f2e8d7', floors: 4 },
    { x: 1318, y: 174, width: 80, height: 48, angle: 0.34, type: 'building', roofColor: '#b8684a', wallColor: '#ece0ca', floors: 4 },
    { x: 1384, y: 274, width: 74, height: 52, angle: 0.14, type: 'building', roofColor: '#cf8960', wallColor: '#f3eadb', floors: 3 },
    { x: 1492, y: 214, width: 62, height: 68, angle: 0.16, type: 'building', roofColor: '#d19063', wallColor: '#f5ebdc', floors: 3 },
    { x: 1482, y: 332, width: 68, height: 50, angle: -0.06, type: 'building', roofColor: '#c17150', wallColor: '#efe3ce', floors: 4 },
  ],

  // Bäume & Grünanlagen (Palmen, Zypressen, Pinien — sauber außerhalb von Strecke & Hafen)
  trees: [
    // Casino-Gärten
    { x: 874, y: 146, radius: 13, type: 'pine', color: '#3f6f3b' },
    { x: 904, y: 132, radius: 14, type: 'pine', color: '#4d8244' },
    { x: 928, y: 158, radius: 11, type: 'cypress', color: '#325b32' },
    { x: 1044, y: 136, radius: 11, type: 'palm', color: '#5c9347' },
    // Sainte Dévote Hang
    { x: 358, y: 162, radius: 12, type: 'pine', color: '#45763e' },
    { x: 386, y: 176, radius: 11, type: 'cypress', color: '#325a31' },
    { x: 328, y: 192, radius: 12, type: 'palm', color: '#5c9649' },
    // Terrassen über Beau Rivage
    { x: 702, y: 222, radius: 12, type: 'pine', color: '#43733c' },
    { x: 738, y: 248, radius: 11, type: 'palm', color: '#5c9448' },
    { x: 786, y: 274, radius: 12, type: 'pine', color: '#497e42' },
    { x: 814, y: 254, radius: 10, type: 'cypress', color: '#345e33' },
    { x: 800, y: 316, radius: 10, type: 'palm', color: '#60984c' },
    // Innenbereich Massenet / Tunnel-Nordseite
    { x: 900, y: 468, radius: 11, type: 'palm', color: '#5a9146' },
    { x: 1020, y: 492, radius: 11, type: 'pine', color: '#45763e' },
    { x: 1094, y: 486, radius: 10, type: 'palm', color: '#639b4f' },
    { x: 780, y: 444, radius: 10, type: 'cypress', color: '#335d32' },
    // Hang unter Le Rocher (Westrand)
    { x: 138, y: 632, radius: 13, type: 'pine', color: '#3e6e39' },
    { x: 134, y: 696, radius: 12, type: 'cypress', color: '#30572f' },
    { x: 142, y: 760, radius: 13, type: 'pine', color: '#497d41' },
    { x: 170, y: 818, radius: 11, type: 'cypress', color: '#325931' },
    { x: 194, y: 530, radius: 11, type: 'palm', color: '#5e964b' },
    { x: 242, y: 254, radius: 12, type: 'pine', color: '#46783f' },
    // Nähe La Rascasse / Südwest
    { x: 356, y: 874, radius: 11, type: 'palm', color: '#5e974a' },
    // Osten (Mirabeau / Portier Promenade)
    { x: 1192, y: 204, radius: 13, type: 'pine', color: '#44753d' },
    { x: 1244, y: 224, radius: 12, type: 'palm', color: '#5d9549' },
    { x: 1308, y: 294, radius: 13, type: 'pine', color: '#43723c' },
    { x: 1326, y: 364, radius: 11, type: 'cypress', color: '#315830' },
  ],
};

export default monacoMap;
