import * as THREE from 'three';
import { WorldRenderer } from './world';
import { RaceSimulation } from './race';
import { GameAudio } from './audio';
import { GameUI } from './ui';
import { TRACK_CONFIGS, generateTrackLayout, sampleTrack } from './tracks';
import {
  loadPlayerSave,
  persistPlayerSave,
  attachAutoSave,
  createDefaultSave,
  readStoredLastTrackId,
  writeStoredLastTrackId,
} from './storage';
import { warmupShaders } from './shaderWarmup';
import { getLanguage, setLanguage, t } from './i18n';
import { readStoredTimeOfDay, resolveTimeOfDay, writeStoredTimeOfDay } from './atmosphere';
import { readStoredHolidayMode, setHolidayModeState } from './holiday';
import type {
  LanguageCode,
  RaceResult,
  SaveData,
  ScreenName,
  TimeOfDayMode,
  TrackId,
  UpgradeLevels,
} from './types';

class FlyingFormulaApp {
  private world: WorldRenderer;
  private audio: GameAudio;
  private ui: GameUI;
  private race: RaceSimulation;
  private timer = new THREE.Timer();
  private elapsed = 0;
  private lastRealtimeCheck = 0;

  private save: SaveData = createDefaultSave();
  private screen: ScreenName = 'loading';
  private currentTrackId: TrackId = readStoredLastTrackId();
  private menuShowcaseTrackId: TrackId | null = null;
  private paused = false;
  private keys = new Set<string>();
  private lastResult: RaceResult | null = null;
  private menuDemoKarts: THREE.Group[] = [];
  private raceTransition: {
    trackId: TrackId;
    phase: 'loading' | 'fade_in_black' | 'fade_out_black';
    timer: number;
    built: boolean;
  } | null = null;

  constructor() {
    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    this.world = new WorldRenderer(canvas);
    this.audio = new GameAudio();

    this.ui = new GameUI({
      onOpenScreen: (s) => this.openScreen(s),
      onSelectTrack: (tid) => this.startTrack(tid),
      onRetryRace: () => this.startTrack(this.currentTrackId),
      onBuyUpgrade: (key, cost) => this.buyUpgrade(key, cost),
      onUpdateSettings: (bgm, sfx, muted) => this.updateSettings(bgm, sfx, muted),
      onChangeLanguage: (lang) => this.changeLanguage(lang),
      onChangeTimeOfDay: (mode) => this.changeTimeOfDay(mode),
      onChangeHolidayMode: (enabled) => this.changeHolidayMode(enabled),
      onPauseToggle: (p) => {
        this.paused = p;
        if (p) this.audio.updateEngine(false, 0, false, false);
      },
      onUserGesture: () => this.audio.unlock(),
      onClickSound: () => this.audio.playSfx('click', 0.6),
    });

    this.race = new RaceSimulation(this.world, this.audio, {
      onCountdown: (txt) => this.ui.setCountdown(txt),
      onBanner: (txt) => this.ui.showBanner(txt),
      onHideTrackBanner: () => this.ui.showTrackIntroBanner(null),
      onIntroComplete: () => {
        this.ui.showTrackIntroBanner(null);
        this.ui.setCinematicBars(false);
        this.ui.setHudCinematicMode(false);
      },
      onFinishCinematicStart: () => {
        this.ui.setCountdown('');
        this.ui.setHudCinematicMode(true);
        this.ui.setCinematicBars(true);
        this.ui.startConfetti();
      },
      onShowFinishBanner: (victory) => {
        this.ui.showFinishBanner(victory);
      },
      onConfettiBurst: () => {
        this.ui.burstConfettiSides();
      },
      onFinish: (res) => this.handleRaceFinish(res),
    });

    // Apply initial language, time of day, and holiday mode (from localStorage or defaults)
    this.world.setTimeOfDay(this.save.settings.timeOfDay);
    this.world.setHolidayMode(this.save.settings.holidayMode, getLanguage());
    this.ui.applyLanguage(getLanguage(), this.save);
    this.ui.applyHolidayMode(this.save.settings.holidayMode, getLanguage());

    this.bindInput();
    this.registerWindowHandle();
  }

