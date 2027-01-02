import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

interface DriftingBody {
  obj: THREE.Object3D;
  basePos: THREE.Vector3;
  bobAmp: number;
  bobSpeed: number;
  rotSpeed: THREE.Vector3;
  phase: number;
}

function getBaseUrl(): string {
  return (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || './';
}

export class SpaceEnvironment {
  private root = new THREE.Group();
  private loader = new GLTFLoader();
  private starMatFar: THREE.PointsMaterial;
  private starMatNear: THREE.PointsMaterial;
  private starFieldFar: THREE.Points;
  private starFieldNear: THREE.Points;
  private drifters: DriftingBody[] = [];
  private ufoGroup = new THREE.Group();
  private ufoBeaconMats: THREE.MeshStandardMaterial[] = [];
  private ufoAngle = 0.55;

  constructor(scene: THREE.Scene) {
    scene.background = new THREE.Color(0x0a051a);
    // Fog managed by AtmosphereManager

    // 1. Deep Purple Stylized Cartoon Nebula Skybox Dome
    this.root.add(this.createPurpleNebulaDome());

    // 2. Two-layer Parallax Twinkling Starfield
    const farStars = this.createStarLayer(780, 115, 168, 1.4, 0xe9d5ff);
    this.starFieldFar = farStars.points;
    this.starMatFar = farStars.material;
    this.root.add(this.starFieldFar);

    const nearStars = this.createStarLayer(280, 62, 110, 2.35, 0xfef08a);
    this.starFieldNear = nearStars.points;
    this.starMatNear = nearStars.material;
    this.root.add(this.starFieldNear);

    // 3. Load Blender-modeled 3D Space Props (beveled + bold black cartoon outlines!)
    const base = getBaseUrl();

    // Hero Ringed Pink/Magenta Gas Giant (back-left horizon — colorful finale payoff!)
    this.loader.load(base + 'models/space_planet_ringed.glb', (gltf) => {
      const planet = gltf.scene;
      planet.scale.setScalar(7.5);
      planet.position.set(-30, -3, -52);
      planet.traverse((child) => {
        if (!(child as THREE.Mesh).isMesh) return;
        const m = child as THREE.Mesh;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        const next = mats.map((mat) => {
          if (!mat || mat.name.includes('Outline')) return mat;
          const cm = mat.clone() as THREE.MeshStandardMaterial;
          if (/ring/i.test(mat.name + ' ' + m.name)) {
            cm.color.setHex(0xffe082);
            if (cm.emissive) { cm.emissive.setHex(0xf59e0b); cm.emissiveIntensity = 0.35; }
          } else {
            cm.color.setHex(0xff5ec4);
            if (cm.emissive) { cm.emissive.setHex(0xe828a8); cm.emissiveIntensity = 0.32; }
          }
          return cm;
        });
        m.material = Array.isArray(m.material) ? next : next[0];
      });
      this.root.add(planet);
      this.drifters.push({
        obj: planet,
        basePos: planet.position.clone(),
        bobAmp: 0.7,
        bobSpeed: 0.28,
        rotSpeed: new THREE.Vector3(0, 0.045, 0),
        phase: 0.4,
      });
    });

    // Cratered Planets/Moons (Goopy's coral-red homeworld + cool ice-cyan moon)
    this.loader.load(base + 'models/space_planet_moon.glb', (gltf) => {
      const redPlanet = gltf.scene;
      redPlanet.scale.setScalar(5.8);
      redPlanet.position.set(30, -4, -52);
      this.root.add(redPlanet);
      this.drifters.push({
        obj: redPlanet,
        basePos: redPlanet.position.clone(),
        bobAmp: 0.55,
        bobSpeed: 0.22,
        rotSpeed: new THREE.Vector3(0.01, -0.05, 0.008),
        phase: 2.1,
      });

      // Second instance tinted cool ice-cyan/lavender for contrast
      const cyanMoon = redPlanet.clone(true);
      cyanMoon.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          if (Array.isArray(m.material)) {
            m.material = m.material.map((mat) => this.tintMoonMaterial(mat));
          } else if (m.material) {
            m.material = this.tintMoonMaterial(m.material);
          }
        }
      });
      cyanMoon.scale.setScalar(3.4);
      cyanMoon.position.set(14, 2, -44);
      this.root.add(cyanMoon);
      this.drifters.push({
        obj: cyanMoon,
        basePos: cyanMoon.position.clone(),
        bobAmp: 0.85,
        bobSpeed: 0.38,
        rotSpeed: new THREE.Vector3(0.02, 0.085, 0),
        phase: 4.0,
      });
    });

    // Sculpted Beveled Cartoon Asteroids drifting around the horizon & below the rim
    this.loader.load(base + 'models/space_asteroid.glb', (gltf) => {
      const template = gltf.scene;
      const configs = [
        { pos: [-26, -4.5, -24], scale: 1.85 },
        { pos: [28, -3.5, -22], scale: 1.55 },
        { pos: [-34, 4.5, -46], scale: 2.35 },
        { pos: [38, 2.5, -48], scale: 2.05 },
        { pos: [-24, -14, -18], scale: 1.4 },
        { pos: [26, -14, -18], scale: 1.3 },
        { pos: [3, -11.5, -32], scale: 2.15 },
        { pos: [-11, 8.5, -56], scale: 1.65 },
      ];
      configs.forEach((cfg, i) => {
        const ast = template.clone(true);
        ast.scale.setScalar(cfg.scale);
        ast.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
        ast.rotation.set(i * 0.7, i * 1.2, i * 0.5);
        this.root.add(ast);
        this.drifters.push({
          obj: ast,
          basePos: ast.position.clone(),
          bobAmp: 0.55 + (i % 3) * 0.25,
          bobSpeed: 0.35 + (i % 4) * 0.14,
          rotSpeed: new THREE.Vector3(
            0.08 + (i % 3) * 0.04,
            0.11 + (i % 2) * 0.06,
            0.05,
          ),
          phase: i * 1.15,
        });
      });
    });

    // Cute Goopy-themed Saucer / UFO cruising across the purple cosmic sky
    this.root.add(this.ufoGroup);
    this.loader.load(base + 'models/space_ufo.glb', (gltf) => {
      const ufo = gltf.scene;
      ufo.scale.setScalar(1.45);
      ufo.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = (child as THREE.Mesh).material;
          const mats = Array.isArray(m) ? m : [m];
          for (const mat of mats) {
            if (mat && mat.name.includes('UfoBeacon') && (mat as THREE.MeshStandardMaterial).emissive) {
              this.ufoBeaconMats.push(mat as THREE.MeshStandardMaterial);
            }
          }
        }
      });
      this.ufoGroup.add(ufo);
    });

    scene.add(this.root);
  }

  private tintMoonMaterial(mat: THREE.Material): THREE.Material {
    if (mat.name.includes('Outline')) return mat;
    const cloned = mat.clone() as THREE.MeshStandardMaterial;
    if (cloned.color) {
      if (mat.name.includes('Crater')) {
        cloned.color.setHex(0x0d9488);
      } else {
        cloned.color.setHex(0x6ee74a);
        if (cloned.emissive) {
          cloned.emissive.setHex(0x22c55e);
          cloned.emissiveIntensity = 0.34;
        }
      }
    }
    return cloned;
  }

  private createPurpleNebulaDome(): THREE.Mesh {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;

    // Rich purple-leaning cosmic gradient (deep plum void -> royal violet -> orchid glow -> indigo abyss)
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0.0, '#070314');
    grad.addColorStop(0.24, '#14092e');
    grad.addColorStop(0.44, '#271259');
    grad.addColorStop(0.55, '#31156e');
    grad.addColorStop(0.70, '#180c36');
    grad.addColorStop(1.0, '#060312');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Vivid purple/magenta AND electric teal nebula clouds (Rick & Morty x Lilo & Stitch payoff!)
    const clouds = [
      { x: 150, y: 215, r: 230, c0: 'rgba(192, 38, 211, 0.44)', c1: 'rgba(168, 85, 247, 0.12)' },
      { x: 360, y: 190, r: 245, c0: 'rgba(20, 184, 166, 0.42)', c1: 'rgba(45, 212, 191, 0.10)' },
      { x: 575, y: 225, r: 235, c0: 'rgba(232, 65, 218, 0.42)', c1: 'rgba(192, 38, 211, 0.10)' },
      { x: 790, y: 200, r: 240, c0: 'rgba(6, 182, 212, 0.40)', c1: 'rgba(56, 189, 248, 0.10)' },
      { x: 960, y: 220, r: 210, c0: 'rgba(139, 92, 246, 0.40)', c1: 'rgba(139, 92, 246, 0.10)' },
      { x: 470, y: 255, r: 185, c0: 'rgba(34, 211, 238, 0.34)', c1: 'rgba(20, 184, 166, 0.08)' },
      { x: 255, y: 245, r: 175, c0: 'rgba(244, 114, 182, 0.32)', c1: 'rgba(232, 121, 249, 0.08)' },
    ];
    for (const c of clouds) {
      const cg = ctx.createRadialGradient(c.x, c.y, 12, c.x, c.y, c.r);
      cg.addColorStop(0, c.c0);
      cg.addColorStop(0.58, c.c1);
      cg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Glowing lavender-violet cosmic galaxy ribbon
    ctx.save();
    ctx.translate(canvas.width * 0.5, canvas.height * 0.43);
    ctx.rotate(-0.14);
    const bandGrad = ctx.createLinearGradient(0, -72, 0, 72);
    bandGrad.addColorStop(0, 'rgba(192, 132, 252, 0)');
    bandGrad.addColorStop(0.5, 'rgba(216, 180, 254, 0.19)');
    bandGrad.addColorStop(1, 'rgba(192, 132, 252, 0)');
    ctx.fillStyle = bandGrad;
    ctx.fillRect(-canvas.width * 0.7, -72, canvas.width * 1.4, 144);
    ctx.restore();

    // Baked crisp distant stars
    for (let i = 0; i < 480; i++) {
      const sx = (Math.sin(i * 127.1) * 0.5 + 0.5) * canvas.width;
      const sy = (Math.sin(i * 311.7) * 0.5 + 0.5) * canvas.height;
      const sr = i % 7 === 0 ? 1.85 : 1.05;
      ctx.fillStyle =
        i % 5 === 0 ? 'rgba(233, 213, 255, 0.85)' :
        i % 9 === 0 ? 'rgba(186, 230, 253, 0.85)' :
        'rgba(255, 255, 255, 0.72)';
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;

    const geo = new THREE.SphereGeometry(185, 32, 20);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    return new THREE.Mesh(geo, mat);
  }

  private createStarLayer(
    count: number,
    minR: number,
    maxR: number,
    size: number,
    tintHex: number,
  ): { points: THREE.Points; material: THREE.PointsMaterial } {
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const palette = [
      new THREE.Color(0xffffff),
      new THREE.Color(tintHex),
      new THREE.Color(0xd8b4fe),
      new THREE.Color(0xfde68a),
      new THREE.Color(0xbae6fd),
    ];

    for (let i = 0; i < count; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = minR + Math.random() * (maxR - minR);

      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const c = palette[i % palette.length];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const starCanvas = document.createElement('canvas');
    starCanvas.width = 32;
    starCanvas.height = 32;
    const sctx = starCanvas.getContext('2d')!;
    const sg = sctx.createRadialGradient(16, 16, 1, 16, 16, 15);
    sg.addColorStop(0, 'rgba(255,255,255,1)');
    sg.addColorStop(0.38, 'rgba(255,255,255,0.85)');
    sg.addColorStop(1, 'rgba(255,255,255,0)');
    sctx.fillStyle = sg;
    sctx.fillRect(0, 0, 32, 32);
    const starTex = new THREE.CanvasTexture(starCanvas);

    const material = new THREE.PointsMaterial({
      size: size * 1.35,
      map: starTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      alphaTest: 0.04,
      sizeAttenuation: true,
      depthWrite: false,
      fog: false,
    });

    return { points: new THREE.Points(geo, material), material };
  }

  public update(dt: number, time: number, camPos?: THREE.Vector3): void {
    this.starMatFar.opacity = 0.8 + Math.sin(time * 1.4) * 0.14;
    this.starMatNear.opacity = 0.78 + Math.sin(time * 2.7 + 1.3) * 0.2;
    this.starFieldFar.rotation.y += dt * 0.004;
    this.starFieldNear.rotation.y += dt * 0.009;

    if (camPos) {
      this.starFieldNear.position.set(camPos.x * 0.22, 0, camPos.z * 0.22);
      this.starFieldFar.position.set(camPos.x * 0.08, 0, camPos.z * 0.08);
    }

    for (const d of this.drifters) {
      d.obj.position.y = d.basePos.y + Math.sin(time * d.bobSpeed + d.phase) * d.bobAmp;
      d.obj.rotation.x += d.rotSpeed.x * dt;
      d.obj.rotation.y += d.rotSpeed.y * dt;
      d.obj.rotation.z += d.rotSpeed.z * dt;
    }

    this.ufoAngle += dt * 0.11;
    const ux = Math.sin(this.ufoAngle) * 32;
    const uz = -46 + Math.cos(this.ufoAngle) * 9;
    const uy = 6.5 + Math.sin(time * 1.3) * 1.6;
    this.ufoGroup.position.set(ux, uy, uz);
    this.ufoGroup.rotation.y = this.ufoAngle + Math.PI * 0.5;
    this.ufoGroup.rotation.z = Math.sin(time * 1.6) * 0.12;
    for (const mat of this.ufoBeaconMats) {
      mat.emissiveIntensity = 1.6 + Math.sin(time * 5.0) * 0.5;
    }
  }
}
