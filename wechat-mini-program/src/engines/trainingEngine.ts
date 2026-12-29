import {
  TrainingConfig,
  TrainingMode,
  TrainingPhase,
  Direction,
  DirectionSignalType,
  SignalSoundType,
  getActiveDirections,
} from '../models/config';
import { Metronome, BeatEvent } from './metronome';

export interface TrainingState {
  phase: TrainingPhase;
  elapsedSeconds: number;
  totalSeconds: number;
  beatCount: number;
  signalCount: number;
  currentBpm: number;
  roundNumber: number;
  totalRounds: number;
  lastDirection: Direction | null;
  totalElapsedSeconds: number;
  avgBpm: number;
}

export interface SignalEvent {
  direction: Direction;
  signalType: DirectionSignalType;
}

export interface CountdownEvent {
  remainingSeconds: number;
}

type EventHandler = {
  state?: (s: TrainingState) => void;
  signal?: (e: SignalEvent) => void;
  beat?: (e: BeatEvent) => void;
  tick?: () => void;
  countdown?: (e: CountdownEvent) => void;
  endBell?: () => void;
};

export class TrainingEngine {
  private config: TrainingConfig;
  private metronome: Metronome = new Metronome();
  private handler: EventHandler = {};

  private signalCount = 0;
  private beatsSinceLastSignal = 0;
  private beatCount = 0;
  private elapsedSeconds = 0;
  private totalElapsedSeconds = 0;
  private bpmSum = 0;
  private bpmSamples = 0;
  private roundNumber = 1;
  private currentBpm: number;
  private baseBpm: number;
  private lastDirection: Direction | null = null;
  private phase: TrainingPhase = TrainingPhase.idle;
  private phaseBeforePause: TrainingPhase | null = null;
  private countdown10Fired = false;
  private countdown5Fired = false;
  private runId = 0;

  private durationTimer: ReturnType<typeof setInterval> | null = null;
  private bpmTimer: ReturnType<typeof setInterval> | null = null;
  private progressiveTimer: ReturnType<typeof setInterval> | null = null;
  private boundOnBeat: (e: BeatEvent) => void;

  constructor(config: TrainingConfig) {
    this.config = config;
    this.currentBpm = config.bpm;
    this.baseBpm = config.bpm;
    this.boundOnBeat = this.onBeat.bind(this);
  }

  on(handler: EventHandler): void {
    this.handler = handler;
  }

  get isPaused(): boolean {
    return this.phase === TrainingPhase.paused;
  }

  get currentPhase(): TrainingPhase {
    return this.phase;
  }

  getCurrentBpm(): number {
    return this.currentBpm;
  }

  getElapsedSeconds(): number {
    return this.elapsedSeconds;
  }

  getTotalElapsedSeconds(): number {
    return this.totalElapsedSeconds;
  }

  getSignalCount(): number {
    return this.signalCount;
  }

  /** Adjust BPM live during an active or paused session. */
  adjustBpm(delta: number): void {
    if (this.phase === TrainingPhase.finished || this.phase === TrainingPhase.idle) return;
    const nextBase = Math.max(40, Math.min(500, this.baseBpm + delta));
    const nextCurrent = Math.max(40, Math.min(500, this.currentBpm + delta));
    this.baseBpm = nextBase;
    this.currentBpm = nextCurrent;
    this.metronome.configure(this.beatIntervalMs(), this.config.beatsPerBar);
    this.emitState();
  }

  async start(): Promise<void> {
    const currentRunId = ++this.runId;
    this.clearTimers();
    this.metronome.stop();

    this.signalCount = 0;
    this.beatsSinceLastSignal = 0;
    this.beatCount = 0;
    this.elapsedSeconds = 0;
    this.totalElapsedSeconds = 0;
    this.bpmSum = 0;
    this.bpmSamples = 0;
    this.roundNumber = 1;
    this.lastDirection = null;
    this.currentBpm = this.config.bpm;
    this.baseBpm = this.config.bpm;
    this.countdown10Fired = false;
    this.countdown5Fired = false;

    const intervalMs = this.beatIntervalMs();
    this.metronome.configure(intervalMs, this.config.beatsPerBar);
    this.metronome.onBeat(this.boundOnBeat);

    this.phase = TrainingPhase.countIn;
    this.emitState();

    // 3-2-1-开始 count-in (abortable if stop()/dispose() is called)
    for (let i = 3; i >= 0; i--) {
      if (this.runId !== currentRunId) return;
      const event: BeatEvent = {
        beatNumber: i === 0 ? 0 : i,
        isFirstBeat: i === 0,
        isCountIn: true,
      };
      this.handler.beat?.(event);
      this.handler.tick?.();
      await this.delay(intervalMs);
    }

    if (this.runId !== currentRunId) return;

    this.phase = TrainingPhase.running;
    this.emitState();
    this.metronome.start();
    this.startDurationTracking();
    this.startRandomBpmVariation();
  }

