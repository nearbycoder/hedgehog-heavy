<img src="assets/icon.svg" width="64" height="64" alt="">

# Hedgehog Heavy

*One hedgehog. One heavy gun.*

A third-person swarm shooter built with Three.js. Space jellies crashed into the garden in a meteor and are eating everything. Bristle, a grumpy old hedgehog, found something heavy in Grandpa's shed.

## Play

**[Play in your browser →](https://nearbycoder.github.io/hedgehog-heavy/)** (or go straight to the [full-screen game](https://nearbycoder.github.io/hedgehog-heavy/play/))

## Run locally

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # static build in dist/
npm run build:pages  # marketing site + game at /play/ in dist-pages/
```

The GitHub Pages site (`site/`) is deployed by `.github/workflows/pages.yml` on every push to `main`. The game is built with a relative base, so it runs from any sub-path.

## Controls

The game switches automatically to whatever you last touched, and the on-screen hints follow.

| | Mouse & keyboard | Controller | Touch |
| --- | --- | --- | --- |
| Move | WASD / arrows | Left stick | Left thumb (floating stick) |
| Aim | Mouse | Right stick | Drag on the right half |
| Shoot | Left click | RT / RB | Hold 🔥 (drag it to aim while firing) |
| Roll | Space / Shift | A / LB / LT | 💨 |
| Reload | R | X | ↻ |
| Swap gun | Q / 1 / 2 / scroll | Y | ⇄ |
| Pause | Esc / P | Start | ❚❚ |
| Menus | Mouse, or arrows + Enter | D-pad / left stick, A select, B back, LB / RB tabs, Start = GO | Tap |

Controllers use the browser's standard gamepad mapping (Xbox, PlayStation, Switch Pro, most others). Pads and touch get a wider aim assist than the mouse.

## What's in it

- **5 areas** (Veggie Patch, Greenhouse, Lily Pond, Old Shed, Crater), each 10 waves ending in a boss fight
- **5 bosses** with telegraphed attacks: slams, bullet rings, spirals, charges, minion spawns
- **6 jelly types**: hopping Blobbies, flying Zoomers, ranged Spitters, Splitters, kamikaze Bombers, bucket-helmet Bruisers (plus elites)
- **8 guns** to buy and upgrade (damage / fire rate / magazine / reload), two carried at once
- **17 perks** picked from cards between waves (common / rare / epic)
- **Permanent upgrades** for Bristle, paid for with berries dropped by jellies
- Rolling dodge (Bristle curls into a spiky ball), auto-aim on the ground plane, damage numbers, screen shake
- Arrows at the screen edge for jellies sneaking up behind you, a heartbeat + red vignette at low health, and an Armory badge / savings bar when a new gun is in reach
- **Look:** HDR rendering with selective bloom (shots, sparks, crystals, explosions glow; the toon world stays crisp), a colour grade with vignette, and a colour split + desaturation when hurt or low on health. Toggle under Settings → Glow effects; phones keep the grade but skip bloom
- **Atmosphere:** each area has its own drifting motes (pollen, spores, fireflies, dust, embers), plus sunbeams through the shed window and greenhouse roof
- **Juice:** jellies wobble when hit and leave goo splats that fade away; a pop-combo counter heats up as streaks grow
- **Boss moments:** a letterboxed camera intro with a title card for every boss, and a slow-motion finale when one goes down
- Adaptive resolution: render scale drops automatically if the frame rate sags and climbs back when there's headroom
- Sound effects and music generated with ElevenLabs, with a music track per area plus hub and boss themes
- Progress is saved in `localStorage`

Characters, guns and props are generated in code. Sound effects and music are generated with [ElevenLabs](https://elevenlabs.io) and live in `public/audio/`.

## Audio

Every sound is described by a text prompt in `src/audio-manifest.js`, which also sets its mix (volume, pitch variation, voice limit, how long it may ring). To regenerate:

```bash
ELEVENLABS_API_KEY=sk_... npm run gen-audio                # only files that are missing
npm run gen-audio -- --key-file ~/.elevenlabs-key          # read the key from a file
npm run gen-audio -- --only hit,pop,boss --force           # redo specific sounds or tracks
```

Sound effects use the sound-generation API (several takes per sound; the game picks one at random). Music uses the music API and is looped in-game with a crossfade. At load time the game trims leading silence, matches loudness across takes, and drops any take that came back near-silent.

## Play-testing bot

A bot can play the whole game (shop, pick areas, fight, pick perks) in fast-forward to check progression and pacing:

```
http://localhost:5173/?bot=good&speed=16            # skilled player, 16× speed
http://localhost:5173/?bot=casual&speed=16&norender # sloppier player, no rendering
```

`window.__botReport()` returns per-run and per-wave stats (waves reached, DPS, damage taken, idle time, purchases, loadout and perks).

## Code map

| File | What it does |
| --- | --- |
| `src/data.js` | All tunables: areas, enemies, bosses, guns, perks, upgrade costs, story text |
| `src/main.js` | Game state machine, run flow, main loop |
| `src/player.js` | Movement, third-person camera, aiming, shooting, roll |
| `src/enemies.js` | Jelly AI, boss attack patterns, pickups |
| `src/combat.js` | Projectiles, hit detection, explosions, chain lightning, honey puddles |
| `src/waves.js` | Wave director |
| `src/world.js` | Procedural area environments |
| `src/models.js` | Procedural hedgehog, guns, jellies |
| `src/fx.js` | Particles, telegraphs, floating damage numbers |
| `src/ui.js` | HUD, hub (armory / upgrades / area select), perk cards |
| `src/audio.js` | Audio engine: loads the ElevenLabs files, mixes SFX, crossfades music |
| `src/audio-manifest.js` | Every sound and music track: prompt + mix settings |
| `src/input.js` | Keyboard / mouse, gamepad and touch merged into one input model |
| `src/nav.js` | Controller / arrow-key menu navigation |
| `src/touch.js` | On-screen touch controls |
| `src/bot.js` | Play-testing bot |
| `src/bake.js` | Merges static meshes to cut draw calls |
| `src/post.js` | Post-processing: bloom, colour grade, hurt / low-health effects |
| `src/ambient.js` | Per-area atmospheric particles (GPU-animated) |
| `scripts/gen-audio.mjs` | ElevenLabs generator for all audio |

Add `?debug` to the URL to play without pointer lock (useful for automated testing).

## Marketing assets

The Pages site in `site/` uses footage and art made from the game itself:

- **Footage:** `?capture` (with `?bot=good`) stops the game from advancing on its own and exposes `__game.advance(n, dt)`, so a recorder can step it frame by frame and get perfectly smooth 30 fps video. `G.camHook(camera, dt)` replaces the camera for cinematic shots.
- **Character art:** `tools/studio.html` renders the real hedgehog, jelly, boss and gun models on a transparent background (`studio.render(spec)` for stills, `studio.turntable(spec, frames)` for the drag-to-spin sprite sheets).
