import * as THREE from 'three';
import type { CombatState } from '../combat/types';

/**
 * Progressive visual damage for enemies (no enemy health bars).
 * Stage 0: healthy (>66% HP)
 * Stage 1: worn (<=66%)  - slight darkening/desaturation, scuffs, a couple of cracks
 * Stage 2: battered (<=33%) - darker, more cracks/dents, sparks + smoke wisps
 * Stage 3: critical (<=15%) - very worn, heavy smoke, sweat drop, dizzy wobble,
 *          slumped idle posture, slower idle tempo, squinting eyes.
 * Everything is layered on top of the animation clips after the mixer runs.
 */

export type DamageStage = 0 | 1 | 2 | 3;

export function damageStageForHp(frac: number): DamageStage {
  if (frac <= 0.15) return 3;
  if (frac <= 0.33) return 2;
  if (frac <= 0.66) return 1;
  return 0;
}

let crackTexture: THREE.CanvasTexture | null = null;
let dentTexture: THREE.CanvasTexture | null = null;
let scuffTexture: THREE.CanvasTexture | null = null;
let smokeTexture: THREE.CanvasTexture | null = null;
let sweatTexture: THREE.CanvasTexture | null = null;
let sparkGeo: THREE.BufferGeometry | null = null;
let decalGeo: THREE.PlaneGeometry | null = null;
let spriteGeo: THREE.PlaneGeometry | null = null;
let sparkMat: THREE.MeshBasicMaterial | null = null;

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return [c, c.getContext('2d')!];
}

function toTexture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 2;
  return t;
}

function getCrackTexture(): THREE.CanvasTexture {
  if (crackTexture) return crackTexture;
  const [c, g] = makeCanvas(128);
  g.clearRect(0, 0, 128, 128);
  const branch = (x: number, y: number, ang: number, len: number, w: number, depth: number, color: string) => {
    let px = x;
    let py = y;
    const steps = 5;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = color;
    for (let i = 0; i < steps; i++) {
      const a = ang + Math.sin(i * 2.7 + x) * 0.55;
      const nx = px + Math.cos(a) * (len / steps);
      const ny = py + Math.sin(a) * (len / steps);
      g.lineWidth = w * (1 - i / (steps + 1));
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(nx, ny);
      g.stroke();
      if (depth > 0 && i === 2) {
        branch(nx, ny, a + (depth % 2 ? 0.9 : -0.9), len * 0.45, w * 0.6, depth - 1, color);
      }
      px = nx;
      py = ny;
    }
  };
  // pale rim so cracks read on dark helmets too
  branch(66, 66, -2.2, 52, 11, 1, 'rgba(235,235,245,0.55)');
  branch(66, 66, 0.9, 50, 11, 1, 'rgba(235,235,245,0.55)');
  branch(66, 66, -0.4, 46, 10, 0, 'rgba(235,235,245,0.55)');
  branch(64, 64, -2.2, 52, 6.5, 1, '#0b0d12');
  branch(64, 64, 0.9, 50, 6.5, 1, '#0b0d12');
  branch(64, 64, -0.4, 46, 5.5, 0, '#0b0d12');
  crackTexture = toTexture(c);
  return crackTexture;
}

function getDentTexture(): THREE.CanvasTexture {
  if (dentTexture) return dentTexture;
  const [c, g] = makeCanvas(128);
  const grad = g.createRadialGradient(58, 56, 4, 64, 64, 56);
  grad.addColorStop(0, 'rgba(8,8,14,0.85)');
  grad.addColorStop(0.55, 'rgba(12,12,20,0.55)');
  grad.addColorStop(0.8, 'rgba(20,20,30,0.15)');
  grad.addColorStop(1, 'rgba(20,20,30,0)');
  g.fillStyle = grad;
  g.beginPath();
  g.ellipse(64, 64, 56, 46, 0.4, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.5)';
  g.lineWidth = 5;
  g.beginPath();
  g.ellipse(64, 66, 44, 36, 0.4, 0.25, Math.PI * 0.95);
  g.stroke();
  dentTexture = toTexture(c);
  return dentTexture;
}

