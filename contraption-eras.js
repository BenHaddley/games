// The Contraption: where and when the machine is. What lies ahead through the porthole, what surrounds
// the machine, and what the dashboard says. contraption-sky.js does the actual looking out.
const ContraptionEras = (() => {
    const STOPS = (typeof Contraption !== 'undefined' ? Contraption : require('./contraption-play.js')).STOPS;
    const TODAY = new Date().getFullYear(), ROUTE = ['pharaohs', 'sail', 'home'];
    const PLACES = { ...STOPS, home: { year: TODAY, where: 'Home, in time for tea' }, dino: { year: -66e6, where: 'Dinosaur country' } };
    // where this jump is headed, and where it set out from (wherever we were stranded, at first)
    function leg(state) {
        const route = state?.route || ROUTE, jump = state?.jump || 0;
        return { to: route[jump] || 'home', from: jump ? route[jump - 1] : state?.from || 'dino' };
    }
    const progressOf = state => { const f = state?.faults || []; return f.length ? f.filter(x => x.fixed).length / f.length : 0; };

    // through the porthole
    function sceneFor(state) {
        const p = state?.phase, { to, from } = leg(state);
        if (p === 'jump') return progressOf(state) ? { name: 'vortex', to } : { name: from };
        return { name: p === 'home' ? 'home' : p === 'dino' ? 'dino' : from };   // in the lobby, where we're stranded
    }
    // All round. Broken, it has not budged from where it set out. Each fault put right carries it
    // further: first into the time tunnel, then out among the planets, then there.
    function skyFor(state) {
        if (state?.phase !== 'jump') return { name: sceneFor(state).name };
        const { to, from } = leg(state), k = progressOf(state);
        if (!k) return { name: from };
        return k > .5 ? { name: 'space' } : { name: 'vortex', to };
    }

    // every view this journey can show, starting with the present one: the order to get them ready in
    function ahead(state) {
        const all = [{ name: state?.from || 'dino' }];
        for (const to of state?.route || ROUTE) all.push({ name: 'vortex', to }, { name: 'space' }, { name: to });
        all.push({ name: 'dino' });                                 // where a failed jump goes
        const now = skyFor(state), i = Math.max(0, all.findIndex(s => s.name === now.name && s.to === now.to));
        return [...all.slice(i), ...all.slice(0, i)];
    }

    // ── the dashboard: when and where we are, right now ───────────────────
    const yearName = y => y <= -1e6 ? `${Math.round(-y / 1e6)} MILLION BC` : y < 0 ? `${-y} BC` : `AD ${y}`;
    function readout(state) {
        const view = skyFor(state), flying = state?.phase === 'jump', k = flying ? progressOf(state) : 0;
        const { to, from } = leg(state), goal = PLACES[to], at = PLACES[view.name];
        const out = { when: at ? yearName(at.year) : '', where: at ? at.where : '', next: '' };
        if (flying) out.next = `Next stop: ${goal.where}, ${yearName(goal.year)} · mend ${(state.faults || []).filter(f => !f.fixed).length} more`;
        else if (state?.phase !== 'home') out.next = 'Home is three jumps away';
        if (!k) return out;
        // on the way: the year has got as far as the mending has
        const start = PLACES[from].year;
        return { ...out, when: yearName(Math.round(start + (goal.year - start) * k)), where: view.name === 'space' ? 'Deep space' : 'In the time stream' };
    }

    // ── the picture writing carved on the temple ──────────────────────────
    let g = null;
    const TAU = Math.PI * 2;
    const disc = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
    const oval = (x, y, rx, ry, c, a = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, TAU); g.fill(); };
    const poly = (pts, c) => { g.fillStyle = c; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill(); };
    const line = (pts, c, wide) => { g.strokeStyle = c; g.lineWidth = wide; g.lineCap = g.lineJoin = 'round'; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); };
    const at = (x, y, s, draw) => { g.save(); g.translate(x, y); g.scale(s, s); draw(); g.restore(); };
    const INK = ['#1f5f8b', '#a8321f', '#2f6b35', '#3a2414'];
    const GLYPH = [
        c => { g.beginPath(); g.moveTo(-8, 0); g.quadraticCurveTo(0, -8, 8, 0); g.quadraticCurveTo(0, 8, -8, 0); g.stroke(); disc(0, 0, 2.6, c); line([[-2, 6], [-5, 10]], c, 2); },   // eye
        c => { oval(-1, 1, 6, 4, c, -.3); disc(5, -5, 3.2, c); poly([[7, -6], [11, -4], [7, -3]], c); line([[-2, 4], [-3, 10]], c, 2); line([[2, 4], [3, 10]], c, 2); poly([[-6, 0], [-11, 5], [-4, 3]], c); },   // bird
        c => { g.beginPath(); g.ellipse(0, -5, 4, 5, 0, 0, TAU); g.stroke(); line([[0, 0], [0, 11]], c, 2.6); line([[-6, 2], [6, 2]], c, 2.6); },   // loop and cross
        c => { for (const y of [-4, 3]) line([[-10, y], [-6, y - 4], [-2, y], [2, y - 4], [6, y], [10, y - 4]], c, 2.2); },   // water
        c => { line([[0, 11], [0, -10]], c, 2.2); oval(4, -5, 3, 7, c, .35); },   // reed
        c => { g.beginPath(); g.arc(0, 0, 7, 0, TAU); g.stroke(); disc(0, 0, 2.4, c); },   // sun
        c => { oval(0, 1, 5, 7, c); disc(0, -8, 2.6, c); for (const x of [-1, 1]) for (const y of [-3, 2, 7]) line([[x * 4, y], [x * 10, y - 2]], c, 1.6); },   // beetle
        c => line([[-10, 6], [-5, -2], [0, 5], [5, -3], [7, -8], [11, -7]], c, 2.8),   // snake
        c => { line([[-8, -4], [0, 8], [8, -4], [-8, -4]], c, 2.4); line([[0, -4], [0, -10]], c, 2); },   // jar
        c => { line([[-6, 10], [-6, -6], [6, -6], [6, 10]], c, 2.4); line([[-9, -10], [9, -10]], c, 2.4); }   // doorway
    ];
    function glyph(i, x, y, s) {
        const c = INK[i % INK.length];
        at(x, y, s, () => { g.strokeStyle = c; g.lineWidth = 2.2; g.lineCap = g.lineJoin = 'round'; GLYPH[i % GLYPH.length](c); });
    }
    const stamp = (ctx, i, x, y, s) => { g = ctx; glyph(i, x, y, s); };
    return { ahead, sceneFor, skyFor, readout, glyph: stamp, STOPS };
})();
if (typeof module !== 'undefined') module.exports = ContraptionEras;
