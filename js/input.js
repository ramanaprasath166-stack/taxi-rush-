(function (global) {
  "use strict";

  const TaxiRush = (global.TaxiRush = global.TaxiRush || {});

  const PREVENT_SCROLL_KEYS = new Set([
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "Space",
  ]);

  const MOVE_KEYS = new Set([
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "KeyW",
    "KeyA",
    "KeyS",
    "KeyD",
  ]);

  /**
   * Reusable keyboard + mouse/pointer input manager.
   * Maps pointer events into exact logical 800x500 canvas coordinates,
   * supports seamless switching between keyboard and mouse steering,
   * and exposes high-level actions for player abilities and object clicks.
   */
  class InputManager {
    constructor(target, canvas) {
      this.target = target || global;
      this.canvas = canvas || null;
      this.keys = new Set();
      this.actionHandlers = new Map();
      this.pointerClickHandlers = [];
      this.contextHandlers = [];

      this.activeDevice = "keyboard"; // "keyboard" | "mouse"
      this.mouseMode = "follow"; // "follow" | "drag"

      this.pointer = {
        x: TaxiRush.CONFIG.CANVAS_WIDTH / 2,
        y: TaxiRush.CONFIG.CANVAS_HEIGHT - 120,
        inside: false,
        down: false,
        hasMoved: false,
      };

      this._onKeyDown = this._handleKeyDown.bind(this);
      this._onKeyUp = this._handleKeyUp.bind(this);
      this._onBlur = this._handleBlur.bind(this);

      this.target.addEventListener("keydown", this._onKeyDown);
      this.target.addEventListener("keyup", this._onKeyUp);
      this.target.addEventListener("blur", this._onBlur);

      if (this.canvas) {
        this._bindCanvas(this.canvas);
      }
    }

    attachCanvas(canvas) {
      if (this.canvas) {
        this._unbindCanvas(this.canvas);
      }
      this.canvas = canvas;
      if (canvas) {
        this._bindCanvas(canvas);
      }
    }

    onAction(actionName, handler) {
      this.actionHandlers.set(actionName, handler);
    }

    onPointerClick(handler) {
      if (typeof handler === "function") {
        this.pointerClickHandlers.push(handler);
      }
    }

    onRightClick(handler) {
      if (typeof handler === "function") {
        this.contextHandlers.push(handler);
      }
    }

    isDown(code) {
      return this.keys.has(code);
    }

    setMouseMode(mode) {
      this.mouseMode = mode === "drag" ? "drag" : "follow";
      return this.mouseMode;
    }

    toggleMouseMode() {
      this.mouseMode = this.mouseMode === "follow" ? "drag" : "follow";
      return this.mouseMode;
    }

    isMouseSteeringActive() {
      if (!this.pointer.inside || !this.pointer.hasMoved) {
        return false;
      }
      if (this.mouseMode === "drag") {
        return this.pointer.down;
      }
      return this.activeDevice === "mouse";
    }

    getMoveVector() {
      let x = 0;
      let y = 0;

      if (this.isDown("ArrowLeft") || this.isDown("KeyA")) x -= 1;
      if (this.isDown("ArrowRight") || this.isDown("KeyD")) x += 1;
      if (this.isDown("ArrowUp") || this.isDown("KeyW")) y -= 1;
      if (this.isDown("ArrowDown") || this.isDown("KeyS")) y += 1;

      if (x !== 0 && y !== 0) {
        const inv = 1 / Math.SQRT2;
        x *= inv;
        y *= inv;
      }

      return { x, y };
    }

    _toCanvasCoords(event) {
      const rect = this.canvas.getBoundingClientRect();
      const cw = TaxiRush.CONFIG.CANVAS_WIDTH;
      const ch = TaxiRush.CONFIG.CANVAS_HEIGHT;

      if (rect.width <= 0 || rect.height <= 0) {
        return { x: cw / 2, y: ch / 2 };
      }

      const x = ((event.clientX - rect.left) / rect.width) * cw;
      const y = ((event.clientY - rect.top) / rect.height) * ch;
      return {
        x: Math.max(0, Math.min(cw, x)),
        y: Math.max(0, Math.min(ch, y)),
      };
    }

    _bindCanvas(canvas) {
      this._onPointerMove = (e) => {
        const pt = this._toCanvasCoords(e);
        this.pointer.x = pt.x;
        this.pointer.y = pt.y;
        this.pointer.inside = true;
        this.pointer.hasMoved = true;

        // Only claim mouse steering when no movement key is actively held
        const move = this.getMoveVector();
        if (move.x === 0 && move.y === 0) {
          if (this.mouseMode === "follow" || this.pointer.down) {
            this.activeDevice = "mouse";
          }
        }
      };

      this._onPointerDown = (e) => {
        const pt = this._toCanvasCoords(e);
        this.pointer.x = pt.x;
        this.pointer.y = pt.y;
        this.pointer.inside = true;
        this.pointer.hasMoved = true;

        if (e.button === 2) {
          e.preventDefault();
          for (const handler of this.contextHandlers) {
            handler(pt.x, pt.y, e);
          }
          return;
        }

        if (e.button !== 0 && e.pointerType === "mouse") {
          return;
        }

        this.pointer.down = true;
        this.activeDevice = "mouse";

        for (const handler of this.pointerClickHandlers) {
          handler(pt.x, pt.y, e);
        }
      };

      this._onPointerUp = () => {
        this.pointer.down = false;
      };

      this._onPointerLeave = () => {
        this.pointer.inside = false;
        this.pointer.down = false;
      };

      this._onContextMenu = (e) => {
        e.preventDefault();
      };

      canvas.addEventListener("pointermove", this._onPointerMove);
      canvas.addEventListener("pointerdown", this._onPointerDown);
      canvas.addEventListener("pointerleave", this._onPointerLeave);
      canvas.addEventListener("pointercancel", this._onPointerLeave);
      canvas.addEventListener("contextmenu", this._onContextMenu);
      this.target.addEventListener("pointerup", this._onPointerUp);
    }

    _unbindCanvas(canvas) {
      if (!this._onPointerMove) return;
      canvas.removeEventListener("pointermove", this._onPointerMove);
      canvas.removeEventListener("pointerdown", this._onPointerDown);
      canvas.removeEventListener("pointerleave", this._onPointerLeave);
      canvas.removeEventListener("pointercancel", this._onPointerLeave);
      canvas.removeEventListener("contextmenu", this._onContextMenu);
      this.target.removeEventListener("pointerup", this._onPointerUp);
    }

    _emit(actionName, payload) {
      const handler = this.actionHandlers.get(actionName);
      if (typeof handler === "function") {
        handler(payload);
      }
    }

    _handleKeyDown(event) {
      const code = event.code;
      const isInteractiveElement =
        event.target &&
        (event.target.tagName === "BUTTON" ||
          event.target.tagName === "INPUT" ||
          event.target.tagName === "SELECT" ||
          event.target.tagName === "TEXTAREA");

      if (PREVENT_SCROLL_KEYS.has(code) && !(code === "Space" && isInteractiveElement)) {
        event.preventDefault();
      }

      if (code === "F3") {
        event.preventDefault();
      }

      const isRepeat = event.repeat;
      this.keys.add(code);

      if (MOVE_KEYS.has(code)) {
        this.activeDevice = "keyboard";
        this._emit("keyboardMove");
      }

      if (isRepeat) {
        return;
      }

      if (code === "KeyP" || code === "Escape") {
        this._emit("pause");
      } else if (code === "KeyR") {
        this._emit("restart");
      } else if (code === "F3") {
        this._emit("toggleDebug");
      } else if (code === "KeyM") {
        this._emit("toggleMouseMode");
      } else if (code === "KeyT") {
        this._emit("toggleTips");
      } else if (code === "KeyQ") {
        this.activeDevice = "keyboard";
        this._emit("laneLeft");
      } else if (code === "KeyE") {
        this.activeDevice = "keyboard";
        this._emit("laneRight");
      } else if (code === "ShiftLeft" || code === "ShiftRight") {
        this._emit("dash");
      } else if (code === "KeyH") {
        this._emit("horn");
      } else if (code === "Space" && !isInteractiveElement) {
        this._emit("space");
      } else if (code === "Enter" && !isInteractiveElement) {
        this._emit("confirm");
      }
    }

    _handleKeyUp(event) {
      this.keys.delete(event.code);
    }

    _handleBlur() {
      this.keys.clear();
      this.pointer.down = false;
      this.pointer.inside = false;
    }

    destroy() {
      this.target.removeEventListener("keydown", this._onKeyDown);
      this.target.removeEventListener("keyup", this._onKeyUp);
      this.target.removeEventListener("blur", this._onBlur);
      if (this.canvas) {
        this._unbindCanvas(this.canvas);
      }
      this.keys.clear();
      this.actionHandlers.clear();
      this.pointerClickHandlers = [];
      this.contextHandlers = [];
    }
  }

  TaxiRush.InputManager = InputManager;
})(window);
