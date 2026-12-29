import Taro from '@tarojs/taro';
import { TrainingRecord } from './historyUtils';

export type { TrainingRecord, HistorySummary } from './historyUtils';
export {
  summarizeHistory,
  formatRecordDate,
  formatDurationText,
} from './historyUtils';

const HISTORY_STORAGE_KEY = 'training_history_v1';
const MAX_RECORDS = 50;

export function loadHistory(): TrainingRecord[] {
  try {
    const raw = Taro.getStorageSync(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveTrainingRecord(record: Omit<TrainingRecord, 'id' | 'timestamp'>): TrainingRecord[] {
  const existing = loadHistory();
  const next: TrainingRecord = {
    ...record,
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
  };
  const updated = [next, ...existing].slice(0, MAX_RECORDS);
  try {
    Taro.setStorageSync(HISTORY_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    /* ignore storage quota errors */
  }
  return updated;
}

export function clearHistory(): void {
  try {
    Taro.removeStorageSync(HISTORY_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
