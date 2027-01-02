import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

let cachedDeck: PbrTextureSet | null = null;
let cachedHull: { normalMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } | null = null;
let cachedOutdoor: { normalMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } | null = null;
let cachedSlime: { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture } | null = null;
let cachedSuitNormal: THREE.CanvasTexture | null = null;

function heightToNormalCanvas(heightCanvas: HTMLCanvasElement, strength = 2.4): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const outCtx = out.getContext('2d')!;
  const dst = outCtx.createImageData(w, h);
  const d = dst.data;

  const sample = (x: number, y: number) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const u = sample(x, y - 1);
      const dn = sample(x, y + 1);
      const dx = (l - r) * strength;
      const dy = (u - dn) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);
      const idx = (y * w + x) * 4;
      d[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  outCtx.putImageData(dst, 0, 0);
  return out;
}

function makeTex(canvas: HTMLCanvasElement, srgb: boolean, repeat = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 4;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return tex;
}

/**
 * Chunky cartoon sci-fi deck plating (deep purple-violet panels, recessed seams,
 * corner rivets, floor grating vents & subtle brushed metal edge wear).
 */
export function getDeckTextures(): PbrTextureSet {
  if (cachedDeck) return cachedDeck;
  const S = 512;

  const albedo = document.createElement('canvas');
  albedo.width = S;
  albedo.height = S;
  const actx = albedo.getContext('2d')!;

  const height = document.createElement('canvas');
  height.width = S;
  height.height = S;
  const hctx = height.getContext('2d')!;

  const rough = document.createElement('canvas');
  rough.width = S;
  rough.height = S;
  const rctx = rough.getContext('2d')!;

  // Base deep purple-violet hull deck metal
  actx.fillStyle = '#3c2b66';
  actx.fillRect(0, 0, S, S);
  hctx.fillStyle = '#909090';
  hctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#787878'; // ~0.47 roughness
  rctx.fillRect(0, 0, S, S);

  // Subtle brushed metal directional grain
  for (let i = 0; i < 600; i++) {
    const x = (i * 73) % S;
    const y = (i * 137) % S;
    const len = 18 + (i % 38);
    actx.fillStyle = i % 2 === 0 ? 'rgba(220, 200, 255, 0.035)' : 'rgba(14, 7, 32, 0.05)';
    actx.fillRect(x, y, len, 2);
    rctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
    rctx.fillRect(x, y, len, 2);
  }

  // 2x2 beveled armor sub-plates
  const half = S / 2;
  const panels = [
    [0, 0, half, half],
    [half, 0, half, half],
    [0, half, half, half],
    [half, half, half, half],
  ];

  for (let idx = 0; idx < panels.length; idx++) {
    const [px, py, pw, ph] = panels[idx];
    // Slight tonal variation per plate
    actx.fillStyle = idx % 2 === 0 ? '#423070' : '#382760';
    actx.fillRect(px + 8, py + 8, pw - 16, ph - 16);

    // Subtle specular highlight bevel on top/left edge
    actx.strokeStyle = 'rgba(196, 170, 255, 0.16)';
    actx.lineWidth = 3;
    actx.strokeRect(px + 9, py + 9, pw - 18, ph - 18);

    // Dark cartoon recessed seam
    actx.strokeStyle = '#160c2b';
    actx.lineWidth = 7;
    actx.strokeRect(px + 3, py + 3, pw - 6, ph - 6);

    // Heightmap recessed groove + raised bevel
    hctx.fillStyle = '#c0c0c0';
    hctx.fillRect(px + 10, py + 10, pw - 20, ph - 20);
    hctx.strokeStyle = '#242424';
    hctx.lineWidth = 9;
    hctx.strokeRect(px + 3, py + 3, pw - 6, ph - 6);

    // Roughness: shinier beveled edges, rougher recessed seams
    rctx.strokeStyle = '#d8d8d8';
    rctx.lineWidth = 8;
    rctx.strokeRect(px + 3, py + 3, pw - 6, ph - 6);
    rctx.strokeStyle = '#484848';
    rctx.lineWidth = 3;
    rctx.strokeRect(px + 10, py + 10, pw - 20, ph - 20);

    // Corner rivets
    const rivets = [
      [px + 22, py + 22],
      [px + pw - 22, py + 22],
      [px + 22, py + ph - 22],
      [px + pw - 22, py + ph - 22],
    ];
    for (const [rx, ry] of rivets) {
      actx.fillStyle = '#190e30';
      actx.beginPath();
      actx.arc(rx, ry, 5.5, 0, Math.PI * 2);
      actx.fill();
      actx.fillStyle = '#6c54a8';
      actx.beginPath();
      actx.arc(rx - 1, ry - 1, 3.2, 0, Math.PI * 2);
      actx.fill();

      hctx.fillStyle = '#ffffff';
      hctx.beginPath();
      hctx.arc(rx, ry, 4.2, 0, Math.PI * 2);
      hctx.fill();
    }
  }

  // Floor grating vent inset on top-right & bottom-left panels (like the Rainbow Reactor reference!)
  const vents = [
    [half + 42, 46, 170, 52],
    [42, half + 158, 170, 52],
  ];
  for (const [vx, vy, vw, vh] of vents) {
    actx.fillStyle = '#180d2e';
    actx.fillRect(vx, vy, vw, vh);
    actx.strokeStyle = '#654d9e';
    actx.lineWidth = 3;
    actx.strokeRect(vx, vy, vw, vh);
    hctx.fillStyle = '#202020';
    hctx.fillRect(vx, vy, vw, vh);
    rctx.fillStyle = '#c8c8c8';
    rctx.fillRect(vx, vy, vw, vh);

    // Vent slats
    for (let sx = vx + 12; sx < vx + vw - 10; sx += 18) {
      actx.fillStyle = '#2c1d4f';
      actx.fillRect(sx, vy + 7, 10, vh - 14);
      hctx.fillStyle = '#888888';
      hctx.fillRect(sx, vy + 7, 10, vh - 14);
    }
  }

  const normalCanvas = heightToNormalCanvas(height, 2.6);
  cachedDeck = {
    map: makeTex(albedo, true, 1),
    normalMap: makeTex(normalCanvas, false, 1),
    roughnessMap: makeTex(rough, false, 1),
  };
  return cachedDeck;
}

