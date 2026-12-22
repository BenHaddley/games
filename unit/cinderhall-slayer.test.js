// Cinderhall Slayer: the multiplayer match rules.
const { test } = require('node:test');
const assert = require('node:assert');
globalThis.Cinderhall = require('../cinderhall-play.js');
const S = require('../cinderhall-slayer.js');
const C = globalThis.Cinderhall;

const ready = (n = 2, seed = 5) => {
    const m = S.newMatch(seed);
    for (let k = 0; k < n; k++) S.addPlayer(m, 'p' + k, 'Player' + k);
    assert.ok(S.start(m));
    S.step(m, S.COUNTDOWN + .1);
    S.step(m, S.SPAWN_INV + S.COUNTDOWN);
    assert.equal(m.phase, 'play');
    return m;
};
// put two players in an open hall, facing each other along x
const faceOff = m => {
    m.world.tiles.fill(0);
    const a = m.players.get('p0'), b = m.players.get('p1');
    S.setPose(m, 'p0', { head: [10, 1.6, 10], hq: [0, 0, 0, 1], l: null, r: null });
    S.setPose(m, 'p1', { head: [16, 1.6, 10], hq: [0, 0, 0, 1], l: null, r: null });
    return [a, b];
};

test('the arena is a connected hall with spawn points and pickups on open floor', () => {
    for (let seed = 1; seed <= 20; seed++) {
        const m = S.newMatch(seed), w = m.world, reach = C.field(w, w.start.x, w.start.z);
        assert.ok(m.spawnPoints.length >= 9);
        assert.equal(w.pickups.some(p => p.type === 'key'), false, 'no key in an arena');
        assert.equal(w.spawns.length, 0, 'and nothing living in it');
        for (const s of m.spawnPoints) assert.ok(reach[C.tileOf(s.z) * w.n + C.tileOf(s.x)] >= 0, `seed ${seed}: a spawn in a wall`);
        for (const k of m.pickups) assert.ok(reach[C.tileOf(k.z) * w.n + C.tileOf(k.x)] >= 0, `seed ${seed}: a pickup in a wall`);
    }
});

test('the hall is the same on every device that has the seed', () => {
    assert.deepEqual([...S.newMatch(4).world.tiles], [...S.newMatch(4).world.tiles]);
    assert.notDeepEqual([...S.newMatch(4).world.tiles], [...S.newMatch(5).world.tiles]);
});

test('you need two to start, and a match counts down before the shooting starts', () => {
    const m = S.newMatch(1);
    S.addPlayer(m, 'a', 'Ann');
    assert.equal(S.start(m), false, 'one player is not a match');
    S.addPlayer(m, 'b', 'Bo');
    assert.ok(S.start(m));
    assert.equal(m.phase, 'countdown');
    const a = m.players.get('a'), b = m.players.get('b');
    S.setPose(m, 'a', { head: [10, 1.6, 10], hq: [0, 0, 0, 1] }); S.setPose(m, 'b', { head: [14, 1.6, 10], hq: [0, 0, 0, 1] });
    assert.equal(S.claim(m, 'a', { hand: 'right', o: [10, 1.4, 10], to: [14, 1.4, 10], hit: { id: 'b', head: false } }), false, 'no shooting yet');
    S.step(m, S.COUNTDOWN + .1);
    assert.equal(m.phase, 'play');
});

test('a body shot is 10, a headshot 25, and a kill is a point and a death', () => {
    const m = ready(); const [a, b] = faceOff(m);
    a.inv = b.inv = 0;
    assert.ok(S.claim(m, 'p0', { hand: 'right', o: [10, 1.4, 10], to: [16, 1.4, 10], hit: { id: 'p1', head: false } }));
    assert.equal(b.hp, 90);
    m.clock += .2;
    S.claim(m, 'p0', { hand: 'right', o: [10, 1.4, 10], to: [16, 1.6, 10], hit: { id: 'p1', head: true } });
    assert.equal(b.hp, 65);
    for (let k = 0; k < 3; k++) { m.clock += .2; S.claim(m, 'p0', { hand: 'right', o: [10, 1.4, 10], to: [16, 1.6, 10], hit: { id: 'p1', head: true } }); }
    assert.equal(b.alive, false);
    assert.equal(a.score, 1); assert.equal(b.deaths, 1);
    const kill = m.events.find(e => e.type === 'kill');
    assert.deepEqual([kill.killer, kill.victim], ['p0', 'p1']);
});

