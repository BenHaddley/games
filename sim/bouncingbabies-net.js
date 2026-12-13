// Bouncing Babies over a bad network, without a network.
//
//   node sim/bouncingbabies-net.js                 # every profile, one table
//   node sim/bouncingbabies-net.js --profile=nz    # one profile, detail
//   node sim/bouncingbabies-net.js --seconds=60 --seed=7 --viewer=nz
//
// The real scripts the page loads (retro-rooms.js, bouncingbabies-play.js,
// bouncingbabies.js — read straight out of bouncingbabies.html's <script> tags,
// so a new file added there is picked up) run UNMODIFIED, one vm sandbox per
// device, on one shared VIRTUAL clock. Only the plumbing under them is faked:
// the DOM, PeerJS (hostPeer/joinPeer + a wire that has latency, jitter, loss
// with head-of-line blocking, and a bandwidth queue) and a few common.js
// helpers. That makes a 60-second three-continent game take ~1s of CPU and be
// exactly reproducible from a seed.
//
// WHAT IS MEASURED is what each screen actually DRAWS: draw() asks
// BouncingBabies.pointFor() for every baby on every frame, so wrapping that one
// function logs the position every screen showed, the sim time it was showing,
// and which board it was on — with no hooks in the game itself. The host TV's
// own drawing is the truth; every other screen is scored against it at the same
// wall-clock instant. A bot "human" plays the phone using ONLY what that phone's
// screen shows (the net it sees, the babies it sees), with a human reaction
// time, so input lag costs it real catches.
//
// Why a sim and not a real room: the failure is a function of latency, and two
// browsers on one machine have none (they connect 🏠 over loopback). The e2e
// suite can't reproduce Minnesota ↔ New Zealand; this can, on demand, in CI.
'use strict';
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

// BB_SIM_ROOT points the whole simulation at another checkout (say, `git worktree add` of an
// older commit) so a fix can be compared with the code it replaced, metric for metric.
const ROOT = process.env.BB_SIM_ROOT || path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');

// ── deterministic randomness ────────────────────────────────────────────────
function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// ── the virtual clock ───────────────────────────────────────────────────────
function makeWorld(seed) {
    const rand = mulberry32(seed);
    const heap = [];
    let now = 0;
    let seq = 0;
    const less = (a, b) => a.t < b.t || (a.t === b.t && a.s < b.s);
    function push(e) {
        heap.push(e);
        let i = heap.length - 1;
        while (i > 0) {
            const p = (i - 1) >> 1;
            if (!less(heap[i], heap[p])) break;
            [heap[i], heap[p]] = [heap[p], heap[i]];
            i = p;
        }
    }
    function pop() {
        const top = heap[0];
        const last = heap.pop();
        if (heap.length) {
            heap[0] = last;
            let i = 0;
            for (;;) {
                const l = i * 2 + 1, r = l + 1;
                let m = i;
                if (l < heap.length && less(heap[l], heap[m])) m = l;
                if (r < heap.length && less(heap[r], heap[m])) m = r;
                if (m === i) break;
                [heap[i], heap[m]] = [heap[m], heap[i]];
                i = m;
            }
        }
        return top;
    }
    const world = {
        get now() { return now; },
        rand,
        gauss() { return (rand() + rand() + rand() + rand() - 2) * 1.7320508; },   // ≈ N(0,1)
        at(t, fn) { const e = { t: Math.max(t, now), s: seq++, fn, dead: false }; push(e); return e; },
        after(d, fn) { return world.at(now + d, fn); },
        run(until) {
            while (heap.length && heap[0].t <= until) {
                const e = pop();
                if (e.dead) continue;
                now = e.t;
                e.fn();
            }
            now = until;
        }
    };
    return world;
}

