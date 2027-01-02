import { CONFIG } from '../config';
import type { AttackSpec, CombatState, EntityVisualState, Vec2 } from './types';
import { lerpAngle, resolveArenaCollision } from './physics';

export interface PlayerInputFrame {
  moveX: number;
  moveZ: number;
  attackJustPressed: boolean;
  attackHeld: boolean;
  attackJustReleased: boolean;
  parryJustPressed: boolean;
  parryHeld: boolean;
  dodgeJustPressed: boolean;
}

export interface PlayerTargetInfo {
  x: number;
  z: number;
  radius: number;
}

export interface PlayerEvents {
  onSwing?: (attack: AttackSpec, pos: Vec2, rot: number) => void;
  onHeavyChargeStart?: (pos: Vec2) => void;
  onDodge?: (pos: Vec2, rot: number) => void;
  onParrySlap?: (pos: Vec2, rot: number) => void;
  onMashLockout?: () => void;
  onNoStamina?: () => void;
}

export class PlayerController {
  public x = 0;
  public z = 4.2;
  public vx = 0;
  public vz = 0;
  public rotation = Math.PI;

  public hp: number = CONFIG.player.maxHp;
  public stamina: number = CONFIG.player.maxStamina;
  public state: CombatState = 'idle';

  private stateTimer = 0;
  private stateDuration = 0.001;

  public currentAttack: AttackSpec | null = null;
  public hitDealtThisSwing = false;
  private comboIndex = 0;
  private comboResetTimer = 0;
  private attackBufferTimer = 0;
  private attackHoldTime = 0;
  private heavyTriggeredOnHold = false;
  private pendingAttackOnRelease = false;
  private heavyChargeTimer = 0;
  public heavyChargeProgress = 0;

  private dodgeCooldown = 0;
  private dodgeDirX = 0;
  private dodgeDirZ = -1;

  // Parry & anti-mash
  private parryPressGameTime = -999;
  private parryPressTimestamps: number[] = [];
  private lastWhiffTime = -999;
  private mashLockoutTimer = 0;
  private parryActiveConsumed = false;

  // Stamina regeneration & exhaustion
  private staminaRegenDelayTimer = 0;
  private exhaustedTimer = 0;

  private kbVx = 0;
  private kbVz = 0;

  // Unified invulnerability (cinematic counters + post-cinematic grace)
  private cinematicInvulnerable = false;
  private postInvulnGraceTimer = 0;

  // Ghost of Tsushima-style directional attack magnetism & smooth target turning (zero per-frame allocations)
  private attackTurnTarget = Math.PI;
  private attackHasTurnTarget = false;
  private attackMagRemaining = 0;
  private attackMagDirX = 0;
  private attackMagDirZ = -1;
  private attackMagStopDist = 1.25;
  private attackMagTargetX = 0;
  private attackMagTargetZ = 0;
  private attackMagHasTarget = false;

  public reset(): void {
    this.x = 0;
    this.z = 4.2;
    this.vx = 0;
    this.vz = 0;
    this.rotation = Math.PI;
    this.hp = CONFIG.player.maxHp;
    this.stamina = CONFIG.player.maxStamina;
    this.state = 'idle';
    this.stateTimer = 0;
    this.stateDuration = 0.001;
    this.currentAttack = null;
    this.hitDealtThisSwing = false;
    this.comboIndex = 0;
    this.comboResetTimer = 0;
    this.attackBufferTimer = 0;
    this.attackHoldTime = 0;
    this.heavyTriggeredOnHold = false;
    this.pendingAttackOnRelease = false;
    this.heavyChargeTimer = 0;
    this.heavyChargeProgress = 0;
    this.dodgeCooldown = 0;
    this.parryPressGameTime = -999;
    this.parryPressTimestamps = [];
    this.lastWhiffTime = -999;
    this.mashLockoutTimer = 0;
    this.parryActiveConsumed = false;
    this.staminaRegenDelayTimer = 0;
    this.exhaustedTimer = 0;
    this.kbVx = 0;
    this.kbVz = 0;
    this.cinematicInvulnerable = false;
    this.postInvulnGraceTimer = 0;
    this.attackHasTurnTarget = false;
    this.attackMagRemaining = 0;
    this.attackMagHasTarget = false;
  }

