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
    const all = [{ type: 'jump', jump: 0 }, { type: 'fixed', kind: 'pipes', took: 5 }, { type: 'strike', kind: 'glyphs', left: 2 }, { type: 'hurry', secs: 30 }, { type: 'dino', why: 'strikes' }, { type: 'away' }, { type: 'home' }];
    for (const ev of all) { const h = TV.headline(ev, 'Sam'); assert.ok(h.stamp && h.news, ev.type); }
    assert.ok(C.awards(g, 'Sam').length >= 4);
});

const KINDS = C.KINDS;
// a voyage whose faults are the ones asked for
const only = (seed, kinds) => { const g = C.newGame(seed); g.bag = kinds.slice(); C.start(g); return g; };

test('there are fourteen kinds of fault, and a voyage does not repeat one', () => {
    assert.equal(KINDS.length, 14);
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