// ── the wire ────────────────────────────────────────────────────────────────
// PeerJS packs every message with BinaryPack (msgpack-alike) the moment send()
// is called. This reproduces its SIZES, and its one data-mangling quirk:
// undefined becomes null. Both matter — size drives the queue, and a null where
// a default parameter expected undefined is a real class of bug.
function pack(v, seen) {
    if (v === undefined || v === null) return { n: 1, v: null };
    switch (typeof v) {
        case 'boolean': return { n: 1, v };
        case 'number': {
            if (!Number.isFinite(v)) seen.warn.add('non-finite number on the wire: ' + v);
            if (Math.floor(v) !== v) return { n: 9, v };
            const a = v >= 0 ? v : -v - 1;
            return { n: a < 32 ? 1 : a < 256 ? 2 : a < 65536 ? 3 : a < 4294967296 ? 5 : 9, v };
        }
        case 'string': {
            const len = Buffer.byteLength(v);
            return { n: (len < 16 ? 1 : len < 65536 ? 3 : 5) + len, v };
        }
        default: {
            if (Array.isArray(v)) {
                let n = v.length < 16 ? 1 : v.length < 65536 ? 3 : 5;
                const out = v.map(item => { const p = pack(item, seen); n += p.n; return p.v; });
                return { n, v: out };
            }
            const keys = Object.keys(v);
            let n = keys.length < 16 ? 1 : keys.length < 65536 ? 3 : 5;
            const out = {};
            for (const k of keys) {
                const kp = pack(k, seen), vp = pack(v[k], seen);
                n += kp.n + vp.n;
                out[k] = vp.v;
            }
            return { n, v: out };
        }
    }
}

// One direction of one connection. Reliable + ordered, like a PeerJS data
// channel: a late message holds up everything behind it (head-of-line
// blocking), which is exactly what a lossy long-haul link does to a game.
function makeLink(world, profile, stats) {
    const p = { oneWay: 2, jitter: 0, spikeP: 0, spikeMs: 0, lossP: 0, rto: 0, kbps: 1e6, stallEvery: 0, stallMs: 0, ...profile };
    let freeAt = 0;
    let lastArrive = 0;
    // Stalls (a wifi roam, a cell hand-off): windows when nothing gets through,
    // after which everything held up arrives in one burst.
    const stalls = [];
    for (let t = world.now; p.stallEvery && t < 900000;) {
        t += p.stallEvery * (.5 + world.rand());
        const len = p.stallMs * (.5 + world.rand());
        stalls.push({ s: t, e: t + len });
        t += len;
    }
    return {
        queuedBytes() { return Math.max(0, freeAt - world.now) * p.kbps / 8; },
        send(bytes, deliver) {
            const now = world.now;
            const start = Math.max(now, freeAt);
            freeAt = start + bytes * 8 / p.kbps;           // ms: kbps = bits per ms
            let lat = p.oneWay + Math.max(-p.oneWay * .6, world.gauss() * p.jitter);
            if (p.spikeP && world.rand() < p.spikeP) lat += p.spikeMs * (.5 + world.rand());
            // Loss on sparse traffic is healed by a timeout, not a fast retransmit.
            if (p.lossP && world.rand() < p.lossP) lat += p.rto || Math.max(300, p.oneWay * 5);
            let arrive = freeAt + lat;
            for (const w of stalls) if (arrive >= w.s && arrive < w.e) arrive = w.e;
            arrive = Math.max(arrive, lastArrive + .01);          // in-order delivery
            lastArrive = arrive;
            stats.messages++;
            stats.bytes += bytes;
            stats.maxBytes = Math.max(stats.maxBytes, bytes);
            stats.maxQueueMs = Math.max(stats.maxQueueMs, start - now);
            stats.latencies.push(arrive - now);
            world.at(arrive, deliver);
        }
    };
}

// Where each device lives, as a one-way profile to the host (Minnesota).
// kbps is bits per millisecond (= kilobit/s), up and down from the host's point of view.
const PROFILES = {
    lan:      { label: 'same wifi (the dev laptop)', up: { oneWay: 2 }, down: { oneWay: 2 } },
    direct:   { label: 'NZ ↔ MN, direct, clean', up: { oneWay: 115, jitter: 4, kbps: 4000 }, down: { oneWay: 115, jitter: 4, kbps: 20000 } },
    nz:       { label: 'NZ phone ↔ MN, typical wifi/4G', up: { oneWay: 125, jitter: 22, spikeP: .02, spikeMs: 160, kbps: 2500 }, down: { oneWay: 125, jitter: 22, spikeP: .02, spikeMs: 160, kbps: 12000 } },
    relay:    { label: 'NZ ↔ MN through a TURN relay', up: { oneWay: 165, jitter: 35, spikeP: .03, spikeMs: 220, lossP: .012, kbps: 2000 }, down: { oneWay: 165, jitter: 35, spikeP: .03, spikeMs: 220, lossP: .012, kbps: 8000 } },
    cellular: { label: 'NZ on a poor 4G cell', up: { oneWay: 140, jitter: 55, spikeP: .05, spikeMs: 260, lossP: .02, stallEvery: 9000, stallMs: 450, kbps: 1200 }, down: { oneWay: 140, jitter: 55, spikeP: .05, spikeMs: 260, lossP: .02, stallEvery: 9000, stallMs: 450, kbps: 5000 } }
};

