// Pure JS (ESM) fallback & validation logic for Agility Timer AI API

const VALID_MODES = new Set(['free', 'timed', 'progressive', 'interval']);
const VALID_SOUNDS = new Set(['tone', 'voiceDirection']);

export function clamp(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function sanitizeTrainingConfig(raw = {}) {
  const mode = VALID_MODES.has(raw.mode) ? raw.mode : 'interval';
  const bpm = clamp(raw.bpm, 40, 500, 120);
  const directionCount = [2, 3, 4].includes(Number(raw.directionCount)) ? Number(raw.directionCount) : 4;
  let minBeatsToChange = clamp(raw.minBeatsToChange, 1, 16, 4);
  let maxBeatsToChange = clamp(raw.maxBeatsToChange, 1, 16, 8);
  if (maxBeatsToChange < minBeatsToChange) {
    maxBeatsToChange = minBeatsToChange;
  }
  const trainingDuration = clamp(raw.trainingDuration, 1, 60, 5);
  const intervalWorkSeconds = clamp(raw.intervalWorkSeconds, 5, 300, 30);
  const intervalRestSeconds = clamp(raw.intervalRestSeconds, 5, 120, 15);
  const intervalRounds = clamp(raw.intervalRounds, 1, 30, 5);
  const enableRandomBpm = Boolean(raw.enableRandomBpm);
  const randomBpmPercent = clamp(raw.randomBpmPercent, 5, 30, 10);
  const signalSoundType = VALID_SOUNDS.has(raw.signalSoundType) ? raw.signalSoundType : 'voiceDirection';

  return {
    mode,
    bpm,
    directionCount,
    minBeatsToChange,
    maxBeatsToChange,
    trainingDuration,
    intervalWorkSeconds,
    intervalRestSeconds,
    intervalRounds,
    enableRandomBpm,
    randomBpmPercent,
    signalSoundType,
  };
}

export function buildLocalFallbackPlan(input = {}) {
  const sport = String(input.sport || '综合敏捷').trim();
  const level = String(input.level || '进阶').trim();
  const durationMinutes = clamp(input.durationMinutes, 1, 60, 5);
  const goal = String(input.goal || '').trim();

  const levelOffset = level.includes('新手') || level.includes('初') ? -20
    : level.includes('专业') || level.includes('竞技') ? 25
    : 0;

  let base = {
    mode: 'interval',
    bpm: 120,
    directionCount: 4,
    minBeatsToChange: 4,
    maxBeatsToChange: 8,
    trainingDuration: durationMinutes,
    intervalWorkSeconds: 30,
    intervalRestSeconds: 15,
    intervalRounds: Math.max(3, Math.min(12, Math.round((durationMinutes * 60) / 45))),
    enableRandomBpm: false,
    randomBpmPercent: 10,
    signalSoundType: 'voiceDirection',
  };

  if (sport.includes('拳击') || sport.includes('格斗') || sport.includes('MMA')) {
    base = {
      ...base,
      mode: 'interval',
      bpm: 140 + levelOffset,
      directionCount: 4,
      minBeatsToChange: 3,
      maxBeatsToChange: 6,
      intervalWorkSeconds: 30,
      intervalRestSeconds: 15,
      intervalRounds: Math.max(3, Math.min(12, Math.round((durationMinutes * 60) / 45))),
      enableRandomBpm: levelOffset >= 0,
      randomBpmPercent: 10,
    };
  } else if (sport.includes('羽毛球') || sport.includes('网球')) {
    base = {
      ...base,
      mode: 'timed',
      bpm: 115 + levelOffset,
      directionCount: 4,
      minBeatsToChange: 4,
      maxBeatsToChange: 7,
      trainingDuration: durationMinutes,
    };
  } else if (sport.includes('篮球') || sport.includes('足球')) {
    base = {
      ...base,
      mode: 'interval',
      bpm: 125 + levelOffset,
      directionCount: 3,
      minBeatsToChange: 3,
      maxBeatsToChange: 7,
      intervalWorkSeconds: 30,
      intervalRestSeconds: 10,
      intervalRounds: Math.max(3, Math.min(12, Math.round((durationMinutes * 60) / 40))),
    };
  } else if (sport.includes('康复') || sport.includes('恢复')) {
    base = {
      ...base,
      mode: 'free',
      bpm: Math.max(55, 70 + Math.min(0, levelOffset)),
      directionCount: 2,
      minBeatsToChange: 6,
      maxBeatsToChange: 10,
      signalSoundType: 'tone',
    };
  } else if (sport.includes('折返') || sport.includes('冲刺') || sport.includes('田径')) {
    base = {
      ...base,
      mode: 'progressive',
      bpm: 135 + levelOffset,
      directionCount: 2,
      minBeatsToChange: 4,
      maxBeatsToChange: 8,
      signalSoundType: 'tone',
    };
  } else {
    base.bpm = 115 + levelOffset;
  }

  const config = sanitizeTrainingConfig(base);
  const title = `${sport} · ${level}敏捷方案`;
  const summary = goal
    ? `围绕「${goal}」定制的 ${config.bpm} BPM 反应训练，采用 ${config.directionCount} 方向随机变向。`
    : `针对${sport}（${level}）设计的 ${config.bpm} BPM 敏捷训练，兼顾步频节奏与反应变向。`;

  return {
    title,
    summary,
    config,
    tips: [
      '前 1 分钟保持重心微降、前脚掌着地，先跟稳节拍再提速变向。',
      `听到变向提示音后第一时间启动第一步，每 ${config.minBeatsToChange}–${config.maxBeatsToChange} 拍做好随时变向准备。`,
      '训练结束后放松小腿与踝关节，避免急停引发拉伤。',
    ],
    source: 'fallback',
  };
}

export function buildLocalFallbackReview(input = {}) {
  const durationSeconds = clamp(input.durationSeconds, 0, 7200, 60);
  const signalCount = clamp(input.signalCount, 0, 2000, 0);
  const avgBpm = clamp(input.avgBpm, 40, 500, 100);
  const directionCount = [2, 3, 4].includes(Number(input.directionCount)) ? Number(input.directionCount) : 2;
  const mode = VALID_MODES.has(input.mode) ? input.mode : 'free';

  const signalsPerMin = durationSeconds > 0 ? Math.round((signalCount / durationSeconds) * 60 * 10) / 10 : 0;
  const rating = durationSeconds >= 180 && avgBpm >= 120 ? '高强度表现'
    : durationSeconds >= 60 ? '稳健达标'
    : '热身起步';

  const nextBpm = Math.min(500, avgBpm + (durationSeconds >= 120 ? 10 : 5));
  const nextConfig = sanitizeTrainingConfig({
    mode,
    bpm: nextBpm,
    directionCount: directionCount < 4 && durationSeconds >= 120 ? directionCount + 1 : directionCount,
    minBeatsToChange: 3,
    maxBeatsToChange: 7,
    trainingDuration: Math.max(3, Math.min(15, Math.ceil(durationSeconds / 60) + 1)),
    intervalWorkSeconds: 30,
    intervalRestSeconds: 15,
    intervalRounds: 5,
    enableRandomBpm: avgBpm >= 120,
    randomBpmPercent: 10,
    signalSoundType: 'voiceDirection',
  });

  return {
    rating,
    summary: `本次完成 ${Math.floor(durationSeconds / 60)}分${durationSeconds % 60}秒训练，共响应 ${signalCount} 次变向（约 ${signalsPerMin} 次/分钟），平均节拍 ${avgBpm} BPM。`,
    highlights: [
      `保持了 ${avgBpm} BPM 的节奏输出，完成 ${signalCount} 次随机方向切换。`,
      directionCount >= 3 ? `多方向（${directionCount}向）变向有助于提升空间反应与重心控制。` : '基础方向变向节奏清晰，适合打牢第一步启动习惯。',
    ],
    suggestion: `下次可尝试将节拍提升至 ${nextConfig.bpm} BPM${nextConfig.enableRandomBpm ? '，并开启 ±10% 随机变速模拟实战节奏变化' : ''}。`,
    nextConfig,
    source: 'fallback',
  };
}
