import {
  circleIntersectsRect,
  clamp,
  moveBody,
  overlaps,
  type Body,
  type Rect,
} from '../engine/Physics';
import { COLORS } from '../engine/Palette';
import type {
  BouncePadDef,
  CheckpointDef,
  CrateDef,
  CrateSlotDef,
  CrumbleDef,
  PortalDef,
  SawDef,
  SpikeDef,
} from '../levels/levels';

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/* ------------------------------------------------------------------ */
/* Static spikes                                                       */
/* ------------------------------------------------------------------ */

export class Spike {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly dir: 'up' | 'down';
  readonly hitbox: Rect;
  private readonly teeth: number;

  constructor(def: SpikeDef) {
    this.x = def.x;
    this.y = def.y;
    this.w = def.w;
    this.h = def.h;
    this.dir = def.dir ?? 'up';
    // Forgiving hitbox: 75% of the visual bounds, centered.
    this.hitbox = {
      x: def.x + def.w * 0.125,
      y: def.y + def.h * 0.125,
      w: def.w * 0.75,
      h: def.h * 0.75,
    };
    this.teeth = Math.max(1, Math.min(10, Math.round(def.w / (def.h * 0.62))));
  }

  hits(rect: Rect): boolean {
    return overlaps(rect, this.hitbox);
  }

