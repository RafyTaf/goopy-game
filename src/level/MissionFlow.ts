import { SHIP_ROOMS, isPointInRect, type RoomDef } from './ShipLayout';

export type MissionScreen = 'title' | 'playing' | 'gameover' | 'victory';

export interface MissionStats {
  elapsedTime: number;
  kills: number;
  perfectParries: number;
  damageTaken: number;
  roomsCleared: number;
  totalRooms: number;
}

export interface MissionCallbacks {
  onScreenChange: (screen: MissionScreen, stats: MissionStats) => void;
  onEnterRoom: (room: RoomDef) => void;
  onClearRoom: (room: RoomDef, isFinalRoom: boolean) => void;
  onSetDoorState: (doorId: string, state: 'locked' | 'open' | 'airlock_ready', instant?: boolean) => void;
  onUpdateGuideWaypoints: (waypoints: { x: number; z: number }[]) => void;
  onMusicState: (state: 'exploration' | 'combat' | 'victory' | 'gameover') => void;
  onStinger: (kind: 'room_clear' | 'door_open' | 'enemy_spawn' | 'airlock_open') => void;
}

export class MissionFlow {
  public screen: MissionScreen = 'title';
  public currentRoomIndex = 0;
  public checkpointRoomIndex = 0;
  public activeRoomIndex: number | null = null;
  public clearedRooms = new Set<number>();

  public elapsedTime = 0;
  public kills = 0;
  public perfectParries = 0;
  public damageTaken = 0;

  private cb: MissionCallbacks;

  constructor(cb: MissionCallbacks) {
    this.cb = cb;
  }

  public getStats(): MissionStats {
    return {
      elapsedTime: this.elapsedTime,
      kills: this.kills,
      perfectParries: this.perfectParries,
      damageTaken: Math.round(this.damageTaken),
      roomsCleared: this.clearedRooms.size,
      totalRooms: SHIP_ROOMS.length,
    };
  }

  public getCurrentRoom(): RoomDef {
    return SHIP_ROOMS[Math.max(0, Math.min(SHIP_ROOMS.length - 1, this.currentRoomIndex))];
  }

  public isInOutdoorZone(playerZ: number): boolean {
    return playerZ < 14.3;
  }

  public showTitle(): void {
    this.screen = 'title';
    this.activeRoomIndex = null;
    this.cb.onUpdateGuideWaypoints([]);
    this.cb.onMusicState('exploration');
    this.cb.onScreenChange('title', this.getStats());
  }

  public startNewMission(): RoomDef {
    this.screen = 'playing';
    this.currentRoomIndex = 0;
    this.checkpointRoomIndex = 0;
    this.activeRoomIndex = null;
    this.clearedRooms.clear();
    this.elapsedTime = 0;
    this.kills = 0;
    this.perfectParries = 0;
    this.damageTaken = 0;

    for (const r of SHIP_ROOMS) {
      if (r.entryDoorId) this.cb.onSetDoorState(r.entryDoorId, 'locked', true);
      if (r.exitDoorId) this.cb.onSetDoorState(r.exitDoorId, 'locked', true);
    }
    this.cb.onUpdateGuideWaypoints([]);
    this.cb.onScreenChange('playing', this.getStats());
    return SHIP_ROOMS[0];
  }

  public retryFromCheckpoint(): RoomDef {
    this.screen = 'playing';
    const room = SHIP_ROOMS[this.checkpointRoomIndex];
    this.currentRoomIndex = room.index;
    this.activeRoomIndex = null;

    // Restore doors up to checkpoint: cleared rooms open, checkpoint entry open, checkpoint exit locked
    for (const r of SHIP_ROOMS) {
      const cleared = this.clearedRooms.has(r.index);
      if (r.exitDoorId) {
        this.cb.onSetDoorState(
          r.exitDoorId,
          cleared ? (r.exitDoorId === 'door_airlock' ? 'airlock_ready' : 'open') : 'locked',
          true,
        );
      }
      if (r.entryDoorId) {
        const prevCleared = r.index > 0 && this.clearedRooms.has(r.index - 1);
        const shouldBeOpen = cleared || prevCleared;
        this.cb.onSetDoorState(
          r.entryDoorId,
          shouldBeOpen ? (r.entryDoorId === 'door_airlock' ? 'airlock_ready' : 'open') : 'locked',
          true,
        );
      }
    }

    const prevRoom = room.index > 0 ? SHIP_ROOMS[room.index - 1] : null;
    this.cb.onUpdateGuideWaypoints(prevRoom ? prevRoom.guideWaypoints : []);
    this.cb.onMusicState('exploration');
    this.cb.onScreenChange('playing', this.getStats());
    return room;
  }

