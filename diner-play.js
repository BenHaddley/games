// Short-Order Shambles: the rules. Pure. One cook, three plates, and customers whose orders
// only they can see.
const Diner = (() => {
    const B = typeof VRBase !== 'undefined' ? VRBase : require('./vrparty-base.js');
    const ROUND = 150, PATIENCE = 45, PLATES = 3;
    const FOOD = ['bun', 'patty', 'cheese', 'lettuce', 'tomato', 'pickle'];
    const ICONS = { bun: '🍞', patty: '🥩', cheese: '🧀', lettuce: '🥬', tomato: '🍅', pickle: '🥒' };
    const RAVE = ['“Exactly what I shouted for.”', '“Five stars. I may cry.”', '“The cook is a genius (do not tell them).”', '“I would queue for this again.”'];
    const RANT = ['“Is this a salad or a cry for help?”', '“I have eaten better shoes.”', '“I said NO such thing.”', '“The pickle situation is a scandal.”', '“One star. The star is for the plate.”'];
    const goalFor = n => 5 + Math.min(4, n);
    const newGame = seed => B.create(seed, { plates: [], selected: 0, good: 0, bad: 0, goal: goalFor(1), review: null, n: 0 });
    const addPlayer = (g, id, name, bot) => B.join(g, id, name, bot, { order: [], patience: 0, changed: false, served: 0, left: 0, wait: 0, think: 0 });
    function order(g, p) {
        const r = B.rng(g.seed + 977 * ++g.n);
        const extras = FOOD.filter(f => f !== 'bun');
        const list = ['bun'];
        const size = 2 + Math.floor(r() * 3);
        while (list.length < size + 1) { const f = extras[Math.floor(r() * extras.length)]; if (list.filter(x => x === f).length < 2) list.push(f); }
        Object.assign(p, { order: list, patience: PATIENCE, changed: false, wait: 0 });
    }
    // each plate belongs to a customer; the rest queue
    function seat(g) {
        for (const plate of g.plates) {
            if (plate.who && g.players.some(p => p.id === plate.who)) continue;
            const next = g.players.filter(p => p.wait <= 0 && !g.plates.some(x => x.who === p.id)).sort((a, b) => a.served + a.left - b.served - b.left || a.seat - b.seat)[0];
            plate.who = next ? next.id : null; plate.food = [];
            if (next) { order(g, next); B.emit(g, 'arrive', { id: next.id, name: next.name }); }
        }
    }
    function start(g) {
        if (g.phase === 'play' || !g.players.length) return false;
        Object.assign(g, { phase: 'play', time: ROUND, clock: 0, good: 0, bad: 0, won: null, review: null, selected: 0, goal: goalFor(g.players.length), plates: Array.from({ length: PLATES }, () => ({ who: null, food: [] })) });
        for (const p of g.players) Object.assign(p, { served: 0, left: 0, wait: 0, order: [] });
        B.emit(g, 'start', { goal: g.goal }); seat(g);
        return true;
    }
    const matches = (a, b) => a.length === b.length && [...a].sort().join() === [...b].sort().join();
    function done(g, plate, p, ok, why) {
        const r = B.rng(g.seed + 31 * ++g.n), lines = ok ? RAVE : RANT;
        g.review = { name: p.name, ok, text: why || lines[Math.floor(r() * lines.length)] };
        if (ok) { g.good++; p.served++; } else { g.bad++; p.left++; }
        B.emit(g, ok ? 'happy' : 'angry', { id: p.id, ...g.review });
        plate.who = null; plate.food = []; p.order = []; p.wait = 4;
    }
    // the cook presses: 'plate:0', 'food:cheese', 'bell', 'bin'
    function star(g, m) {
        if (g.phase !== 'play' || typeof m.id !== 'string') return false;
        const [kind, what] = m.id.split(':');
        if (kind === 'plate' && g.plates[Number(what)]) { g.selected = Number(what); B.emit(g, 'select', {}); return true; }
        const plate = g.plates[g.selected], p = plate.who && B.find(g, plate.who);
        if (kind === 'food' && FOOD.includes(what)) { if (plate.food.length >= 8) return false; plate.food.push(what); B.emit(g, 'splat', { food: what }); return true; }
        if (kind === 'bin') { plate.food = []; B.emit(g, 'bin', {}); return true; }
        if (kind === 'bell') { if (!p || !plate.food.length) return false; B.emit(g, 'ding', {}); done(g, plate, p, matches(plate.food, p.order)); return true; }
        return false;
    }
    function crew(g, id, m) {
        const p = B.find(g, id);
        if (!p || g.phase !== 'play') return;
        if (m.shout) { if ((p.think || 0) <= 0) { p.think = 2; B.emit(g, 'shout', { id, name: p.name }); } }
        else if (m.change && !p.changed && p.order.length) {
            const r = B.rng(g.seed + 13 * ++g.n), i = 1 + Math.floor(r() * (p.order.length - 1));
            const others = FOOD.filter(f => f !== 'bun' && f !== p.order[i]);
            p.order[i] = others[Math.floor(r() * others.length)]; p.changed = true; p.patience = Math.min(PATIENCE, p.patience + 10);
            B.emit(g, 'change', { id, name: p.name });
        }
    }
    function step(g, dt) {
        if (g.phase !== 'play') return;
        g.time = Math.max(0, g.time - dt); g.clock += dt;
        for (const p of g.players) { p.wait = Math.max(0, p.wait - dt); p.think = Math.max(0, (p.think || 0) - dt); }
        for (const plate of g.plates) {
            const p = plate.who && B.find(g, plate.who);
            if (!p) continue;
            p.patience -= dt;
            if (p.patience <= 0) done(g, plate, p, false, '“I left. I am still hungry. I am telling everyone.”');
        }
        seat(g);
        for (const mark of [30, 10]) if (g.time <= mark && g.time + dt > mark) B.emit(g, 'hurry', { secs: mark });
        if (g.good >= g.goal || g.time <= 0) { g.phase = 'over'; g.won = g.good >= g.goal; B.emit(g, 'over', { won: g.won }); }
    }
    // a robot cook builds the oldest order, one thing at a time
    function botStar(g, dt) {
        g.botT = (g.botT || 0) + dt;
        if (g.botT < .8 || g.phase !== 'play') return null;
        g.botT = 0;
        const waiting = g.plates.map((plate, i) => ({ plate, i, p: plate.who && B.find(g, plate.who) })).filter(x => x.p).sort((a, b) => a.p.patience - b.p.patience)[0];
        if (!waiting) return null;
        if (g.selected !== waiting.i) return { id: 'plate:' + waiting.i };
        const need = waiting.p.order.slice();
        for (const f of waiting.plate.food) { const k = need.indexOf(f); if (k < 0) return { id: 'bin' }; need.splice(k, 1); }
        return { id: need.length ? 'food:' + need[0] : 'bell' };
    }
    function view(g) {
        return { phase: g.phase, time: Math.ceil(g.time), good: g.good, goal: g.goal, won: g.won, events: g.events, review: g.review, selected: g.selected,
            plates: g.plates.map(x => ({ who: x.who, name: B.find(g, x.who)?.name || '', food: x.food, mood: x.who ? Math.max(0, +((B.find(g, x.who)?.patience || 0) / PATIENCE).toFixed(2)) : 0 })),
            players: g.players.map(p => ({ id: p.id, name: p.name, seat: p.seat, bot: p.bot, served: p.served })) };
    }
    // your own order, and nobody else's
    function secret(g, id) {
        const p = B.find(g, id), at = g.plates.findIndex(x => x.who === id);
        return p ? { order: at >= 0 ? p.order : [], plate: at, patience: Math.max(0, +(p.patience / PATIENCE).toFixed(2)), changed: p.changed } : null;
    }
    const starView = () => null;
    function awards(g) {
        const best = [...g.players].sort((a, b) => b.served - a.served)[0], sad = [...g.players].sort((a, b) => b.left - a.left)[0], out = [];
        if (best?.served) out.push(['⭐ Best fed', `${best.name}, ${best.served} good plates`]);
        if (sad?.left) out.push(['😤 Harshest critic', `${sad.name}, ${sad.left} bad reviews`]);
        out.push(['🍳 The cook', `${g.good} happy, ${g.bad} furious`]);
        return out;
    }
    return { MIN: 1, ROUND, FOOD, ICONS, PATIENCE, goalFor, newGame, addPlayer, removePlayer: B.leave, rekey: B.rekey, start, step, star, crew, botStar, view, secret, starView, awards, matches };
})();
if (typeof module !== 'undefined') module.exports = Diner;
