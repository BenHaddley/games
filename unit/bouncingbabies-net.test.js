// Bouncing Babies on a bad network, without a network: the real page scripts run on a virtual
// clock behind a model of the wire (sim/bouncingbabies-net.js). It exists because the failure
// that shipped - three devices, a TV in Minnesota, a phone and a laptop in New Zealand,
// "unplayable" - cannot happen on one machine, where every link is a 2ms loopback.
//
// Every number below was measured on the ORIGINAL code with the same scenarios and seeds, and
// each threshold is set so that code fails it:
//
//                                   before                         after
//   phone: tap -> net moves         213-244 ms                     17 ms (the next frame)
//   frames where time stood still   77-188 per 60s (even on LAN)   0
//   relay: visible jumps / minute   13                             <1
//   relay: worst single jump        16 px                          3 px
//   playback speed (relay)          0.80x - 1.14x                  0.99x - 1.005x
//   phantom MISS splats (8 games)   59                             8
//
// To see the numbers yourself:  node sim/bouncingbabies-net.js        (all profiles)
//                               BB_SIM_ROOT=<old checkout> node ...   (compare with old code)
const assert = require('node:assert/strict');
const test = require('node:test');
const { runScenario, PROFILES, pack } = require('../sim/bouncingbabies-net.js');
const G = require('../bouncingbabies-play.js');

const SEEDS = [1, 2, 3];
const SECONDS = 60;
const both = (profile, seed, extra = {}) => runScenario({ profile, viewer: profile, seconds: SECONDS, seed, ...extra });

test('on the same wifi nothing jitters: no stalls, no jumps, speed exactly 1x', () => {
    for (const seed of SEEDS) {
        const r = both('lan', seed);
        for (const [name, d] of Object.entries(r.devices)) {
            const where = name + ' seed ' + seed;
            assert.ok(d.frames > 1000, where + ': drew ' + d.frames + ' frames');
            assert.equal(d.stalls, 0, where + ': frames where time stood still or lurched');
            // Multi-height first-legs (low/mid/high windows) make a baby’s Y path
            // steeper, so a phone a few ms off the host can show one small
            // correction per minute. Still far below the pre-mirror-fix 13/min.
            assert.ok(d.jumps <= 1, where + ': visible jumps ' + d.jumps);
            assert.ok(d.jumpMax <= 3, where + ': worst frame-to-frame correction ' + d.jumpMax + 'px');
            assert.ok(d.rateP05 >= .99 && d.rateP95 <= 1.01, where + ': playback speed ' + d.rateP05 + '-' + d.rateP95);
            assert.equal(d.savedDips, 0, where + ': the SAVED counter went down');
        }
    }
});

for (const profile of ['nz', 'relay', 'cellular']) {
    test(PROFILES[profile].label + ' (laptop and phone both remote): spectators and phone stay smooth', () => {
        for (const seed of SEEDS) {
            const r = both(profile, seed);
            const laptop = r.devices.Laptop, phone = r.devices.Phone;
            assert.ok(laptop.frames > 1000 && phone.frames > 1000, 'both screens drew the round');

            // the spectator: a delayed but exact replay
            assert.equal(laptop.stalls, 0, profile + ' seed ' + seed + ': laptop frames where time stood still');
            assert.ok(laptop.jumps <= 3, profile + ' seed ' + seed + ': laptop jumps ' + laptop.jumps);
            assert.ok(laptop.jumpMax <= 8, profile + ' seed ' + seed + ': laptop worst jump ' + laptop.jumpMax + 'px');
            assert.ok(laptop.rateP05 >= .92 && laptop.rateP95 <= 1.08, profile + ' seed ' + seed + ': laptop speed ' + laptop.rateP05 + '-' + laptop.rateP95);
            assert.equal(laptop.savedDips, 0);

            // the phone: ahead of the host, and its own net answers at once
            assert.equal(phone.stalls, 0, profile + ' seed ' + seed + ': phone frames where time stood still');
            assert.ok(phone.jumps <= 10, profile + ' seed ' + seed + ': phone jumps ' + phone.jumps);
            assert.ok(phone.jumpMax <= 10, profile + ' seed ' + seed + ': phone worst jump ' + phone.jumpMax + 'px');
            assert.ok(phone.rateP05 >= .95 && phone.rateP95 <= 1.05, profile + ' seed ' + seed + ': phone speed ' + phone.rateP05 + '-' + phone.rateP95);
            assert.equal(phone.savedDips, 0);
            assert.ok(phone.netEchoMs && phone.netEchoMs.p50 <= 40,
                profile + ' seed ' + seed + ': a tap moved the phone\'s own net after ' + (phone.netEchoMs && phone.netEchoMs.p50) + 'ms (it was 213-244ms: a full round trip)');
        }
    });
}

