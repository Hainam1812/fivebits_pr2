class RetroSoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'square',
    volume = 0.08,
    delay = 0
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const startTime = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  public playClick(): void {
    this.playTone(620, 0.06, 'square', 0.06);
  }

  public playSelect(): void {
    this.playTone(523.25, 0.06, 'square', 0.06, 0);
    this.playTone(783.99, 0.08, 'square', 0.06, 0.055);
  }

  public playCountdownBeep(isGo = false): void {
    if (isGo) {
      this.playTone(880, 0.14, 'square', 0.09, 0);
      this.playTone(1174.66, 0.18, 'square', 0.08, 0.08);
    } else {
      this.playTone(440, 0.11, 'square', 0.07);
    }
  }

  public playTimerTick(): void {
    this.playTone(330, 0.05, 'triangle', 0.06);
  }

  public playChargeStep(step: number): void {
    const notes = [587.33, 739.99, 880];
    const freq = notes[Math.min(Math.max(step - 1, 0), notes.length - 1)];
    this.playTone(freq, 0.07, 'square', 0.05);
  }

  public playWin(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      this.playTone(freq, idx === 3 ? 0.28 : 0.1, 'square', 0.09, idx * 0.09);
    });
  }

  public playLose(): void {
    const notes = [392.0, 369.99, 349.23, 293.66];
    notes.forEach((freq, idx) => {
      this.playTone(freq, idx === 3 ? 0.34 : 0.14, 'sawtooth', 0.07, idx * 0.13);
    });
  }
}

export const sfx = new RetroSoundEngine();
