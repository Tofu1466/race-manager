import test from 'node:test';
import assert from 'node:assert/strict';
import { monacoMap, buildTrackLookup } from './maps/monaco.js';
import { bakuMap } from './maps/baku.js';
import {
  CAR_COLLISION,
  RACE_PHASES,
  capsuleMinDistance,
  createRaceEngine,
  signedProgressDelta,
} from './engine.js';

function runAndAuditRace(
  map: any,
  options: Record<string, unknown>,
  simSeconds: number,
  rawDt = 1 / 60
) {
  const engine = createRaceEngine(map, options);
  engine.applyStartReaction(210);

  const steps = Math.round(simSeconds / rawDt);
  let pitRequested = false;

  for (let i = 0; i < steps; i++) {
    if (
      options.triggerPlayerPit &&
      !pitRequested &&
      engine.player &&
      engine.player.lap >= 3 &&
      !engine.player.inPitLane
    ) {
      pitRequested = true;
      engine.triggerPitCall('HARD');
    }
    engine.update(rawDt);
    if (engine.phase === RACE_PHASES.FINISHED) break;
  }

  return { engine, log: engine.getDiagnosticLog() };
}

test('capsuleMinDistance detects side-by-side, nose-to-tail, and rotated overlap correctly', () => {
  const minSep = CAR_COLLISION.circleRadiusPx * 2;
  // Side-by-side parallel: separated by 10.5 px -> clear
  assert.ok(capsuleMinDistance(0, 0, 0, 0, 10.5, 0) > minSep);
  // Side-by-side parallel: separated by 9.0 px -> overlap
  assert.ok(capsuleMinDistance(0, 0, 0, 0, 9.0, 0) < minSep);
  // Nose-to-tail collinear: separated by 19.0 px (> 2*4.3 + 10.0 = 18.6) -> clear
  assert.ok(capsuleMinDistance(0, 0, 0, 19.0, 0, 0) > minSep);
  // Nose-to-tail collinear: separated by 16.0 px -> overlap
  assert.ok(capsuleMinDistance(0, 0, 0, 16.0, 0, 0) < minSep);
  // Perpendicular cars crossing noses -> overlap
  assert.ok(capsuleMinDistance(0, 0, 0, 4.0, 4.0, Math.PI / 2) < minSep);
});

test('dry Monaco race at 1x has zero backward steps, zero teleports, and zero severe clips', () => {
  const { log } = runAndAuditRace(monacoMap, { seed: 42, startingCompound: 'MEDIUM', timeScale: 1 }, 120);
  assert.equal(log.summary.backwardStepCount, 0, `backward steps: ${JSON.stringify(log.events.slice(0, 5))}`);
  assert.equal(log.summary.teleportCount, 0, `teleports: ${JSON.stringify(log.events.slice(0, 5))}`);
  assert.equal(log.summary.severeClipCount, 0, `severe clips: ${JSON.stringify(log.events.slice(0, 5))}`);
  assert.ok((log.summary.minPairDistPx ?? 99) >= 9.4, `minPairDistPx too small: ${log.summary.minPairDistPx}`);
  assert.equal(log.summary.angleSnapCount, 0, `angle snaps: ${JSON.stringify(log.events.slice(0, 5))}`);
  assert.ok(log.summary.framesChecked > 1000);
});

test('rainy Monaco race at 4x with Safety Car and player pit stop stays collision- and teleport-free', () => {
  const { log } = runAndAuditRace(
    monacoMap,
    {
      seed: 77,
      startingCompound: 'SOFT',
      timeScale: 4,
      forceRainScenario: true,
      autoFinishPitStopDelaySec: 2.5,
      triggerPlayerPit: true,
    },
    70
  );
  assert.equal(log.summary.backwardStepCount, 0, `backward steps: ${JSON.stringify(log.events.slice(0, 5))}`);
  assert.equal(log.summary.teleportCount, 0, `teleports: ${JSON.stringify(log.events.slice(0, 5))}`);
  assert.equal(log.summary.severeClipCount, 0, `severe clips: ${JSON.stringify(log.events.slice(0, 5))}`);
  assert.ok((log.summary.minPairDistPx ?? 99) >= 9.4, `minPairDistPx too small: ${log.summary.minPairDistPx}`);
  assert.equal(log.summary.angleSnapCount, 0, `angle snaps: ${JSON.stringify(log.events.slice(0, 5))}`);
});

test('multi-seed stress check keeps active cars inside track barriers and never deadlocks', () => {
  for (const seed of [1, 19, 101]) {
    const { engine, log } = runAndAuditRace(
      monacoMap,
      { seed, startingCompound: 'MEDIUM', timeScale: 2 },
      90
    );
    assert.equal(log.summary.backwardStepCount, 0, `seed ${seed} backward step`);
    assert.equal(log.summary.teleportCount, 0, `seed ${seed} teleport`);
    assert.equal(log.summary.severeClipCount, 0, `seed ${seed} severe clip`);
    assert.ok((log.summary.minPairDistPx ?? 99) >= 9.4, `seed ${seed} minPairDistPx=${log.summary.minPairDistPx}`);
    assert.ok(engine.drivers, `seed ${seed} drivers missing`);
    for (const d of engine.drivers) {
      if (d.dnf || d.inPitLane) continue;
      assert.ok(
        Math.abs(d.lateralOffset) <= engine.maxTrackLateralPx + 1e-6,
        `seed ${seed} car ${d.code} exceeded track bounds: ${d.lateralOffset}`
      );
      assert.ok(
        d.totalDistance > 4.0,
        `seed ${seed} car ${d.code} stalled/deadlocked at dist=${d.totalDistance}`
      );
    }
    // Check signedProgressDelta sanity
    assert.ok(Math.abs(signedProgressDelta(0.99, 0.01) - 0.02) < 1e-9);
  }
});

