import * as THREE from 'three';
import {
  TOTAL_LAPS,
  forwardTrackDelta,
  generateTrackLayout,
  getAirZoneAt,
  isInAirZone,
  sampleTrack,
  signedTrackDelta,
  wrapTrackS,
  type TrackLayout,
} from './tracks';
import type { KartVisual, WorldRenderer } from './world';
import type { GameAudio } from './audio';
import { t } from './i18n';
import type { RaceResult, TrackId, UpgradeLevels } from './types';

export interface Racer {
  index: number;
  nameRu: string;
  isPlayer: boolean;
  paintColor: number;
  glowColor: number;
  visual: KartVisual;
  /** Cumulative distance along the closed loop (starts slightly negative before s=0 arch, finishes at length * laps) */
  s: number;
  lap: number; // 1..TOTAL_LAPS
  lateral: number;
  altitude: number; // height above track centerline (0 = hovering on road)
  speed: number;
  vy: number;
  isFlying: boolean;
  flightPower: number; // seconds remaining
  maxFlightPower: number;
  boostTimer: number;
  integrity: number;
  maxIntegrity: number;
  damageCount: number;
  invulnTimer: number;
  steerSmooth: number;
  finished: boolean;
  finishTime: number;
  // AI personality
  aiSkill: number;
  aiTargetLat: number;
  aiLaneTimer: number;
  aiPreferredRamp: number; // 0, 1, or 2
}

export interface RaceCallbacks {
  onCountdown: (label: string) => void;
  onBanner: (text: string) => void;
  onHideTrackBanner: () => void;
  onIntroComplete: () => void;
  onFinishCinematicStart: (result: RaceResult) => void;
  onShowFinishBanner: (victory: boolean) => void;
  onConfettiBurst: () => void;
  onFinish: (result: RaceResult) => void;
}

const RACER_DEFS = [
  { nameRu: 'Вы (Форсаж)', paint: 0xff2e63, glow: 0x2cf4ff },
  { nameRu: 'Вектор-7', paint: 0x2979ff, glow: 0xffd147 },
  { nameRu: 'Неон-Вихрь', paint: 0xffb300, glow: 0xff3ca6 },
  { nameRu: 'Кибер-Тень', paint: 0x00e676, glow: 0x2cf4ff },
  { nameRu: 'Астра-9', paint: 0xb34dff, glow: 0xff9100 },
];

const STARTING_GRID_LATERALS = [0, -6.8, -3.4, 3.4, 6.8];
const STARTING_GRID_S = -10.5;
const INTRO_DURATION = 5.4;
const FINISH_CINEMATIC_DURATION = 4.0;

function smootherstep01(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return c * c * c * (c * (c * 6 - 15) + 10);
}

export class RaceSimulation {
  public layout: TrackLayout | null = null;
  public racers: Racer[] = [];
  public introActive = false;
  public introTimer = 0;
  public countdownTimer = 3.3;
  public raceStarted = false;
  public raceFinished = false;
  public finishCinematicActive = false;
  public finishCinematicTimer = 0;
  public raceTime = 0;
  public coinsCollected = 0;
  public lastCountdownStep = 4;

  private world: WorldRenderer;
  private audio: GameAudio;
  private callbacks: RaceCallbacks;
  private upgrades: UpgradeLevels = { speed: 1, flight: 1, armor: 1 };
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private introBannerHidden = false;
  private winnerRacerIndex = 0;
  private pendingResult: RaceResult | null = null;
  private finishBannerShown = false;
  private confettiBurstStage = 0;

  constructor(world: WorldRenderer, audio: GameAudio, callbacks: RaceCallbacks) {
    this.world = world;
    this.audio = audio;
    this.callbacks = callbacks;
  }

  startRace(trackId: TrackId, upgrades: UpgradeLevels): void {
    this.upgrades = { ...upgrades };
    this.layout = generateTrackLayout(trackId);
    this.world.buildTrackScene(this.layout);

    this.racers = [];
    this.introActive = true;
    this.introTimer = 0;
    this.introBannerHidden = false;
    this.countdownTimer = 3.3;
    this.lastCountdownStep = 4;
    this.raceStarted = false;
    this.raceFinished = false;
    this.finishCinematicActive = false;
    this.finishCinematicTimer = 0;
    this.winnerRacerIndex = 0;
    this.pendingResult = null;
    this.finishBannerShown = false;
    this.confettiBurstStage = 0;
    this.raceTime = 0;
    this.coinsCollected = 0;

    const maxFlight = 10.0 + (upgrades.flight - 1) * 1.5;
    const maxIntegrity = 100 + (upgrades.armor - 1) * 25;

    for (let i = 0; i < 5; i++) {
      const def = RACER_DEFS[i];
      const visual = this.world.createKartVisual(def.paint, def.glow);
      this.world.dynamicGroup.add(visual.root);

      const isPlayer = i === 0;
      const startLat = STARTING_GRID_LATERALS[i] ?? (i - 2) * 3.4;

      const racer: Racer = {
        index: i,
        nameRu: def.nameRu,
        isPlayer,
        paintColor: def.paint,
        glowColor: def.glow,
        visual,
        s: STARTING_GRID_S,
        lap: 1,
        lateral: startLat,
        altitude: 0,
        speed: 0,
        vy: 0,
        isFlying: false,
        flightPower: maxFlight,
        maxFlightPower: isPlayer ? maxFlight : 10.0,
        boostTimer: 0,
        integrity: isPlayer ? maxIntegrity : 100,
        maxIntegrity: isPlayer ? maxIntegrity : 100,
        damageCount: 0,
        invulnTimer: 0,
        steerSmooth: 0,
        finished: false,
        finishTime: 0,
        aiSkill: 0.92 + i * 0.032,
        aiTargetLat: startLat,
        aiLaneTimer: 1 + i * 0.4,
        aiPreferredRamp: i % 3,
      };
      this.racers.push(racer);
      this.syncRacerTransform(racer, 0);
    }

    // Frame the opening shot of the Start Cinematic immediately so the fade-out unveils it cleanly
    this.updateIntroCamera(0, 0);
  }