// ── a fake DOM, just deep enough for the game ───────────────────────────────
let ctxSerial = 0;
function makeContext(dev) {
    const id = ctxSerial++;
    return {
        id, fillStyle: '', font: '', textAlign: '', globalAlpha: 1, lane: null, board: -1,
        save() {}, restore() {}, fillText(text) { dev.onText(this, String(text)); },
        fillRect(x, y, w, h) {
            // draw() always opens a frame with one full-canvas black rect.
            if (w === 320 && h === 200 && x === 0 && y === 0) dev.onFrameStart(this);
            // The active net lane is the one cyan 32px bar under the floor.
            else if (w === 32 && h === 1 && y === 192 && this.fillStyle === '#55f5ff') dev.onLane(this, [45, 135, 225].indexOf(x));
        }
    };
}

function makeElement(dev, id) {
    const el = {
        id, hidden: false, textContent: '', innerHTML: '', value: '', checked: false, className: '', dataset: {}, style: {},
        children: [], attrs: {}, onclick: null, onchange: null, onpointerdown: null,
        classList: {
            _s: new Set(),
            toggle(c, on) { if (on === undefined ? !this._s.has(c) : on) this._s.add(c); else this._s.delete(c); },
            add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, contains(c) { return this._s.has(c); }
        },
        setAttribute(k, v) { this.attrs[k] = v; }, addEventListener() {}, focus() {}, matches() { return false; },
        append(...c) { this.children.push(...c); }, replaceChildren(...c) { this.children = c; },
        querySelectorAll(sel) { return id === 'pad' && sel === 'button' ? dev.padButtons : []; },
        getContext() { return (this._ctx = this._ctx || makeContext(dev)); }
    };
    return el;
}

// ── one device: a browser tab, simulated ────────────────────────────────────
const PRELUDE = `
    var _hbTimer = null;
    function startHeartbeat(fn, ms) { stopHeartbeat(); try { fn(); } catch (_) {} _hbTimer = setInterval(() => { try { fn(); } catch (_) {} }, ms || 4000); }
    function stopHeartbeat() { if (_hbTimer) { clearInterval(_hbTimer); _hbTimer = null; } }
`;

// The page's own local scripts, in order, minus the shared files that are faked here.
function pageScripts(htmlFile) {
    const faked = new Set(['common.js', 'p2p.js', 'audio.js']);
    return [...read(htmlFile).matchAll(/<script[^>]*\ssrc="([^"?]+)(?:\?[^"]*)?"[^>]*>/g)]
        .map(m => m[1]).filter(src => !/^https?:/.test(src) && !faked.has(src));
}

