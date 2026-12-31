import { CONFIG, type HandSide } from '../config';
import type { AttackSpec, CombatState, EntityVisualState, Vec2 } from './types';
import { lerpAngle, resolveArenaCollision } from './physics';

type Pattern = (typeof CONFIG.enemy.patterns)[number];
type PatternStep = Pattern['steps'][number];

export interface EnemyEvents {
  onWindupStart?: (step: PatternStep, isFirstSwing: boolean, pos: Vec2) => void;
  onSwingActive?: (step: PatternStep, pos: Vec2, rot: number) => void;
  onDeath?: (pos: Vec2) => void;
}

export class EnemyAI {
  public x = 0;
  public z = -4.5;
  public vx = 0;
  public vz = 0;
  public rotation = 0;

  public hp: number = CONFIG.enemy.maxHp;
  public posture = 0;
  public state: CombatState = 'idle';

  private stateTimer = 0;
  private stateDuration = 0.001;

  private activePattern: Pattern | null = null;
  private stepIndex = 0;
  public currentStep: PatternStep | null = null;
  public hitDealtThisSwing = false;

  private strafeDir = 1;
  private strafeSwitchTimer = 1.4;
  private attackCooldown = 0.8;
  private postureRegenDelayTimer = 0;

  public isCounterVulnerable = false;
  private respawnTimer = 0;
  private spawnAnimTimer = 0;
  private kbVx = 0;
  private kbVz = 0;

  public spawn(aroundPlayer: Vec2): void {
    const angle = Math.atan2(-aroundPlayer.x, -aroundPlayer.z) + (Math.random() - 0.5) * 1.1;
    const dist = 7.5;
    this.x = Math.max(-10, Math.min(10, aroundPlayer.x + Math.sin(angle) * dist));
    this.z = Math.max(-10, Math.min(10, aroundPlayer.z + Math.cos(angle) * dist));
    resolveArenaCollision(this, CONFIG.enemy.radius);

    this.vx = 0;
    this.vz = 0;
    this.kbVx = 0;
    this.kbVz = 0;
    this.rotation = Math.atan2(aroundPlayer.x - this.x, aroundPlayer.z - this.z);

    this.hp = CONFIG.enemy.maxHp;
    this.posture = 0;
    this.state = 'idle';
    this.stateTimer = 0;
    this.stateDuration = 0.001;
    this.activePattern = null;
    this.currentStep = null;
    this.stepIndex = 0;
    this.hitDealtThisSwing = false;
    this.isCounterVulnerable = false;
    this.attackCooldown = 0.75;
    this.strafeDir = Math.random() < 0.5 ? -1 : 1;
    this.strafeSwitchTimer = 1.2 + Math.random() * 1.2;
    this.spawnAnimTimer = 0.35;
  }

  public isDead(): boolean {
    return this.state === 'dead';
  }

  public readyToRespawn(): boolean {
    return this.state === 'dead' && this.respawnTimer <= 0;
  }

  public getCurrentAttackSpec(): AttackSpec | null {
    if (!this.currentStep) return null;
    return {
      name: this.activePattern?.name ?? 'STRIKE',
      hand: this.currentStep.hand,
      windup: this.currentStep.windup,
      active: this.currentStep.active,
      recovery: this.currentStep.recovery,
      damage: this.currentStep.damage,
      range: this.currentStep.range,
      arcRad: this.currentStep.arcRad,
      lungeSpeed: this.currentStep.lungeSpeed,
      knockback: this.currentStep.knockback,
      unblockable: this.currentStep.unblockable,
    };
  }

  public takeHit(
    damage: number,
    postureDamage: number,
    knockbackDir: Vec2,
    knockbackStrength: number,
    isHeavyOrCounter: boolean,
    events: EnemyEvents,
  ): boolean {
    if (this.state === 'dead') return false;

    this.hp = Math.max(0, this.hp - damage);
    this.posture = Math.min(CONFIG.enemy.maxPosture, this.posture + postureDamage);
    this.postureRegenDelayTimer = CONFIG.enemy.postureRegenDelay;
    this.kbVx = knockbackDir.x * knockbackStrength;
    this.kbVz = knockbackDir.z * knockbackStrength;
    this.isCounterVulnerable = false;

    if (this.hp <= 0) {
      this.activePattern = null;
      this.currentStep = null;
      this.enterState('dead', CONFIG.enemy.respawnDelay);
      this.respawnTimer = CONFIG.enemy.respawnDelay;
      events.onDeath?.({ x: this.x, z: this.z });
      return true;
    }

    if (this.posture >= CONFIG.enemy.maxPosture) {
      this.posture = 0;
      this.activePattern = null;
      this.currentStep = null;
      this.isCounterVulnerable = true;
      this.enterState('stagger', CONFIG.enemy.postureBreakStaggerDuration);
      return false;
    }

    if (isHeavyOrCounter || this.state !== 'attack_active') {
      if (!this.currentStep?.unblockable || isHeavyOrCounter) {
        this.activePattern = null;
        this.currentStep = null;
        this.enterState('hitstun', CONFIG.enemy.hitStunDuration);
      }
    }

    return false;
  }

