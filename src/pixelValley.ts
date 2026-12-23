import * as THREE from 'three';
import { sampleTrack, isInAirZone, type TrackLayout } from './tracks';
import { getLanguage, t } from './i18n';
import { drawPlasmaRealLogo, onLogoImageLoaded } from './logos';
import { drawPlasmaHolidayBackdrop, drawPlasmaHolidayFrame, isHolidayMode } from './holiday';
import type { LanguageCode, TrackConfig } from './types';
import type { AnimatedSceneryItem } from './cyberMegapolis';

export interface PixelValleyBuildResult {
  animated: AnimatedSceneryItem[];
  update: (dt: number, elapsed: number) => void;
  textures: THREE.Texture[];
}

interface BiomeTextures {
  topMap: THREE.CanvasTexture;
  sideMap: THREE.CanvasTexture;
  bottomMap: THREE.CanvasTexture;
}

interface CachedPixelTextures {
  biomes: [BiomeTextures, BiomeTextures, BiomeTextures];
  barkMap: THREE.CanvasTexture;
  leavesMap: THREE.CanvasTexture;
  waterMap: THREE.CanvasTexture;
  waterfallMap: THREE.CanvasTexture;
  bubbleMap: THREE.CanvasTexture;
  plasmaLogoCanvas: HTMLCanvasElement;
  plasmaLogoMap: THREE.CanvasTexture;
  plasmaLogoLang: LanguageCode;
  plasmaLogoHoliday: boolean;
  benchCrowdMap: THREE.CanvasTexture;
}

let cachedTextures: CachedPixelTextures | null = null;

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

function makePixelTexture(canvas: HTMLCanvasElement, repeat = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates crisp 16x16 pixelated grass-block top, side (with grass overhang),
 * and bottom dirt/stone textures for a given biome palette.
 */
function createBiomeBlockTextures(
  seed: number,
  grassPalette: string[],
  soilPalette: string[],
  accentDots: string[],
): BiomeTextures {
  const size = 16;
  const rand = mulberry32(seed);

  // 1. Grass Top (16x16 pixel grid)
  const topCanvas = document.createElement('canvas');
  topCanvas.width = size;
  topCanvas.height = size;
  const tctx = topCanvas.getContext('2d')!;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = rand();
      if (r < 0.08) {
        tctx.fillStyle = accentDots[Math.floor(rand() * accentDots.length)];
      } else {
        tctx.fillStyle = grassPalette[Math.floor(rand() * grassPalette.length)];
      }
      tctx.fillRect(x, y, 1, 1);
    }
  }

  // 2. Grass-Overhang Side (top 4..6 px grass, rest soil/stone)
  const sideCanvas = document.createElement('canvas');
  sideCanvas.width = size;
  sideCanvas.height = size;
  const sctx = sideCanvas.getContext('2d')!;
  const overhangDepth: number[] = [];
  for (let x = 0; x < size; x++) {
    overhangDepth.push(3 + Math.floor(rand() * 3));
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (y < overhangDepth[x]) {
        sctx.fillStyle = grassPalette[Math.floor(rand() * grassPalette.length)];
      } else if (y === overhangDepth[x]) {
        // Subtle darker pixel shadow line directly under grass overhang
        sctx.fillStyle = soilPalette[soilPalette.length - 1];
      } else {
        const r = rand();
        if (r < 0.06) {
          sctx.fillStyle = accentDots[Math.floor(rand() * accentDots.length)];
        } else {
          sctx.fillStyle = soilPalette[Math.floor(rand() * soilPalette.length)];
        }
      }
      sctx.fillRect(x, y, 1, 1);
    }
  }

  // 3. Bottom Soil
  const botCanvas = document.createElement('canvas');
  botCanvas.width = size;
  botCanvas.height = size;
  const bctx = botCanvas.getContext('2d')!;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      bctx.fillStyle = soilPalette[Math.floor(rand() * soilPalette.length)];
      bctx.fillRect(x, y, 1, 1);
    }
  }

  return {
    topMap: makePixelTexture(topCanvas),
    sideMap: makePixelTexture(sideCanvas),
    bottomMap: makePixelTexture(botCanvas),
  };
}

/**
 * Neutral grayscale-white pixel bark texture tinted via InstancedMesh instanceColor
 * so all 3 biome tree trunks share a single draw call.
 */
