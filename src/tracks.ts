import * as THREE from 'three';
import type { TrackConfig, TrackId } from './types';

export const TOTAL_LAPS = 3;

export const TRACK_CONFIGS: Record<TrackId, TrackConfig> = {
  cyber: {
    id: 'cyber',
    nameRu: 'Кибер-Мегаполис',
    subtitleRu: 'Неоновый мегаполис • 3 круга',
    length: 2400,
    laps: TOTAL_LAPS,
    roadWidth: 22,
    skyTop: 0x151442,
    skyMid: 0x6e2569,
    skyHorizon: 0xff7755,
    fogColor: 0x3b1f4c,
    accentColor: 0xff3ca6,
    railColor: 0x2cf4ff,
    islandColor: 0x272a54,
    // 2 air spaces
    airZones: [
      { startFrac: 0.25, endFrac: 0.41 },
      { startFrac: 0.72, endFrac: 0.88 },
    ],
    roadObstacleCount: 18,
    airObstacleCount: 10,
    ringsPerAirZone: 5,
    boostCount: 12,
    coinCount: 54,
  },
  pixel: {
    id: 'pixel',
    nameRu: 'Пиксельная Долина',
    subtitleRu: 'Трамплины и бусты • 3 круга',
    length: 2650,
    laps: TOTAL_LAPS,
    roadWidth: 22,
    skyTop: 0x132b5e,
    skyMid: 0x4560a8,
    skyHorizon: 0xffa65c,
    fogColor: 0x3a3b6e,
    accentColor: 0xffd147,
    railColor: 0x42ff9e,
    islandColor: 0x2c6e49,
    // 3 air spaces
    airZones: [
      { startFrac: 0.17, endFrac: 0.31 },
      { startFrac: 0.49, endFrac: 0.63 },
      { startFrac: 0.79, endFrac: 0.92 },
    ],
    roadObstacleCount: 18,
    airObstacleCount: 14,
    ringsPerAirZone: 5,
    boostCount: 14,
    coinCount: 60,
  },
  oasis: {
    id: 'oasis',
    nameRu: 'Нео-Оазис',
    subtitleRu: 'Небесные водопады • 3 круга',
    length: 2550,
    laps: TOTAL_LAPS,
    roadWidth: 23,
    skyTop: 0x0e3b5c,
    skyMid: 0x4b749f,
    skyHorizon: 0xffb074,
    fogColor: 0x2c5670,
    accentColor: 0x2cf4ff,
    railColor: 0x58ffd6,
    islandColor: 0x1d7874,
    // 2 air spaces
    airZones: [
      { startFrac: 0.24, endFrac: 0.40 },
      { startFrac: 0.70, endFrac: 0.87 },
    ],
    roadObstacleCount: 18,
    airObstacleCount: 12,
    ringsPerAirZone: 5,
    boostCount: 13,
    coinCount: 58,
  },
  portal: {
    id: 'portal',
    nameRu: 'Портал-Хаб',
    subtitleRu: 'Кристальный нексус • 3 круга',
    length: 2800,
    laps: TOTAL_LAPS,
    roadWidth: 21,
    skyTop: 0x02040a,
    skyMid: 0x061121,
    skyHorizon: 0x0f3558,
    fogColor: 0x071222,
    accentColor: 0x38bdf8,
    railColor: 0x00d8ff,
    islandColor: 0x0a0f18,
    // 3 air spaces
    airZones: [
      { startFrac: 0.16, endFrac: 0.30 },
      { startFrac: 0.48, endFrac: 0.62 },
      { startFrac: 0.78, endFrac: 0.91 },
    ],
    roadObstacleCount: 20,
    airObstacleCount: 15,
    ringsPerAirZone: 5,
    boostCount: 15,
    coinCount: 64,
  },
};

export interface TrackSample {
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
}

export interface AirZone {
  index: number;
  startS: number;
  endS: number;
}

export interface RoadSegment {
  index: number;
  /** May be > endS only if unnormalized; here startS < endS and endS may exceed cfg.length for the wrap-around start/finish road */
  startS: number;
  endS: number;
}