  public isDead(): boolean {
    return this.state === 'dead';
  }

  public setCinematicInvulnerable(active: boolean, postGraceSec = 0): void {
    this.cinematicInvulnerable = active;
    if (!active && postGraceSec > 0) {
      this.postInvulnGraceTimer = Math.max(this.postInvulnGraceTimer, postGraceSec);
    } else if (active) {
      this.postInvulnGraceTimer = 0;
    }
  }

  public isCinematicOrGraceInvulnerable(): boolean {
    return this.cinematicInvulnerable || this.postInvulnGraceTimer > 0;
  }

  public isInvulnerable(): boolean {
    return (
      this.cinematicInvulnerable ||
      this.postInvulnGraceTimer > 0 ||
      (this.state === 'dodge' && this.stateTimer < CONFIG.player.dodge.iFrameDuration)
    );
  }

  /** Single audited entry point for all player HP reduction. */
  private applyDamageInternal(
    amount: number,
    knockbackDir: Vec2,
    knockbackStrength: number,
    ringOutFatal: boolean,
  ): boolean {
    if (this.state === 'dead' || this.isInvulnerable()) return false;
    if (ringOutFatal) {
      this.hp = 0;
      this.vx = 0;
      this.vz = 0;
      this.kbVx = 0;
      this.kbVz = 0;
      this.currentAttack = null;
      this.state = 'dead';
      this.stateTimer = 0;
      this.stateDuration = 999;
      return true;
    }
    if (amount <= 0) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.currentAttack = null;
    this.kbVx = knockbackDir.x * knockbackStrength;
    this.kbVz = knockbackDir.z * knockbackStrength;

    if (this.hp <= 0) {
      this.enterState('dead', 999);
    } else {
      this.enterState('hitstun', 0.24);
    }
    return true;
  }

  public forceRingOutDeath(): boolean {
    return this.applyDamageInternal(this.hp, { x: 0, z: 0 }, 0, true);
  }

  public isExhausted(): boolean {
    return this.exhaustedTimer > 0 || this.stamina <= 0.5;
  }

  public isParryLockedOut(): boolean {
    return this.mashLockoutTimer > 0;
  }

  private spendStamina(cost: number): boolean {
    if (cost <= 0) return true;
    if (this.exhaustedTimer > 0 || this.stamina < 1) return false;
    this.stamina = Math.max(0, this.stamina - cost);
    this.staminaRegenDelayTimer = CONFIG.player.staminaRegenDelay;
    if (this.stamina <= 0) {
      this.exhaustedTimer = CONFIG.player.exhaustedDuration;
    }
    return true;
  }

  public evaluateIncomingHit(
    now: number,
    unblockable: boolean,
  ): 'perfect_parry' | 'parry' | 'block' | 'hit' | 'dodged' {
    if (this.state === 'dead') return 'dodged';
    if (this.isInvulnerable()) return 'dodged';
    if (unblockable) return 'hit';

    const timeSinceTap = now - this.parryPressGameTime;
    const canParry = !this.parryActiveConsumed && this.mashLockoutTimer <= 0;

    if (canParry && timeSinceTap >= 0 && timeSinceTap <= CONFIG.player.parry.perfectWindow) {
      this.parryActiveConsumed = true;
      return 'perfect_parry';
    }
    if (canParry && timeSinceTap >= 0 && timeSinceTap <= CONFIG.player.parry.normalWindow) {
      this.parryActiveConsumed = true;
      return 'parry';
    }
    if (this.state === 'block' || this.state === 'parry_active') {
      return 'block';
    }
    return 'hit';
  }

