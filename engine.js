/**
 * F1 Pit-Wall Strategie-Engine (ES-Modul)
 *
 * Arbeitet map-agnostisch mit dem Format aus `maps/monaco.js`
 * (sowie künftigen Strecken wie `maps/spa.js`).
 *
 * Haupt-API:
 * - `createRaceEngine(map, options)` / `new RaceEngine(map, options)`
 * - `engine.startLightsSequence()` / `engine.startRace()`
 * - `engine.applyStartReaction(reactionMs)`   -> Minigame 1 (Startampel)
 * - `engine.triggerPitCall(nextCompound)`     -> Minigame 2 (Boxenstopp anfordern)
 * - `engine.cancelPitCall()`
 * - `engine.finishPitStop(pitDurationSeconds)` -> Minigame 2 abschließen
 * - `engine.setStrategyMode('CONSERVE' | 'NEUTRAL' | 'PUSH')`
 * - `engine.setTimeScale(1 | 2 | 4)`
 * - `engine.togglePause()` / `engine.setPaused(bool)`
 * - `engine.update(dtSeconds)`
 * - `engine.getSnapshot()`
 */

import {
  getTrackGeometry,
  isProgressInRange,
  normalizeProgress,
} from './maps/monaco.js';

export const TYRE_COMPOUNDS = Object.freeze({
  SOFT: {
    id: 'SOFT',
    label: 'Soft',
    short: 'S',
    color: '#ef4444',
    textColor: '#ffffff',
    dryGrip: 1.055,
    wetGrip: 0.62,
    drizzleGrip: 0.78,
    wearRate: 1.56,
    optimalTempC: 98,
    minOptTempC: 85,
    maxOptTempC: 105,
    coldTempC: 75,
    overheatTempC: 108,
    idealLapStint: 4.5,
  },
  MEDIUM: {
    id: 'MEDIUM',
    label: 'Medium',
    short: 'M',
    color: '#eab308',
    textColor: '#111827',
    dryGrip: 1.018,
    wetGrip: 0.59,
    drizzleGrip: 0.74,
    wearRate: 1.0,
    optimalTempC: 95,
    minOptTempC: 85,
    maxOptTempC: 105,
    coldTempC: 75,
    overheatTempC: 108,
    idealLapStint: 7.0,
  },
  HARD: {
    id: 'HARD',
    label: 'Hard',
    short: 'H',
    color: '#f1f5f9',
    textColor: '#0f172a',
    dryGrip: 0.985,
    wetGrip: 0.56,
    drizzleGrip: 0.70,
    wearRate: 0.70,
    optimalTempC: 92,
    minOptTempC: 85,
    maxOptTempC: 105,
    coldTempC: 75,
    overheatTempC: 108,
    idealLapStint: 10.0,
  },
  INTER: {
    id: 'INTER',
    label: 'Intermediate',
    short: 'I',
    color: '#10b981',
    textColor: '#052e16',
    dryGrip: 0.905,
    wetGrip: 1.03,
    drizzleGrip: 1.015,
    wearRate: 0.92,
    dryWearMultiplier: 2.25,
    optimalTempC: 78,
    minOptTempC: 66,
    maxOptTempC: 92,
    coldTempC: 58,
    overheatTempC: 96,
    idealLapStint: 8.0,
  },
});

export const STRATEGY_MODES = Object.freeze({
  CONSERVE: {
    id: 'CONSERVE',
    label: 'Schonen',
    speedMultiplier: 0.966,
    wearMultiplier: 0.72,
    heatMultiplier: 0.72,
    crashRiskMultiplier: 0.42,
    overtakeBonus: -0.16,
  },
  NEUTRAL: {
    id: 'NEUTRAL',
    label: 'Neutral',
    speedMultiplier: 1.0,
    wearMultiplier: 1.0,
    heatMultiplier: 1.0,
    crashRiskMultiplier: 1.0,
    overtakeBonus: 0,
  },
  PUSH: {
    id: 'PUSH',
    label: 'Push',
    speedMultiplier: 1.038,
    wearMultiplier: 1.38,
    heatMultiplier: 1.48,
    crashRiskMultiplier: 2.35,
    overtakeBonus: 0.28,
  },
});

export const WEATHER_STATES = Object.freeze({
  DRY: { id: 'DRY', label: 'Trocken', short: 'DRY' },
  DRIZZLE: { id: 'DRIZZLE', label: 'Nieselregen', short: 'DRIZZLE' },
  WET: { id: 'WET', label: 'Nass', short: 'WET' },
});

export const RACE_PHASES = Object.freeze({
  PRE_RACE: 'PRE_RACE',
  COUNTDOWN: 'COUNTDOWN',
  RACING: 'RACING',
  FINISHED: 'FINISHED',
});

export const TRACK_FLAGS = Object.freeze({
  GREEN: 'GREEN',
  YELLOW: 'YELLOW',
  SAFETY_CAR: 'SAFETY_CAR',
});

export const VALID_TIME_SCALES = Object.freeze([1, 2, 4]);

// 20 Fahrer (eindeutige, von F1-Lackierungen inspirierte Teamfarben; fiktive Namen bleiben erhalten)
export const DRIVER_ROSTER = Object.freeze([
  { id: 'ver', code: 'VRM', name: 'M. Vermeer', team: 'Velox Racing', number: 1, color: '#3671C6', bodyColor: '#3671C6', accent: '#FACC15', wingColor: '#1E293B', noseAccent: '#E8002D', skill: 1.032, rainSkill: 1.032, aggression: 0.72 },
  { id: 'lec', code: 'MRC', name: 'L. Marchand', team: 'Scuderia Rosso', number: 16, color: '#E8002D', bodyColor: '#E8002D', accent: '#FACC15', wingColor: '#111827', skill: 1.028, rainSkill: 1.005, aggression: 0.68 },
  { id: 'nor', code: 'HLW', name: 'L. Holloway', team: 'Papaya GP', number: 4, color: '#FF8000', bodyColor: '#FF8000', accent: '#111827', wingColor: '#111827', skill: 1.024, rainSkill: 1.012, aggression: 0.62 },
  { id: 'pia', code: 'PRK', name: 'O. Park', team: 'Papaya GP', number: 81, color: '#FF8000', bodyColor: '#FF8000', accent: '#111827', wingColor: '#111827', skill: 1.018, rainSkill: 0.992, aggression: 0.56 },
  { id: 'ham', code: 'BNT', name: 'L. Bennett', team: 'Silver Arrow', number: 44, color: '#27F4D2', bodyColor: '#333C48', accent: '#27F4D2', wingColor: '#27F4D2', skill: 1.019, rainSkill: 1.035, aggression: 0.58 },
  { id: 'rus', code: 'BRK', name: 'G. Brooks', team: 'Silver Arrow', number: 63, color: '#27F4D2', bodyColor: '#333C48', accent: '#27F4D2', wingColor: '#27F4D2', skill: 1.014, rainSkill: 1.000, aggression: 0.60 },
  { id: 'sai', code: 'DLG', name: 'C. Delgado', team: 'Scuderia Rosso', number: 55, color: '#E8002D', bodyColor: '#E8002D', accent: '#FACC15', wingColor: '#111827', skill: 1.011, rainSkill: 1.005, aggression: 0.55 },
  { id: 'alo', code: 'NVR', name: 'F. Navarro', team: 'Verde Motorsport', number: 14, color: '#116854', bodyColor: '#116854', accent: '#86EFAC', wingColor: '#0A3B30', skill: 1.012, rainSkill: 1.025, aggression: 0.66 },
  { id: 'per', code: 'MRL', name: 'S. Morales', team: 'Velox Racing', number: 11, color: '#3671C6', bodyColor: '#3671C6', accent: '#FACC15', wingColor: '#1E293B', noseAccent: '#E8002D', skill: 1.002, rainSkill: 0.985, aggression: 0.58 },
  { id: 'plr', code: 'YOU', name: 'Du (Pit Wall)', team: 'Monaco Apex GP', number: 27, color: '#00E5FF', bodyColor: '#00E5FF', accent: '#FDE047', wingColor: '#00E5FF', skill: 1.022, rainSkill: 1.020, aggression: 0.60, isPlayer: true },
  { id: 'gas', code: 'MRU', name: 'P. Moreau', team: 'Bleu Alpine', number: 10, color: '#FF87BC', bodyColor: '#FF87BC', accent: '#0093CC', wingColor: '#0093CC', skill: 0.996, rainSkill: 1.000, aggression: 0.62 },
  { id: 'alb', code: 'SMS', name: 'A. Somsak', team: 'Grove Classic', number: 23, color: '#1868DB', bodyColor: '#1868DB', accent: '#F8FAFC', wingColor: '#F8FAFC', skill: 0.994, rainSkill: 0.995, aggression: 0.50 },
  { id: 'tsu', code: 'TKD', name: 'Y. Takeda', team: 'Toro Corsa', number: 22, color: '#F8FAFC', bodyColor: '#F8FAFC', accent: '#6692FF', wingColor: '#6692FF', skill: 0.991, rainSkill: 0.990, aggression: 0.78 },
  { id: 'oco', code: 'LRT', name: 'E. Laurent', team: 'Bleu Alpine', number: 31, color: '#FF87BC', bodyColor: '#FF87BC', accent: '#0093CC', wingColor: '#0093CC', skill: 0.989, rainSkill: 1.008, aggression: 0.74 },
  { id: 'hul', code: 'BCK', name: 'N. Becker', team: 'Apex Haas', number: 27, color: '#CBD5E1', bodyColor: '#CBD5E1', accent: '#E6002B', wingColor: '#E6002B', skill: 0.986, rainSkill: 0.995, aggression: 0.52 },
  { id: 'str', code: 'MCR', name: 'L. Mercer', team: 'Verde Motorsport', number: 18, color: '#116854', bodyColor: '#116854', accent: '#86EFAC', wingColor: '#0A3B30', skill: 0.982, rainSkill: 1.008, aggression: 0.69 },
  { id: 'bot', code: 'KSK', name: 'V. Koskinen', team: 'Sauber Lime', number: 77, color: '#52E252', bodyColor: '#52E252', accent: '#0F172A', wingColor: '#0F172A', skill: 0.980, rainSkill: 0.990, aggression: 0.44 },
  { id: 'mag', code: 'LND', name: 'K. Lindholm', team: 'Apex Haas', number: 20, color: '#CBD5E1', bodyColor: '#CBD5E1', accent: '#E6002B', wingColor: '#E6002B', skill: 0.976, rainSkill: 0.985, aggression: 0.80 },
  { id: 'ric', code: 'FST', name: 'D. Foster', team: 'Toro Corsa', number: 3, color: '#F8FAFC', bodyColor: '#F8FAFC', accent: '#6692FF', wingColor: '#6692FF', skill: 0.973, rainSkill: 0.988, aggression: 0.58 },
  { id: 'zho', code: 'LIN', name: 'G. Lin', team: 'Sauber Lime', number: 24, color: '#52E252', bodyColor: '#52E252', accent: '#0F172A', wingColor: '#0F172A', skill: 0.968, rainSkill: 0.980, aggression: 0.46 },
]);

// --- Hilfsfunktionen ---
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function normalizeAngleDiff(target, current) {
  let d = target - current;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export const CAR_COLLISION = Object.freeze({
  visualScale: 0.78,
  // Nach Skalierung 0.78: Länge ≈ 16.8 px (-8.4..+8.4), Breite ≈ 8.7 px (-4.37..+4.37)
  halfAxisOffsetPx: 4.0, // vorderer & hinterer Kapselkreis bei ±4.0 px entlang der Fahrtrichtung
  circleRadiusPx: 4.5,   // 2 * r = 9.0 px (Breite + Sicherheitsabstand)
  minFollowGapPx: 25.5,  // Zielabstand beim Hinterherfahren (sanftes Speed-Matching vor Kapsel-Grenze)
  maxSteerSpeedPxPerSec: 22.0, // maximale seitliche Lenkgeschwindigkeit (gegen Jitter/Snaps)
  maxCurvForAggressivePass: 1.35,
});

/**
 * Liefert die beiden Mittelpunkte der 2D-Kapsel-Hitbox eines F1-Autos.
 */
export function getCarCapsuleCircles(x, y, angle, halfAxis = CAR_COLLISION.halfAxisOffsetPx) {
  const cx = Math.cos(angle) * halfAxis;
  const cy = Math.sin(angle) * halfAxis;
  return [
    { x: x + cx, y: y + cy },
    { x: x - cx, y: y - cy },
  ];
}

/**
 * Kürzester Abstand zwischen den beiden Kapseln zweier Autos (Mittelpunkt-zu-Mittelpunkt).
 * Wert < `2 * circleRadiusPx` bedeutet echte visuelle Überlappung (Clipping).
 */
export function capsuleMinDistance(
  ax,
  ay,
  aAngle,
  bx,
  by,
  bAngle,
  halfAxis = CAR_COLLISION.halfAxisOffsetPx
) {
  const ca = Math.cos(aAngle) * halfAxis;
  const sa = Math.sin(aAngle) * halfAxis;
  const cb = Math.cos(bAngle) * halfAxis;
  const sb = Math.sin(bAngle) * halfAxis;

  const afx = ax + ca;
  const afy = ay + sa;
  const arx = ax - ca;
  const ary = ay - sa;
  const bfx = bx + cb;
  const bfy = by + sb;
  const brx = bx - cb;
  const bry = by - sb;

  const d1 = Math.hypot(afx - bfx, afy - bfy);
  const d2 = Math.hypot(afx - brx, afy - bry);
  const d3 = Math.hypot(arx - bfx, ary - bfy);
  const d4 = Math.hypot(arx - brx, ary - bry);
  return Math.min(d1, d2, d3, d4);
}

/**
 * Vorzeichenbehafteter Fortschrittsabstand in [-0.5, +0.5) (to - from).
 * Positiv = `to` liegt vor `from` auf dem geschlossenen Kurs.
 */
export function signedProgressDelta(from, to) {
  let d = normalizeProgress(to, true) - normalizeProgress(from, true);
  if (d >= 0.5) d -= 1;
  if (d < -0.5) d += 1;
  return d;
}

/**
 * Berechnet für jeden Spline-Stützpunkt die vorzeichenbehaftete Krümmung (rad / px * 100).
 * Im Canvas-Koordinatensystem (+Y nach unten) bedeutet positiver Wert = Rechtskurve
 * (rechte Normale zeigt zum Kurven-Apex).
 */
export function computeTrackCurvatures(samples, windowStep = 3) {
  const n = samples.length;
  const curvatures = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const prev = samples[(i - windowStep + n) % n];
    const next = samples[(i + windowStep) % n];
    const da = normalizeAngleDiff(next.angle, prev.angle);
    const arcDist = Math.max(8, Math.hypot(next.x - prev.x, next.y - prev.y));
    curvatures[i] = (da / arcDist) * 100;
  }
  return curvatures;
}

/**
 * Berechnet eine dynamische, geglättete Ideallinie (Außen anbremsen -> Apex innen ->
 * Außen rausbeschleunigen) innerhalb der Streckenbreite als seitlichen Offset in px.
 */
