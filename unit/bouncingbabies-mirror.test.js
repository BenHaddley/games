// The phone's and the spectator's replay of the host's world (bouncingbabies-mirror.js),
// driven directly - no page, no PeerJS, a virtual clock - against a stand-in host.
//
// What these pin down, each of which was a real defect in the first version:
//  • a spectator draws EXACTLY where the host had the baby (not "close"), over a laggy link;
//  • a phone's tap moves its own net at once, and a second tap before any echo still counts
//    (the old nudge() computed from the last published lane, so the net could not cross
//    two lanes in under two round trips);
//  • the clock never runs backward and never slews more than a few percent (the old one
//    steered ±20% off a single noisy ping);
//  • a correction glides instead of jumping;
//  • the phone's clock follows the fastest UP-link, not the lowest round trip.
const assert = require('node:assert/strict');
const test = require('node:test');
const G = require('../bouncingbabies-play.js');
const BBMirror = require('../bouncingbabies-mirror.js');

const FRAME = 1000 / 60;

// A stand-in for the TV: owns the game, numbers the net moves, makes keyframes.
function makeHost(seed = 7, ids = ['a']) {
    const pilots = ids.map((id, slot) => ({ id, slot, name: id.toUpperCase(), game: G.create(seed), ack: 0 }));
    let en = 0;
    const moves = [];
    return {
        pilots, moves,
        get t() { return pilots[0].game.time; },
        step(dt) { for (const p of pilots) G.step(p.game, dt); },
        // a net move, applied at the pilot's current sim time; returns the tiny message to broadcast
        move(id, lane, seq) {
            const p = pilots.find(x => x.id === id);
            if (seq) p.ack = Math.max(p.ack, seq);
            if (!G.move(p.game, lane)) return null;
            en++;
            moves.push({ id, t: p.game.laneSince, lane });
            return { k: 'move', id, lane, t: p.game.laneSince, n: en, seq: p.ack };
        },
        keyframe(round = 1) {
            return JSON.parse(JSON.stringify({ round, t: this.t, en, self: null,
                sims: pilots.map(p => ({ id: p.id, slot: p.slot, name: p.name, logo: '', forfeit: false, ack: p.ack, game: G.wire(p.game) })) }));
        },
        // the world as it truly was at sim time T, rebuilt independently from the move log
        truthAt(id, T) {
            const g = G.create(seed);
            for (const m of moves.filter(x => x.id === id && x.t <= T)) {
                if (m.t > g.time) G.step(g, m.t - g.time);
                G.move(g, m.lane);
            }
            if (T > g.time) G.step(g, T - g.time);
            return g;
        }
    };
}

// the player: put the net where the soonest baby lands, a beat before it does
function plan(game) {
    const next = game.babies.filter(b => b.leg < 3).sort((a, b) => (a.start + a.legMs[a.leg]) - (b.start + b.legMs[b.leg]))[0];
    return next && game.time >= next.start + next.legMs[next.leg] - .45 ? next.leg : null;
}

// a link: fixed latency + deterministic jitter, in order (a late message holds up the rest)
function makeLink(oneWayMs, jitterMs = 0, seed = 1) {
    let rng = seed, last = 0;
    const queue = [];
    return {
        send(now, fn) {
            rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
            const at = Math.max(last, now + oneWayMs + (rng / 4294967296) * jitterMs);
            last = at;
            queue.push({ at, fn });
        },
        // each message is handed the wall time it really arrived at
        deliver(now) {
            while (queue.length && queue[0].at <= now) { const m = queue.shift(); m.fn(m.at); }
        }
    };
}

const shown = (world, baby) => {
    const p = G.pointFor(baby, world.time);
    const glide = world.shift && world.shift[baby.born];
    if (glide) { const k = Math.exp(-(world.time - glide.at) / .12); p.x += glide.dx * k; p.y += glide.dy * k; }
    return p;
};

