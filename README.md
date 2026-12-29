# Taxi Rush - Phase 13

HTML5 pixel arcade taxi game with five city levels.

## Phase 13 - Level 4 Combinations

- Night City Rush now drains a visible reserve during play.
- Fuel restores reserve and extends the route timer.
- Four express gates have 8.5-second windows and expired gates cost 3 seconds.
- Rain hazards can spawn paired road closures with one visible escape lane.
- Intersections, oil, barriers, traffic, and timed gates combine into a harder route.
- The Level 4 bonus requires 4 gates, no red-light violations, and at least 12 reserve.
- Resource depletion or the level timer produces a clear retryable failure.

## Run

Open `index.html` directly or serve the folder locally:

```powershell
node -e "require('http').createServer((q,r)=>require('fs').createReadStream('.'+q.url)).listen(8000)"
```

Visit `http://localhost:8000`.
