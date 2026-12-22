// Cinderhall's rules: the hall, the creatures, the pistols and the controllers.
const { test } = require('node:test');
const assert = require('node:assert');
const C = require('../cinderhall-play.js');
const { play } = require('../sim/cinderhall.js');

const open = (g, x, z) => !C.solid(g.world, C.tileOf(x), C.tileOf(z));

test('every level is one connected hall, and everything in it stands on open floor', () => {
    for (let seed = 1; seed <= 40; seed++) {
        for (let level = 1; level <= C.LEVELS.length; level++) {
            const g = C.newGame(seed); C.startLevel(g, level);
            const w = g.world, reach = C.field(w, w.start.x, w.start.z);
            const at = (x, z) => reach[C.tileOf(z) * w.n + C.tileOf(x)];
            assert.ok(at(w.exit.x, w.exit.z) > 0, `seed ${seed} level ${level}: no way to the exit`);
            for (const s of w.spawns) assert.ok(at(s.x, s.z) >= 0, `seed ${seed} level ${level}: a ${s.type} in a wall`);
            for (const p of w.pickups) assert.ok(at(p.x, p.z) >= 0, `seed ${seed} level ${level}: a ${p.type} in a wall`);
            assert.equal(w.pickups.some(p => p.type === 'key'), !w.cfg.boss, 'the key is on every level but the boss');
            assert.equal(w.spawns.some(s => s.type === 'king'), w.cfg.boss);
            assert.ok(w.startRoom !== w.exitRoom && w.keyRoom !== w.startRoom);
            assert.ok(w.torches.length >= 3, 'the rooms are lit');
        }
    }
});

test('the same seed makes the same hall, and a different one does not', () => {
    const a = C.generate(7, 2), b = C.generate(7, 2), c = C.generate(8, 2);
    assert.deepEqual([...a.tiles], [...b.tiles]);
    assert.notDeepEqual([...a.tiles], [...c.tiles]);
});

test('bullets stop at walls and the floor, and walls stop the way a creature is seen', () => {
    const g = C.newGame(3), w = g.world;
    g.enemies = [];
    const hit = C.rayHit(g, w.start.x, 1.5, w.start.z, 0, -1, 0);
    assert.equal(hit.kind, 'wall'); assert.ok(Math.abs(hit.t - 1.5) < 1e-9, 'straight down hits the floor 1.5 m away');
    const up = C.rayHit(g, w.start.x, 1.5, w.start.z, 0, 1, 0);
    assert.ok(Math.abs(up.t - (C.WALL_H - 1.5)) < 1e-9, 'straight up hits the ceiling');
    let near = null;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const d = C.wallDistance(w, w.start.x, w.start.z, dx, dz, 100); if (d < 100) near = Math.min(near ?? 99, d); }
    assert.ok(near > 0 && near < 100, 'every room is closed in');
    assert.equal(C.clearBetween(w, w.start.x, w.start.z, w.start.x, w.start.z), true);
});

test('a pistol hurts what it hits: body one, head two, and it needs a moment between shots', () => {
    const g = C.newGame(3); C.begin(g);
    const e = C.addEnemy(g, 'brute', g.player.x + 6, g.player.z, false);
    g.world.tiles.fill(0);                                           // an empty hall, so nothing is in the way
    const shot = C.fire(g, 'right', g.player.x, 1.4, g.player.z, 1, 0, 0);
    assert.equal(shot.kind, 'enemy');
    assert.equal(e.hp, e.def.hp - 1, 'a body shot is 1');
    assert.equal(e.state, 'hunt', 'a hit wakes it');
    assert.equal(C.fire(g, 'right', g.player.x, 1.4, g.player.z, 1, 0, 0), null, 'the same pistol is still cooling');
    assert.ok(C.fire(g, 'left', g.player.x, 1.4, g.player.z, 1, 0, 0), 'but the other hand is ready');
    C.step(g, .25);
    const before = e.hp;
    const head = C.fire(g, 'right', g.player.x, 2.0, g.player.z, 1, 0, 0);
    assert.equal(head.kind, 'enemy'); assert.equal(e.hp, before - 2, 'a headshot is 2');
    g.player.boost = 5; C.step(g, .25);
    const b2 = e.hp; C.fire(g, 'right', g.player.x, 1.4, g.player.z, 1, 0, 0);
    assert.equal(e.hp, b2 - 2, 'ember rounds double it');
});

