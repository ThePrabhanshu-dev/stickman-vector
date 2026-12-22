import {
  clamp,
  CoyoteTimer,
  easeInOutQuad,
  JumpBuffer,
  lerp,
  moveBody,
  overlaps,
  type Rect,
} from '../engine/Physics';
import { COLORS } from '../engine/Palette';

export const PLAYER_WIDTH = 28;
export const PLAYER_HEIGHT = 56;
export const SLIDE_HEIGHT = 28;

const MAX_RUN = 330;
const GROUND_ACCEL = 3200;
const AIR_ACCEL = 2300;
const GROUND_FRICTION = 3400;
const AIR_DRAG = 420;
const GRAVITY = 2200;
const MAX_FALL = 1000;
const JUMP_VELOCITY = -730;
const JUMP_CUT_VELOCITY = -280;
const WALL_SLIDE_SPEED = 170;
const WALL_JUMP_X = 520;
const WALL_JUMP_Y = -540;
const WALL_JUMP_LOCK = 0.1;
const SLIDE_DURATION = 0.42;
const SLIDE_BOOST = 460;
const SLIDE_FRICTION = 560;
const SLIDE_MIN_SPEED = 110;
const LAUNCH_LOCK = 0.09;
const LEDGE_HANG_TIME = 0.09;
const LEDGE_MANTLE_TIME = 0.24;
const LEDGE_COOLDOWN = 0.2;
const TRAIL_LIFE = 0.22;
const TRAIL_INTERVAL = 0.024;
const MAX_TRAIL = 8;

export type PlayerMode = 'normal' | 'slide' | 'ledge' | 'mantle';

export interface PlayerInput {
  left: boolean;
  right: boolean;
  down: boolean;
  jumpPressed: boolean;
  jumpHeld: boolean;
}

interface Point {
  x: number;
  y: number;
}

export interface Limb {
  root: Point;
  joint: Point;
  end: Point;
}

export interface StickPose {
  kind: PlayerMode;
  facing: number;
  head: Point & { r: number };
  hip: Point;
  chest: Point;
  arms: [Limb, Limb];
  legs: [Limb, Limb];
}

interface TrailEntry {
  pose: StickPose;
  age: number;
}

function moveToward(value: number, target: number, maxDelta: number): number {
  if (Math.abs(target - value) <= maxDelta) return target;
  return value + Math.sign(target - value) * maxDelta;
}

/** Analytic two-bone IK. Returns joint and clamped end positions. */
function solveLimb(root: Point, target: Point, l1: number, l2: number, bend: number): Limb {
  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const rawDist = Math.hypot(dx, dy);
  const dirX = rawDist > 0.0001 ? dx / rawDist : 0;
  const dirY = rawDist > 0.0001 ? dy / rawDist : 1;
  const dist = clamp(rawDist, Math.abs(l1 - l2) + 0.001, l1 + l2 - 0.001);
  const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const baseX = root.x + dirX * a;
  const baseY = root.y + dirY * a;
  const perpX = -dirY * bend;
  const perpY = dirX * bend;
  return {
    root,
    joint: { x: baseX + perpX * h, y: baseY + perpY * h },
    end: { x: root.x + dirX * dist, y: root.y + dirY * dist },
  };
}

/**
 * Player movement state machine with coyote time, jump buffering, variable
 * jump height, sliding, wall-slide/wall-jump and ledge grab + mantle.
 * Also builds an articulated stick-figure pose for each simulation step.
 */
export class Player {
  x = 0;
  y = 0;
  w = PLAYER_WIDTH;
  h = PLAYER_HEIGHT;
  vx = 0;
  vy = 0;
  onGround = false;
  alive = true;

  mode: PlayerMode = 'normal';
  facing = 1;
  wallDir = 0;
  wallSliding = false;

  pose: StickPose;
  private readonly coyote = new CoyoteTimer();
  private readonly jumpBuffer = new JumpBuffer();
  private controlLock = 0;
  private canCutJump = false;
  private ledgeCooldown = 0;
  private slideTimer = 0;
  private prevDown = false;
  private hitLeft = false;
  private hitRight = false;

