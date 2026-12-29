(function (global) {
  "use strict";

  const TaxiRush = (global.TaxiRush = global.TaxiRush || {});

  /**
   * HiDPI-aware crisp 2D pixel-art renderer keeping logical coordinates at 800x500.
   * Renders distinct district scenery, clear sidewalk & road play zones,
   * animated interactive objects, particles, floating pixel text, and HUD guides.
   */
  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.logicalWidth = TaxiRush.CONFIG.CANVAS_WIDTH;
      this.logicalHeight = TaxiRush.CONFIG.CANVAS_HEIGHT;
      this.dpr = 1;
      this.sprites = TaxiRush.getSprites();

      this.resize();
    }

    resize() {
      const dpr = Math.min(global.devicePixelRatio || 1, 2);
      const pixelWidth = Math.round(this.logicalWidth * dpr);
      const pixelHeight = Math.round(this.logicalHeight * dpr);
      if (
        this.dpr === dpr &&
        this.canvas.width === pixelWidth &&
        this.canvas.height === pixelHeight
      ) {
        return false;
      }

      this.dpr = dpr;
      this.canvas.width = pixelWidth;
      this.canvas.height = pixelHeight;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.ctx.imageSmoothingEnabled = false;
      return true;
    }

    render(snapshot) {
      const ctx = this.ctx;
      const w = this.logicalWidth;
      const h = this.logicalHeight;
      const level = snapshot.level;
      const world = snapshot.world || null;
      const layout = world
        ? world.getLayout(level)
        : this._fallbackLayout(level, w, h);
      const time = world ? world.elapsed : snapshot.frameCount / 60;
      const shake = world ? world.getShakeOffset() : { x: 0, y: 0 };

      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, w, h);

      ctx.save();
      ctx.translate(shake.x, shake.y);

      // 1. District background (grass / plaza / ocean water / airport apron / neon)
      this._drawDistrictBackground(ctx, level, layout, snapshot.scrollOffset, time, w, h);

      // 2. Paved tiled sidewalks clearly marking non-road pickup zones
      this._drawSidewalks(ctx, level, layout, snapshot.scrollOffset, h);

      // 3. Playable asphalt road, crosswalks, curbs, and lane dividers
      this._drawRoad(ctx, level, layout, snapshot.scrollOffset, world, time, h);
      this._drawExpressGates(ctx, level, layout, world, time);

      // 3.5. Painted training route start banner on asphalt (Level 1)
      if (world && world.training && world.training.roadDecalVisible) {
        this._drawTrainingRoadDecal(ctx, layout, world.training.roadDecalY);
      }

      // 4. Interactive roadside pickup / drop-off bay
      if (world && world.activeBay) {
        this._drawObjectiveBay(ctx, world, layout, time);
      }

      // 5. Outer district props & sidewalk lamps
      if (world) {
        this._drawProps(ctx, world.props, level, time);
      }

      // 6. On-road boost pads & oil slicks (drawn under cars)
      if (world) {
        this._drawBoostPads(ctx, world.items, time);
        this._drawOilSlicks(ctx, world.items, time);
      }

      // 7. Interactive road collectibles & hazards (coins, fuel, cones, barriers)
      if (world) {
        this._drawHazardWarnings(ctx, world.pendingHazards, time);
        this._drawItems(ctx, world.items, time);
      }

      // 8. Traffic vehicles
      if (world) {
        this._drawTraffic(ctx, world.traffic, level);
      }

      // 8.5. Dotted route line & target lock ring for clicked object / waypoint
      if (world && snapshot.state === TaxiRush.CONFIG.STATES.PLAYING) {
        this._drawSteeringOverlay(ctx, snapshot.player, world, snapshot.input, layout, time);
      }

      // 9. Exhaust / boost / pickup pixel particles (under taxi edge glow)
      if (world) {
        this._drawParticles(ctx, world.particles);
      }
      if (world && (level.id === 4 || level.id === 5)) {
        this._drawRain(ctx, world.rainDrops, time);
      }

      // 9.5. Expanding horn wave rings
      if (world && world.hornWaves && world.hornWaves.length > 0) {
        this._drawHornWaves(ctx, world.hornWaves);
      }

      // 10. Player Taxi
      this._drawPlayerTaxi(ctx, snapshot.player, level, world, time);

      // 11. Floating direction arrow pointing toward active objective bay
      if (world && world.activeBay && snapshot.state === TaxiRush.CONFIG.STATES.PLAYING) {
        this._drawObjectiveGuide(ctx, snapshot.player, world, layout, time);
      }

      // 11.5. Interactive object hover reticle & crosshair
      if (world && snapshot.state === TaxiRush.CONFIG.STATES.PLAYING) {
        this._drawHoverReticle(ctx, world, snapshot.input, time);
      }

      // 12. Floating pixel score/status popups
      if (world) {
        this._drawPopups(ctx, world.popups);
      }

      // Custom render hook for any additional future systems
      for (const system of snapshot.systems) {
        if (system !== world && typeof system.render === "function") {
          system.render(ctx, snapshot);
        }
      }

      ctx.restore();

      // Subtle atmospheric tint & edge vignette for depth
      ctx.fillStyle = level.palette.ambient;
      ctx.fillRect(0, 0, w, h);

      // Compact canvas HUD badges
      this._drawObjectiveBadge(ctx, level, world, snapshot.state);
      this._drawLevelBanner(ctx, level, layout);
      this._drawMidtownMechanicBanner(ctx, level, world, snapshot.state);
      this._drawExpressMechanicBanner(ctx, level, world, snapshot.state);
      this._drawNightRushBanner(ctx, level, world, snapshot.state);
      this._drawGrandChallengeBanner(ctx, level, world, snapshot.state);
      if ((level.id === 4 || level.id === 5) && world) {
        this._drawNightResource(ctx, world);
      }
      this._drawLevelObjectivesPanel(ctx, snapshot);
      this._drawControlHud(ctx, world, snapshot.input, snapshot.state);
      this._drawTrainingGuideBanner(ctx, snapshot, layout, time);

      if (snapshot.showDebug) {
        this._drawDebugPanel(ctx, snapshot, layout);
      }
    }

    _fallbackLayout(level, w, h) {
      const bounds = TaxiRush.getRoadBounds(level, w);
      const sidewalkWidth = bounds.left >= 150 ? 52 : 42;
      return {
        ...bounds,
        sidewalkWidth,
        leftSidewalkX: bounds.left - sidewalkWidth,
        rightSidewalkX: bounds.right,
        canvasWidth: w,
        canvasHeight: h,
      };
    }

    _drawDistrictBackground(ctx, level, layout, scrollOffset, time, w, h) {
      const id = level.id;
      ctx.fillStyle = level.palette.shoulder;
      ctx.fillRect(0, 0, w, h);

      if (id === 1) {
        // Downtown Morning: subtle pixel lawn stripes
        const stripe = 32;
        const off = Math.floor(scrollOffset) % (stripe * 2);
        ctx.fillStyle = "rgba(74, 222, 128, 0.08)";
        for (let y = -stripe * 2 + off; y < h + stripe; y += stripe * 2) {
          ctx.fillRect(0, y, layout.leftSidewalkX, stripe);
          ctx.fillRect(layout.rightSidewalkX + layout.sidewalkWidth, y, w, stripe);
        }
      } else if (id === 2) {
        // Midtown Market: warm brick plaza grid
        const tile = 24;
        const off = Math.floor(scrollOffset) % tile;
        ctx.fillStyle = "rgba(251, 191, 36, 0.07)";
        for (let y = -tile + off; y < h + tile; y += tile) {
          ctx.fillRect(0, y, layout.leftSidewalkX, 2);
          ctx.fillRect(layout.rightSidewalkX + layout.sidewalkWidth, y, w, 2);
        }
      } else if (id === 3) {
        // Harbor Bridge: animated pixel ocean water shimmer
        const wavePeriod = 36;
        const off = Math.floor(scrollOffset * 0.45) % wavePeriod;
        ctx.fillStyle = "#0ea5e9";
        ctx.globalAlpha = 0.22;
        for (let y = -wavePeriod + off; y < h + wavePeriod; y += wavePeriod) {
          const shift = Math.sin(time * 2 + y * 0.05) * 6;
          ctx.fillRect(8 + shift, y, 22, 4);
          ctx.fillRect(46 - shift, y + 16, 18, 4);
          ctx.fillRect(layout.rightSidewalkX + layout.sidewalkWidth + 12 + shift, y + 8, 22, 4);
          ctx.fillRect(layout.rightSidewalkX + layout.sidewalkWidth + 44 - shift, y + 24, 18, 4);
        }
        ctx.globalAlpha = 1;
        // Steel bridge railing shadow bands
        ctx.fillStyle = "#334155";
        ctx.fillRect(layout.leftSidewalkX - 6, 0, 6, h);
        ctx.fillRect(layout.rightSidewalkX + layout.sidewalkWidth, 0, 6, h);
      } else if (id === 4) {
        // Airport Express: glowing runway approach guide lights
        const spacing = 48;
        const off = Math.floor(scrollOffset) % spacing;
        const pulse = (Math.sin(time * 6) + 1) * 0.5;
        for (let y = -spacing + off; y < h + spacing; y += spacing) {
          ctx.fillStyle = `rgba(56, 189, 248, ${0.4 + pulse * 0.5})`;
          ctx.fillRect(layout.leftSidewalkX - 10, y, 6, 6);
          ctx.fillRect(layout.rightSidewalkX + layout.sidewalkWidth + 4, y, 6, 6);
        }
      } else if (id === 5) {
        // Neon Rush Hour: glowing cyberpunk grid strips
        const step = 32;
        const off = Math.floor(scrollOffset) % step;
        ctx.fillStyle = "rgba(244, 114, 182, 0.12)";
        for (let y = -step + off; y < h + step; y += step) {
          ctx.fillRect(0, y, layout.leftSidewalkX, 2);
          ctx.fillRect(layout.rightSidewalkX + layout.sidewalkWidth, y, w, 2);
        }
      }
    }

    _drawSidewalks(ctx, level, layout, scrollOffset, h) {
      const tileH = 26;
      const off = Math.floor(scrollOffset) % tileH;
      const baseColor =
        level.id === 3 ? "#475569" : level.id === 5 ? "#332940" : "#64748b";
      const altColor =
        level.id === 3 ? "#3f4c5e" : level.id === 5 ? "#292036" : "#58667a";
      const lineColor = "rgba(15, 23, 42, 0.35)";

      const drawSide = (sx) => {
        ctx.fillStyle = baseColor;
        ctx.fillRect(sx, 0, layout.sidewalkWidth, h);

        for (let y = -tileH + off; y < h + tileH; y += tileH) {
          const idx = Math.floor((y - off) / tileH);
          if (idx % 2 === 0) {
            ctx.fillStyle = altColor;
            ctx.fillRect(sx, y, layout.sidewalkWidth, tileH);
          }
          ctx.fillStyle = lineColor;
          ctx.fillRect(sx, y, layout.sidewalkWidth, 2);
        }

        // Crisp vertical tile seam
        ctx.fillStyle = lineColor;
        ctx.fillRect(sx + Math.floor(layout.sidewalkWidth / 2), 0, 2, h);
      };

      drawSide(layout.leftSidewalkX);
      drawSide(layout.rightSidewalkX);

      // Outer border separating sidewalk from district scenery
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(layout.leftSidewalkX - 2, 0, 2, h);
      ctx.fillRect(layout.rightSidewalkX + layout.sidewalkWidth, 0, 2, h);
    }

    _drawExpressGates(ctx, level, layout, world, time) {
      if ((level.id !== 3 && level.id !== 4 && level.id !== 5) || !world || !world.expressGates) return;
      ctx.save();
      for (const gate of world.expressGates) {
        if (gate.resolved) continue;
        const laneX = layout.left + (gate.lane + 0.5) * layout.laneWidth;
        const y = Math.floor(gate.y);
        const pulse = 0.7 + (Math.sin(time * 8) + 1) * 0.15;
        ctx.globalAlpha = pulse;
        ctx.fillStyle = "rgba(34, 211, 238, 0.26)";
        ctx.fillRect(laneX - layout.laneWidth * 0.42, y - 30, layout.laneWidth * 0.84, 60);
        ctx.strokeStyle = "#22d3ee";
        ctx.lineWidth = 4;
        ctx.strokeRect(laneX - layout.laneWidth * 0.42, y - 30, layout.laneWidth * 0.84, 60);
        ctx.fillStyle = "#083344";
        ctx.fillRect(laneX - 38, y - 44, 76, 18);
        ctx.fillStyle = "#67e8f9";
        ctx.font = "900 10px Consolas, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`GATE ${gate.lane + 1}`, laneX, y - 35);
        if (typeof gate.timer === "number") {
          ctx.fillStyle = gate.timer <= 3 ? "#f87171" : "#fef08a";
          ctx.fillText(`${gate.timer.toFixed(1)}s`, laneX, y + 18);
        }
      }
      ctx.textAlign = "left";
      ctx.restore();
    }

    _drawRoad(ctx, level, layout, scrollOffset, world, time, h) {
      const pal = level.palette;

      // Base asphalt
      ctx.fillStyle = pal.road;
      ctx.fillRect(layout.left, 0, layout.width, h);

      // Alternating subtle lane shade for unmistakable lane readability
      ctx.fillStyle = "rgba(255, 255, 255, 0.025)";
      for (let i = 0; i < level.lanes; i++) {
        if (i % 2 === 1) {
          ctx.fillRect(layout.left + i * layout.laneWidth, 0, layout.laneWidth, h);
        }
      }

      // Subtle pixel asphalt speckle texture scrolling with road
      const specklePeriod = 64;
      const specOff = Math.floor(scrollOffset) % specklePeriod;
      ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
      for (let y = -specklePeriod + specOff; y < h + specklePeriod; y += specklePeriod) {
        for (let i = 0; i < level.lanes; i++) {
          const lx = layout.left + i * layout.laneWidth;
          ctx.fillRect(Math.floor(lx + 18), y + 10, 4, 4);
          ctx.fillRect(Math.floor(lx + layout.laneWidth - 26), y + 36, 4, 4);
          ctx.fillRect(Math.floor(lx + layout.laneWidth * 0.5), y + 50, 6, 2);
        }
      }

      // Neon wet-asphalt reflections in Level 5
      if (level.id === 5) {
        const pulse = 0.06 + Math.sin(time * 4) * 0.02;
        ctx.fillStyle = `rgba(244, 114, 182, ${pulse})`;
        ctx.fillRect(layout.left + 8, 0, 26, h);
        ctx.fillStyle = `rgba(34, 211, 238, ${pulse})`;
        ctx.fillRect(layout.right - 34, 0, 26, h);
      }

      // Zebra crosswalks
      if (world) {
        ctx.fillStyle = "rgba(248, 250, 252, 0.34)";
        for (const cw of world.crosswalks) {
          const y = Math.floor(cw.y);
          for (let x = layout.left + 16; x < layout.right - 22; x += 26) {
            ctx.fillRect(x, y, 16, 28);
          }
          if (level.id === 2) {
            ctx.fillStyle = "#facc15";
            ctx.fillRect(layout.left + 4, y - 10, layout.width - 8, 3);
            ctx.fillRect(layout.left + 4, y + 35, layout.width - 8, 3);

            const phase = world.getIntersectionPhase();
            const drawSignal = (sx) => {
              ctx.fillStyle = "#0f172a";
              ctx.fillRect(sx - 7, y - 42, 14, 34);
              ctx.fillStyle = phase === "RED" ? "#ef4444" : "rgba(239, 68, 68, 0.22)";
              ctx.fillRect(sx - 4, y - 38, 8, 8);
              ctx.fillStyle = phase === "AMBER" ? "#facc15" : "rgba(250, 204, 21, 0.22)";
              ctx.fillRect(sx - 4, y - 27, 8, 8);
              ctx.fillStyle = phase === "GREEN" ? "#4ade80" : "rgba(74, 222, 128, 0.22)";
              ctx.fillRect(sx - 4, y - 16, 8, 8);
            };
            drawSignal(layout.left - 10);
            drawSignal(layout.right + 10);
          }
        }
      }

      // Alternating painted pixel curbs along both sides of road
      const curbW = 8;
      const curbSeg = 32;
      const curbOff = Math.floor(scrollOffset) % (curbSeg * 2);
      for (let y = -curbSeg * 2 + curbOff; y < h + curbSeg; y += curbSeg) {
        const idx = Math.floor((y - curbOff) / curbSeg);
        ctx.fillStyle = idx % 2 === 0 ? pal.curbA : pal.curbB;
        ctx.fillRect(layout.left - curbW, y, curbW, curbSeg);
        ctx.fillRect(layout.right, y, curbW, curbSeg);
      }

      // Crisp road boundary lines
      ctx.fillStyle = pal.roadEdge;
      ctx.fillRect(layout.left + 2, 0, 4, h);
      ctx.fillRect(layout.right - 6, 0, 4, h);

      // Dashed lane dividers
      const dashLen = 32;
      const dashGap = 28;
      const period = dashLen + dashGap;
      const dashOff = Math.floor(scrollOffset) % period;

      ctx.fillStyle = pal.laneDash;
      for (let lane = 1; lane < level.lanes; lane++) {
        const divX = Math.floor(layout.left + lane * layout.laneWidth - 2);
        for (let y = -period + dashOff; y < h + period; y += period) {
          ctx.fillRect(divX, y, 4, dashLen);
        }
      }
    }

    _drawObjectiveBay(ctx, world, layout, time) {
      const bay = world.activeBay;
      const isPickup = bay.type === "PICKUP";
      const arch = bay.archetype || { label: "FARE", color: "#facc15" };
      const mainColor = isPickup ? arch.color : "#4ade80";
      const ratio = world.fares ? world.fares.getDeadlineRatio() : 1;
      const urgent = ratio < 0.3 && Math.floor(time * 10) % 2 === 0;
      const bgAlpha = 0.2 + (Math.sin(time * (urgent ? 14 : 7)) + 1) * 0.09;
      const y = Math.floor(bay.y);
      const bh = bay.height;
      const roadPadW = 58;
      const padX = bay.side === "left" ? layout.left + 6 : layout.right - 6 - roadPadW;

      ctx.save();

      // Road lane bay highlight (clear interactive target area!)
      ctx.fillStyle = isPickup
        ? `rgba(250, 204, 21, ${bgAlpha})`
        : `rgba(74, 222, 128, ${bgAlpha})`;
      if (isPickup && arch.id === "VIP") {
        ctx.fillStyle = `rgba(244, 114, 182, ${bgAlpha + 0.05})`;
      }
      ctx.fillRect(padX, y, roadPadW, bh);

      // Dashed pixel border around bay
      ctx.strokeStyle = urgent ? "#f87171" : mainColor;
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(padX + 1.5, y + 1.5, roadPadW - 3, bh - 3);
      ctx.setLineDash([]);

      // Sidewalk checkered mat
      const sideX = bay.side === "left" ? layout.leftSidewalkX + 4 : layout.rightSidewalkX + 4;
      const sideW = layout.sidewalkWidth - 8;
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 4; col++) {
          ctx.fillStyle = (row + col) % 2 === 0 ? mainColor : "#0f172a";
          ctx.fillRect(sideX + col * (sideW / 4), y + bh / 2 - 16 + row * 8, sideW / 4, 8);
        }
      }

      // Label inside road bay (reflects live ENGAGED / DOCKING state)
      const isEngaged = bay.status === "ENGAGED";
      ctx.fillStyle = urgent ? "#fca5a5" : mainColor;
      ctx.font = "900 10px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const bayText = isEngaged
        ? "DOCKING"
        : isPickup
          ? (arch.id === "STANDARD" ? "PICKUP" : arch.label)
          : "DROP";
      ctx.fillText(bayText, padX + roadPadW / 2, y + bh / 2 - 6);

      // Compact deadline bar inside the bay
      const barW = roadPadW - 14;
      const barX = padX + 7;
      const barY = y + bh / 2 + 8;
      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.fillRect(barX, barY, barW, 6);
      ctx.fillStyle = ratio > 0.5 ? "#4ade80" : ratio > 0.28 ? "#facc15" : "#ef4444";
      ctx.fillRect(barX + 1, barY + 1, Math.max(0, Math.round((barW - 2) * ratio)), 4);

      // Animated waving passenger on sidewalk for PICKUP bays
      if (isPickup) {
        const frames = this.sprites.passengers[world.passengerVariant % this.sprites.passengers.length];
        const frame = frames[Math.floor(time * 5) % frames.length];
        const px = Math.floor(sideX + (sideW - frame.width) / 2);
        const py = Math.floor(y + bh / 2 - frame.height - 6 + Math.sin(time * 6) * 2);
        ctx.drawImage(frame, px, py);

        // Floating "!" or "V" callout bubble
        const bx = Math.floor(px + frame.width / 2 - 7);
        const by = py - 18 + Math.round(Math.sin(time * 9) * 2);
        ctx.fillStyle = mainColor;
        ctx.fillRect(bx, by, 14, 14);
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 2;
        ctx.strokeRect(bx, by, 14, 14);
        ctx.fillStyle = "#0f172a";
        ctx.font = "900 10px Consolas, monospace";
        ctx.fillText(arch.id === "VIP" ? "V" : "!", bx + 7, by + 7.5);
      } else {
        // Animated emerald drop-off beacon chevron
        const cx = Math.floor(sideX + sideW / 2);
        const cy = Math.floor(y + bh / 2 + 12 + Math.sin(time * 8) * 3);
        ctx.fillStyle = "#4ade80";
        ctx.fillRect(cx - 10, cy - 12, 20, 6);
        ctx.fillRect(cx - 6, cy - 6, 12, 6);
        ctx.fillRect(cx - 2, cy, 4, 6);
      }

      ctx.restore();
    }

    _drawProps(ctx, props, level, time) {
      const s = this.sprites;
      const lampSprite =
        level.id === 5 ? s.lampNeon : level.id === 3 || level.id === 4 ? s.lampCyan : s.lampWarm;

      for (const prop of props) {
        const px = Math.floor(prop.x);
        const py = Math.floor(prop.y);

        if (prop.kind === "lamp") {
          ctx.drawImage(lampSprite, px, py);
          // Soft pixel lamp halo at night/dusk
          if (level.id >= 3) {
            ctx.fillStyle =
              level.id === 5
                ? "rgba(244, 114, 182, 0.16)"
                : "rgba(103, 232, 249, 0.14)";
            ctx.fillRect(px - 6, py - 4, 28, 20);
          }
        } else if (prop.kind === "tree") {
          ctx.drawImage(s.tree, px, py);
        } else if (prop.kind === "autumnTree") {
          ctx.drawImage(s.autumnTree, px, py);
        } else if (prop.kind === "market") {
          const stall =
            prop.variant === 0 ? s.marketRed : prop.variant === 1 ? s.marketBlue : s.marketGold;
          ctx.drawImage(stall, px, py);
        } else if (prop.kind === "boat") {
          ctx.drawImage(s.boat, px, py + Math.round(Math.sin(time * 2.5 + px) * 2));
        } else if (prop.kind === "buoy") {
          const blink = Math.floor(time * 3 + py * 0.05) % 2 === 0;
          ctx.fillStyle = "#0f172a";
          ctx.fillRect(px + 8, py + 8, 14, 14);
          ctx.fillStyle = blink ? "#ef4444" : "#f8fafc";
          ctx.fillRect(px + 10, py + 10, 10, 10);
        } else if (prop.kind === "radar") {
          ctx.drawImage(s.radarPad, px, py);
        } else if (prop.kind.startsWith("building_")) {
          const groupKey = prop.kind.replace("building_", "");
          const list = s.buildings[groupKey] || s.buildings.downtown;
          const bSprite = list[prop.variant % list.length];
          ctx.drawImage(bSprite, px, py);
        }
      }
    }

    _drawBoostPads(ctx, items, time) {
      const phase = Math.floor(time * 10) % 3;

      for (const item of items) {
        if (item.type !== "boost") continue;
        const x = Math.floor(item.x - item.width / 2);
        const y = Math.floor(item.y - item.height / 2);
        const spent = item.status === "TRIGGERED" || item.triggered;

        ctx.save();
        if (spent) ctx.globalAlpha = 0.42;
        ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
        ctx.fillRect(x, y, item.width, item.height);
        ctx.strokeStyle = spent ? "#64748b" : "#38bdf8";
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 1, y + 1, item.width - 2, item.height - 2);

        // 3 animated upward chevron arrows
        for (let i = 0; i < 3; i++) {
          const lit = !spent && (2 - i) === phase;
          ctx.fillStyle = spent ? "#475569" : (lit ? "#fef08a" : "#38bdf8");
          const cy = y + 10 + i * 13;
          ctx.fillRect(x + 7, cy + 4, 6, 4);
          ctx.fillRect(x + 12, cy, 10, 4);
          ctx.fillRect(x + 21, cy + 4, 6, 4);
        }
        ctx.restore();
      }
    }

    _drawOilSlicks(ctx, items, time) {
      for (const item of items) {
        if (item.type !== "oil") continue;
        const cx = Math.floor(item.x);
        const cy = Math.floor(item.y);
        const spent = item.status === "TRIGGERED" || item.triggered;
        ctx.save();
        if (spent) ctx.globalAlpha = 0.48;
        // Glossy pixel puddle silhouette
        ctx.fillStyle = "#09090b";
        ctx.fillRect(cx - 18, cy - 8, 36, 16);
        ctx.fillRect(cx - 12, cy - 12, 24, 24);
        ctx.fillRect(cx - 22, cy - 4, 44, 8);
        // Iridescent animated oil sheen pixels
        const shimmer = Math.floor(time * 5) % 2 === 0;
        ctx.fillStyle = shimmer ? "rgba(168, 85, 247, 0.72)" : "rgba(56, 189, 248, 0.68)";
        ctx.fillRect(cx - 10, cy - 5, 10, 4);
        ctx.fillRect(cx + 4, cy + 2, 10, 4);
        ctx.fillStyle = shimmer ? "rgba(56, 189, 248, 0.65)" : "rgba(244, 114, 182, 0.65)";
        ctx.fillRect(cx - 2, cy - 1, 8, 4);
        ctx.restore();
      }
    }

    _drawHazardWarnings(ctx, warnings, time) {
      if (!warnings) return;
      for (const warning of warnings) {
        if (warning.done) continue;
        const pulse = 0.6 + (Math.sin(time * 10) + 1) * 0.2;
        const cx = Math.floor(warning.x);
        const cy = Math.floor(warning.y);
        ctx.save();
        ctx.globalAlpha = pulse;
        ctx.fillStyle = "rgba(11, 15, 23, 0.92)";
        ctx.fillRect(cx - 28, cy - 18, 56, 36);
        ctx.strokeStyle = warning.type === "oil" ? "#c084fc" : "#fb923c";
        ctx.lineWidth = 3;
        ctx.strokeRect(cx - 27, cy - 17, 54, 34);
        ctx.fillStyle = ctx.strokeStyle;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 12);
        ctx.lineTo(cx + 12, cy + 10);
        ctx.lineTo(cx - 12, cy + 10);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#0f172a";
        ctx.font = "900 13px Consolas, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("!", cx, cy + 2);
        ctx.textAlign = "left";
        ctx.restore();
      }
    }

    _drawItems(ctx, items, time) {
      const s = this.sprites;
      const coinFrame = s.coinFrames[Math.floor(time * 8) % s.coinFrames.length];

      for (const item of items) {
        if (item.status === "COLLECTED" || item.collected || item.type === "boost" || item.type === "oil") continue;
        const cx = Math.floor(item.x);
        const cy = Math.floor(item.y);

        if (item.type === "coin") {
          const bob = Math.round(Math.sin(time * 6 + cx * 0.1) * 2);
          ctx.fillStyle = "rgba(0,0,0,0.32)";
          ctx.fillRect(cx - 6, cy + 8, 12, 4);
          ctx.drawImage(coinFrame, cx - Math.floor(coinFrame.width / 2), cy - Math.floor(coinFrame.height / 2) + bob);
        } else if (item.type === "fuel") {
          const bob = Math.round(Math.sin(time * 5 + cy * 0.05) * 2);
          ctx.fillStyle = "rgba(74, 222, 128, 0.24)";
          ctx.fillRect(cx - 15, cy - 17 + bob, 30, 34);
          ctx.drawImage(s.fuel, cx - Math.floor(s.fuel.width / 2), cy - Math.floor(s.fuel.height / 2) + bob);
        } else if (item.type === "cone") {
          ctx.save();
          if (item.status === "KICKED" || item.kicked) {
            ctx.translate(cx, cy);
            ctx.rotate(item.spin || 0);
            ctx.drawImage(s.cone, -Math.floor(s.cone.width / 2), -Math.floor(s.cone.height / 2));
          } else {
            if (item.status === "HIT" || item.hit) ctx.globalAlpha = 0.45;
            ctx.fillStyle = "rgba(0,0,0,0.35)";
            ctx.fillRect(cx - 10, cy + 8, 20, 4);
            ctx.drawImage(s.cone, cx - Math.floor(s.cone.width / 2), cy - Math.floor(s.cone.height / 2));
          }
          ctx.restore();
        } else if (item.type === "barrier") {
          ctx.save();
          if (item.status === "HIT" || item.hit) {
            ctx.globalAlpha = 0.52;
            ctx.translate(cx, cy);
            ctx.rotate(0.18);
            ctx.drawImage(s.barrier, -Math.floor(s.barrier.width / 2), -Math.floor(s.barrier.height / 2));
          } else {
            ctx.fillStyle = "rgba(0,0,0,0.35)";
            ctx.fillRect(cx - 22, cy + 8, 44, 5);
            ctx.drawImage(s.barrier, cx - Math.floor(s.barrier.width / 2), cy - Math.floor(s.barrier.height / 2));
          }
          ctx.restore();
        }
      }
    }

    _drawTraffic(ctx, traffic, level) {
      const s = this.sprites;
      for (const car of traffic) {
        const sprite = s.traffic[car.variant % s.traffic.length];
        const hw = Math.floor(sprite.width / 2);
        const hh = Math.floor(sprite.height / 2);
        const cx = Math.floor(car.x);
        const cy = Math.floor(car.y);

        // Headlight glow at dusk/night levels
        if (level.id >= 3) {
          const beam = ctx.createLinearGradient(cx, cy - hh, cx, cy - hh - 28);
          beam.addColorStop(0, "rgba(254, 249, 195, 0.28)");
          beam.addColorStop(1, "rgba(254, 249, 195, 0)");
          ctx.fillStyle = beam;
          ctx.fillRect(cx - hw + 2, cy - hh - 28, sprite.width - 4, 28);
        }

        // Shadow
        ctx.fillStyle = "rgba(0, 0, 0, 0.36)";
        ctx.fillRect(cx - hw + 3, cy - hh + 4, sprite.width, sprite.height);

        ctx.drawImage(sprite, cx - hw, cy - hh);

        // Flashing hazard lights / state border on traffic vehicles
        if (car.status === "COLLIDED") {
          ctx.strokeStyle = "rgba(248, 113, 113, 0.85)";
          ctx.lineWidth = 2;
          ctx.strokeRect(cx - hw - 1, cy - hh - 1, sprite.width + 2, sprite.height + 2);
        } else if (car.status === "YIELDING") {
          ctx.strokeStyle = "rgba(250, 204, 21, 0.75)";
          ctx.lineWidth = 2;
          ctx.strokeRect(cx - hw - 1, cy - hh - 1, sprite.width + 2, sprite.height + 2);
        }

        if (car.flashTimer > 0 && Math.floor(car.flashTimer * 16) % 2 === 0) {
          ctx.fillStyle = "#facc15";
          ctx.fillRect(cx - hw, cy - hh + 2, 6, 6);
          ctx.fillRect(cx + hw - 6, cy - hh + 2, 6, 6);
          ctx.fillRect(cx - hw, cy + hh - 8, 6, 6);
          ctx.fillRect(cx + hw - 6, cy + hh - 8, 6, 6);
        }
      }
    }

    _drawPlayerTaxi(ctx, player, level, world, time) {
      const sprite = this.sprites.taxi;
      const hw = Math.floor(sprite.width / 2);
      const hh = Math.floor(sprite.height / 2);

      // Blink softly after a bump
      if (world && world.invulnTimer > 0 && Math.floor(time * 18) % 2 === 0) {
        ctx.globalAlpha = 0.55;
      }

      ctx.save();
      ctx.translate(Math.floor(player.x), Math.floor(player.y));
      if (world && world.playerTilt) {
        ctx.rotate(world.playerTilt);
      }

      // Ground shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
      ctx.fillRect(-hw + 3, -hh + 5, sprite.width, sprite.height);

      // Boost energy aura
      if (world && world.boostTimer > 0) {
        ctx.strokeStyle = Math.floor(time * 20) % 2 === 0 ? "#38bdf8" : "#facc15";
        ctx.lineWidth = 3;
        ctx.strokeRect(-hw - 3, -hh - 3, sprite.width + 6, sprite.height + 6);
      }

      // Crisp headlight cones
      const beam = ctx.createLinearGradient(0, -hh, 0, -hh - 54);
      beam.addColorStop(0, "rgba(254, 240, 138, 0.42)");
      beam.addColorStop(1, "rgba(254, 240, 138, 0)");
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(-hw + 4, -hh + 2);
      ctx.lineTo(-hw - 10, -hh - 54);
      ctx.lineTo(hw + 10, -hh - 54);
      ctx.lineTo(hw - 4, -hh + 2);
      ctx.closePath();
      ctx.fill();

      // Pixel taxi sprite (drawn crisp at 36x56 logical pixels)
      ctx.drawImage(sprite, -hw, -hh, sprite.width, sprite.height);

      // Small roof passenger status dot (green when occupied, pulsing yellow when empty)
      const dotColor = world && world.hasPassenger
        ? "#4ade80"
        : Math.floor(time * 4) % 2 === 0 ? "#facc15" : "#fef08a";
      ctx.fillStyle = dotColor;
      ctx.fillRect(-3, -2, 6, 4);

      ctx.restore();
      ctx.globalAlpha = 1;
    }

    _drawObjectiveGuide(ctx, player, world, layout, time) {
      const bay = world.activeBay;
      const targetX = bay.side === "left" ? layout.left + 32 : layout.right - 32;
      const targetY = bay.y + bay.height / 2;
      const dx = targetX - player.x;
      const dy = targetY - player.y;
      const dist = Math.hypot(dx, dy);

      if (dist < 70) return;

      const angle = Math.atan2(dy, dx);
      const color = bay.type === "PICKUP" ? "#facc15" : "#4ade80";
      const radius = 44 + Math.sin(time * 8) * 3;
      const ax = player.x + Math.cos(angle) * radius;
      const ay = player.y + Math.sin(angle) * radius;

      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(angle);
      ctx.fillStyle = color;
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(-6, -6);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-6, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    _drawParticles(ctx, particles) {
      for (const pt of particles) {
        const alpha = Math.max(0, pt.life / pt.maxLife);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pt.color;
        ctx.fillRect(Math.floor(pt.x - pt.size / 2), Math.floor(pt.y - pt.size / 2), pt.size, pt.size);
      }
      ctx.globalAlpha = 1;
    }

    _drawRain(ctx, rainDrops, time) {
      ctx.save();
      ctx.strokeStyle = "rgba(191, 219, 254, 0.42)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (const drop of rainDrops) {
        ctx.moveTo(Math.floor(drop.x), Math.floor(drop.y));
        ctx.lineTo(Math.floor(drop.x - drop.length * 0.42), Math.floor(drop.y + drop.length));
      }
      ctx.stroke();

      const pulse = 0.08 + (Math.sin(time * 2) + 1) * 0.012;
      ctx.fillStyle = `rgba(15, 23, 42, ${pulse})`;
      ctx.fillRect(0, 0, this.logicalWidth, this.logicalHeight);
      ctx.restore();
    }

    _drawPopups(ctx, popups) {
      ctx.save();
      ctx.font = "900 13px Consolas, 'Cascadia Code', monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      for (const pop of popups) {
        const alpha = Math.max(0, Math.min(1, (pop.life / pop.maxLife) * 1.4));
        ctx.globalAlpha = alpha;
        const x = Math.floor(pop.x);
        const y = Math.floor(pop.y);
        // Crisp pixel shadow
        ctx.fillStyle = "#0f172a";
        ctx.fillText(pop.text, x + 2, y + 2);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, x, y);
      }
      ctx.restore();
    }

    _drawObjectiveBadge(ctx, level, world, state) {
      if (!world || state === TaxiRush.CONFIG.STATES.TITLE) return;

      const fares = world.fares;
      const isPickup = !world.hasPassenger;
      const arch = fares ? fares.currentArchetype : { id: "STANDARD", label: "FARE", color: "#facc15" };
      const ratio = fares ? fares.getDeadlineRatio() : 1;
      const timeLeft = fares ? fares.fareTimer : 0;
      const streak = fares ? fares.streak : 0;
      const color = isPickup ? arch.color : "#4ade80";
      const label = isPickup ? `PICKUP ${arch.label}` : `DROP ${arch.label}`;
      const x = 12;
      const y = 12;
      const w = 178;
      const h = 54;

      ctx.save();
      ctx.fillStyle = "rgba(11, 15, 23, 0.88)";
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = ratio < 0.28 ? "#ef4444" : color;
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);

      // Indicator square
      ctx.fillStyle = color;
      ctx.fillRect(x + 10, y + 10, 8, 8);

      ctx.fillStyle = color;
      ctx.font = "700 10px Consolas, monospace";
      ctx.textBaseline = "top";
      ctx.fillText(label, x + 24, y + 9);

      // Deadline timer text right-aligned
      ctx.textAlign = "right";
      ctx.fillStyle = ratio < 0.28 ? "#f87171" : "#e2e8f0";
      ctx.fillText(`${timeLeft.toFixed(1)}s`, x + w - 10, y + 9);
      ctx.textAlign = "left";

      // Per-fare deadline progress bar
      const barW = w - 20;
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(x + 10, y + 25, barW, 8);
      ctx.fillStyle = ratio > 0.5 ? "#4ade80" : ratio > 0.28 ? "#facc15" : "#ef4444";
      ctx.fillRect(x + 10, y + 25, Math.max(0, Math.round(barW * ratio)), 8);

      ctx.fillStyle = "#cbd5e1";
      ctx.font = "700 10px Consolas, monospace";
      const subText = world.taxi && world.taxi.oilTimer > 0
        ? "SLIPPING! OIL!"
        : streak > 1
          ? `STREAK x${streak} BONUS`
          : world.boostTimer > 0
            ? "TURBO BOOST!"
            : isPickup ? "DRIVE TO YELLOW BAY" : "DRIVE TO GREEN BAY";
      ctx.fillText(subText, x + 10, y + 38);
      ctx.restore();
    }

    _drawMidtownMechanicBanner(ctx, level, world, state) {
      if (
        level.id !== 2 ||
        state !== TaxiRush.CONFIG.STATES.PLAYING ||
        !world ||
        world.elapsed > 14
      ) return;

      const alpha = world.elapsed < 12 ? 1 : 1 - (world.elapsed - 12) / 2;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = "rgba(11, 15, 23, 0.92)";
      ctx.fillRect(12, 12, 286, 52);
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 2;
      ctx.strokeRect(13, 13, 284, 50);
      ctx.fillStyle = "#fbbf24";
      ctx.font = "700 9px Consolas, monospace";
      ctx.textBaseline = "top";
      ctx.fillText("NEW MECHANIC · TRAFFIC LIGHTS", 24, 21);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "700 12px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText("STOP ON RED · AMBER SLOWS", 24, 36);
      ctx.fillText("WATCH ORANGE WARNINGS · CHANGE LANES", 24, 50);
      ctx.restore();
    }

    _drawExpressMechanicBanner(ctx, level, world, state) {
      if (
        level.id !== 3 ||
        state !== TaxiRush.CONFIG.STATES.PLAYING ||
        !world ||
        world.elapsed > 16
      ) return;

      const alpha = world.elapsed < 13 ? 1 : 1 - (world.elapsed - 13) / 3;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = "rgba(8, 51, 68, 0.94)";
      ctx.fillRect(12, 12, 300, 52);
      ctx.strokeStyle = "#22d3ee";
      ctx.lineWidth = 2;
      ctx.strokeRect(13, 13, 298, 50);
      ctx.fillStyle = "#67e8f9";
      ctx.font = "700 9px Consolas, monospace";
      ctx.textBaseline = "top";
      ctx.fillText("NEW MECHANIC · EXPRESS GATES", 24, 21);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "700 12px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText("ENTER THE NUMBERED CYAN LANE", 24, 36);
      ctx.fillText("CLEAR 3 GATES · WRONG LANE COSTS 1s", 24, 50);
      ctx.restore();
    }

    _drawNightRushBanner(ctx, level, world, state) {
      if (
        level.id !== 4 ||
        state !== TaxiRush.CONFIG.STATES.PLAYING ||
        !world ||
        world.elapsed > 16
      ) return;

      const alpha = world.elapsed < 13 ? 1 : 1 - (world.elapsed - 13) / 3;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = "rgba(36, 30, 56, 0.94)";
      ctx.fillRect(12, 12, 318, 52);
      ctx.strokeStyle = "#a78bfa";
      ctx.lineWidth = 2;
      ctx.strokeRect(13, 13, 316, 50);
      ctx.fillStyle = "#c4b5fd";
      ctx.font = "700 9px Consolas, monospace";
      ctx.textBaseline = "top";
      ctx.fillText("NIGHT CHALLENGE · RAIN", 24, 21);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "700 12px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText("WET ROAD: STEERING IS LIGHTER", 24, 36);
      ctx.fillText("FOLLOW CYAN GATES · READ RED LIGHTS", 24, 50);
      ctx.restore();
    }

    _drawGrandChallengeBanner(ctx, level, world, state) {
      if (
        level.id !== 5 ||
        state !== TaxiRush.CONFIG.STATES.PLAYING ||
        !world ||
        world.elapsed > 18
      ) return;

      const alpha = world.elapsed < 15 ? 1 : 1 - (world.elapsed - 15) / 3;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = "rgba(26, 16, 37, 0.96)";
      ctx.fillRect(12, 12, 336, 66);
      ctx.strokeStyle = "#f472b6";
      ctx.lineWidth = 2;
      ctx.strokeRect(13, 13, 334, 64);
      ctx.fillStyle = "#f9a8d4";
      ctx.font = "700 9px Consolas, monospace";
      ctx.textBaseline = "top";
      ctx.fillText("FINAL STAGE · GRAND CHALLENGE", 24, 21);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "700 11px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText("5 MISSIONS · 5 TIMED GATES · RED LIGHTS", 24, 36);
      ctx.fillText("RAIN · COMBO HAZARDS · NIGHT RESERVE", 24, 51);
      ctx.restore();
    }

    _drawNightResource(ctx, world) {
      const reserve = Math.max(0, world.taxi.resourceReserve || 0);
      const maxReserve = world.taxi.maxResourceReserve || world.level.resourceReserve || 30;
      const ratio = Math.max(0, Math.min(1, reserve / maxReserve));
      const x = 12;
      const y = 72;
      ctx.save();
      ctx.fillStyle = "rgba(11, 15, 23, 0.88)";
      ctx.fillRect(x, y, 170, 30);
      ctx.strokeStyle = ratio < 0.25 ? "#f87171" : "#a78bfa";
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, 168, 28);
      ctx.fillStyle = ratio < 0.25 ? "#f87171" : "#67e8f9";
      ctx.fillRect(x + 8, y + 18, 154 * ratio, 5);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "700 9px Consolas, monospace";
      ctx.textBaseline = "top";
      ctx.fillText(`NIGHT RESERVE ${Math.ceil(reserve)} / ${maxReserve}`, x + 8, y + 6);
      ctx.restore();
    }

    _drawLevelBanner(ctx, level, layout) {
      const badgeW = 192;
      const badgeH = 44;
      const x = this.logicalWidth - badgeW - 12;
      const y = 12;

      ctx.save();
      ctx.fillStyle = "rgba(11, 15, 23, 0.84)";
      ctx.fillRect(x, y, badgeW, badgeH);
      ctx.strokeStyle = level.palette.accent;
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, badgeW - 2, badgeH - 2);

      ctx.fillStyle = level.palette.accent;
      ctx.font = "700 10px Consolas, monospace";
      ctx.textBaseline = "top";
      ctx.fillText(`LEVEL ${level.id}/${TaxiRush.CONFIG.TOTAL_LEVELS} · ${level.lanes} LANES`, x + 10, y + 9);

      ctx.fillStyle = "#f8fafc";
      ctx.font = "700 13px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText(level.name, x + 10, y + 22);

      // Subtle lane guide ticks at bottom edge
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = level.palette.accent;
      for (let i = 0; i < level.lanes; i++) {
        const cx = Math.floor(layout.left + layout.laneWidth * (i + 0.5));
        ctx.fillRect(cx - 10, this.logicalHeight - 6, 20, 3);
      }
      ctx.restore();
    }

    _drawLevelObjectivesPanel(ctx, snapshot) {
      if (!snapshot.progression || snapshot.state === TaxiRush.CONFIG.STATES.TITLE) return;
      const objectives = snapshot.progression.getObjectives(snapshot.level, snapshot, snapshot.world);
      if (!objectives || objectives.length === 0) return;

      const w = 192;
      const rowH = 16;
      const h = 20 + objectives.length * rowH + 6;
      const x = this.logicalWidth - w - 12;
      const y = 62;

      ctx.save();
      ctx.fillStyle = "rgba(11, 15, 23, 0.84)";
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.42)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

      ctx.fillStyle = "#facc15";
      ctx.font = "700 9px Consolas, monospace";
      ctx.textBaseline = "top";
      ctx.fillText("OBJECTIVES", x + 9, y + 6);

      for (let i = 0; i < objectives.length; i++) {
        const obj = objectives[i];
        const ry = y + 20 + i * rowH;

        ctx.fillStyle = obj.done ? "#4ade80" : "#94a3b8";
        ctx.font = "700 10px Consolas, monospace";
        ctx.fillText(obj.done ? "✓" : "○", x + 9, ry);

        ctx.fillStyle = obj.done ? "#bbf7d0" : "#e2e8f0";
        ctx.font = "600 10px 'Segoe UI', system-ui, sans-serif";
        const shortLabel = obj.id === "DELIVER_TARGET"
          ? `Deliver ${snapshot.level.targetFares}`
          : obj.id === "SCORE_TARGET"
            ? "Score goal"
            : obj.id === "NO_MISS"
              ? "No missed fares"
              : obj.id === "NO_RED_LIGHTS"
                ? "Clean intersections"
                : obj.id === "EXPRESS_GATES"
                  ? "Express gates"
                  : obj.id === "NIGHT_NOGO"
                    ? "Night clean route"
                    : obj.id === "GRAND_CHALLENGE"
                      ? "Grand challenge"
                  : obj.label;
        ctx.fillText(shortLabel, x + 22, ry);

        ctx.textAlign = "right";
        ctx.fillStyle = obj.done ? "#4ade80" : "#cbd5e1";
        ctx.font = "700 9px Consolas, monospace";
        ctx.fillText(obj.progressText, x + w - 9, ry + 1);
        ctx.textAlign = "left";
      }

      ctx.restore();
    }

    _drawSteeringOverlay(ctx, player, world, input, layout, time) {
      const target = world.lockedTarget;
      if (!target) return;

      let tx = target.x;
      let ty = target.y;
      if (target.kind === "bay" && world.activeBay) {
        tx = world.activeBay.side === "left" ? layout.left + 32 : layout.right - 32;
        ty = world.activeBay.y + world.activeBay.height / 2;
      } else if (target.kind === "item" && target.ref) {
        tx = target.ref.x;
        ty = target.ref.y;
      }
      if (typeof tx !== "number" || typeof ty !== "number") return;

      const color = target.color || "#f8fafc";
      ctx.save();
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.lineDashOffset = -time * 40;
      ctx.beginPath();
      ctx.moveTo(player.x, player.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.setLineDash([]);

      // Target marker ring
      const size = 14 + Math.sin(time * 10) * 3;
      ctx.globalAlpha = 0.9;
      ctx.strokeRect(Math.floor(tx - size / 2), Math.floor(ty - size / 2), size, size);
      ctx.restore();
    }

    _drawHornWaves(ctx, hornWaves) {
      ctx.save();
      for (const w of hornWaves) {
        const alpha = Math.max(0, w.life / w.maxLife);
        ctx.globalAlpha = alpha * 0.85;
        ctx.strokeStyle = "#fef08a";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(Math.floor(w.x), Math.floor(w.y), w.radius, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawHoverReticle(ctx, world, input, time) {
      if (!input || !input.pointer || !input.pointer.inside) return;
      const hover = world.hoveredObject;

      ctx.save();
      if (hover) {
        const pulse = Math.round(Math.sin(time * 10) * 2);
        const hw = Math.floor(hover.w / 2) + pulse;
        const hh = Math.floor(hover.h / 2) + pulse;
        const x = Math.floor(hover.x);
        const y = Math.floor(hover.y);
        const corner = 7;

        ctx.strokeStyle = hover.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        // Top-left bracket
        ctx.moveTo(x - hw, y - hh + corner);
        ctx.lineTo(x - hw, y - hh);
        ctx.lineTo(x - hw + corner, y - hh);
        // Top-right bracket
        ctx.moveTo(x + hw - corner, y - hh);
        ctx.lineTo(x + hw, y - hh);
        ctx.lineTo(x + hw, y - hh + corner);
        // Bottom-left bracket
        ctx.moveTo(x - hw, y + hh - corner);
        ctx.lineTo(x - hw, y + hh);
        ctx.lineTo(x - hw + corner, y + hh);
        // Bottom-right bracket
        ctx.moveTo(x + hw - corner, y + hh);
        ctx.lineTo(x + hw, y + hh);
        ctx.lineTo(x + hw, y + hh - corner);
        ctx.stroke();

        // Compact label pill above object
        ctx.font = "900 10px Consolas, monospace";
        const tw = ctx.measureText(hover.label).width + 10;
        const lx = Math.floor(x - tw / 2);
        const ly = Math.max(8, Math.floor(y - hh - 18));
        ctx.fillStyle = "rgba(11, 15, 23, 0.9)";
        ctx.fillRect(lx, ly, tw, 14);
        ctx.strokeStyle = hover.color;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(lx + 0.5, ly + 0.5, tw - 1, 13);
        ctx.fillStyle = hover.color;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(hover.label, x, ly + 7.5);
      } else {
        // Minimal crosshair cursor on empty road
        const px = Math.floor(input.pointer.x);
        const py = Math.floor(input.pointer.y);
        ctx.strokeStyle = "rgba(250, 204, 21, 0.65)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px - 7, py);
        ctx.lineTo(px - 2, py);
        ctx.moveTo(px + 2, py);
        ctx.lineTo(px + 7, py);
        ctx.moveTo(px, py - 7);
        ctx.lineTo(px, py - 2);
        ctx.moveTo(px, py + 2);
        ctx.lineTo(px, py + 7);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawControlHud(ctx, world, input, state) {
      if (!world || !input || state === TaxiRush.CONFIG.STATES.TITLE) return;
      const taxi = world.taxi;
      const hornReady = taxi ? taxi.getHornCharge() : 1;
      const dashReady = taxi ? taxi.getDashCharge() : 1;
      const integrity = taxi ? taxi.integrity : 4;
      const maxIntegrity = taxi ? taxi.maxIntegrity : 4;
      const speedKmh = taxi ? Math.round(taxi.speedKmh) : 60;

      const x = 12;
      const y = this.logicalHeight - 68;
      const w = 176;
      const h = 56;

      ctx.save();
      ctx.fillStyle = "rgba(11, 15, 23, 0.86)";
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

      const device = input.activeDevice === "mouse"
        ? (input.mouseMode === "drag" ? "MOUSE:DRAG" : "MOUSE:FLW")
        : "KEYBOARD";

      ctx.fillStyle = "#facc15";
      ctx.font = "700 10px Consolas, monospace";
      ctx.textBaseline = "top";
      ctx.fillText(device, x + 8, y + 6);

      ctx.textAlign = "right";
      ctx.fillStyle = taxi && taxi.isBoosted() ? "#38bdf8" : "#f8fafc";
      ctx.fillText(`${speedKmh} KM/H`, x + w - 8, y + 6);
      ctx.textAlign = "left";

      // Integrity / hull pips + live taxi state tag
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "700 9px Consolas, monospace";
      ctx.fillText("HULL", x + 8, y + 22);
      for (let i = 0; i < maxIntegrity; i++) {
        const px = x + 38 + i * 16;
        ctx.fillStyle = i < integrity
          ? (integrity === 1 ? "#ef4444" : integrity === 2 ? "#facc15" : "#4ade80")
          : "#1e293b";
        ctx.fillRect(px, y + 22, 13, 8);
      }

      if (taxi) {
        const st = taxi.getStatusLabel();
        ctx.textAlign = "right";
        ctx.fillStyle =
          taxi.status === "DAMAGED" || taxi.status === "DISABLED"
            ? "#f87171"
            : taxi.status === "SLIPPING"
              ? "#c084fc"
              : taxi.isBoosted()
                ? "#38bdf8"
                : "#4ade80";
        ctx.fillText(st, x + w - 8, y + 22);
        ctx.textAlign = "left";
      }

      // Horn bar
      ctx.fillStyle = "#e2e8f0";
      ctx.fillText("HORN", x + 8, y + 38);
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(x + 38, y + 39, 44, 7);
      ctx.fillStyle = hornReady >= 1 ? "#facc15" : "#ca8a04";
      ctx.fillRect(x + 38, y + 39, Math.round(44 * hornReady), 7);

      // Dash bar
      ctx.fillStyle = "#e2e8f0";
      ctx.fillText("DASH", x + 90, y + 38);
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(x + 120, y + 39, 44, 7);
      ctx.fillStyle = dashReady >= 1 ? "#38bdf8" : "#0369a1";
      ctx.fillRect(x + 120, y + 39, Math.round(44 * dashReady), 7);

      ctx.restore();
    }

    _drawTrainingRoadDecal(ctx, layout, decalY) {
      const y = Math.floor(decalY);
      const cx = Math.floor(layout.left + layout.width / 2);

      ctx.save();
      ctx.globalAlpha = 0.36;
      ctx.fillStyle = "#4ade80";
      ctx.fillRect(layout.left + 12, y - 22, layout.width - 24, 4);
      ctx.fillRect(layout.left + 12, y + 18, layout.width - 24, 4);

      ctx.fillStyle = "#f8fafc";
      ctx.font = "900 18px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("TRAINING ROUTE · START", cx, y);
      ctx.restore();
    }

    _drawTrainingGuideBanner(ctx, snapshot, layout, time) {
      const world = snapshot.world;
      const guide = world ? world.training : null;
      if (!guide || !guide.active || guide.dismissed || snapshot.state !== TaxiRush.CONFIG.STATES.PLAYING) {
        return;
      }

      const step = guide.getCurrentStep();
      if (!step) return;

      const text = guide.getDynamicInstruction(snapshot);
      const flash = guide.flashTimer > 0 && Math.floor(time * 12) % 2 === 0;
      const cardW = 410;
      const cardH = 54;
      const x = Math.floor((this.logicalWidth - cardW) / 2 + 34);
      const y = this.logicalHeight - cardH - 12;

      ctx.save();
      ctx.fillStyle = "rgba(11, 15, 23, 0.9)";
      ctx.fillRect(x, y, cardW, cardH);
      ctx.strokeStyle = flash ? "#f8fafc" : step.accent;
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, cardW - 2, cardH - 2);

      // Step title + progress label
      ctx.font = "700 10px Consolas, monospace";
      ctx.textBaseline = "top";
      ctx.fillStyle = step.accent;
      ctx.fillText(step.title.toUpperCase(), x + 12, y + 9);

      ctx.textAlign = "right";
      ctx.fillStyle = "#94a3b8";
      ctx.fillText(`${guide.getProgressText()}  [T] HIDE`, x + cardW - 12, y + 9);
      ctx.textAlign = "left";

      // Clear instruction text
      ctx.fillStyle = "#f8fafc";
      ctx.font = "600 12px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText(text, x + 12, y + 25);

      // Step progress pips along bottom
      const pipW = 18;
      const gap = 5;
      for (let i = 0; i < guide.steps.length; i++) {
        ctx.fillStyle = i < guide.stepIndex
          ? "#4ade80"
          : i === guide.stepIndex
            ? step.accent
            : "#1e293b";
        ctx.fillRect(x + 12 + i * (pipW + gap), y + cardH - 8, pipW, 4);
      }

      if (guide.completedBannerTimer > 0) {
        ctx.fillStyle = "#4ade80";
        ctx.font = "900 10px Consolas, monospace";
        ctx.textAlign = "right";
        ctx.fillText("STEP DONE!", x + cardW - 12, y + cardH - 12);
      }

      ctx.restore();
    }

    _drawDebugPanel(ctx, snapshot, layout) {
      const w = snapshot.world;
      const col = TaxiRush.Collision;

      // Draw exact sprite collision hitboxes across the canvas when Debug is active
      if (col && w) {
        ctx.save();
        ctx.lineWidth = 1.5;

        const drawBox = (box, color) => {
          ctx.strokeStyle = color;
          ctx.strokeRect(box.left + 0.5, box.top + 0.5, box.w - 1, box.h - 1);
        };

        drawBox(col.getSpriteBox(snapshot.player, 2, 2), "#facc15");

        if (w.fares && w.fares.activeBay) {
          drawBox(w.fares.getBayBox(w.fares.activeBay, layout), "#22d3ee");
        }

        for (const car of w.traffic) {
          drawBox(col.getSpriteBox(car, 3, 3), car.status === "COLLIDED" ? "#ef4444" : "#fb7185");
        }

        for (const item of w.items) {
          if (item.status !== "ACTIVE") continue;
          const color =
            item.type === "coin" || item.type === "fuel" ? "#4ade80"
              : item.type === "oil" ? "#c084fc"
                : item.type === "boost" ? "#38bdf8"
                  : "#fb923c";
          drawBox(col.getSpriteBox(item, 1, 1), color);
        }
        ctx.restore();
      }

      const st = w && w.stateStats ? w.stateStats : null;
      const lines = [
        `CANVAS  ${this.logicalWidth}x${this.logicalHeight} (dpr ${this.dpr.toFixed(1)})`,
        `STATE   ${snapshot.state}  LVL ${snapshot.level.id}`,
        `FPS     ${snapshot.fps.toFixed(0)}  dt ${(snapshot.lastDt * 1000).toFixed(1)}ms`,
        `TAXI    ${w && w.taxi ? w.taxi.status : "-"}  hp ${w && w.taxi ? w.taxi.integrity : "-"}`,
        w ? `WORLD   cars ${w.traffic.length}  items ${w.items.length}  warnings ${w.pendingHazards ? w.pendingHazards.length : 0}  fx ${w.particles.length}` : "WORLD   none",
        st ? `STATS   hit ${st.collisions}  miss ${st.nearMisses}  kick ${st.kicks}  blk ${st.blockedActions}` : "",
        st ? `ROUTE   gates ${st.expressGatesCleared}  gateMiss ${st.expressGateMisses}  red ${st.redLightViolations}` : "",
        st ? `WEATHER rainDrops ${w ? w.rainDrops.length : 0}  hydroplanes ${st.rainHydroplanes}` : "",
        w && w.fares ? `FARES   ${w.fares.activeBay ? w.fares.activeBay.status : "NONE"}  onTime ${w.fares.onTimeDeliveries}  late ${w.fares.missedFares}` : "",
        w && w.training && w.training.active ? `GUIDE   ${w.training.getProgressText()} (${w.training.getCurrentStep().id})` : "",
      ].filter(Boolean);

      const panelX = 12;
      const panelY = 74;
      const panelW = 248;
      const lineH = 15;
      const panelH = lines.length * lineH + 16;

      ctx.save();
      ctx.fillStyle = "rgba(11, 15, 23, 0.88)";
      ctx.fillRect(panelX, panelY, panelW, panelH);
      ctx.strokeStyle = "rgba(250, 204, 21, 0.6)";
      ctx.lineWidth = 2;
      ctx.strokeRect(panelX + 1, panelY + 1, panelW - 2, panelH - 2);

      ctx.fillStyle = "#e2e8f0";
      ctx.font = "11px Consolas, 'Cascadia Code', monospace";
      ctx.textBaseline = "top";

      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], panelX + 10, panelY + 9 + i * lineH);
      }

      ctx.restore();
    }
  }

  TaxiRush.Renderer = Renderer;
})(window);
