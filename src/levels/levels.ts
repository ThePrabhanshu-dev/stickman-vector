export type SolidKind = 'ground' | 'wall' | 'platform' | 'block';

export interface Vec2Def {
  x: number;
  y: number;
}

export interface SolidDef {
  x: number;
  y: number;
  w: number;
  h: number;
  kind?: SolidKind;
}

export interface SpikeDef {
  x: number;
  y: number;
  w: number;
  h: number;
  dir?: 'up' | 'down';
}

export interface SawDef {
  x: number;
  y: number;
  r?: number;
  /** Optional waypoint path (absolute centers). Saw ping-pongs along it. */
  path?: Vec2Def[];
  speed?: number;
  phase?: number;
}

export interface CrateDef {
  x: number;
  y: number;
  size?: number;
}

export interface CrateSlotDef {
  x: number;
  /** Top-left y of the crate once seated (flush with the floor). */
  y: number;
  w?: number;
}

export interface BouncePadDef {
  x: number;
  y: number;
  w?: number;
  h?: number;
  launchX?: number;
  launchY?: number;
}

export interface CrumbleDef {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CheckpointDef {
  x: number;
  floorY: number;
}

export interface PortalDef {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface HintDef {
  x: number;
  y: number;
  text: string;
  align?: 'left' | 'center' | 'right';
}

export interface LevelDef {
  id: number;
  name: string;
  tagline: string;
  /** World width. View is always 1280x720; wider levels scroll with the player. */
  width: number;
  height: number;
  spawn: Vec2Def;
  solids: SolidDef[];
  spikes: SpikeDef[];
  saws: SawDef[];
  crates: CrateDef[];
  crateSlots: CrateSlotDef[];
  pads: BouncePadDef[];
  crumbles: CrumbleDef[];
  checkpoints: CheckpointDef[];
  portal: PortalDef;
  hints: HintDef[];
  /** Three-star target time in seconds. */
  parTime: number;
}

const VIEW_W = 1280;
const VIEW_H = 720;
const FLOOR = 620;

function ground(x: number, w: number, top = FLOOR): SolidDef {
  return { x, y: top, w, h: VIEW_H - top + 2, kind: 'ground' };
}

function block(x: number, y: number, w: number, h: number, kind: SolidKind = 'block'): SolidDef {
  return { x, y, w, h, kind };
}

/* ------------------------------------------------------------------ */
/* Level 1 — First Steps                                               */
/* ------------------------------------------------------------------ */
const level1: LevelDef = {
  id: 1,
  name: 'First Steps',
  tagline: 'Jump the gaps. Clear the spikes.',
  width: VIEW_W,
  height: VIEW_H,
  spawn: { x: 70, y: 564 },
  solids: [ground(0, 330), ground(450, 310), ground(880, 400)],
  spikes: [
    { x: 565, y: 586, w: 60, h: 34 },
    { x: 1000, y: 586, w: 64, h: 34 },
  ],
  saws: [],
  crates: [],
  crateSlots: [],
  pads: [],
  crumbles: [],
  checkpoints: [],
  portal: { x: 1166, y: 524, w: 64, h: 96 },
  hints: [
    { x: 391, y: 458, text: 'JUMP THE GAP', align: 'center' },
    { x: 596, y: 486, text: 'CLEAR THE SPIKES', align: 'center' },
    { x: 1090, y: 450, text: 'ENTER THE PORTAL', align: 'center' },
  ],
  parTime: 14,
};

/* ------------------------------------------------------------------ */
/* Level 2 — Under the Blade                                           */
/* ------------------------------------------------------------------ */
const level2: LevelDef = {
  id: 2,
  name: 'Under the Blade',
  tagline: 'Slide under low barriers and spinning saws.',
  width: VIEW_W,
  height: VIEW_H,
  spawn: { x: 70, y: 564 },
  solids: [
    ground(0, VIEW_W),
    block(292, 60, 72, 528, 'wall'),
    block(650, 60, 100, 528, 'wall'),
  ],
  spikes: [{ x: 1010, y: 586, w: 54, h: 34 }],
  saws: [
    { x: 500, y: 558, r: 36 },
    { x: 880, y: 558, r: 36 },
  ],
  crates: [],
  crateSlots: [],
  pads: [],
  crumbles: [],
  checkpoints: [],
  portal: { x: 1168, y: 524, w: 64, h: 96 },
  hints: [
    { x: 214, y: 486, text: 'HOLD ↓ / S TO SLIDE', align: 'center' },
    { x: 458, y: 486, text: 'STAY LOW UNDER SAWS', align: 'center' },
    { x: 1065, y: 500, text: 'JUMP', align: 'center' },
  ],
  parTime: 24,
};

/* ------------------------------------------------------------------ */
/* Level 3 — Wallflower                                                */
/* ------------------------------------------------------------------ */
const level3: LevelDef = {
  id: 3,
  name: 'Wallflower',
  tagline: 'Kick off walls at 45° and climb the shaft.',
  width: VIEW_W,
  height: VIEW_H,
  spawn: { x: 70, y: 564 },
  solids: [
    ground(0, 470),
    ground(560, 720),
    block(700, 60, 80, 440, 'wall'),
    block(944, 280, 236, 442, 'block'),
  ],
  spikes: [],
  saws: [],
  crates: [],
  crateSlots: [],
  pads: [],
  crumbles: [],
  checkpoints: [],
  portal: { x: 1100, y: 188, w: 64, h: 92 },
  hints: [
    { x: 612, y: 540, text: 'CLIMB THE SHAFT', align: 'center' },
    { x: 862, y: 318, text: 'WALL-JUMP ↑', align: 'center' },
  ],
  parTime: 30,
};

/* ------------------------------------------------------------------ */
/* Level 4 — Heavy Lifting                                             */
/* ------------------------------------------------------------------ */
const level4: LevelDef = {
  id: 4,
  name: 'Heavy Lifting',
  tagline: 'Push crates into spike gaps to build bridges.',
  width: VIEW_W,
  height: VIEW_H,
  spawn: { x: 64, y: 564 },
  solids: [
    ground(0, 400),
    ground(448, 242),
    ground(738, 242),
    ground(1028, 252),
    block(400, 668, 48, 54, 'block'),
    block(690, 668, 48, 54, 'block'),
    block(980, 668, 48, 54, 'block'),
    // Low gates above each pit: a seated crate creates the only walkable floor.
    block(400, 0, 48, 560, 'wall'),
    block(690, 0, 48, 560, 'wall'),
    block(980, 0, 48, 560, 'wall'),
    block(1140, 500, 140, 122, 'block'),
  ],
  spikes: [
    { x: 400, y: 624, w: 48, h: 44 },
    { x: 690, y: 624, w: 48, h: 44 },
    { x: 980, y: 624, w: 48, h: 44 },
  ],
  saws: [],
  crates: [
    { x: 306, y: 572 },
    { x: 590, y: 572 },
    { x: 880, y: 572 },
    { x: 1090, y: 572 },
  ],
  crateSlots: [
    { x: 400, y: 620 },
    { x: 690, y: 620 },
    { x: 980, y: 620 },
  ],
  pads: [],
  crumbles: [],
  checkpoints: [],
  portal: { x: 1188, y: 404, w: 62, h: 96 },
  hints: [
    { x: 232, y: 512, text: 'PUSH CRATES INTO THE GAPS →', align: 'center' },
    { x: 1108, y: 512, text: 'STEP UP', align: 'center' },
  ],
  parTime: 36,
};

/* ------------------------------------------------------------------ */
/* Level 5 — Spring Theory                                             */
/* ------------------------------------------------------------------ */
const level5: LevelDef = {
  id: 5,
  name: 'Spring Theory',
  tagline: 'Bounce high and read the saw patrol routes.',
  width: VIEW_W,
  height: VIEW_H,
  spawn: { x: 64, y: 564 },
  solids: [
    ground(0, 430),
    block(448, 430, 322, 26, 'platform'),
    block(880, 340, 380, 26, 'platform'),
  ],
  spikes: [],
  saws: [
    { x: 580, y: 372, r: 30, path: [{ x: 580, y: 372 }, { x: 630, y: 372 }], speed: 150 },
    { x: 1030, y: 282, r: 30, path: [{ x: 1030, y: 282 }, { x: 1100, y: 282 }], speed: 150 },
  ],
  crates: [],
  crateSlots: [],
  pads: [
    { x: 330, y: 620, w: 72, launchX: 0, launchY: -1010 },
    { x: 688, y: 430, w: 72, launchX: 340, launchY: -900 },
  ],
  crumbles: [],
  checkpoints: [],
  portal: { x: 1178, y: 248, w: 62, h: 92 },
  hints: [
    { x: 366, y: 462, text: 'PAD ↑ · HOLD → IN AIR', align: 'center' },
    { x: 612, y: 306, text: 'TIME IT OR SLIDE', align: 'center' },
    { x: 946, y: 322, text: 'SLIDE UNDER →', align: 'center' },
  ],
  parTime: 28,
};

/* ------------------------------------------------------------------ */
/* Level 6 — Fragile                                                   */
/* ------------------------------------------------------------------ */
const level6: LevelDef = {
  id: 6,
  name: 'Fragile',
  tagline: 'Keep moving on crumbling blocks. Checkpoints save you.',
  width: VIEW_W,
  height: VIEW_H,
  spawn: { x: 64, y: 564 },
  solids: [
    ground(0, 280),
    block(715, 580, 165, 142, 'ground'),
    block(1176, 600, 104, 122, 'ground'),
  ],
  spikes: [],
  saws: [],
  crates: [],
  crateSlots: [],
  pads: [],
  crumbles: [
    { x: 340, y: 575, w: 70, h: 22 },
    { x: 465, y: 530, w: 70, h: 22 },
    { x: 590, y: 545, w: 70, h: 22 },
    { x: 950, y: 520, w: 66, h: 22 },
    { x: 1046, y: 470, w: 106, h: 22 },
  ],
  checkpoints: [{ x: 790, floorY: 580 }],
  portal: { x: 1216, y: 508, w: 60, h: 92 },
  hints: [
    { x: 158, y: 506, text: 'FRAGILE · KEEP MOVING →', align: 'center' },
    { x: 798, y: 536, text: 'CHECKPOINT', align: 'center' },
    { x: 1236, y: 462, text: 'GO', align: 'center' },
  ],
  parTime: 34,
};

/* ------------------------------------------------------------------ */
/* Level 7 — The Gauntlet (wider scrolling stage)                      */
/* ------------------------------------------------------------------ */
const level7: LevelDef = {
  id: 7,
  name: 'The Gauntlet',
  tagline: 'Every trap. Every move. One run.',
  width: 2600,
  height: VIEW_H,
  spawn: { x: 64, y: 564 },
  solids: [
    // Opening floor + shaft floor.
    ground(0, 660),
    // Hanging slide barrier.
    block(150, 60, 72, 528, 'wall'),
    // Hanging shaft panel (left wall).
    block(430, 60, 64, 440, 'wall'),
    // Shaft right wall + first checkpoint deck.
    block(660, 270, 400, 452, 'block'),
    // Mid platform with checkpoint + bounce pad.
    block(1440, 390, 200, 28, 'platform'),
    // Saw platform after the bounce pad.
    block(1740, 280, 340, 28, 'platform'),
    // Final floor with two crate pits: [2140..2320], [2368..2420], [2468..2600].
    ground(2140, 180),
    ground(2368, 52),
    ground(2468, 132),
    block(2320, 668, 48, 54, 'block'),
    block(2420, 668, 48, 54, 'block'),
    // Low gates above each crate pit: bridge them to pass.
    block(2320, 0, 48, 560, 'wall'),
    block(2420, 0, 48, 560, 'wall'),
  ],
  spikes: [
    { x: 286, y: 586, w: 54, h: 34 },
    { x: 2320, y: 624, w: 48, h: 44 },
    { x: 2420, y: 624, w: 48, h: 44 },
  ],
  saws: [
    { x: 790, y: 212, r: 28, path: [{ x: 790, y: 212 }, { x: 950, y: 212 }], speed: 180 },
    { x: 1850, y: 222, r: 28, path: [{ x: 1850, y: 222 }, { x: 1950, y: 222 }], speed: 180 },
  ],
  crates: [
    { x: 2252, y: 572 },
    { x: 2372, y: 572 },
  ],
  crateSlots: [
    { x: 2320, y: 620 },
    { x: 2420, y: 620 },
  ],
  pads: [{ x: 1560, y: 390, w: 72, launchX: 370, launchY: -900 }],
  crumbles: [
    { x: 1110, y: 270, w: 170, h: 24 },
    { x: 1318, y: 320, w: 84, h: 24 },
  ],
  checkpoints: [
    { x: 704, floorY: 270 },
    { x: 1500, floorY: 390 },
    { x: 2228, floorY: 620 },
  ],
  portal: { x: 2530, y: 524, w: 60, h: 96 },
  hints: [
    { x: 86, y: 508, text: 'SLIDE UNDER →', align: 'center' },
    { x: 352, y: 520, text: 'WALL-JUMP SHAFT', align: 'center' },
    { x: 1608, y: 352, text: 'BOUNCE · HOLD →', align: 'center' },
    { x: 2236, y: 492, text: 'BRIDGE THE PITS →', align: 'center' },
  ],
  parTime: 60,
};

export const LEVELS: readonly LevelDef[] = [level1, level2, level3, level4, level5, level6, level7];

export const LEVEL_COUNT = LEVELS.length;

export function getLevel(id: number): LevelDef {
  const level = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, id - 1))];
  if (!level) throw new Error(`Unknown level id: ${id}`);
  return level;
}

/** 3 stars at or under par, 2 stars up to 1.5x par, 1 star for any finish. */
export function starsForTime(time: number, parTime: number): number {
  if (time <= parTime) return 3;
  if (time <= parTime * 1.5) return 2;
  return 1;
}