function makeDevice(world, hub, name, opts = {}) {
    const dev = {
        name, world, role: opts.role, slot: opts.slot ?? 0, clockOffset: opts.clockOffset ?? 1e5 * (1 + hub.devices.length),
        frameMs: opts.frameMs ?? 1000 / 60, jankP: opts.jankP ?? 0, jankMs: opts.jankMs ?? 0,
        rx: [],          // messages that arrived here: {w,type,bytes,syncs}
        samples: [],     // every baby drawn: {w,board,born,leg,x,y,gt}
        texts: [],       // MISS / SAVED / WAVE captions, on change
        lanes: [],       // net lane changes {w, board, lane}
        taps: [],        // {w}
        steps: [],       // every step(): {w, gt, dt} - the sim time each frame reached
        moves: [],       // every BouncingBabies.move() applied to a world here: {w, lane, gt, ok}
        screen: null,    // what the last frame showed (for the bot)
        ctxs: [], padButtons: [], rafQueue: [], ticking: false, tickNo: 0, frameBoards: 0, curCtx: null,
        lastText: new Map(), elements: new Map(), perf: 0
    };
    dev.padButtons = [-1, 1].map(d => ({ dataset: { delta: String(d) }, onpointerdown: null, onclick: null }));
    const store = new Map(Object.entries(opts.storage || {}));
    const sandbox = {
        console, URL, URLSearchParams, JSON, Object, Array, Map, Set, Number, String, Promise, Error,
        // the game seeds its rounds from Math.random: a seeded one makes a whole run reproducible
        Math: Object.assign(Object.create(Math), { random: () => world.rand() }),
        performance: { now: () => world.now + dev.clockOffset },
        Date: { now: () => 1.75e12 + world.now },
        localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) },
        location: { search: opts.search || '', pathname: '/bouncingbabies.html', href: 'https://example.test/bouncingbabies.html' },
        Peer: function Peer() {},
        setTimeout: (fn, ms) => world.after(ms || 0, fn),
        clearTimeout: e => { if (e) e.dead = true; },
        setInterval(fn, ms) {
            const handle = { dead: false };
            const tick = () => { if (handle.dead) return; fn(); handle.e = world.after(ms, tick); };
            handle.e = world.after(ms, tick);
            return handle;
        },
        clearInterval: h => { if (h) { h.dead = true; if (h.e) h.e.dead = true; } },
        requestAnimationFrame(cb) { dev.rafQueue.push(cb); schedule(); },
        makeRoomCode: () => 'ABCD',
        clientId: () => 'dev' + name.replace(/\W/g, '').toLowerCase(),
        savedName: () => opts.name || name, saveName() {}, saveRole() {}, qrModulesSVG: () => '',
        document: {
            hidden: false,
            getElementById(id) { if (!dev.elements.has(id)) dev.elements.set(id, makeElement(dev, id)); return dev.elements.get(id); },
            createElement(tag) {
                const el = makeElement(dev, tag + '#' + dev.elements.size);
                if (tag === 'canvas') { const g = el.getContext; el.getContext = function () { const c = g.call(this); if (!dev.ctxs.includes(c)) dev.ctxs.push(c); return c; }; }
                return el;
            },
            body: makeElement(dev, 'body'), addEventListener() {}
        },
        addEventListener() {}
    };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    const $ = id => sandbox.document.getElementById(id);
    // the field's canvas is a context too
    sandbox.document.getElementById('field');
    vm.createContext(sandbox);
    vm.runInContext(PRELUDE, sandbox);

    // Peer plumbing, same contracts as p2p.js's hostPeer/joinPeer.
    sandbox.hostPeer = (fullId, o) => {
        hub.hosts.set(fullId, { dev, opts: o });
        world.after(40, () => o.onOpen && o.onOpen(fullId));
        return { destroy() { hub.hosts.delete(fullId); } };
    };
    sandbox.joinPeer = o => {
        const entry = hub.hosts.get(o.hostFullId);
        if (!entry) { world.after(o.delayMs || 100, () => o.onGiveUp && o.onGiveUp(false)); return; }
        const id = 'peer-' + name;
        const handlers = { c: {}, s: {} };
        const mk = (side, other) => ({
            peer: side === 'c' ? o.hostFullId : id, open: false,
            on(ev, cb) { (handlers[side][ev] = handlers[side][ev] || []).push(cb); },
            emit(ev, ...a) { (handlers[side][ev] || []).forEach(cb => cb(...a)); },
            get bufferSize() { return (side === 'c' ? hub.link(dev, 'up') : hub.link(dev, 'down')).queuedBytes(); },
            send(msg) {
                if (!this.open) return;
                const w = pack(msg, hub.seen);
                const direction = side === 'c' ? 'up' : 'down';
                const link = hub.link(dev, direction);
                hub.sent.push({ w: world.now, dev: dev.name, direction, bytes: w.n, type: msg.type, view: msg.view?.phase, frame: msg.frame });
                link.send(w.n, () => {
                    if (side === 's') dev.rx.push({ w: world.now, type: msg.type, bytes: w.n, syncs: msg.view?.syncs?.length || 0 });
                    (side === 'c' ? serverConn : clientConn).emit('data', w.v);
                });
            },
            close() {}
        });
        const clientConn = mk('c'); const serverConn = mk('s');
        const handshake = hub.link(dev, 'up').rtt() * 1.5;
        o.onReady({ destroy() {} }, id, clientConn, () => {});
        world.after(handshake, () => {
            clientConn.open = serverConn.open = true;
            entry.opts.onConnection(serverConn);
            clientConn.emit('open');
        });
    };

    // frame loop
    function schedule() {
        if (dev.ticking) return;
        dev.ticking = true;
        let gap = dev.frameMs;
        if (dev.jankP && world.rand() < dev.jankP) gap += dev.jankMs;
        world.after(gap, () => {
            dev.ticking = false;
            const q = dev.rafQueue; dev.rafQueue = [];
            dev.tickNo++; dev.frameBoards = 0; dev.curCtx = null;   // nothing is being drawn until a board opens its frame
            const t0 = process.hrtime.bigint();
            q.forEach(cb => cb(world.now + dev.clockOffset));
            dev.perf += Number(process.hrtime.bigint() - t0) / 1e6;
            if (dev.afterFrame) dev.afterFrame();
        });
    }
    dev.onFrameStart = ctx => { ctx.board = dev.frameBoards++; dev.curCtx = ctx; };
    dev.onLane = (ctx, lane) => {
        if (lane < 0 || ctx.lane === lane) return;
        ctx.lane = lane;
        dev.lanes.push({ w: world.now, board: ctx.board, lane });
        if (dev.screen) dev.screen.lane = lane;
    };
    dev.onText = (ctx, text) => {
        if (!/^(MISS|SAVED|WAVE|RESCUE)/.test(text)) return;
        const key = ctx.id + '|' + text.split(' ')[0];
        if (!text.startsWith('MISS')) {          // a splat is logged every frame it is drawn
            if (dev.lastText.get(key) === text) return;
            dev.lastText.set(key, text);
        }
        dev.texts.push({ w: world.now, board: ctx.board, text });
    };

    // load the page's scripts, then wrap pointFor so every drawn baby is logged
    const files = opts.scripts || pageScripts('bouncingbabies.html');
    for (const file of files) {
        vm.runInContext(read(file), sandbox, { filename: file });
        if (file === 'bouncingbabies-play.js') {
            const BB = vm.runInContext('BouncingBabies', sandbox);
            const pointFor = BB.pointFor;
            const stepFn = BB.step;
            BB.step = function (game, dt) {
                const events = stepFn.call(this, game, dt);
                dev.steps.push({ w: world.now, gt: game.time, dt });
                return events;
            };
            const moveFn = BB.move;
            BB.move = function (game, lane) {
                const ok = moveFn.call(this, game, lane);
                dev.moves.push({ w: world.now, lane, gt: game.time, ok, since: game.laneSince, wave: game.wave });
                return ok;
            };
            BB.pointFor = function (baby, t) {
                const p = pointFor.call(this, baby, t);
                const ctx = dev.curCtx;
                if (!ctx) return p;                  // not a draw: the mirror measuring a correction, say
                // keep the point itself: draw() nudges it after we return, and what counts is where it ended up on screen
                dev.samples.push({ w: world.now, board: ctx ? ctx.board : 0, ctx: ctx ? ctx.id : 0, born: baby.born, leg: baby.leg, pt: p, get x() { return this.pt.x; }, get y() { return this.pt.y; }, gt: t, due: baby.start + baby.legMs[baby.leg] - t });
                if (dev.collectScreen) dev.collectScreen(baby, t);
                return p;
            };
        }
    }
    dev.window = sandbox;
    dev.click = id => { const el = $(id); if (el.onclick) el.onclick({}); };
    dev.tap = delta => { const b = dev.padButtons.find(p => Number(p.dataset.delta) === delta); dev.taps.push({ w: world.now, delta }); b.onpointerdown({ button: 0 }); };
    hub.devices.push(dev);
    return dev;
}

