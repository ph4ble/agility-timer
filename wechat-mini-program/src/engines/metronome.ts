export interface BeatEvent {
  beatNumber: number;
  isFirstBeat: boolean;
  isCountIn: boolean;
}

type BeatListener = (event: BeatEvent) => void;

export class Metronome {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private beatCount = 0;
  private beatsPerBar = 4;
  private intervalMs = 500;
  private nextBeatTime = 0;
  private listeners: BeatListener[] = [];
  private running = false;

  get isRunning(): boolean {
    return this.running;
  }

  get currentIntervalMs(): number {
    return this.intervalMs;
  }

  configure(beatIntervalMs: number, beatsPerBar: number = 4): void {
    const safeInterval = Math.max(50, beatIntervalMs);
    this.intervalMs = safeInterval;
    this.beatsPerBar = Math.max(1, beatsPerBar);
    // If already running, reschedule the next beat using the updated interval immediately
    if (this.running && this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
      const now = Date.now();
      this.nextBeatTime = now + this.intervalMs;
      this.scheduleNext(this.intervalMs);
    }
  }

  onBeat(fn: BeatListener): void {
    if (!this.listeners.includes(fn)) {
      this.listeners.push(fn);
    }
  }

  removeListener(fn: BeatListener): void {
    this.listeners = this.listeners.filter(l => l !== fn);
  }

  start(): void {
    this.stop();
    this.beatCount = 0;
    this.running = true;
    // Fire first beat immediately, then schedule subsequent beats with drift compensation
    this.timer = setTimeout(() => {
      if (!this.running) return;
      this.nextBeatTime = Date.now();
      this.emitAndSchedule();
    }, 0);
  }

  private emitAndSchedule(): void {
    if (!this.running) return;
    this.beatCount++;
    const isFirst = (this.beatCount - 1) % this.beatsPerBar === 0;
    const event: BeatEvent = {
      beatNumber: this.beatCount,
      isFirstBeat: isFirst,
      isCountIn: false,
    };
    for (const fn of this.listeners) {
      fn(event);
    }
    if (!this.running) return;

    const now = Date.now();
    this.nextBeatTime += this.intervalMs;
    // If the event loop stalled longer than one beat, re-anchor to avoid burst catch-up
    if (this.nextBeatTime < now) {
      this.nextBeatTime = now + this.intervalMs;
    }
    const delay = Math.max(0, this.nextBeatTime - now);
    this.scheduleNext(delay);
  }

  private scheduleNext(delayMs: number): void {
    this.timer = setTimeout(() => {
      this.emitAndSchedule();
    }, delayMs);
  }

  stop(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.running = false;
  }

  reset(): void {
    this.stop();
    this.beatCount = 0;
  }
}
