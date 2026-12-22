import { ParticleSystem } from './engine/Effects';
import type { GameAction, Input } from './engine/Input';
import { clamp, overlaps, type Rect } from './engine/Physics';
import { COLORS } from './engine/Palette';
import type { SoundManager } from './engine/Sound';
import type { SaveStore } from './engine/Storage';
import {
  BouncePad,
  Checkpoint,
  CRATE_SIZE,
  type CrateSlot,
  CrumblePlatform,
  createCrateSlots,
  ExitPortal,
  PushCrate,
  Saw,
  Spike,
} from './entities/Hazards';
import { Player } from './entities/Player';
import {
  getLevel,
  LEVEL_COUNT,
  starsForTime,
  type HintDef,
  type LevelDef,
  type SolidDef,
} from './levels/levels';
import { HUD, type VictorySummary } from './ui/HUD';

export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 720;
export const FIXED_STEP = 1 / 60;

const RESPAWN_DELAY = 0.22; // 220 ms — well inside the 300 ms target.
const CAMERA_SPEED = 7.5;

export type GameState = 'menu' | 'playing' | 'paused' | 'victory';

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function roundedPath(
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

/**
 * Owns the running level, physics entities, visual effects, camera and screen
 * state. The fixed-step loop calls update(); rendering is done in render().
 */
export class Game {
  state: GameState = 'menu';

  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly input: Input;
  private readonly sound: SoundManager;
  private readonly store: SaveStore;
  private readonly hud: HUD;
  private readonly particles = new ParticleSystem(700);
  private readonly player = new Player();

  private levelDef: LevelDef = getLevel(1);
  private currentLevelId = 1;

  private staticSolids: readonly SolidDef[] = [];
  private ledgeSolids: readonly Rect[] = [];
  private spikes: Spike[] = [];
  private saws: Saw[] = [];
  private crates: PushCrate[] = [];
  private pads: BouncePad[] = [];
  private crumbles: CrumblePlatform[] = [];
  private checkpoints: Checkpoint[] = [];
  private crateSlots: CrateSlot[] = [];
  private portal: ExitPortal = new ExitPortal({ x: 0, y: 0, w: 60, h: 90 });

  private elapsed = 0;
  private deaths = 0;
  private checkpointIndex = -1;
  private respawnTimer = 0;
  private animTime = 0;
  private cameraX = 0;

  private shakeTime = 0;
  private shakeDuration = 0.2;
  private shakeMagnitude = 0;
  private flashRed = 0;

  private cratePushSoundCooldown = 0;
  private portalMoteTimer = 0;

  constructor(
    canvas: HTMLCanvasElement,
    hudRoot: HTMLElement,
    input: Input,
    sound: SoundManager,
    store: SaveStore,
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D context is not available in this browser.');
    this.ctx = ctx;
    this.input = input;
    this.sound = sound;
    this.store = store;

    this.hud = new HUD(hudRoot, {
      onPlay: () => {
        this.sound.playClick();
        this.startLevel(this.store.nextPlayableLevel());
      },
      onSelectLevel: (level) => {
        this.sound.playClick();
        if (this.store.isUnlocked(level)) this.startLevel(level);
      },
      onResume: () => {
        this.sound.playClick();
        this.resume();
      },
      onPause: () => {
        this.sound.playClick();
        this.handleAction('pause');
      },
      onRestart: () => {
        this.sound.playClick();
        if (this.state !== 'menu') this.restartLevel();
      },
      onHudRestart: () => {
        this.sound.playClick();
        if (this.state !== 'menu') this.restartLevel();
      },
      onLevelSelect: () => {
        this.sound.playClick();
        this.returnToTitle();
      },
      onMute: () => {
        this.sound.playClick();
        this.toggleMute();
      },
      onNext: () => {
        this.sound.playClick();
        if (this.state === 'victory' && this.currentLevelId < LEVEL_COUNT) {
          this.startLevel(this.currentLevelId + 1);
        }
      },
      onReplay: () => {
        this.sound.playClick();
        this.startLevel(this.currentLevelId);
      },
      onTitle: () => {
        this.sound.playClick();
        this.returnToTitle();
      },
    });

    this.loadLevel(this.store.nextPlayableLevel(), false);
    this.currentLevelId = this.store.nextPlayableLevel();
    this.showTitle();
  }

  /* ----------------------------- Actions ----------------------------- */

  handleAction(action: GameAction): void {
    this.sound.unlock();
    if (action === 'mute') {
      this.toggleMute();
    } else if (action === 'pause') {
      this.togglePause();
    } else if (action === 'restart') {
      if (this.state !== 'menu') this.restartLevel();
    }
  }

  /** Pause automatically when the tab loses focus. */
  autoPause(): void {
    if (this.state === 'playing') this.pause();
  }

  private toggleMute(): void {
    const muted = !this.sound.muted;
    this.sound.setMuted(muted);
    this.store.setMuted(muted);
    this.hud.setMuted(muted);
  }

  private togglePause(): void {
    if (this.state === 'playing') this.pause();
    else if (this.state === 'paused') this.resume();
  }

  private pause(): void {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.sound.setSliding(false);
    this.input.clearVirtual();
    this.hud.showPause(this.currentLevelId, this.levelDef.name, this.elapsed, this.deaths);
  }

  private resume(): void {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.input.reset();
    this.hud.hidePause();
  }

  private restartLevel(): void {
    if (this.state === 'menu') return;
    this.startLevel(this.currentLevelId);
  }

  private startLevel(id: number): void {
    const levelId = clamp(Math.floor(id), 1, LEVEL_COUNT);
    this.loadLevel(levelId, true);
    this.currentLevelId = levelId;
    this.input.clearJump();
    this.input.clearVirtual();
    this.state = 'playing';
    this.hud.resetHudCache();
    this.hud.setMuted(this.sound.muted);
    this.hud.showPlaying();
    this.syncHud();
  }

  private returnToTitle(): void {
    this.state = 'menu';
    this.sound.setSliding(false);
    this.input.reset();
    this.hud.blurActive();
    this.loadLevel(this.currentLevelId, false);
    this.hud.showTitle(this.store);
  }

  private showTitle(): void {
    this.state = 'menu';
    this.sound.setSliding(false);
    this.hud.setMuted(this.sound.muted);
    this.hud.showTitle(this.store);
  }

  /* ----------------------------- Level setup ----------------------------- */

  private loadLevel(id: number, clearTuning: boolean): void {
    const def = getLevel(id);
    this.levelDef = def;

    this.staticSolids = def.solids;
    this.ledgeSolids = def.solids.filter(
      (s) => s.w >= 48 && s.h >= 18 && s.y >= 120 && s.y <= 640,
    );
    this.spikes = def.spikes.map((s) => new Spike(s));
    this.saws = def.saws.map((s) => new Saw(s));
    this.pads = def.pads.map((p) => new BouncePad(p));
    this.crumbles = def.crumbles.map((c) => new CrumblePlatform(c));
    this.checkpoints = def.checkpoints.map((c) => new Checkpoint(c));
    this.portal = new ExitPortal(def.portal);
    this.particles.clear();

    // Assign each crate to the nearest unclaimed slot ahead of it.
    this.crateSlots = createCrateSlots(def.crateSlots, CRATE_SIZE);
    const claimed = new Set<CrateSlot>();
    this.crates = def.crates.map((crateDef) => {
      const size = crateDef.size ?? CRATE_SIZE;
      let best: CrateSlot | null = null;
      let bestDist = Number.POSITIVE_INFINITY;
      for (const slot of this.crateSlots) {
        if (claimed.has(slot)) continue;
        const dist = slot.x - crateDef.x;
        if (dist >= -4 && dist < bestDist) {
          best = slot;
          bestDist = dist;
        }
      }
      if (best) {
        best.w = size;
        claimed.add(best);
      }
      return new PushCrate(crateDef, best);
    });

    this.elapsed = 0;
    this.deaths = 0;
    this.checkpointIndex = -1;
    this.respawnTimer = 0;
    this.shakeTime = 0;
    this.shakeMagnitude = 0;
    this.flashRed = 0;
    this.cratePushSoundCooldown = 0;
    this.portalMoteTimer = 0.2;

    this.player.revive(def.spawn.x, def.spawn.y);
    this.cameraX = this.cameraTargetX();
    if (clearTuning) {
      this.animTime = 0;
      for (const saw of this.saws) saw.reset();
    }
  }

  /* ----------------------------- Update ----------------------------- */

  update(dt: number): void {
    if (this.state === 'menu') {
      this.animTime += dt;
      for (const saw of this.saws) saw.update(dt);
      return;
    }

    if (this.state === 'paused') {
      return;
    }

    if (this.state === 'victory') {
      this.animTime += dt;
      this.decayEffects(dt);
      for (const saw of this.saws) saw.update(dt);
      for (const pad of this.pads) pad.update(dt);
      this.emitPortalMotes(dt);
      this.particles.update(dt);
      return;
    }

    this.stepPlaying(dt);
  }

  private stepPlaying(dt: number): void {
    this.elapsed += dt;
    this.animTime += dt;
    this.decayEffects(dt);
    const jumpPressed = this.input.consumeJump();

    // Saws keep spinning and patrolling even while waiting to respawn.
    for (const saw of this.saws) saw.update(dt);

    if (!this.player.alive) {
      this.sound.setSliding(false);
      for (const pad of this.pads) pad.update(dt);
      this.updateCratePhysics(dt, this.buildBaseSolids());
      this.emitPortalMotes(dt);
      this.particles.update(dt);
      this.respawnTimer -= dt;
      this.updateCamera(dt);
      if (this.respawnTimer <= 0) this.respawnPlayer();
      return;
    }

    // 1. Crumbling platforms react to the player's previous-step footing.
    for (const crumble of this.crumbles) {
      crumble.update(dt, { rect: this.player.rect, onGround: this.player.onGround });
      if (crumble.justDropped) {
        const cx = crumble.x + crumble.w / 2;
        const cy = crumble.y + crumble.h / 2;
        this.particles.burst(cx, cy, 16, [COLORS.slate, '#cbd5e1', COLORS.amber, '#1e293b'], {
          speedMin: 40,
          speedMax: 210,
          lifeMin: 0.3,
          lifeMax: 0.65,
          sizeMin: 2.2,
          sizeMax: 5.2,
          gravity: 900,
          shape: 'mix',
        });
        this.sound.playCrumble();
        this.addShake(3.2, 0.12);
      } else if (crumble.justRespawned) {
        this.particles.ring(crumble.x + crumble.w / 2, crumble.y + 4, COLORS.slate, 26, 0.28, 2);
        this.particles.dust(crumble.x + crumble.w / 2, crumble.y + 4, 0, 3, 0.5);
      }
      crumble.clearEvents();
    }

    // 2. Crate gravity, slot seating and spring pads.
    const baseSolids = this.buildBaseSolids();
    this.updateCratePhysics(dt, baseSolids);
    for (const pad of this.pads) pad.update(dt);

    // 3. Horizontal pushing.
    if (this.cratePushSoundCooldown > 0) {
      this.cratePushSoundCooldown = Math.max(0, this.cratePushSoundCooldown - dt);
    }
    this.pushCrates(dt, baseSolids);

    // 4. Player simulation with fresh dynamic solids.
    const solids = this.buildAllSolids(baseSolids);
    this.player.update(
      dt,
      {
        left: this.input.left,
        right: this.input.right,
        down: this.input.down,
        jumpPressed,
        jumpHeld: this.input.jumpHeld,
      },
      solids,
      this.ledgeSolids,
    );
    this.handlePlayerEvents();

    // 5. Bounce pads trigger when the player's feet rest on one.
    for (const pad of this.pads) {
      if (this.player.mode === 'ledge' || this.player.mode === 'mantle') break;
      const feet = this.player.y + this.player.h;
      const overlapsX =
        this.player.x + this.player.w > pad.x + 5 && this.player.x < pad.x + pad.w - 5;
      if (this.player.onGround && overlapsX && Math.abs(feet - pad.y) < 1.7) {
        pad.trigger();
        this.player.bounce(pad.launchX, pad.launchY);
        this.sound.playBounce();
        const pcx = pad.x + pad.w / 2;
        this.particles.burst(pcx, pad.y, 14, [COLORS.yellow, '#fff3a6', COLORS.amber], {
          speedMin: 70,
          speedMax: 260,
          lifeMin: 0.25,
          lifeMax: 0.55,
          sizeMin: 2,
          sizeMax: 4.6,
          gravity: 620,
          shape: 'mix',
          angle: -Math.PI / 2,
          spread: Math.PI * 1.3,
        });
        this.particles.ring(pcx, pad.y, COLORS.yellow, 46, 0.32, 3);
        this.addShake(2.6, 0.1);
        break;
      }
    }

    // 6. Hazards. Spike hitboxes are 75% of visual bounds; saws use 82% radius.
    const hazardRect = this.player.rect;
    let killed = false;
    for (const spike of this.spikes) {
      if (spike.hits(hazardRect)) {
        killed = true;
        break;
      }
    }
    if (!killed) {
      for (const saw of this.saws) {
        if (saw.hits(hazardRect)) {
          killed = true;
          break;
        }
      }
    }
    if (!killed && this.player.y > this.levelDef.height + 60) killed = true;

    if (killed) {
      this.killPlayer();
      this.syncHud();
      return;
    }

    // 7. Checkpoints.
    for (let i = 0; i < this.checkpoints.length; i++) {
      const cp = this.checkpoints[i]!;
      if (!cp.active && overlaps(this.player.rect, cp.trigger)) {
        for (const other of this.checkpoints) other.active = false;
        cp.active = true;
        this.checkpointIndex = i;
        cp.justActivated = true;
        this.sound.playCheckpoint();
        this.addShake(1.8, 0.09);
        const fx = cp.x + 16;
        const fy = cp.floorY - 46;
        this.particles.burst(fx, fy, 20, [COLORS.emerald, '#a7f3d0', '#ffffff', '#34d399'], {
          speedMin: 50,
          speedMax: 230,
          lifeMin: 0.35,
          lifeMax: 0.8,
          sizeMin: 2,
          sizeMax: 4.5,
          gravity: 420,
          shape: 'mix',
          angle: -Math.PI / 2,
          spread: Math.PI * 1.5,
        });
        this.particles.ring(fx, fy, COLORS.emerald, 62, 0.42, 3.5);
      }
    }

    // 8. Exit portal.
    if (this.portal.hits(this.player.rect)) {
      this.completeLevel();
      return;
    }

    this.emitPortalMotes(dt);
    this.particles.update(dt);
    this.updateCamera(dt);
    this.syncHud();
  }

  private syncHud(): void {
    this.hud.syncHud({
      levelId: this.currentLevelId,
      levelName: this.levelDef.name,
      time: this.elapsed,
      deaths: this.deaths,
      parTime: this.levelDef.parTime,
    });
  }

  /* ----------------------------- Player events ----------------------------- */

  private handlePlayerEvents(): void {
    const p = this.player;
    const feetX = p.x + p.w / 2;
    const feetY = p.y + p.h;

    if (p.justSlid) {
      this.particles.dust(feetX, feetY, -p.facing, 7, 1.45);
      this.particles.ring(feetX, feetY, COLORS.slate, 26, 0.2, 2);
      this.addShake(1.6, 0.07);
    }

    if (p.justJumped) {
      this.sound.playJump();
      this.particles.dust(feetX, feetY, -p.facing, 4, 1.1);
      this.particles.ring(feetX, feetY - 3, COLORS.slate, 19, 0.17, 2);
    }

    if (p.justWallJumped) {
      this.sound.playWallJump();
      const wallSide = p.vx > 0 ? 1 : -1;
      const wx = wallSide > 0 ? p.x : p.x + p.w;
      this.particles.burst(wx, p.centerY + 6, 9, [COLORS.amber, '#fde68a', '#cbd5e1'], {
        speedMin: 50,
        speedMax: 220,
        lifeMin: 0.2,
        lifeMax: 0.42,
        sizeMin: 1.8,
        sizeMax: 3.6,
        gravity: 520,
        shape: 'line',
        angle: wallSide > 0 ? -0.35 : Math.PI + 0.35,
        spread: 1.7,
      });
      this.particles.ring(wx, p.centerY + 6, '#ffffff', 26, 0.2, 2.5);
    }

    if (p.justGrabbed) {
      this.sound.playLedge();
      const handX = p.facing > 0 ? p.x + p.w : p.x;
      this.particles.dust(handX, p.y + 10, 0, 4, 0.6);
    }

    if (p.justMantled) {
      this.sound.playLand(0.35);
      this.particles.dust(feetX, feetY, -p.facing, 3, 0.7);
    }

    if (p.landedThisStep) {
      const s = p.landStrength;
      if (s > 0.2) {
        this.sound.playLand(s);
        const count = 2 + Math.floor(s * 3);
        this.particles.dust(feetX, feetY, -1, count, 0.5 + s * 0.8);
        this.particles.dust(feetX, feetY, 1, count, 0.5 + s * 0.8);
        if (s > 0.55) {
          this.addShake(3.4 * s, 0.13);
          this.particles.ring(feetX, feetY - 2, COLORS.slate, 26 + 22 * s, 0.22, 2.5);
        }
      }
    }

    if (p.wantsFootDust) {
      this.particles.dust(feetX - p.facing * 7, feetY, -p.facing, 1, 0.7);
    }
    if (p.wantsWallSparks) {
      this.particles.wallSparks(p.wallContactX, p.y + 22, p.wallDir);
    }

    if (p.wallSliding) {
      this.sound.playWallScrape();
    }

    this.sound.setSliding(p.mode === 'slide' && p.onGround && Math.abs(p.vx) > 80);

  }

  /* ----------------------------- Traps / crates ----------------------------- */

  private buildBaseSolids(): Rect[] {
    const solids: Rect[] = [];
    // Invisible world bounds prevent walking or flying off the left/right edge.
    const worldW = this.levelDef.width;
    solids.push({ x: -80, y: -400, w: 80, h: 1300 });
    solids.push({ x: worldW, y: -400, w: 80, h: 1300 });
    for (const s of this.staticSolids) solids.push({ x: s.x, y: s.y, w: s.w, h: s.h });
    for (const pad of this.pads) solids.push(pad.rect);
    for (const c of this.crumbles) {
      if (c.active) solids.push(c.rect);
    }
    return solids;
  }

  private buildAllSolids(baseSolids: readonly Rect[]): Rect[] {
    const solids: Rect[] = [...baseSolids];
    for (const crate of this.crates) solids.push(crate.rect);
    return solids;
  }

  private updateCratePhysics(dt: number, baseSolids: readonly Rect[]): void {
    for (const crate of this.crates) {
      crate.update(dt, baseSolids, this.crates, this.levelDef.height);
      if (crate.justSeated) {
        const cx = crate.x + crate.w / 2;
        this.sound.playCrate();
        this.sound.playLand(0.8);
        this.addShake(2.6, 0.1);
        this.particles.ring(cx, crate.y + crate.h, COLORS.emerald, 48, 0.34, 3);
        this.particles.burst(cx, crate.y + crate.h - 6, 16, [COLORS.amber, COLORS.yellow, '#ffffff', '#78350f'], {
          speedMin: 60,
          speedMax: 250,
          lifeMin: 0.3,
          lifeMax: 0.65,
          sizeMin: 2,
          sizeMax: 4.8,
          gravity: 700,
          shape: 'mix',
          angle: -Math.PI / 2,
          spread: Math.PI * 1.5,
        });
      } else if (crate.justHome) {
        this.particles.ring(crate.x + crate.w / 2, crate.y + crate.h / 2, COLORS.amber, 36, 0.3, 2);
      }
    }
  }

  private pushCrates(dt: number, baseSolids: readonly Rect[]): void {
    const p = this.player;
    if (!p.alive || !p.onGround || p.mode !== 'normal') return;
    const dir = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
    if (dir === 0) return;

    for (const crate of this.crates) {
      if (crate.locked) continue;
      const overlapY =
        Math.min(p.y + p.h, crate.y + crate.h) - Math.max(p.y, crate.y);
      if (overlapY <= 8) continue;
      const gap = dir > 0 ? crate.x - (p.x + p.w) : p.x - (crate.x + crate.w);
      if (gap < -1.5 || gap > 5.5) continue;

      const moved = crate.tryPush(dir, dt, baseSolids, this.crates);
      if (moved && this.cratePushSoundCooldown <= 0) {
        this.cratePushSoundCooldown = 0.11;
        this.sound.playCrate();
        const edgeX = dir > 0 ? crate.x : crate.x + crate.w;
        this.particles.dust(edgeX, crate.y + crate.h, -dir, 2, 0.75);
      }
      break; // Only the crate directly in front can be pushed.
    }
  }

  /* ----------------------------- Death / respawn / victory ----------------------------- */

  private killPlayer(): void {
    if (!this.player.alive) return;
    const cx = this.player.centerX;
    const cy = this.player.centerY;
    this.player.kill();
    this.deaths++;
    this.respawnTimer = RESPAWN_DELAY;
    this.sound.setSliding(false);
    this.sound.playDeath();
    this.addShake(13, 0.28);
    this.flashRed = 1;

    this.particles.ring(cx, cy, COLORS.crimson, 66, 0.32, 4);
    this.particles.ring(cx, cy, COLORS.ink, 44, 0.24, 2.5);
    this.particles.burst(cx, cy, 34, [COLORS.ink, '#1e293b', COLORS.crimson, '#fb7185', '#ffffff', COLORS.slate], {
      speedMin: 90,
      speedMax: 450,
      lifeMin: 0.32,
      lifeMax: 0.72,
      sizeMin: 2,
      sizeMax: 5.6,
      gravity: 900,
      drag: 0.982,
      shape: 'mix',
      spin: 14,
    });
  }

  private respawnPlayer(): void {
    const cp = this.checkpointIndex >= 0 ? this.checkpoints[this.checkpointIndex] : null;
    const x = cp ? cp.respawnX : this.levelDef.spawn.x;
    const y = cp ? cp.respawnY : this.levelDef.spawn.y;

    this.player.revive(x, y);
    for (const crumble of this.crumbles) crumble.reset();
    for (const pad of this.pads) pad.reset();
    this.shakeTime = 0;
    this.shakeMagnitude = 0;
    this.input.consumeJump();
    this.cameraX = this.cameraTargetX();

    const cx = x + this.player.w / 2;
    const cy = y + this.player.h / 2;
    this.particles.ring(cx, cy, COLORS.cyan, 42, 0.32, 2.5);
    this.particles.ring(cx, cy, '#ffffff', 26, 0.24, 2);
    this.particles.burst(cx, cy, 12, [COLORS.cyan, '#a5f3fc', COLORS.emerald, '#ffffff'], {
      speedMin: 30,
      speedMax: 130,
      lifeMin: 0.22,
      lifeMax: 0.45,
      sizeMin: 1.6,
      sizeMax: 3.4,
      gravity: -40,
      shape: 'circle',
    });
    this.syncHud();
  }

  private completeLevel(): void {
    if (this.state !== 'playing') return;
    const def = this.levelDef;
    const stars = starsForTime(this.elapsed, def.parTime);
    const isNewBest = this.store.recordCompletion(def.id, this.elapsed, this.deaths, stars);
    const rec = this.store.getLevel(def.id);

    const summary: VictorySummary = {
      levelId: def.id,
      levelName: def.name,
      time: this.elapsed,
      deaths: this.deaths,
      stars,
      parTime: def.parTime,
      bestTime: rec.bestTime ?? this.elapsed,
      fewestDeaths: rec.fewestDeaths ?? this.deaths,
      isNewBest,
    };
    this.state = 'victory';
    this.sound.setSliding(false);
    this.input.clearVirtual();
    this.sound.playWin();
    this.addShake(4.5, 0.18);

    const cx = this.portal.centerX;
    const cy = this.portal.centerY;
    this.particles.ring(cx, cy, COLORS.cyan, 112, 0.5, 4);
    this.particles.ring(cx, cy, COLORS.emerald, 82, 0.66, 3);
    this.particles.burst(cx, cy, 56, [COLORS.cyan, '#67e8f9', COLORS.emerald, '#a7f3d0', '#ffffff', COLORS.yellow], {
      speedMin: 80,
      speedMax: 430,
      lifeMin: 0.5,
      lifeMax: 1.1,
      sizeMin: 2,
      sizeMax: 5,
      gravity: 360,
      drag: 0.985,
      shape: 'mix',
      spin: 12,
    });

    this.elapsed = summary.time;
    this.syncHud();
    this.hud.showVictory(summary, this.store, def.id < LEVEL_COUNT);
  }

  /* ----------------------------- Camera / effects ----------------------------- */

  private cameraTargetX(): number {
    const maxCam = Math.max(0, this.levelDef.width - VIEW_WIDTH);
    if (maxCam <= 0) return 0;
    return clamp(this.player.centerX - VIEW_WIDTH / 2 + this.player.facing * 70, 0, maxCam);
  }

  private updateCamera(dt: number): void {
    const target = this.cameraTargetX();
    if (target === 0 || Math.abs(target - this.cameraX) < 0.05) {
      this.cameraX += (target - this.cameraX) * Math.min(1, dt * CAMERA_SPEED);
      return;
    }
    this.cameraX += (target - this.cameraX) * (1 - Math.exp(-dt * CAMERA_SPEED));
  }

  private addShake(magnitude: number, duration: number): void {
    const remaining = this.shakeDuration > 0 ? this.shakeMagnitude * (this.shakeTime / this.shakeDuration) : 0;
    if (magnitude >= remaining) {
      this.shakeMagnitude = magnitude;
      this.shakeTime = duration;
      this.shakeDuration = duration;
    }
  }

  private decayEffects(dt: number): void {
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) this.shakeMagnitude = 0;
    }
    if (this.flashRed > 0) this.flashRed = Math.max(0, this.flashRed - dt * 3.4);
  }

  private emitPortalMotes(dt: number): void {
    this.portalMoteTimer -= dt;
    if (this.portalMoteTimer > 0) return;
    this.portalMoteTimer = 0.065;
    const pt = this.portal;
    if (pt.centerX < this.cameraX - 120 || pt.centerX > this.cameraX + VIEW_WIDTH + 120) return;
    const colors = [COLORS.cyan, '#67e8f9', COLORS.emerald, '#ffffff'];
    this.particles.emit(
      pt.centerX + rand(-pt.w * 0.7, pt.w * 0.7),
      pt.centerY + rand(-pt.h * 0.2, pt.h * 0.38),
      rand(-18, 18),
      -rand(24, 82),
      colors[Math.floor(Math.random() * colors.length)]!,
      rand(1.4, 3),
      rand(0.5, 1.05),
      { gravity: -34, drag: 0.992, shape: 'circle' },
    );
  }

  /* ----------------------------- Rendering ----------------------------- */

  render(): void {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    const sx = cw / VIEW_WIDTH;
    const sy = ch / VIEW_HEIGHT;
    ctx.setTransform(sx, 0, 0, sy, 0, 0);

    this.drawBackground(ctx);

    let ox = 0;
    let oy = 0;
    if (this.shakeTime > 0) {
      const k = this.shakeMagnitude * (this.shakeTime / this.shakeDuration);
      ox = Math.sin(this.animTime * 173.1) * k;
      oy = Math.cos(this.animTime * 211.7) * k * 0.8;
    }

    ctx.save();
    ctx.translate(-this.cameraX + ox, oy);
    this.drawWorld(ctx);
    ctx.restore();

    // Death flash + soft vignette.
    if (this.flashRed > 0) {
      ctx.fillStyle = `rgba(239, 45, 86, ${Math.min(0.2, this.flashRed * 0.17)})`;
      ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    }
    const vignette = ctx.createRadialGradient(
      VIEW_WIDTH / 2,
      VIEW_HEIGHT * 0.46,
      VIEW_HEIGHT * 0.35,
      VIEW_WIDTH / 2,
      VIEW_HEIGHT * 0.5,
      VIEW_WIDTH * 0.68,
    );
    vignette.addColorStop(0, 'rgba(15, 23, 42, 0)');
    vignette.addColorStop(1, 'rgba(15, 23, 42, 0.14)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  }

  private drawBackground(ctx: CanvasRenderingContext2D): void {
    const t = this.animTime;

    // Light atmospheric gradient.
    const bg = ctx.createLinearGradient(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    bg.addColorStop(0, '#f6f8fb');
    bg.addColorStop(0.55, '#e8eef5');
    bg.addColorStop(1, '#d6e1ec');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

    // Soft colour glows.
    const glowA = ctx.createRadialGradient(1000, 150, 20, 1000, 150, 520);
    glowA.addColorStop(0, 'rgba(6, 182, 212, 0.13)');
    glowA.addColorStop(1, 'rgba(6, 182, 212, 0)');
    ctx.fillStyle = glowA;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

    const glowB = ctx.createRadialGradient(140, 650, 20, 140, 650, 480);
    glowB.addColorStop(0, 'rgba(16, 185, 129, 0.11)');
    glowB.addColorStop(1, 'rgba(16, 185, 129, 0)');
    ctx.fillStyle = glowB;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

    // Giant faint stage number for character.
    ctx.save();
    ctx.font = '900 280px "Arial Black", "Segoe UI", sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(15, 23, 42, 0.038)';
    ctx.fillText(String(this.currentLevelId).padStart(2, '0'), 1268, 706);
    ctx.restore();

    // Blueprint grid.
    ctx.save();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.11)';
    ctx.beginPath();
    for (let x = 0; x <= VIEW_WIDTH; x += 40) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, VIEW_HEIGHT);
    }
    for (let y = 0; y <= VIEW_HEIGHT; y += 40) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(VIEW_WIDTH, y + 0.5);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.16)';
    ctx.beginPath();
    for (let x = 0; x <= VIEW_WIDTH; x += 200) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, VIEW_HEIGHT);
    }
    for (let y = 0; y <= VIEW_HEIGHT; y += 200) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(VIEW_WIDTH, y + 0.5);
    }
    ctx.stroke();

    // Technical circles and crosshairs.
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.085)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(1090, 170, 210, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(1090, 170, 150, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(100, 600, 160, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(1090 - 236, 170);
    ctx.lineTo(1090 + 236, 170);
    ctx.moveTo(1090, 170 - 236);
    ctx.lineTo(1090, 170 + 236);
    ctx.stroke();
    ctx.restore();

    // Drifting dust motes.
    ctx.save();
    for (let i = 0; i < 26; i++) {
      const speed = 5 + (i % 5) * 2.2;
      const x = ((i * 197.3 + t * speed) % (VIEW_WIDTH + 80)) - 40;
      const y = ((i * 113.7) % VIEW_HEIGHT) + Math.sin(t * 0.55 + i * 1.7) * 14;
      const r = 1 + (i % 3) * 0.55;
      ctx.fillStyle = `rgba(100, 116, 139, ${0.1 + (i % 4) * 0.03})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawWorld(ctx: CanvasRenderingContext2D): void {
    const camLeft = this.cameraX - 80;
    const camRight = this.cameraX + VIEW_WIDTH + 80;
    const visible = (x: number, w: number): boolean => x + w >= camLeft && x <= camRight;

    // Hints sit behind the geometry.
    for (const hint of this.levelDef.hints) {
      if (!visible(hint.x - 200, 400)) continue;
      this.drawHint(ctx, hint);
    }

    // Static vector geometry.
    for (const solid of this.staticSolids) {
      if (!visible(solid.x, solid.w)) continue;
      this.drawSolid(ctx, solid);
    }

    // Empty crate-slot markers.
    for (const slot of this.crateSlots) {
      if (slot.occupied || !visible(slot.x, slot.w)) continue;
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.lineDashOffset = -this.animTime * 10;
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.42)';
      ctx.fillStyle = 'rgba(245, 158, 11, 0.07)';
      ctx.lineWidth = 1.6;
      roundedPath(ctx, slot.x + 1, slot.y + 1, slot.w - 2, CRATE_SIZE - 2, 4);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(180, 100, 10, 0.55)';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      const cx = slot.x + slot.w / 2;
      const cy = slot.y + CRATE_SIZE / 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 8 + Math.sin(this.animTime * 4) * 2);
      ctx.lineTo(cx, cy + 7 + Math.sin(this.animTime * 4) * 2);
      ctx.moveTo(cx - 5, cy + 2 + Math.sin(this.animTime * 4) * 2);
      ctx.lineTo(cx, cy + 7 + Math.sin(this.animTime * 4) * 2);
      ctx.lineTo(cx + 5, cy + 2 + Math.sin(this.animTime * 4) * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const crumble of this.crumbles) {
      if (visible(crumble.x, crumble.w)) crumble.draw(ctx, this.animTime);
    }
    for (const pad of this.pads) {
      if (visible(pad.x, pad.w)) pad.draw(ctx, this.animTime);
    }
    for (const spike of this.spikes) {
      if (visible(spike.x, spike.w)) spike.draw(ctx);
    }
    for (const saw of this.saws) {
      if (visible(saw.x - saw.r, saw.r * 2)) saw.draw(ctx);
    }
    for (const cp of this.checkpoints) {
      if (visible(cp.x - 60, 120)) cp.draw(ctx, this.animTime);
    }
    if (visible(this.portal.x - 80, this.portal.w + 160)) this.portal.draw(ctx, this.animTime);
    for (const crate of this.crates) {
      if (visible(crate.x, crate.w)) crate.draw(ctx);
    }

    this.particles.draw(ctx);
    this.player.draw(ctx);
  }

  private drawHint(ctx: CanvasRenderingContext2D, hint: HintDef): void {
    ctx.save();
    ctx.font = '800 12px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
    ctx.textAlign = hint.align ?? 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(51, 65, 85, 0.42)';
    ctx.fillText(hint.text, hint.x, hint.y);
    ctx.restore();
  }

  private drawSolid(ctx: CanvasRenderingContext2D, s: SolidDef): void {
    const { x, y, w, h } = s;
    const kind = s.kind ?? 'ground';

    ctx.save();

    if (kind === 'platform') {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.11)';
      roundedPath(ctx, x + 3, y + 5, w, h, 4);
      ctx.fill();
    }

    // Body gradient.
    const grad = ctx.createLinearGradient(0, y, 0, y + Math.min(h, 220));
    grad.addColorStop(0, '#1d2a3d');
    grad.addColorStop(0.4, '#111b2c');
    grad.addColorStop(1, '#0a1120');
    ctx.fillStyle = grad;
    roundedPath(ctx, x, y, w, h, kind === 'wall' ? 2 : 3);
    ctx.fill();

    // Faint technical hatching, clipped to large blocks.
    if (w > 50 && h > 40) {
      ctx.save();
      roundedPath(ctx, x, y, w, h, 3);
      ctx.clip();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.055)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const step = 20;
      for (let hx = x - h; hx < x + w + h; hx += step) {
        ctx.moveTo(hx, y + h);
        ctx.lineTo(hx + h, y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Dark outline.
    ctx.strokeStyle = '#070d19';
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    roundedPath(ctx, x, y, w, h, kind === 'wall' ? 2 : 3);
    ctx.stroke();

    if (kind === 'wall') {
      // Vertical highlight for hanging walls.
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x + 4, Math.max(y + 8, 4));
      ctx.lineTo(x + 4, y + h - 8);
      ctx.stroke();
      if (w > 30) {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
        ctx.beginPath();
        ctx.moveTo(x + w - 4, Math.max(y + 8, 4));
        ctx.lineTo(x + w - 4, y + h - 8);
        ctx.stroke();
      }
    } else {
      // Crisp top edge highlight.
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.58)';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x + 6, y + 2.4);
      ctx.lineTo(x + w - 6, y + 2.4);
      ctx.stroke();

      // Corner bolts on broad surfaces.
      if (w > 90) {
        ctx.fillStyle = 'rgba(203, 213, 225, 0.24)';
        for (const bx of [x + 13, x + w - 13]) {
          ctx.beginPath();
          ctx.arc(bx, y + 12, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Edge accent tick marks for a technical feel.
      if (kind === 'ground' && w > 120) {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.18)';
        ctx.fillRect(x + 28, y + 7, 26, 2);
        ctx.fillRect(x + 60, y + 7, 8, 2);
      }
    }

    ctx.restore();
  }
}