test('Baku geometry sanity: 2 DRS zones, left pit lane, clear asphalt & safe buildings/trees', () => {
  assert.equal(bakuMap.id, 'baku');
  assert.equal(bakuMap.shortName, 'BAK');
  assert.equal(bakuMap.pitSide, 'left');
  assert.equal(bakuMap.drsZones.length, 2);
  assert.equal(bakuMap.tunnelRange, null);
  assert.ok(bakuMap.pitEntryProgress > 0.85 && bakuMap.pitEntryProgress < 1.0);
  assert.ok(bakuMap.pitExitProgress > 0.04 && bakuMap.pitExitProgress < 0.16);

  const trackLookup = buildTrackLookup(bakuMap.trackPoints, true, 24, 0.5);
  const trackHalfW = bakuMap.trackWidth * 0.5;

  // Ensure no non-pit building center falls inside the racing asphalt
  for (const b of bakuMap.buildings) {
    if (b.type === 'pit_building') continue;
    const nearest = trackLookup.findNearestProgress(b.x, b.y);
    assert.ok(
      nearest.distance > trackHalfW + 8,
      `Building "${b.label ?? b.type}" at (${b.x},${b.y}) is too close to track (${nearest.distance.toFixed(1)}px)`
    );
  }

  // Ensure no tree falls inside track asphalt
  for (const t of bakuMap.trees) {
    const nearest = trackLookup.findNearestProgress(t.x, t.y);
    assert.ok(
      nearest.distance > trackHalfW + 4,
      `Tree at (${t.x},${t.y}) is too close to track (${nearest.distance.toFixed(1)}px)`
    );
  }
});

test('dry Baku race at 1x has zero backward steps, zero teleports, and zero severe clips', () => {
  const { engine, log } = runAndAuditRace(bakuMap, { seed: 42, startingCompound: 'MEDIUM', timeScale: 1 }, 120);
  assert.equal(log.summary.backwardStepCount, 0, `backward steps: ${JSON.stringify(log.events.slice(0, 5))}`);
  assert.equal(log.summary.teleportCount, 0, `teleports: ${JSON.stringify(log.events.slice(0, 5))}`);
  assert.equal(log.summary.severeClipCount, 0, `severe clips: ${JSON.stringify(log.events.slice(0, 5))}`);
  assert.ok((log.summary.minPairDistPx ?? 99) >= 9.4, `minPairDistPx too small: ${log.summary.minPairDistPx}`);
  assert.equal(log.summary.angleSnapCount, 0, `angle snaps: ${JSON.stringify(log.events.slice(0, 5))}`);
  assert.ok(log.summary.framesChecked > 1000);
  assert.ok(engine.drivers && engine.drivers.some((d: any) => d.lap >= 4), 'Expected cars to complete multiple laps in Baku');
});

test('rainy Baku race at 4x with Safety Car and left-side pit stop stays collision- and teleport-free', () => {
  const { engine, log } = runAndAuditRace(
    bakuMap,
    {
      seed: 77,
      startingCompound: 'SOFT',
      timeScale: 4,
      forceRainScenario: true,
      autoFinishPitStopDelaySec: 2.5,
      triggerPlayerPit: true,
    },
    80
  );
  assert.equal(log.summary.backwardStepCount, 0, `backward steps: ${JSON.stringify(log.events.slice(0, 5))}`);
  assert.equal(log.summary.teleportCount, 0, `teleports: ${JSON.stringify(log.events.slice(0, 5))}`);
  assert.equal(log.summary.severeClipCount, 0, `severe clips: ${JSON.stringify(log.events.slice(0, 5))}`);
  assert.ok((log.summary.minPairDistPx ?? 99) >= 9.4, `minPairDistPx too small: ${log.summary.minPairDistPx}`);
  assert.equal(log.summary.angleSnapCount, 0, `angle snaps: ${JSON.stringify(log.events.slice(0, 5))}`);
  assert.ok((engine.player?.pitStops ?? 0) >= 1, 'Expected player to complete at least 1 Baku pit stop');
});

test('Baku multi-seed stress check keeps active cars inside track barriers and never deadlocks', () => {
  for (const seed of [3, 27, 88]) {
    const { engine, log } = runAndAuditRace(
      bakuMap,
      { seed, startingCompound: 'MEDIUM', timeScale: 2 },
      90
    );
    assert.equal(log.summary.backwardStepCount, 0, `Baku seed ${seed} backward step`);
    assert.equal(log.summary.teleportCount, 0, `Baku seed ${seed} teleport`);
    assert.equal(log.summary.severeClipCount, 0, `Baku seed ${seed} severe clip`);
    assert.ok((log.summary.minPairDistPx ?? 99) >= 9.4, `Baku seed ${seed} minPairDistPx=${log.summary.minPairDistPx}`);
    assert.ok(engine.drivers, `Baku seed ${seed} drivers missing`);
    for (const d of engine.drivers) {
      if (d.dnf || d.inPitLane) continue;
      assert.ok(
        Math.abs(d.lateralOffset) <= engine.maxTrackLateralPx + 1e-6,
        `Baku seed ${seed} car ${d.code} exceeded track bounds: ${d.lateralOffset}`
      );
      assert.ok(
        d.totalDistance > 4.0,
        `Baku seed ${seed} car ${d.code} stalled/deadlocked at dist=${d.totalDistance}`
      );
    }
  }
});
