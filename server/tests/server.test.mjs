import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../server.mjs';
import { sanitizeTrainingConfig } from '../fallback.mjs';

test('sanitizeTrainingConfig clamps extreme values and keeps min <= max', () => {
  const cfg = sanitizeTrainingConfig({
    mode: 'invalid',
    bpm: 9999,
    directionCount: 9,
    minBeatsToChange: 12,
    maxBeatsToChange: 4,
    randomBpmPercent: 200,
  });
  assert.equal(cfg.mode, 'interval');
  assert.equal(cfg.bpm, 500);
  assert.equal(cfg.directionCount, 4);
  assert.equal(cfg.minBeatsToChange, 12);
  assert.equal(cfg.maxBeatsToChange, 12);
  assert.equal(cfg.randomBpmPercent, 30);
});

test('HTTP server serves landing page, AI plan/review with fallback, and persists usage stats', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agility-server-test-'));
  const prevKey = process.env.AI_API_KEY;
  delete process.env.AI_API_KEY;

  const server = createServer({ dataDir: tmpDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Landing page HTML
    const homeRes = await fetch(`${base}/`);
    assert.equal(homeRes.status, 200);
    const html = await homeRes.text();
    assert.ok(html.includes('Agility Timer'));
    assert.ok(html.includes('AI 训练方案'));

    // 2. Health endpoint
    const healthRes = await fetch(`${base}/api/health`);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.service, 'agility-timer-ai');

    // 3. Plan endpoint (offline fallback when AI_API_KEY unset)
    const planRes = await fetch(`${base}/api/ai/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client: 'weapp',
        sport: '拳击步法',
        level: '竞技',
        durationMinutes: 6,
        goal: '提高闪避步频',
      }),
    });
    const plan = await planRes.json();
    assert.equal(plan.ok, true);
    assert.equal(plan.source, 'fallback');
    assert.ok(plan.config.bpm >= 40 && plan.config.bpm <= 500);
    assert.equal(plan.config.directionCount, 4);

    // 4. Review endpoint
    const reviewRes = await fetch(`${base}/api/ai/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client: 'android',
        mode: 'interval',
        durationSeconds: 180,
        signalCount: 28,
        avgBpm: 140,
        directionCount: 4,
      }),
    });
    const review = await reviewRes.json();
    assert.equal(review.ok, true);
    assert.ok(review.summary.includes('28'));
    assert.ok(review.nextConfig.bpm >= 140);

    // 5. Usage stats persisted
    const statsRes = await fetch(`${base}/api/stats`);
    const stats = await statsRes.json();
    assert.equal(stats.ok, true);
    assert.equal(stats.totalCalls, 2);
    assert.equal(stats.todayCalls, 2);
    assert.equal(stats.byEndpoint.plan, 1);
    assert.equal(stats.byEndpoint.review, 1);
    assert.equal(stats.byClient.weapp, 1);
    assert.equal(stats.byClient.android, 1);
    assert.ok(fs.existsSync(path.join(tmpDir, 'usage.json')));
  } finally {
    if (prevKey !== undefined) process.env.AI_API_KEY = prevKey;
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
