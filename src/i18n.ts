import type { TimeOfDayMode, TrackId, UpgradeLevels } from './types';

export type LanguageCode = 'en' | 'ru' | 'hy';

export const SUPPORTED_LANGUAGES: ReadonlyArray<{
  code: LanguageCode;
  nativeName: string;
  shortCode: string;
  flagSvg: string;
}> = [
  {
    code: 'en',
    nativeName: 'English',
    shortCode: 'EN',
    // Crisp Union Jack (UK) SVG flag
    flagSvg: `<svg class="lang-flag" viewBox="0 0 24 16" width="24" height="16" aria-hidden="true">
      <rect width="24" height="16" rx="2" fill="#012169"/>
      <path d="M0 0 L24 16 M24 0 L0 16" stroke="#FFFFFF" stroke-width="3.2"/>
      <path d="M0 0 L24 16 M24 0 L0 16" stroke="#C8102E" stroke-width="1.6"/>
      <path d="M12 0 V16 M0 8 H24" stroke="#FFFFFF" stroke-width="5"/>
      <path d="M12 0 V16 M0 8 H24" stroke="#C8102E" stroke-width="2.8"/>
    </svg>`,
  },
  {
    code: 'ru',
    nativeName: 'Русский',
    shortCode: 'RU',
    // Crisp Russian tricolor SVG flag
    flagSvg: `<svg class="lang-flag" viewBox="0 0 24 16" width="24" height="16" aria-hidden="true">
      <rect width="24" height="5.34" y="0" fill="#FFFFFF"/>
      <rect width="24" height="5.34" y="5.33" fill="#0039A6"/>
      <rect width="24" height="5.34" y="10.66" fill="#D52B1E"/>
    </svg>`,
  },
  {
    code: 'hy',
    nativeName: 'Հայերեն',
    shortCode: 'HY',
    // Crisp Armenian tricolor SVG flag
    flagSvg: `<svg class="lang-flag" viewBox="0 0 24 16" width="24" height="16" aria-hidden="true">
      <rect width="24" height="5.34" y="0" fill="#D90012"/>
      <rect width="24" height="5.34" y="5.33" fill="#0033A0"/>
      <rect width="24" height="5.34" y="10.66" fill="#F2A800"/>
    </svg>`,
  },
];

export function isValidLanguage(val: unknown): val is LanguageCode {
  return val === 'en' || val === 'ru' || val === 'hy';
}

const LANG_LOCAL_KEY = 'flying_formula_lang';

export function readStoredLanguage(): LanguageCode {
  try {
    const v = window.localStorage.getItem(LANG_LOCAL_KEY);
    if (isValidLanguage(v)) return v;
  } catch {
    // Ignore storage errors in restricted environments
  }
  return 'en';
}

