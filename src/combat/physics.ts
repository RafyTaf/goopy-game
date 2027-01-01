import { CONFIG } from '../config';

export type LevelCollisionResolver = (pos: { x: number; z: number }, radius: number) => void;

let levelCollisionResolver: LevelCollisionResolver | null = null;
let ringOutEdgeAwarenessEnabled = true;

export function setLevelCollisionResolver(fn: LevelCollisionResolver | null): void {
  levelCollisionResolver = fn;
}

export function setRingOutEdgeAwarenessEnabled(enabled: boolean): void {
  ringOutEdgeAwarenessEnabled = enabled;
}

export function isRingOutEdgeAwarenessEnabled(): boolean {
  return ringOutEdgeAwarenessEnabled;
}

export function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function lerpAngle(current: number, target: number, t: number): number {
  const diff = normalizeAngle(target - current);
  return current + diff * Math.min(1, t);
}

export function resolveArenaCollision(pos: { x: number; z: number }, radius: number): void {
  if (levelCollisionResolver) {
    levelCollisionResolver(pos, radius);
    return;
  }

  for (const obs of CONFIG.arena.obstacles) {
    const dx = pos.x - obs.x;
    const dz = pos.z - obs.z;
    const minDist = radius + obs.radius;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq) || 0.0001;
      const overlap = minDist - dist;
      pos.x += (dx / dist) * overlap;
      pos.z += (dz / dist) * overlap;
    }
  }
}

export function clampToArena(pos: { x: number; z: number }, margin: number): void {
  if (!ringOutEdgeAwarenessEnabled) return;
  const maxR = Math.max(1, CONFIG.arena.radius - margin);
  const rSq = pos.x * pos.x + pos.z * pos.z;
  if (rSq > maxR * maxR) {
    const r = Math.sqrt(rSq);
    pos.x = (pos.x / r) * maxR;
    pos.z = (pos.z / r) * maxR;
  }
}

export function resolveEntitySeparation(
  a: { x: number; z: number },
  rA: number,
  b: { x: number; z: number },
  rB: number,
): void {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const minDist = rA + rB;
  const distSq = dx * dx + dz * dz;
  if (distSq < minDist * minDist) {
    const dist = Math.sqrt(distSq) || 0.0001;
    const overlap = (minDist - dist) * 0.5;
    const nx = dx / dist;
    const nz = dz / dist;
    a.x -= nx * overlap;
    a.z -= nz * overlap;
    b.x += nx * overlap;
    b.z += nz * overlap;
  }
}

export function isHitInArc(
  attacker: { x: number; z: number; rotation: number },
  target: { x: number; z: number },
  targetRadius: number,
  range: number,
  arcRad: number,
): boolean {
  const dx = target.x - attacker.x;
  const dz = target.z - attacker.z;
  const dist = Math.hypot(dx, dz);
  if (dist > range + targetRadius) return false;
  if (dist < targetRadius * 0.9) return true;

  const angleToTarget = Math.atan2(dx, dz);
  const delta = Math.abs(normalizeAngle(angleToTarget - attacker.rotation));
  return delta <= arcRad * 0.5 + 0.15;
}

/**
 * Honest, slightly player-forgiving hit volume for enemy melee attacks.
 * Uses tightened player hurtbox (0.72 * radius) and zero hidden arc padding so
 * enemies never connect across empty air or behind their facing.
 */
export function isEnemyHitInArc(
  attacker: { x: number; z: number; rotation: number },
  target: { x: number; z: number },
  targetRadius: number,
  range: number,
  arcRad: number,
): boolean {
  const dx = target.x - attacker.x;
  const dz = target.z - attacker.z;
  const dist = Math.hypot(dx, dz);
  const hurtRadius = targetRadius * 0.72;
  if (dist > range + hurtRadius) return false;
  if (dist < hurtRadius * 0.65) return true;

  const angleToTarget = Math.atan2(dx, dz);
  const delta = Math.abs(normalizeAngle(angleToTarget - attacker.rotation));
  return delta <= arcRad * 0.5;
}
