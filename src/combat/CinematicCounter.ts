import * as THREE from 'three';
import { CONFIG, type EnemyTypeId, type HandSide } from '../config';

export type CinematicFinishType = 'pushback' | 'space_launch' | 'flatten';

export interface CinematicContact {
  frame: number;
  hand: HandSide;
  damageFrac: number;
  strength: 'light' | 'finisher' | 'heavy' | 'counter';
  hitStop: number;
  shake: number;
  sparkColor: number;
}

export interface CinematicSeqSpec {
  id: string;
  enemyType: EnemyTypeId;
  isExecution: boolean;
  goopyClip: string;
  enemyClip: string;
  frames: number;
  duration: number; // frames / 30
  pairDist: number;
  finishType: CinematicFinishType;
  slowMoStart: number; // seconds
  slowMoEnd: number;   // seconds
  slowMoScale: number;
  contacts: CinematicContact[];
}

export interface BufferedPostInput {
  attack: boolean;
  parry: boolean;
  dodge: boolean;
}

export interface CinematicCameraPose {
  blend: number; // 0..1 smooth blend weight
  camX: number;
  camY: number;
  camZ: number;
  lookX: number;
  lookY: number;
  lookZ: number;
}

const FPS = 30;

const SEQUENCES: CinematicSeqSpec[] = [
  // ---- BRUTE GOOP ----
  {
    id: 'brute_counter_a',
    enemyType: 'brute',
    isExecution: false,
    goopyClip: 'Counter_Seq_A',
    enemyClip: 'Countered_A',
    frames: 34,
    duration: 34 / FPS,
    pairDist: 2.18,
    finishType: 'pushback',
    slowMoStart: 0.72,
    slowMoEnd: 0.88,
    slowMoScale: 0.44,
    contacts: [
      { frame: 5,  hand: 'left',  damageFrac: 0.22, strength: 'light',    hitStop: 0.032, shake: 0.10, sparkColor: 0xffffff },
      { frame: 13, hand: 'right', damageFrac: 0.30, strength: 'finisher', hitStop: 0.042, shake: 0.16, sparkColor: 0xffd166 },
      { frame: 23, hand: 'left',  damageFrac: 0.48, strength: 'counter',  hitStop: 0.082, shake: 0.28, sparkColor: 0xfde047 },
    ],
  },
  {
    id: 'brute_counter_b',
    enemyType: 'brute',
    isExecution: false,
    goopyClip: 'Counter_Seq_B',
    enemyClip: 'Countered_B',
    frames: 34,
    duration: 34 / FPS,
    pairDist: 2.18,
    finishType: 'pushback',
    slowMoStart: 0.75,
    slowMoEnd: 0.92,
    slowMoScale: 0.44,
    contacts: [
      { frame: 5,  hand: 'left',  damageFrac: 0.16, strength: 'light',    hitStop: 0.028, shake: 0.09, sparkColor: 0xffffff },
      { frame: 10, hand: 'right', damageFrac: 0.18, strength: 'light',    hitStop: 0.028, shake: 0.10, sparkColor: 0xffffff },
      { frame: 16, hand: 'left',  damageFrac: 0.24, strength: 'finisher', hitStop: 0.040, shake: 0.15, sparkColor: 0xffd166 },
      { frame: 24, hand: 'right', damageFrac: 0.42, strength: 'counter',  hitStop: 0.085, shake: 0.30, sparkColor: 0xfde047 },
    ],
  },
  {
    id: 'brute_exec_a',
    enemyType: 'brute',
    isExecution: true,
    goopyClip: 'Execution_A',
    enemyClip: 'Executed_A',
    frames: 50,
    duration: 50 / FPS,
    pairDist: 2.18,
    finishType: 'space_launch',
    slowMoStart: 1.04,
    slowMoEnd: 1.32,
    slowMoScale: 0.36,
    contacts: [
      { frame: 5,  hand: 'left',  damageFrac: 0.12, strength: 'light',    hitStop: 0.026, shake: 0.08, sparkColor: 0xffffff },
      { frame: 10, hand: 'right', damageFrac: 0.12, strength: 'light',    hitStop: 0.026, shake: 0.09, sparkColor: 0xffffff },
      { frame: 15, hand: 'left',  damageFrac: 0.15, strength: 'finisher', hitStop: 0.036, shake: 0.13, sparkColor: 0xffd166 },
      { frame: 21, hand: 'right', damageFrac: 0.16, strength: 'finisher', hitStop: 0.040, shake: 0.15, sparkColor: 0xffd166 },
      { frame: 34, hand: 'right', damageFrac: 0.45, strength: 'counter',  hitStop: 0.098, shake: 0.34, sparkColor: 0xfde047 },
    ],
  },
  {
    id: 'brute_exec_b',
    enemyType: 'brute',
    isExecution: true,
    goopyClip: 'Execution_B',
    enemyClip: 'Executed_B',
    frames: 50,
    duration: 50 / FPS,
    pairDist: 2.18,
    finishType: 'flatten',
    slowMoStart: 1.00,
    slowMoEnd: 1.28,
    slowMoScale: 0.36,
    contacts: [
      { frame: 5,  hand: 'left',  damageFrac: 0.16, strength: 'light',    hitStop: 0.030, shake: 0.09, sparkColor: 0xffffff },
      { frame: 12, hand: 'right', damageFrac: 0.19, strength: 'finisher', hitStop: 0.038, shake: 0.14, sparkColor: 0xffd166 },
      { frame: 19, hand: 'left',  damageFrac: 0.20, strength: 'finisher', hitStop: 0.042, shake: 0.16, sparkColor: 0xffd166 },
      { frame: 33, hand: 'right', damageFrac: 0.45, strength: 'counter',  hitStop: 0.098, shake: 0.36, sparkColor: 0xfb923c },
    ],
  },

  // ---- TITAN GOOP (HEAVY) ----
  {
    id: 'titan_counter_a',
    enemyType: 'heavy',
    isExecution: false,
    goopyClip: 'Counter_Seq_Titan_A',
    enemyClip: 'Countered_A',
    frames: 36,
    duration: 36 / FPS,
    pairDist: 2.55,
    finishType: 'pushback',
    slowMoStart: 0.78,
    slowMoEnd: 0.94,
    slowMoScale: 0.42,
    contacts: [
      { frame: 6,  hand: 'left',  damageFrac: 0.22, strength: 'light',    hitStop: 0.036, shake: 0.12, sparkColor: 0xffffff },
      { frame: 16, hand: 'right', damageFrac: 0.34, strength: 'heavy',    hitStop: 0.052, shake: 0.20, sparkColor: 0xffd166 },
      { frame: 25, hand: 'left',  damageFrac: 0.44, strength: 'counter',  hitStop: 0.088, shake: 0.32, sparkColor: 0xfde047 },
    ],
  },
  {
    id: 'titan_counter_b',
    enemyType: 'heavy',
    isExecution: false,
    goopyClip: 'Counter_Seq_Titan_B',
    enemyClip: 'Countered_B',
    frames: 36,
    duration: 36 / FPS,
    pairDist: 2.55,
    finishType: 'pushback',
    slowMoStart: 0.78,
    slowMoEnd: 0.94,
    slowMoScale: 0.42,
    contacts: [
      { frame: 6,  hand: 'right', damageFrac: 0.22, strength: 'light',    hitStop: 0.036, shake: 0.12, sparkColor: 0xffffff },
      { frame: 15, hand: 'left',  damageFrac: 0.34, strength: 'heavy',    hitStop: 0.050, shake: 0.20, sparkColor: 0xffd166 },
      { frame: 25, hand: 'right', damageFrac: 0.44, strength: 'counter',  hitStop: 0.088, shake: 0.32, sparkColor: 0xfde047 },
    ],
  },
  {
    id: 'titan_exec_a',
    enemyType: 'heavy',
    isExecution: true,
    goopyClip: 'Execution_Titan_A',
    enemyClip: 'Executed_A',
    frames: 54,
    duration: 54 / FPS,
    pairDist: 2.55,
    finishType: 'space_launch',
    slowMoStart: 1.18,
    slowMoEnd: 1.46,
    slowMoScale: 0.35,
    contacts: [
      { frame: 6,  hand: 'left',  damageFrac: 0.12, strength: 'light',    hitStop: 0.030, shake: 0.10, sparkColor: 0xffffff },
      { frame: 14, hand: 'right', damageFrac: 0.14, strength: 'finisher', hitStop: 0.036, shake: 0.14, sparkColor: 0xffd166 },
      { frame: 20, hand: 'left',  damageFrac: 0.14, strength: 'finisher', hitStop: 0.036, shake: 0.14, sparkColor: 0xffd166 },
      { frame: 26, hand: 'right', damageFrac: 0.15, strength: 'heavy',    hitStop: 0.044, shake: 0.18, sparkColor: 0xfb923c },
      { frame: 38, hand: 'right', damageFrac: 0.45, strength: 'counter',  hitStop: 0.105, shake: 0.38, sparkColor: 0xfde047 },
    ],
  },
  {
    id: 'titan_exec_b',
    enemyType: 'heavy',
    isExecution: true,
    goopyClip: 'Execution_Titan_B',
    enemyClip: 'Executed_B',
    frames: 54,
    duration: 54 / FPS,
    pairDist: 2.55,
    finishType: 'flatten',
    slowMoStart: 1.18,
    slowMoEnd: 1.46,
    slowMoScale: 0.35,
    contacts: [
      { frame: 6,  hand: 'left',  damageFrac: 0.16, strength: 'light',    hitStop: 0.032, shake: 0.11, sparkColor: 0xffffff },
      { frame: 14, hand: 'right', damageFrac: 0.19, strength: 'finisher', hitStop: 0.040, shake: 0.16, sparkColor: 0xffd166 },
      { frame: 22, hand: 'left',  damageFrac: 0.20, strength: 'heavy',    hitStop: 0.046, shake: 0.18, sparkColor: 0xffd166 },
      { frame: 38, hand: 'right', damageFrac: 0.45, strength: 'counter',  hitStop: 0.105, shake: 0.40, sparkColor: 0xfb923c },
    ],
  },

  // ---- ZIP GOOP (TRICKSTER) ----
  {
    id: 'zip_counter_a',
    enemyType: 'trickster',
    isExecution: false,
    goopyClip: 'Counter_Seq_Zip_A',
    enemyClip: 'Countered_A',
    frames: 32,
    duration: 32 / FPS,
    pairDist: 1.88,
    finishType: 'pushback',
    slowMoStart: 0.70,
    slowMoEnd: 0.86,
    slowMoScale: 0.45,
    contacts: [
      { frame: 5,  hand: 'right', damageFrac: 0.20, strength: 'light',    hitStop: 0.026, shake: 0.08, sparkColor: 0xffffff },
      { frame: 11, hand: 'left',  damageFrac: 0.18, strength: 'light',    hitStop: 0.026, shake: 0.09, sparkColor: 0xffffff },
      { frame: 16, hand: 'right', damageFrac: 0.20, strength: 'finisher', hitStop: 0.034, shake: 0.13, sparkColor: 0xffd166 },
      { frame: 23, hand: 'left',  damageFrac: 0.42, strength: 'counter',  hitStop: 0.078, shake: 0.26, sparkColor: 0xfde047 },
    ],
  },
  {
    id: 'zip_counter_b',
    enemyType: 'trickster',
    isExecution: false,
    goopyClip: 'Counter_Seq_Zip_B',
    enemyClip: 'Countered_B',
    frames: 32,
    duration: 32 / FPS,
    pairDist: 1.88,
    finishType: 'pushback',
    slowMoStart: 0.70,
    slowMoEnd: 0.86,
    slowMoScale: 0.45,
    contacts: [
      { frame: 5,  hand: 'left',  damageFrac: 0.18, strength: 'light',    hitStop: 0.026, shake: 0.08, sparkColor: 0xffffff },
      { frame: 11, hand: 'right', damageFrac: 0.20, strength: 'light',    hitStop: 0.028, shake: 0.10, sparkColor: 0xffffff },
      { frame: 17, hand: 'left',  damageFrac: 0.20, strength: 'finisher', hitStop: 0.034, shake: 0.13, sparkColor: 0xffd166 },
      { frame: 23, hand: 'right', damageFrac: 0.42, strength: 'counter',  hitStop: 0.078, shake: 0.26, sparkColor: 0xfde047 },
    ],
  },
  {
    id: 'zip_exec_a',
    enemyType: 'trickster',
    isExecution: true,
    goopyClip: 'Execution_Zip_A',
    enemyClip: 'Executed_A',
    frames: 48,
    duration: 48 / FPS,
    pairDist: 1.88,
    finishType: 'space_launch',
    slowMoStart: 1.00,
    slowMoEnd: 1.26,
    slowMoScale: 0.36,
    contacts: [
      { frame: 5,  hand: 'right', damageFrac: 0.14, strength: 'light',    hitStop: 0.024, shake: 0.08, sparkColor: 0xffffff },
      { frame: 11, hand: 'left',  damageFrac: 0.13, strength: 'light',    hitStop: 0.024, shake: 0.09, sparkColor: 0xffffff },
      { frame: 16, hand: 'right', damageFrac: 0.14, strength: 'finisher', hitStop: 0.030, shake: 0.12, sparkColor: 0xffd166 },
      { frame: 21, hand: 'left',  damageFrac: 0.14, strength: 'finisher', hitStop: 0.034, shake: 0.14, sparkColor: 0xffd166 },
      { frame: 33, hand: 'right', damageFrac: 0.45, strength: 'counter',  hitStop: 0.094, shake: 0.32, sparkColor: 0xfde047 },
    ],
  },
  {
    id: 'zip_exec_b',
    enemyType: 'trickster',
    isExecution: true,
    goopyClip: 'Execution_Zip_B',
    enemyClip: 'Executed_B',
    frames: 48,
    duration: 48 / FPS,
    pairDist: 1.88,
    finishType: 'flatten',
    slowMoStart: 1.00,
    slowMoEnd: 1.26,
    slowMoScale: 0.36,
    contacts: [
      { frame: 5,  hand: 'left',  damageFrac: 0.18, strength: 'light',    hitStop: 0.026, shake: 0.09, sparkColor: 0xffffff },
      { frame: 11, hand: 'right', damageFrac: 0.18, strength: 'finisher', hitStop: 0.034, shake: 0.13, sparkColor: 0xffd166 },
      { frame: 17, hand: 'left',  damageFrac: 0.19, strength: 'finisher', hitStop: 0.038, shake: 0.15, sparkColor: 0xffd166 },
      { frame: 33, hand: 'right', damageFrac: 0.45, strength: 'counter',  hitStop: 0.094, shake: 0.34, sparkColor: 0xfb923c },
    ],
  },
];

