# Taxi Rush - Phase 11

HTML5 pixel arcade taxi game with five city levels.

## Phase 11 - Advanced Physics

- Fixed-step 60 Hz simulation for consistent movement across frame rates.
- Player motion captures previous positions for swept collision checks.
- Traffic and road hazards use continuous AABB checks to prevent tunneling.
- Passenger bays use swept overlap detection for reliable fast-route docking.
- Existing MTV separation and invulnerability systems remain intact.
- Highway Express lane gates, Midtown hazards, and all core fare mechanics remain reusable.

## Run

Open `index.html` directly or serve the folder locally:

```powershell
node -e "require('http').createServer((q,r)=>require('fs').createReadStream('.'+q.url)).listen(8000)"
```

Visit `http://localhost:8000`.
