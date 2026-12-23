import * as THREE from 'three';
import { sampleTrack, isInAirZone, type TrackLayout } from './tracks';
import type { TrackId } from './types';

export interface GrandstandCrowdResult {
  update: (dt: number, elapsed: number) => void;
  spectatorCount: number;
  bannerCount: number;
}

const BANNER_COLS = 2;
const BANNER_ROWS = 4;

let cachedBannerAtlas: THREE.CanvasTexture | null = null;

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
 * Merges an array of indexed or non-indexed BufferGeometries (with position, normal, uv, color)
 * into a single non-indexed BufferGeometry so multi-part stylized silhouettes render in one draw call.
 */
function mergeColoredGeometries(
  parts: Array<{ geo: THREE.BufferGeometry; color: [number, number, number] }>,
): THREE.BufferGeometry {
  let totalVerts = 0;
  const nonIndexed = parts.map((p) => {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
    totalVerts += g.getAttribute('position').count;
    return { g, color: p.color };
  });

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);

  let offset = 0;
  for (const { g, color } of nonIndexed) {
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const norm = g.getAttribute('normal') as THREE.BufferAttribute;
    const count = pos.count;

    for (let i = 0; i < count; i++) {
      const idx = (offset + i) * 3;
      positions[idx] = pos.getX(i);
      positions[idx + 1] = pos.getY(i);
      positions[idx + 2] = pos.getZ(i);

      if (norm) {
        normals[idx] = norm.getX(i);
        normals[idx + 1] = norm.getY(i);
        normals[idx + 2] = norm.getZ(i);
      } else {
        normals[idx] = 0;
        normals[idx + 1] = 1;
        normals[idx + 2] = 0;
      }

      colors[idx] = color[0];
      colors[idx + 1] = color[1];
      colors[idx + 2] = color[2];
    }

    offset += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return merged;
}

/**
 * Creates a vibrant 2x4 (8-design) procedural cheering banner texture atlas.
 * Shared across all tracks via a single InstancedMesh draw call.
 */