export interface ActiveCinematicCounter {
  spec: CinematicSeqSpec;
  enemyId: number;
  elapsed: number;
  totalDamage: number;
  firedContacts: Set<number>;
  // Alignment lerp (0.08s quick slide)
  startPlayerX: number;
  startPlayerZ: number;
  startEnemyX: number;
  startEnemyZ: number;
  targetPlayerX: number;
  targetPlayerZ: number;
  targetEnemyX: number;
  targetEnemyZ: number;
  playerRot: number;
  enemyRot: number;
  // Camera orbit direction (+1 or -1)
  orbitSign: number;
  buffered: BufferedPostInput;
}

export class CinematicCounterManager {
  public active: ActiveCinematicCounter | null = null;
  private lastPickedByKey = new Map<string, string>();

  public isActive(): boolean {
    return this.active !== null;
  }

  public clear(): void {
    this.active = null;
  }

  public pickSpec(enemyType: EnemyTypeId, isExecution: boolean, forceVariant?: 'A' | 'B'): CinematicSeqSpec {
    const candidates = SEQUENCES.filter(
      (s) => s.enemyType === enemyType && s.isExecution === isExecution,
    );
    const pool = candidates.length > 0 ? candidates : SEQUENCES.filter((s) => s.isExecution === isExecution);
    if (forceVariant === 'A') return pool[0];
    if (forceVariant === 'B' && pool.length > 1) return pool[1];

    // Random pick avoiding immediate repeat when 2+ variants exist
    const key = enemyType + ':' + (isExecution ? 'exec' : 'cnt');
    const lastId = this.lastPickedByKey.get(key);
    const fresh = pool.length > 1 ? pool.filter((s) => s.id !== lastId) : pool;
    const chosen = fresh[Math.floor(Math.random() * fresh.length)] ?? pool[0];
    this.lastPickedByKey.set(key, chosen.id);
    return chosen;
  }

