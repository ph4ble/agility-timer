import { useState, useEffect, useRef, useCallback } from 'react';
import Taro, { useLoad, useDidShow, useDidHide, useShareAppMessage, useShareTimeline } from '@tarojs/taro';
import { View, Text, Button } from '@tarojs/components';
import BeatRing from '../../components/BeatRing';
import DirectionArrow from '../../components/DirectionArrow';
import { TrainingEngine, TrainingState, SignalEvent } from '../../engines/trainingEngine';
import { audioManager } from '../../engines/audioManager';
import { BeatEvent } from '../../engines/metronome';
import {
  TrainingConfig,
  TrainingMode,
  TrainingPhase,
  DEFAULT_CONFIG,
} from '../../models/config';
import './index.scss';

function formatTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getDisplaySeconds(state: TrainingState, config: TrainingConfig, phase: TrainingPhase): number {
  if (config.mode === TrainingMode.timed) {
    return Math.max(0, state.totalSeconds - state.elapsedSeconds);
  }
  if (config.mode === TrainingMode.interval) {
    if (phase === TrainingPhase.rest) {
      return Math.max(0, config.intervalRestSeconds - state.elapsedSeconds);
    }
    if (phase === TrainingPhase.running) {
      return Math.max(0, config.intervalWorkSeconds - state.elapsedSeconds);
    }
  }
  return state.elapsedSeconds;
}

function getTimerUnit(config: TrainingConfig, phase: TrainingPhase): string {
  if (config.mode === TrainingMode.timed) return '剩余时间';
  if (config.mode === TrainingMode.interval) {
    if (phase === TrainingPhase.rest) return '休息倒计时';
    if (phase === TrainingPhase.running) return '本轮剩余';
  }
  return '已训练';
}

function safeVibrate(type: 'heavy' | 'medium' | 'light'): void {
  try {
    Taro.vibrateShort({ type });
  } catch {
    /* not supported on this device */
  }
}

