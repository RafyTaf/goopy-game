import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { SHIP_ROOMS } from './ShipLayout';

export type CollectibleKind = 'star_shard' | 'goop_core';
export type ContainerKind = 'crate' | 'bin';

export interface CollectibleDef {
  id: string;
  roomId: number;
  kind: CollectibleKind;
  value: number;
  x: number;
  z: number;
  /** If set, this item starts cloaked inside the matching lootable container. */
  containerId?: string;
}

export interface LootContainerInfo {
  id: string;
  roomId: number;
  kind: ContainerKind;
  x: number;
  z: number;
  hasLoot: boolean;
  opened: boolean;
}

export interface CollectibleStats {
  collectedIds: string[];
  missionCount: number;
  missionValue: number;
  totalMissionItems: number;
  lifetimeCount: number;
  lifetimeValue: number;
}

interface StoredCollectibles {
  lifetimeIds: string[];
  lifetimeValue: number;
  bestMissionCount: number;
  bestMissionValue: number;
}

const STORAGE_KEY = 'goopy_collectibles_v1';

/**
 * Story mission collectibles: 19 items across all 6 rooms
 * (14 common Star Shards worth 1 each + 5 rare Goop Cores worth 5 each).
 * 10 items are hidden inside lootable crates & sci-fi trash bins (with a subtle indicator),
 * and 9 stay out in the open. All 19 IDs match existing localStorage persistence.
 */
export const SHIP_COLLECTIBLES: CollectibleDef[] = [
  // Room 1 — Cargo Bay (2 in containers, 1 open)
  { id: 'r1_shard_ne', roomId: 1, kind: 'star_shard', value: 1, x: 11.8, z: 137.4, containerId: 'r1_bin_e' },
  { id: 'r1_shard_nw', roomId: 1, kind: 'star_shard', value: 1, x: -9.2, z: 133.0 },
  { id: 'r1_core_sw', roomId: 1, kind: 'goop_core', value: 5, x: -11.8, z: 143.6, containerId: 'r1_crate_sw1' },

  // Room 2 — Security Junction (2 in containers, 1 open)
  { id: 'r2_shard_sw', roomId: 2, kind: 'star_shard', value: 1, x: -8.2, z: 119.6, containerId: 'r2_crate_sw' },
  { id: 'r2_shard_se', roomId: 2, kind: 'star_shard', value: 1, x: 7.4, z: 115.6 },
  { id: 'r2_core_ne', roomId: 2, kind: 'goop_core', value: 5, x: 8.2, z: 111.2, containerId: 'r2_bin_e' },

  // Room 3 — Engine Bay (2 in containers, 2 open)
  { id: 'r3_shard_sw', roomId: 3, kind: 'star_shard', value: 1, x: 6.4, z: 91.4, containerId: 'r3_crate_sw' },
  { id: 'r3_shard_se', roomId: 3, kind: 'star_shard', value: 1, x: 15.8, z: 90.0 },
  { id: 'r3_shard_e', roomId: 3, kind: 'star_shard', value: 1, x: 19.6, z: 85.4, containerId: 'r3_bin_e' },
  { id: 'r3_core_nw', roomId: 3, kind: 'goop_core', value: 5, x: 6.4, z: 76.8 },

  // Room 4 — Armory & Lab (2 in containers, 2 open)
  { id: 'r4_shard_nw', roomId: 4, kind: 'star_shard', value: 1, x: -9.4, z: 48.6 },
  { id: 'r4_shard_ne', roomId: 4, kind: 'star_shard', value: 1, x: 9.4, z: 48.6 },
  { id: 'r4_shard_sw', roomId: 4, kind: 'star_shard', value: 1, x: -11.8, z: 54.0, containerId: 'r4_bin_w' },
  { id: 'r4_core_se', roomId: 4, kind: 'goop_core', value: 5, x: 11.8, z: 59.6, containerId: 'r4_crate_se' },

  // Room 5 — Airlock Command (2 in containers, 1 open)
  { id: 'r5_shard_se', roomId: 5, kind: 'star_shard', value: 1, x: 8.2, z: 30.2, containerId: 'r5_crate_se' },
  { id: 'r5_shard_sw', roomId: 5, kind: 'star_shard', value: 1, x: -6.4, z: 33.2 },
  { id: 'r5_core_nw', roomId: 5, kind: 'goop_core', value: 5, x: -8.2, z: 25.0, containerId: 'r5_bin_w' },

  // Room 6 — Outer Hull Deck (2 open)
  { id: 'r6_shard_w', roomId: 6, kind: 'star_shard', value: 1, x: -10.8, z: 2.2 },
  { id: 'r6_shard_e', roomId: 6, kind: 'star_shard', value: 1, x: 10.8, z: 2.2 },
];

