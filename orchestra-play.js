// The Reluctant Orchestra: the rules. Pure. The conductor cues who plays; each phone keeps its own
// beat and judges its own taps; with three or more, one musician is secretly playing their own tune.
const Orchestra = (() => {
    const B = typeof VRBase !== 'undefined' ? VRBase : require('./vrparty-base.js');
    const ROUND = 96, BAR = 8, SABOTAGE = 5;
    const INSTRUMENTS = ['Flute', 'Fiddle', 'Trumpet', 'Cello', 'Bells', 'Tuba'];
    const newGame = seed => B.create(seed, { applause: 0, goal: 40, wants: [], bar: -1, saboteur: null, caught: false, odd: 0, glareWait: 0 });
    const addPlayer = (g, id, name, bot) => B.join(g, id, name, bot, { cued: false, hits: 0, misses: 0, odd: 0, step: 0, think: 0 });
    function wanted(g, bar) {
        const r = B.rng(g.seed + 101 * (bar + 1)), n = g.players.length;
        const count = Math.max(1, Math.min(n, 1 + Math.floor(r() * Math.min(4, n))));
        return g.players.map(p => [r(), p.id]).sort((a, b) => a[0] - b[0]).slice(0, count).map(x => x[1]);
    }
    function start(g) {
        if (g.phase === 'play' || !g.players.length) return false;
        Object.assign(g, { phase: 'play', time: ROUND, clock: 0, applause: 0, won: null, caught: false, odd: 0, bar: -1, glareWait: 0, goal: [70, 110, 140, 155, 165, 175][Math.min(6, g.players.length) - 1] });
        for (const p of g.players) Object.assign(p, { cued: false, hits: 0, misses: 0, odd: 0, step: 0 });
        const r = B.rng(g.seed + 5 + g.seq);
        g.saboteur = g.players.length >= 3 ? g.players[Math.floor(r() * g.players.length)].id : null;
        B.emit(g, 'start', { goal: g.goal });
        turnPage(g);
        return true;
    }
    function turnPage(g) {
        const bar = Math.floor(g.clock / BAR);
        if (bar === g.bar) return;
        g.bar = bar; g.wants = wanted(g, bar); B.emit(g, 'page', {});
    }
    // the conductor: 'cue:<seat>' toggles a musician, 'glare:<seat>' accuses one
    function star(g, m) {
        if (g.phase !== 'play' || typeof m.id !== 'string') return false;
        const [kind, seat] = m.id.split(':'), p = g.players.find(x => x.seat === Number(seat));
        if (!p) return false;
        if (kind === 'cue') { p.cued = !p.cued; B.emit(g, p.cued ? 'cue' : 'hush', { id: p.id, name: p.name }); return true; }
        if (kind !== 'glare' || g.glareWait > 0 || g.caught || !g.saboteur) return false;
        g.glareWait = 8;
        if (p.id === g.saboteur) { g.caught = true; g.applause += 15; B.emit(g, 'caught', { id: p.id, name: p.name }); }
        else { g.applause -= 6; B.emit(g, 'wrongly', { id: p.id, name: p.name }); }
        return true;
    }
    // a musician's phone says what happened to its note
    function crew(g, id, m) {
        const p = B.find(g, id);
        if (!p || g.phase !== 'play') return;
        const pitch = Math.max(0, Math.min(15, Number(m.pitch) || 0));
        if (m.note === 'odd' && id === g.saboteur && !g.caught) { p.odd++; g.odd++; g.applause -= 2; B.emit(g, 'note', { id, seat: p.seat, odd: true, pitch }); return; }
        if (!p.cued) return;
        if (m.note === 'good') { p.hits++; g.applause += g.wants.includes(id) ? 1 : -.5; B.emit(g, 'note', { id, seat: p.seat, odd: false, pitch }); }
        else if (m.note === 'bad') { p.misses++; g.applause -= .5; B.emit(g, 'fluff', { id, seat: p.seat }); }
    }
    function step(g, dt) {
        if (g.phase !== 'play') return;
        g.time = Math.max(0, g.time - dt); g.clock += dt; g.glareWait = Math.max(0, g.glareWait - dt);
        for (const p of g.players) if (p.bot) {
            p.think -= dt;
            if (p.think > 0) continue;
            p.think = .75;
            if (p.id === g.saboteur && p.step % 7 === 3) crew(g, p.id, { note: 'odd', pitch: p.step % 16 });
            else if (p.cued) crew(g, p.id, { note: (p.step * 7 + p.seat) % 11 ? 'good' : 'bad', pitch: p.step % 16 });
            p.step++;
        }
        turnPage(g);
        if (g.time <= 0) {
            const sab = B.find(g, g.saboteur);
            g.phase = 'over';
            if (sab && !g.caught && sab.odd >= SABOTAGE) B.emit(g, 'escaped', { name: sab.name });
            g.won = g.applause >= g.goal;
            B.emit(g, 'over', { won: g.won });
        }
    }
    // a robot conductor follows the score
    function botStar(g, dt) {
        g.botT = (g.botT || 0) + dt;
        if (g.botT < .5 || g.phase !== 'play') return null;
        g.botT = 0;
        const p = g.players.find(x => x.cued !== g.wants.includes(x.id));
        if (p) return { id: 'cue:' + p.seat };
        const sab = B.find(g, g.saboteur);
        return sab && !g.caught && sab.odd >= 3 ? { id: 'glare:' + sab.seat } : null;
    }
    function view(g) {
        return { phase: g.phase, time: Math.ceil(g.time), applause: Math.round(g.applause), goal: g.goal, won: g.won, events: g.events, caught: g.caught, hunting: !!g.saboteur,
            saboteur: g.phase === 'over' ? B.find(g, g.saboteur)?.name || null : null,
            players: g.players.map(p => ({ id: p.id, name: p.name, seat: p.seat, bot: p.bot, cued: p.cued })) };
    }
    function secret(g, id) {
        const p = B.find(g, id);
        return p ? { cued: p.cued, saboteur: g.saboteur === id, caught: g.caught, odd: p.odd, need: SABOTAGE } : null;
    }
    const starView = g => ({ wants: g.wants.map(id => B.find(g, id)?.seat).filter(s => s !== undefined), next: Math.ceil(BAR - g.clock % BAR) });
    function awards(g) {
        const best = [...g.players].sort((a, b) => b.hits - a.hits)[0], sab = B.find(g, g.saboteur), out = [];
        if (best?.hits) out.push(['🎼 First chair', `${best.name}, ${best.hits} fine notes`]);
        if (sab) out.push(['🕵️ The wrecker', g.caught ? `${sab.name}, caught in the act` : sab.odd >= SABOTAGE ? `${sab.name} got clean away with it` : `${sab.name} lost their nerve`]);
        out.push(['👏 Applause', `${Math.round(g.applause)} of ${g.goal}`]);
        return out;
    }
    return { MIN: 1, ROUND, BAR, SABOTAGE, INSTRUMENTS, newGame, addPlayer, removePlayer: B.leave, rekey: B.rekey, start, step, star, crew, botStar, view, secret, starView, awards };
})();
if (typeof module !== 'undefined') module.exports = Orchestra;