/**
 * Embossed sci-fi hull wall panel normal + roughness map (seams, ribs, bolts & wear).
 */
export function getHullWallTextures(): { normalMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  if (cachedHull) return cachedHull;
  const S = 256;
  const h = document.createElement('canvas');
  h.width = S;
  h.height = S;
  const hctx = h.getContext('2d')!;

  const r = document.createElement('canvas');
  r.width = S;
  r.height = S;
  const rctx = r.getContext('2d')!;

  hctx.fillStyle = '#909090';
  hctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#707070';
  rctx.fillRect(0, 0, S, S);

  // Horizontal & vertical armor ribs
  hctx.strokeStyle = '#222222';
  hctx.lineWidth = 6;
  hctx.strokeRect(4, 4, S - 8, S - 8);
  hctx.beginPath();
  hctx.moveTo(0, S * 0.5);
  hctx.lineTo(S, S * 0.5);
  hctx.moveTo(S * 0.5, 0);
  hctx.lineTo(S * 0.5, S);
  hctx.stroke();

  // Raised center plate + bolts
  hctx.fillStyle = '#bcbcbc';
  hctx.fillRect(22, 22, S - 44, S * 0.5 - 32);
  hctx.fillRect(22, S * 0.5 + 12, S - 44, S * 0.5 - 34);

  for (let i = 0; i < 4; i++) {
    const bx = i % 2 === 0 ? 32 : S - 32;
    const by = i < 2 ? 32 : S - 32;
    hctx.fillStyle = '#ffffff';
    hctx.beginPath();
    hctx.arc(bx, by, 4, 0, Math.PI * 2);
    hctx.fill();
  }

  // Subtle brushed roughness streaks
  for (let i = 0; i < 240; i++) {
    const x = (i * 53) % S;
    const y = (i * 97) % S;
    rctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
    rctx.fillRect(x, y, 22, 2);
  }

  cachedHull = {
    normalMap: makeTex(heightToNormalCanvas(h, 2.2), false, 1),
    roughnessMap: makeTex(r, false, 1),
  };
  return cachedHull;
}

/**
 * Radial sci-fi armor plate normal & roughness maps for the Outdoor Hull Deck (Room 6).
 */
