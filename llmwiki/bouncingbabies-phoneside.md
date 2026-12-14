# Bouncing Babies (phone-side) — authority experiment

A fork of Bouncing Babies that moves **per-pilot sim authority to each phone**.
The host only keeps **shared room / race state**. Compare with the main game’s
host-authoritative + mirror design in [bouncingbabies-network.md](bouncingbabies-network.md).

## Files

| File | Role |
|---|---|
| `bouncingbabies-phoneside.html` | Shell (title, copy, no mirror script) |
| `bouncingbabies-phoneside.js` | Room + UI + phone-side wiring |
| `bouncingbabies-play.js` | Shared pure sim (same as main game) |

Room prefix: `bouncingbabies-ps-`. Prefs keys: `bouncingbabies-ps-*`.

## Who owns what

| State | Owner |
|---|---|
| Net position, babies, waves, miss time penalty, local win | **Each pilot’s device** |
| Roster, captain, start seed, round id | **Host** (TV or host-and-play phone) |
| “First to clear wave 5 ends the room” | **Host** (sees `progress` with `phase==='won'`) |
| Spectator boards | Host republishes latest `progress` snaps (may step between snaps for smoothness) |

## Protocol (extra messages)

- Host → all: normal `view` including `raceSeed`, `round`, `phoneSide: true`, `sims[]`
- Phone → host: `{ type:'progress', game: wire(game), event? }` on lane / miss / wave / won / ~8 Hz tick
- Phone **does not** send authoritative lane-for-host-sim; host ignores `lane` for physics

## Intentional tradeoffs

- **Self feel on WAN:** best case — taps never wait on RTT.
- **TV multi-board:** only as fresh as progress reports; not a perfect host mirror.
- **First-to-wave-5:** host ends on first reported win (arrival order), not a shared physics clock.
- **Cheating:** not defended (by design for this experiment).

## How to try it

Open `bouncingbabies-phoneside.html` (also on the launcher as **BOUNCING BABIES PHONE-SIDE**).
Solo and sims still work; multiplayer needs a host TV/phone plus joining phones.
