import { SUPPORTED_LANGUAGES, getLanguage, t } from './i18n';
import { TIME_OF_DAY_MODES, readStoredTimeOfDay, resolveTimeOfDay } from './atmosphere';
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

const UPGRADE_META: Array<{
  key: keyof UpgradeLevels;
  baseCost: number;
}> = [
  { key: 'speed', baseCost: 80 },
  { key: 'flight', baseCost: 75 },
  { key: 'armor', baseCost: 70 },
];

export class GameUI {
  private handlers: UiHandlers;
  private bannerTimeout: number | null = null;
  private lastSave: SaveData | null = null;
  private lastResult: RaceResult | null = null;
  private lastTrackId: TrackId = 'cyber';
  private activeTimeOfDay: TimeOfDayMode = readStoredTimeOfDay();

  public steerLeftPressed = false;
  public steerRightPressed = false;

  // Screen elements
  private screens: Record<ScreenName, HTMLElement>;
  private modalResults: HTMLElement;
  private modalSettings: HTMLElement;
  private modalLeaderboard: HTMLElement;
  private modalPause: HTMLElement;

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
    this.updateControlsTip();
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

  private updateControlsTip(): void {
    const tip = document.getElementById('hud-controls-tip');
    if (!tip) return;
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const dict = t();
    tip.textContent = coarse ? dict.hudControlsTouch : dict.hudControlsDesktop;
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

    // img alt attributes
    document.querySelectorAll<HTMLImageElement>('[data-i18n-alt]').forEach((el) => {
      const key = el.dataset.i18nAlt as keyof typeof dict | undefined;
      if (!key) return;
      const val = dict[key];
      if (typeof val === 'string') {
        el.alt = val;
      }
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

    // Mute button text
    const muteBtn = document.getElementById('btn-toggle-mute') as HTMLButtonElement | null;
    if (muteBtn) {
      const muted = muteBtn.dataset.muted === '1';
      muteBtn.textContent = muted ? dict.soundOff : dict.soundOn;
    }

    // Controls tip & HUD track name
    this.updateControlsTip();
    if (dict.tracks[this.lastTrackId]) {
      this.hudTrackName.textContent = dict.tracks[this.lastTrackId].name;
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
    const coinStr = `🪙 ${save.coins}`;
    const mc = document.getElementById('menu-coins');
    const mapc = document.getElementById('map-coins');
    const garc = document.getElementById('garage-coins');
    if (mc) mc.textContent = coinStr;
    if (mapc) mapc.textContent = coinStr;
    if (garc) garc.textContent = coinStr;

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

      const card = document.createElement('div');
      card.className = 'upgrade-card';
      const pipsHtml = Array.from({ length: 5 }, (_, i) =>
        `<div class="upgrade-pip ${i < lvl ? 'filled' : ''}"></div>`,
      ).join('');

      card.innerHTML = `
        <div class="upgrade-head">
          <div class="upgrade-title">${copy.title}</div>
          <div class="upgrade-lvl">${dict.upgradeLvl(lvl)}</div>
        </div>
        <div class="upgrade-pips">${pipsHtml}</div>
        <div class="upgrade-desc">${copy.desc}</div>
      `;

      const btn = document.createElement('button');
      btn.className = 'btn btn-small ' + (canBuy ? 'btn-primary' : '');
      btn.disabled = !canBuy;
      btn.textContent = maxed ? dict.upgradeMax : dict.upgradeBuy(cost);
      btn.addEventListener('click', () => {
        this.handlers.onUserGesture();
        this.handlers.onBuyUpgrade(meta.key, cost);
      });
      card.appendChild(btn);
      container.appendChild(card);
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
