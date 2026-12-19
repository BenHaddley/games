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
    // No two babies ever reach a net position at the same instant: each gets its own
    // bounce and its own flight. Short enough that one hold of the net still takes a stack.
    const STAGGER = .16;
    // Crossing from one end to the other takes two presses, so it gets more time.
    const TWO_LANES = .75;
    const needed = (game, from, to) => Math.abs(from - to) === 2 ? Math.max(game.gap, TWO_LANES)
        : from === to ? STAGGER - 1e-6 : game.gap;
    // The zig-zag's babies hang longer: its difficulty is the pattern, not the speed.
    const ZIGZAG_PACE = 1.21;
    // The finale's one high pair: just slow enough, with a top window's bounce, to swing under both.
    const PAIR_PACE = .96;
    // Five waves, then the rescue is won. Wave 4 is the back-and-forth
    // (zig-zag) exam; clearing wave 5 ends the game for that pilot.
    const WIN_WAVE = 5;
    // A miss costs more than a chance: the rest of this wave's schedule (and
    // the wave-end clock) is pushed back, so a clean run beats a sloppy one to
    // "cleared wave 5". In multiplayer the first pilot to win ends the round.
    const MISS_PENALTY_MIN = 1.35;
    // Babies jump from one of four tower windows. A higher window means a
    // longer first fall (more time to get the net ready); a lower one means
    // the baby is on you sooner. Factors are deliberately wide so the windows
    // *read* as different pressures, not a subtle timing nudge. The order here is
    // low, middle, high, and then the ground-floor window; the renderer draws
    // its windows at these heights.
    const HEIGHT_FACTORS = [.74, 1, 1.34, .6];   // first-leg length
    const LAUNCH_YS = [112, 72, 46, 148];        // px from top
    // A longer drop bounces higher, and a higher bounce takes longer: the same gravity
    // means the time goes with the square root of the height.
    // Spread wider than the drop heights alone would give, so it can be seen at a glance.
    const BOUNCE_LIFT = [.65, 1, 1.45, .5];
    // The exception is the zig-zag wave, where everyone bounces to the same beat.
    const liftFor = (game, h) => game.zigzag ? 1 : BOUNCE_LIFT[h];

    function quotaFor(wave) {
        // Short campaign: climb in size quickly across the five waves.
        if (wave <= 1) return 7;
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
        // wave 5 — stacks + chases, no let-up, and one high pair to zig-zag under half way
        return { chases: Math.max(4, quota - 10), strides: 2, stacks: 2, chain: 4 };
    }

    // A catch at one net position and a catch at a different one can never be
    // closer than `gap` — one net cannot be in two places at once. Catches in the
    // SAME lane may be close (one hold takes both) but never closer than STAGGER.
    // Each launch carries its own window height, so its own first-leg length
    // and therefore its own catch times.
    function conflictAt(game, candidate, height, schedule, zig) {
        const mine = offsetsFor(game, height, zig);
        for (const launch of schedule) {
            const theirs = offsetsFor(game, launch.h, launch.z);
            for (let i = 0; i < 3; i++) {
                for (let j = 0; j < 3; j++) {
                    const apart = Math.abs(candidate + mine[i] - launch.t - theirs[j]);
                    if (apart < needed(game, i, j)) return true;
                }
            }
        }
        return false;
    }

    // `zig` marks the finale's high pair: a little slower than the wave around them,
    // bouncing as high as their window says.
    function leg0For(game, h, zig) {
        return DURATIONS[0] * (zig ? PAIR_PACE : game.pace) * HEIGHT_FACTORS[h];
    }

    function legsFor(game, h, zig) {
        const k = Math.sqrt(liftFor(game, h));
        const later = leg => (zig ? DURATIONS[leg] * PAIR_PACE : game.legMs[leg]) * k;
        return [leg0For(game, h, zig), later(1), later(2), later(3)];
    }

    function flightFor(game, h, zig) {
        return legsFor(game, h, zig).reduce((sum, leg) => sum + leg, 0);
    }

    // When a baby from window h reaches each net position, counted from its launch.
    function offsetsFor(game, h, zig) {
        const [l0, l1, l2] = legsFor(game, h, zig);
        return [l0, l0 + l1, l0 + l1 + l2];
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
    // A delayed baby must not land where it clashes with one still in the air (the net
    // cannot be in two places), so it waits a little longer if it has to.
    function delaySchedule(game, dt) {
        if (!(dt > 0)) return;
        const due = [];                                  // catches that are already fixed
        for (const baby of game.babies) {
            if (baby.done) continue;
            let at = baby.start + baby.legMs[baby.leg];
            for (let lane = baby.leg; lane < 3; lane++) {
                due.push({ lane, at });
                at += baby.legMs[lane + 1];
            }
        }
        let shift = dt;
        for (let i = game.nextIndex; i < game.schedule.length; i++) {
            const launch = game.schedule[i];
            const offsets = offsetsFor(game, launch.h, launch.z);
            const clashes = t => offsets.some((offset, lane) => due.some(other =>
                Math.abs(t + offset - other.at) < needed(game, lane, other.lane)));
            while (clashes(launch.t + shift)) shift += .05;
            launch.t += shift;                           // later launches keep their rhythm
            offsets.forEach((offset, lane) => due.push({ lane, at: launch.t + offset }));
        }
        game.waveEnd += shift;
        game.penalty = (game.penalty || 0) + shift;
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
        if (roll < lowP) return roll < lowP * .45 ? 3 : 0;   // downstairs: ground floor or first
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
    // Wave 4 is the ZIG-ZAG exam: chases of three babies, so the net swings
    // 1,2,1,3,2,1,3,2,3 and then rests. Wave 5 is the finale; clearing it wins the rescue. No breather
    // waves in a five-wave campaign — every wave is part of the climb.
    function planWave(game) {
        game.breather = false;
        game.zigzag = game.wave === 4;
        // Wave 4's hardness is the PATTERN (back-and-forth), not raw speed. A chase
        // only interleaves when leg 2 is long enough to take the next baby's first
        // catch and still leave time to cross both lanes (legMs[2] ≥ gap + TWO_LANES).
        game.pace = game.zigzag ? ZIGZAG_PACE : paceFor(game.wave);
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
        const finaleZig = game.wave >= 5 ? 2 : 0;
        if (finaleZig) chases = Math.max(chases, game.quota - 8 - stackLaunches);
        const serials = Math.max(0, game.quota - chases - strides - stackLaunches - finaleZig);
        // Early waves keep a little organic jitter; by the finale the rhythm is exact.
        const fade = Math.max(0, 1.05 - game.wave * .18);
        const items = [];
        if (game.zigzag) {
            // Zig-zags of three babies with a breather between: chase, chase, rest.
            // Do NOT shuffle, or the pattern breaks into disconnected scraps.
            for (let left = game.quota; left > 0; left -= 3) {
                if (left > 1) items.push({ kind: 'chase', run: Math.min(2, left - 1) });
                items.push({ kind: 'serial', run: 1 });
            }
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
            if (finaleZig) {
                // half way by babies, not by items: a run or a stack is several
                let before = 0, at = 0;
                for (; at < items.length && before < (game.quota - finaleZig) / 2; at++) before += items[at].size || items[at].run;
                items.splice(at, 0, { kind: 'zig', run: 1 });
            }
        }
        const schedule = [];
        let latest = 0;
        const emit = (h, at, zig) => {
            let t = Math.max(at, latest + .05);
            while (conflictAt(game, t, h, schedule, zig)) t += .05;
            schedule.push(zig ? { t, h, z: true } : { t, h });
            latest = t;
            return t;
        };
        // Where the NEXT baby launches depends on which window it uses, so each baby
        // leaves behind a rule that is asked once that window is known. Timing the next
        // one's first catch off this one's bounces is what makes the net zig-zag.
        let after = () => game.time + FIRST_DELAY;
        const follow = (t, h, catchNo, pause, zig) => {
            const landed = t + offsetsFor(game, h, zig)[catchNo];
            return next => landed + pause - leg0For(game, next, zig);
        };
        // when the air is empty again
        const allDown = () => Math.max(game.time, ...schedule.map(l => l.t + flightFor(game, l.h, l.z)));
        let opening = true;
        for (const item of items) {
            if (item.kind === 'zig') {
                // Two from the top window into clear air. The second is caught for the first
                // time while the first is still on its way: left, middle, left, right, middle, right.
                const top = 2;
                const t = emit(top, allDown() + game.gap - leg0For(game, top, true) / 2, true);
                emit(top, follow(t, top, 1, game.gap * 1.06, true)(top), true);
                const clear = allDown() + game.gap;
                after = () => clear;
                opening = false;
                continue;
            }
            for (let run = 0; run < item.run; run++) {
                if (item.kind === 'stack') {
                    // A stack: babies landing one right after another at every
                    // net, so one hold takes them all - boing, boing, boing.
                    let members;
                    if (item.size === 3) {
                        const h = nextRandom(game) < .5 ? 2 : 1;       // a hop-skip-jump of three
                        members = [{ h, dt: 0 }, { h, dt: STAGGER }, { h, dt: STAGGER }];
                    } else if (nextRandom(game) < .5) {
                        const h = heightFor(game);
                        members = [{ h, dt: 0 }, { h, dt: .24 }];
                    } else {
                        // two windows at once: the middle one lands first, then the higher
                        // bouncer drifts a little further behind at every net
                        members = [{ h: 2, dt: 0 }, { h: 1, dt: leg0For(game, 2) - leg0For(game, 1) - STAGGER }];
                    }
                    let t = after(members[0].h);
                    for (const member of members) t = emit(member.h, t + member.dt);
                    after = follow(t, members[members.length - 1].h, 1, game.gap * (1.05 + nextRandom(game) * .2 * fade));
                    opening = false;
                    continue;
                }
                // Opening baby is always middle (readable start). After that every
                // wave — zig-zag included — draws from heightFor.
                const h = opening ? 1 : heightFor(game);
                opening = false;
                const t = emit(h, after(h));
                if (item.kind === 'chase') {
                    // the next baby's first catch falls just after this one's second
                    const tight = game.zigzag ? 1.1 : 1.05;
                    after = follow(t, h, 1, game.gap * (tight + nextRandom(game) * .15 * fade));
                } else if (item.kind === 'stride') {
                    after = follow(t, h, 2, game.gap * (1.1 + nextRandom(game) * .2 * fade));
                } else {
                    const pause = game.gap * (game.wave === 1
                        ? .15 + nextRandom(game) * .35          // the opener keeps moving
                        : .4 + nextRandom(game) * .5 * fade);
                    const clear = t + flightFor(game, h) + pause;
                    after = () => clear;
                }
            }
        }
        game.schedule = schedule;
        game.nextIndex = 0;
        game.waveEnd = Math.max(...schedule.map(launch => launch.t + flightFor(game, launch.h, launch.z)));
    }

    function pointFor(baby, now) {
        const { leg, start, departed = start, legMs } = baby;
        const duration = start + legMs[leg] - departed;
        const t = Math.max(0, Math.min(1, (now - departed) / duration));
        const from = leg === 0 ? { x: POSITIONS[0].x, y: baby.launchY ?? POSITIONS[0].y } : POSITIONS[leg];
        const to = POSITIONS[leg + 1];
        return {
            x: from.x + (to.x - from.x) * t,
            y: from.y + (to.y - from.y) * t - HEIGHTS[leg] * (leg ? baby.lift ?? 1 : 1) * 4 * t * (1 - t)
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
                legMs: legsFor(game, launch.h, launch.z), lift: liftFor(game, launch.h)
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
                let left = Math.max(landing, game.laneSince);
                // A net that arrives late under two babies still sends them off one at a time.
                for (const other of game.effects) {
                    if (other.kind === 'bounce' && other.lane === baby.leg && left < other.at + STAGGER / 2) left = other.at + STAGGER / 2;
                }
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

    // A flawless player with a person's hands: it turns to the next catch a beat AFTER the one in
    // front of it, and presses one lane at a time. The demo's first bot plays this way, and the
    // tests use it to show that every wave can be done. `hands` is its memory, {} to start.
    const HANDS = { react: .35, press: .2 };
    function autoplay(game, hands) {
        const due = baby => baby.start + baby.legMs[baby.leg];
        const next = game.babies.filter(b => b.leg < 3 && due(b) > game.time).sort((a, b) => due(a) - due(b))[0];
        if (next) {
            const key = next.born + '|' + next.leg;
            if (hands.key !== key) Object.assign(hands, { key, to: next.leg, at: game.time + HANDS.react });
        }
        if (hands.at !== undefined && game.time >= hands.at) hands.goal = hands.to;
        if (hands.goal === undefined || hands.goal === game.lane) return;
        if (game.time - (hands.pressed ?? -9) < HANDS.press) return;
        if (move(game, game.lane + Math.sign(hands.goal - game.lane))) hands.pressed = game.time;
    }

    return { create, move, step, autoplay, HANDS, pointFor, planWave, wire, unwire, clone, quotaFor, paceFor, gapFor, heightMixFor, heightFor, missPenalty, delaySchedule, WIDTH, HEIGHT, NET, POSITIONS, DURATIONS, CATCH_GRACE, HEIGHTS, LAUNCH_YS, HEIGHT_FACTORS, BOUNCE_LIFT, TWO_LANES, offsetsFor, flightFor, WIN_WAVE, MIN_GAP, STAGGER, MISS_PENALTY_MIN };
})();
if (typeof module !== 'undefined') module.exports = BouncingBabies;
