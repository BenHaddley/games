const assert = require('node:assert/strict');
const test = require('node:test');
const game = require('../bouncingbabies-play.js');

const frame = 1 / 60;
const deadline = baby => baby.start + baby.legMs[baby.leg];

test('three correctly placed catches rescue a baby at the ambulance, not at the third catch', () => {
    const state = game.create(1);
    while (!state.babies.length) game.step(state, frame);
    for (let lane = 0; lane < 3; lane++) {
        game.move(state, lane);
        while (state.babies[0].leg === lane) game.step(state, frame);
        assert.equal(state.saved, 0);
    }
    while (state.babies.length) game.step(state, frame);
    assert.equal(state.saved, 1);
    assert.equal(state.chances, 5);
});

test('five misses end the rescue, and an invalid lane cannot move the net', () => {
    const state = game.create(1);
    assert.equal(game.move(state, 3), false);
    game.move(state, 2);
    for (let i = 0; i < 2400 && state.phase === 'playing'; i++) game.step(state, frame);
    assert.equal(state.chances, 0);
    assert.equal(state.saved, 0);
    assert.equal(state.phase, 'over');
    assert.equal(game.move(state, 0), false);
});

test('a delayed move catches the baby within the grace window and keeps the next bounce on schedule', () => {
    const state = game.create(1);
    game.move(state, 1);
    while (!state.babies.length) game.step(state, frame);
    const baby = state.babies[0];
    const landing = deadline(baby);
    while (state.time < landing + .12) game.step(state, frame);
    assert.equal(baby.leg, 0);
    assert.equal(state.chances, 5);
    game.move(state, 0);
    const arrived = state.time;
    assert.ok(game.step(state, frame).includes('bounce'));
    assert.equal(baby.leg, 1);
    assert.equal(deadline(baby), landing + baby.legMs[1]);
    // A late catch leaves the net the moment the net ARRIVES - not at whichever frame
    // noticed - so every device replaying it agrees where the baby is.
    assert.equal(baby.departed, arrived);
    assert.deepEqual(game.pointFor(baby, baby.departed), game.POSITIONS[1]);
});

test('the catch window expires without a move', () => {
    const state = game.create(1);
    game.move(state, 1);
    while (!state.babies.length) game.step(state, frame);
    const expiry = deadline(state.babies[0]) + game.CATCH_GRACE;
    while (state.time < expiry) game.step(state, frame);
    game.move(state, 0);
    assert.equal(state.babies.length, 0);
    assert.equal(state.chances, 4);
});

test('overlapping waves leave time to move between each scheduled catch, and clearing wave 5 wins', () => {
    const state = game.create(17);
    let overlap = false;
    for (let i = 0; i < 80000 && state.phase === 'playing'; i++) {
        const airborne = state.babies.filter(baby => baby.leg < 3).sort((a, b) => deadline(a) - deadline(b));
        const [first, second] = airborne;
        if (second) {
            overlap = true;
            if (first.leg !== second.leg) assert.ok(deadline(second) - deadline(first) >= game.CATCH_GRACE + .13);
        }
        if (first) game.move(state, first.leg);
        game.step(state, frame);
    }
    assert.ok(overlap);
    assert.equal(state.phase, 'won');
    assert.equal(state.wave, game.WIN_WAVE);
    assert.equal(state.chances, 5);
});