  public start(
    enemyId: number,
    enemyType: EnemyTypeId,
    isExecution: boolean,
    playerX: number,
    playerZ: number,
    enemyX: number,
    enemyZ: number,
    totalDamage: number,
    forceVariant?: 'A' | 'B',
  ): ActiveCinematicCounter {
    const spec = this.pickSpec(enemyType, isExecution, forceVariant);
    const dx = enemyX - playerX;
    const dz = enemyZ - playerZ;
    const dist = Math.hypot(dx, dz) || 1;
    const dirX = dx / dist;
    const dirZ = dz / dist;

    // Anchor around the midpoint, slightly biased toward the enemy so Goopy steps cleanly into range
    const midX = playerX * 0.42 + enemyX * 0.58;
    const midZ = playerZ * 0.42 + enemyZ * 0.58;
    const half = spec.pairDist * 0.5;

    const targetPlayerX = midX - dirX * half;
    const targetPlayerZ = midZ - dirZ * half;
    const targetEnemyX = midX + dirX * half;
    const targetEnemyZ = midZ + dirZ * half;

    const playerRot = Math.atan2(dirX, dirZ);
    const enemyRot = Math.atan2(-dirX, -dirZ);

    // Choose flattering camera orbit side (prefer side closer to center for open view)
    const orbitSign = midX >= 0 ? -1 : 1;

    this.active = {
      spec,
      enemyId,
      elapsed: 0,
      totalDamage,
      firedContacts: new Set<number>(),
      startPlayerX: playerX,
      startPlayerZ: playerZ,
      startEnemyX: enemyX,
      startEnemyZ: enemyZ,
      targetPlayerX,
      targetPlayerZ,
      targetEnemyX,
      targetEnemyZ,
      playerRot,
      enemyRot,
      orbitSign,
      buffered: { attack: false, parry: false, dodge: false },
    };
    return this.active;
  }

