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
      overlay: document.getElementById("overlay"),
      overlayEyebrow: document.getElementById("overlayEyebrow"),
      overlayTitle: document.getElementById("overlayTitle"),
      overlayMessage: document.getElementById("overlayMessage"),
      levelPicker: document.getElementById("levelPicker"),
      overlayActions: document.getElementById("overlayActions"),
      levelStrip: document.getElementById("levelStrip"),
      btnPause: document.getElementById("btnPause"),
      btnRestart: document.getElementById("btnRestart"),
      btnMouseMode: document.getElementById("btnMouseMode"),
      btnDebug: document.getElementById("btnDebug"),
      btnTitle: document.getElementById("btnTitle"),
    };

    const renderer = new TaxiRush.Renderer(canvas);
    const input = new TaxiRush.InputManager(global, canvas);
    const world = new TaxiRush.WorldSystem();

    const engine = new TaxiRush.GameEngine({
      renderer,
      input,
      world,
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
        engine.loadLevel(index, { keepState: false });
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
  }

  function syncLevelSelectors(engine, ui) {
    const activeIndex = engine.currentLevelIndex;

    ui.levelPicker.querySelectorAll(".level-card-btn").forEach((btn) => {
      btn.classList.toggle("selected", Number(btn.dataset.levelIndex) === activeIndex);
    });

    ui.levelStrip.querySelectorAll(".btn-pill").forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.levelIndex) === activeIndex);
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
    ui.levelPicker.style.display = state === STATES.TITLE ? "grid" : "none";

    if (state === STATES.TITLE) {
      ui.overlayEyebrow.textContent = "Phase 6 · City Training Route";
      ui.overlayTitle.textContent = "Taxi Rush";
      ui.overlayMessage.textContent = `Level ${level.id}: ${level.name} — ${level.subtitle}`;
      addActionButton(ui.overlayActions, `Start Level ${level.id}`, "btn btn-primary", () => {
        engine.startGame(engine.selectedLevelIndex);
      });
    } else if (state === STATES.PAUSED) {
      ui.overlayEyebrow.textContent = `Level ${level.id} · ${level.name}`;
      ui.overlayTitle.textContent = "Paused";
      ui.overlayMessage.textContent = "Game loop updates are paused. Resume or restart anytime.";
      addActionButton(ui.overlayActions, "Resume", "btn btn-primary", () => engine.togglePause());
      addActionButton(ui.overlayActions, "Restart Level", "btn btn-secondary", () => engine.restartLevel());
      addActionButton(ui.overlayActions, "Main Menu", "btn btn-secondary", () => engine.returnToTitle());
    } else if (state === STATES.LEVEL_COMPLETE) {
      const f = engine.world ? engine.world.fares : null;
      const extra = f ? ` · Best Streak: x${Math.max(1, f.bestStreak)} · Score: ${engine.score}` : "";
      ui.overlayEyebrow.textContent = "Level Cleared";
      ui.overlayTitle.textContent = `${level.name} Complete`;
      ui.overlayMessage.textContent = (engine.endReason || "Proceed to the next city district.") + extra;
      addActionButton(
        ui.overlayActions,
        level.isTraining ? "Next: Midtown Market" : `Start Level ${level.id + 1}`,
        "btn btn-primary",
        () => engine.nextLevel()
      );
      addActionButton(ui.overlayActions, "Replay Level", "btn btn-secondary", () => engine.restartLevel());
    } else if (state === STATES.GAME_OVER) {
      const f = engine.world ? engine.world.fares : null;
      const extra = f ? ` · Fares: ${engine.faresCompleted}/${level.targetFares} · Score: ${engine.score}` : "";
      ui.overlayEyebrow.textContent = `Level ${level.id} · ${level.name}`;
      ui.overlayTitle.textContent = engine.world && engine.world.taxi.integrity <= 0 ? "Taxi Disabled" : "Time Up";
      ui.overlayMessage.textContent = (engine.endReason || "Try this level again.") + extra;
      addActionButton(ui.overlayActions, "Retry Level", "btn btn-primary", () => engine.restartLevel());
      addActionButton(ui.overlayActions, "Main Menu", "btn btn-secondary", () => engine.returnToTitle());
    } else if (state === STATES.VICTORY) {
      const f = engine.world ? engine.world.fares : null;
      const extra = f ? ` · Final Score: ${engine.score} · Best Streak: x${Math.max(1, f.bestStreak)}` : "";
      ui.overlayEyebrow.textContent = "5 / 5 Levels Cleared";
      ui.overlayTitle.textContent = "Rush Complete!";
      ui.overlayMessage.textContent = (engine.endReason || "All five levels completed.") + extra;
      addActionButton(ui.overlayActions, "Play Again", "btn btn-primary", () => engine.startGame(0));
      addActionButton(ui.overlayActions, "Main Menu", "btn btn-secondary", () => engine.returnToTitle());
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