test('the host does not take just anyone\'s word: cooldown, wall and the dead', () => {
    const m = ready(); const [a, b] = faceOff(m);
    a.inv = b.inv = 0;
    const shot = () => S.claim(m, 'p0', { hand: 'left', o: [10, 1.4, 10], to: [16, 1.4, 10], hit: { id: 'p1', head: false } });
    shot(); const hp = b.hp;
    shot();                                                    // same instant: too soon
    assert.equal(b.hp, hp, 'a pistol cannot fire twice at once');
    m.clock += .2; m.world.tiles.fill(1);
    for (let x = 1; x < 20; x++) m.world.tiles[3 * m.world.n + x] = 0;        // a corridor along row 3 only
    m.world.tiles.fill(1);
    S.claim(m, 'p0', { hand: 'left', o: [10, 1.4, 10], to: [16, 1.4, 10], hit: { id: 'p1', head: false } });
    assert.equal(b.hp, hp, 'a hit through a wall does not count');
    assert.equal(S.claim(m, 'ghost', { hand: 'left', o: [0, 1, 0], to: [1, 1, 0], hit: null }), false);
    assert.equal(S.claim(m, 'p0', { hand: 'left', o: [NaN, 1, 0], to: [1, 1, 0], hit: null }), false, 'garbage is ignored');
    b.alive = false; b.hp = 0;
    m.world.tiles.fill(0); m.clock += .2;
    S.claim(m, 'p0', { hand: 'left', o: [10, 1.4, 10], to: [16, 1.4, 10], hit: { id: 'p1', head: false } });
    assert.equal(b.hp, 0);
});

test('you cannot hurt yourself, and a fresh spawn is protected for a moment', () => {
    const m = ready(); const [a, b] = faceOff(m);
    a.inv = 0; b.inv = 0;
    S.claim(m, 'p0', { hand: 'right', o: [10, 1.4, 10], to: [10, 1.4, 10], hit: { id: 'p0', head: true } });
    assert.equal(a.hp, 100);
    b.inv = 1;
    m.clock += .2;
    S.claim(m, 'p0', { hand: 'right', o: [10, 1.4, 10], to: [16, 1.4, 10], hit: { id: 'p1', head: false } });
    assert.equal(b.hp, 100, 'protected');
});

test('the dead come back after a few seconds, somewhere away from everyone', () => {
    const m = ready(); const [a, b] = faceOff(m);
    a.inv = b.inv = 0;
    S.hurt(m, a, b, true); S.hurt(m, a, b, true); S.hurt(m, a, b, true); S.hurt(m, a, b, true);
    assert.equal(b.alive, false);
    const spawns = b.spawns;
    S.step(m, S.RESPAWN - .5); assert.equal(b.alive, false);
    S.step(m, 1);
    assert.equal(b.alive, true); assert.equal(b.hp, 100); assert.equal(b.spawns, spawns + 1);
    assert.ok(b.inv > 0, 'with a moment of protection');
});

test('first to the kill limit wins, and so does the most kills when time runs out', () => {
    let m = ready(); let [a, b] = faceOff(m);
    for (let k = 0; k < S.KILL_LIMIT && m.phase === 'play'; k++) { a.inv = b.inv = 0; b.alive = true; b.hp = 10; S.hurt(m, a, b, false); }
    assert.equal(m.phase, 'over'); assert.deepEqual(m.winners, ['p0']);
    m = ready(); [a, b] = faceOff(m);
    a.inv = b.inv = 0; b.hp = 10; S.hurt(m, b, a, false); a.hp = 100; b.hp = 100;
    a.score = 2; b.score = 1;
    S.step(m, S.MATCH_SECS + 1);
    assert.equal(m.phase, 'over'); assert.deepEqual(m.winners, ['p0']);
    S.step(m, 13);
    assert.equal(m.phase, 'lobby', 'and then it is back to the lobby');
});

test('a tie at the top is shared, and nobody wins a match nobody scored in', () => {
    const m = ready(); m.players.get('p0').score = 3; m.players.get('p1').score = 3;
    S.step(m, S.MATCH_SECS + 1);
    assert.deepEqual(m.winners.sort(), ['p0', 'p1']);
    const z = ready(); S.step(z, S.MATCH_SECS + 1);
    assert.deepEqual(z.winners, []);
});

