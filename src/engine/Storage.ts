export interface LevelRecord {
  completed: boolean;
  bestTime: number | null;
  fewestDeaths: number | null;
  stars: number;
}

export interface SaveData {
  version: 1;
  unlocked: number;
  muted: boolean;
  levels: Record<number, LevelRecord>;
}

const STORAGE_KEY = 'stickman-vector-save-v1';

function emptyRecord(): LevelRecord {
  return { completed: false, bestTime: null, fewestDeaths: null, stars: 0 };
}

function defaultData(): SaveData {
  return { version: 1, unlocked: 1, muted: false, levels: {} };
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Persists unlocked levels, best times, fewest deaths and star ratings. */
export class SaveStore {
  data: SaveData;
  private readonly levelCount: number;

  constructor(levelCount: number) {
    this.levelCount = levelCount;
    this.data = this.load();
  }

  private load(): SaveData {
    const fallback = defaultData();
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== 'object' || parsed === null) return fallback;
      const source = parsed as Partial<SaveData>;
      const data = defaultData();
      data.muted = source.muted === true;
      data.unlocked = isFiniteNumber(source.unlocked)
        ? Math.max(1, Math.min(this.levelCount, Math.floor(source.unlocked)))
        : 1;

      if (source.levels && typeof source.levels === 'object') {
        for (let level = 1; level <= this.levelCount; level++) {
          const rawRecord = (source.levels as Record<string, unknown>)[String(level)];
          if (!rawRecord || typeof rawRecord !== 'object') continue;
          const rec = rawRecord as Partial<LevelRecord>;
          data.levels[level] = {
            completed: rec.completed === true,
            bestTime: isFiniteNumber(rec.bestTime) && rec.bestTime > 0 ? rec.bestTime : null,
            fewestDeaths: isFiniteNumber(rec.fewestDeaths) && rec.fewestDeaths >= 0 ? Math.floor(rec.fewestDeaths) : null,
            stars: isFiniteNumber(rec.stars) ? Math.max(0, Math.min(3, Math.floor(rec.stars))) : 0,
          };
        }
      }
      return data;
    } catch {
      return fallback;
    }
  }

  private persist(): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Storage can be unavailable in private browsing; the game still works in memory.
    }
  }

  getLevel(level: number): LevelRecord {
    return this.data.levels[level] ?? emptyRecord();
  }

  isUnlocked(level: number): boolean {
    return level <= this.data.unlocked;
  }

  setMuted(muted: boolean): void {
    this.data.muted = muted;
    this.persist();
  }

  /** Stores a finished run and unlocks the next level. Returns true for a new best time. */
  recordCompletion(level: number, time: number, deaths: number, stars: number): boolean {
    const prev = this.getLevel(level);
    const isNewBest = prev.bestTime === null || time < prev.bestTime;
    const next: LevelRecord = {
      completed: true,
      bestTime: isNewBest ? time : prev.bestTime,
      fewestDeaths: prev.fewestDeaths === null ? deaths : Math.min(prev.fewestDeaths, deaths),
      stars: Math.max(prev.stars, stars),
    };
    this.data.levels[level] = next;
    this.data.unlocked = Math.max(this.data.unlocked, Math.min(this.levelCount, level + 1));
    this.persist();
    return isNewBest;
  }

  totalStars(): number {
    let total = 0;
    for (let level = 1; level <= this.levelCount; level++) total += this.getLevel(level).stars;
    return total;
  }

  /** First unfinished unlocked level, or the last level when everything is complete. */
  nextPlayableLevel(): number {
    for (let level = 1; level <= this.data.unlocked; level++) {
      if (!this.getLevel(level).completed) return level;
    }
    return Math.max(1, this.data.unlocked);
  }
}
