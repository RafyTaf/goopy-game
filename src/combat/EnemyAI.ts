import {
  CONFIG,
  type EnemyArchetypeConfig,
  type EnemyAttackStep,
  type EnemyPattern,
  type EnemyTypeId,
} from '../config';
import type { CombatState, EntityVisualState, Vec2 } from './types';
import { clampToArena, isRingOutEdgeAwarenessEnabled, lerpAngle, resolveArenaCollision } from './physics';

export type EnemyHitOutcome =
  | 'killed'
  | 'guard_break'
  | 'hit'
  | 'poise_through'
  | 'blocked'
  | 'block_counter';

export interface EnemyEvents {
  onWindupStart?: (step: EnemyAttackStep, isFirstSwing: boolean, pos: Vec2) => void;
  onSwingActive?: (step: EnemyAttackStep, pos: Vec2, rot: number) => void;
  onDeath?: (pos: Vec2) => void;
  onWallBounce?: (pos: Vec2, normal: Vec2, speed: number, y: number) => void;
  onFloorSlam?: (pos: Vec2, speed: number) => void;
}

export class EnemyAI {
  public readonly archetypeId: EnemyTypeId;
  public readonly spec: EnemyArchetypeConfig;

  public x = 0;
  public z = -4.2;
  public vx = 0;
  public vz = 0;
  public rotation = 0;

  public hp: number;
  public guard = 0; // 0 -> spec.maxGuard (guard breaks at maxGuard!)
  public state: CombatState = 'idle';

  private stateTimer = 0;
  private stateDuration = 0.001;

  public activePattern: EnemyPattern | null = null;
  private stepIndex = 0;
  public currentStep: EnemyAttackStep | null = null;
  public hitDealtThisSwing = false;
  /** Locked ground-pound slam center or dive landing spot for unblockable telegraphs & hit checks. */
  public attackTargetX = 0;
  public attackTargetZ = 0;
  public shockwaveLaunched = false;

  // Anti-spam tracking
  private consecutiveHitsTaken = 0;
  private blockedHitsCount = 0;

  private strafeDir = 1;
  private strafeSwitchTimer = 1.4;
  private attackCooldown = 0.8;
  private guardRegenDelayTimer = 0;

  public isCounterVulnerable = false;
  private respawnTimer = 0;
  private spawnAnimTimer = 0;
  public kbVx = 0;
  public kbVz = 0;
  public y = 0;
  public vy = 0;
  public tumbleX = 0;
  public tumbleZ = 0;
  private tumbleVx = 0;
  private tumbleVz = 0;
  public isAirborne = false;
  public wallBounceCount = 0;
  public knockdownTimer = 0;
  private pendingKnockdown = false;
  private pendingKnockdownMin = 0.62;
  private pendingKnockdownMax = 0.98;
  public corpseAge = 0;
  public corpseFade = 1;
  public bloodPoolSpawned = false;
  public decapitated = false;

  constructor(archetypeId: EnemyTypeId = 'brute') {
    this.archetypeId = archetypeId;
    this.spec = CONFIG.enemies[archetypeId];
    this.hp = this.spec.maxHp;
  }

  public spawnAt(x: number, z: number, faceTarget: Vec2): void {
    this.x = x;
    this.z = z;
    resolveArenaCollision(this, this.spec.radius);
    this.vx = 0;
    this.vz = 0;
    this.kbVx = 0;
    this.kbVz = 0;
    this.y = 0;
    this.vy = 0;
    this.tumbleX = 0;
    this.tumbleZ = 0;
    this.tumbleVx = 0;
    this.tumbleVz = 0;
    this.isAirborne = false;
    this.wallBounceCount = 0;
    this.knockdownTimer = 0;
    this.pendingKnockdown = false;
    this.corpseAge = 0;
    this.corpseFade = 1;
    this.bloodPoolSpawned = false;
    this.decapitated = false;
    this.rotation = Math.atan2(faceTarget.x - this.x, faceTarget.z - this.z);
    this.hp = this.spec.maxHp;
    this.guard = 0;
    this.state = 'idle';
    this.stateTimer = 0;
    this.stateDuration = 0.001;
    this.activePattern = null;
    this.currentStep = null;
    this.stepIndex = 0;
    this.hitDealtThisSwing = false;
    this.consecutiveHitsTaken = 0;
    this.blockedHitsCount = 0;
    this.isCounterVulnerable = false;
    this.attackCooldown = 0.75 + Math.random() * 0.3;
    this.spawnAnimTimer = 0.45;
    this.guardRegenDelayTimer = 0;
  }

