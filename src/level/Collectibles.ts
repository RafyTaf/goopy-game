import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export type CollectibleKind = 'star_shard' | 'goop_core';

export interface CollectibleDef {
  id: string;
  roomId: number;
  kind: CollectibleKind;
  value: number;
  x: number;
  z: number;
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
 * Tucked in corners and flanks to reward exploring the bigger rooms.
 */
export const SHIP_COLLECTIBLES: CollectibleDef[] = [
  // Room 1 — Cargo Bay (28x16, x:-14..14, z:130..146)
  { id: 'r1_shard_ne', roomId: 1, kind: 'star_shard', value: 1, x: 11.4, z: 136.8 },
  { id: 'r1_shard_nw', roomId: 1, kind: 'star_shard', value: 1, x: -9.2, z: 133.0 },
  { id: 'r1_core_sw', roomId: 1, kind: 'goop_core', value: 5, x: -9.0, z: 143.5 },

  // Room 2 — Security Junction (20x16, x:-10..10, z:106..122)
  { id: 'r2_shard_sw', roomId: 2, kind: 'star_shard', value: 1, x: -7.6, z: 115.6 },
  { id: 'r2_shard_se', roomId: 2, kind: 'star_shard', value: 1, x: 7.6, z: 115.6 },
  { id: 'r2_core_ne', roomId: 2, kind: 'goop_core', value: 5, x: 8.2, z: 108.4 },

  // Room 3 — Engine Bay (20x20, x:2..22, z:74..94)
  { id: 'r3_shard_sw', roomId: 3, kind: 'star_shard', value: 1, x: 6.4, z: 91.4 },
  { id: 'r3_shard_se', roomId: 3, kind: 'star_shard', value: 1, x: 17.6, z: 91.4 },
  { id: 'r3_shard_e', roomId: 3, kind: 'star_shard', value: 1, x: 19.6, z: 85.2 },
  { id: 'r3_core_nw', roomId: 3, kind: 'goop_core', value: 5, x: 6.4, z: 76.8 },

  // Room 4 — Armory & Lab (28x16, x:-14..14, z:46..62)
  { id: 'r4_shard_nw', roomId: 4, kind: 'star_shard', value: 1, x: -9.4, z: 48.6 },
  { id: 'r4_shard_ne', roomId: 4, kind: 'star_shard', value: 1, x: 9.4, z: 48.6 },
  { id: 'r4_shard_sw', roomId: 4, kind: 'star_shard', value: 1, x: -11.4, z: 55.6 },
  { id: 'r4_core_se', roomId: 4, kind: 'goop_core', value: 5, x: 11.4, z: 56.2 },

  // Room 5 — Airlock Command (20x16, x:-10..10, z:22..38)
  { id: 'r5_shard_se', roomId: 5, kind: 'star_shard', value: 1, x: 8.0, z: 31.2 },
  { id: 'r5_shard_sw', roomId: 5, kind: 'star_shard', value: 1, x: -8.0, z: 31.2 },
  { id: 'r5_core_nw', roomId: 5, kind: 'goop_core', value: 5, x: -8.2, z: 24.6 },

  // Room 6 — Outer Hull Deck (circular radius 15, z:-15..15)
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
  phase: number;
}

export class CollectibleManager {
  public readonly root = new THREE.Group();
  public loaded = false;

  private nodes: CollectibleNode[] = [];
  private collectedMission = new Set<string>();
  private missionValue = 0;

  private stored: StoredCollectibles;
  private shardTpl: THREE.Group | null = null;
  private coreTpl: THREE.Group | null = null;
  private readonly pickupRadius = 1.55;

  constructor(scene: THREE.Scene) {
    this.root.name = 'CollectiblesRoot';
    scene.add(this.root);
    this.stored = this.loadStorage();
    this.buildNodes();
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
      // ignore storage errors in private browsing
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
    const mesh = new THREE.Mesh(geo, mat);
    g.add(mesh);
    return g;
  }

  private buildNodes(): void {
    const haloGeo = new THREE.RingGeometry(0.28, 0.56, 24);
    haloGeo.rotateX(-Math.PI / 2);

    for (let i = 0; i < SHIP_COLLECTIBLES.length; i++) {
      const def = SHIP_COLLECTIBLES[i];
      const isCore = def.kind === 'goop_core';
      const group = new THREE.Group();
      group.position.set(def.x, 0, def.z);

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
        phase: i * 0.95,
      });
    }
  }

  private async loadModels(): Promise<void> {
    const loader = new GLTFLoader();
    const base = getBaseUrl() + 'models/';
    const [shardRes, coreRes] = await Promise.allSettled([
      loader.loadAsync(base + 'collectible_star_shard.glb'),
      loader.loadAsync(base + 'collectible_goop_core.glb'),
    ]);

    if (shardRes.status === 'fulfilled') {
      this.shardTpl = shardRes.value.scene;
      this.shardTpl.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          (o as THREE.Mesh).castShadow = true;
        }
      });
    }
    if (coreRes.status === 'fulfilled') {
      this.coreTpl = coreRes.value.scene;
      this.coreTpl.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          (o as THREE.Mesh).castShadow = true;
        }
      });
    }

    // Swap fallback visuals for loaded Blender GLBs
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
      node.group.visible = true;
    }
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

  public update(
    dt: number,
    time: number,
    playerPos: { x: number; z: number },
    onPickup?: (def: CollectibleDef, stats: CollectibleStats) => void,
  ): void {
    if (!this.root.visible) return;
    const pickupSq = this.pickupRadius * this.pickupRadius;

    for (const node of this.nodes) {
      if (node.collected) continue;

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
        node.collected = true;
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
    }
  }
}
