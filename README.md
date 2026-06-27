# 🏎️ Turbo Racer

A fast, polished top-down arcade racing game built with **vanilla JavaScript + HTML5 Canvas** — no frameworks, no build step. Pick a track, car and driver, choose your difficulty, and battle three AI rivals across three circuits.

All music and sound effects were generated with **ElevenLabs**.

## Features

- **3 tracks** — Sunset Bay Circuit, plus the longer Dust Canyon Raceway (desert) and Evergreen Loop (forest), each with its own theme, roadside scenery and ElevenLabs music.
- **4 unique cars** — Bolt, Vortex, Tank and Phantom, each with distinct top speed, acceleration, handling and grip, shown with detailed top‑down preview art.
- **5 drivers** — race as the Ace, a Pirate, an Astronaut, Kit or Luna (cosmetic; shown in setup, the HUD and the results).
- **3 difficulty levels** — Easy, Normal and Hard, scaling AI speed, cornering skill and rubber‑band catch‑up.
- **Arcade drift physics** — fixed‑timestep simulation (frame‑rate independent), handbrake drifting, nitro boost, and a grass off‑track penalty.
- **Smart AI opponents** that follow the racing line, brake for corners, avoid each other and boost on the straights.
- **Full race loop** — animated start‑light countdown, 3 laps, live position & lap tracking, lap splits, best‑lap timing and a results screen with final standings.
- **Rich feedback** — boost flames, drift smoke, persistent skid marks, grass dust, collision sparks, speed lines, camera shake and a subtle speed‑zoom.
- **HUD** — speedometer + gear, nitro gauge, lap/position panel, race timer, best lap and a live minimap.
- **Audio (ElevenLabs)** — menu music plus a unique race track for each circuit, a pitch‑shifting engine loop, tyre screech, countdown/GO, lap chime, nitro whoosh, crash and UI sounds. Everything degrades gracefully if a file is missing.
- **Keyboard *and* touch controls**, responsive layout, mute toggle and pause.

## Controls

| Action | Keys |
| --- | --- |
| Accelerate | `↑` / `W` |
| Brake / Reverse | `↓` / `S` |
| Steer | `←` `→` / `A` `D` |
| Nitro boost | `Shift` |
| Handbrake / drift | `Space` |
| Pause | `P` / `Esc` |
| Mute | `M` |

On touch devices, on‑screen controls appear automatically.

## Run locally

No dependencies required (Node is only used for the tiny static dev server).

```bash
npm run dev
# then open http://localhost:3000
```

Or serve the folder with any static file server (`python -m http.server`, `npx serve`, etc.).

## Deploy to Vercel

This is a zero‑config static site. Push to GitHub and import the repo into Vercel, or:

```bash
npm i -g vercel
vercel
```

There is **no build step** — Vercel serves the static files directly. `vercel.json` only adds cache headers.

## Project structure

```
turbo-racer/
├── index.html          # markup + DOM overlay screens
├── styles.css          # menu / HUD / touch‑control styling
├── server.js           # zero‑dependency static dev server
├── vercel.json         # static hosting config (cache headers)
├── audio/              # ElevenLabs-generated music & SFX (.mp3)
└── src/
    ├── main.js         # bootstrap, game loop, app state
    ├── config.js       # cars, difficulties, track & tuning data
    ├── track.js        # circuit geometry, rendering, progress queries
    ├── car.js          # drift physics, lap tracking, AI driver, sprite
    ├── particles.js    # particle system + persistent skid layer
    ├── audio.js        # Web Audio manager (defensive loading)
    ├── input.js        # keyboard + touch input
    ├── ui.js           # DOM screens (menu, setup, pause, results)
    └── game.js         # race simulation, camera, HUD
```

## Roadmap

Tracks are fully data‑driven from `config.js` — each is just a name, a width, a theme, a music key and a list of control points (the desert and forest loops are even generated parametrically). New circuits drop in without touching the physics, AI, HUD or audio. Future ideas: more maps, time‑trial mode, ghost cars and a championship series.

---

Music & SFX generated with [ElevenLabs](https://elevenlabs.io). Built with vanilla JS + Canvas.
