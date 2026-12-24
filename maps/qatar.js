/**
 * Lusail International Circuit (Qatar) — Nachtrennen & Streckendaten (ES-Modul)
 *
 * Koordinatensystem:
 * - Logische Canvas-Welt: 1600 × 1000 px
 * - Orientierung: wie auf der offiziellen Lusail-Streckenkarte (im Uhrzeigersinn!
 *   Lange Start/Ziel-Gerade unten von Ost nach West -> Turn 1 scharf rechts ->
 *   fließende S-Kombination Turns 2–5 -> Turn 6 Haarnadel -> flüssiges Mittelfeld
 *   Turns 7–9 -> Turn 10 links -> schnelle Dreifach-Rechtskurve Turns 12–14 ->
 *   Turn 15/16 auf die 1,068-km-Hauptgerade mit DRS).
 */

import { buildTrackLookup } from './monaco.js';

const QATAR_TRACK_POINTS = [
  // Start/Ziel-Linie vorgezogen (direkt auf Höhe Boxengebäude / Podium, Richtung Turn 1)
  { x: 640, y: 760, name: 'Start/Ziel', speedFactor: 1.0 },
  { x: 480, y: 760, speedFactor: 0.96 },
  // Turn 1 (scharfes Anbremsen nach langer Gerade, Rechtskurve)
  { x: 368, y: 752, speedFactor: 0.56 },
  { x: 312, y: 706, corner: 'Turn 1', speedFactor: 0.42 },
  { x: 312, y: 634, speedFactor: 0.64 },
  // Turn 2 (flüssige Links-Passage)
  { x: 344, y: 558, corner: 'Turn 2', speedFactor: 0.72 },
  { x: 320, y: 482, speedFactor: 0.76 },
  // Turn 3 (weiter nach NW)
  { x: 282, y: 406, corner: 'Turn 3', speedFactor: 0.70 },
  { x: 274, y: 318, speedFactor: 0.66 },
  // Turn 4 (weiter Rechtsbogen am Nordwest-Ende)
  { x: 324, y: 242, corner: 'Turn 4', speedFactor: 0.64 },
  { x: 422, y: 204, speedFactor: 0.80 },
  // Turn 5 (schnelle Rechtskurve nach Osten)
  { x: 536, y: 204, corner: 'Turn 5', speedFactor: 0.76 },
  { x: 638, y: 238, speedFactor: 0.60 },
  // Turn 6 (engste Rechts-Haarnadel in Lusail)
  { x: 690, y: 314, corner: 'Turn 6', speedFactor: 0.36 },
  { x: 646, y: 392, speedFactor: 0.44 },
  { x: 554, y: 408, speedFactor: 0.58 },
  // Turn 7 (Links-Einstieg ins schnelle Infield)
  { x: 486, y: 438, corner: 'Turn 7', speedFactor: 0.54 },
  { x: 488, y: 506, speedFactor: 0.62 },
  // Turn 8 (flüssiger Rechtsbogen)
  { x: 562, y: 544, corner: 'Turn 8', speedFactor: 0.72 },
  { x: 668, y: 536, speedFactor: 0.82 },
  // Turn 9 (Wechsel Richtung Nordosten)
  { x: 760, y: 478, corner: 'Turn 9', speedFactor: 0.78 },
  { x: 822, y: 392, speedFactor: 0.68 },
  // Turn 10 (weite Linkskurve im Nordosten)
  { x: 882, y: 304, speedFactor: 0.56 },
  { x: 974, y: 274, corner: 'Turn 10', speedFactor: 0.42 },
  { x: 1054, y: 318, speedFactor: 0.58 },
  // Turn 11 (Kurze Gerade + Einstieg in den schnellen Schlusssektor)
  { x: 1068, y: 406, corner: 'Turn 11', speedFactor: 0.76 },
  { x: 1086, y: 476, speedFactor: 0.86 },
  // Turns 12–14 (ikonische schnelle Dreifach-Rechtskurve in Lusail!)
  { x: 1152, y: 494, corner: 'Turn 12', speedFactor: 0.78 },
  { x: 1236, y: 526, corner: 'Turn 13', speedFactor: 0.76 },
  { x: 1288, y: 602, corner: 'Turn 14', speedFactor: 0.74 },
  // Turn 15 (kurze Beschleunigung & leichtes Anbremsen)
  { x: 1266, y: 688, corner: 'Turn 15', speedFactor: 0.64 },
  // Turn 16 (finale weite Rechtskurve auf die lange Hauptgerade)
  { x: 1196, y: 746, corner: 'Turn 16', speedFactor: 0.62 },
  { x: 1094, y: 760, speedFactor: 0.94 },
  // Startaufstellung (P1–P20) entlang Boxengebäude / Haupttribüne vor Start/Ziel
  { x: 960, y: 760, speedFactor: 1.0 },
  { x: 800, y: 760, speedFactor: 1.0 },
];