test('killing a creature scores, and the events say so', () => {
    const g = C.newGame(4); C.begin(g);
    g.world.tiles.fill(0); g.enemies = [];
    const e = C.addEnemy(g, 'cinderling', g.player.x + 4, g.player.z, false);
    for (let k = 0; k < 3; k++) { C.fire(g, 'right', g.player.x, 1.0, g.player.z, 1, 0, 0); C.step(g, .25); }
    assert.ok(e.dead);
    assert.equal(g.stats.kills, 1);
    assert.ok(g.score >= e.def.score);
    assert.ok(g.events.some(ev => ev.type === 'kill'));
});

test('a walking player is stopped by a wall and slides along it', () => {
    const g = C.newGame(5), w = g.world;
    const to = C.slide(w, g.player.x, g.player.z, 0, 0, .3);
    assert.equal(to.x, g.player.x);
    let moved = 0;
    for (let k = 0; k < 400; k++) { const m = C.walk(g, .1, 0); moved += m.x; }
    assert.ok(moved < 400 * .1, 'a long walk east ends at a wall');
    assert.equal(C.blocked(w, g.player.x, g.player.z, .3), false, 'and never inside it');
});

test('a creature that sees you comes and hurts you; a dead player ends the round', () => {
    const g = C.newGame(6); C.begin(g);
    g.world.tiles.fill(0); g.enemies = [];
    const e = C.addEnemy(g, 'cinderling', g.player.x + 5, g.player.z, false);
    let woke = false;
    for (let t = 0; t < 8 && g.phase === 'play'; t += .05) { C.step(g, .05); if (g.events.some(ev => ev.type === 'wake')) woke = true; }
    assert.ok(woke, 'it noticed you');
    assert.ok(g.player.hp < C.MAX_HP, 'it reached you and bit');
    for (let k = 0; k < 30 && g.phase === 'play'; k++) { C.step(g, .7); }
    assert.equal(g.phase, 'dead');
    assert.equal(g.player.alive, false);
    C.retry(g);
    assert.equal(g.phase, 'ready'); assert.equal(g.player.hp, C.MAX_HP); assert.equal(g.deaths, 1);
});

test('a fireball hurts only if it reaches you, and a wall eats it', () => {
    const g = C.newGame(7); C.begin(g);
    g.world.tiles.fill(0); g.enemies = [];
    g.balls.push({ x: g.player.x - 3, y: g.player.y - .4, z: g.player.z, vx: 6, vy: 0, vz: 0, dmg: 12, ttl: 5, id: 99 });
    for (let t = 0; t < 1; t += .05) C.step(g, .05);
    assert.equal(g.player.hp, C.MAX_HP - 12);
    g.player.inv = 0; g.player.hp = C.MAX_HP;
    g.balls.push({ x: g.player.x - 3, y: g.player.y + 1.0, z: g.player.z, vx: 6, vy: 0, vz: 0, dmg: 12, ttl: 5, id: 100 });   // sails over your head
    for (let t = 0; t < 1; t += .05) C.step(g, .05);
    assert.equal(g.player.hp, C.MAX_HP, 'ducking works');
});

test('the key opens the exit, and taking it springs an ambush', () => {
    const g = C.newGame(8); C.begin(g);
    const w = g.world, key = g.pickups.find(p => p.type === 'key');
    g.player.x = w.exit.x; g.player.z = w.exit.z;
    C.step(g, .1);
    assert.equal(g.phase, 'play', 'no key, no way out');
    const before = g.enemies.length;
    g.player.x = key.x; g.player.z = key.z;
    C.step(g, .1);
    assert.ok(g.player.key);
    assert.ok(g.enemies.length > before, 'the ambush arrives');
    g.player.x = w.exit.x; g.player.z = w.exit.z;
    C.step(g, .1);
    assert.equal(g.phase, 'cleared');
    C.nextLevel(g);
    assert.equal(g.level, 2); assert.equal(g.phase, 'ready'); assert.equal(g.player.key, false);
});

