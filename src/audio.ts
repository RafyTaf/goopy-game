// ============================================================================
// Procedural WebAudio Combat Sound Engine (zero external assets)
// Punchy thwacks/whooshes for bare-handed combat, crisp pop/clang for parries,
// resonant metallic ring + sub boom for Perfect Parry.
// ============================================================================

export class CombatAudio {
  private ctx: AudioContext | null = null;
  private masterFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterFilter = this.ctx.createBiquadFilter();
      this.masterFilter.type = 'lowpass';
      this.masterFilter.frequency.value = 20000;
      this.masterFilter.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setMuted(m: boolean): void {
    this.muted = m;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 1.0;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private ready(): AudioContext | null {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  public playWhoosh(pitch = 1.0, volume = 0.22): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520 * pitch, now);
    filter.frequency.exponentialRampToValueAtTime(160 * pitch, now + 0.11);
    filter.Q.value = 1.8;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    src.connect(filter).connect(gain).connect((this.masterFilter ?? ctx.destination));
    src.start(now);
    src.stop(now + 0.13);
  }

  public playPunchHit(strength: 'light' | 'finisher' | 'heavy' | 'counter' = 'light'): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const power =
      strength === 'counter' ? 1.55 :
      strength === 'heavy' ? 1.3 :
      strength === 'finisher' ? 1.12 : 0.85;

