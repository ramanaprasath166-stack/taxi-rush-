(function (global) {
  "use strict";

  const TaxiRush = (global.TaxiRush = global.TaxiRush || {});

  TaxiRush.CONFIG = Object.freeze({
    CANVAS_WIDTH: 800,
    CANVAS_HEIGHT: 500,
    TOTAL_LEVELS: 5,

    // Reusable fixed-timestep game loop tuning
    FIXED_STEP: 1 / 60,
    MAX_DELTA: 0.05,
    MAX_STEPS_PER_FRAME: 5,

    // Placeholder player dimensions for Phase 1 loop verification
    PLAYER: Object.freeze({
      WIDTH: 40,
      HEIGHT: 68,
      SPEED: 290,
      START_Y_OFFSET: 96,
    }),

    // Explicit finite game states
    STATES: Object.freeze({
      TITLE: "TITLE",
      PLAYING: "PLAYING",
      PAUSED: "PAUSED",
      LEVEL_COMPLETE: "LEVEL_COMPLETE",
      GAME_OVER: "GAME_OVER",
      VICTORY: "VICTORY",
    }),

    STATE_LABELS: Object.freeze({
      TITLE: "Title",
      PLAYING: "Playing",
      PAUSED: "Paused",
      LEVEL_COMPLETE: "Cleared",
      GAME_OVER: "Game Over",
      VICTORY: "Victory",
    }),
  });
})(window);
