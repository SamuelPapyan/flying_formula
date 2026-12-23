export type TrackId = 'cyber' | 'pixel' | 'oasis' | 'portal';

export type ScreenName = 'loading' | 'menu' | 'map' | 'garage' | 'playing' | 'results';

export interface UpgradeLevels {
  speed: number;  // 1..5
  flight: number; // 1..5
  armor: number;  // 1..5
}

export type LanguageCode = 'en' | 'ru' | 'hy';

export type TimeOfDayMode = 'default' | 'dawn' | 'day' | 'dusk' | 'night';

export type ResolvedTimeOfDay = 'dawn' | 'day' | 'dusk' | 'night';

export interface SettingsData {
  bgmVolume: number; // 0..1
  sfxVolume: number; // 0..1
  muted: boolean;
  language: LanguageCode;
  timeOfDay: TimeOfDayMode;
  holidayMode: boolean;
}

export interface LeaderboardEntry {
  trackId: TrackId;
  bestScore: number;
  bestTimeSec: number;
  wins: number;
}

export interface SaveData {
  schemaVersion: number;
  coins: number;
  lastTrackId: TrackId;
  upgrades: UpgradeLevels;
  settings: SettingsData;
  leaderboard: Record<TrackId, LeaderboardEntry>;
}

export interface AirZoneDef {
  /** Normalized start fraction along the closed loop [0..1) */
  startFrac: number;
  /** Normalized end fraction along the closed loop [0..1) */
  endFrac: number;
}

export interface TrackConfig {
  id: TrackId;
  nameRu: string;
  subtitleRu: string;
  length: number;
  laps: number;
  roadWidth: number;
  skyTop: number;
  skyMid: number;
  skyHorizon: number;
  fogColor: number;
  accentColor: number;
  railColor: number;
  islandColor: number;
  airZones: AirZoneDef[];
  roadObstacleCount: number;
  airObstacleCount: number;
  ringsPerAirZone: number;
  boostCount: number;
  coinCount: number;
}

export interface RaceResult {
  trackId: TrackId;
  place: number;
  victory: boolean;
  coinsCollected: number;
  damageCount: number;
  totalScore: number;
  raceTimeSec: number;
}

export interface GameHandle {
  state: {
    screen: 'title' | 'playing' | 'gameover';
    uiScreen: ScreenName;
    cinematicPhase: 'none' | 'loading' | 'intro' | 'countdown' | 'racing' | 'finish';
    language: LanguageCode;
    timeOfDay: TimeOfDayMode;
    resolvedTimeOfDay: ResolvedTimeOfDay;
    holidayMode: boolean;
    trackId: TrackId;
    lastTrackId: TrackId;
    score: number;
    lives: number;
    coins: number;
    place: number;
    lap: number;
    totalLaps: number;
    progress: number;
    speedKmh: number;
    isFlying: boolean;
    flightPower: number;
    damageCount: number;
    player: { x: number; y: number; z: number };
  };
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  startTrack(trackId?: TrackId): void;
  openScreen(screen: ScreenName): void;
  setLanguage(lang: LanguageCode): void;
  setTimeOfDay(mode: TimeOfDayMode): void;
  setHolidayMode(enabled: boolean): void;
  finishRaceNow?(victory?: boolean): void;
}

declare global {
  interface Window {
    game?: GameHandle;
  }
}
