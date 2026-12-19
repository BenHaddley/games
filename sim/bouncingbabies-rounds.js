// Whole rounds of Bouncing Babies over a bad network: is the far player treated fairly, and do the
// other screens show what really happened?
//
//   node sim/bouncingbabies-rounds.js                           # everything (a few minutes)
//   node sim/bouncingbabies-rounds.js --profile=relay --seeds=8 --kind=match
//
// The real page runs on the network model in bouncingbabies-net.js: a TV at home, a far spectator
// laptop, and two players of equal skill - one beside the TV ("Near"), one far away ("Far").
// Each player's own phone is the truth about their rescue. Every round is played to the end.
'use strict';
const { runScenario, PROFILES } = require('./bouncingbabies-net.js');

// Three kinds of round. slip = a person's own mistakes, the same for both players.
const KINDS = {
    match: { slip: .012 },                        // two ordinary players
    perfect: { slip: 0 },                         // two flawless players: who does the network favour?
    alone: { slip: .03, alone: true }             // one far player, who will run out of chances
};

function play(profile, seed, kind = KINDS.match) {
    // join order decides seats (and ties), so each player goes first half the time
    const nearFirst = seed % 2 === 1;
    const near = { name: 'Near', role: 'phone', profile: 'lan', slot: nearFirst ? 0 : 1, joinAfter: nearFirst ? 0 : 2000 };
    const far = { name: 'Far', role: 'phone', profile, slot: nearFirst ? 1 : 0, joinAfter: nearFirst ? 1500 : 0 };
    let ended = null;
    if (kind.alone) Object.assign(far, { slot: 0, joinAfter: 0 });
    const report = runScenario({
        seed, seconds: 420, human: { slip: kind.slip },
        devices: [{ name: 'TV', role: 'tv', profile: 'lan' }, { name: 'Laptop', role: 'viewer', profile }, ...(kind.alone ? [far] : [near, far])],
        until(devs) {
            const [tv] = devs;
            const results = tv.elements.get('results');
            if (!results || results.hidden !== false || !tv.steps.length) return false;
            // the moment the room declared the round over: what had each judge seen by then?
            const phones = devs.filter(d => d.spec.role === 'phone').sort((a, b) => a.slot - b.slot);
            const judges = phones.map(d => d.lastGame);
            ended = {
                declared: tv.elements.get('standings')?.children[0]?.children[0]?.textContent || '',
                judges: phones.map((d, i) => {
                    const g = judges[i];
                    return g && { name: d.name, phase: g.phase, saved: g.saved, time: g.time, misses: g.__misses || 0, bounces: g.__bounces || 0 };
                })
            };
            return true;
        }
    });
    return { report, ended };
}

// How far a screen is from the judge's world, baby by baby, at the same moment of the game.
function against(samples, judge) {
    const truth = new Map();
    for (const s of judge) {
        const key = s.born.toFixed(3);
        if (!truth.has(key)) truth.set(key, []);
        truth.get(key).push(s);
    }
    for (const list of truth.values()) list.sort((a, b) => a.gt - b.gt);
    let frames = 0, off = 0, jumps = 0;
    const previous = new Map();
    for (const s of samples) {
        const list = truth.get(s.born.toFixed(3));
        if (!list) continue;
        let lo = 0, hi = list.length - 1;
        if (s.gt < list[0].gt || s.gt > list[hi].gt) continue;
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (list[mid].gt <= s.gt) lo = mid; else hi = mid; }
        const a = list[lo], b = list[hi], f = b.gt === a.gt ? 0 : (s.gt - a.gt) / (b.gt - a.gt);
        const dx = s.x - (a.x + (b.x - a.x) * f);
        frames++;
        if (Math.abs(dx) > 8) off++;
        const last = previous.get(s.born);
        if (last && s.w - last.w < 60 && Math.abs(dx - last.dx) > 8) jumps++;
        previous.set(s.born, { w: s.w, dx });
    }
    return { frames, off, jumps };
}

function splats(dev, board) {
    let count = 0, last = -1e9;
    for (const t of dev.texts) {
        if (t.board !== board || t.text !== 'MISS') continue;
        if (t.w - last > 700) count++;
        last = t.w;
    }
    return count;
}

