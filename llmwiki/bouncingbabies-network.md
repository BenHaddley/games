# Bouncing Babies over a long distance

A TV in Minnesota with a phone and a laptop in New Zealand was "unplayable", while on one wifi it
was fine. **Each phone therefore owns its own rescue**; the host keeps the room.

## Files

| File | Role |
|---|---|
| `bouncingbabies.html` / `.js` | Shell; room, UI and reports |
| `bouncingbabies-play.js` | Pure sim |
| `bouncingbabies-mirror.js` | Big screens' delayed replay of each pilot |
| `bouncingbabies-art.js`, `-sound.js`, `-intro.js`, `-chief.js`, `.css` | Pictures, audio, briefing |

Room prefix: `bouncingbabies-v3-` (older pages cannot join newer rooms).

## Who owns what

| State | Owner |
|---|---|
| Net position, babies, waves, miss time penalty, win or out | **Each pilot's device** |
| Roster, captain, start seed, round id | **Host** (TV or host-and-play phone) |
| When the round is over, and who won | **Host**, from pilots' own reports only |
| Other screens' boards | A delayed **replay** of each pilot's reports |

The sims are stepped only in the `playing` phase: during the briefing nothing moves. A device steps
only the pilots it owns (in a room, by real elapsed time, so looking away does not pause the race).

## Protocol (extra messages)

- Host → all: normal `view` including `raceSeed`, `round`, `phoneSide: true`, `sims[]`
- Phone → host: `{type:'move', lane, t, n, round}` at once on every net move, and
  `{type:'progress', game: wire(game), n, event?, round}` every 250ms and on miss / wave / won / over
- Host → spectator TVs only (`room.toViewers`): `{k:'pilot', report}`, the same messages passed on
- `n` counts a pilot's moves, so a snapshot says which moves it already contains; `round` drops
  stragglers from the last rescue

## Three rules (each was broken in the first version)

1. **Only a pilot's own reports finish or fail them.** The host never steps a phone's sim. It used
   to, between reports, and ended 11 of 24 lone rounds on a miss that never happened. A phone silent
   for `AWAY_LIMIT` forfeits.
2. **Big screens replay, `TV_LAG_MS` behind.** One `BBMirror` viewer per pilot; it waits
   (`STALE_MS`) rather than inventing when a phone goes quiet.
3. **Fastest race time wins** (`game.time`, the pilot's own clock). After the first finisher the
   host waits (up to `FINISH_WAIT_MS`) until every other clock has passed that time (`decided`).
   Equal times are a tie.

`unit/bouncingbabies-net.test.js` checks all three on the network simulator
(`sim/bouncingbabies-net.js`); `node sim/bouncingbabies-rounds.js` prints the numbers.

## Intentional tradeoffs

- **Self feel on WAN:** best case — taps never wait on RTT.
- **Big screens are about a second behind** the phones.
- **Cheating:** not defended (by design for this experiment): a phone reports its own result.

## How we got here

1. The host owned every sim and phones ran their own guess. It jittered: `step()` depended on how
   time was sliced, the net waited a round trip, one noisy ping steered the clock.
2. Replay mirrors fixed the jitter, but the host still judged catches when taps arrived. In matches
   between equally skilled simulated players, the far one missed 2-3 times as often and won 5 of 32.
3. A phone-side experiment (each phone judges itself) was level on misses, but guessed ahead on the
   TV and ended rounds early. With the three rules above it won 15 of 32 with a clean TV, and in
   December 2026 it replaced the host-authoritative game.

Those figures are from the simulator, not from real players.
