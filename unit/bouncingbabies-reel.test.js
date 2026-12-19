// The big screen's highlights (bouncingbabies-reel.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const clone = value => JSON.parse(JSON.stringify(value));
const BBReel = new Function('BouncingBabies', fs.readFileSync(path.join(__dirname, '..', 'bouncingbabies-reel.js'), 'utf8') + '; return BBReel;')({ clone });

// Play `seconds` of a rescue into the reel; `at` changes things at given times.
function play(reel, id, seconds, at = {}) {
    const game = { time: 0, chances: 5, saved: 0, phase: 'playing', zigzag: false, effects: [] };
    const changes = Object.entries(at).map(([t, change]) => [Number(t), change]).sort((a, b) => a[0] - b[0]);
    for (let i = 0; i <= seconds * 60; i++) {
        game.time = i / 60;
        while (changes.length && game.time >= changes[0][0]) changes.shift()[1](game);
        reel.note(id, game);
    }
}
const miss = g => { g.chances--; };
const out = g => { g.chances = 0; g.phase = 'over'; };

test('a few highlights, a different player each, then the winning finish', () => {
    const reel = BBReel.create();
    play(reel, 'win', 30, { 3: miss, 29: g => { g.phase = 'won'; } });
    play(reel, 'ann', 30, { 5: miss, 12: miss });
    play(reel, 'bo', 30, { 8: out });
    play(reel, 'cy', 30, { 20: miss });
    assert.equal(reel.count('win'), 4);
    const clips = reel.clips('win');
    assert.deepEqual(clips.map(c => [c.id, c.kind]), [['bo', 'out'], ['ann', 'miss'], ['cy', 'miss'], ['win', 'finish']]);
    for (const clip of clips) {
        const long = clip.frames.at(-1).time - clip.frames[0].time;
        assert.ok(long > 1.5 && long <= BBReel.CLIP + .01, clip.kind + ' lasts ' + long);
    }
    assert.equal(clips.at(-1).frames.at(-1).phase, 'won', 'the finish ends on the win');
});

test('the clip shows the run-up to the moment, and stills the last frame', () => {
    const reel = BBReel.create();
    play(reel, 'ann', 10, { 6: miss });
    const [clip] = reel.clips(null);
    assert.equal(clip.frames[0].chances, 5);
    assert.equal(clip.frames.at(-1).chances, 4);
    assert.ok(clip.frames[0].time < 4.6 && clip.frames[0].time > 4.4);
    assert.equal(BBReel.frameAt(clip, 0), clip.frames[0]);
    assert.equal(BBReel.frameAt(clip, 99), clip.frames.at(-1));
});

test('a round with nothing to show has no reel', () => {
    const reel = BBReel.create();
    play(reel, 'ann', 10);
    assert.equal(reel.count(null), 0);
    assert.deepEqual(reel.clips(null), []);
});

test('every clip gets a headline and a line, not the same line twice', () => {
    const clip = (id, kind, chances = 3) => ({ id, kind, frames: [{ time: 0, chances }] });
    const clips = [clip('a', 'miss'), clip('b', 'miss'), clip('c', 'miss', 1), clip('a', 'finish', 5)];
    for (let round = 0; round < 6; round++) {
        const said = BBReel.script(clips, id => ({ a: 'Ann', b: 'Bo', c: 'Cy' })[id], round);
        assert.deepEqual(said.map(s => s.title), ['ANN DROPS ONE!', 'BO DROPS ONE!', 'CY DROPS ONE!', 'ANN WINS IT!']);
        assert.equal(new Set(said.map(s => s.line)).size, 4);
        assert.match(said[2].line, /Cy/);
        assert.match(said[2].line, /last chance|going home/);
        assert.match(said[3].line, /Not one dropped/);
        for (const s of said) assert.ok(s.line.length <= 62, 'short enough to say: ' + s.line);
    }
});

const row = (id, saved, status = 'over', time = 40) => ({ id, name: id, saved, status, time });
const kinds = (rows, mine) => BBReel.finishes(rows, mine).map(s => s.kind);

test('a winner gets the send-off; level scores get a dead heat instead', () => {
    assert.deepEqual(kinds([row('ann', 30, 'won'), row('bo', 12)]), ['sendoff', 'spoon']);
    assert.deepEqual(kinds([row('ann', 9), row('bo', 9), row('cy', 4)]), ['deadheat', 'spoon']);
    assert.deepEqual(kinds([row('ann', 30, 'won', 41), row('bo', 30, 'won', 41)]), ['deadheat']);
    assert.deepEqual(kinds([row('ann', 9), row('bo', 8)]), ['points', 'spoon'], 'a win on points is marked too');
    assert.equal(BBReel.champion([row('ann', 30, 'won', 41), row('bo', 30, 'won', 41)]), null);
    assert.equal(BBReel.champion([row('ann', 30, 'won'), row('bo', 12)]), 'ann');
});

test('saving nobody gets its own finish, after the winner\u2019s', () => {
    assert.deepEqual(kinds([row('ann', 30, 'won'), row('bo', 0)]), ['sendoff', 'nobody']);
    assert.deepEqual(kinds([row('ann', 0), row('bo', 0)]), ['nobody'], 'two noughts are not a dead heat to cheer');
    assert.deepEqual(kinds([row('solo', 0)], 'solo'), ['nobody']);
    assert.equal(BBReel.finishes([row('solo', 0)], 'solo')[0].title, 'YOU SAVED NOBODY!');
    assert.equal(BBReel.finishes([row('ann', 0), row('bo', 0)])[0].title, 'ANN & BO SAVED NOBODY!');
    assert.deepEqual(kinds([row('solo', 7)], 'solo'), ['lost'], 'a lone loser is consoled');
});

test('a disconnected player neither ties nor saves nobody', () => {
    assert.deepEqual(kinds([row('ann', 30, 'won'), row('bo', 0, 'forfeit')]), ['sendoff']);
});

test('the wooden spoon goes to whoever is last, and to nobody if all are level', () => {
    const ids = rows => BBReel.lasts(rows).map(r => r.id);
    assert.deepEqual(ids([row('ann', 30, 'won'), row('bo', 12), row('cy', 5)]), ['cy']);
    assert.deepEqual(ids([row('ann', 30, 'won'), row('bo', 5), row('cy', 5)]), ['bo', 'cy']);
    assert.deepEqual(ids([row('ann', 9), row('bo', 9)]), []);
    assert.deepEqual(ids([row('ann', 0), row('bo', 0)]), ['ann', 'bo'], 'nothing each: a spoon each');
    assert.deepEqual(ids([row('ann', 9)]), [], 'you cannot come last alone');
    assert.deepEqual(ids([row('ann', 9), row('bo', 3), row('cy', 0, 'forfeit')]), ['bo'], 'a disconnection is not a placing');
    const scenes = BBReel.finishes([row('ann', 30, 'won'), row('bo', 0)], 'bo');
    assert.deepEqual(scenes.map(s => [s.kind, Boolean(s.spoon)]), [['sendoff', false], ['nobody', true]], 'one scene, not two');
    assert.equal(BBReel.finishes([row('ann', 9), row('bo', 3)], 'bo')[1].sub, 'IT IS ALL YOURS');
});
