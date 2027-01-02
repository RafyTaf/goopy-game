import type {
  BarricadeDef,
  MysteryBoxSpotDef,
  PerkStationDef,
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
    bounds: rect(-11.5, 11.5, -10, 10),
    accentColor: 0x38bdf8,
    unlockedByDefault: true,
    unlockedByDoors: [],
    obstacles: [
      { x: wx(-8.6), z: wz(7.4), radius: 1.0, label: 'CRATES' },
      { x: wx(8.6), z: wz(7.4), radius: 0.95, label: 'CONSOLE' },
      { x: wx(-9.0), z: wz(-6.6), radius: 0.85, label: 'CRATE' },
    ],
  },
  {
    id: 'medbay',
    name: 'MED-BAY',
    bounds: rect(-10, 10, -30, -12.8),
    accentColor: 0x34d399,
    unlockedByDefault: false,
    unlockedByDoors: ['door_medbay'],
    obstacles: [
      { x: wx(-7.6), z: wz(-27.6), radius: 0.9, label: 'TUBE' },
      { x: wx(7.6), z: wz(-27.6), radius: 0.9, label: 'TUBE' },
      { x: wx(-7.8), z: wz(-15.6), radius: 0.85, label: 'MED CART' },
    ],
  },
  {
    id: 'reactor',
    name: 'REACTOR BAY',
    bounds: rect(14.2, 31.5, -10, 10),
    accentColor: 0xf59e0b,
    unlockedByDefault: false,
    unlockedByDoors: ['door_reactor', 'door_hangar_e'],
    obstacles: [
      { x: wx(28.8), z: wz(7.6), radius: 1.0, label: 'CRATES' },
      { x: wx(17.0), z: wz(7.6), radius: 0.9, label: 'CONSOLE' },
      { x: wx(23.0), z: wz(-1.5), radius: 1.3, label: 'REACTOR CORE' },
    ],
  },
  {
    id: 'hangar',
    name: 'TRAINING HANGAR',
    bounds: rect(-11.5, 31.5, -64, -32.8),
    accentColor: 0xc084fc,
    unlockedByDefault: false,
    unlockedByDoors: ['door_hangar_w', 'door_hangar_e'],
    obstacles: [
      { x: wx(10), z: wz(-48.1), radius: 2.15, label: 'HOLO-CORE' },
      { x: wx(-8.8), z: wz(-60.8), radius: 0.95, label: 'CONSOLE' },
      { x: wx(28.8), z: wz(-60.8), radius: 0.95, label: 'CONSOLE' },
      { x: wx(-8.8), z: wz(-36.2), radius: 1.0, label: 'CRATES' },
      { x: wx(28.6), z: wz(-36.4), radius: 1.0, label: 'CRATES' },
      { x: wx(21.5), z: wz(-40.5), radius: 0.9, label: 'CRATE' },
    ],
  },
];

export const WAVES_DOORS: readonly WavesDoorDef[] = [
  {
    id: 'door_medbay',
    label: 'MED-BAY AIRLOCK',
    cost: 750,
    x: wx(0),
    z: wz(-10.0),
    orientation: 'ns',
    width: 4.0,
    connectsRooms: ['start', 'medbay'],
  },
  {
    id: 'door_reactor',
    label: 'REACTOR BULKHEAD',
    cost: 750,
    x: wx(11.5),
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
    z: wz(-30.0),
    orientation: 'ns',
    width: 4.0,
    connectsRooms: ['medbay', 'hangar'],
  },
  {
    id: 'door_hangar_e',
    label: 'HANGAR EAST ACCESS',
    cost: 1000,
    x: wx(19.8),
    z: wz(-10.0),
    orientation: 'ns',
    width: 4.0,
    connectsRooms: ['reactor', 'hangar'],
  },
];

export const WAVES_CORRIDORS: readonly WavesCorridorDef[] = [
  { id: 'cor_medbay', bounds: rect(-2.2, 2.2, -13.2, -9.6), doorId: 'door_medbay' },
  { id: 'cor_reactor', bounds: rect(11.1, 14.6, -2.2, 2.2), doorId: 'door_reactor' },
  { id: 'cor_hangar_w', bounds: rect(-2.2, 2.2, -33.2, -29.6), doorId: 'door_hangar_w' },
  { id: 'cor_hangar_e', bounds: rect(17.6, 22.0, -33.2, -9.6), doorId: 'door_hangar_e' },
];

