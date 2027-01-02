import * as THREE from 'three';
import { GltfCharacterVisual } from '../../visuals/GltfCharacterRig';
import { EnemyBrawlerRig, PlayerGoopyRig } from '../../visuals/CharacterRig';
import { lerpAngle } from '../../combat/physics';
import type { EntityVisualState } from '../../combat/types';
import type { AllyArchetypeDef, AllyTypeId } from './types';

export const ALLY_ROSTER: readonly AllyArchetypeDef[] = [
  {
    id: 'star_goop',
    displayName: 'STAR-GOOP',
    title: 'Cosmic Twin · Fast Combo',
    modelPath: 'models/goopy.glb',
    modelScale: 1.36,
    radius: 0.62,
    maxHp: 150,
    damage: 20,
    moveSpeed: 6.4,
    attackRange: 2.05,
    attackCooldown: 0.62,
    tintColor: 0x38bdf8,
    accentHex: '#38bdf8',
    iconEmoji: 'star',
  },
  {
    id: 'reformed_brute',
    displayName: 'REFORMED BRUTE',
    title: 'Heavy Brawler · High Knockback',
    modelPath: 'models/enemy.glb',
    modelScale: 1.34,
    radius: 0.72,
    maxHp: 210,
    damage: 30,
    moveSpeed: 5.4,
    attackRange: 2.25,
    attackCooldown: 0.92,
    tintColor: 0x60a5fa,
    accentHex: '#60a5fa',
    iconEmoji: 'shield',
  },
  {
    id: 'spark_zip',
    displayName: 'SPARK-ZIP',
    title: 'Hyper Flurry · Blitz Speed',
    modelPath: 'models/enemy_trickster.glb',
    modelScale: 1.18,
    radius: 0.56,
    maxHp: 130,
    damage: 16,
    moveSpeed: 7.4,
    attackRange: 1.95,
    attackCooldown: 0.44,
    tintColor: 0x34d399,
    accentHex: '#34d399',
    iconEmoji: 'bolt',
  },
  {
    id: 'aegis_titan',
    displayName: 'AEGIS TITAN',
    title: 'Juggernaut · Tank & Crusher',
    modelPath: 'models/enemy_heavy.glb',
    modelScale: 1.44,
    radius: 0.88,
    maxHp: 320,
    damage: 42,
    moveSpeed: 4.5,
    attackRange: 2.55,
    attackCooldown: 1.18,
    tintColor: 0xfde047,
    accentHex: '#fde047',
    iconEmoji: 'crown',
  },
];

export function getAllyDef(id: AllyTypeId): AllyArchetypeDef {
  return ALLY_ROSTER.find((a) => a.id === id) ?? ALLY_ROSTER[0];
}

export interface AllyTargetEnemy {
  id: number;
  x: number;
  z: number;
  radius: number;
  dead: boolean;
}

export interface AllyStrikeEvent {
  allyId: number;
  enemyId: number;
  damage: number;
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  accentColor: number;
}

export class AllyFighter {
  public readonly id: number;
  public readonly def: AllyArchetypeDef;
  public readonly rig: GltfCharacterVisual;

  public x: number;
  public z: number;
  public vx = 0;
  public vz = 0;
  public rotation = 0;
  public hp: number;
  public readonly maxHp: number;

  private attackCd = 0.4;
  private swingTimer = 0;
  private swingDuration = 0.34;
  private swingHitDealt = false;
  private targetEnemyId: number | null = null;
  private tintApplied = false;
  private bobTime = 0;

  // Friendly visual indicators attached to rig.root
  private auraRing: THREE.Mesh;
  private diamondMarker: THREE.Mesh;
  private hpBarBg: THREE.Mesh;
  private hpBarFill: THREE.Mesh;

