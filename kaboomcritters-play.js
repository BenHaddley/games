// The rules of Kaboom Critters: hot potato with a hidden fuse. Pure - no DOM, no clocks of its
// own, all chance drawn from the seed - so the host runs it and the tests can.
//
// Holding the bomb scores points, faster the longer you dare. Throw it at anyone you like. Points
// won this round are at risk until the bomb goes off: whoever has it then loses that round's
// points, everybody else banks theirs for good.
const Kaboom = (() => {
    const CAST = [
        { key: 'penguin', name: 'Penguin', color: '#4cc9ff', colorName: 'Blue' },
        { key: 'fox', name: 'Fox', color: '#ff8a3d', colorName: 'Orange' },
        { key: 'frog', name: 'Frog', color: '#5fe06a', colorName: 'Green' },
        { key: 'duck', name: 'Duck', color: '#ffd93d', colorName: 'Yellow' },
        { key: 'pig', name: 'Pig', color: '#ff7eb6', colorName: 'Pink' },
        { key: 'owl', name: 'Owl', color: '#b58cff', colorName: 'Purple' }
    ];
    const MIN_PLAYERS = 2, MAX_PLAYERS = 6;
    const FLIGHT = .55;                // seconds a thrown bomb is in the air
    const CATCH_LOCK = .45;            // hands full: no throwing it straight back
    // Anything can happen early; very long ones are rare enough to be a shock.
    const FUSE_MIN = 5, FUSE_MAX = 35;
    const READY = 2.6;                 // "get ready" before each fuse is lit
    const BOOM_PAUSE = 4.5;
    const AWAY_THROW = 1.5;            // a player who has gone does not sit on the bomb
    const rate = held => Math.min(40, 10 + held * 6);      // points a second

    function random(s) {               // a small seeded generator, stored in the state
        s.seed = (s.seed + 0x6d2b79f5) >>> 0;
        let t = s.seed;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    const between = (s, a, b) => a + random(s) * (b - a);

    // players: [{ id, name, seat, bot }] - seat 0..5 picks the critter
    function create(players, { rounds = 5, seed = Math.floor(Math.random() * 2 ** 32) } = {}) {
        if (players.length < MIN_PLAYERS) return null;
        const s = {
            seed: seed >>> 0, time: 0, rounds, round: 1, phase: 'ready', since: 0, holder: 0, flight: null,
            held: 0, lit: 0, fuse: 0, boomed: null, lost: 0,
            players: players.slice(0, MAX_PLAYERS).map(p => ({
                id: p.id, name: p.name, seat: p.seat, face: p.face, bot: !!p.bot, away: false,
                score: 0, pot: 0, booms: 0, throws: 0, targeted: 0, longest: 0, nerve: 0, wait: 0
            }))
        };
        s.holder = Math.floor(random(s) * s.players.length);
        return s;
    }

    // What a robot (or an empty chair) does next with the bomb, decided as it arrives.
    function arrive(s, index) {
        const p = s.players[index];
        s.holder = index;
        s.held = 0;
        if (p.bot) {
            if (!p.nerve) p.nerve = between(s, .7, 2.6);          // its character, for the match
            p.wait = Math.max(CATCH_LOCK, p.nerve * between(s, .5, 1.7));
        }
    }

    function light(s) {
        s.phase = 'live';
        s.since = s.time;
        s.lit = 0;
        s.fuse = FUSE_MIN + (FUSE_MAX - FUSE_MIN) * random(s) ** 1.5;
        arrive(s, s.holder);
    }

    function pass(s, from, to) {
        if (!s || s.phase !== 'live' || s.flight || s.holder !== from) return false;
        if (from === to || !s.players[to] || s.held < CATCH_LOCK) return false;
        s.flight = { from, to, at: s.time };
        s.players[from].throws++;
        s.players[to].targeted++;
        return true;
    }

    function botTarget(s, from) {
        const others = s.players.map((_, i) => i).filter(i => i !== from);
        const worth = i => s.players[i].score + s.players[i].pot;
        const leader = others.slice().sort((a, b) => worth(b) - worth(a))[0];
        return random(s) < .45 ? leader : others[Math.floor(random(s) * others.length)];
    }

    function explode(s) {
        // in the air counts as the catcher's: that is where it is heading
        const victim = s.flight ? s.flight.to : s.holder;
        s.holder = victim;
        s.flight = null;
        s.boomed = victim;
        s.phase = 'boom';
        s.since = s.time;
        const p = s.players[victim];
        s.lost = Math.round(p.pot);
        p.pot = 0;
        p.booms++;
        for (const other of s.players) {
            other.score += Math.round(other.pot);
            other.pot = 0;
        }
    }

    const TICK = 1 / 30;
    function tick(s, dt) {
        s.time += dt;
        if (s.phase === 'ready') {
            if (s.time - s.since >= READY) light(s);
        } else if (s.phase === 'live') {
            s.lit += dt;
            if (s.flight) {
                if (s.time - s.flight.at >= FLIGHT) {
                    const to = s.flight.to;
                    s.flight = null;
                    arrive(s, to);
                }
            } else {
                const p = s.players[s.holder];
                s.held += dt;
                p.pot += rate(s.held) * dt;
                p.longest = Math.max(p.longest, s.held);
                if (p.bot && s.held >= p.wait) pass(s, s.holder, botTarget(s, s.holder));
                else if (!p.bot && p.away && s.held >= AWAY_THROW) pass(s, s.holder, botTarget(s, s.holder));
            }
            if (s.lit >= s.fuse) explode(s);
        } else if (s.phase === 'boom' && s.time - s.since >= BOOM_PAUSE) {
            if (s.round >= s.rounds) {
                s.phase = 'over';
                s.since = s.time;
            } else {
                s.round++;
                s.phase = 'ready';
                s.since = s.time;
                s.boomed = null;      // whoever it got starts the next one
            }
        }
    }
    function step(s, dt) {
        for (let left = Math.min(dt, 5); left > 1e-9; left -= TICK) tick(s, Math.min(TICK, left));
    }

    // What every screen is told. The fuse and the seed stay with the host: not knowing is the game.
    function view(s) {
        return {
            time: s.time, rounds: s.rounds, round: s.round, phase: s.phase, since: s.since, holder: s.holder,
            flight: s.flight && { ...s.flight }, held: s.held, lit: s.lit, boomed: s.boomed, lost: s.lost,
            players: s.players.map(p => ({
                id: p.id, name: p.name, seat: p.seat, face: p.face, bot: p.bot, away: p.away, score: p.score, pot: Math.round(p.pot),
                booms: p.booms, throws: p.throws, targeted: p.targeted, longest: p.longest
            }))
        };
    }

    // best first
    const standings = players => players.slice().sort((a, b) => b.score - a.score || a.booms - b.booms);

    return { CAST, MIN_PLAYERS, MAX_PLAYERS, FLIGHT, CATCH_LOCK, FUSE_MIN, FUSE_MAX, READY, BOOM_PAUSE, rate, create, pass, step, view, standings };
})();
