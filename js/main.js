(function (global) {
  "use strict";

  const TaxiRush = (global.TaxiRush = global.TaxiRush || {});
  const SETTINGS_KEY = "taxiRush.settings.v1";

  function loadSettings() {
    const defaults = { mouseMode: "follow", showTips: true, musicVolume: 35, effectsVolume: 65 };
    try {
      const stored = global.localStorage && global.localStorage.getItem(SETTINGS_KEY);
      if (!stored) return defaults;
      const parsed = JSON.parse(stored);
      return {
        mouseMode: parsed.mouseMode === "drag" ? "drag" : "follow",
        showTips: parsed.showTips !== false,
        musicVolume: clampPercent(parsed.musicVolume, defaults.musicVolume),
        effectsVolume: clampPercent(parsed.effectsVolume, defaults.effectsVolume),
      };
    } catch (error) {
      console.warn("Unable to load saved game settings.", error);
      return defaults;
    }
  }

  function clampPercent(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(0, Math.min(100, number)) : fallback;
  }

  function saveSettings(settings) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      }
    } catch (error) {
      console.warn("Unable to save game settings.", error);
    }
  }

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
    const settings = loadSettings();
    const audio = new TaxiRush.AudioManager({
      musicVolume: settings.musicVolume / 100,
      effectsVolume: settings.effectsVolume / 100,
    });
    const world = new TaxiRush.WorldSystem({ audio });
    const progression = new TaxiRush.ProgressionManager(TaxiRush.CONFIG.TOTAL_LEVELS);
    input.setMouseMode(settings.mouseMode);

    const engine = new TaxiRush.GameEngine({
      renderer,
      input,
      world,
      progression,
      callbacks: {
        onStateChange: (state, instance) => {
          syncOverlay(instance, ui);
          if (state === TaxiRush.CONFIG.STATES.PLAYING) audio.startMusic(instance.level.id);
          if (state === TaxiRush.CONFIG.STATES.VICTORY) audio.playEffect("victory");
        },
        onLevelLoad: () => {
          if (audio.isUnlocked()) audio.startMusic(engine.level.id);
          if (world.training) world.training.dismissed = !settings.showTips;
          syncLevelSelectors(engine, ui);
        },
        onHudUpdate: (snapshot) => syncHud(snapshot, ui),
      },
    });

    engine.registerSystem(world);
    world.reset(engine.level, engine);
    if (world.training) world.training.dismissed = !settings.showTips;
    ui.menuScreen = "main";
    ui.settings = settings;
    ui.audio = audio;

    buildLevelControls(engine, ui);
    wireToolbar(engine, ui);
    syncLevelSelectors(engine, ui);
    syncOverlay(engine, ui);
    syncHud(engine.getSnapshot(), ui);

    global.addEventListener("resize", () => {
      if (renderer.resize()) engine._render();
    });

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
        ui.menuScreen = "levels";
        syncLevelSelectors(engine, ui);
        syncOverlay(engine, ui);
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
    ui.btnTitle.addEventListener("click", () => {
      ui.menuScreen = "main";
      engine.returnToTitle();
    });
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
        : record && record.bestScore > 0
          ? `BEST ${record.bestScore}`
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
      renderTitleScreen(engine, ui);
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
      addActionButton(ui.overlayActions, "Main Menu", "btn btn-secondary", () => returnToMenu(engine, ui, "main"));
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
        level.isTraining ? "Next Level: Midtown" : `Next Level: ${engine.levels[engine.currentLevelIndex + 1].shortName}`,
        "btn btn-primary",
        () => engine.nextLevel()
      );
      addActionButton(ui.overlayActions, "Replay Level", "btn btn-secondary", () => engine.restartLevel());
      addActionButton(ui.overlayActions, "Level Selection", "btn btn-secondary", () => returnToMenu(engine, ui, "levels"));
    } else if (state === STATES.GAME_OVER) {
      const result = engine.lastResult;
      ui.overlayEyebrow.textContent = `Level ${level.id} · ${level.name}`;
      ui.overlayTitle.textContent = getLossTitle(engine);
      ui.overlayMessage.textContent = engine.endReason || "Try this level again.";
      if (ui.overlayDetails && result) {
        renderResultDetails(ui.overlayDetails, result);
      }
      addActionButton(ui.overlayActions, "Retry Now", "btn btn-primary", () => engine.restartLevel());
      addActionButton(ui.overlayActions, "Level Selection", "btn btn-secondary", () => returnToMenu(engine, ui, "levels"));
      addActionButton(ui.overlayActions, "Main Menu", "btn btn-secondary", () => returnToMenu(engine, ui, "main"));
    } else if (state === STATES.VICTORY) {
      const result = engine.lastResult;
      ui.overlayEyebrow.textContent = "FINAL COMPLETION · 5 / 5 LEVELS";
      const perfect = result && result.objectives
        ? result.objectives.find((objective) => objective.id === "GRAND_CHALLENGE")
        : null;
      ui.overlayTitle.textContent = perfect && perfect.done
        ? "Grand Champion!"
        : "Taxi Rush Complete!";
      ui.overlayMessage.textContent = engine.endReason || "All five levels and the Grand Taxi Challenge completed.";
      if (engine.progression) {
        const career = engine.progression.getCareerSummary();
        const summary = document.createElement("p");
        summary.className = "menu-summary";
        summary.textContent = `Career complete · ${career.completedLevels}/5 routes recorded · ${career.stars}/15 best stars · ${career.bestRunScore} best run points`;
        ui.overlayDetails.appendChild(summary);
      }
      if (ui.overlayDetails && result) {
        renderResultDetails(ui.overlayDetails, result);
      }
      addActionButton(ui.overlayActions, "Play Again", "btn btn-primary", () => engine.startGame(0));
      addActionButton(ui.overlayActions, "Level Selection", "btn btn-secondary", () => returnToMenu(engine, ui, "levels"));
      addActionButton(ui.overlayActions, "Main Menu", "btn btn-secondary", () => returnToMenu(engine, ui, "main"));
    }
  }

  function getLossTitle(engine) {
    if (engine.world && engine.world.taxi && engine.world.taxi.integrity <= 0) return "Taxi Disabled";
    const reason = (engine.endReason || "").toLowerCase();
    if (reason.indexOf("reserve") !== -1) return "Reserve Depleted";
    if (reason.indexOf("fare") !== -1) return "Fare Missed";
    if (
      reason.indexOf("time") !== -1 ||
      reason.indexOf("deadline") !== -1 ||
      reason.indexOf("timer") !== -1
    ) return "Time Up";
    return "Route Failed";
  }

  function returnToMenu(engine, ui, screen) {
    ui.menuScreen = screen || "main";
    engine.returnToTitle();
  }

  function renderTitleScreen(engine, ui) {
    const level = engine.level;
    const unlocked = engine.progression ? engine.progression.getUnlockedLevel() : 5;
    const screen = ui.menuScreen || "main";

    ui.overlayEyebrow.textContent = "Phase 20 · Taxi Rush";
    ui.levelPicker.style.display = screen === "levels" ? "grid" : "none";
    ui.overlayDetails.innerHTML = "";

    if (screen === "main") {
      ui.overlayTitle.textContent = "Taxi Rush";
      ui.overlayMessage.textContent = `Choose a route and build your taxi career. ${unlocked} of ${TaxiRush.CONFIG.TOTAL_LEVELS} levels unlocked.`;
      const record = engine.progression
        ? engine.progression.getLevelRecord(level.id)
        : { bestScore: 0 };
      const summary = document.createElement("p");
      summary.className = "menu-summary";
      summary.textContent = `Selected: Level ${level.id} · ${level.name}   |   Best score: ${record.bestScore}`;
      ui.overlayDetails.appendChild(summary);
      addActionButton(ui.overlayActions, "Play", "btn btn-primary", () => {
        ui.menuScreen = "levels";
        syncOverlay(engine, ui);
      });
      addActionButton(ui.overlayActions, "How to Play", "btn btn-secondary", () => {
        ui.menuScreen = "how";
        syncOverlay(engine, ui);
      });
      addActionButton(ui.overlayActions, "Settings", "btn btn-secondary", () => {
        ui.menuScreen = "settings";
        syncOverlay(engine, ui);
      });
      return;
    }

    if (screen === "levels") {
      ui.overlayTitle.textContent = "Select a Level";
      ui.overlayMessage.textContent = `${level.name} — ${level.subtitle}`;
      const record = engine.progression
        ? engine.progression.getLevelRecord(level.id)
        : { bestScore: 0, bestStars: 0 };
      const detail = document.createElement("p");
      detail.className = "menu-summary";
      detail.textContent = `Level ${level.id} · ${level.targetFares} passenger missions · Best score: ${record.bestScore} · Best rating: ${renderStars(record.bestStars)}`;
      ui.overlayDetails.appendChild(detail);
      addActionButton(ui.overlayActions, `Start ${level.shortName}`, "btn btn-primary", () => {
        ui.audio.unlock();
        engine.startGame(engine.selectedLevelIndex);
      });
      addActionButton(ui.overlayActions, "Back", "btn btn-secondary", () => {
        ui.menuScreen = "main";
        syncOverlay(engine, ui);
      });
      return;
    }

    if (screen === "how") {
      ui.overlayTitle.textContent = "How to Play";
      ui.overlayMessage.textContent = "Pick up waiting passengers, then reach the matching drop-off bay before the fare deadline.";
      const instructions = document.createElement("ul");
      instructions.className = "menu-instructions";
      [
        "Steer with WASD / arrow keys, mouse movement, or touch-drag on the canvas.",
        "Q / E changes lane. Space or right-click honks; Shift dashes.",
        "Click passenger bays and safe items to set a steering target.",
        "Watch signals, hazard warnings, gate lanes, taxi integrity, and reserve.",
        "Complete required fares before the route timer expires. Optional objectives add score and stars.",
      ].forEach((text) => {
        const item = document.createElement("li");
        item.textContent = text;
        instructions.appendChild(item);
      });
      ui.overlayDetails.appendChild(instructions);
      addActionButton(ui.overlayActions, "Back", "btn btn-secondary", () => {
        ui.menuScreen = "main";
        syncOverlay(engine, ui);
      });
      return;
    }

    ui.overlayTitle.textContent = "Settings";
    ui.overlayMessage.textContent = "Your preferences are saved in this browser.";
    const form = document.createElement("div");
    form.className = "settings-form";
    const modeRow = document.createElement("label");
    modeRow.className = "settings-row";
    modeRow.textContent = "Mouse steering";
    const modeSelect = document.createElement("select");
    modeSelect.className = "settings-select";
    [
      { value: "follow", label: "Follow pointer" },
      { value: "drag", label: "Drag to steer" },
    ].forEach((optionInfo) => {
      const option = document.createElement("option");
      option.value = optionInfo.value;
      option.textContent = optionInfo.label;
      modeSelect.appendChild(option);
    });
    modeSelect.value = ui.settings.mouseMode;
    modeSelect.addEventListener("change", () => {
      ui.settings.mouseMode = modeSelect.value;
      engine.input.setMouseMode(ui.settings.mouseMode);
      saveSettings(ui.settings);
      syncHud(engine.getSnapshot(), ui);
    });
    modeRow.appendChild(modeSelect);
    form.appendChild(modeRow);

    addVolumeSlider(form, "Music volume", "musicVolume", ui.audio, ui);
    addVolumeSlider(form, "Sound effects", "effectsVolume", ui.audio, ui);

    const tipsRow = document.createElement("label");
    tipsRow.className = "settings-row";
    tipsRow.textContent = "Show Level 1 driving tips";
    const tipsToggle = document.createElement("input");
    tipsToggle.type = "checkbox";
    tipsToggle.checked = ui.settings.showTips;
    tipsToggle.addEventListener("change", () => {
      ui.settings.showTips = tipsToggle.checked;
      if (engine.world && engine.world.training) {
        engine.world.training.dismissed = !ui.settings.showTips;
      }
      saveSettings(ui.settings);
    });
    tipsRow.appendChild(tipsToggle);
    form.appendChild(tipsRow);
    ui.overlayDetails.appendChild(form);
    addActionButton(ui.overlayActions, "Back", "btn btn-secondary", () => {
      ui.menuScreen = "main";
      syncOverlay(engine, ui);
    });
  }

  function addVolumeSlider(container, labelText, settingKey, audio, ui) {
    const row = document.createElement("label");
    row.className = "settings-row";
    row.textContent = labelText;
    const slider = document.createElement("input");
    slider.type = "range";
    slider.min = "0";
    slider.max = "100";
    slider.step = "1";
    slider.value = String(ui.settings[settingKey]);
    slider.setAttribute("aria-label", labelText);
    const value = document.createElement("span");
    value.className = "setting-value";
    value.textContent = `${slider.value}%`;
    slider.addEventListener("input", () => {
      const percent = Number(slider.value);
      ui.settings[settingKey] = percent;
      value.textContent = `${percent}%`;
      if (settingKey === "musicVolume") audio.setMusicVolume(percent / 100);
      else audio.setEffectsVolume(percent / 100);
      saveSettings(ui.settings);
    });
    row.appendChild(slider);
    row.appendChild(value);
    container.appendChild(row);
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
    if (!result.won) {
      const score = document.createElement("p");
      score.className = "menu-summary";
      score.textContent = `Run score: ${result.finalScore}${result.isNewBest ? " · NEW BEST!" : ""}   |   Saved best: ${result.bestScore}`;
      container.appendChild(score);
    }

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
