import { SUPPORTED_LANGUAGES, getLanguage, t } from './i18n';
import { getLogoPath } from './logos';
import { TIME_OF_DAY_MODES, readStoredTimeOfDay, resolveTimeOfDay } from './atmosphere';
import { readStoredHolidayMode } from './holiday';
import type {
  LanguageCode,
  RaceResult,
  SaveData,
  ScreenName,
  TimeOfDayMode,
  TrackId,
  UpgradeLevels,
} from './types';
import type { Racer } from './race';

export interface UiHandlers {
  onOpenScreen: (screen: ScreenName) => void;
  onSelectTrack: (trackId: TrackId) => void;
  onRetryRace: () => void;
  onBuyUpgrade: (key: keyof UpgradeLevels, cost: number) => void;
  onUpdateSettings: (bgm: number, sfx: number, muted: boolean) => void;
  onChangeLanguage: (lang: LanguageCode) => void;
  onChangeTimeOfDay: (mode: TimeOfDayMode) => void;
  onChangeHolidayMode: (enabled: boolean) => void;
  onPauseToggle: (paused: boolean) => void;
  onUserGesture: () => void;
  onClickSound: () => void;
}

const TOD_ICONS: Record<TimeOfDayMode, string> = {
  default: '🕒',
  dawn: '🌅',
  day: '☀️',
  dusk: '🌇',
  night: '🌙',
};

const COIN_ICON_SVG = `<svg class="garage-coin-svg" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
  <circle cx="12" cy="12" r="10.5" fill="url(#coinGrad)" stroke="#ffe58f" stroke-width="1.5"/>
  <circle cx="12" cy="12" r="7.5" fill="none" stroke="rgba(120,62,0,0.45)" stroke-width="1.2"/>
  <path d="M14.7 9.2A3.7 3.7 0 1 0 14.7 14.8" fill="none" stroke="#fff7d6" stroke-width="2.2" stroke-linecap="round"/>
  <defs>
    <linearGradient id="coinGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ffe066"/>
      <stop offset="55%" stop-color="#f5a623"/>
      <stop offset="100%" stop-color="#c97208"/>
    </linearGradient>
  </defs>
</svg>`;

const UPGRADE_ICONS: Record<keyof UpgradeLevels, string> = {
  speed: `<svg viewBox="0 0 48 48" width="38" height="38" aria-hidden="true">
    <path d="M8 31a16 16 0 1 1 32 0" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M13 21l2.5 1.8M24 15v3M35 21l-2.5 1.8M10 29h3M35 29h3" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M24 30l8.5-9.5" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>
    <circle cx="24" cy="30" r="3.4" fill="currentColor"/>
    <rect x="17" y="36" width="14" height="3.2" rx="1.6" fill="currentColor"/>
  </svg>`,
  flight: `<svg viewBox="0 0 48 48" width="38" height="38" aria-hidden="true">
    <path d="M10 35c2.5-6.5 7-13 14.5-18.5C30 12.5 35.5 10.5 40 10c-1 6.5-4 12.5-9 17.5-4 4-9 6.5-14 7.5z" fill="currentColor" opacity="0.92"/>
    <path d="M22 20c5-1 10-3 15-6.5M19 25.5c4.8-.6 9.5-2.2 14-5M16 30.5c4-.4 8-1.5 12-3.5" stroke="#0b132b" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M8 38l5-8 5 3-6 7-4-2z" fill="currentColor"/>
    <path d="M6 41l3.5-5M11 42l3-4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>
  </svg>`,
  armor: `<svg viewBox="0 0 48 48" width="38" height="38" aria-hidden="true">
    <path d="M24 6l14 5.5v11.5c0 9.8-6 16.8-14 20-8-3.2-14-10.2-14-20V11.5L24 6z" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round"/>
    <path d="M24 11l9.5 3.8v8.2c0 6.8-4 11.8-9.5 14.3V11z" fill="currentColor" opacity="0.35"/>
    <path d="M24 11v26.3c-5.5-2.5-9.5-7.5-9.5-14.3v-8.2L24 11z" fill="currentColor" opacity="0.82"/>
  </svg>`,
};

const UPGRADE_META: Array<{
  key: keyof UpgradeLevels;
  baseCost: number;
  theme: 'speed' | 'flight' | 'armor';
}> = [
  { key: 'speed', baseCost: 80, theme: 'speed' },
  { key: 'flight', baseCost: 75, theme: 'flight' },
  { key: 'armor', baseCost: 70, theme: 'armor' },
];

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  color: string;
  rot: number;
  vRot: number;
  tilt: number;
  vTilt: number;
  life: number;
  maxLife: number;
}

