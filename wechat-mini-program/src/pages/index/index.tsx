import { useState, useEffect } from 'react';
import Taro, { useDidShow, useShareAppMessage, useShareTimeline } from '@tarojs/taro';
import { View, Text, Switch, Slider, ScrollView, Input } from '@tarojs/components';
import BpmControl from '../../components/BpmControl';
import { audioManager } from '../../engines/audioManager';
import { requestAiPlan, AiPlanResult } from '../../services/aiService';
import {
  TrainingConfig,
  TrainingMode,
  SignalSoundType,
  Direction,
  DirectionSignalType,
  DEFAULT_CONFIG,
  getActiveDirections,
  DIRECTION_COUNT_OPTIONS,
} from '../../models/config';
import { SPORT_PRESETS, SportPreset, matchPresetId } from '../../models/presets';
import {
  TrainingRecord,
  loadHistory,
  clearHistory,
  summarizeHistory,
  formatRecordDate,
  formatDurationText,
} from '../../models/history';
import './index.scss';

const MODE_META: Record<TrainingMode, { label: string; desc: string }> = {
  [TrainingMode.free]: { label: '自由模式', desc: '不限时长，随时暂停或结束' },
  [TrainingMode.timed]: { label: '定时模式', desc: '倒计时结束自动完成训练' },
  [TrainingMode.progressive]: { label: '递增模式', desc: '每 20 秒 BPM +5，逐步提升强度' },
  [TrainingMode.interval]: { label: '间歇模式', desc: '训练与休息交替，按设定轮数循环' },
};

const MODES: TrainingMode[] = [
  TrainingMode.free,
  TrainingMode.timed,
  TrainingMode.progressive,
  TrainingMode.interval,
];

const DIR_NAMES: Record<Direction, string> = {
  [Direction.forward]: '前',
  [Direction.backward]: '后',
  [Direction.left]: '左',
  [Direction.right]: '右',
};

const DIR_SIGNAL_MAP: Record<Direction, DirectionSignalType> = {
  [Direction.forward]: DirectionSignalType.dirForward,
  [Direction.backward]: DirectionSignalType.dirBackward,
  [Direction.left]: DirectionSignalType.dirLeft,
  [Direction.right]: DirectionSignalType.dirRight,
};

const DURATION_PRESETS = [1, 3, 5, 10, 15, 30];
const WORK_PRESETS = [15, 20, 30, 45, 60];
const REST_PRESETS = [10, 15, 20, 30, 45, 60];
const ROUND_PRESETS = [3, 5, 8, 10, 12, 15];
const AI_SPORTS = ['拳击步法', '羽毛球', '篮球滑步', '网球', '折返冲刺', '康复步态'];
const AI_LEVELS = ['新手', '进阶', '竞技'];

const STORAGE_KEY = 'training_config';
const SLIDER_TRACK = 'rgba(255,255,255,0.18)';

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

