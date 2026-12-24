/**
 * Baku City Circuit — Streckendaten & Spline-Template (ES-Modul)
 *
 * Koordinatensystem:
 * - Logische Canvas-Welt: 1600 × 1000 px
 * - Orientierung & Proportionen am echten Baku City Circuit orientiert
 *   (Gegen den Uhrzeigersinn! Start/Ziel entlang der Neftchilar Ave nach NO ->
 *    Turn 1 (Azadliq-Ecke) nach NW -> Turn 2 nach SW auf DRS-Zone 1 ->
 *    Turn 3 nach SO -> Turn 4 nach SW -> Turns 5/6 Schikane -> Turn 7 rechts
 *    hinauf in die Altstadt (Icherisheher) -> enge Burgsektion Turns 8–12 ->
 *    schnelle Abfahrt Turns 13–15 -> Turn 16 scharf links ans Kaspische Meer ->
 *    Vollgas-Küstensektion Turns 17–20 -> Start/Ziel mit DRS-Zone 2).
 */

import { buildTrackLookup } from './monaco.js';

const BAKU_TRACK_POINTS = [
  // Start/Ziel-Gerade (Neftchilar Avenue, schräg nach ONO am Kaspischen Meer)
  { x: 1030, y: 344, name: 'Start/Ziel', speedFactor: 1.0 },
  { x: 1110, y: 308, speedFactor: 0.96 },
  // Turn 1 (90°-Linkskurve am Ostende)
  { x: 1168, y: 274, speedFactor: 0.56 },
  { x: 1182, y: 242, corner: 'Turn 1', speedFactor: 0.36 },
  { x: 1160, y: 202, speedFactor: 0.60 },
  // Kurze Gerade nach NNW zu Turn 2 (Boxenausfahrt fädelt hier links ein)
  { x: 1134, y: 158, speedFactor: 0.74 },
  // Turn 2 (90°-Linkskurve am Nordpunkt)
  { x: 1112, y: 118, corner: 'Turn 2', speedFactor: 0.34 },
  { x: 1066, y: 122, speedFactor: 0.60 },
  // DRS-Zone 1 (lange Gegengerade nach WSW)
  { x: 966, y: 164, speedFactor: 0.92 },
  { x: 866, y: 206, speedFactor: 0.98 },
  { x: 774, y: 246, speedFactor: 1.0 },
  // Turn 3 (scharfe 90°-Linkskurve am Ende von DRS 1)
  { x: 730, y: 268, corner: 'Turn 3', speedFactor: 0.38 },
  { x: 740, y: 306, speedFactor: 0.58 },
  { x: 762, y: 348, speedFactor: 0.68 },
  // Turn 4 (90°-Rechtskurve)
  { x: 768, y: 382, corner: 'Turn 4', speedFactor: 0.44 },
  { x: 730, y: 404, speedFactor: 0.68 },
  { x: 668, y: 430, speedFactor: 0.74 },
  // Turns 5 & 6 (Links-Rechts-Schikane vor der Altstadt)
  { x: 626, y: 448, corner: 'Turn 5', speedFactor: 0.56 },
  { x: 604, y: 472, corner: 'Turn 6', speedFactor: 0.54 },
  { x: 556, y: 504, speedFactor: 0.66 },
  // Turn 7 (90°-Rechtskurve hinauf zur Burgsektion)
  { x: 508, y: 534, corner: 'Turn 7', speedFactor: 0.42 },
  { x: 486, y: 510, speedFactor: 0.46 },
  // Turns 8–12 (ikonische enge Burgsektion an der Mauer von Icherisheher, flüssig ohne unnötiges Hin-und-Her)
  { x: 468, y: 486, corner: 'Turn 8', speedFactor: 0.36 },
  { x: 446, y: 472, corner: 'Turn 9', speedFactor: 0.42 },
  { x: 424, y: 458, corner: 'Turn 10', speedFactor: 0.44 },
  { x: 400, y: 446, corner: 'Turn 12', speedFactor: 0.36 },
  { x: 368, y: 456, speedFactor: 0.58 },
  // Schnelle Bergab-Kurven 13 & 14 entlang der westlichen Stadtboulevards
  { x: 304, y: 488, speedFactor: 0.84 },
  { x: 250, y: 526, corner: 'Turn 13', speedFactor: 0.86 },
  { x: 226, y: 584, speedFactor: 0.94 },
  { x: 220, y: 644, corner: 'Turn 14', speedFactor: 0.96 },
  { x: 224, y: 702, speedFactor: 0.88 },
  // Turn 15 & Turn 16 (scharfes Anbremsen vor der Küsten-Vollgaspassage)
  { x: 238, y: 748, corner: 'Turn 15', speedFactor: 0.54 },
  { x: 292, y: 786, speedFactor: 0.56 },
  { x: 358, y: 804, corner: 'Turn 16', speedFactor: 0.34 },
  { x: 402, y: 778, speedFactor: 0.64 },
  // Turns 17–20 (Vollgas-Sektion am Kaspischen Meer entlang auf die Start/Ziel-Gerade)
  { x: 440, y: 734, corner: 'Turn 17', speedFactor: 0.88 },
  { x: 488, y: 682, speedFactor: 0.95 },
  { x: 514, y: 644, corner: 'Turn 18', speedFactor: 0.96 },
  { x: 544, y: 598, corner: 'Turn 19', speedFactor: 0.96 },
  { x: 594, y: 554, speedFactor: 0.98 },
  { x: 676, y: 500, corner: 'Turn 20', speedFactor: 0.98 },
  { x: 782, y: 452, speedFactor: 1.0 },
  { x: 904, y: 398, speedFactor: 1.0 },
];