  private ledgeSide = 1;
  private ledgeTop = 0;
  private ledgeMinX = 0;
  private ledgeMaxX = 0;
  private ledgeTimer = 0;
  private mantleFrom: Point = { x: 0, y: 0 };
  private mantleTo: Point = { x: 0, y: 0 };

  private animTime = 0;
  private runPhase = 0;
  private dustTimer = 0;
  private sparkTimer = 0;
  private trailTimer = 0;
  private trail: TrailEntry[] = [];

  // One-step events read by the game for particles and sound.
  justJumped = false;
  justWallJumped = false;
  justSlid = false;
  justGrabbed = false;
  justMantled = false;
  justBounced = false;
  landedThisStep = false;
  landStrength = 0;

  constructor() {
    this.pose = this.buildPose();
  }

  get centerX(): number {
    return this.x + this.w / 2;
  }

  get centerY(): number {
    return this.y + this.h / 2;
  }

  get wallContactX(): number {
    return this.wallDir > 0 ? this.x + this.w : this.x;
  }

  get rect(): Rect {
    return { x: this.x, y: this.y, w: this.w, h: this.h };
  }

  /** Instantly places the player at a spawn point (top-left coordinates). */
  revive(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.w = PLAYER_WIDTH;
    this.h = PLAYER_HEIGHT;
    this.vx = 0;
    this.vy = 0;
    this.onGround = true;
    this.alive = true;
    this.mode = 'normal';
    this.facing = 1;
    this.wallDir = 0;
    this.wallSliding = false;
    this.controlLock = 0;
    this.canCutJump = false;
    this.ledgeCooldown = 0;
    this.slideTimer = 0;
    this.prevDown = false;
    this.hitLeft = false;
    this.hitRight = false;
    this.ledgeTimer = 0;
    this.coyote.reset();
    this.jumpBuffer.consume();
    this.trail = [];
    this.trailTimer = 0;
    this.dustTimer = 0;
    this.sparkTimer = 0;
    this.justJumped = false;
    this.justWallJumped = false;
    this.justSlid = false;
    this.justGrabbed = false;
    this.justMantled = false;
    this.justBounced = false;
    this.landedThisStep = false;
    this.wantsFootDust = false;
    this.wantsWallSparks = false;
    this.trail = [];
    this.pose = this.buildPose();
  }

  kill(): void {
    this.alive = false;
    this.vx = 0;
    this.vy = 0;
  }

  update(dt: number, input: PlayerInput, solids: readonly Rect[], ledgeSolids: readonly Rect[]): void {
    this.animTime += dt;
    this.justJumped = false;
    this.justWallJumped = false;
    this.justSlid = false;
    this.justGrabbed = false;
    this.justMantled = false;
    this.justBounced = false;
    this.landedThisStep = false;
    this.landStrength = 0;
    this.wantsFootDust = false;
    this.wantsWallSparks = false;

    const prevVy = this.vy;
    const wasGroundedAtStart = this.onGround;

    // Timers.
    this.jumpBuffer.tick(dt);
    if (input.jumpPressed) this.jumpBuffer.reset();
    if (this.controlLock > 0) this.controlLock = Math.max(0, this.controlLock - dt);
    if (this.ledgeCooldown > 0) this.ledgeCooldown = Math.max(0, this.ledgeCooldown - dt);
    if (!this.onGround) this.coyote.tick(dt);

    // Ledge hang and mantle bypass normal movement and collision.
    if (this.mode === 'ledge' || this.mode === 'mantle') {
      this.updateLedge(dt, input.jumpPressed);
      this.finishStep(dt);
      return;
    }

    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);

    // Enter slide on a fresh press of Down while grounded.
    if (input.down && !this.prevDown && this.onGround && this.mode === 'normal') {
      this.startSlide(dir);
    }
    this.prevDown = input.down;

    // Slide timing and automatic stand-up when there is head room.
    if (this.mode === 'slide') {
      this.slideTimer = Math.max(0, this.slideTimer - dt);
      if (this.slideTimer <= 0 && !input.down && this.canStand(solids)) {
        this.endSlide();
      }
    }

    // Facing (wall contact overrides later).
    if (this.mode !== 'slide' && this.controlLock <= 0 && dir !== 0) this.facing = dir;

