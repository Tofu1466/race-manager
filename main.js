/**
 * Monaco Pit Wall — Hauptmodul (Vanilla ES-Modul)
 * Verbindet `maps/monaco.js`, `engine.js` und `renderer.js` mit der
 * F1-TV-Broadcast-UI, dem Startampel-Minigame und dem Boxenstopp-Minigame.
 */

import { monacoMap } from './maps/monaco.js';
import { bakuMap } from './maps/baku.js';
import { qatarMap } from './maps/qatar.js';
import {
  createRaceEngine,
  TYRE_COMPOUNDS,
  RACE_PHASES,
  TRACK_FLAGS,
} from './engine.js';
import { createRaceRenderer } from './renderer.js';

const TRACK_MAPS = {
  monaco: monacoMap,
  baku: bakuMap,
  qatar: qatarMap,
};

const TRACK_EMBLEMS = {
  monaco: `
    <path d="M18 52 L28 32 L42 12 Q46 9 50 14 L72 34 Q78 39 81 30 L82 18 L96 17 Q99 22 93 34 Q92 42 98 37 Q101 25 106 27 Q110 34 104 40 Q88 53 72 47 L56 32 L46 24 L36 42 L31 58 Q26 67 19 64 Q14 59 18 52 Z" fill="none" stroke="#e10600" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M104 40 Q88 53 72 47" fill="none" stroke="#38bdf8" stroke-width="4.6" stroke-linecap="round"/>
    <circle cx="29" cy="30" r="3.4" fill="#fde047"/>
  `,
  baku: `
    <path d="M84 30 L108 19 L101 8 L64 23 L69 32 L54 39 L47 46 L42 38 L35 34 L17 45 L14 58 L26 67 L46 50 L62 40 L84 30 Z" fill="none" stroke="#e10600" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M62 40 L106 20" fill="none" stroke="#38bdf8" stroke-width="4.4" stroke-linecap="round"/>
    <circle cx="92" cy="26" r="3.4" fill="#fde047"/>
  `,
  qatar: `
    <path d="M98 60 L28 60 Q17 60 17 50 Q18 42 22 36 Q14 26 18 16 Q24 9 36 10 Q48 11 54 18 Q58 26 48 31 Q38 34 40 42 Q44 48 54 44 Q64 38 72 24 Q80 14 88 20 Q92 26 90 34 Q98 34 106 42 Q111 50 106 57 Q102 60 98 60 Z" fill="none" stroke="#8a1538" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M94 60 L30 60" fill="none" stroke="#38bdf8" stroke-width="4.4" stroke-linecap="round"/>
    <circle cx="48" cy="60" r="3.4" fill="#fde047"/>
  `,
};

// --- DOM-Referenzen ---
const $ = (id) => document.getElementById(id);

const dom = {
  body: document.body,
  canvas: $('raceCanvas'),

  // HUD
  hudTopStack: $('hudTopStack'),
  hudTop: $('hudTop'),
  hudBottom: $('hudBottom'),
  hudTrackCode: $('hudTrackCode'),
  hudPos: $('hudPos'),
  hudLap: $('hudLap'),
  hudGapAhead: $('hudGapAhead'),
  hudGapBehind: $('hudGapBehind'),
  hudWeatherIcon: $('hudWeatherIcon'),
  hudWeatherLabel: $('hudWeatherLabel'),
  hudForecast: $('hudForecast'),
  btnTowerToggle: $('btnTowerToggle'),
  btnCloseTower: $('btnCloseTower'),
  btnCamera: $('btnCamera'),
  cameraLabel: $('cameraLabel'),
  btnMute: $('btnMute'),
  iconSound: $('iconSound'),
  btnFullscreen: $('btnFullscreen'),
  btnStartFullscreen: $('btnStartFullscreen'),
  btnLogs: $('btnLogs'),
  btnPause: $('btnPause'),
  flagBanner: $('flagBanner'),
  flagBannerLabel: $('flagBannerLabel'),
  timingTower: $('timingTower'),
  timingTowerRows: $('timingTowerRows'),
  hudRotateBanner: $('hudRotateBanner'),
  btnDismissRotate: $('btnDismissRotate'),

  // Radio
  radioTicker: $('radioTicker'),
  radioToggleBtn: $('radioToggleBtn'),
  radioSpeaker: $('radioSpeaker'),
  radioMessage: $('radioMessage'),
  radioHistory: $('radioHistory'),

  // Bottom Deck
  currentTyreBadge: $('currentTyreBadge'),
  currentTyreLetter: $('currentTyreLetter'),
  hudTyreLife: $('hudTyreLife'),
  hudTyreBar: $('hudTyreBar'),
  hudTyreTemp: $('hudTyreTemp'),
  hudTyreTempBar: $('hudTyreTempBar'),
  hudSpeedKmh: $('hudSpeedKmh'),
  btnBoxCall: $('btnBoxCall'),
  btnBoxLabel: $('btnBoxLabel'),
  btnBoxSub: $('btnBoxSub'),

  // Overlays
  startScreen: $('startScreen'),
  startTrackEmblem: $('startTrackEmblem'),
  startTrackTitle: $('startTrackTitle'),
  startTrackSubtitle: $('startTrackSubtitle'),
  btnStartRace: $('btnStartRace'),
  btnOpenTutorial: $('btnOpenTutorial'),
  btnOpenMapPreview: $('btnOpenMapPreview'),
  mapPreviewBar: $('mapPreviewBar'),
  previewKicker: $('previewKicker'),
  previewTitle: $('previewTitle'),
  btnPreviewLabels: $('btnPreviewLabels'),
  btnPreviewLine: $('btnPreviewLine'),
  btnCloseMapPreview: $('btnCloseMapPreview'),
  tutorialOverlay: $('tutorialOverlay'),
  btnCloseTutorial: $('btnCloseTutorial'),
  btnTutorialBack: $('btnTutorialBack'),
  btnTestStart: $('btnTestStart'),
  btnTestPit: $('btnTestPit'),

  lightsOverlay: $('lightsOverlay'),
  lightsStatusText: $('lightsStatusText'),
  btnLaunch: $('btnLaunch'),
  launchFeedback: $('launchFeedback'),
  launchTimeVal: $('launchTimeVal'),
  launchRatingVal: $('launchRatingVal'),
  lightsPracticeActions: $('lightsPracticeActions'),
  btnLightsRetry: $('btnLightsRetry'),
  btnLightsExitPractice: $('btnLightsExitPractice'),

  pitOverlay: $('pitOverlay'),
  pitModeKicker: $('pitModeKicker'),
  pitNextCompoundLabel: $('pitNextCompoundLabel'),
  pitLiveTimer: $('pitLiveTimer'),
  pitStatusMsg: $('pitStatusMsg'),
  btnPitTap: $('btnPitTap'),
  pitPracticeActions: $('pitPracticeActions'),
  btnPitRetry: $('btnPitRetry'),
  btnPitExitPractice: $('btnPitExitPractice'),

  pauseOverlay: $('pauseOverlay'),
  pauseTrackTitle: $('pauseTrackTitle'),
  btnResume: $('btnResume'),
  btnRestartFromPause: $('btnRestartFromPause'),

  diagOverlay: $('diagOverlay'),
  btnCloseDiag: $('btnCloseDiag'),
  diagSummaryGrid: $('diagSummaryGrid'),
  diagJsonOutput: $('diagJsonOutput'),
  btnCopyDiag: $('btnCopyDiag'),
  btnDownloadDiag: $('btnDownloadDiag'),
  diagStatus: $('diagStatus'),

  scorecardOverlay: $('scorecardOverlay'),
  scoreTrackKicker: $('scoreTrackKicker'),
  scoreFinishHeadline: $('scoreFinishHeadline'),
  scoreGradeBox: $('scoreGradeBox'),
  scoreGradeVal: $('scoreGradeVal'),
  scoreGradeComment: $('scoreGradeComment'),
  scoreReaction: $('scoreReaction'),
  scoreBestPit: $('scoreBestPit'),
  scoreBestLap: $('scoreBestLap'),
  scorePitCount: $('scorePitCount'),
  scoreTopFive: $('scoreTopFive'),
  btnPlayAgain: $('btnPlayAgain'),
};