// Exakte Bogenlängen-Progresswerte der Kurven ermitteln, damit Sektoren, DRS & Labels sitzen
const _lookup = buildTrackLookup(BAKU_TRACK_POINTS, true, 24, 0.5);
const _p = (x, y) => Math.round(_lookup.findNearestProgress(x, y).progress * 1000) / 1000;

const pT1 = _p(1182, 242);
const pT2 = _p(1112, 118);
const pT3 = _p(730, 268);
const pT4 = _p(768, 382);
const pT5 = _p(626, 448);
const pT6 = _p(604, 472);
const pT7 = _p(508, 534);
const pT8 = _p(468, 486);
const pT10 = _p(424, 458);
const pT12 = _p(400, 446);
const pT13 = _p(250, 526);
const pT14 = _p(220, 644);
const pT15 = _p(238, 748);
const pT16 = _p(358, 804);
const pT17 = _p(440, 734);
const pT18 = _p(514, 644);
const pT19 = _p(544, 598);
const pT20 = _p(676, 500);
const pPitEntry = _p(916, 392);
const pPitExit = _p(1134, 158);

export const bakuMap = {
  id: 'baku',
  name: 'Baku City Circuit',
  shortName: 'BAK',
  cityName: 'Baku',
  grandPrixTitle: 'GRAND PRIX VON ASERBAIDSCHAN',
  country: 'Azerbaijan',
  laps: 9,
  worldSize: { width: 1600, height: 1000 },
  trackLengthMeters: 6003,
  turnCountLabel: '1–20',

  // Baku-spezifische Geschwindigkeits- & Überhol-Charakteristik (Highspeed-Geraden + enge Burg)
  baseLapDurationSec: 21.8,
  baseTopSpeedKmh: 334,
  maxTopSpeedKmh: 342,
  trackWidth: 46,
  kerbWidth: 4.5,
  pitLaneWidth: 18,
  pitSide: 'left', // Boxengasse liegt nördlich (links in Fahrtrichtung) neben Start/Ziel
  pitSpeedLimitFactor: 0.34,
  pitStopDurationMs: 2800,
  overtakeDifficulty: 0.42,
  overtakeDifficultyLabel: 'hoch (Windschatten & 2× DRS)',
  safetyCarChance: 0.62,
  weatherProfile: {
    baseTempC: 29,
    rainChance: 0.14,
  },

  startRadioMsg: 'Lights out in Baku! Windschatten nutzen und sauber durch Turn 1!',
  finishPlaceLabel: 'Baku',
  rainApproachingMsg: 'Dunkle Wolken über dem Kaspischen Meer – Regen steht unmittelbar bevor!',

  // Offene Kaspische Küste im Südosten (ohne Monaco-Südmole) & kompaktes Framing
  seaMode: 'open_coast',
  terrainStyle: 'urban',
  overviewBounds: {
    centerX: 705,
    centerY: 472,
    spanW: 1320,
    spanH: 850,
  },

  startLineIndex: 0,
  startGridSlots: 20,

  // Offizielle 3 Sektoren (S1: nach T2, S2: vor T17, S3: Vollgas-Küste bis S/Z)
  sectors: [
    { id: 1, name: 'Sektor 1', start: 0.0, end: pT2 },
    { id: 2, name: 'Sektor 2', start: pT2, end: pT17 },
    { id: 3, name: 'Sektor 3', start: pT17, end: 1.0 },
  ],

  // Baku hat keinen Tunnel
  tunnelRange: null,

  // 2 offizielle DRS-Zonen (Gegengerade T2->T3 und 2,2-km-Hauptgerade T20->T1)
  drsZones: [
    {
      id: 'drs-1',
      name: 'DRS Zone 1 (T2–T3)',
      detection: _p(1134, 158),
      start: _p(1030, 138),
      end: _p(774, 246),
    },
    {
      id: 'drs-2',
      name: 'DRS Zone 2 (Start/Ziel)',
      detection: pT20,
      start: _p(750, 466),
      end: _p(1135, 294),
    },
  ],

  // Ein- & Ausfahrt der Boxengasse (nördlich / links neben Start/Ziel)
  pitEntryProgress: pPitEntry,
  pitExitProgress: pPitExit,
  pitBoxRange: {
    start: 0.28,
    end: 0.66,
  },
  pitStopProgress: 0.47,

  trackPoints: BAKU_TRACK_POINTS,

  // Boxengasse auf der Innenseite (Norden) von Start/Ziel, fädelt nach Turn 1 wieder ein
  pitLanePoints: [
    { x: 916, y: 392, speedFactor: 0.40 },  // Abzweig vor Start/Ziel
    { x: 954, y: 344, speedFactor: 0.34 },
    { x: 996, y: 320, speedFactor: 0.34 },  // Tempolimit-Linie ("80")
    { x: 1038, y: 298, speedFactor: 0.34 }, // Beginn Boxenbuchten
    { x: 1084, y: 276, speedFactor: 0.34 }, // Boxenstopp-Mitte (Teamgaragen)
    { x: 1126, y: 252, speedFactor: 0.34 }, // Ende Boxenbuchten
    { x: 1142, y: 222, speedFactor: 0.36 }, // Innen an Turn 1 vorbei
    { x: 1134, y: 158, speedFactor: 0.48 }, // Ausfahrt zwischen Turn 1 & Turn 2
  ],

  // Markante Kurven- & Abschnittslabel (Kurven 1–20)
  cornerMarkers: [
    { name: 'Start/Ziel', progress: 0.0, offset: 34 },
    { name: 'Turn 1', num: '1', progress: pT1, offset: 36 },
    { name: 'Turn 2', num: '2', progress: pT2, offset: -32 },
    { name: 'Turn 3', num: '3', progress: pT3, offset: -34 },
    { name: 'Turn 4', num: '4', progress: pT4, offset: -34 },
    { name: 'T5/6', num: '5/6', progress: (pT5 + pT6) * 0.5, offset: -32 },
    { name: 'Turn 7', num: '7', progress: pT7, offset: -34 },
    { name: 'Burg', num: '8–11', progress: pT10, offset: -36 },
    { name: 'Turn 12', num: '12', progress: pT12, offset: 34 },
    { name: 'Turn 13', num: '13', progress: pT13, offset: -36 },
    { name: 'Turn 14', num: '14', progress: pT14, offset: -36 },
    { name: 'Turn 15', num: '15', progress: pT15, offset: -34 },
    { name: 'Turn 16', num: '16', progress: pT16, offset: -34 },
    { name: 'Turn 17', num: '17', progress: pT17, offset: 34 },
    { name: 'Turn 18', num: '18', progress: pT18, offset: 34 },
    { name: 'Turn 19', num: '19', progress: pT19, offset: 34 },
    { name: 'Turn 20', num: '20', progress: pT20, offset: 32 },
  ],

  // Parks & Grünanlagen (Baku Boulevard, Azadliq Square, Philharmonie-Garten, Sahil Park)
  parks: [
    { x: 966, y: 244, rx: 46, ry: 22, rot: -0.41, shape: 'rect' }, // Azadliq-Garten
    { x: 874, y: 288, rx: 48, ry: 24, rot: -0.41, shape: 'rect' }, // Sahil Park
    { x: 344, y: 660, rx: 46, ry: 68, rot: 0.25 },                 // Philharmonie-Park in der Altstadt-Senke
    { x: 824, y: 472, rx: 64, ry: 12, rot: -0.41, shape: 'rect' }, // Küsten-Boulevard Ost
    { x: 604, y: 586, rx: 56, ry: 12, rot: -0.62, shape: 'rect' }, // Küsten-Boulevard Mitte
    { x: 466, y: 742, rx: 54, ry: 12, rot: -0.82, shape: 'rect' }, // Küsten-Boulevard West
    { x: 146, y: 632, rx: 32, ry: 82, rot: 0.08 },                 // Highland-Park-Hang im Westen
  ],

  // Icherisheher-Altstadtmauer rund um die Burgsektion (Turns 7–12)
  cityWalls: [
    {
      points: [
        { x: 492, y: 566 },
        { x: 446, y: 534 },
        { x: 404, y: 496 },
        { x: 356, y: 504 },
        { x: 306, y: 538 },
      ],
      width: 6,
      color: '#b89f7d',
    },
  ],

  // Warmes kaspisches Sandstein-/Kalkstein-Diorama-Farbschema
  palette: {
    land: '#ddd4c4',
    landAccent: '#cdc1ac',
    cliff: '#b7aa94',
    grass: '#568548',
    grassLight: '#6fa05b',
    harborDeep: '#0d5b76',
    harborShallow: '#1c8ca6',
    harborFoam: '#a9e6ef',
    quayStone: '#e7dfd0',
    asphalt: '#343840',
    asphaltEdge: '#525864',
    pitAsphalt: '#2a2e35',
    kerbA: '#d62828',
    kerbB: '#f4f1ea',
    barrier: '#cdd4dc',
    tunnelRoof: '#4c525a',
    tunnelShadow: '#181c22',
  },

  // Kaspisches Meer (offene Küste im Südosten entlang des Baku Boulevards)
  harborPolygon: [
    { x: 356, y: 1000 },
    { x: 374, y: 882 },
    { x: 430, y: 826 },
    { x: 498, y: 752 },
    { x: 560, y: 682 },
    { x: 604, y: 626 },
    { x: 706, y: 554 },
    { x: 810, y: 498 },
    { x: 936, y: 442 },
    { x: 1070, y: 378 },
    { x: 1172, y: 326 },
    { x: 1246, y: 292 },
    { x: 1368, y: 266 },
    { x: 1492, y: 244 },
    { x: 1600, y: 230 },
    { x: 1600, y: 1000 },
  ],

  // Piers im Kaspischen Meer (wie auf dem Satellitenbild & Streckenplan!)
  seaWalls: [
    // Großer ikonischer Boulevard-Pier (Deniz Mall / Caspian Pier)
    {
      points: [
        { x: 974, y: 422 },
        { x: 1066, y: 604 },
      ],
      width: 15,
    },
    // Kreisförmiges Pier-Plateau am Ende des Hauptpiers
    {
      points: [
        { x: 1054, y: 596 },
        { x: 1086, y: 626 },
        { x: 1058, y: 642 },
        { x: 1042, y: 614 },
      ],
      width: 18,
    },
    // Mittlerer kurzer Boulevard-Steg
    {
      points: [
        { x: 786, y: 504 },
        { x: 822, y: 572 },
      ],
      width: 12,
    },
    // Südwest-Marina / Yachthafen-Mole bei Turn 16
    {
      points: [
        { x: 372, y: 882 },
        { x: 506, y: 896 },
        { x: 534, y: 868 },
      ],
      width: 15,
    },
  ],

  swimmingPool: null,

  // Schiffe & Yachten im Kaspischen Meer (sauber fern von Küste & Piers!)
  yachts: [
    { x: 432, y: 856, angle: 0.12, length: 58, width: 15, color: '#ffffff', accent: '#0284c7', type: 'superyacht' },
    { x: 490, y: 846, angle: -0.25, length: 64, width: 16, color: '#f8fafc', accent: '#1e3a8a', type: 'superyacht' },
    { x: 678, y: 648, angle: -0.45, length: 76, width: 19, color: '#ffffff', accent: '#0f766e', type: 'megayacht' },
    { x: 892, y: 622, angle: 0.36, length: 82, width: 20, color: '#f8f9fa', accent: '#1e293b', type: 'megayacht' },
    { x: 1222, y: 526, angle: -0.58, length: 92, width: 22, color: '#ffffff', accent: '#0369a1', type: 'megayacht' },
    { x: 1368, y: 742, angle: 2.48, length: 86, width: 21, color: '#f8fafc', accent: '#b45309', type: 'megayacht' },
  ],

  // Gebäude: Boxenanlage, Regierungsgebäude (Azadliq Square), Altstadt, Flame Towers & Tribünen
  buildings: [
    // --- Boxenanlage (zwischen Boxengasse & Azadliq Square) ---
    { x: 1054, y: 266, width: 92, height: 14, angle: -0.43, type: 'pit_building', label: 'PIT / PADDOCK', roofColor: '#f1f5f9', wallColor: '#cbd5e1', floors: 2 },

    // --- Tribünen an Start/Ziel, Turn 1 & Turn 16 ---
    { x: 966, y: 314, width: 64, height: 18, angle: -0.42, type: 'grandstand', label: 'Absheron', roofColor: '#dc2626', wallColor: '#f1f5f9', floors: 2 },
    { x: 1224, y: 216, width: 24, height: 74, angle: -0.28, type: 'grandstand', label: 'Azadliq T1', roofColor: '#0284c7', wallColor: '#e2e8f0', floors: 2 },
    { x: 1094, y: 74, width: 72, height: 22, angle: -0.34, type: 'grandstand', label: 'Mugham T2', roofColor: '#e10600', wallColor: '#f8fafc', floors: 2 },
    { x: 306, y: 836, width: 68, height: 22, angle: 0.42, type: 'grandstand', label: 'Azneft T16', roofColor: '#dc2626', wallColor: '#e5dfd2', floors: 2 },

    // --- Ikonische Wahrzeichen: Regierungsgebäude (Azadliq Square) & Jungfrauenturm & Flame Towers ---
    { x: 1026, y: 214, width: 82, height: 34, angle: -0.41, type: 'gov_house', label: 'Government House', roofColor: '#c9b393', wallColor: '#f3ead8', floors: 5 },
    { x: 128, y: 806, width: 42, height: 42, angle: 0.25, type: 'flame_tower', label: 'Flame Towers', roofColor: '#38bdf8', wallColor: '#1e293b', floors: 7 },

    // --- Stadtblöcke zwischen den zwei langen Geraden (T2-3 und Start/Ziel) ---
    { x: 896, y: 232, width: 52, height: 32, angle: -0.41, type: 'building', roofColor: '#c89b72', wallColor: '#f2e8d7', floors: 4 },
    { x: 816, y: 312, width: 54, height: 34, angle: -0.41, type: 'building', roofColor: '#b97a57', wallColor: '#efe4cf', floors: 4 },
    { x: 700, y: 364, width: 42, height: 28, angle: -0.41, type: 'building', roofColor: '#cf9265', wallColor: '#f4ebdc', floors: 4 },

    // --- Altstadt Icherisheher (innerhalb der westlichen Schleife T7-T17) ---
    { x: 404, y: 546, width: 44, height: 38, angle: 0.22, type: 'old_city', roofColor: '#c99f74', wallColor: '#eadbc2', floors: 3 },
    { x: 350, y: 562, width: 48, height: 34, angle: -0.34, type: 'old_city', roofColor: '#b98d62', wallColor: '#e5d4b7', floors: 3 },
    { x: 304, y: 598, width: 46, height: 42, angle: 0.14, type: 'old_city', roofColor: '#cfa67c', wallColor: '#efe2cb', floors: 3 },
    { x: 446, y: 604, width: 42, height: 36, angle: -0.28, type: 'old_city', roofColor: '#c19468', wallColor: '#e8d9bf', floors: 3 },
    { x: 392, y: 626, width: 38, height: 44, angle: 0.36, type: 'old_city', roofColor: '#b6855c', wallColor: '#e2d0b2', floors: 3 },
    { x: 296, y: 682, width: 44, height: 38, angle: -0.18, type: 'old_city', roofColor: '#caa075', wallColor: '#ecdec6', floors: 3 },
    { x: 366, y: 716, width: 40, height: 32, angle: 0.44, type: 'old_city', roofColor: '#be9166', wallColor: '#e6d6bc', floors: 3 },

    // --- Nördliche & westliche Baku-Boulevard-Quartiere (außerhalb der Strecke) ---
    { x: 960, y: 94, width: 78, height: 34, angle: -0.40, type: 'building', roofColor: '#c87e5a', wallColor: '#f3ead9', floors: 4 },
    { x: 830, y: 148, width: 82, height: 36, angle: -0.40, type: 'building', roofColor: '#b9714f', wallColor: '#eee2cd', floors: 4 },
    { x: 674, y: 212, width: 74, height: 38, angle: -0.40, type: 'building', roofColor: '#cf8f64', wallColor: '#f4ebdc', floors: 4 },
    { x: 560, y: 318, width: 72, height: 42, angle: -0.42, type: 'building', roofColor: '#c17754', wallColor: '#efe4cf', floors: 4 },
    { x: 434, y: 374, width: 70, height: 42, angle: -0.40, type: 'building', roofColor: '#d09467', wallColor: '#f3ead9', floors: 4 },
    { x: 286, y: 414, width: 66, height: 44, angle: -0.42, type: 'building', roofColor: '#ba6f4d', wallColor: '#ebe0cc', floors: 4 },
    { x: 146, y: 492, width: 58, height: 74, angle: 0.24, type: 'building', roofColor: '#c77f59', wallColor: '#f1e7d5', floors: 4 },
    { x: 124, y: 634, width: 52, height: 84, angle: 0.06, type: 'building', roofColor: '#cf9164', wallColor: '#f2e9d8', floors: 4 },
    { x: 1240, y: 126, width: 70, height: 48, angle: -0.26, type: 'hotel', label: 'Port Baku', roofColor: '#64748b', wallColor: '#e2e8f0', floors: 6 },
    { x: 1358, y: 174, width: 74, height: 44, angle: -0.24, type: 'hotel', label: 'Crescent Bay', roofColor: '#475569', wallColor: '#e2e8f0', floors: 6 },
  ],

  // Bäume (Boulevard-Pinien, Zypressen & Palmen entlang des Kaspischen Meeres)
  trees: [
    // Baku Boulevard Küstenpromenade
    { x: 1126, y: 332, radius: 10, type: 'palm', color: '#5c9448' },
    { x: 1012, y: 388, radius: 10, type: 'palm', color: '#5a9146' },
    { x: 882, y: 444, radius: 11, type: 'palm', color: '#60984c' },
    { x: 774, y: 492, radius: 10, type: 'cypress', color: '#335d32' },
    { x: 676, y: 540, radius: 11, type: 'palm', color: '#5c9448' },
    { x: 592, y: 614, radius: 10, type: 'palm', color: '#629a4e' },
    { x: 546, y: 682, radius: 10, type: 'cypress', color: '#325a31' },
    { x: 478, y: 740, radius: 11, type: 'palm', color: '#5a9146' },
    { x: 416, y: 814, radius: 10, type: 'palm', color: '#5c9448' },
    // Azadliq & Sahil Parks
    { x: 954, y: 248, radius: 11, type: 'pine', color: '#45763e' },
    { x: 984, y: 236, radius: 10, type: 'cypress', color: '#325b32' },
    { x: 866, y: 292, radius: 11, type: 'pine', color: '#497e42' },
    { x: 894, y: 278, radius: 10, type: 'palm', color: '#5c9448' },
    // Altstadt & Philharmonie-Garten
    { x: 344, y: 644, radius: 12, type: 'pine', color: '#42723b' },
    { x: 332, y: 682, radius: 11, type: 'cypress', color: '#315830' },
    { x: 368, y: 668, radius: 10, type: 'palm', color: '#5e964b' },
    { x: 462, y: 554, radius: 10, type: 'cypress', color: '#335d32' },
    // Westen (Highland Park)
    { x: 162, y: 572, radius: 12, type: 'pine', color: '#3f6f3b' },
    { x: 166, y: 696, radius: 12, type: 'pine', color: '#46783f' },
    { x: 178, y: 758, radius: 11, type: 'cypress', color: '#325931' },
  ],
};

export default bakuMap;
