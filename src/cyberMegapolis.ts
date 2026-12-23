import * as THREE from 'three';
import { sampleTrack, isInAirZone, type TrackLayout } from './tracks';
import { getLanguage, t } from './i18n';
import { drawPlasmaRealLogo, onLogoImageLoaded } from './logos';
import { drawPlasmaHolidayBackdrop, drawPlasmaHolidayFrame, isHolidayMode } from './holiday';
import type { LanguageCode, TrackConfig } from './types';

export interface AnimatedSceneryItem {
  obj: THREE.Object3D;
  rotSpeedY: number;
  rotSpeedX: number;
  bobAmp: number;
  baseY: number;
  phase: number;
}

export interface CyberMegapolisBuildResult {
  animated: AnimatedSceneryItem[];
  update: (dt: number, elapsed: number) => void;
  textures: THREE.Texture[];
}

interface CachedTextures {
  skyscraperMap: THREE.CanvasTexture;
  apartmentMap: THREE.CanvasTexture;
  cyberStreetMap: THREE.CanvasTexture;
  plasmaLogoCanvas: HTMLCanvasElement;
  plasmaLogoMap: THREE.CanvasTexture;
  plasmaLogoLang: LanguageCode;
  plasmaLogoHoliday: boolean;
  benchCrowdMap: THREE.CanvasTexture;
}

let cachedTextures: CachedTextures | null = null;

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

/**
 * Procedural cyberpunk skyscraper facade: dark metallic glass with glowing
 * neon window grids, floor bands, and vertical structural mullions.
 */
function createSkyscraperTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Dark glass/steel base
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#101633');
  grad.addColorStop(0.5, '#0b1026');
  grad.addColorStop(1, '#141a3a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 512);

  const rand = mulberry32(7711);
  const cols = 8;
  const rows = 28;
  const padX = 5;
  const padY = 4;
  const cellW = 256 / cols;
  const cellH = 512 / rows;

  const palette = ['#38f2ff', '#ff4db8', '#ffd166', '#7b8cff', '#48ffd1', '#ffffff'];

  for (let r = 0; r < rows; r++) {
    // Occasional bright architectural floor strip
    if (r % 7 === 0) {
      ctx.fillStyle = r % 14 === 0 ? '#2cf4ff' : '#ff3ca6';
      ctx.globalAlpha = 0.85;
      ctx.fillRect(0, r * cellH, 256, 4);
      ctx.globalAlpha = 1;
      continue;
    }
    const rowLitChance = 0.38 + rand() * 0.42;
    const rowColor = palette[Math.floor(rand() * palette.length)];
    for (let c = 0; c < cols; c++) {
      if (rand() < rowLitChance) {
        ctx.fillStyle = rand() < 0.72 ? rowColor : palette[Math.floor(rand() * palette.length)];
        ctx.globalAlpha = 0.55 + rand() * 0.45;
        ctx.fillRect(
          c * cellW + padX * 0.5,
          r * cellH + padY * 0.5,
          cellW - padX,
          cellH - padY,
        );
      } else {
        ctx.fillStyle = '#1b244a';
        ctx.globalAlpha = 0.6;
        ctx.fillRect(
          c * cellW + padX * 0.5,
          r * cellH + padY * 0.5,
          cellW - padX,
          cellH - padY,
        );
      }
    }
  }
  ctx.globalAlpha = 1;

  // Vertical metallic mullions
  ctx.fillStyle = '#070a18';
  for (let c = 0; c <= cols; c++) {
    ctx.fillRect(c * cellW - 1.5, 0, 3, 512);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Procedural futuristic tech-apartment residential facade: warm & cyan lit
 * apartment windows, horizontal balcony ledges, and glowing elevator core.
 */
function createApartmentTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#141933';
  ctx.fillRect(0, 0, 256, 512);

  const rand = mulberry32(9923);
  const rows = 24;
  const cols = 6;
  const cellW = 256 / cols;
  const cellH = 512 / rows;
  const warmPalette = ['#ffbe5c', '#ff926b', '#ffe699', '#56f0ff', '#ff6ec7'];

  for (let r = 0; r < rows; r++) {
    const y = r * cellH;
    // Concrete/metallic balcony slab
    ctx.fillStyle = '#232c52';
    ctx.fillRect(0, y + cellH - 5, 256, 5);
    // Subtle cyan neon rail along balconies
    if (r % 3 === 0) {
      ctx.fillStyle = '#2cf4ff';
      ctx.globalAlpha = 0.7;
      ctx.fillRect(0, y + cellH - 6, 256, 2);
      ctx.globalAlpha = 1;
    }

    for (let c = 0; c < cols; c++) {
      // Center vertical tech elevator shaft
      if (c === 2 && r % 2 === 0) {
        ctx.fillStyle = '#2cf4ff';
        ctx.globalAlpha = 0.85;
        ctx.fillRect(c * cellW + 10, y + 2, cellW - 20, cellH - 8);
        ctx.globalAlpha = 1;
        continue;
      }
      if (rand() < 0.62) {
        ctx.fillStyle = warmPalette[Math.floor(rand() * warmPalette.length)];
        ctx.globalAlpha = 0.65 + rand() * 0.35;
        ctx.fillRect(c * cellW + 5, y + 3, cellW - 10, cellH - 10);
      } else {
        ctx.fillStyle = '#1d2647';
        ctx.globalAlpha = 0.8;
        ctx.fillRect(c * cellW + 5, y + 3, cellW - 10, cellH - 10);
      }
    }
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Renders the high-contrast plasma billboard logo onto the given canvas
 * in the currently selected language (EN / RU / HY).
 */
function drawCyberPlasmaLogo(canvas: HTMLCanvasElement, lang: LanguageCode): void {
  const ctx = canvas.getContext('2d')!;
  const dict = t(lang);
  const holiday = isHolidayMode();

  // Deep cyber screen backdrop
  const bg = ctx.createLinearGradient(0, 0, 1024, 512);
  if (holiday) {
    bg.addColorStop(0, '#071b24');
    bg.addColorStop(0.5, '#2b0d24');
    bg.addColorStop(1, '#09221d');
  } else {
    bg.addColorStop(0, '#090d26');
    bg.addColorStop(0.5, '#1b1140');
    bg.addColorStop(1, '#091530');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 512);

  if (holiday) {
    drawPlasmaHolidayBackdrop(ctx);
  } else {
    // Radial neon glow behind emblem
    const rad = ctx.createRadialGradient(512, 240, 20, 512, 240, 420);
    rad.addColorStop(0, 'rgba(255, 60, 166, 0.38)');
    rad.addColorStop(0.55, 'rgba(44, 244, 255, 0.16)');
    rad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, 1024, 512);
  }

  // Subtle plasma scanlines
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  for (let y = 0; y < 512; y += 6) {
    ctx.fillRect(0, y, 1024, 2);
  }

  if (!holiday) {
    // Outer glowing neon frame
    ctx.strokeStyle = '#2cf4ff';
    ctx.lineWidth = 10;
    ctx.strokeRect(18, 18, 988, 476);

    ctx.strokeStyle = '#ff3ca6';
    ctx.lineWidth = 4;
    ctx.strokeRect(34, 34, 956, 444);
  }

  // Real localized game logotype (EN / RU / HY)
  drawPlasmaRealLogo(ctx, lang, '#2cf4ff', dict.gameTitleUpper);

  // Bottom localized track banner strip
  ctx.shadowBlur = 0;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = holiday ? 'rgba(225, 29, 72, 0.34)' : 'rgba(255, 60, 166, 0.25)';
  ctx.fillRect(192, 392, 640, 52);
  ctx.strokeStyle = '#ffd147';
  ctx.lineWidth = holiday ? 3 : 2;
  ctx.strokeRect(192, 392, 640, 52);

  ctx.font = '700 26px "ChakraTech", "DejaVu Sans", "Liberation Sans", sans-serif';
  ctx.fillStyle = holiday ? '#fff6d6' : '#ffd147';
  ctx.fillText(`${dict.tracks.cyber.name.toUpperCase()}  •  ${dict.plasmaGrandPrix}`, 512, 420, 610);

  if (holiday) {
    drawPlasmaHolidayFrame(ctx);
  }
}

function createPlasmaLogoTexture(lang: LanguageCode): { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture } {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  drawCyberPlasmaLogo(canvas, lang);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  onLogoImageLoaded((loadedLang) => {
    if (cachedTextures && cachedTextures.plasmaLogoLang === loadedLang) {
      drawCyberPlasmaLogo(cachedTextures.plasmaLogoCanvas, loadedLang);
      cachedTextures.plasmaLogoMap.needsUpdate = true;
    }
  });

  return { canvas, tex };
}

export function updateCyberPlasmaLogoLanguage(lang: LanguageCode): void {
  const holiday = isHolidayMode();
  if (
    !cachedTextures ||
    (cachedTextures.plasmaLogoLang === lang && cachedTextures.plasmaLogoHoliday === holiday)
  ) {
    return;
  }
  drawCyberPlasmaLogo(cachedTextures.plasmaLogoCanvas, lang);
  cachedTextures.plasmaLogoLang = lang;
  cachedTextures.plasmaLogoHoliday = holiday;
  cachedTextures.plasmaLogoMap.needsUpdate = true;
}

/**
 * Spectator grandstand tiered bench surface texture with glowing crowd lights
 * and bright seat rows.
 */
function createBenchCrowdTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1b2042';
  ctx.fillRect(0, 0, 256, 128);

  const rand = mulberry32(4409);
  const colors = ['#2cf4ff', '#ff3ca6', '#ffd147', '#ffffff', '#63ff9e', '#ff8243'];

  // Seat bench slats + colorful spectators
  for (let row = 0; row < 4; row++) {
    const y = row * 32;
    ctx.fillStyle = '#28315e';
    ctx.fillRect(0, y + 20, 256, 10);
    ctx.fillStyle = '#2cf4ff';
    ctx.globalAlpha = 0.5;
    ctx.fillRect(0, y + 29, 256, 2);
    ctx.globalAlpha = 1;

    for (let seat = 0; seat < 18; seat++) {
      if (rand() < 0.78) {
        const sx = seat * 14 + 5;
        ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
        ctx.fillRect(sx, y + 8, 8, 12);
        // Glowing cheer-stick / visor dot
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(sx + 2, y + 4, 4, 4);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Procedural cyberpunk megacity street grid texture for the deep floor below
 * the elevated race track: dark wet asphalt avenues, glowing cyan/magenta/gold
 * lane lines, intersections, crosswalks, and neon street traffic streaks.
 */
function createCyberStreetTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(2099);

  // Deep dark asphalt/cyber-grid substrate
  ctx.fillStyle = '#070a18';
  ctx.fillRect(0, 0, size, size);

  // City block plazas between main avenues
  const blockCoords = [
    [32, 32, 192, 192],
    [288, 32, 192, 192],
    [32, 288, 192, 192],
    [288, 288, 192, 192],
  ];
  for (const [bx, by, bw, bh] of blockCoords) {
    ctx.fillStyle = '#0d1329';
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = 'rgba(44, 244, 255, 0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx + 2, by + 2, bw - 4, bh - 4);

    // Subtle glowing plaza sub-grid & building pads
    ctx.fillStyle = '#121a38';
    ctx.fillRect(bx + 18, by + 18, bw - 36, bh - 36);
    ctx.strokeStyle = 'rgba(255, 60, 166, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx + 18, by + 18, bw - 36, bh - 36);
  }

  // Main intersecting cyber boulevards (horizontal & vertical at y=0/256 and x=0/256)
  const roadCenters = [0, 256];
  for (const rc of roadCenters) {
    // Glowing cyan road curb strips
    ctx.fillStyle = 'rgba(44, 244, 255, 0.65)';
    ctx.fillRect(0, (rc + 28) % size, size, 3);
    ctx.fillRect(0, (rc - 30 + size) % size, size, 3);
    ctx.fillRect((rc + 28) % size, 0, 3, size);
    ctx.fillRect((rc - 30 + size) % size, 0, 3, size);

    // Dashed amber/pink center highway lines
    ctx.fillStyle = 'rgba(255, 209, 71, 0.72)';
    for (let d = 0; d < size; d += 28) {
      ctx.fillRect(d + 4, (rc - 2 + size) % size, 14, 3);
      ctx.fillRect((rc - 2 + size) % size, d + 4, 3, 14);
    }
  }

  // Glowing traffic light streaks & street lamps along avenues
  const lightCols = ['#2cf4ff', '#ff3ca6', '#ffd147', '#ffffff'];
  for (let i = 0; i < 42; i++) {
    const col = lightCols[Math.floor(rand() * lightCols.length)];
    ctx.fillStyle = col;
    ctx.globalAlpha = 0.55 + rand() * 0.4;
    if (rand() < 0.5) {
      const y = (rand() < 0.5 ? 256 : 0) + (rand() - 0.5) * 34;
      ctx.fillRect(rand() * size, (y + size) % size, 10 + rand() * 18, 2.5);
    } else {
      const x = (rand() < 0.5 ? 256 : 0) + (rand() - 0.5) * 34;
      ctx.fillRect((x + size) % size, rand() * size, 2.5, 10 + rand() * 18);
    }
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(18, 18);
  tex.anisotropy = 4;
  return tex;
}

function getTextures(): CachedTextures {
  const lang = getLanguage();
  const holiday = isHolidayMode();
  if (!cachedTextures) {
    const plasma = createPlasmaLogoTexture(lang);
    cachedTextures = {
      skyscraperMap: createSkyscraperTexture(),
      apartmentMap: createApartmentTexture(),
      cyberStreetMap: createCyberStreetTexture(),
      plasmaLogoCanvas: plasma.canvas,
      plasmaLogoMap: plasma.tex,
      plasmaLogoLang: lang,
      plasmaLogoHoliday: holiday,
      benchCrowdMap: createBenchCrowdTexture(),
    };
  } else if (cachedTextures.plasmaLogoLang !== lang || cachedTextures.plasmaLogoHoliday !== holiday) {
    updateCyberPlasmaLogoLanguage(lang);
  }
  return cachedTextures;
}

/**
 * Builds a coarse lookup of track centerline points to verify that no placed
 * building encroaches on ANY nearby curve or air corridor of the closed loop.
 */
function buildTrackClearancePoints(cfg: TrackConfig): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  const count = 160;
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
 * Constructs the full "Cyber Megapolis" mega level-design environment:
 * 1. Dense multi-row skyscrapers & futuristic technology centers lining the road.
 * 2. Massive tech-apartment residential district rising beneath both Air Zones.
 * 3. Start/Finish stadium corridor with big rows of spectator benches/grandstands
 *    and large glowing plasma screens showing the «Небесный Форсаж» / "Flying Formula" logo.
 */
export function buildCyberMegapolisScenery(
  layout: TrackLayout,
  trackGroup: THREE.Group,
): CyberMegapolisBuildResult {
  const cfg = layout.config;
  const halfW = cfg.roadWidth * 0.5;
  const rand = mulberry32(2077);
  const tex = getTextures();
  const trackPts = buildTrackClearancePoints(cfg);
  const animated: AnimatedSceneryItem[] = [];

  // Shared helper objects for instancing
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  // =========================================================================
  // 1. MANY SKYSCRAPERS AROUND THE TRACK ROAD (InstancedMeshes for 60 FPS)
  // =========================================================================
  interface SkyscraperEntry {
    x: number;
    y: number;
    z: number;
    w: number;
    h: number;
    d: number;
    rotY: number;
    accentHex: number;
    tintHex: number;
    hasCrown: boolean;
    hasAntenna: boolean;
    isHex: boolean;
  }

  const skyscrapers: SkyscraperEntry[] = [];
  const neonAccents = [0x2cf4ff, 0xff3ca6, 0xffd147, 0x8b5cf6, 0x38ff9c];
  const bodyTints = [0xdde8ff, 0xc8d4ff, 0xf2d4ff, 0xc2f6ff, 0xffe4d6];

  // Sample densely along every road segment
  for (const seg of layout.roadSegments) {
    const segLen = seg.endS - seg.startS;
    const stepS = 22;
    const steps = Math.floor(segLen / stepS);

    for (let i = 0; i <= steps; i++) {
      const s = seg.startS + i * stepS + (rand() - 0.5) * 6;
      const sample = sampleTrack(cfg, s);
      const distFromStart = Math.abs(signedLoopDist(s, 0, cfg.length));
      const inGrandstandZone = distFromStart < 138;

      // Heading angle aligned with track tangent
      const trackYaw = Math.atan2(sample.tangent.x, sample.tangent.z);

      for (const side of [-1, 1]) {
        // 3 depth rows on each side of the track road:
        // Row 0: close roadside skyscrapers (skipped in grandstand zone so benches & plasma screens have clear frontage)
        // Row 1: mid-distance dense skyscrapers
        // Row 2: outer towering megastructures
        const rowConfigs = inGrandstandZone
          ? [
              { minLat: halfW + 46, maxLat: halfW + 66, minH: 68, maxH: 135, minW: 11, maxW: 19 },
              { minLat: halfW + 76, maxLat: halfW + 115, minH: 95, maxH: 185, minW: 14, maxW: 24 },
            ]
          : [
              { minLat: halfW + 17, maxLat: halfW + 29, minH: 38, maxH: 92, minW: 9, maxW: 16 },
              { minLat: halfW + 38, maxLat: halfW + 64, minH: 62, maxH: 138, minW: 12, maxW: 20 },
              { minLat: halfW + 74, maxLat: halfW + 118, minH: 90, maxH: 185, minW: 15, maxW: 25 },
            ];

        for (let rIdx = 0; rIdx < rowConfigs.length; rIdx++) {
          // Keep outer row slightly sparser so skyline breathes naturally
          if (rIdx === rowConfigs.length - 1 && rand() < 0.32) continue;

          const rc = rowConfigs[rIdx];
          const lat = rc.minLat + rand() * (rc.maxLat - rc.minLat);
          const w = rc.minW + rand() * (rc.maxW - rc.minW);
          const d = rc.minW + rand() * (rc.maxW - rc.minW);
          const h = rc.minH + rand() * (rc.maxH - rc.minH);

          const pos = sample.pos.clone().addScaledVector(sample.right, side * lat);
          // Ensure skyscraper never clips into another curve of the track
          const clearance = halfW + Math.max(w, d) * 0.62 + 4;
          if (!isClearOfTrackXZ(pos, trackPts, clearance)) continue;

          // Base sits deep below the road so towers rise impressively from the megacity abyss
          const baseDepth = 36 + rand() * 34;
          const centerY = sample.pos.y - baseDepth + h * 0.5;

          skyscrapers.push({
            x: pos.x,
            y: centerY,
            z: pos.z,
            w,
            h,
            d,
            rotY: trackYaw + (rand() < 0.25 ? Math.PI * 0.25 : 0),
            accentHex: neonAccents[Math.floor(rand() * neonAccents.length)],
            tintHex: bodyTints[Math.floor(rand() * bodyTints.length)],
            hasCrown: rand() < 0.72,
            hasAntenna: rand() < 0.58,
            isHex: rand() < 0.24,
          });
        }
      }
    }
  }

  // 1B. Rich Environment Background: Panoramic 360-degree skyline of many high buildings with lights
  const centroid = new THREE.Vector3();
  for (const p of trackPts) centroid.add(p);
  centroid.divideScalar(Math.max(1, trackPts.length));
  const streetFloorY = -66;

  const bgSkyscraperCount = 240;
  for (let i = 0; i < bgSkyscraperCount; i++) {
    const ang = (i / bgSkyscraperCount) * Math.PI * 2 + (rand() - 0.5) * 0.05;
    const tier = i % 3;
    const radius =
      tier === 0
        ? 235 + rand() * 115
        : tier === 1
          ? 365 + rand() * 140
          : 515 + rand() * 175;
    const bx = centroid.x + Math.cos(ang) * radius;
    const bz = centroid.z + Math.sin(ang) * radius;
    const bPos = new THREE.Vector3(bx, 0, bz);
    if (!isClearOfTrackXZ(bPos, trackPts, halfW + 38)) continue;

    const w = (16 + rand() * 18) * (tier === 2 ? 1.25 : 1.0);
    const d = (16 + rand() * 18) * (tier === 2 ? 1.25 : 1.0);
    const h = (145 + rand() * 135) * (tier === 2 ? 1.25 : tier === 1 ? 1.1 : 1.0);
    skyscrapers.push({
      x: bx,
      y: streetFloorY + h * 0.5,
      z: bz,
      w,
      h,
      d,
      rotY: rand() * Math.PI * 0.5,
      accentHex: neonAccents[Math.floor(rand() * neonAccents.length)],
      tintHex: bodyTints[Math.floor(rand() * bodyTints.length)],
      hasCrown: rand() < 0.85,
      hasAntenna: rand() < 0.65,
      isHex: rand() < 0.25,
    });
  }

  const boxSkyscrapers = skyscrapers.filter((b) => !b.isHex);
  const hexSkyscrapers = skyscrapers.filter((b) => b.isHex);

  const skyscraperMat = new THREE.MeshStandardMaterial({
    map: tex.skyscraperMap,
    emissiveMap: tex.skyscraperMap,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.72,
    roughness: 0.35,
    metalness: 0.62,
  });

  // MeshBasicMaterial multiplies directly by instanceColor so each skyscraper crown
  // glows in its true vibrant neon hue (cyan, pink, gold, violet) instead of white!
  const trimInstMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
  });

  const darkRoofMat = new THREE.MeshStandardMaterial({
    color: 0x161d3a,
    roughness: 0.65,
    metalness: 0.4,
  });

  const antennaMat = new THREE.MeshStandardMaterial({
    color: 0x3b4875,
    emissive: 0x2cf4ff,
    emissiveIntensity: 0.65,
    metalness: 0.8,
    roughness: 0.25,
  });

  // Box skyscraper bodies
  if (boxSkyscrapers.length > 0) {
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const boxMesh = new THREE.InstancedMesh(boxGeo, skyscraperMat, boxSkyscrapers.length);
    for (let i = 0; i < boxSkyscrapers.length; i++) {
      const b = boxSkyscrapers[i];
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, b.rotY, 0);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.updateMatrix();
      boxMesh.setMatrixAt(i, dummy.matrix);
      boxMesh.setColorAt(i, colorTmp.setHex(b.tintHex));
    }
    boxMesh.instanceMatrix.needsUpdate = true;
    if (boxMesh.instanceColor) boxMesh.instanceColor.needsUpdate = true;
    trackGroup.add(boxMesh);
  }

  // Hexagonal futuristic glass towers
  if (hexSkyscrapers.length > 0) {
    const hexGeo = new THREE.CylinderGeometry(0.54, 0.62, 1, 6);
    const hexMesh = new THREE.InstancedMesh(hexGeo, skyscraperMat, hexSkyscrapers.length);
    for (let i = 0; i < hexSkyscrapers.length; i++) {
      const b = hexSkyscrapers[i];
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, b.rotY, 0);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.updateMatrix();
      hexMesh.setMatrixAt(i, dummy.matrix);
      hexMesh.setColorAt(i, colorTmp.setHex(b.tintHex));
    }
    hexMesh.instanceMatrix.needsUpdate = true;
    if (hexMesh.instanceColor) hexMesh.instanceColor.needsUpdate = true;
    trackGroup.add(hexMesh);
  }

  // Glowing neon rooftop crowns / trim bands
  const crownTowers = skyscrapers.filter((b) => b.hasCrown);
  if (crownTowers.length > 0) {
    const crownGeo = new THREE.BoxGeometry(1.04, 1.2, 1.04);
    const crownMesh = new THREE.InstancedMesh(crownGeo, trimInstMat, crownTowers.length);
    for (let i = 0; i < crownTowers.length; i++) {
      const b = crownTowers[i];
      const roofY = b.y + b.h * 0.5;
      dummy.position.set(b.x, roofY - 1.1, b.z);
      dummy.rotation.set(0, b.rotY, 0);
      dummy.scale.set(b.w, 1, b.d);
      dummy.updateMatrix();
      crownMesh.setMatrixAt(i, dummy.matrix);
      crownMesh.setColorAt(i, colorTmp.setHex(b.accentHex));
    }
    crownMesh.instanceMatrix.needsUpdate = true;
    if (crownMesh.instanceColor) crownMesh.instanceColor.needsUpdate = true;
    trackGroup.add(crownMesh);
  }

  // Rooftop spires / communications antennas
  const antennaTowers = skyscrapers.filter((b) => b.hasAntenna);
  if (antennaTowers.length > 0) {
    const antGeo = new THREE.CylinderGeometry(0.14, 0.42, 1, 6);
    const antMesh = new THREE.InstancedMesh(antGeo, antennaMat, antennaTowers.length);
    for (let i = 0; i < antennaTowers.length; i++) {
      const b = antennaTowers[i];
      const roofY = b.y + b.h * 0.5;
      const antH = 9 + (i % 5) * 4.5;
      dummy.position.set(b.x, roofY + antH * 0.5, b.z);
      dummy.rotation.set(0, b.rotY, 0);
      dummy.scale.set(1, antH, 1);
      dummy.updateMatrix();
      antMesh.setMatrixAt(i, dummy.matrix);
    }
    antMesh.instanceMatrix.needsUpdate = true;
    trackGroup.add(antMesh);
  }

  // =========================================================================
  // 2. FUTURISTIC TECHNOLOGY CENTERS ALONG THE ROAD
  // =========================================================================
  const techBaseMat = new THREE.MeshStandardMaterial({
    color: 0x171d3d,
    metalness: 0.72,
    roughness: 0.28,
  });
  const techDomeMat = new THREE.MeshStandardMaterial({
    color: 0x1f3666,
    emissive: 0x1f88c9,
    emissiveIntensity: 0.55,
    metalness: 0.85,
    roughness: 0.15,
  });
  const techCoreCyanMat = new THREE.MeshStandardMaterial({
    color: 0x2cf4ff,
    emissive: 0x2cf4ff,
    emissiveIntensity: 1.45,
    roughness: 0.12,
  });
  const techCorePinkMat = new THREE.MeshStandardMaterial({
    color: 0xff3ca6,
    emissive: 0xff3ca6,
    emissiveIntensity: 1.45,
    roughness: 0.12,
  });
  const techHoloRingGeo = new THREE.TorusGeometry(9.2, 0.38, 10, 32);
  const techPodiumGeo = new THREE.CylinderGeometry(11.5, 13.8, 14, 8);
  const techMidGeo = new THREE.CylinderGeometry(8.2, 9.8, 10, 8);
  const techDomeGeo = new THREE.SphereGeometry(6.4, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const techCoreGeo = new THREE.OctahedronGeometry(3.2, 0);
  const techSpireGeo = new THREE.CylinderGeometry(0.25, 0.9, 18, 6);
  const techCollarGeo = new THREE.TorusGeometry(11.6, 0.34, 8, 24);

  let techIdx = 0;
  for (const seg of layout.roadSegments) {
    const segLen = seg.endS - seg.startS;
    const count = Math.max(4, Math.floor(segLen / 110));
    for (let i = 0; i < count; i++) {
      const s = seg.startS + ((i + 0.5) / count) * segLen;
      if (Math.abs(signedLoopDist(s, 0, cfg.length)) < 142) continue;

      const sample = sampleTrack(cfg, s);
      const side = techIdx % 2 === 0 ? 1 : -1;
      const lat = halfW + 30 + (techIdx % 2) * 8;
      const pos = sample.pos.clone().addScaledVector(sample.right, side * lat);
      if (!isClearOfTrackXZ(pos, trackPts, halfW + 17)) continue;

      const center = new THREE.Group();
      center.position.set(pos.x, sample.pos.y - 10, pos.z);

      const isCyan = techIdx % 2 === 0;
      const coreMat = isCyan ? techCoreCyanMat : techCorePinkMat;
      const ringMat = isCyan ? techCorePinkMat : techCoreCyanMat;

      // Deep foundation column extending downward
      const pillar = new THREE.Mesh(techPodiumGeo, techBaseMat);
      pillar.scale.set(0.85, 2.8, 0.85);
      pillar.position.y = -22;
      center.add(pillar);

      // Main octagonal tech podium
      const podium = new THREE.Mesh(techPodiumGeo, techBaseMat);
      podium.position.y = 4;
      center.add(podium);

      // Glowing neon collar around podium
      const collar = new THREE.Mesh(techCollarGeo, coreMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = 10.6;
      center.add(collar);

      // Upper glass atrium tier
      const mid = new THREE.Mesh(techMidGeo, techDomeMat);
      mid.position.y = 15;
      center.add(mid);

      // Translucent-look futuristic dome
      const dome = new THREE.Mesh(techDomeGeo, techDomeMat);
      dome.position.y = 19.8;
      center.add(dome);

      // Floating glowing energy core above dome
      const core = new THREE.Mesh(techCoreGeo, coreMat);
      core.position.y = 28.5;
      center.add(core);
      animated.push({
        obj: core,
        rotSpeedY: 1.15,
        rotSpeedX: 0.4,
        bobAmp: 1.1,
        baseY: 28.5,
        phase: techIdx * 1.3,
      });

      // Orbiting holographic ring
      const holoRing = new THREE.Mesh(techHoloRingGeo, ringMat);
      holoRing.position.y = 28.5;
      holoRing.rotation.x = Math.PI * 0.36;
      center.add(holoRing);
      animated.push({
        obj: holoRing,
        rotSpeedY: isCyan ? 0.8 : -0.8,
        rotSpeedX: 0.25,
        bobAmp: 0,
        baseY: 28.5,
        phase: techIdx * 0.7,
      });

      // Communications spire
      const spire = new THREE.Mesh(techSpireGeo, antennaMat);
      spire.position.y = 39;
      center.add(spire);

      trackGroup.add(center);
      techIdx++;
    }
  }

  // =========================================================================
  // 3. AIR ZONES: MANY TECH APARTMENT BUILDINGS BELOW THE RINGS
  // =========================================================================
  interface ApartmentEntry {
    x: number;
    y: number;
    z: number;
    w: number;
    h: number;
    d: number;
    rotY: number;
    accentHex: number;
    tintHex: number;
    hasPad: boolean;
  }

  const apartments: ApartmentEntry[] = [];
  const aptTints = [0xffe8d6, 0xd8e8ff, 0xf6dcff, 0xd2fff5];

  for (const zone of layout.airZones) {
    const zoneLen = zone.endS - zone.startS;
    const stepS = 18;
    const steps = Math.floor(zoneLen / stepS);

    for (let i = 0; i <= steps; i++) {
      const s = zone.startS + i * stepS + (rand() - 0.5) * 5;
      const sample = sampleTrack(cfg, s);
      const trackYaw = Math.atan2(sample.tangent.x, sample.tangent.z);

      // Dense grid of tech apartment towers underneath the aerial rings AND flanking the canyon!
      const lateralSlots = [-62, -40, -21, -7, 7, 21, 40, 62];
      for (let slotIdx = 0; slotIdx < lateralSlots.length; slotIdx++) {
        if (rand() < 0.14) continue;

        const baseLat = lateralSlots[slotIdx] + (rand() - 0.5) * 6;
        const absLat = Math.abs(baseLat);
        const underFlightCorridor = absLat < halfW + 15;

        const w = 9.5 + rand() * 8.5;
        const d = 9.5 + rand() * 8.5;
        const pos = sample.pos.clone().addScaledVector(sample.right, baseLat);

        if (!underFlightCorridor && !isClearOfTrackXZ(pos, trackPts, halfW + 14)) {
          continue;
        }

        // Safely below the aerial rings (altitude ~7..10) so karts never collide with roofs
        let roofY: number;
        if (underFlightCorridor) {
          roofY = sample.pos.y - 16.5 - rand() * 14;
        } else if (absLat < 48) {
          roofY = sample.pos.y - 4 + rand() * 24;
        } else {
          roofY = sample.pos.y + 12 + rand() * 44;
        }

        const h = 55 + rand() * 50;
        const centerY = roofY - h * 0.5;

        apartments.push({
          x: pos.x,
          y: centerY,
          z: pos.z,
          w,
          h,
          d,
          rotY: trackYaw,
          accentHex: neonAccents[Math.floor(rand() * neonAccents.length)],
          tintHex: aptTints[Math.floor(rand() * aptTints.length)],
          hasPad: underFlightCorridor || rand() < 0.65,
        });
      }
    }
  }

  const apartmentMat = new THREE.MeshStandardMaterial({
    map: tex.apartmentMap,
    emissiveMap: tex.apartmentMap,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.7,
    roughness: 0.45,
    metalness: 0.4,
  });

  if (apartments.length > 0) {
    const aptGeo = new THREE.BoxGeometry(1, 1, 1);
    const aptMesh = new THREE.InstancedMesh(aptGeo, apartmentMat, apartments.length);
    for (let i = 0; i < apartments.length; i++) {
      const a = apartments[i];
      dummy.position.set(a.x, a.y, a.z);
      dummy.rotation.set(0, a.rotY, 0);
      dummy.scale.set(a.w, a.h, a.d);
      dummy.updateMatrix();
      aptMesh.setMatrixAt(i, dummy.matrix);
      aptMesh.setColorAt(i, colorTmp.setHex(a.tintHex));
    }
    aptMesh.instanceMatrix.needsUpdate = true;
    if (aptMesh.instanceColor) aptMesh.instanceColor.needsUpdate = true;
    trackGroup.add(aptMesh);

    // Dark rooftop deck + thin colored neon perimeter collar + rooftop penthouse unit
    // (avoids whiteout bloom while looking crisp and futuristic from above!)
    const roofCapGeo = new THREE.BoxGeometry(0.98, 0.7, 0.98);
    const roofCapMesh = new THREE.InstancedMesh(roofCapGeo, darkRoofMat, apartments.length);
    const rimGeo = new THREE.BoxGeometry(1.03, 0.55, 1.03);
    const rimMesh = new THREE.InstancedMesh(rimGeo, trimInstMat, apartments.length);
    const penthouseGeo = new THREE.BoxGeometry(0.45, 2.2, 0.45);
    const penthouseMesh = new THREE.InstancedMesh(penthouseGeo, darkRoofMat, apartments.length);

    for (let i = 0; i < apartments.length; i++) {
      const a = apartments[i];
      const roofY = a.y + a.h * 0.5;

      // Colored neon perimeter rim just below the dark roof cap
      dummy.position.set(a.x, roofY - 0.1, a.z);
      dummy.rotation.set(0, a.rotY, 0);
      dummy.scale.set(a.w, 1, a.d);
      dummy.updateMatrix();
      rimMesh.setMatrixAt(i, dummy.matrix);
      rimMesh.setColorAt(i, colorTmp.setHex(a.accentHex));

      // Dark metallic roof surface
      dummy.position.set(a.x, roofY + 0.35, a.z);
      dummy.scale.set(a.w, 1, a.d);
      dummy.updateMatrix();
      roofCapMesh.setMatrixAt(i, dummy.matrix);

      // Rooftop mechanical/terrace penthouse box
      dummy.position.set(a.x, roofY + 1.5, a.z);
      dummy.scale.set(a.w, 1, a.d);
      dummy.updateMatrix();
      penthouseMesh.setMatrixAt(i, dummy.matrix);
    }
    rimMesh.instanceMatrix.needsUpdate = true;
    if (rimMesh.instanceColor) rimMesh.instanceColor.needsUpdate = true;
    roofCapMesh.instanceMatrix.needsUpdate = true;
    penthouseMesh.instanceMatrix.needsUpdate = true;
    trackGroup.add(rimMesh, roofCapMesh, penthouseMesh);
  }

  // =========================================================================
  // 3B. UNDER-ROAD CYBER PILLARS ALONG THE CENTER OF THE ROAD
  // =========================================================================
  interface CyberCenterPillar {
    x: number;
    y: number;
    z: number;
    h: number;
    rotY: number;
    accentHex: number;
  }
  const cyberPillars: CyberCenterPillar[] = [];

  for (const seg of layout.roadSegments) {
    const segLen = seg.endS - seg.startS;
    const stepS = 26;
    const count = Math.max(2, Math.floor((segLen - 12) / stepS));
    for (let i = 0; i <= count; i++) {
      const s = seg.startS + 6 + (count > 0 ? (i / count) * (segLen - 12) : 0);
      const sample = sampleTrack(cfg, s);
      const trackYaw = Math.atan2(sample.tangent.x, sample.tangent.z);
      const topY = sample.pos.y - 0.36;
      const pHeight = Math.max(30, topY - streetFloorY);

      cyberPillars.push({
        x: sample.pos.x,
        y: topY - pHeight * 0.5,
        z: sample.pos.z,
        h: pHeight,
        rotY: trackYaw,
        accentHex: i % 2 === 0 ? 0x2cf4ff : 0xff3ca6,
      });
    }
  }

  if (cyberPillars.length > 0) {
    const pillarShaftGeo = new THREE.CylinderGeometry(1.9, 2.5, 1, 8);
    const pillarCapGeo = new THREE.BoxGeometry(8.2, 2.2, 4.6);
    const pillarCollarGeo = new THREE.CylinderGeometry(2.65, 2.65, 0.72, 8);
    const pillarStripGeo = new THREE.BoxGeometry(0.42, 1, 4.4);

    const pillarMetalMat = new THREE.MeshStandardMaterial({
      color: 0x131936,
      roughness: 0.32,
      metalness: 0.78,
    });
    const pillarNeonMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    const shaftMesh = new THREE.InstancedMesh(pillarShaftGeo, pillarMetalMat, cyberPillars.length);
    const capMesh = new THREE.InstancedMesh(pillarCapGeo, pillarMetalMat, cyberPillars.length);
    const collarMesh = new THREE.InstancedMesh(pillarCollarGeo, pillarNeonMat, cyberPillars.length * 2);
    const stripMesh = new THREE.InstancedMesh(pillarStripGeo, pillarNeonMat, cyberPillars.length);

    for (let i = 0; i < cyberPillars.length; i++) {
      const p = cyberPillars[i];
      const topY = p.y + p.h * 0.5;
      dummy.rotation.set(0, p.rotY, 0);

      // Main octagonal cyber support column in the center under the road
      dummy.position.set(p.x, p.y, p.z);
      dummy.scale.set(1, p.h, 1);
      dummy.updateMatrix();
      shaftMesh.setMatrixAt(i, dummy.matrix);

      // Flared cyber viaduct capital bracket flush under the road deck
      dummy.position.set(p.x, topY - 1.05, p.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      capMesh.setMatrixAt(i, dummy.matrix);

      // Glowing neon vertical cyber core strip running down the pillar
      dummy.position.set(p.x, p.y, p.z);
      dummy.scale.set(1, p.h * 0.96, 1);
      dummy.updateMatrix();
      stripMesh.setMatrixAt(i, dummy.matrix);
      stripMesh.setColorAt(i, colorTmp.setHex(p.accentHex));

      // Upper & mid glowing neon structural collars
      dummy.position.set(p.x, topY - 3.4, p.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      collarMesh.setMatrixAt(i * 2, dummy.matrix);
      collarMesh.setColorAt(i * 2, colorTmp.setHex(p.accentHex));

      dummy.position.set(p.x, topY - 18.0, p.z);
      dummy.updateMatrix();
      collarMesh.setMatrixAt(i * 2 + 1, dummy.matrix);
      collarMesh.setColorAt(i * 2 + 1, colorTmp.setHex(p.accentHex === 0x2cf4ff ? 0xff3ca6 : 0x2cf4ff));
    }

    shaftMesh.instanceMatrix.needsUpdate = true;
    capMesh.instanceMatrix.needsUpdate = true;
    collarMesh.instanceMatrix.needsUpdate = true;
    stripMesh.instanceMatrix.needsUpdate = true;
    if (collarMesh.instanceColor) collarMesh.instanceColor.needsUpdate = true;
    if (stripMesh.instanceColor) stripMesh.instanceColor.needsUpdate = true;
    trackGroup.add(shaftMesh, capMesh, collarMesh, stripMesh);
  }

  // =========================================================================
  // 3C. CYBER STREET FLOORING & ANIMATED CYBER MIST BELOW THE TRACK
  // =========================================================================
  const streetGeo = new THREE.PlaneGeometry(2100, 2100);
  streetGeo.rotateX(-Math.PI / 2);
  const streetMat = new THREE.MeshStandardMaterial({
    map: tex.cyberStreetMap,
    emissiveMap: tex.cyberStreetMap,
    emissive: new THREE.Color(0xc2d8ff),
    emissiveIntensity: 0.55,
    roughness: 0.36,
    metalness: 0.45,
  });
  const streetFloor = new THREE.Mesh(streetGeo, streetMat);
  streetFloor.position.set(centroid.x, streetFloorY, centroid.z);
  trackGroup.add(streetFloor);

  const cyberMistUniforms = {
    uTime: { value: 0 },
  };
  const createCyberMistMat = (opacity: number, tintA: number, tintB: number) =>
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: cyberMistUniforms.uTime,
        uOpacity: { value: opacity },
        uColorA: { value: new THREE.Color(tintA) },
        uColorB: { value: new THREE.Color(tintB) },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uOpacity;
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        varying vec2 vUv;

        void main() {
          vec2 p = vUv * 12.0;
          float w1 = sin(p.x * 1.4 + uTime * 0.22) * cos(p.y * 1.2 - uTime * 0.18);
          float w2 = sin((p.x + p.y) * 0.9 - uTime * 0.15) * 0.5 + 0.5;
          float w3 = cos(p.x * 2.3 - p.y * 1.9 + uTime * 0.26) * 0.5 + 0.5;
          float cloud = clamp(0.45 + 0.35 * w1 + 0.28 * w2 * w3, 0.0, 1.0);
          float edgeFade = 1.0 - smoothstep(0.38, 0.5, length(vUv - 0.5));
          vec3 col = mix(uColorA, uColorB, w2);
          gl_FragColor = vec4(col, cloud * edgeFade * uOpacity);
        }
      `,
    });

  const mistGeo = new THREE.PlaneGeometry(2000, 2000);
  mistGeo.rotateX(-Math.PI / 2);
  const cyberMistLow = new THREE.Mesh(mistGeo, createCyberMistMat(0.42, 0x1b1748, 0x264b78));
  cyberMistLow.position.set(centroid.x, streetFloorY + 14, centroid.z);
  const cyberMistMid = new THREE.Mesh(mistGeo, createCyberMistMat(0.24, 0x3b1f5e, 0x1e6088));
  cyberMistMid.position.set(centroid.x, streetFloorY + 28, centroid.z);
  trackGroup.add(cyberMistLow, cyberMistMid);

  // =========================================================================
  // 4. START / FINISH ZONE: BIG ROW OF SPECTATOR BENCHES / GRANDSTANDS
  //    AND LARGE GLOWING PLASMA SCREENS SHOWING GAME LOGO
  // =========================================================================
  const standStructMat = new THREE.MeshStandardMaterial({
    color: 0x181e3b,
    metalness: 0.65,
    roughness: 0.34,
  });
  const benchMat = new THREE.MeshStandardMaterial({
    map: tex.benchCrowdMap,
    emissiveMap: tex.benchCrowdMap,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.62,
    roughness: 0.48,
    metalness: 0.2,
  });
  const canopyNeonMat = new THREE.MeshStandardMaterial({
    color: 0x2cf4ff,
    emissive: 0x2cf4ff,
    emissiveIntensity: 1.25,
    roughness: 0.2,
  });
  const pinkNeonMat = new THREE.MeshStandardMaterial({
    color: 0xff3ca6,
    emissive: 0xff3ca6,
    emissiveIntensity: 1.25,
    roughness: 0.2,
  });

  // Shared geometries for each grandstand bay (28 units long along track!)
  const bayLen = 28;
  const deckGeo = new THREE.BoxGeometry(15.5, 1.2, bayLen);
  const benchTierGeo = new THREE.BoxGeometry(2.5, 1.35, bayLen - 0.8);
  const backWallGeo = new THREE.BoxGeometry(1.1, 10.5, bayLen);
  const roofGeo = new THREE.BoxGeometry(16.5, 0.75, bayLen + 0.4);
  const roofStripGeo = new THREE.BoxGeometry(0.42, 0.42, bayLen + 0.2);
  const pillarSupportGeo = new THREE.BoxGeometry(1.2, 22, 1.4);

  // Build 8 consecutive grandstand bays per side from s = -98 to s = +106
  const bayStartS = -98;
  const bayCount = 8;

  for (const side of [-1, 1]) {
    // Note: in bay.lookAt(pos + tangent), local +Z = +tangent, local +Y = +up,
    // so local +X = up × tangent = -right!
    // Therefore: outwardDir (away from road) = -side, roadDir (toward road) = +side!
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

      // Under-deck structural support pillars descending into the city
      const supF = new THREE.Mesh(pillarSupportGeo, standStructMat);
      supF.position.set(0, -11, bayLen * 0.36);
      const supB = new THREE.Mesh(pillarSupportGeo, standStructMat);
      supB.position.set(0, -11, -bayLen * 0.36);
      bay.add(supF, supB);

      // Base grandstand platform
      const deck = new THREE.Mesh(deckGeo, standStructMat);
      deck.position.set(0, 0.2, 0);
      bay.add(deck);

      // Low glowing safety barrier along the front edge facing the track road
      const frontBar = new THREE.Mesh(roofStripGeo, b % 2 === 0 ? canopyNeonMat : pinkNeonMat);
      frontBar.position.set(roadDir * 7.4, 1.2, 0);
      bay.add(frontBar);

      // 5 stepped rows of large spectator benches rising AWAY from the track road!
      for (let tier = 0; tier < 5; tier++) {
        const tierMesh = new THREE.Mesh(benchTierGeo, benchMat);
        const tierX = roadDir * 5.2 + outwardDir * (tier * 2.55);
        const tierY = 1.45 + tier * 1.48;
        tierMesh.position.set(tierX, tierY, 0);
        bay.add(tierMesh);
      }

      // Back stadium wall behind the top bench tier
      const backWall = new THREE.Mesh(backWallGeo, standStructMat);
      backWall.position.set(outwardDir * 7.2, 5.8, 0);
      bay.add(backWall);

      // Sleek cantilevered stadium roof canopy over the benches
      const roof = new THREE.Mesh(roofGeo, standStructMat);
      roof.position.set(outwardDir * 0.4, 11.4, 0);
      roof.rotation.z = outwardDir * -0.1;
      bay.add(roof);

      // Glowing neon canopy leading edge above the road
      const canopyGlow = new THREE.Mesh(roofStripGeo, canopyNeonMat);
      canopyGlow.position.set(roadDir * 7.6, 10.6, 0);
      bay.add(canopyGlow);

      trackGroup.add(bay);
    }
  }

  // =========================================================================
  // 5. LARGE GLOWING PLASMA SCREENS SHOWING «НЕБЕСНЫЙ ФОРСАЖ» / "FLYING FORMULA"
  // =========================================================================
  const screenMat = new THREE.MeshStandardMaterial({
    map: tex.plasmaLogoMap,
    emissiveMap: tex.plasmaLogoMap,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.85,
    roughness: 0.18,
    metalness: 0.1,
  });
  const screenFrameMat = new THREE.MeshStandardMaterial({
    color: 0x11152c,
    metalness: 0.8,
    roughness: 0.25,
  });

  // 5A. Overhead Start/Finish Gantry Plasma Screens (front & back of s = 0 arch!)
  const finSample = sampleTrack(cfg, 0);
  const archScreenGroup = new THREE.Group();
  archScreenGroup.position.copy(finSample.pos);
  archScreenGroup.lookAt(finSample.pos.clone().add(finSample.tangent));

  const archBacking = new THREE.Mesh(new THREE.BoxGeometry(22.4, 6.6, 1.5), screenFrameMat);
  archBacking.position.set(0, 17.6, 0);
  archScreenGroup.add(archBacking);

  // Facing oncoming racers (at s < 0 looking along +tangent, i.e., -Z in local space)
  const archFrontScreen = new THREE.Mesh(new THREE.PlaneGeometry(21.2, 5.8), screenMat);
  archFrontScreen.position.set(0, 17.6, -0.82);
  archFrontScreen.rotation.y = Math.PI;
  archScreenGroup.add(archFrontScreen);

  // Back side facing forward along track
  const archBackScreen = new THREE.Mesh(new THREE.PlaneGeometry(21.2, 5.8), screenMat);
  archBackScreen.position.set(0, 17.6, 0.82);
  archScreenGroup.add(archBackScreen);

  trackGroup.add(archScreenGroup);

  // 5B. Massive Roadside Jumbotron Plasma Screens flanking the Start/Finish grandstands
  const jumbotronS = [-48, 42, 104];
  const jumboBackingGeo = new THREE.BoxGeometry(21.2, 11.2, 1.4);
  const jumboScreenGeo = new THREE.PlaneGeometry(20.0, 10.2);
  const jumboPylonGeo = new THREE.BoxGeometry(1.5, 26, 1.5);
  const jumboTrimGeo = new THREE.BoxGeometry(21.6, 0.45, 1.6);

  for (const s of jumbotronS) {
    const sample = sampleTrack(cfg, s);
    for (const side of [-1, 1]) {
      const jumbo = new THREE.Group();
      // Elevated cleanly above the grandstand roof so the full screen & logo are unobstructed!
      jumbo.position.copy(sample.pos).addScaledVector(sample.right, side * (halfW + 17.5));
      jumbo.position.y += 23.0;
      jumbo.lookAt(jumbo.position.clone().add(sample.tangent));
      // Angle inward toward the center of the track for oncoming racers!
      jumbo.rotateY(-side * 0.36);

      const pL = new THREE.Mesh(jumboPylonGeo, screenFrameMat);
      pL.position.set(-6.5, -16, 0);
      const pR = new THREE.Mesh(jumboPylonGeo, screenFrameMat);
      pR.position.set(6.5, -16, 0);
      jumbo.add(pL, pR);

      const housing = new THREE.Mesh(jumboBackingGeo, screenFrameMat);
      jumbo.add(housing);

      const topBar = new THREE.Mesh(jumboTrimGeo, canopyNeonMat);
      topBar.position.y = 5.8;
      const botBar = new THREE.Mesh(jumboTrimGeo, pinkNeonMat);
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

  const update = (_dt: number, elapsed: number): void => {
    cyberMistUniforms.uTime.value = elapsed;
  };

  return {
    animated,
    update,
    textures: [
      tex.skyscraperMap,
      tex.apartmentMap,
      tex.cyberStreetMap,
      tex.plasmaLogoMap,
      tex.benchCrowdMap,
    ],
  };
}