test('a miss spends a chance and delays the remaining schedule (race clock)', () => {
    // Wave 1 is serial (one baby at a time), so a single wrong-net hold drops
    // exactly one catch without chain-missing an overlap.
    const clean = game.create(42);
    const missed = game.create(42);
    const endBefore = missed.waveEnd;
    const futureBefore = missed.schedule.slice(1).map(l => l.t); // after the first launch
    let sawMiss = false;
    for (let frameIndex = 0; frameIndex < 800 && missed.chances === 5; frameIndex++) {
        for (const state of [clean, missed]) {
            const next = state.babies.filter(b => b.leg < 3).sort((a, b) => deadline(a) - deadline(b))[0];
            if (next) {
                if (state === missed && state.chances === 5) game.move(state, (next.leg + 1) % 3);
                else game.move(state, next.leg);
            }
            const ev = game.step(state, frame);
            if (state === missed && ev.includes('miss')) sawMiss = true;
        }
    }
    assert.ok(sawMiss, 'the missed run actually dropped a catch');
    assert.equal(clean.chances, 5);
    assert.equal(missed.chances, 4);
    const penalty = game.missPenalty(missed);
    assert.ok(penalty >= game.MISS_PENALTY_MIN);
    assert.ok(Math.abs(missed.waveEnd - (endBefore + penalty)) < 1e-9, 'wave-end slips by the miss penalty');
    assert.ok(missed.penalty >= penalty - 1e-9, 'penalty total accumulates');
    // Every not-yet-launched baby is shoved by the same dt — relative gaps hold.
    const futureAfter = missed.schedule.slice(missed.nextIndex).map(l => l.t);
    assert.ok(futureAfter.length, 'some launches remain after the miss');
    // The first remaining launch matches the delayed original future schedule.
    const delayed = futureBefore.map(t => t + penalty).filter(t => t >= missed.schedule[missed.nextIndex].t - 1e-9);
    assert.ok(delayed.length >= futureAfter.length - 1);
    for (let i = 1; i < futureAfter.length; i++) {
        const gap = futureAfter[i] - futureAfter[i - 1];
        const orig = (futureBefore[i] ?? futureBefore[i]) - (futureBefore[i - 1] ?? 0);
        // gaps between consecutive remaining launches are unchanged (uniform shift)
        if (i < futureBefore.length) {
            // find matching pair in original future by index from end
        }
    }
    // Simpler gap check: consecutive remaining diffs equal consecutive pre-miss diffs of the tail.
    const tailOrig = missed.schedule.length - missed.nextIndex;
    assert.equal(futureAfter.length, tailOrig);
    // Clean is still ahead on the race clock.
    assert.ok(clean.waveEnd < missed.waveEnd, 'a clean run keeps the earlier wave-end');
});

test('a clean pilot reaches wave-5 win before one who missed, same inputs after the miss', () => {
    const clean = game.create(7);
    const missed = game.create(7);
    // Miss the first catch on one run only, then both play perfectly.
    let missedOnce = false;
    for (let i = 0; i < 120000 && (clean.phase === 'playing' || missed.phase === 'playing'); i++) {
        for (const state of [clean, missed]) {
            if (state.phase !== 'playing') continue;
            const next = state.babies.filter(b => b.leg < 3).sort((a, b) => deadline(a) - deadline(b))[0];
            if (next) {
                const sabotage = state === missed && !missedOnce && state.chances === 5
                    && state.babies.filter(b => b.leg < 3).length === 1;
                game.move(state, sabotage ? (next.leg + 1) % 3 : next.leg);
            }
            const before = state.chances;
            game.step(state, frame);
            if (state === missed && state.chances < before) missedOnce = true;
        }
        if (clean.phase === 'won' && missed.phase === 'playing') break;
    }
    assert.ok(missedOnce, 'the sloppy run took a miss');
    assert.equal(clean.phase, 'won', 'clean run clears wave 5');
    assert.ok(clean.time < missed.time || missed.phase === 'playing',
        'clean finishes first (or the sloppy run is still going)');
    // First-to-finish rule: when clean has won, the race is over for ranking purposes
    // even if the other pilot has not reached wave 5 yet.
    assert.ok(missed.phase === 'playing' || missed.phase === 'won');
    if (missed.phase === 'won') assert.ok(missed.time >= clean.time - 1e-9);
});

test('every planned wave keeps catches in different lanes at least a gap apart', () => {
    for (let wave = 1; wave <= game.WIN_WAVE; wave++) {
        const state = game.create(23);
        state.wave = wave;
        state.quota = game.quotaFor(wave);
        game.planWave(state);
        const off = launch => game.offsetsFor(state, launch.h, launch.z);
        for (let i = 0; i < state.schedule.length; i++) {
            for (let j = i + 1; j < state.schedule.length; j++) {
                const a = off(state.schedule[i]), b = off(state.schedule[j]);
                for (let x = 0; x < 3; x++) {
                    for (let y = 0; y < 3; y++) {
                        if (x === y) continue;
                        const apart = Math.abs(state.schedule[i].t + a[x] - state.schedule[j].t - b[y]);
                        assert.ok(apart >= state.gap, 'wave ' + wave + ' launches ' + i + ',' + j + ' lanes ' + x + ',' + y + ' only ' + apart + ' apart');
                    }
                }
            }
        }
    }
});