  public onSuccessfulParry(isPerfect: boolean): void {
    this.parryPressTimestamps = [];
    this.mashLockoutTimer = 0;
    this.state = 'parry_active';
    this.stateTimer = 0;
    this.stateDuration = isPerfect ? 0.16 : 0.20;

    // Reward skillful parries with stamina!
    const restore = isPerfect
      ? CONFIG.player.perfectParryStaminaRestore
      : CONFIG.player.parryStaminaRestore;
    this.stamina = Math.min(CONFIG.player.maxStamina, this.stamina + restore);
    if (isPerfect) {
      this.exhaustedTimer = 0;
    }
  }

  public onBlockHit(knockbackDir: Vec2): boolean {
    this.stamina = Math.max(0, this.stamina - CONFIG.player.blockHitStaminaCost);
    this.staminaRegenDelayTimer = CONFIG.player.staminaRegenDelay;
    this.kbVx = knockbackDir.x * 4.5;
    this.kbVz = knockbackDir.z * 4.5;

    if (this.stamina <= 0) {
      this.exhaustedTimer = CONFIG.player.exhaustedDuration;
      this.enterState('stagger', CONFIG.player.staminaBreakStagger);
      this.currentAttack = null;
      return true;
    }
    return false;
  }

  public onShovedBack(knockbackDir: Vec2): void {
    this.currentAttack = null;
    this.kbVx = knockbackDir.x * 6.5;
    this.kbVz = knockbackDir.z * 6.5;
    this.enterState('hitstun', 0.22);
  }

  public takeDamage(amount: number, knockbackDir: Vec2, knockbackStrength: number): boolean {
    return this.applyDamageInternal(amount, knockbackDir, knockbackStrength, false);
  }

  private enterState(next: CombatState, duration: number): void {
    this.state = next;
    this.stateTimer = 0;
    this.stateDuration = Math.max(0.001, duration);
  }

  private isAttacking(): boolean {
    return (
      this.state === 'heavy_charge' ||
      this.state === 'attack_windup' ||
      this.state === 'attack_active' ||
      this.state === 'attack_recovery'
    );
  }

  private canCancelOrAct(): boolean {
    return (
      this.state === 'idle' ||
      this.state === 'move' ||
      this.state === 'block' ||
      this.state === 'parry_active' ||
      this.isAttacking()
    );
  }

