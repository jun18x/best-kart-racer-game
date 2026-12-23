# TURBO TIDE GP — Seaside Kart Grand Prix

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/jun18x/best-kart-racer-game/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/jun18x/best-kart-racer-game/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

An original kart racer built with vanilla JavaScript and Canvas 2D —
no libraries, no image assets, no network. A hand-rolled pseudo-3D
segment road winds along a sunny coastline: palm trees, billboards,
start gantry, checker line, hills and hairpins over a glittering sea.

## The game

Eight karts on the grid, three laps, and you start dead last. Seven
named rivals (MIO, KAI, REX, PIP, ZOE, GUS, IVY) fight for the racing
line with mild rubber-banding, so the pack stays honest. Rows of
rainbow **? item boxes** spin across the track — grab one and the
roulette deals you a **TURBO** boost, an invincible **STAR**, an
**OIL** slick to drop behind you, or a **SHIELD** bubble. Hold SHIFT
through a corner to drift: blue sparks, then orange, and releasing
fires a mini-turbo. Grass slows you down, bumps cost speed, and the
finish banner, final-lap call and full results table close the race.

On screen throughout: position (1st–8th), lap counter, race timer,
item slot, speedometer, and a live minimap of the whole circuit with
every kart plotted. Countdown lights, GO banner, procedural WebAudio
blips for pickups, boosts and the fanfare.

## Controls

- **↑ / W** — accelerate · **↓ / S** — brake
- **← → / A D** — steer
- **SHIFT / C** — drift (release for boost)
- **SPACE / E / click** — use item
- **ENTER** — start race / back to title

## Layout

- `game/` — the playable game as static files (`game/index.html`)
- `game/src/main.js` — track builder, race logic, pseudo-3D renderer,
  kart painter, HUD, title/countdown/results screens
- `main.ts` — hands the game in: copies `game/` and `screenshots/`
  to the output directory and writes `dossier.json`
- `serve.ts` — tiny local server: `node serve.ts`, then open
  http://localhost:8080

## License

MIT — see [LICENSE](LICENSE).
