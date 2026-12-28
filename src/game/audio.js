// Procedural WebAudio sound design — every sound is synthesized at runtime.
// No audio files to download, works offline, and keeps the build tiny.

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.sfxBus = null;
    this.musicBus = null;
    this.ambBus = null;
    this.noiseBuffer = null;
    this.volumes = { master: 0.8, sfx: 0.9, music: 0.45 };
    this.musicMode = 'off';
    this.musicEnergy = 0.25;
    this._musicTimer = null;
    this._nextNoteTime = 0;
    this._step = 0;
    this._birdTimer = 0;
    this._ambienceStarted = false;
    this._stepAlt = 0;
    this._lastShot = 0;
    this.enabled = true;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch {
      return;
    }
    const ctx = this.ctx;
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 22;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    comp.release.value = 0.18;
    this.master.connect(comp);
    comp.connect(ctx.destination);

    this.sfxBus = ctx.createGain();
    this.musicBus = ctx.createGain();
    this.ambBus = ctx.createGain();
    this.sfxBus.connect(this.master);
    this.musicBus.connect(this.master);
    this.ambBus.connect(this.master);
    this._applyVolumes();

    // reusable white-noise buffer
    const len = ctx.sampleRate * 2;
    this.noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    this._startAmbience();
    this._startMusicScheduler();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  setVolumes({ master, sfx, music }) {
    if (master !== undefined) this.volumes.master = master;
    if (sfx !== undefined) this.volumes.sfx = sfx;
    if (music !== undefined) this.volumes.music = music;
    this._applyVolumes();
  }

  _applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.volumes.master, t, 0.03);
    this.sfxBus.gain.setTargetAtTime(this.volumes.sfx, t, 0.03);
    this.musicBus.gain.setTargetAtTime(this.volumes.music * 0.55, t, 0.05);
    if (this.ambBus) this.ambBus.gain.setTargetAtTime(0.5, t, 0.1);
  }

  get now() {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  setMusicMode(mode) {
    this.musicMode = mode;
    this.musicEnergy = mode === 'boss' ? 1.0 : mode === 'combat' ? 0.82 : mode === 'menu' ? 0.42 : 0.0;
  }

  // -------------------------------------------------------------------------
  // Primitives
  // -------------------------------------------------------------------------
  _tone({ freq = 440, to = null, type = 'sine', dur = 0.15, gain = 0.2, delay = 0, attack = 0.004, dest = null, curve = 'exp' }) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (to !== null) {
      if (curve === 'exp') osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
      else osc.frequency.linearRampToValueAtTime(Math.max(20, to), t0 + dur);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(dest || this.sfxBus);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  _noise({ dur = 0.15, gain = 0.2, type = 'bandpass', freq = 1200, q = 0.8, freqTo = null, delay = 0, attack = 0.002, dest = null }) {
    if (!this.ctx || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t0);
    if (freqTo !== null) filter.frequency.exponentialRampToValueAtTime(Math.max(30, freqTo), t0 + dur);
    filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(dest || this.sfxBus);
    src.start(t0, Math.random());
    src.stop(t0 + dur + 0.05);
  }

  // -------------------------------------------------------------------------
  // UI
  // -------------------------------------------------------------------------
  uiHover() {
    this._tone({ freq: 880, to: 1100, type: 'sine', dur: 0.05, gain: 0.035 });
  }

  uiClick() {
    this._tone({ freq: 420, to: 760, type: 'triangle', dur: 0.09, gain: 0.12 });
    this._noise({ dur: 0.05, gain: 0.06, freq: 2400, q: 1.5 });
  }

  uiBack() {
    this._tone({ freq: 520, to: 300, type: 'triangle', dur: 0.1, gain: 0.1 });
  }

  // -------------------------------------------------------------------------
  // Weapons
  // -------------------------------------------------------------------------
  shoot(weaponId, ads = false) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this._lastShot < 0.025) return;
    this._lastShot = now;
    const v = ads ? 0.88 : 1.0;
    if (weaponId === 'rifle') {
      this._noise({ dur: 0.16, gain: 0.55 * v, type: 'lowpass', freq: 4200, freqTo: 320, q: 0.7 });
      this._noise({ dur: 0.06, gain: 0.34 * v, type: 'highpass', freq: 1800, q: 0.6 });
      this._tone({ freq: 165, to: 48, type: 'square', dur: 0.13, gain: 0.32 * v });
      this._tone({ freq: 92, to: 36, type: 'sine', dur: 0.2, gain: 0.42 * v });
    } else if (weaponId === 'smg') {
      this._noise({ dur: 0.09, gain: 0.42 * v, type: 'bandpass', freq: 1500, freqTo: 600, q: 0.5 });
      this._noise({ dur: 0.035, gain: 0.3 * v, type: 'highpass', freq: 3200, q: 0.6 });
      this._tone({ freq: 230, to: 90, type: 'square', dur: 0.07, gain: 0.24 * v });
      this._tone({ freq: 110, to: 55, type: 'sine', dur: 0.11, gain: 0.3 * v });
    } else {
      // shotgun: huge low boom + mechanical pump tail
      this._noise({ dur: 0.42, gain: 0.86 * v, type: 'lowpass', freq: 2600, freqTo: 140, q: 0.6 });
      this._noise({ dur: 0.14, gain: 0.5 * v, type: 'bandpass', freq: 900, freqTo: 200, q: 0.5 });
      this._tone({ freq: 120, to: 30, type: 'sine', dur: 0.36, gain: 0.62 * v });
      this._tone({ freq: 78, to: 34, type: 'square', dur: 0.2, gain: 0.26 * v });
      this._noise({ dur: 0.07, gain: 0.18, type: 'bandpass', freq: 2400, q: 2.5, delay: 0.42 });
      this._tone({ freq: 310, to: 180, type: 'square', dur: 0.045, gain: 0.1, delay: 0.42 });
      this._noise({ dur: 0.08, gain: 0.16, type: 'bandpass', freq: 1900, q: 2.2, delay: 0.58 });
      this._tone({ freq: 250, to: 150, type: 'square', dur: 0.05, gain: 0.1, delay: 0.58 });
    }
  }

  emptyClick() {
    this._tone({ freq: 620, to: 460, type: 'square', dur: 0.035, gain: 0.1 });
    this._noise({ dur: 0.03, gain: 0.08, freq: 2800, q: 2 });
  }

  reload(duration, weaponId = 'rifle') {
    if (!this.ctx) return;
    const d = duration;
    // magazine release + slide out
    this._tone({ freq: 520, to: 320, type: 'square', dur: 0.045, gain: 0.1, delay: 0.08 });
    this._noise({ dur: 0.12, gain: 0.12, type: 'bandpass', freq: 1300, q: 1.6, delay: 0.12 });
    this._noise({ dur: 0.1, gain: 0.1, type: 'bandpass', freq: 850, q: 1.6, delay: d * 0.48 });
    // magazine seated
    this._tone({ freq: 210, to: 130, type: 'square', dur: 0.06, gain: 0.16, delay: d * 0.64 });
    this._noise({ dur: 0.08, gain: 0.18, type: 'bandpass', freq: 1700, q: 1.8, delay: d * 0.64 });
    // charging handle
    this._noise({ dur: 0.07, gain: 0.16, type: 'bandpass', freq: 2100, q: 2.2, delay: d - 0.3 });
    this._tone({ freq: 340, to: 540, type: 'square', dur: 0.05, gain: 0.1, delay: d - 0.25 });
    this._noise({ dur: 0.07, gain: 0.2, type: 'bandpass', freq: 2500, q: 2.5, delay: d - 0.15 });
    this._tone({ freq: 460, to: 300, type: 'square', dur: 0.05, gain: 0.1, delay: d - 0.15 });
  }

  weaponSwitch() {
    this._noise({ dur: 0.08, gain: 0.11, type: 'bandpass', freq: 1600, q: 1.6 });
    this._tone({ freq: 330, to: 520, type: 'triangle', dur: 0.07, gain: 0.08, delay: 0.04 });
    this._noise({ dur: 0.06, gain: 0.12, type: 'bandpass', freq: 2400, q: 2, delay: 0.2 });
  }

  // -------------------------------------------------------------------------
  // Combat feedback
  // -------------------------------------------------------------------------
  hitmarker(head = false) {
    if (head) {
      this._tone({ freq: 1560, to: 2100, type: 'triangle', dur: 0.06, gain: 0.12 });
      this._tone({ freq: 2300, to: 2600, type: 'sine', dur: 0.045, gain: 0.07, delay: 0.012 });
    } else {
      this._tone({ freq: 1180, to: 900, type: 'triangle', dur: 0.045, gain: 0.09 });
    }
  }

  kill() {
    this._tone({ freq: 880, to: 1320, type: 'triangle', dur: 0.09, gain: 0.12 });
    this._tone({ freq: 1320, to: 1760, type: 'triangle', dur: 0.14, gain: 0.1, delay: 0.055 });
  }

  hurt() {
    this._noise({ dur: 0.18, gain: 0.3, type: 'lowpass', freq: 520, q: 0.6 });
    this._tone({ freq: 110, to: 55, type: 'sawtooth', dur: 0.2, gain: 0.2 });
  }

  shieldBreak() {
    this._tone({ freq: 900, to: 240, type: 'sawtooth', dur: 0.24, gain: 0.13 });
    this._noise({ dur: 0.2, gain: 0.2, type: 'highpass', freq: 2400, q: 0.8 });
  }

  jump() {
    this._tone({ freq: 190, to: 340, type: 'triangle', dur: 0.14, gain: 0.08 });
    this._noise({ dur: 0.1, gain: 0.06, type: 'bandpass', freq: 500, q: 0.8 });
  }

  land() {
    this._noise({ dur: 0.14, gain: 0.18, type: 'lowpass', freq: 380, q: 0.7 });
    this._tone({ freq: 95, to: 50, type: 'sine', dur: 0.14, gain: 0.16 });
  }

  footstep(sprinting = false) {
    if (!this.ctx) return;
    this._stepAlt = 1 - this._stepAlt;
    const f = (sprinting ? 240 : 190) + this._stepAlt * 45 + Math.random() * 25;
    this._noise({ dur: 0.085, gain: sprinting ? 0.12 : 0.075, type: 'lowpass', freq: f * 3.2, q: 1.1 });
    this._tone({ freq: f, to: f * 0.55, type: 'sine', dur: 0.07, gain: sprinting ? 0.09 : 0.05 });
    if (sprinting) this._noise({ dur: 0.06, gain: 0.045, type: 'bandpass', freq: 2600, q: 2 });
  }

  enemyShoot(type = 'grunt') {
    if (!this.ctx) return;
    if (type === 'trooper') {
      this._tone({ freq: 760, to: 180, type: 'sawtooth', dur: 0.14, gain: 0.075 });
      this._noise({ dur: 0.12, gain: 0.12, type: 'bandpass', freq: 1400, freqTo: 500, q: 0.8 });
    } else {
      this._tone({ freq: 400, to: 120, type: 'square', dur: 0.11, gain: 0.06 });
      this._noise({ dur: 0.1, gain: 0.1, type: 'bandpass', freq: 1000, freqTo: 400, q: 0.8 });
    }
  }

  plasma() {
    this._tone({ freq: 300, to: 70, type: 'sawtooth', dur: 0.34, gain: 0.16 });
    this._tone({ freq: 880, to: 220, type: 'sine', dur: 0.28, gain: 0.1 });
    this._noise({ dur: 0.22, gain: 0.12, type: 'bandpass', freq: 700, freqTo: 200, q: 1.2 });
  }

  explosion(size = 1) {
    this._noise({ dur: 0.8 * size, gain: 0.72, type: 'lowpass', freq: 1500, freqTo: 60, q: 0.6 });
    this._noise({ dur: 0.2, gain: 0.4, type: 'bandpass', freq: 2400, freqTo: 300, q: 0.5 });
    this._tone({ freq: 85, to: 26, type: 'sine', dur: 0.75 * size, gain: 0.6 });
    this._tone({ freq: 140, to: 40, type: 'sawtooth', dur: 0.28, gain: 0.18 });
  }

  enemyDeath(type = 'grunt') {
    if (type === 'boss' || type === 'heavy') {
      this._noise({ dur: 0.55, gain: 0.34, type: 'lowpass', freq: 900, freqTo: 90, q: 0.7 });
      this._tone({ freq: 150, to: 42, type: 'sawtooth', dur: 0.55, gain: 0.18 });
    } else {
      this._tone({ freq: 380, to: 140, type: 'sawtooth', dur: 0.2, gain: 0.08 });
      this._noise({ dur: 0.22, gain: 0.13, type: 'bandpass', freq: 900, freqTo: 260, q: 0.8 });
    }
  }

  spawnDrop() {
    this._tone({ freq: 980, to: 180, type: 'sine', dur: 0.42, gain: 0.1 });
    this._noise({ dur: 0.35, gain: 0.12, type: 'bandpass', freq: 600, freqTo: 2000, q: 1 });
  }

  pickup(kind = 'ammo') {
    if (kind === 'health') {
      this._tone({ freq: 660, to: 990, type: 'sine', dur: 0.14, gain: 0.12 });
      this._tone({ freq: 990, to: 1320, type: 'sine', dur: 0.16, gain: 0.1, delay: 0.09 });
    } else {
      this._tone({ freq: 520, to: 780, type: 'triangle', dur: 0.1, gain: 0.11 });
      this._tone({ freq: 780, to: 1040, type: 'triangle', dur: 0.12, gain: 0.09, delay: 0.07 });
    }
  }

  waveStart(n = 1) {
    this._tone({ freq: 220, to: 440, type: 'sawtooth', dur: 0.45, gain: 0.09 });
    this._tone({ freq: 330, to: 660, type: 'triangle', dur: 0.45, gain: 0.08, delay: 0.05 });
    this._tone({ freq: 98, to: 196, type: 'square', dur: 0.5, gain: 0.06, delay: 0.1 });
    this._noise({ dur: 0.5, gain: 0.12, type: 'bandpass', freq: 400, freqTo: 2600, q: 1.2, delay: 0.05 });
    if (n >= 5 || n === 1) this._siren(0.75);
  }

  _siren(delay = 0) {
    for (let i = 0; i < 2; i++) {
      this._tone({ freq: 520, to: 860, type: 'sawtooth', dur: 0.42, gain: 0.055, delay: delay + i * 0.6, curve: 'lin' });
      this._tone({ freq: 860, to: 520, type: 'sawtooth', dur: 0.22, gain: 0.045, delay: delay + 0.42 + i * 0.6, curve: 'lin' });
    }
  }

  waveClear() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this._tone({ freq: f, type: 'triangle', dur: 0.3, gain: 0.1, delay: i * 0.09 });
      this._tone({ freq: f / 2, type: 'sine', dur: 0.35, gain: 0.08, delay: i * 0.09 });
    });
  }

  victory() {
    const notes = [392, 523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => {
      this._tone({ freq: f, type: 'triangle', dur: 0.55, gain: 0.12, delay: i * 0.13 });
      this._tone({ freq: f * 0.5, type: 'sine', dur: 0.7, gain: 0.1, delay: i * 0.13 });
    });
    this._noise({ dur: 0.7, gain: 0.1, type: 'highpass', freq: 5000, delay: 0.5 });
  }

  defeat() {
    [392, 349.2, 293.7, 220, 164.8].forEach((f, i) => {
      this._tone({ freq: f, type: 'sawtooth', dur: 0.55, gain: 0.08, delay: i * 0.2 });
      this._tone({ freq: f * 0.5, type: 'sine', dur: 0.7, gain: 0.12, delay: i * 0.2 });
    });
  }

  bossRoar() {
    this._tone({ freq: 72, to: 40, type: 'sawtooth', dur: 0.9, gain: 0.24 });
    this._tone({ freq: 144, to: 70, type: 'square', dur: 0.8, gain: 0.1 });
    this._noise({ dur: 0.9, gain: 0.26, type: 'lowpass', freq: 700, freqTo: 140, q: 1.2 });
  }

  // -------------------------------------------------------------------------
  // Ambience & adaptive music
  // -------------------------------------------------------------------------
  _startAmbience() {
    if (!this.ctx || this._ambienceStarted) return;
    this._ambienceStarted = true;
    const ctx = this.ctx;
    // layered wind / distant surf
    const mk = (freq, q, gain, rate) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      src.playbackRate.value = rate;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = gain;
      src.connect(f);
      f.connect(g);
      g.connect(this.ambBus);
      src.start();
      // slow LFO
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.07 + Math.random() * 0.08;
      const lg = ctx.createGain();
      lg.gain.value = gain * 0.55;
      lfo.connect(lg);
      lg.connect(g.gain);
      lfo.start();
    };
    mk(380, 0.7, 0.085, 0.35);
    mk(1100, 1.4, 0.025, 0.5);
    mk(6200, 0.9, 0.014, 0.7);
  }

  tickAmbient(dt) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    this._birdTimer -= dt;
    if (this._birdTimer <= 0) {
      this._birdTimer = 3.2 + Math.random() * 5.5;
      // distant stylized bird chirps
      const base = 1900 + Math.random() * 900;
      const chirps = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < chirps; i++) {
        this._tone({ freq: base, to: base + 300 + Math.random() * 300, type: 'sine', dur: 0.07, gain: 0.022, delay: i * 0.11, curve: 'lin', dest: this.ambBus });
        this._tone({ freq: base + 240, to: base - 80, type: 'sine', dur: 0.08, gain: 0.018, delay: i * 0.11 + 0.07, curve: 'lin', dest: this.ambBus });
      }
    }
  }

  _startMusicScheduler() {
    if (!this.ctx || this._musicTimer) return;
    this._nextNoteTime = this.ctx.currentTime + 0.15;
    this._musicTimer = setInterval(() => this._scheduleMusic(), 90);
  }

  _scheduleMusic() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const spb = 60 / 108 / 4; // 16th notes at 108 BPM
    while (this._nextNoteTime < this.ctx.currentTime + 0.22) {
      const t = this._nextNoteTime;
      const step = this._step % 64; // 4 bars of 16 steps
      const energy = this.musicEnergy;
      if (energy > 0.03) this._scheduleStep(step, t, energy);
      this._nextNoteTime += spb;
      this._step++;
    }
  }

  _scheduleStep(step, t, energy) {
    const ctx = this.ctx;
    const bus = this.musicBus;
    const delay = Math.max(0, t - ctx.currentTime);
    const bar = Math.floor(step / 16);
    const s = step % 16;
    // chord progression in D minor: Dm — Bb — F — C
    const roots = [38, 38, 34, 41, 38, 38, 36, 38];
    const root = roots[bar];
    const bassPat = [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0];
    // Kick
    if (s === 0 || s === 6 || s === 8 || s === 11) {
      this._tone({ freq: 120, to: 42, type: 'sine', dur: 0.22, gain: 0.33 * energy, delay, dest: bus });
    }
    // Snare / clap on 2 & 4
    if (s === 4 || s === 12) {
      this._noise({ dur: 0.13, gain: 0.16 * energy, type: 'bandpass', freq: 1900, q: 0.9, delay, dest: bus });
      this._tone({ freq: 210, to: 150, type: 'triangle', dur: 0.09, gain: 0.1 * energy, delay, dest: bus });
    }
    // Hats
    if (s % 2 === 0 || (energy > 0.6 && s % 2 === 1)) {
      this._noise({ dur: s % 4 === 2 ? 0.07 : 0.035, gain: (s % 4 === 2 ? 0.075 : 0.04) * energy, type: 'highpass', freq: 7200, q: 0.7, delay, dest: bus });
    }
    // Bass pulse
    if (bassPat[s]) {
      const oct = s === 6 || s === 14 ? 12 : 0;
      this._tone({ freq: midi(root - 12 + oct), type: 'sawtooth', dur: 0.17, gain: 0.14 * energy, delay, dest: bus });
      this._tone({ freq: midi(root - 12 + oct), type: 'sine', dur: 0.24, gain: 0.17 * energy, delay, dest: bus });
    }
    // Pluck arp: enters with energy
    if (energy > 0.35) {
      const chord = [
        [62, 65, 69, 74],
        [62, 65, 69, 74],
        [58, 62, 65, 70],
        [60, 64, 67, 72],
        [62, 65, 69, 74],
        [62, 65, 69, 74],
        [60, 64, 67, 69],
        [62, 65, 69, 74],
      ][bar];
      const arpPat = [0, -1, 1, -1, 2, -1, 3, -1, 2, -1, 1, -1, 3, 2, 1, -1];
      const note = arpPat[s];
      if (note >= 0) {
        const f = midi(chord[note]);
        this._tone({ freq: f, type: 'triangle', dur: 0.18, gain: 0.052 * energy, delay, dest: bus });
        this._tone({ freq: f * 2, type: 'sine', dur: 0.12, gain: 0.022 * energy, delay: delay + 0.015, dest: bus });
      }
    }
    // Pad stabs at bar starts
    if (s === 0) {
      const chord = [
        [50, 57, 62],
        [50, 57, 62],
        [46, 53, 58],
        [48, 55, 60],
        [50, 57, 62],
        [50, 57, 62],
        [48, 55, 60],
        [50, 57, 62],
      ][bar];
      chord.forEach((n) => {
        this._tone({ freq: midi(n), type: 'sawtooth', dur: 1.7, gain: 0.022 * energy, delay, attack: 0.2, dest: bus });
        this._tone({ freq: midi(n), type: 'triangle', dur: 1.9, gain: 0.03 * energy, delay, attack: 0.3, dest: bus });
      });
    }
    // Boss intensity: octave siren lead every 2 bars
    if (energy > 0.9 && (bar === 3 || bar === 7) && s % 4 === 0) {
      this._tone({ freq: midi(74 + (s === 4 ? 2 : s === 8 ? 3 : s === 12 ? 0 : 0)), type: 'square', dur: 0.22, gain: 0.035, delay, dest: bus });
    }
  }
}