export const WAVES_BARRICADES: readonly BarricadeDef[] = [
  // Holding Deck: 3 vents (west, north-west, north-east)
  {
    id: 'bar_start_w',
    roomId: 'start',
    x: wx(-11.5),
    z: wz(0),
    inX: 1,
    inZ: 0,
    spawnX: wx(-13.9),
    spawnZ: wz(0),
    entryX: wx(-9.7),
    entryZ: wz(0),
  },
  {
    id: 'bar_start_nw',
    roomId: 'start',
    x: wx(-6.8),
    z: wz(-10),
    inX: 0,
    inZ: 1,
    spawnX: wx(-6.8),
    spawnZ: wz(-12.4),
    entryX: wx(-6.8),
    entryZ: wz(-8.2),
  },
  {
    id: 'bar_start_ne',
    roomId: 'start',
    x: wx(6.8),
    z: wz(-10),
    inX: 0,
    inZ: 1,
    spawnX: wx(6.8),
    spawnZ: wz(-12.4),
    entryX: wx(6.8),
    entryZ: wz(-8.2),
  },

  // Med-Bay: 2 vents
  {
    id: 'bar_med_w',
    roomId: 'medbay',
    x: wx(-10),
    z: wz(-21.4),
    inX: 1,
    inZ: 0,
    spawnX: wx(-12.4),
    spawnZ: wz(-21.4),
    entryX: wx(-8.2),
    entryZ: wz(-21.4),
  },
  {
    id: 'bar_med_e',
    roomId: 'medbay',
    x: wx(10),
    z: wz(-21.4),
    inX: -1,
    inZ: 0,
    spawnX: wx(12.4),
    spawnZ: wz(-21.4),
    entryX: wx(8.2),
    entryZ: wz(-21.4),
  },

  // Reactor Bay: 2 vents
  {
    id: 'bar_react_e',
    roomId: 'reactor',
    x: wx(31.5),
    z: wz(0),
    inX: -1,
    inZ: 0,
    spawnX: wx(33.9),
    spawnZ: wz(0),
    entryX: wx(29.7),
    entryZ: wz(0),
  },
  {
    id: 'bar_react_n',
    roomId: 'reactor',
    x: wx(26.9),
    z: wz(-10),
    inX: 0,
    inZ: 1,
    spawnX: wx(26.9),
    spawnZ: wz(-12.4),
    entryX: wx(26.9),
    entryZ: wz(-8.2),
  },

  // Training Hangar: 4 vents
  {
    id: 'bar_han_w',
    roomId: 'hangar',
    x: wx(-11.5),
    z: wz(-48.1),
    inX: 1,
    inZ: 0,
    spawnX: wx(-13.9),
    spawnZ: wz(-48.1),
    entryX: wx(-9.7),
    entryZ: wz(-48.1),
  },
  {
    id: 'bar_han_nw',
    roomId: 'hangar',
    x: wx(-1.4),
    z: wz(-64),
    inX: 0,
    inZ: 1,
    spawnX: wx(-1.4),
    spawnZ: wz(-66.4),
    entryX: wx(-1.4),
    entryZ: wz(-62.2),
  },
  {
    id: 'bar_han_ne',
    roomId: 'hangar',
    x: wx(21.2),
    z: wz(-64),
    inX: 0,
    inZ: 1,
    spawnX: wx(21.2),
    spawnZ: wz(-66.4),
    entryX: wx(21.2),
    entryZ: wz(-62.2),
  },
  {
    id: 'bar_han_e',
    roomId: 'hangar',
    x: wx(31.5),
    z: wz(-48.1),
    inX: -1,
    inZ: 0,
    spawnX: wx(33.9),
    spawnZ: wz(-48.1),
    entryX: wx(29.7),
    entryZ: wz(-48.1),
  },
];


