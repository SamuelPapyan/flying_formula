import * as THREE from 'three';
import { sampleTrack, isInAirZone, type TrackLayout } from './tracks';
import { getLanguage, t } from './i18n';
import { drawPlasmaRealLogo, onLogoImageLoaded } from './logos';
import { drawPlasmaHolidayBackdrop, drawPlasmaHolidayFrame, isHolidayMode } from './holiday';
import type { LanguageCode, TrackConfig } from './types';
import type { AnimatedSceneryItem } from './cyberMegapolis';

export interface NeoOasisBuildResult {
  animated: AnimatedSceneryItem[];
  update: (dt: number, elapsed: number) => void;
  textures: THREE.Texture[];
}

interface CachedOasisTextures {
  palmBarkMap: THREE.CanvasTexture;
  palmFrondMap: THREE.CanvasTexture;
  jungleTerrainMap: THREE.CanvasTexture;
  waterfallMap: THREE.CanvasTexture;
  aerialJungleMap: THREE.CanvasTexture;
  lagoonWaterMap: THREE.CanvasTexture;
  plasmaLogoCanvas: HTMLCanvasElement;
  plasmaLogoMap: THREE.CanvasTexture;
  plasmaLogoLang: LanguageCode;
  plasmaLogoHoliday: boolean;
  benchCrowdMap: THREE.CanvasTexture;
}

let cachedTextures: CachedOasisTextures | null = null;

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

// ============================================================================
// PROCEDURAL TEXTURE GENERATORS
// ============================================================================

/**
 * Natural ringed tropical palm trunk bark texture with warm fibrous ridges.
 */
function createPalmBarkTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(3031);

  ctx.fillStyle = '#735138';
  ctx.fillRect(0, 0, 128, 256);

  const ringCount = 16;
  const ringH = 256 / ringCount;
  for (let r = 0; r < ringCount; r++) {
    const y = r * ringH;
    // Main warm bark segment
    const grad = ctx.createLinearGradient(0, y, 0, y + ringH);
    grad.addColorStop(0, '#543824');
    grad.addColorStop(0.18, '#8a6445');
    grad.addColorStop(0.65, '#78543a');
    grad.addColorStop(1, '#4a301e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y, 128, ringH);

    // Subtle vertical fibrous striations
    for (let s = 0; s < 14; s++) {
      const sx = rand() * 128;
      ctx.fillStyle = rand() < 0.5 ? 'rgba(42, 24, 14, 0.35)' : 'rgba(182, 142, 102, 0.25)';
      ctx.fillRect(sx, y + 2, 1.5 + rand() * 2, ringH - 4);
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
 * Lush tropical palm frond texture with central midrib, feathered leaflets,
 * and subtle bioluminescent aqua-emerald vein highlights for the Neo-Jungle look.
 */
function createPalmFrondTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const baseGrad = ctx.createLinearGradient(0, 0, 0, 256);
  baseGrad.addColorStop(0, '#186b3a');
  baseGrad.addColorStop(0.45, '#25a34e');
  baseGrad.addColorStop(0.85, '#3cd15c');
  baseGrad.addColorStop(1, '#58f29c');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, 128, 256);

  // Feathered diagonal palm leaflets
  for (let y = 0; y < 256; y += 8) {
    ctx.strokeStyle = 'rgba(10, 56, 28, 0.55)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(64, y);
    ctx.lineTo(0, y + 14);
    ctx.moveTo(64, y);
    ctx.lineTo(128, y + 14);
    ctx.stroke();

    // Subtle bright tropical highlight along leaflet rib
    ctx.strokeStyle = y > 150 ? 'rgba(92, 255, 214, 0.35)' : 'rgba(130, 245, 120, 0.28)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(64, y + 2);
    ctx.lineTo(4, y + 15);
    ctx.moveTo(64, y + 2);
    ctx.lineTo(124, y + 15);
    ctx.stroke();
  }

  // Central golden-green palm midrib
  ctx.fillStyle = '#7de86b';
  ctx.fillRect(61, 0, 6, 256);
  ctx.fillStyle = '#c8ff8c';
  ctx.fillRect(63, 0, 2, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Lush tropical valley hillside & mossy jungle terrain texture with rich greens
 * and tiny bioluminescent neo-jungle flora flecks.
 */
function createJungleTerrainTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(4411);

  ctx.fillStyle = '#1b5e3c';
  ctx.fillRect(0, 0, 256, 256);

  const greens = ['#144d33', '#1f7045', '#2a8c4e', '#17593c', '#35a654', '#103d2a'];
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = greens[Math.floor(rand() * greens.length)];
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 6 + rand() * 18;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle volcanic mossy stone veins & bioluminescent jungle flower dots
  for (let i = 0; i < 75; i++) {
    ctx.fillStyle = rand() < 0.6 ? 'rgba(66, 255, 214, 0.42)' : 'rgba(255, 198, 74, 0.38)';
    ctx.beginPath();
    ctx.arc(rand() * 256, rand() * 256, 1.5 + rand() * 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = 4;
  return tex;
}

/**
 * Cascading waterfall texture: vertical rushing aqua-cyan water streams,
 * frothy white foam bands, and bioluminescent turquoise sheen.
 */
function createWaterfallTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(7791);

  // Base glowing tropical cyan water body
  const baseGrad = ctx.createLinearGradient(0, 0, 128, 0);
  baseGrad.addColorStop(0, 'rgba(34, 200, 235, 0.35)');
  baseGrad.addColorStop(0.18, 'rgba(42, 224, 245, 0.85)');
  baseGrad.addColorStop(0.5, 'rgba(92, 246, 255, 0.92)');
  baseGrad.addColorStop(0.82, 'rgba(42, 224, 245, 0.85)');
  baseGrad.addColorStop(1, 'rgba(34, 200, 235, 0.35)');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, 128, 256);

  // Rushing vertical white-aqua water streaks (wrapping cleanly top-to-bottom)
  for (let i = 0; i < 65; i++) {
    const x = 8 + rand() * 112;
    const y = rand() * 256;
    const w = 1.5 + rand() * 4.5;
    const h = 24 + rand() * 72;
    const isFoam = rand() < 0.45;
    ctx.fillStyle = isFoam
      ? `rgba(235, 255, 255, ${0.42 + rand() * 0.45})`
      : `rgba(88, 255, 224, ${0.3 + rand() * 0.35})`;
    ctx.fillRect(x, y, w, h);
    if (y + h > 256) {
      ctx.fillRect(x, y - 256, w, h);
    }
  }

  // Sparkling aerated mist droplets
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = `rgba(255, 255, 255, ${0.4 + rand() * 0.5})`;
    ctx.fillRect(10 + rand() * 108, rand() * 256, 2, 4 + rand() * 6);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Panoramic aerial tropical jungle canopy texture for the vast valley floor
 * far below the Air Zones — dense emerald treetops, winding turquoise rivers,
 * and glowing oasis clearings seen from high in the sky!
 */
function createAerialJungleCanopyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(9099);

  // Deep rainforest floor shadow
  ctx.fillStyle = '#0d3625';
  ctx.fillRect(0, 0, 512, 512);

  // Dense overlapping aerial jungle tree canopies
  const canopyColors = [
    '#134f32',
    '#1b6e40',
    '#248a4c',
    '#2fa354',
    '#18613a',
    '#3cb85c',
    '#0f422b',
    '#49c968',
  ];
  for (let i = 0; i < 950; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 6 + rand() * 17;
    ctx.fillStyle = canopyColors[Math.floor(rand() * canopyColors.length)];
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    // Sunlit crown highlight on upper-left of canopy
    if (rand() < 0.45) {
      ctx.fillStyle = 'rgba(120, 245, 132, 0.24)';
      ctx.beginPath();
      ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Winding turquoise oasis river cutting through the jungle canopy
  ctx.save();
  ctx.strokeStyle = '#18b8d6';
  ctx.lineWidth = 26;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 190);
  ctx.bezierCurveTo(150, 120, 340, 320, 512, 190);
  ctx.stroke();

  ctx.strokeStyle = '#56f2ff';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(0, 190);
  ctx.bezierCurveTo(150, 120, 340, 320, 512, 190);
  ctx.stroke();
  ctx.restore();

  // Scattered tiny glowing neo-jungle clearings & bioluminescent canopy clusters
  for (let i = 0; i < 90; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    ctx.fillStyle = rand() < 0.65 ? 'rgba(88, 255, 214, 0.48)' : 'rgba(255, 196, 74, 0.48)';
    ctx.beginPath();
    ctx.arc(x, y, 2.2 + rand() * 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.anisotropy = 4;
  return tex;
}

/**
 * Shimmering turquoise oasis lagoon & river surface texture.
 */
function createLagoonWaterTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(6161);

  ctx.fillStyle = '#149ec2';
  ctx.fillRect(0, 0, 128, 128);

  for (let i = 0; i < 120; i++) {
    ctx.fillStyle = rand() < 0.5 ? 'rgba(88, 255, 232, 0.35)' : 'rgba(14, 124, 168, 0.42)';
    ctx.beginPath();
    ctx.ellipse(rand() * 128, rand() * 128, 6 + rand() * 14, 2 + rand() * 4, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 18);
  tex.anisotropy = 4;
  return tex;
}

/**
 * Renders the Neo Oasis plasma billboard logo onto the given canvas
 * in the currently selected language (EN / RU / HY).
 */
function drawOasisPlasmaLogo(canvas: HTMLCanvasElement, lang: LanguageCode): void {
  const ctx = canvas.getContext('2d')!;
  const dict = t(lang);
  const holiday = isHolidayMode();

  // Deep tropical twilight-teal plasma backdrop
  const bg = ctx.createLinearGradient(0, 0, 1024, 512);
  if (holiday) {
    bg.addColorStop(0, '#07222b');
    bg.addColorStop(0.5, '#192a38');
    bg.addColorStop(1, '#261224');
  } else {
    bg.addColorStop(0, '#06202e');
    bg.addColorStop(0.5, '#0d3647');
    bg.addColorStop(1, '#072433');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 512);

  if (holiday) {
    drawPlasmaHolidayBackdrop(ctx);
  } else {
    // Radial bioluminescent aqua & sunset-gold glow
    const rad = ctx.createRadialGradient(512, 238, 24, 512, 238, 450);
    rad.addColorStop(0, 'rgba(88, 255, 214, 0.34)');
    rad.addColorStop(0.52, 'rgba(255, 176, 84, 0.16)');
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
    // Stylized palm frond silhouettes in the four corners
    const drawCornerFronds = (cx: number, cy: number, flipX: number, flipY: number) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(flipX, flipY);
      ctx.fillStyle = 'rgba(88, 255, 214, 0.2)';
      for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.rotate(i * 0.28 + 0.12);
        ctx.beginPath();
        ctx.ellipse(62, 0, 62, 13, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    };
    drawCornerFronds(36, 36, 1, 1);
    drawCornerFronds(988, 36, -1, 1);
    drawCornerFronds(36, 476, 1, -1);
    drawCornerFronds(988, 476, -1, -1);

    // Glowing aqua & gold double frame
    ctx.strokeStyle = '#58ffd6';
    ctx.lineWidth = 10;
    ctx.strokeRect(18, 18, 988, 476);

    ctx.strokeStyle = '#ffb84d';
    ctx.lineWidth = 4;
    ctx.strokeRect(34, 34, 956, 444);
  }

  // Real localized game logotype (EN / RU / HY)
  drawPlasmaRealLogo(ctx, lang, '#58ffd6', dict.gameTitleUpper);

  // Bottom localized track banner strip
  ctx.shadowBlur = 0;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = holiday ? 'rgba(225, 29, 72, 0.30)' : 'rgba(88, 255, 214, 0.2)';
  ctx.fillRect(192, 392, 640, 52);
  ctx.strokeStyle = holiday ? '#ffd147' : '#ffb84d';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(192, 392, 640, 52);

  ctx.font = '700 26px "ChakraTech", "DejaVu Sans", "Liberation Sans", sans-serif';
  ctx.fillStyle = holiday ? '#fff6d6' : '#ffd670';
  ctx.fillText(`${dict.tracks.oasis.name.toUpperCase()}  •  ${dict.plasmaGrandPrix}`, 512, 420, 610);

  if (holiday) {
    drawPlasmaHolidayFrame(ctx);
  }
}

function createOasisPlasmaLogoTexture(lang: LanguageCode): { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture } {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  drawOasisPlasmaLogo(canvas, lang);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  onLogoImageLoaded((loadedLang) => {
    if (cachedTextures && cachedTextures.plasmaLogoLang === loadedLang) {
      drawOasisPlasmaLogo(cachedTextures.plasmaLogoCanvas, loadedLang);
      cachedTextures.plasmaLogoMap.needsUpdate = true;
    }
  });

  return { canvas, tex };
}

export function updateOasisPlasmaLogoLanguage(lang: LanguageCode): void {
  const holiday = isHolidayMode();
  if (
    !cachedTextures ||
    (cachedTextures.plasmaLogoLang === lang && cachedTextures.plasmaLogoHoliday === holiday)
  ) {
    return;
  }
  drawOasisPlasmaLogo(cachedTextures.plasmaLogoCanvas, lang);
  cachedTextures.plasmaLogoLang = lang;
  cachedTextures.plasmaLogoHoliday = holiday;
  cachedTextures.plasmaLogoMap.needsUpdate = true;
}

/**
 * Tropical-neon stadium grandstand tiered bench texture with warm teak slats,
 * glowing turquoise strips, and vibrant cheering spectators.
 */
function createOasisBenchCrowdTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#152e3a';
  ctx.fillRect(0, 0, 256, 128);

  const rand = mulberry32(5091);
  const colors = ['#58ffd6', '#ffb84d', '#2cf4ff', '#ff6e9c', '#ffffff', '#63ff85'];

  for (let row = 0; row < 4; row++) {
    const y = row * 32;
    // Warm tropical wood-teak bench slat
    ctx.fillStyle = '#473628';
    ctx.fillRect(0, y + 20, 256, 10);
    ctx.fillStyle = row % 2 === 0 ? '#58ffd6' : '#ffb84d';
    ctx.globalAlpha = 0.6;
    ctx.fillRect(0, y + 29, 256, 2);
    ctx.globalAlpha = 1;

    for (let seat = 0; seat < 18; seat++) {
      if (rand() < 0.8) {
        const sx = seat * 14 + 5;
        ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
        ctx.fillRect(sx, y + 8, 8, 12);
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

function getOasisTextures(): CachedOasisTextures {
  const lang = getLanguage();
  const holiday = isHolidayMode();
  if (!cachedTextures) {
    const plasma = createOasisPlasmaLogoTexture(lang);
    cachedTextures = {
      palmBarkMap: createPalmBarkTexture(),
      palmFrondMap: createPalmFrondTexture(),
      jungleTerrainMap: createJungleTerrainTexture(),
      waterfallMap: createWaterfallTexture(),
      aerialJungleMap: createAerialJungleCanopyTexture(),
      lagoonWaterMap: createLagoonWaterTexture(),
      plasmaLogoCanvas: plasma.canvas,
      plasmaLogoMap: plasma.tex,
      plasmaLogoLang: lang,
      plasmaLogoHoliday: holiday,
      benchCrowdMap: createOasisBenchCrowdTexture(),
    };
  } else if (cachedTextures.plasmaLogoLang !== lang || cachedTextures.plasmaLogoHoliday !== holiday) {
    updateOasisPlasmaLogoLanguage(lang);
  }
  return cachedTextures;
}

// ============================================================================
// CUSTOM ORGANIC GEOMETRY BUILDERS (NATURAL PALM TREES & WATERFALL RIBBONS)
// ============================================================================

interface PalmCrownGeometryResult {
  geometry: THREE.BufferGeometry;
  torchAnchors: THREE.Vector3[];
}

/**
 * Builds a tapered, gracefully curved natural palm trunk geometry of unit height (0..1)
 * curving smoothly toward +X by `curveOffset` at the crown.
 */
function createCurvedPalmTrunkGeometry(curveOffset = 0.24): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(curveOffset * 0.28, 0.34, 0.02),
    new THREE.Vector3(curveOffset * 0.72, 0.68, -0.01),
    new THREE.Vector3(curveOffset, 1.0, 0),
  ]);

  const segsY = 12;
  const segsR = 8;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const up = new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3();
  const sideA = new THREE.Vector3();
  const sideB = new THREE.Vector3();
  const center = new THREE.Vector3();
  const vPos = new THREE.Vector3();
  const vNorm = new THREE.Vector3();

  for (let i = 0; i <= segsY; i++) {
    const t = i / segsY;
    curve.getPointAt(t, center);
    curve.getTangentAt(t, tangent).normalize();

    // Build orthonormal frame around curve tangent
    sideA.crossVectors(tangent, new THREE.Vector3(0, 0, 1));
    if (sideA.lengthSq() < 0.001) sideA.crossVectors(tangent, up);
    sideA.normalize();
    sideB.crossVectors(tangent, sideA).normalize();

    // Natural palm flare at base, slim graceful taper up to crown
    const flare = Math.pow(1 - t, 4) * 0.026;
    const radius = 0.052 * (1 - t * 0.44) + flare;

    for (let j = 0; j <= segsR; j++) {
      const u = j / segsR;
      const ang = u * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);

      vNorm.set(0, 0, 0).addScaledVector(sideA, ca).addScaledVector(sideB, sa).normalize();
      vPos.copy(center).addScaledVector(vNorm, radius);

      positions.push(vPos.x, vPos.y, vPos.z);
      normals.push(vNorm.x, vNorm.y, vNorm.z);
      uvs.push(u * 2, t * 5);
    }
  }

  const rowStride = segsR + 1;
  for (let i = 0; i < segsY; i++) {
    for (let j = 0; j < segsR; j++) {
      const a = i * rowStride + j;
      const b = a + 1;
      const c = (i + 1) * rowStride + j;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Builds a lush 9-frond arching palm tree crown merged into a single BufferGeometry,
 * and returns 3 exact local-space anchor points on the palm branches where glowing
 * neo-torches will be mounted!
 */
function createPalmCrownGeometry(): PalmCrownGeometryResult {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const torchAnchors: THREE.Vector3[] = [];

  const frondConfigs: Array<{
    yaw: number;
    length: number;
    width: number;
    archHeight: number;
    droop: number;
    hasTorch: boolean;
  }> = [
    // 6 wide, majestic outer arching fronds
    { yaw: 0.0, length: 0.62, width: 0.16, archHeight: 0.15, droop: -0.22, hasTorch: true },
    { yaw: Math.PI / 3, length: 0.58, width: 0.15, archHeight: 0.14, droop: -0.18, hasTorch: false },
    { yaw: (2 * Math.PI) / 3, length: 0.64, width: 0.16, archHeight: 0.16, droop: -0.24, hasTorch: true },
    { yaw: Math.PI, length: 0.59, width: 0.15, archHeight: 0.14, droop: -0.2, hasTorch: false },
    { yaw: (4 * Math.PI) / 3, length: 0.63, width: 0.16, archHeight: 0.15, droop: -0.22, hasTorch: true },
    { yaw: (5 * Math.PI) / 3, length: 0.57, width: 0.15, archHeight: 0.13, droop: -0.17, hasTorch: false },
    // 3 fuller upper crown fronds
    { yaw: 0.52, length: 0.44, width: 0.13, archHeight: 0.24, droop: 0.02, hasTorch: false },
    { yaw: 2.62, length: 0.45, width: 0.13, archHeight: 0.25, droop: 0.03, hasTorch: false },
    { yaw: 4.71, length: 0.43, width: 0.13, archHeight: 0.23, droop: 0.01, hasTorch: false },
  ];

  const segs = 6;

  for (const f of frondConfigs) {
    const dirX = Math.cos(f.yaw);
    const dirZ = Math.sin(f.yaw);
    const perpX = -dirZ;
    const perpZ = dirX;
    const baseVert = positions.length / 3;

    // Sample 3 vertices across width (left edge, center rib, right edge) for V-fold 3D volume
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const dist = t * f.length;
      // Smooth natural palm frond arch: rises quickly, then droops gracefully toward tip
      const y = Math.sin(t * Math.PI * 0.85) * f.archHeight + t * t * f.droop;
      // Leaf blade width profile: swells in the middle, tapers to a point at tip
      const halfW = Math.sin(Math.pow(t, 0.65) * Math.PI) * f.width * 0.52 + (1 - t) * 0.012;
      const vFoldDrop = halfW * 0.28;

      const cx = dirX * dist;
      const cz = dirZ * dist;

      // Left edge
      positions.push(cx - perpX * halfW, y - vFoldDrop, cz - perpZ * halfW);
      normals.push(-perpX * 0.35, 0.9, -perpZ * 0.35);
      uvs.push(0, t);

      // Center midrib
      positions.push(cx, y + 0.01, cz);
      normals.push(0, 1, 0);
      uvs.push(0.5, t);

      // Right edge
      positions.push(cx + perpX * halfW, y - vFoldDrop, cz + perpZ * halfW);
      normals.push(perpX * 0.35, 0.9, perpZ * 0.35);
      uvs.push(1, t);

      // Record neo-torch mounting anchor near the outer arch of selected branches!
      if (f.hasTorch && i === 4) {
        torchAnchors.push(new THREE.Vector3(cx, y - 0.035, cz));
      }
    }

    for (let i = 0; i < segs; i++) {
      const r0 = baseVert + i * 3;
      const r1 = baseVert + (i + 1) * 3;
      // Left half of frond blade
      indices.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1);
      // Right half of frond blade
      indices.push(r0 + 1, r1 + 1, r0 + 2, r0 + 2, r1 + 1, r1 + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return { geometry: geo, torchAnchors };
}

/**
 * Builds a curved waterfall cascade sheet: spills smoothly outward from under
 * the track edge at y = 0 and plunges straight down to y = -1 (scaled by height).
 */
function createWaterfallSheetGeometry(): THREE.BufferGeometry {
  const segsY = 10;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segsY; i++) {
    const t = i / segsY; // 0 = top lip under road edge, 1 = deep abyss below
    const y = -t;
    // Parabolic spill-out arc from the track edge before plunging vertically
    const outward = Math.min(1, Math.sqrt(t * 2.6)) * 0.08;
    // Slight widening as the cascade disperses into mist
    const halfWidth = 0.5 + t * 0.14;

    positions.push(outward, y, -halfWidth);
    uvs.push(0, 1 - t * 3.2);

    positions.push(outward, y, halfWidth);
    uvs.push(1, 1 - t * 3.2);

    if (i < segsY) {
      const b = i * 2;
      indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a natural organic tropical hill / mossy cliff mound geometry
 * (tapered multi-faceted organic rocky mound with lush mossy plateau top).
 */
function createTropicalHillGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.46, 1.0, 1.0, 10, 3);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const rand = mulberry32(8123);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.05) {
      const jitter = 0.86 + rand() * 0.28;
      pos.setX(i, x * jitter);
      pos.setZ(i, z * jitter);
    }
    if (y > 0.4) {
      pos.setY(i, y + (rand() - 0.3) * 0.09);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

// ============================================================================
// TRACK CLEARANCE HELPERS
// ============================================================================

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

// ============================================================================
// MAIN BUILDER FOR "NEO OASIS" (НЕО-ОАЗИС)
// ============================================================================

/**
 * Constructs the full "Neo Oasis" (Нео-Оазис) mega level-design environment:
 * 1. Tropical Valley & Neo Jungle surrounding the road: sculpted mossy jungle
 *    hills, undergrowth foliage, and natural big curved palm trees with lush
 *    fronds and glowing neo-torches mounted right on their branches.
 * 2. Animated Waterfalls cascading down from both edges underneath the track road
 *    with drifting mist/foam particles floating down into the valley abyss.
 * 3. Air Zone Sky View: vast panoramic tropical jungle canopy & winding turquoise
 *    rivers far below the flight corridor, framed by soft floating sky clouds
 *    and distant emerald valley peaks so it feels like flying high in the sky.
 * 4. Grand Start/Finish Zone: big rows of spectator benches/grandstands on both
 *    sides of the track road, glowing neo-torch pylons, and large plasma screens
 *    displaying the «НЕБЕСНЫЙ ФОРСАЖ / FLYING FORMULA» game logo.
 */
export function buildNeoOasisScenery(
  layout: TrackLayout,
  trackGroup: THREE.Group,
): NeoOasisBuildResult {
  const cfg = layout.config;
  const halfW = cfg.roadWidth * 0.5;
  const rand = mulberry32(3030);
  const tex = getOasisTextures();
  const trackPts = buildTrackClearancePoints(cfg);
  const animated: AnimatedSceneryItem[] = [];

  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  // Compute track centroid for centering the vast panoramic valley floor
  const centroid = new THREE.Vector3();
  for (const p of trackPts) centroid.add(p);
  centroid.divideScalar(Math.max(1, trackPts.length));

  // Shared custom geometries
  const palmCurveOffset = 0.23;
  const palmTrunkGeo = createCurvedPalmTrunkGeometry(palmCurveOffset);
  const { geometry: palmCrownGeo, torchAnchors } = createPalmCrownGeometry();
  const hillGeo = createTropicalHillGeometry();
  const waterfallGeo = createWaterfallSheetGeometry();

  // =========================================================================
  // DATA ARRAYS FOR HIGH-PERFORMANCE INSTANCING
  // =========================================================================
  interface HillEntry {
    x: number;
    y: number;
    z: number;
    rx: number;
    h: number;
    rz: number;
    rotY: number;
    tintHex: number;
  }

  interface PalmEntry {
    x: number;
    y: number;
    z: number;
    height: number;
    rotY: number;
    frondTint: number;
    withTorches: boolean;
  }

  interface TorchEntry {
    x: number;
    y: number;
    z: number;
    scale: number;
    colorHex: number;
    phase: number;
  }

  interface BushEntry {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    rotY: number;
    colorHex: number;
  }

  interface WaterfallMistEntry {
    x: number;
    topY: number;
    z: number;
    dropH: number;
    speed: number;
    phase: number;
    size: number;
    driftX: number;
    driftZ: number;
  }

  const hills: HillEntry[] = [];
  const palms: PalmEntry[] = [];
  const branchTorches: TorchEntry[] = [];
  const bushes: BushEntry[] = [];
  const mistParticles: WaterfallMistEntry[] = [];

  const hillTints = [0x9ef0b0, 0x82e09d, 0x70cf96, 0xb2f5b8, 0x66c49a];
  const frondTints = [0xffffff, 0xd8ffda, 0xc4ffea, 0xe8ffbf, 0xb8f5d2];
  const bushColors = [0x1ea850, 0x2bc962, 0x158a4a, 0x42e078, 0x26b588];
  const torchFlameColors = [0xffa32e, 0x2cf4ff, 0xffd147, 0x58ffd6, 0xff7038];

  const registerPalm = (
    x: number,
    y: number,
    z: number,
    height: number,
    rotY: number,
    withTorches: boolean,
  ) => {
    palms.push({
      x,
      y,
      z,
      height,
      rotY,
      frondTint: frondTints[Math.floor(rand() * frondTints.length)],
      withTorches,
    });

    if (withTorches) {
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);
      // Crown world center after uniform scale by `height` and rotation `rotY`
      const crownLocalX = palmCurveOffset * height;
      const crownWorldX = x + crownLocalX * cosR;
      const crownWorldY = y + height;
      const crownWorldZ = z - crownLocalX * sinR;

      for (let a = 0; a < torchAnchors.length; a++) {
        const anchor = torchAnchors[a];
        const ax = anchor.x * height;
        const ay = anchor.y * height;
        const az = anchor.z * height;
        const wx = crownWorldX + ax * cosR + az * sinR;
        const wy = crownWorldY + ay;
        const wz = crownWorldZ - ax * sinR + az * cosR;
        branchTorches.push({
          x: wx,
          y: wy,
          z: wz,
          scale: Math.max(1.05, height * 0.068),
          colorHex: torchFlameColors[(palms.length + a) % torchFlameColors.length],
          phase: rand() * Math.PI * 2,
        });
      }
    }
  };

  // =========================================================================
  // 1. TROPICAL VALLEY & NEO JUNGLE SURROUNDING THE TRACK ROAD
  // =========================================================================
  for (const seg of layout.roadSegments) {
    const segLen = seg.endS - seg.startS;
    const stepS = 18;
    const steps = Math.floor(segLen / stepS);

    for (let i = 0; i <= steps; i++) {
      const s = seg.startS + i * stepS;
      const sample = sampleTrack(cfg, s);
      const distFromStart = Math.abs(signedLoopDist(s, 0, cfg.length));
      const inGrandstandZone = distFromStart < 138;
      const trackYaw = Math.atan2(sample.tangent.x, sample.tangent.z);

      for (const side of [-1, 1]) {
        // A. Roadside lush jungle ledge & BIG natural palm trees with neo-torches on branches!
        if (!inGrandstandZone) {
          // Leave a crisp scenic waterfall canyon gap right beneath the road edge so
          // cascading waterfalls flowing down from under the track are clearly visible!
          const ledgeLat = halfW + 22 + rand() * 5;
          const ledgePos = sample.pos.clone().addScaledVector(sample.right, side * ledgeLat);
          if (isClearOfTrackXZ(ledgePos, trackPts, halfW + 11)) {
            const ledgeTopY = sample.pos.y - 4.2 + (rand() - 0.5) * 2.2;
            const ledgeH = 48 + rand() * 14;
            const ledgeR = 13 + rand() * 5;
            hills.push({
              x: ledgePos.x,
              y: ledgeTopY - ledgeH * 0.5,
              z: ledgePos.z,
              rx: ledgeR,
              h: ledgeH,
              rz: ledgeR * (0.9 + rand() * 0.35),
              rotY: rand() * Math.PI * 2,
              tintHex: hillTints[Math.floor(rand() * hillTints.length)],
            });

            // Plant 1-2 big majestic curved palm trees with glowing neo-torches on their branches!
            const palmCount = rand() < 0.58 ? 2 : 1;
            for (let p = 0; p < palmCount; p++) {
              const pLat = halfW + 15.5 + p * 6.5 + rand() * 4.5;
              const pPos = sample.pos
                .clone()
                .addScaledVector(sample.right, side * pLat)
                .addScaledVector(sample.tangent, (rand() - 0.5) * 9);
              if (isClearOfTrackXZ(pPos, trackPts, halfW + 10.5)) {
                // Curve gently inward toward the road for dramatic tropical canopy framing!
                const inwardYaw = Math.atan2(-sample.right.x * side, -sample.right.z * side) + (rand() - 0.5) * 1.1;
                const palmH = 21 + rand() * 11;
                registerPalm(pPos.x, ledgeTopY - 0.6, pPos.z, palmH, inwardYaw, true);
              }
            }

            // Lush tropical ferns / jungle undergrowth shrubs around palm bases
            for (let u = 0; u < 2; u++) {
              const bPos = ledgePos
                .clone()
                .addScaledVector(sample.right, (rand() - 0.5) * 9)
                .addScaledVector(sample.tangent, (rand() - 0.5) * 9);
              bushes.push({
                x: bPos.x,
                y: ledgeTopY + 0.7,
                z: bPos.z,
                sx: 2.6 + rand() * 2.4,
                sy: 1.5 + rand() * 1.5,
                sz: 2.6 + rand() * 2.4,
                rotY: rand() * Math.PI * 2,
                colorHex: bushColors[Math.floor(rand() * bushColors.length)],
              });
            }
          }
        } else {
          // Behind the Start/Finish grandstands: lush tropical valley ridge with towering palms framing the stadium!
          if (i % 2 === 0) {
            const bgLat = halfW + 40 + rand() * 12;
            const bgPos = sample.pos.clone().addScaledVector(sample.right, side * bgLat);
            if (isClearOfTrackXZ(bgPos, trackPts, halfW + 24)) {
              const topY = sample.pos.y + 1.0 + rand() * 5;
              const h = 52 + rand() * 18;
              hills.push({
                x: bgPos.x,
                y: topY - h * 0.5,
                z: bgPos.z,
                rx: 18 + rand() * 7,
                h,
                rz: 18 + rand() * 7,
                rotY: rand() * Math.PI * 2,
                tintHex: hillTints[Math.floor(rand() * hillTints.length)],
              });
              const inwardYaw = Math.atan2(-sample.right.x * side, -sample.right.z * side) + (rand() - 0.5) * 0.9;
              registerPalm(bgPos.x, topY - 0.5, bgPos.z, 24 + rand() * 10, inwardYaw, true);
            }
          }
        }

        // B. Mid-valley towering tropical jungle cliffs & emerald peaks
        const midLat = inGrandstandZone
          ? halfW + 66 + rand() * 24
          : halfW + 46 + rand() * 24;
        const midPos = sample.pos.clone().addScaledVector(sample.right, side * midLat);
        if (isClearOfTrackXZ(midPos, trackPts, halfW + 24)) {
          const midTopY = sample.pos.y + 8 + rand() * 22;
          const midH = 72 + rand() * 34;
          const midR = 20 + rand() * 12;
          hills.push({
            x: midPos.x,
            y: midTopY - midH * 0.5,
            z: midPos.z,
            rx: midR,
            h: midH,
            rz: midR * (0.85 + rand() * 0.35),
            rotY: trackYaw + rand() * Math.PI,
            tintHex: hillTints[Math.floor(rand() * hillTints.length)],
          });

          // Giant crown palms perched atop the tropical jungle ridges
          if (rand() < 0.78) {
            registerPalm(
              midPos.x + (rand() - 0.5) * 6,
              midTopY - 1.0,
              midPos.z + (rand() - 0.5) * 6,
              22 + rand() * 12,
              rand() * Math.PI * 2,
              rand() < 0.65,
            );
          }
        }

        // C. Far dramatic tropical valley mountains framing the horizon
        if (i % 2 === 0) {
          const farLat = halfW + 98 + rand() * 52;
          const farPos = sample.pos.clone().addScaledVector(sample.right, side * farLat);
          if (isClearOfTrackXZ(farPos, trackPts, halfW + 36)) {
            const farTopY = sample.pos.y + 22 + rand() * 44;
            const farH = 110 + rand() * 48;
            const farR = 32 + rand() * 18;
            hills.push({
              x: farPos.x,
              y: farTopY - farH * 0.5,
              z: farPos.z,
              rx: farR,
              h: farH,
              rz: farR * (0.85 + rand() * 0.35),
              rotY: rand() * Math.PI * 2,
              tintHex: hillTints[Math.floor(rand() * hillTints.length)],
            });
          }
        }
      }
    }
  }

  // =========================================================================
  // 1B. UNDER-ROAD WOODEN PILLARS ON LEFT & RIGHT EDGES OF THE ROAD
  // =========================================================================
  interface OasisWoodPillar {
    x: number;
    y: number;
    z: number;
    h: number;
    rotY: number;
  }
  const oasisWoodPillars: OasisWoodPillar[] = [];
  const oasisCrossBeams: Array<{ x: number; y: number; z: number; rotY: number }> = [];
  const oasisPillarFloorY = -68;

  for (const seg of layout.roadSegments) {
    const segLen = seg.endS - seg.startS;
    const stepS = 24;
    const count = Math.max(2, Math.floor((segLen - 10) / stepS));
    for (let i = 0; i <= count; i++) {
      const s = seg.startS + 5 + (count > 0 ? (i / count) * (segLen - 10) : 0);
      const sample = sampleTrack(cfg, s);
      const trackYaw = Math.atan2(sample.tangent.x, sample.tangent.z);
      const topY = sample.pos.y - 0.36;
      const pHeight = Math.max(30, topY - oasisPillarFloorY);

      oasisCrossBeams.push({
        x: sample.pos.x,
        y: topY - 1.15,
        z: sample.pos.z,
        rotY: trackYaw,
      });

      for (const side of [-1, 1]) {
        const edgePos = sample.pos.clone().addScaledVector(sample.right, side * (halfW - 1.35));
        oasisWoodPillars.push({
          x: edgePos.x,
          y: topY - pHeight * 0.5,
          z: edgePos.z,
          h: pHeight,
          rotY: trackYaw,
        });
      }
    }
  }

  if (oasisWoodPillars.length > 0) {
    const woodLogGeo = new THREE.CylinderGeometry(1.12, 1.42, 1, 10);
    const woodLogMat = new THREE.MeshStandardMaterial({
      map: tex.palmBarkMap,
      color: 0xc99a70,
      roughness: 0.82,
      metalness: 0.06,
    });
    const woodCollarGeo = new THREE.CylinderGeometry(1.52, 1.52, 1.35, 10);
    const woodCollarMat = new THREE.MeshStandardMaterial({
      color: 0x4f3420,
      roughness: 0.72,
      metalness: 0.12,
    });
    const woodNeonRingGeo = new THREE.TorusGeometry(1.42, 0.14, 8, 16);
    woodNeonRingGeo.rotateX(Math.PI / 2);
    const woodNeonRingMat = new THREE.MeshBasicMaterial({ color: 0x58ffd6 });

    const logMesh = new THREE.InstancedMesh(woodLogGeo, woodLogMat, oasisWoodPillars.length);
    const collarMesh = new THREE.InstancedMesh(woodCollarGeo, woodCollarMat, oasisWoodPillars.length);
    const ringMesh = new THREE.InstancedMesh(woodNeonRingGeo, woodNeonRingMat, oasisWoodPillars.length);

    for (let i = 0; i < oasisWoodPillars.length; i++) {
      const p = oasisWoodPillars[i];
      const topY = p.y + p.h * 0.5;
      dummy.rotation.set(0, p.rotY, 0);

      dummy.position.set(p.x, p.y, p.z);
      dummy.scale.set(1, p.h, 1);
      dummy.updateMatrix();
      logMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, topY - 0.8, p.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      collarMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, topY - 2.6, p.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      ringMesh.setMatrixAt(i, dummy.matrix);
    }
    logMesh.instanceMatrix.needsUpdate = true;
    collarMesh.instanceMatrix.needsUpdate = true;
    ringMesh.instanceMatrix.needsUpdate = true;
    trackGroup.add(logMesh, collarMesh, ringMesh);

    const beamGeo = new THREE.BoxGeometry(cfg.roadWidth - 1.2, 1.2, 1.5);
    const beamMesh = new THREE.InstancedMesh(beamGeo, woodCollarMat, oasisCrossBeams.length);
    for (let i = 0; i < oasisCrossBeams.length; i++) {
      const cb = oasisCrossBeams[i];
      dummy.position.set(cb.x, cb.y, cb.z);
      dummy.rotation.set(0, cb.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      beamMesh.setMatrixAt(i, dummy.matrix);
    }
    beamMesh.instanceMatrix.needsUpdate = true;
    trackGroup.add(beamMesh);
  }

  // =========================================================================
  // 1C. RICH ENVIRONMENT BACKGROUND: PANORAMIC NEO-JUNGLE WITH NEON LIGHTS
  // =========================================================================
  interface NeoLightEntry {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    colorHex: number;
  }
  const neoJungleLights: NeoLightEntry[] = [];
  const neoLightPalette = [0x2cf4ff, 0x58ffd6, 0xff3ca6, 0xffd147, 0x42ff8c, 0x7c5cff];

  // Outer panoramic jungle mountains, giant palm groves & glowing neon flora spires
  const bgJungleCount = 120;
  for (let i = 0; i < bgJungleCount; i++) {
    const ang = (i / bgJungleCount) * Math.PI * 2 + (rand() - 0.5) * 0.08;
    const tier = i % 3;
    const radius = tier === 0 ? 235 + rand() * 95 : tier === 1 ? 355 + rand() * 115 : 495 + rand() * 135;
    const jx = centroid.x + Math.cos(ang) * radius;
    const jz = centroid.z + Math.sin(ang) * radius;
    const jPos = new THREE.Vector3(jx, 0, jz);
    if (!isClearOfTrackXZ(jPos, trackPts, halfW + 48)) continue;

    const h = (85 + rand() * 80) * (tier === 2 ? 1.35 : 1.0);
    const rx = (34 + rand() * 24) * (tier === 2 ? 1.25 : 1.0);
    const topY = -66 + h;
    hills.push({
      x: jx,
      y: -66 + h * 0.5,
      z: jz,
      rx,
      h,
      rz: rx * (0.85 + rand() * 0.3),
      rotY: rand() * Math.PI * 2,
      tintHex: hillTints[Math.floor(rand() * hillTints.length)],
    });

    // Giant jungle palms perched on the ridges
    if (rand() < 0.72) {
      const palmH = 26 + rand() * 18;
      registerPalm(
        jx + (rand() - 0.5) * rx * 0.45,
        topY - 2.0,
        jz + (rand() - 0.5) * rx * 0.45,
        palmH,
        rand() * Math.PI * 2,
        false,
      );
    }

    // Glowing bioluminescent neon jungle lights / crystal totems across the canopy & ridges
    const lightsHere = 3 + Math.floor(rand() * 3);
    for (let k = 0; k < lightsHere; k++) {
      const lx = jx + (rand() - 0.5) * rx * 1.15;
      const lz = jz + (rand() - 0.5) * rx * 1.15;
      const isSpire = k === 0;
      const ly = isSpire ? topY + 6 + rand() * 10 : topY - 10 + rand() * 22;
      neoJungleLights.push({
        x: lx,
        y: ly,
        z: lz,
        sx: isSpire ? 2.4 + rand() * 1.8 : 2.8 + rand() * 2.6,
        sy: isSpire ? 11 + rand() * 12 : 2.8 + rand() * 2.6,
        sz: isSpire ? 2.4 + rand() * 1.8 : 2.8 + rand() * 2.6,
        colorHex: neoLightPalette[(i + k) % neoLightPalette.length],
      });
    }
  }

  // Also scatter glowing bioluminescent neon light orbs along the inner jungle valley floor
  for (let i = 0; i < 90; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 80 + rand() * 360;
    const lx = centroid.x + Math.cos(ang) * rad;
    const lz = centroid.z + Math.sin(ang) * rad;
    neoJungleLights.push({
      x: lx,
      y: -58 + rand() * 24,
      z: lz,
      sx: 2.4 + rand() * 2.8,
      sy: 3.4 + rand() * 5.2,
      sz: 2.4 + rand() * 2.8,
      colorHex: neoLightPalette[i % neoLightPalette.length],
    });
  }

  if (neoJungleLights.length > 0) {
    const neoOrbGeo = new THREE.OctahedronGeometry(1.0, 1);
    const neoOrbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const neoOrbMesh = new THREE.InstancedMesh(neoOrbGeo, neoOrbMat, neoJungleLights.length);
    for (let i = 0; i < neoJungleLights.length; i++) {
      const nl = neoJungleLights[i];
      dummy.position.set(nl.x, nl.y, nl.z);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.scale.set(nl.sx, nl.sy, nl.sz);
      dummy.updateMatrix();
      neoOrbMesh.setMatrixAt(i, dummy.matrix);
      neoOrbMesh.setColorAt(i, colorTmp.setHex(nl.colorHex));
    }
    neoOrbMesh.instanceMatrix.needsUpdate = true;
    if (neoOrbMesh.instanceColor) neoOrbMesh.instanceColor.needsUpdate = true;
    trackGroup.add(neoOrbMesh);
  }

  // =========================================================================
  // 2. WATERFALLS FLOWING DOWN FROM UNDER THE TRACK EDGES
  // =========================================================================
  const waterfallMat = new THREE.MeshStandardMaterial({
    map: tex.waterfallMap,
    emissiveMap: tex.waterfallMap,
    emissive: new THREE.Color(0x58f2ff),
    emissiveIntensity: 0.72,
    transparent: true,
    opacity: 0.88,
    roughness: 0.14,
    metalness: 0.08,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const sluiceLipMat = new THREE.MeshStandardMaterial({
    color: 0x164a5e,
    emissive: 0x2cf4ff,
    emissiveIntensity: 0.82,
    roughness: 0.25,
    metalness: 0.5,
  });

  interface WaterfallEntry {
    x: number;
    y: number;
    z: number;
    rotY: number;
    width: number;
    height: number;
    flipSide: number;
  }

  const waterfalls: WaterfallEntry[] = [];
  const sluiceLips: Array<{ x: number; y: number; z: number; rotY: number; len: number }> = [];

  for (const seg of layout.roadSegments) {
    const segLen = seg.endS - seg.startS;
    const wfStep = 20;
    const wfCount = Math.max(4, Math.floor(segLen / wfStep));

    for (let i = 0; i <= wfCount; i++) {
      const s = seg.startS + i * wfStep + 5;
      if (s > seg.endS - 3) continue;
      const sample = sampleTrack(cfg, s);
      const trackYaw = Math.atan2(sample.tangent.x, sample.tangent.z);

      for (const side of [-1, 1]) {
        const edgePos = sample.pos.clone().addScaledVector(sample.right, side * (halfW - 0.1));
        const wfWidth = 11.5 + (i % 3) * 3.5;
        const wfHeight = 76 + (i % 2) * 14;

        // Waterfall geometry local +X spills outward, local Z is width along track tangent
        // When rotY = trackYaw: local +Z = +tangent, local +X = up × tangent = -right.
        // So to spill toward `side * right`, scale X by `-side`!
        waterfalls.push({
          x: edgePos.x,
          y: sample.pos.y - 0.35,
          z: edgePos.z,
          rotY: trackYaw,
          width: wfWidth,
          height: wfHeight,
          flipSide: -side,
        });

        // Glowing aqueduct spill-lip tucked right under the road edge
        sluiceLips.push({
          x: edgePos.x,
          y: sample.pos.y - 0.4,
          z: edgePos.z,
          rotY: trackYaw,
          len: wfWidth + 1.2,
        });

        // Spawn 3 animated floating/falling waterfall mist & foam puffs per waterfall!
        for (let m = 0; m < 3; m++) {
          const along = (rand() - 0.5) * wfWidth * 0.85;
          const mPos = edgePos
            .clone()
            .addScaledVector(sample.tangent, along)
            .addScaledVector(sample.right, side * (1.2 + rand() * 3.2));
          mistParticles.push({
            x: mPos.x,
            topY: sample.pos.y - 1.0,
            z: mPos.z,
            dropH: wfHeight * 0.82,
            speed: 14 + rand() * 12,
            phase: rand() * 100,
            size: 1.4 + rand() * 1.8,
            driftX: sample.right.x * side * (0.4 + rand() * 0.5),
            driftZ: sample.right.z * side * (0.4 + rand() * 0.5),
          });
        }
      }
    }
  }

  if (waterfalls.length > 0) {
    const wfMesh = new THREE.InstancedMesh(waterfallGeo, waterfallMat, waterfalls.length);
    wfMesh.frustumCulled = false;
    for (let i = 0; i < waterfalls.length; i++) {
      const wf = waterfalls[i];
      dummy.position.set(wf.x, wf.y, wf.z);
      dummy.rotation.set(0, wf.rotY, 0);
      dummy.scale.set(wf.flipSide * wf.height * 0.38, wf.height, wf.width);
      dummy.updateMatrix();
      wfMesh.setMatrixAt(i, dummy.matrix);
    }
    wfMesh.instanceMatrix.needsUpdate = true;
    trackGroup.add(wfMesh);
  }

  if (sluiceLips.length > 0) {
    const lipGeo = new THREE.BoxGeometry(1.1, 0.55, 1.0);
    const lipMesh = new THREE.InstancedMesh(lipGeo, sluiceLipMat, sluiceLips.length);
    for (let i = 0; i < sluiceLips.length; i++) {
      const lip = sluiceLips[i];
      dummy.position.set(lip.x, lip.y, lip.z);
      dummy.rotation.set(0, lip.rotY, 0);
      dummy.scale.set(1, 1, lip.len);
      dummy.updateMatrix();
      lipMesh.setMatrixAt(i, dummy.matrix);
    }
    lipMesh.instanceMatrix.needsUpdate = true;
    trackGroup.add(lipMesh);
  }

  // 2B. Full-width waterfalls cascading directly from under the road edges before & after Air Zones
  const edgeCliffMat = new THREE.MeshStandardMaterial({
    map: tex.jungleTerrainMap,
    roughness: 0.86,
    metalness: 0.04,
  });
  const edgeWfW = cfg.roadWidth + 2.8;
  const edgeWfH = 84;
  const edgeCliffGeo = new THREE.BoxGeometry(edgeWfW + 1.2, edgeWfH, 7.2);
  const edgeLipGeo = new THREE.BoxGeometry(edgeWfW + 0.8, 0.65, 1.3);

  for (const zone of layout.airZones) {
    const edgeSpecs: Array<{ s: number; dir: number }> = [
      { s: zone.startS, dir: 1 },
      { s: zone.endS, dir: -1 },
    ];
    for (const edge of edgeSpecs) {
      const sample = sampleTrack(cfg, edge.s);
      const outDir = sample.tangent.clone().multiplyScalar(edge.dir);
      const edgeGroup = new THREE.Group();
      edgeGroup.position.copy(sample.pos);
      edgeGroup.lookAt(sample.pos.clone().add(outDir));

      // Mossy tropical cliff bulkhead tucked behind the waterfall under the road slab
      const cliff = new THREE.Mesh(edgeCliffGeo, edgeCliffMat);
      cliff.position.set(0, -0.35 - edgeWfH * 0.5, -4.6);
      edgeGroup.add(cliff);

      // Glowing turquoise aqueduct spill lip tucked right under the road edge
      const lip = new THREE.Mesh(edgeLipGeo, sluiceLipMat);
      lip.position.set(0, -0.42, -0.35);
      edgeGroup.add(lip);

      // Layered cascading waterfall sheets pouring outward & plunging into the valley below
      const sheetOffsets: Array<{ z: number; scaleX: number; widthScale: number }> = [
        { z: -0.2, scaleX: edgeWfH * 0.14, widthScale: 1.02 },
        { z: 0.25, scaleX: edgeWfH * 0.2, widthScale: 0.96 },
      ];
      for (const sh of sheetOffsets) {
        const wfSheet = new THREE.Mesh(waterfallGeo, waterfallMat);
        wfSheet.position.set(0, -0.35, sh.z);
        // Rotate so waterfallGeo local +X (outward spill) points along +Z (into air zone)
        // and local Z (width) aligns with X (across the road width)
        wfSheet.rotation.y = -Math.PI / 2;
        wfSheet.scale.set(sh.scaleX, edgeWfH, edgeWfW * sh.widthScale);
        edgeGroup.add(wfSheet);
      }

      trackGroup.add(edgeGroup);

      // Animated falling waterfall mist & foam puffs cascading down the front of the road edge
      for (let m = 0; m < 8; m++) {
        const lat = ((m + 0.5) / 8 - 0.5) * (edgeWfW * 0.88);
        const mPos = sample.pos
          .clone()
          .addScaledVector(sample.right, lat)
          .addScaledVector(outDir, 1.2 + rand() * 2.4);
        mistParticles.push({
          x: mPos.x,
          topY: sample.pos.y - 1.0,
          z: mPos.z,
          dropH: edgeWfH * 0.78,
          speed: 14 + rand() * 11,
          phase: rand() * 100,
          size: 1.5 + rand() * 1.9,
          driftX: outDir.x * (0.45 + rand() * 0.45),
          driftZ: outDir.z * (0.45 + rand() * 0.45),
        });
      }
    }
  }

  // =========================================================================
  // 3. AIR ZONE SKY VIEW: VAST TROPICAL JUNGLE CANOPY FAR BELOW + FLOATING CLOUDS
  // =========================================================================
  const valleyFloorY = -66;

  // 3A. Expansive panoramic jungle valley floor stretching beneath the whole circuit
  const valleyGeo = new THREE.PlaneGeometry(1650, 1650, 1, 1);
  valleyGeo.rotateX(-Math.PI / 2);
  const valleyMat = new THREE.MeshStandardMaterial({
    map: tex.aerialJungleMap,
    roughness: 0.88,
    metalness: 0.04,
  });
  const valleyFloor = new THREE.Mesh(valleyGeo, valleyMat);
  valleyFloor.position.set(centroid.x, valleyFloorY, centroid.z);
  trackGroup.add(valleyFloor);

  // 3B. Shimmering turquoise jungle rivers meandering far below BOTH Air Zones
  const lagoonMat = new THREE.MeshStandardMaterial({
    map: tex.lagoonWaterMap,
    emissive: new THREE.Color(0x1cc8e8),
    emissiveIntensity: 0.42,
    roughness: 0.2,
    metalness: 0.25,
  });

  // Aerial jungle palm canopies & fluffy sky clouds for Air Zones
  interface AerialCanopyEntry {
    x: number;
    y: number;
    z: number;
    scale: number;
    rotY: number;
    tintHex: number;
  }

  interface SkyCloudEntry {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    rotY: number;
    phase: number;
    baseY: number;
  }

  const aerialCanopies: AerialCanopyEntry[] = [];
  const skyClouds: SkyCloudEntry[] = [];
  const aerialTints = [0xffffff, 0xd4ffda, 0xbcf7d8, 0xe8ffcc, 0x9ef0b8, 0xc9ffe8];

  for (const zone of layout.airZones) {
    const zoneLen = zone.endS - zone.startS;
    const stepS = 18;
    const steps = Math.floor(zoneLen / stepS);

    // Build a continuous glowing turquoise river ribbon far below this Air Zone
    const riverPositions: number[] = [];
    const riverUvs: number[] = [];
    const riverIndices: number[] = [];
    const riverHalfW = 24;

    for (let i = 0; i <= steps; i++) {
      const s = zone.startS + (i / steps) * zoneLen;
      const sample = sampleTrack(cfg, s);
      const meander = Math.sin(i * 0.42 + zone.index * 1.9) * 20;
      const rCenter = sample.pos.clone().addScaledVector(sample.right, meander);
      const pL = rCenter.clone().addScaledVector(sample.right, -riverHalfW);
      const pR = rCenter.clone().addScaledVector(sample.right, riverHalfW);
      const ry = valleyFloorY + 0.7;

      riverPositions.push(pL.x, ry, pL.z, pR.x, ry, pR.z);
      riverUvs.push(0, i * 0.45, 1, i * 0.45);
      if (i < steps) {
        const b = i * 2;
        riverIndices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }

      // Scatter hundreds of feathery aerial palm tree crowns across the deep jungle floor far below!
      // Gives a sweeping, genuine "flying high in the sky over an endless tropical rainforest" view!
      const latSlots = [-185, -145, -110, -78, -50, -28, 28, 50, 78, 110, 145, 185];
      for (const baseLat of latSlots) {
        if (rand() < 0.18) continue;
        const lat = baseLat + (rand() - 0.5) * 18;
        const tPos = sample.pos.clone().addScaledVector(sample.right, lat);
        aerialCanopies.push({
          x: tPos.x + (rand() - 0.5) * 10,
          y: valleyFloorY + 6.5 + rand() * 6.5,
          z: tPos.z + (rand() - 0.5) * 10,
          scale: 16 + rand() * 13,
          rotY: rand() * Math.PI * 2,
          tintHex: aerialTints[Math.floor(rand() * aerialTints.length)],
        });
      }

      // Distant hazy tropical mountain ridges ringing the far horizon (kept well back so the sky feels huge!)
      if (i % 3 === 0) {
        for (const side of [-1, 1]) {
          const peakLat = side * (210 + rand() * 75);
          const peakPos = sample.pos.clone().addScaledVector(sample.right, peakLat);
          const peakH = 95 + rand() * 65;
          const peakR = 52 + rand() * 28;
          hills.push({
            x: peakPos.x,
            y: valleyFloorY + peakH * 0.46,
            z: peakPos.z,
            rx: peakR,
            h: peakH,
            rz: peakR * (0.85 + rand() * 0.3),
            rotY: rand() * Math.PI * 2,
            tintHex: hillTints[Math.floor(rand() * hillTints.length)],
          });
        }
      }

      // Soft puffy sky-cloud clusters drifting far out to the sides & gently beneath the sky corridor
      // (kept well clear of the rings & camera so the jungle panorama below stays unobstructed!)
      if (i % 3 === 0) {
        for (const side of [-1, 1]) {
          const cLat = side * (62 + rand() * 65);
          const cPos = sample.pos.clone().addScaledVector(sample.right, cLat);
          const cy = sample.pos.y - 14 + (rand() - 0.4) * 26;
          // 3 overlapping soft puffs per cloud cluster
          for (let puff = 0; puff < 3; puff++) {
            const ox = (puff - 1) * 7.5 + (rand() - 0.5) * 3;
            const oy = puff === 1 ? 2.2 : 0;
            const oz = (rand() - 0.5) * 6;
            const sc = puff === 1 ? 1.15 : 0.85;
            skyClouds.push({
              x: cPos.x + ox,
              y: cy + oy,
              z: cPos.z + oz,
              sx: (9.5 + rand() * 5) * sc,
              sy: (4.8 + rand() * 2.4) * sc,
              sz: (8.5 + rand() * 4.5) * sc,
              rotY: rand() * Math.PI,
              phase: rand() * Math.PI * 2,
              baseY: cy + oy,
            });
          }
        }
      }
    }

    const riverGeo = new THREE.BufferGeometry();
    riverGeo.setAttribute('position', new THREE.Float32BufferAttribute(riverPositions, 3));
    riverGeo.setAttribute('uv', new THREE.Float32BufferAttribute(riverUvs, 2));
    riverGeo.setIndex(riverIndices);
    riverGeo.computeVertexNormals();
    trackGroup.add(new THREE.Mesh(riverGeo, lagoonMat));
  }

  // =========================================================================
  // INSTANTIATE ALL TROPICAL VALLEY, PALM, TORCH, AERIAL CANOPY & CLOUD MESHES
  // =========================================================================

  // 1. Tropical Valley Hills & Mossy Cliffs (1 draw call)
  if (hills.length > 0) {
    const hillMat = new THREE.MeshStandardMaterial({
      map: tex.jungleTerrainMap,
      roughness: 0.82,
      metalness: 0.05,
    });
    const hillMesh = new THREE.InstancedMesh(hillGeo, hillMat, hills.length);
    for (let i = 0; i < hills.length; i++) {
      const h = hills[i];
      dummy.position.set(h.x, h.y, h.z);
      dummy.rotation.set(0, h.rotY, 0);
      dummy.scale.set(h.rx, h.h, h.rz);
      dummy.updateMatrix();
      hillMesh.setMatrixAt(i, dummy.matrix);
      hillMesh.setColorAt(i, colorTmp.setHex(h.tintHex));
    }
    hillMesh.instanceMatrix.needsUpdate = true;
    if (hillMesh.instanceColor) hillMesh.instanceColor.needsUpdate = true;
    trackGroup.add(hillMesh);
  }

  // 2. Natural Big Curved Palm Trees — Trunks & Lush Frond Crowns (2 draw calls total!)
  const frondMat = new THREE.MeshStandardMaterial({
    map: tex.palmFrondMap,
    roughness: 0.58,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  if (palms.length > 0) {
    const barkMat = new THREE.MeshStandardMaterial({
      map: tex.palmBarkMap,
      roughness: 0.85,
      metalness: 0.04,
    });

    const trunkMesh = new THREE.InstancedMesh(palmTrunkGeo, barkMat, palms.length);
    const crownMesh = new THREE.InstancedMesh(palmCrownGeo, frondMat, palms.length);

    for (let i = 0; i < palms.length; i++) {
      const p = palms[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.set(p.height, p.height, p.height);
      dummy.updateMatrix();
      trunkMesh.setMatrixAt(i, dummy.matrix);

      // Crown sits cleanly at the curved top tip of the trunk
      const cosR = Math.cos(p.rotY);
      const sinR = Math.sin(p.rotY);
      const topLocalX = palmCurveOffset * p.height;
      dummy.position.set(
        p.x + topLocalX * cosR,
        p.y + p.height,
        p.z - topLocalX * sinR,
      );
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.set(p.height, p.height, p.height);
      dummy.updateMatrix();
      crownMesh.setMatrixAt(i, dummy.matrix);
      crownMesh.setColorAt(i, colorTmp.setHex(p.frondTint));
    }
    trunkMesh.instanceMatrix.needsUpdate = true;
    crownMesh.instanceMatrix.needsUpdate = true;
    if (crownMesh.instanceColor) crownMesh.instanceColor.needsUpdate = true;
    trackGroup.add(trunkMesh, crownMesh);
  }

  // 3. Tropical Jungle Undergrowth Bushes (1 draw call)
  if (bushes.length > 0) {
    const bushGeo = new THREE.DodecahedronGeometry(1.0, 1);
    const bushMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.04,
    });
    const bushMesh = new THREE.InstancedMesh(bushGeo, bushMat, bushes.length);
    for (let i = 0; i < bushes.length; i++) {
      const b = bushes[i];
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, b.rotY, 0);
      dummy.scale.set(b.sx, b.sy, b.sz);
      dummy.updateMatrix();
      bushMesh.setMatrixAt(i, dummy.matrix);
      bushMesh.setColorAt(i, colorTmp.setHex(b.colorHex));
    }
    bushMesh.instanceMatrix.needsUpdate = true;
    if (bushMesh.instanceColor) bushMesh.instanceColor.needsUpdate = true;
    trackGroup.add(bushMesh);
  }

  // 4. Aerial Jungle Palm Crowns Far Below Air Zones (1 draw call — real palm silhouettes from above!)
  if (aerialCanopies.length > 0) {
    const aerialMesh = new THREE.InstancedMesh(palmCrownGeo, frondMat, aerialCanopies.length);
    for (let i = 0; i < aerialCanopies.length; i++) {
      const c = aerialCanopies[i];
      dummy.position.set(c.x, c.y, c.z);
      dummy.rotation.set(0, c.rotY, 0);
      dummy.scale.set(c.scale, c.scale * 0.75, c.scale);
      dummy.updateMatrix();
      aerialMesh.setMatrixAt(i, dummy.matrix);
      aerialMesh.setColorAt(i, colorTmp.setHex(c.tintHex));
    }
    aerialMesh.instanceMatrix.needsUpdate = true;
    if (aerialMesh.instanceColor) aerialMesh.instanceColor.needsUpdate = true;
    trackGroup.add(aerialMesh);
  }

  // 5. Soft Fluffy Sky Clouds in the Air Zones (1 draw call)
  let cloudMesh: THREE.InstancedMesh | null = null;
  if (skyClouds.length > 0) {
    const cloudGeo = new THREE.IcosahedronGeometry(1.0, 1);
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xfff5ee,
      emissive: 0xffd2b3,
      emissiveIntensity: 0.18,
      transparent: true,
      opacity: 0.56,
      roughness: 0.96,
      metalness: 0.0,
      depthWrite: false,
    });
    cloudMesh = new THREE.InstancedMesh(cloudGeo, cloudMat, skyClouds.length);
    cloudMesh.frustumCulled = false;
    for (let i = 0; i < skyClouds.length; i++) {
      const cl = skyClouds[i];
      dummy.position.set(cl.x, cl.y, cl.z);
      dummy.rotation.set(0, cl.rotY, 0);
      dummy.scale.set(cl.sx, cl.sy, cl.sz);
      dummy.updateMatrix();
      cloudMesh.setMatrixAt(i, dummy.matrix);
    }
    cloudMesh.instanceMatrix.needsUpdate = true;
    trackGroup.add(cloudMesh);
  }

  // 6. Animated Waterfall Mist & Foam Puffs Drifting Downward (1 draw call)
  let mistMesh: THREE.InstancedMesh | null = null;
  if (mistParticles.length > 0) {
    const mistGeo = new THREE.DodecahedronGeometry(0.75, 0);
    const mistMat = new THREE.MeshBasicMaterial({
      color: 0xbefbff,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    });
    mistMesh = new THREE.InstancedMesh(mistGeo, mistMat, mistParticles.length);
    mistMesh.frustumCulled = false;
    for (let i = 0; i < mistParticles.length; i++) {
      const m = mistParticles[i];
      dummy.position.set(m.x, m.topY - (m.phase % m.dropH), m.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(m.size, m.size, m.size);
      dummy.updateMatrix();
      mistMesh.setMatrixAt(i, dummy.matrix);
    }
    mistMesh.instanceMatrix.needsUpdate = true;
    trackGroup.add(mistMesh);
  }

  // =========================================================================
  // 4. START / FINISH ZONE: BIG ROAD OF BIG BENCHES / GRANDSTANDS,
  //    GLOWING NEO-TORCHES & PLASMA SCREENS SHOWING "FLYING FORMULA" LOGO
  // =========================================================================
  const standStructMat = new THREE.MeshStandardMaterial({
    color: 0x162d38,
    metalness: 0.45,
    roughness: 0.42,
  });
  const woodAccentMat = new THREE.MeshStandardMaterial({
    color: 0x5c3e26,
    metalness: 0.12,
    roughness: 0.68,
  });
  const benchMat = new THREE.MeshStandardMaterial({
    map: tex.benchCrowdMap,
    emissiveMap: tex.benchCrowdMap,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.58,
    roughness: 0.48,
    metalness: 0.15,
  });
  const aquaNeonMat = new THREE.MeshStandardMaterial({
    color: 0x58ffd6,
    emissive: 0x2cf4ff,
    emissiveIntensity: 1.2,
    roughness: 0.2,
  });
  const goldNeonMat = new THREE.MeshStandardMaterial({
    color: 0xffd147,
    emissive: 0xff9f2e,
    emissiveIntensity: 1.2,
    roughness: 0.2,
  });

  const bayLen = 28;
  const deckGeo = new THREE.BoxGeometry(15.5, 1.3, bayLen);
  const benchTierGeo = new THREE.BoxGeometry(2.5, 1.35, bayLen - 0.8);
  const backWallGeo = new THREE.BoxGeometry(1.1, 10.5, bayLen);
  const roofGeo = new THREE.BoxGeometry(16.8, 0.8, bayLen + 0.4);
  const roofStripGeo = new THREE.BoxGeometry(0.44, 0.44, bayLen + 0.2);
  const pillarSupportGeo = new THREE.BoxGeometry(1.3, 24, 1.5);

  // Neo-Torch Pylons lining the Start/Finish zone (added to branchTorches for unified flame animation!)
  const torchPylonGeo = new THREE.CylinderGeometry(0.42, 0.68, 7.2, 8);
  const torchBowlGeo = new THREE.CylinderGeometry(1.05, 0.52, 0.9, 8);
  const torchCollarGeo = new THREE.TorusGeometry(0.62, 0.12, 8, 16);

  const bayStartS = -98;
  const bayCount = 8;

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

      // Under-deck structural columns descending into the tropical valley
      const supF = new THREE.Mesh(pillarSupportGeo, standStructMat);
      supF.position.set(0, -12, bayLen * 0.36);
      const supB = new THREE.Mesh(pillarSupportGeo, standStructMat);
      supB.position.set(0, -12, -bayLen * 0.36);
      bay.add(supF, supB);

      // Base grandstand platform
      const deck = new THREE.Mesh(deckGeo, standStructMat);
      deck.position.set(0, 0.2, 0);
      bay.add(deck);

      // Glowing neon safety barrier along front edge facing the track road
      const frontBar = new THREE.Mesh(roofStripGeo, b % 2 === 0 ? aquaNeonMat : goldNeonMat);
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

      // Back stadium wall with warm tropical wood-teak framing
      const backWall = new THREE.Mesh(backWallGeo, woodAccentMat);
      backWall.position.set(outwardDir * 7.2, 5.8, 0);
      bay.add(backWall);

      // Cantilevered tropical-futuristic stadium roof canopy
      const roof = new THREE.Mesh(roofGeo, standStructMat);
      roof.position.set(outwardDir * 0.4, 11.4, 0);
      roof.rotation.z = outwardDir * -0.1;
      bay.add(roof);

      // Glowing aqua neon canopy leading edge
      const canopyGlow = new THREE.Mesh(roofStripGeo, aquaNeonMat);
      canopyGlow.position.set(roadDir * 7.6, 10.6, 0);
      bay.add(canopyGlow);

      trackGroup.add(bay);

      // Tall sculpted Neo-Torch Pylon standing between grandstand bays right along the track!
      const torchS = s - bayLen * 0.5 - 0.6;
      const tSample = sampleTrack(cfg, torchS);
      const tPos = tSample.pos.clone().addScaledVector(tSample.right, side * (halfW + 2.3));
      const pylonGroup = new THREE.Group();
      pylonGroup.position.set(tPos.x, tSample.pos.y, tPos.z);

      const post = new THREE.Mesh(torchPylonGeo, standStructMat);
      post.position.y = 3.6;
      const bowl = new THREE.Mesh(torchBowlGeo, woodAccentMat);
      bowl.position.y = 7.4;
      const collar = new THREE.Mesh(torchCollarGeo, b % 2 === 0 ? aquaNeonMat : goldNeonMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = 6.95;
      pylonGroup.add(post, bowl, collar);
      trackGroup.add(pylonGroup);

      // Register the blazing neo-torch flame at the top of the pylon
      branchTorches.push({
        x: tPos.x,
        y: tSample.pos.y + 8.7,
        z: tPos.z,
        scale: 1.55,
        colorHex: b % 2 === 0 ? 0xffa32e : 0x2cf4ff,
        phase: b * 0.9 + (side > 0 ? 1.4 : 0),
      });
    }
  }

  // Instantiate ALL Neo-Torches (both on palm tree branches AND on Start/Finish pylons!)
  let torchFlameMesh: THREE.InstancedMesh | null = null;
  if (branchTorches.length > 0) {
    // Torch sconce / bronze bracket under every branch torch
    const holderGeo = new THREE.CylinderGeometry(0.28, 0.14, 0.85, 6);
    const holderMat = new THREE.MeshStandardMaterial({
      color: 0x2a2430,
      metalness: 0.72,
      roughness: 0.35,
    });
    const holderMesh = new THREE.InstancedMesh(holderGeo, holderMat, branchTorches.length);

    // Faceted glowing neo-torch flame crystal/fire core
    const flameGeo = new THREE.OctahedronGeometry(0.62, 0);
    flameGeo.scale(0.75, 1.55, 0.75);
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
    });
    torchFlameMesh = new THREE.InstancedMesh(flameGeo, flameMat, branchTorches.length);
    torchFlameMesh.frustumCulled = false;

    for (let i = 0; i < branchTorches.length; i++) {
      const tr = branchTorches[i];
      dummy.position.set(tr.x, tr.y - 0.55 * tr.scale, tr.z);
      dummy.rotation.set(0, tr.phase, 0);
      dummy.scale.set(tr.scale, tr.scale, tr.scale);
      dummy.updateMatrix();
      holderMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tr.x, tr.y, tr.z);
      dummy.rotation.set(0, tr.phase, 0);
      dummy.scale.set(tr.scale, tr.scale, tr.scale);
      dummy.updateMatrix();
      torchFlameMesh.setMatrixAt(i, dummy.matrix);
      torchFlameMesh.setColorAt(i, colorTmp.setHex(tr.colorHex));
    }
    holderMesh.instanceMatrix.needsUpdate = true;
    torchFlameMesh.instanceMatrix.needsUpdate = true;
    if (torchFlameMesh.instanceColor) torchFlameMesh.instanceColor.needsUpdate = true;
    trackGroup.add(holderMesh, torchFlameMesh);
  }

  // =========================================================================
  // 5. LARGE PLASMA SCREENS SHOWING «НЕБЕСНЫЙ ФОРСАЖ» / "FLYING FORMULA"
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
    color: 0x0e212b,
    metalness: 0.75,
    roughness: 0.28,
  });

  // 5A. Overhead Start/Finish Gantry Plasma Screens (front & back of s = 0 arch)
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

  // 5B. Massive Roadside Jumbotron Plasma Screens flanking the Start/Finish grandstands
  const jumbotronS = [-48, 42, 104];
  const jumboBackingGeo = new THREE.BoxGeometry(21.2, 11.2, 1.4);
  const jumboScreenGeo = new THREE.PlaneGeometry(20.0, 10.2);
  const jumboPylonGeo = new THREE.BoxGeometry(1.5, 26, 1.5);
  const jumboTrimGeo = new THREE.BoxGeometry(21.6, 0.46, 1.6);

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

      const topBar = new THREE.Mesh(jumboTrimGeo, aquaNeonMat);
      topBar.position.y = 5.8;
      const botBar = new THREE.Mesh(jumboTrimGeo, goldNeonMat);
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

  // =========================================================================
  // PER-FRAME ANIMATION UPDATER (WATERFALL FLOW, MIST, NEO-TORCHES & CLOUDS)
  // =========================================================================
  const update = (dt: number, elapsed: number) => {
    // Scroll waterfall curtains downward continuously
    tex.waterfallMap.offset.y = (tex.waterfallMap.offset.y + dt * 1.45) % 1;
    // Gently flow the turquoise jungle rivers far below the Air Zones
    tex.lagoonWaterMap.offset.y = (tex.lagoonWaterMap.offset.y - dt * 0.32 + 1) % 1;

    // Animate waterfall mist/foam puffs cascading downward from under the track edges
    if (mistMesh && mistParticles.length > 0) {
      for (let i = 0; i < mistParticles.length; i++) {
        const m = mistParticles[i];
        const progress = ((elapsed * m.speed + m.phase) % m.dropH) / m.dropH;
        const y = m.topY - progress * m.dropH;
        const spread = progress * 5.2;
        const edgeScale = progress < 0.1
          ? progress / 0.1
          : progress > 0.85
            ? (1 - progress) / 0.15
            : 1;
        const sc = Math.max(0.05, m.size * edgeScale * (0.85 + progress * 0.65));

        dummy.position.set(m.x + m.driftX * spread, y, m.z + m.driftZ * spread);
        dummy.rotation.set(elapsed * 0.5 + m.phase, elapsed * 0.8 + m.phase, 0);
        dummy.scale.set(sc, sc * 1.25, sc);
        dummy.updateMatrix();
        mistMesh.setMatrixAt(i, dummy.matrix);
      }
      mistMesh.instanceMatrix.needsUpdate = true;
    }

    // Subtle organic flicker on all glowing neo-torch flames (palm branches + Start/Finish pylons)
    if (torchFlameMesh && branchTorches.length > 0) {
      for (let i = 0; i < branchTorches.length; i++) {
        const tr = branchTorches[i];
        const flicker = 0.88 + Math.sin(elapsed * 7.5 + tr.phase) * 0.12 + Math.cos(elapsed * 12.3 + tr.phase * 1.7) * 0.06;
        const sy = tr.scale * flicker;
        const sx = tr.scale * (0.94 + Math.sin(elapsed * 5.2 + tr.phase) * 0.06);
        dummy.position.set(tr.x, tr.y, tr.z);
        dummy.rotation.set(0, elapsed * 1.4 + tr.phase, 0);
        dummy.scale.set(sx, sy, sx);
        dummy.updateMatrix();
        torchFlameMesh.setMatrixAt(i, dummy.matrix);
      }
      torchFlameMesh.instanceMatrix.needsUpdate = true;
    }

    // Gentle sky-drift bob on the Air Zone clouds
    if (cloudMesh && skyClouds.length > 0) {
      for (let i = 0; i < skyClouds.length; i++) {
        const cl = skyClouds[i];
        dummy.position.set(
          cl.x + Math.sin(elapsed * 0.18 + cl.phase) * 3.5,
          cl.baseY + Math.sin(elapsed * 0.45 + cl.phase) * 1.2,
          cl.z,
        );
        dummy.rotation.set(0, cl.rotY, 0);
        dummy.scale.set(cl.sx, cl.sy, cl.sz);
        dummy.updateMatrix();
        cloudMesh.setMatrixAt(i, dummy.matrix);
      }
      cloudMesh.instanceMatrix.needsUpdate = true;
    }
  };

  return {
    animated,
    update,
    textures: [
      tex.palmBarkMap,
      tex.palmFrondMap,
      tex.jungleTerrainMap,
      tex.waterfallMap,
      tex.aerialJungleMap,
      tex.lagoonWaterMap,
      tex.plasmaLogoMap,
      tex.benchCrowdMap,
    ],
  };
}