const paceButtons = Array.from(document.querySelectorAll('[data-pace]'));
const compoundButtons = Array.from(document.querySelectorAll('[data-next]'));
const speedButtons = Array.from(document.querySelectorAll('[data-speed]'));
const startTyreButtons = Array.from(document.querySelectorAll('[data-start-tyre]'));
const lightPods = Array.from(document.querySelectorAll('.light-pod'));
const wheelTargets = Array.from(document.querySelectorAll('.wheel-target'));

// --- Minimaler Web-Audio-Synthesizer (optional, stummschaltbar) ---
class PitWallAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  unlock() {
    if (this.muted || typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx?.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  beep(freq = 660, duration = 0.09, gainPeak = 0.08, type = 'sine') {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  lightBeep(isGo = false) {
    if (isGo) {
      this.beep(1046, 0.24, 0.10, 'triangle');
    } else {
      this.beep(440, 0.11, 0.075, 'square');
    }
  }

  wheelGun(quality = 'good') {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    const startF = quality === 'perfect' ? 580 : quality === 'good' ? 480 : 280;
    const endF = quality === 'perfect' ? 1240 : quality === 'good' ? 920 : 190;
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(endF, now + 0.12);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.07, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  radioChirp() {
    this.beep(1480, 0.05, 0.035, 'sine');
  }
}

const audio = new PitWallAudio();

// --- App-Zustand ---
const appState = {
  screen: 'title', // 'title' | 'preview' | 'countdown' | 'playing' | 'pitstop' | 'paused' | 'gameover'
  selectedTrackId: 'monaco',
  selectedStartTyre: 'MEDIUM',
  selectedNextTyre: 'MEDIUM',
  previewShowLabels: true,
  previewShowLine: true,
  radioOpen: false,
  lastRadioId: 0,
  lastHudUpdateMs: 0,
  lastTowerUpdateMs: 0,
  bestPitStopSec: null,
  pitStopHistory: [],
  weatherMismatchTicks: 0,
  diagOpen: false,
  diagPausedByUs: false,
  towerOpenMobile: false,
  highlightedDriverId: null,
  rotateBannerDismissed: (() => {
    try {
      return window.localStorage?.getItem('monaco_rotate_dismissed') === '1';
    } catch {
      return false;
    }
  })(),
};

// Start-Ampel-Minigame Zustand
const startMinigame = {
  phase: 'idle', // 'idle' | 'lighting' | 'hold' | 'go' | 'done'
  practiceMode: false,
  lightsOn: 0,
  holdDurationMs: 0,
  elapsedInStepMs: 0,
  lightsOutTimestamp: 0,
  finishCloseTimerMs: 0,
  timerIds: [],
};

// Boxenstopp-Minigame Zustand
const pitMinigame = {
  active: false,
  practiceMode: false,
  savedTimeScale: 1,
  wheelIndex: 0,
  ringRadius: 46, // schrumpft von 46 -> 10 (grüne Zielzone bei ~19..29)
  ringSpeed: 40,  // px pro Sekunde im SVG viewBox(0..100)
  totalAddedTimeSec: 0,
  startedAtMs: 0,
  wheelResults: [],
  completing: false,
};

function getActiveMap() {
  return TRACK_MAPS[appState.selectedTrackId] ?? monacoMap;
}

function createConfiguredEngine(map) {
  return createRaceEngine(map, {
    startingCompound: appState.selectedStartTyre,
    onEnterPitBox: (info) => openPitStopMinigame(info, false),
    onRadioMessage: (entry) => handleRadioMessage(entry),
    onRaceFinish: (snap) => openScorecard(snap),
  });
}

// --- Engine & Renderer initialisieren ---
let engine = createConfiguredEngine(getActiveMap());

const renderer = createRaceRenderer(dom.canvas, getActiveMap(), {
  cameraMode: 'overview',
  showLabels: true,
});

// --- Vollbildmodus-Helfer ---
function getFullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

function updateFullscreenButtonsUI() {
  const isFs = Boolean(getFullscreenElement());
  document.querySelectorAll('.icon-fs-enter').forEach((el) => el.classList.toggle('hidden', isFs));
  document.querySelectorAll('.icon-fs-exit').forEach((el) => el.classList.toggle('hidden', !isFs));
}

async function toggleFullscreen() {
  const el = document.documentElement;
  try {
    if (getFullscreenElement()) {
      if (document.exitFullscreen) await document.exitFullscreen();
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
    } else if (el.requestFullscreen) {
      await el.requestFullscreen();
    } else if (el.webkitRequestFullscreen) {
      el.webkitRequestFullscreen();
    }
  } catch {
    // Im iFrame oder falls vom Browser blockiert: still ignorieren
  }
  updateFullscreenButtonsUI();
}

document.addEventListener('fullscreenchange', updateFullscreenButtonsUI);
document.addEventListener('webkitfullscreenchange', updateFullscreenButtonsUI);

// --- UI-Zustand wechseln ---
function setAppState(next) {
  appState.screen = next;
  dom.body.dataset.state =
    next === 'countdown' || next === 'pitstop'
      ? (startMinigame.practiceMode || pitMinigame.practiceMode ? 'tutorial' : 'playing')
      : next;

  dom.startScreen.classList.toggle('hidden', next !== 'title');
  dom.mapPreviewBar.classList.toggle('hidden', next !== 'preview');
  dom.tutorialOverlay.classList.toggle('hidden', next !== 'tutorial');
  dom.lightsOverlay.classList.toggle('hidden', next !== 'countdown');
  dom.pitOverlay.classList.toggle('hidden', next !== 'pitstop');
  dom.pauseOverlay.classList.toggle('hidden', next !== 'paused');
  dom.scorecardOverlay.classList.toggle('hidden', next !== 'gameover');

  const isPreview = next === 'preview';
  renderer.setPreviewMode(isPreview);
  if (isPreview) {
    renderer.setCameraMode('overview');
    renderer.setShowLabels(appState.previewShowLabels);
    renderer.setShowRacingLineHighlight(appState.previewShowLine);
  } else {
    renderer.setShowLabels(true);
    renderer.setShowRacingLineHighlight(false);
  }

  const isPractice =
    (next === 'countdown' && startMinigame.practiceMode)
    || (next === 'pitstop' && pitMinigame.practiceMode);
  const showLiveHud =
    !isPractice
    && (next === 'playing' || next === 'countdown' || next === 'pitstop' || next === 'paused');

  dom.hudTopStack.classList.toggle('hidden', !showLiveHud);
  dom.hudBottom.classList.toggle('hidden', !showLiveHud);
  dom.timingTower.classList.toggle('hidden', !showLiveHud);
  if (dom.hudRotateBanner) {
    dom.hudRotateBanner.classList.toggle('hidden', !showLiveHud || appState.rotateBannerDismissed);
  }
  if (!showLiveHud) {
    appState.towerOpenMobile = false;
    dom.timingTower.classList.remove('mobile-open');
    dom.btnTowerToggle?.setAttribute('aria-expanded', 'false');
    dom.flagBanner.className = 'flag-banner hidden';
  }
}

// --- Formatierungs-Helfer ---
function formatGap(sec) {
  if (!Number.isFinite(sec) || sec <= 0.01) return '0.0s';
  return `${sec.toFixed(1)}s`;
}

function formatTimingGap(d, { leaderLabel = 'LDR', suffix = '' } = {}) {
  if (!d) return '—';
  if (d.dnf) return 'DNF';
  if (d.position === 1) return leaderLabel;
  if (d.lapsDown >= 1) return `+${d.lapsDown} Rd.`;
  return `+${(Number.isFinite(d.gapToLeaderSec) ? d.gapToLeaderSec : 0).toFixed(1)}${suffix}`;
}

function formatLapTime(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return '—';
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`;
}

function getWeatherSvg(state) {
  if (state === 'WET') {
    return `
      <path d="M6.5 14h11a3.5 3.5 0 0 0 .3-7A5 5 0 0 0 8.2 6.2 3.5 3.5 0 0 0 6.5 14Z" fill="#94a3b8"/>
      <path d="M8 17l-1 3M12 17l-1 3M16 17l-1 3" stroke="#38bdf8" stroke-width="2" stroke-linecap="round"/>
    `;
  }
  if (state === 'DRIZZLE') {
    return `
      <circle cx="8" cy="8" r="3" fill="#fde047"/>
      <path d="M6.5 14h10.5a3.2 3.2 0 0 0 .3-6.4A4.5 4.5 0 0 0 8.5 7 3.2 3.2 0 0 0 6.5 14Z" fill="#cbd5e1"/>
      <path d="M10 17.5l-.8 2.2M14 17.5l-.8 2.2" stroke="#38bdf8" stroke-width="1.8" stroke-linecap="round"/>
    `;
  }
  return `
    <circle cx="12" cy="12" r="4.5" fill="#fde047"/>
    <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8" stroke="#fde047" stroke-width="2" stroke-linecap="round"/>
  `;
}

// --- 1. Start-Screen Logik ---
function selectStartTyre(compound) {
  appState.selectedStartTyre = compound;
  startTyreButtons.forEach((btn) => {
    const active = btn.dataset.startTyre === compound;
    btn.classList.toggle('selected', active);
    btn.setAttribute('aria-checked', String(active));
  });
}

function syncTrackUI(map) {
  const kmText = (map.trackLengthMeters / 1000).toFixed(3).replace('.', ',');
  const turnLabel = map.turnCountLabel ?? '1–19';
  const titleBase = `${(map.cityName ?? map.shortName).toUpperCase()} PIT WALL`;
  const placeTitle = `${map.cityName ?? map.name} Pit Wall`;

  if (dom.hudTrackCode) dom.hudTrackCode.textContent = map.shortName;
  if (dom.canvas) dom.canvas.setAttribute('aria-label', `${map.name} Rennstrecke`);
  if (dom.startTrackEmblem && TRACK_EMBLEMS[map.id]) {
    dom.startTrackEmblem.innerHTML = TRACK_EMBLEMS[map.id];
  }
  if (dom.startTrackTitle) dom.startTrackTitle.textContent = titleBase;
  if (dom.startTrackSubtitle) {
    dom.startTrackSubtitle.textContent = `${map.name} · ${map.laps} Runden · 20 Fahrer · Start P10`;
  }
  if (dom.previewKicker) dom.previewKicker.textContent = `MAP-VORSCHAU · ${kmText} KM`;
  if (dom.previewTitle) dom.previewTitle.textContent = `${map.name} · Kurven ${turnLabel}`;
  if (dom.btnPreviewLabels) dom.btnPreviewLabels.textContent = `Kurven ${turnLabel}`;
  if (dom.pauseTrackTitle) dom.pauseTrackTitle.textContent = placeTitle;
  if (dom.scoreTrackKicker) {
    const gpTitle = map.grandPrixTitle ?? `GRAND PRIX VON ${(map.cityName ?? map.name).toUpperCase()}`;
    dom.scoreTrackKicker.textContent = `${gpTitle} · ${map.laps} RUNDEN`;
  }
  if (dom.canvas) {
    dom.canvas.setAttribute('aria-label', `${map.name} Rennstrecke`);
  }
  if (dom.hudLap) {
    dom.hudLap.textContent = `1/${map.laps}`;
  }
}

function selectTrack(trackId) {
  if (!TRACK_MAPS[trackId]) return;
  const changed = appState.selectedTrackId !== trackId;
  appState.selectedTrackId = trackId;

  const trackButtons = Array.from(document.querySelectorAll('.start-track-card[data-track-slot]'));
  trackButtons.forEach((btn) => {
    const isSelected = btn.dataset.trackSlot === trackId;
    btn.classList.toggle('selected', isSelected);
    btn.setAttribute('aria-checked', String(isSelected));
  });

  const activeMap = getActiveMap();
  syncTrackUI(activeMap);

  if (changed) {
    engine = createConfiguredEngine(activeMap);
    renderer.setMap(activeMap);
    updateCameraButtonUI();
    syncControlDeckUI(engine.getSnapshot());
    dom.radioHistory.innerHTML = '';
  }
}

function resetGameAndOpenStart(skipToStartLights = false) {
  closeDiagModal();
  clearStartTimers();
  startMinigame.practiceMode = false;
  pitMinigame.active = false;
  pitMinigame.practiceMode = false;
  pitMinigame.savedTimeScale = 1;
  appState.bestPitStopSec = null;
  appState.pitStopHistory = [];
  appState.weatherMismatchTicks = 0;
  appState.lastRadioId = 0;
  appState.selectedNextTyre = appState.selectedStartTyre === 'SOFT' ? 'MEDIUM' : 'SOFT';

  const activeMap = getActiveMap();
  syncTrackUI(activeMap);
  if (engine.map.id !== activeMap.id) {
    engine = createConfiguredEngine(activeMap);
    renderer.setMap(activeMap);
  } else {
    engine.reset({
      startingCompound: appState.selectedStartTyre,
      timeScale: 1,
    });
  }
  setHighlightedDriver(null);
  renderer.setCameraMode('overview');
  updateCameraButtonUI();
  syncControlDeckUI(engine.getSnapshot());
  dom.radioHistory.innerHTML = '';

  if (skipToStartLights) {
    beginStartLights(false);
  } else {
    setAppState('title');
  }
}

// --- 2. Start-Ampel-Minigame ---
function clearStartTimers() {
  for (const id of startMinigame.timerIds) {
    window.clearTimeout(id);
  }
  startMinigame.timerIds = [];
}

function beginStartLights(practiceMode = false) {
  audio.unlock();
  clearStartTimers();
  startMinigame.practiceMode = Boolean(practiceMode);
  setAppState('countdown');

  startMinigame.phase = 'lighting';
  startMinigame.lightsOn = 0;
  startMinigame.lightsOutTimestamp = 0;

  dom.lightsStatusText.textContent = practiceMode ? 'TEST · STARTSEQUENZ' : 'STARTSEQUENZ LÄUFT';
  dom.lightsStatusText.classList.remove('go');
  dom.launchFeedback.classList.add('hidden');
  dom.lightsPracticeActions.classList.toggle('hidden', !practiceMode);
  dom.btnLaunch.classList.remove('armed');
  dom.btnLaunch.textContent = 'WARTE…';
  dom.btnLaunch.disabled = false;
  lightPods.forEach((pod) => pod.classList.remove('on'));

  // 5 rote Lichter nacheinander im 0.68s-Takt
  for (let i = 1; i <= 5; i++) {
    const tid = window.setTimeout(() => {
      startMinigame.lightsOn = i;
      const pod = lightPods[i - 1];
      if (pod) pod.classList.add('on');
      audio.lightBeep(false);
      if (i === 5) {
        startMinigame.phase = 'hold';
        dom.lightsStatusText.textContent = 'ACHTUNG…';
        // Zufällige Pause zwischen 0.85s und 2.25s bis Lichter ausgehen
        const holdMs = 850 + Math.random() * 1400;
        const goId = window.setTimeout(() => {
          lightPods.forEach((p) => p.classList.remove('on'));
          startMinigame.phase = 'go';
          startMinigame.lightsOutTimestamp = performance.now();
          dom.lightsStatusText.textContent = 'LIGHTS OUT!';
          dom.lightsStatusText.classList.add('go');
          dom.btnLaunch.classList.add('armed');
          dom.btnLaunch.textContent = 'LAUNCH!';
          audio.lightBeep(true);
        }, holdMs);
        startMinigame.timerIds.push(goId);
      }
    }, i * 680);
    startMinigame.timerIds.push(tid);
  }
}

function handleLaunchTrigger() {
  if (appState.screen !== 'countdown' || startMinigame.phase === 'done') return;
  audio.unlock();
  clearStartTimers();

  let reactionMs;
  if (startMinigame.phase === 'go') {
    reactionMs = Math.round(performance.now() - startMinigame.lightsOutTimestamp);
  } else {
    // Frühstart vor dem Erlöschen!
    reactionMs = -150;
  }

  startMinigame.phase = 'done';
  lightPods.forEach((p) => p.classList.remove('on'));

  let rating = 'NORMAL';
  let label = 'Solider Start';
  if (startMinigame.practiceMode) {
    if (reactionMs < 0) {
      rating = 'JUMP_START';
      label = 'Frühstart!';
    } else if (reactionMs <= 220) {
      rating = 'BLITZSTART';
      label = 'Blitzstart!';
    } else if (reactionMs <= 380) {
      rating = 'GOOD';
      label = 'Guter Start';
    } else if (reactionMs > 620) {
      rating = 'WHEELSPIN';
      label = 'Wheelspin!';
    }
  } else {
    const result = engine.applyStartReaction(reactionMs);
    rating = result.rating;
    label = result.label;
  }

  dom.btnLaunch.classList.remove('armed');
  dom.btnLaunch.disabled = true;
  dom.launchFeedback.classList.remove('hidden');

  if (reactionMs < 0) {
    dom.launchTimeVal.textContent = 'FRÜHSTART';
    dom.launchRatingVal.style.color = '#f87171';
  } else {
    dom.launchTimeVal.textContent = `${(reactionMs / 1000).toFixed(3)} s (${reactionMs} ms)`;
    dom.launchRatingVal.style.color =
      rating === 'BLITZSTART' ? '#34d399'
        : rating === 'GOOD' ? '#fde047'
          : rating === 'WHEELSPIN' ? '#f87171' : '#e2e8f0';
  }
  dom.launchRatingVal.textContent = label.toUpperCase();

  // Im Testmodus bleibt das Ergebnis stehen, bis man "Nochmal testen" oder "Zurück" tippt
  if (startMinigame.practiceMode) return;

  // Im echten Rennen: kurzer Moment zur Anzeige der Reaktionszeit, dann Live-Ansicht
  const closeId = window.setTimeout(() => {
    if (appState.screen === 'countdown') {
      setAppState('playing');
    }
  }, 1100);
  startMinigame.timerIds.push(closeId);
}

// --- 4. Boxengassen-Minigame (4 Räder mit schrumpfendem Timing-Ring) ---
function openPitStopMinigame(info, practiceMode = false) {
  audio.unlock();
  pitMinigame.active = true;
  pitMinigame.practiceMode = Boolean(practiceMode);
  pitMinigame.completing = false;
  pitMinigame.wheelIndex = 0;
  pitMinigame.ringRadius = 46;
  pitMinigame.ringSpeed = 42;
  pitMinigame.totalAddedTimeSec = 0;
  pitMinigame.startedAtMs = performance.now();
  pitMinigame.wheelResults = [];

  if (!pitMinigame.practiceMode) {
    // Wichtig: Im Boxenstopp-Minigame Zeitraffer (2×/4×) fair auf 1× bremsen!
    pitMinigame.savedTimeScale = engine.timeScale;
    if (engine.timeScale !== 1) {
      engine.setTimeScale(1);
    }
  }

  const nextComp = info?.nextCompound ?? appState.selectedNextTyre;
  dom.pitModeKicker.textContent = pitMinigame.practiceMode
    ? 'ÜBUNGSMODUS'
    : 'BOXENSTOPP (TEMPO 1×)';
  dom.pitNextCompoundLabel.textContent = (TYRE_COMPOUNDS[nextComp]?.label ?? nextComp).toUpperCase();
  dom.pitStatusMsg.textContent = 'Rad 1/4: Im grünen Ring tippen oder Leertaste!';
  dom.pitLiveTimer.textContent = '0.00s';
  dom.pitPracticeActions.classList.toggle('hidden', !pitMinigame.practiceMode);
  dom.btnPitTap.disabled = false;

  wheelTargets.forEach((btn, idx) => {
    btn.classList.toggle('active', idx === 0);
    btn.classList.remove('done');
    const res = btn.querySelector('.wheel-result');
    if (res) {
      res.textContent = '';
      res.className = 'wheel-result';
    }
    const moving = btn.querySelector('.ring-moving');
    if (moving) moving.setAttribute('r', '46');
  });

  setAppState('pitstop');
  syncControlDeckUI(engine.getSnapshot());
}

function hitPitWheel(wheelIdx = pitMinigame.wheelIndex) {
  if (!pitMinigame.active || pitMinigame.completing) return;
  if (wheelIdx !== pitMinigame.wheelIndex) return;

  const r = pitMinigame.ringRadius;
  // Grüner Ring liegt bei r = 24 (Strichbreite 6 -> ideal 19..29, sauber 14..34)
  let deltaSec;
  let quality;
  let text;

  if (r >= 19 && r <= 29) {
    deltaSec = 0.47; // 4× perfekt ≈ 1.88s!
    quality = 'perfect';
    text = 'PERFEKT';
  } else if (r >= 14 && r <= 34) {
    deltaSec = 0.72; // 4× gut ≈ 2.88s
    quality = 'good';
    text = 'SAUBER';
  } else {
    deltaSec = 1.38; // 4× daneben ≈ 5.52s!
    quality = 'miss';
    text = 'DANEBEN';
  }

  audio.wheelGun(quality);
  pitMinigame.totalAddedTimeSec += deltaSec;
  pitMinigame.wheelResults.push({ quality, deltaSec });

  const btn = wheelTargets[pitMinigame.wheelIndex];
  btn.classList.remove('active');
  btn.classList.add('done');
  const res = btn.querySelector('.wheel-result');
  if (res) {
    res.textContent = `${text} +${deltaSec.toFixed(2)}s`;
    res.className = `wheel-result ${quality}`;
  }

  dom.pitLiveTimer.textContent = `${pitMinigame.totalAddedTimeSec.toFixed(2)}s`;
  pitMinigame.wheelIndex += 1;

  if (pitMinigame.wheelIndex >= 4) {
    finishPitMinigame();
  } else {
    const nextBtn = wheelTargets[pitMinigame.wheelIndex];
    nextBtn.classList.add('active');
    pitMinigame.ringRadius = 46;
    // Leicht steigendes Tempo ab Rad 3 für Nervenkitzel
    pitMinigame.ringSpeed = 42 + pitMinigame.wheelIndex * 4.5;
    dom.pitStatusMsg.textContent = `Rad ${pitMinigame.wheelIndex + 1}/4: Jetzt im grünen Ring treffen!`;
  }
}

function updatePitMinigame(dt) {
  if (!pitMinigame.active || pitMinigame.completing) return;

  pitMinigame.ringRadius -= pitMinigame.ringSpeed * dt;
  const activeBtn = wheelTargets[pitMinigame.wheelIndex];
  const moving = activeBtn?.querySelector('.ring-moving');

  if (pitMinigame.ringRadius <= 9) {
    // Ring durchgelaufen -> automatisch als Fehler gewertet
    hitPitWheel(pitMinigame.wheelIndex);
    return;
  }

  if (moving) {
    moving.setAttribute('r', pitMinigame.ringRadius.toFixed(1));
  }
}

function finishPitMinigame() {
  pitMinigame.completing = true;
  dom.btnPitTap.disabled = true;
  const totalSec = Math.max(1.85, Math.min(5.6, Math.round(pitMinigame.totalAddedTimeSec * 100) / 100));

  dom.pitLiveTimer.textContent = `${totalSec.toFixed(2)}s`;
  dom.pitStatusMsg.textContent =
    totalSec <= 2.2
      ? `BLITZSTOPP in ${totalSec.toFixed(2)}s! Raus auf die Strecke!`
      : totalSec <= 3.1
        ? `Sauberer Stopp in ${totalSec.toFixed(2)}s!`
        : `Langsamer Stopp (${totalSec.toFixed(2)}s) – jetzt Gas geben!`;

  if (pitMinigame.practiceMode) {
    return;
  }

  const stopResult = engine.finishPitStop(totalSec);
  if (stopResult.ok) {
    appState.pitStopHistory.push(totalSec);
    if (appState.bestPitStopSec === null || totalSec < appState.bestPitStopSec) {
      appState.bestPitStopSec = totalSec;
    }
  }

  const restoreScale = pitMinigame.savedTimeScale || 1;
  window.setTimeout(() => {
    if (!pitMinigame.active) return;
    pitMinigame.active = false;
    pitMinigame.completing = false;
    // Vorherige Geschwindigkeit (z. B. 2× oder 4×) erst nach dem Stopp wiederherstellen
    engine.setTimeScale(restoreScale);
    syncControlDeckUI(engine.getSnapshot());
    if (appState.screen === 'pitstop') {
      setAppState('playing');
    }
  }, 650);
}

// --- Team-Radio Log ---
function handleRadioMessage(entry) {
  dom.radioSpeaker.textContent = entry.speaker;
  dom.radioMessage.textContent = entry.message;

  dom.radioToggleBtn.classList.remove('urgent', 'warning', 'positive');
  if (entry.severity === 'urgent') dom.radioToggleBtn.classList.add('urgent');
  else if (entry.severity === 'warning') dom.radioToggleBtn.classList.add('warning');
  else if (entry.severity === 'positive') dom.radioToggleBtn.classList.add('positive');

  if (entry.id !== appState.lastRadioId && appState.screen === 'playing') {
    appState.lastRadioId = entry.id;
    audio.radioChirp();
  }

  const item = document.createElement('div');
  item.className = `radio-item ${entry.severity}`;
  item.innerHTML = `<strong>[R${entry.lap}] ${entry.speaker}</strong>${escapeHtml(entry.message)}`;
  dom.radioHistory.prepend(item);
  while (dom.radioHistory.children.length > 16) {
    dom.radioHistory.removeChild(dom.radioHistory.lastChild);
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// --- Live HUD & Strategie-Deck aktualisieren ---
function syncControlDeckUI(snapshot) {
  const activePace = snapshot?.strategyMode ?? 'NEUTRAL';
  paceButtons.forEach((b) => b.classList.toggle('active', b.dataset.pace === activePace));

  compoundButtons.forEach((b) => b.classList.toggle('active', b.dataset.next === appState.selectedNextTyre));

  const scale = snapshot?.timeScale ?? 1;
  const inPit = appState.screen === 'pitstop';
  speedButtons.forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.speed) === scale);
    b.disabled = inPit;
  });

  const nextLabel = TYRE_COMPOUNDS[appState.selectedNextTyre]?.label ?? appState.selectedNextTyre;
  const queued = Boolean(snapshot?.pitCall?.requested);
  dom.btnBoxCall.classList.toggle('queued', queued);
  dom.btnBoxLabel.textContent = queued ? '✓ BOX GEBUCHT' : 'BOX, BOX!';
  dom.btnBoxSub.textContent = queued ? `Abbrechen (${nextLabel})` : `Auf ${nextLabel}`;
}

function updateHud(snapshot, nowMs) {
  if (!snapshot || nowMs - appState.lastHudUpdateMs < 90) return;
  appState.lastHudUpdateMs = nowMs;

  const p = snapshot.player;
  if (!p) return;

  dom.hudPos.textContent = p.dnf ? 'DNF' : `P${p.position}`;
  dom.hudLap.textContent = `${snapshot.lap}/${snapshot.totalLaps}`;
  if (p.dnf) {
    dom.hudGapAhead.textContent = 'DNF';
  } else if (p.position === 1) {
    dom.hudGapAhead.textContent = 'LEADER';
  } else if (p.lapsDown >= 1) {
    dom.hudGapAhead.textContent = `+${p.lapsDown} Rd.`;
  } else {
    dom.hudGapAhead.textContent = `+${formatGap(p.gapToAheadSec)}`;
  }

  const behind = snapshot.drivers[p.position]; // index p.position = Platz dahinter
  dom.hudGapBehind.textContent =
    !behind || behind.dnf
      ? '—'
      : behind.lapsDown > (p.lapsDown || 0)
        ? `-${behind.lapsDown - (p.lapsDown || 0)} Rd.`
        : `-${formatGap(behind.gapToAheadSec)}`;

  // Wetter
  dom.hudWeatherIcon.innerHTML = getWeatherSvg(snapshot.weather.state);
  dom.hudWeatherLabel.textContent = snapshot.weather.label;
  dom.hudForecast.textContent = snapshot.weather.forecastText;

  // Reifen-Status
  const comp = TYRE_COMPOUNDS[p.tyreCompound] ?? TYRE_COMPOUNDS.MEDIUM;
  dom.currentTyreBadge.style.borderColor = comp.color;
  dom.currentTyreLetter.textContent = comp.short;
  dom.hudTyreLife.textContent = `${Math.round(p.tyreLife)}%`;
  dom.hudTyreBar.style.transform = `scaleX(${Math.max(0, Math.min(1, p.tyreLife / 100))})`;
  dom.hudTyreBar.style.backgroundColor =
    p.tyreLife > 50 ? '#10b981' : p.tyreLife > 28 ? '#eab308' : '#ef4444';
  dom.hudTyreTemp.textContent = `${p.tyreTempC}°C`;
  if (dom.hudTyreTempBar) {
    // Temperatur-Fenster 60°C (kalt) .. 125°C (kritisch heiß)
    const tempRatio = Math.max(0, Math.min(1, (p.tyreTempC - 60) / 65));
    dom.hudTyreTempBar.style.transform = `scaleX(${tempRatio})`;
    dom.hudTyreTempBar.style.backgroundColor =
      p.tyreTempC >= 112 ? '#ef4444' : p.tyreTempC >= 102 ? '#f59e0b' : p.tyreTempC >= 80 ? '#10b981' : '#38bdf8';
  }
  dom.hudSpeedKmh.textContent = `${p.speedKmh} km/h`;

  // Flaggen-Banner
  if (snapshot.flagState === TRACK_FLAGS.SAFETY_CAR) {
    dom.flagBanner.className = 'flag-banner sc';
    dom.flagBannerLabel.textContent = snapshot.safetyCar.inThisLap ? 'SC IN THIS LAP' : 'SAFETY CAR';
  } else if (snapshot.flagState === TRACK_FLAGS.YELLOW) {
    dom.flagBanner.className = 'flag-banner yellow';
    dom.flagBannerLabel.textContent = 'GELBE FLAGGE';
  } else if (snapshot.lap === snapshot.totalLaps && appState.screen === 'playing') {
    dom.flagBanner.className = 'flag-banner final';
    dom.flagBannerLabel.textContent = 'LETZTE RUNDE';
  } else {
    dom.flagBanner.className = 'flag-banner hidden';
  }

  // Wetter-Mismatch zählen (für Strategen-Note / "Ferrari-Strategie"!)
  if (appState.screen === 'playing' && !p.inPitLane && !p.dnf) {
    if (
      (snapshot.weather.state === 'WET' && p.tyreCompound !== 'INTER')
      || (snapshot.weather.state === 'DRY' && snapshot.weather.wetness < 0.08 && p.tyreCompound === 'INTER')
    ) {
      appState.weatherMismatchTicks += 1;
    }
  }

  syncControlDeckUI(snapshot);

  // Live-Klassifizierung auf Desktop aktualisieren (alle ~300ms)
  if (nowMs - appState.lastTowerUpdateMs > 280) {
    appState.lastTowerUpdateMs = nowMs;
    const rows = snapshot.drivers.map((d) => {
      const tc = TYRE_COMPOUNDS[d.tyreCompound] ?? TYRE_COMPOUNDS.MEDIUM;
      const gap = formatTimingGap(d, { leaderLabel: 'LDR', suffix: '' });
      const isHighlighted = Boolean(appState.highlightedDriverId && d.id === appState.highlightedDriverId);
      return `
        <div class="tower-row ${d.isPlayer ? 'player' : ''} ${d.dnf ? 'dnf' : ''} ${isHighlighted ? 'highlighted' : ''}" data-driver-id="${d.id}" style="--row-color:${d.color}" role="button" tabindex="0" aria-pressed="${isHighlighted}">
          <span>${d.position}</span>
          <span class="tower-swatch" style="background:${d.color}"></span>
          <span>${d.code}</span>
          <span class="tower-tyre" style="background:${tc.color};color:${tc.textColor}">${tc.short}</span>
          <span class="tower-gap">${gap}</span>
        </div>
      `;
    });
    if (dom.timingTowerRows) {
      dom.timingTowerRows.innerHTML = rows.join('');
    }
  }
}

// --- 5. End-Scorecard & Strategen-Note ---
function computeStrategistGrade(snapshot) {
  const p = snapshot.player;
  if (p.dnf) {
    return { grade: 'Ferrari-Strategie', comment: '„We are checking…“ – Leider in der Leitplanke gelandet.', isFerrari: true };
  }

  let score = 0;
  // Platzierung (Start war P10)
  score += Math.max(0, 100 - (p.position - 1) * 8);
  // Startreaktion
  const rx = snapshot.startReaction?.reactionMs;
  if (typeof rx === 'number' && rx >= 0 && rx <= 220) score += 18;
  else if (typeof rx === 'number' && rx >= 0 && rx <= 380) score += 10;
  else if (rx < 0 || rx > 620) score -= 14;
  // Bester Boxenstopp
  if (appState.bestPitStopSec !== null) {
    if (appState.bestPitStopSec <= 2.15) score += 16;
    else if (appState.bestPitStopSec <= 3.0) score += 8;
    else if (appState.bestPitStopSec >= 4.4) score -= 10;
  }
  // Falsche Reifen im Regen / Trockenen bestrafen
  score -= Math.min(34, appState.weatherMismatchTicks * 1.1);

  const place = getActiveMap().finishPlaceLabel ?? 'Monaco';
  if (score >= 112) return { grade: 'S+', comment: 'Absolutes Strategie-Meisterstück an der Boxenmauer!', isFerrari: false };
  if (score >= 96) return { grade: 'S', comment: 'Weltmeisterliches Timing – perfekter Undercut!', isFerrari: false };
  if (score >= 82) return { grade: 'A', comment: `Starke Punktefahrt in den Straßen von ${place}.`, isFerrari: false };
  if (score >= 66) return { grade: 'B', comment: 'Solide Arbeit – mit schnelleren Stopps geht noch mehr!', isFerrari: false };
  if (score >= 48) return { grade: 'C', comment: 'Durchwachsen – nächstes Mal früher auf Wetter reagieren.', isFerrari: false };
  return { grade: 'Ferrari-Strategie', comment: '„Question?“ – Plan A, Plan B, Plan C… lieber nochmal fahren!', isFerrari: true };
}

function openScorecard(snapshot) {
  const p = snapshot.player;
  const g = computeStrategistGrade(snapshot);

  dom.scoreFinishHeadline.textContent = p.dnf ? 'AUSGESCHIEDEN (DNF)' : `ZIELFLAGGE: P${p.position}`;
  dom.scoreGradeVal.textContent = g.grade;
  dom.scoreGradeBox.classList.toggle('ferrari', g.isFerrari);
  dom.scoreGradeComment.textContent = g.comment;

  const rx = snapshot.startReaction;
  dom.scoreReaction.textContent = rx
    ? (rx.reactionMs < 0 ? 'Frühstart' : `${(rx.reactionMs / 1000).toFixed(3)}s`)
    : '—';
  dom.scoreBestPit.textContent = appState.bestPitStopSec !== null
    ? `${appState.bestPitStopSec.toFixed(2)}s`
    : 'Kein Stopp';
  dom.scoreBestLap.textContent = formatLapTime(p.bestLapTimeSec);
  dom.scorePitCount.textContent = String(p.pitStops);

  const top5 = snapshot.drivers.slice(0, 5);
  const podiumRows = top5.map((d) => `
    <div class="podium-row ${d.isPlayer ? 'player' : ''}">
      <span class="podium-left">
        <span class="podium-swatch" style="background:${d.color}"></span>
        <span class="podium-name">P${d.position} · ${d.name} (${d.team})</span>
      </span>
      <span class="podium-gap">${formatTimingGap(d, { leaderLabel: 'Sieger', suffix: 's' })}</span>
    </div>
  `);
  if (p.position > 5) {
    podiumRows.push('<div class="podium-sep" aria-hidden="true">···</div>');
    podiumRows.push(`
      <div class="podium-row player">
        <span class="podium-left">
          <span class="podium-swatch" style="background:${p.color}"></span>
          <span class="podium-name">P${p.position} · ${p.name} (${p.team})</span>
        </span>
        <span class="podium-gap">${formatTimingGap(p, { leaderLabel: 'Sieger', suffix: 's' })}</span>
      </div>
    `);
  }
  dom.scoreTopFive.innerHTML = podiumRows.join('');

  setAppState('gameover');
}

// --- Kamera-Button UI ---
function updateCameraButtonUI() {
  const isFollow = renderer.getCameraMode() === 'follow';
  const baseLabel = isFollow ? 'Follow' : 'Übersicht';
  dom.cameraLabel.textContent = renderer.isFreeCamera() ? `${baseLabel} ↺` : baseLabel;
}

// --- Event-Listener ---
const startTrackButtons = Array.from(document.querySelectorAll('.start-track-card[data-track-slot]'));
startTrackButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    if (btn.disabled) return;
    selectTrack(btn.dataset.trackSlot);
    btn.blur();
  });
});

startTyreButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    selectStartTyre(btn.dataset.startTyre);
    btn.blur();
  });
});

dom.btnStartRace.addEventListener('click', () => {
  dom.btnStartRace.blur();
  resetGameAndOpenStart(true);
});

dom.btnOpenTutorial.addEventListener('click', () => {
  audio.unlock();
  dom.btnOpenTutorial.blur();
  setAppState('tutorial');
});

dom.btnOpenMapPreview.addEventListener('click', () => {
  audio.unlock();
  dom.btnOpenMapPreview.blur();
  setAppState('preview');
});

dom.btnCloseMapPreview.addEventListener('click', () => {
  dom.btnCloseMapPreview.blur();
  setAppState('title');
});

dom.btnPreviewLabels.addEventListener('click', () => {
  appState.previewShowLabels = !appState.previewShowLabels;
  dom.btnPreviewLabels.classList.toggle('active', appState.previewShowLabels);
  dom.btnPreviewLabels.setAttribute('aria-pressed', String(appState.previewShowLabels));
  renderer.setShowLabels(appState.previewShowLabels);
  dom.btnPreviewLabels.blur();
});

dom.btnPreviewLine.addEventListener('click', () => {
  appState.previewShowLine = !appState.previewShowLine;
  dom.btnPreviewLine.classList.toggle('active', appState.previewShowLine);
  dom.btnPreviewLine.setAttribute('aria-pressed', String(appState.previewShowLine));
  renderer.setShowRacingLineHighlight(appState.previewShowLine);
  dom.btnPreviewLine.blur();
});

dom.btnCloseTutorial.addEventListener('click', () => {
  dom.btnCloseTutorial.blur();
  setAppState('title');
});

dom.btnTutorialBack.addEventListener('click', () => {
  dom.btnTutorialBack.blur();
  setAppState('title');
});

dom.btnTestStart.addEventListener('click', () => {
  dom.btnTestStart.blur();
  beginStartLights(true);
});

dom.btnTestPit.addEventListener('click', () => {
  dom.btnTestPit.blur();
  openPitStopMinigame({ nextCompound: 'SOFT' }, true);
});

dom.btnLightsRetry.addEventListener('click', () => {
  dom.btnLightsRetry.blur();
  beginStartLights(true);
});

dom.btnLightsExitPractice.addEventListener('click', () => {
  clearStartTimers();
  startMinigame.practiceMode = false;
  dom.btnLightsExitPractice.blur();
  setAppState('tutorial');
});

dom.btnPitRetry.addEventListener('click', () => {
  dom.btnPitRetry.blur();
  openPitStopMinigame({ nextCompound: 'SOFT' }, true);
});

dom.btnPitExitPractice.addEventListener('click', () => {
  pitMinigame.active = false;
  pitMinigame.completing = false;
  pitMinigame.practiceMode = false;
  dom.btnPitExitPractice.blur();
  setAppState('tutorial');
});

dom.btnPlayAgain.addEventListener('click', () => {
  dom.btnPlayAgain.blur();
  resetGameAndOpenStart(false);
});

dom.btnLaunch.addEventListener('click', () => {
  handleLaunchTrigger();
});

paceButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.unlock();
    engine.setStrategyMode(btn.dataset.pace);
    syncControlDeckUI(engine.getSnapshot());
    btn.blur();
  });
});

compoundButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    appState.selectedNextTyre = btn.dataset.next;
    // Falls Boxenstopp schon angefordert ist, Zielmischung direkt aktualisieren
    if (engine.player.pitRequested && !engine.player.inPitLane) {
      engine.player.nextCompound = appState.selectedNextTyre;
      engine.playerPitCall.nextCompound = appState.selectedNextTyre;
    }
    syncControlDeckUI(engine.getSnapshot());
    btn.blur();
  });
});

speedButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    if (appState.screen === 'pitstop') return;
    engine.setTimeScale(Number(btn.dataset.speed));
    syncControlDeckUI(engine.getSnapshot());
    btn.blur();
  });
});

dom.btnBoxCall.addEventListener('click', () => {
  audio.unlock();
  const snap = engine.getSnapshot();
  if (snap.pitCall.requested) {
    engine.cancelPitCall();
  } else {
    engine.triggerPitCall(appState.selectedNextTyre);
  }
  syncControlDeckUI(engine.getSnapshot());
  dom.btnBoxCall.blur();
});

dom.btnCamera.addEventListener('click', () => {
  if (renderer.isFreeCamera()) {
    renderer.resetCameraToMode(renderer.getCameraMode());
  } else {
    renderer.toggleFollowPlayer();
  }
  updateCameraButtonUI();
  dom.btnCamera.blur();
});

dom.btnTowerToggle?.addEventListener('click', () => {
  appState.towerOpenMobile = !appState.towerOpenMobile;
  dom.timingTower.classList.toggle('mobile-open', appState.towerOpenMobile);
  dom.btnTowerToggle.setAttribute('aria-expanded', String(appState.towerOpenMobile));
  dom.btnTowerToggle.blur();
});

dom.btnCloseTower?.addEventListener('click', () => {
  appState.towerOpenMobile = false;
  dom.timingTower.classList.remove('mobile-open');
  dom.btnTowerToggle?.setAttribute('aria-expanded', 'false');
  dom.btnCloseTower.blur();
});

function setHighlightedDriver(driverId) {
  appState.highlightedDriverId = driverId ? String(driverId) : null;
  renderer.setHighlightedDriver(appState.highlightedDriverId);
  if (dom.timingTowerRows) {
    dom.timingTowerRows.querySelectorAll('.tower-row').forEach((row) => {
      const isMatch = Boolean(
        appState.highlightedDriverId && row.dataset.driverId === appState.highlightedDriverId
      );
      row.classList.toggle('highlighted', isMatch);
      row.setAttribute('aria-pressed', String(isMatch));
    });
  }
}

dom.timingTowerRows?.addEventListener('click', (e) => {
  const row = e.target.closest('.tower-row[data-driver-id]');
  if (!row) return;
  const driverId = row.dataset.driverId;
  setHighlightedDriver(appState.highlightedDriverId === driverId ? null : driverId);
});

dom.timingTowerRows?.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const row = e.target.closest('.tower-row[data-driver-id]');
  if (!row) return;
  e.preventDefault();
  const driverId = row.dataset.driverId;
  setHighlightedDriver(appState.highlightedDriverId === driverId ? null : driverId);
});

// --- Freie Kamera: Mausrad-Zoom, Drag-to-Pan & 2-Finger-Pinch-to-Zoom ---
const canvasPointers = new Map();
let pinchLastDist = null;
let pinchLastMid = null;
let pointerDownMoved = false;
let pointerDownPos = null;

function getCanvasPoint(e) {
  const rect = dom.canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

function getTwoPointerMetrics() {
  const pts = Array.from(canvasPointers.values());
  if (pts.length < 2) return null;
  const a = pts[0];
  const b = pts[1];
  return {
    dist: Math.hypot(b.x - a.x, b.y - a.y),
    mid: { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 },
  };
}

dom.canvas?.addEventListener('wheel', (e) => {
  e.preventDefault();
  const pt = getCanvasPoint(e);
  const factor = Math.exp(-e.deltaY * 0.0014);
  renderer.zoomAtScreenPoint(pt.x, pt.y, factor);
  updateCameraButtonUI();
}, { passive: false });

dom.canvas?.addEventListener('pointerdown', (e) => {
  if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
  dom.canvas.setPointerCapture?.(e.pointerId);
  const pt = getCanvasPoint(e);
  canvasPointers.set(e.pointerId, pt);

  if (canvasPointers.size === 1) {
    pointerDownMoved = false;
    pointerDownPos = pt;
    pinchLastDist = null;
    pinchLastMid = null;
    dom.canvas.classList.add('dragging');
  } else if (canvasPointers.size === 2) {
    pointerDownMoved = true;
    const m = getTwoPointerMetrics();
    pinchLastDist = m?.dist ?? null;
    pinchLastMid = m?.mid ?? null;
  }
});

dom.canvas?.addEventListener('pointermove', (e) => {
  if (!canvasPointers.has(e.pointerId)) return;
  const prev = canvasPointers.get(e.pointerId);
  const next = getCanvasPoint(e);
  canvasPointers.set(e.pointerId, next);

  if (canvasPointers.size === 1) {
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    if (!pointerDownMoved && pointerDownPos) {
      if (Math.hypot(next.x - pointerDownPos.x, next.y - pointerDownPos.y) > 3) {
        pointerDownMoved = true;
      }
    }
    if (pointerDownMoved) {
      renderer.panByScreenDelta(dx, dy);
      updateCameraButtonUI();
    }
  } else if (canvasPointers.size >= 2) {
    const m = getTwoPointerMetrics();
    if (m && pinchLastDist !== null && pinchLastMid !== null && pinchLastDist > 8) {
      renderer.panByScreenDelta(m.mid.x - pinchLastMid.x, m.mid.y - pinchLastMid.y);
      renderer.zoomAtScreenPoint(m.mid.x, m.mid.y, m.dist / pinchLastDist);
      updateCameraButtonUI();
    }
    pinchLastDist = m?.dist ?? null;
    pinchLastMid = m?.mid ?? null;
  }
});

function handleCanvasPointerEnd(e) {
  const wasTap = canvasPointers.size === 1 && !pointerDownMoved && e.type === 'pointerup';
  canvasPointers.delete(e.pointerId);
  if (canvasPointers.size < 2) {
    pinchLastDist = null;
    pinchLastMid = null;
  }
  if (canvasPointers.size === 0) {
    dom.canvas.classList.remove('dragging');
    pointerDownPos = null;
    if (wasTap && appState.highlightedDriverId) {
      setHighlightedDriver(null);
    }
  }
}

dom.canvas?.addEventListener('pointerup', handleCanvasPointerEnd);
dom.canvas?.addEventListener('pointercancel', handleCanvasPointerEnd);
dom.canvas?.addEventListener('pointerleave', (e) => {
  if (e.pointerType === 'mouse' && canvasPointers.has(e.pointerId)) {
    handleCanvasPointerEnd(e);
  }
});

dom.btnDismissRotate?.addEventListener('click', () => {
  appState.rotateBannerDismissed = true;
  dom.hudRotateBanner?.classList.add('hidden');
  try {
    window.localStorage?.setItem('monaco_rotate_dismissed', '1');
  } catch {
    // ignore storage errors
  }
  dom.btnDismissRotate.blur();
});

dom.btnMute.addEventListener('click', () => {
  const muted = audio.toggleMute();
  dom.iconSound.style.opacity = muted ? '0.45' : '1';
  dom.btnMute.blur();
});

dom.btnFullscreen.addEventListener('click', () => {
  toggleFullscreen();
  dom.btnFullscreen.blur();
});

dom.btnStartFullscreen.addEventListener('click', () => {
  toggleFullscreen();
  dom.btnStartFullscreen.blur();
});

function openDiagModal() {
  if (appState.diagOpen) return;
  appState.diagOpen = true;
  appState.diagPausedByUs = !engine.paused && appState.screen === 'playing';
  if (appState.diagPausedByUs) {
    engine.setPaused(true);
  }
  const report = engine.getDiagnosticLog();
  const sum = report.summary;
  const tile = (label, val, cls = '') =>
    `<div class="diag-stat ${cls}"><span class="kicker">${label}</span><strong>${val}</strong></div>`;
  dom.diagSummaryGrid.innerHTML = [
    tile('TELEPORTS', sum.teleportCount, sum.teleportCount > 0 ? 'bad' : ''),
    tile('RÜCKWÄRTS', sum.backwardStepCount, sum.backwardStepCount > 0 ? 'bad' : ''),
    tile('CLIPS (>1PX)', sum.severeClipCount, sum.severeClipCount > 0 ? 'bad' : sum.clipCount > 0 ? 'warn' : ''),
    tile('WINKEL-SNAP', sum.angleSnapCount, sum.angleSnapCount > 0 ? 'warn' : ''),
    tile('MAX JUMP', `${sum.maxJumpPx}px`, sum.maxJumpPx > 12 ? 'warn' : ''),
    tile('MIN DIST', sum.minPairDistPx === null ? '—' : `${sum.minPairDistPx}px`, sum.minPairDistPx !== null && sum.minPairDistPx < engine.carMinSepPx - 0.5 ? 'bad' : ''),
    tile('MAX CLIP', `${sum.worstClipDepthPx}px`, sum.worstClipDepthPx > 1.0 ? 'bad' : sum.worstClipDepthPx > 0.2 ? 'warn' : ''),
    tile('SUBSTEPS', sum.framesChecked, ''),
  ].join('');
  dom.diagJsonOutput.value = JSON.stringify(report, null, 2);
  dom.diagStatus.textContent = '';
  dom.diagOverlay.classList.remove('hidden');
}

function closeDiagModal() {
  if (!appState.diagOpen) return;
  appState.diagOpen = false;
  dom.diagOverlay.classList.add('hidden');
  if (appState.diagPausedByUs && appState.screen === 'playing') {
    engine.setPaused(false);
  }
  appState.diagPausedByUs = false;
}

dom.btnLogs.addEventListener('click', () => {
  openDiagModal();
  dom.btnLogs.blur();
});

dom.btnCloseDiag.addEventListener('click', () => {
  closeDiagModal();
  dom.btnCloseDiag.blur();
});

dom.btnCopyDiag.addEventListener('click', async () => {
  const text = dom.diagJsonOutput.value;
  let copied = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      copied = true;
    }
  } catch {
    copied = false;
  }
  if (!copied) {
    try {
      dom.diagJsonOutput.select();
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }
  }
  dom.diagStatus.textContent = copied
    ? 'In die Zwischenablage kopiert!'
    : 'Markiere den Text oben und kopiere ihn mit Strg+C / Cmd+C.';
  dom.btnCopyDiag.blur();
});

dom.btnDownloadDiag.addEventListener('click', () => {
  const text = dom.diagJsonOutput.value;
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${getActiveMap().id}-pit-wall-logs-${Math.round(engine.elapsedTimeSec)}s.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 500);
  dom.diagStatus.textContent = 'JSON-Log heruntergeladen!';
  dom.btnDownloadDiag.blur();
});

dom.btnPause.addEventListener('click', () => {
  if (appState.screen !== 'playing') return;
  closeDiagModal();
  engine.setPaused(true);
  setAppState('paused');
  dom.btnPause.blur();
});

dom.btnResume.addEventListener('click', () => {
  engine.setPaused(false);
  setAppState('playing');
  dom.btnResume.blur();
});

dom.btnRestartFromPause.addEventListener('click', () => {
  engine.setPaused(false);
  resetGameAndOpenStart(false);
  dom.btnRestartFromPause.blur();
});

dom.radioToggleBtn.addEventListener('click', () => {
  appState.radioOpen = !appState.radioOpen;
  dom.radioHistory.classList.toggle('hidden', !appState.radioOpen);
  dom.radioToggleBtn.setAttribute('aria-expanded', String(appState.radioOpen));
  dom.radioToggleBtn.blur();
});

wheelTargets.forEach((btn) => {
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    hitPitWheel(Number(btn.dataset.wheel));
  });
});

dom.btnPitTap.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  hitPitWheel(pitMinigame.wheelIndex);
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    if (appState.screen === 'title') {
      e.preventDefault();
      resetGameAndOpenStart(true);
    } else if (appState.screen === 'countdown') {
      e.preventDefault();
      handleLaunchTrigger();
    } else if (appState.screen === 'pitstop') {
      e.preventDefault();
      hitPitWheel(pitMinigame.wheelIndex);
    }
  } else if (e.code === 'Enter' && appState.screen === 'title') {
    e.preventDefault();
    resetGameAndOpenStart(true);
  } else if (e.code === 'KeyP' || e.code === 'Escape') {
    if (appState.diagOpen) {
      closeDiagModal();
    } else if (appState.screen === 'playing') {
      engine.setPaused(true);
      setAppState('paused');
    } else if (appState.screen === 'paused') {
      engine.setPaused(false);
      setAppState('playing');
    } else if (appState.screen === 'tutorial' || appState.screen === 'preview') {
      setAppState('title');
    } else if (appState.screen === 'countdown' && startMinigame.practiceMode) {
      clearStartTimers();
      startMinigame.practiceMode = false;
      setAppState('tutorial');
    } else if (appState.screen === 'pitstop' && pitMinigame.practiceMode) {
      pitMinigame.active = false;
      pitMinigame.completing = false;
      pitMinigame.practiceMode = false;
      setAppState('tutorial');
    }
  } else if (e.code === 'KeyC' && appState.screen === 'playing') {
    if (renderer.isFreeCamera()) {
      renderer.resetCameraToMode(renderer.getCameraMode());
    } else {
      renderer.toggleFollowPlayer();
    }
    updateCameraButtonUI();
  } else if (e.code === 'KeyF') {
    toggleFullscreen();
  }
});

// --- Haupt-Animationsloop (60 FPS, entkoppelte Simulation) ---
let lastFrameMs = performance.now();
function frameLoop(nowMs) {
  const rawDt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
  lastFrameMs = nowMs;

  if (appState.screen === 'playing' || (appState.screen === 'pitstop' && !pitMinigame.practiceMode)) {
    engine.update(rawDt);
  }

  if (appState.screen === 'pitstop') {
    updatePitMinigame(rawDt);
  }

  const snapshot = engine.getSnapshot();
  renderer.render(snapshot, rawDt);

  if (
    appState.screen === 'playing'
    || appState.screen === 'paused'
    || (appState.screen === 'pitstop' && !pitMinigame.practiceMode)
    || (appState.screen === 'countdown' && !startMinigame.practiceMode)
  ) {
    updateHud(snapshot, nowMs);
  }

  window.requestAnimationFrame(frameLoop);
}

// --- Boot (inkl. ?track=baku & ?autostart=1 Support) ---
const params = new URLSearchParams(window.location.search);
const requestedTrack = params.get('track');
if (requestedTrack && TRACK_MAPS[requestedTrack]) {
  selectTrack(requestedTrack);
} else {
  syncTrackUI(getActiveMap());
}
if (params.get('autostart') === '1') {
  engine.applyStartReaction(210);
  setAppState('playing');
} else {
  setAppState('title');
}
syncControlDeckUI(engine.getSnapshot());
window.requestAnimationFrame(frameLoop);
