# Bouncing Babies over a real network

Why it jittered when a TV in Minnesota, a laptop and a phone in New Zealand played it, how that
was found without a network, what the fix is, and the rules that keep it fixed.

## What was wrong

The TV host owns every pilot's game. Phones and spectator TVs held a *copy* that they stepped
forward themselves and overwrote with each new host snapshot. Across an ocean a snapshot is a
round trip stale, so the copy was wrong in five separate ways. All five were measured, not guessed:

| # | Cause | What the player saw |
|---|---|---|
| 1 | `step()` was **not step-size independent**: when a baby left the net, and when the next wave began, were stamped with the *time of whichever frame noticed*. A mirror fast-forwarding in 100ms hops put a baby up to **16px** from where 60fps put it, and shifted a whole wave's launch times by up to **83ms**. | Every snapshot (twice a second and on every tap) moved the babies. |
| 2 | The phone's net moved only when the host's answer came back, and `nudge()` computed the next lane from the *last published* one. | Net answers a tap **213–244ms** late; the net could not cross two lanes in under two round trips (the second tap was silently the first again). |
| 3 | The clock steered off **one noisy ping**, assumed symmetric, with a ±20% rate controller. | Speed swung **0.80×–1.14×**; babies visibly sped up and slowed. |
| 4 | Every tap and every sync ping from every device triggered a **full-state broadcast to everyone** (2.5KB at wave 1, ~12KB at wave 14 for four pilots; `launches`, a log nothing reads, grew all game). | Needless traffic and queueing; spectators pinged the host every 2s. |
| 5 | A spectator mirror that ran *ahead* of the moves that decided a catch had to guess them, then correct. | Phantom MISS splats, babies hanging at the net then jumping. |

Two smaller things turned up on the way: on a spectator screen `roundOver` stays true through the
results, so the **win fanfare was scheduled on every frame**; and on iOS the Left/Right labels were
selectable because Safari ignores unprefixed `user-select`.

Not the cause (measured): the TV's draw cost. Four boards at 1080p are ~2,900 `fillRect`s a frame and
Chromium holds 16.7ms even with the CPU throttled 8×.

## How it was found: `sim/bouncingbabies-net.js`

The failure is a function of latency, and two browsers on one machine have none, so the e2e suite
could never show it. The simulator runs the **real page scripts** (read from `bouncingbabies.html`'s
`<script>` tags) in one `vm` sandbox per device on a shared virtual clock. Only the plumbing is faked:
the DOM, `hostPeer`/`joinPeer`, and a wire with latency, jitter, loss with head-of-line blocking
(a lost message holds up everything behind it, like a reliable data channel), stalls, and bandwidth.
A bot "human" plays the phone from *only what that phone's screen draws*, with a 210ms reaction.

It measures what each screen **draws**: `draw()` calls `BouncingBabies.pointFor()` for every baby on
every frame, so wrapping that one function logs the position, the sim time shown, and the board — no
hooks in the game. The TV's drawing is the truth; each other screen is scored against it **at the same
sim time** (a spectator deliberately shows the past, a phone the future).

```sh
node sim/bouncingbabies-net.js                       # every profile (lan · direct · nz · relay · cellular)
node sim/bouncingbabies-net.js --profile=relay --seconds=60 --seed=3 --viewer=nz
BB_SIM_ROOT=/path/to/older/checkout node sim/bouncingbabies-net.js   # the same run against old code
```

Metrics: `jumps` (a correction > 2px in one frame), `stalls` (time stood still or lurched), `backward`,
`rate` (sim seconds per wall second), `wrong*` (px from where the host really had the baby *at that sim
time*), `phantomMiss`/`lostMiss`, `tap→net` latency, and the wire (messages/s, bytes, queue).

Before → after, same seeds (8 × 60s per profile):

| | before | after |
|---|---|---|
| phone tap → net moves | 213–244 ms | 17 ms (next frame) |
| frames where time stood still/lurched | 77–188 (even on LAN) | 0 |
| relay: jumps/min · worst jump | 13 · 16px | 0.8 · 3px |
| relay: playback speed | 0.80–1.14× | 0.99–1.005× |
| phantom MISS splats, relay (8 games) | 59 | 8 |
| babies saved per relay game (same bot) | 6.4 | 8.0 |
| laptop pings upstream | every 2s | none |