export default function TrainingPage() {
  const [state, setState] = useState<TrainingState | null>(null);
  const [config, setConfig] = useState<TrainingConfig>(DEFAULT_CONFIG);
  const [signalEvent, setSignalEvent] = useState<SignalEvent | null>(null);
  const [beatEvent, setBeatEvent] = useState<BeatEvent | null>(null);
  const [isCountdown, setIsCountdown] = useState(false);
  const engineRef = useRef<TrainingEngine | null>(null);
  const cfgRef = useRef<TrainingConfig>(DEFAULT_CONFIG);
  // True only when training was paused automatically because the page went to background
  const pausedByHideRef = useRef(false);
  // Remembers whether we paused during work or rest so the countdown stays correct while paused
  const lastActivePhaseRef = useRef<TrainingPhase>(TrainingPhase.running);
  const signalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useLoad((options) => {
    const raw = options?.config;
    let cfg = DEFAULT_CONFIG;
    if (raw) {
      try {
        cfg = { ...DEFAULT_CONFIG, ...JSON.parse(decodeURIComponent(raw)) };
      } catch { /* use default */ }
    }
    cfgRef.current = cfg;
    setConfig(cfg);

    audioManager.init();
    const engine = new TrainingEngine(cfg);
    engineRef.current = engine;

    engine.on({
      state: (s) => {
        if (s.phase === TrainingPhase.running || s.phase === TrainingPhase.rest) {
          lastActivePhaseRef.current = s.phase;
        }
        setState({ ...s });
      },
      signal: (e) => {
        if (signalTimerRef.current) clearTimeout(signalTimerRef.current);
        setSignalEvent({ ...e });
        signalTimerRef.current = setTimeout(() => setSignalEvent(null), 1200);
      },
      beat: (e) => {
        setBeatEvent({ ...e });
        if (!e.isCountIn) {
          audioManager.playTick(cfgRef.current.regularVolume);
          // Vibrate only on the first beat of each bar to save battery and avoid buzzing every beat
          if (e.isFirstBeat) safeVibrate('light');
        }
      },
      tick: () => {},
      countdown: () => {
        if (countdownTimerRef.current) clearTimeout(countdownTimerRef.current);
        setIsCountdown(true);
        audioManager.playCountdownWarning(cfgRef.current.signalVolume);
        countdownTimerRef.current = setTimeout(() => setIsCountdown(false), 2000);
      },
      endBell: () => {
        audioManager.playEndBell(cfgRef.current.regularVolume);
        safeVibrate('heavy');
      },
    });

    engine.start();
  });

  useDidShow(() => {
    const engine = engineRef.current;
    // Only auto-resume when WE paused the session because the user switched apps.
    // Never resume a session the user paused manually.
    if (engine && engine.isPaused && pausedByHideRef.current) {
      pausedByHideRef.current = false;
      engine.resume();
    }
  });

  useDidHide(() => {
    const engine = engineRef.current;
    const active =
      engine &&
      (engine.currentPhase === TrainingPhase.running || engine.currentPhase === TrainingPhase.rest);
    if (engine && active) {
      pausedByHideRef.current = true;
      engine.pause();
    }
  });

  // Guard against accidental back / swipe exit while a session is in progress
  const phase = state?.phase;
  const isActive = !!phase && phase !== TrainingPhase.finished && phase !== TrainingPhase.idle;
  useEffect(() => {
    const api = Taro as any;
    if (isActive && typeof api.enableAlertBeforeUnload === 'function') {
      api.enableAlertBeforeUnload({ message: '训练进行中，确定要退出吗？' });
    } else if (!isActive && typeof api.disableAlertBeforeUnload === 'function') {
      api.disableAlertBeforeUnload();
    }
  }, [isActive]);

  useEffect(() => {
    return () => {
      const api = Taro as any;
      if (typeof api.disableAlertBeforeUnload === 'function') {
        api.disableAlertBeforeUnload();
      }
      if (signalTimerRef.current) clearTimeout(signalTimerRef.current);
      if (countdownTimerRef.current) clearTimeout(countdownTimerRef.current);
      engineRef.current?.dispose();
      audioManager.destroy();
      // 离开页面时恢复系统自动熄屏
      Taro.setKeepScreenOn({ keepScreenOn: false }).catch(() => { /* ok */ });
    };
  }, []);

  // 屏幕常亮：训练进行中保持亮屏，暂停/完成时恢复自动熄屏
  useEffect(() => {
    const active =
      phase === TrainingPhase.countIn ||
      phase === TrainingPhase.running ||
      phase === TrainingPhase.rest;
    Taro.setKeepScreenOn({ keepScreenOn: !!active }).catch(() => { /* ok */ });
  }, [phase]);

  // 转发给好友
  useShareAppMessage(() => {
    if (state?.phase === TrainingPhase.finished) {
      return {
        title: `我刚完成 ${formatTime(state.totalElapsedSeconds)} 敏捷训练，变向 ${state.signalCount} 次，平均 ${state.avgBpm} BPM！`,
        path: '/pages/index/index',
      };
    }
    return {
      title: '敏捷训练计时器 — 变向反应训练神器',
      path: '/pages/index/index',
    };
  });

  // 分享到朋友圈（仅安卓微信显示）
  useShareTimeline(() => ({
    title: state?.phase === TrainingPhase.finished
      ? `敏捷训练 ${formatTime(state.totalElapsedSeconds)}，变向 ${state.signalCount} 次！`
      : '敏捷训练计时器 — 变向反应训练神器',
  }));

  // Play count-in audio
  useEffect(() => {
    if (!beatEvent?.isCountIn) return;
    if (beatEvent.beatNumber === 0) {
      audioManager.playCountInBeep(0, cfgRef.current.signalVolume);
    } else {
      audioManager.playCountInBeep(beatEvent.beatNumber, cfgRef.current.regularVolume);
    }
  }, [beatEvent]);

  // Play signal audio
  useEffect(() => {
    if (!signalEvent) return;
    audioManager.playSignal(signalEvent.signalType, cfgRef.current.signalVolume);
  }, [signalEvent]);

  const handlePauseResume = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    pausedByHideRef.current = false;
    if (engine.isPaused) {
      engine.resume();
    } else {
      engine.pause();
    }
  }, []);

  const disableExitAlert = useCallback(() => {
    const api = Taro as any;
    if (typeof api.disableAlertBeforeUnload === 'function') {
      api.disableAlertBeforeUnload();
    }
  }, []);

  const confirmExit = useCallback((afterExit: () => void) => {
    const engine = engineRef.current;
    if (!engine || engine.currentPhase === TrainingPhase.finished) {
      afterExit();
      return;
    }
    Taro.showModal({
      title: '结束训练？',
      content: '当前训练进度不会保存，确定要结束吗？',
      confirmText: '结束',
      confirmColor: '#E91E63',
      cancelText: '继续训练',
      success: (res) => {
        if (res.confirm) {
          disableExitAlert();
          engine.stop();
          afterExit();
        }
      },
    });
  }, [disableExitAlert]);

  const handleStop = useCallback(() => {
    confirmExit(() => Taro.navigateBack());
  }, [confirmExit]);

  const handleRestart = useCallback(() => {
    disableExitAlert();
    engineRef.current?.stop();
    const encoded = encodeURIComponent(JSON.stringify(cfgRef.current));
    Taro.redirectTo({ url: `/pages/training/index?config=${encoded}` });
  }, [disableExitAlert]);

  const handleBackHome = useCallback(() => {
    disableExitAlert();
    Taro.navigateBack();
  }, [disableExitAlert]);

  const getPhaseLabel = (): string => {
    if (!state) return '';
    switch (state.phase) {
      case TrainingPhase.countIn: return '准备';
      case TrainingPhase.running:
        return config.mode === TrainingMode.interval
          ? `训练 ${state.roundNumber}/${state.totalRounds}`
          : '训练中';
      case TrainingPhase.rest: return `休息 ${state.roundNumber}/${state.totalRounds}`;
      case TrainingPhase.paused: return '已暂停';
      case TrainingPhase.finished: return '完成';
      default: return '';
    }
  };

  if (!state) {
    return (
      <View className='training-page'>
        <Text className='training-loading'>加载中...</Text>
      </View>
    );
  }

  const timerPhase = state.phase === TrainingPhase.paused ? lastActivePhaseRef.current : state.phase;
  const displaySeconds = getDisplaySeconds(state, config, timerPhase);
  const phaseLabel = getPhaseLabel();
  const isFinished = state.phase === TrainingPhase.finished;
  const isPaused = state.phase === TrainingPhase.paused;
  const isCountIn = state.phase === TrainingPhase.countIn;
  const isRest = state.phase === TrainingPhase.rest;
  const countInNumber = beatEvent?.isCountIn ? beatEvent.beatNumber : 3;

  return (
    <View className={`training-page ${isRest ? 'training-page--rest' : ''}`}>
      {!isFinished && (
        <>
          {/* Timer */}
          <View className={`timer-section ${isCountdown ? 'timer-section--countdown' : ''}`}>
            <Text className={`phase-label ${isRest ? 'phase-label--rest' : ''}`}>{phaseLabel}</Text>
            <Text className={`timer-value ${isCountdown ? 'timer-value--warning' : ''} ${isPaused ? 'timer-value--paused' : ''}`}>
              {formatTime(displaySeconds)}
            </Text>
            <Text className='timer-unit'>{getTimerUnit(config, timerPhase)}</Text>
            <Text className='bpm-sub'>信号计数 {state.signalCount}</Text>
          </View>

          {/* Center area: count-in view, or BeatRing with signal overlay on top */}
          <View className='center-area'>
            {isCountIn ? (
              <View className='count-in-overlay'>
                <Text
                  key={countInNumber}
                  className={`count-in-number ${countInNumber === 0 ? 'count-in-number--go' : ''}`}
                >
                  {countInNumber > 0 ? countInNumber : '开始!'}
                </Text>
                <Text className='count-in-sub'>
                  {countInNumber > 0 ? `准备开始 · ${config.bpm} BPM` : '开始训练'}
                </Text>
              </View>
            ) : (
              <>
                <BeatRing
                  beatNumber={beatEvent?.beatNumber ?? 0}
                  beatsPerBar={config.beatsPerBar}
                  pulse={!!beatEvent && !beatEvent.isCountIn && !isPaused}
                  currentBpm={state.currentBpm}
                  rest={isRest}
                />
                {signalEvent && <DirectionArrow direction={signalEvent.direction} />}
              </>
            )}
          </View>

          {/* Rest hint */}
          {isRest && (
            <Text className='rest-hint'>放松呼吸，下一轮马上开始</Text>
          )}

          {/* Controls */}
          <View className='training-controls'>
            <View className='control-btn control-btn--stop' onClick={handleStop}>
              <Text className='control-btn-text'>停止</Text>
            </View>
            <View
              className={`control-btn ${isPaused ? 'control-btn--resume' : 'control-btn--pause'}`}
              onClick={handlePauseResume}
            >
              <Text className='control-btn-text'>{isPaused ? '继续' : '暂停'}</Text>
            </View>
          </View>
        </>
      )}

      {isFinished && (
        <View className='finished-section'>
          <Text className='finished-badge'>训练完成</Text>
          <Text className='finished-text'>干得漂亮！</Text>

          <View className='finished-stats-card'>
            <View className='stat-item'>
              <Text className='stat-value'>{formatTime(state.totalElapsedSeconds)}</Text>
              <Text className='stat-label'>用时</Text>
            </View>
            <View className='stat-divider' />
            <View className='stat-item'>
              <Text className='stat-value'>{state.signalCount}</Text>
              <Text className='stat-label'>变向信号（次）</Text>
            </View>
            <View className='stat-divider' />
            <View className='stat-item'>
              <Text className='stat-value'>{state.avgBpm}</Text>
              <Text className='stat-label'>平均 BPM</Text>
            </View>
          </View>

          {config.mode === TrainingMode.interval && (
            <Text className='finished-extra'>完成 {state.totalRounds} 轮训练 / 休息循环</Text>
          )}

          <View className='finished-actions'>
            <View className='control-btn control-btn--again' onClick={handleRestart}>
              <Text className='control-btn-text'>再来一次</Text>
            </View>
            <View className='finished-secondary'>
              <Button className='control-btn control-btn--ghost share-btn' openType='share'>
                <Text className='control-btn-text'>分享成绩</Text>
              </Button>
              <View className='control-btn control-btn--ghost' onClick={handleBackHome}>
                <Text className='control-btn-text'>返回首页</Text>
              </View>
            </View>
          </View>
        </View>
      )}
    </View>
  );
}
