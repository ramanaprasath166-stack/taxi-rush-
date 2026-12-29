(function (global) {
  "use strict";

  const TaxiRush = (global.TaxiRush = global.TaxiRush || {});

  /**
   * Procedural 2D pixel-art sprite atlas.
   * All sprites are rendered once onto offscreen canvases and drawn with
   * imageSmoothingEnabled = false so pixels stay razor sharp at 800x500.
   */
  function createCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }

  function renderGrid(grid, palette, scale) {
    const s = scale || 1;
    const rows = grid.length;
    const cols = grid[0].length;
    const canvas = createCanvas(cols * s, rows * s);
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;

    for (let y = 0; y < rows; y++) {
      const row = grid[y];
      for (let x = 0; x < cols; x++) {
        const key = row[x];
        if (key === "." || key === " ") continue;
        const color = palette[key];
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(x * s, y * s, s, s);
      }
    }
    return canvas;
  }

  function rect(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  // Player taxi pixel art (16x26 logical pixels, drawn at scale 2 => 32x52? We use 18x30 @ 2 = 36x60)
  const TAXI_GRID = [
    "...HHHHHHHHHH...",
    "..HYYYYYYYYYYH..",
    ".KYYWWYYYYWWYYK.",
    ".KYYYYYYYYYYYYK.",
    ".KYYGGGGGGGGYYK.",
    ".KYYGCCCCCCGYKK.",
    ".KYYGGGGGGGGYYK.",
    "WKYYBBBBBBBBYYKW",
    "WKYYYYYYYYYYYYKW",
    ".KYYYWKWWKWYYYK.",
    ".KYYYWKWKWWYYYK.",
    ".KYYYYSSSSYYYYK.",
    ".KYYYSRRRRSYYYK.",
    ".KYYYSTTTTSYYYK.",
    ".KYYYYSSSSYYYYK.",
    ".KYYYYYYYYYYYYK.",
    "WKYYBBBBBBBBYYKW",
    "WKYYGCCCCCCGYKKW",
    ".KYYGGGGGGGGYYK.",
    ".KYYYYYYYYYYYYK.",
    ".KYYDDYYYYDDYYK.",
    ".KYYYYYYYYYYYYK.",
    ".KRRRRYYYYRRRRK.",
    "..KYYYYYYYYYYK..",
    "...KKKKKKKKKK...",
  ];

  const TAXI_PALETTE = {
    K: "#111827",
    Y: "#facc15",
    D: "#eab308",
    H: "#fef08a",
    W: "#fef9c3",
    G: "#1e293b",
    C: "#38bdf8",
    B: "#0f172a",
    S: "#f8fafc",
    R: "#ef4444",
    T: "#111827",
  };

  // Sedan / Coupe pixel art (16x25)
  const CAR_GRID = [
    "...KKKKKKKKKK...",
    "..KBBBBBBBBBBK..",
    ".KBBWWBBBBWWBBK.",
    ".KBBBBBBBBBBBBK.",
    ".KBBGGGGGGGGYYK.",
    ".KBBGCCCCCCGBBK.",
    ".KBBGGGGGGGGBBK.",
    "WKBBBBBBBBBBBBKW",
    "WKBBDDDDDDDDBBKW",
    ".KBBDDDDDDDDBBK.",
    ".KBBDDDDDDDDBBK.",
    ".KBBDDDDDDDDBBK.",
    ".KBBDDDDDDDDBBK.",
    ".KBBDDDDDDDDBBK.",
    ".KBBDDDDDDDDBBK.",
    "WKBBDDDDDDDDBBKW",
    "WKBBGGGGGGGGBBKW",
    ".KBBGCCCCCCGBBK.",
    ".KBBGGGGGGGGBBK.",
    ".KBBBBBBBBBBBBK.",
    ".KBBDDYYYYDDBBK.",
    ".KBBBBBBBBBBBBK.",
    ".KRRRRBBBBRRRRK.",
    "..KBBBBBBBBBBK..",
    "...KKKKKKKKKK...",
  ];

  // Van / SUV pixel art (18x28)
  const VAN_GRID = [
    "...KKKKKKKKKKKK...",
    "..KBBBBBBBBBBBBK..",
    ".KBBWWBBBBBBWWBBK.",
    ".KBBBBBBBBBBBBBBK.",
    ".KBBGGGGGGGGGGYYK.",
    ".KBBGCCCCCCCCGBBK.",
    ".KBBGGGGGGGGGGBBK.",
    "WKBBDDDDDDDDDDBBKW",
    "WKBBDDSSSSSSDDK.KW".replace(".", "B"),
    ".KBBDDSSSSSSDDBBK.",
    ".KBBDDDDDDDDDDBBK.",
    ".KBBDDDDDDDDDDBBK.",
    ".KBBDDLLLLLLDDBBK.",
    ".KBBDDDDDDDDDDBBK.",
    ".KBBDDDDDDDDDDBBK.",
    ".KBBDDDDDDDDDDBBK.",
    ".KBBDDDDDDDDDDBBK.",
    ".KBBDDDDDDDDDDBBK.",
    ".KBBDDSSSSSSDDBBK.",
    "WKBBDDDDDDDDDDBBKW",
    "WKBBDDDDDDDDDDBBKW",
    ".KBBGGGGGGGGGGBBK.",
    ".KBBGCCCCCCCGGBBK.",
    ".KBBGGGGGGGGGGBBK.",
    ".KBBBBBBBBBBBBBBK.",
    ".KRRRRBBBBBBRRRRK.",
    "..KBBBBBBBBBBBBK..",
    "...KKKKKKKKKKKK...",
  ];

  function makeCarSprite(body, dark, accent, isVan) {
    const pal = {
      K: "#0f172a",
      B: body,
      D: dark,
      Y: accent || body,
      W: "#fef9c3",
      G: "#1e293b",
      C: "#60a5fa",
      R: "#ef4444",
      S: "#e2e8f0",
      L: accent || "#f8fafc",
    };
    return renderGrid(isVan ? VAN_GRID : CAR_GRID, pal, 2);
  }

  // Passenger waving animation frames (12x16 @ scale 2 => 24x32)
  const PASSENGER_FRAME_A = [
    "....KKKK....",
    "...KHHHHK...",
    "...KSSFSK...",
    "...KSSSSK...",
    ".K..KKKK..K.",
    "KSKKBBBBKKSK",
    ".K.KBBBBK.K.",
    "...KBBBBK...",
    "...KBBBBK...",
    "...KPPPPK...",
    "...KPPPPK...",
    "...KP..PK...",
    "...KP..PK...",
    "...KP..PK...",
    "...KK..KK...",
    "............",
  ];

  const PASSENGER_FRAME_B = [
    ".K..KKKK..K.",
    "KSKKHHHHKKSK",
    ".K.KSSFSK.K.",
    "...KSSSSK...",
    "...KKKKKK...",
    "...KBBBBK...",
    "...KBBBBK...",
    "...KBBBBK...",
    "...KBBBBK...",
    "...KPPPPK...",
    "...KPPPPK...",
    "...KP..PK...",
    "...KP..PK...",
    "...KP..PK...",
    "...KK..KK...",
    "............",
  ];

  function makePassengerFrames(shirt, hair, pants) {
    const pal = {
      K: "#0f172a",
      H: hair,
      S: "#f5cba7",
      F: "#111827",
      B: shirt,
      P: pants,
    };
    return [
      renderGrid(PASSENGER_FRAME_A, pal, 2),
      renderGrid(PASSENGER_FRAME_B, pal, 2),
    ];
  }

  // Coin frames (10x10 @ 2 => 20x20)
  const COIN_GRID_WIDE = [
    "...KKKK...",
    "..KYYYYK..",
    ".KYWWWWYK.",
    "KYWYYDYYWK",
    "KYWYDDYYWK",
    "KYWYDDYYWK",
    "KYWYYDYYWK",
    ".KYDDDDYK.",
    "..KDDDDK..",
    "...KKKK...",
  ];
  const COIN_GRID_MID = [
    "....KK....",
    "...KYYK...",
    "..KYWWYK..",
    "..KYDDYK..",
    "..KYDDYK..",
    "..KYDDYK..",
    "..KYDDYK..",
    "..KYDDYK..",
    "...KDDK...",
    "....KK....",
  ];
  const COIN_GRID_SLIM = [
    "....KK....",
    "....KYK...",
    "....KWK...",
    "....KYK...",
    "....KDK...",
    "....KDK...",
    "....KDK...",
    "....KDK...",
    "....KDK...",
    "....KK....",
  ];
  const COIN_PAL = {
    K: "#451a03",
    Y: "#facc15",
    W: "#fef9c3",
    D: "#d97706",
  };

  // Fuel / Time canister (12x14 @ 2 => 24x28)
  const FUEL_GRID = [
    "...KKKKKK...",
    "..KYYYYYYK..",
    "..K.KKKK.K..",
    ".KKGGGGGGKK.",
    "KGGLGGGGGGGK",
    "KGGLGWWGGGGK",
    "KGGGGWWGGGGK",
    "KGGGWWWWGGGK",
    "KGGGWWWWGGGK",
    "KGGGGWWGGGGK",
    "KGGGGWWGGGGK",
    "KGDDDDDDDDGK",
    ".KDDDDDDDDK.",
    "..KKKKKKKK..",
  ];
  const FUEL_PAL = {
    K: "#052e16",
    G: "#22c55e",
    L: "#86efac",
    D: "#15803d",
    Y: "#facc15",
    W: "#f0fdf4",
  };

  // Traffic cone (12x12 @ 2 => 24x24)
  const CONE_GRID = [
    ".....KK.....",
    "....KOOK....",
    "....KOOK....",
    "...KWWWWK...",
    "...KWWWWK...",
    "..KOOOOOOK..",
    "..KOOOOOOK..",
    ".KWWWWWWWWK.",
    ".KOOOOOOOOK.",
    "KDDDDDDDDDDK",
    "KDDDDDDDDDDK",
    "KKKKKKKKKKKK",
  ];
  const CONE_PAL = {
    K: "#1c1917",
    O: "#f97316",
    D: "#c2410c",
    W: "#f8fafc",
  };

  // Construction barrier (24x12 @ 2 => 48x24)
  const BARRIER_GRID = [
    ".KKKKKKKKKKKKKKKKKKKKKK.",
    "KYYKKWWKKYYKKWWKKYYKKWWK",
    "KKYYKKWWKKYYKKWWKKYYKKWK",
    "KYYKKWWKKYYKKWWKKYYKKWWK",
    "KKYYKKWWKKYYKKWWKKYYKKWK",
    ".KKKKKKKKKKKKKKKKKKKKKK.",
    "..KSSK............KSSK..",
    "..KSSK............KSSK..",
    "..KDDK............KDDK..",
    "..KDDK............KDDK..",
    ".KKKKKK..........KKKKKK.",
    "........................",
  ];
  const BARRIER_PAL = {
    K: "#18181b",
    Y: "#facc15",
    W: "#f8fafc",
    S: "#94a3b8",
    D: "#475569",
  };

  // Pixel tree (16x16 @ 2 => 32x32)
  const TREE_GRID = [
    ".....KKKKKK.....",
    "...KKGGGGGGKK...",
    "..KGGLLLLLLGGK..",
    ".KGGLLGGGGLLGGK.",
    ".KGGGGGGGGGGGGK.",
    "KGGLLGGGGGGLLGGK",
    "KGGGGGGGGGGGGGGK",
    "KGGDDDDGGGGDDGGK",
    "KGGGGDDDDGGGGGGK",
    ".KGDDDDDDDDDDGK.",
    ".KKDDDDDDDDDDKK.",
    "...KKKTTTTKKK...",
    ".....KTTTTK.....",
    ".....KTTTTK.....",
    ".....KKKKKK.....",
    "................",
  ];

  // Pixel market stall (24x18 @ 2 => 48x36)
  function makeMarketStall(stripeA, stripeB) {
    const c = createCanvas(48, 36);
    const ctx = c.getContext("2d");
    // Shadow
    rect(ctx, 4, 8, 42, 26, "rgba(0,0,0,0.35)");
    // Frame outline
    rect(ctx, 2, 2, 44, 30, "#1c1917");
    // Awning stripes
    for (let i = 0; i < 6; i++) {
      rect(ctx, 4 + i * 6.66, 4, 7, 16, i % 2 === 0 ? stripeA : stripeB);
    }
    rect(ctx, 4, 18, 40, 2, "rgba(0,0,0,0.28)");
    // Goods counter
    rect(ctx, 4, 20, 40, 10, "#92400e");
    rect(ctx, 6, 22, 10, 6, "#ef4444");
    rect(ctx, 19, 22, 10, 6, "#facc15");
    rect(ctx, 32, 22, 10, 6, "#22c55e");
    return c;
  }

  // Pixel streetlamp (8x16 @ 2 => 16x32)
  function makeStreetLamp(glowColor) {
    const c = createCanvas(16, 32);
    const ctx = c.getContext("2d");
    rect(ctx, 6, 12, 4, 18, "#334155");
    rect(ctx, 7, 12, 1, 18, "#64748b");
    rect(ctx, 4, 28, 8, 4, "#1e293b");
    rect(ctx, 2, 4, 12, 8, "#0f172a");
    rect(ctx, 4, 6, 8, 4, glowColor);
    return c;
  }

  // Pixel building rooftop block (reusable generator for downtown/airport/neon)
  function makeBuilding(w, h, roofColor, trimColor, windowColor, accentColor) {
    const c = createCanvas(w, h);
    const ctx = c.getContext("2d");
    // Shadow edge
    rect(ctx, 4, 4, w - 4, h - 4, "rgba(0,0,0,0.38)");
    // Outer wall
    rect(ctx, 0, 0, w - 4, h - 4, "#0f172a");
    // Roof slab
    rect(ctx, 2, 2, w - 8, h - 8, roofColor);
    // Inner trim
    rect(ctx, 6, 6, w - 16, h - 16, trimColor);
    rect(ctx, 8, 8, w - 20, h - 20, roofColor);

    // Rooftop details (AC unit / skylight)
    if (w >= 48 && h >= 48) {
      rect(ctx, 12, 12, 12, 10, "#1e293b");
      rect(ctx, 14, 14, 8, 6, "#334155");
      rect(ctx, w - 28, h - 26, 12, 10, windowColor);
    }

    // Accent neon/stripe edge facing road
    if (accentColor) {
      rect(ctx, 2, h - 10, w - 8, 3, accentColor);
      rect(ctx, 2, 2, w - 8, 2, accentColor);
    }

    // Tiny pixel windows along bottom facade edge
    for (let x = 8; x < w - 14; x += 10) {
      rect(ctx, x, h - 8, 5, 3, windowColor);
    }
    return c;
  }

  // Pixel boat for Harbor Bridge
  function makeBoat() {
    const c = createCanvas(36, 20);
    const ctx = c.getContext("2d");
    rect(ctx, 2, 8, 32, 8, "#0f172a");
    rect(ctx, 4, 10, 28, 4, "#f8fafc");
    rect(ctx, 10, 4, 14, 8, "#0284c7");
    rect(ctx, 12, 6, 4, 3, "#bae6fd");
    rect(ctx, 18, 6, 4, 3, "#bae6fd");
    rect(ctx, 28, 10, 4, 4, "#ef4444");
    return c;
  }

  // Pixel airplane silhouette / radar dish for Airport Express
  function makeRadarPad() {
    const c = createCanvas(44, 44);
    const ctx = c.getContext("2d");
    rect(ctx, 2, 2, 40, 40, "#1e1b4b");
    rect(ctx, 4, 4, 36, 36, "#312e81");
    rect(ctx, 10, 10, 24, 24, "#1e293b");
    rect(ctx, 14, 14, 16, 16, "#475569");
    rect(ctx, 20, 6, 4, 32, "#a78bfa");
    rect(ctx, 6, 20, 32, 4, "#a78bfa");
    rect(ctx, 18, 18, 8, 8, "#facc15");
    return c;
  }

  function buildAtlas() {
    return {
      taxi: renderGrid(TAXI_GRID, TAXI_PALETTE, 2),
      traffic: [
        makeCarSprite("#ef4444", "#b91c1c", "#fca5a5", false), // red sedan
        makeCarSprite("#3b82f6", "#1d4ed8", "#93c5fd", false), // blue coupe
        makeCarSprite("#10b981", "#047857", "#a7f3d0", false), // emerald sedan
        makeCarSprite("#f8fafc", "#cbd5e1", "#38bdf8", true),  // white shuttle van
        makeCarSprite("#8b5cf6", "#6d28d9", "#c4b5fd", true),  // purple van
        makeCarSprite("#f97316", "#c2410c", "#fed7aa", false), // orange compact
      ],
      passengers: [
        makePassengerFrames("#22c55e", "#451a03", "#1e3a8a"),
        makePassengerFrames("#38bdf8", "#18181b", "#334155"),
        makePassengerFrames("#f472b6", "#78350f", "#1e293b"),
        makePassengerFrames("#fb923c", "#111827", "#3f3f46"),
      ],
      coinFrames: [
        renderGrid(COIN_GRID_WIDE, COIN_PAL, 2),
        renderGrid(COIN_GRID_MID, COIN_PAL, 2),
        renderGrid(COIN_GRID_SLIM, COIN_PAL, 2),
        renderGrid(COIN_GRID_MID, COIN_PAL, 2),
      ],
      fuel: renderGrid(FUEL_GRID, FUEL_PAL, 2),
      cone: renderGrid(CONE_GRID, CONE_PAL, 2),
      barrier: renderGrid(BARRIER_GRID, BARRIER_PAL, 2),
      tree: renderGrid(TREE_GRID, {
        K: "#052e16",
        G: "#16a34a",
        L: "#4ade80",
        D: "#15803d",
        T: "#78350f",
      }, 2),
      autumnTree: renderGrid(TREE_GRID, {
        K: "#451a03",
        G: "#d97706",
        L: "#fbbf24",
        D: "#92400e",
        T: "#57534e",
      }, 2),
      marketRed: makeMarketStall("#ef4444", "#fef3c7"),
      marketBlue: makeMarketStall("#0284c7", "#f8fafc"),
      marketGold: makeMarketStall("#f59e0b", "#1e293b"),
      lampWarm: makeStreetLamp("#fef08a"),
      lampCyan: makeStreetLamp("#67e8f9"),
      lampNeon: makeStreetLamp("#f472b6"),
      boat: makeBoat(),
      radarPad: makeRadarPad(),
      buildings: {
        downtown: [
          makeBuilding(68, 56, "#475569", "#64748b", "#38bdf8", "#facc15"),
          makeBuilding(62, 68, "#334155", "#475569", "#bae6fd", "#cbd5e1"),
          makeBuilding(72, 48, "#52525b", "#71717a", "#fef08a", "#94a3b8"),
        ],
        midtown: [
          makeBuilding(68, 52, "#7c2d12", "#9a3412", "#fde68a", "#fbbf24"),
          makeBuilding(60, 62, "#57534e", "#78716c", "#fef3c7", "#f59e0b"),
        ],
        airport: [
          makeBuilding(64, 58, "#312e81", "#4338ca", "#c4b5fd", "#38bdf8"),
          makeBuilding(58, 72, "#1e293b", "#334155", "#a78bfa", "#6366f1"),
        ],
        neon: [
          makeBuilding(62, 64, "#1e1b4b", "#312e81", "#22d3ee", "#f472b6"),
          makeBuilding(60, 52, "#2e1065", "#4c1d95", "#f472b6", "#22d3ee"),
          makeBuilding(66, 68, "#0f172a", "#1e293b", "#facc15", "#e879f9"),
        ],
      },
    };
  }

  let cachedAtlas = null;

  TaxiRush.getSprites = function getSprites() {
    if (!cachedAtlas) {
      cachedAtlas = buildAtlas();
    }
    return cachedAtlas;
  };
})(window);
