// The bits every "one in a headset, the rest on phones" game's rules share. Pure.
const VRBase = (() => {
    function create(seed, extra) { return { seed: seed >>> 0 || 1, phase: 'lobby', players: [], time: 0, clock: 0, seq: 0, events: [], won: null, ...extra }; }
    function rng(seed) {
        let a = seed >>> 0 || 1;
        return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    }
    function emit(g, type, extra) { g.events.push({ seq: ++g.seq, type, ...extra }); if (g.events.length > 20) g.events.shift(); }
    function join(g, id, name, bot, fields) {
        let p = g.players.find(x => x.id === id);
        if (p) { p.name = name; return p; }
        const used = new Set(g.players.map(x => x.seat));
        let seat = 0; while (used.has(seat)) seat++;
        p = { id, name, bot: !!bot, seat, ...fields };
        g.players.push(p);
        return p;
    }
    const find = (g, id) => g.players.find(p => p.id === id);
    const leave = (g, id) => { g.players = g.players.filter(p => p.id !== id); };
    const rekey = (g, from, to) => { const p = find(g, from); if (p) p.id = to; };
    const COLOURS = ['#ff7a6a', '#6fb6f0', '#8fe27a', '#ffd34a', '#d79bff', '#ff9ad0'];
    return { create, rng, emit, join, find, leave, rekey, COLOURS };
})();
if (typeof module !== 'undefined') module.exports = VRBase;
