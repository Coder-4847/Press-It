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

---

## Phase 3: the experience — DONE (needs a human play-through)

### What exists
- **Title screen** (`src/ui/landing.ts`): the live 3D press behind the title, slowly crushing a loop of objects (a separate, scripted demo sim, so it never touches your save). The **PRESS IT** wordmark is stamped in by a hazard-striped steel plate (anticipation, slam, squash-and-spring, ink dust, camera shake, thud), then one big **PLAY** button (**CONTINUE** plus your stats for returning players). Below the fold: how it works (3 steps), the 12-object lineup as locked silhouettes (first four named, the rest `???`, The Diamond glowing), what you'll build, controls. Enter or Space also starts.
- **One continuous camera move** into the game (`stage.setCameraBlend`, 2.3 s eased, no reload): the hero pose (lower, drifting) flies to the play framing while the title slides away, the real game takes over, and the HUD and upgrade panel ease in.
- **The Diamond in a lit glass case** is in the room from the first frame (left of the press, own spotlight, slowly turning). When you buy it the lid lifts and the case goes dark; a Prestige closes it again.
- **The finale** (`app.ts`, `config.ts → FINALE`): tension follows the Diamond's damage. The room goes dark, the music ducks to silence, a heartbeat starts (58→150 bpm) with a camera pulse on each beat, the camera pushes in, the HUD fades back, a cold spot lights the gem and its cracks glow and spread. Let go and everything eases back (damage heals). On the break: 0.5 s freeze + white flash, 160 slow-drifting shards of light, slow motion at 0.16× with the audio muffled, then the **stats screen** (time, objects crushed, money earned, overheats).
- **Prestige** (`sim.prestigeReset`): restart with a permanent payout bonus (+50% per prestige, `ECON.prestigeBonus`) and a new press finish (Graphite, Chrome Plate, Deep Blue, Racing Green, Pearl; the press has its own paint so the rest of the shop keeps its orange). Or **Keep playing** (aims the next object at the best normal one, not another Diamond).
- **Music** (`audio.ts`): a procedural minor-key score (pad, bass pulse, off-beat ticks, sparse plucks) that starts on Play and drops out in the finale. Plus heartbeat, finale break, stamp and a master low-pass that muffles slow motion.
- **Onboarding**: three one-time hints (`1/3 how to press`, `2/3 what the heat means` when it first reaches ~48, `3/3 spend your cash` when you can afford the first upgrade, with the Force card pulsing). Touch devices get touch wording. Progress is stored in the save, and a returning player never sees them. A toast also tells you when you can first afford The Diamond.
- **Pause and settings** (Esc / P / the gear): volume, music, mute, **reduced motion** (follows the OS setting by default: less shake, no freeze frames, flashes or slow motion, no landing sway) and **low quality** (no bloom or anti-aliasing, smaller shadows, applied live). Reset progress with a two-step confirm. All stored in the save.
- **Mobile**: portrait framing fits the press between the money bar and the strip; the upgrade panel is a bottom sheet and the scene re-frames above it (the fog and far plane now follow the camera, which had made the scene vanish when the sheet opened); landscape phones get a compact strip and sheet; no horizontal scroll at 390×844, 844×390 and 820×1180.
- **Hidden `?dev=1` panel** (backquote toggles): +money, unlock all, max upgrades, Diamond-ready, pick an object, trigger any powerup, heat 0/95, slow-mo, skip title, instant finale setup, wipe save, live fps. Not built at all without `?dev=1`.

### Verified in a real browser (Chromium, software WebGL)
- Title: stamp animation, Play, below-the-fold sections, Enter to start.
- Full finale driven end to end: tension frames, freeze, slow motion, stats screen with real numbers; Prestige (state reset, 1.5× payout on the next break, new finish, case closes, new run plays) and Keep playing.
- Pause (sim really stops), each setting, dev panel present only with `?dev=1`, all three hints in order with the nudge and the save bit, OS reduced-motion honoured on first load.
- Phase 2 regressions re-run (shop clicks, hold-to-buy, orb, saves, corrupt saves, throwing storage).
- 56 tests pass (7 new for Prestige, payout stacking, save fields, resend); the balance bot still passes (61.6 min).
- No console errors in any of the above.

