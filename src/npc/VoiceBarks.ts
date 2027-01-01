import { SHIP_ROOMS } from '../level/ShipLayout';
import type { GoopyVocalSlot } from '../story/types';
import type { CombatAudio } from '../audio';

export interface VoiceLineEntry {
  id: string;
  speaker: string;
  role: string;
  text: string;
  audioFile: string | null;
  plannedAudioFile?: string;
  category: string;
  recorded?: boolean;
}

export interface VoiceManifest {
  version: number;
  notes?: string;
  lines: VoiceLineEntry[];
  goopyVocals?: Partial<Record<GoopyVocalSlot, string | { audioFile: string | null; plannedAudioFile?: string }>>;
}

/**
 * Proximity Voice Barks, Subtitles, and Voice-Line Manifest Player.
 * - Plays real recorded ElevenLabs MP3s for lines with non-null audioFile (e.g. Pip's first dialogue line).
 * - Uses subtitles + subtle distance-attenuated, stereo-panned placeholder murmur for unrecorded barks.
 * - Supports Goopy vocal slots with a 100% silent fallback when files are absent.
 */
export class VoiceBarks {
  private manifest: VoiceManifest | null = null;
  private lineMap = new Map<string, VoiceLineEntry>();
  private engine: CombatAudio | null;
  /** Lines that have a recorded voice. Everything else stays subtitle-only. */
  private readonly voicedFiles: Record<string, string> = {
    pip_dlg_1: 'sfx/voice_pip_dlg_1.mp3',
    pip_help_1: 'sfx/voice_pip_help_1.mp3',
  };
  private approachBarkPlayed = false;
  private approachBarkPlays = 0;
  private lastVoiceEvent: Record<string, unknown> | null = null;
  private audioCtx: AudioContext | null = null;

  private subtitleEl: HTMLDivElement;
  private subSpeakerEl: HTMLSpanElement;
  private subTextEl: HTMLSpanElement;
  private subTimer = 0;

  // Proximity bark pacing
  private barkCooldown = 1.8;
  private barkIdx = 0;
  private readonly proximitySequence = ['pip_help_1', 'guard_1', 'pip_help_2', 'guard_3', 'pip_help_3'];

  constructor(engine?: CombatAudio) {
    this.engine = engine ?? null;
    this.injectStyles();

    this.subtitleEl = document.createElement('div');
    this.subtitleEl.className = 'vb-subtitle vb-hidden';
    this.subSpeakerEl = document.createElement('span');
    this.subSpeakerEl.className = 'vb-speaker';
    this.subTextEl = document.createElement('span');
    this.subTextEl.className = 'vb-text';
    this.subtitleEl.append(this.subSpeakerEl, this.subTextEl);
    document.body.appendChild(this.subtitleEl);

    void this.loadManifest();
  }