export interface BoostPadData {
  id: number;
  s: number;
  lateral: number;
  width: number;
  length: number;
}

export interface RampData {
  id: number;
  airZoneIndex: number;
  laneIndex: number; // 0 = left, 1 = center, 2 = right
  s: number;
  lateral: number;
  width: number;
  length: number;
  height: number;
}

export interface AerialRingData {
  id: number;
  airZoneIndex: number;
  s: number;
  lateral: number;
  altitude: number; // height above track centerline
  radius: number;
  playerCooldown: number;
}

export interface ObstacleData {
  id: number;
  kind: 'standing' | 'floating';
  s: number;
  lateral: number;
  altitude: number; // 0 for standing road obstacle, > 0 for floating air obstacle
  radius: number;
  hitCooldown: number;
}

export interface CoinData {
  id: number;
  s: number;
  lateral: number;
  altitude: number;
  collected: boolean;
}

export interface TrackLayout {
  config: TrackConfig;
  airZones: AirZone[];
  roadSegments: RoadSegment[];
  boosts: BoostPadData[];
  ramps: RampData[];
  rings: AerialRingData[];
  obstacles: ObstacleData[];
  coins: CoinData[];
}

// ===== CLOSED-LOOP SPLINE CACHE =====

const LUT_STEPS = 720;
const trackLutCache = new Map<TrackId, TrackSample[]>();

/**
 * Generates hand-crafted closed-loop 3D control points for each track.
 * Control point 0 is near the start/finish line heading along -Z so the opening
 * grid and sightline are straight, clean, and dramatic.
 */
function buildRawLoopPoints(trackId: TrackId): THREE.Vector3[] {
  // Normalized unit-ish circuit shapes (will be scaled to exact cfg.length)
  // Start/finish straight runs along -Z at x = 0 from z = +0.25 to z = -0.35
  if (trackId === 'cyber') {
    // Sweeping neon grand-prix circuit with gentle chicane on the backstretch
    return [
      new THREE.Vector3(0, 0, 0.0),
      new THREE.Vector3(0, 0, -0.45),
      new THREE.Vector3(0.18, 0.03, -0.82),
      new THREE.Vector3(0.62, 0.06, -0.96),
      new THREE.Vector3(1.06, 0.02, -0.78),
      new THREE.Vector3(1.22, -0.02, -0.35),
      new THREE.Vector3(1.05, 0.03, 0.05),
      new THREE.Vector3(1.24, 0.05, 0.45),
      new THREE.Vector3(1.04, 0.01, 0.86),
      new THREE.Vector3(0.58, -0.03, 1.02),
      new THREE.Vector3(0.14, -0.01, 0.82),
      new THREE.Vector3(0, 0, 0.42),
    ];
  }
  if (trackId === 'pixel') {
    // Wide multi-apex valley loop with elevation swells
    return [
      new THREE.Vector3(0, 0, 0.0),
      new THREE.Vector3(0, 0, -0.48),
      new THREE.Vector3(0.24, 0.05, -0.92),
      new THREE.Vector3(0.75, 0.08, -1.04),
      new THREE.Vector3(1.22, 0.03, -0.76),
      new THREE.Vector3(1.12, -0.02, -0.25),
      new THREE.Vector3(1.38, 0.04, 0.22),
      new THREE.Vector3(1.25, 0.07, 0.75),
      new THREE.Vector3(0.78, 0.02, 1.08),
      new THREE.Vector3(0.32, -0.03, 0.92),
      new THREE.Vector3(0.05, -0.01, 0.52),
    ];
  }
  if (trackId === 'oasis') {
    // Flowing coastal crescent loop over floating islands
    return [
      new THREE.Vector3(0, 0, 0.0),
      new THREE.Vector3(0, 0, -0.46),
      new THREE.Vector3(-0.22, 0.04, -0.88),
      new THREE.Vector3(-0.72, 0.06, -1.02),
      new THREE.Vector3(-1.18, 0.02, -0.74),
      new THREE.Vector3(-1.30, -0.03, -0.20),
      new THREE.Vector3(-1.12, 0.01, 0.34),
      new THREE.Vector3(-0.96, 0.05, 0.82),
      new THREE.Vector3(-0.48, 0.02, 1.02),
      new THREE.Vector3(-0.08, 0.0, 0.72),
      new THREE.Vector3(0, 0, 0.38),
    ];
  }
  // portal: High-altitude sweeping vortex circuit with dramatic rises & dips
  return [
    new THREE.Vector3(0, 0, 0.0),
    new THREE.Vector3(0, 0, -0.50),
    new THREE.Vector3(0.28, 0.06, -0.96),
    new THREE.Vector3(0.82, 0.10, -1.08),
    new THREE.Vector3(1.32, 0.04, -0.78),
    new THREE.Vector3(1.42, -0.04, -0.22),
    new THREE.Vector3(1.14, 0.02, 0.24),
    new THREE.Vector3(1.36, 0.08, 0.72),
    new THREE.Vector3(0.92, 0.03, 1.12),
    new THREE.Vector3(0.36, -0.04, 1.00),
    new THREE.Vector3(0.04, -0.01, 0.56),
  ];
}

