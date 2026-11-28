# PROGRESS

## Phase 1: the press feels amazing — DONE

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
- **Real frame rate on a GPU is unmeasured.** This environment only has software rendering, so the 60 fps target is unconfirmed. Phase 4 must profile on real hardware. (CORRECTION: this line originally said ~20 fps. That number came from an fps counter that used clamped frame time. Measured wall-clock, software GL runs this scene at about 2 fps, in both the Phase 1 and Phase 2 builds.)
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


---

## Phase 2: progression — DONE (needs a human play-through)

### What exists
- **All 12 objects** (`src/render/objects.ts`, `objects2.ts`): bowling ball (marble swirl, finger holes, white cracks, shatters), old TV (live static screen that dies, antennas bend, glass shards, electric sparks), piggy bank (ceramic cracks, coin shower), engine block (bows, bolts pop out and shoot, oil), safe (door buckles, bills spill), gold bar (flattens into rippled foil), meteorite (glowing lava cracks spread, fireball and shockwave), The Diamond (glassy gem, glowing cracks; placeholder model and a plain break burst until Phase 3 builds the case + finale). New debris kinds: chunks, ceramic, coins, bolts, bills (floaty paper).
- **Shop** (`src/game/upgrades.ts`, `sim.ts`): cost = `base × growth^level` (then the cost curve below); all 9 upgrades with the table's levels and effects; locked objects with real unlock prices; first object free. Buy by click, or hold a card to keep buying.
- **Every upgrade changes something you can see** (`pressModel.ts`, `pressExtras.ts`, `world.ts`):
  - Hydraulic Force: pistons and cylinders thicken, up to 8 hoses.
  - Piston Speed: rods go from dull steel to chrome, motion trails behind the plate.
  - Cooling Fan: fan appears, grows, gains blades (3→6), goes twin at L6, frost on the cylinders at L9–10; it spins faster as heat rises.
  - Press Plate: flat → ridged → spiked → tungsten → diamond-tipped.
  - Value Appraiser: scanner arm over the belt with a sweeping light curtain; lens and beam intensify.
  - Collection Bin: wooden crate (L0) → steel bin (L1–4) → vault drawer with keypad (L5+). The bin now empties every 8 crushed objects and pays a bonus (10% × level of that cycle's earnings).
  - Auto Press: a lever on a console that follows every press, plus a robot arm (two-link IK) that works it; arm gets orange and lit at higher levels. It presses at 20–60% force and pauses itself before overheating.
  - Lucky Magnet: an electromagnet on a chain that gets bigger with more coils and flares when a powerup appears.
  - Workshop: L1 wall work-lights, L2 pegboard of tools, L3 posters, L4 epoxy floor + painted lanes, L5 neon sign + shelves (+5% payout per level).
- **Powerups** (pure logic in `sim.ts`; orbs and chips in `ui/hud.ts`): spawn every 25–60 s (shorter with the magnet), orb with a shrinking ring at a random spot that never overlaps a control, 6 s to click. Overdrive (gold-white glow + sparks), Coolant (ice-blue glow, frost mist), Gold Rush (rising gold glitter), Nitro (streaks + whoosh), Cash Crate (a steel crate drops on the belt, pops, showers bills), Golden Object (next object turns gold, pays 10×, coin burst). Active ones show a timer chip. Each has its own sound, and sustained hums for Overdrive/Nitro/Coolant.
- **The Diamond rule** is real now: damage resets if you release or overheat (`sim.ts`).
- **Save system** (`src/game/save.ts`): versioned `pressit.save` in localStorage, autosave every 5 s, on purchase/unlock, on tab hide and unload. Validates and clamps every field, survives garbage/null/arrays/huge numbers, and falls back to memory when storage throws.
- **UI:** upgrade panel (desktop: right side, the 3D scene re-frames into the remaining space with an eased camera offset; phone: bottom sheet), level pips, "current → next" values, cost, a gentle pulse when affordable, MAX state. 12-object strip with locked silhouettes, costs and keys (`1`–`9`, `0`, `-`, `=`). `U` toggles the panel. Toasts for unlocks / bin bonus / powerups.
- **Balance bot** (`scripts/balance.ts`, `npm run balance`, also run by `npm test`): plays the real sim at 60 Hz (holds, releases before overheating, picks the best object, buys the best upgrade per dollar, buys a cheap upgrade if it's been waiting 100 s) and checks the pacing targets.

### Balance result (`npm run balance`)
| | active player, ~75% of powerups (target) | ignores powerups (slow bound) |
|---|---|---|
| first upgrade | 19.9 s | 19.9 s |
| longest gap between purchases | 2.8 min | 5.0 min |
| Diamond broken | **61.6 min** | 95.5 min |

Passing all three is the test. The slow bound is informational (a player who ignores every powerup lands a little past 90 min).

### Tuning (all in `src/config.ts`)
- `ECON.costKnee = 300`: costs at or below the knee are exactly the spec table (so force L1 is $25, duck $60, melon $250, and the first upgrade lands at ~20 s). Above it, costs are stretched by `(cost/knee)^exp`: `upgradeExp = 1.0`, `unlockExp = 0.1`. **The Diamond keeps its table price of $3,000,000.** Unlock prices therefore sit slightly above the table (bowling ball $3,520, meteorite ≈ $1.95M) and late upgrade levels are very expensive (Hydraulic Force L25 ≈ $32M) by design: that tail is what stretches the game to an hour.
- `press.baseForce = 12` (spec 5/s) is unchanged from Phase 1; the balance run is calibrated on it.
- `ECON.binBreaks = 8`, powerup numbers in `POWERUP_RULES`, per-level effect sizes in `UPGRADE_FX`.

### Performance work done
- The next object is built during the break hit-stop, so spawning costs 0–4 ms instead of 5–26 ms.
- Optional background shader prewarm (all 12 objects + every upgrade variant) that only runs when the driver supports `KHR_parallel_shader_compile`; otherwise shaders compile lazily as before.
- fps counter now uses wall-clock time (it used to hide slow frames inside the dt clamp).
- Leak check: renderer geometries/textures stay flat over 36 crushed objects with the press fully upgraded.

### Verified in a real browser (Chromium, software WebGL)
- Screenshots of every object at 0%, ~55% and broken, plus close-ups of the cracked heavy ones; the press at upgrade level 0, 50% and 100%; powerup glows and timer chips; phone, tablet and laptop layouts.
- Real clicks: buy by click, can't-afford does nothing, hold-to-buy, locked chip buys + selects, orb never overlaps a control and a click collects it without starting a press.
- Save: survives reload; five kinds of corrupt save load safely; loads and plays when `localStorage` throws.
- 49 unit/integration tests (shop, upgrade math, powerups incl. golden/coolant/overdrive/nitro/crate, auto press, bin cycle, Diamond reset, save corruption, balance targets) all pass. `npm run build` is clean.

### NOT verified / known gaps (be honest)
- **No real-GPU frame rate yet.** Software GL does ~2 fps for both Phase 1 and Phase 2 builds, so there's no regression, but 60 fps is unconfirmed. Scene is ~250 draw calls / 26k triangles (plus shadow pass). Phase 4 should merge static meshes and profile on hardware.
- **Sound has still never been heard** (new: purchase ratchet, unlock, powerups, hums, 8 new materials). It runs without errors only.
- **Real-time play was not exercised end to end**: the sim only advances ~0.1× in this renderer, so play-throughs used the deterministic stepper (`devAdvance`). Input and HUD were driven with real mouse/keyboard events.
- Portrait phone layout works (bottom-sheet panel, scrolling strip, no overflow) but the 3D framing there is still a placeholder: Phase 3.
- Building a heavy object (safe, TV, meteorite) still takes ~15–27 ms once; swapping objects by hand (not after a break) can hitch for one frame.
- The Diamond is selectable and breakable now but has no case, lighting drama or stats screen: Phase 3. Its break just toasts.
- Prestige, settings panel, onboarding and the `?dev=1` unlock panel are Phase 3 (the dev hooks on `window.__press` still exist).

### Dev hooks
- `?dev=1`: `window.__press` (`sim`, `hud`, `debris`, `audio`, `save()`, `devAdvance(sec, pressing, render)`, `pause()`); `?obj=N` starts on object N and unlocks it; `?fresh=1` ignores and never writes the save; `?prewarm=1` forces the shader prewarm in dev; `?q=low` disables bloom/MSAA.

### Next: Phase 3 (the experience)
Landing page with a live 3D press and stamped wordmark, one continuous camera move into the game, full HUD polish, the Diamond case + finale + stats screen, Prestige, onboarding hints, settings (reduced motion, low quality), proper mobile layout, hidden `?dev=1` panel.