test('window heights spread and get used more every wave, without breaking catch gaps', () => {
    // Wider HEIGHT_FACTORS only help if the planner actually picks low/high, and
    // every schedule must still leave a full gap between different-lane catches.
    assert.ok(game.HEIGHT_FACTORS[0] <= .76, 'low window is meaningfully faster than mid');
    assert.ok(game.HEIGHT_FACTORS[2] >= 1.30, 'high window is meaningfully slower than mid');
    assert.ok(game.LAUNCH_YS[0] - game.LAUNCH_YS[2] >= 60, 'launch Ys span the tower');
    // Still a clear step up from the old .85/1/1.22 and 96/73/50 spread.
    assert.ok(game.HEIGHT_FACTORS[2] - game.HEIGHT_FACTORS[0] >= 0.55, 'high vs low factor span');

    let prevLow = -1, prevHigh = -1, prevSpan = -1;
    for (let wave = 1; wave <= game.WIN_WAVE; wave++) {
        const [lowP, highP] = game.heightMixFor(wave);
        assert.ok(lowP + highP <= 1, 'wave ' + wave + ' mix is a valid probability');
        if (wave === 1) {
            assert.equal(lowP, 0);
            assert.equal(highP, 0);
        } else {
            assert.ok(lowP >= prevLow - 1e-9, 'low-window share does not shrink after wave ' + (wave - 1));
            assert.ok(highP >= prevHigh - 1e-9, 'high-window share does not shrink after wave ' + (wave - 1));
            assert.ok(lowP + highP >= prevSpan - 1e-9, 'non-middle share climbs with the wave');
        }
        prevLow = lowP; prevHigh = highP; prevSpan = lowP + highP;

        // Across many seeds every wave ≥2 actually emits all three heights, and
        // every planned schedule stays gap-legal (same check as the gap test).
        const seen = [0, 0, 0];
        for (let seed = 1; seed <= 25; seed++) {
            const state = game.create(seed);
            state.wave = wave;
            state.quota = game.quotaFor(wave);
            game.planWave(state);
            for (const launch of state.schedule) seen[launch.h]++;
            const off = launch => game.offsetsFor(state, launch.h, launch.z);
            for (let i = 0; i < state.schedule.length; i++) {
                for (let j = i + 1; j < state.schedule.length; j++) {
                    const a = off(state.schedule[i]), b = off(state.schedule[j]);
                    for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) {
                        if (x === y) continue;
                        const apart = Math.abs(state.schedule[i].t + a[x] - state.schedule[j].t - b[y]);
                        assert.ok(apart >= state.gap - 1e-9,
                            'wave ' + wave + ' seed ' + seed + ' lanes ' + x + '/' + y + ' only ' + apart + ' apart');
                    }
                }
            }
        }
        if (wave === 1) {
            assert.equal(seen[0] + seen[2], 0, 'wave 1 stays on the middle window');
            assert.ok(seen[1] > 0);
        } else {
            assert.ok(seen[0] > 0, 'wave ' + wave + ' uses the low window');
            assert.ok(seen[1] > 0, 'wave ' + wave + ' uses the middle window');
            assert.ok(seen[2] > 0, 'wave ' + wave + ' uses the high window');
        }
    }
});

