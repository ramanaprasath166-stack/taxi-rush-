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

    // Player physics & responsive control tuning
    PLAYER: Object.freeze({
      WIDTH: 32,
      HEIGHT: 50,
      SPEED: 300,
      ACCEL: 1900,
      DECEL: 1500,
      START_Y_OFFSET: 96,
      HORN_COOLDOWN: 1.2,
      HORN_RADIUS: 185,
      DASH_COOLDOWN: 2.4,
      DASH_DURATION: 0.42,
      CONE_KICK_RANGE: 180,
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
