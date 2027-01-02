import { CONFIG, type EnemyTypeId } from '../config';

export const TILE_SIZE = 4;

export interface Rect2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface WallSegment {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  /** Inward-facing unit normal pointing into walkable space. */
  nx: number;
  nz: number;
}

export interface PropPlacement {
  type: 'crate' | 'console' | 'tube' | 'bin' | 'reactor';
  containerId?: string;
  x: number;
  z: number;
  rotY: number;
  radius: number;
}

export interface SpawnPadDef {
  x: number;
  z: number;
  enemyType: EnemyTypeId;
}

export interface CaptiveSpotDef {
  x: number;
  z: number;
  faceX: number;
  faceZ: number;
}

export interface DoorDef {
  id: string;
  x: number;
  z: number;
  /** 'z' means door blocks movement along Z (spans X); 'x' means blocks X (spans Z). */
  axis: 'z' | 'x';
  isAirlock?: boolean;
  roomId: number;
  role: 'entry' | 'exit';
}

export interface RoomDef {
  id: number;
  index: number; // 0..5
  name: string;
  subtitle: string;
  isOutdoor: boolean;
  bounds: Rect2D;
  triggerBounds: Rect2D;
  checkpointPos: { x: number; z: number; rot: number };
  accentColor: number;
  ambientIntensity: number;
  spawnPads: SpawnPadDef[];
  props: PropPlacement[];
  /** Optional captive NPC anchor read by NPC/dialogue code. */
  captiveSpot?: CaptiveSpotDef;
  entryDoorId?: string;
  exitDoorId?: string;
  /** Waypoints guiding the player from this room to the next room once cleared. */
  guideWaypoints: { x: number; z: number }[];
}