  public recordBufferedInput(attack: boolean, parry: boolean, dodge: boolean): void {
    if (!this.active) return;
    // Allow buffering one next action in the second half of the sequence
    if (this.active.elapsed < this.active.spec.duration * 0.45) return;
    if (dodge) {
      this.active.buffered = { attack: false, parry: false, dodge: true };
    } else if (parry) {
      this.active.buffered = { attack: false, parry: true, dodge: false };
    } else if (attack) {
      this.active.buffered = { attack: true, parry: false, dodge: false };
    }
  }

  /** Returns the active slow-mo scale (1.0 outside final-blow window). */
  public getTimeScale(): number {
    if (!this.active) return 1.0;
    const { elapsed, spec } = this.active;
    if (elapsed >= spec.slowMoStart && elapsed <= spec.slowMoEnd) {
      return spec.slowMoScale;
    }
    return 1.0;
  }

  public step(
    dt: number,
    onPose: (px: number, pz: number, pRot: number, ex: number, ez: number, eRot: number) => void,
    onContact: (contact: CinematicContact, damageAmount: number, isFinal: boolean, contactIndex: number) => void,
    onFinish: (spec: CinematicSeqSpec, buffered: BufferedPostInput) => void,
  ): void {
    const act = this.active;
    if (!act) return;

    act.elapsed += dt;

    // Quick 0.08s alignment slide into exact paired spacing
    const alignT = Math.min(1, act.elapsed / CONFIG.cinematicCounter.alignDuration);
    const ease = 1 - Math.pow(1 - alignT, 3);
    const px = THREE.MathUtils.lerp(act.startPlayerX, act.targetPlayerX, ease);
    const pz = THREE.MathUtils.lerp(act.startPlayerZ, act.targetPlayerZ, ease);
    const ex = THREE.MathUtils.lerp(act.startEnemyX, act.targetEnemyX, ease);
    const ez = THREE.MathUtils.lerp(act.startEnemyZ, act.targetEnemyZ, ease);
    onPose(px, pz, act.playerRot, ex, ez, act.enemyRot);

    // Fire any contact frames crossed at 30 FPS
    const currentFrame = act.elapsed * FPS + 1;
    const contacts = act.spec.contacts;
    for (let i = 0; i < contacts.length; i++) {
      const c = contacts[i];
      if (!act.firedContacts.has(i) && currentFrame >= c.frame) {
        act.firedContacts.add(i);
        const dmg = Math.max(1, Math.round(act.totalDamage * c.damageFrac));
        onContact(c, dmg, i === contacts.length - 1, i);
      }
    }

    if (act.elapsed >= act.spec.duration) {
      const doneSpec = act.spec;
      const buffered = { ...act.buffered };
      this.active = null;
      onFinish(doneSpec, buffered);
    }
  }

