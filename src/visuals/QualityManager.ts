export type QualityTier = 'high' | 'medium' | 'low';

export interface QualityInfo {
  tier: QualityTier;
  resScale: number;
  effectivePixelRatio: number;
  shadowMapSize: number;
  rollingFps: number;
  autoDowngrades: number;
}

export class QualityManager {
  private tier: QualityTier;
  private resScale = 1.0;
  private frameTimes: number[] = [];
  private readonly maxSamples = 60;
  private lowFpsTimer = 0;
  private highFpsTimer = 0;
  private autoDowngrades = 0;
  private lockedByUser = false;
  private onChange: ((info: QualityInfo) => void) | null = null;

  constructor(onChange?: (info: QualityInfo) => void) {
    this.onChange = onChange ?? null;
    this.tier = QualityManager.detectInitialTier();
  }

  public static detectInitialTier(): QualityTier {
    if (typeof window === 'undefined') return 'high';
    const isTouch =
      'ontouchstart' in window ||
      (navigator.maxTouchPoints ?? 0) > 0 ||
      window.matchMedia?.('(pointer: coarse)').matches;
    if (!isTouch) return 'high';
    // Phones (iPhone / Android phones): use 'low' tier from startup (quarter-res bloom, no MSAA HalfFloat stalls,
    // no multi-pass DOF compile hitches, crisp 1024 shadows) for rock-solid smooth framerate with zero mid-game rebuilds.
    const minDim = Math.min(window.innerWidth || 800, window.innerHeight || 600);
    if (minDim < 560) return 'low';
    // iPad / tablets: 'medium' tier (half-res bloom, DOF on finishers, 1024 shadows, no MSAA HalfFloat stalls).
    return 'medium';
  }

  public getTier(): QualityTier {
    return this.tier;
  }

  public setTier(tier: QualityTier, lock = true): void {
    this.lockedByUser = lock;
    const changed = this.tier !== tier || this.resScale !== 1.0;
    this.tier = tier;
    this.resScale = 1.0;
    this.lowFpsTimer = 0;
    this.highFpsTimer = 0;
    if (changed) this.notify();
  }

  public getEffectivePixelRatio(): number {
    const raw = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const cap = this.tier === 'high' ? 2.0 : this.tier === 'medium' ? 1.5 : 1.25;
    return Math.max(0.75, Math.min(raw, cap) * this.resScale);
  }

  public getShadowMapSize(): number {
    return this.tier === 'high' ? 2048 : 1024;
  }

  public getRollingFps(): number {
    if (this.frameTimes.length < 5) return 60;
    let sum = 0;
    for (let i = 0; i < this.frameTimes.length; i++) sum += this.frameTimes[i];
    const avg = sum / this.frameTimes.length;
    return avg > 0.0001 ? Math.min(144, 1 / avg) : 60;
  }

  public getInfo(): QualityInfo {
    return {
      tier: this.tier,
      resScale: +this.resScale.toFixed(2),
      effectivePixelRatio: +this.getEffectivePixelRatio().toFixed(2),
      shadowMapSize: this.getShadowMapSize(),
      rollingFps: +this.getRollingFps().toFixed(1),
      autoDowngrades: this.autoDowngrades,
    };
  }

  public recordFrame(rawDt: number): void {
    if (rawDt <= 0 || rawDt > 0.25) return;
    this.frameTimes.push(rawDt);
    if (this.frameTimes.length > this.maxSamples) {
      this.frameTimes.shift();
    }
    if (this.lockedByUser || this.frameTimes.length < 45) return;

    const fps = this.getRollingFps();
    // Smooth resolution-only scaling (NEVER rebuilds EffectComposer or shadowMap mid-game!)
    if (fps < 34 && this.resScale > 0.74) {
      this.lowFpsTimer += rawDt;
      this.highFpsTimer = 0;
      if (this.lowFpsTimer >= 5.0) {
        this.lowFpsTimer = 0;
        this.resScale = this.resScale > 0.86 ? 0.85 : 0.72;
        this.autoDowngrades++;
        this.frameTimes.length = 0;
        this.notify();
      }
    } else if (fps > 56 && this.resScale < 1.0) {
      this.highFpsTimer += rawDt;
      this.lowFpsTimer = 0;
      if (this.highFpsTimer >= 7.0) {
        this.highFpsTimer = 0;
        this.resScale = Math.min(1.0, +(this.resScale + 0.13).toFixed(2));
        this.notify();
      }
    } else {
      this.lowFpsTimer = Math.max(0, this.lowFpsTimer - rawDt * 0.5);
      this.highFpsTimer = 0;
    }
  }

  private notify(): void {
    this.onChange?.(this.getInfo());
  }
}