  public spawn(aroundPlayer: Vec2, angleOverride?: number): void {
    const angle =
      angleOverride !== undefined
        ? angleOverride
        : Math.atan2(-aroundPlayer.x, -aroundPlayer.z) + (Math.random() - 0.5) * 1.0;
    const dist =
      CONFIG.waves.spawnMinDist +
      Math.random() * (CONFIG.waves.spawnMaxDist - CONFIG.waves.spawnMinDist);
    this.x = aroundPlayer.x + Math.sin(angle) * dist;
    this.z = aroundPlayer.z + Math.cos(angle) * dist;
    clampToArena(this, CONFIG.arena.spawnEdgeMargin);
    resolveArenaCollision(this, this.spec.radius);

    this.vx = 0;
    this.vz = 0;
    this.kbVx = 0;
    this.kbVz = 0;
    this.rotation = Math.atan2(aroundPlayer.x - this.x, aroundPlayer.z - this.z);

    this.hp = this.spec.maxHp;
    this.guard = 0;
    this.state = 'idle';
    this.stateTimer = 0;
    this.stateDuration = 0.001;
    this.activePattern = null;
    this.currentStep = null;
    this.stepIndex = 0;
    this.hitDealtThisSwing = false;
    this.consecutiveHitsTaken = 0;
    this.blockedHitsCount = 0;
    this.isCounterVulnerable = false;
    this.attackCooldown = 0.65 + Math.random() * 0.25;
    this.strafeDir = Math.random() < 0.5 ? -1 : 1;
    this.strafeSwitchTimer = 1.1 + Math.random() * 1.2;
    this.spawnAnimTimer = 0.35;
  }

  public finishSpawnAnim(): void {
    this.spawnAnimTimer = 0;
  }

  public isDead(): boolean {
    return this.state === 'dead';
  }

  public forceRingOutKill(events: EnemyEvents): void {
    if (this.state === 'dead') return;
    this.hp = 0;
    this.isCounterVulnerable = false;
    this.activePattern = null;
    this.currentStep = null;
    this.vx = 0;
    this.vz = 0;
    this.kbVx = 0;
    this.kbVz = 0;
    this.enterState('dead', this.spec.respawnDelay);
    this.respawnTimer = this.spec.respawnDelay;
    events.onDeath?.({ x: this.x, z: this.z });
  }

  /** Launch enemy with 3D rigid-body knockback velocity (supports wall bounce & tumble!). */
  public launchPhysics(vx: number, vy: number, vz: number, spin = 7.5): void {
    this.kbVx = vx;
    this.kbVz = vz;
    this.vy = Math.max(this.vy, vy);
    if (vy > 0.5) {
      this.isAirborne = true;
      const spd = Math.hypot(vx, vz) || 1;
      this.tumbleVx = (vz / spd) * spin * (0.7 + Math.random() * 0.5);
      this.tumbleVz = -(vx / spd) * spin * (0.7 + Math.random() * 0.5);
    }
  }

  /**
   * Mark enemy to stay flat on the floor for 0.6-1.0s after landing from a counter/finisher knockback,
   * then smoothly get back up. Non-threatening while airborne, down, or getting up.
   */
  public setKnockdownOnLand(minSec = 0.62, maxSec = 0.98): void {
    if (this.state === 'dead') return;
    this.pendingKnockdownMin = minSec;
    this.pendingKnockdownMax = maxSec;
    this.isCounterVulnerable = false;
    this.activePattern = null;
    this.currentStep = null;
    if (this.isAirborne || this.y > 0.05) {
      this.pendingKnockdown = true;
      this.enterState('stagger', 3.0);
    } else {
      const dur = minSec + Math.random() * Math.max(0.05, maxSec - minSec);
      this.pendingKnockdown = false;
      this.knockdownTimer = dur;
      this.enterState('stagger', dur + 0.36);
    }
  }

  public isKnockedDown(): boolean {
    return this.state !== 'dead' && (this.knockdownTimer > 0 || (this.pendingKnockdown && this.isAirborne));
  }

  public readyToRespawn(): boolean {
    return this.state === 'dead' && this.respawnTimer <= 0;
  }

  public isAttacking(): boolean {
    return (
      this.state === 'attack_windup' ||
      this.state === 'attack_active' ||
      this.state === 'attack_recovery' ||
      this.state === 'hop_back'
    );
  }

  /** Cancel any in-flight attack cleanly (e.g., when another enemy is caught in a cinematic counter). */
  public cancelAttack(cooldown = 0.65): void {
    if (!this.isAttacking()) return;
    this.activePattern = null;
    this.currentStep = null;
    this.hitDealtThisSwing = false;
    this.shockwaveLaunched = false;
    this.vx = 0;
    this.vz = 0;
    this.attackCooldown = Math.max(this.attackCooldown, cooldown);
    this.state = 'idle';
    this.stateTimer = 0;
    this.stateDuration = 0.001;
  }