function getScuffTexture(): THREE.CanvasTexture {
  if (scuffTexture) return scuffTexture;
  const [c, g] = makeCanvas(128);
  let seed = 1337;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 26; i++) {
    const x = rnd() * 128;
    const y = rnd() * 128;
    const len = 8 + rnd() * 26;
    const a = rnd() * Math.PI;
    g.strokeStyle = rnd() < 0.6 ? 'rgba(10,10,16,0.6)' : 'rgba(255,255,255,0.32)';
    g.lineWidth = 1.5 + rnd() * 2.5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    g.stroke();
  }
  for (let i = 0; i < 10; i++) {
    const x = rnd() * 128;
    const y = rnd() * 128;
    g.fillStyle = 'rgba(10,10,16,0.4)';
    g.beginPath();
    g.ellipse(x, y, 3 + rnd() * 7, 2 + rnd() * 5, rnd() * 3, 0, Math.PI * 2);
    g.fill();
  }
  scuffTexture = toTexture(c);
  scuffTexture.wrapS = THREE.RepeatWrapping;
  scuffTexture.wrapT = THREE.RepeatWrapping;
  return scuffTexture;
}

function getSmokeTexture(): THREE.CanvasTexture {
  if (smokeTexture) return smokeTexture;
  const [c, g] = makeCanvas(64);
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(70,66,80,0.95)');
  grad.addColorStop(0.6, 'rgba(60,56,70,0.6)');
  grad.addColorStop(1, 'rgba(50,46,60,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  smokeTexture = toTexture(c);
  return smokeTexture;
}

function getSweatTexture(): THREE.CanvasTexture {
  if (sweatTexture) return sweatTexture;
  const [c, g] = makeCanvas(64);
  g.fillStyle = '#0b1a33';
  g.beginPath();
  g.moveTo(32, 4);
  g.bezierCurveTo(44, 26, 54, 36, 54, 44);
  g.arc(32, 44, 22, 0, Math.PI, false);
  g.bezierCurveTo(10, 36, 20, 26, 32, 4);
  g.fill();
  g.fillStyle = '#5cc8ff';
  g.beginPath();
  g.moveTo(32, 10);
  g.bezierCurveTo(42, 28, 49, 37, 49, 44);
  g.arc(32, 44, 17, 0, Math.PI, false);
  g.bezierCurveTo(15, 37, 22, 28, 32, 10);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.beginPath();
  g.ellipse(26, 44, 4, 7, 0.3, 0, Math.PI * 2);
  g.fill();
  sweatTexture = toTexture(c);
  return sweatTexture;
}

interface WearUniforms {
  uWear: { value: number };
  uScuff: { value: THREE.Texture | null };
}

interface MatEntry {
  mat: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  baseRoughness: number;
  uniforms: WearUniforms | null;
  weight: number;
}

interface Decal {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  stage: DamageStage;
}

interface SmokePuff {
  sprite: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  vx: number;
  vz: number;
}

interface Spark {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
}

const STAGE_WEAR = [0, 0.38, 0.7, 1.0];
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const WORN_GREY = new THREE.Color(0x4a4652);

export class EnemyDamageVisual {
  private model!: THREE.Object3D;
  private mats: MatEntry[] = [];
  private decals: Decal[] = [];
  private decalRoot = new THREE.Group();
  private fxRoot = new THREE.Group();
  private smoke: SmokePuff[] = [];
  private sparks: Spark[] = [];
  private sweat: THREE.Mesh | null = null;
  private sweatMat: THREE.MeshBasicMaterial | null = null;

  private bodyBone: THREE.Object3D | null = null;
  private hatBone: THREE.Object3D | null = null;
  private eyelidL: THREE.Object3D | null = null;
  private eyelidR: THREE.Object3D | null = null;

  private hpFrac = 1;
  private wear = 0;
  private stage: DamageStage = 0;
  private time = Math.random() * 10;
  private smokeTimer = 0;
  private sparkTimer = 0;
  private sweatPhase = Math.random();
  private dead = false;
  private deathTimer = 0;
  private vanishPopped = false;
  private height = 1.5;
  private radius = 0.45;
  private topY = 1.1;
  private attached = false;

  public attach(model: THREE.Object3D, bodyMaterials: THREE.MeshStandardMaterial[]): void {
    this.model = model;
    model.updateMatrixWorld(true);

    const box = new THREE.Box3();
    const invModel = new THREE.Matrix4().copy(model.matrixWorld).invert();
    const meshes: THREE.Mesh[] = [];
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if ((o as THREE.Bone).isBone) {
        if (o.name === 'body') this.bodyBone = o;
        else if (o.name === 'hat') this.hatBone = o;
        else if (o.name === 'eyelid.L') this.eyelidL = o;
        else if (o.name === 'eyelid.R') this.eyelidR = o;
      }
      if (m.isMesh && !m.name.toLowerCase().includes('outline')) meshes.push(m);
    });
    for (const m of meshes) {
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      const b = m.geometry.boundingBox!.clone();
      b.applyMatrix4(new THREE.Matrix4().multiplyMatrices(invModel, m.matrixWorld));
      box.union(b);
    }
    if (!box.isEmpty()) {
      this.topY = box.max.y;
      this.height = box.max.y - Math.min(0, box.min.y);
      this.radius = Math.max(0.2, (box.max.z - box.min.z) * 0.5);
    }

    for (const mat of bodyMaterials) {
      const n = (mat.name || '').toLowerCase();
      const isEye = n.includes('sclera') || n.includes('pupil') || n.includes('iris');
      const entry: MatEntry = {
        mat,
        baseColor: mat.color.clone(),
        baseRoughness: mat.roughness,
        uniforms: null,
        weight: isEye ? 0.3 : 1,
      };
      if (!isEye) this.installWearShader(entry);
      this.mats.push(entry);
    }

    this.buildDecals(meshes, invModel);
    this.buildParticles();
    model.add(this.decalRoot);
    model.add(this.fxRoot);
    this.attached = true;
  }

  private installWearShader(entry: MatEntry): void {
    const mat = entry.mat;
    const uniforms: WearUniforms = { uWear: { value: 0 }, uScuff: { value: getScuffTexture() } };
    entry.uniforms = uniforms;
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      prev?.call(mat, shader, renderer);
      shader.uniforms.uWear = uniforms.uWear;
      shader.uniforms.uScuff = uniforms.uScuff;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWearPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWearPos = transformed;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec3 vWearPos;\nuniform float uWear;\nuniform sampler2D uScuff;',
        )
        .replace(
          '#include <color_fragment>',
          [
            '#include <color_fragment>',
            'if (uWear > 0.001) {',
            '  vec3 wp = vWearPos * 2.6;',
            '  vec3 an = abs(normalize(vWearPos + vec3(0.0, -0.5, 0.0)));',
            '  vec4 sx = texture2D(uScuff, wp.zy);',
            '  vec4 sy = texture2D(uScuff, wp.xz);',
            '  vec4 sz = texture2D(uScuff, wp.xy);',
            '  vec4 sc = (sx * an.x + sy * an.y + sz * an.z) / max(0.001, an.x + an.y + an.z);',
            '  float amt = clamp(sc.a * 1.6, 0.0, 1.0) * uWear;',
            '  diffuseColor.rgb = mix(diffuseColor.rgb, sc.rgb, amt * 0.8);',
            '}',
          ].join('\n'),
        );
    };
    const prevKey = mat.customProgramCacheKey;
    mat.customProgramCacheKey = () => (prevKey ? prevKey.call(mat) : '') + '|enemywear';
    mat.needsUpdate = true;
  }

  private buildDecals(meshes: THREE.Mesh[], invModel: THREE.Matrix4): void {
    if (!decalGeo) decalGeo = new THREE.PlaneGeometry(1, 1);
    const ray = new THREE.Raycaster();
    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3();

    // [angle around Y (0 = front +Z), height fraction of top, stage, kind]
    const spots: Array<[number, number, DamageStage, 'crack' | 'dent']> = [
      [0.4, 0.86, 1, 'crack'],
      [-0.95, 0.55, 1, 'dent'],
      [-0.4, 0.9, 2, 'crack'],
      [1.15, 0.6, 2, 'crack'],
      [2.4, 0.72, 2, 'dent'],
      [0.05, 0.45, 3, 'crack'],
      [-1.9, 0.84, 3, 'crack'],
      [0.85, 0.32, 3, 'dent'],
    ];

    for (const [ang, hf, stage, kind] of spots) {
      const y = hf * this.topY;
      const R = this.height * 2.0;
      origin.set(Math.sin(ang) * R, y, Math.cos(ang) * R).applyMatrix4(this.model.matrixWorld);
      const center = new THREE.Vector3(0, y, 0).applyMatrix4(this.model.matrixWorld);
      dir.copy(center).sub(origin).normalize();
      ray.set(origin, dir);
      ray.far = R * 2;
      const hits = ray.intersectObjects(meshes, false);
      if (!hits.length || !hits[0].face) continue;
      const hit = hits[0];
      const n = hit.face!.normal.clone().transformDirection(hit.object.matrixWorld);
      if (n.dot(dir) > 0) n.negate();
      const local = hit.point.clone().applyMatrix4(invModel);
      const localN = n.clone().transformDirection(invModel).normalize();

      const mat = new THREE.MeshBasicMaterial({
        map: kind === 'crack' ? getCrackTexture() : getDentTexture(),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(decalGeo, mat);
      mesh.position.copy(local).addScaledVector(localN, this.height * 0.006);
      mesh.lookAt(mesh.position.clone().add(localN));
      mesh.rotateZ(ang * 1.7 + hf * 3.0);
      const s = this.height * (kind === 'crack' ? 0.22 : 0.16);
      mesh.scale.setScalar(s);
      mesh.renderOrder = 3;
      mesh.visible = false;
      mesh.name = 'damage_decal';
      this.decalRoot.add(mesh);
      this.decals.push({ mesh, mat, stage });
    }
  }

  private buildParticles(): void {
    if (!spriteGeo) spriteGeo = new THREE.PlaneGeometry(1, 1);
    if (!sparkGeo) sparkGeo = new THREE.TetrahedronGeometry(0.035, 0);
    if (!sparkMat) sparkMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });

    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: getSmokeTexture(),
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sprite = new THREE.Mesh(spriteGeo, mat);
      sprite.visible = false;
      sprite.renderOrder = 6;
      this.fxRoot.add(sprite);
      this.smoke.push({ sprite, mat, life: 0, maxLife: 1, vx: 0, vz: 0 });
    }
    for (let i = 0; i < 5; i++) {
      const mesh = new THREE.Mesh(sparkGeo, sparkMat);
      mesh.visible = false;
      this.fxRoot.add(mesh);
      this.sparks.push({ mesh, life: 0, maxLife: 0.3, vx: 0, vy: 0, vz: 0 });
    }
    this.sweatMat = new THREE.MeshBasicMaterial({
      map: getSweatTexture(),
      transparent: true,
      depthWrite: false,
    });
    this.sweat = new THREE.Mesh(spriteGeo, this.sweatMat);
    this.sweat.visible = false;
    this.sweat.renderOrder = 7;
    this.fxRoot.add(this.sweat);
  }

  public setHealth(frac: number): void {
    this.hpFrac = Math.max(0, Math.min(1, frac));
  }

  public getStage(): DamageStage {
    return this.stage;
  }

  public update(state: CombatState, dt: number, camera: THREE.Camera | null): { scale: number; flash: number } {
    if (!this.attached) return { scale: 1, flash: 0 };
    this.time += dt;
    const isDead = state === 'dead';

    if (isDead && !this.dead) {
      this.dead = true;
      this.deathTimer = 0;
      this.vanishPopped = false;
    } else if (!isDead && this.dead) {
      this.dead = false;
      this.deathTimer = 0;
    }

    this.stage = isDead ? 3 : damageStageForHp(this.hpFrac);
    const targetWear = isDead ? Math.max(this.wear, STAGE_WEAR[3] * 0.85) : STAGE_WEAR[this.stage];
    this.wear += (targetWear - this.wear) * Math.min(1, dt * 6);

    this.applyMaterials();
    this.applyDecals();

    if (isDead) {
      this.deathTimer += dt;
      const flash = this.deathTimer < 0.14 ? 1 - this.deathTimer / 0.14 : 0;
      let scale = 1;
      if (this.deathTimer > 0.95) {
        const t = Math.min(1, (this.deathTimer - 0.95) / 0.3);
        scale = t < 0.35 ? 1 + 0.18 * (t / 0.35) : Math.max(0.0001, 1.18 * (1 - (t - 0.35) / 0.65));
        if (t >= 1) scale = 0.0001;
      }
      this.hideFx();
      return { scale, flash };
    }

    this.applyPosture(state);
    this.updateFx(dt, camera);
    return { scale: 1, flash: 0 };
  }

  private applyMaterials(): void {
    const w = this.wear;
    for (const e of this.mats) {
      const k = w * e.weight;
      e.mat.color.copy(e.baseColor).lerp(WORN_GREY, k * 0.45).multiplyScalar(1 - k * 0.2);
      e.mat.roughness = Math.min(1, e.baseRoughness + k * 0.3);
      if (e.uniforms) e.uniforms.uWear.value = k;
    }
  }

  private applyDecals(): void {
    for (const d of this.decals) {
      const on = this.stage >= d.stage;
      const target = on ? (d.stage === 1 ? 0.85 : 0.95) : 0;
      d.mat.opacity += (target - d.mat.opacity) * 0.2;
      d.mesh.visible = d.mat.opacity > 0.02;
    }
  }

  private applyPosture(state: CombatState): void {
    const calm =
      state === 'idle' || state === 'move' || state === 'block' || state === 'stagger' || state === 'hop_back';
    const s3 = this.stage === 3;

    if (s3 && calm) {
      if (this.bodyBone) {
        _e.set(0.22, 0, Math.sin(this.time * 2.1) * 0.04);
        this.bodyBone.quaternion.multiply(_q.setFromEuler(_e));
        this.bodyBone.position.y -= this.height * 0.025;
      }
      if (this.hatBone) {
        _e.set(0.14, 0, 0.08);
        this.hatBone.quaternion.multiply(_q.setFromEuler(_e));
      }
      if (this.bodyBone) {
        _e.set(Math.sin(this.time * 5.3) * 0.05, 0, Math.sin(this.time * 4.1 + 1.0) * 0.09);
        this.bodyBone.quaternion.multiply(_q.setFromEuler(_e));
      }
    }

    const squint = this.stage === 0 ? 0 : this.stage === 1 ? 0.14 : this.stage === 2 ? 0.26 : 0.4;
    if (squint > 0) {
      _q2.setFromAxisAngle(_v.set(1, 0, 0), squint);
      this.eyelidL?.quaternion.multiply(_q2);
      this.eyelidR?.quaternion.multiply(_q2);
    }
  }

  private billboard(obj: THREE.Object3D, camera: THREE.Camera | null): void {
    if (!camera || !obj.parent) return;
    obj.parent.getWorldQuaternion(_q).invert();
    obj.quaternion.copy(_q).multiply(camera.getWorldQuaternion(_q2));
  }

  private updateFx(dt: number, camera: THREE.Camera | null): void {
    const stage = this.stage;
    const topWorld = this.topY;

    if (stage >= 2) {
      this.smokeTimer -= dt;
      if (this.smokeTimer <= 0) {
        this.smokeTimer = stage === 3 ? 0.16 : 0.34;
        const p = this.smoke.find((s) => s.life <= 0);
        if (p) {
          p.maxLife = 0.9 + Math.random() * 0.4;
          p.life = p.maxLife;
          const a = Math.random() * Math.PI * 2;
          const r = this.radius * (0.35 + Math.random() * 0.45);
          p.sprite.position.set(Math.sin(a) * r, topWorld * (0.7 + Math.random() * 0.22), Math.cos(a) * r);
          p.vx = (Math.random() - 0.5) * 0.15;
          p.vz = (Math.random() - 0.5) * 0.15;
        }
      }
    }
    for (const p of this.smoke) {
      if (p.life <= 0) {
        p.sprite.visible = false;
        continue;
      }
      p.life -= dt;
      const t = 1 - Math.max(0, p.life) / p.maxLife;
      p.sprite.position.y += dt * this.height * 0.55;
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.z += p.vz * dt;
      p.sprite.scale.setScalar(this.height * (0.08 + t * 0.14));
      p.mat.opacity = Math.sin(Math.min(1, t) * Math.PI) * (stage === 3 ? 0.72 : 0.5);
      p.sprite.visible = p.life > 0;
      this.billboard(p.sprite, camera);
    }

    if (stage >= 2) {
      this.sparkTimer -= dt;
      if (this.sparkTimer <= 0) {
        this.sparkTimer = (stage === 3 ? 0.35 : 0.8) + Math.random() * 0.3;
        const count = stage === 3 ? 3 : 2;
        let spawned = 0;
        const a = Math.random() * Math.PI * 2;
        for (const s of this.sparks) {
          if (s.life > 0 || spawned >= count) continue;
          spawned++;
          s.maxLife = 0.22 + Math.random() * 0.18;
          s.life = s.maxLife;
          s.mesh.position.set(
            Math.sin(a) * this.radius * 0.85,
            topWorld * (0.55 + Math.random() * 0.35),
            Math.cos(a) * this.radius * 0.85,
          );
          s.vx = Math.sin(a) * (0.8 + Math.random()) + (Math.random() - 0.5) * 0.6;
          s.vz = Math.cos(a) * (0.8 + Math.random()) + (Math.random() - 0.5) * 0.6;
          s.vy = 1.2 + Math.random() * 1.2;
        }
      }
    }
    for (const s of this.sparks) {
      if (s.life <= 0) {
        s.mesh.visible = false;
        continue;
      }
      s.life -= dt;
      s.vy -= 6 * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y += s.vy * dt;
      s.mesh.position.z += s.vz * dt;
      s.mesh.scale.setScalar(Math.max(0.05, s.life / s.maxLife) * (this.height / 1.5));
      s.mesh.rotation.x += dt * 12;
      s.mesh.visible = s.life > 0;
    }

    if (this.sweat) {
      const show = stage === 3;
      this.sweat.visible = show;
      if (show) {
        this.sweatPhase = (this.sweatPhase + dt * 1.3) % 1;
        this.sweat.position.set(
          this.radius * 1.15,
          topWorld * (0.84 - this.sweatPhase * 0.1) + Math.sin(this.time * 9) * this.height * 0.012,
          this.radius * 0.6,
        );
        this.sweat.scale.setScalar(this.height * 0.14);
        this.billboard(this.sweat, camera);
      }
    }
  }

  private hideFx(): void {
    for (const p of this.smoke) {
      p.life = 0;
      p.sprite.visible = false;
    }
    for (const s of this.sparks) {
      s.life = 0;
      s.mesh.visible = false;
    }
    if (this.sweat) this.sweat.visible = false;
  }

  /** True exactly once when the KO vanish pop starts (rig can spawn a puff). */
  public consumeVanishPop(): boolean {
    if (this.dead && !this.vanishPopped && this.deathTimer > 0.95) {
      this.vanishPopped = true;
      return true;
    }
    return false;
  }

  public isGone(): boolean {
    return this.dead && this.deathTimer > 1.25;
  }

  public idleTempoScale(clip: string, state: CombatState): number {
    if (this.stage === 3 && state !== 'dead' && clip === 'Idle') return 0.7;
    return 1;
  }

  public dispose(): void {
    this.attached = false;
    for (const d of this.decals) d.mat.dispose();
    for (const p of this.smoke) p.mat.dispose();
    this.sweatMat?.dispose();
    this.decalRoot.removeFromParent();
    this.fxRoot.removeFromParent();
  }
}