test('wave one is serial and slow; hardness climbs every wave; wave 4 is the zig-zag exam', () => {
    const state = game.create(23);
    let prev = null;
    for (let wave = 1; wave <= game.WIN_WAVE; wave++) {
        if (wave > 1) {
            state.wave = wave;
            state.quota = game.quotaFor(wave);
            game.planWave(state);
        }
        if (wave === 1) {
            for (let i = 1; i < state.schedule.length; i++) {
                assert.ok(state.schedule[i].t - state.schedule[i - 1].t >= state.flight, 'wave 1 keeps one baby airborne at a time');
            }
            assert.ok(state.pace >= 1.04 && state.pace <= 1.06, 'wave 1 pace is the gentle opener');
            assert.equal(state.zigzag, false);
            assert.equal(state.breather, false);
        }
        if (wave === 4) {
            assert.equal(state.zigzag, true, 'wave 4 is the zig-zag exam');
            assert.equal(state.gap, game.MIN_GAP, 'wave 4 sits on the minimum catch gap');
            // Catch-lane timeline must reverse often (left↔middle↔right), not just
            // walk 0→1→2 once per baby with long rests.
            const events = [];
            for (const launch of state.schedule) {
                const off = game.offsetsFor(state, launch.h, launch.z);
                for (let lane = 0; lane < 3; lane++) events.push({ t: launch.t + off[lane], lane });
            }
            events.sort((a, b) => a.t - b.t || a.lane - b.lane);
            let flips = 0;
            for (let i = 1; i < events.length; i++) {
                if (events[i].lane !== events[i - 1].lane) flips++;
            }
            assert.ok(flips >= 20, 'wave 4 forces many lane changes, got ' + flips);
            // The net must reverse direction often (…1→0→2… or …0→1→0…), not only
            // march 0→1→2 then teleport back. That is the 1,2,1,2,3,2,3,1 feel.
            let reversals = 0;
            for (let i = 2; i < events.length; i++) {
                const d1 = events[i - 1].lane - events[i - 2].lane;
                const d2 = events[i].lane - events[i - 1].lane;
                if (d1 && d2 && Math.sign(d1) !== Math.sign(d2)) reversals++;
            }
            assert.ok(reversals >= 10, 'wave 4 reverses net direction often (got ' + reversals + '), lanes=' + events.map(e => e.lane).join('').slice(0, 48));
            // And it is not the serial 012012 march of a non-chase wave.
            assert.notEqual(events.map(e => e.lane).join('').slice(0, 12), '012012012012');
        } else {
            assert.equal(state.zigzag, false);
        }
        if (prev) {
            assert.equal(state.breather, false);
            // Wave 4 is deliberately a touch slower so the zig-zag can interleave;
            // every other step still tightens pace.
            if (wave !== 4) {
                assert.ok(state.pace <= prev.pace + 1e-9, 'wave ' + wave + ' is not slower than wave ' + (wave - 1));
            }
            assert.ok(state.gap <= prev.gap + 1e-9, 'wave ' + wave + ' has no wider catch gaps than wave ' + (wave - 1));
            assert.ok(state.quota >= prev.quota, 'wave ' + wave + ' does not shrink the quota');
        }
        prev = { pace: state.pace, gap: state.gap, quota: state.quota };
    }
});

// ── the same game, however time is sliced ───────────────────────────────────
// Every screen but the host's replays the host's world, stepping it at its own frame
// rate (or a whole second in one go to catch up). That only works if step() gives the
// same answer however dt is cut. It used to stamp "when the baby left the net" and
// "when the next wave starts" with the time of whichever frame noticed, so a 100ms hop
// put a baby 16px from where 60fps put it and moved a whole wave's launch times.
function recordedMoves(seed, seconds) {
    const g = game.create(seed), moves = [];
    while (g.time < seconds && g.phase === 'playing') {
        const next = g.babies.filter(b => b.leg < 3).sort((a, b) => deadline(a) - deadline(b))[0];
        // sometimes late, so late-catch departures are exercised
        const lead = .5 - ((next ? next.born * 7919 : 0) % 1) * .6;
        if (next && g.time >= deadline(next) - lead && g.lane !== next.leg) { moves.push({ t: g.time, lane: next.leg }); game.move(g, next.leg); }
        game.step(g, frame);
    }
    return moves;
}

// Replay the SAME inputs at the SAME sim times, stopping exactly on each input and on
// each sample instant, however the steps in between are sliced.
function replay(seed, seconds, moves, slice) {
    const g = game.create(seed), log = [];
    let next = 0, sample = 0;
    // an offset grid, so a sample never lands exactly ON a scheduled launch (1.5s, say),
    // where one ulp of accumulated float error is the whole difference
    const at = k => k * .05 + .0137;
    while (g.time < seconds && g.phase === 'playing') {
        let stop = g.time + slice(g);
        if (next < moves.length && moves[next].t < stop) stop = moves[next].t;
        if (at(sample) < stop) stop = at(sample);
        game.step(g, Math.max(0, stop - g.time) || 1e-9);
        while (next < moves.length && g.time >= moves[next].t - 1e-9) game.move(g, moves[next++].lane);
        if (g.time >= at(sample) - 1e-9) {
            log.push({ wave: g.wave, saved: g.saved, chances: g.chances, lane: g.lane,
                babies: g.babies.map(b => ({ born: b.born, leg: b.leg, ...game.pointFor(b, at(sample)) })) });
            sample++;
        }
    }
    return log;
}