  getPlayer(): Racer | null {
    return this.racers[0] ?? null;
  }

  getPlayerPlace(): number {
    const p = this.getPlayer();
    if (!p) return 1;
    let place = 1;
    for (const r of this.racers) {
      if (r.index === p.index) continue;
      if (r.finished && !p.finished) {
        place++;
      } else if (r.finished && p.finished) {
        if (r.finishTime < p.finishTime) place++;
      } else if (r.s > p.s) {
        place++;
      }
    }
    return place;
  }

  getTotalRaceLength(): number {
    if (!this.layout) return 1;
    return this.layout.config.length * this.layout.config.laps;
  }

  getRacerProgress(r: Racer): number {
    if (!this.layout) return 0;
    if (r.finished) return 1;
    return Math.max(0, Math.min(1, r.s / this.getTotalRaceLength()));
  }

  getPlayerProgress(): number {
    const p = this.getPlayer();
    if (!p) return 0;
    return this.getRacerProgress(p);
  }

  private trackPoint(s: number, lateral: number, altitude: number): THREE.Vector3 {
    if (!this.layout) return new THREE.Vector3();
    const sample = sampleTrack(this.layout.config, s);
    return sample.pos
      .clone()
      .addScaledVector(sample.right, lateral)
      .add(new THREE.Vector3(0, altitude, 0));
  }

  private updateIntroCamera(tSec: number, elapsed: number): void {
    if (!this.layout) return;
    const player = this.getPlayer();
    if (!player) return;

    const shot1End = 2.3;
    const blendEnd = 2.75;
    const shot2End = 4.4;

    // Shot 1 endpoints: Low-angle top-to-bottom sweep of plasma screens -> start strip -> row of karts
    const s1CamStart = this.trackPoint(22.0, 0, 3.1);
    const s1CamEnd = this.trackPoint(8.5, -4.4, 2.0);
    const s1LookTop = this.trackPoint(0, 0, 17.6);
    const s1LookMid = this.trackPoint(0, 0, 1.2);
    const s1LookBot = this.trackPoint(STARTING_GRID_S, -2.6, 1.15);

    // Shot 2 endpoints: Smooth left-to-right pan across the row of 5 karts behind the start strip
    const s2CamLeft = this.trackPoint(-3.2, -8.6, 1.75);
    const s2CamRight = this.trackPoint(-3.2, 8.6, 1.75);
    const s2LookLeft = this.trackPoint(STARTING_GRID_S, -6.8, 1.12);
    const s2LookRight = this.trackPoint(STARTING_GRID_S, 6.8, 1.12);

    // Shot 3 target: Standard gameplay chase camera behind player
    const pSample = sampleTrack(this.layout.config, player.s);
    const pPos = player.visual.root.position;
    const chasePos = pPos
      .clone()
      .addScaledVector(pSample.tangent, -9.6)
      .add(new THREE.Vector3(0, 4.1, 0));
    const chaseLook = pPos
      .clone()
      .addScaledVector(pSample.tangent, 18)
      .add(new THREE.Vector3(0, 1.4, 0));

    if (tSec <= shot1End) {
      const u = smootherstep01(tSec / shot1End);
      this.camPos.lerpVectors(s1CamStart, s1CamEnd, u);
      // Quadratic Bézier on lookAt so it sweeps cleanly top (plasma screens) -> mid (start strip) -> bottom (row of karts)
      const inv = 1 - u;
      this.camLook
        .set(0, 0, 0)
        .addScaledVector(s1LookTop, inv * inv)
        .addScaledVector(s1LookMid, 2 * inv * u)
        .addScaledVector(s1LookBot, u * u);
    } else if (tSec <= blendEnd) {
      const u = smootherstep01((tSec - shot1End) / (blendEnd - shot1End));
      this.camPos.lerpVectors(s1CamEnd, s2CamLeft, u);
      this.camLook.lerpVectors(s1LookBot, s2LookLeft, u);
    } else if (tSec <= shot2End) {
      const u = smootherstep01((tSec - blendEnd) / (shot2End - blendEnd));
      this.camPos.lerpVectors(s2CamLeft, s2CamRight, u);
      this.camLook.lerpVectors(s2LookLeft, s2LookRight, u);
    } else {
      const u = smootherstep01((tSec - shot2End) / (INTRO_DURATION - shot2End));
      const inv = 1 - u;
      const arcCtrl = this.trackPoint(STARTING_GRID_S - 2.5, 11.5, 3.8);
      this.camPos
        .set(0, 0, 0)
        .addScaledVector(s2CamRight, inv * inv)
        .addScaledVector(arcCtrl, 2 * inv * u)
        .addScaledVector(chasePos, u * u);
      this.camLook.lerpVectors(s2LookRight, chaseLook, u);
    }

    if (Math.abs(this.world.camera.fov - 62) > 0.05) {
      this.world.camera.fov = 62;
      this.world.camera.updateProjectionMatrix();
    }

    this.world.camera.position.copy(this.camPos);
    this.world.camera.lookAt(this.camLook);

    this.world.sunLight.position.set(
      pPos.x + this.world.sunLightOffset.x,
      pPos.y + this.world.sunLightOffset.y,
      pPos.z + this.world.sunLightOffset.z,
    );
    this.world.sunLight.target.position.copy(pPos);
    this.world.sunLight.target.updateMatrixWorld();
    this.world.updateEffects(0.016, elapsed);
  }