  /** True only during visible contact frames of attack_active (after hitDelay). Never windup or recovery. */
  public isInContactFrames(): boolean {
    if (this.state !== 'attack_active' || !this.currentStep) return false;
    if (this.currentStep.isFeint || this.currentStep.damage <= 0) return false;
    const delay = this.currentStep.hitDelay ?? 0.04;
    return this.stateTimer >= delay;
  }

  /** Current expanding radius of a ground-pound shockwave ring during its active contact frames. */
  public getShockwaveCurrentRadius(): number {
    const step = this.currentStep;
    if (!step || step.hitShape !== 'shockwave' || !this.isInContactFrames()) return 0;
    const delay = step.hitDelay ?? 0.05;
    const span = Math.max(0.01, step.active - delay);
    const t = Math.max(0, Math.min(1, (this.stateTimer - delay) / span));
    const startR = step.shockwaveStartRadius ?? 0.55;
    const maxR = step.shockwaveMaxRadius ?? step.range;
    return startR + (maxR - startR) * t;
  }

  /** Current active state timer for telemetry/verification. */
  public getStateTimer(): number {
    return this.stateTimer;
  }

  /** Force a named attack pattern (used by verification tests). */
  public forcePatternByName(name: string, events: EnemyEvents): boolean {
    const pat = this.spec.patterns.find((p) => p.name === name);
    if (!pat) return false;
    this.beginPattern(pat, events);
    return true;
  }

  public hasHyperArmor(): boolean {
    return (
      this.spec.windupHyperArmor &&
      (this.state === 'attack_windup' || this.state === 'attack_active')
    );
  }

  /**
   * Resolves a player punch hitting the enemy with GoT-style poise, blocking, and guard break!
   */
  public takeHit(
    damage: number,
    guardDamage: number,
    knockbackDir: Vec2,
    knockbackStrength: number,
    strength: 'light' | 'finisher' | 'heavy' | 'counter',
    events: EnemyEvents,
  ): EnemyHitOutcome {
    if (this.state === 'dead') return 'hit';

    const kbScale = this.spec.knockbackScale;
    this.guardRegenDelayTimer = this.spec.guardRegenDelay;
    const isHeavyOrCounter = strength === 'heavy' || strength === 'counter';

    // 1. Enemy is actively BLOCKING!
    if (this.state === 'block' && strength !== 'counter') {
      const gDmg = isHeavyOrCounter
        ? this.spec.blockedHeavyGuardDamage
        : this.spec.blockedLightGuardDamage;
      this.guard = Math.min(this.spec.maxGuard, this.guard + gDmg);
      this.kbVx = knockbackDir.x * 2.4 * kbScale;
      this.kbVz = knockbackDir.z * 2.4 * kbScale;

      if (this.guard >= this.spec.maxGuard) {
        this.guard = 0;
        this.blockedHitsCount = 0;
        this.consecutiveHitsTaken = 0;
        this.isCounterVulnerable = true;
        this.enterState('stagger', this.spec.guardBreakStaggerDuration);
        return 'guard_break';
      }

      if (!isHeavyOrCounter) {
        this.blockedHitsCount++;
        if (this.blockedHitsCount >= this.spec.blockedHitsBeforeCounter) {
          this.blockedHitsCount = 0;
          this.consecutiveHitsTaken = 0;
          this.startCounterPattern(events);
          return 'block_counter';
        }
      }
      return 'blocked';
    }

    // 2. High-Poise / Hyper-Armor check!
    // - During windup/active on armored enemies, light hits never interrupt.
    // - On Titan Goop (poiseAlwaysOnLight), light hits NEVER interrupt even in neutral/recovery!
    const poiseBlocksLight =
      this.hasHyperArmor() ||
      (this.spec.poiseAlwaysOnLight && !isHeavyOrCounter && this.state !== 'stagger');

    if (poiseBlocksLight) {
      const isUnblockable = this.currentStep?.unblockable ?? false;
      const canBreakPoise = strength === 'counter' || (strength === 'heavy' && !isUnblockable);

      if (!canBreakPoise) {
        const dmgMult = this.hasHyperArmor() ? this.spec.hyperArmorDamageScale : 0.85;
        this.hp = Math.max(0, this.hp - Math.round(damage * dmgMult));
        this.guard = Math.min(this.spec.maxGuard, this.guard + guardDamage * 0.72);
        this.kbVx = knockbackDir.x * knockbackStrength * 0.25 * kbScale;
        this.kbVz = knockbackDir.z * knockbackStrength * 0.25 * kbScale;

        if (this.hp <= 0) {
          this.kill(knockbackDir, knockbackStrength, events);
          return 'killed';
        }
        if (this.guard >= this.spec.maxGuard) {
          this.triggerGuardBreak(knockbackDir);
          return 'guard_break';
        }
        return 'poise_through';
      }
    }

    // 3. Clean unblocked hit!
    this.hp = Math.max(0, this.hp - damage);
    this.guard = Math.min(this.spec.maxGuard, this.guard + guardDamage);
    const launchSpeed = knockbackStrength * kbScale;
    this.kbVx = knockbackDir.x * launchSpeed;
    this.kbVz = knockbackDir.z * launchSpeed;
    if (strength === 'heavy' || strength === 'counter' || (strength === 'finisher' && launchSpeed >= 8.5)) {
      const upVel = strength === 'heavy' ? 4.4 : strength === 'counter' ? 4.0 : 2.9;
      this.launchPhysics(this.kbVx, upVel * Math.min(1.25, Math.max(0.65, kbScale)), this.kbVz, strength === 'heavy' ? 9.0 : 6.2);
    }
    this.isCounterVulnerable = false;

    if (this.hp <= 0) {
      this.kill(knockbackDir, knockbackStrength, events);
      return 'killed';
    }

    if (this.guard >= this.spec.maxGuard) {
      this.triggerGuardBreak(knockbackDir);
      return 'guard_break';
    }

    // Interrupt neutral/recovery/broken-poise state
    this.activePattern = null;
    this.currentStep = null;

    if (strength === 'light' || strength === 'finisher') {
      this.consecutiveHitsTaken++;
      if (this.consecutiveHitsTaken >= this.spec.hitsBeforeAutoBlock) {
        this.consecutiveHitsTaken = 0;
        this.blockedHitsCount = 0;
        this.enterState('block', this.spec.blockDuration);
        return 'hit';
      }
    } else {
      this.consecutiveHitsTaken = 0;
    }

    this.enterState('hitstun', this.spec.hitStunDuration);
    return 'hit';
  }

