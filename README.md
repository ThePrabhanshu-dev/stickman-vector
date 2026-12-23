# Stickman Vector

A minimalist 60 FPS precision parkour platformer for the browser. Guide a silhouetted
stickman through seven hand-crafted obstacle courses, dodge crimson hazards, and reach the
glowing cyan Exit Portal as fast as you can.

Built with **Vite + TypeScript + HTML5 Canvas** and zero runtime dependencies. All sound
effects are synthesized live with the Web Audio API, and the stickman is drawn
procedurally with articulated limbs — no sprite sheets, no image or audio assets.

**Live site:** <https://theprabhanshu-dev.github.io/stickman-vector/>

---

## Controls

| Action | Keys |
| --- | --- |
| Run | `A` / `D` or `←` / `→` |
| Jump (hold for height) | `W`, `↑` or `Space` |
| Slide / crouch under hazards | `S` or `↓` |
| Wall-jump | Press **Jump** while clinging to a wall |
| Restart run instantly | `R` |
| Pause / resume | `P` or `Esc` |
| Mute / unmute | `M` or the HUD sound button |

A keyboard is recommended. On-screen buttons and the title screen work with mouse or touch.

## Game feel and mechanics

- **Instant respawn loop** — spikes, saws and bottomless pits trigger a particle burst,
  screen shake and red flash. You respawn at the stage start or active checkpoint in 220 ms
  with no loading. The speedrun timer keeps running and the death counter goes up.
- **Coyote time (100 ms)** — jump shortly after running off a ledge and it still counts.
- **Jump buffering (120 ms)** — press jump just before touchdown and the jump fires on landing.
- **Variable jump height** — tap for a short hop, hold for full height.
- **Slide** — shrinks the hitbox from 56 px to 28 px (50%) and gives a momentum burst so you
  can pass under low barriers and high saw blades. If there is no head room, you stay low.
- **Wall slide and wall-jump** — press into a wall while falling to slow the descent with
  friction sparks. Jump to kick away at 45° (520 px/s horizontal, 540 px/s upward).
- **Ledge grab and mantle** — falling near the top corner of a ledge auto-snaps the stickman
  to the corner and pulls them up cleanly. Press Jump during the hang to mantle sooner.
- **Juice** — footstep dust, landing puffs, slide grit, wall sparks, saw-blade glows, spring
  squash-and-stretch, portal particles and a motion trail during slides, wall-jump bursts
  and fast falls.
- **Procedural stickman** — head, torso, two-bone IK arms and legs are posed from velocity,
  ground state, wall-cling, slide, ledge and mantle state. No sprite sheets.
- **Procedural audio** — jump whooshes, slide friction, spring boings, crate scrapes, death
  impacts, checkpoint chimes and a portal victory arpeggio, all made with Web Audio.

## Hazards and interactive elements

| Element | Behaviour |
| --- | --- |
| **Spikes** | Static crimson triangles. The hitbox is only 75% of the visual bounds, centered, so near-misses feel fair. |
| **Saw blades** | Spinning toothed blades. A saw can be stationary or patrol along a waypoint path (ping-pong). Hit radius is 82% of the visual radius. |
| **Pushable crates** | 48×48 px dynamic boxes with gravity. Run into a crate to push it at 180 px/s. Push one into a marked gap and it slides into the slot, flush with the floor, to bridge the spike pit. Seated bridge crates lock in place. A low gate hangs over every crate pit, so the bridge is the only way through. In stage 4 you can also jump on a crate as a stepping stone. A crate that falls out of the world returns home. |
| **Bounce pads** | Bright yellow spring blocks. Some launch straight up, others diagonally. They squash on impact, overshoot into a stretch and play a boing. |
| **Crumbling platforms** | Shake for 0.6 s after you stand on them, then drop. They respawn 2.5 s later when the space is clear. They reset when you respawn. |
| **Checkpoints** | Flags that turn emerald when touched. Respawning uses the latest active checkpoint. Falling into a pit after touching a checkpoint does not send you back to the start. |
| **Exit Portal** | A swirling cyan/emerald portal. Touch it to finish the stage. |

### Loss of control is intentional

If you die, the speedrun timer **does not reset** — only `R` starts a fresh run (timer and
deaths reset to zero). Pausing freezes the timer. Finishing a stage stops the clock and saves
your records.

### Star rating

| Stars | Requirement |
| --- | --- |
| ★★★ | Finish at or under the stage **par time** |
| ★★☆ | Finish within 1.5× the par time |
| ★☆☆ | Finish the stage |

## Levels

Seven hand-crafted stages with a gentle ramp in difficulty:

1. **First Steps** — basic jumps, gaps, static spikes and the portal.
2. **Under the Blade** — slide under low hanging barriers and stationary saw blades.
3. **Wallflower** — wall-sliding and a 45° wall-jump shaft to a high exit deck.
4. **Heavy Lifting** — push crates into three gated spike gaps to bridge them, then use a
   crate as a stepping stone to the final deck.
5. **Spring Theory** — upward and diagonal bounce pads, with horizontally patrolling saws.
6. **Fragile** — crumbling stepping stones and a mid-level checkpoint.
7. **The Gauntlet** — a wider, camera-scrolling finale with sliding, spikes, a wall-jump
   shaft, a patrolling saw, crumbling platforms, a diagonal bounce pad, a moving saw on the
   high platform, three checkpoints and two crate bridges before the final portal.

All stage data lives in [`src/levels/levels.ts`](src/levels/levels.ts) as typed definitions
(`LevelDef`). Geometry uses a fixed 1280×720 logical view; stage 7 is 2600 px wide and
scrolls with the player.

## Local development

Requirements: **Node.js 20.19+ or 22.12+** and npm.