  public update(
    dt: number,
    now: number,
    input: PlayerInputFrame,
    enemyPos: PlayerTargetInfo | null,
    lockedOn: boolean,
    enemyCounterVulnerable: boolean,
    events: PlayerEvents,
    isOutdoorLedgeSafe = false,
  ): void {
    if (this.postInvulnGraceTimer > 0) this.postInvulnGraceTimer = Math.max(0, this.postInvulnGraceTimer - dt);
    if (this.dodgeCooldown > 0) this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    if (this.mashLockoutTimer > 0) this.mashLockoutTimer = Math.max(0, this.mashLockoutTimer - dt);
    if (this.attackBufferTimer > 0) this.attackBufferTimer = Math.max(0, this.attackBufferTimer - dt);
    if (this.exhaustedTimer > 0) this.exhaustedTimer = Math.max(0, this.exhaustedTimer - dt);
    if (this.comboResetTimer > 0) {
      this.comboResetTimer -= dt;
      if (this.comboResetTimer <= 0) this.comboIndex = 0;
    }

    // Stamina regeneration
    if (this.staminaRegenDelayTimer > 0) {
      this.staminaRegenDelayTimer -= dt;
    } else if (this.state !== 'dead' && !this.isAttacking() && this.state !== 'dodge') {
      const rate =
        this.state === 'block'
          ? CONFIG.player.staminaBlockRegenPerSec
          : CONFIG.player.staminaRegenPerSec;
      this.stamina = Math.min(CONFIG.player.maxStamina, this.stamina + rate * dt);
    }

    this.kbVx *= Math.exp(-12 * dt);
    this.kbVz *= Math.exp(-12 * dt);

    if (this.state === 'dead') {
      this.stateTimer += dt;
      this.x += this.kbVx * dt;
      this.z += this.kbVz * dt;
      resolveArenaCollision(this, CONFIG.player.radius);
      return;
    }

    let wantHeavy = false;
    let wantLight = false;

    if (input.attackJustPressed) {
      this.attackHoldTime = 0;
      this.heavyTriggeredOnHold = false;
      this.pendingAttackOnRelease = true;

      // Counter fires immediately on press so perfect-parry punish stays instant!
      if (enemyCounterVulnerable && enemyPos) {
        const dist = Math.hypot(enemyPos.x - this.x, enemyPos.z - this.z);
        if (dist <= CONFIG.player.counterAttack.range + 1.4) {
          this.pendingAttackOnRelease = false;
          this.startAttack(CONFIG.player.counterAttack, input, enemyPos, lockedOn, events);
        }
      }
    }

    if (input.attackHeld) {
      this.attackHoldTime += dt;
      if (
        !this.heavyTriggeredOnHold &&
        this.pendingAttackOnRelease &&
        this.attackHoldTime >= CONFIG.player.heavyHoldThreshold
      ) {
        this.heavyTriggeredOnHold = true;
        this.pendingAttackOnRelease = false;
        wantHeavy = true;
      }
    }

    if (input.attackJustReleased) {
      if (this.pendingAttackOnRelease && !this.heavyTriggeredOnHold) {
        wantLight = true;
        this.attackBufferTimer = CONFIG.player.attackBufferTime;
      }
      this.pendingAttackOnRelease = false;
      this.attackHoldTime = 0;
    }

    // PRIORITY 1: DODGE (cancels any attack phase; requires stamina)
    if (input.dodgeJustPressed && this.dodgeCooldown <= 0 && this.canCancelOrAct()) {
      if (this.spendStamina(CONFIG.player.dodgeStamina)) {
        this.currentAttack = null;
        this.dodgeCooldown = CONFIG.player.dodge.cooldown;
        const moveLen = Math.hypot(input.moveX, input.moveZ);
        if (moveLen > 0.15) {
          this.dodgeDirX = input.moveX / moveLen;
          this.dodgeDirZ = input.moveZ / moveLen;
        } else {
          this.dodgeDirX = Math.sin(this.rotation);
          this.dodgeDirZ = Math.cos(this.rotation);
        }
        this.rotation = Math.atan2(this.dodgeDirX, this.dodgeDirZ);
        this.enterState('dodge', CONFIG.player.dodge.duration);
        events.onDodge?.({ x: this.x, z: this.z }, this.rotation);
      } else {
        events.onNoStamina?.();
      }
    }

    // PRIORITY 2: PARRY / BLOCK (cancels any attack phase; parry is free so skill can always save you!)
    if (input.parryJustPressed && this.canCancelOrAct() && this.state !== 'dodge') {
      this.currentAttack = null;
      this.handleParryPress(now, enemyPos, events);
    } else if (input.parryHeld && (this.state === 'idle' || this.state === 'move')) {
      this.enterState('block', 1.0);
    }

    // PRIORITY 3: ATTACKS (require stamina except Counter)
    const canStartAttack =
      this.state === 'idle' ||
      this.state === 'move' ||
      this.state === 'block' ||
      (this.state === 'parry_active' && this.stateTimer >= 0.12) ||
      (this.state === 'attack_recovery' && this.stateTimer >= this.stateDuration * 0.45);

    if (canStartAttack) {
      if (wantHeavy || (this.heavyTriggeredOnHold && input.attackHeld && this.state !== 'heavy_charge')) {
        if (this.stamina > 0 && this.exhaustedTimer <= 0) {
          this.comboIndex = 0;
          this.attackBufferTimer = 0;
          this.currentAttack = null;
          this.heavyChargeTimer = 0;
          this.heavyChargeProgress = 0;
          this.enterState('heavy_charge', CONFIG.player.heavyMaxChargeTime);
          events.onHeavyChargeStart?.({ x: this.x, z: this.z });
        } else {
          this.heavyTriggeredOnHold = false;
          events.onNoStamina?.();
        }
      } else if (wantLight || this.attackBufferTimer > 0) {
        this.attackBufferTimer = 0;
        if (
          enemyCounterVulnerable &&
          enemyPos &&
          Math.hypot(enemyPos.x - this.x, enemyPos.z - this.z) <= CONFIG.player.counterAttack.range + 1.4
        ) {
          this.startAttack(CONFIG.player.counterAttack, input, enemyPos, lockedOn, events);
        } else {
          const spec = CONFIG.player.lightCombo[this.comboIndex % CONFIG.player.lightCombo.length];
          if (this.spendStamina(spec.staminaCost)) {
            this.comboIndex = (this.comboIndex + 1) % CONFIG.player.lightCombo.length;
            this.startAttack(spec, input, enemyPos, lockedOn, events);
          } else {
            events.onNoStamina?.();
          }
        }
      }
    }

    this.stateTimer += dt;

    switch (this.state) {
      case 'idle':
      case 'move': {
        const speedCap = lockedOn ? CONFIG.player.lockOnStrafeSpeed : CONFIG.player.moveSpeed;
        this.stepMovement(dt, input, speedCap, lockedOn ? enemyPos : null);
        const speed = Math.hypot(this.vx, this.vz);
        this.state = speed > 0.25 ? 'move' : 'idle';
        break;
      }

      case 'block': {
        if (!input.parryHeld) {
          this.state = 'idle';
        } else {
          this.stepMovement(dt, input, CONFIG.player.blockMoveSpeed, enemyPos);
        }
        break;
      }

      case 'parry_active': {
        this.vx *= Math.exp(-14 * dt);
        this.vz *= Math.exp(-14 * dt);
        if (enemyPos) {
          const targetAngle = Math.atan2(enemyPos.x - this.x, enemyPos.z - this.z);
          this.rotation = lerpAngle(this.rotation, targetAngle, 18 * dt);
        }
        if (this.stateTimer >= this.stateDuration) {
          if (!this.parryActiveConsumed) {
            this.lastWhiffTime = now;
          }
          if (input.parryHeld) {
            this.enterState('block', 1.0);
          } else {
            this.state = 'idle';
          }
        }
        break;
      }

      case 'dodge': {
        const progress = Math.min(1, this.stateTimer / this.stateDuration);
        const ease = 1 - progress * 0.45;
        this.vx = this.dodgeDirX * CONFIG.player.dodge.speed * ease;
        this.vz = this.dodgeDirZ * CONFIG.player.dodge.speed * ease;
        if (this.stateTimer >= this.stateDuration) {
          this.state = 'idle';
        }
        break;
      }

      case 'heavy_charge': {
        this.vx *= Math.exp(-14 * dt);
        this.vz *= Math.exp(-14 * dt);
        this.heavyChargeTimer += dt;
        this.heavyChargeProgress = Math.min(1, this.heavyChargeTimer / CONFIG.player.heavyMaxChargeTime);
        if (enemyPos) {
          const dist = Math.hypot(enemyPos.x - this.x, enemyPos.z - this.z);
          if (lockedOn || dist <= CONFIG.player.softTargetRange + 1.2) {
            const targetAngle = Math.atan2(enemyPos.x - this.x, enemyPos.z - this.z);
            this.rotation = lerpAngle(this.rotation, targetAngle, 14 * dt);
          }
        }
        const released = !input.attackHeld || input.attackJustReleased;
        const maxCharged = this.heavyChargeTimer >= CONFIG.player.heavyMaxChargeTime;
        if (released || maxCharged) {
          const chargeFrac = this.heavyChargeProgress;
          const chargeBonus = 1 + chargeFrac * 0.25;
          this.heavyChargeProgress = 0;
          this.heavyChargeTimer = 0;
          this.heavyTriggeredOnHold = false;
          if (this.spendStamina(CONFIG.player.heavyAttack.staminaCost)) {
            const heavySpec: AttackSpec = {
              ...CONFIG.player.heavyAttack,
              damage: Math.round(CONFIG.player.heavyAttack.damage * chargeBonus),
              knockback: CONFIG.player.heavyAttack.knockback * (0.9 + chargeFrac * 0.25),
            };
            this.startAttack(heavySpec, input, enemyPos, lockedOn, events);
          } else {
            this.state = 'idle';
            events.onNoStamina?.();
          }
        }
        break;
      }

      case 'attack_windup': {
        const atk = this.currentAttack!;
        if (enemyPos && this.attackMagHasTarget) {
          this.attackMagTargetX = enemyPos.x;
          this.attackMagTargetZ = enemyPos.z;
          this.attackTurnTarget = Math.atan2(enemyPos.x - this.x, enemyPos.z - this.z);
        }
        if (this.attackHasTurnTarget) {
          this.rotation = lerpAngle(this.rotation, this.attackTurnTarget, 28 * dt);
        }
        this.applyAttackSlideVelocity(atk, 0.55, dt);
        if (this.stateTimer >= atk.windup) {
          this.enterState('attack_active', atk.active);
        }
        break;
      }

      case 'attack_active': {
        const atk = this.currentAttack!;
        if (enemyPos && this.attackMagHasTarget) {
          this.attackMagTargetX = enemyPos.x;
          this.attackMagTargetZ = enemyPos.z;
          this.attackTurnTarget = Math.atan2(enemyPos.x - this.x, enemyPos.z - this.z);
        }
        if (this.attackHasTurnTarget) {
          this.rotation = lerpAngle(this.rotation, this.attackTurnTarget, 22 * dt);
        }
        this.applyAttackSlideVelocity(atk, 1.0, dt);
        if (this.stateTimer >= atk.active) {
          this.attackMagRemaining = 0;
          this.enterState('attack_recovery', atk.recovery);
        }
        break;
      }

      case 'attack_recovery': {
        this.vx *= Math.exp(-16 * dt);
        this.vz *= Math.exp(-16 * dt);
        if (lockedOn && enemyPos) {
          const targetAngle = Math.atan2(enemyPos.x - this.x, enemyPos.z - this.z);
          this.rotation = lerpAngle(this.rotation, targetAngle, 12 * dt);
        }
        if (this.stateTimer >= this.stateDuration) {
          this.currentAttack = null;
          this.comboResetTimer = CONFIG.player.comboChainWindow;
          this.state = 'idle';
        }
        break;
      }

      case 'hitstun':
      case 'stagger': {
        this.vx *= Math.exp(-10 * dt);
        this.vz *= Math.exp(-10 * dt);
        if (this.stateTimer >= this.stateDuration) {
          this.state = 'idle';
        }
        break;
      }
    }

    const nextX = this.x + (this.vx + this.kbVx) * dt;
    const nextZ = this.z + (this.vz + this.kbVz) * dt;
    // Ledge-safe magnetism: never slide off the Outdoor Deck rim during an attack lunge!
    if (isOutdoorLedgeSafe && (this.state === 'attack_windup' || this.state === 'attack_active')) {
      const safeR = CONFIG.arena.radius - CONFIG.player.radius - 0.55;
      const curR = Math.hypot(this.x, this.z);
      const nextR = Math.hypot(nextX, nextZ);
      if (nextR > safeR && nextR > curR) {
        const clampR = Math.max(curR, safeR);
        const s = clampR / (nextR || 1);
        this.x = nextX * s;
        this.z = nextZ * s;
        this.attackMagRemaining = 0;
      } else {
        this.x = nextX;
        this.z = nextZ;
      }
    } else {
      this.x = nextX;
      this.z = nextZ;
    }
    resolveArenaCollision(this, CONFIG.player.radius);
  }

