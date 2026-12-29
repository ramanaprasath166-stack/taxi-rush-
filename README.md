# Taxi Rush - Phase 14

HTML5 pixel arcade taxi game with five city levels.

## Phase 14 - Grand Taxi Challenge

- Level 5 is the final stage: Grand Taxi Challenge.
- Complete 5 passenger missions before the 78-second route timer expires.
- Rain, night visibility, stacked hazards, traffic, intersections, timed gates, and a draining reserve are combined.
- Five timed cyan gates require quick lane choices.
- Fuel restores both route time and the final-stage reserve.
- Grand Challenge bonus requires 5 gates, zero red-light violations, and at least 10 reserve.
- Clearing Level 5 opens the final victory state.

## Run

Open `index.html` directly or serve the folder locally:

```powershell
node -e "require('http').createServer((q,r)=>require('fs').createReadStream('.'+q.url)).listen(8000)"
```

Visit `http://localhost:8000`.
