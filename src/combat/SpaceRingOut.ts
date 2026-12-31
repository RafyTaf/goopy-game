import * as THREE from 'three';
import { CONFIG } from '../config';

export interface SpaceDriftEntry {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  angVx: number;
  angVy: number;
  angVz: number;
  elapsed: number;
  duration: number;
  deathTriggered: boolean;
}

/**
 * Manages zero-G space ring-out drifting, tumbling, flailing, and fading
 * when Goopy or an enemy crosses past the floating platform edge.
 */
export class SpaceRingOutManager {
  private entries = new Map<string, SpaceDriftEntry>();

  public isDrifting(key: string): boolean {
    return this.entries.has(key);
  }

  public getEntry(key: string): SpaceDriftEntry | undefined {
    return this.entries.get(key);
  }

  public clear(key?: string): void {
    if (key === undefined) {
      this.entries.clear();
    } else {
      this.entries.delete(key);
    }
  }

  public clearPrefix(prefix: string): void {
    for (const k of this.entries.keys()) {
      if (k.startsWith(prefix)) this.entries.delete(k);
    }
  }

  /** Returns 0..1 edge danger for a position on the platform. */
  public static getEdgeDanger(x: number, z: number): number {
    const r = Math.hypot(x, z);
    const warnStart = CONFIG.arena.radius - CONFIG.arena.edgeWarningMargin;
    if (r <= warnStart) return 0;
    return Math.max(0, Math.min(1, (r - warnStart) / CONFIG.arena.edgeWarningMargin));
  }

  /** True when the entity has stepped/dodged/been knocked past the platform lip. */
  public static isPastEdge(x: number, z: number): boolean {
    const limit = CONFIG.arena.radius + CONFIG.arena.ringOutGrace;
    return x * x + z * z > limit * limit;
  }

  public startDrift(
    key: string,
    x: number,
    z: number,
    vx: number,
    vz: number,
    rotationY: number,
  ): SpaceDriftEntry {
    const dist = Math.hypot(x, z) || 1;
    const outX = x / dist;
    const outZ = z / dist;

    // Preserve momentum + add zero-G outward drift so the float-off feels clean & readable
    const speed = CONFIG.arena.driftOutwardSpeed;
    const dvx = vx * 0.45 + outX * speed;
    const dvz = vz * 0.45 + outZ * speed;

    const sign = Math.random() < 0.5 ? 1 : -1;
    const tumble = CONFIG.arena.driftTumbleSpeed;

    const entry: SpaceDriftEntry = {
      x,
      y: 0.15,
      z,
      vx: dvx,
      vy: CONFIG.arena.driftVerticalSpeed,
      vz: dvz,
      rotX: 0,
      rotY: rotationY,
      rotZ: 0,
      angVx: tumble * (0.75 + Math.random() * 0.5) * sign,
      angVy: tumble * (0.55 + Math.random() * 0.45) * -sign,
      angVz: tumble * (0.65 + Math.random() * 0.5) * sign,
      elapsed: 0,
      duration: CONFIG.arena.driftDuration,
      deathTriggered: false,
    };

    this.entries.set(key, entry);
    return entry;
  }

  public update(dt: number): void {
    for (const entry of this.entries.values()) {
      entry.elapsed += dt;
      // Gentle zero-G deceleration on horizontal drift, steady float into the void
      const drag = Math.max(0.25, 1 - dt * 0.32);
      entry.vx *= drag;
      entry.vz *= drag;
      entry.x += entry.vx * dt;
      entry.y += entry.vy * dt;
      entry.z += entry.vz * dt;

      entry.rotX += entry.angVx * dt;
      entry.rotY += entry.angVy * dt;
      entry.rotZ += entry.angVz * dt;
    }
  }

  /**
   * Applies the zero-G tumble + cartoon flail + shrink/fade onto a rig's root Group.
   * Call right after rig.update(...) so it cleanly overrides ground placement without
   * needing invasive edits to GltfCharacterRig.
   */
  public applyToRoot(key: string, root: THREE.Group, time: number): boolean {
    const entry = this.entries.get(key);
    if (!entry) {
      // Ensure non-drifting rigs have clean upright pitch/roll
      root.rotation.x = 0;
      root.rotation.z = 0;
      return false;
    }

    const progress = Math.min(1, entry.elapsed / entry.duration);
    // Little cartoon flail wobble while tumbling away
    const flail = Math.sin(time * 18) * 0.16 * (1 - progress * 0.5);

    root.position.set(entry.x, entry.y, entry.z);
    root.rotation.set(entry.rotX + flail, entry.rotY, entry.rotZ - flail * 0.8);

    // Smoothly shrink into the distant cosmic void after the first 45% of the drift
    const fadeT = progress < 0.45 ? 0 : (progress - 0.45) / 0.55;
    const scale = Math.max(0.001, 1 - fadeT * fadeT * 0.96);
    root.scale.setScalar(scale);
    root.visible = progress < 0.99;

    // Hide the ground shadow blob (first CircleGeometry child on root) when off the platform
    if (root.children.length > 0) {
      root.children[0].visible = false;
    }

    return true;
  }

  /** Subtle cartoon teeter-wobble on Goopy's root when standing right on the edge. */
  public static applyEdgeWobble(root: THREE.Group, danger01: number, time: number): void {
    if (danger01 <= 0.45) {
      root.rotation.z = 0;
      root.rotation.x = 0;
      return;
    }
    const intensity = (danger01 - 0.45) / 0.55;
    root.rotation.z = Math.sin(time * 16) * 0.11 * intensity;
    root.rotation.x = Math.cos(time * 12) * 0.05 * intensity;
  }
}
