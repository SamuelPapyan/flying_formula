import { isHolidayMode } from './holiday';
import type { LanguageCode } from './types';

export const LOGO_PATHS: Record<LanguageCode, string> = {
  en: 'assets/logos/logo_en.png',
  ru: 'assets/logos/logo_ru.png',
  hy: 'assets/logos/logo_hy.png',
};

const logoImages: Partial<Record<LanguageCode, HTMLImageElement>> = {};
const logoReadyFlags: Record<LanguageCode, boolean> = {
  en: false,
  ru: false,
  hy: false,
};
const loadListeners: Array<(lang: LanguageCode) => void> = [];

export function getLogoPath(lang: LanguageCode): string {
  return LOGO_PATHS[lang] ?? LOGO_PATHS.en;
}

export function getLogoImage(lang: LanguageCode): HTMLImageElement | null {
  if (logoReadyFlags[lang] && logoImages[lang]) {
    return logoImages[lang]!;
  }
  return null;
}

export function onLogoImageLoaded(cb: (lang: LanguageCode) => void): void {
  loadListeners.push(cb);
}

function loadSingleLogo(lang: LanguageCode): Promise<void> {
  if (logoReadyFlags[lang]) return Promise.resolve();
  if (logoImages[lang]) {
    const existing = logoImages[lang]!;
    if (existing.complete && existing.naturalWidth > 0) {
      logoReadyFlags[lang] = true;
      return Promise.resolve();
    }
  }

  return new Promise<void>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      logoImages[lang] = img;
      logoReadyFlags[lang] = true;
      for (const cb of loadListeners) {
        cb(lang);
      }
      resolve();
    };
    img.onerror = () => {
      resolve();
    };
    img.src = LOGO_PATHS[lang];
    logoImages[lang] = img;
  });
}

/**
 * Preloads all localized logotype PNGs (EN / RU / HY) so both DOM overlays and
 * 3D track plasma screen textures can render the real logo immediately.
 */
export async function preloadLogos(): Promise<void> {
  await Promise.all([
    loadSingleLogo('en'),
    loadSingleLogo('ru'),
    loadSingleLogo('hy'),
  ]);
}

/**
 * Draws the real localized game logotype centered in the upper-middle region of
 * a 1024x512 plasma screen canvas, with a subtle neon glow halo (or festive
 * golden-crimson holiday glow & sparkle accents when Holiday Mode is active).
 */
export function drawPlasmaRealLogo(
  ctx: CanvasRenderingContext2D,
  lang: LanguageCode,
  glowColor: string,
  fallbackTitle: string,
): void {
  const holiday = isHolidayMode();
  const effectiveGlow = holiday ? '#ffd147' : glowColor;
  const img = getLogoImage(lang);
  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const maxW = 870;
    const maxH = 290;
    const aspect = img.naturalWidth / img.naturalHeight;
    let drawW = maxW;
    let drawH = drawW / aspect;
    if (drawH > maxH) {
      drawH = maxH;
      drawW = drawH * aspect;
    }
    const dx = (1024 - drawW) * 0.5;
    const dy = 214 - drawH * 0.5;

    ctx.save();
    if (holiday) {
      ctx.shadowColor = '#ff2a55';
      ctx.shadowBlur = 32;
      ctx.drawImage(img, dx, dy, drawW, drawH);
      ctx.shadowColor = '#ffd147';
      ctx.shadowBlur = 14;
      ctx.drawImage(img, dx, dy, drawW, drawH);

      // Festive frost & golden star glints along the top of the logo
      const stars: Array<[number, number, number]> = [
        [dx + drawW * 0.12, dy + 16, 12],
        [dx + drawW * 0.48, dy + 6, 15],
        [dx + drawW * 0.86, dy + 18, 13],
      ];
      for (const [sx, sy, sr] of stars) {
        ctx.save();
        ctx.shadowColor = '#ffffff';
        ctx.shadowBlur = 14;
        ctx.fillStyle = '#fff9db';
        ctx.beginPath();
        ctx.moveTo(sx, sy - sr);
        ctx.lineTo(sx + sr * 0.28, sy - sr * 0.28);
        ctx.lineTo(sx + sr, sy);
        ctx.lineTo(sx + sr * 0.28, sy + sr * 0.28);
        ctx.lineTo(sx, sy + sr);
        ctx.lineTo(sx - sr * 0.28, sy + sr * 0.28);
        ctx.lineTo(sx - sr, sy);
        ctx.lineTo(sx - sr * 0.28, sy - sr * 0.28);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    } else {
      ctx.shadowColor = effectiveGlow;
      ctx.shadowBlur = 24;
      ctx.drawImage(img, dx, dy, drawW, drawH);
      ctx.shadowBlur = 8;
      ctx.drawImage(img, dx, dy, drawW, drawH);
    }
    ctx.restore();
    return;
  }

  // Kick off background load if somehow called before preloadLogos()
  void loadSingleLogo(lang);

  // Clean fallback text while image is loading
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 76px "ChakraTech", "DejaVu Sans", "Liberation Sans", sans-serif';
  ctx.shadowColor = effectiveGlow;
  ctx.shadowBlur = 18;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(fallbackTitle, 512, 224, 900);
  ctx.restore();
}
