(function (global) {
  "use strict";

  const TaxiRush = (global.TaxiRush = global.TaxiRush || {});

  /**
   * Thin WorldSystem coordinator integrating the three reusable core mechanic modules:
   *  - TaxiController  (driving feel, speed, boost/dash/slow/oil, integrity, cooldowns)
   *  - FareManager     (pickup/delivery bays, passenger archetypes, streaks, deadlines)
   *  - TrafficManager  (vehicles, near-miss, cones, barriers, oil slicks, coins, fuel)
   *
   * Also manages district scenery props, crosswalks, horn waves, particles, popups,
   * screen shake, and mouse/pointer object targeting.
   */
  class WorldSystem {
    constructor(options) {
      const opts = optsFrom(options);
      this.taxi = opts.taxi || new TaxiRush.TaxiController(TaxiRush.CONFIG.PLAYER);
      this.fares = opts.fares || new TaxiRush.FareManager(TaxiRush.CONFIG.FARE_TYPES);
      this.trafficMgr = opts.trafficMgr || new TaxiRush.TrafficManager();
      this.training = opts.training || (TaxiRush.TrainingGuide ? new TaxiRush.TrainingGuide() : null);
      this.audio = opts.audio || null;

      this.level = null;
      this.bounds = null;
      this.sidewalkWidth = 52;
      this.elapsed = 0;

      // Environment & VFX
      this.props = [];
      this.crosswalks = [];
      this.particles = [];
      this.popups = [];
      this.hornWaves = [];
      this.expressGates = [];
      this.rainDrops = [];
      this.rainDrops = [];

      // Screen shake
      this.shakeTimer = 0;
      this.shakeIntensity = 0;

      // Pointer targeting
      this.lockedTarget = null;
      this.hoveredObject = null;
      this.laneSnapX = null;
      this.waypointPulse = 0;
      this.propSeed = 0;

      // Audited gameplay state counters (reset per level)
      this.stateStats = this._createEmptyStats();
    }

    _createEmptyStats() {
      return {
        collisions: 0,
        nearMisses: 0,
        pickups: 0,
        deliveries: 0,
        kicks: 0,
        itemsCollected: 0,
        blockedActions: 0,
        redLightViolations: 0,
        amberSlowdowns: 0,
        expressGatesCleared: 0,
        expressGateMisses: 0,
        rainHydroplanes: 0,
        resourceDepleted: 0,
      };
    }

    // Read-through getters/setters keep Renderer & external callers super clean
    get traffic() { return this.trafficMgr.traffic; }
    set traffic(val) { this.trafficMgr.traffic = val; }

    get items() { return this.trafficMgr.items; }
    set items(val) { this.trafficMgr.items = val; }

    get pendingHazards() { return this.trafficMgr.pendingHazards; }

    get activeBay() { return this.fares.activeBay; }
    set activeBay(val) { this.fares.activeBay = val; }

    get hasPassenger() { return this.fares.hasPassenger; }
    set hasPassenger(val) { this.fares.hasPassenger = val; }

    get passengerVariant() { return this.fares.passengerVariant; }
    get bayPulseTimer() { return this.fares.bayPulseTimer; }
    set bayPulseTimer(val) { this.fares.bayPulseTimer = val; }

    get boostTimer() { return this.taxi.boostTimer; }
    set boostTimer(val) { this.taxi.boostTimer = val; }

    get dashTimer() { return this.taxi.dashTimer; }
    set dashTimer(val) { this.taxi.dashTimer = val; }

    get dashCooldown() { return this.taxi.dashCooldown; }
    set dashCooldown(val) { this.taxi.dashCooldown = val; }

    get hornCooldown() { return this.taxi.hornCooldown; }
    set hornCooldown(val) { this.taxi.hornCooldown = val; }

    get slowTimer() { return this.taxi.slowTimer; }
    set slowTimer(val) { this.taxi.slowTimer = val; }

    get invulnTimer() { return this.taxi.invulnTimer; }
    set invulnTimer(val) { this.taxi.invulnTimer = val; }

    get playerTilt() { return this.taxi.tilt; }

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
      this.intersectionPhase = "GREEN";
      this.intersectionPhaseTimer = 0;

      this.props = [];
      this.crosswalks = [];
      this.particles = [];
      this.popups = [];
      this.hornWaves = [];
      this.expressGates = [];

      this.shakeTimer = 0;
      this.shakeIntensity = 0;
      this.lockedTarget = null;
      this.hoveredObject = null;
      this.laneSnapX = null;
      this.waypointPulse = 0;
      this.stateStats = this._createEmptyStats();

      const startX = engine ? engine.player.x : this.bounds.left + this.bounds.width / 2;
      const startY = engine ? engine.player.y : this.bounds.canvasHeight - 96;
      this.taxi.reset(startX);
      if (level.id === 4 || level.id === 5) {
        this.taxi.resourceReserve = level.resourceReserve || 30;
        this.taxi.maxResourceReserve = level.resourceReserve || 30;
      }
      this.fares.reset(level);
      this.trafficMgr.reset(level, this.bounds);
      if (this.training) this.training.reset(level, startX, startY);

      this._seedEnvironment();
      this._seedExpressGates();
      this._seedRain();
    }

    update(dt, engine) {
      if (!this.level) {
        this.reset(engine.level, engine);
      }

      this.elapsed += dt;
      if (this.waypointPulse > 0) this.waypointPulse = Math.max(0, this.waypointPulse - dt);
      if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);

      const baseSpeed = this.level.scrollSpeed;
      this.taxi.update(dt, engine.player, baseSpeed);

      const speedFactor = this.taxi.getWorldSpeedFactor();
      const worldSpeed = baseSpeed * speedFactor;

      // Sync extra road scroll beyond GameEngine's base rate
      if (speedFactor !== 1.0) {
        engine.scrollOffset += baseSpeed * (speedFactor - 1.0) * dt;
      }

      if (this.taxi.shouldEmitExhaust(dt)) {
        this._spawnExhaustParticle(engine.player);
      }

      this._updateProps(dt, worldSpeed);
      this._updateCrosswalks(dt, worldSpeed);
      this._updateIntersection(dt, engine);
      this._updateExpressGates(dt, worldSpeed, engine);
      this._updateNightRain(dt, engine);
      this._updateNightResource(dt, engine);

      // Traffic, near-misses, collectibles & road hazards
      this.trafficMgr.update(dt, worldSpeed, engine.player, {
        onTrafficHit: (car, separation) => this._handleTrafficHit(car, separation, engine),
        onNearMiss: (car) => this._handleNearMiss(car, engine),
        onItemHit: (item, separation) => this._handleItemHit(item, separation, engine),
        onHazardWarning: (warning) => {
          const label = warning.type === "barrier"
            ? "ROAD CLOSURE AHEAD"
            : warning.type === "oil"
              ? "OIL PATCH AHEAD"
              : "CONES AHEAD";
          this._spawnPopup(warning.x, 94, label, warning.type === "oil" ? "#c084fc" : "#fb923c");
          this._playAudio("warning");
          this._syncHudNow(engine);
        },
        onHazardSpawn: (warning) => {
          this._spawnPopup(warning.x, 78, "SWITCH LANE!", "#facc15");
        },
      });

      // Pickup, delivery & per-fare deadlines
      this.fares.update(dt, worldSpeed, engine.player, this.bounds, {
        onPickup: (info) => {
          this.stateStats.pickups += 1;
          engine.score += info.points;
          this._playAudio("pickup");
          const tag = info.archetype.id === "STANDARD" ? "PICKUP!" : `${info.archetype.label}!`;
          this._spawnPopup(engine.player.x, engine.player.y - 36, `${tag} +${info.points}`, info.archetype.color);
          this._spawnBurst(engine.player.x, engine.player.y, info.archetype.color, 14);
          if (this.training) this.training.notifyPickup();
          this._syncHudNow(engine);
        },
        onDropoff: (info) => {
          this.stateStats.deliveries += 1;
          engine.faresCompleted += 1;
          engine.score += info.points;
          this._playAudio("dropoff");
          engine.timeRemaining = Math.min(this.level.timeLimit + 20, engine.timeRemaining + info.timeBonus);
          const streakTag = info.streak > 1 ? ` x${info.streak}` : "";
          this._spawnPopup(
            engine.player.x,
            engine.player.y - 40,
            `DROP! +${info.points}${streakTag} +${info.timeBonus}s`,
            "#4ade80"
          );
          this._spawnBurst(engine.player.x, engine.player.y, "#4ade80", info.fast ? 24 : 16);
          if (this.training) this.training.notifyDropoff(engine.faresCompleted, this.level.targetFares);
          this._syncHudNow(engine);

          if (engine.faresCompleted >= this.level.targetFares) {
            this.fares.activeBay = null;
            engine.completeLevel();
          }
        },
        onPickupExpired: () => {
          const msg = this.level.isTraining ? "TRY NEXT BAY!" : "FARE MISSED!";
          this._spawnPopup(this.bounds.left + this.bounds.width / 2, 120, msg, "#fb923c");
          this._syncHudNow(engine);
        },
        onDeliveryExpired: () => {
          if (this.level.isTraining) {
            // Guide-friendly training: gentle reset without harsh time penalty
            this._spawnPopup(engine.player.x, engine.player.y - 38, "TRY AGAIN!", "#facc15");
          } else {
            engine.timeRemaining = Math.max(0, engine.timeRemaining - 3);
            this._triggerShake(4, 0.2);
            this._spawnPopup(engine.player.x, engine.player.y - 38, "LATE! -3s", "#f87171");
          }
          this._syncHudNow(engine);
        },
      });

      if (this.training) {
        this.training.update(dt, engine.player, this.fares, engine, worldSpeed);
      }

      this._updateHornWaves(dt);
      this._updateParticles(dt);
      this._updatePopups(dt);

      // Update live hover reticle target
      if (engine.input && engine.input.pointer && engine.input.pointer.inside) {
        this.hoveredObject = this.hitTestObject(engine.input.pointer.x, engine.input.pointer.y);
      } else {
        this.hoveredObject = null;
      }

      this._pruneLockedTarget(engine.player);
    }

    updateAmbient(dt, level) {
      if (!this.level || this.level.id !== level.id) {
        this.reset(level, null);
      }
      this.elapsed += dt;
      const speed = level.scrollSpeed * 0.35;
      this._updateProps(dt, speed);
      this._updateCrosswalks(dt, speed);
      this.fares.updateAmbient(dt, speed);
    }

    _syncHudNow(engine) {
      if (engine && typeof engine._emitHudUpdate === "function") {
        engine._emitHudUpdate(true);
      }
    }

    _playAudio(effect) {
      if (this.audio) this.audio.playEffect(effect);
    }

    _handleTrafficHit(car, separation, engine) {
      const p = engine.player;
      const pushDir = p.x >= car.x ? 1 : -1;
      const isTraining = Boolean(this.level && this.level.isTraining);
      const res = this.taxi.applyCollisionDamage(isTraining ? 0 : 1, pushDir, p, this.bounds, separation);
      if (!res.damaged) return;

      this.stateStats.collisions += 1;
      this._triggerShake(isTraining ? 3.5 : 6.5, isTraining ? 0.18 : 0.28);
      if (isTraining) {
        this._spawnPopup(p.x, p.y - 34, "WATCH OUT!", "#facc15");
      } else {
        const fairNotice = this.level && this.level.hazardGrace ? "CRASH! -1 HP · 1s GRACE" : "CRASH! -1 HP";
        this._spawnPopup(p.x, p.y - 34, fairNotice, "#f87171");
      }
      this._spawnBurst((p.x + car.x) / 2, (p.y + car.y) / 2, isTraining ? "#facc15" : "#f87171", 12);
      if (!isTraining) this._playAudio("crash");
      this._syncHudNow(engine);

      if (res.destroyed) {
        engine.triggerGameOver("Taxi disabled! Too many traffic collisions.");
      }
    }

    _handleNearMiss(car, engine) {
      this.stateStats.nearMisses += 1;
      const pts = Math.round(TaxiRush.CONFIG.PLAYER.NEAR_MISS_SCORE * this.level.scoreMultiplier);
      engine.score += pts;
      this._spawnPopup((engine.player.x + car.x) / 2, engine.player.y - 18, `NEAR MISS! +${pts}`, "#38bdf8");
      this._spawnBurst((engine.player.x + car.x) / 2, engine.player.y, "#38bdf8", 7);
      this._playAudio("nearMiss");
      this._syncHudNow(engine);
    }

    _handleItemHit(item, separation, engine) {
      const p = engine.player;

      if (item.type === "coin") {
        if (!this.trafficMgr.transitionItem(item, "COLLECTED")) return;
        this._playAudio("coin");
        this.stateStats.itemsCollected += 1;
        const pts = Math.round(25 * this.level.scoreMultiplier);
        engine.score += pts;
        this._spawnPopup(item.x, item.y - 12, `+${pts}`, "#facc15");
        this._spawnBurst(item.x, item.y, "#fde047", 8);
        this._syncHudNow(engine);
      } else if (item.type === "fuel") {
        if (!this.trafficMgr.transitionItem(item, "COLLECTED")) return;
        this._playAudio("fuel");
        this.stateStats.itemsCollected += 1;
        engine.timeRemaining += 5;
        if (this.level && (this.level.id === 4 || this.level.id === 5)) {
          this.taxi.resourceReserve = Math.min(
            this.taxi.maxResourceReserve || this.level.resourceReserve || 30,
            (this.taxi.resourceReserve || 0) + 10
          );
        }
        const repaired = this.taxi.repair(1);
        this._spawnPopup(
          item.x,
          item.y - 16,
          repaired ? "+5s  +1 HP" : "+5s FUEL",
          "#4ade80"
        );
        this._spawnBurst(item.x, item.y, "#4ade80", 12);
        this._syncHudNow(engine);
      } else if (item.type === "boost") {
        if (!this.trafficMgr.transitionItem(item, "TRIGGERED")) return;
        this._playAudio("boost");
        this.taxi.applyBoost(2.0);
        this._spawnPopup(p.x, p.y - 30, "BOOST!", "#38bdf8");
        this._spawnBurst(item.x, item.y, "#38bdf8", 14);
      } else if (item.type === "oil") {
        if (!this.trafficMgr.transitionItem(item, "TRIGGERED")) return;
        this._playAudio("warning");
        this.taxi.applyOilSlip();
        if (this.level && (this.level.id === 4 || this.level.id === 5)) {
          this.taxi.applyRainSlip(1.8);
          this.stateStats.rainHydroplanes += 1;
        }
        this._spawnPopup(item.x, item.y - 20, "OIL SLICK!", "#c084fc");
        this._spawnBurst(item.x, item.y, "#a855f7", 10);
      } else if (item.type === "cone") {
        if (!this.trafficMgr.transitionItem(item, "HIT")) return;
        this.taxi.applySlow(0.7);
        this._triggerShake(3, 0.18);
        this._spawnPopup(item.x, item.y - 18, "SLOW!", "#fb923c");
        this._spawnBurst(item.x, item.y, "#f97316", 10);
      } else if (item.type === "barrier") {
        if (!this.trafficMgr.transitionItem(item, "HIT")) return;
        this._playAudio("crash");
        const pushDir = p.x >= item.x ? 1 : -1;
        const res = this.taxi.applyCollisionDamage(1, pushDir, p, this.bounds, separation);
        if (res.damaged) this.stateStats.collisions += 1;
        this._triggerShake(6, 0.25);
        this._spawnPopup(item.x, item.y - 20, "BARRIER! -1 HP", "#f87171");
        this._spawnBurst(item.x, item.y, "#facc15", 14);
        this._syncHudNow(engine);
        if (res.destroyed) {
          engine.triggerGameOver("Taxi disabled by a construction barrier!");
        }
      }
    }

    clearAutoTarget() {
      this.lockedTarget = null;
      this.laneSnapX = null;
    }

    getSteeringTarget(player, input) {
      if (this.laneSnapX !== null) {
        if (Math.abs(player.x - this.laneSnapX) < 6) {
          this.laneSnapX = null;
        } else {
          return { x: this.laneSnapX, y: player.y, snapOnlyX: true };
        }
      }

      if (this.lockedTarget) {
        if (this.lockedTarget.kind === "bay" && this.fares.activeBay) {
          const tx =
            this.fares.activeBay.side === "left"
              ? this.bounds.left + 32
              : this.bounds.right - 32;
          const ty = Math.max(
            60,
            Math.min(this.bounds.canvasHeight - 52, this.fares.activeBay.y + this.fares.activeBay.height / 2)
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

    hitTestObject(x, y) {
      if (!this.bounds) return null;
      return (
        this.fares.hitTest(x, y, this.bounds) ||
        this.trafficMgr.hitTest(x, y)
      );
    }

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
          this.fares.bayPulseTimer = 0.7;
          this._spawnPopup(hit.x, Math.max(30, hit.y - 42), hit.ref.type === "PICKUP" ? "TO PICKUP" : "TO DROP", hit.color);
          return;
        }

        if (hit.kind === "item") {
          const item = hit.ref;
          if (item.type === "coin" || item.type === "fuel" || item.type === "boost") {
            this.lockedTarget = { kind: "item", ref: item, label: hit.label, color: hit.color };
            if (this.training) this.training.notifyAction();
            this._spawnBurst(item.x, item.y, hit.color, 6);
            return;
          }

          if (item.type === "cone") {
            const dist = Math.hypot(item.x - engine.player.x, item.y - engine.player.y);
            if (dist <= TaxiRush.CONFIG.PLAYER.CONE_KICK_RANGE) {
              if (!this.trafficMgr.transitionItem(item, "KICKED")) return;
              this.stateStats.kicks += 1;
              item.vx = item.x >= engine.player.x ? 260 : -260;
              item.vy = -120;
              item.spin = 0;
              engine.score += Math.round(10 * this.level.scoreMultiplier);
              this._spawnPopup(item.x, item.y - 16, "KICK! +10", "#fb923c");
              this._spawnBurst(item.x, item.y, "#f97316", 10);
              this._syncHudNow(engine);
              return;
            }
            this.stateStats.blockedActions += 1;
          }

          // Distant cone, barrier, or oil slick -> steer to safe adjacent lane
          const dodgeLane = this.trafficMgr.pickAdjacentLane(item.x);
          const dodgeX = this.trafficMgr.getLaneCenter(dodgeLane);
          this.lockedTarget = {
            kind: "point",
            x: dodgeX,
            y: Math.max(80, Math.min(this.bounds.canvasHeight - 60, item.y)),
            label: "AVOID",
            color: hit.color,
          };
          this.waypointPulse = 0.6;
          this._spawnPopup(dodgeX, Math.max(40, item.y - 16), "AVOID", hit.color);
          return;
        }

        if (hit.kind === "car") {
          const outcome = this.trafficMgr.nudgeCar(hit.ref);
          if (outcome.yielded) {
            this._spawnPopup(hit.ref.x, hit.ref.y - 30, "YIELD!", "#fca5a5");
            this._spawnBurst(hit.ref.x, hit.ref.y, "#fde047", 6);
          } else if (outcome.blocked) {
            this.stateStats.blockedActions += 1;
            this._spawnPopup(hit.ref.x, hit.ref.y - 30, "BLOCKED", "#cbd5e1");
          }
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

      // Empty road waypoint
      const clampedX = Math.max(this.bounds.left + 28, Math.min(this.bounds.right - 28, x));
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

    triggerHorn(engine) {
      if (!engine || !this.bounds || !this.taxi.tryTriggerHorn()) return false;
      this._playAudio("horn");
      if (this.training) this.training.notifyAction();
      const cfg = TaxiRush.CONFIG.PLAYER;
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
      for (const car of this.trafficMgr.traffic) {
        if (Math.hypot(car.x - p.x, car.y - p.y) <= cfg.HORN_RADIUS + 35) {
          const outcome = this.trafficMgr.nudgeCar(car);
          if (outcome.yielded) {
            if (yielded === 0) this._spawnPopup(car.x, car.y - 30, "YIELD!", "#fca5a5");
            this._spawnBurst(car.x, car.y, "#fde047", 5);
            yielded += 1;
          } else if (outcome.blocked) {
            this.stateStats.blockedActions += 1;
            this._spawnPopup(car.x, car.y - 30, "BLOCKED", "#cbd5e1");
          }
        }
      }

      if (this.fares.activeBay && this.fares.activeBay.type === "PICKUP") {
        const bayX = this.fares.activeBay.side === "left" ? this.bounds.left + 32 : this.bounds.right - 32;
        if (Math.hypot(bayX - p.x, this.fares.activeBay.y - p.y) < 320) {
          this.fares.bayPulseTimer = 1.0;
          this._spawnPopup(bayX, Math.max(30, this.fares.activeBay.y - 12), "HERE!", "#facc15");
        }
      }

      if (yielded === 0) {
        this._spawnPopup(p.x, p.y - 34, "BEEP!", "#fef08a");
      }
      return true;
    }

    triggerDash(engine) {
      if (!engine || !this.taxi.tryTriggerDash()) return false;
      this._playAudio("boost");
      if (this.training) this.training.notifyAction();
      this._triggerShake(2.5, 0.14);
      this._spawnPopup(engine.player.x, engine.player.y - 34, "DASH!", "#38bdf8");
      this._spawnBurst(engine.player.x, engine.player.y + 22, "#38bdf8", 12);
      return true;
    }

    stepLane(direction, engine) {
      if (!this.bounds || !engine) return;
      if (this.training) this.training.notifyAction();
      const current = this.trafficMgr.getClosestLane(engine.player.x);
      const next = Math.max(0, Math.min(this.level.lanes - 1, current + direction));
      this.lockedTarget = null;
      this.laneSnapX = this.trafficMgr.getLaneCenter(next);
    }

    getShakeOffset() {
      if (this.shakeTimer <= 0) return { x: 0, y: 0 };
      const mag = this.shakeIntensity * (this.shakeTimer / 0.28);
      return {
        x: Math.round((Math.random() - 0.5) * 2 * mag),
        y: Math.round((Math.random() - 0.5) * 2 * mag),
      };
    }

    _pruneLockedTarget(player) {
      if (!this.lockedTarget) return;
      if (this.lockedTarget.kind === "item") {
        const it = this.lockedTarget.ref;
        const status = it ? (it.status || (it.collected || it.hit || it.triggered || it.kicked ? "DONE" : "ACTIVE")) : "DONE";
        if (!it || status !== "ACTIVE" || it.y > this.bounds.canvasHeight + 40) {
          this.lockedTarget = null;
        }
      } else if (this.lockedTarget.kind === "bay") {
        const b = this.fares.activeBay;
        if (!b || b !== this.lockedTarget.ref || b.triggered || b.status === "COMPLETED" || b.status === "EXPIRED") {
          this.lockedTarget = null;
        }
      } else if (this.lockedTarget.kind === "point") {
        if (Math.hypot(player.x - this.lockedTarget.x, player.y - this.lockedTarget.y) < 14) {
          this.lockedTarget = null;
        }
      }
    }

    // --- District Scenery & VFX helpers ---
    _seedEnvironment() {
      const h = this.bounds.canvasHeight;
      for (let y = 80; y < h + 160; y += 220) {
        this.crosswalks.push({ y, violated: false, ambered: false });
      }
      for (let y = -60; y < h + 80; y += 92) {
        this._pushPropRow(y);
      }
    }

    _pushPropRow(y) {
      const b = this.bounds;
      this.props.push({ kind: "lamp", side: "left", x: b.leftSidewalkX + 8, y: y + 18 });
      this.props.push({ kind: "lamp", side: "right", x: b.rightSidewalkX + b.sidewalkWidth - 24, y: y + 18 });
      this._pushDistrictProp("left", y);
      this._pushDistrictProp("right", y + 20);

      if (this.level.id === 3) {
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
      const variant = this.propSeed % 3;
      if (id === 1) kind = this.propSeed % 3 === 0 ? "tree" : "building_downtown";
      else if (id === 2) kind = this.propSeed % 2 === 0 ? "market" : this.propSeed % 3 === 0 ? "autumnTree" : "building_midtown";
      else if (id === 3) kind = this.propSeed % 4 === 0 ? "boat" : "buoy";
      else if (id === 4) kind = this.propSeed % 3 === 0 ? "radar" : "building_airport";
      else if (id === 5) kind = this.propSeed % 4 === 0 ? "tree" : "building_neon";

      const maxPropW = kind.startsWith("building") ? 68 : 48;
      const centeredX = xBase + Math.max(0, Math.floor((avail - Math.min(avail, maxPropW)) / 2));
      this.props.push({ kind, side, variant, x: centeredX, y });
    }

    _updateProps(dt, speed) {
      const h = this.bounds.canvasHeight;
      let minY = Infinity;
      for (const prop of this.props) {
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
      for (const cw of this.crosswalks) cw.y += speed * dt;
      this.crosswalks = this.crosswalks.filter((cw) => cw.y < h + 60);
      const topY = this.crosswalks.reduce((min, cw) => Math.min(min, cw.y), h);
      if (topY > 170) this.crosswalks.push({ y: -50, violated: false, ambered: false });
    }

    _seedRain() {
      this.rainDrops = [];
      if (!this.level || (this.level.id !== 4 && this.level.id !== 5)) return;
      const drops = this.level.id === 5 ? 52 : 38;
      for (let i = 0; i < drops; i++) {
        this.rainDrops.push({
          x: Math.random() * this.bounds.canvasWidth,
          y: Math.random() * this.bounds.canvasHeight,
          length: 8 + Math.random() * 12,
          speed: 280 + Math.random() * 180,
        });
      }
    }

    _updateNightRain(dt, engine) {
      if (!this.level || (this.level.id !== 4 && this.level.id !== 5)) return;
      this.taxi.applyRainSlip(1.5);
      for (const drop of this.rainDrops) {
        drop.x -= 70 * dt;
        drop.y += drop.speed * dt;
        if (drop.y > this.bounds.canvasHeight + 20) {
          drop.y = -20;
          drop.x = Math.random() * this.bounds.canvasWidth;
        }
        if (drop.x < -20) drop.x = this.bounds.canvasWidth + 20;
      }
      if (Math.random() < dt * 0.18) {
        this.stateStats.rainHydroplanes += 1;
        this.taxi.applyRainSlip(2);
      }
    }

    _updateNightResource(dt, engine) {
      if (!this.level || (this.level.id !== 4 && this.level.id !== 5)) return;
      const drain = this.level.resourceDrain || 0.72;
      this.taxi.resourceReserve = Math.max(0, (this.taxi.resourceReserve || 0) - drain * dt);
      if (this.taxi.resourceReserve <= 0 && this.stateStats.resourceDepleted === 0) {
        this.stateStats.resourceDepleted = 1;
        engine.triggerGameOver("Reserve depleted! Collect fuel before the final route reserve reaches zero.");
      }
    }

    _getExpressGateSpacing() {
      return this.level ? this.level.scrollSpeed * 2 : 600;
    }

    _getExpressGateTimer(y) {
      if (!this.level || !this.level.gateWindow) return null;
      const speed = Math.max(1, this.level.scrollSpeed);
      const timeToExit = Math.max(0, (this.bounds.canvasHeight + 30 - y) / speed);
      return this.level.gateWindow + timeToExit;
    }

    _seedExpressGates() {
      if (!this.level || (this.level.id !== 3 && this.level.id !== 4 && this.level.id !== 5)) return;
      const lanes = this.level.lanes;
      const count = this.level.id === 5 ? 5 : this.level.id === 4 ? 4 : 3;
      const spacing = this._getExpressGateSpacing();
      this.expressGates = [];
      for (let i = 0; i < count; i++) {
        const y = 150 - i * spacing;
        this.expressGates.push({
          y,
          lane: (i * 2 + 1) % lanes,
          resolved: false,
          timer: this._getExpressGateTimer(y),
        });
      }
    }

    _updateExpressGates(dt, speed, engine) {
      if (!this.level || (this.level.id !== 3 && this.level.id !== 4 && this.level.id !== 5)) return;

      for (const gate of this.expressGates) {
        gate.y += speed * dt;
        if (gate.resolved) continue;
        if (typeof gate.timer === "number") {
          gate.timer = Math.max(0, gate.timer - dt);
          if (gate.timer <= 0 && gate.y < this.bounds.canvasHeight + 30) {
            gate.resolved = true;
            this.stateStats.expressGateMisses += 1;
            engine.timeRemaining = Math.max(0, engine.timeRemaining - 3);
            this._spawnPopup(this.trafficMgr.getLaneCenter(gate.lane), 120, "GATE EXPIRED! -3s", "#f87171");
            this._syncHudNow(engine);
            continue;
          }
        }

        const gateTop = gate.y - 30;
        const gateBottom = gate.y + 30;
        const player = engine.player;
        const inGate = player.y + player.height / 2 >= gateTop && player.y - player.height / 2 <= gateBottom;

        if (inGate) {
          const lane = this.trafficMgr.getClosestLane(player.x);
          gate.resolved = true;
          if (lane === gate.lane) {
            this.stateStats.expressGatesCleared += 1;
            this._playAudio("gate");
            const pts = 100 * this.level.scoreMultiplier;
            engine.score += Math.round(pts);
            this.taxi.applyBoost(0.9);
            this._spawnPopup(player.x, player.y - 40, `EXPRESS GATE +${Math.round(pts)}`, "#22d3ee");
            this._spawnBurst(player.x, player.y, "#22d3ee", 14);
          } else {
            this.stateStats.expressGateMisses += 1;
            this._playAudio("gateMiss");
            engine.timeRemaining = Math.max(0, engine.timeRemaining - 1);
            this._spawnPopup(player.x, player.y - 40, "WRONG GATE! -1s", "#fb923c");
            this._triggerShake(3, 0.16);
          }
          this._syncHudNow(engine);
        }
      }

      const passed = this.expressGates.find((gate) => gate.y > this.bounds.canvasHeight + 80);
      if (passed) {
        const laneIndex = Math.floor(Math.random() * this.level.lanes);
        const remaining = this.expressGates.filter((gate) => gate !== passed);
        const tailY = remaining.reduce((minY, gate) => Math.min(minY, gate.y), Infinity);
        const nextY = (Number.isFinite(tailY) ? tailY : 150) - this._getExpressGateSpacing();
        this.expressGates = remaining;
        this.expressGates.push({
          y: nextY,
          lane: laneIndex,
          resolved: false,
          timer: this._getExpressGateTimer(nextY),
        });
      }
    }

    getIntersectionPhase() {
      return this.intersectionPhase || "GREEN";
    }

    isIntersectionRed() {
      return this.level && this.level.intersectionEnabled && this.getIntersectionPhase() === "RED";
    }

    _updateIntersection(dt, engine) {
      if (!this.level || !this.level.intersectionEnabled) {
        this.intersectionPhase = "GREEN";
        return;
      }

      const cycle = this.level.intersectionCycle || 11;
      const phaseTime = this.elapsed % cycle;
      this.intersectionPhase = phaseTime < 5.5 ? "GREEN" : phaseTime < 6.7 ? "AMBER" : "RED";
      if (this.intersectionPhase === "AMBER" && phaseTime - dt < 5.5) this._playAudio("warning");

      const playerBox = TaxiRush.Collision.getSpriteBox(engine.player, 2, 2);
      for (const cw of this.crosswalks) {
        const stopTop = cw.y - 8;
        const stopBottom = cw.y + 32;
        const inIntersection =
          playerBox.right > this.bounds.left &&
          playerBox.left < this.bounds.right &&
          playerBox.bottom > stopTop &&
          playerBox.top < stopBottom;
        if (this.intersectionPhase === "AMBER" && inIntersection && !cw.ambered) {
          cw.ambered = true;
          this.stateStats.amberSlowdowns += 1;
          this.taxi.applySlow(0.45);
          this._spawnPopup(engine.player.x, engine.player.y - 38, "AMBER · SLOW", "#facc15");
        } else if (this.intersectionPhase === "RED" && inIntersection && !cw.violated) {
          cw.violated = true;
          this.stateStats.redLightViolations += 1;
          this._playAudio("crash");
          engine.score = Math.max(0, engine.score - 50);
          engine.timeRemaining = Math.max(0, engine.timeRemaining - 2);
          this._triggerShake(5, 0.22);
          this._spawnPopup(engine.player.x, engine.player.y - 38, "RED LIGHT! -50  -2s", "#f87171");
          this._syncHudNow(engine);
        }
      }
    }

    _updateHornWaves(dt) {
      for (const w of this.hornWaves) {
        w.life -= dt;
        const progress = 1 - Math.max(0, w.life / w.maxLife);
        w.radius = 18 + (w.maxRadius - 18) * progress;
      }
      this.hornWaves = this.hornWaves.filter((w) => w.life > 0);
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
      const isBoost = this.taxi.isBoosted();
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
      this.popups.push({ x, y, text, color, life: 0.95, maxLife: 0.95 });
    }

    _triggerShake(intensity, duration) {
      this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
      this.shakeTimer = Math.max(this.shakeTimer, duration);
    }
  }

  function optsFrom(options) {
    return options && typeof options === "object" ? options : {};
  }

  TaxiRush.WorldSystem = WorldSystem;
})(window);
