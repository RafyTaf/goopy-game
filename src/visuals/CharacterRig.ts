import * as THREE from 'three';
import type { HandSide } from '../config';
import type { EntityVisualState, VisualEvent } from '../combat/types';

/**
 * Decoupled visual interface.
 * When Raphael's Blender model (glTF) is ready, implement this same interface
 * using Three.js GLTFLoader + AnimationMixer and swap it in without touching
 * combat logic or input code.
 */
export interface CharacterVisual {
  readonly root: THREE.Group;
  update(state: EntityVisualState, dt: number): void;
  triggerHitFlash(): void;
  triggerEvent?(event: VisualEvent): void;
  getFistWorldPos(hand: HandSide, out: THREE.Vector3): THREE.Vector3;
  dispose(): void;
}

// ============================================================================
// PLAYER RIG: Round red ball-shaped guy with stick arms, small fists, stubby legs
// ============================================================================
export class PlayerGoopyRig implements CharacterVisual {
  public readonly root = new THREE.Group();

  private bodyPivot = new THREE.Group();
  private bodyMesh: THREE.Mesh;
  private bodyMat: THREE.MeshStandardMaterial;

  private leftArmPivot = new THREE.Group();
  private rightArmPivot = new THREE.Group();
  private leftFist: THREE.Mesh;
  private rightFist: THREE.Mesh;
  private fistMat: THREE.MeshStandardMaterial;

  private leftLegPivot = new THREE.Group();
  private rightLegPivot = new THREE.Group();

  private guardArc: THREE.Mesh;
  private guardArcMat: THREE.MeshBasicMaterial;
  private shadowBlob: THREE.Mesh;

  private hitFlashTimer = 0;
  private animTime = 0;