function getBaseUrl(): string {
  return (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || './';
}

interface CollectibleNode {
  def: CollectibleDef;
  group: THREE.Group;
  visual: THREE.Group;
  halo: THREE.Mesh;
  collected: boolean;
  cloaked: boolean;
  phase: number;
  // Pop-out bounce animation when ejected from an opened container
  popping: boolean;
  popAge: number;
  popDuration: number;
  popStartX: number;
  popStartZ: number;
  popEndX: number;
  popEndZ: number;
}

interface ContainerNode {
  id: string;
  roomId: number;
  kind: ContainerKind;
  x: number;
  z: number;
  rotY: number;
  group: THREE.Group;
  model: THREE.Object3D | null;
  mixer: THREE.AnimationMixer | null;
  closedAction: THREE.AnimationAction | null;
  openAction: THREE.AnimationAction | null;
  indicatorGroup: THREE.Group | null;
  indicatorMats: THREE.MeshBasicMaterial[];
  itemNode: CollectibleNode | null;
  opened: boolean;
  phase: number;
}

function buildStarGlintGeometry(): THREE.ShapeGeometry {
  const s = new THREE.Shape();
  const outer = 0.22;
  const inner = 0.062;
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4;
    const r = i % 2 === 0 ? outer : inner;
    const px = Math.cos(ang) * r;
    const py = Math.sin(ang) * r;
    if (i === 0) s.moveTo(px, py);
    else s.lineTo(px, py);
  }
  s.closePath();
  return new THREE.ShapeGeometry(s);
}

function buildTinyChevronGeometry(): THREE.ShapeGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -0.10);
  s.lineTo(0.14, 0.05);
  s.lineTo(0.08, 0.09);
  s.lineTo(0, -0.01);
  s.lineTo(-0.08, 0.09);
  s.lineTo(-0.14, 0.05);
  s.closePath();
  return new THREE.ShapeGeometry(s);
}

export class CollectibleManager {
  public readonly root = new THREE.Group();
  public loaded = false;

  private nodes: CollectibleNode[] = [];
  private containers: ContainerNode[] = [];
  private containerById = new Map<string, ContainerNode>();

  private collectedMission = new Set<string>();
  private missionValue = 0;
  private stored: StoredCollectibles;

  private shardTpl: THREE.Group | null = null;
  private coreTpl: THREE.Group | null = null;
  private crateGltf: { scene: THREE.Group; animations: THREE.AnimationClip[] } | null = null;
  private binGltf: { scene: THREE.Group; animations: THREE.AnimationClip[] } | null = null;

  private readonly pickupRadius = 1.55;
  private readonly interactRadius = 2.45;

  private starGeo = buildStarGlintGeometry();
  private chevGeo = buildTinyChevronGeometry();

  constructor(scene: THREE.Scene) {
    this.root.name = 'CollectiblesRoot';
    scene.add(this.root);
    this.stored = this.loadStorage();
    this.buildCollectibleNodes();
    this.buildContainerNodes();
    this.loadModels();
  }

