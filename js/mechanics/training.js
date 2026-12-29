(function (global) {
  "use strict";

  const TaxiRush = (global.TaxiRush = global.TaxiRush || {});

  const DEFAULT_STEPS = Object.freeze([
    {
      id: "MOVE",
      title: "Step 1 · Practice Taxi Control",
      instruction: "Steer across lanes using WASD / Arrows or move your Mouse.",
      accent: "#38bdf8",
    },
    {
      id: "ACTION",
      title: "Step 2 · Quick Lane & Horn",
      instruction: "Press Q/E to swap lanes, Space/H (or Right-Click) to Honk, or click a Coin.",
      accent: "#facc15",
    },
    {
      id: "PICKUP",
      title: "Step 3 · Pick Up a Passenger",
      instruction: "Drive into the glowing YELLOW PICKUP bay (or click it to auto-steer).",
      accent: "#facc15",
    },
    {
      id: "DROPOFF",
      title: "Step 4 · Deliver Before the Timer",
      instruction: "Follow the green arrow into the GREEN DROP bay for a speed bonus!",
      accent: "#4ade80",
    },
    {
      id: "FINISH",
      title: "Step 5 · Finish the Training Route",
      instruction: "Great driving! Complete the remaining deliveries to clear Level 1.",
      accent: "#4ade80",
    },
  ]);

  /**
   * Reusable non-blocking guided training system.
   * Activates automatically for levels marked `isTraining: true`.
   */
  class TrainingGuide {
    constructor(steps) {
      this.steps = steps || DEFAULT_STEPS;
      this.active = false;
      this.dismissed = false;
      this.stepIndex = 0;
      this.distanceMoved = 0;
      this.actionDone = false;
      this.lastX = 0;
      this.lastY = 0;
      this.flashTimer = 0;
      this.completedBannerTimer = 0;
      this.roadDecalY = 260;
      this.roadDecalVisible = false;
    }

    reset(level, startX, startY) {
      this.active = Boolean(level && level.isTraining);
      this.dismissed = false;
      this.stepIndex = 0;
      this.distanceMoved = 0;
      this.actionDone = false;
      this.lastX = typeof startX === "number" ? startX : 400;
      this.lastY = typeof startY === "number" ? startY : 400;
      this.flashTimer = 0;
      this.completedBannerTimer = 0;
      this.roadDecalY = 300;
      this.roadDecalVisible = this.active;
    }

    toggleVisible() {
      if (!this.active) return false;
      this.dismissed = !this.dismissed;
      return !this.dismissed;
    }

    getCurrentStep() {
      if (!this.active) return null;
      return this.steps[Math.min(this.stepIndex, this.steps.length - 1)];
    }

    getProgressText() {
      return `${Math.min(this.stepIndex + 1, this.steps.length)} / ${this.steps.length}`;
    }

    notifyAction() {
      if (!this.active) return false;
      this.actionDone = true;
      if (this.stepIndex === 1) {
        this._advance();
        return true;
      }
      return false;
    }

    notifyPickup() {
      if (!this.active) return false;
      // Jump straight to DROPOFF step if player picks up early
      if (this.stepIndex < 3) {
        this.stepIndex = 3;
        this.flashTimer = 1.0;
        this.completedBannerTimer = 1.2;
        return true;
      }
      return false;
    }

    notifyDropoff(faresCompleted, targetFares) {
      if (!this.active) return false;
      if (faresCompleted < targetFares && this.stepIndex < 4) {
        this.stepIndex = 4;
        this.flashTimer = 1.0;
        this.completedBannerTimer = 1.2;
        return true;
      }
      return false;
    }

    update(dt, player, fares, engine, worldSpeed) {
      if (!this.active) return;

      if (this.flashTimer > 0) this.flashTimer = Math.max(0, this.flashTimer - dt);
      if (this.completedBannerTimer > 0) this.completedBannerTimer = Math.max(0, this.completedBannerTimer - dt);

      if (this.roadDecalVisible) {
        this.roadDecalY += worldSpeed * dt;
        if (this.roadDecalY > 560) {
          this.roadDecalVisible = false;
        }
      }

      // Accumulate movement distance for Step 1
      const moved = Math.hypot(player.x - this.lastX, player.y - this.lastY);
      this.lastX = player.x;
      this.lastY = player.y;
      this.distanceMoved += moved;

      if (this.stepIndex === 0 && this.distanceMoved >= 85) {
        this._advance();
      } else if (this.stepIndex === 1 && this.actionDone) {
        this._advance();
      } else if (this.stepIndex === 2 && fares && fares.hasPassenger) {
        this._advance();
      } else if (this.stepIndex === 3 && engine && engine.faresCompleted >= 1) {
        this._advance();
      }
    }

    getDynamicInstruction(engine) {
      const step = this.getCurrentStep();
      if (!step) return "";
      if (step.id === "FINISH" && engine) {
        const remaining = Math.max(0, engine.level.targetFares - engine.faresCompleted);
        return remaining === 1
          ? "Almost done! 1 last passenger delivery to clear City Training."
          : `Great driving! ${remaining} deliveries left to clear City Training.`;
      }
      return step.instruction;
    }

    _advance() {
      if (this.stepIndex < this.steps.length - 1) {
        this.stepIndex += 1;
        this.flashTimer = 1.0;
        this.completedBannerTimer = 1.2;
      }
    }
  }

  TaxiRush.TrainingGuide = TrainingGuide;
})(window);
