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

  /**
   * Reusable keyboard input handler.
   * Tracks held keys and exposes high-level actions for the game loop.
   */
  class InputManager {
    constructor(target) {
      this.target = target || global;
      this.keys = new Set();
      this.actionHandlers = new Map();

      this._onKeyDown = this._handleKeyDown.bind(this);
      this._onKeyUp = this._handleKeyUp.bind(this);
      this._onBlur = this._handleBlur.bind(this);

      this.target.addEventListener("keydown", this._onKeyDown);
      this.target.addEventListener("keyup", this._onKeyUp);
      this.target.addEventListener("blur", this._onBlur);
    }

    onAction(actionName, handler) {
      this.actionHandlers.set(actionName, handler);
    }

    isDown(code) {
      return this.keys.has(code);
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

    _emit(actionName) {
      const handler = this.actionHandlers.get(actionName);
      if (typeof handler === "function") {
        handler();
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

      if (isRepeat) {
        return;
      }

      if (code === "KeyP" || code === "Escape") {
        this._emit("pause");
      } else if (code === "KeyR") {
        this._emit("restart");
      } else if (code === "F3") {
        this._emit("toggleDebug");
      } else if ((code === "Enter" || code === "Space") && !isInteractiveElement) {
        this._emit("confirm");
      }
    }

    _handleKeyUp(event) {
      this.keys.delete(event.code);
    }

    _handleBlur() {
      this.keys.clear();
    }

    destroy() {
      this.target.removeEventListener("keydown", this._onKeyDown);
      this.target.removeEventListener("keyup", this._onKeyUp);
      this.target.removeEventListener("blur", this._onBlur);
      this.keys.clear();
      this.actionHandlers.clear();
    }
  }

  TaxiRush.InputManager = InputManager;
})(window);
