import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

const gltfCache = new Map<string, Promise<GLTF>>();
const sharedLoader = new GLTFLoader();

function loadCachedGltf(url: string): Promise<GLTF> {
  let p = gltfCache.get(url);
  if (!p) {
    p = new Promise<GLTF>((resolve, reject) => {
      sharedLoader.load(url, resolve, undefined, reject);
    });
    gltfCache.set(url, p);
  }
  return p;
}
import type { HandSide } from '../config';
import type { CombatState, EntityVisualState, VisualEvent } from '../combat/types';
import type { CharacterVisual } from './CharacterRig';

export interface GltfCharacterOptions {
  url: string;
  role: 'player' | 'enemy';
  modelScale: number;
  fallback: CharacterVisual;
}

export class GltfCharacterVisual implements CharacterVisual {
  public readonly root = new THREE.Group();

  private scene: THREE.Scene;
  private role: 'player' | 'enemy';
  private modelScale: number;
  private fallback: CharacterVisual;
  private loaded = false;

  private modelGroup = new THREE.Group();
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private currentClip = '';
  private currentAction: THREE.AnimationAction | null = null;

  private bodyMaterials: THREE.MeshStandardMaterial[] = [];
  private leftSocket: THREE.Object3D | null = null;
  private rightSocket: THREE.Object3D | null = null;

  private shadowBlob: THREE.Mesh;
  private lockRingGroup = new THREE.Group();
  private staggerStarsGroup = new THREE.Group();
  private unblockableRing: THREE.Mesh;
  private guardArc: THREE.Mesh;
  private guardArcMat: THREE.MeshBasicMaterial;

  private hitFlashTimer = 0;
  private animTime = 0;
  private oneShotTimer = 0;
  private prevState: CombatState = 'idle';
  private prevAttackName: string | null = null;
  private prevStateProgress = 0;
  private blockHoldDelay = 0;