function getTrackLut(cfg: TrackConfig): TrackSample[] {
  const cached = trackLutCache.get(cfg.id);
  if (cached) return cached;

  const rawPts = buildRawLoopPoints(cfg.id);
  const rawCurve = new THREE.CatmullRomCurve3(rawPts, true, 'centripetal', 0.5);
  const rawLen = rawCurve.getLength();
  const scale = cfg.length / rawLen;

  const scaledPts = rawPts.map((p) => p.clone().multiplyScalar(scale));
  const curve = new THREE.CatmullRomCurve3(scaledPts, true, 'centripetal', 0.5);

  const worldUp = new THREE.Vector3(0, 1, 0);
  const lut: TrackSample[] = [];
  for (let i = 0; i < LUT_STEPS; i++) {
    const u = i / LUT_STEPS;
    const pos = curve.getPointAt(u);
    const tangent = curve.getTangentAt(u).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, worldUp).normalize();
    const up = new THREE.Vector3().crossVectors(right, tangent).normalize();
    lut.push({ pos, tangent, right, up });
  }

  trackLutCache.set(cfg.id, lut);
  return lut;
}

export function wrapTrackS(s: number, length: number): number {
  const m = s % length;
  return m < 0 ? m + length : m;
}

export function forwardTrackDelta(fromS: number, toS: number, length: number): number {
  return wrapTrackS(toS - fromS, length);
}

export function signedTrackDelta(fromS: number, toS: number, length: number): number {
  let d = wrapTrackS(toS - fromS, length);
  if (d > length * 0.5) d -= length;
  return d;
}

export function sampleTrack(cfg: TrackConfig, s: number): TrackSample {
  const lut = getTrackLut(cfg);
  const wrapped = wrapTrackS(s, cfg.length);
  const f = (wrapped / cfg.length) * LUT_STEPS;
  const i0 = Math.floor(f) % LUT_STEPS;
  const i1 = (i0 + 1) % LUT_STEPS;
  const t = f - Math.floor(f);

  const a = lut[i0];
  const b = lut[i1];
  const pos = a.pos.clone().lerp(b.pos, t);
  const tangent = a.tangent.clone().lerp(b.tangent, t).normalize();
  const right = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(right, tangent).normalize();
  return { pos, tangent, right, up };
}

export function getAirZoneAt(layout: TrackLayout, s: number): AirZone | null {
  const ws = wrapTrackS(s, layout.config.length);
  for (const z of layout.airZones) {
    if (ws > z.startS && ws < z.endS) {
      return z;
    }
  }
  return null;
}