// ── a human on the phone ────────────────────────────────────────────────────
// Sees only the phone's own picture, reacts a beat late, can tap about six times
// a second. Aims the net at the baby that lands soonest. Nothing smarter: a bot
// that cheated (read the host's state) would hide exactly the lag being measured.
function attachHuman(dev, { reactMs = 210, reactSd = 40, tapGapMs = 160 } = {}) {
    const frames = [];        // what the screen showed, with the wall time it was shown
    let current = null;
    let lastTap = -1e9;
    let react = reactMs;
    dev.screen = { lane: null };
    const openFrame = dev.onFrameStart;
    dev.onFrameStart = ctx => {
        openFrame(ctx);
        current = { w: dev.world.now, lane: null, babies: [] };
        frames.push(current);
    };
    dev.collectScreen = (baby, gt) => {
        if (current && baby.leg < 3) current.babies.push({ born: baby.born, leg: baby.leg, due: baby.start + baby.legMs[baby.leg] - gt });
    };
    dev.afterFrame = () => {
        const now = dev.world.now;
        if (current) current.lane = dev.screen.lane;
        while (frames.length > 1 && frames[1].w <= now - react) frames.shift();
        const seen = frames[0];
        if (!seen || seen.lane === null || now - lastTap < tapGapMs) return;
        const next = seen.babies.sort((a, b) => a.due - b.due)[0];
        if (!next || next.leg === seen.lane) return;
        react = Math.max(80, reactMs + dev.world.gauss() * reactSd);
        lastTap = now;
        dev.tap(next.leg > seen.lane ? 1 : -1);
    };
}

