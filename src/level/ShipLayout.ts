import type { EnemyTypeId } from '../config';

export const TILE_SIZE = 4;

export interface Rect2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface PropPlacement {
  type: 'crate' | 'console' | 'tube';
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
  entryDoorId?: string;
  exitDoorId?: string;
  /** Waypoints guiding the player from this room to the next room once cleared. */
  guideWaypoints: { x: number; z: number }[];
}

export const SHIP_ROOMS: RoomDef[] = [
  {
    id: 1,
    index: 0,
    name: 'CARGO BAY',
    subtitle: 'BOARDING DECK · SECTOR 1',
    isOutdoor: false,
    bounds: { minX: -10, maxX: 10, minZ: 110, maxZ: 122 },
    triggerBounds: { minX: -9.5, maxX: 9.5, minZ: 110.5, maxZ: 121.5 },
    checkpointPos: { x: 0, z: 119.2, rot: Math.PI },
    accentColor: 0x38bdf8,
    ambientIntensity: 1.5,
    spawnPads: [
      { x: -4.2, z: 113.5, enemyType: 'brute' },
      { x: 4.2, z: 113.5, enemyType: 'brute' },
    ],
    props: [
      { type: 'crate', x: -8.3, z: 120.0, rotY: 0.15, radius: 0.95 },
      { type: 'crate', x: -8.1, z: 118.2, rotY: -0.2, radius: 0.95 },
      { type: 'crate', x: 8.3, z: 120.0, rotY: -0.1, radius: 0.95 },
      { type: 'console', x: 8.1, z: 112.0, rotY: -Math.PI * 0.5, radius: 1.05 },
      { type: 'tube', x: -8.3, z: 112.0, rotY: 0, radius: 0.85 },
    ],
    exitDoorId: 'door_1_exit',
    guideWaypoints: [
      { x: 0, z: 114 },
      { x: 0, z: 110 },
      { x: 0, z: 106 },
      { x: 0, z: 101 },
    ],
  },
  {
    id: 2,
    index: 1,
    name: 'SECURITY JUNCTION',
    subtitle: 'CHECKPOINT · SECTOR 2',
    isOutdoor: false,
    bounds: { minX: -6, maxX: 6, minZ: 90, maxZ: 102 },
    triggerBounds: { minX: -5.5, maxX: 5.5, minZ: 90.5, maxZ: 100.3 },
    checkpointPos: { x: 0, z: 105.5, rot: Math.PI },
    accentColor: 0x2dd4bf,
    ambientIntensity: 1.55,
    spawnPads: [
      { x: 0, z: 93.2, enemyType: 'brute' },
      { x: -3.6, z: 95.5, enemyType: 'trickster' },
      { x: 3.6, z: 95.5, enemyType: 'trickster' },
    ],
    props: [
      { type: 'console', x: -4.4, z: 91.6, rotY: 0.35, radius: 1.05 },
      { type: 'console', x: 4.4, z: 91.6, rotY: -0.35, radius: 1.05 },
    ],
    entryDoorId: 'door_2_entry',
    exitDoorId: 'door_2_exit',
    guideWaypoints: [
      { x: 0, z: 93 },
      { x: 0, z: 88 },
      { x: 0, z: 84 },
      { x: 4, z: 84 },
      { x: 8, z: 84 },
      { x: 8, z: 80 },
      { x: 8, z: 77 },
    ],
  },
  {
    id: 3,
    index: 2,
    name: 'ENGINE BAY',
    subtitle: 'REACTOR WING · SECTOR 3',
    isOutdoor: false,
    bounds: { minX: 2, maxX: 14, minZ: 62, maxZ: 78 },
    triggerBounds: { minX: 2.5, maxX: 13.5, minZ: 62.5, maxZ: 76.2 },
    checkpointPos: { x: 8, z: 80.2, rot: Math.PI },
    accentColor: 0xf472b6,
    ambientIntensity: 1.65,
    spawnPads: [
      { x: 8.0, z: 66.2, enemyType: 'heavy' },
      { x: 4.6, z: 70.0, enemyType: 'brute' },
    ],
    props: [
      { type: 'tube', x: 3.4, z: 64.0, rotY: 0, radius: 0.85 },
      { type: 'tube', x: 12.6, z: 64.0, rotY: 0, radius: 0.85 },
      { type: 'tube', x: 3.4, z: 75.5, rotY: 0, radius: 0.85 },
      { type: 'tube', x: 12.6, z: 75.5, rotY: 0, radius: 0.85 },
    ],
    entryDoorId: 'door_3_entry',
    exitDoorId: 'door_3_exit',
    guideWaypoints: [
      { x: 8, z: 65 },
      { x: 8, z: 60 },
      { x: 8, z: 56 },
      { x: 4, z: 56 },
      { x: 0, z: 56 },
      { x: 0, z: 52 },
      { x: 0, z: 49 },
    ],
  },
  {
    id: 4,
    index: 3,
    name: 'ARMORY & LAB',
    subtitle: 'WEAPONS DECK · SECTOR 4',
    isOutdoor: false,
    bounds: { minX: -10, maxX: 10, minZ: 38, maxZ: 50 },
    triggerBounds: { minX: -9.5, maxX: 9.5, minZ: 38.5, maxZ: 48.2 },
    checkpointPos: { x: 0, z: 52.2, rot: Math.PI },
    accentColor: 0xa855f7,
    ambientIntensity: 1.6,
    spawnPads: [
      { x: 0, z: 41.5, enemyType: 'heavy' },
      { x: -5.5, z: 44.0, enemyType: 'trickster' },
      { x: 5.5, z: 44.0, enemyType: 'trickster' },
    ],
    props: [
      { type: 'crate', x: -8.2, z: 48.0, rotY: 0.1, radius: 0.95 },
      { type: 'crate', x: 8.2, z: 48.0, rotY: -0.15, radius: 0.95 },
      { type: 'tube', x: -8.2, z: 40.0, rotY: 0, radius: 0.85 },
      { type: 'tube', x: 8.2, z: 40.0, rotY: 0, radius: 0.85 },
      { type: 'console', x: -4.8, z: 39.6, rotY: 0, radius: 1.05 },
      { type: 'console', x: 4.8, z: 39.6, rotY: 0, radius: 1.05 },
    ],
    entryDoorId: 'door_4_entry',
    exitDoorId: 'door_4_exit',
    guideWaypoints: [
      { x: 0, z: 41 },
      { x: 0, z: 36 },
      { x: 0, z: 33 },
    ],
  },
  {
    id: 5,
    index: 4,
    name: 'AIRLOCK COMMAND',
    subtitle: 'BRIDGE ANTECHAMBER · SECTOR 5',
    isOutdoor: false,
    bounds: { minX: -6, maxX: 6, minZ: 22, maxZ: 34 },
    triggerBounds: { minX: -5.5, maxX: 5.5, minZ: 22.5, maxZ: 32.3 },
    checkpointPos: { x: 0, z: 36.0, rot: Math.PI },
    accentColor: 0xf59e0b,
    ambientIntensity: 1.65,
    spawnPads: [
      { x: 0, z: 25.0, enemyType: 'heavy' },
      { x: -3.6, z: 27.6, enemyType: 'brute' },
      { x: 3.6, z: 27.6, enemyType: 'trickster' },
    ],
    props: [
      { type: 'console', x: -4.3, z: 23.6, rotY: 0.4, radius: 1.05 },
      { type: 'console', x: 4.3, z: 23.6, rotY: -0.4, radius: 1.05 },
    ],
    entryDoorId: 'door_5_entry',
    exitDoorId: 'door_airlock',
    guideWaypoints: [
      { x: 0, z: 25 },
      { x: 0, z: 21 },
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
  { minX: -2, maxX: 2, minZ: 102, maxZ: 110 },
  // Corridor 2 -> 3 (L-dogleg east)
  { minX: -2, maxX: 2, minZ: 86, maxZ: 90 },
  { minX: -2, maxX: 10, minZ: 82, maxZ: 86 },
  { minX: 6, maxX: 10, minZ: 78, maxZ: 82 },
  // Corridor 3 -> 4 (L-dogleg west)
  { minX: 6, maxX: 10, minZ: 58, maxZ: 62 },
  { minX: -2, maxX: 10, minZ: 54, maxZ: 58 },
  { minX: -2, maxX: 2, minZ: 50, maxZ: 54 },
  // Corridor 4 -> 5
  { minX: -2, maxX: 2, minZ: 34, maxZ: 38 },
  // Airlock Gangway (5 -> Outdoor Platform)
  { minX: -2, maxX: 2, minZ: 14, maxZ: 22 },
];

export const SHIP_DOORS: DoorDef[] = [
  { id: 'door_1_exit', x: 0, z: 110, axis: 'z', roomId: 1, role: 'exit' },
  { id: 'door_2_entry', x: 0, z: 102, axis: 'z', roomId: 2, role: 'entry' },
  { id: 'door_2_exit', x: 0, z: 90, axis: 'z', roomId: 2, role: 'exit' },
  { id: 'door_3_entry', x: 8, z: 78, axis: 'z', roomId: 3, role: 'entry' },
  { id: 'door_3_exit', x: 8, z: 62, axis: 'z', roomId: 3, role: 'exit' },
  { id: 'door_4_entry', x: 0, z: 50, axis: 'z', roomId: 4, role: 'entry' },
  { id: 'door_4_exit', x: 0, z: 38, axis: 'z', roomId: 4, role: 'exit' },
  { id: 'door_5_entry', x: 0, z: 34, axis: 'z', roomId: 5, role: 'entry' },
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

function pushCircleOutOfAABB(
  pos: { x: number; z: number },
  radius: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): void {
  const closestX = Math.max(minX, Math.min(pos.x, maxX));
  const closestZ = Math.max(minZ, Math.min(pos.z, maxZ));
  const dx = pos.x - closestX;
  const dz = pos.z - closestZ;
  const distSq = dx * dx + dz * dz;
  if (distSq >= radius * radius) return;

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
  // 1. Closed door barriers (always enforced, even from the outdoor side so you can't clip back through a sealed airlock)
  for (const door of SHIP_DOORS) {
    if (!isDoorBlocking(door.id)) continue;
    if (door.axis === 'z') {
      pushCircleOutOfAABB(pos, radius, door.x - 2.1, door.x + 2.1, door.z - 0.45, door.z + 0.45);
    } else {
      pushCircleOutOfAABB(pos, radius, door.x - 0.45, door.x + 0.45, door.z - 2.1, door.z + 2.1);
    }
  }

  // 2. If on the outdoor floating platform (z < 14.3), no invisible walls — ring-outs apply!
  if (pos.z < 14.3) {
    return;
  }

  // 3. Indoor ship walls: any unoccupied 4m grid tile in the 3x3 neighborhood is a solid wall AABB
  const cIx = Math.round(pos.x / TILE_SIZE);
  const cIz = Math.round(pos.z / TILE_SIZE);
  const wallInset = 0.24; // slight thickness for bulkhead trim

  for (let dix = -1; dix <= 1; dix++) {
    for (let diz = -1; diz <= 1; diz++) {
      const ix = cIx + dix;
      const iz = cIz + diz;
      // Don't treat the open outdoor space north of the airlock gangway (iz <= 3) as a solid wall
      if (iz <= 3 && ix === 0) continue;
      if (OCCUPIED_TILES.has(tileKey(ix, iz))) continue;

      const cx = ix * TILE_SIZE;
      const cz = iz * TILE_SIZE;
      pushCircleOutOfAABB(
        pos,
        radius,
        cx - 2 - wallInset,
        cx + 2 + wallInset,
        cz - 2 - wallInset,
        cz + 2 + wallInset,
      );
    }
  }

  // 4. Solid interior props (crates, consoles, containment tubes)
  for (const prop of ALL_SHIP_PROPS) {
    const dx = pos.x - prop.x;
    const dz = pos.z - prop.z;
    const minDist = radius + prop.radius;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq) || 0.0001;
      const overlap = minDist - dist;
      pos.x += (dx / dist) * overlap;
      pos.z += (dz / dist) * overlap;
    }
  }
}