test('a spectator over a 140ms link draws exactly where the host had every baby, and never needs a correction', () => {
    const host = makeHost(7);
    const link = makeLink(140, 25, 3);
    const viewer = BBMirror.create('viewer');
    let worst = 0, compared = 0, corrections = 0, lastKey = -1e9;
    for (let w = 0; w < 40000; w += FRAME) {
        host.step(1 / 60);
        const want = plan(host.pilots[0].game);
        if (want !== null && want !== host.pilots[0].game.lane) {
            const msg = host.move('a', want);
            if (msg) link.send(w, () => viewer.move(msg));
        }
        // a keyframe twice a second, as the host publishes
        if (w - lastKey >= 500) { lastKey = w; const kf = host.keyframe(); link.send(w, at => viewer.adopt(kf, at)); }
        link.deliver(w);
        const out = viewer.advance(w + 3);
        if (!out.ready || w < 4000) continue;
        const world = out.worlds[0].game;
        if (world.shift && Object.keys(world.shift).length) corrections++;
        const truth = host.truthAt('a', world.time);
        assert.equal(world.babies.length, truth.babies.length, 'airborne babies at sim t=' + world.time.toFixed(3));
        for (const baby of world.babies) {
            const twin = truth.babies.find(b => b.born === baby.born);
            assert.ok(twin, 'baby ' + baby.born + ' exists in the truth');
            const a = G.pointFor(baby, world.time), b = G.pointFor(twin, truth.time);
            worst = Math.max(worst, Math.hypot(a.x - b.x, a.y - b.y));
            compared++;
        }
    }
    assert.ok(compared > 500, 'compared ' + compared + ' frames');
    assert.ok(worst < 1e-6, 'worst difference from the host was ' + worst + 'px');
    assert.equal(corrections, 0, 'a spectator whose playout delay covers its link is never corrected');
    assert.ok(viewer.stats.delay >= BBMirror.MIN_DELAY && viewer.stats.delay < .2, 'playout delay settled at ' + viewer.stats.delay);
});

test('a spectator on its own wifi keeps almost no delay; a laggy one buys more', () => {
    const delays = {};
    for (const [name, oneWay, jitter] of [['lan', 2, 1], ['wan', 125, 20], ['bad', 160, 160]]) {
        const host = makeHost(7), link = makeLink(oneWay, jitter, 9), viewer = BBMirror.create('viewer');
        let last = -1e9;
        for (let w = 0; w < 30000; w += FRAME) {
            host.step(1 / 60);
            if (w - last >= 500) { last = w; const kf = host.keyframe(); link.send(w, at => viewer.adopt(kf, at)); }
            link.deliver(w);
            viewer.advance(w);
        }
        delays[name] = viewer.stats.delay;
    }
    assert.ok(delays.lan <= .08, 'a LAN spectator trails the host by only ' + delays.lan);
    assert.ok(delays.bad > delays.lan + .1, 'a jittery link buys a deeper buffer: ' + JSON.stringify(delays));
    assert.ok(delays.bad <= BBMirror.MAX_DELAY);
});

test('the clock never runs backward and never slews more than a few percent - even when the host\'s own clock stops', () => {
    // (the host here plays no one in, so its game ends ~40s in and its sim clock stands still while the wall clock runs on)
    const host = makeHost(7), link = makeLink(130, 120, 5), viewer = BBMirror.create('viewer');
    let last = -1e9, prevR = null, prevW = null, worst = 0;
    for (let w = 0; w < 60000; w += FRAME) {
        host.step(1 / 60);
        if (w - last >= 500) { last = w; const kf = host.keyframe(); link.send(w, at => viewer.adopt(kf, at)); }
        link.deliver(w);
        const heldBefore = viewer.stats.holds;
        viewer.advance(w);
        if (viewer.time === null) continue;
        if (prevR !== null) {
            assert.ok(viewer.time >= prevR, 'R went backward at w=' + w);
            // a deliberate stand-still is a rate of 0; everything else must stay within the slew limit
            if (viewer.stats.holds === heldBefore) worst = Math.max(worst, Math.abs((viewer.time - prevR) / ((w - prevW) / 1000) - 1));
        }
        prevR = viewer.time; prevW = w;
    }
    assert.ok(worst <= BBMirror.MAX_SLEW + 1e-6, 'fastest slew was ' + (worst * 100).toFixed(1) + '%');
    assert.equal(viewer.stats.resyncs, 0, 'a jittery link slews; it does not need to jump');
    assert.ok(viewer.stats.holds > 0, 'the stalled host clock made the spectator stand still rather than rewind');
});