  public onParried(isPerfect: boolean, pushDir: Vec2): void {
    this.activePattern = null;
    this.currentStep = null;
    this.hitDealtThisSwing = true;
    this.postureRegenDelayTimer = CONFIG.enemy.postureRegenDelay;

    if (isPerfect) {
      this.posture = Math.min(CONFIG.enemy.maxPosture, this.posture + 55);
      this.isCounterVulnerable = true;
      this.kbVx = pushDir.x * 5.2;
      this.kbVz = pushDir.z * 5.2;
      this.rotation += 0.65;
      this.enterState('stagger', CONFIG.enemy.perfectParryStaggerDuration);
    } else {
      this.posture = Math.min(CONFIG.enemy.maxPosture, this.posture + 32);
      this.isCounterVulnerable = false;
      this.kbVx = pushDir.x * 4.2;
      this.kbVz = pushDir.z * 4.2;
      this.rotation += 0.42;
      this.enterState('stagger', CONFIG.enemy.parryStaggerDuration);
    }
  }

  private enterState(next: CombatState, duration: number): void {
    this.state = next;
    this.stateTimer = 0;
    this.stateDuration = Math.max(0.001, duration);
  }

  public update(dt: number, playerPos: Vec2, playerAlive: boolean, events: EnemyEvents): void {
    if (this.spawnAnimTimer > 0) this.spawnAnimTimer = Math.max(0, this.spawnAnimTimer - dt);
    if (this.attackCooldown > 0) this.attackCooldown = Math.max(0, this.attackCooldown - dt);

    if (this.postureRegenDelayTimer > 0) {
      this.postureRegenDelayTimer -= dt;
    } else if (this.state !== 'stagger' && this.state !== 'dead') {
      this.posture = Math.max(0, this.posture - CONFIG.enemy.postureRegenPerSec * dt);
    }

    this.kbVx *= Math.exp(-10 * dt);
    this.kbVz *= Math.exp(-10 * dt);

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

        if (dist > CONFIG.enemy.preferredRange + 0.45) {
          desiredVx = nx * CONFIG.enemy.moveSpeed + tx * CONFIG.enemy.strafeSpeed * 0.35;
          desiredVz = nz * CONFIG.enemy.moveSpeed + tz * CONFIG.enemy.strafeSpeed * 0.35;
        } else if (dist < CONFIG.enemy.preferredRange - 0.65) {
          desiredVx = -nx * CONFIG.enemy.strafeSpeed * 0.65 + tx * CONFIG.enemy.strafeSpeed;
          desiredVz = -nz * CONFIG.enemy.strafeSpeed * 0.65 + tz * CONFIG.enemy.strafeSpeed;
        } else {
          desiredVx = tx * CONFIG.enemy.strafeSpeed;
          desiredVz = tz * CONFIG.enemy.strafeSpeed;
        }

        const blend = 1 - Math.exp(-CONFIG.enemy.acceleration * dt);
        this.vx += (desiredVx - this.vx) * blend;
        this.vz += (desiredVz - this.vz) * blend;
        this.state = Math.hypot(this.vx, this.vz) > 0.25 ? 'move' : 'idle';

        if (dist <= CONFIG.enemy.attackTriggerRange && this.attackCooldown <= 0 && this.spawnAnimTimer <= 0) {
          this.startRandomPattern(events);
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
        this.vx = fwdX * step.lungeSpeed;
        this.vz = fwdZ * step.lungeSpeed;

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
          this.attackCooldown = 0.45;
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
    this.enterState('attack_windup', this.currentStep.windup);
    events.onWindupStart?.(this.currentStep, true, { x: this.x, z: this.z });
  }

  public getVisualState(): EntityVisualState {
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
      isUnblockable: this.currentStep?.unblockable ?? false,
      isCounterVulnerable: this.isCounterVulnerable,
      isParryLockedOut: false,
      isInvulnerable: false,
      spawnScale,
    };
  }
}
