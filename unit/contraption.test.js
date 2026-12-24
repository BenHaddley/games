// The Contraption's rules, and what each kind of device is allowed to know.
const test = require('node:test'), assert = require('node:assert');
const C = require('../contraption-play.js');
const TV = require('../contraption-tv.js');

function play(g) {
    let n = 0;
    while (g.phase !== 'home' && n++ < 600) { const m = C.nextMove(g); if (m) assert.ok(C.act(g, m), m); C.step(g, 1); }
    return g;
}

test('every voyage can be finished: 2, 3 then 4 faults', () => {
    for (let seed = 1; seed <= 200; seed++) {
        const g = C.newGame(seed); C.start(g);
        assert.equal(g.faults.length, 2);
        play(g);
        assert.equal(g.phase, 'home', 'seed ' + seed);
        assert.equal(g.mistakes, 0);
        assert.equal(g.log.filter(x => x.type === 'fixed').length, 9);
    }
});

test('the manual alone gives the answer to every puzzle', () => {
    for (let seed = 1; seed <= 300; seed++) {
        const g = C.newGame(seed); C.start(g); g.jump = 2; g.phase = 'lobby'; C.start(g);
        for (const f of g.faults) {
            if (f.kind === 'pipes') { const hit = f.rules.find(x => C.pipeHolds(x.if, f)); assert.equal(C.pipeValve(hit ? hit.then : { type: 'own' }, f), f.answer); assert.ok(f.answer >= 0 && f.answer < f.pipes.length); }
            if (f.kind === 'glyphs') assert.equal(f.lists.filter(l => f.buttons.every(b => l.includes(b))).length, 1);
            if (f.kind === 'cuckoo') { assert.ok(f.answer >= 1 && f.answer <= 12, String(f.answer)); assert.notEqual(f.dial, f.answer); }
            if (f.kind === 'levers') assert.ok(f.up.some((v, i) => v !== f.answer[i]));
        }
    }
});

test('three strikes means dinosaurs, then the same jump with new faults', () => {
    const g = C.newGame(7); C.start(g);
    const wrong = () => C.wrongMove(g);
    const before = g.time;
    C.act(g, wrong()); assert.equal(g.strikes, 1); assert.equal(g.time, before - C.PENALTY);
    C.act(g, wrong()); const last = wrong(); C.act(g, last);
    assert.equal(g.phase, 'dino');
    assert.equal(C.act(g, last), false, 'nothing can be pressed among the dinosaurs');
    C.step(g, C.DINO_SECS + 1);
    assert.equal(g.phase, 'jump'); assert.equal(g.jump, 0); assert.equal(g.strikes, 0);
});

test('the clock running out is dinosaurs too', () => {
    const g = C.newGame(3); C.start(g); C.step(g, 999);
    assert.equal(g.phase, 'dino');
});

test('nonsense presses change nothing', () => {
    const g = C.newGame(9); C.start(g); g.jump = 2; g.phase = 'lobby'; C.start(g);
    for (const id of ['', 'pipes:99', 'pipes:x', 'levers:-1', 'glyphs:4', 'cuckoo:sideways', 'depart', '__proto__:1', null]) assert.equal(C.act(g, id), false, String(id));
    assert.equal(g.strikes, 0);
});

test('the operator is never sent an answer or the manual', () => {
    const g = C.newGame(11); C.start(g); g.jump = 2; g.phase = 'lobby'; C.start(g);
    const sent = JSON.stringify(C.machine(g));
    for (const secret of ['answer', 'rules', 'table', 'lists', 'calls']) assert.ok(!sent.includes('"' + secret + '"'), secret);
    const pub = JSON.stringify(C.status(g));
    for (const secret of ['pipes":[', 'knobs', 'buttons', 'roof', 'answer']) assert.ok(!pub.includes(secret), 'the big screen must not get ' + secret);
});