test('a tap moves the phone\'s own net at once, and a second tap before any echo still counts', () => {
    const host = makeHost(7);
    const phone = BBMirror.create('phone');
    host.step(2);
    const kf = host.keyframe(); kf.self = 'a';
    phone.adopt(kf, 1000, 'a');
    phone.pong({ at: 900, t: host.t }, 1100);
    phone.advance(1100);
    assert.equal(phone.laneOf(), 0);
    const first = phone.tap(1, 1100);
    assert.equal(phone.laneOf(), 1, 'the net moved this instant, with no round trip');
    const second = phone.tap(2, 1130);
    assert.equal(phone.laneOf(), 2, 'a second tap 30ms later crosses to the far lane');
    assert.deepEqual([first.seq, second.seq], [1, 2]);
    assert.equal(phone.tap(2, 1140), null, 'tapping the lane you are in sends nothing');
    // a keyframe from before the host heard either tap must not undo them
    const stale = host.keyframe(); stale.self = 'a';
    phone.adopt(stale, 1200, 'a');
    phone.advance(1210);
    assert.equal(phone.laneOf(), 2, 'unacknowledged taps are replayed over the host\'s keyframe');
    // once the host has acknowledged them, its keyframe is the truth
    host.move('a', 1, 1); host.move('a', 2, 2);
    const acked = host.keyframe(); acked.self = 'a';
    phone.adopt(acked, 1400, 'a');
    phone.advance(1410);
    assert.equal(phone.laneOf(), 2);
    assert.equal(phone._m.pilots.get('a').pending.length, 0, 'acknowledged taps are forgotten');
});

test('a tap the host never acknowledged is dropped after a few seconds instead of replayed forever', () => {
    const host = makeHost(7);
    const phone = BBMirror.create('phone');
    host.step(2);
    const kf = host.keyframe();
    phone.adopt(kf, 1000, 'a');
    phone.pong({ at: 900, t: host.t }, 1100);
    phone.advance(1100);
    phone.tap(2, 1100);
    // the link was down: nothing came back for six seconds, then the host's keyframe does
    host.step(6);
    const later = host.keyframe();
    phone.adopt(later, 7200, 'a');
    phone.pong({ at: 7100, t: host.t }, 7200);
    phone.advance(7210);
    assert.equal(phone.laneOf(), host.pilots[0].game.lane, 'the lost tap does not move the net after a reconnect');
});

test('a phone keeps only its own pilot; a spectator keeps all of them in seat order', () => {
    const host = makeHost(7, ['a', 'b', 'c']);
    host.step(2);
    const kf = host.keyframe();
    const phone = BBMirror.create('phone'), viewer = BBMirror.create('viewer');
    phone.adopt(kf, 1000, 'b');
    viewer.adopt(kf, 1000);
    phone.pong({ at: 900, t: host.t }, 1100);
    assert.deepEqual(phone.advance(1100).worlds.map(w => w.id), ['b']);
    assert.deepEqual(viewer.advance(1100).worlds.map(w => w.id), ['a', 'b', 'c']);
});

test('a duplicate move is ignored, and a new round forgets the last one\'s clock', () => {
    const host = makeHost(7);
    const viewer = BBMirror.create('viewer');
    host.step(5);
    viewer.adopt(host.keyframe(1), 5000);
    const msg = host.move('a', 2);
    viewer.move(msg); viewer.move(msg);
    assert.equal(viewer._m.pilots.get('a').moves.length, 1);
    // round 2 starts the host's clock again from zero
    const fresh = makeHost(9);
    fresh.step(.5);
    viewer.adopt(fresh.keyframe(2), 6000);
    viewer.advance(6000);
    assert.ok(viewer.time < 2, 'the clock restarted with the round (' + viewer.time + ')');
    assert.equal(viewer._m.pilots.get('a').moves.length, 0);
});

