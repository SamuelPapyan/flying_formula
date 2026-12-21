import type { ResolvedTimeOfDay, TimeOfDayMode, TrackId } from './types';

export const TIME_OF_DAY_MODES: ReadonlyArray<TimeOfDayMode> = [
  'default',
  'dawn',
  'day',
  'dusk',
  'night',
];

const TOD_LOCAL_KEY = 'flying_formula_time_of_day';

export function isValidTimeOfDay(val: unknown): val is TimeOfDayMode {
  return (
    val === 'default' ||
    val === 'dawn' ||
    val === 'day' ||
    val === 'dusk' ||
    val === 'night'
  );
}

export function readStoredTimeOfDay(): TimeOfDayMode {
  try {
    const v = window.localStorage.getItem(TOD_LOCAL_KEY);
    if (isValidTimeOfDay(v)) return v;
  } catch {
    // Ignore storage errors in restricted environments
  }
  return 'default';
}

export function writeStoredTimeOfDay(mode: TimeOfDayMode): void {
  try {
    window.localStorage.setItem(TOD_LOCAL_KEY, mode);
  } catch {
    // Ignore storage errors in restricted environments
  }
}

/**
 * Resolves a TimeOfDayMode to a concrete time of day.
 * In 'default' mode, uses current UTC hours:
 *  - Dawn:  05:00 - 07:59 UTC
 *  - Day:   08:00 - 16:59 UTC
 *  - Dusk:  17:00 - 19:59 UTC
 *  - Night: 20:00 - 04:59 UTC
 */
export function resolveTimeOfDay(
  mode: TimeOfDayMode,
  utcHour: number = new Date().getUTCHours(),
): ResolvedTimeOfDay {
  if (mode !== 'default') return mode;
  const h = ((Math.floor(utcHour) % 24) + 24) % 24;
  if (h >= 5 && h < 8) return 'dawn';
  if (h >= 8 && h < 17) return 'day';
  if (h >= 17 && h < 20) return 'dusk';
  return 'night';
}

export interface TrackAtmospherePreset {
  skyTop: number;
  skyMid: number;
  skyHorizon: number;
  fogColor: number;
  fogDensityScale: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  sunColor: number;
  sunIntensity: number;
  /** Direction vector toward the celestial body (sun or moon) */
  sunDir: [number, number, number];
  sunHaloColor: number;
  sunDiscColor: number;
  sunGlowScale: number;
  cloudColor: number;
  cloudOpacity: number;
  starIntensity: number;
  bloomStrength: number;
  exposure: number;
}

