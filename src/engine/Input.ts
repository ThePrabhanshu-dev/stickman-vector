export type GameAction = 'restart' | 'pause' | 'mute';

const LEFT_KEYS = new Set(['KeyA', 'ArrowLeft']);
const RIGHT_KEYS = new Set(['KeyD', 'ArrowRight']);
const DOWN_KEYS = new Set(['KeyS', 'ArrowDown']);
const JUMP_KEYS = new Set(['KeyW', 'ArrowUp', 'Space']);
const PREVENT_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space']);

/**
 * Keyboard state for the fixed-step game loop.
 * Supports WASD + Arrow keys and reports one-shot actions to the game.
 */
export class Input {
  left = false;
  right = false;
  down = false;
  jumpHeld = false;
  private jumpQueued = false;
  private readonly keys = new Set<string>();
  private readonly virtualKeys = new Set<string>();

  constructor(private readonly onAction: (action: GameAction) => void) {}

  attach(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
  }

  /** Call once per fixed simulation step to read and clear jump press edges. */
  consumeJump(): boolean {
    const queued = this.jumpQueued;
    this.jumpQueued = false;
    return queued;
  }

  /** Throws away a queued jump without touching held movement keys. */
  clearJump(): void {
    this.jumpQueued = false;
  }

  /** Presses or releases an on-screen touch control, using the same codes as the keyboard. */
  setVirtualKey(code: string, down: boolean): void {
    const had = this.virtualKeys.has(code);
    if (down) {
      if (had) return;
      this.virtualKeys.add(code);
      if (JUMP_KEYS.has(code)) this.jumpQueued = true;
    } else {
      if (!had) return;
      this.virtualKeys.delete(code);
    }
    this.syncFromKeys();
  }

  /** Releases every held touch control (used when pausing or leaving a stage). */
  clearVirtual(): void {
    if (this.virtualKeys.size === 0) return;
    this.virtualKeys.clear();
    this.syncFromKeys();
  }

  /** Clears every held key. Used when switching screens or losing focus. */
  reset(): void {
    this.keys.clear();
    this.virtualKeys.clear();
    this.left = false;
    this.right = false;
    this.down = false;
    this.jumpHeld = false;
    this.jumpQueued = false;
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    const target = event.target;
    if (
      target instanceof HTMLElement &&
      target.closest('button, input, textarea, select') &&
      (event.code === 'Space' || event.code === 'Enter')
    ) {
      return; // Let focused controls receive their native activation.
    }

    if (PREVENT_KEYS.has(event.code)) event.preventDefault();

    const firstPress = !this.keys.has(event.code);
    this.keys.add(event.code);

    if (firstPress && !event.repeat) {
      if (event.code === 'KeyR') this.onAction('restart');
      else if (event.code === 'KeyP' || event.code === 'Escape') this.onAction('pause');
      else if (event.code === 'KeyM') this.onAction('mute');
      if (JUMP_KEYS.has(event.code)) this.jumpQueued = true;
    }

    this.syncFromKeys();
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
    this.syncFromKeys();
  };

  private handleBlur = (): void => {
    this.reset();
  };

  private syncFromKeys(): void {
    let left = false;
    let right = false;
    let down = false;
    let jumpHeld = false;
    for (const codes of [this.keys, this.virtualKeys]) {
      for (const code of codes) {
        if (LEFT_KEYS.has(code)) left = true;
        if (RIGHT_KEYS.has(code)) right = true;
        if (DOWN_KEYS.has(code)) down = true;
        if (JUMP_KEYS.has(code)) jumpHeld = true;
      }
    }
    this.left = left;
    this.right = right;
    this.down = down;
    this.jumpHeld = jumpHeld;
  }
}