test('every card is dealt once, shared round the crew, and each blot has its scrap elsewhere', () => {
    for (let seed = 1; seed <= 100; seed++) for (let crew = 1; crew <= 6; crew++) {
        const g = C.newGame(seed); C.start(g); g.jump = 2; g.phase = 'lobby'; C.start(g);
        const hands = C.manual(g, crew);
        assert.equal(hands.length, crew);
        assert.equal(hands.flat().filter(c => c.kind !== 'scrap').length, C.cards(g).length);
        assert.ok(hands.every(h => h.length), 'nobody is left with nothing');
        assert.ok(hands.flat().every(c => c.lines.every(l => !/\[\[|\]\]/.test(l))), 'no markup left on a card');
        hands.forEach((h, who) => h.forEach(c => c.lines.forEach(l => {
            const tag = l.match(/\(blot ([ABC])\)/)?.[1];
            if (!tag || c.kind === 'scrap') return;
            const holder = hands.findIndex(x => x.some(s => s.kind === 'scrap' && s.lines[0].includes('blot ' + tag)));
            assert.ok(holder >= 0 && holder !== who, 'blot ' + tag);
        })));
    }
});

test('the same pages are dealt every time they are asked for', () => {
    const g = C.newGame(21); C.start(g);
    assert.deepEqual(C.manual(g, 3), C.manual(g, 3));
});

test('the highlights have something to say about every kind of event', () => {
    const g = C.newGame(4); C.start(g);
    C.step(g, 125); play(g);
    const all = [{ type: 'jump', jump: 0 }, { type: 'fixed', kind: 'pipes', took: 5 }, { type: 'strike', kind: 'glyphs', left: 2 }, { type: 'hurry', secs: 30 }, { type: 'dino', why: 'strikes' }, { type: 'home' }];
    for (const ev of all) { const h = TV.headline(ev, 'Sam'); assert.ok(h.stamp && h.news, ev.type); }
    assert.ok(C.awards(g, 'Sam').length >= 4);
});

const KINDS = C.KINDS;
// a voyage whose faults are the ones asked for
const only = (seed, kinds) => { const g = C.newGame(seed); g.bag = kinds.slice(); C.start(g); return g; };

test('there are fifteen kinds of fault, and a voyage does not repeat one', () => {
    assert.equal(KINDS.length, 15);
    for (let seed = 1; seed <= 50; seed++) {
        const g = C.newGame(seed); C.start(g); const seen = [];
        let jump = -1;
        for (let n = 0; g.phase !== 'home' && n < 600; n++) {
            if (g.phase === 'jump' && g.jump !== jump) { jump = g.jump; seen.push(...g.faults.map(f => f.kind)); }
            const m = C.nextMove(g); if (m) assert.ok(C.act(g, m), m); C.step(g, 1);
        }
        assert.equal(new Set(seen).size, 9, seen.join());
    }
    const met = new Set();
    for (let seed = 1; seed <= 60; seed++) { const g = C.newGame(seed); C.start(g); g.faults.forEach(f => met.add(f.kind)); }
    assert.equal(met.size, KINDS.length, 'every kind turns up');
});

test('every kind can be solved, can be got wrong, and has pages to read', () => {
    for (const kind of KINDS) for (let seed = 1; seed <= 150; seed++) {
        const g = only(seed, [kind, kind === 'pipes' ? 'levers' : 'pipes']), f = g.faults.find(x => x.kind === kind);
        assert.ok(C.cards(g).filter(c => c.kind === kind).length >= 3, kind);
        const before = JSON.stringify(f);
        assert.equal(C.act(g, kind + ':nonsense'), false);
        assert.equal(JSON.stringify(f), before, kind);
        for (let n = 0; !f.fixed && n < 30; n++) { const m = C.nextMove({ ...g, faults: [f] }); assert.ok(C.act(g, m), kind + ' seed ' + seed + ' ' + m); }
        assert.ok(f.fixed, kind + ' seed ' + seed);
        assert.equal(g.strikes, 0, kind);
        const again = only(seed, [kind, kind === 'pipes' ? 'levers' : 'pipes']);
        again.faults = again.faults.filter(x => x.kind === kind);
        const wrong = C.wrongMove(again);
        if (wrong) { C.act(again, wrong); assert.equal(again.strikes, 1, kind + ' ' + wrong); }
    }
});

