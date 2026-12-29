(function (global) {
  "use strict";

  const TaxiRush = (global.TaxiRush = global.TaxiRush || {});

  function init() {
    const canvas = document.getElementById("gameCanvas");
    if (!canvas) {
      throw new Error("Missing #gameCanvas element.");
    }

    const ui = {
      hudLevel: document.getElementById("hudLevel"),
      hudScore: document.getElementById("hudScore"),
      hudFares: document.getElementById("hudFares"),
      hudTime: document.getElementById("hudTime"),
      hudState: document.getElementById("hudState"),
      hudObjective: document.getElementById("hudObjective"),
      hudResourceLabel: document.getElementById("hudResourceLabel"),
      hudResource: document.getElementById("hudResource"),
      hudWarning: document.getElementById("hudWarning"),
      overlay: document.getElementById("overlay"),
      overlayEyebrow: document.getElementById("overlayEyebrow"),
      overlayTitle: document.getElementById("overlayTitle"),
      overlayMessage: document.getElementById("overlayMessage"),
      levelPicker: document.getElementById("levelPicker"),
      overlayDetails: document.getElementById("overlayDetails"),
      overlayActions: document.getElementById("overlayActions"),
      levelStrip: document.getElementById("levelStrip"),
      btnPause: document.getElementById("btnPause"),
      btnRestart: document.getElementById("btnRestart"),
      btnMouseMode: document.getElementById("btnMouseMode"),
      btnDebug: document.getElementById("btnDebug"),
      btnTitle: document.getElementById("btnTitle"),
      btnResetProgress: document.getElementById("btnResetProgress"),
    };

    const renderer = new TaxiRush.Renderer(canvas);
    const input = new TaxiRush.InputManager(global, canvas);
    const world = new TaxiRush.WorldSystem();
    const progression = new TaxiRush.ProgressionManager(TaxiRush.CONFIG.TOTAL_LEVELS);

    const engine = new TaxiRush.GameEngine({
      renderer,
      input,
      world,
      progression,
      callbacks: {
        onStateChange: () => syncOverlay(engine, ui),
        onLevelLoad: () => syncLevelSelectors(engine, ui),
        onHudUpdate: (snapshot) => syncHud(snapshot, ui),
      },
    });

    engine.registerSystem(world);
    world.reset(engine.level, engine);

    buildLevelControls(engine, ui);
    wireToolbar(engine, ui);
    syncLevelSelectors(engine, ui);
    syncOverlay(engine, ui);
    syncHud(engine.getSnapshot(), ui);

    global.addEventListener("resize", () => renderer.resize());

    // Expose handle for quick inspection and Phase 2 testing
    global.taxiRushGame = engine;

    engine.startLoop();
  }

  function buildLevelControls(engine, ui) {
    ui.levelPicker.innerHTML = "";
    ui.levelStrip.innerHTML = "";

    TaxiRush.LEVELS.forEach((level, index) => {
      // Title overlay level cards
      const card = document.createElement("button");
      card.type = "button";
      card.className = "level-card-btn";
      card.dataset.levelIndex = String(index);
      card.innerHTML =
        `<span class="lvl-num">L${level.id}</span>` +
        `<span class="lvl-name">${level.shortName}</span>`;
      card.addEventListener("click", () => {
        if (engine.progression && !engine.progression.isLevelUnlocked(index)) return;
        engine.selectLevel(index);
        syncLevelSelectors(engine, ui);
      });
      ui.levelPicker.appendChild(card);

      // Quick toolbar switcher pills
      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = "btn btn-pill";
      pill.dataset.levelIndex = String(index);
      pill.title = `Jump to Level ${level.id}: ${level.name}`;
      pill.textContent = `L${level.id}`;
      pill.addEventListener("click", () => {
        engine.loadLevel(index, { keepState: false, enforceUnlock: true });
      });
      ui.levelStrip.appendChild(pill);
    });
  }

  function wireToolbar(engine, ui) {
    ui.btnPause.addEventListener("click", () => engine.togglePause());
    ui.btnRestart.addEventListener("click", () => engine.restartLevel());
    if (ui.btnMouseMode) {
      ui.btnMouseMode.addEventListener("click", () => {
        engine.input.toggleMouseMode();
        syncHud(engine.getSnapshot(), ui);
      });
    }
    ui.btnDebug.addEventListener("click", () => engine.toggleDebug());
    ui.btnTitle.addEventListener("click", () => engine.returnToTitle());
    if (ui.btnResetProgress) {
      ui.btnResetProgress.addEventListener("click", () => {
        if (engine.progression) {
          engine.progression.resetProgress();
          engine.selectLevel(0);
          engine.returnToTitle();
          syncLevelSelectors(engine, ui);
          syncOverlay(engine, ui);
        }
      });
    }
  }

  function renderStars(count) {
    let out = "";
    for (let i = 0; i < 3; i++) {
      out += i < count ? "★" : "☆";
    }
    return out;
  }

  function syncLevelSelectors(engine, ui) {
    const activeIndex = engine.currentLevelIndex;
    const prog = engine.progression;

    ui.levelPicker.querySelectorAll(".level-card-btn").forEach((btn) => {
      const idx = Number(btn.dataset.levelIndex);
      const level = TaxiRush.LEVELS[idx];
      const unlocked = prog ? prog.isLevelUnlocked(idx) : true;
      const record = prog ? prog.getLevelRecord(level.id) : null;

      btn.classList.toggle("selected", idx === activeIndex);
      btn.classList.toggle("locked", !unlocked);
      btn.disabled = !unlocked;
      btn.title = unlocked
        ? `Level ${level.id}: ${level.name}`
        : `Complete Level ${level.id - 1} to unlock Level ${level.id}`;

      const badge = !unlocked
        ? "LOCKED"
        : record && record.bestStars > 0
          ? renderStars(record.bestStars)
          : level.isTraining ? "GUIDE" : "OPEN";

      btn.innerHTML =
        `<span class="lvl-num">${unlocked ? `L${level.id}` : "LOCK"}</span>` +
        `<span class="lvl-name">${level.shortName}</span>` +
        `<span class="lvl-meta">${badge}</span>`;
    });

    ui.levelStrip.querySelectorAll(".btn-pill").forEach((btn) => {
      const idx = Number(btn.dataset.levelIndex);
      const unlocked = prog ? prog.isLevelUnlocked(idx) : true;
      btn.classList.toggle("active", idx === activeIndex);
      btn.classList.toggle("locked", !unlocked);
      btn.disabled = !unlocked;
      btn.textContent = unlocked ? `L${idx + 1}` : `L${idx + 1}`;
      btn.title = unlocked
        ? `Level ${idx + 1}: ${TaxiRush.LEVELS[idx].name}`
        : `Complete Level ${idx} to unlock Level ${idx + 1}`;
    });
  }

  function syncHud(snapshot, ui) {
    const STATES = TaxiRush.CONFIG.STATES;

    ui.hudLevel.textContent = `${snapshot.level.id} / ${TaxiRush.CONFIG.TOTAL_LEVELS}`;
    ui.hudScore.textContent = String(snapshot.score);
    ui.hudFares.textContent = `${snapshot.faresCompleted} / ${snapshot.level.targetFares}`;
    ui.hudTime.textContent = `${snapshot.timeRemaining.toFixed(1)}s`;
    ui.hudTime.classList.toggle("hud-urgent", snapshot.state === STATES.PLAYING && snapshot.timeRemaining <= 10);
    ui.hudState.textContent = TaxiRush.CONFIG.STATE_LABELS[snapshot.state] || snapshot.state;

    const world = snapshot.world;
    const faresDone = snapshot.faresCompleted;
    const target = snapshot.level.targetFares;
    ui.hudObjective.textContent =
      snapshot.state === STATES.PLAYING
        ? `${Math.min(faresDone, target)} / ${target} fares`
        : snapshot.state === STATES.LEVEL_COMPLETE
          ? "Route cleared"
          : snapshot.state === STATES.VICTORY
            ? "Grand mission complete"
            : "Standby";

    if (snapshot.level.id === 4 || snapshot.level.id === 5) {
      const reserve = world && world.taxi ? Math.ceil(world.taxi.resourceReserve || 0) : 0;
      const maxReserve = world && world.taxi
        ? world.taxi.maxResourceReserve || snapshot.level.resourceReserve || 30
        : snapshot.level.resourceReserve || 30;
      ui.hudResourceLabel.textContent = "Reserve";
      ui.hudResource.textContent = `${reserve} / ${maxReserve}`;
      ui.hudResource.parentElement.classList.toggle("hud-urgent", reserve <= 6);
    } else {
      const integrity = world && world.taxi ? world.taxi.integrity : 4;
      const maxIntegrity = world && world.taxi ? world.taxi.maxIntegrity : 4;
      ui.hudResourceLabel.textContent = "Integrity";
      ui.hudResource.textContent = `${integrity} / ${maxIntegrity}`;
      ui.hudResource.parentElement.classList.toggle("hud-urgent", integrity <= 1);
    }

    let warning = "Clear";
    if (snapshot.state === STATES.PLAYING) {
      if (snapshot.timeRemaining <= 10) warning = "Time low!";
      const deadline = world && world.fares ? world.fares.getDeadlineRatio() : 1;
      if (deadline <= 0.25) warning = "Fare deadline!";
      if (world && world.taxi && world.taxi.status !== "NORMAL") {
        warning = world.taxi.getStatusLabel();
      }
      if (snapshot.level.id === 4 || snapshot.level.id === 5) {
        const reserve = world && world.taxi ? world.taxi.resourceReserve || 0 : 30;
        if (reserve <= 6) warning = "Reserve critical!";
      }
      const phase = world && world.getIntersectionPhase ? world.getIntersectionPhase() : "GREEN";
      if (snapshot.level.intersectionEnabled && phase === "RED") warning = "RED LIGHT";
      if (snapshot.level.intersectionEnabled && phase === "AMBER") warning = "AMBER · SLOW";
    } else if (snapshot.state === STATES.PAUSED) {
      warning = "Paused";
    } else if (snapshot.state === STATES.GAME_OVER) {
      warning = "Retry required";
    }
    ui.hudWarning.textContent = warning;
    ui.hudWarning.parentElement.classList.toggle(
      "hud-urgent",
      warning !== "Clear" && warning !== "Paused"
    );

    ui.btnPause.textContent = snapshot.state === STATES.PAUSED ? "Resume" : "Pause";
    ui.btnPause.disabled =
      snapshot.state !== STATES.PLAYING && snapshot.state !== STATES.PAUSED;

    ui.btnDebug.setAttribute("aria-pressed", String(snapshot.showDebug));
    ui.btnDebug.textContent = snapshot.showDebug ? "Debug: On" : "Debug: Off";

    if (ui.btnMouseMode && snapshot.input) {
      const isFollow = snapshot.input.mouseMode === "follow";
      ui.btnMouseMode.textContent = isFollow ? "Mouse: Follow" : "Mouse: Drag";
      ui.btnMouseMode.setAttribute("aria-pressed", String(isFollow));
    }
  }

  function syncOverlay(engine, ui) {
    const STATES = TaxiRush.CONFIG.STATES;
    const state = engine.state;
    const level = engine.level;

    syncLevelSelectors(engine, ui);

    if (state === STATES.PLAYING) {
      ui.overlay.classList.add("hidden");
      return;
    }

    ui.overlay.classList.remove("hidden");
    ui.overlayActions.innerHTML = "";
    if (ui.overlayDetails) ui.overlayDetails.innerHTML = "";
    ui.levelPicker.style.display = state === STATES.TITLE ? "grid" : "none";

    if (state === STATES.TITLE) {
      ui.overlayEyebrow.textContent = "Phase 16 · Live HUD";
      ui.overlayTitle.textContent = "Taxi Rush";
      const unlocked = engine.progression ? engine.progression.getUnlockedLevel() : 5;
      ui.overlayMessage.textContent =
        level.id === 2
          ? `Level 2: Midtown — Read amber/red signals, use hazard warnings to switch lanes, collect recovery fuel, and complete 4 fares before time expires.`
          : level.id === 3
            ? `Level 3: Highway Express — Merge across four lanes, enter numbered cyan gates, and complete 6 long-route fares before 72 seconds expire.`
          : level.id === 4
            ? `Level 4: Night City Rush — Manage the draining reserve, beat timed cyan gates, avoid stacked hazards, obey lights, and complete 7 fares.`
          : level.id === 5
            ? `Level 5: Grand Taxi Challenge — Complete 5 passenger missions while combining rain, timed gates, intersections, stacked hazards, traffic, and the draining reserve.`
          : `Level ${level.id}: ${level.name} — ${level.subtitle} (${unlocked}/5 Unlocked)`;
      addActionButton(ui.overlayActions, `Start Level ${level.id}`, "btn btn-primary", () => {
        engine.startGame(engine.selectedLevelIndex);
      });
    } else if (state === STATES.PAUSED) {
      ui.overlayEyebrow.textContent = `Level ${level.id} · ${level.name}`;
      ui.overlayTitle.textContent = "Paused";
      ui.overlayMessage.textContent = "Game loop updates are paused. Resume or restart anytime.";
      if (ui.overlayDetails && engine.progression) {
        renderObjectivesList(
          ui.overlayDetails,
          engine.progression.getObjectives(level, engine, engine.world)
        );
      }
      addActionButton(ui.overlayActions, "Resume", "btn btn-primary", () => engine.togglePause());
      addActionButton(ui.overlayActions, "Restart Level", "btn btn-secondary", () => engine.restartLevel());
      addActionButton(ui.overlayActions, "Main Menu", "btn btn-secondary", () => engine.returnToTitle());
    } else if (state === STATES.LEVEL_COMPLETE) {
      const result = engine.lastResult;
      ui.overlayEyebrow.textContent = result && result.newlyUnlockedLevel
        ? `Level ${result.newlyUnlockedLevel} Unlocked!`
        : "Level Cleared";
      ui.overlayTitle.textContent = `${level.name} Complete`;
      ui.overlayMessage.textContent = engine.endReason || "Proceed to the next city district.";
      if (ui.overlayDetails && result) {
        renderResultDetails(ui.overlayDetails, result);
      }
      addActionButton(
        ui.overlayActions,
        level.isTraining ? "Start Level 2: Midtown" : level.id === 5 ? "Final Stage Complete" : `Start Level ${level.id + 1}`,
        "btn btn-primary",
        () => engine.nextLevel()
      );
      addActionButton(ui.overlayActions, "Replay Level", "btn btn-secondary", () => engine.restartLevel());
    } else if (state === STATES.GAME_OVER) {
      const result = engine.lastResult;
      ui.overlayEyebrow.textContent = `Level ${level.id} · ${level.name}`;
      ui.overlayTitle.textContent = engine.world && engine.world.taxi.integrity <= 0 ? "Taxi Disabled" : "Time Up";
      ui.overlayMessage.textContent = engine.endReason || "Try this level again.";
      if (ui.overlayDetails && result) {
        renderResultDetails(ui.overlayDetails, result);
      }
      addActionButton(ui.overlayActions, "Retry Level", "btn btn-primary", () => engine.restartLevel());
      addActionButton(ui.overlayActions, "Main Menu", "btn btn-secondary", () => engine.returnToTitle());
    } else if (state === STATES.VICTORY) {
      const result = engine.lastResult;
      ui.overlayEyebrow.textContent = "5 / 5 Levels Cleared";
      const perfect = result && result.objectives
        ? result.objectives.find((objective) => objective.id === "GRAND_CHALLENGE")
        : null;
      ui.overlayTitle.textContent = perfect && perfect.done
        ? "Grand Champion!"
        : "Rush Complete!";
      ui.overlayMessage.textContent = engine.endReason || "All five levels and the Grand Taxi Challenge completed.";
      if (ui.overlayDetails && result) {
        renderResultDetails(ui.overlayDetails, result);
      }
      addActionButton(ui.overlayActions, "Play Again", "btn btn-primary", () => engine.startGame(0));
      addActionButton(ui.overlayActions, "Main Menu", "btn btn-secondary", () => engine.returnToTitle());
    }
  }

  function renderObjectivesList(container, objectives) {
    const list = document.createElement("ul");
    list.className = "objective-list";
    for (const obj of objectives) {
      const li = document.createElement("li");
      li.className = obj.done ? "done" : "pending";
      li.innerHTML =
        `<span class="obj-mark">${obj.done ? "✓" : "○"}</span>` +
        `<span class="obj-label">${obj.label}${obj.required ? "" : " (Bonus)"}</span>` +
        `<span class="obj-val">${obj.progressText}</span>`;
      list.appendChild(li);
    }
    container.appendChild(list);
  }

  function renderResultDetails(container, result) {
    if (result.won) {
      const starRow = document.createElement("div");
      starRow.className = "star-row";
      starRow.textContent = renderStars(result.stars);
      container.appendChild(starRow);

      if (result.newlyUnlockedLevel) {
        const unlock = document.createElement("div");
        unlock.className = "unlock-badge";
        const nextName = TaxiRush.LEVELS[result.newlyUnlockedLevel - 1]?.name || "";
        unlock.textContent = `LEVEL ${result.newlyUnlockedLevel} UNLOCKED: ${nextName}`;
        container.appendChild(unlock);
      }
    }

    if (result.objectives) {
      renderObjectivesList(container, result.objectives);
    }

    if (result.won && result.rewards) {
      const box = document.createElement("div");
      box.className = "reward-table";
      for (const row of result.rewards) {
        const div = document.createElement("div");
        div.className = "reward-row";
        div.innerHTML = `<span>${row.label}</span><span>+${row.amount}</span>`;
        box.appendChild(div);
      }
      const total = document.createElement("div");
      total.className = "reward-row reward-total";
      total.innerHTML =
        `<span>Final Score${result.isNewBest ? " (NEW BEST)" : ""}</span>` +
        `<span>${result.finalScore}</span>`;
      box.appendChild(total);
      container.appendChild(box);
    }
  }

  function addActionButton(container, label, className, onClick) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = label;
    button.addEventListener("click", onClick);
    container.appendChild(button);
    return button;
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})(window);