  constructor(id: number, scene: THREE.Scene, def: AllyArchetypeDef, x: number, z: number) {
    this.id = id;
    this.def = def;
    this.x = x;
    this.z = z;
    this.hp = def.maxHp;
    this.maxHp = def.maxHp;

    const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || './';
    const isPlayerModel = def.id === 'star_goop';
    this.rig = new GltfCharacterVisual(scene, {
      url: base + def.modelPath,
      role: isPlayerModel ? 'player' : 'enemy',
      modelScale: def.modelScale,
      fallback: isPlayerModel ? new PlayerGoopyRig(scene) : new EnemyBrawlerRig(scene),
    });

    // Glowing friendly ring on the floor
    this.auraRing = new THREE.Mesh(
      new THREE.RingGeometry(0.76, 0.96, 28),
      new THREE.MeshBasicMaterial({
        color: def.tintColor,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
      }),
    );
    this.auraRing.rotation.x = -Math.PI / 2;
    this.auraRing.position.y = 0.04;
    this.rig.root.add(this.auraRing);

    // Floating friendly diamond marker above head
    this.diamondMarker = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.22, 0),
      new THREE.MeshBasicMaterial({ color: def.tintColor }),
    );
    this.diamondMarker.position.y = def.modelScale * 1.9 + 0.55;
    this.rig.root.add(this.diamondMarker);

    // Crisp mini overhead ally HP bar
    const barY = def.modelScale * 1.9 + 0.22;
    this.hpBarBg = new THREE.Mesh(
      new THREE.PlaneGeometry(1.18, 0.14),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide }),
    );
    this.hpBarBg.position.y = barY;
    this.rig.root.add(this.hpBarBg);

    this.hpBarFill = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 0.09),
      new THREE.MeshBasicMaterial({ color: 0x4ade80, side: THREE.DoubleSide }),
    );
    this.hpBarFill.position.set(0, barY, 0.01);
    this.rig.root.add(this.hpBarFill);
  }

  public isDead(): boolean {
    return this.hp <= 0;
  }

  public takeDamage(dmg: number): boolean {
    if (this.hp <= 0) return false;
    this.hp = Math.max(0, this.hp - dmg);
    this.rig.triggerHitFlash();
    return this.hp <= 0;
  }

  public update(
    dt: number,
    playerPos: { x: number; z: number },
    enemies: readonly AllyTargetEnemy[],
    resolveCollision: (pos: { x: number; z: number }, radius: number) => void,
    cameraPos: THREE.Vector3,
    onStrike: (ev: AllyStrikeEvent) => void,
  ): void {
    this.bobTime += dt;
    this.applyFriendlyTintOnce();

    if (this.attackCd > 0) this.attackCd = Math.max(0, this.attackCd - dt);

    // Find nearest living combat enemy
    let target: AllyTargetEnemy | null = null;
    let bestD = Infinity;
    for (const e of enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - this.x, e.z - this.z);
      if (d < bestD) {
        bestD = d;
        target = e;
      }
    }

    let state: EntityVisualState['state'] = 'idle';
    let stateProgress = 0;

    if (this.swingTimer > 0) {
      this.swingTimer = Math.max(0, this.swingTimer - dt);
      const elapsed = this.swingDuration - this.swingTimer;
      stateProgress = Math.min(1, elapsed / this.swingDuration);
      state = stateProgress < 0.35 ? 'attack_windup' : stateProgress < 0.72 ? 'attack_active' : 'attack_recovery';

      if (!this.swingHitDealt && stateProgress >= 0.42) {
        this.swingHitDealt = true;
        const hitTarget = enemies.find((e) => !e.dead && e.id === this.targetEnemyId) ?? target;
        if (hitTarget) {
          const dx = hitTarget.x - this.x;
          const dz = hitTarget.z - this.z;
          const dist = Math.hypot(dx, dz) || 1;
          if (dist <= this.def.attackRange + hitTarget.radius + 0.6) {
            onStrike({
              allyId: this.id,
              enemyId: hitTarget.id,
              damage: this.def.damage,
              x: (this.x + hitTarget.x) * 0.5,
              z: (this.z + hitTarget.z) * 0.5,
              dirX: dx / dist,
              dirZ: dz / dist,
              accentColor: this.def.tintColor,
            });
          }
        }
      }
      this.vx *= 0.85;
      this.vz *= 0.85;
    } else if (target) {
      const dx = target.x - this.x;
      const dz = target.z - this.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const desiredRot = Math.atan2(dx, dz);
      this.rotation = lerpAngle(this.rotation, desiredRot, Math.min(1, dt * 12));

      if (dist <= this.def.attackRange + target.radius * 0.5 && this.attackCd <= 0) {
        this.swingTimer = this.swingDuration;
        this.swingHitDealt = false;
        this.targetEnemyId = target.id;
        this.attackCd = this.def.attackCooldown;
        state = 'attack_windup';
      } else if (dist > this.def.attackRange * 0.82) {
        this.vx = (dx / dist) * this.def.moveSpeed;
        this.vz = (dz / dist) * this.def.moveSpeed;
        state = 'move';
      } else {
        this.vx *= 0.8;
        this.vz *= 0.8;
      }
    } else {
      // Follow Goopy at a friendly flank offset
      const angle = (this.id % 2 === 0 ? 1 : -1) * 1.1;
      const goalX = playerPos.x + Math.cos(angle) * 2.4;
      const goalZ = playerPos.z + Math.sin(angle) * 2.4;
      const dx = goalX - this.x;
      const dz = goalZ - this.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.7) {
        const spd = Math.min(this.def.moveSpeed, dist * 2.6);
        this.vx = (dx / dist) * spd;
        this.vz = (dz / dist) * spd;
        this.rotation = lerpAngle(this.rotation, Math.atan2(dx, dz), Math.min(1, dt * 9));
        state = 'move';
      } else {
        this.vx *= 0.8;
        this.vz *= 0.8;
      }
    }

    this.x += this.vx * dt;
    this.z += this.vz * dt;
    resolveCollision(this, this.def.radius);

    // Animate friendly overhead markers
    const baseY = this.def.modelScale * 1.9 + 0.58;
    this.diamondMarker.position.y = baseY + Math.sin(this.bobTime * 4.5) * 0.1;
    this.diamondMarker.rotation.y += dt * 2.8;

    const hpFrac = Math.max(0.001, this.hp / this.maxHp);
    this.hpBarFill.scale.x = hpFrac;
    this.hpBarFill.position.x = -(1 - hpFrac) * 0.55;
    (this.hpBarFill.material as THREE.MeshBasicMaterial).color.setHex(
      hpFrac > 0.5 ? 0x4ade80 : hpFrac > 0.25 ? 0xfbbf24 : 0xf87171,
    );
    this.hpBarBg.lookAt(cameraPos);
    this.hpBarFill.lookAt(cameraPos);

    this.rig.update(
      {
        x: this.x,
        z: this.z,
        rotation: this.rotation,
        vx: this.vx,
        vz: this.vz,
        state,
        stateProgress,
        attackName: state.startsWith('attack') ? 'JAB' : '',
        attackHand: 'right',
        isUnblockable: false,
        isCounterVulnerable: false,
        isParryLockedOut: false,
        isInvulnerable: false,
        isLockedOn: false,
        isHyperArmored: false,
        spawnScale: 1,
      },
      dt,
    );
  }

  private applyFriendlyTintOnce(): void {
    if (this.tintApplied) return;
    let foundMesh = false;
    const tint = new THREE.Color(this.def.tintColor);
    this.rig.root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj === this.auraRing || obj === this.diamondMarker || obj === this.hpBarBg || obj === this.hpBarFill) return;
      const mat = obj.material;
      if (mat instanceof THREE.MeshStandardMaterial) {
        foundMesh = true;
        // Clone so we never mutate shared materials, then blend toward friendly tint
        const cloned = mat.clone();
        cloned.color.lerp(tint, 0.36);
        cloned.emissive.copy(tint);
        cloned.emissiveIntensity = 0.22;
        obj.material = cloned;
      }
    });
    if (foundMesh) {
      this.tintApplied = true;
    }
  }

  public dispose(): void {
    this.rig.dispose();
  }
}
