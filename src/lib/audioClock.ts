import { BEAT_CONFIG } from '../config';

type AudioTimestampCtx = AudioContext & {
  getOutputTimestamp?: () => { contextTime?: number; performanceTime?: number };
  outputLatency?: number;
};

let sharedAudioCtx: AudioContext | null = null;

/**
 * Lấy hoặc khởi tạo AudioContext dùng chung (gọi sau cử chỉ đầu tiên của người dùng).
 */
export function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    try {
      sharedAudioCtx = new AudioCtx({ latencyHint: 'interactive' });
    } catch {
      try {
        sharedAudioCtx = new AudioCtx();
      } catch {
        return null;
      }
    }
  }
  return sharedAudioCtx;
}

export async function unlockSharedAudioContext(): Promise<{
  ctx: AudioContext | null;
  blocked: boolean;
}> {
  const ctx = getSharedAudioContext();
  if (!ctx) return { ctx: null, blocked: true };
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return { ctx, blocked: true };
    }
  }
  return { ctx, blocked: ctx.state !== 'running' };
}

/**
 * Worker timer inline nhỏ (25ms) để bộ lập lịch âm thanh nhìn trước 150ms không bị trễ
 * khi luồng chính vẽ canvas hoặc chạy animation. Tự fallback về setInterval nếu bị chặn.
 */
class InlineSchedulerTimer {
  private worker: Worker | null = null;
  private blobUrl: string | null = null;
  private fallbackTimer: number | null = null;
  private onTick: (() => void) | null = null;
  private running = false;

  public start(intervalMs: number, cb: () => void): void {
    this.stop();
    this.onTick = cb;
    this.running = true;

    if (typeof Worker !== 'undefined' && typeof Blob !== 'undefined') {
      try {
        const src = `
          var id = null;
          self.onmessage = function(e) {
            if (!e.data) return;
            if (e.data.cmd === 'start') {
              if (id !== null) clearInterval(id);
              id = setInterval(function() { self.postMessage('tick'); }, e.data.ms || 25);
            } else if (e.data.cmd === 'stop') {
              if (id !== null) { clearInterval(id); id = null; }
            }
          };
        `;
        const blob = new Blob([src], { type: 'text/javascript' });
        this.blobUrl = URL.createObjectURL(blob);
        this.worker = new Worker(this.blobUrl);
        this.worker.onmessage = () => {
          if (this.running) this.onTick?.();
        };
        this.worker.onerror = () => {
          this.switchToFallbackInterval(intervalMs);
        };
        this.worker.postMessage({ cmd: 'start', ms: intervalMs });
        return;
      } catch {
        this.cleanupWorker();
      }
    }

    this.switchToFallbackInterval(intervalMs);
  }

  private switchToFallbackInterval(intervalMs: number): void {
    this.cleanupWorker();
    if (!this.running) return;
    this.fallbackTimer = window.setInterval(() => {
      if (this.running) this.onTick?.();
    }, intervalMs);
  }

  private cleanupWorker(): void {
    if (this.worker) {
      try {
        this.worker.postMessage({ cmd: 'stop' });
        this.worker.terminate();
      } catch {
        // ignore
      }
      this.worker = null;
    }
    if (this.blobUrl) {
      try {
        URL.revokeObjectURL(this.blobUrl);
      } catch {
        // ignore
      }
      this.blobUrl = null;
    }
  }

  public stop(): void {
    this.running = false;
    this.onTick = null;
    this.cleanupWorker();
    if (this.fallbackTimer !== null) {
      window.clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
  }
}

export class AudioClock {
  private ctx: AudioContext | null = null;
  private startCtxSec = 0; // t0 trong ctx.currentTime
  private anchorSongMs = 0;
  private anchorPerfMs = 0;
  private lastResyncPerfMs = 0;
  private smoothCorrectionMs = 0;
  private paused = false;
  private pausedSongMs = 0;
  private started = false;
  private audioOffsetMs = 0;
  private lastDriftMs = 0;

  private schedulerTimer = new InlineSchedulerTimer();

  public setAudioOffsetMs(offsetMs: number): void {
    this.audioOffsetMs = Math.min(
      BEAT_CONFIG.AUDIO_OFFSET_MAX,
      Math.max(BEAT_CONFIG.AUDIO_OFFSET_MIN, offsetMs)
    );
  }

  public getAudioOffsetMs(): number {
    return this.audioOffsetMs;
  }

  public getContext(): AudioContext | null {
    return this.ctx;
  }

  public getStartContextTime(): number {
    return this.startCtxSec;
  }

  public isRunning(): boolean {
    return this.started && !this.paused;
  }

  public isPaused(): boolean {
    return this.paused;
  }

  public getClockDriftMs(): number {
    return Math.round(this.lastDriftMs * 100) / 100;
  }

  private sampleOutputAnchor(): { ctxTimeSec: number; perfMs: number } | null {
    const ctx = this.ctx as AudioTimestampCtx | null;
    if (!ctx) return null;
    const nowPerf = performance.now();

    if (typeof ctx.getOutputTimestamp === 'function') {
      try {
        const ts = ctx.getOutputTimestamp();
        if (
          ts &&
          typeof ts.contextTime === 'number' &&
          Number.isFinite(ts.contextTime) &&
          typeof ts.performanceTime === 'number' &&
          Number.isFinite(ts.performanceTime) &&
          ts.performanceTime > 0
        ) {
          return {
            ctxTimeSec: ts.contextTime,
            perfMs: ts.performanceTime,
          };
        }
      } catch {
        // Fallback bên dưới
      }
    }

    const latencySec =
      typeof ctx.outputLatency === 'number' && Number.isFinite(ctx.outputLatency)
        ? ctx.outputLatency
        : typeof ctx.baseLatency === 'number' && Number.isFinite(ctx.baseLatency)
          ? ctx.baseLatency
          : 0;
    return {
      ctxTimeSec: ctx.currentTime - latencySec,
      perfMs: nowPerf,
    };
  }