  /**
   * Deterministic helper used for verification/testing to immediately finish the race
   * as either 1st place (victory=true) or 2nd place (victory=false).
   */
  forceFinishForTest(victory = true): void {
    if (!this.layout || this.racers.length === 0) return;
    const finishTotalS = this.getTotalRaceLength();
    this.introActive = false;
    this.raceStarted = true;
    this.raceFinished = false;
    this.finishCinematicActive = false;
    this.raceTime = 62.4;

    const player = this.racers[0];
    if (victory) {
      player.s = finishTotalS + 2;
      player.lap = this.layout.config.laps;
      player.speed = 48;
      player.isFlying = false;
      player.altitude = 0;
      player.lateral = 0;
      player.finished = true;
      player.finishTime = this.raceTime;
      for (let i = 1; i < this.racers.length; i++) {
        this.racers[i].s = finishTotalS - i * 18;
        this.racers[i].speed = 44;
        this.racers[i].finished = false;
        this.syncRacerTransform(this.racers[i], this.raceTime);
      }
    } else {
      const aiWinner = this.racers[1];
      aiWinner.s = finishTotalS + 14;
      aiWinner.lap = this.layout.config.laps;
      aiWinner.speed = 46;
      aiWinner.isFlying = false;
      aiWinner.altitude = 0;
      aiWinner.lateral = 0;
      aiWinner.finished = true;
      aiWinner.finishTime = this.raceTime - 1.4;
      this.syncRacerTransform(aiWinner, this.raceTime);

      player.s = finishTotalS + 2;
      player.lap = this.layout.config.laps;
      player.speed = 44;
      player.isFlying = false;
      player.altitude = 0;
      player.lateral = -2.2;
      player.finished = true;
      player.finishTime = this.raceTime;
    }
    this.syncRacerTransform(player, this.raceTime);
    this.callbacks.onIntroComplete();
    this.callbacks.onCountdown('');
    this.completePlayerRace();
  }

