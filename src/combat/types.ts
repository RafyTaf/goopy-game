import type { HandSide } from '../config';

export type CombatState =
  | 'idle'
  | 'move'
  | 'attack_windup'
  | 'attack_active'
  | 'attack_recovery'
  | 'block'
  | 'parry_active'
  | 'dodge'
  | 'hitstun'
  | 'stagger'
  | 'dead';

export interface EntityVisualState {
  x: number;
  z: number;
  rotation: number;
  vx: number;
  vz: number;
  state: CombatState;
  stateProgress: number;
  attackHand: HandSide;
  attackName: string;
  isUnblockable: boolean;
  isCounterVulnerable: boolean;
  isParryLockedOut: boolean;
  isInvulnerable: boolean;
  isLockedOn: boolean;
  isHyperArmored: boolean;
  spawnScale: number;
}

export interface Vec2 {
  x: number;
  z: number;
}

export interface AttackSpec {
  name: string;
  hand: HandSide;
  windup: number;
  active: number;
  recovery: number;
  damage: number;
  guardDamage?: number;
  staminaCost?: number;
  range: number;
  arcRad: number;
  lungeSpeed: number;
  knockback: number;
  unblockable?: boolean;
}
