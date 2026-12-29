# Taxi Rush - Phase 17

HTML5 pixel arcade taxi game with five city levels.

## Phase 17 - Menu & Saved Progress

- Main menu offers Play, How to Play, and Settings screens.
- Level selection shows unlocked/locked routes, best scores, and best star ratings.
- Settings save mouse steering mode and Level 1 tutorial visibility in browser storage.
- Level unlocks, best scores, stars, streaks, and completion counts continue to persist in local storage.

## Run

Open `index.html` directly or serve the folder locally:

```powershell
node -e "require('http').createServer((q,r)=>require('fs').createReadStream('.'+q.url)).listen(8000)"
```

Visit `http://localhost:8000`.
