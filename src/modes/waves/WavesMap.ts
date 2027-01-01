import type {
  BarricadeDef,
  MysteryBoxSpotDef,
  RectBounds,
  WavesCorridorDef,
  WavesDoorDef,
  WavesRoomDef,
  WavesRoomId,
} from './types';

/** World offset so Waves mode never overlaps the Story Mission ship or outdoor platform. */
export const WAVES_ORIGIN_X = 220;
export const WAVES_ORIGIN_Z = 0;

function wx(lx: number): number {
  return WAVES_ORIGIN_X + lx;
}
function wz(lz: number): number {
  return WAVES_ORIGIN_Z + lz;
}
function rect(minX: number, maxX: number, minZ: number, maxZ: number): RectBounds {
  return { minX: wx(minX), maxX: wx(maxX), minZ: wz(minZ), maxZ: wz(maxZ) };
}

export const WAVES_PLAYER_START = {
  x: wx(0),
  z: wz(1.5),
  rot: Math.PI,
};

export const WAVES_ROOMS: readonly WavesRoomDef[] = [
  {
    id: 'start',
    name: 'HOLDING DECK',
    bounds: rect(-8, 8, -7, 7),
    accentColor: 0x38bdf8,
    unlockedByDefault: true,
    unlockedByDoors: [],
  },
  {
    id: 'medbay',
    name: 'MED-BAY',
    bounds: rect(-7, 7, -21, -9),
    accentColor: 0x34d399,
    unlockedByDefault: false,
    unlockedByDoors: ['door_medbay'],
  },
  {
    id: 'reactor',
    name: 'REACTOR BAY',
    bounds: rect(10, 22, -7, 7),
    accentColor: 0xf59e0b,
    unlockedByDefault: false,
    unlockedByDoors: ['door_reactor', 'door_hangar_e'],
  },
  {
    id: 'hangar',
    name: 'TRAINING HANGAR',
    bounds: rect(-8, 22, -45, -23),
    accentColor: 0xc084fc,
    unlockedByDefault: false,
    unlockedByDoors: ['door_hangar_w', 'door_hangar_e'],
    obstacles: [
      { x: wx(7), z: wz(-34), radius: 2.15, label: 'HOLO-CORE' },
    ],
  },
];

export const WAVES_DOORS: readonly WavesDoorDef[] = [
  {
    id: 'door_medbay',
    label: 'MED-BAY AIRLOCK',
    cost: 750,
    x: wx(0),
    z: wz(-7.0),
    orientation: 'ns',
    width: 4.0,
    connectsRooms: ['start', 'medbay'],
  },
  {
    id: 'door_reactor',
    label: 'REACTOR BULKHEAD',
    cost: 750,
    x: wx(8.0),
    z: wz(0),
    orientation: 'ew',
    width: 4.0,
    connectsRooms: ['start', 'reactor'],
  },
  {
    id: 'door_hangar_w',
    label: 'TRAINING HANGAR',
    cost: 1000,
    x: wx(0),
    z: wz(-21.0),
    orientation: 'ns',
    width: 4.0,
    connectsRooms: ['medbay', 'hangar'],
  },
  {
    id: 'door_hangar_e',
    label: 'HANGAR EAST ACCESS',
    cost: 1000,
    x: wx(14),
    z: wz(-7.0),
    orientation: 'ns',
    width: 4.0,
    connectsRooms: ['reactor', 'hangar'],
  },
];

export const WAVES_CORRIDORS: readonly WavesCorridorDef[] = [
  { id: 'cor_medbay', bounds: rect(-2.2, 2.2, -9.4, -6.6), doorId: 'door_medbay' },
  { id: 'cor_reactor', bounds: rect(7.6, 10.4, -2.2, 2.2), doorId: 'door_reactor' },
  { id: 'cor_hangar_w', bounds: rect(-2.2, 2.2, -23.4, -20.6), doorId: 'door_hangar_w' },
  { id: 'cor_hangar_e', bounds: rect(11.8, 16.2, -23.4, -6.6), doorId: 'door_hangar_e' },
];

