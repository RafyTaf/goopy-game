import * as THREE from 'three';
import type { EnemyTypeId } from '../../config';
import type { EnemyAI } from '../../combat/EnemyAI';
import type { EffectsManager } from '../../visuals/Effects';
import { PointsEconomy } from './PointsEconomy';
import { WavesAudio } from './WavesAudio';
import { BarricadeSystem, MAX_BARRICADE_BOARDS } from './BarricadeSystem';
import { InteractableSystem } from './InteractableSystem';
import { AllyFighter, type AllyTargetEnemy } from './AllyAI';
import { MAX_ACTIVE_ALLIES, MysteryBoxSystem } from './MysteryBoxSystem';
import { WavesVisuals } from './WavesVisuals';
import { WavesHUD } from './WavesHUD';
import {
  WAVES_BARRICADES,
  WAVES_DOORS,
  WAVES_PERK_STATIONS,
  WAVES_PLAYER_START,
  getUnlockedWavesRooms,
  getWavesRoomContaining,
  resolveWavesCollision,
} from './WavesMap';
import type { AllyArchetypeDef, PerkId, PowerupDrop, PowerupKind, WavesEnemyMeta, WavesScreen, WavesStats } from './types';

const BEST_ROUND_STORAGE_KEY = 'goopy_waves_best_round';

export interface WavesEnemyHandle {
  id: number;
  ai: EnemyAI;
  triggerHitFlash(): void;
}

export interface WavesHostCallbacks {
  spawnEnemy: (archetype: EnemyTypeId, x: number, z: number, hpMult: number) => WavesEnemyHandle;
  getEnemies: () => readonly WavesEnemyHandle[];
  clearAllEnemies: () => void;
  placePlayer: (pos: { x: number; z: number; rot: number }) => void;
  healPlayer: (amount: number) => void;
  damageEnemyFromAlly: (enemyId: number, dmg: number, dirX: number, dirZ: number) => void;
  showCallout: (text: string, color: string, big?: boolean) => void;
  playMusic: (state: 'exploration' | 'combat' | 'gameover') => void;
  playWaveSound?: (kind: 'start' | 'clear') => boolean;
  onScreenChange: (screen: WavesScreen) => void;
}

export class WavesMode {
  public screen: WavesScreen = 'inactive';
  public round = 1;
  public bestRound = 0;

  public readonly points = new PointsEconomy();
  public readonly audio = new WavesAudio();
  public readonly barricades = new BarricadeSystem();
  public readonly interactables = new InteractableSystem();
  public readonly mysteryBox = new MysteryBoxSystem();
  public readonly visuals: WavesVisuals;
  public readonly hud: WavesHUD;

  public readonly openDoors = new Set<string>();
  public readonly ownedPerks = new Set<PerkId>();
  public readonly powerups: PowerupDrop[] = [];
  public doublePointsTimer = 0;
  public instaKoTimer = 0;
  private nextPowerupId = 1;
  public readonly allies: AllyFighter[] = [];
  private nextAllyId = 1;

  private scene: THREE.Scene;
  private effects: EffectsManager;
  private host: WavesHostCallbacks;

  private enemyMeta = new Map<number, WavesEnemyMeta>();
  private roundPhase: 'intro' | 'fighting' | 'break' = 'intro';
  private phaseTimer = 0;
  private remainingToSpawn = 0;
  private spawnCooldown = 0;
  private kills = 0;
  private alliesRolled = 0;
  private doorsOpened = 0;

  constructor(scene: THREE.Scene, effects: EffectsManager, host: WavesHostCallbacks) {
    this.scene = scene;
    this.effects = effects;
    this.host = host;

    this.bestRound = this.loadBestRound();
    this.visuals = new WavesVisuals(scene);
    this.hud = new WavesHUD();
    this.interactables.bindControls(this.hud.getTouchInteractButton());

    this.points.onPopup((popup) => {
      this.hud.spawnPointsPopup(popup);
      if (popup.amount > 0) {
        this.audio.playPointsGain(popup.amount >= 60);
      }
    });
  }

  public isActive(): boolean {
    return this.screen !== 'inactive';
  }

  public getBestRound(): number {
    return this.bestRound;
  }

  private loadBestRound(): number {
    try {
      const raw = window.localStorage.getItem(BEST_ROUND_STORAGE_KEY);
      const n = Number(raw);
      return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
    } catch {
      return 0;
    }
  }

  private saveBestRound(r: number): void {
    if (r <= this.bestRound) return;
    this.bestRound = r;
    try {
      window.localStorage.setItem(BEST_ROUND_STORAGE_KEY, String(r));
    } catch {
      // Ignore storage quota / private mode issues
    }
  }