  private getBaseUrl(): string {
    return (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || './';
  }

  private async loadManifest(): Promise<void> {
    try {
      const res = await fetch(this.getBaseUrl() + 'sfx/voice_manifest.json');
      if (!res.ok) return;
      const data = (await res.json()) as VoiceManifest;
      this.manifest = data;
      this.lineMap.clear();
      for (const line of data.lines) {
        this.lineMap.set(line.id, line);
      }
      for (const [id, rel] of Object.entries(this.voicedFiles)) {
        void this.engine?.loadVoiceClip(id, rel);
      }
    } catch {
      // Manifest unavailable — subtitles still work via fallbacks
    }
  }

  public getLine(id: string): VoiceLineEntry | undefined {
    return this.lineMap.get(id);
  }

  public stopActiveVoice(): void {
    this.engine?.stopVoiceClip();
  }

  /** Debug/testing info. */
  public getDebugState(): Record<string, unknown> {
    return {
      manifestLoaded: this.manifest !== null,
      approachBarkPlayed: this.approachBarkPlayed,
      approachBarkPlays: this.approachBarkPlays,
      lastVoiceEvent: this.lastVoiceEvent,
      loaded: Object.keys(this.voicedFiles).filter((k) => this.engine?.isVoiceClipLoaded(k)),
    };
  }

  public hideSubtitle(): void {
    this.subTimer = 0;
    this.subtitleEl.classList.add('vb-hidden');
  }

  /**
   * Play a voice line by manifest id.
   * If audioFile is recorded, plays the MP3; otherwise plays a subtle positional murmur + subtitle.
   */
  public playLine(
    id: string,
    opts?: {
      showSubtitle?: boolean;
      subtitleDuration?: number;
      volume?: number;
      pan?: number;
      fallbackSpeaker?: string;
      fallbackText?: string;
    },
  ): void {
    const entry = this.lineMap.get(id);
    const speaker = entry?.speaker ?? opts?.fallbackSpeaker ?? 'Pip';
    const text = entry?.text ?? opts?.fallbackText ?? '';
    const volume = Math.max(0.08, Math.min(1, opts?.volume ?? 0.92));
    const pan = Math.max(-1, Math.min(1, opts?.pan ?? 0));

    if (opts?.showSubtitle && text) {
      this.showSubtitle(speaker, text, opts.subtitleDuration ?? 3.4, entry?.role === 'guard');
    }

    const voiced = this.voicedFiles[id] ?? entry?.audioFile ?? null;
    if (voiced) {
      this.playAudioFile(voiced, volume, pan, id);
      return;
    }
    // Unrecorded barks are subtitle-only (no placeholder murmur).
  }

  /**
   * Play a Goopy non-verbal vocal slot if installed; otherwise silent fallback (no synthetic voice).
   */
  public playGoopyVocal(slot: GoopyVocalSlot): void {
    const entry = this.manifest?.goopyVocals?.[slot];
    const rel = typeof entry === 'string' ? entry : entry?.audioFile ?? null;
    if (!rel) return; // Silent fallback until Goopy's voice is selected
    this.playAudioFile(rel, 0.85, 0, rel);
  }

  public showSubtitle(speaker: string, text: string, duration = 3.2, isGuard = false): void {
    this.subSpeakerEl.textContent = speaker.toUpperCase();
    this.subSpeakerEl.classList.toggle('vb-guard', isGuard);
    this.subTextEl.textContent = text;
    this.subtitleEl.classList.remove('vb-hidden');
    this.subTimer = duration;
  }

  /**
   * Called every frame during mission gameplay.
   * When Goopy approaches Room 3 (Engine Bay) while Pip is still captive, plays positional cries for help
   * and guard barks that grow louder and more directional as you turn the corner toward Room 3.
   */
  public update(
    dt: number,
    playerX: number,
    playerZ: number,
    pipX: number,
    pipZ: number,
    pipIsCaptive: boolean,
    suppressProximity: boolean,
  ): void {
    if (this.subTimer > 0) {
      this.subTimer -= dt;
      if (this.subTimer <= 0) {
        this.subtitleEl.classList.add('vb-hidden');
      }
    }

    if (!pipIsCaptive || suppressProximity) return;

    const room3 = SHIP_ROOMS[2];
    if (!room3) return;
    const dist = Math.hypot(pipX - playerX, pipZ - playerZ);

    // Audible from the corridor / corner leading into Room 3.
    const maxHearDist = 26.0;
    const resetDist = 32.0;
    if (dist > resetDist) {
      // Left the area: the next approach may play the begging bark again.
      this.approachBarkPlayed = false;
      return;
    }
    if (dist > maxHearDist) return;

    // Voiced begging bark + guard commotion: once per approach, clearly audible.
    if (!this.approachBarkPlayed) {
      this.approachBarkPlayed = true;
      this.approachBarkPlays++;
      const closeness = Math.max(0, Math.min(1, 1 - (dist - 6) / (maxHearDist - 6)));
      const vol = 0.8 + closeness * 0.2;
      const pan = Math.max(-0.7, Math.min(0.7, (pipX - playerX) / 14));
      this.playLine('pip_help_1', {
        showSubtitle: true,
        subtitleDuration: 4.2,
        volume: vol,
        pan,
        fallbackSpeaker: 'Pip',
        fallbackText: 'Help! Somebody, please—help me!',
      });
      this.barkCooldown = 5.6;
      this.barkIdx = 1;
      return;
    }

    // Later barks while still approaching: subtitles only.
    this.barkCooldown -= dt;
    if (this.barkCooldown <= 0) {
      const lineId = this.proximitySequence[this.barkIdx % this.proximitySequence.length];
      this.barkIdx++;
      if (lineId !== 'pip_help_1' || true) {
        const entry = this.lineMap.get(lineId);
        const speaker = entry?.speaker ?? (lineId.startsWith('guard') ? 'Goop Guard' : 'Pip');
        const text =
          entry?.text ??
          (lineId === 'pip_help_2'
            ? "Please! They've got me locked up in the Engine Bay!"
            : lineId === 'guard_1'
              ? "Shut up, tin-head! Nobody's coming for you."
              : 'Ow—get off me! Anybody out there?!');
        this.showSubtitle(speaker, text, 3.3, entry?.role === 'guard' || lineId.startsWith('guard'));
      }
      this.barkCooldown = 4.6 + Math.random() * 1.4;
    }
  }

  public reset(): void {
    this.stopActiveVoice();
    this.hideSubtitle();
    this.approachBarkPlayed = false;
    this.barkCooldown = 1.6;
    this.barkIdx = 0;
  }

  private playAudioFile(url: string, volume: number, pan = 0, id = ''): void {
    if (!this.engine) return;
    const rel = url.replace(this.getBaseUrl(), '');
    void this.engine.playVoiceClip(id || rel, rel, volume, pan).then((dur) => {
      this.lastVoiceEvent = { id, rel, started: dur > 0, duration: dur, volume, at: performance.now() };
    });
  }

  private playPlaceholderMurmur(kind: 'pip' | 'guard', gainLevel: number, pan: number): void {
    try {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      if (!this.audioCtx) this.audioCtx = new AC();
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => {});
      }
      const ctx = this.audioCtx;
      const now = ctx.currentTime;
      const notes = kind === 'guard' ? [145, 130, 155, 120] : [410, 495, 445, 530];

      const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
      if (panner) {
        panner.pan.setValueAtTime(pan, now);
        panner.connect(ctx.destination);
      }

      notes.forEach((hz, i) => {
        const t0 = now + i * 0.085;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = kind === 'guard' ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(hz, t0);
        osc.frequency.exponentialRampToValueAtTime(hz * (kind === 'guard' ? 0.88 : 1.09), t0 + 0.07);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(Math.max(0.005, gainLevel * 0.14), t0 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.078);
        osc.connect(g);
        g.connect(panner ?? ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.082);
      });
    } catch {
      // ignore
    }
  }

  private injectStyles(): void {
    if (document.getElementById('goopy-voice-barks-styles')) return;
    const style = document.createElement('style');
    style.id = 'goopy-voice-barks-styles';
    style.textContent = `
      .vb-hidden { opacity: 0 !important; pointer-events: none !important; transform: translate(-50%, 8px) !important; }
      .vb-subtitle {
        position: fixed;
        left: 50%;
        bottom: max(118px, env(safe-area-inset-bottom, 118px));
        transform: translate(-50%, 0);
        z-index: 62;
        max-width: min(640px, 88vw);
        display: inline-flex;
        align-items: baseline;
        gap: 10px;
        padding: 9px 16px;
        border-radius: 12px;
        background: rgba(9, 11, 24, 0.88);
        border: 1.5px solid rgba(56, 189, 248, 0.45);
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
        color: #f8fafc;
        font-family: var(--font-ui, 'Inter', -apple-system, BlinkMacSystemFont, sans-serif);
        font-size: 14px;
        line-height: 1.35;
        pointer-events: none;
        transition: opacity 0.22s ease, transform 0.22s ease;
      }
      .vb-speaker {
        font-size: 11px;
        font-weight: 800;
        letter-spacing: 0.08em;
        color: #38bdf8;
        flex-shrink: 0;
      }
      .vb-speaker.vb-guard {
        color: #f472b6;
      }
      .vb-text {
        font-weight: 600;
        color: #f1f5f9;
      }
      @media (max-height: 460px) {
        .vb-subtitle {
          bottom: 52px;
          padding: 7px 13px;
          font-size: 12.5px;
        }
      }
    `;
    document.head.appendChild(style);
  }
}
