// Kaboom Critters' rules (kaboomcritters-play.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const K = new Function(fs.readFileSync(path.join(__dirname, '..', 'kaboomcritters-play.js'), 'utf8') + '; return Kaboom;')();
const people = n => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, seat: i }));
const lit = (n = 3, options = { seed: 7 }) => {
    const s = K.create(people(n), options);
    K.step(s, K.READY + .05);
    return s;
};

test('it takes two to six critters, one for each seat', () => {
    assert.equal(K.create(people(1)), null);
    assert.equal(K.create(people(9)).players.length, 6);
    assert.equal(K.CAST.length, K.MAX_PLAYERS);
    assert.equal(new Set(K.CAST.map(c => c.color)).size, K.CAST.length);
});

test('holding scores, and faster the longer you dare', () => {
    const s = lit();
    const p = s.players[s.holder];
    K.step(s, 1);
    const first = p.pot;
    K.step(s, 1);
    assert.ok(p.pot - first > first, 'the second second is worth more than the first');
    assert.equal(K.rate(0), 10);
    assert.equal(K.rate(60), 40);
});

test('only the holder can throw, never to themselves, and not the instant it lands', () => {
    const s = lit();
    const me = s.holder, other = (me + 1) % 3;
    assert.equal(K.pass(s, me, other), false, 'hands full just after catching it');
    K.step(s, K.CATCH_LOCK);
    assert.equal(K.pass(s, other, me), false);
    assert.equal(K.pass(s, me, me), false);
    assert.equal(K.pass(s, me, 9), false);
    assert.equal(K.pass(s, me, other), true);
    assert.equal(K.pass(s, me, other), false, 'it has already gone');
    K.step(s, K.FLIGHT + .05);
    assert.equal(s.holder, other);
    assert.equal(s.flight, null);
});

test('it goes off on whoever has it, or is about to: they lose that round, the rest bank it', () => {
    const s = lit();
    const me = s.holder, other = (me + 1) % 3;
    s.players[other].score = 500;                   // banked from earlier rounds
    s.players[other].pot = 40;
    K.step(s, K.CATCH_LOCK);
    s.fuse = s.lit + .1;
    K.pass(s, me, other);
    K.step(s, .2);
    assert.equal(s.phase, 'boom');
    assert.equal(s.boomed, other);
    assert.equal(s.players[other].score, 500, 'earlier points are safe');
    assert.equal(s.lost, 40);
    assert.equal(s.players[other].pot, 0);
    assert.equal(s.players[other].booms, 1);
    assert.ok(s.players[me].score > 0, 'the thrower banks theirs');
    assert.equal(s.players[me].pot, 0);
    K.step(s, K.BOOM_PAUSE);
    assert.equal(s.phase, 'ready');
    assert.equal(s.round, 2);
    assert.equal(s.holder, other, 'and starts with the next one');
});

test('the fuse is secret, and always within its limits', () => {
    for (let seed = 1; seed <= 50; seed++) {
        const s = lit(3, { seed });
        assert.ok(s.fuse >= K.FUSE_MIN && s.fuse <= K.FUSE_MAX);
        const sent = JSON.stringify(K.view(s));
        assert.ok(!sent.includes('fuse') && !sent.includes('seed'), 'nothing to peek at');
    }
});

test('a whole game of robots finishes, and everybody gets a go', () => {
    for (let seed = 1; seed <= 20; seed++) {
        const s = K.create(people(6).map(p => ({ ...p, bot: true })), { rounds: 5, seed });
        for (let i = 0; i < 4000 && s.phase !== 'over'; i++) K.step(s, .1);
        assert.equal(s.phase, 'over', 'seed ' + seed);
        assert.equal(s.players.reduce((n, p) => n + p.booms, 0), 5);
        assert.ok(s.players.reduce((n, p) => n + p.throws, 0) > 15);
        assert.ok(s.players.every(p => p.score >= 0));
    }
});

test('somebody who has gone does not sit on the bomb', () => {
    const s = lit();
    const me = s.holder;
    s.players[me].away = true;
    s.fuse = 99;
    K.step(s, 2.5);
    assert.notEqual(s.holder, me);
});

const F = new Function(fs.readFileSync(path.join(__dirname, '..', 'kaboomcritters-jokes.js'), 'utf8') + '; return KaboomFun;')();

test('plenty of jokes, and none comes round again until the rest have', () => {
    const lines = Object.values(F.BANK).flat();
    assert.ok(lines.length >= 90, 'only ' + lines.length);
    assert.equal(new Set(lines).size, lines.length);
    for (const bank of Object.keys(F.BANK)) {
        let memory = [];
        const said = F.BANK[bank].map(() => { const got = F.pick(bank, ['Ann', 'Bo'], memory); memory = got.recent; return got.line; });
        assert.equal(new Set(said).size, said.length, bank);
        for (const line of said) assert.ok(!/[{}]/.test(line), line);
    }
});

test('a whole game leaves highlights: a few clips, in order, with play in each', () => {
    for (let seed = 1; seed <= 10; seed++) {
        const s = K.create(people(6).map(p => ({ ...p, bot: true })), { rounds: 5, seed });
        const reel = F.createReel();
        for (let i = 0; i < 4000 && s.phase !== 'over'; i++) { K.step(s, .1); reel.note(K.view(s)); }
        const clips = reel.clips();
        assert.ok(clips.length >= 3 && clips.length <= 4, 'seed ' + seed + ': ' + clips.length);
        for (let i = 0; i < clips.length; i++) {
            assert.ok(clips[i].frames.length > 8);
            assert.ok(F.TITLES[clips[i].kind] && F.BANK[clips[i].kind], clips[i].kind);
            assert.ok(clips[i].who[0]);
            if (i) assert.ok(clips[i].at - clips[i - 1].at >= F.CLIP, 'no overlap');
        }
    }
});

test('the fuse varies widely, and short ones are commoner than long', () => {
    const fuses = Array.from({ length: 2000 }, (_, seed) => lit(3, { seed: seed + 1 }).fuse);
    assert.ok(Math.min(...fuses) < 6 && Math.max(...fuses) > 33);
    assert.ok(fuses.filter(f => f < 20).length > fuses.filter(f => f >= 20).length * 1.5);
});
