import * as THREE from 'three';

interface BurstParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  gravity: number;
  drag: number;
  stretch: number;
  color: THREE.Color;
}

const MOTE_VERT = /* glsl */ `
uniform float uTime;
uniform vec3 uAnchor;
uniform float uPixelRatio;
attribute float aScale;
attribute float aPhase;
attribute vec3 aColor;
varying vec3 vColor;
varying float vAlpha;

void main() {
  // Wrap motes seamlessly in a 28x7x24m box around the player anchor
  vec3 box = vec3(28.0, 6.5, 24.0);
  vec3 drift = vec3(
    sin(uTime * 0.45 + aPhase) * 0.9,
    mod(uTime * (0.28 + fract(aPhase) * 0.22) + aPhase * 3.0, box.y),
    cos(uTime * 0.38 + aPhase * 1.3) * 0.9
  );
  vec3 rel = mod(position + drift - uAnchor + box * 0.5, box) - box * 0.5;
  vec3 worldPos = vec3(uAnchor.x + rel.x, max(0.35, rel.y + box.y * 0.5), uAnchor.z + rel.z);

  vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
  gl_Position = projectionMatrix * mvPos;
  float pulse = 0.55 + 0.45 * sin(uTime * 2.1 + aPhase * 5.0);
  gl_PointSize = clamp((aScale * 34.0 * uPixelRatio) / max(-mvPos.z, 1.0), 1.5, 11.0);
  vColor = aColor;
  vAlpha = pulse * smoothstep(0.35, 1.1, worldPos.y) * (1.0 - smoothstep(5.4, 6.6, worldPos.y));
}
`;

const MOTE_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;

