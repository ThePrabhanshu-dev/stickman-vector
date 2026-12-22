import './style.css';
import { FIXED_STEP, Game } from './Game';
import { Input } from './engine/Input';
import { SoundManager } from './engine/Sound';
import { SaveStore } from './engine/Storage';
import { LEVEL_COUNT } from './levels/levels';

const frameEl = document.getElementById('game-frame');
const canvasEl = document.getElementById('game');
const hudRoot = document.getElementById('ui');

if (!(frameEl instanceof HTMLElement) || !(canvasEl instanceof HTMLCanvasElement) || !hudRoot) {
  throw new Error('Stickman Vector could not find its canvas or HUD elements.');
}

const frame: HTMLElement = frameEl;
const canvas: HTMLCanvasElement = canvasEl;

const sound = new SoundManager();
const store = new SaveStore(LEVEL_COUNT);
sound.setMuted(store.data.muted);

let game: Game;
const input = new Input((action) => game.handleAction(action));
game = new Game(canvas, hudRoot, input, sound, store);
input.attach();

/* ----------------------------- Touch controls ----------------------------- */

const touchCapable =
  (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
  (navigator.maxTouchPoints ?? 0) > 0 ||
  'ontouchstart' in window;
if (touchCapable) document.documentElement.classList.add('touch-ui');

const TOUCH_KEY_MAP: Record<string, string> = {
  left: 'KeyA',
  right: 'KeyD',
  down: 'KeyS',
  jump: 'KeyW',
};

hudRoot.querySelectorAll<HTMLElement>('[data-touch]').forEach((button) => {
  const code = TOUCH_KEY_MAP[button.dataset.touch ?? ''];
  if (!code) return;
  let activePointer: number | null = null;
  const press = (event: PointerEvent): void => {
    event.preventDefault();
    activePointer = event.pointerId;
    try {
      button.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture can fail when the browser has already released it.
    }
    input.setVirtualKey(code, true);
    button.classList.add('is-down');
  };
  const release = (event: PointerEvent): void => {
    if (activePointer !== null && event.pointerId !== activePointer) return;
    activePointer = null;
    input.setVirtualKey(code, false);
    button.classList.remove('is-down');
  };
  button.addEventListener('pointerdown', press);
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('lostpointercapture', release);
  button.addEventListener('contextmenu', (event) => event.preventDefault());
});

if (import.meta.env.DEV) {
  // Development-only handle for automated playtesting. Not present in production builds.
  (window as typeof window & { __stickman?: Game }).__stickman = game;
}

/* ----------------------------- Canvas / DPR scaling ----------------------------- */

function resizeCanvas(): void {
  const rect = frame.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  // Cap the device pixel ratio at 2 so 4K displays keep a steady 60 FPS.
  const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2);
  const backingWidth = Math.max(1, Math.round(rect.width * dpr));
  const backingHeight = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== backingWidth || canvas.height !== backingHeight) {
    canvas.width = backingWidth;
    canvas.height = backingHeight;
  }
  // All DOM overlay sizes are expressed in "design pixels" relative to 1280x720.
  frame.style.setProperty('--unit', `${rect.width / 1280}px`);
}

if ('ResizeObserver' in window) {
  new ResizeObserver(resizeCanvas).observe(frame);
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

/* ----------------------------- Audio unlock ----------------------------- */

const unlockAudio = (): void => sound.unlock();
window.addEventListener('pointerdown', unlockAudio, { passive: true });
window.addEventListener('keydown', unlockAudio);

/* ----------------------------- Fixed-timestep loop ----------------------------- */

const MAX_FRAME_DELTA = 0.1; // Clamp long frames (tab switches, breakpoints) to 100 ms.
const MAX_STEPS_PER_FRAME = 6;

let lastTime = performance.now();
let accumulator = 0;

function tick(now: number): void {
  const frameDelta = Math.min(Math.max((now - lastTime) / 1000, 0), MAX_FRAME_DELTA);
  lastTime = now;
  accumulator += frameDelta;

  let steps = 0;
  while (accumulator >= FIXED_STEP && steps < MAX_STEPS_PER_FRAME) {
    game.update(FIXED_STEP);
    accumulator -= FIXED_STEP;
    steps++;
  }
  if (steps === MAX_STEPS_PER_FRAME) accumulator = 0;

  game.render();
  requestAnimationFrame(tick);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) game.autoPause();
  lastTime = performance.now();
  accumulator = 0;
});

requestAnimationFrame(tick);
