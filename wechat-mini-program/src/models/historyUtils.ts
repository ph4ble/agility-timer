import { TrainingMode } from './config';

export interface TrainingRecord {
  id: string;
  timestamp: number;
  mode: TrainingMode;
  durationSeconds: number;
  signalCount: number;
  avgBpm: number;
  directionCount: number;
}

export interface HistorySummary {
  totalSessions: number;
  totalDurationSeconds: number;
  totalSignals: number;
}

export function summarizeHistory(records: TrainingRecord[]): HistorySummary {
  return records.reduce<HistorySummary>(
    (acc, r) => ({
      totalSessions: acc.totalSessions + 1,
      totalDurationSeconds: acc.totalDurationSeconds + Math.max(0, r.durationSeconds),
      totalSignals: acc.totalSignals + Math.max(0, r.signalCount),
    }),
    { totalSessions: 0, totalDurationSeconds: 0, totalSignals: 0 },
  );
}

export function formatRecordDate(timestamp: number): string {
  const d = new Date(timestamp);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${m}-${day} ${h}:${min}`;
}

export function formatDurationText(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours}时${mins}分`;
  }
  if (mins > 0) {
    return `${mins}分${secs > 0 ? `${secs}秒` : ''}`;
  }
  return `${secs}秒`;
}