  constructor(scene: THREE.Scene) {
    // Ground contact shadow
    const shadowGeo = new THREE.CircleGeometry(0.68, 24);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.shadowBlob = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowBlob.rotation.x = -Math.PI / 2;
    this.shadowBlob.position.y = 0.02;
    this.root.add(this.shadowBlob);

    this.bodyPivot.position.y = 0.88;
    this.root.add(this.bodyPivot);

    // Round red ball body
    this.bodyMat = new THREE.MeshStandardMaterial({
      color: 0xe63946,
      roughness: 0.32,
      metalness: 0.08,
      emissive: new THREE.Color(0x000000),
    });
    const bodyGeo = new THREE.SphereGeometry(0.56, 24, 20);
    this.bodyMesh = new THREE.Mesh(bodyGeo, this.bodyMat);
    this.bodyMesh.castShadow = true;
    this.bodyMesh.receiveShadow = true;
    this.bodyPivot.add(this.bodyMesh);

    // Simple readable eyes on front (+Z) so facing is unmistakable
    const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 });
    const pupilMat = new THREE.MeshStandardMaterial({ color: 0x11151c, roughness: 0.2 });
    const eyeGeo = new THREE.SphereGeometry(0.105, 12, 10);
    const pupilGeo = new THREE.SphereGeometry(0.055, 10, 8);

    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, eyeWhiteMat);
      eye.position.set(side * 0.17, 0.14, 0.49);
      this.bodyPivot.add(eye);

      const pupil = new THREE.Mesh(pupilGeo, pupilMat);
      pupil.position.set(side * 0.17, 0.14, 0.57);
      this.bodyPivot.add(pupil);
    }

    // Stick arms + small fists
    const stickMat = new THREE.MeshStandardMaterial({ color: 0x2b2d42, roughness: 0.65 });
    this.fistMat = new THREE.MeshStandardMaterial({
      color: 0xff4d5a,
      roughness: 0.35,
      metalness: 0.08,
      emissive: new THREE.Color(0x000000),
    });

    const armStickGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.52, 8);
    armStickGeo.rotateX(Math.PI / 2);
    const fistGeo = new THREE.SphereGeometry(0.16, 14, 12);

    // Left arm (+X is left when facing +Z)
    this.leftArmPivot.position.set(0.52, 0.02, 0.08);
    const lStick = new THREE.Mesh(armStickGeo, stickMat);
    lStick.position.z = 0.24;
    lStick.castShadow = true;
    this.leftArmPivot.add(lStick);
    this.leftFist = new THREE.Mesh(fistGeo, this.fistMat);
    this.leftFist.position.set(0, 0, 0.52);
    this.leftFist.castShadow = true;
    this.leftArmPivot.add(this.leftFist);
    this.bodyPivot.add(this.leftArmPivot);

    // Right arm (-X is right when facing +Z)
    this.rightArmPivot.position.set(-0.52, 0.02, 0.08);
    const rStick = new THREE.Mesh(armStickGeo, stickMat);
    rStick.position.z = 0.24;
    rStick.castShadow = true;
    this.rightArmPivot.add(rStick);
    this.rightFist = new THREE.Mesh(fistGeo, this.fistMat);
    this.rightFist.position.set(0, 0, 0.52);
    this.rightFist.castShadow = true;
    this.rightArmPivot.add(this.rightFist);
    this.bodyPivot.add(this.rightArmPivot);

    // Stubby legs
    const legGeo = new THREE.CapsuleGeometry(0.095, 0.22, 6, 10);
    const footGeo = new THREE.SphereGeometry(0.125, 10, 8);

    this.leftLegPivot.position.set(0.22, 0.36, 0);
    const lLeg = new THREE.Mesh(legGeo, stickMat);
    lLeg.position.y = -0.14;
    lLeg.castShadow = true;
    const lFoot = new THREE.Mesh(footGeo, stickMat);
    lFoot.position.set(0, -0.28, 0.06);
    lFoot.scale.set(1, 0.7, 1.3);
    this.leftLegPivot.add(lLeg, lFoot);
    this.root.add(this.leftLegPivot);

    this.rightLegPivot.position.set(-0.22, 0.36, 0);
    const rLeg = new THREE.Mesh(legGeo, stickMat);
    rLeg.position.y = -0.14;
    rLeg.castShadow = true;
    const rFoot = new THREE.Mesh(footGeo, stickMat);
    rFoot.position.set(0, -0.28, 0.06);
    rFoot.scale.set(1, 0.7, 1.3);
    this.rightLegPivot.add(rLeg, rFoot);
    this.root.add(this.rightLegPivot);

    // Subtle guard / parry visual arc in front of hands
    const arcGeo = new THREE.RingGeometry(0.55, 0.78, 20, 1, -Math.PI * 0.35, Math.PI * 0.7);
    this.guardArcMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.guardArc = new THREE.Mesh(arcGeo, this.guardArcMat);
    this.guardArc.rotation.x = -Math.PI / 2;
    this.guardArc.rotation.z = -Math.PI / 2;
    this.guardArc.position.set(0, 0.92, 0.32);
    this.root.add(this.guardArc);

    scene.add(this.root);
  }

  public triggerHitFlash(): void {
    this.hitFlashTimer = 0.14;
  }

  public getFistWorldPos(hand: HandSide, out: THREE.Vector3): THREE.Vector3 {
    const fist = hand === 'left' ? this.leftFist : this.rightFist;
    return fist.getWorldPosition(out);
  }

  public update(state: EntityVisualState, dt: number): void {
    this.animTime += dt;
    this.root.position.set(state.x, 0, state.z);
    this.root.rotation.y = state.rotation;

    // Reset transforms
    this.bodyPivot.position.set(0, 0.88, 0);
    this.bodyPivot.rotation.set(0, 0, 0);
    this.bodyPivot.scale.set(1, 1, 1);

    this.leftArmPivot.position.set(0.52, 0.02, 0.08);
    this.leftArmPivot.rotation.set(0, -0.25, 0);
    this.leftFist.scale.setScalar(1);

    this.rightArmPivot.position.set(-0.52, 0.02, 0.08);
    this.rightArmPivot.rotation.set(0, 0.25, 0);
    this.rightFist.scale.setScalar(1);

    this.leftLegPivot.rotation.set(0, 0, 0);
    this.rightLegPivot.rotation.set(0, 0, 0);

    this.guardArcMat.opacity = 0;
    this.fistMat.emissive.setHex(0x000000);
    this.bodyMat.opacity = 1;
    this.bodyMat.transparent = false;

    const speed = Math.hypot(state.vx, state.vz);

    switch (state.state) {
      case 'idle': {
        const bob = Math.sin(this.animTime * 4.5) * 0.035;
        this.bodyPivot.position.y = 0.88 + bob;
        this.bodyPivot.scale.set(1 + bob * 0.5, 1 - bob * 0.5, 1 + bob * 0.5);
        // Boxer ready guard
        this.leftArmPivot.position.set(0.45, 0.08 + bob, 0.22);
        this.rightArmPivot.position.set(-0.45, 0.05 + bob, 0.16);
        break;
      }

      case 'move': {
        const cycle = this.animTime * Math.max(8, speed * 1.9);
        const legSwing = Math.sin(cycle) * 0.65;
        this.leftLegPivot.rotation.x = legSwing;
        this.rightLegPivot.rotation.x = -legSwing;
        this.bodyPivot.position.y = 0.88 + Math.abs(Math.cos(cycle)) * 0.08;
        this.bodyPivot.rotation.x = 0.14; // lean forward into run
        this.leftArmPivot.rotation.x = -legSwing * 0.4;
        this.rightArmPivot.rotation.x = legSwing * 0.4;
        break;
      }

      case 'block': {
        // Raised double-fist guard
        this.bodyPivot.position.y = 0.82;
        this.bodyPivot.scale.set(1.06, 0.94, 1.06);
        this.leftArmPivot.position.set(0.26, 0.14, 0.34);
        this.leftArmPivot.rotation.set(-0.35, -0.45, 0);
        this.rightArmPivot.position.set(-0.26, 0.14, 0.34);
        this.rightArmPivot.rotation.set(-0.35, 0.45, 0);

        this.guardArcMat.color.setHex(state.isParryLockedOut ? 0x94a3b8 : 0x60a5fa);
        this.guardArcMat.opacity = state.isParryLockedOut ? 0.25 : 0.48;
        break;
      }

      case 'parry_active': {
        // Crisp two-handed deflect slap outward!
        const p = state.stateProgress;
        const snap = Math.sin(p * Math.PI);
        this.bodyPivot.rotation.y = snap * 0.28;
        this.leftArmPivot.position.set(0.32 + snap * 0.28, 0.12, 0.36 + snap * 0.32);
        this.leftArmPivot.rotation.set(0, -0.15 + snap * 0.7, 0);
        this.rightArmPivot.position.set(-0.32 - snap * 0.28, 0.12, 0.36 + snap * 0.32);
        this.rightArmPivot.rotation.set(0, 0.15 - snap * 0.7, 0);
        this.fistMat.emissive.setHex(0x38bdf8);

        this.guardArcMat.color.setHex(0xe0f2fe);
        this.guardArcMat.opacity = 0.85 * (1 - p * 0.6);
        break;
      }

      case 'dodge': {
        // Low elastic dash stretch + i-frame transparency
        const p = state.stateProgress;
        this.bodyPivot.position.y = 0.72;
        this.bodyPivot.rotation.x = 0.45 + p * 0.6;
        this.bodyPivot.scale.set(0.84, 0.86, 1.32);
        if (state.isInvulnerable) {
          this.bodyMat.transparent = true;
          this.bodyMat.opacity = 0.58;
        }
        break;
      }

      case 'attack_windup':
      case 'attack_active':
      case 'attack_recovery': {
        this.animatePunch(state);
        break;
      }

      case 'hitstun': {
        const shake = Math.sin(state.stateProgress * Math.PI * 5) * 0.25;
        this.bodyPivot.rotation.x = -0.35;
        this.bodyPivot.rotation.z = shake;
        break;
      }

      case 'stagger': {
        const wobble = Math.sin(this.animTime * 14) * 0.28;
        this.bodyPivot.rotation.z = wobble;
        this.bodyPivot.rotation.x = -0.22;
        this.bodyPivot.position.y = 0.80;
        break;
      }

      case 'dead': {
        const fall = Math.min(1, state.stateProgress * 2.5);
        this.bodyPivot.position.y = 0.88 - fall * 0.42;
        this.bodyPivot.rotation.x = -fall * Math.PI * 0.5;
        this.bodyPivot.scale.set(1 + fall * 0.2, 1 - fall * 0.35, 1 + fall * 0.2);
        break;
      }
    }

    // Hit flash override
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= dt;
      this.bodyMat.emissive.setHex(0xffffff);
    } else if (state.state === 'parry_active') {
      this.bodyMat.emissive.setHex(0x1e3a5f);
    } else {
      this.bodyMat.emissive.setHex(0x000000);
    }
  }

  private animatePunch(state: EntityVisualState): void {
    const isLeft = state.attackHand === 'left';
    const punchArm = isLeft ? this.leftArmPivot : this.rightArmPivot;
    const offArm = isLeft ? this.rightArmPivot : this.leftArmPivot;
    const punchFist = isLeft ? this.leftFist : this.rightFist;
    const sideSign = isLeft ? 1 : -1;
    const p = state.stateProgress;

    const isHeavy = state.attackName === 'HAYMAKER';
    const isCounter = state.attackName === 'COUNTER';
    const isHook = state.attackName === 'HOOK';

    if (state.state === 'attack_windup') {
      // Pull fist back & coil torso
      const pull = p;
      this.bodyPivot.rotation.y = sideSign * (0.45 + (isHeavy ? 0.4 : 0)) * pull;
      punchArm.position.set(sideSign * (0.56 + pull * 0.15), 0.04, -0.18 * pull);
      offArm.position.set(-sideSign * 0.35, 0.1, 0.25);

      if (isHeavy || isCounter) {
        this.fistMat.emissive.setHex(isCounter ? 0xfef08a : 0xf97316);
        punchFist.scale.setScalar(1 + pull * 0.45);
      }
    } else if (state.state === 'attack_active') {
      // Explosive punch extension!
      const ext = Math.min(1, p * 2.4);
      const reach = isCounter ? 1.15 : isHeavy ? 0.95 : 0.78;
      this.bodyPivot.rotation.y = -sideSign * (0.52 * ext);
      this.bodyPivot.rotation.x = 0.16 * ext;
      this.bodyPivot.scale.set(0.94, 0.96, 1.1);

      if (isHook) {
        // Sweeping horizontal hook
        const sweep = -0.8 + ext * 1.9;
        punchArm.position.set(sideSign * (0.55 - ext * 0.45), 0.08, 0.32 + Math.sin(ext * Math.PI) * 0.55);
        punchArm.rotation.y = -sideSign * sweep;
      } else {
        punchArm.position.set(sideSign * 0.24, isHeavy || isCounter ? 0.16 : 0.06, 0.3 + reach * ext);
        punchArm.rotation.y = -sideSign * 0.15;
      }

      punchFist.scale.setScalar(isCounter ? 1.65 : isHeavy ? 1.45 : 1.25);
      if (isCounter) this.fistMat.emissive.setHex(0xfde047);
      else if (isHeavy) this.fistMat.emissive.setHex(0xfb923c);
      else this.fistMat.emissive.setHex(0xff8fa3);
    } else {
      // Recovery back to guard
      const back = 1 - p;
      this.bodyPivot.rotation.y = -sideSign * 0.35 * back;
      punchArm.position.set(sideSign * (0.45 - 0.15 * back), 0.06, 0.2 + 0.45 * back);
      punchFist.scale.setScalar(1 + 0.15 * back);
    }
  }

  public dispose(): void {
    this.root.parent?.remove(this.root);
  }
}