export function writeStoredLanguage(lang: LanguageCode): void {
  try {
    window.localStorage.setItem(LANG_LOCAL_KEY, lang);
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export interface TranslationDict {
  pageTitle: string;

  // Loading screen
  gameTitle: string;
  gameTitleUpper: string;
  loadingSub: string;
  loadInitWorld: string;
  loadProfile: string;
  loadKarts: string;
  loadArenas: string;
  loadTextures: string;
  loadAudio: string;
  loadTracks: string;
  loadShaders: string;
  loadReady: string;
  loadTrackPreparing: (trackName: string) => string;

  // Main menu
  menuBadge: string;
  menuSubtitle: string;
  btnPlay: string;
  btnSettings: string;
  btnLeaderboard: string;

  // Track map
  mapHeading: string;
  btnGarage: string;
  btnMenu: string;
  mapAlt: string;
  mapHint: string;
  tracks: Record<TrackId, { name: string; subtitle: string }>;

  // Garage
  garageHeading: string;
  garagePanelTitle: string;
  btnToMap: string;
  upgradeLvl: (lvl: number) => string;
  upgradeMax: string;
  upgradeAction: string;
  upgradeBuy: (cost: number) => string;
  upgrades: Record<keyof UpgradeLevels, { title: string; desc: string }>;

  // Race HUD
  ariaPause: string;
  ariaLeft: string;
  ariaRight: string;
  ariaRaceProgress: string;
  hudPosLabel: string;
  hudLapLabel: string;
  hudTrackFallback: string;
  hudArmorLabel: string;
  hudFlightLabel: string;
  hudFlightUnit: string;
  hudSpeedUnit: string;
  hudControlsDesktop: string;
  hudControlsTouch: string;
  raceBarStart: string;
  raceBarLap2: string;
  raceBarLap3: string;
  raceBarFinish: string;

  // Race events & racers
  cinematicStartGrid: string;
  finishBannerVictory: string;
  finishBannerDefeat: string;
  countdownGo: string;
  bannerBoost: string;
  bannerLiftoff: string;
  bannerFlightPower: string;
  bannerDamage: string;
  bannerWrecked: string;
  bannerRespawn: string;
  bannerLap: (lap: number, total: number) => string;
  bannerFinalLap: (lap: number, total: number) => string;
  racers: [string, string, string, string, string];

  // Results modal
  resVictory: string;
  resDefeat: string;
  resPlaceOf5: (place: number) => string;
  resCoinsLabel: string;
  resDamagesLabel: string;
  resScoreLabel: string;
  resTimeLabel: string;
  btnRetry: string;
  btnTrackMap: string;

  // Settings modal
  settingsTitle: string;
  settingsLanguage: string;
  settingsTimeOfDay: string;
  timeOfDayOptions: Record<TimeOfDayMode, string>;
  timeOfDayUtcBadge: (resolvedLabel: string) => string;
  settingsHolidayMode: string;
  settingsHolidayDesc: string;
  holidayOn: string;
  holidayOff: string;
  holidayBadge: string;
  settingsMusicVol: string;
  settingsSfxVol: string;
  settingsSound: string;
  soundOn: string;
  soundOff: string;
  settingsControlsHtml: string;
  btnClose: string;

  // Plasma screen banner
  plasmaGrandPrix: string;

  // Leaderboard modal
  lbTitle: string;
  lbMeta: (wins: number, timeStr: string) => string;
  lbScore: (score: number) => string;
  lbNoRecord: string;

  // Pause modal
  pauseTitle: string;
  btnResume: string;
  btnRestart: string;
}

const TRANSLATIONS: Record<LanguageCode, TranslationDict> = {
  en: {
    pageTitle: 'Flying Formula — Aerial Kart Racing',
    gameTitle: 'Flying Formula',
    gameTitleUpper: 'FLYING FORMULA',
    loadingSub: 'Jet-Powered Aerial Kart Racing',
    loadInitWorld: 'Initializing world...',
    loadProfile: 'Loading profile...',
    loadKarts: 'Loading kart models...',
    loadArenas: 'Loading arenas & obstacles...',
    loadTextures: 'Preparing track textures...',
    loadAudio: 'Initializing audio...',
    loadTracks: 'Building sky tracks...',
    loadShaders: 'Warming up 3D shaders...',
    loadReady: 'Ready to launch!',
    loadTrackPreparing: (trackName) => `Preparing ${trackName}...`,

    menuBadge: '3D Sky Formula',
    menuSubtitle: 'Conquer tracks in the clouds, fly through rings, and finish first!',
    btnPlay: 'Play',
    btnSettings: 'Settings',
    btnLeaderboard: 'Leaderboard',

    mapHeading: 'Track Map',
    btnGarage: 'Garage',
    btnMenu: 'Menu',
    mapAlt: 'Sky Tracks Map',
    mapHint: 'Tap an island on the map to start racing',
    tracks: {
      cyber: { name: 'Cyber Metropolis', subtitle: 'Neon skyline • 3 laps' },
      pixel: { name: 'Pixel Valley', subtitle: 'Ramps & boosts • 3 laps' },
      portal: { name: 'Portal Hub', subtitle: 'Crystal nexus • 3 laps' },
      oasis: { name: 'Neo Oasis', subtitle: 'Sky waterfalls • 3 laps' },
    },

    garageHeading: 'Upgrade Garage',
    garagePanelTitle: 'Kart Upgrades',
    btnToMap: 'To Map',
    upgradeLvl: (lvl) => `Lv. ${lvl}/5`,
    upgradeMax: 'Maxed',
    upgradeAction: 'Upgrade',
    upgradeBuy: (cost) => `Upgrade • 🪙 ${cost}`,
    upgrades: {
      speed: {
        title: 'Speed & Turbo',
        desc: 'Increases top speed and speeding plate power',
      },
      flight: {
        title: 'Flight Power',
        desc: 'Increases sky flight duration after launching off ramps',
      },
      armor: {
        title: 'Hull Armor',
        desc: 'Boosts kart durability when colliding with obstacles',
      },
    },

    ariaPause: 'Pause',
    ariaLeft: 'Steer Left',
    ariaRight: 'Steer Right',
    ariaRaceProgress: 'Race progress',
    hudPosLabel: 'POS',
    hudLapLabel: 'LAP',
    hudTrackFallback: 'Track',
    hudArmorLabel: 'ARMOR',
    hudFlightLabel: 'FLIGHT',
    hudFlightUnit: 's',
    hudSpeedUnit: 'KM/H',
    hudControlsDesktop: 'Controls: ← / → or A / D',
    hudControlsTouch: 'Tap the ◀ / ▶ arrows on screen edges',
    raceBarStart: 'START',
    raceBarLap2: 'LAP 2',
    raceBarLap3: 'LAP 3',
    raceBarFinish: '🏁 FINISH',

    cinematicStartGrid: 'STARTING GRID',
    finishBannerVictory: 'VICTORY',
    finishBannerDefeat: 'DEFEAT',
    countdownGo: 'GO!',
    bannerBoost: 'BOOST!',
    bannerLiftoff: 'LIFTOFF! CATCH THE RINGS!',
    bannerFlightPower: 'FLIGHT POWER!',
    bannerDamage: 'DAMAGE!',
    bannerWrecked: 'KART WRECKED — RESPAWNING!',
    bannerRespawn: 'BACK ON TRACK!',
    bannerLap: (lap, total) => `LAP ${lap}/${total}!`,
    bannerFinalLap: (lap, total) => `FINAL LAP! ${lap}/${total}`,
    racers: ['You (Formula)', 'Vector-7', 'Neon Vortex', 'Cyber Shadow', 'Astra-9'],

    resVictory: 'Victory!',
    resDefeat: 'Defeat',
    resPlaceOf5: (place) => `Place ${place} of 5`,
    resCoinsLabel: 'Coins Collected',
    resDamagesLabel: 'Damages',
    resScoreLabel: 'Total Score',
    resTimeLabel: 'Race Time',
    btnRetry: 'Retry',
    btnTrackMap: 'Track Map',

    settingsTitle: 'Settings',
    settingsLanguage: 'Language',
    settingsTimeOfDay: 'Time of Day',
    timeOfDayOptions: {
      default: 'Default',
      dawn: 'Dawn',
      day: 'Day',
      dusk: 'Dusk',
      night: 'Night',
    },
    timeOfDayUtcBadge: (resolvedLabel) => `UTC: ${resolvedLabel}`,
    settingsHolidayMode: 'Holiday Mode',
    settingsHolidayDesc: 'Festive UI, snowy tracks, wreath rings & holiday decor',
    holidayOn: 'On',
    holidayOff: 'Off',
    holidayBadge: '❄️ Holiday Edition',
    settingsMusicVol: 'Music Volume',
    settingsSfxVol: 'SFX Volume',
    settingsSound: 'Sound',
    soundOn: 'On',
    soundOff: 'Off',
    settingsControlsHtml:
      '<strong>Controls:</strong> Use <b>← / →</b> (or <b>A / D</b>) keys to steer.<br>' +
      'On mobile devices, tap the arrow buttons on the screen edges.<br>' +
      'Hit <b>speeding plates</b>, launch off <b>ramps</b>, and fly through <b>aerial rings</b> to keep your flight power charged!',
    btnClose: 'Close',
    plasmaGrandPrix: 'GRAND PRIX',

    lbTitle: 'Leaderboard',
    lbMeta: (wins, timeStr) => `Wins: ${wins} • Best time: ${timeStr}`,
    lbScore: (score) => `${score} pts`,
    lbNoRecord: 'No record',

    pauseTitle: 'Paused',
    btnResume: 'Resume',
    btnRestart: 'Restart',
  },

  ru: {
    pageTitle: 'Небесный Форсаж — Воздушные гонки',
    gameTitle: 'Небесный Форсаж',
    gameTitleUpper: 'НЕБЕСНЫЙ ФОРСАЖ',
    loadingSub: 'Воздушные гонки на реактивных картах',
    loadInitWorld: 'Инициализация мира...',
    loadProfile: 'Загрузка профиля...',
    loadKarts: 'Загрузка моделей картов...',
    loadArenas: 'Загрузка арен и препятствий...',
    loadTextures: 'Подготовка текстур трасс...',
    loadAudio: 'Инициализация аудио...',
    loadTracks: 'Построение небесных трасс...',
    loadShaders: 'Прогрев 3D-шейдеров...',
    loadReady: 'Готово к старту!',
    loadTrackPreparing: (trackName) => `Загрузка: ${trackName}...`,

    menuBadge: '3D Воздушная Формула',
    menuSubtitle: 'Покори трассы в облаках, пролетай сквозь кольца и стань первым!',
    btnPlay: 'Играть',
    btnSettings: 'Настройки',
    btnLeaderboard: 'Таблица лидеров',

    mapHeading: 'Карта трасс',
    btnGarage: 'Гараж',
    btnMenu: 'Меню',
    mapAlt: 'Карта воздушных трасс',
    mapHint: 'Нажмите на остров на карте, чтобы начать гонку',
    tracks: {
      cyber: { name: 'Кибер-Мегаполис', subtitle: 'Неоновый мегаполис • 3 круга' },
      pixel: { name: 'Пиксельная Долина', subtitle: 'Трамплины и бусты • 3 круга' },
      portal: { name: 'Портал-Хаб', subtitle: 'Кристальный нексус • 3 круга' },
      oasis: { name: 'Нео-Оазис', subtitle: 'Небесные водопады • 3 круга' },
    },

    garageHeading: 'Гараж улучшений',
    garagePanelTitle: 'Улучшения карта',
    btnToMap: 'К карте',
    upgradeLvl: (lvl) => `Ур. ${lvl}/5`,
    upgradeMax: 'Максимум',
    upgradeAction: 'Улучшить',
    upgradeBuy: (cost) => `Улучшить • 🪙 ${cost}`,
    upgrades: {
      speed: {
        title: 'Скорость и турбо',
        desc: 'Увеличивает максимальную скорость и мощность плит ускорения',
      },
      flight: {
        title: 'Энергия полёта',
        desc: 'Увеличивает запас полёта в небе после взлёта с трамплина',
      },
      armor: {
        title: 'Броня корпуса',
        desc: 'Повышает прочность карта при столкновениях с препятствиями',
      },
    },

    ariaPause: 'Пауза',
    ariaLeft: 'Влево',
    ariaRight: 'Вправо',
    ariaRaceProgress: 'Прогресс гонки',
    hudPosLabel: 'МЕСТО',
    hudLapLabel: 'КРУГ',
    hudTrackFallback: 'Трасса',
    hudArmorLabel: 'БРОНЯ',
    hudFlightLabel: 'ПОЛЁТ',
    hudFlightUnit: 'с',
    hudSpeedUnit: 'КМ/Ч',
    hudControlsDesktop: 'Управление: ← / → или A / D',
    hudControlsTouch: 'Нажимайте стрелки ◀ / ▶ по краям экрана',
    raceBarStart: 'СТАРТ',
    raceBarLap2: 'КРУГ 2',
    raceBarLap3: 'КРУГ 3',
    raceBarFinish: '🏁 ФИНИШ',

    cinematicStartGrid: 'СТАРТОВАЯ РЕШЁТКА',
    finishBannerVictory: 'ПОБЕДА',
    finishBannerDefeat: 'ПОРАЖЕНИЕ',
    countdownGo: 'СТАРТ!',
    bannerBoost: 'УСКОРЕНИЕ!',
    bannerLiftoff: 'ВЗЛЁТ! ЛОВИ КОЛЬЦА!',
    bannerFlightPower: 'ЭНЕРГИЯ ПОЛЁТА!',
    bannerDamage: 'ПОВРЕЖДЕНИЕ!',
    bannerWrecked: 'КАРТ РАЗРУШЕН — ВОЗРОЖДЕНИЕ!',
    bannerRespawn: 'ВОЗВРАТ НА ТРАССУ!',
    bannerLap: (lap, total) => `КРУГ ${lap}/${total}!`,
    bannerFinalLap: (lap, total) => `ПОСЛЕДНИЙ КРУГ! ${lap}/${total}`,
    racers: ['Вы (Форсаж)', 'Вектор-7', 'Неон-Вихрь', 'Кибер-Тень', 'Астра-9'],

    resVictory: 'Победа!',
    resDefeat: 'Поражение',
    resPlaceOf5: (place) => `${place} место из 5`,
    resCoinsLabel: 'Собрано монет',
    resDamagesLabel: 'Повреждения',
    resScoreLabel: 'Итоговый счёт',
    resTimeLabel: 'Время гонки',
    btnRetry: 'Заново',
    btnTrackMap: 'Карта трасс',

    settingsTitle: 'Настройки',
    settingsLanguage: 'Язык',
    settingsTimeOfDay: 'Время суток',
    timeOfDayOptions: {
      default: 'По умолч.',
      dawn: 'Рассвет',
      day: 'День',
      dusk: 'Закат',
      night: 'Ночь',
    },
    timeOfDayUtcBadge: (resolvedLabel) => `UTC: ${resolvedLabel}`,
    settingsHolidayMode: 'Праздничный режим',
    settingsHolidayDesc: 'Праздничный интерфейс, снег, венки-кольца и декор трасс',
    holidayOn: 'Вкл',
    holidayOff: 'Выкл',
    holidayBadge: '❄️ Праздничное издание',
    settingsMusicVol: 'Громкость музыки',
    settingsSfxVol: 'Громкость эффектов',
    settingsSound: 'Звук',
    soundOn: 'Вкл',
    soundOff: 'Выкл',
    settingsControlsHtml:
      '<strong>Управление:</strong> клавиши <b>← / →</b> (или <b>A / D</b>) для поворота.<br>' +
      'На мобильных устройствах — кнопки со стрелками по краям экрана.<br>' +
      'Заезжайте на <b>плиты ускорения</b>, взлетайте с <b>трамплинов</b> и пролетайте через <b>воздушные кольца</b>, чтобы поддерживать энергию полёта!',
    btnClose: 'Закрыть',
    plasmaGrandPrix: 'ГРАН-ПРИ',

    lbTitle: 'Таблица лидеров',
    lbMeta: (wins, timeStr) => `Побед: ${wins} • Лучшее время: ${timeStr}`,
    lbScore: (score) => `${score} очк.`,
    lbNoRecord: 'Нет рекорда',

    pauseTitle: 'Пауза',
    btnResume: 'Продолжить',
    btnRestart: 'Заново',
  },

  hy: {
    pageTitle: 'Թռչող Ֆորմուլա — Օդային մրցավազք',
    gameTitle: 'Թռչող Ֆորմուլա',
    gameTitleUpper: 'ԹՌՉՈՂ ՖՈՐՄՈՒԼԱ',
    loadingSub: 'Օդային մրցավազք ռեակտիվ քարթերով',
    loadInitWorld: 'Աշխարհի բեռնում...',
    loadProfile: 'Պրոֆիլի բեռնում...',
    loadKarts: 'Քարթերի մոդելների բեռնում...',
    loadArenas: 'Արենաների և արգելքների բեռնում...',
    loadTextures: 'Ուղիների տեքստուրաների պատրաստում...',
    loadAudio: 'Աուդիոյի բեռնում...',
    loadTracks: 'Երկնային ուղիների կառուցում...',
    loadShaders: '3D շեյդերների նախապատրաստում...',
    loadReady: 'Պատրաստ է մեկնարկին!',
    loadTrackPreparing: (trackName) => `Բեռնում՝ ${trackName}...`,

    menuBadge: '3D Երկնային Ֆորմուլա',
    menuSubtitle: 'Նվաճիր ամպերի ուղիները, թռիր օղակների միջով և դարձիր առաջինը։',
    btnPlay: 'Խաղալ',
    btnSettings: 'Կարգավորումներ',
    btnLeaderboard: 'Առաջատարներ',

    mapHeading: 'Ուղիների քարտեզ',
    btnGarage: 'Ավտոտնակ',
    btnMenu: 'Մենյու',
    mapAlt: 'Երկնային ուղիների քարտեզ',
    mapHint: 'Սեղմեք քարտեզի կղզու վրա՝ մրցավազքը սկսելու համար',
    tracks: {
      cyber: { name: 'Կիբեր-Մեգապոլիս', subtitle: 'Նեոնային մեգապոլիս • 3 շրջան' },
      pixel: { name: 'Փիքսելային Հովիտ', subtitle: 'Ցատկահարթակներ և բուստ • 3 շրջան' },
      portal: { name: 'Պորտալ-Հաբ', subtitle: 'Բյուրեղյա նեքսուս • 3 շրջան' },
      oasis: { name: 'Նեո-Օազիս', subtitle: 'Երկնային ջրվեժներ • 3 շրջան' },
    },

    garageHeading: 'Բարելավումների ավտոտնակ',
    garagePanelTitle: 'Քարթի բարելավում',
    btnToMap: 'Քարտեզ',
    upgradeLvl: (lvl) => `Մակ. ${lvl}/5`,
    upgradeMax: 'Առավելագույն',
    upgradeAction: 'Բարելավել',
    upgradeBuy: (cost) => `Բարելավել • 🪙 ${cost}`,
    upgrades: {
      speed: {
        title: 'Արագություն և տուրբո',
        desc: 'Բարձրացնում է առավելագույն արագությունը և արագացման հարթակների ուժը',
      },
      flight: {
        title: 'Թռիչքի էներգիա',
        desc: 'Ավելացնում է օդում թռչելու պաշարը ցատկահարթակից թռչելուց հետո',
      },
      armor: {
        title: 'Իրանի զրահ',
        desc: 'Բարձրացնում է քարթի ամրությունը արգելքներին բախվելիս',
      },
    },

    ariaPause: 'Դադար',
    ariaLeft: 'Ձախ',
    ariaRight: 'Աջ',
    ariaRaceProgress: 'Մրցավազքի ընթացք',
    hudPosLabel: 'ՏԵՂ',
    hudLapLabel: 'ՇՐՋԱՆ',
    hudTrackFallback: 'Ուղի',
    hudArmorLabel: 'ԶՐԱՀ',
    hudFlightLabel: 'ԹՌԻՉՔ',
    hudFlightUnit: 'վ',
    hudSpeedUnit: 'ԿՄ/Ժ',
    hudControlsDesktop: 'Կառավարում՝ ← / → կամ A / D',
    hudControlsTouch: 'Սեղմեք ◀ / ▶ սլաքները էկրանի եզրերին',
    raceBarStart: 'ՄԵԿՆԱՐԿ',
    raceBarLap2: 'ՇՐՋԱՆ 2',
    raceBarLap3: 'ՇՐՋԱՆ 3',
    raceBarFinish: '🏁 ԱՎԱՐՏ',

    cinematicStartGrid: 'ՄԵԿՆԱՐԿԱՅԻՆ ԳԻԾ',
    finishBannerVictory: 'ՀԱՂԹԱՆԱԿ',
    finishBannerDefeat: 'ՊԱՐՏՈՒԹՅՈՒՆ',
    countdownGo: 'ՄԵԿՆԱՐԿ!',
    bannerBoost: 'ԱՐԱԳԱՑՈՒՄ!',
    bannerLiftoff: 'ԹՌԻՉՔ! ԲՌՆԻՐ ՕՂԱԿՆԵՐԸ!',
    bannerFlightPower: 'ԹՌԻՉՔԻ ԷՆԵՐԳԻԱ!',
    bannerDamage: 'ՎՆԱՍՎԱԾՔ!',
    bannerWrecked: 'ՔԱՐԹԸ ՋԱԽՋԱԽՎԵՑ — ՎԵՐԱԿԱՆԳՆՈՒՄ!',
    bannerRespawn: 'ՎԵՐԱԴԱՐՁ ՈՒՂԻ!',
    bannerLap: (lap, total) => `ՇՐՋԱՆ ${lap}/${total}!`,
    bannerFinalLap: (lap, total) => `ՎԵՐՋԻՆ ՇՐՋԱՆ! ${lap}/${total}`,
    racers: ['Դուք (Ֆորմուլա)', 'Վեկտոր-7', 'Նեոն-Պտտահողմ', 'Կիբեր-Ստվեր', 'Աստրա-9'],

    resVictory: 'Հաղթանակ!',
    resDefeat: 'Պարտություն',
    resPlaceOf5: (place) => `${place}-րդ տեղ 5-ից`,
    resCoinsLabel: 'Հավաքված մետաղադրամ',
    resDamagesLabel: 'Վնասվածքներ',
    resScoreLabel: 'Ընդհանուր միավոր',
    resTimeLabel: 'Մրցավազքի ժամանակ',
    btnRetry: 'Կրկնել',
    btnTrackMap: 'Ուղիների քարտեզ',

    settingsTitle: 'Կարգավորումներ',
    settingsLanguage: 'Լեզու',
    settingsTimeOfDay: 'Օրվա ժամ',
    timeOfDayOptions: {
      default: 'Լռելյայն',
      dawn: 'Լուսաբաց',
      day: 'Ցերեկ',
      dusk: 'Մայրամուտ',
      night: 'Գիշեր',
    },
    timeOfDayUtcBadge: (resolvedLabel) => `UTC: ${resolvedLabel}`,
    settingsHolidayMode: 'Տոնական ռեժիմ',
    settingsHolidayDesc: 'Տոնական ինտերֆեյս, ձյուն, պսակ-օղակներ և զարդարանք',
    holidayOn: 'Միաց.',
    holidayOff: 'Անջ.',
    holidayBadge: '❄️ Տոնական թողարկում',
    settingsMusicVol: 'Երաժշտության ձայն',
    settingsSfxVol: 'Էֆեկտների ձայն',
    settingsSound: 'Ձայն',
    soundOn: 'Միաց.',
    soundOff: 'Անջ.',
    settingsControlsHtml:
      '<strong>Կառավարում՝</strong> օգտագործեք <b>← / →</b> (կամ <b>A / D</b>) ստեղները շրջվելու համար։<br>' +
      'Բջջային սարքերում՝ սեղմեք էկրանի եզրերի սլաքները։<br>' +
      'Անցեք <b>արագացման հարթակների</b> վրայով, թռեք <b>ցատկահարթակներից</b> և անցեք <b>օդային օղակների</b> միջով՝ թռիչքի էներգիան պահպանելու համար։',
    btnClose: 'Փակել',
    plasmaGrandPrix: 'ԳՐԱՆ ՊՐԻ',

    lbTitle: 'Առաջատարներ',
    lbMeta: (wins, timeStr) => `Հաղթանակ՝ ${wins} • Լավագույն ժամանակ՝ ${timeStr}`,
    lbScore: (score) => `${score} միավ.`,
    lbNoRecord: 'Ռեկորդ չկա',

    pauseTitle: 'Դադար',
    btnResume: 'Շարունակել',
    btnRestart: 'Կրկնել',
  },
};

let activeLanguage: LanguageCode = readStoredLanguage();

export function getLanguage(): LanguageCode {
  return activeLanguage;
}

export function setLanguage(lang: LanguageCode): void {
  activeLanguage = lang;
  writeStoredLanguage(lang);
}

export function t(lang: LanguageCode = activeLanguage): TranslationDict {
  return TRANSLATIONS[lang];
}
