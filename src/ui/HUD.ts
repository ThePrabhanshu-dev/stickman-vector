import type { SaveStore } from '../engine/Storage';
import { LEVELS, LEVEL_COUNT } from '../levels/levels';

export interface HudState {
  levelId: number;
  levelName: string;
  time: number;
  deaths: number;
  parTime: number;
}

export interface VictorySummary {
  levelId: number;
  levelName: string;
  time: number;
  deaths: number;
  stars: number;
  parTime: number;
  bestTime: number;
  fewestDeaths: number;
  isNewBest: boolean;
}

export interface HudCallbacks {
  onPlay: () => void;
  onSelectLevel: (level: number) => void;
  onResume: () => void;
  onPause: () => void;
  onRestart: () => void;
  onHudRestart: () => void;
  onLevelSelect: () => void;
  onMute: () => void;
  onNext: () => void;
  onReplay: () => void;
  onTitle: () => void;
}

export function formatTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const totalCentis = Math.floor(safe * 100 + 1e-6);
  const minutes = Math.floor(totalCentis / 6000);
  const secs = Math.floor((totalCentis % 6000) / 100);
  const centis = totalCentis % 100;
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

const SPEAKER_SVG = `
<svg class="icon icon-speaker" viewBox="0 0 24 24" aria-hidden="true">
  <path d="M4 9.5h3.4L12 5.4v13.2L7.4 14.5H4z" fill="currentColor"/>
  <path class="mute-waves" d="M15.2 9.1a4 4 0 0 1 0 5.8M17.8 6.6a7.6 7.6 0 0 1 0 10.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
  <path class="mute-slash" d="M15.5 9.5l5 5m0-5l-5 5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
</svg>`;

const LOCK_SVG = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.4" fill="currentColor"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>`;

const SKULL_SVG = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2c-4.5 0-7.6 3.1-7.6 7.3 0 2.4 1 4.1 2.7 5.3v2.6c0 1 .8 1.8 1.8 1.8h1v-1.8h1.7v1.8h1.1v-1.8h1.7v1.8h1c1 0 1.8-.8 1.8-1.8v-2.6c1.7-1.2 2.7-2.9 2.7-5.3 0-4.2-3.1-7.3-7.9-7.3z" fill="currentColor"/><circle cx="9" cy="10.8" r="1.9" fill="#fff"/><circle cx="15" cy="10.8" r="1.9" fill="#fff"/></svg>`;

const RESTART_SVG = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12a7 7 0 1 1-2.2-5.1" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M19.4 4.8v4.7h-4.7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const PAUSE_SVG = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="6.2" y="5" width="4.2" height="14" rx="1.3" fill="currentColor"/><rect x="13.6" y="5" width="4.2" height="14" rx="1.3" fill="currentColor"/></svg>`;

function starSvg(on: boolean): string {
  return `<svg class="star ${on ? 'is-on' : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.4l2.95 6.05 6.65.92-4.85 4.66 1.2 6.6L12 17.5l-5.95 3.13 1.2-6.6L2.4 9.37l6.65-.92z" fill="currentColor"/></svg>`;
}

function starsMarkup(stars: number, label?: string): string {
  const count = Math.max(0, Math.min(3, Math.floor(stars)));
  const aria = label ?? `${count} of 3 stars`;
  return `<span class="star-row" role="img" aria-label="${aria}">${starSvg(count >= 1)}${starSvg(count >= 2)}${starSvg(count >= 3)}</span>`;
}

function key(k: string): string {
  return `<kbd>${k}</kbd>`;
}

/**
 * DOM overlay controller for the HUD, title/level-select, pause and victory screens.
 * Built once, then updated per screen; clicks are handled by event delegation.
 */
export class HUD {
  private readonly root: HTMLElement;
  private readonly hudBar: HTMLElement;
  private readonly titleOverlay: HTMLElement;
  private readonly pauseOverlay: HTMLElement;
  private readonly victoryOverlay: HTMLElement;
  private readonly controlsHint: HTMLElement;

