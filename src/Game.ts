import * as THREE from 'three';
import { CONFIG, getWaveComposition } from './config';
import { CombatAudio } from './audio';
import { InputManager } from './input/InputManager';
import { PlayerController } from './combat/PlayerController';
import { EnemyAI, type EnemyEvents } from './combat/EnemyAI';
import {
  isEnemyHitInArc,
  isHitInArc,
  resolveArenaCollision,
  resolveEntitySeparation,
  setLevelCollisionResolver,
  setRingOutEdgeAwarenessEnabled,
} from './combat/physics';
import { ShipInterior } from './visuals/ShipInterior';
import { CollectibleManager, type CollectibleDef, type CollectibleStats } from './level/Collectibles';
import { MissionFlow, type MissionScreen, type MissionStats } from './level/MissionFlow';
import { WavesMode } from './modes/waves/WavesMode';
import { getWavesRoomForCinematic } from './modes/waves/WavesMap';
import type { GameModeId } from './modes/waves/types';
import { SHIP_ROOMS, getRoomContaining, resolveShipCollision, type RoomDef } from './level/ShipLayout';
import { buildArena, type ArenaController } from './visuals/Arena';
import { SpaceRingOutManager } from './combat/SpaceRingOut';
import { CinematicCounterManager, type BufferedPostInput, type CinematicBoundsContext } from './combat/CinematicCounter';
import { EnemyBrawlerRig, PlayerGoopyRig } from './visuals/CharacterRig';
import { GltfCharacterVisual } from './visuals/GltfCharacterRig';
import { EffectsManager } from './visuals/Effects';
import { FistFlameTrails } from './visuals/FistFlameTrails';
import { QualityManager, type QualityInfo, type QualityTier } from './visuals/QualityManager';
import { PostProcessingPipeline } from './visuals/PostProcessing';
import { buildSpaceStationEnvMap } from './visuals/EnvironmentMap';
import { AtmosphereManager } from './visuals/Atmosphere';
import { CaptiveNpc } from './npc/CaptiveNpc';
import { VoiceBarks } from './npc/VoiceBarks';
import { DialogueUI } from './ui/Dialogue';
import { ENGINE_BAY_CAPTIVE_REPEAT_SCENE, ENGINE_BAY_CAPTIVE_SCENE, SPEAKERS } from './story/dialogues/engineBayCaptive';
import { storyState } from './story/StoryState';

interface EnemySlot {
  id: number;
  ai: EnemyAI;
  rig: GltfCharacterVisual;
}

export class Game {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private quality!: QualityManager;
  private post!: PostProcessingPipeline;
  private postPrewarmed = false;
  private atmosphere!: AtmosphereManager;
  private audio = new CombatAudio();
  private input: InputManager;
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();

  private player = new PlayerController();
  private enemies: EnemySlot[] = [];
  private nextEnemyId = 1;
  private lockedEnemyId: number | null = null;
  private softTargetEnemyId: number | null = null;
  private parriedEnemyId: number | null = null;

  private wave = 1;
  private betweenWaveTimer = 0;

  private arena: ArenaController;
  private ringOut = new SpaceRingOutManager();
  private cinematicCounter = new CinematicCounterManager();
  private pendingBufferedInput: BufferedPostInput | null = null;
  private footstepLog: Array<{ t: number; foot: 'L' | 'R'; footY: number; speed: number; clip: string; clipTime: number; timeScale: number; outdoor: boolean }> = [];
  private victoryTransitionActive = false;
  private victoryTransitionElapsed = 0;
  private victoryFadeTriggered = false;
  private wasPlayerDodging = false;
  public cinematicAudioLog: Array<{ frame: number; elapsed: number; event: string; hand?: string }> = [];
  private cinStrikeTargetTmp = new THREE.Vector3();
  private playerRig: GltfCharacterVisual;
  private effects: EffectsManager;
  private fistFlames: FistFlameTrails;
  private wasCinematicForFlames = false;
  private readonly cinFistPosL = new THREE.Vector3();
  private readonly cinFistPosR = new THREE.Vector3();
  private readonly cinGripLeft = new THREE.Vector3();
  private readonly cinGripRight = new THREE.Vector3();
  private ship: ShipInterior;
  public collectibles: CollectibleManager;
  private mission: MissionFlow;
  private mode: GameModeId = 'mission';
  private waves: WavesMode;
  private wavesBestBadgeEl = document.getElementById('waves-best-badge');
  private captiveNpc: CaptiveNpc;
  private voiceBarks: VoiceBarks;
  private dialogueUI: DialogueUI;
  private dialogueCamBlend = 0;
  private lastDeathWasRingOut = false;
  private playerDeathSequenceTimer = 0;
  private enemyFistPos = new THREE.Vector3();
  private combatLog: Array<Record<string, unknown>> = [];

  private prevFistPos = new THREE.Vector3();
  private curFistPos = new THREE.Vector3();
  private wasPlayerAttackActive = false;

  private rafId = 0;
  private lastPerfTime = 0;
  private gameTime = 0;
  private hitStopTimer = 0;
  private slowMoTimer = 0;
  private slowMoDuration = 0.3;
  private slowMoScale = 1;

  private camTarget = new THREE.Vector3(0, 0, 0);
  private shakeAmp = 0;
  private zoomBoost = 0;
  private camJoltX = 0;
  private camJoltZ = 0;

  private hitFlashAlpha = 0;
  private blockFlashAlpha = 0;
  private lowHpVisual = 0;
  private heartbeatTimer = 0;
  private guardSparkTimer = 0;

  private kills = 0;
  private perfectParries = 0;