export function getOutdoorDeckPbrMaps(): { normalMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  if (cachedOutdoor) return cachedOutdoor;
  const S = 512;
  const cx = S / 2;
  const cy = S / 2;

  const h = document.createElement('canvas');
  h.width = S;
  h.height = S;
  const hctx = h.getContext('2d')!;
  hctx.fillStyle = '#a0a0a0';
  hctx.fillRect(0, 0, S, S);

  const r = document.createElement('canvas');
  r.width = S;
  r.height = S;
  const rctx = r.getContext('2d')!;
  rctx.fillStyle = '#808080';
  rctx.fillRect(0, 0, S, S);

  // Radial seams & concentric rings matching Arena.ts deck
  hctx.strokeStyle = '#282828';
  hctx.lineWidth = 4;
  rctx.strokeStyle = '#d0d0d0';
  rctx.lineWidth = 5;
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI * 2) / 16;
    hctx.beginPath();
    hctx.moveTo(cx + Math.cos(a) * S * 0.14, cy + Math.sin(a) * S * 0.14);
    hctx.lineTo(cx + Math.cos(a) * S * 0.48, cy + Math.sin(a) * S * 0.48);
    hctx.stroke();

    rctx.beginPath();
    rctx.moveTo(cx + Math.cos(a) * S * 0.14, cy + Math.sin(a) * S * 0.14);
    rctx.lineTo(cx + Math.cos(a) * S * 0.48, cy + Math.sin(a) * S * 0.48);
    rctx.stroke();
  }
  for (const rad of [0.145, 0.285, 0.442]) {
    hctx.beginPath();
    hctx.arc(cx, cy, S * rad, 0, Math.PI * 2);
    hctx.stroke();
    rctx.beginPath();
    rctx.arc(cx, cy, S * rad, 0, Math.PI * 2);
    rctx.stroke();
  }

  // Shinier center emblem ring
  rctx.strokeStyle = '#383838';
  rctx.lineWidth = 10;
  rctx.beginPath();
  rctx.arc(cx, cy, S * 0.145, 0, Math.PI * 2);
  rctx.stroke();

  cachedOutdoor = {
    normalMap: makeTex(heightToNormalCanvas(h, 2.0), false, 1),
    roughnessMap: makeTex(r, false, 1),
  };
  return cachedOutdoor;
}

/**
 * Goopy lime-green cartoon slime puddle texture (alpha-masked organic blob with bubbles & ink edge).
 */
export function getSlimePuddleTextures(): { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture } {
  if (cachedSlime) return cachedSlime;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;

  const h = document.createElement('canvas');
  h.width = S;
  h.height = S;
  const hctx = h.getContext('2d')!;
  hctx.fillStyle = '#000000';
  hctx.fillRect(0, 0, S, S);

  // Organic multi-lobe slime silhouette
  const blobs = [
    [128, 128, 66],
    [76, 112, 42],
    [176, 140, 44],
    [118, 72, 36],
    [152, 182, 34],
    [66, 162, 26],
    [194, 96, 22],
    [94, 186, 20],
    [42, 134, 14],
    [214, 152, 15],
  ];

  // Crisp dark cartoon ink border
  ctx.fillStyle = '#0e1f06';
  for (const [bx, by, br] of blobs) {
    ctx.beginPath();
    ctx.arc(bx, by, br + 6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Deep lime base
  ctx.fillStyle = '#4fb80b';
  for (const [bx, by, br] of blobs) {
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
    hctx.fillStyle = '#b0b0b0';
    hctx.beginPath();
    hctx.arc(bx, by, br, 0, Math.PI * 2);
    hctx.fill();
  }

  // Bright toxic-lime inner body
  ctx.fillStyle = '#8ef01a';
  for (const [bx, by, br] of blobs) {
    ctx.beginPath();
    ctx.arc(bx - 3, by - 3, br * 0.78, 0, Math.PI * 2);
    ctx.fill();
    hctx.fillStyle = '#e0e0e0';
    hctx.beginPath();
    hctx.arc(bx - 3, by - 3, br * 0.7, 0, Math.PI * 2);
    hctx.fill();
  }

  // Glossy cartoon bubbles & wet specular highlights
  const bubbles = [
    [108, 108, 13],
    [154, 134, 10],
    [82, 144, 8],
    [136, 168, 9],
    [164, 98, 7],
  ];
  for (const [bx, by, br] of bubbles) {
    ctx.fillStyle = '#d4ff66';
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(bx - br * 0.3, by - br * 0.3, br * 0.35, 0, Math.PI * 2);
    ctx.fill();
    hctx.fillStyle = '#ffffff';
    hctx.beginPath();
    hctx.arc(bx, by, br, 0, Math.PI * 2);
    hctx.fill();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const normalMap = new THREE.CanvasTexture(heightToNormalCanvas(h, 2.5));
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.anisotropy = 4;

  cachedSlime = { map, normalMap };
  return cachedSlime;
}

/**
 * Subtle cartoon suit/fabric micro-grain normal map for Pip & character armor.
 */
export function getCharacterSuitNormalMap(): THREE.CanvasTexture {
  if (cachedSuitNormal) return cachedSuitNormal;
  const S = 128;
  const h = document.createElement('canvas');
  h.width = S;
  h.height = S;
  const hctx = h.getContext('2d')!;
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 4) {
    for (let x = 0; x < S; x += 4) {
      const v = ((x + y) % 8 === 0) ? 148 : 112;
      hctx.fillStyle = `rgb(${v},${v},${v})`;
      hctx.fillRect(x, y, 2, 2);
    }
  }
  cachedSuitNormal = makeTex(heightToNormalCanvas(h, 0.85), false, 3);
  return cachedSuitNormal;
}