export const WAVES_BARRICADES: readonly BarricadeDef[] = [
  // Room 0: Holding Deck (3 vents on West & North walls so all are clearly visible from 25° camera)
  {
    id: 'bar_start_w',
    roomId: 'start',
    x: wx(-8),
    z: wz(0),
    inX: 1,
    inZ: 0,
    spawnX: wx(-10.4),
    spawnZ: wz(0),
    entryX: wx(-6.2),
    entryZ: wz(0),
  },
  {
    id: 'bar_start_nw',
    roomId: 'start',
    x: wx(-4.8),
    z: wz(-7),
    inX: 0,
    inZ: 1,
    spawnX: wx(-4.8),
    spawnZ: wz(-9.4),
    entryX: wx(-4.8),
    entryZ: wz(-5.2),
  },
  {
    id: 'bar_start_ne',
    roomId: 'start',
    x: wx(4.8),
    z: wz(-7),
    inX: 0,
    inZ: 1,
    spawnX: wx(4.8),
    spawnZ: wz(-9.4),
    entryX: wx(4.8),
    entryZ: wz(-5.2),
  },

  // Room 1: Med-Bay (2 vents)
  {
    id: 'bar_med_w',
    roomId: 'medbay',
    x: wx(-7),
    z: wz(-15),
    inX: 1,
    inZ: 0,
    spawnX: wx(-9.4),
    spawnZ: wz(-15),
    entryX: wx(-5.2),
    entryZ: wz(-15),
  },
  {
    id: 'bar_med_e',
    roomId: 'medbay',
    x: wx(7),
    z: wz(-15),
    inX: -1,
    inZ: 0,
    spawnX: wx(9.4),
    spawnZ: wz(-15),
    entryX: wx(5.2),
    entryZ: wz(-15),
  },

  // Room 2: Reactor Bay (2 vents)
  {
    id: 'bar_react_e',
    roomId: 'reactor',
    x: wx(22),
    z: wz(0),
    inX: -1,
    inZ: 0,
    spawnX: wx(24.4),
    spawnZ: wz(0),
    entryX: wx(20.2),
    entryZ: wz(0),
  },
  {
    id: 'bar_react_n',
    roomId: 'reactor',
    x: wx(19),
    z: wz(-7),
    inX: 0,
    inZ: 1,
    spawnX: wx(19),
    spawnZ: wz(-9.4),
    entryX: wx(19),
    entryZ: wz(-5.2),
  },

  // Room 3: Training Hangar (4 vents around the big training arena)
  {
    id: 'bar_han_w',
    roomId: 'hangar',
    x: wx(-8),
    z: wz(-34),
    inX: 1,
    inZ: 0,
    spawnX: wx(-10.4),
    spawnZ: wz(-34),
    entryX: wx(-6.2),
    entryZ: wz(-34),
  },
  {
    id: 'bar_han_nw',
    roomId: 'hangar',
    x: wx(-1),
    z: wz(-45),
    inX: 0,
    inZ: 1,
    spawnX: wx(-1),
    spawnZ: wz(-47.4),
    entryX: wx(-1),
    entryZ: wz(-43.2),
  },
  {
    id: 'bar_han_ne',
    roomId: 'hangar',
    x: wx(15),
    z: wz(-45),
    inX: 0,
    inZ: 1,
    spawnX: wx(15),
    spawnZ: wz(-47.4),
    entryX: wx(15),
    entryZ: wz(-43.2),
  },
  {
    id: 'bar_han_e',
    roomId: 'hangar',
    x: wx(22),
    z: wz(-34),
    inX: -1,
    inZ: 0,
    spawnX: wx(24.4),
    spawnZ: wz(-34),
    entryX: wx(20.2),
    entryZ: wz(-34),
  },
];

export const WAVES_MYSTERY_BOX_SPOTS: readonly MysteryBoxSpotDef[] = [
  {
    id: 'box_hangar',
    roomId: 'hangar',
    x: wx(11.0),
    z: wz(-42.5),
    rotY: 0,
  },
  {
    id: 'box_reactor',
    roomId: 'reactor',
    x: wx(18.5),
    z: wz(4.2),
    rotY: -Math.PI * 0.5,
  },
];