  constructor(scene: THREE.Scene, opts: GltfCharacterOptions) {
    this.scene = scene;
    this.role = opts.role;
    this.modelScale = opts.modelScale;
    this.fallback = opts.fallback;

    const shadowGeo = new THREE.CircleGeometry(opts.role === 'enemy' ? 0.86 : 0.72, 24);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    this.shadowBlob = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowBlob.rotation.x = -Math.PI / 2;
    this.shadowBlob.position.y = 0.018;
    this.root.add(this.shadowBlob);

    const lockOuter = new THREE.Mesh(
      new THREE.RingGeometry(0.96, 1.18, 32),
      new THREE.MeshBasicMaterial({ color: 0x11151c, side: THREE.DoubleSide, depthWrite: false }),
    );
    lockOuter.rotation.x = -Math.PI / 2;
    const lockInner = new THREE.Mesh(
      new THREE.RingGeometry(1.01, 1.13, 32),
      new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide, depthWrite: false }),
    );
    lockInner.rotation.x = -Math.PI / 2;
    lockInner.position.y = 0.005;
    this.lockRingGroup.add(lockOuter, lockInner);

    const tickGeo = new THREE.BoxGeometry(0.18, 0.03, 0.32);
    const tickMat = new THREE.MeshBasicMaterial({ color: 0xef233c });
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const tick = new THREE.Mesh(tickGeo, tickMat);
      tick.position.set(Math.cos(a) * 1.16, 0.02, Math.sin(a) * 1.16);
      tick.rotation.y = -a + Math.PI / 2;
      this.lockRingGroup.add(tick);
    }
    this.lockRingGroup.position.y = 0.03;
    this.lockRingGroup.visible = false;
    this.root.add(this.lockRingGroup);

    this.unblockableRing = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.25, 28),
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      }),
    );
    this.unblockableRing.rotation.x = -Math.PI / 2;
    this.unblockableRing.position.y = 0.035;
    this.unblockableRing.visible = false;
    this.root.add(this.unblockableRing);

    const starShape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 0.22 : 0.095;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    starShape.closePath();
    const starGeo = new THREE.ShapeGeometry(starShape);
    const starMat = new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide });
    const starInkMat = new THREE.MeshBasicMaterial({ color: 0x11151c, side: THREE.DoubleSide });
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      const sg = new THREE.Group();
      sg.position.set(Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62);
      const ink = new THREE.Mesh(starGeo, starInkMat);
      ink.scale.setScalar(1.25);
      const front = new THREE.Mesh(starGeo, starMat);
      front.position.z = 0.01;
      sg.add(ink, front);
      this.staggerStarsGroup.add(sg);
    }
    this.staggerStarsGroup.position.y = opts.role === 'enemy' ? 2.15 : 1.65;
    this.staggerStarsGroup.visible = false;
    this.root.add(this.staggerStarsGroup);

    this.guardArcMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.guardArc = new THREE.Mesh(
      new THREE.RingGeometry(0.68, 0.92, 22, 1, -Math.PI * 0.36, Math.PI * 0.72),
      this.guardArcMat,
    );
    this.guardArc.position.set(0, 0.92, 0.45);
    this.guardArc.rotation.x = -Math.PI / 2;
    this.guardArc.visible = false;
    this.root.add(this.guardArc);

    this.root.add(this.modelGroup);
    this.scene.add(this.root);

    this.loadModel(opts.url);
  }

  public isLoaded(): boolean {
    return this.loaded;
  }

  public getClipNames(): string[] {
    return Array.from(this.actions.keys());
  }

  private loadModel(url: string): void {
    loadCachedGltf(url)
      .then((gltf) => {
        const model = cloneSkinned(gltf.scene) as THREE.Group;
        model.scale.setScalar(this.modelScale);

        const studioJunk: THREE.Object3D[] = [];
        model.traverse((obj) => {
          const lowerName = obj.name.toLowerCase();
          if (
            lowerName.includes('studio_') ||
            lowerName === 'studio' ||
            lowerName.includes('backdrop') ||
            lowerName.includes('groundplane') ||
            (obj as THREE.Light).isLight ||
            (obj as THREE.Camera).isCamera
          ) {
            studioJunk.push(obj);
            return;
          }
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            const isOutline = m.name.toLowerCase().includes('outline');
            m.castShadow = !isOutline;
            m.receiveShadow = !isOutline;

            // Clone non-outline materials per instance so hit-flash & unblockable glow stay independent per enemy!
            if (!isOutline) {
              if (Array.isArray(m.material)) {
                m.material = m.material.map((mat) => {
                  const c = mat.clone();
                  if ((c as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
                    const sm = c as THREE.MeshStandardMaterial;
                    sm.emissive = sm.emissive || new THREE.Color(0x000000);
                    this.bodyMaterials.push(sm);
                  }
                  return c;
                });
              } else if (m.material) {
                const c = m.material.clone();
                m.material = c;
                if ((c as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
                  const sm = c as THREE.MeshStandardMaterial;
                  sm.emissive = sm.emissive || new THREE.Color(0x000000);
                  this.bodyMaterials.push(sm);
                }
              }
            }
          }
          if (obj.name === 'hand_socket.L' || obj.name === 'hand_socketL') this.leftSocket = obj;
          if (obj.name === 'hand_socket.R' || obj.name === 'hand_socketR') this.rightSocket = obj;
        });

        for (const junk of studioJunk) {
          junk.removeFromParent();
        }
        this.modelGroup.add(model);
        this.mixer = new THREE.AnimationMixer(model);

        for (const clip of gltf.animations) {
          const action = this.mixer.clipAction(clip);
          this.actions.set(clip.name, action);
        }

        this.playClip('Idle', { loop: true, fade: 0.0 });
        this.mixer.update(0);
        this.fallback.root.visible = false;
        this.loaded = true;
      })
      .catch((err) => {
        console.warn('[GltfCharacterVisual] Failed to load ' + url + ', using fallback rig:', err);
      });
  }

  public triggerHitFlash(): void {
    this.hitFlashTimer = 0.12;
    if (!this.loaded) this.fallback.triggerHitFlash();
  }

  public triggerEvent(event: VisualEvent): void {
    if (!this.loaded) return;
    if (this.role === 'player') {
      if (event === 'perfect_parry') {
        this.oneShotTimer = 0.36;
        this.playClip('Perfect_Parry', { loop: false, fade: 0.03, timeScale: 1.0, forceRestart: true });
      } else if (event === 'parry') {
        this.oneShotTimer = 0.26;
        this.playClip('Parry', { loop: false, fade: 0.03, timeScale: 1.0, forceRestart: true });
      } else if (event === 'block_hit') {
        this.oneShotTimer = 0.20;
        this.playClip('Block_Hit', { loop: false, fade: 0.03, timeScale: 1.0, forceRestart: true });
      } else if (event === 'victory') {
        this.oneShotTimer = 0.90;
        this.playClip('Victory', { loop: false, fade: 0.06, timeScale: 1.0, forceRestart: true });
      }
    } else {
      if (event === 'deflect_shove') {
        this.oneShotTimer = 0.32;
        this.playClip('Deflect_Shove', { loop: false, fade: 0.04, forceRestart: true });
      } else if (event === 'parried') {
        this.oneShotTimer = 0.75;
        this.playClip('Parried', { loop: false, fade: 0.05, forceRestart: true });
      }
    }
  }

  private playClip(
    name: string,
    opts: { loop?: boolean; fade?: number; timeScale?: number; clamp?: boolean; forceRestart?: boolean } = {},
  ): void {
    const action = this.actions.get(name);
    if (!action) return;

    const loop = opts.loop ?? true;
    const fade = opts.fade ?? 0.09;
    const timeScale = opts.timeScale ?? 1.0;

    if (this.currentClip === name && !opts.forceRestart) {
      action.timeScale = timeScale;
      return;
    }

    action.reset();
    action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    action.clampWhenFinished = opts.clamp ?? !loop;
    action.timeScale = timeScale;
    action.enabled = true;

    if (this.currentAction && this.currentAction !== action && fade > 0) {
      action.crossFadeFrom(this.currentAction, fade, false);
    }
    action.play();

    this.currentAction = action;
    this.currentClip = name;
  }

  private selectPlayerClip(state: EntityVisualState, dt: number): void {
    if (state.state === 'dead') {
      this.oneShotTimer = 0;
      this.playClip('Death', { loop: false, fade: 0.05, clamp: true });
      return;
    }

    if (
      this.oneShotTimer > 0 &&
      (state.state === 'attack_windup' ||
        state.state === 'attack_active' ||
        state.state === 'dodge' ||
        state.state === 'hitstun' ||
        state.state === 'stagger')
    ) {
      this.oneShotTimer = 0;
    }

    if (this.oneShotTimer > 0) {
      this.oneShotTimer -= dt;
      return;
    }

    if (state.state === 'stagger') {
      this.playClip('Stagger', { loop: true, fade: 0.06 });
      return;
    }

    if (state.state === 'hitstun') {
      this.playClip('Hit_React', {
        loop: false,
        fade: 0.03,
        timeScale: 1.0,
        forceRestart: this.prevState !== 'hitstun' || state.stateProgress < this.prevStateProgress,
      });
      return;
    }

    if (state.state === 'dodge') {
      // 10f (0.333s) clip scaled to match 0.27s dodge duration cleanly
      this.playClip('Dodge_Roll', {
        loop: false,
        fade: 0.03,
        timeScale: 1.22,
        forceRestart: this.prevState !== 'dodge' || state.stateProgress < this.prevStateProgress,
      });
      return;
    }

    if (state.state === 'parry_active') {
      this.playClip('Parry', {
        loop: false,
        fade: 0.03,
        timeScale: 1.0,
        forceRestart: this.prevState !== 'parry_active',
      });
      return;
    }

    if (state.state === 'block') {
      if (this.prevState !== 'block') {
        this.blockHoldDelay = 0.15;
        this.playClip('Block_Start', { loop: false, fade: 0.04, clamp: true });
      } else {
        this.blockHoldDelay -= dt;
        if (this.blockHoldDelay <= 0) {
          this.playClip('Block_Hold', { loop: true, fade: 0.07 });
        }
      }
      return;
    }

    const isAttacking =
      state.state === 'attack_windup' ||
      state.state === 'attack_active' ||
      state.state === 'attack_recovery';
    const wasAttacking =
      this.prevState === 'attack_windup' ||
      this.prevState === 'attack_active' ||
      this.prevState === 'attack_recovery';

    if (isAttacking) {
      const name = state.attackName ?? 'JAB';
      const newAttack =
        !wasAttacking ||
        name !== this.prevAttackName ||
        (state.state === 'attack_windup' && this.prevState !== 'attack_windup');

      if (name === 'HAYMAKER') {
        if (state.state === 'attack_windup') {
          this.playClip('Heavy_Charge', { loop: true, fade: 0.05, timeScale: 1.0 });
        } else {
          this.playClip('Heavy_Release', {
            loop: false,
            fade: 0.03,
            timeScale: 1.0,
            forceRestart: this.prevState === 'attack_windup' || newAttack,
          });
        }
      } else if (name === 'COUNTER') {
        this.playClip('Counter_Finisher', { loop: false, fade: 0.03, timeScale: 1.0, forceRestart: newAttack });
      } else if (name === 'HOOK') {
        this.playClip('Hook', { loop: false, fade: 0.04, timeScale: 1.0, forceRestart: newAttack });
      } else if (name === 'CROSS') {
        this.playClip('Cross', { loop: false, fade: 0.03, timeScale: 1.0, forceRestart: newAttack });
      } else {
        this.playClip('Jab', { loop: false, fade: 0.03, timeScale: 1.0, forceRestart: newAttack });
      }
      return;
    }

    if (state.state === 'move') {
      const speed = Math.hypot(state.vx, state.vz);
      if (state.isLockedOn && speed > 0.35) {
        const fwdX = Math.sin(state.rotation);
        const fwdZ = Math.cos(state.rotation);
        const rightX = Math.cos(state.rotation);
        const rightZ = -Math.sin(state.rotation);
        const fwd = state.vx * fwdX + state.vz * fwdZ;
        const side = state.vx * rightX + state.vz * rightZ;
        const strafeRate = THREE.MathUtils.clamp(speed / 6.2, 0.65, 1.35);
        if (Math.abs(side) > Math.abs(fwd) * 0.85) {
          this.playClip(side > 0 ? 'Strafe_R' : 'Strafe_L', { loop: true, fade: 0.11, timeScale: strafeRate });
          return;
        }
        if (fwd < -0.5) {
          this.playClip('Strafe_Back', { loop: true, fade: 0.11, timeScale: strafeRate });
          return;
        }
      }
      if (speed > 4.6) {
        const runRate = THREE.MathUtils.clamp(speed / 7.4, 0.72, 1.35);
        this.playClip('Run', { loop: true, fade: 0.11, timeScale: runRate });
      } else {
        const walkRate = THREE.MathUtils.clamp(speed / 4.2, 0.55, 1.30);
        this.playClip('Walk', { loop: true, fade: 0.12, timeScale: walkRate });
      }
      return;
    }

    if (state.isExhausted) {
      this.playClip('Exhausted', { loop: true, fade: 0.12 });
    } else {
      this.playClip('Idle', { loop: true, fade: 0.12 });
    }
  }

  private selectEnemyClip(state: EntityVisualState, dt: number): void {
    if (state.state === 'dead') {
      this.oneShotTimer = 0;
      this.playClip('Death', { loop: false, fade: 0.08, clamp: true });
      return;
    }

    if (this.oneShotTimer > 0) {
      this.oneShotTimer -= dt;
      return;
    }

    if (state.state === 'stagger') {
      this.playClip('Stagger', { loop: true, fade: 0.08 });
      return;
    }

    if (state.state === 'hitstun') {
      this.playClip('Hit_React', { loop: false, fade: 0.04, forceRestart: this.prevState !== 'hitstun' });
      return;
    }

    if (state.state === 'hop_back') {
      const hopClip = this.actions.has('Hop_Back') ? 'Hop_Back' : 'Walk';
      this.playClip(hopClip, {
        loop: false,
        fade: 0.04,
        clamp: true,
        forceRestart: this.prevState !== 'hop_back',
      });
      return;
    }

    if (state.state === 'block') {
      this.playClip('Block', { loop: true, fade: 0.07 });
      return;
    }

    if (state.state === 'attack_windup') {
      const newStep =
        this.prevState !== 'attack_windup' ||
        state.attackName !== this.prevAttackName ||
        state.stateProgress < this.prevStateProgress;

      if (state.windupClip && this.actions.has(state.windupClip)) {
        const fastFollowup = (state.attackStepIndex ?? 0) > 0 && !state.isFeint;
        this.playClip(state.windupClip, {
          loop: false,
          fade: 0.05,
          clamp: true,
          timeScale: fastFollowup ? 1.45 : 1.0,
          forceRestart: newStep,
        });
      } else if (state.isUnblockable) {
        this.playClip('Unblockable_Windup', {
          loop: false,
          fade: 0.06,
          clamp: true,
          forceRestart: newStep,
        });
      } else {
        const clip = state.attackHand === 'left' ? 'Windup_Slow_L' : 'Windup_Slow_R';
        const fastFollowup = (state.attackStepIndex ?? 0) > 0;
        this.playClip(clip, {
          loop: false,
          fade: 0.06,
          clamp: true,
          timeScale: fastFollowup ? 2.0 : 1.05,
          forceRestart: newStep,
        });
      }
      return;
    }

    if (state.state === 'attack_active' || state.state === 'attack_recovery') {
      const enteredStrike = this.prevState === 'attack_windup';
      if (state.strikeClip && this.actions.has(state.strikeClip)) {
        this.playClip(state.strikeClip, {
          loop: false,
          fade: 0.03,
          clamp: true,
          forceRestart: enteredStrike,
        });
      } else if (state.isUnblockable) {
        this.playClip('Unblockable_Smash', {
          loop: false,
          fade: 0.04,
          clamp: true,
          forceRestart: enteredStrike,
        });
      } else {
        const fastFollowup = (state.attackStepIndex ?? 0) > 0;
        const clip = fastFollowup
          ? state.attackHand === 'left' ? 'Swing_Fast_L' : 'Swing_Fast_R'
          : state.attackHand === 'left' ? 'Swing_L' : 'Swing_R';
        this.playClip(clip, {
          loop: false,
          fade: 0.04,
          clamp: true,
          forceRestart: enteredStrike,
        });
      }
      return;
    }

    if (state.state === 'move') {
      const speed = Math.hypot(state.vx, state.vz);
      if (speed > 0.3) {
        const fwdX = Math.sin(state.rotation);
        const fwdZ = Math.cos(state.rotation);
        const rightX = Math.cos(state.rotation);
        const rightZ = -Math.sin(state.rotation);
        const fwd = state.vx * fwdX + state.vz * fwdZ;
        const side = state.vx * rightX + state.vz * rightZ;
        if (Math.abs(side) > Math.abs(fwd) * 0.9) {
          this.playClip(side > 0 ? 'Strafe_R' : 'Strafe_L', { loop: true, fade: 0.1 });
          return;
        }
      }
      this.playClip('Walk', { loop: true, fade: 0.1 });
      return;
    }

    this.playClip('Idle', { loop: true, fade: 0.12 });
  }

  public update(state: EntityVisualState, dt: number): void {
    this.animTime += dt;

    if (!this.loaded) {
      this.fallback.update(state, dt);
      return;
    }

    this.root.position.set(state.x, 0, state.z);
    this.root.rotation.y = state.rotation;
    this.root.scale.setScalar(Math.max(0.01, state.spawnScale));

    if (this.role === 'player') {
      this.selectPlayerClip(state, dt);
    } else {
      this.selectEnemyClip(state, dt);
    }
    this.prevState = state.state;
    this.prevAttackName = state.attackName;
    this.prevStateProgress = state.stateProgress;

    if (this.mixer) {
      this.mixer.update(dt);
    }

    let sx = 1;
    let sy = 1;
    let sz = 1;
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= dt;
      const t = Math.max(0, this.hitFlashTimer / 0.12);
      const bump = this.role === 'player' ? 0.05 * t : 0.10 * t;
      sx = 1 + bump;
      sy = 1 - bump;
      sz = 1 + bump;
    } else if (this.role === 'enemy' && state.state === 'attack_active') {
      sx = 0.95;
      sy = 0.96;
      sz = 1.1;
    }
    this.modelGroup.scale.set(sx, sy, sz);

    const isEnemyWindup = this.role === 'enemy' && state.state === 'attack_windup';
    const isEnemyUnblockable =
      this.role === 'enemy' &&
      state.isUnblockable &&
      (state.state === 'attack_windup' || state.state === 'attack_active');
    const isEnemyParryableWindup = isEnemyWindup && !state.isUnblockable;
    // Sharp early flash during wind-up that stays crisp and readable even on Zip Goop's 0.20s flurry wind-ups
    const windupPop = isEnemyParryableWindup ? Math.max(0, 1 - state.stateProgress * 1.35) : 0;

    const emissiveHex =
      this.hitFlashTimer > 0 ? 0xffffff :
      isEnemyUnblockable ? 0xdc2626 :
      state.isCounterVulnerable ? 0xca8a04 :
      isEnemyParryableWindup ? (state.isFeint ? 0xfef08a : 0xfacc15) :
      state.isHyperArmored ? 0xd97706 :
      0x000000;

    const emissiveIntensity =
      this.hitFlashTimer > 0 ? 0.85 :
      isEnemyUnblockable
        ? 0.38 + Math.abs(Math.sin(this.animTime * 22)) * 0.45 :
      state.isCounterVulnerable ? 0.22 + Math.abs(Math.sin(this.animTime * 12)) * 0.22 :
      isEnemyParryableWindup
        ? (state.isFeint ? 0.22 + windupPop * 0.32 : 0.26 + windupPop * 0.46) :
      state.isHyperArmored ? 0.22 :
      0.0;

    for (const m of this.bodyMaterials) {
      m.emissive.setHex(emissiveHex);
      m.emissiveIntensity = emissiveIntensity;
    }

    this.lockRingGroup.visible = this.role === 'enemy' && state.isLockedOn && state.state !== 'dead';
    if (this.lockRingGroup.visible) {
      this.lockRingGroup.rotation.y += dt * 1.9;
      const pulse = 1 + Math.sin(this.animTime * 8) * 0.05;
      this.lockRingGroup.scale.setScalar(pulse);
    }

    this.unblockableRing.visible =
      this.role === 'enemy' && state.isUnblockable && state.state === 'attack_windup';
    if (this.unblockableRing.visible) {
      const sizeScale = this.modelScale / 1.38;
      const p = (0.85 + Math.abs(Math.sin(this.animTime * 20)) * 0.32) * sizeScale;
      this.unblockableRing.scale.setScalar(p);
    }

    const showStars =
      (this.role === 'enemy' && (state.isCounterVulnerable || state.state === 'stagger')) ||
      (this.role === 'player' && state.state === 'stagger');
    this.staggerStarsGroup.visible = showStars && state.state !== 'dead';
    if (this.staggerStarsGroup.visible) {
      this.staggerStarsGroup.rotation.y += dt * 4.2;
      for (const child of this.staggerStarsGroup.children) {
        child.rotation.y = -this.staggerStarsGroup.rotation.y - this.root.rotation.y;
      }
    }

    if (state.state === 'block' || state.state === 'parry_active') {
      this.guardArc.visible = true;
      this.guardArcMat.color.setHex(
        state.state === 'parry_active' ? 0x38bdf8 : this.role === 'enemy' ? 0xa855f7 : 0x60a5fa,
      );
      this.guardArcMat.opacity = state.state === 'parry_active' ? 0.72 : 0.42;
    } else {
      this.guardArc.visible = false;
    }

    this.shadowBlob.visible = state.state !== 'dead' || state.stateProgress < 0.9;
  }

  public getFistWorldPos(hand: HandSide, out: THREE.Vector3): THREE.Vector3 {
    if (!this.loaded) return this.fallback.getFistWorldPos(hand, out);
    const sock = hand === 'left' ? this.leftSocket : this.rightSocket;
    if (sock) return sock.getWorldPosition(out);
    return out.set(this.root.position.x, 1.0, this.root.position.z);
  }

  public dispose(): void {
    this.fallback.dispose();
    this.scene.remove(this.root);
  }
}
