import * as THREE from 'three';
import { applyCartoonCelShading } from './StylizedMaterials';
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
import { EnemyDamageVisual } from './EnemyDamage';

export interface GltfCharacterOptions {
  url: string;
  role: 'player' | 'enemy';
  modelScale: number;
  fallback: CharacterVisual;
}

export class GltfCharacterVisual implements CharacterVisual {
  /** Degrees to tilt Goopy's face + hat up toward the ~25° gameplay camera (0 = original). */
  public static readonly FACE_PITCH_DEG = 18;

  public readonly root = new THREE.Group();

  private scene: THREE.Scene;
  private role: 'player' | 'enemy';
  private modelScale: number;
  private fallback: CharacterVisual;
  private loaded = false;
  private damage: EnemyDamageVisual | null = null;
  private hpFrac = 1;

  private modelGroup = new THREE.Group();
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private currentClip = '';
  private currentAction: THREE.AnimationAction | null = null;
  // Stage 4: Procedural secondary motion (damped springs layered cleanly over Blender clips)
  private secSquash = 0;
  private secSquashVel = 0;
  private secFlinch = 0;
  private secFlinchVel = 0;
  private secLeanX = 0;
  private secLeanZ = 0;
  private prevVx = 0;
  private prevVz = 0;
  private hatLagX = 0;
  private hatLagZ = 0;
  private hatLagVelX = 0;
  private hatLagVelZ = 0;
  private hatFollowNodes: Array<{ obj: THREE.Object3D; baseRotX: number; baseRotZ: number }> = [];
  private secQ = new THREE.Quaternion();
  private secAxisX = new THREE.Vector3(1, 0, 0);

  private bodyMaterials: THREE.MeshStandardMaterial[] = [];
  private leftSocket: THREE.Object3D | null = null;
  private rightSocket: THREE.Object3D | null = null;
  private upperArmL: THREE.Object3D | null = null;
  private upperArmR: THREE.Object3D | null = null;
  private lowerArmL: THREE.Object3D | null = null;
  private lowerArmR: THREE.Object3D | null = null;
  private handBoneL: THREE.Object3D | null = null;
  private handBoneR: THREE.Object3D | null = null;
  private footBoneL: THREE.Object3D | null = null;
  private footBoneR: THREE.Object3D | null = null;
  private bodyBone: THREE.Object3D | null = null;
  private bodySurfaceSamples: Array<{ mesh: THREE.Mesh; idx: number }> = [];

  // Animation-driven footstep plant detector (zero per-frame allocations)
  private readonly _footTmpVec = new THREE.Vector3();
  private footPrevYL = 0;
  private footPrevYR = 0;
  private footPrevVelL = 0;
  private footPrevVelR = 0;
  private footLiftedL = false;
  private footLiftedR = false;
  private footCooldownL = 0;
  private footCooldownR = 0;
  private footGlobalCooldown = 0;
  private footFloorY = 0.16;
  private footSamplesInit = false;
  private hasPendingFootstep = false;
  private readonly pendingFootstep: {
    foot: 'L' | 'R';
    footY: number;
    clip: string;
    clipTime: number;
    timeScale: number;
  } = { foot: 'L', footY: 0, clip: '', clipTime: 0, timeScale: 1 };

  // Corpse floor sampler (non-outline vertices, preallocated buffer, caches once settled)
  private corpseSampleVerts: Array<{ mesh: THREE.Mesh; idx: number }> = [];
  private corpseYSamples = new Float32Array(0);
  private corpseSettledTimer = 0;
  private prevWasKnockedDown = false;

  // Runtime cinematic striking-arm contact IK + enemy impact snap recoil
  private cinStrikeHand: 'left' | 'right' | 'both' | null = null;
  private cinStrikeTarget = new THREE.Vector3();
  private cinStrikeWeight = 0;
  private cinStrikeMittBoost = 0;
  private cinDualTargets = false;
  private cinLeftTarget = new THREE.Vector3();
  private cinRightTarget = new THREE.Vector3();
  private cinMaxStretch = 1.12;
  private cinOrbitLiftY = 0;
  private cinOrbitBackLean = 0;
  private readonly _gripBodyCenter = new THREE.Vector3();
  private readonly _gripToAttacker = new THREE.Vector3();
  private readonly _gripRight = new THREE.Vector3();
  private cinImpactTimer = 0;
  private cinImpactDuration = 0.16;
  private cinImpactStrength = 0;
  private cinImpactDirX = 0;
  private cinImpactDirZ = 1;

  private shadowBlob: THREE.Mesh;
  private lockRingGroup = new THREE.Group();
  private staggerStarsGroup = new THREE.Group();
  private unblockableRing: THREE.Mesh;
  private guardArc: THREE.Mesh;
  private guardArcMat: THREE.MeshBasicMaterial;

  private hitFlashTimer = 0;
  private hitFlashDuration = 0.12;
  private hitFlashMaxIntensity = 0.85;
  private animTime = 0;
  private oneShotTimer = 0;
  private prevState: CombatState = 'idle';
  private prevAttackName: string | null = null;
  private prevStateProgress = 0;
  private blockHoldDelay = 0;
  private cinematicClip: string | null = null;

  // Alive eyes (player Goopy): pupil tracking, periodic/double blinks, reactive lids
  private eyeMap: THREE.Texture | null = null;
  private eyelidL: THREE.Object3D | null = null;
  private eyelidR: THREE.Object3D | null = null;
  // Face pitch experiment: tilt Goopy's face + hat up toward the gameplay camera (degrees, + = look up)
  private facePitchDeg = GltfCharacterVisual.FACE_PITCH_DEG;
  private facePitchApplied = false;
  private hatBone: THREE.Object3D | null = null;
  private facePitchPivot: THREE.Object3D | null = null;
  private eyeLookWorldX: number | null = null;
  private eyeLookWorldZ: number | null = null;
  private curEyeU = 0;
  private curEyeV = 0;
  private nextBlinkTimer = 2.4;
  private blinkPhase = 0; // >0 while actively blinking (0..1)
  private doubleBlinkQueued = false;
  private eyeWideTimer = 0;
  private decapStumpMeshes: THREE.Object3D[] = [];
  private decapHeadMeshes: THREE.Object3D[] = [];
  private decapitatedApplied = false;
  private groundSampleVerts: Array<{ mesh: THREE.Mesh; idx: number }> = [];
  private groundOffsetY = 0;
  private readonly _groundTmpVec = new THREE.Vector3();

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

  private sampleLowestWorldY(): number {
    if (this.groundSampleVerts.length === 0) return 0;
    this.root.updateMatrixWorld(true);
    let minY = Infinity;
    const v = this._groundTmpVec;
    for (let i = 0; i < this.groundSampleVerts.length; i++) {
      const { mesh, idx } = this.groundSampleVerts[i];
      if (!mesh.visible) continue;
      const pos = mesh.geometry.attributes.position;
      v.fromBufferAttribute(pos, idx);
      const sm = mesh as THREE.SkinnedMesh;
      if (sm.isSkinnedMesh && typeof sm.applyBoneTransform === 'function') {
        sm.applyBoneTransform(idx, v);
      }
      v.applyMatrix4(mesh.matrixWorld);
      if (v.y < minY) minY = v.y;
    }
    return minY === Infinity ? 0 : minY;
  }

  /**
   * Samples a robust low percentile (~12th) of visible non-outline vertex world Ys
   * so resting corpses sit visibly flush on the floor instead of hovering on one protruding toe/outline.
   */
  private sampleCorpseFloorY(): number {
    const verts = this.corpseSampleVerts.length > 0 ? this.corpseSampleVerts : this.groundSampleVerts;
    if (verts.length === 0) return 0;
    if (this.corpseYSamples.length < verts.length) {
      this.corpseYSamples = new Float32Array(verts.length);
    }
    this.root.updateMatrixWorld(true);
    let count = 0;
    const v = this._groundTmpVec;
    for (let i = 0; i < verts.length; i++) {
      const { mesh, idx } = verts[i];
      if (!mesh.visible) continue;
      const pos = mesh.geometry.attributes.position;
      v.fromBufferAttribute(pos, idx);
      const sm = mesh as THREE.SkinnedMesh;
      if (sm.isSkinnedMesh && typeof sm.applyBoneTransform === 'function') {
        sm.applyBoneTransform(idx, v);
      }
      v.applyMatrix4(mesh.matrixWorld);
      this.corpseYSamples[count++] = v.y;
    }
    if (count === 0) return 0;
    const slice = this.corpseYSamples.subarray(0, count);
    slice.sort();
    const pIdx = Math.min(count - 1, Math.max(0, Math.floor(count * 0.12)));
    return slice[pIdx];
  }

