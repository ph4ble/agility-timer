import {
  DEFAULT_CONFIG,
  SignalSoundType,
  TrainingConfig,
  TrainingMode,
} from '../models/config';

export interface AiPlanRequest {
  sport: string;
  level: string;
  durationMinutes: number;
  goal?: string;
}

export interface AiPlanResult {
  title: string;
  summary: string;
  config: TrainingConfig;
  tips: string[];
  source: 'ai' | 'fallback';
  model?: string;
  notice?: string;
}

export interface AiReviewRequest {
  mode: TrainingMode;
  durationSeconds: number;
  signalCount: number;
  avgBpm: number;
  directionCount: number;
  enableRandomBpm: boolean;
}

export interface AiReviewResult {
  rating: string;
  summary: string;
  highlights: string[];
  suggestion: string;
  nextConfig: TrainingConfig;
  source: 'ai' | 'fallback';
  model?: string;
  notice?: string;
}

const VALID_MODES = new Set<string>(Object.values(TrainingMode));
const VALID_SOUNDS = new Set<string>(Object.values(SignalSoundType));

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function sanitizeAiConfig(raw: Partial<TrainingConfig> | undefined, base: TrainingConfig = DEFAULT_CONFIG): TrainingConfig {
  const r = raw || {};
  const mode = VALID_MODES.has(String(r.mode)) ? (r.mode as TrainingMode) : base.mode;
  const bpm = clampInt(r.bpm, 40, 500, base.bpm);
  const directionCount = [2, 3, 4].includes(Number(r.directionCount)) ? Number(r.directionCount) : base.directionCount;
  const minBeatsToChange = clampInt(r.minBeatsToChange, 1, 16, base.minBeatsToChange);
  const maxBeatsToChange = Math.max(minBeatsToChange, clampInt(r.maxBeatsToChange, 1, 16, base.maxBeatsToChange));
  const trainingDuration = clampInt(r.trainingDuration, 1, 60, base.trainingDuration);
  const intervalWorkSeconds = clampInt(r.intervalWorkSeconds, 5, 300, base.intervalWorkSeconds);
  const intervalRestSeconds = clampInt(r.intervalRestSeconds, 5, 120, base.intervalRestSeconds);
  const intervalRounds = clampInt(r.intervalRounds, 1, 30, base.intervalRounds);
  const enableRandomBpm = typeof r.enableRandomBpm === 'boolean' ? r.enableRandomBpm : base.enableRandomBpm;
  const randomBpmPercent = clampInt(r.randomBpmPercent, 5, 30, base.randomBpmPercent);
  const signalSoundType = VALID_SOUNDS.has(String(r.signalSoundType))
    ? (r.signalSoundType as SignalSoundType)
    : base.signalSoundType;

  return {
    ...base,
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

export function buildLocalPlan(req: AiPlanRequest, base: TrainingConfig = DEFAULT_CONFIG): AiPlanResult {
  const sport = (req.sport || '综合敏捷').trim();
  const level = (req.level || '进阶').trim();
  const durationMinutes = clampInt(req.durationMinutes, 1, 60, 5);
  const goal = (req.goal || '').trim();

  const levelOffset = level.includes('新手') ? -20 : level.includes('竞技') ? 25 : 0;

  let patch: Partial<TrainingConfig> = {
    mode: TrainingMode.interval,
    bpm: 120 + levelOffset,
    directionCount: 4,
    minBeatsToChange: 4,
    maxBeatsToChange: 8,
    trainingDuration: durationMinutes,
    intervalWorkSeconds: 30,
    intervalRestSeconds: 15,
    intervalRounds: Math.max(3, Math.min(12, Math.round((durationMinutes * 60) / 45))),
    enableRandomBpm: false,
    randomBpmPercent: 10,
    signalSoundType: SignalSoundType.voiceDirection,
  };

  if (sport.includes('拳击') || sport.includes('格斗')) {
    patch = {
      ...patch,
      mode: TrainingMode.interval,
      bpm: 140 + levelOffset,
      directionCount: 4,
      minBeatsToChange: 3,
      maxBeatsToChange: 6,
      enableRandomBpm: levelOffset >= 0,
    };
  } else if (sport.includes('羽毛球') || sport.includes('网球')) {
    patch = {
      ...patch,
      mode: TrainingMode.timed,
      bpm: 115 + levelOffset,
      directionCount: 4,
      minBeatsToChange: 4,
      maxBeatsToChange: 7,
      trainingDuration: durationMinutes,
    };
  } else if (sport.includes('篮球') || sport.includes('足球')) {
    patch = {
      ...patch,
      mode: TrainingMode.interval,
      bpm: 125 + levelOffset,
      directionCount: 3,
      minBeatsToChange: 3,
      maxBeatsToChange: 7,
      intervalRestSeconds: 10,
    };
  } else if (sport.includes('康复')) {
    patch = {
      ...patch,
      mode: TrainingMode.free,
      bpm: Math.max(55, 70 + Math.min(0, levelOffset)),
      directionCount: 2,
      minBeatsToChange: 6,
      maxBeatsToChange: 10,
      signalSoundType: SignalSoundType.tone,
    };
  } else if (sport.includes('折返') || sport.includes('冲刺')) {
    patch = {
      ...patch,
      mode: TrainingMode.progressive,
      bpm: 135 + levelOffset,
      directionCount: 2,
      minBeatsToChange: 4,
      maxBeatsToChange: 8,
      signalSoundType: SignalSoundType.tone,
    };
  }

  const config = sanitizeAiConfig(patch, base);
  return {
    title: `${sport} · ${level}方案`,
    summary: goal
      ? `围绕「${goal}」生成的 ${config.bpm} BPM 方案，${config.directionCount} 方向随机变向。`
      : `针对${sport}（${level}）定制的 ${config.bpm} BPM 敏捷训练，兼顾步频与反应变向。`,
    config,
    tips: [
      '前脚掌着地保持重心微降，先稳住节拍再加速变向。',
      `每 ${config.minBeatsToChange}–${config.maxBeatsToChange} 拍随时准备第一步爆发启动。`,
      '训练后及时拉伸小腿与踝关节。',
    ],
    source: 'fallback',
    notice: '当前使用本地智能模板（离线兜底）',
  };
}

export function buildLocalReview(req: AiReviewRequest, base: TrainingConfig = DEFAULT_CONFIG): AiReviewResult {
  const durationSeconds = Math.max(0, Math.floor(req.durationSeconds));
  const signalCount = Math.max(0, Math.floor(req.signalCount));
  const avgBpm = clampInt(req.avgBpm, 40, 500, 100);
  const perMin = durationSeconds > 0 ? Math.round((signalCount / durationSeconds) * 60 * 10) / 10 : 0;

  const rating = durationSeconds >= 180 && avgBpm >= 120
    ? '高强度表现'
    : durationSeconds >= 60
      ? '稳健达标'
      : '热身起步';

  const nextBpm = Math.min(500, avgBpm + (durationSeconds >= 120 ? 10 : 5));
  const nextConfig = sanitizeAiConfig({
    mode: req.mode,
    bpm: nextBpm,
    directionCount: req.directionCount < 4 && durationSeconds >= 120 ? req.directionCount + 1 : req.directionCount,
    enableRandomBpm: avgBpm >= 120,
    randomBpmPercent: 10,
  }, base);

  return {
    rating,
    summary: `本次完成 ${Math.floor(durationSeconds / 60)}分${durationSeconds % 60}秒训练，变向 ${signalCount} 次（约 ${perMin} 次/分），平均 ${avgBpm} BPM。`,
    highlights: [
      `保持了 ${avgBpm} BPM 的节奏输出，响应 ${signalCount} 次随机信号。`,
      req.directionCount >= 3 ? `多方向（${req.directionCount}向）变向有效刺激空间反应。` : '基础方向切换节奏清晰，适合巩固启动步。',
    ],
    suggestion: `下次可尝试提升至 ${nextConfig.bpm} BPM${nextConfig.enableRandomBpm ? ' 并开启随机变速模拟实战' : ''}。`,
    nextConfig,
    source: 'fallback',
    notice: '离线本地复盘',
  };
}