export function computeRacingLineOffsets(samples, trackWidth = 44, _curvatures = null) {
  const n = samples.length;
  if (n < 6) {
    return new Float32Array(n);
  }

  const maxOff = Math.min(
    trackWidth * 0.34,
    Math.max(9.5, trackWidth * 0.5 - CAR_COLLISION.circleRadiusPx - 1.0)
  ); // sicher innerhalb der Leitplanke & abgestimmt auf die Fahrzeug-Kapsel

  // 1. Kumulierte Bogenlänge der Mittellinie bestimmen
  const cumLen = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    const nxt = samples[(i + 1) % n];
    cumLen[i + 1] = cumLen[i] + Math.hypot(nxt.x - samples[i].x, nxt.y - samples[i].y);
  }
  const totalLen = Math.max(1e-6, cumLen[n]);

  // Multi-Scale Pure Minimum-Curvature (alpha = 0):
  // - Freistehende / langgezogene Kurven (z. B. Baku T1/T2/T3/T4/T16, Monaco T1/T6/T18)
  //   fahren automatisch klassisch AUSSEN -> INNEN (Apex) -> AUSSEN.
  // - Schnelle S-Kurven / Knicke (z. B. Baku T18/19, T7–12, Monaco Piscine)
  //   werden automatisch gerade durchgeschnitten statt unnötig hin- und herzuschlenkern.
  const runLevel = (nodes, initU, iters, omega) => {
    const cx = new Float64Array(nodes);
    const cy = new Float64Array(nodes);
    const nx = new Float64Array(nodes);
    const ny = new Float64Array(nodes);
    const nodeCurv = new Float64Array(nodes);
    const sustainedCurv = new Float64Array(nodes);
    const u = initU ? Float64Array.from(initU) : new Float64Array(nodes);
    const ds = totalLen / nodes;

    let lo = 0;
    for (let i = 0; i < nodes; i++) {
      const targetLen = i * ds;
      while (lo < n - 1 && cumLen[lo + 1] < targetLen) lo++;
      const a = samples[lo];
      const b = samples[(lo + 1) % n];
      const segLen = Math.max(1e-6, cumLen[lo + 1] - cumLen[lo]);
      const f = (targetLen - cumLen[lo]) / segLen;
      const tx = a.tx + (b.tx - a.tx) * f;
      const ty = a.ty + (b.ty - a.ty) * f;
      const mag = Math.hypot(tx, ty) || 1;
      cx[i] = a.x + (b.x - a.x) * f;
      cy[i] = a.y + (b.y - a.y) * f;
      nx[i] = -ty / mag;
      ny[i] = tx / mag;
    }

    const stepK = Math.max(1, Math.round(22 / ds));
    for (let i = 0; i < nodes; i++) {
      const p0 = (i - stepK + nodes) % nodes;
      const p1 = (i + stepK) % nodes;
      const da = normalizeAngleDiff(Math.atan2(nx[p1], -ny[p1]), Math.atan2(nx[p0], -ny[p0]));
      nodeCurv[i] = (da / (ds * stepK * 2)) * 100;
    }
    const wS = Math.max(2, Math.round(55 / ds));
    for (let i = 0; i < nodes; i++) {
      let sum = 0;
      for (let j = -wS; j <= wS; j++) {
        sum += nodeCurv[(i + j + nodes) % nodes];
      }
      sustainedCurv[i] = sum / (wS * 2 + 1);
    }

    // Innen-Begrenzung nur gegen Normalen-Umschlag in sehr engen Ecken (verhindert Rückwärtsknicke)
    const getInnerCap = (i) => {
      const k = Math.max(Math.abs(nodeCurv[i]) * 0.55, Math.abs(sustainedCurv[i]));
      if (k < 0.5) return maxOff;
      const radius = 100 / k;
      return Math.min(maxOff, Math.max(maxOff * 0.42, radius - 9.0));
    };

    const clampU = (i, val) => {
      const k = nodeCurv[i];
      const posLim = k > 0 ? getInnerCap(i) : maxOff;
      const negLim = k < 0 ? getInnerCap(i) : maxOff;
      if (val > posLim) return posLim;
      if (val < -negLim) return -negLim;
      return val;
    };

    const px = (i) => cx[i] + nx[i] * u[i];
    const py = (i) => cy[i] + ny[i] * u[i];
    const d2x = new Float64Array(nodes);
    const d2y = new Float64Array(nodes);
    const beta = 0.0001;
    const denom = 6 + 2 * beta;

    for (let it = 0; it < iters; it++) {
      if (it % 40 === 0) {
        for (let i = 0; i < nodes; i++) {
          const im = (i - 1 + nodes) % nodes;
          const ip = (i + 1) % nodes;
          d2x[i] = px(ip) - 2 * px(i) + px(im);
          d2y[i] = py(ip) - 2 * py(i) + py(im);
        }
      }

      for (let i = 0; i < nodes; i++) {
        const im = (i - 1 + nodes) % nodes;
        const ip = (i + 1) % nodes;
        const gx = d2x[im] - 2 * d2x[i] + d2x[ip];
        const gy = d2y[im] - 2 * d2y[i] + d2y[ip];
        const g = gx * nx[i] + gy * ny[i] + beta * u[i];

        u[i] = clampU(i, u[i] - (omega * g) / denom);

        const im2 = (im - 1 + nodes) % nodes;
        const ip2 = (ip + 1) % nodes;
        d2x[im] = px(i) - 2 * px(im) + px(im2);
        d2y[im] = py(i) - 2 * py(im) + py(im2);
        d2x[i] = px(ip) - 2 * px(i) + px(im);
        d2y[i] = py(ip) - 2 * py(i) + py(im);
        d2x[ip] = px(ip2) - 2 * px(ip) + px(i);
        d2y[ip] = py(ip2) - 2 * py(ip) + py(i);
      }
    }

    return { u, clampU, nodes };
  };

  const upsample = (arr, targetN) => {
    const out = new Float64Array(targetN);
    const srcN = arr.length;
    for (let i = 0; i < targetN; i++) {
      const fIdx = (i / targetN) * srcN;
      const i0 = Math.floor(fIdx) % srcN;
      const i1 = (i0 + 1) % srcN;
      const frac = fIdx - Math.floor(fIdx);
      out[i] = arr[i0] + (arr[i1] - arr[i0]) * frac;
    }
    return out;
  };

  const nCoarse = clamp(Math.round(totalLen / 28), 96, 150);
  const nMid = clamp(Math.round(totalLen / 17), 150, 240);
  const nFine = clamp(Math.round(totalLen / 11), 220, 380);

  const l1 = runLevel(nCoarse, null, 600, 0.85);
  const l2 = runLevel(nMid, upsample(l1.u, nMid), 360, 0.78);
  const l3 = runLevel(nFine, upsample(l2.u, nFine), 240, 0.72);

  // Leichte finale Glättung gegen Mikrokanten an den Box-Limits
  let buf = l3.u;
  for (let pass = 0; pass < 3; pass++) {
    const out = new Float64Array(nFine);
    for (let i = 0; i < nFine; i++) {
      out[i] = l3.clampU(
        i,
        buf[(i - 1 + nFine) % nFine] * 0.25
          + buf[i] * 0.5
          + buf[(i + 1) % nFine] * 0.25
      );
    }
    buf = out;
  }

  // Zurück auf die Original-Spline-Stützpunkte interpolieren
  const result = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const fIdx = (cumLen[i] / totalLen) * nFine;
    const i0 = Math.floor(fIdx) % nFine;
    const i1 = (i0 + 1) % nFine;
    const frac = fIdx - Math.floor(fIdx);
    result[i] = buf[i0] + (buf[i1] - buf[i0]) * frac;
  }

  return result;
}

function forwardProgressDelta(from, to) {
  const f = normalizeProgress(from, true);
  const t = normalizeProgress(to, true);
  const d = t - f;
  return d < 0 ? d + 1 : d;
}

function crossedProgress(prev, next, target) {
  const p = normalizeProgress(prev, true);
  const n = normalizeProgress(next, true);
  const tgt = normalizeProgress(target, true);
  if (p === n) return false;
  if (p < n) {
    return tgt > p && tgt <= n;
  }
  // Wrap über 0.0
  return tgt > p || tgt <= n;
}