  /** Debug/verification helper: returns lowest and 12th-percentile visible non-outline world Y. */
  public getCorpseFloorMetrics(): { minY: number; p12Y: number; groundOffsetY: number } {
    const verts = this.corpseSampleVerts.length > 0 ? this.corpseSampleVerts : this.groundSampleVerts;
    if (verts.length === 0) return { minY: 0, p12Y: 0, groundOffsetY: this.groundOffsetY };
    if (this.corpseYSamples.length < verts.length) {
      this.corpseYSamples = new Float32Array(verts.length);
    }
    this.root.updateMatrixWorld(true);
    let count = 0;
    const v = this._groundTmpVec;
    for (let i = 0; i < verts.length; i++) {
      const { mesh, idx } = verts[i];
      if (!mesh.visible) continue;
      const pos = mesh.geometry.attributes.position;
      v.fromBufferAttribute(pos, idx);
      const sm = mesh as THREE.SkinnedMesh;
      if (sm.isSkinnedMesh && typeof sm.applyBoneTransform === 'function') {
        sm.applyBoneTransform(idx, v);
      }
      v.applyMatrix4(mesh.matrixWorld);
      this.corpseYSamples[count++] = v.y;
    }
    if (count === 0) return { minY: 0, p12Y: 0, groundOffsetY: this.groundOffsetY };
    const slice = this.corpseYSamples.subarray(0, count);
    slice.sort();
    const pIdx = Math.min(count - 1, Math.max(0, Math.floor(count * 0.12)));
    return {
      minY: Number(slice[0].toFixed(4)),
      p12Y: Number(slice[pIdx].toFixed(4)),
      groundOffsetY: Number(this.groundOffsetY.toFixed(4)),
    };
  }

  public areIndicatorsVisible(): { stars: boolean; lockRing: boolean; unblockable: boolean; guardArc: boolean } {
    return {
      stars: this.staggerStarsGroup.visible,
      lockRing: this.lockRingGroup.visible,
      unblockable: this.unblockableRing.visible,
      guardArc: this.guardArc.visible,
    };
  }

  /** Consume the latest animation-synced foot-plant event (returns null if no plant this frame). */
  public consumeFootstep(): {
    foot: 'L' | 'R';
    footY: number;
    clip: string;
    clipTime: number;
    timeScale: number;
  } | null {
    if (!this.hasPendingFootstep) return null;
    this.hasPendingFootstep = false;
    return this.pendingFootstep;
  }

  /** Debug helper: current local foot bone heights above Goopy's root. */
  public getFootHeights(): { yL: number; yR: number; floorY: number; clip: string; timeScale: number } {
    return {
      yL: Number(this.footPrevYL.toFixed(4)),
      yR: Number(this.footPrevYR.toFixed(4)),
      floorY: Number(this.footFloorY.toFixed(4)),
      clip: this.currentClip,
      timeScale: this.currentAction ? Number(this.currentAction.timeScale.toFixed(3)) : 1,
    };
  }

  public isLoaded(): boolean {
    return this.loaded;
  }

  public getClipNames(): string[] {
    return Array.from(this.actions.keys());
  }

  public getCurrentClipName(): string {
    return this.currentClip;
  }

  public setCinematicStrikeTarget(
    hand: 'left' | 'right' | 'both' | null,
    targetWorld: THREE.Vector3 | null,
    weight: number,
    mittBoost = 0.18,
  ): void {
    if (!hand || !targetWorld || weight <= 0.005) {
      this.cinStrikeHand = null;
      this.cinStrikeWeight = 0;
      this.cinStrikeMittBoost = 0;
      return;
    }
    this.cinStrikeHand = hand;
    this.cinDualTargets = false;
    this.cinMaxStretch = 1.12;
    this.cinStrikeTarget.copy(targetWorld);
    this.cinStrikeWeight = THREE.MathUtils.clamp(weight, 0, 1);
    this.cinStrikeMittBoost = mittBoost;
  }

  /** Lock Goopy's left and right hands onto explicit world collar/shoulder grip points (e.g., SpinToss). */
  public setCinematicDualTargets(
    leftWorld: THREE.Vector3 | null,
    rightWorld: THREE.Vector3 | null,
    weight: number,
    maxStretch = 1.24,
  ): void {
    if (!leftWorld || !rightWorld || weight <= 0.005) {
      this.cinDualTargets = false;
      this.cinStrikeHand = null;
      this.cinStrikeWeight = 0;
      this.cinStrikeMittBoost = 0;
      this.cinMaxStretch = 1.12;
      return;
    }
    this.cinDualTargets = true;
    this.cinStrikeHand = 'both';
    this.cinLeftTarget.copy(leftWorld);
    this.cinRightTarget.copy(rightWorld);
    this.cinStrikeWeight = THREE.MathUtils.clamp(weight, 0, 1);
    this.cinStrikeMittBoost = 0.06;
    this.cinMaxStretch = maxStretch;
  }

  /** Additive vertical lift (feet off floor) & backward/outward centrifugal body lean during SpinToss. */
  public setCinematicOrbitTilt(liftY: number, backLeanRad: number): void {
    this.cinOrbitLiftY = liftY;
    this.cinOrbitBackLean = backLeanRad;
  }

  /** Compute left & right collar/shoulder world grip points facing `fromWorld` (zero allocations). */
  public getCollarGripWorldPos(
    fromWorld: THREE.Vector3,
    outLeftForAttacker: THREE.Vector3,
    outRightForAttacker: THREE.Vector3,
  ): void {
    this.root.updateMatrixWorld(true);
    if (this.bodyBone) {
      this.bodyBone.getWorldPosition(this._gripBodyCenter);
    } else {
      this._gripBodyCenter.set(this.root.position.x, this.root.position.y + 0.95, this.root.position.z);
    }
    this._gripToAttacker.set(
      fromWorld.x - this._gripBodyCenter.x,
      0,
      fromWorld.z - this._gripBodyCenter.z,
    );
    if (this._gripToAttacker.lengthSq() < 1e-6) this._gripToAttacker.set(0, 0, 1);
    this._gripToAttacker.normalize();

    // Attacker's right vector = toAttacker x up => (-toAttacker.z, 0, toAttacker.x)
    // Wait: attacker forward is -toAttacker; attacker right is forward x up = (-toAttacker.z, 0, toAttacker.x) * -1 = (toAttacker.z, 0, -toAttacker.x)
    // Let's verify: if attacker faces +Z, toAttacker = (0,0,-1). Attacker's right is (-1,0,0) in Three.js (+X is left when facing +Z).
    // Cross(fwd=(0,0,1), up=(0,1,0)) = (-1,0,0). With toAttacker=(0,0,-1): (toAttacker.z, 0, -toAttacker.x) = (-1,0,0). Exact!
    this._gripRight.set(this._gripToAttacker.z, 0, -this._gripToAttacker.x);

    const scaleRatio = this.modelScale / 1.38;
    const frontOffset = 0.38 * scaleRatio;
    const lateral = 0.20 * scaleRatio;
    const gripY = this._gripBodyCenter.y - 0.14 * scaleRatio;

    const baseX = this._gripBodyCenter.x + this._gripToAttacker.x * frontOffset;
    const baseZ = this._gripBodyCenter.z + this._gripToAttacker.z * frontOffset;

    outLeftForAttacker.set(
      baseX - this._gripRight.x * lateral,
      gripY,
      baseZ - this._gripRight.z * lateral,
    );
    outRightForAttacker.set(
      baseX + this._gripRight.x * lateral,
      gripY,
      baseZ + this._gripRight.z * lateral,
    );
  }

