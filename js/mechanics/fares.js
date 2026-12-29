(function (global) {
  "use strict";

  const TaxiRush = (global.TaxiRush = global.TaxiRush || {});

  const BAY_TRANSITIONS = Object.freeze({
    WAITING: ["ENGAGED", "EXPIRED", "COMPLETED"],
    ENGAGED: ["WAITING", "EXPIRED", "COMPLETED"],
    EXPIRED: [],
    COMPLETED: [],
  });

  /**
   * Reusable passenger pickup, delivery, archetype, combo & deadline mechanic.
   * Each waiting passenger has a pickup deadline, and each aboard passenger has
   * a delivery deadline that rewards fast deliveries with speed bonus & streaks.
   */
  class FareManager {
    constructor(fareTypes) {
      this.fareTypes = fareTypes || TaxiRush.CONFIG.FARE_TYPES;
      this.lastEvent = null;
      this.reset(TaxiRush.LEVELS[0]);
    }

    reset(level) {
      this.level = level;
      this.hasPassenger = false;
      this.passengerVariant = Math.floor(Math.random() * 4);
      this.currentArchetype = this.fareTypes.STANDARD;
      this.activeBay = null;
      this.bayPulseTimer = 0;

      // Per-fare deadline tracking
      this.fareTimer = 0;
      this.fareMaxTime = 20;

      // Performance stats
      this.streak = 0;
      this.bestStreak = 0;
      this.onTimeDeliveries = 0;
      this.missedFares = 0;
      this.lastEvent = null;

      this.spawnBay("PICKUP", -10);
    }

    _pickArchetype() {
      // Guide-friendly predictable passenger types during City Training Route
      if (this.level && this.level.isTraining) {
        return this.onTimeDeliveries === 1 ? this.fareTypes.COMMUTER : this.fareTypes.STANDARD;
      }
      const id = this.level.id;
      const roll = Math.random();
      if (roll < 0.14 + id * 0.04) return this.fareTypes.VIP;
      if (roll < 0.36 + id * 0.03) return this.fareTypes.RUSH;
      if (roll < 0.6) return this.fareTypes.COMMUTER;
      return this.fareTypes.STANDARD;
    }

    spawnBay(type, startY) {
      const prevSide = this.activeBay ? this.activeBay.side : null;
      const side =
        type === "DROPOFF" && prevSide
          ? prevSide === "left"
            ? "right"
            : "left"
          : Math.random() > 0.5
            ? "left"
            : "right";

      if (type === "PICKUP") {
        this.passengerVariant = Math.floor(Math.random() * 4);
        this.currentArchetype = this._pickArchetype();
        const baseWait = this.level.pickupDeadline || 20;
        this.fareMaxTime = Math.max(10, baseWait * this.currentArchetype.deadlineMult);
      } else {
        const baseDrop = this.level.deliveryDeadline || 18;
        this.fareMaxTime = Math.max(9, baseDrop * this.currentArchetype.deadlineMult);
      }

      this.fareTimer = this.fareMaxTime;

      this.activeBay = {
        type,
        side,
        y: typeof startY === "number" ? startY : -120,
        prevY: typeof startY === "number" ? startY : -120,
        height: 86,
        triggered: false,
        status: "WAITING", // WAITING | ENGAGED | EXPIRED | COMPLETED
        archetype: this.currentArchetype,
      };
    }

    updateAmbient(dt, speed) {
      if (!this.activeBay) return;
      this.activeBay.y += speed * dt;
      if (this.activeBay.y > 540) {
        this.activeBay.y = -110;
      }
    }

    /**
     * Updates bay motion, checks per-fare deadlines, and detects player docking.
     * Callbacks: { onPickup, onDropoff, onPickupExpired, onDeliveryExpired }
     */
    update(dt, worldSpeed, player, bounds, callbacks) {
      const cb = callbacks || {};

      if (this.bayPulseTimer > 0) {
        this.bayPulseTimer = Math.max(0, this.bayPulseTimer - dt);
      }

      if (!this.activeBay) {
        this.spawnBay(this.hasPassenger ? "DROPOFF" : "PICKUP", -120);
      }

      const bay = this.activeBay;
      bay.prevY = typeof bay.prevY === "number" ? bay.y : bay.y;
      bay.y += worldSpeed * 0.85 * dt;

      // Countdown active pickup / delivery deadline
      this.fareTimer = Math.max(0, this.fareTimer - dt);
      if (this.fareTimer <= 0) {
        TaxiRush.Collision.transitionState(bay, "EXPIRED", BAY_TRANSITIONS);
        this.missedFares += 1;
        this.streak = 0;

        if (bay.type === "PICKUP") {
          this.lastEvent = { type: "PICKUP_EXPIRED", label: "FARE MISSED" };
          this.spawnBay("PICKUP", -120);
          if (typeof cb.onPickupExpired === "function") cb.onPickupExpired();
        } else {
          this.hasPassenger = false;
          this.lastEvent = { type: "DELIVERY_EXPIRED", label: "LATE DELIVERY" };
          this.spawnBay("PICKUP", -125);
          if (typeof cb.onDeliveryExpired === "function") cb.onDeliveryExpired();
        }
        return;
      }

      // Check forgiving sprite-box vs curb-bay overlap with explicit state validation
      const bayBox = this.getBayBox(bay, bounds);
      const playerBox = TaxiRush.Collision.getSpriteBox(player, 2, 2);
      const overlapping = TaxiRush.Collision.aabbOverlap(playerBox, bayBox);
      const playerPrevBox = TaxiRush.Collision.getSpriteBox({
        x: typeof player.prevX === "number" ? player.prevX : player.x,
        y: typeof player.prevY === "number" ? player.prevY : player.y,
        width: player.width,
        height: player.height,
      }, 2, 2);
      const bayPrev = {
        ...bay,
        y: typeof bay.prevY === "number" ? bay.prevY : bay.y,
      };
      const bayPrevBox = this.getBayBox(bayPrev, bounds);
      const sweptOverlap = TaxiRush.Collision.sweptAABBOverlap(
        playerPrevBox,
        playerBox,
        bayPrevBox,
        bayBox
      );
      const usableOverlap = overlapping || sweptOverlap;
      const validType =
        (bay.type === "PICKUP" && !this.hasPassenger) ||
        (bay.type === "DROPOFF" && this.hasPassenger);

      if (usableOverlap && validType && (bay.status === "WAITING" || bay.status === "ENGAGED")) {
        TaxiRush.Collision.transitionState(bay, "ENGAGED", BAY_TRANSITIONS);
        const coverage = TaxiRush.Collision.overlapRatio(playerBox, bayBox);

        // Complete docking once at least 18% of taxi sprite is inside the bay
        if (coverage >= 0.18 && TaxiRush.Collision.transitionState(bay, "COMPLETED", BAY_TRANSITIONS)) {
          bay.triggered = true;
          const arch = this.currentArchetype;

          if (bay.type === "PICKUP") {
            this.hasPassenger = true;
            const pickupPts = Math.round(50 * this.level.scoreMultiplier * (arch.id === "VIP" ? 1.5 : 1));
            this.lastEvent = { type: "PICKUP_OK", label: `PICKUP ${arch.label}` };
            this.spawnBay("DROPOFF", -140);
            if (typeof cb.onPickup === "function") {
              cb.onPickup({ points: pickupPts, archetype: arch });
            }
            return;
          }

          // Delivery completed on time!
          this.hasPassenger = false;
          this.onTimeDeliveries += 1;
          this.streak += 1;
          if (this.streak > this.bestStreak) {
            this.bestStreak = this.streak;
          }

          const timeRatio = this.fareMaxTime > 0 ? this.fareTimer / this.fareMaxTime : 0;
          const speedBonus = Math.round(timeRatio * 80);
          const streakBonus = (this.streak - 1) * 40;
          const totalPoints = Math.round(
            (arch.payout + speedBonus + streakBonus) * this.level.scoreMultiplier
          );
          const timeBonus = arch.timeBonus;

          this.lastEvent = { type: "DROPOFF_OK", label: `DROP ${arch.label}` };
          this.spawnBay("PICKUP", -130);

          if (typeof cb.onDropoff === "function") {
            cb.onDropoff({
              points: totalPoints,
              timeBonus,
              speedBonus,
              streak: this.streak,
              archetype: arch,
              fast: timeRatio >= 0.45,
            });
          }
          return;
        }
      } else if (bay.status === "ENGAGED") {
        TaxiRush.Collision.transitionState(bay, "WAITING", BAY_TRANSITIONS);
      }

      // If driven past, loop the same bay back up while deadline continues ticking
      if (bay.y > bounds.canvasHeight + 40) {
        bay.y = -110;
        bay.triggered = false;
        if (bay.status === "ENGAGED") {
          TaxiRush.Collision.transitionState(bay, "WAITING", BAY_TRANSITIONS);
        }
      }
    }

    getBayBox(bay, bounds) {
      const zoneW = 74;
      const left = bay.side === "left" ? bounds.left : bounds.right - zoneW;
      return {
        left,
        right: left + zoneW,
        top: bay.y,
        bottom: bay.y + bay.height,
        cx: left + zoneW / 2,
        cy: bay.y + bay.height / 2,
        w: zoneW,
        h: bay.height,
      };
    }

    getDeadlineRatio() {
      return this.fareMaxTime > 0 ? Math.max(0, Math.min(1, this.fareTimer / this.fareMaxTime)) : 0;
    }

    hitTest(x, y, bounds) {
      if (!this.activeBay || this.activeBay.triggered || this.activeBay.status === "COMPLETED" || this.activeBay.status === "EXPIRED") {
        return null;
      }
      const bay = this.activeBay;
      const box = {
        left: bay.side === "left" ? bounds.leftSidewalkX : bounds.right - 68,
        right: (bay.side === "left" ? bounds.leftSidewalkX : bounds.right - 68) + bounds.sidewalkWidth + 68,
        top: bay.y - 24,
        bottom: bay.y + bay.height + 12,
      };
      if (TaxiRush.Collision.pointInBox(x, y, box, 0)) {
        const isPickup = bay.type === "PICKUP";
        return {
          kind: "bay",
          ref: bay,
          x: bay.side === "left" ? bounds.left + 34 : bounds.right - 34,
          y: bay.y + bay.height / 2,
          w: 64,
          h: bay.height,
          color: isPickup ? this.currentArchetype.color : "#4ade80",
          label: isPickup ? this.currentArchetype.label : "DROP",
        };
      }
      return null;
    }
  }

  TaxiRush.FareManager = FareManager;
})(window);
