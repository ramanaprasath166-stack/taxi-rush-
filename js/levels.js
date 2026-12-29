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
      name: "Downtown Morning",
      shortName: "Downtown",
      subtitle: "Wide avenues and light morning traffic.",
      lanes: 3,
      roadWidth: 420,
      targetFares: 3,
      timeLimit: 60,
      scrollSpeed: 180,
      trafficSpeed: 110,
      spawnInterval: 2.2,
      scoreMultiplier: 1.0,
      palette: {
        shoulder: "#1e3a2f",
        curbA: "#e2e8f0",
        curbB: "#64748b",
        road: "#2b303a",
        roadEdge: "#facc15",
        laneDash: "#cbd5e1",
        accent: "#38bdf8",
        ambient: "rgba(56, 189, 248, 0.06)",
      },
    },
    {
      id: 2,
      name: "Midtown Market",
      shortName: "Midtown",
      subtitle: "Busy intersections and quicker pickups.",
      lanes: 3,
      roadWidth: 420,
      targetFares: 4,
      timeLimit: 58,
      scrollSpeed: 225,
      trafficSpeed: 145,
      spawnInterval: 1.85,
      scoreMultiplier: 1.25,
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
      name: "Harbor Bridge",
      shortName: "Harbor",
      subtitle: "Four-lane coastal expressway at dusk.",
      lanes: 4,
      roadWidth: 500,
      targetFares: 5,
      timeLimit: 55,
      scrollSpeed: 270,
      trafficSpeed: 175,
      spawnInterval: 1.55,
      scoreMultiplier: 1.5,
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
      name: "Airport Express",
      shortName: "Airport",
      subtitle: "High-speed twilight shuttle corridor.",
      lanes: 4,
      roadWidth: 520,
      targetFares: 6,
      timeLimit: 52,
      scrollSpeed: 315,
      trafficSpeed: 210,
      spawnInterval: 1.3,
      scoreMultiplier: 1.75,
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