  step(dt: number, steerInput: number, elapsed: number): void {
    if (!this.layout) return;
    const cfg = this.layout.config;
    const loopLen = cfg.length;
    const totalLaps = cfg.laps || TOTAL_LAPS;
    const finishTotalS = loopLen * totalLaps;

    // 0. Start Cinematic phase: track intro sweep -> left-to-right grid pan -> chase camera
    if (this.introActive) {
      this.introTimer += dt;
      for (const r of this.racers) {
        this.syncRacerTransform(r, elapsed);
      }
      this.updateIntroCamera(this.introTimer, elapsed);
      this.audio.updateEngine(true, 0.08, false, false);
      if (!this.introBannerHidden && this.introTimer >= 4.4) {
        this.introBannerHidden = true;
        this.callbacks.onHideTrackBanner();
      }
      if (this.introTimer >= INTRO_DURATION) {
        this.introActive = false;
        this.callbacks.onIntroComplete();
      }
      return;
    }

    // 1. Countdown phase: 3... 2... 1... GO!
    if (!this.raceStarted) {
      this.countdownTimer -= dt;
      const stepNum = Math.ceil(this.countdownTimer);
      if (stepNum !== this.lastCountdownStep && stepNum >= 1 && stepNum <= 3) {
        this.lastCountdownStep = stepNum;
        this.callbacks.onCountdown(String(stepNum));
        this.audio.playSfx('countdown_beep', 0.85);
      }
      if (this.countdownTimer <= 0) {
        this.raceStarted = true;
        this.callbacks.onCountdown(t().countdownGo);
        this.audio.playSfx('countdown_go', 0.95);
        setTimeout(() => this.callbacks.onCountdown(''), 750);
      }
      for (const r of this.racers) {
        this.syncRacerTransform(r, elapsed);
      }
      this.updateCamera(dt, elapsed);
      this.audio.updateEngine(true, 0.14, false, false);
      return;
    }

    // 1B. Finish Cinematic phase: dramatic slowdown, winner camera focus, dual-side confetti, VICTORY/DEFEAT banner
    let simDt = dt;
    if (this.finishCinematicActive) {
      this.finishCinematicTimer += dt;
      const slowT = Math.min(1, this.finishCinematicTimer / 1.4);
      const slowMo = 0.52 - 0.32 * smootherstep01(slowT);
      simDt = dt * slowMo;

      const winner = this.racers[this.winnerRacerIndex] ?? this.getPlayer();
      if (winner) {
        if (this.confettiBurstStage === 0 && this.finishCinematicTimer >= 0.05) {
          this.confettiBurstStage = 1;
          const wSample = sampleTrack(cfg, winner.s);
          this.world.spawnVictoryConfetti(winner.visual.root.position, wSample.right, cfg.roadWidth * 0.5);
          this.callbacks.onConfettiBurst();
        } else if (this.confettiBurstStage === 1 && this.finishCinematicTimer >= 0.95) {
          this.confettiBurstStage = 2;
          const wSample = sampleTrack(cfg, winner.s);
          this.world.spawnVictoryConfetti(winner.visual.root.position, wSample.right, cfg.roadWidth * 0.5);
          this.callbacks.onConfettiBurst();
        } else if (this.confettiBurstStage === 2 && this.finishCinematicTimer >= 1.95) {
          this.confettiBurstStage = 3;
          const wSample = sampleTrack(cfg, winner.s);
          this.world.spawnVictoryConfetti(winner.visual.root.position, wSample.right, cfg.roadWidth * 0.5);
          this.callbacks.onConfettiBurst();
        }
      }

      if (!this.finishBannerShown && this.finishCinematicTimer >= 0.55 && this.pendingResult) {
        this.finishBannerShown = true;
        this.callbacks.onShowFinishBanner(this.pendingResult.victory);
      }

      if (this.finishCinematicTimer >= FINISH_CINEMATIC_DURATION && this.pendingResult) {
        const finalRes = this.pendingResult;
        this.finishCinematicActive = false;
        this.pendingResult = null;
        this.callbacks.onFinish(finalRes);
      }
    }

    if (!this.raceFinished) {
      this.raceTime += simDt;
    }

    // Tick obstacle hit cooldowns & ring player cooldowns
    for (const obs of this.layout.obstacles) {
      if (obs.hitCooldown > 0) obs.hitCooldown = Math.max(0, obs.hitCooldown - simDt);
    }
    for (const ring of this.layout.rings) {
      if (ring.playerCooldown > 0) ring.playerCooldown = Math.max(0, ring.playerCooldown - simDt);
    }

    const halfW = cfg.roadWidth * 0.5;
    const playerBaseMax = 46 + (this.upgrades.speed - 1) * 4.2;

    // 2. Step each of the 5 racers
    for (const r of this.racers) {
      if (r.invulnTimer > 0) r.invulnTimer = Math.max(0, r.invulnTimer - simDt);
      if (r.boostTimer > 0) r.boostTimer = Math.max(0, r.boostTimer - simDt);

      let steer = 0;
      if (this.finishCinematicActive) {
        // Gently center karts as they dramatically decelerate
        steer = Math.max(-0.5, Math.min(0.5, -r.lateral * 0.12));
      } else if (r.isPlayer) {
        steer = this.raceFinished ? 0 : steerInput;
      } else {
        steer = this.computeAiSteer(r, simDt);
      }
      r.steerSmooth += (steer - r.steerSmooth) * Math.min(1, simDt * 10);

      // Speed acceleration & boost plates (dramatic deceleration during finish cinematic)
      const baseMax = r.isPlayer ? playerBaseMax : 44.5 * r.aiSkill;
      const boostBonus = r.boostTimer > 0 ? 22 + (r.isPlayer ? (this.upgrades.speed - 1) * 2.0 : 0) : 0;
      const flyBonus = r.isFlying ? 7.0 : 0;
      const targetSpeed = this.finishCinematicActive
        ? 2.8
        : r.finished
          ? 22
          : baseMax + boostBonus + flyBonus;
      const accelRate = this.finishCinematicActive ? dt * 2.4 : simDt * ((r.boostTimer > 0 ? 52 : 24) / 28);
      r.speed += (targetSpeed - r.speed) * Math.min(1, accelRate);

      // Forward advance along closed loop
      r.s += r.speed * simDt;

      // Lateral steering
      const steerSpeed = r.isFlying ? 16.0 : 17.5;
      r.lateral += r.steerSmooth * steerSpeed * simDt;

      const maxLat = r.isFlying ? halfW + 4.5 : halfW + 1.8;
      if (Math.abs(r.lateral) > maxLat) {
        r.lateral = Math.sign(r.lateral) * maxLat;
      }

      // ===== ROAD vs AIR SPACE FLIGHT & FALLING PHYSICS =====
      const lapS = wrapTrackS(r.s, loopLen);
      const inAirZone = isInAirZone(this.layout, lapS);
      const hasRoad = !inAirZone;
      const overRoad = hasRoad && Math.abs(r.lateral) <= halfW + 0.6;

      // Check if kart just launched off a ramp right before an air space
      let launchingIntoAir = false;
      for (const z of this.layout.airZones) {
        const distToAir = forwardTrackDelta(lapS, z.startS, loopLen);
        if (distToAir <= 22) {
          launchingIntoAir = true;
          break;
        }
      }

      if (r.isFlying) {
        if (inAirZone || launchingIntoAir) {
          // Inside an Air Space: drain flight power unless refreshed by aerial rings
          if (inAirZone) {
            r.flightPower = Math.max(0, r.flightPower - simDt);
          }
          if (r.flightPower > 0) {
            const targetAlt = 8.2;
            const lift = (targetAlt - r.altitude) * 1.55;
            r.vy += (lift - r.vy * 1.85) * simDt;
          } else {
            // Out of flight power -> descend into the sky gap!
            r.vy -= 6.8 * simDt;
            r.vy = Math.max(r.vy, -9.0);
          }
        } else {
          // Back over a road section -> smooth automatic landing glide onto the road!
          const targetAlt = -0.4;
          const pull = (targetAlt - r.altitude) * 2.1;
          r.vy += (pull - r.vy * 2.2) * simDt;
          if (r.vy > -2.5) r.vy = Math.max(-5.5, r.vy - 4.5 * simDt);
        }

        r.altitude += r.vy * simDt;

        // Touchdown back onto road surface
        if (r.altitude <= 0 && overRoad && !launchingIntoAir) {
          r.altitude = 0;
          r.vy = 0;
          r.isFlying = false;
          r.flightPower = r.maxFlightPower;
        } else if (r.altitude < -14) {
          // Fell into the sky gap -> respawn cleanly
          this.respawnRacer(r, false);
        }
      } else {
        // On road hover / edge or gap sky-fall check
        if (!overRoad) {
          r.vy -= 17 * simDt;
          r.altitude += r.vy * simDt;
          if (r.altitude < -12) {
            this.respawnRacer(r, false);
          }
        } else {
          r.altitude = 0;
          r.vy = 0;
          r.flightPower = Math.min(r.maxFlightPower, r.flightPower + simDt * 3.0);
        }
      }

      // ===== TRACK INTERACTIONS =====
      if (!this.finishCinematicActive) {
        this.checkTrackTriggers(r, lapS, loopLen);
      }

      // ===== LAP & FINISH LINE CHECK =====
      if (!r.finished) {
        if (r.s >= finishTotalS) {
          r.lap = totalLaps;
          r.finished = true;
          r.finishTime = this.raceTime;
          if (r.isPlayer && !this.raceFinished) {
            this.completePlayerRace();
          }
        } else {
          const computedLap = Math.max(1, Math.min(totalLaps, Math.floor(Math.max(0, r.s) / loopLen) + 1));
          if (computedLap > r.lap) {
            r.lap = computedLap;
            if (r.isPlayer) {
              this.audio.playSfx('ring', 0.9, 1.18);
              const label =
                r.lap === totalLaps
                  ? t().bannerFinalLap(r.lap, totalLaps)
                  : t().bannerLap(r.lap, totalLaps);
              this.callbacks.onBanner(label);
              // Respawn coins for the new lap!
              for (const c of this.layout.coins) c.collected = false;
              this.world.resetCoinsVisual();
            }
          }
        }
      }

      this.syncRacerTransform(r, elapsed);
    }

    // Update camera & engine audio
    this.updateCamera(dt, elapsed);
    const player = this.getPlayer();
    if (player) {
      const speedNorm = Math.min(1.4, player.speed / 65);
      this.audio.updateEngine(!this.raceFinished, speedNorm, player.boostTimer > 0, player.isFlying);
    }
  }

