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
      MAX_INTEGRITY: 4,
      HORN_COOLDOWN: 1.2,
      HORN_RADIUS: 185,
      DASH_COOLDOWN: 2.4,
      DASH_DURATION: 0.42,
      OIL_SLIP_DURATION: 1.1,
      CONE_KICK_RANGE: 180,
      NEAR_MISS_MARGIN: 24,
      NEAR_MISS_SCORE: 35,
    }),

    // Reusable fare passenger archetypes
    FARE_TYPES: Object.freeze({
      STANDARD: Object.freeze({ id: "STANDARD", label: "FARE", payout: 200, timeBonus: 4, deadlineMult: 1.0, color: "#facc15" }),
      COMMUTER: Object.freeze({ id: "COMMUTER", label: "COMMUTER", payout: 180, timeBonus: 5, deadlineMult: 1.2, color: "#38bdf8" }),
      RUSH: Object.freeze({ id: "RUSH", label: "RUSH", payout: 260, timeBonus: 5, deadlineMult: 0.82, color: "#fb923c" }),
      VIP: Object.freeze({ id: "VIP", label: "VIP", payout: 360, timeBonus: 6, deadlineMult: 0.88, color: "#f472b6" }),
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