export default function HomePage() {
  const [config, setConfig] = useState<TrainingConfig>(() => {
    try {
      const saved = Taro.getStorageSync(STORAGE_KEY);
      return saved ? { ...DEFAULT_CONFIG, ...JSON.parse(saved) } : { ...DEFAULT_CONFIG };
    } catch {
      return { ...DEFAULT_CONFIG };
    }
  });
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [history, setHistory] = useState<TrainingRecord[]>(() => loadHistory());
  const [showAiCoach, setShowAiCoach] = useState(false);
  const [aiSport, setAiSport] = useState('拳击步法');
  const [aiLevel, setAiLevel] = useState('进阶');
  const [aiGoal, setAiGoal] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiPlan, setAiPlan] = useState<AiPlanResult | null>(null);

  useDidShow(() => {
    setHistory(loadHistory());
  });

  useEffect(() => {
    Taro.setStorageSync(STORAGE_KEY, JSON.stringify(config));
  }, [config]);

  const update = <K extends keyof TrainingConfig>(key: K, value: TrainingConfig[K]) => {
    setConfig(prev => {
      const next = { ...prev, [key]: value };
      // Keep min/max beat range consistent in both directions
      if (key === 'minBeatsToChange') {
        const v = value as number;
        if (next.maxBeatsToChange < v) next.maxBeatsToChange = v;
      } else if (key === 'maxBeatsToChange') {
        const v = value as number;
        if (next.minBeatsToChange > v) next.minBeatsToChange = v;
      }
      return next;
    });
  };

  const applyPreset = (preset: SportPreset) => {
    setConfig(prev => ({ ...prev, ...preset.patch }));
    Taro.showToast({ title: `已应用「${preset.name}」`, icon: 'none', duration: 1200 });
  };

  const handlePreviewTone = (type: DirectionSignalType) => {
    audioManager.previewSignal(type, config.signalVolume);
  };

  const handleClearHistory = () => {
    Taro.showModal({
      title: '清空训练记录？',
      content: '将删除本地保存的所有历史训练统计，无法恢复。',
      confirmText: '清空',
      confirmColor: '#E91E63',
      cancelText: '取消',
      success: (res) => {
        if (res.confirm) {
          clearHistory();
          setHistory([]);
          setShowHistory(false);
          Taro.showToast({ title: '已清空记录', icon: 'none' });
        }
      },
    });
  };

  const resetDefaults = () => {
    setConfig({ ...DEFAULT_CONFIG });
    Taro.removeStorageSync(STORAGE_KEY);
    Taro.showToast({ title: '已恢复默认设置', icon: 'none' });
  };

  const handleStart = () => {
    Taro.navigateTo({
      url: `/pages/training/index?config=${encodeURIComponent(JSON.stringify(config))}`,
    });
  };

  const handleGenerateAiPlan = async () => {
    if (aiLoading) return;
    setAiLoading(true);
    try {
      const plan = await requestAiPlan(
        {
          sport: aiSport,
          level: aiLevel,
          durationMinutes: config.trainingDuration || 5,
          goal: aiGoal.trim(),
        },
        config,
      );
      setAiPlan(plan);
    } finally {
      setAiLoading(false);
    }
  };

  const handleApplyAiPlan = (startImmediately: boolean) => {
    if (!aiPlan) return;
    const nextCfg = { ...config, ...aiPlan.config };
    setConfig(nextCfg);
    if (startImmediately) {
      Taro.navigateTo({
        url: `/pages/training/index?config=${encodeURIComponent(JSON.stringify(nextCfg))}`,
      });
    } else {
      Taro.showToast({ title: '已载入 AI 方案参数', icon: 'none', duration: 1400 });
    }
  };

  // 转发给好友
  useShareAppMessage(() => ({
    title: '敏捷训练计时器 — 变向反应训练神器',
    path: '/pages/index/index',
  }));

  // 分享到朋友圈（仅安卓微信显示）
  useShareTimeline(() => ({
    title: '敏捷训练计时器 — 变向反应训练神器',
  }));

  const modeMeta = MODE_META[config.mode];
  const activeDirections = getActiveDirections(config.directionCount);
  const activeDirectionLabels = activeDirections
    .map(d => DIR_NAMES[d])
    .filter(Boolean)
    .join(' / ');
  const activePresetId = matchPresetId(config);
  const historySummary = summarizeHistory(history);

  const renderStepper = (
    label: string,
    value: number,
    unit: string,
    min: number,
    max: number,
    step: number,
    onChange: (v: number) => void,
  ) => (
    <View className='stepper-row'>
      <Text className='stepper-label'>{label}</Text>
      <View className='duration-control'>
        <View
          className={`duration-btn ${value <= min ? 'duration-btn--disabled' : ''}`}
          onClick={() => onChange(clamp(value - step, min, max))}
        >
          <Text className='duration-btn-text'>−</Text>
        </View>
        <Text className='duration-value'>{value} {unit}</Text>
        <View
          className={`duration-btn ${value >= max ? 'duration-btn--disabled' : ''}`}
          onClick={() => onChange(clamp(value + step, min, max))}
        >
          <Text className='duration-btn-text'>+</Text>
        </View>
      </View>
    </View>
  );

  const renderPresets = (
    presets: number[],
    current: number,
    unit: string,
    onPick: (v: number) => void,
  ) => (
    <View className='preset-chips'>
      {presets.map(p => (
        <View
          key={p}
          className={`preset-chip ${current === p ? 'preset-chip--active' : ''}`}
          onClick={() => onPick(p)}
        >
          <Text className='preset-chip-text'>{current === p ? '✓ ' : ''}{p}{unit}</Text>
        </View>
      ))}
    </View>
  );

  const renderChip = (label: string, active: boolean, onTap: () => void, key?: string | number) => (
    <View key={key ?? label} className={`chip ${active ? 'chip--active' : ''}`} onClick={onTap}>
      <Text className='chip-text'>{active ? `✓ ${label}` : label}</Text>
    </View>
  );

  const renderSliderField = (
    label: string,
    valueText: string,
    value: number,
    min: number,
    max: number,
    step: number,
    onChange: (v: number) => void,
    accent = '#E91E63',
  ) => (
    <View className='slider-item'>
      <View className='slider-label-row'>
        <Text className='slider-label'>{label}</Text>
        <Text className='slider-value'>{valueText}</Text>
      </View>
      <Slider
        value={value}
        min={min}
        max={max}
        step={step}
        activeColor={accent}
        backgroundColor={SLIDER_TRACK}
        blockColor={accent}
        blockSize={22}
        onChanging={(e) => onChange(e.detail.value)}
        onChange={(e) => onChange(e.detail.value)}
      />
    </View>
  );

  return (
    <View className='home-page'>
      <View className='home-content'>
        {/* AI Coach Plan Generator */}
        <View className='section section--ai'>
          <View className='ai-header' onClick={() => setShowAiCoach(v => !v)}>
            <View className='ai-title-wrap'>
              <View className='ai-title-row'>
                <Text className='section-title'>AI 教练定制方案</Text>
                <Text className='ai-badge'>AI</Text>
              </View>
              <Text className='advanced-subtitle'>按运动项目、水平与目标生成专属配速，一键开练</Text>
            </View>
            <Text className={`advanced-arrow ${showAiCoach ? 'advanced-arrow--open' : ''}`}>›</Text>
          </View>

          {showAiCoach && (
            <View className='ai-body'>
              <View className='ai-field'>
                <Text className='ai-label'>运动项目</Text>
                <View className='chip-row'>
                  {AI_SPORTS.map(s => renderChip(s, aiSport === s, () => setAiSport(s), s))}
                </View>
              </View>

              <View className='ai-field'>
                <Text className='ai-label'>当前水平</Text>
                <View className='chip-row'>
                  {AI_LEVELS.map(lv => renderChip(lv, aiLevel === lv, () => setAiLevel(lv), lv))}
                </View>
              </View>

              <View className='ai-field'>
                <Text className='ai-label'>训练目标 / 备注（可选）</Text>
                <Input
                  className='ai-input'
                  value={aiGoal}
                  maxlength={80}
                  placeholder='例如：强化左右闪避反应、备战业余拳赛'
                  placeholderClass='ai-input-placeholder'
                  onInput={(e) => setAiGoal(e.detail.value)}
                />
              </View>

              <View
                className={`ai-generate-btn ${aiLoading ? 'ai-generate-btn--loading' : ''}`}
                onClick={handleGenerateAiPlan}
              >
                <Text className='ai-generate-btn-text'>
                  {aiLoading ? 'AI 教练生成中…' : aiPlan ? '重新生成方案' : '生成 AI 训练方案'}
                </Text>
              </View>

              {aiPlan && (
                <View className='ai-result-card'>
                  <View className='ai-result-head'>
                    <Text className='ai-result-title'>{aiPlan.title}</Text>
                    <Text className='ai-result-source'>
                      {aiPlan.source === 'ai' ? 'AI 定制' : '本地模板'}
                    </Text>
                  </View>
                  <Text className='ai-result-summary'>{aiPlan.summary}</Text>
                  <View className='ai-result-metrics'>
                    <Text className='ai-metric-chip'>{MODE_META[aiPlan.config.mode]?.label}</Text>
                    <Text className='ai-metric-chip'>{aiPlan.config.bpm} BPM</Text>
                    <Text className='ai-metric-chip'>{aiPlan.config.directionCount} 方向</Text>
                    <Text className='ai-metric-chip'>
                      {aiPlan.config.minBeatsToChange}–{aiPlan.config.maxBeatsToChange} 拍
                    </Text>
                  </View>
                  {aiPlan.tips.length > 0 && (
                    <View className='ai-tips'>
                      {aiPlan.tips.map((tip, idx) => (
                        <Text key={idx} className='ai-tip-item'>• {tip}</Text>
                      ))}
                    </View>
                  )}
                  <View className='ai-result-actions'>
                    <View className='ai-action-btn ai-action-btn--ghost' onClick={() => handleApplyAiPlan(false)}>
                      <Text className='ai-action-text'>载入参数</Text>
                    </View>
                    <View className='ai-action-btn ai-action-btn--primary' onClick={() => handleApplyAiPlan(true)}>
                      <Text className='ai-action-text'>一键开练</Text>
                    </View>
                  </View>
                </View>
              )}
            </View>
          )}
        </View>

        {/* Quick Sport Presets */}
        <View className='section section--presets'>
          <View className='presets-header'>
            <Text className='section-title'>运动场景预设</Text>
            <Text className='field-hint'>一键套用推荐参数</Text>
          </View>
          <ScrollView className='sport-presets-scroll' scrollX enableFlex showScrollbar={false}>
            <View className='sport-presets-row'>
              {SPORT_PRESETS.map(preset => {
                const active = activePresetId === preset.id;
                return (
                  <View
                    key={preset.id}
                    className={`sport-preset-card ${active ? 'sport-preset-card--active' : ''}`}
                    onClick={() => applyPreset(preset)}
                  >
                    <Text className='sport-preset-name'>{preset.name}</Text>
                    <Text className='sport-preset-sub'>{preset.subtitle}</Text>
                  </View>
                );
              })}
            </View>
          </ScrollView>
        </View>

        {/* Training Mode */}
        <View className='section'>
          <Text className='section-title'>训练模式</Text>
          <View className='mode-tabs'>
            {MODES.map(mode => {
              const active = config.mode === mode;
              return (
                <View
                  key={mode}
                  className={`mode-tab ${active ? 'mode-tab--active' : ''}`}
                  onClick={() => update('mode', mode)}
                >
                  <Text className='mode-tab-text'>{active ? '✓ ' : ''}{MODE_META[mode].label}</Text>
                </View>
              );
            })}
          </View>
          <Text className='mode-desc'>{modeMeta.desc}</Text>
        </View>

        {/* Timed mode duration */}
        {config.mode === TrainingMode.timed && (
          <View className='section'>
            <Text className='section-title'>训练时长</Text>
            {renderStepper('时长', config.trainingDuration, '分钟', 1, 60, 1, v => update('trainingDuration', v))}
            {renderPresets(DURATION_PRESETS, config.trainingDuration, '分', v => update('trainingDuration', v))}
          </View>
        )}

        {/* Interval settings */}
        {config.mode === TrainingMode.interval && (
          <View className='section'>
            <Text className='section-title'>间歇设置</Text>
            <View className='field'>
              {renderStepper('训练', config.intervalWorkSeconds, '秒', 5, 300, 5, v => update('intervalWorkSeconds', v))}
              {renderPresets(WORK_PRESETS, config.intervalWorkSeconds, '秒', v => update('intervalWorkSeconds', v))}
            </View>
            <View className='field'>
              {renderStepper('休息', config.intervalRestSeconds, '秒', 5, 120, 5, v => update('intervalRestSeconds', v))}
              {renderPresets(REST_PRESETS, config.intervalRestSeconds, '秒', v => update('intervalRestSeconds', v))}
            </View>
            <View className='field'>
              {renderStepper('轮数', config.intervalRounds, '轮', 1, 30, 1, v => update('intervalRounds', v))}
              {renderPresets(ROUND_PRESETS, config.intervalRounds, '轮', v => update('intervalRounds', v))}
            </View>
          </View>
        )}

        {/* BPM */}
        <View className='section section--bpm'>
          <BpmControl
            bpm={config.bpm}
            onBpmChange={(bpm) => update('bpm', bpm)}
          />
        </View>

        {/* Direction & Sound */}
        <View className='section'>
          <Text className='section-title'>变向信号</Text>

          <View className='field'>
            <View className='field-header'>
              <Text className='field-label'>方向数量</Text>
              <Text className='field-hint'>当前：{activeDirectionLabels}</Text>
            </View>
            <View className='chip-row'>
              {DIRECTION_COUNT_OPTIONS.map(opt =>
                renderChip(`${opt.count} · ${opt.label.replace(/ /g, '')}`, config.directionCount === opt.count, () => update('directionCount', opt.count), opt.count),
              )}
            </View>
          </View>

          <View className='field'>
            <View className='field-header'>
              <Text className='field-label'>变向间隔</Text>
              <Text className='field-hint'>每 {config.minBeatsToChange}–{config.maxBeatsToChange} 拍随机触发</Text>
            </View>
            {renderSliderField(
              '最小拍数',
              `${config.minBeatsToChange} 拍`,
              config.minBeatsToChange,
              1,
              16,
              1,
              v => update('minBeatsToChange', v),
            )}
            {renderSliderField(
              '最大拍数',
              `${config.maxBeatsToChange} 拍`,
              config.maxBeatsToChange,
              1,
              16,
              1,
              v => update('maxBeatsToChange', v),
            )}
          </View>

          <View className='field'>
            <Text className='field-label'>提示音</Text>
            <View className='chip-row'>
              {renderChip('标准提示音', config.signalSoundType === SignalSoundType.tone, () => update('signalSoundType', SignalSoundType.tone))}
              {renderChip('方向音调', config.signalSoundType === SignalSoundType.voiceDirection, () => update('signalSoundType', SignalSoundType.voiceDirection))}
            </View>
            <Text className='field-note'>
              {config.signalSoundType === SignalSoundType.tone
                ? '所有方向使用同一提示音，配合屏幕箭头训练'
                : '前 / 后 / 左 / 右 使用不同音调，不用看屏幕也能分辨'}
            </Text>
            <View className='preview-row'>
              <Text className='preview-label'>试听：</Text>
              {config.signalSoundType === SignalSoundType.tone ? (
                <View
                  className='preview-pill'
                  onClick={() => handlePreviewTone(DirectionSignalType.alert)}
                >
                  <Text className='preview-pill-text'>♪ 标准提示音</Text>
                </View>
              ) : (
                activeDirections.map(dir => (
                  <View
                    key={dir}
                    className='preview-pill'
                    onClick={() => handlePreviewTone(DIR_SIGNAL_MAP[dir])}
                  >
                    <Text className='preview-pill-text'>♪ {DIR_NAMES[dir]}</Text>
                  </View>
                ))
              )}
            </View>
          </View>
        </View>

        {/* Training History */}
        {history.length > 0 && (
          <View className='section section--advanced'>
            <View className='advanced-header' onClick={() => setShowHistory(v => !v)}>
              <View className='advanced-title-wrap'>
                <Text className='section-title'>训练记录</Text>
                <Text className='advanced-subtitle'>
                  共 {historySummary.totalSessions} 次 · {formatDurationText(historySummary.totalDurationSeconds)} · {historySummary.totalSignals} 次变向
                </Text>
              </View>
              <Text className={`advanced-arrow ${showHistory ? 'advanced-arrow--open' : ''}`}>›</Text>
            </View>

            {showHistory && (
              <View className='history-list'>
                {history.slice(0, 10).map(item => (
                  <View key={item.id} className='history-item'>
                    <View className='history-item-left'>
                      <Text className='history-item-mode'>{MODE_META[item.mode]?.label ?? '训练'}</Text>
                      <Text className='history-item-time'>{formatRecordDate(item.timestamp)}</Text>
                    </View>
                    <View className='history-item-right'>
                      <Text className='history-item-stat'>{formatDurationText(item.durationSeconds)}</Text>
                      <Text className='history-item-meta'>{item.signalCount} 次变向 · {item.avgBpm} BPM</Text>
                    </View>
                  </View>
                ))}
                <View className='reset-btn' onClick={handleClearHistory}>
                  <Text className='reset-btn-text'>清空历史记录</Text>
                </View>
              </View>
            )}
          </View>
        )}

        {/* Advanced settings */}
        <View className='section section--advanced'>
          <View className='advanced-header' onClick={() => setShowAdvanced(v => !v)}>
            <View className='advanced-title-wrap'>
              <Text className='section-title'>更多设置</Text>
              <Text className='advanced-subtitle'>随机变速 · 音量 · 恢复默认</Text>
            </View>
            <Text className={`advanced-arrow ${showAdvanced ? 'advanced-arrow--open' : ''}`}>›</Text>
          </View>

          {showAdvanced && (
            <View className='advanced-body'>
              <View className='field'>
                <View className='switch-row'>
                  <View className='switch-text-wrap'>
                    <Text className='field-label'>随机变速</Text>
                    <Text className='field-note'>BPM 随机波动，避免身体适应固定节奏</Text>
                  </View>
                  <Switch
                    checked={config.enableRandomBpm}
                    color='#E91E63'
                    onChange={(e) => update('enableRandomBpm', e.detail.value)}
                  />
                </View>
                {config.enableRandomBpm && (
                  <View className='advanced-indent'>
                    {renderSliderField(
                      '波动幅度',
                      `±${config.randomBpmPercent}%`,
                      config.randomBpmPercent,
                      5,
                      30,
                      5,
                      v => update('randomBpmPercent', v),
                    )}
                  </View>
                )}
              </View>

              <View className='field'>
                <Text className='field-label'>音量设置</Text>
                {renderSliderField(
                  '提示音量',
                  `${Math.round(config.signalVolume * 100)}%`,
                  Math.round(config.signalVolume * 100),
                  10,
                  100,
                  5,
                  v => update('signalVolume', v / 100),
                )}
                {renderSliderField(
                  '节拍音量',
                  `${Math.round(config.regularVolume * 100)}%`,
                  Math.round(config.regularVolume * 100),
                  10,
                  100,
                  5,
                  v => update('regularVolume', v / 100),
                )}
              </View>

              <View className='reset-btn' onClick={resetDefaults}>
                <Text className='reset-btn-text'>恢复默认设置</Text>
              </View>
            </View>
          )}
        </View>
      </View>

      <View className='home-footer'>
        <View className='start-btn' onClick={handleStart}>
          <Text className='start-btn-title'>开始训练</Text>
          <Text className='start-btn-sub'>
            {modeMeta.label} · {config.bpm} BPM
            {config.mode === TrainingMode.interval ? ` · ${config.intervalRounds} 轮` : ''}
            {config.mode === TrainingMode.timed ? ` · ${config.trainingDuration} 分钟` : ''}
          </Text>
        </View>
      </View>
    </View>
  );
}
