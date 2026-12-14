import bangKhuangUrl from '../assets/beat/music/bang-khuang-105.mp3';
import beautyAndABeatUrl from '../assets/beat/music/beauty-and-a-beat-140.mp3';
import haiPhutHonUrl from '../assets/beat/music/2-phut-hon-128.mp3';
import loveGameUrl from '../assets/beat/music/love-game-130.mp3';

const TRACK_URLS: Record<string, string> = {
  'tutorial-beat': bangKhuangUrl,
  'pixel-groove': beautyAndABeatUrl,
  'meme-rush': haiPhutHonUrl,
  'love-play': loveGameUrl,
};

function decodeDataUrlToArrayBuffer(dataUrl: string): ArrayBuffer | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(0, commaIdx);
    const body = dataUrl.slice(commaIdx + 1);
    if (header.toLowerCase().includes(';base64')) {
      const binary = atob(body);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return bytes.buffer;
    }
    const text = decodeURIComponent(body);
    return new TextEncoder().encode(text).buffer;
  } catch {
    return null;
  }
}

async function loadTrackArrayBuffer(url: string): Promise<ArrayBuffer> {
  if (url.startsWith('data:')) {
    const direct = decodeDataUrlToArrayBuffer(url);
    if (direct) return direct;
  }
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} loading audio track`);
  }
  return res.arrayBuffer();
}

export class BeatMusicEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private activeSource: AudioBufferSourceNode | null = null;
  private volume = 0.75;
  private muted = false;

  private decodedCache = new Map<string, AudioBuffer>();
  private decodeInFlight = new Map<string, Promise<AudioBuffer | null>>();

  public hasTrack(songId: string): boolean {
    return Object.prototype.hasOwnProperty.call(TRACK_URLS, songId);
  }

  private ensureGain(ctx: AudioContext): GainNode {
    if (this.ctx === ctx && this.masterGain) {
      return this.masterGain;
    }
    if (this.masterGain) {
      try {
        this.masterGain.disconnect();
      } catch {
        // ignore
      }
    }
    this.ctx = ctx;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(
      this.muted ? 0 : this.volume * 0.85,
      ctx.currentTime
    );
    gain.connect(ctx.destination);
    this.masterGain = gain;
    return gain;
  }

  public setVolume(vol: number): void {
    this.volume = Math.min(1, Math.max(0, vol));
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.volume * 0.85,
        this.ctx.currentTime,
        0.02
      );
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.volume * 0.85,
        this.ctx.currentTime,
        0.015
      );
    }
  }

  public async preload(
    ctx: AudioContext,
    songId: string
  ): Promise<AudioBuffer | null> {
    const url = TRACK_URLS[songId];
    if (!url) return null;

    const cached = this.decodedCache.get(songId);
    if (cached) return cached;

    const existing = this.decodeInFlight.get(songId);
    if (existing) return existing;

    const promise = (async (): Promise<AudioBuffer | null> => {
      try {
        const raw = await loadTrackArrayBuffer(url);
        const buf = await ctx.decodeAudioData(raw);
        this.decodedCache.set(songId, buf);
        return buf;
      } catch (err) {
        console.warn(`[beatMusic] Failed to decode track ${songId}:`, err);
        return null;
      } finally {
        this.decodeInFlight.delete(songId);
      }
    })();

    this.decodeInFlight.set(songId, promise);
    return promise;
  }

  /**
   * Starts the MP3 backing track aligned to AudioClock's hardware startCtxSec (where songTimeMs === 0).
   */
  public startSynced(
    ctx: AudioContext,
    songId: string,
    startCtxSec: number,
    preloadedBuffer?: AudioBuffer | null
  ): boolean {
    this.stop();

    const buffer = preloadedBuffer ?? this.decodedCache.get(songId) ?? null;
    if (!buffer) return false;

    const gain = this.ensureGain(ctx);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(gain);
    src.onended = () => {
      if (this.activeSource === src) {
        this.activeSource = null;
      }
      try {
        src.disconnect();
      } catch {
        // ignore
      }
    };

    const now = ctx.currentTime;
    if (startCtxSec >= now) {
      src.start(startCtxSec, 0);
    } else {
      const offsetSec = now - startCtxSec;
      if (offsetSec >= buffer.duration - 0.05) {
        try {
          src.disconnect();
        } catch {
          // ignore
        }
        return true;
      }
      src.start(now, offsetSec);
    }

    this.activeSource = src;
    return true;
  }

  public stop(): void {
    if (this.activeSource) {
      const src = this.activeSource;
      this.activeSource = null;
      src.onended = null;
      try {
        src.stop();
      } catch {
        // ignore if already stopped
      }
      try {
        src.disconnect();
      } catch {
        // ignore
      }
    }
  }
}

export const beatMusic = new BeatMusicEngine();