export const SHIP_ROOMS: RoomDef[] = [
  {
    // 28m x 16m = 448 m^2 (was 20m x 12m = 240 m^2, 1.87x)
    id: 1,
    index: 0,
    name: 'CARGO BAY',
    subtitle: 'BOARDING DECK · SECTOR 1',
    isOutdoor: false,
    bounds: { minX: -14, maxX: 14, minZ: 130, maxZ: 146 },
    triggerBounds: { minX: -13.5, maxX: 13.5, minZ: 130.5, maxZ: 145.5 },
    checkpointPos: { x: 0, z: 143.0, rot: Math.PI },
    accentColor: 0x38bdf8,
    ambientIntensity: 1.65,
    spawnPads: [
      { x: -5.6, z: 134.8, enemyType: 'brute' },
      { x: 5.6, z: 134.8, enemyType: 'brute' },
    ],
    props: [
      { type: 'crate', containerId: 'r1_crate_sw1', x: -11.8, z: 143.6, rotY: 0.45, radius: 0.95 },
      { type: 'crate', containerId: 'r1_crate_sw2', x: -11.6, z: 141.2, rotY: 1.35, radius: 0.95 },
      { type: 'crate', containerId: 'r1_crate_se', x: 11.8, z: 143.6, rotY: -0.45, radius: 0.95 },
      { type: 'bin', containerId: 'r1_bin_w', x: -11.8, z: 136.8, rotY: Math.PI * 0.5, radius: 0.62 },
      { type: 'bin', containerId: 'r1_bin_e', x: 11.8, z: 137.4, rotY: -Math.PI * 0.5, radius: 0.62 },
      { type: 'console', x: 11.4, z: 132.4, rotY: -Math.PI * 0.5, radius: 1.05 },
      { type: 'reactor', x: -11.4, z: 132.4, rotY: 0, radius: 1.0 },
    ],
    exitDoorId: 'door_1_exit',
    guideWaypoints: [
      { x: 0, z: 136 },
      { x: 0, z: 130 },
      { x: 0, z: 126 },
      { x: 0, z: 121 },
    ],
  },
  {
    // 20m x 16m = 320 m^2 (was 12m x 12m = 144 m^2, 2.22x)
    id: 2,
    index: 1,
    name: 'SECURITY JUNCTION',
    subtitle: 'CHECKPOINT · SECTOR 2',
    isOutdoor: false,
    bounds: { minX: -10, maxX: 10, minZ: 106, maxZ: 122 },
    triggerBounds: { minX: -9.5, maxX: 9.5, minZ: 106.5, maxZ: 120.2 },
    checkpointPos: { x: 0, z: 125.5, rot: Math.PI },
    accentColor: 0x2dd4bf,
    ambientIntensity: 1.7,
    spawnPads: [
      { x: 0, z: 110.0, enemyType: 'brute' },
      { x: -5.4, z: 113.5, enemyType: 'trickster' },
      { x: 5.4, z: 113.5, enemyType: 'trickster' },
    ],
    props: [
      { type: 'console', x: -6.4, z: 108.2, rotY: 0.35, radius: 1.05 },
      { type: 'console', x: 6.4, z: 108.2, rotY: -0.35, radius: 1.05 },
      { type: 'crate', containerId: 'r2_crate_sw', x: -8.2, z: 119.6, rotY: 0.4, radius: 0.95 },
      { type: 'crate', containerId: 'r2_crate_se', x: 8.2, z: 119.6, rotY: -0.4, radius: 0.95 },
      { type: 'bin', containerId: 'r2_bin_w', x: -8.2, z: 112.4, rotY: Math.PI * 0.5, radius: 0.62 },
      { type: 'bin', containerId: 'r2_bin_e', x: 8.2, z: 111.2, rotY: -Math.PI * 0.5, radius: 0.62 },
    ],
    entryDoorId: 'door_2_entry',
    exitDoorId: 'door_2_exit',
    guideWaypoints: [
      { x: 0, z: 110 },
      { x: 0, z: 106 },
      { x: 0, z: 100 },
      { x: 6, z: 100 },
      { x: 12, z: 100 },
      { x: 12, z: 96 },
      { x: 12, z: 93 },
    ],
  },
  {
    // 20m x 20m = 400 m^2 (was 12m x 16m = 192 m^2, 2.08x)
    id: 3,
    index: 2,
    name: 'ENGINE BAY',
    subtitle: 'REACTOR WING · SECTOR 3',
    isOutdoor: false,
    bounds: { minX: 2, maxX: 22, minZ: 74, maxZ: 94 },
    triggerBounds: { minX: 2.5, maxX: 21.5, minZ: 74.5, maxZ: 92.2 },
    checkpointPos: { x: 12, z: 96.2, rot: Math.PI },
    accentColor: 0xf472b6,
    ambientIntensity: 1.75,
    captiveSpot: { x: 18.2, z: 80.5, faceX: 12.0, faceZ: 84.5 },
    spawnPads: [
      { x: 12.0, z: 79.5, enemyType: 'heavy' },
      { x: 7.4, z: 84.5, enemyType: 'brute' },
    ],
    props: [
      { type: 'tube', x: 4.2, z: 76.6, rotY: 0, radius: 0.85 },
      { type: 'reactor', x: 19.6, z: 76.6, rotY: 0, radius: 1.45 },
      { type: 'tube', x: 4.2, z: 91.6, rotY: 0, radius: 0.85 },
      { type: 'tube', x: 19.8, z: 91.6, rotY: 0, radius: 0.85 },
      { type: 'console', x: 4.0, z: 84.0, rotY: Math.PI * 0.5, radius: 1.05 },
      { type: 'crate', containerId: 'r3_crate_sw', x: 6.4, z: 91.4, rotY: 0.15, radius: 0.95 },
      { type: 'crate', containerId: 'r3_crate_se', x: 17.6, z: 91.4, rotY: -0.15, radius: 0.95 },
      { type: 'bin', containerId: 'r3_bin_w', x: 4.2, z: 80.2, rotY: Math.PI * 0.5, radius: 0.62 },
      { type: 'bin', containerId: 'r3_bin_e', x: 19.6, z: 85.4, rotY: -Math.PI * 0.5, radius: 0.62 },
    ],
    entryDoorId: 'door_3_entry',
    exitDoorId: 'door_3_exit',
    guideWaypoints: [
      { x: 12, z: 78 },
      { x: 12, z: 74 },
      { x: 12, z: 68 },
      { x: 6, z: 68 },
      { x: 0, z: 68 },
      { x: 0, z: 64 },
      { x: 0, z: 61 },
    ],
  },
  {
    // 28m x 16m = 448 m^2 (was 20m x 12m = 240 m^2, 1.87x)
    id: 4,
    index: 3,
    name: 'ARMORY & LAB',
    subtitle: 'WEAPONS DECK · SECTOR 4',
    isOutdoor: false,
    bounds: { minX: -14, maxX: 14, minZ: 46, maxZ: 62 },
    triggerBounds: { minX: -13.5, maxX: 13.5, minZ: 46.5, maxZ: 60.2 },
    checkpointPos: { x: 0, z: 64.2, rot: Math.PI },
    accentColor: 0xa855f7,
    ambientIntensity: 1.75,
    spawnPads: [
      { x: 0, z: 50.5, enemyType: 'heavy' },
      { x: -7.2, z: 54.0, enemyType: 'trickster' },
      { x: 7.2, z: 54.0, enemyType: 'trickster' },
    ],
    props: [
      { type: 'crate', containerId: 'r4_crate_sw', x: -11.8, z: 59.6, rotY: 0.35, radius: 0.95 },
      { type: 'crate', containerId: 'r4_crate_se', x: 11.8, z: 59.6, rotY: -0.35, radius: 0.95 },
      { type: 'bin', containerId: 'r4_bin_w', x: -11.8, z: 54.0, rotY: Math.PI * 0.5, radius: 0.62 },
      { type: 'bin', containerId: 'r4_bin_e', x: 11.8, z: 54.0, rotY: -Math.PI * 0.5, radius: 0.62 },
      { type: 'tube', x: -11.8, z: 48.6, rotY: 0, radius: 0.85 },
      { type: 'tube', x: 11.8, z: 48.6, rotY: 0, radius: 0.85 },
      { type: 'console', x: -6.2, z: 48.2, rotY: 0, radius: 1.05 },
      { type: 'console', x: 6.2, z: 48.2, rotY: 0, radius: 1.05 },
    ],
    entryDoorId: 'door_4_entry',
    exitDoorId: 'door_4_exit',
    guideWaypoints: [
      { x: 0, z: 50 },
      { x: 0, z: 46 },
      { x: 0, z: 42 },
      { x: 0, z: 37 },
    ],
  },
  {
    // 20m x 16m = 320 m^2 (was 12m x 12m = 144 m^2, 2.22x)
    id: 5,
    index: 4,
    name: 'AIRLOCK COMMAND',
    subtitle: 'BRIDGE ANTECHAMBER · SECTOR 5',
    isOutdoor: false,
    bounds: { minX: -10, maxX: 10, minZ: 22, maxZ: 38 },
    triggerBounds: { minX: -9.5, maxX: 9.5, minZ: 22.5, maxZ: 36.2 },
    checkpointPos: { x: 0, z: 40.2, rot: Math.PI },
    accentColor: 0xf59e0b,
    ambientIntensity: 1.75,
    spawnPads: [
      { x: 0, z: 26.2, enemyType: 'heavy' },
      { x: -5.4, z: 30.2, enemyType: 'brute' },
      { x: 5.4, z: 30.2, enemyType: 'trickster' },
    ],
    props: [
      { type: 'console', x: -6.2, z: 24.4, rotY: 0.35, radius: 1.05 },
      { type: 'console', x: 6.2, z: 24.4, rotY: -0.35, radius: 1.05 },
      { type: 'tube', x: -8.2, z: 34.8, rotY: 0, radius: 0.85 },
      { type: 'tube', x: 8.2, z: 34.8, rotY: 0, radius: 0.85 },
      { type: 'crate', containerId: 'r5_crate_sw', x: -8.2, z: 30.2, rotY: Math.PI * 0.5, radius: 0.95 },
      { type: 'crate', containerId: 'r5_crate_se', x: 8.2, z: 30.2, rotY: -Math.PI * 0.5, radius: 0.95 },
      { type: 'bin', containerId: 'r5_bin_w', x: -8.2, z: 25.0, rotY: Math.PI * 0.4, radius: 0.62 },
      { type: 'bin', containerId: 'r5_bin_e', x: 8.2, z: 25.0, rotY: -Math.PI * 0.4, radius: 0.62 },
    ],
    entryDoorId: 'door_5_entry',
    exitDoorId: 'door_airlock',
    guideWaypoints: [
      { x: 0, z: 26 },
      { x: 0, z: 22 },
      { x: 0, z: 16 },
      { x: 0, z: 10 },
    ],
  },
  {
    id: 6,
    index: 5,
    name: 'OUTER HULL DECK',
    subtitle: 'FINAL STAND · ZERO-G EXTERIOR',
    isOutdoor: true,
    bounds: { minX: -15, maxX: 15, minZ: -15, maxZ: 15 },
    triggerBounds: { minX: -14, maxX: 14, minZ: -14, maxZ: 11.8 },
    checkpointPos: { x: 0, z: 18.0, rot: Math.PI },
    accentColor: 0x8b5cf6,
    ambientIntensity: 1.2,
    spawnPads: [
      { x: 0, z: -5.5, enemyType: 'heavy' },
      { x: -5.2, z: -1.8, enemyType: 'brute' },
      { x: 5.2, z: -1.8, enemyType: 'trickster' },
      { x: 0, z: 1.5, enemyType: 'trickster' },
    ],
    props: [],
    entryDoorId: 'door_airlock',
    guideWaypoints: [],
  },
];