test('the phone aims at the fastest UP-link, not the lowest round trip', () => {
    // The clocks differ by a constant, so h - w0 is (that constant + the ping's up-link delay);
    // the smallest one is the ping whose trip up was quickest - which is what a tap needs.
    // Ping 1: quick round trip but a slow trip UP (100ms of its 120). Ping 2: a slow round
    // trip (300ms) but only 40ms of it going up.
    const phone = BBMirror.create('phone');
    const host = makeHost(7); host.step(1);
    const kf = host.keyframe(); phone.adopt(kf, 5000, 'a');
    phone.pong({ at: 5000, t: 20.100 }, 5120);      // up 100ms, rtt 120
    phone.pong({ at: 6000, t: 21.040 }, 6300);      // up 40ms, rtt 300
    phone.advance(6400);
    const expectUp = 21.040 + (6400 - 6000) / 1000;         // the ping with the fastest way up
    const byRtt = 20.100 + (6400 - 5000) / 1000;            // what picking the lowest RTT would give
    assert.ok(Math.abs(phone.time - expectUp) < .003, 'R=' + phone.time + ' expected ' + expectUp + ' (not ' + byRtt + ')');
    assert.ok(Math.abs(expectUp - byRtt) > .05, 'the two choices genuinely differ');
});

test('a late move is corrected by gliding, not by a jump', () => {
    // The first baby's second net comes around with the net in the wrong lane. The host's
    // player taps 50ms after it lands - a late catch, so the baby leaves the net then.
    // That move (and the keyframes after it) reach the spectator only 300ms later, after a
    // stall, so the spectator has been showing the baby still waiting at the net. When the
    // news arrives the baby has to be a little way along its flight: it must slide there.
    const host = makeHost(7);
    const link = makeLink(100, 0, 1);
    const viewer = BBMirror.create('viewer');
    const g = host.pilots[0].game;
    let kfSent = -1e9, held = [], releaseAt = null, tapped = false;
    let prev = null, worstJump = 0, correction = 0;
    for (let w = FRAME; w < 20000; w += FRAME) {
        host.step(1 / 60);
        const baby = g.babies[0];
        // a baby on its way to the second net: wait for it to land, then tap 50ms late
        if (!tapped && baby && baby.leg === 1 && g.time >= baby.start + baby.legMs[1] + .05) {
            tapped = true;
            const msg = host.move('a', 1);
            held.push(at => viewer.move(msg));
            releaseAt = w + 300;
        }
        if (w - kfSent >= 500) {
            kfSent = w;
            const kf = host.keyframe();
            if (tapped) held.push(at => viewer.adopt(kf, at)); else link.send(w, at => viewer.adopt(kf, at));
        }
        link.deliver(w);
        if (releaseAt !== null && w >= releaseAt) { for (const fn of held) fn(w); held = []; releaseAt = null; }
        const out = viewer.advance(w);
        if (!out.ready) continue;
        const world = out.worlds[0].game;
        const first = world.babies.find(b => b.born === 1.5);
        if (!first) continue;
        const sh = world.shift && world.shift[first.born];
        if (sh) correction = Math.max(correction, Math.hypot(sh.dx, sh.dy));
        const p = shown(world, first);
        if (prev && prev.born === first.born && prev.leg === first.leg) worstJump = Math.max(worstJump, Math.hypot(p.x - prev.p.x, p.y - prev.p.y));
        prev = { born: first.born, leg: first.leg, p };
    }
    assert.ok(tapped, 'the scenario ran');
    assert.ok(correction > 5, 'the late move forced a correction of ' + correction.toFixed(1) + 'px');
    // an un-smoothed correction is one frame of `correction` px; the baby also flies ~1.5px a frame anyway
    assert.ok(worstJump < correction / 2 + 2, 'the biggest single-frame move was ' + worstJump.toFixed(1) + 'px for a ' + correction.toFixed(1) + 'px correction');
});

test('a keyframe from an older host (no round, clock, move count or acks) still draws', () => {
    // GitHub Pages caches HTML for minutes, so right after a deploy a phone can meet a TV that is
    // still running the previous scripts. It should show something sensible, not nothing.
    const host = makeHost(7);
    host.step(3);
    const old = host.keyframe();
    for (const key of ['round', 't', 'en']) delete old[key];
    for (const sim of old.sims) delete sim.ack;
    for (const role of ['viewer', 'phone']) {
        const mirror = BBMirror.create(role);
        mirror.adopt(old, 1000, 'a');
        let out = mirror.advance(1000);
        assert.equal(out.ready, true, role + ' has a world to draw');
        out = mirror.advance(1500);
        assert.ok(out.worlds[0].game.time >= 2.5, role + ' time moves on (' + out.worlds[0].game.time + ')');
    }
});
