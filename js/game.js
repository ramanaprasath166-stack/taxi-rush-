(function (global) {
  "use strict";

  const TaxiRush = (global.TaxiRush = global.TaxiRush || {});

  /**
   * Reusable fixed-timestep game loop and 5-level state machine.
   * Future phases register gameplay systems via registerSystem({ reset, update, render }).
   */
  class GameEngine {
    constructor(options) {
      this.config = TaxiRush.CONFIG;
      this.levels = TaxiRush.LEVELS;
      this.renderer = options.renderer;
      this.input = options.input;
      this.callbacks = options.callbacks || {};

      this.systems = [];
      this.state = this.config.STATES.TITLE;
      this.currentLevelIndex = 0;
      this.selectedLevelIndex = 0;
      this.level = this.levels[0];

      // Shared run stats
      this.score = 0;
      this.levelStartScore = 0;
      this.faresCompleted = 0;
      this.timeRemaining = this.level.timeLimit;
      this.scrollOffset = 0;
      this.endReason = "";
      this.showDebug = false;
      this.world = options.world || null;
      this.progression = options.progression || (TaxiRush.ProgressionManager ? new TaxiRush.ProgressionManager(this.levels.length) : null);
      this.lastResult = null;

      // Placeholder player state (swapped/extended in Phase 2)
      this.player = this._createInitialPlayer(this.level);

      // Loop telemetry
      this.rafId = null;
      this.running = false;
      this.lastTimestamp = 0;
      this.accumulator = 0;
      this.lastDt = 0;
      this.frameCount = 0;
      this.fixedTicks = 0;
      this.fps = 60;
      this._fpsTimer = 0;
      this._fpsFrames = 0;
      this._hudTimer = 0;

      this._loop = this._loop.bind(this);
      this._bindActions();
      this._emitStateChange();
      this._emitHudUpdate(true);
    }

    registerSystem(system) {
      if (system && typeof system === "object") {
        this.systems.push(system);
        if (!this.world && typeof system.getLayout === "function") {
          this.world = system;
        }
      }
      return this;
    }

    startLoop() {
      if (this.running) {
        return;
      }
      this.running = true;
      this.lastTimestamp = 0;
      this.accumulator = 0;
      this.rafId = global.requestAnimationFrame(this._loop);
    }

    stopLoop() {
      this.running = false;
      if (this.rafId !== null) {
        global.cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }

    selectLevel(index) {
      const clamped = this._clampLevelIndex(index);
      this.selectedLevelIndex = clamped;
      this.loadLevel(clamped, { keepState: this.state === this.config.STATES.TITLE });
    }

    loadLevel(index, options) {
      const opts = options || {};
      const clamped = this._clampLevelIndex(index);

      if (opts.enforceUnlock && this.progression && !this.progression.isLevelUnlocked(clamped)) {
        return false;
      }

      this.currentLevelIndex = clamped;
      this.selectedLevelIndex = clamped;
      this.level = TaxiRush.getLevelByIndex(clamped);
      this.levelStartScore = this.score;
      this.faresCompleted = 0;
      this.timeRemaining = this.level.timeLimit;
      this.scrollOffset = 0;
      this.endReason = "";
      this.lastResult = null;
      this.player = this._createInitialPlayer(this.level);
      this.accumulator = 0;

      for (const system of this.systems) {
        if (typeof system.reset === "function") {
          system.reset(this.level, this);
        }
      }

      if (typeof this.callbacks.onLevelLoad === "function") {
        this.callbacks.onLevelLoad(this.level, this.currentLevelIndex);
      }

      if (!opts.keepState) {
        this._setState(this.config.STATES.PLAYING);
      } else {
        this._emitStateChange();
      }

      this._emitHudUpdate(true);
      this._render();
      return true;
    }

    startGame(levelIndex) {
      const targetIndex =
        typeof levelIndex === "number" ? levelIndex : this.selectedLevelIndex;
      const safeIndex =
        this.progression && !this.progression.isLevelUnlocked(targetIndex)
          ? Math.max(0, this.progression.getUnlockedLevel() - 1)
          : targetIndex;
      this.score = 0;
      this.loadLevel(safeIndex, { keepState: false });
    }

    restartLevel() {
      this.score = this.levelStartScore;
      this.loadLevel(this.currentLevelIndex, { keepState: false });
    }

    nextLevel() {
      if (this.currentLevelIndex + 1 < this.levels.length) {
        this.loadLevel(this.currentLevelIndex + 1, { keepState: false });
      } else {
        this._setState(this.config.STATES.VICTORY);
      }
    }

    completeLevel() {
      if (this.state !== this.config.STATES.PLAYING) {
        return;
      }

      if (this.progression) {
        const result = this.progression.evaluateAndRecordWin(this.level, this, this.world);
        this.score = result.finalScore;
        this.lastResult = result;
      }

      if (this.currentLevelIndex + 1 >= this.levels.length) {
        const bonus = this.lastResult && this.lastResult.objectives
          ? this.lastResult.objectives.find((objective) => objective.id === "GRAND_CHALLENGE")
          : null;
        this.endReason = bonus && bonus.done
          ? "Grand Challenge cleared perfectly — all five missions and every final-stage rule completed!"
          : "Grand Taxi Challenge cleared — all five missions completed!";
        this._setState(this.config.STATES.VICTORY);
      } else {
        const unlockedMsg =
          this.lastResult && this.lastResult.newlyUnlockedLevel
            ? `Level ${this.lastResult.newlyUnlockedLevel} unlocked!`
            : `Ready for Level ${this.currentLevelIndex + 2}.`;
        this.endReason = `${this.level.name} cleared. ${unlockedMsg}`;
        this._setState(this.config.STATES.LEVEL_COMPLETE);
      }
      this._emitHudUpdate(true);
    }

    triggerGameOver(reason) {
      if (this.state !== this.config.STATES.PLAYING) {
        return;
      }
      this.endReason = reason || "Time expired before reaching the target.";
      if (this.progression) {
        this.lastResult = this.progression.evaluateLoss(this.level, this, this.world, this.endReason);
      }
      this._setState(this.config.STATES.GAME_OVER);
      this._emitHudUpdate(true);
    }

    togglePause() {
      const STATES = this.config.STATES;
      if (this.state === STATES.PLAYING) {
        this._setState(STATES.PAUSED);
      } else if (this.state === STATES.PAUSED) {
        this.lastTimestamp = 0;
        this._setState(STATES.PLAYING);
      }
      this._emitHudUpdate(true);
    }

    returnToTitle() {
      this.endReason = "";
      this.selectedLevelIndex = this.currentLevelIndex;
      this.loadLevel(this.currentLevelIndex, { keepState: true });
      this._setState(this.config.STATES.TITLE);
      this._emitHudUpdate(true);
    }

    toggleDebug() {
      this.showDebug = !this.showDebug;
      this._emitHudUpdate(true);
      this._render();
    }

    getSnapshot() {
      return {
        state: this.state,
        levelIndex: this.currentLevelIndex,
        level: this.level,
        score: this.score,
        faresCompleted: this.faresCompleted,
        timeRemaining: this.timeRemaining,
        scrollOffset: this.scrollOffset,
        player: this.player,
        world: this.world,
        progression: this.progression,
        lastResult: this.lastResult,
        input: this.input,
        systems: this.systems,
        fps: this.fps,
        lastDt: this.lastDt,
        frameCount: this.frameCount,
        fixedTicks: this.fixedTicks,
        showDebug: this.showDebug,
        endReason: this.endReason,
      };
    }

    destroy() {
      this.stopLoop();
      if (this.input && typeof this.input.destroy === "function") {
        this.input.destroy();
      }
    }

    _bindActions() {
      if (!this.input) {
        return;
      }

      this.input.onAction("pause", () => this.togglePause());
      this.input.onAction("restart", () => {
        if (this.state !== this.config.STATES.TITLE) {
          this.restartLevel();
        }
      });
      this.input.onAction("toggleDebug", () => this.toggleDebug());
      this.input.onAction("keyboardMove", () => {
        if (this.world && typeof this.world.clearAutoTarget === "function") {
          this.world.clearAutoTarget();
        }
      });
      this.input.onAction("laneLeft", () => {
        if (this.state === this.config.STATES.PLAYING && this.world && typeof this.world.stepLane === "function") {
          this.world.stepLane(-1, this);
        }
      });
      this.input.onAction("laneRight", () => {
        if (this.state === this.config.STATES.PLAYING && this.world && typeof this.world.stepLane === "function") {
          this.world.stepLane(1, this);
        }
      });
      this.input.onAction("horn", () => {
        if (this.state === this.config.STATES.PLAYING && this.world && typeof this.world.triggerHorn === "function") {
          this.world.triggerHorn(this);
        }
      });
      this.input.onAction("dash", () => {
        if (this.state === this.config.STATES.PLAYING && this.world && typeof this.world.triggerDash === "function") {
          this.world.triggerDash(this);
        }
      });
      this.input.onAction("toggleMouseMode", () => {
        if (typeof this.input.toggleMouseMode === "function") {
          this.input.toggleMouseMode();
          this._emitHudUpdate(true);
        }
      });
      this.input.onAction("toggleTips", () => {
        if (this.world && this.world.training && typeof this.world.training.toggleVisible === "function") {
          this.world.training.toggleVisible();
          this._render();
        }
      });
      this.input.onAction("space", () => {
        const STATES = this.config.STATES;
        if (this.state === STATES.PLAYING) {
          if (this.world && typeof this.world.triggerHorn === "function") {
            this.world.triggerHorn(this);
          }
        } else {
          this._handleConfirmAction();
        }
      });
      this.input.onAction("confirm", () => this._handleConfirmAction());

      if (typeof this.input.onPointerClick === "function") {
        this.input.onPointerClick((x, y) => {
          if (this.state === this.config.STATES.PLAYING && this.world && typeof this.world.handlePointerClick === "function") {
            this.world.handlePointerClick(x, y, this);
          }
        });
      }

      if (typeof this.input.onRightClick === "function") {
        this.input.onRightClick(() => {
          if (this.state === this.config.STATES.PLAYING && this.world && typeof this.world.triggerHorn === "function") {
            this.world.triggerHorn(this);
          }
        });
      }
    }

    _handleConfirmAction() {
      const STATES = this.config.STATES;
      if (this.state === STATES.TITLE) {
        this.startGame(this.selectedLevelIndex);
      } else if (this.state === STATES.PAUSED) {
        this.togglePause();
      } else if (this.state === STATES.LEVEL_COMPLETE) {
        this.nextLevel();
      } else if (this.state === STATES.GAME_OVER) {
        this.restartLevel();
      } else if (this.state === STATES.VICTORY) {
        this.startGame(0);
      }
    }

    _loop(timestamp) {
      if (!this.running) {
        return;
      }

      if (this.lastTimestamp === 0) {
        this.lastTimestamp = timestamp;
      }

      const rawDt = (timestamp - this.lastTimestamp) / 1000;
      this.lastTimestamp = timestamp;

      // Clamp delta time so tab switches never cause physics spikes
      const dt = Math.max(0, Math.min(rawDt, this.config.MAX_DELTA));
      this.lastDt = dt;
      this.frameCount += 1;

      this._fpsTimer += rawDt;
      this._fpsFrames += 1;
      if (this._fpsTimer >= 0.4) {
        this.fps = this._fpsFrames / this._fpsTimer;
        this._fpsTimer = 0;
        this._fpsFrames = 0;
      }

      // Fixed-timestep update loop for consistent simulation across refresh rates
      this.accumulator += dt;
      const step = this.config.FIXED_STEP;
      let steps = 0;

      while (this.accumulator >= step && steps < this.config.MAX_STEPS_PER_FRAME) {
        this._fixedUpdate(step);
        this.accumulator -= step;
        steps += 1;
      }

      if (
        this.state === this.config.STATES.TITLE ||
        this.state === this.config.STATES.PLAYING
      ) {
        this._render();
      }

      this._hudTimer += dt;
      if (this._hudTimer >= 0.08) {
        this._hudTimer = 0;
        this._emitHudUpdate(false);
      }

      this.rafId = global.requestAnimationFrame(this._loop);
    }

    _fixedUpdate(dt) {
      const STATES = this.config.STATES;

      // Gentle ambient road scroll on the title screen to keep the canvas alive
      if (this.state === STATES.TITLE) {
        this.scrollOffset += this.level.scrollSpeed * 0.35 * dt;
        if (this.world && typeof this.world.updateAmbient === "function") {
          this.world.updateAmbient(dt, this.level);
        }
        return;
      }

      if (this.state !== STATES.PLAYING) {
        return;
      }

      this.fixedTicks += 1;
      this.scrollOffset += this.level.scrollSpeed * dt;

      this._updatePlaceholderPlayer(dt);

      // Delegate fixed-step updates to any registered Phase 2+ systems
      for (const system of this.systems) {
        if (typeof system.update === "function") {
          system.update(dt, this);
        }
      }

      // Level timer countdown
      this.timeRemaining = Math.max(0, this.timeRemaining - dt);
      if (this.timeRemaining <= 0) {
        this.triggerGameOver("Time expired! Press Restart to run this level again.");
      }
    }

    _updatePlaceholderPlayer(dt) {
      const p = this.player;
      const cfg = this.config.PLAYER;
      p.prevX = p.x;
      p.prevY = p.y;
      const move = this.input ? this.input.getMoveVector() : { x: 0, y: 0 };
      let targetVx = 0;
      let targetVy = 0;

      if (move.x !== 0 || move.y !== 0) {
        // Responsive manual keyboard steering takes immediate priority
        if (this.world && typeof this.world.clearAutoTarget === "function") {
          this.world.clearAutoTarget();
        }
        targetVx = move.x * p.speed;
        targetVy = move.y * p.speed;
      } else if (this.world && typeof this.world.getSteeringTarget === "function") {
        const target = this.world.getSteeringTarget(p, this.input);
        if (target) {
          const dx = target.x - p.x;
          const dy = target.snapOnlyX ? 0 : target.y - p.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 4) {
            const arriveScale = dist < 44 ? dist / 44 : 1;
            const speed = p.speed * Math.max(0.28, arriveScale);
            targetVx = (dx / dist) * speed;
            targetVy = (dy / dist) * speed;
          }
        }
      }

      // Smooth acceleration & crisp counter-steering deceleration
      const accelRate = (targetVx !== 0 || targetVy !== 0) ? cfg.ACCEL : cfg.DECEL;
      const maxDeltaV = accelRate * dt;
      const dvx = targetVx - p.vx;
      const dvy = targetVy - p.vy;
      const dvLen = Math.hypot(dvx, dvy);

      if (dvLen <= maxDeltaV) {
        p.vx = targetVx;
        p.vy = targetVy;
      } else {
        p.vx += (dvx / dvLen) * maxDeltaV;
        p.vy += (dvy / dvLen) * maxDeltaV;
      }

      const bounds = TaxiRush.getRoadBounds(this.level, this.config.CANVAS_WIDTH);
      const halfW = p.width / 2;
      const halfH = p.height / 2;
      const minX = bounds.left + 12 + halfW;
      const maxX = bounds.right - 12 - halfW;
      const minY = halfH + 24;
      const maxY = this.config.CANVAS_HEIGHT - halfH - 18;

      p.x = Math.max(minX, Math.min(maxX, p.x + p.vx * dt));
      p.y = Math.max(minY, Math.min(maxY, p.y + p.vy * dt));
    }

    _render() {
      if (this.renderer) {
        this.renderer.render(this.getSnapshot());
      }
    }

    _createInitialPlayer(level) {
      const p = this.config.PLAYER;
      const bounds = TaxiRush.getRoadBounds(level, this.config.CANVAS_WIDTH);
      return {
        x: bounds.left + bounds.width / 2,
        y: this.config.CANVAS_HEIGHT - p.START_Y_OFFSET,
        prevX: bounds.left + bounds.width / 2,
        prevY: this.config.CANVAS_HEIGHT - p.START_Y_OFFSET,
        vx: 0,
        vy: 0,
        width: p.WIDTH,
        height: p.HEIGHT,
        speed: p.SPEED,
      };
    }

    _clampLevelIndex(index) {
      return Math.max(0, Math.min(this.levels.length - 1, Math.floor(index)));
    }

    _setState(nextState) {
      if (this.state === nextState) {
        return;
      }
      this.state = nextState;
      this._emitStateChange();
      if (
        nextState !== this.config.STATES.TITLE &&
        nextState !== this.config.STATES.PLAYING
      ) {
        this._render();
      }
    }

    _emitStateChange() {
      if (typeof this.callbacks.onStateChange === "function") {
        this.callbacks.onStateChange(this.state, this);
      }
    }

    _emitHudUpdate(force) {
      if (typeof this.callbacks.onHudUpdate === "function") {
        this.callbacks.onHudUpdate(this.getSnapshot(), force);
      }
    }
  }

  TaxiRush.GameEngine = GameEngine;
})(window);