export const SHIP_CORRIDORS: Rect2D[] = [
  // Corridor 1 -> 2
  { minX: -2, maxX: 2, minZ: 122, maxZ: 130 },
  // Corridor 2 -> 3 (L-dogleg east from x=0 to x=12)
  { minX: -2, maxX: 2, minZ: 102, maxZ: 106 },
  { minX: -2, maxX: 14, minZ: 98, maxZ: 102 },
  { minX: 10, maxX: 14, minZ: 94, maxZ: 98 },
  // Corridor 3 -> 4 (L-dogleg west from x=12 to x=0)
  { minX: 10, maxX: 14, minZ: 70, maxZ: 74 },
  { minX: -2, maxX: 14, minZ: 66, maxZ: 70 },
  { minX: -2, maxX: 2, minZ: 62, maxZ: 66 },
  // Corridor 4 -> 5
  { minX: -2, maxX: 2, minZ: 38, maxZ: 46 },
  // Airlock Gangway (5 -> Outdoor Platform)
  { minX: -2, maxX: 2, minZ: 14, maxZ: 22 },
];

export const SHIP_DOORS: DoorDef[] = [
  { id: 'door_1_exit', x: 0, z: 130, axis: 'z', roomId: 1, role: 'exit' },
  { id: 'door_2_entry', x: 0, z: 122, axis: 'z', roomId: 2, role: 'entry' },
  { id: 'door_2_exit', x: 0, z: 106, axis: 'z', roomId: 2, role: 'exit' },
  { id: 'door_3_entry', x: 12, z: 94, axis: 'z', roomId: 3, role: 'entry' },
  { id: 'door_3_exit', x: 12, z: 74, axis: 'z', roomId: 3, role: 'exit' },
  { id: 'door_4_entry', x: 0, z: 62, axis: 'z', roomId: 4, role: 'entry' },
  { id: 'door_4_exit', x: 0, z: 46, axis: 'z', roomId: 4, role: 'exit' },
  { id: 'door_5_entry', x: 0, z: 38, axis: 'z', roomId: 5, role: 'entry' },
  { id: 'door_airlock', x: 0, z: 22, axis: 'z', isAirlock: true, roomId: 5, role: 'exit' },
];