  private kill(knockbackDir: Vec2, knockbackStrength: number, events: EnemyEvents): void {
    const kbScale = this.spec.knockbackScale;
    this.hp = 0;
    this.isCounterVulnerable = false;
    this.activePattern = null;
    this.currentStep = null;
    const launchSpeed = Math.max(knockbackStrength, 8.2) * kbScale;
    this.launchPhysics(
      knockbackDir.x * launchSpeed,
      Math.min(5.8, Math.max(2.6, launchSpeed * 0.36)),
      knockbackDir.z * launchSpeed,
      8.5,
    );
    this.enterState('dead', this.spec.respawnDelay);
    this.respawnTimer = this.spec.respawnDelay;
    events.onDeath?.({ x: this.x, z: this.z });
  }

  private triggerGuardBreak(knockbackDir: Vec2): void {
    const kbScale = this.spec.knockbackScale;
    this.guard = 0;
    this.activePattern = null;
    this.currentStep = null;
    this.consecutiveHitsTaken = 0;
    this.blockedHitsCount = 0;
    this.isCounterVulnerable = true;
    this.kbVx = knockbackDir.x * 6.0 * kbScale;
    this.kbVz = knockbackDir.z * 6.0 * kbScale;
    this.enterState('stagger', this.spec.guardBreakStaggerDuration);
  }

  public onParried(isPerfect: boolean, pushDir: Vec2): void {
    const kbScale = this.spec.knockbackScale;
    this.activePattern = null;
    this.currentStep = null;
    this.hitDealtThisSwing = true;
    this.consecutiveHitsTaken = 0;
    this.blockedHitsCount = 0;
    this.guardRegenDelayTimer = this.spec.guardRegenDelay;

    if (isPerfect) {
      this.guard = Math.min(this.spec.maxGuard, this.guard + this.spec.perfectParryGuardDamage);
      if (this.guard >= this.spec.maxGuard) this.guard = 0;
      this.isCounterVulnerable = true;
      this.kbVx = pushDir.x * 5.2 * kbScale;
      this.kbVz = pushDir.z * 5.2 * kbScale;
      this.rotation += 0.65;
      this.enterState('stagger', this.spec.perfectParryStaggerDuration);
    } else {
      this.guard = Math.min(this.spec.maxGuard, this.guard + this.spec.parryGuardDamage);
      this.isCounterVulnerable = this.guard >= this.spec.maxGuard;
      if (this.isCounterVulnerable) this.guard = 0;
      this.kbVx = pushDir.x * 4.2 * kbScale;
      this.kbVz = pushDir.z * 4.2 * kbScale;
      this.rotation += 0.42;
      this.enterState(
        'stagger',
        this.isCounterVulnerable
          ? this.spec.guardBreakStaggerDuration
          : this.spec.parryStaggerDuration,
      );
    }
  }