### NOT verified / known gaps (be honest)
- **No real-GPU frame rate.** Software GL runs this at ~2 fps; everything timed was driven by the deterministic stepper or GSAP on the wall clock. The finale adds a spotlight, a camera move and ~160 extra particles; Phase 4 must profile it on hardware.
- **Sound has still never been heard**, including the new music, heartbeat and finale. It runs without errors only. Levels are a first guess.
- **GSAP lag smoothing** is on in normal play (so a hitchy machine doesn't see animations jump) and off only in dev/test runs.
- The finale's timing (freeze 0.5 s, slow-mo 2.6 s, stats at 3.6 s) and the Prestige numbers are unplayed guesses.
- The post-prestige economy isn't balanced by the bot (it only models prestige 0). A +50% payout per prestige makes run 2 faster; tune `ECON.prestigeBonus` after playing.
- The title's wordmark overlaps the press head in the hero shot (readable, deliberate), but I haven't tuned it at every aspect ratio.
- Hint pill can overlap the top of the press on phones (it's transient).

### Dev hooks
`?dev=1` skips the title (`?landing=1` forces it), builds the dev panel and exposes `window.__press` (`real`, `sim`, `fin`, `tension`, `settings`, `hints`, `devFinale()`, `devAdvance()`, `pause()`). `?play=1` skips the title without dev. `?hooks=1` exposes `__press` without the panel. `?fresh=1` ignores and never writes the save.

### Next: Phase 4 (polish and deploy)
Play the whole game and rank what feels cheap; fix timing, lighting, materials, particles, audio mix, spacing; profile on real hardware (merge static meshes, check the finale); break it (spam input, tab switches, reload mid-powerup/finale, corrupt saves); favicon, social preview image, README; GitHub Actions deploy to Pages and verify the live URL.

---

## Phase 4: polish and deploy — DONE

**Live: https://coder-4847.github.io/Press-It/**

### 1. What looked or felt cheap (ranked), and what happened to each
1. **Draw calls.** ~250 separate meshes (plus a shadow pass) at the start of a game, ~300 fully upgraded. → `src/render/merge.ts` merges static meshes per material across the room, press frame, plate, bin tiers, workshop, case, lever console, scanner, fan housings, plate ribs and magnet; empty debris pools are hidden. Now **70** at start, **139** fully upgraded.
2. **Pixel cost.** devicePixelRatio up to 2 with 4× MSAA + bloom. → capped at 1.5. New: if the frame rate stays under 32 fps for 3 s (tab visible, not paused) the game switches to low quality once and says so.
3. **Hard-edged lamp cones** (big beige triangles). → soft shader light shafts that fade with height and toward their silhouette.
4. **The plate read as a white plank.** → darker steel with less environment reflection.
5. **Bright patches on the back wall** where the key light leaks through gaps. → darker wall concrete.
6. **The sound mix was never heard.** → rendered every sound through the real audio graph in an `OfflineAudioContext` and measured peak and loudness. The hydraulic motor loop was the loudest continuous sound in the game (-17 dB RMS, louder than most breaks); now about -32. Music moved under the effects; coins, clicks, strain and debris clatter raised. Nothing clips (worst peak -6 dBFS, the finale). Break sounds escalate can → meteorite → finale.
7. **Reload mid-powerup lost it.** → active powerup timers and a queued Golden Object are saved; timer chips come back on reload.
8. **Workshop wall lights were stark white bars; the orange poster pulled focus behind the plate.** → thinner, warmer, dimmer lights; muted poster.
9. **Juice/oil droplets were hard dots.** → softened.
10. **No favicon, social image or README.** → SVG favicon + PNG icons, a 1200×630 social preview taken from the real title screen, Open Graph/Twitter meta tags, a dark background before the CSS loads, README.

### 2. Break it
- 600 random actions (keys, Space down/up, card and chip clicks, mouse holds, powerups, pause toggles) interleaved with the sim: heat, money, plate, toughness, pending powerups and debris stay in range, no console errors.
- Tab switch mid-press (visibilitychange and blur): the press releases and the plate rises.
- Reload mid-powerup: still running with the same time left. Reload mid-finale: comes back clean (no stuck overlay or tension), Diamond still owned, break counted.
- Corrupt saves (5 kinds) and throwing `localStorage`: from Phase 2/3, re-run, all pass.
- 58 tests pass (2 new for powerup persistence).

### 3. Deploy
- `.github/workflows/deploy.yml`: on push to `claude/great-wozniak-1pab2d` or `main` (and manually): `npm ci`, `npm test` (unit tests + balance bot), `npm run build`, upload `dist`, deploy to Pages.
- The first two runs built fine but the deploy job was rejected by the `github-pages` environment's branch rule. The owner set deployment branches to "No restriction"; run #3 deployed (site answered 200 about 25 s later).
- **Live URL verified in a browser:** page title, all 4 fonts, every asset and icon load (no failed requests), no console errors, the stamped title screen, Play enters the game, and (driven by the deterministic stepper on the live build) the first can is crushed and pays $5 while the next rolls in.

### NOT verified (be honest)
- Real-GPU frame rate still unmeasured (software GL only). The draw-call and pixel cuts are real; whether that reaches 60 fps on a mid-range laptop isn't known.
- The new mix is measured, not listened to.

## Rework: 2D illustrated look (after Phase 4)

Feedback from the owner: the 3D version framed badly (a dark empty band on the left, the heat bar floating in it, the can huge, the bin cut off) and they wanted a different, 2D aesthetic modelled on a reference screenshot of an illustrated office-shredder game.

**What changed**
- The Three.js renderer is gone. A Canvas 2D renderer (`src/r2d/`) draws a flat, illustrated workshop: cream "PRESSMASTER 400" press with nameplate and red badge, POWER/HOT/LOCK/AUTO lamps, a MOTOR HEAT dial (green/amber/red, +25% band, digital readout) that replaces the old DOM heat bar, a bin window where scrap piles up, an intake hatch with a strip curtain and feed conveyor, pendant lamp, wall clock with the real time, a calendar for the current month with the days crossed off, filing cabinet with a #1 BOSS mug, night window, the Diamond in a glass case, and a paper price tag for the current object.
- All twelve objects are drawn as vector illustrations that squash, bulge, lean and crack as damage rises (glowing cracks for the meteorite and the Diamond, a TV whose picture dies, an engine that pops its bolts).
- The scrap now drops through a trapdoor into the bin window and is stamped into a permanent pile there until the bin empties.
- Every upgrade is still visible: bigger cylinders and more hoses (force), chrome rods and motion streaks (speed), one then two fans, then frost (cooling), ribbed/studded/tungsten/diamond-tip plate, a scanner arm with a sweeping beam (appraiser), crate/steel/vault bin window, a lever worked by a robot arm (auto), an electromagnet (magnet), and the room fills up (workshop). Prestige finishes repaint the press.
- The view is framed from the space the HUD leaves free (top bar, object strip, side panel on desktop; sheet, strip and HOLD button on phones; short landscape handled separately), so nothing is cropped and there is no dead area.
- HUD restyled to match: riveted "PETTY CASH" plate with flip digits and an objects-crushed count, cream keycap buttons, "REQUISITIONS" panel of riveted dark metal with label-tape titles (red for the special ones), typewriter descriptions, cream price buttons with an affordability LED and level dots; paper tags for objects; a red mushroom HOLD button in a yellow collar; tape hints/toasts/banners; paper dialogs for pause and the finale report.
- Bundle: ~80 KB gzipped JS (was ~250 KB with Three.js).

**Verified**
- `tsc`, 58 tests and the build pass.
- Screenshots at 2000×1250, 1440×810, 1024×768, 844×390 and 390×844: idle, mid-crush, break, after-break (pile in the bin), fully upgraded machine, title screen, finale push-in, shatter and stats; no console errors.
- Frame rate on the production build in headless Chromium with software rendering (no GPU): 60 fps at 1440×810 and on a 390×844 phone at 3×; 33 fps at 1920×1080 @2×. The canvas is capped at ~4 MP, grain/vignette/lamp light are baked into the cached background, and the existing auto-quality switch drops to ~2 MP if a machine stays under 32 fps.

**NOT verified**
- Real-GPU devices (expected faster than the software numbers above, not measured).

## Feel rework: destruction, sound, lever, tutorial

Feedback from the owner: everything exploded the same scripted way; cans should be crushed and tossed; it needs a soundtrack and real audio; replace the big red button with something built into the world; add a first-time tutorial; same art style.

**What changed**
- **Breaking.** Every object is generated from its own seed: crack pattern, dents, lean, leaks. It holds, then gives, at random points. Husks (can, duck, clock, safe, gold) are flattened into one crumpled piece, tossed up by the bed and drop through the trapdoor. The rest come apart along the cracks they already showed; pieces are cut from the object as it looked at that moment and squeezed out sideways by the plate.
- **Physics.** Pieces collide with the bed, plate, belt, floor and each other, settle flat and pile up in the bin. Liquids streak, stick to the wall, run and fade. An object only gets shorter where the plate has actually pushed it.
- **Controls.** The HOLD button is gone. A lever on the wall works the press; phones in portrait also get a floor lever in reach of a thumb. Holding anywhere on the scene or Space still works.
- **Tutorial.** Five steps that wait for the player to do the thing, with the interface appearing as it becomes useful. Skippable, replayable from the pause menu. Powerups wait until it's over.
- **Audio.** 31 modelled effects with several takes each, room reverb, music that dips under big hits, and three composed tunes in rotation. Computed in a worker so the page never stalls.
- **Layout.** Side panel on landscape phones and in a 907x510 frame; object names no longer cut off; nothing under 11 px.
- **Fixes.** Auto Press no longer touches the Diamond (it could burn the heat needed to finish it).
- **Pacing.** Watermelon 180, Old TV 16,000, Piggy bank 40,000, Engine block 120,000 before the curve; Diamond toughness 90,000. Balance bot: first upgrade 15 s, longest gap 2.6 min, Diamond at 61 min.

**Verified**
- `tsc`, all unit tests, the balance bot and the build.
- Tutorial played start to finish in a real browser at 1280x720, 907x510 and an emulated iPhone 13 in both orientations.
- Break sequences of all twelve objects looked at frame by frame. 54-59 fps median on the production build with software rendering, no console errors.
- Heat dial and lever measured clear of the interface at 17 screen sizes from 360x640 to 1920x1080.
- The live mix was recorded and measured: no clipping, effects above music. Pitched instruments are in tune and the tunes were checked for clashing notes.

**NOT verified**
- Nobody has listened to the sound yet; it is measured, not heard.
- Real phones and real GPUs.

## Realistic crushing, work orders, CrazyGames build

Feedback from the owner: crushing doesn't look realistic or normal.

**What changed**
- **Crushing.** Drawings used to be scaled down evenly. Each object is now a soft body squeezed between the real plate and bed: cans buckle at a random weak ring, ducks squash and spring back, melons bulge and split, gold spreads, balls and diamonds barely move before they crack. Pieces under the plate are mashed or crumbled.
- **Reasons to stay.** Work orders, hot streaks and a red-hot bonus above 90. A full bin is now rammed into a bale and pushed out.
- **CrazyGames.** Separate build with their SDK (play start/stop, mute switch, big moments, an ad break before prestige), covers, preview videos, listing text and zip in `crazygames/`.
- **Pacing.** Rebalanced for work-order income. Balance bot: first upgrade 12 s, longest gap 2.9 min, Diamond at 64 min.

**Verified**
- `tsc`, all tests, balance bot, both builds. Tutorial, finale, overheat, prestige and save played in a real browser with no errors; layout clear at 18 sizes.
- SDK calls checked against a stand-in, and the game still runs when the SDK is blocked.

**NOT verified**
- The real CrazyGames SDK (only runs on their site), real phones and GPUs, and nobody has listened to the sound.

**Cloud saves (CrazyGames build only).** Progress goes through the SDK's data module, falling back to the browser if the site can't be reached within 5 seconds. Tested against a stand-in, not the real SDK.

**Black screen in the CrazyGames preview.** The scene was black while the panels still drew. Reproduced by making the browser drop its graphics memory: the cached background was never redrawn. The renderer now rebuilds it, and moves to a fresh canvas if the browser doesn't give the old one back.

The black screen was reported again in the CrazyGames preview, so the game now also checks the drawn picture itself every 1.5 s and starts a new canvas if it's black, and uses a fresh canvas after 15 s or more in a background tab. **Not confirmed** on the owner's computer.

**Real cause of the black screen and the dead Continue button.** The room echo was built at 44.1 kHz, but browsers require it to match the device's own rate, often 48 kHz. Sound setup threw on the first press, which left the title screen stuck and stopped every later frame before it drew. The graphics-memory explanation above was wrong; those recoveries stay in as extra protection. The echo is now converted to the device rate, a sound failure can no longer reach the game, and drawing continues if a step fails. Reproduced at 48 kHz before the fix; checked after it from 8 to 384 kHz.

## Simplified: no title page, no CrazyGames

The owner isn't publishing to CrazyGames and the title page kept freezing for them.

- The page opens straight into the game. Title page, CrazyGames SDK, build, store art and cloud saves removed (still in git history).
- If a frame fails or drawing stops, the game says so on screen with the error. If a visit ends in a freeze, the next one starts in safe mode: CPU drawing, low quality, no sound.
- The pause menu shows the version, to tell a cached copy from the current one.
- **Not confirmed:** the freeze was never reproduced after the 48 kHz fix. It may have been a cached old copy.
