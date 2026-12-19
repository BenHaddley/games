// Thud or Through's rules (thudorthrough-play.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const T = new Function(fs.readFileSync(path.join(__dirname, '..', 'thudorthrough-play.js'), 'utf8') + '; return Thud;')();
const people = (n, extra = {}) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, seat: i, ...extra }));
const at = (phase, s) => { for (let i = 0; i < 400 && s.phase !== phase; i++) T.step(s, .1); return s; };

test('which doors are paper stays secret, and so do other players’ picks, until the crash', () => {
    const s = at('choose', T.create(people(3), { seed: 4 }));
    assert.ok(T.choose(s, 0, 2));
    assert.equal(T.view(s).open, null);
    assert.equal(T.view(s).players[0].pick, null);
    assert.equal(T.view(s).players[0].chosen, true);
    assert.equal(T.view(s, 'p0').players[0].pick, 2, 'your own you can see');
    assert.ok(!JSON.stringify(T.view(s)).includes('seed'));
    at('charge', s);
    assert.equal(T.view(s).players[0].pick, 2);
    assert.equal(T.view(s).open, null, 'still not known while they run');
    at('crash', s);
    assert.equal(T.view(s).open.length, 4);
});

test('through paper scores, solid wood does not, and going alone pays more', () => {
    const s = at('choose', T.create(people(3), { seed: 9 }));
    const paper = s.open.indexOf(true), other = s.open.lastIndexOf(true), solid = s.open.indexOf(false);
    T.choose(s, 0, paper); T.choose(s, 1, paper); T.choose(s, 2, solid);
    at('crash', s);
    assert.equal(s.players[0].gain, T.WORTH[3]);
    assert.equal(s.players[2].gain, 0);
    assert.equal(s.players[2].splats, 1);
    s.open = null;
    at('choose', s);
    const two = s.open.map((o, i) => (o ? i : -1)).filter(i => i >= 0);
    T.choose(s, 0, two[0]); T.choose(s, 1, two[1]); T.choose(s, 2, two[1]);
    at('crash', s);
    assert.equal(s.players[0].gain, T.WORTH[3] * T.ALONE);
});

test('whoever does not choose still runs, and no choosing after the charge', () => {
    const s = at('choose', T.create(people(2), { seed: 2 }));
    at('charge', s);
    assert.ok(s.players.every(p => p.pick !== null));
    assert.equal(T.choose(s, 0, 1), false);
});

test('a whole course of robots: eight walls, fewer paper doors as it goes, a history and highlights', () => {
    for (let seed = 1; seed <= 30; seed++) {
        const s = T.create(people(6, { bot: true }), { seed });
        for (let i = 0; i < 3000 && s.phase !== 'over'; i++) T.step(s, .1);
        assert.equal(s.phase, 'over', 'seed ' + seed);
        assert.deepEqual(s.history.map(r => r.open.filter(Boolean).length), T.WALLS);
        assert.ok(s.players.every(p => p.through + p.splats === T.WALLS.length));
        const clips = T.highlights(s.history);
        assert.equal(clips.length, 3);
        assert.equal(clips[2].wall, T.WALLS.length, 'ends on the last wall');
    }
});

test('the words fill in and suit what happened', () => {
    for (const bank of Object.keys(T.BANK)) {
        let memory = [];
        const said = T.BANK[bank].map(() => { const got = T.pick(bank, 'Ann', memory); memory = got.recent; return got.line; });
        assert.equal(new Set(said).size, said.length, bank);
        for (const line of said) assert.ok(!line.includes('{'), line);
    }
    const run = (...through) => ({ runners: through.map((t, i) => ({ name: 'P' + i, through: t })) });
    assert.equal(T.moment(run(true, true, true)).bank, 'allThrough');
    assert.equal(T.moment(run(false, false)).bank, 'allSplat');
    assert.deepEqual(T.moment(run(true, false, false)), { bank: 'oneThrough', name: 'P0' });
    assert.deepEqual(T.moment(run(true, true, false)), { bank: 'oneSplat', name: 'P2' });
});
