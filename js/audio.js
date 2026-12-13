// GOGO GUNSHOT — Procedural WebAudio Tactical FPS Sound Engine

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.muted = false;
    this.started = false;
  }

  init() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.34;
      this.master.connect(this.ctx.destination);

      // Pre-generate 1.5s white noise buffer for ballistic transients & explosions
      const len = Math.floor(this.ctx.sampleRate * 1.5);
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      this.started = true;
    } catch {
      // Audio unavailable
    }
  }

  _ensureReady() {
    if (this.muted) return false;
    if (!this.started) this.init();
    if (!this.ctx || !this.master) return false;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  playGunshot(style = 'rifle') {
    if (!this._ensureReady()) return;
    try {
      const now = this.ctx.currentTime;

      if (style === 'shotgun') {
        // Heavy 12-Gauge Sub-Bass Boom + Wide Supersonic Blast
        const sub = this.ctx.createOscillator();
        const subG = this.ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(145, now);
        sub.frequency.exponentialRampToValueAtTime(32, now + 0.24);
        subG.gain.setValueAtTime(0.75, now);
        subG.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
        sub.connect(subG);
        subG.connect(this.master);
        sub.start(now);
        sub.stop(now + 0.27);

        if (this.noiseBuf) {
          const nSrc = this.ctx.createBufferSource();
          nSrc.buffer = this.noiseBuf;
          const lp = this.ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(3400, now);
          lp.frequency.exponentialRampToValueAtTime(420, now + 0.28);
          const nG = this.ctx.createGain();
          nG.gain.setValueAtTime(0.68, now);
          nG.gain.exponentialRampToValueAtTime(0.001, now + 0.30);
          nSrc.connect(lp);
          lp.connect(nG);
          nG.connect(this.master);
          nSrc.start(now);
          nSrc.stop(now + 0.32);
        }
      } else if (style === 'railgun') {
        // Electromagnetic Hyper-Velocity Rail Crack + Sci-Fi Harmonic Sweep
        const rail = this.ctx.createOscillator();
        const railG = this.ctx.createGain();
        rail.type = 'sawtooth';
        rail.frequency.setValueAtTime(920, now);
        rail.frequency.exponentialRampToValueAtTime(68, now + 0.20);
        railG.gain.setValueAtTime(0.45, now);
        railG.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        rail.connect(railG);
        railG.connect(this.master);
        rail.start(now);
        rail.stop(now + 0.23);

        const ping = this.ctx.createOscillator();
        const pingG = this.ctx.createGain();
        ping.type = 'sine';
        ping.frequency.setValueAtTime(2450, now);
        ping.frequency.exponentialRampToValueAtTime(1180, now + 0.14);
        pingG.gain.setValueAtTime(0.24, now);
        pingG.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        ping.connect(pingG);
        pingG.connect(this.master);
        ping.start(now);
        ping.stop(now + 0.17);

        if (this.noiseBuf) {
          const nSrc = this.ctx.createBufferSource();
          nSrc.buffer = this.noiseBuf;
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = 2100;
          bp.Q.value = 1.4;
          const nG = this.ctx.createGain();
          nG.gain.setValueAtTime(0.48, now);
          nG.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
          nSrc.connect(bp);
          bp.connect(nG);
          nG.connect(this.master);
          nSrc.start(now);
          nSrc.stop(now + 0.18);
        }
      } else {
        // Crisp Tactical Assault Carbine Punch + Mechanical Bolt Snap
        const punch = this.ctx.createOscillator();
        const punchG = this.ctx.createGain();
        punch.type = 'triangle';
        punch.frequency.setValueAtTime(185, now);
        punch.frequency.exponentialRampToValueAtTime(46, now + 0.11);
        punchG.gain.setValueAtTime(0.58, now);
        punchG.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        punch.connect(punchG);
        punchG.connect(this.master);
        punch.start(now);
        punch.stop(now + 0.13);

        if (this.noiseBuf) {
          const nSrc = this.ctx.createBufferSource();
          nSrc.buffer = this.noiseBuf;
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(1850, now);
          bp.frequency.exponentialRampToValueAtTime(650, now + 0.13);
          bp.Q.value = 0.9;
          const nG = this.ctx.createGain();
          nG.gain.setValueAtTime(0.52, now);
          nG.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
          nSrc.connect(bp);
          bp.connect(nG);
          nG.connect(this.master);
          nSrc.start(now);
          nSrc.stop(now + 0.15);
        }
      }
    } catch {}
  }

  playHitmarker(isCritical = false) {
    if (!this._ensureReady()) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = isCritical ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(isCritical ? 1680 : 1120, now);
      osc.frequency.exponentialRampToValueAtTime(isCritical ? 2420 : 760, now + 0.055);
      g.gain.setValueAtTime(isCritical ? 0.30 : 0.20, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.07);
    } catch {}
  }

  playEnemyExplosion(isBoss = false) {
    if (!this._ensureReady()) return;
    try {
      const now = this.ctx.currentTime;
      const dur = isBoss ? 0.55 : 0.32;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(isBoss ? 95 : 125, now);
      osc.frequency.exponentialRampToValueAtTime(24, now + dur);
      g.gain.setValueAtTime(isBoss ? 0.58 : 0.38, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + dur + 0.02);

      if (this.noiseBuf) {
        const nSrc = this.ctx.createBufferSource();
        nSrc.buffer = this.noiseBuf;
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(1400, now);
        lp.frequency.exponentialRampToValueAtTime(180, now + dur);
        const nG = this.ctx.createGain();
        nG.gain.setValueAtTime(0.45, now);
        nG.gain.exponentialRampToValueAtTime(0.001, now + dur);
        nSrc.connect(lp);
        lp.connect(nG);
        nG.connect(this.master);
        nSrc.start(now);
        nSrc.stop(now + dur + 0.03);
      }
    } catch {}
  }

  playReload() {
    if (!this._ensureReady()) return;
    try {
      const now = this.ctx.currentTime;
      // Mag out click + Mag in lock
      [
        { t: 0.0, f1: 520, f2: 320 },
        { t: 0.38, f1: 420, f2: 780 },
        { t: 0.72, f1: 880, f2: 1240 }
      ].forEach(step => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(step.f1, now + step.t);
        osc.frequency.exponentialRampToValueAtTime(step.f2, now + step.t + 0.06);
        g.gain.setValueAtTime(0.18, now + step.t);
        g.gain.exponentialRampToValueAtTime(0.001, now + step.t + 0.07);
        osc.connect(g);
        g.connect(this.master);
        osc.start(now + step.t);
        osc.stop(now + step.t + 0.08);
      });
    } catch {}
  }

  playEmptyClick() {
    if (!this._ensureReady()) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(920, now);
      g.gain.setValueAtTime(0.12, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.035);
    } catch {}
  }

  playDamageHit() {
    if (!this._ensureReady()) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(135, now);
      osc.frequency.exponentialRampToValueAtTime(36, now + 0.16);
      g.gain.setValueAtTime(0.38, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.19);
    } catch {}
  }

  waveClearChime() {
    if (!this._ensureReady()) return;
    try {
      const now = this.ctx.currentTime;
      [587.33, 783.99, 1046.5, 1318.5].forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.06);
        g.gain.setValueAtTime(0.18, now + idx * 0.06);
        g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.24);
        osc.connect(g);
        g.connect(this.master);
        osc.start(now + idx * 0.06);
        osc.stop(now + idx * 0.06 + 0.26);
      });
    } catch {}
  }

  pickupChime() {
    if (!this._ensureReady()) return;
    try {
      const now = this.ctx.currentTime;
      [740, 1108].forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.05);
        g.gain.setValueAtTime(0.16, now + idx * 0.05);
        g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.05 + 0.16);
        osc.connect(g);
        g.connect(this.master);
        osc.start(now + idx * 0.05);
        osc.stop(now + idx * 0.05 + 0.18);
      });
    } catch {}
  }

  beep(freq, dur = 0.15) {
    if (!this._ensureReady()) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch {}
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.34, this.ctx.currentTime, 0.04);
    }
    return this.muted;
  }
}
