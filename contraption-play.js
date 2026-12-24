// The Contraption: the rules. Pure (no DOM, no network), so the tests can play it.
const Contraption = (() => {
    const MORE = typeof ContraptionPuzzles !== 'undefined' ? ContraptionPuzzles : require('./contraption-puzzles.js');
    const COLORS = ['red', 'blue', 'green', 'yellow'];
    const HEX = { red: '#e5484d', blue: '#3b8cf0', green: '#3fb665', yellow: '#f2c230', purple: '#9d6ae0' };
    const PATTERNS = ['plain', 'striped', 'spotted'];
    // You are stranded somewhere in time. Three jumps get you home; fail one and the dinosaurs get you.
    // Where you start and the two stops on the way are drawn from twenty-two, so no two voyages need be alike.
    const JUMPS = [{ faults: 2, time: 180 }, { faults: 3, time: 210 }, { faults: 4, time: 240 }];
    const STOPS = {
        ice: { year: -20000, where: 'Ice Age Siberia', era: 'the Ice Age' },
        pharaohs: { year: -2550, where: 'Giza, Egypt', era: 'the Pharaohs' },
        stonehenge: { year: -2400, where: 'Stonehenge, England', era: 'Stonehenge' },
        greece: { year: -440, where: 'Athens, Greece', era: 'Ancient Athens' },
        rome: { year: 80, where: 'Rome, Italy', era: 'Ancient Rome' },
        maya: { year: 750, where: 'Yucatán, Mexico', era: 'the Maya' },
        viking: { year: 900, where: 'A fjord in Norway', era: 'the Vikings' },
        moai: { year: 1400, where: 'Easter Island', era: 'the stone heads' },
        wall: { year: 1500, where: 'The Great Wall, China', era: 'the Great Wall' },
        sail: { year: 1720, where: 'The Spanish Main', era: 'the Age of Sail' },
        west: { year: 1875, where: 'Arizona, America', era: 'the Wild West' },
        moon: { year: 1969, where: 'The Moon', era: 'the Moon landing' },
        atlantis: { year: -9600, where: 'Atlantis, under the sea', era: 'Atlantis' },
        castle: { year: 1250, where: 'A castle in Wales', era: 'knights and castles' },
        peru: { year: 1450, where: 'Machu Picchu, Peru', era: 'the Incas' },
        venice: { year: 1520, where: 'Venice, Italy', era: 'old Venice' },
        agra: { year: 1650, where: 'The Taj Mahal, India', era: 'the Taj Mahal' },
        japan: { year: 1830, where: 'Mount Fuji, Japan', era: 'old Japan' },
        london: { year: 1888, where: 'London, England', era: 'Victorian London' },
        pole: { year: 1911, where: 'The South Pole', era: 'the polar explorers' },
        mars: { year: 2150, where: 'A colony on Mars', era: 'the Mars colony' },
        future: { year: 3000, where: 'The city of tomorrow', era: 'the far future' }
    };
    const KINDS = ['pipes', 'levers', 'glyphs', 'cuckoo', ...Object.keys(MORE)];
    const each = (first, key) => ({ ...first, ...Object.fromEntries(Object.entries(MORE).map(([k, v]) => [k, v[key]])) });
    const NAMES = each({ pipes: 'The Steam Pipes', levers: 'The Lever Bank', glyphs: 'The Symbol Buttons', cuckoo: 'The Cuckoo Clock' }, 'name');
    const THINGS = each({ pipes: 'PIPES', levers: 'LEVERS', glyphs: 'SYMBOLS', cuckoo: 'CUCKOO' }, 'thing');
    const STRIKES = 3, PENALTY = 20, DINO_SECS = 9;
    // our own symbols, as strokes in a 100 x 100 box: the cabin paints them and the phones show them as SVG
    const GLYPHS = {
        kite: 'M50 8 L82 42 L50 72 L18 42 Z M50 72 L42 84 L58 92',
        fork: 'M28 12 V44 Q50 66 72 44 V12 M50 12 V90',
        eye: 'M10 50 Q50 14 90 50 Q50 86 10 50 Z M50 40 V60',
        hook: 'M62 10 V66 Q62 90 40 88 Q22 84 26 64 M46 26 H80',
        ladder: 'M32 8 V92 M68 8 V92 M32 28 H68 M32 50 H68 M32 72 H68',
        moon: 'M64 12 Q18 20 22 56 Q30 92 74 86 Q44 72 44 50 Q44 24 64 12 Z',
        bolt: 'M60 8 L28 54 H50 L40 92 L76 42 H52 Z',
        anchor: 'M50 22 V90 M30 38 H70 M16 62 Q24 90 50 90 Q76 90 84 62 M50 8 a7 7 0 1 0 .1 0',
        crown: 'M14 74 L20 26 L38 52 L50 16 L62 52 L80 26 L86 74 Z M14 88 H86',
        fish: 'M14 50 Q40 14 70 50 Q40 86 14 50 Z M70 50 L90 30 V70 Z',
        gate: 'M18 90 V44 Q50 2 82 44 V90 M50 24 V90 M18 62 H82',
        spiral: 'M50 50 Q62 50 60 60 Q54 74 40 64 Q28 46 46 34 Q72 26 78 52 Q80 88 44 86 Q10 80 14 44',
        star: 'M50 8 V92 M8 50 H92 M22 22 L78 78 M78 22 L22 78',
        cup: 'M22 18 H78 Q76 62 50 62 Q24 62 22 18 Z M50 62 V84 M30 88 H70'
    };

    function rng(seed) {
        let a = seed >>> 0 || 1;
        return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    }
    const pick = (r, list) => list[Math.floor(r() * list.length)];
    function mix(r, list) { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
    // [[word]] marks a word that may be blotted out on a sheet
    const mark = w => '[[' + String(w).toUpperCase() + ']]';

    // ── pipes ────────────────────────────────────────────────────────────────
    function pipeHolds(c, f) {
        const hiss = f.pipes[f.hiss];
        if (c.type === 'pattern') return hiss.pattern === c.value;
        if (c.type === 'color') return hiss.color === c.value;
        if (c.type === 'twin') return f.pipes.filter(p => p.color === c.value).length > 1;
        return f.pipes[0].color === c.value;                               // 'first'
    }
    function pipeValve(t, f) {
        if (t.type === 'own') return f.hiss;
        if (t.type === 'left') return 0;
        if (t.type === 'right') return f.pipes.length - 1;
        if (t.type === 'beside') return f.hiss === 0 ? 1 : f.hiss - 1;
        return f.pipes.findIndex(p => p.color === t.value);                 // 'color', -1 if there is none
    }
    function makePipes(r) {
        for (let tries = 0; tries < 200; tries++) {
            const count = 5;
            const pipes = Array.from({ length: count }, () => ({ color: pick(r, COLORS), pattern: pick(r, PATTERNS) }));
            const f = { kind: 'pipes', pipes, hiss: Math.floor(r() * count), fixed: false };
            const conds = mix(r, [{ type: 'pattern', value: pick(r, PATTERNS) }, { type: 'color', value: pick(r, COLORS) }, { type: 'twin', value: pick(r, COLORS) }, { type: 'first', value: pick(r, COLORS) }]).slice(0, 3);
            const targets = mix(r, [{ type: 'left' }, { type: 'right' }, { type: 'beside' }, { type: 'color', value: pick(r, COLORS) }]);
            f.rules = conds.map((c, i) => ({ if: c, then: targets[i] }));
            const hit = f.rules.find(x => pipeHolds(x.if, f));
            f.answer = pipeValve(hit ? hit.then : { type: 'own' }, f);
            if (f.answer >= 0) return f;
        }
        throw new Error('no pipe puzzle');
    }
    const condText = c => c.type === 'pattern' ? `the hissing pipe is ${mark(c.value)}` : c.type === 'color' ? `the hissing pipe is ${mark(c.value)}`
        : c.type === 'twin' ? `there are two or more ${mark(c.value)} pipes` : `the pipe on the far left is ${mark(c.value)}`;
    const targetText = t => t.type === 'own' ? 'the valve under the hissing pipe' : t.type === 'left' ? `the valve on the far ${mark('left')}` : t.type === 'right' ? `the valve on the far ${mark('right')}`
        : t.type === 'beside' ? 'the valve just left of the hissing pipe (if it is the first, the second valve)' : `the valve under the first ${mark(t.value)} pipe from the left`;

    // ── levers ───────────────────────────────────────────────────────────────
    function makeLevers(r) {
        const knobs = Array.from({ length: 5 }, () => pick(r, COLORS)), lamp = pick(r, ['red', 'blue', 'green']), table = {};
        for (const l of ['red', 'blue', 'green']) table[l] = mix(r, COLORS).slice(0, 2);
        const answer = knobs.map(k => table[lamp].includes(k));
        const up = knobs.map(() => r() < .5);
        if (up.every((v, i) => v === answer[i])) up[0] = !up[0];
        return { kind: 'levers', knobs, lamp, table, up, answer, fixed: false };
    }
    // ── symbols ──────────────────────────────────────────────────────────────
    function makeGlyphs(r) {
        for (let tries = 0; tries < 200; tries++) {
            const all = Object.keys(GLYPHS);
            const lists = Array.from({ length: 4 }, () => mix(r, all).slice(0, 7));
            const home = Math.floor(r() * 4), buttons = mix(r, lists[home]).slice(0, 4);
            if (lists.filter(l => buttons.every(g => l.includes(g))).length !== 1) continue;
            const answer = lists[home].filter(g => buttons.includes(g)).map(g => buttons.indexOf(g));
            return { kind: 'glyphs', lists, buttons, answer, done: [], fixed: false };
        }
        throw new Error('no symbol puzzle');
    }
    // ── cuckoo ───────────────────────────────────────────────────────────────
    const SUMS = [
        { text: 'add THREE to the number of calls', f: n => n + 3, word: 'three' }, { text: 'add FIVE to the number of calls', f: n => n + 5, word: 'five' },
        { text: 'DOUBLE the number of calls', f: n => n * 2, word: 'double' }, { text: 'take the number of calls away from TWELVE', f: n => 12 - n, word: 'twelve' },
        { text: 'double the calls, then take away ONE', f: n => n * 2 - 1, word: 'one' }, { text: 'add SIX to the number of calls', f: n => n + 6, word: 'six' }
    ];
    function makeCuckoo(r) {
        const roof = pick(r, ['red', 'blue', 'green', 'yellow']), calls = 2 + Math.floor(r() * 5), sums = mix(r, SUMS.map((_, i) => i)).slice(0, 4), table = {};
        COLORS.forEach((c, i) => { table[c] = sums[i]; });
        const answer = SUMS[table[roof]].f(calls);
        let dial = 1 + Math.floor(r() * 12);
        if (dial === answer) dial = dial % 12 + 1;
        return { kind: 'cuckoo', roof, calls, table, dial, answer, sang: 0, fixed: false };
    }
    const MAKE = { pipes: makePipes, levers: makeLevers, glyphs: makeGlyphs, cuckoo: makeCuckoo };

    // ── the game ─────────────────────────────────────────────────────────────
    // the places in a shuffled order, for choosing where a voyage starts
    function anywhere(seed, voyage) { return mix(rng(seed + 1301 * voyage + 613), Object.keys(STOPS)); }
    function newGame(seed) { return { seed: seed >>> 0, blots: true, bag: [], shuffles: 0, attempt: 0, voyage: 0, from: anywhere(seed >>> 0, 0)[0], route: ['pharaohs', 'sail', 'home'], wanted: [], phase: 'lobby', jump: 0, faults: [], strikes: 0, time: 0, wait: 0, mistakes: 0, seq: 0, events: [], log: [], clock: 0, since: 0, votes: {}, skips: 0 }; }
    function emit(g, type, extra) { g.events.push({ seq: ++g.seq, type, ...extra }); if (g.events.length > 12) g.events.shift(); }
    function deal(g) {
        g.attempt++;
        const r = rng(g.seed + g.attempt * 7919), spec = JUMPS[g.jump];
        g.faults = draw(g, spec.faults).map((k, i) => ({ ...(MORE[k] ? { kind: k, fixed: false, ...MORE[k].make(r) } : MAKE[k](r)), id: g.attempt + '.' + i }));
        g.votes = {}; g.strikes = 0; g.time = spec.time; g.phase = 'jump'; g.since = g.clock;
        emit(g, 'jump', { jump: g.jump });
    }
    // Like a bag of tiles: every kind of fault comes out once before any of them comes round again.
    function draw(g, n) {
        const out = [];
        while (out.length < n) {
            const i = g.bag.findIndex(k => !out.includes(k));
            if (i >= 0) out.push(...g.bag.splice(i, 1));
            else g.bag.push(...mix(rng(g.seed + 31 * ++g.shuffles), KINDS));
        }
        return out;
    }
    function start(g) {
        if (g.phase !== 'lobby' && g.phase !== 'home') return false;
        g.jump = 0; g.mistakes = 0; g.log = []; g.clock = 0; g.skips = 0;
        const keys = Object.keys(STOPS), asked = g.wanted.filter(k => STOPS[k]);
        // the lobby already shows where we are; a new adventure (or a start we've asked to visit) moves us
        if (g.phase === 'home' || asked.includes(g.from)) g.from = anywhere(g.seed, g.voyage + 1).find(k => k !== g.from && !asked.includes(k));
        const picked = [...new Set([...asked, ...mix(rng(g.seed + 977 * ++g.voyage), keys)])].filter(k => k !== g.from).slice(0, JUMPS.length - 1);
        g.route = [...picked, 'home'];                          // any order: a broken machine jumps about
        deal(g); return true;
    }
    function note(g, type, extra) { g.log.push({ type, jump: g.jump, ...extra }); }
    function crash(g, why) { note(g, 'dino', { why }); g.phase = 'dino'; g.wait = DINO_SECS; emit(g, 'dino', { why }); }
    function strike(g, kind) {
        note(g, 'strike', { kind }); g.strikes++; g.mistakes++; g.time = Math.max(0, g.time - PENALTY); emit(g, 'strike', { kind, left: STRIKES - g.strikes });
        if (g.strikes >= STRIKES) crash(g, 'strikes');
    }
    function fixed(g, f, skipped) {
        f.fixed = true;
        const took = Math.round(g.clock - g.since), spare = Math.ceil(g.time); g.since = g.clock;
        if (!skipped) { note(g, 'fixed', { kind: f.kind, took, spare }); emit(g, 'fixed', { kind: f.kind, took, spare }); }
        if (!g.faults.every(x => x.fixed)) return;
        if (g.jump === JUMPS.length - 1) { g.phase = 'home'; emit(g, 'home', {}); }
        else { g.jump++; deal(g); }                            // straight on to the next one
    }
    // One press by the operator: 'pipes:2', 'levers:0', 'levers:cord', 'glyphs:3', 'cuckoo:up' ...
    function act(g, id) {
        if (g.phase !== 'jump' || typeof id !== 'string') return false;
        const [kind, what] = id.split(':'), f = g.faults.find(x => x.kind === kind);
        if (!f || f.fixed) return false;
        const n = /^\d+$/.test(what) ? Number(what) : -1;
        if (MORE[kind]) {
            const result = MORE[kind].press(f, String(what));
            if (result === 'done') fixed(g, f);
            else if (result === 'strike') strike(g, kind);
            else if (result === 'move') emit(g, 'clunk', {});
            else return false;
        } else if (kind === 'pipes') {
            if (n < 0 || n >= f.pipes.length) return false;
            emit(g, 'turn', {}); if (n === f.answer) fixed(g, f); else strike(g, kind);
        } else if (kind === 'levers') {
            if (what === 'cord') { if (f.up.every((v, i) => v === f.answer[i])) fixed(g, f); else strike(g, kind); }
            else if (n >= 0 && n < f.up.length) { f.up[n] = !f.up[n]; emit(g, 'clunk', {}); }
            else return false;
        } else if (kind === 'glyphs') {
            if (n < 0 || n >= f.buttons.length || f.done.includes(n)) return false;
            if (f.answer[f.done.length] === n) { f.done.push(n); emit(g, 'clunk', {}); if (f.done.length === f.answer.length) fixed(g, f); }
            else { f.done = []; strike(g, kind); }
        } else {
            if (what === 'up' || what === 'down') { f.dial = (f.dial - 1 + (what === 'up' ? 1 : 11)) % 12 + 1; emit(g, 'click', {}); }
            else if (what === 'bird') { f.sang++; emit(g, 'cuckoo', { calls: f.calls }); }
            else if (what === 'cord') { if (f.dial === f.answer) fixed(g, f); else strike(g, kind); }
            else return false;
        }
        return true;
    }
    // Passing over a fault: the failsafe when a puzzle has everybody beaten. Practising alone it is one
    // button (the first fault still broken); in a room it takes every crew member's vote for the same one.
    // g.skips counts them, ready for a limit should one be wanted.
    function skip(g, kind) {
        const f = g.phase === 'jump' && g.faults.find(x => !x.fixed && (!kind || x.kind === kind));
        if (!f) return false;
        g.skips++; delete g.votes[f.kind]; note(g, 'skipped', { kind: f.kind });
        fixed(g, f, true); return true;
    }
    function vote(g, id, kind) {                 // tap once to vote, again to take it back
        if (g.phase !== 'jump' || !g.faults.some(f => f.kind === kind && !f.fixed)) return false;
        const list = g.votes[kind] || [];
        g.votes[kind] = list.includes(id) ? list.filter(x => x !== id) : [...list, id];
        return true;
    }
    function settleVotes(g, crew) {              // crew: the ids of those connected now
        const f = g.phase === 'jump' && crew.length && g.faults.find(x => !x.fixed && crew.every(id => g.votes[x.kind]?.includes(id)));
        return f ? skip(g, f.kind) : false;
    }
    function step(g, dt) {
        g.clock += dt;
        if (g.phase === 'jump') {
            const before = g.time; g.time = Math.max(0, g.time - dt);
            for (const mark of [60, 30, 10]) if (before > mark && g.time <= mark) emit(g, 'hurry', { secs: mark }); if (g.time === 0) crash(g, 'pressure');
        }
        else if (g.phase === 'dino') { g.wait -= dt; if (g.wait <= 0) deal(g); }
    }

    const SHORT = each({ pipes: 'the pipes', levers: 'the levers', glyphs: 'the symbols', cuckoo: 'the cuckoo' }, 'short');
    // the end-of-voyage highlights: [title, what happened]
    function awards(g, who) {
        const fixes = g.log.filter(x => x.type === 'fixed'), strikes = g.log.filter(x => x.type === 'strike'), dinos = g.log.filter(x => x.type === 'dino').length, out = [];
        if (fixes.length) {
            const fast = fixes.reduce((a, b) => b.took < a.took ? b : a), slow = fixes.reduce((a, b) => b.took > a.took ? b : a), close = fixes.reduce((a, b) => b.spare < a.spare ? b : a);
            out.push(['⚡ Quickest fix', `${SHORT[fast.kind]}, in ${fast.took} seconds`]);
            if (slow !== fast) out.push(['🐌 Longest argument', `${SHORT[slow.kind]}: ${slow.took} seconds`]);
            out.push(['😅 Closest shave', `${close.spare} seconds of steam to spare`]);
        }
        if (strikes.length) {
            const count = {}; for (const x of strikes) count[x.kind] = (count[x.kind] || 0) + 1;
            const worst = Object.keys(count).sort((a, b) => count[b] - count[a])[0];
            out.push(['💥 Nemesis', `${SHORT[worst]} bit back ${count[worst]} ${count[worst] === 1 ? 'time' : 'times'}`]);
        } else out.push(['✨ Spotless', `${who} never touched a wrong thing`]);
        const skipped = g.log.filter(x => x.type === 'skipped');
        if (skipped.length) out.push(['⏭ Voted past', skipped.map(x => SHORT[x.kind]).join(', ')]);
        out.push(dinos ? ['🦖 Dinosaur visits', String(dinos)] : ['🦖 Dinosaurs', 'went hungry']);
        return out;
    }

    // ── clues, as the steam runs out ──────────────────────────────────────
    // Only for those OUTSIDE the machine: the big screen and the crew. Never the operator.
    const CLUE_AT = [.55, .35, .18];               // share of the time left at which each level starts
    function clueFor(f, level) {
        if (MORE[f.kind]) return MORE[f.kind].clue(f, level);
        const bare = s => s.replace(/\[\[|\]\]/g, '');
        if (f.kind === 'pipes') {
            const hit = f.rules.findIndex(x => pipeHolds(x.if, f));
            return [`Only pipe rule ${hit < 0 ? 4 : hit + 1} counts.`, `Turn ${bare(targetText(hit < 0 ? { type: 'own' } : f.rules[hit].then))}.`, `Turn valve number ${f.answer + 1}, counting from the left.`][level - 1];
        }
        if (f.kind === 'levers') return [`Only the ${f.lamp.toUpperCase()} lamp page counts.`, `${f.table[f.lamp].map(c => c.toUpperCase()).join(' and ')} knobs go UP. All others DOWN.`,
            `From the left: ${f.answer.map(v => v ? 'UP' : 'DOWN').join(', ')}. Then PULL.`][level - 1];
        if (f.kind === 'glyphs') {
            const n = f.lists.findIndex(l => f.buttons.every(b => l.includes(b)));
            return [`Only symbol list ${n + 1} counts.`, `Press the ${f.buttons[f.answer[f.done.length]].toUpperCase()} next.`, `Press in this order: ${f.answer.map(i => f.buttons[i].toUpperCase()).join(', ')}.`][level - 1];
        }
        return [`Only the ${f.roof.toUpperCase()} roof page counts. Press the bird and count.`, `The cuckoo calls ${f.calls} times.`, `Set the dial to ${f.answer}, then PULL.`][level - 1];
    }
    function clues(g) {
        if (g.phase !== 'jump') return [];
        const left = g.time / JUMPS[g.jump].time, level = CLUE_AT.filter(k => left <= k).length;
        return level ? g.faults.filter(f => !f.fixed).map(f => ({ kind: f.kind, level, text: clueFor(f, level) })) : [];
    }

    // What the big screen and the crew may see of a fault: how its moving parts stand and how far the
    // controller has got. Never a colour, symbol, word or code: those have to be said out loud.
    const WAYS8 = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
    const blanks = (n, mark = '?') => Array(n).fill(mark);
    const PEEK = {
        pipes: f => ({ cells: blanks(f.pipes.length), line: 'colours and the hiss: ask' }),
        levers: f => ({ cells: f.up.map(v => v ? '▲' : '▼'), lit: f.up.flatMap((v, i) => v ? [i] : []), line: 'lamp and knob colours: ask' }),
        glyphs: f => ({ cells: blanks(4), lit: [...f.done], line: `${f.done.length} of 4 pressed` }),
        cuckoo: f => ({ cells: [String(f.dial)], line: `the dial is at ${f.dial}` }),
        stars: () => ({ cols: 3, cells: blanks(9), line: 'four stars are lit: where?' }),
        ballast: f => ({ cells: f.on.map(v => v ? '■' : '□'), lit: f.on.flatMap((v, i) => v ? [i] : []), line: `${f.on.filter(Boolean).length} of 4 crates loaded` }),
        signal: () => ({ cells: blanks(4), line: 'four flashes, then a gap' }),
        copycat: f => ({ cells: blanks(3, '●'), lit: Array.from({ length: f.done }, (_, i) => i), line: `${f.done} of 3 pressed` }),
        tickets: f => ({ cells: blanks([...f.word].length, '_'), line: `${[...f.word].length} characters on the ticket` }),
        compass: f => ({ cells: [WAYS8[f.at]], line: `needle ${WAYS8[f.at]} · it started ${WAYS8[f.start]}` }),
        marsh: f => ({ cols: 4, cells: Array.from({ length: 16 }, (_, c) => c === f.at ? '🎩' : c === f.goal ? '🚩' : c === f.bog ? '✖' : '·'), line: 'which stones are safe? Check the lantern' }),
        tea: f => ({ cells: [0, 1, 2, 3].map(i => i < f.done.length ? '✔' : '·'), line: `${f.done.length} of 4 in the pot` }),
        stowaway: () => ({ cols: 3, cells: blanks(6, '👤'), line: 'six faces, one stowaway' }),
        cogworks: f => ({ cells: f.at.map(v => WAYS8[v * 2]), line: 'hub colours: ask' }),
        tray: f => ({ cols: 4, cells: Array.from({ length: 16 }, (_, c) => f.chain.includes(c) ? String(f.chain.indexOf(c) + 1) : '·'), lit: [...f.chain], line: `${f.chain.length} letter${f.chain.length === 1 ? '' : 's'} traced` })
    };

    // what anyone may know
    function status(g) {
        return { phase: g.phase, jump: g.jump, jumps: JUMPS.length, from: g.from, route: [...g.route], era: STOPS[g.route[g.jump]]?.era || 'home, in time for tea', time: Math.ceil(g.time), strikes: g.strikes, mistakes: g.mistakes,
            faults: g.faults.map(f => ({ kind: f.kind, fixed: f.fixed, ...(f.fixed ? {} : { peek: PEEK[f.kind](f) }) })), events: g.events, blots: g.blots };
    }
    // what the operator can see: the machine, never the manual or the answers
    function machine(g) {
        return g.faults.map(f => ({ id: f.id, ...seen(f) }));
    }
    function seen(f) {
        return MORE[f.kind] ? { kind: f.kind, fixed: f.fixed, ...MORE[f.kind].see(f) }
            : f.kind === 'pipes' ? { kind: f.kind, fixed: f.fixed, pipes: f.pipes, hiss: f.hiss }
            : f.kind === 'levers' ? { kind: f.kind, fixed: f.fixed, knobs: f.knobs, lamp: f.lamp, up: f.up }
            : f.kind === 'glyphs' ? { kind: f.kind, fixed: f.fixed, buttons: f.buttons, done: f.done }
            : { kind: f.kind, fixed: f.fixed, roof: f.roof, dial: f.dial };
    }
    // the manual, one card at a time
    function cards(g) {
        const out = [];
        for (const f of g.faults) {
            const add = (title, lines, extra) => out.push({ kind: f.kind, title, lines, ...extra });
            if (MORE[f.kind]) {
                for (const [title, lines, extra] of MORE[f.kind].cards(f)) add(title, lines, extra);
            } else if (f.kind === 'pipes') {
                f.rules.forEach((x, i) => add(`Pipes · rule ${i + 1} of 4`, [`If ${condText(x.if)}, turn ${targetText(x.then)}.`, 'The lowest-numbered rule that fits wins.']));
                add('Pipes · rule 4 of 4', [`If no other rule fits, turn ${targetText({ type: 'own' })}.`, 'Ask for rules 1, 2 and 3 first. Turn only ONE valve.']);
            } else if (f.kind === 'levers') {
                for (const l of Object.keys(f.table)) add(`Levers · ${l.toUpperCase()} lamp`, [`If the lamp is ${l.toUpperCase()}: levers with ${mark(f.table[l][0])} or ${mark(f.table[l][1])} knobs go UP.`, 'Every other lever goes DOWN. Then pull the cord.']);
            } else if (f.kind === 'glyphs') {
                f.lists.forEach((l, i) => add(`Symbols · list ${i + 1}`, ['Only the list holding all four button symbols counts.', 'Press them in the order shown, top to bottom.'], { glyphs: l }));
            } else {
                for (const c of COLORS) add(`Cuckoo · ${c.toUpperCase()} roof`, [`If the roof is ${c.toUpperCase()}: ${SUMS[f.table[c]].text.replace(/[A-Z]{3,}/, w => mark(w))}.`, 'Press the bird to hear it. Set the dial to the answer, then pull the cord.']);
            }
        }
        return out;
    }
    // Deal the cards round the crew. With two or more, blot some words and give each to somebody else.
    function manual(g, crew) {
        crew = Math.max(1, crew);
        const r = rng(g.seed + g.attempt * 131 + 5), deck = mix(r, cards(g)), hands = Array.from({ length: crew }, () => []);
        deck.forEach((c, i) => hands[i % crew].push({ ...c, lines: c.lines.slice() }));
        const blots = [];
        if (crew > 1 && g.blots) {
            const spots = [];
            hands.forEach((h, who) => h.forEach(card => card.lines.forEach((l, line) => { if (/\[\[/.test(l) && !spots.some(s => s.card === card)) spots.push({ who, card, line }); })));
            for (const { who, card, line } of mix(r, spots).slice(0, Math.min(3, g.jump + 1))) {
                const tag = 'ABC'[blots.length];
                card.lines[line] = card.lines[line].replace(/\[\[(.+?)\]\]/, (_, word) => { blots.push({ tag, word, to: (who + 1 + Math.floor(r() * (crew - 1))) % crew }); return `▓▓▓ (blot ${tag})`; });
            }
        }
        hands.forEach(h => h.forEach(c => { c.lines = c.lines.map(l => l.replace(/\[\[|\]\]/g, '')); }));
        for (const b of blots) hands[b.to].push({ kind: 'scrap', title: 'A torn scrap', lines: [`The word under blot ${b.tag} is: ${b.word}`] });
        return hands.map(h => h.sort((a, b) => a.title.localeCompare(b.title)));
    }
    // the right next press, for the demo and the tests
    function nextMove(g) {
        const f = g.faults.find(x => !x.fixed);
        if (g.phase !== 'jump' || !f) return null;
        if (MORE[f.kind]) return f.kind + ':' + MORE[f.kind].solve(f);
        if (f.kind === 'pipes') return 'pipes:' + f.answer;
        if (f.kind === 'glyphs') return 'glyphs:' + f.answer[f.done.length];
        if (f.kind === 'levers') { const i = f.up.findIndex((v, k) => v !== f.answer[k]); return i < 0 ? 'levers:cord' : 'levers:' + i; }
        if (!f.sang) return 'cuckoo:bird';
        return f.dial === f.answer ? 'cuckoo:cord' : 'cuckoo:up';
    }

    // a press that would be a strike just now (for the demo's blunders and the tests), or null
    function wrongMove(g) {
        for (const f of g.faults.filter(x => !x.fixed)) {
            const what = MORE[f.kind] ? MORE[f.kind].wrong(f)
                : f.kind === 'pipes' ? (f.answer + 1) % f.pipes.length
                : f.kind === 'glyphs' ? [0, 1, 2, 3].find(i => i !== f.answer[f.done.length] && !f.done.includes(i))
                : (f.kind === 'levers' ? f.up.every((v, i) => v === f.answer[i]) : f.dial === f.answer) ? null : 'cord';
            if (what != null) return f.kind + ':' + what;
        }
        return null;
    }

    return { STOPS, skip, vote, settleVotes, clues, clueFor, wrongMove, THINGS, MORE, COLORS, HEX, PATTERNS, JUMPS, KINDS, NAMES, GLYPHS, SUMS, STRIKES, PENALTY, DINO_SECS, rng, awards, newGame, start, act, step, status, machine, cards, manual, nextMove, pipeHolds, pipeValve };
})();
if (typeof module !== 'undefined') module.exports = Contraption;
