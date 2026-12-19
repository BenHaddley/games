// The rules of Splinter Sprint: a race through six walls of four doors, each runner at their own
// pace. Paper doors give way; solid ones flatten you and are marked for all to see. A smashed door
// stands open to whoever is close behind, until the crew rebuilds that wall and shuffles it.
// Pure - the host runs it, and which doors are paper never leaves it.
const Sprint = (() => {
    const DOORS = [
        { name: 'Blue', color: '#3f9bff', mark: '●' }, { name: 'Orange', color: '#ff8a2a', mark: '▲' },
        { name: 'Green', color: '#3ccf5e', mark: '■' }, { name: 'Yellow', color: '#ffd21f', mark: '★' }
    ];
    const MAX = 6, WALLS = 6, RACES = 3, PAPER = 2;
    const READY = 3, RUN = .8, SPLAT = 2, HOLE = 3, THROUGH = .7;
    const WAIT_FOR_REST = 12, LIMIT = 75, PODIUM = 6;

    function random(s) {
        s.seed = (s.seed + 0x6d2b79f5) >>> 0;
        let t = s.seed;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    function shuffledDoors(s) {
        const order = [0, 1, 2, 3];
        for (let i = 3; i > 0; i--) { const j = Math.floor(random(s) * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
        return [0, 1, 2, 3].map(door => order.indexOf(door) < PAPER);
    }
    const freshWall = s => ({ paper: shuffledDoors(s), bricks: [false, false, false, false], hole: -1, holeAt: 0 });

    // players: [{ id, name, seat, face, bot }]
    function create(players, { seed = Math.floor(Math.random() * 2 ** 32), races = RACES } = {}) {
        if (!players.length) return null;
        const s = {
            seed: seed >>> 0, time: 0, since: 0, phase: 'ready', race: 1, races, firstAt: null, walls: [], log: [],
            runners: players.slice(0, MAX).map(p => ({
                id: p.id, name: p.name, seat: p.seat, face: p.face, bot: !!p.bot, away: false,
                points: 0, splats: 0, smashed: 0, followed: 0, wins: 0
            }))
        };
        lineUp(s);
        return s;
    }
    function lineUp(s) {
        s.walls = Array.from({ length: WALLS }, () => freshWall(s));
        s.firstAt = null;
        for (const r of s.runners) Object.assign(r, { wall: 0, state: 'choose', at: 0, door: -1, finished: null, think: 0 });
    }
    function enter(s, phase) { s.phase = phase; s.since = s.time; }
    const clock = s => s.time - s.since;                   // the race clock

    // Tap a door: off you go at it.
    function choose(s, index, door) {
        const r = s?.runners[index];
        if (!r || s.phase !== 'race' || r.state !== 'choose' || !(door >= 0 && door < 4) || s.walls[r.wall].bricks[door]) return false;
        r.state = 'run';
        r.door = door;
        r.at = s.time;
        return true;
    }

    // what a robot (or an empty chair) goes for
    function botDoor(s, r) {
        const wall = s.walls[r.wall];
        if (wall.hole >= 0) return wall.hole;
        const open = [0, 1, 2, 3].filter(door => !wall.bricks[door]);
        return open[Math.floor(random(s) * open.length)];
    }

    function arrive(s, r) {
        const wall = s.walls[r.wall], through = wall.paper[r.door], followed = wall.hole === r.door;
        if (through) {
            if (followed) r.followed++;
            else { r.smashed++; wall.hole = r.door; wall.holeAt = s.time; }
            s.log.push({ kind: followed ? 'follow' : 'smash', at: s.time, race: s.race, wall: r.wall, name: r.name });
            r.wall++;
            r.state = 'choose';
            r.door = -1;
            r.at = s.time;
            if (r.wall >= WALLS) {
                r.state = 'done';
                r.finished = clock(s);
                s.firstAt ??= s.time;
                s.log.push({ kind: 'finish', at: s.time, race: s.race, wall: WALLS, name: r.name, finished: r.finished });
            }
        } else {
            wall.bricks[r.door] = true;
            r.splats++;
            r.state = 'splat';
            r.at = s.time;
            s.log.push({ kind: 'splat', at: s.time, race: s.race, wall: r.wall, name: r.name });
        }
    }

    // first home first; then whoever got furthest
    const order = runners => runners.slice().sort((a, b) =>
        (a.finished ?? Infinity) - (b.finished ?? Infinity) || b.wall - a.wall || a.splats - b.splats);

    function finishRace(s) {
        const places = order(s.runners);
        places.forEach((r, i) => { r.points += places.length - i - 1 + (i === 0 ? 1 : 0); });
        places[0].wins++;
        enter(s, 'done');
    }

    const TICK = 1 / 30;
    function tick(s, dt) {
        s.time += dt;
        const age = s.time - s.since;
        if (s.phase === 'ready') {
            if (age >= READY) { enter(s, 'race'); for (const r of s.runners) r.at = s.time; }
        } else if (s.phase === 'race') {
            for (const wall of s.walls) {
                if (wall.hole >= 0 && s.time - wall.holeAt >= HOLE) Object.assign(wall, freshWall(s));
            }
            for (const r of s.runners) {
                const wall = s.walls[r.wall];
                if (r.state === 'run' && s.time - r.at >= (wall.hole === r.door ? THROUGH : RUN)) arrive(s, r);
                else if (r.state === 'splat' && s.time - r.at >= SPLAT) { r.state = 'choose'; r.door = -1; r.at = s.time; r.think = 0; }
                else if (r.state === 'choose' && (r.bot || r.away)) {
                    r.think ||= .35 + random(s) * 1.1;
                    if (s.time - r.at >= (s.walls[r.wall].hole >= 0 ? .25 : r.think)) { choose(s, s.runners.indexOf(r), botDoor(s, r)); r.think = 0; }
                }
            }
            const home = s.runners.filter(r => r.state === 'done').length;
            if (home === s.runners.length || (s.firstAt !== null && s.time - s.firstAt >= WAIT_FOR_REST) || age >= LIMIT) finishRace(s);
        } else if (s.phase === 'done' && age >= PODIUM) {
            if (s.race >= s.races) enter(s, 'over');
            else { s.race++; lineUp(s); enter(s, 'ready'); }
        }
    }
    function step(s, dt) {
        for (let left = Math.min(dt, 5); left > 1e-9; left -= TICK) tick(s, Math.min(TICK, left));
    }

    // What screens are told: what has been found out, never what has not.
    function view(s) {
        return {
            time: s.time, since: s.since, phase: s.phase, race: s.race, races: s.races,
            walls: s.walls.map(w => ({ bricks: w.bricks.slice(), hole: w.hole, holeAt: w.holeAt })),
            runners: s.runners.map(r => ({
                id: r.id, name: r.name, seat: r.seat, face: r.face, bot: r.bot, away: r.away, points: r.points,
                splats: r.splats, smashed: r.smashed, followed: r.followed, wins: r.wins,
                wall: r.wall, state: r.state, at: r.at, door: r.door, finished: r.finished
            }))
        };
    }

    // ── highlights ──────────────────────────────────────────────────────────
    const BEFORE = 1.6, AFTER = 1.4;
    const TITLES = { pileup: 'PILE-UP!', photo: 'PHOTO FINISH!', lastgasp: 'AT THE LAST DOOR!', flattened: 'FLATTENED!' };
    const RANK = { photo: 5, lastgasp: 4, pileup: 3, flattened: 1 };
    // The best moments of a log, at most `most`, apart from each other, in the order they happened.
    function moments(log, most = 3) {
        const found = [];
        log.forEach((e, i) => {
            const earlier = log.slice(0, i);
            if (e.kind === 'splat') {
                const together = earlier.filter(o => o.kind === 'splat' && e.at - o.at < 1.2 && o.race === e.race);
                found.push(together.length ? { kind: 'pileup', at: e.at, who: [together[together.length - 1].name, e.name] } : { kind: 'flattened', at: e.at, who: [e.name] });
            }
            if (e.kind === 'finish') {
                const first = earlier.filter(o => o.kind === 'finish' && o.race === e.race);
                if (first.length === 1 && e.at - first[0].at < 1.5) found.push({ kind: 'photo', at: e.at, who: [first[0].name, e.name] });
                if (!first.length && earlier.some(o => o.race === e.race && o.kind === 'splat' && o.wall === WALLS - 1 && e.at - o.at < 6)) found.push({ kind: 'lastgasp', at: e.at, who: [e.name] });
            }
        });
        const chosen = [];
        for (const m of found.sort((a, b) => RANK[b.kind] - RANK[a.kind] || b.at - a.at)) {
            if (chosen.length >= most) break;
            if (!chosen.some(c => Math.abs(c.at - m.at) < BEFORE + AFTER)) chosen.push(m);
        }
        return chosen.sort((a, b) => a.at - b.at);
    }

    // ── what gets said ──────────────────────────────────────────────────────
    const BANK = {
        pileup: ['{a} and {b}, sharing a door and a headache.', 'Two for one! {a} and {b} are now flat.', '{a} led, {b} followed, both went thud.', 'A traffic jam of noses: {a} and {b}.'],
        flattened: ['{a} found the wood.', '{a} is having a little lie down.', 'That door did not budge for {a}.', '{a} has become a welcome mat.', 'Splat. {a} will be right back.'],
        photo: ['{a} pips {b} by a splinter!', 'Nothing in it! {a}, then {b}.', '{b} is already asking for a replay. {a} is not.'],
        lastgasp: ['{a} sneaks it at the very last door!', 'What a finish from {a}!', '{a} was patient. Patience has paid.'],
        winner: ['{a} is the fastest thing through a door.', '{a} wins, leaving a trail of confetti.', 'All hail {a}, champion splinterer.', '{a} should be banned from owning a front door.', 'Carpenters everywhere fear {a}.'],
        spoon: ['{a} takes the spoon. It is made of the same stuff as the doors.', '{a} has met every plank personally.', 'A spoon for {a}, who got there eventually. Mostly.', '{a}: slow, steady, and flat.', '{a} is still knocking politely.'],
        sneaky: ['{a} mostly used other people’s holes.', '{a} follows the leader, very professionally.', 'Why smash when {a} can stroll?'],
        level: ['A tie! Race it again.', 'Dead level, and every door is furious.']
    };
    function pick(bank, names, recent = [], rand = Math.random) {
        const ids = BANK[bank].map((_, i) => bank + ':' + i);
        let fresh = ids.filter(id => !recent.includes(id));
        if (!fresh.length) {
            const oldest = Math.min(...ids.map(id => recent.lastIndexOf(id)));
            fresh = ids.filter(id => recent.lastIndexOf(id) === oldest);
        }
        const id = fresh[Math.floor(rand() * fresh.length)];
        return { line: BANK[bank][id.split(':')[1]].replace(/\{a\}/g, names[0] || '').replace(/\{b\}/g, names[1] || ''), recent: [...recent, id].slice(-60) };
    }

    return { DOORS, MAX, WALLS, RACES, PAPER, READY, RUN, SPLAT, HOLE, BEFORE, AFTER, TITLES, BANK, create, choose, step, view, order, moments, pick };
})();
