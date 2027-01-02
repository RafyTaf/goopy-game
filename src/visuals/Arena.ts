import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CONFIG } from '../config';
import { SpaceEnvironment } from './SpaceEnvironment';
import { getOutdoorDeckPbrMaps } from './ProceduralTextures';

export interface ArenaController {
  update: (dt: number, time: number, playerPos?: { x: number; z: number }, camPos?: THREE.Vector3) => void;
  setPlayerEdgeDanger: (danger01: number, playerX: number, playerZ: number) => void;
  setShadowMapSize: (size: number) => void;
}

function getBaseUrl(): string {
  return (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || './';
}

function createSpaceDeckTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  // High-contrast cool pearl-lavender-slate sci-fi deck:
  // Harmonizes with the purple space theme while making BOTH red/black Goopy AND purple enemies pop!
  const bgGrad = ctx.createRadialGradient(cx, cy, size * 0.04, cx, cy, size * 0.5);
  bgGrad.addColorStop(0, '#4f5778');
  bgGrad.addColorStop(0.58, '#3b4162');
  bgGrad.addColorStop(0.86, '#292c49');
  bgGrad.addColorStop(1, '#1b1c36');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, size, size);

  // Subtle sci-fi radial deck plates
  ctx.save();
  ctx.translate(cx, cy);
  const wedges = 16;
  for (let i = 0; i < wedges; i++) {
    if (i % 2 === 0) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, size * 0.48, (i * Math.PI * 2) / wedges, ((i + 1) * Math.PI * 2) / wedges);
      ctx.closePath();
      ctx.fillStyle = 'rgba(226, 232, 240, 0.055)';
      ctx.fill();
    }
  }
  ctx.strokeStyle = 'rgba(9, 7, 22, 0.42)';
  ctx.lineWidth = 3;
  for (let i = 0; i < wedges; i++) {
    const a = (i * Math.PI * 2) / wedges;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * size * 0.14, Math.sin(a) * size * 0.14);
    ctx.lineTo(Math.cos(a) * size * 0.47, Math.sin(a) * size * 0.47);
    ctx.stroke();
  }
  ctx.restore();

  // Crisp subtle tech grid lines for spacing readability
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.075)';
  ctx.lineWidth = 2;
  const step = 64;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Outer DROP-OFF WARNING BAND (bright electric cyan dashed band so edge is unmistakable!)
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.468, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
  ctx.lineWidth = 32;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.476, 0, Math.PI * 2);
  ctx.setLineDash([20, 14]);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.restore();

  // Crisp black cartoon ink edge lines around outer warning band
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.492, 0, Math.PI * 2);
  ctx.strokeStyle = '#090716';
  ctx.lineWidth = 7;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.442, 0, Math.PI * 2);
  ctx.strokeStyle = '#090716';
  ctx.lineWidth = 5;
  ctx.stroke();

  // Mid sparring ring (dashed ice-lavender)
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.285, 0, Math.PI * 2);
  ctx.setLineDash([24, 16]);
  ctx.strokeStyle = 'rgba(196, 181, 253, 0.42)';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.restore();

  // Center Goopy-red cosmic emblem ring with bold black cartoon ink strokes!
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.145, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(230, 57, 70, 0.16)';
  ctx.fill();
  ctx.strokeStyle = '#e63946';
  ctx.lineWidth = 14;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.153, 0, Math.PI * 2);
  ctx.strokeStyle = '#090716';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.137, 0, Math.PI * 2);
  ctx.strokeStyle = '#090716';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Center glowing cyan core medallion
  ctx.beginPath();
  ctx.arc(cx, cy, 20, 0, Math.PI * 2);
  ctx.fillStyle = '#38bdf8';
  ctx.fill();
  ctx.strokeStyle = '#090716';
  ctx.lineWidth = 6;
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function buildArena(scene: THREE.Scene): ArenaController {
  // 1. Purple-leaning space skybox, twinkling stars, Blender planets, asteroids & Goopy UFO
  const spaceEnv = new SpaceEnvironment(scene);

  // 2. High-contrast 3-Point Space Lighting so BOTH red Goopy AND purple enemies pop!
  const hemi = new THREE.HemisphereLight(0xd8b4fe, 0x22103d, 0.86);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff2d6, 1.95);
  keyLight.position.set(12, 22, 13);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 62;
  const d = 19.5;
  keyLight.shadow.camera.left = -d;
  keyLight.shadow.camera.right = d;
  keyLight.shadow.camera.top = d;
  keyLight.shadow.camera.bottom = -d;
  keyLight.shadow.bias = -0.00035;
  keyLight.shadow.normalBias = 0.02;
  keyLight.shadow.radius = 2.6;
  scene.add(keyLight);
  scene.add(keyLight.target);

  // Clean neutral warm-white back separation light so characters stay crisp against purple space with NO cyan halo!
  const rimNeutral = new THREE.DirectionalLight(0xf8f6ff, 0.96);
  rimNeutral.position.set(-13, 11, -15);
  scene.add(rimNeutral);

  // Subtle warm opposite flank fill for crisp silhouette separation
  const rimWarm = new THREE.DirectionalLight(0xfff1dc, 0.58);
  rimWarm.position.set(14, 9, -11);
  scene.add(rimWarm);

  let shadowFollowX = 0;
  let shadowFollowZ = 0;
  let shadowFollowInit = false;

  const R = CONFIG.arena.radius;
  const loader = new GLTFLoader();
  const base = getBaseUrl();
  const floorTex = createSpaceDeckTexture();

  // Dynamic material references wired once space_platform.glb finishes loading
  let edgeGlowMat: THREE.MeshStandardMaterial | null = null;
  let underGlowMats: THREE.MeshStandardMaterial[] = [];

  // Fallback top disc visible only for the few ms before space_platform.glb loads
  const fallbackDisc = new THREE.Mesh(
    new THREE.CircleGeometry(R, 48),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.6, metalness: 0.12 }),
  );
  fallbackDisc.rotation.x = -Math.PI / 2;
  fallbackDisc.receiveShadow = true;
  scene.add(fallbackDisc);

  // 3. Load Blender-modeled Floating Space Platform (beveled saucer, armor plates, ribs, reactor, outlines!)
  loader.load(base + 'models/space_platform.glb', (gltf) => {
    const plat = gltf.scene;
    const scaleRatio = R / 15.0;
    plat.scale.setScalar(scaleRatio);

    plat.traverse((child) => {
      if (!(child as THREE.Mesh).isMesh) return;
      const mesh = child as THREE.Mesh;
      if (mesh.name.includes('DeckTop')) {
        const deckMaps = getOutdoorDeckPbrMaps();
        mesh.material = new THREE.MeshStandardMaterial({
          map: floorTex,
          normalMap: deckMaps.normalMap,
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughnessMap: deckMaps.roughnessMap,
          roughness: 0.50,
          metalness: 0.34,
          envMapIntensity: 1.15,
        });
        mesh.receiveShadow = true;
      } else if (mesh.name.includes('EdgeGlowTrim')) {
        const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
        mesh.material = mat;
        edgeGlowMat = mat;
      } else if (mesh.name.includes('UnderRing')) {
        const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
        mesh.material = mat;
        underGlowMats.push(mat);
      } else {
        mesh.receiveShadow = true;
      }
    });

    fallbackDisc.visible = false;
    scene.add(plat);
  });

  // Subtle player-side edge danger warning arc (lights up amber/red when Goopy is near the lip!)
  const warningArcMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  const warningArc = new THREE.Mesh(
    new THREE.RingGeometry(R - 1.4, R - 0.08, 32, 1, -0.34, 0.68),
    warningArcMat,
  );
  warningArc.rotation.x = -Math.PI / 2;
  warningArc.position.y = 0.05;
  scene.add(warningArc);

  // 4. Load Blender-modeled Space Crystal / Alien Pylon Obstacles (beveled + bold black outlines!)
  const crystalMats: THREE.MeshStandardMaterial[] = [];
  loader.load(base + 'models/space_crystal.glb', (gltf) => {
    const template = gltf.scene;
    CONFIG.arena.obstacles.forEach((obs, idx) => {
      const crystal = template.clone(true);
      crystal.position.set(obs.x, 0, obs.z);
      crystal.rotation.y = idx * 1.15;
      const sxz = obs.radius / 1.02;
      const sy = obs.height / 2.3;
      crystal.scale.set(sxz, sy, sxz);

      const isViolet = idx % 2 === 1;
      crystal.traverse((child) => {
        if (!(child as THREE.Mesh).isMesh) return;
        const m = child as THREE.Mesh;
        m.castShadow = true;
        m.receiveShadow = true;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        const clonedMats = mats.map((mat) => {
          if (!mat || mat.name.includes('Outline')) return mat;
          const cm = mat.clone() as THREE.MeshStandardMaterial;
          if (mat.name.includes('Crystal') || mat.name.includes('Collar')) {
            if (isViolet) {
              cm.color.setHex(0xe879f9);
              cm.emissive.setHex(0xc026d3);
              cm.emissiveIntensity = 0.95;
            } else {
              cm.color.setHex(0x38bdf8);
              cm.emissive.setHex(0x0284c7);
              cm.emissiveIntensity = 0.95;
            }
            crystalMats.push(cm);
          }
          return cm;
        });
        m.material = Array.isArray(m.material) ? clonedMats : clonedMats[0];
      });

      scene.add(crystal);
    });
  });

  // 5. Orbiting Blender-modeled Asteroid Chips hovering below the platform perimeter
  const rimRocks: { mesh: THREE.Object3D; angle: number; radius: number; y: number; speed: number }[] = [];
  loader.load(base + 'models/space_asteroid.glb', (gltf) => {
    const template = gltf.scene;
    for (let i = 0; i < 8; i++) {
      const rock = template.clone(true);
      const s = 0.42 + (i % 3) * 0.16;
      rock.scale.setScalar(s);
      const angle = (i / 8) * Math.PI * 2;
      const radius = R + 1.8 + (i % 3) * 0.85;
      const y = -1.8 - (i % 4) * 0.65;
      rock.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      scene.add(rock);
      rimRocks.push({ mesh: rock, angle, radius, y, speed: 0.07 + (i % 3) * 0.03 });
    }
  });

  let edgeDanger = 0;
  let edgePlayerAngle = 0;

  return {
    setShadowMapSize(size: number): void {
      if (keyLight.shadow.mapSize.x !== size) {
        keyLight.shadow.mapSize.set(size, size);
        if (keyLight.shadow.map) {
          keyLight.shadow.map.dispose();
          keyLight.shadow.map = null;
        }
      }
    },

    setPlayerEdgeDanger(danger01: number, playerX: number, playerZ: number): void {
      edgeDanger = Math.max(0, Math.min(1, danger01));
      if (edgeDanger > 0.01) {
        edgePlayerAngle = Math.atan2(playerZ, playerX);
      }
    },

    update(dt: number, time: number, playerPos?: { x: number; z: number }, camPos?: THREE.Vector3): void {
      spaceEnv.update(dt, time, camPos);

      // Follow player with directional shadow frustum so EVERY indoor room & Waves room gets real-time shadows!
      if (playerPos) {
        const jump = Math.hypot(playerPos.x - shadowFollowX, playerPos.z - shadowFollowZ);
        if (!shadowFollowInit || jump > 12) {
          shadowFollowX = playerPos.x;
          shadowFollowZ = playerPos.z;
          shadowFollowInit = true;
        } else {
          const b = 1 - Math.exp(-8 * dt);
          shadowFollowX += (playerPos.x - shadowFollowX) * b;
          shadowFollowZ += (playerPos.z - shadowFollowZ) * b;
        }
        // Snap lightly to texel grid to prevent shadow swimming
        const snap = 0.25;
        const sx = Math.round(shadowFollowX / snap) * snap;
        const sz = Math.round(shadowFollowZ / snap) * snap;
        keyLight.target.position.set(sx, 0, sz);
        keyLight.position.set(sx + 12, 22, sz + 13);
        keyLight.target.updateMatrixWorld();
      }

      // Pulse the under-thruster energy rings
      const underPulse = 1.3 + Math.sin(time * 3.8) * 0.45;
      for (const m of underGlowMats) {
        m.emissiveIntensity = underPulse;
      }

      // Pulse the Blender EdgeGlowTrim (cyan normally -> amber/red warning when Goopy nears the drop-off!)
      const pulse = 0.5 + 0.5 * Math.sin(time * (edgeDanger > 0.2 ? 12 : 2.6));
      if (edgeDanger > 0.05) {
        if (edgeGlowMat) {
          edgeGlowMat.color.setRGB(
            0.22 + edgeDanger * 0.76,
            0.78 - edgeDanger * 0.40 + pulse * 0.1 * edgeDanger,
            0.98 - edgeDanger * 0.78,
          );
          edgeGlowMat.emissive.copy(edgeGlowMat.color);
          edgeGlowMat.emissiveIntensity = 1.6 + pulse * 1.1;
        }
        warningArc.rotation.z = -edgePlayerAngle;
        warningArcMat.opacity = edgeDanger * (0.35 + pulse * 0.45);
        warningArcMat.color.setHex(edgeDanger > 0.65 ? 0xef4444 : 0xf59e0b);
      } else {
        if (edgeGlowMat) {
          edgeGlowMat.color.setHex(0x38bdf8);
          edgeGlowMat.emissive.setHex(0x38bdf8);
          edgeGlowMat.emissiveIntensity = 1.65 + pulse * 0.65;
        }
        warningArcMat.opacity = 0;
      }

      // Gently breathe space crystal emissive (HDR > 1.0 for crisp selective bloom)
      const cGlow = 1.48 + Math.sin(time * 2.4) * 0.35;
      for (const cm of crystalMats) {
        cm.emissiveIntensity = cGlow;
      }

      // Orbit sculpted asteroid chips below the floating platform
      for (const rock of rimRocks) {
        rock.angle += rock.speed * dt;
        rock.mesh.position.set(
          Math.cos(rock.angle) * rock.radius,
          rock.y + Math.sin(time * 1.4 + rock.angle) * 0.25,
          Math.sin(rock.angle) * rock.radius,
        );
        rock.mesh.rotation.x += dt * 0.4;
        rock.mesh.rotation.y += dt * 0.55;
      }
    },
  };
}
