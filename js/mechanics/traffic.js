(function (global) {
  "use strict";

  const TaxiRush = (global.TaxiRush = global.TaxiRush || {});

  const CAR_TRANSITIONS = Object.freeze({
    CRUISING: ["YIELDING", "COLLIDED", "PASSED"],
    YIELDING: ["CRUISING", "COLLIDED", "PASSED"],
    COLLIDED: ["PASSED"],
    PASSED: [],
  });

  const ITEM_TRANSITIONS = Object.freeze({
    ACTIVE: ["COLLECTED", "TRIGGERED", "HIT", "KICKED"],
    COLLECTED: [],
    TRIGGERED: [],
    HIT: [],
    KICKED: [],
  });

  /**
   * Reusable traffic & road hazards manager.
   * Uses TaxiRush.Collision for accurate sprite bounding boxes, MTV separation,
   * lane-yield validation, vehicle spacing, and explicit object state transitions.
   */
  class TrafficManager {
    constructor() {
      this.level = null;
      this.bounds = null;
      this.traffic = [];
      this.items = [];
      this.trafficTimer = 0.6;
      this.itemTimer = 1.0;
      this.hazardTimer = 2.0;
      this.pendingHazards = [];
    }

    reset(level, bounds) {
      this.level = level;
      this.bounds = bounds;
      this.traffic = [];
      this.items = [];
      this.trafficTimer = 0.55;
      this.itemTimer = 0.9;
      this.hazardTimer = 2.0;
      this.pendingHazards = [];

      // Seed welcoming starter coins and boost pad
      if (level.isTraining) {
        // Gentle straight breadcrumb trail leading toward the road center & pickup
        const cx = this.getLaneCenter(1);
        this.items.push(
          { type: "coin", status: "ACTIVE", x: cx, y: 270, width: 20, height: 20, collected: false },
          { type: "coin", status: "ACTIVE", x: cx, y: 225, width: 20, height: 20, collected: false },
          { type: "coin", status: "ACTIVE", x: cx, y: 180, width: 20, height: 20, collected: false },
          { type: "fuel", status: "ACTIVE", x: this.getLaneCenter(0), y: 110, width: 24, height: 28, collected: false }
        );
      } else {
        const midLane = Math.floor(level.lanes / 2);
        const cx = this.getLaneCenter(midLane);
        this.items.push(
          { type: "coin", status: "ACTIVE", x: cx, y: 210, width: 20, height: 20, collected: false },
          { type: "coin", status: "ACTIVE", x: cx, y: 250, width: 20, height: 20, collected: false },
          { type: "boost", status: "ACTIVE", x: this.getLaneCenter(0), y: 140, width: 34, height: 48, triggered: false }
        );
        if (level.id === 2) {
          this.items.push(
            { type: "fuel", status: "ACTIVE", x: this.getLaneCenter(level.lanes - 1), y: 330, width: 24, height: 28, collected: false }
          );
        }
      }
    }

    getLaneCenter(laneIndex) {
      return this.bounds.left + (laneIndex + 0.5) * this.bounds.laneWidth;
    }

    getClosestLane(x) {
      const raw = (x - this.bounds.left) / this.bounds.laneWidth - 0.5;
      return Math.max(0, Math.min(this.level.lanes - 1, Math.round(raw)));
    }

    pickAdjacentLane(x) {
      const lane = this.getClosestLane(x);
      if (lane === 0) return 1;
      if (lane >= this.level.lanes - 1) return this.level.lanes - 2;
      return Math.random() > 0.5 ? lane + 1 : lane - 1;
    }

    isLaneClearAt(laneIndex, y, minGap) {
      const cx = this.getLaneCenter(laneIndex);
      for (const car of this.traffic) {
        if (Math.abs(car.x - cx) < 28 && Math.abs(car.y - y) < minGap) {
          return false;
        }
      }
      return true;
    }

    updateSpawners(dt) {
      this.trafficTimer -= dt;
      if (this.trafficTimer <= 0) {
        this.spawnTrafficCar();
        const jitter = (Math.random() - 0.5) * 0.4;
        this.trafficTimer = Math.max(0.65, this.level.spawnInterval + jitter);
      }

      this.itemTimer -= dt;
      if (this.itemTimer <= 0) {
        this.spawnGoodie();
        this.itemTimer = 1.5 + Math.random() * 1.3;
      }

      this.hazardTimer -= dt;
      if (this.hazardTimer <= 0) {
        this.spawnHazard();
        this.hazardTimer = Math.max(1.6, 3.6 - this.level.id * 0.34 + Math.random() * 1.2);
      }
    }

    spawnTrafficCar() {
      const lanes = this.level.lanes;
      if (typeof this.level.maxTrafficOnRoad === "number" && this.traffic.length >= this.level.maxTrafficOnRoad) {
        return;
      }
      const startLane = Math.floor(Math.random() * lanes);

      // Never block all lanes simultaneously at the spawn band
      let occupiedTop = 0;
      for (let i = 0; i < lanes; i++) {
        if (!this.isLaneClearAt(i, -60, 130)) occupiedTop++;
      }
      if (occupiedTop >= lanes - 1) return;

      let chosen = -1;
      for (let offset = 0; offset < lanes; offset++) {
        const candidate = (startLane + offset) % lanes;
        if (this.isLaneClearAt(candidate, -70, 145)) {
          chosen = candidate;
          break;
        }
      }
      if (chosen === -1) return;

      const variant = Math.floor(Math.random() * 6);
      const isVan = variant === 3 || variant === 4;
      const speedJitter = (Math.random() - 0.5) * 45;

      this.traffic.push({
        x: this.getLaneCenter(chosen),
        y: -70,
        width: isVan ? 34 : 30,
        height: isVan ? 54 : 48,
        variant,
        relSpeed: Math.max(60, this.level.trafficSpeed + speedJitter),
        lane: chosen,
        status: "CRUISING", // CRUISING | YIELDING | COLLIDED | PASSED
        targetX: null,
        flashTimer: 0,
        nearMissAwarded: false,
      });
    }

    spawnGoodie() {
      const lane = Math.floor(Math.random() * this.level.lanes);
      const cx = this.getLaneCenter(lane);
      const roll = Math.random();

      if (roll < 0.52) {
        const count = 2 + (Math.random() > 0.5 ? 1 : 0);
        for (let i = 0; i < count; i++) {
          this.items.push({
            type: "coin",
            status: "ACTIVE",
            x: cx,
            y: -40 - i * 38,
            width: 20,
            height: 20,
            collected: false,
          });
        }
      } else if (roll < 0.78) {
        this.items.push({
          type: "boost",
          status: "ACTIVE",
          x: cx,
          y: -50,
          width: 34,
          height: 48,
          triggered: false,
        });
      } else {
        this.items.push({
          type: "fuel",
          status: "ACTIVE",
          x: cx,
          y: -40,
          width: 24,
          height: 28,
          collected: false,
        });
      }
    }

    spawnHazard() {
      const lane = Math.floor(Math.random() * this.level.lanes);
      const cx = this.getLaneCenter(lane);
      if (!this.isLaneClearAt(lane, -40, 110)) return;

      const oilChance = typeof this.level.oilChance === "number" ? this.level.oilChance : 0.18;
      const barrierChance = typeof this.level.barrierChance === "number" ? this.level.barrierChance : 0.35;
      const roll = Math.random();

      if (this.level.isTraining) {
        // Training route spawns only gentle kickable practice cones (no oil or barriers)
        this.items.push({
          type: "cone",
          status: "ACTIVE",
          x: cx,
          y: -45,
          width: 20,
          height: 20,
          hit: false,
        });
        return;
      }

      let hazardType;
      if (roll < oilChance) {
        hazardType = "oil";
      } else if (roll < oilChance + barrierChance) {
        hazardType = "barrier";
      } else {
        hazardType = "cone";
      }

      if (this.level.advancedHazards) {
        const warningLead = this.level.hazardWarningLead || 1.15;
        if (this.level.comboHazards) {
          const escapeLane = (lane + 2) % this.level.lanes;
          const secondLane = lane === 3 ? 2 : lane + 1;
          for (const comboLane of [lane, secondLane]) {
            if (comboLane === escapeLane) continue;
            this.pendingHazards.push({
              lane: comboLane,
              x: this.getLaneCenter(comboLane),
              y: 68,
              type: comboLane === secondLane && hazardType === "cone" ? "oil" : hazardType,
              timer: 0.75,
              warned: false,
            });
          }
          return;
        }
        this.pendingHazards.push({
          lane,
          x: cx,
          y: 68,
          type: hazardType,
          timer: warningLead,
          warned: false,
        });
        return;
      }

      if (hazardType === "oil") {
        this.items.push({
          type: "oil",
          status: "ACTIVE",
          x: cx,
          y: -45,
          width: 44,
          height: 28,
          triggered: false,
        });
      } else if (hazardType === "barrier") {
        this.items.push({
          type: "barrier",
          status: "ACTIVE",
          x: cx,
          y: -45,
          width: 44,
          height: 20,
          hit: false,
        });
      } else {
        this.items.push({
          type: "cone",
          status: "ACTIVE",
          x: cx + (Math.random() - 0.5) * 24,
          y: -45,
          width: 20,
          height: 20,
          hit: false,
        });
      }
    }

    _updatePendingHazards(dt, worldSpeed, callbacks) {
      const cb = callbacks || {};
      for (const warning of this.pendingHazards) {
        if (!warning.warned) {
          warning.warned = true;
          if (typeof cb.onHazardWarning === "function") {
            cb.onHazardWarning(warning);
          }
        }
        warning.timer = Math.max(0, warning.timer - dt);
        if (warning.timer <= 0) {
          const cx = warning.x;
          if (warning.type === "oil") {
            this.items.push({
              type: "oil",
              status: "ACTIVE",
              x: cx,
              y: -45,
              width: 44,
              height: 28,
              triggered: false,
            });
          } else if (warning.type === "barrier") {
            this.items.push({
              type: "barrier",
              status: "ACTIVE",
              x: cx,
              y: -45,
              width: 44,
              height: 20,
              hit: false,
            });
          } else {
            this.items.push({
              type: "cone",
              status: "ACTIVE",
              x: cx + (Math.random() - 0.5) * 24,
              y: -45,
              width: 20,
              height: 20,
              hit: false,
            });
          }
          if (typeof cb.onHazardSpawn === "function") {
            cb.onHazardSpawn(warning);
          }
          warning.done = true;
        }
      }
      this.pendingHazards = this.pendingHazards.filter((warning) => !warning.done);
    }

    /**
     * Validates an adjacent lane is actually clear before yielding a traffic car into it.
     * Returns { yielded, blocked, targetX }.
     */
    nudgeCar(car) {
      if (!car || car.status === "COLLIDED" || car.status === "PASSED") {
        return { yielded: false, blocked: false, targetX: null };
      }

      const current = this.getClosestLane(car.x);
      const candidates = [];
      if (current > 0) candidates.push(current - 1);
      if (current < this.level.lanes - 1) candidates.push(current + 1);
      if (candidates.length === 2 && Math.random() > 0.5) {
        candidates.reverse();
      }

      for (const lane of candidates) {
        if (this.isLaneClearAt(lane, car.y, 76)) {
          car.targetX = this.getLaneCenter(lane);
          car.lane = lane;
          car.flashTimer = 0.85;
          TaxiRush.Collision.transitionState(car, "YIELDING", CAR_TRANSITIONS);
          return { yielded: true, blocked: false, targetX: car.targetX };
        }
      }

      car.flashTimer = 0.45;
      return { yielded: false, blocked: true, targetX: null };
    }

    transitionItem(item, nextStatus) {
      const ok = TaxiRush.Collision.transitionState(item, nextStatus, ITEM_TRANSITIONS);
      if (ok) {
        if (nextStatus === "COLLECTED") item.collected = true;
        if (nextStatus === "TRIGGERED") item.triggered = true;
        if (nextStatus === "HIT") item.hit = true;
        if (nextStatus === "KICKED") item.kicked = true;
      }
      return ok;
    }

    update(dt, worldSpeed, player, callbacks) {
      const cb = callbacks || {};
      this.updateSpawners(dt);
      this._updatePendingHazards(dt, worldSpeed, cb);
      this._updateTraffic(dt, worldSpeed, player, cb);
      this._updateItems(dt, worldSpeed, player, cb);
    }

    _updateTraffic(dt, worldSpeed, player, cb) {
      const col = TaxiRush.Collision;
      const nearMargin = TaxiRush.CONFIG.PLAYER.NEAR_MISS_MARGIN;
      const playerBox = col.getSpriteBox(player, 2, 2);

      for (const car of this.traffic) {
        if (!car.status) car.status = "CRUISING";
        car.prevX = typeof car.prevX === "number" ? car.x : car.x;
        car.prevY = typeof car.prevY === "number" ? car.y : car.y;
        car.y += (worldSpeed - car.relSpeed * 0.45) * dt;

        // Smooth lane yield after validated horn/click
        if (typeof car.targetX === "number") {
          const diff = car.targetX - car.x;
          if (Math.abs(diff) < 3) {
            car.x = car.targetX;
            car.targetX = null;
            if (car.status === "YIELDING") {
              col.transitionState(car, "CRUISING", CAR_TRANSITIONS);
            }
          } else {
            car.x += Math.sign(diff) * Math.min(Math.abs(diff), 155 * dt);
          }
        }
        if (car.flashTimer > 0) {
          car.flashTimer = Math.max(0, car.flashTimer - dt);
        }

        const carBox = col.getSpriteBox(car, 3, 3);
        const separation = col.computeSeparation(playerBox, carBox);
        const playerPrevBox = col.getSpriteBox({
          x: typeof player.prevX === "number" ? player.prevX : player.x,
          y: typeof player.prevY === "number" ? player.prevY : player.y,
          width: player.width,
          height: player.height,
        }, 2, 2);
        const carPrevBox = col.getSpriteBox({
          x: car.prevX,
          y: car.prevY,
          width: car.width,
          height: car.height,
        }, 3, 3);
        const sweptHit = col.sweptAABBOverlap(playerPrevBox, playerBox, carPrevBox, carBox);

        if (separation || sweptHit) {
          if (car.status !== "COLLIDED") {
            col.transitionState(car, "COLLIDED", CAR_TRANSITIONS);
            car.nearMissAwarded = true;
            if (typeof cb.onTrafficHit === "function") {
              cb.onTrafficHit(car, separation);
            }
          }
        } else if (!car.nearMissAwarded && car.y > player.y + 6 && car.status !== "COLLIDED") {
          // Near-miss bonus when squeezing tightly past a traffic car
          const horizGap = Math.max(carBox.left - playerBox.right, playerBox.left - carBox.right);
          const vertGap = Math.max(carBox.top - playerBox.bottom, playerBox.top - carBox.bottom);
          if (horizGap >= -2 && horizGap <= nearMargin && vertGap <= 18) {
            car.nearMissAwarded = true;
            col.transitionState(car, "PASSED", CAR_TRANSITIONS);
            if (typeof cb.onNearMiss === "function") {
              cb.onNearMiss(car);
            }
          }
        }
      }

      // Prevent traffic-to-traffic stacking after yields
      col.resolveTrafficSpacing(this.traffic, 10);

      this.traffic = this.traffic.filter((c) => c.y < this.bounds.canvasHeight + 90);
    }

    _updateItems(dt, worldSpeed, player, cb) {
      const col = TaxiRush.Collision;
      const playerBox = col.getSpriteBox(player, 2, 2);
      const playerPrevBox = col.getSpriteBox({
        x: typeof player.prevX === "number" ? player.prevX : player.x,
        y: typeof player.prevY === "number" ? player.prevY : player.y,
        width: player.width,
        height: player.height,
      }, 2, 2);

      for (const item of this.items) {
        if (!item.status) {
          item.status = item.collected ? "COLLECTED" : item.triggered ? "TRIGGERED" : item.hit ? "HIT" : item.kicked ? "KICKED" : "ACTIVE";
        }

        if (item.status === "KICKED" || item.kicked) {
          item.x += (item.vx || 0) * dt;
          item.y += (item.vy || 0) * dt + worldSpeed * 0.35 * dt;
          item.vy = (item.vy || 0) + 280 * dt;
          item.spin = (item.spin || 0) + (item.vx >= 0 ? 11 : -11) * dt;
          continue;
        }

        item.prevX = typeof item.prevX === "number" ? item.x : item.x;
        item.prevY = typeof item.prevY === "number" ? item.y : item.y;
        item.y += worldSpeed * dt;

        // Single-trigger validation: only ACTIVE items can interact
        if (item.status !== "ACTIVE") continue;

        const itemBox = col.getSpriteBox(item, 1, 1);
        const separation = col.computeSeparation(playerBox, itemBox);
        const itemPrevBox = col.getSpriteBox({
          x: item.prevX,
          y: item.prevY,
          width: item.width,
          height: item.height,
        }, 1, 1);
        const sweptHit = col.sweptAABBOverlap(playerPrevBox, playerBox, itemPrevBox, itemBox);
        if (separation || sweptHit) {
          if (typeof cb.onItemHit === "function") {
            cb.onItemHit(item, separation);
          }
        }
      }

      this.items = this.items.filter(
        (i) => i.status !== "COLLECTED" && !i.collected && i.y < this.bounds.canvasHeight + 80
      );
    }

    hitTest(x, y) {
      const col = TaxiRush.Collision;

      for (let i = this.items.length - 1; i >= 0; i--) {
        const item = this.items[i];
        const status = item.status || (item.collected || item.hit || item.triggered || item.kicked ? "DONE" : "ACTIVE");
        if (status !== "ACTIVE") continue;
        const pad = item.type === "coin" ? 16 : 12;
        if (col.pointInBox(x, y, col.getSpriteBox(item, 0, 0), pad)) {
          const meta = {
            coin: { color: "#facc15", label: "COIN" },
            fuel: { color: "#4ade80", label: "+5s REPAIR" },
            boost: { color: "#38bdf8", label: "BOOST" },
            cone: { color: "#fb923c", label: "KICK" },
            barrier: { color: "#f59e0b", label: "AVOID" },
            oil: { color: "#a855f7", label: "SLIP! AVOID" },
          }[item.type] || { color: "#f8fafc", label: "ITEM" };
          return {
            kind: "item",
            ref: item,
            x: item.x,
            y: item.y,
            w: item.width + 12,
            h: item.height + 12,
            color: meta.color,
            label: meta.label,
          };
        }
      }

      for (let i = this.traffic.length - 1; i >= 0; i--) {
        const car = this.traffic[i];
        if (car.status === "COLLIDED" || car.status === "PASSED") continue;
        if (col.pointInBox(x, y, col.getSpriteBox(car, 0, 0), 10)) {
          return {
            kind: "car",
            ref: car,
            x: car.x,
            y: car.y,
            w: car.width + 10,
            h: car.height + 10,
            color: "#f87171",
            label: "HONK",
          };
        }
      }

      return null;
    }
  }

  TaxiRush.TrafficManager = TrafficManager;
})(window);