export function tileKey(ix: number, iz: number): string {
  return ix + ',' + iz;
}

/** Build the complete 4m tile occupancy set for all indoor rooms & corridors. */
export function buildOccupiedTiles(): Set<string> {
  const occupied = new Set<string>();
  const addRect = (r: Rect2D) => {
    const startIx = Math.round((r.minX + 2) / TILE_SIZE);
    const endIx = Math.round((r.maxX - 2) / TILE_SIZE);
    const startIz = Math.round((r.minZ + 2) / TILE_SIZE);
    const endIz = Math.round((r.maxZ - 2) / TILE_SIZE);
    for (let ix = startIx; ix <= endIx; ix++) {
      for (let iz = startIz; iz <= endIz; iz++) {
        occupied.add(tileKey(ix, iz));
      }
    }
  };

  for (const room of SHIP_ROOMS) {
    if (!room.isOutdoor) addRect(room.bounds);
  }
  for (const c of SHIP_CORRIDORS) {
    addRect(c);
  }
  return occupied;
}

export const OCCUPIED_TILES = buildOccupiedTiles();

export const ALL_SHIP_PROPS: PropPlacement[] = SHIP_ROOMS.flatMap((r) => r.props);

/** Precomputed interior perimeter wall segments with inward unit normals for wall-bounce physics. */
function buildWallSegments(): WallSegment[] {
  const segs: WallSegment[] = [];
  const half = TILE_SIZE * 0.5;
  for (const key of OCCUPIED_TILES) {
    const [ixStr, izStr] = key.split(',');
    const ix = Number(ixStr);
    const iz = Number(izStr);
    const cx = ix * TILE_SIZE;
    const cz = iz * TILE_SIZE;

    // North wall (normal +Z)
    if (!(ix === 0 && iz === 4) && !OCCUPIED_TILES.has(tileKey(ix, iz - 1))) {
      segs.push({ x1: cx - half, z1: cz - half, x2: cx + half, z2: cz - half, nx: 0, nz: 1 });
    }
    // South wall (normal -Z)
    if (!OCCUPIED_TILES.has(tileKey(ix, iz + 1))) {
      segs.push({ x1: cx - half, z1: cz + half, x2: cx + half, z2: cz + half, nx: 0, nz: -1 });
    }
    // East wall (normal -X)
    if (!OCCUPIED_TILES.has(tileKey(ix + 1, iz))) {
      segs.push({ x1: cx + half, z1: cz - half, x2: cx + half, z2: cz + half, nx: -1, nz: 0 });
    }
    // West wall (normal +X)
    if (!OCCUPIED_TILES.has(tileKey(ix - 1, iz))) {
      segs.push({ x1: cx - half, z1: cz - half, x2: cx - half, z2: cz + half, nx: 1, nz: 0 });
    }
  }
  return segs;
}

