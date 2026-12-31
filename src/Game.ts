import * as THREE from 'three';
import { CONFIG } from './config';
import { CombatAudio } from './audio';
import { InputManager } from './input/InputManager';
import { PlayerController } from './combat/PlayerController';
import { EnemyAI } from './combat/EnemyAI';
import { isHitInArc, resolveEntitySeparation } from './combat/physics';
import { buildArena } from './visuals/Arena';
import { EnemyBrawlerRig, PlayerGoopyRig, type CharacterVisual } from './visuals/CharacterRig';
import { EffectsManager } from './visuals/Effects';

export class Game {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private audio = new CombatAudio();
  private input: InputManager;

  private player = new PlayerController();
  private enemy = new EnemyAI();

  private playerRig: CharacterVisual;
  private enemyRig: CharacterVisual;
  private effects: EffectsManager;

  // Time & feel state
  private rafId = 0;
  private lastPerfTime = 0;
  private gameTime = 0;
  private hitStopTimer = 0;
  private slowMoTimer = 0;
  private slowMoScale = 1;

  // Camera state
  private camTarget = new THREE.Vector3(0, 0, 0);
  private shakeAmp = 0;
  private zoomBoost = 0;

  // Stats
  private kills = 0;
  private perfectParries = 0;
  private streak = 0;

