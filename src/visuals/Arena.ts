import * as THREE from 'three';
import { CONFIG } from '../config';

function createStylizedFloorTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  // Warm sunlit cream/sandstone toy-dojo floor so bold red/purple/black characters pop!
  ctx.fillStyle = '#f3ede0';
  ctx.fillRect(0, 0, size, size);

  // Subtle alternating warm radial tiles
  ctx.save();
  ctx.translate(cx, cy);
  const wedges = 16;
  for (let i = 0; i < wedges; i++) {
    if (i % 2 === 0) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, size * 0.5, (i * Math.PI * 2) / wedges, ((i + 1) * Math.PI * 2) / wedges);
      ctx.closePath();
      ctx.fillStyle = 'rgba(91, 108, 136, 0.045)';
      ctx.fill();
    }
  }
  ctx.restore();

  // Subtle clean grid seams for spatial & spacing readability
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.07)';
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

  // Outer painted slate-blue court border ring (matches Goopy's hat!)
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.455, 0, Math.PI * 2);
  ctx.strokeStyle = '#5b6c88';
  ctx.lineWidth = 28;
  ctx.stroke();

  // Thin crisp black ink edge on outer ring
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.47, 0, Math.PI * 2);
  ctx.strokeStyle = '#11151c';
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.44, 0, Math.PI * 2);
  ctx.strokeStyle = '#11151c';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Mid sparring ring (dashed slate-blue)
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.275, 0, Math.PI * 2);
  ctx.setLineDash([22, 16]);
  ctx.strokeStyle = 'rgba(91, 108, 136, 0.42)';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.restore();

  // Center Goopy-red sparring ring with bold black cartoon ink strokes!
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.145, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(230, 57, 70, 0.11)';
  ctx.fill();
  ctx.strokeStyle = '#e63946';
  ctx.lineWidth = 14;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.153, 0, Math.PI * 2);
  ctx.strokeStyle = '#11151c';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.137, 0, Math.PI * 2);
  ctx.strokeStyle = '#11151c';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Center dot (navy knob accent)
  ctx.beginPath();
  ctx.arc(cx, cy, 18, 0, Math.PI * 2);
  ctx.fillStyle = '#222d49';
  ctx.fill();
  ctx.strokeStyle = '#11151c';
  ctx.lineWidth = 5;
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function addOutlineHull(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  thickness: number,
  isCylinder = false,
): THREE.Mesh {
  const outlineMat = new THREE.MeshBasicMaterial({
    color: 0x11151c,
    side: THREE.BackSide,
  });
  const mesh = new THREE.Mesh(geo, outlineMat);
  if (isCylinder) {
    mesh.scale.set(1 + thickness, 1.008, 1 + thickness);
  } else {
    mesh.scale.setScalar(1 + thickness);
  }
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  parent.add(mesh);
  return mesh;
}

