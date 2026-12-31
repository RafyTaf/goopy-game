import * as THREE from 'three';

interface Spark {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
}

interface ShockRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
}

interface PunchStreak {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  speed: number;
  dirX: number;
  dirZ: number;
}

export class EffectsManager {
  private scene: THREE.Scene;
  private sparks: Spark[] = [];
  private rings: ShockRing[] = [];
  private streaks: PunchStreak[] = [];

  private sparkGeo = new THREE.BoxGeometry(0.11, 0.11, 0.34);
  private ringGeo = new THREE.RingGeometry(0.55, 0.9, 28);
  private streakGeo = new THREE.ConeGeometry(0.32, 1.35, 10, 1, true);

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.streakGeo.rotateX(Math.PI / 2);
  }

  public spawnPunchStreak(
    x: number,
    y: number,
    z: number,
    rotation: number,
    color: number,
    scale = 1.0,
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.streakGeo, mat);
    const dx = Math.sin(rotation);
    const dz = Math.cos(rotation);
    mesh.position.set(x + dx * 0.85, y, z + dz * 0.85);
    mesh.rotation.y = rotation;
    mesh.scale.set(scale * 0.9, scale * 0.9, scale * 1.15);
    this.scene.add(mesh);

    this.streaks.push({
      mesh,
      mat,
      life: 0.13,
      maxLife: 0.13,
      speed: 7.5,
      dirX: dx,
      dirZ: dz,
    });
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
    const mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(x, y, z);
    if (!vertical) {
      mesh.rotation.x = -Math.PI / 2;
    } else {
      mesh.rotation.y = Math.random() * Math.PI;
    }
    mesh.scale.setScalar(startScale);
    this.scene.add(mesh);

    this.rings.push({
      mesh,
      mat,
      life: duration,
      maxLife: duration,
      startScale,
      endScale,
    });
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
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.set(x, y, z);

      const angle = Math.random() * Math.PI * 2;
      const speed = speedMin + Math.random() * (speedMax - speedMin);
      const vx = Math.cos(angle) * speed;
      const vz = Math.sin(angle) * speed;
      const vy = 2.0 + Math.random() * (speedMax * 0.48);

      mesh.scale.setScalar(scale * (0.65 + Math.random() * 0.7));
      mesh.lookAt(x + vx, y + vy, z + vz);
      this.scene.add(mesh);

      const maxLife = 0.2 + Math.random() * 0.26;
      this.sparks.push({ mesh, vx, vy, vz, life: maxLife, maxLife, scale });
    }
  }

  public spawnPerfectParryBurst(x: number, z: number): void {
    // Big unforgettable golden-white spark explosion + double shockwave!
    this.spawnSparks(x, 1.05, z, 0xfef08a, 24, 6.5, 16.5, 1.35);
    this.spawnSparks(x, 1.05, z, 0xffffff, 14, 5.0, 12.0, 1.15);
    this.spawnImpactRing(x, 0.14, z, 0xfacc15, 0.4, 3.8, 0.36, false);
    this.spawnImpactRing(x, 1.05, z, 0xffffff, 0.3, 2.7, 0.24, false);
  }

  public spawnParryBurst(x: number, z: number): void {
    this.spawnSparks(x, 1.0, z, 0x7dd3fc, 14, 4.5, 11.0, 1.05);
    this.spawnImpactRing(x, 0.14, z, 0x38bdf8, 0.35, 2.3, 0.24, false);
  }

  public spawnPunchImpact(x: number, z: number, strength: 'light' | 'finisher' | 'heavy' | 'counter'): void {
    if (strength === 'counter') {
      this.spawnSparks(x, 1.05, z, 0xfde047, 26, 7.0, 17.0, 1.4);
      this.spawnSparks(x, 1.05, z, 0xfb923c, 12, 5.0, 13.0, 1.2);
      this.spawnImpactRing(x, 0.14, z, 0xf97316, 0.5, 4.1, 0.34, false);
      this.spawnImpactRing(x, 1.05, z, 0xffffff, 0.3, 2.4, 0.22, false);
    } else if (strength === 'heavy') {
      this.spawnSparks(x, 1.0, z, 0xfb923c, 16, 5.0, 12.5, 1.2);
      this.spawnImpactRing(x, 0.14, z, 0xfb923c, 0.35, 2.8, 0.26, false);
    } else if (strength === 'finisher') {
      this.spawnSparks(x, 1.0, z, 0xffd166, 12, 4.5, 10.5, 1.05);
      this.spawnImpactRing(x, 0.14, z, 0xffd166, 0.3, 2.1, 0.22, false);
    } else {
      this.spawnSparks(x, 1.0, z, 0xffffff, 8, 3.5, 8.5, 0.85);
      this.spawnImpactRing(x, 1.0, z, 0xffffff, 0.25, 1.35, 0.16, false);
    }
  }

  public update(dt: number): void {
    // Sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        this.sparks.splice(i, 1);
        continue;
      }
      s.vy -= 18 * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y = Math.max(0.05, s.mesh.position.y + s.vy * dt);
      s.mesh.position.z += s.vz * dt;
      const t = s.life / s.maxLife;
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = t;
      s.mesh.scale.setScalar(s.scale * (0.3 + t * 0.7));
    }

    // Impact rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.scene.remove(r.mesh);
        r.mat.dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const p = 1 - r.life / r.maxLife;
      const ease = 1 - Math.pow(1 - p, 3);
      r.mesh.scale.setScalar(r.startScale + (r.endScale - r.startScale) * ease);
      r.mat.opacity = (1 - p) * 0.9;
    }

    // Punch streaks
    for (let i = this.streaks.length - 1; i >= 0; i--) {
      const st = this.streaks[i];
      st.life -= dt;
      if (st.life <= 0) {
        this.scene.remove(st.mesh);
        st.mat.dispose();
        this.streaks.splice(i, 1);
        continue;
      }
      const p = 1 - st.life / st.maxLife;
      st.mesh.position.x += st.dirX * st.speed * dt;
      st.mesh.position.z += st.dirZ * st.speed * dt;
      st.mat.opacity = (1 - p) * 0.72;
    }
  }
}
