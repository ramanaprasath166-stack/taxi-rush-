(function (global) {
  "use strict";

  const TaxiRush = (global.TaxiRush = global.TaxiRush || {});

  const STORAGE_KEY = "taxiRush.progress.v1";

  /**
   * Reusable level objectives, score rewards, star rating, win/lose evaluator,
   * and persistent level-unlock manager (localStorage with safe memory fallback).
   */
  class ProgressionManager {
    constructor(totalLevels) {
      this.totalLevels = totalLevels || TaxiRush.CONFIG.TOTAL_LEVELS;
      this.storageKey = STORAGE_KEY;
      this.state = this._loadState();
    }

    _createDefaultState() {
      return {
        unlockedLevel: 1,
        levelRecords: {},
      };
    }

    _loadState() {
      try {
        if (!global.localStorage) return this._createDefaultState();
        const raw = global.localStorage.getItem(this.storageKey);
        if (!raw) return this._createDefaultState();
        const parsed = JSON.parse(raw);
        const unlocked = Math.max(1, Math.min(this.totalLevels, Number(parsed.unlockedLevel) || 1));
        return {
          unlockedLevel: unlocked,
          levelRecords: parsed.levelRecords && typeof parsed.levelRecords === "object"
            ? parsed.levelRecords
            : {},
        };
      } catch (_) {
        return this._createDefaultState();
      }
    }

    _saveState() {
      try {
        if (global.localStorage) {
          global.localStorage.setItem(this.storageKey, JSON.stringify(this.state));
        }
      } catch (_) {
        // Safe fallback when storage is unavailable (private mode / Node tests)
      }
    }

    resetProgress() {
      this.state = this._createDefaultState();
      this._saveState();
      return this.state;
    }

    getUnlockedLevel() {
      return this.state.unlockedLevel;
    }

    isLevelUnlocked(levelIndex) {
      return levelIndex + 1 <= this.state.unlockedLevel;
    }

    getLevelRecord(levelId) {
      return this.state.levelRecords[String(levelId)] || {
        completed: false,
        bestScore: 0,
        bestStars: 0,
        bestStreak: 0,
        completions: 0,
      };
    }

    getCareerSummary() {
      const summary = { completedLevels: 0, bestRunScore: 0, stars: 0 };
      for (let levelId = 1; levelId <= this.totalLevels; levelId++) {
        const record = this.getLevelRecord(levelId);
        if (record.completed) summary.completedLevels += 1;
        summary.bestRunScore = Math.max(summary.bestRunScore, record.bestScore || 0);
        summary.stars += record.bestStars || 0;
      }
      return summary;
    }

    /**
     * Returns live objective checks for the active level.
     * Level 1 has tailored training objectives; Levels 2–5 scale automatically.
     */
    getObjectives(level, engine, world) {
      const faresDone = engine ? engine.faresCompleted : 0;
      const score = engine ? engine.score : 0;
      const missed = world && world.fares ? world.fares.missedFares : 0;
      const mult = level.scoreMultiplier || 1;

      const scoreTarget = level.id === 1 ? 600 : Math.round(700 * mult);
      const scoreBonus = level.id === 1 ? 200 : Math.round(200 * mult);
      const cleanBonus = level.id === 1 ? 150 : Math.round(150 * mult);

      const objectives = [
        {
          id: "DELIVER_TARGET",
          label: level.isTraining
            ? `Deliver ${level.targetFares} passengers`
            : `Complete ${level.targetFares} deliveries`,
          progressText: `${Math.min(faresDone, level.targetFares)}/${level.targetFares}`,
          done: faresDone >= level.targetFares,
          required: true,
          bonusReward: 0,
        },
        {
          id: "SCORE_TARGET",
          label: `Reach ${scoreTarget} pts`,
          progressText: `${Math.min(score, scoreTarget)}/${scoreTarget}`,
          done: score >= scoreTarget,
          required: false,
          bonusReward: scoreBonus,
        },
        {
          id: "NO_MISS",
          label: "Zero missed fares",
          progressText: missed === 0 ? "Clean" : `${missed} miss`,
          done: missed === 0,
          required: false,
          bonusReward: cleanBonus,
        },
      ];

      if (level.id === 2) {
        const violations = world && world.stateStats ? world.stateStats.redLightViolations : 0;
        objectives.push({
          id: "NO_RED_LIGHTS",
          label: "Obey Midtown intersections",
          progressText: violations === 0 ? "Clean" : `${violations} violation`,
          done: violations === 0,
          required: false,
          bonusReward: Math.round(200 * mult),
        });
      }

      if (level.id === 3) {
        const gates = world && world.stateStats ? world.stateStats.expressGatesCleared : 0;
        const target = level.expressGates || 3;
        objectives.push({
          id: "EXPRESS_GATES",
          label: "Clear Highway Express gates",
          progressText: `${Math.min(gates, target)}/${target}`,
          done: gates >= target,
          required: false,
          bonusReward: Math.round(300 * mult),
        });
      }

      if (level.id === 4) {
        const gates = world && world.stateStats ? world.stateStats.expressGatesCleared : 0;
        const violations = world && world.stateStats ? world.stateStats.redLightViolations : 0;
        const reserve = world && world.taxi ? world.taxi.resourceReserve : level.resourceReserve;
        objectives.push({
          id: "NIGHT_NOGO",
          label: "Clear Night Rush route",
          progressText: `${Math.min(gates, level.expressGates || 4)} gates · ${violations} red · ${Math.ceil(reserve)} reserve`,
          done: gates >= (level.expressGates || 4) && violations === 0 && reserve >= 12,
          required: false,
          bonusReward: Math.round(350 * mult),
        });
      }

      if (level.id === 5) {
        const gates = world && world.stateStats ? world.stateStats.expressGatesCleared : 0;
        const violations = world && world.stateStats ? world.stateStats.redLightViolations : 0;
        const reserve = world && world.taxi ? world.taxi.resourceReserve : level.resourceReserve;
        const missed = world && world.fares ? world.fares.missedFares : 0;
        objectives.push({
          id: "GRAND_CHALLENGE",
          label: "Complete the Grand Challenge",
          progressText: `${Math.min(gates, level.expressGates || 5)} gates · ${violations} red · ${missed} missed`,
          done:
            faresDone >= level.targetFares &&
            gates >= (level.expressGates || 5) &&
            violations === 0 &&
            missed === 0 &&
            reserve >= 10,
          required: false,
          bonusReward: Math.round(500 * mult),
        });
      }

      return objectives;
    }

    areRequiredObjectivesMet(level, engine, world) {
      return this.getObjectives(level, engine, world)
        .filter((o) => o.required)
        .every((o) => o.done);
    }

    /**
     * Evaluates win rewards, computes stars, persists best records,
     * and unlocks the next level (e.g., Level 2 after clearing Level 1).
     */
    evaluateAndRecordWin(level, engine, world) {
      const objectives = this.getObjectives(level, engine, world);
      const mult = level.scoreMultiplier || 1;
      const timeLeft = Math.max(0, Math.floor(engine.timeRemaining));
      const bestStreak = world && world.fares ? world.fares.bestStreak : 0;

      const completionBonus = Math.round(300 * mult);
      const timeBonus = timeLeft * 10;
      const streakBonus = bestStreak * 75;
      let objectiveBonus = 0;
      for (const obj of objectives) {
        if (!obj.required && obj.done) {
          objectiveBonus += obj.bonusReward;
        }
      }

      const totalReward = completionBonus + timeBonus + streakBonus + objectiveBonus;
      const finalScore = engine.score + totalReward;

      // 1 star for winning, +1 per completed bonus objective (max 3 stars)
      const bonusDoneCount = objectives.filter((o) => !o.required && o.done).length;
      const stars = Math.min(3, 1 + bonusDoneCount);

      // Unlock next level (Level 1 win => unlocks Level 2!)
      const nextLevelNumber = level.id + 1;
      const prevUnlocked = this.state.unlockedLevel;
      let newlyUnlockedLevel = null;
      if (nextLevelNumber <= this.totalLevels && nextLevelNumber > prevUnlocked) {
        this.state.unlockedLevel = nextLevelNumber;
        newlyUnlockedLevel = nextLevelNumber;
      }

      // Persist best record for this level
      const key = String(level.id);
      const prev = this.getLevelRecord(level.id);
      const isNewBest = finalScore > prev.bestScore;
      this.state.levelRecords[key] = {
        completed: true,
        bestScore: Math.max(prev.bestScore, finalScore),
        bestStars: Math.max(prev.bestStars, stars),
        bestStreak: Math.max(prev.bestStreak, bestStreak),
        completions: prev.completions + 1,
      };
      this._saveState();

      return {
        won: true,
        levelId: level.id,
        levelName: level.name,
        objectives,
        stars,
        isNewBest,
        bestScore: this.state.levelRecords[key].bestScore,
        unlockedLevel: this.state.unlockedLevel,
        newlyUnlockedLevel,
        rewards: [
          { label: "Route Clear Bonus", amount: completionBonus },
          { label: `Time Left (${timeLeft}s)`, amount: timeBonus },
          { label: `Best Streak (x${Math.max(1, bestStreak)})`, amount: streakBonus },
          { label: "Bonus Objectives", amount: objectiveBonus },
        ],
        totalReward,
        finalScore,
      };
    }

    evaluateLoss(level, engine, world, reason) {
      const objectives = this.getObjectives(level, engine, world);
      const key = String(level.id);
      const prev = this.getLevelRecord(level.id);
      const isNewBest = engine.score > prev.bestScore;
      this.state.levelRecords[key] = {
        ...prev,
        bestScore: Math.max(prev.bestScore, engine.score),
      };
      this._saveState();
      return {
        won: false,
        levelId: level.id,
        levelName: level.name,
        reason: reason || "Required objective was not completed in time.",
        objectives,
        stars: 0,
        finalScore: engine.score,
        bestScore: this.state.levelRecords[key].bestScore,
        isNewBest,
        unlockedLevel: this.state.unlockedLevel,
        newlyUnlockedLevel: null,
        rewards: [],
        totalReward: 0,
      };
    }
  }

  TaxiRush.ProgressionManager = ProgressionManager;
})(window);
