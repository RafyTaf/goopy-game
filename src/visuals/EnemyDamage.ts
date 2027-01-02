import * as THREE from 'three';
import type { CombatState } from '../combat/types';

/**
 * Progressive R-rated crisp-cartoon surface damage for Brute, Titan, and Zip.
 *
 * All bruises, cuts, swelling, black eye, and red blood splatter are rendered directly
 * onto UV-mapped CanvasTextures applied to the enemy's actual Blender body/helmet/armor
 * meshes — ZERO floating 3D decal quads! Moves 100% locked to the skinned mesh through
 * every animation, spin, wall-bounce, and cinematic finisher.
 */

export type DamageStage = 0 | 1 | 2 | 3;

export function damageStageForHp(hpFrac: number): DamageStage {
  if (hpFrac > 0.70) return 0;
  if (hpFrac > 0.40) return 1;
  if (hpFrac > 0.18) return 2;
  return 3;
}

const STAGE_DESAT = [0, 0.06, 0.14, 0.22];
const STAGE_DARKEN = [0, 0.04, 0.10, 0.16];

// Deterministic PRNG so each enemy's splatters look crisp & consistent across stages
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawCartoonSplatter(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string,
  outlineColor: string,
  rand: () => number,
  drips = 0,
): void {
  const lobes = 7 + Math.floor(rand() * 5);
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i <= lobes * 4; i++) {
    const a = (i / (lobes * 4)) * Math.PI * 2;
    const r = radius * (0.62 + 0.36 * Math.sin(a * lobes + rand() * 0.4) + 0.14 * Math.cos(a * 3));
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, radius * 0.08);
  ctx.strokeStyle = outlineColor;
  ctx.stroke();

  // Satellite droplets around the main splat
  const drops = 3 + Math.floor(rand() * 4);
  for (let d = 0; d < drops; d++) {
    const a = rand() * Math.PI * 2;
    const dist = radius * (1.1 + rand() * 0.85);
    const dr = Math.max(2, radius * (0.12 + rand() * 0.18));
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * dist, cy + Math.sin(a) * dist, dr, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }

  // Gravity blood drips running downward (+Y in canvas = downward on mesh!)
  for (let k = 0; k < drips; k++) {
    const dx = (rand() - 0.5) * radius * 1.1;
    const len = radius * (0.9 + rand() * 1.8);
    const w = Math.max(2.5, radius * (0.14 + rand() * 0.1));
    ctx.beginPath();
    ctx.moveTo(cx + dx - w * 0.5, cy + radius * 0.35);
    ctx.lineTo(cx + dx + w * 0.5, cy + radius * 0.35);
    ctx.lineTo(cx + dx + w * 0.35, cy + radius * 0.35 + len);
    ctx.arc(cx + dx, cy + radius * 0.35 + len, w * 0.55, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.restore();
}

function drawCartoonCut(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  len: number,
  angle: number,
  width: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  // Crisp dark-red/black outer outline
  ctx.beginPath();
  ctx.moveTo(-len * 0.5, 0);
  ctx.quadraticCurveTo(0, -width * 0.9, len * 0.5, 0);
  ctx.quadraticCurveTo(0, width * 0.9, -len * 0.5, 0);
  ctx.closePath();
  ctx.fillStyle = '#3b070a';
  ctx.fill();
  // Bright crimson inner gash
  ctx.beginPath();
  ctx.moveTo(-len * 0.42, 0);
  ctx.quadraticCurveTo(0, -width * 0.52, len * 0.42, 0);
  ctx.quadraticCurveTo(0, width * 0.52, -len * 0.42, 0);
  ctx.closePath();
  ctx.fillStyle = '#dc2626';
  ctx.fill();
  ctx.restore();
}

function drawBruise(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  angle: number,
  alpha: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const grad = ctx.createRadialGradient(0, 0, rx * 0.15, 0, 0, Math.max(rx, ry));
  grad.addColorStop(0, `rgba(59, 7, 100, ${alpha})`);
  grad.addColorStop(0.55, `rgba(88, 28, 135, ${alpha * 0.72})`);
  grad.addColorStop(0.85, `rgba(127, 29, 29, ${alpha * 0.35})`);
  grad.addColorStop(1, 'rgba(59, 7, 100, 0)');
  ctx.scale(1, ry / Math.max(1, rx));
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();
}

/**
 * Generates a crisp 512x512 UV-mapped cartoon damage texture for a given base color and stage.
 * Spherical UV convention from add_uvs_and_decap.py:
 *   u = 0.5 -> front face (-Y), canvas x = 256
 *   v = 0.5 -> equator, canvas y = 256 (Three.js flipY=true maps v=1 to canvas y=0, v=0 to y=512)
 */
const DAMAGE_TEX_CACHE = new Map<string, THREE.CanvasTexture>();
const IS_TOUCH_DEVICE = typeof window !== 'undefined' && (
  'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0
);

function buildDamageTexture(
  baseHex: string,
  stage: DamageStage,
  isBody: boolean,
  seed: number,
): THREE.CanvasTexture {
  const variant = Math.abs(seed) % 3;
  const size = IS_TOUCH_DEVICE ? 256 : 512;
  const cacheKey = `${baseHex}|${stage}|${isBody ? 1 : 0}|${variant}|${size}`;
  const cached = DAMAGE_TEX_CACHE.get(cacheKey);
  if (cached) return cached;

  const W = 512;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  if (size !== 512) {
    ctx.scale(size / 512, size / 512);
  }

  // Base fill
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, W, H);

  if (stage === 0) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    DAMAGE_TEX_CACHE.set(cacheKey, tex);
    return tex;
  }

  const rand = mulberry32(seed + stage * 997);

  // STAGE 1+ : Bruises, light scuffs, first fresh cuts & blood droplets on face & torso
  if (isBody) {
    // Cheek & torso bruises (front face is around x=256, y=200..300)
    drawBruise(ctx, 292, 244, 28, 20, 0.2, 0.62);
    drawBruise(ctx, 215, 295, 32, 22, -0.3, 0.52);
    drawBruise(ctx, 165, 260, 26, 18, 0.4, 0.45);
    drawBruise(ctx, 350, 275, 28, 20, -0.25, 0.45);

    // Crisp cartoon cuts + small blood splatters
    drawCartoonCut(ctx, 285, 255, 34, -0.35, 5.5);
    drawCartoonCut(ctx, 225, 310, 30, 0.42, 5.0);
    drawCartoonSplatter(ctx, 286, 262, 14, '#b91c1c', '#450a0a', rand, 1);
    drawCartoonSplatter(ctx, 228, 318, 12, '#dc2626', '#450a0a', rand, 1);
  } else {
    // Helmet / armor scuffs & first blood flecks
    drawCartoonCut(ctx, 240, 210, 38, 0.3, 4.5);
    drawCartoonSplatter(ctx, 275, 230, 15, '#b91c1c', '#450a0a', rand, 1);
    drawCartoonSplatter(ctx, 195, 250, 11, '#991b1b', '#450a0a', rand, 0);
  }

  // STAGE 2+ : Swollen black eye, deeper gashes, heavy crimson splatter across front & sides
  if (stage >= 2) {
    if (isBody) {
      // Big bruised & swollen black eye around left eye area (u~0.44 -> x~224, v~0.55 -> y~230)
      drawBruise(ctx, 222, 228, 34, 24, -0.12, 0.85);
      // Swollen brow puff + split lip / lower cheek cut
      drawCartoonCut(ctx, 256, 285, 42, 0.12, 7.0);
      drawCartoonCut(ctx, 306, 224, 36, -0.5, 6.5);
      drawCartoonCut(ctx, 180, 290, 40, 0.55, 6.5);

      // Heavy crimson blood splatters with drips
      drawCartoonSplatter(ctx, 252, 295, 24, '#b91c1c', '#450a0a', rand, 2);
      drawCartoonSplatter(ctx, 308, 245, 20, '#dc2626', '#450a0a', rand, 2);
      drawCartoonSplatter(ctx, 190, 275, 22, '#991b1b', '#450a0a', rand, 2);
      drawCartoonSplatter(ctx, 360, 260, 18, '#b91c1c', '#450a0a', rand, 1);
      drawCartoonSplatter(ctx, 120, 270, 19, '#991b1b', '#450a0a', rand, 1);
    } else {
      drawCartoonCut(ctx, 285, 195, 46, -0.42, 6.0);
      drawCartoonSplatter(ctx, 250, 205, 24, '#b91c1c', '#450a0a', rand, 2);
      drawCartoonSplatter(ctx, 325, 245, 20, '#991b1b', '#450a0a', rand, 1);
      drawCartoonSplatter(ctx, 160, 230, 18, '#dc2626', '#450a0a', rand, 1);
    }
  }

  // STAGE 3 : Drenched in R-rated crisp cartoon blood, deep gashes, heavy bruising all around
  if (stage >= 3) {
    if (isBody) {
      drawBruise(ctx, 292, 226, 36, 26, 0.18, 0.88);
      drawBruise(ctx, 256, 325, 52, 32, 0.05, 0.72);
      drawCartoonCut(ctx, 242, 258, 52, -0.25, 9.0);
      drawCartoonCut(ctx, 282, 315, 48, 0.35, 8.5);
      drawCartoonCut(ctx, 155, 245, 46, -0.6, 8.0);
      drawCartoonCut(ctx, 365, 295, 48, 0.48, 8.0);

      // Dramatic crimson & dark-red blood splashes & drips across face, chest, sides, back
      drawCartoonSplatter(ctx, 245, 268, 34, '#991b1b', '#3b070a', rand, 3);
      drawCartoonSplatter(ctx, 288, 308, 30, '#dc2626', '#450a0a', rand, 3);
      drawCartoonSplatter(ctx, 210, 240, 24, '#b91c1c', '#450a0a', rand, 2);
      drawCartoonSplatter(ctx, 338, 250, 26, '#991b1b', '#3b070a', rand, 2);
      drawCartoonSplatter(ctx, 145, 290, 28, '#b91c1c', '#450a0a', rand, 2);
      drawCartoonSplatter(ctx, 72, 265, 26, '#991b1b', '#3b070a', rand, 2);
      drawCartoonSplatter(ctx, 435, 265, 26, '#b91c1c', '#450a0a', rand, 2);
    } else {
      drawCartoonCut(ctx, 235, 235, 54, 0.25, 7.5);
      drawCartoonSplatter(ctx, 260, 180, 32, '#991b1b', '#3b070a', rand, 3);
      drawCartoonSplatter(ctx, 200, 250, 26, '#dc2626', '#450a0a', rand, 2);
      drawCartoonSplatter(ctx, 340, 220, 28, '#b91c1c', '#450a0a', rand, 2);
      drawCartoonSplatter(ctx, 90, 230, 24, '#991b1b', '#3b070a', rand, 1);
      drawCartoonSplatter(ctx, 420, 230, 24, '#991b1b', '#3b070a', rand, 1);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  DAMAGE_TEX_CACHE.set(cacheKey, tex);
  return tex;
}

interface TexturedSurface {
  mat: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  textures: [THREE.CanvasTexture, THREE.CanvasTexture, THREE.CanvasTexture, THREE.CanvasTexture];
  appliedStage: DamageStage;
}

interface MatEntry {
  mat: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  baseRoughness: number;
  weight: number;
}

export class EnemyDamageVisual {
  private mats: MatEntry[] = [];
  private surfaces: TexturedSurface[] = [];
  private eyePupils: THREE.Object3D[] = [];
  private eyeScleraMats: { mat: THREE.MeshStandardMaterial; baseColor: THREE.Color }[] = [];
  private bodyBone: THREE.Bone | null = null;
  private headBone: THREE.Bone | null = null;

  private hpFrac = 1;
  private stage: DamageStage = 0;
  private wear = 0;
  private dead = false;
  private deathTimer = 0;
  private time = 0;

  public attach(model: THREE.Object3D, bodyMaterials: THREE.MeshStandardMaterial[]): void {
    this.mats = [];
    this.surfaces = [];
    this.eyePupils = [];
    this.eyeScleraMats = [];

    // Locate bones for subtle slump at critical HP
    model.traverse((obj) => {
      if ((obj as THREE.Bone).isBone) {
        const b = obj as THREE.Bone;
        const n = b.name.toLowerCase();
        if (n === 'body') this.bodyBone = b;
        else if (n === 'hat') this.headBone = b;
      }
    });

    // Collect UV-mapped body/helmet/armor meshes and generate 4 baked surface damage textures per material
    const texturedMatSet = new Set<THREE.MeshStandardMaterial>();
    let seedCounter = 1337;

    model.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const n = mesh.name;

      // Track eye meshes for dead X-eye/closed-eye look
      if (/Eyes_Pupil|Eyes_Iris/i.test(n)) {
        this.eyePupils.push(mesh);
      } else if (/Eyes_Sclera/i.test(n)) {
        const m = mesh.material as THREE.MeshStandardMaterial;
        if (m && m.color) {
          this.eyeScleraMats.push({ mat: m, baseColor: m.color.clone() });
        }
      }

      // Skip outlines, eyes, and hidden decap stumps
      if (/Outline|Eye|Brow|Face_Line|Decap_/i.test(n)) return;

      const hasUv = Boolean(mesh.geometry?.attributes?.uv);
      if (!hasUv) return;

      const isBody = /_Body$/i.test(n);
      const isArmor = /_Helmet|_Cap|_Pauldrons|_Gauntlets|_Mitts|_Belt|_Scarf/i.test(n);
      if (!isBody && !isArmor) return;

      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const rawMat of mats) {
        const mat = rawMat as THREE.MeshStandardMaterial;
        if (!mat || !mat.isMeshStandardMaterial || texturedMatSet.has(mat)) continue;
        // Clone material if shared so each enemy instance has independent damage stages!
        texturedMatSet.add(mat);
        const baseColor = mat.color.clone();
        const hex = '#' + baseColor.getHexString();
        seedCounter += 173;
        const textures: [THREE.CanvasTexture, THREE.CanvasTexture, THREE.CanvasTexture, THREE.CanvasTexture] = [
          buildDamageTexture(hex, 0, isBody, seedCounter),
          buildDamageTexture(hex, 1, isBody, seedCounter),
          buildDamageTexture(hex, 2, isBody, seedCounter),
          buildDamageTexture(hex, 3, isBody, seedCounter),
        ];
        // Set material color to white when texture carries the base color so color isn't doubled!
        mat.color.setHex(0xffffff);
        mat.map = textures[0];
        mat.needsUpdate = true;

        this.surfaces.push({
          mat,
          baseColor,
          textures,
          appliedStage: 0,
        });
      }
    });

    // Track non-textured body materials for subtle wear darkening
    for (const m of bodyMaterials) {
      if (texturedMatSet.has(m)) continue;
      if (/outline/i.test(m.name)) continue;
      const weight = /black|dark|line/i.test(m.name) ? 0.25 : 0.65;
      this.mats.push({
        mat: m,
        baseColor: m.color.clone(),
        baseRoughness: m.roughness ?? 0.5,
        weight,
      });
    }
  }

  public setHealth(frac: number): void {
    this.hpFrac = Math.max(0, Math.min(1, frac));
  }

  public getStage(): DamageStage {
    return this.stage;
  }

  public update(
    state: CombatState,
    dt: number,
    _camera: THREE.Camera | null,
  ): { scale: number; flash: number } {
    this.time += dt;
    const isDead = state === 'dead';
    if (isDead && !this.dead) {
      this.dead = true;
      this.deathTimer = 0;
      this.applyDeadEyes(true);
    } else if (!isDead && this.dead) {
      this.dead = false;
      this.deathTimer = 0;
      this.applyDeadEyes(false);
    }

    const nextStage: DamageStage = isDead ? 3 : damageStageForHp(this.hpFrac);
    this.stage = nextStage;
    const targetWear = isDead ? 3 : this.stage;
    this.wear += (targetWear - this.wear) * Math.min(1, dt * 8);

    this.applySurfaceTextures();
    this.applyMaterials();

    if (isDead) {
      this.deathTimer += dt;
      const flash = this.deathTimer < 0.14 ? 1 - this.deathTimer / 0.14 : 0;
      return { scale: 1, flash };
    }

    this.applyPosture(state);
    return { scale: 1, flash: 0 };
  }

  private applyDeadEyes(dead: boolean): void {
    // Hide living pupils/irises and dim sclera to dark lifeless grey on death
    for (const p of this.eyePupils) {
      p.visible = !dead;
    }
    for (const s of this.eyeScleraMats) {
      if (dead) {
        s.mat.color.setHex(0x374151);
      } else {
        s.mat.color.copy(s.baseColor);
      }
    }
  }

  private applySurfaceTextures(): void {
    for (const s of this.surfaces) {
      if (s.appliedStage !== this.stage) {
        s.appliedStage = this.stage;
        s.mat.map = s.textures[this.stage];
      }
      // Subtle darkening at heavy wear while keeping blood bright & readable
      const shade = 1 - this.wear * 0.045;
      s.mat.color.setRGB(shade, shade, shade);
    }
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
      e.mat.roughness = Math.min(0.95, e.baseRoughness + 0.12 * (s / 3) * k);
    }
  }

  private applyPosture(state: CombatState): void {
    // Only apply gentle exhausted hunch during neutral idle/move (never sinks through floor!)
    if (this.stage < 3 || (state !== 'idle' && state !== 'move')) return;
    if (this.bodyBone) {
      this.bodyBone.rotation.x += 0.14 + Math.sin(this.time * 3.8) * 0.03;
    }
    if (this.headBone) {
      this.headBone.rotation.z += Math.sin(this.time * 2.6) * 0.05;
    }
  }

  public consumeVanishPop(): boolean {
    return false;
  }

  public isGone(): boolean {
    return false;
  }

  public idleTempoScale(clip: string | null, state: CombatState): number {
    if (this.stage !== 3 || state === 'dead') return 1;
    if (clip === 'Idle' || clip === 'Walk') return 0.72;
    return 1;
  }

  public dispose(): void {
    for (const s of this.surfaces) {
      for (const tex of s.textures) {
        tex.dispose();
      }
    }
    this.surfaces = [];
    this.mats = [];
  }
}
