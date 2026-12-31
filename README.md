# NEON LEONIDA — Grand Auto

A GTA V/VI-styled **open-world action game in the browser**: a sunset-drenched
Leonida city with drivable traffic, police pursuits, pedestrians, on-foot
combat, a wanted-star system, a circular minimap — and a six-mission story
that takes you from garage runner to Kingpin of Leonida.

Everything is procedural (no external art or audio): the city, vehicles,
characters and all sound effects are generated in code.

## Play

Serve the folder with any static server and open `index.html`:

```bash
python3 -m http.server 8000 --bind 0.0.0.0
# then visit http://localhost:8000
```

Three.js is vendored under `vendor/` — no CDN or build step required.
Progress (money, unlocked/completed missions) auto-saves to `localStorage`.

## Controls

| Input | Action |
|---|---|
| `W A S D` | Move / drive |
| Mouse drag | Orbit camera |
| Mouse wheel | Camera zoom |
| Click / `J` | Punch or shoot |
| Right mouse hold | Aim pistol |
| `F` | Enter / exit vehicle (stealing traffic cars raises ★) |
| `Shift` | Sprint |
| `Space` | Jump / handbrake while driving |
| `1` / `2` | Fists / pistol, `R` reload |
| `C` | Cycle cinematic cameras (chase, low-front, side dolly, hood) |
| `M` | Missions phone (replay any job) |
| `H` | Help, `Esc` pause |

Touch devices get a virtual joystick and action buttons.

## The world

- **Open city** (~500m × 500m): road grid with lane traffic, parked cars,
  neon-signed buildings, parks, a motel, hospital, warehouse, Dom's Garage,
  plus a palm-lined beach, pier and lighthouse to the east.
- **Same GTA mechanics**: third-person on-foot movement, enterable cars of
  7 types, arcade driving with handbrake drifts, traffic AI that brakes for
  obstacles, pedestrians who stroll sidewalks and flee danger, a 5-star
  wanted system with pursuing police cruisers, bust meter, WASTED/BUSTED
  respawns, cash & health pickups, garage repairs.
- **Cinematic presentation**: golden-hour lighting, ACES tone mapping, soft
  shadows, bloom, vignette + film grain, letterboxed cutscenes with subtitle
  dialogue, camera shake, FOV speed-kick, and animated characters (walk/
  sprint cycles, punching, aiming, driving poses, knocked-down peds).
- **Synthesized audio**: engines, sirens, skids, crashes, gunshots and
  mission stings — all WebAudio, no audio files.

## Missions

1. **Neon Welcome** — meet Dom at his garage.
2. **Wheelman** — steal the yellow Comet downtown and deliver it.
3. **The Heat** — pick up a contact, outrun three stars, reach the safehouse.
4. **Package Run** — beach hut → docks warehouse against the clock.
5. **Rival Takedown** — wreck three rival SUVs.
6. **Kingpin's Run** — six checkpoints in Dom's Comet to the pier lighthouse.

Finish the story to unlock free roam; replay any mission from the phone (`M`).

## Modding / console

A debug handle is exposed in the browser console:

```js
NEON_LEONIDA.startMission(3)   // jump to a mission
NEON_LEONIDA.addHeat(3)        // raise wanted level
NEON_LEONIDA.player.health     // inspect player state
```

## Tech

`index.html` (HUD/screens) · `style.css` · `game.js` (all game code:
world generation, physics, AI, missions, audio) · `vendor/three` (Three.js
r160 + post-processing addons).
