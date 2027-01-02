import * as THREE from 'three';
import { GpuParticleSystem } from './GpuParticles';

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  startScale: number;
  gravity: number;
  spin: number;
  isDust?: boolean;
  isBlood?: boolean;
  splatOnLand?: boolean;
}

interface BloodPool {
  mesh: THREE.Mesh;
  radius: number;
  maxRadius: number;
  growSpeed: number;
}

interface DetachedHead {
  group: THREE.Group;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  settled: boolean;
  resolveCollision?: (pos: { x: number; z: number }, radius: number) => void;
}

interface ExpandingRing {
  mesh: THREE.Mesh;
  inkMesh: THREE.Mesh;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
}

interface PunchStreak {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface GroundTelegraph {
  outerRing: THREE.Mesh;
  fillDisc: THREE.Mesh;
}

function createStarGeo(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.24);
  shape.lineTo(0.075, 0.075);
  shape.lineTo(0.24, 0);
  shape.lineTo(0.075, -0.075);
  shape.lineTo(0, -0.24);
  shape.lineTo(-0.075, -0.075);
  shape.lineTo(-0.24, 0);
  shape.lineTo(-0.075, 0.075);
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

export class EffectsManager {
  public readonly gpuParticles: GpuParticleSystem;
  private scene: THREE.Scene;
  private particles: Particle[] = [];
  private rings: ExpandingRing[] = [];
  private streaks: PunchStreak[] = [];
  private telegraphs = new Map<string, GroundTelegraph>();
  private bloodSplats: THREE.Mesh[] = [];
  private bloodPools: BloodPool[] = [];
  private detachedHeads: DetachedHead[] = [];
  private suppressFlatEffects = false;

  private sparkGeo = new THREE.OctahedronGeometry(0.11, 0);
  private bloodDropGeo = new THREE.SphereGeometry(0.085, 7, 6);
  private bloodSplatGeo = this.createBloodSplatGeo();
  private bloodPoolGeo = new THREE.CircleGeometry(1.0, 24);
  private starGeo = createStarGeo();
  private dustGeo = new THREE.SphereGeometry(0.24, 10, 8);
  private ringGeo = new THREE.RingGeometry(0.78, 1.0, 28);
  private inkRingGeo = new THREE.RingGeometry(0.73, 1.05, 28);
  private telegraphRingGeo = new THREE.RingGeometry(0.90, 1.0, 36);
  private telegraphDiscGeo = new THREE.CircleGeometry(1.0, 36);
  private flashGeo = new THREE.SphereGeometry(0.32, 12, 10);
  private streakGeo = new THREE.RingGeometry(0.95, 1.62, 20, 1, -Math.PI * 0.44, Math.PI * 0.88);
  private trailGeo = new THREE.PlaneGeometry(1, 1);