void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d);
  if (r > 0.5) discard;
  float soft = pow(1.0 - r * 2.0, 1.8);
  gl_FragColor = vec4(vColor * 1.25, soft * vAlpha * 0.62);
}
`;

export class GpuParticleSystem {
  private readonly maxBurst = 320;
  private particles: BurstParticle[] = [];
  private cursor = 0;
  private instanced: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private upVec = new THREE.Vector3(0, 1, 0);
  private velDir = new THREE.Vector3();
  private tmpQuat = new THREE.Quaternion();

  // Ambient GPU-animated drifting motes / space dust
  private motePoints: THREE.Points;
  private moteUniforms: {
    uTime: { value: number };
    uAnchor: { value: THREE.Vector3 };
    uPixelRatio: { value: number };
  };

  constructor(scene: THREE.Scene) {
    // 1. Instanced burst particles (sparks, dust puffs, embers, goo droplets)
    const geo = new THREE.OctahedronGeometry(0.11, 0);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.instanced = new THREE.InstancedMesh(geo, mat, this.maxBurst);
    this.instanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.instanced.frustumCulled = false;

    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    const initColor = new THREE.Color(0xffffff);
    for (let i = 0; i < this.maxBurst; i++) {
      this.particles.push({
        active: false,
        x: 0, y: -50, z: 0,
        vx: 0, vy: 0, vz: 0,
        age: 0, life: 0.3,
        size: 1, gravity: 10, drag: 3, stretch: 1,
        color: new THREE.Color(0xffffff),
      });
      this.instanced.setMatrixAt(i, zeroMat);
      this.instanced.setColorAt(i, initColor);
    }
    this.instanced.instanceMatrix.needsUpdate = true;
    if (this.instanced.instanceColor) this.instanced.instanceColor.needsUpdate = true;
    scene.add(this.instanced);

    // 2. Ambient GPU-driven drifting dust motes & floating space dust (0 CPU per frame!)
    const moteCount = 170;
    const positions = new Float32Array(moteCount * 3);
    const scales = new Float32Array(moteCount);
    const phases = new Float32Array(moteCount);
    const colors = new Float32Array(moteCount * 3);
    const palette = [
      new THREE.Color(0x38f2ff), // electric cyan
      new THREE.Color(0xff5cf4), // vivid magenta
      new THREE.Color(0xffd166), // warm reactor gold
      new THREE.Color(0xa3e635), // goopy lime glint
      new THREE.Color(0xe9d5ff), // cosmic lavender
    ];
    for (let i = 0; i < moteCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 28;
      positions[i * 3 + 1] = Math.random() * 6.5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 24;
      scales[i] = 0.7 + Math.random() * 1.45;
      phases[i] = Math.random() * Math.PI * 2;
      const col = palette[i % palette.length];
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    moteGeo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
    moteGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    moteGeo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

    this.moteUniforms = {
      uTime: { value: 0 },
      uAnchor: { value: new THREE.Vector3(0, 0, 140) },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    };
    const moteMat = new THREE.ShaderMaterial({
      uniforms: this.moteUniforms,
      vertexShader: MOTE_VERT,
      fragmentShader: MOTE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.motePoints = new THREE.Points(moteGeo, moteMat);
    this.motePoints.frustumCulled = false;
    scene.add(this.motePoints);
  }

  public emitBurst(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count: number,
    opts: {
      speedMin?: number;
      speedMax?: number;
      life?: number;
      size?: number;
      gravity?: number;
      drag?: number;
      stretch?: number;
      upBias?: number;
      hdrBoost?: number;
    } = {},
  ): void {
    const speedMin = opts.speedMin ?? 3.5;
    const speedMax = opts.speedMax ?? 9.5;
    const life = opts.life ?? 0.34;
    const size = opts.size ?? 1.0;
    const gravity = opts.gravity ?? 12.0;
    const drag = opts.drag ?? 3.2;
    const stretch = opts.stretch ?? 2.4;
    const upBias = opts.upBias ?? 2.2;
    const hdrBoost = opts.hdrBoost ?? 1.45;

    for (let i = 0; i < count; i++) {
      const p = this.particles[this.cursor];
      this.cursor = (this.cursor + 1) % this.maxBurst;

      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.35) * Math.PI * 0.7;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 0.14;
      p.y = y + (Math.random() - 0.5) * 0.14;
      p.z = z + (Math.random() - 0.5) * 0.14;
      p.vx = Math.cos(theta) * Math.cos(phi) * spd;
      p.vy = Math.sin(phi) * spd + upBias;
      p.vz = Math.sin(theta) * Math.cos(phi) * spd;
      p.age = 0;
      p.life = life * (0.7 + Math.random() * 0.55);
      p.size = size * (0.65 + Math.random() * 0.65);
      p.gravity = gravity;
      p.drag = drag;
      p.stretch = stretch;
      p.color.setHex(colorHex).multiplyScalar(hdrBoost);
    }
  }

  public setMotesVisible(visible: boolean): void {
    this.motePoints.visible = visible;
  }

  public update(dt: number, time: number, anchorX: number, anchorZ: number): void {
    this.moteUniforms.uTime.value = time;
    this.moteUniforms.uAnchor.value.set(anchorX, 0, anchorZ);

    let anyChanged = false;
    const damp = Math.exp(-3.0 * dt);
    for (let i = 0; i < this.maxBurst; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyChanged = true;

      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.dummy.position.set(0, -50, 0);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.instanced.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      const dragFactor = p.drag === 3.0 ? damp : Math.exp(-p.drag * dt);
      p.vx *= dragFactor;
      p.vz *= dragFactor;
      p.vy -= p.gravity * dt;

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.05) {
        p.y = 0.05;
        p.vy = Math.abs(p.vy) * 0.35;
        p.vx *= 0.72;
        p.vz *= 0.72;
      }

      const t = p.age / p.life;
      const scale = p.size * (1 - t * t);
      const speed = Math.hypot(p.vx, p.vy, p.vz);
      this.dummy.position.set(p.x, p.y, p.z);
      if (speed > 0.25 && p.stretch > 1.05) {
        this.velDir.set(p.vx / speed, p.vy / speed, p.vz / speed);
        this.tmpQuat.setFromUnitVectors(this.upVec, this.velDir);
        this.dummy.quaternion.copy(this.tmpQuat);
        this.dummy.scale.set(scale * 0.55, scale * Math.min(p.stretch, 1 + speed * 0.25), scale * 0.55);
      } else {
        this.dummy.quaternion.identity();
        this.dummy.scale.setScalar(scale);
      }
      this.dummy.updateMatrix();
      this.instanced.setMatrixAt(i, this.dummy.matrix);
      this.instanced.setColorAt(i, p.color);
    }

    if (anyChanged) {
      this.instanced.instanceMatrix.needsUpdate = true;
      if (this.instanced.instanceColor) this.instanced.instanceColor.needsUpdate = true;
    }
  }
}