  public start(): void {
    this.audio.unlock();
    this.screen = 'playing';
    this.round = 1;
    this.kills = 0;
    this.alliesRolled = 0;
    this.doorsOpened = 0;
    this.openDoors.clear();
    this.ownedPerks.clear();
    this.powerups.length = 0;
    this.doublePointsTimer = 0;
    this.instaKoTimer = 0;
    this.enemyMeta.clear();
    this.clearAllies();
    this.points.reset();
    this.barricades.reset();
    this.mysteryBox.reset();
    this.registerInteractables();

    this.host.clearAllEnemies();
    this.host.placePlayer(WAVES_PLAYER_START);
    this.visuals.setVisible(true);
    this.hud.setVisible(true);
    this.hud.hideGameOver();
    this.host.onScreenChange('playing');

    this.beginRound(1);
  }

  public stop(): void {
    this.screen = 'inactive';
    this.clearAllies();
    this.powerups.length = 0;
    this.ownedPerks.clear();
    this.doublePointsTimer = 0;
    this.instaKoTimer = 0;
    this.enemyMeta.clear();
    this.visuals.setVisible(false);
    this.hud.setVisible(false);
    this.hud.hideGameOver();
    this.host.onScreenChange('inactive');
  }

  public onPlayerDied(): void {
    if (this.screen !== 'playing') return;
    this.screen = 'gameover';
    this.saveBestRound(this.round);
    this.host.playMusic('gameover');
    this.hud.showGameOver(this.getStats());
    this.host.onScreenChange('gameover');
  }

  public getStats(): WavesStats {
    return {
      round: this.round,
      bestRound: Math.max(this.bestRound, this.round),
      points: this.points.points,
      totalPointsEarned: this.points.totalEarned,
      kills: this.kills,
      alliesRolled: this.alliesRolled,
      doorsOpened: this.doorsOpened,
    };
  }

  public resolveCollision(pos: { x: number; z: number }, radius: number): void {
    resolveWavesCollision(pos, radius, this.openDoors);
  }

  public isEnemyBreaching(enemyId: number): boolean {
    const m = this.enemyMeta.get(enemyId);
    return !!m && m.state !== 'combat';
  }

  public getEnemySpeedMult(enemyId: number): number {
    return this.enemyMeta.get(enemyId)?.speedMult ?? 1;
  }

  public getEnemyVaultY(enemyId: number): number {
    return this.enemyMeta.get(enemyId)?.vaultY ?? 0;
  }

  public getPlayerMaxHp(): number {
    return this.ownedPerks.has('jugger') ? 160 : 100;
  }

  public getPlayerDamageMult(): number {
    return this.ownedPerks.has('power_fists') ? 1.45 : 1.0;
  }

  public getPlayerSpeedMult(): number {
    return this.ownedPerks.has('speed_goop') ? 1.22 : 1.0;
  }

  public isInstaKoActive(): boolean {
    return this.instaKoTimer > 0;
  }

  public onPlayerHitEnemy(): void {
    if (this.screen !== 'playing') return;
    this.points.awardHit();
  }

  public onEnemyKilled(enemyId: number, isFinisherOrExec: boolean, deathX?: number, deathZ?: number): void {
    if (this.screen !== 'playing') return;
    this.kills++;
    const meta = this.enemyMeta.get(enemyId);
    if (meta) {
      const bar = this.barricades.get(meta.barricadeId);
      if (bar && bar.tearingEnemyId === enemyId) {
        bar.tearingEnemyId = null;
      }
      this.enemyMeta.delete(enemyId);
    }
    this.points.awardKill(isFinisherOrExec);

    // Classic Zombies power-up drop chance (~16%, max 3 drops on floor)
    if (deathX !== undefined && deathZ !== undefined && this.powerups.length < 3 && Math.random() < 0.16) {
      this.spawnRandomPowerup(deathX, deathZ);
    }
  }

  private spawnRandomPowerup(x: number, z: number): void {
    const specs: Array<{ kind: PowerupKind; colorHex: number; accentCss: string; label: string }> = [
      { kind: 'double_points', colorHex: 0xfde047, accentCss: '#fde047', label: 'DOUBLE POINTS!' },
      { kind: 'insta_ko', colorHex: 0xef4444, accentCss: '#f87171', label: 'INSTA-KO!' },
      { kind: 'carpenter', colorHex: 0x38bdf8, accentCss: '#38bdf8', label: 'CARPENTER!' },
      { kind: 'max_health', colorHex: 0x4ade80, accentCss: '#4ade80', label: 'MAX HEALTH!' },
    ];
    const pick = specs[Math.floor(Math.random() * specs.length)];
    this.powerups.push({
      id: this.nextPowerupId++,
      kind: pick.kind,
      x,
      z,
      colorHex: pick.colorHex,
      accentCss: pick.accentCss,
      label: pick.label,
      age: 0,
      lifetime: 22,
    });
    this.effects.spawnImpactRing(x, 0.16, z, pick.colorHex, 0.35, 2.2, 0.4);
  }

