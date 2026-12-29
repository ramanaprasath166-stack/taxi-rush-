(function (global) {
  "use strict";

  const TaxiRush = (global.TaxiRush = global.TaxiRush || {});

  /**
   * Reusable traffic & road hazards manager.
   * Handles lane-safe spawning, oncoming vehicle yielding AI, near-miss detection,
   * coins, fuel/repair canisters, boost pads, cones, barriers, and oil slicks.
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
    }

    reset(level, bounds) {
      this.level = level;
      this.bounds = bounds;
      this.traffic = [];
      this.items = [];
      this.trafficTimer = 0.55;
      this.itemTimer = 0.9;
      this.hazardTimer = 2.0;

      // Seed welcoming starter coins and boost pad
      const midLane = Math.floor(level.lanes / 2);
      const cx = this.getLaneCenter(midLane);
      this.items.push(
        { type: "coin", x: cx, y: 210, width: 20, height: 20, collected: false },
        { type: "coin", x: cx, y: 250, width: 20, height: 20, collected: false },
        { type: "boost", x: this.getLaneCenter(0), y: 140, width: 34, height: 48, triggered: false }
      );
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
          x: cx,
          y: -50,
          width: 34,
          height: 48,
          triggered: false,
        });
      } else {
        this.items.push({
          type: "fuel",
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

      if (roll < oilChance) {
        this.items.push({
          type: "oil",
          x: cx,
          y: -45,
          width: 44,
          height: 28,
          triggered: false,
        });
      } else if (roll < oilChance + barrierChance) {
        this.items.push({
          type: "barrier",
          x: cx,
          y: -45,
          width: 44,
          height: 20,
          hit: false,
        });
      } else {
        this.items.push({
          type: "cone",
          x: cx + (Math.random() - 0.5) * 24,
          y: -45,
          width: 20,
          height: 20,
          hit: false,
        });
      }
    }

    nudgeCar(car) {
      const targetLane = this.pickAdjacentLane(car.x);
      car.targetX = this.getLaneCenter(targetLane);
      car.flashTimer = 0.85;
      return car.targetX;
    }

    update(dt, worldSpeed, player, callbacks) {
      const cb = callbacks || {};
      this.updateSpawners(dt);
      this._updateTraffic(dt, worldSpeed, player, cb);
      this._updateItems(dt, worldSpeed, player, cb);
    }

    _updateTraffic(dt, worldSpeed, player, cb) {
      const nearMargin = TaxiRush.CONFIG.PLAYER.NEAR_MISS_MARGIN;

      for (const car of this.traffic) {
        car.y += (worldSpeed - car.relSpeed * 0.45) * dt;

        // Smooth lane yield after horn/click
        if (typeof car.targetX === "number") {
          const diff = car.targetX - car.x;
          if (Math.abs(diff) < 3) {
            car.x = car.targetX;
            car.targetX = null;
          } else {
            car.x += Math.sign(diff) * Math.min(Math.abs(diff), 155 * dt);
          }
        }
        if (car.flashTimer > 0) {
          car.flashTimer = Math.max(0, car.flashTimer - dt);
        }

        // Collision check (forgiving inset hitbox)
        if (this.rectOverlap(player, car, 5)) {
          car.nearMissAwarded = true;
          if (typeof cb.onTrafficHit === "function") {
            cb.onTrafficHit(car);
          }
        } else if (!car.nearMissAwarded && car.y > player.y + 6) {
          // Near-miss bonus when squeezing closely past a traffic car
          const horizGap = Math.abs(player.x - car.x) - (player.width + car.width) / 2;
          const vertGap = Math.abs(player.y - car.y) - (player.height + car.height) / 2;
          if (horizGap >= -4 && horizGap <= nearMargin && vertGap <= 18) {
            car.nearMissAwarded = true;
            if (typeof cb.onNearMiss === "function") {
              cb.onNearMiss(car);
            }
          }
        }
      }

      this.traffic = this.traffic.filter((c) => c.y < this.bounds.canvasHeight + 90);
    }

    _updateItems(dt, worldSpeed, player, cb) {
      for (const item of this.items) {
        if (item.kicked) {
          item.x += (item.vx || 0) * dt;
          item.y += (item.vy || 0) * dt + worldSpeed * 0.35 * dt;
          item.vy = (item.vy || 0) + 280 * dt;
          continue;
        }

        item.y += worldSpeed * dt;

        if (item.collected || item.triggered || item.hit) continue;

        if (this.rectOverlap(player, item, 2)) {
          if (typeof cb.onItemHit === "function") {
            cb.onItemHit(item);
          }
        }
      }

      this.items = this.items.filter(
        (i) => !i.collected && i.y < this.bounds.canvasHeight + 80
      );
    }

    hitTest(x, y) {
      for (let i = this.items.length - 1; i >= 0; i--) {
        const item = this.items[i];
        if (item.collected || item.hit || item.triggered || item.kicked) continue;
        const pad = item.type === "coin" ? 16 : 12;
        if (
          Math.abs(x - item.x) <= item.width / 2 + pad &&
          Math.abs(y - item.y) <= item.height / 2 + pad
        ) {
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
        if (
          Math.abs(x - car.x) <= car.width / 2 + 10 &&
          Math.abs(y - car.y) <= car.height / 2 + 10
        ) {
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

    rectOverlap(a, b, inset) {
      const pad = inset || 0;
      const aw = a.width / 2 - pad;
      const ah = a.height / 2 - pad;
      const bw = b.width / 2 - pad;
      const bh = b.height / 2 - pad;
      return Math.abs(a.x - b.x) < aw + bw && Math.abs(a.y - b.y) < ah + bh;
    }
  }

  TaxiRush.TrafficManager = TrafficManager;
})(window);
