# CrazyGames submission

| Field | Use |
|---|---|
| Game file | `press-it-crazygames.zip` (HTML5, `index.html` at the top level) |
| Covers | `cover-landscape-1920x1080.png`, `cover-portrait-800x1200.png`, `cover-square-800x800.png` |
| Preview videos | `preview-landscape.mp4`, `preview-portrait.mp4` |
| Title | Press It |
| Category | Clicker / idle (or the closest they offer) |
| Tags | clicker, idle, satisfying, crushing, upgrade, 2D, mobile |
| Game engine | HTML5 |
| Progress save | Yes, using the Data Module from the CrazyGames SDK |
| Options | Mobile: yes. Multiplayer: no. Muting through the SDK: yes |
| Orientation | Both; works on desktop and mobile |

## Description

Pull the lever and crush everything. Soda cans buckle, watermelons burst, piggy banks spill their coins, and no two breaks look the same. Sell the scrap, bolt better parts onto your hydraulic press and work your way up to engine blocks, safes and a meteorite.

Watch the heat. Let the motor run hot for bigger payouts and build a streak, but push it too far and the press locks up. Finish work orders, fill the scrap bin, catch powerups, and when the machine is ready, try to break The Diamond.

## Controls

- Desktop: hold Space, the down arrow or the left mouse button to press; let go to cool down. Number keys pick an object.
- Mobile: hold the lever, or hold anywhere on the press.

## Rebuild the zip

`npm run build:crazygames`, then zip the contents of `dist-crazygames/` (not the folder itself).