  private collectPowerup(drop: PowerupDrop): void {
    this.audio.playPowerupPickup();
    this.effects.spawnImpactRing(drop.x, 0.2, drop.z, drop.colorHex, 0.4, 3.0, 0.45);
    this.effects.spawnSparks(drop.x, 1.0, drop.z, drop.colorHex, 16, 3, 8, 0.9);
    this.host.showCallout(drop.label, drop.accentCss, true);

    if (drop.kind === 'double_points') {
      this.doublePointsTimer = 20;
      this.points.setMultiplier(2);
    } else if (drop.kind === 'insta_ko') {
      this.instaKoTimer = 15;
    } else if (drop.kind === 'carpenter') {
      const unlocked = getUnlockedWavesRooms(this.openDoors);
      this.barricades.rebuildAll(unlocked);
      this.points.award(200, 'CARPENTER');
    } else if (drop.kind === 'max_health') {
      this.host.healPlayer(200);
    }
  }

  private clearAllies(): void {
    for (const a of this.allies) {
      a.dispose();
    }
    this.allies.length = 0;
  }

  /** Compact prompt prefix: keyboard key on desktop, HOLD on touch devices. */
  private static interactKey(): string {
    return typeof document !== 'undefined' && document.body.classList.contains('touch-device') ? 'Hold' : '[E]';
  }

  private static shortDoorName(doorId: string): string {
    switch (doorId) {
      case 'door_medbay': return 'Med-Bay';
      case 'door_reactor': return 'Reactor';
      default: return 'Hangar';
    }
  }

  private registerInteractables(): void {
    this.interactables.clear();

    // 1. Barricades (hold to rebuild boards one by one, +10 pts each up to round cap)
    for (const def of WAVES_BARRICADES) {
      this.interactables.register({
        id: 'int_' + def.id,
        kind: 'barricade',
        x: def.entryX,
        z: def.entryZ,
        radius: 2.35,
        holdDuration: 0.52,
        repeatable: true,
        isAvailable: () => {
          const unlocked = getUnlockedWavesRooms(this.openDoors);
          if (!unlocked.has(def.roomId)) return false;
          const rt = this.barricades.get(def.id);
          return !!rt && rt.boards < MAX_BARRICADE_BOARDS;
        },
        getPrompt: () => {
          const rt = this.barricades.get(def.id);
          const boards = rt?.boards ?? 0;
          const capLeft = this.points.barricadeRoundCap - this.points.barricadeEarnedThisRound;
          return {
            title: `${WavesMode.interactKey()} Rebuild Barricade · ${boards}/${MAX_BARRICADE_BOARDS}`,
            subtitle: capLeft > 0 ? '+10' : 'bonus capped',
            affordable: true,
          };
        },
        onComplete: () => {
          const ok = this.barricades.rebuildBoard(def.id);
          if (!ok) return false;
          const rt = this.barricades.get(def.id)!;
          this.audio.playBoardRebuild(rt.boards);
          this.effects.spawnSparks(def.x, 1.35, def.z, 0x38bdf8, 8, 2, 6, 0.7);
          this.points.awardBoardRebuild();
          return true;
        },
      });
    }

    // 2. Buyable Doors
    for (const door of WAVES_DOORS) {
      this.interactables.register({
        id: 'int_' + door.id,
        kind: 'door',
        x: door.x,
        z: door.z,
        radius: 3.1,
        holdDuration: 0.35,
        isAvailable: () => {
          if (this.openDoors.has(door.id)) return false;
          const unlocked = getUnlockedWavesRooms(this.openDoors);
          return unlocked.has(door.connectsRooms[0]) || unlocked.has(door.connectsRooms[1]);
        },
        getPrompt: () => {
          const ok = this.points.canAfford(door.cost);
          return {
            title: `${WavesMode.interactKey()} Open ${WavesMode.shortDoorName(door.id)} · ${door.cost}`,
            subtitle: ok ? '' : `need ${door.cost - this.points.points} more`,
            cost: door.cost,
            affordable: ok,
          };
        },
        onComplete: () => {
          if (!this.points.spend(door.cost, door.label)) {
            this.audio.playErrorBuzz();
            return false;
          }
          this.openDoors.add(door.id);
          this.doorsOpened++;
          this.audio.playDoorBuy();
          this.effects.spawnImpactRing(door.x, 0.2, door.z, 0x4ade80, 0.5, 3.2, 0.45);
          this.host.showCallout(`${door.label} OPEN!`, '#4ade80', true);
          return true;
        },
      });
    }

    // 3. Mystery Box (tracks current spot dynamically if Cosmic Gremlin relocates it!)
    this.interactables.register({
      id: 'int_mystery_box',
      kind: 'mystery_box',
      get x() {
        return 0; // overridden below via proxy? No — let's use getters on an object!
      },
      get z() {
        return 0;
      },
      radius: 3.1,
      holdDuration: 0.35,
      isAvailable: () => false,
      getPrompt: () => ({ title: '', affordable: false }),
      onComplete: () => false,
    });
    // Replace placeholder with dynamic spot-backed interactable
    this.interactables.clear();
    this.registerCoreInteractables();
  }

