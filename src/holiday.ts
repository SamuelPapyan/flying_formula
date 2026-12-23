import * as THREE from 'three';
import { sampleTrack, isInAirZone, type TrackLayout } from './tracks';

const HOLIDAY_LOCAL_KEY = 'flying_formula_holiday_mode';

let holidayModeActive = readStoredHolidayMode();

export function readStoredHolidayMode(): boolean {
  try {
    const v = window.localStorage.getItem(HOLIDAY_LOCAL_KEY);
    if (v === '1' || v === 'true') return true;
    if (v === '0' || v === 'false') return false;
  } catch {
    // Ignore storage errors in restricted environments
  }
  return false; // OFF by default
}

export function writeStoredHolidayMode(enabled: boolean): void {
  try {
    window.localStorage.setItem(HOLIDAY_LOCAL_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export function isHolidayMode(): boolean {
  return holidayModeActive;
}

export function setHolidayModeState(enabled: boolean): void {
  holidayModeActive = enabled;
  writeStoredHolidayMode(enabled);
}

// ============================================================================
// DETERMINISTIC RNG
// ============================================================================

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
// PLASMA SCREEN HOLIDAY STYLING (1024x512 Canvas)
// ============================================================================

/**
 * Draws festive holiday backdrop accents behind the plasma logo (winter glow & snowflakes).
 */
export function drawPlasmaHolidayBackdrop(ctx: CanvasRenderingContext2D): void {
  // Rich winter holiday radial glow (warm gold + emerald + crimson)
  const rad = ctx.createRadialGradient(512, 230, 30, 512, 230, 470);
  rad.addColorStop(0, 'rgba(255, 215, 90, 0.30)');
  rad.addColorStop(0.45, 'rgba(220, 38, 68, 0.22)');
  rad.addColorStop(0.8, 'rgba(16, 155, 92, 0.18)');
  rad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 1024, 512);

  // Crisp decorative snowflakes scattered in background
  const rand = mulberry32(2512);
  ctx.save();
  for (let i = 0; i < 42; i++) {
    const x = 44 + rand() * 936;
    const y = 44 + rand() * 424;
    const r = 3 + rand() * 9;
    const alpha = 0.22 + rand() * 0.42;
    ctx.strokeStyle = `rgba(235, 248, 255, ${alpha.toFixed(2)})`;
    ctx.lineWidth = r > 7 ? 2 : 1.3;
    ctx.beginPath();
    for (let a = 0; a < 3; a++) {
      const ang = (a * Math.PI) / 3;
      const dx = Math.cos(ang) * r;
      const dy = Math.sin(ang) * r;
      ctx.moveTo(x - dx, y - dy);
      ctx.lineTo(x + dx, y + dy);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws festive candy-cane border, fairy lights, snow-cap trim, and corner holly
 * sprigs on top of a 1024x512 track plasma screen canvas.
 */
export function drawPlasmaHolidayFrame(ctx: CanvasRenderingContext2D): void {
  ctx.save();

  // 1. Candy-cane striped outer border
  const drawStripedBar = (x: number, y: number, w: number, h: number) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#e11d48';
    const step = 28;
    for (let d = -h - w; d < w + h; d += step) {
      ctx.beginPath();
      ctx.moveTo(x + d, y);
      ctx.lineTo(x + d + 14, y);
      ctx.lineTo(x + d + 14 - h, y + h);
      ctx.lineTo(x + d - h, y + h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  };

  drawStripedBar(12, 12, 1000, 14);
  drawStripedBar(12, 486, 1000, 14);
  drawStripedBar(12, 12, 14, 488);
  drawStripedBar(998, 12, 14, 488);

  // 2. Warm gold inner border
  ctx.strokeStyle = '#ffd147';
  ctx.lineWidth = 4;
  ctx.strokeRect(32, 32, 960, 448);

  // 3. String of glowing festive fairy lights along top and bottom inner edges
  const bulbColors = ['#ff3b5c', '#ffd147', '#22e58a', '#38d9ff', '#ff7b2e'];
  for (let i = 0; i < 18; i++) {
    const bx = 66 + i * 52.5;
    const col = bulbColors[i % bulbColors.length];
    const sag = Math.sin((i / 17) * Math.PI * 3) * 6;

    // Top strand bulb
    ctx.save();
    ctx.shadowColor = col;
    ctx.shadowBlur = 14;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(bx, 42 + Math.abs(sag), 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(bx - 1.5, 40 + Math.abs(sag), 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Bottom strand bulb
    const colB = bulbColors[(i + 2) % bulbColors.length];
    ctx.save();
    ctx.shadowColor = colB;
    ctx.shadowBlur = 12;
    ctx.fillStyle = colB;
    ctx.beginPath();
    ctx.arc(bx, 470, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 4. Corner holly leaves & red berries
  const drawHollyCorner = (cx: number, cy: number, rot: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);

    // Three emerald holly leaves
    const leafAngles = [-0.55, 0.0, 0.55];
    for (const a of leafAngles) {
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = '#15803d';
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(26, 0, 24, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Three bright red berries
    const berries: Array<[number, number]> = [
      [0, -6],
      [7, 4],
      [-6, 5],
    ];
    for (const [bx, by] of berries) {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(bx, by, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fecaca';
      ctx.beginPath();
      ctx.arc(bx - 2, by - 2, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  drawHollyCorner(44, 44, Math.PI * 0.25);
  drawHollyCorner(980, 44, Math.PI * 0.75);
  drawHollyCorner(44, 468, -Math.PI * 0.25);
  drawHollyCorner(980, 468, -Math.PI * 0.75);

  ctx.restore();
}

// ============================================================================
// SHARED PROCEDURAL TEXTURES FOR 3D HOLIDAY PROPS
// ============================================================================

let cachedCandyCaneTex: THREE.CanvasTexture | null = null;
let cachedCandyCaneTubeTex: THREE.CanvasTexture | null = null;
let cachedSnowflakeTex: THREE.CanvasTexture | null = null;

function getCandyCaneTexture(): THREE.CanvasTexture {
  if (cachedCandyCaneTex) return cachedCandyCaneTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#fff8f8';
  ctx.fillRect(0, 0, 128, 128);

  // Diagonal red & thin gold peppermint stripes (used on start/finish arch pillar wraps)
  ctx.fillStyle = '#e11d48';
  for (let d = -128; d < 256; d += 32) {
    ctx.beginPath();
    ctx.moveTo(d, 0);
    ctx.lineTo(d + 16, 0);
    ctx.lineTo(d + 16 - 128, 128);
    ctx.lineTo(d - 128, 128);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#fbbf24';
  for (let d = -128; d < 256; d += 32) {
    ctx.beginPath();
    ctx.moveTo(d + 18, 0);
    ctx.lineTo(d + 21, 0);
    ctx.lineTo(d + 21 - 128, 128);
    ctx.lineTo(d + 18 - 128, 128);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 5);
  cachedCandyCaneTex = tex;
  return tex;
}

/**
 * Crisp 45-degree diagonal peppermint stripe texture mapped to TubeGeometry
 * candy canes. With cane length ~5.8m and circumference ~1.51m (ratio ~3.85),
 * repeat(4, 1) gives ~1:1 physical aspect so diagonal canvas stripes wrap at a
 * true 45-degree angle with zero seam.
 */
function getCandyCaneTubeTexture(): THREE.CanvasTexture {
  if (cachedCandyCaneTubeTex) return cachedCandyCaneTubeTex;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Clean snowy peppermint white base
  ctx.fillStyle = '#fffafa';
  ctx.fillRect(0, 0, size, size);

  // 4 evenly spaced 45-degree diagonal crimson stripes + thin gold accent lines
  // Because stripeCount is an integer and slope is 1 (45°), tiling is 100% seamless in U and V.
  const stripeCount = 4;
  const pitch = size / stripeCount; // 64 px
  const redWidth = 18;
  const goldWidth = 3.5;

  for (let d = -size; d < size * 2; d += pitch) {
    ctx.fillStyle = '#e11d48';
    ctx.beginPath();
    ctx.moveTo(d, 0);
    ctx.lineTo(d + redWidth, 0);
    ctx.lineTo(d + redWidth + size, size);
    ctx.lineTo(d + size, size);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.moveTo(d + redWidth + 3.5, 0);
    ctx.lineTo(d + redWidth + 3.5 + goldWidth, 0);
    ctx.lineTo(d + redWidth + 3.5 + goldWidth + size, size);
    ctx.lineTo(d + redWidth + 3.5 + size, size);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 1);
  tex.anisotropy = 4;
  cachedCandyCaneTubeTex = tex;
  return tex;
}

function getSnowflakeTexture(): THREE.CanvasTexture {
  if (cachedSnowflakeTex) return cachedSnowflakeTex;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.45, 'rgba(235, 248, 255, 0.85)');
  grad.addColorStop(0.78, 'rgba(200, 232, 255, 0.25)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedSnowflakeTex = tex;
  return tex;
}

// ============================================================================
// 3D CHRISTMAS WREATH AERIAL RING
// ============================================================================

export interface WreathSharedAssets {
  pineMainGeo: THREE.TorusGeometry;
  pineInnerGeo: THREE.TorusGeometry;
  goldGlowGeo: THREE.TorusGeometry;
  tuftGeo: THREE.ConeGeometry;
  ornamentGeo: THREE.SphereGeometry;
  bowLoopGeo: THREE.TorusGeometry;
  bowTailGeo: THREE.BoxGeometry;
  pineMat: THREE.MeshStandardMaterial;
  pineLightMat: THREE.MeshStandardMaterial;
  goldGlowMat: THREE.MeshStandardMaterial;
  redRibbonMat: THREE.MeshStandardMaterial;
  ornamentRedMat: THREE.MeshStandardMaterial;
  ornamentGoldMat: THREE.MeshStandardMaterial;
  ornamentCyanMat: THREE.MeshStandardMaterial;
}

let cachedWreathAssets: WreathSharedAssets | null = null;

function getWreathAssets(): WreathSharedAssets {
  if (cachedWreathAssets) return cachedWreathAssets;
  cachedWreathAssets = {
    pineMainGeo: new THREE.TorusGeometry(6.4, 0.68, 12, 36),
    pineInnerGeo: new THREE.TorusGeometry(6.05, 0.42, 10, 32),
    goldGlowGeo: new THREE.TorusGeometry(5.55, 0.16, 10, 36),
    tuftGeo: new THREE.ConeGeometry(0.68, 1.45, 5),
    ornamentGeo: new THREE.SphereGeometry(0.42, 10, 8),
    bowLoopGeo: new THREE.TorusGeometry(0.95, 0.26, 8, 18),
    bowTailGeo: new THREE.BoxGeometry(0.55, 2.2, 0.18),
    pineMat: new THREE.MeshStandardMaterial({
      color: 0x166534,
      emissive: 0x0a3d1f,
      emissiveIntensity: 0.55,
      roughness: 0.65,
      metalness: 0.08,
    }),
    pineLightMat: new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x14532d,
      emissiveIntensity: 0.45,
      roughness: 0.55,
      metalness: 0.08,
    }),
    goldGlowMat: new THREE.MeshStandardMaterial({
      color: 0xffe066,
      emissive: 0xffb703,
      emissiveIntensity: 2.3,
      roughness: 0.18,
    }),
    redRibbonMat: new THREE.MeshStandardMaterial({
      color: 0xe11d48,
      emissive: 0x9f1239,
      emissiveIntensity: 1.15,
      roughness: 0.28,
      metalness: 0.2,
    }),
    ornamentRedMat: new THREE.MeshStandardMaterial({
      color: 0xff2a55,
      emissive: 0xff1e4d,
      emissiveIntensity: 1.9,
      roughness: 0.15,
      metalness: 0.45,
    }),
    ornamentGoldMat: new THREE.MeshStandardMaterial({
      color: 0xffd147,
      emissive: 0xffa600,
      emissiveIntensity: 2.0,
      roughness: 0.15,
      metalness: 0.55,
    }),
    ornamentCyanMat: new THREE.MeshStandardMaterial({
      color: 0x7ef9ff,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.8,
      roughness: 0.15,
      metalness: 0.4,
    }),
  };
  return cachedWreathAssets;
}

/**
 * Builds a lush 3D Christmas Wreath visual matching the exact 6.4m aerial ring
 * radius so gameplay hitboxes and visibility remain crystal clear.
 */
export function createChristmasWreathVisual(): THREE.Group {
  const a = getWreathAssets();
  const wreath = new THREE.Group();

  // Evergreen pine torus base + lighter pine highlight ring
  wreath.add(new THREE.Mesh(a.pineMainGeo, a.pineMat));
  const innerPine = new THREE.Mesh(a.pineInnerGeo, a.pineLightMat);
  innerPine.position.z = 0.14;
  wreath.add(innerPine);

  // Bright golden inner halo so the fly-through target stays unmistakably clear
  wreath.add(new THREE.Mesh(a.goldGlowGeo, a.goldGlowMat));

  // Stylized pine foliage tufts + glowing ornaments around the wreath perimeter
  const ornamentMats = [a.ornamentRedMat, a.ornamentGoldMat, a.ornamentCyanMat];
  const tuftCount = 16;
  for (let i = 0; i < tuftCount; i++) {
    const ang = (i / tuftCount) * Math.PI * 2;
    const cx = Math.cos(ang) * 6.45;
    const cy = Math.sin(ang) * 6.45;

    const tuft = new THREE.Mesh(a.tuftGeo, i % 2 === 0 ? a.pineLightMat : a.pineMat);
    tuft.position.set(cx, cy, (i % 2 === 0 ? 1 : -1) * 0.25);
    tuft.rotation.z = ang - Math.PI * 0.5 + 0.35;
    wreath.add(tuft);

    if (i % 2 === 0) {
      const orb = new THREE.Mesh(a.ornamentGeo, ornamentMats[(i / 2) % ornamentMats.length]);
      orb.position.set(Math.cos(ang) * 6.35, Math.sin(ang) * 6.35, 0.58);
      wreath.add(orb);
    }
  }

  // Big festive crimson ribbon bow at the top of the wreath
  const bowGroup = new THREE.Group();
  bowGroup.position.set(0, 6.75, 0.62);

  const leftLoop = new THREE.Mesh(a.bowLoopGeo, a.redRibbonMat);
  leftLoop.position.set(-0.95, 0.15, 0);
  leftLoop.rotation.z = 0.35;
  leftLoop.scale.set(1.15, 0.72, 0.65);

  const rightLoop = new THREE.Mesh(a.bowLoopGeo, a.redRibbonMat);
  rightLoop.position.set(0.95, 0.15, 0);
  rightLoop.rotation.z = -0.35;
  rightLoop.scale.set(1.15, 0.72, 0.65);

  const knot = new THREE.Mesh(a.ornamentGeo, a.redRibbonMat);
  knot.scale.set(1.25, 1.1, 0.9);

  const tailL = new THREE.Mesh(a.bowTailGeo, a.redRibbonMat);
  tailL.position.set(-0.52, -1.1, -0.06);
  tailL.rotation.z = -0.25;

  const tailR = new THREE.Mesh(a.bowTailGeo, a.redRibbonMat);
  tailR.position.set(0.52, -1.1, -0.06);
  tailR.rotation.z = 0.25;

  bowGroup.add(leftLoop, rightLoop, knot, tailL, tailR);
  wreath.add(bowGroup);

  return wreath;
}

// ============================================================================
// 3D HOLIDAY PROP BUILDERS (TREES, GIFTS, CANDY CANES)
// ============================================================================

interface PropPalette {
  trunkGeo: THREE.CylinderGeometry;
  tier1Geo: THREE.ConeGeometry;
  tier2Geo: THREE.ConeGeometry;
  tier3Geo: THREE.ConeGeometry;
  snowCapGeo: THREE.ConeGeometry;
  starGeo: THREE.OctahedronGeometry;
  ornamentGeo: THREE.SphereGeometry;
  giftBoxGeo: THREE.BoxGeometry;
  ribbonXGeo: THREE.BoxGeometry;
  ribbonZGeo: THREE.BoxGeometry;
  bowGeo: THREE.TorusGeometry;
  caneGeo: THREE.TubeGeometry;

  trunkMat: THREE.MeshStandardMaterial;
  pineMat: THREE.MeshStandardMaterial;
  pineDarkMat: THREE.MeshStandardMaterial;
  snowMat: THREE.MeshStandardMaterial;
  starMat: THREE.MeshStandardMaterial;
  candyMat: THREE.MeshStandardMaterial;
  candyTubeMat: THREE.MeshStandardMaterial;
  giftMats: THREE.MeshStandardMaterial[];
  ribbonMats: THREE.MeshStandardMaterial[];
  bulbMats: THREE.MeshStandardMaterial[];
}

let cachedPropPalette: PropPalette | null = null;

function getPropPalette(): PropPalette {
  if (cachedPropPalette) return cachedPropPalette;

  // Candy cane curved hook path
  const caneCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 2.6, 0),
    new THREE.Vector3(0, 3.6, 0),
    new THREE.Vector3(0.45, 4.1, 0),
    new THREE.Vector3(1.05, 3.85, 0),
    new THREE.Vector3(1.18, 3.25, 0),
  ]);

  const giftColors = [
    0xe11d48, // crimson red
    0x16a34a, // emerald green
    0x2563eb, // royal blue
    0xd97706, // warm gold
    0xc026d3, // festive magenta
    0x0891b2, // winter teal
    0x7c3aed, // royal violet
  ];
  const ribbonColors = [0xffd147, 0xffffff, 0xff3b5c, 0x38f2ff];
  const bulbColors = [0xff3b5c, 0xffd147, 0x22e58a, 0x38d9ff, 0xff7b2e];

  cachedPropPalette = {
    trunkGeo: new THREE.CylinderGeometry(0.32, 0.44, 1.4, 7),
    tier1Geo: new THREE.ConeGeometry(2.1, 2.7, 8),
    tier2Geo: new THREE.ConeGeometry(1.6, 2.3, 8),
    tier3Geo: new THREE.ConeGeometry(1.05, 1.9, 8),
    snowCapGeo: new THREE.ConeGeometry(0.68, 0.9, 8),
    starGeo: new THREE.OctahedronGeometry(0.48, 0),
    ornamentGeo: new THREE.SphereGeometry(0.18, 8, 6),
    giftBoxGeo: new THREE.BoxGeometry(1, 1, 1),
    ribbonXGeo: new THREE.BoxGeometry(1.04, 1.03, 0.18),
    ribbonZGeo: new THREE.BoxGeometry(0.18, 1.03, 1.04),
    bowGeo: new THREE.TorusGeometry(0.19, 0.055, 6, 12),
    caneGeo: new THREE.TubeGeometry(caneCurve, 28, 0.24, 16, false),

    trunkMat: new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.85 }),
    pineMat: new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.68 }),
    pineDarkMat: new THREE.MeshStandardMaterial({ color: 0x0f5c2e, roughness: 0.72 }),
    snowMat: new THREE.MeshStandardMaterial({
      color: 0xf1f8ff,
      emissive: 0x6ba6d9,
      emissiveIntensity: 0.22,
      roughness: 0.35,
    }),
    starMat: new THREE.MeshStandardMaterial({
      color: 0xffe566,
      emissive: 0xffb703,
      emissiveIntensity: 2.6,
      roughness: 0.15,
    }),
    candyMat: new THREE.MeshStandardMaterial({
      map: getCandyCaneTexture(),
      emissive: 0x450a18,
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.12,
    }),
    candyTubeMat: new THREE.MeshStandardMaterial({
      map: getCandyCaneTubeTexture(),
      emissive: 0x3b0814,
      emissiveIntensity: 0.22,
      roughness: 0.24,
      metalness: 0.1,
    }),
    giftMats: giftColors.map(
      (c) =>
        new THREE.MeshStandardMaterial({
          color: c,
          emissive: c,
          emissiveIntensity: 0.22,
          roughness: 0.35,
          metalness: 0.2,
        }),
    ),
    ribbonMats: ribbonColors.map(
      (c) =>
        new THREE.MeshStandardMaterial({
          color: c,
          emissive: c,
          emissiveIntensity: 0.65,
          roughness: 0.22,
          metalness: 0.45,
        }),
    ),
    bulbMats: bulbColors.map(
      (c) =>
        new THREE.MeshStandardMaterial({
          color: c,
          emissive: c,
          emissiveIntensity: 2.4,
          roughness: 0.15,
        }),
    ),
  };
  return cachedPropPalette;
}

export function createChristmasTree(scale = 1, seed = 1): THREE.Group {
  const p = getPropPalette();
  const g = new THREE.Group();

  const trunk = new THREE.Mesh(p.trunkGeo, p.trunkMat);
  trunk.position.y = 0.7;
  g.add(trunk);

  const t1 = new THREE.Mesh(p.tier1Geo, p.pineDarkMat);
  t1.position.y = 2.45;
  g.add(t1);

  const t2 = new THREE.Mesh(p.tier2Geo, p.pineMat);
  t2.position.y = 4.05;
  g.add(t2);

  const t3 = new THREE.Mesh(p.tier3Geo, p.pineDarkMat);
  t3.position.y = 5.45;
  g.add(t3);

  // Snow cap on crown
  const snow = new THREE.Mesh(p.snowCapGeo, p.snowMat);
  snow.position.y = 6.08;
  g.add(snow);

  // Glowing gold star on top
  const star = new THREE.Mesh(p.starGeo, p.starMat);
  star.position.y = 6.72;
  g.add(star);

  // Colorful glowing ornaments spiraling around the tree
  const orbCount = 9;
  for (let i = 0; i < orbCount; i++) {
    const frac = i / orbCount;
    const y = 1.85 + frac * 3.7;
    const rad = (1 - frac * 0.68) * 1.75;
    const ang = frac * Math.PI * 5.2 + seed * 1.7;
    const orb = new THREE.Mesh(p.ornamentGeo, p.bulbMats[(i + seed) % p.bulbMats.length]);
    orb.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
    g.add(orb);
  }

  g.scale.setScalar(scale);
  return g;
}

export function createGiftBox(
  sx: number,
  sy: number,
  sz: number,
  colorIdx: number,
  ribbonIdx: number,
): THREE.Group {
  const p = getPropPalette();
  const g = new THREE.Group();

  const boxMat = p.giftMats[Math.abs(colorIdx) % p.giftMats.length];
  const ribMat = p.ribbonMats[Math.abs(ribbonIdx) % p.ribbonMats.length];

  const box = new THREE.Mesh(p.giftBoxGeo, boxMat);
  box.scale.set(sx, sy, sz);
  box.position.y = sy * 0.5;
  g.add(box);

  const ribX = new THREE.Mesh(p.ribbonXGeo, ribMat);
  ribX.scale.set(sx, sy, sz);
  ribX.position.y = sy * 0.5;
  g.add(ribX);

  const ribZ = new THREE.Mesh(p.ribbonZGeo, ribMat);
  ribZ.scale.set(sx, sy, sz);
  ribZ.position.y = sy * 0.5;
  g.add(ribZ);

  const bow1 = new THREE.Mesh(p.bowGeo, ribMat);
  bow1.position.set(-sx * 0.14, sy + 0.14, 0);
  bow1.rotation.y = 0.4;
  const bow2 = new THREE.Mesh(p.bowGeo, ribMat);
  bow2.position.set(sx * 0.14, sy + 0.14, 0);
  bow2.rotation.y = -0.4;
  g.add(bow1, bow2);

  return g;
}

export function createCandyCane(scale = 1): THREE.Group {
  const p = getPropPalette();
  const g = new THREE.Group();
  const mesh = new THREE.Mesh(p.caneGeo, p.candyTubeMat);
  g.add(mesh);
  g.scale.setScalar(scale);
  return g;
}

// ============================================================================
// TRACK HOLIDAY DECORATIONS (START/FINISH + ROADSIDE + FLOATING FESTIVE ISLES)
// ============================================================================

/**
 * Builds all holiday decorations for the given track layout into a single
 * toggleable THREE.Group so toggling Holiday Mode on/off is instant and clean.
 */
export function buildTrackHolidayDecorations(layout: TrackLayout): THREE.Group {
  const cfg = layout.config;
  const halfW = cfg.roadWidth * 0.5;
  const group = new THREE.Group();
  group.name = 'HolidayTrackDecorations';

  const p = getPropPalette();
  const rand = mulberry32(
    cfg.id === 'cyber' ? 1225 : cfg.id === 'pixel' ? 1226 : cfg.id === 'oasis' ? 1227 : 1228,
  );

  // --------------------------------------------------------------------------
  // 1. START / FINISH ZONE HOLIDAY OVERHAUL (around s = 0)
  // --------------------------------------------------------------------------
  const finSample = sampleTrack(cfg, 0);
  const finHoliday = new THREE.Group();
  finHoliday.position.copy(finSample.pos);
  finHoliday.lookAt(finSample.pos.clone().add(finSample.tangent));

  const archY = 13.8;
  const spanW = cfg.roadWidth + 3.2;

  // Evergreen garland swag draped across the start/finish arch banner
  const garlandPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const u = i / 16;
    const gx = (u - 0.5) * spanW;
    const swag = -Math.abs(Math.sin(u * Math.PI * 3)) * 1.15;
    garlandPts.push(new THREE.Vector3(gx, archY - 0.65 + swag, 0.72));
  }
  const garlandCurve = new THREE.CatmullRomCurve3(garlandPts);
  const garlandGeo = new THREE.TubeGeometry(garlandCurve, 36, 0.38, 8, false);
  finHoliday.add(new THREE.Mesh(garlandGeo, p.pineMat));

  // Back side garland so it looks festive from both directions
  const garlandBack = new THREE.Mesh(garlandGeo, p.pineMat);
  garlandBack.position.z = -1.44;
  finHoliday.add(garlandBack);

  // Glowing multicolored fairy light bulbs along the start/finish arch
  const bulbGeo = new THREE.SphereGeometry(0.28, 8, 6);
  for (let i = 0; i <= 16; i++) {
    const pt = garlandCurve.getPointAt(i / 16);
    const bulb = new THREE.Mesh(bulbGeo, p.bulbMats[i % p.bulbMats.length]);
    bulb.position.set(pt.x, pt.y - 0.35, pt.z + 0.12);
    finHoliday.add(bulb);

    const bulbBack = new THREE.Mesh(bulbGeo, p.bulbMats[(i + 2) % p.bulbMats.length]);
    bulbBack.position.set(pt.x, pt.y - 0.35, -pt.z - 0.12);
    finHoliday.add(bulbBack);
  }

  // Crowning glowing gold star + twin holly ornaments on top of the start/finish arch
  const crownStar = new THREE.Mesh(new THREE.OctahedronGeometry(1.45, 0), p.starMat);
  crownStar.position.set(0, archY + 1.85, 0);
  finHoliday.add(crownStar);

  // Candy-cane striped collars wrapping the start/finish pillars
  const pillarWrapGeo = new THREE.CylinderGeometry(1.08, 1.08, 13.6, 12, 1, true);
  for (const side of [-1, 1]) {
    const wrap = new THREE.Mesh(pillarWrapGeo, p.candyMat);
    wrap.position.set(side * (halfW + 0.8), 6.9, 0);
    finHoliday.add(wrap);

    // Big red & gold ornaments flanking the arch corners
    const bigOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.85, 12, 10),
      side < 0 ? p.bulbMats[0] : p.bulbMats[1],
    );
    bigOrb.position.set(side * (halfW + 0.8), archY + 0.85, 0);
    finHoliday.add(bigOrb);

    // Hero Christmas tree + gift cluster + giant candy cane right beside each start pillar
    const tree = createChristmasTree(1.45, side < 0 ? 3 : 7);
    tree.position.set(side * (halfW + 4.4), 0, -2.5);
    finHoliday.add(tree);

    const tree2 = createChristmasTree(1.2, side < 0 ? 11 : 17);
    tree2.position.set(side * (halfW + 5.0), 0, 14.0);
    finHoliday.add(tree2);

    const cane = createCandyCane(1.65);
    cane.position.set(side * (halfW + 2.6), 0, 6.5);
    cane.rotation.y = side < 0 ? 0.3 : Math.PI - 0.3;
    finHoliday.add(cane);

    // Colorful gift cluster at base of start/finish zone
    const giftOffsets: Array<[number, number, number, number, number, number]> = [
      [side * (halfW + 2.7), 1.6, 1.5, 1.6, -5.2, 0],
      [side * (halfW + 4.2), 1.2, 1.2, 1.2, -6.4, 1],
      [side * (halfW + 2.5), 1.35, 1.1, 1.35, -7.2, 2],
      [side * (halfW + 3.4), 1.5, 1.4, 1.5, 10.5, 4],
      [side * (halfW + 2.3), 1.1, 1.0, 1.1, 12.1, 5],
    ];
    for (let gi = 0; gi < giftOffsets.length; gi++) {
      const [gx, sx, sy, sz, gz, cIdx] = giftOffsets[gi];
      const gift = createGiftBox(sx, sy, sz, cIdx + (side > 0 ? 2 : 0), gi);
      gift.position.set(gx, 0, gz);
      gift.rotation.y = (gi * 0.55 + side) * 0.6;
      finHoliday.add(gift);
    }
  }

  // Festive snow-dusted platform pads under the start/finish trees
  const snowPadGeo = new THREE.CylinderGeometry(4.5, 5.2, 0.7, 10);
  for (const side of [-1, 1]) {
    const pad = new THREE.Mesh(snowPadGeo, p.snowMat);
    pad.position.set(side * (halfW + 4.2), -0.35, -3.5);
    finHoliday.add(pad);
    const pad2 = new THREE.Mesh(snowPadGeo, p.snowMat);
    pad2.position.set(side * (halfW + 4.2), -0.35, 12.0);
    finHoliday.add(pad2);
  }

  group.add(finHoliday);

  // --------------------------------------------------------------------------
  // 2. ROADSIDE HOLIDAY DECORATIONS (TREES, CANDY CANES, COLORFUL GIFTS)
  // --------------------------------------------------------------------------
  const spacing = 46;
  const totalSamples = Math.floor(cfg.length / spacing);
  const floatPadGeo = new THREE.CylinderGeometry(3.2, 2.2, 0.9, 8);
  const floatPadRockMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.78,
  });

  for (let i = 0; i < totalSamples; i++) {
    const s = i * spacing + 22;
    // Keep start/finish immediate vicinity clear of duplicates
    if (s < 32 || s > cfg.length - 32) continue;
    if (isInAirZone(layout, s)) continue;

    const sample = sampleTrack(cfg, s);
    for (const side of [-1, 1]) {
      const idx = i * 2 + (side > 0 ? 1 : 0);
      const latOffset = halfW + 2.35 + (idx % 2) * 1.1;
      const basePos = sample.pos.clone().addScaledVector(sample.right, side * latOffset);

      const propGroup = new THREE.Group();
      propGroup.position.copy(basePos);
      propGroup.lookAt(basePos.clone().add(sample.tangent));

      // Small snow-topped ledge so props sit grounded cleanly beside the road rail
      const ledge = new THREE.Mesh(floatPadGeo, floatPadRockMat);
      ledge.position.y = -0.55;
      const snowTop = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.25, 0.25, 8), p.snowMat);
      snowTop.position.y = -0.05;
      propGroup.add(ledge, snowTop);

      const kind = idx % 3;
      if (kind === 0) {
        // Decorated Christmas Tree + 2 colorful gifts at its base
        const treeScale = 0.95 + rand() * 0.45;
        const tree = createChristmasTree(treeScale, idx);
        propGroup.add(tree);

        const g1 = createGiftBox(1.15, 1.05, 1.15, idx, idx + 1);
        g1.position.set(-side * 1.1, 0.05, 1.1);
        g1.rotation.y = rand() * Math.PI;
        const g2 = createGiftBox(0.95, 1.2, 0.95, idx + 3, idx);
        g2.position.set(-side * 0.9, 0.05, -1.15);
        g2.rotation.y = rand() * Math.PI;
        propGroup.add(g1, g2);
      } else if (kind === 1) {
        // Giant Candy Cane + colorful gift stack
        const cane = createCandyCane(1.3 + rand() * 0.35);
        cane.rotation.y = side < 0 ? 0.2 : Math.PI - 0.2;
        propGroup.add(cane);

        const g1 = createGiftBox(1.3, 1.1, 1.3, idx + 2, idx + 3);
        g1.position.set(0.3 * side, 0.05, 1.25);
        g1.rotation.y = 0.4;
        propGroup.add(g1);
      } else {
        // Colorful cluster of 3-4 multi-colored Gift Boxes
        const g1 = createGiftBox(1.55, 1.35, 1.55, idx, idx + 1);
        g1.position.set(0, 0.05, 0);
        g1.rotation.y = 0.35;
        const g2 = createGiftBox(1.2, 1.0, 1.2, idx + 2, idx + 2);
        g2.position.set(-side * 1.15, 0.05, 1.15);
        g2.rotation.y = -0.5;
        const g3 = createGiftBox(1.05, 1.45, 1.05, idx + 4, idx);
        g3.position.set(side * 0.85, 0.05, -1.15);
        g3.rotation.y = 0.85;
        const gTop = createGiftBox(0.85, 0.85, 0.85, idx + 5, idx + 3);
        gTop.position.set(0, 1.4, 0);
        gTop.rotation.y = -0.25;
        propGroup.add(g1, g2, g3, gTop);
      }

      group.add(propGroup);
    }
  }

  // --------------------------------------------------------------------------
  // 3. FLOATING FESTIVE SKY ISLETS AROUND AIR ZONES (so holiday is all around!)
  // --------------------------------------------------------------------------
  const isleConeGeo = new THREE.ConeGeometry(6.5, 9.5, 7);
  const isleCapGeo = new THREE.CylinderGeometry(6.8, 6.2, 1.4, 7);
  for (const zone of layout.airZones) {
    const zoneLen = zone.endS - zone.startS;
    const isleCount = 4;
    for (let k = 0; k < isleCount; k++) {
      const s = zone.startS + ((k + 0.5) / isleCount) * zoneLen;
      const sample = sampleTrack(cfg, s);
      const side = k % 2 === 0 ? 1 : -1;
      const dist = halfW + 24 + (k % 2) * 8;

      const isle = new THREE.Group();
      isle.position.copy(sample.pos).addScaledVector(sample.right, side * dist);
      isle.position.y += 4.5 + (k % 2) * 3.5;

      const rock = new THREE.Mesh(isleConeGeo, floatPadRockMat);
      rock.rotation.x = Math.PI;
      rock.position.y = -4.75;
      const snowCap = new THREE.Mesh(isleCapGeo, p.snowMat);
      snowCap.position.y = 0.5;
      isle.add(rock, snowCap);

      const bigTree = createChristmasTree(1.65, zone.index * 10 + k);
      bigTree.position.set(0, 1.1, 0);
      isle.add(bigTree);

      const cane = createCandyCane(1.55);
      cane.position.set(-2.4, 1.1, 2.0);
      cane.rotation.y = 0.6;
      isle.add(cane);

      const giftA = createGiftBox(1.8, 1.6, 1.8, k + zone.index, k + 1);
      giftA.position.set(2.3, 1.1, 1.8);
      giftA.rotation.y = 0.4;
      const giftB = createGiftBox(1.4, 1.3, 1.4, k + zone.index + 3, k + 2);
      giftB.position.set(1.5, 1.1, -2.2);
      giftB.rotation.y = -0.6;
      isle.add(giftA, giftB);

      group.add(isle);
    }
  }

  return group;
}