  private playerHpBar = document.getElementById('player-hp-fill')!;
  private playerStaminaBar = document.getElementById('player-stamina-fill')!;
  private statCollectiblesEl = document.getElementById('stat-collectibles');
  private statCollectibleWrapEl = document.getElementById('stat-collectible-wrap');
  private deathOverlay = document.getElementById('death-overlay')!;
  private vignetteLowHpEl = document.getElementById('vignette-lowhp')!;
  private flashHitEl = document.getElementById('flash-hit')!;
  private flashBlockEl = document.getElementById('flash-block')!;
  private canvasEl = document.getElementById('game-canvas')!;
  private hudEl = document.getElementById('hud')!;
  private controlsHintEl = document.getElementById('controls-hint')!;
  private touchControlsEl = document.getElementById('touch-controls')!;
  private roomBannerEl = document.getElementById('room-banner')!;
  private objectivePromptEl = document.getElementById('objective-prompt');
  private missionIntroEl = document.getElementById('mission-intro-banner');
  private pauseOverlayEl = document.getElementById('pause-overlay');
  private pauseRetryBtn = document.getElementById('btn-pause-retry');
  private pauseVolSlider = document.getElementById('pause-volume-slider') as HTMLInputElement | null;
  private pauseVolVal = document.getElementById('pause-volume-val');
  private paused = false;
  private missionIntroTimer = 0;
  private titleOverlay = document.getElementById('title-overlay')!;
  private victoryOverlay = document.getElementById('victory-overlay')!;
  private deathTitleEl = document.getElementById('death-title')!;
  private deathSubEl = document.getElementById('death-sub')!;
  private screenFadeEl = document.getElementById('screen-fade')!;
  private vicTimeEl = document.getElementById('vic-time')!;
  private vicKillsEl = document.getElementById('vic-kills')!;
  private vicParriesEl = document.getElementById('vic-parries')!;
  private vicDamageEl = document.getElementById('vic-damage')!;
  private vicCollectiblesEl = document.getElementById('vic-collectibles');


  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false, // MSAA handled inside HDR EffectComposer
      powerPreference: 'high-performance',
    });
    this.quality = new QualityManager((info) => this.applyQualityInfo(info));
    this.renderer.setPixelRatio(this.quality.getEffectivePixelRatio());
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      CONFIG.camera.fov,
      window.innerWidth / window.innerHeight,
      0.5,
      260,
    );

    this.scene.userData.camera = this.camera;
    this.scene.environment = buildSpaceStationEnvMap(this.renderer);
    this.scene.environmentIntensity = 0.88;
    this.arena = buildArena(this.scene);
    this.atmosphere = new AtmosphereManager(this.scene);
    this.arena.setShadowMapSize(this.quality.getShadowMapSize());
    this.post = new PostProcessingPipeline(this.renderer, this.scene, this.camera, this.quality.getTier());
    this.post.setSize(window.innerWidth, window.innerHeight);

    const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || './';
    this.playerRig = new GltfCharacterVisual(this.scene, {
      url: base + 'models/goopy.glb',
      role: 'player',
      modelScale: 1.42,
      fallback: new PlayerGoopyRig(this.scene),
    });
    this.effects = new EffectsManager(this.scene);
    this.fistFlames = new FistFlameTrails(this.scene);
    this.fistFlames.prewarm(this.renderer, this.scene, this.camera);
    (window as unknown as Record<string, unknown>).__goopyGame = this;

    this.input = new InputManager(canvas, {
      onFirstGesture: () => this.audio.unlock(),
      onCanvasTap: (x, y, isTouch) => this.handleCanvasTap(x, y, isTouch),
    });

    this.ship = new ShipInterior(this.scene);
    this.collectibles = new CollectibleManager(this.scene);
    this.captiveNpc = new CaptiveNpc(this.scene);
    this.voiceBarks = new VoiceBarks(this.audio);
    this.dialogueUI = new DialogueUI({
      onPlayUiTap: () => this.audio.playUiTap(),
      onGoopyVocal: (slot) => { this.audio.playGoopyEmote(slot); },
      onNpcMood: (mood) => this.captiveNpc.setMood(mood),
      onClose: () => this.handleDialogueClosed(),
      voiceBarks: this.voiceBarks,
    });
    this.dialogueUI.setInteractHandler(() => this.tryInteract());
    this.dialogueUI.setPanSkipHandler(() => this.captiveNpc.skipIntroPan());
    window.addEventListener('keydown', (e) => {
      if (this.mission.screen !== 'playing') return;
      if (this.captiveNpc.canSkipPan()) {
        e.preventDefault();
        this.captiveNpc.skipIntroPan();
        return;
      }
      if (this.dialogueUI.isActive()) {
        if (this.dialogueUI.handleKeyDown(e.code)) {
          e.preventDefault();
        }
        return;
      }
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (this.togglePause()) e.preventDefault();
        return;
      }
      if (this.paused) return;
      if (e.code === 'KeyE') {
        if (this.tryInteract()) e.preventDefault();
      }
    });
    setLevelCollisionResolver((pos, radius) => {
      resolveShipCollision(pos, radius, (doorId) => this.ship.doors.isBlocking(doorId));
    });

    this.mission = new MissionFlow({
      onScreenChange: (screen, stats) => this.handleMissionScreenChange(screen, stats),
      onEnterRoom: (room) => this.handleEnterRoom(room),
      onClearRoom: (room, isFinal) => this.handleClearRoom(room, isFinal),
      onSetDoorState: (doorId, state, instant) => this.ship.doors.setState(doorId, state, instant),
      onUpdateGuideWaypoints: (pts) => this.ship.setGuideWaypoints(pts),
      onMusicState: (state) => this.playMusicSafe(state),
      onStinger: (kind) => this.playStingerSafe(kind),
    });


    this.waves = new WavesMode(this.scene, this.effects, {
      spawnEnemy: (archetype, x, z, hpMult) => {
        const baseUrl = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || './';
        const ai = new EnemyAI(archetype);
        ai.spawnAt(x, z, { x: this.player.x, z: this.player.z });
        ai.hp = Math.max(20, Math.round(ai.spec.maxHp * hpMult));
        const rig = new GltfCharacterVisual(this.scene, {
          url: baseUrl + ai.spec.modelPath,
          role: 'enemy',
          modelScale: ai.spec.modelScale,
          fallback: new EnemyBrawlerRig(this.scene),
        });
        const id = this.nextEnemyId++;
        const slot: EnemySlot = { id, ai, rig };
        this.enemies.push(slot);
        return { id, ai, triggerHitFlash: () => rig.triggerHitFlash() };
      },
      getEnemies: () =>
        this.enemies.map((s) => ({
          id: s.id,
          ai: s.ai,
          triggerHitFlash: () => s.rig.triggerHitFlash(),
        })),
      clearAllEnemies: () => this.clearEnemies(),
      placePlayer: (pos) => this.placePlayerAt(pos),
      healPlayer: (amount) => {
        const maxHp = this.mode === 'waves' ? this.waves.getPlayerMaxHp() : CONFIG.player.maxHp;
        this.player.hp = Math.min(maxHp, this.player.hp + amount);
      },
      damageEnemyFromAlly: (enemyId, dmg, dirX, dirZ) => {
        const slot = this.enemies.find((e) => e.id === enemyId);
        if (!slot || slot.ai.state === 'dead') return;
        slot.rig.triggerHitFlash();
        this.audio.playPunchHit('light');
        const allyOutcome = slot.ai.takeHit(dmg, 12, { x: dirX, z: dirZ }, 3.5, 'light', {
          onDeath: (pos) => {
            this.kills++;
            this.waves.onEnemyKilled(slot.id, false, slot.ai.x, slot.ai.z);
            this.audio.playEnemyDeath(slot.ai.archetypeId);
            this.effects.spawnSparks(pos.x, 1.0, pos.z, 0x94a3b8, 18, 4, 11, 1.0);
            this.effects.spawnDustPuff(pos.x, pos.z, 8, 0.55);
          },
        });
        if (!slot.ai.isDead() && allyOutcome !== 'blocked' && allyOutcome !== 'block_counter') {
          this.audio.playEnemyHurt(slot.ai.archetypeId);
        }
      },
      showCallout: (text, color, big) => this.showCallout(text, color, big),
      playMusic: (state) => this.playMusicSafe(state),
      playWaveSound: (kind) => kind === 'start' ? this.audio.playWaveStart() : this.audio.playWaveClear(),
      onScreenChange: (screen) => {
        const playing = screen === 'playing';
        this.titleOverlay.classList.toggle('hidden', screen !== 'inactive');
        this.hudEl.classList.toggle('hidden', !playing);
        this.controlsHintEl.classList.toggle('hidden', !playing);
        this.touchControlsEl.classList.toggle('hidden', !playing);
        document.getElementById('center-hud')?.classList.toggle('hidden', this.mode === 'waves');
        document.getElementById('stat-collectible-wrap')?.classList.toggle('hidden', this.mode === 'waves');
        this.refreshWavesBestBadge();
      },
    });
    this.refreshWavesBestBadge();

    document.getElementById('btn-start-waves')?.addEventListener('click', () => {
      this.audio.unlock();
      this.startWaves();
    });
    document.getElementById('btn-waves-retry')?.addEventListener('click', () => {
      this.audio.unlock();
      this.startWaves();
    });
    document.getElementById('btn-waves-menu')?.addEventListener('click', () => {
      this.audio.unlock();
      this.quitToTitle();
    });
    (window as unknown as Record<string, unknown>).__goopyWaves = {
      start: () => this.startWaves(),
      ...this.waves.getDebugAPI(() => ({ x: this.player.x, z: this.player.z })),
    };

    this.placePlayerAt(SHIP_ROOMS[0].checkpointPos);
    this.ship.setRoomLighting(SHIP_ROOMS[0]);
    this.mission.showTitle();

    document.getElementById('btn-start-mission')?.addEventListener('click', () => {
      this.audio.unlock();
      this.startMission();
    });
    document.getElementById('btn-retry-room')?.addEventListener('click', () => {
      this.audio.unlock();
      this.retryRoom();
    });
    document.getElementById('btn-restart')?.addEventListener('click', () => {
      this.audio.unlock();
      this.startMission();
    });
    document.getElementById('btn-gameover-quit')?.addEventListener('click', () => {
      this.audio.unlock();
      this.quitToTitle();
    });
    document.getElementById('btn-victory-replay')?.addEventListener('click', () => {
      this.audio.unlock();
      this.startMission();
    });
    document.getElementById('btn-victory-quit')?.addEventListener('click', () => {
      this.audio.unlock();
      this.quitToTitle();
    });

    (window as unknown as Record<string, unknown>).__goopyMission = {
      start: () => this.startMission(),
      warpToRoom: (idx: number) => this.startMissionAtRoom(idx),
      clearCurrentRoom: () => this.debugClearCurrentRoom(),
      getNpcState: () => ({
        state: this.captiveNpc.state,
        loaded: this.captiveNpc.loaded,
        panActive: this.captiveNpc.isPanActive(),
        panElapsed: this.captiveNpc.getPanElapsed(),
        dialogueActive: this.dialogueUI.isActive(),
        inRange: this.captiveNpc.isPlayerInRange(this.player.x, this.player.z),
        x: this.captiveNpc.x,
        z: this.captiveNpc.z,
      }),
      interactNpc: () => this.tryInteractWithNpc(),
      skipPan: () => this.captiveNpc.skipIntroPan(),
      getStoryState: () => storyState.snapshot(),
      getVoiceState: () => this.voiceBarks.getDebugState(),
      getFootstepLog: () => this.footstepLog.slice(-40),
      clearFootstepLog: () => { this.footstepLog.length = 0; },
      getFootHeights: () => this.playerRig.getFootHeights(),
      getCorpseMetrics: () =>
        this.enemies.map((s) => ({
          id: s.id,
          type: s.ai.archetypeId,
          state: s.ai.state,
          decapitated: s.ai.decapitated,
          isKnockedDown: s.ai.isKnockedDown(),
          knockdownTimer: Number(s.ai.knockdownTimer.toFixed(3)),
          y: Number(s.ai.y.toFixed(4)),
          ...s.rig.getCorpseFloorMetrics(),
          indicators: s.rig.areIndicatorsVisible(),
        })),
      triggerVictoryForTest: () => {
        this.mission.screen = 'victory';
        this.handleMissionScreenChange('victory', this.mission.getStats());
      },
      pickDirectionalTargetForTest: (moveX: number, moveZ: number) => {
        const picked = this.pickDirectionalTarget(moveX, moveZ, false);
        return picked
          ? {
              id: picked.id,
              type: picked.ai.archetypeId,
              x: Number(picked.ai.x.toFixed(2)),
              z: Number(picked.ai.z.toFixed(2)),
              dist: Number(Math.hypot(picked.ai.x - this.player.x, picked.ai.z - this.player.z).toFixed(2)),
            }
          : null;
      },
      getSoftTargetId: () => this.softTargetEnemyId,
      getNpcGrounding: () => this.captiveNpc.getGroundingDebug(),
      getAudioLoaded: () => this.audio.getLoadedSamples(),
      getCombatLog: () => this.combatLog.slice(),
      clearCombatLog: () => { this.combatLog.length = 0; },
      setPlayerHp: (hp: number) => { this.player.hp = hp; },
      movePlayer: (x: number, z: number, rot?: number) => {
        this.player.x = x;
        this.player.z = z;
        if (rot !== undefined) this.player.rotation = rot;
      },
      moveEnemy: (idx: number, x: number, z: number, rot?: number) => {
        const slot = this.getLivingEnemies()[idx];
        if (!slot) return false;
        slot.ai.x = x;
        slot.ai.z = z;
        if (rot !== undefined) slot.ai.rotation = rot;
        return true;
      },
      forceEnemyPattern: (idx: number, patternName: string) => {
        const slot = this.getLivingEnemies()[idx];
        if (!slot) return false;
        slot.ai.finishSpawnAnim();
        return slot.ai.forcePatternByName(patternName, {});
      },
      triggerCinematic: (isExecution = false) => this.triggerCinematicDemo(isExecution),
      getEnemies: () => this.getLivingEnemies().map((s, i) => ({
        idx: i,
        id: s.id,
        type: s.ai.archetypeId,
        x: s.ai.x,
        z: s.ai.z,
        rot: s.ai.rotation,
        hp: s.ai.hp,
        state: s.ai.state,
        pattern: s.ai.activePattern?.name ?? null,
        stateTimer: s.ai.getStateTimer(),
        inContact: s.ai.isInContactFrames(),
        targetX: s.ai.attackTargetX,
        targetZ: s.ai.attackTargetZ,
        ringRadius: s.ai.getShockwaveCurrentRadius(),
      })),
      getState: () => ({
        screen: this.mission.screen,
        currentRoomIndex: this.mission.currentRoomIndex,
        activeRoomIndex: this.mission.activeRoomIndex,
        clearedRooms: Array.from(this.mission.clearedRooms),
        livingEnemies: this.getLivingEnemies().length,
        playerPos: { x: this.player.x, z: this.player.z, hp: this.player.hp },
        playerState: this.player.state,
        playerInvuln: this.player.isInvulnerable(),
        cinematicActive: this.cinematicCounter.isActive(),
        deathSeqTimer: this.playerDeathSequenceTimer,
        shipLoaded: this.ship.loaded,
        stats: this.mission.getStats(),
      }),
    };



    window.addEventListener('resize', () => this.onResize());
  }

  private getLivingEnemies(): EnemySlot[] {
    return this.enemies.filter((e) => !e.ai.isDead());
  }

  private getLockedEnemy(): EnemySlot | null {
    if (this.lockedEnemyId === null) return null;
    const found = this.enemies.find((e) => e.id === this.lockedEnemyId && !e.ai.isDead());
    if (!found) {
      this.lockedEnemyId = null;
      return null;
    }
    return found;
  }

  /**
   * Ghost of Tsushima-style directional target picker ("your stick picks the target"):
   * 1. Manual lock-on (Q / Tab / click) ALWAYS takes priority when active.
   * 2. With directional stick/WASD input: scored cone where direction match matters most,
   *    then distance (closer preferred), +bonus for enemies winding up/attacking or counter-ready,
   *    -penalty for enemies already knocked down or airborne.
   * 3. With no stick input: keeps current standing soft target if nearby, otherwise picks nearest threat.
   */
  private pickDirectionalTarget(moveX: number, moveZ: number, preferParried: boolean): EnemySlot | null {
    const locked = this.getLockedEnemy();
    if (locked) return locked;

    const living = this.getLivingEnemies();
    if (living.length === 0) return null;

    const moveLen = Math.hypot(moveX, moveZ);
    const hasStick = moveLen >= 0.16;

    // Preserve parried enemy for instant counter follow-up unless stick points strongly elsewhere
    if (preferParried && this.parriedEnemyId !== null) {
      const parried = living.find((e) => e.id === this.parriedEnemyId && e.ai.isCounterVulnerable) ?? null;
      if (parried) {
        const pd = Math.hypot(parried.ai.x - this.player.x, parried.ai.z - this.player.z);
        if (pd <= CONFIG.player.counterAttack.range + 2.0) {
          if (!hasStick) return parried;
          const dirX = moveX / moveLen;
          const dirZ = moveZ / moveLen;
          const dot = ((parried.ai.x - this.player.x) / (pd || 1)) * dirX + ((parried.ai.z - this.player.z) / (pd || 1)) * dirZ;
          if (dot > -0.2) return parried;
        }
      }
    }

    if (hasStick) {
      const dirX = moveX / moveLen;
      const dirZ = moveZ / moveLen;
      const maxRange = 6.2;
      let best: EnemySlot | null = null;
      let bestScore = -Infinity;

      for (const e of living) {
        const dx = e.ai.x - this.player.x;
        const dz = e.ai.z - this.player.z;
        const dist = Math.hypot(dx, dz);
        if (dist > maxRange) continue;

        const invD = dist > 1e-4 ? 1 / dist : 0;
        const dot = dist > 1e-4 ? (dx * invD) * dirX + (dz * invD) * dirZ : 1;

        // Scored cone: require clear forward alignment (~75 deg half-angle), slight tolerance at point-blank
        const minDot = dist < 1.85 ? 0.05 : 0.28;
        if (dot < minDot) continue;

        // Direction match matters most, then closer distance, then threat bonus, minus down/airborne penalty
        let score = dot * 6.8 - dist * 0.85;
        if (e.ai.isAttacking() && dist < 5.0) score += 1.45;
        if (e.ai.isCounterVulnerable && dist < 5.2) score += 1.75;
        if (e.ai.isKnockedDown()) score -= 3.4;
        else if (e.ai.isAirborne) score -= 1.5;
        if (e.id === this.softTargetEnemyId) score += 0.22;

        if (score > bestScore) {
          bestScore = score;
          best = e;
        }
      }
      return best;
    }

    // No stick input: sensibly keep current standing target if within close combat range, else nearest threat
    if (this.softTargetEnemyId !== null) {
      const cur = living.find((e) => e.id === this.softTargetEnemyId) ?? null;
      if (cur && !cur.ai.isKnockedDown()) {
        const cd = Math.hypot(cur.ai.x - this.player.x, cur.ai.z - this.player.z);
        const closerThreat = living.find(
          (e) => e.id !== cur.id && !e.ai.isKnockedDown() && Math.hypot(e.ai.x - this.player.x, e.ai.z - this.player.z) < Math.min(2.1, cd - 1.1),
        );
        if (cd <= 4.4 && !closerThreat) return cur;
      }
    }

    let best = living[0];
    let bestScore = Infinity;
    for (const e of living) {
      const d = Math.hypot(e.ai.x - this.player.x, e.ai.z - this.player.z);
      let score = d;
      if (e.ai.isCounterVulnerable && d < 5.5) score -= 3.2;
      if (e.ai.isAttacking() && d < 4.5) score -= 1.4;
      if (e.ai.isKnockedDown()) score += 3.5;
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  private getPrimaryTarget(): EnemySlot | null {
    return this.pickDirectionalTarget(0, 0, false);
  }

  private clearEnemies(): void {
    for (const slot of this.enemies) {
      slot.rig.dispose();
    }
    this.enemies = [];
    this.lockedEnemyId = null;
    this.softTargetEnemyId = null;
    this.parriedEnemyId = null;
    this.cinematicCounter.clear();
    this.pendingBufferedInput = null;
    this.effects.setCinematicMode(false);
    const keepHidden = this.captiveNpc.isPanActive() || this.dialogueUI.isActive();
    this.setCutsceneHudHidden(keepHidden);
    this.playerRig.setCinematicClip(null);
    this.ringOut.clearPrefix('enemy:');
  }

  public spawnWave(waveNum: number, announce = true): void {
    this.clearEnemies();
    this.wave = waveNum;
    const composition = getWaveComposition(waveNum);
    const count = composition.length;
    const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || './';
    const baseAngle = Math.atan2(-this.player.x, -this.player.z);

    for (let i = 0; i < count; i++) {
      const typeId = composition[i];
      const angle = baseAngle + (i * Math.PI * 2) / count + (Math.random() - 0.5) * 0.25;
      const ai = new EnemyAI(typeId);
      ai.spawn({ x: this.player.x, z: this.player.z }, angle);
      const rig = new GltfCharacterVisual(this.scene, {
        url: base + ai.spec.modelPath,
        role: 'enemy',
        modelScale: ai.spec.modelScale,
        fallback: new EnemyBrawlerRig(this.scene),
      });
      this.enemies.push({ id: this.nextEnemyId++, ai, rig });
    }

    if (announce) {
      this.showCallout('WAVE ' + waveNum + '!', '#fde047', true);
    }
  }

  private handleCanvasTap(clientX: number, clientY: number, isTouch: boolean): void {
    if (this.captiveNpc.canSkipPan()) {
      this.captiveNpc.skipIntroPan();
      return;
    }
    if (this.dialogueUI.isActive()) return;

    this.ndc.x = (clientX / window.innerWidth) * 2 - 1;
    this.ndc.y = -(clientY / window.innerHeight) * 2 + 1;
    if (!this.player.isDead() && this.captiveNpc.hitTestScreenPoint(this.ndc.x, this.ndc.y, this.camera)) {
      this.tryInteractWithNpc();
      return;
    }

    const living = this.getLivingEnemies();
    if (living.length === 0 || this.player.isDead()) return;

    this.ndc.x = (clientX / window.innerWidth) * 2 - 1;
    this.ndc.y = -(clientY / window.innerHeight) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.camera);

    const hitRadius = CONFIG.lockOn.tapHitRadius * (isTouch ? 1.25 : 1.0);
    let bestSlot: EnemySlot | null = null;
    let bestDist = hitRadius;

    for (const slot of living) {
      const enemyCenter = new THREE.Vector3(slot.ai.x, 1.0, slot.ai.z);
      const distToRay = this.raycaster.ray.distanceToPoint(enemyCenter);
      if (distToRay <= bestDist) {
        bestDist = distToRay;
        bestSlot = slot;
      }
    }

    if (bestSlot) {
      if (this.lockedEnemyId === bestSlot.id) {
        this.setLockedEnemy(null);
      } else {
        this.setLockedEnemy(bestSlot.id);
      }
    } else if (this.lockedEnemyId !== null) {
      this.setLockedEnemy(null);
    }
  }

  private setLockedEnemy(id: number | null): void {
    if (id === null) {
      if (this.lockedEnemyId !== null) {
        this.lockedEnemyId = null;
        this.audio.playLockOn(false);
        this.showCallout('UNLOCKED', '#94a3b8');
      }
      return;
    }
    if (this.lockedEnemyId !== id) {
      this.lockedEnemyId = id;
      this.audio.playLockOn(true);
      this.showCallout('LOCK ON', '#fde047');
    }
  }

  private cycleLockOn(): void {
    const living = this.getLivingEnemies();
    if (living.length === 0) {
      this.lockedEnemyId = null;
      return;
    }
    // Sort by distance from player for predictable cycling
    const sorted = [...living].sort(
      (a, b) =>
        Math.hypot(a.ai.x - this.player.x, a.ai.z - this.player.z) -
        Math.hypot(b.ai.x - this.player.x, b.ai.z - this.player.z),
    );
    if (this.lockedEnemyId === null) {
      this.setLockedEnemy(sorted[0].id);
      return;
    }
    const idx = sorted.findIndex((e) => e.id === this.lockedEnemyId);
    if (idx < 0 || idx === sorted.length - 1) {
      this.setLockedEnemy(null);
    } else {
      this.setLockedEnemy(sorted[idx + 1].id);
    }
  }

  public start(): void {
    this.lastPerfTime = performance.now();
    const loop = (now: number) => {
      const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastPerfTime) / 1000));
      this.lastPerfTime = now;
      this.step(rawDt);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.post.dispose();
    this.playerRig.dispose();
    this.clearEnemies();
  }

  public setQualityTier(tier: QualityTier): void {
    this.quality.setTier(tier, true);
  }

  public getQualityInfo(): QualityInfo {
    return this.quality.getInfo();
  }

  private applyQualityInfo(info: QualityInfo): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.arena.setShadowMapSize(info.shadowMapSize);
    this.post.applyQuality(info.tier, w, h, info.effectivePixelRatio);
  }

  private renderFrame(rawDt: number): void {
    this.quality.recordFrame(rawDt);
    const cinActive = this.cinematicCounter.isActive();
    let focusDist = 7.5;
    if (cinActive) {
      const cinSlot = this.enemies.find((s) => s.id === (this.cinematicCounter as unknown as { enemyId?: number }).enemyId);
      const mx = cinSlot ? (this.player.x + cinSlot.ai.x) * 0.5 : this.player.x;
      const mz = cinSlot ? (this.player.z + cinSlot.ai.z) * 0.5 : this.player.z;
      focusDist = Math.hypot(this.camera.position.x - mx, this.camera.position.y - 1.15, this.camera.position.z - mz);
    }
    const isOutdoor = this.mode === 'mission' && this.mission.isInOutdoorZone(this.player.z);
    const curRoom = this.mode === 'mission' ? this.mission.getCurrentRoom() : null;
    this.atmosphere.setZoneAtmosphere(isOutdoor, curRoom?.accentColor);
    this.atmosphere.update(rawDt, this.gameTime);
    this.effects.updateGpuParticles(rawDt, this.gameTime, this.player.x, this.player.z);
    if (!this.postPrewarmed && this.playerRig.isLoaded() && this.ship.loaded) {
      this.postPrewarmed = true;
      this.post.prewarm();
    }
    this.post.setCinematicState(cinActive, focusDist);
    this.post.render(rawDt);
  }

  private setCutsceneHudHidden(hidden: boolean): void {
    this.hudEl.classList.toggle('hud-cutscene-hidden', hidden);
    this.controlsHintEl.classList.toggle('hud-cutscene-hidden', hidden);
    this.touchControlsEl.classList.toggle('hud-cutscene-hidden', hidden);
    this.missionIntroEl?.classList.toggle('hud-cutscene-hidden', hidden);
    this.objectivePromptEl?.classList.toggle('hud-cutscene-hidden', hidden);

    document.getElementById('waves-hud')?.classList.toggle('hud-cutscene-hidden', hidden);
    document.getElementById('waves-box-banner')?.classList.toggle('hud-cutscene-hidden', hidden);
  }

  private onResize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.quality.getEffectivePixelRatio());
    this.renderer.setSize(w, h);
    this.post.setSize(w, h);
  }

  private flashFade(): void {
    this.screenFadeEl.classList.add('active');
    window.setTimeout(() => this.screenFadeEl.classList.remove('active'), 180);
  }

  private playMusicSafe(state: 'exploration' | 'combat' | 'victory' | 'gameover'): void {
    const a = this.audio as unknown as { playMusic?: (s: string) => void };
    try {
      a.playMusic?.(state);
    } catch {
      // Defensive no-op if audio module is mid-upgrade
    }
  }

  private playStingerSafe(kind: 'room_clear' | 'door_open' | 'enemy_spawn' | 'airlock_open'): void {
    const a = this.audio as unknown as Record<string, (() => void) | undefined>;
    try {
      if (kind === 'room_clear') {
        if (a.playRoomClear) a.playRoomClear();
        else this.audio.playPerfectParry();
      } else if (kind === 'door_open' || kind === 'airlock_open') {
        if (a.playDoorOpen) a.playDoorOpen();
        else this.audio.playParry();
      } else if (kind === 'enemy_spawn') {
        if (a.playEnemySpawn) a.playEnemySpawn();
        else this.audio.playWhoosh(0.85, 0.25);
      }
    } catch {
      // Defensive fallback
    }
  }

  private placePlayerAt(pos: { x: number; z: number; rot: number }): void {
    this.player.reset();
    this.player.x = pos.x;
    this.player.z = pos.z;
    this.player.rotation = pos.rot;
    this.camTarget.set(pos.x, 0, pos.z);
    setRingOutEdgeAwarenessEnabled(this.mission.isInOutdoorZone(pos.z));
  }

  private resetRuntimeVisualState(): void {
    this.ringOut.clear();
    this.effects.clearBloodDecals();
    this.clearEnemies();
    this.playerRig.root.visible = true;
    this.playerRig.root.rotation.set(0, 0, 0);
    this.betweenWaveTimer = 0;
    this.hitStopTimer = 0;
    this.slowMoTimer = 0;
    this.slowMoScale = 1;
    this.shakeAmp = 0;
    this.zoomBoost = 0;
    this.camJoltX = 0;
    this.camJoltZ = 0;
    this.hitFlashAlpha = 0;
    this.blockFlashAlpha = 0;
    this.lowHpVisual = 0;
    this.heartbeatTimer = 0;
    this.lastDeathWasRingOut = false;
    this.playerDeathSequenceTimer = 0;
    this.player.setCinematicInvulnerable(false, 0);
    this.effects.clearAllGroundTelegraphs();
    this.wasPlayerAttackActive = false;
    this.updateScreenFeedback(0.016);
  }

  private refreshWavesBestBadge(): void {
    if (!this.wavesBestBadgeEl) return;
    const best = this.waves.getBestRound();
    this.wavesBestBadgeEl.textContent = best > 0 ? 'BEST: ROUND ' + best : 'BEST: —';
  }

  public startWaves(): void {
    this.setPaused(false);
    if (this.objectivePromptEl) this.objectivePromptEl.classList.add('hidden');
    if (this.missionIntroEl) this.missionIntroEl.classList.add('hidden');
    this.mode = 'waves';
    document.getElementById('stat-collectible-wrap')?.classList.toggle('hidden', true);
    this.kills = 0;
    this.perfectParries = 0;
    this.ship.root.visible = false;
    this.collectibles.setVisible(false);
    this.deathOverlay.classList.add('hidden');
    this.victoryOverlay.classList.add('hidden');
    setRingOutEdgeAwarenessEnabled(false);
    setLevelCollisionResolver((pos, radius) => {
      this.waves.resolveCollision(pos, radius);
    });
    this.resetRuntimeVisualState();
    this.waves.start();
    this.flashFade();
  }

  private restoreShipModeState(): void {
    this.mode = 'mission';
    document.getElementById('stat-collectible-wrap')?.classList.toggle('hidden', false);
    if (this.waves.isActive()) this.waves.stop();
    this.ship.root.visible = true;
    setLevelCollisionResolver((pos, radius) => {
      resolveShipCollision(pos, radius, (doorId) => this.ship.doors.isBlocking(doorId));
    });
    if (this.objectivePromptEl) this.objectivePromptEl.classList.remove('hidden');
  }

  public togglePause(): boolean {
    const isPlaying = this.mode === 'waves' ? this.waves.screen === 'playing' : this.mission.screen === 'playing';
    if (!isPlaying || this.dialogueUI.isActive() || this.captiveNpc.isPanActive()) return false;
    this.setPaused(!this.paused);
    return true;
  }

  public setPaused(next: boolean): void {
    this.paused = next;
    if (this.pauseOverlayEl) {
      this.pauseOverlayEl.classList.toggle('hidden', !next);
    }
    if (this.pauseRetryBtn) {
      this.pauseRetryBtn.classList.toggle('hidden', this.mode !== 'mission');
    }
    this.touchControlsEl.classList.toggle('hud-cutscene-hidden', next);
    if (next) {
      this.input.resetAll();
      this.waves.interactables.setLocked(true);
    }
  }

  private updateObjectivePrompt(): void {
    if (!this.objectivePromptEl || this.mode !== 'mission') return;
    const room = this.mission.getCurrentRoom();
    const cleared = this.mission.clearedRooms.has(room.index);
    const living = this.getLivingEnemies().length;
    let text = '';
    if (room.isOutdoor) {
      text = living > 0 ? 'Break free! Defeat the final wave (watch the edge!)' : 'Outer Hull secured!';
    } else if (!cleared && living > 0) {
      if (room.index === this.captiveNpc.roomIndex) {
        text = 'Defeat Pip\'s captors (' + living + ' remaining)';
      } else {
        text = 'Defeat the alien guards (' + living + ' remaining)';
      }
    } else if (room.index === this.captiveNpc.roomIndex && this.captiveNpc.canInteract()) {
      text = 'Press [E] to talk to Pip — or proceed north';
    } else if (room.exitDoorId === 'door_airlock') {
      text = 'Step through the Airlock to the Outer Hull!';
    } else {
      const nextRoom = SHIP_ROOMS[room.index + 1];
      text = nextRoom ? 'Proceed north to ' + nextRoom.name : 'Escape to the Outer Hull!';
    }
    if (this.objectivePromptEl.textContent !== text) {
      this.objectivePromptEl.textContent = text;
    }
  }

  public startMission(): void {
    this.setPaused(false);
    this.restoreShipModeState();
    this.flashFade();
    this.resetRuntimeVisualState();
    this.dialogueUI.close();
    this.captiveNpc.resetForNewMission();
    this.voiceBarks.reset();
    this.collectibles.setVisible(true);
    this.collectibles.resetForNewMission();
    this.updateCollectibleHud(false);
    this.kills = 0;
    this.perfectParries = 0;
    const startRoom = this.mission.startNewMission();
    this.placePlayerAt(startRoom.checkpointPos);
    this.ship.setRoomLighting(startRoom);
    this.roomBannerEl.textContent = startRoom.name;
    // Show brief non-blocking Mission 1 Breakout intro banner
    if (this.missionIntroEl) {
      this.missionIntroEl.classList.remove('hidden');
      this.missionIntroTimer = 3.8;
    }
    // Immediately begin Room 1 encounter so action starts crisp!
    this.mission.beginRoomEncounter(startRoom);
    this.updateObjectivePrompt();
  }

  public startMissionAtRoom(roomIndex: number): void {
    this.setPaused(false);
    this.restoreShipModeState();
    const idx = Math.max(0, Math.min(SHIP_ROOMS.length - 1, roomIndex));
    this.resetRuntimeVisualState();
    this.dialogueUI.close();
    this.captiveNpc.resetForNewMission();
    this.voiceBarks.reset();
    this.collectibles.setVisible(true);
    this.collectibles.resetForNewMission();
    this.updateCollectibleHud(false);
    this.kills = 0;
    this.perfectParries = 0;
    this.mission.startNewMission();
    for (let i = 0; i < idx; i++) {
      this.mission.clearedRooms.add(i);
    }
    this.mission.checkpointRoomIndex = idx;
    this.mission.currentRoomIndex = idx;
    const room = this.mission.retryFromCheckpoint();
    const spawnPos = room.isOutdoor
      ? { x: 0, z: 9.5, rot: Math.PI }
      : {
          x: (room.triggerBounds.minX + room.triggerBounds.maxX) * 0.5,
          z: room.triggerBounds.maxZ - 0.8,
          rot: Math.PI,
        };
    this.placePlayerAt(spawnPos);
    this.ship.setRoomLighting(room);
    this.roomBannerEl.textContent = room.name;
    this.mission.beginRoomEncounter(room);
  }

  public retryRoom(): void {
    this.flashFade();
    this.resetRuntimeVisualState();
    const room = this.mission.retryFromCheckpoint();
    this.placePlayerAt(room.checkpointPos);
    this.ship.setRoomLighting(room);
    this.roomBannerEl.textContent = room.name;
    if (room.index === 0) {
      this.mission.beginRoomEncounter(room);
    } else {
      this.showCallout('RETRY · ' + room.name, '#fde047');
    }
  }

  public quitToTitle(): void {
    this.setPaused(false);
    this.restoreShipModeState();
    if (this.missionIntroEl) this.missionIntroEl.classList.add('hidden');
    this.missionIntroTimer = 0;
    this.flashFade();
    this.resetRuntimeVisualState();
    this.placePlayerAt(SHIP_ROOMS[0].checkpointPos);
    this.ship.setRoomLighting(SHIP_ROOMS[0]);
    this.mission.showTitle();
  }

  public debugClearCurrentRoom(): void {
    for (const slot of this.getLivingEnemies()) {
      slot.ai.hp = 0;
      slot.ai.state = 'dead';
      this.kills += 1;
      this.mission.recordKill();
    }
    this.mission.onAllEnemiesDefeated();
  }

  private updateCollectibleHud(pop: boolean): void {
    const cs = this.collectibles.getStats();
    if (this.statCollectiblesEl) {
      this.statCollectiblesEl.textContent = cs.missionCount + '/' + cs.totalMissionItems;
    }
    if (pop && this.statCollectibleWrapEl) {
      this.statCollectibleWrapEl.classList.remove('pop');
      void this.statCollectibleWrapEl.offsetWidth;
      this.statCollectibleWrapEl.classList.add('pop');
      window.setTimeout(() => this.statCollectibleWrapEl?.classList.remove('pop'), 260);
    }
  }

  private handleCollectiblePickup(def: CollectibleDef, _stats: CollectibleStats): void {
    const isCore = def.kind === 'goop_core';
    this.audio.playCollectible(def.kind);
    this.effects.spawnSparks(def.x, 0.9, def.z, isCore ? 0xf472b6 : 0x38bdf8, isCore ? 22 : 14, 2.2, 6.2, isCore ? 0.95 : 0.72);
    this.effects.spawnImpactRing(def.x, 0.14, def.z, isCore ? 0xf472b6 : 0x38bdf8, 0.3, isCore ? 2.4 : 1.7, 0.35);
    this.updateCollectibleHud(true);
    this.showCallout(
      isCore ? '+5 GOOP CORE!' : '+1 STAR SHARD',
      isCore ? '#f472b6' : '#38bdf8',
      false,
    );
  }

  private handleMissionScreenChange(screen: MissionScreen, stats: MissionStats): void {
    const playing = screen === 'playing';
    this.titleOverlay.classList.toggle('hidden', screen !== 'title');
    this.deathOverlay.classList.toggle('hidden', screen !== 'gameover');
    this.hudEl.classList.toggle('hidden', !playing);
    this.controlsHintEl.classList.toggle('hidden', !playing);
    this.touchControlsEl.classList.toggle('hidden', !playing);

    if (screen !== 'victory') {
      this.victoryTransitionActive = false;
      this.victoryTransitionElapsed = 0;
      this.victoryFadeTriggered = false;
      this.victoryOverlay.classList.add('hidden');
      this.screenFadeEl.classList.remove('active');
    }

    if (screen === 'gameover') {
      const room = this.mission.getCurrentRoom();
      this.deathTitleEl.textContent = this.lastDeathWasRingOut ? 'LOST IN SPACE' : 'KNOCKED OUT';
      this.deathSubEl.textContent = 'ROOM ' + room.id + '/' + SHIP_ROOMS.length + ' · ' + room.name;
    } else if (screen === 'victory') {
      const totalSec = Math.max(0, Math.floor(stats.elapsedTime));
      const mm = String(Math.floor(totalSec / 60)).padStart(2, '0');
      const ss = String(totalSec % 60).padStart(2, '0');
      this.vicTimeEl.textContent = mm + ':' + ss;
      this.vicKillsEl.textContent = String(stats.kills);
      this.vicParriesEl.textContent = String(stats.perfectParries);
      this.vicDamageEl.textContent = String(stats.damageTaken);
      if (this.vicCollectiblesEl) {
        const cs = this.collectibles.getStats();
        this.vicCollectiblesEl.textContent = cs.missionCount + '/' + cs.totalMissionItems;
      }
      // Smooth cinematic ending transition: slow-mo beat -> camera ease -> fade into Mission Accomplished
      this.victoryOverlay.classList.add('hidden');
      this.victoryTransitionActive = true;
      this.victoryTransitionElapsed = 0;
      this.victoryFadeTriggered = false;
      if (!this.player.isDead()) {
        this.playerRig.triggerEvent('victory');
        this.audio.playGoopyVictory(true);
      }
    }
  }

  private handleEnterRoom(room: RoomDef): void {
    this.clearEnemies();
    this.wave = room.id;
    this.roomBannerEl.textContent = room.name;
    this.ship.setRoomLighting(room);
    this.ship.triggerTeleportFX(room.spawnPads);

    const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || './';
    for (const pad of room.spawnPads) {
      const ai = new EnemyAI(pad.enemyType);
      ai.spawnAt(pad.x, pad.z, { x: this.player.x, z: this.player.z });
      const rig = new GltfCharacterVisual(this.scene, {
        url: base + ai.spec.modelPath,
        role: 'enemy',
        modelScale: ai.spec.modelScale,
        fallback: new EnemyBrawlerRig(this.scene),
      });
      this.enemies.push({ id: this.nextEnemyId++, ai, rig });
      this.effects.spawnImpactRing(pad.x, 0.14, pad.z, 0xe85cff, 0.35, 2.2, 0.38);
    }

    const label = room.isOutdoor
      ? 'FINAL STAND · OUTER HULL'
      : 'ROOM ' + room.id + '/' + SHIP_ROOMS.length + ' · ' + room.name;
    this.showCallout(label, room.isOutdoor ? '#fde047' : '#38bdf8', true);
    this.audio.playWaveStart();
    if (room.isOutdoor) this.audio.playGoopyEmote('goopy_vocal_hup');

    if (room.index === this.captiveNpc.roomIndex) {
      this.captiveNpc.startIntroPan(room, this.camera.position, this.camTarget);
      // Enemies stay frozen mid spawn-in (scale ~0) while the pan runs, so finish their spawn
      // now: the guards flanking captive Pip must be visible in the intro shot.
      if (this.captiveNpc.isPanActive()) {
        for (const slot of this.enemies) slot.ai.finishSpawnAnim();
      }
      this.audio.playGoopyEmote('goopy_vocal_gasp');
      if (this.captiveNpc.isPanActive()) {
  
        this.setCutsceneHudHidden(true);
      }
    }
  }

  private handleClearRoom(room: RoomDef, isFinal: boolean): void {
    this.playerRig.triggerEvent?.('victory');
    if (!isFinal) this.audio.playWaveClear();
    if (isFinal) {
      this.audio.playGoopyVictory(true);
      this.showCallout('MISSION ACCOMPLISHED!', '#fde047', true);
      return;
    }
    // Brief heal between rooms so the campaign has clean pacing
    const heal = 35;
    this.player.hp = Math.min(CONFIG.player.maxHp, this.player.hp + heal);
    this.effects.spawnSparks(this.player.x, 1.1, this.player.z, 0x34ff88, 14, 2, 6, 0.8);
    const isAirlock = room.exitDoorId === 'door_airlock';
    if (room.index === this.captiveNpc.roomIndex) {
      this.captiveNpc.onRoom3Cleared();
    }
    this.showCallout(
      isAirlock ? 'AIRLOCK OPEN — HEAD OUTSIDE!' : 'DOOR UNLOCKED · +35 HP',
      isAirlock ? '#38f5ff' : '#4ade80',
      true,
    );
  }

  public tryInteract(): boolean {
    if (this.mission.screen !== 'playing' || this.dialogueUI.isActive() || this.captiveNpc.isPanActive()) return false;
    if (this.captiveNpc.canInteract() && this.captiveNpc.isPlayerInRange(this.player.x, this.player.z)) {
      this.tryInteractWithNpc();
      return true;
    }
    const near = this.collectibles.getNearestInteractableContainer(this.player.x, this.player.z);
    if (near) {
      return this.collectibles.openContainer(near.id, this.player, {
        onOpen: (c) => {
          this.audio.playContainerOpen(c.kind);
          this.effects.spawnDustPuff(c.x, c.z, 7, 0.48);
          this.effects.spawnSparks(c.x, 0.95, c.z, c.kind === 'crate' ? 0xfef08a : 0x5eead4, 10, 1.4, 3.8, 0.55);
        },
      });
    }
    return false;
  }

  private tryInteractWithNpc(): void {
    if (this.mission.screen !== 'playing' || this.dialogueUI.isActive() || this.captiveNpc.isPanActive()) return;
    if (!this.captiveNpc.canInteract()) return;
    const isFirstTalk = this.captiveNpc.state === 'ready';
    this.player.rotation = Math.atan2(this.captiveNpc.x - this.player.x, this.captiveNpc.z - this.player.z);
    this.captiveNpc.startDialogue(this.player.x, this.player.z);
    this.touchControlsEl.classList.add('hidden');
    this.dialogueUI.open(isFirstTalk ? ENGINE_BAY_CAPTIVE_SCENE : ENGINE_BAY_CAPTIVE_REPEAT_SCENE, SPEAKERS);
  }

  private handleDialogueClosed(): void {
    this.captiveNpc.endDialogue();
    if (this.mission.screen === 'playing') {
      this.touchControlsEl.classList.remove('hidden');
    }
  }

  private restart(): void {
    this.retryRoom();
    return;
    this.ringOut.clear();
    this.playerRig.root.visible = true;
    this.playerRig.root.rotation.set(0, 0, 0);
    this.player.reset();
    this.kills = 0;
    this.perfectParries = 0;
    this.betweenWaveTimer = 0;
    this.hitStopTimer = 0;
    this.slowMoTimer = 0;
    this.slowMoScale = 1;
    this.shakeAmp = 0;
    this.zoomBoost = 0;
    this.camJoltX = 0;
    this.camJoltZ = 0;
    this.hitFlashAlpha = 0;
    this.blockFlashAlpha = 0;
    this.lowHpVisual = 0;
    this.heartbeatTimer = 0;
    this.updateScreenFeedback(0.016);
    this.wasPlayerAttackActive = false;
    this.deathOverlay.classList.add('hidden');
    this.spawnWave(1, false);
    this.showCallout('FIGHT!', '#fde047');
  }

  private showCallout(_text: string, _color: string, _big = false): void {
    // Combat/banner popup words removed per user direction; non-text feedback (sparks, SFX, slow-mo, hit-stop) remains.
  }

  private triggerHitStop(duration: number, shake: number): void {
    this.hitStopTimer = Math.max(this.hitStopTimer, duration);
    this.shakeAmp = Math.max(this.shakeAmp, shake);
    if (shake >= 0.14 || duration >= 0.045) {
      const punch = Math.min(1.0, Math.max(shake * 2.2, duration * 8.0));
      this.post.triggerImpactPunch(punch);
    }
  }

  private step(rawDt: number): void {
    if (this.paused) { this.renderFrame(0); return; }
    if (this.missionIntroTimer > 0) { this.missionIntroTimer = Math.max(0, this.missionIntroTimer - rawDt); if (this.missionIntroTimer <= 0 && this.missionIntroEl) this.missionIntroEl.classList.add('hidden'); }
    const isPlaying = this.mode === 'waves' ? this.waves.screen === 'playing' : this.mission.screen === 'playing';
    if (!isPlaying) {
      let simDt = rawDt;
      if (this.victoryTransitionActive) {
        this.victoryTransitionElapsed += rawDt;
        const t = this.victoryTransitionElapsed;
        // Dramatic slow-mo beat on final kill, then ease back toward normal before fading in the end screen
        simDt = rawDt * (t < 0.65 ? 0.25 : t < 1.15 ? 0.52 : 0.78);
        this.effects.update(simDt);
        this.ringOut.update(simDt);
        if (t >= 1.05 && !this.victoryFadeTriggered) {
          this.victoryFadeTriggered = true;
          this.screenFadeEl.classList.add('active');
        }
        if (t >= 1.48) {
          this.victoryTransitionActive = false;
          this.victoryOverlay.classList.remove('hidden');
          this.screenFadeEl.classList.remove('active');
        }
      }
      if (this.mode === 'waves') {
        this.waves.update(simDt, this.gameTime, this.player, this.camera.position);
      }
      this.gameTime += simDt;
      this.dialogueUI.setPanOverlayVisible(false);
      this.dialogueUI.setInteractPromptVisible(false, false);
      this.captiveNpc.update(simDt, this.player.x, this.player.z, this.camera);
      this.playerRig.update(this.player.getVisualState(false), simDt);
      for (const slot of this.enemies) {
        slot.rig.update(slot.ai.getVisualState(false), simDt);
      }
      this.ship.update(simDt, this.gameTime, this.player, this.camera.position);
      this.arena.update(simDt, this.gameTime, this.player, this.camera.position);
      this.updateCamera(rawDt);
      this.renderFrame(rawDt);
      return;
    }

    this.captiveNpc.update(rawDt, this.player.x, this.player.z, this.camera);
    this.voiceBarks.update(
      rawDt,
      this.player.x,
      this.player.z,
      this.captiveNpc.x,
      this.captiveNpc.z,
      this.captiveNpc.state === 'captive',
      this.dialogueUI.isActive() || this.captiveNpc.isPanActive() || this.mode === 'waves',
    );
    this.dialogueUI.update(rawDt);
    const panActive = this.captiveNpc.isPanActive();
    const dlgActive = this.dialogueUI.isActive();
    const cinActive = this.cinematicCounter.isActive();
    const cutsceneHideHud = panActive || dlgActive || cinActive;
    this.dialogueUI.setPanOverlayVisible(panActive);
    this.setCutsceneHudHidden(cutsceneHideHud);
    const inputLocked = cutsceneHideHud || this.paused;
    this.input.setInputLocked(inputLocked);
    this.waves.interactables.setLocked(inputLocked);
    const isTouch = document.body.classList.contains('touch-device');
    const pipInRange = !cutsceneHideHud && this.captiveNpc.isPlayerInRange(this.player.x, this.player.z);
    const nearContainer =
      !cutsceneHideHud && !pipInRange
        ? this.collectibles.getNearestInteractableContainer(this.player.x, this.player.z)
        : null;
    if (pipInRange) {
      this.dialogueUI.setInteractPromptVisible(true, isTouch, 'TALK TO PIP');
    } else if (nearContainer) {
      this.dialogueUI.setInteractPromptVisible(
        true,
        isTouch,
        nearContainer.kind === 'crate' ? 'OPEN CRATE' : 'OPEN BIN',
      );
    } else {
      this.dialogueUI.setInteractPromptVisible(false, isTouch);
    }

    if (panActive || dlgActive) {
      this.gameTime += rawDt;
      this.input.sampleFrame(); // drain buffered combat inputs while locked
      this.playerRig.update(this.player.getVisualState(false), rawDt);
      for (const slot of this.enemies) {
        slot.rig.update(slot.ai.getVisualState(false), rawDt);
      }
      this.ship.update(rawDt, this.gameTime, this.player, this.camera.position);
      this.arena.update(rawDt, this.gameTime, this.player, this.camera.position);
      this.updateCamera(rawDt);
      this.updateHUD();
      this.renderFrame(rawDt);
      return;
    }

    if (this.input.consumeRestart()) {
      if (this.mode === 'waves') this.startWaves();
      else this.retryRoom();
    }
    if (this.input.consumeLockToggle()) {
      this.cycleLockOn();
    }

    this.shakeAmp *= Math.exp(-CONFIG.camera.shakeDecay * rawDt);
    this.zoomBoost *= Math.exp(-5.5 * rawDt);
    const joltDecay = Math.exp(-CONFIG.hitFeedback.cameraJoltDecay * rawDt);
    this.camJoltX *= joltDecay;
    this.camJoltZ *= joltDecay;

    if (this.hitStopTimer > 0) {
      this.hitStopTimer -= rawDt;
      this.updateScreenFeedback(rawDt * 0.25);
      this.updateCamera(rawDt);
      this.updateHUD();
      this.renderFrame(rawDt);
      return;
    }

    let timeScale = 1.0;
    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - rawDt);
      const fracLeft = this.slowMoTimer / Math.max(0.001, this.slowMoDuration);
      // Hold crisp slow-mo for first 60%, then smoothly ease back to 1.0 over final 40%
      if (fracLeft > 0.4) {
        timeScale = this.slowMoScale;
      } else {
        const ease = 1 - fracLeft / 0.4;
        timeScale = this.slowMoScale + (1.0 - this.slowMoScale) * ease;
      }
      if (this.slowMoTimer <= 0) {
        this.slowMoScale = 1.0;
      }
    }

    if (this.cinematicCounter.isActive()) {
      timeScale *= this.cinematicCounter.getTimeScale();
    }
    const dt = rawDt * timeScale;
    this.gameTime += dt;

    const frame = this.input.sampleFrame();
    const living = this.getLivingEnemies();
    const lockedSlot = this.getLockedEnemy();
    const parriedSlot =
      this.parriedEnemyId !== null
        ? living.find((e) => e.id === this.parriedEnemyId && e.ai.isCounterVulnerable) ?? null
        : null;
    if (this.parriedEnemyId !== null && !parriedSlot) {
      this.parriedEnemyId = null;
    }
    // Ghost of Tsushima-style stick targeting: pick target from movement input direction on strikes & idle
    const stickTarget = this.pickDirectionalTarget(frame.moveX, frame.moveZ, true);
    if (stickTarget) {
      this.softTargetEnemyId = stickTarget.id;
    } else if (Math.hypot(frame.moveX, frame.moveZ) >= 0.16) {
      this.softTargetEnemyId = null;
    }
    const primaryTarget = stickTarget ?? parriedSlot;
    const targetPos = primaryTarget
      ? { x: primaryTarget.ai.x, z: primaryTarget.ai.z, radius: primaryTarget.ai.spec.radius }
      : null;
    const anyCounterVuln =
      (primaryTarget !== null && primaryTarget.ai.isCounterVulnerable) ||
      parriedSlot !== null;

    // 0a. Player death sequence timer: let killing blow + hit-stop + slow-mo + Death anim play before Game Over
    if (this.playerDeathSequenceTimer > 0) {
      this.playerDeathSequenceTimer = Math.max(0, this.playerDeathSequenceTimer - rawDt);
      if (this.playerDeathSequenceTimer <= 0 && this.player.isDead()) {
        if (this.mode === 'waves' && this.waves.screen === 'playing') {
          this.waves.onPlayerDied();
          return;
        }
        if (this.mode === 'mission' && this.mission.screen === 'playing') {
          this.mission.onPlayerDied();
          return;
        }
      }
    }

    // 0. Update Space Ring-Out zero-G drift & player ring-out death delay
    this.ringOut.update(dt);
    const playerDrift = this.ringOut.getEntry('player');
    if (
      playerDrift &&
      !playerDrift.deathTriggered &&
      !this.player.isInvulnerable() &&
      playerDrift.elapsed >= CONFIG.arena.playerRingOutDeathDelay
    ) {
      playerDrift.deathTriggered = true;
      if (this.player.forceRingOutDeath()) {
        this.lastDeathWasRingOut = true;
        this.mission.onPlayerDied();
        return;
      }
    }

    // Apply single buffered input right after a cinematic counter finishes
    if (!this.cinematicCounter.isActive() && this.pendingBufferedInput) {
      if (this.pendingBufferedInput.dodge) frame.dodgeJustPressed = true;
      else if (this.pendingBufferedInput.parry) frame.parryJustPressed = true;
      else if (this.pendingBufferedInput.attack) frame.attackJustPressed = true;
      this.pendingBufferedInput = null;
    }

    // Trigger Ghost-of-Tsushima-style Choreographed Cinematic Counter / Execution!
    if (!this.cinematicCounter.isActive() && !playerDrift && frame.attackJustPressed && anyCounterVuln) {
      const cinTarget =
        parriedSlot ??
        living.find(
          (e) =>
            e.ai.isCounterVulnerable &&
            Math.hypot(e.ai.x - this.player.x, e.ai.z - this.player.z) <= CONFIG.player.counterAttack.range + 1.6,
        ) ??
        null;
      if (
        cinTarget &&
        Math.hypot(cinTarget.ai.x - this.player.x, cinTarget.ai.z - this.player.z) <=
          CONFIG.player.counterAttack.range + 1.6
      ) {
        this.startCinematicCounter(cinTarget);
      }
    }

    // 1. Update Player (frozen during cinematic counter or space ring-out drift)
    if (this.cinematicCounter.isActive()) {
      this.cinematicCounter.recordBufferedInput(
        frame.attackJustPressed,
        frame.parryJustPressed,
        frame.dodgeJustPressed,
      );
      const cinAct = this.cinematicCounter.active!;
      const cinSlot = this.enemies.find((e) => e.id === cinAct.enemyId) ?? null;
      if (!cinSlot || cinSlot.ai.isDead()) {
        this.cleanupCinematicState(cinSlot);
      } else {
        this.cinematicCounter.step(
          dt,
          (px, pz, pRot, ex, ez, eRot) => {
            this.player.x = px;
            this.player.z = pz;
            this.player.vx = 0;
            this.player.vz = 0;
            this.player.rotation = pRot;
            this.player.state = 'idle';
            this.player.currentAttack = null;
            cinSlot.ai.x = ex;
            cinSlot.ai.z = ez;
            cinSlot.ai.vx = 0;
            cinSlot.ai.vz = 0;
            cinSlot.ai.rotation = eRot;
          },
          (contact, dmg, isFinal, contactIndex) => {
            const dx = cinSlot.ai.x - this.player.x;
            const dz = cinSlot.ai.z - this.player.z;
            const d = Math.hypot(dx, dz) || 1;
            // Spawn impact VFX & blood right AT Goopy's actual striking fist world contact point!
            this.playerRig.getFistWorldPos(contact.hand, this.curFistPos);
            const impactX = this.curFistPos.x;
            const impactY = Math.max(0.45, this.curFistPos.y);
            const impactZ = this.curFistPos.z;
            const logFrame = Number((cinAct.elapsed * 30).toFixed(2));
            if (isFinal) {
              this.audio.playCounterFinal();
              this.audio.playGoopyAttack('HAYMAKER');
              this.cinematicAudioLog.push({ frame: logFrame, elapsed: cinAct.elapsed, event: 'counter_final', hand: contact.hand });
            } else {
              this.audio.playCounterHit(contactIndex);
              this.audio.playEnemyHurt(cinSlot.ai.archetypeId);
              this.audio.playGoopyAttack(contactIndex % 2 === 0 ? 'JAB' : 'CROSS');
              this.cinematicAudioLog.push({ frame: logFrame, elapsed: cinAct.elapsed, event: 'counter_hit', hand: contact.hand });
            }
            cinSlot.rig.triggerHitFlash(0.038, 0.09);
            cinSlot.rig.triggerCinematicImpact(dx / d, dz / d, contact.strength);
            const isSlamHand = isFinal && (cinAct.spec.id.endsWith('_exec_b') || cinAct.spec.id.includes('_duckslam') || cinAct.spec.id.includes('_spintoss'));
            this.fistFlames.triggerContactFlare(
              isSlamHand ? 'both' : contact.hand,
              this.curFistPos,
              dx / d,
              dz / d,
              isFinal || contact.strength === 'heavy' || contact.strength === 'counter',
            );
            this.effects.spawnSparks(
              impactX,
              impactY,
              impactZ,
              contact.sparkColor,
              isFinal ? 12 : 7,
              2.8,
              isFinal ? 8.2 : 5.8,
              isFinal ? 0.68 : 0.50,
            );
            this.effects.spawnBloodSpurt(
              impactX,
              impactY,
              impactZ,
              dx / d,
              dz / d,
              contact.decapitate ? 'fountain' : isFinal ? 'brutal' : 'heavy',
            );
            if (contact.boneCrack) {
              this.audio.playBoneCrack();
              this.audio.playBloodBurst();
              this.cinematicAudioLog.push({ frame: logFrame, elapsed: cinAct.elapsed, event: 'bone_crack', hand: contact.hand });
            }
            if (contact.decapitate && !cinSlot.ai.decapitated) {
              cinSlot.ai.decapitated = true;
              this.audio.playDecapitation();
              this.cinematicAudioLog.push({ frame: logFrame, elapsed: cinAct.elapsed, event: 'decapitation', hand: contact.hand });
              const headClone = cinSlot.rig.cloneDetachedHead();
              this.effects.spawnDecapitatedHead(
                headClone,
                impactX,
                impactY + 0.25,
                impactZ,
                (dx / d) * 7.8 + (Math.random() - 0.5) * 2.8,
                6.8,
                (dz / d) * 7.8 + (Math.random() - 0.5) * 2.8,
                (pos, r) => resolveArenaCollision(pos, r),
              );
              this.showCallout('DECAPITATED!', '#ef4444', true);
            }
            // Tick down HP visibly per hit (hold at 1 until final blow / execution finish)
            const floorHp = cinAct.spec.isExecution && isFinal ? 1 : 1;
            cinSlot.ai.hp = Math.max(floorHp, cinSlot.ai.hp - dmg);
            this.triggerHitStop(contact.hitStop, contact.shake);
            this.camJoltX = (dx / d) * (isFinal ? 0.42 : 0.18);
            this.camJoltZ = (dz / d) * (isFinal ? 0.42 : 0.18);
          },
          (doneSpec, buffered) => {
            this.player.setCinematicInvulnerable(false, CONFIG.cinematicCounter.postInvulnGrace);
            this.effects.setCinematicMode(false);
            this.playerRig.setCinematicClip(null);
            cinSlot.rig.setCinematicClip(null);
            this.slowMoTimer = 0;
            this.slowMoScale = 1;
            this.player.vx = 0;
            this.player.vz = 0;
            resolveArenaCollision(this.player, CONFIG.player.radius);

            if (buffered.attack || buffered.parry || buffered.dodge) {
              this.pendingBufferedInput = buffered;
            }
            const dx = cinSlot.ai.x - this.player.x;
            const dz = cinSlot.ai.z - this.player.z;
            const d = Math.hypot(dx, dz) || 1;
            // For SpinToss wall_toss, guarantee toss velocity matches the exact spin exit tangent (act.dirX, act.dirZ)!
            const dir =
              doneSpec.finishType === 'wall_toss'
                ? { x: cinAct.dirX, z: cinAct.dirZ }
                : { x: dx / d, z: dz / d };

            if (doneSpec.isExecution) {
              if (this.lockedEnemyId === cinSlot.id) {
                this.lockedEnemyId = null;
              }
              // Trigger clean KO through standard enemy death flow
              const deathEvents: EnemyEvents = {
                onDeath: (pos) => {
                  this.kills++;
                  if (this.mode === 'waves') this.waves.onEnemyKilled(cinSlot.id, true, cinSlot.ai.x, cinSlot.ai.z);
                  else this.mission.recordKill();
                  this.audio.playEnemyDeath(cinSlot.ai.archetypeId);
                  this.effects.spawnSparks(pos.x, 1.0, pos.z, 0x94a3b8, 16, 4, 11, 0.95);
                  this.effects.spawnDustPuff(pos.x, pos.z, 8, 0.55);
                  this.onAllEnemiesDefeatedCheck();
                },
              };
              const isOutdoorNow = this.mode === 'mission' && this.mission.isInOutdoorZone(cinSlot.ai.z);
              const launchKb =
                doneSpec.finishType === 'wall_toss' ? 19.5 :
                doneSpec.finishType === 'uppercut_launch' ? 13.5 :
                doneSpec.finishType === 'space_launch' ? 16.5 : 3.0;
              cinSlot.ai.takeHit(999, 100, dir, launchKb, 'counter', deathEvents);
              if (doneSpec.finishType === 'space_launch' && isOutdoorNow) {
                const entry = this.ringOut.startDrift(
                  'enemy:' + cinSlot.id,
                  cinSlot.ai.x,
                  cinSlot.ai.z,
                  dir.x * CONFIG.cinematicCounter.spaceLaunchSpeed,
                  dir.z * CONFIG.cinematicCounter.spaceLaunchSpeed,
                  cinSlot.ai.rotation,
                );
                entry.vy = CONFIG.cinematicCounter.spaceLaunchUpSpeed;
                this.showCallout('LAUNCHED!', '#fde047', true);
              } else if (doneSpec.finishType === 'wall_toss') {
                cinSlot.ai.launchPhysics(dir.x * 19.5, 4.6, dir.z * 19.5, 11.0);
                this.showCallout('SPIN TOSSED!', '#fb923c', true);
              } else if (doneSpec.finishType === 'uppercut_launch') {
                cinSlot.ai.launchPhysics(dir.x * 13.5, 6.8, dir.z * 13.5, 12.0);
                if (!cinSlot.ai.decapitated) this.showCallout('UPPERCUT KO!', '#fde047', true);
              } else if (doneSpec.finishType === 'space_launch') {
                cinSlot.ai.launchPhysics(dir.x * 18.0, 5.2, dir.z * 18.0, 10.0);
                this.showCallout('LAUNCHED!', '#fde047', true);
              } else {
                if (!cinSlot.ai.decapitated) this.showCallout('FLATTENED!', '#fb923c', true);
              }
            } else {
              // Normal counter finishes with crisp pushback / wall-toss / uppercut launch + grounded recovery beat!
              cinSlot.ai.isCounterVulnerable = false;
              cinSlot.ai.guard = Math.min(cinSlot.ai.spec.maxGuard * 0.65, cinSlot.ai.guard);
              if (doneSpec.finishType === 'wall_toss') {
                cinSlot.ai.launchPhysics(dir.x * 19.5, 4.6, dir.z * 19.5, 10.5);
                cinSlot.ai.setKnockdownOnLand(0.65, 1.0);
              } else if (doneSpec.finishType === 'uppercut_launch') {
                cinSlot.ai.launchPhysics(dir.x * 12.5, 6.4, dir.z * 12.5, 11.0);
                cinSlot.ai.setKnockdownOnLand(0.65, 1.0);
              } else {
                cinSlot.ai.takeHit(1, 0, dir, 10.5, 'counter', {});
                cinSlot.ai.launchPhysics(dir.x * 11.5, 2.8, dir.z * 11.5, 6.0);
                cinSlot.ai.setKnockdownOnLand(0.60, 0.95);
              }
            }
            this.onAllEnemiesDefeatedCheck();
            if (!this.player.isDead()) this.audio.playGoopyVictory();
          },
          (contact, isFinal) => {
            // Anticipation whoosh 3 frames before impact!
            this.audio.playWhoosh(isFinal ? 0.72 : 1.15, isFinal ? 0.24 : 0.16);
            const logFrame = Number((cinAct.elapsed * 30).toFixed(2));
            this.cinematicAudioLog.push({ frame: logFrame, elapsed: cinAct.elapsed, event: 'windup_whoosh', hand: contact.hand });
          },
          (spinKind, intensity, pitch) => {
            const logFrame = Number((cinAct.elapsed * 30).toFixed(2));
            if (spinKind === 'grab') {
              this.audio.playGoopyAttack('JAB');
              this.audio.playWhoosh(pitch, 0.18);
              this.cinematicAudioLog.push({ frame: logFrame, elapsed: cinAct.elapsed, event: 'spin_grab', hand: 'left' });
            } else if (spinKind === 'spin_whoosh') {
              this.audio.playWhoosh(pitch, intensity);
              this.cinematicAudioLog.push({ frame: logFrame, elapsed: cinAct.elapsed, event: 'spin_whoosh', hand: 'both' });
            } else if (spinKind === 'release') {
              this.audio.playWhoosh(pitch, intensity);
              this.cinematicAudioLog.push({ frame: logFrame, elapsed: cinAct.elapsed, event: 'spin_release', hand: 'both' });
            }
          },
        );
      }
    } else if (!playerDrift) this.player.update(
      this.mode === 'waves' ? dt * this.waves.getPlayerSpeedMult() : dt,
      this.gameTime,
      frame,
      targetPos,
      lockedSlot !== null,
      anyCounterVuln,
      {
        onHeavyChargeStart: (pos) => {
          this.audio.playHeavyCharge();
          this.audio.playGoopyCharge();
          this.effects.spawnImpactRing(pos.x, 0.14, pos.z, 0xfb923c, 0.28, 1.35, 0.22, false);
        },
        onSwing: (atk, pos, rot) => {
          const pitch =
            atk.name === 'COUNTER' ? 0.72 :
            atk.name === 'HAYMAKER' ? 0.8 :
            atk.name === 'HOOK' ? 0.95 : 1.18;
          this.audio.playWhoosh(pitch, atk.name === 'COUNTER' ? 0.3 : 0.2);
          this.audio.playGoopyAttack(atk.name);
          const color =
            atk.name === 'COUNTER' ? 0xfde047 :
            atk.name === 'HAYMAKER' ? 0xfb923c :
            atk.name === 'HOOK' ? 0xffd166 : 0xffffff;
          this.effects.spawnPunchStreak(
            pos.x,
            0.95,
            pos.z,
            rot,
            color,
            atk.name === 'COUNTER' ? 1.55 : atk.name === 'HAYMAKER' ? 1.3 : 0.95,
          );
        },
        onDodge: (pos) => {
          this.audio.playDodge();
          this.audio.playGoopyDodge();
          this.effects.spawnImpactRing(pos.x, 0.1, pos.z, 0x94a3b8, 0.3, 1.15, 0.18);
          this.effects.spawnDustPuff(pos.x, pos.z, 7, 0.35);
        },
        onParrySlap: () => {
          this.audio.playWhoosh(1.45, 0.12);
        },
        onMashLockout: () => {
          this.audio.playMashLockout();
          this.showCallout('NO MASH!', '#94a3b8');
        },
        onNoStamina: () => {
          this.audio.playMashLockout();
          this.showCallout('LOW STAMINA', '#f87171');
        },
      },
      this.mode === 'mission' && this.mission.isInOutdoorZone(this.player.z),
    );

    // Crisp metal deck footsteps on Goopy's walk/run contacts + heavier clank on dodge-roll landing
    const activeRoom = this.mode === 'mission' ? getRoomContaining(this.player.x, this.player.z) : null;
    const isOutdoorHull = Boolean(activeRoom?.isOutdoor);
    const isDodgingNow = this.player.state === 'dodge';
    if (this.wasPlayerDodging && !isDodgingNow && !this.cinematicCounter.isActive() && !playerDrift) {
      this.audio.playDodgeLand(0.36, isOutdoorHull);
    }
    this.wasPlayerDodging = isDodgingNow;

    // Animation-driven footsteps: consume exact foot.L / foot.R plant events from Goopy's rig
    if (!this.cinematicCounter.isActive() && !playerDrift && this.player.state === 'move') {
      const stepEvt = this.playerRig.consumeFootstep();
      if (stepEvt) {
        const moveSpeed = Math.hypot(this.player.vx, this.player.vz);
        const speedFrac = Math.min(1.15, moveSpeed / CONFIG.player.moveSpeed);
        this.audio.playFootstep(0.18 + Math.min(1, speedFrac) * 0.14, { outdoor: isOutdoorHull });
        if (this.footstepLog.length >= 80) this.footstepLog.shift();
        this.footstepLog.push({
          t: Number(this.gameTime.toFixed(3)),
          foot: stepEvt.foot,
          footY: Number(stepEvt.footY.toFixed(4)),
          speed: Number(moveSpeed.toFixed(2)),
          clip: stepEvt.clip,
          clipTime: Number(stepEvt.clipTime.toFixed(3)),
          timeScale: Number(stepEvt.timeScale.toFixed(3)),
          outdoor: isOutdoorHull,
        });
      }
    } else {
      this.playerRig.consumeFootstep();
    }

    // 2. Assign Ghost of Tsushima-style Attack Tokens (fair multi-enemy rhythm!)
    const maxTokens = this.cinematicCounter.isActive()
      ? 0
      : this.wave >= CONFIG.waves.highWaveThreshold
        ? CONFIG.waves.highWaveMaxAttackers
        : CONFIG.waves.baseMaxAttackers;
    const tokenHolders = new Set<number>();

    // Active attackers retain their token until they finish swinging (except during cinematic counters)
    if (!this.cinematicCounter.isActive()) {
      for (const slot of living) {
        if (slot.ai.isAttacking()) {
          tokenHolders.add(slot.id);
        }
      }
    } else {
      for (const slot of living) {
        if (slot.id !== this.cinematicCounter.active?.enemyId && slot.ai.isAttacking()) {
          slot.ai.cancelAttack(0.8);
          this.effects.clearGroundTelegraph('enemy:' + slot.id);
        }
      }
    }
    // Fill remaining tokens with closest non-staggered enemies
    if (tokenHolders.size < maxTokens) {
      const candidates = living
        .filter((s) => !tokenHolders.has(s.id) && s.ai.state !== 'stagger' && s.ai.state !== 'hitstun')
        .sort(
          (a, b) =>
            Math.hypot(a.ai.x - this.player.x, a.ai.z - this.player.z) -
            Math.hypot(b.ai.x - this.player.x, b.ai.z - this.player.z),
        );
      for (const c of candidates) {
        if (tokenHolders.size >= maxTokens) break;
        tokenHolders.add(c.id);
      }
    }

    // 3. Update All Enemies
    const makeEnemyEvents = (slot?: EnemySlot): EnemyEvents => ({
      onWallBounce: (pos, normal, speed, y) => {
        const intensity = Math.min(1.2, speed / 7.5);
        this.audio.playWallThud(intensity);
        this.audio.playBloodBurst();
        this.effects.spawnWallSlamImpact(pos.x, y, pos.z, normal.x, normal.z);
        this.triggerHitStop(0.042, 0.13 * intensity);
        this.showCallout('WALL SLAM!', '#fb923c');
      },
      onFloorSlam: (pos, speed) => {
        this.audio.playWallThud(Math.min(0.85, speed / 9));
        this.effects.spawnDustPuff(pos.x, pos.z, 5, 0.38);
        this.effects.spawnFloorBloodSplat(pos.x, pos.z, 0.45);
      },
      onWindupStart: (step, _isFirst, pos) => {
        const scaleRatio = slot ? slot.ai.spec.modelScale / 1.38 : 1.0;
        const glintY = 0.95 * scaleRatio + 0.18;
        const glintScale = slot?.ai.archetypeId === 'trickster' ? 0.78 : scaleRatio;
        const glintDur = Math.min(0.18, step.windup * 0.72);
        this.effects.spawnWindupGlint(
          pos.x,
          glintY,
          pos.z,
          step.unblockable,
          glintScale,
          glintDur,
          Boolean(step.isFeint),
        );
        if (step.unblockable) {
          this.audio.playUnblockableWarning();
          this.showCallout('DODGE!', '#f87171');
        } else {
          this.audio.playTelegraph(0.26);
        }
      },
      onSwingActive: (step, pos, rot) => {
        this.audio.playEnemyWhoosh(slot?.ai.archetypeId ?? 'brute', step.unblockable);
        this.effects.spawnPunchStreak(
          pos.x,
          1.1,
          pos.z,
          rot,
          step.unblockable ? 0xef4444 : 0xfde047,
          step.unblockable ? 1.45 : 1.1,
        );
      },
      onDeath: (pos) => {
        this.kills++;
        if (this.mode === 'waves' && slot) {
          const atkName = this.player.currentAttack?.name;
          const isFinisher = atkName === 'COUNTER' || atkName === 'HAYMAKER' || atkName === 'HOOK';
          this.waves.onEnemyKilled(slot.id, isFinisher, slot.ai.x, slot.ai.z);
        } else {
          this.mission.recordKill();
        }
        this.audio.playEnemyDeath(slot?.ai.archetypeId);
        this.effects.spawnSparks(pos.x, 1.0, pos.z, 0x94a3b8, 20, 4, 12, 1.1);
        this.effects.spawnImpactRing(pos.x, 0.12, pos.z, 0x64748b, 0.4, 3.0, 0.35);
        this.effects.spawnDustPuff(pos.x, pos.z, 10, 0.6);
        const remaining = this.getLivingEnemies().length;
        if (remaining === 0) {
          this.onAllEnemiesDefeatedCheck();
        } else {
          this.showCallout('KO!', '#4ade80');
        }
      },
    });

    for (const slot of this.enemies) {
      if (this.cinematicCounter.active?.enemyId === slot.id) continue;
      if (this.mode === 'waves' && this.waves.isEnemyBreaching(slot.id)) continue;
      const enemyDt = this.mode === 'waves' ? dt * this.waves.getEnemySpeedMult(slot.id) : dt;
      slot.ai.update(
        enemyDt,
        { x: this.player.x, z: this.player.z },
        !this.player.isDead(),
        makeEnemyEvents(slot),
        tokenHolders.has(slot.id),
      );

      // Update or clear ground telegraphs for unblockable shockwave / dive attacks
      const tKey = 'enemy:' + slot.id;
      const step = slot.ai.currentStep;
      if (
        !slot.ai.isDead() &&
        !this.cinematicCounter.isActive() &&
        slot.ai.state === 'attack_windup' &&
        step &&
        (step.hitShape === 'shockwave' || step.hitShape === 'dive')
      ) {
        const fillProgress = Math.min(1, slot.ai.getStateTimer() / Math.max(0.01, step.windup));
        const rad =
          step.hitShape === 'shockwave'
            ? (step.shockwaveMaxRadius ?? step.range)
            : (step.diveLandingRadius ?? 1.45);
        this.effects.updateGroundTelegraph(tKey, slot.ai.attackTargetX, slot.ai.attackTargetZ, rad, fillProgress, 0xef4444);
      } else {
        this.effects.clearGroundTelegraph(tKey);
      }

      // Launch visible expanding floor shockwave right when ground-pound contact frames begin
      if (
        !slot.ai.isDead() &&
        !this.cinematicCounter.isActive() &&
        step?.hitShape === 'shockwave' &&
        !slot.ai.shockwaveLaunched &&
        slot.ai.isInContactFrames()
      ) {
        slot.ai.shockwaveLaunched = true;
        const startR = step.shockwaveStartRadius ?? 0.55;
        const maxR = step.shockwaveMaxRadius ?? step.range;
        const delay = step.hitDelay ?? 0.05;
        const expandDur = Math.max(0.12, step.active - delay);
        this.effects.spawnGroundPoundShockwave(slot.ai.attackTargetX, slot.ai.attackTargetZ, startR, maxR, expandDur);
        this.audio.playPunchHit('heavy');
        this.shakeAmp = Math.max(this.shakeAmp, 0.24);
      }
    }

    // 4. Entity separation (player <-> enemies, and enemy <-> enemy so they never overlap)
    const livingNow = this.getLivingEnemies().filter((s) => this.mode !== 'waves' || !this.waves.isEnemyBreaching(s.id));
    if (!this.player.isDead()) {
      for (const slot of livingNow) {
        if (this.cinematicCounter.active?.enemyId === slot.id) continue;
        resolveEntitySeparation(this.player, CONFIG.player.radius, slot.ai, slot.ai.spec.radius);
      }
    }
    for (let i = 0; i < livingNow.length; i++) {
      for (let j = i + 1; j < livingNow.length; j++) {
        resolveEntitySeparation(
          livingNow[i].ai,
          livingNow[i].ai.spec.radius * 1.12,
          livingNow[j].ai,
          livingNow[j].ai.spec.radius * 1.12,
        );
      }
    }

    // 4a. Mode update (Waves vs Story Mission)
    const playerOutdoors = this.mode === 'mission' && this.mission.isInOutdoorZone(this.player.z);
    setRingOutEdgeAwarenessEnabled(playerOutdoors);
    if (this.mode === 'waves') {
      this.waves.update(dt, this.gameTime, this.player, this.camera.position);
    } else {
      this.mission.update(dt, this.player.x, this.player.z);
    }

    // 4b. Space Ring-Out checks (ONLY outdoors on the floating space platform!)
    if (playerOutdoors && !this.cinematicCounter.isActive() && !this.player.isInvulnerable() && !this.player.isDead() && !this.ringOut.isDrifting('player') && SpaceRingOutManager.isPastEdge(this.player.x, this.player.z)) {
      this.ringOut.startDrift('player', this.player.x, this.player.z, this.player.vx, this.player.vz, this.player.rotation);
      this.audio.playRingOut();
      this.audio.playPlayerDeath();
      this.effects.spawnSparks(this.player.x, 0.5, this.player.z, 0x38bdf8, 16, 3, 9, 1.0);
      this.showCallout('LOST IN SPACE!', '#38bdf8', true);
    }

    if (this.mode === 'mission') for (const slot of livingNow) {
      if (!this.mission.isInOutdoorZone(slot.ai.z)) continue;
      const key = 'enemy:' + slot.id;
      if (!this.ringOut.isDrifting(key) && SpaceRingOutManager.isPastEdge(slot.ai.x, slot.ai.z)) {
        this.ringOut.startDrift(key, slot.ai.x, slot.ai.z, slot.ai.vx, slot.ai.vz, slot.ai.rotation);
        this.audio.playRingOut();
        this.effects.spawnSparks(slot.ai.x, 0.6, slot.ai.z, 0x38bdf8, 18, 4, 10, 1.1);
        slot.ai.forceRingOutKill(makeEnemyEvents(slot));
        if (this.getLivingEnemies().length > 0) {
          this.showCallout('RING OUT!', '#38bdf8', true);
        }
      }
    }

    // 5. Hit resolution: Player -> Strict Single Target (Counter ONLY hits the parried enemy!)
    if (
      this.player.state === 'attack_active' &&
      this.player.currentAttack &&
      !this.player.hitDealtThisSwing &&
      livingNow.length > 0
    ) {
      const atk = this.player.currentAttack;
      let targetSlot: EnemySlot | null = null;

      if (atk.name === 'COUNTER') {
        // Strictly target ONLY the enemy that was parried / guard-broken!
        const strictParried =
          this.parriedEnemyId !== null
            ? livingNow.find((e) => e.id === this.parriedEnemyId && e.ai.isCounterVulnerable) ?? null
            : null;
        const candidate =
          strictParried ??
          livingNow
            .filter((e) => e.ai.isCounterVulnerable)
            .sort(
              (a, b) =>
                Math.hypot(a.ai.x - this.player.x, a.ai.z - this.player.z) -
                Math.hypot(b.ai.x - this.player.x, b.ai.z - this.player.z),
            )[0] ??
          null;

        if (
          candidate &&
          isHitInArc(this.player, candidate.ai, candidate.ai.spec.radius, atk.range, atk.arcRad)
        ) {
          targetSlot = candidate;
        }
      } else {
        // Normal punches & heavies hit ONLY one target in the fist's arc (prefer locked target, else closest)
        const inArc = livingNow.filter((e) =>
          isHitInArc(this.player, e.ai, e.ai.spec.radius, atk.range, atk.arcRad),
        );
        if (inArc.length > 0) {
          const lockedInArc =
            this.lockedEnemyId !== null ? inArc.find((e) => e.id === this.lockedEnemyId) : undefined;
          if (lockedInArc) {
            targetSlot = lockedInArc;
          } else {
            inArc.sort(
              (a, b) =>
                Math.hypot(a.ai.x - this.player.x, a.ai.z - this.player.z) -
                Math.hypot(b.ai.x - this.player.x, b.ai.z - this.player.z),
            );
            targetSlot = inArc[0];
          }
        }
      }

      if (targetSlot) {
        const slot = targetSlot;
        this.player.hitDealtThisSwing = true;
        if (atk.name === 'COUNTER' && this.parriedEnemyId === slot.id) {
          this.parriedEnemyId = null;
        }

        const dx = slot.ai.x - this.player.x;
        const dz = slot.ai.z - this.player.z;
        const d = Math.hypot(dx, dz) || 1;
        const dir = { x: dx / d, z: dz / d };
        const toPlayer = { x: -dx / d, z: -dz / d };
        const impactX = (this.player.x + slot.ai.x) * 0.5;
        const impactZ = (this.player.z + slot.ai.z) * 0.5;

        const strength =
          atk.name === 'COUNTER' ? 'counter' :
          atk.name === 'HAYMAKER' ? 'heavy' :
          atk.name === 'HOOK' ? 'finisher' : 'light';

        const dmgScale = this.mode === 'waves'
          ? (this.waves.isInstaKoActive() ? 50 : this.waves.getPlayerDamageMult())
          : 1;
        const outcome = slot.ai.takeHit(
          Math.round(atk.damage * dmgScale),
          atk.guardDamage ?? 18,
          dir,
          atk.knockback,
          strength,
          makeEnemyEvents(slot),
        );
        if (this.mode === 'waves' && outcome !== 'blocked' && outcome !== 'block_counter') {
          this.waves.onPlayerHitEnemy();
        }

        if (!slot.ai.isDead() && outcome !== 'blocked' && outcome !== 'block_counter') {
          this.audio.playEnemyHurt(slot.ai.archetypeId);
        }
        if (outcome === 'blocked') {
          this.audio.playBlock();
          this.effects.spawnSparks(impactX, 1.05, impactZ, 0xa78bfa, 9, 4, 8, 0.9);
          this.triggerHitStop(CONFIG.feel.hitStopEnemyBlock, CONFIG.feel.shakeBlock);
          this.showCallout('BLOCKED', '#c4b5fd');
        } else if (outcome === 'block_counter') {
          this.audio.playParry();
          this.player.onShovedBack(toPlayer);
          slot.rig.triggerEvent?.('deflect_shove');
          this.effects.spawnSparks(impactX, 1.05, impactZ, 0xf87171, 14, 5, 11, 1.1);
          this.effects.spawnImpactRing(impactX, 0.14, impactZ, 0xa78bfa, 0.35, 2.2, 0.24);
          this.triggerHitStop(CONFIG.feel.hitStopParry, CONFIG.feel.shakeParry);
          this.showCallout('DEFLECTED!', '#f87171');
        } else if (outcome === 'poise_through') {
          slot.rig.triggerHitFlash();
          this.audio.playPunchHit('light');
          this.effects.spawnSparks(impactX, 1.05, impactZ, 0xfb923c, 10, 4, 9, 0.95);
          this.triggerHitStop(CONFIG.feel.hitStopLight * 0.7, CONFIG.feel.shakeLight);
          this.showCallout('ARMOR!', '#fb923c');
        } else if (outcome === 'guard_break') {
          this.parriedEnemyId = slot.id;
          slot.rig.triggerHitFlash();
          this.audio.playPunchHit('heavy');
          this.audio.playGuardBreak();
          this.audio.playStagger();
          this.effects.spawnPunchImpact(impactX, impactZ, 'counter');
          this.triggerHitStop(CONFIG.feel.hitStopHeavy, CONFIG.feel.shakeHeavy);
          this.showCallout('GUARD BREAK!', '#fde047', true);
        } else {
          slot.rig.triggerHitFlash();
          this.audio.playPunchHit(strength);
          this.effects.spawnPunchImpact(impactX, impactZ, strength);
          const bloodLevel =
            outcome === 'killed' ? 'brutal' :
            strength === 'heavy' || strength === 'counter' ? 'heavy' :
            strength === 'finisher' ? 'heavy' : 'light';
          this.effects.spawnBloodSpurt(slot.ai.x, 1.05, slot.ai.z, dir.x, dir.z, bloodLevel);
          if (bloodLevel !== 'light') this.audio.playBloodBurst();

          if (strength === 'counter') {
            this.slowMoTimer = 0;
            this.slowMoScale = 1;
            this.triggerHitStop(CONFIG.feel.hitStopCounter, CONFIG.feel.shakeCounter);
            this.showCallout('COUNTER!', '#fde047', true);
          } else if (strength === 'heavy') {
            this.triggerHitStop(CONFIG.feel.hitStopHeavy, CONFIG.feel.shakeHeavy);
          } else if (strength === 'finisher') {
            this.triggerHitStop(CONFIG.feel.hitStopComboFinisher, CONFIG.feel.shakeComboFinisher);
          } else {
            this.triggerHitStop(CONFIG.feel.hitStopLight, CONFIG.feel.shakeLight);
          }
        }
      }

    }

    // 6. Hit resolution: Enemies -> Player (never during cinematic counters; only during visible contact frames)
    if (!this.player.isDead() && !this.cinematicCounter.isActive()) {
      for (const slot of livingNow) {
        if (!slot.ai.isInContactFrames() || !slot.ai.currentStep || slot.ai.hitDealtThisSwing) continue;
        const step = slot.ai.currentStep;

        let inVolume = false;
        let slamDist: number | null = null;
        let currentRingRadius: number | null = null;

        if (step.hitShape === 'shockwave') {
          currentRingRadius = slot.ai.getShockwaveCurrentRadius();
          const maxR = step.shockwaveMaxRadius ?? step.range;
          slamDist = Math.hypot(this.player.x - slot.ai.attackTargetX, this.player.z - slot.ai.attackTargetZ);
          const playerEdgePad = CONFIG.player.radius * 0.65;
          inVolume = slamDist <= currentRingRadius + playerEdgePad && slamDist <= maxR + playerEdgePad;
        } else if (step.hitShape === 'dive') {
          const landingRad = step.diveLandingRadius ?? 1.45;
          slamDist = Math.hypot(this.player.x - slot.ai.attackTargetX, this.player.z - slot.ai.attackTargetZ);
          inVolume =
            isEnemyHitInArc(slot.ai, this.player, CONFIG.player.radius, step.range, step.arcRad) &&
            slamDist <= landingRad + CONFIG.player.radius * 0.65;
        } else {
          inVolume = isEnemyHitInArc(slot.ai, this.player, CONFIG.player.radius, step.range, step.arcRad);
        }

        if (!inVolume) continue;

        const outcome = this.player.evaluateIncomingHit(this.gameTime, step.unblockable);

        if (outcome === 'dodged') {
          slot.ai.hitDealtThisSwing = true;
          if (!this.player.isCinematicOrGraceInvulnerable()) {
            this.showCallout('EVADE', '#38bdf8');
          }
        } else {
          slot.ai.hitDealtThisSwing = true;
          const dx = this.player.x - slot.ai.x;
          const dz = this.player.z - slot.ai.z;
          const d = Math.hypot(dx, dz) || 1;
          const toPlayer = { x: dx / d, z: dz / d };
          const toEnemy = { x: -dx / d, z: -dz / d };
          const midX = (this.player.x + slot.ai.x) * 0.5;
          const midZ = (this.player.z + slot.ai.z) * 0.5;

          if (outcome === 'perfect_parry') {
            this.perfectParries++;
            this.parriedEnemyId = slot.id;
            this.player.onSuccessfulParry(true);
            slot.ai.onParried(true, toEnemy);
            this.playerRig.triggerEvent?.('perfect_parry');
            slot.rig.triggerEvent?.('parried');
            this.audio.playPerfectParry();
            this.audio.playSlowMoWhoosh();
            this.audio.playGoopyParry(true);
            this.effects.spawnPerfectParryBurst(midX, midZ);
            this.triggerHitStop(CONFIG.feel.hitStopPerfectParry, CONFIG.feel.shakePerfectParry);
            this.slowMoScale = CONFIG.feel.perfectParrySlowMoScale;
            this.slowMoDuration = CONFIG.feel.perfectParrySlowMoDuration;
            this.slowMoTimer = CONFIG.feel.perfectParrySlowMoDuration;
            this.zoomBoost = CONFIG.camera.perfectParryZoom;
            this.showCallout('PERFECT', '#fde047', false);
          } else if (outcome === 'parry') {
            this.player.onSuccessfulParry(false);
            slot.ai.onParried(false, toEnemy);
            if (slot.ai.isCounterVulnerable) {
              this.parriedEnemyId = slot.id;
              this.audio.playGuardBreak();
            }
            this.playerRig.triggerEvent?.('parry');
            slot.rig.triggerEvent?.('parried');
            this.audio.playParry();
            this.audio.playGoopyParry(false);
            this.audio.playStagger();
            this.effects.spawnParryBurst(midX, midZ);
            this.triggerHitStop(CONFIG.feel.hitStopParry, CONFIG.feel.shakeParry);
            this.showCallout('PARRY', '#7dd3fc');
          } else if (outcome === 'block') {
            const broke = this.player.onBlockHit(toPlayer);
            if (!broke) this.playerRig.triggerEvent?.('block_hit');
            this.audio.playBlock();
            this.blockFlashAlpha = CONFIG.hitFeedback.blockFlashAlpha;
            this.camJoltX = toPlayer.x * (CONFIG.hitFeedback.cameraJoltStrength * 0.35);
            this.camJoltZ = toPlayer.z * (CONFIG.hitFeedback.cameraJoltStrength * 0.35);
            this.effects.spawnSparks(midX, 0.95, midZ, 0x93c5fd, 7, 3, 7, 0.8);
            this.triggerHitStop(CONFIG.feel.hitStopBlock, CONFIG.feel.shakeBlock);
            if (broke) {
              this.audio.playGuardBreak();
              this.audio.playStagger();
              this.hitFlashAlpha = Math.max(this.hitFlashAlpha, CONFIG.hitFeedback.hitFlashBaseAlpha);
              this.showCallout('GUARD BREAK!', '#f87171', true);
            } else {
              this.showCallout('BLOCK', '#94a3b8');
            }
          } else {
            const heavyHit = step.unblockable || step.damage >= 24;
            const applied = this.player.takeDamage(step.damage, toPlayer, step.knockback);
            if (applied) {
              slot.rig.getFistWorldPos(step.hand, this.enemyFistPos);
              const fistDist = Math.hypot(this.player.x - this.enemyFistPos.x, this.player.z - this.enemyFistPos.z);
              this.combatLog.push({
                t: Number(this.gameTime.toFixed(3)),
                enemyType: slot.ai.archetypeId,
                pattern: slot.ai.activePattern?.name ?? '',
                hitShape: step.hitShape ?? 'arc',
                activeTimer: Number(slot.ai.getStateTimer().toFixed(3)),
                hitDelay: step.hitDelay ?? 0.04,
                activeDuration: step.active,
                centerDist: Number(d.toFixed(3)),
                fistDist: Number(fistDist.toFixed(3)),
                slamDist: slamDist !== null ? Number(slamDist.toFixed(3)) : null,
                ringRadius: currentRingRadius !== null ? Number(currentRingRadius.toFixed(3)) : null,
                maxRange: step.shockwaveMaxRadius ?? step.range,
                damage: step.damage,
                playerHpAfter: this.player.hp,
                cinematicActive: this.cinematicCounter.isActive(),
              });
              if (this.combatLog.length > 80) this.combatLog.shift();

              // Fire visual, audio, camera jolt, and hit-stop synchronously on the exact damage frame!
              this.playerRig.triggerHitFlash();
              this.playerRig.update(this.player.getVisualState(this.getLockedEnemy() !== null), 0.001);
              this.audio.playPlayerHurt(heavyHit, slot.ai.archetypeId);
              this.audio.triggerMuffleDuck(CONFIG.hitFeedback.muffleDuration);
              const dmgScale = Math.min(1, step.damage / 34);
              this.hitFlashAlpha = Math.max(
                this.hitFlashAlpha,
                CONFIG.hitFeedback.hitFlashBaseAlpha +
                  (CONFIG.hitFeedback.hitFlashMaxAlpha - CONFIG.hitFeedback.hitFlashBaseAlpha) * dmgScale,
              );
              const jolt = CONFIG.hitFeedback.cameraJoltStrength * (heavyHit ? 1.25 : 0.88);
              this.camJoltX = toPlayer.x * jolt;
              this.camJoltZ = toPlayer.z * jolt;
              this.effects.spawnPunchImpact(midX, midZ, heavyHit ? 'heavy' : 'light');
              this.mission.recordDamageTaken(step.damage);

              if (this.player.isDead()) {
                // Show the killing blow land + brief hit-stop/slow-mo + Goopy's Death animation before Game Over!
                this.lastDeathWasRingOut = false;
                this.playerDeathSequenceTimer = CONFIG.hitFeedback.deathSequenceDuration;
                this.audio.playPlayerDeath();
                this.triggerHitStop(
                  CONFIG.hitFeedback.deathHitStop,
                  CONFIG.feel.shakePlayerHit * 1.25,
                );
                this.slowMoScale = CONFIG.hitFeedback.deathSlowMoScale;
                this.slowMoDuration = CONFIG.hitFeedback.deathSlowMoDuration;
                this.slowMoTimer = CONFIG.hitFeedback.deathSlowMoDuration;
              } else {
                this.triggerHitStop(
                  heavyHit ? CONFIG.hitFeedback.playerHitStopHeavy : CONFIG.hitFeedback.playerHitStopLight,
                  CONFIG.feel.shakePlayerHit * (heavyHit ? 1.05 : 0.72),
                );
              }
            }
          }
        }
      }
    }

    // 7. Mission progression is driven by room triggers & onAllEnemiesDefeated()

    // 8. Update visuals, space ring-out drift transforms & fist motion trails
    const edgeDanger =
      this.mode === 'waves' || !this.mission.isInOutdoorZone(this.player.z) || this.ringOut.isDrifting('player') || this.player.isDead()
        ? 0
        : SpaceRingOutManager.getEdgeDanger(this.player.x, this.player.z);
    this.arena.setPlayerEdgeDanger(edgeDanger, this.player.x, this.player.z);

    this.playerRig.setEyeLookTarget(targetPos ? targetPos.x : null, targetPos ? targetPos.z : null);
    this.syncCinematicStrikeTarget();
    this.playerRig.update(this.player.getVisualState(this.getLockedEnemy() !== null), dt);
    if (!this.ringOut.applyToRoot('player', this.playerRig.root, this.gameTime)) {
      SpaceRingOutManager.applyEdgeWobble(this.playerRig.root, edgeDanger, this.gameTime);
    }
    // Spawn persistent blood pool once a dead enemy settles on the floor
    for (const s of this.enemies) {
      if (s.ai.isDead() && !s.ai.bloodPoolSpawned && !s.ai.isAirborne && s.ai.y <= 0.05) {
        s.ai.bloodPoolSpawned = true;
        const poolRadius = s.ai.archetypeId === 'heavy' ? 1.55 : s.ai.archetypeId === 'trickster' ? 0.95 : 1.22;
        this.effects.spawnBloodPool(s.ai.x, s.ai.z, poolRadius);
      }
    }
    // In Waves mode, cap corpses at 12 and gently fade out the oldest
    if (this.mode === 'waves') {
      const deadSlots = this.enemies
        .filter((s) => s.ai.isDead())
        .sort((a, b) => b.ai.corpseAge - a.ai.corpseAge);
      const excess = deadSlots.length - 12;
      for (let k = 0; k < excess; k++) {
        deadSlots[k].ai.corpseFade = Math.max(0, deadSlots[k].ai.corpseFade - dt * 1.4);
      }
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const s = this.enemies[i];
        if (s.ai.isDead() && s.ai.corpseFade <= 0.01) {
          s.rig.dispose();
          if (this.lockedEnemyId === s.id) this.lockedEnemyId = null;
          this.enemies.splice(i, 1);
        }
      }
    }
    for (const slot of this.enemies) {
      slot.rig.setHealthFraction(Math.max(0, Math.min(1, slot.ai.hp / slot.ai.spec.maxHp)));
      const eVis = slot.ai.getVisualState(this.lockedEnemyId === slot.id && !this.cinematicCounter.isActive());
      if (this.cinematicCounter.isActive()) eVis.hideIndicators = true;
      slot.rig.update(eVis, dt);
      if (this.mode === 'waves') {
        const vaultY = this.waves.getEnemyVaultY(slot.id);
        if (vaultY > 0.001) slot.rig.root.position.y += vaultY;
      }
      this.ringOut.applyToRoot('enemy:' + slot.id, slot.rig.root, this.gameTime);
    }
    if (this.cinematicCounter.isActive()) {
      this.resolveCinematicSpacing();
      this.syncCinematicStrikeTarget();
      this.playerRig.update(this.player.getVisualState(this.getLockedEnemy() !== null), 0.0001);
      this.playerRig.getFistWorldPos('left', this.cinFistPosL);
      this.playerRig.getFistWorldPos('right', this.cinFistPosR);
      const fw = this.cinematicCounter.getFistFlameWeights();
      this.fistFlames.update(dt, this.camera, this.cinFistPosL, this.cinFistPosR, fw.left, fw.right, fw.heavyL, fw.heavyR);
      this.wasCinematicForFlames = true;
    } else if (this.wasCinematicForFlames) {
      this.fistFlames.clear();
      this.wasCinematicForFlames = false;
    }

    // Crisp fist smear trail during player attack_active!
    if (this.player.state === 'attack_active' && this.player.currentAttack) {
      const atk = this.player.currentAttack;
      this.playerRig.getFistWorldPos(atk.hand, this.curFistPos);
      if (this.wasPlayerAttackActive) {
        const trailColor =
          atk.name === 'COUNTER' ? 0xfde047 :
          atk.name === 'HAYMAKER' ? 0xfb923c :
          atk.name === 'HOOK' ? 0xffd166 : 0xffffff;
        const w = atk.name === 'COUNTER' ? 0.34 : atk.name === 'HAYMAKER' ? 0.30 : 0.20;
        this.effects.spawnFistTrail(this.prevFistPos, this.curFistPos, trailColor, w);
      }
      this.prevFistPos.copy(this.curFistPos);
      this.wasPlayerAttackActive = true;
    } else {
      this.wasPlayerAttackActive = false;
    }

    // Convey enemy near-guard-break directly on enemy visuals (crisp gold crack sparks >= 70% guard)
    this.guardSparkTimer -= dt;
    if (this.guardSparkTimer <= 0) {
      this.guardSparkTimer = 0.34;
      for (const slot of this.enemies) {
        if (
          !slot.ai.isDead() &&
          !slot.ai.isCounterVulnerable &&
          slot.ai.guard >= slot.ai.spec.maxGuard * 0.7
        ) {
          this.effects.spawnSparks(slot.ai.x, 1.15, slot.ai.z, 0xfde047, 4, 2.2, 5.2, 0.55);
        }
      }
    }

    this.effects.update(dt);

    // 9. Update screen hit/low-HP feedback, camera, space arena animation & HUD
    this.updateScreenFeedback(rawDt);
    this.updateCamera(rawDt);
    this.ship.update(rawDt, this.gameTime, this.player, this.camera.position);
    this.collectibles.update(rawDt, this.gameTime, this.player, (def, stats) => this.handleCollectiblePickup(def, stats));
    this.arena.update(rawDt, this.gameTime, this.player, this.camera.position);
    this.updateHUD();
    this.renderFrame(rawDt);
  }

  private cleanupCinematicState(cinSlot?: EnemySlot | null): void {
    this.cinematicCounter.clear();
    this.player.setCinematicInvulnerable(false, CONFIG.cinematicCounter.postInvulnGrace);
    this.pendingBufferedInput = null;
    this.effects.setCinematicMode(false);
    this.fistFlames.clear();
    this.wasCinematicForFlames = false;
    this.playerRig.setCinematicClip(null);
    if (cinSlot) {
      cinSlot.rig.setCinematicClip(null);
    }
    this.slowMoTimer = 0;
    this.slowMoScale = 1;
    this.player.vx = 0;
    this.player.vz = 0;
    resolveArenaCollision(this.player, CONFIG.player.radius);
  }

  /**
   * Live boxer-range spacing solver during cinematics:
   *  1) Strictly prevents torso merging on EVERY frame (dTorso >= rGoopy + rEnemy + 0.04m).
   *  2) On strike/grab windows, smoothly steps Goopy & enemy into true punching range so Goopy's
   *     normal, unstretched arm (<=12% stretch) visibly touches the enemy's surface (0..3cm)
   *     without rubber-hose noodle arms!
   */
  public resolveCinematicSpacing(slot?: { id: number; ai: { x: number; z: number }; rig: GltfCharacterVisual } | null): void {
    if (!this.cinematicCounter.isActive()) return;
    const act = this.cinematicCounter.active!;
    const cinTarget = slot ?? this.enemies.find((e) => e.id === act.enemyId) ?? null;
    if (!cinTarget) return;

    const spin = this.cinematicCounter.getSpinTossState();
    // During SpinToss, enemy orbits Goopy 360 deg, so project along the LIVE Goopy->Enemy radial axis!
    let ax = act.dirX;
    let az = act.dirZ;
    if (spin) {
      if (spin.isReleased) return;
      if (spin.isSpinning) {
        // During SpinToss orbit, Goopy MUST stay planted on his pivot! Only push enemy outward if torsos get too close.
        const rdx = cinTarget.ai.x - this.player.x;
        const rdz = cinTarget.ai.z - this.player.z;
        const rd = Math.hypot(rdx, rdz);
        const rx = rd > 0.05 ? rdx / rd : spin.radX;
        const rz = rd > 0.05 ? rdz / rd : spin.radZ;
        const gE = this.playerRig.getTorsoExtentAlongAxis(rx, rz);
        const eE = cinTarget.rig.getTorsoExtentAlongAxis(rx, rz);
        const gap = eE.min - gE.max;
        const minSpinGap = 0.06;
        if (gap < minSpinGap) {
          const push = minSpinGap - gap;
          cinTarget.ai.x += rx * push;
          cinTarget.ai.z += rz * push;
          cinTarget.rig.root.position.x = cinTarget.ai.x;
          cinTarget.rig.root.position.z = cinTarget.ai.z;
          cinTarget.rig.root.updateMatrixWorld(true);
        }
        return;
      }
      const ldx = cinTarget.ai.x - this.player.x;
      const ldz = cinTarget.ai.z - this.player.z;
      const ld = Math.hypot(ldx, ldz);
      if (ld > 0.05) {
        ax = ldx / ld;
        az = ldz / ld;
      }
    }
    const gExt = this.playerRig.getTorsoExtentAlongAxis(ax, az);
    const eExt = cinTarget.rig.getTorsoExtentAlongAxis(ax, az);
    // Exact air gap in meters between Goopy's front torso outline and Enemy's front torso outline!
    const torsoGap = eExt.min - gExt.max;

    // 1. Hard non-merging torso floor: 4cm clean daylight between outlines on EVERY frame (0% torso overlap, even on flattened slams!)
    const minGap = 0.04;
    if (torsoGap < minGap) {
      const pushHalf = (minGap - torsoGap) * 0.5;
      this.player.x -= ax * pushHalf;
      this.player.z -= az * pushHalf;
      cinTarget.ai.x += ax * pushHalf;
      cinTarget.ai.z += az * pushHalf;
      this.playerRig.root.position.x = this.player.x;
      this.playerRig.root.position.z = this.player.z;
      cinTarget.rig.root.position.x = cinTarget.ai.x;
      cinTarget.rig.root.position.z = cinTarget.ai.z;
      this.playerRig.root.updateMatrixWorld(true);
      cinTarget.rig.root.updateMatrixWorld(true);
      return;
    }

    // 2. On strike/grab windows, smoothly lunge Goopy into true boxer punching range (4.5cm torso outline gap)
    //    so his normal, unstretched boxing arm (<=12% stretch) visibly lands flush on the enemy's surface!
    const strike = this.cinematicCounter.getActiveStrikeContact();
    if (strike && strike.weight > 0.05) {
      const targetGap = strike.isGrab ? 0.035 : 0.045;
      if (torsoGap > targetGap) {
        const excess = (torsoGap - targetGap) * strike.weight;
        this.player.x += ax * excess * 0.72;
        this.player.z += az * excess * 0.72;
        cinTarget.ai.x -= ax * excess * 0.28;
        cinTarget.ai.z -= az * excess * 0.28;
        this.playerRig.root.position.x = this.player.x;
        this.playerRig.root.position.z = this.player.z;
        cinTarget.rig.root.position.x = cinTarget.ai.x;
        cinTarget.rig.root.position.z = cinTarget.ai.z;
        this.playerRig.root.updateMatrixWorld(true);
        cinTarget.rig.root.updateMatrixWorld(true);
      }
    }
  }

  public syncCinematicStrikeTarget(): void {
    if (this.cinematicCounter.isActive()) {
      const cinActNow = this.cinematicCounter.active!;
      const cinTarget = this.enemies.find((e) => e.id === cinActNow.enemyId);
      const spin = this.cinematicCounter.getSpinTossState();

      // Apply live SpinToss centrifugal lift & outward lean to enemy + counterbalance lean to Goopy
      if (cinTarget && spin) {
        // Negative backLean => positive modelGroup.rotation.x => collar leans into Goopy's hands while legs/feet fly outward!
        cinTarget.rig.setCinematicOrbitTilt(spin.enemyLiftY, -spin.enemyLeanRad);
        this.playerRig.setCinematicOrbitTilt(0, -spin.goopyLeanRad);
      } else {
        this.playerRig.setCinematicOrbitTilt(0, 0);
        if (cinTarget) cinTarget.rig.setCinematicOrbitTilt(0, 0);
      }

      const strike = this.cinematicCounter.getActiveStrikeContact();
      if (cinTarget && strike && strike.weight > 0.01) {
        this.cinStrikeTargetTmp.set(this.player.x, 1.0, this.player.z);
        if (spin && strike.hand === 'both' && strike.isGrab) {
          // Lock BOTH of Goopy's hands cleanly onto the orbiting enemy's left & right collar/shoulders!
          cinTarget.rig.getCollarGripWorldPos(this.cinStrikeTargetTmp, this.cinGripLeft, this.cinGripRight);
          this.playerRig.setCinematicDualTargets(this.cinGripLeft, this.cinGripRight, strike.weight, 1.32);
          return;
        }
        cinTarget.rig.getContactSurfaceWorldPos(this.cinStrikeTargetTmp, this.cinStrikeTargetTmp, strike.heightBias);
        this.playerRig.setCinematicStrikeTarget(
          strike.hand,
          this.cinStrikeTargetTmp,
          strike.weight,
          strike.isFinal ? 0.24 : strike.isGrab ? 0.06 : 0.16,
        );
        return;
      }
    }
    this.playerRig.setCinematicOrbitTilt(0, 0);
    this.playerRig.setCinematicStrikeTarget(null, null, 0);
  }

  private startCinematicCounter(slot: EnemySlot, forceExec?: boolean, forceVariant?: string): void {
    const isExec =
      forceExec !== undefined
        ? forceExec
        : slot.ai.hp <= CONFIG.player.counterAttack.damage || slot.ai.guard >= slot.ai.spec.maxGuard;

    let roomCtx: CinematicBoundsContext;
    if (this.mode === 'waves') {
      const wRoom = getWavesRoomForCinematic(this.player.x, this.player.z);
      roomCtx = {
        isOutdoor: false,
        bounds: wRoom.bounds,
        obstacles: (wRoom.obstacles ?? []).map((o) => ({ x: o.x, z: o.z, radius: o.radius })),
        resolveCollision: (pos, r) => this.waves.resolveCollision(pos, r),
      };
    } else {
      const activeRoom = getRoomContaining(this.player.x, this.player.z) ?? this.mission.getCurrentRoom();
      roomCtx = activeRoom.isOutdoor
        ? {
            isOutdoor: true,
            bounds: activeRoom.bounds,
            obstacles: CONFIG.arena.obstacles,
            resolveCollision: (pos, r) => resolveArenaCollision(pos, r),
          }
        : {
            isOutdoor: false,
            bounds: activeRoom.bounds,
            obstacles: activeRoom.props.map((p) => ({ x: p.x, z: p.z, radius: p.radius })),
            resolveCollision: (pos, r) => resolveArenaCollision(pos, r),
          };
    }

    this.pendingBufferedInput = null;
    slot.ai.isCounterVulnerable = false;
    this.player.setCinematicInvulnerable(true);
    // Cancel any in-flight attack from other enemies so nobody swings into the cinematic
    for (const other of this.getLivingEnemies()) {
      if (other.id !== slot.id) {
        other.ai.cancelAttack(0.9);
        this.effects.clearGroundTelegraph('enemy:' + other.id);
      }
    }
    const act = this.cinematicCounter.start(
      slot.id,
      slot.ai.spec.id,
      isExec,
      this.player.x,
      this.player.z,
      slot.ai.x,
      slot.ai.z,
      CONFIG.player.counterAttack.damage,
      forceVariant,
      roomCtx,
    );
    slot.ai.finishSpawnAnim();
    slot.ai.isCounterVulnerable = false;
    this.effects.setCinematicMode(true);
    this.cinematicAudioLog = [];
    this.setCutsceneHudHidden(true);
    this.playerRig.setCinematicClip(act.spec.goopyClip, act.spec.duration);
    slot.rig.setCinematicClip(act.spec.enemyClip, act.spec.duration);
    this.slowMoTimer = 0;
    this.slowMoScale = 1;
    this.parriedEnemyId = null;
    this.showCallout(isExec ? 'EXECUTION!' : 'COUNTER!', '#fde047', isExec);
  }

  private onAllEnemiesDefeatedCheck(): void {
    if (this.cinematicCounter.isActive()) return;
    const remaining = this.getLivingEnemies().length;
    if (remaining === 0) {
      this.mission.onAllEnemiesDefeated();
    }
  }

  public triggerCinematicDemo(isExecution: boolean, variant?: 'A' | 'B'): boolean {
    const slot = this.getLivingEnemies()[0];
    if (!slot) return false;
    slot.ai.isCounterVulnerable = true;
    this.startCinematicCounter(slot, isExecution, variant);
    return true;
  }

  private updateCamera(rawDt: number): void {
    const pDrift = this.ringOut.getEntry('player');
    let targetX = pDrift ? this.player.x * 0.45 + pDrift.x * 0.55 : this.player.x;
    let targetZ = pDrift ? this.player.z * 0.45 + pDrift.z * 0.55 : this.player.z;
    let extraPullback = pDrift ? Math.min(2.6, pDrift.elapsed * 2.2) : 0;

    const locked = this.getLockedEnemy();
    const focus = locked ?? this.getPrimaryTarget();

    if (focus) {
      const bias = locked ? CONFIG.camera.lockOnMidpointBias : 0.22;
      targetX = this.player.x * (1 - bias) + focus.ai.x * bias;
      targetZ = this.player.z * (1 - bias) + focus.ai.z * bias;

      if (locked) {
        const sep = Math.hypot(focus.ai.x - this.player.x, focus.ai.z - this.player.z);
        extraPullback = Math.max(0, sep - 4.0) * CONFIG.camera.lockOnDistanceScale;
      }
    }

    // Pull back slightly when fighting multiple enemies so peripheral threats read clearly
    const livingCount = this.getLivingEnemies().length;
    if (livingCount > 1) {
      extraPullback += Math.min(2.2, (livingCount - 1) * 0.55);
    }

    const blend = 1 - Math.exp(-CONFIG.camera.followDamping * rawDt);
    this.camTarget.x += (targetX - this.camTarget.x) * blend;
    this.camTarget.z += (targetZ - this.camTarget.z) * blend;

    const shakeX = (Math.random() * 2 - 1) * this.shakeAmp;
    const shakeY = (Math.random() * 2 - 1) * this.shakeAmp * 0.65;
    const shakeZ = (Math.random() * 2 - 1) * this.shakeAmp;

    const dist = CONFIG.camera.distance + extraPullback - this.zoomBoost;
    const height = CONFIG.camera.height + extraPullback * 0.46 - this.zoomBoost * 0.52;

    let camX = this.camTarget.x + this.camJoltX + shakeX;
    let camY = height + shakeY;
    let camZ = this.camTarget.z + dist + this.camJoltZ + shakeZ;
    let lookX = this.camTarget.x + this.camJoltX * 0.45;
    let lookY: number = CONFIG.camera.lookAtY;
    let lookZ = this.camTarget.z + this.camJoltZ * 0.45;

    let targetFov: number = CONFIG.camera.fov;
    const cinCam = this.cinematicCounter.getCameraPose(this.camera.aspect, CONFIG.camera.fov);
    if (cinCam && cinCam.blend > 0.001) {
      const b = cinCam.blend;
      camX = THREE.MathUtils.lerp(camX, cinCam.camX + shakeX * 0.65, b);
      camY = THREE.MathUtils.lerp(camY, cinCam.camY + shakeY * 0.65, b);
      camZ = THREE.MathUtils.lerp(camZ, cinCam.camZ + shakeZ * 0.65, b);
      lookX = THREE.MathUtils.lerp(lookX, cinCam.lookX, b);
      lookY = THREE.MathUtils.lerp(lookY, cinCam.lookY, b);
      lookZ = THREE.MathUtils.lerp(lookZ, cinCam.lookZ, b);
      targetFov = THREE.MathUtils.lerp(CONFIG.camera.fov, cinCam.fov, b);
    }

    const panPose = this.captiveNpc.getIntroPanCamera(
      new THREE.Vector3(camX, camY, camZ),
      new THREE.Vector3(lookX, lookY, lookZ),
      CONFIG.camera.fov,
    );
    if (panPose) {
      camX = panPose.position.x;
      camY = panPose.position.y;
      camZ = panPose.position.z;
      lookX = panPose.lookAt.x;
      lookY = panPose.lookAt.y;
      lookZ = panPose.lookAt.z;
      targetFov = panPose.fov;
    } else {
      const targetDlgBlend = this.dialogueUI.isActive() ? 1 : 0;
      this.dialogueCamBlend += (targetDlgBlend - this.dialogueCamBlend) * (1 - Math.exp(-7.5 * rawDt));
      if (this.dialogueCamBlend > 0.002) {
        const dlgPose = this.captiveNpc.getDialogueCamera(
          this.player.x,
          this.player.z,
          SHIP_ROOMS[this.captiveNpc.roomIndex],
          CONFIG.camera.fov,
        );
        const b = this.dialogueCamBlend;
        camX = THREE.MathUtils.lerp(camX, dlgPose.position.x, b);
        camY = THREE.MathUtils.lerp(camY, dlgPose.position.y, b);
        camZ = THREE.MathUtils.lerp(camZ, dlgPose.position.z, b);
        lookX = THREE.MathUtils.lerp(lookX, dlgPose.lookAt.x, b);
        lookY = THREE.MathUtils.lerp(lookY, dlgPose.lookAt.y, b);
        lookZ = THREE.MathUtils.lerp(lookZ, dlgPose.lookAt.z, b);
        targetFov = THREE.MathUtils.lerp(targetFov, dlgPose.fov, b);
      }
    }

    if (this.victoryTransitionActive) {
      const vt = Math.min(1, this.victoryTransitionElapsed / 1.35);
      const ease = vt * vt * (3 - 2 * vt);
      const heroX = this.player.x + 2.4;
      const heroY = 3.1;
      const heroZ = this.player.z + 5.6;
      camX = THREE.MathUtils.lerp(camX, heroX, ease * 0.72);
      camY = THREE.MathUtils.lerp(camY, heroY, ease * 0.72);
      camZ = THREE.MathUtils.lerp(camZ, heroZ, ease * 0.72);
      lookX = THREE.MathUtils.lerp(lookX, this.player.x, ease * 0.8);
      lookY = THREE.MathUtils.lerp(lookY, 1.05, ease * 0.8);
      lookZ = THREE.MathUtils.lerp(lookZ, this.player.z, ease * 0.8);
      targetFov = THREE.MathUtils.lerp(targetFov, CONFIG.camera.fov - 5, ease * 0.7);
    }

    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(lookX, lookY, lookZ);
  }

  private updateScreenFeedback(rawDt: number): void {
    const fb = CONFIG.hitFeedback;
    this.hitFlashAlpha *= Math.exp(-fb.hitFlashDecay * rawDt);
    if (this.hitFlashAlpha < 0.005) this.hitFlashAlpha = 0;

    this.blockFlashAlpha *= Math.exp(-fb.blockFlashDecay * rawDt);
    if (this.blockFlashAlpha < 0.005) this.blockFlashAlpha = 0;

    this.flashHitEl.style.opacity = this.hitFlashAlpha.toFixed(3);
    this.flashBlockEl.style.opacity = this.blockFlashAlpha.toFixed(3);

    // Persistent low-health vignette + heartbeat + slight desaturation (smoothly recedes when healed)
    const hpFrac = Math.max(0, Math.min(1, this.player.hp / CONFIG.player.maxHp));
    let targetLowHp = 0;
    if (hpFrac < fb.lowHpSubtleThreshold) {
      if (hpFrac >= fb.lowHpStrongThreshold) {
        const t = (fb.lowHpSubtleThreshold - hpFrac) / (fb.lowHpSubtleThreshold - fb.lowHpStrongThreshold);
        targetLowHp = t * 0.36;
      } else {
        const t = (fb.lowHpStrongThreshold - hpFrac) / Math.max(0.01, fb.lowHpStrongThreshold);
        targetLowHp = 0.36 + t * 0.56;
      }
    }

    const lerpRate = targetLowHp < this.lowHpVisual ? 4.5 : 8.0;
    this.lowHpVisual += (targetLowHp - this.lowHpVisual) * (1 - Math.exp(-lerpRate * rawDt));

    let pulseBoost = 0;
    if (!this.player.isDead() && hpFrac > 0 && hpFrac <= fb.lowHpCriticalThreshold) {
      const critT = 1 - hpFrac / fb.lowHpCriticalThreshold; // 0..1 as HP -> 0
      const bpm = fb.heartbeatMinBpm + (fb.heartbeatMaxBpm - fb.heartbeatMinBpm) * critT;
      const period = 60 / bpm;
      this.heartbeatTimer -= rawDt;
      if (this.heartbeatTimer <= 0) {
        this.heartbeatTimer = period;
        this.audio.playHeartbeat(0.4 + critT * 0.6);
      }
      const phase = 1 - Math.max(0, this.heartbeatTimer) / period;
      // Sharp lub-dub pulse curve on vignette
      pulseBoost = Math.exp(-Math.pow((phase - 0.12) * 8, 2)) * 0.24 +
                   Math.exp(-Math.pow((phase - 0.32) * 10, 2)) * 0.15;
    } else {
      this.heartbeatTimer = 0;
    }

    const finalVignette = Math.min(1, this.lowHpVisual + pulseBoost);
    this.vignetteLowHpEl.style.opacity = finalVignette.toFixed(3);

    // Slight desaturation at very low HP (< 30%), cleared to 'none' otherwise for mobile GPU perf
    if (hpFrac < fb.lowHpStrongThreshold && this.lowHpVisual > 0.2) {
      const satT = Math.min(1, (fb.lowHpStrongThreshold - hpFrac) / fb.lowHpStrongThreshold);
      const sat = 1 - fb.maxDesaturate * satT;
      this.canvasEl.style.filter = 'saturate(' + sat.toFixed(2) + ')';
    } else if (this.canvasEl.style.filter) {
      this.canvasEl.style.filter = '';
    }
  }

  private updateHUD(): void {
    const playerHpPct = (this.player.hp / CONFIG.player.maxHp) * 100;
    this.playerHpBar.style.width = playerHpPct + '%';
    this.playerHpBar.classList.toggle(
      'low-hp',
      !this.player.isDead() && this.player.hp / CONFIG.player.maxHp <= CONFIG.hitFeedback.lowHpStrongThreshold,
    );
    this.playerStaminaBar.style.width = ((this.player.stamina / CONFIG.player.maxStamina) * 100) + '%';
    this.playerStaminaBar.classList.toggle('exhausted', this.player.isExhausted());

    this.updateObjectivePrompt();
  }
}
