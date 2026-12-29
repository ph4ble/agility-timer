import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_CONFIG,
  Direction,
  DirectionSignalType,
  TrainingMode,
  TrainingPhase,
  getActiveDirections,
} from '../src/models/config';
import { SPORT_PRESETS, matchPresetId } from '../src/models/presets';
import { summarizeHistory, formatDurationText, TrainingRecord } from '../src/models/historyUtils';
import { buildLocalPlan, buildLocalReview, sanitizeAiConfig } from '../src/services/aiFallback';
import { Metronome } from '../src/engines/metronome';
import { TrainingEngine, TrainingState } from '../src/engines/trainingEngine';
import * as Tone from '../src/engines/toneGenerator';

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

test('Metronome fires immediately and updates interval dynamically while running', async () => {
  const m = new Metronome();
  const beats: number[] = [];
  m.configure(120, 4);
  m.onBeat(e => beats.push(e.beatNumber));
  m.start();

  await sleep(30);
  assert.ok(beats.length >= 1, 'Expected first beat immediately');
  assert.equal(beats[0], 1);

  // Dynamically speed up to 60ms interval while running
  m.configure(60, 4);
  assert.equal(m.currentIntervalMs, 60);
  const countBefore = beats.length;
  await sleep(210);
  const delta = beats.length - countBefore;
  m.stop();

  assert.ok(delta >= 2, `Expected at least 2 beats in 210ms at 60ms interval, got ${delta}`);

  const stoppedCount = beats.length;
  await sleep(120);
  assert.equal(beats.length, stoppedCount, 'Expected no beats after stop()');
});

test('TrainingEngine.dispose() during count-in aborts cleanly without zombie running phase', async () => {
  const engine = new TrainingEngine({
    ...DEFAULT_CONFIG,
    bpm: 300, // 200ms per beat
  });
  const phases: TrainingPhase[] = [];
  engine.on({
    state: s => phases.push(s.phase),
  });

  const startPromise = engine.start();
  await sleep(150);
  engine.dispose();
  await startPromise;
  await sleep(300);

  assert.ok(phases.includes(TrainingPhase.countIn));
  assert.ok(
    !phases.includes(TrainingPhase.running),
    `Engine should not enter running after dispose(), phases=${phases.join(',')}`,
  );
});

test('TrainingEngine.adjustBpm clamps to [40, 500] and updates state', async () => {
  const engine = new TrainingEngine({
    ...DEFAULT_CONFIG,
    bpm: 498,
  });
  let latest: TrainingState | null = null;
  engine.on({ state: s => { latest = s; } });

  const p = engine.start();
  await sleep(10);
  engine.adjustBpm(10);
  assert.equal(engine.getCurrentBpm(), 500);
  assert.equal(latest?.currentBpm, 500);

  engine.adjustBpm(-600);
  assert.equal(engine.getCurrentBpm(), 40);
  assert.equal(latest?.currentBpm, 40);

  engine.dispose();
  await p;
});

test('TrainingEngine interval mode resets elapsedSeconds before emitting rest phase', async () => {
  const engine = new TrainingEngine({
    ...DEFAULT_CONFIG,
    mode: TrainingMode.interval,
    bpm: 500, // 120ms count-in beat -> ~480ms total count-in
    intervalWorkSeconds: 1,
    intervalRestSeconds: 2,
    intervalRounds: 2,
  });
  const restStates: TrainingState[] = [];
  engine.on({
    state: s => {
      if (s.phase === TrainingPhase.rest) {
        restStates.push(s);
      }
    },
  });

  const p = engine.start();
  await sleep(1800);
  engine.dispose();
  await p;

  assert.ok(restStates.length >= 1, 'Expected engine to enter rest phase');
  assert.equal(
    restStates[0].elapsedSeconds,
    0,
    'First emitted rest state must already have elapsedSeconds === 0',
  );
});

test('ToneGenerator produces valid RIFF/WAVE headers for all tones', () => {
  const buffers: ArrayBuffer[] = [
    Tone.tickWav(),
    Tone.countIn3Wav(),
    Tone.countIn2Wav(),
    Tone.countIn1Wav(),
    Tone.countInStartWav(),
    Tone.countdownWarningWav(),
    Tone.countdownFinalWav(),
    Tone.endBellWav(),
    ...Object.values(DirectionSignalType).map(t => Tone.signalWav(t)),
  ];

  for (const buf of buffers) {
    assert.ok(buf.byteLength > 44, 'WAV buffer must have header + audio data');
    const header = Buffer.from(buf, 0, 12).toString('ascii');
    assert.equal(header.slice(0, 4), 'RIFF');
    assert.equal(header.slice(8, 12), 'WAVE');
  }
});

test('Sport presets matchPresetId and getActiveDirections work accurately', () => {
  assert.deepEqual(getActiveDirections(2), [Direction.forward, Direction.backward]);
  assert.deepEqual(getActiveDirections(3), [Direction.forward, Direction.left, Direction.right]);
  assert.deepEqual(getActiveDirections(4), [Direction.forward, Direction.backward, Direction.left, Direction.right]);

  for (const preset of SPORT_PRESETS) {
    const cfg = { ...DEFAULT_CONFIG, ...preset.patch };
    assert.equal(matchPresetId(cfg), preset.id);
  }
});

test('History summary and duration formatting', () => {
  const records: TrainingRecord[] = [
    { id: '1', timestamp: 1, mode: TrainingMode.free, durationSeconds: 95, signalCount: 12, avgBpm: 110, directionCount: 2 },
    { id: '2', timestamp: 2, mode: TrainingMode.interval, durationSeconds: 180, signalCount: 30, avgBpm: 140, directionCount: 4 },
  ];
  const summary = summarizeHistory(records);
  assert.deepEqual(summary, {
    totalSessions: 2,
    totalDurationSeconds: 275,
    totalSignals: 42,
  });
  assert.equal(formatDurationText(45), '45秒');
  assert.equal(formatDurationText(120), '2分');
  assert.equal(formatDurationText(125), '2分5秒');
  assert.equal(formatDurationText(3665), '1时1分');
});

test('AI fallback plan, review, and config sanitization work offline', () => {
  const sanitized = sanitizeAiConfig({
    bpm: 999,
    minBeatsToChange: 10,
    maxBeatsToChange: 3,
    directionCount: 99,
  });
  assert.equal(sanitized.bpm, 500);
  assert.equal(sanitized.minBeatsToChange, 10);
  assert.equal(sanitized.maxBeatsToChange, 10);
  assert.equal(sanitized.directionCount, DEFAULT_CONFIG.directionCount);

  const plan = buildLocalPlan({ sport: '拳击步法', level: '竞技', durationMinutes: 5 });
  assert.equal(plan.source, 'fallback');
  assert.equal(plan.config.directionCount, 4);
  assert.ok(plan.config.bpm >= 140);

  const review = buildLocalReview({
    mode: TrainingMode.interval,
    durationSeconds: 180,
    signalCount: 25,
    avgBpm: 130,
    directionCount: 4,
    enableRandomBpm: false,
  });
  assert.equal(review.source, 'fallback');
  assert.ok(review.nextConfig.bpm > 130);
});