const PRESETS: Record<TrackId, Record<ResolvedTimeOfDay, TrackAtmospherePreset>> = {
  cyber: {
    dawn: {
      skyTop: 0x221b54,
      skyMid: 0x8e4282,
      skyHorizon: 0xffa67a,
      fogColor: 0x5c3663,
      fogDensityScale: 0.96,
      hemiSky: 0xffcce6,
      hemiGround: 0x352c64,
      hemiIntensity: 1.8,
      sunColor: 0xffc89e,
      sunIntensity: 2.5,
      sunDir: [-0.36, 0.16, -0.92],
      sunHaloColor: 0xff9a6c,
      sunDiscColor: 0xfff0d4,
      sunGlowScale: 0.9,
      cloudColor: 0xff9bc2,
      cloudOpacity: 0.26,
      starIntensity: 0.22,
      bloomStrength: 0.24,
      exposure: 1.12,
    },
    day: {
      skyTop: 0x1c6ad6,
      skyMid: 0x54a8f5,
      skyHorizon: 0xc2ecff,
      fogColor: 0x6ea8df,
      fogDensityScale: 0.78,
      hemiSky: 0xdff4ff,
      hemiGround: 0x3a4a78,
      hemiIntensity: 2.2,
      sunColor: 0xfff6e5,
      sunIntensity: 3.1,
      sunDir: [0.24, 0.64, -0.73],
      sunHaloColor: 0xffe9b3,
      sunDiscColor: 0xffffff,
      sunGlowScale: 0.78,
      cloudColor: 0xffffff,
      cloudOpacity: 0.22,
      starIntensity: 0.0,
      bloomStrength: 0.17,
      exposure: 1.16,
    },
    dusk: {
      skyTop: 0x151442,
      skyMid: 0x6e2569,
      skyHorizon: 0xff7755,
      fogColor: 0x3b1f4c,
      fogDensityScale: 1.0,
      hemiSky: 0xffb8e6,
      hemiGround: 0x262958,
      hemiIntensity: 1.85,
      sunColor: 0xffcf9e,
      sunIntensity: 2.75,
      sunDir: [0.2, 0.15, -0.97],
      sunHaloColor: 0xff7b42,
      sunDiscColor: 0xffebcc,
      sunGlowScale: 1.0,
      cloudColor: 0xff6e9e,
      cloudOpacity: 0.25,
      starIntensity: 0.35,
      bloomStrength: 0.27,
      exposure: 1.12,
    },
    night: {
      skyTop: 0x050718,
      skyMid: 0x11153a,
      skyHorizon: 0x2b1d5e,
      fogColor: 0x121330,
      fogDensityScale: 1.08,
      hemiSky: 0x7aa4ff,
      hemiGround: 0x1c1842,
      hemiIntensity: 1.25,
      sunColor: 0xaad4ff,
      sunIntensity: 1.45,
      sunDir: [-0.26, 0.44, -0.86],
      sunHaloColor: 0x5c8aff,
      sunDiscColor: 0xe6f2ff,
      sunGlowScale: 0.55,
      cloudColor: 0x5c3cff,
      cloudOpacity: 0.16,
      starIntensity: 1.0,
      bloomStrength: 0.35,
      exposure: 1.06,
    },
  },

  pixel: {
    dawn: {
      skyTop: 0x263f7e,
      skyMid: 0x8768b2,
      skyHorizon: 0xffbe88,
      fogColor: 0x6c5d8f,
      fogDensityScale: 0.94,
      hemiSky: 0xffe0d6,
      hemiGround: 0x334f56,
      hemiIntensity: 1.85,
      sunColor: 0xffd2a1,
      sunIntensity: 2.55,
      sunDir: [-0.36, 0.18, -0.91],
      sunHaloColor: 0xffa870,
      sunDiscColor: 0xfff5db,
      sunGlowScale: 0.9,
      cloudColor: 0xffc4b0,
      cloudOpacity: 0.25,
      starIntensity: 0.2,
      bloomStrength: 0.22,
      exposure: 1.13,
    },
    day: {
      skyTop: 0x1d7ee8,
      skyMid: 0x62beff,
      skyHorizon: 0xd9f7ff,
      fogColor: 0x86c8f5,
      fogDensityScale: 0.72,
      hemiSky: 0xe8f9ff,
      hemiGround: 0x3d6b52,
      hemiIntensity: 2.3,
      sunColor: 0xfff9e6,
      sunIntensity: 3.25,
      sunDir: [0.22, 0.68, -0.7],
      sunHaloColor: 0xfff0b8,
      sunDiscColor: 0xffffff,
      sunGlowScale: 0.75,
      cloudColor: 0xffffff,
      cloudOpacity: 0.24,
      starIntensity: 0.0,
      bloomStrength: 0.16,
      exposure: 1.16,
    },
    dusk: {
      skyTop: 0x132b5e,
      skyMid: 0x4560a8,
      skyHorizon: 0xffa65c,
      fogColor: 0x3a3b6e,
      fogDensityScale: 1.0,
      hemiSky: 0xffc8d8,
      hemiGround: 0x293b5c,
      hemiIntensity: 1.85,
      sunColor: 0xffc994,
      sunIntensity: 2.75,
      sunDir: [0.2, 0.16, -0.96],
      sunHaloColor: 0xff8c48,
      sunDiscColor: 0xfff0cc,
      sunGlowScale: 1.0,
      cloudColor: 0xff94a8,
      cloudOpacity: 0.24,
      starIntensity: 0.32,
      bloomStrength: 0.25,
      exposure: 1.12,
    },
    night: {
      skyTop: 0x060d24,
      skyMid: 0x11244d,
      skyHorizon: 0x1e426e,
      fogColor: 0x10203d,
      fogDensityScale: 1.06,
      hemiSky: 0x82b8ff,
      hemiGround: 0x183044,
      hemiIntensity: 1.3,
      sunColor: 0xb8dcff,
      sunIntensity: 1.5,
      sunDir: [-0.24, 0.48, -0.84],
      sunHaloColor: 0x58a6ff,
      sunDiscColor: 0xebf6ff,
      sunGlowScale: 0.56,
      cloudColor: 0x42e8a8,
      cloudOpacity: 0.16,
      starIntensity: 1.0,
      bloomStrength: 0.33,
      exposure: 1.06,
    },
  },

  oasis: {
    dawn: {
      skyTop: 0x19426b,
      skyMid: 0x5d82a8,
      skyHorizon: 0xffc899,
      fogColor: 0x4e748c,
      fogDensityScale: 0.92,
      hemiSky: 0xffe4d1,
      hemiGround: 0x215258,
      hemiIntensity: 1.9,
      sunColor: 0xffd5a6,
      sunIntensity: 2.6,
      sunDir: [-0.34, 0.18, -0.92],
      sunHaloColor: 0xffae78,
      sunDiscColor: 0xfff5db,
      sunGlowScale: 0.9,
      cloudColor: 0xffcfb8,
      cloudOpacity: 0.25,
      starIntensity: 0.18,
      bloomStrength: 0.22,
      exposure: 1.13,
    },
    day: {
      skyTop: 0x0d87cf,
      skyMid: 0x45c8ed,
      skyHorizon: 0xcbfaff,
      fogColor: 0x6ad0e6,
      fogDensityScale: 0.74,
      hemiSky: 0xe6fbff,
      hemiGround: 0x22695e,
      hemiIntensity: 2.3,
      sunColor: 0xfff8e3,
      sunIntensity: 3.25,
      sunDir: [0.25, 0.66, -0.71],
      sunHaloColor: 0xfff0b8,
      sunDiscColor: 0xffffff,
      sunGlowScale: 0.78,
      cloudColor: 0xffffff,
      cloudOpacity: 0.22,
      starIntensity: 0.0,
      bloomStrength: 0.16,
      exposure: 1.16,
    },
    dusk: {
      skyTop: 0x0e3b5c,
      skyMid: 0x4b749f,
      skyHorizon: 0xffb074,
      fogColor: 0x2c5670,
      fogDensityScale: 1.0,
      hemiSky: 0xffcba8,
      hemiGround: 0x1b4554,
      hemiIntensity: 1.85,
      sunColor: 0xffc996,
      sunIntensity: 2.75,
      sunDir: [0.2, 0.15, -0.97],
      sunHaloColor: 0xff9252,
      sunDiscColor: 0xfff0cc,
      sunGlowScale: 1.0,
      cloudColor: 0xff9c88,
      cloudOpacity: 0.24,
      starIntensity: 0.3,
      bloomStrength: 0.25,
      exposure: 1.12,
    },
    night: {
      skyTop: 0x041224,
      skyMid: 0x0c2c45,
      skyHorizon: 0x16546b,
      fogColor: 0x0a2538,
      fogDensityScale: 1.06,
      hemiSky: 0x78d8ff,
      hemiGround: 0x123842,
      hemiIntensity: 1.3,
      sunColor: 0xb2e8ff,
      sunIntensity: 1.5,
      sunDir: [-0.28, 0.45, -0.85],
      sunHaloColor: 0x48d6ff,
      sunDiscColor: 0xe6fbff,
      sunGlowScale: 0.58,
      cloudColor: 0x42ffd6,
      cloudOpacity: 0.18,
      starIntensity: 1.0,
      bloomStrength: 0.34,
      exposure: 1.06,
    },
  },

  portal: {
    dawn: {
      skyTop: 0x0b1636,
      skyMid: 0x263f78,
      skyHorizon: 0x8cc8f2,
      fogColor: 0x1f365c,
      fogDensityScale: 0.95,
      hemiSky: 0xd6efff,
      hemiGround: 0x172848,
      hemiIntensity: 1.75,
      sunColor: 0xe8e4ff,
      sunIntensity: 2.45,
      sunDir: [-0.34, 0.18, -0.92],
      sunHaloColor: 0x72c8ff,
      sunDiscColor: 0xf4faff,
      sunGlowScale: 0.88,
      cloudColor: 0x99d6ff,
      cloudOpacity: 0.24,
      starIntensity: 0.45,
      bloomStrength: 0.25,
      exposure: 1.13,
    },
    day: {
      skyTop: 0x0f3b7a,
      skyMid: 0x2878bd,
      skyHorizon: 0x9ce2ff,
      fogColor: 0x3578a8,
      fogDensityScale: 0.8,
      hemiSky: 0xe6f8ff,
      hemiGround: 0x1f3f66,
      hemiIntensity: 2.15,
      sunColor: 0xf5fbff,
      sunIntensity: 3.05,
      sunDir: [0.22, 0.64, -0.74],
      sunHaloColor: 0x7ce0ff,
      sunDiscColor: 0xffffff,
      sunGlowScale: 0.8,
      cloudColor: 0xd8f5ff,
      cloudOpacity: 0.22,
      starIntensity: 0.08,
      bloomStrength: 0.19,
      exposure: 1.16,
    },
    dusk: {
      skyTop: 0x080c24,
      skyMid: 0x1d2559,
      skyHorizon: 0x4c6cb8,
      fogColor: 0x162247,
      fogDensityScale: 1.0,
      hemiSky: 0xbce6ff,
      hemiGround: 0x121d3b,
      hemiIntensity: 1.75,
      sunColor: 0xd9ecff,
      sunIntensity: 2.5,
      sunDir: [0.2, 0.16, -0.96],
      sunHaloColor: 0x38bdf8,
      sunDiscColor: 0xf0f9ff,
      sunGlowScale: 0.95,
      cloudColor: 0x64b5ff,
      cloudOpacity: 0.24,
      starIntensity: 0.55,
      bloomStrength: 0.28,
      exposure: 1.12,
    },
    night: {
      skyTop: 0x02040a,
      skyMid: 0x061121,
      skyHorizon: 0x0f3558,
      fogColor: 0x071222,
      fogDensityScale: 1.05,
      hemiSky: 0x9ed8ff,
      hemiGround: 0x0b162a,
      hemiIntensity: 1.35,
      sunColor: 0xc2ecff,
      sunIntensity: 1.65,
      sunDir: [-0.25, 0.44, -0.86],
      sunHaloColor: 0x22b8ff,
      sunDiscColor: 0xf2fbff,
      sunGlowScale: 0.62,
      cloudColor: 0x25ccff,
      cloudOpacity: 0.2,
      starIntensity: 1.0,
      bloomStrength: 0.34,
      exposure: 1.08,
    },
  },
};

export function getTrackAtmosphere(
  trackId: TrackId,
  time: ResolvedTimeOfDay,
): TrackAtmospherePreset {
  return PRESETS[trackId][time];
}