  public triggerCinematicImpact(dirX: number, dirZ: number, strength: 'light' | 'finisher' | 'heavy' | 'counter'): void {
    this.cinImpactDirX = dirX;
    this.cinImpactDirZ = dirZ;
    this.cinImpactDuration = strength === 'counter' ? 0.20 : strength === 'heavy' ? 0.17 : 0.14;
    this.cinImpactTimer = this.cinImpactDuration;
    this.cinImpactStrength = strength === 'counter' ? 1.0 : strength === 'heavy' ? 0.8 : strength === 'finisher' ? 0.68 : 0.52;
  }

  /** Returns the exact front-facing surface point on this character's body/head toward `fromWorld`. */
  public getContactSurfaceWorldPos(fromWorld: THREE.Vector3, out: THREE.Vector3, heightBias = 0.08): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    const bodyCenter = new THREE.Vector3();
    if (this.bodyBone) {
      this.bodyBone.getWorldPosition(bodyCenter);
    } else {
      bodyCenter.set(this.root.position.x, this.root.position.y + 0.95, this.root.position.z);
    }
    const targetY = bodyCenter.y + heightBias;
    const toAttacker = new THREE.Vector3(fromWorld.x - bodyCenter.x, 0, fromWorld.z - bodyCenter.z);
    if (toAttacker.lengthSq() < 1e-6) toAttacker.set(0, 0, 1);
    toAttacker.normalize();

