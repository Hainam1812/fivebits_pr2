import type { BeatChart, PoseId } from '../types';
import type { AudioClock } from './audioClock';

export interface ChiptuneSongProfile {
  rootMidi: number;
  chords: number[][]; // các cấp hợp âm theo số bước bán cung từ rootMidi
  bassPattern: number[]; // index vào hợp âm hoặc offset
  arpPattern: number[];
  drumPattern: string; // 16 bước/khuông: K=kick, S=snare, H=hat, B=kick+hat, X=snare+hat, .=nghỉ
}

// Thang âm ngũ cung trưởng (semitones) ánh xạ cho poseId 1..5 khi người chơi "hát" trúng nhịp
const PENTATONIC_OFFSETS: Record<PoseId, number> = {
  1: 12, // Octave root
  2: 14, // 2nd
  3: 16, // 3rd
  4: 19, // 5th
  5: 21, // 6th
};

export const SONG_PROFILES: Record<string, ChiptuneSongProfile> = {
  'tutorial-beat': {
    rootMidi: 48, // C3
    chords: [
      [0, 4, 7], // I (C)
      [7, 11, 14], // V (G)
      [9, 12, 16], // vi (Am)
      [5, 9, 12], // IV (F)
    ],
    bassPattern: [0, 0, 2, 0, 1, 1, 2, 0],
    arpPattern: [0, 1, 2, 1, 0, 1, 2, 1],
    drumPattern: 'B.H.X.H.B.H.X.H.',
  },
  'pixel-groove': {
    rootMidi: 45, // A2
    chords: [
      [0, 3, 7], // i (Am)
      [5, 8, 12], // iv (Dm)
      [8, 12, 15], // VI (F)
      [7, 11, 14], // V (E)
    ],
    bassPattern: [0, 2, 0, 1, 0, 2, 1, 2],
    arpPattern: [0, 1, 2, 1, 2, 1, 0, 2],
    drumPattern: 'B.HBX.H.BHB.X.HH',
  },
  'meme-rush': {
    rootMidi: 50, // D3
    chords: [
      [0, 3, 7], // i (Dm)
      [10, 14, 17], // VII (C)
      [8, 12, 15], // VI (Bb)
      [7, 11, 14], // V (A)
    ],
    bassPattern: [0, 0, 2, 1, 0, 2, 1, 2],
    arpPattern: [0, 2, 1, 2, 0, 1, 2, 0],
    drumPattern: 'BHHBXHHBBHHBXHXH',
  },
  'love-play': {
    rootMidi: 53, // F3
    chords: [
      [0, 4, 7], // I (F)
      [7, 11, 14], // V (C)
      [9, 12, 16], // vi (Dm)
      [5, 9, 12], // IV (Bb)
    ],
    bassPattern: [0, 2, 1, 2, 0, 1, 2, 1],
    arpPattern: [0, 1, 2, 1, 2, 1, 0, 1],
    drumPattern: 'B.H.X.HHB.HBX.H.',
  },
};

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export class ChiptuneEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private volume = 0.75;
  private muted = false;

  private songId = 'tutorial-beat';
  private bpm = 100;
  private totalDurationMs = 60000;
  private scheduledStep = 0; // Bước 16th-note (1/4 phách), tính từ -16 (4 phách đếm nhịp)
  private nextStepSongMs = 0;
  private leadMuteUntilCtx = 0;
  private withBacking = true;

  private ensureAudioGraph(ctx: AudioContext): void {
    if (this.ctx === ctx && this.masterGain && this.compressor) {
      return;
    }
    this.ctx = ctx;

    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.setValueAtTime(-16, ctx.currentTime);
    this.compressor.knee.setValueAtTime(18, ctx.currentTime);
    this.compressor.ratio.setValueAtTime(6, ctx.currentTime);
    this.compressor.attack.setValueAtTime(0.004, ctx.currentTime);
    this.compressor.release.setValueAtTime(0.14, ctx.currentTime);

    this.masterGain = ctx.createGain();
    this.masterGain.gain.setValueAtTime(
      this.muted ? 0 : this.volume,
      ctx.currentTime
    );

    this.compressor.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);

    // Tạo noise buffer ngắn một lần cho trống snare/hi-hat
    const sr = ctx.sampleRate || 44100;
    const len = Math.floor(sr * 0.25);
    const buf = ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  public setVolume(vol: number): void {
    this.volume = Math.min(1, Math.max(0, vol));
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.volume,
        this.ctx.currentTime,
        0.02
      );
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.volume,
        this.ctx.currentTime,
        0.015
      );
    }
  }

  public prepareSong(
    ctx: AudioContext,
    chart: BeatChart,
    totalDurationMs: number,
    startBeatOffset = -4,
    withBacking = true
  ): void {
    this.ensureAudioGraph(ctx);
    this.songId = chart.id;
    this.bpm = chart.bpm;
    this.totalDurationMs = totalDurationMs;
    this.scheduledStep = startBeatOffset * 4; // 4 bước 16th mỗi phách
    this.nextStepSongMs = (this.scheduledStep / 4) * (60000 / this.bpm);
    this.leadMuteUntilCtx = 0;
    this.withBacking = withBacking;
  }

  public resetStepCursorToSongMs(songMs: number): void {
    const stepMs = 60000 / this.bpm / 4;
    const stepIdx = Math.ceil(songMs / stepMs);
    this.scheduledStep = stepIdx;
    this.nextStepSongMs = stepIdx * stepMs;
  }

  /**
   * Được gọi mỗi ~25ms từ Inline Worker timer với cửa sổ nhìn trước 150ms.
   */
  public scheduleLookahead(clock: AudioClock, lookaheadMs = 150): void {
    if (!this.ctx || !this.compressor || !clock.isRunning()) return;
    const songMs = clock.songTimeAt(performance.now());
    const horizonMs = songMs + lookaheadMs;
    const stepMs = 60000 / this.bpm / 4;
    const profile = SONG_PROFILES[this.songId] ?? SONG_PROFILES['tutorial-beat'];

    while (this.nextStepSongMs <= horizonMs && this.nextStepSongMs <= this.totalDurationMs + 400) {
      const whenCtx = clock.contextTimeForSongMs(this.nextStepSongMs);
      if (whenCtx >= this.ctx.currentTime - 0.02) {
        this.scheduleStep(this.scheduledStep, Math.max(this.ctx.currentTime, whenCtx), stepMs / 1000, profile);
      }
      this.scheduledStep += 1;
      this.nextStepSongMs = this.scheduledStep * stepMs;
    }
  }

  private scheduleStep(
    step: number,
    when: number,
    stepDurSec: number,
    profile: ChiptuneSongProfile
  ): void {
    if (step < 0) {
      // 4 phách đếm nhịp mở đầu (-16, -12, -8, -4)
      if (step % 4 === 0) {
        const beatLeft = Math.abs(step) / 4;
        this.playMetronomeTick(when, beatLeft === 1);
      }
      return;
    }

    if (!this.withBacking) {
      return;
    }

    const barIndex = Math.floor(step / 16);
    const stepInBar = step % 16;
    const chord = profile.chords[barIndex % profile.chords.length];

    // Trống 16 bước
    const dChar = profile.drumPattern[stepInBar] ?? '.';
    if (dChar === 'K' || dChar === 'B') this.playKick(when);
    if (dChar === 'S' || dChar === 'X') this.playSnare(when);
    if (dChar === 'H' || dChar === 'B' || dChar === 'X') {
      this.playHat(when, stepInBar % 4 === 2 ? 0.045 : 0.025);
    }

    // Bass (mỗi 8th note = bước chẵn)
    if (stepInBar % 2 === 0) {
      const degreeIdx = profile.bassPattern[(stepInBar / 2) % profile.bassPattern.length];
      const bassNote = profile.rootMidi + chord[degreeIdx % chord.length];
      this.playOsc(when, midiToFreq(bassNote), stepDurSec * 1.65, 'triangle', 0.22);
    }

    // Arp nhẹ trên nốt 16th hoặc 8th
    const arpDegree = profile.arpPattern[stepInBar % profile.arpPattern.length];
    const arpMidi = profile.rootMidi + 12 + chord[arpDegree % chord.length];
    const arpVol = when < this.leadMuteUntilCtx ? 0.025 : 0.065;
    this.playOsc(when, midiToFreq(arpMidi), stepDurSec * 0.85, 'square', arpVol);
  }

  public playMetronomeTick(when?: number, accent = false): void {
    if (!this.ctx || !this.compressor) return;
    const t = when ?? this.ctx.currentTime;
    this.playOsc(t, accent ? 1046.5 : 740, 0.07, 'square', accent ? 0.16 : 0.11);
  }

  /**
   * Phát nốt lead ngũ cung đúng lúc nhấn trúng nhịp ("hát" theo pose của làn).
   */
  public playPoseHit(pose: PoseId, quality: 'sick' | 'good' | 'bad'): void {
    if (!this.ctx || !this.compressor) return;
    const profile = SONG_PROFILES[this.songId] ?? SONG_PROFILES['tutorial-beat'];
    const now = this.ctx.currentTime;
    const offset = PENTATONIC_OFFSETS[pose] ?? 12;
    const midi = profile.rootMidi + 12 + offset;
    const freq = midiToFreq(midi);
    const vol = quality === 'sick' ? 0.18 : quality === 'good' ? 0.14 : 0.09;
    this.playOsc(now, freq, 0.16, 'square', vol);
    if (quality === 'sick') {
      this.playOsc(now + 0.02, freq * 1.5, 0.11, 'triangle', 0.08);
    }
  }

  /**
   * Hụt nhịp hoặc sai pose: lead im ngắn + phát âm hụt trầm.
   */
  public playMissOrWrong(isWrongMeme: boolean): void {
    if (!this.ctx || !this.compressor) return;
    const now = this.ctx.currentTime;
    this.leadMuteUntilCtx = now + 0.28;
    if (isWrongMeme) {
      this.playOsc(now, 210, 0.11, 'sawtooth', 0.14);
      this.playOsc(now + 0.05, 145, 0.14, 'sawtooth', 0.12);
    } else {
      this.playOsc(now, 160, 0.12, 'triangle', 0.11);
    }
  }

  /**
   * Hiệu ứng "tape stop" ngắn khi hết máu (Game Over).
   */
  public playTapeStop(): void {
    if (!this.ctx || !this.compressor) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(380, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.45);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  public playEmptyTap(): void {
    if (!this.ctx || !this.compressor) return;
    this.playOsc(this.ctx.currentTime, 240, 0.03, 'triangle', 0.03);
  }

  private playOsc(
    when: number,
    freq: number,
    durSec: number,
    type: OscillatorType,
    vol: number
  ): void {
    if (!this.ctx || !this.compressor) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, when);
    gain.gain.setValueAtTime(vol, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + durSec);
    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(when);
    osc.stop(when + durSec + 0.015);
  }

  private playKick(when: number): void {
    if (!this.ctx || !this.compressor) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, when);
    osc.frequency.exponentialRampToValueAtTime(42, when + 0.1);
    gain.gain.setValueAtTime(0.32, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.12);
    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(when);
    osc.stop(when + 0.13);
  }

  private playSnare(when: number): void {
    if (!this.ctx || !this.compressor || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(900, when);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.16, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.1);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor);
    src.start(when);
    src.stop(when + 0.11);
  }

  private playHat(when: number, vol = 0.03): void {
    if (!this.ctx || !this.compressor || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(5200, when);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.045);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor);
    src.start(when);
    src.stop(when + 0.05);
  }
}

export const chiptune = new ChiptuneEngine();