function createSeededRandom(seed) {
  if (typeof seed !== 'number' || !Number.isFinite(seed)) {
    return () => Math.random();
  }
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function getEffectiveTyreGrip(compoundId, weatherState, wetness) {
  const compound = TYRE_COMPOUNDS[compoundId] ?? TYRE_COMPOUNDS.MEDIUM;
  if (compoundId === 'INTER') {
    if (wetness <= 0.18) {
      return lerp(compound.dryGrip, compound.drizzleGrip, wetness / 0.18);
    }
    if (wetness <= 0.55) {
      return lerp(compound.drizzleGrip, compound.wetGrip, (wetness - 0.18) / 0.37);
    }
    return compound.wetGrip;
  }
  // Slicks: deutlicher Grip-Verlust im Regen (aber realistischer, nicht unspielbar)
  if (weatherState === 'DRY' && wetness < 0.12) {
    return compound.dryGrip;
  }
  if (wetness < 0.55) {
    return lerp(compound.dryGrip, compound.drizzleGrip, clamp((wetness - 0.08) / 0.42, 0, 1));
  }
  return lerp(compound.drizzleGrip, compound.wetGrip, clamp((wetness - 0.55) / 0.35, 0, 1));
}

/**
 * Temperatur-Grip-Kurve:
 * - Zu kalt (< 75 °C für Slicks): weniger Grip
 * - Optimales Fenster (85–105 °C): maximaler Grip (1.0)
 * - Überhitzt (> 108 °C): leichter Grip-Verlust
 */
export function computeTempGripFactor(tempC, compoundId = 'MEDIUM') {
  const c = TYRE_COMPOUNDS[compoundId] ?? TYRE_COMPOUNDS.MEDIUM;
  if (tempC < c.coldTempC) {
    const k = clamp((c.coldTempC - tempC) / 28, 0, 1);
    return 1.0 - k * 0.068;
  }
  if (tempC < c.minOptTempC) {
    const k = clamp((c.minOptTempC - tempC) / Math.max(1, c.minOptTempC - c.coldTempC), 0, 1);
    return 1.0 - k * 0.018;
  }
  if (tempC <= c.maxOptTempC) {
    return 1.0;
  }
  if (tempC <= c.overheatTempC) {
    const k = (tempC - c.maxOptTempC) / Math.max(1, c.overheatTempC - c.maxOptTempC);
    return 1.0 - k * 0.010;
  }
  const over = tempC - c.overheatTempC;
  return 0.99 - clamp(over * 0.0038, 0, 0.065);
}

/**
 * Überhitzungs-Multiplikator für den Verschleiß (> 108 °C bei Slicks steigt Verschleiß stark).
 */
export function computeTempWearMultiplier(tempC, compoundId = 'MEDIUM') {
  const c = TYRE_COMPOUNDS[compoundId] ?? TYRE_COMPOUNDS.MEDIUM;
  if (tempC <= c.overheatTempC) return 1.0;
  const over = tempC - c.overheatTempC;
  return 1.0 + clamp(over * 0.095 + over * over * 0.003, 0, 2.2);
}

function getTyreTempZone(tempC, compoundId = 'MEDIUM') {
  const c = TYRE_COMPOUNDS[compoundId] ?? TYRE_COMPOUNDS.MEDIUM;
  if (tempC < c.coldTempC) return 'COLD';
  if (tempC > c.overheatTempC) return 'OVERHEAT';
  if (tempC >= c.minOptTempC && tempC <= c.maxOptTempC) return 'OPTIMAL';
  return 'WARM';
}

export function computeWearFactor(tyreWear) {
  // Abgemilderter, realistischer Reifen-Abbau ohne 10s-Kollaps pro halber Runde:
  // 0..0.55: sanft (~0.6s/Rd.), 0.55..0.80: merklicher Drop (~1.5s/Rd.), >0.80: zäher Cliff (~2.8s/Rd.)
  if (tyreWear <= 0.55) {
    return 1.0 - tyreWear * 0.064;
  }
  if (tyreWear <= 0.80) {
    const k = (tyreWear - 0.55) / 0.25;
    return 0.9648 - k * 0.058;
  }
  const k = clamp((tyreWear - 0.80) / 0.20, 0, 1);
  return 0.9068 - k * 0.066;
}

export class RaceEngine {
  /**
   * @param {object} map - Streckenobjekt im Format von `maps/monaco.js`
   * @param {object} [options]
   * @param {number} [options.laps]
   * @param {number} [options.playerGridPosition=10] - Startplatz 1..20
   * @param {string} [options.startingCompound='MEDIUM']
   * @param {number} [options.timeScale=1] - 1, 2 oder 4
   * @param {number} [options.seed] - optional für deterministische Tests
   * @param {boolean} [options.forceRainScenario] - optional: erzwingt Regenphase
   * @param {Function} [options.onEnterPitBox] - Callback beim Erreichen der Box
   * @param {Function} [options.onRadioMessage] - Callback bei neuem Team-Radio-Eintrag
   * @param {Function} [options.onRaceFinish] - Callback bei Rennende
   * @param {Function} [options.onFlagChange] - Callback bei Flaggen-/SC-Wechsel
   * @param {Function} [options.onWeatherChange] - Callback bei Wetterwechsel
   * @param {Function} [options.onCarCrash] - Callback bei Unfall
   * @param {number} [options.autoFinishPitStopDelaySec=0] - >0 nur für Headless-Tests
   */
  constructor(map, options = {}) {
    if (!map || !Array.isArray(map.trackPoints) || !Array.isArray(map.pitLanePoints)) {
      throw new Error('RaceEngine benötigt ein gültiges Map-Objekt (z. B. monacoMap).');
    }

    this.map = map;
    this.options = options;
    this.rand = createSeededRandom(options.seed);
    this.geometry = getTrackGeometry(map);
    this.curvatures = computeTrackCurvatures(this.geometry.track.samples, 3);
    this.racingLineOffsets = computeRacingLineOffsets(
      this.geometry.track.samples,
      map.trackWidth ?? 44,
      this.curvatures
    );

    // Callbacks für UI & Minigames
    this.onEnterPitBox = options.onEnterPitBox ?? null;
    this.onRadioMessage = options.onRadioMessage ?? null;
    this.onRaceFinish = options.onRaceFinish ?? null;
    this.onFlagChange = options.onFlagChange ?? null;
    this.onWeatherChange = options.onWeatherChange ?? null;
    this.onCarCrash = options.onCarCrash ?? null;

    // Grundkonfiguration (Rundendauer & Top-Speed pro Strecke konfigurierbar)
    this.totalLaps = options.laps ?? map.laps ?? 12;
    this.baseLapSpeedProgressPerSec = 1 / (map.baseLapDurationSec ?? 18.2);
    this.baseTopSpeedKmh = map.baseTopSpeedKmh ?? 294;
    this.maxTopSpeedKmh = map.maxTopSpeedKmh ?? 322;
    this.pitSpeedLimitFactor = map.pitSpeedLimitFactor ?? 0.36;
    this.pitBoxStopProgress = map.pitStopProgress ?? 0.49;
    this.overtakeDifficulty = map.overtakeDifficulty ?? 0.85;
    this.safetyCarChance = map.safetyCarChance ?? 0.50;

    // Boxengassen-Layout (funktioniert auf allen Maps: jede Team-Garage hat ihre eigene Bucht + Randversatz)
    const pitWidth = map.pitLaneWidth ?? 18;
    const pitMidPt = this.geometry.pitLane.sampleAtProgress(this.pitBoxStopProgress);
    const pitBuilding = Array.isArray(map.buildings)
      ? map.buildings.find((b) => b.type === 'pit_building')
      : null;
    if (pitBuilding) {
      const sideDot = (pitBuilding.x - pitMidPt.x) * (-pitMidPt.ty) + (pitBuilding.y - pitMidPt.y) * pitMidPt.tx;
      this.pitGarageSide = sideDot >= 0 ? 1 : -1;
    } else {
      this.pitGarageSide = map.pitSide === 'left' ? -1 : 1;
    }
    this.pitBoxLatOffsetPx = this.pitGarageSide * Math.min(5.0, pitWidth * 0.28);
    this.pitFastLaneLatOffsetPx = -this.pitGarageSide * Math.min(3.4, pitWidth * 0.19);
    this.pitBayStart = map.pitBoxRange?.start ?? 0.30;
    this.pitBayEnd = map.pitBoxRange?.end ?? 0.68;
    const bayCount = 10;
    this.pitBayProgresses = Array.from(
      { length: bayCount },
      (_, i) => lerp(this.pitBayStart, this.pitBayEnd, (i + 0.5) / bayCount)
    );
    let playerBayIdx = 0;
    let bestBayDist = Infinity;
    for (let i = 0; i < bayCount; i++) {
      const dist = Math.abs(this.pitBayProgresses[i] - this.pitBoxStopProgress);
      if (dist < bestBayDist) {
        bestBayDist = dist;
        playerBayIdx = i;
      }
    }
    this.playerPitBayIdx = playerBayIdx;
    this.pitBoxStopProgress = this.pitBayProgresses[playerBayIdx];
    const aiTeams = [...new Set(DRIVER_ROSTER.filter((d) => !d.isPlayer).map((d) => d.team))];
    const freeBayIndices = [];
    for (let i = 0; i < bayCount; i++) {
      if (i !== playerBayIdx) freeBayIndices.push(i);
    }
    this.teamPitBayProgress = new Map();
    aiTeams.forEach((team, idx) => {
      const baySlot = freeBayIndices[idx % freeBayIndices.length];
      this.teamPitBayProgress.set(team, this.pitBayProgresses[baySlot]);
    });

    // Physikalische Fahrzeugabmessungen als 2D-Kapsel & normierte Streckenwerte (Anti-Clipping)
    const trackLen = Math.max(400, this.geometry.track.totalLength);
    const tw = map.trackWidth ?? 44;
    this.carVisualScale = CAR_COLLISION.visualScale;
    this.carCapsuleHalfAxisPx = CAR_COLLISION.halfAxisOffsetPx;
    this.carCapsuleRadiusPx = CAR_COLLISION.circleRadiusPx;
    this.carMinSepPx = this.carCapsuleRadiusPx * 2; // 9.0 px (Kapselkreis-zu-Kreis)
    this.carLengthPx = this.carMinSepPx + this.carCapsuleHalfAxisPx * 2; // 17.0 px
    this.carLengthProgress = this.carLengthPx / trackLen;
    this.minFollowGapProgress = CAR_COLLISION.minFollowGapPx / trackLen;
    this.carSideClearancePx = this.carMinSepPx + 1.2; // 10.2 px Überhol-Seitenabstand
    this.maxTrackLateralPx = Math.max(10.5, tw * 0.5 - this.carCapsuleRadiusPx - 0.8); // ±17.7 px (Baku 46) / ±15.7 px (Monaco 42)

    this.reset(options);
  }

  _sampleLookupTable(table, progress) {
    const n = table.length;
    if (n === 0) return 0;
    const p = normalizeProgress(progress, true) * n;
    const i0 = Math.floor(p) % n;
    const i1 = (i0 + 1) % n;
    const frac = p - Math.floor(p);
    return table[i0] + (table[i1] - table[i0]) * frac;
  }

  getCurvatureAtProgress(progress) {
    return this._sampleLookupTable(this.curvatures, progress);
  }

  getIdealLateralOffset(progress) {
    return this._sampleLookupTable(this.racingLineOffsets, progress);
  }

  /**
   * Setzt das gesamte Rennen sauber in den Ausgangszustand zurück.
   */
  reset(overrides = {}) {
    const opts = { ...this.options, ...overrides };
    if (typeof opts.seed === 'number') {
      this.rand = createSeededRandom(opts.seed);
    }

    this.phase = RACE_PHASES.PRE_RACE;
    this.paused = false;
    this.timeScale = VALID_TIME_SCALES.includes(opts.timeScale) ? opts.timeScale : 1;
    this.elapsedTimeSec = 0;
    this.countdownTimerSec = 0;
    this.lightsCount = 0;
    this.startReaction = null;

    // Flaggen & Safety Car
    this.flagState = TRACK_FLAGS.GREEN;
    this.yellowTimerSec = 0;
    this.yellowSectorProgress = null;
    this.safetyCar = {
      active: false,
      inThisLap: false,
      enteringPit: false,
      pitProgress: 0,
      progress: 0.996,
      lateralOffset: 0,
      lapsRemaining: 0,
      x: 0,
      y: 0,
      angle: 0,
      speed: 0,
      speedKmh: 0,
      deployCount: 0,
    };
    this._syncSafetyCarCoords();

    // Crash-Check-Takt
    this.incidentCooldownSec = 14;
    this.nextCrashCheckSec = 9 + this.rand() * 5;
    this.lastCrashInfo = null;

    // Wetter-Dynamik (Trocken -> Niesel -> Nass -> abtrocknend)
    this.weather = this._initWeather(opts);

    // Team-Radio-Log
    this.radioSeq = 1;
    this.radioLog = [];
    this.radioFlags = {
      rainWarn2Laps: false,
      rainWarn1Lap: false,
      drizzleAlert: false,
      wetAlert: false,
      dryingAlert: false,
      tyreWarn: false,
      tyreCritical: false,
      overheatWarn: false,
      finalLap: false,
      scInCall: false,
    };

    // Spieler-Strategiezustand
    this.strategyMode = 'NEUTRAL';
    this.playerPitCall = {
      requested: false,
      nextCompound: null,
      inPitBox: false,
      lastStopDurationSec: null,
      lastStopRating: null,
    };
    this.pitAutoTimerSec = 0;

    // Fahrerfeld initialisieren
    this.drivers = this._createStartingGrid(opts);
    this.player = this.drivers.find((d) => d.isPlayer) ?? this.drivers[0];
    this.standings = this._computeStandings();
    this.finishOrderCounter = 0;
    this.leaderLap = 1;
    this.winner = null;
    this.checkpointTimes = new Map();
    this.fastestLap = { driverId: null, code: null, timeSec: Infinity, lap: 0 };
    this._resetDiagnostics();

    // Erste Team-Radio-Meldung
    this._emitRadio(
      'INGENIEUR',
      `${this.map.name}: ${this.totalLaps} Runden. Überholchance ${this.map.overtakeDifficultyLabel ?? 'gering'} – Strategie entscheidet!`,
      'info',
      'briefing'
    );

    return this.getSnapshot();
  }

  _initWeather(opts) {
    const wp = this.map.weatherProfile ?? {};
    const rainChance = wp.rainChance ?? 0.25;
    const rainBonus = wp.rainBonus ?? 0.42;
    // Für dynamischen Spielspaß: höhere effektive Regenwahrscheinlichkeit (außer Maps setzen rainBonus: 0, z. B. Katar)
    const willRain = opts.forceRainScenario === true
      ? true
      : opts.forceRainScenario === false
        ? false
        : this.rand() < Math.min(0.85, rainChance + rainBonus);

    const [minPeak, maxPeak] = wp.peakWetnessRange ?? [0.62, 0.96];
    const [minDur, maxDur] = wp.rainDurationLapsRange ?? [3.2, 6.0];
    const rainStartLap = willRain ? 2.6 + this.rand() * 2.4 : Infinity;
    const peakWetness = willRain ? minPeak + this.rand() * (maxPeak - minPeak) : 0;
    const rainDurationLaps = willRain ? minDur + this.rand() * (maxDur - minDur) : 0;

    return {
      state: 'DRY',
      label: WEATHER_STATES.DRY.label,
      wetness: 0, // 0 = knochentrocken, 0.18..0.55 = Niesel, >0.55 = nass
      targetWetness: 0,
      trackTempC: wp.baseTempC ?? 26,
      willRain,
      rainStartLap,
      rainEndLap: willRain ? rainStartLap + rainDurationLaps : Infinity,
      peakWetness,
      forecastText: willRain
        ? `Regen ab ca. Runde ${Math.ceil(rainStartLap)} erwartet`
        : (wp.dryForecastText ?? 'Trocken & sonnig'),
      rainIntensity: 0, // 0..1 für Regen-Partikel im Renderer
    };
  }

  _createStartingGrid(opts) {
    const desiredPlayerPos = clamp(Math.round(opts.playerGridPosition ?? 10), 1, DRIVER_ROSTER.length);
    const playerCompound = TYRE_COMPOUNDS[opts.startingCompound] ? opts.startingCompound : 'MEDIUM';

    const playerEntry = DRIVER_ROSTER.find((d) => d.isPlayer);
    const aiEntries = DRIVER_ROSTER.filter((d) => !d.isPlayer);

    const ordered = [];
    let aiIdx = 0;
    for (let slot = 1; slot <= DRIVER_ROSTER.length; slot++) {
      if (slot === desiredPlayerPos) {
        ordered.push(playerEntry);
      } else {
        ordered.push(aiEntries[aiIdx++]);
      }
    }

    const slotSpacing = 0.0046;
    const halfTrack = (this.map.trackWidth ?? 44) * 0.5;
    const gridLateral = Math.min(this.maxTrackLateralPx * 0.72, halfTrack * 0.42);

    return ordered.map((entry, idx) => {
      const gridPos = idx + 1;
      const startProgress = normalizeProgress(0.996 - idx * slotSpacing, true);
      const laneSide = idx % 2 === 0 ? -1 : 1;
      const lateralOffset = laneSide * gridLateral;

      // KI startet mit realistischer Reifen-Mischung (Soft vorne, Medium Mitte, Hard hinten)
      let compound = playerCompound;
      if (!entry.isPlayer) {
        if (gridPos <= 6) compound = this.rand() < 0.72 ? 'SOFT' : 'MEDIUM';
        else if (gridPos <= 14) compound = this.rand() < 0.65 ? 'MEDIUM' : 'SOFT';
        else compound = this.rand() < 0.58 ? 'HARD' : 'MEDIUM';
      }

      const sample = this.geometry.track.sampleWithOffset(startProgress, lateralOffset);

      return {
        id: entry.id,
        code: entry.code,
        name: entry.name,
        team: entry.team,
        number: entry.number,
        color: entry.color,
        bodyColor: entry.bodyColor ?? entry.color,
        accent: entry.accent,
        wingColor: entry.wingColor ?? entry.accent,
        noseAccent: entry.noseAccent ?? null,
        isPlayer: Boolean(entry.isPlayer),
        skill: entry.skill,
        rainSkill: entry.rainSkill,
        aggression: entry.aggression,

        // Streckenposition
        gridPosition: gridPos,
        position: gridPos,
        lap: 1,
        progress: startProgress,
        totalDistance: -idx * slotSpacing,
        lateralOffset,
        targetLateralOffset: lateralOffset,
        x: sample.x,
        y: sample.y,
        angle: sample.angle,
        speed: 0,
        speedKmh: 0,
        sector: 3,

        // Reifen & Strategie
        tyreCompound: compound,
        tyreWear: 0,         // 0 = neu, 1 = abgefahren
        tyreLife: 100,       // 100% -> 0%
        tyreTempC: TYRE_COMPOUNDS[compound].optimalTempC - 18,
        tyreTempZone: 'COLD',
        stintLaps: 0,
        lateralLoad: 0,
        brakingLoad: 0,
        accelLoad: 0,
        prevSpeedNorm: 0,
        strategyMode: entry.isPlayer ? 'NEUTRAL' : this._pickAiStrategy(entry),
        plannedPitLap: entry.isPlayer ? null : this._planAiPitLap(compound, gridPos),
        aiRainReactionDelayLaps: 0.05 + this.rand() * 0.90, // gestaffelte Reaktion (0–1 Rd.)
        aiDryReactionDelayLaps: 0.05 + this.rand() * 0.65,
        rainPitQueuedLap: null,

        // Boxenstopp-Status
        pitRequested: false,
        nextCompound: null,
        inPitLane: false,
        inPitBox: false,
        pitProgress: 0,
        pitTimerSec: 0,
        pitStops: 0,
        lastPitDurationSec: null,
        pitCooldownLaps: 0,
        pitExitWaitSec: 0,
        pitBayProgress: entry.isPlayer
          ? this.pitBoxStopProgress
          : (this.teamPitBayProgress.get(entry.team) ?? this.pitBoxStopProgress),
        pitStopTargetProgress: entry.isPlayer
          ? this.pitBoxStopProgress
          : (this.teamPitBayProgress.get(entry.team) ?? this.pitBoxStopProgress),

        // Dynamische Renneffekte & Verkehrs-Hysterese
        drsActive: false,
        inTunnel: false,
        inSlipstream: false,
        launchBonus: 0,
        launchTimerSec: 0,
        overtakeCooldownSec: 0,
        laneLockTimerSec: 0,
        lockedLaneOffset: null,
        overtakeTargetId: null,
        stuckTimerSec: 0,
        blueFlagActive: false,
        blueFlagTimerSec: 0,
        blueFlagSide: 0,
        gapToLeaderSec: 0,
        gapToAheadSec: 0,
        lapsDown: 0,
        lastCheckpointIdx: -1,

        // Zeiten & Ergebnis
        currentLapStartSec: 0,
        lastLapFinishDistance: -idx * slotSpacing,
        lastLapTimeSec: null,
        bestLapTimeSec: null,
        lapTimes: [],
        finished: false,
        finishOrder: null,
        finishTimeSec: null,

        // Ausfall / Unfall (seitlich in Auslaufzone, dann Ausblendung)
        crashed: false,
        dnf: false,
        crashProgress: null,
        crashSlideStartLat: 0,
        crashTargetLat: 0,
        crashSlideTimerSec: 0,
        crashAngleOffset: 0,
        wreckTimerSec: 0,
        wreckAlpha: 1,
        wreckRemoved: false,
        status: 'GRID',
      };
    });
  }

  _pickAiStrategy(entry) {
    if (entry.aggression > 0.72) return 'PUSH';
    if (entry.aggression < 0.50) return 'CONSERVE';
    return 'NEUTRAL';
  }

  _planAiPitLap(compound, gridPos) {
    const jitter = (this.rand() - 0.5) * 1.4;
    if (compound === 'SOFT') return clamp(4.2 + jitter, 3, Math.max(3, this.totalLaps - 2));
    if (compound === 'MEDIUM') return clamp(6.6 + jitter, 4, Math.max(4, this.totalLaps - 2));
    return clamp(9.2 + jitter, 6, Math.max(6, this.totalLaps - 1));
  }

  // --- Steuerung & öffentliche API ---

  /**
   * Startet den 5-Lichter-Startcountdown.
   */
  startLightsSequence() {
    if (this.phase !== RACE_PHASES.PRE_RACE) return false;
    this.phase = RACE_PHASES.COUNTDOWN;
    this.countdownTimerSec = 0;
    this.lightsCount = 0;
    this._emitRadio('RENNLEITUNG', 'Startsequenz läuft – bereit für die Ampel!', 'info', 'start');
    return true;
  }

  /**
   * Startet das Rennen direkt (z. B. ohne Start-Minigame oder nach Countdown).
   */
  startRace() {
    if (this.phase === RACE_PHASES.RACING || this.phase === RACE_PHASES.FINISHED) return false;
    this.phase = RACE_PHASES.RACING;
    this.lightsCount = 0;
    for (const d of this.drivers) {
      d.status = 'RACING';
      d.currentLapStartSec = this.elapsedTimeSec;
    }
    this._emitRadio(
      'INGENIEUR',
      this.map.startRadioMsg ?? 'Lights out and away we go! Sauber durch Sainte Dévote!',
      'positive',
      'start'
    );
    return true;
  }

  /**
   * Minigame-Schnittstelle 1: Startreaktion des Spielers.
   * Wertet `reactionMs` aus und vergibt Blitzstart oder Wheelspin.
   *
   * @param {number} reactionMs - Reaktionszeit in Millisekunden (<=0 = Frühstart)
   */
  applyStartReaction(reactionMs) {
    const ms = Number.isFinite(reactionMs) ? Math.round(reactionMs) : 550;
    let rating = 'NORMAL';
    let label = 'Solider Start';
    let launchBonus = 0.0;
    let duration = 2.5;
    let radioMsg = 'Solider Start – Position im Feld halten.';
    let severity = 'info';

    if (ms < 0) {
      rating = 'JUMP_START';
      label = 'Frühstart!';
      launchBonus = -0.22;
      duration = 4.2;
      radioMsg = 'Frühstart! Wir mussten Gas wegnehmen – bitte Fokus!';
      severity = 'warning';
    } else if (ms <= 220) {
      rating = 'BLITZSTART';
      label = 'Blitzstart!';
      launchBonus = 0.24;
      duration = 3.4;
      radioMsg = `Blitzstart (${ms} ms)! Mega-Reaktion – wir attackieren sofort!`;
      severity = 'positive';
    } else if (ms <= 380) {
      rating = 'GOOD';
      label = 'Guter Start';
      launchBonus = 0.11;
      duration = 2.8;
      radioMsg = `Guter Start (${ms} ms)! Schön sauber weggekommen.`;
      severity = 'positive';
    } else if (ms > 620) {
      rating = 'WHEELSPIN';
      label = 'Wheelspin!';
      launchBonus = -0.20;
      duration = 3.6;
      radioMsg = `Wheelspin am Start (${ms} ms)! Zu langsam von der Linie – wir verlieren Schwung.`;
      severity = 'warning';
    } else {
      radioMsg = `Normaler Start (${ms} ms). Jetzt Rhythmus finden!`;
    }

    if (this.phase === RACE_PHASES.PRE_RACE || this.phase === RACE_PHASES.COUNTDOWN) {
      this.startRace();
    }

    this.player.launchBonus = launchBonus;
    this.player.launchTimerSec = duration;

    // KI bekommt leichte Zufalls-Startstreuung
    for (const d of this.drivers) {
      if (!d.isPlayer) {
        d.launchBonus = (this.rand() - 0.5) * 0.12;
        d.launchTimerSec = 2.2 + this.rand() * 1.1;
      }
    }

    this.startReaction = { reactionMs: ms, rating, label, launchBonus };
    this._emitRadio('INGENIEUR', radioMsg, severity, 'start_reaction');
    return { ...this.startReaction };
  }

  /**
   * Strategie-Modus des Spielers ändern: `CONSERVE`, `NEUTRAL` oder `PUSH`.
   */
  setStrategyMode(mode) {
    if (!STRATEGY_MODES[mode]) {
      throw new Error(`Unbekannter Strategie-Modus: ${mode}`);
    }
    if (this.strategyMode === mode) return this.strategyMode;
    this.strategyMode = mode;
    this.player.strategyMode = mode;
    this._emitRadio(
      'INGENIEUR',
      `Modus auf ${STRATEGY_MODES[mode].label.toUpperCase()} gestellt.`,
      mode === 'PUSH' ? 'warning' : 'info',
      'strategy'
    );
    return this.strategyMode;
  }

  /**
   * Minigame-Schnittstelle 2a: Boxenstopp für das Rundenende anfordern.
   * Das Auto biegt am nächsten `pitEntryProgress` in `pitLanePoints` ab und
   * triggert am Stopppunkt `onEnterPitBox`.
   *
   * @param {'SOFT'|'MEDIUM'|'HARD'|'INTER'} nextCompound
   */
  triggerPitCall(nextCompound) {
    if (this.player.dnf || this.player.finished) {
      return { ok: false, reason: 'DRIVER_NOT_RACING' };
    }
    if (this.player.inPitLane) {
      return { ok: false, reason: 'ALREADY_IN_PIT' };
    }
    const compound = TYRE_COMPOUNDS[nextCompound] ? nextCompound : this.player.tyreCompound;
    this.player.pitRequested = true;
    this.player.nextCompound = compound;
    this.playerPitCall.requested = true;
    this.playerPitCall.nextCompound = compound;

    this._emitRadio(
      'INGENIEUR',
      `Box diese Runde! Wir machen frische ${TYRE_COMPOUNDS[compound].label} bereit.`,
      'info',
      'pit_call'
    );
    return { ok: true, nextCompound: compound };
  }

  /**
   * Bricht einen angeforderten Boxenstopp ab, solange das Auto noch nicht in der Boxengasse ist.
   */
  cancelPitCall() {
    if (this.player.inPitLane) return false;
    this.player.pitRequested = false;
    this.player.nextCompound = null;
    this.playerPitCall.requested = false;
    this.playerPitCall.nextCompound = null;
    this._emitRadio('INGENIEUR', 'Stay out! Boxenstopp abgebrochen.', 'info', 'pit_cancel');
    return true;
  }

  /**
   * Minigame-Schnittstelle 2b: Beendet den Boxenstopp des Spielers mit der
   * im Minigame erspielten Standzeit (in Sekunden) und zieht die neuen Reifen auf.
   *
   * @param {number} pitDurationSeconds
   */
  finishPitStop(pitDurationSeconds) {
    if (!this.player.inPitBox) {
      return { ok: false, reason: 'NOT_IN_PIT_BOX' };
    }
    const duration = clamp(Number(pitDurationSeconds) || 2.8, 1.6, 12.0);
    const compound = this.player.nextCompound ?? this.player.tyreCompound;
    this._applyNewTyres(this.player, compound);

    this.player.inPitBox = false;
    this.player.status = 'PIT_EXIT';
    this.player.pitStops += 1;
    this.player.pitCooldownLaps = 1;
    this.player.lastPitDurationSec = duration;
    this.player.nextCompound = null;
    this.player.pitRequested = false;

    const rating = duration <= 2.3
      ? 'BLITZSTOPP'
      : duration <= 3.1
        ? 'SAUBER'
        : duration <= 4.3
          ? 'OK'
          : 'LANGSAM';

    this.playerPitCall.requested = false;
    this.playerPitCall.inPitBox = false;
    this.playerPitCall.lastStopDurationSec = duration;
    this.playerPitCall.lastStopRating = rating;

    // Warn-Flags für neue Reifen zurücksetzen
    this.radioFlags.tyreWarn = false;
    this.radioFlags.tyreCritical = false;
    this.radioFlags.overheatWarn = false;

    const msg = rating === 'BLITZSTOPP'
      ? `Mega-Stopp in ${duration.toFixed(2)} s! Frische ${TYRE_COMPOUNDS[compound].label} – Go, go, go!`
      : rating === 'LANGSAM'
        ? `Problem beim Stopp (${duration.toFixed(2)} s) – raus und Zeit aufholen!`
        : `Stopp in ${duration.toFixed(2)} s! ${TYRE_COMPOUNDS[compound].label} sitzen – push out-lap!`;

    this._emitRadio('BOXENCREW', msg, rating === 'LANGSAM' ? 'warning' : 'positive', 'pit_done');
    return { ok: true, durationSec: duration, compound, rating };
  }

  /**
   * Zeitraffer setzen (`1`, `2`, `4`).
   */
  setTimeScale(scale) {
    const valid = VALID_TIME_SCALES.includes(scale)
      ? scale
      : VALID_TIME_SCALES.reduce((best, curr) =>
          Math.abs(curr - scale) < Math.abs(best - scale) ? curr : best
        );
    this.timeScale = valid;
    return this.timeScale;
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    return this.paused;
  }

  togglePause() {
    this.paused = !this.paused;
    return this.paused;
  }

  // --- Haupt-Simulationsloop ---

  /**
   * Aktualisiert die gesamte Rennsimulation mit festen Sub-Steps (deterministisch bei 1x/2x/4x).
   * @param {number} rawDtSeconds - Delta-Zeit eines Frames in Sekunden
   */
  update(rawDtSeconds) {
    const dt = clamp(Number(rawDtSeconds) || 0, 0, 0.1);
    if (this.paused || dt <= 0) return this.getSnapshot();

    const scaledDt = dt * this.timeScale;
    const maxStep = 0.02;
    let remaining = scaledDt;

    while (remaining > 1e-6) {
      const step = Math.min(maxStep, remaining);
      this._step(step);
      remaining -= step;
    }

    return this.getSnapshot();
  }

  _step(dt) {
    // 1. Startsequenz / Countdown (5 rote Lichter -> Lights out)
    if (this.phase === RACE_PHASES.COUNTDOWN) {
      this.countdownTimerSec += dt;
      this.lightsCount = Math.min(5, Math.floor(this.countdownTimerSec / 0.85) + 1);
      if (this.countdownTimerSec >= 4.9) {
        this.startRace();
      }
      return;
    }

    if (this.phase !== RACE_PHASES.RACING) return;

    // 2. Wenn Spieler gerade im Boxenstopp-Minigame pausiert ist, läuft die KI weiter
    //    (damit ein langsames Minigame tatsächlich Zeit auf der Strecke kostet!)
    this.elapsedTimeSec += dt;

    if (this.player.inPitBox && (this.options.autoFinishPitStopDelaySec ?? 0) > 0) {
      this.pitAutoTimerSec += dt;
      if (this.pitAutoTimerSec >= this.options.autoFinishPitStopDelaySec) {
        this.pitAutoTimerSec = 0;
        this.finishPitStop(2.75);
      }
    }

    // 3. Dynamisches Wetter & Streckentemperatur
    this._updateWeather(dt);

    // 4. Flaggen, Safety Car & Zwischenfälle
    this._updateFlagsAndIncidents(dt);

    // 5. Alle Autos für diesen Sub-Step vorbereiten (Wunschbewegung ohne Commit)
    const standingsBefore = this._computeStandings();
    const orderById = new Map(standingsBefore.map((d, i) => [d.id, i]));
    const prevStateById = new Map();
    const pendingTrackMotion = [];

    for (const driver of this.drivers) {
      if (driver.dnf || driver.finished) continue;
      prevStateById.set(driver.id, {
        x: driver.x,
        y: driver.y,
        angle: driver.angle,
        progress: driver.progress,
        totalDistance: driver.totalDistance,
        lateralOffset: driver.lateralOffset,
        inPitLane: driver.inPitLane,
      });

      if (!driver.isPlayer && !driver.inPitLane) {
        this._updateAiDecisions(driver);
      }

      if (driver.inPitLane) {
        this._updateDriverInPitLane(driver, dt);
        continue;
      }

      const motion = this._computeDriverDesiredMotion(driver, dt, standingsBefore, orderById.get(driver.id));
      if (motion) {
        pendingTrackMotion.push({ driver, motion });
      }
    }

    // 6. Monotone Forward-Only 2D-Kapsel-Kollisions- & Überhol-Auflösung (0 Teleports, 0 Clips!)
    this._resolveTrafficAndOvertakes(dt, pendingTrackMotion);

    // 6b. Diagnose-Ringpuffer aktualisieren (für den Log-Export-Button)
    this._recordDiagnosticStep(dt, prevStateById);

    // 7. Live-Klassement & Abstände aktualisieren
    this.standings = this._computeStandings();
    this._updateGapsAndLeaderLap();

    // 8. Spieler-bezogene Team-Radio-Hinweise
    this._updatePlayerRadioAlerts();

    // 9. Rennende prüfen
    const activeDrivers = this.drivers.filter((d) => !d.dnf && !d.finished);
    if (this.player.finished || this.player.dnf || activeDrivers.length === 0) {
      if (this.phase !== RACE_PHASES.FINISHED && (this.player.finished || this.player.dnf)) {
        this.phase = RACE_PHASES.FINISHED;
        if (!this.winner) {
          this.winner = this.standings[0] ?? null;
        }
        const pos = this.player.position;
        const place = this.map.finishPlaceLabel ?? 'Monaco';
        this._emitRadio(
          'INGENIEUR',
          this.player.dnf
            ? 'Unfall – das Rennen ist für uns leider vorbei.'
            : `Zielflagge! P${pos}! ${pos <= 3 ? `Podium in ${place}!` : pos <= 10 ? 'Starke Punkte!' : 'Nächstes Mal angreifen!'}`,
          this.player.dnf ? 'urgent' : pos <= 3 ? 'positive' : 'info',
          'finish'
        );
        if (typeof this.onRaceFinish === 'function') {
          this.onRaceFinish(this.getSnapshot());
        }
      }
    }
  }

  _updateWeather(dt) {
    const w = this.weather;
    const approxLap = this.leaderLap + (this.standings[0]?.progress ?? 0);

    if (w.willRain) {
      if (approxLap >= w.rainStartLap && approxLap <= w.rainEndLap) {
        // Ansteigender Regen bis Peak
        const ramp = clamp((approxLap - w.rainStartLap) / 0.85, 0, 1);
        w.targetWetness = w.peakWetness * ramp;
        w.rainIntensity = clamp(ramp * 0.9 + (w.peakWetness - 0.5) * 0.3, 0.25, 1);
      } else if (approxLap > w.rainEndLap) {
        // Abtrocknende Strecke
        const dryOut = clamp((approxLap - w.rainEndLap) / 1.9, 0, 1);
        w.targetWetness = w.peakWetness * (1 - dryOut);
        w.rainIntensity = Math.max(0, (1 - dryOut * 2.2) * 0.5);
      } else {
        w.targetWetness = 0;
        w.rainIntensity = 0;
      }

      // Radio-Vorwarnungen
      const lapsUntilRain = w.rainStartLap - approxLap;
      if (!this.radioFlags.rainWarn2Laps && lapsUntilRain <= 2.15 && lapsUntilRain > 1.1) {
        this.radioFlags.rainWarn2Laps = true;
        this._emitRadio('METEO', 'Regen in 2 Runden erwartet! Intermediates bereithalten.', 'warning', 'weather');
      }
      if (!this.radioFlags.rainWarn1Lap && lapsUntilRain <= 0.95 && lapsUntilRain > 0.1) {
        this.radioFlags.rainWarn1Lap = true;
        this._emitRadio(
          'METEO',
          this.map.rainApproachingMsg ?? 'Schwarze Wolken über dem Hafen – Regen steht unmittelbar bevor!',
          'warning',
          'weather'
        );
      }
    }

    // Träge Angleichung der Streckennässe
    const wetnessRate = w.targetWetness > w.wetness ? 0.055 : 0.032;
    w.wetness = clamp(w.wetness + (w.targetWetness - w.wetness) * wetnessRate * dt * 10, 0, 1);
    const baseTemp = this.map.weatherProfile?.baseTempC ?? 26;
    w.trackTempC = Math.round((baseTemp - w.wetness * 9) * 10) / 10;

    const prevState = w.state;
    if (w.wetness < 0.18) w.state = 'DRY';
    else if (w.wetness < 0.55) w.state = 'DRIZZLE';
    else w.state = 'WET';
    w.label = WEATHER_STATES[w.state].label;

    if (w.state !== prevState) {
      if (w.state === 'DRIZZLE' && w.targetWetness > w.wetness) {
        if (!this.radioFlags.drizzleAlert) {
          this.radioFlags.drizzleAlert = true;
          this._emitRadio('INGENIEUR', 'Erste Tropfen! Es beginnt zu nieseln – Grip genau beobachten.', 'warning', 'weather');
        }
      } else if (w.state === 'WET') {
        if (!this.radioFlags.wetAlert) {
          this.radioFlags.wetAlert = true;
          this._emitRadio('INGENIEUR', 'Strecke jetzt richtig nass! Auf Slicks rutscht man massiv – Box für Inters?', 'urgent', 'weather');
        }
      } else if (w.state === 'DRIZZLE' && prevState === 'WET') {
        if (!this.radioFlags.dryingAlert) {
          this.radioFlags.dryingAlert = true;
          this._emitRadio('INGENIEUR', 'Es hört auf zu regnen – Ideallinie trocknet langsam ab!', 'info', 'weather');
        }
      } else if (w.state === 'DRY' && prevState === 'DRIZZLE') {
        this._emitRadio('INGENIEUR', 'Strecke wieder trocken! Zeit zurück auf Slicks.', 'info', 'weather');
      }

      if (typeof this.onWeatherChange === 'function') {
        this.onWeatherChange({ ...w });
      }
    }

    // Forecast-Text aktuell halten
    if (w.state === 'WET') {
      w.forecastText = approxLap < w.rainEndLap ? 'Anhaltender Regen' : 'Regen lässt nach';
    } else if (w.state === 'DRIZZLE') {
      w.forecastText = w.targetWetness > w.wetness ? 'Wird nasser' : 'Trocknet ab';
    } else if (w.willRain && approxLap < w.rainStartLap) {
      const rem = Math.max(1, Math.ceil(w.rainStartLap - approxLap));
      w.forecastText = `Regen in ~${rem} Rd.`;
    } else {
      w.forecastText = 'Trocken & stabil';
    }
  }

  _updateFlagsAndIncidents(dt) {
    // Verunfallte Autos seitlich in die Auslaufzone rutschen lassen & später räumen
    for (const d of this.drivers) {
      if (!d.dnf || d.wreckRemoved) continue;
      if (d.crashSlideTimerSec > 0) {
        d.crashSlideTimerSec = Math.max(0, d.crashSlideTimerSec - dt);
        const t = 1 - d.crashSlideTimerSec / 0.65;
        const ease = 1 - (1 - t) * (1 - t);
        d.lateralOffset = lerp(d.crashSlideStartLat, d.crashTargetLat, ease);
        const pt = this.geometry.track.sampleWithOffset(d.progress, d.lateralOffset);
        d.x = pt.x;
        d.y = pt.y;
        d.angle = pt.angle + d.crashAngleOffset * ease;
      }
      if (d.wreckTimerSec > 0) {
        d.wreckTimerSec -= dt;
        if (d.wreckTimerSec < 2.5) {
          d.wreckAlpha = clamp(d.wreckTimerSec / 2.5, 0, 1);
        }
        if (d.wreckTimerSec <= 0) {
          d.wreckAlpha = 0;
          d.wreckRemoved = true;
        }
      }
    }

    // Safety Car bewegen (echtes Fahrzeug vor dem Führenden, fährt am Ende in die Box!)
    if (this.safetyCar.active) {
      if (this.safetyCar.enteringPit) {
        const pitLen = this.geometry.pitLane.totalLength;
        const trackLen = this.geometry.track.totalLength;
        const pitSpeedPerSec = this.baseLapSpeedProgressPerSec * 0.48 * (trackLen / Math.max(1, pitLen));
        this.safetyCar.pitProgress = Math.min(1, this.safetyCar.pitProgress + pitSpeedPerSec * dt);
        const pt = this.geometry.pitLane.sampleAtProgress(this.safetyCar.pitProgress);
        this.safetyCar.x = pt.x;
        this.safetyCar.y = pt.y;
        this.safetyCar.angle = pt.angle;
        this.safetyCar.speedKmh = 80;
        if (this.safetyCar.pitProgress >= 0.48) {
          this._endSafetyCar();
        }
        return;
      }

      const scCurv = Math.abs(this.getCurvatureAtProgress(this.safetyCar.progress));
      const scCornerFactor = lerp(0.98, 0.72, clamp(scCurv * 0.25, 0, 1));
      const scSpeed = this.baseLapSpeedProgressPerSec * 0.56 * scCornerFactor;
      const prev = this.safetyCar.progress;
      this.safetyCar.progress = normalizeProgress(prev + scSpeed * dt, true);
      this.safetyCar.speed = scSpeed;
      this.safetyCar.speedKmh = Math.round((scSpeed / this.baseLapSpeedProgressPerSec) * this.baseTopSpeedKmh * 0.86);
      this.safetyCar.lateralOffset = lerp(
        this.safetyCar.lateralOffset,
        this.getIdealLateralOffset(this.safetyCar.progress) * 0.6,
        clamp(dt * 3.0, 0, 1)
      );
      this._syncSafetyCarCoords();

      // In der letzten SC-Runde biegt das Safety Car real in die Boxengasse ab
      if (this.safetyCar.inThisLap && crossedProgress(prev, this.safetyCar.progress, this.map.pitEntryProgress ?? 0.892)) {
        this.safetyCar.enteringPit = true;
        this.safetyCar.pitProgress = 0;
        this._emitRadio('RENNLEITUNG', 'Safety Car fährt in die Box! Restart gleich an Start/Ziel!', 'warning', 'flag');
        return;
      }

      if (crossedProgress(prev, this.safetyCar.progress, 0.0)) {
        this.safetyCar.lapsRemaining -= 1;
        if (this.safetyCar.lapsRemaining === 1 && !this.safetyCar.inThisLap) {
          this.safetyCar.inThisLap = true;
          this.radioFlags.scInCall = true;
          this._emitRadio('RENNLEITUNG', 'Safety Car kommt diese Runde rein – bereit für den Restart!', 'warning', 'flag');
        } else if (this.safetyCar.lapsRemaining <= 0 && !this.safetyCar.inThisLap) {
          this._endSafetyCar();
        }
      }
      return;
    }

    // Gelbe Flagge abklingen lassen
    if (this.flagState === TRACK_FLAGS.YELLOW) {
      this.yellowTimerSec -= dt;
      if (this.yellowTimerSec <= 0) {
        this._setFlagState(TRACK_FLAGS.GREEN);
        this.yellowSectorProgress = null;
        this._emitRadio('RENNLEITUNG', 'Grüne Flagge! Strecke wieder frei.', 'positive', 'flag');
      }
    }

    // Regelmäßiger Unfall-Check (Monaco hat enge Leitplanken!)
    this.incidentCooldownSec = Math.max(0, this.incidentCooldownSec - dt);
    this.nextCrashCheckSec -= dt;
    if (this.nextCrashCheckSec <= 0 && this.incidentCooldownSec <= 0 && this.leaderLap < this.totalLaps) {
      this.nextCrashCheckSec = 8 + this.rand() * 7;
      this._maybeTriggerAiCrash();
    }
  }

  _maybeTriggerAiCrash() {
    const candidates = this.drivers.filter((d) => !d.isPlayer && !d.dnf && !d.finished && !d.inPitLane);
    if (candidates.length < 4) return;

    // Risiko steigt bei Regen auf Slicks, starkem Verschleiß & hoher safetyCarChance der Strecke
    const rainRiskBoost = this.weather.wetness > 0.25 ? 1.85 : 1.0;
    const baseProb = 0.095 + this.safetyCarChance * 0.22;
    if (this.rand() > baseProb * rainRiskBoost) return;

    // Gewichtete Auswahl (aggressive / überhitzte / rutschende Autos crashen eher)
    let totalWeight = 0;
    const weights = candidates.map((d) => {
      const wrongTyre = this.weather.state === 'WET' && d.tyreCompound !== 'INTER' ? 2.8 : 1.0;
      const wearRisk = 1 + d.tyreWear * 1.4;
      const w = (0.5 + d.aggression) * wrongTyre * wearRisk;
      totalWeight += w;
      return w;
    });

    let r = this.rand() * totalWeight;
    let victim = candidates[0];
    for (let i = 0; i < candidates.length; i++) {
      r -= weights[i];
      if (r <= 0) {
        victim = candidates[i];
        break;
      }
    }

    this._crashDriver(victim, 'Leitplanken-Einschlag');
  }

  _crashDriver(driver, reason) {
    driver.dnf = true;
    driver.crashed = true;
    driver.speed = 0;
    driver.speedKmh = 0;
    driver.status = 'DNF';
    driver.crashProgress = driver.progress;
    driver.inSlipstream = false;
    driver.blueFlagActive = false;
    driver.drsActive = false;

    // Seitlich raus in die Auslaufzone / an die Außenbande rutschen (nie auf der Ideallinie parken!)
    const curvHere = this.getCurvatureAtProgress(driver.progress);
    const outsideSign = Math.abs(curvHere) > 0.12
      ? -Math.sign(curvHere)
      : Math.sign(driver.lateralOffset || 1);
    const tw = this.map.trackWidth ?? 40;
    driver.crashSlideStartLat = driver.lateralOffset;
    driver.crashTargetLat = outsideSign * (tw * 0.74);
    driver.crashSlideTimerSec = 0.65;
    driver.crashAngleOffset = outsideSign * (0.48 + this.rand() * 0.35);
    driver.wreckTimerSec = 9.0; // Wrack verschwindet nach kurzer Zeit
    driver.wreckAlpha = 1;
    driver.wreckRemoved = false;

    this.lastCrashInfo = {
      driverId: driver.id,
      code: driver.code,
      name: driver.name,
      lap: driver.lap,
      progress: driver.progress,
      reason,
    };
    this.incidentCooldownSec = 26;

    if (typeof this.onCarCrash === 'function') {
      this.onCarCrash({ ...this.lastCrashInfo });
    }

    // Safety-Car-Wahrscheinlichkeit aus der Map!
    const deploySC = this.safetyCar.deployCount < 2 && this.rand() < this.safetyCarChance;
    if (deploySC) {
      this._deploySafetyCar(driver);
    } else {
      this.yellowSectorProgress = driver.progress;
      this.yellowTimerSec = 9.0;
      this._setFlagState(TRACK_FLAGS.YELLOW);
      this._emitRadio(
        'RENNLEITUNG',
        `Gelbe Flagge! ${driver.code} in der Auslaufzone – Vorsicht im Sektor.`,
        'warning',
        'crash'
      );
    }
  }

  _deploySafetyCar(victim) {
    const activeStandings = this.standings.filter((d) => !d.dnf && !d.finished && !d.inPitLane);
    const leader = activeStandings[0] ?? this.standings[0] ?? this.player;
    this.safetyCar.active = true;
    this.safetyCar.inThisLap = false;
    this.safetyCar.enteringPit = false;
    this.safetyCar.pitProgress = 0;
    // Direkt vor dem Führenden auf der Strecke spawnen (in einer freien Lücke ohne Überrundete zu clippen!)
    const activeAll = this.drivers.filter((d) => !d.dnf && !d.finished && !d.inPitLane);
    let scProg = normalizeProgress((leader?.progress ?? 0) + 0.026, true);
    let scLat = this.getIdealLateralOffset(scProg) * 0.6;
    for (let step = 0; step < 12; step++) {
      const testProg = normalizeProgress((leader?.progress ?? 0) + 0.026 + step * 0.008, true);
      const testLat = this.getIdealLateralOffset(testProg) * 0.6;
      const pt = this.geometry.track.sampleWithOffset(testProg, testLat);
      let clear = true;
      for (const other of activeAll) {
        if (Math.abs(signedProgressDelta(testProg, other.progress)) > 0.035) continue;
        if (capsuleMinDistance(pt.x, pt.y, pt.angle, other.x, other.y, other.angle, this.carCapsuleHalfAxisPx) < this.carMinSepPx + 1.0) {
          clear = false;
          break;
        }
      }
      if (clear) {
        scProg = testProg;
        scLat = testLat;
        break;
      }
    }
    this.safetyCar.progress = scProg;
    this.safetyCar.lateralOffset = scLat;
    this.safetyCar.lapsRemaining = 2; // ca. 1.5–2 Runden draußen
    this.safetyCar.deployCount += 1;
    this.radioFlags.scInCall = false;
    this._syncSafetyCarCoords();
    this._setFlagState(TRACK_FLAGS.SAFETY_CAR);

    this._emitRadio(
      'INGENIEUR',
      `Safety Car! ${victim.code} ist abgeflogen – Boxenstopp kostet jetzt deutlich weniger Zeit! Box?`,
      'urgent',
      'safety_car'
    );
  }

  _endSafetyCar() {
    this.safetyCar.active = false;
    this.safetyCar.inThisLap = false;
    this.safetyCar.enteringPit = false;
    this.safetyCar.pitProgress = 0;
    this.safetyCar.lapsRemaining = 0;
    this.safetyCar.speed = 0;
    this.safetyCar.speedKmh = 0;
    this._setFlagState(TRACK_FLAGS.GREEN);
    this._emitRadio('RENNLEITUNG', 'Green Flag! Safety Car ist drin – Restart!', 'positive', 'flag');
  }

  _setFlagState(flag) {
    if (this.flagState === flag) return;
    this.flagState = flag;
    if (typeof this.onFlagChange === 'function') {
      this.onFlagChange({ flag, safetyCarActive: this.safetyCar.active });
    }
  }

  _syncSafetyCarCoords() {
    const s = this.geometry.track.sampleWithOffset(this.safetyCar.progress, this.safetyCar.lateralOffset ?? 0);
    this.safetyCar.x = s.x;
    this.safetyCar.y = s.y;
    this.safetyCar.angle = s.angle;
  }

  _computeDriverDesiredMotion(driver, dt, standingsBefore, rankIndex) {
    const prevProgress = driver.progress;
    const compound = TYRE_COMPOUNDS[driver.tyreCompound];
    const mode = STRATEGY_MODES[driver.strategyMode] ?? STRATEGY_MODES.NEUTRAL;

    // --- Launch-Effekt (Startreaktion) ---
    let launchFactor = 1.0;
    if (driver.launchTimerSec > 0) {
      driver.launchTimerSec = Math.max(0, driver.launchTimerSec - dt);
      const decay = driver.launchTimerSec / 3.4;
      launchFactor = 1 + driver.launchBonus * clamp(decay, 0, 1);
    }

    // --- Physikbasiertes Reifenmodell (Kurven-Querkräfte, Bremsen, Beschleunigen, Temperatur-Fenster) ---
    const splineSample = this.geometry.track.sampleAtProgress(driver.progress);
    const absCurv = Math.abs(this.getCurvatureAtProgress(driver.progress));
    const speedNorm = (driver.speed > 0 ? driver.speed : this.baseLapSpeedProgressPerSec * 0.6) / this.baseLapSpeedProgressPerSec;
    const rawLateralLoad = absCurv * speedNorm * speedNorm;
    const rawLongAccel = clamp((speedNorm - driver.prevSpeedNorm) / Math.max(dt, 0.016), -8, 6);
    const rawBrakingLoad = clamp(-rawLongAccel * 0.34, 0, 2.2);
    const rawAccelLoad = clamp(rawLongAccel * 0.28, 0, 1.8);

    driver.lateralLoad = lerp(driver.lateralLoad, rawLateralLoad, clamp(dt * 4.5, 0, 1));
    driver.brakingLoad = lerp(driver.brakingLoad, rawBrakingLoad, clamp(dt * 5.0, 0, 1));
    driver.accelLoad = lerp(driver.accelLoad, rawAccelLoad, clamp(dt * 5.0, 0, 1));

    const isDry = this.weather.state === 'DRY';
    const isInterOnDry = driver.tyreCompound === 'INTER' && isDry && this.weather.wetness < 0.14;
    const dryInterPenalty = isInterOnDry ? compound.dryWearMultiplier : 1.0;
    const scWearFactor = this.safetyCar.active ? 0.15 : 1.0; // Unter SC ~15% Normalverschleiß

    const effLatLoad = Math.min(driver.lateralLoad, 2.8);
    const wetCoolingCoeff = this.weather.wetness * (driver.tyreCompound === 'INTER' ? 0.045 : 0.105);
    const baseAirTemp = this.weather.trackTempC + 29;
    const tempCoolRate = (this.safetyCar.active ? 0.28 : 0.22) + wetCoolingCoeff;
    const heatFromCorners = effLatLoad * 6.3;
    const heatFromBraking = driver.brakingLoad * 4.8 + driver.accelLoad * 3.8;
    const heatFromRolling = speedNorm * 6.2;
    const interDryHeat = isInterOnDry ? 5.6 : 0;
    const heatInput = (heatFromCorners + heatFromBraking + heatFromRolling) * mode.heatMultiplier * (this.safetyCar.active ? 0.58 : 1.0) + interDryHeat;
    const tempCooling = (driver.tyreTempC - baseAirTemp) * tempCoolRate;
    driver.tyreTempC = clamp(driver.tyreTempC + (heatInput - tempCooling) * dt, 44, 134);
    driver.tyreTempZone = getTyreTempZone(driver.tyreTempC, driver.tyreCompound);

    const loadWearFactor = 0.22 + effLatLoad * 0.32 + driver.brakingLoad * 0.14 + driver.accelLoad * 0.10;
    const tempOverheatFactor = computeTempWearMultiplier(driver.tyreTempC, driver.tyreCompound);
    const baseWearPerSec = (this.baseLapSpeedProgressPerSec / 3.92) * compound.wearRate;
    driver.tyreWear = clamp(
      driver.tyreWear + baseWearPerSec * loadWearFactor * mode.wearMultiplier * dryInterPenalty * scWearFactor * tempOverheatFactor * dt,
      0,
      1
    );
    driver.tyreLife = Math.round((1 - driver.tyreWear) * 1000) / 10;

    // Risiko eines eigenen Fahrfehlers bei extremem Push + abgefahrenen Reifen / Slicks im Starkregen
    if (!this.safetyCar.active && driver.isPlayer && this.leaderLap < this.totalLaps) {
      const severeSlickRain = this.weather.wetness > 0.65 && driver.tyreCompound !== 'INTER';
      const deadTyresPush = driver.strategyMode === 'PUSH' && driver.tyreWear > 0.90;
      if ((deadTyresPush || (severeSlickRain && driver.strategyMode === 'PUSH')) && driver.tyreTempC > 114) {
        if (this.rand() < 0.006 * mode.crashRiskMultiplier * dt) {
          this._crashDriver(driver, severeSlickRain ? 'Aquaplaning auf Slicks' : 'Reifenschaden durch Überhitzung');
          return null;
        }
      }
    }

    // --- Aktuelle Wunschgeschwindigkeit berechnen ---
    const cornerSpeedFactor = lerp(0.58, 1.08, clamp(splineSample.speedFactor, 0.2, 1.0));
    const tyreGrip = getEffectiveTyreGrip(driver.tyreCompound, this.weather.state, this.weather.wetness);
    const tempGripFactor = computeTempGripFactor(driver.tyreTempC, driver.tyreCompound);
    const wearFactor = computeWearFactor(driver.tyreWear);
    const warmupPenalty = driver.stintLaps < 0.16 ? 0.97 : 1.0;
    const effectiveSkill = lerp(driver.skill, driver.rainSkill, this.weather.wetness);

    const inDrsZone = Array.isArray(this.map.drsZones)
      && this.map.drsZones.some((z) => isProgressInRange(driver.progress, z));
    let canUseDrs = false;
    if (inDrsZone && this.flagState === TRACK_FLAGS.GREEN && this.weather.state === 'DRY' && driver.lap >= 2 && rankIndex > 0) {
      const ahead = standingsBefore[rankIndex - 1];
      if (ahead && !ahead.dnf && !ahead.inPitLane) {
        const dist = forwardProgressDelta(driver.progress, ahead.progress);
        if (dist > 0.002 && dist < 0.036) canUseDrs = true;
      }
    }
    driver.drsActive = canUseDrs;
    const drsBonus = canUseDrs ? 1.042 : 1.0;
    const slipstreamBonus = driver.inSlipstream && this.flagState === TRACK_FLAGS.GREEN ? 1.022 : 1.0;
    const blueFlagYield = driver.blueFlagTimerSec > 0 && this.flagState === TRACK_FLAGS.GREEN ? 0.84 : 1.0;

    let flagMultiplier = 1.0;
    if (this.safetyCar.active && !this.safetyCar.enteringPit) {
      const activeRank = standingsBefore
        .filter((d) => !d.dnf && !d.finished && !d.inPitLane)
        .findIndex((d) => d.id === driver.id);
      const slotRank = Math.max(0, activeRank);
      const distBehindSc = forwardProgressDelta(driver.progress, this.safetyCar.progress);
      const targetSlotDist = clamp(0.017 + slotRank * this.minFollowGapProgress * 1.15, 0.017, 0.28);
      if (distBehindSc < 0.014) {
        flagMultiplier = 0.24;
      } else if (distBehindSc > targetSlotDist + 0.025) {
        flagMultiplier = 0.78;
      } else if (distBehindSc < targetSlotDist - 0.006) {
        flagMultiplier = 0.38;
      } else {
        flagMultiplier = 0.54;
      }
    } else if (this.flagState === TRACK_FLAGS.YELLOW && this.yellowSectorProgress !== null) {
      const d = Math.min(
        forwardProgressDelta(driver.progress, this.yellowSectorProgress),
        forwardProgressDelta(this.yellowSectorProgress, driver.progress)
      );
      if (d < 0.09) flagMultiplier = 0.70;
    }

    const paceProgressPerSec =
      this.baseLapSpeedProgressPerSec
      * effectiveSkill
      * mode.speedMultiplier
      * tyreGrip
      * tempGripFactor
      * wearFactor
      * warmupPenalty
      * cornerSpeedFactor
      * launchFactor
      * drsBonus
      * slipstreamBonus
      * blueFlagYield
      * flagMultiplier;

    driver.overtakeCooldownSec = Math.max(0, driver.overtakeCooldownSec - dt);
    driver.laneLockTimerSec = Math.max(0, driver.laneLockTimerSec - dt);
    driver.blueFlagTimerSec = Math.max(0, driver.blueFlagTimerSec - dt);
    driver.blueFlagActive = driver.blueFlagTimerSec > 0;
    driver.inSlipstream = false;

    const idealOffset = this.getIdealLateralOffset(driver.progress);
    let desiredLat = driver.targetLateralOffset;
    if (driver.blueFlagTimerSec > 0 && driver.blueFlagSide !== 0) {
      desiredLat = driver.blueFlagSide * (this.maxTrackLateralPx * 0.94);
    } else if (driver.laneLockTimerSec > 0 && driver.lockedLaneOffset !== null) {
      desiredLat = driver.lockedLaneOffset;
    } else {
      driver.lockedLaneOffset = null;
      driver.overtakeTargetId = null;
      // Während der Startphase sanft aus den Startboxen einfädeln
      if (driver.totalDistance < 0.065) {
        const blend = clamp((driver.totalDistance - 0.015) / 0.05, 0, 1);
        desiredLat = lerp(driver.lateralOffset, idealOffset, clamp(dt * 2.2 * blend, 0, 1));
      } else {
        desiredLat = idealOffset;
      }
    }
    driver.targetLateralOffset = clamp(desiredLat, -this.maxTrackLateralPx, this.maxTrackLateralPx);

    return {
      prevProgress,
      prevSpeedNorm: speedNorm,
      desiredSpeed: paceProgressPerSec,
      desiredDs: Math.max(0, paceProgressPerSec * dt),
      remainingDs: Math.max(0, paceProgressPerSec * dt),
      actualDs: 0,
      absCurv,
      inDrsZone,
    };
  }

  _commitDriverMotion(driver, motion, dt, didMove) {
    const prevProgress = motion.prevProgress;
    const nextProgress = driver.progress;
    const deltaProgress = motion.actualDs;

    driver.stintLaps += deltaProgress;
    const effectiveSpeed = dt > 1e-6 ? deltaProgress / dt : 0;
    if (didMove) {
      // Beim sanften Speed-Matching weich interpolieren statt harter Sprünge
      driver.speed = motion.speedMatched
        ? lerp(driver.speed, effectiveSpeed, clamp(dt * 10, 0.2, 1))
        : effectiveSpeed;
    } else {
      driver.speed = Math.min(motion.desiredSpeed, driver.speed * 0.90);
    }
    driver.prevSpeedNorm = motion.prevSpeedNorm;
    driver.speedKmh = Math.round(
      clamp((driver.speed / this.baseLapSpeedProgressPerSec) * this.baseTopSpeedKmh * 0.86, 0, this.maxTopSpeedKmh)
    );
    driver.inTunnel = this.map.tunnelRange ? isProgressInRange(driver.progress, this.map.tunnelRange) : false;
    driver.sector = this._getSectorForProgress(driver.progress);

    if (deltaProgress > 0) {
      this._recordCheckpoints(driver, driver.totalDistance - deltaProgress, dt);
    }

    // --- Boxeneinfahrt prüfen ---
    if (driver.pitRequested && crossedProgress(prevProgress, nextProgress, this.map.pitEntryProgress ?? 0.892)) {
      this._enterPitLane(driver);
      return;
    }

    // --- Start/Ziel-Überquerung prüfen ---
    if (crossedProgress(prevProgress, nextProgress, 0.0) && driver.totalDistance > 0.25) {
      const distPastLine = nextProgress;
      const frac = clamp(1 - distPastLine / Math.max(1e-6, deltaProgress), 0, 1);
      const exactCrossTime = this.elapsedTimeSec - dt * (1 - frac);
      this._onLapComplete(driver, exactCrossTime);
    }
  }

  _updateAiDecisions(driver) {
    const w = this.weather;
    const approxLap = driver.lap + driver.progress;

    // 1. Wetterwechsel-Reaktion (zügig & gestaffelt innerhalb von 1–2 Runden, umgeht Cooldown!)
    const rainComingOrActive =
      (w.willRain && w.targetWetness > 0.24 && approxLap >= w.rainStartLap + 0.05)
      || w.wetness >= 0.28
      || w.state === 'WET';

    if (!driver.pitRequested && driver.lap < this.totalLaps) {
      if (rainComingOrActive && driver.tyreCompound !== 'INTER' && w.targetWetness >= 0.28) {
        const triggerLap = (w.willRain ? w.rainStartLap : approxLap) + driver.aiRainReactionDelayLaps;
        if (approxLap >= triggerLap || w.wetness >= 0.50) {
          driver.pitRequested = true;
          driver.nextCompound = 'INTER';
          return;
        }
      }

      const dryingToSlick =
        driver.tyreCompound === 'INTER'
        && w.targetWetness < w.wetness
        && w.wetness <= 0.36
        && w.targetWetness <= 0.22;

      if (dryingToSlick) {
        const dryTriggerBase = w.willRain ? w.rainEndLap + 0.35 : approxLap;
        if (approxLap >= dryTriggerBase + driver.aiDryReactionDelayLaps || w.wetness <= 0.16) {
          driver.pitRequested = true;
          driver.nextCompound = (this.totalLaps - driver.lap) <= 4.5 ? 'SOFT' : 'MEDIUM';
          return;
        }
      }
    }

    // Wenn bereits Boxenstopp geplant und Wetter nass wird, Zielreifen auf INTER ändern!
    if (driver.pitRequested && w.wetness >= 0.28 && w.targetWetness >= 0.28) {
      driver.nextCompound = 'INTER';
    }

    if (driver.pitRequested || driver.pitCooldownLaps > 0) return;

    // 2. Strategischer Safety-Car-Boxenstopp ("cheap stop")
    if (this.safetyCar.active && driver.pitStops === 0 && driver.tyreWear > 0.36 && driver.lap < this.totalLaps - 1) {
      if (this.rand() < 0.012) {
        driver.pitRequested = true;
        driver.nextCompound = w.wetness > 0.32 ? 'INTER' : ((this.totalLaps - driver.lap) <= 5 ? 'SOFT' : 'MEDIUM');
        return;
      }
    }

    // 3. Regulärer Boxenstopp-Plan oder starker Reifenverschleiß
    if ((driver.plannedPitLap && approxLap >= driver.plannedPitLap) || driver.tyreWear > 0.78) {
      if (driver.lap < this.totalLaps - 1 && driver.pitStops < 2) {
        driver.pitRequested = true;
        if (w.wetness > 0.30 && w.targetWetness >= 0.25) {
          driver.nextCompound = 'INTER';
        } else {
          const lapsLeft = this.totalLaps - driver.lap;
          if (lapsLeft <= 4.5) driver.nextCompound = 'SOFT';
          else if (driver.tyreCompound === 'SOFT') driver.nextCompound = 'MEDIUM';
          else driver.nextCompound = this.rand() < 0.5 ? 'SOFT' : 'HARD';
        }
      }
    }

    // Dynamischer KI-Modus im Rennen
    if (this.safetyCar.active) {
      driver.strategyMode = 'CONSERVE';
    } else if (driver.tyreWear > 0.74 || driver.tyreTempC > (TYRE_COMPOUNDS[driver.tyreCompound]?.overheatTempC ?? 108) + 4) {
      driver.strategyMode = 'CONSERVE';
    } else if (driver.pitRequested) {
      driver.strategyMode = 'PUSH';
    } else {
      driver.strategyMode = this._pickAiStrategy(driver);
    }
  }

  _computePitLaneLateral(driver, pitProg) {
    const targetProg = driver.pitStopTargetProgress ?? driver.pitBayProgress ?? this.pitBoxStopProgress;
    const pullSpan = 0.065;
    const dist = pitProg - targetProg;
    if (driver.inPitBox) return this.pitBoxLatOffsetPx;
    if (dist < 0 && driver.pitRequested) {
      const t = clamp(1 + dist / pullSpan, 0, 1);
      const smooth = t * t * (3 - 2 * t);
      return lerp(this.pitFastLaneLatOffsetPx, this.pitBoxLatOffsetPx, smooth);
    }
    if (dist >= 0 && !driver.pitRequested) {
      const t = clamp(dist / pullSpan, 0, 1);
      const smooth = t * t * (3 - 2 * t);
      return lerp(this.pitBoxLatOffsetPx, this.pitFastLaneLatOffsetPx, smooth);
    }
    return this.pitFastLaneLatOffsetPx;
  }

  _samplePitPose(pitProg, lateralPx) {
    const pt = this.geometry.pitLane.sampleAtProgress(clamp(pitProg, 0, 1));
    return {
      x: pt.x + (-pt.ty) * lateralPx,
      y: pt.y + pt.tx * lateralPx,
      angle: pt.angle,
    };
  }

  _enterPitLane(driver) {
    driver.inPitLane = true;
    driver.inPitBox = false;
    driver.pitProgress = 0;
    driver.pitTimerSec = 0;
    driver.drsActive = false;
    driver.inTunnel = false;
    driver.status = 'PIT_ENTRY';
    driver.lateralOffset = 0;
    driver.targetLateralOffset = 0;
    driver.pitStopTargetProgress = driver.isPlayer
      ? this.pitBoxStopProgress
      : (driver.pitBayProgress ?? this.pitBoxStopProgress);

    // Falls ein Teamkollege gerade in exakt derselben Bucht steht, leicht dahinter halten
    if (!driver.isPlayer) {
      const sameBayBusy = this.drivers.some(
        (other) =>
          other.id !== driver.id
          && other.inPitLane
          && (other.inPitBox || other.pitRequested)
          && Math.abs((other.pitStopTargetProgress ?? other.pitProgress) - driver.pitStopTargetProgress) < 0.018
      );
      if (sameBayBusy) {
        driver.pitStopTargetProgress = Math.max(this.pitBayStart * 0.7, driver.pitStopTargetProgress - 0.028);
      }
    }

    const pose = this._samplePitPose(0, 0);
    driver.x = pose.x;
    driver.y = pose.y;
    driver.angle = pose.angle;
  }

  _updateDriverInPitLane(driver, dt) {
    const pitLen = this.geometry.pitLane.totalLength;
    const trackLen = this.geometry.track.totalLength;
    const speedRatio = trackLen / Math.max(1, pitLen);
    const pitSpeedPerSec = this.baseLapSpeedProgressPerSec * this.pitSpeedLimitFactor * speedRatio;
    const stopTarget = driver.pitStopTargetProgress ?? driver.pitBayProgress ?? this.pitBoxStopProgress;

    // Steht gerade am Garagenrand in der eigenen Boxenbucht?
    if (driver.inPitBox) {
      driver.speed = 0;
      driver.speedKmh = 0;
      const boxPose = this._samplePitPose(driver.pitProgress, this.pitBoxLatOffsetPx);
      driver.x = boxPose.x;
      driver.y = boxPose.y;
      driver.angle = boxPose.angle;
      if (!driver.isPlayer) {
        driver.pitTimerSec -= dt;
        if (driver.pitTimerSec <= 0) {
          this._applyNewTyres(driver, driver.nextCompound ?? 'MEDIUM');
          driver.inPitBox = false;
          driver.status = 'PIT_EXIT';
          driver.pitStops += 1;
          driver.pitCooldownLaps = 1;
          driver.pitRequested = false;
          driver.nextCompound = null;
        }
      }
      return;
    }

    const prevPit = driver.pitProgress;
    const nextPit = prevPit + pitSpeedPerSec * dt;
    driver.pitProgress = clamp(nextPit, 0, 1);
    driver.speedKmh = Math.round(80); // Authentisches 80 km/h Pit-Lane-Tempolimit

    // Hauptstrecken-Progress monoton mitführen (kein Phantom-+1.0-Lap-Bug beim Wrap!)
    const entry = this.map.pitEntryProgress ?? 0.892;
    const exit = this.map.pitExitProgress ?? 0.129;
    const pitArcSpan = forwardProgressDelta(entry, exit);
    const prevTrackProg = driver.progress;
    const prevTotalDist = driver.totalDistance;
    const deltaPitArc = pitArcSpan * Math.max(0, driver.pitProgress - prevPit);
    driver.totalDistance += deltaPitArc;
    driver.progress = normalizeProgress(entry + pitArcSpan * driver.pitProgress, true);
    this._recordCheckpoints(driver, prevTotalDist, dt);

    // Start/Ziel-Linie wird während der Boxengassenfahrt passiert!
    if (crossedProgress(prevTrackProg, driver.progress, 0.0) && driver.totalDistance > 0.25) {
      const frac = clamp(1 - driver.progress / Math.max(1e-6, deltaPitArc), 0, 1);
      const exactCrossTime = this.elapsedTimeSec - dt * (1 - frac);
      this._onLapComplete(driver, exactCrossTime);
    }

    // Erreichen der eigenen Boxenbucht (seitlich am Garagenrand parken!)
    if (prevPit < stopTarget && driver.pitProgress >= stopTarget && driver.pitRequested) {
      driver.pitProgress = stopTarget;
      driver.inPitBox = true;
      driver.status = 'PIT_BOX';

      const pose = this._samplePitPose(stopTarget, this.pitBoxLatOffsetPx);
      driver.x = pose.x;
      driver.y = pose.y;
      driver.angle = pose.angle;

      if (driver.isPlayer) {
        this.playerPitCall.inPitBox = true;
        this.pitAutoTimerSec = 0;
        if (typeof this.onEnterPitBox === 'function') {
          this.onEnterPitBox({
            driver: this._serializeDriver(driver),
            currentCompound: driver.tyreCompound,
            nextCompound: driver.nextCompound ?? driver.tyreCompound,
            tyreLife: driver.tyreLife,
            weather: { ...this.weather },
            safetyCarActive: this.safetyCar.active,
          });
        }
      } else {
        // KI-Standzeit 2.35s .. 3.45s
        driver.pitTimerSec = 2.35 + this.rand() * 1.1;
        driver.lastPitDurationSec = Math.round(driver.pitTimerSec * 100) / 100;
      }
      return;
    }

    // Ausfahrt aus der Boxengasse zurück auf die Hauptstrecke (ohne in vorbeifahrende Autos zu spawnen!)
    if (driver.pitProgress >= 1) {
      const pitSide = this.map.pitSide === 'left' ? -1 : 1;
      const mergeCandidates = [
        pitSide * this.maxTrackLateralPx * 0.92,
        pitSide * this.maxTrackLateralPx * 0.65,
        0,
        -pitSide * this.maxTrackLateralPx * 0.85,
      ];
      let chosenLat = null;
      for (const lat of mergeCandidates) {
        const pt = this.geometry.track.sampleWithOffset(exit, lat);
        if (this._isPoseClear(driver.id, exit, pt.x, pt.y, pt.angle, this.drivers)) {
          chosenLat = lat;
          break;
        }
      }

      if (chosenLat === null && (driver.pitExitWaitSec ?? 0) < 4.0) {
        // Kurz an der Boxenausfahrtslinie warten, bis eine Lücke frei ist
        driver.pitProgress = 0.999;
        driver.pitExitWaitSec = (driver.pitExitWaitSec ?? 0) + dt;
        driver.speed = 0;
        driver.speedKmh = 0;
        const holdPose = this._samplePitPose(0.999, this.pitFastLaneLatOffsetPx);
        driver.x = holdPose.x;
        driver.y = holdPose.y;
        driver.angle = holdPose.angle;
        return;
      }

      driver.pitExitWaitSec = 0;
      driver.inPitLane = false;
      driver.inPitBox = false;
      driver.status = 'RACING';
      driver.progress = exit;
      driver.lateralOffset = chosenLat ?? pitSide * this.maxTrackLateralPx * 0.92;
      driver.targetLateralOffset = driver.lateralOffset;
      const trackPt = this.geometry.track.sampleWithOffset(exit, driver.lateralOffset);
      driver.x = trackPt.x;
      driver.y = trackPt.y;
      driver.angle = trackPt.angle;
      return;
    }

    // Sanftes Einfädeln von der Einfahrt (0) in die Fast Lane & zur eigenen Bucht
    const edgeFadeIn = clamp(driver.pitProgress / 0.14, 0, 1);
    const edgeFadeOut = clamp((1 - driver.pitProgress) / 0.14, 0, 1);
    const rawLat = this._computePitLaneLateral(driver, driver.pitProgress);
    const blendedLat = rawLat * Math.min(edgeFadeIn, edgeFadeOut);
    const pose = this._samplePitPose(driver.pitProgress, blendedLat);
    driver.x = pose.x;
    driver.y = pose.y;
    driver.angle = pose.angle;
  }

  _applyNewTyres(driver, compoundId) {
    const c = TYRE_COMPOUNDS[compoundId] ?? TYRE_COMPOUNDS.MEDIUM;
    driver.tyreCompound = c.id;
    driver.tyreWear = 0;
    driver.tyreLife = 100;
    driver.tyreTempC = c.optimalTempC - 12;
    driver.stintLaps = 0;
  }

  _recordCheckpoints(driver, prevTotalDist, dt) {
    if (driver.totalDistance <= prevTotalDist || driver.totalDistance < 0) return;
    const CP_PER_LAP = 100;
    const startCp = Math.max(0, Math.floor(Math.max(0, prevTotalDist) * CP_PER_LAP) + 1);
    const endCp = Math.floor(driver.totalDistance * CP_PER_LAP);
    if (endCp < startCp) return;

    const span = Math.max(1e-6, driver.totalDistance - prevTotalDist);
    for (let cp = startCp; cp <= endCp; cp++) {
      if (!this.checkpointTimes.has(cp)) {
        const cpDist = cp / CP_PER_LAP;
        const frac = clamp((cpDist - prevTotalDist) / span, 0, 1);
        this.checkpointTimes.set(cp, this.elapsedTimeSec - dt * (1 - frac));
      }
      driver.lastCheckpointIdx = cp;
    }
  }

  _onLapComplete(driver, crossTimeSec = this.elapsedTimeSec) {
    // Schutz vor doppeltem Runden-Trigger nach Anti-Clipping-Pushback über Start/Ziel
    if (driver.totalDistance - (driver.lastLapFinishDistance ?? -1) < 0.65) {
      return;
    }
    if (driver.lapTimes.length > 0 && crossTimeSec - driver.currentLapStartSec < 8.0) {
      return;
    }
    driver.lastLapFinishDistance = driver.totalDistance;

    const lapTime = Math.max(1, crossTimeSec - driver.currentLapStartSec);
    if (driver.lap >= 1 && driver.currentLapStartSec >= 0) {
      driver.lastLapTimeSec = lapTime;
      driver.lapTimes.push(lapTime);
      if (!driver.bestLapTimeSec || lapTime < driver.bestLapTimeSec) {
        driver.bestLapTimeSec = lapTime;
      }
      if (lapTime < this.fastestLap.timeSec && !this.safetyCar.active) {
        this.fastestLap = {
          driverId: driver.id,
          code: driver.code,
          timeSec: lapTime,
          lap: driver.lap,
        };
      }
    }
    driver.currentLapStartSec = crossTimeSec;
    if (driver.pitCooldownLaps > 0) driver.pitCooldownLaps -= 1;

    if (driver.lap >= this.totalLaps) {
      driver.finished = true;
      driver.finishOrder = ++this.finishOrderCounter;
      driver.finishTimeSec = Math.round(crossTimeSec * 1000) / 1000;
      driver.status = 'FINISHED';
      if (!this.winner) this.winner = driver;
      return;
    }

    driver.lap += 1;

    if (driver.isPlayer && driver.lap === this.totalLaps && !this.radioFlags.finalLap) {
      this.radioFlags.finalLap = true;
      const place = this.map.finishPlaceLabel ?? 'Monaco';
      this._emitRadio('INGENIEUR', `Letzte Runde in ${place}! Alles rausholen bis zur Ziellinie!`, 'positive', 'lap');
    }
  }

  _syncDriverWorldPos(d) {
    const pos = this.geometry.track.sampleWithOffset(d.progress, d.lateralOffset);
    d.x = pos.x;
    d.y = pos.y;
    d.angle = pos.angle;
  }

  _minClearanceAtPose(selfId, prog, x, y, angle, activeList) {
    const halfAxis = this.carCapsuleHalfAxisPx;
    let minDist = Infinity;

    for (let i = 0; i < activeList.length; i++) {
      const other = activeList[i];
      if (other.id === selfId || other.dnf || other.finished || other.inPitLane) continue;
      const dProg = Math.abs(signedProgressDelta(prog, other.progress));
      if (dProg > 0.04) continue;
      const d = capsuleMinDistance(x, y, angle, other.x, other.y, other.angle, halfAxis);
      if (d < minDist) minDist = d;
    }

    if (this.safetyCar.active && !this.safetyCar.enteringPit) {
      const dScProg = Math.abs(signedProgressDelta(prog, this.safetyCar.progress));
      if (dScProg <= 0.04) {
        const dSc = capsuleMinDistance(
          x,
          y,
          angle,
          this.safetyCar.x,
          this.safetyCar.y,
          this.safetyCar.angle,
          halfAxis
        );
        if (dSc < minDist) minDist = dSc;
      }
    }

    return minDist;
  }

  _isMovePairwiseSafe(
    selfId,
    curProg,
    curX,
    curY,
    curAngle,
    candProg,
    candX,
    candY,
    candAngle,
    activeList,
    minAllowed = this.carMinSepPx,
    selfTotalDistance = null
  ) {
    const halfAxis = this.carCapsuleHalfAxisPx;
    const isForwardMove = signedProgressDelta(curProg, candProg) > 1e-6;
    const hdx = Math.cos(curAngle);
    const hdy = Math.sin(curAngle);
    for (let i = 0; i < activeList.length; i++) {
      const other = activeList[i];
      if (other.id === selfId || other.dnf || other.finished || other.inPitLane) continue;
      if (Math.abs(signedProgressDelta(candProg, other.progress)) > 0.04) continue;
      const candDist = capsuleMinDistance(candX, candY, candAngle, other.x, other.y, other.angle, halfAxis);
      if (candDist >= minAllowed) continue;

      if (isForwardMove) {
        const alongHeading = (other.x - curX) * hdx + (other.y - curY) * hdy;
        // Ein hinteres Auto darf das vordere niemals blockieren (physisch dahinter ODER kleineres totalDistance im selben Pulk)
        if (alongHeading < -0.5) {
          continue;
        }
        if (
          selfTotalDistance !== null
          && Math.abs(selfTotalDistance - other.totalDistance) < 0.25
          && other.totalDistance < selfTotalDistance - 1e-5
          && alongHeading <= this.carCapsuleHalfAxisPx * 0.45
        ) {
          continue;
        }
      }

      const curDist = capsuleMinDistance(curX, curY, curAngle, other.x, other.y, other.angle, halfAxis);
      if (candDist < curDist - 1e-4) {
        return false;
      }
    }

    if (this.safetyCar.active && !this.safetyCar.enteringPit) {
      if (Math.abs(signedProgressDelta(candProg, this.safetyCar.progress)) <= 0.04) {
        const candSc = capsuleMinDistance(
          candX,
          candY,
          candAngle,
          this.safetyCar.x,
          this.safetyCar.y,
          this.safetyCar.angle,
          halfAxis
        );
        if (candSc < minAllowed) {
          const curSc = capsuleMinDistance(
            curX,
            curY,
            curAngle,
            this.safetyCar.x,
            this.safetyCar.y,
            this.safetyCar.angle,
            halfAxis
          );
          if (candSc < curSc - 1e-4) {
            return false;
          }
        }
      }
    }

    return true;
  }

  _isPoseClear(selfId, prog, x, y, angle, activeList, minAllowed = this.carMinSepPx) {
    return this._minClearanceAtPose(selfId, prog, x, y, angle, activeList) >= minAllowed;
  }

  _isLaneClear(chaser, targetLat, aheadRef, activeList = this.drivers) {
    const testProg = chaser.progress;
    const pt = this.geometry.track.sampleWithOffset(testProg, targetLat);
    const lookahead = this.minFollowGapProgress * 1.55;
    for (const other of activeList) {
      if (other.id === chaser.id || other.id === aheadRef.id || other.dnf || other.finished || other.inPitLane) {
        continue;
      }
      const dProg = Math.abs(signedProgressDelta(testProg, other.progress));
      if (dProg < lookahead) {
        const dCap = capsuleMinDistance(pt.x, pt.y, pt.angle, other.x, other.y, other.angle, this.carCapsuleHalfAxisPx);
        // Verhindert 3-wide-Einklemmen im engen Monaco-Feld
        if (dCap < this.carMinSepPx + 2.4 || Math.abs(targetLat - other.lateralOffset) < this.carMinSepPx + 2.2) {
          return false;
        }
      }
    }
    return true;
  }

  _resolveTrafficAndOvertakes(dt, pendingTrackMotion = []) {
    const canOvertake = this.flagState === TRACK_FLAGS.GREEN;
    const active = this.drivers.filter((d) => !d.dnf && !d.finished && !d.inPitLane);
    const maxLat = this.maxTrackLateralPx;
    const minSep = this.carMinSepPx;
    const minFollow = this.minFollowGapProgress;
    const sideTargetGap = minSep + 1.5; // komfortable seitliche Überholspur

    // 1. Blaue Flaggen: Überrundete Autos weichen eindeutig zur Seite aus
    if (canOvertake) {
      for (const fast of active) {
        for (const slow of active) {
          if (fast.id === slow.id) continue;
          if (fast.totalDistance - slow.totalDistance < 0.78) continue;
          const fwdGap = signedProgressDelta(fast.progress, slow.progress);
          if (fwdGap > -0.004 && fwdGap < 0.044) {
            if (slow.blueFlagTimerSec <= 0.1) {
              const fastIdeal = this.getIdealLateralOffset(fast.progress);
              slow.blueFlagSide = fastIdeal >= 0 ? -1 : 1;
            }
            slow.blueFlagTimerSec = Math.max(slow.blueFlagTimerSec, 1.4);
            slow.blueFlagActive = true;
            slow.laneLockTimerSec = 0;
            slow.lockedLaneOffset = null;
          }
        }
      }
    }

    // 2. Überhol-Planung, Spur-Lock, sanftes Speed-Matching & Side-by-Side-Respekt
    for (let i = 0; i < pendingTrackMotion.length; i++) {
      const { driver: chaser, motion } = pendingTrackMotion[i];
      motion.speedMatched = false;

      let closestAhead = null;
      let closestGap = Infinity;
      for (const candidate of active) {
        if (candidate.id === chaser.id) continue;
        const fwd = signedProgressDelta(chaser.progress, candidate.progress);
        if (fwd <= 0 || fwd > 0.032) continue;
        const latDiff = Math.abs(chaser.lateralOffset - candidate.lateralOffset);
        if (latDiff < minSep * 1.18 && fwd < closestGap) {
          closestGap = fwd;
          closestAhead = candidate;
        }
      }

      // Gelockte Überholspur freigeben, wenn sauber vorbei
      if (chaser.laneLockTimerSec > 0 && chaser.overtakeTargetId) {
        const tgt = active.find((d) => d.id === chaser.overtakeTargetId);
        if (!tgt) {
          chaser.laneLockTimerSec = 0;
          chaser.lockedLaneOffset = null;
          chaser.overtakeTargetId = null;
        } else {
          const relAhead = signedProgressDelta(tgt.progress, chaser.progress);
          if (relAhead > minFollow * 0.72) {
            chaser.laneLockTimerSec = 0;
            chaser.lockedLaneOffset = null;
            chaser.overtakeTargetId = null;
          }
        }
      }

      if (closestAhead) {
        const latDiff = Math.abs(chaser.lateralOffset - closestAhead.lateralOffset);
        const isBlocking = latDiff < minSep * 1.05;

        if (closestGap < 0.022 && isBlocking) {
          chaser.inSlipstream = true;
        }

        if (canOvertake) {
          const paceDelta = motion.desiredSpeed - closestAhead.speed;
          const isBlueFlagPass = closestAhead.blueFlagActive || chaser.totalDistance - closestAhead.totalDistance > 0.78;
          const chaserMode = STRATEGY_MODES[chaser.strategyMode] ?? STRATEGY_MODES.NEUTRAL;
          const isTightHairpin = motion.absCurv > CAR_COLLISION.maxCurvForAggressivePass && !isBlueFlagPass;

          const difficultyGate = (1 - this.overtakeDifficulty) * 0.65
            + (motion.inDrsZone ? 0.38 : 0)
            + (chaser.drsActive ? 0.30 : 0)
            + (isBlueFlagPass ? 1.0 : 0)
            + chaserMode.overtakeBonus
            + clamp((paceDelta / this.baseLapSpeedProgressPerSec) * 5.0, 0, 0.9);

          const wantsPass = !isTightHairpin
            && (paceDelta > 0 || isBlueFlagPass)
            && closestGap < minFollow * 2.2
            && (difficultyGate > 0.48 || paceDelta > this.baseLapSpeedProgressPerSec * 0.08);

          if (wantsPass && chaser.laneLockTimerSec <= 0) {
            const rightCandidate = clamp(closestAhead.lateralOffset + sideTargetGap, -maxLat, maxLat);
            const leftCandidate = clamp(closestAhead.lateralOffset - sideTargetGap, -maxLat, maxLat);
            const rightGapPx = Math.abs(rightCandidate - closestAhead.lateralOffset);
            const leftGapPx = Math.abs(leftCandidate - closestAhead.lateralOffset);
            const rightClear = rightGapPx >= minSep + 0.3 && this._isLaneClear(chaser, rightCandidate, closestAhead, active);
            const leftClear = leftGapPx >= minSep + 0.3 && this._isLaneClear(chaser, leftCandidate, closestAhead, active);

            let chosenOffset = null;
            if (rightClear && leftClear) {
              chosenOffset = rightGapPx >= leftGapPx ? rightCandidate : leftCandidate;
            } else if (rightClear) {
              chosenOffset = rightCandidate;
            } else if (leftClear) {
              chosenOffset = leftCandidate;
            }

            if (chosenOffset !== null) {
              chaser.lockedLaneOffset = chosenOffset;
              chaser.laneLockTimerSec = 1.65 + this.rand() * 0.80;
              chaser.overtakeTargetId = closestAhead.id;
              chaser.targetLateralOffset = chosenOffset;
            }
          }
        }

        // Sanftes Speed-Matching VOR der Kapsel-Grenze (verhindert Ruckeln & Braking-Spikes!)
        const hasFreePassLane =
          chaser.laneLockTimerSec > 0
          && chaser.lockedLaneOffset !== null
          && Math.abs(chaser.lockedLaneOffset - closestAhead.lateralOffset) >= minSep * 0.95;

        const followOuter = minFollow * 1.12; // ca. 28 px
        const followInner = minFollow * 0.72; // ca. 18 px
        if (isBlocking && !hasFreePassLane && closestGap < followOuter) {
          const proxT = clamp((followOuter - closestGap) / Math.max(1e-5, followOuter - followInner), 0, 1);
          const aheadSpeedRef = Math.max(closestAhead.speed, this.baseLapSpeedProgressPerSec * 0.14);
          // Direkt nach Rennstart nicht künstlich bei 0 einfrieren
          const startGuard = chaser.totalDistance < 0.04 ? this.baseLapSpeedProgressPerSec * 0.25 : 0;
          const targetFollowSpeed = Math.max(startGuard, aheadSpeedRef * 0.96);
          if (motion.desiredSpeed > targetFollowSpeed) {
            motion.desiredSpeed = lerp(motion.desiredSpeed, targetFollowSpeed, proxT * 0.92);
            motion.desiredDs = Math.max(0, motion.desiredSpeed * dt);
            motion.remainingDs = motion.desiredDs;
            motion.speedMatched = true;
          }
        }
      }

      // Side-by-Side Respekt: Wenn bereits sauber nebeneinander, nicht blind in den Nachbarn lenken!
      const sideOverlapWindow = this.carLengthProgress * 1.18;
      const sideSafeDist = minSep + 0.9;
      for (const other of active) {
        if (other.id === chaser.id) continue;
        const dProg = Math.abs(signedProgressDelta(chaser.progress, other.progress));
        if (dProg > sideOverlapWindow) continue;
        const latDiff = chaser.lateralOffset - other.lateralOffset;
        if (Math.abs(latDiff) < minSep * 0.65) continue; // echt hintereinander, nicht nebeneinander
        if (latDiff >= 0) {
          const minAllowedLat = clamp(other.lateralOffset + sideSafeDist, -maxLat, maxLat);
          if (chaser.targetLateralOffset < minAllowedLat) {
            chaser.targetLateralOffset = Math.max(chaser.lateralOffset, minAllowedLat);
          }
        } else {
          const maxAllowedLat = clamp(other.lateralOffset - sideSafeDist, -maxLat, maxLat);
          if (chaser.targetLateralOffset > maxAllowedLat) {
            chaser.targetLateralOffset = Math.min(chaser.lateralOffset, maxAllowedLat);
          }
        }
      }
      chaser.targetLateralOffset = clamp(chaser.targetLateralOffset, -maxLat, maxLat);
    }

    // 3. Monotone Forward-Only Bewegung (2 Sweeps + unbedingte Entflechtungs-Logik ohne Deadlock!)
    const ordered = [...pendingTrackMotion].sort((a, b) => b.driver.totalDistance - a.driver.totalDistance);
    const maxLatStep = CAR_COLLISION.maxSteerSpeedPxPerSec * dt;

    for (let sweep = 0; sweep < 2; sweep++) {
      let anyAdvanced = false;
      for (let i = 0; i < ordered.length; i++) {
        const item = ordered[i];
        const d = item.driver;
        const m = item.motion;

        // Sanfter seitlicher Lenkschritt (nie ein 7px-Snap!)
        let nextLat = d.lateralOffset;
        if (sweep === 0) {
          const desiredLatDelta = clamp(d.targetLateralOffset - d.lateralOffset, -maxLatStep, maxLatStep);
          if (Math.abs(desiredLatDelta) > 1e-4) {
            for (const frac of [1, 0.5, 0.25]) {
              const candLat = clamp(d.lateralOffset + desiredLatDelta * frac, -maxLat, maxLat);
              const candPt = this.geometry.track.sampleWithOffset(d.progress, candLat);
              if (
                this._isMovePairwiseSafe(
                  d.id,
                  d.progress,
                  d.x,
                  d.y,
                  d.angle,
                  d.progress,
                  candPt.x,
                  candPt.y,
                  candPt.angle,
                  active,
                  minSep,
                  d.totalDistance
                )
              ) {
                nextLat = candLat;
                break;
              }
            }
          }
        }

        const ds = m.remainingDs;
        if (ds <= 1e-7) {
          if (nextLat !== d.lateralOffset) {
            d.lateralOffset = nextLat;
            this._syncDriverWorldPos(d);
          }
          continue;
        }

        const testMove = (stepDs, lat) => {
          const p = normalizeProgress(d.progress + stepDs, true);
          const pt = this.geometry.track.sampleWithOffset(p, lat);
          const ok = this._isMovePairwiseSafe(
            d.id,
            d.progress,
            d.x,
            d.y,
            d.angle,
            p,
            pt.x,
            pt.y,
            pt.angle,
            active,
            minSep,
            d.totalDistance
          );
          return { p, pt, ok };
        };

        // 1) Voller Schritt auf neuer Spur
        let chosenDs = 0;
        let chosenLat = nextLat;
        let chosenPose = null;

        let probe = testMove(ds, nextLat);
        if (probe.ok) {
          chosenDs = ds;
          chosenLat = nextLat;
          chosenPose = probe;
        } else if (nextLat !== d.lateralOffset) {
          // 2) Vielleicht blockierte nur die Lenkbewegung? Geradeaus prüfen
          probe = testMove(ds, d.lateralOffset);
          if (probe.ok) {
            chosenDs = ds;
            chosenLat = d.lateralOffset;
            chosenPose = probe;
          }
        }

        // 3) Wenn blockiert: binäre Suche nach maximal sicherem Vorwärtsschritt (0..ds)
        if (!chosenPose) {
          const useLat = nextLat;
          const testLatOk = testMove(0, useLat).ok ? useLat : d.lateralOffset;
          let lo = 0;
          let hi = ds;
          let best = null;
          for (let it = 0; it < 8; it++) {
            const mid = (lo + hi) * 0.5;
            const res = testMove(mid, testLatOk);
            if (res.ok) {
              lo = mid;
              best = res;
            } else {
              hi = mid;
            }
          }
          if (best && lo > 1e-7) {
            chosenDs = lo;
            chosenLat = testLatOk;
            chosenPose = best;
          } else if (testLatOk !== d.lateralOffset) {
            const latOnly = testMove(0, testLatOk);
            if (latOnly.ok) {
              chosenDs = 0;
              chosenLat = testLatOk;
              chosenPose = latOnly;
            }
          }
        }

        if (chosenPose) {
          d.progress = chosenPose.p;
          d.totalDistance += chosenDs;
          d.lateralOffset = chosenLat;
          d.x = chosenPose.pt.x;
          d.y = chosenPose.pt.y;
          d.angle = chosenPose.pt.angle;
          m.actualDs += chosenDs;
          m.remainingDs = Math.max(0, m.remainingDs - chosenDs);
          if (chosenDs > 1e-6) anyAdvanced = true;
        }
      }

      // Ausweich-/Entflechtungs-Logik IMMER für feststeckende Autos ausführen (nie durch vorzeitiges break überspringen!)
      for (let i = 0; i < ordered.length; i++) {
        const { driver: d, motion: m } = ordered[i];
        if (m.actualDs > 1e-7 || m.desiredDs <= 1e-5) continue;

        let closestBlocker = null;
        let closestDist = Infinity;
        for (const other of active) {
          if (other.id === d.id) continue;
          if (Math.abs(signedProgressDelta(d.progress, other.progress)) > 0.03) continue;
          const dist = capsuleMinDistance(d.x, d.y, d.angle, other.x, other.y, other.angle, this.carCapsuleHalfAxisPx);
          if (dist < closestDist) {
            closestDist = dist;
            closestBlocker = other;
          }
        }

        const preferDir = closestBlocker
          ? (d.lateralOffset >= closestBlocker.lateralOffset ? 1 : -1)
          : (d.lateralOffset >= 0 ? -1 : 1);

        let escaped = false;
        for (const dir of [preferDir, -preferDir]) {
          const escLat = clamp(d.lateralOffset + dir * maxLatStep, -maxLat, maxLat);
          if (Math.abs(escLat - d.lateralOffset) < 1e-4) continue;
          const escPt = this.geometry.track.sampleWithOffset(d.progress, escLat);
          if (
            this._isMovePairwiseSafe(
              d.id,
              d.progress,
              d.x,
              d.y,
              d.angle,
              d.progress,
              escPt.x,
              escPt.y,
              escPt.angle,
              active,
              minSep,
              d.totalDistance
            )
          ) {
            d.lateralOffset = escLat;
            d.x = escPt.x;
            d.y = escPt.y;
            d.angle = escPt.angle;
            // Direkt kleinen Vorwärtsschritt auf freier Spur prüfen
            const stepDs = Math.min(m.remainingDs, m.desiredDs * 0.65);
            if (stepDs > 1e-7) {
              const fwdP = normalizeProgress(d.progress + stepDs, true);
              const fwdPt = this.geometry.track.sampleWithOffset(fwdP, escLat);
              if (
                this._isMovePairwiseSafe(
                  d.id,
                  d.progress,
                  d.x,
                  d.y,
                  d.angle,
                  fwdP,
                  fwdPt.x,
                  fwdPt.y,
                  fwdPt.angle,
                  active,
                  minSep,
                  d.totalDistance
                )
              ) {
                d.progress = fwdP;
                d.totalDistance += stepDs;
                d.x = fwdPt.x;
                d.y = fwdPt.y;
                d.angle = fwdPt.angle;
                m.actualDs += stepDs;
                m.remainingDs = Math.max(0, m.remainingDs - stepDs);
                anyAdvanced = true;
              }
            }
            escaped = true;
            break;
          }
        }
        if (escaped) {
          anyAdvanced = true;
        }
      }

      if (!anyAdvanced && sweep === 1) break;
    }

    // 3b. Notfall-Anti-Stuck-Fallback (GREEN / SAFETY_CAR): Kein unendlicher 0-km/h-Stau mehr!
    const allowAntiStuck = this.flagState === TRACK_FLAGS.GREEN || this.flagState === TRACK_FLAGS.SAFETY_CAR;
    if (allowAntiStuck) {
      for (let i = 0; i < ordered.length; i++) {
        const { driver: d, motion: m } = ordered[i];
        const wantsMove = m.desiredSpeed > this.baseLapSpeedProgressPerSec * 0.08;
        const effSpeed = dt > 1e-6 ? m.actualDs / dt : 0;
        const isStalled = wantsMove && effSpeed < this.baseLapSpeedProgressPerSec * 0.05;

        if (isStalled) {
          d.stuckTimerSec = (d.stuckTimerSec ?? 0) + dt;
        } else {
          d.stuckTimerSec = Math.max(0, (d.stuckTimerSec ?? 0) - dt * 2.5);
        }

        if (d.stuckTimerSec > 0.5) {
          // Spur-Blockade auflösen & sanft mit Sicherheits-Slide am Hindernis vorbeiziehen
          d.laneLockTimerSec = 0;
          d.lockedLaneOffset = null;
          d.overtakeTargetId = null;

          let blocker = null;
          let bestDist = Infinity;
          for (const other of active) {
            if (other.id === d.id) continue;
            if (Math.abs(signedProgressDelta(d.progress, other.progress)) > 0.03) continue;
            const dist = capsuleMinDistance(d.x, d.y, d.angle, other.x, other.y, other.angle, this.carCapsuleHalfAxisPx);
            if (dist < bestDist) {
              bestDist = dist;
              blocker = other;
            }
          }

          let slideDir = d.lateralOffset >= 0 ? -1 : 1;
          if (blocker) {
            if (Math.abs(d.lateralOffset - blocker.lateralOffset) > 0.25) {
              slideDir = d.lateralOffset > blocker.lateralOffset ? 1 : -1;
            } else {
              slideDir = blocker.lateralOffset >= 0 ? -1 : 1;
            }
          }

          const slideLat = clamp(d.lateralOffset + slideDir * maxLatStep * 1.45, -maxLat, maxLat);
          const slideDs = Math.min(Math.max(m.desiredDs, this.baseLapSpeedProgressPerSec * dt * 0.32), Math.max(m.remainingDs, this.baseLapSpeedProgressPerSec * dt * 0.32));
          const slideProg = normalizeProgress(d.progress + slideDs, true);
          const slidePt = this.geometry.track.sampleWithOffset(slideProg, slideLat);

          d.progress = slideProg;
          d.totalDistance += slideDs;
          d.lateralOffset = slideLat;
          d.targetLateralOffset = slideLat;
          d.x = slidePt.x;
          d.y = slidePt.y;
          d.angle = slidePt.angle;
          m.actualDs += slideDs;
          m.remainingDs = Math.max(0, m.remainingDs - slideDs);
          // Timer leicht absenken, damit er aktiv bleibt bis das Auto wieder sauber rollt
          d.stuckTimerSec = 0.38;
        }
      }
    }

    // 4. Telemetrie/Geschwindigkeit & Runden-/Boxen-Checks finalisieren
    for (let i = 0; i < ordered.length; i++) {
      const { driver, motion } = ordered[i];
      this._commitDriverMotion(driver, motion, dt, motion.actualDs > 0);
    }
  }

  // --- Diagnose-Ringpuffer (für optionalen Log-Export-Button) ---

  _resetDiagnostics() {
    this.diagnosticEvents = [];
    this.diagnosticStats = {
      framesChecked: 0,
      teleportCount: 0,
      backwardStepCount: 0,
      clipCount: 0,
      severeClipCount: 0,
      angleSnapCount: 0,
      maxJumpPx: 0,
      maxBackwardProgress: 0,
      minPairDistPx: Infinity,
      worstClipDepthPx: 0,
      maxAngleJumpRad: 0,
    };
    this.diagnosticLastSampleSec = -1;
  }

  _pushDiagnosticEvent(evt) {
    this.diagnosticEvents.push(evt);
    if (this.diagnosticEvents.length > 200) {
      this.diagnosticEvents.shift();
    }
  }

  _recordDiagnosticStep(dt, prevStateById) {
    const s = this.diagnosticStats;
    s.framesChecked += 1;
    const t = Math.round(this.elapsedTimeSec * 1000) / 1000;
    const active = this.drivers.filter((d) => !d.dnf && !d.finished && !d.inPitLane);

    // Maximal erlaubter Bewegungssprung pro Sub-Step
    const maxExpectedSpeedPx = this.baseLapSpeedProgressPerSec * this.geometry.track.totalLength * 1.65;
    const jumpThresholdPx = Math.max(10.5, maxExpectedSpeedPx * dt + 3.2);

    for (const d of active) {
      const prev = prevStateById.get(d.id);
      if (!prev || prev.inPitLane) continue;

      const jumpPx = Math.hypot(d.x - prev.x, d.y - prev.y);
      const dDist = d.totalDistance - prev.totalDistance;
      const dAng = Math.abs(normalizeAngleDiff(d.angle, prev.angle));

      if (jumpPx > s.maxJumpPx) s.maxJumpPx = jumpPx;
      if (dAng > s.maxAngleJumpRad) s.maxAngleJumpRad = dAng;

      if (dDist < -1e-6) {
        s.backwardStepCount += 1;
        if (Math.abs(dDist) > s.maxBackwardProgress) s.maxBackwardProgress = Math.abs(dDist);
        this._pushDiagnosticEvent({
          type: 'BACKWARD_STEP',
          t,
          car: d.code,
          lap: d.lap,
          prog: Math.round(d.progress * 10000) / 10000,
          dDist: Math.round(dDist * 100000) / 100000,
          jumpPx: Math.round(jumpPx * 10) / 10,
          lat: Math.round(d.lateralOffset * 10) / 10,
        });
      } else if (jumpPx > jumpThresholdPx) {
        s.teleportCount += 1;
        this._pushDiagnosticEvent({
          type: 'TELEPORT',
          t,
          car: d.code,
          lap: d.lap,
          prog: Math.round(d.progress * 10000) / 10000,
          jumpPx: Math.round(jumpPx * 10) / 10,
          thresholdPx: Math.round(jumpThresholdPx * 10) / 10,
          dLat: Math.round((d.lateralOffset - prev.lateralOffset) * 10) / 10,
          dDist: Math.round(dDist * 100000) / 100000,
        });
      }

      if (dAng > 0.35) {
        s.angleSnapCount += 1;
        this._pushDiagnosticEvent({
          type: 'ANGLE_SNAP',
          t,
          car: d.code,
          lap: d.lap,
          prog: Math.round(d.progress * 10000) / 10000,
          dAngRad: Math.round(dAng * 1000) / 1000,
          jumpPx: Math.round(jumpPx * 10) / 10,
        });
      }
    }

    // Paarweise echte 2D-Kapsel-Überlappungsprüfung
    for (let i = 0; i < active.length; i++) {
      const a = active[i];
      for (let j = i + 1; j < active.length; j++) {
        const b = active[j];
        const dProg = Math.abs(signedProgressDelta(a.progress, b.progress));
        if (dProg > 0.035) continue;
        const capDist = capsuleMinDistance(
          a.x,
          a.y,
          a.angle,
          b.x,
          b.y,
          b.angle,
          this.carCapsuleHalfAxisPx
        );
        if (capDist < s.minPairDistPx) s.minPairDistPx = capDist;
        const clipDepth = this.carMinSepPx - capDist;
        if (clipDepth > 0.15) {
          s.clipCount += 1;
          if (clipDepth > s.worstClipDepthPx) s.worstClipDepthPx = clipDepth;
          if (clipDepth > 1.0) s.severeClipCount += 1;
          if (t - this.diagnosticLastSampleSec >= 0.12 || clipDepth > 1.5) {
            this.diagnosticLastSampleSec = t;
            this._pushDiagnosticEvent({
              type: clipDepth > 1.0 ? 'CLIP_SEVERE' : 'CLIP_MINOR',
              t,
              a: a.code,
              b: b.code,
              progA: Math.round(a.progress * 10000) / 10000,
              progB: Math.round(b.progress * 10000) / 10000,
              latA: Math.round(a.lateralOffset * 10) / 10,
              latB: Math.round(b.lateralOffset * 10) / 10,
              capDistPx: Math.round(capDist * 100) / 100,
              clipDepthPx: Math.round(clipDepth * 100) / 100,
              centerDistPx: Math.round(Math.hypot(a.x - b.x, a.y - b.y) * 10) / 10,
            });
          }
        }
      }
    }
  }

  getDiagnosticLog() {
    const s = this.diagnosticStats;
    return {
      mapId: this.map.id,
      elapsedTimeSec: Math.round(this.elapsedTimeSec * 100) / 100,
      lap: this.leaderLap,
      flagState: this.flagState,
      timeScale: this.timeScale,
      weather: this.weather.state,
      config: {
        trackWidth: this.map.trackWidth,
        trackLengthPx: Math.round(this.geometry.track.totalLength * 10) / 10,
        maxTrackLateralPx: Math.round(this.maxTrackLateralPx * 100) / 100,
        carVisualScale: this.carVisualScale,
        carCapsuleRadiusPx: this.carCapsuleRadiusPx,
        carCapsuleHalfAxisPx: this.carCapsuleHalfAxisPx,
        carMinSepPx: this.carMinSepPx,
      },
      summary: {
        framesChecked: s.framesChecked,
        teleportCount: s.teleportCount,
        backwardStepCount: s.backwardStepCount,
        clipCount: s.clipCount,
        severeClipCount: s.severeClipCount,
        angleSnapCount: s.angleSnapCount,
        maxJumpPx: Math.round(s.maxJumpPx * 100) / 100,
        maxBackwardProgress: Math.round(s.maxBackwardProgress * 100000) / 100000,
        minPairDistPx: Number.isFinite(s.minPairDistPx) ? Math.round(s.minPairDistPx * 100) / 100 : null,
        worstClipDepthPx: Math.round(s.worstClipDepthPx * 100) / 100,
        maxAngleJumpRad: Math.round(s.maxAngleJumpRad * 1000) / 1000,
      },
      events: this.diagnosticEvents.slice(-120),
    };
  }

  _updatePlayerRadioAlerts() {
    const p = this.player;
    if (p.dnf || p.finished || p.inPitLane) return;

    if (!this.radioFlags.tyreWarn && p.tyreLife <= 38 && p.tyreLife > 18) {
      this.radioFlags.tyreWarn = true;
      this._emitRadio(
        'INGENIEUR',
        `Reifen bauen stark ab (${Math.round(p.tyreLife)} %). Boxenfenster prüfen!`,
        'warning',
        'tyres'
      );
    }
    if (!this.radioFlags.tyreCritical && p.tyreLife <= 18) {
      this.radioFlags.tyreCritical = true;
      this._emitRadio(
        'INGENIEUR',
        'Reifen komplett am Ende! Wir verlieren massiv Zeit – bitte Box!',
        'urgent',
        'tyres'
      );
    }
    const optimal = TYRE_COMPOUNDS[p.tyreCompound].optimalTempC;
    if (!this.radioFlags.overheatWarn && p.tyreTempC > optimal + 20) {
      this.radioFlags.overheatWarn = true;
      this._emitRadio(
        'INGENIEUR',
        `Reifentemperatur kritisch (${Math.round(p.tyreTempC)} °C)! Kurz auf Schonen gehen?`,
        'warning',
        'temp'
      );
    }
  }

  _computeStandings() {
    const list = [...this.drivers].sort((a, b) => {
      if (a.finished && b.finished) {
        if (Number.isFinite(a.finishTimeSec) && Number.isFinite(b.finishTimeSec) && a.finishTimeSec !== b.finishTimeSec) {
          return a.finishTimeSec - b.finishTimeSec;
        }
        return a.finishOrder - b.finishOrder;
      }
      if (a.finished) return -1;
      if (b.finished) return 1;
      if (a.dnf && !b.dnf) return 1;
      if (!a.dnf && b.dnf) return -1;
      return b.totalDistance - a.totalDistance;
    });

    list.forEach((d, idx) => {
      d.position = idx + 1;
    });
    return list;
  }

  _updateGapsAndLeaderLap() {
    if (!this.standings.length) return;
    const leader = this.standings[0];
    this.leaderLap = leader.lap;

    const avgLapSec = 1 / this.baseLapSpeedProgressPerSec;
    const CP_PER_LAP = 100;

    // Hilfsfunktion: exakter Zeitabstand eines Fahrers zum Führenden (über Zielzeit oder Checkpoints)
    const getGapToLeader = (d) => {
      if (d.id === leader.id) return 0;
      if (d.finished && leader.finished && Number.isFinite(d.finishTimeSec) && Number.isFinite(leader.finishTimeSec)) {
        return Math.max(0, d.finishTimeSec - leader.finishTimeSec);
      }
      const distGapSec = Math.max(0, leader.totalDistance - d.totalDistance) * avgLapSec;
      if (d.totalDistance >= 0) {
        const cp = Math.floor(d.totalDistance * CP_PER_LAP);
        const cpTime = this.checkpointTimes.get(cp);
        if (Number.isFinite(cpTime)) {
          const fracDist = d.totalDistance - cp / CP_PER_LAP;
          const exactCpGap = Math.max(0, this.elapsedTimeSec - cpTime - fracDist * avgLapSec);
          if (leader.finished && Number.isFinite(leader.finishTimeSec)) {
            const estRemain = Math.max(0, this.totalLaps - d.totalDistance) * avgLapSec;
            const estFinishGap = Math.max(0, this.elapsedTimeSec + estRemain - leader.finishTimeSec);
            return Math.max(exactCpGap, estFinishGap);
          }
          return exactCpGap;
        }
      }
      return distGapSec;
    };

    for (let i = 0; i < this.standings.length; i++) {
      const d = this.standings[i];
      if (i === 0 || d.dnf) {
        d.gapToLeaderSec = 0;
        d.gapToAheadSec = 0;
        d.lapsDown = 0;
        continue;
      }

      const prev = this.standings[i - 1];
      const rawLeaderGap = getGapToLeader(d);
      const safeLeaderGap = prev.dnf ? rawLeaderGap : Math.max(prev.gapToLeaderSec, rawLeaderGap);
      d.gapToLeaderSec = Math.round(safeLeaderGap * 100) / 100;

      if (d.finished && prev.finished && Number.isFinite(d.finishTimeSec) && Number.isFinite(prev.finishTimeSec)) {
        d.gapToAheadSec = Math.round(Math.max(0, d.finishTimeSec - prev.finishTimeSec) * 100) / 100;
        d.lapsDown = 0;
      } else {
        d.lapsDown = Math.max(0, Math.floor(leader.totalDistance - d.totalDistance + 0.002));
        if (prev.dnf) {
          d.gapToAheadSec = 0;
        } else {
          d.gapToAheadSec = Math.round(Math.max(0, d.gapToLeaderSec - prev.gapToLeaderSec) * 100) / 100;
        }
      }
    }
  }

  _getSectorForProgress(progress) {
    if (!Array.isArray(this.map.sectors)) return 1;
    for (const s of this.map.sectors) {
      if (isProgressInRange(progress, s)) return s.id;
    }
    return 1;
  }

  _emitRadio(speaker, message, severity = 'info', type = 'general') {
    const entry = {
      id: this.radioSeq++,
      timeSec: Math.round(this.elapsedTimeSec * 10) / 10,
      lap: this.player?.lap ?? 1,
      speaker,
      message,
      severity,
      type,
    };
    this.radioLog.push(entry);
    if (this.radioLog.length > 40) {
      this.radioLog.shift();
    }
    if (typeof this.onRadioMessage === 'function') {
      this.onRadioMessage(entry);
    }
    return entry;
  }

  _serializeDriver(d) {
    return {
      id: d.id,
      code: d.code,
      name: d.name,
      team: d.team,
      number: d.number,
      color: d.color,
      bodyColor: d.bodyColor ?? d.color,
      accent: d.accent,
      wingColor: d.wingColor ?? d.accent,
      noseAccent: d.noseAccent ?? null,
      isPlayer: d.isPlayer,
      position: d.position,
      gridPosition: d.gridPosition,
      lap: d.lap,
      progress: d.progress,
      totalDistance: d.totalDistance,
      lateralOffset: d.lateralOffset,
      x: d.x,
      y: d.y,
      angle: d.angle,
      speedKmh: d.speedKmh,
      sector: d.sector,
      tyreCompound: d.tyreCompound,
      tyreLife: d.tyreLife,
      tyreWear: d.tyreWear,
      tyreTempC: Math.round(d.tyreTempC),
      tyreTempZone: d.tyreTempZone,
      lateralLoad: Math.round((d.lateralLoad ?? 0) * 100) / 100,
      strategyMode: d.strategyMode,
      pitRequested: d.pitRequested,
      nextCompound: d.nextCompound,
      inPitLane: d.inPitLane,
      inPitBox: d.inPitBox,
      pitProgress: d.pitProgress,
      pitStops: d.pitStops,
      lastPitDurationSec: d.lastPitDurationSec,
      drsActive: d.drsActive,
      inSlipstream: Boolean(d.inSlipstream),
      blueFlagActive: Boolean(d.blueFlagActive),
      inTunnel: d.inTunnel,
      gapToLeaderSec: d.gapToLeaderSec,
      gapToAheadSec: d.gapToAheadSec,
      lapsDown: d.lapsDown ?? 0,
      lastLapTimeSec: d.lastLapTimeSec,
      bestLapTimeSec: d.bestLapTimeSec,
      finished: d.finished,
      finishOrder: d.finishOrder,
      finishTimeSec: d.finishTimeSec,
      dnf: d.dnf,
      crashed: d.crashed,
      wreckAlpha: d.wreckAlpha ?? 1,
      wreckRemoved: Boolean(d.wreckRemoved),
      status: d.status,
    };
  }

  /**
   * Liefert einen sauberen Momentaufnahme-Snapshot für `renderer.js` und die UI.
   */
  getSnapshot() {
    const drivers = this.standings.map((d) => this._serializeDriver(d));
    const player = drivers.find((d) => d.isPlayer) ?? drivers[0];
    return {
      mapId: this.map.id,
      mapName: this.map.name,
      phase: this.phase,
      paused: this.paused,
      timeScale: this.timeScale,
      elapsedTimeSec: Math.round(this.elapsedTimeSec * 100) / 100,
      lightsCount: this.lightsCount,
      startReaction: this.startReaction,
      lap: Math.min(this.totalLaps, player?.lap ?? 1),
      leaderLap: Math.min(this.totalLaps, this.leaderLap),
      totalLaps: this.totalLaps,
      flagState: this.flagState,
      yellowSectorProgress: this.yellowSectorProgress,
      safetyCar: { ...this.safetyCar },
      weather: { ...this.weather },
      strategyMode: this.strategyMode,
      pitCall: { ...this.playerPitCall },
      fastestLap: this.fastestLap.driverId ? { ...this.fastestLap } : null,
      lastCrashInfo: this.lastCrashInfo ? { ...this.lastCrashInfo } : null,
      player,
      drivers,
      radioLog: this.radioLog.slice(-12),
    };
  }
}

/**
 * Praktische Factory-Funktion zum Erstellen einer RaceEngine-Instanz.
 */
export function createRaceEngine(map, options = {}) {
  return new RaceEngine(map, options);
}

export default createRaceEngine;
