import { CONFIG, type HandSide } from '../config';
import type { CombatState, EntityVisualState, Vec2 } from './types';
import { clampToArena, lerpAngle, resolveArenaCollision } from './physics';

type Pattern = (typeof CONFIG.enemy.patterns)[number];
type PatternStep = Pattern['steps'][number];

export type EnemyHitOutcome =
  | 'killed'
  | 'guard_break'
  | 'hit'
  | 'poise_through'
  | 'blocked'
  | 'block_counter';

export interface EnemyEvents {
  onWindupStart?: (step: PatternStep, isFirstSwing: boolean, pos: Vec2) => void;
  onSwingActive?: (step: PatternStep, pos: Vec2, rot: number) => void;
  onDeath?: (pos: Vec2) => void;
}

export class EnemyAI {
  public x = 0;
  public z = -4.2;
  public vx = 0;
  public vz = 0;
  public rotation = 0;

  public hp: number = CONFIG.enemy.maxHp;
  public guard = 0; // 0 -> maxGuard (guard breaks at 100!)
  public state: CombatState = 'idle';

  private stateTimer = 0;
  private stateDuration = 0.001;

  private activePattern: Pattern | null = null;
  private stepIndex = 0;
  public currentStep: PatternStep | null = null;
  public hitDealtThisSwing = false;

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
  private kbVx = 0;
  private kbVz = 0;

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
    resolveArenaCollision(this, CONFIG.enemy.radius);

    this.vx = 0;
    this.vz = 0;
    this.kbVx = 0;
    this.kbVz = 0;
    this.rotation = Math.atan2(aroundPlayer.x - this.x, aroundPlayer.z - this.z);