  public update(dt: number, playerX: number, playerZ: number): void {
    if (this.screen !== 'playing') return;
    this.elapsedTime += dt;

    // Check if player walked into the next uncleared room's trigger volume
    if (this.activeRoomIndex === null) {
      for (const room of SHIP_ROOMS) {
        if (this.clearedRooms.has(room.index)) continue;
        // Must clear rooms in order (or enter room 0 immediately)
        if (room.index > 0 && !this.clearedRooms.has(room.index - 1)) continue;

        const inside = room.isOutdoor
          ? Math.hypot(playerX, playerZ) < 13.8 && playerZ < room.triggerBounds.maxZ
          : isPointInRect(playerX, playerZ, room.triggerBounds);

        if (inside) {
          this.beginRoomEncounter(room);
          break;
        }
      }
    }
  }

  public beginRoomEncounter(room: RoomDef): void {
    this.currentRoomIndex = room.index;
    this.checkpointRoomIndex = room.index;
    this.activeRoomIndex = room.index;

    // Lock entry & exit doors during combat
    if (room.entryDoorId) this.cb.onSetDoorState(room.entryDoorId, 'locked', false);
    if (room.exitDoorId) this.cb.onSetDoorState(room.exitDoorId, 'locked', false);

    this.cb.onUpdateGuideWaypoints([]);
    this.cb.onStinger('enemy_spawn');
    this.cb.onMusicState('combat');
    this.cb.onEnterRoom(room);
  }

  public onAllEnemiesDefeated(): void {
    if (this.screen !== 'playing' || this.activeRoomIndex === null) return;
    const room = SHIP_ROOMS[this.activeRoomIndex];
    this.clearedRooms.add(room.index);
    this.activeRoomIndex = null;

    const isFinal = room.index === SHIP_ROOMS.length - 1;
    if (isFinal) {
      this.screen = 'victory';
      this.cb.onClearRoom(room, true);
      this.cb.onStinger('room_clear');
      this.cb.onMusicState('victory');
      this.cb.onScreenChange('victory', this.getStats());
      return;
    }

    // Unlock this room's exit door + next room's entry door
    const nextRoom = SHIP_ROOMS[room.index + 1];
    if (room.exitDoorId) {
      const isAirlock = room.exitDoorId === 'door_airlock';
      this.cb.onSetDoorState(room.exitDoorId, isAirlock ? 'airlock_ready' : 'open', false);
      this.cb.onStinger(isAirlock ? 'airlock_open' : 'door_open');
    } else {
      this.cb.onStinger('room_clear');
    }
    if (nextRoom?.entryDoorId && nextRoom.entryDoorId !== room.exitDoorId) {
      this.cb.onSetDoorState(nextRoom.entryDoorId, 'open', false);
    }

    this.checkpointRoomIndex = nextRoom ? nextRoom.index : room.index;
    this.cb.onUpdateGuideWaypoints(room.guideWaypoints);
    this.cb.onMusicState('exploration');
    this.cb.onClearRoom(room, false);
  }

  public onPlayerDied(): void {
    if (this.screen !== 'playing') return;
    this.screen = 'gameover';
    this.cb.onMusicState('gameover');
    this.cb.onScreenChange('gameover', this.getStats());
  }

  public recordKill(): void {
    this.kills += 1;
  }

  public recordPerfectParry(): void {
    this.perfectParries += 1;
  }

  public recordDamageTaken(amount: number): void {
    this.damageTaken += amount;
  }
}
