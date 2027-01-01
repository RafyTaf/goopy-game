import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { SHIP_ROOMS, type RoomDef } from '../level/ShipLayout';
import type { NpcAnimMood } from '../story/types';

export type CaptiveState = 'captive' | 'freeing' | 'ready' | 'talking' | 'talked';

export interface CameraPose {
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
  fov: number;
}

const STUDIO_HELPER_RE = /^(studio|backdrop|floor|ground|light|camera|lamp|sun|area)/i;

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
  public readonly x = SHIP_ROOMS[2]?.captiveSpot?.x ?? 18.2;
  public readonly z = SHIP_ROOMS[2]?.captiveSpot?.z ?? 80.5;
  public readonly radius = 0.62;
  public readonly interactRadius = 3.15;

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

  // Intro pan state
  private panActive = false;
  private panDone = false;
  private panElapsed = 0;
  private readonly panDuration = 3.35;
  private panStartPos = new THREE.Vector3();
  private panStartLook = new THREE.Vector3();
  private panRoom: RoomDef | null = null;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    // Face slightly southwest toward the center of Engine Bay (8, 70)
    const spot = SHIP_ROOMS[2]?.captiveSpot;
    this.baseRotY = Math.atan2((spot?.faceX ?? 12.0) - this.x, (spot?.faceZ ?? 84.5) - this.z);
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
      new THREE.CylinderGeometry(0.85, 0.85, 2.0, 12),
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
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.groundRing = new THREE.Mesh(ringGeo, this.groundRingMat);
    this.groundRing.position.y = 0.04;
    this.cueGroup.add(this.groundRing);

    // Floating talk indicator (crisp speech bubble dot + downward chevron)
    this.chevronMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const chevShape = new THREE.Shape();
    chevShape.moveTo(0, -0.13);
    chevShape.lineTo(0.14, 0.06);
    chevShape.lineTo(0.06, 0.06);
    chevShape.lineTo(0, -0.02);
    chevShape.lineTo(-0.06, 0.06);
    chevShape.lineTo(-0.14, 0.06);
    chevShape.closePath();
    const chevMesh = new THREE.Mesh(new THREE.ShapeGeometry(chevShape), this.chevronMat);
    chevMesh.position.y = 0.0;
    this.chevronGroup.add(chevMesh);

    // Tiny glowing talk bubble pill right above chevron
    const dotGeo = new THREE.CircleGeometry(0.055, 16);
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.95, depthWrite: false });
    const dot = new THREE.Mesh(dotGeo, dotMat);
    dot.position.set(0, 0.16, 0.002);
    this.chevronGroup.add(dot);

    this.chevronGroup.position.set(0, 2.02, 0);
    this.cueGroup.add(this.chevronGroup);
    this.cueGroup.visible = false;
    this.root.add(this.cueGroup);

    this.scene.add(this.root);
    this.loadModel();
  }

  private loadModel(): void {
    const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || './';
    const url = `${base}models/npc_captive.glb`;
    const loader = new GLTFLoader();
    loader.load(
      url,
      (gltf) => {
        const sceneRoot = gltf.scene;
        const toRemove: THREE.Object3D[] = [];
        sceneRoot.traverse((obj) => {
          if (STUDIO_HELPER_RE.test(obj.name) || (obj as THREE.Light).isLight || (obj as THREE.Camera).isCamera) {
            toRemove.push(obj);
            return;
          }
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            m.castShadow = true;
            m.receiveShadow = true;
            m.frustumCulled = false;
          }
        });
        for (const r of toRemove) r.parent?.remove(r);

        this.modelGroup.remove(this.fallbackMesh);
        sceneRoot.scale.setScalar(1.12);
        this.modelGroup.add(sceneRoot);
        this.loaded = true;

        this.mixer = new THREE.AnimationMixer(sceneRoot);
        for (const clip of gltf.animations) {
          const action = this.mixer.clipAction(clip);
          this.actions.set(clip.name, action);
        }

        this.syncAnimForCurrentState();
      },
      undefined,
      (err) => {
        console.warn('[CaptiveNpc] Failed to load npc_captive.glb:', err);
      },
    );
  }

  private syncAnimForCurrentState(): void {
    if (this.state === 'captive') {
      this.playClip('Captive_Idle', true, 0.1);
    } else if (this.state === 'freeing') {
      this.playClip('Freed', false, 0.1);
    } else if (this.state === 'talking') {
      this.playClip('Talk', true, 0.18);
    } else if (this.state === 'talked') {
      this.playClip('Wave', true, 0.25);
    } else {
      this.playClip('Idle', true, 0.2);
    }
  }

  public playClip(name: string, loop = true, fadeSec = 0.2): void {
    if (!this.mixer) return;
    const action = this.actions.get(name);
    if (!action) return;
    if (this.currentClip === name && loop) return;

    action.reset();
    action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    action.clampWhenFinished = !loop;

    if (this.currentAction && this.currentAction !== action) {
      action.crossFadeFrom(this.currentAction, fadeSec, false);
    }
    action.play();
    this.currentAction = action;
    this.currentClip = name;
  }

  public setMood(mood: NpcAnimMood): void {
    this.playClip(mood, true, 0.22);
  }

  public resetForNewMission(): void {
    this.state = 'captive';
    this.panActive = false;
    this.panDone = false;
    this.panElapsed = 0;
    this.freeingTimer = 0;
    this.currentRotY = this.baseRotY;
    this.root.rotation.y = this.currentRotY;
    this.cueGroup.visible = false;
    this.syncAnimForCurrentState();
  }

  public onRoom3Cleared(): void {
    if (this.state !== 'captive') return;
    this.state = 'freeing';
    this.freeingTimer = 0.85;
    this.playClip('Freed', false, 0.12);
    this.spawnCuffShatterBurst();
  }

  private spawnCuffShatterBurst(): void {
    const geo = new THREE.OctahedronGeometry(0.065, 0);
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xf472b6 : 0x38bdf8,
        transparent: true,
        opacity: 0.95,
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.set(0, 0.82, 0.28);
      const ang = (i / 14) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 1.6 + Math.random() * 2.2;
      const vel = new THREE.Vector3(Math.cos(ang) * spd, 1.4 + Math.random() * 1.8, Math.sin(ang) * spd);
      this.burstGroup.add(m);
      this.burstParticles.push({ mesh: m, vel, life: 0.65 + Math.random() * 0.25 });
    }
  }

  public startDialogue(playerX: number, playerZ: number): void {
    if (this.state !== 'freeing' && this.state !== 'ready' && this.state !== 'talked') return;
    this.state = 'talking';
    this.cueGroup.visible = false;
    // Turn toward Goopy
    this.baseRotY = Math.atan2(playerX - this.x, playerZ - this.z);
    this.playClip('Talk', true, 0.18);
  }

  public endDialogue(): void {
    this.state = 'talked';
    this.playClip('Wave', true, 0.22);
  }

  public canInteract(): boolean {
    return this.state === 'freeing' || this.state === 'ready' || this.state === 'talked';
  }

  public isPlayerInRange(playerX: number, playerZ: number): boolean {
    if (!this.canInteract()) return false;
    return Math.hypot(playerX - this.x, playerZ - this.z) <= this.interactRadius;
  }

  public hitTestScreenPoint(ndcX: number, ndcY: number, camera: THREE.Camera): boolean {
    if (!this.canInteract()) return false;
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
    const hits = raycaster.intersectObject(this.hitCylinder, false);
    return hits.length > 0;
  }

  // ---- INTRO CAMERA PAN (Room 3 entry) ----

  public startIntroPan(room: RoomDef, currentCamPos: THREE.Vector3, currentLookAt: THREE.Vector3): boolean {
    if (this.panDone || this.state !== 'captive') return false;
    this.panActive = true;
    this.panDone = true;
    this.panElapsed = 0;
    this.panRoom = room;
    const b = room.bounds;
    const cx = (b.minX + b.maxX) * 0.5;
    const cz = (b.minZ + b.maxZ) * 0.5;
    // Guard against stale camera position (e.g. instant room warp): anchor start inside room
    if (Math.hypot(currentCamPos.x - cx, currentCamPos.z - cz) > 18) {
      this.panStartPos.set(cx, 5.05, b.maxZ - 0.5);
      this.panStartLook.set(cx, 1.05, cz + 2.0);
    } else {
      this.panStartPos.copy(currentCamPos);
      this.panStartLook.copy(currentLookAt);
    }
    return true;
  }

  public getPanElapsed(): number {
    return this.panElapsed;
  }

  public isPanActive(): boolean {
    return this.panActive;
  }

  public canSkipPan(): boolean {
    return this.panActive && this.panElapsed >= 0.25;
  }

  public skipIntroPan(): void {
    if (!this.panActive) return;
    this.panActive = false;
    this.panElapsed = this.panDuration;
  }

  public getIntroPanCamera(gameplayPos: THREE.Vector3, gameplayLook: THREE.Vector3, baseFov: number): CameraPose | null {
    if (!this.panActive || !this.panRoom) return null;
    const b = this.panRoom.bounds;

    // Heroic showcase pose inside Engine Bay showing bound Pip + nearby Titan & Brute
    const rawFocusPos = new THREE.Vector3(this.x - 4.2, 2.55, this.z + 4.4);
    const focusPos = new THREE.Vector3(
      clamp(rawFocusPos.x, b.minX + 0.9, b.maxX - 0.9),
      clamp(rawFocusPos.y, 1.6, 4.2),
      clamp(rawFocusPos.z, b.minZ + 0.9, b.maxZ - 0.9),
    );
    const focusLook = new THREE.Vector3(this.x - 0.55, 0.92, this.z - 0.15);

    const t = this.panElapsed;
    const tInEnd = 0.85;
    const tHoldEnd = 2.55;
    const tOutEnd = this.panDuration;

    const pos = new THREE.Vector3();
    const look = new THREE.Vector3();
    let fov = baseFov;

    if (t < tInEnd) {
      const k = easeInOutCubic(t / tInEnd);
      pos.lerpVectors(this.panStartPos, focusPos, k);
      look.lerpVectors(this.panStartLook, focusLook, k);
      fov = THREE.MathUtils.lerp(baseFov, baseFov - 6, k);
    } else if (t < tHoldEnd) {
      const h = (t - tInEnd) / (tHoldEnd - tInEnd);
      // Gentle slow drift-in during hold
      const driftPos = focusPos.clone().add(new THREE.Vector3(0.45 * h, -0.15 * h, -0.45 * h));
      driftPos.x = clamp(driftPos.x, b.minX + 0.9, b.maxX - 0.9);
      driftPos.z = clamp(driftPos.z, b.minZ + 0.9, b.maxZ - 0.9);
      pos.copy(driftPos);
      look.copy(focusLook);
      fov = baseFov - 6 - 1.5 * h;
    } else {
      const k = easeInOutCubic((t - tHoldEnd) / (tOutEnd - tHoldEnd));
      const holdEndPos = focusPos.clone().add(new THREE.Vector3(0.45, -0.15, -0.45));
      holdEndPos.x = clamp(holdEndPos.x, b.minX + 0.9, b.maxX - 0.9);
      holdEndPos.z = clamp(holdEndPos.z, b.minZ + 0.9, b.maxZ - 0.9);
      pos.lerpVectors(holdEndPos, gameplayPos, k);
      look.lerpVectors(focusLook, gameplayLook, k);
      fov = THREE.MathUtils.lerp(baseFov - 7.5, baseFov, k);
    }

    return { position: pos, lookAt: look, fov };
  }

  // ---- DIALOGUE TWO-SHOT CAMERA (clamped strictly inside Engine Bay) ----

  public getDialogueCamera(playerX: number, playerZ: number, room: RoomDef, baseFov: number): CameraPose {
    const b = room.bounds;
    const midX = (playerX + this.x) * 0.5;
    const midZ = (playerZ + this.z) * 0.5;
    const dx = this.x - playerX;
    const dz = this.z - playerZ;
    const len = Math.max(0.01, Math.hypot(dx, dz));
    // Perpendicular side vector, preferring the side closer to room center (8, 70)
    const perp1x = -dz / len;
    const perp1z = dx / len;
    const toCenterX = 8.0 - midX;
    const toCenterZ = 70.0 - midZ;
    const sign = perp1x * toCenterX + perp1z * toCenterZ >= 0 ? 1 : -1;

    const camX = clamp(midX + perp1x * sign * 3.85, b.minX + 0.85, b.maxX - 0.85);
    const camZ = clamp(midZ + perp1z * sign * 3.85 + 0.8, b.minZ + 0.85, b.maxZ - 0.85);

    return {
      position: new THREE.Vector3(camX, 2.05, camZ),
      lookAt: new THREE.Vector3(midX, 0.95, midZ),
      fov: baseFov - 6,
    };
  }

  public update(dt: number, playerX: number, playerZ: number, camera: THREE.Camera): void {
    this.animTime += dt;
    if (this.mixer) {
      this.mixer.update(dt);
    }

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
        this.playClip('Idle', true, 0.25);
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
      if (dist < 6.0 || this.state === 'talking') {
        targetRot = Math.atan2(playerX - this.x, playerZ - this.z);
      }
    }
    let diff = targetRot - this.currentRotY;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.currentRotY += diff * (1 - Math.exp(-6 * dt));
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
}
