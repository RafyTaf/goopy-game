import { WAVES_BARRICADES } from './WavesMap';
import type { BarricadeDef } from './types';

export const MAX_BARRICADE_BOARDS = 5;

export interface BarricadeBoardEvent {
  readonly seq: number;
  readonly type: 'tear' | 'rebuild';
  readonly boardIndex: number;
}

export interface BarricadeRuntime {
  readonly def: BarricadeDef;
  boards: number;
  /** Enemy ID currently tearing or climbing this window, if any */
  tearingEnemyId: number | null;
  flashTimer: number;
  lastEvent: BarricadeBoardEvent | null;
}

export class BarricadeSystem {
  public readonly barricades = new Map<string, BarricadeRuntime>();
  private eventSeq = 1;

  constructor() {
    for (const def of WAVES_BARRICADES) {
      this.barricades.set(def.id, {
        def,
        boards: MAX_BARRICADE_BOARDS,
        tearingEnemyId: null,
        flashTimer: 0,
        lastEvent: null,
      });
    }
  }

  public reset(): void {
    for (const b of this.barricades.values()) {
      b.boards = MAX_BARRICADE_BOARDS;
      b.tearingEnemyId = null;
      b.flashTimer = 0;
      b.lastEvent = null;
    }
  }

  public get(id: string): BarricadeRuntime | undefined {
    return this.barricades.get(id);
  }

  public tearBoard(id: string): boolean {
    const b = this.barricades.get(id);
    if (!b || b.boards <= 0) return false;
    const removedIdx = b.boards - 1;
    b.boards--;
    b.flashTimer = 0.30;
    b.lastEvent = { seq: this.eventSeq++, type: 'tear', boardIndex: removedIdx };
    return true;
  }

  public rebuildBoard(id: string): boolean {
    const b = this.barricades.get(id);
    if (!b || b.boards >= MAX_BARRICADE_BOARDS) return false;
    const addedIdx = b.boards;
    b.boards++;
    b.flashTimer = 0.24;
    b.lastEvent = { seq: this.eventSeq++, type: 'rebuild', boardIndex: addedIdx };
    return true;
  }

  public rebuildAll(unlockedRooms: ReadonlySet<string>): number {
    let rebuilt = 0;
    for (const b of this.barricades.values()) {
      if (!unlockedRooms.has(b.def.roomId)) continue;
      while (b.boards < MAX_BARRICADE_BOARDS) {
        this.rebuildBoard(b.def.id);
        rebuilt++;
      }
    }
    return rebuilt;
  }

  public update(dt: number): void {
    for (const b of this.barricades.values()) {
      if (b.flashTimer > 0) {
        b.flashTimer = Math.max(0, b.flashTimer - dt);
      }
    }
  }
}