  draw(ctx: CanvasRenderingContext2D): void {
    const { x, y, w, h } = this;
    const cx = x + w / 2;
    const cy = y + h / 2;
    const halfW = w / 2;
    const halfH = h / 2;
    const tw = w / this.teeth;

    ctx.save();
    ctx.translate(cx, cy);
    if (this.dir === 'down') ctx.rotate(Math.PI);

    // Base shadow.
    ctx.fillStyle = 'rgba(127, 15, 40, 0.25)';
    roundRectPath(ctx, -halfW, halfH - 2, w, 5, 2);
    ctx.fill();

    const grad = ctx.createLinearGradient(0, -halfH, 0, halfH);
    grad.addColorStop(0, '#ff5b76');
    grad.addColorStop(0.45, COLORS.crimson);
    grad.addColorStop(1, COLORS.crimsonDeep);

    ctx.fillStyle = grad;
    ctx.strokeStyle = '#7f0f28';
    ctx.lineWidth = 1.4;
    ctx.lineJoin = 'round';
    for (let i = 0; i < this.teeth; i++) {
      const bx0 = -halfW + i * tw;
      const bx1 = bx0 + tw;
      const tipX = bx0 + tw / 2;
      ctx.beginPath();
      ctx.moveTo(bx0, halfH);
      ctx.lineTo(tipX, -halfH);
      ctx.lineTo(bx1, halfH);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Thin metallic highlight on the left edge.
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(tipX, -halfH + 3);
      ctx.lineTo(bx0 + tw * 0.2, halfH - 2);
      ctx.stroke();
      ctx.strokeStyle = '#7f0f28';
      ctx.lineWidth = 1.4;
    }
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/* Spinning saw blades (stationary or waypoint patrol)                 */
/* ------------------------------------------------------------------ */

export class Saw {
  x: number;
  y: number;
  readonly r: number;
  readonly hitRadius: number;
  private readonly startX: number;
  private readonly startY: number;
  private readonly path: readonly { x: number; y: number }[];
  private readonly pathLengths: number[] = [];
  private readonly totalLength: number;
  private readonly speed: number;
  private readonly phase: number;
  private time = 0;
  private rotation = 0;

  constructor(def: SawDef) {
    this.startX = def.x;
    this.startY = def.y;
    this.x = def.x;
    this.y = def.y;
    this.r = def.r ?? 30;
    this.hitRadius = this.r * 0.82;
    this.path = def.path && def.path.length > 1 ? def.path : [];
    this.speed = def.speed ?? 140;
    this.phase = def.phase ?? 0;

    let total = 0;
    for (let i = 0; i < this.path.length - 1; i++) {
      const a = this.path[i]!;
      const b = this.path[i + 1]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      this.pathLengths.push(len);
      total += len;
    }
    this.totalLength = total;
    this.reset();
  }

  reset(): void {
    this.time = 0;
    this.rotation = 0;
    this.placeOnPath();
  }

  private placeOnPath(): void {
    if (this.path.length < 2 || this.totalLength <= 0) {
      this.x = this.startX;
      this.y = this.startY;
      return;
    }
    const cycle = this.totalLength * 2;
    const raw = (((this.time * this.speed + this.phase) % cycle) + cycle) % cycle;
    let distance = raw <= this.totalLength ? raw : cycle - raw;
    for (let i = 0; i < this.pathLengths.length; i++) {
      const len = this.pathLengths[i]!;
      const a = this.path[i]!;
      const b = this.path[i + 1]!;
      if (distance <= len || i === this.pathLengths.length - 1) {
        const t = len > 0 ? clamp(distance / len, 0, 1) : 0;
        this.x = a.x + (b.x - a.x) * t;
        this.y = a.y + (b.y - a.y) * t;
        return;
      }
      distance -= len;
    }
  }

  update(dt: number): void {
    this.time += dt;
    this.rotation += dt * 8.5;
    this.placeOnPath();
  }

  hits(rect: Rect): boolean {
    return circleIntersectsRect(this.x, this.y, this.hitRadius, rect);
  }

  draw(ctx: CanvasRenderingContext2D): void {
    const { x, y, r } = this;
    const teeth = r >= 34 ? 12 : 10;

    ctx.save();
    ctx.translate(x, y);

    // Soft crimson warning glow.
    const glow = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 1.75);
    glow.addColorStop(0, 'rgba(239, 45, 86, 0.22)');
    glow.addColorStop(1, 'rgba(239, 45, 86, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.75, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(this.rotation);

    // Toothed blade.
    ctx.beginPath();
    for (let i = 0; i < teeth * 2; i++) {
      const angle = (i / (teeth * 2)) * Math.PI * 2;
      const radius = i % 2 === 0 ? r : r * 0.8;
      const px = Math.cos(angle) * radius;
      const py = Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    const bladeGrad = ctx.createRadialGradient(-r * 0.2, -r * 0.25, r * 0.1, 0, 0, r);
    bladeGrad.addColorStop(0, '#334155');
    bladeGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = bladeGrad;
    ctx.fill();
    ctx.strokeStyle = COLORS.crimson;
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Inner groove.
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.64, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(239, 45, 86, 0.65)';
    ctx.lineWidth = 2;
    ctx.setLineDash([r * 0.22, r * 0.18]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Hub.
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.4, 0, Math.PI * 2);
    ctx.fillStyle = '#e2e8f0';
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, r * 0.16, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.crimson;
    ctx.fill();

    // Rotation highlight.
    ctx.rotate(-this.rotation);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.86, -0.85, -0.3);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/* Yellow bounce pads                                                  */
/* ------------------------------------------------------------------ */

export class BouncePad {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly launchX: number;
  readonly launchY: number;
  squash = 0;
  private squashVel = 0;
  private flash = 0;

  constructor(def: BouncePadDef) {
    this.x = def.x;
    this.y = def.y;
    this.w = def.w ?? 72;
    this.h = def.h ?? 16;
    this.launchX = def.launchX ?? 0;
    this.launchY = def.launchY ?? -1000;
  }

  get rect(): Rect {
    return { x: this.x, y: this.y, w: this.w, h: this.h };
  }

  reset(): void {
    this.squash = 0;
    this.squashVel = 0;
    this.flash = 0;
  }

  trigger(): void {
    this.squash = Math.max(this.squash, 0.85);
    this.squashVel = 0;
    this.flash = 1;
  }

  update(dt: number): void {
    this.flash = Math.max(0, this.flash - dt * 2.8);
    if (this.squash === 0 && Math.abs(this.squashVel) < 0.001) return;
    // Damped spring: squash then a small stretch overshoot.
    const accel = -this.squash * 280 - this.squashVel * 15;
    this.squashVel += accel * dt;
    this.squash += this.squashVel * dt;
    if (Math.abs(this.squash) < 0.0015 && Math.abs(this.squashVel) < 0.01) {
      this.squash = 0;
      this.squashVel = 0;
    }
  }

  draw(ctx: CanvasRenderingContext2D, time: number): void {
    const { x, y, w, h } = this;
    const compress = clamp(this.squash, -0.3, 1);
    const capTop = y + Math.max(0, compress) * 6 - Math.max(0, -compress) * 2;
    const capH = 9 - compress * 2.5;

    ctx.save();

    // Ground glow / pulse when triggered.
    const pulse = 0.5 + Math.sin(time * 3.2 + x * 0.01) * 0.18 + this.flash * 0.5;
    const glow = ctx.createRadialGradient(x + w / 2, y + 4, 4, x + w / 2, y + 4, w * 0.8);
    glow.addColorStop(0, `rgba(255, 212, 59, ${0.28 * pulse})`);
    glow.addColorStop(1, 'rgba(255, 212, 59, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - w * 0.35, y - 30, w * 1.7, 60);

    // Dark base plate.
    ctx.fillStyle = '#111827';
    roundRectPath(ctx, x + 2, y + h - 5, w - 4, 7, 2);
    ctx.fill();

    // Spring coils.
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    const coils = 6;
    const springTop = capTop + capH;
    const springBottom = y + h - 4;
    ctx.beginPath();
    for (let i = 0; i <= coils; i++) {
      const px = x + 8 + ((w - 16) * i) / coils;
      const py = i % 2 === 0 ? springBottom : springTop;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Yellow cap.
    const capGrad = ctx.createLinearGradient(0, capTop, 0, capTop + Math.max(5, capH));
    capGrad.addColorStop(0, '#fff08a');
    capGrad.addColorStop(0.45, COLORS.yellow);
    capGrad.addColorStop(1, COLORS.yellowDeep);
    ctx.fillStyle = capGrad;
    ctx.strokeStyle = '#7a5b00';
    ctx.lineWidth = 1.8;
    roundRectPath(ctx, x, capTop, w, Math.max(5, capH), 4);
    ctx.fill();
    ctx.stroke();

    // Highlight stripe.
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 1.3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + 7, capTop + 2.6);
    ctx.lineTo(x + w - 7, capTop + 2.6);
    ctx.stroke();

    // Upward chevrons.
    ctx.strokeStyle = 'rgba(122, 91, 0, 0.55)';
    ctx.lineWidth = 1.6;
    const mid = x + w / 2;
    ctx.beginPath();
    ctx.moveTo(mid - 7, capTop + capH * 0.72);
    ctx.lineTo(mid, capTop + 4);
    ctx.lineTo(mid + 7, capTop + capH * 0.72);
    ctx.stroke();

    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/* Crumbling platforms                                                 */
/* ------------------------------------------------------------------ */

export type CrumbleState = 'idle' | 'shaking' | 'gone';

export const CRUMBLE_SHAKE_TIME = 0.6;
export const CRUMBLE_RESPAWN_TIME = 2.5;

export interface CrumblePlayerProbe {
  rect: Rect;
  onGround: boolean;
}

export class CrumblePlatform {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  state: CrumbleState = 'idle';
  timer = 0;
  respawnTimer = 0;
  justCracked = false;
  justDropped = false;
  justRespawned = false;
  private readonly cracks: { x1: number; y1: number; x2: number; y2: number }[] = [];

  constructor(def: CrumbleDef) {
    this.x = def.x;
    this.y = def.y;
    this.w = def.w;
    this.h = def.h;
    let seed = Math.floor(def.x * 13 + def.y * 7 + def.w * 3) % 2147483647;
    const rand = (): number => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const crackCount = Math.max(2, Math.round(def.w / 26));
    for (let i = 0; i < crackCount; i++) {
      const sx = def.w * (0.15 + (i / crackCount) * 0.7 + rand() * 0.08);
      let cx = sx;
      let cy = 2;
      const segments = 2 + Math.floor(rand() * 2);
      for (let j = 0; j < segments; j++) {
        const nx = clamp(cx + (rand() - 0.5) * 14, 3, def.w - 3);
        const ny = clamp(cy + def.h / (segments + 0.4), 3, def.h - 2);
        this.cracks.push({ x1: cx, y1: cy, x2: nx, y2: ny });
        cx = nx;
        cy = ny;
      }
    }
  }

  get active(): boolean {
    return this.state !== 'gone';
  }

  get rect(): Rect {
    return { x: this.x, y: this.y, w: this.w, h: this.h };
  }

  reset(): void {
    this.state = 'idle';
    this.timer = 0;
    this.respawnTimer = 0;
    this.justCracked = false;
    this.justDropped = false;
    this.justRespawned = false;
  }

  clearEvents(): void {
    this.justCracked = false;
    this.justDropped = false;
    this.justRespawned = false;
  }

  update(dt: number, player: CrumblePlayerProbe): void {
    if (this.state === 'idle') {
      const feet = player.rect.y + player.rect.h;
      const overlapsX = player.rect.x + player.rect.w > this.x + 3 && player.rect.x < this.x + this.w - 3;
      if (player.onGround && overlapsX && Math.abs(feet - this.y) < 1.6) {
        this.state = 'shaking';
        this.timer = CRUMBLE_SHAKE_TIME;
        this.justCracked = true;
      }
    } else if (this.state === 'shaking') {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.state = 'gone';
        this.timer = 0;
        this.respawnTimer = CRUMBLE_RESPAWN_TIME;
        this.justDropped = true;
      }
    } else {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        if (!overlaps(player.rect, this.rect) || !player.onGround) {
          this.state = 'idle';
          this.timer = 0;
          this.respawnTimer = 0;
          this.justRespawned = true;
        } else {
          this.respawnTimer = 0;
        }
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D, time: number): void {
    const { x, y, w, h } = this;

    if (this.state === 'gone') {
      const progress = clamp(1 - this.respawnTimer / CRUMBLE_RESPAWN_TIME, 0, 1);
      ctx.save();
      ctx.globalAlpha = 0.35 + progress * 0.35;
      ctx.setLineDash([5, 5]);
      ctx.lineDashOffset = -time * 14;
      ctx.strokeStyle = COLORS.slate;
      ctx.lineWidth = 1.6;
      roundRectPath(ctx, x, y, w, h, 3);
      ctx.stroke();
      ctx.setLineDash([]);
      // Respawn progress bar.
      ctx.fillStyle = 'rgba(100,116,139,0.22)';
      ctx.fillRect(x + 4, y + h / 2 - 1.5, w - 8, 3);
      ctx.fillStyle = COLORS.amber;
      ctx.fillRect(x + 4, y + h / 2 - 1.5, (w - 8) * progress, 3);
      ctx.restore();
      return;
    }

    const shaking = this.state === 'shaking';
    let ox = 0;
    let oy = 0;
    if (shaking) {
      const urgency = 1 - this.timer / CRUMBLE_SHAKE_TIME;
      const amp = 1.2 + urgency * 2.4;
      ox = Math.sin(time * 92 + x * 0.3) * amp;
      oy = Math.cos(time * 77 + y * 0.2) * amp * 0.45;
    }

    ctx.save();
    ctx.translate(x + ox, y + oy);

    // Slab.
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, shaking ? '#3a3346' : '#2c3a4e');
    grad.addColorStop(1, '#141d2c');
    ctx.fillStyle = grad;
    ctx.strokeStyle = shaking ? 'rgba(245, 158, 11, 0.85)' : '#0f172a';
    ctx.lineWidth = 1.6;
    roundRectPath(ctx, 0, 0, w, h, 3);
    ctx.fill();
    ctx.stroke();

    // Top highlight.
    ctx.strokeStyle = shaking ? COLORS.yellow : '#7d8ea4';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(4, 1.6);
    ctx.lineTo(w - 4, 1.6);
    ctx.stroke();

    // Cracks.
    ctx.strokeStyle = shaking ? COLORS.yellow : 'rgba(245, 158, 11, 0.6)';
    ctx.lineWidth = shaking ? 1.8 : 1.3;
    ctx.beginPath();
    for (const c of this.cracks) {
      ctx.moveTo(c.x1, c.y1);
      ctx.lineTo(c.x2, c.y2);
    }
    ctx.stroke();

    // Corner notches.
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(2, h - 5, 5, 3);
    ctx.fillRect(w - 7, h - 5, 5, 3);

    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/* Pushable crates + slot bridges                                      */
/* ------------------------------------------------------------------ */

export const CRATE_SIZE = 48;
const CRATE_PUSH_SPEED = 180;
const CRATE_GRAVITY = 2100;
const CRATE_SLOT_GUIDE_SPEED = 340;

export interface CrateSlot {
  x: number;
  y: number;
  w: number;
  occupied: boolean;
}

export function createCrateSlots(defs: readonly CrateSlotDef[] | undefined, size = CRATE_SIZE): CrateSlot[] {
  return (defs ?? []).map((s) => ({ x: s.x, y: s.y, w: s.w ?? size, occupied: false }));
}

export class PushCrate {
  x: number;
  y: number;
  w: number;
  h: number;
  vx = 0;
  vy = 0;
  private pushVx = 0;
  onGround = true;
  locked = false;
  seated = false;
  committedSlot = false;
  justSeated = false;
  justHome = false;
  readonly homeX: number;
  readonly homeY: number;
  readonly slot: CrateSlot | null;

  constructor(def: CrateDef, slot: CrateSlot | null) {
    const size = def.size ?? CRATE_SIZE;
    this.homeX = def.x;
    this.homeY = def.y;
    this.x = def.x;
    this.y = def.y;
    this.w = size;
    this.h = size;
    this.slot = slot;
  }

  get rect(): Rect {
    return { x: this.x, y: this.y, w: this.w, h: this.h };
  }

  /** Full level restart: return to home and free the slot. */
  reset(): void {
    if (this.slot && this.slot.occupied) this.slot.occupied = false;
    this.x = this.homeX;
    this.y = this.homeY;
    this.vx = 0;
    this.vy = 0;
    this.pushVx = 0;
    this.onGround = true;
    this.locked = false;
    this.seated = false;
    this.committedSlot = false;
    this.justSeated = false;
    this.justHome = false;
  }

  private clearEvents(): void {
    this.justSeated = false;
    this.justHome = false;
  }

  private findSupportTop(solids: readonly Rect[], others: readonly PushCrate[]): number | null {
    const bottom = this.y + this.h;
    const centerX = this.x + this.w / 2;
    let best: number | null = null;
    const test = (s: Rect): void => {
      if (centerX <= s.x || centerX >= s.x + s.w) return;
      if (bottom >= s.y - 2.5 && bottom <= s.y + 2.5) {
        if (best === null || s.y < best) best = s.y;
      }
    };
    for (const s of solids) test(s);
    for (const o of others) {
      if (o === this) continue;
      test(o.rect);
    }
    return best;
  }

  /**
   * Advances gravity, slot guidance and seating.
   * Call this before player pushing and before building the solid list.
   */
  update(
    dt: number,
    solids: readonly Rect[],
    others: readonly PushCrate[],
    worldHeight: number,
  ): void {
    this.clearEvents();
    if (this.locked) {
      this.vx = 0;
      this.vy = 0;
      this.onGround = true;
      return;
    }

    // Commit to a crate slot as soon as the center crosses its ledge.
    if (this.slot && !this.slot.occupied && !this.committedSlot) {
      const centerX = this.x + this.w / 2;
      if (centerX > this.slot.x && centerX < this.slot.x + this.slot.w) {
        this.committedSlot = true;
      }
    }

    const supportTop = this.findSupportTop(solids, others);
    if (supportTop !== null) {
      this.y = supportTop - this.h;
      this.vy = 0;
      this.onGround = true;
      // A committed crate that reaches its slot depth becomes a locked bridge.
      if (
        this.committedSlot &&
        this.slot &&
        !this.slot.occupied &&
        Math.abs(this.x - this.slot.x) < 3 &&
        Math.abs(this.y - this.slot.y) < 0.6
      ) {
        this.seatInSlot(this.slot);
        return;
      }
      if (Math.abs(this.pushVx) > 0) {
        this.pushVx -= Math.sign(this.pushVx) * Math.min(Math.abs(this.pushVx), 1600 * dt);
      }
      return;
    }

    this.onGround = false;

    // Falling into a matching slot: slide sideways over the gap while falling.
    if (this.committedSlot && this.slot && !this.slot.occupied) {
      const slot = this.slot;
      this.vy = Math.min(this.vy + CRATE_GRAVITY * dt, 1100);
      this.x += clamp(slot.x - this.x, -CRATE_SLOT_GUIDE_SPEED * dt, CRATE_SLOT_GUIDE_SPEED * dt);
      this.vx = 0;
      const prevY = this.y;
      this.y += this.vy * dt;
      let landed = false;

      for (const s of solids) {
        if (overlaps(this, s) && this.y > prevY) {
          this.y = s.y - this.h;
          this.vy = 0;
          landed = true;
          break;
        }
      }
      if (!landed) {
        for (const o of others) {
          if (o === this) continue;
          if (overlaps(this, o.rect) && this.y > prevY) {
            this.y = o.rect.y - this.h;
            this.vy = 0;
            landed = true;
            break;
          }
        }
      }

      if (landed && Math.abs(this.x - slot.x) < 0.6) {
        this.seatInSlot(slot);
      }
      return;
    }

    // Ordinary free fall with momentum from the last push.
    this.vy = Math.min(this.vy + CRATE_GRAVITY * dt, 1100);
    this.vx = this.pushVx;
    const all: Rect[] = [];
    for (const s of solids) all.push(s);
    for (const o of others) if (o !== this) all.push(o.rect);
    const body: Body = { x: this.x, y: this.y, w: this.w, h: this.h, vx: this.vx, vy: this.vy, onGround: false };
    moveBody(body, all, dt);
    this.x = body.x;
    this.y = body.y;
    this.vy = body.vy;
    this.onGround = body.onGround;
    if (this.onGround) {
      this.pushVx = 0;
    }

    if (this.y > worldHeight + 140) {
      // Never soft-lock a level: a lost crate returns home.
      this.x = this.homeX;
      this.y = this.homeY;
      this.vx = 0;
      this.vy = 0;
      this.pushVx = 0;
      this.onGround = true;
      this.committedSlot = false;
      this.justHome = true;
    }
  }

  private seatInSlot(slot: CrateSlot): void {
    this.x = slot.x;
    this.y = slot.y;
    this.vx = 0;
    this.vy = 0;
    this.pushVx = 0;
    this.locked = true;
    this.seated = true;
    this.onGround = true;
    slot.occupied = true;
    this.justSeated = true;
  }

  /** Attempts a horizontal shove of `dir * 180px/s * dt`. Returns true if the crate moved. */
  tryPush(dir: number, dt: number, solids: readonly Rect[], others: readonly PushCrate[]): boolean {
    if (this.locked || !this.onGround || dir === 0) return false;
    const dx = dir * CRATE_PUSH_SPEED * dt;
    const test: Rect = { x: this.x + dx, y: this.y, w: this.w, h: this.h };
    for (const s of solids) {
      if (overlaps(test, s)) {
        this.pushVx = 0;
        return false;
      }
    }
    for (const o of others) {
      if (o === this) continue;
      if (overlaps(test, o.rect)) {
        this.pushVx = 0;
        return false;
      }
    }
    this.x += dx;
    this.pushVx = dir * CRATE_PUSH_SPEED;
    return true;
  }

  draw(ctx: CanvasRenderingContext2D): void {
    const { x, y, w, h } = this;
    ctx.save();

    // Contact shadow.
    ctx.fillStyle = 'rgba(15, 23, 42, 0.18)';
    if (this.onGround) {
      ctx.beginPath();
      ctx.ellipse(x + w / 2, y + h + 1.5, w * 0.46, 3.4, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Wooden body.
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, '#4a3522');
    grad.addColorStop(1, '#26190f');
    ctx.fillStyle = grad;
    ctx.strokeStyle = this.seated ? COLORS.emerald : COLORS.amber;
    ctx.lineWidth = 2.8;
    ctx.lineJoin = 'round';
    roundRectPath(ctx, x, y, w, h, 5);
    ctx.fill();
    ctx.stroke();

    // Inner frame.
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
    ctx.lineWidth = 1.6;
    roundRectPath(ctx, x + 5, y + 5, w - 10, h - 10, 2);
    ctx.stroke();

    // Diagonal braces.
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.75)';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + 8, y + 8);
    ctx.lineTo(x + w - 8, y + h - 8);
    ctx.moveTo(x + w - 8, y + 8);
    ctx.lineTo(x + 8, y + h - 8);
    ctx.stroke();

    // Center plate.
    ctx.beginPath();
    ctx.arc(x + w / 2, y + h / 2, 8, 0, Math.PI * 2);
    ctx.fillStyle = '#1c130c';
    ctx.fill();
    ctx.strokeStyle = this.seated ? COLORS.emerald : COLORS.amber;
    ctx.lineWidth = 2;
    ctx.stroke();

    if (this.seated) {
      ctx.beginPath();
      ctx.arc(x + w / 2, y + h / 2, 3, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.emerald;
      ctx.fill();
    }

    // Highlight corner ticks.
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x + 5, y + 11);
    ctx.lineTo(x + 5, y + 5);
    ctx.lineTo(x + 11, y + 5);
    ctx.stroke();

    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/* Checkpoints                                                         */
/* ------------------------------------------------------------------ */

export class Checkpoint {
  readonly x: number;
  readonly floorY: number;
  active = false;
  justActivated = false;

  constructor(def: CheckpointDef) {
    this.x = def.x;
    this.floorY = def.floorY;
  }

  get trigger(): Rect {
    return { x: this.x - 8, y: this.floorY - 84, w: 48, h: 84 };
  }

  get respawnX(): number {
    return this.x - 14;
  }

  get respawnY(): number {
    return this.floorY - 56;
  }

  reset(): void {
    this.active = false;
    this.justActivated = false;
  }

  draw(ctx: CanvasRenderingContext2D, time: number): void {
    const { x, floorY, active } = this;
    const top = floorY - 78;
    const poleX = x;
    const wave = Math.sin(time * 5.5 + x * 0.02) * 2.4;

    ctx.save();

    if (active) {
      const glow = ctx.createRadialGradient(x + 10, floorY - 44, 4, x + 10, floorY - 44, 62);
      glow.addColorStop(0, 'rgba(16, 185, 129, 0.3)');
      glow.addColorStop(1, 'rgba(16, 185, 129, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x + 10, floorY - 44, 62, 0, Math.PI * 2);
      ctx.fill();
    }

    // Pedestal.
    ctx.fillStyle = '#0f172a';
    roundRectPath(ctx, poleX - 10, floorY - 5, 26, 5, 2);
    ctx.fill();

    // Pole.
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(poleX, floorY - 2);
    ctx.lineTo(poleX, top);
    ctx.stroke();

    // Pole cap.
    ctx.beginPath();
    ctx.arc(poleX, top, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = active ? COLORS.emerald : COLORS.slate;
    ctx.fill();

    // Flag.
    ctx.beginPath();
    ctx.moveTo(poleX + 2, top + 2);
    ctx.bezierCurveTo(poleX + 13, top + 1 + wave, poleX + 22, top + 7 - wave, poleX + 33, top + 5 + wave);
    ctx.lineTo(poleX + 27, top + 15 + wave * 0.5);
    ctx.lineTo(poleX + 33, top + 26 - wave * 0.5);
    ctx.bezierCurveTo(poleX + 22, top + 27 + wave, poleX + 12, top + 22 - wave, poleX + 2, top + 24);
    ctx.closePath();
    if (active) {
      ctx.shadowColor = 'rgba(16, 185, 129, 0.65)';
      ctx.shadowBlur = 12;
      ctx.fillStyle = COLORS.emerald;
    } else {
      ctx.fillStyle = '#e2e8f0';
    }
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = active ? COLORS.emeraldDeep : COLORS.slate;
    ctx.lineWidth = 1.6;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Inner emblem.
    ctx.strokeStyle = active ? 'rgba(255,255,255,0.85)' : 'rgba(100,116,139,0.6)';
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (active) {
      ctx.moveTo(poleX + 10, top + 14);
      ctx.lineTo(poleX + 14, top + 18);
      ctx.lineTo(poleX + 21, top + 10);
    } else {
      ctx.arc(poleX + 16, top + 14, 4, 0, Math.PI * 2);
    }
    ctx.stroke();

    // Active ground ring.
    if (active) {
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(poleX + 3, floorY, 20 + Math.sin(time * 4) * 1.5, 4, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/* Exit portal                                                         */
/* ------------------------------------------------------------------ */

export class ExitPortal {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;

  constructor(def: PortalDef) {
    this.x = def.x;
    this.y = def.y;
    this.w = def.w;
    this.h = def.h;
  }

  get centerX(): number {
    return this.x + this.w / 2;
  }

  get centerY(): number {
    return this.y + this.h / 2;
  }

  hits(rect: Rect): boolean {
    return overlaps(rect, { x: this.x, y: this.y, w: this.w, h: this.h });
  }

  draw(ctx: CanvasRenderingContext2D, time: number): void {
    const cx = this.centerX;
    const cy = this.centerY;
    const radius = this.w * 0.47;
    const stretch = Math.max(0.75, (this.h / this.w) * 0.9);
    const pulse = 1 + Math.sin(time * 4.2) * 0.045;

    ctx.save();
    ctx.translate(cx, cy);

    // Ambient cyan glow.
    const glow = ctx.createRadialGradient(0, 0, radius * 0.2, 0, 0, radius * 2.4 * stretch);
    glow.addColorStop(0, 'rgba(6, 182, 212, 0.34)');
    glow.addColorStop(0.55, 'rgba(6, 182, 212, 0.12)');
    glow.addColorStop(1, 'rgba(6, 182, 212, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 2.4 * stretch, 0, Math.PI * 2);
    ctx.fill();

    // Floor glow where the portal meets the ground.
    ctx.save();
    ctx.scale(1, 0.3);
    const floorGlow = ctx.createRadialGradient(0, (this.h / 2) / 0.3, 2, 0, (this.h / 2) / 0.3, radius * 1.4);
    floorGlow.addColorStop(0, 'rgba(16, 185, 129, 0.38)');
    floorGlow.addColorStop(1, 'rgba(16, 185, 129, 0)');
    ctx.fillStyle = floorGlow;
    ctx.beginPath();
    ctx.arc(0, (this.h / 2) / 0.3, radius * 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.scale(pulse, pulse * stretch);

    // Portal well.
    const well = ctx.createRadialGradient(0, 0, radius * 0.05, 0, 0, radius);
    well.addColorStop(0, '#f0fdff');
    well.addColorStop(0.28, '#67e8f9');
    well.addColorStop(0.62, '#0891b2');
    well.addColorStop(1, '#083344');
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = well;
    ctx.fill();

    // Outer rotating ring.
    ctx.save();
    ctx.rotate(time * 1.6);
    ctx.strokeStyle = COLORS.cyan;
    ctx.lineWidth = 4;
    ctx.setLineDash([radius * 0.55, radius * 0.36]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, radius * 1.04, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Counter-rotating inner ring.
    ctx.save();
    ctx.rotate(-time * 2.4);
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.9)';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([radius * 0.32, radius * 0.24]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.82, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Swirling spiral arms.
    ctx.save();
    ctx.rotate(time * 3.2);
    for (let arm = 0; arm < 3; arm++) {
      const start = (arm / 3) * Math.PI * 2;
      ctx.beginPath();
      for (let i = 0; i <= 22; i++) {
        const t = i / 22;
        const angle = start + t * Math.PI * 1.35;
        const rr = radius * (0.16 + t * 0.62);
        const px = Math.cos(angle) * rr;
        const py = Math.sin(angle) * rr;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = arm === 0 ? 'rgba(255,255,255,0.9)' : arm === 1 ? 'rgba(103,232,249,0.9)' : 'rgba(52,211,153,0.85)';
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    ctx.restore();

    // Bright core.
    const core = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 0.42);
    core.addColorStop(0, 'rgba(255,255,255,0.95)');
    core.addColorStop(0.45, 'rgba(165,243,252,0.6)');
    core.addColorStop(1, 'rgba(103,232,249,0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.42, 0, Math.PI * 2);
    ctx.fill();

    // Orbiting sparks.
    for (let i = 0; i < 5; i++) {
      const angle = time * 2.2 + (i / 5) * Math.PI * 2;
      const rr = radius * (1.2 + Math.sin(time * 3 + i) * 0.08);
      ctx.beginPath();
      ctx.arc(Math.cos(angle) * rr, Math.sin(angle) * rr * 0.95, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = i % 2 === 0 ? COLORS.cyan : COLORS.emerald;
      ctx.fill();
    }
    ctx.restore();

    // Rim outline.
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 1.08, radius * 1.08 * stretch, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(8, 51, 68, 0.75)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.restore();
  }
}
