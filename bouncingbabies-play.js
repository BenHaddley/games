// The host owns time and catches. Phones only nudge the net left or right.
const BouncingBabies = (() => {
    const WIDTH = 320;
    const HEIGHT = 200;
    const NET = 180;
    const POSITIONS = [
        { x: 22, y: 68 }, { x: 61, y: NET }, { x: 151, y: NET },
        { x: 241, y: NET }, { x: 291, y: 173 }
    ];
    // Slow, floaty flight so beginners can keep up: each leg is a long, gentle arc.
    const DURATIONS = [1.52, 1.24, 1.12, .98];
    // Higher arcs than the original so every bounce reads clearly.
    const HEIGHTS = [34, 56, 48, 40];
    const CATCH_GRACE = .28;
    const FIRST_DELAY = 1.5;
    // The floor between catches in different lanes. It must stay well above
    // the grace window, and above ~.4s a phone tap plus its network trip has
    // time to land before the next catch needs the net elsewhere.
    const MIN_GAP = .5;
    // Five waves, then the rescue is won. Wave 4 is the back-and-forth
    // (zig-zag) exam; clearing wave 5 ends the game for that pilot.
    const WIN_WAVE = 5;
    // A miss costs more than a chance: the rest of this wave's schedule (and
    // the wave-end clock) is pushed back, so a clean run beats a sloppy one to
    // "cleared wave 5". In multiplayer the first pilot to win ends the round.
    const MISS_PENALTY_MIN = 1.35;
    // Babies jump from one of three tower windows. A higher window means a
    // longer first fall (more time to get the net ready); a lower one means
    // the baby is on you sooner. Factors are deliberately wide so the three
    // windows *read* as different pressures, not a subtle timing nudge.
    // LAUNCH_YS lines up with the tower's window bands in the renderer
    // (windows drawn at y ≈ 39 / 65 / 91 / 117).
    const HEIGHT_FACTORS = [.74, 1, 1.34];   // low, middle, high — first-leg length
    const LAUNCH_YS = [112, 72, 46];         // low / mid / high window (px from top)

    function quotaFor(wave) {
        // Short campaign: climb in size quickly across the five waves.
        if (wave <= 1) return 9;
        if (wave === 2) return 12;
        if (wave === 3) return 14;
        if (wave === 4) return 14;   // zig-zag exam
        return 16;                  // wave 5 finale
    }

    function create(seed = Math.floor(Math.random() * 2 ** 32)) {
        const game = {
            seed, time: 0, lane: 0, laneSince: 0, saved: 0, chances: 5, wave: 1, quota: quotaFor(1),
            launched: 0, nextIndex: 0, launches: [], schedule: [], babies: [], effects: [], phase: 'playing',
            pace: 1, legMs: DURATIONS.slice(), flight: 0, gap: 0, catchOffsets: [], waveEnd: Infinity,
            breather: false, zigzag: false, penalty: 0
        };
        planWave(game);
        return game;
    }

    function move(game, lane) {
        if (game.phase !== 'playing' || !Number.isInteger(lane) || lane < 0 || lane > 2 || lane === game.lane) return false;
        game.lane = lane;
        game.laneSince = game.time;
        return true;
    }

    function nextRandom(game) {
        game.seed = (Math.imul(game.seed, 1664525) + 1013904223) >>> 0;
        return game.seed / 4294967296;
    }

    function paceFor(wave) {
        // Steeper than the old long-climb curve — five waves have to feel like a full game.
        return Math.max(.76, 1.05 - (wave - 1) * .075);
    }

    function gapFor(wave) {
        return Math.max(MIN_GAP, .75 - (wave - 1) * .10);
    }

    // Exact launch composition per wave. Wave 1 is serial and gentle; wave 2
    // already chases; wave 3 adds a stack; wave 4 is one long chase run so the
    // net has to zig-zag (left↔middle↔right and back); wave 5 is the finale.
    function compositionFor(wave, quota) {
        if (wave <= 1) return { chases: 0, strides: 0, stacks: 0, chain: 0 };
        if (wave === 2) return { chases: 4, strides: 2, stacks: 0, chain: 3 };
        if (wave === 3) return { chases: 5, strides: 2, stacks: 1, chain: 3 };
        if (wave === 4) return { chases: Math.max(10, quota - 2), strides: 0, stacks: 0, chain: quota };
        // wave 5 — stacks + chases, no let-up
        return { chases: Math.max(7, quota - 8), strides: 2, stacks: 2, chain: 4 };
    }

    // A catch at one net position and a catch at a different one can never be
    // closer than `gap` — one net cannot be in two places at once. Same-lane
    // overlaps are fine (and fun): one net bounces both babies together.
    // Each launch carries its own window height, so its own first-leg length
    // and therefore its own catch times.
    function conflictAt(game, candidate, height, schedule) {
        const mine = offsetsFor(game, height);
        for (const launch of schedule) {
            const theirs = offsetsFor(game, launch.h);
            for (let i = 0; i < 3; i++) {
                for (let j = 0; j < 3; j++) {
                    if (i !== j && Math.abs(candidate + mine[i] - launch.t - theirs[j]) < game.gap) return true;
                }
            }
        }
        return false;
    }

    function leg0For(game, h) {
        return DURATIONS[0] * game.pace * HEIGHT_FACTORS[h];
    }

    function flightFor(game, h) {
        return leg0For(game, h) + game.legMs[1] + game.legMs[2] + game.legMs[3];
    }

    function offsetsFor(game, h) {
        const l0 = leg0For(game, h);
        return [l0, l0 + game.legMs[1], l0 + game.legMs[1] + game.legMs[2]];
    }

    // How long a miss shoves the remaining schedule. Scales a little with the
    // current bounce so a late-wave miss still feels like "one real beat lost".
    function missPenalty(game) {
        const beat = (game.legMs && game.legMs[1] != null)
            ? game.legMs[1] + (game.gap || MIN_GAP)
            : MISS_PENALTY_MIN;
        return Math.max(MISS_PENALTY_MIN, beat);
    }

    // Push every not-yet-launched baby (and the wave clock) forward. In-flight
    // babies keep their catch times — the penalty is on what is still to come.
    function delaySchedule(game, dt) {
        if (!(dt > 0)) return;
        for (let i = game.nextIndex; i < game.schedule.length; i++) game.schedule[i].t += dt;
        game.waveEnd += dt;
        game.penalty = (game.penalty || 0) + dt;
    }

    // Which window the next baby jumps from. Wave 1 is middle-only (learn the
    // net). From wave 2 the mix opens up: lows arrive sooner (pressure), highs
    // hang longer (lull then panic). Both shares climb with the wave so the
    // three heights stay a real part of the difficulty curve, not a rare spice.
    // Returns [lowP, highP]; middle takes the rest.
    function heightMixFor(wave) {
        // Both shares are non-decreasing so later waves never feel "flatter".
        if (wave <= 1) return [0, 0];
        if (wave === 2) return [.24, .14];
        if (wave === 3) return [.28, .24];
        if (wave === 4) return [.30, .30];   // zig-zag still mixes heights; step compensates leg0
        return [.34, .34];                  // finale: almost equal thirds
    }
    function heightFor(game) {
        const [lowP, highP] = heightMixFor(game.wave);
        const roll = nextRandom(game);
        if (roll < lowP) return 0;
        if (roll < lowP + highP) return 2;
        return 1;
    }

    // Plan the whole wave up front: a seeded sequence of launch times and
    // window heights whose difficulty comes from the rhythm, not just raw
    // speed. Wave 1 is pure serial (one slow baby at a time, middle window).
    // Later waves have an exact composition — a guaranteed share of:
    //   chase  — a new baby launches while the last one is mid-flight, so the
    //            net ping-pongs back and forth without a rest,
    //   stride — a relaxed chase with one beat to spare,
    //   serial — a pause: nothing until the previous baby is safe.
    // Wave 4 is the ZIG-ZAG exam: one unbroken chase run, so catch lanes
    // alternate left↔middle then fold in the right (the classic 1,2,1,2,3,2,3,1
    // swing). Wave 5 is the finale; clearing it wins the rescue. No breather
    // waves in a five-wave campaign — every wave is part of the climb.
    function planWave(game) {
        game.breather = false;
        game.zigzag = game.wave === 4;
        // Wave 4's hardness is the PATTERN (back-and-forth), not raw speed. A chase
        // only interleaves as 0,1,0,1,2,… when leg 2 is long enough to fit an
        // opposing catch between L1 and L2 under MIN_GAP (needs legMs[2] ≥ 2·gap).
        // pace ≥ ~0.92 keeps that true with DURATIONS[2]=1.12; faster and conflictAt
        // pushes the next baby past the whole flight, collapsing back to 0,1,2,0,1,2.
        game.pace = game.zigzag ? Math.max(paceFor(game.wave), 0.94) : paceFor(game.wave);
        game.legMs = DURATIONS.map(d => d * game.pace);
        game.flight = game.legMs.reduce((sum, d) => sum + d, 0);
        game.catchOffsets = [game.legMs[0], game.legMs[0] + game.legMs[1], game.legMs[0] + game.legMs[1] + game.legMs[2]];
        // Wave 4 sits on the floor gap so each swing of the net is a real decision.
        game.gap = game.zigzag ? MIN_GAP : gapFor(game.wave);
        const mix = compositionFor(game.wave, game.quota);
        let { chases, strides, stacks, chain } = mix;
        // Stack sizes first, so the RNG stream stays deterministic. A stack is
        // a pair or (finale) a triple of babies that bounce together.
        const stackSizes = [];
        for (let i = 0; i < stacks; i++) stackSizes.push(game.wave >= 5 && nextRandom(game) < .35 ? 3 : 2);
        const stackLaunches = stackSizes.reduce((a, b) => a + b, 0);
        if (game.wave >= 5) chases = Math.max(chases, game.quota - 6 - stackLaunches);
        const serials = Math.max(0, game.quota - chases - strides - stackLaunches);
        // Early waves keep a little organic jitter; by the finale the rhythm is exact.
        const fade = Math.max(0, 1.05 - game.wave * .18);
        const items = [];
        if (game.zigzag) {
            // One long chase, then a single serial closer — do NOT shuffle, or the
            // zig-zag breaks into disconnected scraps.
            items.push({ kind: 'chase', run: Math.max(1, game.quota - 1) });
            items.push({ kind: 'serial', run: 1 });
        } else {
            let left = chases;
            while (left > 0) {
                const run = Math.min(left, 1 + Math.floor(nextRandom(game) * Math.max(1, chain)));
                items.push({ kind: 'chase', run });
                left -= run;
            }
            for (let i = 0; i < strides; i++) items.push({ kind: 'stride', run: 1 });
            for (const size of stackSizes) items.push({ kind: 'stack', run: 1, size });
            for (let i = 0; i < serials; i++) items.push({ kind: 'serial', run: 1 });
            for (let i = items.length - 1; i > 0; i--) {
                const j = Math.floor(nextRandom(game) * (i + 1));
                [items[i], items[j]] = [items[j], items[i]];
            }
            // Close with a serial so wave length compares cleanly wave-to-wave.
            if (game.wave > 1) {
                const first = items.findIndex(item => item.kind === 'serial');
                if (first >= 0 && first !== items.length - 1) {
                    [items[items.length - 1], items[first]] = [items[first], items[items.length - 1]];
                }
            }
        }
        const schedule = [];
        let t = game.time + FIRST_DELAY;
        let prevH = 1;
        let opening = true;
        const emit = h => {
            while (conflictAt(game, t, h, schedule)) t += game.gap;
            schedule.push({ t, h });
        };
        for (const item of items) {
            for (let run = 0; run < item.run; run++) {
                if (item.kind === 'stack') {
                    // A stack of babies whose catches coincide at every net, so
                    // one hold of the net bounces them all together: launch the
                    // high/middle/low windows with offsets equal to their
                    // first-fall differences — or a same-window pair a beat
                    // apart, which a single hold catches too.
                    let members;
                    if (item.size === 3) {
                        members = [
                            { h: 2, dt: 0 },
                            { h: 1, dt: leg0For(game, 2) - leg0For(game, 1) },
                            { h: 0, dt: leg0For(game, 1) - leg0For(game, 0) }
                        ];
                    } else if (nextRandom(game) < .5) {
                        members = [{ h: 1, dt: 0 }, { h: 1, dt: .3 }];
                    } else {
                        const hi = nextRandom(game) < .5 ? 2 : 1;
                        members = [{ h: hi, dt: 0 }, { h: 0, dt: leg0For(game, hi) - leg0For(game, 0) }];
                    }
                    let fresh = true;
                    for (const m of members) {
                        if (!fresh) t += m.dt;
                        fresh = false;
                        emit(m.h);
                    }
                    t += game.legMs[1] + game.gap * (1.05 + nextRandom(game) * .2 * fade);
                    prevH = members[members.length - 1].h;
                    opening = false;
                    continue;
                }
                // Opening baby is always middle (readable start). After that every
                // wave — zig-zag included — draws from heightFor; the chase step
                // below compensates leg0 so mixed heights stay gap-legal.
                const h = opening ? 1 : heightFor(game);
                opening = false;
                let step;
                if (item.kind === 'chase') {
                    // Wave 4 sits tight on the bounce so the net must reverse often
                    // (the 1,2,1,2,3… swing). Earlier waves keep a little slack.
                    // leg0(prev)−leg0(h) keeps the first catch of the new baby a
                    // full bounce after the previous one's second catch even when
                    // the two left different windows.
                    const tight = game.zigzag ? 1.0 : 1.05;
                    step = game.legMs[1] + game.gap * (tight + nextRandom(game) * .15 * fade)
                        + leg0For(game, prevH) - leg0For(game, h);
                } else if (item.kind === 'stride') {
                    step = game.legMs[1] + game.legMs[2] + game.gap * (1.1 + nextRandom(game) * .2 * fade)
                        + leg0For(game, prevH) - leg0For(game, h);
                } else {
                    step = flightFor(game, prevH) + game.gap * (1.2 + nextRandom(game) * (game.wave === 1 ? 1.2 : .5) * fade);
                }
                emit(h);
                t += step;
                prevH = h;
            }
        }
        game.schedule = schedule;
        game.nextIndex = 0;
        game.waveEnd = schedule[schedule.length - 1].t + flightFor(game, schedule[schedule.length - 1].h);
    }

    function pointFor(baby, now) {
        const { leg, start, departed = start, legMs } = baby;
        const duration = start + legMs[leg] - departed;
        const t = Math.max(0, Math.min(1, (now - departed) / duration));
        const from = leg === 0 ? { x: POSITIONS[0].x, y: baby.launchY ?? POSITIONS[0].y } : POSITIONS[leg];
        const to = POSITIONS[leg + 1];
        return {
            x: from.x + (to.x - from.x) * t,
            y: from.y + (to.y - from.y) * t - HEIGHTS[leg] * 4 * t * (1 - t)
        };
    }

    // Everything that is due at `game.time`, exactly. Every timestamp it writes
    // (a baby leaving the net, a splat, the next wave's first launch) is derived
    // from the event's own time and never from "the time of the frame that
    // happened to notice" - see step().
    function settle(game, events) {
        game.effects = game.effects.filter(effect => game.time - effect.at < .56);
        while (game.nextIndex < game.schedule.length && game.time >= game.schedule[game.nextIndex].t) {
            const launch = game.schedule[game.nextIndex];
            game.launches.push(launch.t);
            game.babies.push({
                leg: 0, start: launch.t, born: launch.t, launchY: LAUNCH_YS[launch.h],
                legMs: [leg0For(game, launch.h), game.legMs[1], game.legMs[2], game.legMs[3]]
            });
            game.nextIndex++;
            game.launched++;
            events.push('jump');
        }
        for (const baby of game.babies) {
            const landing = baby.start + baby.legMs[baby.leg];
            if (game.time < landing) continue;
            const expires = landing + CATCH_GRACE;
            const inPosition = baby.leg === game.lane && game.laneSince <= expires;
            if (baby.leg === 3) {
                game.saved++;
                baby.done = true;
                events.push('save');
            } else if (!inPosition) {
                if (game.time < expires) continue;
                game.chances--;
                baby.done = true;
                game.effects.push({ kind: 'miss', lane: baby.leg, at: expires });
                // Race clock: future launches and wave-end slip, so this pilot
                // reaches "cleared wave 5" later than someone who caught clean.
                delaySchedule(game, missPenalty(game));
                events.push('miss');
                if (!game.chances) {
                    game.phase = 'over';
                    events.push('over');
                    break;
                }
            } else {
                // The baby leaves the net the moment BOTH are there: when it landed,
                // or - for a late catch - when the net arrived. Not "whenever the
                // frame ran": that made the same game differ with the frame rate.
                const left = Math.max(landing, game.laneSince);
                game.effects.push({ kind: 'bounce', lane: baby.leg, at: left });
                // A late bounce leaves the net smoothly while keeping the next catch on schedule.
                baby.start = landing;
                baby.departed = left;
                baby.leg++;
                events.push('bounce');
            }
        }
        game.babies = game.babies.filter(baby => !baby.done);
        if (game.phase !== 'playing') return;
        if (game.time >= game.waveEnd && !game.babies.length) {
            // Clearing WIN_WAVE ends the rescue as a win (first to finish in multiplayer).
            if (game.wave >= WIN_WAVE) {
                game.phase = 'won';
                events.push('won');
                return;
            }
            game.wave++;
            game.quota = quotaFor(game.wave);
            game.launched = 0;
            planWave(game);
            events.push('wave');
        }
    }

    // The next moment after `game.time` at which anything happens, or `limit`.
    function nextDue(game, limit) {
        let due = limit;
        const launch = game.schedule[game.nextIndex];
        if (launch && launch.t > game.time && launch.t < due) due = launch.t;
        for (const baby of game.babies) {
            const landing = baby.start + baby.legMs[baby.leg];
            if (landing > game.time) { if (landing < due) due = landing; }
            else if (landing + CATCH_GRACE > game.time && landing + CATCH_GRACE < due) due = landing + CATCH_GRACE;
        }
        if (game.waveEnd > game.time && game.waveEnd < due) due = game.waveEnd;
        return due;
    }

    // Advance the world by dt. The result does NOT depend on how dt is sliced:
    // the step walks event to event (launches, landings, the end of a catch
    // window, the end of a wave) and settles each at its own exact time, so a
    // host stepping at 60fps, a phone at 30fps and a spectator fast-forwarding a
    // whole second in one call all draw the baby in the same place. The one input
    // that can differ is move(): it takes effect at the world's current time, so
    // callers that must agree need to step to the same moment before moving.
    function step(game, dt) {
        const events = [];
        if (game.phase !== 'playing') return events;
        const end = game.time + dt;
        settle(game, events);                    // a net that has just arrived
        for (let guard = 0; guard < 256 && game.phase === 'playing' && game.time < end; guard++) {
            game.time = nextDue(game, end);
            settle(game, events);
        }
        return events;
    }

    function clone(value) {
        if (Array.isArray(value)) return value.map(clone);
        if (value && typeof value === 'object') {
            const copy = {};
            for (const key of Object.keys(value)) copy[key] = clone(value[key]);
            return copy;
        }
        return value;
    }

    // What crosses the network. `launches` is a log nothing reads and it grows
    // for the whole game (it was most of a late-wave publish), and launches that
    // have already happened are history: send only what is still to come. A
    // game rebuilt with unwire() steps exactly like the original.
    function wire(game) {
        const copy = {};
        for (const key of Object.keys(game)) if (key !== 'launches') copy[key] = game[key];
        copy.schedule = game.schedule.slice(game.nextIndex);
        copy.nextIndex = 0;
        // Empty, not absent: a page still running yesterday's cached script does
        // `game.launches.push(...)` in its own step() and would throw on undefined,
        // freezing its render loop, until its HTML expires.
        copy.launches = [];
        return copy;
    }

    // An independent, steppable game from a wire() copy (or any game).
    function unwire(data) {
        const game = clone(data);
        game.launches = [];
        return game;
    }

    return { create, move, step, pointFor, planWave, wire, unwire, clone, quotaFor, paceFor, gapFor, heightMixFor, heightFor, missPenalty, delaySchedule, WIDTH, HEIGHT, NET, POSITIONS, DURATIONS, CATCH_GRACE, HEIGHTS, LAUNCH_YS, HEIGHT_FACTORS, flightFor, WIN_WAVE, MIN_GAP, MISS_PENALTY_MIN };
})();
if (typeof module !== 'undefined') module.exports = BouncingBabies;