export function isInAirZone(layout: TrackLayout, s: number): boolean {
  return getAirZoneAt(layout, s) !== null;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateTrackLayout(trackId: TrackId): TrackLayout {
  const cfg = TRACK_CONFIGS[trackId];
  const seedMap: Record<TrackId, number> = { cyber: 101, pixel: 202, oasis: 303, portal: 404 };
  const rand = mulberry32(seedMap[trackId]);
  const halfW = cfg.roadWidth * 0.5;

  // 1. Build Air Zones & Road Segments around the closed loop
  const airZones: AirZone[] = cfg.airZones.map((def, idx) => ({
    index: idx,
    startS: Math.round(def.startFrac * cfg.length),
    endS: Math.round(def.endFrac * cfg.length),
  }));

  // Road segments fill every gap between air zones.
  // The start/finish road wraps cleanly from the last airZone.endS through cfg.length (0) to airZones[0].startS.
  const roadSegments: RoadSegment[] = [];
  for (let i = 0; i < airZones.length; i++) {
    if (i === 0) {
      const prevEnd = airZones[airZones.length - 1].endS;
      roadSegments.push({
        index: 0,
        startS: prevEnd,
        endS: cfg.length + airZones[0].startS,
      });
    } else {
      roadSegments.push({
        index: i,
        startS: airZones[i - 1].endS,
        endS: airZones[i].startS,
      });
    }
  }

  const boosts: BoostPadData[] = [];
  const ramps: RampData[] = [];
  const rings: AerialRingData[] = [];
  const obstacles: ObstacleData[] = [];
  const coins: CoinData[] = [];

  // 2. Three Launch Ramps at the trailing edge of EVERY road section (leading into each air space)
  let rampId = 0;
  const rampLanes = [-halfW * 0.66, 0, halfW * 0.66];
  const rampWidth = Math.min(4.8, (cfg.roadWidth - 4.4) / 3.2);
  for (const zone of airZones) {
    const rampS = wrapTrackS(zone.startS - 6.8, cfg.length);
    for (let laneIdx = 0; laneIdx < 3; laneIdx++) {
      ramps.push({
        id: rampId++,
        airZoneIndex: zone.index,
        laneIndex: laneIdx,
        s: rampS,
        lateral: rampLanes[laneIdx],
        width: rampWidth,
        length: 13.5,
        height: 3.2,
      });
    }
  }

  // 3. Aerial Flying Rings — EXCLUSIVELY inside air zones! NEVER on roads!
  let ringId = 0;
  for (const zone of airZones) {
    const zoneLen = zone.endS - zone.startS;
    const count = cfg.ringsPerAirZone;
    const marginStart = 42;
    const marginEnd = 42;
    const usable = Math.max(60, zoneLen - marginStart - marginEnd);
    const step = count > 1 ? usable / (count - 1) : 0;

    for (let r = 0; r < count; r++) {
      const rs = zone.startS + marginStart + r * step;
      // Gentle weaving flight line across the air corridor
      const wave = Math.sin((r + zone.index * 1.7) * 1.15);
      const rLat = wave * (halfW * 0.62);
      const rAlt = 8.2 + Math.cos(r * 1.3 + zone.index) * 1.1;
      rings.push({
        id: ringId++,
        airZoneIndex: zone.index,
        s: wrapTrackS(rs, cfg.length),
        lateral: rLat,
        altitude: rAlt,
        radius: 6.4,
        playerCooldown: 0,
      });
    }
  }

  // 4. Speeding plates — ONLY on road sections (keeping start grid & ramp edges clear)
  let boostId = 0;
  const totalRoadLen = roadSegments.reduce((acc, seg) => acc + (seg.endS - seg.startS), 0);
  for (const seg of roadSegments) {
    const segLen = seg.endS - seg.startS;
    const count = Math.max(2, Math.round((segLen / totalRoadLen) * cfg.boostCount));
    const padStart = 45;
    const padEnd = 55;
    const span = Math.max(40, segLen - padStart - padEnd);
    for (let i = 0; i < count; i++) {
      const rawS = seg.startS + padStart + ((i + 0.5) / count) * span;
      const ws = wrapTrackS(rawS, cfg.length);
      // Keep start/finish grid area [-45..+65] clear of boost pads
      if (ws < 65 || ws > cfg.length - 45) continue;
      const lane = ((boostId % 3) - 1) * (halfW * 0.5);
      boosts.push({
        id: boostId++,
        s: ws,
        lateral: lane,
        width: 4.5,
        length: 12.0,
      });
    }
  }

  // 5. Standing Obstacles — ONLY on road sections!
  let obsId = 0;
  for (const seg of roadSegments) {
    const segLen = seg.endS - seg.startS;
    const count = Math.max(3, Math.round((segLen / totalRoadLen) * cfg.roadObstacleCount));
    const padStart = 55;
    const padEnd = 55; // keep ramp approach clear!
    const span = Math.max(40, segLen - padStart - padEnd);

    for (let i = 0; i < count; i++) {
      const rawS = seg.startS + padStart + ((i + 0.35 + rand() * 0.3) / count) * span;
      const ws = wrapTrackS(rawS, cfg.length);
      // Keep start/finish straightaway [-60..+95] clear of standing obstacles
      if (ws < 95 || ws > cfg.length - 60) continue;
      const lateral = (rand() - 0.5) * (halfW * 1.45);
      obstacles.push({
        id: obsId++,
        kind: 'standing',
        s: ws,
        lateral,
        altitude: 0,
        radius: 1.85,
        hitCooldown: 0,
      });
    }
  }

  // 6. Floating Obstacles — ONLY inside air zones!
  const perAirObs = Math.max(3, Math.round(cfg.airObstacleCount / airZones.length));
  for (const zone of airZones) {
    const zoneLen = zone.endS - zone.startS;
    const margin = 58;
    const usable = Math.max(50, zoneLen - margin * 2);
    const zoneRings = rings.filter((rg) => rg.airZoneIndex === zone.index);

    for (let i = 0; i < perAirObs; i++) {
      const os = zone.startS + margin + ((i + 0.5) / perAirObs) * usable;
      // Pick a lateral position that doesn't sit directly on top of a ring's center
      let lateral = (rand() - 0.5) * (halfW * 1.55);
      const nearestRing = zoneRings.reduce<AerialRingData | null>((best, rg) => {
        const d = Math.abs(rg.s - os);
        if (!best || d < Math.abs(best.s - os)) return rg;
        return best;
      }, null);
      if (nearestRing && Math.abs(nearestRing.s - os) < 28 && Math.abs(nearestRing.lateral - lateral) < 4.5) {
        lateral = nearestRing.lateral > 0 ? nearestRing.lateral - 6.0 : nearestRing.lateral + 6.0;
        lateral = Math.max(-halfW * 0.85, Math.min(halfW * 0.85, lateral));
      }

      obstacles.push({
        id: obsId++,
        kind: 'floating',
        s: wrapTrackS(os, cfg.length),
        lateral,
        altitude: 7.4 + (rand() - 0.5) * 2.0,
        radius: 1.9,
        hitCooldown: 0,
      });
    }
  }

  // 7. Collectible Coins: inside aerial rings + along road curves
  let coinId = 0;
  for (const ring of rings) {
    if (coinId < cfg.coinCount) {
      coins.push({
        id: coinId++,
        s: ring.s,
        lateral: ring.lateral,
        altitude: ring.altitude,
        collected: false,
      });
    }
  }

  const remainingCoins = Math.max(0, cfg.coinCount - coinId);
  for (const seg of roadSegments) {
    const segLen = seg.endS - seg.startS;
    const segCoins = Math.max(4, Math.round((segLen / totalRoadLen) * remainingCoins));
    const padStart = 35;
    const padEnd = 35;
    const span = Math.max(40, segLen - padStart - padEnd);
    for (let i = 0; i < segCoins && coinId < cfg.coinCount; i++) {
      const rawS = seg.startS + padStart + ((i + 0.5) / segCoins) * span;
      const ws = wrapTrackS(rawS, cfg.length);
      if (ws < 50 || ws > cfg.length - 30) continue;
      const lane = Math.sin(coinId * 0.85) * (halfW * 0.54);
      coins.push({
        id: coinId++,
        s: ws,
        lateral: lane,
        altitude: 1.3,
        collected: false,
      });
    }
  }

  return { config: cfg, airZones, roadSegments, boosts, ramps, rings, obstacles, coins };
}