export class GameUI {
  private handlers: UiHandlers;
  private bannerTimeout: number | null = null;
  private lastSave: SaveData | null = null;
  private lastResult: RaceResult | null = null;
  private lastTrackId: TrackId = 'cyber';
  private activeTimeOfDay: TimeOfDayMode = readStoredTimeOfDay();
  private activeHolidayMode: boolean = readStoredHolidayMode();
  private activeFinishVictory: boolean | null = null;
  private confettiParticles: ConfettiParticle[] = [];
  private confettiActive = false;

  public steerLeftPressed = false;
  public steerRightPressed = false;

  // Screen elements
  private screens: Record<ScreenName, HTMLElement>;
  private modalResults: HTMLElement;
  private modalSettings: HTMLElement;
  private modalLeaderboard: HTMLElement;
  private modalPause: HTMLElement;

  // Cinematic overlay elements
  private screenFade: HTMLElement;
  private cinematicBars: HTMLElement;
  private cinematicTrackBanner: HTMLElement;
  private cinematicTrackName: HTMLElement;
  private cinematicTrackSub: HTMLElement;
  private finishBanner: HTMLElement;
  private finishBannerText: HTMLElement;
  private confettiCanvas: HTMLCanvasElement;
  private confettiCtx: CanvasRenderingContext2D | null;

  // HUD elements
  private hudPos: HTMLElement;
  private hudLap: HTMLElement;
  private hudTrackName: HTMLElement;
  private hudProgressPct: HTMLElement;
  private hudProgressFill: HTMLElement;
  private hudCoins: HTMLElement;
  private hudArmorBox: HTMLElement;
  private hudArmorVal: HTMLElement;
  private hudArmorFill: HTMLElement;
  private hudFlightBox: HTMLElement;
  private hudFlightVal: HTMLElement;
  private hudFlightFill: HTMLElement;
  private hudSpeedo: HTMLElement;
  private hudSpeedVal: HTMLElement;
  private hudCountdown: HTMLElement;
  private hudBanner: HTMLElement;
  private raceBarFill: HTMLElement;
  private raceBarMarkers: HTMLElement;
  private raceBarMarkerEls = new Map<number, HTMLElement>();

  constructor(handlers: UiHandlers) {
    this.handlers = handlers;

    const get = (id: string) => document.getElementById(id)!;
    this.screens = {
      loading: get('screen-loading'),
      menu: get('screen-menu'),
      map: get('screen-map'),
      garage: get('screen-garage'),
      playing: get('screen-hud'),
      results: get('screen-hud'),
    };
    this.modalResults = get('modal-results');
    this.modalSettings = get('modal-settings');
    this.modalLeaderboard = get('modal-leaderboard');
    this.modalPause = get('modal-pause');

    this.screenFade = get('screen-fade');
    this.cinematicBars = get('cinematic-bars');
    this.cinematicTrackBanner = get('cinematic-track-banner');
    this.cinematicTrackName = get('cinematic-track-name');
    this.cinematicTrackSub = get('cinematic-track-sub');
    this.finishBanner = get('finish-banner');
    this.finishBannerText = get('finish-banner-text');
    this.confettiCanvas = get('confetti-canvas') as HTMLCanvasElement;
    this.confettiCtx = this.confettiCanvas.getContext('2d');

    this.hudPos = get('hud-pos');
    this.hudLap = get('hud-lap');
    this.hudTrackName = get('hud-track-name');
    this.hudProgressPct = get('hud-progress-pct');
    this.hudProgressFill = get('hud-progress-fill');
    this.hudCoins = get('hud-coins');
    this.hudArmorBox = get('hud-armor-box');
    this.hudArmorVal = get('hud-armor-val');
    this.hudArmorFill = get('hud-armor-fill');
    this.hudFlightBox = get('hud-flight-box');
    this.hudFlightVal = get('hud-flight-val');
    this.hudFlightFill = get('hud-flight-fill');
    this.hudSpeedo = get('hud-speedo');
    this.hudSpeedVal = get('hud-speed-val');
    this.hudCountdown = get('hud-countdown');
    this.hudBanner = get('hud-banner');
    this.raceBarFill = get('race-bar-fill');
    this.raceBarMarkers = get('race-bar-markers');

    this.renderLanguageSwitcher();
    this.renderTimeOfDaySwitcher();
    this.bindEvents();
    this.initDeviceInputMode();
    this.updateControlsTip();
    window.addEventListener('resize', () => this.resizeConfettiCanvas());
  }

  private renderLanguageSwitcher(): void {
    const container = document.getElementById('lang-switcher');
    if (!container) return;
    container.innerHTML = '';
    for (const item of SUPPORTED_LANGUAGES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lang-btn';
      btn.dataset.lang = item.code;
      btn.setAttribute('aria-pressed', 'false');
      btn.innerHTML = `${item.flagSvg}<span class="lang-name">${item.nativeName}</span>`;
      btn.addEventListener('click', () => {
        this.handlers.onUserGesture();
        this.handlers.onClickSound();
        this.handlers.onChangeLanguage(item.code);
      });
      container.appendChild(btn);
    }
  }

