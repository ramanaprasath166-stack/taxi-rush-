(function (global) {
  "use strict";

  const TaxiRush = (global.TaxiRush = global.TaxiRush || {});

  /**
   * Single source of truth for sprite collision boxes, MTV separation,
   * pointer hit-testing, and explicit gameplay-object state validation.
   */
  const Collision = {
    /**
     * Returns an axis-aligned bounding box derived from an entity's sprite dimensions.
     * Positive padX/padY insets the hitbox inward for fair arcade feel.
     */
    getSpriteBox(entity, padX, padY) {
      const ix = typeof padX === "number" ? padX : 0;
      const iy = typeof padY === "number" ? padY : 0;
      const hw = Math.max(2, entity.width / 2 - ix);
      const hh = Math.max(2, entity.height / 2 - iy);
      return {
        left: entity.x - hw,
        right: entity.x + hw,
        top: entity.y - hh,
        bottom: entity.y + hh,
        cx: entity.x,
        cy: entity.y,
        w: hw * 2,
        h: hh * 2,
      };
    },

    aabbOverlap(a, b) {
      return (
        a.left < b.right &&
        a.right > b.left &&
        a.top < b.bottom &&
        a.bottom > b.top
      );
    },

    spritesOverlap(entityA, entityB, padA, padB) {
      const boxA = this.getSpriteBox(entityA, padA || 0, padA || 0);
      const boxB = this.getSpriteBox(entityB, padB || 0, padB || 0);
      return this.aabbOverlap(boxA, boxB);
    },

    pointInBox(x, y, box, extraPad) {
      const pad = typeof extraPad === "number" ? extraPad : 0;
      return (
        x >= box.left - pad &&
        x <= box.right + pad &&
        y >= box.top - pad &&
        y <= box.bottom + pad
      );
    },

    /**
     * Computes minimum translation vector (MTV) to cleanly separate moverBox from solidBox.
     */
    computeSeparation(moverBox, solidBox) {
      if (!this.aabbOverlap(moverBox, solidBox)) {
        return null;
      }

      const overlapLeft = moverBox.right - solidBox.left;
      const overlapRight = solidBox.right - moverBox.left;
      const overlapTop = moverBox.bottom - solidBox.top;
      const overlapBottom = solidBox.bottom - moverBox.top;

      const minX = overlapLeft < overlapRight ? -overlapLeft : overlapRight;
      const minY = overlapTop < overlapBottom ? -overlapTop : overlapBottom;

      if (Math.abs(minX) <= Math.abs(minY)) {
        return { dx: minX, dy: 0, axis: "x" };
      }
      return { dx: 0, dy: minY, axis: "y" };
    },

    /**
     * Computes how much area of boxA overlaps boxB as a fraction of boxA's area.
     */
    overlapRatio(boxA, boxB) {
      const xOverlap = Math.max(0, Math.min(boxA.right, boxB.right) - Math.max(boxA.left, boxB.left));
      const yOverlap = Math.max(0, Math.min(boxA.bottom, boxB.bottom) - Math.max(boxA.top, boxB.top));
      const areaA = Math.max(1, boxA.w * boxA.h);
      return (xOverlap * yOverlap) / areaA;
    },

    /**
     * Swept 2D AABB check for fast-moving objects at fixed-step speeds.
     * prev/current boxes describe one physics tick; relative motion is sampled
     * with slab entry/exit times instead of relying only on the end position.
     */
    sweptAABBOverlap(moverPrev, moverCurr, solidPrev, solidCurr) {
      if (!moverPrev || !moverCurr || !solidPrev || !solidCurr) return false;

      if (this.aabbOverlap(moverCurr, solidCurr)) return true;

      const relX = (moverCurr.cx - moverPrev.cx) - (solidCurr.cx - solidPrev.cx);
      const relY = (moverCurr.cy - moverPrev.cy) - (solidCurr.cy - solidPrev.cy);
      const startCx = moverPrev.cx - solidPrev.cx;
      const startCy = moverPrev.cy - solidPrev.cy;
      const halfW = moverPrev.w / 2 + solidPrev.w / 2;
      const halfH = moverPrev.h / 2 + solidPrev.h / 2;

      let tNear = 0;
      let tFar = 1;

      const testAxis = (start, delta, extent) => {
        if (Math.abs(delta) < 0.0001) {
          return Math.abs(start) <= extent;
        }
        const inv = 1 / delta;
        let t1 = (-extent - start) * inv;
        let t2 = (extent - start) * inv;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tNear = Math.max(tNear, t1);
        tFar = Math.min(tFar, t2);
        return tNear <= tFar;
      };

      return testAxis(startCx, relX, halfW) && testAxis(startCy, relY, halfH) && tNear <= 1 && tFar >= 0;
    },

    /**
     * Prevents traffic vehicles from overlapping/stacking during lane yields.
     */
    resolveTrafficSpacing(traffic, minVerticalGap) {
      const gap = typeof minVerticalGap === "number" ? minVerticalGap : 10;
      for (let i = 0; i < traffic.length; i++) {
        const a = traffic[i];
        const boxA = this.getSpriteBox(a, 1, 1);
        for (let j = i + 1; j < traffic.length; j++) {
          const b = traffic[j];
          const boxB = this.getSpriteBox(b, 1, 1);
          const expandedA = {
            ...boxA,
            top: boxA.top - gap / 2,
            bottom: boxA.bottom + gap / 2,
          };
          if (this.aabbOverlap(expandedA, boxB)) {
            // Gently slow the trailing car / push apart vertically
            if (a.y <= b.y) {
              a.y -= 2;
              a.relSpeed = Math.min(a.relSpeed, b.relSpeed);
            } else {
              b.y -= 2;
              b.relSpeed = Math.min(b.relSpeed, a.relSpeed);
            }
          }
        }
      }
    },

    /**
     * Validates and applies a state transition on any gameplay object.
     * Returns true if the transition was allowed and applied.
     */
    transitionState(entity, nextState, transitionMap) {
      if (!entity || !transitionMap) return false;
      const current = entity.status;
      const allowed = transitionMap[current];
      if (!Array.isArray(allowed) || !allowed.includes(nextState)) {
        return false;
      }
      entity.status = nextState;
      return true;
    },
  };

  TaxiRush.Collision = Collision;
})(window);
