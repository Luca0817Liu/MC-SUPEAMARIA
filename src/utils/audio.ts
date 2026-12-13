/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// A fully native 8-bit Sound Synthesizer using Web Audio API.
// Eliminates external asset loading risks and delivers authentic arcade SFX and music.
type TrackName = '1-1' | '1-2' | '1-3' | '1-4' | '1-5' | '1-6' | '1-7' | '1-8' | 'ENDLESS' | 'GAMEOVER' | 'VICTORY';
type WaveType = 'square' | 'triangle' | 'sine' | 'sawtooth';

export type SFXName =
  | 'JUMP' | 'DOUBLE_JUMP' | 'STOMP' | 'BLOCK_HIT' | 'BLOCK_BREAK' | 'COIN' | 'SPAWN'
  | 'POWER_UP' | 'FIREBALL' | 'DAMAGE' | 'DEATH' | 'WIN' | 'EXPLODE' | 'BOSS_HIT'
  | 'CLICK' | 'COMBO' | 'CHECKPOINT' | 'SECRET' | 'RANK';

class SoundManager {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;
  private musicSources: { oscs: OscillatorNode[]; gain: GainNode }[] = [];
  private currentTrack: string | null = null;
  private sequencerTimer: number | null = null;
  private sequencerStep = 0;
  private leadTimer: number | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxVolume = 0.7;
  private musicVolume = 0.45;
  private _currentTrackDef: TrackDef | null = null;
  private _mutedMusicWhilePlaying = false;

  constructor() {
    // Initialized lazily to comply with browser autoplay policies.
  }

  private initContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = this.sfxVolume;
        this.sfxGain.connect(this.ctx.destination);
        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = this.musicVolume;
        this.musicGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  toggleMute(): boolean {
    this.isMuted = !this.isMuted;
    if (this.isMuted) {
      this.stopMusic();
    } else {
      this.resumeMusicForCurrentState();
    }
    return this.isMuted;
  }

  getMutedState(): boolean {
    return this.isMuted;
  }