  private readonly hudLevel: HTMLElement;
  private readonly hudLevelName: HTMLElement;
  private readonly hudTimer: HTMLElement;
  private readonly hudPar: HTMLElement;
  private readonly hudDeaths: HTMLElement;
  private readonly pauseSub: HTMLElement;

  private lastTimerText = '';
  private lastDeaths = -1;
  private lastLevelId = -1;
  private muted = false;

  constructor(root: HTMLElement, private readonly callbacks: HudCallbacks) {
    this.root = root;
    root.innerHTML = this.baseMarkup();

    this.hudBar = root.querySelector<HTMLElement>('#hud-bar')!;
    this.titleOverlay = root.querySelector<HTMLElement>('#title-overlay')!;
    this.pauseOverlay = root.querySelector<HTMLElement>('#pause-overlay')!;
    this.victoryOverlay = root.querySelector<HTMLElement>('#victory-overlay')!;
    this.controlsHint = root.querySelector<HTMLElement>('#controls-hint')!;
    this.hudLevel = root.querySelector<HTMLElement>('#hud-level')!;
    this.hudLevelName = root.querySelector<HTMLElement>('#hud-level-name')!;
    this.hudTimer = root.querySelector<HTMLElement>('#hud-timer')!;
    this.hudPar = root.querySelector<HTMLElement>('#hud-par')!;
    this.hudDeaths = root.querySelector<HTMLElement>('#hud-deaths')!;
    this.pauseSub = root.querySelector<HTMLElement>('#pause-sub')!;

    root.addEventListener('click', this.handleClick);
    this.setMuted(false);
  }

  private baseMarkup(): string {
    return `
      <div class="hud-bar" id="hud-bar" hidden>
        <div class="hud-left">
          <span class="hud-chip">LEVEL <b id="hud-level">01</b><i>/${String(LEVEL_COUNT).padStart(2, '0')}</i></span>
          <span class="hud-level-name" id="hud-level-name">FIRST STEPS</span>
        </div>
        <div class="hud-timer-wrap">
          <span class="hud-label">TIME</span>
          <span class="hud-timer" id="hud-timer">00:00.00</span>
          <span class="hud-par" id="hud-par">PAR 00:00.00</span>
        </div>
        <div class="hud-right">
          <span class="hud-deaths" title="Deaths in this run">${SKULL_SVG}<b id="hud-deaths">0</b></span>
          <button class="hud-btn" type="button" data-action="pause" aria-label="Pause game" title="Pause (P)">
            ${PAUSE_SVG}<span class="hud-btn-label">PAUSE</span>
          </button>
          <button class="hud-btn mute-btn" type="button" data-action="mute" aria-label="Toggle sound" aria-pressed="false" title="Mute (M)">
            ${SPEAKER_SVG}<span class="hud-btn-label" data-mute-label>SOUND</span>
          </button>
          <button class="hud-btn" type="button" data-action="restart" aria-label="Restart run" title="Restart run (R)">
            ${RESTART_SVG}<span class="hud-btn-label">RESET</span>
          </button>
        </div>
      </div>

      <div class="controls-hint" id="controls-hint" hidden>
        <span>${key('A')}${key('D')} / ${key('←')}${key('→')} move</span>
        <span>${key('W')} / ${key('↑')} / ${key('Space')} jump</span>
        <span>${key('S')} / ${key('↓')} slide</span>
        <span>${key('R')} reset</span>
        <span>${key('P')} pause</span>
      </div>

      <div class="touch-controls" id="touch-controls">
        <div class="touch-pad touch-pad-move">
          <button class="touch-btn" type="button" data-touch="left" aria-label="Move left">◀</button>
          <button class="touch-btn" type="button" data-touch="right" aria-label="Move right">▶</button>
        </div>
        <div class="touch-pad touch-pad-action">
          <button class="touch-btn touch-slide" type="button" data-touch="down" aria-label="Slide">SLIDE</button>
          <button class="touch-btn touch-jump" type="button" data-touch="jump" aria-label="Jump">JUMP</button>
        </div>
      </div>

      <div class="screen-overlay title-overlay" id="title-overlay" hidden></div>

      <div class="screen-overlay dim pause-overlay" id="pause-overlay" hidden>
        <div class="modal pause-modal" role="dialog" aria-modal="true" aria-label="Game paused">
          <div class="eyebrow">PAUSED</div>
          <h2>Take a breath.</h2>
          <p class="modal-sub" id="pause-sub">Level 01 · 00:00.00</p>
          <div class="modal-actions">
            <button class="btn btn-primary" type="button" data-action="resume">Resume ${key('P')}</button>
            <button class="btn" type="button" data-action="restart">Restart run ${key('R')}</button>
            <button class="btn" type="button" data-action="levels">Level select</button>
            <button class="btn btn-ghost mute-btn" type="button" data-action="mute" aria-pressed="false">${SPEAKER_SVG}<span data-mute-label>Sound: On</span></button>
          </div>
          <p class="modal-note">P or Esc resumes. R resets the timer and deaths.</p>
        </div>
      </div>

      <div class="screen-overlay dim victory-overlay" id="victory-overlay" hidden></div>
    `;
  }