  private computeAiSteer(r: Racer, dt: number): number {
    if (!this.layout) return 0;
    const cfg = this.layout.config;
    const loopLen = cfg.length;
    const halfW = cfg.roadWidth * 0.5;
    const lapS = wrapTrackS(r.s, loopLen);

    r.aiLaneTimer -= dt;
    if (r.aiLaneTimer <= 0) {
      r.aiLaneTimer = 1.2 + Math.random() * 1.4;
      r.aiTargetLat = (Math.random() - 0.5) * (halfW * 1.25);
    }

    if (r.isFlying) {
      // 1. In air zones, seek the next aerial ring ahead
      let bestRingDist = 115;
      let targetLat: number | null = null;
      for (const ring of this.layout.rings) {
        const ds = forwardTrackDelta(lapS, ring.s, loopLen);
        if (ds > 3 && ds < bestRingDist) {
          bestRingDist = ds;
          targetLat = ring.lateral;
        }
      }
      if (targetLat !== null) {
        r.aiTargetLat = targetLat;
      }

      // 2. Dodge imminent floating obstacles
      for (const obs of this.layout.obstacles) {
        if (obs.kind !== 'floating') continue;
        const ds = forwardTrackDelta(lapS, obs.s, loopLen);
        if (ds > 3 && ds < 32 && Math.abs(obs.lateral - r.lateral) < 3.4) {
          r.aiTargetLat = obs.lateral > 0 ? obs.lateral - 5.4 : obs.lateral + 5.4;
          break;
        }
      }
    } else {
      // 1. Approaching the end of a road section -> aim cleanly for one of the 3 launch ramps!
      let aimingAtRamp = false;
      for (const z of this.layout.airZones) {
        const distToAir = forwardTrackDelta(lapS, z.startS, loopLen);
        if (distToAir > 2 && distToAir < 95) {
          const zoneRamps = this.layout.ramps.filter((rmp) => rmp.airZoneIndex === z.index);
          if (zoneRamps.length > 0) {
            // Pick preferred or closest ramp
            let chosen = zoneRamps[r.aiPreferredRamp % zoneRamps.length];
            let bestDiff = Math.abs(chosen.lateral - r.lateral);
            for (const rmp of zoneRamps) {
              const d = Math.abs(rmp.lateral - r.lateral);
              if (d < bestDiff - 2.5) {
                bestDiff = d;
                chosen = rmp;
              }
            }
            r.aiTargetLat = chosen.lateral;
            aimingAtRamp = true;
          }
          break;
        }
      }

      // 2. On road: dodge imminent standing obstacles (unless right on ramp lips)
      if (!aimingAtRamp) {
        for (const obs of this.layout.obstacles) {
          if (obs.kind !== 'standing') continue;
          const ds = forwardTrackDelta(lapS, obs.s, loopLen);
          if (ds > 4 && ds < 30 && Math.abs(obs.lateral - r.lateral) < 3.4) {
            r.aiTargetLat = obs.lateral > 0 ? obs.lateral - 5.2 : obs.lateral + 5.2;
            break;
          }
        }
      }
    }

    r.aiTargetLat = Math.max(-halfW * 0.82, Math.min(halfW * 0.82, r.aiTargetLat));
    const diff = r.aiTargetLat - r.lateral;
    return Math.max(-1, Math.min(1, diff * 0.32));
  }