function report(profile, seeds, name = 'match') {
    const sum = {
        rounds: 0, unfinished: 0, farWins: 0, nearWins: 0, ties: 0, fasterLost: 0, endedEarly: 0, farMissed: 0, farCatches: 0, nearMissed: 0, nearCatches: 0,
        tap: 0, tvFalse: 0, tvJumps: 0, tvOff: 0, tvFrames: 0, lapJumps: 0, lapOff: 0, lapFrames: 0
    };
    for (let seed = 1; seed <= seeds; seed++) {
        const { report: run, ended } = play(profile, seed, KINDS[name]);
        if (!ended || ended.judges.some(j => !j)) { sum.unfinished++; continue; }
        sum.rounds++;
        const devs = Object.fromEntries(run._devs.map(d => [d.name, d]));
        // who was really fastest, on the players' own race clocks?
        const finished = ended.judges.filter(j => j.phase === 'won').sort((a, b) => a.time - b.time);
        const tie = finished.length > 1 && finished[1].time - finished[0].time < .001;
        if (tie) sum.ties++;
        else {
            if (/Far/.test(ended.declared)) sum.farWins++; else sum.nearWins++;
            if (finished.length && !ended.declared.includes(finished[0].name)) sum.fasterLost++;
        }
        // the round may only end when somebody has cleared wave 5, or nobody is left
        if (!ended.judges.some(j => j.phase === 'won') && ended.judges.some(j => j.phase === 'playing')) sum.endedEarly++;
        for (const j of ended.judges) {
            const who = j.name === 'Far' ? 'far' : 'near';
            sum[who + 'Missed'] += j.misses;
            sum[who + 'Catches'] += j.misses + j.bounces;
        }
        sum.tap += run.devices.Far.netEchoMs?.p50 ?? 0;
        const slot = devs.Far.slot;
        const judged = ended.judges.find(j => j.name === 'Far').misses;
        // misses the TV showed that never happened
        sum.tvFalse += Math.max(0, splats(devs.TV, slot) - judged);
        // the far player's board on the other screens, against their own phone
        const judge = devs.Far.samples;
        for (const [key, dev] of [['tv', devs.TV], ['lap', devs.Laptop]]) {
            const r = against(dev.samples.filter(s => s.board === slot), judge);
            sum[key + 'Frames'] += r.frames; sum[key + 'Off'] += r.off; sum[key + 'Jumps'] += r.jumps;
        }
    }
    const pct = (a, b) => b ? +(100 * a / b).toFixed(2) : 0;
    const per = a => +(a / (sum.rounds || 1)).toFixed(2);
    return {
        kind: name, profile, rounds: sum.rounds,
        'tap ms': Math.round(per(sum.tap)),
        'far missed %': pct(sum.farMissed, sum.farCatches), 'near missed %': pct(sum.nearMissed, sum.nearCatches),
        'TV false MISS': per(sum.tvFalse), 'TV wrong %': pct(sum.tvOff, sum.tvFrames), 'TV jumps': per(sum.tvJumps),
        'laptop wrong %': pct(sum.lapOff, sum.lapFrames), 'laptop jumps': per(sum.lapJumps),
        'far wins': sum.farWins, 'near wins': sum.nearWins, ties: sum.ties, 'faster lost': sum.fasterLost,
        'ended early': sum.endedEarly, unfinished: sum.unfinished
    };
}

module.exports = { play, report, KINDS };

if (require.main === module) {
    const args = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')));
    const profiles = args.profile ? args.profile.split(',') : ['lan', 'nz', 'relay', 'cellular'];
    const kinds = args.kind ? args.kind.split(',') : Object.keys(KINDS);
    const seeds = Number(args.seeds) || 8;
    const rows = [];
    for (const kind of kinds) for (const profile of profiles) {
        rows.push(report(profile, seeds, kind));
        if ('json' in args) console.log(JSON.stringify(rows[rows.length - 1]));
    }
    if (!('json' in args)) {
        for (const profile of profiles) console.log(profile + ': ' + PROFILES[profile].label);
        console.table(rows);
    }
}