  /* ----------------------------- Screens ----------------------------- */

  showTitle(save: SaveStore): void {
    this.root.classList.remove('is-playing');
    this.titleOverlay.innerHTML = this.titleMarkup(save);
    this.titleOverlay.hidden = false;
    this.pauseOverlay.hidden = true;
    this.victoryOverlay.hidden = true;
    this.hudBar.hidden = true;
    this.controlsHint.hidden = true;
    this.refreshMuteMarkup();
    const focusTarget = this.titleOverlay.querySelector<HTMLButtonElement>('[data-action="play"]');
    focusTarget?.focus({ preventScroll: true });
  }

  private titleMarkup(save: SaveStore): string {
    const nextLevel = save.nextPlayableLevel();
    const nextDef = LEVELS[nextLevel - 1]!;
    const allDone = LEVELS.every((level) => save.getLevel(level.id).completed);
    const totalStars = save.totalStars();

    const cards = LEVELS.map((level) => {
      const rec = save.getLevel(level.id);
      const locked = !save.isUnlocked(level.id);
      const classes = ['level-card', locked ? 'is-locked' : '', rec.completed ? 'is-done' : '']
        .filter(Boolean)
        .join(' ');
      const meta = locked
        ? 'Complete the previous stage'
        : rec.bestTime !== null
          ? `Best ${formatTime(rec.bestTime)} · ${rec.fewestDeaths ?? 0} deaths`
          : `Par ${formatTime(level.parTime)}`;
      const aria = locked
        ? `Level ${level.id}, ${level.name}, locked`
        : `Level ${level.id}, ${level.name}, ${rec.stars} of 3 stars${rec.bestTime !== null ? `, best ${formatTime(rec.bestTime)}` : ''}`;
      return `
        <button class="${classes}" type="button" data-action="level" data-level="${level.id}" ${locked ? 'disabled' : ''} aria-label="${aria}">
          <span class="level-num">${String(level.id).padStart(2, '0')}</span>
          <span class="level-info">
            <strong class="level-name">${level.name}</strong>
            <span class="level-meta">${locked ? `${LOCK_SVG} ${meta}` : meta}</span>
          </span>
          <span class="level-tail">
            ${locked ? `<span class="lock-mark" aria-hidden="true">${LOCK_SVG}</span>` : starsMarkup(rec.stars)}
          </span>
        </button>`;
    }).join('');

    return `
      <div class="title-card">
        <header class="title-hero">
          <div class="hero-copy">
            <div class="eyebrow"><span class="eyebrow-dot"></span> MINIMALIST PRECISION PARKOUR</div>
            <h1>STICKMAN <span class="vector-word">VECTOR</span></h1>
            <p class="tagline">Seven stages. One silhouette. Zero excuses.<br/>Run, slide, wall-jump and bounce to the portal.</p>
          </div>
          <div class="hero-cta">
            <button class="btn btn-primary btn-play" type="button" data-action="play">
              <span class="play-icon" aria-hidden="true">▶</span>
              <span>${allDone ? 'PLAY AGAIN' : 'PLAY'} · LEVEL ${String(nextLevel).padStart(2, '0')}</span>
            </button>
            <span class="play-sub">${allDone ? 'All stages cleared' : nextDef.name} · ★ ${totalStars} / ${LEVEL_COUNT * 3}</span>
            <button class="btn btn-ghost mute-btn title-mute" type="button" data-action="mute" aria-pressed="false">${SPEAKER_SVG}<span data-mute-label>Sound: On</span></button>
          </div>
        </header>

        <section class="level-select" aria-label="Level select">
          <div class="section-head">
            <h2>LEVEL SELECT</h2>
            <span>Best times and stars are saved on this device</span>
          </div>
          <div class="level-grid">${cards}</div>
        </section>

        <footer class="controls-strip">
          <span><b>MOVE</b> ${key('A')}${key('D')} / ${key('←')}${key('→')}</span>
          <span><b>JUMP</b> ${key('W')} / ${key('↑')} / ${key('Space')} <i>hold for height</i></span>
          <span><b>SLIDE</b> ${key('S')} / ${key('↓')}</span>
          <span><b>WALL-JUMP</b> jump while clinging</span>
          <span><b>PAUSE</b> ${key('P')} / ${key('Esc')}</span>
        </footer>
        <div class="mobile-controls-note">On phone: ◀ ▶ move · JUMP jumps (hold for height) · SLIDE slides · ❚❚ pauses</div>
      </div>`;
  }

