import * as THREE from 'three';
import { sampleTrack, isInAirZone, type TrackLayout } from './tracks';
import { getLanguage, t } from './i18n';
import { drawPlasmaRealLogo, onLogoImageLoaded } from './logos';
import { drawPlasmaHolidayBackdrop, drawPlasmaHolidayFrame, isHolidayMode } from './holiday';
import type { LanguageCode, TrackConfig } from './types';
import type { AnimatedSceneryItem } from './cyberMegapolis';

export interface PortalHubBuildResult {
  animated: AnimatedSceneryItem[];
  update: (dt: number, elapsed: number) => void;
  textures: THREE.Texture[];
}

interface CachedPortalTextures {
  circuitBoardMap: THREE.CanvasTexture;
  blackMetalFloorMap: THREE.CanvasTexture;
  plasmaLogoCanvas: HTMLCanvasElement;
  plasmaLogoMap: THREE.CanvasTexture;
  plasmaLogoLang: LanguageCode;
  plasmaLogoHoliday: boolean;
  benchCrowdMap: THREE.CanvasTexture;
  particleGlowMap: THREE.CanvasTexture;
}

let cachedTextures: CachedPortalTextures | null = null;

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
// PROCEDURAL TEXTURE GENERATORS (BLACK + WHITE + SKY-BLUE PALETTE)
// ============================================================================

/**
 * High-tech obsidian-black integrated circuit board texture with glowing
 * sky-blue (#38bdf8 / #00d8ff) and crisp white (#ffffff) PCB traces,
 * solder vias, bus lanes, and microchip pads.
 */
function createCircuitBoardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(8404);

  // Deep obsidian black PCB substrate
  ctx.fillStyle = '#060a14';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle dark tech grid
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 512; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // Dark metallic IC footprint blocks
  for (let i = 0; i < 14; i++) {
    const gx = Math.floor(rand() * 14) * 32 + 16;
    const gy = Math.floor(rand() * 14) * 32 + 16;
    const gw = (1 + Math.floor(rand() * 3)) * 32;
    const gh = (1 + Math.floor(rand() * 3)) * 32;
    ctx.fillStyle = '#0c1526';
    ctx.fillRect(gx, gy, gw, gh);
    ctx.strokeStyle = rand() < 0.6 ? '#38bdf8' : '#ffffff';
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 2;
    ctx.strokeRect(gx, gy, gw, gh);
    ctx.globalAlpha = 1;

    // Tiny white solder pins around chip edges
    ctx.fillStyle = '#e0f2fe';
    for (let px = gx + 6; px < gx + gw - 4; px += 8) {
      ctx.fillRect(px, gy - 4, 4, 4);
      ctx.fillRect(px, gy + gh, 4, 4);
    }
  }

  // Orthogonal & 45-degree routed circuit traces
  const traceColors = ['#38bdf8', '#00d8ff', '#7dd3fc', '#ffffff'];
  for (let t = 0; t < 48; t++) {
    let x = Math.floor(rand() * 32) * 16;
    let y = Math.floor(rand() * 32) * 16;
    const color = traceColors[Math.floor(rand() * traceColors.length)];
    const isWhite = color === '#ffffff';

    ctx.strokeStyle = color;
    ctx.lineWidth = isWhite ? 2.2 : 1.8 + rand() * 1.4;
    ctx.globalAlpha = isWhite ? 0.78 : 0.65 + rand() * 0.3;
    ctx.beginPath();
    ctx.moveTo(x, y);

    const segs = 3 + Math.floor(rand() * 4);
    for (let s = 0; s < segs; s++) {
      const dir = Math.floor(rand() * 6);
      const len = (1 + Math.floor(rand() * 4)) * 16;
      if (dir === 0) x += len;
      else if (dir === 1) x -= len;
      else if (dir === 2) y += len;
      else if (dir === 3) y -= len;
      else if (dir === 4) {
        x += len;
        y += len;
      } else {
        x -= len;
        y += len;
      }
      ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Glowing circular solder via at end of trace
    ctx.beginPath();
    ctx.arc(x, y, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = '#060a14';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Bright parallel data bus lines along borders
  for (let b = 0; b < 3; b++) {
    const offset = 10 + b * 6;
    ctx.fillStyle = b === 1 ? '#ffffff' : '#00d8ff';
    ctx.globalAlpha = b === 1 ? 0.85 : 0.65;
    ctx.fillRect(0, offset, 512, 2);
    ctx.fillRect(offset, 0, 2, 512);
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
 * Renders the Portal Hub plasma billboard logo onto the given canvas
 * in the currently selected language (EN / RU / HY).
 */
function drawPortalPlasmaLogo(canvas: HTMLCanvasElement, lang: LanguageCode): void {
  const ctx = canvas.getContext('2d')!;
  const dict = t(lang);
  const holiday = isHolidayMode();

  // Obsidian black screen backdrop with deep sky-blue center glow
  const bg = ctx.createLinearGradient(0, 0, 1024, 512);
  if (holiday) {
    bg.addColorStop(0, '#071424');
    bg.addColorStop(0.5, '#1d102a');
    bg.addColorStop(1, '#081f1e');
  } else {
    bg.addColorStop(0, '#04060c');
    bg.addColorStop(0.5, '#09172a');
    bg.addColorStop(1, '#04070e');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 512);

  if (holiday) {
    drawPlasmaHolidayBackdrop(ctx);
  } else {
    // Radial sky-blue & white core glow
    const rad = ctx.createRadialGradient(512, 240, 18, 512, 240, 440);
    rad.addColorStop(0, 'rgba(56, 189, 248, 0.36)');
    rad.addColorStop(0.5, 'rgba(0, 216, 255, 0.14)');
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
    // Futuristic network corner motifs (vertices & edges)
    const drawCornerNetwork = (cx: number, cy: number, fx: number, fy: number) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(fx, fy);
      const pts = [
        [0, 0],
        [75, 18],
        [22, 72],
        [130, 52],
        [68, 118],
        [165, 16],
      ];
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.48)';
      ctx.lineWidth = 2;
      const edges = [
        [0, 1],
        [0, 2],
        [1, 2],
        [1, 3],
        [2, 4],
        [3, 4],
        [1, 5],
        [3, 5],
      ];
      for (const [a, b] of edges) {
        ctx.beginPath();
        ctx.moveTo(pts[a][0], pts[a][1]);
        ctx.lineTo(pts[b][0], pts[b][1]);
        ctx.stroke();
      }
      for (const [px, py] of pts) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(px, py, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };
    drawCornerNetwork(36, 36, 1, 1);
    drawCornerNetwork(988, 36, -1, 1);
    drawCornerNetwork(36, 476, 1, -1);
    drawCornerNetwork(988, 476, -1, -1);

    // Glowing sky-blue outer frame & crisp white inner frame
    ctx.strokeStyle = '#00d8ff';
    ctx.lineWidth = 10;
    ctx.strokeRect(18, 18, 988, 476);

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3.5;
    ctx.strokeRect(34, 34, 956, 444);
  }

  // Real localized game logotype (EN / RU / HY)
  drawPlasmaRealLogo(ctx, lang, '#00d8ff', dict.gameTitleUpper);

  // Bottom localized track banner strip
  ctx.shadowBlur = 0;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = holiday ? 'rgba(225, 29, 72, 0.30)' : 'rgba(56, 189, 248, 0.18)';
  ctx.fillRect(192, 392, 640, 52);
  ctx.strokeStyle = holiday ? '#ffd147' : '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(192, 392, 640, 52);

  ctx.font = '700 26px "ChakraTech", "DejaVu Sans", "Liberation Sans", sans-serif';
  ctx.fillStyle = holiday ? '#fff6d6' : '#e0f2fe';
  ctx.fillText(`${dict.tracks.portal.name.toUpperCase()}  •  ${dict.plasmaGrandPrix}`, 512, 420, 610);

  if (holiday) {
    drawPlasmaHolidayFrame(ctx);
  }
}

function createPortalPlasmaLogoTexture(lang: LanguageCode): { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture } {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  drawPortalPlasmaLogo(canvas, lang);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  onLogoImageLoaded((loadedLang) => {
    if (cachedTextures && cachedTextures.plasmaLogoLang === loadedLang) {
      drawPortalPlasmaLogo(cachedTextures.plasmaLogoCanvas, loadedLang);
      cachedTextures.plasmaLogoMap.needsUpdate = true;
    }
  });

  return { canvas, tex };
}

export function updatePortalPlasmaLogoLanguage(lang: LanguageCode): void {
  const holiday = isHolidayMode();
  if (
    !cachedTextures ||
    (cachedTextures.plasmaLogoLang === lang && cachedTextures.plasmaLogoHoliday === holiday)
  ) {
    return;
  }
  drawPortalPlasmaLogo(cachedTextures.plasmaLogoCanvas, lang);
  cachedTextures.plasmaLogoLang = lang;
  cachedTextures.plasmaLogoHoliday = holiday;
  cachedTextures.plasmaLogoMap.needsUpdate = true;
}

/**
 * Sleek black-obsidian stadium grandstand tiered bench texture with crisp white
 * and sky-blue LED row strips and spectators.
 */
function createPortalBenchCrowdTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#070b14';
  ctx.fillRect(0, 0, 256, 128);

  const rand = mulberry32(4909);
  const colors = ['#38bdf8', '#00d8ff', '#ffffff', '#bae6fd', '#7dd3fc', '#94a3b8'];

  for (let row = 0; row < 4; row++) {
    const y = row * 32;
    ctx.fillStyle = '#11192c';
    ctx.fillRect(0, y + 20, 256, 10);
    ctx.fillStyle = row % 2 === 0 ? '#38bdf8' : '#ffffff';
    ctx.globalAlpha = 0.65;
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

/**
 * Soft glowing circular particle texture for network connectivity packets.
 */
function createParticleGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.32, 'rgba(186, 230, 253, 0.92)');
  grad.addColorStop(0.65, 'rgba(56, 189, 248, 0.45)');
  grad.addColorStop(1, 'rgba(0, 216, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Brushed obsidian-black industrial metal deck plating texture with beveled panel
 * seams, corner rivets, and subtle metallic sheen for the Portal Hub floor below.
 */
function createBlackMetalFloorTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(40412);

  // Deep matte obsidian-black brushed metal base
  ctx.fillStyle = '#07090f';
  ctx.fillRect(0, 0, size, size);

  // Subtle horizontal brushed-steel micro-grain
  for (let i = 0; i < 420; i++) {
    const y = rand() * size;
    const x = rand() * size;
    const w = 18 + rand() * 84;
    ctx.fillStyle = rand() < 0.5 ? 'rgba(255, 255, 255, 0.035)' : 'rgba(56, 189, 248, 0.025)';
    ctx.fillRect(x, y, w, 1.5);
  }

  // 4x4 heavy bolted black steel floor plates
  const cells = 4;
  const step = size / cells;
  for (let gx = 0; gx < cells; gx++) {
    for (let gy = 0; gy < cells; gy++) {
      const px = gx * step;
      const py = gy * step;

      // Plate bevel highlight & recessed seam
      ctx.fillStyle = (gx + gy) % 2 === 0 ? '#0b101b' : '#090d16';
      ctx.fillRect(px + 3, py + 3, step - 6, step - 6);

      ctx.strokeStyle = '#020408';
      ctx.lineWidth = 4;
      ctx.strokeRect(px + 2, py + 2, step - 4, step - 4);

      ctx.strokeStyle = 'rgba(148, 184, 218, 0.14)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px + 6, py + 6, step - 12, step - 12);

      // Corner metallic rivets
      ctx.fillStyle = 'rgba(200, 224, 245, 0.25)';
      const pad = 12;
      for (const [rx, ry] of [
        [px + pad, py + pad],
        [px + step - pad, py + pad],
        [px + pad, py + step - pad],
        [px + step - pad, py + step - pad],
      ]) {
        ctx.beginPath();
        ctx.arc(rx, ry, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Thin glowing ice-blue architectural seam line along major tile edge
  ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
  ctx.fillRect(0, 0, size, 2);
  ctx.fillRect(0, 0, 2, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  tex.anisotropy = 4;
  return tex;
}

function getPortalTextures(): CachedPortalTextures {
  const lang = getLanguage();
  const holiday = isHolidayMode();
  if (!cachedTextures) {
    const plasma = createPortalPlasmaLogoTexture(lang);
    cachedTextures = {
      circuitBoardMap: createCircuitBoardTexture(),
      blackMetalFloorMap: createBlackMetalFloorTexture(),
      plasmaLogoCanvas: plasma.canvas,
      plasmaLogoMap: plasma.tex,
      plasmaLogoLang: lang,
      plasmaLogoHoliday: holiday,
      benchCrowdMap: createPortalBenchCrowdTexture(),
      particleGlowMap: createParticleGlowTexture(),
    };
  } else if (cachedTextures.plasmaLogoLang !== lang || cachedTextures.plasmaLogoHoliday !== holiday) {
    updatePortalPlasmaLogoLanguage(lang);
  }
  return cachedTextures;
}

// ============================================================================
// CUSTOM GEOMETRY BUILDERS (HELICAL INDUCTOR COILS & RESISTER LEADS)
// ============================================================================

/**
 * Builds a 3D helical inductor coil geometry (vertical spiral tube centered at y in [-0.5..0.5]).
 */
function createHelicalCoilGeometry(
  coilRadius = 0.52,
  height = 0.82,
  turns = 4.5,
  tubeRadius = 0.065,
): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const samples = 44;
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const angle = t * turns * Math.PI * 2;
    const y = (t - 0.5) * height;
    pts.push(new THREE.Vector3(Math.cos(angle) * coilRadius, y, Math.sin(angle) * coilRadius));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 52, tubeRadius, 6, false);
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
// MAIN PORTAL HUB MEGA LEVEL-DESIGN BUILDER
// ============================================================================

/**
 * Constructs the full "Portal Hub" (Портал-Хаб) mega level-design environment:
 * 1. Black base with crisp white and sky-blue (#38bdf8 / #00d8ff) glowing accents.
 * 2. High-technology system machines lining the road with futuristic integrated
 *    circuit boards populated by 3D capacitors, helical glowing inductors,
 *    futuristic axial resistors, and processor IC blocks.
 * 3. Monumental crystal arches: light-blue glowing crystals suspended inside
 *    transparent neon tubes arching over the track road.
 * 4. Air Zones enclosed in translucent plasma tubes covered in 3D network edges
 *    with animated glowing connectivity particles traveling between vertices,
 *    plus a panoramic view of the colossal central Portal with plasma conduit
 *    tubes physically connecting the Portal to every Air Zone tube.
 * 5. Start/Finish zone featuring a big road of big benches (grandstands),
 *    neo-crystal tubes along the grandstands and gantry, and glowing plasma
 *    screens displaying the «Небесный Форсаж» / "Flying Formula" logo.
 */
export function buildPortalHubScenery(
  layout: TrackLayout,
  trackGroup: THREE.Group,
): PortalHubBuildResult {
  const cfg = layout.config;
  const halfW = cfg.roadWidth * 0.5;
  const rand = mulberry32(40499);
  const tex = getPortalTextures();
  const trackPts = buildTrackClearancePoints(cfg);
  const animated: AnimatedSceneryItem[] = [];

  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  // Shared Portal Hub materials (black base + white & sky-blue glow)
  const obsidianMat = new THREE.MeshStandardMaterial({
    color: 0x070b14,
    roughness: 0.34,
    metalness: 0.78,
  });
  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x101828,
    roughness: 0.28,
    metalness: 0.85,
  });
  const pcbMat = new THREE.MeshStandardMaterial({
    map: tex.circuitBoardMap,
    emissiveMap: tex.circuitBoardMap,
    emissive: new THREE.Color(0x9ee6ff),
    emissiveIntensity: 0.82,
    roughness: 0.32,
    metalness: 0.58,
  });
  const whiteGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xd8f3ff,
    emissiveIntensity: 1.15,
    roughness: 0.18,
    metalness: 0.3,
  });
  const skyBlueGlowMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x00d8ff,
    emissiveIntensity: 1.7,
    roughness: 0.15,
    metalness: 0.25,
  });
  const crystalCoreMat = new THREE.MeshStandardMaterial({
    color: 0xb8f2ff,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.85,
    roughness: 0.1,
    metalness: 0.2,
  });
  const glassTubeMat = new THREE.MeshStandardMaterial({
    color: 0xdff7ff,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.38,
    roughness: 0.08,
    metalness: 0.15,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  });

  // =========================================================================
  // 1. HIGH-TECH SYSTEM MACHINES & INTEGRATED CIRCUITS ALONG THE TRACK ROAD
  //    (Motherboard decks + 3D Capacitors + Helical Inductors + Resistors)
  // =========================================================================
  interface MachineDeck {
    x: number;
    y: number; // top surface Y
    z: number;
    w: number;
    h: number;
    d: number;
    rotY: number;
    isCloseRow: boolean;
  }

  interface ComponentPlacement {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    rotY: number;
    accentHex: number;
  }

  const decks: MachineDeck[] = [];
  const capacitors: ComponentPlacement[] = [];
  const inductors: ComponentPlacement[] = [];
  const resistors: ComponentPlacement[] = [];
  const icChips: ComponentPlacement[] = [];

  for (const seg of layout.roadSegments) {
    const segLen = seg.endS - seg.startS;
    const stepS = 26;
    const steps = Math.floor(segLen / stepS);

    for (let i = 0; i <= steps; i++) {
      const s = seg.startS + i * stepS + (rand() - 0.5) * 4;
      const sample = sampleTrack(cfg, s);
      const distFromStart = Math.abs(signedLoopDist(s, 0, cfg.length));
      const inGrandstandZone = distFromStart < 138;
      const trackYaw = Math.atan2(sample.tangent.x, sample.tangent.z);

      for (const side of [-1, 1]) {
        // Row 0: Close roadside motherboard decks (skipped in grandstand zone so grandstands have clear frontage)
        // Row 1: Mid-distance elevated system machine monoliths
        // Row 2: Outer towering circuit server spires
        const rowConfigs = inGrandstandZone
          ? [
              { minLat: halfW + 46, maxLat: halfW + 64, minW: 16, maxW: 24, minH: 48, maxH: 92, topOffsetMin: 8, topOffsetMax: 32, isClose: false },
              { minLat: halfW + 76, maxLat: halfW + 108, minW: 20, maxW: 30, minH: 76, maxH: 138, topOffsetMin: 24, topOffsetMax: 62, isClose: false },
            ]
          : [
              { minLat: halfW + 16, maxLat: halfW + 24, minW: 14, maxW: 20, minH: 34, maxH: 52, topOffsetMin: -2.2, topOffsetMax: 2.8, isClose: true },
              { minLat: halfW + 38, maxLat: halfW + 58, minW: 18, maxW: 26, minH: 52, maxH: 96, topOffsetMin: 6, topOffsetMax: 30, isClose: false },
              { minLat: halfW + 72, maxLat: halfW + 108, minW: 22, maxW: 32, minH: 82, maxH: 145, topOffsetMin: 22, topOffsetMax: 64, isClose: false },
            ];

        for (let rIdx = 0; rIdx < rowConfigs.length; rIdx++) {
          if (rIdx === rowConfigs.length - 1 && rand() < 0.34) continue;

          const rc = rowConfigs[rIdx];
          const lat = rc.minLat + rand() * (rc.maxLat - rc.minLat);
          const w = rc.minW + rand() * (rc.maxW - rc.minW);
          const d = rc.minW + rand() * (rc.maxW - rc.minW);
          const h = rc.minH + rand() * (rc.maxH - rc.minH);

          const pos = sample.pos.clone().addScaledVector(sample.right, side * lat);
          const clearance = halfW + Math.max(w, d) * 0.58 + 3.2;
          if (!isClearOfTrackXZ(pos, trackPts, clearance)) continue;

          const topY = sample.pos.y + rc.topOffsetMin + rand() * (rc.topOffsetMax - rc.topOffsetMin);
          decks.push({
            x: pos.x,
            y: topY,
            z: pos.z,
            w,
            h,
            d,
            rotY: trackYaw,
            isCloseRow: rc.isClose,
          });

          // Populate top of motherboard decks with 3D Capacitors, Inductors, Resistors & IC Chips!
          const cosY = Math.cos(trackYaw);
          const sinY = Math.sin(trackYaw);
          const toWorld = (lx: number, lz: number): [number, number] => [
            pos.x + lx * cosY + lz * sinY,
            pos.z - lx * sinY + lz * cosY,
          ];

          const layoutKind = Math.floor(rand() * 3);
          if (rc.isClose) {
            if (layoutKind === 0) {
              // Bank of 3 tall cylindrical capacitors + 1 glowing helical inductor
              for (let c = 0; c < 3; c++) {
                const lx = (c - 1) * (w * 0.27);
                const lz = -d * 0.2;
                const [wx, wz] = toWorld(lx, lz);
                const rad = 1.45 + rand() * 0.55;
                const ch = 4.6 + rand() * 4.4;
                capacitors.push({
                  x: wx,
                  y: topY,
                  z: wz,
                  sx: rad,
                  sy: ch,
                  sz: rad,
                  rotY: trackYaw,
                  accentHex: c % 2 === 0 ? 0x38bdf8 : 0xffffff,
                });
              }
              const [ix, iz] = toWorld(0, d * 0.22);
              inductors.push({
                x: ix,
                y: topY,
                z: iz,
                sx: 3.0 + rand() * 0.8,
                sy: 5.5 + rand() * 2.5,
                sz: 3.0 + rand() * 0.8,
                rotY: trackYaw,
                accentHex: 0x00d8ff,
              });
            } else if (layoutKind === 1) {
              // Twin glowing helical inductors + 2 futuristic axial resistors
              for (const sign of [-1, 1]) {
                const [ix, iz] = toWorld(sign * w * 0.25, -d * 0.18);
                inductors.push({
                  x: ix,
                  y: topY,
                  z: iz,
                  sx: 2.6 + rand() * 0.7,
                  sy: 5.0 + rand() * 3.0,
                  sz: 2.6 + rand() * 0.7,
                  rotY: trackYaw,
                  accentHex: 0x38bdf8,
                });
              }
              for (let r = 0; r < 2; r++) {
                const [rx, rz] = toWorld(0, d * (0.14 + r * 0.22));
                resistors.push({
                  x: rx,
                  y: topY,
                  z: rz,
                  sx: w * 0.62,
                  sy: 1.55,
                  sz: 1.55,
                  rotY: trackYaw,
                  accentHex: r === 0 ? 0x00d8ff : 0xffffff,
                });
              }
            } else {
              // Central IC microchip + flanking capacitors + resistor bridge
              const [cx, cz] = toWorld(0, 0);
              icChips.push({
                x: cx,
                y: topY,
                z: cz,
                sx: w * 0.48,
                sy: 1.8,
                sz: d * 0.42,
                rotY: trackYaw,
                accentHex: 0x38bdf8,
              });
              for (const sign of [-1, 1]) {
                const [kx, kz] = toWorld(sign * w * 0.32, -d * 0.28);
                capacitors.push({
                  x: kx,
                  y: topY,
                  z: kz,
                  sx: 1.6,
                  sy: 5.8 + rand() * 3.2,
                  sz: 1.6,
                  rotY: trackYaw,
                  accentHex: 0x38bdf8,
                });
              }
              const [rx, rz] = toWorld(0, d * 0.3);
              resistors.push({
                x: rx,
                y: topY,
                z: rz,
                sx: w * 0.64,
                sy: 1.65,
                sz: 1.65,
                rotY: trackYaw,
                accentHex: 0x38bdf8,
              });
            }
          } else if (rIdx === 1) {
            // Mid-row monoliths topped with giant glowing inductors or capacitor towers
            if (rand() < 0.5) {
              inductors.push({
                x: pos.x,
                y: topY,
                z: pos.z,
                sx: 4.5 + rand() * 1.5,
                sy: 9.0 + rand() * 5.0,
                sz: 4.5 + rand() * 1.5,
                rotY: trackYaw,
                accentHex: 0x00d8ff,
              });
            } else {
              for (const sign of [-1, 1]) {
                const [kx, kz] = toWorld(sign * w * 0.24, 0);
                capacitors.push({
                  x: kx,
                  y: topY,
                  z: kz,
                  sx: 2.4,
                  sy: 9.5 + rand() * 5.5,
                  sz: 2.4,
                  rotY: trackYaw,
                  accentHex: sign > 0 ? 0x38bdf8 : 0xffffff,
                });
              }
            }
          }
        }
      }
    }
  }

  // Instanced Motherboard / System Machine Chassis Blocks + Crisp White/Sky-Blue Rim Collars
  if (decks.length > 0) {
    const deckGeo = new THREE.BoxGeometry(1, 1, 1);
    const deckMesh = new THREE.InstancedMesh(deckGeo, pcbMat, decks.length);
    const rimGeo = new THREE.BoxGeometry(1.03, 0.55, 1.03);
    const rimMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const rimMesh = new THREE.InstancedMesh(rimGeo, rimMat, decks.length);

    for (let i = 0; i < decks.length; i++) {
      const b = decks[i];
      dummy.position.set(b.x, b.y - b.h * 0.5, b.z);
      dummy.rotation.set(0, b.rotY, 0);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.updateMatrix();
      deckMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(b.x, b.y - 0.34, b.z);
      dummy.scale.set(b.w, 1, b.d);
      dummy.updateMatrix();
      rimMesh.setMatrixAt(i, dummy.matrix);
      rimMesh.setColorAt(i, colorTmp.setHex(i % 3 === 0 ? 0xffffff : 0x38bdf8));
    }
    deckMesh.instanceMatrix.needsUpdate = true;
    rimMesh.instanceMatrix.needsUpdate = true;
    if (rimMesh.instanceColor) rimMesh.instanceColor.needsUpdate = true;
    trackGroup.add(deckMesh, rimMesh);
  }

  // Instanced 3D Capacitors (dark cylindrical shell + silver-white vent cap + sky-blue polarity band)
  if (capacitors.length > 0) {
    const capBodyGeo = new THREE.CylinderGeometry(1, 1, 1, 14);
    const capTopGeo = new THREE.CylinderGeometry(0.92, 0.96, 0.14, 14);
    const capBandGeo = new THREE.CylinderGeometry(1.035, 1.035, 0.16, 14);

    const capBodyMesh = new THREE.InstancedMesh(capBodyGeo, obsidianMat, capacitors.length);
    const capTopMesh = new THREE.InstancedMesh(capTopGeo, whiteGlowMat, capacitors.length);
    const capBandMesh = new THREE.InstancedMesh(capBandGeo, skyBlueGlowMat, capacitors.length);

    for (let i = 0; i < capacitors.length; i++) {
      const c = capacitors[i];
      dummy.rotation.set(0, c.rotY, 0);

      dummy.position.set(c.x, c.y + c.sy * 0.5, c.z);
      dummy.scale.set(c.sx, c.sy, c.sz);
      dummy.updateMatrix();
      capBodyMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(c.x, c.y + c.sy + 0.08, c.z);
      dummy.scale.set(c.sx, 1, c.sz);
      dummy.updateMatrix();
      capTopMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(c.x, c.y + c.sy * 0.78, c.z);
      dummy.scale.set(c.sx, 1, c.sz);
      dummy.updateMatrix();
      capBandMesh.setMatrixAt(i, dummy.matrix);
    }
    capBodyMesh.instanceMatrix.needsUpdate = true;
    capTopMesh.instanceMatrix.needsUpdate = true;
    capBandMesh.instanceMatrix.needsUpdate = true;
    trackGroup.add(capBodyMesh, capTopMesh, capBandMesh);
  }

  // Instanced 3D High-Tech Inductors (dark ferrite core + glowing sky-blue helical coil + white end caps)
  if (inductors.length > 0) {
    const coreGeo = new THREE.CylinderGeometry(0.36, 0.36, 1, 12);
    const coilGeo = createHelicalCoilGeometry(0.52, 0.84, 4.5, 0.068);
    const capGeo = new THREE.CylinderGeometry(0.58, 0.58, 0.12, 12);

    const coreMesh = new THREE.InstancedMesh(coreGeo, darkSteelMat, inductors.length);
    const coilMesh = new THREE.InstancedMesh(coilGeo, skyBlueGlowMat, inductors.length);
    const capMesh = new THREE.InstancedMesh(capGeo, whiteGlowMat, inductors.length * 2);

    for (let i = 0; i < inductors.length; i++) {
      const ind = inductors[i];
      dummy.rotation.set(0, ind.rotY, 0);

      dummy.position.set(ind.x, ind.y + ind.sy * 0.5, ind.z);
      dummy.scale.set(ind.sx, ind.sy, ind.sz);
      dummy.updateMatrix();
      coreMesh.setMatrixAt(i, dummy.matrix);
      coilMesh.setMatrixAt(i, dummy.matrix);

      // Bottom & top white flange caps
      dummy.position.set(ind.x, ind.y + 0.25, ind.z);
      dummy.scale.set(ind.sx, 1.4, ind.sz);
      dummy.updateMatrix();
      capMesh.setMatrixAt(i * 2, dummy.matrix);

      dummy.position.set(ind.x, ind.y + ind.sy - 0.15, ind.z);
      dummy.updateMatrix();
      capMesh.setMatrixAt(i * 2 + 1, dummy.matrix);
    }
    coreMesh.instanceMatrix.needsUpdate = true;
    coilMesh.instanceMatrix.needsUpdate = true;
    capMesh.instanceMatrix.needsUpdate = true;
    trackGroup.add(coreMesh, coilMesh, capMesh);
  }

  // Instanced 3D Futuristic Resistors (horizontal ceramic body + glowing bands + white axial leads)
  if (resistors.length > 0) {
    const resBodyGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.62, 12);
    resBodyGeo.rotateZ(Math.PI / 2);
    const resLeadGeo = new THREE.BoxGeometry(0.96, 0.14, 0.14);
    const resPostGeo = new THREE.BoxGeometry(0.14, 1.0, 0.14);
    const resBandGeo = new THREE.CylinderGeometry(0.54, 0.54, 0.08, 12);
    resBandGeo.rotateZ(Math.PI / 2);

    const resBodyMesh = new THREE.InstancedMesh(resBodyGeo, obsidianMat, resistors.length);
    const resLeadMesh = new THREE.InstancedMesh(resLeadGeo, whiteGlowMat, resistors.length);
    const resPostMesh = new THREE.InstancedMesh(resPostGeo, whiteGlowMat, resistors.length * 2);
    const resBandMesh = new THREE.InstancedMesh(resBandGeo, skyBlueGlowMat, resistors.length * 3);

    for (let i = 0; i < resistors.length; i++) {
      const r = resistors[i];
      const elevY = r.y + r.sy * 1.1;
      const cosY = Math.cos(r.rotY);
      const sinY = Math.sin(r.rotY);

      dummy.rotation.set(0, r.rotY, 0);
      dummy.position.set(r.x, elevY, r.z);
      dummy.scale.set(r.sx, r.sy, r.sz);
      dummy.updateMatrix();
      resBodyMesh.setMatrixAt(i, dummy.matrix);
      resLeadMesh.setMatrixAt(i, dummy.matrix);

      // Left & right bent vertical axial lead legs anchored into the circuit board
      for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
        const lx = (sideIdx === 0 ? -0.46 : 0.46) * r.sx;
        dummy.position.set(r.x + lx * cosY, r.y + r.sy * 0.55, r.z - lx * sinY);
        dummy.scale.set(r.sy * 1.1, r.sy * 1.1, r.sz * 1.1);
        dummy.updateMatrix();
        resPostMesh.setMatrixAt(i * 2 + sideIdx, dummy.matrix);
      }

      // 3 glowing sky-blue/white color-code bands around the resistor body
      const bandOffsets = [-0.18, 0.0, 0.18];
      for (let bIdx = 0; bIdx < 3; bIdx++) {
        const lx = bandOffsets[bIdx] * r.sx;
        dummy.position.set(r.x + lx * cosY, elevY, r.z - lx * sinY);
        dummy.scale.set(r.sx, r.sy, r.sz);
        dummy.updateMatrix();
        resBandMesh.setMatrixAt(i * 3 + bIdx, dummy.matrix);
      }
    }
    resBodyMesh.instanceMatrix.needsUpdate = true;
    resLeadMesh.instanceMatrix.needsUpdate = true;
    resPostMesh.instanceMatrix.needsUpdate = true;
    resBandMesh.instanceMatrix.needsUpdate = true;
    trackGroup.add(resBodyMesh, resLeadMesh, resPostMesh, resBandMesh);
  }

  // Instanced IC Processor Chips
  if (icChips.length > 0) {
    const chipGeo = new THREE.BoxGeometry(1, 1, 1);
    const chipTopGeo = new THREE.BoxGeometry(0.68, 0.22, 0.68);
    const chipMesh = new THREE.InstancedMesh(chipGeo, obsidianMat, icChips.length);
    const chipCoreMesh = new THREE.InstancedMesh(chipTopGeo, skyBlueGlowMat, icChips.length);
    for (let i = 0; i < icChips.length; i++) {
      const c = icChips[i];
      dummy.rotation.set(0, c.rotY, 0);
      dummy.position.set(c.x, c.y + c.sy * 0.5, c.z);
      dummy.scale.set(c.sx, c.sy, c.sz);
      dummy.updateMatrix();
      chipMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(c.x, c.y + c.sy + 0.08, c.z);
      dummy.scale.set(c.sx, 1, c.sz);
      dummy.updateMatrix();
      chipCoreMesh.setMatrixAt(i, dummy.matrix);
    }
    chipMesh.instanceMatrix.needsUpdate = true;
    chipCoreMesh.instanceMatrix.needsUpdate = true;
    trackGroup.add(chipMesh, chipCoreMesh);
  }

  // =========================================================================
  // 2. CRYSTAL ARCHES: LIGHT-BLUE GLOWING CRYSTALS IN TRANSPARENT TUBES
  //    ARCHING OVER THE TRACK ROAD
  // =========================================================================
  const archSpanX = halfW + 3.4;
  const archPeakY = 17.5;
  const archCurvePts: THREE.Vector3[] = [];
  const archSamples = 20;
  for (let i = 0; i <= archSamples; i++) {
    const t = i / archSamples;
    const ang = Math.PI * (1 - t); // PI -> 0
    archCurvePts.push(new THREE.Vector3(Math.cos(ang) * archSpanX, Math.sin(ang) * archPeakY + 1.4, 0));
  }
  const archCurve = new THREE.CatmullRomCurve3(archCurvePts);
  const archGlassGeo = new THREE.TubeGeometry(archCurve, 34, 1.35, 12, false);
  const archCoreBeamGeo = new THREE.TubeGeometry(archCurve, 30, 0.18, 6, false);
  const archPylonGeo = new THREE.BoxGeometry(3.4, 8.5, 4.4);
  const archBracketGeo = new THREE.BoxGeometry(3.8, 0.55, 4.8);
  const archClampGeo = new THREE.TorusGeometry(1.52, 0.22, 8, 16);
  const archCrystalGeo = new THREE.OctahedronGeometry(0.95, 0);
  archCrystalGeo.scale(0.68, 1.55, 0.68);

  const archUp = new THREE.Vector3(0, 1, 0);
  const crystalOrientQuat = new THREE.Quaternion();

  for (const seg of layout.roadSegments) {
    const segLen = seg.endS - seg.startS;
    const spacing = 74;
    const count = Math.max(2, Math.floor((segLen - 80) / spacing));
    for (let i = 0; i < count; i++) {
      const s = seg.startS + 44 + ((i + 0.5) / count) * (segLen - 88);
      // Keep Start/Finish gantry & grandstand frontage clear for plasma screens
      if (Math.abs(signedLoopDist(s, 0, cfg.length)) < 118) continue;

      const sample = sampleTrack(cfg, s);
      const archGroup = new THREE.Group();
      archGroup.position.copy(sample.pos);
      archGroup.lookAt(sample.pos.clone().add(sample.tangent));

      // Anchor machine pylons on left & right sides of the road
      for (const side of [-1, 1]) {
        const pylon = new THREE.Mesh(archPylonGeo, obsidianMat);
        pylon.position.set(side * (archSpanX + 0.6), 2.4, 0);
        const topBracket = new THREE.Mesh(archBracketGeo, whiteGlowMat);
        topBracket.position.set(side * (archSpanX + 0.6), 6.2, 0);
        const midTrim = new THREE.Mesh(archBracketGeo, skyBlueGlowMat);
        midTrim.position.set(side * (archSpanX + 0.6), 3.0, 0);
        archGroup.add(pylon, topBracket, midTrim);
      }

      // Transparent outer neon glass tube + thin inner plasma conduit
      const glassTube = new THREE.Mesh(archGlassGeo, glassTubeMat);
      const coreBeam = new THREE.Mesh(archCoreBeamGeo, whiteGlowMat);
      archGroup.add(glassTube, coreBeam);

      // 11 faceted light-blue glowing crystals suspended inside the transparent arch tube
      const crystalCount = 11;
      for (let c = 0; c < crystalCount; c++) {
        const u = 0.08 + (c / (crystalCount - 1)) * 0.84;
        const pt = archCurve.getPointAt(u);
        const tan = archCurve.getTangentAt(u).normalize();
        const crystal = new THREE.Mesh(archCrystalGeo, crystalCoreMat);
        crystal.position.copy(pt);
        crystalOrientQuat.setFromUnitVectors(archUp, tan);
        crystal.quaternion.copy(crystalOrientQuat);
        archGroup.add(crystal);
      }

      // 5 metallic clamp rings encircling the glass tube
      for (let r = 0; r < 5; r++) {
        const u = 0.14 + (r / 4) * 0.72;
        const pt = archCurve.getPointAt(u);
        const tan = archCurve.getTangentAt(u).normalize();
        const clamp = new THREE.Mesh(archClampGeo, r % 2 === 0 ? whiteGlowMat : darkSteelMat);
        clamp.position.copy(pt);
        clamp.lookAt(pt.clone().add(tan));
        archGroup.add(clamp);
      }

      trackGroup.add(archGroup);
    }
  }

  // =========================================================================
  // 3. AIR ZONES: PLASMA TUBES WITH NETWORK EDGES & ANIMATED CONNECTIVITY
  //    PARTICLES TRAVELING BETWEEN VERTICES
  // =========================================================================
  interface NetworkEdge {
    ax: number;
    ay: number;
    az: number;
    bx: number;
    by: number;
    bz: number;
  }

  const allNetworkEdges: NetworkEdge[] = [];
  const allVertexNodes: THREE.Vector3[] = [];
  const airZoneMidpoints: THREE.Vector3[] = [];
  const airZoneMidUps: THREE.Vector3[] = [];

  const plasmaShellMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.075,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const apertureOuterGeo = new THREE.TorusGeometry(24.2, 1.45, 10, 36);
  const apertureInnerGeo = new THREE.TorusGeometry(22.4, 0.45, 8, 36);
  const tubeRadius = 23.6;
  const tubeCenterYOffset = 7.8;

  for (const zone of layout.airZones) {
    const zoneLen = zone.endS - zone.startS;
    const ringCount = 16;
    const radialSegs = 12;

    const ringVertices: THREE.Vector3[][] = [];
    const shellPositions: number[] = [];
    const shellIndices: number[] = [];

    for (let r = 0; r <= ringCount; r++) {
      const frac = r / ringCount;
      const s = zone.startS + frac * zoneLen;
      const sample = sampleTrack(cfg, s);
      const center = sample.pos.clone().addScaledVector(sample.up, tubeCenterYOffset);

      if (r === Math.floor(ringCount / 2)) {
        airZoneMidpoints.push(center.clone());
        airZoneMidUps.push(sample.up.clone());
      }

      const ringPts: THREE.Vector3[] = [];
      for (let k = 0; k < radialSegs; k++) {
        const baseAng = (k / radialSegs) * Math.PI * 2;
        // Slight deterministic organic network jitter on interior rings
        const isEnd = r === 0 || r === ringCount;
        const angJitter = isEnd ? 0 : (rand() - 0.5) * 0.14;
        const radJitter = isEnd ? 0 : (rand() - 0.5) * 1.4;
        const ang = baseAng + angJitter;
        const rad = tubeRadius + radJitter;

        const pt = center
          .clone()
          .addScaledVector(sample.right, Math.cos(ang) * rad)
          .addScaledVector(sample.up, Math.sin(ang) * rad);
        ringPts.push(pt);
        allVertexNodes.push(pt);

        shellPositions.push(pt.x, pt.y, pt.z);
      }
      ringVertices.push(ringPts);

      // Build translucent plasma tube shell triangles
      if (r < ringCount) {
        for (let k = 0; k < radialSegs; k++) {
          const nextK = (k + 1) % radialSegs;
          const i00 = r * radialSegs + k;
          const i01 = r * radialSegs + nextK;
          const i10 = (r + 1) * radialSegs + k;
          const i11 = (r + 1) * radialSegs + nextK;
          shellIndices.push(i00, i10, i01, i01, i10, i11);
        }
      }
    }

    const shellGeo = new THREE.BufferGeometry();
    shellGeo.setAttribute('position', new THREE.Float32BufferAttribute(shellPositions, 3));
    shellGeo.setIndex(shellIndices);
    trackGroup.add(new THREE.Mesh(shellGeo, plasmaShellMat));

    // Build network graph edges: circumferential + longitudinal + diagonal cross-links
    const pushEdge = (a: THREE.Vector3, b: THREE.Vector3) => {
      allNetworkEdges.push({
        ax: a.x,
        ay: a.y,
        az: a.z,
        bx: b.x,
        by: b.y,
        bz: b.z,
      });
    };

    for (let r = 0; r <= ringCount; r++) {
      for (let k = 0; k < radialSegs; k++) {
        const nextK = (k + 1) % radialSegs;
        const cur = ringVertices[r][k];
        // Circumferential ring edge
        pushEdge(cur, ringVertices[r][nextK]);

        if (r < ringCount) {
          const fwd = ringVertices[r + 1][k];
          const diag = ringVertices[r + 1][nextK];
          // Longitudinal conduit edge
          pushEdge(cur, fwd);
          // Diagonal network triangulation edge
          if ((r + k) % 2 === 0 || rand() < 0.45) {
            pushEdge(cur, diag);
          }
        }
      }
    }

    // Monumental entry & exit aperture rings framing each plasma tube mouth
    for (const edgeS of [zone.startS + 2, zone.endS - 2]) {
      const sample = sampleTrack(cfg, edgeS);
      const mouth = new THREE.Group();
      mouth.position.copy(sample.pos).addScaledVector(sample.up, tubeCenterYOffset);
      mouth.lookAt(mouth.position.clone().add(sample.tangent));

      const outerRing = new THREE.Mesh(apertureOuterGeo, obsidianMat);
      const innerRing = new THREE.Mesh(apertureInnerGeo, skyBlueGlowMat);
      mouth.add(outerRing, innerRing);

      // 8 white & sky-blue crystal emitter nodes around the aperture
      for (let n = 0; n < 8; n++) {
        const a = (n / 8) * Math.PI * 2;
        const emitter = new THREE.Mesh(archCrystalGeo, n % 2 === 0 ? whiteGlowMat : crystalCoreMat);
        emitter.position.set(Math.cos(a) * 23.4, Math.sin(a) * 23.4, 0);
        emitter.scale.set(1.5, 1.5, 1.5);
        emitter.rotation.z = a + Math.PI * 0.5;
        mouth.add(emitter);
      }
      trackGroup.add(mouth);
    }
  }

  // =========================================================================
  // 3B. RICH ENVIRONMENT BACKGROUND: 3D NETWORKS WITH VERTICES, EDGES &
  //     ANIMATED PARTICLES TRAVELING FROM ONE VERTEX TO ANOTHER
  // =========================================================================
  const centroid = new THREE.Vector3();
  for (const p of trackPts) centroid.add(p);
  centroid.divideScalar(Math.max(1, trackPts.length));

  const bgNodes: THREE.Vector3[] = [];
  const bgNodeCount = 210;
  for (let i = 0; i < bgNodeCount; i++) {
    const ang = (i / bgNodeCount) * Math.PI * 2 + (rand() - 0.5) * 0.08;
    const tier = i % 3;
    const radius =
      tier === 0
        ? 215 + rand() * 115
        : tier === 1
          ? 345 + rand() * 120
          : 470 + rand() * 135;
    const nx = centroid.x + Math.cos(ang) * radius;
    const nz = centroid.z + Math.sin(ang) * radius;
    const ny = -24 + rand() * 210;
    const pt = new THREE.Vector3(nx, ny, nz);
    if (!isClearOfTrackXZ(pt, trackPts, halfW + 38)) continue;
    bgNodes.push(pt);
    allVertexNodes.push(pt);
  }

  // Also add elevated sky constellation vertices arching high above the arena
  for (let i = 0; i < 42; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 95 + rand() * 260;
    const pt = new THREE.Vector3(
      centroid.x + Math.cos(ang) * rad,
      115 + rand() * 115,
      centroid.z + Math.sin(ang) * rad,
    );
    bgNodes.push(pt);
    allVertexNodes.push(pt);
  }

  // Connect each background vertex to its 3-4 nearest neighbors to form rich 3D network graphs
  const maxBgEdgeDistSq = 155 * 155;
  const seenBgPairs = new Set<number>();
  for (let i = 0; i < bgNodes.length; i++) {
    const a = bgNodes[i];
    const neighbors: Array<{ idx: number; distSq: number }> = [];
    for (let j = 0; j < bgNodes.length; j++) {
      if (i === j) continue;
      const distSq = a.distanceToSquared(bgNodes[j]);
      if (distSq < maxBgEdgeDistSq && distSq > 400) {
        neighbors.push({ idx: j, distSq });
      }
    }
    neighbors.sort((u, v) => u.distSq - v.distSq);
    const kMax = Math.min(4, neighbors.length);
    for (let k = 0; k < kMax; k++) {
      const j = neighbors[k].idx;
      const key = i < j ? i * 1000 + j : j * 1000 + i;
      if (seenBgPairs.has(key)) continue;
      seenBgPairs.add(key);
      const b = bgNodes[j];
      allNetworkEdges.push({
        ax: a.x,
        ay: a.y,
        az: a.z,
        bx: b.x,
        by: b.y,
        bz: b.z,
      });
    }
  }

  // Render all Network Edges (Air Zone plasma tubes + Background 3D Networks) as one crisp LineSegments draw call
  if (allNetworkEdges.length > 0) {
    const linePos = new Float32Array(allNetworkEdges.length * 6);
    const lineCol = new Float32Array(allNetworkEdges.length * 6);
    const cSky = new THREE.Color(0x38bdf8);
    const cBright = new THREE.Color(0x00d8ff);
    const cWhite = new THREE.Color(0xe0f7ff);

    for (let i = 0; i < allNetworkEdges.length; i++) {
      const e = allNetworkEdges[i];
      const o = i * 6;
      linePos[o] = e.ax;
      linePos[o + 1] = e.ay;
      linePos[o + 2] = e.az;
      linePos[o + 3] = e.bx;
      linePos[o + 4] = e.by;
      linePos[o + 5] = e.bz;

      const cA = i % 5 === 0 ? cWhite : cSky;
      const cB = i % 4 === 0 ? cBright : cSky;
      lineCol[o] = cA.r;
      lineCol[o + 1] = cA.g;
      lineCol[o + 2] = cA.b;
      lineCol[o + 3] = cB.r;
      lineCol[o + 4] = cB.g;
      lineCol[o + 5] = cB.b;
    }

    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
    lineGeo.setAttribute('color', new THREE.BufferAttribute(lineCol, 3));
    const lineMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    trackGroup.add(new THREE.LineSegments(lineGeo, lineMat));
  }

  // Instanced Glowing Network Vertex Beacons (larger for distant background nodes so they read crisply)
  const tubeNodeCount = allVertexNodes.length - bgNodes.length;
  if (allVertexNodes.length > 0) {
    const nodeGeo = new THREE.OctahedronGeometry(0.52, 0);
    const nodeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const nodeMesh = new THREE.InstancedMesh(nodeGeo, nodeMat, allVertexNodes.length);
    for (let i = 0; i < allVertexNodes.length; i++) {
      const p = allVertexNodes[i];
      dummy.position.copy(p);
      dummy.rotation.set(0, 0, 0);
      const isBg = i >= tubeNodeCount;
      const sc = isBg ? (i % 3 === 0 ? 4.4 : 3.0) : i % 4 === 0 ? 1.35 : 0.9;
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      nodeMesh.setMatrixAt(i, dummy.matrix);
      nodeMesh.setColorAt(i, colorTmp.setHex(i % 3 === 0 ? 0xffffff : 0x38bdf8));
    }
    nodeMesh.instanceMatrix.needsUpdate = true;
    if (nodeMesh.instanceColor) nodeMesh.instanceColor.needsUpdate = true;
    trackGroup.add(nodeMesh);
  }

  // Animated Connectivity Particles traveling from one vertex to another along ALL Network Edges!
  const particleCount = Math.min(1250, Math.max(480, allNetworkEdges.length));
  const particlePositions = new Float32Array(particleCount * 3);
  const particleColors = new Float32Array(particleCount * 3);
  const particleEdgeIdx = new Int32Array(particleCount);
  const particleT = new Float32Array(particleCount);
  const particleSpeed = new Float32Array(particleCount);

  for (let i = 0; i < particleCount; i++) {
    const eIdx = Math.floor(rand() * allNetworkEdges.length);
    particleEdgeIdx[i] = eIdx;
    particleT[i] = rand();
    particleSpeed[i] = (0.35 + rand() * 0.85) * (rand() < 0.5 ? 1 : -1);

    const isWhite = i % 3 === 0;
    colorTmp.setHex(isWhite ? 0xffffff : 0x38bdf8);
    particleColors[i * 3] = colorTmp.r;
    particleColors[i * 3 + 1] = colorTmp.g;
    particleColors[i * 3 + 2] = colorTmp.b;

    const e = allNetworkEdges[eIdx];
    const t = particleT[i];
    particlePositions[i * 3] = e.ax + (e.bx - e.ax) * t;
    particlePositions[i * 3 + 1] = e.ay + (e.by - e.ay) * t;
    particlePositions[i * 3 + 2] = e.az + (e.bz - e.az) * t;
  }

  const particleGeo = new THREE.BufferGeometry();
  const particlePosAttr = new THREE.BufferAttribute(particlePositions, 3);
  particleGeo.setAttribute('position', particlePosAttr);
  particleGeo.setAttribute('color', new THREE.BufferAttribute(particleColors, 3));
  const particleMat = new THREE.PointsMaterial({
    size: 4.0,
    map: tex.particleGlowMap,
    vertexColors: true,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const networkParticles = new THREE.Points(particleGeo, particleMat);
  networkParticles.frustumCulled = false;
  trackGroup.add(networkParticles);

  // =========================================================================
  // 4. PANORAMIC GIANT CENTRAL PORTAL CONNECTING ALL 3 AIR ZONE TUBES
  // =========================================================================
  const portalCenter = new THREE.Vector3();
  for (const mp of airZoneMidpoints) {
    portalCenter.add(mp);
  }
  if (airZoneMidpoints.length > 0) {
    portalCenter.multiplyScalar(1 / airZoneMidpoints.length);
  }
  // Elevate majestically in the center of the track loop for a sweeping panoramic view!
  portalCenter.y += 42;

  const portalGroup = new THREE.Group();
  portalGroup.position.copy(portalCenter);
  // Tilt slightly so the glowing vortex face is dramatically visible from all 3 air zones
  portalGroup.rotation.x = 0.22;

  // Outer colossal black mechanical portal ring
  const giantOuterRing = new THREE.Mesh(
    new THREE.TorusGeometry(88, 4.4, 14, 56),
    obsidianMat,
  );
  portalGroup.add(giantOuterRing);

  // 12 radial white & sky-blue stabilizer pylons around the outer portal ring
  const pylonBlockGeo = new THREE.BoxGeometry(5.5, 18, 8.5);
  const pylonGlowGeo = new THREE.BoxGeometry(2.2, 16, 9.2);
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const fin = new THREE.Group();
    fin.position.set(Math.cos(ang) * 90, Math.sin(ang) * 90, 0);
    fin.rotation.z = ang + Math.PI * 0.5;
    fin.add(new THREE.Mesh(pylonBlockGeo, darkSteelMat));
    fin.add(new THREE.Mesh(pylonGlowGeo, i % 2 === 0 ? skyBlueGlowMat : whiteGlowMat));
    portalGroup.add(fin);
  }

  // Middle counter-rotating bright white & obsidian segmented ring
  const midRingGroup = new THREE.Group();
  const giantMidRing = new THREE.Mesh(
    new THREE.TorusGeometry(75, 2.5, 12, 48),
    whiteGlowMat,
  );
  midRingGroup.add(giantMidRing);
  portalGroup.add(midRingGroup);
  animated.push({
    obj: midRingGroup,
    rotSpeedY: 0,
    rotSpeedX: 0,
    bobAmp: 0,
    baseY: 0,
    phase: 0,
  });

  // Inner sky-blue plasma ring
  const giantInnerRing = new THREE.Mesh(
    new THREE.TorusGeometry(65, 1.8, 12, 48),
    skyBlueGlowMat,
  );
  portalGroup.add(giantInnerRing);

  // Custom GLSL Swirling Portal Vortex Disc (black core + sky-blue & white energy arcs)
  const portalUniforms = {
    uTime: { value: 0 },
  };
  const vortexMat = new THREE.ShaderMaterial({
    uniforms: portalUniforms,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        float r = length(vUv);
        if (r > 1.0) discard;

        float angle = atan(vUv.y, vUv.x);
        float spiral1 = sin(angle * 6.0 - r * 14.0 + uTime * 2.4) * 0.5 + 0.5;
        float spiral2 = cos(angle * 4.0 + r * 10.0 - uTime * 1.7) * 0.5 + 0.5;
        float rings = sin(r * 24.0 - uTime * 3.2) * 0.5 + 0.5;

        // Deep obsidian black core transitioning to glowing sky-blue and white rim
        vec3 colBlack = vec3(0.02, 0.04, 0.09);
        vec3 colSky = vec3(0.18, 0.78, 1.0);
        vec3 colWhite = vec3(0.95, 0.99, 1.0);

        float energy = pow(r, 1.15) * (0.45 + 0.55 * spiral1 * spiral2);
        float ringFlash = smoothstep(0.72, 0.98, rings) * smoothstep(0.15, 0.95, r);
        float rim = smoothstep(0.72, 0.98, r);

        vec3 col = mix(colBlack, colSky, clamp(energy * 1.25 + rim * 0.85, 0.0, 1.0));
        col += colWhite * (ringFlash * 0.48 + pow(rim, 2.2) * 0.85);

        float alpha = smoothstep(1.0, 0.88, r) * (0.72 + 0.25 * rim);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const vortexDisc = new THREE.Mesh(new THREE.CircleGeometry(64.5, 48), vortexMat);
  portalGroup.add(vortexDisc);

  // Also add an orthogonal intersecting hologram ring so the Giant Portal reads 3D from EVERY angle!
  const crossRing = new THREE.Mesh(
    new THREE.TorusGeometry(82, 1.6, 10, 48),
    skyBlueGlowMat,
  );
  crossRing.rotation.y = Math.PI * 0.5;
  portalGroup.add(crossRing);

  trackGroup.add(portalGroup);

  // =========================================================================
  // 4B. UNDER-ROAD LIGHT BLUE PLASMA PILLARS ALONG THE CENTER OF THE ROAD
  //     + BLACK METAL FLOORING WITH WHITE MIST BELOW THE TRACK
  // =========================================================================
  const floorY = -66;

  const opaquePlasmaMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: portalUniforms.uTime,
    },
    transparent: false,
    depthWrite: true,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalDir;
      void main() {
        vUv = uv;
        vNormalDir = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalDir;

      void main() {
        vec2 uv = vUv;
        float flow1 = sin(uv.x * 16.0 + uv.y * 12.0 - uTime * 2.2) * 0.5 + 0.5;
        float flow2 = cos(uv.x * 9.0 - uv.y * 18.0 + uTime * 1.6) * 0.5 + 0.5;
        float veins = sin((uv.x * 22.0 + sin(uv.y * 8.0 - uTime * 1.4) * 1.8) + uTime * 1.1) * 0.5 + 0.5;
        float pulse = pow(flow1 * flow2, 1.3);
        float ribbon = smoothstep(0.68, 0.96, veins);

        // Rich opaque light-blue plasma palette (#42c2ff -> #8be9ff -> #e0f9ff core filaments)
        vec3 colDeep = vec3(0.24, 0.68, 0.94);
        vec3 colLight = vec3(0.56, 0.88, 1.0);
        vec3 colCore = vec3(0.88, 0.98, 1.0);

        vec3 col = mix(colDeep, colLight, clamp(0.35 + pulse * 0.75, 0.0, 1.0));
        col = mix(col, colCore, ribbon * 0.42);

        // Bright plasma energy crest right under the road lip
        float topCrest = smoothstep(0.88, 1.0, uv.y);
        col += vec3(0.22, 0.30, 0.35) * topCrest;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  // Under-road center light-blue plasma pillars along every road segment
  interface PlasmaCenterPillar {
    x: number;
    y: number;
    z: number;
    h: number;
    rotY: number;
  }
  const plasmaPillars: PlasmaCenterPillar[] = [];

  for (const seg of layout.roadSegments) {
    const segLen = seg.endS - seg.startS;
    const stepS = 26;
    const count = Math.max(2, Math.floor((segLen - 12) / stepS));
    for (let i = 0; i <= count; i++) {
      const s = seg.startS + 6 + (count > 0 ? (i / count) * (segLen - 12) : 0);
      const sample = sampleTrack(cfg, s);
      const trackYaw = Math.atan2(sample.tangent.x, sample.tangent.z);
      const topY = sample.pos.y - 0.36;
      const pHeight = Math.max(30, topY - floorY);
      plasmaPillars.push({
        x: sample.pos.x,
        y: topY - pHeight * 0.5,
        z: sample.pos.z,
        h: pHeight,
        rotY: trackYaw,
      });
    }
  }

  if (plasmaPillars.length > 0) {
    const plasmaShaftGeo = new THREE.CylinderGeometry(2.0, 2.35, 1, 12);
    const plasmaCapGeo = new THREE.BoxGeometry(7.6, 2.0, 4.4);
    const plasmaRingGeo = new THREE.TorusGeometry(2.55, 0.24, 8, 20);
    plasmaRingGeo.rotateX(Math.PI / 2);

    const plasmaShaftMesh = new THREE.InstancedMesh(plasmaShaftGeo, opaquePlasmaMat, plasmaPillars.length);
    const plasmaCapMesh = new THREE.InstancedMesh(plasmaCapGeo, obsidianMat, plasmaPillars.length);
    const plasmaRingMesh = new THREE.InstancedMesh(plasmaRingGeo, whiteGlowMat, plasmaPillars.length * 2);

    for (let i = 0; i < plasmaPillars.length; i++) {
      const p = plasmaPillars[i];
      const topY = p.y + p.h * 0.5;
      dummy.rotation.set(0, p.rotY, 0);

      // Luminous light-blue plasma core pillar descending to the black metal floor
      dummy.position.set(p.x, p.y, p.z);
      dummy.scale.set(1, p.h, 1);
      dummy.updateMatrix();
      plasmaShaftMesh.setMatrixAt(i, dummy.matrix);

      // Obsidian containment collar tucked flush under the road deck
      dummy.position.set(p.x, topY - 1.0, p.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      plasmaCapMesh.setMatrixAt(i, dummy.matrix);

      // White glowing plasma containment rings along the pillar
      dummy.position.set(p.x, topY - 3.6, p.z);
      dummy.updateMatrix();
      plasmaRingMesh.setMatrixAt(i * 2, dummy.matrix);

      dummy.position.set(p.x, topY - 19.0, p.z);
      dummy.updateMatrix();
      plasmaRingMesh.setMatrixAt(i * 2 + 1, dummy.matrix);
    }

    plasmaShaftMesh.instanceMatrix.needsUpdate = true;
    plasmaCapMesh.instanceMatrix.needsUpdate = true;
    plasmaRingMesh.instanceMatrix.needsUpdate = true;
    trackGroup.add(plasmaShaftMesh, plasmaCapMesh, plasmaRingMesh);
  }

  // Black Metal Flooring below the Portal Hub track to completely hide the void
  const metalFloorGeo = new THREE.PlaneGeometry(2100, 2100);
  metalFloorGeo.rotateX(-Math.PI / 2);
  const metalFloorMat = new THREE.MeshStandardMaterial({
    map: tex.blackMetalFloorMap,
    color: 0xffffff,
    roughness: 0.3,
    metalness: 0.84,
  });
  const metalFloor = new THREE.Mesh(metalFloorGeo, metalFloorMat);
  metalFloor.position.set(centroid.x, floorY, centroid.z);
  trackGroup.add(metalFloor);

  // Layered Animated White Mist drifting above the Black Metal Flooring
  const createWhiteMistMat = (opacity: number, speedScale: number) =>
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: portalUniforms.uTime,
        uOpacity: { value: opacity },
        uSpeed: { value: speedScale },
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
        uniform float uSpeed;
        varying vec2 vUv;

        void main() {
          vec2 p = vUv * 11.0;
          float t = uTime * uSpeed;
          float m1 = sin(p.x * 1.3 + t * 0.25) * cos(p.y * 1.1 - t * 0.19);
          float m2 = sin((p.x - p.y) * 0.85 + t * 0.16) * 0.5 + 0.5;
          float m3 = cos(p.x * 2.1 + p.y * 1.7 - t * 0.22) * 0.5 + 0.5;
          float billow = clamp(0.42 + 0.34 * m1 + 0.32 * m2 * m3, 0.0, 1.0);
          float edgeFade = 1.0 - smoothstep(0.36, 0.5, length(vUv - 0.5));
          vec3 whiteMist = mix(vec3(0.84, 0.93, 1.0), vec3(1.0, 1.0, 1.0), m2);
          gl_FragColor = vec4(whiteMist, billow * edgeFade * uOpacity);
        }
      `,
    });

  const whiteMistGeo = new THREE.PlaneGeometry(2050, 2050);
  whiteMistGeo.rotateX(-Math.PI / 2);
  const whiteMistLow = new THREE.Mesh(whiteMistGeo, createWhiteMistMat(0.46, 1.0));
  whiteMistLow.position.set(centroid.x, floorY + 12, centroid.z);
  const whiteMistHigh = new THREE.Mesh(whiteMistGeo, createWhiteMistMat(0.24, 0.72));
  whiteMistHigh.position.set(centroid.x, floorY + 26, centroid.z);
  trackGroup.add(whiteMistLow, whiteMistHigh);

  // Giant Glowing Plasma Conduit Tubes physically connecting the Central Portal to all 3 Air Zone Tubes!
  const conduitGlassMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.2,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const conduitCollarGeo = new THREE.TorusGeometry(6.8, 0.55, 8, 20);

  for (let zIdx = 0; zIdx < airZoneMidpoints.length; zIdx++) {
    const targetMid = airZoneMidpoints[zIdx];
    const dirToZone = targetMid.clone().sub(portalCenter).normalize();
    // Start on the outer rim of the Giant Portal
    const pStart = portalCenter.clone().addScaledVector(dirToZone, 86);
    // Dock cleanly into the outer wall of the Air Zone plasma tube (never crossing the flight path!)
    const pEnd = targetMid.clone().addScaledVector(dirToZone, -tubeRadius);

    // Arch gracefully upward between the Giant Portal and the Air Zone tube
    const pCtrl1 = pStart.clone().lerp(pEnd, 0.35);
    pCtrl1.y += 28;
    const pCtrl2 = pStart.clone().lerp(pEnd, 0.7);
    pCtrl2.y += 18;

    const conduitCurve = new THREE.CatmullRomCurve3([pStart, pCtrl1, pCtrl2, pEnd]);
    const outerConduit = new THREE.Mesh(
      new THREE.TubeGeometry(conduitCurve, 28, 6.2, 10, false),
      conduitGlassMat,
    );
    const innerBeam = new THREE.Mesh(
      new THREE.TubeGeometry(conduitCurve, 24, 1.35, 8, false),
      whiteGlowMat,
    );
    trackGroup.add(outerConduit, innerBeam);

    // Evenly spaced glowing network collars along each connecting conduit tube
    for (let c = 1; c <= 5; c++) {
      const u = c / 6;
      const pt = conduitCurve.getPointAt(u);
      const tan = conduitCurve.getTangentAt(u).normalize();
      const collar = new THREE.Mesh(conduitCollarGeo, c % 2 === 0 ? whiteGlowMat : skyBlueGlowMat);
      collar.position.copy(pt);
      collar.lookAt(pt.clone().add(tan));
      trackGroup.add(collar);
    }
  }

  // =========================================================================
  // 5. START / FINISH ZONE: BIG ROAD OF BIG BENCHES (GRANDSTANDS),
  //    NEO CRYSTAL TUBES, AND PLASMA SCREENS WITH «НЕБЕСНЫЙ ФОРСАЖ» LOGO
  // =========================================================================
  const standStructMat = new THREE.MeshStandardMaterial({
    color: 0x070b14,
    metalness: 0.72,
    roughness: 0.3,
  });
  const benchMat = new THREE.MeshStandardMaterial({
    map: tex.benchCrowdMap,
    emissiveMap: tex.benchCrowdMap,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.65,
    roughness: 0.45,
    metalness: 0.25,
  });

  const bayLen = 28;
  const deckGeo = new THREE.BoxGeometry(15.5, 1.2, bayLen);
  const benchTierGeo = new THREE.BoxGeometry(2.5, 1.35, bayLen - 0.8);
  const backWallGeo = new THREE.BoxGeometry(1.1, 10.5, bayLen);
  const roofGeo = new THREE.BoxGeometry(16.5, 0.75, bayLen + 0.4);
  const roofStripGeo = new THREE.BoxGeometry(0.42, 0.42, bayLen + 0.2);
  const pillarSupportGeo = new THREE.BoxGeometry(1.2, 22, 1.4);

  // Neo Crystal Tube geometries for the Start/Finish grandstands
  const neoVertTubeGeo = new THREE.CylinderGeometry(0.68, 0.68, 9.6, 10);
  const neoVertCrystalGeo = new THREE.OctahedronGeometry(0.46, 0);
  neoVertCrystalGeo.scale(0.85, 2.2, 0.85);
  const neoVertCapGeo = new THREE.CylinderGeometry(0.82, 0.82, 0.42, 10);
  const neoHorizTubeGeo = new THREE.CylinderGeometry(0.42, 0.42, bayLen - 1.2, 10);
  neoHorizTubeGeo.rotateX(Math.PI / 2);

  const bayStartS = -98;
  const bayCount = 8;

  for (const side of [-1, 1]) {
    // In bay.lookAt(pos + tangent): local +Z = +tangent, local +Y = +up, local +X = -right.
    // Therefore outwardDir (away from road) = -side, roadDir (toward road) = +side.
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

      // Under-deck structural support pillars
      const supF = new THREE.Mesh(pillarSupportGeo, standStructMat);
      supF.position.set(0, -11, bayLen * 0.36);
      const supB = new THREE.Mesh(pillarSupportGeo, standStructMat);
      supB.position.set(0, -11, -bayLen * 0.36);
      bay.add(supF, supB);

      // Base grandstand platform
      const deck = new THREE.Mesh(deckGeo, standStructMat);
      deck.position.set(0, 0.2, 0);
      bay.add(deck);

      // Front horizontal Neo Crystal Tube rail facing the track road!
      const frontTube = new THREE.Mesh(neoHorizTubeGeo, glassTubeMat);
      frontTube.position.set(roadDir * 7.45, 1.35, 0);
      const frontCore = new THREE.Mesh(roofStripGeo, b % 2 === 0 ? skyBlueGlowMat : whiteGlowMat);
      frontCore.position.set(roadDir * 7.45, 1.35, 0);
      frontCore.scale.set(0.55, 0.55, 0.96);
      bay.add(frontTube, frontCore);

      // 5 stepped rows of large spectator benches rising AWAY from the track road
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

      // Cantilevered obsidian roof canopy
      const roof = new THREE.Mesh(roofGeo, standStructMat);
      roof.position.set(outwardDir * 0.4, 11.4, 0);
      roof.rotation.z = outwardDir * -0.1;
      bay.add(roof);

      // Glowing sky-blue & white leading canopy edge
      const canopyGlow = new THREE.Mesh(roofStripGeo, skyBlueGlowMat);
      canopyGlow.position.set(roadDir * 7.6, 10.6, 0);
      bay.add(canopyGlow);

      // Vertical Neo Crystal Tube Columns at front-left & front-right of each grandstand bay!
      for (const zOff of [-bayLen * 0.46, bayLen * 0.46]) {
        const colX = roadDir * 7.3;
        const tube = new THREE.Mesh(neoVertTubeGeo, glassTubeMat);
        tube.position.set(colX, 5.8, zOff);
        const capBot = new THREE.Mesh(neoVertCapGeo, whiteGlowMat);
        capBot.position.set(colX, 1.1, zOff);
        const capTop = new THREE.Mesh(neoVertCapGeo, whiteGlowMat);
        capTop.position.set(colX, 10.5, zOff);
        bay.add(tube, capBot, capTop);

        // 3 stacked glowing light-blue crystals inside each vertical neo-crystal tube
        for (let k = 0; k < 3; k++) {
          const crys = new THREE.Mesh(neoVertCrystalGeo, crystalCoreMat);
          crys.position.set(colX, 2.8 + k * 3.0, zOff);
          bay.add(crys);
        }
      }

      trackGroup.add(bay);
    }
  }

  // =========================================================================
  // 6. LARGE GLOWING PLASMA SCREENS SHOWING «НЕБЕСНЫЙ ФОРСАЖ» / "FLYING FORMULA"
  // =========================================================================
  const screenMat = new THREE.MeshStandardMaterial({
    map: tex.plasmaLogoMap,
    emissiveMap: tex.plasmaLogoMap,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.88,
    roughness: 0.16,
    metalness: 0.12,
  });
  const screenFrameMat = new THREE.MeshStandardMaterial({
    color: 0x060a14,
    metalness: 0.85,
    roughness: 0.22,
  });

  // 6A. Overhead Start/Finish Gantry Plasma Screens (front & back at s = 0) + Twin Neo Crystal Pylons
  const finSample = sampleTrack(cfg, 0);
  const archScreenGroup = new THREE.Group();
  archScreenGroup.position.copy(finSample.pos);
  archScreenGroup.lookAt(finSample.pos.clone().add(finSample.tangent));

  const archBacking = new THREE.Mesh(new THREE.BoxGeometry(22.4, 6.6, 1.5), screenFrameMat);
  archBacking.position.set(0, 17.6, 0);
  archScreenGroup.add(archBacking);

  const archTopBar = new THREE.Mesh(new THREE.BoxGeometry(22.8, 0.42, 1.7), skyBlueGlowMat);
  archTopBar.position.set(0, 21.0, 0);
  const archBotBar = new THREE.Mesh(new THREE.BoxGeometry(22.8, 0.42, 1.7), whiteGlowMat);
  archBotBar.position.set(0, 14.2, 0);
  archScreenGroup.add(archTopBar, archBotBar);

  const archFrontScreen = new THREE.Mesh(new THREE.PlaneGeometry(21.2, 5.8), screenMat);
  archFrontScreen.position.set(0, 17.6, -0.82);
  archFrontScreen.rotation.y = Math.PI;
  archScreenGroup.add(archFrontScreen);

  const archBackScreen = new THREE.Mesh(new THREE.PlaneGeometry(21.2, 5.8), screenMat);
  archBackScreen.position.set(0, 17.6, 0.82);
  archScreenGroup.add(archBackScreen);

  // Twin tall Neo Crystal Tubes flanking the Start/Finish gantry pillars
  const gantryTubeGeo = new THREE.CylinderGeometry(1.15, 1.15, 16.5, 12);
  const gantryCrystalGeo = new THREE.OctahedronGeometry(0.75, 0);
  gantryCrystalGeo.scale(0.85, 2.2, 0.85);
  for (const side of [-1, 1]) {
    const gx = side * (halfW + 2.8);
    const tube = new THREE.Mesh(gantryTubeGeo, glassTubeMat);
    tube.position.set(gx, 9.2, 0);
    archScreenGroup.add(tube);
    for (let k = 0; k < 4; k++) {
      const crys = new THREE.Mesh(gantryCrystalGeo, crystalCoreMat);
      crys.position.set(gx, 3.2 + k * 3.9, 0);
      archScreenGroup.add(crys);
    }
  }

  trackGroup.add(archScreenGroup);

  // 6B. Massive Roadside Jumbotron Plasma Screens flanking the Start/Finish grandstands
  const jumbotronS = [-48, 42, 104];
  const jumboBackingGeo = new THREE.BoxGeometry(21.2, 11.2, 1.4);
  const jumboScreenGeo = new THREE.PlaneGeometry(20.0, 10.2);
  const jumboPylonGeo = new THREE.BoxGeometry(1.5, 26, 1.5);
  const jumboTrimGeo = new THREE.BoxGeometry(21.6, 0.45, 1.6);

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

      const topBar = new THREE.Mesh(jumboTrimGeo, skyBlueGlowMat);
      topBar.position.y = 5.8;
      const botBar = new THREE.Mesh(jumboTrimGeo, whiteGlowMat);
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
  // 7. PER-FRAME ANIMATION UPDATE (CONNECTIVITY PARTICLES, PORTAL VORTEX, CRYSTALS)
  // =========================================================================
  const update = (dt: number, elapsed: number): void => {
    // Animate Portal Vortex shader & counter-rotating mechanical rings
    portalUniforms.uTime.value = elapsed;
    midRingGroup.rotation.z += dt * 0.42;
    crossRing.rotation.z -= dt * 0.28;
    giantInnerRing.rotation.z -= dt * 0.55;

    // Gentle luminous shimmer on crystals
    crystalCoreMat.emissiveIntensity = 1.65 + Math.sin(elapsed * 2.8) * 0.32;

    // Advance all network connectivity particles along their graph edges
    if (allNetworkEdges.length > 0) {
      const arr = particlePosAttr.array as Float32Array;
      for (let i = 0; i < particleCount; i++) {
        let t = particleT[i] + particleSpeed[i] * dt;
        if (t > 1) {
          t -= 1;
          // Hop to a nearby edge so data streams feel alive across the whole network
          particleEdgeIdx[i] = (particleEdgeIdx[i] + 7) % allNetworkEdges.length;
        } else if (t < 0) {
          t += 1;
          particleEdgeIdx[i] =
            (particleEdgeIdx[i] - 7 + allNetworkEdges.length) % allNetworkEdges.length;
        }
        particleT[i] = t;

        const e = allNetworkEdges[particleEdgeIdx[i]];
        const o = i * 3;
        arr[o] = e.ax + (e.bx - e.ax) * t;
        arr[o + 1] = e.ay + (e.by - e.ay) * t;
        arr[o + 2] = e.az + (e.bz - e.az) * t;
      }
      particlePosAttr.needsUpdate = true;
    }
  };

  return {
    animated,
    update,
    textures: [
      tex.circuitBoardMap,
      tex.blackMetalFloorMap,
      tex.plasmaLogoMap,
      tex.benchCrowdMap,
      tex.particleGlowMap,
    ],
  };
}
