# Taxi Rush - Phase 19

HTML5 pixel arcade taxi game with five city levels.

## Phase 19 - Win, Lose & Completion

- Clear level-complete, route-failed, and final-completion screens explain results and next steps.
- Win screens offer instant next-level navigation, replay, and level selection.
- Loss screens show failure cause, run score, saved best score, instant retry, and level selection.
- Progression saves unlocked routes and best scores on both wins and failed runs.
- The final victory screen summarizes completed routes, best stars, and the career high score.

## Run

Open `index.html` directly or serve the folder locally:

```powershell
node -e "require('http').createServer((q,r)=>require('fs').createReadStream('.'+q.url)).listen(8000)"
```

Visit `http://localhost:8000`.
