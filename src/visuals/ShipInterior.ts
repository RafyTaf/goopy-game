import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  OCCUPIED_TILES,
  SHIP_DOORS,
  SHIP_ROOMS,
  TILE_SIZE,
  tileKey,
  type RoomDef,
  type SpawnPadDef,
} from '../level/ShipLayout';
import { DoorManager } from '../level/Doors';
import { getDeckTextures, getHullWallTextures } from './ProceduralTextures';
import { buildRainbowReactorCore, buildSlimePuddle, type RainbowReactorHandle } from './RainbowReactorProp';
import { createVolumetricBeam, type VolumetricBeamHandle } from './Atmosphere';

function getBaseUrl(): string {
  return (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || './';
}

interface OccluderFade {
  group: THREE.Object3D;
  materials: THREE.Material[];
  x: number;
  z: number;
  halfWidth: number;
  currentAlpha: number;
}

interface TeleportBeam {
  mesh: THREE.Mesh;
  ring: THREE.Mesh;
  age: number;
  duration: number;
}

interface GuideArrow {
  mesh: THREE.Mesh;
  index: number;
}

export class ShipInterior {
  public readonly root = new THREE.Group();
  public readonly doors = new DoorManager();
  public loaded = false;

  private occluders: OccluderFade[] = [];
  private lastCamZ = 130;
  private teleportBeams: TeleportBeam[] = [];
  private guideArrows: GuideArrow[] = [];
  private guideGroup = new THREE.Group();
  private padCores: THREE.MeshStandardMaterial[] = [];
  private reactors: RainbowReactorHandle[] = [];
  private beams: VolumetricBeamHandle[] = [];

  private roomLight: THREE.PointLight;
  private flankLight: THREE.PointLight;
  private doorLight: THREE.PointLight;
  private pipSpotLight: THREE.PointLight;
  private targetLightColor = new THREE.Color(0x38bdf8);
  private targetFlankColor = new THREE.Color(0xf59e0b);
  private targetLightPos = new THREE.Vector3(0, 5.2, 116);
  private targetFlankPos = new THREE.Vector3(8, 4.2, 114);
  private isEngineBayActive = false;

  private beamGeo = new THREE.CylinderGeometry(0.62, 0.72, 4.4, 14, 1, true);
  private ringGeo = new THREE.RingGeometry(0.45, 0.92, 20);
  private chevronGeo: THREE.BufferGeometry;

  constructor(scene: THREE.Scene) {
    this.root.name = 'ShipInteriorRoot';
    this.root.add(this.guideGroup);
    scene.add(this.root);

    // Curated per-room cinematic light rig (key-accent + contrasting flank + door + captive spotlight)
    this.roomLight = new THREE.PointLight(0x38bdf8, 2.35, 48, 1.25);
    this.roomLight.position.set(0, 5.8, 116);
    this.root.add(this.roomLight);

    this.flankLight = new THREE.PointLight(0xf59e0b, 1.45, 34, 1.35);
    this.flankLight.position.set(7.5, 4.2, 114);
    this.root.add(this.flankLight);

    this.doorLight = new THREE.PointLight(0x34ff88, 1.25, 20, 1.45);
    this.doorLight.position.set(0, 3.2, 110);
    this.root.add(this.doorLight);

    // Dramatic captive spotlight over Pip in Engine Bay (Room 3)
    this.pipSpotLight = new THREE.PointLight(0xffe4b5, 0.0, 16, 1.4);
    this.pipSpotLight.position.set(0, 4.4, 58);
    this.root.add(this.pipSpotLight);

    // Build crisp glowing floor chevron geometry
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.65);
    shape.lineTo(0.62, -0.15);
    shape.lineTo(0.32, -0.45);
    shape.lineTo(0, 0.08);
    shape.lineTo(-0.32, -0.45);
    shape.lineTo(-0.62, -0.15);
    shape.closePath();
    this.chevronGeo = new THREE.ShapeGeometry(shape);
    this.chevronGeo.rotateX(-Math.PI / 2);
    this.chevronGeo.rotateY(Math.PI);

    this.loadAndAssemble();
  }

  private registerOccluder(group: THREE.Object3D, x: number, z: number, halfWidth: number): void {
    const matMap = new Map<THREE.Material, THREE.Material>();
    const materials: THREE.Material[] = [];
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      const cloneMat = (m: THREE.Material): THREE.Material => {
        let cloned = matMap.get(m);
        if (!cloned) {
          cloned = m.clone();
          matMap.set(m, cloned);
          materials.push(cloned);
        }
        return cloned;
      };
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map(cloneMat);
      } else {
        mesh.material = cloneMat(mesh.material);
      }
    });
    this.occluders.push({ group, materials, x, z, halfWidth, currentAlpha: 1 });
  }

  private async loadAndAssemble(): Promise<void> {
    const loader = new GLTFLoader();
    const deckTex = getDeckTextures();
    const hullTex = getHullWallTextures();
    const base = getBaseUrl() + 'models/';
    const names = [
      'ship_floor_tile',
      'ship_wall_panel',
      'ship_wall_window',
      'ship_corner',
      'ship_door_frame',
      'ship_door_leaf',
      'ship_airlock',
      'ship_crate',
      'ship_console',
      'ship_tube',
      'ship_spawn_pad',
    ] as const;

    const loadedMap = new Map<string, THREE.Group>();
    await Promise.all(
      names.map(async (name) => {
        try {
          const gltf = await loader.loadAsync(base + name + '.glb');
          gltf.scene.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              const m = obj as THREE.Mesh;
              m.castShadow = name !== 'ship_floor_tile' && name !== 'ship_spawn_pad';
              m.receiveShadow = true;
              m.frustumCulled = true;
              // Rainbow Reactor palette & selective HDR bloom ONLY on true neon/glow materials
              const mats = Array.isArray(m.material) ? m.material : [m.material];
              for (const mat of mats) {
                const sm = mat as THREE.MeshStandardMaterial;
                if (!sm || !sm.emissive) continue;
                const matName = sm.name || '';
                const eLuma = sm.emissive.r * 0.3 + sm.emissive.g * 0.6 + sm.emissive.b * 0.1;
                const isTrueGlow = eLuma > 0.22 || /Mat_Glow|Mat_Status_Light|PadCore/i.test(matName);
                if (isTrueGlow) {
                  if (matName === 'Mat_Glow_Cyan') {
                    if (name === 'ship_wall_panel') {
                      // Vivid neon magenta vertical strips on solid wall panels (alternating with cyan windows/floors!)
                      sm.color.setHex(0xff5cf4);
                      sm.emissive.setHex(0xe828e0);
                    } else {
                      sm.color.setHex(0x38f2ff);
                      sm.emissive.setHex(0x22d3ee);
                    }
                  } else if (matName === 'Mat_Glow_Magenta') {
                    sm.color.setHex(0xff5cf4);
                    sm.emissive.setHex(0xe828e0);
                  }
                  sm.emissiveIntensity = Math.max(sm.emissiveIntensity || 1.0, 1.75);
                  sm.toneMapped = false;
                } else if (matName === 'Mat_Hull_Dark') {
                  sm.color.setHex(0x1f1438);
                  sm.normalMap = hullTex.normalMap;
                  sm.normalScale = new THREE.Vector2(0.75, 0.75);
                  sm.roughnessMap = hullTex.roughnessMap;
                  sm.roughness = 0.54;
                  sm.metalness = 0.44;
                  sm.envMapIntensity = 1.1;
                } else if (matName === 'Mat_Hull_Mid') {
                  sm.color.setHex(0x382661);
                  sm.normalMap = hullTex.normalMap;
                  sm.normalScale = new THREE.Vector2(0.85, 0.85);
                  sm.roughnessMap = hullTex.roughnessMap;
                  sm.roughness = 0.46;
                  sm.metalness = 0.42;
                  sm.envMapIntensity = 1.15;
                } else if (matName === 'Mat_Hull_Light') {
                  sm.color.setHex(0x523985);
                  sm.normalMap = hullTex.normalMap;
                  sm.normalScale = new THREE.Vector2(0.7, 0.7);
                  sm.roughnessMap = hullTex.roughnessMap;
                  sm.roughness = 0.42;
                  sm.metalness = 0.38;
                  sm.envMapIntensity = 1.2;
                } else if (matName === 'Mat_Deck_Center') {
                  sm.color.setHex(0xd8ccff);
                  sm.map = deckTex.map;
                  sm.normalMap = deckTex.normalMap;
                  sm.normalScale = new THREE.Vector2(1.05, 1.05);
                  sm.roughnessMap = deckTex.roughnessMap;
                  sm.roughness = 0.52;
                  sm.metalness = 0.36;
                  sm.envMapIntensity = 1.15;
                } else if (matName === 'Mat_Deck_Trim') {
                  sm.color.setHex(0x2b1c50);
                  sm.normalMap = deckTex.normalMap;
                  sm.normalScale = new THREE.Vector2(0.8, 0.8);
                  sm.roughness = 0.38;
                  sm.metalness = 0.48;
                  sm.envMapIntensity = 1.25;
                } else if (matName === 'Mat_Hazard_Gold') {
                  sm.color.setHex(0xffbe2e);
                  sm.emissive.setHex(0xf59e0b);
                  sm.emissiveIntensity = 0.45;
                }
              }
            }
          });
          loadedMap.set(name, gltf.scene);
        } catch (err) {
          console.warn('[ShipInterior] Failed to load', name, err);
        }
      }),
    );

    const floorTpl = loadedMap.get('ship_floor_tile');
    const wallTpl = loadedMap.get('ship_wall_panel');
    const winTpl = loadedMap.get('ship_wall_window');
    const cornerTpl = loadedMap.get('ship_corner');
    const doorFrameTpl = loadedMap.get('ship_door_frame');
    const doorLeafTpl = loadedMap.get('ship_door_leaf');
    const airlockTpl = loadedMap.get('ship_airlock');
    const crateTpl = loadedMap.get('ship_crate');
    const consoleTpl = loadedMap.get('ship_console');
    const tubeTpl = loadedMap.get('ship_tube');
    const padTpl = loadedMap.get('ship_spawn_pad');

    // 1. Place modular floor tiles & exterior perimeter walls from OCCUPIED_TILES
    const roomTileSet = new Set<string>();
    for (const room of SHIP_ROOMS) {
      if (room.isOutdoor) continue;
      const startIx = Math.round((room.bounds.minX + 2) / TILE_SIZE);
      const endIx = Math.round((room.bounds.maxX - 2) / TILE_SIZE);
      const startIz = Math.round((room.bounds.minZ + 2) / TILE_SIZE);
      const endIz = Math.round((room.bounds.maxZ - 2) / TILE_SIZE);
      for (let ix = startIx; ix <= endIx; ix++) {
        for (let iz = startIz; iz <= endIz; iz++) {
          roomTileSet.add(tileKey(ix, iz));
        }
      }
    }

    for (const key of OCCUPIED_TILES) {
      const [ixStr, izStr] = key.split(',');
      const ix = Number(ixStr);
      const iz = Number(izStr);
      const cx = ix * TILE_SIZE;
      const cz = iz * TILE_SIZE;

      if (floorTpl) {
        const tile = floorTpl.clone(true);
        tile.position.set(cx, 0, cz);
        this.root.add(tile);
      }

      const isRoomTile = roomTileSet.has(key);
      const neighbors: { dx: number; dz: number; side: 'N' | 'S' | 'E' | 'W'; rotY: number }[] = [
        { dx: 0, dz: -1, side: 'N', rotY: 0 },
        { dx: 0, dz: 1, side: 'S', rotY: Math.PI },
        { dx: 1, dz: 0, side: 'E', rotY: -Math.PI / 2 },
        { dx: -1, dz: 0, side: 'W', rotY: Math.PI / 2 },
      ];

      for (const nb of neighbors) {
        // Leave the north end of the airlock gangway open onto the outdoor space platform!
        if (ix === 0 && iz === 4 && nb.side === 'N') continue;
        if (OCCUPIED_TILES.has(tileKey(ix + nb.dx, iz + nb.dz))) continue;

        // Place viewport windows on alternating room North/East/West walls so space shines in
        const useWindow =
          winTpl &&
          isRoomTile &&
          nb.side !== 'S' &&
          Math.abs(ix + iz) % 2 === 1;
        const tpl = useWindow ? winTpl : wallTpl;
        if (!tpl) continue;

        const wall = tpl.clone(true);
        const wx = cx + nb.dx * 2.0;
        const wz = cz + nb.dz * 2.0;
        wall.position.set(wx, 0, wz);
        wall.rotation.y = nb.rotY;
        this.root.add(wall);

        if (nb.side === 'S') {
          // Permanent low architectural cutaway on near (camera-side) walls so nothing pops or scales
          wall.scale.y = 0.14;
        } else if (nb.side === 'N') {
          // Room north walls stay solid inside the room, and only fade smoothly if they sit between
          // the camera and player in a dogleg corridor behind them
          this.registerOccluder(wall, wx, wz, 2.2);
        }
      }
    }

    // 2. Place corner pillars inside every indoor room
    if (cornerTpl) {
      for (const room of SHIP_ROOMS) {
        if (room.isOutdoor) continue;
        const corners = [
          [room.bounds.minX + 0.35, room.bounds.minZ + 0.35],
          [room.bounds.maxX - 0.35, room.bounds.minZ + 0.35],
          [room.bounds.minX + 0.35, room.bounds.maxZ - 0.35],
          [room.bounds.maxX - 0.35, room.bounds.maxZ - 0.35],
        ];
        for (const [cx, cz] of corners) {
          const c = cornerTpl.clone(true);
          c.position.set(cx, 0, cz);
          this.root.add(c);
          // South corners match the permanent low cutaway on near-side walls
          if (cz > room.bounds.maxZ - 1.0) {
            c.scale.y = 0.14;
          }
        }
      }
    }

    // 3. Place doors & grand airlock with animated leaves + dynamic status lights
    for (const doorDef of SHIP_DOORS) {
      const frameSource = doorDef.isAirlock ? airlockTpl : doorFrameTpl;
      const doorRoot = new THREE.Group();
      doorRoot.position.set(doorDef.x, 0, doorDef.z);
      if (doorDef.axis === 'x') doorRoot.rotation.y = Math.PI / 2;

      const statusMaterials: THREE.MeshStandardMaterial[] = [];
      if (frameSource) {
        const frame = frameSource.clone(true);
        frame.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh && obj.name.startsWith('StatusLight')) {
            const mesh = obj as THREE.Mesh;
            const clonedMat = (mesh.material as THREE.MeshStandardMaterial).clone();
            mesh.material = clonedMat;
            statusMaterials.push(clonedMat);
          }
        });
        doorRoot.add(frame);
      }

      const leftLeaf = doorLeafTpl ? doorLeafTpl.clone(true) : new THREE.Group();
      const rightLeaf = doorLeafTpl ? doorLeafTpl.clone(true) : new THREE.Group();
      if (doorDef.isAirlock) {
        leftLeaf.scale.set(1.12, 1.12, 1.25);
        rightLeaf.scale.set(1.12, 1.12, 1.25);
      }
      rightLeaf.rotation.y = Math.PI;
      doorRoot.add(leftLeaf);
      doorRoot.add(rightLeaf);
      this.root.add(doorRoot);
      // Smoothly fade doorways only when behind the player between camera and player (no vertical squashing)
      this.registerOccluder(doorRoot, doorDef.x, doorDef.z, 2.2);
      // Re-bind statusMaterials to the cloned materials on the door frame
      statusMaterials.length = 0;
      doorRoot.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh && obj.name.startsWith('StatusLight')) {
          const mesh = obj as THREE.Mesh;
          if (!Array.isArray(mesh.material)) {
            statusMaterials.push(mesh.material as THREE.MeshStandardMaterial);
          }
        }
      });

      this.doors.register({
        def: doorDef,
        root: doorRoot,
        leftLeaf,
        rightLeaf,
        statusMaterials,
        openAmount: 0,
        targetOpen: 0,
        state: 'locked',
      });
    }

    // 4. Place interior props & spawn pads
    for (const room of SHIP_ROOMS) {
      for (const prop of room.props) {
        // Animated lootable crates & sci-fi trash bins are rendered by CollectibleManager
        if (prop.type === 'crate' || prop.type === 'bin' || prop.type === 'reactor') continue;
        const tpl = prop.type === 'console' ? consoleTpl : tubeTpl;
        if (!tpl) continue;
        const inst = tpl.clone(true);
        inst.position.set(prop.x, 0, prop.z);
        inst.rotation.y = prop.rotY;
        this.root.add(inst);
      }

      if (padTpl) {
        for (const pad of room.spawnPads) {
          const inst = padTpl.clone(true);
          inst.position.set(pad.x, room.isOutdoor ? 0.02 : 0.0, pad.z);
          inst.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh && obj.name.startsWith('PadCore')) {
              const mesh = obj as THREE.Mesh;
              const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
              mesh.material = mat;
              this.padCores.push(mat);
            }
          });
          this.root.add(inst);
        }
      }
    }

    // 5. Rainbow Reactor Hero Centerpieces & Glossy Goopy Lime-Green Slime Puddles!
    // Hero Rainbow Reactor in Engine Bay (Room 3) tucked cleanly into the back-right (NE) corner behind Pip
    const engineReactor = buildRainbowReactorCore(1.05, true);
    engineReactor.group.position.set(19.6, 0, 76.6);
    this.root.add(engineReactor.group);
    this.reactors.push(engineReactor);

    // Compact secondary Rainbow Reactor column in Room 1 Cargo Bay back-left (NW) corner
    const cargoReactor = buildRainbowReactorCore(0.68, true);
    cargoReactor.group.position.set(-11.4, 0, 132.4);
    this.root.add(cargoReactor.group);
    this.reactors.push(cargoReactor);

    // Glossy goopy lime-green slime puddles leaking near tubes, corners & walls across Rooms 1-5
    const slimeSpots: Array<[number, number, number, number]> = [
      // Room 1 Cargo Bay
      [-10.2, 133.6, 1.55, 0.4],
      [9.8, 134.0, 1.25, 1.9],
      [-7.6, 141.8, 1.15, 2.7],
      // Room 2 Security Junction
      [-7.5, 114.5, 1.35, 1.1],
      [7.8, 119.0, 1.20, 4.2],
      // Room 3 Engine Bay (Pip's room — leaking around the corner reactor & tubes!)
      [18.2, 78.2, 1.35, 0.8],
      [5.5, 78.0, 1.50, 2.2],
      [18.2, 88.8, 1.25, 3.6],
      // Room 4 Armory & Lab
      [-9.8, 50.2, 1.40, 1.4],
      [9.6, 56.5, 1.30, 5.1],
      // Room 5 Airlock Command
      [-7.2, 31.5, 1.30, 0.5],
      [7.4, 34.2, 1.25, 2.9],
    ];
    for (const [sx, sz, rad, rot] of slimeSpots) {
      const puddle = buildSlimePuddle(rad, rot);
      puddle.position.set(sx, 0.018, sz);
      this.root.add(puddle);
    }

    // 6. Soft Fake Volumetric Light Beams (over Rainbow Reactors, Pip's captive spot & key rooms!)
    const beamDefs: Array<{ x: number; z: number; color: number; topR: number; botR: number; h: number; op: number }> = [
      // Room 1 Cargo Bay: cyan overhead shaft + warm golden shaft over mini-reactor
      { x: 0, z: 136, color: 0x22d3ee, topR: 1.1, botR: 3.4, h: 6.4, op: 0.085 },
      { x: -11.4, z: 132.4, color: 0xffd166, topR: 0.9, botR: 2.6, h: 5.8, op: 0.13 },
      // Room 2 Security Junction: magenta overhead shaft
      { x: 0, z: 116, color: 0xf028e8, topR: 1.0, botR: 3.2, h: 6.4, op: 0.085 },
      // Room 3 Engine Bay: dramatic warm spotlight beam over captive Pip + rainbow-gold shaft over hero Reactor!
      { x: 18.2, z: 80.5, color: 0xffe082, topR: 0.7, botR: 2.5, h: 6.0, op: 0.16 },
      { x: 19.6, z: 76.6, color: 0xff66e0, topR: 1.3, botR: 3.6, h: 6.6, op: 0.14 },
      // Room 4 Armory & Lab: violet-lime shaft
      { x: 0, z: 54, color: 0xa855f7, topR: 1.1, botR: 3.4, h: 6.4, op: 0.085 },
      // Room 5 Airlock Command: electric cyan shaft
      { x: 0, z: 32, color: 0x38bdf8, topR: 1.0, botR: 3.0, h: 6.4, op: 0.09 },
    ];
    for (const bd of beamDefs) {
      const b = createVolumetricBeam({
        topRadius: bd.topR,
        bottomRadius: bd.botR,
        height: bd.h,
        color: bd.color,
        opacity: bd.op,
      });
      b.mesh.position.set(bd.x, bd.h * 0.5, bd.z);
      this.root.add(b.mesh);
      this.beams.push(b);
    }

    this.loaded = true;
  }

  public setRoomLighting(room: RoomDef): void {
    this.targetLightColor.setHex(room.accentColor);
    const cx = (room.bounds.minX + room.bounds.maxX) * 0.5;
    const cz = (room.bounds.minZ + room.bounds.maxZ) * 0.5;
    this.targetLightPos.set(cx, 6.2, cz);
    this.roomLight.intensity = room.isOutdoor ? 0.5 : Math.max(2.1, room.ambientIntensity * 1.4);

    // Rainbow Reactor per-room palette: vivid magenta, electric cyan, warm amber & reactor gold
    const keyPalette = [0x22d3ee, 0xf028e8, 0xffd166, 0xa855f7, 0x38bdf8, 0x38bdf8];
    const flankPalette = [0xf028e8, 0x22d3ee, 0xf028e8, 0x84cc16, 0xf59e0b, 0x38bdf8];
    const roomIdx = Math.max(0, SHIP_ROOMS.indexOf(room));
    this.targetLightColor.setHex(keyPalette[roomIdx % keyPalette.length]);
    this.targetFlankColor.setHex(flankPalette[roomIdx % flankPalette.length]);
    this.targetFlankPos.set(cx + (roomIdx % 2 === 0 ? 7.5 : -7.5), 4.4, cz - 2.5);
    this.flankLight.intensity = room.isOutdoor ? 0.0 : 2.15;

    this.isEngineBayActive = roomIdx === 2;
    if (this.isEngineBayActive) {
      this.pipSpotLight.position.set(cx, 4.6, cz - 1.5);
    }
  }

  public setGuideWaypoints(waypoints: { x: number; z: number }[]): void {
    // Clear previous arrows
    while (this.guideGroup.children.length > 0) {
      const child = this.guideGroup.children[0] as THREE.Mesh;
      (child.material as THREE.Material).dispose();
      this.guideGroup.remove(child);
    }
    this.guideArrows = [];
    if (waypoints.length < 2) return;

    // Place glowing chevron arrows every 2.4m along the polyline
    let idx = 0;
    for (let i = 0; i < waypoints.length - 1; i++) {
      const a = waypoints[i];
      const b = waypoints[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      const count = Math.max(1, Math.floor(len / 2.4));
      const rotY = Math.atan2(dx, dz);
      for (let s = 0; s < count; s++) {
        const t = (s + 0.5) / count;
        const mat = new THREE.MeshBasicMaterial({
          color: 0x34ff88,
          transparent: true,
          opacity: 0.78,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const mesh = new THREE.Mesh(this.chevronGeo, mat);
        mesh.position.set(a.x + dx * t, 0.09, a.z + dz * t);
        mesh.rotation.y = rotY;
        this.guideGroup.add(mesh);
        this.guideArrows.push({ mesh, index: idx++ });
      }
    }

    // Move door highlight light toward the first corridor waypoint
    if (waypoints.length >= 2) {
      this.doorLight.position.set(waypoints[1].x, 3.0, waypoints[1].z);
      this.doorLight.intensity = 1.25;
    }
  }

  public triggerTeleportFX(pads: SpawnPadDef[]): void {
    for (const pad of pads) {
      const beamMat = new THREE.MeshBasicMaterial({
        color: 0xe85cff,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const beam = new THREE.Mesh(this.beamGeo, beamMat);
      beam.position.set(pad.x, 2.2, pad.z);
      this.root.add(beam);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x38f5ff,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const ring = new THREE.Mesh(this.ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(pad.x, 0.14, pad.z);
      this.root.add(ring);

      this.teleportBeams.push({ mesh: beam, ring, age: 0, duration: 0.55 });
    }
  }

  public update(
    dt: number,
    time: number,
    playerPos: { x: number; z: number },
    camPos: THREE.Vector3,
  ): void {
    this.doors.update(dt, time);

    // Smooth room lighting follow
    const lightBlend = 1 - Math.exp(-3.5 * dt);
    this.roomLight.color.lerp(this.targetLightColor, lightBlend);
    this.roomLight.position.lerp(this.targetLightPos, lightBlend);
    this.flankLight.color.lerp(this.targetFlankColor, lightBlend);
    this.flankLight.position.lerp(this.targetFlankPos, lightBlend);
    const pipTarget = this.isEngineBayActive ? 2.4 + Math.sin(time * 2.2) * 0.25 : 0.0;
    this.pipSpotLight.intensity += (pipTarget - this.pipSpotLight.intensity) * lightBlend;

    // Smooth opacity-only fade for doorways or room north walls that sit directly on the
    // camera-to-player sightline (e.g. after passing a doorway or in an E-W dogleg corridor).
    // Corridor side walls never move, scale, or fade.
    const camJumped = Math.abs(camPos.z - this.lastCamZ) > 6.0;
    this.lastCamZ = camPos.z;
    const fadeBlend = camJumped ? 1.0 : 1 - Math.exp(-16 * dt);
    for (const occ of this.occluders) {
      const dz = camPos.z - playerPos.z;
      const betweenZ = occ.z > playerPos.z + 0.8 && occ.z < camPos.z - 0.2;
      let blocksSight = false;
      if (betweenZ && dz > 0.1) {
        const t = (occ.z - playerPos.z) / dz;
        const rayX = playerPos.x + (camPos.x - playerPos.x) * t;
        blocksSight = Math.abs(occ.x - rayX) < occ.halfWidth + 1.1;
      }
      const targetAlpha = blocksSight ? 0.0 : 1.0;
      if (Math.abs(occ.currentAlpha - targetAlpha) > 0.002) {
        occ.currentAlpha += (targetAlpha - occ.currentAlpha) * fadeBlend;
        if (Math.abs(occ.currentAlpha - targetAlpha) <= 0.002) occ.currentAlpha = targetAlpha;
        const isOpaque = occ.currentAlpha > 0.98;
        for (const mat of occ.materials) {
          mat.transparent = !isOpaque;
          mat.opacity = occ.currentAlpha;
          mat.depthWrite = isOpaque;
        }
        occ.group.visible = occ.currentAlpha > 0.04;
      }
    }

    for (const r of this.reactors) r.update(time);
    for (const b of this.beams) b.material.uniforms.uTime.value = time;

    // Pulse spawn pad cores subtly
    const padPulse = 1.3 + Math.sin(time * 3.8) * 0.45;
    for (const mat of this.padCores) {
      mat.emissiveIntensity = padPulse;
    }

    // Animate floor guidance arrows in a forward-flowing wave
    for (const ga of this.guideArrows) {
      const wave = 0.45 + 0.55 * Math.sin(time * 6.0 - ga.index * 0.75);
      const mat = ga.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.25 + wave * 0.72;
      const s = 0.88 + wave * 0.22;
      ga.mesh.scale.set(s, 1, s);
    }

    // Animate active teleport-in beams
    for (let i = this.teleportBeams.length - 1; i >= 0; i--) {
      const b = this.teleportBeams[i];
      b.age += dt;
      const t = Math.min(1, b.age / b.duration);
      const fade = 1 - t;
      (b.mesh.material as THREE.MeshBasicMaterial).opacity = fade * 0.75;
      b.mesh.scale.set(1 - t * 0.65, 1 + t * 0.25, 1 - t * 0.65);

      (b.ring.material as THREE.MeshBasicMaterial).opacity = fade * 0.9;
      const rs = 0.7 + t * 1.9;
      b.ring.scale.set(rs, rs, 1);

      if (t >= 1) {
        (b.mesh.material as THREE.Material).dispose();
        (b.ring.material as THREE.Material).dispose();
        this.root.remove(b.mesh);
        this.root.remove(b.ring);
        this.teleportBeams.splice(i, 1);
      }
    }
  }
}
