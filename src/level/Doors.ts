import * as THREE from 'three';
import type { DoorDef } from './ShipLayout';

export type DoorState = 'locked' | 'open' | 'airlock_ready';

export interface DoorVisualInstance {
  def: DoorDef;
  root: THREE.Group;
  leftLeaf: THREE.Object3D;
  rightLeaf: THREE.Object3D;
  statusMaterials: THREE.MeshStandardMaterial[];
  openAmount: number; // 0 = closed, 1 = open
  targetOpen: number;
  state: DoorState;
}

const COLOR_LOCKED = new THREE.Color(0xff2a48);
const COLOR_OPEN = new THREE.Color(0x34ff88);
const COLOR_AIRLOCK = new THREE.Color(0x38f5ff);

export class DoorManager {
  private doors = new Map<string, DoorVisualInstance>();

  public register(instance: DoorVisualInstance): void {
    this.doors.set(instance.def.id, instance);
    this.applyStatusColor(instance, 0);
    this.applyLeafOffsets(instance);
  }

  public setState(doorId: string, state: DoorState, instant = false): void {
    const d = this.doors.get(doorId);
    if (!d) return;
    d.state = state;
    d.targetOpen = state === 'locked' ? 0 : 1;
    if (instant) {
      d.openAmount = d.targetOpen;
      this.applyLeafOffsets(d);
    }
    this.applyStatusColor(d, 0);
  }

  public getState(doorId: string): DoorState {
    return this.doors.get(doorId)?.state ?? 'locked';
  }

  public isBlocking(doorId: string): boolean {
    const d = this.doors.get(doorId);
    if (!d) return false;
    return d.openAmount < 0.65;
  }

  public resetAll(instant = true): void {
    for (const d of this.doors.values()) {
      d.state = 'locked';
      d.targetOpen = 0;
      if (instant) {
        d.openAmount = 0;
        this.applyLeafOffsets(d);
      }
      this.applyStatusColor(d, 0);
    }
  }

  public update(dt: number, time: number): void {
    const slideSpeed = 3.2;
    for (const d of this.doors.values()) {
      if (Math.abs(d.openAmount - d.targetOpen) > 0.001) {
        const dir = d.targetOpen > d.openAmount ? 1 : -1;
        d.openAmount = Math.max(0, Math.min(1, d.openAmount + dir * slideSpeed * dt));
        this.applyLeafOffsets(d);
      }
      this.applyStatusColor(d, time);
    }
  }

  private applyLeafOffsets(d: DoorVisualInstance): void {
    // Ease out cubic for snappy sci-fi hydraulic blast door feel
    const t = d.openAmount;
    const eased = 1 - Math.pow(1 - t, 3);
    const closedOffset = d.def.isAirlock ? 0.96 : 0.86;
    const openSlide = d.def.isAirlock ? 1.82 : 1.66;
    d.leftLeaf.position.x = -(closedOffset + eased * openSlide);
    d.rightLeaf.position.x = closedOffset + eased * openSlide;
  }

  private applyStatusColor(d: DoorVisualInstance, time: number): void {
    const col =
      d.state === 'locked'
        ? COLOR_LOCKED
        : d.state === 'airlock_ready'
          ? COLOR_AIRLOCK
          : COLOR_OPEN;
    const pulse =
      d.state === 'airlock_ready'
        ? 1.6 + Math.sin(time * 6.5) * 0.65
        : d.state === 'open'
          ? 1.45 + Math.sin(time * 3.5) * 0.25
          : 1.3;
    for (const mat of d.statusMaterials) {
      mat.color.copy(col);
      mat.emissive.copy(col);
      mat.emissiveIntensity = pulse;
    }
  }
}