  private enterState(next: CombatState, duration: number): void {
    this.state = next;
    this.stateTimer = 0;
    this.stateDuration = Math.max(0.001, duration);
  }

  public update(dt: number, playerPos: Vec2, playerAlive: boolean, events: EnemyEvents, hasAttackToken = true): void {
    if (this.spawnAnimTimer > 0) this.spawnAnimTimer = Math.max(0, this.spawnAnimTimer - dt);
    if (this.attackCooldown > 0) this.attackCooldown = Math.max(0, this.attackCooldown - dt);

    if (this.guardRegenDelayTimer > 0) {
      this.guardRegenDelayTimer -= dt;
    } else if (this.state !== 'stagger' && this.state !== 'dead') {
      this.guard = Math.max(0, this.guard - this.spec.guardRegenPerSec * dt);
    }

    const dragRate = this.isAirborne ? 1.55 : 6.8;
    this.kbVx *= Math.exp(-dragRate * dt);
    this.kbVz *= Math.exp(-dragRate * dt);

    if (this.state === 'dead') {
      this.stateTimer += dt;
      this.corpseAge += dt;
      this.respawnTimer -= dt;
      this.stepBodyPhysics(dt, 0, 0, events);
      return;
    }

    const dx = playerPos.x - this.x;
    const dz = playerPos.z - this.z;
    const dist = Math.hypot(dx, dz) || 0.0001;
    const angleToPlayer = Math.atan2(dx, dz);

    this.stateTimer += dt;

    switch (this.state) {
      case 'idle':
      case 'move': {
        this.isCounterVulnerable = false;
        this.rotation = lerpAngle(this.rotation, angleToPlayer, this.spec.turnSpeed * dt);

        if (!playerAlive) {
          this.vx *= Math.exp(-8 * dt);
          this.vz *= Math.exp(-8 * dt);
          this.state = 'idle';
          break;
        }

        this.strafeSwitchTimer -= dt;
        if (this.strafeSwitchTimer <= 0) {
          this.strafeDir *= -1;
          this.strafeSwitchTimer = this.archetypeId === 'trickster'
            ? 0.65 + Math.random() * 0.8
            : 1.1 + Math.random() * 1.4;
        }

        const nx = dx / dist;
        const nz = dz / dist;
        const tx = -nz * this.strafeDir;
        const tz = nx * this.strafeDir;

        let desiredVx = 0;
        let desiredVz = 0;

        const targetRange = hasAttackToken ? this.spec.preferredRange : CONFIG.waves.waitingOrbitRange;
        if (dist > targetRange + 0.55) {
          const approachSpd = hasAttackToken ? this.spec.moveSpeed : this.spec.moveSpeed * 0.78;
          desiredVx = nx * approachSpd + tx * this.spec.strafeSpeed * 0.4;
          desiredVz = nz * approachSpd + tz * this.spec.strafeSpeed * 0.4;
        } else if (dist < targetRange - 0.65) {
          desiredVx = -nx * this.spec.strafeSpeed * 0.7 + tx * this.spec.strafeSpeed;
          desiredVz = -nz * this.spec.strafeSpeed * 0.7 + tz * this.spec.strafeSpeed;
        } else {
          desiredVx = tx * this.spec.strafeSpeed * (hasAttackToken ? 1.0 : 0.85);
          desiredVz = tz * this.spec.strafeSpeed * (hasAttackToken ? 1.0 : 0.85);
        }

        // Edge awareness: steer back toward platform center so AI doesn't walk off on its own
        const rFromCenter = Math.hypot(this.x, this.z);
        const safeR = CONFIG.arena.radius - CONFIG.arena.enemyEdgeAvoidMargin;
        if (isRingOutEdgeAwarenessEnabled() && rFromCenter > safeR) {
          const outX = this.x / rFromCenter;
          const outZ = this.z / rFromCenter;
          const outwardDot = desiredVx * outX + desiredVz * outZ;
          if (outwardDot > 0) {
            desiredVx -= outX * outwardDot;
            desiredVz -= outZ * outwardDot;
          }
          const pull = Math.min(1, (rFromCenter - safeR) / CONFIG.arena.enemyEdgeAvoidMargin);
          desiredVx -= outX * this.spec.moveSpeed * (0.65 + pull * 0.85);
          desiredVz -= outZ * this.spec.moveSpeed * (0.65 + pull * 0.85);
        }

        const blend = 1 - Math.exp(-this.spec.acceleration * dt);
        this.vx += (desiredVx - this.vx) * blend;
        this.vz += (desiredVz - this.vz) * blend;
        this.state = Math.hypot(this.vx, this.vz) > 0.25 ? 'move' : 'idle';

        if (
          hasAttackToken &&
          dist <= this.spec.attackTriggerRange &&
          this.attackCooldown <= 0 &&
          this.spawnAnimTimer <= 0
        ) {
          this.startRandomPattern(events, dist);
        }
        break;
      }

      case 'block': {
        this.rotation = lerpAngle(this.rotation, angleToPlayer, 14 * dt);
        this.vx *= Math.exp(-12 * dt);
        this.vz *= Math.exp(-12 * dt);
        if (this.stateTimer >= this.stateDuration) {
          this.blockedHitsCount = 0;
          if (hasAttackToken && dist <= this.spec.attackTriggerRange && playerAlive) {
            this.startRandomPattern(events, dist);
          } else {
            this.state = 'idle';
          }
        }
        break;
      }

      case 'attack_windup': {
        const step = this.currentStep!;
        const progress = this.stateTimer / step.windup;
        const lockCutoff = step.hitShape === 'dive' ? 0.62 : 0.72;
        if (progress < lockCutoff) {
          this.rotation = lerpAngle(this.rotation, angleToPlayer, 10 * dt);
          if (step.hitShape === 'shockwave') {
            const fwd = step.shockwaveOriginForward ?? 0.85;
            this.attackTargetX = this.x + Math.sin(this.rotation) * fwd;
            this.attackTargetZ = this.z + Math.cos(this.rotation) * fwd;
          } else if (step.hitShape === 'dive') {
            const diveDist = Math.min(dist, step.lungeSpeed * step.active * 0.95);
            this.attackTargetX = this.x + Math.sin(this.rotation) * diveDist;
            this.attackTargetZ = this.z + Math.cos(this.rotation) * diveDist;
          }
        }
        this.vx *= Math.exp(-12 * dt);
        this.vz *= Math.exp(-12 * dt);

        if (this.stateTimer >= step.windup) {
          this.hitDealtThisSwing = false;
          this.shockwaveLaunched = false;
          if (step.hitShape === 'shockwave') {
            const fwd = step.shockwaveOriginForward ?? 0.85;
            this.attackTargetX = this.x + Math.sin(this.rotation) * fwd;
            this.attackTargetZ = this.z + Math.cos(this.rotation) * fwd;
          }
          this.enterState('attack_active', step.active);
          if (!step.isFeint) {
            events.onSwingActive?.(step, { x: this.x, z: this.z }, this.rotation);
          }
        }
        break;
      }

      case 'attack_active': {
        const step = this.currentStep!;
        const fwdX = Math.sin(this.rotation);
        const fwdZ = Math.cos(this.rotation);
        let lungeVx = fwdX * step.lungeSpeed;
        let lungeVz = fwdZ * step.lungeSpeed;
        const rNow = Math.hypot(this.x, this.z);
        if (isRingOutEdgeAwarenessEnabled() && rNow > CONFIG.arena.radius - 2.1) {
          const ox = this.x / rNow;
          const oz = this.z / rNow;
          const outDot = lungeVx * ox + lungeVz * oz;
          if (outDot > 0) {
            lungeVx -= ox * outDot * 0.92;
            lungeVz -= oz * outDot * 0.92;
          }
        }
        this.vx = lungeVx;
        this.vz = lungeVz;

        if (this.stateTimer >= step.active) {
          this.enterState('attack_recovery', step.recovery);
        }
        break;
      }

      case 'attack_recovery': {
        this.vx *= Math.exp(-14 * dt);
        this.vz *= Math.exp(-14 * dt);

        if (this.stateTimer >= this.stateDuration) {
          if (this.activePattern && this.stepIndex + 1 < this.activePattern.steps.length && playerAlive) {
            this.stepIndex++;
            this.currentStep = this.activePattern.steps[this.stepIndex];
            this.hitDealtThisSwing = false;
            this.enterState('attack_windup', this.currentStep.windup);
            events.onWindupStart?.(this.currentStep, false, { x: this.x, z: this.z });
          } else {
            this.activePattern = null;
            this.currentStep = null;
            this.attackCooldown =
              this.spec.attackCooldownMin +
              Math.random() * (this.spec.attackCooldownMax - this.spec.attackCooldownMin);
            if (this.spec.hopBackAfterAttack && playerAlive) {
              this.enterState('hop_back', this.spec.hopBackDuration ?? 0.36);
            } else {
              this.state = 'idle';
            }
          }
        }
        break;
      }

      case 'hop_back': {
        // Acrobatic hop-back away from player with edge-avoidance so Zip Goop stays on the platform!
        this.rotation = lerpAngle(this.rotation, angleToPlayer, 14 * dt);
        const nx = dx / dist;
        const nz = dz / dist;
        const spd = (this.spec.hopBackSpeed ?? 9.0) * (1 - 0.45 * (this.stateTimer / this.stateDuration));
        let hopVx = -nx * spd;
        let hopVz = -nz * spd;

        const rNow = Math.hypot(this.x, this.z);
        if (rNow > CONFIG.arena.radius - CONFIG.arena.enemyEdgeAvoidMargin - 0.4) {
          const ox = this.x / rNow;
          const oz = this.z / rNow;
          const outDot = hopVx * ox + hopVz * oz;
          if (outDot > 0) {
            // Redirect laterally along the rim instead of hopping off the edge
            hopVx -= ox * outDot * 1.15;
            hopVz -= oz * outDot * 1.15;
          }
        }

        this.vx = hopVx;
        this.vz = hopVz;
        if (this.stateTimer >= this.stateDuration) {
          this.state = 'idle';
        }
        break;
      }

      case 'hitstun':
      case 'stagger': {
        this.vx *= Math.exp(-10 * dt);
        this.vz *= Math.exp(-10 * dt);
        // Stay non-threatening while airborne awaiting knockdown landing
        if (this.pendingKnockdown && this.isAirborne) {
          this.stateTimer = Math.min(this.stateTimer, this.stateDuration * 0.25);
          break;
        }
        if (this.knockdownTimer > 0) {
          this.knockdownTimer = Math.max(0, this.knockdownTimer - dt);
          this.kbVx *= Math.exp(-12 * dt);
          this.kbVz *= Math.exp(-12 * dt);
          break;
        }
        if (this.stateTimer >= this.stateDuration) {
          this.isCounterVulnerable = false;
          this.attackCooldown = 0.45;
          this.state = 'idle';
        }
        break;
      }
    }

    this.stepBodyPhysics(dt, this.vx, this.vz, events);
  }

