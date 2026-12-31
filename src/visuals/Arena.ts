import * as THREE from 'three';
import { CONFIG } from '../config';

function createArenaFloorTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#252a36';
  ctx.fillRect(0, 0, size, size);

  // Subtle tile grid so movement & spacing read crisply
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.055)';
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

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildArena(scene: THREE.Scene): void {
  scene.background = new THREE.Color(0x131722);
  scene.fog = new THREE.FogExp2(0x131722, 0.015);

  // Balanced lighting
  const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.95);
  scene.add(hemi);

  const dir = new THREE.DirectionalLight(0xfff7ed, 1.35);
  dir.position.set(11, 20, 10);
  dir.castShadow = true;
  dir.shadow.mapSize.set(1024, 1024);
  dir.shadow.camera.near = 2;
  dir.shadow.camera.far = 48;
  const d = 17;
  dir.shadow.camera.left = -d;
  dir.shadow.camera.right = d;
  dir.shadow.camera.top = d;
  dir.shadow.camera.bottom = -d;
  dir.shadow.bias = -0.0005;
  scene.add(dir);

  // Subtle cool rim light from back
  const rim = new THREE.DirectionalLight(0x60a5fa, 0.45);
  rim.position.set(-10, 8, -12);
  scene.add(rim);

  // Circular flat arena floor
  const floorTex = createArenaFloorTexture();
  const floorGeo = new THREE.CylinderGeometry(CONFIG.arena.radius, CONFIG.arena.radius + 0.6, 0.6, 48);
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    roughness: 0.85,
    metalness: 0.05,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.y = -0.3;
  floor.receiveShadow = true;
  scene.add(floor);

  // Outer arena rim ring
  const rimGeo = new THREE.TorusGeometry(CONFIG.arena.radius + 0.05, 0.16, 10, 64);
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.5,
    metalness: 0.3,
  });
  const arenaRim = new THREE.Mesh(rimGeo, rimMat);
  arenaRim.rotation.x = Math.PI / 2;
  arenaRim.position.y = 0.08;
  scene.add(arenaRim);

  // Center sparring circle markings
  const centerRingGeo = new THREE.RingGeometry(4.2, 4.35, 48);
  const centerRingMat = new THREE.MeshBasicMaterial({
    color: 0x64748b,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.25,
    depthWrite: false,
  });
  const centerRing = new THREE.Mesh(centerRingGeo, centerRingMat);
  centerRing.rotation.x = -Math.PI / 2;
  centerRing.position.y = 0.015;
  scene.add(centerRing);

  // Greybox pillar obstacles
  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.72,
    metalness: 0.15,
  });
  const capMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.55,
    metalness: 0.2,
  });

  for (const obs of CONFIG.arena.obstacles) {
    const geo = new THREE.CylinderGeometry(obs.radius * 0.92, obs.radius, obs.height, 14);
    const pillar = new THREE.Mesh(geo, pillarMat);
    pillar.position.set(obs.x, obs.height / 2, obs.z);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    scene.add(pillar);

    const capGeo = new THREE.CylinderGeometry(obs.radius * 1.04, obs.radius * 1.04, 0.2, 14);
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.set(obs.x, obs.height + 0.08, obs.z);
    cap.castShadow = true;
    scene.add(cap);
  }
}
