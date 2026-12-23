// The rules of Keeper of the Light, Short-Order Shambles and The Reluctant Orchestra.
const test = require('node:test'), assert = require('node:assert');
const Keeper = require('../keeper-play.js'), Diner = require('../diner-play.js'), Orchestra = require('../orchestra-play.js');

function game(R, n, bot = true, seed = 3) {
    const g = R.newGame(seed);
    for (let i = 0; i < n; i++) R.addPlayer(g, 'p' + i, 'P' + i, bot);
    R.start(g);
    return g;
}
function play(R, g) {
    for (let i = 0; i < 6000 && g.phase === 'play'; i++) { const a = R.botStar(g, .05); if (a) R.star(g, a); R.step(g, .05); }
    return g;
}

test('all three: bot rounds always end, with awards, for 1 to 6 players', () => {
    for (const R of [Keeper, Diner, Orchestra]) for (let n = 1; n <= 6; n++) {
        const g = play(R, game(R, n));
        assert.equal(g.phase, 'over'); assert.equal(typeof g.won, 'boolean'); assert.ok(R.awards(g).length);
        assert.ok(R.start(g), 'and can be played again');
    }
});

test('keeper: the dark hides rocks and the monster; light freezes it', () => {
    const g = game(Keeper, 1, false);
    g.players[0].x = 0; g.players[0].z = -.95;
    Keeper.star(g, { x: -1, z: -1 });
    assert.equal(Keeper.view(g).rocks.length, 0); assert.equal(Keeper.view(g).monster, null);
    Keeper.star(g, g.rocks[0]); assert.ok(Keeper.view(g).rocks.length >= 1);
    g.monster.rest = 0; Keeper.star(g, g.monster);
    const x = g.monster.x; Keeper.step(g, .5); assert.equal(g.monster.x, x);
});

test('keeper: home scores, rocks sink', () => {
    const g = game(Keeper, 1, false), p = g.players[0];
    p.x = 0; p.z = -.05; Keeper.step(g, .05); assert.equal(g.home, 1);
    Object.assign(p, { x: g.rocks[0].x, z: g.rocks[0].z }); Keeper.step(g, .05); assert.ok(p.down > 0); assert.equal(g.wrecks, 1);
});

test('diner: the right food in any order pleases; anything else does not', () => {
    const g = game(Diner, 2, false), plate = g.plates[0], p = g.players.find(x => x.id === plate.who);
    Diner.star(g, { id: 'plate:0' });
    for (const f of [...p.order].reverse()) Diner.star(g, { id: 'food:' + f });
    Diner.star(g, { id: 'bell' });
    assert.equal(g.good, 1); assert.equal(g.review.ok, true);
    Diner.star(g, { id: 'plate:1' }); Diner.star(g, { id: 'food:bun' }); Diner.star(g, { id: 'bell' });
    assert.equal(g.bad, 1);
});

test('diner: orders are private', () => {
    const g = game(Diner, 3, false);
    assert.ok(!JSON.stringify(Diner.view(g)).includes('"order"'));
    assert.ok(Diner.secret(g, 'p0').order.length);
});

test('orchestra: one secret wrecker from three players up, and the glare finds them', () => {
    assert.equal(game(Orchestra, 2).saboteur, null);
    const g = game(Orchestra, 4, false), bad = g.players.find(p => p.id === g.saboteur), other = g.players.find(p => p !== bad);
    assert.ok(!JSON.stringify(Orchestra.view(g)).includes('saboteur":"'));
    assert.ok(Orchestra.star(g, { id: 'glare:' + other.seat })); assert.equal(g.caught, false);
    assert.equal(Orchestra.star(g, { id: 'glare:' + bad.seat }), false, 'one glare at a time');
    Orchestra.step(g, 8.1); Orchestra.star(g, { id: 'glare:' + bad.seat }); assert.equal(g.caught, true);
});

test('orchestra: only cued musicians are heard', () => {
    const g = game(Orchestra, 1, false);
    Orchestra.crew(g, 'p0', { note: 'good' }); assert.equal(g.applause, 0);
    Orchestra.star(g, { id: 'cue:0' }); Orchestra.crew(g, 'p0', { note: 'good' }); assert.equal(g.applause, 1);
});