  /** Set the SFX bus volume (0..1). */
  setSfxVolume(v: number) {
    this.sfxVolume = Math.max(0, Math.min(1, v));
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.02);
    }
  }

  getSfxVolume(): number {
    return this.sfxVolume;
  }

  /** Set the music bus volume (0..1). */
  setMusicVolume(v: number) {
    this.musicVolume = Math.max(0, Math.min(1, v));
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(this.musicVolume, this.ctx.currentTime, 0.02);
    }
  }

  getMusicVolume(): number {
    return this.musicVolume;
  }

  // Plays a simple retro sound effect based on type
  playSFX(type: SFXName) {
    this.initContext();
    if (!this.ctx || this.isMuted) return;
    const ctx = this.ctx;
    const dest = this.sfxGain ?? ctx.destination;
    const t = ctx.currentTime;

    switch (type) {
      case 'CLICK': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(dest);
        osc.type = 'sine';
        osc.frequency.setValueAtTime(600, t);
        osc.frequency.exponentialRampToValueAtTime(300, t + 0.03);
        gain.gain.setValueAtTime(0.04, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
        osc.start(t);
        osc.stop(t + 0.04);
        break;
      }
      case 'JUMP': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(dest);
        osc.type = 'square';
        osc.frequency.setValueAtTime(150, t);
        osc.frequency.exponentialRampToValueAtTime(700, t + 0.16);
        gain.gain.setValueAtTime(0.12, t);
        gain.gain.exponentialRampToValueAtTime(0.01, t + 0.16);
        osc.start(t);
        osc.stop(t + 0.18);
        break;
      }
      case 'DOUBLE_JUMP': {
        // Distinct higher-pitched double jump: two quick chirps.
        [520, 880].forEach((f, i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.connect(gain);
          gain.connect(dest);
          osc.type = 'square';
          const st = t + i * 0.06;
          osc.frequency.setValueAtTime(f, st);
          osc.frequency.exponentialRampToValueAtTime(f * 1.6, st + 0.09);
          gain.gain.setValueAtTime(0.1, st);
          gain.gain.exponentialRampToValueAtTime(0.01, st + 0.1);
          osc.start(st);
          osc.stop(st + 0.11);
        });
        break;
      }
      case 'STOMP': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(dest);
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(120, t);
        osc.frequency.linearRampToValueAtTime(30, t + 0.12);
        gain.gain.setValueAtTime(0.3, t);
        gain.gain.exponentialRampToValueAtTime(0.01, t + 0.12);
        osc.start(t);
        osc.stop(t + 0.13);
        break;
      }
      case 'BLOCK_HIT': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(dest);
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(260, t);
        osc.frequency.setValueAtTime(130, t + 0.05);
        gain.gain.setValueAtTime(0.2, t);
        gain.gain.exponentialRampToValueAtTime(0.01, t + 0.12);
        osc.start(t);
        osc.stop(t + 0.12);
        break;
      }
      case 'BLOCK_BREAK': {
        // Fast white noise burst for block explosion
        try {
          const bufferSize = ctx.sampleRate * 0.15;
          const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
          const data = buffer.getChannelData(0);
          for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
          const noise = ctx.createBufferSource();
          noise.buffer = buffer;
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(450, t);
          const gain = ctx.createGain();
          gain.gain.setValueAtTime(0.2, t);
          gain.gain.exponentialRampToValueAtTime(0.01, t + 0.15);
          noise.connect(filter);
          filter.connect(gain);
          gain.connect(dest);
          noise.start(t);
          noise.stop(t + 0.16);
        } catch (e) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.connect(gain);
          gain.connect(dest);
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(90, t);
          gain.gain.setValueAtTime(0.2, t);
          gain.gain.exponentialRampToValueAtTime(0.01, t + 0.15);
          osc.start(t);
          osc.stop(t + 0.16);
        }
        break;
      }
      case 'COIN': {
        const osc1 = ctx.createOscillator();
        const gain = ctx.createGain();
        osc1.connect(gain);
        gain.connect(dest);
        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(987.77, t);
        osc1.frequency.setValueAtTime(1318.51, t + 0.08);
        gain.gain.setValueAtTime(0.12, t);
        gain.gain.setValueAtTime(0.12, t + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.01, t + 0.35);
        osc1.start(t);
        osc1.stop(t + 0.35);
        break;
      }
      case 'SPAWN': {
        const notes = [330, 392, 659, 523, 587, 784];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.connect(gain);
          gain.connect(dest);
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, t + idx * 0.05);
          gain.gain.setValueAtTime(0.0, t);
          gain.gain.setValueAtTime(0.12, t + idx * 0.05);
          gain.gain.exponentialRampToValueAtTime(0.01, t + idx * 0.05 + 0.15);
          osc.start(t + idx * 0.05);
          osc.stop(t + idx * 0.05 + 0.15);
        });
        break;
      }
      case 'POWER_UP': {
        const notes = [261.63, 329.63, 392.00, 523.25, 659.25, 783.99, 1046.50];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.connect(gain);
          gain.connect(dest);
          osc.type = 'square';
          osc.frequency.setValueAtTime(freq, t + idx * 0.06);
          gain.gain.setValueAtTime(0.0, t);
          gain.gain.setValueAtTime(0.1, t + idx * 0.06);
          gain.gain.exponentialRampToValueAtTime(0.01, t + idx * 0.06 + 0.12);
          osc.start(t + idx * 0.06);
          osc.stop(t + idx * 0.06 + 0.12);
        });
        break;
      }
      case 'FIREBALL': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(dest);
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(400, t);
        osc.frequency.exponentialRampToValueAtTime(100, t + 0.12);
        gain.gain.setValueAtTime(0.14, t);
        gain.gain.exponentialRampToValueAtTime(0.01, t + 0.12);
        osc.start(t);
        osc.stop(t + 0.13);
        break;
      }
      case 'DAMAGE': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(dest);
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(320, t);
        osc.frequency.linearRampToValueAtTime(80, t + 0.25);
        gain.gain.setValueAtTime(0.15, t);
        gain.gain.exponentialRampToValueAtTime(0.01, t + 0.25);
        osc.start(t);
        osc.stop(t + 0.26);
        break;
      }
      case 'EXPLODE': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(dest);
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(110, t);
        osc.frequency.exponentialRampToValueAtTime(20, t + 0.35);
        gain.gain.setValueAtTime(0.25, t);
        gain.gain.exponentialRampToValueAtTime(0.01, t + 0.36);
        osc.start(t);
        osc.stop(t + 0.37);
        break;
      }
      case 'BOSS_HIT': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(dest);
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(90, t);
        osc.frequency.setValueAtTime(180, t + 0.06);
        osc.frequency.setValueAtTime(60, t + 0.12);
        gain.gain.setValueAtTime(0.2, t);
        gain.gain.setValueAtTime(0.2, t + 0.06);
        gain.gain.exponentialRampToValueAtTime(0.01, t + 0.25);
        osc.start(t);
        osc.stop(t + 0.26);
        break;
      }
      case 'DEATH': {
        const notes = [400, 360, 320, 240, 180, 120, 40];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.connect(gain);
          gain.connect(dest);
          osc.type = 'square';
          osc.frequency.setValueAtTime(freq, t + idx * 0.08);
          gain.gain.setValueAtTime(0.0, t);
          gain.gain.setValueAtTime(0.12, t + idx * 0.08);
          gain.gain.exponentialRampToValueAtTime(0.01, t + idx * 0.08 + 0.2);
          osc.start(t + idx * 0.08);
          osc.stop(t + idx * 0.08 + 0.22);
        });
        break;
      }
      case 'COMBO': {
        // Rising arpeggio whose pitch scales with the combo tier.
        const base = 523.25 * Math.pow(1.122, Math.min(8, (this as any).comboTier ?? 1));
        [0, 1, 2].forEach((i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.connect(gain);
          gain.connect(dest);
          osc.type = 'square';
          const st = t + i * 0.045;
          osc.frequency.setValueAtTime(base * (1 + i * 0.25), st);
          gain.gain.setValueAtTime(0.09, st);
          gain.gain.exponentialRampToValueAtTime(0.01, st + 0.08);
          osc.start(st);
          osc.stop(st + 0.09);
        });
        break;
      }
      case 'CHECKPOINT': {
        const notes = [523.25, 659.25, 783.99, 1046.50];
        notes.forEach((f, i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.connect(gain);
          gain.connect(dest);
          osc.type = 'triangle';
          const st = t + i * 0.07;
          osc.frequency.setValueAtTime(f, st);
          gain.gain.setValueAtTime(0.11, st);
          gain.gain.exponentialRampToValueAtTime(0.01, st + 0.14);
          osc.start(st);
          osc.stop(st + 0.15);
        });
        break;
      }
      case 'SECRET': {
        const notes = [659.25, 783.99, 987.77, 1318.51, 1567.98];
        notes.forEach((f, i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.connect(gain);
          gain.connect(dest);
          osc.type = 'square';
          const st = t + i * 0.075;
          osc.frequency.setValueAtTime(f, st);
          gain.gain.setValueAtTime(0.1, st);
          gain.gain.exponentialRampToValueAtTime(0.01, st + 0.16);
          osc.start(st);
          osc.stop(st + 0.17);
        });
        break;
      }
      case 'RANK': {
        const notes = [392, 523.25, 659.25, 783.99, 1046.50];
        notes.forEach((f, i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.connect(gain);
          gain.connect(dest);
          osc.type = 'square';
          const st = t + i * 0.09;
          osc.frequency.setValueAtTime(f, st);
          gain.gain.setValueAtTime(0.12, st);
          gain.gain.exponentialRampToValueAtTime(0.01, st + 0.2);
          osc.start(st);
          osc.stop(st + 0.21);
        });
        break;
      }
      case 'WIN': {
        const fanNotes = [
          { f: 261.63, d: 0.12, del: 0.00 },
          { f: 329.63, d: 0.12, del: 0.12 },
          { f: 392.00, d: 0.12, del: 0.24 },
          { f: 523.25, d: 0.12, del: 0.36 },
          { f: 659.25, d: 0.12, del: 0.48 },
          { f: 783.99, d: 0.25, del: 0.60 },
          { f: 783.99, d: 0.12, del: 0.85 },
          { f: 1046.50, d: 0.50, del: 1.00 }
        ];
        fanNotes.forEach((n) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.connect(gain);
          gain.connect(dest);
          osc.type = 'square';
          osc.frequency.setValueAtTime(n.f, t + n.del);
          gain.gain.setValueAtTime(0.0, t + n.del);
          gain.gain.setValueAtTime(0.12, t + n.del);
          gain.gain.exponentialRampToValueAtTime(0.005, t + n.del + n.d);
          osc.start(t + n.del);
          osc.stop(t + n.del + n.d + 0.02);
        });
        break;
      }
    }
  }

  /** Set the combo tier used by the COMBO sfx pitch. */
  setComboTier(tier: number) {
    (this as any).comboTier = tier;
  }

  // ---------------------------------------------------------------------------
  // Music: dual-track (bass + lead) sequencer
  // ---------------------------------------------------------------------------

  startMusic(trackName: TrackName) {
    this.initContext();
    if (!this.ctx) return;

    if (this.currentTrack === trackName && this.musicSources.length > 0) {
      return; // already playing
    }

    this.stopMusic();
    this.currentTrack = trackName;

    if (this.isMuted) return;

    const def = TRACKS[trackName];
    if (!def) return;
    this._currentTrackDef = def;
    this._playTrack(def);
  }

  /** Play a variant of the current track (used for the star power-up). */
  startMusicVariant(trackName: TrackName, variant: 'STAR') {
    this.initContext();
    if (!this.ctx) return;
    const base = TRACKS[trackName];
    if (!base) return;
    this.stopMusic();
    this.currentTrack = trackName;
    if (this.isMuted) return;
    const def: TrackDef = {
      ...base,
      lead: base.lead.map((n) => (n > 0 ? n * 1.1892 : n)), // ~major third up
      tempo: Math.max(60, Math.round(base.tempo * 1.25)),
      wave: 'square',
      leadVolume: 0.06
    };
    this._currentTrackDef = def;
    this._playTrack(def);
  }

  /** Restart the currently selected track (used to leave the star variant). */
  restartCurrentTrack() {
    const t = this.currentTrack as TrackName | null;
    if (!t) return;
    this.currentTrack = null;
    this.startMusic(t);
  }

  private _playTrack(def: TrackDef) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const dest = this.musicGain ?? ctx.destination;
    const stepDur = 60 / def.tempo / 2; // eighth-note interval
    let step = 0;
    this.sequencerStep = 0;

    const playStep = () => {
      if (this.isMuted || !this.ctx) return;
      const t = this.ctx.currentTime;
      const bassIdx = step % def.bass.length;
      const leadIdx = step % def.lead.length;
      const bassNote = def.bass[bassIdx];
      const leadNote = def.lead[leadIdx];

      if (bassNote > 0) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.connect(g);
        g.connect(dest);
        osc.type = def.bassWave;
        osc.frequency.setValueAtTime(bassNote, t);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(def.bassVolume, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 0.9);
        try {
          osc.start(t);
          osc.stop(t + stepDur);
          this.musicSources.push({ oscs: [osc], gain: g });
        } catch (e) {}
      }

      if (leadNote > 0) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.connect(g);
        g.connect(dest);
        osc.type = def.wave;
        osc.frequency.setValueAtTime(leadNote, t);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(def.leadVolume, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 0.85);
        try {
          osc.start(t);
          osc.stop(t + stepDur);
          this.musicSources.push({ oscs: [osc], gain: g });
        } catch (e) {}
      }

      // Keep the source list small so it does not grow without bound.
      while (this.musicSources.length > 48) this.musicSources.shift();

      step = (step + 1) % Math.max(def.bass.length, def.lead.length);
      this.sequencerStep = step;
    };

    playStep();
    this.sequencerTimer = window.setInterval(playStep, stepDur * 1000);
  }

  resumeMusicForCurrentState() {
    if (this.currentTrack) {
      const lastTrack = this.currentTrack;
      this.currentTrack = null;
      this.startMusic(lastTrack as TrackName);
    }
  }

  stopMusic() {
    if (this.sequencerTimer) {
      clearInterval(this.sequencerTimer);
      this.sequencerTimer = null;
    }
    if (this.leadTimer) {
      clearInterval(this.leadTimer);
      this.leadTimer = null;
    }
    this.musicSources.forEach((source) => {
      try {
        source.oscs.forEach((osc) => osc.stop());
      } catch (e) {}
    });
    this.musicSources = [];
    this._currentTrackDef = null;
  }
}

