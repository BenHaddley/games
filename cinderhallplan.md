# Cinderhall — plan

A WebXR corridor shooter. **Inspired by** the 1990s corridor shooters (Doom above all); the name, the
creatures, the halls, the pictures and the sounds are all ours, made in code. No art or audio files.

## What it is
- **Campaign:** three procedurally generated halls (seeded). Find the Ember Key, fight to the portal; the
  third hall is the Furnace King. Cinderlings (melee), Spitters (slow dodgeable fireballs), Brutes (charge
  with a wind-up), the King (volleys, summons). Taking the key springs an ambush. Pistol damage is 1, headshot 2.
- **Slayer:** everyone hunts everyone in one arena. First to 10 kills or most when five minutes are up.
  Body 10, head 25, health and ember (x2 damage) pickups, bots to fill the room. VR, screen, game pad and
  phone players share a match.

## Controls
| | |
|---|---|
| VR | left stick walks (relative to where you look), right stick turns (snap 30° by default; click it to switch to smooth), each trigger fires the pistol in that hand. Pistols are children of the controller's target ray, so they point where the hand points. A laser sight shows where a shot will land. |
| Screen | WASD or the arrow keys walk, mouse/trackpad looks (click the game once to capture it), **left click fires the left pistol, right click the right**; Space fires both, Q the left, E the right (so a trackpad works) |
| Game pad | left stick walks, right stick looks, triggers/bumpers fire |
| Phone | tap the left/right half to fire that pistol, drag to pull out a floating stick (left walks, right turns), optional gyro look |

## How it is built
- `cinderhall-play.js` — the campaign's rules and the controller mapping (`readPads`, `turnStep`). Pure.
- `cinderhall-slayer.js` — the match rules. Pure.
- `cinderhall-art.js` — everything drawn (Three.js shapes and painted canvases).
- `cinderhall.js` — the page: WebXR, input, sound, the loop, the room.
- Three.js 0.160.1 loads from jsDelivr through an import map (same footing as PeerJS). Nothing of it is vendored.

## Netcode (Slayer)
Host-authoritative on the match (health, scores, respawns, pickups, clock) but every device owns its own
body: it moves itself and sends head/hand poses ~15 Hz. Shots are *claimed* by the shooter against what the
shooter sees; the host accepts them if plausible (cooldown, alive, range, clear line). Rooms use
`retro-rooms.js` like Bouncing Babies: host & play on a device, host on the big screen (the first player
in is captain; the TV follows with an auto-director), or `?tv=CODE` for an extra watching screen.

## Testing without a headset
- `node sim/cinderhall.js` — a bot plays the campaign; `--acc` sets its aim.
- Browser tests fake the VR controllers at one place, `window.cinderhall.setPads([...])`.
- `tests/cinderhall-xr.e2e.spec.js` runs a real WebXR session against Meta's IWER (an emulated Quest 3 and two Touch controllers).
- `?mode=vrpreview` shows the game as a headset would, side by side, with scripted hands (no WebXR).

## Open
- Never tried on real hardware (the emulated session passes): how the barrel angle feels, comfort, frame rate on a Quest.
- No hand tracking, no comfort vignette, no teleport option.
