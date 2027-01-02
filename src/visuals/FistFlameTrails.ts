import * as THREE from 'three';
import type { HandSide } from '../config';

const TRAIL_POINTS = 9;
const MAX_EMBERS = 36;

interface RibbonState {
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  mat: THREE.ShaderMaterial;
  positions: Float32Array;
  pointsX: Float32Array;
  pointsY: Float32Array;
  pointsZ: Float32Array;
  widths: Float32Array;
  count: number;
  intensity: number;
  flareTimer: number;
  flareDuration: number;
  flareStrength: number;
  haloMesh: THREE.Mesh;
  haloMat: THREE.ShaderMaterial;
}

interface EmberSlot {
  active: boolean;
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  heavy: boolean;
}

const RIBBON_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RIBBON_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  varying vec2 vUv;

  void main() {
    // vUv.x: 0 = fist tip (head), 1 = trailing tail
    // vUv.y: 0..1 across ribbon width
    float along = clamp(vUv.x, 0.0, 1.0);
    float across = abs(vUv.y - 0.5) * 2.0;

    // Organic flame-tongue edge modulation (stronger toward tail, crisp near fist)
    float wave = sin(along * 18.0 - uTime * 26.0) * 0.14 + cos(along * 31.0 - uTime * 40.0) * 0.07;
    float edgeDist = across + wave * (0.25 + along * 0.85);

    // Teardrop flame core + warm fiery outer mantle
    float core = smoothstep(0.48, 0.0, edgeDist) * pow(1.0 - along, 1.15);
    float outer = smoothstep(1.0, 0.12, edgeDist);

    // Crisp head wrap around fist, smooth pointed flame tail fade
    float headFade = smoothstep(0.0, 0.06, along);
    float tailFade = pow(1.0 - along, 1.75);
    float alpha = (outer * 0.54 + core * 0.52) * headFade * tailFade * min(1.05, uIntensity * 0.85);

    // True warm golden-orange flame (keeps rich fire color under HDR bloom instead of blowing out to white)
    vec3 goldCore  = vec3(1.0, 0.82, 0.34);
    vec3 fireOrg   = vec3(0.98, 0.38, 0.05);
    vec3 emberEdge = vec3(0.82, 0.12, 0.28);

    vec3 bodyCol = mix(fireOrg, emberEdge, smoothstep(0.28, 0.92, along));
    vec3 col = mix(bodyCol, goldCore, clamp(core * 1.05, 0.0, 1.0));

    if (alpha < 0.008) discard;
    gl_FragColor = vec4(col * (0.78 + 0.24 * min(1.2, uIntensity)), clamp(alpha, 0.0, 0.82));
  }
`;

const HALO_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const HALO_FRAG = /* glsl */ `
  uniform float uIntensity;
  uniform float uHeavy;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;
    float core = exp(-r * r * 7.5);
    float glow = pow(1.0 - r, 2.2);
    vec3 innerCol = vec3(1.0, 0.86, 0.42);
    vec3 outerCol = mix(vec3(1.0, 0.54, 0.14), vec3(1.0, 0.32, 0.38), uHeavy * 0.35);
    vec3 col = mix(outerCol, innerCol, core);
    float alpha = (core * 0.85 + glow * 0.42) * uIntensity;
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.9));
  }
`;

const EMBER_VERT = /* glsl */ `
  attribute float aSize;
  attribute vec4 aColor;
  varying vec4 vColor;
  void main() {
    vColor = aColor;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * (220.0 / max(1.0, -mvPos.z));
    gl_Position = projectionMatrix * mvPos;
  }
`;

const EMBER_FRAG = /* glsl */ `
  varying vec4 vColor;
  void main() {
    if (vColor.a < 0.01) discard;
    vec2 p = (gl_PointCoord - 0.5) * 2.0;
    float r2 = dot(p, p);
    if (r2 > 1.0) discard;
    float falloff = exp(-r2 * 4.2);
    gl_FragColor = vec4(vColor.rgb, vColor.a * falloff);
  }
