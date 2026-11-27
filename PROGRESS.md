# PROGRESS

## Phase 1: the press feels amazing — DONE (needs a human play-through)

### What exists
- **Stack:** Vite + TypeScript + Three.js + GSAP + Web Audio. HUD is HTML/CSS over the canvas. Relative Vite `base` (`./`) so it works on GitHub Pages under any path.
- **Game logic, no rendering:** `src/game/sim.ts`. Plate kinematics, contact, damage, heat/overheat/lockout, risk-zone payout, object flow (roll-in, away), selection queueing. 18 unit tests in `tests/sim.test.ts` (`npm test`), including an impact-per-landing check across 30–240 Hz.
- **All tuning in `src/config.ts`:** objects, press, heat, flow, world, debris, fx, camera.
- **Scene:** procedural dark workshop (concrete floor/wall, pipes, lamps), conveyor with scrolling belt, collection bin with a cosmetic pile, one warm key spotlight with soft shadows, procedural environment map (PMREM) for reflections, bloom + vignette + heat-warm grade + grain post chain.
- **Press:** orange head, two hydraulic cylinders with extending rods, guide sleeves on twin posts, hazard-striped plate, hoses/pump, status lamp. Rods, barrels and plate glow with heat; steam vents; heat point-light under the plate.
- **Objects 1–4** (soda can, rubber duck, watermelon, alarm clock). Vertices deform live as damage grows (`src/render/deformable.ts` + per-object functions in `objects.ts`):
  - can: pleats, facets, dent, lean, then crumple.
  - duck: squash + bulge, head droops, eyes pop, beak pushes out.
  - watermelon: squash, shader-driven spreading Voronoi cracks showing red flesh, pre-burst tremble.
  - clock: shears and bows, glass cracks via shader, bells shudder.
- **Break FX per object** (`src/render/breakFx.ts`): pooled debris (instanced meshes, custom physics, belt carries pieces, lands in bin, sleeps; seeds, rind/flesh chunks, shards, gears, springs, glass, bells), juice droplets that leave stains on the belt, dust, steam, sparks, shockwave.
- **Feel:** hit-stop (scaled per object), trauma-based camera shake, sustained rumble under load, impact dust, plate pressure ramp, plate auto-retracts after a break, hold-to-press with eased velocity.
- **Heat:** gauge sits next to the press (projected from world space), risk-zone hatch, lock mark, "OVERHEATED" banner with cool-down progress, alarm + steam burst, motor pitch strains, screen edge warms.
- **Money:** counter counts up, cash chips fly from the break to the counter (GSAP), "+$N" and "RISK BONUS ×1.25" pop text, per-chip coin ticks.
- **Audio** (`src/audio/audio.ts`, fully procedural): strained motor loop, hiss, belt rumble, ambient; per-material strain / stage-crack / break layers; impact thud; alarm; coin pings; debris clatter per material; bin-empty rumble. Mute (button / `M`) and volume.
- **Input:** hold mouse/touch on the canvas, the HOLD button, or Space. Releases on blur, tab hide and pointer cancel. `1`–`4` pick the next object.

### Verified in a real browser (Chromium, software WebGL)
- Screenshots of all four objects mid-crush and at break; watermelon, clock, duck and can debris all land and ride the belt into the bin.
- Real mouse hold, Space, number-key selection and HUD state all behave.
- Audio smoke test: every sound function runs with no exceptions and the context runs.
- 48 objects crushed back-to-back: renderer geometry/texture/program counts stay flat (no leak).
- Desktop 1920×1080, 1280×720, tablet 820×1180, phone 390×844 render without console errors.
- `advance()` (sim + visuals, no GPU) costs ~1 ms/frame.

### NOT verified / known gaps (be honest)
- **Real frame rate on a GPU is unmeasured.** This environment only has software rendering (~20 fps), so the 60 fps target is unconfirmed. Phase 4 must profile on real hardware.
- **Sound has never been heard**, only run without errors. Mix levels are a first guess; listen and tune.
- Portrait phone layout is a placeholder (scene is small, bin is cropped). Phase 3 owns mobile layout.
- Number keys / the bottom strip select objects freely for now (all four are unlocked). Phase 2 replaces this with real unlocking.
- Debris pieces don't collide with each other. The bin pile is a cosmetic mound that debris rests on.

### Deliberate deviations from the master prompt (Phase 2 must retune)
- `press.baseForce = 12` (spec says 5/s). At 5/s a watermelon takes 16 s of hold and overheats twice, which isn't fun with no upgrades. At 12/s it takes ~7 s and ends in the risk zone. Force upgrade costs/growth were not touched.
- Objects are scaled ×1.6 in the world (`objectScale`) and the camera is framed tight on the plate; the press head is slightly cropped at the top on wide screens.
- Plate is 1.7 deep (not full belt width) so the squashing object stays visible in front of it.
- Heat only builds while the plate is actually crushing something ("under load"), not while merely descending.

### Dev hooks
- `?dev=1` exposes `window.__press` (the App): `sim`, `debris`, `audio`, `devAdvance(seconds, pressing, render)`, `pause()`. `?obj=N` starts on object N (0–3). `?q=low` disables bloom/MSAA and halves shadow resolution.
- Hidden dev panel (money/unlocks) is Phase 3.

### Next: Phase 2 (progression)
Upgrades with visible press changes, objects 5–11, unlocking, powerups, save system, headless balance script.
