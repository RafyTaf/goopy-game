import type { EnemyTypeId } from '../../config';

export type GameModeId = 'mission' | 'waves';

export type WavesScreen = 'inactive' | 'playing' | 'gameover';

export type WavesRoomId = 'start' | 'medbay' | 'reactor' | 'hangar';

export interface Vec2 {
  x: number;
  z: number;
}

export interface RectBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface WavesRoomDef {
  readonly id: WavesRoomId;
  readonly name: string;
  readonly bounds: RectBounds;
  readonly accentColor: number;
  readonly unlockedByDefault: boolean;
  readonly unlockedByDoors: readonly string[];
  readonly obstacles?: readonly { x: number; z: number; radius: number; label?: string }[];
}

export interface WavesCorridorDef {
  readonly id: string;
  readonly bounds: RectBounds;
  readonly doorId: string;
}

export interface WavesDoorDef {
  readonly id: string;
  readonly label: string;
  readonly cost: number;
  readonly x: number;
  readonly z: number;
  readonly orientation: 'ns' | 'ew'; // ns = blocks North-South movement (door frame runs East-West); ew = blocks East-West
  readonly width: number;
  readonly connectsRooms: readonly [WavesRoomId, WavesRoomId];
}

export interface BarricadeDef {
  readonly id: string;
  readonly roomId: WavesRoomId;
  /** World center of the window frame on the wall */
  readonly x: number;
  readonly z: number;
  /** Unit vector pointing INTO the playable room */
  readonly inX: number;
  readonly inZ: number;
  /** Spawn point outside the window where enemies materialize */
  readonly spawnX: number;
  readonly spawnZ: number;
  /** Point inside the room where enemies finish climbing through */
  readonly entryX: number;
  readonly entryZ: number;
}

export interface MysteryBoxSpotDef {
  readonly id: string;
  readonly roomId: WavesRoomId;
  readonly x: number;
  readonly z: number;
  readonly rotY: number;
}

/**
 * Extensible interactable contract so future perks, weapons, and power-ups
 * can plug directly into the same prompt & hold-to-interact loop.
 */
export interface Interactable {
  readonly id: string;
  readonly kind: 'barricade' | 'door' | 'mystery_box' | 'perk' | 'weapon';
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  /** Hold duration in seconds required to trigger (0.35s for purchases, 0.55s per board rebuild). */
  readonly holdDuration: number;
  /** If true, holding continuously repeats the action (e.g., rebuilding multiple barricade boards). */
  readonly repeatable?: boolean;
  isAvailable(): boolean;
  getPrompt(): {
    title: string;
    subtitle?: string;
    cost?: number;
    affordable: boolean;
    accentColor?: string;
  };
  onComplete(): boolean;
}

export type AllyTypeId = 'star_goop' | 'reformed_brute' | 'spark_zip' | 'aegis_titan';

export interface AllyArchetypeDef {
  readonly id: AllyTypeId;
  readonly displayName: string;
  readonly title: string;
  readonly modelPath: string;
  readonly modelScale: number;
  readonly radius: number;
  readonly maxHp: number;
  readonly damage: number;
  readonly moveSpeed: number;
  readonly attackRange: number;
  readonly attackCooldown: number;
  readonly tintColor: number;
  readonly accentHex: string;
  readonly iconEmoji: string;
}

export interface PointsPopup {
  readonly id: number;
  readonly amount: number;
  readonly reason: string;
  readonly createdAt: number;
}

export type PerkId = 'jugger' | 'power_fists' | 'speed_goop';

export interface PerkStationDef {
  readonly id: PerkId;
  readonly roomId: WavesRoomId;
  readonly name: string;
  readonly shortDesc: string;
  readonly cost: number;
  readonly x: number;
  readonly z: number;
  readonly rotY: number;
  readonly colorHex: number;
  readonly accentCss: string;
  readonly icon: string;
}

export type PowerupKind = 'double_points' | 'insta_ko' | 'carpenter' | 'max_health';

export interface PowerupDrop {
  readonly id: number;
  readonly kind: PowerupKind;
  readonly x: number;
  readonly z: number;
  readonly colorHex: number;
  readonly accentCss: string;
  readonly label: string;
  age: number;
  readonly lifetime: number;
}

export interface WavesEnemyMeta {
  readonly enemyId: number;
  readonly archetype: EnemyTypeId;
  state: 'approaching_barricade' | 'tearing_barricade' | 'climbing' | 'combat';
  barricadeId: string;
  climbProgress: number;
  tearCooldown: number;
  tearSwingTimer: number;
  vaultY: number;
  speedMult: number;
}

export interface WavesStats {
  round: number;
  bestRound: number;
  points: number;
  totalPointsEarned: number;
  kills: number;
  alliesRolled: number;
  doorsOpened: number;
}