  async boot(): Promise<void> {
    this.ui.setLoadingProgress(0.08, t().loadProfile);
    this.save = await loadPlayerSave();
    this.currentTrackId = this.save.lastTrackId;
    setLanguage(this.save.settings.language);
    this.world.setTimeOfDay(this.save.settings.timeOfDay);
    this.world.setHolidayMode(this.save.settings.holidayMode, this.save.settings.language);
    this.world.refreshPlasmaLanguage(this.save.settings.language);
    this.ui.applyLanguage(this.save.settings.language, this.save);
    this.ui.applyHolidayMode(this.save.settings.holidayMode, this.save.settings.language);
    this.ui.syncSaveToUI(this.save);
    attachAutoSave(() => this.save);

    const models = await this.world.loadAssets((p, label) => {
      this.ui.setLoadingProgress(p, label);
    });

    this.ui.setLoadingProgress(0.72, t().loadAudio);
    await this.audio.init(this.save.settings);

    this.ui.setLoadingProgress(0.84, t().loadTracks);
    this.setupMenuShowcase(this.save.lastTrackId);

    this.ui.setLoadingProgress(0.94, t().loadShaders);
    await warmupShaders({
      renderer: this.world.renderer,
      scene: this.world.scene,
      camera: this.world.camera,
      composer: this.world.composer,
      textures: [models.roadTexture],
    });

    this.ui.setLoadingProgress(1.0, t().loadReady);
    this.ui.markReady();
    await new Promise((r) => setTimeout(r, 180));

    if (this.screen === 'loading') {
      this.openScreen('menu');
    }
    this.timer.reset();
    requestAnimationFrame((t) => this.loop(t));
  }

  private setupMenuShowcase(trackId: TrackId = this.save.lastTrackId): void {
    if (!this.world.hasModels()) return;
    const layout = generateTrackLayout(trackId);
    this.world.buildTrackScene(layout);
    this.menuShowcaseTrackId = trackId;
    this.menuDemoKarts = [];
    const colors = [0xff2e63, 0x2979ff, 0xffb300, 0x00e676, 0xb34dff];
    for (let i = 0; i < 5; i++) {
      const kv = this.world.createKartVisual(colors[i], 0x2cf4ff);
      this.world.dynamicGroup.add(kv.root);
      this.menuDemoKarts.push(kv.root);
    }
  }

  private clearCinematicOverlays(): void {
    this.raceTransition = null;
    this.ui.setFadeOpacity(0);
    this.ui.setCinematicBars(false);
    this.ui.setHudCinematicMode(false);
    this.ui.showTrackIntroBanner(null);
    this.ui.showFinishBanner(null);
    this.ui.stopConfetti();
  }

  openScreen(next: ScreenName): void {
    this.clearCinematicOverlays();
    this.screen = next;
    this.paused = false;
    this.ui.showScreen(next);
    this.audio.updateEngine(false, 0, false, false);

    if (next === 'garage') {
      this.world.trackGroup.visible = false;
      this.world.dynamicGroup.visible = false;
      this.world.garageGroup.visible = true;
      this.world.setBaseFogDensity(0.00025);
      this.world.applyTrackTheme(TRACK_CONFIGS.cyber);
      this.ui.syncSaveToUI(this.save);
    } else if (next === 'menu' || next === 'map') {
      this.world.garageGroup.visible = false;
      this.world.trackGroup.visible = true;
      this.world.dynamicGroup.visible = true;
      this.world.setBaseFogDensity(0.00105);
      const targetTrack = this.save.lastTrackId;
      if (this.menuDemoKarts.length === 0 || this.menuShowcaseTrackId !== targetTrack) {
        this.setupMenuShowcase(targetTrack);
      } else {
        this.world.applyTrackTheme(TRACK_CONFIGS[targetTrack]);
      }
      this.ui.syncSaveToUI(this.save);
    }
    this.syncWindowState();
  }

