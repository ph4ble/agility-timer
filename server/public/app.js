const MODE_LABELS = {
  free: '自由模式',
  timed: '定时模式',
  progressive: '递增模式',
  interval: '间歇模式',
};

async function refreshStats() {
  const el = document.getElementById('stats-text');
  if (!el) return;
  try {
    const res = await fetch('/api/stats');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    el.textContent = `今日 AI 调用 ${data.todayCalls || 0} 次 · 累计 ${data.totalCalls || 0} 次`;
  } catch {
    el.textContent = 'AI 服务在线';
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderPlan(plan) {
  const box = document.getElementById('demo-result');
  if (!box) return;
  const cfg = plan.config || {};
  const sourceLabel = plan.source === 'ai'
    ? `AI 生成 · ${escapeHtml(plan.model || 'LLM')}`
    : '离线模板兜底';
  const modeText = MODE_LABELS[cfg.mode] || cfg.mode || '间歇模式';
  const tipsHtml = (plan.tips || [])
    .map(t => `<li>${escapeHtml(t)}</li>`)
    .join('');

  box.innerHTML = `
    <div class="plan-head">
      <h3 class="plan-title">${escapeHtml(plan.title)}</h3>
      <span class="plan-source">${sourceLabel}</span>
    </div>
    <p class="plan-summary">${escapeHtml(plan.summary)}</p>
    <div class="plan-metrics">
      <div class="metric"><span class="metric-val">${cfg.bpm || 120}</span><span class="metric-lbl">BPM</span></div>
      <div class="metric"><span class="metric-val">${escapeHtml(modeText)}</span><span class="metric-lbl">训练模式</span></div>
      <div class="metric"><span class="metric-val">${cfg.directionCount || 4} 方向</span><span class="metric-lbl">变向维度</span></div>
      <div class="metric"><span class="metric-val">${cfg.minBeatsToChange || 4}–${cfg.maxBeatsToChange || 8} 拍</span><span class="metric-lbl">变向间隔</span></div>
    </div>
    <ul class="plan-tips">${tipsHtml}</ul>
  `;
}

document.addEventListener('DOMContentLoaded', () => {
  refreshStats();

  const form = document.getElementById('ai-form');
  const submitBtn = document.getElementById('submit-btn');
  if (!form || !submitBtn) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    submitBtn.disabled = true;
    submitBtn.textContent = 'AI 教练正在生成方案…';

    const payload = {
      client: 'web',
      sport: document.getElementById('sport').value,
      level: document.getElementById('level').value,
      durationMinutes: Number(document.getElementById('duration').value || 5),
      goal: document.getElementById('goal').value.trim(),
    };

    try {
      const res = await fetch('/api/ai/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data && data.ok) {
        renderPlan(data);
        refreshStats();
      } else {
        throw new Error(data?.error || '生成失败');
      }
    } catch (err) {
      const box = document.getElementById('demo-result');
      if (box) {
        box.innerHTML = `<div class="result-placeholder"><p class="placeholder-title">请求失败</p><p class="placeholder-sub">${escapeHtml(err.message)}</p></div>`;
      }
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = '重新生成 AI 方案';
    }
  });
});