export function buildArena(scene: THREE.Scene): void {
  // Crisp, joyful daytime cartoon sky
  scene.background = new THREE.Color(0x9bd7f2);
  scene.fog = new THREE.Fog(0xbce4f7, 26, 62);

  // Flattering Pixar/Overwatch-style 3-point daylight
  const hemi = new THREE.HemisphereLight(0xf0f9ff, 0xd6c7b2, 1.15);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfffbeb, 1.45);
  sun.position.set(12, 22, 11);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 52;
  const d = 17.5;
  sun.shadow.camera.left = -d;
  sun.shadow.camera.right = d;
  sun.shadow.camera.top = d;
  sun.shadow.camera.bottom = -d;
  sun.shadow.bias = -0.0004;
  sun.shadow.radius = 2.5;
  scene.add(sun);

  // Cool sky rim light from behind to pop silhouettes
  const rim = new THREE.DirectionalLight(0x93c5fd, 0.55);
  rim.position.set(-11, 10, -13);
  scene.add(rim);

  const R = CONFIG.arena.radius;

  // Main circular toy-dojo platform (flat top with painted markings)
  const floorTex = createStylizedFloorTexture();
  const topGeo = new THREE.CircleGeometry(R, 64);
  const topMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    roughness: 0.78,
    metalness: 0.02,
  });
  const topDisc = new THREE.Mesh(topGeo, topMat);
  topDisc.rotation.x = -Math.PI / 2;
  topDisc.position.y = 0.0;
  topDisc.receiveShadow = true;
  scene.add(topDisc);

  // Chunky layered platform base skirt (slate-blue + navy toy pedestal)
  const baseGeo = new THREE.CylinderGeometry(R + 0.15, R + 0.9, 1.6, 56);
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x4b5c77,
    roughness: 0.55,
    metalness: 0.08,
  });
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  baseMesh.position.y = -0.82;
  baseMesh.receiveShadow = true;
  scene.add(baseMesh);

  // Lower decorative terrace ring floating below
  const lowerGeo = new THREE.CylinderGeometry(R + 2.6, R + 3.4, 0.9, 48);
  const lowerMat = new THREE.MeshStandardMaterial({
    color: 0x6ea8cc,
    roughness: 0.75,
    metalness: 0.02,
  });
  const lowerMesh = new THREE.Mesh(lowerGeo, lowerMat);
  lowerMesh.position.y = -2.1;
  scene.add(lowerMesh);

  // Bold matte black cartoon ink rim around the arena edge!
  const inkRimGeo = new THREE.TorusGeometry(R + 0.08, 0.19, 12, 72);
  const inkRimMat = new THREE.MeshBasicMaterial({ color: 0x11151c });
  const inkRim = new THREE.Mesh(inkRimGeo, inkRimMat);
  inkRim.rotation.x = Math.PI / 2;
  inkRim.position.y = 0.06;
  scene.add(inkRim);

  // Playful painted outer bumper curb segments + corner posts around perimeter
  const curbMatRed = new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.42 });
  const curbMatSlate = new THREE.MeshStandardMaterial({ color: 0x5b6c88, roughness: 0.45 });
  const postCapMat = new THREE.MeshStandardMaterial({ color: 0x222d49, roughness: 0.25 });
  const postCount = 12;
  const postGeo = new THREE.CylinderGeometry(0.32, 0.36, 0.85, 14);
  const postCapGeo = new THREE.SphereGeometry(0.36, 14, 10);

  for (let i = 0; i < postCount; i++) {
    const a = (i / postCount) * Math.PI * 2;
    const px = Math.cos(a) * (R + 0.38);
    const pz = Math.sin(a) * (R + 0.38);
    const postGroup = new THREE.Group();
    postGroup.position.set(px, 0, pz);

    const pMesh = new THREE.Mesh(postGeo, i % 2 === 0 ? curbMatRed : curbMatSlate);
    pMesh.position.y = 0.42;
    pMesh.castShadow = true;
    pMesh.receiveShadow = true;
    postGroup.add(pMesh);
    addOutlineHull(pMesh, postGeo, 0.08, true);

    const cap = new THREE.Mesh(postCapGeo, postCapMat);
    cap.position.y = 0.88;
    cap.castShadow = true;
    postGroup.add(cap);
    addOutlineHull(cap, postCapGeo, 0.09);

    scene.add(postGroup);
  }

  // Stylized toy-dojo obstacle pillars (matching exact CONFIG.arena.obstacles)
  const pillarCreamMat = new THREE.MeshStandardMaterial({ color: 0xf7f2e8, roughness: 0.50 });
  const pillarSlateMat = new THREE.MeshStandardMaterial({ color: 0x5b6c88, roughness: 0.42 });
  const pillarRedMat = new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.38 });
  const pillarNavyMat = new THREE.MeshStandardMaterial({ color: 0x222d49, roughness: 0.22 });

  for (const obs of CONFIG.arena.obstacles) {
    const g = new THREE.Group();
    g.position.set(obs.x, 0, obs.z);

    // Chunky base foot
    const footGeo = new THREE.CylinderGeometry(obs.radius * 0.98, obs.radius * 1.04, 0.34, 18);
    const foot = new THREE.Mesh(footGeo, pillarSlateMat);
    foot.position.y = 0.17;
    foot.castShadow = true;
    foot.receiveShadow = true;
    g.add(foot);
    addOutlineHull(foot, footGeo, 0.045, true);

    // Main cream column body
    const bodyGeo = new THREE.CylinderGeometry(obs.radius * 0.88, obs.radius * 0.94, obs.height - 0.55, 18);
    const body = new THREE.Mesh(bodyGeo, pillarCreamMat);
    body.position.y = 0.34 + (obs.height - 0.55) / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    addOutlineHull(body, bodyGeo, 0.048, true);

    // Bold Goopy-red accent stripe band
    const bandGeo = new THREE.CylinderGeometry(obs.radius * 0.95, obs.radius * 0.95, 0.30, 18);
    const band = new THREE.Mesh(bandGeo, pillarRedMat);
    band.position.y = obs.height * 0.55;
    band.castShadow = true;
    g.add(band);
    addOutlineHull(band, bandGeo, 0.045, true);

    // Rounded toy dome cap (echoes Goopy's dome hat!)
    const capGeo = new THREE.SphereGeometry(obs.radius * 0.96, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const cap = new THREE.Mesh(capGeo, pillarSlateMat);
    cap.position.y = obs.height - 0.22;
    cap.castShadow = true;
    g.add(cap);
    addOutlineHull(cap, capGeo, 0.05);

    // Navy finial knob on top
    const knobGeo = new THREE.SphereGeometry(obs.radius * 0.26, 12, 10);
    const knob = new THREE.Mesh(knobGeo, pillarNavyMat);
    knob.position.y = obs.height + obs.radius * 0.80;
    knob.castShadow = true;
    g.add(knob);
    addOutlineHull(knob, knobGeo, 0.11);

    scene.add(g);
  }

  // Cheerful floating stylized clouds in the distant background (low poly, 0 shadow cost)
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.0,
  });
  const cloudPositions: [number, number, number, number][] = [
    [-22, 6.5, -24, 2.2],
    [20, 8.0, -26, 2.6],
    [-28, 4.5, -6, 1.9],
    [28, 5.2, -4, 2.1],
    [0, 9.5, -32, 3.0],
  ];
  const puffGeo = new THREE.SphereGeometry(1.0, 12, 10);
  for (const [x, y, z, s] of cloudPositions) {
    const cg = new THREE.Group();
    cg.position.set(x, y, z);
    cg.scale.setScalar(s);
    const offsets: [number, number, number, number][] = [
      [0, 0, 0, 1.0],
      [-0.9, -0.15, 0.1, 0.72],
      [0.95, -0.1, -0.1, 0.78],
      [0.25, 0.45, 0, 0.65],
    ];
    for (const [ox, oy, oz, r] of offsets) {
      const m = new THREE.Mesh(puffGeo, cloudMat);
      m.position.set(ox, oy, oz);
      m.scale.set(r * 1.15, r * 0.75, r * 0.9);
      cg.add(m);
    }
    scene.add(cg);
  }
}
