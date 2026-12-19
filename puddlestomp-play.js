// The rules of Puddle Stomp. The leader dances a rhythm; you stomp it back in time. Pure: no
// DOM and no clocks. Times are seconds from the start of a round, so each device judges its own
// taps against its own clock and a slow network costs nobody a beat.
const Puddle = (() => {
    const ROUNDS = 6;
    const SLOTS = 16;                     // two bars of eighth notes
    const COUNT = 4, WATCH = 8, TURN = 8; // beats: count in, watch, your turn
    const PERFECT = .11, GOOD = .2;      // seconds either side of the beat
    const ZAP = 60;                       // what a stray stomp costs
    const bpmFor = round => 92 + (round - 1) * 9;

    function random(seed) {
        let a = seed >>> 0;
        return () => {
            a = (a + 0x6d2b79f5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    // Which eighths are stomped. Early rounds sit on the beat; later ones go off it.
    function pattern(seed, round) {
        const rand = random(seed + round * 7919);
        const offs = [0, 0, 1, 2, 3, 4, 5][round] ?? 5;            // notes between the beats
        const downs = [0, 4, 5, 5, 5, 6, 6][round] ?? 6;
        const chosen = new Set([0]);
        const beats = Array.from({ length: SLOTS / 2 }, (_, i) => i * 2);
        while (chosen.size < downs) chosen.add(beats[Math.floor(rand() * beats.length)]);
        let added = 0;
        for (let tries = 0; added < offs && tries < 60; tries++) {
            const slot = 1 + 2 * Math.floor(rand() * (SLOTS / 2));
            if (chosen.has(slot) || chosen.has(slot - 2) || chosen.has(slot + 2)) continue;
            chosen.add(slot);
            added++;
        }
        return [...chosen].sort((a, b) => a - b);
    }

    // Everything a device needs to stage a round.
    function timeline(seed, round) {
        const bpm = bpmFor(round), beat = 60 / bpm, notes = pattern(seed, round);
        const watchAt = COUNT * beat, turnAt = watchAt + WATCH * beat, endAt = turnAt + TURN * beat;
        return {
            round, bpm, beat, notes, watchAt, turnAt, endAt,
            shown: notes.map(slot => watchAt + slot * beat / 2),
            due: notes.map(slot => turnAt + slot * beat / 2)
        };
    }

    // A tap at `time`. `taken` marks notes already answered. Returns { index, grade, early }.
    function judge(line, time, taken) {
        let index = -1, off = Infinity;
        line.due.forEach((due, i) => {
            const miss = time - due;
            if (!taken[i] && Math.abs(miss) < Math.abs(off)) { index = i; off = miss; }
        });
        if (index < 0 || Math.abs(off) > GOOD) return { index: -1, grade: 'stray' };
        taken[index] = true;
        return { index, grade: Math.abs(off) <= PERFECT ? 'perfect' : 'good', early: off < 0 };
    }

    // Points for a round, from the grades in the order the notes came ('perfect' | 'good' | 'miss').
    // A run of clean stomps is worth more and more.
    function tally(grades, strays) {
        let score = 0, streak = 0, best = 0;
        for (const grade of grades) {
            if (grade === 'miss') { streak = 0; continue; }
            streak++;
            best = Math.max(best, streak);
            score += Math.round((grade === 'perfect' ? 100 : 55) * (1 + Math.min(5, streak - 1) * .1));
        }
        const clean = grades.length > 0 && !strays && grades.every(g => g === 'perfect');
        if (clean) score += 200;
        return {
            score: Math.max(0, score - strays * ZAP), best, clean, strays,
            hits: grades.filter(g => g !== 'miss').length, perfect: grades.filter(g => g === 'perfect').length, of: grades.length
        };
    }

    // How a robot of this skill (0..1) dances: the times it stomps.
    function robot(line, skill, rand = Math.random) {
        const taps = [];
        for (const due of line.due) {
            if (rand() > .55 + skill * .42) continue;                      // forgot
            taps.push(due + (rand() - .5) * (.42 - skill * .3));
        }
        if (rand() > .75 + skill * .2) taps.push(line.turnAt + rand() * (line.endAt - line.turnAt));
        return taps.sort((a, b) => a - b);
    }

    // how much of the rain the whole troupe has earned so far, 0..1
    const rain = results => {
        const all = results.reduce((sum, r) => sum + r.of, 0);
        return all ? results.reduce((sum, r) => sum + r.perfect + (r.hits - r.perfect) * .5, 0) / all : 0;
    };

    // ── the words ───────────────────────────────────────────────────────────
    const BANK = {
        winner: [
            '{a} has the fanciest feet in the valley.', 'The clouds are crying. {a} danced that well.', '{a} stomped and the sky said yes.',
            'Nobody splashes like {a}.', '{a} is now legally a weather system.', 'Farmers want {a}’s phone number.',
            '{a} danced up a storm, literally.', 'All hail {a}, puddle monarch.', '{a} has rhythm and, sadly for you, knows it.'
        ],
        spoon: [
            '{a} takes the wooden spoon. It is good for stirring mud.', '{a} dances to a beat only {a} can hear.', 'Two left feet? {a} appears to have four.',
            '{a} was early, late and occasionally elsewhere.', 'The spoon goes to {a}, who kept the drought going.', '{a} stomped with great feeling and no timing.',
            '{a}: more drizzle than downpour.', 'Somewhere, a metronome is weeping for {a}.'
        ],
        zapped: [
            '{a} was zapped so often they now charge phones.', '{a} is the valley’s new lightning rod.', 'Mashing is not dancing, {a}.',
            '{a} has static cling for life.'
        ],
        clean: [
            '{a} did not put a foot wrong. Suspicious.', 'Perfect feet on {a}. The tortoise is jealous.', '{a} hit every beat. Every. Single. One.'
        ],
        level: ['A tie! Share the puddle.', 'Dead level. The clouds refuse to choose.'],
        flood: ['It is pouring! The frogs are filing for more dancing.', 'Flood warning. You overdid it beautifully.', 'The flowers say thank you, and also stop.'],
        drought: ['Not a drop. The cactus is very pleased.', 'One small cloud looked over, then left.', 'The flowers have asked for a different troupe.']
    };
    function pick(bank, name, recent = [], rand = Math.random) {
        const ids = BANK[bank].map((_, i) => bank + ':' + i);
        let fresh = ids.filter(id => !recent.includes(id));
        if (!fresh.length) {
            const oldest = Math.min(...ids.map(id => recent.lastIndexOf(id)));
            fresh = ids.filter(id => recent.lastIndexOf(id) === oldest);
        }
        const id = fresh[Math.floor(rand() * fresh.length)];
        return { line: BANK[bank][id.split(':')[1]].replace(/\{a\}/g, name || ''), recent: [...recent, id].slice(-60) };
    }

    return { ROUNDS, SLOTS, PERFECT, GOOD, ZAP, BANK, bpmFor, pattern, timeline, judge, tally, robot, rain, pick };
})();
