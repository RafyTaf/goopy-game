import * as THREE from 'three';
import { applyCartoonCelShading } from '../visuals/StylizedMaterials';
import { getCharacterSuitNormalMap } from '../visuals/ProceduralTextures';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { SHIP_ROOMS, type RoomDef } from '../level/ShipLayout';
import type { NpcAnimMood } from '../story/types';

export type CaptiveState = 'captive' | 'freeing' | 'ready' | 'talking' | 'talked';

export interface CameraPose {
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
  fov: number;
}

export interface GuardSpot {
  x: number;
  z: number;
  rotY: number;
}

const STUDIO_HELPER_RE = /^(studio|backdrop|floor|ground|light|camera|lamp|sun|area)/i;

const IDLE_VARIATIONS: NpcAnimMood[] = [
  'Idle',
  'Idle_LookAround',
  'Idle_RubWrists',
  'Idle_ShiftWeight',
  'Idle_HoldSide',
  'Idle_Sigh',
];

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export class CaptiveNpc {
  public readonly root = new THREE.Group();
  public readonly roomIndex = 2; // Room 3: ENGINE BAY
  public readonly x: number;
  public readonly z: number;
  public readonly radius = 0.62;
  public readonly interactRadius = 3.25;

  public state: CaptiveState = 'captive';
  public loaded = false;

  private scene: THREE.Scene;
  private modelGroup = new THREE.Group();
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private currentAction: THREE.AnimationAction | null = null;
  private currentClip = '';

  private baseRotY: number;
  private currentRotY: number;
  private animTime = 0;
  private freeingTimer = 0;

  // Idle variation cycling
  private idleCycleTimer = 3.8;
  private idleCycleIdx = 0;
  private wavedAtPlayer = false;

  // Subtle visual interact cues (shown when freed & ready to talk)
  private cueGroup = new THREE.Group();
  private groundRing: THREE.Mesh;
  private groundRingMat: THREE.MeshBasicMaterial;
  private chevronGroup = new THREE.Group();
  private chevronMat: THREE.MeshBasicMaterial;
  private shadowBlob: THREE.Mesh;
  private hitCylinder: THREE.Mesh;

  // Cuff shatter burst particles on freeing
  private burstGroup = new THREE.Group();
  private burstParticles: { mesh: THREE.Mesh; vel: THREE.Vector3; life: number }[] = [];

  // Fallback mesh while GLB streams
  private fallbackMesh: THREE.Mesh;

  // Restraints: anchor ring on the floor behind Pip + chain links up to his bound wrists
  private restraintGroup = new THREE.Group();
  private chainLinks: THREE.Mesh[] = [];
  private cuffBone: THREE.Object3D | null = null;
  private cuffsMesh: THREE.Object3D | null = null;
  private droppedCuffs: { mesh: THREE.Object3D; vel: THREE.Vector3; spin: number; landed: boolean } | null = null;
  private anchorLocal = new THREE.Vector3(0, 0.06, -1.15);
  private chainDropTimer = 0;

  // Intro pan state
  private panActive = false;
  private static readonly INTRO_PAN_FACING = 1.7;
  private panDone = false;
  private panElapsed = 0;
  private readonly panDuration = 3.85;
  private panStartPos = new THREE.Vector3();
  private panStartLook = new THREE.Vector3();
  private panRoom: RoomDef | null = null;
  private panCalloutFired = false;
  private panShoveFired = false;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    const room = SHIP_ROOMS[this.roomIndex];
    const spot = room?.captiveSpot;
    const roomCenterX = room ? (room.bounds.minX + room.bounds.maxX) * 0.5 : 12.0;
    const roomCenterZ = room ? (room.bounds.minZ + room.bounds.maxZ) * 0.5 : 84.0;

    this.x = spot?.x ?? roomCenterX + 5.5;
    this.z = spot?.z ?? roomCenterZ - 3.5;
    this.baseRotY = Math.atan2((spot?.faceX ?? roomCenterX) - this.x, (spot?.faceZ ?? roomCenterZ) - this.z);
    this.currentRotY = this.baseRotY;

    this.root.position.set(this.x, 0, this.z);
    this.root.rotation.y = this.currentRotY;
    this.root.add(this.modelGroup);
    this.root.add(this.burstGroup);

    // Subtle ground shadow
    const shadowGeo = new THREE.CircleGeometry(0.55, 24);
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadowBlob = new THREE.Mesh(
      shadowGeo,
      new THREE.MeshBasicMaterial({ color: 0x050510, transparent: true, opacity: 0.42, depthWrite: false }),
    );
    this.shadowBlob.position.y = 0.025;
    this.root.add(this.shadowBlob);

    // Fallback capsule while GLB loads
    this.fallbackMesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.24, 0.72, 6, 12),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5 }),
    );
    this.fallbackMesh.position.y = 0.65;
    this.modelGroup.add(this.fallbackMesh);

    // Invisible generous click/tap hit cylinder
    this.hitCylinder = new THREE.Mesh(
      new THREE.CylinderGeometry(0.88, 0.88, 2.05, 12),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    this.hitCylinder.position.y = 1.0;
    this.root.add(this.hitCylinder);

    // Subtle interact cue: soft pulsing floor halo + small floating talk chevron
    const ringGeo = new THREE.RingGeometry(0.62, 0.82, 32);
    ringGeo.rotateX(-Math.PI / 2);
    this.groundRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.groundRing = new THREE.Mesh(ringGeo, this.groundRingMat);
    this.groundRing.position.y = 0.05;
    this.cueGroup.add(this.groundRing);

    this.chevronMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
    });
    const chevShape = new THREE.Shape();
    chevShape.moveTo(0, -0.14);
    chevShape.lineTo(0.14, 0.08);
    chevShape.lineTo(0.06, 0.08);
    chevShape.lineTo(0, -0.02);
    chevShape.lineTo(-0.06, 0.08);
    chevShape.lineTo(-0.14, 0.08);
    chevShape.closePath();
    const chevMesh = new THREE.Mesh(new THREE.ShapeGeometry(chevShape), this.chevronMat);
    this.chevronGroup.add(chevMesh);
    this.chevronGroup.position.set(0, 2.05, 0);
    this.cueGroup.add(this.chevronGroup);

    this.cueGroup.visible = false;
    this.root.add(this.cueGroup);

    this.scene.add(this.root);
    this.loadModel();
  }

  private loadModel(): void {
    const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || './';
    const loader = new GLTFLoader();
    loader.load(
      `${base}models/npc_captive.glb`,
      (gltf) => {
        const model = gltf.scene;
        const toRemove: THREE.Object3D[] = [];
        model.traverse((obj) => {
          if (STUDIO_HELPER_RE.test(obj.name)) {
            toRemove.push(obj);
          }
          if ((obj as THREE.Mesh).isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
        });
        for (const r of toRemove) r.parent?.remove(r);

        this.modelGroup.remove(this.fallbackMesh);
        model.scale.setScalar(1.0);
        this.modelGroup.add(model);

        this.mixer = new THREE.AnimationMixer(model);
        for (const clip of gltf.animations) {
          this.actions.set(clip.name, this.mixer.clipAction(clip));
        }

        model.traverse((obj) => {
          if (obj.name === 'cuffs') this.cuffBone = obj;
          if (obj.name === 'Energy_Cuffs') this.cuffsMesh = obj;
        });
        this.buildRestraints();

        this.loaded = true;
        if (this.state === 'captive') {
          this.playClip('Captive_Idle', true, 0);
        } else if (this.state === 'ready' || this.state === 'talked') {
          this.playClip('Idle', true, 0);
        }
      },
      undefined,
      () => {
        // Keep fallback capsule if GLB fails
      },
    );
  }

  public playClip(name: string, loop = true, fade = 0.22): void {
    const next = this.actions.get(name) ?? this.actions.get('Idle');
    if (!next) return;
    if (this.currentClip === name && this.currentAction === next && loop) return;

    next.reset();
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    next.clampWhenFinished = !loop;

    if (this.currentAction && this.currentAction !== next && fade > 0) {
      next.play();
      this.currentAction.crossFadeTo(next, fade, false);
    } else {
      if (this.currentAction) this.currentAction.stop();
      next.play();
    }
    this.currentAction = next;
    this.currentClip = name;
  }

  public setMood(mood: NpcAnimMood): void {
    if (this.state === 'captive') return;
    this.playClip(mood, true, 0.2);
  }

  public getHitMesh(): THREE.Object3D {
    return this.hitCylinder;
  }

  public canInteract(): boolean {
    return this.state === 'ready' || this.state === 'talked';
  }

  public isPlayerInRange(playerX: number, playerZ: number): boolean {
    if (!this.canInteract()) return false;
    return Math.hypot(playerX - this.x, playerZ - this.z) <= this.interactRadius;
  }

  public resetForNewMission(): void {
    this.state = 'captive';
    this.clearDroppedCuffs();
    this.panActive = false;
    this.panDone = false;
    this.panElapsed = 0;
    this.panCalloutFired = false;
    this.panShoveFired = false;
    this.freeingTimer = 0;
    this.wavedAtPlayer = false;
    this.idleCycleTimer = 3.8;
    this.idleCycleIdx = 0;
    this.cueGroup.visible = false;
    this.currentRotY = this.baseRotY;
    this.root.rotation.y = this.currentRotY;
    this.playClip('Captive_Idle', true, 0);
  }

  /**
   * Computes 2 menacing guard positions standing right beside/over Pip during the Room 3 intro pan,
   * derived dynamically from Pip's spot and room bounds (never hard-coded).
   */
  public getGuardPositions(room: RoomDef): GuardSpot[] {
    const b = room.bounds;
    const cx = (b.minX + b.maxX) * 0.5;
    const cz = (b.minZ + b.maxZ) * 0.5;
    const toCenterX = cx - this.x;
    const toCenterZ = cz - this.z;
    const len = Math.max(0.01, Math.hypot(toCenterX, toCenterZ));
    const dirX = toCenterX / len;
    const dirZ = toCenterZ / len;
    const perpX = -dirZ;
    const perpZ = dirX;

    // Guard 1: right beside Pip's left side, towering over him
    const g1x = clamp(this.x + dirX * 0.75 + perpX * 1.55, b.minX + 1.2, b.maxX - 1.2);
    const g1z = clamp(this.z + dirZ * 0.75 + perpZ * 1.55, b.minZ + 1.2, b.maxZ - 1.2);
    // Guard 2: flanking Pip's right side, boxing him in
    const g2x = clamp(this.x + dirX * 0.95 - perpX * 1.55, b.minX + 1.2, b.maxX - 1.2);
    const g2z = clamp(this.z + dirZ * 0.95 - perpZ * 1.55, b.minZ + 1.2, b.maxZ - 1.2);

    return [
      { x: g1x, z: g1z, rotY: Math.atan2(this.x - g1x, this.z - g1z) },
      { x: g2x, z: g2z, rotY: Math.atan2(this.x - g2x, this.z - g2z) },
    ];
  }

  public startIntroPan(room: RoomDef, camPos: THREE.Vector3, camLook: THREE.Vector3): void {
    if (this.panDone || this.state !== 'captive') return;
    this.panRoom = room;
    this.panActive = true;
    this.panDone = true;
    this.panElapsed = 0;
    this.panCalloutFired = false;
    this.panShoveFired = false;
    this.panStartPos.copy(camPos);
    this.panStartLook.copy(camLook);
  }

  public isPanActive(): boolean {
    return this.panActive;
  }

  public getPanElapsed(): number {
    return this.panElapsed;
  }

  public consumePanCallout(): boolean {
    if (!this.panActive || this.panCalloutFired || this.panElapsed < 0.72) return false;
    this.panCalloutFired = true;
    return true;
  }

  public consumePanGuardShove(): boolean {
    if (!this.panActive || this.panShoveFired || this.panElapsed < 1.35) return false;
    this.panShoveFired = true;
    return true;
  }

  public canSkipPan(): boolean {
    return this.panActive && this.panElapsed >= 0.35;
  }

  public hitTestScreenPoint(ndcX: number, ndcY: number, camera: THREE.Camera): boolean {
    if (!this.canInteract()) return false;
    const rc = new THREE.Raycaster();
    rc.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
    return rc.intersectObject(this.hitCylinder, false).length > 0;
  }

  public skipIntroPan(): void {
    if (!this.panActive) return;
    this.panActive = false;
  }

  public onRoom3Cleared(): void {
    if (this.state !== 'captive') return;
    this.state = 'freeing';
    this.freeingTimer = 1.25;
    this.playClip('Freed', false, 0.1);
    this.spawnCuffShatterBurst();
    this.dropRestraints();
  }

  public startDialogue(playerX: number, playerZ: number): void {
    this.state = 'talking';
    this.currentRotY = Math.atan2(playerX - this.x, playerZ - this.z);
    this.playClip('Talk_Gesture', true, 0.18);
  }

  public endDialogue(): void {
    this.state = 'talked';
    this.idleCycleTimer = 2.8;
    this.playClip('Wave', true, 0.22);
  }

  private spawnCuffShatterBurst(): void {
    const geo = new THREE.BoxGeometry(0.1, 0.1, 0.1);
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xf472b6 : 0x38bdf8,
        transparent: true,
        opacity: 1,
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.set(0, 0.85, 0.28);
      const ang = (Math.PI * 2 * i) / 16 + Math.random() * 0.25;
      const spd = 1.8 + Math.random() * 2.4;
      const vel = new THREE.Vector3(Math.cos(ang) * spd, 1.5 + Math.random() * 2.2, Math.sin(ang) * spd);
      this.burstGroup.add(m);
      this.burstParticles.push({ mesh: m, vel, life: 0.7 + Math.random() * 0.35 });
    }
  }

  // ---- INTRO PAN CAMERA (frames captive Pip + menacing guards around him!) ----

  public getIntroPanCamera(gameplayPos: THREE.Vector3, gameplayLook: THREE.Vector3, baseFov: number): CameraPose | null {
    if (!this.panActive || !this.panRoom) return null;
    const b = this.panRoom.bounds;

    // Pip's model faces local +Z, and his captive spot faces the room centre, so a camera on the
    // room-centre side sees his bowed head from above/behind. During the pan he is turned to face
    // the outer corner instead, and the camera sits low on that side: a low 3/4 front view that
    // looks up into his bruised face, with the chain behind him and both guards flanking him.
    const focusPos = new THREE.Vector3(
      clamp(this.x + 2.8, b.minX + 0.8, b.maxX - 0.8),
      0.42,
      clamp(this.z - 1.2, b.minZ + 0.8, b.maxZ - 0.8),
    );
    const focusLook = new THREE.Vector3(this.x - 1.4, 0.72, this.z + 0.3);
    // Wide enough that the far guard on the left stays in frame on 16:9 as well as on wide phones.
    const wideFov = Math.max(baseFov, 56);

    const t = this.panElapsed;
    const tInEnd = 0.85;
    const tHoldEnd = 3.05;
    const tOutEnd = this.panDuration;

    const pos = new THREE.Vector3();
    const look = new THREE.Vector3();
    let fov = baseFov;

    if (t < tInEnd) {
      const k = easeInOutCubic(t / tInEnd);
      pos.lerpVectors(this.panStartPos, focusPos, k);
      look.lerpVectors(this.panStartLook, focusLook, k);
      fov = THREE.MathUtils.lerp(baseFov, wideFov, k);
    } else if (t < tHoldEnd) {
      const h = (t - tInEnd) / (tHoldEnd - tInEnd);
      const driftPos = focusPos.clone().add(new THREE.Vector3(-0.25 * h, -0.04 * h, 0.12 * h));
      driftPos.x = clamp(driftPos.x, b.minX + 0.8, b.maxX - 0.8);
      driftPos.z = clamp(driftPos.z, b.minZ + 0.8, b.maxZ - 0.8);
      pos.copy(driftPos);
      look.copy(focusLook);
      fov = wideFov;
    } else {
      const k = easeInOutCubic((t - tHoldEnd) / (tOutEnd - tHoldEnd));
      const holdEndPos = focusPos.clone().add(new THREE.Vector3(-0.25, -0.04, 0.12));
      holdEndPos.x = clamp(holdEndPos.x, b.minX + 0.8, b.maxX - 0.8);
      holdEndPos.z = clamp(holdEndPos.z, b.minZ + 0.8, b.maxZ - 0.8);
      pos.lerpVectors(holdEndPos, gameplayPos, k);
      look.lerpVectors(focusLook, gameplayLook, k);
      fov = THREE.MathUtils.lerp(wideFov, baseFov, k);
    }

    return { position: pos, lookAt: look, fov };
  }

  // ---- DIALOGUE TWO-SHOT CAMERA (reframed so BOTH Goopy & Pip stand 100% ABOVE the dialogue box!) ----

  public getDialogueCamera(playerX: number, playerZ: number, room: RoomDef, baseFov: number): CameraPose {
    const b = room.bounds;
    const roomCx = (b.minX + b.maxX) * 0.5;
    const roomCz = (b.minZ + b.maxZ) * 0.5;

    const midX = (playerX + this.x) * 0.5;
    const midZ = (playerZ + this.z) * 0.5;
    const dx = this.x - playerX;
    const dz = this.z - playerZ;
    const len = Math.max(0.01, Math.hypot(dx, dz));

    // Perpendicular side vector, preferring the side closer to room center so camera never backs into a wall
    const perp1x = -dz / len;
    const perp1z = dx / len;
    const toCenterX = roomCx - midX;
    const toCenterZ = roomCz - midZ;
    const sign = perp1x * toCenterX + perp1z * toCenterZ >= 0 ? 1 : -1;

    // Pull back cleanly (5.1m) + slightly higher eye level + lower lookAt.y (0.28)
    // Lower lookAt.y pushes both characters UP into the upper 60% of the viewport, well above the bottom dialogue box
    // on desktop (1280x720), phone landscape (844x390), and iPad (1180x820)!
    const camDist = 5.15;
    const camX = clamp(midX + perp1x * sign * camDist, b.minX + 1.0, b.maxX - 1.0);
    const camZ = clamp(midZ + perp1z * sign * camDist + 0.35, b.minZ + 1.0, b.maxZ - 1.0);

    return {
      position: new THREE.Vector3(camX, 1.92, camZ),
      lookAt: new THREE.Vector3(midX, 0.28, midZ),
      fov: baseFov - 1,
    };
  }

  public update(dt: number, playerX: number, playerZ: number, camera: THREE.Camera): void {
    this.animTime += dt;
    if (this.mixer) {
      this.mixer.update(dt);
    }
    this.updateRestraints(dt);

    if (this.panActive) {
      this.panElapsed += dt;
      if (this.panElapsed >= this.panDuration) {
        this.panActive = false;
      }
    }

    if (this.state === 'freeing') {
      this.freeingTimer -= dt;
      if (this.freeingTimer <= 0) {
        this.state = 'ready';
        this.idleCycleTimer = 2.6;
        this.playClip('Idle_RubWrists', true, 0.25);
      }
    }

    // Cycle naturally through Pip's idle variations when freed & standing around
    if (this.state === 'ready' || this.state === 'talked') {
      const dist = Math.hypot(playerX - this.x, playerZ - this.z);
      if (this.state === 'ready' && !this.wavedAtPlayer && dist < 5.6) {
        this.wavedAtPlayer = true;
        this.playClip('Wave', true, 0.22);
        this.idleCycleTimer = 2.8;
      } else {
        this.idleCycleTimer -= dt;
        if (this.idleCycleTimer <= 0) {
          this.idleCycleIdx = (this.idleCycleIdx + 1) % IDLE_VARIATIONS.length;
          this.playClip(IDLE_VARIATIONS[this.idleCycleIdx], true, 0.3);
          this.idleCycleTimer = 3.6 + Math.random() * 1.8;
        }
      }
    }

    // Update cuff shatter particles
    for (let i = this.burstParticles.length - 1; i >= 0; i--) {
      const p = this.burstParticles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.burstGroup.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.burstParticles.splice(i, 1);
        continue;
      }
      p.vel.y -= 6.5 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += 7 * dt;
      p.mesh.rotation.y += 5 * dt;
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = clamp(p.life * 1.4, 0, 1);
    }

    // Smoothly turn toward player when ready, talking, or talked
    let targetRot = this.baseRotY;
    if (this.state === 'ready' || this.state === 'talking' || this.state === 'talked') {
      const dist = Math.hypot(playerX - this.x, playerZ - this.z);
      if (dist < 6.5 || this.state === 'talking') {
        targetRot = Math.atan2(playerX - this.x, playerZ - this.z);
      }
    }
    let diff = targetRot - this.currentRotY;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.currentRotY += diff * (1 - Math.exp(-6 * dt));
    if (this.panActive) {
      // Turn to face the intro camera (outer corner) while the pan runs; eases back afterwards.
      this.currentRotY = CaptiveNpc.INTRO_PAN_FACING;
    }
    this.root.rotation.y = this.currentRotY;

    // Subtle visual interact cue when ready (and dimmer when already talked)
    const showCue = this.state === 'ready' || this.state === 'talked';
    this.cueGroup.visible = showCue;
    if (showCue) {
      const pulse = 0.5 + 0.5 * Math.sin(this.animTime * 3.4);
      const isFresh = this.state === 'ready';
      const ringScale = 0.96 + 0.08 * pulse;
      this.groundRing.scale.set(ringScale, ringScale, 1);
      this.groundRingMat.opacity = isFresh ? 0.36 + 0.28 * pulse : 0.16 + 0.12 * pulse;
      this.groundRingMat.color.setHex(isFresh ? 0x38bdf8 : 0x94a3b8);

      this.chevronGroup.position.y = 2.02 + Math.sin(this.animTime * 3.2) * 0.08;
      this.chevronGroup.quaternion.copy(camera.quaternion);
      this.chevronMat.opacity = isFresh ? 0.78 + 0.22 * pulse : 0.42 + 0.18 * pulse;
    }
  }

  private buildRestraints(): void {
    this.root.add(this.restraintGroup);
    const steel = new THREE.MeshStandardMaterial({ color: 0x9aa3b2, roughness: 0.3, metalness: 0.8 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2b2f3a, roughness: 0.5, metalness: 0.7 });

    // Floor anchor plate + ring behind Pip (local -Z is behind him)
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.05, 16), dark);
    plate.position.set(this.anchorLocal.x, 0.025, this.anchorLocal.z);
    this.restraintGroup.add(plate);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 8, 18), steel);
    ring.position.set(this.anchorLocal.x, 0.1, this.anchorLocal.z);
    this.restraintGroup.add(ring);
    // Short post so the anchor reads as bolted to the deck
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.12, 10), steel);
    post.position.set(this.anchorLocal.x, 0.06, this.anchorLocal.z);
    this.restraintGroup.add(post);

    const linkGeo = new THREE.TorusGeometry(0.06, 0.019, 6, 14);
    for (let i = 0; i < 9; i++) {
      const link = new THREE.Mesh(linkGeo, steel);
      link.castShadow = true;
      this.chainLinks.push(link);
      this.restraintGroup.add(link);
    }
    this.restraintGroup.visible = this.state === 'captive';
  }

  private dropRestraints(): void {
    // Chain falls slack onto the floor and fades from view shortly after
    this.chainDropTimer = 2.2;
    // The skinned cuffs are hidden and replaced by a loose copy that drops to the floor
    if (this.cuffsMesh && this.cuffBone) {
      this.root.updateMatrixWorld(true);
      const copy = this.cuffsMesh.clone();
      copy.name = 'Dropped_Cuffs';
      const wp = new THREE.Vector3();
      const wq = new THREE.Quaternion();
      const ws = new THREE.Vector3();
      this.cuffBone.matrixWorld.decompose(wp, wq, ws);
      this.scene.add(copy);
      copy.position.copy(wp);
      copy.quaternion.copy(wq);
      copy.scale.set(1, 1, 1);
      this.cuffsMesh.visible = false;
      this.droppedCuffs = {
        mesh: copy,
        vel: new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.9, -0.9).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.baseRotY),
        spin: 5,
        landed: false,
      };
    }
  }

  private clearDroppedCuffs(): void {
    if (this.droppedCuffs) {
      this.scene.remove(this.droppedCuffs.mesh);
      this.droppedCuffs = null;
    }
    if (this.cuffsMesh) this.cuffsMesh.visible = true;
    this.chainDropTimer = 0;
    this.restraintGroup.visible = true;
    for (const l of this.chainLinks) l.scale.setScalar(1);
  }

  private updateRestraints(dt: number): void {
    const captive = this.state === 'captive';
    if (this.chainDropTimer > 0) {
      this.chainDropTimer -= dt;
      if (this.chainDropTimer <= 0) this.restraintGroup.visible = false;
    }
    if (this.restraintGroup.visible && this.chainLinks.length) {
      const a = new THREE.Vector3(this.anchorLocal.x, 0.12, this.anchorLocal.z);
      this.root.localToWorld(a);
      const b = new THREE.Vector3();
      if (captive && this.cuffBone) {
        this.cuffBone.getWorldPosition(b);
      } else {
        // freed: chain lies slack on the floor from the anchor toward where he knelt
        b.copy(new THREE.Vector3(0, 0.05, -0.35));
        this.root.localToWorld(b);
      }
      const n = this.chainLinks.length;
      const sag = captive ? 0.22 : 0.0;
      const up = new THREE.Vector3(0, 1, 0);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const p = new THREE.Vector3().lerpVectors(a, b, t);
        p.y -= Math.sin(t * Math.PI) * sag;
        if (!captive) p.y = 0.035;
        const link = this.chainLinks[i];
        link.position.copy(this.restraintGroup.worldToLocal(p));
        const dir = new THREE.Vector3().subVectors(b, a).normalize();
        link.quaternion.setFromUnitVectors(up, dir);
        // alternate link orientation like real chain
        if (i % 2 === 1) link.rotateY(Math.PI / 2);
        if (this.chainDropTimer > 0) link.scale.setScalar(Math.min(1, this.chainDropTimer / 0.6));
      }
    }

    if (this.droppedCuffs) {
      const d = this.droppedCuffs;
      if (!d.landed) {
        d.vel.y -= 7.5 * dt;
        d.mesh.position.addScaledVector(d.vel, dt);
        d.mesh.rotation.x += d.spin * dt;
        d.mesh.rotation.z += d.spin * 0.6 * dt;
        if (d.mesh.position.y <= 0.05 && d.vel.y < 0) {
          d.mesh.position.y = 0.05;
          d.landed = true;
        }
      }
    }
  }

  /** Debug: lowest world Y of Pip's body meshes and his state. */
  public getGroundingDebug(): Record<string, unknown> {
    this.root.updateMatrixWorld(true);
    let low = Infinity;
    let lowName = '';
    const box = new THREE.Box3();
    this.modelGroup.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.visible) return;
      if (m.name === 'Energy_Cuffs' && this.state !== 'captive') return;
      box.setFromObject(m);
      if (box.min.y < low) {
        low = box.min.y;
        lowName = m.name;
      }
    });
    return { state: this.state, clip: this.currentClip, lowestY: low, lowestMesh: lowName, rootY: this.root.position.y };
  }
}