  private stepBodyPhysics(dt: number, moveVx: number, moveVz: number, events: EnemyEvents): void {
    const totalVx = moveVx + this.kbVx;
    const totalVz = moveVz + this.kbVz;
    const expectedX = this.x + totalVx * dt;
    const expectedZ = this.z + totalVz * dt;
    this.x = expectedX;
    this.z = expectedZ;

    resolveArenaCollision(this, this.spec.radius);

    // Detect wall / pillar / prop / closed-door collision and reflect fast knockback!
    const pushX = this.x - expectedX;
    const pushZ = this.z - expectedZ;
    const pushLen = Math.hypot(pushX, pushZ);
    if (pushLen > 0.012) {
      const nx = pushX / pushLen;
      const nz = pushZ / pushLen;
      const vDotN = this.kbVx * nx + this.kbVz * nz;
      if (vDotN < -3.0) {
        const impactSpeed = -vDotN;
        const restitution = 0.56;
        this.kbVx -= (1 + restitution) * vDotN * nx;
        this.kbVz -= (1 + restitution) * vDotN * nz;
        this.kbVx *= 0.88;
        this.kbVz *= 0.88;
        this.vy = Math.max(this.vy, Math.min(4.6, 1.8 + impactSpeed * 0.22));
        this.isAirborne = true;
        this.tumbleVx = -nz * 8.5;
        this.tumbleVz = nx * 8.5;
        this.wallBounceCount++;

        if (this.state !== 'dead' && impactSpeed >= 4.2) {
          const wallDmg = Math.round(Math.min(18, impactSpeed * 1.1));
          this.hp = Math.max(0, this.hp - wallDmg);
          if (this.hp <= 0) {
            this.hp = 0;
            this.isCounterVulnerable = false;
            this.activePattern = null;
            this.currentStep = null;
            this.enterState('dead', this.spec.respawnDelay);
            this.respawnTimer = this.spec.respawnDelay;
            events.onDeath?.({ x: this.x, z: this.z });
          } else {
            this.enterState('stagger', Math.max(this.stateDuration - this.stateTimer, 0.55));
          }
        }
        events.onWallBounce?.({ x: this.x, z: this.z }, { x: nx, z: nz }, impactSpeed, Math.max(0.55, this.y + 0.65));
      } else if (vDotN < 0) {
        this.kbVx -= vDotN * nx;
        this.kbVz -= vDotN * nz;
      }
    }

    if (this.isAirborne || this.y > 0 || this.vy !== 0) {
      this.vy -= 18.5 * dt;
      this.y += this.vy * dt;
      this.tumbleX += this.tumbleVx * dt;
      this.tumbleZ += this.tumbleVz * dt;
      if (this.y <= 0) {
        this.y = 0;
        if (this.vy < -3.0) {
          const impactVy = -this.vy;
          this.vy = impactVy * 0.30;
          this.kbVx *= 0.62;
          this.kbVz *= 0.62;
          this.tumbleVx *= 0.55;
          this.tumbleVz *= 0.55;
          events.onFloorSlam?.({ x: this.x, z: this.z }, impactVy);
        } else {
          this.vy = 0;
          this.isAirborne = false;
          this.tumbleVx = 0;
          this.tumbleVz = 0;
          if (this.pendingKnockdown && this.state !== 'dead') {
            this.pendingKnockdown = false;
            const dur =
              this.pendingKnockdownMin +
              Math.random() * Math.max(0.05, this.pendingKnockdownMax - this.pendingKnockdownMin);
            this.knockdownTimer = dur;
            this.enterState('stagger', dur + 0.36);
          }
        }
      }
    }

    if (!this.isAirborne) {
      const settle = Math.exp(-10 * dt);
      this.tumbleX *= settle;
      this.tumbleZ *= settle;
      if (Math.abs(this.tumbleX) < 0.01) this.tumbleX = 0;
      if (Math.abs(this.tumbleZ) < 0.01) this.tumbleZ = 0;
    }
  }