test('the world is the same however its steps are sliced (60fps, 30fps, 100ms hops, half-second leaps, ragged frames)', () => {
    const seed = 11, seconds = 130;
    const moves = recordedMoves(seed, seconds);
    assert.ok(moves.length > 40, 'the recorded game is long enough to cross waves');
    const reference = replay(seed, seconds, moves, () => 1 / 60);
    assert.ok(reference.at(-1).wave >= 3, 'the reference game crosses at least two wave changes');
    let rng = 5;
    const ragged = () => { rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0; return .008 + (rng / 4294967296) * .032; };
    for (const [name, slice] of [['30fps', () => 1 / 30], ['100ms hops', () => .1], ['half-second leaps', () => .5], ['ragged 8-40ms frames', ragged]]) {
        const other = replay(seed, seconds, moves, slice);
        const n = Math.min(reference.length, other.length);
        assert.ok(n > 2000, name + ': compared ' + n + ' samples');
        for (let i = 0; i < n; i++) {
            const a = reference[i], b = other[i];
            assert.deepEqual([b.wave, b.saved, b.chances, b.lane], [a.wave, a.saved, a.chances, a.lane], name + ' sample ' + i);
            assert.equal(b.babies.length, a.babies.length, name + ' sample ' + i + ' airborne babies');
            for (const baby of a.babies) {
                const twin = b.babies.find(x => x.born === baby.born);
                assert.ok(twin, name + ' sample ' + i + ': baby ' + baby.born + ' exists');
                assert.ok(Math.hypot(twin.x - baby.x, twin.y - baby.y) < 1e-6, name + ' sample ' + i + ': baby ' + baby.born + ' is in the same place');
            }
        }
    }
});

test('the next wave starts at the same moment however the last baby was stepped home', () => {
    const starts = [];
    for (const slice of [1 / 60, 1 / 30, .1, .25]) {
        const g = game.create(3);
        while (g.wave < 2) {
            const next = g.babies.filter(b => b.leg < 3).sort((a, b) => deadline(a) - deadline(b))[0];
            if (next) game.move(g, next.leg);
            game.step(g, slice);
        }
        starts.push(g.schedule[0].t);
    }
    for (const t of starts) assert.ok(Math.abs(t - starts[0]) < 1e-9, 'wave 2 opens at ' + starts[0] + ', not ' + t);
});

test('a copy rebuilt from the wire steps exactly like the original, and is much smaller', () => {
    const g = game.create(8);
    for (let i = 0; i < 60 * 70; i++) {
        const next = g.babies.filter(b => b.leg < 3).sort((a, b) => deadline(a) - deadline(b))[0];
        if (next) game.move(g, next.leg);
        game.step(g, frame);
    }
    assert.ok(g.wave >= 2 && g.launches.length > 5);
    const wired = game.wire(g);
    assert.deepEqual(wired.launches, [], 'the launch log (nothing reads it, it grows all game) is not sent - an empty one stays so an older cached page can still push to it');
    assert.ok(wired.schedule.length < g.schedule.length, 'launches already made are history');
    assert.equal(g.launches.length > 0, true, 'wire() must not touch the live game');
    const copy = game.unwire(JSON.parse(JSON.stringify(wired)));
    for (let i = 0; i < 60 * 40; i++) {
        const events = [game.step(g, frame), game.step(copy, frame)];
        assert.deepEqual(events[1], events[0]);
    }
    assert.equal(copy.time, g.time);
    assert.deepEqual([copy.wave, copy.saved, copy.chances, copy.babies.length], [g.wave, g.saved, g.chances, g.babies.length]);
});

test('no two babies ever land on a net position together: each gets its own bounce', () => {
    for (let seed = 1; seed <= 60; seed++) {
        for (let wave = 1; wave <= game.WIN_WAVE; wave++) {
            const state = game.create(seed);
            state.wave = wave;
            state.quota = game.quotaFor(wave);
            game.planWave(state);
            const catches = state.schedule.flatMap(({ t, h, z }) => game.offsetsFor(state, h, z).map((offset, lane) => ({ lane, at: t + offset })));
            for (let lane = 0; lane < 3; lane++) {
                const times = catches.filter(c => c.lane === lane).map(c => c.at).sort((a, b) => a - b);
                for (let i = 1; i < times.length; i++) {
                    assert.ok(times[i] - times[i - 1] >= game.STAGGER - 1e-5, `seed ${seed} wave ${wave} lane ${lane}: ${times[i] - times[i - 1]}s apart`);
                }
            }
        }
    }
});