// ── a whole room ────────────────────────────────────────────────────────────
// devices: [{ name, role: 'tv'|'viewer'|'phone', profile, slot?, human? }]
function runScenario(config = {}) {
    const seconds = config.seconds ?? 45;
    const world = makeWorld(config.seed ?? 1);
    const hub = {
        hosts: new Map(), devices: [], sent: [], seen: { warn: new Set() }, linkStats: new Map(), links: new Map(),
        link(dev, direction) {
            const key = dev.name + '|' + direction;
            if (!hub.links.has(key)) {
                const profile = dev.profile[direction];
                const stats = { messages: 0, bytes: 0, maxBytes: 0, maxQueueMs: 0, latencies: [] };
                hub.linkStats.set(key, stats);
                const link = makeLink(world, profile, stats);
                link.rtt = () => (dev.profile.up.oneWay + dev.profile.down.oneWay);
                hub.links.set(key, link);
            }
            return hub.links.get(key);
        }
    };
    const specs = config.devices || [
        { name: 'TV', role: 'tv', profile: 'lan', frameMs: 1000 / 60 },
        { name: 'Laptop', role: 'viewer', profile: config.viewer || 'lan' },
        { name: 'Phone', role: 'phone', profile: config.profile || 'nz', slot: 0, human: true }
    ];
    const devs = specs.map((spec, i) => {
        const dev = makeDevice(world, hub, spec.name, {
            role: spec.role, slot: spec.slot, frameMs: spec.frameMs, jankP: spec.jankP, jankMs: spec.jankMs,
            storage: { 'bouncingbabies-intro': 'off' }, name: spec.name, clockOffset: 1e5 * (i + 1) + 777 * i
        });
        dev.profile = typeof spec.profile === 'string' ? PROFILES[spec.profile] : spec.profile;
        dev.spec = spec;
        return dev;
    });
    const by = role => devs.filter(d => d.spec.role === role);
    const [tv] = by('tv');
    const settle = ms => world.run(world.now + ms);

    // bring the room up: TV hosts, laptops watch, phones join, the first phone starts it
    tv.click('host-tv');
    settle(300);
    for (const v of by('viewer')) { v.window.bb.vcode = 'ABCD'; v.window.bbWatch(); }
    for (const p of by('phone')) { p.window.bb.name = p.name; p.window.bb.code = 'ABCD'; p.window.bbJoin(); }
    settle(3000);
    const phones = by('phone');
    if (phones[0]) phones[0].click('start');
    for (const p of phones) if (p.spec.human !== false) attachHuman(p, config.human);
    const startedAt = world.now;
    settle(seconds * 1000);
    return analyse({ world, hub, devs, tv, startedAt, config });
}

// ── scoring ─────────────────────────────────────────────────────────────────
function pct(sorted, q) { return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : 0; }

function bySeries(samples, boardOf) {
    const map = new Map();
    for (const s of samples) {
        const key = boardOf(s) + '|' + s.born;
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(s);
    }
    return map;
}