  private registerCoreInteractables(): void {
    // 1. Barricades
    for (const def of WAVES_BARRICADES) {
      this.interactables.register({
        id: 'int_' + def.id,
        kind: 'barricade',
        x: def.entryX,
        z: def.entryZ,
        radius: 2.35,
        holdDuration: 0.52,
        repeatable: true,
        isAvailable: () => {
          const unlocked = getUnlockedWavesRooms(this.openDoors);
          if (!unlocked.has(def.roomId)) return false;
          const rt = this.barricades.get(def.id);
          return !!rt && rt.boards < MAX_BARRICADE_BOARDS;
        },
        getPrompt: () => {
          const rt = this.barricades.get(def.id);
          const boards = rt?.boards ?? 0;
          const capLeft = this.points.barricadeRoundCap - this.points.barricadeEarnedThisRound;
          return {
            title: `${WavesMode.interactKey()} Rebuild Barricade · ${boards}/${MAX_BARRICADE_BOARDS}`,
            subtitle: capLeft > 0 ? '+10' : 'bonus capped',
            affordable: true,
          };
        },
        onComplete: () => {
          const ok = this.barricades.rebuildBoard(def.id);
          if (!ok) return false;
          const rt = this.barricades.get(def.id)!;
          this.audio.playBoardRebuild(rt.boards);
          this.effects.spawnSparks(def.x, 1.35, def.z, 0x38bdf8, 8, 2, 6, 0.7);
          this.points.awardBoardRebuild();
          return true;
        },
      });
    }

    // 2. Doors
    for (const door of WAVES_DOORS) {
      this.interactables.register({
        id: 'int_' + door.id,
        kind: 'door',
        x: door.x,
        z: door.z,
        radius: 3.1,
        holdDuration: 0.35,
        isAvailable: () => {
          if (this.openDoors.has(door.id)) return false;
          const unlocked = getUnlockedWavesRooms(this.openDoors);
          return unlocked.has(door.connectsRooms[0]) || unlocked.has(door.connectsRooms[1]);
        },
        getPrompt: () => {
          const ok = this.points.canAfford(door.cost);
          return {
            title: `${WavesMode.interactKey()} Open ${WavesMode.shortDoorName(door.id)} · ${door.cost}`,
            subtitle: ok ? '' : `need ${door.cost - this.points.points} more`,
            cost: door.cost,
            affordable: ok,
          };
        },
        onComplete: () => {
          if (!this.points.spend(door.cost, door.label)) {
            this.audio.playErrorBuzz();
            return false;
          }
          this.openDoors.add(door.id);
          this.doorsOpened++;
          this.audio.playDoorBuy();
          this.effects.spawnImpactRing(door.x, 0.2, door.z, 0x4ade80, 0.5, 3.2, 0.45);
          this.host.showCallout(`${door.label} OPEN!`, '#4ade80', true);
          return true;
        },
      });
    }

    // 3. Mystery Box
    const self = this;
    this.interactables.register({
      id: 'int_mystery_box',
      kind: 'mystery_box',
      get x() {
        return self.mysteryBox.getSpot().x;
      },
      get z() {
        return self.mysteryBox.getSpot().z;
      },
      radius: 3.3,
      holdDuration: 0.35,
      isAvailable: () => {
        const spot = self.mysteryBox.getSpot();
        return getUnlockedWavesRooms(self.openDoors).has(spot.roomId);
      },
      getPrompt: () => {
        const check = self.mysteryBox.canRoll(self.allies.length);
        const cost = self.mysteryBox.getCost();
        if (!check.ok) {
          return {
            title: 'Mystery Box',
            subtitle: check.reason ?? 'UNAVAILABLE',
            affordable: false,
          };
        }
        const ok = self.points.canAfford(cost);
        return {
          title: `${WavesMode.interactKey()} Mystery Box · ${cost}`,
          subtitle: ok ? '' : `need ${cost - self.points.points} more`,
          cost,
          affordable: ok,
        };
      },
      onComplete: () => {
        const check = self.mysteryBox.canRoll(self.allies.length);
        const cost = self.mysteryBox.getCost();
        if (!check.ok || !self.points.spend(cost, 'MYSTERY BOX')) {
          self.audio.playErrorBuzz();
          return false;
        }
        const unlocked = getUnlockedWavesRooms(self.openDoors);
        const canRelocate = unlocked.has('hangar') && unlocked.has('reactor');
        self.mysteryBox.startRoll(canRelocate);
        self.audio.playBoxJingle();
        self.host.showCallout('MYSTERY BOX!', '#fde047', true);
        return true;
      },
    });

    // 4. Buyable Perk Kiosks (Speed Goop, Jugger-Goop, Power Fists)
    for (const perk of WAVES_PERK_STATIONS) {
      this.interactables.register({
        id: 'int_perk_' + perk.id,
        kind: 'perk',
        x: perk.x,
        z: perk.z,
        radius: 2.9,
        holdDuration: 0.35,
        isAvailable: () => {
          if (this.ownedPerks.has(perk.id)) return false;
          return getUnlockedWavesRooms(this.openDoors).has(perk.roomId);
        },
        getPrompt: () => {
          const ok = this.points.canAfford(perk.cost);
          return {
            title: `${WavesMode.interactKey()} ${perk.name} · ${perk.cost}`,
            subtitle: ok ? perk.shortDesc : `need ${perk.cost - this.points.points} more`,
            cost: perk.cost,
            affordable: ok,
            accentColor: perk.accentCss,
          };
        },
        onComplete: () => {
          if (this.ownedPerks.has(perk.id)) return false;
          if (!this.points.spend(perk.cost, perk.name)) {
            this.audio.playErrorBuzz();
            return false;
          }
          this.ownedPerks.add(perk.id);
          this.audio.playPerkBuy();
          this.effects.spawnImpactRing(perk.x, 0.2, perk.z, perk.colorHex, 0.4, 3.2, 0.5);
          this.effects.spawnSparks(perk.x, 1.3, perk.z, perk.colorHex, 20, 3, 9, 1.0);
          if (perk.id === 'jugger') {
            this.host.healPlayer(200);
          }
          this.host.showCallout(`${perk.name}!`, perk.accentCss, true);
          return true;
        },
      });
    }
  }

