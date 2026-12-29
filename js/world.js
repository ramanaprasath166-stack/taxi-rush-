(function (global) {
  "use strict";

  const TaxiRush = (global.TaxiRush = global.TaxiRush || {});

  /**
   * Phase 2 Interactive World System.
   * Plugs cleanly into GameEngine via registerSystem({ reset, update, render }).
   * Manages clear play zones, scrolling district props, crosswalks, curbside
   * pickup/drop-off bays, passengers, traffic, coins, fuel cans, boost pads,
   * road hazards, particles, floating pixel popups, and subtle screen shake.
   */
  class WorldSystem {
    constructor() {
      this.level = null;
      this.bounds = null;
      this.sidewalkWidth = 52;
      this.elapsed = 0;

      // Entities
      this.props = [];
      this.crosswalks = [];
      this.traffic = [];
      this.items = []; // coins, fuel, boost pads, cones, barriers
      this.particles = [];
      this.popups = [];
      this.hornWaves = [];

      // Active fare objective
      this.hasPassenger = false;
      this.passengerVariant = 0;
      this.activeBay = null; // { type: 'PICKUP'|'DROPOFF', side: 'left'|'right', y, height, width }
      this.bayPulseTimer = 0;

      // Phase 3 interactive targeting & ability state
      this.lockedTarget = null; // { kind: 'bay'|'item'|'point', ref?, x?, y?, label, color }
      this.hoveredObject = null;
      this.laneSnapX = null;
      this.waypointPulse = 0;
      this.hornCooldown = 0;
      this.dashCooldown = 0;
      this.dashTimer = 0;

      // Player state modifiers
      this.boostTimer = 0;
      this.slowTimer = 0;
      this.invulnTimer = 0;
      this.shakeTimer = 0;
      this.shakeIntensity = 0;
      this.playerTilt = 0;
      this.prevPlayerX = 400;

      // Spawn timers
      this.trafficTimer = 0.8;
      this.itemTimer = 1.1;
      this.hazardTimer = 2.0;
      this.exhaustTimer = 0;
      this.propSeed = 0;
    }

    getLayout(level) {
      const w = TaxiRush.CONFIG.CANVAS_WIDTH;
      const bounds = TaxiRush.getRoadBounds(level, w);
      const sidewalkWidth = bounds.left >= 150 ? 52 : 42;
      return {
        ...bounds,
        sidewalkWidth,
        leftSidewalkX: bounds.left - sidewalkWidth,
        rightSidewalkX: bounds.right,
        canvasWidth: w,
        canvasHeight: TaxiRush.CONFIG.CANVAS_HEIGHT,
      };
    }

    reset(level, engine) {
      this.level = level;
      this.bounds = this.getLayout(level);
      this.sidewalkWidth = this.bounds.sidewalkWidth;
      this.elapsed = 0;

      this.props = [];
      this.crosswalks = [];
      this.traffic = [];
      this.items = [];
      this.particles = [];
      this.popups = [];
      this.hornWaves = [];

      this.hasPassenger = false;
      this.passengerVariant = Math.floor(Math.random() * 4);
      this.bayPulseTimer = 0;
      this.lockedTarget = null;
      this.hoveredObject = null;
      this.laneSnapX = null;
      this.waypointPulse = 0;
      this.hornCooldown = 0;
      this.dashCooldown = 0;
      this.dashTimer = 0;
      this.boostTimer = 0;
      this.slowTimer = 0;
      this.invulnTimer = 0;
      this.shakeTimer = 0;
      this.shakeIntensity = 0;
      this.playerTilt = 0;
      this.prevPlayerX = engine ? engine.player.x : this.bounds.left + this.bounds.width / 2;

      this.trafficTimer = 0.5;
      this.itemTimer = 0.9;
      this.hazardTimer = 2.2;
      this.exhaustTimer = 0;

      // Seed visible props & crosswalks so frame 1 looks rich immediately
      this._seedEnvironment();
      this._seedAmbientEntities();
      this._spawnObjectiveBay("PICKUP", -10);
    }

    update(dt, engine) {
      if (!this.level) {
        this.reset(engine.level, engine);
      }

      this.elapsed += dt;
      const baseSpeed = this.level.scrollSpeed;

      // Apply speed boost / dash / slow modifier to scrolling feel & player handling
      if (this.boostTimer > 0) this.boostTimer = Math.max(0, this.boostTimer - dt);
      if (this.dashTimer > 0) this.dashTimer = Math.max(0, this.dashTimer - dt);
      if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
      if (this.hornCooldown > 0) this.hornCooldown = Math.max(0, this.hornCooldown - dt);
      if (this.bayPulseTimer > 0) this.bayPulseTimer = Math.max(0, this.bayPulseTimer - dt);
      if (this.waypointPulse > 0) this.waypointPulse = Math.max(0, this.waypointPulse - dt);
      if (this.slowTimer > 0) this.slowTimer = Math.max(0, this.slowTimer - dt);
      if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);

      const isBoosted = this.boostTimer > 0 || this.dashTimer > 0;
      const speedFactor = isBoosted ? 1.42 : this.slowTimer > 0 ? 0.62 : 1.0;
      const worldSpeed = baseSpeed * speedFactor;

      // Dynamically tune player speed for responsive boost/dash/slow feel
      engine.player.speed = TaxiRush.CONFIG.PLAYER.SPEED * (isBoosted ? 1.32 : this.slowTimer > 0 ? 0.72 : 1.0);

      // Compute subtle visual tilt from horizontal velocity
      const dx = engine.player.x - this.prevPlayerX;
      this.prevPlayerX = engine.player.x;
      const targetTilt = Math.max(-0.18, Math.min(0.18, dx * 0.04));
      this.playerTilt += (targetTilt - this.playerTilt) * Math.min(1, dt * 14);

      // Extra scroll delta for boost/slow beyond GameEngine's base scroll
      if (speedFactor !== 1.0) {
        engine.scrollOffset += baseSpeed * (speedFactor - 1.0) * dt;
      }

      // Emit exhaust / boost sparks behind taxi
      this.exhaustTimer -= dt;
      if (this.exhaustTimer <= 0) {
        this.exhaustTimer = this.boostTimer > 0 ? 0.025 : 0.09;
        this._spawnExhaustParticle(engine.player);
      }

      // Scroll roadside scenery and crosswalks
      this._updateProps(dt, worldSpeed);
      this._updateCrosswalks(dt, worldSpeed);

      // Spawn & update interactive lane entities
      this._updateSpawners(dt);
      this._updateTraffic(dt, worldSpeed, engine);
      this._updateItems(dt, worldSpeed, engine);
      this._updateObjectiveBay(dt, worldSpeed, engine);
      this._updateHornWaves(dt);
      this._updateParticles(dt);
      this._updatePopups(dt);

      // Update live hover highlight for interactive objects
      if (engine.input && engine.input.pointer && engine.input.pointer.inside) {
        this.hoveredObject = this.hitTestObject(engine.input.pointer.x, engine.input.pointer.y);
      } else {
        this.hoveredObject = null;
      }

      // Clear stale locked target once collected, hit, or off-screen
      if (this.lockedTarget) {
        if (this.lockedTarget.kind === "item") {
          const it = this.lockedTarget.ref;
          if (!it || it.collected || it.hit || it.triggered || it.kicked || it.y > this.bounds.canvasHeight + 40) {
            this.lockedTarget = null;
          }
        } else if (this.lockedTarget.kind === "bay") {
          if (!this.activeBay || this.activeBay !== this.lockedTarget.ref || this.activeBay.triggered) {
            this.lockedTarget = null;
          }
        } else if (this.lockedTarget.kind === "point") {
          const dist = Math.hypot(engine.player.x - this.lockedTarget.x, engine.player.y - this.lockedTarget.y);
          if (dist < 14) {
            this.lockedTarget = null;
          }
        }
      }
    }

    /**
     * Clears any click-lock or lane-snap target when manual keyboard movement takes over.
     */
    clearAutoTarget() {
      this.lockedTarget = null;
      this.laneSnapX = null;
    }

    /**
     * Returns the current automated steering target (lane snap, locked object, or mouse cursor).
     */
    getSteeringTarget(player, input) {
      if (this.laneSnapX !== null) {
        if (Math.abs(player.x - this.laneSnapX) < 6) {
          this.laneSnapX = null;
        } else {
          return { x: this.laneSnapX, y: player.y, snapOnlyX: true };
        }
      }

      if (this.lockedTarget) {
        if (this.lockedTarget.kind === "bay" && this.activeBay) {
          const tx =
            this.activeBay.side === "left"
              ? this.bounds.left + 32
              : this.bounds.right - 32;
          const ty = Math.max(
            60,
            Math.min(this.bounds.canvasHeight - 52, this.activeBay.y + this.activeBay.height / 2)
          );
          return { x: tx, y: ty, snapOnlyX: false };
        }
        if (this.lockedTarget.kind === "item" && this.lockedTarget.ref) {
          return {
            x: this.lockedTarget.ref.x,
            y: Math.max(54, Math.min(this.bounds.canvasHeight - 48, this.lockedTarget.ref.y)),
            snapOnlyX: false,
          };
        }
        if (this.lockedTarget.kind === "point") {
          return { x: this.lockedTarget.x, y: this.lockedTarget.y, snapOnlyX: false };
        }
      }

      if (input && typeof input.isMouseSteeringActive === "function" && input.isMouseSteeringActive()) {
        return { x: input.pointer.x, y: input.pointer.y, snapOnlyX: false };
      }

      return null;
    }

    /**
     * Finds the interactive object under logical canvas coordinates (x, y).
     */
    hitTestObject(x, y) {
      if (!this.bounds) return null;

      // 1. Active Pickup / Drop-off bay (includes sidewalk passenger area)
      if (this.activeBay && !this.activeBay.triggered) {
        const bay = this.activeBay;
        const bx = bay.side === "left" ? this.bounds.leftSidewalkX : this.bounds.right - 68;
        const bw = this.bounds.sidewalkWidth + 68;
        if (x >= bx && x <= bx + bw && y >= bay.y - 24 && y <= bay.y + bay.height + 12) {
          const isPickup = bay.type === "PICKUP";
          return {
            kind: "bay",
            ref: bay,
            x: bay.side === "left" ? this.bounds.left + 34 : this.bounds.right - 34,
            y: bay.y + bay.height / 2,
            w: 64,
            h: bay.height,
            color: isPickup ? "#facc15" : "#4ade80",
            label: isPickup ? "PICKUP" : "DROP",
          };
        }
      }

      // 2. Collectibles & hazards (generous click radius for fast arcade feel)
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
            fuel: { color: "#4ade80", label: "+5s FUEL" },
            boost: { color: "#38bdf8", label: "BOOST" },
            cone: { color: "#fb923c", label: "KICK" },
            barrier: { color: "#f59e0b", label: "AVOID" },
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

      // 3. Traffic cars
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

    /**
     * Handles pointer click / tap on the canvas to control the player or interactive objects.
     */
    handlePointerClick(x, y, engine) {
      if (!this.bounds || !engine) return;
      this.laneSnapX = null;

      const hit = this.hitTestObject(x, y);

      if (hit) {
        if (hit.kind === "bay") {
          this.lockedTarget = {
            kind: "bay",
            ref: hit.ref,
            label: hit.label,
            color: hit.color,
          };
          this.bayPulseTimer = 0.7;
          this._spawnPopup(hit.x, Math.max(30, hit.y - 42), hit.label === "PICKUP" ? "TO PICKUP" : "TO DROP", hit.color);
          return;
        }

        if (hit.kind === "item") {
          const item = hit.ref;
          if (item.type === "coin" || item.type === "fuel" || item.type === "boost") {
            this.lockedTarget = {
              kind: "item",
              ref: item,
              label: hit.label,
              color: hit.color,
            };
            this._spawnBurst(item.x, item.y, hit.color, 6);
            return;
          }

          if (item.type === "cone") {
            const dist = Math.hypot(item.x - engine.player.x, item.y - engine.player.y);
            if (dist <= TaxiRush.CONFIG.PLAYER.CONE_KICK_RANGE) {
              item.kicked = true;
              item.vx = item.x >= engine.player.x ? 260 : -260;
              item.vy = -120;
              engine.score += Math.round(10 * this.level.scoreMultiplier);
              this._spawnPopup(item.x, item.y - 16, "KICK! +10", "#fb923c");
              this._spawnBurst(item.x, item.y, "#f97316", 10);
              return;
            }
          }

          // Distant cone or barrier: steer cleanly into an adjacent safe lane
          const dodgeLane = this._pickAdjacentLane(item.x);
          const dodgeX = this._getLaneCenter(dodgeLane);
          this.lockedTarget = {
            kind: "point",
            x: dodgeX,
            y: Math.max(80, Math.min(this.bounds.canvasHeight - 60, item.y)),
            label: "AVOID",
            color: "#f59e0b",
          };
          this.waypointPulse = 0.6;
          this._spawnPopup(dodgeX, Math.max(40, item.y - 16), "AVOID", "#f59e0b");
          return;
        }

        if (hit.kind === "car") {
          this._nudgeCar(hit.ref, true);
          this.hornWaves.push({
            x: engine.player.x,
            y: engine.player.y,
            radius: 16,
            maxRadius: Math.max(120, Math.hypot(hit.ref.x - engine.player.x, hit.ref.y - engine.player.y) + 28),
            life: 0.4,
            maxLife: 0.4,
          });
          return;
        }
      }

      // Empty road click: place a crisp waypoint marker and steer there
      const clampedX = Math.max(
        this.bounds.left + 28,
        Math.min(this.bounds.right - 28, x)
      );
      const clampedY = Math.max(52, Math.min(this.bounds.canvasHeight - 44, y));
      this.lockedTarget = {
        kind: "point",
        x: clampedX,
        y: clampedY,
        label: "MOVE",
        color: "#f8fafc",
      };
      this.waypointPulse = 0.55;
    }

    /**
     * Triggers the Taxi Horn wave (Space / H / Right-Click):
     * Yields nearby traffic cars, alerts waiting passengers, wobbles cones.
     */
    triggerHorn(engine) {
      if (this.hornCooldown > 0 || !engine || !this.bounds) return false;
      const cfg = TaxiRush.CONFIG.PLAYER;
      this.hornCooldown = cfg.HORN_COOLDOWN;

      const p = engine.player;
      this.hornWaves.push({
        x: p.x,
        y: p.y,
        radius: 18,
        maxRadius: cfg.HORN_RADIUS,
        life: 0.45,
        maxLife: 0.45,
      });

      let yielded = 0;
      for (const car of this.traffic) {
        const dist = Math.hypot(car.x - p.x, car.y - p.y);
        if (dist <= cfg.HORN_RADIUS + 35) {
          this._nudgeCar(car, yielded === 0);
          yielded += 1;
        }
      }

      if (this.activeBay && this.activeBay.type === "PICKUP") {
        const bayX = this.activeBay.side === "left" ? this.bounds.left + 32 : this.bounds.right - 32;
        const dist = Math.hypot(bayX - p.x, this.activeBay.y - p.y);
        if (dist < 320) {
          this.bayPulseTimer = 1.0;
          this._spawnPopup(bayX, Math.max(30, this.activeBay.y - 12), "HERE!", "#facc15");
        }
      }

      if (yielded === 0) {
        this._spawnPopup(p.x, p.y - 34, "BEEP!", "#fef08a");
      }
      return true;
    }

    /**
     * Triggers a short manual turbo dash (Shift key).
     */
    triggerDash(engine) {
      if (this.dashCooldown > 0 || !engine) return false;
      const cfg = TaxiRush.CONFIG.PLAYER;
      this.dashCooldown = cfg.DASH_COOLDOWN;
      this.dashTimer = cfg.DASH_DURATION;
      this.slowTimer = 0;
      this._triggerShake(2.5, 0.14);
      this._spawnPopup(engine.player.x, engine.player.y - 34, "DASH!", "#38bdf8");
      this._spawnBurst(engine.player.x, engine.player.y + 22, "#38bdf8", 12);
      return true;
    }

    /**
     * Quick-steps the player target to the adjacent lane center (Q / E keys).
     */
    stepLane(direction, engine) {
      if (!this.bounds || !engine) return;
      const current = this._getClosestLane(engine.player.x);
      const next = Math.max(0, Math.min(this.level.lanes - 1, current + direction));
      this.lockedTarget = null;
      this.laneSnapX = this._getLaneCenter(next);
    }

    _getClosestLane(x) {
      const raw = (x - this.bounds.left) / this.bounds.laneWidth - 0.5;
      return Math.max(0, Math.min(this.level.lanes - 1, Math.round(raw)));
    }

    _pickAdjacentLane(x) {
      const lane = this._getClosestLane(x);
      if (lane === 0) return 1;
      if (lane >= this.level.lanes - 1) return this.level.lanes - 2;
      return Math.random() > 0.5 ? lane + 1 : lane - 1;
    }

    _nudgeCar(car, showText) {
      const targetLane = this._pickAdjacentLane(car.x);
      car.targetX = this._getLaneCenter(targetLane);
      car.flashTimer = 0.85;
      if (showText) {
        this._spawnPopup(car.x, car.y - 30, "YIELD!", "#fca5a5");
      }
      this._spawnBurst(car.x, car.y, "#fde047", 6);
    }

    _updateHornWaves(dt) {
      for (const w of this.hornWaves) {
        w.life -= dt;
        const progress = 1 - Math.max(0, w.life / w.maxLife);
        w.radius = 18 + (w.maxRadius - 18) * progress;
      }
      this.hornWaves = this.hornWaves.filter((w) => w.life > 0);
    }

    /**
     * Gentle ambient scrolling update used while on the Title screen.
     */
    updateAmbient(dt, level) {
      if (!this.level || this.level.id !== level.id) {
        this.reset(level, null);
      }
      this.elapsed += dt;
      const speed = level.scrollSpeed * 0.35;
      this._updateProps(dt, speed);
      this._updateCrosswalks(dt, speed);

      if (this.activeBay) {
        this.activeBay.y += speed * dt;
        if (this.activeBay.y > 540) {
          this.activeBay.y = -110;
        }
      }
    }

    getShakeOffset() {
      if (this.shakeTimer <= 0) return { x: 0, y: 0 };
      const mag = this.shakeIntensity * (this.shakeTimer / 0.28);
      return {
        x: Math.round((Math.random() - 0.5) * 2 * mag),
        y: Math.round((Math.random() - 0.5) * 2 * mag),
      };
    }

    _seedEnvironment() {
      const h = this.bounds.canvasHeight;

      // Seed 3 evenly spaced crosswalks
      for (let y = 80; y < h + 160; y += 220) {
        this.crosswalks.push({ y });
      }

      // Seed sidewalk lamps & district props on both sides
      for (let y = -60; y < h + 80; y += 92) {
        this._pushPropRow(y);
      }
    }

    _seedAmbientEntities() {
      // Drop 2 starter coins and 1 boost pad on the road so the playfield looks inviting
      const b = this.bounds;
      const midLane = Math.floor(this.level.lanes / 2);
      const cx = b.left + (midLane + 0.5) * b.laneWidth;
      this.items.push(
        { type: "coin", x: cx, y: 210, width: 20, height: 20, collected: false },
        { type: "coin", x: cx, y: 250, width: 20, height: 20, collected: false },
        { type: "boost", x: b.left + 0.5 * b.laneWidth, y: 140, width: 34, height: 48, triggered: false }
      );
    }

    _pushPropRow(y) {
      const b = this.bounds;
      const id = this.level.id;

      // Sidewalk streetlamp near curb edge
      this.props.push({
        kind: "lamp",
        side: "left",
        x: b.leftSidewalkX + 8,
        y: y + 18,
      });
      this.props.push({
        kind: "lamp",
        side: "right",
        x: b.rightSidewalkX + b.sidewalkWidth - 24,
        y: y + 18,
      });

      // Outer district prop (left and right sides)
      this._pushDistrictProp("left", y);
      this._pushDistrictProp("right", y + 20);

      // Extra harbor buoy / wave shimmer accents
      if (id === 3) {
        this.props.push({
          kind: "boat",
          side: Math.random() > 0.5 ? "left" : "right",
          x: Math.random() > 0.5 ? 20 + Math.random() * 44 : b.canvasWidth - 90 + Math.random() * 24,
          y: y + 36,
        });
      }
    }

    _pushDistrictProp(side, y) {
      const b = this.bounds;
      const id = this.level.id;
      const leftMaxW = b.leftSidewalkX;
      const rightStartX = b.rightSidewalkX + b.sidewalkWidth;
      this.propSeed += 1;

      const xBase = side === "left" ? 10 : rightStartX + 10;
      const avail = side === "left" ? leftMaxW - 20 : b.canvasWidth - rightStartX - 20;

      if (avail < 36) return;

      let kind = "tree";
      let variant = this.propSeed % 3;

      if (id === 1) {
        kind = this.propSeed % 3 === 0 ? "tree" : "building_downtown";
      } else if (id === 2) {
        kind = this.propSeed % 2 === 0 ? "market" : this.propSeed % 3 === 0 ? "autumnTree" : "building_midtown";
      } else if (id === 3) {
        kind = this.propSeed % 4 === 0 ? "boat" : "buoy";
      } else if (id === 4) {
        kind = this.propSeed % 3 === 0 ? "radar" : "building_airport";
      } else if (id === 5) {
        kind = this.propSeed % 4 === 0 ? "tree" : "building_neon";
      }

      const maxPropW = kind.startsWith("building") ? 68 : 48;
      const centeredX = xBase + Math.max(0, Math.floor((avail - Math.min(avail, maxPropW)) / 2));

      this.props.push({ kind, side, variant, x: centeredX, y });
    }

    _updateProps(dt, speed) {
      const h = this.bounds.canvasHeight;
      let minY = Infinity;

      for (const prop of this.props) {
        // Boats drift slightly slower for water parallax feel
        const factor = prop.kind === "boat" ? 0.55 : prop.kind === "buoy" ? 0.85 : 1.0;
        prop.y += speed * factor * dt;
        if (prop.y < minY) minY = prop.y;
      }

      this.props = this.props.filter((p) => p.y < h + 110);

      while (minY > -20) {
        minY -= 92;
        this._pushPropRow(minY);
      }
    }

    _updateCrosswalks(dt, speed) {
      const h = this.bounds.canvasHeight;
      for (const cw of this.crosswalks) {
        cw.y += speed * dt;
      }
      this.crosswalks = this.crosswalks.filter((cw) => cw.y < h + 60);
      const topY = this.crosswalks.reduce((min, cw) => Math.min(min, cw.y), h);
      if (topY > 170) {
        this.crosswalks.push({ y: -50 });
      }
    }

    _updateSpawners(dt) {
      // Traffic cars
      this.trafficTimer -= dt;
      if (this.trafficTimer <= 0) {
        this._spawnTrafficCar();
        const jitter = (Math.random() - 0.5) * 0.4;
        this.trafficTimer = Math.max(0.65, this.level.spawnInterval + jitter);
      }

      // Coins / fuel / boost pads
      this.itemTimer -= dt;
      if (this.itemTimer <= 0) {
        this._spawnGoodie();
        this.itemTimer = 1.6 + Math.random() * 1.4;
      }

      // Road cones / barriers
      this.hazardTimer -= dt;
      if (this.hazardTimer <= 0) {
        this._spawnHazard();
        this.hazardTimer = Math.max(1.8, 3.8 - this.level.id * 0.35 + Math.random() * 1.4);
      }
    }

    _getLaneCenter(laneIndex) {
      return this.bounds.left + (laneIndex + 0.5) * this.bounds.laneWidth;
    }

    _isLaneClearAt(laneIndex, y, minGap) {
      const cx = this._getLaneCenter(laneIndex);
      for (const car of this.traffic) {
        if (Math.abs(car.x - cx) < 28 && Math.abs(car.y - y) < minGap) {
          return false;
        }
      }
      return true;
    }

    _spawnTrafficCar() {
      const lanes = this.level.lanes;
      const startLane = Math.floor(Math.random() * lanes);

      // Avoid blocking all lanes simultaneously near the top band
      let occupiedTop = 0;
      for (let i = 0; i < lanes; i++) {
        if (!this._isLaneClearAt(i, -60, 130)) occupiedTop++;
      }
      if (occupiedTop >= lanes - 1) return;

      let chosen = -1;
      for (let offset = 0; offset < lanes; offset++) {
        const candidate = (startLane + offset) % lanes;
        if (this._isLaneClearAt(candidate, -70, 145)) {
          chosen = candidate;
          break;
        }
      }
      if (chosen === -1) return;

      const variant = Math.floor(Math.random() * 6);
      const isVan = variant === 3 || variant === 4;
      const speedJitter = (Math.random() - 0.5) * 45;

      this.traffic.push({
        x: this._getLaneCenter(chosen),
        y: -70,
        width: isVan ? 34 : 30,
        height: isVan ? 54 : 48,
        variant,
        relSpeed: Math.max(60, this.level.trafficSpeed + speedJitter),
        lane: chosen,
      });
    }

    _spawnGoodie() {
      const lane = Math.floor(Math.random() * this.level.lanes);
      const cx = this._getLaneCenter(lane);
      const roll = Math.random();

      if (roll < 0.55) {
        // Line of 2–3 gold tip coins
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
      } else if (roll < 0.8) {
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

    _spawnHazard() {
      const lane = Math.floor(Math.random() * this.level.lanes);
      const cx = this._getLaneCenter(lane);
      if (!this._isLaneClearAt(lane, -40, 110)) return;

      const isBarrier = Math.random() < 0.35 + this.level.id * 0.06;
      this.items.push({
        type: isBarrier ? "barrier" : "cone",
        x: cx + (isBarrier ? 0 : (Math.random() - 0.5) * 24),
        y: -45,
        width: isBarrier ? 44 : 20,
        height: isBarrier ? 20 : 20,
        hit: false,
      });
    }

    _spawnObjectiveBay(type, startY) {
      // Alternate sides when dropping off so the player weaves across lanes
      const side =
        this.activeBay && type === "DROPOFF"
          ? this.activeBay.side === "left"
            ? "right"
            : "left"
          : Math.random() > 0.5
            ? "left"
            : "right";

      this.passengerVariant = Math.floor(Math.random() * 4);
      this.activeBay = {
        type,
        side,
        y: typeof startY === "number" ? startY : -120,
        height: 86,
        triggered: false,
      };
    }

    _updateObjectiveBay(dt, worldSpeed, engine) {
      if (!this.activeBay) {
        this._spawnObjectiveBay(this.hasPassenger ? "DROPOFF" : "PICKUP", -120);
      }

      const bay = this.activeBay;
      bay.y += worldSpeed * 0.85 * dt;

      // Check forgiving curb-bay zone overlapping outer lane
      const b = this.bounds;
      const zoneX = bay.side === "left" ? b.left : b.right - 74;
      const zoneW = 74;
      const p = engine.player;

      const overlaps =
        !bay.triggered &&
        p.x + p.width / 2 > zoneX &&
        p.x - p.width / 2 < zoneX + zoneW &&
        p.y + p.height / 2 > bay.y &&
        p.y - p.height / 2 < bay.y + bay.height;

      if (overlaps) {
        bay.triggered = true;
        if (bay.type === "PICKUP") {
          this.hasPassenger = true;
          const pts = Math.round(50 * this.level.scoreMultiplier);
          engine.score += pts;
          this._spawnPopup(p.x, p.y - 36, `PICKUP! +${pts}`, "#facc15");
          this._spawnBurst(p.x, p.y, "#facc15", 14);
          this._spawnObjectiveBay("DROPOFF", -140);
          return;
        } else {
          this.hasPassenger = false;
          engine.faresCompleted += 1;
          const pts = Math.round(200 * this.level.scoreMultiplier);
          engine.score += pts;
          engine.timeRemaining = Math.min(this.level.timeLimit + 15, engine.timeRemaining + 4);
          this._spawnPopup(p.x, p.y - 38, `DROP! +${pts}  +4s`, "#4ade80");
          this._spawnBurst(p.x, p.y, "#4ade80", 20);

          if (engine.faresCompleted >= this.level.targetFares) {
            this.activeBay = null;
            engine.completeLevel();
            return;
          }

          this._spawnObjectiveBay("PICKUP", -130);
          return;
        }
      }

      // If missed, cycle the bay back at the top quickly so the game keeps flowing
      if (bay.y > b.canvasHeight + 40) {
        bay.y = -110;
        bay.triggered = false;
      }
    }

    _updateTraffic(dt, worldSpeed, engine) {
      const p = engine.player;
      const b = this.bounds;

      for (const car of this.traffic) {
        // Oncoming scroll speed relative to player's driving pace
        car.y += (worldSpeed - car.relSpeed * 0.45) * dt;

        // Smooth lane yield when honked or clicked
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

        // Player collision check (slightly forgiving inset hitbox)
        if (this.invulnTimer <= 0 && this._rectOverlap(p, car, 5)) {
          this.invulnTimer = 0.9;
          this.slowTimer = 0.65;
          this._triggerShake(6, 0.28);
          engine.timeRemaining = Math.max(0, engine.timeRemaining - 2);

          // Gentle horizontal push away from colliding car
          const pushDir = p.x >= car.x ? 1 : -1;
          const halfW = p.width / 2;
          p.x = Math.max(
            b.left + 12 + halfW,
            Math.min(b.right - 12 - halfW, p.x + pushDir * 24)
          );

          this._spawnPopup(p.x, p.y - 32, "BUMP! -2s", "#f87171");
          this._spawnBurst((p.x + car.x) / 2, (p.y + car.y) / 2, "#f87171", 12);
        }
      }

      this.traffic = this.traffic.filter((c) => c.y < b.canvasHeight + 90);
    }

    _updateItems(dt, worldSpeed, engine) {
      const p = engine.player;

      for (const item of this.items) {
        if (item.kicked) {
          item.x += (item.vx || 0) * dt;
          item.y += (item.vy || 0) * dt + worldSpeed * 0.35 * dt;
          item.vy = (item.vy || 0) + 280 * dt;
          continue;
        }

        item.y += worldSpeed * dt;

        if (item.collected || item.triggered || item.hit) continue;

        if (this._rectOverlap(p, item, 2)) {
          if (item.type === "coin") {
            item.collected = true;
            const pts = Math.round(25 * this.level.scoreMultiplier);
            engine.score += pts;
            this._spawnPopup(item.x, item.y - 12, `+${pts}`, "#facc15");
            this._spawnBurst(item.x, item.y, "#fde047", 8);
          } else if (item.type === "fuel") {
            item.collected = true;
            engine.timeRemaining += 5;
            this._spawnPopup(item.x, item.y - 16, "+5s FUEL", "#4ade80");
            this._spawnBurst(item.x, item.y, "#4ade80", 12);
          } else if (item.type === "boost") {
            item.triggered = true;
            this.boostTimer = 2.0;
            this.slowTimer = 0;
            this._spawnPopup(p.x, p.y - 30, "BOOST!", "#38bdf8");
            this._spawnBurst(item.x, item.y, "#38bdf8", 14);
          } else if (item.type === "cone" || item.type === "barrier") {
            item.hit = true;
            this.slowTimer = 0.8;
            this._triggerShake(item.type === "barrier" ? 5 : 3, 0.22);
            this._spawnPopup(item.x, item.y - 18, "SLOW!", "#fb923c");
            this._spawnBurst(item.x, item.y, "#f97316", 10);
          }
        }
      }

      this.items = this.items.filter((i) => !i.collected && i.y < this.bounds.canvasHeight + 80);
    }

    _updateParticles(dt) {
      for (const pt of this.particles) {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.life -= dt;
      }
      this.particles = this.particles.filter((pt) => pt.life > 0);
    }

    _updatePopups(dt) {
      for (const pop of this.popups) {
        pop.y -= 42 * dt;
        pop.life -= dt;
      }
      this.popups = this.popups.filter((pop) => pop.life > 0);
    }

    _spawnExhaustParticle(player) {
      const isBoost = this.boostTimer > 0 || this.dashTimer > 0;
      this.particles.push({
        x: player.x + (Math.random() - 0.5) * 14,
        y: player.y + player.height / 2 + 2,
        vx: (Math.random() - 0.5) * 26,
        vy: 50 + Math.random() * 45,
        size: isBoost ? 5 : 4,
        color: isBoost ? (Math.random() > 0.5 ? "#38bdf8" : "#facc15") : "rgba(226, 232, 240, 0.55)",
        life: isBoost ? 0.28 : 0.35,
        maxLife: isBoost ? 0.28 : 0.35,
      });
    }

    _spawnBurst(x, y, color, count) {
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const speed = 55 + Math.random() * 95;
        this.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 4 + (Math.random() > 0.6 ? 2 : 0),
          color,
          life: 0.35 + Math.random() * 0.2,
          maxLife: 0.55,
        });
      }
    }

    _spawnPopup(x, y, text, color) {
      this.popups.push({
        x,
        y,
        text,
        color,
        life: 0.95,
        maxLife: 0.95,
      });
    }

    _triggerShake(intensity, duration) {
      this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
      this.shakeTimer = Math.max(this.shakeTimer, duration);
    }

    _rectOverlap(a, b, inset) {
      const pad = inset || 0;
      const aw = a.width / 2 - pad;
      const ah = a.height / 2 - pad;
      const bw = b.width / 2 - pad;
      const bh = b.height / 2 - pad;
      return (
        Math.abs(a.x - b.x) < aw + bw &&
        Math.abs(a.y - b.y) < ah + bh
      );
    }
  }

  TaxiRush.WorldSystem = WorldSystem;
})(window);
