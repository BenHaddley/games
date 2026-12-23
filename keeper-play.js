// Keeper of the Light: the rules. Pure. The sea is a half disc in front of the lighthouse:
// x -1..1, z -1..0, the harbour at (0, 0). Only what the lamp lights can be seen.
const Keeper = (() => {
    const B = typeof VRBase !== 'undefined' ? VRBase : require('./vrparty-base.js');
    const ROUND = 150, BEAM = .2, BOAT = .085, MONSTER = .06, HARBOUR = .12, LAMP = .07;
    const d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    const goalFor = n => 1 + Math.round(1.5 * Math.max(1, n));
    const newGame = seed => B.create(seed, { rocks: [], beam: { x: 0, z: -.5 }, monster: { x: -.9, z: -.4, rest: 6 }, home: 0, goal: goalFor(1), wrecks: 0 });
    const addPlayer = (g, id, name, bot) => B.join(g, id, name, bot, { x: 0, z: -.9, dx: 0, dz: 0, horn: 0, saved: 0, sunk: 0, down: 0 });
    function launch(g, p, r) {
        const a = -Math.PI / 2 + (r() - .5) * 2.4;
        Object.assign(p, { x: Math.sin(a) * .93, z: -Math.cos(a) * .93, dx: 0, dz: 0, down: 0 });
        p.x = Math.sin((r() - .5) * 2.4) * .93; p.z = -Math.sqrt(Math.max(.05, .93 * .93 - p.x * p.x));
    }
    function start(g) {
        if (g.phase === 'play' || !g.players.length) return false;
        const r = B.rng(g.seed + g.seq * 31 + 7);
        Object.assign(g, { phase: 'play', time: ROUND, clock: 0, home: 0, wrecks: 0, goal: goalFor(g.players.length), won: null, rocks: [] });
        for (let i = 0; i < 400 && g.rocks.length < 8; i++) {
            const rock = { x: (r() - .5) * 1.7, z: -r() * .85, r: .045 + r() * .03 };
            const radius = Math.hypot(rock.x, rock.z);
            if (radius > .3 && radius < .78 && g.rocks.every(o => d(o, rock) > .25)) g.rocks.push(rock);
        }
        g.monster = { x: r() < .5 ? -.95 : .95, z: -.25, rest: 8 };
        for (const p of g.players) { p.saved = p.sunk = 0; p.horn = 0; launch(g, p, r); }
        g.r = g.seed + 99;
        B.emit(g, 'start', { goal: g.goal });
        return true;
    }
    const lit = (g, point, pad = 0) => d(g.beam, point) < BEAM + pad;
    function star(g, m) {
        if (!Number.isFinite(m.x) || !Number.isFinite(m.z)) return;
        g.beam = { x: Math.max(-1, Math.min(1, m.x)), z: Math.max(-1, Math.min(0, m.z)) };
    }
    function crew(g, id, m) {
        const p = B.find(g, id);
        if (!p || g.phase !== 'play') return;
        if (m.horn) { if (p.horn <= 0) { p.horn = 2; B.emit(g, 'horn', { id, name: p.name }); } return; }
        if (Number.isFinite(m.dx) && Number.isFinite(m.dz)) { const k = Math.max(1, Math.hypot(m.dx, m.dz)); p.dx = m.dx / k; p.dz = m.dz / k; }
    }
    function sink(g, p, how) { p.down = 3; p.dx = p.dz = 0; p.sunk++; g.wrecks++; B.emit(g, how, { id: p.id, name: p.name, x: p.x, z: p.z }); }
    function step(g, dt) {
        if (g.phase !== 'play') return;
        g.time = Math.max(0, g.time - dt); g.clock += dt;
        for (const p of g.players) {
            p.horn = Math.max(0, p.horn - dt);
            if (p.down > 0) { p.down -= dt; if (p.down <= 0) launch(g, p, B.rng(g.r += 7)); continue; }
            if (p.bot) robot(g, p);
            p.x = Math.max(-1, Math.min(1, p.x + p.dx * BOAT * dt)); p.z = Math.max(-1, Math.min(0, p.z + p.dz * BOAT * dt));
            if (Math.hypot(p.x, p.z) < HARBOUR) { p.saved++; g.home++; B.emit(g, 'saved', { id: p.id, name: p.name, home: g.home, goal: g.goal }); launch(g, p, B.rng(g.r += 7)); continue; }
            if (g.rocks.some(o => d(o, p) < o.r + .012)) sink(g, p, 'rocks');
        }
        const m = g.monster;
        m.rest = Math.max(0, m.rest - dt);
        const frozen = lit(g, m);
        if (frozen && !m.held) B.emit(g, 'frozen', {});
        m.held = frozen;
        if (!frozen && !m.rest) {
            let prey = null;
            for (const p of g.players) if (p.down <= 0 && (!prey || d(p, m) < d(prey, m))) prey = p;
            if (prey) {
                const len = d(prey, m) || 1;
                m.x += (prey.x - m.x) / len * MONSTER * dt; m.z += (prey.z - m.z) / len * MONSTER * dt;
                if (d(prey, m) < .045) { sink(g, prey, 'gulp'); m.rest = 7; m.x = prey.x > 0 ? -.95 : .95; m.z = -.3; }
            }
        }
        for (const mark of [30, 10]) if (g.time <= mark && g.time + dt > mark) B.emit(g, 'hurry', { secs: mark });
        if (g.home >= g.goal || g.time <= 0) { g.phase = 'over'; g.won = g.home >= g.goal; B.emit(g, 'over', { won: g.won }); }
    }
    // a robot skipper: for home, shying from the rocks it can see
    function robot(g, p) {
        let x = -p.x, z = -p.z;
        const len = Math.hypot(x, z) || 1; x /= len; z /= len;
        for (const o of g.rocks) {
            const gap = d(o, p) - o.r;
            if (gap < .12 && (lit(g, o, o.r) || gap < .05)) { const ax = (p.x - o.x) / (d(o, p) || 1), az = (p.z - o.z) / (d(o, p) || 1); x += ax * 1.4 - az * .9; z += az * 1.4 + ax * .9; }
        }
        const k = Math.hypot(x, z) || 1; p.dx = x / k; p.dz = z / k;
    }
    // a robot keeper: the monster when it is close to somebody, else each boat in turn
    function botStar(g) {
        const boats = g.players.filter(p => p.down <= 0);
        const target = boats.some(p => d(p, g.monster) < .2) && !g.monster.rest ? g.monster : boats[Math.floor(g.clock / 2.2) % (boats.length || 1)];
        if (!target) return null;
        const k = .12;
        return { x: g.beam.x + (target.x - g.beam.x) * k, z: g.beam.z + (target.z - g.beam.z) * k };
    }
    // everything anyone may see: only what is lit (and each boat's own little lamp)
    function view(g) {
        const all = g.phase !== 'play';
        return { phase: g.phase, time: Math.ceil(g.time), home: g.home, goal: g.goal, won: g.won, events: g.events,
            beam: { x: +g.beam.x.toFixed(3), z: +g.beam.z.toFixed(3) },
            rocks: g.rocks.filter(o => all || lit(g, o, o.r) || g.players.some(p => p.down <= 0 && d(p, o) < o.r + LAMP)),
            monster: all || lit(g, g.monster) ? { x: +g.monster.x.toFixed(3), z: +g.monster.z.toFixed(3), lit: true } : null,
            players: g.players.map(p => ({ id: p.id, name: p.name, seat: p.seat, bot: p.bot, x: +p.x.toFixed(3), z: +p.z.toFixed(3), down: p.down > 0, horn: p.horn > 1, saved: p.saved })) };
    }
    const secret = () => null, starView = () => null;
    function awards(g) {
        const best = [...g.players].sort((a, b) => b.saved - a.saved)[0], wet = [...g.players].sort((a, b) => b.sunk - a.sunk)[0], out = [];
        if (best?.saved) out.push(['⚓ Saltiest skipper', `${best.name}, ${best.saved} safely home`]);
        if (wet?.sunk) out.push(['🫧 Wettest sailor', `${wet.name}, sunk ${wet.sunk} ${wet.sunk === 1 ? 'time' : 'times'}`]);
        out.push(['💡 The lamp', g.wrecks ? `${g.wrecks} ${g.wrecks === 1 ? 'wreck' : 'wrecks'} on its watch` : 'not a single wreck']);
        return out;
    }
    return { MIN: 1, ROUND, BEAM, HARBOUR, LAMP, goalFor, newGame, addPlayer, removePlayer: B.leave, rekey: B.rekey, start, step, star, crew, botStar, view, secret, starView, awards, lit };
})();
if (typeof module !== 'undefined') module.exports = Keeper;
