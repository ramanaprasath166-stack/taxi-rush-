# Taxi Rush - Phase 10

HTML5 pixel arcade taxi game with five city levels.

## Phase 10 - Highway Express

- Level 3 is now a four-lane Highway Express route.
- Complete 6 passenger deliveries within a 72-second route timer.
- Enter numbered cyan express gates to earn points and a short boost.
- Missed gates cost 1 second but do not end the route immediately.
- Level 3 adds three gate checkpoints as a bonus star objective.
- Existing pickup, drop-off, traffic, hazard, scoring, and level-unlock systems remain shared across all levels.

## Run

Open `index.html` directly or serve the folder locally:

```powershell
node -e "require('http').createServer((q,r)=>require('fs').createReadStream('.'+q.url)).listen(8000)"
```

Visit `http://localhost:8000`.
