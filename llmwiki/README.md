# llmwiki — game research notes

Reference material gathered while building the games in this repo, so a future
session doesn't have to re-research it. Each file is one topic.

## Index

**Repo-wide conventions**
- [connection-and-reconnect.md](connection-and-reconnect.md) — **how devices find each other** (host / STUN / TURN, and the 🏠 🌐 📡 badge that says which) and **what happens when one drops** (seat held by device id, self-rejoin behind the curtain, refresh recovery, the captain rule) — plus the two things measurement proved wrong: **a refresh mints a new peer id** and every place that stored the old one must be rekeyed, and **`conn.on('close')` never fires when a tab closes**, so `guestConns` lies about who is present. Ends with the **July 2026 audit**: what is shared, what each game still owns, the four bugs it came from, and why closing a Playwright context is not a valid way to test any of it
- [shared-core.md](shared-core.md) — **`common.js`**: the shared first-party file every game loads (`ICE_CFG`, `rankByScore`, `mountScene`, `tvLobby`) + the stale-cache **guard convention**
- [ambient-scenes.md](ambient-scenes.md) — **`mountScene`**: themed figures ambling along the bottom of the TV (sheep, cows, bingo balls, pirates, wolves, …) — themes & how to add one
- [tv-lobby.md](tv-lobby.md) — **`tvLobby`**: letterstorm's "waiting for players" big-screen layout, now shared across every game (always-square QR, room code, chips, ⛶)
- [elimination-modes.md](elimination-modes.md) — **battle royale vs knockout bracket**: why they are not the same mechanic, which games use which, `bracket.js` (byes, seeding, round names), and why an RPS knockout match is first-to-two. Includes the open item that Tic Tac Toe still has its own bracket
- [podium-and-scoring.md](podium-and-scoring.md) — tie-aware podiums: `rankByScore` (competition ranking) + `mrank-*` block colours so equal scores share a place
- [simulation-modes.md](simulation-modes.md) — the `?mode=tvsimulation` / `?mode=playersimulation` self-playing demos on every game: URLs, the bot-driver pattern, coverage
- [solo-mode.md](solo-mode.md) — **Play solo** (you + simple bots on one device): not attract mode; device role + home card pattern; gofish/lastcard references; rollout order
- [animation-conventions.md](animation-conventions.md) — the "house style" for animation & graphics: themed ambient backgrounds, entrance FX, win moments, the hard rules that keep tests green
- [sprites-and-licensing.md](sprites-and-licensing.md) — the **only third-party art in the repo** (Plump Trek's player pieces, Kenney, **CC0 1.0**): why we may use it, the four kinds of **compliance evidence** kept in `sprites/`, and how the sprite flipbook / piece-picking / stacking system works
- [bouncingbabies-network.md](bouncingbabies-network.md) — **a game over a bad network, found without one**: why a TV in Minnesota + phone and laptop in New Zealand jittered (a `step()` that depended on how time was sliced, a net that waited a round trip, a clock steered off one ping, full-state broadcasts on every tap), the **virtual-clock simulator** that runs the real page scripts to measure it (`sim/bouncingbabies-net.js`), the replay-mirror design that fixed it, the before/after numbers, and the option to make phones authoritative for their own pilot
- [bouncingbabies-phoneside.md](bouncingbabies-phoneside.md) — **phone-side authority experiment**: each phone owns its sim; host only runs room + first-to-wave-5 race (`bouncingbabies-phoneside.html`)
- [analytics-and-ads.md](analytics-and-ads.md) — the GA4/Ads **operational** side (setup steps done in the Google UI, not the repo): the open item to mark `room_created`/`room_joined` as GA4 Key Events, and the full Google Ads setup checklist for when that's done. Code-level facts (where `trackEvent`/`gameSlug` live, what the events measure) are in CLAUDE.md's "Google Analytics (GA4) and Ads" section

**Pit (trading game)**
- [trading-hand-signals.md](trading-hand-signals.md) — open-outcry hand signals in London, New York & Chicago pits (buy/sell, quantity, price, months)
- [cornerthemarket-heritage.md](cornerthemarket-heritage.md) — the LIFFE / CBOT / NYMEX trading-floor look: coloured firm jackets, badges, paper slips, the bell, when the pits closed
- [cornerthemarket-game-design.md](cornerthemarket-game-design.md) — how `cornerthemarket.html` translates that heritage into a party game: visuals, audio direction, simulation mode, rules

**Competitor & genre research**
- [jackbox-mechanics.md](jackbox-mechanics.md) — **the C-and-above cut of Jackbox**: the 41 titles
  (of the 54 ranked) graded 3★ or better, in S/A/B/C tiers with player count, core loop and **scoring
  engine**, and a dossier per title naming the one thing it does best and the one flaw worth avoiding.
  Everything graded D or F is deliberately absent. Then the reusable response primitives (text / draw /
  scale-guess / sort / deduction / hidden role / shared evidence board) and the three scoring engines
  that carry most of the cut. The last parts map the cut against the games in this repo, name the
  **archetypes still missing**, and set out the **house visual language** — handcrafted vector, tactile
  surfaces, per-game colour identity, and the specific tells that make a UI read as machine-made.
  Start here when asking "has this mechanic already been solved, by which engine, and is it already in
  the repo?"

## How this connects to the code

`cornerthemarket.html` is the game these notes feed. The heritage details here drive:
- the multi-colour **pit crowd** + **trader badges** + **floor paper** on the TV (`pitCrowdHTML`, `.tfig`, `badgeHTML`)
- the **open-outcry hand signals** on the shout button / offers / TV (`handSigHTML`)
- the **uplifting-corporate music** + **trading-floor SFX** (the AUDIO section)
