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
    // Babies jump from one of three tower windows. A higher window means a
    // longer first fall (more time to get the net ready); a lower one means
    // the baby is on you sooner. LAUNCH_YS lines up with the tower's window
    // bands in the renderer.
    const HEIGHT_FACTORS = [.85, 1, 1.22];   // low, middle, high — first-leg length
    const LAUNCH_YS = [96, 73, 50];

    function create(seed = Math.floor(Math.random() * 2 ** 32)) {
        const game = {
            seed, time: 0, lane: 0, laneSince: 0, saved: 0, chances: 5, wave: 1, quota: 9,
            launched: 0, nextIndex: 0, launches: [], schedule: [], babies: [], effects: [], phase: 'playing',
            pace: 1, legMs: DURATIONS.slice(), flight: 0, gap: 0, catchOffsets: [], waveEnd: Infinity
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
        return Math.max(.8, 1.06 - (wave - 1) * .065);
    }

    function gapFor(wave) {
        // Wave 5 is the first full-intensity wave after the wave-4 breather —
        // give it one gentler step before the true floor.
        if (wave === 5) return .55;
        return Math.max(MIN_GAP, .78 - (wave - 1) * .095);
    }

    // Exact launch composition per wave: chases, strides, stacks (2-3 babies
    // that bounce from the same hold) and serial breathers. The ramp is
    // deliberate: wave 1 is a short gentle introduction, wave 2 introduces
    // the first chases, wave 3 adds a stacked pair, and from wave 5 the
    // stacks absorb the quota growth — more babies airborne at once, at the
    // same fall speed, is the late-game challenge. Triples appear from wave 5.
    function compositionFor(wave, quota) {
        if (wave <= 1) return { chases: 0, strides: 0, stacks: 0, chain: 0 };
        if (wave === 2) return { chases: 3, strides: 2, stacks: 0, chain: 2 };
        if (wave === 3) return { chases: 5, strides: 2, stacks: 1, chain: 3 };
        return {
            chases: 0, strides: 3,
            stacks: Math.min(4, 2 + Math.floor((wave - 5) / 2)), chain: 4
        };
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

    // Which window the next baby jumps from. Early waves stick to the middle
    // window; later waves mix in low windows (the baby arrives sooner — real
    // pressure) and high ones (a longer, lulling fall). Breather waves favour
    // the high, gentle windows.
    function heightFor(game) {
        if (game.breather) return nextRandom(game) < .35 ? 2 : 1;
        if (game.wave <= 1) return 1;
        const low = Math.min(.4, (game.wave - 1) * .13);
        const high = game.wave >= 3 ? Math.min(.18, (game.wave - 2) * .05) : 0;
        const roll = nextRandom(game);
        return roll < low ? 0 : roll < low + high ? 2 : 1;
    }

    // Plan the whole wave up front: a seeded sequence of launch times and
    // window heights whose difficulty comes from the rhythm, not just raw
    // speed. Wave 1 is pure serial (one slow baby at a time, middle window).
    // Later waves have an exact composition — a guaranteed share of:
    //   chase  — a new baby launches while the last one is mid-flight, so the
    //            net ping-pongs back and forth without a rest,
    //   stride — a relaxed chase with one beat to spare,
    //   serial — a breather: nothing until the previous baby is safe.
    // Chases are grouped into runs (shorter on early waves, longer later) and
    // the whole arrangement is shuffled, so every wave has its share of
    // tension but a different shape. Flight gets faster, catch gaps get
    // tighter, and the window mix spreads with each wave — but every schedule
    // still leaves a full beat between catches in different lanes. Every
    // fourth wave is a BREATHER: slower flight, wider gaps, fewer chases, and
    // high gentle windows — a rest bite before the climb resumes.
    function planWave(game) {
        game.breather = game.wave % 4 === 0;
        // Breathers ease off the climb but still scale a little with the wave,
        // so each breather is a touch busier than the one four waves back.
        game.pace = game.breather ? Math.max(.88, .95 - (game.wave - 4) * .012) : paceFor(game.wave);
        game.legMs = DURATIONS.map(d => d * game.pace);
        game.flight = game.legMs.reduce((sum, d) => sum + d, 0);
        game.catchOffsets = [game.legMs[0], game.legMs[0] + game.legMs[1], game.legMs[0] + game.legMs[1] + game.legMs[2]];
        game.gap = game.breather ? Math.max(.5, .6 - (game.wave - 4) * .015) : gapFor(game.wave);
        const mix = game.breather
            ? { chases: 2, strides: 2, stacks: 0, chain: 2 }
            : compositionFor(game.wave, game.quota);
        let { chases, strides, stacks, chain } = mix;
        // Stack sizes first, so the RNG stream stays deterministic. A stack is
        // a pair or (from wave 5) a triple of babies that bounce together.
        const stackSizes = [];
        for (let i = 0; i < stacks; i++) stackSizes.push(game.wave >= 5 && nextRandom(game) < .3 ? 3 : 2);
        const stackLaunches = stackSizes.reduce((a, b) => a + b, 0);
        // The chases absorb whatever launches the stacks didn't use.
        if (game.wave >= 4 && !game.breather) chases = Math.max(3, game.quota - 6 - stackLaunches);
        const serials = game.quota - chases - strides - stackLaunches;
        // Early waves breathe (jitter keeps the rhythm organic); by wave 12
        // the rhythm is exact. Breather waves keep more of the organic
        // jitter, but each breather settles a little closer to a set rhythm
        // than the one before.
        const fade = game.breather
            ? Math.max(.4, 1 - (game.wave - 4) * .1)
            : Math.max(0, 1.1 - game.wave * .12);
        const items = [];
        let left = chases;
        while (left > 0) {
            const run = Math.min(left, 1 + Math.floor(nextRandom(game) * chain));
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
        // Every wave closes with a serial breather — the last baby flies
        // home alone — and the wave's length then compares wave to wave.
        if (game.wave > 1) {
            const first = items.findIndex(item => item.kind === 'serial');
            if (first >= 0 && first !== items.length - 1) [items[items.length - 1], items[first]] = [items[first], items[items.length - 1]];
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
                const h = opening ? 1 : heightFor(game);
                opening = false;
                let step;
                if (item.kind === 'chase') step = game.legMs[1] + game.gap * (1.05 + nextRandom(game) * .2 * fade)
                    + leg0For(game, prevH) - leg0For(game, h);
                else if (item.kind === 'stride') step = game.legMs[1] + game.legMs[2] + game.gap * (1.1 + nextRandom(game) * .2 * fade)
                    + leg0For(game, prevH) - leg0For(game, h);
                else step = flightFor(game, prevH) + game.gap * (1.2 + nextRandom(game) * (game.wave === 1 ? 1.2 : .5) * fade);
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
            game.wave++;
            game.quota = 11 + Math.min(12, game.wave);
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

    return { create, move, step, pointFor, planWave, wire, unwire, clone, WIDTH, HEIGHT, NET, POSITIONS, DURATIONS, CATCH_GRACE, HEIGHTS, LAUNCH_YS, HEIGHT_FACTORS, flightFor };
})();
if (typeof module !== 'undefined') module.exports = BouncingBabies;