export const SHIP_WALL_SEGMENTS: readonly WallSegment[] = buildWallSegments();

export function getShipWallSegments(): readonly WallSegment[] {
  return SHIP_WALL_SEGMENTS;
}

export function getRoomById(id: number): RoomDef | null {
  return SHIP_ROOMS.find((r) => r.id === id) ?? null;
}

export function getRoomBounds(roomId: number): Rect2D | null {
  const room = getRoomById(roomId);
  return room ? { ...room.bounds } : null;
}

export function isPointInRect(x: number, z: number, r: Rect2D): boolean {
  return x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;
}

export function getRoomContaining(x: number, z: number): RoomDef | null {
  for (const room of SHIP_ROOMS) {
    if (room.isOutdoor) {
      if (Math.hypot(x, z) <= 15.2 && z < 14.2) return room;
    } else if (isPointInRect(x, z, room.bounds)) {
      return room;
    }
  }
  return null;
}

export const getRoomAt = getRoomContaining;

function pushCircleOutOfAABB(
  pos: { x: number; z: number },
  radius: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): boolean {
  const closestX = Math.max(minX, Math.min(pos.x, maxX));
  const closestZ = Math.max(minZ, Math.min(pos.z, maxZ));
  const dx = pos.x - closestX;
  const dz = pos.z - closestZ;
  const distSq = dx * dx + dz * dz;
  if (distSq >= radius * radius) return false;

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    pos.x += (dx / dist) * push;
    pos.z += (dz / dist) * push;
  } else {
    // Center is inside AABB: push out along shallowest axis
    const dLeft = Math.abs(pos.x - minX);
    const dRight = Math.abs(maxX - pos.x);
    const dTop = Math.abs(pos.z - minZ);
    const dBot = Math.abs(maxZ - pos.z);
    const m = Math.min(dLeft, dRight, dTop, dBot);
    if (m === dLeft) pos.x = minX - radius;
    else if (m === dRight) pos.x = maxX + radius;
    else if (m === dTop) pos.z = minZ - radius;
    else pos.z = maxZ + radius;
  }
  return true;
}