  private startRandomPattern(events: EnemyEvents, distToPlayer = 3.0): void {
    // Trickster prefers DASH_LUNGE when attacking from longer range
    if (this.archetypeId === 'trickster' && distToPlayer > 3.25) {
      const dash = this.spec.patterns.find((p) => p.name === 'DASH_LUNGE');
      if (dash && Math.random() < 0.72) {
        this.beginPattern(dash, events);
        return;
      }
    }

    const r = Math.random();
    let acc = 0;
    let chosen: EnemyPattern = this.spec.patterns[0];
    for (const p of this.spec.patterns) {
      acc += p.weight;
      if (r <= acc) {
        chosen = p;
        break;
      }
    }
    this.beginPattern(chosen, events);
  }

  private startCounterPattern(events: EnemyEvents): void {
    this.beginPattern(this.spec.patterns[0], events);
  }

  private beginPattern(pattern: EnemyPattern, events: EnemyEvents): void {
    this.activePattern = pattern;
    this.stepIndex = 0;
    this.currentStep = pattern.steps[0];
    this.hitDealtThisSwing = false;
    this.shockwaveLaunched = false;
    const fwd = this.currentStep.shockwaveOriginForward ?? 0.85;
    this.attackTargetX = this.x + Math.sin(this.rotation) * fwd;
    this.attackTargetZ = this.z + Math.cos(this.rotation) * fwd;
    this.enterState('attack_windup', this.currentStep.windup);
    events.onWindupStart?.(this.currentStep, true, { x: this.x, z: this.z });
  }

