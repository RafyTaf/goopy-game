import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  WAVES_BARRICADES,
  WAVES_CORRIDORS,
  WAVES_DOORS,
  WAVES_MYSTERY_BOX_SPOTS,
  WAVES_ORIGIN_X,
  WAVES_ORIGIN_Z,
  WAVES_ROOMS,
} from './WavesMap';
import { MAX_BARRICADE_BOARDS, type BarricadeSystem } from './BarricadeSystem';
import type { MysteryBoxState } from './MysteryBoxSystem';

interface WallCutawayEntry {
  mesh: THREE.Object3D;
  z: number;
  baseY: number;
}

interface BarricadeVisual {
  id: string;
  group: THREE.Group;
  boards: THREE.Mesh[];
  frameGlowMat: THREE.MeshStandardMaterial;
}

interface DoorVisual {
  id: string;
  group: THREE.Group;
  leftLeaf: THREE.Mesh;
  rightLeaf: THREE.Mesh;
  barrierMat: THREE.MeshBasicMaterial;
  signMesh: THREE.Mesh;
  openProgress: number;
  orientation: 'ns' | 'ew';
}

function makeCanvasLabel(text: string, subtext: string, borderHex: string, bgHex = '#110d24'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, c.width - 16, c.height - 16);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 54px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, c.width / 2, 74);

  ctx.fillStyle = borderHex;
  ctx.font = '900 40px system-ui, -apple-system, sans-serif';
  ctx.fillText(subtext, c.width / 2, 138);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class WavesVisuals {
  public readonly root = new THREE.Group();
  private cutawayWalls: WallCutawayEntry[] = [];
  private barricadeVisuals = new Map<string, BarricadeVisual>();
  private doorVisuals = new Map<string, DoorVisual>();

  // Mystery Box visuals
  private boxGroup = new THREE.Group();
  private boxLidPivot = new THREE.Group();
  private boxBeam: THREE.Mesh;
  private boxBeamMat: THREE.MeshBasicMaterial;
  private boxHoloOrb: THREE.Mesh;
  private boxHoloMat: THREE.MeshStandardMaterial;
  private boxLight: THREE.PointLight;

  // Training Hangar central holo-core
  private holoRings: THREE.Mesh[] = [];
  private roomLight: THREE.PointLight;

  constructor(scene: THREE.Scene) {
    this.root.visible = false;
    scene.add(this.root);

    // Local fill light that follows the player room
    this.roomLight = new THREE.PointLight(0x9d7cf5, 2.6, 48, 1.2);
    this.roomLight.position.set(WAVES_ORIGIN_X, 6.2, WAVES_ORIGIN_Z);
    this.root.add(this.roomLight);

    const hemi = new THREE.HemisphereLight(0xe9d5ff, 0x241347, 0.96);
    this.root.add(hemi);

    const flank = new THREE.PointLight(0xf028e8, 2.25, 44, 1.2);
    flank.position.set(WAVES_ORIGIN_X - 8, 4.5, WAVES_ORIGIN_Z - 6);
    this.root.add(flank);

    this.buildFloorsAndWalls();
    this.buildBarricades();
    this.buildDoors();
    this.buildHoloCore();
    this.buildRoomDetails();

    // Build Mystery Box
    this.boxBeamMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.boxBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.72, 11, 16, 1, true),
      this.boxBeamMat,
    );
    this.boxBeam.position.y = 5.6;

    this.boxHoloMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.95,
      toneMapped: false,
      roughness: 0.2,
      metalness: 0.3,
    });
    this.boxHoloOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), this.boxHoloMat);
    this.boxHoloOrb.position.y = 1.45;
    this.boxHoloOrb.visible = false;

    this.boxLight = new THREE.PointLight(0xfde047, 2.4, 14, 1.5);
    this.boxLight.position.set(0, 2.2, 0.4);

    this.buildMysteryBox();
    this.loadOptionalShipProps();
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  private buildFloorsAndWalls(): void {
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x342a5c,
      roughness: 0.48,
      metalness: 0.38,
    });
    const gridLineMat = new THREE.MeshBasicMaterial({
      color: 0x4c1d95,
      transparent: true,
      opacity: 0.38,
    });
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x473a7a,
      roughness: 0.45,
      metalness: 0.45,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x130e24,
      roughness: 0.35,
      metalness: 0.6,
    });

    // Rooms
    for (const room of WAVES_ROOMS) {
      const w = room.bounds.maxX - room.bounds.minX;
      const d = room.bounds.maxZ - room.bounds.minZ;
      const cx = (room.bounds.minX + room.bounds.maxX) * 0.5;
      const cz = (room.bounds.minZ + room.bounds.maxZ) * 0.5;

      // Floor slab
      const floor = new THREE.Mesh(new THREE.BoxGeometry(w, 0.4, d), floorMat);
      floor.position.set(cx, -0.2, cz);
      floor.receiveShadow = true;
      this.root.add(floor);

      // Subtle deck tile lines
      const step = 4;
      for (let x = room.bounds.minX + step; x < room.bounds.maxX; x += step) {
        const line = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, d - 0.6), gridLineMat);
        line.position.set(x, 0.01, cz);
        this.root.add(line);
      }
      for (let z = room.bounds.minZ + step; z < room.bounds.maxZ; z += step) {
        const line = new THREE.Mesh(new THREE.BoxGeometry(w - 0.6, 0.02, 0.06), gridLineMat);
        line.position.set(cx, 0.01, z);
        this.root.add(line);
      }

      // Glowing room accent perimeter strip
      const accentMat = new THREE.MeshBasicMaterial({ color: room.accentColor });
      const stripN = new THREE.Mesh(new THREE.BoxGeometry(w - 0.5, 0.06, 0.14), accentMat);
      stripN.position.set(cx, 0.03, room.bounds.minZ + 0.35);
      const stripS = new THREE.Mesh(new THREE.BoxGeometry(w - 0.5, 0.06, 0.14), accentMat);
      stripS.position.set(cx, 0.03, room.bounds.maxZ - 0.35);
      const stripW = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, d - 0.5), accentMat);
      stripW.position.set(room.bounds.minX + 0.35, 0.03, cz);
      const stripE = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, d - 0.5), accentMat);
      stripE.position.set(room.bounds.maxX - 0.35, 0.03, cz);
      this.root.add(stripN, stripS, stripW, stripE);

      // Room walls with clean openings for doors and barricades
      const wallH = 3.6;
      const wallT = 0.48;

      const addWallSeg = (x1: number, z1: number, x2: number, z2: number, isSouth: boolean) => {
        const len = Math.hypot(x2 - x1, z2 - z1);
        if (len < 0.25) return;
        const g = new THREE.Group();
        const body = new THREE.Mesh(new THREE.BoxGeometry(len, wallH, wallT), wallMat);
        body.position.y = wallH * 0.5;
        body.castShadow = true;
        body.receiveShadow = true;
        const cap = new THREE.Mesh(new THREE.BoxGeometry(len + 0.08, 0.24, wallT + 0.12), trimMat);
        cap.position.y = wallH + 0.1;
        const neon = new THREE.Mesh(new THREE.BoxGeometry(len - 0.2, 0.1, wallT + 0.08), accentMat);
        neon.position.y = wallH - 0.35;
        g.add(body, cap, neon);

        g.position.set((x1 + x2) * 0.5, 0, (z1 + z2) * 0.5);
        g.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
        this.root.add(g);

        if (isSouth) {
          this.cutawayWalls.push({ mesh: g, z: (z1 + z2) * 0.5, baseY: 0 });
        }
      };

      const buildSegmentedWall = (
        axis: 'x' | 'z',
        fixedCoord: number,
        start: number,
        end: number,
        isSouth: boolean,
      ) => {
        // Collect gaps from doors and barricades on this wall
        const gaps: Array<[number, number]> = [];
        for (const door of WAVES_DOORS) {
          if (axis === 'x' && door.orientation === 'ns' && Math.abs(door.z - fixedCoord) < 1.2) {
            if (door.x >= start && door.x <= end) {
              gaps.push([door.x - door.width * 0.5, door.x + door.width * 0.5]);
            }
          } else if (axis === 'z' && door.orientation === 'ew' && Math.abs(door.x - fixedCoord) < 1.2) {
            if (door.z >= start && door.z <= end) {
              gaps.push([door.z - door.width * 0.5, door.z + door.width * 0.5]);
            }
          }
        }
        // Also check corridor connections on the far end of a corridor
        for (const cor of WAVES_CORRIDORS) {
          if (axis === 'x' && (Math.abs(cor.bounds.minZ - fixedCoord) < 0.8 || Math.abs(cor.bounds.maxZ - fixedCoord) < 0.8)) {
            if (cor.bounds.minX >= start - 0.5 && cor.bounds.maxX <= end + 0.5) {
              gaps.push([cor.bounds.minX, cor.bounds.maxX]);
            }
          } else if (axis === 'z' && (Math.abs(cor.bounds.minX - fixedCoord) < 0.8 || Math.abs(cor.bounds.maxX - fixedCoord) < 0.8)) {
            if (cor.bounds.minZ >= start - 0.5 && cor.bounds.maxZ <= end + 0.5) {
              gaps.push([cor.bounds.minZ, cor.bounds.maxZ]);
            }
          }
        }
        for (const bar of WAVES_BARRICADES) {
          if (bar.roomId !== room.id) continue;
          if (axis === 'x' && Math.abs(bar.z - fixedCoord) < 0.6) {
            gaps.push([bar.x - 1.35, bar.x + 1.35]);
          } else if (axis === 'z' && Math.abs(bar.x - fixedCoord) < 0.6) {
            gaps.push([bar.z - 1.35, bar.z + 1.35]);
          }
        }

        gaps.sort((a, b) => a[0] - b[0]);
        let cursor = start;
        for (const [g0, g1] of gaps) {
          const s0 = Math.max(start, Math.min(end, g0));
          const s1 = Math.max(start, Math.min(end, g1));
          if (s0 > cursor + 0.25) {
            if (axis === 'x') addWallSeg(cursor, fixedCoord, s0, fixedCoord, isSouth);
            else addWallSeg(fixedCoord, cursor, fixedCoord, s0, isSouth);
          }
          cursor = Math.max(cursor, s1);
        }
        if (end > cursor + 0.25) {
          if (axis === 'x') addWallSeg(cursor, fixedCoord, end, fixedCoord, isSouth);
          else addWallSeg(fixedCoord, cursor, fixedCoord, end, isSouth);
        }
      };

      // North, South, West, East walls
      buildSegmentedWall('x', room.bounds.minZ, room.bounds.minX, room.bounds.maxX, false);
      buildSegmentedWall('x', room.bounds.maxZ, room.bounds.minX, room.bounds.maxX, true);
      buildSegmentedWall('z', room.bounds.minX, room.bounds.minZ, room.bounds.maxZ, false);
      buildSegmentedWall('z', room.bounds.maxX, room.bounds.minZ, room.bounds.maxZ, false);

      // Room overhead light
      const pLight = new THREE.PointLight(room.accentColor, 2.4, 36, 1.25);
      pLight.position.set(cx, 4.8, cz);
      this.root.add(pLight);
    }

    // Corridors
    for (const cor of WAVES_CORRIDORS) {
      const w = cor.bounds.maxX - cor.bounds.minX;
      const d = cor.bounds.maxZ - cor.bounds.minZ;
      const cx = (cor.bounds.minX + cor.bounds.maxX) * 0.5;
      const cz = (cor.bounds.minZ + cor.bounds.maxZ) * 0.5;
      const floor = new THREE.Mesh(new THREE.BoxGeometry(w, 0.4, d), floorMat);
      floor.position.set(cx, -0.2, cz);
      floor.receiveShadow = true;
      this.root.add(floor);

      // Side walls along corridor (match the corridor's door orientation!)
      const door = WAVES_DOORS.find((dr) => dr.id === cor.doorId);
      const isNS = door ? door.orientation === 'ns' : d >= w;
      if (isNS) {
        const wL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 3.6, d), wallMat);
        wL.position.set(cor.bounds.minX - 0.15, 1.8, cz);
        const wR = new THREE.Mesh(new THREE.BoxGeometry(0.42, 3.6, d), wallMat);
        wR.position.set(cor.bounds.maxX + 0.15, 1.8, cz);
        this.root.add(wL, wR);
      } else {
        const wN = new THREE.Mesh(new THREE.BoxGeometry(w, 3.6, 0.42), wallMat);
        wN.position.set(cx, 1.8, cor.bounds.minZ - 0.15);
        const wS = new THREE.Mesh(new THREE.BoxGeometry(w, 3.6, 0.42), wallMat);
        wS.position.set(cx, 1.8, cor.bounds.maxZ + 0.15);
        this.root.add(wN, wS);
        this.cutawayWalls.push({ mesh: wS, z: cor.bounds.maxZ + 0.15, baseY: 1.8 });
      }
    }
  }

  private buildBarricades(): void {
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x1e1b2e,
      roughness: 0.4,
      metalness: 0.65,
    });
    const ventVoidMat = new THREE.MeshBasicMaterial({ color: 0x160a2c, side: THREE.BackSide });
    const plankMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      emissive: 0x78350f,
      emissiveIntensity: 0.25,
      roughness: 0.55,
      metalness: 0.2,
    });
    const plankBorderMat = new THREE.MeshBasicMaterial({ color: 0x11151c });

    for (const def of WAVES_BARRICADES) {
      const g = new THREE.Group();
      g.position.set(def.x, 0, def.z);
      // Orient local +Z pointing into the room
      g.rotation.y = Math.atan2(def.inX, def.inZ);

      // Dark outer breach chamber behind the window so enemies emerge from a shadowy space vent
      const chamber = new THREE.Mesh(new THREE.BoxGeometry(3.1, 3.2, 3.2), ventVoidMat);
      chamber.position.set(0, 1.6, -1.7);
      g.add(chamber);

      // Left / Right / Top / Sill heavy frame pillars
      const pillarGeo = new THREE.BoxGeometry(0.32, 3.6, 0.66);
      const pL = new THREE.Mesh(pillarGeo, frameMat);
      pL.position.set(-1.35, 1.8, 0);
      const pR = new THREE.Mesh(pillarGeo, frameMat);
      pR.position.set(1.35, 1.8, 0);
      const header = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.9, 0.66), frameMat);
      header.position.set(0, 3.15, 0);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.65, 0.72), frameMat);
      sill.position.set(0, 0.32, 0);
      g.add(pL, pR, header, sill);

      // Glowing breach status strip above the window
      const glowMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x38bdf8,
        emissiveIntensity: 1.85,
        toneMapped: false,
      });
      const glowBar = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.14, 0.74), glowMat);
      glowBar.position.set(0, 2.75, 0.04);
      g.add(glowBar);

      // 6 removable barricade planks across the window opening
      const boards: THREE.Mesh[] = [];
      for (let i = 0; i < MAX_BARRICADE_BOARDS; i++) {
        const plank = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.22, 0.12), plankMat);
        const y = 0.82 + i * 0.31;
        const tilt = ((i % 2 === 0 ? 1 : -1) * 0.045);
        plank.position.set(0, y, 0.16 + (i % 2) * 0.06);
        plank.rotation.z = tilt;

        // Crisp dark outline trim on plank
        const edge = new THREE.Mesh(new THREE.BoxGeometry(2.54, 0.26, 0.08), plankBorderMat);
        edge.position.z = -0.02;
        plank.add(edge);

        g.add(plank);
        boards.push(plank);
      }

      this.root.add(g);
      this.barricadeVisuals.set(def.id, { id: def.id, group: g, boards, frameGlowMat: glowMat });
    }
  }

  private buildDoors(): void {
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e1836, roughness: 0.4, metalness: 0.7 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x4c3d82, emissive: 0x1e1538, emissiveIntensity: 0.4, roughness: 0.4, metalness: 0.5 });

    for (const def of WAVES_DOORS) {
      const g = new THREE.Group();
      g.position.set(def.x, 0, def.z);
      if (def.orientation === 'ew') {
        g.rotation.y = Math.PI * 0.5;
      }

      // Frame posts + lintel
      const postL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.8, 0.72), frameMat);
      postL.position.set(-2.1, 1.9, 0);
      const postR = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.8, 0.72), frameMat);
      postR.position.set(2.1, 1.9, 0);
      const top = new THREE.Mesh(new THREE.BoxGeometry(4.65, 0.55, 0.76), frameMat);
      top.position.set(0, 3.65, 0);
      g.add(postL, postR, top);

      // Sliding door leaves
      const leftLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.95, 3.35, 0.28), leafMat);
      leftLeaf.position.set(-0.98, 1.68, 0);
      const rightLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.95, 3.35, 0.28), leafMat);
      rightLeaf.position.set(0.98, 1.68, 0);
      g.add(leftLeaf, rightLeaf);

      // Glowing holographic lock barrier
      const barrierMat = new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
      });
      const barrier = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 3.2), barrierMat);
      barrier.position.set(0, 1.65, 0.28);
      g.add(barrier);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.16, 0.42), new THREE.MeshBasicMaterial({ color: 0xfbbf24 }));
      stripe.position.set(0, 3.35, 0.15);
      g.add(stripe);

      // Floating price sign readable on both sides
      const tex = makeCanvasLabel(def.label, `${def.cost} PTS`, '#fbbf24');
      const signMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(2.7, 1.0),
        new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }),
      );
      signMesh.position.set(0, 1.9, 0.44);
      g.add(signMesh);

      this.root.add(g);
      this.doorVisuals.set(def.id, {
        id: def.id,
        group: g,
        leftLeaf,
        rightLeaf,
        barrierMat,
        signMesh,
        openProgress: 0,
        orientation: def.orientation,
      });
    }
  }

  private buildHoloCore(): void {
    const hangar = WAVES_ROOMS.find((r) => r.id === 'hangar');
    if (!hangar?.obstacles) return;
    for (const obs of hangar.obstacles) {
      if (obs.label !== 'HOLO-CORE') continue;
      const g = new THREE.Group();
      g.position.set(obs.x, 0, obs.z);

      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(obs.radius * 0.95, obs.radius * 1.05, 0.8, 16),
        new THREE.MeshStandardMaterial({ color: 0x261d45, roughness: 0.35, metalness: 0.65 }),
      );
      base.position.y = 0.4;
      g.add(base);

      const core = new THREE.Mesh(
        new THREE.CylinderGeometry(0.62, 0.72, 1.35, 16),
        new THREE.MeshStandardMaterial({
          color: 0xa855f7,
          emissive: 0x9333ea,
          emissiveIntensity: 1.1,
          transparent: true,
          opacity: 0.72,
        }),
      );
      core.position.y = 1.15;
      g.add(core);

      for (let i = 0; i < 2; i++) {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(1.45 + i * 0.3, 0.08, 10, 32),
          new THREE.MeshBasicMaterial({ color: i === 0 ? 0x38bdf8 : 0xfde047 }),
        );
        ring.position.y = 1.05 + i * 0.38;
        ring.rotation.x = Math.PI * 0.35 * (i === 0 ? 1 : -1);
        g.add(ring);
        this.holoRings.push(ring);
      }

      this.root.add(g);
    }
  }

  private buildMysteryBox(): void {
    const spot = WAVES_MYSTERY_BOX_SPOTS[0];
    this.boxGroup.position.set(spot.x, 0, spot.z);
    this.boxGroup.rotation.y = spot.rotY;

    // Glowing floor pad under the box
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(1.85, 2.0, 0.14, 24),
      new THREE.MeshStandardMaterial({
        color: 0x1e1338,
        emissive: 0x7c3aed,
        emissiveIntensity: 0.55,
        roughness: 0.35,
      }),
    );
    pad.position.y = 0.07;
    this.boxGroup.add(pad);

    // Chest base
    const chestMat = new THREE.MeshStandardMaterial({
      color: 0x3b1f6e,
      roughness: 0.38,
      metalness: 0.52,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xca8a04,
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.75,
    });

    const body = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.85, 1.15), chestMat);
    body.position.y = 0.56;
    body.castShadow = true;
    this.boxGroup.add(body);

    const trimFront = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.16, 1.22), goldMat);
    trimFront.position.y = 0.96;
    this.boxGroup.add(trimFront);

    // Hinged lid
    this.boxLidPivot.position.set(0, 1.0, -0.58);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.28, 1.18), chestMat);
    lid.position.set(0, 0.14, 0.58);
    const lidTrim = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.09, 1.22), goldMat);
    lidTrim.position.set(0, 0.28, 0.58);
    this.boxLidPivot.add(lid, lidTrim);
    this.boxGroup.add(this.boxLidPivot);

    // Floating Mystery Box sign
    const signTex = makeCanvasLabel('MYSTERY BOX', '? 950 PTS ?', '#fde047', '#1f1147');
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, 0.88),
      new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide }),
    );
    sign.position.set(0, 2.55, 0);
    this.boxGroup.add(sign);

    this.boxGroup.add(this.boxBeam, this.boxHoloOrb, this.boxLight);
    this.root.add(this.boxGroup);
  }


  /** Detail + lighting pass: cover props, wall panels, ceiling light strips, corner fill lights. */
  private buildRoomDetails(): void {
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x5b4a8f, roughness: 0.5, metalness: 0.35 });
    const crateTrimMat = new THREE.MeshStandardMaterial({ color: 0x1a1430, roughness: 0.4, metalness: 0.6 });
    const consoleMat = new THREE.MeshStandardMaterial({ color: 0x2a2348, roughness: 0.4, metalness: 0.55 });
    const tubeMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc, emissive: 0x0ea5e9, emissiveIntensity: 0.55, roughness: 0.2, metalness: 0.2,
      transparent: true, opacity: 0.78,
    });
    const tubeFrameMat = new THREE.MeshStandardMaterial({ color: 0xdbe4f0, roughness: 0.3, metalness: 0.7 });
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 1.3, roughness: 0.25, metalness: 0.3,
      transparent: true, opacity: 0.85,
    });
    const panelMat = new THREE.MeshStandardMaterial({ color: 0x2c2350, roughness: 0.5, metalness: 0.5 });
    
    const crate = (x: number, z: number, r: number, accent: number, stack = true) => {
      const g = new THREE.Group();
      const s = r * 1.35;
      const body = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.8, s), crateMat);
      body.position.y = s * 0.4;
      body.castShadow = true;
      const band = new THREE.Mesh(new THREE.BoxGeometry(s + 0.04, 0.12, s + 0.04), new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.6 }));
      band.position.y = s * 0.45;
      g.add(body, band);
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        const c = new THREE.Mesh(new THREE.BoxGeometry(0.12, s * 0.82, 0.12), crateTrimMat);
        c.position.set(dx * s * 0.5, s * 0.4, dz * s * 0.5);
        g.add(c);
      }
      if (stack) {
        const top = new THREE.Mesh(new THREE.BoxGeometry(s * 0.7, s * 0.55, s * 0.7), crateMat);
        top.position.set(s * 0.08, s * 0.8 + s * 0.275, -s * 0.05);
        top.rotation.y = 0.3;
        top.castShadow = true;
        g.add(top);
      }
      g.position.set(x, 0, z);
      g.rotation.y = ((x * 7 + z * 3) % 1) * 0.6;
      this.root.add(g);
    };

    const consoleProp = (x: number, z: number, accent: number, faceRot: number) => {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.0, 0.8), consoleMat);
      base.position.y = 0.5;
      base.castShadow = true;
      const desk = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.1, 0.9), crateTrimMat);
      desk.position.y = 1.03;
      const screen = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.75, 0.08), new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 1.1 }));
      screen.position.set(0, 1.55, -0.3);
      screen.rotation.x = -0.2;
      const keys = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.04, 0.35), new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.45 }));
      keys.position.set(0, 1.09, 0.15);
      g.add(base, desk, screen, keys);
      g.position.set(x, 0, z);
      g.rotation.y = faceRot;
      this.root.add(g);
    };

    const tube = (x: number, z: number) => {
      const g = new THREE.Group();
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 2.6, 18), tubeMat);
      glass.position.y = 1.55;
      const capT = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.74, 0.25, 18), tubeFrameMat);
      capT.position.y = 2.95;
      const capB = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.86, 0.3, 18), tubeFrameMat);
      capB.position.y = 0.15;
      const figure = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.2, 4, 10), new THREE.MeshStandardMaterial({ color: 0x6ee7b7, emissive: 0x10b981, emissiveIntensity: 0.35 }));
      figure.position.y = 1.5;
      g.add(glass, capT, capB, figure);
      g.position.set(x, 0, z);
      this.root.add(g);
    };

    const medCart = (x: number, z: number) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.9, 0.8), tubeFrameMat);
      body.position.y = 0.6;
      body.castShadow = true;
      const cross1 = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 0.02), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      cross1.position.set(0, 0.65, 0.41);
      const cross2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.5, 0.02), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      cross2.position.set(0, 0.65, 0.41);
      const tray = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.08, 0.86), consoleMat);
      tray.position.y = 1.08;
      g.add(body, cross1, cross2, tray);
      g.position.set(x, 0, z);
      this.root.add(g);
    };

    const reactorCore = (x: number, z: number, r: number) => {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.1, 0.6, 20), consoleMat);
      base.position.y = 0.3;
      const column = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.6, 3.0, 20), coreMat);
      column.position.y = 2.1;
      for (let i = 0; i < 3; i++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.78, 0.09, 8, 28), crateTrimMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 1.1 + i * 0.95;
        g.add(ring);
      }
      const top = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.95, r * 0.8, 0.45, 20), consoleMat);
      top.position.y = 3.8;
      const light = new THREE.PointLight(0xfbbf24, 2.2, 16, 1.4);
      light.position.y = 2.4;
      g.add(base, column, top, light);
      g.position.set(x, 0, z);
      this.root.add(g);
    };

    for (const room of WAVES_ROOMS) {
      const accent = room.accentColor;
      const b = room.bounds;
      const cx = (b.minX + b.maxX) * 0.5;
      const cz = (b.minZ + b.maxZ) * 0.5;
      const w = b.maxX - b.minX;
      const d = b.maxZ - b.minZ;

      for (const obs of room.obstacles ?? []) {
        const label = obs.label ?? '';
        if (label === 'HOLO-CORE') continue;
        if (label === 'CONSOLE') consoleProp(obs.x, obs.z, accent, obs.z > cz ? Math.PI : 0);
        else if (label === 'TUBE') tube(obs.x, obs.z);
        else if (label === 'MED CART') medCart(obs.x, obs.z);
        else if (label === 'REACTOR CORE') reactorCore(obs.x, obs.z, obs.radius);
        else crate(obs.x, obs.z, obs.radius, accent, label === 'CRATES');
      }

      // Wall panel ribs on the north wall for a built-out ship interior (skip door / barricade / corridor openings)
      const openings: Array<[number, number]> = [];
      for (const door of WAVES_DOORS) {
        if (door.orientation === 'ns' && Math.abs(door.z - b.minZ) < 1.2) openings.push([door.x - door.width * 0.5 - 0.4, door.x + door.width * 0.5 + 0.4]);
      }
      for (const cor of WAVES_CORRIDORS) {
        if (Math.abs(cor.bounds.minZ - b.minZ) < 0.8 || Math.abs(cor.bounds.maxZ - b.minZ) < 0.8) openings.push([cor.bounds.minX - 0.4, cor.bounds.maxX + 0.4]);
      }
      for (const bar of WAVES_BARRICADES) {
        if (bar.roomId === room.id && Math.abs(bar.z - b.minZ) < 0.6) openings.push([bar.x - 1.8, bar.x + 1.8]);
      }
      const blocked = (x0: number, x1: number) => openings.some(([a, c]) => x1 > a && x0 < c);
      const ribCount = Math.max(3, Math.floor(w / 3.2));
      for (let i = 1; i < ribCount; i++) {
        const x = b.minX + (w * i) / ribCount;
        if (blocked(x - 0.2, x + 0.2)) continue;
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.3, 0.18), panelMat);
        rib.position.set(x, 1.65, b.minZ + 0.32);
        this.root.add(rib);
      }
      // Recessed wall panels between ribs
      for (let i = 0; i < ribCount; i++) {
        const x = b.minX + (w * (i + 0.5)) / ribCount;
        const half = (w / ribCount - 0.7) * 0.5;
        if (half < 0.3 || blocked(x - half, x + half)) continue;
        const panel = new THREE.Mesh(new THREE.BoxGeometry(half * 2, 1.6, 0.08), panelMat);
        panel.position.set(x, 1.9, b.minZ + 0.28);
        const glow = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.3, half * 2 - 0.4), 0.07, 0.1), new THREE.MeshBasicMaterial({ color: accent }));
        glow.position.set(x, 1.25, b.minZ + 0.33);
        this.root.add(panel, glow);
      }

      // Corner fill lights so the bigger rooms don't fall dark at the edges
      const inset = 3.2;
      for (const [lx, lz] of [[b.minX + inset, b.minZ + inset], [b.maxX - inset, b.maxZ - inset]] as const) {
        const l = new THREE.PointLight(0xe9e2ff, 1.1, 20, 1.4);
        l.position.set(lx, 4.2, lz);
        this.root.add(l);
      }
      // Floor centre emblem
      const emblem = new THREE.Mesh(
        new THREE.RingGeometry(Math.min(w, d) * 0.16, Math.min(w, d) * 0.18, 48),
        new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
      );
      emblem.rotation.x = -Math.PI / 2;
      emblem.position.set(cx, 0.025, cz);
      this.root.add(emblem);
    }
  }

  private loadOptionalShipProps(): void {
    const loader = new GLTFLoader();
    const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || './';
    const placements: Array<{ model: string; x: number; z: number; rotY: number; scale: number }> = [
      { model: 'models/ship_trash_bin.glb', x: WAVES_ORIGIN_X + 9.6, z: WAVES_ORIGIN_Z + 4.2, rotY: 0, scale: 1.0 },
      { model: 'models/ship_crate.glb', x: WAVES_ORIGIN_X + 5.6, z: WAVES_ORIGIN_Z + 8.4, rotY: 0.2, scale: 0.8 },
      { model: 'models/ship_trash_bin.glb', x: WAVES_ORIGIN_X - 8.4, z: WAVES_ORIGIN_Z - 26.5, rotY: 0, scale: 1.0 },
      { model: 'models/ship_console.glb', x: WAVES_ORIGIN_X + 7.8, z: WAVES_ORIGIN_Z - 14.6, rotY: Math.PI, scale: 0.9 },
      { model: 'models/ship_tube.glb', x: WAVES_ORIGIN_X + 3.6, z: WAVES_ORIGIN_Z - 28.4, rotY: 0, scale: 0.9 },
      { model: 'models/ship_trash_bin.glb', x: WAVES_ORIGIN_X + 16.0, z: WAVES_ORIGIN_Z + 8.4, rotY: 0, scale: 1.0 },
      { model: 'models/ship_crate.glb', x: WAVES_ORIGIN_X + 29.4, z: WAVES_ORIGIN_Z - 6.8, rotY: -0.5, scale: 0.8 },
      { model: 'models/ship_crate.glb', x: WAVES_ORIGIN_X - 3.5, z: WAVES_ORIGIN_Z - 61.8, rotY: 0.3, scale: 0.85 },
      { model: 'models/ship_trash_bin.glb', x: WAVES_ORIGIN_X + 24.0, z: WAVES_ORIGIN_Z - 61.8, rotY: 0, scale: 1.0 },
      { model: 'models/ship_crate.glb', x: WAVES_ORIGIN_X + 16.5, z: WAVES_ORIGIN_Z - 35.0, rotY: -0.3, scale: 0.85 },
    ];

    const cache = new Map<string, Promise<THREE.Group>>();
    const loadModel = (rel: string) => {
      let p = cache.get(rel);
      if (!p) {
        p = new Promise((resolve, reject) => {
          loader.load(base + rel, (gltf) => resolve(gltf.scene), undefined, reject);
        });
        cache.set(rel, p);
      }
      return p;
    };

    for (const item of placements) {
      loadModel(item.model)
        .then((proto) => {
          const clone = proto.clone(true);
          clone.position.set(item.x, 0, item.z);
          clone.rotation.y = item.rotY;
          clone.scale.setScalar(item.scale);
          this.root.add(clone);
        })
        .catch(() => {
          // Decorative props are optional; procedural architecture is always visible
        });
    }
  }

  public update(
    dt: number,
    gameTime: number,
    playerPos: { x: number; z: number },
    cameraPos: THREE.Vector3,
    barricades: BarricadeSystem,
    openDoors: ReadonlySet<string>,
    boxState: MysteryBoxState,
  ): void {
    // 1. Follow player light smoothly
    this.roomLight.position.x += (playerPos.x - this.roomLight.position.x) * Math.min(1, dt * 4);
    this.roomLight.position.z += (playerPos.z - this.roomLight.position.z) * Math.min(1, dt * 4);

    // 2. South-wall cutaway so walls between camera and player never block visibility
    for (const cw of this.cutawayWalls) {
      const blocksView = cw.z > playerPos.z + 1.0 && cw.z < cameraPos.z + 2.5;
      const targetY = blocksView ? cw.baseY - 3.9 : cw.baseY;
      cw.mesh.position.y += (targetY - cw.mesh.position.y) * Math.min(1, dt * 11);
      cw.mesh.visible = cw.mesh.position.y > cw.baseY - 3.6;
    }

    // 3. Update barricade planks & glow status
    for (const [id, vis] of this.barricadeVisuals) {
      const rt = barricades.get(id);
      if (!rt) continue;
      for (let i = 0; i < vis.boards.length; i++) {
        vis.boards[i].visible = i < rt.boards;
      }
      const isBroken = rt.boards === 0;
      const isDamaged = rt.boards < MAX_BARRICADE_BOARDS;
      const col = isBroken ? 0xef4444 : isDamaged ? 0xf59e0b : 0x38bdf8;
      vis.frameGlowMat.color.setHex(col);
      vis.frameGlowMat.emissive.setHex(col);
      vis.frameGlowMat.emissiveIntensity = isBroken
        ? 1.5 + Math.sin(gameTime * 10) * 0.6
        : rt.flashTimer > 0
          ? 2.4
          : 0.9;
    }

    // 4. Update buyable doors slide animation
    for (const [id, vis] of this.doorVisuals) {
      const isOpen = openDoors.has(id);
      const target = isOpen ? 1 : 0;
      vis.openProgress += (target - vis.openProgress) * Math.min(1, dt * 7);
      const slide = vis.openProgress * 1.85;
      vis.leftLeaf.position.x = -0.98 - slide;
      vis.rightLeaf.position.x = 0.98 + slide;
      vis.barrierMat.opacity = (1 - vis.openProgress) * (0.26 + Math.sin(gameTime * 4) * 0.08);
      vis.signMesh.visible = vis.openProgress < 0.35;
    }

    // 5. Animate Holo-Core rings
    this.holoRings.forEach((ring, idx) => {
      ring.rotation.z += dt * (idx === 0 ? 1.1 : -0.85);
      ring.rotation.y += dt * 0.5;
    });

    // 6. Animate Mystery Box position, lid, beam, and roulette orb
    this.boxGroup.position.set(boxState.spot.x, 0, boxState.spot.z);
    this.boxGroup.rotation.y = boxState.spot.rotY;

    const isOpen = boxState.phase === 'rolling' || boxState.phase === 'presenting';
    const targetLidRot = isOpen ? -Math.PI * 0.68 : 0;
    this.boxLidPivot.rotation.x += (targetLidRot - this.boxLidPivot.rotation.x) * Math.min(1, dt * 8);

    this.boxBeamMat.opacity = isOpen
      ? 0.42 + Math.sin(gameTime * 14) * 0.12
      : 0.18 + Math.sin(gameTime * 3) * 0.05;

    this.boxHoloOrb.visible = isOpen;
    if (isOpen) {
      this.boxHoloOrb.position.y = 1.45 + Math.sin(gameTime * 6) * 0.14 + (boxState.phase === 'presenting' ? 0.35 : 0);
      this.boxHoloOrb.rotation.y += dt * (boxState.phase === 'rolling' ? 9 : 2.5);
      this.boxHoloMat.color.setHex(boxState.displayedAlly.tintColor);
      this.boxHoloMat.emissive.setHex(boxState.displayedAlly.tintColor);
    }
  }
}
