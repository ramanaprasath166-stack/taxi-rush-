(function (global) {
  "use strict";

  const TaxiRush = (global.TaxiRush = global.TaxiRush || {});
  const MELODY = Object.freeze([0, 3, 5, 7, 5, 3, 2, 5, 0, 3, 7, 10, 7, 5, 3, 2]);
  const LEVEL_ROOTS = Object.freeze([0, 2, 5, 7, 9]);
  const EFFECTS = Object.freeze({
    pickup: [660, 880, "sine"],
    dropoff: [523, 784, "triangle"],
    coin: [988, 1318, "sine"],
    fuel: [440, 660, "triangle"],
    boost: [330, 880, "sawtooth"],
    crash: [180, 65, "sawtooth"],
    nearMiss: [740, 1040, "sine"],
    gate: [587, 1046, "triangle"],
    gateMiss: [300, 150, "square"],
    warning: [440, 330, "square"],
    horn: [220, 196, "square"],
    victory: [523, 659, "triangle"],
  });

  class AudioManager {
    constructor(settings) {
      const options = settings || {};
      this.musicVolume = clampVolume(options.musicVolume);
      this.effectsVolume = clampVolume(options.effectsVolume);
      this.context = null;
      this.musicTimer = null;
      this.musicStep = 0;
      this.levelId = 1;
      this.warnedUnavailable = false;
    }

    isUnlocked() {
      return Boolean(this.context);
    }

    unlock() {
      if (!this.context) {
        const Context = global.AudioContext || global.webkitAudioContext;
        if (!Context) {
          if (!this.warnedUnavailable) {
            console.warn("Web Audio is unavailable; game audio is disabled.");
            this.warnedUnavailable = true;
          }
          return false;
        }
        this.context = new Context();
      }

      if (this.context.state === "suspended") {
        this.context.resume().catch((error) => {
          console.warn("Unable to start game audio.", error);
        });
      }
      return true;
    }

    setMusicVolume(value) {
      this.musicVolume = clampVolume(value);
    }

    setEffectsVolume(value) {
      this.effectsVolume = clampVolume(value);
    }

    startMusic(levelId) {
      this.levelId = Math.max(1, Math.min(5, Math.floor(levelId || 1)));
      if (!this.unlock()) return;
      if (this.musicTimer !== null) global.clearInterval(this.musicTimer);
      this.musicStep = 0;
      this._playMusicStep();
      this.musicTimer = global.setInterval(() => this._playMusicStep(), 300);
    }

    stopMusic() {
      if (this.musicTimer !== null) {
        global.clearInterval(this.musicTimer);
        this.musicTimer = null;
      }
    }

    playEffect(name) {
      const notes = EFFECTS[name];
      if (!notes || this.effectsVolume <= 0 || !this.unlock()) return;

      const start = this.context.currentTime;
      this._tone(notes[0], start, 0.12, notes[2], this.effectsVolume * 0.16);
      this._tone(notes[1], start + 0.09, name === "crash" ? 0.24 : 0.18, notes[2], this.effectsVolume * 0.13);
    }

    _playMusicStep() {
      if (!this.context || this.musicVolume <= 0 || this.context.state !== "running") return;
      const now = this.context.currentTime;
      const root = LEVEL_ROOTS[this.levelId - 1] || 0;
      const note = MELODY[this.musicStep % MELODY.length];
      const scale = [0, 2, 4, 7, 9];
      const semitone = root + scale[note % scale.length] + (note >= 7 ? 12 : 0);
      const frequency = 110 * Math.pow(2, semitone / 12);
      this._tone(frequency, now, 0.24, "triangle", this.musicVolume * 0.055);

      if (this.musicStep % 4 === 0) {
        this._tone(55 * Math.pow(2, root / 12), now, 0.32, "sine", this.musicVolume * 0.11);
      }
      this.musicStep += 1;
    }

    _tone(frequency, start, duration, type, volume) {
      if (!this.context || volume <= 0) return;
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, start);
      if (type === "sawtooth" || type === "square") {
        oscillator.frequency.exponentialRampToValueAtTime(Math.max(45, frequency * 0.55), start + duration);
      }
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(volume, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(gain);
      gain.connect(this.context.destination);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.02);
    }
  }

  function clampVolume(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return 0;
    return Math.max(0, Math.min(1, number));
  }

  TaxiRush.AudioManager = AudioManager;
})(window);