  private renderTimeOfDaySwitcher(): void {
    const container = document.getElementById('tod-switcher');
    if (!container) return;
    container.innerHTML = '';
    const dict = t();
    for (const mode of TIME_OF_DAY_MODES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tod-btn';
      btn.dataset.tod = mode;
      btn.setAttribute('aria-pressed', 'false');
      btn.innerHTML = `<span class="tod-icon" aria-hidden="true">${TOD_ICONS[mode]}</span><span class="tod-name">${dict.timeOfDayOptions[mode]}</span>`;
      btn.addEventListener('click', () => {
        this.handlers.onUserGesture();
        this.handlers.onClickSound();
        this.handlers.onChangeTimeOfDay(mode);
      });
      container.appendChild(btn);
    }
    this.syncTimeOfDayUI(this.activeTimeOfDay);
  }

  syncTimeOfDayUI(mode: TimeOfDayMode, lang: LanguageCode = getLanguage()): void {
    this.activeTimeOfDay = mode;
    const dict = t(lang);
    document.querySelectorAll<HTMLButtonElement>('.tod-btn').forEach((btn) => {
      const m = btn.dataset.tod as TimeOfDayMode | undefined;
      if (!m) return;
      const active = m === mode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      const nameEl = btn.querySelector('.tod-name');
      if (nameEl) nameEl.textContent = dict.timeOfDayOptions[m];
    });

    const badge = document.getElementById('tod-utc-badge');
    if (badge) {
      if (mode === 'default') {
        const resolved = resolveTimeOfDay('default');
        badge.textContent = dict.timeOfDayUtcBadge(dict.timeOfDayOptions[resolved]);
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }
    }
  }

  applyHolidayMode(enabled: boolean, lang: LanguageCode = getLanguage()): void {
    this.activeHolidayMode = enabled;
    document.body.classList.toggle('holiday-mode', enabled);
    const dict = t(lang);

    const toggleBtn = document.getElementById('btn-toggle-holiday') as HTMLButtonElement | null;
    if (toggleBtn) {
      toggleBtn.classList.toggle('on', enabled);
      toggleBtn.setAttribute('aria-checked', enabled ? 'true' : 'false');
      const stateEl = toggleBtn.querySelector('.holiday-switch-state');
      if (stateEl) {
        stateEl.textContent = enabled ? dict.holidayOn : dict.holidayOff;
      }
    }

    const menuBadge = document.querySelector<HTMLElement>('.menu-badge');
    if (menuBadge) {
      menuBadge.textContent = enabled ? dict.holidayBadge : dict.menuBadge;
    }
  }