    // 1. Sub punch body thump
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(165 * (strength === 'light' ? 1.15 : 0.92), now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.11 * power);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.45 * Math.min(power, 1.35), now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13 * power);

    osc.connect(oscGain).connect((this.masterFilter ?? ctx.destination));
    osc.start(now);
    osc.stop(now + 0.15 * power);

    // 2. Crisp flesh/leather thwack transient (bandpass noise burst)
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(strength === 'counter' ? 2200 : 1500, now);
    bp.frequency.exponentialRampToValueAtTime(380, now + 0.075);
    bp.Q.value = 1.2;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.42 * Math.min(power, 1.3), now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08 * power);

    src.connect(bp).connect(nGain).connect((this.masterFilter ?? ctx.destination));
    src.start(now);
    src.stop(now + 0.09 * power);

    // 3. Extra bright snap on heavy/counter
    if (strength === 'heavy' || strength === 'counter') {
      const snap = ctx.createOscillator();
      snap.type = 'sine';
      snap.frequency.setValueAtTime(strength === 'counter' ? 980 : 620, now);
      snap.frequency.exponentialRampToValueAtTime(140, now + 0.06);

      const sGain = ctx.createGain();
      sGain.gain.setValueAtTime(0.22, now);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

      snap.connect(sGain).connect((this.masterFilter ?? ctx.destination));
      snap.start(now);
      snap.stop(now + 0.07);
    }
  }

  public triggerMuffleDuck(duration = 0.24): void {
    const ctx = this.ready();
    if (!ctx || !this.masterFilter) return;
    const now = ctx.currentTime;
    const f = this.masterFilter.frequency;
    f.cancelScheduledValues(now);
    f.setValueAtTime(680, now);
    f.exponentialRampToValueAtTime(20000, now + duration);
  }

  public playPlayerHurt(heavy = false): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const dest = ctx.destination; // Bypass muffle so the hurt impact itself stays punchy!

    // 1. Deep meaty body thud
    const sub = ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(heavy ? 105 : 122, now);
    sub.frequency.exponentialRampToValueAtTime(30, now + (heavy ? 0.19 : 0.14));
    const subG = ctx.createGain();
    subG.gain.setValueAtTime(heavy ? 0.56 : 0.44, now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.21 : 0.15));
    sub.connect(subG).connect(dest);
    sub.start(now);
    sub.stop(now + 0.23);

    // 2. Low-mid meaty crunch (bandpass noise)
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(heavy ? 680 : 820, now);
    bp.frequency.exponentialRampToValueAtTime(160, now + 0.11);
    bp.Q.value = 1.4;
    const nG = ctx.createGain();
    nG.gain.setValueAtTime(heavy ? 0.48 : 0.36, now);
    nG.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    src.connect(bp).connect(nG).connect(dest);
    src.start(now);
    src.stop(now + 0.13);

    // 3. Short low stylized cartoon "oof" vocal-formant tone
    const oof = ctx.createOscillator();
    oof.type = 'sawtooth';
    oof.frequency.setValueAtTime(heavy ? 195 : 225, now);
    oof.frequency.exponentialRampToValueAtTime(heavy ? 102 : 128, now + 0.13);
    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(480, now);
    formant.Q.value = 3.2;
    const oofG = ctx.createGain();
    oofG.gain.setValueAtTime(0.001, now);
    oofG.gain.linearRampToValueAtTime(heavy ? 0.26 : 0.20, now + 0.012);
    oofG.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    oof.connect(formant).connect(oofG).connect(dest);
    oof.start(now);
    oof.stop(now + 0.15);
  }

  public playHeartbeat(intensity = 0.6): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dest = ctx.destination;
    const vol = Math.min(0.32, 0.10 + intensity * 0.22);

    // Double beat: "lub-dub"
    for (const [offset, fStart, fEnd, mul] of [
      [0.0, 68, 34, 1.0],
      [0.15, 58, 30, 0.72],
    ] as const) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(fStart, now + offset);
      osc.frequency.exponentialRampToValueAtTime(fEnd, now + offset + 0.11);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now + offset);
      g.gain.linearRampToValueAtTime(vol * mul, now + offset + 0.014);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.13);
      osc.connect(g).connect(dest);
      osc.start(now + offset);
      osc.stop(now + offset + 0.14);
    }
  }

  public playBlock(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(85, now + 0.07);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 700;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc.connect(filter).connect(gain).connect((this.masterFilter ?? ctx.destination));
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playParry(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    // Crisp slap-pop + bright deflect clang
    const freqs = [920, 1480, 2310];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.96, now + 0.16);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.18 / (idx + 1), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

      osc.connect(g).connect((this.masterFilter ?? ctx.destination));
      osc.start(now);
      osc.stop(now + 0.18);
    });

    // Sharp slap transient
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1800;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.28, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    src.connect(hp).connect(ng).connect((this.masterFilter ?? ctx.destination));
    src.start(now);
    src.stop(now + 0.05);
  }

  public playPerfectParry(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    // 1. Crisp metallic GoT-style "ting" (tight harmonic bell partials, clean decay)
    const partials = [
      { freq: 1680, gain: 0.20, dur: 0.30 },
      { freq: 2525, gain: 0.14, dur: 0.26 },
      { freq: 3780, gain: 0.09, dur: 0.20 },
    ];
    for (const p of partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.freq, now);
      osc.frequency.exponentialRampToValueAtTime(p.freq * 0.996, now + p.dur);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(p.gain, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, now + p.dur);

      osc.connect(g).connect((this.masterFilter ?? ctx.destination));
      osc.start(now);
      osc.stop(now + p.dur + 0.02);
    }

    // 2. Soft, tight bass thump underneath
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115, now);
    sub.frequency.exponentialRampToValueAtTime(48, now + 0.17);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.22, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    sub.connect(sg).connect((this.masterFilter ?? ctx.destination));
    sub.start(now);
    sub.stop(now + 0.19);

    // 3. Tiny crisp contact click
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2800;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.18, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
    src.connect(hp).connect(ng).connect((this.masterFilter ?? ctx.destination));
    src.start(now);
    src.stop(now + 0.032);
  }

  public playUnblockableWarning(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(420, now);
    osc1.frequency.exponentialRampToValueAtTime(640, now + 0.22);
    osc2.frequency.setValueAtTime(630, now);
    osc2.frequency.exponentialRampToValueAtTime(960, now + 0.22);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1100;
    filter.Q.value = 2.0;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain).connect((this.masterFilter ?? ctx.destination));
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.28);
    osc2.stop(now + 0.28);
  }

  public playDodge(): void {
    this.playWhoosh(1.35, 0.16);
  }

  public playMashLockout(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.setValueAtTime(105, now + 0.04);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    osc.connect(gain).connect((this.masterFilter ?? ctx.destination));
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playEnemyDeath(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.28);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.30);

    osc.connect(gain).connect((this.masterFilter ?? ctx.destination));
    osc.start(now);
    osc.stop(now + 0.32);
  }

  public playRingOut(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(165, now + 0.65);

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.setValueAtTime(9, now);
    lfoGain.gain.setValueAtTime(24, now);
    lfo.connect(lfoGain).connect(osc.frequency);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.68);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.7);
    lfo.stop(now + 0.7);
  }
}