function interp(series, at, field, by = 'w') {
    // series sorted by `by`; linear interpolation of `field`, null outside the series
    let lo = 0, hi = series.length - 1;
    if (!series.length || at < series[0][by] || at > series[hi][by]) return null;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (series[mid][by] <= at) lo = mid; else hi = mid; }
    const a = series[lo], b = series[hi];
    if (b[by] === a[by]) return a[field];
    return a[field] + (b[field] - a[field]) * (at - a[by]) / (b[by] - a[by]);
}

function clusters(texts, prefix) {
    // count distinct MISS splats per board: a splat redraws for ~.5s
    const out = [];
    const last = new Map();
    for (const t of texts) {
        if (!t.text.startsWith(prefix)) continue;
        if (!last.has(t.board) || t.w - last.get(t.board) > 700) out.push({ w: t.w, board: t.board });
        last.set(t.board, t.w);
    }
    return out;
}

function analyse({ world, hub, devs, tv, startedAt, config }) {
    const truthBoard = s => s.board;
    const truth = bySeries(tv.samples, truthBoard);
    for (const arr of truth.values()) arr.sort((a, b) => a.w - b.w);
    const report = { config: { seconds: config.seconds ?? 45, seed: config.seed ?? 1 }, devices: {}, warnings: [...hub.seen.warn] };

    for (const dev of devs) {
        if (dev === tv) continue;
        // a phone shows only its own pilot, whose board index on the TV is its slot
        const boardOf = dev.spec.role === 'phone' ? () => dev.spec.slot : s => s.board;
        const mine = bySeries(dev.samples, boardOf);
        // The host's truth is indexed by SIM time, because a spectator deliberately
        // shows the past and a phone deliberately shows the future: neither should be
        // scored on "where is the baby on the host's screen right now".
        let frames = 0, jumps = 0, backward = 0, stalls = 0;
        const wrong = [], rates = [], steps = [], lags = [];
        for (const [key, arr] of mine) {
            arr.sort((a, b) => a.w - b.w);
            const ref = truth.get(key);
            if (!ref) continue;
            const byGt = ref.slice().sort((a, b) => a.gt - b.gt);
            let prev = null;
            for (const s of arr) {
                const hx = interp(byGt, s.gt, 'x', 'gt');
                const hw = interp(ref, s.w, 'gt', 'w');
                if (hx === null) { prev = null; continue; }
                frames++;
                const off = s.x - hx;                       // this frame: how far the baby is from where it REALLY was at this sim time
                wrong.push(Math.abs(off));
                if (hw !== null) lags.push((s.gt - hw) * 1000);   // ms ahead(+)/behind(-) of the host's own clock
                if (prev && s.w - prev.w < 60) {
                    const jump = Math.abs(off - prev.off);   // a correction the sim-time progress does not explain
                    steps.push(jump);
                    if (jump > 2) jumps++;
                    if (s.x < prev.x - .01) backward++;
                    const rate = (s.gt - prev.gt) / ((s.w - prev.w) / 1000);
                    rates.push(rate);
                    if (rate < .5 || rate > 1.8) stalls++;   // time stood still, or lurched
                }
                prev = { w: s.w, x: s.x, gt: s.gt, off };
            }
        }
        wrong.sort((a, b) => a - b); steps.sort((a, b) => a - b); lags.sort((a, b) => a - b);
        rates.sort((a, b) => a - b);
        const mean = a => a.reduce((s, v) => s + v, 0) / (a.length || 1);
        // MISS splats: those on this screen that the host never had, and vice versa
        const hostMiss = clusters(tv.texts, 'MISS');
        const devMiss = clusters(dev.texts, 'MISS');
        const norm = m => (dev.spec.role === 'phone' ? dev.spec.slot : m.board);
        const phantom = devMiss.filter(m => !hostMiss.some(h => h.board === norm(m) && Math.abs(h.w - m.w) < 900)).length;
        const lost = hostMiss.filter(h => (dev.spec.role !== 'phone' || h.board === dev.spec.slot)
            && !devMiss.some(m => norm(m) === h.board && Math.abs(h.w - m.w) < 900)).length;
        // SAVED counter must never go down
        let savedDips = 0;
        const lastSaved = new Map();
        for (const t of dev.texts) {
            const m = /^SAVED (\d+)/.exec(t.text);
            if (!m) continue;
            const n = Number(m[1]);
            if (lastSaved.has(t.board) && n < lastSaved.get(t.board)) savedDips++;
            lastSaved.set(t.board, n);
        }
        report.devices[dev.name] = {
            role: dev.spec.role, profile: dev.spec.profile, frames,
            jumps, jumpsPerMin: Math.round(jumps / ((config.seconds ?? 45) / 60)), backward, stalls,
            wrongP50: +pct(wrong, .5).toFixed(2), wrongP95: +pct(wrong, .95).toFixed(2), wrongMax: +(wrong[wrong.length - 1] || 0).toFixed(1),
            jumpP95: +pct(steps, .95).toFixed(2), jumpMax: +(steps[steps.length - 1] || 0).toFixed(1),
            lagMeanMs: Math.round(mean(lags)), lagSpreadMs: Math.round(pct(lags, .95) - pct(lags, .05)),
            rateP05: +pct(rates, .05).toFixed(3), rateP95: +pct(rates, .95).toFixed(3),
            phantomMiss: phantom, lostMiss: lost, savedDips,
            netEchoMs: netEcho(dev)
        };
    }

    // the player's score, as the host saw it
    const tvSaved = tv.texts.filter(t => /^SAVED/.test(t.text));
    const finalSaved = new Map(), finalWave = new Map();
    for (const t of tvSaved) finalSaved.set(t.board, Number(t.text.split(' ')[1]));
    for (const t of tv.texts.filter(x => /^WAVE/.test(x.text))) finalWave.set(t.board, Number(t.text.split(' ')[1]));
    report.game = { saved: Object.fromEntries(finalSaved), wave: Object.fromEntries(finalWave), hostMisses: clusters(tv.texts, 'MISS').length };

    // the wire
    const wire = {};
    for (const [key, s] of hub.linkStats) {
        const lat = s.latencies.slice().sort((a, b) => a - b);
        wire[key] = { messages: s.messages, perSec: +(s.messages / (config.seconds ?? 45)).toFixed(1), kBps: +(s.bytes / 1000 / (config.seconds ?? 45)).toFixed(1),
            maxBytes: s.maxBytes, maxQueueMs: Math.round(s.maxQueueMs), p50: Math.round(pct(lat, .5)), p99: Math.round(pct(lat, .99)), max: Math.round(lat[lat.length - 1] || 0) };
    }
    report.wire = wire;
    report.publishes = hub.sent.filter(m => m.direction === 'down' && m.type === 'view').length;
    report.cpuMs = Object.fromEntries(devs.map(d => [d.name, Math.round(d.perf)]));
    report._devs = devs;
    report._hub = hub;
    return report;
}