function createPixelBarkTexture(): THREE.CanvasTexture {
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(31415);
  const shades = ['#d6d6d6', '#e8e8e8', '#c2c2c2', '#f4f4f4', '#adadad'];

  for (let x = 0; x < size; x++) {
    const colBase = x % 4 === 0 ? 4 : x % 2 === 0 ? 2 : 1;
    for (let y = 0; y < size; y++) {
      const idx = Math.max(0, Math.min(shades.length - 1, colBase + (rand() < 0.3 ? -1 : rand() > 0.72 ? 1 : 0)));
      ctx.fillStyle = shades[idx];
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return makePixelTexture(canvas);
}

/**
 * Neutral bright pixel foliage texture tinted via InstancedMesh instanceColor
 * so all 3 biome tree canopies share a single draw call.
 */
function createPixelLeavesTexture(): THREE.CanvasTexture {
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(27182);
  const shades = ['#ffffff', '#ececec', '#d4d4d4', '#bababa', '#f7f7f7'];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Chunky 2x2 pixel leaf clusters with dithered shadows
      const checker = ((x >> 1) + (y >> 1)) % 2 === 0;
      const r = rand();
      let shade = checker ? shades[0] : shades[2];
      if (r < 0.22) shade = shades[3];
      else if (r > 0.78) shade = shades[4];
      else if (r > 0.5) shade = shades[1];
      ctx.fillStyle = shade;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return makePixelTexture(canvas);
}

/**
 * Crisp 32x32 pixel-art cubic river water texture with shimmering wave pixels.
 */
function createPixelWaterTexture(): THREE.CanvasTexture {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(88421);

  const blues = ['#1496e6', '#1cb0f6', '#0e7cc4', '#26c6ff', '#16a3ec'];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      ctx.fillStyle = blues[Math.floor(rand() * blues.length)];
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // Pixel wave foam streaks along flow direction
  for (let i = 0; i < 18; i++) {
    const wx = Math.floor(rand() * (size - 4));
    const wy = Math.floor(rand() * (size - 6));
    const len = 3 + Math.floor(rand() * 4);
    ctx.fillStyle = i % 3 === 0 ? '#d8fbff' : '#7ef2ff';
    ctx.fillRect(wx, wy, 2, len);
  }

  return makePixelTexture(canvas);
}

/**
 * Crisp 32x64 pixel-art waterfall texture with vertical rushing water bands
 * and bright white pixel foam streaks for cascading down road edges.
 */
function createPixelWaterfallTexture(): THREE.CanvasTexture {
  const w = 32;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(99173);

  const cols = ['#0e84d4', '#16a3ec', '#22bdfa', '#1393e0', '#2ed1ff'];
  for (let x = 0; x < w; x++) {
    const baseCol = cols[x % cols.length];
    ctx.fillStyle = baseCol;
    ctx.fillRect(x, 0, 1, h);
    for (let y = 0; y < h; y++) {
      if (rand() < 0.28) {
        ctx.fillStyle = cols[Math.floor(rand() * cols.length)];
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  // Vertical rushing white & bright-aqua pixel foam streaks (wrapping cleanly)
  for (let i = 0; i < 30; i++) {
    const sx = Math.floor(rand() * (w - 1));
    const sy = Math.floor(rand() * h);
    const sw = rand() < 0.45 ? 2 : 1;
    const sh = 5 + Math.floor(rand() * 14);
    ctx.fillStyle = i % 3 === 0 ? '#ffffff' : '#aef7ff';
    ctx.fillRect(sx, sy, sw, sh);
    if (sy + sh > h) {
      ctx.fillRect(sx, sy - h, sw, sh);
    }
  }

  const tex = makePixelTexture(canvas);
  tex.repeat.set(3, 2.5);
  return tex;
}

/**
 * Crisp 16x16 pixel-art bubble texture for the rising cubic river bubble particles.
 */
function createPixelBubbleTexture(): THREE.CanvasTexture {
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Bright aqua base
  ctx.fillStyle = '#5eeeff';
  ctx.fillRect(0, 0, size, size);

  // Outer pixel rim
  ctx.fillStyle = '#b8fbff';
  ctx.fillRect(0, 0, size, 2);
  ctx.fillRect(0, size - 2, size, 2);
  ctx.fillRect(0, 0, 2, size);
  ctx.fillRect(size - 2, 0, 2, size);

  // Inner deeper turquoise core
  ctx.fillStyle = '#25c8f2';
  ctx.fillRect(3, 3, 10, 10);

  // Crisp pixel specular shine in top-left corner
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(3, 3, 4, 2);
  ctx.fillRect(3, 5, 2, 2);
  ctx.fillRect(10, 10, 2, 2);

  return makePixelTexture(canvas, false);
}

/**
 * Renders the pixel-styled plasma billboard logo onto the given canvas
 * in the currently selected language (EN / RU / HY).
 */
function drawPixelPlasmaLogo(canvas: HTMLCanvasElement, lang: LanguageCode): void {
  const ctx = canvas.getContext('2d')!;
  const dict = t(lang);
  const holiday = isHolidayMode();

  // Vibrant deep sky-indigo plasma backdrop
  const bg = ctx.createLinearGradient(0, 0, 1024, 512);
  if (holiday) {
    bg.addColorStop(0, '#09202e');
    bg.addColorStop(0.5, '#12332c');
    bg.addColorStop(1, '#261028');
  } else {
    bg.addColorStop(0, '#0a1938');
    bg.addColorStop(0.5, '#192a5e');
    bg.addColorStop(1, '#10244a');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 512);

  // Subtle pixel grid overlay
  ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
  for (let x = 0; x < 1024; x += 16) {
    ctx.fillRect(x, 0, 2, 512);
  }
  for (let y = 0; y < 512; y += 16) {
    ctx.fillRect(0, y, 1024, 2);
  }

  if (holiday) {
    drawPlasmaHolidayBackdrop(ctx);
  } else {
    // Radial glow behind emblem
    const rad = ctx.createRadialGradient(512, 240, 20, 512, 240, 440);
    rad.addColorStop(0, 'rgba(66, 255, 158, 0.32)');
    rad.addColorStop(0.5, 'rgba(255, 209, 71, 0.16)');
    rad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, 1024, 512);

    // Stepped pixel border frames (green, turquoise, pink/yellow accents)
    ctx.strokeStyle = '#42ff9e';
    ctx.lineWidth = 10;
    ctx.strokeRect(18, 18, 988, 476);

    ctx.strokeStyle = '#ffd147';
    ctx.lineWidth = 4;
    ctx.strokeRect(34, 34, 956, 444);

    // Corner voxel blocks
    const cornerColors = ['#42ff9e', '#38f2ff', '#ff75c3', '#ffd147'];
    const corners = [
      [24, 24],
      [972, 24],
      [24, 460],
      [972, 460],
    ];
    corners.forEach(([cx, cy], idx) => {
      ctx.fillStyle = cornerColors[idx];
      ctx.fillRect(cx, cy, 28, 28);
    });
  }

  // Real localized game logotype (EN / RU / HY)
  drawPlasmaRealLogo(ctx, lang, '#42ff9e', dict.gameTitleUpper);

  // Bottom localized track banner strip
  ctx.shadowBlur = 0;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = holiday ? 'rgba(22, 163, 74, 0.32)' : 'rgba(66, 255, 158, 0.22)';
  ctx.fillRect(192, 392, 640, 52);
  ctx.strokeStyle = holiday ? '#ffd147' : '#ff75c3';
  ctx.lineWidth = 3;
  ctx.strokeRect(192, 392, 640, 52);

  ctx.font = '700 26px "ChakraTech", "DejaVu Sans", "Liberation Sans", sans-serif';
  ctx.fillStyle = holiday ? '#fff6d6' : '#ffffff';
  ctx.fillText(`${dict.tracks.pixel.name.toUpperCase()}  •  ${dict.plasmaGrandPrix}`, 512, 420, 610);

  if (holiday) {
    drawPlasmaHolidayFrame(ctx);
  }
}

function createPixelPlasmaLogoTexture(lang: LanguageCode): { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture } {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  drawPixelPlasmaLogo(canvas, lang);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  onLogoImageLoaded((loadedLang) => {
    if (cachedTextures && cachedTextures.plasmaLogoLang === loadedLang) {
      drawPixelPlasmaLogo(cachedTextures.plasmaLogoCanvas, loadedLang);
      cachedTextures.plasmaLogoMap.needsUpdate = true;
    }
  });

  return { canvas, tex };
}

export function updatePixelPlasmaLogoLanguage(lang: LanguageCode): void {
  const holiday = isHolidayMode();
  if (
    !cachedTextures ||
    (cachedTextures.plasmaLogoLang === lang && cachedTextures.plasmaLogoHoliday === holiday)
  ) {
    return;
  }
  drawPixelPlasmaLogo(cachedTextures.plasmaLogoCanvas, lang);
  cachedTextures.plasmaLogoLang = lang;
  cachedTextures.plasmaLogoHoliday = holiday;
  cachedTextures.plasmaLogoMap.needsUpdate = true;
}

/**
 * Pixel-art spectator grandstand bench texture with colorful voxel spectators.
 */
function createPixelBenchCrowdTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#20305a';
  ctx.fillRect(0, 0, 128, 64);

  const rand = mulberry32(5512);
  const colors = ['#42ff9e', '#38f2ff', '#ff75c3', '#ffd147', '#ffffff', '#ff8c42'];

  for (let row = 0; row < 4; row++) {
    const y = row * 16;
    // Chunky wooden/pixel bench slat
    ctx.fillStyle = '#33487a';
    ctx.fillRect(0, y + 10, 128, 5);
    ctx.fillStyle = row % 2 === 0 ? '#42ff9e' : '#ffd147';
    ctx.fillRect(0, y + 14, 128, 1);

    for (let seat = 0; seat < 16; seat++) {
      if (rand() < 0.8) {
        const sx = seat * 8 + 2;
        ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
        ctx.fillRect(sx, y + 4, 4, 6);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(sx + 1, y + 2, 2, 2);
      }
    }
  }

  return makePixelTexture(canvas);
}

function getPixelTextures(): CachedPixelTextures {
  const lang = getLanguage();
  if (!cachedTextures) {
    // Biome 0: Green-Brown (classic pixel meadow)
    const greenBrown = createBiomeBlockTextures(
      1001,
      ['#45c955', '#36b249', '#5ce066', '#2e9e40'],
      ['#7d4e2d', '#6b4024', '#8f5b36', '#59331c'],
      ['#ffd147', '#8cf779', '#ff7597'],
    );
    // Biome 1: Turquoise-White (crystal/icy pixel valley)
    const turquoiseWhite = createBiomeBlockTextures(
      2002,
      ['#2be4d8', '#1cc7c2', '#52f7ea', '#17a9ad'],
      ['#eef9ff', '#d6f0ff', '#ffffff', '#b8deed'],
      ['#ffffff', '#8afcff', '#c4f5ff'],
    );
    // Biome 2: Yellow-Pink (sunset/sakura pixel valley)
    const yellowPink = createBiomeBlockTextures(
      3003,
      ['#ffd84d', '#ffc62e', '#ffe678', '#f5b422'],
      ['#ff7eb8', '#f05ea3', '#ff9ec9', '#d64589'],
      ['#fff5b8', '#ff4fa3', '#ffffff'],
    );

    const plasma = createPixelPlasmaLogoTexture(lang);
    cachedTextures = {
      biomes: [greenBrown, turquoiseWhite, yellowPink],
      barkMap: createPixelBarkTexture(),
      leavesMap: createPixelLeavesTexture(),
      waterMap: createPixelWaterTexture(),
      waterfallMap: createPixelWaterfallTexture(),
      bubbleMap: createPixelBubbleTexture(),
      plasmaLogoCanvas: plasma.canvas,
      plasmaLogoMap: plasma.tex,
      plasmaLogoLang: lang,
      plasmaLogoHoliday: isHolidayMode(),
      benchCrowdMap: createPixelBenchCrowdTexture(),
    };
  } else if (
    cachedTextures.plasmaLogoLang !== lang ||
    cachedTextures.plasmaLogoHoliday !== isHolidayMode()
  ) {
    updatePixelPlasmaLogoLanguage(lang);
  }
  return cachedTextures;
}

function buildTrackClearancePoints(cfg: TrackConfig): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  const count = 180;
  for (let i = 0; i < count; i++) {
    const s = (i / count) * cfg.length;
    pts.push(sampleTrack(cfg, s).pos);
  }
  return pts;
}

function isClearOfTrackXZ(
  pos: THREE.Vector3,
  trackPts: THREE.Vector3[],
  minDistXZ: number,
): boolean {
  const minSq = minDistXZ * minDistXZ;
  for (let i = 0; i < trackPts.length; i++) {
    const dx = pos.x - trackPts[i].x;
    const dz = pos.z - trackPts[i].z;
    if (dx * dx + dz * dz < minSq) {
      return false;
    }
  }
  return true;
}

function signedLoopDist(s: number, target: number, length: number): number {
  let d = ((s - target) % length + length) % length;
  if (d > length * 0.5) d -= length;
  return d;
}

/**
 * Picks biome index (0 = Green-Brown, 1 = Turquoise-White, 2 = Yellow-Pink)
 * based on track progress so all three biomes form vivid, recognizable clusters
 * around the loop AND are all visible from the Start/Finish valley!
 */
function pickBiomeIndex(s: number, side: number, cfgLen: number, rand: () => number): 0 | 1 | 2 {
  const norm = (((s % cfgLen) + cfgLen) % cfgLen) / cfgLen;
  // Create rich biome zones with occasional neighbor accents so the valley feels alive
  if (rand() < 0.16) {
    return Math.floor(rand() * 3) as 0 | 1 | 2;
  }
  // Around Start/Finish, alternate across sides/stretches so players immediately see
  // green-brown, turquoise-white, and yellow-pink hills & trees!
  if (norm < 0.12 || norm > 0.92) {
    if (norm > 0.92) return side < 0 ? 0 : 2;
    return side < 0 ? 0 : 1;
  }
  if (norm < 0.38) return 0; // Green-brown meadow & river
  if (norm < 0.68) return 1; // Turquoise-white crystal valley & river
  return 2; // Yellow-pink sakura/sunset valley & river
}

/**
 * Constructs the full "Pixel Valley" (Пиксельная Долина) mega level-design environment:
 * 1. Dense cubic/voxel valley with pixelated grass textures, stepped cubic hills,
 *    and cubic trees in 3 vibrant palettes: Green-Brown, Turquoise-White, Yellow-Pink.
 * 2. Air Zones: cubic/voxel river running beneath all aerial rings with stepped voxel
 *    riverbanks and rising/floating pixel bubble particles.
 * 3. Start/Finish Zone: big rows of spectator benches/grandstands flanking the track road
 *    and large glowing plasma screens displaying «НЕБЕСНЫЙ ФОРСАЖ» / "FLYING FORMULA".
 */
export function buildPixelValleyScenery(
  layout: TrackLayout,
  trackGroup: THREE.Group,
): PixelValleyBuildResult {
  const cfg = layout.config;
  const halfW = cfg.roadWidth * 0.5;
  const rand = mulberry32(4242);
  const tex = getPixelTextures();
  const trackPts = buildTrackClearancePoints(cfg);
  const animated: AnimatedSceneryItem[] = [];

  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  // =========================================================================
  // 1. CUBIC VALLEY TERRAIN, STEPPED CUBIC HILLS & CUBIC TREES (3 BIOMES)
  // =========================================================================
  interface VoxelBlock {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    rotY: number;
    biome: 0 | 1 | 2;
  }

  interface TreeTrunk {
    x: number;
    y: number;
    z: number;
    w: number;
    h: number;
    rotY: number;
    colorHex: number;
  }

  interface TreeFoliage {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    rotY: number;
    colorHex: number;
  }

  const terrainBlocks: [VoxelBlock[], VoxelBlock[], VoxelBlock[]] = [[], [], []];
  const treeTrunks: TreeTrunk[] = [];
  const treeFoliage: TreeFoliage[] = [];

  // Biome tree palettes: [trunkColors, canopyColors]
  const treePalettes: Record<0 | 1 | 2, { trunks: number[]; leaves: number[] }> = {
    0: {
      // Green-brown
      trunks: [0x8b5630, 0x704222, 0x9c6338],
      leaves: [0x42d458, 0x2eb846, 0x67e86b, 0x35c962],
    },
    1: {
      // Turquoise-white
      trunks: [0xe6f7ff, 0xcceeff, 0xffffff],
      leaves: [0x2df0e3, 0x1fd1d6, 0x7afff5, 0x45e6f5],
    },
    2: {
      // Yellow-pink
      trunks: [0xf7c948, 0xffb833, 0xffe066],
      leaves: [0xff6db5, 0xff8ec7, 0xff4fa0, 0xffd954],
    },
  };

  const addCubicTree = (
    x: number,
    groundY: number,
    z: number,
    rotY: number,
    biome: 0 | 1 | 2,
    scale = 1,
  ) => {
    const pal = treePalettes[biome];
    const trunkColor = pal.trunks[Math.floor(rand() * pal.trunks.length)];
    const leafColor = pal.leaves[Math.floor(rand() * pal.leaves.length)];
    const topLeafColor = pal.leaves[Math.floor(rand() * pal.leaves.length)];

    const trunkW = (1.5 + rand() * 0.7) * scale;
    const trunkH = (5.5 + rand() * 4.5) * scale;

    treeTrunks.push({
      x,
      y: groundY + trunkH * 0.5,
      z,
      w: trunkW,
      h: trunkH,
      rotY,
      colorHex: trunkColor,
    });

    // Stepped 3-tier voxel tree crown
    const baseCanopyW = (5.2 + rand() * 2.4) * scale;
    const tier1H = (2.6 + rand() * 1.0) * scale;
    const tier2H = (2.2 + rand() * 0.9) * scale;
    const tier3H = (1.6 + rand() * 0.7) * scale;

    const y1 = groundY + trunkH + tier1H * 0.35;
    treeFoliage.push({
      x,
      y: y1,
      z,
      sx: baseCanopyW,
      sy: tier1H,
      sz: baseCanopyW,
      rotY,
      colorHex: leafColor,
    });

    const y2 = y1 + tier1H * 0.5 + tier2H * 0.45;
    treeFoliage.push({
      x,
      y: y2,
      z,
      sx: baseCanopyW * 0.72,
      sy: tier2H,
      sz: baseCanopyW * 0.72,
      rotY,
      colorHex: leafColor,
    });

    const y3 = y2 + tier2H * 0.5 + tier3H * 0.45;
    treeFoliage.push({
      x,
      y: y3,
      z,
      sx: baseCanopyW * 0.42,
      sy: tier3H,
      sz: baseCanopyW * 0.42,
      rotY,
      colorHex: topLeafColor,
    });
  };

  const addSteppedCubicHill = (
    x: number,
    baseY: number,
    z: number,
    baseW: number,
    baseD: number,
    tiers: number,
    rotY: number,
    biome: 0 | 1 | 2,
    withTree: boolean,
  ) => {
    let curY = baseY;
    let curW = baseW;
    let curD = baseD;
    for (let t = 0; t < tiers; t++) {
      const tierH = t === 0 ? 16 + rand() * 8 : 5.5 + rand() * 4.5;
      terrainBlocks[biome].push({
        x,
        y: curY + tierH * 0.5,
        z,
        sx: curW,
        sy: tierH,
        sz: curD,
        rotY,
        biome,
      });
      curY += tierH;
      curW *= 0.72;
      curD *= 0.72;
    }

    if (withTree && curW > 4.5) {
      addCubicTree(x, curY, z, rotY, biome, 0.9 + rand() * 0.45);
    }
  };

  // Sample densely along every road segment to build the cubic valley floor,
  // stepped cubic hills, and cubic trees flanking both sides of the track road.
  for (const seg of layout.roadSegments) {
    const segLen = seg.endS - seg.startS;
    const stepS = 20;
    const steps = Math.floor(segLen / stepS);

    for (let i = 0; i <= steps; i++) {
      const s = seg.startS + i * stepS;
      const sample = sampleTrack(cfg, s);
      const distFromStart = Math.abs(signedLoopDist(s, 0, cfg.length));
      const inGrandstandZone = distFromStart < 138;
      const trackYaw = Math.atan2(sample.tangent.x, sample.tangent.z);

      for (const side of [-1, 1]) {
        const biome = pickBiomeIndex(s, side, cfg.length, rand);

        // A. Roadside cubic grass meadow shelf (flat voxel ground blocks flanking road)
        if (!inGrandstandZone) {
          const shelfLat = halfW + 14.5;
          const shelfPos = sample.pos.clone().addScaledVector(sample.right, side * shelfLat);
          if (isClearOfTrackXZ(shelfPos, trackPts, halfW + 6)) {
            const shelfH = 18;
            const topY = sample.pos.y - 1.2 + (rand() - 0.5) * 1.4;
            terrainBlocks[biome].push({
              x: shelfPos.x,
              y: topY - shelfH * 0.5,
              z: shelfPos.z,
              sx: 20,
              sy: shelfH,
              sz: stepS + 3,
              rotY: trackYaw,
              biome,
            });

            // Plant roadside cubic trees & pixel bushes right on the grass shelf
            if (rand() < 0.78) {
              const treeLat = halfW + 10.5 + rand() * 9;
              const treePos = sample.pos.clone().addScaledVector(sample.right, side * treeLat);
              if (isClearOfTrackXZ(treePos, trackPts, halfW + 7.5)) {
                addCubicTree(
                  treePos.x,
                  topY,
                  treePos.z,
                  trackYaw + (rand() < 0.5 ? 0 : Math.PI * 0.25),
                  biome,
                  0.85 + rand() * 0.45,
                );
              }
            }
          }
        } else {
          // Under & behind the Start/Finish grandstands: wide flat cubic valley terrace
          const terraceLat = halfW + 24;
          const terracePos = sample.pos.clone().addScaledVector(sample.right, side * terraceLat);
          if (isClearOfTrackXZ(terracePos, trackPts, halfW + 10)) {
            const h = 18;
            const topY = sample.pos.y - 1.4;
            terrainBlocks[biome].push({
              x: terracePos.x,
              y: topY - h * 0.5,
              z: terracePos.z,
              sx: 36,
              sy: h,
              sz: stepS + 4,
              rotY: trackYaw,
              biome,
            });
          }
        }

        // B. Mid-distance stepped cubic hills (rising vibrantly alongside the track!)
        const midLat = inGrandstandZone
          ? halfW + 52 + rand() * 18
          : halfW + 30 + rand() * 18;
        const midPos = sample.pos.clone().addScaledVector(sample.right, side * midLat);
        if (isClearOfTrackXZ(midPos, trackPts, halfW + 18)) {
          const w = 18 + rand() * 14;
          const d = 18 + rand() * 14;
          const tiers = 2 + Math.floor(rand() * 2); // 2..3 stepped voxel tiers
          const baseY = sample.pos.y - 16;
          addSteppedCubicHill(
            midPos.x,
            baseY,
            midPos.z,
            w,
            d,
            tiers,
            trackYaw,
            biome,
            rand() < 0.82,
          );
        }

        // C. Far towering cubic valley mountains framing the horizon
        if (i % 2 === 0 || rand() < 0.55) {
          const farBiome = pickBiomeIndex(s + 140, -side, cfg.length, rand);
          const farLat = halfW + 68 + rand() * 44;
          const farPos = sample.pos.clone().addScaledVector(sample.right, side * farLat);
          if (isClearOfTrackXZ(farPos, trackPts, halfW + 26)) {
            const w = 26 + rand() * 20;
            const d = 26 + rand() * 20;
            const tiers = 3 + Math.floor(rand() * 2); // 3..4 stepped voxel tiers
            const baseY = sample.pos.y - 20;
            addSteppedCubicHill(
              farPos.x,
              baseY,
              farPos.z,
              w,
              d,
              tiers,
              trackYaw,
              farBiome,
              rand() < 0.72,
            );
          }
        }
      }
    }
  }

  // =========================================================================
  // 1B. RICH ENVIRONMENT BACKGROUND: PIXELATED HILLS & PIXELATED VALLEY FLOOR
  // =========================================================================
  const centroid = new THREE.Vector3();
  for (const p of trackPts) centroid.add(p);
  centroid.divideScalar(Math.max(1, trackPts.length));

  // Wide pixelated meadow floor below the valley to hide any void under distant hills
  const valleyFloorTex = tex.biomes[0].topMap.clone();
  valleyFloorTex.needsUpdate = true;
  valleyFloorTex.wrapS = THREE.RepeatWrapping;
  valleyFloorTex.wrapT = THREE.RepeatWrapping;
  valleyFloorTex.repeat.set(68, 68);
  const valleyFloorMat = new THREE.MeshStandardMaterial({
    map: valleyFloorTex,
    color: 0x6ec97a,
    roughness: 0.88,
    metalness: 0.04,
  });
  const valleyFloorGeo = new THREE.PlaneGeometry(1900, 1900);
  valleyFloorGeo.rotateX(-Math.PI / 2);
  const valleyFloor = new THREE.Mesh(valleyFloorGeo, valleyFloorMat);
  valleyFloor.position.set(centroid.x, -34, centroid.z);
  trackGroup.add(valleyFloor);

  // Panoramic 360-degree ring of monumental stepped pixelated hills across all 3 biomes
  const bgHillCount = 115;
  for (let i = 0; i < bgHillCount; i++) {
    const ang = (i / bgHillCount) * Math.PI * 2 + (rand() - 0.5) * 0.08;
    const ringTier = i % 3;
    const radius = ringTier === 0 ? 250 + rand() * 110 : ringTier === 1 ? 370 + rand() * 120 : 500 + rand() * 140;
    const hx = centroid.x + Math.cos(ang) * radius;
    const hz = centroid.z + Math.sin(ang) * radius;
    const hPos = new THREE.Vector3(hx, 0, hz);
    if (!isClearOfTrackXZ(hPos, trackPts, halfW + 52)) continue;

    const biome = (i % 3) as 0 | 1 | 2;
    const baseW = (44 + rand() * 36) * (ringTier === 2 ? 1.35 : 1.0);
    const baseD = (44 + rand() * 36) * (ringTier === 2 ? 1.35 : 1.0);
    const tiers = 3 + Math.floor(rand() * 3); // 3..5 stepped pixelated hill tiers
    const baseY = -36;
    const yaw = Math.floor(rand() * 4) * (Math.PI * 0.5);
    addSteppedCubicHill(hx, baseY, hz, baseW, baseD, tiers, yaw, biome, rand() < 0.7);
  }

  // =========================================================================
  // 1C. UNDER-ROAD CUBIC WOODEN PILLARS ON LEFT & RIGHT EDGES OF THE ROAD
  // =========================================================================
  interface WoodPillarEntry {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    rotY: number;
    colorHex: number;
  }

  const woodPillars: WoodPillarEntry[] = [];
  const woodCaps: WoodPillarEntry[] = [];
  const woodCrossBeams: WoodPillarEntry[] = [];
  const woodShades = [0x8b5630, 0x7a4a28, 0x996138, 0x6e4021];
  const pillarFloorY = -44;

  for (const seg of layout.roadSegments) {
    const segLen = seg.endS - seg.startS;
    const stepS = 24;
    const count = Math.max(2, Math.floor((segLen - 10) / stepS));
    for (let i = 0; i <= count; i++) {
      const s = seg.startS + 5 + (count > 0 ? (i / count) * (segLen - 10) : 0);
      const sample = sampleTrack(cfg, s);
      const trackYaw = Math.atan2(sample.tangent.x, sample.tangent.z);
      const topY = sample.pos.y - 0.36;
      const pHeight = Math.max(24, topY - pillarFloorY);

      // Horizontal cubic wooden cross-beam connecting left & right edge pillars under the road
      woodCrossBeams.push({
        x: sample.pos.x,
        y: topY - 1.25,
        z: sample.pos.z,
        sx: cfg.roadWidth - 0.6,
        sy: 1.5,
        sz: 1.85,
        rotY: trackYaw,
        colorHex: 0x6b3e1f,
      });

      for (const side of [-1, 1]) {
        const edgePos = sample.pos.clone().addScaledVector(sample.right, side * (halfW - 1.15));
        const shade = woodShades[(i + (side > 0 ? 1 : 0)) % woodShades.length];

        // Main chunky cubic wooden pillar shaft descending from road edge
        woodPillars.push({
          x: edgePos.x,
          y: topY - pHeight * 0.5,
          z: edgePos.z,
          sx: 2.35,
          sy: pHeight,
          sz: 2.35,
          rotY: trackYaw,
          colorHex: shade,
        });

        // Wider cubic wooden capital block directly under the road edge
        woodCaps.push({
          x: edgePos.x,
          y: topY - 0.95,
          z: edgePos.z,
          sx: 3.25,
          sy: 1.9,
          sz: 3.25,
          rotY: trackYaw,
          colorHex: 0x5c3419,
        });
      }
    }
  }

  if (woodPillars.length > 0) {
    const pillarBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    const woodPillarMat = new THREE.MeshStandardMaterial({
      map: tex.barkMap,
      roughness: 0.84,
      metalness: 0.05,
    });
    const allWoodPieces = [...woodPillars, ...woodCaps, ...woodCrossBeams];
    const woodMesh = new THREE.InstancedMesh(pillarBoxGeo, woodPillarMat, allWoodPieces.length);
    for (let i = 0; i < allWoodPieces.length; i++) {
      const w = allWoodPieces[i];
      dummy.position.set(w.x, w.y, w.z);
      dummy.rotation.set(0, w.rotY, 0);
      dummy.scale.set(w.sx, w.sy, w.sz);
      dummy.updateMatrix();
      woodMesh.setMatrixAt(i, dummy.matrix);
      woodMesh.setColorAt(i, colorTmp.setHex(w.colorHex));
    }
    woodMesh.instanceMatrix.needsUpdate = true;
    if (woodMesh.instanceColor) woodMesh.instanceColor.needsUpdate = true;
    trackGroup.add(woodMesh);
  }

  // =========================================================================
  // 2. AIR ZONES: CUBIC RIVER BELOW THE RINGS + STEPPED VOXEL RIVERBANKS
  //    + RISING PIXEL BUBBLE PARTICLES
  // =========================================================================
  interface RiverBlock {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    rotY: number;
    tintHex: number;
  }

  interface BubbleEntry {
    x: number;
    baseY: number;
    z: number;
    riseHeight: number;
    speed: number;
    phase: number;
    size: number;
    driftAmp: number;
    colorHex: number;
  }

  const riverBlocks: RiverBlock[] = [];
  const foamBlocks: RiverBlock[] = [];
  const bubbles: BubbleEntry[] = [];

  const waterTints = [0xffffff, 0xd8fbff, 0x99f3ff, 0xe8ffff];
  const bubbleColors = [0xffffff, 0x7ef7ff, 0x3be8ff, 0xc7fcff, 0x8cffdf];

  for (const zone of layout.airZones) {
    const zoneLen = zone.endS - zone.startS;
    const stepS = 14;
    const steps = Math.floor(zoneLen / stepS);

    for (let i = 0; i <= steps; i++) {
      const s = zone.startS + i * stepS;
      const sample = sampleTrack(cfg, s);
      const trackYaw = Math.atan2(sample.tangent.x, sample.tangent.z);
      const riverSurfaceY = sample.pos.y - 16.5;

      // 3 parallel cubic water lanes forming a wide, shimmering voxel river below the rings
      const riverSlots = [-15, 0, 15];
      for (const lat of riverSlots) {
        const wPos = sample.pos.clone().addScaledVector(sample.right, lat);
        const blockH = 8;
        const stepOffset = lat === 0 ? 0 : 0.45;
        riverBlocks.push({
          x: wPos.x,
          y: riverSurfaceY - blockH * 0.5 + stepOffset,
          z: wPos.z,
          sx: 15.6,
          sy: blockH,
          sz: stepS + 3.2,
          rotY: trackYaw,
          tintHex: waterTints[Math.floor(rand() * waterTints.length)],
        });
      }

      // Crisp pixel foam cubes hugging both edges of the cubic river
      for (const side of [-1, 1]) {
        if (rand() < 0.72) {
          const foamPos = sample.pos.clone().addScaledVector(sample.right, side * (22.5 + (rand() - 0.5) * 2.5));
          foamBlocks.push({
            x: foamPos.x,
            y: riverSurfaceY + 0.55,
            z: foamPos.z,
            sx: 2.2 + rand() * 1.8,
            sy: 1.1,
            sz: 3.5 + rand() * 3.5,
            rotY: trackYaw,
            tintHex: 0xe8feff,
          });
        }

        // Stepped cubic riverbanks & valley canyon hills flanking the air-zone river
        const biome = pickBiomeIndex(s, side, cfg.length, rand);
        const bankPos = sample.pos.clone().addScaledVector(sample.right, side * 34);
        if (isClearOfTrackXZ(bankPos, trackPts, halfW + 11)) {
          const bankH = 16;
          const bankTopY = riverSurfaceY + 5.5 + (rand() - 0.5) * 2.2;
          terrainBlocks[biome].push({
            x: bankPos.x,
            y: bankTopY - bankH * 0.5,
            z: bankPos.z,
            sx: 22,
            sy: bankH,
            sz: stepS + 4,
            rotY: trackYaw,
            biome,
          });

          if (rand() < 0.65) {
            addCubicTree(
              bankPos.x,
              bankTopY,
              bankPos.z,
              trackYaw,
              biome,
              0.85 + rand() * 0.4,
            );
          }
        }

        // Outer valley cliff hills framing the river canyon
        if (i % 2 === 0) {
          const cliffPos = sample.pos.clone().addScaledVector(sample.right, side * (58 + rand() * 18));
          if (isClearOfTrackXZ(cliffPos, trackPts, halfW + 22)) {
            addSteppedCubicHill(
              cliffPos.x,
              riverSurfaceY - 4,
              cliffPos.z,
              24 + rand() * 14,
              24 + rand() * 14,
              3,
              trackYaw,
              biome,
              rand() < 0.7,
            );
          }
        }
      }

      // Spawn rising pixel bubble particles above the cubic river (below & around the rings!)
      const bubblesPerStep = 6;
      for (let b = 0; b < bubblesPerStep; b++) {
        const bLat = (rand() - 0.5) * 38;
        const bPos = sample.pos.clone().addScaledVector(sample.right, bLat);
        bubbles.push({
          x: bPos.x + (rand() - 0.5) * 6,
          baseY: riverSurfaceY + 0.8,
          z: bPos.z + (rand() - 0.5) * 6,
          riseHeight: 16 + rand() * 14,
          speed: 2.8 + rand() * 3.4,
          phase: rand() * 100,
          size: 0.62 + rand() * 0.98,
          driftAmp: 0.7 + rand() * 1.1,
          colorHex: bubbleColors[Math.floor(rand() * bubbleColors.length)],
        });
      }
    }
  }

  // Instantiate the 3 biome terrain InstancedMeshes (6-face grass block materials!)
  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  for (let bIdx = 0; bIdx < 3; bIdx++) {
    const blocks = terrainBlocks[bIdx];
    if (blocks.length === 0) continue;

    const bt = tex.biomes[bIdx];
    const sideMat = new THREE.MeshStandardMaterial({
      map: bt.sideMap,
      roughness: 0.72,
      metalness: 0.05,
    });
    const topMat = new THREE.MeshStandardMaterial({
      map: bt.topMap,
      roughness: 0.68,
      metalness: 0.05,
    });
    const botMat = new THREE.MeshStandardMaterial({
      map: bt.bottomMap,
      roughness: 0.85,
      metalness: 0.05,
    });

    // BoxGeometry face order: +x, -x, +y (top), -y (bottom), +z, -z
    const mats = [sideMat, sideMat, topMat, botMat, sideMat, sideMat];
    const mesh = new THREE.InstancedMesh(unitBoxGeo, mats, blocks.length);

    for (let i = 0; i < blocks.length; i++) {
      const blk = blocks[i];
      dummy.position.set(blk.x, blk.y, blk.z);
      dummy.rotation.set(0, blk.rotY, 0);
      dummy.scale.set(blk.sx, blk.sy, blk.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    trackGroup.add(mesh);
  }

  // Instantiate all cubic tree trunks (1 draw call!)
  if (treeTrunks.length > 0) {
    const trunkMat = new THREE.MeshStandardMaterial({
      map: tex.barkMap,
      roughness: 0.82,
      metalness: 0.05,
    });
    const trunkMesh = new THREE.InstancedMesh(unitBoxGeo, trunkMat, treeTrunks.length);
    for (let i = 0; i < treeTrunks.length; i++) {
      const t = treeTrunks[i];
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.rotY, 0);
      dummy.scale.set(t.w, t.h, t.w);
      dummy.updateMatrix();
      trunkMesh.setMatrixAt(i, dummy.matrix);
      trunkMesh.setColorAt(i, colorTmp.setHex(t.colorHex));
    }
    trunkMesh.instanceMatrix.needsUpdate = true;
    if (trunkMesh.instanceColor) trunkMesh.instanceColor.needsUpdate = true;
    trackGroup.add(trunkMesh);
  }

  // Instantiate all cubic tree canopies (1 draw call!)
  if (treeFoliage.length > 0) {
    const leavesMat = new THREE.MeshStandardMaterial({
      map: tex.leavesMap,
      roughness: 0.65,
      metalness: 0.04,
    });
    const leavesMesh = new THREE.InstancedMesh(unitBoxGeo, leavesMat, treeFoliage.length);
    for (let i = 0; i < treeFoliage.length; i++) {
      const f = treeFoliage[i];
      dummy.position.set(f.x, f.y, f.z);
      dummy.rotation.set(0, f.rotY, 0);
      dummy.scale.set(f.sx, f.sy, f.sz);
      dummy.updateMatrix();
      leavesMesh.setMatrixAt(i, dummy.matrix);
      leavesMesh.setColorAt(i, colorTmp.setHex(f.colorHex));
    }
    leavesMesh.instanceMatrix.needsUpdate = true;
    if (leavesMesh.instanceColor) leavesMesh.instanceColor.needsUpdate = true;
    trackGroup.add(leavesMesh);
  }

  // Instantiate cubic river water blocks
  if (riverBlocks.length > 0) {
    const waterMat = new THREE.MeshStandardMaterial({
      map: tex.waterMap,
      emissive: new THREE.Color(0x0c7db8),
      emissiveIntensity: 0.42,
      roughness: 0.22,
      metalness: 0.18,
    });
    const riverMesh = new THREE.InstancedMesh(unitBoxGeo, waterMat, riverBlocks.length);
    for (let i = 0; i < riverBlocks.length; i++) {
      const rb = riverBlocks[i];
      dummy.position.set(rb.x, rb.y, rb.z);
      dummy.rotation.set(0, rb.rotY, 0);
      dummy.scale.set(rb.sx, rb.sy, rb.sz);
      dummy.updateMatrix();
      riverMesh.setMatrixAt(i, dummy.matrix);
      riverMesh.setColorAt(i, colorTmp.setHex(rb.tintHex));
    }
    riverMesh.instanceMatrix.needsUpdate = true;
    if (riverMesh.instanceColor) riverMesh.instanceColor.needsUpdate = true;
    trackGroup.add(riverMesh);
  }

  // Instantiate river foam cubes
  if (foamBlocks.length > 0) {
    const foamMat = new THREE.MeshStandardMaterial({
      color: 0xe6fdff,
      emissive: 0x6ef2ff,
      emissiveIntensity: 0.45,
      roughness: 0.4,
    });
    const foamMesh = new THREE.InstancedMesh(unitBoxGeo, foamMat, foamBlocks.length);
    for (let i = 0; i < foamBlocks.length; i++) {
      const fb = foamBlocks[i];
      dummy.position.set(fb.x, fb.y, fb.z);
      dummy.rotation.set(0, fb.rotY, 0);
      dummy.scale.set(fb.sx, fb.sy, fb.sz);
      dummy.updateMatrix();
      foamMesh.setMatrixAt(i, dummy.matrix);
    }
    foamMesh.instanceMatrix.needsUpdate = true;
    trackGroup.add(foamMesh);
  }

  // Instantiate animated rising pixel bubble cubes above the cubic river
  let bubbleMesh: THREE.InstancedMesh | null = null;
  if (bubbles.length > 0) {
    const bubbleMat = new THREE.MeshStandardMaterial({
      map: tex.bubbleMap,
      emissiveMap: tex.bubbleMap,
      emissive: new THREE.Color(0x9ef9ff),
      emissiveIntensity: 0.58,
      roughness: 0.15,
      metalness: 0.1,
    });
    bubbleMesh = new THREE.InstancedMesh(unitBoxGeo, bubbleMat, bubbles.length);
    bubbleMesh.frustumCulled = false;
    for (let i = 0; i < bubbles.length; i++) {
      const b = bubbles[i];
      dummy.position.set(b.x, b.baseY + (b.phase % b.riseHeight), b.z);
      dummy.rotation.set(0, b.phase * 0.5, 0);
      dummy.scale.set(b.size, b.size, b.size);
      dummy.updateMatrix();
      bubbleMesh.setMatrixAt(i, dummy.matrix);
      bubbleMesh.setColorAt(i, colorTmp.setHex(b.colorHex));
    }
    bubbleMesh.instanceMatrix.needsUpdate = true;
    if (bubbleMesh.instanceColor) bubbleMesh.instanceColor.needsUpdate = true;
    trackGroup.add(bubbleMesh);
  }

  // =========================================================================
  // 2B. PIXEL WATERFALLS UNDER ROAD EDGES BEFORE & AFTER AIR ZONES
  // =========================================================================
  const pixelWaterfallMat = new THREE.MeshStandardMaterial({
    map: tex.waterfallMap,
    emissiveMap: tex.waterfallMap,
    emissive: new THREE.Color(0x52e8ff),
    emissiveIntensity: 0.45,
    roughness: 0.24,
    metalness: 0.12,
  });
  const pixelEdgeFoamMat = new THREE.MeshStandardMaterial({
    color: 0xeaffff,
    emissive: 0x7ef7ff,
    emissiveIntensity: 0.5,
    roughness: 0.38,
  });
  const pixelEdgeRockMat = new THREE.MeshStandardMaterial({
    map: tex.biomes[0].bottomMap,
    roughness: 0.85,
    metalness: 0.05,
  });

  const wfTotalW = cfg.roadWidth + 2.8;
  const wfDropH = 26;
  const wfColCount = 7;
  const wfColW = wfTotalW / wfColCount;
  const wfBackGeo = new THREE.BoxGeometry(wfTotalW + 1.2, wfDropH, 6.4);
  const wfColGeo = new THREE.BoxGeometry(wfColW + 0.12, wfDropH, 1.35);
  const wfLipFoamGeo = new THREE.BoxGeometry(wfColW * 0.92, 1.05, 1.65);
  const wfSplashCubeGeo = new THREE.BoxGeometry(2.6, 1.8, 2.6);

  for (const zone of layout.airZones) {
    const edgeSpecs: Array<{ s: number; dir: number }> = [
      { s: zone.startS, dir: 1 },
      { s: zone.endS, dir: -1 },
    ];
    for (const edge of edgeSpecs) {
      const sample = sampleTrack(cfg, edge.s);
      const wfGroup = new THREE.Group();
      wfGroup.position.copy(sample.pos);
      wfGroup.lookAt(sample.pos.clone().addScaledVector(sample.tangent, edge.dir));

      // Solid voxel backing cliff tucked behind the waterfall under the road slab
      const backing = new THREE.Mesh(wfBackGeo, pixelEdgeRockMat);
      backing.position.set(0, -0.35 - wfDropH * 0.5, -3.7);
      wfGroup.add(backing);

      // 7 chunky staggered pixel waterfall columns cascading straight down into the cubic river
      for (let c = 0; c < wfColCount; c++) {
        const cx = (c - (wfColCount - 1) * 0.5) * wfColW;
        const zStagger = (c % 2 === 0 ? 0.35 : -0.05) + (c === 3 ? 0.25 : 0);

        const col = new THREE.Mesh(wfColGeo, pixelWaterfallMat);
        col.position.set(cx, -0.35 - wfDropH * 0.5, zStagger);
        wfGroup.add(col);

        // Chunky pixel foam lip right under the road edge where water spills over
        const lipFoam = new THREE.Mesh(wfLipFoamGeo, pixelEdgeFoamMat);
        lipFoam.position.set(cx, -0.78, zStagger + 0.45);
        wfGroup.add(lipFoam);

        // Billowing voxel splash foam cubes at the cubic river surface (y = -16.5)
        const splash = new THREE.Mesh(wfSplashCubeGeo, pixelEdgeFoamMat);
        const splashScale = 0.85 + (c % 3) * 0.24;
        splash.scale.set(splashScale, splashScale * 0.85, splashScale);
        splash.position.set(cx, -16.1, zStagger + 1.15 + (c % 2) * 0.65);
        wfGroup.add(splash);
      }

      trackGroup.add(wfGroup);
    }
  }

  // =========================================================================
  // 3. START / FINISH ZONE: BIG ROW OF SPECTATOR BENCHES / GRANDSTANDS
  //    AND LARGE PLASMA SCREENS SHOWING «НЕБЕСНЫЙ ФОРСАЖ» / "FLYING FORMULA"
  // =========================================================================
  const standStructMat = new THREE.MeshStandardMaterial({
    color: 0x22335c,
    metalness: 0.35,
    roughness: 0.52,
  });
  const benchMat = new THREE.MeshStandardMaterial({
    map: tex.benchCrowdMap,
    emissiveMap: tex.benchCrowdMap,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.55,
    roughness: 0.5,
    metalness: 0.15,
  });
  const greenTrimMat = new THREE.MeshStandardMaterial({
    color: 0x42ff9e,
    emissive: 0x42ff9e,
    emissiveIntensity: 1.05,
    roughness: 0.25,
  });
  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: 0xffd147,
    emissive: 0xffb830,
    emissiveIntensity: 1.05,
    roughness: 0.25,
  });
  const pinkTrimMat = new THREE.MeshStandardMaterial({
    color: 0xff75c3,
    emissive: 0xff52b0,
    emissiveIntensity: 1.05,
    roughness: 0.25,
  });

  const bayLen = 28;
  const deckGeo = new THREE.BoxGeometry(15.5, 1.4, bayLen);
  const benchTierGeo = new THREE.BoxGeometry(2.5, 1.35, bayLen - 0.8);
  const backWallGeo = new THREE.BoxGeometry(1.2, 10.5, bayLen);
  const roofGeo = new THREE.BoxGeometry(16.5, 0.85, bayLen + 0.4);
  const roofStripGeo = new THREE.BoxGeometry(0.46, 0.46, bayLen + 0.2);
  const pillarSupportGeo = new THREE.BoxGeometry(1.4, 16, 1.6);

  const bayStartS = -98;
  const bayCount = 8;
  const trimMats = [greenTrimMat, goldTrimMat, pinkTrimMat];

  for (const side of [-1, 1]) {
    // In bay.lookAt(pos + tangent), local +Z = +tangent, local +Y = +up,
    // so local +X = up × tangent = -right.
    const outwardDir = -side;
    const roadDir = side;

    for (let b = 0; b < bayCount; b++) {
      const s = bayStartS + b * (bayLen + 1.2);
      if (isInAirZone(layout, s)) continue;

      const sample = sampleTrack(cfg, s);
      const bay = new THREE.Group();
      bay.position.copy(sample.pos).addScaledVector(sample.right, side * (halfW + 9.5));
      bay.position.y += 0.2;
      bay.lookAt(bay.position.clone().add(sample.tangent));

      const accentMat = trimMats[b % trimMats.length];

      // Solid cubic foundation pillars into the valley terrace
      const supF = new THREE.Mesh(pillarSupportGeo, standStructMat);
      supF.position.set(0, -8, bayLen * 0.36);
      const supB = new THREE.Mesh(pillarSupportGeo, standStructMat);
      supB.position.set(0, -8, -bayLen * 0.36);
      bay.add(supF, supB);

      // Base grandstand platform
      const deck = new THREE.Mesh(deckGeo, standStructMat);
      deck.position.set(0, 0.2, 0);
      bay.add(deck);

      // Glowing pixel-valley barrier along front edge facing the track road
      const frontBar = new THREE.Mesh(roofStripGeo, accentMat);
      frontBar.position.set(roadDir * 7.4, 1.25, 0);
      bay.add(frontBar);

      // 5 stepped rows of large spectator benches rising AWAY from the track road
      for (let tier = 0; tier < 5; tier++) {
        const tierMesh = new THREE.Mesh(benchTierGeo, benchMat);
        const tierX = roadDir * 5.2 + outwardDir * (tier * 2.55);
        const tierY = 1.45 + tier * 1.48;
        tierMesh.position.set(tierX, tierY, 0);
        bay.add(tierMesh);
      }

      // Back stadium wall
      const backWall = new THREE.Mesh(backWallGeo, standStructMat);
      backWall.position.set(outwardDir * 7.2, 5.8, 0);
      bay.add(backWall);

      // Chunky cantilevered roof canopy
      const roof = new THREE.Mesh(roofGeo, standStructMat);
      roof.position.set(outwardDir * 0.4, 11.4, 0);
      roof.rotation.z = outwardDir * -0.1;
      bay.add(roof);

      // Glowing canopy leading edge
      const canopyGlow = new THREE.Mesh(roofStripGeo, b % 2 === 0 ? greenTrimMat : goldTrimMat);
      canopyGlow.position.set(roadDir * 7.6, 10.6, 0);
      bay.add(canopyGlow);

      trackGroup.add(bay);
    }
  }

  // =========================================================================
  // 4. LARGE PLASMA SCREENS SHOWING «НЕБЕСНЫЙ ФОРСАЖ» / "FLYING FORMULA"
  // =========================================================================
  const screenMat = new THREE.MeshStandardMaterial({
    map: tex.plasmaLogoMap,
    emissiveMap: tex.plasmaLogoMap,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.82,
    roughness: 0.2,
    metalness: 0.1,
  });
  const screenFrameMat = new THREE.MeshStandardMaterial({
    color: 0x162447,
    metalness: 0.55,
    roughness: 0.35,
  });

  // 4A. Overhead Start/Finish Gantry Plasma Screens (front & back of s = 0 arch)
  const finSample = sampleTrack(cfg, 0);
  const archScreenGroup = new THREE.Group();
  archScreenGroup.position.copy(finSample.pos);
  archScreenGroup.lookAt(finSample.pos.clone().add(finSample.tangent));

  const archBacking = new THREE.Mesh(new THREE.BoxGeometry(22.4, 6.6, 1.5), screenFrameMat);
  archBacking.position.set(0, 17.6, 0);
  archScreenGroup.add(archBacking);

  const archFrontScreen = new THREE.Mesh(new THREE.PlaneGeometry(21.2, 5.8), screenMat);
  archFrontScreen.position.set(0, 17.6, -0.82);
  archFrontScreen.rotation.y = Math.PI;
  archScreenGroup.add(archFrontScreen);

  const archBackScreen = new THREE.Mesh(new THREE.PlaneGeometry(21.2, 5.8), screenMat);
  archBackScreen.position.set(0, 17.6, 0.82);
  archScreenGroup.add(archBackScreen);

  trackGroup.add(archScreenGroup);

  // 4B. Massive Roadside Jumbotron Plasma Screens flanking the Start/Finish grandstands
  const jumbotronS = [-48, 42, 104];
  const jumboBackingGeo = new THREE.BoxGeometry(21.2, 11.2, 1.4);
  const jumboScreenGeo = new THREE.PlaneGeometry(20.0, 10.2);
  const jumboPylonGeo = new THREE.BoxGeometry(1.6, 26, 1.6);
  const jumboTrimGeo = new THREE.BoxGeometry(21.6, 0.48, 1.6);

  for (const s of jumbotronS) {
    const sample = sampleTrack(cfg, s);
    for (const side of [-1, 1]) {
      const jumbo = new THREE.Group();
      jumbo.position.copy(sample.pos).addScaledVector(sample.right, side * (halfW + 17.5));
      jumbo.position.y += 23.0;
      jumbo.lookAt(jumbo.position.clone().add(sample.tangent));
      jumbo.rotateY(-side * 0.36);

      const pL = new THREE.Mesh(jumboPylonGeo, screenFrameMat);
      pL.position.set(-6.5, -16, 0);
      const pR = new THREE.Mesh(jumboPylonGeo, screenFrameMat);
      pR.position.set(6.5, -16, 0);
      jumbo.add(pL, pR);

      const housing = new THREE.Mesh(jumboBackingGeo, screenFrameMat);
      jumbo.add(housing);

      const topBar = new THREE.Mesh(jumboTrimGeo, greenTrimMat);
      topBar.position.y = 5.8;
      const botBar = new THREE.Mesh(jumboTrimGeo, pinkTrimMat);
      botBar.position.y = -5.8;
      jumbo.add(topBar, botBar);

      const frontFace = new THREE.Mesh(jumboScreenGeo, screenMat);
      frontFace.position.z = -0.76;
      frontFace.rotation.y = Math.PI;
      jumbo.add(frontFace);

      const backFace = new THREE.Mesh(jumboScreenGeo, screenMat);
      backFace.position.z = 0.76;
      jumbo.add(backFace);

      trackGroup.add(jumbo);
    }
  }

  // Per-frame animation updater: flows the cubic river & pixel waterfall textures & rises pixel bubbles
  const update = (dt: number, elapsed: number) => {
    tex.waterMap.offset.y = (tex.waterMap.offset.y + dt * 0.42) % 1;
    tex.waterfallMap.offset.y = (tex.waterfallMap.offset.y + dt * 0.92) % 1;

    if (bubbleMesh && bubbles.length > 0) {
      for (let i = 0; i < bubbles.length; i++) {
        const b = bubbles[i];
        const progress = ((elapsed * b.speed + b.phase) % b.riseHeight) / b.riseHeight;
        const y = b.baseY + progress * b.riseHeight;
        const swayX = Math.sin(elapsed * 1.9 + b.phase) * b.driftAmp;
        const swayZ = Math.cos(elapsed * 1.6 + b.phase * 1.3) * b.driftAmp;
        // Pop/fade smoothly at top & bottom via scale envelope
        const edgeScale = progress < 0.08
          ? progress / 0.08
          : progress > 0.9
            ? (1 - progress) / 0.1
            : 1;
        const sc = Math.max(0.05, b.size * edgeScale);

        dummy.position.set(b.x + swayX, y, b.z + swayZ);
        dummy.rotation.set(elapsed * 0.4 + b.phase, elapsed * 0.7 + b.phase, 0);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        bubbleMesh.setMatrixAt(i, dummy.matrix);
      }
      bubbleMesh.instanceMatrix.needsUpdate = true;
    }
  };

  return {
    animated,
    update,
    textures: [
      tex.biomes[0].topMap,
      tex.biomes[0].sideMap,
      tex.biomes[0].bottomMap,
      tex.biomes[1].topMap,
      tex.biomes[1].sideMap,
      tex.biomes[1].bottomMap,
      tex.biomes[2].topMap,
      tex.biomes[2].sideMap,
      tex.biomes[2].bottomMap,
      tex.barkMap,
      tex.leavesMap,
      tex.waterMap,
      tex.waterfallMap,
      tex.bubbleMap,
      tex.plasmaLogoMap,
      tex.benchCrowdMap,
    ],
  };
}