  showPlaying(): void {
    this.root.classList.add('is-playing');
    this.titleOverlay.hidden = true;
    this.pauseOverlay.hidden = true;
    this.victoryOverlay.hidden = true;
    this.hudBar.hidden = false;
    this.controlsHint.hidden = false;
    this.blurActive();
  }

  showPause(levelId: number, levelName: string, time: number, deaths: number): void {
    this.root.classList.remove('is-playing');
    this.pauseSub.textContent = `Level ${String(levelId).padStart(2, '0')} · ${levelName} · ${formatTime(time)} · ${deaths} ${deaths === 1 ? 'death' : 'deaths'}`;
    this.pauseOverlay.hidden = false;
    this.controlsHint.hidden = true;
    this.refreshMuteMarkup();
    this.pauseOverlay.querySelector<HTMLButtonElement>('[data-action="resume"]')?.focus({ preventScroll: true });
  }

  hidePause(): void {
    this.root.classList.add('is-playing');
    this.pauseOverlay.hidden = true;
    this.controlsHint.hidden = false;
    this.blurActive();
  }

  showVictory(summary: VictorySummary, save: SaveStore, hasNext: boolean): void {
    this.root.classList.remove('is-playing');
    this.victoryOverlay.innerHTML = this.victoryMarkup(summary, save, hasNext);
    this.victoryOverlay.hidden = false;
    this.titleOverlay.hidden = true;
    this.pauseOverlay.hidden = true;
    this.controlsHint.hidden = true;
    this.refreshMuteMarkup();
    const primary = this.victoryOverlay.querySelector<HTMLButtonElement>('.btn-primary');
    primary?.focus({ preventScroll: true });
  }

