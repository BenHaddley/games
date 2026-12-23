// Giant's Pantry: the rules. Pure (no DOM, no network). The table is HALF*2 square; x to the right,
// z towards the giant. Each phone moves its own critter with `walk`; the host owns everything else.
const Pantry = (() => {
    const HALF = .6, ROUND = 90, SPEED = .27, RADIUS = .035;
    const SLAM = { r: .11, warn: .75, cooldown: 1.1, grace: .9 };
    const STUN = 3.5, LIFT = 1.4, SNEEZE = 4, PEPPER_REFILL = 14, SQUEAK_GAP = 1.5;
    const HOLE = { x: 0, z: -.53, r: .09 }, CHEESE = { x: 0, z: .3, r: .09 }, PEPPER = { x: .42, z: -.12, r: .1 };
    const CUPS = [{ x: -.36, z: .06, r: .09 }, { x: .18, z: -.3, r: .09 }, { x: -.2, z: -.26, r: .09 }, { x: .34, z: .24, r: .09 }];
    const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    const goalFor = n => 3 + 6 * Math.max(1, n);
    const spot = i => ({ x: HOLE.x + ((i % 3) - 1) * .05, z: HOLE.z + .03 + Math.floor(i / 3) * .03 });

    function newGame() { return { phase: 'lobby', players: [], time: ROUND, clock: 0, goal: goalFor(1), home: 0, squashes: 0, slams: [], slamId: 0, cooldown: 0, sneeze: 0, pepper: 0, lifts: [0, 0, 0, 0], seq: 0, events: [] }; }
    function emit(g, type, extra) { g.events.push({ seq: ++g.seq, type, ...extra }); if (g.events.length > 16) g.events.shift(); }
    function addPlayer(g, id, name, face, bot = false) {
        const old = g.players.find(p => p.id === id);
        if (old) { old.name = name; old.face = face || old.face; return old; }
        const used = new Set(g.players.map(p => p.seat));
        let seat = 0; while (used.has(seat)) seat++;
        const p = { id, name, face, bot, seat, ...spot(seat), moving: false, hidden: -1, carry: false, stun: 0, life: 0, crumbs: 0, squashed: 0, sneezes: 0, squeak: 0, brain: {} };
        g.players.push(p);
        if (g.phase === 'play') g.goal = goalFor(g.players.length);
        return p;
    }
    function removePlayer(g, id) { g.players = g.players.filter(p => p.id !== id); }
    function rekey(g, from, to) { const p = g.players.find(x => x.id === from); if (p) p.id = to; }

    function start(g) {
        if (g.phase === 'play' || !g.players.length) return false;
        Object.assign(g, { phase: 'play', time: ROUND, clock: 0, goal: goalFor(g.players.length), home: 0, squashes: 0, slams: [], cooldown: 0, sneeze: 0, pepper: 0, lifts: [0, 0, 0, 0] });
        for (const p of g.players) Object.assign(p, spot(p.seat), { hidden: -1, carry: false, stun: 0, life: p.life + 1, crumbs: 0, squashed: 0, sneezes: 0, brain: {} });
        emit(g, 'start', { goal: g.goal });
        return true;
    }

    // one step of walking, used by each phone for itself and by the host for robots
    function walk(pos, dx, dz, dt) {
        const m = Math.hypot(dx, dz);
        if (m < .05) return pos;
        const k = SPEED * Math.min(1, m) / m * dt;
        const x = Math.max(-HALF + RADIUS, Math.min(HALF - RADIUS, pos.x + dx * k)), z = Math.max(-HALF + RADIUS, Math.min(HALF - RADIUS, pos.z + dz * k));
        return { x, z };
    }
    const cupAt = p => CUPS.findIndex(c => dist(p, c) < c.r);
    // what the one button does here
    function action(g, p) {
        if (p.hidden >= 0) return 'out';
        if (cupAt(p) >= 0) return 'hide';
        if (dist(p, PEPPER) < PEPPER.r && g.pepper <= 0) return 'pepper';
        return 'squeak';
    }
    function act(g, id) {
        const p = g.players.find(x => x.id === id);
        if (!p || g.phase !== 'play' || p.stun > 0) return false;
        const what = action(g, p);
        if (what === 'out') p.hidden = -1;
        else if (what === 'hide') { const c = cupAt(p); if (g.lifts[c] > 0) return false; p.hidden = c; p.x = CUPS[c].x; p.z = CUPS[c].z; emit(g, 'hide', { cup: c }); }
        else if (what === 'pepper') { g.sneeze = SNEEZE; g.pepper = PEPPER_REFILL; p.sneezes++; emit(g, 'sneeze', { id: p.id, name: p.name }); }
        else { if (p.squeak > 0) return false; p.squeak = SQUEAK_GAP; emit(g, 'squeak', { id: p.id, x: p.x, z: p.z }); }
        return true;
    }
    // a phone says where its critter is
    function setPos(g, id, m) {
        const p = g.players.find(x => x.id === id);
        if (!p || p.stun > 0 || p.hidden >= 0 || m.life !== p.life || !Number.isFinite(m.x) || !Number.isFinite(m.z)) return;
        p.x = Math.max(-HALF, Math.min(HALF, m.x)); p.z = Math.max(-HALF, Math.min(HALF, m.z)); p.moving = !!m.moving;
    }

    // the giant: slam here, or lift the cup that is here
    function giant(g, x, z) {
        if (g.phase !== 'play' || g.sneeze > 0 || g.cooldown > 0 || !Number.isFinite(x) || !Number.isFinite(z)) return false;
        const cup = CUPS.findIndex(c => dist({ x, z }, c) < c.r);
        g.cooldown = Math.max(.6, SLAM.cooldown - .08 * g.players.length);
        if (cup >= 0) {
            g.lifts[cup] = LIFT; emit(g, 'lift', { cup });
            for (const p of g.players) if (p.hidden === cup) { p.hidden = -1; emit(g, 'found', { id: p.id, name: p.name }); }
            return true;
        }
        const s = { id: ++g.slamId, x, z, age: 0, landed: false, hit: {}, told: {} };
        g.slams.push(s); emit(g, 'slam', { slam: s.id, x, z });
        return true;
    }
    function squash(g, p, s) {
        if (p.stun > 0 || s.hit[p.id]) return;
        s.hit[p.id] = true; p.stun = STUN; p.carry = false; p.hidden = -1; p.squashed++; g.squashes++; p.moving = false;
        emit(g, 'squash', { id: p.id, name: p.name });
    }
    const safeSpot = p => p.hidden >= 0 || dist(p, HOLE) < HOLE.r;
    const under = (p, s) => !safeSpot(p) && dist(p, s) < SLAM.r;
    // a phone's own verdict on a slam
    function verdict(g, id, slamId, hit) {
        const p = g.players.find(x => x.id === id), s = g.slams.find(x => x.id === slamId);
        if (!p || !s || id in s.told) return;
        s.told[id] = !!hit;
        if (hit && s.age >= SLAM.warn * .6) squash(g, p, s);
    }

    function step(g, dt) {
        if (g.phase !== 'play') return;
        g.clock += dt; g.time = Math.max(0, g.time - dt);
        g.cooldown = Math.max(0, g.cooldown - dt); g.sneeze = Math.max(0, g.sneeze - dt); g.pepper = Math.max(0, g.pepper - dt);
        g.lifts = g.lifts.map(l => Math.max(0, l - dt));
        for (const s of g.slams) {
            s.age += dt;
            if (!s.landed && s.age >= SLAM.warn) {
                s.landed = true; emit(g, 'land', { slam: s.id, x: s.x, z: s.z });
                for (const p of g.players) if (p.bot && under(p, s)) squash(g, p, s);
            }
            if (s.age >= SLAM.warn + SLAM.grace && !s.done) {
                s.done = true;                                        // silent phones are judged where they were
                for (const p of g.players) if (!p.bot && !(p.id in s.told) && under(p, s)) squash(g, p, s);
            }
        }
        g.slams = g.slams.filter(s => !s.done);
        for (const p of g.players) {
            p.squeak = Math.max(0, p.squeak - dt);
            if (p.stun > 0) { p.stun = Math.max(0, p.stun - dt); if (!p.stun) { Object.assign(p, spot(p.seat)); p.life++; p.brain = {}; } continue; }
            if (p.bot) robot(g, p, dt);
            if (!p.carry && dist(p, CHEESE) < CHEESE.r) { p.carry = true; emit(g, 'grab', { id: p.id }); }
            else if (p.carry && dist(p, HOLE) < HOLE.r) { p.carry = false; p.crumbs++; g.home++; emit(g, 'crumb', { id: p.id, name: p.name, home: g.home, goal: g.goal }); }
        }
        for (const mark of [30, 10]) if (g.time <= mark && g.time + dt > mark) emit(g, 'hurry', { secs: mark });
        if (g.home >= g.goal) end(g, 'critters'); else if (g.time <= 0) end(g, 'giant');
    }
    function end(g, winner) { g.phase = 'over'; g.winner = winner; g.slams = []; emit(g, 'over', { winner }); }

    // a robot critter: to the cheese and home again, dodging the shadows it notices
    function robot(g, p, dt) {
        const goal = p.carry ? HOLE : CHEESE;
        let dx = goal.x - p.x, dz = goal.z - p.z;
        for (const s of g.slams) {
            p.brain[s.id] ??= Math.random() < .6;                      // some shadows it simply does not see
            if (p.brain[s.id] && !s.landed && dist(p, s) < SLAM.r * 1.3) { dx = p.x - s.x || .01; dz = p.z - s.z || .01; }
        }
        const wob = Math.sin(g.clock * 2 + p.seat * 2), m = Math.hypot(dx, dz) || 1;
        const to = walk(p, dx / m + wob * .5 * (-dz / m), dz / m + wob * .5 * (dx / m), dt * .85);
        p.moving = true; p.x = to.x; p.z = to.z;
    }
    // a robot giant, for the demo and for practising as a critter
    function botAim(g, random = Math.random) {
        const seen = g.players.filter(p => p.stun <= 0 && p.hidden < 0 && dist(p, HOLE) > HOLE.r + .04);
        if (!seen.length || g.cooldown > 0 || g.sneeze > 0 || random() > .04) return null;
        const p = seen[Math.floor(random() * seen.length)];
        return { x: p.x + (random() - .5) * .12, z: p.z + (random() - .5) * .12 };
    }
    // what the giant's marker snaps to: a cup, or a critter it is nearly on
    function snap(g, x, z) {
        const cup = CUPS.find(c => dist({ x, z }, c) < c.r * 1.35);
        if (cup) return { x: cup.x, z: cup.z, what: 'cup' };
        let best = null, d = .075;
        for (const p of g.players) if (p.stun <= 0 && p.hidden < 0) { const dd = dist({ x, z }, p); if (dd < d) { d = dd; best = p; } }
        return best ? { x: best.x, z: best.z, what: 'critter' } : { x, z, what: 'table' };
    }

    function awards(g) {
        const out = [], top = key => [...g.players].sort((a, b) => b[key] - a[key])[0];
        const best = top('crumbs'), flat = top('squashed'), pepper = top('sneezes');
        if (best?.crumbs) out.push(['🧀 Chief cheese thief', `${best.name}, ${best.crumbs} home`]);
        if (flat?.squashed) out.push(['🥞 Flattest critter', `${flat.name}, squashed ${flat.squashed} ${flat.squashed === 1 ? 'time' : 'times'}`]);
        if (pepper?.sneezes) out.push(['🤧 Pepper menace', pepper.name]);
        out.push(['✋ The giant’s hand', `${g.squashes} ${g.squashes === 1 ? 'squash' : 'squashes'}`]);
        return out;
    }
    function view(g) {
        return { phase: g.phase, time: Math.ceil(g.time), goal: g.goal, home: g.home, winner: g.winner || null, sneeze: +g.sneeze.toFixed(1), pepper: Math.ceil(g.pepper),
            ready: g.cooldown <= 0 && g.sneeze <= 0, lifts: g.lifts.map(l => +l.toFixed(2)),
            slams: g.slams.map(s => ({ id: s.id, x: s.x, z: s.z, age: +s.age.toFixed(2) })),
            players: g.players.map(p => ({ id: p.id, name: p.name, face: p.face, seat: p.seat, bot: p.bot, x: +p.x.toFixed(3), z: +p.z.toFixed(3), moving: p.moving, hidden: p.hidden, carry: p.carry, stun: +p.stun.toFixed(1), life: p.life, crumbs: p.crumbs })),
            events: g.events, awards: g.phase === 'over' ? awards(g) : null };
    }
    return { HALF, ROUND, SPEED, SLAM, STUN, SNEEZE, HOLE, CHEESE, PEPPER, CUPS, goalFor, spot, dist, newGame, addPlayer, removePlayer, rekey, start, walk, cupAt, action, act, setPos, giant, verdict, under, step, botAim, snap, awards, view };
})();
if (typeof module !== 'undefined') module.exports = Pantry;