  // HUD elements
  private playerHpBar = document.getElementById('player-hp-fill')!;
  private playerGuardBar = document.getElementById('player-guard-fill')!;
  private enemyHpBar = document.getElementById('enemy-hp-fill')!;
  private enemyPostureBar = document.getElementById('enemy-posture-fill')!;
  private statKillsEl = document.getElementById('stat-kills')!;
  private statPerfectEl = document.getElementById('stat-perfect')!;
  private calloutEl = document.getElementById('callout')!;
  private deathOverlay = document.getElementById('death-overlay')!;
  private counterPrompt = document.getElementById('counter-prompt')!;
  private calloutTimeout: number | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.5, 100);

    buildArena(this.scene);

    this.playerRig = new PlayerGoopyRig(this.scene);
    this.enemyRig = new EnemyBrawlerRig(this.scene);
    this.effects = new EffectsManager(this.scene);

    this.input = new InputManager(canvas, () => this.audio.unlock());

    this.enemy.spawn({ x: this.player.x, z: this.player.z });

    // Bind UI buttons
    document.getElementById('btn-restart')?.addEventListener('click', () => {
      this.audio.unlock();
      this.restart();
    });

    const muteBtn = document.getElementById('btn-mute');
    muteBtn?.addEventListener('click', () => {
      this.audio.unlock();
      const next = !this.audio.isMuted();
      this.audio.setMuted(next);
      muteBtn.textContent = next ? '🔇' : '🔊';
    });

    window.addEventListener('resize', () => this.onResize());
  }

  public start(): void {
    this.lastPerfTime = performance.now();
    const tick = (now: number) => {
      this.rafId = requestAnimationFrame(tick);
      const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastPerfTime) / 1000));
      this.lastPerfTime = now;
      this.step(rawDt);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public restart(): void {
    this.player.reset();
    this.enemy.spawn({ x: this.player.x, z: this.player.z });
    this.hitStopTimer = 0;
    this.slowMoTimer = 0;
    this.slowMoScale = 1;
    this.shakeAmp = 0;
    this.zoomBoost = 0;
    this.streak = 0;
    this.deathOverlay.classList.add('hidden');
    this.showCallout('FIGHT!', '#e2e8f0');
  }

  private onResize(): void {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  private showCallout(text: string, color: string, big = false): void {
    this.calloutEl.textContent = text;
    this.calloutEl.style.color = color;
    this.calloutEl.classList.remove('show', 'big');
    void this.calloutEl.offsetWidth;
    this.calloutEl.classList.add('show');
    if (big) this.calloutEl.classList.add('big');

    if (this.calloutTimeout !== null) window.clearTimeout(this.calloutTimeout);
    this.calloutTimeout = window.setTimeout(() => {
      this.calloutEl.classList.remove('show', 'big');
    }, big ? 850 : 550);
  }

  private triggerHitStop(duration: number, shake: number): void {
    this.hitStopTimer = Math.max(this.hitStopTimer, duration);
    this.shakeAmp = Math.max(this.shakeAmp, shake);
  }

  private step(rawDt: number): void {
    if (this.input.consumeRestart()) {
      this.restart();
    }

    // Decay camera shake & zoom in real time even during hit-stop
    this.shakeAmp *= Math.exp(-CONFIG.camera.shakeDecay * rawDt);
    this.zoomBoost *= Math.exp(-5.5 * rawDt);

    // Hit-stop freeze frame (still renders shaky frozen frame for punchy feel!)
    if (this.hitStopTimer > 0) {
      this.hitStopTimer -= rawDt;
      this.updateCamera(rawDt);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    // Slow-motion scaling (e.g., Perfect Parry reward!)
    let timeScale = 1.0;
    if (this.slowMoTimer > 0) {
      this.slowMoTimer -= rawDt;
      timeScale = this.slowMoScale;
      if (this.slowMoTimer <= 0) {
        this.slowMoScale = 1.0;
      }
    }

    const dt = rawDt * timeScale;
    this.gameTime += dt;

    const frame = this.input.sampleFrame();
    const enemyAlive = !this.enemy.isDead();
    const enemyPos = enemyAlive ? { x: this.enemy.x, z: this.enemy.z } : null;

    // 1. Update Player
    this.player.update(
      dt,
      this.gameTime,
      frame,
      enemyPos,
      enemyAlive && this.enemy.isCounterVulnerable,
      {
        onSwing: (atk, pos, rot) => {
          const pitch =
            atk.name === 'COUNTER' ? 0.72 :
            atk.name === 'HAYMAKER' ? 0.8 :
            atk.name === 'HOOK' ? 0.95 : 1.18;
          this.audio.playWhoosh(pitch, atk.name === 'COUNTER' ? 0.3 : 0.2);
          const color =
            atk.name === 'COUNTER' ? 0xfde047 :
            atk.name === 'HAYMAKER' ? 0xfb923c :
            atk.name === 'HOOK' ? 0xffd166 : 0xffffff;
          this.effects.spawnPunchStreak(pos.x, 0.95, pos.z, rot, color, atk.name === 'COUNTER' ? 1.55 : atk.name === 'HAYMAKER' ? 1.3 : 0.95);
        },
        onDodge: (pos) => {
          this.audio.playDodge();
          this.effects.spawnImpactRing(pos.x, 0.1, pos.z, 0x94a3b8, 0.3, 1.15, 0.18);
        },
        onParrySlap: () => {
          this.audio.playWhoosh(1.45, 0.12);
        },
        onMashLockout: () => {
          this.audio.playMashLockout();
          this.showCallout('NO MASH!', '#94a3b8');
        },
      },
    );

    // 2. Update Enemy
    this.enemy.update(
      dt,
      { x: this.player.x, z: this.player.z },
      this.player.state !== 'dead',
      {
        onWindupStart: (step) => {
          if (step.unblockable) {
            this.audio.playUnblockableWarning();
            this.showCallout('DODGE!', '#f87171');
          }
        },
        onSwingActive: (step, pos, rot) => {
          this.audio.playWhoosh(step.unblockable ? 0.65 : 0.88, 0.24);
          this.effects.spawnPunchStreak(
            pos.x,
            1.1,
            pos.z,
            rot,
            step.unblockable ? 0xef4444 : 0xfde047,
            step.unblockable ? 1.45 : 1.1,
          );
        },
        onDeath: (pos) => {
          this.kills++;
          this.streak++;
          this.audio.playEnemyDeath();
          this.effects.spawnSparks(pos.x, 1.0, pos.z, 0x94a3b8, 20, 4, 12, 1.1);
          this.effects.spawnImpactRing(pos.x, 0.12, pos.z, 0x64748b, 0.4, 3.0, 0.35);
          this.showCallout('KO!', '#4ade80', true);
        },
      },
    );

    // 3. Separation between living entities
    if (this.player.state !== 'dead' && enemyAlive) {
      resolveEntitySeparation(this.player, CONFIG.player.radius, this.enemy, CONFIG.enemy.radius);
    }

    // 4. Hit resolution: Player -> Enemy
    if (
      this.player.state === 'attack_active' &&
      this.player.currentAttack &&
      !this.player.hitDealtThisSwing &&
      enemyAlive
    ) {
      const atk = this.player.currentAttack;
      if (isHitInArc(this.player, this.enemy, CONFIG.enemy.radius, atk.range, atk.arcRad)) {
        this.player.hitDealtThisSwing = true;

        const dx = this.enemy.x - this.player.x;
        const dz = this.enemy.z - this.player.z;
        const d = Math.hypot(dx, dz) || 1;
        const dir = { x: dx / d, z: dz / d };

        const strength =
          atk.name === 'COUNTER' ? 'counter' :
          atk.name === 'HAYMAKER' ? 'heavy' :
          atk.name === 'HOOK' ? 'finisher' : 'light';

        this.enemy.takeHit(
          atk.damage,
          atk.postureDamage ?? 20,
          dir,
          atk.knockback,
          strength === 'heavy' || strength === 'counter',
          {
            onDeath: (pos) => {
              this.kills++;
              this.streak++;
              this.audio.playEnemyDeath();
              this.effects.spawnSparks(pos.x, 1.0, pos.z, 0x94a3b8, 20, 4, 12, 1.1);
              this.effects.spawnImpactRing(pos.x, 0.12, pos.z, 0x64748b, 0.4, 3.0, 0.35);
              this.showCallout('KO!', '#4ade80', true);
            },
          },
        );

        this.enemyRig.triggerHitFlash();
        this.audio.playPunchHit(strength);

        const impactX = (this.player.x + this.enemy.x) * 0.5;
        const impactZ = (this.player.z + this.enemy.z) * 0.5;
        this.effects.spawnPunchImpact(impactX, impactZ, strength);

        if (strength === 'counter') {
          this.slowMoTimer = 0; // snap back to full speed on counter impact!
          this.slowMoScale = 1;
          this.triggerHitStop(CONFIG.feel.hitStopCounter, CONFIG.feel.shakeCounter);
          this.showCallout('COUNTER!', '#fde047', true);
        } else if (strength === 'heavy') {
          this.triggerHitStop(CONFIG.feel.hitStopHeavy, CONFIG.feel.shakeHeavy);
        } else if (strength === 'finisher') {
          this.triggerHitStop(CONFIG.feel.hitStopComboFinisher, CONFIG.feel.shakeComboFinisher);
        } else {
          this.triggerHitStop(CONFIG.feel.hitStopLight, CONFIG.feel.shakeLight);
        }
      }
    }

    // 5. Hit resolution: Enemy -> Player (Block / Parry / Perfect Parry / Dodge / Hit)
    if (
      this.enemy.state === 'attack_active' &&
      this.enemy.currentStep &&
      !this.enemy.hitDealtThisSwing &&
      this.player.state !== 'dead'
    ) {
      const step = this.enemy.currentStep;
      if (isHitInArc(this.enemy, this.player, CONFIG.player.radius, step.range, step.arcRad)) {
        const outcome = this.player.evaluateIncomingHit(this.gameTime, step.unblockable);

        if (outcome === 'dodged') {
          // Clean i-frame dodge! Mark hit as consumed so it doesn't hit on next frame
          this.enemy.hitDealtThisSwing = true;
          this.showCallout('EVADE', '#38bdf8');
        } else {
          this.enemy.hitDealtThisSwing = true;
          const dx = this.player.x - this.enemy.x;
          const dz = this.player.z - this.enemy.z;
          const d = Math.hypot(dx, dz) || 1;
          const toPlayer = { x: dx / d, z: dz / d };
          const toEnemy = { x: -dx / d, z: -dz / d };
          const midX = (this.player.x + this.enemy.x) * 0.5;
          const midZ = (this.player.z + this.enemy.z) * 0.5;

          if (outcome === 'perfect_parry') {
            this.perfectParries++;
            this.player.onSuccessfulParry(true);
            this.enemy.onParried(true, toEnemy);
            this.audio.playPerfectParry();
            this.effects.spawnPerfectParryBurst(midX, midZ);
            this.triggerHitStop(CONFIG.feel.hitStopPerfectParry, CONFIG.feel.shakePerfectParry);
            this.slowMoScale = CONFIG.feel.perfectParrySlowMoScale;
            this.slowMoTimer = CONFIG.feel.perfectParrySlowMoDuration;
            this.zoomBoost = CONFIG.camera.perfectParryZoom;
            this.showCallout('PERFECT PARRY!', '#fde047', true);
          } else if (outcome === 'parry') {
            this.player.onSuccessfulParry(false);
            this.enemy.onParried(false, toEnemy);
            this.audio.playParry();
            this.effects.spawnParryBurst(midX, midZ);
            this.triggerHitStop(CONFIG.feel.hitStopParry, CONFIG.feel.shakeParry);
            this.showCallout('PARRY', '#7dd3fc');
          } else if (outcome === 'block') {
            const broke = this.player.onBlockHit(toPlayer);
            this.audio.playBlock();
            this.effects.spawnSparks(midX, 0.95, midZ, 0x93c5fd, 7, 3, 7, 0.8);
            this.triggerHitStop(CONFIG.feel.hitStopBlock, CONFIG.feel.shakeBlock);
            if (broke) {
              this.showCallout('GUARD BREAK!', '#f87171', true);
            } else {
              this.showCallout('BLOCK', '#94a3b8');
            }
          } else {
            // Player took the hit!
            this.player.takeDamage(step.damage, toPlayer, step.knockback);
            this.playerRig.triggerHitFlash();
            this.audio.playPunchHit(step.unblockable ? 'heavy' : 'finisher');
            this.effects.spawnPunchImpact(midX, midZ, step.unblockable ? 'heavy' : 'light');
            this.triggerHitStop(CONFIG.feel.hitStopPlayerHit, CONFIG.feel.shakePlayerHit);
            if (this.player.isDead()) {
              this.deathOverlay.classList.remove('hidden');
            }
          }
        }
      }
    }

    // 6. Auto-respawn enemy for continuous practice
    if (this.enemy.readyToRespawn() && this.player.state !== 'dead') {
      this.enemy.spawn({ x: this.player.x, z: this.player.z });
      // Small heal on fresh opponent so practice flows smoothly
      this.player.hp = Math.min(CONFIG.player.maxHp, this.player.hp + 25);
    }

    // 7. Update visuals & effects
    this.playerRig.update(this.player.getVisualState(), dt);
    this.enemyRig.update(this.enemy.getVisualState(), dt);
    this.effects.update(dt);

    // 8. Update camera & HUD
    this.updateCamera(rawDt);
    this.updateHUD();
    this.renderer.render(this.scene, this.camera);
  }

  private updateCamera(rawDt: number): void {
    // Smoothly track midpoint biased heavily toward player
    let targetX = this.player.x;
    let targetZ = this.player.z;
    if (!this.enemy.isDead()) {
      targetX = this.player.x * 0.78 + this.enemy.x * 0.22;
      targetZ = this.player.z * 0.78 + this.enemy.z * 0.22;
    }

    const blend = 1 - Math.exp(-CONFIG.camera.followDamping * rawDt);
    this.camTarget.x += (targetX - this.camTarget.x) * blend;
    this.camTarget.z += (targetZ - this.camTarget.z) * blend;

    const shakeX = (Math.random() * 2 - 1) * this.shakeAmp;
    const shakeY = (Math.random() * 2 - 1) * this.shakeAmp * 0.65;
    const shakeZ = (Math.random() * 2 - 1) * this.shakeAmp;

    const dist = CONFIG.camera.distance - this.zoomBoost;
    const height = CONFIG.camera.height - this.zoomBoost * 1.1;

    this.camera.position.set(
      this.camTarget.x + shakeX,
      height + shakeY,
      this.camTarget.z + dist + shakeZ,
    );
    this.camera.lookAt(this.camTarget.x, 0.8, this.camTarget.z);
  }

  private updateHUD(): void {
    this.playerHpBar.style.width = `${(this.player.hp / CONFIG.player.maxHp) * 100}%`;
    this.playerGuardBar.style.width = `${(this.player.guard / CONFIG.player.maxGuard) * 100}%`;

    const enemyHpPct = this.enemy.isDead() ? 0 : (this.enemy.hp / CONFIG.enemy.maxHp) * 100;
    const enemyPosturePct = this.enemy.isDead() ? 0 : (this.enemy.posture / CONFIG.enemy.maxPosture) * 100;
    this.enemyHpBar.style.width = `${enemyHpPct}%`;
    this.enemyPostureBar.style.width = `${enemyPosturePct}%`;

    this.statKillsEl.textContent = String(this.kills);
    this.statPerfectEl.textContent = String(this.perfectParries);

    if (!this.enemy.isDead() && this.enemy.isCounterVulnerable && this.player.state !== 'dead') {
      this.counterPrompt.classList.remove('hidden');
    } else {
      this.counterPrompt.classList.add('hidden');
    }
  }
}
