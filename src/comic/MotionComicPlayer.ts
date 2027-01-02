import type { ComicBeat, ComicPanelDef, ComicScene, FxPreset } from './types';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  color: string;
  life: number;
  maxLife: number;
  kind: 'dot' | 'bubble' | 'shard' | 'spark' | 'smoke';
  rot: number;
  vrot: number;
}

interface ActiveAudio {
  el: HTMLAudioElement;
  baseVolume: number;
  fadeOutAt?: number;
  fadeOutDuration?: number;
  startedAtSceneTime: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - clamp(t, 0, 1), 3);
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = clamp(t, 0, 1);
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export class MotionComicPlayer {
  private readonly root: HTMLElement;
  private readonly scene: ComicScene;
  private readonly beatStarts: number[] = [];
  private readonly totalDuration: number;

  private viewport!: HTMLDivElement;
  private shakeLayer!: HTMLDivElement;
  private panelsLayer!: HTMLDivElement;
  private fxCanvas!: HTMLCanvasElement;
  private fxCtx!: CanvasRenderingContext2D;
  private flashLayer!: HTMLDivElement;
  private calloutsLayer!: HTMLDivElement;
  private endCard!: HTMLDivElement;
  private startOverlay!: HTMLDivElement;
  private hud!: HTMLDivElement;
  private beatPill!: HTMLDivElement;
  private progressFill!: HTMLDivElement;
  private muteBtn!: HTMLButtonElement;

  private playing = false;
  private muted = false;
  private deterministicMode = false;
  private sceneTime = 0;
  private lastRafMs = 0;
  private rafId = 0;
  private currentBeatIdx = -1;
  private firedAudioKeys = new Set<string>();
  private hudIdleTimer = 0;

  private musicEl: HTMLAudioElement | null = null;
  private activeSfx: ActiveAudio[] = [];
  private panelDomMap = new Map<string, { box: HTMLDivElement; img: HTMLImageElement; def: ComicPanelDef }>();
  private calloutDomList: Array<{ el: HTMLDivElement; at: number; duration: number; rot: number }> = [];
  private particles: Particle[] = [];
  private currentFx: FxPreset = 'space-dust';

  constructor(root: HTMLElement, scene: ComicScene) {
    this.root = root;
    this.scene = scene;

    let acc = 0;
    for (const b of scene.beats) {
      this.beatStarts.push(acc);
      acc += b.duration;
    }
    this.totalDuration = acc;

    this.buildDom();
    this.preloadAssets();
    this.bindEvents();
    this.resizeCanvas();
    this.seedParticles('space-dust');
    this.renderAtTime(0, 0);

    // Deterministic seek hook for frame-accurate preview capture
    (window as unknown as Record<string, unknown>).__COMIC_SEEK__ = (tSec: number) => {
      this.deterministicMode = true;
      this.playing = false;
      this.startOverlay.classList.add('hidden');
      this.sceneTime = clamp(tSec, 0, this.totalDuration);
      this.renderAtTime(this.sceneTime, 1 / 30);
    };
    (window as unknown as Record<string, unknown>).__COMIC_DURATION__ = this.totalDuration;
    (window as unknown as Record<string, unknown>).__COMIC_HIDE_HUD__ = (hide: boolean) => {
      this.hud.style.display = hide ? 'none' : '';
    };
  }

  private buildDom(): void {
    this.root.innerHTML = '';
    this.viewport = document.createElement('div');
    this.viewport.className = 'comic-viewport';

    this.shakeLayer = document.createElement('div');
    this.shakeLayer.className = 'comic-shake-layer';

    this.panelsLayer = document.createElement('div');
    this.panelsLayer.className = 'comic-panels-layer';

    const screentone = document.createElement('div');
    screentone.className = 'comic-screentone';

    const inkFrame = document.createElement('div');
    inkFrame.className = 'comic-ink-frame';

    this.fxCanvas = document.createElement('canvas');
    this.fxCanvas.className = 'comic-fx-canvas';
    this.fxCtx = this.fxCanvas.getContext('2d')!;

    this.flashLayer = document.createElement('div');
    this.flashLayer.className = 'comic-flash-layer';

    this.calloutsLayer = document.createElement('div');
    this.calloutsLayer.className = 'comic-callouts-layer';

    this.shakeLayer.append(
      this.panelsLayer,
      screentone,
      inkFrame,
      this.fxCanvas,
      this.flashLayer,
      this.calloutsLayer,
    );

    // End Card
    this.endCard = document.createElement('div');
    this.endCard.className = 'comic-endcard';
    this.endCard.innerHTML = `
      <div class="comic-endcard-halftone"></div>
      <div class="comic-title-logo">${this.scene.title}</div>
      <div class="comic-title-sub">${this.scene.subtitle}</div>
      <div class="comic-end-actions">
        <button class="comic-btn primary" id="comic-btn-replay" type="button">
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M2.5 8a5.5 5.5 0 1 0 1.4-3.65L2.5 5.8" />
            <path d="M2.5 2.5v3.3h3.3" />
          </svg>
          Replay
        </button>
        <a class="comic-btn" href="./index.html">
          <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
            <polygon points="4,2.5 13.5,8 4,13.5" />
          </svg>
          Play Demo
        </a>
      </div>
    `;

    // Start Overlay (unlocks iOS Safari audio)
    const firstPanelImg = this.scene.beats[0]?.panels[0]?.image ?? '';
    this.startOverlay = document.createElement('div');
    this.startOverlay.className = 'comic-start-overlay';
    this.startOverlay.innerHTML = `
      <img class="comic-start-bg" src="${firstPanelImg}" alt="" />
      <div class="comic-start-kicker">OPENING MOTION COMIC · TEST</div>
      <div class="comic-start-title">${this.scene.title}</div>
      <button class="comic-btn primary" id="comic-btn-start" type="button">
        <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
          <polygon points="4,2.5 13.5,8 4,13.5" />
        </svg>
        Tap to Watch
      </button>
      <div class="comic-start-hint">Sound on · Tap anywhere during playback to advance a beat</div>
    `;

    // HUD
    this.hud = document.createElement('div');
    this.hud.className = 'comic-hud';
    this.hud.innerHTML = `
      <div class="comic-hud-top">
        <div class="comic-beat-pill" id="comic-beat-pill">01 / 09</div>
        <div class="comic-hud-right">
          <button class="comic-icon-btn" id="comic-btn-mute" type="button" aria-label="Toggle Mute">
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polygon points="2.5,6 5.8,6 9.5,3 9.5,13 5.8,10 2.5,10" fill="currentColor" stroke="none" />
              <path d="M11.6 5.5a3.5 3.5 0 0 1 0 5" />
              <path d="M13.5 3.8a6 6 0 0 1 0 8.4" />
            </svg>
            <span>Sound</span>
          </button>
          <button class="comic-icon-btn" id="comic-btn-skip" type="button">
            <span>Skip</span>
            <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true">
              <polygon points="2,3 9,8 2,13" />
              <rect x="10.8" y="3" width="2.4" height="10" rx="0.6" />
            </svg>
          </button>
        </div>
      </div>
      <div class="comic-progress-wrap">
        <div class="comic-tap-tip">Tap to advance</div>
        <div class="comic-progress-track">
          <div class="comic-progress-fill" id="comic-progress-fill"></div>
        </div>
      </div>
    `;

    this.viewport.append(this.shakeLayer, this.endCard, this.hud, this.startOverlay);
    this.root.appendChild(this.viewport);

    this.beatPill = this.hud.querySelector('#comic-beat-pill')!;
    this.progressFill = this.hud.querySelector('#comic-progress-fill')!;
    this.muteBtn = this.hud.querySelector('#comic-btn-mute')!;
  }

  private preloadAssets(): void {
    for (const beat of this.scene.beats) {
      for (const p of beat.panels) {
        const img = new Image();
        img.src = p.image;
      }
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', () => this.resizeCanvas());

    this.startOverlay.addEventListener('click', () => {
      this.start();
    });

    this.endCard.querySelector('#comic-btn-replay')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.restart();
    });

    this.hud.querySelector('#comic-btn-skip')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.skipToEnd();
    });

    this.muteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleMute();
    });

    this.viewport.addEventListener('click', (e) => {
      if (!this.playing) return;
      const target = e.target as HTMLElement;
      if (target.closest('button') || target.closest('a')) return;
      this.pokeHud();
      this.advanceBeat();
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.code === 'ArrowRight' || e.code === 'Enter') {
        e.preventDefault();
        if (!this.playing && !this.startOverlay.classList.contains('hidden')) {
          this.start();
        } else if (this.playing) {
          this.advanceBeat();
        }
      } else if (e.code === 'ArrowLeft' && this.playing) {
        e.preventDefault();
        this.jumpToBeat(Math.max(0, this.currentBeatIdx - 1));
      } else if (e.code === 'KeyS' || e.code === 'Escape') {
        if (this.playing) this.skipToEnd();
      } else if (e.code === 'KeyM') {
        this.toggleMute();
      } else if (e.code === 'KeyR') {
        this.restart();
      }
    });
  }

  private pokeHud(): void {
    this.hud.classList.remove('dimmed');
    this.hudIdleTimer = 0;
  }

  private resizeCanvas(): void {
    const rect = this.viewport.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.fxCanvas.width = Math.max(1, Math.round(rect.width * dpr));
    this.fxCanvas.height = Math.max(1, Math.round(rect.height * dpr));
  }

  public start(): void {
    this.deterministicMode = false;
    this.startOverlay.classList.add('hidden');
    this.endCard.classList.remove('visible');
    this.stopAllAudio();
    this.firedAudioKeys.clear();
    this.sceneTime = 0;
    this.currentBeatIdx = -1;
    this.playing = true;
    this.pokeHud();

    // Start music cue immediately inside the user gesture for iOS Safari
    this.musicEl = new Audio(this.scene.music.src);
    this.musicEl.volume = this.muted ? 0 : this.scene.music.volume;
    this.musicEl.currentTime = 0;
    this.musicEl.play().catch(() => {});

    this.lastRafMs = performance.now();
    cancelAnimationFrame(this.rafId);
    this.rafId = requestAnimationFrame((now) => this.loop(now));
  }

  public restart(): void {
    this.start();
  }

  public skipToEnd(): void {
    this.jumpToBeat(this.scene.beats.length - 1);
  }

  public advanceBeat(): void {
    const next = this.currentBeatIdx + 1;
    if (next < this.scene.beats.length) {
      this.jumpToBeat(next);
    }
  }

  public jumpToBeat(idx: number): void {
    const targetTime = this.beatStarts[clamp(idx, 0, this.scene.beats.length - 1)] ?? 0;
    this.sceneTime = targetTime;
    this.stopAllSfx();
    this.firedAudioKeys.clear();
    if (this.musicEl && !this.deterministicMode) {
      try {
        this.musicEl.currentTime = Math.min(targetTime, Math.max(0, (this.musicEl.duration || 60) - 0.5));
        if (this.musicEl.paused && this.playing) {
          this.musicEl.play().catch(() => {});
        }
      } catch {
        // Ignore seek error before metadata loads
      }
    }
    this.renderAtTime(this.sceneTime, 0.016);
  }

  private toggleMute(): void {
    this.muted = !this.muted;
    const label = this.muteBtn.querySelector('span');
    if (label) label.textContent = this.muted ? 'Muted' : 'Sound';
    if (this.musicEl) {
      this.musicEl.volume = this.muted ? 0 : this.scene.music.volume;
    }
    for (const s of this.activeSfx) {
      s.el.volume = this.muted ? 0 : s.baseVolume;
    }
  }

  private stopAllSfx(): void {
    for (const s of this.activeSfx) {
      s.el.pause();
      s.el.currentTime = 0;
    }
    this.activeSfx = [];
  }

  private stopAllAudio(): void {
    this.stopAllSfx();
    if (this.musicEl) {
      this.musicEl.pause();
      this.musicEl.currentTime = 0;
      this.musicEl = null;
    }
  }

  private loop(nowMs: number): void {
    if (!this.playing) return;
    const dt = clamp((nowMs - this.lastRafMs) / 1000, 0, 0.1);
    this.lastRafMs = nowMs;

    this.sceneTime += dt;
    this.hudIdleTimer += dt;
    if (this.hudIdleTimer > 2.6 && !this.scene.beats[this.currentBeatIdx]?.isEndCard) {
      this.hud.classList.add('dimmed');
    }

    if (this.sceneTime >= this.totalDuration) {
      this.sceneTime = this.totalDuration;
      this.renderAtTime(this.sceneTime, dt);
      this.playing = false;
      this.hud.classList.remove('dimmed');
      return;
    }

    this.renderAtTime(this.sceneTime, dt);
    this.rafId = requestAnimationFrame((t) => this.loop(t));
  }

  private findBeatIndex(t: number): number {
    for (let i = this.scene.beats.length - 1; i >= 0; i--) {
      if (t >= this.beatStarts[i]) return i;
    }
    return 0;
  }

  private mountBeat(beatIdx: number): void {
    this.currentBeatIdx = beatIdx;
    const beat = this.scene.beats[beatIdx];
    this.beatPill.textContent = beat.label;

    this.panelsLayer.innerHTML = '';
    this.panelDomMap.clear();
    for (const p of beat.panels) {
      const box = document.createElement('div');
      box.className = 'comic-panel';
      if (p.rect) {
        box.style.left = `${p.rect.left}%`;
        box.style.top = `${p.rect.top}%`;
        box.style.width = `${p.rect.width}%`;
        box.style.height = `${p.rect.height}%`;
        if (p.rect.clipPath) box.style.clipPath = p.rect.clipPath;
      } else {
        box.style.left = '0%';
        box.style.top = '0%';
        box.style.width = '100%';
        box.style.height = '100%';
      }

      const img = document.createElement('img');
      img.className = 'comic-panel-img';
      img.src = p.image;
      img.alt = beat.label;
      box.appendChild(img);
      this.panelsLayer.appendChild(box);
      this.panelDomMap.set(p.id, { box, img, def: p });
    }

    // Mount callouts
    this.calloutsLayer.innerHTML = '';
    this.calloutDomList = [];
    for (const c of beat.callouts ?? []) {
      const el = document.createElement('div');
      el.className = `comic-callout size-${c.size ?? 'lg'}`;
      el.textContent = c.text;
      el.style.left = `${c.x}%`;
      el.style.top = `${c.y}%`;
      el.style.color = c.color;
      el.style.textShadow = `-3px 3px 0 ${c.accent}, 3px -2px 0 #07070c`;
      el.style.opacity = '0';
      this.calloutsLayer.appendChild(el);
      this.calloutDomList.push({ el, at: c.at, duration: c.duration, rot: c.rot });
    }

    const skipBtn = this.hud.querySelector<HTMLElement>('#comic-btn-skip');
    const tapTip = this.hud.querySelector<HTMLElement>('.comic-tap-tip');
    if (beat.isEndCard) {
      this.endCard.classList.add('visible');
      if (skipBtn) skipBtn.style.display = 'none';
      if (tapTip) tapTip.style.display = 'none';
    } else {
      this.endCard.classList.remove('visible');
      if (skipBtn) skipBtn.style.display = '';
      if (tapTip) tapTip.style.display = '';
    }

    if (this.currentFx !== beat.fx) {
      this.currentFx = beat.fx;
      this.seedParticles(beat.fx);
    }
  }

  private renderAtTime(t: number, dt: number): void {
    const beatIdx = this.findBeatIndex(t);
    if (beatIdx !== this.currentBeatIdx) {
      this.mountBeat(beatIdx);
    }

    const beat = this.scene.beats[beatIdx];
    const beatStart = this.beatStarts[beatIdx];
    const localT = clamp(t - beatStart, 0, beat.duration);
    const beatProgress = clamp(localT / Math.max(0.01, beat.duration), 0, 1);

    this.progressFill.style.width = `${clamp((t / this.totalDuration) * 100, 0, 100).toFixed(2)}%`;

    // Trigger audio cues
    if (!this.deterministicMode && this.playing) {
      for (let i = 0; i < (beat.audio?.length ?? 0); i++) {
        const cue = beat.audio![i];
        const key = `${beat.id}-a-${i}`;
        if (localT >= cue.at && !this.firedAudioKeys.has(key)) {
          this.firedAudioKeys.add(key);
          const el = new Audio(cue.src);
          el.volume = this.muted ? 0 : cue.volume;
          el.loop = !!cue.loop;
          el.play().catch(() => {});
          this.activeSfx.push({
            el,
            baseVolume: cue.volume,
            fadeOutAt: cue.fadeOutAt,
            fadeOutDuration: cue.fadeOutDuration,
            startedAtSceneTime: t,
          });
        }
      }
      // Update fade-outs
      for (const s of this.activeSfx) {
        if (s.fadeOutAt !== undefined && s.fadeOutDuration) {
          const elapsed = t - s.startedAtSceneTime;
          if (elapsed >= s.fadeOutAt) {
            const f = 1 - clamp((elapsed - s.fadeOutAt) / s.fadeOutDuration, 0, 1);
            s.el.volume = this.muted ? 0 : s.baseVolume * f;
            if (f <= 0) s.el.pause();
          }
        }
      }
    }

    // Animate panels
    for (const { box, img, def } of this.panelDomMap.values()) {
      const enterAt = def.enterAt ?? 0;
      const enterDur = def.enterDuration ?? 0.35;
      if (localT < enterAt) {
        box.style.opacity = '0';
        continue;
      }
      const et = clamp((localT - enterAt) / enterDur, 0, 1);
      const ee = easeOutCubic(et);
      const kind = def.enterKind ?? 'fade';

      let boxTx = 0;
      let boxTy = 0;
      let boxScale = 1;
      let opacity = 1;

      if (kind === 'fade') {
        opacity = ee;
      } else if (kind === 'slide-left') {
        boxTx = (1 - ee) * 18;
        opacity = clamp(et * 2.4, 0, 1);
      } else if (kind === 'slide-right') {
        boxTx = -(1 - ee) * 18;
        opacity = clamp(et * 2.4, 0, 1);
      } else if (kind === 'slam') {
        boxScale = lerp(1.18, 1.0, easeOutBack(et));
        opacity = clamp(et * 4, 0, 1);
      } else if (kind === 'slash') {
        boxTx = (1 - ee) * -10;
        boxScale = lerp(1.1, 1.0, ee);
        opacity = clamp(et * 4, 0, 1);
      } else if (kind === 'zoom-cut') {
        boxScale = lerp(0.94, 1.0, ee);
        opacity = clamp(et * 3, 0, 1);
      }

      box.style.opacity = opacity.toFixed(3);
      box.style.transform = `translate3d(${boxTx.toFixed(2)}%, ${boxTy.toFixed(2)}%, 0) scale(${boxScale.toFixed(4)})`;

      // Ken Burns / parallax pan inside panel
      const pDur = Math.max(0.1, beat.duration - enterAt);
      const pt = clamp((localT - enterAt) / pDur, 0, 1);
      const ix = lerp(def.from.x, def.to.x, pt);
      const iy = lerp(def.from.y, def.to.y, pt);
      const is = lerp(def.from.scale, def.to.scale, pt);
      const ir = lerp(def.from.rot ?? 0, def.to.rot ?? 0, pt);
      img.style.transform = `translate3d(${ix.toFixed(2)}%, ${iy.toFixed(2)}%, 0) scale(${is.toFixed(4)}) rotate(${ir.toFixed(2)}deg)`;
    }

    // Animate comic SFX callouts
    for (const c of this.calloutDomList) {
      const ct = localT - c.at;
      if (ct < 0 || ct > c.duration) {
        c.el.style.opacity = '0';
        continue;
      }
      const pop = easeOutBack(clamp(ct / 0.18, 0, 1));
      const fadeOut = ct > c.duration - 0.35 ? clamp((c.duration - ct) / 0.35, 0, 1) : 1;
      const jitterX = ct < 0.25 ? Math.sin(ct * 90) * 3 : 0;
      const jitterY = ct < 0.25 ? Math.cos(ct * 75) * 2 : 0;
      c.el.style.opacity = fadeOut.toFixed(3);
      c.el.style.transform = `translate(-50%, -50%) translate(${jitterX.toFixed(1)}px, ${jitterY.toFixed(1)}px) rotate(${c.rot}deg) scale(${(0.35 + pop * 0.65).toFixed(3)})`;
    }

    // Flashes & camera shake
    let shakeTrauma = 0;
    let flashOpacity = 0;
    let flashClass = 'comic-flash-layer';
    let flashBg = 'transparent';

    for (const f of beat.flashes ?? []) {
      const ft = localT - f.at;
      if (ft >= 0 && ft <= f.duration) {
        const k = 1 - ft / f.duration;
        flashOpacity = Math.max(flashOpacity, k);
        if (f.kind === 'trigger-invert') {
          flashClass = 'comic-flash-layer trigger-invert';
          flashBg = '#ffffff';
          flashOpacity = k > 0.2 ? 0.96 : k * 4.5;
        } else if (f.kind === 'red') {
          flashBg = 'rgba(239, 68, 68, 0.72)';
        } else if (f.kind === 'magenta') {
          flashBg = 'rgba(255, 43, 214, 0.72)';
        } else {
          flashBg = 'rgba(255, 255, 255, 0.92)';
        }
      }
      if (f.shake && ft >= 0 && ft <= 0.75) {
        const decay = Math.pow(1 - ft / 0.75, 2);
        shakeTrauma = Math.max(shakeTrauma, f.shake * decay);
      }
    }

    // Subtle continuous rumble on intense beats
    if (beat.fx === 'reactor-burst' || beat.fx === 'tithe-charge') {
      shakeTrauma = Math.max(shakeTrauma, 0.14);
    } else if (beat.fx === 'fist-sparks') {
      shakeTrauma = Math.max(shakeTrauma, 0.1);
    }

    this.flashLayer.className = flashClass;
    this.flashLayer.style.background = flashBg;
    this.flashLayer.style.opacity = flashOpacity.toFixed(3);

    if (shakeTrauma > 0.005) {
      const sx = Math.sin(t * 78.3) * shakeTrauma * 14;
      const sy = Math.cos(t * 63.7) * shakeTrauma * 10;
      const sr = Math.sin(t * 51.1) * shakeTrauma * 1.1;
      this.shakeLayer.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) rotate(${sr.toFixed(2)}deg)`;
    } else {
      this.shakeLayer.style.transform = 'translate3d(0,0,0)';
    }

    // Render 2D FX canvas (speed lines, particles, red strobe)
    this.renderFxCanvas(beat, localT, beatProgress, dt);
  }

  private seedParticles(fx: FxPreset): void {
    this.particles = [];
    const count =
      fx === 'reactor-burst' ? 62 :
      fx === 'tithe-charge' || fx === 'fist-sparks' ? 46 :
      fx === 'pod-bubbles' ? 38 :
      fx === 'title-card' ? 28 : 34;

    for (let i = 0; i < count; i++) {
      this.particles.push(this.makeParticle(fx, true));
    }
  }

  private makeParticle(fx: FxPreset, randomPos: boolean): Particle {
    const r = (a: number, b: number) => a + Math.random() * (b - a);
    if (fx === 'space-dust') {
      return {
        x: randomPos ? r(0, 1) : r(0.95, 1.05),
        y: r(0, 1),
        vx: -r(0.012, 0.04),
        vy: r(-0.006, 0.006),
        size: r(1.2, 3.2),
        alpha: r(0.25, 0.75),
        color: Math.random() < 0.5 ? '#22d3ee' : Math.random() < 0.5 ? '#ff2bd6' : '#f8fafc',
        life: 0,
        maxLife: r(4, 9),
        kind: 'dot',
        rot: 0,
        vrot: 0,
      };
    }
    if (fx === 'chamber-mist') {
      return {
        x: randomPos ? r(0, 1) : r(-0.1, 0),
        y: r(0.62, 0.98),
        vx: r(0.02, 0.05),
        vy: r(-0.012, -0.002),
        size: r(18, 46),
        alpha: r(0.07, 0.16),
        color: Math.random() < 0.5 ? '#22d3ee' : '#c084fc',
        life: 0,
        maxLife: r(4, 8),
        kind: 'smoke',
        rot: 0,
        vrot: 0,
      };
    }
    if (fx === 'pod-bubbles') {
      return {
        x: r(0.18, 0.82),
        y: randomPos ? r(0, 1) : r(0.98, 1.12),
        vx: r(-0.012, 0.012),
        vy: -r(0.06, 0.16),
        size: r(3, 10),
        alpha: r(0.35, 0.8),
        color: '#67e8f9',
        life: 0,
        maxLife: r(3, 7),
        kind: 'bubble',
        rot: 0,
        vrot: 0,
      };
    }
    if (fx === 'reactor-burst') {
      const ang = r(0, Math.PI * 2);
      const spd = r(0.28, 0.85);
      const palette = ['#ff2bd6', '#22d3ee', '#a3ff12', '#ffffff'];
      return {
        x: randomPos ? 0.5 + Math.cos(ang) * r(0.04, 0.45) : 0.5,
        y: randomPos ? 0.5 + Math.sin(ang) * r(0.04, 0.45) : 0.5,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: r(4, 15),
        alpha: r(0.65, 1.0),
        color: palette[Math.floor(Math.random() * palette.length)],
        life: 0,
        maxLife: r(0.9, 2.2),
        kind: Math.random() < 0.55 ? 'shard' : 'spark',
        rot: r(0, Math.PI * 2),
        vrot: r(-6, 6),
      };
    }
    if (fx === 'fist-sparks' || fx === 'tithe-charge') {
      const ang = r(0, Math.PI * 2);
      const spd = r(0.18, 0.55);
      return {
        x: randomPos ? r(0, 1) : 0.5 + r(-0.25, 0.25),
        y: randomPos ? r(0, 1) : 0.55 + r(-0.2, 0.2),
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: r(2.5, 6.5),
        alpha: r(0.6, 0.95),
        color: Math.random() < 0.45 ? '#22d3ee' : Math.random() < 0.7 ? '#ff2bd6' : '#fb7185',
        life: 0,
        maxLife: r(0.8, 1.8),
        kind: 'spark',
        rot: ang,
        vrot: 0,
      };
    }
    // aftermath-embers / red-alert / title-card
    return {
      x: r(0, 1),
      y: randomPos ? r(0, 1) : r(0.95, 1.05),
      vx: r(-0.03, 0.045),
      vy: -r(0.04, 0.14),
      size: r(1.8, 4.8),
      alpha: r(0.4, 0.9),
      color: fx === 'title-card'
        ? (Math.random() < 0.5 ? '#22d3ee' : '#ff2bd6')
        : (Math.random() < 0.65 ? '#fb7185' : '#fde047'),
      life: 0,
      maxLife: r(2.5, 5.5),
      kind: 'dot',
      rot: 0,
      vrot: 0,
    };
  }

  private renderFxCanvas(beat: ComicBeat, localT: number, _progress: number, dt: number): void {
    const ctx = this.fxCtx;
    const w = this.fxCanvas.width;
    const h = this.fxCanvas.height;
    ctx.clearRect(0, 0, w, h);

    // 1. Red alert pulsing ambient strobe
    if (beat.redStrobe && beat.redStrobe > 0) {
      const pulse = (Math.sin(localT * 6.5) * 0.5 + 0.5) * beat.redStrobe * 0.24;
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.22, w * 0.5, h * 0.5, w * 0.72);
      grad.addColorStop(0, 'rgba(239, 68, 68, 0)');
      grad.addColorStop(1, `rgba(239, 68, 68, ${pulse.toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    // 2. Studio Trigger radial anime speed lines
    if (beat.speedLines && beat.speedLines > 0) {
      const count = Math.round(32 + beat.speedLines * 36);
      const cx = w * 0.5;
      const cy = h * 0.5;
      const maxR = Math.hypot(cx, cy) * 1.08;
      const stepFrame = Math.floor(localT * 18); // crisp 18fps anime hand-drawn jitter!
      ctx.save();
      for (let i = 0; i < count; i++) {
        const seed = (i * 9301 + stepFrame * 49297) % 233280;
        const rn = seed / 233280;
        const ang = (i / count) * Math.PI * 2 + (rn - 0.5) * 0.08;
        const innerR = maxR * (0.44 + rn * 0.24);
        const thickness = (1.5 + rn * 4.5) * (w / 1280);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * innerR, cy + Math.sin(ang) * innerR);
        ctx.lineTo(cx + Math.cos(ang + 0.008) * maxR, cy + Math.sin(ang + 0.008) * maxR);
        ctx.lineTo(cx + Math.cos(ang - 0.008) * maxR, cy + Math.sin(ang - 0.008) * maxR);
        ctx.closePath();
        if (rn > 0.86) {
          ctx.fillStyle = `rgba(255, 43, 214, ${(0.32 * beat.speedLines).toFixed(2)})`;
        } else if (rn > 0.72) {
          ctx.fillStyle = `rgba(34, 211, 238, ${(0.28 * beat.speedLines).toFixed(2)})`;
        } else {
          ctx.fillStyle = `rgba(7, 7, 14, ${(0.45 * beat.speedLines).toFixed(2)})`;
        }
        ctx.fill();
        ctx.lineWidth = thickness;
      }
      ctx.restore();
    }

    // 3. Foreground parallax particles
    const scale = w / 1280;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;

      if (p.life > p.maxLife || p.x < -0.15 || p.x > 1.15 || p.y < -0.15 || p.y > 1.15) {
        this.particles[i] = this.makeParticle(beat.fx, false);
        continue;
      }

      const px = p.x * w;
      const py = p.y * h;
      const sz = p.size * scale;
      const fade = Math.min(1, p.life * 4) * Math.min(1, (p.maxLife - p.life) * 2.5);
      ctx.save();
      ctx.globalAlpha = clamp(p.alpha * fade, 0, 1);

      if (p.kind === 'bubble') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1.6 * scale;
        ctx.beginPath();
        ctx.arc(px, py, sz, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(px - sz * 0.3, py - sz * 0.3, sz * 0.24, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'smoke') {
        const g = ctx.createRadialGradient(px, py, 0, px, py, sz);
        g.addColorStop(0, p.color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, sz, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'shard') {
        ctx.translate(px, py);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.strokeStyle = '#07070c';
        ctx.lineWidth = 1.8 * scale;
        ctx.beginPath();
        ctx.moveTo(0, -sz);
        ctx.lineTo(sz * 0.65, 0);
        ctx.lineTo(-sz * 0.4, sz * 0.8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (p.kind === 'spark') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2.2 * scale;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px - p.vx * w * 0.045, py - p.vy * h * 0.045);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(px, py, sz, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
}
