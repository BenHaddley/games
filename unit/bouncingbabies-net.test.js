// Bouncing Babies on a bad network, without a network: whole rounds of the real page scripts on the
// model in sim/bouncingbabies-net.js. It exists because the failure that shipped - a TV in
// Minnesota, a phone and a laptop in New Zealand, "unplayable" - cannot happen on one machine.
//
// Each threshold is one an earlier design broke: taps that waited for the host (213-244ms), a
// host's guess about a phone ending its round (11 of 24 lone rounds), misses on the TV that never
// happened, and the round going to whichever report arrived first.
const assert = require('node:assert/strict');
const test = require('node:test');
const { report } = require('../sim/bouncingbabies-rounds.js');

test('on a poor 4G cell a lone player\'s round ends only when their own phone says so', () => {
    const r = report('cellular', 2, 'alone');
    assert.equal(r.rounds, 2, 'every round finished');
    assert.equal(r['ended early'], 0);
    assert.ok(r['tap ms'] <= 40, 'a tap moved the net after ' + r['tap ms'] + 'ms');
    assert.ok(r['TV false MISS'] <= .5, 'the TV showed ' + r['TV false MISS'] + ' misses a round that never happened');
    assert.ok(r['TV jumps'] <= 1, 'TV jumps a round: ' + r['TV jumps']);
});

test('over a relay the faster race time wins, however late its report lands', () => {
    const r = report('relay', 2, 'match');
    assert.equal(r.rounds, 2);
    assert.equal(r['faster lost'], 0);
    assert.equal(r['ended early'], 0);
    assert.ok(r['TV false MISS'] <= .5 && r['laptop jumps'] <= 2, JSON.stringify(r));
    assert.ok(r['TV wrong %'] <= .1 && r['laptop wrong %'] <= .2, JSON.stringify(r));
});
