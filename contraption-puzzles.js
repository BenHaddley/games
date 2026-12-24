// The Contraption: eleven more faults. Pure but for the drawing, which only ever sees what the operator
// may see (`see`). Each fault has:
//   make(r)      a new one           press(f, what)  'move' | 'done' | 'strike' | false (not a control)
//   see(f)       the machine         cards(f)        the manual, [title, lines, extra]
//   solve(f)     the right press     wrong(f)        a press that is a strike
//   layout(s)    where the controls go (metres on a .54 x .66 panel)
//   clue(f, level)  help when time runs short: 1 where to look, 2 narrower, 3 the answer
//   screen(g, W, H, s, t) and face(g, W, H, s, what) paint them; tick(s, t) says when to repaint.
const ContraptionPuzzles = (() => {
    const HUES = { red: '#e5484d', blue: '#3b8cf0', green: '#3fb665', yellow: '#f2c230' };
    const COLOURS = Object.keys(HUES);
    const INK = '#1c1220', PAPER = '#f3e6c4';
    const pick = (r, list) => list[Math.floor(r() * list.length)];
    const whole = (r, n) => Math.floor(r() * n);
    function mix(r, list) { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = whole(r, i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
    const mark = w => '[[' + String(w).toUpperCase() + ']]';
    const up = w => String(w).toUpperCase();

    // ── painting ─────────────────────────────────────────────────────────────
    function fill(g, W, H, colour) { g.fillStyle = colour; g.beginPath(); g.roundRect(0, 0, W, H, Math.min(W, H) * .14); g.fill(); }
    function text(g, str, x, y, px, colour = INK, width) { g.fillStyle = colour; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 ${px}px Trebuchet MS, sans-serif`; g.fillText(str, x, y, width); }
    function disc(g, x, y, r, colour) { g.fillStyle = colour; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    function poly(g, pts, colour) { g.fillStyle = colour; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill(); }
    function star(g, x, y, r, colour) { poly(g, Array.from({ length: 10 }, (_, i) => { const a = i * Math.PI / 5 - Math.PI / 2, d = i % 2 ? r * .45 : r; return [x + Math.cos(a) * d, y + Math.sin(a) * d]; }), colour); }
    function arrow(g, x, y, r, turn, colour) { g.save(); g.translate(x, y); g.rotate(turn); poly(g, [[0, -r], [r * .7, 0], [r * .25, 0], [r * .25, r], [-r * .25, r], [-r * .25, 0], [-r * .7, 0]], colour); g.restore(); }
    // the cord every "set it, then say so" fault pulls
    const CORD = { what: 'cord', x: 0, y: -.245, w: .42, h: .11 };
    const cordFace = (g, W, H) => { fill(g, W, H, '#c89b3c'); text(g, 'PULL', W / 2, H / 2, H * .55); };
    const row = (n, y, w, h, gap, name = i => String(i)) => Array.from({ length: n }, (_, i) => ({ what: name(i), x: (i - (n - 1) / 2) * gap, y, w, h }));
    const colourKey = (g, W, H, colour, label) => { fill(g, W, H, HUES[colour]); text(g, label || up(colour), W / 2, H / 2, Math.min(H * .3, W * .24), '#fff', W * .9); };

    // ── the star window ──────────────────────────────────────────────────────
    const STARS = ['the Teapot', 'the Wellington Boot', 'the Lost Sock', 'the Large Spoon', 'the Startled Hen', 'the Deckchair', 'the Bent Fork', 'the Sausage'];
    const spot = c => `${['top', 'middle', 'bottom'][Math.floor(c / 3)]} ${['left', 'centre', 'right'][c % 3]}`;
    const stars = {
        name: 'The Star Window', short: 'the stars', thing: 'STARS',
        make(r) {
            const shapes = [];
            while (shapes.length < 4) { const s = mix(r, [0, 1, 2, 3, 4, 5, 6, 7, 8]).slice(0, 4).sort(); if (shapes.every(o => o.filter(c => s.includes(c)).length < 3)) shapes.push(s); }
            const names = mix(r, STARS).slice(0, 4), list = shapes.map((on, i) => ({ on, name: names[i], home: whole(r, 9) })), here = whole(r, 4);
            return { list, on: list[here].on, answer: list[here].home };
        },
        press(f, what) { return /^[0-8]$/.test(what) ? Number(what) === f.answer ? 'done' : 'strike' : false; },
        see: f => ({ on: f.on }),
        cards: f => f.list.map((c, i) => [`Stars · chart ${i + 1}`, [`If the lit stars look like this, it is ${mark(c.name)}.`, `Press the ${spot(c.home)} square (ringed).`], { grid: { n: 3, on: c.on, ring: c.home } }]),
        solve: f => String(f.answer), wrong: f => String((f.answer + 1) % 9),
        clue(f, level) {
            const n = f.list.findIndex(c => c.on.join() === f.on.join());
            return [`Only star chart ${n + 1} counts.`, `The right square is in the ${spot(f.answer).split(' ')[0]} row.`, `Press the ${spot(f.answer)} square.`][level - 1];
        },
        layout: () => ({ buttons: Array.from({ length: 9 }, (_, i) => ({ what: String(i), x: (i % 3 - 1) * .15, y: .14 - Math.floor(i / 3) * .15, w: .135, h: .135 })) }),
        face(g, W, H, s, what) { fill(g, W, H, '#14204a'); if (s.on.includes(Number(what))) star(g, W / 2, H / 2, W * .36, '#ffe34a'); else disc(g, W / 2, H / 2, W * .04, '#4a5a8a'); }
    };

    // ── the ballast ──────────────────────────────────────────────────────────
    const NUMBERS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
    const load = (f, on = f.on) => f.crates.reduce((sum, c, i) => sum + (on[i] ? f.weight[c] : 0), 0);
    function loading(f) {                                      // the nearest set of crates that balances
        let best = null;
        for (let m = 1; m < 16; m++) {
            const on = [0, 1, 2, 3].map(i => !!(m & 1 << i));
            const moves = on.filter((v, i) => v !== f.on[i]).length;
            if (load(f, on) === f.target && (!best || moves < best.moves)) best = { on, moves };
        }
        return best.on;
    }
    const ballast = {
        name: 'The Ballast', short: 'the ballast', thing: 'BALLAST',
        make(r) {
            const values = mix(r, [2, 3, 4, 5, 6, 7, 8, 9]).slice(0, 4), weight = {};
            COLOURS.forEach((c, i) => { weight[c] = values[i]; });
            const crates = mix(r, COLOURS), chosen = mix(r, [0, 1, 2, 3]).slice(0, 2 + whole(r, 2)), f = { crates, weight, on: [false, false, false, false] };
            f.target = chosen.reduce((sum, i) => sum + weight[crates[i]], 0);
            return f;
        },
        press(f, what) {
            if (what === 'cord') return load(f) === f.target ? 'done' : 'strike';
            if (!/^[0-3]$/.test(what)) return false;
            f.on[what] = !f.on[what]; return 'move';
        },
        see: f => ({ crates: f.crates, on: f.on, target: f.target }),
        cards: f => COLOURS.map(c => [`Ballast · ${up(c)} crates`, [`A ${up(c)} crate weighs ${mark(NUMBERS[f.weight[c]])}.`, 'Load crates to make exactly the number on the gauge, then pull the cord.']]),
        solve(f) { const want = loading(f), i = f.on.findIndex((v, k) => v !== want[k]); return i < 0 ? 'cord' : String(i); },
        wrong: f => load(f) === f.target ? null : 'cord',
        clue(f, level) {
            const want = loading(f), use = f.crates.filter((c, i) => want[i]).map(up);
            return [`The gauge says MAKE ${f.target}. Swap crate weights and add up.`, `One of the crates to load is ${use[0]}.`, `Load ${use.join(' and ')} and nothing else, then PULL.`][level - 1];
        },
        layout: () => ({ screen: { x: 0, y: .18, w: .4, h: .16 }, buttons: [...row(4, -.04, .12, .16, .13), CORD] }),
        screen(g, W, H, s) { fill(g, W, H, PAPER); text(g, `MAKE ${s.target}`, W / 2, H * .36, H * .42); text(g, `${s.on.filter(Boolean).length} crates loaded`, W / 2, H * .76, H * .2); },
        face(g, W, H, s, what) {
            if (what === 'cord') return cordFace(g, W, H);
            const i = Number(what), on = s.on[i];
            fill(g, W, H, on ? HUES[s.crates[i]] : '#4a4250');
            g.fillStyle = HUES[s.crates[i]]; g.fillRect(W * .16, H * .14, W * .68, H * .45);
            text(g, up(s.crates[i]), W / 2, H * .72, W * .2, '#fff', W * .9); text(g, on ? 'ON ✔' : 'off', W / 2, H * .89, W * .18, '#fff');
        }
    };

    // ── the signal lamp ──────────────────────────────────────────────────────
    const codeText = c => c.split('').map(x => x === '-' ? 'LONG' : 'short').join(', ');
    function lampAt(code, t) {                                 // is the lamp on? the message loops
        const total = code.split('').reduce((s, c) => s + (c === '-' ? .9 : .3) + .35, 1.4);
        let at = t % total;
        for (const c of code) { const on = c === '-' ? .9 : .3; if (at < on) return true; at -= on; if (at < .35) return false; at -= .35; }
        return false;
    }
    const signal = {
        name: 'The Signal Lamp', short: 'the signal lamp', thing: 'SIGNAL LAMP',
        make(r) {
            const all = Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].map(b => i & 1 << b ? '-' : '.').join('')).slice(1, 15);
            const list = mix(r, all).slice(0, 8).map(code => ({ code, key: pick(r, COLOURS) })), here = whole(r, 8);
            return { list, code: list[here].code, answer: list[here].key };
        },
        press(f, what) { return COLOURS.includes(what) ? what === f.answer ? 'done' : 'strike' : false; },
        see: f => ({ code: f.code }),
        cards: f => [0, 1, 2, 3].map(i => [`Signal lamp · page ${i + 1}`, ['The message is four flashes, then a long gap.', ...f.list.slice(i * 2, i * 2 + 2).map(x => `${codeText(x.code)}: press ${up(x.key)}.`)]]),
        solve: f => f.answer, wrong: f => COLOURS.find(c => c !== f.answer),
        clue(f, level) {
            const n = f.list.findIndex(x => x.code === f.code);
            return [`The lamp is flashing: ${codeText(f.code)}.`, `That message is on signal page ${Math.floor(n / 2) + 1}.`, `Press ${up(f.answer)}.`][level - 1];
        },
        layout: () => ({ screen: { x: 0, y: .12, w: .34, h: .26 }, buttons: row(4, -.14, .12, .13, .13, i => COLOURS[i]) }),
        screen(g, W, H, s, t) { fill(g, W, H, '#201828'); const on = lampAt(s.code, t); disc(g, W / 2, H * .48, H * .34, on ? '#fff6b0' : '#4a4030'); if (on) disc(g, W / 2, H * .48, H * .22, '#fff'); text(g, 'INCOMING', W / 2, H * .91, H * .12, '#ffd36b'); },
        tick: (s, t) => lampAt(s.code, t) ? '1' : '0',
        face(g, W, H, s, what) { colourKey(g, W, H, what); }
    };

    // ── the copycat lamps ────────────────────────────────────────────────────
    const BADGES = ['circle', 'square', 'triangle'];
    function badge(g, x, y, r, kind) {
        if (kind === 'circle') disc(g, x, y, r, '#fff1dc');
        else if (kind === 'square') { g.fillStyle = '#fff1dc'; g.fillRect(x - r, y - r, r * 2, r * 2); }
        else poly(g, [[x, y - r], [x + r, y + r], [x - r, y + r]], '#fff1dc');
    }
    const flashAt = (s, t) => { const k = t % (s.seq.length * .9 + 1.5), i = Math.floor(k / .9); return i < s.seq.length && k - i * .9 < .62 ? i : -1; };
    const copycat = {
        name: 'The Copycat Lamps', short: 'the copycat lamps', thing: 'LAMPS',
        make(r) {
            const table = {};
            for (const b of BADGES) {
                let to;
                do to = mix(r, COLOURS); while (to.some((c, i) => c === COLOURS[i]));      // no colour ever stays itself
                table[b] = {}; COLOURS.forEach((c, i) => { table[b][c] = to[i]; });
            }
            const seq = Array.from({ length: 3 }, () => pick(r, COLOURS)), shape = pick(r, BADGES);
            return { table, seq, badge: shape, answer: seq.map(c => table[shape][c]), done: 0 };
        },
        press(f, what) {
            if (!COLOURS.includes(what)) return false;
            if (what !== f.answer[f.done]) { f.done = 0; return 'strike'; }
            return ++f.done === f.answer.length ? 'done' : 'move';
        },
        see: f => ({ seq: f.seq, badge: f.badge, done: f.done }),
        cards: f => BADGES.map(b => [`Copycat lamps · ${up(b)} badge`, [`If the badge is a ${up(b)}, do NOT copy the lamps. ` + COLOURS.map((c, i) => `For ${up(c)} press ${i ? up(f.table[b][c]) : mark(f.table[b][c])}`).join('. ') + '.', 'Three flashes, three presses, in order.']]),
        solve: f => f.answer[f.done], wrong: f => COLOURS.find(c => c !== f.answer[f.done]),
        clue(f, level) {
            return [`Only the ${up(f.badge)} badge page counts. Do not just copy!`, `The first press is ${up(f.answer[0])}.`, `Press ${f.answer.map(up).join(', then ')}.`][level - 1];
        },
        layout: () => ({ screen: { x: 0, y: .13, w: .34, h: .24 }, buttons: row(4, -.14, .12, .13, .13, i => COLOURS[i]) }),
        screen(g, W, H, s, t) {
            fill(g, W, H, '#201828');
            const i = flashAt(s, t);
            disc(g, W * .38, H * .46, H * .32, i < 0 ? '#3a3040' : HUES[s.seq[i]]);
            if (i >= 0) text(g, up(s.seq[i]), W * .38, H * .9, H * .12, '#fff1dc');
            badge(g, W * .8, H * .35, H * .13, s.badge);
            for (let k = 0; k < 3; k++) disc(g, W * (.73 + k * .07), H * .72, H * .035, k < s.done ? '#4cff7a' : '#4a4050');
        },
        tick: (s, t) => String(flashAt(s, t)),
        face(g, W, H, s, what) { colourKey(g, W, H, what); }
    };

    // ── the ticket machine ───────────────────────────────────────────────────
    const WORDS = [['THERE', 'over there'], ['THEIR', 'belonging to them'], ['THEY’RE', 'they are'], ['NO', 'the opposite of yes'], ['KNOW', 'to be sure of'], ['WAIT', 'hang on'],
        ['WEIGHT', 'how heavy'], ['WRITE', 'with a pen'], ['RIGHT', 'not left'], ['FOUR', 'the number'], ['FOR', 'a present for you'], ['NOTHING', 'the word itself']];
    const CORNERS = ['top left', 'top right', 'bottom left', 'bottom right'];
    const tickets = {
        name: 'The Ticket Machine', short: 'the tickets', thing: 'TICKET MACHINE',
        make(r) {
            const list = mix(r, WORDS).map(([word, meaning]) => ({ word, meaning, to: whole(r, 4) })), here = whole(r, list.length);
            return { list, word: list[here].word, labels: mix(r, ['YES', 'YEP', 'YEAH', 'AYE']), answer: list[here].to };
        },
        press(f, what) { return /^[0-3]$/.test(what) ? Number(what) === f.answer ? 'done' : 'strike' : false; },
        see: f => ({ word: f.word, labels: f.labels }),
        cards: f => [0, 1, 2, 3].map(i => [`Tickets · page ${i + 1}`, ['SPELLING matters: make the controller spell the ticket.', ...f.list.slice(i * 3, i * 3 + 3).map(x => `${x.word} (${x.meaning}): ${CORNERS[x.to]}.`)]]),
        solve: f => String(f.answer), wrong: f => String((f.answer + 1) % 4),
        clue(f, level) {
            const n = f.list.findIndex(x => x.word === f.word);
            return [`The ticket is spelled ${f.word.split('').join('-')}.`, `It is on tickets page ${Math.floor(n / 3) + 1}.`, `Press the ${CORNERS[f.answer]} button.`][level - 1];
        },
        layout: () => ({ screen: { x: 0, y: .17, w: .42, h: .17 }, buttons: [0, 1, 2, 3].map(i => ({ what: String(i), x: i % 2 ? .12 : -.12, y: i < 2 ? -.04 : -.2, w: .19, h: .12 })) }),
        screen(g, W, H, s) { fill(g, W, H, PAPER); text(g, s.word, W / 2, H / 2, H * .5, INK, W * .9); },
        face(g, W, H, s, what) { fill(g, W, H, '#e9dcc0'); text(g, s.labels[what], W / 2, H / 2, H * .45); }
    };

    // ── the compass ──────────────────────────────────────────────────────────
    const WAYS = ['north', 'north east', 'east', 'south east', 'south', 'south west', 'west', 'north west'];
    const TURNS = [['point it the OPPOSITE way to where it started', n => n + 4], ['give it a quarter turn CLOCKWISE', n => n + 2], ['give it a quarter turn ANTICLOCKWISE', n => n + 6],
        ['point it NORTH, wherever it started', () => 0], ['point it SOUTH, wherever it started', () => 4], ['move it three notches CLOCKWISE', n => n + 3], ['move it one notch ANTICLOCKWISE', n => n + 7]];
    const compass = {
        name: 'The Compass', short: 'the compass', thing: 'COMPASS',
        make(r) {
            const flag = pick(r, COLOURS), turns = mix(r, TURNS.map((_, i) => i)).slice(0, 4), table = {};
            COLOURS.forEach((c, i) => { table[c] = turns[i]; });
            const start = whole(r, 8), answer = TURNS[table[flag]][1](start) % 8;
            return { flag, table, start, at: answer === start ? (start + 1) % 8 : start, answer };
        },
        press(f, what) {
            if (what === 'cord') return f.at === f.answer ? 'done' : 'strike';
            if (what !== 'left' && what !== 'right') return false;
            f.at = (f.at + (what === 'right' ? 1 : 7)) % 8; return 'move';
        },
        see: f => ({ flag: f.flag, at: f.at, start: f.start }),
        cards: f => COLOURS.map(c => [`Compass · ${up(c)} flag`, [`If the flag is ${up(c)}: ${TURNS[f.table[c]][0].replace(/[A-Z]{5,}/, w => mark(w))}.`, 'The little dot shows where the needle started. Then pull the cord.']]),
        solve: f => f.at === f.answer ? 'cord' : 'right', wrong: f => f.at === f.answer ? null : 'cord',
        clue(f, level) {
            return [`The flag is ${up(f.flag)}: only that compass page counts.`, `For ${up(f.flag)}: ${TURNS[f.table[f.flag]][0]}.`, `Point the needle ${up(WAYS[f.answer])}, then PULL.`][level - 1];
        },
        layout: () => ({ screen: { x: 0, y: .13, w: .34, h: .3 }, buttons: [{ what: 'left', x: -.12, y: -.1, w: .19, h: .12 }, { what: 'right', x: .12, y: -.1, w: .19, h: .12 }, CORD] }),
        screen(g, W, H, s) {
            fill(g, W, H, PAPER);
            const x = W * .42, y = H / 2, R = H * .36;
            disc(g, x, y, R * 1.06, '#c89b3c'); disc(g, x, y, R * .96, '#fff6e0');
            ['N', 'E', 'S', 'W'].forEach((l, i) => text(g, l, x + Math.sin(i * Math.PI / 2) * R * .76, y - Math.cos(i * Math.PI / 2) * R * .76, H * .11));
            disc(g, x + Math.sin(s.start * Math.PI / 4) * R * 1.2, y - Math.cos(s.start * Math.PI / 4) * R * 1.2, H * .035, INK);
            arrow(g, x, y, R * .55, s.at * Math.PI / 4, '#e5484d');
            g.fillStyle = INK; g.fillRect(W * .8, H * .2, W * .025, H * .6);
            poly(g, [[W * .82, H * .2], [W * .98, H * .3], [W * .82, H * .4]], HUES[s.flag]); text(g, up(s.flag), W * .86, H * .9, H * .09);
        },
        face(g, W, H, s, what) { if (what === 'cord') return cordFace(g, W, H); fill(g, W, H, '#c89b3c'); text(g, what === 'left' ? '↺ turn' : 'turn ↻', W / 2, H / 2, H * .34); }
    };

    // ── the marsh ────────────────────────────────────────────────────────────
    const STEPS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
    const move = (cell, way) => { const x = cell % 4 + STEPS[way][0], y = Math.floor(cell / 4) + STEPS[way][1]; return x < 0 || y < 0 || x > 3 || y > 3 ? -1 : y * 4 + x; };
    const beside = cell => Object.keys(STEPS).map(w => move(cell, w)).filter(c => c >= 0);
    // a winding path: it never doubles back beside itself, so there is one way across
    function path(r) {
        for (;;) {
            const p = [whole(r, 16)], length = 6 + whole(r, 3);
            while (p.length < length) {
                const next = beside(p[p.length - 1]).filter(c => !p.includes(c) && beside(c).filter(n => p.includes(n)).length === 1);
                if (!next.length) break;
                p.push(pick(r, next));
            }
            if (p.length >= 6) return p;
        }
    }
    function route(f) {                                        // the first step of the way to the flag
        const from = new Map([[f.goal, -1]]), queue = [f.goal];
        for (const c of queue) for (const n of beside(c)) if (f.safe.includes(n) && !from.has(n)) { from.set(n, c); queue.push(n); }
        return Object.keys(STEPS).find(w => move(f.at, w) === from.get(f.at));
    }
    const marsh = {
        name: 'The Marsh', short: 'the marsh', thing: 'MARSH MAP',
        make(r) {
            const maps = ['red', 'blue', 'green'].map(lamp => ({ lamp, path: path(r) })), here = pick(r, maps);
            return { maps: maps.map(m => ({ lamp: m.lamp, safe: m.path })), lamp: here.lamp, safe: here.path, at: here.path[0], goal: here.path[here.path.length - 1], bog: null };
        },
        press(f, what) {
            if (!STEPS.hasOwnProperty(what)) return false;
            const to = move(f.at, what);
            if (to < 0) return false;
            if (!f.safe.includes(to)) { f.bog = to; return 'strike'; }
            f.at = to; return to === f.goal ? 'done' : 'move';
        },
        see: f => ({ lamp: f.lamp, at: f.at, goal: f.goal, bog: f.bog }),
        cards: f => [...f.maps.map(m => [`Marsh · ${up(m.lamp)} lantern`, [`If the lantern is ${up(m.lamp)}, only the DARK stones on this map are safe.`, 'Guide the hat to the flag, one step at a time.'], { grid: { n: 4, on: m.safe, ring: null } }]),
            ['Marsh · a warning', ['Every other stone is BOG: a strike.', 'The top of the map is the way the UP arrow goes.']]],
        solve: f => route(f), wrong: f => Object.keys(STEPS).find(w => { const to = move(f.at, w); return to >= 0 && !f.safe.includes(to); }) || null,
        clue(f, level) {
            const walk = [], g = { ...f };                   // the whole way from where the hat stands
            while (g.at !== g.goal && walk.length < 16) { const way = route(g); if (!way) break; walk.push(up(way)); g.at = move(g.at, way); }
            return [`Only the ${up(f.lamp)} lantern map counts.`, `The next step is ${walk[0]}.`, `Step ${walk.join(', ')}.`][level - 1];
        },
        layout: () => ({ screen: { x: 0, y: .12, w: .34, h: .34 }, buttons: row(4, -.14, .12, .13, .13, i => ['left', 'up', 'down', 'right'][i]) }),
        screen(g, W, H, s) {
            fill(g, W, H, '#2f4a2a');
            const k = W * .2;
            for (let c = 0; c < 16; c++) disc(g, k / 2 + (c % 4) * k + 4, k / 2 + Math.floor(c / 4) * k + 4, k * .36, c === s.bog ? '#1a2a16' : '#9a958a');
            const at = c => [k / 2 + (c % 4) * k + 4, k / 2 + Math.floor(c / 4) * k + 4];
            const [fx, fy] = at(s.goal); g.fillStyle = INK; g.fillRect(fx - 3, fy - k * .4, 6, k * .7); poly(g, [[fx, fy - k * .4], [fx + k * .36, fy - k * .24], [fx, fy - k * .08]], '#e5484d');
            const [x, y] = at(s.at); disc(g, x, y, k * .2, '#f2c095'); poly(g, [[x - k * .28, y - k * .1], [x + k * .28, y - k * .1], [x, y - k * .42]], '#6a3fa0');
            disc(g, W * .91, H * .5, W * .055, HUES[s.lamp]); text(g, up(s.lamp), W * .91, H * .62, H * .055, '#fff1dc', W * .17);
        },
        face(g, W, H, s, what) { fill(g, W, H, '#c89b3c'); arrow(g, W / 2, H / 2, H * .34, { up: 0, right: Math.PI / 2, down: Math.PI, left: -Math.PI / 2 }[what], INK); }
    };

    // ── the tea urn ──────────────────────────────────────────────────────────
    const JARS = [['WATER', '#3b8cf0'], ['LEAVES', '#3fb665'], ['MILK', '#8a7a9a'], ['SUGAR', '#e5884d']];
    const orders = list => list.length < 2 ? [list] : list.flatMap((x, i) => orders([...list.slice(0, i), ...list.slice(i + 1)]).map(rest => [x, ...rest]));
    function clues(r, order) {
        const out = [], name = i => mark(JARS[i][0]);
        order.forEach((a, i) => {
            order.forEach((b, j) => {
                if (i < j) out.push({ fits: o => o.indexOf(a) < o.indexOf(b), text: `${name(a)} goes in some time before ${up(JARS[b][0])}.` });
                if (j === i + 1) out.push({ fits: o => o.indexOf(b) === o.indexOf(a) + 1, text: `${up(JARS[b][0])} goes in straight after ${name(a)}.` });
            });
            if (i > 0) out.push({ fits: o => o[0] !== a, text: `${name(a)} is never first.` });
            if (i < 3) out.push({ fits: o => o[3] !== a, text: `${name(a)} is never last.` });
        });
        return mix(r, out);
    }
    const tea = {
        name: 'The Tea Urn', short: 'the tea', thing: 'TEA URN',
        make(r) {
            const all = orders([0, 1, 2, 3]);
            for (;;) {
                const answer = pick(r, all), used = [];
                let left = all;
                for (const clue of clues(r, answer)) {
                    const next = left.filter(clue.fits);
                    if (next.length < left.length) { used.push(clue); left = next; }
                    if (left.length === 1) break;
                }
                if (used.length >= 3) return { texts: used.map(c => c.text), answer, done: [] };
            }
        },
        press(f, what) {
            if (!/^[0-3]$/.test(what) || f.done.includes(Number(what))) return false;
            if (f.answer[f.done.length] !== Number(what)) { f.done = []; return 'strike'; }
            f.done.push(Number(what)); return f.done.length === 4 ? 'done' : 'move';
        },
        see: f => ({ done: f.done }),
        cards: f => f.texts.map((t, i) => [`Tea · note ${i + 1} of ${f.texts.length}`, [t, 'All four go in, once each. You need EVERY note.']]),
        solve: f => String(f.answer[f.done.length]), wrong: f => String([0, 1, 2, 3].find(i => i !== f.answer[f.done.length] && !f.done.includes(i))),
        clue(f, level) {
            const names = f.answer.map(i => JARS[i][0]);
            return [`The first thing in the pot is ${names[0]}.`, `Start with ${names[0]}, then ${names[1]}.`, `In this order: ${names.join(', ')}.`][level - 1];
        },
        layout: () => ({ screen: { x: 0, y: .17, w: .42, h: .14 }, buttons: row(4, -.08, .12, .24, .13) }),
        screen(g, W, H, s) { fill(g, W, H, PAPER); text(g, 'BREW IN ORDER', W / 2, H * .3, H * .24); text(g, s.done.map(i => JARS[i][0]).join(' › ') || 'the pot is empty', W / 2, H * .7, H * .2, INK, W * .94); },
        face(g, W, H, s, what) {
            const [name, colour] = JARS[what], used = s.done.includes(Number(what));
            fill(g, W, H, used ? '#4a4250' : colour);
            g.fillStyle = '#fff1dc'; g.fillRect(W * .12, H * .36, W * .76, H * .26); text(g, name, W / 2, H * .49, W * .22, INK, W * .72);
            g.fillStyle = INK; g.fillRect(W * .2, H * .08, W * .6, H * .09); if (used) text(g, '✔', W / 2, H * .8, W * .4, '#4cff7a');
        }
    };

    // ── the stowaway ─────────────────────────────────────────────────────────
    const TRAITS = { hat: COLOURS, scarf: COLOURS, specs: [true, false], tash: [true, false] };
    function says(k, v) {
        if (k === 'hat') return `The stowaway wears a ${mark(v)} hat.`;
        if (k === 'scarf') return `The stowaway has a ${mark(v)} scarf.`;
        if (k === 'specs') return v ? `The stowaway wears ${mark('glasses')}.` : `The stowaway does NOT wear ${mark('glasses')}.`;
        return v ? `The stowaway has a ${mark('moustache')}.` : `The stowaway has no ${mark('moustache')}.`;
    }
    const stowaway = {
        name: 'The Stowaway', short: 'the stowaway', thing: 'CABIN LIST',
        make(r) {
            for (;;) {
                const face = () => ({ hat: pick(r, COLOURS.slice(0, 3)), scarf: pick(r, COLOURS.slice(0, 3)), specs: r() < .5, tash: r() < .5 });
                const guilty = face(), folk = [guilty], keys = Object.keys(TRAITS);
                while (folk.length < 6) {
                    // most of them differ from the stowaway in just one or two things
                    const other = { ...guilty };
                    for (const k of mix(r, keys).slice(0, 1 + whole(r, 2))) other[k] = pick(r, TRAITS[k].filter(v => v !== guilty[k]));
                    if (folk.every(o => keys.some(k => o[k] !== other[k]))) folk.push(other);
                }
                const shuffled = mix(r, folk), answer = shuffled.indexOf(guilty);
                return { folk: shuffled, texts: keys.map(k => says(k, guilty[k])), clue: { ...guilty }, answer };
            }
        },
        press(f, what) { return /^[0-5]$/.test(what) ? Number(what) === f.answer ? 'done' : 'strike' : false; },
        see: f => ({ folk: f.folk }),
        cards: f => f.texts.map((t, i) => [`Stowaway · clue ${i + 1} of 4`, [t, 'Only one face fits all four clues. Press it to put them ashore.']]),
        solve: f => String(f.answer), wrong: f => String((f.answer + 1) % 6),
        clue(f, level) {
            const c = f.clue, hat = `${up(c.hat)} hat`, scarf = `${up(c.scarf)} scarf`;
            return [`Look for a ${hat} first.`, `${hat}, ${scarf}, ${c.specs ? 'glasses' : 'no glasses'}, ${c.tash ? 'a moustache' : 'no moustache'}.`, `Press the ${f.answer < 3 ? 'top' : 'bottom'} row, ${['left', 'middle', 'right'][f.answer % 3]} face.`][level - 1];
        },
        layout: () => ({ buttons: Array.from({ length: 6 }, (_, i) => ({ what: String(i), x: (i % 3 - 1) * .17, y: i < 3 ? .11 : -.13, w: .155, h: .22 })) }),
        face(g, W, H, s, what) {
            const p = s.folk[what];
            fill(g, W, H, '#e9dcc0');
            disc(g, W / 2, H * .46, W * .28, '#f2c095');
            g.fillStyle = HUES[p.hat]; g.fillRect(W * .16, H * .22, W * .68, H * .05); g.fillRect(W * .28, H * .07, W * .44, H * .17);
            for (const x of [.4, .6]) { disc(g, W * x, H * .43, W * .03, INK); if (p.specs) { g.strokeStyle = INK; g.lineWidth = W * .025; g.beginPath(); g.arc(W * x, H * .43, W * .08, 0, 7); g.stroke(); } }
            if (p.tash) { g.fillStyle = '#4a2a18'; g.beginPath(); g.ellipse(W / 2, H * .53, W * .17, H * .025, 0, 0, 7); g.fill(); }
            g.fillStyle = INK; g.fillRect(W * .43, H * .575, W * .14, H * .012);
            g.fillStyle = HUES[p.scarf]; g.fillRect(W * .2, H * .66, W * .6, H * .09); g.fillRect(W * .6, H * .72, W * .14, H * .17);
            text(g, up(p.hat), W / 2, H * .95, W * .11); text(g, up(p.scarf), W * .36, H * .82, W * .11, INK, W * .4);
        }
    };

    // ── the cogworks ─────────────────────────────────────────────────────────
    const POINTS = ['up', 'right', 'down', 'left'];
    const PLACE = ['left', 'middle', 'right'];
    const cogworks = {
        name: 'The Cogworks', short: 'the cogs', thing: 'COGS',
        make(r) {
            const hubs = [0, 1, 2].map(() => pick(r, COLOURS));
            const table = PLACE.map(() => { const to = mix(r, [0, 1, 2, 3]), row = {}; COLOURS.forEach((c, i) => { row[c] = to[i]; }); return row; });
            const twin = whole(r, 4);
            const answer = hubs.map((c, i) => hubs.filter(x => x === c).length > 1 ? twin : table[i][c]);
            const at = [0, 1, 2].map(() => whole(r, 4));
            if (at.every((v, i) => v === answer[i])) at[0] = (at[0] + 1) % 4;
            return { hubs, table, twin, at, answer };
        },
        press(f, what) {
            if (what === 'cord') return f.at.every((v, i) => v === f.answer[i]) ? 'done' : 'strike';
            if (!/^[0-2]$/.test(what)) return false;
            f.at[what] = (f.at[what] + 1) % 4; return 'move';
        },
        see: f => ({ hubs: f.hubs, at: f.at }),
        cards: f => [...PLACE.map((p, i) => [`Cogs · the ${up(p)} cog`, [`The ${up(p)} cog's arrow, by the colour of its hub: ` + COLOURS.map((c, k) => `${up(c)} points ${k ? up(POINTS[f.table[i][c]]) : mark(POINTS[f.table[i][c]])}`).join(', ') + '.', 'Check the COPYCAT rule too, then pull the cord.']]),
            ['Cogs · the COPYCAT rule', [`If two or more hubs are the SAME colour, every one of those cogs points ${mark(POINTS[f.twin])} instead.`, 'This beats the other cog pages.']]],
        solve(f) { const i = f.at.findIndex((v, k) => v !== f.answer[k]); return i < 0 ? 'cord' : String(i); },
        wrong: f => f.at.every((v, i) => v === f.answer[i]) ? null : 'cord',
        clue(f, level) {
            const twins = new Set(f.hubs).size < 3, all = f.answer.map((v, i) => `${PLACE[i]} ${up(POINTS[v])}`).join(', ');
            return [twins ? 'Two hubs match: find the COPYCAT rule.' : 'No two hubs match: each cog has its own page.', `The ${PLACE[0]} cog must point ${up(POINTS[f.answer[0]])}.`, `Point them: ${all}. Then PULL.`][level - 1];
        },
        layout: () => ({ buttons: [...row(3, .06, .16, .22, .175), CORD] }),
        face(g, W, H, s, what) {
            if (what === 'cord') return cordFace(g, W, H);
            const i = Number(what), x = W / 2, y = H * .4, R = W * .4;
            fill(g, W, H, '#2a2430');
            for (let k = 0; k < 12; k++) disc(g, x + Math.cos(k * .5236) * R, y + Math.sin(k * .5236) * R, W * .065, '#c89b3c');
            disc(g, x, y, R, '#c89b3c'); disc(g, x, y, R * .72, HUES[s.hubs[i]]);
            arrow(g, x, y, R * .6, s.at[i] * Math.PI / 2, '#fff');
            text(g, up(s.hubs[i]), x, H * .8, W * .16, '#fff1dc', W * .9); text(g, PLACE[i], x, H * .92, W * .13, '#ffd36b');
        }
    };

    // ── the word tray ────────────────────────────────────────────────────────
    // A 4 x 4 tray of letters. The lamp's colour says whose riddle counts; the word is traced letter to touching letter.
    const RIDDLES = [['KETTLE', 'it boils the water'], ['CANDLE', 'a light made of wax'], ['ANCHOR', 'it holds a ship still'], ['PILLOW', 'your head rests on it'],
        ['BUTTON', 'it fastens a coat'], ['CARROT', 'an orange thing that grows underground'], ['LADDER', 'you climb it to reach the roof'], ['ROCKET', 'it flies to the moon'],
        ['DRAGON', 'it breathes fire'], ['BRIDGE', 'it takes you over a river'], ['TEAPOT', 'it pours a cuppa'], ['HAMMER', 'it hits nails'],
        ['SPIDER', 'eight legs and a web'], ['CHEESE', 'mice are said to love it'], ['WINDOW', 'you look out of it'], ['PENCIL', 'you write with it and can rub it out']];
    const touching = (a, b) => a !== b && Math.abs(a % 4 - b % 4) <= 1 && Math.abs(Math.floor(a / 4) - Math.floor(b / 4)) <= 1;
    function trail(r, n) {                                     // n touching squares, none used twice
        for (;;) {
            const path = [whole(r, 16)];
            while (path.length < n) {
                const next = Array.from({ length: 16 }, (_, i) => i).filter(i => touching(path[path.length - 1], i) && !path.includes(i));
                if (!next.length) break;
                path.push(pick(r, next));
            }
            if (path.length === n) return path;
        }
    }
    const spelt = f => f.chain.map(i => f.letters[i]).join('');
    const tray = {
        name: 'The Word Tray', short: 'the word tray', thing: 'WORD TRAY',
        make(r) {
            const words = mix(r, RIDDLES).slice(0, 4), list = COLOURS.map((colour, i) => ({ colour, word: words[i][0], riddle: words[i][1] })), here = pick(r, list);
            const path = trail(r, here.word.length), letters = Array.from({ length: 16 }, () => pick(r, 'AAEEEIIOOURRSSTTLNNDCMPBGHKWY'.split('')));
            path.forEach((cell, i) => { letters[cell] = here.word[i]; });
            return { list, lamp: here.colour, answer: here.word, path, letters, chain: [] };
        },
        press(f, what) {
            if (what === 'cord') return spelt(f) === f.answer ? 'done' : 'strike';
            if (!/^(\d|1[0-5])$/.test(what)) return false;
            const i = Number(what), at = f.chain.indexOf(i), last = f.chain[f.chain.length - 1];
            if (at >= 0) f.chain = f.chain.slice(0, at === f.chain.length - 1 ? at : at + 1);        // tap again to take it back
            else f.chain = last === undefined || touching(last, i) ? [...f.chain, i] : [i];         // too far away: start afresh there
            return 'move';
        },
        see: f => ({ letters: f.letters, lamp: f.lamp, chain: f.chain }),
        cards: f => f.list.map(c => [`Word tray · ${up(c.colour)} lamp`, [`If the tray's lamp is ${up(c.colour)}, the word is: ${c.riddle}.`,
            `It has ${mark(NUMBERS[c.word.length])} letters.`, 'Each letter must touch the last one, corners count. Then pull the cord.']]),
        solve(f) {
            let k = 0; while (k < f.chain.length && f.chain[k] === f.path[k]) k++;
            if (f.chain.length > k) return String(k ? f.path[k - 1] : f.chain[f.chain.length - 1]);
            return k === f.path.length ? 'cord' : String(f.path[k]);
        },
        wrong: f => spelt(f) === f.answer ? null : 'cord',
        clue(f, level) {
            return [`The lamp is ${up(f.lamp)}: only that riddle counts.`, `The word starts with ${f.answer[0]} and has ${f.answer.length} letters.`, `The word is ${f.answer}. Then PULL.`][level - 1];
        },
        layout: () => ({ screen: { x: 0, y: .267, w: .5, h: .09 }, buttons: [...Array.from({ length: 16 }, (_, i) => ({ what: String(i), x: (i % 4 - 1.5) * .133, y: .16 - Math.floor(i / 4) * .113, w: .12, h: .1 })), { ...CORD, y: -.289, h: .1 }] }),
        screen(g, W, H, s) { fill(g, W, H, PAPER); disc(g, H * .6, H / 2, H * .32, HUES[s.lamp]); text(g, up(s.lamp), H * .6, H / 2, H * .17, '#fff'); text(g, s.chain.map(i => s.letters[i]).join('') || 'FIND THE WORD', W * .58, H / 2, H * .42, INK, W * .72); },
        face(g, W, H, s, what) {
            if (what === 'cord') return cordFace(g, W, H);
            const i = Number(what), at = s.chain.indexOf(i);
            fill(g, W, H, at < 0 ? PAPER : at === s.chain.length - 1 ? '#ffd36b' : '#e0a94a');
            text(g, s.letters[i], W / 2, H * .54, H * .62);
            if (at >= 0) text(g, String(at + 1), W * .18, H * .2, H * .2);
        }
    };

    return { stars, ballast, signal, copycat, tickets, compass, marsh, tea, stowaway, cogworks, tray };
})();
if (typeof module !== 'undefined') module.exports = ContraptionPuzzles;
