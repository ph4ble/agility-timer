import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UsageTracker } from './usageTracker.mjs';
import { generateAiPlan, generateAiReview, getAiSettings } from './aiClient.mjs';
import { buildLocalFallbackPlan, buildLocalFallbackReview } from './fallback.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');

// Load .env file if present (zero dependencies)
function loadDotEnv(envPath) {
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadDotEnv(path.join(__dirname, '.env'));

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

// Simple per-IP sliding window rate limiter (default 30 AI reqs / 10 min)
function createRateLimiter(maxReqs = 30, windowMs = 10 * 60 * 1000) {
  const hits = new Map();
  return (ip) => {
    const now = Date.now();
    const list = (hits.get(ip) || []).filter(ts => now - ts < windowMs);
    if (list.length >= maxReqs) {
      hits.set(ip, list);
      return false;
    }
    list.push(now);
    hits.set(ip, list);
    return true;
  };
}

function readJsonBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Platform',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function detectClient(req, body) {
  const raw = String(body?.client || req.headers['x-client-platform'] || 'unknown').toLowerCase();
  if (raw === 'weapp' || raw === 'android' || raw === 'web') return raw;
  return 'unknown';
}

export function createServer({ dataDir } = {}) {
  const resolvedDataDir = dataDir || process.env.DATA_DIR || path.join(__dirname, 'data');
  const tracker = new UsageTracker(resolvedDataDir);
  const allowRequest = createRateLimiter(
    Number(process.env.RATE_LIMIT_MAX || 30),
    Number(process.env.RATE_LIMIT_WINDOW_MS || 10 * 60 * 1000),
  );

  return http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Platform',
      });
      res.end();
      return;
    }

    // Health check
    if (req.method === 'GET' && pathname === '/api/health') {
      const settings = getAiSettings();
      sendJson(res, 200, {
        ok: true,
        service: 'agility-timer-ai',
        provider: settings.provider,
        model: settings.model,
        aiConfigured: Boolean(settings.apiKey),
        timestamp: new Date().toISOString(),
      });
      return;
    }

    // Usage stats (for cloud credit / open-source grant reporting)
    if (req.method === 'GET' && pathname === '/api/stats') {
      const settings = getAiSettings();
      sendJson(res, 200, {
        ok: true,
        provider: settings.provider,
        model: settings.model,
        ...tracker.getSummary(30),
      });
      return;
    }

    // AI Training Plan generator
    if (req.method === 'POST' && pathname === '/api/ai/plan') {
      const ip = String(req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
      let body = {};
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err.message });
        return;
      }

      const client = detectClient(req, body);
      const settings = getAiSettings();

      if (!allowRequest(ip)) {
        const fallback = buildLocalFallbackPlan(body);
        tracker.record({
          endpoint: 'plan',
          client,
          provider: settings.provider,
          model: 'rate-limit-fallback',
          status: 'fallback',
        });
        sendJson(res, 200, { ok: true, ...fallback, notice: '请求过于频繁，已使用本地模板方案' });
        return;
      }

      try {
        const result = await generateAiPlan(body);
        tracker.record({
          endpoint: 'plan',
          client,
          provider: result.meta.provider,
          model: result.meta.model,
          status: 'ai',
          ...result.meta.usage,
          latencyMs: result.meta.latencyMs,
        });
        sendJson(res, 200, { ok: true, ...result.data });
      } catch (err) {
        const fallback = buildLocalFallbackPlan(body);
        tracker.record({
          endpoint: 'plan',
          client,
          provider: settings.provider,
          model: settings.model,
          status: 'fallback',
        });
        sendJson(res, 200, {
          ok: true,
          ...fallback,
          notice: 'AI 服务暂不可用，已自动切换本地智能方案',
          debugReason: process.env.NODE_ENV === 'development' ? err.message : undefined,
        });
      }
      return;
    }

    // AI Post-Training Review
    if (req.method === 'POST' && pathname === '/api/ai/review') {
      const ip = String(req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
      let body = {};
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err.message });
        return;
      }

      const client = detectClient(req, body);
      const settings = getAiSettings();

      if (!allowRequest(ip)) {
        const fallback = buildLocalFallbackReview(body);
        tracker.record({
          endpoint: 'review',
          client,
          provider: settings.provider,
          model: 'rate-limit-fallback',
          status: 'fallback',
        });
        sendJson(res, 200, { ok: true, ...fallback, notice: '请求过于频繁，已使用本地复盘' });
        return;
      }

      try {
        const result = await generateAiReview(body);
        tracker.record({
          endpoint: 'review',
          client,
          provider: result.meta.provider,
          model: result.meta.model,
          status: 'ai',
          ...result.meta.usage,
          latencyMs: result.meta.latencyMs,
        });
        sendJson(res, 200, { ok: true, ...result.data });
      } catch (err) {
        const fallback = buildLocalFallbackReview(body);
        tracker.record({
          endpoint: 'review',
          client,
          provider: settings.provider,
          model: settings.model,
          status: 'fallback',
        });
        sendJson(res, 200, {
          ok: true,
          ...fallback,
          notice: 'AI 服务暂不可用，已自动切换本地复盘建议',
          debugReason: process.env.NODE_ENV === 'development' ? err.message : undefined,
        });
      }
      return;
    }

    // Static landing page files
    if (req.method === 'GET' || req.method === 'HEAD') {
      const relPath = pathname === '/' ? '/index.html' : pathname;
      const safePath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
      const filePath = path.join(PUBLIC_DIR, safePath);
      if (filePath.startsWith(PUBLIC_DIR) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=86400',
        });
        if (req.method === 'HEAD') {
          res.end();
        } else {
          fs.createReadStream(filePath).pipe(res);
        }
        return;
      }
    }

    sendJson(res, 404, { ok: false, error: 'Not found' });
  });
}

// Start server when run directly
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.SERVER_PORT || process.env.PORT || 3000);
  const host = process.env.HOST || '0.0.0.0';
  const server = createServer();
  server.listen(port, host, () => {
    const settings = getAiSettings();
    console.log(`[agility-timer-ai] listening on http://${host}:${port} (provider=${settings.provider}, model=${settings.model}, aiConfigured=${Boolean(settings.apiKey)})`);
  });
}
