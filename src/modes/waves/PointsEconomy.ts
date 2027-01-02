import type { PointsPopup } from './types';

export const WAVES_POINTS = {
  startingPoints: 500,
  hitReward: 10,
  normalKillReward: 60,
  finisherKillReward: 100, // Heavy / Hook / Counter / Execution (like Zombies melee/knife kill)
  boardRebuildReward: 10,
  doorCostTier1: 750,
  doorCostTier2: 1000,
  mysteryBoxCost: 950,
} as const;

export class PointsEconomy {
  private _points: number = WAVES_POINTS.startingPoints;
  private _totalEarned: number = WAVES_POINTS.startingPoints;
  private _barricadeEarnedThisRound = 0;
  private _roundCap = 40;
  private _multiplier = 1;
  private nextPopupId = 1;
  private popupListeners: Array<(popup: PointsPopup) => void> = [];

  public get points(): number {
    return this._points;
  }

  public get totalEarned(): number {
    return this._totalEarned;
  }

  public get barricadeEarnedThisRound(): number {
    return this._barricadeEarnedThisRound;
  }

  public get barricadeRoundCap(): number {
    return this._roundCap;
  }

  public onPopup(cb: (popup: PointsPopup) => void): void {
    this.popupListeners.push(cb);
  }

  public reset(): void {
    this._points = WAVES_POINTS.startingPoints;
    this._totalEarned = WAVES_POINTS.startingPoints;
    this._barricadeEarnedThisRound = 0;
    this._roundCap = 40;
    this._multiplier = 1;
  }

  public onRoundStart(round: number): void {
    this._barricadeEarnedThisRound = 0;
    // BO1/BO2-style per-round repair cap: 40 on round 1, +10 per round, capped at 400
    this._roundCap = Math.min(400, 30 + round * 10);
  }

  public canAfford(cost: number): boolean {
    return this._points >= cost;
  }

  public setMultiplier(mult: number): void {
    this._multiplier = Math.max(1, mult);
  }

  public award(amount: number, reason = ''): number {
    if (amount <= 0) return 0;
    const scaled = Math.round(amount * this._multiplier);
    this._points += scaled;
    this._totalEarned += scaled;
    this.emitPopup(scaled, this._multiplier > 1 && reason ? reason + ' 2×' : reason);
    return scaled;
  }

  public awardHit(): number {
    return this.award(WAVES_POINTS.hitReward, 'HIT');
  }

  public awardKill(isFinisherOrExec: boolean): number {
    return this.award(
      isFinisherOrExec ? WAVES_POINTS.finisherKillReward : WAVES_POINTS.normalKillReward,
      isFinisherOrExec ? 'FINISHER' : 'KO',
    );
  }

  /**
   * Awards +10 for rebuilding a barricade board up to the per-round cap.
   * Returns points awarded (0 if capped, though board still rebuilds).
   */
  public awardBoardRebuild(): number {
    const remaining = this._roundCap - this._barricadeEarnedThisRound;
    if (remaining <= 0) return 0;
    const gain = Math.min(WAVES_POINTS.boardRebuildReward, remaining);
    this._barricadeEarnedThisRound += gain;
    return this.award(gain, 'REPAIR');
  }

  public spend(cost: number, reason = ''): boolean {
    if (this._points < cost) return false;
    this._points -= cost;
    this.emitPopup(-cost, reason);
    return true;
  }

  public refund(amount: number, reason = 'REFUND'): void {
    if (amount <= 0) return;
    this._points += amount;
    this.emitPopup(amount, reason);
  }

  private emitPopup(amount: number, reason: string): void {
    const popup: PointsPopup = {
      id: this.nextPopupId++,
      amount,
      reason,
      createdAt: performance.now(),
    };
    for (const cb of this.popupListeners) cb(popup);
  }
}
