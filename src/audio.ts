// ============================================================================
// Sample-based Combat Audio Engine (ElevenLabs SFX + music)
// - Decodes MP3s from public/sfx (see manifest.json) with decodeAudioData
// - Preloads on construction, unlocks on first touch/click (iOS)
// - Pitch/volume randomization, polyphony limits, ducking
// - Procedural fallback for any sample that fails to load
// Existing CombatAudio method names are preserved so call sites keep working.
// ============================================================================

export type MusicState = 'exploration' | 'combat' | 'victory' | 'gameover' | 'none' | 'stop';
export type PunchStrength = 'light' | 'finisher' | 'heavy' | 'counter';

interface SampleOpts {
  volume?: number;
  rate?: number;
  /** Random pitch variation, e.g. 0.06 = +/-6%. */
  vary?: number;
  /** Random volume variation, e.g. 0.06 = +/-6%. */
  volVary?: number;
  delay?: number;
  /** Bypass the muffle filter (hurt sounds stay punchy). */
  dry?: boolean;
  /** Max simultaneous voices of this sample. */
  maxVoices?: number;
  /** Music/stinger bus instead of SFX bus. */
  bus?: 'sfx' | 'music';
}

const SFX_FILES: Record<string, string> = {
  punch_whoosh_1: 'punch_whoosh_1.mp3',
  punch_whoosh_2: 'punch_whoosh_2.mp3',
  punch_whoosh_3: 'punch_whoosh_3.mp3',
  heavy_charge: 'heavy_charge.mp3',
  heavy_release: 'heavy_release.mp3',
  punch_jab: 'punch_jab.mp3',
  punch_cross: 'punch_cross.mp3',
  punch_hook: 'punch_hook.mp3',
  punch_haymaker: 'punch_haymaker.mp3',
  counter_finisher: 'counter_finisher.mp3',
  brute_whoosh: 'brute_whoosh.mp3',
  brute_impact: 'brute_impact.mp3',
  titan_slam_whoosh: 'titan_slam_whoosh.mp3',
  titan_ground_pound: 'titan_ground_pound.mp3',
  zip_swipe: 'zip_swipe.mp3',
  zip_dash: 'zip_dash.mp3',
  block_guard: 'block_guard.mp3',
  parry: 'parry.mp3',
  perfect_parry: 'perfect_parry.mp3',
  guard_break: 'guard_break.mp3',
  stagger: 'stagger.mp3',
  player_hurt_light: 'player_hurt_light.mp3',
  player_hurt_heavy: 'player_hurt_heavy.mp3',
  player_death: 'player_death.mp3',
  enemy_ko: 'enemy_ko.mp3',
  dodge: 'dodge.mp3',
  footstep: 'footstep.mp3',
  exhausted: 'exhausted.mp3',
  unblockable_warning: 'unblockable_warning.mp3',
  telegraph: 'telegraph.mp3',
  lock_on: 'lock_on.mp3',
  space_ambience_loop: 'space_ambience_loop.mp3',
  music_combat: 'music_combat.mp3',
  music_explore: 'music_explore.mp3',
  music_victory: 'music_victory.mp3',
  music_gameover: 'music_gameover.mp3',
  music_room_clear: 'music_room_clear.mp3',
};

// Sounds whose own ElevenLabs generation failed (charging_failed) reuse the closest generated take.
const ALIASES: Record<string, string> = {
  counter_hit_1: 'punch_jab',
  counter_hit_2: 'punch_cross',
  counter_hit_3: 'punch_hook',
  counter_hit_4: 'punch_haymaker',
  counter_final: 'counter_finisher',
  slowmo_whoosh: 'heavy_release',
  ui_tap: 'lock_on',
  wave_clear: 'music_room_clear',
  room_clear: 'music_room_clear',
};

const MUSIC_BASE_VOLUME = 0.42;
const AMBIENCE_VOLUME = 0.16;

