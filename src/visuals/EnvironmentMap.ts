import * as THREE from 'three';

/**
 * Generates a stylized Rainbow Reactor space-station PMREM environment map
 * with deep purple-violet ambient walls and vivid cyan, magenta, and warm-amber
 * light panels so glossy hats, Titan brass, metal floors, and slime puddles reflect colorfully.
 */
export function buildSpaceStationEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x160a2c);

  // Outer purple-indigo hull chamber
  const roomGeo = new THREE.BoxGeometry(24, 14, 24);
  const roomMat = new THREE.MeshBasicMaterial({
    color: 0x221242,
    side: THREE.BackSide,
  });
  envScene.add(new THREE.Mesh(roomGeo, roomMat));

  const addPanel = (
    w: number,
    h: number,
    colorHex: number,
    pos: [number, number, number],
    rot: [number, number, number],
  ) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    envScene.add(mesh);
  };

  // Overhead warm-white + golden studio softbox (creates crisp cartoon gloss highlight on Goopy's hat!)
  addPanel(9, 5, 0xfff4d6, [2, 6.8, 3], [Math.PI / 2, 0, 0]);
  // Overhead cyan strip
  addPanel(14, 1.6, 0x22e8ff, [-4, 6.7, -4], [Math.PI / 2, 0, 0.2]);
  // Left wall electric-cyan neon strips
  addPanel(12, 2.2, 0x22d3ee, [-11.5, 2.5, 0], [0, Math.PI / 2, 0]);
  addPanel(8, 1.4, 0x67e8f9, [-11.5, -1.5, 3], [0, Math.PI / 2, 0]);
  // Right wall vivid magenta neon strips
  addPanel(12, 2.4, 0xf43fff, [11.5, 2.2, 0], [0, -Math.PI / 2, 0]);
  addPanel(7, 1.4, 0xe879f9, [11.5, -1.2, -3], [0, -Math.PI / 2, 0]);
  // Back wall rainbow reactor glow panels (magenta -> yellow -> cyan)
  addPanel(5, 2.2, 0xff3df0, [0, 3.8, -11.5], [0, 0, 0]);
  addPanel(5, 2.0, 0xffd147, [0, 1.5, -11.5], [0, 0, 0]);
  addPanel(5, 2.2, 0x22e8ff, [0, -0.8, -11.5], [0, 0, 0]);
  // Warm amber small accents on front-flank
  addPanel(4, 1.4, 0xffb703, [6, 2.5, 11.5], [0, Math.PI, 0]);
  // Subtle purple-teal floor bounce
  addPanel(18, 18, 0x2d1a54, [0, -6.8, 0], [-Math.PI / 2, 0, 0]);

  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();

  // Dispose temporary studio geometries & materials
  envScene.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.isMesh) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  });

  return rt.texture;
}