  public getCameraPose(): CinematicCameraPose | null {
    const act = this.active;
    if (!act) return null;

    const cc = CONFIG.cinematicCounter;
    const t = act.elapsed;
    const dur = act.spec.duration;

    // Smooth ease-in and ease-out blend weight (0 -> 1 -> 0)
    const inW = THREE.MathUtils.smoothstep(t, 0, cc.cameraEaseIn);
    const outW = 1 - THREE.MathUtils.smoothstep(t, dur - cc.cameraEaseOut, dur);
    const blend = Math.max(0, Math.min(1, inW * outW));

    const midX = (act.targetPlayerX + act.targetEnemyX) * 0.5;
    const midZ = (act.targetPlayerZ + act.targetEnemyZ) * 0.5;

    // Orbit ~28 deg to a flattering side angle + gentle push-in on final blow
    const progress = Math.min(1, t / dur);
    const orbitRad = THREE.MathUtils.degToRad(cc.cameraOrbitDeg) * act.orbitSign * (0.65 + 0.35 * progress);
    const finalPush = t >= act.spec.slowMoStart ? cc.finalBlowPushIn : 0;
    const dist = cc.cameraDistance - finalPush;
    const height = cc.cameraHeight - finalPush * 0.35;

    const camX = midX + Math.sin(orbitRad) * dist;
    const camZ = midZ + Math.cos(orbitRad) * dist;

    return {
      blend,
      camX,
      camY: height,
      camZ,
      lookX: midX,
      lookY: cc.cameraLookAtY,
      lookZ: midZ,
    };
  }
}