  private loadStorage(): StoredCollectibles {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StoredCollectibles>;
        return {
          lifetimeIds: Array.isArray(parsed.lifetimeIds) ? parsed.lifetimeIds.filter((s) => typeof s === 'string') : [],
          lifetimeValue: typeof parsed.lifetimeValue === 'number' ? parsed.lifetimeValue : 0,
          bestMissionCount: typeof parsed.bestMissionCount === 'number' ? parsed.bestMissionCount : 0,
          bestMissionValue: typeof parsed.bestMissionValue === 'number' ? parsed.bestMissionValue : 0,
        };
      }
    } catch {
      // ignore storage errors
    }
    return { lifetimeIds: [], lifetimeValue: 0, bestMissionCount: 0, bestMissionValue: 0 };
  }

  private saveStorage(): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.stored));
    } catch {
      // ignore storage errors
    }
  }

  private createFallbackVisual(kind: CollectibleKind): THREE.Group {
    const g = new THREE.Group();
    const isCore = kind === 'goop_core';
    const geo = isCore ? new THREE.IcosahedronGeometry(0.32, 0) : new THREE.OctahedronGeometry(0.28, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: isCore ? 0xf43f9e : 0x38e8ff,
      emissive: isCore ? 0xe11d8a : 0x0ea5e9,
      emissiveIntensity: 1.2,
      roughness: 0.25,
      metalness: 0.2,
    });
    g.add(new THREE.Mesh(geo, mat));
    return g;
  }

  private buildCollectibleNodes(): void {
    const haloGeo = new THREE.RingGeometry(0.28, 0.56, 24);
    haloGeo.rotateX(-Math.PI / 2);

    for (let i = 0; i < SHIP_COLLECTIBLES.length; i++) {
      const def = SHIP_COLLECTIBLES[i];
      const isCore = def.kind === 'goop_core';
      const cloaked = Boolean(def.containerId);

      const group = new THREE.Group();
      group.position.set(def.x, 0, def.z);
      group.visible = !cloaked;

      const visual = this.createFallbackVisual(def.kind);
      visual.position.y = isCore ? 0.96 : 0.86;
      group.add(visual);

      const haloMat = new THREE.MeshBasicMaterial({
        color: isCore ? 0xf472b6 : 0x38bdf8,
        transparent: true,
        opacity: isCore ? 0.65 : 0.5,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.position.y = 0.06;
      if (isCore) halo.scale.set(1.25, 1, 1.25);
      group.add(halo);

      this.root.add(group);
      this.nodes.push({
        def,
        group,
        visual,
        halo,
        collected: false,
        cloaked,
        phase: i * 0.95,
        popping: false,
        popAge: 0,
        popDuration: 0.46,
        popStartX: def.x,
        popStartZ: def.z,
        popEndX: def.x,
        popEndZ: def.z,
      });
    }
  }

  private buildContainerNodes(): void {
    const itemByContainer = new Map<string, CollectibleNode>();
    for (const node of this.nodes) {
      if (node.def.containerId) itemByContainer.set(node.def.containerId, node);
    }

    let idx = 0;
    for (const room of SHIP_ROOMS) {
      for (const prop of room.props) {
        if (prop.type !== 'crate' && prop.type !== 'bin') continue;
        const id = prop.containerId || `r${room.id}_${prop.type}_${idx}`;
        const group = new THREE.Group();
        group.position.set(prop.x, 0, prop.z);
        group.rotation.y = prop.rotY;

        const itemNode = itemByContainer.get(id) ?? null;
        let indicatorGroup: THREE.Group | null = null;
        const indicatorMats: THREE.MeshBasicMaterial[] = [];

        // Subtle floating glint + faint chevron ONLY for containers holding an item
        if (itemNode) {
          indicatorGroup = new THREE.Group();
          const isCore = itemNode.def.kind === 'goop_core';
          const tint = isCore ? 0xf9a8d4 : 0xfef08a;
          const accent = isCore ? 0xf472b6 : 0x7dd3fc;

          // Crossed two-plane 4-point star glint so it reads softly from any angle
          const starMat = new THREE.MeshBasicMaterial({
            color: tint,
            transparent: true,
            opacity: 0.72,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          indicatorMats.push(starMat);
          const starA = new THREE.Mesh(this.starGeo, starMat);
          const starB = new THREE.Mesh(this.starGeo, starMat);
          starB.rotation.y = Math.PI * 0.5;
          indicatorGroup.add(starA, starB);

          const chevMat = new THREE.MeshBasicMaterial({
            color: accent,
            transparent: true,
            opacity: 0.55,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          indicatorMats.push(chevMat);
          const chev = new THREE.Mesh(this.chevGeo, chevMat);
          chev.position.y = -0.26;
          indicatorGroup.add(chev);

          indicatorGroup.position.y = prop.type === 'bin' ? 1.62 : 1.54;
          // Counter-rotate indicator so it stays aligned cleanly in world space
          indicatorGroup.rotation.y = -prop.rotY;
          group.add(indicatorGroup);
        }

        this.root.add(group);
        const cNode: ContainerNode = {
          id,
          roomId: room.id,
          kind: prop.type,
          x: prop.x,
          z: prop.z,
          rotY: prop.rotY,
          group,
          model: null,
          mixer: null,
          closedAction: null,
          openAction: null,
          indicatorGroup,
          indicatorMats,
          itemNode,
          opened: false,
          phase: idx * 1.13,
        };
        this.containers.push(cNode);
        this.containerById.set(id, cNode);
        idx++;
      }
    }
  }

  private async loadModels(): Promise<void> {
    const loader = new GLTFLoader();
    const base = getBaseUrl() + 'models/';
    const [shardRes, coreRes, crateRes, binRes] = await Promise.allSettled([
      loader.loadAsync(base + 'collectible_star_shard.glb'),
      loader.loadAsync(base + 'collectible_goop_core.glb'),
      loader.loadAsync(base + 'ship_crate_loot.glb'),
      loader.loadAsync(base + 'ship_trash_bin.glb'),
    ]);

    if (shardRes.status === 'fulfilled') {
      this.shardTpl = shardRes.value.scene;
      this.shardTpl.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true;
      });
    }
    if (coreRes.status === 'fulfilled') {
      this.coreTpl = coreRes.value.scene;
      this.coreTpl.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true;
      });
    }
    if (crateRes.status === 'fulfilled') {
      this.crateGltf = { scene: crateRes.value.scene, animations: crateRes.value.animations };
    }
    if (binRes.status === 'fulfilled') {
      this.binGltf = { scene: binRes.value.scene, animations: binRes.value.animations };
    }

    // Swap collectible visuals
    for (const node of this.nodes) {
      const tpl = node.def.kind === 'goop_core' ? this.coreTpl : this.shardTpl;
      if (!tpl) continue;
      node.group.remove(node.visual);
      const model = tpl.clone(true);
      const isCore = node.def.kind === 'goop_core';
      model.scale.setScalar(isCore ? 1.18 : 1.12);
      model.position.y = isCore ? 0.96 : 0.86;
      node.visual = model;
      node.group.add(model);
    }

    // Mount animated Blender containers
    for (const c of this.containers) {
      const gltf = c.kind === 'bin' ? this.binGltf : this.crateGltf;
      if (!gltf) continue;
      const model = cloneSkeleton(gltf.scene);
      model.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          (o as THREE.Mesh).castShadow = true;
          (o as THREE.Mesh).receiveShadow = true;
        }
      });
      c.model = model;
      c.group.add(model);

      const mixer = new THREE.AnimationMixer(model);
      c.mixer = mixer;
      const closedClip = THREE.AnimationClip.findByName(gltf.animations, 'Closed');
      const openClip = THREE.AnimationClip.findByName(gltf.animations, 'Open');
      if (closedClip) {
        c.closedAction = mixer.clipAction(closedClip);
        c.closedAction.setLoop(THREE.LoopOnce, 1);
        c.closedAction.clampWhenFinished = true;
      }
      if (openClip) {
        c.openAction = mixer.clipAction(openClip);
        c.openAction.setLoop(THREE.LoopOnce, 1);
        c.openAction.clampWhenFinished = true;
      }
      if (c.opened && c.openAction) {
        c.openAction.reset().play();
        c.openAction.time = c.openAction.getClip().duration;
        mixer.update(0);
      } else if (c.closedAction) {
        c.closedAction.reset().play();
        mixer.update(0);
      }
    }

    this.loaded = true;
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  public resetForNewMission(): void {
    this.collectedMission.clear();
    this.missionValue = 0;

    for (const node of this.nodes) {
      node.collected = false;
      node.cloaked = Boolean(node.def.containerId);
      node.popping = false;
      node.popAge = 0;
      node.group.position.set(node.def.x, 0, node.def.z);
      node.group.visible = !node.cloaked;
      node.halo.visible = !node.cloaked;
    }

    for (const c of this.containers) {
      c.opened = false;
      if (c.indicatorGroup) c.indicatorGroup.visible = Boolean(c.itemNode);
      if (c.mixer && c.closedAction) {
        c.openAction?.stop();
        c.closedAction.reset().play();
        c.mixer.update(0);
      }
    }
  }

  public getNearestInteractableContainer(px: number, pz: number): LootContainerInfo | null {
    if (!this.root.visible) return null;
    const maxSq = this.interactRadius * this.interactRadius;
    let best: ContainerNode | null = null;
    let bestSq = maxSq;

    for (const c of this.containers) {
      if (c.opened || !c.itemNode || c.itemNode.collected) continue;
      const dx = px - c.x;
      const dz = pz - c.z;
      const dSq = dx * dx + dz * dz;
      if (dSq <= bestSq) {
        bestSq = dSq;
        best = c;
      }
    }

    if (!best) return null;
    return {
      id: best.id,
      roomId: best.roomId,
      kind: best.kind,
      x: best.x,
      z: best.z,
      hasLoot: Boolean(best.itemNode && !best.itemNode.collected),
      opened: best.opened,
    };
  }

  public openContainer(
    containerId: string,
    playerPos: { x: number; z: number },
    hooks?: { onOpen?: (info: LootContainerInfo) => void },
  ): boolean {
    const c = this.containerById.get(containerId);
    if (!c || c.opened) return false;

    c.opened = true;
    if (c.indicatorGroup) c.indicatorGroup.visible = false;

    // Play Blender lid-swing Open clip
    if (c.openAction) {
      c.closedAction?.stop();
      c.openAction.reset();
      c.openAction.setLoop(THREE.LoopOnce, 1);
      c.openAction.clampWhenFinished = true;
      c.openAction.play();
    }

    // Uncloak & pop out the collectible with a bouncy arc toward the player
    if (c.itemNode && !c.itemNode.collected) {
      const node = c.itemNode;
      node.cloaked = false;
      node.popping = true;
      node.popAge = 0;
      node.popStartX = c.x;
      node.popStartZ = c.z;
      const dx = playerPos.x - c.x;
      const dz = playerPos.z - c.z;
      const dist = Math.hypot(dx, dz) || 1;
      const hop = Math.min(0.85, dist * 0.45);
      node.popEndX = c.x + (dx / dist) * hop;
      node.popEndZ = c.z + (dz / dist) * hop;
      node.group.position.set(c.x, 0, c.z);
      node.visual.position.y = 0.65;
      node.halo.visible = false;
      node.group.visible = true;
    }

    hooks?.onOpen?.({
      id: c.id,
      roomId: c.roomId,
      kind: c.kind,
      x: c.x,
      z: c.z,
      hasLoot: Boolean(c.itemNode),
      opened: true,
    });
    return true;
  }

  public getStats(): CollectibleStats {
    return {
      collectedIds: Array.from(this.collectedMission),
      missionCount: this.collectedMission.size,
      missionValue: this.missionValue,
      totalMissionItems: SHIP_COLLECTIBLES.length,
      lifetimeCount: this.stored.lifetimeIds.length,
      lifetimeValue: this.stored.lifetimeValue,
    };
  }

  private completePickup(
    node: CollectibleNode,
    onPickup?: (def: CollectibleDef, stats: CollectibleStats) => void,
  ): void {
    if (node.collected) return;
    node.collected = true;
    node.popping = false;
    node.group.visible = false;
    this.collectedMission.add(node.def.id);
    this.missionValue += node.def.value;

    if (!this.stored.lifetimeIds.includes(node.def.id)) {
      this.stored.lifetimeIds.push(node.def.id);
    }
    this.stored.lifetimeValue += node.def.value;
    if (this.collectedMission.size > this.stored.bestMissionCount) {
      this.stored.bestMissionCount = this.collectedMission.size;
    }
    if (this.missionValue > this.stored.bestMissionValue) {
      this.stored.bestMissionValue = this.missionValue;
    }
    this.saveStorage();

    onPickup?.(node.def, this.getStats());
  }

  public update(
    dt: number,
    time: number,
    playerPos: { x: number; z: number },
    onPickup?: (def: CollectibleDef, stats: CollectibleStats) => void,
  ): void {
    if (!this.root.visible) return;
    const pickupSq = this.pickupRadius * this.pickupRadius;

    // 1. Update animated containers & subtle floating indicators
    for (const c of this.containers) {
      if (c.mixer) c.mixer.update(dt);
      if (c.indicatorGroup && c.indicatorGroup.visible) {
        const baseY = c.kind === 'bin' ? 1.62 : 1.54;
        const pulse = 0.5 + 0.5 * Math.sin(time * 3.1 + c.phase);
        c.indicatorGroup.position.y = baseY + Math.sin(time * 2.4 + c.phase) * 0.09;
        c.indicatorGroup.rotation.y = -c.rotY + time * 1.15;
        const sc = 0.88 + pulse * 0.20;
        c.indicatorGroup.scale.setScalar(sc);
        if (c.indicatorMats[0]) c.indicatorMats[0].opacity = 0.44 + pulse * 0.40;
        if (c.indicatorMats[1]) c.indicatorMats[1].opacity = 0.30 + pulse * 0.34;
      }
    }

    // 2. Update open-world & popping collectibles
    for (const node of this.nodes) {
      if (node.collected || node.cloaked) continue;

      if (node.popping) {
        node.popAge += dt;
        const t = Math.min(1, node.popAge / node.popDuration);
        const ease = 1 - Math.pow(1 - t, 2);
        const px = node.popStartX + (node.popEndX - node.popStartX) * ease;
        const pz = node.popStartZ + (node.popEndZ - node.popStartZ) * ease;
        // Parabolic bounce arc up out of the container
        const arcY = 0.68 + Math.sin(t * Math.PI) * 1.38 + t * 0.35;
        node.group.position.set(px, 0, pz);
        node.visual.position.y = arcY;
        node.visual.rotation.y += dt * 7.5;
        if (t >= 1) {
          this.completePickup(node, onPickup);
        }
        continue;
      }

      const isCore = node.def.kind === 'goop_core';
      const baseY = isCore ? 0.96 : 0.86;
      node.visual.position.y = baseY + Math.sin(time * 2.8 + node.phase) * 0.14;
      node.visual.rotation.y += dt * (isCore ? 1.65 : 2.1);

      const pulse = 0.88 + Math.sin(time * 3.6 + node.phase) * 0.14;
      const haloScale = (isCore ? 1.25 : 1.0) * pulse;
      node.halo.scale.set(haloScale, 1, haloScale);
      (node.halo.material as THREE.MeshBasicMaterial).opacity =
        (isCore ? 0.58 : 0.42) + Math.sin(time * 3.6 + node.phase) * 0.16;

      const dx = playerPos.x - node.def.x;
      const dz = playerPos.z - node.def.z;
      if (dx * dx + dz * dz <= pickupSq) {
        this.completePickup(node, onPickup);
      }
    }
  }
}