export interface ShipCollisionResult {
  hit: boolean;
  nx: number;
  nz: number;
  hitType: 'none' | 'wall' | 'door' | 'prop';
}

/**
 * Resolve ship collision and also report the aggregate push normal & hit type
 * so knockback/wall-bounce physics can reflect velocity cleanly off walls, doors, and props.
 */
export function resolveShipCollisionWithNormal(
  pos: { x: number; z: number },
  radius: number,
  isDoorBlocking: (doorId: string) => boolean,
): ShipCollisionResult {
  const startX = pos.x;
  const startZ = pos.z;
  let hitType: 'none' | 'wall' | 'door' | 'prop' = 'none';

  // 1. Closed door barriers
  for (const door of SHIP_DOORS) {
    if (!isDoorBlocking(door.id)) continue;
    const hit =
      door.axis === 'z'
        ? pushCircleOutOfAABB(pos, radius, door.x - 2.1, door.x + 2.1, door.z - 0.45, door.z + 0.45)
        : pushCircleOutOfAABB(pos, radius, door.x - 0.45, door.x + 0.45, door.z - 2.1, door.z + 2.1);
    if (hit) hitType = 'door';
  }

  // 2. Outdoor floating platform (z < 14.3): no invisible walls — ring-outs apply!
  if (pos.z >= 14.3) {
    // 3. Indoor ship walls
    const cIx = Math.round(pos.x / TILE_SIZE);
    const cIz = Math.round(pos.z / TILE_SIZE);
    const wallInset = 0.24;

    for (let dix = -1; dix <= 1; dix++) {
      for (let diz = -1; diz <= 1; diz++) {
        const ix = cIx + dix;
        const iz = cIz + diz;
        if (iz <= 3 && ix === 0) continue;
        if (OCCUPIED_TILES.has(tileKey(ix, iz))) continue;

        const cx = ix * TILE_SIZE;
        const cz = iz * TILE_SIZE;
        if (
          pushCircleOutOfAABB(
            pos,
            radius,
            cx - 2 - wallInset,
            cx + 2 + wallInset,
            cz - 2 - wallInset,
            cz + 2 + wallInset,
          )
        ) {
          hitType = 'wall';
        }
      }
    }

    // 4. Solid interior props (crates, bins, consoles, tubes, Rainbow Reactors)
    for (const prop of ALL_SHIP_PROPS) {
      const dx = pos.x - prop.x;
      const dz = pos.z - prop.z;
      const minDist = radius + prop.radius;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq);
        const nx = dist > 1e-5 ? dx / dist : 0;
        const nz = dist > 1e-5 ? dz / dist : 1;
        const overlap = minDist - dist;
        pos.x += nx * overlap;
        pos.z += nz * overlap;
        if (hitType === 'none') hitType = 'prop';
      }
    }
  } else {
    // Outdoor floating platform: solid collision against Space Crystal pylons (no invisible outer walls!)
    for (const obs of CONFIG.arena.obstacles) {
      const dx = pos.x - obs.x;
      const dz = pos.z - obs.z;
      const minDist = radius + obs.radius;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq);
        const nx = dist > 1e-5 ? dx / dist : 0;
        const nz = dist > 1e-5 ? dz / dist : 1;
        const overlap = minDist - dist;
        pos.x += nx * overlap;
        pos.z += nz * overlap;
        if (hitType === 'none') hitType = 'prop';
      }
    }
  }

  const pushX = pos.x - startX;
  const pushZ = pos.z - startZ;
  const pushLen = Math.hypot(pushX, pushZ);
  if (pushLen > 1e-6 && hitType !== 'none') {
    return { hit: true, nx: pushX / pushLen, nz: pushZ / pushLen, hitType };
  }
  return { hit: false, nx: 0, nz: 0, hitType: 'none' };
}

/**
 * Smooth, corner-snag-free collision against ship walls (unoccupied 4m tiles),
 * closed doors, and solid interior props. Automatically yields to open space
 * ring-outs once past the airlock mouth onto the outdoor floating platform!
 */
export function resolveShipCollision(
  pos: { x: number; z: number },
  radius: number,
  isDoorBlocking: (doorId: string) => boolean,
): void {
  resolveShipCollisionWithNormal(pos, radius, isDoorBlocking);
}
