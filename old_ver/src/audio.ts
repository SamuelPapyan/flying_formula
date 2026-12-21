import { createAudio } from '@pillowfort/web-kit/audio';
import type { SettingsData } from './types';

export type SfxName =
  | 'countdown_beep'
  | 'countdown_go'
  | 'boost'
  | 'ring'
  | 'coin'
  | 'crash'
  | 'respawn'
  | 'victory'
  | 'defeat'
  | 'click'
  | 'upgrade';

export class GameAudio {
  private mgr = createAudio({
    bgmVolume: 0.45,
    sfxVolume: 0.75,
    muteStorageKey: 'flying_formula_mute',
  });
  private loaded = false;
  private bgmPlaying = false;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;

  async init(settings: SettingsData): Promise<void> {
    this.applySettings(settings);
    if (this.loaded) return;
    await this.mgr.load({
      bgm: 'assets/audio/bgm_race.mp3',
      countdown_beep: 'assets/audio/countdown_beep.wav',
      countdown_go: 'assets/audio/countdown_go.wav',
      boost: 'assets/audio/boost.wav',
      ring: 'assets/audio/ring.wav',
      coin: 'assets/audio/coin.wav',
      crash: 'assets/audio/crash.wav',
      respawn: 'assets/audio/respawn.wav',
      victory: 'assets/audio/victory.wav',
      defeat: 'assets/audio/defeat.wav',
      click: 'assets/audio/click.wav',
      upgrade: 'assets/audio/upgrade.wav',
    });
    this.loaded = true;
  }

  unlock(): void {
    this.mgr.unlock();
    this.ensureEngineSynth();
    if (!this.bgmPlaying && this.loaded) {
      this.startBgm();
    }
  }

  startBgm(): void {
    if (!this.loaded) return;
    this.mgr.playBgm('bgm', { loop: true, fadeMs: 400 });
    this.bgmPlaying = true;
  }

  playSfx(name: SfxName, volume = 0.85, rate = 1.0): void {
    if (!this.loaded) return;
    this.mgr.playSfx(name, { volume, rate, jitter: 0.04, minGapMs: 45 });
  }

  applySettings(settings: SettingsData): void {
    this.mgr.setBgmVolume(settings.bgmVolume);
    this.mgr.setSfxVolume(settings.sfxVolume);
    this.mgr.setMuted(settings.muted);
  }

  private ensureEngineSynth(): void {
    const ctx = this.mgr.context;
    const sfxGain = this.mgr.sfxGain;
    if (!ctx || !sfxGain || this.engineOsc) return;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 65;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 220;

    const gain = ctx.createGain();
    gain.gain.value = 0.0;

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(sfxGain);
    osc.start();

    this.engineOsc = osc;
    this.engineFilter = filter;
    this.engineGain = gain;
  }

  updateEngine(active: boolean, speedNorm: number, boosted: boolean, flying: boolean): void {
    if (!this.engineOsc || !this.engineGain || !this.engineFilter || !this.mgr.context) return;
    const now = this.mgr.context.currentTime;
    if (!active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }
    const baseFreq = 58 + speedNorm * 110 + (boosted ? 45 : 0) + (flying ? 26 : 0);
    const cutoff = 180 + speedNorm * 520 + (boosted ? 400 : 0);
    const vol = 0.055 + speedNorm * 0.065 + (boosted ? 0.04 : 0);
    this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.06);
    this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.06);
    this.engineGain.gain.setTargetAtTime(vol, now, 0.08);
  }
}
