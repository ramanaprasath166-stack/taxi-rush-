# Taxi Rush - Phase 18

HTML5 pixel arcade taxi game with five city levels.

## Phase 18 - Audio & Effects

- Original procedural arcade music adapts its tonal center for each district.
- Separate music and sound-effect volume sliders are available in Settings.
- Audio preferences save in browser storage.
- Synthesized cues play for fares, pickups, crashes, near misses, gates, horns, boosts, warnings, and victory.
- Audio initializes after the player's first interaction to respect browser autoplay rules.
- Existing animated menu transitions, road particles, rain, and gameplay bursts provide visual effects.

## Run

Open `index.html` directly or serve the folder locally:

```powershell
node -e "require('http').createServer((q,r)=>require('fs').createReadStream('.'+q.url)).listen(8000)"
```

Visit `http://localhost:8000`.