// Exakte Bogenlängen-Progresswerte der Kurven ermitteln
const _lookup = buildTrackLookup(QATAR_TRACK_POINTS, true, 24, 0.5);
const _p = (x, y) => Math.round(_lookup.findNearestProgress(x, y).progress * 1000) / 1000;

const pT1 = _p(312, 706);
const pT2 = _p(344, 558);
const pT3 = _p(282, 406);
const pT4 = _p(324, 242);
const pT5 = _p(536, 204);
const pT6 = _p(690, 314);
const pT7 = _p(486, 438);
const pT8 = _p(562, 544);
const pT9 = _p(760, 478);
const pT10 = _p(974, 274);
const pT11 = _p(1068, 406);
const pT12 = _p(1152, 494);
const pT13 = _p(1236, 526);
const pT14 = _p(1288, 602);
const pT15 = _p(1266, 688);
const pT16 = _p(1196, 746);
const pPitEntry = _p(1108, 758);
const pPitExit = _p(408, 756);

export const qatarMap = {
  id: 'qatar',
  name: 'Lusail International Circuit',
  shortName: 'QAT',
  cityName: 'Lusail',
  grandPrixTitle: 'GRAND PRIX VON KATAR',
  country: 'Qatar',
  laps: 10,
  worldSize: { width: 1600, height: 1000 },
  trackLengthMeters: 5419,
  turnCountLabel: '1–16',

  // Nachtrennen unter Flutlicht
  isNightRace: true,

  // Flotte Wüstenstrecke mit breitem Asphalt & hohem Kurvenspeed (starke Reifenbelastung)
  baseLapDurationSec: 20.6,
  baseTopSpeedKmh: 322,
  maxTopSpeedKmh: 332,
  trackWidth: 48,
  kerbWidth: 4.5,
  pitLaneWidth: 18,
  pitSide: 'right', // Boxengasse auf der Innenseite (Norden) der unteren Start/Ziel-Gerade
  pitSpeedLimitFactor: 0.34,
  pitStopDurationMs: 2700,
  overtakeDifficulty: 0.46,
  overtakeDifficultyLabel: 'mittel (DRS Start/Ziel & Turn 1)',
  safetyCarChance: 0.34,

  // Wüstenklima: sehr geringe Regenwahrscheinlichkeit (~3%), meist komplett trocken!
  weatherProfile: {
    baseTempC: 27,
    rainChance: 0.03,
    rainBonus: 0,
    dryForecastText: 'Klare Nacht (Wüste)',
    rainDurationLapsRange: [1.6, 2.5],
    peakWetnessRange: [0.34, 0.50],
  },

  startRadioMsg: 'Lights out unter Flutlicht in Lusail! Sauber durch Turn 1 – Reifen & Pace entscheiden.',
  finishPlaceLabel: 'Lusail',
  rainApproachingMsg: 'Seltener Wüstenschauer im Anmarsch – Radar genau beobachten!',

  // Dunkles Wüsten-Nacht-Diorama ohne Hafenbecken / Meer
  seaMode: 'none',
  terrainStyle: 'desert',
  overviewBounds: {
    centerX: 785,
    centerY: 492,
    spanW: 1220,
    spanH: 760,
  },

  startLineIndex: 0,
  startGridSlots: 20,

  // 3 Sektoren (S1: nach T5, S2: nach T11, S3: Dreifach-Rechtskurve bis S/Z)
  sectors: [
    { id: 1, name: 'Sektor 1', start: 0.0, end: pT5 },
    { id: 2, name: 'Sektor 2', start: pT5, end: pT11 },
    { id: 3, name: 'Sektor 3', start: pT11, end: 1.0 },
  ],

  tunnelRange: null,

  // Offizielle DRS-Zone entlang der 1,068-km-Hauptgeraden (über S/Z hinweg)
  drsZones: [
    {
      id: 'drs-1',
      name: 'DRS Zone (Start/Ziel)',
      detection: pT15,
      start: _p(1080, 760),
      end: _p(440, 760),
    },
  ],

  // Ein- & Ausfahrt der Boxengasse (nördlich / Innenseite von Start/Ziel)
  pitEntryProgress: pPitEntry,
  pitExitProgress: pPitExit,
  pitBoxRange: {
    start: 0.24,
    end: 0.72,
  },
  pitStopProgress: 0.48,

  trackPoints: QATAR_TRACK_POINTS,

  pitLanePoints: [
    { x: 1108, y: 758, speedFactor: 0.40 }, // Einfahrt nach Turn 16
    { x: 1036, y: 710, speedFactor: 0.34 },
    { x: 960, y: 696, speedFactor: 0.34 },  // Tempolimit-Linie ("80")
    { x: 860, y: 696, speedFactor: 0.34 },  // Boxenbuchten Anfang
    { x: 740, y: 696, speedFactor: 0.34 },  // Boxenstopp-Mitte
    { x: 620, y: 696, speedFactor: 0.34 },  // Boxenbuchten Ende
    { x: 520, y: 700, speedFactor: 0.36 },
    { x: 408, y: 756, speedFactor: 0.46 },  // Ausfahrt vor Turn 1
  ],

  // Kurven- & Abschnittslabel (Kurven 1–16)
  cornerMarkers: [
    { name: 'Start/Ziel', progress: 0.0, offset: -36 },
    { name: 'Turn 1', num: '1', progress: pT1, offset: -34 },
    { name: 'Turn 2', num: '2', progress: pT2, offset: 34 },
    { name: 'Turn 3', num: '3', progress: pT3, offset: -34 },
    { name: 'Turn 4', num: '4', progress: pT4, offset: -34 },
    { name: 'Turn 5', num: '5', progress: pT5, offset: -34 },
    { name: 'Turn 6', num: '6', progress: pT6, offset: -34 },
    { name: 'Turn 7', num: '7', progress: pT7, offset: -34 },
    { name: 'Turn 8', num: '8', progress: pT8, offset: -34 },
    { name: 'Turn 9', num: '9', progress: pT9, offset: 34 },
    { name: 'Turn 10', num: '10', progress: pT10, offset: -34 },
    { name: 'Turn 11', num: '11', progress: pT11, offset: -34 },
    { name: 'Turn 12', num: '12', progress: pT12, offset: -32 },
    { name: 'Turn 13', num: '13', progress: pT13, offset: -34 },
    { name: 'Turn 14', num: '14', progress: pT14, offset: -34 },
    { name: 'Turn 15', num: '15', progress: pT15, offset: -34 },
    { name: 'Turn 16', num: '16', progress: pT16, offset: -34 },
  ],

  // Dunkle, violett-getönte Auslaufzonen (angelehnt an die Lusail-Nachtoptik)
  gravelTraps: [
    { x: 266, y: 706, rx: 56, ry: 44, rot: 0.65 },
    { x: 230, y: 310, rx: 40, ry: 66, rot: 0.12 },
    { x: 742, y: 304, rx: 48, ry: 46, rot: 0.45 },
    { x: 988, y: 218, rx: 64, ry: 34, rot: 0.18 },
    { x: 1344, y: 604, rx: 42, ry: 72, rot: -0.18 },
    { x: 1262, y: 774, rx: 52, ry: 34, rot: -0.58 },
  ],

  // Dezente abgedunkelte Infield-Inseln (angelehnt an die lila/dunklen Zonen in Lusail)
  parks: [
    { x: 420, y: 320, rx: 56, ry: 36, rot: -0.25 },
    { x: 890, y: 550, rx: 62, ry: 30, rot: -0.45 },
    { x: 742, y: 616, rx: 86, ry: 22, rot: 0.0, shape: 'rect' },
    { x: 1188, y: 626, rx: 36, ry: 46, rot: 0.2 },
    { x: 540, y: 826, rx: 72, ry: 26, rot: 0.0, shape: 'rect' },
    { x: 1036, y: 826, rx: 68, ry: 26, rot: 0.0, shape: 'rect' },
  ],

  cityWalls: [],
  harborPolygon: [],
  seaWalls: [],
  swimmingPool: null,
  yachts: [],

  // Nachtrennen-Farbschema: dunkle Wüstennacht + hell ausgeleuchteter Asphalt + Katar-Maroon Curbs
  palette: {
    land: '#161a24',
    landGradStart: '#1f2534',
    landAccent: '#0f131b',
    cliff: '#10141d',
    grass: '#1d2b26',
    grassLight: '#283d33',
    harborDeep: '#0d5b76',
    harborShallow: '#1c8ca6',
    harborFoam: '#a9e6ef',
    quayStone: '#323846',
    asphalt: '#343a47',
    asphaltEdge: '#525c6e',
    pitAsphalt: '#252a35',
    kerbA: '#9e1940', // Katar-Weinrot (Maroon)
    kerbB: '#eef2f6',
    barrier: '#9ea8b8',
    gravel: '#2d253a',     // Subtil violett getönte Auslaufzone wie auf der Lusail-Karte
    gravelEdge: '#47395c',
    tunnelRoof: '#4c525a',
    tunnelShadow: '#181c22',
  },

  // Abgedunkelte Nacht-Architektur (Boxenanlage, Haupttribüne, Paddock Club & Media Center)
  buildings: [
    // --- Boxenanlage / Paddock entlang der Hauptgerade ---
    { x: 752, y: 660, width: 248, height: 22, angle: 0, type: 'pit_building', label: 'PIT / PADDOCK', roofColor: '#475569', wallColor: '#1e293b', floors: 2 },
    { x: 752, y: 622, width: 130, height: 24, angle: 0, type: 'hotel', label: 'VIP PADDOCK', roofColor: '#334155', wallColor: '#1e293b', floors: 4 },

    // --- Haupttribüne südlich gegenüber Start/Ziel ---
    { x: 786, y: 830, width: 256, height: 28, angle: 0, type: 'grandstand', label: 'Main Grandstand', roofColor: '#7f1636', wallColor: '#1e293b', floors: 3 },
    { x: 534, y: 826, width: 112, height: 24, angle: 0, type: 'grandstand', label: 'West Grandstand', roofColor: '#334155', wallColor: '#1e293b', floors: 2 },
    { x: 1040, y: 826, width: 104, height: 24, angle: 0, type: 'grandstand', label: 'East Grandstand', roofColor: '#334155', wallColor: '#1e293b', floors: 2 },

    // --- Nord- & Kurventribünen ---
    { x: 244, y: 642, width: 26, height: 84, angle: 0.25, type: 'grandstand', label: 'T1 Hill', roofColor: '#7f1636', wallColor: '#1e293b', floors: 2 },
    { x: 472, y: 138, width: 124, height: 24, angle: 0.04, type: 'grandstand', label: 'North T4/5', roofColor: '#7f1636', wallColor: '#1e293b', floors: 2 },
    { x: 1138, y: 248, width: 92, height: 24, angle: 0.56, type: 'grandstand', label: 'T10 Stand', roofColor: '#334155', wallColor: '#1e293b', floors: 2 },

    // --- Race Control Tower & Medienzentrum ---
    { x: 576, y: 626, width: 42, height: 42, angle: 0.0, type: 'hotel', label: 'Race Control', roofColor: '#7f1636', wallColor: '#1e293b', floors: 6 },
    { x: 926, y: 624, width: 64, height: 34, angle: 0.0, type: 'building', roofColor: '#2d3544', wallColor: '#1e293b', floors: 3 },
  ],

  // Subtile Lusail-Flutlichtmasten rund um den gesamten Kurs ("nur so angedeutet")
  floodlights: [
    { x: 420, y: 798 },
    { x: 540, y: 798 },
    { x: 660, y: 798 },
    { x: 780, y: 798 },
    { x: 900, y: 798 },
    { x: 1020, y: 798 },
    { x: 1136, y: 792 },
    { x: 266, y: 716 },
    { x: 274, y: 602 },
    { x: 292, y: 492 },
    { x: 238, y: 396 },
    { x: 240, y: 298 },
    { x: 356, y: 194 },
    { x: 472, y: 168 },
    { x: 598, y: 186 },
    { x: 726, y: 312 },
    { x: 618, y: 444 },
    { x: 448, y: 468 },
    { x: 562, y: 582 },
    { x: 742, y: 544 },
    { x: 862, y: 396 },
    { x: 988, y: 232 },
    { x: 1108, y: 378 },
    { x: 1188, y: 454 },
    { x: 1326, y: 592 },
    { x: 1296, y: 716 },
  ],

  // Spärliche Dattelpalmen im schwachen Flutlicht (abgedunkelte Grünwerte)
  trees: [
    { x: 472, y: 816, radius: 10, type: 'palm', color: '#2a4a37' },
    { x: 624, y: 824, radius: 10, type: 'palm', color: '#284534' },
    { x: 938, y: 824, radius: 10, type: 'palm', color: '#2c4d3a' },
    { x: 1114, y: 820, radius: 10, type: 'palm', color: '#294836' },
    { x: 416, y: 314, radius: 10, type: 'palm', color: '#2d4e3a' },
    { x: 444, y: 332, radius: 9, type: 'palm', color: '#254231' },
    { x: 882, y: 544, radius: 10, type: 'palm', color: '#2a4a37' },
    { x: 912, y: 560, radius: 9, type: 'palm', color: '#274432' },
    { x: 1188, y: 616, radius: 10, type: 'palm', color: '#2d4e3b' },
  ],
};

export default qatarMap;