test('health and ember pickups work, and come back later', () => {
    const m = ready(); const [a] = faceOff(m);
    const hp = m.pickups.find(k => k.type === 'health');
    a.hp = 50; S.setPose(m, 'p0', { head: [hp.x, 1.6, hp.z], hq: [0, 0, 0, 1] });
    S.step(m, .1);
    assert.equal(a.hp, 90);
    assert.ok(hp.at > m.clock, 'it has gone away for a while');
    const em = m.pickups.find(k => k.type === 'ember');
    S.setPose(m, 'p0', { head: [em.x, 1.6, em.z], hq: [0, 0, 0, 1] });
    S.step(m, .1);
    assert.ok(a.boost > 10);
    a.inv = 0; const b = m.players.get('p1'); b.inv = 0; b.hp = 100;
    S.setPose(m, 'p0', { head: [10, 1.6, 10], hq: [0, 0, 0, 1] }); S.setPose(m, 'p1', { head: [16, 1.6, 10], hq: [0, 0, 0, 1] });
    S.hurt(m, a, b, false);
    assert.equal(b.hp, 80, 'ember rounds double the damage');
});

test('the same shot is a hit for the shooter and for the host', () => {
    const m = ready(); const [a, b] = faceOff(m);
    const head = b.pose.head, o = [10, 1.6, 10], d = [1, 0, 0];
    const hit = S.rayPlayers(m.players.values(), o, d, 40, 'p0');
    assert.equal(hit.id, 'p1'); assert.equal(hit.head, true, 'eye level is the head');
    assert.ok(Math.abs(hit.t - 5.8) < .1);
    assert.equal(S.rayPlayers(m.players.values(), o, [-1, 0, 0], 40, 'p0'), null, 'nothing behind you');
    assert.equal(S.rayPlayers(m.players.values(), o, d, 40, 'p1'), null, 'and you cannot shoot yourself in the back');
    assert.ok(S.reach(m.world, o, [0, -1, 0], 40) > 1.5 && S.reach(m.world, o, [0, -1, 0], 40) < 1.7);
});

test('bots hunt, fire and score; a human-less match is a bot match', () => {
    const m = S.newMatch(3);
    S.addPlayer(m, 'p0', 'Ann'); S.setBots(m, 2);
    assert.equal(m.players.size, 3);
    S.setBots(m, 1); assert.equal(m.players.size, 2); S.setBots(m, 3); assert.equal(m.players.size, 4);
    assert.ok(S.start(m)); S.step(m, S.COUNTDOWN + S.SPAWN_INV + 1);
    let shots = 0;
    for (let t = 0; t < 120 && m.phase === 'play'; t += 1 / 20) { S.step(m, 1 / 20); }
    shots = m.events.filter(e => e.type === 'shot').length;
    assert.ok(shots > 10, `the bots fired ${shots} shots`);
    const scores = [...m.players.values()].map(p => p.score);
    assert.ok(scores.some(s => s > 0) || m.events.some(e => e.type === 'hit'), 'and hit somebody');
});

test('the view carries everything a client needs and only the events it has not seen', () => {
    const m = ready(); faceOff(m);
    const v1 = S.view(m, 0);
    assert.equal(v1.phase, 'play'); assert.equal(v1.players.length, 2); assert.ok(v1.pickups.length > 0);
    assert.ok(v1.players[0].h.length === 3 && v1.players[0].q.length === 4);
    const v2 = S.view(m, v1.seq);
    assert.equal(v2.events.length, 0, 'nothing new');
    S.claim(m, 'p0', { hand: 'right', o: [10, 1.4, 10], to: [16, 1.4, 10], hit: null });
    assert.equal(S.view(m, v1.seq).events.length, 1);
    assert.ok(JSON.stringify(v1).length < 4000, 'small enough to send fifteen times a second');
});

test('a player who leaves takes their seat with them, and an empty match ends', () => {
    const m = ready();
    S.removePlayer(m, 'p1'); assert.equal(m.players.size, 1);
    S.removePlayer(m, 'p0'); assert.equal(m.phase, 'lobby');
});
