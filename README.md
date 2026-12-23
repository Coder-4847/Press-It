# Press It

**Play: https://coder-4847.github.io/Press-It/**

A browser game about crushing things in a hydraulic press. Hold to press, watch the heat, spend what you earn on a bigger, faster, colder machine, unlock tougher objects, and finally break **The Diamond**.

![Press It title screen](public/og.jpg)

## How to play

| | |
|---|---|
| **Hold the lever** (mouse or finger) or `Space` | lower the press and crush. On phones a floor lever stands in the foreground; holding anywhere on the scene works too |
| **Let go** | lift and cool down; damage stays |
| **Heat** | builds while you crush. At 100 the press locks until it cools to 40. Break something above 75 for +25%, above 90 for +50%. Each hot break in a row adds another 10%, up to five |
| **Work orders** | small jobs on a paper slip under your cash: crush four cans, hold a hot streak, fill the bin. Each pays when it's done |
| **Upgrades** | 9 of them, each one changes the machine or the room you can see |
| **Powerups** | gold orbs appear every 25–60 s. Click within 6 s |
| **The Diamond** | its damage resets the moment you let go or overheat. You need force *and* cooling |

Keys: `Space` press · `1`–`0`, `-`, `=` pick object · `U` upgrades · `M` mute · `P` or `Esc` pause and settings.

A short tutorial runs the first time. Replay it from the pause menu.

Progress saves in this browser. Settings include reduced motion and a low-quality mode; the game also drops to low quality by itself if the frame rate stays low.

## Running it

```bash
npm install
npm run dev        # local dev server
npm test           # unit tests + the headless balance bot
npm run balance    # print the pacing report (first upgrade, gaps, time to the Diamond)
npm run build      # static build in dist/
```

Pushing to the default branch deploys to GitHub Pages via `.github/workflows/deploy.yml` (tests and build must pass first).

`npm run build:crazygames` makes the CrazyGames version in `dist-crazygames/`: the same game plus their SDK, straight into play with no title screen. Store art, listing text and a ready zip are in `crazygames/`.

URL flags for testing: `?dev=1` (skip the title, dev panel on the backquote key, `window.__press` hooks), `?play=1` (skip the title), `?fresh=1` (ignore and never write the save), `?q=low` (low quality).

## How it's built

Vite + TypeScript + Canvas 2D + GSAP + Web Audio. No backend, no assets downloaded at runtime: every drawing and sound is generated in code (see [CREDITS.md](CREDITS.md)).

- `src/config.ts` — every tuning number: objects, upgrades, powerups, heat, economy curve, finale timing.
- `src/game/` — pure game logic with no rendering: the simulation (`sim.ts`), upgrade math (`upgrades.ts`), versioned save (`save.ts`), work orders (`orders.ts`). Covered by `tests/`.
- `src/r2d/soft.ts` — how each object squashes: a grid of springs that bends, buckles or springs back depending on the material.
- `src/platform.ts` — the CrazyGames SDK wrapper; does nothing in the normal build.
- `src/r2d/` — the illustrated 2D renderer: the workshop (`room.ts`), the press and every upgrade on it (`machine.ts`), the twelve objects drawn through a deforming warp (`items.ts`), how each one splits (`fracture.ts`: a new random crack pattern per object, which is also where the pieces come from), debris and liquid physics (`bits.ts`), what happens when something gives way (`fx.ts`), and framing/caching/post (`renderer.ts`).
- `src/audio/` — sound: modelled effects and instruments (`synth.ts`, computed in a worker), the score (`music.ts`, three tunes), playback and mixing (`audio.ts`).
- `src/ui/` — HUD, upgrade panel, first-shift tutorial, title screen, pause/finale overlays, dev panel.
- `scripts/balance.ts` — a bot that plays the real simulation and checks the pacing targets.

`PROGRESS.md` has the phase-by-phase build log, including what was and wasn't verified.
