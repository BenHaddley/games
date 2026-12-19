// Share or Snatch's rules (shareorsnatch-play.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const S = new Function(fs.readFileSync(path.join(__dirname, '..', 'shareorsnatch-play.js'), 'utf8') + '; return Snatch;')();
const people = (n, extra = {}) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, seat: i, ...extra }));
const until = (s, phase) => { for (let i = 0; i < 600 && s.phase !== phase; i++) S.step(s, .1); assert.equal(s.phase, phase); return s; };
const choosing = (n = 2, seed = 3) => until(S.create(people(n), { seed }), 'choose');

// one pair on a chosen chest; returns what each of the two gained
function play(a, b, { chest = 'plain', promised = [] } = {}) {
    const s = choosing();
    s.chest = chest;
    const [x, y] = s.pairs[0];
    if (promised[0]) S.promise(s, x, true);
    if (promised[1]) S.promise(s, y, true);
    S.choose(s, x, a); S.choose(s, y, b);
    until(s, 'reveal');
    return [s.players[x].score, s.players[y].score];
}

test('the ordinary chest is a real dilemma', () => {
    const { both, sucker, tempt, boom } = S.PAY;
    assert.ok(tempt > both && both > boom && boom > sucker);
    assert.deepEqual(play('share', 'share'), [3, 3]);
    assert.deepEqual(play('snatch', 'share'), [5, 0]);
    assert.deepEqual(play('snatch', 'snatch'), [1, 1]);
});

test('breaking a promise costs one, so lying still pays and still hurts', () => {
    assert.deepEqual(play('share', 'share', { promised: [true] }), [3, 3]);
    assert.deepEqual(play('snatch', 'share', { promised: [true] }), [4, 0]);
    assert.ok(S.PAY.tempt + S.BROKE > S.PAY.both);
});

test('the twists, and the showdown where two snatchers get nothing', () => {
    assert.deepEqual(play('share', 'share', { chest: 'team' }), [6, 6]);
    assert.deepEqual(play('snatch', 'share', { chest: 'team' }), [2, 0]);
    assert.deepEqual(play('snatch', 'share', { chest: 'swap' }), [0, 5], 'you pick what they do');
    assert.deepEqual(play('share', 'share', { chest: 'blessed' }), [6, 6]);
    assert.deepEqual(play('snatch', 'snatch', { chest: 'bomb' }), [0, 0]);
    assert.deepEqual(play('snatch', 'share', { chest: 'final' }), [16, 0]);
    assert.deepEqual(play('snatch', 'snatch', { chest: 'final' }), [0, 0]);
});

test('the chests are opened one pair at a time, and the rest bet on each', () => {
    const s = choosing(6);
    s.players.forEach((_, i) => S.choose(s, i, 'share'));
    until(s, 'bet');
    const inIt = s.pairs[0], out = s.players.map((_, i) => i).filter(i => !inIt.includes(i));
    assert.equal(S.bet(s, inIt[0], 'trust'), false, 'no betting on yourself');
    assert.ok(S.bet(s, out[0], 'trust'));
    assert.ok(S.bet(s, out[1], 'boom'));
    assert.equal(S.view(s).players[inIt[0]].did, null, 'still shut');
    assert.equal(S.view(s).players[out[0]].bet, null, 'bets are secret too');
    until(s, 'reveal');
    assert.equal(s.players[out[0]].score, S.RIGHT);
    assert.equal(s.players[out[1]].score, 0);
    const seen = S.view(s);
    assert.equal(seen.players[inIt[0]].did, 'share');
    assert.equal(seen.players[s.pairs[1][0]].did, null, 'the next chest is still shut');
    until(s, 'bet');
    assert.equal(s.spot, 1);
});

test('phones remember what each opponent did to them', () => {
    const s = choosing(2);
    S.choose(s, 0, 'share'); S.choose(s, 1, 'snatch');
    until(s, 'reveal');
    until(s, 'choose');
    assert.deepEqual(S.view(s, 'p0').players[0].history, { p1: 'snatch' });
    assert.equal(S.view(s, 'p0').players[1].history, null, 'nobody else’s grudges');
});

test('an odd table has one sitting out, two plain chests come first, and the top two meet at the end', () => {
    for (let n = 2; n <= 6; n++) {
        const met = new Set();
        for (let round = 1; round <= n + (n % 2) - 1; round++) {
            const pairs = S.pairsFor(n, round);
            assert.equal(pairs.length, Math.floor(n / 2));
            for (const [a, b] of pairs) met.add([a, b].sort().join('-'));
        }
        assert.equal(met.size, n * (n - 1) / 2, n + ' players all meet');
    }
    const s = S.create(people(4), { seed: 9 });
    assert.deepEqual(s.chests.slice(0, 2), ['plain', 'plain']);
    assert.equal(s.chests.at(-1), 'final');
    assert.deepEqual(s.chests.slice(2, -1).sort(), ['blessed', 'bomb', 'swap', 'team']);
});

test('robots play it to the end', () => {
    for (let n = 2; n <= 6; n++) for (let seed = 1; seed <= 12; seed++) {
        const s = S.create(people(n, { bot: true }), { seed });
        for (let i = 0; i < 9000 && s.phase !== 'over'; i++) S.step(s, .1);
        assert.equal(s.phase, 'over', n + ' players, seed ' + seed);
        assert.equal(s.history.length, (S.ROUNDS - 1) * Math.floor(n / 2) + 1);
        assert.equal(s.history.at(-1).chest, 'final');
        assert.ok(s.players.every(p => p.score >= 0));
        assert.ok(S.view(s).players.every(p => p.style), 'the robots own up at the end');
    }
    for (const bank of Object.keys(S.BANK)) assert.ok(!S.pick(bank, ['Ann', 'Bo']).line.includes('{'), bank);
});

test('whoever sits out is paid like a sharer, but not at the showdown', () => {
    const s = choosing(3);
    const out = s.players.findIndex((_, i) => !s.pairs.some(pair => pair.includes(i)));
    assert.equal(s.players[out].score, S.SAT_OUT);
    assert.equal(s.players.reduce((sum, p) => sum + p.score, 0), S.SAT_OUT, 'only them');
    for (let n = 3; n <= 5; n += 2) {
        const game = S.create(people(n, { bot: true }), { seed: 4 });
        let before = null;
        for (let i = 0; i < 9000 && game.phase !== 'over'; i++) {
            if (game.round === game.rounds && !before) before = game.history.length;
            S.step(game, .1);
        }
        assert.equal(game.history.at(-1).chest, 'final');
    }
});