// ============================================================================
// ENEMY RIG: Contrasting cool dark-indigo brawler with big readable gauntlets
// ============================================================================
export class EnemyBrawlerRig implements CharacterVisual {
  public readonly root = new THREE.Group();

  private bodyPivot = new THREE.Group();
  private bodyMat: THREE.MeshStandardMaterial;

  private leftArmPivot = new THREE.Group();
  private rightArmPivot = new THREE.Group();
  private leftFist: THREE.Mesh;
  private rightFist: THREE.Mesh;
  private leftFistMat: THREE.MeshStandardMaterial;
  private rightFistMat: THREE.MeshStandardMaterial;

  private telegraphRing: THREE.Mesh;
  private telegraphRingMat: THREE.MeshBasicMaterial;
  private counterHalo: THREE.Mesh;
  private counterHaloMat: THREE.MeshBasicMaterial;
  private enemyGuardArc: THREE.Mesh;
  private enemyGuardArcMat: THREE.MeshBasicMaterial;
  private lockReticle: THREE.Group;

  private hitFlashTimer = 0;
  private animTime = 0;

  constructor(scene: THREE.Scene) {
    // Contact shadow
    const shadowGeo = new THREE.CircleGeometry(0.82, 24);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    this.root.add(shadow);

    this.bodyPivot.position.y = 1.05;
    this.root.add(this.bodyPivot);

    // Chunky capsule torso (contrasting cool indigo/slate)
    this.bodyMat = new THREE.MeshStandardMaterial({
      color: 0x3b4261,
      roughness: 0.42,
      metalness: 0.18,
      emissive: new THREE.Color(0x000000),
    });
    const torsoGeo = new THREE.CapsuleGeometry(0.52, 0.72, 8, 16);
    const torso = new THREE.Mesh(torsoGeo, this.bodyMat);
    torso.castShadow = true;
    torso.receiveShadow = true;
    this.bodyPivot.add(torso);

    // Glowing visor bar on front (+Z)
    const visorGeo = new THREE.BoxGeometry(0.62, 0.16, 0.14);
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 0.5,
      roughness: 0.2,
    });
    const visor = new THREE.Mesh(visorGeo, visorMat);
    visor.position.set(0, 0.42, 0.46);
    this.bodyPivot.add(visor);

    // Oversized blocky brawler gauntlets for crystal-clear wind-up readability!
    const armMat = new THREE.MeshStandardMaterial({ color: 0x1e2235, roughness: 0.6 });
    const armGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.58, 8);
    armGeo.rotateX(Math.PI / 2);

    const gauntletGeo = new THREE.BoxGeometry(0.42, 0.40, 0.46);

    this.leftFistMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.35,
      metalness: 0.35,
      emissive: new THREE.Color(0x000000),
    });
    this.rightFistMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.35,
      metalness: 0.35,
      emissive: new THREE.Color(0x000000),
    });

    this.leftArmPivot.position.set(0.68, 0.16, 0.1);
    const lArm = new THREE.Mesh(armGeo, armMat);
    lArm.position.z = 0.26;
    this.leftFist = new THREE.Mesh(gauntletGeo, this.leftFistMat);
    this.leftFist.position.set(0, 0, 0.6);
    this.leftFist.castShadow = true;
    this.leftArmPivot.add(lArm, this.leftFist);
    this.bodyPivot.add(this.leftArmPivot);

    this.rightArmPivot.position.set(-0.68, 0.16, 0.1);
    const rArm = new THREE.Mesh(armGeo, armMat);
    rArm.position.z = 0.26;
    this.rightFist = new THREE.Mesh(gauntletGeo, this.rightFistMat);
    this.rightFist.position.set(0, 0, 0.6);
    this.rightFist.castShadow = true;
    this.rightArmPivot.add(rArm, this.rightFist);
    this.bodyPivot.add(this.rightArmPivot);

    // Ground telegraph ring (amber-white for parryable, bright red for unblockable!)
    const ringGeo = new THREE.RingGeometry(0.85, 1.12, 32);
    this.telegraphRingMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.telegraphRing = new THREE.Mesh(ringGeo, this.telegraphRingMat);
    this.telegraphRing.rotation.x = -Math.PI / 2;
    this.telegraphRing.position.y = 0.05;
    this.root.add(this.telegraphRing);

    // Golden counter-vulnerable halo when staggered by Perfect Parry or Posture Break
    const haloGeo = new THREE.RingGeometry(1.05, 1.38, 32);
    this.counterHaloMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.counterHalo = new THREE.Mesh(haloGeo, this.counterHaloMat);
    this.counterHalo.rotation.x = -Math.PI / 2;
    this.counterHalo.position.y = 0.06;
    this.root.add(this.counterHalo);

    // Enemy active block shield arc
    const eArcGeo = new THREE.RingGeometry(0.68, 0.96, 20, 1, -Math.PI * 0.36, Math.PI * 0.72);
    this.enemyGuardArcMat = new THREE.MeshBasicMaterial({
      color: 0xa78bfa,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.enemyGuardArc = new THREE.Mesh(eArcGeo, this.enemyGuardArcMat);
    this.enemyGuardArc.rotation.x = -Math.PI / 2;
    this.enemyGuardArc.rotation.z = -Math.PI / 2;
    this.enemyGuardArc.position.set(0, 1.15, 0.42);
    this.root.add(this.enemyGuardArc);

    // Lock-on reticle (rotating diamond + ground ring)
    this.lockReticle = new THREE.Group();
    const lockRingGeo = new THREE.RingGeometry(0.92, 1.06, 28);
    const lockRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const lockGroundRing = new THREE.Mesh(lockRingGeo, lockRingMat);
    lockGroundRing.rotation.x = -Math.PI / 2;
    lockGroundRing.position.y = 0.07;
    this.lockReticle.add(lockGroundRing);

    const diamondGeo = new THREE.OctahedronGeometry(0.22, 0);
    const diamondMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const diamond = new THREE.Mesh(diamondGeo, diamondMat);
    diamond.position.y = 2.48;
    diamond.name = 'lock-diamond';
    this.lockReticle.add(diamond);
    this.lockReticle.visible = false;
    this.root.add(this.lockReticle);

    scene.add(this.root);
  }

  public triggerHitFlash(): void {
    this.hitFlashTimer = 0.13;
  }

  public getFistWorldPos(hand: HandSide, out: THREE.Vector3): THREE.Vector3 {
    const fist = hand === 'left' ? this.leftFist : this.rightFist;
    return fist.getWorldPosition(out);
  }

  public update(state: EntityVisualState, dt: number): void {
    this.animTime += dt;
    this.root.position.set(state.x, 0, state.z);
    this.root.rotation.y = state.rotation;
    this.root.scale.setScalar(Math.max(0.01, state.spawnScale));

    this.bodyPivot.position.set(0, 1.05, 0);
    this.bodyPivot.rotation.set(0, 0, 0);
    this.bodyPivot.scale.set(1, 1, 1);

    this.leftArmPivot.position.set(0.68, 0.16, 0.1);
    this.leftArmPivot.rotation.set(0, -0.2, 0);
    this.rightArmPivot.position.set(-0.68, 0.16, 0.1);
    this.rightArmPivot.rotation.set(0, 0.2, 0);

    this.leftFistMat.emissive.setHex(0x000000);
    this.rightFistMat.emissive.setHex(0x000000);
    this.leftFist.scale.setScalar(1);
    this.rightFist.scale.setScalar(1);
    this.telegraphRingMat.opacity = 0;
    this.enemyGuardArcMat.opacity = 0;

    // Lock-on reticle visibility & subtle animation
    this.lockReticle.visible = state.isLockedOn && state.state !== 'dead';
    if (this.lockReticle.visible) {
      const diamond = this.lockReticle.getObjectByName('lock-diamond');
      if (diamond) {
        diamond.rotation.y = this.animTime * 3.2;
        diamond.position.y = 2.48 + Math.sin(this.animTime * 6) * 0.09;
      }
    }

    // Counter vulnerable halo
    if (state.isCounterVulnerable && state.state !== 'dead') {
      const pulse = 0.55 + Math.sin(this.animTime * 16) * 0.3;
      this.counterHaloMat.opacity = pulse;
      this.counterHalo.scale.setScalar(1 + Math.sin(this.animTime * 10) * 0.1);
    } else {
      this.counterHaloMat.opacity = 0;
    }

    switch (state.state) {
      case 'idle':
      case 'move': {
        const speed = Math.hypot(state.vx, state.vz);
        const bob = Math.sin(this.animTime * (speed > 0.5 ? 9 : 3.5)) * 0.05;
        this.bodyPivot.position.y = 1.05 + bob;
        this.leftArmPivot.position.y = 0.16 + bob;
        this.rightArmPivot.position.y = 0.16 - bob;
        break;
      }

      case 'block': {
        // Raised oversized gauntlets in tight guard stance!
        this.bodyPivot.position.y = 0.98;
        this.bodyPivot.scale.set(1.05, 0.95, 1.05);
        this.leftArmPivot.position.set(0.34, 0.24, 0.44);
        this.leftArmPivot.rotation.set(-0.2, -0.55, 0);
        this.rightArmPivot.position.set(-0.34, 0.24, 0.44);
        this.rightArmPivot.rotation.set(-0.2, 0.55, 0);
        this.leftFistMat.emissive.setHex(0x4c1d95);
        this.rightFistMat.emissive.setHex(0x4c1d95);
        this.enemyGuardArcMat.opacity = 0.62;
        break;
      }

      case 'attack_windup': {
        const p = state.stateProgress;
        const isLeft = state.attackHand === 'left';
        const arm = isLeft ? this.leftArmPivot : this.rightArmPivot;
        const fist = isLeft ? this.leftFist : this.rightFist;
        const fistMat = isLeft ? this.leftFistMat : this.rightFistMat;
        const sideSign = isLeft ? 1 : -1;

        // Big readable coil-back!
        this.bodyPivot.rotation.y = sideSign * (0.65 * p);
        this.bodyPivot.rotation.x = -0.15 * p;
        arm.position.set(sideSign * (0.78 + p * 0.25), 0.26 + p * 0.32, -0.35 * p);
        arm.rotation.y = sideSign * 0.55 * p;
        fist.scale.setScalar(1 + p * 0.35);

        // Telegraph glow: bright crimson for UNBLOCKABLE, warm white/gold for PARRYABLE
        // Flash peaks sharply right before impact so player can time the Perfect Parry!
        const flashBoost = p > 0.72 ? 1.0 : 0.45 + p * 0.55;
        if (state.isUnblockable) {
          fistMat.emissive.setRGB(1.0 * flashBoost, 0.08, 0.12);
          this.telegraphRingMat.color.setHex(0xef4444);
          this.telegraphRingMat.opacity = 0.45 + p * 0.45;
          this.telegraphRing.scale.setScalar(1.5 - p * 0.5);
        } else {
          fistMat.emissive.setRGB(1.0 * flashBoost, 0.88 * flashBoost, 0.35 * flashBoost);
          this.telegraphRingMat.color.setHex(p > 0.78 ? 0xffffff : 0xfde047);
          this.telegraphRingMat.opacity = p > 0.78 ? 0.88 : 0.22 + p * 0.35;
          this.telegraphRing.scale.setScalar(1.35 - p * 0.4);
        }
        break;
      }

      case 'attack_active': {
        const p = state.stateProgress;
        const isLeft = state.attackHand === 'left';
        const arm = isLeft ? this.leftArmPivot : this.rightArmPivot;
        const fist = isLeft ? this.leftFist : this.rightFist;
        const fistMat = isLeft ? this.leftFistMat : this.rightFistMat;
        const sideSign = isLeft ? 1 : -1;

        this.bodyPivot.rotation.y = -sideSign * 0.65;
        this.bodyPivot.rotation.x = 0.22;
        arm.position.set(sideSign * 0.25, 0.18, 0.95 + Math.sin(p * Math.PI) * 0.35);
        arm.rotation.y = -sideSign * 0.35;
        fist.scale.setScalar(1.35);
        fistMat.emissive.setHex(state.isUnblockable ? 0xff1e2d : 0xfef08a);
        break;
      }

      case 'attack_recovery': {
        const back = 1 - state.stateProgress;
        const isLeft = state.attackHand === 'left';
        const arm = isLeft ? this.leftArmPivot : this.rightArmPivot;
        const sideSign = isLeft ? 1 : -1;
        this.bodyPivot.rotation.y = -sideSign * 0.4 * back;
        arm.position.set(sideSign * (0.68 - 0.3 * back), 0.16, 0.1 + 0.65 * back);
        break;
      }

      case 'hitstun': {
        this.bodyPivot.rotation.x = -0.35;
        this.bodyPivot.rotation.z = Math.sin(state.stateProgress * Math.PI * 4) * 0.22;
        break;
      }

      case 'stagger': {
        // Wide open, spun off-balance stagger
        const wobble = Math.sin(this.animTime * 10) * 0.22;
        this.bodyPivot.rotation.z = wobble;
        this.bodyPivot.rotation.x = -0.32;
        this.bodyPivot.position.y = 0.95;
        this.leftArmPivot.position.set(0.95, 0.25, -0.15);
        this.rightArmPivot.position.set(-0.95, 0.25, -0.15);
        break;
      }

      case 'dead': {
        const fall = Math.min(1, state.stateProgress * 3.0);
        this.bodyPivot.position.y = 1.05 - fall * 0.7;
        this.bodyPivot.rotation.x = -fall * Math.PI * 0.5;
        this.root.scale.setScalar(Math.max(0.01, 1 - Math.max(0, state.stateProgress - 0.55) * 2.2));
        break;
      }
    }

    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= dt;
      this.bodyMat.emissive.setHex(0xffffff);
    } else if (state.isCounterVulnerable) {
      this.bodyMat.emissive.setHex(0x4a3800);
    } else {
      this.bodyMat.emissive.setHex(0x000000);
    }
  }

  public dispose(): void {
    this.root.parent?.remove(this.root);
  }
}
