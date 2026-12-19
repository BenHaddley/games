// A big screen's delayed replay of a rescue (bouncingbabies-mirror.js), driven directly - no page,
// no PeerJS, a virtual clock - against a stand-in for the phone that owns the game.
//
// What these pin down:
//  • the screen draws EXACTLY where the phone had the baby (not "close"), over a laggy link;
//  • the clock never runs backward and never slews more than a few percent;
//  • a correction glides instead of jumping.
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
    const viewer = BBMirror.create();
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
        const host = makeHost(7), link = makeLink(oneWay, jitter, 9), viewer = BBMirror.create();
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
    const host = makeHost(7), link = makeLink(130, 120, 5), viewer = BBMirror.create();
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

test('a duplicate move is ignored, and a new round forgets the last one\'s clock', () => {
    const host = makeHost(7);
    const viewer = BBMirror.create();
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

test('a late move is corrected by gliding, not by a jump', () => {
    // The first baby's second net comes around with the net in the wrong lane. The host's
    // player taps 50ms after it lands - a late catch, so the baby leaves the net then.
    // That move (and the keyframes after it) reach the spectator only 300ms later, after a
    // stall, so the spectator has been showing the baby still waiting at the net. When the
    // news arrives the baby has to be a little way along its flight: it must slide there.
    const host = makeHost(7);
    const link = makeLink(100, 0, 1);
    const viewer = BBMirror.create();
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
