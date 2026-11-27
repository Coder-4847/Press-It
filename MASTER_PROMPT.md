# PRESS IT: Master Prompt for Claude Code

## How to run this
1. Create an empty GitHub repo called `press-it`.
2. Save this file in it as `MASTER_PROMPT.md`.
3. Run one phase per fresh session, using Sonnet for phases 1-3 and Opus for phase 4.
4. Start each session with: **"Read MASTER_PROMPT.md and PROGRESS.md. Do Phase N only."**
5. Play the build yourself before starting the next phase.

---

## The game
**Press It** is a browser game about crushing things in a hydraulic press. Crush objects, earn money, upgrade the press, unlock tougher objects, and finally break **The Diamond**.

The bar is a game that could be featured on CrazyGames. When choosing between more features and better feel, choose feel.

## Rules for every phase
- Stack: Vite, TypeScript, Three.js, GSAP, Web Audio. UI in HTML/CSS over the canvas. No backend.
- Static build that works on GitHub Pages (set the Vite `base` path).
- Desktop and mobile, mouse and touch. Target 60 fps on a mid-range laptop.
- All tuning numbers live in `src/config.ts`.
- Game logic (economy, heat, upgrades) is kept separate from rendering and has unit tests.
- Use only procedural assets or CC0 assets, and list any in `CREDITS.md`.
- At the end of each phase: run the build and tests, play it in a browser, take screenshots, fix what looks wrong, update `PROGRESS.md`, commit.
- Do only the current phase. Never report something as working without having checked it.

## Art direction
- Clean and restrained: a dark industrial workshop, brushed steel, concrete, one warm key light, one accent colour (safety orange). Gold is reserved for powerups and rare moments.
- No rainbow gradients, emoji icons or generic mobile-game clutter.
- Physically based materials, environment reflections, soft shadows, subtle bloom, vignette.
- One typeface for headings, one for numbers (tabular figures).
- Nothing snaps. Every movement, panel and number change is eased.

## Core loop
- **Hold** the button, mouse or spacebar to lower the press. Release to raise it.
- Each object has toughness. Force drains it while the plate is in contact. Damage stays if you release.
- The object visibly deforms in stages, then breaks. Debris falls with physics into a collection bin, money flies to the counter, and the next object rolls in on a conveyor.
- The player picks which unlocked object to crush.

## Objects
| # | Object | Toughness | Payout | Unlock cost | How it breaks |
|---|---|---|---|---|---|
| 1 | Soda can | 10 | 5 | free | crumples in folds |
| 2 | Rubber duck | 30 | 14 | 60 | squashes, squeaks, pops |
| 3 | Watermelon | 80 | 35 | 250 | cracks, bursts, juice and seeds |
| 4 | Alarm clock | 200 | 85 | 900 | rings, then springs and gears fly |
| 5 | Bowling ball | 500 | 210 | 3,000 | cracks, splits into chunks |
| 6 | Old TV | 1,200 | 500 | 9,000 | glass shatters, sparks |
| 7 | Piggy bank | 2,800 | 1,200 | 25,000 | ceramic shards, coin shower |
| 8 | Engine block | 6,500 | 2,800 | 70,000 | bends, bolts shoot out |
| 9 | Safe | 15,000 | 6,500 | 180,000 | door buckles, cash spills |
| 10 | Gold bar | 34,000 | 15,000 | 450,000 | flattens into gleaming foil |
| 11 | Meteorite | 75,000 | 34,000 | 1,100,000 | glowing core erupts |
| 12 | **The Diamond** | 100,000 | finale | 3,000,000 | see Finale |

The Diamond sits in a lit glass case, visible from the first second. Unlike other objects, its damage **resets if you release or overheat**, so it needs both high force and good cooling.

## Upgrades
Cost of the next level = `base × growth^currentLevel`. **Every upgrade must change something visible on the press or in the room.**

| Upgrade | Effect | Levels | Base / growth | Visual change |
|---|---|---|---|---|
| Hydraulic Force | force ×1.35 per level (starts at 5/s) | 25 | 25 / 1.45 | thicker pistons, more hoses |
| Piston Speed | faster lower and raise | 10 | 40 / 1.7 | chrome rods, motion trail |
| Cooling Fan | faster cooling, 5% less heat per level | 10 | 80 / 1.75 | fan appears, grows, adds blades, then twin fans and frost |
| Press Plate | +8% damage per level | 8 | 150 / 2.0 | flat steel, ridged, spiked, tungsten, diamond-tipped |
| Value Appraiser | +12% payout per level | 15 | 100 / 1.65 | scanner arm and light beam |
| Collection Bin | +bonus when the bin is emptied | 8 | 120 / 1.8 | crate, steel bin, vault drawer |
| Auto Press | presses by itself at 20-60% force | 5 | 2,000 / 3.0 | robot arm on the lever |
| Lucky Magnet | more frequent, longer-lasting powerups | 6 | 500 / 2.2 | magnet coil overhead |
| Workshop | cosmetic plus +5% payout | 5 | 1,000 / 4.0 | lights, tools, posters, floor |