  pause(): void {
    if (this.phase !== TrainingPhase.running && this.phase !== TrainingPhase.rest) return;
    this.phaseBeforePause = this.phase;
    this.phase = TrainingPhase.paused;
    this.metronome.stop();
    this.clearTimers();
    this.emitState();
  }

  resume(): void {
    if (this.phase !== TrainingPhase.paused) return;
    const prevPhase = this.phaseBeforePause;
    this.phaseBeforePause = null;

    // Interval mode: continue the exact work/rest phase from where it paused
    if (this.config.mode === TrainingMode.interval &&
        (prevPhase === TrainingPhase.running || prevPhase === TrainingPhase.rest)) {
      this.phase = prevPhase;
      this.metronome.configure(this.beatIntervalMs(), this.config.beatsPerBar);
      this.metronome.start();
      this.startRandomBpmVariation();
      this.emitState();
      if (prevPhase === TrainingPhase.running) {
        this.runIntervalWorkTimer();
      } else {
        this.runRestTimer();
      }
      return;
    }

    this.phase = TrainingPhase.running;
    this.metronome.configure(this.beatIntervalMs(), this.config.beatsPerBar);
    this.metronome.start();
    this.startDurationTracking();
    this.startRandomBpmVariation();
    this.emitState();
  }

  stop(): void {
    this.runId++;
    this.metronome.stop();
    this.metronome.removeListener(this.boundOnBeat);
    this.clearTimers();
    this.phase = TrainingPhase.finished;
    this.emitState();
  }

  dispose(): void {
    this.runId++;
    this.handler = {};
    this.metronome.stop();
    this.metronome.removeListener(this.boundOnBeat);
    this.clearTimers();
  }

  private clearTimers(): void {
    if (this.durationTimer !== null) { clearInterval(this.durationTimer); this.durationTimer = null; }
    if (this.bpmTimer !== null) { clearInterval(this.bpmTimer); this.bpmTimer = null; }
    if (this.progressiveTimer !== null) { clearInterval(this.progressiveTimer); this.progressiveTimer = null; }
  }

  /** Advance the 1-second clock and accumulate BPM samples for the average. */
  private tickSecond(): void {
    this.elapsedSeconds++;
    this.totalElapsedSeconds++;
    this.bpmSum += this.currentBpm;
    this.bpmSamples++;
  }

