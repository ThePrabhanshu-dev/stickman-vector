/** Axis-aligned rectangle in world space. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A movable AABB body. x/y is the top-left corner. */
export interface Body extends Rect {
  vx: number;
  vy: number;
  onGround: boolean;
}

/** Collision flags returned by moveBody for the current step. */
export interface CollisionFlags {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
}

export const COYOTE_TIME = 0.1; // 100 ms
export const JUMP_BUFFER = 0.12; // 120 ms

export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function overlapsWithTolerance(a: Rect, b: Rect, tolerance: number): boolean {
  return (
    a.x < b.x + b.w + tolerance &&
    a.x + a.w > b.x - tolerance &&
    a.y < b.y + b.h + tolerance &&
    a.y + a.h > b.y - tolerance
  );
}

/** Circle vs AABB test used by saw blades. */
export function circleIntersectsRect(cx: number, cy: number, radius: number, rect: Rect): boolean {
  const nearestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const nearestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - nearestX;
  const dy = cy - nearestY;
  return dx * dx + dy * dy < radius * radius;
}

export function rectCenter(r: Rect): { x: number; y: number } {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

export function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

/**
 * Moves a body through the static world using axis-separated AABB resolution.
 * Large displacements are split into small sub-steps so fast falls cannot tunnel.
 * Caller applies gravity and resets flags before calling.
 */
export function moveBody(
  body: Body,
  solids: readonly Rect[],
  dt: number,
  flags?: CollisionFlags,
): CollisionFlags {
  const out: CollisionFlags = flags ?? { left: false, right: false, up: false, down: false };
  const totalX = body.vx * dt;
  const totalY = body.vy * dt;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(totalX), Math.abs(totalY)) / 6));
  const stepX = totalX / steps;
  const stepY = totalY / steps;

  for (let step = 0; step < steps; step++) {
    // Horizontal axis.
    if (stepX !== 0) {
      body.x += stepX;
      for (const s of solids) {
        if (!overlaps(body, s)) continue;
        if (stepX > 0) {
          body.x = s.x - body.w;
          out.right = true;
        } else {
          body.x = s.x + s.w;
          out.left = true;
        }
        body.vx = 0;
      }
    }

    // Vertical axis.
    if (stepY !== 0) {
      body.y += stepY;
      for (const s of solids) {
        if (!overlaps(body, s)) continue;
        if (stepY > 0) {
          body.y = s.y - body.h;
          out.down = true;
        } else {
          body.y = s.y + s.h;
          out.up = true;
        }
        body.vy = 0;
      }
    }
  }

  body.onGround = out.down;
  return out;
}

/** A countdown grace window (coyote time and jump buffering). */
export class GraceTimer {
  private remaining = 0;

  constructor(public readonly duration: number) {}

  reset(): void {
    this.remaining = this.duration;
  }

  consume(): void {
    this.remaining = 0;
  }

  tick(dt: number): void {
    if (this.remaining > 0) this.remaining = Math.max(0, this.remaining - dt);
  }

  get active(): boolean {
    return this.remaining > 0;
  }

  get timeLeft(): number {
    return this.remaining;
  }
}

/** Grace period after walking off a ledge where a jump still counts. */
export class CoyoteTimer extends GraceTimer {
  constructor() {
    super(COYOTE_TIME);
  }
}

/** Remembers a jump press for a short time so it fires on touchdown. */
export class JumpBuffer extends GraceTimer {
  constructor() {
    super(JUMP_BUFFER);
  }
}