// ============================================================================
// 3D GARAGE HOLIDAY DECORATIONS
// ============================================================================

/**
 * Builds festive holiday decorations inside the 3D garage hangar:
 * twin Christmas trees, stacked colorful gifts, candy canes, window garlands
 * with glowing fairy lights, and floating warm holiday sparkles.
 */
export function buildGarageHolidayDecorations(): {
  group: THREE.Group;
  update: (dt: number, elapsed: number) => void;
} {
  const group = new THREE.Group();
  group.name = 'HolidayGarageDecorations';
  const p = getPropPalette();

  // 1. Twin decorated Christmas trees flanking the holographic turntable
  const leftTree = createChristmasTree(0.72, 2);
  leftTree.position.set(-5.8, -0.44, -4.4);
  group.add(leftTree);

  const rightTree = createChristmasTree(0.84, 5);
  rightTree.position.set(5.4, -0.44, -3.6);
  group.add(rightTree);

  // 2. Colorful wrapped gift boxes around the trees and turntable base
  const gifts: Array<[number, number, number, number, number, number, number]> = [
    [4.4, -0.44, -2.3, 0.9, 0.78, 0.9, 0],
    [5.6, -0.44, -2.1, 0.72, 0.65, 0.72, 2],
    [4.9, -0.44, -1.4, 0.65, 0.85, 0.65, 3],
    [3.8, -0.44, 1.4, 0.82, 0.7, 0.82, 4],
    [4.6, -0.44, 2.0, 0.62, 0.58, 0.62, 1],
    [-4.9, -0.44, -3.1, 0.85, 0.75, 0.85, 5],
    [-5.9, -0.44, -2.8, 0.68, 0.62, 0.68, 0],
  ];
  gifts.forEach(([x, y, z, sx, sy, sz, cIdx], idx) => {
    const gift = createGiftBox(sx, sy, sz, cIdx, idx);
    gift.position.set(x, y, z);
    gift.rotation.y = idx * 0.72;
    group.add(gift);
  });

  // 3. Candy canes flanking the panoramic window
  const leftCane = createCandyCane(0.88);
  leftCane.position.set(-7.6, -0.44, -7.2);
  leftCane.rotation.y = 0.35;
  group.add(leftCane);

  const rightCane = createCandyCane(0.95);
  rightCane.position.set(6.8, -0.44, -7.0);
  rightCane.rotation.y = Math.PI - 0.35;
  group.add(rightCane);

  // 4. Evergreen garland & glowing fairy lights along the panoramic window sill & lintel
  const winZ = -8.72;
  const garlandPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const u = i / 16;
    const gx = -9.6 + u * 17.6;
    const swag = -Math.abs(Math.sin(u * Math.PI * 4)) * 0.35;
    garlandPts.push(new THREE.Vector3(gx, 1.72 + swag * 0.35, winZ));
  }
  const sillCurve = new THREE.CatmullRomCurve3(garlandPts);
  group.add(new THREE.Mesh(new THREE.TubeGeometry(sillCurve, 36, 0.16, 7, false), p.pineMat));

  const topPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const u = i / 16;
    const gx = -9.6 + u * 17.6;
    const swag = -Math.abs(Math.sin(u * Math.PI * 4)) * 0.55;
    topPts.push(new THREE.Vector3(gx, 8.15 + swag, winZ));
  }
  const topCurve = new THREE.CatmullRomCurve3(topPts);
  group.add(new THREE.Mesh(new THREE.TubeGeometry(topCurve, 36, 0.2, 7, false), p.pineMat));

  const bulbGeo = new THREE.SphereGeometry(0.11, 8, 6);
  for (let i = 0; i <= 18; i++) {
    const u = i / 18;
    const ptBot = sillCurve.getPointAt(u);
    const bBot = new THREE.Mesh(bulbGeo, p.bulbMats[i % p.bulbMats.length]);
    bBot.position.set(ptBot.x, ptBot.y - 0.15, ptBot.z + 0.14);
    group.add(bBot);

    const ptTop = topCurve.getPointAt(u);
    const bTop = new THREE.Mesh(bulbGeo, p.bulbMats[(i + 2) % p.bulbMats.length]);
    bTop.position.set(ptTop.x, ptTop.y - 0.2, ptTop.z + 0.16);
    group.add(bTop);
  }

  // 5. Festive red & gold glowing holiday ring around the turntable base
  const festiveRim = new THREE.Mesh(
    new THREE.TorusGeometry(4.02, 0.06, 10, 48),
    p.bulbMats[1], // warm gold emissive
  );
  festiveRim.rotation.x = Math.PI / 2;
  festiveRim.position.y = -0.06;
  group.add(festiveRim);

  // 6. Gentle floating warm holiday sparkles / snow motes inside the hangar
  const sparkleCount = 90;
  const positions = new Float32Array(sparkleCount * 3);
  const phases = new Float32Array(sparkleCount);
  const rand = mulberry32(9021);
  for (let i = 0; i < sparkleCount; i++) {
    positions[i * 3] = (rand() - 0.5) * 18;
    positions[i * 3 + 1] = 0.2 + rand() * 7.5;
    positions[i * 3 + 2] = -7.5 + rand() * 12;
    phases[i] = rand() * Math.PI * 2;
  }
  const sparkleGeo = new THREE.BufferGeometry();
  sparkleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const sparkleMat = new THREE.PointsMaterial({
    map: getSnowflakeTexture(),
    color: 0xfff3d1,
    size: 0.28,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sparkles = new THREE.Points(sparkleGeo, sparkleMat);
  group.add(sparkles);

  const update = (dt: number, elapsed: number) => {
    const attr = sparkleGeo.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < sparkleCount; i++) {
      const idx = i * 3;
      arr[idx] += Math.sin(elapsed * 0.9 + phases[i]) * dt * 0.35;
      arr[idx + 1] -= dt * 0.55;
      if (arr[idx + 1] < -0.3) {
        arr[idx + 1] = 7.8;
      }
    }
    attr.needsUpdate = true;
  };

  return { group, update };
}

