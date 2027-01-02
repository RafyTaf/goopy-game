import type { EnemyTypeId, HandSide } from '../config';

export type CombatState =
  | 'idle'
  | 'move'
  | 'heavy_charge'
  | 'attack_windup'
  | 'attack_active'
  | 'attack_recovery'
  | 'hop_back'
  | 'block'
  | 'parry_active'
  | 'dodge'
  | 'hitstun'
  | 'stagger'
  | 'dead';

export type VisualEvent =
  | 'parry'
  | 'perfect_parry'
  | 'block_hit'
  | 'deflect_shove'
  | 'parried'
  | 'victory';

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
  attackStepIndex?: number;
  windupClip?: string;
  strikeClip?: string;
  isFeint?: boolean;
  enemyType?: EnemyTypeId;
  isUnblockable: boolean;
  isCounterVulnerable: boolean;
  isParryLockedOut: boolean;
  isInvulnerable: boolean;
  isLockedOn: boolean;
  isHyperArmored: boolean;
  isExhausted?: boolean;
  spawnScale: number;
  y?: number;
  tumbleX?: number;
  tumbleZ?: number;
  heavyChargeProgress?: number;
  corpseFade?: number;
  decapitated?: boolean;
  isKnockedDown?: boolean;
  hideIndicators?: boolean;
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
