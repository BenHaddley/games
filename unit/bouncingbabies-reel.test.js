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
