# Taxi Rush - Phase 20

HTML5 pixel arcade taxi game with five city levels.

## Outcome Flow

- Clear screens offer next-level navigation, replay, and level selection.
- Loss screens show the reason, run score, saved best, and retry options.
- Final completion summarizes completed routes, best stars, and career high score.
- Unlocked levels and best scores persist in browser storage.

## Phase 20 - Testing, Balance & Responsive Play

- Express gates are spaced by travel speed to give players time to read and choose lanes.
- Gate timers account for off-screen travel so gates do not expire before they appear.
- Static outcome screens render once instead of redrawing the canvas every frame.
- Canvas backing dimensions are only reset when the device pixel ratio changes.
- Touch-drag steering is documented alongside keyboard and mouse controls.
- The Grand Taxi Challenge starts with a larger reserve to reduce resource-only failures.

## Run

Open `index.html` directly or serve the folder locally:

```powershell
node -e "require('http').createServer((q,r)=>require('fs').createReadStream('.'+q.url)).listen(8000)"
```

Visit `http://localhost:8000`.