// How long between a tap and the net moving on the phone's own screen.
function netEcho(dev) {
    if (!dev.taps.length) return null;
    const echoes = [];
    for (const tap of dev.taps) {
        const change = dev.lanes.find(l => l.w >= tap.w);
        if (change && change.w - tap.w < 2000) echoes.push(change.w - tap.w);
    }
    echoes.sort((a, b) => a - b);
    return echoes.length ? { p50: Math.round(pct(echoes, .5)), p95: Math.round(pct(echoes, .95)), taps: dev.taps.length, lost: dev.taps.length - echoes.length } : null;
}

module.exports = { runScenario, PROFILES, makeWorld, makeLink, pack, pageScripts };

// ── command line ────────────────────────────────────────────────────────────
if (require.main === module) {
    const args = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? true]));
    const names = args.profile ? [args.profile] : Object.keys(PROFILES);
    const seconds = Number(args.seconds) || 45;
    for (const profile of names) {
        const r = runScenario({ profile, viewer: args.viewer, seconds, seed: Number(args.seed) || 1 });
        console.log('\n━━ ' + profile + ' — ' + PROFILES[profile].label + ' ━━');
        console.table(r.devices);
        if (args.profile || args.wire) { console.log('game', JSON.stringify(r.game)); console.table(r.wire); }
        else console.log('game', JSON.stringify(r.game), ' publishes:', r.publishes);
        if (r.warnings.length) console.log('warnings:', r.warnings.join('; '));
    }
}