  public getVisualState(isLockedOn = false): EntityVisualState {
    const progress = Math.min(1, this.stateTimer / this.stateDuration);
    const spawnScale = this.spawnAnimTimer > 0 ? 1 - this.spawnAnimTimer / 0.35 : 1;
    return {
      x: this.x,
      z: this.z,
      rotation: this.rotation,
      vx: this.vx,
      vz: this.vz,
      state: this.state,
      stateProgress: progress,
      attackHand: this.currentStep?.hand ?? 'right',
      attackName: this.activePattern?.name ?? '',
      attackStepIndex: this.stepIndex,
      windupClip: this.currentStep?.windupClip,
      strikeClip: this.currentStep?.strikeClip,
      isFeint: this.currentStep?.isFeint ?? false,
      enemyType: this.archetypeId,
      isUnblockable: this.currentStep?.unblockable ?? false,
      isCounterVulnerable: this.isCounterVulnerable,
      isParryLockedOut: false,
      isInvulnerable: false,
      isLockedOn,
      isHyperArmored: this.hasHyperArmor(),
      spawnScale,
      y: this.y,
      tumbleX: this.tumbleX,
      tumbleZ: this.tumbleZ,
      corpseFade: this.corpseFade,
      decapitated: this.decapitated,
      isKnockedDown: this.knockdownTimer > 0,
    };
  }
}