  private bindEvents(): void {
    const click = (id: string, fn: () => void) => {
      document.getElementById(id)?.addEventListener('click', () => {
        this.handlers.onUserGesture();
        this.handlers.onClickSound();
        fn();
      });
    };

    // Main menu
    click('btn-play', () => this.handlers.onOpenScreen('map'));
    click('btn-settings', () => this.openModal(this.modalSettings));
    click('btn-leaderboard', () => this.openModal(this.modalLeaderboard));

    // Map
    click('btn-map-garage', () => this.handlers.onOpenScreen('garage'));
    click('btn-map-back', () => this.handlers.onOpenScreen('menu'));
    document.querySelectorAll<HTMLButtonElement>('.map-pin').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onUserGesture();
        this.handlers.onClickSound();
        const tid = btn.dataset.track as TrackId | undefined;
        if (tid) this.handlers.onSelectTrack(tid);
      });
    });

    // Garage
    click('btn-garage-back', () => this.handlers.onOpenScreen('map'));

    // Results
    click('btn-res-retry', () => {
      this.closeModals();
      this.handlers.onRetryRace();
    });
    click('btn-res-garage', () => {
      this.closeModals();
      this.handlers.onOpenScreen('garage');
    });
    click('btn-res-map', () => {
      this.closeModals();
      this.handlers.onOpenScreen('map');
    });

    // Pause
    click('btn-pause', () => {
      this.handlers.onPauseToggle(true);
      this.openModal(this.modalPause);
    });
    click('btn-pause-resume', () => {
      this.closeModals();
      this.handlers.onPauseToggle(false);
    });
    click('btn-pause-restart', () => {
      this.closeModals();
      this.handlers.onPauseToggle(false);
      this.handlers.onRetryRace();
    });
    click('btn-pause-map', () => {
      this.closeModals();
      this.handlers.onPauseToggle(false);
      this.handlers.onOpenScreen('map');
    });

    // Settings & Leaderboard close
    click('btn-settings-close', () => this.closeModals());
    click('btn-lb-close', () => this.closeModals());

    const bgmInput = document.getElementById('set-bgm') as HTMLInputElement;
    const sfxInput = document.getElementById('set-sfx') as HTMLInputElement;
    const muteBtn = document.getElementById('btn-toggle-mute') as HTMLButtonElement;
    const holidayBtn = document.getElementById('btn-toggle-holiday') as HTMLButtonElement | null;

    const pushSettings = (toggleMute = false) => {
      this.handlers.onUserGesture();
      const currentlyMuted = muteBtn.dataset.muted === '1';
      const nextMuted = toggleMute ? !currentlyMuted : currentlyMuted;
      muteBtn.dataset.muted = nextMuted ? '1' : '0';
      muteBtn.textContent = nextMuted ? t().soundOff : t().soundOn;
      this.handlers.onUpdateSettings(
        Number(bgmInput.value) / 100,
        Number(sfxInput.value) / 100,
        nextMuted,
      );
    };
    bgmInput?.addEventListener('input', () => pushSettings(false));
    sfxInput?.addEventListener('input', () => pushSettings(false));
    muteBtn?.addEventListener('click', () => {
      this.handlers.onClickSound();
      pushSettings(true);
    });
    holidayBtn?.addEventListener('click', () => {
      this.handlers.onUserGesture();
      this.handlers.onClickSound();
      this.handlers.onChangeHolidayMode(!this.activeHolidayMode);
    });

    // Edge touch steering buttons (pointer events support both touch & mouse!)
    this.bindSteerButton('btn-steer-left', (down) => {
      this.steerLeftPressed = down;
    });
    this.bindSteerButton('btn-steer-right', (down) => {
      this.steerRightPressed = down;
    });
  }

  private bindSteerButton(id: string, setDown: (down: boolean) => void): void {
    const el = document.getElementById(id);
    if (!el) return;
    const onDown = (e: Event) => {
      e.preventDefault();
      this.handlers.onUserGesture();
      el.classList.add('pressed');
      setDown(true);
    };
    const onUp = (e: Event) => {
      e.preventDefault();
      el.classList.remove('pressed');
      setDown(false);
    };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    el.addEventListener('pointerleave', onUp);
  }

  private isMobileTouchDevice(): boolean {
    const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const noHover = window.matchMedia?.('(hover: none)').matches ?? false;
    const uaMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Tablet/i.test(
      navigator.userAgent || '',
    );
    const hasTouch = (navigator.maxTouchPoints ?? 0) > 0 || 'ontouchstart' in window;
    return coarsePointer || (noHover && hasTouch) || (uaMobile && hasTouch);
  }

  private applyDeviceInputMode(isMobile: boolean): void {
    document.body.classList.toggle('is-mobile-touch', isMobile);
    document.body.classList.toggle('is-desktop', !isMobile);
    if (!isMobile) {
      this.steerLeftPressed = false;
      this.steerRightPressed = false;
    }
    this.updateControlsTip();
  }

  private initDeviceInputMode(): void {
    this.applyDeviceInputMode(this.isMobileTouchDevice());

    const mq = window.matchMedia?.('(pointer: coarse)');
    mq?.addEventListener?.('change', () => {
      this.applyDeviceInputMode(this.isMobileTouchDevice());
    });

    // If a touch interaction is actually received on a hybrid/emulated device, reveal touch steering controls
    window.addEventListener(
      'touchstart',
      () => {
        if (!document.body.classList.contains('is-mobile-touch')) {
          this.applyDeviceInputMode(true);
        }
      },
      { passive: true, once: true },
    );
  }

  private updateControlsTip(): void {
    const tip = document.getElementById('hud-controls-tip');
    if (!tip) return;
    const isMobile = document.body.classList.contains('is-mobile-touch');
    const dict = t();
    tip.textContent = isMobile ? dict.hudControlsTouch : dict.hudControlsDesktop;
  }

  applyLanguage(lang: LanguageCode, save?: SaveData): void {
    if (save) this.lastSave = save;
    const dict = t(lang);

    document.documentElement.lang = lang;
    document.title = dict.pageTitle;

    // Static text elements
    document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
      const key = el.dataset.i18n as keyof typeof dict | undefined;
      if (!key) return;
      const val = dict[key];
      if (typeof val === 'string') {
        el.textContent = val;
      }
    });

    // Rich HTML elements (e.g. controls help block)
    document.querySelectorAll<HTMLElement>('[data-i18n-html]').forEach((el) => {
      const key = el.dataset.i18nHtml as keyof typeof dict | undefined;
      if (!key) return;
      const val = dict[key];
      if (typeof val === 'string') {
        el.innerHTML = val;
      }
    });

    // aria-label attributes
    document.querySelectorAll<HTMLElement>('[data-i18n-aria]').forEach((el) => {
      const key = el.dataset.i18nAria as keyof typeof dict | undefined;
      if (!key) return;
      const val = dict[key];
      if (typeof val === 'string') {
        el.setAttribute('aria-label', val);
      }
    });

    // title tooltip attributes (e.g. main menu icon buttons)
    document.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach((el) => {
      const key = el.dataset.i18nTitle as keyof typeof dict | undefined;
      if (!key) return;
      const val = dict[key];
      if (typeof val === 'string') {
        el.setAttribute('title', val);
      }
    });

    // img alt attributes
    document.querySelectorAll<HTMLImageElement>('[data-i18n-alt]').forEach((el) => {
      const key = el.dataset.i18nAlt as keyof typeof dict | undefined;
      if (!key) return;
      const val = dict[key];
      if (typeof val === 'string') {
        el.alt = val;
      }
    });

    // Localized real logotype images (Garage, Main Menu, Loading)
    const logoSrc = getLogoPath(lang);
    document.querySelectorAll<HTMLImageElement>('[data-logo-img]').forEach((img) => {
      img.src = logoSrc;
      img.alt = dict.gameTitle;
    });

    // Track map pins
    document.querySelectorAll<HTMLButtonElement>('.map-pin').forEach((pin) => {
      const tid = pin.dataset.track as TrackId | undefined;
      if (!tid || !dict.tracks[tid]) return;
      const nameEl = pin.querySelector('.map-pin-name');
      const metaEl = pin.querySelector('.map-pin-meta');
      if (nameEl) nameEl.textContent = dict.tracks[tid].name;
      if (metaEl) metaEl.textContent = dict.tracks[tid].subtitle;
    });

    // Language switcher active button state
    document.querySelectorAll<HTMLButtonElement>('.lang-btn').forEach((btn) => {
      const active = btn.dataset.lang === lang;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    // Time of Day switcher localized labels & UTC badge
    this.syncTimeOfDayUI(this.lastSave?.settings.timeOfDay ?? this.activeTimeOfDay, lang);

    // Holiday Mode toggle state & holiday edition badge
    this.applyHolidayMode(this.lastSave?.settings.holidayMode ?? this.activeHolidayMode, lang);

    // Mute button text
    const muteBtn = document.getElementById('btn-toggle-mute') as HTMLButtonElement | null;
    if (muteBtn) {
      const muted = muteBtn.dataset.muted === '1';
      muteBtn.textContent = muted ? dict.soundOff : dict.soundOn;
    }

    // Controls tip, HUD track name & cinematic banners
    this.updateControlsTip();
    if (dict.tracks[this.lastTrackId]) {
      this.hudTrackName.textContent = dict.tracks[this.lastTrackId].name;
      this.cinematicTrackName.textContent = dict.tracks[this.lastTrackId].name;
      this.cinematicTrackSub.textContent = dict.tracks[this.lastTrackId].subtitle;
    }
    if (this.activeFinishVictory !== null) {
      this.finishBannerText.textContent = this.activeFinishVictory
        ? dict.finishBannerVictory
        : dict.finishBannerDefeat;
    }

    // Update racer marker aria-labels
    this.raceBarMarkerEls.forEach((marker, idx) => {
      const label = dict.racers[idx];
      if (label) marker.setAttribute('aria-label', label);
    });

    // Re-render dynamic lists
    if (this.lastSave) {
      this.renderGarageCards(this.lastSave);
      this.renderLeaderboard(this.lastSave);
    }
    if (this.lastResult) {
      this.updateResultsText(this.lastResult);
    }
  }

  setLoadingProgress(fraction: number, label: string): void {
    const pct = Math.max(0, Math.min(100, Math.round(fraction * 100)));
    const fill = document.getElementById('loading-bar-fill');
    const status = document.getElementById('loading-status');
    if (fill) fill.style.width = `${pct}%`;
    if (status) status.textContent = `${label} ${pct}%`;
  }

  markReady(): void {
    const el = this.screens.loading;
    el.dataset.gate = 'ready';
  }

  showScreen(name: ScreenName): void {
    this.closeModals();
    for (const el of Object.values(this.screens)) {
      el.classList.remove('active');
    }
    this.screens[name].classList.add('active');
    if (name !== 'playing') {
      this.steerLeftPressed = false;
      this.steerRightPressed = false;
    }
  }

  openModal(modal: HTMLElement): void {
    this.closeModals();
    modal.classList.add('active');
  }

  closeModals(): void {
    this.modalResults.classList.remove('active');
    this.modalSettings.classList.remove('active');
    this.modalLeaderboard.classList.remove('active');
    this.modalPause.classList.remove('active');
  }

  syncSaveToUI(save: SaveData): void {
    this.lastSave = save;
    const dict = t();
    const formattedCoins = save.coins.toLocaleString('en-US');
    const coinStr = `🪙 ${formattedCoins}`;
    const mc = document.getElementById('menu-coins');
    const mapc = document.getElementById('map-coins');
    const garVal = document.getElementById('garage-coins-val');
    if (mc) mc.textContent = coinStr;
    if (mapc) mapc.textContent = coinStr;
    if (garVal) garVal.textContent = formattedCoins;

    // Settings
    const bgmInput = document.getElementById('set-bgm') as HTMLInputElement | null;
    const sfxInput = document.getElementById('set-sfx') as HTMLInputElement | null;
    const muteBtn = document.getElementById('btn-toggle-mute') as HTMLButtonElement | null;
    if (bgmInput) bgmInput.value = String(Math.round(save.settings.bgmVolume * 100));
    if (sfxInput) sfxInput.value = String(Math.round(save.settings.sfxVolume * 100));
    if (muteBtn) {
      muteBtn.dataset.muted = save.settings.muted ? '1' : '0';
      muteBtn.textContent = save.settings.muted ? dict.soundOff : dict.soundOn;
    }

    const activeLang = save.settings.language || getLanguage();
    document.querySelectorAll<HTMLButtonElement>('.lang-btn').forEach((btn) => {
      const active = btn.dataset.lang === activeLang;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    this.syncTimeOfDayUI(save.settings.timeOfDay ?? 'default', activeLang);
    this.applyHolidayMode(Boolean(save.settings.holidayMode), activeLang);

    this.renderGarageCards(save);
    this.renderLeaderboard(save);
  }

  private renderGarageCards(save: SaveData): void {
    const container = document.getElementById('garage-cards');
    if (!container) return;
    const dict = t();
    container.innerHTML = '';
    for (const meta of UPGRADE_META) {
      const lvl = save.upgrades[meta.key];
      const maxed = lvl >= 5;
      const cost = meta.baseCost * lvl;
      const canBuy = !maxed && save.coins >= cost;
      const copy = dict.upgrades[meta.key];

      const row = document.createElement('div');
      row.className = `garage-upgrade-row theme-${meta.theme}`;

      const segsHtml = Array.from({ length: 5 }, (_, i) =>
        `<div class="garage-seg ${i < lvl ? 'filled' : ''}"></div>`,
      ).join('');

      row.innerHTML = `
        <div class="garage-icon-frame" title="${copy.desc}">
          <span class="corner tl"></span>
          <span class="corner tr"></span>
          <span class="corner bl"></span>
          <span class="corner br"></span>
          <div class="garage-icon-svg">${UPGRADE_ICONS[meta.key]}</div>
        </div>
        <div class="garage-row-body">
          <div class="garage-row-head">
            <div class="garage-row-title">${copy.title}</div>
            <div class="garage-row-lvl">${lvl}/5</div>
          </div>
          <div class="garage-segs" aria-label="${copy.title} ${lvl}/5">${segsHtml}</div>
          <div class="garage-row-action"></div>
        </div>
      `;

      const actionHost = row.querySelector('.garage-row-action')!;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `garage-upgrade-btn${canBuy ? ' affordable' : ''}${maxed ? ' maxed' : ''}`;
      btn.disabled = !canBuy;
      btn.title = copy.desc;
      if (maxed) {
        btn.innerHTML = `<span class="garage-btn-label">${dict.upgradeMax}</span>`;
      } else {
        btn.innerHTML = `<span class="garage-btn-label">${dict.upgradeAction}</span><span class="garage-btn-cost">${COIN_ICON_SVG}<span>${cost.toLocaleString('en-US')}</span></span>`;
      }
      btn.addEventListener('click', () => {
        this.handlers.onUserGesture();
        this.handlers.onBuyUpgrade(meta.key, cost);
      });
      actionHost.appendChild(btn);
      container.appendChild(row);
    }
  }

  private renderLeaderboard(save: SaveData): void {
    const container = document.getElementById('lb-list');
    if (!container) return;
    const dict = t();
    container.innerHTML = '';
    const tracks: TrackId[] = ['cyber', 'pixel', 'oasis', 'portal'];
    for (const tid of tracks) {
      const entry = save.leaderboard[tid];
      const row = document.createElement('div');
      row.className = 'lb-row';
      const timeStr = entry.bestTimeSec > 0 ? this.formatTime(entry.bestTimeSec) : '—';
      const scoreStr = entry.bestScore > 0 ? dict.lbScore(entry.bestScore) : dict.lbNoRecord;
      row.innerHTML = `
        <div>
          <div class="lb-track">${dict.tracks[tid].name}</div>
          <div style="font-size:12px;color:var(--text-muted);">${dict.lbMeta(entry.wins, timeStr)}</div>
        </div>
        <div class="lb-score">${scoreStr}</div>
      `;
      container.appendChild(row);
    }
  }

  setCountdown(text: string): void {
    if (!text) {
      this.hudCountdown.classList.remove('show');
      return;
    }
    this.hudCountdown.textContent = text;
    this.hudCountdown.classList.remove('show');
    void this.hudCountdown.offsetWidth;
    this.hudCountdown.classList.add('show');
  }

  showBanner(text: string): void {
    this.hudBanner.textContent = text;
    this.hudBanner.classList.add('show');
    if (this.bannerTimeout !== null) window.clearTimeout(this.bannerTimeout);
    this.bannerTimeout = window.setTimeout(() => {
      this.hudBanner.classList.remove('show');
    }, 1500);
  }

  updateRaceHud(
    trackId: TrackId,
    player: Racer,
    place: number,
    lap: number,
    totalLaps: number,
    coins: number,
    progress: number,
    racers: Racer[] = [],
    totalRaceLength = 1,
  ): void {
    this.lastTrackId = trackId;
    const dict = t();
    this.hudTrackName.textContent = dict.tracks[trackId].name;
    this.hudPos.textContent = `${place}/5`;
    this.hudLap.textContent = `${lap}/${totalLaps}`;
    const pct = Math.max(0, Math.min(100, Math.round(progress * 100)));
    this.hudProgressPct.textContent = `${pct}%`;
    this.hudProgressFill.style.width = `${pct}%`;
    this.hudCoins.textContent = String(coins);

    const armorPct = Math.max(0, Math.min(100, Math.round((player.integrity / player.maxIntegrity) * 100)));
    this.hudArmorVal.textContent = `${armorPct}%`;
    this.hudArmorFill.style.width = `${armorPct}%`;
    this.hudArmorBox.classList.toggle('low', armorPct <= 35);

    const flightPct = Math.max(0, Math.min(100, Math.round((player.flightPower / player.maxFlightPower) * 100)));
    this.hudFlightVal.textContent = `${player.flightPower.toFixed(1)}${dict.hudFlightUnit}`;
    this.hudFlightFill.style.width = `${flightPct}%`;
    this.hudFlightBox.classList.toggle('low', player.isFlying && player.flightPower <= 3.0);

    const kmh = Math.round(player.speed * 5.6);
    this.hudSpeedVal.textContent = String(kmh);
    this.hudSpeedo.classList.toggle('boost', player.boostTimer > 0);

    // Update bottom horizontal race progress bar & all 5 kart markers
    const playerPctFloat = Math.max(0, Math.min(100, progress * 100));
    this.raceBarFill.style.width = `${playerPctFloat.toFixed(2)}%`;

    const safeTotal = Math.max(1, totalRaceLength);
    for (const r of racers) {
      let marker = this.raceBarMarkerEls.get(r.index);
      if (!marker) {
        marker = document.createElement('div');
        marker.className = r.isPlayer ? 'race-bar-marker player' : 'race-bar-marker';
        marker.dataset.racerIndex = String(r.index);
        marker.setAttribute('aria-label', dict.racers[r.index] ?? r.nameRu);
        const hex = `#${r.paintColor.toString(16).padStart(6, '0')}`;
        marker.style.backgroundColor = hex;
        if (!r.isPlayer) {
          marker.style.boxShadow = `0 0 8px ${hex}`;
        }
        this.raceBarMarkers.appendChild(marker);
        this.raceBarMarkerEls.set(r.index, marker);
      }
      const rProg = r.finished ? 1 : Math.max(0, Math.min(1, r.s / safeTotal));
      marker.style.left = `${(rProg * 100).toFixed(2)}%`;
    }
  }

  setFadeOpacity(opacity: number): void {
    this.screenFade.style.opacity = String(Math.max(0, Math.min(1, opacity)));
  }

  setCinematicBars(active: boolean): void {
    this.cinematicBars.classList.toggle('active', active);
  }

  setHudCinematicMode(active: boolean): void {
    this.screens.playing.classList.toggle('cinematic-mode', active);
    if (active) {
      this.steerLeftPressed = false;
      this.steerRightPressed = false;
    }
  }

  showTrackIntroBanner(trackId: TrackId | null): void {
    if (!trackId) {
      this.cinematicTrackBanner.classList.remove('show');
      return;
    }
    this.lastTrackId = trackId;
    const dict = t();
    const info = dict.tracks[trackId];
    this.cinematicTrackName.textContent = info.name;
    this.cinematicTrackSub.textContent = info.subtitle;
    this.cinematicTrackBanner.classList.add('show');
  }

  showFinishBanner(victory: boolean | null): void {
    this.activeFinishVictory = victory;
    if (victory === null) {
      this.finishBanner.classList.remove('show', 'victory', 'defeat');
      return;
    }
    const dict = t();
    this.finishBannerText.textContent = victory ? dict.finishBannerVictory : dict.finishBannerDefeat;
    this.finishBanner.classList.remove('victory', 'defeat', 'show');
    this.finishBanner.classList.add(victory ? 'victory' : 'defeat');
    void this.finishBanner.offsetWidth;
    this.finishBanner.classList.add('show');
  }

  private resizeConfettiCanvas(): void {
    if (!this.confettiActive) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.confettiCanvas.width = Math.round(w * dpr);
    this.confettiCanvas.height = Math.round(h * dpr);
    if (this.confettiCtx) {
      this.confettiCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  startConfetti(): void {
    this.confettiActive = true;
    this.confettiParticles = [];
    this.confettiCanvas.style.display = 'block';
    this.resizeConfettiCanvas();
  }

  burstConfettiSides(): void {
    if (!this.confettiActive) this.startConfetti();
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const colors = ['#ffd147', '#ff3ca6', '#2cf4ff', '#22e58a', '#ff7b2e', '#ffffff', '#b34dff'];
    const perSide = 55;

    for (const side of [-1, 1]) {
      const originX = side < 0 ? -10 : w + 10;
      const originY = h * 0.72;
      for (let i = 0; i < perSide; i++) {
        const angle =
          side < 0
            ? -Math.PI * (0.18 + Math.random() * 0.28)
            : -Math.PI * (0.54 + Math.random() * 0.28);
        const speed = (w * 0.42 + Math.random() * w * 0.45) * (0.65 + Math.random() * 0.55);
        this.confettiParticles.push({
          x: originX,
          y: originY + (Math.random() - 0.5) * h * 0.28,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - h * (0.18 + Math.random() * 0.25),
          w: 7 + Math.random() * 8,
          h: 4 + Math.random() * 5,
          color: colors[(i + (side > 0 ? 2 : 0)) % colors.length],
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 10,
          tilt: Math.random() * Math.PI * 2,
          vTilt: 6 + Math.random() * 8,
          life: 3.4 + Math.random() * 1.4,
          maxLife: 4.2,
        });
      }
    }
  }

  stepConfetti(dt: number): void {
    if (!this.confettiActive || !this.confettiCtx) return;
    const ctx = this.confettiCtx;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    ctx.clearRect(0, 0, w, h);

    const drag = Math.exp(-dt * 1.55);
    const gravity = h * 0.62;

    for (let i = this.confettiParticles.length - 1; i >= 0; i--) {
      const p = this.confettiParticles[i];
      p.life -= dt;
      if (p.life <= 0 || p.y > h + 40) {
        this.confettiParticles.splice(i, 1);
        continue;
      }
      p.vx *= drag;
      p.vy = p.vy * drag + gravity * dt;
      p.x += p.vx * dt + Math.sin(p.tilt) * 28 * dt;
      p.y += p.vy * dt;
      p.rot += p.vRot * dt;
      p.tilt += p.vTilt * dt;

      const alpha = Math.max(0, Math.min(1, p.life / 0.85));
      const scaleY = Math.max(0.22, Math.abs(Math.cos(p.tilt)));

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.scale(1, scaleY);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w * 0.5, -p.h * 0.5, p.w, p.h);
      ctx.restore();
    }
  }

  stopConfetti(): void {
    this.confettiActive = false;
    this.confettiParticles = [];
    this.confettiCanvas.style.display = 'none';
    if (this.confettiCtx) {
      this.confettiCtx.clearRect(0, 0, this.confettiCanvas.width, this.confettiCanvas.height);
    }
  }

  private updateResultsText(result: RaceResult): void {
    const dict = t();
    const title = document.getElementById('res-title')!;
    title.textContent = result.victory ? dict.resVictory : dict.resDefeat;
    title.className = 'modal-title ' + (result.victory ? 'result-victory' : 'result-defeat');

    document.getElementById('res-place')!.textContent = dict.resPlaceOf5(result.place);
    document.getElementById('res-coins')!.textContent = `+${result.coinsCollected}`;
    document.getElementById('res-damages')!.textContent = String(result.damageCount);
    document.getElementById('res-score')!.textContent = String(result.totalScore);
    document.getElementById('res-time')!.textContent = this.formatTime(result.raceTimeSec);
  }

  showResults(result: RaceResult): void {
    this.lastResult = result;
    this.updateResultsText(result);
    this.openModal(this.modalResults);
  }

  private formatTime(sec: number): string {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    const ds = Math.floor((sec % 1) * 10);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${ds}`;
  }
}