    // Horizontal velocity.
    if (this.controlLock > 0) {
      if (Math.abs(this.vx) > MAX_RUN) {
        this.vx = moveToward(this.vx, Math.sign(this.vx) * MAX_RUN, 90 * dt);
      }
    } else if (this.mode === 'slide') {
      const decel = (this.onGround ? SLIDE_FRICTION : SLIDE_FRICTION * 0.45) * dt;
      this.vx = moveToward(this.vx, this.facing * SLIDE_MIN_SPEED, decel);
    } else {
      this.applyRun(dir, this.onGround ? GROUND_ACCEL : AIR_ACCEL, dt);
    }

    // Wall direction is derived from the previous step's contact flags.
    this.wallDir = 0;
    this.wallSliding = false;
    if (!this.onGround && this.mode === 'normal') {
      if (input.right && this.hitRight) this.wallDir = 1;
      else if (input.left && this.hitLeft) this.wallDir = -1;
      if (this.wallDir !== 0) {
        this.facing = this.wallDir;
        this.controlLock = 0;
      }
    }

    // Jumping: buffered press + (ground / coyote / wall).
    let jumpedThisStep = false;
    if (this.jumpBuffer.active) {
      if (this.onGround || this.coyote.active) {
        jumpedThisStep = this.tryGroundJump(solids, input.jumpHeld);
      } else if (this.wallDir !== 0) {
        this.wallJump();
        jumpedThisStep = true;
      }
    }

    // Variable jump height: releasing a normal jump early clips its upward velocity.
    // Wall-jumps and bounce-pad launches keep their full arc.
    if (this.canCutJump && !input.jumpHeld && this.vy < JUMP_CUT_VELOCITY) {
      this.vy = JUMP_CUT_VELOCITY;
      this.canCutJump = false;
    }

    // Gravity.
    this.vy = Math.min(this.vy + GRAVITY * dt, MAX_FALL);
    if (this.vy >= 0) this.canCutJump = false;

    // Wall slide clamp.
    if (!this.onGround && this.mode === 'normal' && this.wallDir !== 0) {
      const pressing =
        (this.wallDir === 1 && input.right) || (this.wallDir === -1 && input.left);
      if (pressing) {
        if (this.vy > 0) this.wallSliding = true;
        if (this.vy > WALL_SLIDE_SPEED) this.vy = WALL_SLIDE_SPEED;
      }
    }

    // Move + resolve against solids.
    const flags = moveBody(this, solids, dt);
    this.hitLeft = flags.left;
    this.hitRight = flags.right;
    this.onGround = flags.down;

    if (flags.down) {
      this.coyote.reset();
      this.controlLock = 0;
      this.wallDir = 0;
      this.wallSliding = false;
      if (!wasGroundedAtStart && !jumpedThisStep && prevVy > 150) {
        this.landedThisStep = true;
        this.landStrength = clamp(prevVy / 950, 0.2, 1);
      }
    }

    // Jump buffering: a press just before touchdown fires immediately on landing.
    if (this.jumpBuffer.active && this.onGround && !jumpedThisStep) {
      if (this.tryGroundJump(solids, input.jumpHeld)) {
        jumpedThisStep = true;
        this.landedThisStep = false;
        this.landStrength = 0;
      }
    }

    // Ledge grab: upper body near a top corner while falling.
    if (
      !jumpedThisStep &&
      !this.onGround &&
      this.mode === 'normal' &&
      this.vy > 30 &&
      this.ledgeCooldown <= 0
    ) {
      this.tryGrabLedge(ledgeSolids);
    }

    // Footstep dust.
    if (this.onGround && this.mode === 'normal') {
      const speed = Math.abs(this.vx);
      if (speed > 120) {
        this.runPhase += speed * dt * 0.052;
        this.dustTimer -= dt;
        if (this.dustTimer <= 0) {
          this.dustTimer = clamp(0.12 - speed * 0.00016, 0.055, 0.12);
          this.wantsFootDust = true;
        }
      } else {
        this.runPhase = 0;
        this.dustTimer = 0;
      }
    }

    if (this.wallSliding) {
      this.sparkTimer -= dt;
      if (this.sparkTimer <= 0) {
        this.sparkTimer = 0.055;
        this.wantsWallSparks = true;
      }
    } else {
      this.sparkTimer = 0;
    }

