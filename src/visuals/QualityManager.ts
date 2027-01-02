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
    // iPad and iPhone default to medium (half-res bloom, no SSAO, crisp MSAA/SMAA)
    // and auto-downgrade to low if rolling FPS drops.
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
    const cap = this.tier === 'high' ? 2.0 : this.tier === 'medium' ? 1.5 : 1.15;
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
    // Ignore paused/backgrounded spikes
    if (rawDt <= 0 || rawDt > 0.25) return;
    this.frameTimes.push(rawDt);
    if (this.frameTimes.length > this.maxSamples) {
      this.frameTimes.shift();
    }
    if (this.lockedByUser || this.frameTimes.length < 30) return;

    const fps = this.getRollingFps();
    if (fps < 38) {
      this.lowFpsTimer += rawDt;
      this.highFpsTimer = 0;
      if (this.lowFpsTimer >= 3.0) {
        this.lowFpsTimer = 0;
        this.stepDown();
      }
    } else if (fps > 56 && this.resScale < 1.0) {
      this.highFpsTimer += rawDt;
      this.lowFpsTimer = 0;
      if (this.highFpsTimer >= 5.0) {
        this.highFpsTimer = 0;
        this.resScale = Math.min(1.0, +(this.resScale + 0.12).toFixed(2));
        this.notify();
      }
    } else {
      this.lowFpsTimer = Math.max(0, this.lowFpsTimer - rawDt * 0.5);
      this.highFpsTimer = 0;
    }
  }

  private stepDown(): void {
    if (this.resScale > 0.86) {
      this.resScale = 0.85;
      this.autoDowngrades++;
      this.notify();
      return;
    }
    if (this.tier === 'high') {
      this.tier = 'medium';
      this.resScale = 1.0;
      this.autoDowngrades++;
      this.frameTimes.length = 0;
      this.notify();
      return;
    }
    if (this.resScale > 0.74) {
      this.resScale = 0.72;
      this.autoDowngrades++;
      this.notify();
      return;
    }
    if (this.tier === 'medium') {
      this.tier = 'low';
      this.resScale = 0.85;
      this.autoDowngrades++;
      this.frameTimes.length = 0;
      this.notify();
    }
  }

  private notify(): void {
    this.onChange?.(this.getInfo());
  }
}