`unit/bouncingbabies-net.test.js` asserts all of that, with thresholds set so the old code fails it
(6 of its 8 checks fail against the original).

## The design

**One idea:** a screen draws `world(R) = replay(newest keyframe it trusts, the moves since, up to R)`,
and the job is choosing `R`, the sim time shown now. Everything is in `bouncingbabies-mirror.js`
(pure — wall clock passed in — so the unit tests and the simulator drive it directly).

- **`step()` is exact** (`bouncingbabies-play.js`). It walks event to event (launch, landing, end of a
  catch window, end of a wave) and settles each at its own time, so the same inputs give the same world
  however `dt` is cut: 60fps, 30fps, a 0.5s leap, ragged frames. *The one input that can differ is
  `move()`, which takes effect at the world's current time — callers that must agree step to the same
  moment first.* `unit/bouncingbabies.test.js` proves slicing-independence over 130s across waves.
- **Spectator** (`viewer`): has no input, so it can be late. `R` trails the host by a **playout delay**
  measured from its own keyframe arrivals (the slow tail + 30ms; 50ms floor, 800ms cap), like a video
  jitter buffer. By the time a baby reaches the net, the move that decides the catch has arrived.
- **Phone**: the only source of its own pilot's moves, so its world is a pure function of the host's
  keyframe plus its own taps. `R` runs *ahead* of the host by the up-link delay (`min(h − w0)` over
  recent pings — the fastest trip *up*, not the lowest round trip, and no symmetry assumed). A tap moves
  the net at once; unacknowledged taps are replayed over each keyframe; taps stamped to the instant they
  happened, and the host steps its pilot to the instant a tap arrived, so a catch on the edge of the
  grace window falls the same side in both places.
- **The clock** free-runs one frame, *then* compares with the target (comparing against last frame's `R`
  parked it a frame ahead — found by the simulator), slews ≤ 6%, jumps forward if far behind, and **holds
  still — never rewinds** — if far ahead (a stalled host clock).
- **Corrections glide.** When a keyframe disagrees with what is on screen (a late tap the host applied a
  few ms after the phone guessed) the baby slides to its true place over ~120ms (`carryShift`, applied in
  `draw()`), instead of teleporting.
- **Wire**: a keyframe (≈2/s, `wire()` — no launch log, only the schedule still to come), a 65-byte
  `move` frame per net move (`room.broadcast`), a 49-byte `pong` to the pinging phone only
  (`room.sendFrame`). Full views are throttled to one per 250ms while playing.

## Rules this adds

- **Never stamp game state with the frame's `game.time`.** Stamp with the event's own exact time. A
  `Math.max(landing, laneSince)` is a fact about the game; `game.time` is a fact about the renderer.
- **A phone must not compute a move from the last published lane** — use the live world (`myLane()`).
- **Don't re-introduce a spectator ping.** A spectator times the keyframes that arrive anyway.
- A deliberate bias is worse than none: a 20ms "be pessimistic" margin on the phone's lead made a
  zero-latency link disagree with itself.
- `retro-rooms.js` gained `broadcast(frame)` (additive; the Skyline games and Buzzers don't use it).

## Known limit, and the bigger option

Catches on the *edge* of the grace window still depend on when the host hears the tap, and the host
always wins, so on a poor link a tap in the last ~100ms of the window can be predicted one way and
judged the other (phantom or lost MISS splat; ~1 per few minutes on a lossy relay, ~0 on a clean link).
It is inherent while the host judges the phone's taps.

The way to remove it is to make each **phone authoritative for its own pilot** (pilots never interact:
a world is a pure function of seed + that pilot's taps). The TV would then mirror each phone exactly as
a spectator already does (the code path exists), the phone judges its own catches with zero network in
the loop, the TV→phone traffic mostly disappears, and a phone that loses signal keeps playing and
catches up. What it costs: the TV can no longer vouch for a score (fine for a family game), and results/
captain/forfeit logic would need to read mirrored state. The mirror, exact stepping, wire format and
simulator were built so that this is a modest change — not done here.
