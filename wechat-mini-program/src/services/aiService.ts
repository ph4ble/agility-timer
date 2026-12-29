import Taro from '@tarojs/taro';
import { DEFAULT_CONFIG, TrainingConfig } from '../models/config';
import {
  AiPlanRequest,
  AiPlanResult,
  AiReviewRequest,
  AiReviewResult,
  buildLocalPlan,
  buildLocalReview,
  sanitizeAiConfig,
} from './aiFallback';

export type { AiPlanRequest, AiPlanResult, AiReviewRequest, AiReviewResult } from './aiFallback';

async function callCloudProxy(action: 'plan' | 'review', payload: Record<string, unknown>): Promise<any> {
  if (typeof Taro.cloud === 'undefined' || typeof Taro.cloud.callFunction !== 'function') {
    throw new Error('CloudBase unavailable');
  }
  const res: any = await Taro.cloud.callFunction({
    name: 'ai-proxy',
    data: { action, payload },
  });
  const data = res?.result;
  if (!data || !data.ok) {
    throw new Error(data?.error || 'AI proxy failed');
  }
  return data;
}

export async function requestAiPlan(
  req: AiPlanRequest,
  baseConfig: TrainingConfig = DEFAULT_CONFIG,
): Promise<AiPlanResult> {
  try {
    const data = await callCloudProxy('plan', req as unknown as Record<string, unknown>);
    return {
      title: String(data.title || `${req.sport} AI 方案`),
      summary: String(data.summary || ''),
      config: sanitizeAiConfig(data.config, baseConfig),
      tips: Array.isArray(data.tips) ? data.tips.map(String).slice(0, 4) : [],
      source: data.source === 'ai' ? 'ai' : 'fallback',
      model: data.model ? String(data.model) : undefined,
      notice: data.notice ? String(data.notice) : undefined,
    };
  } catch {
    return buildLocalPlan(req, baseConfig);
  }
}

export async function requestAiReview(
  req: AiReviewRequest,
  baseConfig: TrainingConfig = DEFAULT_CONFIG,
): Promise<AiReviewResult> {
  try {
    const data = await callCloudProxy('review', req as unknown as Record<string, unknown>);
    return {
      rating: String(data.rating || '训练达标'),
      summary: String(data.summary || ''),
      highlights: Array.isArray(data.highlights) ? data.highlights.map(String).slice(0, 3) : [],
      suggestion: String(data.suggestion || ''),
      nextConfig: sanitizeAiConfig(data.nextConfig, baseConfig),
      source: data.source === 'ai' ? 'ai' : 'fallback',
      model: data.model ? String(data.model) : undefined,
      notice: data.notice ? String(data.notice) : undefined,
    };
  } catch {
    return buildLocalReview(req, baseConfig);
  }
}
