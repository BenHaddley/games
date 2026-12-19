// The rules of Thud or Through: four doors, and no way of telling which are paper. Pick one, charge,
// and find out. Pure - the host runs it, and the doors stay secret until everybody is running.
const Thud = (() => {
    const DOORS = [
        { name: 'Blue', color: '#3f9bff', mark: '●' }, { name: 'Orange', color: '#ff8a2a', mark: '▲' },
        { name: 'Green', color: '#3ccf5e', mark: '■' }, { name: 'Yellow', color: '#ffd21f', mark: '★' }
    ];
    const MAX = 6;
    // how many of the four are paper on each wall: kinder at first, mean at the end
    const WALLS = [3, 3, 2, 2, 2, 1, 1, 1];
    const WORTH = { 3: 100, 2: 150, 1: 300 };
    const ALONE = 1.5;                       // the only one through that door
    const CHOOSE = 7, CHARGE = 1.5, CRASH = 4.2, READY = 2.4;

    function random(s) {
        s.seed = (s.seed + 0x6d2b79f5) >>> 0;
        let t = s.seed;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    function doorsFor(s, paper) {
        const order = [0, 1, 2, 3];
        for (let i = 3; i > 0; i--) { const j = Math.floor(random(s) * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
        return [0, 1, 2, 3].map(door => order.indexOf(door) < paper);
    }

    // players: [{ id, name, seat, bot }]
    function create(players, { seed = Math.floor(Math.random() * 2 ** 32) } = {}) {
        if (!players.length) return null;
        const s = {
            seed: seed >>> 0, time: 0, since: 0, phase: 'ready', wall: 1, walls: WALLS.length, open: null, history: [],
            players: players.slice(0, MAX).map(p => ({ id: p.id, name: p.name, seat: p.seat, face: p.face, bot: !!p.bot, away: false, score: 0, through: 0, splats: 0, streak: 0, best: 0, pick: null, gain: 0, think: 0 }))
        };
        deal(s);
        return s;
    }
    function deal(s) {
        s.open = doorsFor(s, WALLS[s.wall - 1]);
        for (const p of s.players) {
            p.pick = null;
            p.gain = 0;
            p.think = .6 + random(s) * (CHOOSE - 1.6);
        }
    }
    function enter(s, phase) { s.phase = phase; s.since = s.time; }

    // May be changed until the charge.
    function choose(s, index, door) {
        if (!s || s.phase !== 'choose' || !s.players[index] || !(door >= 0 && door < 4)) return false;
        s.players[index].pick = door;
        return true;
    }

    function charge(s) {
        // nobody is left standing: whoever did not choose runs at a door anyway
        for (const p of s.players) if (p.pick === null) p.pick = Math.floor(random(s) * 4);
        enter(s, 'charge');
    }
    function resolve(s) {
        const worth = WORTH[WALLS[s.wall - 1]];
        for (const p of s.players) {
            const through = s.open[p.pick];
            const alone = through && s.players.filter(other => other.pick === p.pick).length === 1 && s.players.length > 1;
            p.gain = through ? Math.round(worth * (alone ? ALONE : 1)) : 0;
            p.score += p.gain;
            if (through) { p.through++; p.streak++; p.best = Math.max(p.best, p.streak); }
            else { p.splats++; p.streak = 0; }
        }
        s.history.push({ wall: s.wall, open: s.open.slice(), runners: s.players.map(p => ({ face: p.face, seat: p.seat, name: p.name, pick: p.pick, through: s.open[p.pick], score: p.score, gain: p.gain })) });
        enter(s, 'crash');
    }

    const TICK = 1 / 30;
    function tick(s, dt) {
        s.time += dt;
        const age = s.time - s.since;
        if (s.phase === 'ready' && age >= READY) enter(s, 'choose');
        else if (s.phase === 'choose') {
            for (const p of s.players) if (p.pick === null && (p.bot || p.away) && age >= p.think) p.pick = Math.floor(random(s) * 4);
            // no need to wait once everybody has made up their mind (a moment to change it)
            if (s.players.every(p => p.pick !== null)) s.all ??= s.time; else s.all = null;
            if (age >= CHOOSE || (s.all != null && s.time - s.all >= 1.2)) { s.all = null; charge(s); }
        } else if (s.phase === 'charge' && age >= CHARGE) resolve(s);
        else if (s.phase === 'crash' && age >= CRASH) {
            if (s.wall >= s.walls) enter(s, 'over');
            else { s.wall++; deal(s); enter(s, 'choose'); }
        }
    }
    function step(s, dt) {
        for (let left = Math.min(dt, 5); left > 1e-9; left -= TICK) tick(s, Math.min(TICK, left));
    }

    // What screens are told. Which doors are paper stays with the host until the crash; others'
    // picks stay hidden until the charge.
    function view(s, me = null) {
        const running = s.phase === 'charge' || s.phase === 'crash' || s.phase === 'over';
        return {
            time: s.time, since: s.since, phase: s.phase, wall: s.wall, walls: s.walls,
            paper: WALLS[s.wall - 1], worth: WORTH[WALLS[s.wall - 1]],
            open: s.phase === 'crash' || s.phase === 'over' ? s.open.slice() : null,
            players: s.players.map(p => ({
                id: p.id, name: p.name, seat: p.seat, face: p.face, bot: p.bot, away: p.away, score: p.score, gain: p.gain,
                through: p.through, splats: p.splats, best: p.best,
                chosen: p.pick !== null, pick: running || p.id === me ? p.pick : null
            }))
        };
    }

    // ── what gets said ──────────────────────────────────────────────────────
    const BANK = {
        allThrough: ['Everybody through! The door budget was wasted.', 'A clean sweep. The carpenters are furious.', 'All through! Suspicious. Check the hinges.', 'Not a single thud. How dull. How lovely.'],
        allSplat: ['Every single one of you. Into the woodwork.', 'A full house of splats. Magnificent.', 'The doors win this round, and they are gloating.', 'That noise was the whole troupe learning about oak.', 'Nobody through. The wall would like to thank you all.'],
        oneThrough: ['Only {a} got through, and will not stop mentioning it.', '{a} alone on the far side, looking back, very pleased.', 'Genius or luck? {a} says genius.', 'Just {a}. The rest of you are decorating a door.'],
        oneSplat: ['{a} found the only solid thing within reach.', 'Spare a thought for {a}, who is now part of the door.', '{a} chose badly, alone, and at speed.', '{a} has been flattened into a very nice poster.', 'Everyone through except {a}. Awkward.'],
        mixed: ['Some went through. Some went thud.', 'Splinters for some, confetti for others.', 'Half a triumph, half a pile of noses.', 'The sound of paper tearing, and also of regret.'],
        winner: ['{a} has a nose for paper.', '{a} wins, with all their original teeth.', 'Champion of the doorway: {a}.', '{a} can apparently see through walls.', 'All hail {a}, breaker of paper.'],
        spoon: ['{a} takes the spoon, and several bruises.', '{a} has met every door in person.', 'A wooden spoon for {a}. Appropriately, it did not give way.', '{a} is now two centimetres shorter.', '{a} came last, flat out.'],
        level: ['A tie! Settle it at the next wall.', 'Dead level. The doors could not separate you.']
    };
    function pick(bank, name, recent = [], rand = Math.random) {
        const ids = BANK[bank].map((_, i) => bank + ':' + i);
        let fresh = ids.filter(id => !recent.includes(id));
        if (!fresh.length) {
            const oldest = Math.min(...ids.map(id => recent.lastIndexOf(id)));
            fresh = ids.filter(id => recent.lastIndexOf(id) === oldest);
        }
        const id = fresh[Math.floor(rand() * fresh.length)];
        return { line: BANK[bank][id.split(':')[1]].replace(/\{a\}/g, name || ''), recent: [...recent, id].slice(-60) };
    }
    // which bank suits what has just happened at a wall, and about whom
    function moment(record) {
        const through = record.runners.filter(r => r.through), splat = record.runners.filter(r => !r.through);
        if (!splat.length) return { bank: 'allThrough' };
        if (!through.length) return { bank: 'allSplat' };
        if (through.length === 1 && record.runners.length > 2) return { bank: 'oneThrough', name: through[0].name };
        if (splat.length === 1) return { bank: 'oneSplat', name: splat[0].name };
        return { bank: 'mixed' };
    }
    // The walls worth seeing again: the biggest pile-ups, lone escapes, then the last one.
    function highlights(history, most = 3) {
        if (!history.length) return [];
        const rate = r => {
            const through = r.runners.filter(x => x.through).length, splat = r.runners.length - through;
            return splat * 2 + (through === 1 && r.runners.length > 2 ? 5 : 0) + (!through ? 4 : 0) + r.wall * .1;
        };
        const last = history[history.length - 1];
        const best = history.slice(0, -1).sort((a, b) => rate(b) - rate(a)).slice(0, most - 1);
        return [...best.sort((a, b) => a.wall - b.wall), last];
    }

    return { DOORS, MAX, WALLS, WORTH, ALONE, CHOOSE, CHARGE, CRASH, READY, BANK, create, choose, step, view, pick, moment, highlights };
})();
