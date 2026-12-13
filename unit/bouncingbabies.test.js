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

test('overlapping waves leave time to move between each scheduled catch', () => {
    const state = game.create(17);
    let overlap = false;
    for (let i = 0; i < 50000 && state.wave < 9; i++) {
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
    assert.equal(state.wave, 9);
    assert.equal(state.chances, 5);
});

test('missed catches do not change the shared launch schedule', () => {
    const clean = game.create(42);
    const missed = game.create(42);
    clean.wave = missed.wave = 5;
    for (let frameIndex = 0; frameIndex < 400; frameIndex++) {
        for (const state of [clean, missed]) {
            const next = state.babies.filter(b => b.leg < 3).sort((a, b) => deadline(a) - deadline(b))[0];
            if (next) game.move(state, state === missed && missed.chances === 5 ? (next.leg + 1) % 3 : next.leg);
            game.step(state, frame);
        }
        assert.deepEqual(missed.launches, clean.launches);
    }
    assert.equal(clean.chances, 5);
    assert.equal(missed.chances, 4);
});

test('every planned wave keeps catches in different lanes at least a gap apart', () => {
    for (let wave = 1; wave <= 10; wave++) {
        const state = game.create(23);
        state.wave = wave;
        state.quota = 11 + Math.min(12, wave);
        game.planWave(state);
        const off = h => {
            const l0 = game.DURATIONS[0] * state.pace * game.HEIGHT_FACTORS[h];
            return [l0, l0 + state.legMs[1], l0 + state.legMs[1] + state.legMs[2]];
        };
        for (let i = 0; i < state.schedule.length; i++) {
            for (let j = i + 1; j < state.schedule.length; j++) {
                const a = off(state.schedule[i].h), b = off(state.schedule[j].h);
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

test('wave one flies a single slow baby at a time, and the difficulty levers climb every wave with a breather every fourth', () => {
    const state = game.create(23);
    const countTwins = () => state.schedule.reduce((n, e, i) =>
        i && (e.t - state.schedule[i - 1].t < .5) ? n + 1 : n, 0);
    let prev = null;
    for (let wave = 1; wave <= 9; wave++) {
        if (wave > 1) {
            state.wave = wave;
            state.quota = 11 + Math.min(12, wave);
            game.planWave(state);
        }
        if (wave === 1) {
            for (let i = 1; i < state.schedule.length; i++) {
                assert.ok(state.schedule[i].t - state.schedule[i - 1].t >= state.flight, 'wave 1 keeps one baby airborne at a time');
            }
            assert.equal(state.pace, 1.06);
        }
        if (wave % 4 === 0) {
            // Breather: genuinely easier than the climb around it.
            assert.equal(state.breather, true);
            assert.ok(state.pace >= .88 && state.gap >= .5, 'breather wave ' + wave + ' genuinely eases off');
            assert.equal(countTwins(), 0, 'breather wave ' + wave + ' has no twin pairs');
        } else if (prev) {
            // Every climbing wave tightens the same levers: faster flight,
            // smaller catch gaps, more launches, and no fewer twin pairs.
            assert.equal(state.breather, false);
            assert.ok(state.pace <= prev.pace, 'wave ' + wave + ' is not slower than wave ' + (wave - 1));
            assert.ok(state.gap <= prev.gap, 'wave ' + wave + ' has no wider catch gaps than wave ' + (wave - 1));
            assert.ok(state.quota > prev.quota, 'wave ' + wave + ' has more launches than wave ' + (wave - 1));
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
