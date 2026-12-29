import fs from 'node:fs';
import path from 'node:path';

function getBeijingDateKey(date = new Date()) {
  const utcMs = date.getTime() + date.getTimezoneOffset() * 60000;
  const bj = new Date(utcMs + 8 * 3600000);
  const y = bj.getFullYear();
  const m = String(bj.getMonth() + 1).padStart(2, '0');
  const d = String(bj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export class UsageTracker {
  constructor(dataDir) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.filePath = path.join(dataDir, 'usage.json');
    this.store = this.load();
  }

  createEmptyStore() {
    return {
      startedAt: new Date().toISOString(),
      totalCalls: 0,
      totalAiCalls: 0,
      totalFallbackCalls: 0,
      totalTokens: 0,
      byEndpoint: {},
      byClient: {},
      daily: {},
    };
  }

  load() {
    try {
      if (!fs.existsSync(this.filePath)) return this.createEmptyStore();
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      return { ...this.createEmptyStore(), ...parsed };
    } catch {
      return this.createEmptyStore();
    }
  }

  save() {
    try {
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.store, null, 2), 'utf8');
      fs.renameSync(tmp, this.filePath);
    } catch {
      /* ignore disk write failures so API never crashes */
    }
  }

  record(entry) {
    const day = getBeijingDateKey();
    if (!this.store.daily[day]) {
      this.store.daily[day] = {
        calls: 0,
        aiCalls: 0,
        fallbackCalls: 0,
        tokens: 0,
        byEndpoint: {},
        byClient: {},
      };
    }

    const bucket = this.store.daily[day];
    const tokens = Number(entry.totalTokens || 0);

    this.store.totalCalls++;
    bucket.calls++;

    if (entry.status === 'ai') {
      this.store.totalAiCalls++;
      bucket.aiCalls++;
    } else {
      this.store.totalFallbackCalls++;
      bucket.fallbackCalls++;
    }

    this.store.totalTokens += tokens;
    bucket.tokens += tokens;

    const ep = entry.endpoint || 'unknown';
    const cl = entry.client || 'unknown';
    this.store.byEndpoint[ep] = (this.store.byEndpoint[ep] || 0) + 1;
    bucket.byEndpoint[ep] = (bucket.byEndpoint[ep] || 0) + 1;

    this.store.byClient[cl] = (this.store.byClient[cl] || 0) + 1;
    bucket.byClient[cl] = (bucket.byClient[cl] || 0) + 1;

    this.save();
  }

  getSummary(days = 14) {
    const today = getBeijingDateKey();
    const sortedDays = Object.keys(this.store.daily).sort().slice(-days);
    const recentDaily = {};
    for (const d of sortedDays) {
      recentDaily[d] = this.store.daily[d];
    }
    return {
      startedAt: this.store.startedAt,
      today,
      todayCalls: this.store.daily[today]?.calls || 0,
      todayAiCalls: this.store.daily[today]?.aiCalls || 0,
      todayTokens: this.store.daily[today]?.tokens || 0,
      totalCalls: this.store.totalCalls,
      totalAiCalls: this.store.totalAiCalls,
      totalFallbackCalls: this.store.totalFallbackCalls,
      totalTokens: this.store.totalTokens,
      byEndpoint: this.store.byEndpoint,
      byClient: this.store.byClient,
      daily: recentDaily,
    };
  }
}