  private getAvgBpm(): number {
    return this.bpmSamples > 0 ? Math.round(this.bpmSum / this.bpmSamples) : this.currentBpm;
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  private beatIntervalMs(): number {
    return 60000 / this.currentBpm / this.config.beatSubdivision;
  }

  private onBeat(beat: BeatEvent): void {
    this.beatCount++;
    this.beatsSinceLastSignal++;
    this.handler.beat?.(beat);
    this.handler.tick?.();

    // Direction signals only fire while actively training, never during rest
    if (this.phase !== TrainingPhase.running) return;

    if (this.beatsSinceLastSignal >= this.config.minBeatsToChange) {
      const maxBeats = this.config.maxBeatsToChange;
      const chance = this.beatsSinceLastSignal >= maxBeats
        ? 1
        : 1 / (maxBeats - this.beatsSinceLastSignal + 1);
      if (Math.random() < chance) {
        this.fireSignal();
      }
    }
  }

  private fireSignal(): void {
    this.beatsSinceLastSignal = 0;
    this.signalCount++;

    const directions = getActiveDirections(this.config.directionCount);
    let dir: Direction;
    if (directions.length > 1 && this.lastDirection !== null) {
      const others = directions.filter(d => d !== this.lastDirection);
      dir = others[Math.floor(Math.random() * others.length)];
    } else {
      dir = directions[Math.floor(Math.random() * directions.length)];
    }
    this.lastDirection = dir;

    const signalType = this.pickSignalType(dir);
    this.handler.signal?.({ direction: dir, signalType });
  }

  private pickSignalType(dir: Direction): DirectionSignalType {
    if (this.config.signalSoundType === SignalSoundType.voiceDirection) {
      switch (dir) {
        case Direction.forward: return DirectionSignalType.dirForward;
        case Direction.backward: return DirectionSignalType.dirBackward;
        case Direction.left: return DirectionSignalType.dirLeft;
        case Direction.right: return DirectionSignalType.dirRight;
      }
    }
    return DirectionSignalType.alert;
  }

  private startRandomBpmVariation(): void {
    if (!this.config.enableRandomBpm) return;
    if (this.bpmTimer !== null) {
      clearInterval(this.bpmTimer);
      this.bpmTimer = null;
    }
    const interval = Math.max(1500, Math.round(this.beatIntervalMs() * this.config.beatsPerBar * 2));
    this.bpmTimer = setInterval(() => {
      if (this.phase !== TrainingPhase.running) return;
      const range = Math.round(this.baseBpm * this.config.randomBpmPercent / 100);
      const minBpm = Math.max(40, this.baseBpm - range);
      const maxBpm = Math.min(500, this.baseBpm + range);
      this.currentBpm = minBpm + Math.floor(Math.random() * (maxBpm - minBpm + 1));
      this.metronome.configure(this.beatIntervalMs(), this.config.beatsPerBar);
      this.emitState();
    }, interval);
  }

  private startDurationTracking(): void {
    this.clearTimers();

    if (this.config.mode === TrainingMode.free) {
      this.durationTimer = setInterval(() => {
        this.tickSecond();
        this.emitState();
      }, 1000);
    } else if (this.config.mode === TrainingMode.timed) {
      const totalSecs = this.config.trainingDuration * 60;
      this.durationTimer = setInterval(() => {
        this.tickSecond();
        this.emitState();
        this.checkCountdown(totalSecs);
        if (this.elapsedSeconds >= totalSecs) {
          this.handler.endBell?.();
          this.stop();
        }
      }, 1000);
    } else if (this.config.mode === TrainingMode.progressive) {
      this.durationTimer = setInterval(() => {
        this.tickSecond();
        this.emitState();
      }, 1000);
      this.progressiveTimer = setInterval(() => {
        if (this.phase === TrainingPhase.running && this.baseBpm < 500) {
          this.baseBpm = Math.min(500, this.baseBpm + 5);
          this.currentBpm = this.baseBpm;
          this.metronome.configure(this.beatIntervalMs(), this.config.beatsPerBar);
          this.emitState();
        }
      }, 20000);
    } else if (this.config.mode === TrainingMode.interval) {
      this.startIntervalWorkPhase();
    }
  }

  private checkCountdown(totalSecs: number): void {
    const remaining = totalSecs - this.elapsedSeconds;
    if (remaining <= 10 && remaining > 5 && !this.countdown10Fired) {
      this.countdown10Fired = true;
      this.handler.countdown?.({ remainingSeconds: remaining });
    } else if (remaining <= 5 && remaining > 0 && !this.countdown5Fired) {
      this.countdown5Fired = true;
      this.handler.countdown?.({ remainingSeconds: remaining });
    }
  }

  private startIntervalWorkPhase(): void {
    if (this.durationTimer !== null) {
      clearInterval(this.durationTimer);
      this.durationTimer = null;
    }
    this.elapsedSeconds = 0;
    this.beatsSinceLastSignal = 0;
    this.countdown10Fired = false;
    this.countdown5Fired = false;
    this.phase = TrainingPhase.running;
    this.emitState();
    this.runIntervalWorkTimer();
  }

  private runIntervalWorkTimer(): void {
    this.durationTimer = setInterval(() => {
      this.tickSecond();
      this.emitState();
      this.checkCountdown(this.config.intervalWorkSeconds);
      if (this.elapsedSeconds >= this.config.intervalWorkSeconds) {
        if (this.roundNumber >= this.config.intervalRounds) {
          this.handler.endBell?.();
          this.stop();
        } else {
          this.startRestPhase();
        }
      }
    }, 1000);
  }

  private startRestPhase(): void {
    if (this.durationTimer !== null) {
      clearInterval(this.durationTimer);
      this.durationTimer = null;
    }
    this.elapsedSeconds = 0;
    this.beatsSinceLastSignal = 0;
    this.countdown10Fired = false;
    this.countdown5Fired = false;
    this.phase = TrainingPhase.rest;
    this.emitState();
    this.runRestTimer();
  }

  private runRestTimer(): void {
    this.durationTimer = setInterval(() => {
      this.tickSecond();
      this.emitState();
      if (this.elapsedSeconds >= this.config.intervalRestSeconds) {
        this.roundNumber++;
        this.startIntervalWorkPhase();
      }
    }, 1000);
  }

  private emitState(): void {
    let totalSecs = 0;
    if (this.config.mode === TrainingMode.timed) {
      totalSecs = this.config.trainingDuration * 60;
    }
    this.handler.state?.({
      phase: this.phase,
      elapsedSeconds: this.elapsedSeconds,
      totalSeconds: totalSecs,
      beatCount: this.beatCount,
      signalCount: this.signalCount,
      currentBpm: this.currentBpm,
      roundNumber: this.roundNumber,
      totalRounds: this.config.mode === TrainingMode.interval ? this.config.intervalRounds : 1,
      lastDirection: this.lastDirection,
      totalElapsedSeconds: this.totalElapsedSeconds,
      avgBpm: this.getAvgBpm(),
    });
  }
}