export class CombatAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private masterFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  private buffers = new Map<string, AudioBuffer>();
  private failed = new Set<string>();
  private loading: Promise<void> | null = null;
  private voices = new Map<string, number>();
  private lastPlayed = new Map<string, number>();
  private lightHitToggle = 0;
  private whooshToggle = 0;

  // Music manager state
  private musicState: MusicState = 'none';
  private pendingMusic: MusicState | null = null;
  private currentTrack: { name: string; src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private ambience: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private musicDuck = 1;

  // Heartbeat loop (low health)
  private heartbeatGain: GainNode | null = null;
  private heartbeatLastCall = 0;
  private heartbeatPhase = 0;

  constructor() {
    // Begin fetching immediately so sounds are decoded by the time the player taps.
    this.loading = this.preload();
    if (typeof window !== 'undefined') {
      const unlock = () => this.unlock();
      for (const ev of ['pointerdown', 'touchstart', 'touchend', 'mousedown', 'keydown']) {
        window.addEventListener(ev, unlock, { passive: true, capture: true });
      }
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) this.ctx.suspend().catch(() => {});
        else if (!this.muted) this.ctx.resume().catch(() => {});
      });
    }
  }

  private baseUrl(): string {
    const env = (import.meta as unknown as { env?: { BASE_URL?: string } }).env;
    const base = env?.BASE_URL || './';
    return base.endsWith('/') ? base : base + '/';
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    const ctx = new AudioCtx();
    this.ctx = ctx;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 1;
    this.masterGain.connect(ctx.destination);

    this.masterFilter = ctx.createBiquadFilter();
    this.masterFilter.type = 'lowpass';
    this.masterFilter.frequency.value = 20000;
    this.masterFilter.connect(this.masterGain);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 1;
    this.sfxBus.connect(this.masterFilter);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 1;
    this.musicBus.connect(this.masterFilter);

    this.noiseBuffer = this.createNoiseBuffer(ctx);

    // iOS unlock trick: play a silent buffer inside the gesture.
    try {
      const s = ctx.createBufferSource();
      s.buffer = ctx.createBuffer(1, 1, 22050);
      s.connect(ctx.destination);
      s.start(0);
    } catch {
      /* ignore */
    }
    if (!this.loading) this.loading = this.preload();
    return ctx;
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state !== 'running') {
      ctx.resume().then(() => this.onRunning()).catch(() => {});
    } else {
      this.onRunning();
    }
  }

  private onRunning(): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.startAmbience();
    if (this.pendingMusic !== null) {
      const s = this.pendingMusic;
      this.pendingMusic = null;
      this.playMusic(s);
    }
  }

  private async preload(): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const base = this.baseUrl() + 'sfx/';
    await Promise.all(
      Object.entries(SFX_FILES).map(async ([name, file]) => {
        try {
          const res = await fetch(base + file);
          if (!res.ok) throw new Error('HTTP ' + res.status);
          const data = await res.arrayBuffer();
          const buf = await new Promise<AudioBuffer>((resolve, reject) => {
            // callback form for older iOS Safari
            const p = ctx.decodeAudioData(data, resolve, reject);
            if (p && typeof (p as Promise<AudioBuffer>).then === 'function') (p as Promise<AudioBuffer>).then(resolve, reject);
          });
          this.buffers.set(name, buf);
        } catch {
          this.failed.add(name);
        }
      }),
    );
    // If music was requested before it finished loading, start it now.
    if (this.pendingMusic !== null && ctx.state === 'running') {
      const s = this.pendingMusic;
      this.pendingMusic = null;
      this.playMusic(s);
    } else if (this.musicState !== 'none' && this.musicState !== 'stop' && !this.currentTrack) {
      this.startTrackForState(this.musicState);
    }
    this.startAmbience();
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(m ? 0 : 1, now, 0.03);
    }
    if (this.ctx && !m && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  public isMuted(): boolean {
    return this.muted;
  }

  /** Debug/testing helper. */
  public getLoadedSamples(): string[] {
    return Array.from(this.buffers.keys());
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 1.0;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  private ready(): AudioContext | null {
    if (!this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  private resolve(name: string): string {
    return ALIASES[name] ?? name;
  }

  /** Play a decoded sample. Returns true if played (or deliberately skipped), false if the sample is unavailable. */
  private sample(name: string, o: SampleOpts = {}): boolean {
    const ctx = this.ready();
    if (!ctx) return true; // not unlocked yet: stay silent rather than falling back loudly
    const key = this.resolve(name);
    const buf = this.buffers.get(key);
    if (!buf) return false;

    const now = ctx.currentTime;
    const maxVoices = o.maxVoices ?? 4;
    const active = this.voices.get(key) ?? 0;
    if (active >= maxVoices) return true;
    // avoid exact double-triggers on the same frame
    const last = this.lastPlayed.get(name) ?? -1;
    if (now - last < 0.025) return true;
    this.lastPlayed.set(name, now);

    const src = ctx.createBufferSource();
    src.buffer = buf;
    const vary = o.vary ?? 0.06;
    src.playbackRate.value = (o.rate ?? 1) * (1 + (Math.random() * 2 - 1) * vary);
    const g = ctx.createGain();
    const volVary = o.volVary ?? 0.06;
    g.gain.value = (o.volume ?? 1) * (1 + (Math.random() * 2 - 1) * volVary);

    const dest = o.bus === 'music' ? this.musicBus : o.dry ? this.masterGain : this.sfxBus;
    src.connect(g).connect(dest ?? ctx.destination);
    this.voices.set(key, active + 1);
    src.onended = () => this.voices.set(key, Math.max(0, (this.voices.get(key) ?? 1) - 1));
    src.start(now + (o.delay ?? 0));
    return true;
  }

  // ==========================================================================
  // Existing public API
  // ==========================================================================

  /**
   * Swing whooshes. Call sites encode the move in the pitch argument:
   * 1.18 jab/cross, 0.95 hook, 0.8 haymaker, 0.72 counter, 1.45 parry slap,
   * 0.88 enemy swing, 0.65 enemy unblockable swing, 0.85 enemy spawn fallback.
   */
  public playWhoosh(pitch = 1.0, volume = 0.22): void {
    const v = Math.min(1, volume / 0.22);
    if (pitch >= 1.4) {
      if (!this.sample('zip_swipe', { volume: 0.45 * v, rate: 1.1 })) this.procWhoosh(pitch, volume);
    } else if (pitch >= 1.05) {
      const names = ['punch_whoosh_1', 'punch_whoosh_2', 'punch_whoosh_3'];
      const n = names[this.whooshToggle++ % names.length];
      if (!this.sample(n, { volume: 0.7 * v, rate: pitch / 1.18 })) this.procWhoosh(pitch, volume);
    } else if (pitch >= 0.92) {
      if (!this.sample('punch_whoosh_3', { volume: 0.75 * v, rate: 0.9 })) this.procWhoosh(pitch, volume);
    } else if (pitch >= 0.86) {
      if (!this.sample('brute_whoosh', { volume: 0.85 * v })) this.procWhoosh(pitch, volume);
    } else if (pitch >= 0.83) {
      // enemy spawn fallback from the mission flow
      this.playEnemySpawn();
    } else if (pitch >= 0.76) {
      if (!this.sample('heavy_release', { volume: 0.85 * v })) this.procWhoosh(pitch, volume);
      this.sample('heavy_charge', { volume: 0.25 * v, delay: 0 });
    } else if (pitch >= 0.69) {
      if (!this.sample('heavy_release', { volume: 0.95 * v, rate: 0.9 })) this.procWhoosh(pitch, volume);
    } else {
      if (!this.sample('titan_slam_whoosh', { volume: 0.9 * v })) this.procWhoosh(pitch, volume);
    }
  }

  /** Archetype-specific enemy swing whoosh: heavy/low for Titan, quick/high for Zip, mid for Brute. */
  public playEnemyWhoosh(archetype: 'brute' | 'heavy' | 'trickster', unblockable = false): void {
    if (archetype === 'heavy') {
      const rate = unblockable ? 0.78 : 0.88;
      const vol = unblockable ? 1.0 : 0.88;
      if (!this.sample('titan_slam_whoosh', { volume: vol, rate, vary: 0.03 })) {
        this.procWhoosh(unblockable ? 0.52 : 0.64, 0.28);
      }
    } else if (archetype === 'trickster') {
      const rate = unblockable ? 1.08 : 1.24;
      const vol = unblockable ? 0.75 : 0.62;
      if (!this.sample('zip_swipe', { volume: vol, rate, vary: 0.04 })) {
        this.procWhoosh(unblockable ? 1.28 : 1.52, 0.18);
      }
    } else {
      const rate = unblockable ? 0.82 : 1.0;
      const vol = unblockable ? 0.95 : 0.82;
      if (!this.sample('brute_whoosh', { volume: vol, rate, vary: 0.03 })) {
        this.procWhoosh(unblockable ? 0.72 : 0.9, 0.24);
      }
    }
  }

  public playPunchHit(strength: PunchStrength = 'light'): void {
    let ok = true;
    if (strength === 'light') {
      const n = this.lightHitToggle++ % 2 === 0 ? 'punch_jab' : 'punch_cross';
      ok = this.sample(n, { volume: 0.85 });
    } else if (strength === 'finisher') {
      ok = this.sample('punch_hook', { volume: 0.95 });
    } else if (strength === 'heavy') {
      ok = this.sample('punch_haymaker', { volume: 1.0 });
    } else {
      ok = this.sample('counter_finisher', { volume: 1.0, vary: 0.03 });
    }
    if (!ok) this.procPunchHit(strength);
    this.duckMusic(strength === 'light' ? 0.8 : 0.6, strength === 'counter' ? 0.5 : 0.25);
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
    const ok = this.sample(heavy ? 'player_hurt_heavy' : 'player_hurt_light', { volume: heavy ? 1.0 : 0.9, dry: true });
    if (!ok) this.procPlayerHurt(heavy);
    this.duckMusic(0.55, 0.45);
  }

  /** Called every heartbeat period while health is critical. Drives a soft synthesized lub-dub. */
  public playHeartbeat(intensity = 0.6): void {
    const ctx = this.ready();
    if (!ctx) return;
    this.heartbeatLastCall = ctx.currentTime;
    this.procHeartbeat(intensity);
  }

  public playBlock(): void {
    if (!this.sample('block_guard', { volume: 0.8 })) this.procBlock();
  }

  public playParry(): void {
    if (!this.sample('parry', { volume: 0.9 })) this.procParry();
  }

  public playPerfectParry(): void {
    if (!this.sample('perfect_parry', { volume: 1.0, vary: 0.02 })) this.procPerfectParry();
    this.duckMusic(0.35, 0.9);
  }

  public playUnblockableWarning(): void {
    if (!this.sample('unblockable_warning', { volume: 0.75, vary: 0.02 })) this.procUnblockableWarning();
  }

  public playDodge(): void {
    if (!this.sample('dodge', { volume: 0.7 })) this.procWhoosh(1.35, 0.16);
  }

  /** Anti-mash lockout and low-stamina cue. */
  public playMashLockout(): void {
    if (!this.sample('exhausted', { volume: 0.9, vary: 0.03, maxVoices: 1 })) this.procMashLockout();
  }

  public playEnemyDeath(): void {
    if (!this.sample('enemy_ko', { volume: 0.95 })) this.procEnemyDeath();
  }

  public playRingOut(): void {
    // ElevenLabs ring-out generation failed (charging_failed): procedural space whistle.
    this.procRingOut();
  }

  // ==========================================================================
  // New SFX API (cinematic counter, mission flow, UI)
  // ==========================================================================

  /** Cinematic counter contact hit, i = 0..3 (cycles through 4 hits). */
  public playCounterHit(i = 0): void {
    const idx = ((Math.floor(i) % 4) + 4) % 4;
    const n = 'counter_hit_' + (idx + 1);
    const ok = this.sample(n, { volume: 0.9 + idx * 0.03, rate: 1 + idx * 0.03 });
    if (!ok) this.procPunchHit(idx >= 2 ? 'finisher' : 'light');
    this.duckMusic(0.6, 0.25);
  }

  /** Cinematic counter big final blow. */
  public playCounterFinal(): void {
    if (!this.sample('counter_final', { volume: 1.0, vary: 0.02 })) this.procPunchHit('counter');
    this.duckMusic(0.3, 1.0);
  }

  public playSlowMoWhoosh(): void {
    if (!this.sample('slowmo_whoosh', { volume: 0.7, rate: 0.7, vary: 0.02 })) this.procWhoosh(0.6, 0.22);
  }

  public playGuardBreak(): void {
    if (!this.sample('guard_break', { volume: 0.95 })) this.procParry();
  }

  public playStagger(): void {
    if (!this.sample('stagger', { volume: 0.8 })) this.procBlock();
  }

  public playPlayerDeath(): void {
    if (!this.sample('player_death', { volume: 1.0, vary: 0.02, dry: true })) this.procEnemyDeath();
    this.duckMusic(0.3, 1.5);
  }

  public playFootstep(volume = 0.35): void {
    this.sample('footstep', { volume, vary: 0.08 });
  }

  public playExhausted(): void {
    this.playMashLockout();
  }

  public playTelegraph(volume = 0.28): void {
    this.sample('telegraph', { volume, vary: 0.03, maxVoices: 2 });
  }

  public playLockOn(locked = true): void {
    this.sample('lock_on', { volume: 0.6, rate: locked ? 1 : 0.85, vary: 0.02 });
  }

  public playUiTap(): void {
    this.sample('ui_tap', { volume: 0.55, vary: 0.03 });
  }

  public playWaveStart(): void {
    if (!this.sample('unblockable_warning', { volume: 0.6, rate: 0.8, vary: 0 })) this.procUnblockableWarning();
  }

  public playWaveClear(): void {
    this.playRoomClear();
  }

  /** Room cleared stinger (music). */
  public playRoomClear(): void {
    if (!this.sample('room_clear', { volume: 0.8, vary: 0, bus: 'music', maxVoices: 1 })) this.procPerfectParry();
    this.duckMusic(0.3, 2.0);
  }

  /** Sliding door / airlock opening. ElevenLabs door SFX failed, so this is a synthesized pneumatic hiss. */
  public playDoorOpen(): void {
    this.procDoorOpen();
    this.duckMusic(0.6, 1.0);
  }

  /** Enemy teleport spawn-in. ElevenLabs generation failed, so this is a synthesized shimmer zap. */
  public playEnemySpawn(): void {
    this.procEnemySpawn();
  }

  /** Synthesized crystalline pickup chime for mission collectibles (no ElevenLabs credits). */
  public playCollectible(kind: 'star_shard' | 'goop_core' = 'star_shard'): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.muted || !this.sfxBus) return;
    const now = ctx.currentTime;
    const notes = kind === 'goop_core' ? [587.33, 880, 1174.66, 1567.98] : [783.99, 1174.66, 1567.98];
    notes.forEach((freq, idx) => {
      const t = now + idx * (kind === 'goop_core' ? 0.055 : 0.045);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === notes.length - 1 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.03, t + 0.18);
      const peak = (kind === 'goop_core' ? 0.2 : 0.15) * (1 - idx * 0.12);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + (kind === 'goop_core' ? 0.34 : 0.22));
      osc.connect(gain);
      gain.connect(this.sfxBus!);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  // ==========================================================================
  // Music manager
  // ==========================================================================

  /**
   * Switch music: 'exploration' | 'combat' | 'victory' | 'gameover' | 'none'/'stop'.
   * Exploration and combat crossfade; victory/gameover play their sting over a faded-out bed.
   */
  public playMusic(state: MusicState | string): void {
    const s = (state === 'stop' ? 'none' : state) as MusicState;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') {
      this.pendingMusic = s;
      this.musicState = s;
      return;
    }
    if (s === this.musicState && (this.currentTrack || s === 'none' || s === 'victory' || s === 'gameover')) return;
    this.musicState = s;
    this.startTrackForState(s);
  }

  public getMusicState(): MusicState {
    return this.musicState;
  }

  private startTrackForState(s: MusicState): void {
    if (s === 'exploration') this.crossfadeTo('music_explore', MUSIC_BASE_VOLUME * 0.85, 1.4);
    else if (s === 'combat') this.crossfadeTo('music_combat', MUSIC_BASE_VOLUME, 0.9);
    else if (s === 'victory') {
      this.crossfadeTo(null, 0, 0.6);
      this.sample('music_victory', { volume: 0.85, vary: 0, bus: 'music', maxVoices: 1 });
    } else if (s === 'gameover') {
      this.crossfadeTo(null, 0, 0.4);
      this.sample('music_gameover', { volume: 0.85, vary: 0, bus: 'music', maxVoices: 1 });
    } else {
      this.crossfadeTo(null, 0, 1.0);
    }
  }

  private crossfadeTo(name: string | null, volume: number, seconds: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    const now = ctx.currentTime;
    if (this.currentTrack) {
      if (name && this.currentTrack.name === name) return;
      const old = this.currentTrack;
      old.gain.gain.cancelScheduledValues(now);
      old.gain.gain.setValueAtTime(old.gain.gain.value, now);
      old.gain.gain.linearRampToValueAtTime(0, now + seconds);
      try { old.src.stop(now + seconds + 0.05); } catch { /* ignore */ }
      this.currentTrack = null;
    }
    if (!name) return;
    const buf = this.buffers.get(name);
    if (!buf) {
      // not loaded yet: retry once loading completes
      this.pendingMusic = this.musicState;
      if (!this.failed.has(name)) this.musicState = this.musicState; 
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume, now + seconds);
    src.connect(gain).connect(this.musicBus);
    src.start(now);
    this.currentTrack = { name, src, gain };
  }

  private startAmbience(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.ambience || !this.musicBus) return;
    const buf = this.buffers.get('space_ambience_loop');
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = AMBIENCE_VOLUME;
    src.connect(gain).connect(this.musicBus);
    src.start();
    this.ambience = { src, gain };
  }

  /** Temporarily lower music under big moments. */
  public duckMusic(level = 0.5, duration = 0.4): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    const now = ctx.currentTime;
    const g = this.musicBus.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(Math.min(g.value, this.musicDuck), now);
    g.linearRampToValueAtTime(level, now + 0.03);
    g.setTargetAtTime(1, now + 0.03 + duration * 0.4, Math.max(0.05, duration * 0.5));
  }

  // ==========================================================================
  // Procedural fallbacks (original synthesized sounds)
  // ==========================================================================

  private procWhoosh(pitch = 1.0, volume = 0.22): void {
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
    src.connect(filter).connect(gain).connect(this.sfxBus ?? ctx.destination);
    src.start(now);
    src.stop(now + 0.13);
  }

  private procPunchHit(strength: PunchStrength = 'light'): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const power = strength === 'counter' ? 1.55 : strength === 'heavy' ? 1.3 : strength === 'finisher' ? 1.12 : 0.85;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(165 * (strength === 'light' ? 1.15 : 0.92), now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.11 * power);
    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.45 * Math.min(power, 1.35), now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13 * power);
    osc.connect(oscGain).connect(this.sfxBus ?? ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15 * power);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(strength === 'counter' ? 2200 : 1500, now);
    bp.frequency.exponentialRampToValueAtTime(380, now + 0.075);
    bp.Q.value = 1.2;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.42 * Math.min(power, 1.3), now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    src.connect(bp).connect(nGain).connect(this.sfxBus ?? ctx.destination);
    src.start(now);
    src.stop(now + 0.08);
  }

  private procPlayerHurt(heavy = false): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const dest = this.masterGain ?? ctx.destination;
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
    oofG.gain.linearRampToValueAtTime(heavy ? 0.26 : 0.2, now + 0.012);
    oofG.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    oof.connect(formant).connect(oofG).connect(dest);
    oof.start(now);
    oof.stop(now + 0.15);
  }

  private procHeartbeat(intensity = 0.6): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dest = this.masterGain ?? ctx.destination;
    const vol = Math.min(0.32, 0.1 + intensity * 0.22);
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

  private procBlock(): void {
    const ctx = this.ready();
    if (!ctx) return;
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
    osc.connect(filter).connect(gain).connect(this.sfxBus ?? ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  private procParry(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const dest = this.sfxBus ?? ctx.destination;
    [920, 1480, 2310].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.96, now + 0.16);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.18 / (idx + 1), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      osc.connect(g).connect(dest);
      osc.start(now);
      osc.stop(now + 0.18);
    });
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1800;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.28, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    src.connect(hp).connect(ng).connect(dest);
    src.start(now);
    src.stop(now + 0.05);
  }

  private procPerfectParry(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const dest = this.sfxBus ?? ctx.destination;
    const partials = [
      { freq: 1680, gain: 0.2, dur: 0.3 },
      { freq: 2525, gain: 0.14, dur: 0.26 },
      { freq: 3780, gain: 0.09, dur: 0.2 },
    ];
    for (const p of partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.freq, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(p.gain, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, now + p.dur);
      osc.connect(g).connect(dest);
      osc.start(now);
      osc.stop(now + p.dur + 0.02);
    }
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115, now);
    sub.frequency.exponentialRampToValueAtTime(48, now + 0.17);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.22, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    sub.connect(sg).connect(dest);
    sub.start(now);
    sub.stop(now + 0.19);
  }

  private procUnblockableWarning(): void {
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
    filter.connect(gain).connect(this.sfxBus ?? ctx.destination);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.28);
    osc2.stop(now + 0.28);
  }

  private procMashLockout(): void {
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
    osc.connect(gain).connect(this.sfxBus ?? ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  private procEnemyDeath(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.28);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(gain).connect(this.sfxBus ?? ctx.destination);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  private procRingOut(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dest = this.masterGain ?? ctx.destination;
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
    osc.connect(gain).connect(dest);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.7);
    lfo.stop(now + 0.7);
  }

  private procDoorOpen(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const dest = this.sfxBus ?? ctx.destination;
    // pneumatic hiss
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(3200, now);
    bp.frequency.exponentialRampToValueAtTime(1400, now + 0.55);
    bp.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    src.connect(bp).connect(g).connect(dest);
    src.start(now);
    src.stop(now + 0.62);
    // mechanical clunk at the end
    const clunk = ctx.createOscillator();
    clunk.type = 'triangle';
    clunk.frequency.setValueAtTime(160, now + 0.5);
    clunk.frequency.exponentialRampToValueAtTime(60, now + 0.62);
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.0001, now + 0.5);
    cg.gain.linearRampToValueAtTime(0.28, now + 0.51);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.66);
    clunk.connect(cg).connect(dest);
    clunk.start(now + 0.5);
    clunk.stop(now + 0.68);
  }

  private procEnemySpawn(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dest = this.sfxBus ?? ctx.destination;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(380, now);
    osc.frequency.exponentialRampToValueAtTime(1900, now + 0.22);
    const shimmer = ctx.createOscillator();
    shimmer.type = 'triangle';
    shimmer.frequency.setValueAtTime(760, now);
    shimmer.frequency.exponentialRampToValueAtTime(3200, now + 0.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    const g2 = ctx.createGain();
    g2.gain.value = 0.35;
    osc.connect(g).connect(dest);
    shimmer.connect(g2).connect(g);
    osc.start(now);
    shimmer.start(now);
    osc.stop(now + 0.28);
    shimmer.stop(now + 0.28);
    // soft pop
    const pop = ctx.createOscillator();
    pop.type = 'sine';
    pop.frequency.setValueAtTime(220, now + 0.2);
    pop.frequency.exponentialRampToValueAtTime(70, now + 0.32);
    const pg = ctx.createGain();
    pg.gain.setValueAtTime(0.0001, now + 0.2);
    pg.gain.linearRampToValueAtTime(0.25, now + 0.21);
    pg.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    pop.connect(pg).connect(dest);
    pop.start(now + 0.2);
    pop.stop(now + 0.36);
  }
  public playWallThud(intensity = 1): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const dest = this.sfxBus ?? ctx.destination;
    const vol = Math.min(1.2, Math.max(0.4, intensity));

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.48 * vol, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g).connect(dest);
    osc.start(now);
    osc.stop(now + 0.22);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(620, now);
    bp.Q.value = 1.6;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.32 * vol, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    src.connect(bp).connect(ng).connect(dest);
    src.start(now);
    src.stop(now + 0.15);
  }

  public playBoneCrack(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const dest = this.sfxBus ?? ctx.destination;

    for (const offset of [0, 0.028]) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(offset === 0 ? 1850 : 2400, now + offset);
      bp.Q.value = 2.4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now + offset);
      g.gain.linearRampToValueAtTime(0.55, now + offset + 0.003);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.055);
      src.connect(bp).connect(g).connect(dest);
      src.start(now + offset);
      src.stop(now + offset + 0.06);

      const crunch = ctx.createOscillator();
      crunch.type = 'sawtooth';
      crunch.frequency.setValueAtTime(offset === 0 ? 320 : 240, now + offset);
      crunch.frequency.exponentialRampToValueAtTime(85, now + offset + 0.05);
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.22, now + offset);
      cg.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.055);
      crunch.connect(cg).connect(dest);
      crunch.start(now + offset);
      crunch.stop(now + offset + 0.06);
    }
  }

  public playBloodBurst(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const dest = this.sfxBus ?? ctx.destination;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(980, now);
    bp.frequency.exponentialRampToValueAtTime(340, now + 0.14);
    bp.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.30, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    src.connect(bp).connect(g).connect(dest);
    src.start(now);
    src.stop(now + 0.17);
  }

  public playHeavyCharge(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dest = this.sfxBus ?? ctx.destination;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(360, now + 0.24);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(g).connect(dest);
    osc.start(now);
    osc.stop(now + 0.28);
  }

}
