import * as THREE from 'three';

const BEAM_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormalDir;
varying vec3 vViewDir;

void main() {
  vUv = uv;
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vNormalDir = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
}
`;

const BEAM_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uTime;
varying vec2 vUv;
varying vec3 vNormalDir;
varying vec3 vViewDir;

void main() {
  // Soft vertical fade (strongest near fixture top, fading smoothly to floor)
  float vFade = smoothstep(0.0, 0.42, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
  // Soft Fresnel edge fade so cylinder silhouettes are NEVER hard-edged
  float ndotv = abs(dot(normalize(vNormalDir), normalize(vViewDir)));
  float edgeFade = pow(clamp(ndotv, 0.0, 1.0), 1.65);
  float shimmer = 0.88 + 0.12 * sin(uTime * 1.7 + vUv.x * 6.2831);
  float alpha = vFade * edgeFade * uOpacity * shimmer;
  gl_FragColor = vec4(uColor, alpha);
}
`;

export interface VolumetricBeamHandle {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
}

export function createVolumetricBeam(opts: {
  topRadius?: number;
  bottomRadius?: number;
  height?: number;
  color: number;
  opacity?: number;
}): VolumetricBeamHandle {
  const geo = new THREE.CylinderGeometry(
    opts.topRadius ?? 0.75,
    opts.bottomRadius ?? 2.6,
    opts.height ?? 6.2,
    18,
    1,
    true,
  );
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(opts.color) },
      uOpacity: { value: opts.opacity ?? 0.16 },
      uTime: { value: 0 },
    },
    vertexShader: BEAM_VERT,
    fragmentShader: BEAM_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = (opts.height ?? 6.2) * 0.5;
  mesh.renderOrder = 2;
  return { mesh, material };
}

export class AtmosphereManager {
  private fog: THREE.FogExp2;
  private targetColor = new THREE.Color(0x160a2e);
  private targetDensity = 0.0082;
  private beams: VolumetricBeamHandle[] = [];

  constructor(scene: THREE.Scene) {
    this.fog = new THREE.FogExp2(0x160a2e, 0.0082);
    scene.fog = this.fog;
  }

  public registerBeam(beam: VolumetricBeamHandle): void {
    this.beams.push(beam);
  }

  public setZoneAtmosphere(isOutdoor: boolean, accentHex?: number): void {
    if (isOutdoor) {
      // Very light cosmic purple haze on Outdoor Deck so planets, nebula & stars stay crisp!
      this.targetColor.setHex(0x14082c);
      this.targetDensity = 0.0020;
    } else {
      const base = new THREE.Color(0x150a2c);
      if (accentHex !== undefined) {
        base.lerp(new THREE.Color(accentHex), 0.16);
      }
      this.targetColor.copy(base);
      this.targetDensity = 0.0078;
    }
  }

  public update(dt: number, time: number): void {
    const blend = 1 - Math.exp(-3.0 * dt);
    this.fog.color.lerp(this.targetColor, blend);
    this.fog.density += (this.targetDensity - this.fog.density) * blend;
    for (const b of this.beams) {
      b.material.uniforms.uTime.value = time;
    }
  }
}