  private createBloodSplatGeo(): THREE.BufferGeometry {
    const shape = new THREE.Shape();
    const lobes = 9;
    for (let i = 0; i <= lobes * 4; i++) {
      const a = (i / (lobes * 4)) * Math.PI * 2;
      const r = 0.72 + Math.sin(a * lobes) * 0.22 + Math.cos(a * 4) * 0.12;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    return new THREE.ShapeGeometry(shape);
  }

  public clearBloodDecals(): void {
    for (const m of this.bloodSplats) {
      this.scene.remove(m);
      (m.material as THREE.Material).dispose();
    }
    this.bloodSplats = [];
    for (const p of this.bloodPools) {
      this.scene.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.bloodPools = [];
    for (const h of this.detachedHeads) {
      this.scene.remove(h.group);
    }
    this.detachedHeads = [];
  }

  public spawnDecapitatedHead(
    headGroup: THREE.Group,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    resolveCollision?: (pos: { x: number; z: number }, radius: number) => void,
  ): void {
    const maxHeads = 14;
    if (this.detachedHeads.length >= maxHeads) {
      const oldest = this.detachedHeads.shift()!;
      this.scene.remove(oldest.group);
    }
    headGroup.position.set(x, y, z);
    this.scene.add(headGroup);
    this.detachedHeads.push({
      group: headGroup,
      x,
      y,
      z,
      vx,
      vy,
      vz,
      rx: (Math.random() - 0.5) * 14 + 6,
      ry: (Math.random() - 0.5) * 12,
      rz: (Math.random() - 0.5) * 14 - 5,
      settled: false,
      resolveCollision,
    });
  }

  public spawnFloorBloodSplat(x: number, z: number, scale = 0.42): void {
    const maxSplats = 140;
    if (this.bloodSplats.length >= maxSplats) {
      const oldest = this.bloodSplats.shift()!;
      this.scene.remove(oldest);
      (oldest.material as THREE.Material).dispose();
    }
    const colors = [0x991b1b, 0xb91c1c, 0x7f1d1d, 0xdc2626];
    const color = colors[Math.floor(Math.random() * colors.length)];
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const mesh = new THREE.Mesh(this.bloodSplatGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = Math.random() * Math.PI * 2;
    const sx = scale * (0.75 + Math.random() * 0.55);
    const sz = scale * (0.75 + Math.random() * 0.55);
    mesh.scale.set(sx, sz, 1);
    mesh.position.set(x, 0.024 + (this.bloodSplats.length % 7) * 0.0005, z);
    this.scene.add(mesh);
    this.bloodSplats.push(mesh);
  }

  public spawnBloodPool(x: number, z: number, maxRadius = 1.25): void {
    const maxPools = 28;
    if (this.bloodPools.length >= maxPools) {
      const oldest = this.bloodPools.shift()!;
      this.scene.remove(oldest.mesh);
      (oldest.mesh.material as THREE.Material).dispose();
    }
    const mat = new THREE.MeshBasicMaterial({
      color: 0x6b0f14,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const mesh = new THREE.Mesh(this.bloodPoolGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = Math.random() * Math.PI * 2;
    mesh.scale.set(0.18, 0.14, 1);
    mesh.position.set(x, 0.021 + (this.bloodPools.length % 5) * 0.0004, z);
    this.scene.add(mesh);
    this.bloodPools.push({
      mesh,
      radius: 0.18,
      maxRadius,
      growSpeed: maxRadius * 0.55,
    });
  }

  public spawnBloodSpurt(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    intensity: 'light' | 'heavy' | 'brutal' | 'fountain' = 'light',
  ): void {
    const count =
      intensity === 'fountain' ? 28 :
      intensity === 'brutal' ? 20 :
      intensity === 'heavy' ? 14 : 8;
    const speedBase =
      intensity === 'fountain' ? 5.2 :
      intensity === 'brutal' ? 6.8 :
      intensity === 'heavy' ? 5.6 : 4.0;
    const len = Math.hypot(dirX, dirZ) || 1;
    const dx = dirX / len;
    const dz = dirZ / len;
    const palette = [0xdc2626, 0xb91c1c, 0x991b1b, 0xef4444];

    // Crisp HDR crimson blood glint droplets on the GPU particle pool
    this.gpuParticles.emitBurst(x, y, z, 0xff2233, Math.min(16, Math.max(5, Math.floor(count * 0.7))), {
      speedMin: speedBase * 0.65,
      speedMax: speedBase * 1.35,
      life: 0.42,
      size: 0.85,
      gravity: 16.0,
      stretch: 2.2,
      hdrBoost: 1.3,
    });
    for (let i = 0; i < count; i++) {
      const spread = intensity === 'fountain' ? Math.PI * 2 : 1.05;
      const baseAngle = Math.atan2(dx, dz);
      const angle = baseAngle + (Math.random() - 0.5) * spread;
      const spd = speedBase * (0.45 + Math.random() * 0.85);
      const mat = new THREE.MeshBasicMaterial({
        color: palette[i % palette.length],
        transparent: true,
        opacity: 0.96,
      });
      const mesh = new THREE.Mesh(this.bloodDropGeo, mat);
      const startScale = (intensity === 'brutal' || intensity === 'fountain' ? 1.15 : 0.85) * (0.65 + Math.random() * 0.75);
      mesh.scale.set(startScale * 0.75, startScale * 1.45, startScale * 0.75);
      mesh.position.set(
        x + (Math.random() - 0.5) * 0.25,
        y + (Math.random() - 0.5) * 0.25,
        z + (Math.random() - 0.5) * 0.25,
      );
      this.scene.add(mesh);
      const life = 0.34 + Math.random() * 0.28;
      this.particles.push({
        mesh,
        vx: Math.sin(angle) * spd,
        vy: (intensity === 'fountain' ? 4.8 : 2.2) + Math.random() * (intensity === 'fountain' ? 4.2 : 3.4),
        vz: Math.cos(angle) * spd,
        life,
        maxLife: life,
        startScale,
        gravity: 16.5,
        spin: (Math.random() - 0.5) * 14,
        isBlood: true,
        splatOnLand: i < (intensity === 'light' ? 2 : intensity === 'heavy' ? 4 : 6),
      });
    }
  }

  public spawnWallSlamImpact(x: number, y: number, z: number, nx: number, nz: number): void {
    this.spawnDustPuff(x, z, 8, 0.52);
    this.spawnSparks(x, y, z, 0xfde047, 12, 3.5, 8.5, 1.0);
    this.spawnBloodSpurt(x, y, z, nx, nz, 'heavy');
    this.spawnFloorBloodSplat(x + nx * 0.35, z + nz * 0.35, 0.58);
    this.spawnImpactRing(x, 0.14, z, 0xfb923c, 0.35, 2.3, 0.24, false);
  }

  constructor(scene: THREE.Scene) {
    this.gpuParticles = new GpuParticleSystem(scene);
    this.scene = scene;
  }

  /** Clear lingering horizontal rings/streaks and suppress new flat quads during low side-on cinematics. */
  public setCinematicMode(active: boolean): void {
    this.suppressFlatEffects = active;
    if (active) this.clearFlatEffects();
  }

  public clearFlatEffects(): void {
    for (const s of this.streaks) {
      this.scene.remove(s.mesh);
      (s.mesh.material as THREE.Material).dispose();
    }
    this.streaks.length = 0;
    for (const r of this.rings) {
      this.scene.remove(r.mesh);
      this.scene.remove(r.inkMesh);
      (r.mesh.material as THREE.Material).dispose();
      (r.inkMesh.material as THREE.Material).dispose();
    }
    this.rings.length = 0;
    this.clearAllGroundTelegraphs();
  }

  /** Show/update an exact-radius floor danger ring + fill disc during unblockable windups. */
  public updateGroundTelegraph(
    key: string,
    x: number,
    z: number,
    radius: number,
    fillProgress: number,
    color = 0xef4444,
  ): void {
    if (this.suppressFlatEffects) {
      this.clearGroundTelegraph(key);
      return;
    }
    let entry = this.telegraphs.get(key);
    if (!entry) {
      const outerMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const fillMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const outerRing = new THREE.Mesh(this.telegraphRingGeo, outerMat);
      outerRing.rotation.x = -Math.PI / 2;
      const fillDisc = new THREE.Mesh(this.telegraphDiscGeo, fillMat);
      fillDisc.rotation.x = -Math.PI / 2;
      this.scene.add(outerRing);
      this.scene.add(fillDisc);
      entry = { outerRing, fillDisc };
      this.telegraphs.set(key, entry);
    }
    const clampedFill = Math.max(0.08, Math.min(1, fillProgress));
    entry.outerRing.position.set(x, 0.055, z);
    entry.outerRing.scale.setScalar(radius);
    (entry.outerRing.material as THREE.MeshBasicMaterial).opacity = 0.65 + 0.35 * clampedFill;

    entry.fillDisc.position.set(x, 0.045, z);
    entry.fillDisc.scale.setScalar(radius * clampedFill);
    (entry.fillDisc.material as THREE.MeshBasicMaterial).opacity = 0.14 + 0.22 * clampedFill;
  }

  public clearGroundTelegraph(key: string): void {
    const entry = this.telegraphs.get(key);
    if (!entry) return;
    this.scene.remove(entry.outerRing);
    this.scene.remove(entry.fillDisc);
    (entry.outerRing.material as THREE.Material).dispose();
    (entry.fillDisc.material as THREE.Material).dispose();
    this.telegraphs.delete(key);
  }

  public clearAllGroundTelegraphs(): void {
    for (const key of Array.from(this.telegraphs.keys())) {
      this.clearGroundTelegraph(key);
    }
  }

  /** Crisp expanding shockwave ring + dust + sparks matching the exact ground-pound damage radius. */
  public spawnGroundPoundShockwave(
    x: number,
    z: number,
    startRadius: number,
    maxRadius: number,
    duration: number,
  ): void {
    this.spawnImpactRing(x, 0.08, z, 0xff4d4d, startRadius, maxRadius, duration);
    this.spawnImpactRing(x, 0.06, z, 0xfde047, startRadius * 0.75, maxRadius * 0.94, duration * 0.92);
    this.spawnDustPuff(x, z, 10, 0.55);
    this.spawnSparks(x, 0.25, z, 0xfb923c, 12, 3.2, 7.2, 0.95);
  }

  public spawnFistTrail(
    from: THREE.Vector3,
    to: THREE.Vector3,
    color: number,
    width = 0.22,
  ): void {
    if (this.suppressFlatEffects) return;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.04) return;

    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.trailGeo, mat);
    mesh.position.set((from.x + to.x) * 0.5, (from.y + to.y) * 0.5, (from.z + to.z) * 0.5);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = -Math.atan2(dz, dx);
    mesh.scale.set(len * 1.18, width, 1);
    this.scene.add(mesh);
    this.streaks.push({ mesh, life: 0.11, maxLife: 0.11 });
  }

  public spawnPunchStreak(
    x: number,
    y: number,
    z: number,
    rotation: number,
    color: number,
    scale = 1,
  ): void {
    if (this.suppressFlatEffects) return;
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.streakGeo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = rotation - Math.PI / 2;
    mesh.scale.setScalar(scale);
    this.scene.add(mesh);

    this.streaks.push({ mesh, life: 0.14, maxLife: 0.14 });
  }

  public spawnImpactRing(
    x: number,
    y: number,
    z: number,
    color: number,
    startScale: number,
    endScale: number,
    duration = 0.24,
    vertical = false,
  ): void {
    if (this.suppressFlatEffects && !vertical) return;
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const inkMat = new THREE.MeshBasicMaterial({
      color: 0x11151c,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const inkMesh = new THREE.Mesh(this.inkRingGeo, inkMat);
    const mesh = new THREE.Mesh(this.ringGeo, mat);

    inkMesh.position.set(x, y - 0.005, z);
    mesh.position.set(x, y, z);
    if (!vertical) {
      inkMesh.rotation.x = -Math.PI / 2;
      mesh.rotation.x = -Math.PI / 2;
    }
    inkMesh.scale.setScalar(startScale);
    mesh.scale.setScalar(startScale);

    this.scene.add(inkMesh);
    this.scene.add(mesh);

    this.rings.push({
      mesh,
      inkMesh,
      life: duration,
      maxLife: duration,
      startScale,
      endScale,
    });
  }

  public spawnDustPuff(x: number, z: number, count = 6, spread = 0.35): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xf8f4ec,
        roughness: 0.95,
        transparent: true,
        opacity: 0.85,
      });
      const mesh = new THREE.Mesh(this.dustGeo, mat);
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * spread;
      mesh.position.set(x + Math.cos(a) * r, 0.22 + Math.random() * 0.14, z + Math.sin(a) * r);
      const sc = 0.7 + Math.random() * 0.75;
      mesh.scale.setScalar(sc);
      this.scene.add(mesh);

      const spd = 1.4 + Math.random() * 2.4;
      const maxLife = 0.28 + Math.random() * 0.16;
      this.particles.push({
        mesh,
        vx: Math.cos(a) * spd,
        vy: 1.2 + Math.random() * 1.4,
        vz: Math.sin(a) * spd,
        life: maxLife,
        maxLife,
        startScale: sc,
        gravity: 2.5,
        spin: (Math.random() - 0.5) * 4,
        isDust: true,
      });
    }
  }

  public updateGpuParticles(dt: number, time: number, anchorX: number, anchorZ: number): void {
    this.gpuParticles.update(dt, time, anchorX, anchorZ);
  }

  public spawnSparks(
    x: number,
    y: number,
    z: number,
    color: number,
    count: number,
    speedMin: number,
    speedMax: number,
    scale = 1.0,
  ): void {
    this.gpuParticles.emitBurst(x, y, z, color, Math.min(18, Math.max(4, count)), {
      speedMin: speedMin * 0.85,
      speedMax: speedMax * 1.2,
      life: 0.32,
      size: scale * 1.05,
      stretch: 2.8,
      hdrBoost: 1.55,
    });
    for (let i = 0; i < count; i++) {
      const useStar = i % 3 === 0;
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 1,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(useStar ? this.starGeo : this.sparkGeo, mat);
      mesh.position.set(x, y, z);
      const sc = scale * (0.75 + Math.random() * 0.75);
      mesh.scale.setScalar(sc);
      mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      this.scene.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const speed = speedMin + Math.random() * (speedMax - speedMin);
      const vy = 2.6 + Math.random() * 5.2;
      const maxLife = 0.18 + Math.random() * 0.18;

      this.particles.push({
        mesh,
        vx: Math.cos(angle) * speed,
        vy,
        vz: Math.sin(angle) * speed,
        life: maxLife,
        maxLife,
        startScale: sc,
        gravity: 16.0,
        spin: (Math.random() - 0.5) * 14,
      });
    }
  }

  public spawnContactFlash(x: number, y: number, z: number, color: number, scale = 1.0, duration = 0.10): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.flashGeo, mat);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(scale);
    this.scene.add(mesh);
    this.streaks.push({ mesh, life: duration, maxLife: duration });
  }