test('the boss: killing the Furnace King wins the game', () => {
    const g = C.newGame(9); C.startLevel(g, 3); C.begin(g);
    const king = g.enemies.find(e => e.type === 'king');
    assert.ok(king);
    C.damage(g, king, king.def.hp, false);
    assert.equal(g.phase, 'cleared');
    assert.ok(g.events.some(ev => ev.type === 'clear' && ev.won));
    C.nextLevel(g);
    assert.equal(g.phase, 'won');
});

// ── the controllers ───────────────────────────────────────────────────────
const pad = (handedness, axes = [0, 0, 0, 0], held = []) => ({ handedness, gamepad: { axes, buttons: [0, 1, 2, 3, 4].map(i => ({ pressed: held.includes(i), value: held.includes(i) ? 1 : 0 })) } });

test('left thumbstick walks, right thumbstick turns, and rest does nothing', () => {
    const rest = C.readPads([pad('left'), pad('right')], {});
    assert.deepEqual([rest.moveX, rest.moveZ, rest.turn], [0, 0, 0]);
    const walk = C.readPads([pad('left', [0, 0, 0, -1]), pad('right')], {});
    assert.ok(walk.moveZ > .9 && walk.moveX === 0, 'pushing forward walks forward');
    const strafe = C.readPads([pad('left', [0, 0, 1, 0]), pad('right')], {});
    assert.ok(strafe.moveX > .9);
    const turn = C.readPads([pad('left'), pad('right', [0, 0, 1, 0])], {});
    assert.ok(turn.turn > .9 && turn.moveX === 0, 'the right stick never walks');
    const drift = C.readPads([pad('left', [0, 0, .1, -.1]), pad('right')], {});
    assert.equal(drift.moveZ, 0, 'a little stick drift is ignored');
    const old = C.readPads([pad('left', [.8, 0])], {});
    assert.ok(old.moveX > .5, 'a controller that only reports two axes still works');
});

test('each trigger fires the pistol in its own hand', () => {
    const prev = {};
    const a = C.readPads([pad('left', undefined, [0]), pad('right')], prev);
    assert.deepEqual(a.fire, { left: true, right: false }); assert.ok(a.tap);
    const b = C.readPads([pad('left', undefined, [0]), pad('right', undefined, [0])], prev);
    assert.deepEqual(b.fire, { left: true, right: true }); assert.ok(b.tap, 'a new pull on the other hand is a new tap');
    const c = C.readPads([pad('left', undefined, [0]), pad('right', undefined, [0])], prev);
    assert.equal(c.tap, false, 'holding is not tapping');
    const light = C.readPads([{ handedness: 'right', gamepad: { axes: [0, 0, 0, 0], buttons: [{ pressed: false, value: .7 }] } }], {});
    assert.ok(light.fire.right, 'a half-pulled analogue trigger counts');
});

test('clicking the right stick is seen once', () => {
    const prev = {};
    assert.ok(C.readPads([pad('left'), pad('right', undefined, [3])], prev).click);
    assert.equal(C.readPads([pad('left'), pad('right', undefined, [3])], prev).click, false);
    assert.equal(C.readPads([pad('left', undefined, [3]), pad('right')], {}).click, false, 'only the right stick');
});

test('snap turning turns once per push; smooth turning follows the stick', () => {
    const st = {};
    assert.ok(Math.abs(C.turnStep(st, 1, .016, false) - Math.PI / 6) < 1e-9, 'a push turns 30 degrees right');
    assert.equal(C.turnStep(st, 1, .016, false), 0, 'holding it does not keep turning');
    assert.equal(C.turnStep(st, .5, .016, false), 0, 'half way back is still not re-armed');
    C.turnStep(st, 0, .016, false);
    assert.ok(C.turnStep(st, -1, .016, false) < 0, 'then left');
    assert.ok(C.turnStep({}, 1, 1, true) > 1.5, 'smooth turns about 110 degrees a second');
    assert.equal(C.turnStep({}, 0, 1, true), 0);
});

// ── a bot that plays it ───────────────────────────────────────────────────
test('a bot can clear all three levels, so every level can be done', () => {
    let won = 0;
    for (const seed of [1, 2, 3, 4]) if (play(seed, 700).won) won++;
    assert.ok(won >= 3, `the bot won ${won} of 4`);
});