## Overheating
- Heat runs 0-100. Pressing under load adds 12/s. Idle removes 8/s, improved by the fan.
- Show it with a gauge and in the world: the pistons glow, steam rises, the motor pitch strains, the screen edge warms.
- At 100: alarm, steam burst, press lifts, locked until heat falls to 40.
- Above 75 is a risk bonus zone: +25% payout if the object breaks while there.

## Powerups
Appear at a random safe spot on screen every 25-60 s, never covering the controls, with a shrinking ring. Click within 6 s or lose it.

| Powerup | Effect |
|---|---|
| Overdrive | 3× force for 10 s |
| Coolant | heat to 0, no heat for 12 s |
| Gold Rush | 2× payout for 15 s |
| Nitro Pistons | 3× speed for 10 s |
| Cash Crate | instant money, scaled to current object |
| Golden Object (rare) | next object is gold and pays 10× |

Active powerups show a timer chip. Each has its own sound and visual on the press.

## Finale
The Diamond: lights dim, music drops out, heartbeat, camera pushes in, cracks glow and spread. On the break: a half-second freeze, then slow motion, shards of light, and a stats screen (time, objects crushed, money earned, overheats). Offer **Prestige**: restart with a permanent payout multiplier and a new press finish.

## Feel
- Anticipation, impact and settle on every press.
- Camera shake and hit-stop that scale with the object.
- Particles per material, pooled. Debris capped and put to sleep.
- Layered sound per material (strain, crack, break), slight random pitch, mute and volume controls.
- Money counts up, buttons respond to press, affordable upgrades pulse gently.

## UI and landing page
- **Landing page:** a live 3D press behind the title, slowly crushing something on a loop. Large PRESS IT wordmark that gets stamped in by a press plate. One clear Play button. Below the fold: short how-to, the object lineup as locked silhouettes, upgrade highlights.
- Landing to game is one continuous camera move, with no hard page load.
- **HUD:** money top left, heat gauge by the press, object strip along the bottom, upgrade panel on the right (bottom sheet on mobile).
- Upgrade cards show level pips, current → next value, and cost.
- Also: 3-step first-time hints, pause and settings, reduced-motion and low-quality toggles, autosave with versioned `localStorage`, offline-safe if storage is unavailable.

---

## Phase 1 (Sonnet): the press feels amazing
Project setup, scene and lighting, the press, hold-to-crush, objects 1-4 with deformation and breaking, debris physics and bin, money, heat and overheating, first sound pass.
**Done when:** crushing a watermelon is fun with no upgrades at all.

## Phase 2 (Sonnet): progression
All upgrades with visual changes, objects 5-11, object selection and unlocking, powerups, save system, a headless balance script.
**Done when:** the balance script shows a first upgrade within 30 s, a new object or upgrade at least every 2-3 minutes, and the Diamond reachable in 60-90 minutes of active play. Tune `config.ts` until it does; the numbers above are starting values.

## Phase 3 (Sonnet): the experience
Landing page, full HUD and upgrade panel, transitions, the Diamond and finale, Prestige, onboarding, settings, mobile layout.
**Done when:** a new player can go from landing page to finale without any explanation. Add a hidden `?dev=1` panel for money and unlocks so this can be tested.

## Phase 4 (Opus): polish and deploy
1. Play the whole game and write a list of everything that looks or feels cheap, ranked.
2. Fix it, starting at the top: animation timing, lighting, materials, particles, audio mix, UI spacing, readability.
3. Profile and fix frame drops and memory leaks. Check phone, tablet and desktop sizes.
4. Break it: spam input, switch tabs mid-press, reload mid-powerup, corrupt the save.
5. Add favicon, social preview image, README.
6. Deploy to GitHub Pages with a GitHub Actions workflow, then open the live URL and verify it works.

**Done when:** the live link works, there are no console errors, and you would be happy to send it to a stranger.