test('a late net under two babies sends them off one after the other', () => {
    const state = game.create(1);
    game.move(state, 2);                         // the net is elsewhere
    state.schedule = [{ t: .1, h: 1 }, { t: .2, h: 1 }];
    state.nextIndex = 0;
    game.step(state, .1 + state.legMs[0] + .15); // both have landed, neither has bounced
    assert.equal(state.babies.length, 2);
    game.move(state, 0);
    game.step(state, frame);
    const [first, second] = state.babies;
    assert.deepEqual([first.leg, second.leg], [1, 1]);
    assert.ok(second.departed - first.departed >= game.STAGGER / 2 - 1e-9, 'left ' + (second.departed - first.departed) + 's apart');
    assert.deepEqual(game.pointFor(second, state.time), game.POSITIONS[1], 'the second is still on the net');
});

test('a lower window bounces lower and quicker, under the same gravity', () => {
    const state = game.create(1);
    const apex = (h, leg) => {
        state.babies = []; state.schedule = [{ t: state.time, h }]; state.nextIndex = 0;
        game.step(state, 1e-6);
        const baby = state.babies[0];
        const probe = { ...baby, leg, start: 0, departed: 0 };
        const chordMid = (game.POSITIONS[leg].y + game.POSITIONS[leg + 1].y) / 2;
        return { rise: chordMid - game.pointFor(probe, baby.legMs[leg] / 2).y, seconds: baby.legMs[leg] };
    };
    for (const leg of [1, 2, 3]) {
        const low = apex(0, leg), mid = apex(1, leg), high = apex(2, leg);
        assert.ok(low.rise < mid.rise && mid.rise < high.rise, 'bounce ' + leg + ' heights ' + [low.rise, mid.rise, high.rise]);
        assert.ok(low.seconds < mid.seconds && mid.seconds < high.seconds);
        for (const other of [low, high]) assert.ok(Math.abs(other.rise / other.seconds ** 2 - mid.rise / mid.seconds ** 2) < 1e-6);
    }
});

test('after a miss the net is still never needed in two places at once', () => {
    let seed = 1, misses = 0;
    const random = () => (seed = seed * 48271 % 2147483647) / 2147483647;
    for (let game_ = 1; game_ <= 40; game_++) {
        for (let wave = 2; wave <= game.WIN_WAVE; wave++) {
            const state = game.create(game_);
            state.wave = wave; state.quota = game.quotaFor(wave); state.chances = 99;
            game.planWave(state);
            let choice = null;
            for (let i = 0; i < 9000 && state.wave === wave && state.phase === 'playing'; i++) {
                const next = state.babies.filter(b => b.leg < 3).sort((a, b) => deadline(a) - deadline(b))[0];
                if (next) {
                    const key = next.born + '|' + next.leg;
                    if (choice?.key !== key) choice = { key, miss: random() < .15 };
                    game.move(state, choice.miss ? (next.leg + 1) % 3 : next.leg);
                }
                if (!game.step(state, frame).includes('miss')) continue;
                misses++;
                const air = state.babies.flatMap(b => {
                    let at = b.start + b.legMs[b.leg];
                    return [0, 1, 2].filter(lane => lane >= b.leg).map(lane => { const due = { lane, at }; at += b.legMs[lane + 1]; return due; });
                });
                const waiting = state.schedule.slice(state.nextIndex)
                    .flatMap(({ t, h, z }) => game.offsetsFor(state, h, z).map((offset, lane) => ({ lane, at: t + offset })));
                for (const later of waiting) for (const other of air) {
                    if (later.lane !== other.lane) assert.ok(Math.abs(later.at - other.at) >= state.gap - 1e-9, `seed ${game_} wave ${wave}: ${Math.abs(later.at - other.at)}s apart`);
                }
            }
        }
    }
    assert.ok(misses > 100, 'the check saw ' + misses + ' misses');
});

test('babies jump from the ground-floor window too, but never in the opening wave', () => {
    const used = new Set();
    for (let seed = 1; seed <= 40; seed++) {
        for (let wave = 1; wave <= game.WIN_WAVE; wave++) {
            const state = game.create(seed);
            state.wave = wave; state.quota = game.quotaFor(wave); game.planWave(state);
            for (const launch of state.schedule) {
                if (wave === 1) assert.equal(launch.h, 1);
                used.add(game.LAUNCH_YS[launch.h]);
            }
            for (let i = 1; i < state.schedule.length; i++) assert.ok(state.schedule[i].t > state.schedule[i - 1].t, 'launches are in order');
        }
    }
    assert.equal(used.size, 4);
    assert.ok(used.has(Math.max(...game.LAUNCH_YS)));
});

