import * as THREE from 'three';
import type { CombatState } from '../combat/types';

/**
 * Progressive visual damage for enemies (no enemy health bars).
 * Stage 0: healthy (>66% HP)
 * Stage 1: worn (<=66%)     - bold cartoon scuffs + a bandage patch, slight desaturation
 * Stage 2: battered (<=33%) - more cracks/dents, black eye + squint, occasional smoke wisp, slight hunch
 * Stage 3: critical (<=15%) - heavy cracks, steady smoke trail, sweat drops, slumped wobbly idle,
 *                            slower recovery animations
 * Titan: cracks/chips on the gold helmet. Zip: bent fin cap.
 * Everything is layered on top of the animation clips after the mixer runs.
 */

export type DamageStage = 0 | 1 | 2 | 3;
type EnemyKind = 'brute' | 'heavy' | 'trickster';
type DecalKind = 'scuff' | 'bandage' | 'crack' | 'dent' | 'chip' | 'blackeye';

export function damageStageForHp(frac: number): DamageStage {
  if (frac <= 0.15) return 3;
  if (frac <= 0.33) return 2;
  if (frac <= 0.66) return 1;
  return 0;
}

const INK = '#11151c';
const texCache = new Map<string, THREE.CanvasTexture>();
let smokeTexture: THREE.CanvasTexture | null = null;
let sweatTexture: THREE.CanvasTexture | null = null;
let sparkGeo: THREE.BufferGeometry | null = null;
let decalGeo: THREE.PlaneGeometry | null = null;
let spriteGeo: THREE.PlaneGeometry | null = null;
let sparkMat: THREE.MeshBasicMaterial | null = null;

function makeCanvas(w: number, h = w): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function toTexture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 2;
  return t;
}

function cached(key: string, make: () => HTMLCanvasElement): THREE.CanvasTexture {
  let t = texCache.get(key);
  if (!t) {
    t = toTexture(make());
    texCache.set(key, t);
  }
  return t;
}

/** Bold cartoon scratch cluster: dark strokes with ink outline, readable on light and dark bodies. */
function getScuffTexture(): THREE.CanvasTexture {
  return cached('scuff', () => {
    const [c, g] = makeCanvas(128);
    const strokes: Array<[number, number, number, number]> = [
      [22, 92, 70, 30],
      [40, 104, 92, 40],
      [58, 112, 108, 52],
    ];
    g.lineCap = 'round';
    for (const [w, col] of [[15, INK], [8, '#f4efe6']] as Array<[number, string]>) {
      g.strokeStyle = col;
      g.lineWidth = w;
      for (const [x1, y1, x2, y2] of strokes) {
        g.beginPath();
        g.moveTo(x1, y1);
        g.quadraticCurveTo((x1 + x2) / 2 + 6, (y1 + y2) / 2 - 6, x2, y2);
        g.stroke();
      }
    }
    return c;
  });
}

/** Crossed bandage strips (cream with ink outline and little stitch lines). */
function getBandageTexture(): THREE.CanvasTexture {
  return cached('bandage', () => {
    const [c, g] = makeCanvas(128);
    const strip = (ang: number, fill: string, grow: number) => {
      g.save();
      g.translate(64, 64);
      g.rotate(ang);
      g.fillStyle = fill;
      const w = 92 + grow * 2;
      const h = 26 + grow * 2;
      g.beginPath();
      g.roundRect(-w / 2, -h / 2, w, h, 6);
      g.fill();
      g.restore();
    };
    strip(-0.7, INK, 5);
    strip(0.7, INK, 5);
    strip(-0.7, '#f6e7c8', 0);
    strip(0.7, '#efe0bd', 0);
    g.strokeStyle = 'rgba(120,90,50,0.55)';
    g.lineWidth = 3;
    for (const ang of [-0.7, 0.7]) {
      g.save();
      g.translate(64, 64);
      g.rotate(ang);
      for (const x of [-32, -18, 18, 32]) {
        g.beginPath();
        g.moveTo(x, -9);
        g.lineTo(x, 9);
        g.stroke();
      }
      g.restore();
    }
    return c;
  });
}