function getBannerAtlasTexture(): THREE.CanvasTexture {
  if (cachedBannerAtlas) return cachedBannerAtlas;

  const w = 1024;
  const h = 1024;
  const cellW = w / BANNER_COLS;
  const cellH = h / BANNER_ROWS;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  interface BannerSpec {
    bgA: string;
    bgB: string;
    border: string;
    text: string;
    textColor: string;
    accentColor: string;
    motif: 'chevrons' | 'stars' | 'bolts' | 'wings' | 'checkers' | 'crown';
  }

  const specs: BannerSpec[] = [
    {
      bgA: '#091836',
      bgB: '#123966',
      border: '#2cf4ff',
      text: 'GO! GO! GO!',
      textColor: '#ffffff',
      accentColor: '#ffd147',
      motif: 'chevrons',
    },
    {
      bgA: '#3b0b34',
      bgB: '#7a1252',
      border: '#ffd147',
      text: '★  #1  ★',
      textColor: '#fff5b8',
      accentColor: '#2cf4ff',
      motif: 'stars',
    },
    {
      bgA: '#1d0c3d',
      bgB: '#4a1269',
      border: '#ff3ca6',
      text: 'TURBO!',
      textColor: '#ffffff',
      accentColor: '#38f2ff',
      motif: 'bolts',
    },
    {
      bgA: '#06263d',
      bgB: '#0c5278',
      border: '#58ffd6',
      text: 'FLY HIGH!',
      textColor: '#e8fcff',
      accentColor: '#ffd147',
      motif: 'wings',
    },
    {
      bgA: '#421208',
      bgB: '#8f250b',
      border: '#ffb84d',
      text: 'NITRO!',
      textColor: '#fff4c2',
      accentColor: '#ff5252',
      motif: 'chevrons',
    },
    {
      bgA: '#093026',
      bgB: '#10664a',
      border: '#42ff9e',
      text: 'SPEED!',
      textColor: '#ffffff',
      accentColor: '#ffd147',
      motif: 'checkers',
    },
    {
      bgA: '#121942',
      bgB: '#2d2678',
      border: '#ffd147',
      text: 'WIN!',
      textColor: '#ffe97a',
      accentColor: '#ff6ec7',
      motif: 'crown',
    },
    {
      bgA: '#071426',
      bgB: '#0f365c',
      border: '#38bdf8',
      text: '★ BOOST! ★',
      textColor: '#ffffff',
      accentColor: '#58ffd6',
      motif: 'checkers',
    },
  ];

  // Note: Canvas Y=0 is top, WebGL UV v=0 is bottom.
  // Draw cell (col, row) where row 0 is at the bottom of the canvas (v in [0, 0.25]).
  specs.forEach((spec, idx) => {
    const col = idx % BANNER_COLS;
    const rowFromBottom = Math.floor(idx / BANNER_COLS);
    const x0 = col * cellW;
    const y0 = (BANNER_ROWS - 1 - rowFromBottom) * cellH;

    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, cellW, cellH);
    ctx.clip();

    // Rich diagonal gradient backdrop
    const grad = ctx.createLinearGradient(x0, y0, x0 + cellW, y0 + cellH);
    grad.addColorStop(0, spec.bgA);
    grad.addColorStop(0.5, spec.bgB);
    grad.addColorStop(1, spec.bgA);
    ctx.fillStyle = grad;
    ctx.fillRect(x0, y0, cellW, cellH);

    // Subtle graphic background motif
    ctx.fillStyle = spec.accentColor;
    if (spec.motif === 'checkers') {
      ctx.globalAlpha = 0.25;
      const sq = 26;
      for (let gx = 0; gx < cellW; gx += sq) {
        for (let gy = 0; gy < 2; gy++) {
          if (((gx / sq) + gy) % 2 === 0) {
            ctx.fillRect(x0 + gx, y0 + 14 + gy * sq, sq, sq);
            ctx.fillRect(x0 + gx, y0 + cellH - 14 - (gy + 1) * sq, sq, sq);
          }
        }
      }
    } else if (spec.motif === 'chevrons') {
      ctx.globalAlpha = 0.22;
      for (let c = 0; c < 4; c++) {
        const cx = x0 + 50 + c * 115;
        ctx.beginPath();
        ctx.moveTo(cx, y0 + 28);
        ctx.lineTo(cx + 42, y0 + cellH * 0.5);
        ctx.lineTo(cx, y0 + cellH - 28);
        ctx.lineTo(cx + 28, y0 + cellH - 28);
        ctx.lineTo(cx + 70, y0 + cellH * 0.5);
        ctx.lineTo(cx + 28, y0 + 28);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      // Energetic speed stripes / rays
      ctx.globalAlpha = 0.16;
      for (let s = 0; s < 5; s++) {
        ctx.fillRect(x0 + 20, y0 + 28 + s * 46, cellW - 40, 12);
      }
    }
    ctx.globalAlpha = 1;

    // Bright outer neon frame & inner accent frame
    ctx.strokeStyle = spec.border;
    ctx.lineWidth = 14;
    ctx.strokeRect(x0 + 12, y0 + 12, cellW - 24, cellH - 24);

    ctx.strokeStyle = spec.accentColor;
    ctx.lineWidth = 4;
    ctx.strokeRect(x0 + 26, y0 + 26, cellW - 52, cellH - 52);

    // Bold cheering typography
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 74px "ChakraPetch", "ChakraTech", "DejaVu Sans", sans-serif';
    ctx.shadowColor = spec.border;
    ctx.shadowBlur = 18;
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(6, 10, 24, 0.85)';
    ctx.strokeText(spec.text, x0 + cellW * 0.5, y0 + cellH * 0.53, cellW - 76);
    ctx.fillStyle = spec.textColor;
    ctx.fillText(spec.text, x0 + cellW * 0.5, y0 + cellH * 0.53, cellW - 76);

    ctx.restore();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cachedBannerAtlas = tex;
  return tex;
}

/**
 * Builds stylized low-poly spectator torso + legs geometry (feet at y = 0, shoulders at y = 1.32).
 */
function createSpectatorBodyGeometry(isPixelTrack: boolean): THREE.BufferGeometry {
  const parts: Array<{ geo: THREE.BufferGeometry; color: [number, number, number] }> = [];

  // Left & right legs (darker charcoal tint so pants contrast with vibrant jersey!)
  const legW = isPixelTrack ? 0.19 : 0.17;
  const legGeoL = new THREE.BoxGeometry(legW, 0.58, legW);
  legGeoL.translate(-0.13, 0.29, 0);
  parts.push({ geo: legGeoL, color: [0.26, 0.29, 0.37] });

  const legGeoR = new THREE.BoxGeometry(legW, 0.58, legW);
  legGeoR.translate(0.13, 0.29, 0);
  parts.push({ geo: legGeoR, color: [0.26, 0.29, 0.37] });

  // Torso / jacket (full bright vertex color so instanceColor pops!)
  const torsoGeo = isPixelTrack
    ? new THREE.BoxGeometry(0.56, 0.72, 0.34)
    : new THREE.CylinderGeometry(0.3, 0.24, 0.74, 7);
  if (!isPixelTrack) {
    torsoGeo.scale(1.0, 1.0, 0.65);
  }
  torsoGeo.translate(0, 0.94, 0);
  parts.push({ geo: torsoGeo, color: [1.0, 1.0, 1.0] });

  // Bright sporty chest stripe / racing bib highlight
  const stripeGeo = new THREE.BoxGeometry(isPixelTrack ? 0.58 : 0.46, 0.16, isPixelTrack ? 0.36 : 0.36);
  stripeGeo.translate(0, 1.0, 0.02);
  parts.push({ geo: stripeGeo, color: [1.15, 1.15, 1.15] });

  return mergeColoredGeometries(parts);
}

/**
 * Builds stylized spectator head + front visor/sunglasses (facing +Z, centered at local y = 1.56).
 */
function createSpectatorHeadGeometry(isPixelTrack: boolean): THREE.BufferGeometry {
  const parts: Array<{ geo: THREE.BufferGeometry; color: [number, number, number] }> = [];

  const headGeo = isPixelTrack
    ? new THREE.BoxGeometry(0.4, 0.4, 0.4)
    : new THREE.IcosahedronGeometry(0.23, 1);
  if (!isPixelTrack) {
    headGeo.scale(0.95, 1.08, 0.96);
  }
  headGeo.translate(0, 1.56, 0);
  parts.push({ geo: headGeo, color: [1.0, 1.0, 1.0] });

  // Stylized visor / sunglasses on the front (+Z) face so orientation reads clearly
  const visorGeo = new THREE.BoxGeometry(0.32, 0.1, 0.1);
  visorGeo.translate(0, 1.58, 0.18);
  parts.push({ geo: visorGeo, color: [0.14, 0.18, 0.28] });

  return mergeColoredGeometries(parts);
}

/**
 * Builds a single cheering arm with shoulder pivot at (0, 0, 0) extending UPWARD to y = 0.60.
 */
function createSpectatorArmGeometry(isPixelTrack: boolean): THREE.BufferGeometry {
  const parts: Array<{ geo: THREE.BufferGeometry; color: [number, number, number] }> = [];

  const sleeveGeo = isPixelTrack
    ? new THREE.BoxGeometry(0.16, 0.48, 0.16)
    : new THREE.CylinderGeometry(0.075, 0.09, 0.48, 6);
  sleeveGeo.translate(0, 0.24, 0);
  parts.push({ geo: sleeveGeo, color: [0.95, 0.95, 0.95] });

  // Bright hand / cheering glove tip
  const handGeo = isPixelTrack
    ? new THREE.BoxGeometry(0.15, 0.15, 0.15)
    : new THREE.SphereGeometry(0.085, 6, 5);
  handGeo.translate(0, 0.53, 0);
  parts.push({ geo: handGeo, color: [1.18, 1.12, 1.04] });

  return mergeColoredGeometries(parts);
}

/**
 * Builds twin banner poles relative to raised hand height (y = 0 at hands, rising to y = 1.25).
 */
function createBannerPolesGeometry(): THREE.BufferGeometry {
  const parts: Array<{ geo: THREE.BufferGeometry; color: [number, number, number] }> = [];

  for (const side of [-1, 1]) {
    const poleGeo = new THREE.CylinderGeometry(0.045, 0.045, 1.38, 6);
    poleGeo.translate(side * 0.92, 0.56, 0);
    parts.push({ geo: poleGeo, color: [0.85, 0.9, 0.98] });

    const finialGeo = new THREE.OctahedronGeometry(0.085, 0);
    finialGeo.translate(side * 0.92, 1.28, 0);
    parts.push({ geo: finialGeo, color: [1.2, 1.15, 0.7] });
  }

  return mergeColoredGeometries(parts);
}

/**
 * Returns vibrant track-cohesive outfit palettes for spectators.
 */
function getOutfitPalette(trackId: TrackId): number[] {
  if (trackId === 'pixel') {
    return [0x42ff9e, 0x38f2ff, 0xff75c3, 0xffd147, 0xff7838, 0xf2f7ff, 0x8b6eff, 0x22d972];
  }
  if (trackId === 'oasis') {
    return [0x58ffd6, 0xffb84d, 0x2cf4ff, 0xff6e9c, 0x63ff85, 0xfff0cc, 0xff7b42, 0x38bdf8];
  }
  if (trackId === 'portal') {
    return [0x38bdf8, 0x00d8ff, 0xffffff, 0x7dd3fc, 0x818cf8, 0x22d3ee, 0xc7e9ff, 0x60a5fa];
  }
  // Cyber Megapolis default
  return [0x2cf4ff, 0xff3ca6, 0xffd147, 0x9b5cff, 0x38ff9c, 0xff7338, 0xf0f6ff, 0x3b82f6];
}

const HEAD_PALETTE = [
  0xf6c9a8, // warm light skin
  0xe3a87e, // medium warm skin
  0xc6865c, // tan skin
  0x8d583c, // rich brown skin
  0xf2d6c3, // fair skin
  0xd4956b, // golden tan
  0x2cf4ff, // futuristic neon helmet
  0xffd147, // golden racing helmet
  0xf0f6ff, // white pilot helmet
];

/**
 * Populates all Start/Finish grandstand benches across all 4 tracks with a dense,
 * lively crowd of stylized 3D spectators jumping, waving their arms, and holding
 * animated glowing cheering banners — all driven on the GPU via InstancedMesh +
 * vertex shader animation (6 draw calls total, zero per-frame CPU matrix loops!).
 */
export function buildGrandstandCrowd(
  layout: TrackLayout,
  trackGroup: THREE.Group,
): GrandstandCrowdResult {
  const cfg = layout.config;
  const halfW = cfg.roadWidth * 0.5;
  const isPixelTrack = cfg.id === 'pixel';
  const rand = mulberry32(
    cfg.id === 'cyber' ? 88101 : cfg.id === 'pixel' ? 88202 : cfg.id === 'oasis' ? 88303 : 88404,
  );
  const outfitPalette = getOutfitPalette(cfg.id);

  // Match exact grandstand bay parameters across all 4 tracks
  const bayLen = 28;
  const bayStartS = -98;
  const bayCount = 8;
  const tiers = 5;
  const seatsPerTier = 15;
  const benchSpan = bayLen - 2.4; // keep slightly inset from bay ends

  interface SpectatorEntry {
    x: number;
    y: number;
    z: number;
    yaw: number;
    scale: number;
    outfitHex: number;
    headHex: number;
    phase: number;
    jumpFreq: number;
    jumpAmp: number;
    waveStyle: number;
    hasBanner: boolean;
    bannerTileCol: number;
    bannerTileRow: number;
    bannerScaleX: number;
    bannerScaleY: number;
  }

  const spectators: SpectatorEntry[] = [];
  const bayDummy = new THREE.Object3D();
  const localPos = new THREE.Vector3();
  const worldPos = new THREE.Vector3();

  for (const side of [-1, 1]) {
    const outwardDir = -side;
    const roadDir = side;

    for (let b = 0; b < bayCount; b++) {
      const s = bayStartS + b * (bayLen + 1.2);
      if (isInAirZone(layout, s)) continue;

      const sample = sampleTrack(cfg, s);
      bayDummy.position.copy(sample.pos).addScaledVector(sample.right, side * (halfW + 9.5));
      bayDummy.position.y += 0.2;
      bayDummy.lookAt(bayDummy.position.clone().add(sample.tangent));
      bayDummy.updateMatrix();

      // World direction facing the track road from this grandstand side
      const faceDirX = -side * sample.right.x;
      const faceDirZ = -side * sample.right.z;
      const baseYaw = Math.atan2(faceDirX, faceDirZ);

      for (let tier = 0; tier < tiers; tier++) {
        const tierX = roadDir * 5.2 + outwardDir * (tier * 2.55);
        // Bench box is centered at tierY = 1.45 + tier * 1.48 with height 1.35 -> top at +0.675
        const tierTopY = 1.45 + tier * 1.48 + 0.675;

        let lastBannerSeat = -3;

        for (let seat = 0; seat < seatsPerTier; seat++) {
          // Keep benches packed (~96% full) with tiny natural variation
          if (rand() < 0.04) continue;

          const frac = seatsPerTier > 1 ? seat / (seatsPerTier - 1) - 0.5 : 0;
          const seatZ = frac * benchSpan + (rand() - 0.5) * 0.42;
          const seatX = tierX + (rand() - 0.5) * 0.48;

          localPos.set(seatX, tierTopY, seatZ);
          worldPos.copy(localPos).applyMatrix4(bayDummy.matrix);

          // Decide whether this spectator holds up a cheering banner (avoid adjacent overlap)
          const bannerChance = tier === 4 ? 0.1 : 0.21;
          const canBanner = seat - lastBannerSeat >= 2 && seat > 0 && seat < seatsPerTier - 1;
          const hasBanner = canBanner && rand() < bannerChance;
          if (hasBanner) lastBannerSeat = seat;

          const tileIdx = Math.floor(rand() * (BANNER_COLS * BANNER_ROWS));
          const scale = 0.92 + rand() * 0.2;

          spectators.push({
            x: worldPos.x,
            y: worldPos.y,
            z: worldPos.z,
            yaw: baseYaw + (rand() - 0.5) * 0.26,
            scale,
            outfitHex: outfitPalette[Math.floor(rand() * outfitPalette.length)],
            headHex: HEAD_PALETTE[Math.floor(rand() * HEAD_PALETTE.length)],
            phase: rand() * Math.PI * 2,
            jumpFreq: 5.2 + rand() * 3.8, // energetic varied cheering tempo
            jumpAmp: (0.28 + rand() * 0.26) * (hasBanner ? 0.85 : 1.0),
            waveStyle: rand() < 0.5 ? 1.0 : 0.0, // alternating vs both-hands pump
            hasBanner,
            bannerTileCol: tileIdx % BANNER_COLS,
            bannerTileRow: Math.floor(tileIdx / BANNER_COLS),
            bannerScaleX: 0.92 + rand() * 0.24,
            bannerScaleY: tier === 4 ? 0.78 : 0.9 + rand() * 0.2,
          });
        }
      }
    }
  }

  const count = spectators.length;
  const bannerSpecs = spectators.filter((sp) => sp.hasBanner);
  const bannerCount = bannerSpecs.length;

  const uCrowdTime = { value: 0 };

  if (count === 0) {
    return {
      update: () => {},
      spectatorCount: 0,
      bannerCount: 0,
    };
  }

  // Helper: injects GPU jumping & cheering sway animation + subtle under-canopy vibrancy lift
  const applyCrowdBodyShader = (mat: THREE.MeshStandardMaterial, cacheKey: string, lift = 0.28) => {
    mat.customProgramCacheKey = () => cacheKey;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uCrowdTime = uCrowdTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uCrowdTime;
          attribute vec4 aCrowdAnim;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float cCycle = uCrowdTime * aCrowdAnim.y + aCrowdAnim.x;
          float cHop = pow(max(0.0, sin(cCycle)), 1.35) * aCrowdAnim.z;
          float cSway = sin(cCycle * 0.5 + aCrowdAnim.x) * 0.065;
          transformed.x += cSway * max(0.0, transformed.y);
          transformed.y += cHop;`,
        );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * ${lift.toFixed(2)};`,
      );
    };
  };

  // Helper: injects GPU waving-arm + jumping animation (around shoulder pivot at local 0,0,0)
  const applyCrowdArmShader = (mat: THREE.MeshStandardMaterial) => {
    mat.customProgramCacheKey = () => 'crowd_arm_v2';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uCrowdTime = uCrowdTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uCrowdTime;
          attribute vec4 aCrowdAnim;
          attribute float aArmSide;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float cCycle = uCrowdTime * aCrowdAnim.y + aCrowdAnim.x;
          float cHop = pow(max(0.0, sin(cCycle)), 1.35) * aCrowdAnim.z;
          float sideSign = sign(aArmSide);
          float isHolding = step(1.5, abs(aArmSide));

          // Free cheering arm: energetic side-to-side wave + forward cheering pump
          float waveAng = sin(uCrowdTime * (aCrowdAnim.y * 1.45) + aCrowdAnim.x + (sideSign > 0.0 ? 0.0 : aCrowdAnim.w * 3.14159));
          float angZ = mix(sideSign * (0.28 + 0.42 * waveAng), sin(cCycle * 0.5 + aCrowdAnim.x) * 0.14, isHolding);
          float angX = mix(0.18 + 0.36 * sin(cCycle + sideSign * 0.45), 0.06 * sin(cCycle), isHolding);

          // Rotate around shoulder pivot (X then Z)
          float cx = cos(angX);
          float sx = sin(angX);
          float y1 = transformed.y * cx - transformed.z * sx;
          float z1 = transformed.y * sx + transformed.z * cx;

          float cz = cos(angZ);
          float sz = sin(angZ);
          float x2 = transformed.x * cz - y1 * sz;
          float y2 = transformed.x * sz + y1 * cz;

          transformed.x = x2 + sin(cCycle * 0.5 + aCrowdAnim.x) * 0.08;
          transformed.y = y2 + cHop;
          transformed.z = z1;`,
        );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * 0.28;`,
      );
    };
  };

  // Helper: injects GPU banner bobbing, swaying, fabric flutter & atlas tile selection
  const applyBannerShader = (mat: THREE.MeshStandardMaterial, hasAtlasUv: boolean, cacheKey: string) => {
    mat.customProgramCacheKey = () => cacheKey;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uCrowdTime = uCrowdTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uCrowdTime;
          attribute vec4 aCrowdAnim;
          ${hasAtlasUv ? 'attribute vec2 aBannerTile;' : ''}`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float bCycle = uCrowdTime * aCrowdAnim.y + aCrowdAnim.x;
          float bHop = pow(max(0.0, sin(bCycle)), 1.35) * aCrowdAnim.z;
          float bTilt = sin(bCycle * 0.5 + aCrowdAnim.x) * 0.15;
          float bCt = cos(bTilt);
          float bSt = sin(bTilt);
          float bx = transformed.x * bCt - transformed.y * bSt;
          float by = transformed.x * bSt + transformed.y * bCt;
          float flutter = sin(uCrowdTime * 6.8 + aCrowdAnim.x + transformed.x * 2.4) * 0.065;
          transformed.x = bx;
          transformed.y = by + bHop;
          transformed.z += flutter;`,
        );

      if (hasAtlasUv) {
        shader.vertexShader = shader.vertexShader.replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
          #ifdef USE_MAP
            vMapUv = (vMapUv + aBannerTile) * vec2(${(1 / BANNER_COLS).toFixed(4)}, ${(1 / BANNER_ROWS).toFixed(4)});
          #endif
          #ifdef USE_EMISSIVEMAP
            vEmissiveMapUv = (vEmissiveMapUv + aBannerTile) * vec2(${(1 / BANNER_COLS).toFixed(4)}, ${(1 / BANNER_ROWS).toFixed(4)});
          #endif`,
        );
      }
    };
  };

  // Shared geometries
  const bodyGeo = createSpectatorBodyGeometry(isPixelTrack);
  const headGeo = createSpectatorHeadGeometry(isPixelTrack);
  const armGeo = createSpectatorArmGeometry(isPixelTrack);

  // Per-instance animation buffers
  const bodyAnimArr = new Float32Array(count * 4);
  const armAnimArr = new Float32Array(count * 2 * 4);
  const armSideArr = new Float32Array(count * 2);

  bodyGeo.setAttribute('aCrowdAnim', new THREE.InstancedBufferAttribute(bodyAnimArr, 4));
  headGeo.setAttribute('aCrowdAnim', new THREE.InstancedBufferAttribute(bodyAnimArr, 4));
  armGeo.setAttribute('aCrowdAnim', new THREE.InstancedBufferAttribute(armAnimArr, 4));
  armGeo.setAttribute('aArmSide', new THREE.InstancedBufferAttribute(armSideArr, 1));

  // Stylized materials
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.52,
    metalness: 0.04,
  });
  applyCrowdBodyShader(bodyMat, 'crowd_body_v2', 0.3);

  const headMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.48,
    metalness: 0.04,
  });
  applyCrowdBodyShader(headMat, 'crowd_head_v2', 0.2);

  const armMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.52,
    metalness: 0.04,
  });
  applyCrowdArmShader(armMat);

  const bodyMesh = new THREE.InstancedMesh(bodyGeo, bodyMat, count);
  const headMesh = new THREE.InstancedMesh(headGeo, headMat, count);
  const armMesh = new THREE.InstancedMesh(armGeo, armMat, count * 2);
  bodyMesh.frustumCulled = false;
  headMesh.frustumCulled = false;
  armMesh.frustumCulled = false;

  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const sp = spectators[i];

    // Body & head share identical root transform at spectator's feet
    dummy.position.set(sp.x, sp.y, sp.z);
    dummy.rotation.set(0, sp.yaw, 0);
    dummy.scale.setScalar(sp.scale);
    dummy.updateMatrix();

    bodyMesh.setMatrixAt(i, dummy.matrix);
    bodyMesh.setColorAt(i, colorTmp.setHex(sp.outfitHex));

    headMesh.setMatrixAt(i, dummy.matrix);
    headMesh.setColorAt(i, colorTmp.setHex(sp.headHex));

    const o4 = i * 4;
    bodyAnimArr[o4] = sp.phase;
    bodyAnimArr[o4 + 1] = sp.jumpFreq;
    bodyAnimArr[o4 + 2] = sp.jumpAmp;
    bodyAnimArr[o4 + 3] = sp.waveStyle;

    // Left & right arms placed at spectator's shoulders in world space
    const cosY = Math.cos(sp.yaw);
    const sinY = Math.sin(sp.yaw);
    const shoulderY = sp.y + 1.24 * sp.scale;
    const shoulderOffset = 0.35 * sp.scale;

    for (let a = 0; a < 2; a++) {
      const sideSign = a === 0 ? -1 : 1;
      const armIdx = i * 2 + a;

      // Local +X = (cosY, 0, -sinY)
      const sx = sp.x + sideSign * shoulderOffset * cosY;
      const sz = sp.z - sideSign * shoulderOffset * sinY;

      dummy.position.set(sx, shoulderY, sz);
      dummy.rotation.set(0, sp.yaw, 0);
      dummy.scale.setScalar(sp.scale);
      dummy.updateMatrix();

      armMesh.setMatrixAt(armIdx, dummy.matrix);
      armMesh.setColorAt(armIdx, colorTmp.setHex(sp.outfitHex));

      const ao4 = armIdx * 4;
      armAnimArr[ao4] = sp.phase;
      armAnimArr[ao4 + 1] = sp.jumpFreq;
      armAnimArr[ao4 + 2] = sp.jumpAmp;
      armAnimArr[ao4 + 3] = sp.waveStyle;
      armSideArr[armIdx] = sp.hasBanner ? sideSign * 2.0 : sideSign;
    }
  }

  bodyMesh.instanceMatrix.needsUpdate = true;
  headMesh.instanceMatrix.needsUpdate = true;
  armMesh.instanceMatrix.needsUpdate = true;
  if (bodyMesh.instanceColor) bodyMesh.instanceColor.needsUpdate = true;
  if (headMesh.instanceColor) headMesh.instanceColor.needsUpdate = true;
  if (armMesh.instanceColor) armMesh.instanceColor.needsUpdate = true;

  trackGroup.add(bodyMesh, headMesh, armMesh);

  // =========================================================================
  // CHEERING BANNERS & POLES (2 InstancedMeshes total!)
  // =========================================================================
  if (bannerCount > 0) {
    const bannerGeo = new THREE.PlaneGeometry(2.05, 0.94, 4, 1);
    bannerGeo.translate(0, 0.78, 0.05);
    const poleGeo = createBannerPolesGeometry();

    const bannerAnimArr = new Float32Array(bannerCount * 4);
    const bannerTileArr = new Float32Array(bannerCount * 2);

    bannerGeo.setAttribute('aCrowdAnim', new THREE.InstancedBufferAttribute(bannerAnimArr, 4));
    bannerGeo.setAttribute('aBannerTile', new THREE.InstancedBufferAttribute(bannerTileArr, 2));
    poleGeo.setAttribute('aCrowdAnim', new THREE.InstancedBufferAttribute(bannerAnimArr, 4));

    const bannerAtlas = getBannerAtlasTexture();
    const bannerMat = new THREE.MeshStandardMaterial({
      map: bannerAtlas,
      emissiveMap: bannerAtlas,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.72,
      roughness: 0.34,
      metalness: 0.08,
      side: THREE.DoubleSide,
    });
    applyBannerShader(bannerMat, true, 'crowd_banner_v1');

    const poleMat = new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      vertexColors: true,
      roughness: 0.35,
      metalness: 0.6,
    });
    applyBannerShader(poleMat, false, 'crowd_pole_v1');

    const bannerMesh = new THREE.InstancedMesh(bannerGeo, bannerMat, bannerCount);
    const poleMesh = new THREE.InstancedMesh(poleGeo, poleMat, bannerCount);
    bannerMesh.frustumCulled = false;
    poleMesh.frustumCulled = false;

    for (let i = 0; i < bannerCount; i++) {
      const sp = bannerSpecs[i];
      // Anchor at spectator's raised hands (y = 1.66 * scale)
      dummy.position.set(sp.x, sp.y + 1.66 * sp.scale, sp.z);
      dummy.rotation.set(0, sp.yaw, 0);
      dummy.scale.set(sp.scale * sp.bannerScaleX, sp.scale * sp.bannerScaleY, sp.scale);
      dummy.updateMatrix();

      bannerMesh.setMatrixAt(i, dummy.matrix);
      poleMesh.setMatrixAt(i, dummy.matrix);

      const o4 = i * 4;
      bannerAnimArr[o4] = sp.phase;
      bannerAnimArr[o4 + 1] = sp.jumpFreq;
      bannerAnimArr[o4 + 2] = sp.jumpAmp;
      bannerAnimArr[o4 + 3] = sp.waveStyle;

      const o2 = i * 2;
      bannerTileArr[o2] = sp.bannerTileCol;
      bannerTileArr[o2 + 1] = sp.bannerTileRow;
    }

    bannerMesh.instanceMatrix.needsUpdate = true;
    poleMesh.instanceMatrix.needsUpdate = true;

    trackGroup.add(bannerMesh, poleMesh);
  }

  const update = (_dt: number, elapsed: number): void => {
    uCrowdTime.value = elapsed;
  };

  return {
    update,
    spectatorCount: count,
    bannerCount,
  };
}