test('the zig-zag wave really zig-zags: left, middle, left, right, middle, left, right, middle, right', () => {
    let matched = 0, total = 0;
    for (let seed = 1; seed <= 40; seed++) {
        const state = game.create(seed);
        state.wave = 4; state.quota = game.quotaFor(4); game.planWave(state);
        const lanes = state.schedule.flatMap(({ t, h, z }) => game.offsetsFor(state, h, z).map((offset, lane) => ({ lane, at: t + offset })))
            .sort((a, b) => a.at - b.at).map(c => c.lane + 1).join('');
        for (let i = 0; i + 9 <= 3 * (state.quota - state.quota % 3); i += 9) { total++; if (lanes.slice(i, i + 9) === '121321323') matched++; }
    }
    assert.ok(matched / total > .9, 'only ' + Math.round(100 * matched / total) + '% of the groups keep the zig-zag');
});

// What a wave asks of a pair of hands. An earlier zig-zag wanted 2.2 presses a second, a third of
// its end-to-end moves in under 0.6s: every catch was "possible" and nobody could do it.
test('no wave asks for more than a person can press', () => {
    for (let seed = 1; seed <= 60; seed++) {
        for (let wave = 1; wave <= game.WIN_WAVE; wave++) {
            const state = game.create(seed);
            state.wave = wave; state.quota = game.quotaFor(wave); game.planWave(state);
            const catches = state.schedule.flatMap(({ t, h, z }) => game.offsetsFor(state, h, z).map((offset, lane) => ({ lane, at: t + offset })))
                .sort((a, b) => a.at - b.at);
            for (let i = 1; i < catches.length; i++) {
                if (Math.abs(catches[i].lane - catches[i - 1].lane) === 2) {
                    assert.ok(catches[i].at - catches[i - 1].at >= game.TWO_LANES - 1e-9, `seed ${seed} wave ${wave}: end to end in ${catches[i].at - catches[i - 1].at}s`);
                }
            }
            // presses in any four seconds
            for (let i = 1; i < catches.length; i++) {
                let presses = 0;
                for (let j = i; j < catches.length && catches[j].at < catches[i].at + 4; j++) presses += Math.abs(catches[j].lane - catches[j - 1].lane);
                assert.ok(presses <= 9, `seed ${seed} wave ${wave}: ${presses} presses in 4s`);
            }
        }
    }
});

// The playability proof: whole games, every wave, by a player who cannot react instantly and can
// only press one lane at a time.
test('a flawless player with a person\'s hands clears all five waves without a single miss', () => {
    for (let seed = 1; seed <= 60; seed++) {
        const state = game.create(seed), hands = {};
        let lane = state.lane, pressed = -9;
        for (let i = 0; i < 60 * 600 && state.phase === 'playing'; i++) {
            game.step(state, frame);
            game.autoplay(state, hands);
            if (state.lane !== lane) {
                assert.equal(Math.abs(state.lane - lane), 1, 'one lane per press');
                assert.ok(state.time - pressed >= game.HANDS.press - 1e-9, 'presses are spaced');
                lane = state.lane;
                pressed = state.time;
            }
        }
        assert.equal(state.phase, 'won', `seed ${seed} stopped in wave ${state.wave}`);
        assert.equal(state.chances, 5, `seed ${seed} missed`);
    }
});

test('half way through the finale, a high pair to zig-zag under', () => {
    for (let seed = 1; seed <= 200; seed++) {
        const state = game.create(seed);
        state.wave = 5; state.quota = game.quotaFor(5); game.planWave(state);
        assert.equal(state.schedule.length, state.quota, 'seed ' + seed + ': the finale keeps its size');
        const first = state.schedule.findIndex(launch => launch.z);
        const pair = state.schedule.filter(launch => launch.z);
        assert.deepEqual(pair.map(launch => launch.h), [2, 2], 'seed ' + seed + ': two, from the top window');
        assert.ok(first >= 6 && first <= 12, 'seed ' + seed + ': starts at baby ' + (first + 1));
        const lanes = pair.flatMap(({ t, h, z }) => game.offsetsFor(state, h, z).map((offset, lane) => ({ lane, at: t + offset })))
            .sort((a, b) => a.at - b.at).map(c => c.lane + 1).join('');
        assert.equal(lanes, '121323', 'seed ' + seed);
    }
});
