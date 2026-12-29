# Taxi Rush - Phase 16

HTML5 pixel arcade taxi game with five city levels.

## Phase 16 - Live HUD

- Shows level, score, fare progress, timer, and game state.
- Shows live objective progress for the active route.
- Shows taxi integrity or Night/Grand reserve for Levels 4–5.
- Highlights time, fare deadline, reserve, integrity, traffic, and signal warnings.
- Updates at 80 ms for smooth readable feedback without fixed-step changes.

## Run

Open `index.html` directly or serve the folder locally:

```powershell
node -e "require('http').createServer((q,r)=>require('fs').createReadStream('.'+q.url)).listen(8000)"
```

Visit `http://localhost:8000`.
