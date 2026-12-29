import Taro from '@tarojs/taro';
import { DirectionSignalType } from '../models/config';
import * as Tone from './toneGenerator';

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function toBase64(bytes: Uint8Array): string {
  const len = bytes.length;
  let result = '';
  for (let i = 0; i < len; i += 3) {
    const a = bytes[i];
    const b = i + 1 < len ? bytes[i + 1] : 0;
    const c = i + 2 < len ? bytes[i + 2] : 0;
    result += BASE64_CHARS[a >> 2];
    result += BASE64_CHARS[((a & 3) << 4) | (b >> 4)];
    result += i + 1 < len ? BASE64_CHARS[((b & 15) << 2) | (c >> 6)] : '=';
    result += i + 2 < len ? BASE64_CHARS[c & 63] : '=';
  }
  return result;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  return 'data:audio/wav;base64,' + toBase64(new Uint8Array(buffer));
}

class AudioManager {
  // Dedicated tick pool so high-BPM ticks never interrupt direction signals or end bells
  private tickPool: Taro.InnerAudioContext[] = [];
  private fxPlayer: Taro.InnerAudioContext | null = null;
  private poolIndex = 0;
  private tickDataUri = '';
  private signalUris: Record<string, string> = {};
  private countInUris: Record<number, string> = {};
  private countInStartUri = '';
  private countdownWarningUri = '';
  private countdownFinalUri = '';
  private endBellUri = '';
  private initialized = false;
  private muted = false;

  init(): void {
    if (this.initialized) return;
    this.initialized = true;

    this.tickDataUri = arrayBufferToBase64(Tone.tickWav());
    this.countInUris[3] = arrayBufferToBase64(Tone.countIn3Wav());
    this.countInUris[2] = arrayBufferToBase64(Tone.countIn2Wav());
    this.countInUris[1] = arrayBufferToBase64(Tone.countIn1Wav());
    this.countInStartUri = arrayBufferToBase64(Tone.countInStartWav());
    this.countdownWarningUri = arrayBufferToBase64(Tone.countdownWarningWav());
    this.countdownFinalUri = arrayBufferToBase64(Tone.countdownFinalWav());
    this.endBellUri = arrayBufferToBase64(Tone.endBellWav());

    const signalTypes = Object.values(DirectionSignalType);
    for (const type of signalTypes) {
      this.signalUris[type] = arrayBufferToBase64(Tone.signalWav(type as DirectionSignalType));
    }

    // Pre-create dedicated tick pool (5 contexts) + 1 dedicated FX context
    for (let i = 0; i < 5; i++) {
      const ctx = Taro.createInnerAudioContext();
      this.tickPool.push(ctx);
    }
    this.fxPlayer = Taro.createInnerAudioContext();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  private getNextTickPlayer(): Taro.InnerAudioContext {
    this.poolIndex = (this.poolIndex + 1) % this.tickPool.length;
    return this.tickPool[this.poolIndex];
  }

  private playFx(uri: string, volume: number): void {
    if (!this.initialized || !this.fxPlayer || !uri || this.muted || volume <= 0) return;
    this.fxPlayer.stop();
    this.fxPlayer.src = uri;
    this.fxPlayer.volume = Math.max(0, Math.min(1, volume));
    this.fxPlayer.play();
  }

  playTick(volume: number): void {
    if (!this.initialized || this.tickPool.length === 0 || this.muted || volume <= 0) return;
    const player = this.getNextTickPlayer();
    player.stop();
    player.src = this.tickDataUri;
    player.volume = Math.max(0, Math.min(1, volume));
    player.play();
  }

  playSignal(type: DirectionSignalType, volume: number): void {
    this.playFx(this.signalUris[type], volume);
  }

  /** Audition a signal sound from the settings screen (auto-initializes if needed). */
  previewSignal(type: DirectionSignalType, volume: number): void {
    if (!this.initialized) {
      this.init();
    }
    const prevMuted = this.muted;
    this.muted = false;
    this.playFx(this.signalUris[type], volume);
    this.muted = prevMuted;
  }

  playCountInBeep(num: number, volume: number): void {
    const uri = num > 0 ? this.countInUris[num] : this.countInStartUri;
    this.playFx(uri, volume);
  }

  playCountdownWarning(volume: number): void {
    this.playFx(this.countdownWarningUri, volume);
  }

  playCountdownFinal(volume: number): void {
    this.playFx(this.countdownFinalUri, volume);
  }

  playEndBell(volume: number): void {
    this.playFx(this.endBellUri, volume);
  }

  destroy(): void {
    for (const p of this.tickPool) {
      p.destroy();
    }
    this.tickPool = [];
    if (this.fxPlayer) {
      this.fxPlayer.destroy();
      this.fxPlayer = null;
    }
    this.initialized = false;
    this.muted = false;
  }
}

export const audioManager = new AudioManager();
