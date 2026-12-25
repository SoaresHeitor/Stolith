/**
 * STOLITH v6.2 - Shared critically damped spring physics (zeta = 1.0, zero bounce)
 * and passive 30 FPS orbit frame-pacing shared across Tier-0 WebGPU, Tier-1 WebGL2, and Tier-2 Canvas2D.
 */
export interface SpringChannel {
  val: number;
  target: number;
  vel: number;
}

export const SPRING_EPSILON = 1e-4;
export const PASSIVE_ORBIT_INTERVAL_MS = 33.3; // ~30 FPS when only passive autoOrbit runs (~70% GPU savings)
export const ORBIT_RAD_PER_SEC = 0.24;

export function createSpring(initial: number): SpringChannel {
  return { val: initial, target: initial, vel: 0 };
}

/** Returns true while motion remains active above EPSILON. */
export function stepSpring(s: SpringChannel, dt: number, stiffness = 140): boolean {
  const damping = 2 * Math.sqrt(stiffness);
  const force = -stiffness * (s.val - s.target) - damping * s.vel;
  s.vel += force * dt;
  s.val += s.vel * dt;

  const settled = Math.abs(s.val - s.target) < SPRING_EPSILON && Math.abs(s.vel) < SPRING_EPSILON;
  if (settled) {
    s.val = s.target;
    s.vel = 0;
  }
  return !settled;
}
