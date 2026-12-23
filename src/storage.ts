import { loadState, saveState, registerAutoSave } from '@pillowfort/web-kit/platform';
import type { SaveData, TrackId, LeaderboardEntry } from './types';

import { isValidLanguage, readStoredLanguage } from './i18n';
import { isValidTimeOfDay, readStoredTimeOfDay } from './atmosphere';
import { readStoredHolidayMode } from './holiday';

const STORAGE_KEY = 'flying_formula_save_v1';
const LAST_TRACK_STORAGE_KEY = 'flying_formula_last_track';

export function isValidTrackId(val: unknown): val is TrackId {
  return val === 'cyber' || val === 'pixel' || val === 'oasis' || val === 'portal';
}

export function readStoredLastTrackId(): TrackId {
  try {
    const raw = window.localStorage?.getItem(LAST_TRACK_STORAGE_KEY);
    if (isValidTrackId(raw)) return raw;
  } catch {
    // Ignore storage access errors
  }
  return 'cyber';
}

export function writeStoredLastTrackId(trackId: TrackId): void {
  try {
    window.localStorage?.setItem(LAST_TRACK_STORAGE_KEY, trackId);
  } catch {
    // Ignore storage access errors
  }
}

const DEFAULT_LB = (trackId: TrackId): LeaderboardEntry => ({
  trackId,
  bestScore: 0,
  bestTimeSec: 0,
  wins: 0,
});

export function createDefaultSave(): SaveData {
  return {
    schemaVersion: 1,
    coins: 120,
    lastTrackId: readStoredLastTrackId(),
    upgrades: {
      speed: 1,
      flight: 1,
      armor: 1,
    },
    settings: {
      bgmVolume: 0.45,
      sfxVolume: 0.75,
      muted: false,
      language: readStoredLanguage(),
      timeOfDay: readStoredTimeOfDay(),
      holidayMode: readStoredHolidayMode(),
    },
    leaderboard: {
      cyber: DEFAULT_LB('cyber'),
      pixel: DEFAULT_LB('pixel'),
      oasis: DEFAULT_LB('oasis'),
      portal: DEFAULT_LB('portal'),
    },
  };
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : fallback;
  return Math.max(min, Math.min(max, n));
}

function clampFloat(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.max(min, Math.min(max, n));
}

export async function loadPlayerSave(): Promise<SaveData> {
  const def = createDefaultSave();
  try {
    const raw = await loadState<Partial<SaveData> | null>(STORAGE_KEY, null);
    if (!raw || typeof raw !== 'object') return def;
    const up = (raw.upgrades && typeof raw.upgrades === 'object' ? raw.upgrades : {}) as Partial<SaveData['upgrades']>;
    const set = (raw.settings && typeof raw.settings === 'object' ? raw.settings : {}) as Partial<SaveData['settings']>;
    const lbRaw = (raw.leaderboard && typeof raw.leaderboard === 'object' ? raw.leaderboard : {}) as Partial<Record<TrackId, Partial<LeaderboardEntry>>>;
    const tracks: TrackId[] = ['cyber', 'pixel', 'oasis', 'portal'];
    const leaderboard = {} as Record<TrackId, LeaderboardEntry>;
    for (const tid of tracks) {
      const e = lbRaw[tid];
      leaderboard[tid] = {
        trackId: tid,
        bestScore: clampInt(e?.bestScore, 0, 9999999, 0),
        bestTimeSec: clampFloat(e?.bestTimeSec, 0, 9999, 0),
        wins: clampInt(e?.wins, 0, 99999, 0),
      };
    }
    const lastTrackId = isValidTrackId(raw.lastTrackId) ? raw.lastTrackId : def.lastTrackId;
    writeStoredLastTrackId(lastTrackId);
    return {
      schemaVersion: 1,
      coins: clampInt(raw.coins, 0, 9999999, def.coins),
      lastTrackId,
      upgrades: {
        speed: clampInt(up.speed, 1, 5, 1),
        flight: clampInt(up.flight, 1, 5, 1),
        armor: clampInt(up.armor, 1, 5, 1),
      },
      settings: {
        bgmVolume: clampFloat(set.bgmVolume, 0, 1, def.settings.bgmVolume),
        sfxVolume: clampFloat(set.sfxVolume, 0, 1, def.settings.sfxVolume),
        muted: typeof set.muted === 'boolean' ? set.muted : false,
        language: isValidLanguage(set.language) ? set.language : def.settings.language,
        timeOfDay: isValidTimeOfDay(set.timeOfDay) ? set.timeOfDay : def.settings.timeOfDay,
        holidayMode: typeof set.holidayMode === 'boolean' ? set.holidayMode : def.settings.holidayMode,
      },
      leaderboard,
    };
  } catch {
    return def;
  }
}

export async function persistPlayerSave(data: SaveData): Promise<void> {
  try {
    await saveState(STORAGE_KEY, data);
  } catch {
    // Fallback already handled inside @pillowfort/web-kit/platform
  }
}

export function attachAutoSave(getSnapshot: () => SaveData): () => void {
  return registerAutoSave(
    () => ({ [STORAGE_KEY]: getSnapshot() }),
    { intervalMs: 12000 },
  );
}
