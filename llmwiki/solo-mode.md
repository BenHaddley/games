# Solo mode (you + simple bots)

Solo is **not** attract mode. Attract (`?mode=tvsimulation` /
`?mode=playersimulation`) auto-plays every seat, including "You". Solo is a real
single-human game on one device: you take your turns; bots take theirs.

## Product meaning

> I am the only human. Fill the table with simple bots and let me play on this screen.

- Phone UI on this device (`isHost = true`, `isTvHost = false`)
- No PeerJS room (`roomCode = 'SOLO'`)
- You are player 0 (`myId = '__solo__'`)
- Bots are stub guests: `guestConns[id] = { send() {}, _sim: true }` + `hostAddPlayer`
- Table size is usually four (you + three bots), clamped to the game's MIN/MAX
- Bot loop reuses the game's existing `simBot*` drivers and **skips `myId`**
- `saveRole('solo')` so the next open promotes the solo card

Exceptions that are still "solo" without rivals: true 1P arcade (bouncing babies,
skykid, skyline) and familytrivia's beat-the-clock pack.

## Device role (common.js + launcher)

`common.js` already knows the role:

- `ROLE_META.solo` — 🎮 Play solo
- `roleSwitchHTML({ roles: ['tv','phone','player','solo'] })` — **opt-in per page**
- `homeCardsHTML({ …, solo: soloCard })` — promotes/inerts cards for a remembered role
- A stored `solo` role on a game **without** a solo card falls back to the default
  order (nothing greyed out for a missing card)

**`index.html`** always offers the four chips. Choosing **Play solo**:

1. Remembers `games-role = solo` (same as the other chips).
2. **Filters the rail** to games marked `data-solo="1"` — only titles you can actually
   play alone. The count reads e.g. `6 solo`. Search still stacks on top of that filter.
3. Updates the hint to say the list is solo-only; other roles restore the full shelf.

It does not start a game from the launcher. When you open a solo-capable game, that
game still promotes its own solo card from the remembered role.

Default first visit stays **Join games** (not Solo, not TV).

When you ship Solo on another game, add `data-solo="1"` on its `<a class="game">` in
`index.html` or the filter will keep hiding it.

## Per-game checklist

When adding Solo to a multiplayer game:

1. **Home card** — `soloCard` with a game-specific button ("Play the bots", …).
2. **Role switch** — pass `roles: ['tv','phone','player','solo']` into `roleSwitchHTML`.
3. **`startSolo()`** — reset `H`, no PeerJS, add you + bots, `hostStartGame`, start a
   timer that only drives bot seats.
4. **`clearSolo()`** — clear the flag + interval; call from host / TV / join / sim entry.
5. **Play again** — if the game returns to lobby between matches, auto-deal in solo
   (see gofish / lastcard `hostPlayAgain`).
6. **Reuse sim bots** — do not invent a second AI. If `playersimulation` already plays
   legal moves through host handlers, Solo is that loop with You frozen for input.
7. **Test** — chip → start → human still has controls; bots advance when it is not your
   turn; no pageerrors; no PeerJS.

Reference implementations:

| Game | Pattern |
|---|---|
| `gofish.html` | You vs three bot anglers; `simBotTurn` on an interval |
| `lastcard.html` | Same shape; also bots resolve wild-4 / call-out when it is not you |
| `familytrivia.html` | Beat the clock, no bots |
| `bouncingbabies.js` | True 1P arcade + role switch |

## Solo ≠ simulation

| | Solo | `playersimulation` |
|---|---|---|
| Who plays you? | Human | Bot / auto |
| Entry | Home card / role | `?mode=playersimulation` |
| Purpose | Play alone | QA / attract / demo |
| Room code | `SOLO` | `DEMO` |

## Rollout order

1. **Legal-move tables** (card/dice/turn): gofish, lastcard, idoubtit, blackjack,
   kingscorner, rockpaperscissors, liarsdice, plumptrek, ticktacktoe
2. **Attract bots already good**: bingo, buzzin, categoryclash, bestguess, herdmind,
   letterstorm, oddsheep, goinggone, cornerthemarket
3. **Canned creative banks** from sim: fibbers, lastlaugh, glossary, bigmouth,
   brokenpencil, doodleparty, fauxgallery
4. **Decide / skip** if bots gut the joke: moonlightvillage, splitsville, …

Do not add the Solo chip to a game's role switch until the card and bot loop exist.

## Tests

- `tests/solo.e2e.spec.js` — launcher chip; gofish + lastcard promote/start
- `tests/bouncingbabies.e2e.spec.js` — arcade solo reference