interface TrackDef {
  /** Bass line (one note per eighth step). 0 = rest. */
  bass: number[];
  /** Lead melody (one note per eighth step). 0 = rest. */
  lead: number[];
  tempo: number;
  wave: WaveType;
  bassWave: WaveType;
  bassVolume: number;
  leadVolume: number;
}

const TRACKS: Record<TrackName, TrackDef> = {
  '1-1': {
    bass: [131, 0, 196, 0, 262, 0, 196, 0, 175, 0, 220, 0, 262, 0, 196, 0],
    lead: [523, 659, 784, 1047, 784, 1047, 0, 0, 659, 659, 659, 0, 523, 659, 784, 0],
    tempo: 140, wave: 'square', bassWave: 'triangle', bassVolume: 0.07, leadVolume: 0.045
  },
  '1-2': {
    bass: [98, 98, 0, 110, 98, 0, 130, 0, 147, 147, 130, 110, 98, 0, 82, 98],
    lead: [196, 0, 262, 0, 196, 0, 330, 0, 392, 0, 330, 0, 262, 0, 196, 0],
    tempo: 115, wave: 'triangle', bassWave: 'square', bassVolume: 0.07, leadVolume: 0.04
  },
  '1-3': {
    bass: [196, 0, 262, 0, 330, 0, 262, 0, 220, 0, 294, 0, 330, 0, 294, 0],
    lead: [784, 880, 1047, 1175, 1319, 0, 1047, 1319, 698, 784, 880, 1047, 1175, 0, 880, 1175],
    tempo: 130, wave: 'sine', bassWave: 'triangle', bassVolume: 0.06, leadVolume: 0.05
  },
  '1-4': {
    bass: [147, 147, 0, 165, 147, 0, 147, 0, 139, 147, 139, 116, 110, 116, 130, 0],
    lead: [294, 0, 330, 0, 294, 0, 277, 0, 330, 349, 330, 0, 277, 0, 233, 0],
    tempo: 155, wave: 'sawtooth', bassWave: 'square', bassVolume: 0.06, leadVolume: 0.04
  },
  '1-5': {
    bass: [175, 0, 220, 0, 262, 0, 220, 0, 196, 0, 247, 0, 294, 0, 247, 0],
    lead: [523, 587, 698, 0, 784, 698, 587, 0, 494, 587, 698, 0, 784, 0, 698, 587],
    tempo: 132, wave: 'square', bassWave: 'triangle', bassVolume: 0.07, leadVolume: 0.045
  },
  '1-6': {
    bass: [147, 0, 165, 0, 196, 0, 165, 0, 139, 0, 165, 0, 196, 0, 175, 0],
    lead: [349, 440, 523, 587, 698, 0, 587, 698, 330, 392, 440, 523, 587, 0, 523, 587],
    tempo: 112, wave: 'sine', bassWave: 'sine', bassVolume: 0.07, leadVolume: 0.05
  },
  '1-7': {
    bass: [165, 165, 0, 185, 165, 0, 220, 0, 196, 196, 0, 175, 165, 0, 147, 165],
    lead: [392, 0, 440, 0, 523, 0, 440, 0, 494, 0, 523, 0, 440, 0, 392, 0],
    tempo: 124, wave: 'triangle', bassWave: 'triangle', bassVolume: 0.07, leadVolume: 0.045
  },
  '1-8': {
    bass: [110, 0, 110, 0, 116, 0, 110, 0, 98, 0, 110, 0, 116, 0, 130, 116],
    lead: [330, 0, 277, 0, 330, 392, 0, 330, 0, 262, 0, 294, 0, 330, 0, 0],
    tempo: 150, wave: 'sawtooth', bassWave: 'sawtooth', bassVolume: 0.06, leadVolume: 0.045
  },
  // A dedicated, calm-but-driving track for endless mode. It deliberately avoids
  // the harsh sawtooth + square combination and the fast tempo of the boss cue
  // (1-4) it previously reused, so a long run stays pleasant to listen to.
  'ENDLESS': {
    bass: [131, 0, 196, 0, 262, 0, 196, 0, 175, 0, 220, 0, 262, 0, 196, 0],
    lead: [523, 0, 659, 0, 784, 0, 659, 0, 587, 0, 698, 0, 784, 0, 659, 0],
    tempo: 118, wave: 'triangle', bassWave: 'triangle', bassVolume: 0.06, leadVolume: 0.04
  },
  'GAMEOVER': {
    bass: [196, 0, 0, 0, 156, 0, 0, 0, 131, 0, 0, 0, 110, 0, 0, 0],
    lead: [392, 0, 349, 0, 311, 0, 262, 0, 233, 0, 196, 0, 155, 0, 131, 0],
    tempo: 60, wave: 'triangle', bassWave: 'triangle', bassVolume: 0.07, leadVolume: 0.05
  },
  'VICTORY': {
    bass: [262, 0, 330, 0, 392, 0, 523, 0, 392, 0, 440, 0, 523, 0, 587, 0],
    lead: [523, 659, 784, 1047, 659, 784, 0, 0, 698, 880, 1047, 1175, 698, 880, 1047, 0],
    tempo: 75, wave: 'sine', bassWave: 'triangle', bassVolume: 0.06, leadVolume: 0.05
  }
};

export const audio = new SoundManager();
