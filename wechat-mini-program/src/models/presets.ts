import { SignalSoundType, TrainingConfig, TrainingMode } from './config';

export interface SportPreset {
  id: string;
  name: string;
  subtitle: string;
  patch: Partial<TrainingConfig>;
}

export const SPORT_PRESETS: SportPreset[] = [
  {
    id: 'boxing',
    name: '拳击步法',
    subtitle: '140 BPM · 间歇',
    patch: {
      mode: TrainingMode.interval,
      bpm: 140,
      directionCount: 4,
      minBeatsToChange: 3,
      maxBeatsToChange: 6,
      intervalWorkSeconds: 30,
      intervalRestSeconds: 15,
      intervalRounds: 6,
      enableRandomBpm: true,
      randomBpmPercent: 10,
      signalSoundType: SignalSoundType.voiceDirection,
    },
  },
  {
    id: 'badminton',
    name: '羽毛球',
    subtitle: '110 BPM · 5分钟',
    patch: {
      mode: TrainingMode.timed,
      bpm: 110,
      trainingDuration: 5,
      directionCount: 4,
      minBeatsToChange: 4,
      maxBeatsToChange: 8,
      enableRandomBpm: false,
      signalSoundType: SignalSoundType.voiceDirection,
    },
  },
  {
    id: 'basketball',
    name: '篮球滑步',
    subtitle: '120 BPM · 前左右',
    patch: {
      mode: TrainingMode.interval,
      bpm: 120,
      directionCount: 3,
      minBeatsToChange: 3,
      maxBeatsToChange: 7,
      intervalWorkSeconds: 30,
      intervalRestSeconds: 10,
      intervalRounds: 5,
      enableRandomBpm: false,
      signalSoundType: SignalSoundType.tone,
    },
  },
  {
    id: 'sprint',
    name: '折返递增',
    subtitle: '150 BPM · 渐进',
    patch: {
      mode: TrainingMode.progressive,
      bpm: 150,
      directionCount: 2,
      minBeatsToChange: 4,
      maxBeatsToChange: 8,
      enableRandomBpm: false,
      signalSoundType: SignalSoundType.tone,
    },
  },
  {
    id: 'rehab',
    name: '康复步态',
    subtitle: '65 BPM · 低强度',
    patch: {
      mode: TrainingMode.free,
      bpm: 65,
      directionCount: 2,
      minBeatsToChange: 6,
      maxBeatsToChange: 10,
      enableRandomBpm: false,
      signalSoundType: SignalSoundType.tone,
    },
  },
];

export function matchPresetId(config: TrainingConfig): string | null {
  for (const preset of SPORT_PRESETS) {
    const matches = (Object.keys(preset.patch) as (keyof TrainingConfig)[]).every(
      key => config[key] === preset.patch[key],
    );
    if (matches) return preset.id;
  }
  return null;
}
