(function (global) {
  "use strict";

  const TaxiRush = (global.TaxiRush = global.TaxiRush || {});

  /**
   * Five reusable level definitions.
   * Later phases can extend each entry with traffic archetypes,
   * pickup zones, hazards, weather effects, and audio cues.
   */
  TaxiRush.LEVELS = Object.freeze([
    {
      id: 1,
      name: "City Training Route",
      shortName: "Training",
      subtitle: "Guided city route to practice steering, pickup, and delivery.",
      isTraining: true,
      lanes: 3,
      roadWidth: 420,
      targetFares: 3,
      timeLimit: 95,
      scrollSpeed: 135,
      trafficSpeed: 80,
      spawnInterval: 3.4,
      maxTrafficOnRoad: 2,
      scoreMultiplier: 1.0,
      pickupDeadline: 34,
      deliveryDeadline: 32,
      barrierChance: 0.0,
      oilChance: 0.0,
      palette: {
        shoulder: "#1e3a2f",
        curbA: "#e2e8f0",
        curbB: "#64748b",
        road: "#2b303a",
        roadEdge: "#facc15",
        laneDash: "#cbd5e1",
        accent: "#4ade80",
        ambient: "rgba(74, 222, 128, 0.05)",
      },
    },
    {
      id: 2,
      name: "Midtown Market",
      shortName: "Midtown",
      subtitle: "Learn intersections, navigate market traffic, and beat tight passenger deadlines.",
      lanes: 3,
      roadWidth: 420,
      targetFares: 4,
      timeLimit: 58,
      scrollSpeed: 225,
      trafficSpeed: 145,
      spawnInterval: 1.85,
      maxTrafficOnRoad: 5,
      scoreMultiplier: 1.25,
      pickupDeadline: 20,
      deliveryDeadline: 18,
      barrierChance: 0.34,
      oilChance: 0.2,
      intersectionEnabled: true,
      intersectionCycle: 11,
      advancedHazards: true,
      hazardWarningLead: 1.15,
      hazardGrace: true,
      palette: {
        shoulder: "#3b2f24",
        curbA: "#fde68a",
        curbB: "#78716c",
        road: "#2c2f36",
        roadEdge: "#f59e0b",
        laneDash: "#e2e8f0",
        accent: "#fbbf24",
        ambient: "rgba(251, 191, 36, 0.07)",
      },
    },
    {
      id: 3,
      name: "Highway Express",
      shortName: "Express",
      subtitle: "Four-lane high-speed route with timed expressway gates.",
      lanes: 4,
      roadWidth: 500,
      targetFares: 6,
      timeLimit: 72,
      scrollSpeed: 285,
      trafficSpeed: 190,
      spawnInterval: 1.35,
      maxTrafficOnRoad: 7,
      scoreMultiplier: 1.5,
      pickupDeadline: 21,
      deliveryDeadline: 19,
      barrierChance: 0.42,
      oilChance: 0.24,
      expressGates: 3,
      palette: {
        shoulder: "#13293d",
        curbA: "#cbd5e1",
        curbB: "#475569",
        road: "#252c38",
        roadEdge: "#22d3ee",
        laneDash: "#94a3b8",
        accent: "#22d3ee",
        ambient: "rgba(34, 211, 238, 0.07)",
      },
    },
    {
      id: 4,
      name: "Night City Rush",
      shortName: "Night Rush",
      subtitle: "Rain-soaked night expressway with combined route rules.",
      lanes: 4,
      roadWidth: 520,
      targetFares: 7,
      timeLimit: 68,
      scrollSpeed: 330,
      trafficSpeed: 225,
      spawnInterval: 1.18,
      maxTrafficOnRoad: 8,
      scoreMultiplier: 1.75,
      pickupDeadline: 18,
      deliveryDeadline: 16,
      barrierChance: 0.5,
      oilChance: 0.3,
      nightVisibility: true,
      rainEnabled: true,
      intersectionEnabled: true,
      intersectionCycle: 12,
      expressGates: 4,
      gateWindow: 8.5,
      resourceReserve: 30,
      resourceDrain: 0.72,
      comboHazards: true,
      palette: {
        shoulder: "#241e38",
        curbA: "#e2e8f0",
        curbB: "#6366f1",
        road: "#202432",
        roadEdge: "#a78bfa",
        laneDash: "#cbd5e1",
        accent: "#a78bfa",
        ambient: "rgba(167, 139, 250, 0.08)",
      },
    },
    {
      id: 5,
      name: "Neon Rush Hour",
      shortName: "Rush Hour",
      subtitle: "Final night run at peak city speed.",
      lanes: 4,
      roadWidth: 520,
      targetFares: 7,
      timeLimit: 50,
      scrollSpeed: 365,
      trafficSpeed: 250,
      spawnInterval: 1.05,
      scoreMultiplier: 2.0,
      pickupDeadline: 16,
      deliveryDeadline: 14,
      barrierChance: 0.55,
      oilChance: 0.32,
      palette: {
        shoulder: "#1a1025",
        curbA: "#f472b6",
        curbB: "#312e81",
        road: "#181a24",
        roadEdge: "#facc15",
        laneDash: "#f472b6",
        accent: "#f472b6",
        ambient: "rgba(244, 114, 182, 0.09)",
      },
    },
  ]);

  TaxiRush.getLevelByIndex = function getLevelByIndex(index) {
    const safeIndex = Math.max(0, Math.min(TaxiRush.LEVELS.length - 1, index));
    return TaxiRush.LEVELS[safeIndex];
  };

  TaxiRush.getRoadBounds = function getRoadBounds(level, canvasWidth) {
    const width = canvasWidth || TaxiRush.CONFIG.CANVAS_WIDTH;
    const roadWidth = level.roadWidth;
    const left = (width - roadWidth) / 2;
    const right = left + roadWidth;
    const laneWidth = roadWidth / level.lanes;

    return { left, right, width: roadWidth, laneWidth };
  };
})(window);