  private beginRound(roundNum: number): void {
    this.round = roundNum;
    this.saveBestRound(roundNum);
    this.points.onRoundStart(roundNum);
    this.roundPhase = 'intro';
    this.phaseTimer = 1.65;

    // Classic BO1/BO2 Zombies curve
    this.remainingToSpawn =
      roundNum === 1 ? 6 : roundNum === 2 ? 8 : Math.min(48, Math.floor(6 + roundNum * 3.5));
    this.spawnCooldown = 0.6;

    if (!this.host.playWaveSound?.('start')) this.audio.playRoundStart(roundNum);
    this.hud.triggerRoundTransition(roundNum);
    this.host.showCallout(`ROUND ${roundNum}`, '#ef4444', true);
    this.host.playMusic('combat');
  }

  private getMaxAliveForRound(): number {
    return Math.min(10, 4 + Math.floor(this.round * 0.7));
  }

  private getHpMultiplierForRound(): number {
    if (this.round === 1) return 0.65;
    if (this.round === 2) return 0.85;
    return 0.85 + (this.round - 2) * 0.22;
  }

  private getSpeedMultiplierForRound(): number {
    return 1.0 + Math.min(0.42, (this.round - 1) * 0.045);
  }

  private pickEnemyArchetype(): EnemyTypeId {
    const r = Math.random();
    if (this.round === 1) return 'brute';
    if (this.round === 2) return r < 0.72 ? 'brute' : 'trickster';
    const titanChance = Math.min(0.24, 0.08 + (this.round - 3) * 0.03);
    const zipChance = Math.min(0.38, 0.26 + (this.round - 3) * 0.02);
    if (r < titanChance) return 'heavy';
    if (r < titanChance + zipChance) return 'trickster';
    return 'brute';
  }

