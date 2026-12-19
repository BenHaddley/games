// Puddle Stomp's rules (puddlestomp-play.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const P = new Function(fs.readFileSync(path.join(__dirname, '..', 'puddlestomp-play.js'), 'utf8') + '; return Puddle;')();

test('the rhythm gets busier and faster, and is the same on every device', () => {
    for (let seed = 1; seed <= 40; seed++) {
        let notes = 0, bpm = 0;
        for (let round = 1; round <= P.ROUNDS; round++) {
            const line = P.timeline(seed, round);
            assert.deepEqual(line, P.timeline(seed, round));
            assert.ok(line.notes.length >= notes - 1 && line.notes.length >= 4, 'seed ' + seed + ' round ' + round);
            assert.ok(line.notes.every(n => n >= 0 && n < P.SLOTS));
            assert.ok(line.bpm > bpm);
            for (let i = 1; i < line.due.length; i++) assert.ok(line.due[i] - line.due[i - 1] > P.GOOD, 'two stomps too close to tell apart');
            notes = line.notes.length; bpm = line.bpm;
        }
    }
});

test('on time is perfect, near enough is good, and anything else is a stray', () => {
    const line = P.timeline(5, 1), taken = [];
    assert.equal(P.judge(line, line.due[0] + .05, taken).grade, 'perfect');
    assert.equal(P.judge(line, line.due[0] + .06, taken).grade, 'stray', 'one stomp per note');
    assert.equal(P.judge(line, line.due[1] - .16, taken).grade, 'good');
    assert.equal(P.judge(line, line.due[0] - 1, []).grade, 'stray');
});

test('runs are worth more, mashing costs, and a clean round has a bonus', () => {
    const all = P.tally(['perfect', 'perfect', 'perfect', 'perfect'], 0);
    assert.ok(all.clean && all.score > 600);
    assert.ok(P.tally(['perfect', 'miss', 'perfect', 'miss'], 0).score < P.tally(['perfect', 'perfect', 'miss', 'miss'], 0).score);
    assert.equal(P.tally(['good'], 9).score, 0, 'never below nothing');
    assert.equal(P.tally(['perfect', 'perfect'], 2).clean, false);
});

test('robots dance well or badly according to their skill', () => {
    const marks = skill => {
        let seed = 0, hits = 0, of = 0;
        const rand = () => ((seed = (seed * 16807 + 7) % 2147483647) / 2147483647);
        for (let round = 1; round <= 60; round++) {
            const line = P.timeline(round, 3), taken = [];
            for (const tap of P.robot(line, skill, rand)) if (P.judge(line, tap, taken).index >= 0) hits++;
            of += line.due.length;
        }
        return hits / of;
    };
    assert.ok(marks(.9) > marks(.2) + .15);
});

test('the words fill in and do not repeat', () => {
    for (const bank of Object.keys(P.BANK)) {
        let memory = [];
        const said = P.BANK[bank].map(() => { const got = P.pick(bank, 'Ann', memory); memory = got.recent; return got.line; });
        assert.equal(new Set(said).size, said.length, bank);
        for (const line of said) assert.ok(!line.includes('{'), line);
    }
});