  private checkTrackTriggers(r: Racer, lapS: number, loopLen: number): void {
    if (!this.layout) return;

    // 1. Speeding plates & 3 Edge Launch Ramps (when on road)
    if (!r.isFlying && r.altitude <= 1.2) {
      for (const b of this.layout.boosts) {
        if (
          Math.abs(signedTrackDelta(lapS, b.s, loopLen)) < b.length * 0.55 &&
          Math.abs(r.lateral - b.lateral) < b.width * 0.65
        ) {
          if (r.boostTimer < 2.0) {
            r.boostTimer = 2.6;
            if (r.isPlayer) {
              this.audio.playSfx('boost', 0.9);
              this.callbacks.onBanner(t().bannerBoost);
            }
          }
        }
      }

      // 2. Three Edge Ramps -> launch into the Air Space!
      for (const ramp of this.layout.ramps) {
        if (
          Math.abs(signedTrackDelta(lapS, ramp.s, loopLen)) < ramp.length * 0.55 &&
          Math.abs(r.lateral - ramp.lateral) < ramp.width * 0.65
        ) {
          r.isFlying = true;
          r.vy = 12.2;
          r.altitude = Math.max(r.altitude, 1.5);
          // Give enough initial flight power to reach the first rings; hitting rings keeps you flying!
          const launchPower = r.isPlayer
            ? Math.min(r.maxFlightPower, 5.2 + (this.upgrades.flight - 1) * 1.0)
            : Math.min(r.maxFlightPower, 6.2);
          r.flightPower = launchPower;
          if (r.isPlayer) {
            this.audio.playSfx('boost', 0.78, 1.18);
            this.callbacks.onBanner(t().bannerLiftoff);
          }
          break;
        }
      }
    }

    // 3. Aerial Flying Rings (exclusively in Air Zones) -> restore flight power & speed burst
    if (r.isFlying || r.altitude > 2.5) {
      for (const ring of this.layout.rings) {
        if (
          Math.abs(signedTrackDelta(lapS, ring.s, loopLen)) < 4.2 &&
          Math.abs(r.lateral - ring.lateral) < ring.radius &&
          Math.abs(r.altitude - ring.altitude) < ring.radius
        ) {
          if (r.isPlayer && ring.playerCooldown <= 0) {
            ring.playerCooldown = 2.5;
            r.flightPower = Math.min(r.maxFlightPower, r.flightPower + 4.8);
            r.vy = Math.max(r.vy, 3.2);
            r.boostTimer = Math.max(r.boostTimer, 1.6);
            this.audio.playSfx('ring', 0.9);
            this.callbacks.onBanner(t().bannerFlightPower);
            const sample = sampleTrack(this.layout.config, ring.s);
            const pos = sample.pos.clone().addScaledVector(sample.right, ring.lateral);
            pos.y += ring.altitude;
            this.world.spawnSparks(pos, 0x2cf4ff, 26);
          } else if (!r.isPlayer) {
            r.flightPower = Math.min(r.maxFlightPower, r.flightPower + 5.0);
          }
        }
      }
    }

    // 4. Collectible Coins (player only)
    if (r.isPlayer) {
      for (let i = 0; i < this.layout.coins.length; i++) {
        const c = this.layout.coins[i];
        if (c.collected) continue;
        if (
          Math.abs(signedTrackDelta(lapS, c.s, loopLen)) < 3.0 &&
          Math.abs(r.lateral - c.lateral) < 2.6 &&
          Math.abs(r.altitude - c.altitude) < 3.4
        ) {
          c.collected = true;
          this.coinsCollected++;
          const mesh = this.world.coinMeshes[i];
          if (mesh) mesh.visible = false;
          this.audio.playSfx('coin', 0.75);
        }
      }
    }

    // 5. Obstacle Collisions (standing on road & floating in air)
    if (r.invulnTimer <= 0) {
      for (const obs of this.layout.obstacles) {
        if (obs.hitCooldown > 0) continue;
        if (
          Math.abs(signedTrackDelta(lapS, obs.s, loopLen)) < 2.6 &&
          Math.abs(r.lateral - obs.lateral) < obs.radius + 1.15 &&
          Math.abs(r.altitude - obs.altitude) < 2.4
        ) {
          obs.hitCooldown = 0.9;
          this.applyKartDamage(r, 34);
          break;
        }
      }
    }
  }