// ============================================================================
// 3D TRACK SNOWFALL PARTICLE SYSTEM (CAMERA-FOLLOWING WRAP BOX)
// ============================================================================

export interface SnowfallSystem {
  points: THREE.Points;
  update: (dt: number, elapsed: number, center: THREE.Vector3) => void;
}

export function createSnowfallSystem(count = 1350): SnowfallSystem {
  const boxX = 150;
  const boxY = 76;
  const boxZ = 150;
  const halfX = boxX * 0.5;
  const halfY = boxY * 0.5;
  const halfZ = boxZ * 0.5;

  const positions = new Float32Array(count * 3);
  const speeds = new Float32Array(count);
  const phases = new Float32Array(count);
  const rand = mulberry32(202612);

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (rand() - 0.5) * boxX;
    positions[i * 3 + 1] = (rand() - 0.5) * boxY;
    positions[i * 3 + 2] = (rand() - 0.5) * boxZ;
    speeds[i] = 7.5 + rand() * 8.5;
    phases[i] = rand() * Math.PI * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const mat = new THREE.PointsMaterial({
    map: getSnowflakeTexture(),
    color: 0xf4faff,
    size: 1.05,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    sizeAttenuation: true,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.name = 'HolidaySnowfall';

  const update = (dt: number, elapsed: number, center: THREE.Vector3) => {
    const attr = geo.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const cx = center.x;
    const cy = center.y + 8;
    const cz = center.z;

    for (let i = 0; i < count; i++) {
      const idx = i * 3;
      const ph = phases[i];
      arr[idx] += Math.sin(elapsed * 1.1 + ph) * 2.2 * dt;
      arr[idx + 1] -= speeds[i] * dt;
      arr[idx + 2] += Math.cos(elapsed * 0.85 + ph) * 1.6 * dt;

      // Wrap seamlessly into the camera-centered volume
      let dx = arr[idx] - cx;
      let dy = arr[idx + 1] - cy;
      let dz = arr[idx + 2] - cz;

      if (dx > halfX) dx -= boxX;
      else if (dx < -halfX) dx += boxX;
      if (dy > halfY) dy -= boxY;
      else if (dy < -halfY) dy += boxY;
      if (dz > halfZ) dz -= boxZ;
      else if (dz < -halfZ) dz += boxZ;

      // Handle large camera teleports cleanly
      if (Math.abs(dx) > halfX) dx = ((((dx + halfX) % boxX) + boxX) % boxX) - halfX;
      if (Math.abs(dy) > halfY) dy = ((((dy + halfY) % boxY) + boxY) % boxY) - halfY;
      if (Math.abs(dz) > halfZ) dz = ((((dz + halfZ) % boxZ) + boxZ) % boxZ) - halfZ;

      arr[idx] = cx + dx;
      arr[idx + 1] = cy + dy;
      arr[idx + 2] = cz + dz;
    }
    attr.needsUpdate = true;
  };

  return { points, update };
}