export const WAVES_PERK_STATIONS: readonly PerkStationDef[] = [
  {
    id: 'speed_goop',
    roomId: 'start',
    name: 'SPEED GOOP',
    shortDesc: '+22% Speed & Fast Repair',
    cost: 1250,
    x: wx(8.9),
    z: wz(-7.2),
    rotY: -Math.PI * 0.25,
    colorHex: 0x38bdf8,
    accentCss: '#38bdf8',
    icon: 'speed',
  },
  {
    id: 'jugger',
    roomId: 'medbay',
    name: 'JUGGER-GOOP',
    shortDesc: 'Max HP 160 + Full Heal',
    cost: 1500,
    x: wx(7.8),
    z: wz(-15.8),
    rotY: -Math.PI * 0.5,
    colorHex: 0xf43f5e,
    accentCss: '#fb7185',
    icon: 'heart',
  },
  {
    id: 'power_fists',
    roomId: 'reactor',
    name: 'POWER FISTS',
    shortDesc: '+45% Punch & Counter DMG',
    cost: 1750,
    x: wx(28.5),
    z: wz(-6.8),
    rotY: -Math.PI * 0.35,
    colorHex: 0xfbbf24,
    accentCss: '#fde047',
    icon: 'fist',
  },
];

export const WAVES_MYSTERY_BOX_SPOTS: readonly MysteryBoxSpotDef[] = [
  {
    id: 'box_hangar',
    roomId: 'hangar',
    x: wx(15.6),
    z: wz(-60.1),
    rotY: 0,
  },
  {
    id: 'box_reactor',
    roomId: 'reactor',
    x: wx(26.2),
    z: wz(5.9),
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

/** Returns the room containing (x,z), or the closest Waves room (e.g. when standing in a corridor). */
export function getWavesRoomForCinematic(x: number, z: number): WavesRoomDef {
  const exact = getWavesRoomContaining(x, z);
  if (exact) return exact;
  let best = WAVES_ROOMS[0];
  let bestDistSq = Infinity;
  for (const r of WAVES_ROOMS) {
    const cx = Math.max(r.bounds.minX, Math.min(r.bounds.maxX, x));
    const cz = Math.max(r.bounds.minZ, Math.min(r.bounds.maxZ, z));
    const dSq = (x - cx) * (x - cx) + (z - cz) * (z - cz);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = r;
    }
  }
  return best;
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
    // Use the door's explicit orientation (short wide corridors have width > length, so aspect ratio is wrong!)
    const door = WAVES_DOORS.find((d) => d.id === c.doorId);
    const isNS = door
      ? door.orientation === 'ns'
      : (c.bounds.maxZ - c.bounds.minZ) >= (c.bounds.maxX - c.bounds.minX);
    // Extend longitudinal ends deep enough into both connected rooms to overlap their shrunk rects for any entity radius
    const endOverlap = radius + 0.65;
    walkable.push({
      minX: isNS ? c.bounds.minX + radius : c.bounds.minX - endOverlap,
      maxX: isNS ? c.bounds.maxX - radius : c.bounds.maxX + endOverlap,
      minZ: isNS ? c.bounds.minZ - endOverlap : c.bounds.minZ + radius,
      maxZ: isNS ? c.bounds.maxZ + endOverlap : c.bounds.maxZ - radius,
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

  // Room obstacles (e.g. Training Hangar central holo-core, crates, consoles, tubes, reactor core)
  for (const r of WAVES_ROOMS) {
    if (!r.obstacles || !unlocked.has(r.id)) continue;
    for (const obs of r.obstacles) {
      const dx = pos.x - obs.x;
      const dz = pos.z - obs.z;
      const minD = radius + obs.radius;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD) {
        const d = Math.sqrt(dSq);
        pos.x = obs.x + (d > 1e-5 ? dx / d : 0) * minD;
        pos.z = obs.z + (d > 1e-5 ? dz / d : 1) * minD;
      }
    }
  }

  // Solid Perk Stations
  for (const perk of WAVES_PERK_STATIONS) {
    if (!unlocked.has(perk.roomId)) continue;
    const dx = pos.x - perk.x;
    const dz = pos.z - perk.z;
    const minD = radius + 0.78;
    const dSq = dx * dx + dz * dz;
    if (dSq < minD * minD) {
      const d = Math.sqrt(dSq) || 0.0001;
      pos.x = perk.x + (dx / d) * minD;
      pos.z = perk.z + (dz / d) * minD;
    }
  }

  // Solid Mystery Box crates
  for (const spot of WAVES_MYSTERY_BOX_SPOTS) {
    if (!unlocked.has(spot.roomId)) continue;
    const dx = pos.x - spot.x;
    const dz = pos.z - spot.z;
    const minD = radius + 0.95;
    const dSq = dx * dx + dz * dz;
    if (dSq < minD * minD) {
      const d = Math.sqrt(dSq) || 0.0001;
      pos.x = spot.x + (dx / d) * minD;
      pos.z = spot.z + (dz / d) * minD;
    }
  }
}
