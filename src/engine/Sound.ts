/**
 * Zero-asset procedural sound effects synthesized with the Web Audio API.
 * The AudioContext is created lazily on the first user gesture.
 */
export class SoundManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private slideSource: AudioBufferSourceNode | null = null;
  private slideGain: GainNode | null = null;
  private slideActive = false;
  private lastWallScrape = 0;
  private lastCrate = 0;
  private readonly volume = 0.55;
  muted = false;

  unlock(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.015);
    }
    if (muted) this.setSliding(false);
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    try {
      const Ctor =
        window.AudioContext ??
        (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      const ctx = new Ctor();
      this.ctx = ctx;
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : this.volume;
      master.connect(ctx.destination);
      this.master = master;

      const length = Math.floor(ctx.sampleRate * 1.2);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buffer;
      return ctx;
    } catch {
      return null;
    }
  }

  private canPlay(): AudioContext | null {
    if (this.muted) return null;
    const ctx = this.ensure();
    if (!ctx) return null;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    return ctx;
  }

  private tone(
    ctx: AudioContext,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    duration: number,
    gain: number,
    delay = 0,
    filterFreq?: number,
  ): void {
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(1, startFreq), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), t0 + duration);
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + Math.min(0.012, duration * 0.25));
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    let node: AudioNode = osc;
    if (filterFreq) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = filterFreq;
      osc.connect(filter);
      node = filter;
    }
    node.connect(env);
    env.connect(this.master!);
    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  }

  private noise(
    ctx: AudioContext,
    duration: number,
    gain: number,
    filterType: BiquadFilterType,
    startFreq: number,
    endFreq: number,
    delay = 0,
    q = 1,
  ): void {
    if (!this.noiseBuffer) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(20, startFreq), t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + Math.min(0.015, duration * 0.3));
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter);
    filter.connect(env);
    env.connect(this.master!);
    src.start(t0, Math.random());
    src.stop(t0 + duration + 0.04);
  }

  playJump(): void {
    const ctx = this.canPlay();
    if (!ctx) return;
    this.tone(ctx, 'triangle', 290, 600, 0.14, 0.11);
    this.noise(ctx, 0.13, 0.045, 'bandpass', 700, 2300, 0, 1.3);
  }

  playWallJump(): void {
    const ctx = this.canPlay();
    if (!ctx) return;
    this.tone(ctx, 'triangle', 220, 480, 0.13, 0.11);
    this.noise(ctx, 0.16, 0.075, 'bandpass', 1400, 500, 0, 1.1);
  }

  playLand(strength = 0.5): void {
    const ctx = this.canPlay();
    if (!ctx) return;
    const g = Math.max(0.04, Math.min(0.14, strength * 0.14));
    this.tone(ctx, 'sine', 150, 55, 0.09, g);
    this.noise(ctx, 0.07, g * 0.35, 'lowpass', 800, 240, 0, 0.8);
  }

  playLedge(): void {
    const ctx = this.canPlay();
    if (!ctx) return;
    this.noise(ctx, 0.06, 0.07, 'bandpass', 1600, 900, 0, 2);
    this.tone(ctx, 'triangle', 190, 260, 0.07, 0.05);
  }

  playBounce(): void {
    const ctx = this.canPlay();
    if (!ctx) return;
    this.tone(ctx, 'sine', 170, 660, 0.2, 0.16);
    this.tone(ctx, 'triangle', 340, 920, 0.26, 0.075, 0.03);
    this.tone(ctx, 'sine', 660, 420, 0.22, 0.07, 0.12);
    this.noise(ctx, 0.1, 0.05, 'bandpass', 2000, 900, 0, 1.4);
  }

  playCrate(): void {
    const ctx = this.canPlay();
    if (!ctx) return;
    const now = performance.now();
    if (now - this.lastCrate < 95) return;
    this.lastCrate = now;
    this.noise(ctx, 0.11, 0.075, 'bandpass', 320, 190, 0, 0.9);
    this.tone(ctx, 'square', 82, 62, 0.08, 0.025, 0, 300);
  }

  playCrumble(): void {
    const ctx = this.canPlay();
    if (!ctx) return;
    this.noise(ctx, 0.24, 0.12, 'lowpass', 900, 180, 0, 0.8);
    this.tone(ctx, 'triangle', 120, 48, 0.2, 0.1);
  }

  playWallScrape(): void {
    const ctx = this.canPlay();
    if (!ctx) return;
    const now = performance.now();
    if (now - this.lastWallScrape < 130) return;
    this.lastWallScrape = now;
    this.noise(ctx, 0.08, 0.035, 'bandpass', 2100, 1300, 0, 2.2);
  }

  playCheckpoint(): void {
    const ctx = this.canPlay();
    if (!ctx) return;
    this.tone(ctx, 'triangle', 660, 660, 0.14, 0.1);
    this.tone(ctx, 'triangle', 990, 990, 0.22, 0.1, 0.08);
    this.noise(ctx, 0.16, 0.028, 'highpass', 3000, 4200, 0.04, 0.7);
  }

  playDeath(): void {
    const ctx = this.canPlay();
    if (!ctx) return;
    this.noise(ctx, 0.28, 0.18, 'lowpass', 2400, 160, 0, 0.8);
    this.tone(ctx, 'sawtooth', 180, 42, 0.3, 0.1, 0, 700);
    this.tone(ctx, 'square', 95, 32, 0.22, 0.055, 0.02, 500);
  }

  playWin(): void {
    const ctx = this.canPlay();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((freq, i) => {
      this.tone(ctx, 'triangle', freq, freq, i === notes.length - 1 ? 0.55 : 0.22, 0.12, i * 0.085);
      this.tone(ctx, 'sine', freq * 2, freq * 2, 0.2, 0.035, i * 0.085);
    });
    this.noise(ctx, 0.5, 0.03, 'highpass', 3800, 6500, 0.25, 0.8);
  }

  playClick(): void {
    const ctx = this.canPlay();
    if (!ctx) return;
    this.tone(ctx, 'triangle', 520, 380, 0.055, 0.07);
    this.noise(ctx, 0.035, 0.025, 'highpass', 2600, 1800, 0, 0.8);
  }

  /** Starts or stops the looping friction hiss used while sliding. */
  setSliding(active: boolean): void {
    if (active === this.slideActive) return;
    this.slideActive = active;

    if (!active) {
      if (this.slideGain && this.ctx) {
        this.slideGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.035);
      }
      return;
    }

    const ctx = this.canPlay();
    if (!ctx || !this.noiseBuffer) return;

    try {
      if (!this.slideSource) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        src.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 820;
        filter.Q.value = 0.85;
        const gain = ctx.createGain();
        gain.gain.value = 0.0001;
        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.master!);
        src.start();
        this.slideSource = src;
        this.slideGain = gain;
      }
      this.slideGain!.gain.setTargetAtTime(0.075, ctx.currentTime, 0.025);
    } catch {
      // Audio graph failures must never interrupt gameplay.
    }
  }
}
