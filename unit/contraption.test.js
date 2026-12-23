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
    const wrong = () => { const f = g.faults[0]; if (f.kind === 'pipes') return 'pipes:' + (f.answer + 1) % 5; if (f.kind === 'glyphs') return 'glyphs:' + [0, 1, 2, 3].find(i => i !== f.answer[f.done.length] && !f.done.includes(i));
        if (f.kind === 'levers') return 'levers:cord'; return 'cuckoo:cord'; };
    const before = g.time;
    C.act(g, wrong()); assert.equal(g.strikes, 1); assert.equal(g.time, before - C.PENALTY);
    C.act(g, wrong()); C.act(g, wrong());
    assert.equal(g.phase, 'dino');
    assert.equal(C.act(g, wrong()), false, 'nothing can be pressed among the dinosaurs');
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