  private spawnNextEnemyFromBarricade(playerPos: { x: number; z: number }): void {
    const unlocked = getUnlockedWavesRooms(this.openDoors);
    const activeBars = WAVES_BARRICADES.filter((b) => unlocked.has(b.roomId));
    if (activeBars.length === 0) return;

    // Prefer barricades in or near the player's current room, with variety
    const sorted = [...activeBars].sort((a, b) => {
      const da = Math.hypot(a.x - playerPos.x, a.z - playerPos.z);
      const db = Math.hypot(b.x - playerPos.x, b.z - playerPos.z);
      return da - db;
    });
    const pool = sorted.slice(0, Math.min(sorted.length, 4));
    const chosen = pool[Math.floor(Math.random() * pool.length)];

    const archetype = this.pickEnemyArchetype();
    const hpMult = this.getHpMultiplierForRound();
    const handle = this.host.spawnEnemy(archetype, chosen.spawnX, chosen.spawnZ, hpMult);
    // Keep enemy outside the barricade wall initially (override spawnAt collision clamp)
    handle.ai.x = chosen.spawnX;
    handle.ai.z = chosen.spawnZ;
    handle.ai.rotation = Math.atan2(chosen.inX, chosen.inZ);
    handle.ai.finishSpawnAnim();

    this.enemyMeta.set(handle.id, {
      enemyId: handle.id,
      archetype,
      state: 'approaching_barricade',
      barricadeId: chosen.id,
      climbProgress: 0,
      tearCooldown: 0.45,
      tearSwingTimer: 0,
      vaultY: 0.42,
      speedMult: this.getSpeedMultiplierForRound(),
    });
    this.remainingToSpawn--;
  }

  private spawnAlly(def: AllyArchetypeDef, x: number, z: number): void {
    const spawnX = x + (Math.random() - 0.5) * 1.2;
    const spawnZ = z + 2.0;
    const ally = new AllyFighter(this.nextAllyId++, this.scene, def, spawnX, spawnZ);
    this.allies.push(ally);
    this.alliesRolled++;
    this.effects.spawnImpactRing(spawnX, 0.16, spawnZ, def.tintColor, 0.4, 2.8, 0.5);
    this.effects.spawnSparks(spawnX, 1.2, spawnZ, def.tintColor, 20, 3, 9, 1.0);
    this.host.showCallout(`${def.displayName} JOINED!`, def.accentHex, true);
  }