function getCrackTexture(heavy: boolean): THREE.CanvasTexture {
  return cached(heavy ? 'crackH' : 'crack', () => {
    const [c, g] = makeCanvas(128);
    const branch = (x: number, y: number, ang: number, len: number, w: number, depth: number, color: string) => {
      let px = x;
      let py = y;
      const steps = 5;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.strokeStyle = color;
      for (let i = 0; i < steps; i++) {
        const a = ang + Math.sin(i * 2.7 + x) * 0.5;
        const nx = px + Math.cos(a) * (len / steps);
        const ny = py + Math.sin(a) * (len / steps);
        g.lineWidth = w * (1 - i / (steps + 1));
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(nx, ny);
        g.stroke();
        if (depth > 0 && i === 2) branch(nx, ny, a + (depth % 2 ? 0.95 : -0.95), len * 0.5, w * 0.6, depth - 1, color);
        px = nx;
        py = ny;
      }
    };
    const arms: Array<[number, number, number]> = heavy
      ? [[-2.3, 58, 2], [0.8, 56, 2], [-0.5, 52, 1], [2.4, 50, 1], [-1.4, 46, 1]]
      : [[-2.2, 54, 1], [0.9, 52, 1], [-0.4, 46, 1]];
    // pale rim first so cracks read on dark bodies and gold helmets
    for (const [a, l, d] of arms) branch(66, 66, a, l, heavy ? 15 : 13, d, 'rgba(245,242,235,0.85)');
    for (const [a, l, d] of arms) branch(64, 64, a, l, heavy ? 9 : 7.5, d, INK);
    return c;
  });
}

function getDentTexture(): THREE.CanvasTexture {
  return cached('dent', () => {
    const [c, g] = makeCanvas(128);
    g.fillStyle = INK;
    g.beginPath();
    g.ellipse(64, 64, 54, 44, 0.3, 0, Math.PI * 2);
    g.fill();
    const grad = g.createRadialGradient(58, 56, 4, 64, 64, 48);
    grad.addColorStop(0, 'rgba(20,18,30,0.95)');
    grad.addColorStop(0.7, 'rgba(40,36,52,0.75)');
    grad.addColorStop(1, 'rgba(60,56,72,0.35)');
    g.fillStyle = grad;
    g.beginPath();
    g.ellipse(64, 64, 48, 38, 0.3, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.8)';
    g.lineWidth = 6;
    g.beginPath();
    g.ellipse(64, 66, 40, 31, 0.3, 0.2, Math.PI * 0.95);
    g.stroke();
    return c;
  });
}

/** Chipped corner: jagged light "missing piece" with ink edge (reads on gold armor). */
function getChipTexture(): THREE.CanvasTexture {
  return cached('chip', () => {
    const [c, g] = makeCanvas(128);
    const pts: Array<[number, number]> = [[20, 30], [52, 18], [70, 40], [104, 34], [92, 66], [110, 92], [72, 100], [46, 84], [24, 96], [34, 62]];
    const draw = (scale: number, fill: string) => {
      g.save();
      g.translate(64, 60);
      g.scale(scale, scale);
      g.translate(-64, -60);
      g.fillStyle = fill;
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
      g.fill();
      g.restore();
    };
    draw(1.0, INK);
    draw(0.8, '#fff4d6');
    g.fillStyle = 'rgba(90,60,10,0.45)';
    g.beginPath();
    g.moveTo(50, 50);
    g.lineTo(80, 52);
    g.lineTo(70, 78);
    g.closePath();
    g.fill();
    return c;
  });
}

/** Cartoon black eye: dark purple ring with ink outline around one eye. */
function getBlackEyeTexture(): THREE.CanvasTexture {
  return cached('blackeye', () => {
    const [c, g] = makeCanvas(128);
    g.fillStyle = INK;
    g.beginPath();
    g.ellipse(64, 66, 58, 50, 0, 0, Math.PI * 2);
    g.fill();
    const grad = g.createRadialGradient(64, 66, 10, 64, 66, 54);
    grad.addColorStop(0, 'rgba(58,18,92,0.98)');
    grad.addColorStop(0.65, 'rgba(107,45,140,0.8)');
    grad.addColorStop(1, 'rgba(126,60,150,0.15)');
    g.fillStyle = grad;
    g.beginPath();
    g.ellipse(64, 66, 52, 44, 0, 0, Math.PI * 2);
    g.fill();
    return c;
  });
}

