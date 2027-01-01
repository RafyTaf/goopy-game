import { ALLY_ROSTER } from './AllyAI';
import { WAVES_MYSTERY_BOX_SPOTS } from './WavesMap';
import { WAVES_POINTS } from './PointsEconomy';
import type { AllyArchetypeDef, MysteryBoxSpotDef } from './types';

export const MAX_ACTIVE_ALLIES = 2;

export type MysteryBoxPhase = 'idle' | 'rolling' | 'presenting' | 'gremlin_relocating';

export interface MysteryBoxState {
  phase: MysteryBoxPhase;
  spotIndex: number;
  spot: MysteryBoxSpotDef;
  rollTimer: number;
  rollDuration: number;
  displayedAlly: AllyArchetypeDef;
  chosenAlly: AllyArchetypeDef | null;
  totalRollsAtSpot: number;
}

export class MysteryBoxSystem {
  private spotIndex = 0;
  private phase: MysteryBoxPhase = 'idle';
  private rollTimer = 0;
  private readonly rollDuration = 2.3;
  private presentTimer = 0;
  private displayIndex = 0;
  private cycleAccum = 0;
  private chosenAlly: AllyArchetypeDef | null = null;
  private rollsAtCurrentSpot = 0;

  public reset(): void {
    this.spotIndex = 0;
    this.phase = 'idle';
    this.rollTimer = 0;
    this.presentTimer = 0;
    this.displayIndex = 0;
    this.cycleAccum = 0;
    this.chosenAlly = null;
    this.rollsAtCurrentSpot = 0;
  }

  public getCost(): number {
    return WAVES_POINTS.mysteryBoxCost;
  }

  public getSpot(): MysteryBoxSpotDef {
    return WAVES_MYSTERY_BOX_SPOTS[this.spotIndex];
  }

  public getPhase(): MysteryBoxPhase {
    return this.phase;
  }

  public getState(): MysteryBoxState {
    return {
      phase: this.phase,
      spotIndex: this.spotIndex,
      spot: this.getSpot(),
      rollTimer: this.rollTimer,
      rollDuration: this.rollDuration,
      displayedAlly: this.chosenAlly && this.phase === 'presenting'
        ? this.chosenAlly
        : ALLY_ROSTER[this.displayIndex % ALLY_ROSTER.length],
      chosenAlly: this.chosenAlly,
      totalRollsAtSpot: this.rollsAtCurrentSpot,
    };
  }

  public canRoll(activeAllyCount: number): { ok: boolean; reason?: string } {
    if (this.phase !== 'idle') {
      return { ok: false, reason: 'BOX ROLLING...' };
    }
    if (activeAllyCount >= MAX_ACTIVE_ALLIES) {
      return { ok: false, reason: `MAX ALLIES (${MAX_ACTIVE_ALLIES}/${MAX_ACTIVE_ALLIES})` };
    }
    return { ok: true };
  }

  public startRoll(canRelocateToOtherSpot: boolean): 'started' {
    this.phase = 'rolling';
    this.rollTimer = 0;
    this.cycleAccum = 0;
    this.rollsAtCurrentSpot++;

    // Faithful optional Teddy-Bear equivalent: after 4+ rolls at a spot, 22% chance Cosmic Gremlin moves the box
    const isGremlin =
      canRelocateToOtherSpot &&
      WAVES_MYSTERY_BOX_SPOTS.length > 1 &&
      this.rollsAtCurrentSpot >= 4 &&
      Math.random() < 0.22;

    if (isGremlin) {
      this.chosenAlly = null;
    } else {
      const idx = Math.floor(Math.random() * ALLY_ROSTER.length);
      this.chosenAlly = ALLY_ROSTER[idx];
    }
    return 'started';
  }

  /**
   * Advances box animation. Fires callbacks when the roulette lands on an ally or Gremlin.
   */
  public update(
    dt: number,
    callbacks: {
      onAllyWon: (ally: AllyArchetypeDef, spot: MysteryBoxSpotDef) => void;
      onGremlinRelocate: (newSpot: MysteryBoxSpotDef) => void;
    },
  ): void {
    if (this.phase === 'rolling') {
      this.rollTimer += dt;
      // Cycle icons faster early, slowing down dramatically near the end
      const t = Math.min(1, this.rollTimer / this.rollDuration);
      const stepInterval = 0.065 + t * t * 0.24;
      this.cycleAccum += dt;
      if (this.cycleAccum >= stepInterval) {
        this.cycleAccum = 0;
        this.displayIndex = (this.displayIndex + 1) % ALLY_ROSTER.length;
      }

      if (this.rollTimer >= this.rollDuration) {
        if (this.chosenAlly) {
          this.phase = 'presenting';
          this.presentTimer = 1.25;
          callbacks.onAllyWon(this.chosenAlly, this.getSpot());
        } else {
          this.phase = 'gremlin_relocating';
          this.presentTimer = 1.5;
          this.spotIndex = (this.spotIndex + 1) % WAVES_MYSTERY_BOX_SPOTS.length;
          this.rollsAtCurrentSpot = 0;
          callbacks.onGremlinRelocate(this.getSpot());
        }
      }
    } else if (this.phase === 'presenting' || this.phase === 'gremlin_relocating') {
      this.presentTimer -= dt;
      if (this.presentTimer <= 0) {
        this.phase = 'idle';
      }
    }
  }
}