  startTrack(trackId: TrackId = 'cyber'): void {
    this.clearCinematicOverlays();
    this.currentTrackId = trackId;
    this.save.lastTrackId = trackId;
    writeStoredLastTrackId(trackId);
    void persistPlayerSave(this.save);
    this.lastResult = null;
    this.paused = false;
    this.menuDemoKarts = [];
    this.menuShowcaseTrackId = null;
    this.world.garageGroup.visible = false;
    this.world.trackGroup.visible = true;
    this.world.dynamicGroup.visible = true;
    this.world.setBaseFogDensity(0.00105);
    this.audio.updateEngine(false, 0, false, false);

    // Begin pre-race loading bar + smooth black fade-out transition into the Start Cinematic
    this.screen = 'playing';
    this.ui.showScreen('loading');
    this.ui.setCountdown('');
    const trackName = t().tracks[trackId].name;
    this.ui.setLoadingProgress(0.05, t().loadTrackPreparing(trackName));
    this.raceTransition = {
      trackId,
      phase: 'loading',
      timer: 0,
      built: false,
    };
    this.syncWindowState();
  }

  private buyUpgrade(key: keyof UpgradeLevels, cost: number): void {
    const cur = this.save.upgrades[key];
    if (cur >= 5 || this.save.coins < cost) return;
    this.save.coins -= cost;
    this.save.upgrades[key] = cur + 1;
    this.audio.playSfx('upgrade', 0.9);
    this.ui.syncSaveToUI(this.save);
    void persistPlayerSave(this.save);
  }

  private updateSettings(bgm: number, sfx: number, muted: boolean): void {
    this.save.settings = {
      ...this.save.settings,
      bgmVolume: bgm,
      sfxVolume: sfx,
      muted,
    };
    this.audio.applySettings(this.save.settings);
    void persistPlayerSave(this.save);
  }

  changeLanguage(lang: LanguageCode): void {
    if (this.save.settings.language === lang && getLanguage() === lang) return;
    this.save.settings = {
      ...this.save.settings,
      language: lang,
    };
    setLanguage(lang);
    this.world.refreshPlasmaLanguage(lang);
    this.ui.applyLanguage(lang, this.save);
    this.syncWindowState();
    void persistPlayerSave(this.save);
  }

  changeTimeOfDay(mode: TimeOfDayMode): void {
    this.save.settings = {
      ...this.save.settings,
      timeOfDay: mode,
    };
    writeStoredTimeOfDay(mode);
    this.world.setTimeOfDay(mode);
    this.ui.syncTimeOfDayUI(mode, this.save.settings.language);
    this.syncWindowState();
    void persistPlayerSave(this.save);
  }

  changeHolidayMode(enabled: boolean): void {
    this.save.settings = {
      ...this.save.settings,
      holidayMode: enabled,
    };
    setHolidayModeState(enabled);
    this.world.setHolidayMode(enabled, this.save.settings.language);
    this.ui.applyHolidayMode(enabled, this.save.settings.language);
    this.syncWindowState();
    void persistPlayerSave(this.save);
  }

  private handleRaceFinish(res: RaceResult): void {
    this.lastResult = res;
    this.screen = 'results';
    this.save.coins += res.coinsCollected;
    this.save.lastTrackId = res.trackId;
    writeStoredLastTrackId(res.trackId);

    const lb = this.save.leaderboard[res.trackId];
    if (res.totalScore > lb.bestScore) lb.bestScore = res.totalScore;
    if (res.raceTimeSec > 0 && (lb.bestTimeSec === 0 || res.raceTimeSec < lb.bestTimeSec)) {
      lb.bestTimeSec = res.raceTimeSec;
    }
    if (res.victory) lb.wins += 1;

    this.ui.showFinishBanner(null);
    this.ui.setCinematicBars(false);
    this.ui.syncSaveToUI(this.save);
    this.ui.showResults(res);
    this.audio.updateEngine(false, 0, false, false);
    void persistPlayerSave(this.save);
    this.syncWindowState();
  }