test('the new faults have one answer, the one the pages give', () => {
    for (let seed = 1; seed <= 300; seed++) {
        const g = only(seed, Object.keys(C.MORE).slice(0, 2));
        const make = kind => only(seed, [kind, 'pipes']).faults.find(f => f.kind === kind);
        const stars = make('stars'); assert.equal(stars.list.filter(c => c.on.join() === stars.on.join()).length, 1);
        const signal = make('signal'); assert.equal(signal.list.filter(c => c.code === signal.code).length, 1);
        const tickets = make('tickets'); assert.equal(tickets.list.filter(c => c.word === tickets.word).length, 1);
        const who = make('stowaway');
        assert.equal(who.folk.filter(p => ['hat', 'scarf', 'specs', 'tash'].every(k => p[k] === who.clue[k])).length, 1);
        const marsh = make('marsh'); assert.ok(marsh.safe.includes(marsh.at) && marsh.safe.includes(marsh.goal) && marsh.at !== marsh.goal);
        const ballast = make('ballast'); assert.ok(ballast.target > 0 && C.nextMove({ ...g, faults: [ballast] }) !== 'ballast:cord', 'not balanced to start with');
    }
});

test('the controls of each new fault fit its panel without touching', () => {
    for (const [kind, P] of Object.entries(C.MORE)) for (let seed = 1; seed <= 20; seed++) {
        const f = only(seed, [kind, 'pipes']).faults.find(x => x.kind === kind);
        const boxes = P.layout(P.see(f)).buttons;
        for (const b of boxes) assert.ok(Math.abs(b.x) + b.w / 2 <= .28 && Math.abs(b.y) + b.h / 2 <= .34 && b.w >= .11 && b.h >= .1, kind + ' ' + b.what);
        boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b => assert.ok(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 - 1e-9 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2 - 1e-9, kind + ': ' + a.what + ' overlaps ' + b.what)));
    }
});

test('torn-out words can be switched off', () => {
    for (let seed = 1; seed <= 40; seed++) {
        const g = C.newGame(seed); g.blots = false; C.start(g); g.jump = 2; g.phase = 'lobby'; C.start(g);
        assert.ok(C.manual(g, 4).flat().every(c => c.kind !== 'scrap' && c.lines.every(l => !l.includes('▓'))));
    }
    assert.equal(C.status(C.newGame(1)).blots, true, 'on unless somebody says');
});

test('the copycat pages never tell you to copy', () => {
    for (let seed = 1; seed <= 500; seed++) {
        const f = only(seed, ['copycat', 'pipes']).faults.find(x => x.kind === 'copycat');
        for (const [badge, row] of Object.entries(f.table)) for (const [from, to] of Object.entries(row)) assert.notEqual(to, from, `seed ${seed} ${badge} ${from}`);
    }
});