  private applyKartDamage(r: Racer, amount: number): void {
    r.integrity = Math.max(0, r.integrity - amount);
    r.damageCount++;
    r.speed *= 0.62;
    r.invulnTimer = 1.1;

    // Detach one visual kart part as flying debris
    for (let i = 0; i < r.visual.detachables.length; i++) {
      if (!r.visual.detachedMask[i]) {
        r.visual.detachedMask[i] = true;
        const part = r.visual.detachables[i];
        this.world.spawnDetachedPart(part);
        part.visible = false;
        break;
      }
    }

    this.world.spawnSparks(r.visual.root.position, 0xff5522, 28);

    if (r.isPlayer) {
      this.audio.playSfx('crash', 0.95);
      if (navigator.vibrate) navigator.vibrate(25);
    }

    if (r.integrity <= 0) {
      this.respawnRacer(r, true);
    } else if (r.isPlayer) {
      this.callbacks.onBanner(t().bannerDamage);
    }
  }

  private respawnRacer(r: Racer, fromBreakdown: boolean): void {
    if (!this.layout) return;
    const loopLen = this.layout.config.length;
    const finishTotalS = this.getTotalRaceLength();

    // Respawn near current progress (5m behind a nearby opponent on same stretch, never skipping laps)
    let refS = Math.max(0, r.s - 14);
    const nearbyOpps = this.racers
      .filter((o) => o.index !== r.index && Math.abs(o.s - r.s) < 45)
      .map((o) => o.s)
      .sort((a, b) => a - b);

    if (nearbyOpps.length > 0) {
      const ahead = nearbyOpps.find((os) => os >= r.s - 2);
      const targetOpp = ahead ?? nearbyOpps[Math.floor(nearbyOpps.length / 2)];
      refS = Math.max(0, Math.min(finishTotalS - 30, targetOpp - 5.0));
    }

    const lapS = wrapTrackS(refS, loopLen);
    const airZone = getAirZoneAt(this.layout, lapS);

    r.s = refS;
    r.vy = 0;
    r.flightPower = r.maxFlightPower;
    r.integrity = r.maxIntegrity;
    r.invulnTimer = 2.2;

    if (airZone) {
      // Respawn cleanly IN FLIGHT aligned with the next ring in this air zone!
      let targetLat = 0;
      let bestDist = 9999;
      for (const ring of this.layout.rings) {
        if (ring.airZoneIndex !== airZone.index) continue;
        const ds = forwardTrackDelta(lapS, ring.s, loopLen);
        if (ds < bestDist) {
          bestDist = ds;
          targetLat = ring.lateral;
        }
      }
      r.isFlying = true;
      r.altitude = 8.2;
      r.lateral = targetLat;
      r.speed = 38;
    } else {
      // Respawn cleanly ON ROAD
      r.isFlying = false;
      r.altitude = 0;
      r.lateral = 0;
      r.speed = 28;
    }

    // Reattach all kart parts on fresh respawn
    for (let i = 0; i < r.visual.detachables.length; i++) {
      r.visual.detachedMask[i] = false;
      r.visual.detachables[i].visible = true;
    }

    if (r.isPlayer) {
      this.audio.playSfx('respawn', 0.9);
      this.callbacks.onBanner(fromBreakdown ? t().bannerWrecked : t().bannerRespawn);
    }
  }

  private getWinningRacer(): Racer {
    const player = this.getPlayer()!;
    let winner = player;
    for (const r of this.racers) {
      if (r.index === winner.index) continue;
      if (r.finished && !winner.finished) {
        winner = r;
      } else if (r.finished && winner.finished) {
        if (r.finishTime < winner.finishTime) winner = r;
      } else if (!r.finished && !winner.finished && r.s > winner.s) {
        winner = r;
      }
    }
    return winner;
  }

  private completePlayerRace(): void {
    if (!this.layout) return;
    this.raceFinished = true;
    const player = this.getPlayer()!;
    const place = this.getPlayerPlace();
    const victory = place === 1;
    const placeBonus = Math.max(0, (6 - place) * 250);
    const coinScore = this.coinsCollected * 35;
    const damagePenalty = player.damageCount * 40;
    const totalScore = Math.max(100, placeBonus + coinScore + (victory ? 500 : 0) - damagePenalty);

    const winner = victory ? player : this.getWinningRacer();
    this.winnerRacerIndex = winner.index;

    const result: RaceResult = {
      trackId: this.layout.config.id,
      place,
      victory,
      coinsCollected: this.coinsCollected + (victory ? 30 : 10),
      damageCount: player.damageCount,
      totalScore,
      raceTimeSec: this.raceTime,
    };

    this.pendingResult = result;
    this.finishCinematicActive = true;
    this.finishCinematicTimer = 0;
    this.finishBannerShown = false;
    this.confettiBurstStage = 0;

    this.audio.playSfx(victory ? 'victory' : 'defeat', 0.95);
    this.callbacks.onFinishCinematicStart(result);
  }

