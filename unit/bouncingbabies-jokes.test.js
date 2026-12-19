// The finale's joke book (bouncingbabies-jokes.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const BBJokes = new Function(fs.readFileSync(path.join(__dirname, '..', 'bouncingbabies-jokes.js'), 'utf8') + '; return BBJokes;')();
const row = (name, saved, extra = {}) => ({ id: name, name, saved, status: 'over', time: 40, wave: 3, chances: 0, ...extra });
const banks = (scene, rows) => BBJokes.situation(scene, rows).banks;

test('there is plenty to say, and every line fills in', () => {
    const lines = Object.values(BBJokes.BANK).flat();
    assert.ok(lines.length >= 200, 'only ' + lines.length);
    assert.equal(new Set(lines).size, lines.length, 'no line twice');
    for (const line of lines) {
        assert.deepEqual(line.match(/\{(?!name\}|names\}|other\}|babies\})[^}]*\}/g), null, line);
        assert.ok(line.length <= 62, 'too long for the screen: ' + line);
    }
});

test('what happened decides what is said', () => {
    const won = (name, saved, chances) => row(name, saved, { status: 'won', chances });
    assert.ok(banks('sendoff', [won('A', 30, 5), row('B', 10)]).includes('sendoff.flawless'));
    assert.ok(banks('sendoff', [won('A', 30, 1), row('B', 28)]).includes('sendoff.squeak'));
    assert.ok(banks('sendoff', [won('A', 30, 3), row('B', 10)]).includes('sendoff.landslide'));
    assert.ok(banks('sendoff', [won('A', 30, 3), row('B', 28)]).includes('sendoff.photo'));
    assert.deepEqual(banks('spoon', [row('A', 9), row('B', 3), row('C', 3)]), ['spoon.joint']);
    assert.ok(banks('spoon', [row('A', 20), row('B', 2)]).includes('spoon.miles'));
    assert.ok(banks('spoon', [row('A', 9), row('B', 8)]).includes('spoon.close'));
    assert.deepEqual(banks('nobody', [row('A', 0), row('B', 0)]), ['nobody.all']);
    assert.deepEqual(banks('nobody', [row('A', 0)]), ['nobody.solo']);
    assert.ok(banks('deadheat', [row('A', 4), row('B', 4), row('C', 4)]).includes('deadheat.all'));
    assert.deepEqual(banks('lost', [row('A', 4, { wave: 5 })]), ['lost.late']);
});

test('joint last names everybody at the back', () => {
    let memory = [];
    for (let i = 0; i < 8; i++) {
        const got = BBJokes.choose(['spoon'], [row('Ann', 9), row('Bo', 3), row('Cy', 3)], memory);
        memory = got.recent;
        assert.match(got.lines.spoon, /Bo and Cy/);
    }
});

test('nothing comes round again until the rest have had a turn', () => {
    const rows = [row('Ann', 0)];
    let memory = [];
    const seen = [], gags = [];
    const size = BBJokes.BANK['nobody.solo'].length;
    for (let i = 0; i < size; i++) {
        const got = BBJokes.choose(['nobody'], rows, memory);
        memory = got.recent;
        seen.push(got.lines.nobody);
        gags.push(got.gag);
    }
    assert.equal(new Set(seen).size, size, 'every line once before any twice');
    assert.equal(new Set(gags.slice(0, BBJokes.GAGS.length)).size, BBJokes.GAGS.length, 'and every gag');
    const again = BBJokes.choose(['nobody'], rows, memory);
    assert.equal(again.lines.nobody, seen[0], 'then the longest rested');
});

test('headlines without a name in them change too, and a quiet round says nothing', () => {
    const got = BBJokes.choose(['deadheat', 'spoon'], [row('Ann', 4), row('Bo', 4), row('Cy', 1)]);
    assert.ok(BBJokes.TITLES.deadheat.includes(got.titles.deadheat));
    assert.ok(BBJokes.TITLES.spoon.includes(got.titles.spoon));
    assert.deepEqual(BBJokes.choose([], []).lines, {});
    assert.equal(BBJokes.choose([], []).gag, null);
});

test('special awards go for things that happened, to different people where possible', () => {
    const rows = [
        row('Ann', 30, { status: 'won', chances: 5, wave: 5 }),
        row('Bo', 12, { chances: 0, wave: 4, time: 30 }),
        row('Cy', 3, { chances: 0, wave: 1, time: 12 })
    ];
    const got = BBJokes.awards(rows, 0);
    assert.deepEqual(got.map(a => [a.name, a.why]), [['Ann', 'never missed'], ['Cy', 'first one out'], ['Bo', 'undone by the zig-zag']]);
    assert.notEqual(BBJokes.awards(rows, 1)[0].title, got[0].title, 'the names rotate');
    assert.deepEqual(BBJokes.awards([row('Ann', 0, { status: 'forfeit' })]), []);
});