    this.hp = CONFIG.enemy.maxHp;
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
    this.attackCooldown = 0.7;
    this.strafeDir = Math.random() < 0.5 ? -1 : 1;
    this.strafeSwitchTimer = 1.2 + Math.random() * 1.2;
    this.spawnAnimTimer = 0.35;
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
    this.enterState('dead', CONFIG.enemy.respawnDelay);
    this.respawnTimer = CONFIG.enemy.respawnDelay;
    events.onDeath?.({ x: this.x, z: this.z });
  }

  public readyToRespawn(): boolean {
    return this.state === 'dead' && this.respawnTimer <= 0;
  }

  public isAttacking(): boolean {
    return (
      this.state === 'attack_windup' ||
      this.state === 'attack_active' ||
      this.state === 'attack_recovery'
    );
  }

  public hasHyperArmor(): boolean {
    return this.state === 'attack_windup' || this.state === 'attack_active';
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

    this.guardRegenDelayTimer = CONFIG.enemy.guardRegenDelay;
    const isHeavyOrCounter = strength === 'heavy' || strength === 'counter';

    // 1. Enemy is actively BLOCKING!
    if (this.state === 'block' && strength !== 'counter') {
      const gDmg = isHeavyOrCounter
        ? CONFIG.enemy.blockedHeavyGuardDamage
        : CONFIG.enemy.blockedLightGuardDamage;
      this.guard = Math.min(CONFIG.enemy.maxGuard, this.guard + gDmg);
      this.kbVx = knockbackDir.x * 2.4;
      this.kbVz = knockbackDir.z * 2.4;

      // Guard Break!
      if (this.guard >= CONFIG.enemy.maxGuard) {
        this.guard = 0;
        this.blockedHitsCount = 0;
        this.consecutiveHitsTaken = 0;
        this.isCounterVulnerable = true;
        this.enterState('stagger', CONFIG.enemy.guardBreakStaggerDuration);
        return 'guard_break';
      }

      // If player keeps mashing light hits into enemy guard, enemy shoves back & immediately counter-attacks!
      if (!isHeavyOrCounter) {
        this.blockedHitsCount++;
        if (this.blockedHitsCount >= CONFIG.enemy.blockedHitsBeforeCounter) {
          this.blockedHitsCount = 0;
          this.consecutiveHitsTaken = 0;
          this.startCounterPattern(events);
          return 'block_counter';
        }
      }
      return 'blocked';
    }

    // 2. Enemy has POISE / HYPER ARMOR during attack wind-up & active swing!
    // Light punches do NOT cancel their attack (you must Parry, Dodge, or break poise with Heavy/Guard Break!)
    if (this.hasHyperArmor()) {
      const isUnblockable = this.currentStep?.unblockable ?? false;
      const canBreakPoise = strength === 'counter' || (strength === 'heavy' && !isUnblockable);

      if (!canBreakPoise) {
        // Takes reduced chip damage & builds guard meter, but powers straight through!
        this.hp = Math.max(0, this.hp - Math.round(damage * CONFIG.enemy.hyperArmorDamageScale));
        this.guard = Math.min(CONFIG.enemy.maxGuard, this.guard + guardDamage * 0.7);

        if (this.hp <= 0) {
          this.kill(knockbackDir, knockbackStrength, events);
          return 'killed';
        }
        if (this.guard >= CONFIG.enemy.maxGuard) {
          this.triggerGuardBreak(knockbackDir);
          return 'guard_break';
        }
        return 'poise_through';
      }
    }

    // 3. Clean unblocked hit!
    this.hp = Math.max(0, this.hp - damage);
    this.guard = Math.min(CONFIG.enemy.maxGuard, this.guard + guardDamage);
    this.kbVx = knockbackDir.x * knockbackStrength;
    this.kbVz = knockbackDir.z * knockbackStrength;
    this.isCounterVulnerable = false;

    if (this.hp <= 0) {
      this.kill(knockbackDir, knockbackStrength, events);
      return 'killed';
    }

    if (this.guard >= CONFIG.enemy.maxGuard) {
      this.triggerGuardBreak(knockbackDir);
      return 'guard_break';
    }

    // Interrupt neutral/recovery/broken-poise state
    this.activePattern = null;
    this.currentStep = null;

    // Anti-stunlock: after eating N consecutive light hits, enemy snaps up its GUARD!
    if (strength === 'light' || strength === 'finisher') {
      this.consecutiveHitsTaken++;
      if (this.consecutiveHitsTaken >= CONFIG.enemy.hitsBeforeAutoBlock) {
        this.consecutiveHitsTaken = 0;
        this.blockedHitsCount = 0;
        this.enterState('block', CONFIG.enemy.blockDuration);
        return 'hit';
      }
    } else {
      this.consecutiveHitsTaken = 0;
    }

    this.enterState('hitstun', CONFIG.enemy.hitStunDuration);
    return 'hit';
  }

  private kill(knockbackDir: Vec2, knockbackStrength: number, events: EnemyEvents): void {
    this.activePattern = null;
    this.currentStep = null;
    this.kbVx = knockbackDir.x * knockbackStrength;
    this.kbVz = knockbackDir.z * knockbackStrength;
    this.enterState('dead', CONFIG.enemy.respawnDelay);
    this.respawnTimer = CONFIG.enemy.respawnDelay;
    events.onDeath?.({ x: this.x, z: this.z });
  }

  private triggerGuardBreak(knockbackDir: Vec2): void {
    this.guard = 0;
    this.activePattern = null;
    this.currentStep = null;
    this.consecutiveHitsTaken = 0;
    this.blockedHitsCount = 0;
    this.isCounterVulnerable = true;
    this.kbVx = knockbackDir.x * 6.0;
    this.kbVz = knockbackDir.z * 6.0;
    this.enterState('stagger', CONFIG.enemy.guardBreakStaggerDuration);
  }

  public onParried(isPerfect: boolean, pushDir: Vec2): void {
    this.activePattern = null;
    this.currentStep = null;
    this.hitDealtThisSwing = true;
    this.consecutiveHitsTaken = 0;
    this.blockedHitsCount = 0;
    this.guardRegenDelayTimer = CONFIG.enemy.guardRegenDelay;

    if (isPerfect) {
      this.guard = Math.min(CONFIG.enemy.maxGuard, this.guard + 60);
      this.isCounterVulnerable = true;
      this.kbVx = pushDir.x * 5.2;
      this.kbVz = pushDir.z * 5.2;
      this.rotation += 0.65;
      this.enterState('stagger', CONFIG.enemy.perfectParryStaggerDuration);
    } else {
      this.guard = Math.min(CONFIG.enemy.maxGuard, this.guard + 34);
      this.isCounterVulnerable = this.guard >= CONFIG.enemy.maxGuard;
      if (this.isCounterVulnerable) this.guard = 0;
      this.kbVx = pushDir.x * 4.2;
      this.kbVz = pushDir.z * 4.2;
      this.rotation += 0.42;
      this.enterState(
        'stagger',
        this.isCounterVulnerable
          ? CONFIG.enemy.guardBreakStaggerDuration
          : CONFIG.enemy.parryStaggerDuration,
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
      this.guard = Math.max(0, this.guard - CONFIG.enemy.guardRegenPerSec * dt);
    }

    this.kbVx *= Math.exp(-6.5 * dt);
    this.kbVz *= Math.exp(-6.5 * dt);

    if (this.state === 'dead') {
      this.stateTimer += dt;
      this.respawnTimer -= dt;
      this.x += this.kbVx * dt;
      this.z += this.kbVz * dt;
      resolveArenaCollision(this, CONFIG.enemy.radius);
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
        this.rotation = lerpAngle(this.rotation, angleToPlayer, CONFIG.enemy.turnSpeed * dt);

        if (!playerAlive) {
          this.vx *= Math.exp(-8 * dt);
          this.vz *= Math.exp(-8 * dt);
          this.state = 'idle';
          break;
        }

        this.strafeSwitchTimer -= dt;
        if (this.strafeSwitchTimer <= 0) {
          this.strafeDir *= -1;
          this.strafeSwitchTimer = 1.1 + Math.random() * 1.4;
        }

        const nx = dx / dist;
        const nz = dz / dist;
        const tx = -nz * this.strafeDir;
        const tz = nx * this.strafeDir;

        let desiredVx = 0;
        let desiredVz = 0;

        const targetRange = hasAttackToken ? CONFIG.enemy.preferredRange : CONFIG.waves.waitingOrbitRange;
        if (dist > targetRange + 0.55) {
          const approachSpd = hasAttackToken ? CONFIG.enemy.moveSpeed : CONFIG.enemy.moveSpeed * 0.78;
          desiredVx = nx * approachSpd + tx * CONFIG.enemy.strafeSpeed * 0.4;
          desiredVz = nz * approachSpd + tz * CONFIG.enemy.strafeSpeed * 0.4;
        } else if (dist < targetRange - 0.65) {
          desiredVx = -nx * CONFIG.enemy.strafeSpeed * 0.7 + tx * CONFIG.enemy.strafeSpeed;
          desiredVz = -nz * CONFIG.enemy.strafeSpeed * 0.7 + tz * CONFIG.enemy.strafeSpeed;
        } else {
          desiredVx = tx * CONFIG.enemy.strafeSpeed * (hasAttackToken ? 1.0 : 0.85);
          desiredVz = tz * CONFIG.enemy.strafeSpeed * (hasAttackToken ? 1.0 : 0.85);
        }

        // Edge awareness: steer back toward platform center so AI doesn't walk off on its own
        const rFromCenter = Math.hypot(this.x, this.z);
        const safeR = CONFIG.arena.radius - CONFIG.arena.enemyEdgeAvoidMargin;
        if (rFromCenter > safeR) {
          const outX = this.x / rFromCenter;
          const outZ = this.z / rFromCenter;
          const outwardDot = desiredVx * outX + desiredVz * outZ;
          if (outwardDot > 0) {
            desiredVx -= outX * outwardDot;
            desiredVz -= outZ * outwardDot;
          }
          const pull = Math.min(1, (rFromCenter - safeR) / CONFIG.arena.enemyEdgeAvoidMargin);
          desiredVx -= outX * CONFIG.enemy.moveSpeed * (0.65 + pull * 0.85);
          desiredVz -= outZ * CONFIG.enemy.moveSpeed * (0.65 + pull * 0.85);
        }

        const blend = 1 - Math.exp(-CONFIG.enemy.acceleration * dt);
        this.vx += (desiredVx - this.vx) * blend;
        this.vz += (desiredVz - this.vz) * blend;
        this.state = Math.hypot(this.vx, this.vz) > 0.25 ? 'move' : 'idle';

        if (
          hasAttackToken &&
          dist <= CONFIG.enemy.attackTriggerRange &&
          this.attackCooldown <= 0 &&
          this.spawnAnimTimer <= 0
        ) {
          this.startRandomPattern(events);
        }
        break;
      }

      case 'block': {
        this.rotation = lerpAngle(this.rotation, angleToPlayer, 14 * dt);
        this.vx *= Math.exp(-12 * dt);
        this.vz *= Math.exp(-12 * dt);
        if (this.stateTimer >= this.stateDuration) {
          this.blockedHitsCount = 0;
          if (dist <= CONFIG.enemy.attackTriggerRange && playerAlive) {
            this.startRandomPattern(events);
          } else {
            this.state = 'idle';
          }
        }
        break;
      }

      case 'attack_windup': {
        const step = this.currentStep!;
        const progress = this.stateTimer / step.windup;
        if (progress < 0.72) {
          this.rotation = lerpAngle(this.rotation, angleToPlayer, 10 * dt);
        }
        this.vx *= Math.exp(-12 * dt);
        this.vz *= Math.exp(-12 * dt);

        if (this.stateTimer >= step.windup) {
          this.hitDealtThisSwing = false;
          this.enterState('attack_active', step.active);
          events.onSwingActive?.(step, { x: this.x, z: this.z }, this.rotation);
        }
        break;
      }

      case 'attack_active': {
        const step = this.currentStep!;
        const fwdX = Math.sin(this.rotation);
        const fwdZ = Math.cos(this.rotation);
        let lungeVx = fwdX * step.lungeSpeed;
        let lungeVz = fwdZ * step.lungeSpeed;
        // Avoid self-lunging off the platform edge (knockback from Goopy can still push them off!)
        const rNow = Math.hypot(this.x, this.z);
        if (rNow > CONFIG.arena.radius - 2.1) {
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
              CONFIG.enemy.attackCooldownMin +
              Math.random() * (CONFIG.enemy.attackCooldownMax - CONFIG.enemy.attackCooldownMin);
            this.state = 'idle';
          }
        }
        break;
      }

      case 'hitstun':
      case 'stagger': {
        this.vx *= Math.exp(-10 * dt);
        this.vz *= Math.exp(-10 * dt);
        if (this.stateTimer >= this.stateDuration) {
          this.isCounterVulnerable = false;
          this.attackCooldown = 0.4;
          this.state = 'idle';
        }
        break;
      }
    }

    this.x += (this.vx + this.kbVx) * dt;
    this.z += (this.vz + this.kbVz) * dt;
    resolveArenaCollision(this, CONFIG.enemy.radius);
  }

  private startRandomPattern(events: EnemyEvents): void {
    const r = Math.random();
    let acc = 0;
    let chosen: Pattern = CONFIG.enemy.patterns[0];
    for (const p of CONFIG.enemy.patterns) {
      acc += p.weight;
      if (r <= acc) {
        chosen = p;
        break;
      }
    }
    this.activePattern = chosen;
    this.stepIndex = 0;
    this.currentStep = chosen.steps[0];
    this.hitDealtThisSwing = false;
    this.consecutiveHitsTaken = 0;
    this.enterState('attack_windup', this.currentStep.windup);
    events.onWindupStart?.(this.currentStep, true, { x: this.x, z: this.z });
  }

  private startCounterPattern(events: EnemyEvents): void {
    // Immediate punish swing when player mashes into enemy's guard!
    const chosen = CONFIG.enemy.patterns[0];
    this.activePattern = chosen;
    this.stepIndex = 0;
    this.currentStep = chosen.steps[0];
    this.hitDealtThisSwing = false;
    this.enterState('attack_windup', this.currentStep.windup * 0.85);
    events.onWindupStart?.(this.currentStep, true, { x: this.x, z: this.z });
  }

  public getVisualState(lockedOn: boolean): EntityVisualState {
    const spawnScale = this.spawnAnimTimer > 0 ? 1 - this.spawnAnimTimer / 0.35 : 1;
    return {
      x: this.x,
      z: this.z,
      rotation: this.rotation,
      vx: this.vx,
      vz: this.vz,
      state: this.state,
      stateProgress: Math.min(1, this.stateTimer / this.stateDuration),
      attackHand: (this.currentStep?.hand ?? 'right') as HandSide,
      attackName: this.activePattern?.name ?? '',
      attackStepIndex: this.stepIndex,
      isUnblockable: this.currentStep?.unblockable ?? false,
      isCounterVulnerable: this.isCounterVulnerable,
      isParryLockedOut: false,
      isInvulnerable: false,
      isLockedOn: lockedOn,
      isHyperArmored: this.hasHyperArmor(),
      spawnScale,
    };
  }
}
