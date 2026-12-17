/**
 * Zero-dependency Web Audio API Procedural Sound Synthesizer for Soldier Tower.
 */
(function () {
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.lastShotTs = 0;
    }

    ensureContext() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    }

    tone(freq, dur, type = "sine", vol = 0.08, slideTo = null, delay = 0) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + dur);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    playBuild() {
      this.tone(180, 0.09, "triangle", 0.11, 290);
      this.tone(360, 0.1, "sine", 0.08, 480, 0.05);
    }

    playUpgrade() {
      this.tone(440, 0.1, "triangle", 0.09, null, 0.0);
      this.tone(554, 0.1, "triangle", 0.09, null, 0.07);
      this.tone(659, 0.16, "triangle", 0.1, null, 0.14);
    }

    playSell() {
      this.tone(720, 0.08, "sine", 0.08, 920, 0);
      this.tone(920, 0.11, "sine", 0.07, 1180, 0.05);
    }

    playShot(style, isCrit = false) {
      const now = performance.now();
      if (now - this.lastShotTs < 48) return;
      this.lastShotTs = now;
      if (style === "cannon") {
        // Punchy sub-bass artillery boom!
        this.tone(135, 0.16, "sawtooth", 0.085, 36);
        this.tone(72, 0.19, "sine", 0.09, 28, 0.01);
      } else if (style === "slash") {
        // Sharp metallic katana slash shing!
        this.tone(1180, 0.09, "sawtooth", 0.045, 340);
        this.tone(2100, 0.06, "triangle", 0.03, 760, 0.015);
      } else if (style === "ki") {
        // Deep cosmic energy blast!
        this.tone(240, 0.18, "sawtooth", 0.07, 68);
        this.tone(620, 0.14, "sine", 0.055, 190, 0.02);
      } else if (style === "lightning") {
        // Electric thunder snap!
        this.tone(920, 0.08, "sawtooth", 0.05, 220);
        this.tone(1600, 0.05, "square", 0.03, 480, 0.02);
      } else if (style === "beam") {
        // Sci-fi plasma railgun zap!
        this.tone(780, 0.11, "sawtooth", 0.05, 180);
      } else if (style === "frost") {
        // Crystalline shatter chime!
        this.tone(1050, 0.09, "sine", 0.045, 620);
        this.tone(1520, 0.07, "triangle", 0.03, 980, 0.02);
      } else if (style === "fire") {
        this.tone(210, 0.13, "sawtooth", 0.055, 75);
      } else {
        // Crisp rifle / arrow snap!
        this.tone(540, 0.055, "triangle", 0.04, 190);
      }
      if (isCrit) {
        // Extra crisp impact accent on Critical Strike!
        this.tone(880, 0.08, "triangle", 0.055, 1320, 0.01);
      }
    }

    playFirstClear() {
      // Iconic war-horn chime when someone triggers next wave!
      this.tone(392, 0.14, "sawtooth", 0.07, null, 0.0);
      this.tone(523, 0.14, "sawtooth", 0.07, null, 0.11);
      this.tone(659, 0.28, "triangle", 0.09, null, 0.22);
    }

    playBoss() {
      this.tone(95, 0.35, "sawtooth", 0.11, 60, 0);
      this.tone(110, 0.45, "sawtooth", 0.1, 55, 0.22);
    }

    playLeak() {
      this.tone(180, 0.18, "sawtooth", 0.11, 85);
    }

    playVictory() {
      const notes = [523, 659, 784, 1046];
      notes.forEach((n, i) => this.tone(n, 0.28, "triangle", 0.1, null, i * 0.12));
    }
  }

  window.SoundEngine = new SoundEngine();
})();
