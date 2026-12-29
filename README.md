# Taxi Rush - Phase 15

HTML5 pixel arcade taxi game with five city levels.

## Phase 15 - Final Objectives & Victory

- Level 5 requires 5 completed passenger missions.
- The Grand Challenge bonus requires 5 gates, zero red-light violations, zero missed fares, and 10 reserve.
- Grand Challenge success adds bonus score and star scoring through the existing reward table.
- The Grand Champion victory message appears when the perfect final objective is complete.
- Level 5 otherwise triggers the standard Rush Complete victory after all required missions.
- Existing time, integrity, and resource failures remain retryable.

## Run

Open `index.html` directly or serve the folder locally:

```powershell
node -e "require('http').createServer((q,r)=>require('fs').createReadStream('.'+q.url)).listen(8000)"
```

Visit `http://localhost:8000`.
