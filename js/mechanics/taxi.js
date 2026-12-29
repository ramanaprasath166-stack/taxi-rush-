(function (global) {
  "use strict";

  const TaxiRush = (global.TaxiRush = global.TaxiRush || {});

  /**
   * Reusable taxi driving & condition mechanic.
   * Manages integrity/hull pips, speed modifiers (boost, dash, slow, oil slip),
   * invulnerability blink, horn/dash cooldowns, tilt, and virtual speedometer.
   */
  class TaxiController {
    constructor(config) {
      this.config = config || TaxiRush.CONFIG.PLAYER;
      this.reset(400);
    }

    reset(startX) {
      this.integrity = this.config.MAX_INTEGRITY;
      this.maxIntegrity = this.config.MAX_INTEGRITY;
      this.status = "NORMAL"; // NORMAL | BOOSTED | DASHING | SLOWED | SLIPPING | DAMAGED | DISABLED
      this.boostTimer = 0;
      this.dashTimer = 0;
      this.dashCooldown = 0;
      this.hornCooldown = 0;
      this.slowTimer = 0;
      this.oilTimer = 0;
      this.invulnTimer = 0;
      this.tilt = 0;
      this.prevX = typeof startX === "number" ? startX : 400;
      this.slipPhase = 0;
      this.speedKmh = 60;
      this.exhaustTimer = 0;
      this.rainTimer = 0;
      this.resourceReserve = 30;
    }

    isBoosted() {
      return this.boostTimer > 0 || this.dashTimer > 0;
    }

    getWorldSpeedFactor() {
      if (this.isBoosted()) return 1.42;
      if (this.slowTimer > 0) return 0.62;
      if (this.oilTimer > 0) return 0.88;
      if (this.rainTimer > 0) return 0.92;
      return 1.0;
    }

    getHandlingSpeed() {
      if (this.isBoosted()) return this.config.SPEED * 1.32;
      if (this.slowTimer > 0) return this.config.SPEED * 0.72;
      if (this.oilTimer > 0) return this.config.SPEED * 0.92;
      if (this.rainTimer > 0) return this.config.SPEED * 0.86;
      return this.config.SPEED;
    }

    update(dt, player, baseScrollSpeed) {
      if (this.boostTimer > 0) this.boostTimer = Math.max(0, this.boostTimer - dt);
      if (this.dashTimer > 0) this.dashTimer = Math.max(0, this.dashTimer - dt);
      if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
      if (this.hornCooldown > 0) this.hornCooldown = Math.max(0, this.hornCooldown - dt);
      if (this.slowTimer > 0) this.slowTimer = Math.max(0, this.slowTimer - dt);
      if (this.oilTimer > 0) this.oilTimer = Math.max(0, this.oilTimer - dt);
      if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      if (this.rainTimer > 0) this.rainTimer = Math.max(0, this.rainTimer - dt);

      this.status = this._computeStatus();
      player.speed = this.getHandlingSpeed();

      // Oil slick lateral wobble drift
      if (this.oilTimer > 0) {
        this.slipPhase += dt * 16;
        player.vx += Math.sin(this.slipPhase) * 320 * dt;
      }

      // Compute smooth visual tilt from actual horizontal motion
      const dx = player.x - this.prevX;
      this.prevX = player.x;
      const oilWobble = this.oilTimer > 0 ? Math.sin(this.slipPhase) * 0.14 : 0;
      const targetTilt = Math.max(-0.26, Math.min(0.26, dx * 0.04 + oilWobble));
      this.tilt += (targetTilt - this.tilt) * Math.min(1, dt * 14);

      // Virtual speedometer readout (km/h) scaled cleanly from level scroll speed
      const factor = this.getWorldSpeedFactor();
      const targetKmh = Math.round((baseScrollSpeed * factor) / 3.1);
      this.speedKmh += (targetKmh - this.speedKmh) * Math.min(1, dt * 6);
    }

    shouldEmitExhaust(dt) {
      this.exhaustTimer -= dt;
      if (this.exhaustTimer <= 0) {
        this.exhaustTimer = this.isBoosted() ? 0.025 : 0.09;
        return true;
      }
      return false;
    }

    applyBoost(duration) {
      this.boostTimer = Math.max(this.boostTimer, duration);
      this.slowTimer = 0;
    }

    applySlow(duration) {
      this.slowTimer = Math.max(this.slowTimer, duration);
    }

    applyOilSlip(duration) {
      this.oilTimer = Math.max(this.oilTimer, duration || this.config.OIL_SLIP_DURATION);
    }

    applyRainSlip(duration) {
      this.rainTimer = Math.max(this.rainTimer, duration || 1.25);
    }

    _computeStatus() {
      if (this.integrity <= 0) return "DISABLED";
      if (this.invulnTimer > 0.45) return "DAMAGED";
      if (this.dashTimer > 0) return "DASHING";
      if (this.boostTimer > 0) return "BOOSTED";
      if (this.oilTimer > 0) return "SLIPPING";
      if (this.slowTimer > 0) return "SLOWED";
      if (this.rainTimer > 0) return "RAIN";
      return "NORMAL";
    }

    getStatusLabel() {
      const map = {
        NORMAL: "OK",
        BOOSTED: "BOOST",
        DASHING: "DASH",
        SLOWED: "SLOW",
        SLIPPING: "OIL!",
        DAMAGED: "HIT!",
        RAIN: "WET",
        DISABLED: "DOWN",
      };
      return map[this.status] || "OK";
    }

    repair(amount) {
      if (this.integrity <= 0 || this.integrity >= this.maxIntegrity) {
        return false;
      }
      const before = this.integrity;
      this.integrity = Math.min(this.maxIntegrity, this.integrity + (amount || 1));
      return this.integrity > before;
    }

    canTakeDamage() {
      return this.integrity > 0 && this.invulnTimer <= 0;
    }

    applyCollisionDamage(amount, pushDir, player, bounds, separation) {
      if (!this.canTakeDamage()) {
        return { damaged: false, destroyed: false };
      }

      const dmg = typeof amount === "number" ? amount : 1;
      this.integrity = Math.max(0, this.integrity - dmg);
      this.invulnTimer = 0.95;
      this.slowTimer = Math.max(this.slowTimer, 0.65);
      this.status = this.integrity <= 0 ? "DISABLED" : "DAMAGED";

      // Apply exact MTV sprite separation if available, else horizontal nudge
      if (bounds) {
        const halfW = player.width / 2;
        const halfH = player.height / 2;
        const minX = bounds.left + 12 + halfW;
        const maxX = bounds.right - 12 - halfW;
        const minY = halfH + 24;
        const maxY = bounds.canvasHeight - halfH - 18;

        if (separation && (separation.dx !== 0 || separation.dy !== 0)) {
          const pushX = separation.dx !== 0 ? separation.dx + Math.sign(separation.dx) * 8 : pushDir * 10;
          const pushY = separation.dy !== 0 ? separation.dy + Math.sign(separation.dy) * 4 : 0;
          player.x = Math.max(minX, Math.min(maxX, player.x + pushX));
          player.y = Math.max(minY, Math.min(maxY, player.y + pushY));
        } else {
          player.x = Math.max(minX, Math.min(maxX, player.x + pushDir * 24));
        }
      }

      return {
        damaged: true,
        destroyed: this.integrity <= 0,
      };
    }

    tryTriggerHorn() {
      if (this.status === "DISABLED" || this.hornCooldown > 0) return false;
      this.hornCooldown = this.config.HORN_COOLDOWN;
      return true;
    }

    tryTriggerDash() {
      if (this.status === "DISABLED" || this.dashCooldown > 0) return false;
      this.dashCooldown = this.config.DASH_COOLDOWN;
      this.dashTimer = this.config.DASH_DURATION;
      this.slowTimer = 0;
      this.status = "DASHING";
      return true;
    }

    getHornCharge() {
      return 1 - Math.min(1, this.hornCooldown / this.config.HORN_COOLDOWN);
    }

    getDashCharge() {
      return 1 - Math.min(1, this.dashCooldown / this.config.DASH_COOLDOWN);
    }
  }

  TaxiRush.TaxiController = TaxiController;
})(window);
