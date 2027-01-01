import { WAVES_BARRICADES } from './WavesMap';
import type { BarricadeDef } from './types';

export const MAX_BARRICADE_BOARDS = 6;

export interface BarricadeRuntime {
  readonly def: BarricadeDef;
  boards: number;
  /** Enemy ID currently tearing or climbing this window, if any */
  tearingEnemyId: number | null;
  flashTimer: number;
}

export class BarricadeSystem {
  public readonly barricades = new Map<string, BarricadeRuntime>();

  constructor() {
    for (const def of WAVES_BARRICADES) {
      this.barricades.set(def.id, {
        def,
        boards: MAX_BARRICADE_BOARDS,
        tearingEnemyId: null,
        flashTimer: 0,
      });
    }
  }

  public reset(): void {
    for (const b of this.barricades.values()) {
      b.boards = MAX_BARRICADE_BOARDS;
      b.tearingEnemyId = null;
      b.flashTimer = 0;
    }
  }

  public get(id: string): BarricadeRuntime | undefined {
    return this.barricades.get(id);
  }

  public tearBoard(id: string): boolean {
    const b = this.barricades.get(id);
    if (!b || b.boards <= 0) return false;
    b.boards--;
    b.flashTimer = 0.25;
    return true;
  }

  public rebuildBoard(id: string): boolean {
    const b = this.barricades.get(id);
    if (!b || b.boards >= MAX_BARRICADE_BOARDS) return false;
    b.boards++;
    b.flashTimer = 0.22;
    return true;
  }

  public update(dt: number): void {
    for (const b of this.barricades.values()) {
      if (b.flashTimer > 0) {
        b.flashTimer = Math.max(0, b.flashTimer - dt);
      }
    }
  }
}
