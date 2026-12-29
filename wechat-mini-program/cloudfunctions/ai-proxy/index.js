const https = require('https');
const http = require('http');

const DEFAULT_BACKEND_URL = 'https://agility.ph4ble.top';
const ALLOWED_ACTIONS = new Set(['plan', 'review']);

function postJson(urlStr, bodyObj, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const transport = url.protocol === 'http:' ? http : https;
    const payload = Buffer.from(JSON.stringify(bodyObj), 'utf8');

    const req = transport.request(
      {
        hostname: url.hostname,
        port: url.port || (url.protocol === 'http:' ? 80 : 443),
        path: url.pathname + url.search,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': payload.length,
          'X-Client-Platform': 'weapp',
        },
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          try {
            const parsed = JSON.parse(text);
            resolve({ statusCode: res.statusCode, data: parsed });
          } catch {
            reject(new Error(`Invalid JSON response (HTTP ${res.statusCode})`));
          }
        });
      },
    );

    req.on('timeout', () => {
      req.destroy(new Error('Backend request timeout'));
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

exports.main = async (event = {}) => {
  const action = String(event.action || '').trim();
  if (!ALLOWED_ACTIONS.has(action)) {
    return { ok: false, error: `Unsupported action: ${action}` };
  }

  const baseUrl = String(process.env.BACKEND_URL || DEFAULT_BACKEND_URL).replace(/\/+$/, '');
  const payload = Object.assign({}, event.payload || {}, { client: 'weapp' });

  try {
    const { statusCode, data } = await postJson(`${baseUrl}/api/ai/${action}`, payload, 15000);
    if (statusCode >= 200 && statusCode < 300 && data && data.ok) {
      return data;
    }
    return { ok: false, error: (data && data.error) || `Backend HTTP ${statusCode}` };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'Proxy request failed' };
  }
};