    if (this.bodySurfaceSamples.length > 0) {
      const v = new THREE.Vector3();
      let bestScore = -Infinity;
      let bestPt: THREE.Vector3 | null = null;
      for (const s of this.bodySurfaceSamples) {
        if (!s.mesh.visible) continue;
        const pos = s.mesh.geometry.attributes.position;
        v.fromBufferAttribute(pos, s.idx);
        if (s.mesh instanceof THREE.SkinnedMesh) {
          s.mesh.applyBoneTransform(s.idx, v);
        }
        v.applyMatrix4(s.mesh.matrixWorld);
        // Prefer vertices on the front face toward the attacker near targetY
        const frontDot = (v.x - bodyCenter.x) * toAttacker.x + (v.z - bodyCenter.z) * toAttacker.z;
        const dy = Math.abs(v.y - targetY);
        const score = frontDot - dy * 0.55;
        if (score > bestScore) {
          bestScore = score;
          if (!bestPt) bestPt = v.clone();
          else bestPt.copy(v);
        }
      }
      if (bestPt) {
        // Pull back 0.07m along toAttacker so Goopy's ~0.13m boxing glove kisses/slightly indents the surface (0-2cm!)
        out.copy(bestPt).addScaledVector(toAttacker, 0.04);
        return out;
      }
    }
    out.copy(bodyCenter).addScaledVector(toAttacker, 0.44);
    out.y = targetY;
    return out;
  }

  /** Returns this rig's live deformed torso bounding sphere (excluding arms/hands) for exact non-merging spacing. */
  /** Returns exact [min, max] projection of this rig's deformed torso vertices along unit horizontal axis (ax, az). */
  public getTorsoExtentAlongAxis(ax: number, az: number): { min: number; max: number } {
    this.root.updateMatrixWorld(true);
    const baseProj = this.root.position.x * ax + this.root.position.z * az;
    if (this.bodySurfaceSamples.length === 0) {
      const r = this.role === 'player' ? 0.40 : 0.46 * (this.modelScale / 1.38);
      return { min: baseProj - r, max: baseProj + r };
    }
    let minP = Infinity;
    let maxP = -Infinity;
    const v = this._groundTmpVec;
    for (let i = 0; i < this.bodySurfaceSamples.length; i++) {
      const { mesh, idx } = this.bodySurfaceSamples[i];
      if (!mesh.visible) continue;
      const pos = mesh.geometry.attributes.position;
      v.fromBufferAttribute(pos, idx);
      if (mesh instanceof THREE.SkinnedMesh) mesh.applyBoneTransform(idx, v);
      v.applyMatrix4(mesh.matrixWorld);
      const p = v.x * ax + v.z * az;
      if (p < minP) minP = p;
      if (p > maxP) maxP = p;
    }
    if (!Number.isFinite(minP)) return { min: baseProj - 0.40, max: baseProj + 0.40 };
    return { min: minP, max: maxP };
  }

  public getTorsoWorldSphere(outCenter: THREE.Vector3): number {
    this.root.updateMatrixWorld(true);
    if (this.bodySurfaceSamples.length === 0) {
      outCenter.set(this.root.position.x, this.root.position.y + 0.85, this.root.position.z);
      return this.role === 'player' ? 0.42 : 0.48 * (this.modelScale / 1.38);
    }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    const v = this._groundTmpVec;
    for (let i = 0; i < this.bodySurfaceSamples.length; i++) {
      const { mesh, idx } = this.bodySurfaceSamples[i];
      if (!mesh.visible) continue;
      const pos = mesh.geometry.attributes.position;
      v.fromBufferAttribute(pos, idx);
      if (mesh instanceof THREE.SkinnedMesh) mesh.applyBoneTransform(idx, v);
      v.applyMatrix4(mesh.matrixWorld);
      if (v.x < minX) minX = v.x; if (v.x > maxX) maxX = v.x;
      if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
      if (v.z < minZ) minZ = v.z; if (v.z > maxZ) maxZ = v.z;
    }
    if (!Number.isFinite(minX)) {
      outCenter.set(this.root.position.x, this.root.position.y + 0.85, this.root.position.z);
      return 0.44;
    }
    outCenter.set((minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5);
    return Math.max(maxX - minX, maxZ - minZ) * 0.5;
  }

  private applyCinematicArmAim(side: 'L' | 'R', targetWorld: THREE.Vector3, weight: number, mittBoost: number): void {
    const upper = side === 'L' ? this.upperArmL : this.upperArmR;
    const lower = side === 'L' ? this.lowerArmL : this.lowerArmR;
    const hand = side === 'L' ? this.handBoneL : this.handBoneR;
    const sock = side === 'L' ? this.leftSocket : this.rightSocket;
    if (!upper || !lower || !upper.parent) return;

    this.root.updateMatrixWorld(true);
    const pSh = new THREE.Vector3();
    const pEnd = new THREE.Vector3();
    upper.getWorldPosition(pSh);
    if (sock) sock.getWorldPosition(pEnd);
    else if (hand) hand.getWorldPosition(pEnd);
    else lower.getWorldPosition(pEnd);

    const vCur = pEnd.clone().sub(pSh);
    const curLen = vCur.length();
    const vTgt = targetWorld.clone().sub(pSh);
    const tgtLen = vTgt.length();
    if (curLen < 0.05 || tgtLen < 0.05) return;

    // 1. Clean rotational aim from shoulder toward enemy's front contact surface (no rubber-hose distortion!)
    const dirCur = vCur.clone().divideScalar(curLen);
    const dirTgt = vTgt.clone().divideScalar(tgtLen);
    const qDeltaWorld = new THREE.Quaternion().setFromUnitVectors(dirCur, dirTgt);
    const qAimWorld = new THREE.Quaternion().slerpQuaternions(new THREE.Quaternion(), qDeltaWorld, weight);

    const parentWorldQ = new THREE.Quaternion();
    upper.parent.getWorldQuaternion(parentWorldQ);
    const upperWorldQ = new THREE.Quaternion();
    upper.getWorldQuaternion(upperWorldQ);
    upperWorldQ.premultiply(qAimWorld);
    upper.quaternion.copy(parentWorldQ.invert().multiply(upperWorldQ));

    // 2. STRICT 12% max extension cap (1.00..1.12x) — keeps Goopy's real boxing arm proportions, NEVER noodle sticks!
    const cappedRatio = THREE.MathUtils.clamp(tgtLen / curLen, 0.88, this.cinMaxStretch);
    const perBone = Math.sqrt(cappedRatio);
    const blendScale = THREE.MathUtils.lerp(1.0, perBone, weight);
    upper.scale.y *= blendScale;
    lower.scale.y *= blendScale;

    // 3. Subtle forearm aim alignment only (ZERO extra stretch)
    if (weight > 0.35 && lower.parent) {
      this.root.updateMatrixWorld(true);
      const pElb = new THREE.Vector3();
      lower.getWorldPosition(pElb);
      if (sock) sock.getWorldPosition(pEnd);
      else if (hand) hand.getWorldPosition(pEnd);
      const fCur = pEnd.clone().sub(pElb);
      const fTgt = targetWorld.clone().sub(pElb);
      if (fCur.lengthSq() > 0.002 && fTgt.lengthSq() > 0.002) {
        const qForeDelta = new THREE.Quaternion().setFromUnitVectors(fCur.clone().normalize(), fTgt.clone().normalize());
        const qForeBlend = new THREE.Quaternion().slerpQuaternions(new THREE.Quaternion(), qForeDelta, weight * 0.85);
        const lParQ = new THREE.Quaternion();
        lower.parent.getWorldQuaternion(lParQ);
        const lWldQ = new THREE.Quaternion();
        lower.getWorldQuaternion(lWldQ);
        lWldQ.premultiply(qForeBlend);
        lower.quaternion.copy(lParQ.invert().multiply(lWldQ));
      }
    }

    // 4. Tiny crisp impact fist pop (capped at +8%, never inflated!)
    if (hand && mittBoost > 0 && weight > 0.5) {
      const m = 1 + Math.min(0.08, mittBoost * 0.35) * ((weight - 0.5) * 2);
      hand.scale.multiplyScalar(m);
    }
    this.root.updateMatrixWorld(true);
  }

  private cinematicTimeScale = 1.0;

  public setCinematicClip(clipName: string | null, expectedDuration?: number): void {
    this.cinematicClip = clipName;
    this.cinematicTimeScale = 1.0;
    if (!clipName) { this.cinStrikeHand = null; this.cinStrikeWeight = 0; this.cinDualTargets = false; this.cinMaxStretch = 1.12; this.cinOrbitLiftY = 0; this.cinOrbitBackLean = 0; this.cinImpactTimer = 0; }
    if (clipName && this.loaded) {
      this.oneShotTimer = 0;
      let ts = 1.0;
      if (expectedDuration && expectedDuration > 0.1) {
        const act = this.actions.get(clipName);
        const clipDur = act?.getClip()?.duration ?? 0;
        if (clipDur > 0.1) {
          const ratio = clipDur / expectedDuration;
          // Auto-correct 24fps-exported clips (ratio ~1.25) so every contact frame hits exact keyframe peak!
          if (Math.abs(ratio - 1.0) > 0.06 && ratio >= 0.7 && ratio <= 1.6) {
            ts = ratio;
          }
        }
      }
      this.cinematicTimeScale = ts;
      this.playClip(clipName, { loop: false, fade: 0.015, timeScale: ts, clamp: true, forceRestart: true });
    }
  }

  /**
   * Rotate Goopy's eye / eye-rim / face-detail vertices up around the ball's center so the face
   * reads from the ~25° gameplay camera. The hat + eyelids are bones parented to the body bone
   * (whose origin is the ball center), so they ride a pivot at that center that carries the same rotation.
   * Art, proportions and animation clips are untouched.
   */
  private applyFacePitchGeometry(model: THREE.Object3D): void {
    const deg = this.facePitchDeg;
    if (!deg || !this.bodyBone) return;
    model.updateMatrixWorld(true);
    const center = new THREE.Vector3();
    this.bodyBone.getWorldPosition(center);
    model.worldToLocal(center);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -THREE.MathUtils.degToRad(deg));
    const v = new THREE.Vector3();
    model.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh || !/^Goopy_(Eyes|Eye_Rims|Face_Details)$/.test(m.name)) return;
      m.geometry = m.geometry.clone();
      const pos = m.geometry.attributes.position as THREE.BufferAttribute;
      const nor = m.geometry.attributes.normal as THREE.BufferAttribute | undefined;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).sub(center).applyQuaternion(q).add(center);
        pos.setXYZ(i, v.x, v.y, v.z);
        if (nor) {
          v.fromBufferAttribute(nor, i).applyQuaternion(q);
          nor.setXYZ(i, v.x, v.y, v.z);
        }
      }
      pos.needsUpdate = true;
      if (nor) nor.needsUpdate = true;
      m.geometry.computeBoundingBox();
      m.geometry.computeBoundingSphere();
    });
    this.facePitchApplied = true;
  }

  /**
   * Put the hat + eyelid bones under a pivot at the body-bone origin (ball center). The pivot is not
   * animated, so the pitch is stable: writing the bones directly would stack up, because the mixer
   * only rewrites a bone when its animated value changes.
   */
  private setupFacePitchPivot(): void {
    if (!this.bodyBone || this.facePitchPivot) return;
    const pivot = new THREE.Group();
    pivot.name = 'facePitchPivot';
    this.bodyBone.add(pivot);
    for (const bone of [this.hatBone, this.eyelidL, this.eyelidR]) {
      if (bone && bone.parent === this.bodyBone) pivot.attach(bone);
    }
    pivot.rotation.x = -THREE.MathUtils.degToRad(this.facePitchDeg);
    this.facePitchPivot = pivot;
  }

  public setEyeLookTarget(worldX: number | null, worldZ: number | null): void {
    this.eyeLookWorldX = worldX;
    this.eyeLookWorldZ = worldZ;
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
                    const isGlossy = /hat|helmet|brass|gold|visor|metal|crown|glove/i.test((sm.name || '') + ' ' + m.name);
                    if (isGlossy) {
                      sm.roughness = Math.min(sm.roughness ?? 0.4, 0.22);
                      sm.metalness = Math.max(sm.metalness ?? 0.2, 0.55);
                      sm.envMapIntensity = 1.35;
                    } else {
                      sm.envMapIntensity = 0.85;
                    }
                    applyCartoonCelShading(sm, {
                      rimStrength: 0.0,
                      rimDarken: 0.16,
                      celStrength: 0.65,
                    });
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
                  const isGlossy = /hat|helmet|brass|gold|visor|metal|crown|glove/i.test((sm.name || '') + ' ' + m.name);
                  if (isGlossy) {
                    sm.roughness = Math.min(sm.roughness ?? 0.4, 0.22);
                    sm.metalness = Math.max(sm.metalness ?? 0.2, 0.55);
                    sm.envMapIntensity = 1.35;
                  } else {
                    sm.envMapIntensity = 0.85;
                  }
                  applyCartoonCelShading(sm, {
                    rimStrength: 0.0,
                    rimDarken: 0.16,
                    celStrength: 0.65,
                  });
                  this.bodyMaterials.push(sm);
                }
              }
            }
          }
          if (obj.name === 'hand_socket.L' || obj.name === 'hand_socketL') this.leftSocket = obj;
          if (obj.name === 'hand_socket.R' || obj.name === 'hand_socketR') this.rightSocket = obj;
          if (obj.name === 'upper_arm.L' || obj.name === 'upper_armL') this.upperArmL = obj;
          if (obj.name === 'upper_arm.R' || obj.name === 'upper_armR') this.upperArmR = obj;
          if (obj.name === 'lower_arm.L' || obj.name === 'lower_armL') this.lowerArmL = obj;
          if (obj.name === 'lower_arm.R' || obj.name === 'lower_armR') this.lowerArmR = obj;
          if (obj.name === 'hand.L' || obj.name === 'handL') this.handBoneL = obj;
          if (obj.name === 'hand.R' || obj.name === 'handR') this.handBoneR = obj;
          if (obj.name === 'foot.L' || obj.name === 'footL') this.footBoneL = obj;
          if (obj.name === 'foot.R' || obj.name === 'footR') this.footBoneR = obj;
          if (obj.name === 'body') this.bodyBone = obj;
          if (
            obj instanceof THREE.Mesh &&
            obj.geometry?.attributes?.position &&
            /(Body|Hat|Helmet|Head|Torso|Chest|Cap|Visor|Belt|Pauldron)/i.test(obj.name) &&
            !/(Arm|Hand|Mitt|Gauntlet|Wrist|Decap)/i.test(obj.name)
          ) {
            const posAttr = obj.geometry.attributes.position;
            const stride = Math.max(1, Math.floor(posAttr.count / 64));
            for (let vi = 0; vi < posAttr.count; vi += stride) {
              this.bodySurfaceSamples.push({ mesh: obj, idx: vi });
            }
          }
          if (this.role === 'player') {
            if (obj.name === 'eyelid.L' || obj.name === 'eyelidL') this.eyelidL = obj;
            if (obj.name === 'hat') this.hatBone = obj;
            if (obj.name === 'eyelid.R' || obj.name === 'eyelidR') this.eyelidR = obj;
            if ((obj as THREE.Mesh).isMesh && obj.name.toLowerCase().includes('goopy_eyes')) {
              const mat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial;
              if (mat && mat.map) {
                mat.map = mat.map.clone();
                mat.map.wrapS = THREE.ClampToEdgeWrapping;
                mat.map.wrapT = THREE.ClampToEdgeWrapping;
                mat.map.needsUpdate = true;
                this.eyeMap = mat.map;
              }
            }
          }
        });

        for (const junk of studioJunk) {
          junk.removeFromParent();
        }
        this.modelGroup.add(model);
        this.mixer = new THREE.AnimationMixer(model);
        if (this.role === 'player') {
          this.applyFacePitchGeometry(model);
          if (this.facePitchApplied) this.setupFacePitchPivot();
        }

        for (const clip of gltf.animations) {
          const action = this.mixer.clipAction(clip);
          this.actions.set(clip.name, action);
          const stripped = clip.name.replace(/_(Goopy|Enemy|Heavy|Trickster)_Rig$/, '');
          if (stripped !== clip.name && !this.actions.has(stripped)) {
            this.actions.set(stripped, action);
          }
        }

        this.playClip('Idle', { loop: true, fade: 0.0 });
        this.mixer.update(0);
        if (this.role === 'enemy') {
          this.decapStumpMeshes = [];
          this.decapHeadMeshes = [];
          model.traverse((obj) => {
            if (!(obj as THREE.Mesh).isMesh) return;
            if (/^Decap_/i.test(obj.name)) {
              obj.visible = false;
              this.decapStumpMeshes.push(obj);
            } else if (/Helmet|Cap|Horns|Visor|Goggle|Eyes_|Brow_|Face_Line/i.test(obj.name)) {
              this.decapHeadMeshes.push(obj);
            }
          });
          this.damage = new EnemyDamageVisual();
          this.damage.attach(model, this.bodyMaterials);
          this.damage.setHealth(this.hpFrac);
        }
        // Build fast distributed vertex sample table for exact floor clamping & corpse settling
        this.groundSampleVerts = [];
        this.corpseSampleVerts = [];
        model.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (!m.isMesh || !m.geometry?.attributes?.position) return;
          if (/^Decap_/i.test(m.name)) return;
          const isOutline = /Outline/i.test(m.name) ||
            (!Array.isArray(m.material) && /Outline/i.test((m.material as THREE.Material | undefined)?.name ?? ''));
          const count = m.geometry.attributes.position.count;
          const step = Math.max(1, Math.floor(count / 32));
          for (let i = 0; i < count; i += step) {
            this.groundSampleVerts.push({ mesh: m, idx: i });
            if (!isOutline) {
              this.corpseSampleVerts.push({ mesh: m, idx: i });
            }
          }
        });
        this.corpseYSamples = new Float32Array(Math.max(this.corpseSampleVerts.length, this.groundSampleVerts.length));
        this.fallback.root.visible = false;
        this.loaded = true;
      })
      .catch((err) => {
        console.warn('[GltfCharacterVisual] Failed to load ' + url + ', using fallback rig:', err);
      });
  }

  /** Enemy HP fraction (0..1) drives progressive visual damage. */
  /** Clone the enemy's head/helmet/face meshes into a standalone physics group for decapitation. */
  public cloneDetachedHead(): THREE.Group {
    const group = new THREE.Group();
    const box = new THREE.Box3();
    const clones: THREE.Mesh[] = [];
    for (const obj of this.decapHeadMeshes) {
      const src = obj as THREE.Mesh;
      if (!src.geometry) continue;
      // Convert skinned mesh into a static Mesh clone so it tumbles freely in world space!
      const mat = Array.isArray(src.material)
        ? src.material.map((m) => m.clone())
        : (src.material as THREE.Material).clone();
      const staticMesh = new THREE.Mesh(src.geometry.clone(), mat);
      staticMesh.scale.setScalar(this.modelScale);
      clones.push(staticMesh);
      box.expandByObject(staticMesh);
    }
    const center = new THREE.Vector3();
    if (!box.isEmpty()) box.getCenter(center);
    for (const c of clones) {
      c.position.sub(center);
      group.add(c);
    }
    return group;
  }

  public setHealthFraction(frac: number): void {
    this.hpFrac = frac;
    this.damage?.setHealth(frac);
  }

  public triggerHitFlash(duration = 0.12, maxIntensity = 0.85): void {
    const isCin = this.cinematicClip !== null;
    this.hitFlashDuration = isCin ? Math.min(duration, 0.055) : duration;
    this.hitFlashMaxIntensity = isCin ? Math.min(maxIntensity, 0.18) : maxIntensity;
    this.hitFlashTimer = this.hitFlashDuration;
    if (!this.loaded) this.fallback.triggerHitFlash();
  }

  public triggerEvent(event: VisualEvent): void {
    if (!this.loaded) return;
    if (this.role === 'player') {
      if (event === 'perfect_parry') {
        this.eyeWideTimer = 0.34;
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

    if (state.state === 'heavy_charge') {
      this.playClip('Heavy_Charge', { loop: true, fade: 0.05, timeScale: 1.0 });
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
      if (speed > 4.4) {
        const runRate = THREE.MathUtils.clamp(speed / 6.8, 0.72, 1.42);
        this.playClip('Run', { loop: true, fade: 0.14, timeScale: runRate });
      } else {
        const walkRate = THREE.MathUtils.clamp(speed / 3.8, 0.55, 1.35);
        this.playClip('Walk', { loop: true, fade: 0.15, timeScale: walkRate });
      }
      return;
    }

    if (state.isExhausted) {
      this.playClip('Exhausted', { loop: true, fade: 0.15 });
    } else {
      this.playClip('Idle', { loop: true, fade: 0.15 });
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
      if (state.isKnockedDown) {
        this.playClip('Death', { loop: false, fade: 0.09, clamp: true });
        this.prevWasKnockedDown = true;
      } else {
        // Smooth get-up blend when rising from a counter knockdown
        const fade = this.prevWasKnockedDown ? 0.30 : 0.08;
        this.playClip('Stagger', { loop: true, fade });
        this.prevWasKnockedDown = false;
      }
      return;
    }
    this.prevWasKnockedDown = false;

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

    const chargeProg = state.heavyChargeProgress ?? 0;
    const chargeShakeX = chargeProg > 0.05 ? (Math.sin(this.animTime * 55) * 0.035 * chargeProg) : 0;
    const chargeShakeZ = chargeProg > 0.05 ? (Math.cos(this.animTime * 63) * 0.035 * chargeProg) : 0;
    const liftY = this.cinematicClip ? this.cinOrbitLiftY : 0;
    const backLean = this.cinematicClip ? this.cinOrbitBackLean : 0;
    this.root.position.set(state.x + chargeShakeX, (state.y ?? 0) + liftY, state.z + chargeShakeZ);
    this.root.rotation.y = state.rotation;
    this.root.scale.setScalar(Math.max(0.01, state.spawnScale));
    this.modelGroup.rotation.x = (state.tumbleX ?? 0) - backLean;
    this.shadowBlob.position.y = 0.015 - liftY;
    this.modelGroup.rotation.z = state.tumbleZ ?? 0;

    if (this.cinematicClip) {
      if (this.currentClip !== this.cinematicClip) {
        this.playClip(this.cinematicClip, { loop: false, fade: 0.04, timeScale: this.cinematicTimeScale, clamp: true, forceRestart: true });
      }
    } else if (this.role === 'player') {
      this.selectPlayerClip(state, dt);
    } else {
      this.selectEnemyClip(state, dt);
    }
    // Stage 4: Secondary motion impulses (disabled during cinematics & death)
    if (!this.cinematicClip && state.state !== 'dead') {
      if (state.state === 'attack_active' && this.prevState !== 'attack_active') {
        const isBig = state.attackName === 'HAYMAKER' || state.attackName === 'COUNTER' || state.attackName === 'HOOK';
        this.secSquashVel += isBig ? 2.1 : 1.35;
      }
      if (this.prevState === 'dodge' && state.state !== 'dodge') {
        // Snappy cartoon landing squash coming out of dodge roll
        this.secSquashVel -= 2.2;
      }
      if (state.state === 'hitstun' && this.prevState !== 'hitstun') {
        this.secSquashVel -= 1.85;
        this.secFlinchVel -= 5.2;
      }
    }

    this.prevState = state.state;
    this.prevAttackName = state.attackName;
    this.prevStateProgress = state.stateProgress;

    // Worn-down enemies breathe slower while idle (critical HP)
    if (this.damage && this.currentAction) {
      const tempo = this.damage.idleTempoScale(this.currentClip, state.state);
      if (tempo !== 1) this.currentAction.timeScale = tempo;
    }

    if (this.mixer) {
      this.mixer.update(dt);
    }
    if (this.role === 'player') {
      this.updateAliveEyes(state, dt);
      if (this.cinematicClip && this.cinStrikeHand && this.cinStrikeWeight > 0.005) {
        if (this.cinStrikeHand === 'both') {
          if (this.cinDualTargets) {
            this.applyCinematicArmAim('L', this.cinLeftTarget, this.cinStrikeWeight, this.cinStrikeMittBoost);
            this.applyCinematicArmAim('R', this.cinRightTarget, this.cinStrikeWeight, this.cinStrikeMittBoost);
          } else {
            const leftTgt = this.cinStrikeTarget.clone();
            const rightTgt = this.cinStrikeTarget.clone();
            // Slight lateral spread for two-hand grabs/slams
            const rightAxis = new THREE.Vector3(Math.cos(state.rotation), 0, -Math.sin(state.rotation));
            leftTgt.addScaledVector(rightAxis, -0.14);
            rightTgt.addScaledVector(rightAxis, 0.14);
            this.applyCinematicArmAim('L', leftTgt, this.cinStrikeWeight, this.cinStrikeMittBoost);
            this.applyCinematicArmAim('R', rightTgt, this.cinStrikeWeight, this.cinStrikeMittBoost);
          }
        } else {
          this.applyCinematicArmAim(
            this.cinStrikeHand === 'left' ? 'L' : 'R',
            this.cinStrikeTarget,
            this.cinStrikeWeight,
            this.cinStrikeMittBoost,
          );
        }
      }
    }
    // Crisp enemy head/body snap-away recoil on cinematic hit frames!
    if (this.role === 'enemy' && this.cinImpactTimer > 0) {
      this.cinImpactTimer = Math.max(0, this.cinImpactTimer - dt);
      const t = this.cinImpactTimer / Math.max(0.01, this.cinImpactDuration);
      const snap = Math.sin(Math.min(1, (1 - t) * 2.2) * Math.PI * 0.5) * t;
      if (this.bodyBone) {
        // Snap body backward away from incoming strike (local -X pitch tilts head back in glTF)
        const recoilAngle = -0.34 * this.cinImpactStrength * snap;
        const qRecoil = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), recoilAngle);
        this.bodyBone.quaternion.multiply(qRecoil);
      }
      // Subtle root push-back micro-jolt that decays back smoothly
      const pushDist = 0.09 * this.cinImpactStrength * snap;
      this.root.position.x += this.cinImpactDirX * pushDist;
      this.root.position.z += this.cinImpactDirZ * pushDist;
    }



    // Stage 4: Update damped 2nd-order secondary-motion springs (purely additive, zero effect during cinematics/death)
    const clampedDt = Math.min(Math.max(dt, 0.0001), 0.04);
    const activeSecondary = !this.cinematicClip && state.state !== 'dead';
    if (activeSecondary) {
      // Squash & stretch spring (stiffness 180, damping 15)
      this.secSquashVel += (-180 * this.secSquash - 15 * this.secSquashVel) * clampedDt;
      this.secSquash = THREE.MathUtils.clamp(this.secSquash + this.secSquashVel * clampedDt, -0.15, 0.15);

      // Enemy flinch recoil spring on bodyBone
      this.secFlinchVel += (-160 * this.secFlinch - 14 * this.secFlinchVel) * clampedDt;
      this.secFlinch = THREE.MathUtils.clamp(this.secFlinch + this.secFlinchVel * clampedDt, -0.35, 0.25);
      if (this.bodyBone && Math.abs(this.secFlinch) > 0.003) {
        this.secQ.setFromAxisAngle(this.secAxisX, this.secFlinch);
        this.bodyBone.quaternion.multiply(this.secQ);
      }

      // Subtle weighty acceleration lean & Goopy hat/knob overlap follow-through
      const fwdX = Math.sin(state.rotation);
      const fwdZ = Math.cos(state.rotation);
      const rightX = Math.cos(state.rotation);
      const rightZ = -Math.sin(state.rotation);
      const localFwd = state.vx * fwdX + state.vz * fwdZ;
      const localSide = state.vx * rightX + state.vz * rightZ;
      const targetLeanX = state.state === 'move' ? THREE.MathUtils.clamp(localFwd * 0.011, -0.075, 0.085) : 0;
      const targetLeanZ = state.state === 'move' ? THREE.MathUtils.clamp(-localSide * 0.012, -0.08, 0.08) : 0;
      const leanBlend = 1 - Math.exp(-10 * clampedDt);
      this.secLeanX += (targetLeanX - this.secLeanX) * leanBlend;
      this.secLeanZ += (targetLeanZ - this.secLeanZ) * leanBlend;
      if ((state.tumbleX ?? 0) === 0 && (state.tumbleZ ?? 0) === 0) {
        this.modelGroup.rotation.x = this.secLeanX;
        this.modelGroup.rotation.z = this.secLeanZ;
      }

      if (this.role === 'player' && this.hatFollowNodes.length > 0) {
        const ax = (state.vx - this.prevVx) / clampedDt;
        const az = (state.vz - this.prevVz) / clampedDt;
        const localAccFwd = THREE.MathUtils.clamp(ax * fwdX + az * fwdZ, -22, 22);
        const localAccSide = THREE.MathUtils.clamp(ax * rightX + az * rightZ, -22, 22);
        this.hatLagVelX += (-140 * this.hatLagX - 11 * this.hatLagVelX - localAccFwd * 0.14) * clampedDt;
        this.hatLagVelZ += (-140 * this.hatLagZ - 11 * this.hatLagVelZ + localAccSide * 0.14) * clampedDt;
        this.hatLagX = THREE.MathUtils.clamp(this.hatLagX + this.hatLagVelX * clampedDt, -0.16, 0.16);
        this.hatLagZ = THREE.MathUtils.clamp(this.hatLagZ + this.hatLagVelZ * clampedDt, -0.16, 0.16);
        for (const hn of this.hatFollowNodes) {
          hn.obj.rotation.x = hn.baseRotX + this.hatLagX;
          hn.obj.rotation.z = hn.baseRotZ + this.hatLagZ;
        }
      }
      this.prevVx = state.vx;
      this.prevVz = state.vz;
    } else {
      this.secSquash = 0;
      this.secSquashVel = 0;
      this.secFlinch = 0;
      this.secFlinchVel = 0;
      this.secLeanX = 0;
      this.secLeanZ = 0;
      if (this.role === 'player' && this.hatFollowNodes.length > 0) {
        for (const hn of this.hatFollowNodes) {
          hn.obj.rotation.x = hn.baseRotX;
          hn.obj.rotation.z = hn.baseRotZ;
        }
      }
    }

    let sx = 1;
    let sy = 1;
    let sz = 1;
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
      const t = Math.max(0, this.hitFlashTimer / Math.max(0.01, this.hitFlashDuration));
      const bump = this.role === 'player' ? 0.05 * t : (this.cinematicClip ? 0.13 * t : 0.10 * t);
      sx = 1 + bump;
      sy = 1 - bump;
      sz = 1 + bump;
    } else if (this.role === 'enemy' && state.state === 'attack_active') {
      sx = 0.95;
      sy = 0.96;
      sz = 1.1;
    }
    if (activeSecondary) {
      // Alive idle breathing + volume-preserving squash & stretch
      const breath = state.state === 'idle' ? Math.sin(this.animTime * 2.8) * 0.018 : 0;
      const totalY = Math.max(0.84, 1 + this.secSquash + breath);
      const invXZ = 1 / Math.sqrt(totalY);
      sx *= invXZ;
      sy *= totalY;
      sz *= invXZ;
    }
    this.modelGroup.scale.set(sx, sy, sz);

    let koFlash = 0;
    if (this.role === 'enemy' && state.decapitated && !this.decapitatedApplied) {
      this.decapitatedApplied = true;
      for (const m of this.decapHeadMeshes) m.visible = false;
      for (const m of this.decapStumpMeshes) m.visible = true;
    } else if (this.role === 'enemy' && !state.decapitated && this.decapitatedApplied) {
      this.decapitatedApplied = false;
      for (const m of this.decapHeadMeshes) m.visible = true;
      for (const m of this.decapStumpMeshes) m.visible = false;
    }

    if (this.damage) {
      const d = this.damage.update(state.state, dt, this.scene.userData.camera ?? null);
      if (d.scale !== 1) this.modelGroup.scale.multiplyScalar(d.scale);
      koFlash = d.flash;
      this.modelGroup.visible = !this.damage.isGone();
    }

    // Exact ground contact (post-scale): zero floor penetration during cinematics AND natural grounded corpse/knockdown settling
    const isRestingBody =
      this.role === 'enemy' &&
      (state.state === 'dead' || state.isKnockedDown) &&
      (state.y ?? 0) <= 0.025;
    if (this.cinematicClip) {
      this.corpseSettledTimer = 0;
      this.modelGroup.position.y = 0;
      const minY = this.sampleLowestWorldY();
      if (minY < -0.002) {
        this.groundOffsetY = -minY;
      } else {
        this.groundOffsetY *= Math.exp(-22 * dt);
        if (Math.abs(this.groundOffsetY) < 0.001) this.groundOffsetY = 0;
      }
      this.modelGroup.position.y = this.groundOffsetY;
    } else if (isRestingBody) {
      // Cache corpse settling after 0.65s so resting corpses don't re-skin vertices every frame on iPhone
      if (state.state !== 'dead' || this.corpseSettledTimer < 0.65) {
        this.modelGroup.position.y = 0;
        const bodyFloorY = this.sampleCorpseFloorY();
        const naturalSink = 0.055 * this.modelScale;
        const desiredOffset = -bodyFloorY - naturalSink;
        const blend = 1 - Math.exp(-22 * Math.max(dt, 0.001));
        this.groundOffsetY += (desiredOffset - this.groundOffsetY) * blend;
        if (state.state === 'dead') this.corpseSettledTimer += dt;
      }
      this.modelGroup.position.y = this.groundOffsetY;
    } else {
      this.corpseSettledTimer = 0;
      if (Math.abs(this.groundOffsetY) > 0.001) {
        this.groundOffsetY *= Math.exp(-18 * Math.max(dt, 0.001));
        if (Math.abs(this.groundOffsetY) < 0.001) this.groundOffsetY = 0;
        this.modelGroup.position.y = this.groundOffsetY;
      }
    }

    // Animation-driven footstep plant detector for Goopy (tracks actual foot.L / foot.R bone contacts!)
    if (this.role === 'player' && this.footBoneL && this.footBoneR) {
      this.footCooldownL = Math.max(0, this.footCooldownL - dt);
      this.footCooldownR = Math.max(0, this.footCooldownR - dt);
      this.footGlobalCooldown = Math.max(0, this.footGlobalCooldown - dt);
      const isLocomoting =
        !this.cinematicClip &&
        state.state === 'move' &&
        Math.hypot(state.vx, state.vz) > 0.55 &&
        (this.currentClip === 'Run' ||
          this.currentClip === 'Walk' ||
          this.currentClip === 'Strafe_L' ||
          this.currentClip === 'Strafe_R' ||
          this.currentClip === 'Strafe_Back');
      if (isLocomoting && dt > 0.0001) {
        this.root.updateMatrixWorld(true);
        const rootY = this.root.position.y;
        this.footBoneL.getWorldPosition(this._footTmpVec);
        const yL = this._footTmpVec.y - rootY;
        this.footBoneR.getWorldPosition(this._footTmpVec);
        const yR = this._footTmpVec.y - rootY;

        if (!this.footSamplesInit) {
          this.footPrevYL = yL;
          this.footPrevYR = yR;
          this.footPrevVelL = 0;
          this.footPrevVelR = 0;
          this.footFloorY = Math.min(yL, yR);
          this.footSamplesInit = true;
        } else {
          // Track lowest observed foot bone height smoothly (adapts to clip pivot)
          const minNow = Math.min(yL, yR);
          if (minNow < this.footFloorY) {
            this.footFloorY = minNow;
          } else {
            this.footFloorY += (minNow - this.footFloorY) * Math.min(1, dt * 0.35);
          }

          const liftThresh = this.footFloorY + 0.048;
          const plantThresh = this.footFloorY + 0.030;
          const valleyThresh = this.footFloorY + 0.068;

          const velL = (yL - this.footPrevYL) / dt;
          const velR = (yR - this.footPrevYR) / dt;

          if (yL > liftThresh) this.footLiftedL = true;
          if (yR > liftThresh) this.footLiftedR = true;

          const plantL =
            this.footLiftedL &&
            this.footCooldownL <= 0 &&
            this.footGlobalCooldown <= 0 &&
            (yL <= plantThresh || (this.footPrevVelL < -0.05 && velL >= -0.02 && yL <= valleyThresh));

          const plantR =
            this.footLiftedR &&
            this.footCooldownR <= 0 &&
            this.footGlobalCooldown <= 0 &&
            (yR <= plantThresh || (this.footPrevVelR < -0.05 && velR >= -0.02 && yR <= valleyThresh));

          if (plantL || plantR) {
            const foot: 'L' | 'R' = plantL && (!plantR || yL <= yR) ? 'L' : 'R';
            if (foot === 'L') {
              this.footLiftedL = false;
              this.footCooldownL = 0.14;
            } else {
              this.footLiftedR = false;
              this.footCooldownR = 0.14;
            }
            this.footGlobalCooldown = 0.09;
            this.pendingFootstep.foot = foot;
            this.pendingFootstep.footY = foot === 'L' ? yL : yR;
            this.pendingFootstep.clip = this.currentClip;
            this.pendingFootstep.clipTime = this.currentAction ? this.currentAction.time : 0;
            this.pendingFootstep.timeScale = this.currentAction ? this.currentAction.timeScale : 1;
            this.hasPendingFootstep = true;
          }

          this.footPrevYL = yL;
          this.footPrevYR = yR;
          this.footPrevVelL = velL;
          this.footPrevVelR = velR;
        }
      } else {
        this.footSamplesInit = false;
        this.footLiftedL = false;
        this.footLiftedR = false;
        this.hasPendingFootstep = false;
      }
    }

    const isEnemyWindup = this.role === 'enemy' && state.state === 'attack_windup';
    const isEnemyUnblockable =
      this.role === 'enemy' &&
      state.isUnblockable &&
      (state.state === 'attack_windup' || state.state === 'attack_active');
    const isEnemyParryableWindup = isEnemyWindup && !state.isUnblockable;
    // Sharp early flash during wind-up that stays crisp and readable even on Zip Goop's 0.20s flurry wind-ups
    const windupPop = isEnemyParryableWindup ? Math.max(0, 1 - state.stateProgress * 1.35) : 0;

    const isHeavyCharging = this.role === 'player' && state.state === 'heavy_charge';
    const emissiveHex =
      this.hitFlashTimer > 0 ? (this.cinematicClip ? 0xffe4c4 : 0xffffff) :
      isHeavyCharging ? 0xfb923c :
      isEnemyUnblockable ? 0xdc2626 :
      state.isCounterVulnerable ? 0xca8a04 :
      isEnemyParryableWindup ? (state.isFeint ? 0xfef08a : 0xfacc15) :
      state.isHyperArmored ? 0xd97706 :
      0x000000;

    const flashFrac = this.hitFlashTimer > 0 ? Math.max(0, this.hitFlashTimer / Math.max(0.01, this.hitFlashDuration)) : 0;
    const emissiveIntensity =
      this.hitFlashTimer > 0 ? (this.cinematicClip ? Math.min(0.09, this.hitFlashMaxIntensity) * flashFrac : this.hitFlashMaxIntensity * (0.35 + 0.65 * flashFrac)) :
      isHeavyCharging ? 0.14 + chargeProg * 0.42 + Math.abs(Math.sin(this.animTime * 24)) * 0.12 :
      isEnemyUnblockable
        ? 0.38 + Math.abs(Math.sin(this.animTime * 22)) * 0.45 :
      state.isCounterVulnerable ? 0.22 + Math.abs(Math.sin(this.animTime * 12)) * 0.22 :
      isEnemyParryableWindup
        ? (state.isFeint ? 0.09 + windupPop * 0.12 : 0.10 + windupPop * 0.16) :
      state.isHyperArmored ? 0.22 :
      0.0;

    const fadeAlpha = state.corpseFade !== undefined ? state.corpseFade : 1;
    for (const m of this.bodyMaterials) {
      if (koFlash > 0) {
        m.emissive.setHex(0xffffff);
        m.emissiveIntensity = (this.cinematicClip ? 0.18 : 0.9) * koFlash;
      } else {
        m.emissive.setHex(emissiveHex);
        m.emissiveIntensity = emissiveIntensity;
      }
      if (fadeAlpha < 0.99) {
        m.transparent = true;
        m.opacity = Math.max(0.01, fadeAlpha);
      }
    }

    const suppressIndicators = Boolean(state.hideIndicators || this.cinematicClip);

    this.lockRingGroup.visible =
      !suppressIndicators && this.role === 'enemy' && state.isLockedOn && state.state !== 'dead';
    if (this.lockRingGroup.visible) {
      this.lockRingGroup.rotation.y += dt * 1.9;
      const pulse = 1 + Math.sin(this.animTime * 8) * 0.05;
      this.lockRingGroup.scale.setScalar(pulse);
    }

    this.unblockableRing.visible =
      !suppressIndicators &&
      this.role === 'enemy' &&
      state.isUnblockable &&
      state.state === 'attack_windup';
    if (this.unblockableRing.visible) {
      const sizeScale = this.modelScale / 1.38;
      const p = (0.85 + Math.abs(Math.sin(this.animTime * 20)) * 0.32) * sizeScale;
      this.unblockableRing.scale.setScalar(p);
    }

    const showStars =
      !suppressIndicators &&
      !state.isKnockedDown &&
      ((this.role === 'enemy' && (state.isCounterVulnerable || state.state === 'stagger')) ||
        (this.role === 'player' && state.state === 'stagger'));
    this.staggerStarsGroup.visible = showStars && state.state !== 'dead';
    if (this.staggerStarsGroup.visible) {
      this.staggerStarsGroup.rotation.y += dt * 4.2;
      for (const child of this.staggerStarsGroup.children) {
        child.rotation.y = -this.staggerStarsGroup.rotation.y - this.root.rotation.y;
      }
    }

    if (!suppressIndicators && (state.state === 'block' || state.state === 'parry_active')) {
      this.guardArc.visible = true;
      this.guardArcMat.color.setHex(
        state.state === 'parry_active' ? 0x38bdf8 : this.role === 'enemy' ? 0xa855f7 : 0x60a5fa,
      );
      this.guardArcMat.opacity = state.state === 'parry_active' ? 0.72 : 0.42;
    } else {
      this.guardArc.visible = false;
    }

    this.shadowBlob.visible = fadeAlpha > 0.15;

  }

  private updateAliveEyes(state: EntityVisualState, dt: number): void {
    if (this.eyeWideTimer > 0) this.eyeWideTimer = Math.max(0, this.eyeWideTimer - dt);

    // 1. Smooth pupil tracking toward locked/nearest enemy or movement direction
    if (this.eyeMap) {
      let tgtU = 0;
      let tgtV = 0;
      let dx = 0;
      let dz = 0;
      if (this.eyeLookWorldX !== null && this.eyeLookWorldZ !== null) {
        dx = this.eyeLookWorldX - state.x;
        dz = this.eyeLookWorldZ - state.z;
      } else if (Math.hypot(state.vx, state.vz) > 0.5) {
        dx = state.vx;
        dz = state.vz;
      }
      const len = Math.hypot(dx, dz);
      if (len > 0.25 && state.state !== 'dead') {
        const fwdX = Math.sin(state.rotation);
        const fwdZ = Math.cos(state.rotation);
        const rightX = Math.cos(state.rotation);
        const rightZ = -Math.sin(state.rotation);
        const localSide = (dx / len) * rightX + (dz / len) * rightZ;
        const localFwd = (dx / len) * fwdX + (dz / len) * fwdZ;
        // Shift U opposite to look direction so texture pupil moves toward target
        tgtU = THREE.MathUtils.clamp(-localSide * 0.13, -0.13, 0.13);
        tgtV = THREE.MathUtils.clamp((localFwd - 0.65) * 0.06, -0.05, 0.06);
      }
      if (state.state === 'stagger') {
        tgtU = Math.sin(this.animTime * 9) * 0.10;
        tgtV = Math.cos(this.animTime * 7) * 0.05;
      }
      const k = 1 - Math.exp(-14 * dt);
      this.curEyeU += (tgtU - this.curEyeU) * k;
      this.curEyeV += (tgtV - this.curEyeV) * k;
      this.eyeMap.offset.set(this.curEyeU, this.curEyeV);
    }

    // 2. Periodic natural blinks (varied timing + occasional double-blink) & quick reactive expressions
    if (this.eyelidL && this.eyelidR) {
      let extraDegL = 0;
      let extraDegR = 0;

      const canBlink =
        state.state !== 'dead' &&
        state.state !== 'attack_active' &&
        !this.cinematicClip &&
        this.eyeWideTimer <= 0;

      if (this.blinkPhase > 0) {
        this.blinkPhase += dt / 0.14; // crisp 140ms blink
        if (this.blinkPhase >= 1) {
          this.blinkPhase = 0;
          if (this.doubleBlinkQueued) {
            this.doubleBlinkQueued = false;
            this.nextBlinkTimer = 0.14; // quick double blink!
          } else {
            this.nextBlinkTimer = 2.2 + Math.random() * 2.8;
          }
        } else {
          const b = Math.sin(this.blinkPhase * Math.PI);
          extraDegL += b * 17;
          extraDegR += b * 17;
        }
      } else if (canBlink) {
        this.nextBlinkTimer -= dt;
        if (this.nextBlinkTimer <= 0) {
          this.blinkPhase = 0.01;
          this.doubleBlinkQueued = Math.random() < 0.24;
        }
      }

      // Reactive eye expressions layered smoothly
      if (this.eyeWideTimer > 0) {
        extraDegL -= 6.5;
        extraDegR -= 6.5;
      } else if (state.state === 'hitstun') {
        extraDegL += 13;
        extraDegR += 13;
      } else if (state.state === 'stagger') {
        extraDegL -= 3;
        extraDegR += 9;
      } else if (state.isExhausted) {
        extraDegL += 7.5;
        extraDegR += 7.5;
      } else if (state.state === 'attack_windup' && state.attackName === 'HAYMAKER') {
        extraDegL += 6.0;
        extraDegR += 6.0;
      }

      if (extraDegL !== 0 || extraDegR !== 0) {
        // Eyelid bone rotates around local X to glide flush over Goopy's red ball
        this.eyelidL.rotation.x += THREE.MathUtils.degToRad(extraDegL);
        this.eyelidR.rotation.x += THREE.MathUtils.degToRad(extraDegR);
      }
    }
  }

  public getFistWorldPos(hand: HandSide, out: THREE.Vector3): THREE.Vector3 {
    if (!this.loaded) return this.fallback.getFistWorldPos(hand, out);
    const sock = hand === 'left' ? this.leftSocket : this.rightSocket;
    if (sock) return sock.getWorldPosition(out);
    return out.set(this.root.position.x, 1.0, this.root.position.z);
  }

  public dispose(): void {
    this.damage?.dispose();
    this.fallback.dispose();
    this.scene.remove(this.root);
  }
}