  public update(
    dt: number,
    gameTime: number,
    playerPos: { x: number; z: number },
    cameraPos: THREE.Vector3,
  ): void {
    if (this.screen !== 'playing') {
      // Keep visuals updated cleanly even on gameover screen
      this.visuals.update(
        dt,
        gameTime,
        playerPos,
        cameraPos,
        this.barricades,
        this.openDoors,
        this.mysteryBox.getState(),
        this.ownedPerks,
        this.powerups,
      );
      return;
    }

    this.barricades.update(dt);

    // 1. Round state machine & enemy spawning
    const enemies = this.host.getEnemies();
    const livingEnemies = enemies.filter((e) => e.ai.state !== 'dead');

    if (this.roundPhase === 'intro') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.roundPhase = 'fighting';
      }
    } else if (this.roundPhase === 'fighting') {
      if (this.remainingToSpawn > 0) {
        this.spawnCooldown -= dt;
        if (this.spawnCooldown <= 0 && livingEnemies.length < this.getMaxAliveForRound()) {
          this.spawnNextEnemyFromBarricade(playerPos);
          this.spawnCooldown = Math.max(0.65, 2.1 - this.round * 0.14);
        }
      } else if (livingEnemies.length === 0) {
        // Round cleared!
        this.roundPhase = 'break';
        this.phaseTimer = 4.5;
        if (!this.host.playWaveSound?.('clear')) this.audio.playRoundEnd();
        this.host.healPlayer(35);
        this.host.showCallout(`ROUND ${this.round} CLEARED!`, '#4ade80', true);
      }
    } else if (this.roundPhase === 'break') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.beginRound(this.round + 1);
      }
    }

    // 2. Drive breaching enemies (outside -> tearing barricade boards -> climbing in -> combat)
    this.updateBreachingEnemies(dt, livingEnemies);

    // 3. Interactables (barricades, doors, mystery box)
    const activeInteract = this.interactables.update(dt, playerPos.x, playerPos.z);

    // 4. Mystery Box roulette & ally spawning
    this.mysteryBox.update(dt, {
      onAllyWon: (allyDef, spot) => {
        this.audio.playBoxLand(false);
        this.spawnAlly(allyDef, spot.x, spot.z);
      },
      onGremlinRelocate: () => {
        this.audio.playBoxLand(true);
        this.points.refund(this.mysteryBox.getCost(), 'GREMLIN REFUND');
        this.host.showCallout('COSMIC GREMLIN! BOX MOVED!', '#f472b6', true);
      },
    });

    // 5. Update Allies
    const combatTargets: AllyTargetEnemy[] = livingEnemies
      .filter((e) => !this.isEnemyBreaching(e.id))
      .map((e) => ({
        id: e.id,
        x: e.ai.x,
        z: e.ai.z,
        radius: e.ai.spec.radius,
        dead: e.ai.state === 'dead',
      }));

    for (let i = this.allies.length - 1; i >= 0; i--) {
      const ally = this.allies[i];
      ally.update(
        dt,
        playerPos,
        combatTargets,
        (pos, radius) => this.resolveCollision(pos, radius),
        cameraPos,
        (ev) => {
          this.effects.spawnSparks(ev.x, 1.05, ev.z, ev.accentColor, 10, 3, 8, 0.85);
          this.host.damageEnemyFromAlly(ev.enemyId, ev.damage, ev.dirX, ev.dirZ);
        },
      );

      // Enemies swinging right next to an ally can chip the ally's HP
      for (const e of livingEnemies) {
        if (e.ai.state !== 'attack_active' || !e.ai.currentStep) continue;
        const d = Math.hypot(e.ai.x - ally.x, e.ai.z - ally.z);
        if (d < e.ai.currentStep.range + ally.def.radius * 0.65) {
          const died = ally.takeDamage(e.ai.currentStep.damage * dt * 2.2);
          if (died) {
            this.effects.spawnSparks(ally.x, 1.0, ally.z, ally.def.tintColor, 18, 4, 9, 1.0);
            this.host.showCallout(`${ally.def.displayName} DOWN!`, '#f87171');
            ally.dispose();
            this.allies.splice(i, 1);
            break;
          }
        }
      }
    }

    // 5b. Power-up timers & floor drop pickups
    if (this.doublePointsTimer > 0) {
      this.doublePointsTimer = Math.max(0, this.doublePointsTimer - dt);
      if (this.doublePointsTimer <= 0) this.points.setMultiplier(1);
    }
    if (this.instaKoTimer > 0) {
      this.instaKoTimer = Math.max(0, this.instaKoTimer - dt);
    }
    for (let i = this.powerups.length - 1; i >= 0; i--) {
      const drop = this.powerups[i];
      drop.age += dt;
      if (drop.age >= drop.lifetime) {
        this.powerups.splice(i, 1);
        continue;
      }
      if (Math.hypot(drop.x - playerPos.x, drop.z - playerPos.z) < 1.65) {
        this.powerups.splice(i, 1);
        this.collectPowerup(drop);
      }
    }

    // 6. Visuals & HUD
    this.visuals.update(
      dt,
      gameTime,
      playerPos,
      cameraPos,
      this.barricades,
      this.openDoors,
      this.mysteryBox.getState(),
      this.ownedPerks,
      this.powerups,
    );

    const curRoom = getWavesRoomContaining(playerPos.x, playerPos.z);
    const enemiesRemaining = this.remainingToSpawn + livingEnemies.length;
    this.hud.update(
      dt,
      this.round,
      this.points.points,
      curRoom ? curRoom.name : 'CORRIDOR',
      activeInteract,
      this.mysteryBox.getState(),
      this.allies,
      enemiesRemaining,
      this.ownedPerks,
      this.doublePointsTimer,
      this.instaKoTimer,
    );
  }

  private updateBreachingEnemies(dt: number, livingEnemies: readonly WavesEnemyHandle[]): void {
    const tearInterval = Math.max(0.55, 1.15 - this.round * 0.05);

    for (const handle of livingEnemies) {
      const meta = this.enemyMeta.get(handle.id);
      if (!meta || meta.state === 'combat') continue;
      const bar = this.barricades.get(meta.barricadeId);
      if (!bar) {
        meta.state = 'combat';
        continue;
      }

      const def = bar.def;
      const standX = def.x - def.inX * 0.85;
      const standZ = def.z - def.inZ * 0.85;

      if (meta.state === 'approaching_barricade') {
        meta.vaultY = 0.42;
        const dx = standX - handle.ai.x;
        const dz = standZ - handle.ai.z;
        const dist = Math.hypot(dx, dz);
        handle.ai.rotation = Math.atan2(def.inX, def.inZ);
        if (dist > 0.18) {
          const spd = handle.ai.spec.moveSpeed * 0.72 * meta.speedMult;
          const step = Math.min(dist, spd * dt);
          handle.ai.x += (dx / dist) * step;
          handle.ai.z += (dz / dist) * step;
          handle.ai.vx = (dx / dist) * spd;
          handle.ai.vz = (dz / dist) * spd;
          handle.ai.state = 'move';
        } else {
          handle.ai.vx = 0;
          handle.ai.vz = 0;
          meta.state = bar.boards > 0 ? 'tearing_barricade' : 'climbing';
          meta.tearCooldown = 0.42;
          meta.tearSwingTimer = 0;
        }
      } else if (meta.state === 'tearing_barricade') {
        meta.vaultY = 0.42;
        if (meta.tearSwingTimer > 0) meta.tearSwingTimer = Math.max(0, meta.tearSwingTimer - dt);
        const lunge = meta.tearSwingTimer > 0 ? Math.sin((meta.tearSwingTimer / 0.24) * Math.PI) * 0.28 : 0;
        handle.ai.x = standX + def.inX * lunge;
        handle.ai.z = standZ + def.inZ * lunge;
        handle.ai.vx = 0;
        handle.ai.vz = 0;
        handle.ai.rotation = Math.atan2(def.inX, def.inZ);
        handle.ai.state = meta.tearSwingTimer > 0 ? 'attack_active' : 'attack_windup';

        if (bar.boards <= 0) {
          meta.state = 'climbing';
          meta.climbProgress = 0;
          continue;
        }

        meta.tearCooldown -= dt;
        if (meta.tearCooldown <= 0) {
          meta.tearCooldown = tearInterval;
          meta.tearSwingTimer = 0.24;
          if (this.barricades.tearBoard(bar.def.id)) {
            this.audio.playBoardTear();
            this.effects.spawnSparks(def.x, 1.45, def.z, 0xf59e0b, 14, 3, 8, 0.85);
          }
          if (bar.boards <= 0) {
            meta.state = 'climbing';
            meta.climbProgress = 0;
          }
        }
      } else if (meta.state === 'climbing') {
        meta.climbProgress = Math.min(1, meta.climbProgress + dt / 0.62);
        // Smooth parabolic vault OVER the window sill!
        meta.vaultY = (1 - meta.climbProgress) * 0.42 + Math.sin(meta.climbProgress * Math.PI) * 0.78;
        handle.ai.x = THREE.MathUtils.lerp(standX, def.entryX, meta.climbProgress);
        handle.ai.z = THREE.MathUtils.lerp(standZ, def.entryZ, meta.climbProgress);
        handle.ai.rotation = Math.atan2(def.inX, def.inZ);
        handle.ai.vx = def.inX * 3.0;
        handle.ai.vz = def.inZ * 3.0;
        handle.ai.state = 'move';
        if (meta.climbProgress >= 1) {
          meta.vaultY = 0;
          meta.state = 'combat';
          handle.ai.state = 'idle';
          handle.ai.vx = 0;
          handle.ai.vz = 0;
          this.effects.spawnImpactRing(def.entryX, 0.12, def.entryZ, 0x38bdf8, 0.25, 1.25, 0.25);
          if (bar.tearingEnemyId === handle.id) {
            bar.tearingEnemyId = null;
          }
        }
      }
    }
  }

  /** Helper for headless testing: teleport player, add points, or trigger nearest interactable */
  public getDebugAPI(playerPosRef: () => { x: number; z: number }): Record<string, unknown> {
    return {
      getState: () => ({
        screen: this.screen,
        round: this.round,
        roundPhase: this.roundPhase,
        remainingToSpawn: this.remainingToSpawn,
        points: this.points.points,
        bestRound: this.bestRound,
        kills: this.kills,
        openDoors: Array.from(this.openDoors),
        allies: this.allies.map((a) => ({ id: a.id, name: a.def.displayName, hp: a.hp, x: a.x, z: a.z })),
        barricades: Array.from(this.barricades.barricades.values()).map((b) => ({
          id: b.def.id,
          boards: b.boards,
          x: b.def.x,
          z: b.def.z,
          entryX: b.def.entryX,
          entryZ: b.def.entryZ,
        })),
        mysteryBox: {
          phase: this.mysteryBox.getPhase(),
          spot: this.mysteryBox.getSpot(),
        },
        breachingEnemies: Array.from(this.enemyMeta.values()),
      }),
      addPoints: (amt: number) => this.points.award(amt, 'BONUS'),
      triggerInteract: () => {
        const p = playerPosRef();
        return this.interactables.triggerNearest(p.x, p.z);
      },
      warpTo: (lx: number, lz: number) => {
        this.host.placePlayer({ x: 220 + lx, z: lz, rot: Math.PI });
      },
      openDoor: (doorId: string) => {
        this.openDoors.add(doorId);
      },
      tearBarricade: (barId: string, count = 3) => {
        for (let i = 0; i < count; i++) this.barricades.tearBoard(barId);
      },
      forceKillAllEnemies: () => {
        for (const e of this.host.getEnemies()) {
          if (e.ai.state !== 'dead') {
            this.host.damageEnemyFromAlly(e.id, 9999, 0, 1);
          }
        }
        this.remainingToSpawn = 0;
      },
      forceGameOver: () => {
        this.onPlayerDied();
      },
    };
  }
}