  private handleParryPress(now: number, enemyPos: Vec2 | null, events: PlayerEvents): void {
    const cfg = CONFIG.player.parry;
    this.parryPressTimestamps = this.parryPressTimestamps.filter((t) => now - t <= cfg.mashWindow);
    this.parryPressTimestamps.push(now);

    const tooSoonAfterWhiff = now - this.lastWhiffTime < cfg.whiffPenaltyWindow;
    const tooManyPresses = this.parryPressTimestamps.length >= cfg.mashMaxPresses;

    if (this.mashLockoutTimer > 0 || tooSoonAfterWhiff || tooManyPresses) {
      this.mashLockoutTimer = cfg.mashLockoutDuration;
      this.parryPressGameTime = -999;
      this.parryActiveConsumed = true;
      this.enterState('block', 1.0);
      events.onMashLockout?.();
      return;
    }

    this.parryPressGameTime = now;
    this.parryActiveConsumed = false;
    this.enterState('parry_active', cfg.activePoseDuration);

    if (enemyPos) {
      this.rotation = Math.atan2(enemyPos.x - this.x, enemyPos.z - this.z);
    }
    events.onParrySlap?.({ x: this.x, z: this.z }, this.rotation);
  }

  private applyAttackSlideVelocity(atk: AttackSpec, phaseWeight: number, dt: number): void {
    if (this.attackMagHasTarget) {
      const dx = this.attackMagTargetX - this.x;
      const dz = this.attackMagTargetZ - this.z;
      const dist = Math.hypot(dx, dz);
      // Hard stop at clean boxing contact distance so Goopy NEVER slides through enemies
      if (dist <= this.attackMagStopDist || this.attackMagRemaining <= 0.005) {
        this.attackMagRemaining = 0;
        this.vx = 0;
        this.vz = 0;
        return;
      }
      const nx = dx / dist;
      const nz = dz / dist;
      this.attackMagDirX = nx;
      this.attackMagDirZ = nz;
      const totalSwingTime = Math.max(0.08, atk.windup + atk.active * 0.85);
      const desiredSpeed = Math.min(11.5, Math.max(atk.lungeSpeed, (this.attackMagRemaining / totalSwingTime) * 1.45));
      const stepDist = Math.min(this.attackMagRemaining, dist - this.attackMagStopDist, desiredSpeed * phaseWeight * dt);
      const actualSpeed = dt > 1e-5 ? stepDist / dt : 0;
      this.attackMagRemaining = Math.max(0, this.attackMagRemaining - stepDist);
      this.vx = nx * actualSpeed;
      this.vz = nz * actualSpeed;
      return;
    }

    const fwdX = Math.sin(this.rotation);
    const fwdZ = Math.cos(this.rotation);
    this.vx = fwdX * atk.lungeSpeed * phaseWeight;
    this.vz = fwdZ * atk.lungeSpeed * phaseWeight;
  }