  private syncRacerTransform(r: Racer, elapsed: number): void {
    if (!this.layout) return;
    const sample = sampleTrack(this.layout.config, r.s);
    const hoverBob = Math.sin(elapsed * 5.2 + r.index * 1.3) * (r.isFlying ? 0.25 : 0.08);
    const pos = sample.pos.clone().addScaledVector(sample.right, r.lateral);
    pos.y += r.altitude + 0.12 + hoverBob;

    r.visual.root.position.copy(pos);
    const lookTarget = pos.clone().add(sample.tangent);
    r.visual.root.lookAt(lookTarget);

    // Banking roll on steering + pitch on flight climb/descent
    const targetRoll = -r.steerSmooth * (r.isFlying ? 0.45 : 0.24);
    const targetPitch = r.isFlying ? Math.max(-0.28, Math.min(0.32, r.vy * 0.032)) : 0;
    r.visual.bodyTilt.rotation.z = targetRoll;
    r.visual.bodyTilt.rotation.x = targetPitch;

    // Invulnerability blink (stay visible 75% of frames so kart remains readable)
    r.visual.root.visible = r.invulnTimer <= 0 || Math.floor(elapsed * 16) % 4 !== 0;

    // Dynamic twin jet thruster flames
    const flameScale =
      0.5 + (r.speed / 55) * 0.85 + (r.boostTimer > 0 ? 0.95 : 0) + Math.sin(elapsed * 40 + r.index) * 0.12;
    const fCol = r.boostTimer > 0 ? 0x2cf4ff : r.isFlying ? 0xff3ca6 : 0xff7b2e;
    r.visual.flameLeft.scale.set(1, 1, flameScale);
    r.visual.flameRight.scale.set(1, 1, flameScale);
    (r.visual.flameLeft.material as THREE.MeshBasicMaterial).color.setHex(fCol);
    (r.visual.flameRight.material as THREE.MeshBasicMaterial).color.setHex(fCol);
  }

  private updateCamera(dt: number, elapsed: number): void {
    if (!this.layout) return;
    const player = this.getPlayer();
    if (!player) return;

    if (this.finishCinematicActive || this.raceFinished) {
      const winner = this.racers[this.winnerRacerIndex] ?? player;
      const wSample = sampleTrack(this.layout.config, winner.s);
      const wPos = winner.visual.root.position;

      // Turn camera smoothly to frame the winning kart from a heroic front-three-quarter angle
      const orbitT = smootherstep01(Math.min(1, this.finishCinematicTimer / 3.6));
      const orbitAngle = 0.62 - 1.15 * orbitT;
      const radius = 8.4;
      const desiredPos = wPos
        .clone()
        .addScaledVector(wSample.tangent, Math.cos(orbitAngle) * radius)
        .addScaledVector(wSample.right, Math.sin(orbitAngle) * radius)
        .add(new THREE.Vector3(0, 2.35, 0));

      const desiredLook = wPos.clone().add(new THREE.Vector3(0, 1.05, 0));
      const smooth = 1 - Math.exp(-dt * 4.8);
      this.camPos.lerp(desiredPos, smooth);
      this.camLook.lerp(desiredLook, smooth);

      const targetFov = 54;
      if (Math.abs(this.world.camera.fov - targetFov) > 0.05) {
        this.world.camera.fov += (targetFov - this.world.camera.fov) * Math.min(1, dt * 4);
        this.world.camera.updateProjectionMatrix();
      }

      this.world.camera.position.copy(this.camPos);
      this.world.camera.lookAt(this.camLook);

      this.world.sunLight.position.set(
        wPos.x + this.world.sunLightOffset.x,
        wPos.y + this.world.sunLightOffset.y,
        wPos.z + this.world.sunLightOffset.z,
      );
      this.world.sunLight.target.position.copy(wPos);
      this.world.sunLight.target.updateMatrixWorld();
      this.world.updateEffects(dt, elapsed);
      return;
    }

    const sample = sampleTrack(this.layout.config, player.s);
    const playerPos = player.visual.root.position;
    const distBack = player.boostTimer > 0 ? 11.4 : player.isFlying ? 11.0 : 9.6;
    const heightUp = player.isFlying ? 4.4 : 4.1;

    const desiredPos = playerPos
      .clone()
      .addScaledVector(sample.tangent, -distBack)
      .add(new THREE.Vector3(0, heightUp, 0));

    const desiredLook = playerPos
      .clone()
      .addScaledVector(sample.tangent, 18)
      .add(new THREE.Vector3(0, player.isFlying ? 0.8 : 1.4, 0));

    const smooth = 1 - Math.exp(-dt * 8.5);
    this.camPos.lerp(desiredPos, smooth);
    this.camLook.lerp(desiredLook, smooth);

    const targetFov = player.boostTimer > 0 ? 74 : player.isFlying ? 68 : 62;
    if (Math.abs(this.world.camera.fov - targetFov) > 0.05) {
      this.world.camera.fov += (targetFov - this.world.camera.fov) * Math.min(1, dt * 6);
      this.world.camera.updateProjectionMatrix();
    }

    this.world.camera.position.copy(this.camPos);
    this.world.camera.lookAt(this.camLook);

    // Keep shadow directional light centered around player for crisp shadows
    this.world.sunLight.position.set(
      playerPos.x + this.world.sunLightOffset.x,
      playerPos.y + this.world.sunLightOffset.y,
      playerPos.z + this.world.sunLightOffset.z,
    );
    this.world.sunLight.target.position.copy(playerPos);
    this.world.sunLight.target.updateMatrixWorld();

    this.world.updateEffects(dt, elapsed);
  }
}