test('a TV whose frames hitch does not make the other screens stutter', () => {
    // 5% of the TV's frames take 90ms longer: a weak smart-TV browser. The old spectator clock
    // pinned itself at 0.8x and stalled; the host's sim clock must keep time and the mirrors follow.
    for (const seed of [1, 2]) {
        const r = runScenario({ seconds: SECONDS, seed, devices: [
            { name: 'TV', role: 'tv', profile: 'lan', jankP: .05, jankMs: 90 },
            { name: 'Laptop', role: 'viewer', profile: 'nz' },
            { name: 'Phone', role: 'phone', profile: 'nz', slot: 0, human: true }] });
        for (const name of ['Laptop', 'Phone']) {
            const d = r.devices[name];
            assert.equal(d.stalls, 0, name + ' seed ' + seed + ': stalls');
            assert.ok(d.jumpMax <= 10, name + ' seed ' + seed + ': worst jump ' + d.jumpMax + 'px');
            assert.ok(d.rateP05 >= .9 && d.rateP95 <= 1.1, name + ' seed ' + seed + ': speed ' + d.rateP05 + '-' + d.rateP95);
        }
    }
});

test('the host\'s own clock advances one frame per frame, however taps arrive between them', () => {
    // Taps are applied at the instant they arrive (the world is stepped up to "now" first); the
    // frame then steps only the remainder. If that double-counted, the host's sim would run fast
    // whenever anyone played - and every mirror, aiming at the host's clock, would chase it.
    const r = both('nz', 2);
    const tv = r._devs.find(d => d.name === 'TV');
    const byFrame = new Map();
    const FRAME = 1000 / 60;
    for (const s of tv.steps) {
        // only the steps the frame loop makes (a tap's own step lands between frames, by design)
        if (Math.abs(s.w / FRAME - Math.round(s.w / FRAME)) > 1e-6) continue;
        byFrame.set(s.w.toFixed(2), Math.max(byFrame.get(s.w.toFixed(2)) ?? -1, s.gt));
    }
    const times = [...byFrame].sort((a, b) => Number(a[0]) - Number(b[0])).map(e => e[1]).filter(t => t > 1);
    assert.ok(times.length > 2000);
    let worst = 0;
    for (let i = 1; i < times.length; i++) worst = Math.max(worst, Math.abs((times[i] - times[i - 1]) * 1000 - FRAME));
    assert.ok(worst < .05, 'the host\'s sim clock steps ' + worst.toFixed(3) + 'ms away from one frame per frame');
});

test('the wire carries moves, not worlds: spectators never ping, a move is a few bytes, views are keyframes', () => {
    const r = both('relay', 1);
    const sent = r._hub.sent;
    const laptopUp = sent.filter(m => m.dev === 'Laptop' && m.direction === 'up');
    assert.deepEqual(laptopUp.map(m => m.type), ['join_viewer'], 'a spectator sends only its join (it used to ping every 2s, each ping re-broadcasting every pilot\'s world to everyone)');
    assert.equal(sent.filter(m => m.dev === 'Laptop' && m.direction === 'down' && m.frame && m.frame.k === 'pong').length, 0, 'a phone\'s ping reply goes to that phone only');
    const moves = sent.filter(m => m.direction === 'down' && m.frame && m.frame.k === 'move');
    assert.ok(moves.length > 20, 'the round had ' + moves.length + ' net moves on the wire');
    assert.ok(Math.max(...moves.map(m => m.bytes)) <= 100, 'a net move is ' + Math.max(...moves.map(m => m.bytes)) + ' bytes');
    const views = sent.filter(m => m.dev === 'Phone' && m.direction === 'down' && m.type === 'view');
    assert.ok(views.length / SECONDS <= 5, 'full views to one phone: ' + (views.length / SECONDS).toFixed(1) + '/s (taps used to trigger one each, from every player)');
    // and the tap messages the phone sends up are tiny
    assert.ok(Math.max(...sent.filter(m => m.dev === 'Phone' && m.type === 'lane').map(m => m.bytes)) <= 60);
});

test('a late-wave keyframe is a fraction of the old full-state publish', () => {
    const g = G.create(5);
    // Play deep into the five-wave campaign so launches[] would have grown if we still sent it.
    for (let i = 0; i < 60 * 60 * 6 && g.phase === 'playing' && g.wave < G.WIN_WAVE; i++) {
        const next = g.babies.filter(b => b.leg < 3).sort((a, b) => (a.start + a.legMs[a.leg]) - (b.start + b.legMs[b.leg]))[0];
        if (next) G.move(g, next.leg);
        G.step(g, 1 / 60);
    }
    assert.ok(g.wave >= 3, 'reached wave ' + g.wave);
    // Force the launch log to look like the old bug (growing forever) so wire() still proves it strips it.
    while (g.launches.length < 80) g.launches.push(g.launches.length * 0.4);
    const seen = { warn: new Set() };
    const full = pack(g, seen).n, kept = pack(G.wire(g), seen).n;
    assert.ok(kept < full * .6, 'a pilot\'s keyframe is ' + kept + ' bytes against ' + full + ' (the launch log alone grew all game)');
});
