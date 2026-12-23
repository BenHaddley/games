// Giant's Pantry rules: slams, cups, pepper, and each phone's say over its own near misses.
const test = require('node:test'), assert = require('node:assert');
const P = require('../giantspantry-play.js');

function game(n = 1, bot = false) {
    const g = P.newGame();
    for (let i = 0; i < n; i++) P.addPlayer(g, 'p' + i, 'P' + i, '🦊', bot);
    P.start(g);
    return g;
}
const run = (g, secs) => { for (let t = 0; t < secs; t += .05) P.step(g, .05); };
const put = (g, x, z) => { const p = g.players[0]; p.x = x; p.z = z; return p; };

test('fetching the cheese and taking it home scores', () => {
    const g = game();
    const p = put(g, P.CHEESE.x, P.CHEESE.z); run(g, .1);
    assert.ok(p.carry);
    put(g, P.HOLE.x, P.HOLE.z); run(g, .1);
    assert.equal(g.home, 1); assert.equal(p.carry, false);
});

test('the phone decides whether it got out of the way', () => {
    for (const hit of [true, false]) {
        const g = game(); const p = put(g, .1, .1); p.carry = true;
        P.giant(g, .1, .1); run(g, P.SLAM.warn + .1);
        P.verdict(g, 'p0', g.slamId, hit); run(g, P.SLAM.grace + .2);
        assert.equal(p.stun > 0, hit); assert.equal(p.carry, !hit);
    }
});

test('a silent phone is judged where it was; an early claim of a hit is ignored', () => {
    const g = game(); const p = put(g, .1, .1);
    P.giant(g, .1, .1);
    P.verdict(g, 'p0', g.slamId, true);
    assert.equal(p.stun, 0, 'the hand has not landed yet');
    const h = game(); const q = put(h, .1, .1);
    P.giant(h, .1, .1); run(h, P.SLAM.warn + P.SLAM.grace + .2);
    assert.ok(q.stun > 0);
    run(h, P.STUN);
    assert.equal(q.stun, 0); assert.ok(P.dist(q, P.HOLE) < .12, 'back at the mousehole');
});

test('a teacup protects until the giant lifts it', () => {
    const g = game(); const cup = P.CUPS[0]; const p = put(g, cup.x, cup.z);
    assert.ok(P.act(g, 'p0')); assert.equal(p.hidden, 0);
    assert.equal(P.under(p, cup), false);
    assert.ok(P.giant(g, cup.x, cup.z)); assert.equal(p.hidden, -1); assert.ok(g.lifts[0] > 0);
    assert.equal(p.stun, 0, 'lifting a cup is not a squash');
});

test('pepper stops the giant for a while, then must refill', () => {
    const g = game(); put(g, P.PEPPER.x, P.PEPPER.z);
    assert.ok(P.act(g, 'p0')); assert.equal(P.giant(g, 0, 0), false);
    run(g, P.SNEEZE + .2);
    assert.equal(P.action(g, g.players[0]), 'squeak');
    assert.ok(P.giant(g, 0, 0));
});

test('a position from before being squashed is thrown away', () => {
    const g = game(); const p = put(g, 0, 0), life = p.life;
    P.giant(g, 0, 0); run(g, P.SLAM.warn + P.SLAM.grace + P.STUN + .5);
    const x = p.x; P.setPos(g, 'p0', { x: .4, z: .4, life }); assert.equal(p.x, x);
    P.setPos(g, 'p0', { x: .1, z: -.4, life: p.life }); assert.equal(p.x, .1);
});

test('the marker snaps to a cup or a nearby critter', () => {
    const g = game(); put(g, .1, .1);
    assert.deepEqual(P.snap(g, .14, .12), { x: .1, z: .1, what: 'critter' });
    assert.equal(P.snap(g, P.CUPS[1].x + .1, P.CUPS[1].z).what, 'cup');
    assert.equal(P.snap(g, -.5, .5).what, 'table');
});

test('rounds always end, with a winner and awards', () => {
    for (const n of [1, 3, 6]) {
        const g = game(n, true);
        for (let i = 0; i < 4000 && g.phase === 'play'; i++) { const a = P.botAim(g); if (a) P.giant(g, a.x, a.z); P.step(g, .05); }
        assert.equal(g.phase, 'over'); assert.ok(['giant', 'critters'].includes(g.winner)); assert.ok(P.awards(g).length);
    }
});