```bash
npm install
npm run dev
```

Open the URL that Vite prints (normally <http://localhost:5173/>).

Other scripts:

```bash
npm run build      # strict TypeScript check + production build into dist/
npm run preview    # serve the production build locally
npm run typecheck  # TypeScript only
```

`npm run build` runs `tsc --noEmit` first, then Vite. The build output is plain static files
in `dist/` (HTML, CSS, JS, favicon) with **relative asset paths** because
[`vite.config.ts`](vite.config.ts) sets `base: './'`. That makes the same build work at a
domain root and under the GitHub Pages project path `/stickman-vector/`.

## Deploying to GitHub Pages

The site is published from the **`gh-pages`** branch. That branch holds only the built static
files (`index.html`, `assets/`, `favicon.svg` and `.nojekyll`), not the source. The `main`
branch holds the source. There is no GitHub Actions workflow; each deploy is a manual build
pushed to `gh-pages`.

GitHub Pages is configured for this repository as:

- **Build and deployment → Source:** **Deploy from a branch**
- **Branch:** `gh-pages`, folder **`/`** (root)

### One-time setup

1. Create a public repository named **`stickman-vector`** under `ThePrabhanshu-dev`.
2. Push the source to its `main` branch:

   ```bash
   git init -b main
   git add .
   git commit -m "feat: Stickman Vector game"
   git remote add origin https://github.com/ThePrabhanshu-dev/stickman-vector.git
   git push -u origin main
   ```

3. Publish the first build to a new `gh-pages` branch with the steps below.
4. In the repository, open **Settings → Pages** and set **Build and deployment → Source** to
   **Deploy from a branch**, branch **`gh-pages`**, folder **`/`**.

### Publishing an update

1. From `main`, build the site:

   ```bash
   npm install
   npm run build      # writes dist/
   npm run preview    # optional: check dist/ at http://localhost:4173/
   ```

2. Copy `dist/` into a temporary worktree of the `gh-pages` branch:

   ```bash
   git fetch origin
   git worktree add ../stickman-vector-pages gh-pages
   rm -rf ../stickman-vector-pages/assets
   cp -r dist/. ../stickman-vector-pages/
   touch ../stickman-vector-pages/.nojekyll
   ```

   On the very first deploy the `gh-pages` branch does not exist yet. Create an empty
   orphan branch first (`git worktree add --orphan -b gh-pages ../stickman-vector-pages`),
   then run the copy commands.

3. Commit the build and push it:

   ```bash
   cd ../stickman-vector-pages
   git add -A
   git commit -m "deploy: update GitHub Pages build"
   git push origin gh-pages
   cd ../stickman-vector
   git worktree remove ../stickman-vector-pages
   ```

4. Wait for the Pages build to finish (usually about a minute). Check the status with
   `gh api repos/ThePrabhanshu-dev/stickman-vector/pages` and open
   **<https://theprabhanshu-dev.github.io/stickman-vector/>**.

Local builds use relative asset paths (`base: './'`), so `npm run preview` works without
extra configuration, and `dist/` is ignored by git so it never lands in `main` by accident.

## Persistence

Progress is stored in `localStorage` under the key `stickman-vector-save-v1`:

- unlocked stages (stage 1 is unlocked from the start; finishing a stage unlocks the next),
- best completion time per stage,
- fewest deaths per stage,
- highest star rating per stage,
- mute preference.

If storage is unavailable (for example in strict private browsing), the game still runs with
in-memory progress. Clearing site data resets progress.

## Project structure

```text
stickman-vector/
├─ index.html                     # Canvas + HUD mount point
├─ public/favicon.svg             # Vector favicon
├─ src/
│  ├─ main.ts                     # Entry: DPR canvas scaling, HUD unit scaling, fixed 60 Hz loop
│  ├─ Game.ts                     # Level runtime, collisions, events, particles, camera, rendering
│  ├─ style.css                   # HUD, title/level-select, pause and victory overlays
│  ├─ engine/
│  │  ├─ Physics.ts               # AABBs, swept sub-stepped axis resolution, coyote + jump buffer
│  │  ├─ Sound.ts                 # Procedural Web Audio SFX synthesizer
│  │  ├─ Input.ts                 # WASD / arrows / jump edges / action keys
│  │  ├─ Effects.ts               # Particle + shockwave system
│  │  ├─ Palette.ts               # Shared accent colours
│  │  └─ Storage.ts               # localStorage save system
│  ├─ entities/
│  │  ├─ Player.ts                # Movement state machine + IK stickman renderer
│  │  └─ Hazards.ts               # Spikes, saws, pads, crumbles, crates, checkpoints, portal
│  ├─ levels/levels.ts            # Typed data + par times for all 7 levels
│  └─ ui/HUD.ts                   # DOM overlays and HUD sync
├─ vite.config.ts                 # base: './' for GitHub Pages + localhost
├─ tsconfig.json                  # strict TypeScript, no unused locals/params
└─ package.json
```

## Technical notes

- **Fixed timestep:** the loop accumulates real time, clamps frame delta to 100 ms, and runs
  up to six 1/60 s simulation steps before rendering. Rendering happens on every animation
  frame. Physics is never tied to display refresh rate, so 60 Hz, 120 Hz and 144 Hz screens
  behave the same.
- **HiDPI canvas:** the backing store is sized from the CSS 16:9 frame times
  `min(devicePixelRatio, 2)`. All drawing uses a 1280×720 logical coordinate system.
- **No external runtime dependencies:** production dependencies list is empty. Vite and
  TypeScript are dev-only.
- **Browser support:** current Chrome, Edge, Firefox and Safari with Canvas 2D, ES modules
  and Web Audio. Audio starts after the first key press or pointer click, as required by
  browser autoplay rules.