  private startAttack(
    spec: AttackSpec,
    input: PlayerInputFrame,
    enemyPos: PlayerTargetInfo | null,
    lockedOn: boolean,
    events: PlayerEvents,
  ): void {
    this.currentAttack = spec;
    this.hitDealtThisSwing = false;
    this.comboResetTimer = CONFIG.player.comboChainWindow;
    this.attackMagRemaining = 0;
    this.attackMagHasTarget = false;
    this.attackHasTurnTarget = false;

    const moveLen = Math.hypot(input.moveX, input.moveZ);
    const maxMagRange = spec.name === 'COUNTER' ? 5.6 : 5.2;
    if (enemyPos) {
      const dx = enemyPos.x - this.x;
      const dz = enemyPos.z - this.z;
      const dist = Math.hypot(dx, dz);
      if (lockedOn || dist <= maxMagRange || spec.name === 'COUNTER') {
        const desiredRot = Math.atan2(dx, dz);
        // Smoothly pivot partway immediately (45%) and finish turning during windup so crowd switching feels fluid
        this.attackTurnTarget = desiredRot;
        this.attackHasTurnTarget = true;
        this.rotation = lerpAngle(this.rotation, desiredRot, 0.48);

        const stopDist = CONFIG.player.radius + enemyPos.radius + 0.40;
        const gap = dist - stopDist;
        const maxSlide = spec.name === 'HAYMAKER' ? 1.50 : spec.name === 'COUNTER' ? 1.50 : 1.35;
        this.attackMagHasTarget = true;
        this.attackMagTargetX = enemyPos.x;
        this.attackMagTargetZ = enemyPos.z;
        this.attackMagStopDist = stopDist;
        this.attackMagRemaining = gap > 0.04 ? Math.min(gap, maxSlide) : 0;
        if (dist > 1e-4) {
          this.attackMagDirX = dx / dist;
          this.attackMagDirZ = dz / dist;
        }
      } else if (moveLen > 0.15) {
        this.attackTurnTarget = Math.atan2(input.moveX, input.moveZ);
        this.attackHasTurnTarget = true;
        this.rotation = lerpAngle(this.rotation, this.attackTurnTarget, 0.55);
      }
    } else if (moveLen > 0.15) {
      this.attackTurnTarget = Math.atan2(input.moveX, input.moveZ);
      this.attackHasTurnTarget = true;
      this.rotation = lerpAngle(this.rotation, this.attackTurnTarget, 0.55);
    }

    this.enterState('attack_windup', spec.windup);
    events.onSwing?.(spec, { x: this.x, z: this.z }, this.rotation);
  }

