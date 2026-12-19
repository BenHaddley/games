// Splinter Sprint's rules (splintersprint-play.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const S = new Function(fs.readFileSync(path.join(__dirname, '..', 'splintersprint-play.js'), 'utf8') + '; return Sprint;')();
const people = (n, extra = {}) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, seat: i, ...extra }));
const off = (n = 2, seed = 5) => { const s = S.create(people(n), { seed }); S.step(s, S.READY + .05); return s; };
const run = (s, i, door) => { assert.ok(S.choose(s, i, door)); S.step(s, S.RUN + .05); };

test('no running before the off, and the paper stays secret', () => {
    const s = S.create(people(2), { seed: 1 });
    assert.equal(S.choose(s, 0, 0), false);
    assert.ok(!JSON.stringify(S.view(s)).includes('paper'));
});

test('paper gives way and leaves a hole; wood flattens you and is marked', () => {
    const s = off();
    const paper = s.walls[0].paper.indexOf(true), solid = s.walls[0].paper.indexOf(false);
    run(s, 0, solid);
    assert.equal(s.runners[0].state, 'splat');
    assert.equal(s.walls[0].bricks[solid], true);
    S.step(s, S.SPLAT);
    assert.equal(S.choose(s, 0, solid), false, 'not that one again');
    run(s, 0, paper);
    assert.equal(s.runners[0].wall, 1);
    assert.equal(s.walls[0].hole, paper);
    run(s, 1, paper);
    assert.equal(s.runners[1].followed, 1);
});

test('the crew rebuilds and reshuffles a smashed wall', () => {
    const s = off();
    run(s, 0, s.walls[0].paper.indexOf(true));
    s.walls[0].bricks[s.walls[0].paper.indexOf(false)] = true;
    S.step(s, S.HOLE + .1);
    assert.equal(s.walls[0].hole, -1);
    assert.deepEqual(s.walls[0].bricks, [false, false, false, false]);
    assert.equal(s.walls[0].paper.filter(Boolean).length, S.PAPER);
});

test('robots finish three races, places score, and there are moments worth replaying', () => {
    for (let seed = 1; seed <= 25; seed++) {
        const s = S.create(people(6, { bot: true }), { seed });
        for (let i = 0; i < 6000 && s.phase !== 'over'; i++) S.step(s, .1);
        assert.equal(s.phase, 'over', 'seed ' + seed);
        assert.equal(s.runners.reduce((n, r) => n + r.wins, 0), 3);
        assert.equal(s.runners.reduce((n, r) => n + r.points, 0), 3 * (5 + 4 + 3 + 2 + 1 + 1));
        const moments = S.moments(s.log);
        assert.equal(moments.length, 3);
        for (const m of moments) assert.ok(S.TITLES[m.kind] && S.BANK[m.kind] && m.who[0]);
    }
});

test('the words fill in', () => {
    for (const bank of Object.keys(S.BANK)) assert.ok(!S.pick(bank, ['Ann', 'Bo']).line.includes('{'), bank);
});