  public spawnWindupGlint(
    x: number,
    y: number,
    z: number,
    isUnblockable: boolean,
    scale = 1.0,
    duration = 0.16,
    isFeint = false,
  ): void {
    const color = isUnblockable ? 0xef4444 : isFeint ? 0xfef08a : 0xfacc15;
    const coreColor = isUnblockable ? 0xfecaca : 0xffffff;
    const dur = Math.max(0.09, Math.min(0.22, duration));

    // Sharp 4-point cartoon glint star (ink outline + bright star + white core)
    const inkMat = new THREE.MeshBasicMaterial({
      color: 0x11151c,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const inkMesh = new THREE.Mesh(this.starGeo, inkMat);
    inkMesh.position.set(x, y, z);
    inkMesh.rotation.x = -Math.PI * 0.18;
    inkMesh.scale.setScalar(scale * 2.05);
    inkMesh.renderOrder = 11;
    this.scene.add(inkMesh);
    this.streaks.push({ mesh: inkMesh, life: dur, maxLife: dur });

    const starMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.98,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const starMesh = new THREE.Mesh(this.starGeo, starMat);
    starMesh.position.set(x, y + 0.01, z + 0.015);
    starMesh.rotation.x = -Math.PI * 0.18;
    starMesh.scale.setScalar(scale * 1.65);
    starMesh.renderOrder = 12;
    this.scene.add(starMesh);
    this.streaks.push({ mesh: starMesh, life: dur, maxLife: dur });

    this.spawnContactFlash(x, y + 0.015, z + 0.02, coreColor, scale * 0.55, dur * 0.65);

    // Crisp tight expanding ring (does not linger)
    this.spawnImpactRing(
      x,
      0.06,
      z,
      color,
      scale * 0.35,
      scale * (isUnblockable ? 1.45 : isFeint ? 0.95 : 1.15),
      dur,
      false,
    );
  }

  public spawnPerfectParryBurst(x: number, z: number): void {
    // Tight, crisp GoT-style contact flash + sharp fast-fading sparks + thin quick ring
    this.spawnContactFlash(x, 1.05, z, 0xfffbeb, 1.05, 0.10);
    this.spawnSparks(x, 1.05, z, 0xfde047, 7, 4.5, 9.5, 0.72);
    this.spawnSparks(x, 1.05, z, 0xffffff, 5, 3.8, 7.8, 0.65);
    this.spawnImpactRing(x, 1.02, z, 0xfde047, 0.24, 1.48, 0.19, false);
  }

  public spawnParryBurst(x: number, z: number): void {
    // Even subtler crisp deflect flash so Perfect Parry feels special
    this.spawnContactFlash(x, 1.02, z, 0xe0f2fe, 0.72, 0.08);
    this.spawnSparks(x, 1.02, z, 0x38bdf8, 5, 3.2, 6.8, 0.58);
    this.spawnImpactRing(x, 1.0, z, 0x38bdf8, 0.20, 1.05, 0.15, false);
  }

  public spawnPunchImpact(x: number, z: number, strength: 'light' | 'finisher' | 'heavy' | 'counter'): void {
    if (strength === 'counter') {
      // One clean, decisive high-impact finisher strike on the parried target
      this.spawnContactFlash(x, 1.08, z, 0xfffbeb, 1.25, 0.11);
      this.spawnSparks(x, 1.08, z, 0xfde047, 11, 5.2, 12.0, 0.92);
      this.spawnSparks(x, 1.08, z, 0xfb923c, 6, 4.0, 9.2, 0.82);
      this.spawnImpactRing(x, 0.12, z, 0xf59e0b, 0.30, 2.05, 0.24, false);
      this.spawnDustPuff(x, z, 4, 0.32);
    } else if (strength === 'heavy') {
      this.spawnSparks(x, 1.05, z, 0xfb923c, 18, 5.2, 13.0, 1.3);
      this.spawnSparks(x, 1.05, z, 0xfde047, 10, 4.0, 9.5, 1.05);
      this.spawnImpactRing(x, 0.12, z, 0xfb923c, 0.35, 3.0, 0.27, false);
      this.spawnDustPuff(x, z, 6, 0.35);
    } else if (strength === 'finisher') {
      this.spawnSparks(x, 1.05, z, 0xffd166, 14, 4.8, 11.0, 1.15);
      this.spawnImpactRing(x, 0.12, z, 0xffd166, 0.3, 2.2, 0.22, false);
    } else {
      this.spawnSparks(x, 1.02, z, 0xffffff, 9, 3.8, 9.0, 0.95);
      this.spawnSparks(x, 1.02, z, 0xfde047, 5, 3.0, 7.5, 0.85);
      this.spawnImpactRing(x, 0.12, z, 0xffffff, 0.25, 1.45, 0.16, false);
    }
  }

  public update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      const nextY = p.mesh.position.y + p.vy * dt;
      if (p.isBlood && nextY <= 0.05) {
        if (p.splatOnLand) {
          this.spawnFloorBloodSplat(p.mesh.position.x, p.mesh.position.z, 0.22 + Math.random() * 0.26);
        }
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.mesh.position.y = Math.max(0.06, nextY);
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.z += p.spin * dt;
      p.mesh.rotation.y += p.spin * 0.6 * dt;

      const t = p.life / p.maxLife;
      if (p.isDust) {
        p.mesh.scale.setScalar(p.startScale * (1 + (1 - t) * 0.85));
        (p.mesh.material as THREE.MeshStandardMaterial).opacity = t * 0.78;
      } else {
        p.mesh.scale.setScalar(p.startScale * (0.25 + t * 0.75));
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = t;
      }
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.scene.remove(r.mesh);
        this.scene.remove(r.inkMesh);
        (r.mesh.material as THREE.Material).dispose();
        (r.inkMesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const p = 1 - r.life / r.maxLife;
      const eased = 1 - Math.pow(1 - p, 2.2);
      const s = r.startScale + (r.endScale - r.startScale) * eased;
      r.mesh.scale.setScalar(s);
      r.inkMesh.scale.setScalar(s);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.95;
      (r.inkMesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.8;
    }

    for (let i = this.streaks.length - 1; i >= 0; i--) {
      const s = this.streaks[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        this.streaks.splice(i, 1);
        continue;
      }
      const t = s.life / s.maxLife;
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = t * 0.9;
      s.mesh.scale.multiplyScalar(1 + dt * 2.8);
    }

    for (const pool of this.bloodPools) {
      if (pool.radius < pool.maxRadius) {
        pool.radius = Math.min(pool.maxRadius, pool.radius + pool.growSpeed * dt);
        pool.mesh.scale.set(pool.radius, pool.radius * 0.86, 1);
      }
    }

    for (const h of this.detachedHeads) {
      if (h.settled) continue;
      h.vy -= 18.0 * dt;
      const ex = h.x + h.vx * dt;
      const ez = h.z + h.vz * dt;
      const pos = { x: ex, z: ez };
      if (h.resolveCollision) {
        h.resolveCollision(pos, 0.34);
        const px = pos.x - ex;
        const pz = pos.z - ez;
        const pl = Math.hypot(px, pz);
        if (pl > 0.01) {
          const nx = px / pl;
          const nz = pz / pl;
          const vn = h.vx * nx + h.vz * nz;
          if (vn < 0) {
            h.vx -= 1.55 * vn * nx;
            h.vz -= 1.55 * vn * nz;
            this.spawnFloorBloodSplat(pos.x, pos.z, 0.28);
          }
        }
      }
      h.x = pos.x;
      h.z = pos.z;
      h.y += h.vy * dt;
      h.group.rotation.x += h.rx * dt;
      h.group.rotation.y += h.ry * dt;
      h.group.rotation.z += h.rz * dt;

      if (h.y <= 0.26) {
        h.y = 0.26;
        if (h.vy < -2.2) {
          h.vy = -h.vy * 0.42;
          h.vx *= 0.68;
          h.vz *= 0.68;
          h.rx *= 0.65;
          h.rz *= 0.65;
          this.spawnFloorBloodSplat(h.x, h.z, 0.30);
        } else {
          h.vy = 0;
          h.vx *= Math.exp(-8 * dt);
          h.vz *= Math.exp(-8 * dt);
          h.rx *= Math.exp(-8 * dt);
          h.ry *= Math.exp(-8 * dt);
          h.rz *= Math.exp(-8 * dt);
          if (Math.hypot(h.vx, h.vz) < 0.08) {
            h.settled = true;
            this.spawnFloorBloodSplat(h.x, h.z, 0.36);
          }
        }
      }
      h.group.position.set(h.x, h.y, h.z);
    }
  }
}