function getSmokeTexture(): THREE.CanvasTexture {
  if (smokeTexture) return smokeTexture;
  const [c, g] = makeCanvas(64);
  g.fillStyle = INK;
  g.beginPath();
  g.arc(32, 32, 29, 0, Math.PI * 2);
  g.fill();
  const grad = g.createRadialGradient(30, 30, 2, 32, 32, 25);
  grad.addColorStop(0, 'rgba(120,116,132,1)');
  grad.addColorStop(0.7, 'rgba(92,88,104,0.95)');
  grad.addColorStop(1, 'rgba(80,76,92,0.6)');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(32, 32, 25, 0, Math.PI * 2);
  g.fill();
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

function textureFor(kind: DecalKind): THREE.CanvasTexture {
  switch (kind) {
    case 'scuff': return getScuffTexture();
    case 'bandage': return getBandageTexture();
    case 'crack': return getCrackTexture(false);
    case 'dent': return getDentTexture();
    case 'chip': return getChipTexture();
    case 'blackeye': return getBlackEyeTexture();
  }
}

interface MatEntry {
  mat: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  baseRoughness: number;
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

// Desaturation / darkening per stage: visible but keeps each enemy's colors recognizable.
const STAGE_DESAT = [0, 0.2, 0.34, 0.46];
const STAGE_DARKEN = [0, 0.05, 0.11, 0.17];
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const WORN_GREY = new THREE.Color(0x5a5662);

interface Spot {
  /** anchor mesh name candidates (first found wins) */
  anchors: string[];
  /** horizontal offset as fraction of anchor half-width, -1..1 (model +X) */
  u: number;
  /** vertical position as fraction of anchor height, 0..1 */
  v: number;
  stage: DamageStage;
  kind: DecalKind;
  /** size as fraction of body height */
  size: number;
  rot?: number;
  /** 'front' casts from +Z, 'top' casts from above (helmet tops) */
  from?: 'front' | 'top';
}

const SPOTS: Record<EnemyKind, Spot[]> = {
  brute: [
    { anchors: ['Helmet'], u: -0.45, v: 0.62, stage: 1, kind: 'scuff', size: 0.24, rot: 0.3 },
    { anchors: ['Body'], u: 0.5, v: 0.32, stage: 1, kind: 'bandage', size: 0.26, rot: 0.2 },
    { anchors: ['Helmet'], u: 0.42, v: 0.6, stage: 2, kind: 'crack', size: 0.3, rot: 0.4 },
    { anchors: ['Body'], u: -0.55, v: 0.3, stage: 2, kind: 'dent', size: 0.2 },
    { anchors: ['Eyes_Sclera'], u: 0.5, v: 0.5, stage: 2, kind: 'blackeye', size: 0.27 },
    { anchors: ['Helmet'], u: -0.1, v: 0.7, stage: 3, kind: 'crack', size: 0.36, rot: 1.2 },
    { anchors: ['Body'], u: -0.1, v: 0.2, stage: 3, kind: 'crack', size: 0.3, rot: 0.2 },
    { anchors: ['Body'], u: 0.62, v: 0.55, stage: 3, kind: 'bandage', size: 0.22, rot: -0.4 },
  ],
  heavy: [
    { anchors: ['Helmet'], u: -0.5, v: 0.72, stage: 1, kind: 'scuff', size: 0.2, rot: 0.3 },
    { anchors: ['Helmet'], u: 0.5, v: 0.78, stage: 1, kind: 'chip', size: 0.17 },
    { anchors: ['Helmet'], u: 0.05, v: 0.8, stage: 2, kind: 'crack', size: 0.28, rot: 0.3 },
    { anchors: ['Pauldrons'], u: -0.8, v: 0.55, stage: 2, kind: 'dent', size: 0.16 },
    { anchors: ['Eyes_Sclera'], u: -0.5, v: 0.5, stage: 2, kind: 'blackeye', size: 0.2 },
    { anchors: ['Helmet'], u: -0.45, v: 0.62, stage: 3, kind: 'crack', size: 0.3, rot: 1.1 },
    { anchors: ['Helmet'], u: 0.55, v: 0.66, stage: 3, kind: 'chip', size: 0.2, rot: 0.8 },
    { anchors: ['Body'], u: 0.0, v: 0.25, stage: 3, kind: 'crack', size: 0.22 },
  ],
  trickster: [
    { anchors: ['Cap'], u: -0.45, v: 0.55, stage: 1, kind: 'scuff', size: 0.22, rot: 0.3 },
    { anchors: ['Body'], u: 0.5, v: 0.3, stage: 1, kind: 'bandage', size: 0.24, rot: 0.2 },
    { anchors: ['Cap'], u: 0.4, v: 0.55, stage: 2, kind: 'crack', size: 0.26, rot: 0.5 },
    { anchors: ['Body'], u: -0.55, v: 0.3, stage: 2, kind: 'dent', size: 0.18 },
    { anchors: ['Eyes_Sclera'], u: 0.5, v: 0.5, stage: 2, kind: 'blackeye', size: 0.26 },
    { anchors: ['Cap'], u: -0.05, v: 0.7, stage: 3, kind: 'crack', size: 0.3, rot: 1.3 },
    { anchors: ['Body'], u: 0.0, v: 0.22, stage: 3, kind: 'crack', size: 0.26 },
    { anchors: ['Body'], u: 0.6, v: 0.5, stage: 3, kind: 'bandage', size: 0.2, rot: -0.3 },
  ],
};

export class EnemyDamageVisual {
  private model!: THREE.Object3D;
  private kind: EnemyKind = 'brute';
  private mats: MatEntry[] = [];
  private decals: Decal[] = [];
  private decalRoot = new THREE.Group();
  private fxRoot = new THREE.Group();
  private smoke: SmokePuff[] = [];
  private sparks: Spark[] = [];
  private sweats: Array<{ mesh: THREE.Mesh; phase: number; side: number }> = [];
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
  private dead = false;
  private deathTimer = 0;
  private vanishPopped = false;
  // Posture offsets applied last frame, so they can be undone if the animation
  // clip did not rewrite the bone (otherwise they accumulate and sink the body).
  private postureDrop = 0;
  private postureBodyY = NaN;
  private postureBodyQ: THREE.Quaternion | null = null;
  private readonly postureBodyOffset = new THREE.Quaternion();
  private postureHatQ: THREE.Quaternion | null = null;
  private readonly postureHatOffset = new THREE.Quaternion();
  private postureLidLQ: THREE.Quaternion | null = null;
  private readonly postureLidLOffset = new THREE.Quaternion();
  private postureLidRQ: THREE.Quaternion | null = null;
  private readonly postureLidROffset = new THREE.Quaternion();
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
      if (m.isMesh) {
        if (m.name.startsWith('Heavy_')) this.kind = 'heavy';
        else if (m.name.startsWith('Trickster_')) this.kind = 'trickster';
      }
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
      this.mats.push({
        mat,
        baseColor: mat.color.clone(),
        baseRoughness: mat.roughness,
        weight: isEye ? 0.25 : 1,
      });
    }

    this.buildDecals(meshes, invModel);
    this.buildParticles();
    model.add(this.decalRoot);
    model.add(this.fxRoot);
    this.attached = true;
  }

  private buildDecals(meshes: THREE.Mesh[], invModel: THREE.Matrix4): void {
    if (!decalGeo) decalGeo = new THREE.PlaneGeometry(1, 1);
    const ray = new THREE.Raycaster();
    const prefix = this.kind === 'heavy' ? 'Heavy_' : this.kind === 'trickster' ? 'Trickster_' : 'Enemy_';

    for (const spot of SPOTS[this.kind]) {
      let anchor: THREE.Mesh | null = null;
      for (const a of spot.anchors) {
        anchor = meshes.find((m) => m.name === prefix + a) ?? null;
        if (anchor) break;
      }
      if (!anchor) continue;
      const ab = new THREE.Box3();
      if (!anchor.geometry.boundingBox) anchor.geometry.computeBoundingBox();
      ab.copy(anchor.geometry.boundingBox!).applyMatrix4(new THREE.Matrix4().multiplyMatrices(invModel, anchor.matrixWorld));
      const cx = (ab.min.x + ab.max.x) / 2;
      const cz = (ab.min.z + ab.max.z) / 2;
      const hw = (ab.max.x - ab.min.x) / 2;
      const x = cx + spot.u * hw * 0.9;
      const y = ab.min.y + spot.v * (ab.max.y - ab.min.y);

      const origin = new THREE.Vector3();
      const dir = new THREE.Vector3();
      if (spot.from === 'top') {
        origin.set(x, ab.max.y + this.height, cz).applyMatrix4(this.model.matrixWorld);
        dir.set(0, -1, 0).transformDirection(this.model.matrixWorld);
      } else {
        origin.set(x, y, ab.max.z + this.height * 1.5).applyMatrix4(this.model.matrixWorld);
        const target = new THREE.Vector3(x, y, cz).applyMatrix4(this.model.matrixWorld);
        dir.copy(target).sub(origin).normalize();
      }
      ray.set(origin, dir);
      ray.far = this.height * 6;
      // Only hit the anchor mesh (and its siblings) but prefer anchor: cast against all, take first non-outline
      const hits = ray.intersectObjects(meshes, false);
      if (!hits.length || !hits[0].face) continue;
      const hit = hits[0];
      const n = hit.face!.normal.clone().transformDirection(hit.object.matrixWorld);
      if (n.dot(dir) > 0) n.negate();
      const local = hit.point.clone().applyMatrix4(invModel);
      const localN = n.clone().transformDirection(invModel).normalize();

      const isEye = spot.kind === 'blackeye';
      const mat = new THREE.MeshBasicMaterial({
        map: textureFor(spot.kind),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(decalGeo, mat);
      if (isEye) {
        // Black eye: sit on the front of the eye, facing the camera-facing +Z side,
        // pushed forward past the brow/helmet rim so it is never buried.
        mesh.position.set(local.x, ab.min.y + (ab.max.y - ab.min.y) * 0.42, ab.max.z + this.height * 0.035);
        mesh.lookAt(mesh.position.clone().add(new THREE.Vector3(0, 0.45, 1)));
        mat.depthTest = false;
      } else {
        mesh.position.copy(local).addScaledVector(localN, this.height * 0.008);
        mesh.lookAt(mesh.position.clone().add(localN));
      }
      mesh.rotateZ(spot.rot ?? 0);
      const s = this.height * spot.size;
      if (isEye) mesh.scale.set(s * 1.05, s * 0.9, 1);
      else mesh.scale.setScalar(s);
      mesh.renderOrder = isEye ? 8 : 3;
      mesh.visible = false;
      mesh.name = 'damage_decal_' + spot.kind;
      this.decalRoot.add(mesh);
      this.decals.push({ mesh, mat, stage: spot.stage });
    }
  }

  private buildParticles(): void {
    if (!spriteGeo) spriteGeo = new THREE.PlaneGeometry(1, 1);
    if (!sparkGeo) sparkGeo = new THREE.TetrahedronGeometry(0.035, 0);
    if (!sparkMat) sparkMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });

    for (let i = 0; i < 8; i++) {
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
    for (const side of [1, -1]) {
      const mesh = new THREE.Mesh(spriteGeo, this.sweatMat);
      mesh.visible = false;
      mesh.renderOrder = 7;
      this.fxRoot.add(mesh);
      this.sweats.push({ mesh, phase: side > 0 ? 0 : 0.5, side });
    }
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
    const targetWear = isDead ? 1 : this.stage;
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
    const s = Math.max(0, Math.min(3, this.wear));
    const i0 = Math.floor(s);
    const i1 = Math.min(3, i0 + 1);
    const f = s - i0;
    const desat = THREE.MathUtils.lerp(STAGE_DESAT[i0], STAGE_DESAT[i1], f);
    const dark = THREE.MathUtils.lerp(STAGE_DARKEN[i0], STAGE_DARKEN[i1], f);
    const hsl = { h: 0, s: 0, l: 0 };
    for (const e of this.mats) {
      const k = e.weight;
      e.baseColor.getHSL(hsl);
      e.mat.color.setHSL(hsl.h, hsl.s * (1 - desat * k), hsl.l * (1 - dark * k));
      // slight grey pull so very saturated colors still read as worn
      e.mat.color.lerp(WORN_GREY, desat * 0.25 * k);
      e.mat.roughness = Math.min(1, e.baseRoughness + s * 0.08 * k);
    }
  }

  private applyDecals(): void {
    for (const d of this.decals) {
      const on = this.stage >= d.stage;
      const target = on ? 1 : 0;
      d.mat.opacity += (target - d.mat.opacity) * 0.25;
      d.mesh.visible = d.mat.opacity > 0.02;
    }
  }

  /** Undo last frame's multiplicative rotation offset if the clip left the bone untouched. */
  private undoRotation(bone: THREE.Object3D | null, last: THREE.Quaternion | null, offset: THREE.Quaternion): void {
    if (!bone || !last) return;
    if (Math.abs(bone.quaternion.dot(last)) > 0.9999995) {
      bone.quaternion.multiply(_q.copy(offset).invert());
    }
  }

  private applyPosture(state: CombatState): void {
    const calm =
      state === 'idle' || state === 'move' || state === 'block' || state === 'stagger' || state === 'hop_back';
    const stage = this.stage;

    // Undo offsets from the previous frame when the animation did not reset the bone.
    if (this.bodyBone) {
      if (this.postureDrop !== 0 && Math.abs(this.bodyBone.position.y - this.postureBodyY) < 1e-6) {
        this.bodyBone.position.y += this.postureDrop;
      }
      this.undoRotation(this.bodyBone, this.postureBodyQ, this.postureBodyOffset);
    }
    this.undoRotation(this.hatBone, this.postureHatQ, this.postureHatOffset);
    this.undoRotation(this.eyelidL, this.postureLidLQ, this.postureLidLOffset);
    this.undoRotation(this.eyelidR, this.postureLidRQ, this.postureLidROffset);
    this.postureDrop = 0;
    this.postureBodyOffset.identity();
    this.postureHatOffset.identity();
    this.postureLidLOffset.identity();
    this.postureLidROffset.identity();

    if (calm && stage >= 2 && this.bodyBone) {
      // Stage 2: slight hunch. Stage 3: slumped + dizzy wobble.
      const hunch = stage === 3 ? 0.3 : 0.15;
      const sway = stage === 3 ? Math.sin(this.time * 2.1) * 0.05 : 0;
      _e.set(hunch, 0, sway);
      this.postureBodyOffset.multiply(_q.setFromEuler(_e));
      this.bodyBone.quaternion.multiply(_q);
      this.postureDrop = this.height * (stage === 3 ? 0.03 : 0.012);
      this.bodyBone.position.y -= this.postureDrop;
      if (stage === 3) {
        _e.set(Math.sin(this.time * 5.3) * 0.06, 0, Math.sin(this.time * 4.1 + 1.0) * 0.1);
        this.postureBodyOffset.multiply(_q.setFromEuler(_e));
        this.bodyBone.quaternion.multiply(_q);
      }
    }

    if (this.hatBone) {
      if (this.kind === 'trickster' && stage >= 1) {
        // Bent fin cap: droops sideways and forward, worse each stage
        const bend = stage === 1 ? 0.22 : stage === 2 ? 0.42 : 0.62;
        _e.set(bend * 0.45, 0, -bend);
        this.postureHatOffset.multiply(_q.setFromEuler(_e));
        this.hatBone.quaternion.multiply(_q);
      } else if (calm && stage === 3) {
        _e.set(0.14, 0, 0.08);
        this.postureHatOffset.multiply(_q.setFromEuler(_e));
        this.hatBone.quaternion.multiply(_q);
      }
    }

    // Squint: both brows at stage 1 lightly, stage 2+ one eye more squinted
    const squint = stage === 0 ? 0 : stage === 1 ? 0.1 : stage === 2 ? 0.22 : 0.34;
    if (squint > 0) {
      _q2.setFromAxisAngle(_v.set(1, 0, 0), squint * 0.7);
      this.postureLidLOffset.copy(_q2);
      this.eyelidL?.quaternion.multiply(_q2);
      _q2.setFromAxisAngle(_v.set(1, 0, 0), squint * (stage >= 2 ? 1.6 : 1));
      this.postureLidROffset.copy(_q2);
      this.eyelidR?.quaternion.multiply(_q2);
    }

    // Remember what we left each bone at, to detect whether the clip rewrites it next frame.
    if (this.bodyBone) {
      this.postureBodyY = this.bodyBone.position.y;
      (this.postureBodyQ ??= new THREE.Quaternion()).copy(this.bodyBone.quaternion);
    }
    if (this.hatBone) (this.postureHatQ ??= new THREE.Quaternion()).copy(this.hatBone.quaternion);
    if (this.eyelidL) (this.postureLidLQ ??= new THREE.Quaternion()).copy(this.eyelidL.quaternion);
    if (this.eyelidR) (this.postureLidRQ ??= new THREE.Quaternion()).copy(this.eyelidR.quaternion);
  }

  private billboard(obj: THREE.Object3D, camera: THREE.Camera | null): void {
    if (!camera || !obj.parent) return;
    obj.parent.getWorldQuaternion(_q).invert();
    obj.quaternion.copy(_q).multiply(camera.getWorldQuaternion(_q2));
  }

  private updateFx(dt: number, camera: THREE.Camera | null): void {
    const stage = this.stage;
    const topWorld = this.topY;

    // Stage 2: small occasional wisp. Stage 3: steady smoke trail.
    if (stage >= 2) {
      this.smokeTimer -= dt;
      if (this.smokeTimer <= 0) {
        this.smokeTimer = stage === 3 ? 0.14 : 0.85 + Math.random() * 0.5;
        const p = this.smoke.find((s) => s.life <= 0);
        if (p) {
          p.maxLife = stage === 3 ? 1.3 + Math.random() * 0.3 : 0.8;
          p.life = p.maxLife;
          const side = this.kind === 'trickster' ? -1 : 1;
          p.sprite.position.set(
            side * this.radius * (0.55 + Math.random() * 0.2),
            topWorld * (stage === 3 ? 0.95 : 0.85),
            -this.radius * 0.35,
          );
          p.vx = side * 0.12 + (Math.random() - 0.5) * 0.08;
          p.vz = (Math.random() - 0.5) * 0.1;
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
      p.sprite.position.y += dt * this.height * 0.5;
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.z += p.vz * dt;
      p.sprite.scale.setScalar(this.height * (0.07 + t * (stage === 3 ? 0.17 : 0.1)));
      p.mat.opacity = Math.sin(Math.min(1, t) * Math.PI) * (stage === 3 ? 0.85 : 0.6);
      p.sprite.visible = p.life > 0;
      this.billboard(p.sprite, camera);
    }

    if (stage >= 2) {
      this.sparkTimer -= dt;
      if (this.sparkTimer <= 0) {
        this.sparkTimer = (stage === 3 ? 0.4 : 1.0) + Math.random() * 0.3;
        const count = stage === 3 ? 3 : 1;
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
          s.vx = Math.sin(a) * (0.8 + Math.random());
          s.vz = Math.cos(a) * (0.8 + Math.random());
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

    for (const sw of this.sweats) {
      const show = stage === 3;
      sw.mesh.visible = show;
      if (!show) continue;
      sw.phase = (sw.phase + dt * 1.1) % 1;
      sw.mesh.position.set(
        sw.side * this.radius * 1.2,
        topWorld * (0.86 - sw.phase * 0.14) + Math.sin(this.time * 9 + sw.side) * this.height * 0.01,
        this.radius * 0.45,
      );
      const pop = sw.phase < 0.15 ? sw.phase / 0.15 : 1;
      sw.mesh.scale.setScalar(this.height * 0.15 * pop);
      this.billboard(sw.mesh, camera);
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
    for (const sw of this.sweats) sw.mesh.visible = false;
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

  /** Slower idle at critical HP, and slower recovery animations (hitstun / attack recovery). */
  public idleTempoScale(clip: string, state: CombatState): number {
    if (this.stage !== 3 || state === 'dead') return 1;
    if (clip === 'Idle') return 0.7;
    if (state === 'attack_recovery' || state === 'hitstun') return 0.75;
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
