# Taxi Rush - Phase 12

HTML5 pixel arcade taxi game with five city levels.

## Phase 12 - Night City Rush

- Level 4 is now a rain-soaked Night City Rush route.
- Complete 7 passenger deliveries within a 68-second timer.
- Wet-road handling reduces steering speed and introduces lighter rain grip.
- Rain streaks and a night visibility vignette make the route harder to read.
- Night Rush combines traffic, red lights, express gates, and oil/barrier hazards.
- Clearing the gates without red-light violations earns the Level 4 bonus objective.

## Run

Open `index.html` directly or serve the folder locally:

```powershell
node -e "require('http').createServer((q,r)=>require('fs').createReadStream('.'+q.url)).listen(8000)"
```

Visit `http://localhost:8000`.