  private stepMovement(dt: number, input: PlayerInputFrame, maxSpeed: number, faceTarget: Vec2 | null = null): void {
    const len = Math.hypot(input.moveX, input.moveZ);
    const desiredVx = len > 0.08 ? (input.moveX / Math.max(1, len)) * maxSpeed : 0;
    const desiredVz = len > 0.08 ? (input.moveZ / Math.max(1, len)) * maxSpeed : 0;

    const blend = 1 - Math.exp(-CONFIG.player.acceleration * dt);
    this.vx += (desiredVx - this.vx) * blend;
    this.vz += (desiredVz - this.vz) * blend;

    if (faceTarget) {
      const targetAngle = Math.atan2(faceTarget.x - this.x, faceTarget.z - this.z);
      this.rotation = lerpAngle(this.rotation, targetAngle, CONFIG.player.turnSpeed * dt);
    } else if (len > 0.15) {
      const targetAngle = Math.atan2(input.moveX, input.moveZ);
      this.rotation = lerpAngle(this.rotation, targetAngle, CONFIG.player.turnSpeed * dt);
    }
  }

  public getVisualState(lockedOn: boolean): EntityVisualState {
    return {
      x: this.x,
      z: this.z,
      rotation: this.rotation,
      vx: this.vx,
      vz: this.vz,
      state: this.state,
      stateProgress: Math.min(1, this.stateTimer / this.stateDuration),
      attackHand: this.currentAttack?.hand ?? 'right',
      attackName: this.currentAttack?.name ?? '',
      isUnblockable: false,
      isCounterVulnerable: false,
      isParryLockedOut: this.mashLockoutTimer > 0,
      isInvulnerable: this.isInvulnerable(),
      isLockedOn: lockedOn,
      isHyperArmored: false,
      isExhausted: this.isExhausted(),
      spawnScale: 1,
      heavyChargeProgress: this.state === 'heavy_charge' ? this.heavyChargeProgress : 0,
    };
  }
}