  /**
   * Bắt đầu bài tại t0 = ctx.currentTime + 0.3s (trừ phi truyền leadSec khác)
   */
  public start(
    ctx: AudioContext,
    leadSec = 0.3,
    startFromSongMs = 0,
    onSchedulerTick?: () => void
  ): number {
    this.stop();
    this.ctx = ctx;
    this.startCtxSec = ctx.currentTime + leadSec - startFromSongMs / 1000;
    this.paused = false;
    this.started = true;
    this.smoothCorrectionMs = 0;
    this.lastDriftMs = 0;

    const anchor = this.sampleOutputAnchor();
    if (anchor) {
      this.anchorPerfMs = anchor.perfMs;
      this.anchorSongMs = (anchor.ctxTimeSec - this.startCtxSec) * 1000;
      this.lastResyncPerfMs = performance.now();
    } else {
      this.anchorPerfMs = performance.now();
      this.anchorSongMs = -leadSec * 1000 + startFromSongMs;
      this.lastResyncPerfMs = this.anchorPerfMs;
    }

    if (onSchedulerTick) {
      onSchedulerTick();
      this.schedulerTimer.start(25, onSchedulerTick);
    }

    return this.startCtxSec;
  }

  /**
   * Đồng bộ lại đồng hồ từ AudioContext mỗi ~1 giây và hiệu chỉnh mượt tối đa ±2ms mỗi khung.
   */
  public updateFrame(nowPerf = performance.now()): number {
    if (!this.started) return 0;
    if (this.paused) return this.pausedSongMs;

    if (nowPerf - this.lastResyncPerfMs >= 1000) {
      this.lastResyncPerfMs = nowPerf;
      const anchor = this.sampleOutputAnchor();
      if (anchor) {
        const predictedSongMs = this.anchorSongMs + (anchor.perfMs - this.anchorPerfMs);
        const actualOutputSongMs = (anchor.ctxTimeSec - this.startCtxSec) * 1000;
        const drift = actualOutputSongMs - predictedSongMs;
        this.lastDriftMs = drift;
        if (Math.abs(drift) > 0.25 && Math.abs(drift) < 500) {
          this.smoothCorrectionMs += drift;
        } else if (Math.abs(drift) >= 500) {
          // Nhảy lớn bất thường (ví dụ resume sau suspend hệ thống) -> neo lại trực tiếp
          this.anchorPerfMs = anchor.perfMs;
          this.anchorSongMs = actualOutputSongMs;
          this.smoothCorrectionMs = 0;
        }
      }
    }

    // Áp dụng hiệu chỉnh mượt tối đa 2ms mỗi khung hình để nốt không bị giật
    if (Math.abs(this.smoothCorrectionMs) > 0.01) {
      const step = Math.max(-2, Math.min(2, this.smoothCorrectionMs));
      this.anchorSongMs += step;
      this.smoothCorrectionMs -= step;
    }

    return this.songTimeAt(nowPerf);
  }

  /**
   * Chuyển mốc thời gian performance.now() (như event.timeStamp hoặc frameT) sang thời gian bài hát (ms).
   */
  public songTimeAt(perfT: number): number {
    if (!this.started) return 0;
    if (this.paused) return this.pausedSongMs;
    const rawMs = this.anchorSongMs + (perfT - this.anchorPerfMs);
    return rawMs - this.audioOffsetMs;
  }

  /**
   * Thời gian AudioContext tương ứng với một mốc songTimeMs (ms).
   */
  public contextTimeForSongMs(songTimeMs: number): number {
    return this.startCtxSec + songTimeMs / 1000;
  }

  public async pause(): Promise<void> {
    if (!this.started || this.paused) return;
    this.pausedSongMs = this.songTimeAt(performance.now());
    this.paused = true;
    this.schedulerTimer.stop();
    if (this.ctx && this.ctx.state === 'running') {
      try {
        await this.ctx.suspend();
      } catch {
        // ignore
      }
    }
  }

  public async resume(
    leadSec = 0,
    onSchedulerTick?: () => void
  ): Promise<void> {
    if (!this.started || !this.paused || !this.ctx) return;
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // ignore
      }
    }
    this.startCtxSec =
      this.ctx.currentTime + leadSec - (this.pausedSongMs + this.audioOffsetMs) / 1000;
    const anchor = this.sampleOutputAnchor();
    if (anchor) {
      this.anchorPerfMs = anchor.perfMs;
      this.anchorSongMs = (anchor.ctxTimeSec - this.startCtxSec) * 1000;
    } else {
      this.anchorPerfMs = performance.now();
      this.anchorSongMs = this.pausedSongMs + this.audioOffsetMs - leadSec * 1000;
    }
    this.smoothCorrectionMs = 0;
    this.lastResyncPerfMs = performance.now();
    this.paused = false;

    if (onSchedulerTick) {
      onSchedulerTick();
      this.schedulerTimer.start(25, onSchedulerTick);
    }
  }

  public stop(): void {
    this.started = false;
    this.paused = false;
    this.pausedSongMs = 0;
    this.smoothCorrectionMs = 0;
    this.lastDriftMs = 0;
    this.schedulerTimer.stop();
  }
}