    this.finishStep(dt);
  }

  // One-step particle request flags (set during update, cleared by the game).
  wantsFootDust = false;
  wantsWallSparks = false;

  private applyRun(dir: number, accel: number, dt: number): void {
    if (dir !== 0) {
      const target = dir * MAX_RUN;
      const sameSignOverspeed = Math.abs(this.vx) > MAX_RUN && Math.sign(this.vx) === dir;
      if (sameSignOverspeed) {
        // Preserve wall-jump / slide momentum; bleed it gently toward run speed.
        this.vx = moveToward(this.vx, target, 150 * dt);
      } else {
        this.vx = moveToward(this.vx, target, accel * dt);
      }
    } else if (Math.abs(this.vx) > MAX_RUN) {
      this.vx = moveToward(this.vx, Math.sign(this.vx) * MAX_RUN, 180 * dt);
    } else {
      this.vx = moveToward(this.vx, 0, (this.onGround ? GROUND_FRICTION : AIR_DRAG) * dt);
    }
  }

  private startSlide(dir: number): void {
    const d = dir !== 0 ? dir : Math.abs(this.vx) > 24 ? Math.sign(this.vx) : this.facing;
    this.facing = d;
    this.mode = 'slide';
    this.y += PLAYER_HEIGHT - SLIDE_HEIGHT;
    this.h = SLIDE_HEIGHT;
    this.vx = d * Math.max(Math.abs(this.vx) * 1.25, SLIDE_BOOST);
    this.slideTimer = SLIDE_DURATION;
    this.controlLock = 0;
    this.wallDir = 0;
    this.wallSliding = false;
    this.justSlid = true;
  }

  private endSlide(): void {
    if (this.mode !== 'slide') return;
    this.y -= PLAYER_HEIGHT - SLIDE_HEIGHT;
    this.h = PLAYER_HEIGHT;
    this.mode = 'normal';
  }

  /** True when the player fits in standing height without hitting a ceiling. */
  canStand(solids: readonly Rect[]): boolean {
    if (this.mode !== 'slide') return true;
    const standing: Rect = {
      x: this.x,
      y: this.y - (PLAYER_HEIGHT - SLIDE_HEIGHT),
      w: PLAYER_WIDTH,
      h: PLAYER_HEIGHT,
    };
    for (const s of solids) {
      if (overlaps(standing, s)) return false;
    }
    return true;
  }

  private tryGroundJump(solids: readonly Rect[], jumpHeld: boolean): boolean {
    if (this.mode === 'slide') {
      if (!this.canStand(solids)) return false;
      this.endSlide();
    }
    this.vy = JUMP_VELOCITY;
    this.vx = Math.max(-MAX_RUN, Math.min(MAX_RUN, this.vx));
    this.onGround = false;
    this.coyote.consume();
    this.jumpBuffer.consume();
    this.controlLock = 0;
    this.wallDir = 0;
    this.wallSliding = false;
    this.hitLeft = false;
    this.hitRight = false;
    this.slideTimer = 0;
    this.justJumped = true;
    this.canCutJump = jumpHeld;
    if (!jumpHeld) {
      this.vy = JUMP_CUT_VELOCITY;
      this.canCutJump = false;
    }
    return true;
  }

  private wallJump(): void {
    this.vx = -this.wallDir * WALL_JUMP_X;
    this.vy = WALL_JUMP_Y;
    this.facing = -this.wallDir;
    this.onGround = false;
    this.wallDir = 0;
    this.wallSliding = false;
    this.hitLeft = false;
    this.hitRight = false;
    this.controlLock = WALL_JUMP_LOCK;
    this.ledgeCooldown = 0.1;
    this.coyote.consume();
    this.jumpBuffer.consume();
    this.slideTimer = 0;
    this.canCutJump = false;
    this.justWallJumped = true;
  }

  /** Launches from a bounce pad, cancelling any slide or lock. */
  bounce(launchX: number, launchY: number): void {
    if (this.mode === 'slide') {
      this.y -= PLAYER_HEIGHT - SLIDE_HEIGHT;
      this.h = PLAYER_HEIGHT;
      this.mode = 'normal';
    } else if (this.mode === 'ledge' || this.mode === 'mantle') {
      return;
    }
    this.vx = launchX;
    this.vy = launchY;
    this.onGround = false;
    this.controlLock = LAUNCH_LOCK;
    this.wallDir = 0;
    this.wallSliding = false;
    this.hitLeft = false;
    this.hitRight = false;
    this.slideTimer = 0;
    this.canCutJump = false;
    this.coyote.consume();
    this.jumpBuffer.consume();
    if (launchX > 0) this.facing = 1;
    else if (launchX < 0) this.facing = -1;
    this.justBounced = true;
  }

  private tryGrabLedge(ledgeSolids: readonly Rect[]): boolean {
    const cx = this.x + this.w / 2;
    for (const s of ledgeSolids) {
      if (s.w < 40 || s.h < 18) continue;
      const top = s.y;
      if (this.y < top - 12 || this.y > top + 22) continue;

      const right = this.x + this.w;
      const left = this.x;
      const leftEdge = s.x;
      const rightEdge = s.x + s.w;

      // Hanging on the left corner: platform lies to the player's right.
      if (cx < leftEdge && right > leftEdge - 12 && right < leftEdge + 14) {
        this.enterLedge(1, leftEdge - this.w, top, s);
        return true;
      }
      // Hanging on the right corner: platform lies to the player's left.
      if (cx > rightEdge && left > rightEdge - 14 && left < rightEdge + 12) {
        this.enterLedge(-1, rightEdge, top, s);
        return true;
      }
    }
    return false;
  }

  private enterLedge(side: number, snapX: number, top: number, solid: Rect): void {
    this.mode = 'ledge';
    this.ledgeSide = side;
    this.ledgeTop = top;
    this.ledgeMinX = solid.x;
    this.ledgeMaxX = solid.x + solid.w;
    this.x = snapX;
    this.y = top - 10;
    this.w = PLAYER_WIDTH;
    this.h = PLAYER_HEIGHT;
    this.vx = 0;
    this.vy = 0;
    this.onGround = false;
    this.wallDir = 0;
    this.wallSliding = false;
    this.controlLock = 0;
    this.hitLeft = false;
    this.hitRight = false;
    this.facing = side;
    this.ledgeTimer = 0;
    this.coyote.consume();
    this.jumpBuffer.consume();
    this.justGrabbed = true;
  }

  private updateLedge(dt: number, jumpPressed: boolean): void {
    if (this.mode === 'ledge') {
      this.ledgeTimer += dt;
      if (this.ledgeTimer >= LEDGE_HANG_TIME || jumpPressed) {
        this.mode = 'mantle';
        this.ledgeTimer = 0;
        this.mantleFrom = { x: this.x, y: this.y };
        const targetX =
          this.ledgeSide === 1
            ? clamp(this.ledgeMinX + 6, this.ledgeMinX, this.ledgeMaxX - PLAYER_WIDTH)
            : clamp(this.ledgeMaxX - PLAYER_WIDTH - 6, this.ledgeMinX, this.ledgeMaxX - PLAYER_WIDTH);
        this.mantleTo = { x: targetX, y: this.ledgeTop - PLAYER_HEIGHT };
      }
      return;
    }

    // Mantle.
    this.ledgeTimer += dt;
    const p = Math.min(1, this.ledgeTimer / LEDGE_MANTLE_TIME);
    const eased = easeInOutQuad(p);
    this.x = lerp(this.mantleFrom.x, this.mantleTo.x, eased);
    this.y = lerp(this.mantleFrom.y, this.mantleTo.y, eased) - Math.sin(p * Math.PI) * 5;
    if (p >= 1) {
      this.x = this.mantleTo.x;
      this.y = this.mantleTo.y;
      this.mode = 'normal';
      this.h = PLAYER_HEIGHT;
      this.vx = 0;
      this.vy = 0;
      this.onGround = true;
      this.coyote.reset();
      this.ledgeCooldown = LEDGE_COOLDOWN;
      this.hitLeft = false;
      this.hitRight = false;
      this.justMantled = true;
    }
  }

  private finishStep(dt: number): void {
    this.pose = this.buildPose();
    // Decay and record motion trail snapshots.
    for (const entry of this.trail) entry.age += dt;
    this.trail = this.trail.filter((entry) => entry.age < TRAIL_LIFE);
    this.trailTimer -= dt;
    const fast =
      this.mode === 'slide'
        ? Math.abs(this.vx) > 170
        : Math.abs(this.vx) > 380 || this.vy > 560;
    if (fast && this.trailTimer <= 0) {
      this.trail.push({ pose: this.pose, age: 0 });
      if (this.trail.length > MAX_TRAIL) this.trail.shift();
      this.trailTimer = TRAIL_INTERVAL;
    }
  }

  /** Builds the current articulated silhouette in world coordinates. */
  private buildPose(): StickPose {
    switch (this.mode) {
      case 'slide':
        return this.buildSlidePose();
      case 'ledge':
        return this.buildLedgePose();
      case 'mantle':
        return this.buildMantlePose();
      default:
        if (!this.onGround && this.wallDir !== 0) return this.buildWallPose();
        if (!this.onGround) return this.buildAirPose();
        return this.buildGroundPose();
    }
  }

  private buildGroundPose(): StickPose {
    const f = this.facing;
    const sf = clamp(Math.abs(this.vx) / MAX_RUN, 0, 1);
    const cyc = Math.sin(this.runPhase);
    const cos = Math.cos(this.runPhase);
    const moving = sf > 0.05;
    const bob = moving
      ? Math.abs(Math.sin(this.runPhase)) * 1.25 * sf
      : 0.35 + Math.sin(this.animTime * 2.3) * 0.35;
    const lean = f * sf * 2.4;

    const hip: Point = { x: this.x + 14 + lean * 0.35, y: this.y + 30 - bob };
    const chest: Point = { x: this.x + 14 + lean, y: this.y + 15.5 - bob * 0.6 };
    const head: Point & { r: number } = {
      x: this.x + 14 + lean * 1.15 + f * 0.6,
      y: this.y + 7.4 - bob * 0.35,
      r: 6.2,
    };

    const stride = 10 * sf;
    const idleSpread = (1 - sf) * 4.5;
    const footA: Point = {
      x: this.x + 14 + f * (cyc * stride + idleSpread),
      y: this.y + 55.5 - Math.max(0, cos) * 4.8 * sf,
    };
    const footB: Point = {
      x: this.x + 14 - f * (cyc * stride - idleSpread),
      y: this.y + 55.5 - Math.max(0, -cos) * 4.8 * sf,
    };

    const armSwing = 9 * sf;
    const handA: Point = {
      x: chest.x - f * cyc * armSwing + (1 - sf) * -2.5,
      y: this.y + 34.4 - Math.abs(cyc) * 2.4 * sf,
    };
    const handB: Point = {
      x: chest.x + f * cyc * armSwing + (1 - sf) * 2.8,
      y: this.y + 34.4 - Math.abs(cyc) * 2.4 * sf,
    };

    return {
      kind: 'normal',
      facing: f,
      head,
      hip,
      chest,
      arms: [
        solveLimb(chest, handA, 9.6, 9.6, f),
        solveLimb(chest, handB, 9.6, 9.6, f),
      ],
      legs: [
        solveLimb(hip, footA, 13, 13.4, -f),
        solveLimb(hip, footB, 13, 13.4, -f),
      ],
    };
  }

  private buildAirPose(): StickPose {
    const f = this.facing;
    const rise = clamp(-this.vy / 650, 0, 1);
    const fall = clamp(this.vy / 700, 0, 1);
    const hip: Point = { x: this.x + 14, y: this.y + 29.5 };
    const chest: Point = { x: this.x + 14 + f * 2.2, y: this.y + 15.2 };
    const head: Point & { r: number } = {
      x: this.x + 14 + f * 3.2,
      y: this.y + 7.2,
      r: 6.2,
    };

    const handFront: Point = {
      x: this.x + 14 + f * (12 + fall * 1.5),
      y: this.y + 18.5 - rise * 5.5 - fall * 9,
    };
    const handRear: Point = {
      x: this.x + 14 - f * (11 + fall * 2),
      y: this.y + 22 - rise * 5 - fall * 8.5,
    };
    const footFront: Point = {
      x: this.x + 14 + f * (7 + fall * 3),
      y: this.y + 51 - rise * 7,
    };
    const footRear: Point = {
      x: this.x + 14 - f * (8 + fall * 4),
      y: this.y + 54.5 - rise * 4.5,
    };

    return {
      kind: 'normal',
      facing: f,
      head,
      hip,
      chest,
      arms: [
        solveLimb(chest, handFront, 9.6, 9.6, f),
        solveLimb(chest, handRear, 9.6, 9.6, f),
      ],
      legs: [
        solveLimb(hip, footFront, 13, 13.4, -f),
        solveLimb(hip, footRear, 13, 13.4, -f),
      ],
    };
  }

  private buildWallPose(): StickPose {
    const s = this.wallDir;
    const f = s;
    const bob = Math.sin(this.animTime * 19) * 0.6;
    const wallX = s === 1 ? this.x + 28 : this.x;
    const hip: Point = { x: this.x + 14 + s * 2.5, y: this.y + 30 + bob * 0.3 };
    const chest: Point = { x: this.x + 14 + s * 4.2, y: this.y + 16 };
    const head: Point & { r: number } = { x: this.x + 14 + s * 5.6, y: this.y + 8, r: 6.2 };

    const wallHand: Point = { x: wallX, y: this.y + 20 + bob };
    const freeHand: Point = { x: this.x + 14 - s * 7, y: this.y + 27 - bob };
    const footHigh: Point = { x: this.x + (s === 1 ? 25 : 3), y: this.y + 44 + bob * 0.4 };
    const footLow: Point = { x: this.x + (s === 1 ? 24 : 4), y: this.y + 52.5 - bob * 0.3 };

    return {
      kind: 'normal',
      facing: f,
      head,
      hip,
      chest,
      arms: [
        solveLimb(chest, wallHand, 9.8, 9.8, s),
        solveLimb(chest, freeHand, 9.8, 9.8, s),
      ],
      legs: [
        solveLimb(hip, footHigh, 13, 13.4, s),
        solveLimb(hip, footLow, 13, 13.4, s),
      ],
    };
  }

  private buildSlidePose(): StickPose {
    const f = this.facing;
    const wave = Math.sin(this.animTime * 26) * 0.8;
    // The slide pose is drawn in the 28px-high sliding box.
    const head: Point & { r: number } = { x: this.x + 14 + f * 9.6, y: this.y + 9.2, r: 6.2 };
    const chest: Point = { x: this.x + 14 + f * 4.6, y: this.y + 15.8 + wave * 0.3 };
    const hip: Point = { x: this.x + 14 - f * 4.8, y: this.y + 22.6 + wave * 0.3 };

    const handFront: Point = { x: this.x + 14 + f * 14.2, y: this.y + 21.2 + wave };
    const handRear: Point = { x: this.x + 14 - f * 12.4, y: this.y + 21.6 - wave };
    const footFront: Point = { x: this.x + 14 + f * 13.2, y: this.y + 26.2 };
    const footRear: Point = { x: this.x + 14 - f * 12.6, y: this.y + 26.4 + wave * 0.4 };

    return {
      kind: 'slide',
      facing: f,
      head,
      hip,
      chest,
      arms: [
        solveLimb(chest, handFront, 7.5, 7.5, f),
        solveLimb(chest, handRear, 7.5, 7.5, f),
      ],
      legs: [
        solveLimb(hip, footFront, 11, 11, -f),
        solveLimb(hip, footRear, 11, 11, -f),
      ],
    };
  }

  private buildLedgePose(): StickPose {
    const s = this.ledgeSide;
    const f = s;
    const mx = (lx: number): number => this.x + (s === 1 ? lx : 28 - lx);
    const sway = Math.sin(this.animTime * 5.2) * 0.9;

    const hip: Point = { x: mx(14.5), y: this.y + 31 };
    const chest: Point = { x: mx(17), y: this.y + 19 };
    const head: Point & { r: number } = { x: mx(18.5), y: this.y + 7.6, r: 6.2 };
    const handA: Point = { x: mx(27.5), y: this.y + 10.4 };
    const handB: Point = { x: mx(22.5), y: this.y + 10.4 };
    const footA: Point = { x: mx(11.5) + sway, y: this.y + 54.5 };
    const footB: Point = { x: mx(19) - sway * 0.7, y: this.y + 53.4 };

    return {
      kind: 'ledge',
      facing: f,
      head,
      hip,
      chest,
      arms: [
        solveLimb(chest, handA, 10, 10, s),
        solveLimb(chest, handB, 10, 10, s),
      ],
      legs: [
        solveLimb(hip, footA, 13, 13.4, -s),
        solveLimb(hip, footB, 13, 13.4, -s),
      ],
    };
  }

  private buildMantlePose(): StickPose {
    const s = this.ledgeSide;
    const f = s;
    const p = clamp(this.ledgeTimer / LEDGE_MANTLE_TIME, 0, 1);
    const lift = Math.sin(p * Math.PI);

    const hip: Point = { x: this.x + 14 - s * 1.5, y: this.y + 30 - lift * 1.5 };
    const chest: Point = { x: this.x + 14 + s * (1.5 + 2 * p), y: this.y + 16.5 - p * 1.2 };
    const head: Point & { r: number } = {
      x: this.x + 14 + s * (2 + 2.5 * p),
      y: this.y + 8.2 - p * 0.8,
      r: 6.2,
    };
    const handA: Point = { x: this.x + 14 + s * (10 - 2 * p), y: this.y + 13 + 10 * p };
    const handB: Point = { x: this.x + 14 + s * (7 - 1.5 * p), y: this.y + 17 + 10 * p };
    const footA: Point = { x: this.x + 14 + s * (2 + 6 * p), y: this.y + 51 - lift * 6 + p * 3 };
    const footB: Point = { x: this.x + 14 - s * (3 - 4 * p), y: this.y + 54 - lift * 3 };

    return {
      kind: 'mantle',
      facing: f,
      head,
      hip,
      chest,
      arms: [
        solveLimb(chest, handA, 10, 10, s),
        solveLimb(chest, handB, 10, 10, s),
      ],
      legs: [
        solveLimb(hip, footA, 13, 13.4, -s),
        solveLimb(hip, footB, 13, 13.4, -s),
      ],
    };
  }

  /** Draws the motion trail, white halo and ink silhouette. */
  draw(ctx: CanvasRenderingContext2D): void {
    if (!this.alive) return;

    for (const entry of this.trail) {
      const alpha = (1 - entry.age / TRAIL_LIFE) * 0.24;
      if (alpha > 0.01) drawSkeleton(ctx, entry.pose, COLORS.slate, 3.4, alpha);
    }

    // Halo keeps the silhouette readable in front of dark platforms.
    drawSkeleton(ctx, this.pose, '#ffffff', 8.2, 0.94);
    fillHead(ctx, this.pose.head, '#ffffff', 2.2, 0.94);
    drawSkeleton(ctx, this.pose, COLORS.ink, 4.2, 1);
    fillHead(ctx, this.pose.head, COLORS.ink, 0, 1);
  }

  /** Current motion-trail alpha helper kept for external effects. */
  get runSpeed(): number {
    return Math.abs(this.vx);
  }
}

function drawSkeleton(
  ctx: CanvasRenderingContext2D,
  pose: StickPose,
  color: string,
  lineWidth: number,
  alpha: number,
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo(pose.hip.x, pose.hip.y);
  ctx.lineTo(pose.chest.x, pose.chest.y);
  for (const arm of pose.arms) {
    ctx.moveTo(arm.root.x, arm.root.y);
    ctx.lineTo(arm.joint.x, arm.joint.y);
    ctx.lineTo(arm.end.x, arm.end.y);
  }
  for (const leg of pose.legs) {
    ctx.moveTo(leg.root.x, leg.root.y);
    ctx.lineTo(leg.joint.x, leg.joint.y);
    ctx.lineTo(leg.end.x, leg.end.y);
  }
  ctx.stroke();
  ctx.restore();
}

function fillHead(
  ctx: CanvasRenderingContext2D,
  head: Point & { r: number },
  color: string,
  extra: number,
  alpha: number,
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(head.x, head.y, head.r + extra, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