test('a voyage picks two places out of twenty-two, visits them in any order, and ends at home', () => {
    assert.equal(Object.keys(C.STOPS).length, 22);
    const g = C.newGame(5), routes = new Set(), seen = new Set(), ways = new Set(), starts = new Set();
    for (let i = 0; i < 60; i++) {
        g.phase = 'home';
        const before = g.from;
        C.start(g);
        const [a, b, last] = g.route;
        assert.notEqual(g.from, before, 'a new adventure starts somewhere else');
        assert.ok(g.from in C.STOPS && g.from !== a && g.from !== b);
        starts.add(g.from);
        assert.equal(last, 'home');
        assert.notEqual(a, b); ways.add(C.STOPS[a].year < C.STOPS[b].year);
        routes.add(g.route.join()); seen.add(a); seen.add(b);
        assert.equal(C.status(g).era, C.STOPS[a].era);
    }
    assert.ok(routes.size > 20 && seen.size === 22, `${routes.size} routes, ${seen.size} places`);
    assert.equal(ways.size, 2, 'sometimes forwards in time, sometimes back');
    assert.ok(starts.size > 15, `${starts.size} starting places`);
    assert.ok(new Set(Array.from({ length: 40 }, (_, i) => C.newGame(i * 7777777).from)).size > 12, 'first adventures vary too');
    g.phase = 'lobby'; g.wanted = ['moon', 'ice']; C.start(g);
    assert.deepEqual(g.route, ['moon', 'ice', 'home']);
    g.phase = 'lobby'; g.from = 'moon'; C.start(g);
    assert.ok(!['moon', 'ice'].includes(g.from), 'never start where we were asked to go');
});

test('stranded: nothing moves until something is mended, and every place can be seen', () => {
    const Eras = require('../contraption-eras.js'), Sky = require('../contraption-sky.js');
    const at = (jump, done, of = 3) => ({ phase: 'jump', jump, faults: Array.from({ length: of }, (_, i) => ({ fixed: i < done })) });
    assert.deepEqual([0, 1, 2].map(n => Eras.skyFor(at(1, n)).name), ['pharaohs', 'vortex', 'space']);
    assert.equal(Eras.skyFor({ phase: 'lobby', jump: 0 }).name, 'dino');
    assert.equal(Eras.skyFor(at(0, 0)).name, 'dino');
    assert.equal(Eras.sceneFor(at(0, 1)).name, 'vortex');
    assert.equal(Eras.skyFor({ phase: 'jump', jump: 2, route: ['west', 'ice', 'home'], faults: [{ fixed: false }] }).name, 'ice', 'where the last jump ended');
    assert.equal(Eras.skyFor({ phase: 'home', jump: 2 }).name, 'home');
    for (const state of [{ phase: 'lobby', jump: 0 }, at(0, 0)]) assert.equal(Eras.skyFor({ ...state, from: 'venice' }).name, 'venice');
    assert.equal(Eras.skyFor({ phase: 'dino', jump: 0, from: 'venice' }).name, 'dino', 'a failed jump is still dinosaurs');
    for (const name of [...Object.keys(C.STOPS), 'dino', 'home', 'space', 'vortex']) assert.ok(name in Sky.SCENES, name);
    assert.equal(new Set(Object.values(Sky.SCENES)).size, Object.keys(Sky.SCENES).length);
});

test('the dashboard says when and where we are, and what is next', () => {
    const Eras = require('../contraption-eras.js');
    const start = Eras.readout({ phase: 'jump', jump: 0, route: ['viking', 'moon', 'home'], faults: [{ fixed: false }, { fixed: false }] });
    assert.deepEqual(start, { when: '66 MILLION BC', where: 'Dinosaur country', next: 'Next stop: A fjord in Norway, AD 900 · mend 2 more' });
    assert.equal(Eras.readout({ phase: 'jump', jump: 1, faults: [{ fixed: true }, { fixed: false }] }).where, 'In the time stream');
    assert.equal(Eras.readout({ phase: 'lobby', jump: 0 }).next, 'Home is three jumps away');
});

test('clues arrive as time runs short, grow more direct, and the last one is the answer', () => {
    const g = C.newGame(9); C.start(g);
    const full = g.time;
    assert.deepEqual(C.clues(g), []);
    for (const [share, level] of [[.5, 1], [.3, 2], [.1, 3]]) { g.time = full * share; assert.deepEqual(C.clues(g).map(c => c.level), g.faults.map(() => level)); }
    assert.ok(!JSON.stringify(C.status(g)).includes('clue') && !JSON.stringify(C.machine(g)).includes('clue'), 'the operator is never sent one');
});

