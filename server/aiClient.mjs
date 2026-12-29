import { sanitizeTrainingConfig } from './fallback.mjs';

const DEFAULT_BASE_URL = 'https://developer.amd.com.cn/radeon/api/v1';
const DEFAULT_MODEL = 'Qwen4-35B-A3B';

export function getAiSettings() {
  const baseUrl = (process.env.AI_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const apiKey = (process.env.AI_API_KEY || '').trim();
  const model = (process.env.AI_MODEL || DEFAULT_MODEL).trim();
  const fallbackModel = (process.env.AI_FALLBACK_MODEL || '').trim();
  const provider = (process.env.AI_PROVIDER_NAME || 'amd-token-factory').trim();
  const reasoningEffort = (process.env.AI_REASONING_EFFORT || '').trim();
  const timeoutMs = Number(process.env.AI_TIMEOUT_MS || 25000);
  return { baseUrl, apiKey, model, fallbackModel, provider, reasoningEffort, timeoutMs };
}

function extractJsonObject(text) {
  if (!text) throw new Error('Empty LLM response');
  const trimmed = text.trim();
  // Strip markdown code fences if present
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('No JSON object found in LLM response');
  }
  return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
}

async function callChatCompletion({ baseUrl, apiKey, model, reasoningEffort, timeoutMs, systemPrompt, userPrompt }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const start = Date.now();
  try {
    const reqBody = {
      model,
      temperature: 0.4,
      max_tokens: 1200,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    };
    if (reasoningEffort) {
      reqBody.reasoning_effort = reasoningEffort;
    }
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(reqBody),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Upstream HTTP ${res.status}: ${errText.slice(0, 200)}`);
    }

    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content || '';
    const usage = data?.usage || {};
    return {
      parsed: extractJsonObject(content),
      model: data?.model || model,
      usage: {
        promptTokens: Number(usage.prompt_tokens || 0),
        completionTokens: Number(usage.completion_tokens || 0),
        totalTokens: Number(usage.total_tokens || 0),
      },
      latencyMs: Date.now() - start,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function callWithOptionalFallbackModel(prompts) {
  const settings = getAiSettings();
  if (!settings.apiKey) {
    throw new Error('AI_API_KEY not configured');
  }
  try {
    const out = await callChatCompletion({ ...settings, ...prompts });
    return { ...out, provider: settings.provider };
  } catch (primaryErr) {
    if (settings.fallbackModel && settings.fallbackModel !== settings.model) {
      const out = await callChatCompletion({
        ...settings,
        model: settings.fallbackModel,
        ...prompts,
      });
      return { ...out, provider: settings.provider };
    }
    throw primaryErr;
  }
}

export async function generateAiPlan(input) {
  const sport = String(input.sport || '拳击步法').slice(0, 40);
  const level = String(input.level || '进阶').slice(0, 20);
  const durationMinutes = Number(input.durationMinutes || 5);
  const goal = String(input.goal || '提升变向反应与步频').slice(0, 120);

  const systemPrompt = `你是专业体育敏捷训练教练（服务于 Agility Timer 敏捷训练计时器）。
根据用户的运动项目、水平、可用时长和目标，生成一份可直接载入计时器执行的训练方案。
必须严格返回单个合法 JSON 对象（不要输出任何额外解释文字），格式如下：
{
  "title": "简短方案名（12字内）",
  "summary": "1-2句中文说明为什么这样配速与设置",
  "config": {
    "mode": "free | timed | progressive | interval",
    "bpm": 40到500的整数,
    "directionCount": 2或3或4,
    "minBeatsToChange": 1到16的整数,
    "maxBeatsToChange": 1到16的整数且>=minBeatsToChange,
    "trainingDuration": 1到60的整数(分钟),
    "intervalWorkSeconds": 5到300的整数,
    "intervalRestSeconds": 5到120的整数,
    "intervalRounds": 1到30的整数,
    "enableRandomBpm": true或false,
    "randomBpmPercent": 5到30的整数,
    "signalSoundType": "tone | voiceDirection"
  },
  "tips": ["要点1", "要点2", "要点3"]
}`;

  const userPrompt = `运动项目：${sport}
当前水平：${level}
计划时长：约 ${durationMinutes} 分钟
训练目标/备注：${goal}`;

  const result = await callWithOptionalFallbackModel({ systemPrompt, userPrompt });
  const p = result.parsed;
  return {
    data: {
      title: String(p.title || `${sport} AI 方案`).slice(0, 32),
      summary: String(p.summary || '已根据你的目标生成敏捷训练方案。').slice(0, 200),
      config: sanitizeTrainingConfig(p.config),
      tips: Array.isArray(p.tips)
        ? p.tips.slice(0, 4).map(t => String(t).slice(0, 100))
        : ['保持重心稳定，听到提示音后立刻启动第一步。'],
      source: 'ai',
      model: result.model,
    },
    meta: {
      provider: result.provider,
      model: result.model,
      usage: result.usage,
      latencyMs: result.latencyMs,
    },
  };
}

export async function generateAiReview(input) {
  const mode = String(input.mode || 'free');
  const durationSeconds = Number(input.durationSeconds || 0);
  const signalCount = Number(input.signalCount || 0);
  const avgBpm = Number(input.avgBpm || 100);
  const directionCount = Number(input.directionCount || 2);
  const enableRandomBpm = Boolean(input.enableRandomBpm);
  const sport = String(input.sport || '').slice(0, 40);

  const systemPrompt = `你是专业体育敏捷训练教练。根据用户刚刚完成的 Agility Timer 训练数据，输出客观、简洁、有建设性的中文复盘和下一次训练的推荐参数。
必须严格返回单个合法 JSON 对象（不要输出任何额外文字），格式如下：
{
  "rating": "4-6字表现评价，如节奏稳健/爆发出色/热身起步",
  "summary": "1-2句总结本次训练强度与变向密度",
  "highlights": ["亮点1", "亮点2"],
  "suggestion": "1-2句具体的下一次进阶建议",
  "nextConfig": {
    "mode": "free | timed | progressive | interval",
    "bpm": 40到500的整数,
    "directionCount": 2或3或4,
    "minBeatsToChange": 1到16的整数,
    "maxBeatsToChange": 1到16的整数,
    "trainingDuration": 1到60的整数,
    "intervalWorkSeconds": 5到300的整数,
    "intervalRestSeconds": 5到120的整数,
    "intervalRounds": 1到30的整数,
    "enableRandomBpm": true或false,
    "randomBpmPercent": 5到30的整数,
    "signalSoundType": "tone | voiceDirection"
  }
}`;

  const userPrompt = `本次训练数据：
- 模式：${mode}
- 用时：${durationSeconds} 秒
- 变向信号次数：${signalCount} 次
- 平均 BPM：${avgBpm}
- 方向数量：${directionCount} 个方向
- 随机变速：${enableRandomBpm ? '开启' : '关闭'}${sport ? `\n- 运动项目：${sport}` : ''}`;

  const result = await callWithOptionalFallbackModel({ systemPrompt, userPrompt });
  const p = result.parsed;
  return {
    data: {
      rating: String(p.rating || '训练达标').slice(0, 16),
      summary: String(p.summary || '已完成本次敏捷训练。').slice(0, 220),
      highlights: Array.isArray(p.highlights)
        ? p.highlights.slice(0, 3).map(h => String(h).slice(0, 100))
        : ['顺利完成本次节奏与变向训练。'],
      suggestion: String(p.suggestion || '下次可以适当提高 5–10 BPM。').slice(0, 180),
      nextConfig: sanitizeTrainingConfig(p.nextConfig),
      source: 'ai',
      model: result.model,
    },
    meta: {
      provider: result.provider,
      model: result.model,
      usage: result.usage,
      latencyMs: result.latencyMs,
    },
  };
}