export function getWavesRoomContaining(x: number, z: number): WavesRoomDef | null {
  for (const r of WAVES_ROOMS) {
    if (x >= r.bounds.minX && x <= r.bounds.maxX && z >= r.bounds.minZ && z <= r.bounds.maxZ) {
      return r;
    }
  }
  return null;
}

export function getUnlockedWavesRooms(openDoors: ReadonlySet<string>): Set<WavesRoomId> {
  const unlocked = new Set<WavesRoomId>(['start']);
  // Propagate connectivity through open doors
  let changed = true;
  while (changed) {
    changed = false;
    for (const d of WAVES_DOORS) {
      if (!openDoors.has(d.id)) continue;
      const [a, b] = d.connectsRooms;
      if (unlocked.has(a) && !unlocked.has(b)) {
        unlocked.add(b);
        changed = true;
      } else if (unlocked.has(b) && !unlocked.has(a)) {
        unlocked.add(a);
        changed = true;
      }
    }
  }
  return unlocked;
}

/**
 * Resolves circle collision against all unlocked rooms, open corridors, and room obstacles.
 * Works by clamping any point outside the union of walkable rectangles onto the nearest walkable rect.
 */
export function resolveWavesCollision(
  pos: { x: number; z: number },
  radius: number,
  openDoors: ReadonlySet<string>,
): void {
  const unlocked = getUnlockedWavesRooms(openDoors);
  const walkable: RectBounds[] = [];

  for (const r of WAVES_ROOMS) {
    if (!unlocked.has(r.id)) continue;
    walkable.push({
      minX: r.bounds.minX + radius,
      maxX: r.bounds.maxX - radius,
      minZ: r.bounds.minZ + radius,
      maxZ: r.bounds.maxZ - radius,
    });
  }

  for (const c of WAVES_CORRIDORS) {
    if (!openDoors.has(c.doorId)) continue;
    // Shrink only perpendicular to corridor direction so transitions are seamless
    const isNS = (c.bounds.maxZ - c.bounds.minZ) >= (c.bounds.maxX - c.bounds.minX);
    walkable.push({
      minX: isNS ? c.bounds.minX + radius : c.bounds.minX - 0.2,
      maxX: isNS ? c.bounds.maxX - radius : c.bounds.maxX + 0.2,
      minZ: isNS ? c.bounds.minZ - 0.2 : c.bounds.minZ + radius,
      maxZ: isNS ? c.bounds.maxZ + 0.2 : c.bounds.maxZ - radius,
    });
  }

  // If already inside at least one walkable rect, no wall clamp needed
  let inside = false;
  for (const r of walkable) {
    if (pos.x >= r.minX && pos.x <= r.maxX && pos.z >= r.minZ && pos.z <= r.maxZ) {
      inside = true;
      break;
    }
  }

  if (!inside && walkable.length > 0) {
    let bestDistSq = Infinity;
    let bestX = pos.x;
    let bestZ = pos.z;
    for (const r of walkable) {
      const cx = Math.max(r.minX, Math.min(r.maxX, pos.x));
      const cz = Math.max(r.minZ, Math.min(r.maxZ, pos.z));
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestX = cx;
        bestZ = cz;
      }
    }
    pos.x = bestX;
    pos.z = bestZ;
  }

  // Room obstacles (e.g. Training Hangar central holo-core)
  for (const r of WAVES_ROOMS) {
    if (!r.obstacles || !unlocked.has(r.id)) continue;
    for (const obs of r.obstacles) {
      const dx = pos.x - obs.x;
      const dz = pos.z - obs.z;
      const minD = radius + obs.radius;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD) {
        const d = Math.sqrt(dSq) || 0.0001;
        pos.x = obs.x + (dx / d) * minD;
        pos.z = obs.z + (dz / d) * minD;
      }
    }
  }
}