  private victoryMarkup(summary: VictorySummary, save: SaveStore, hasNext: boolean): string {
    const rating =
      summary.stars === 3
        ? 'PERFECT PACE'
        : summary.stars === 2
          ? 'SOLID RUN'
          : 'STAGE CLEARED';
    const note =
      summary.stars === 3
        ? 'You matched or beat the par time.'
        : summary.stars === 2
          ? `Beat ${formatTime(summary.parTime)} for three stars.`
          : `Par time is ${formatTime(summary.parTime)}. Shave it down for more stars.`;
    const nextButton = hasNext
      ? `<button class="btn btn-primary" type="button" data-action="next">Next level <span aria-hidden="true">→</span></button>`
      : `<button class="btn btn-primary" type="button" data-action="title">Finish run</button>`;
    const totalStars = save.totalStars();
    return `
      <div class="modal victory-modal" role="dialog" aria-modal="true" aria-label="Level complete">
        <div class="eyebrow">STAGE CLEAR · LEVEL ${String(summary.levelId).padStart(2, '0')}</div>
        <h2>${summary.levelName}</h2>
        <div class="victory-stars">${starsMarkup(summary.stars, `${summary.stars} of 3 stars`)}</div>
        <div class="rating-tag">${rating}</div>
        <div class="result-grid">
          <div class="result-cell">
            <span>YOUR TIME</span>
            <strong>${formatTime(summary.time)}</strong>
            <em class="${summary.isNewBest ? 'new-best' : ''}">${summary.isNewBest ? 'NEW BEST' : `Best ${formatTime(summary.bestTime)}`}</em>
          </div>
          <div class="result-cell">
            <span>PAR TIME</span>
            <strong>${formatTime(summary.parTime)}</strong>
            <em>3★ target</em>
          </div>
          <div class="result-cell">
            <span>DEATHS</span>
            <strong>${summary.deaths}</strong>
            <em>Fewest ${summary.fewestDeaths}</em>
          </div>
        </div>
        <p class="victory-note">${note} <span class="victory-total">★ ${totalStars} / ${LEVEL_COUNT * 3} collected</span></p>
        <div class="modal-actions">
          ${nextButton}
          <button class="btn" type="button" data-action="replay">Replay</button>
          <button class="btn btn-ghost" type="button" data-action="levels">Level select</button>
        </div>
      </div>`;
  }

  blurActive(): void {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  /* ----------------------------- HUD sync ----------------------------- */

  syncHud(state: HudState): void {
    if (state.levelId !== this.lastLevelId) {
      this.lastLevelId = state.levelId;
      this.hudLevel.textContent = String(state.levelId).padStart(2, '0');
      this.hudLevelName.textContent = state.levelName.toUpperCase();
      this.hudPar.textContent = `PAR ${formatTime(state.parTime)}`;
    }
    const timerText = formatTime(state.time);
    if (timerText !== this.lastTimerText) {
      this.lastTimerText = timerText;
      this.hudTimer.textContent = timerText;
    }
    if (state.deaths !== this.lastDeaths) {
      this.lastDeaths = state.deaths;
      this.hudDeaths.textContent = String(state.deaths);
    }
  }

  resetHudCache(): void {
    this.lastLevelId = -1;
    this.lastDeaths = -1;
    this.lastTimerText = '';
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.refreshMuteMarkup();
  }

  private refreshMuteMarkup(): void {
    this.root.querySelectorAll<HTMLElement>('[data-action="mute"]').forEach((el) => {
      el.classList.toggle('is-muted', this.muted);
      el.setAttribute('aria-pressed', String(this.muted));
    });
    this.root.querySelectorAll<HTMLElement>('[data-mute-label]').forEach((el) => {
      const isHud = el.classList.contains('hud-btn-label');
      const isPauseOrTitle = el.closest('.pause-overlay, .title-overlay') !== null;
      if (isHud) el.textContent = this.muted ? 'MUTED' : 'SOUND';
      else if (isPauseOrTitle) el.textContent = this.muted ? 'Sound: Off' : 'Sound: On';
      else el.textContent = this.muted ? 'Muted' : 'Sound';
    });
  }

  /* ----------------------------- Events ----------------------------- */

  private handleClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const actionEl = target.closest<HTMLElement>('[data-action]');
    if (!actionEl || actionEl.hasAttribute('disabled')) return;

    const action = actionEl.dataset.action;
    if (!action) return;

    switch (action) {
      case 'play':
        this.callbacks.onPlay();
        break;
      case 'level': {
        const level = Number(actionEl.dataset.level);
        if (Number.isFinite(level)) this.callbacks.onSelectLevel(level);
        break;
      }
      case 'resume':
        this.callbacks.onResume();
        break;
      case 'pause':
        this.callbacks.onPause();
        break;
      case 'restart':
        this.callbacks.onRestart();
        break;
      case 'hud-restart':
        this.callbacks.onHudRestart();
        break;
      case 'levels':
        this.callbacks.onLevelSelect();
        break;
      case 'mute':
        this.callbacks.onMute();
        break;
      case 'next':
        this.callbacks.onNext();
        break;
      case 'replay':
        this.callbacks.onReplay();
        break;
      case 'title':
        this.callbacks.onTitle();
        break;
      default:
        break;
    }
  };
}