  private bindInput(): void {
    window.addEventListener('keydown', (e) => {
      this.audio.unlock();
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      this.keys.add(e.code);
      if (e.code === 'Escape' && this.screen === 'playing' && !this.raceTransition && !this.race.finishCinematicActive) {
        this.paused = !this.paused;
        if (this.paused) {
          this.audio.updateEngine(false, 0, false, false);
          this.ui.openModal(document.getElementById('modal-pause')!);
        } else {
          this.ui.closeModals();
        }
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.ui.steerLeftPressed = false;
      this.ui.steerRightPressed = false;
    });
  }

  private getSteerInput(): number {
    let steer = 0;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA') || this.ui.steerLeftPressed) {
      steer -= 1;
    }
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD') || this.ui.steerRightPressed) {
      steer += 1;
    }
    // Hardware gamepad support
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad) continue;
      if (Math.abs(pad.axes[0] ?? 0) > 0.18) {
        steer = Math.max(-1, Math.min(1, pad.axes[0]));
      }
      if (pad.buttons[14]?.pressed) steer = -1;
      if (pad.buttons[15]?.pressed) steer = 1;
    }
    return steer;
  }

  private stepSimulation(dt: number): void {
    this.elapsed += dt;
    this.ui.stepConfetti(dt);

    if (this.save.settings.timeOfDay === 'default' && this.elapsed - this.lastRealtimeCheck >= 5) {
      this.lastRealtimeCheck = this.elapsed;
      if (this.world.syncRealTimeAtmosphere()) {
        this.ui.syncTimeOfDayUI('default', this.save.settings.language);
      }
    }

    if (this.screen === 'playing' && !this.paused) {
      // Handle pre-race loading bar + smooth black fade-out transition into Start Cinematic
      if (this.raceTransition) {
        const tr = this.raceTransition;
        tr.timer += dt;
        const trackName = t().tracks[tr.trackId].name;

        if (tr.phase === 'loading') {
          if (!tr.built) {
            if (!this.world.hasModels()) {
              this.syncWindowState();
              return;
            }
            tr.built = true;
            this.race.startRace(tr.trackId, this.save.upgrades);
          }
          const loadDur = 0.85;
          const frac = Math.min(1, 0.08 + (tr.timer / loadDur) * 0.92);
          this.ui.setLoadingProgress(frac, t().loadTrackPreparing(trackName));
          if (tr.timer >= loadDur) {
            tr.phase = 'fade_in_black';
            tr.timer = 0;
          }
          this.syncWindowState();
          return;
        } else if (tr.phase === 'fade_in_black') {
          const fadeInDur = 0.3;
          const alpha = Math.min(1, tr.timer / fadeInDur);
          this.ui.setFadeOpacity(alpha);
          if (tr.timer >= fadeInDur) {
            this.ui.showScreen('playing');
            this.ui.setHudCinematicMode(true);
            this.ui.setCinematicBars(true);
            this.ui.showTrackIntroBanner(tr.trackId);
            const player = this.race.getPlayer();
            const layout = this.race.layout;
            if (player && layout) {
              this.ui.updateRaceHud(
                this.currentTrackId,
                player,
                this.race.getPlayerPlace(),
                player.lap,
                layout.config.laps,
                this.race.coinsCollected,
                this.race.getPlayerProgress(),
                this.race.racers,
                this.race.getTotalRaceLength(),
              );
            }
            tr.phase = 'fade_out_black';
            tr.timer = 0;
          }
          this.syncWindowState();
          return;
        } else if (tr.phase === 'fade_out_black') {
          const fadeOutDur = 0.55;
          const alpha = Math.max(0, 1 - tr.timer / fadeOutDur);
          this.ui.setFadeOpacity(alpha);
          if (tr.timer >= fadeOutDur) {
            this.ui.setFadeOpacity(0);
            this.raceTransition = null;
          }
          // Fall through so the Start Cinematic is already gliding smoothly as the black screen fades out!
        }
      }

      const steer = this.getSteerInput();
      this.race.step(dt, steer, this.elapsed);
      const player = this.race.getPlayer();
      const layout = this.race.layout;
      if (player && layout) {
        const progress = this.race.getPlayerProgress();
        this.ui.updateRaceHud(
          this.currentTrackId,
          player,
          this.race.getPlayerPlace(),
          player.lap,
          layout.config.laps,
          this.race.coinsCollected,
          progress,
          this.race.racers,
          this.race.getTotalRaceLength(),
        );
      }
    } else if (this.screen === 'results') {
      // Keep celebratory camera & world effects gently alive behind results modal
      this.world.updateEffects(dt, this.elapsed);
    } else if (this.screen === 'garage') {
      if (this.world.garageKart) {
        this.world.garageKart.rotation.y += dt * 0.55;
      }
      const isWide = this.world.camera.aspect >= 1.12;
      if (isWide) {
        // Offset camera/target slightly left so the kart & holographic pedestal frame
        // cleanly in the open center-right hangar bay beside the left-hand KART UPGRADES panel
        this.world.camera.position.set(-1.35, 2.55, 8.8);
        this.world.camera.lookAt(-2.15, 1.05, -0.4);
      } else {
        this.world.camera.position.set(0, 3.1, 9.6);
        this.world.camera.lookAt(0, 1.0, 0);
      }
      this.world.sunLight.position.set(8, 14, 10);
      this.world.sunLight.target.position.set(0, 0, 0);
      this.world.updateEffects(dt, this.elapsed);
    } else if (this.screen === 'menu' || this.screen === 'map') {
      // Live animated 3D flying kart parade looping seamlessly around the latest raced track!
      const cfg = TRACK_CONFIGS[this.menuShowcaseTrackId ?? this.save.lastTrackId];
      const baseS = (this.elapsed * 34) % cfg.length;
      for (let i = 0; i < this.menuDemoKarts.length; i++) {
        const ks = baseS + i * 7.5;
        const sample = sampleTrack(cfg, ks);
        const lat = Math.sin(this.elapsed * 0.8 + i * 1.4) * 5.2;
        const alt = 3.8 + Math.sin(this.elapsed * 1.6 + i) * 1.4;
        const pos = sample.pos.clone().addScaledVector(sample.right, lat);
        pos.y += alt;
        this.menuDemoKarts[i].position.copy(pos);
        this.menuDemoKarts[i].lookAt(pos.clone().add(sample.tangent));
      }
      const camSample = sampleTrack(cfg, baseS - 11);
      const camPos = camSample.pos.clone().add(new THREE.Vector3(0, 6.8, 0));
      const lookSample = sampleTrack(cfg, baseS + 28);
      this.world.camera.position.copy(camPos);
      this.world.camera.lookAt(lookSample.pos.clone().add(new THREE.Vector3(0, 3.8, 0)));
      this.world.updateEffects(dt, this.elapsed);
    }

    this.syncWindowState();
  }

  private loop(time: number): void {
    this.timer.update(time);
    const dt = Math.min(0.05, Math.max(0.001, this.timer.getDelta()));
    this.stepSimulation(dt);
    this.world.render();
    requestAnimationFrame((t) => this.loop(t));
  }

  private getCinematicPhase(): 'none' | 'loading' | 'intro' | 'countdown' | 'racing' | 'finish' {
    if (this.screen !== 'playing') return 'none';
    if (this.raceTransition && this.raceTransition.phase !== 'fade_out_black') return 'loading';
    if (this.race.introActive) return 'intro';
    if (!this.race.raceStarted) return 'countdown';
    if (this.race.finishCinematicActive) return 'finish';
    return 'racing';
  }

  private syncWindowState(): void {
    if (!window.game) return;
    const player = this.race.getPlayer();
    const layout = this.race.layout;
    const mappedScreen =
      this.screen === 'playing'
        ? 'playing'
        : this.screen === 'results'
          ? 'gameover'
          : 'title';

    window.game.state = {
      screen: mappedScreen,
      uiScreen: this.screen,
      cinematicPhase: this.getCinematicPhase(),
      language: this.save.settings.language,
      timeOfDay: this.save.settings.timeOfDay,
      resolvedTimeOfDay: this.world.getResolvedTimeOfDay(),
      holidayMode: this.save.settings.holidayMode,
      trackId: this.currentTrackId,
      lastTrackId: this.save.lastTrackId,
      score: this.lastResult?.totalScore ?? this.race.coinsCollected * 35,
      lives: player ? Math.ceil(player.integrity / 34) : 3,
      coins: this.save.coins,
      place: this.race.getPlayerPlace(),
      lap: player?.lap ?? 1,
      totalLaps: layout?.config.laps ?? 3,
      progress: this.race.getPlayerProgress(),
      speedKmh: player ? Math.round(player.speed * 5.6) : 0,
      isFlying: player?.isFlying ?? false,
      flightPower: player ? Number(player.flightPower.toFixed(2)) : 10,
      damageCount: player?.damageCount ?? 0,
      player: player
        ? {
            x: Number(player.visual.root.position.x.toFixed(2)),
            y: Number(player.visual.root.position.y.toFixed(2)),
            z: Number(player.visual.root.position.z.toFixed(2)),
          }
        : { x: 0, y: 0, z: 0 },
    };
  }

  private registerWindowHandle(): void {
    const initialTod = readStoredTimeOfDay();
    const initialHoliday = readStoredHolidayMode();
    const initialLastTrack = readStoredLastTrackId();
    window.game = {
      state: {
        screen: 'title',
        uiScreen: 'loading',
        cinematicPhase: 'none',
        language: getLanguage(),
        timeOfDay: initialTod,
        resolvedTimeOfDay: resolveTimeOfDay(initialTod),
        holidayMode: initialHoliday,
        trackId: initialLastTrack,
        lastTrackId: initialLastTrack,
        score: 0,
        lives: 3,
        coins: 120,
        place: 1,
        lap: 1,
        totalLaps: 3,
        progress: 0,
        speedKmh: 0,
        isFlying: false,
        flightPower: 10,
        damageCount: 0,
        player: { x: 0, y: 0, z: 0 },
      },
      sim: (seconds: number) => {
        const steps = Math.max(1, Math.round(seconds * 60));
        const stepDt = seconds / steps;
        for (let i = 0; i < steps; i++) {
          this.stepSimulation(stepDt);
        }
      },
      pause: () => {
        this.paused = true;
      },
      resume: () => {
        this.paused = false;
      },
      startTrack: (tid?: TrackId) => {
        this.startTrack(tid ?? 'cyber');
      },
      openScreen: (s: ScreenName) => {
        this.openScreen(s);
      },
      setLanguage: (lang: LanguageCode) => {
        this.changeLanguage(lang);
      },
      setTimeOfDay: (mode: TimeOfDayMode) => {
        this.changeTimeOfDay(mode);
      },
      setHolidayMode: (enabled: boolean) => {
        this.changeHolidayMode(enabled);
      },
      finishRaceNow: (victory = true) => {
        if (this.raceTransition) {
          if (!this.raceTransition.built) {
            this.race.startRace(this.raceTransition.trackId, this.save.upgrades);
          }
          this.raceTransition = null;
          this.ui.setFadeOpacity(0);
          this.ui.showScreen('playing');
        }
        this.race.forceFinishForTest(victory);
        this.syncWindowState();
      },
    };
  }
}

const app = new FlyingFormulaApp();
void app.boot();