`;

/**
 * Pooled, zero-allocation cinematic fist flame trails + subtle contact flare & ember flicks.
 * Active ONLY during cinematic counters & executions (never normal gameplay punches).
 */
export class FistFlameTrails {
  private group = new THREE.Group();
  private leftRibbon: RibbonState;
  private rightRibbon: RibbonState;

  // Pooled ember flicks (single Points draw call)
  private embers: EmberSlot[] = [];
  private emberPos: Float32Array;
  private emberSize: Float32Array;
  private emberColor: Float32Array;
  private emberGeo: THREE.BufferGeometry;
  private emberMat: THREE.ShaderMaterial;
  private emberPoints: THREE.Points;

  private elapsed = 0;

  // Pre-allocated scratch vectors (zero per-frame allocations)
  private readonly _tan = new THREE.Vector3();
  private readonly _toCam = new THREE.Vector3();
  private readonly _side = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    this.group.name = 'CinematicFistFlameTrails';
    this.group.frustumCulled = false;
    scene.add(this.group);

    this.leftRibbon = this.createRibbon();
    this.rightRibbon = this.createRibbon();

    this.emberPos = new Float32Array(MAX_EMBERS * 3);
    this.emberSize = new Float32Array(MAX_EMBERS);
    this.emberColor = new Float32Array(MAX_EMBERS * 4);
    for (let i = 0; i < MAX_EMBERS; i++) {
      this.embers.push({
        active: false,
        age: 0,
        life: 0.25,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        size: 0,
        heavy: false,
      });
      this.emberPos[i * 3 + 1] = -50;
    }

    this.emberGeo = new THREE.BufferGeometry();
    this.emberGeo.setAttribute('position', new THREE.BufferAttribute(this.emberPos, 3));
    this.emberGeo.setAttribute('aSize', new THREE.BufferAttribute(this.emberSize, 1));
    this.emberGeo.setAttribute('aColor', new THREE.BufferAttribute(this.emberColor, 4));

    this.emberMat = new THREE.ShaderMaterial({
      vertexShader: EMBER_VERT,
      fragmentShader: EMBER_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.emberPoints = new THREE.Points(this.emberGeo, this.emberMat);
    this.emberPoints.frustumCulled = false;
    this.emberPoints.visible = false;
    this.emberPoints.renderOrder = 14;
    this.group.add(this.emberPoints);
  }

  private createRibbon(): RibbonState {
    const vertCount = TRAIL_POINTS * 2;
    const positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices: number[] = [];

    for (let i = 0; i < TRAIL_POINTS; i++) {
      const u = i / (TRAIL_POINTS - 1);
      uvs[i * 4 + 0] = u;
      uvs[i * 4 + 1] = 0;
      uvs[i * 4 + 2] = u;
      uvs[i * 4 + 3] = 1;
      if (i < TRAIL_POINTS - 1) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 0 },
      },
      vertexShader: RIBBON_VERT,
      fragmentShader: RIBBON_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = 12;
    this.group.add(mesh);

    const haloGeo = new THREE.PlaneGeometry(1, 1);
    const haloMat = new THREE.ShaderMaterial({
      uniforms: {
        uIntensity: { value: 0 },
        uHeavy: { value: 0 },
      },
      vertexShader: HALO_VERT,
      fragmentShader: HALO_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    haloMesh.frustumCulled = false;
    haloMesh.visible = false;
    haloMesh.renderOrder = 13;
    this.group.add(haloMesh);

    return {
      mesh,
      geo,
      mat,
      positions,
      pointsX: new Float32Array(TRAIL_POINTS),
      pointsY: new Float32Array(TRAIL_POINTS),
      pointsZ: new Float32Array(TRAIL_POINTS),
      widths: new Float32Array(TRAIL_POINTS),
      count: 0,
      intensity: 0,
      flareTimer: 0,
      flareDuration: 0.14,
      flareStrength: 0,
      haloMesh,
      haloMat,
    };
  }

  /** Pre-compile ribbon, halo, and ember shader programs at load so first finisher never hitches. */
  public prewarm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    const prevL = this.leftRibbon.mesh.visible;
    const prevR = this.rightRibbon.mesh.visible;
    const prevHL = this.leftRibbon.haloMesh.visible;
    const prevHR = this.rightRibbon.haloMesh.visible;
    const prevE = this.emberPoints.visible;

    this.leftRibbon.mesh.visible = true;
    this.rightRibbon.mesh.visible = true;
    this.leftRibbon.haloMesh.visible = true;
    this.rightRibbon.haloMesh.visible = true;
    this.emberPoints.visible = true;

    renderer.compile(scene, camera);

    this.leftRibbon.mesh.visible = prevL;
    this.rightRibbon.mesh.visible = prevR;
    this.leftRibbon.haloMesh.visible = prevHL;
    this.rightRibbon.haloMesh.visible = prevHR;
    this.emberPoints.visible = prevE;
  }

  public clear(): void {
    this.resetRibbon(this.leftRibbon);
    this.resetRibbon(this.rightRibbon);
    for (let i = 0; i < MAX_EMBERS; i++) {
      this.embers[i].active = false;
      this.emberColor[i * 4 + 3] = 0;
    }
    this.emberPoints.visible = false;
  }

  private resetRibbon(r: RibbonState): void {
    r.count = 0;
    r.intensity = 0;
    r.flareTimer = 0;
    r.flareStrength = 0;
    r.mesh.visible = false;
    r.haloMesh.visible = false;
  }

  /** Trigger a brief, crisp contact flame flare + small ember flick right on a cinematic punch impact. */
  public triggerContactFlare(
    hand: HandSide | 'both',
    worldPos: THREE.Vector3,
    dirX: number,
    dirZ: number,
    isHeavyOrFinal: boolean,
  ): void {
    const applyFlare = (r: RibbonState) => {
      r.flareDuration = isHeavyOrFinal ? 0.19 : 0.13;
      r.flareTimer = r.flareDuration;
      r.flareStrength = isHeavyOrFinal ? 1.0 : 0.65;
    };
    if (hand === 'left' || hand === 'both') applyFlare(this.leftRibbon);
    if (hand === 'right' || hand === 'both') applyFlare(this.rightRibbon);

    // Spawn a crisp, restrained flick of tiny embers (5 normal, 9 heavy/final)
    const spawnCount = isHeavyOrFinal ? 9 : 5;
    let spawned = 0;
    for (let i = 0; i < MAX_EMBERS && spawned < spawnCount; i++) {
      const e = this.embers[i];
      if (e.active) continue;
      e.active = true;
      e.age = 0;
      e.life = (isHeavyOrFinal ? 0.28 : 0.21) + ((spawned * 37) % 10) * 0.014;
      e.heavy = isHeavyOrFinal;
      e.x = worldPos.x + ((spawned % 3) - 1) * 0.04;
      e.y = worldPos.y + (((spawned * 7) % 3) - 1) * 0.04;
      e.z = worldPos.z + (((spawned * 11) % 3) - 1) * 0.04;
      const spread = (spawned / Math.max(1, spawnCount - 1) - 0.5) * 2.4;
      const perpX = -dirZ;
      const perpZ = dirX;
      const spd = isHeavyOrFinal ? 2.8 + (spawned % 4) * 0.55 : 2.1 + (spawned % 3) * 0.45;
      e.vx = (dirX * 0.55 + perpX * spread * 0.65) * spd;
      e.vy = (0.85 + (spawned % 3) * 0.45) * (isHeavyOrFinal ? 1.35 : 1.0);
      e.vz = (dirZ * 0.55 + perpZ * spread * 0.65) * spd;
      e.size = isHeavyOrFinal ? 0.18 + (spawned % 3) * 0.04 : 0.13 + (spawned % 2) * 0.03;
      spawned++;
    }
    this.emberPoints.visible = true;
  }

  /**
   * Advance fist ribbons and pooled embers during a cinematic frame.
   * Pass targetIntensityL / targetIntensityR in [0..1.35] from the active cinematic strike windows.
   */
  public update(
    dt: number,
    camera: THREE.Camera,
    leftFistWorld: THREE.Vector3,
    rightFistWorld: THREE.Vector3,
    targetIntensityL: number,
    targetIntensityR: number,
    isHeavyL: boolean,
    isHeavyR: boolean,
  ): void {
    const safeDt = Math.min(Math.max(dt, 0.0001), 0.05);
    this.elapsed += safeDt;

    this.updateRibbon(this.leftRibbon, safeDt, camera, leftFistWorld, targetIntensityL, isHeavyL);
    this.updateRibbon(this.rightRibbon, safeDt, camera, rightFistWorld, targetIntensityR, isHeavyR);
    this.updateEmbers(safeDt);
  }

  private updateRibbon(
    r: RibbonState,
    dt: number,
    camera: THREE.Camera,
    fistPos: THREE.Vector3,
    targetIntensity: number,
    isHeavy: boolean,
  ): void {
    if (r.flareTimer > 0) {
      r.flareTimer = Math.max(0, r.flareTimer - dt);
    }
    const flare01 = r.flareDuration > 0 ? r.flareTimer / r.flareDuration : 0;
    const flareBoost = flare01 * flare01 * r.flareStrength;

    const desired = Math.max(targetIntensity, flareBoost * 0.9);
    const rate = desired > r.intensity ? 24.0 : 12.0;
    r.intensity += (desired - r.intensity) * Math.min(1, rate * dt);

    if (r.intensity < 0.025 && flareBoost < 0.02) {
      r.intensity = 0;
      r.count = 0;
      r.mesh.visible = false;
      r.haloMesh.visible = false;
      return;
    }

    // Shift trail history back by 1 slot and insert newest fist position at index 0
    if (r.count === 0) {
      for (let i = 0; i < TRAIL_POINTS; i++) {
        r.pointsX[i] = fistPos.x;
        r.pointsY[i] = fistPos.y;
        r.pointsZ[i] = fistPos.z;
        r.widths[i] = 0.07;
      }
      r.count = TRAIL_POINTS;
    } else {
      for (let i = TRAIL_POINTS - 1; i > 0; i--) {
        r.pointsX[i] = r.pointsX[i - 1];
        // Subtle upward flame-heat rise on older segments
        r.pointsY[i] = r.pointsY[i - 1] + 0.42 * dt;
        r.pointsZ[i] = r.pointsZ[i - 1];
        r.widths[i] = r.widths[i - 1];
      }
      r.pointsX[0] = fistPos.x;
      r.pointsY[0] = fistPos.y;
      r.pointsZ[0] = fistPos.z;
      // One-pass Laplacian smoothing on interior points removes sharp kinks on fast reversals!
      for (let i = 1; i < TRAIL_POINTS - 1; i++) {
        r.pointsX[i] = r.pointsX[i] * 0.64 + (r.pointsX[i - 1] + r.pointsX[i + 1]) * 0.18;
        r.pointsY[i] = r.pointsY[i] * 0.64 + (r.pointsY[i - 1] + r.pointsY[i + 1]) * 0.18;
        r.pointsZ[i] = r.pointsZ[i] * 0.64 + (r.pointsZ[i - 1] + r.pointsZ[i + 1]) * 0.18;
      }
      const baseHalfW = (isHeavy ? 0.125 : 0.088) * (0.85 + flareBoost * 0.45);
      r.widths[0] = baseHalfW;
    }

    // Rebuild camera-billboarded ribbon geometry in-place (zero allocations)
    const camPos = camera.position;
    const pos = r.positions;
    for (let i = 0; i < TRAIL_POINTS; i++) {
      const px = r.pointsX[i];
      const py = r.pointsY[i];
      const pz = r.pointsZ[i];

      if (i === 0) {
        this._tan.set(r.pointsX[0] - r.pointsX[1], r.pointsY[0] - r.pointsY[1], r.pointsZ[0] - r.pointsZ[1]);
      } else if (i === TRAIL_POINTS - 1) {
        this._tan.set(r.pointsX[i - 1] - px, r.pointsY[i - 1] - py, r.pointsZ[i - 1] - pz);
      } else {
        this._tan.set(
          r.pointsX[i - 1] - r.pointsX[i + 1],
          r.pointsY[i - 1] - r.pointsY[i + 1],
          r.pointsZ[i - 1] - r.pointsZ[i + 1],
        );
      }
      if (this._tan.lengthSq() < 1e-6) {
        this._tan.set(0, 1, 0);
      } else {
        this._tan.normalize();
      }

      this._toCam.set(camPos.x - px, camPos.y - py, camPos.z - pz).normalize();
      this._side.crossVectors(this._tan, this._toCam);
      if (this._side.lengthSq() < 1e-5) {
        this._side.set(0, 1, 0);
      } else {
        this._side.normalize();
      }

      const t = i / (TRAIL_POINTS - 1);
      // Taper cleanly from fist toward tail tip
      const profile = Math.sin(Math.min(1, t * 2.6) * Math.PI * 0.5) * Math.pow(1.0 - t, 1.35) + (1.0 - t) * 0.25;
      const halfW = r.widths[i] * profile;

      const v0 = i * 6;
      pos[v0 + 0] = px - this._side.x * halfW;
      pos[v0 + 1] = py - this._side.y * halfW;
      pos[v0 + 2] = pz - this._side.z * halfW;

      pos[v0 + 3] = px + this._side.x * halfW;
      pos[v0 + 4] = py + this._side.y * halfW;
      pos[v0 + 5] = pz + this._side.z * halfW;
    }

    (r.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    r.mat.uniforms.uTime.value = this.elapsed;
    r.mat.uniforms.uIntensity.value = Math.min(1.3, r.intensity + flareBoost * 0.45);
    r.mesh.visible = true;

    // Subtle fist core halo (compact during swing, crisp brief pop on contact)
    const haloScale = (isHeavy ? 0.22 : 0.16) + flareBoost * (isHeavy ? 0.22 : 0.14);
    r.haloMesh.position.copy(fistPos);
    r.haloMesh.quaternion.copy(camera.quaternion);
    r.haloMesh.scale.set(haloScale, haloScale, 1);
    r.haloMat.uniforms.uIntensity.value = Math.min(1.15, r.intensity * 0.58 + flareBoost * 0.85);
    r.haloMat.uniforms.uHeavy.value = isHeavy ? 1.0 : 0.0;
    r.haloMesh.visible = true;
  }

  private updateEmbers(dt: number): void {
    let anyActive = false;
    for (let i = 0; i < MAX_EMBERS; i++) {
      const e = this.embers[i];
      if (!e.active) {
        this.emberColor[i * 4 + 3] = 0;
        continue;
      }
      e.age += dt;
      if (e.age >= e.life) {
        e.active = false;
        this.emberColor[i * 4 + 3] = 0;
        continue;
      }
      anyActive = true;
      const damp = Math.exp(-5.5 * dt);
      e.vx *= damp;
      e.vz *= damp;
      e.vy = e.vy * damp + 1.6 * dt; // gentle buoyant ember rise
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.z += e.vz * dt;

      const t = e.age / e.life;
      const alpha = (1.0 - t) * (1.0 - t);

      this.emberPos[i * 3 + 0] = e.x;
      this.emberPos[i * 3 + 1] = e.y;
      this.emberPos[i * 3 + 2] = e.z;
      this.emberSize[i] = e.size * (1.0 - t * 0.55);

      // Hot white-gold -> orange -> magenta-red ember fade
      this.emberColor[i * 4 + 0] = 1.0;
      this.emberColor[i * 4 + 1] = e.heavy ? Math.max(0.22, 0.92 - t * 0.78) : Math.max(0.32, 0.95 - t * 0.65);
      this.emberColor[i * 4 + 2] = Math.max(0.08, 0.65 - t * 0.72);
      this.emberColor[i * 4 + 3] = alpha * 0.92;
    }

    if (anyActive || this.emberPoints.visible) {
      (this.emberGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.emberGeo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
      (this.emberGeo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
      this.emberPoints.visible = anyActive;
    }
  }
}
