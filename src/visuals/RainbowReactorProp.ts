import * as THREE from 'three';
import { getSlimePuddleTextures } from './ProceduralTextures';

const RAINBOW_PLASMA_VERT = /* glsl */ `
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

const RAINBOW_PLASMA_FRAG = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
varying vec3 vNormalDir;
varying vec3 vViewDir;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p *= 2.05;
    a *= 0.5;
  }
  return v;
}

void main() {
  // Animated plasma filaments scrolling upward & swirling around the cylinder
  vec2 uv1 = vec2(vUv.x * 5.0 + uTime * 0.22, vUv.y * 3.5 - uTime * 0.55);
  vec2 uv2 = vec2(vUv.x * 9.0 - uTime * 0.35, vUv.y * 6.0 - uTime * 0.9);
  float n1 = fbm(uv1);
  float n2 = fbm(uv2 + vec2(n1 * 1.4, -n1 * 0.8));
  float vein = pow(clamp(1.0 - abs(n2 * 2.0 - 1.0), 0.0, 1.0), 2.4);

  // Rich saturated Rainbow Reactor gradient (never blown out to white under ACES!):
  // bottom: electric cyan -> middle: golden yellow -> top: vivid hot magenta!
  float h = clamp(vUv.y + (n1 - 0.5) * 0.14, 0.0, 1.0);
  vec3 cCyan = vec3(0.0, 0.84, 1.0);
  vec3 cYellow = vec3(1.0, 0.78, 0.04);
  vec3 cMagenta = vec3(1.0, 0.06, 0.76);

  vec3 baseCol = h < 0.5
    ? mix(cCyan, cYellow, smoothstep(0.10, 0.50, h))
    : mix(cYellow, cMagenta, smoothstep(0.50, 0.90, h));

  // Glowing plasma energy veins (tinted by baseCol so saturation stays lush!)
  float ndotv = abs(dot(normalize(vNormalDir), normalize(vViewDir)));
  float edgeGlow = pow(1.0 - clamp(ndotv, 0.0, 1.0), 2.2);

  vec3 col = baseCol * (0.98 + n1 * 0.28 + vein * 0.42) + vec3(1.0, 0.96, 0.88) * (vein * 0.18 + edgeGlow * 0.22);
  // Calibrated HDR ~1.1-1.35: vibrant rainbow bands + velvety bloom halo!
  gl_FragColor = vec4(col * 1.08, 0.97);
}
`;

export interface RainbowReactorHandle {
  group: THREE.Group;
  update: (time: number) => void;
}

/**
 * Builds the iconic Rainbow Reactor Core centerpiece:
 * chunky deep-purple tiered base with glowing cyan/amber vents, black cartoon outlines,
 * animated swirling magenta->yellow->cyan plasma cylinder, top collar, and warm golden floor glow.
 */
export function buildRainbowReactorCore(scale = 1.0, includeLight = true): RainbowReactorHandle {
  const group = new THREE.Group();
  group.scale.setScalar(scale);

  const baseDarkMat = new THREE.MeshStandardMaterial({
    color: 0x22143d,
    roughness: 0.44,
    metalness: 0.52,
  });
  const baseMidMat = new THREE.MeshStandardMaterial({
    color: 0x3b2566,
    roughness: 0.40,
    metalness: 0.46,
  });
  const outlineMat = new THREE.MeshBasicMaterial({
    color: 0x090514,
    side: THREE.BackSide,
  });
  const cyanVentMat = new THREE.MeshStandardMaterial({
    color: 0x38f2ff,
    emissive: 0x22d3ee,
    emissiveIntensity: 1.9,
    toneMapped: false,
  });
  const amberVentMat = new THREE.MeshStandardMaterial({
    color: 0xffcc33,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.8,
    toneMapped: false,
  });
  const magentaRingMat = new THREE.MeshStandardMaterial({
    color: 0xff5cf4,
    emissive: 0xf028e8,
    emissiveIntensity: 1.85,
    toneMapped: false,
  });

  const addWithOutline = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.y = y;
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);

    const out = new THREE.Mesh(geo, outlineMat);
    out.position.y = y;
    out.scale.set(1.04, 1.03, 1.04);
    group.add(out);
    return m;
  };

  // Tier 1 & Tier 2 chunky mechanical base
  addWithOutline(new THREE.CylinderGeometry(1.75, 2.05, 0.52, 16), baseDarkMat, 0.26);
  addWithOutline(new THREE.CylinderGeometry(1.38, 1.62, 0.42, 16), baseMidMat, 0.72);

  // Glowing cyan & warm amber vents around the base
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const isCyan = i % 2 === 0;
    const vent = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.16, 0.16),
      isCyan ? cyanVentMat : amberVentMat,
    );
    vent.position.set(Math.cos(a) * 1.82, 0.28, Math.sin(a) * 1.82);
    vent.rotation.y = -a + Math.PI / 2;
    group.add(vent);

    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.82, 0.32), baseDarkMat);
    rib.position.set(Math.cos(a) * 1.56, 0.54, Math.sin(a) * 1.56);
    rib.rotation.y = -a + Math.PI / 2;
    rib.castShadow = true;
    group.add(rib);
  }

  // Animated Rainbow Plasma Core Cylinder (magenta -> yellow -> cyan)
  const plasmaUniforms = { uTime: { value: 0 } };
  const plasmaMat = new THREE.ShaderMaterial({
    uniforms: plasmaUniforms,
    vertexShader: RAINBOW_PLASMA_VERT,
    fragmentShader: RAINBOW_PLASMA_FRAG,
    transparent: true,
    toneMapped: false,
  });
  const coreMesh = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.06, 3.45, 24, 1, false), plasmaMat);
  coreMesh.position.y = 2.62;
  group.add(coreMesh);

  // Top heavy containment collar + glowing magenta trim ring
  addWithOutline(new THREE.CylinderGeometry(1.52, 1.38, 0.48, 16), baseDarkMat, 4.55);
  const topRing = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.06, 10, 24), magentaRingMat);
  topRing.rotation.x = Math.PI / 2;
  topRing.position.y = 4.62;
  group.add(topRing);

  // Subtle warm golden floor light pool decal right around the base (just like the reference!)
  const poolGeo = new THREE.CircleGeometry(3.3, 28);
  const poolMat = new THREE.MeshBasicMaterial({
    color: 0xffcf40,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pool = new THREE.Mesh(poolGeo, poolMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.025;
  group.add(pool);

  let heroLight: THREE.PointLight | null = null;
  if (includeLight) {
    heroLight = new THREE.PointLight(0xffd25a, 3.1, 24, 1.3);
    heroLight.position.set(0, 2.4, 0.8);
    group.add(heroLight);
  }

  return {
    group,
    update(time: number) {
      plasmaUniforms.uTime.value = time;
      poolMat.opacity = 0.15 + Math.sin(time * 2.6) * 0.04;
      if (heroLight) {
        heroLight.intensity = 2.95 + Math.sin(time * 3.1) * 0.35;
      }
    },
  };
}

/**
 * Builds a glossy, non-colliding goopy lime-green slime puddle decal for floors.
 */
export function buildSlimePuddle(radius = 1.15, rotY = 0): THREE.Mesh {
  const { map, normalMap } = getSlimePuddleTextures();
  const mat = new THREE.MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.12,
    metalness: 0.08,
    emissive: new THREE.Color(0x52c408),
    emissiveIntensity: 0.34,
    transparent: true,
    alphaTest: 0.12,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.rotation.z = rotY;
  mesh.position.y = 0.018;
  mesh.receiveShadow = true;
  return mesh;
}