test('every kind of fault has three clues', () => {
    const seen = new Set();
    for (let seed = 1; seen.size < C.KINDS.length && seed < 200; seed++) {
        const g = C.newGame(seed); C.start(g);
        for (const f of g.faults) {
            seen.add(f.kind);
            for (const level of [1, 2, 3]) { const text = C.clueFor(f, level); assert.ok(typeof text === 'string' && text.length > 8 && !/undefined|NaN|\[\[/.test(text), `${f.kind} ${level}: ${text}`); }
        }
    }
    assert.equal(seen.size, C.KINDS.length);
});

test('practice can skip a puzzle, and skipping earns nothing in the log', () => {
    const g = C.newGame(3); C.start(g);
    const faults = g.faults.length;
    for (let i = 0; i < faults; i++) assert.equal(C.skip(g), true);
    assert.equal(g.jump, 1, 'straight on to the next jump'); assert.equal(g.phase, 'jump');
    assert.ok(g.log.every(x => x.type === 'skipped'), 'no fix is credited');
    g.phase = 'home';
    assert.equal(C.skip(g), false);
});

test('a fault is skipped only when every connected crew member votes for that same one', () => {
    const g = C.newGame(4); C.start(g);
    const [a, b] = g.faults.map(f => f.kind);
    C.vote(g, 'ann', a); C.vote(g, 'ben', b);
    assert.equal(C.settleVotes(g, ['ann', 'ben']), false);
    C.vote(g, 'ben', a); C.vote(g, 'ben', a);                        // and takes it back
    assert.equal(C.settleVotes(g, ['ann', 'ben']), false);
    assert.equal(C.settleVotes(g, []), false);
    C.vote(g, 'ben', a);
    assert.equal(C.settleVotes(g, ['ann', 'ben']), true);
    assert.deepEqual(g.faults.map(f => f.fixed), [true, false]);
    assert.equal(g.skips, 1);
    assert.equal(C.settleVotes(g, ['ben']), true, 'whoever has left no longer counts');
});

test('the word tray always holds the word its lamp asks for, traced through touching letters', () => {
    for (let seed = 1; seed <= 300; seed++) {
        const f = only(seed, ['tray', 'pipes']).faults.find(x => x.kind === 'tray');
        assert.equal(f.path.map(i => f.letters[i]).join(''), f.answer);
        assert.equal(new Set(f.path).size, f.path.length);
        f.path.slice(1).forEach((b, i) => { const a = f.path[i]; assert.ok(Math.abs(a % 4 - b % 4) <= 1 && Math.abs((a >> 2) - (b >> 2)) <= 1); });
        assert.equal(f.list.find(c => c.colour === f.lamp).word, f.answer);
        assert.ok(!JSON.stringify(C.MORE.tray.see(f)).includes(f.answer));
    }
});

test('the briefing runs through every scene by reading time, waits for a voice, and can be skipped', () => {
    const Intro = require('../contraption-intro.js');
    const d = Intro.director(() => false); let now = 0, changes = 0, step;
    while ((step = d.tick(now += 250)) !== 'done') { if (step === 'next') changes++; assert.ok(now < 120000); }
    assert.equal(changes, Intro.LAST);
    assert.equal(Intro.scenes(true).length, Intro.LAST + 1);
    let done; const v = Intro.director((line, cb) => { done = cb; return true; });
    v.tick(0); assert.equal(v.tick(4000), null, 'still talking'); done(true); v.tick(4100);
    assert.equal(v.tick(4700), 'next');
    assert.equal(v.skip(), true); assert.equal(v.scene, Intro.LAST); assert.equal(v.skip(), false);
    assert.ok(!Intro.scenes(false)[5].line.includes('blotted'));
});

test('the inside of the machine has its own look for every view outside', () => {
    const Inside = require('../contraption-interior.js'), Sky = require('../contraption-sky.js');
    assert.deepEqual(Object.keys(Inside.THEMES).sort(), Object.keys(Sky.SCENES).sort());
    for (const t of Object.values(Inside.THEMES)) assert.ok(typeof Inside.MOTIFS[t.motif] === 'function' && t.floor.length === 3);
    assert.equal(new Set(Object.values(Inside.THEMES).map(t => t.plate.join() + t.wood.join())).size, Object.keys(Inside.THEMES).length);
});

test('each place gets a shader of its own, and the journey says which to build first', () => {
    const Sky = require('../contraption-sky.js'), Eras = require('../contraption-eras.js');
    const world = scene => Sky.fragment(scene).match(/vec3 world\(float s, vec3 rd\) \{ (.*) \}\n/)[1];
    for (const name in Sky.SCENES) {
        const [, painter] = world({ name }).match(/^return (\w+)\(rd\);$/);
        assert.ok(Sky.fragment({ name }).includes(`vec3 ${painter}(vec3 rd)`), name);
    }
    assert.equal(world({ name: 'pharaohs' }), 'return egypt(rd);');
    // the time tunnel also draws where it is headed, seen through the peephole
    assert.match(world({ name: 'vortex', to: 'moon' }), /return tunnel\(rd\); return moonscape\(rd\);/);
    assert.equal(Sky.variant({ name: 'vortex', to: 'moon' }), 'vortex>moon');
    const route = ['moon', 'ice', 'home'], faults = [{ fixed: false }, { fixed: false }];
    const keys = state => Eras.ahead(state).map(Sky.variant);
    assert.deepEqual(keys({ phase: 'lobby', route, jump: 0, faults: [] }).slice(0, 4), ['dino', 'vortex>moon', 'space', 'moon']);
    assert.deepEqual(keys({ phase: 'jump', route, jump: 1, faults }).slice(0, 3), ['moon', 'vortex>ice', 'space']);
});

test('what is shared of each fault shows its moving parts, never what has to be said out loud', () => {
    const seen = new Set();
    for (let seed = 1; seed < 40; seed++) {
        const g = C.newGame(seed); C.start(g);
        for (let n = 0; n < 12 && g.phase === 'jump'; n++) {
            for (const f of C.status(g).faults.filter(x => !x.fixed)) {
                seen.add(f.kind);
                const text = JSON.stringify(f.peek), real = g.faults.find(x => x.kind === f.kind);
                assert.ok(f.peek.cells.length && f.peek.line, f.kind);
                assert.ok(!/\b(red|blue|green|yellow|circle|square|triangle)\b/i.test(text), `${f.kind} gives away a colour or shape: ${text}`);
                if (real.word) assert.ok(!text.includes(real.word), text);
                if (f.kind === 'tray') assert.ok(!text.includes(real.answer), text);
                if (f.kind === 'glyphs') assert.ok(real.buttons.every(b => !text.includes(b)), text);
            }
            const move = C.nextMove(g); if (!move) break; C.act(g, move);
        }
    }
    assert.equal(seen.size, C.KINDS.length, `saw ${[...seen]}`);
});

// Windows draws WebGL through Direct3D, where sign() gives a whole number. vec3(-sign(x), 0, 0) is then
// three whole numbers, the compiler cannot choose between the vec3s it has, and the screen goes white.
test('the scenery never mixes sign() with bare whole numbers in a vector', () => {
    const Sky = require('../contraption-sky.js');
    for (const name in Sky.SCENES) {
        const source = Sky.fragment({ name }).replace(/\/\/.*$/gm, '');
        for (const m of source.matchAll(/\bvec[234]\(/g)) {
            const args = ['']; let depth = 1;
            for (let i = m.index + m[0].length; depth; i++) {
                const c = source[i]; if (c === '(') depth++; if (c === ')') depth--;
                if (c === ',' && depth === 1) args.push(''); else if (depth) args[args.length - 1] += c;
            }
            const whole = args.some(a => /^\s*-?\d+\s*$/.test(a)), sign = args.some(a => /\bsign\(/.test(a));
            assert.ok(!(whole && sign), `${name}: vec(${args.join(',')})`);
        }
    }
});
