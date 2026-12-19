// Chief Pepper's briefing: when the directing device moves from one scene to the next.
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'bouncingbabies-intro.js'), 'utf8');

// the director only needs a clock, which the test drives by hand
function load() {
    const clock = { now: 0 };
    const BBIntro = new Function('performance', source + '\nreturn BBIntro;')({ now: () => clock.now });
    return { BBIntro, clock };
}

// run the director in 50ms frames until it moves on; returns [what, how long it took]
function run(director, clock) {
    const from = clock.now;
    for (;;) {
        const moved = director.tick(clock.now);
        if (moved) return [moved, clock.now - from];
        clock.now += 50;
        assert.ok(clock.now - from < 30000, 'the briefing must never stall');
    }
}

test('with no voice every scene is timed to be read, and the last one starts the game', () => {
    const { BBIntro, clock } = load();
    const director = BBIntro.director(() => false);
    for (let i = 0; i < BBIntro.SCENES.length - 1; i++) {
        const [moved, took] = run(director, clock);
        assert.equal(moved, 'next');
        assert.ok(took >= 3200, 'scene ' + i + ' lasted ' + took + 'ms');
    }
    assert.equal(run(director, clock)[0], 'done');
});

test('a spoken line is waited for, and a voice that never answers cannot hang the briefing', () => {
    const { BBIntro, clock } = load();
    let done;
    const director = BBIntro.director((line, finished) => { done = finished; return true; });
    for (let i = 0; i < 160; i++) { assert.equal(director.tick(clock.now), null); clock.now += 50; }   // 8s in, still talking
    done();
    assert.ok(run(director, clock)[1] < 700, 'it moves on just after the line ends');
    assert.equal(run(director, clock)[0], 'next', 'no end event: it still moves on');
});

test('a line that was never heard is given its full reading time', () => {
    const { BBIntro, clock } = load();
    const director = BBIntro.director((line, finished) => { finished(false); return true; });
    assert.ok(run(director, clock)[1] >= 1100 + BBIntro.SCENES[0].line.length * 62);
});

test('skip goes to the countdown rather than straight into the rescue, and only once', () => {
    const { BBIntro, clock } = load();
    const director = BBIntro.director(() => false);
    director.tick(clock.now);
    assert.equal(director.skip(), true);
    assert.equal(BBIntro.SCENES[director.scene].kind, 'count');
    assert.equal(director.skip(), false);
    const [moved, took] = run(director, clock);
    assert.equal(moved, 'done');
    assert.ok(took >= 3000 && took < 4000, 'a three-second countdown, took ' + took + 'ms');
});

test('the mouth is planned from the words: shut at the stops, and about as long as real speech', () => {
    const sound = fs.readFileSync(path.join(__dirname, '..', 'bouncingbabies-sound.js'), 'utf8');
    const { mouthPlan, mouthAt } = new Function(sound + '\nreturn BBSound;')();
    // seconds this line takes in macOS's Daniel and Samantha voices: 3.8 and 4.1
    const plan = mouthPlan("Oh! Hello there. I didn't see you. I'm Chief Pepper.");
    assert.ok(plan.duration > 3.3 && plan.duration < 4.6, 'planned ' + plan.duration);
    const stop = plan.keys.find(k => k.char === 2);              // the "!" after "Oh"
    assert.equal(mouthAt(plan, stop.t + .1).open, 0);
    assert.equal(mouthPlan('mmm ba').keys.some(k => k.open === 0), true, 'lips meet on m and b');
    assert.equal(mouthAt(plan, plan.duration + 1).open, 0);
});
