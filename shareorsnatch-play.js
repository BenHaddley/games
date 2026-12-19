// The rules of Share or Snatch: the Prisoner's Dilemma, played to an audience.
//
// Partners talk out loud and choose in secret. Then the chests are opened one at a time, and
// before each one everybody else bets on how it will go. A surprise twist arrives once people
// have got the measure of each other, and the top two meet in a showdown at the end. Pure - the
// host runs it.
const Snatch = (() => {
    const MAX = 6, ROUNDS = 7;                    // six ordinary rounds, then the showdown
    const READY = 3, CHOOSE = 22, BET = 8, REVEAL = 6.5, QUICK = 1.5;
    const PAY = { both: 3, sucker: 0, tempt: 5, boom: 1 };
    const BROKE = -1;                             // for snatching after promising
    const RIGHT = 1;                              // a good guess
    const BLESSING = 3;
    const SAT_OUT = 3;                            // whoever has no partner this round is paid this

    const CHESTS = {
        plain: { name: 'Treasure Chest', icon: '💰', rule: 'Share: 3 each · Snatch from a sharer: 5 · Both snatch: 1' },
        bomb: { name: 'Booby-Trapped Chest', icon: '💣', rule: 'Careful: if you BOTH snatch, you each LOSE 2', pay: { boom: -2 } },
        team: { name: 'Two-Key Chest', icon: '🔑', rule: 'Both share: 6 each! A lone snatcher only gets 2', pay: { both: 6, tempt: 2 } },
        swap: { name: 'Topsy-Turvy Chest', icon: '🔀', rule: 'Your choices SWAP: you are picking what THEY do', swap: true },
        blessed: { name: 'Tortoise’s Chest', icon: '🐢', rule: 'If EVERY pair shares, everyone in them gets 3 more', blessing: true },
        final: { name: 'THE SHOWDOWN', icon: '👑', rule: 'Share: 8 each · Snatch from a sharer: 16 · Both snatch: NOTHING', pay: { both: 8, sucker: 0, tempt: 16, boom: 0 }, final: true }
    };
    const GUESSES = { trust: 'Both share', steal: 'One snatches', boom: 'Kaboom!' };

    function random(s) {
        s.seed = (s.seed + 0x6d2b79f5) >>> 0;
        let t = s.seed;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    // how a robot thinks; kept to itself until the end
    const STYLES = {
        mirror: { name: 'Tit for Tat', promises: s => random(s) < .5, act: (me, them) => (me.against[them.id] === 'snatch' ? 'snatch' : 'share') },
        saint: { name: 'Heart of Gold', promises: s => random(s) < .7, act: () => 'share' },
        grudger: { name: 'Never Forgives', promises: () => false, act: (me, them) => (me.wronged[them.id] ? 'snatch' : 'share') },
        gambler: { name: 'Pure Chance', promises: s => random(s) < .3, act: (me, them, s) => (random(s) < .5 ? 'share' : 'snatch') },
        weasel: { name: 'Smooth Weasel', promises: s => random(s) < .8, act: (me, them, s) => (random(s) < .7 ? 'snatch' : 'share') },
        skeptic: { name: 'Believes Nothing', promises: () => false, act: (me, them) => (them.promised ? 'snatch' : 'share') }
    };

    // Everybody meets everybody in turn (the circle method). An odd table has one sitting out.
    function pairsFor(n, round) {
        const size = n + (n % 2), turn = (round - 1) % (size - 1);
        const ring = [0, ...Array.from({ length: size - 1 }, (_, i) => 1 + (i + turn) % (size - 1))];
        return Array.from({ length: size / 2 }, (_, i) => [ring[i], ring[size - 1 - i]]).filter(([a, b]) => a < n && b < n);
    }

    // players: [{ id, name, seat, face, bot }] - two or more
    function create(players, { seed = Math.floor(Math.random() * 2 ** 32), rounds = ROUNDS } = {}) {
        if (players.length < 2) return null;
        const s = { seed: seed >>> 0, time: 0, since: 0, phase: 'ready', round: 1, rounds, pairs: [], spot: 0, history: [], chest: 'plain' };
        const styles = Object.keys(STYLES);
        // two ordinary chests to take each other's measure, then the twists in a surprise order
        const twists = ['bomb', 'team', 'swap', 'blessed'];
        for (let i = twists.length - 1; i > 0; i--) { const j = Math.floor(random(s) * (i + 1)); [twists[i], twists[j]] = [twists[j], twists[i]]; }
        s.chests = Array.from({ length: rounds }, (_, i) => (i === rounds - 1 ? 'final' : i < 2 ? 'plain' : twists[(i - 2) % twists.length]));
        s.players = players.slice(0, MAX).map(p => ({
            id: p.id, name: p.name, seat: p.seat, face: p.face, bot: !!p.bot, away: false,
            style: p.bot ? styles[Math.floor(random(s) * styles.length)] : null,
            score: 0, shared: 0, snatched: 0, fibs: 0, suckered: 0, guessed: 0,
            against: {}, wronged: {}          // by opponent id: what they did to me last time
        }));
        deal(s);
        return s;
    }
    function deal(s) {
        s.chest = s.chests[s.round - 1];
        if (CHESTS[s.chest].final) {
            const order = s.players.map((_, i) => i).sort((a, b) => s.players[b].score - s.players[a].score || a - b);
            s.pairs = [[order[0], order[1]]];
        } else s.pairs = pairsFor(s.players.length, s.round);
        s.spot = 0;
        for (const p of s.players) Object.assign(p, { choice: null, did: null, gain: 0, promised: false, bet: null, betRight: null, think: 0, guess: 0 });
        // an odd table: whoever has no partner is not left behind (the showdown is another matter)
        if (!CHESTS[s.chest].final) s.players.forEach((p, i) => { if (!playing(s, i)) p.score += SAT_OUT; });
    }
    function enter(s, phase) { s.phase = phase; s.since = s.time; }
    const playing = (s, index) => s.pairs.some(pair => pair.includes(index));
    const partnerOf = (s, index) => { const pair = s.pairs.find(p => p.includes(index)); return pair ? (pair[0] === index ? pair[1] : pair[0]) : null; };
    const bettors = s => s.players.map((_, i) => i).filter(i => !(s.pairs[s.spot] || []).includes(i));

    function choose(s, index, choice) {
        if (!s || s.phase !== 'choose' || !s.players[index] || !playing(s, index) || !['share', 'snatch'].includes(choice)) return false;
        s.players[index].choice = choice;
        return true;
    }
    // "I'll share, I promise": said in front of everybody, and it costs to break it
    function promise(s, index, on) {
        if (!s || s.phase !== 'choose' || !s.players[index] || !playing(s, index)) return false;
        s.players[index].promised = !!on;
        return true;
    }
    function bet(s, index, guess) {
        if (!s || s.phase !== 'bet' || !s.players[index] || !GUESSES[guess] || !bettors(s).includes(index)) return false;
        s.players[index].bet = guess;
        return true;
    }

    const worth = () => 1;
    function spotlight(s) {
        for (const p of s.players) Object.assign(p, { bet: null, betRight: null, guess: 0 });
        if (bettors(s).length) enter(s, 'bet'); else reveal(s);
    }
    function reveal(s) {
        const chest = CHESTS[s.chest], pay = { ...PAY, ...chest.pay };
        const [a, b] = s.pairs[s.spot], two = [s.players[a], s.players[b]];
        for (const p of s.players) p.gain = 0;
        const does = chest.swap ? [two[1].choice, two[0].choice] : [two[0].choice, two[1].choice];
        two.forEach((me, i) => {
            const mine = does[i], theirs = does[1 - i], other = two[1 - i];
            me.did = mine;
            me.gain = mine === 'share' ? (theirs === 'share' ? pay.both : pay.sucker) : (theirs === 'share' ? pay.tempt : pay.boom);
            // a promise is judged on what you chose, whichever way the chest turns it
            if (me.promised && me.choice === 'snatch') { me.gain += BROKE; me.fibs++; }
            if (mine === 'share') me.shared++; else me.snatched++;
            if (mine === 'share' && theirs === 'snatch') { me.suckered++; me.wronged[other.id] = true; }
            other.against[me.id] = mine;
        });
        const result = does.every(d => d === 'share') ? 'trust' : does.every(d => d === 'snatch') ? 'boom' : 'steal';
        const bets = [];
        for (const i of bettors(s)) {
            const p = s.players[i];
            if (!p.bet) continue;
            p.betRight = p.bet === result;
            if (p.betRight) { p.gain += RIGHT; p.guessed++; }
            bets.push({ name: p.name, guess: p.bet, right: p.betRight });
        }
        const blessed = chest.blessing && s.spot === s.pairs.length - 1
            && s.pairs.every(pair => pair.every(i => s.players[i].did === 'share'));
        if (blessed) for (const pair of s.pairs) for (const i of pair) s.players[i].gain += BLESSING;
        for (const p of s.players) p.score = Math.max(0, p.score + p.gain);
        s.history.push({
            round: s.round, chest: s.chest, result, blessed, bets,
            pair: two.map(p => ({ name: p.name, seat: p.seat, face: p.face, choice: p.choice, did: p.did, promised: p.promised }))
        });
        enter(s, 'reveal');
    }
    function onward(s) {
        if (++s.spot < s.pairs.length) return spotlight(s);
        if (s.round >= s.rounds) { s.spot = s.pairs.length - 1; enter(s, 'over'); }
        else { s.round++; deal(s); enter(s, 'choose'); }
    }

    // the guess a robot makes, from how these two have behaved so far
    function hunch(s) {
        const [a, b] = s.pairs[s.spot].map(i => s.players[i]);
        const sly = p => (p.snatched + 1) / (p.shared + p.snatched + 2);
        const roll = random(s), both = (1 - sly(a)) * (1 - sly(b)), neither = sly(a) * sly(b);
        return roll < both ? 'trust' : roll < both + neither ? 'boom' : 'steal';
    }

    const TICK = 1 / 30;
    function tick(s, dt) {
        s.time += dt;
        const age = s.time - s.since;
        const settled = list => { if (list.every(Boolean)) s.all ??= s.time; else s.all = null; return s.all != null && s.time - s.all >= QUICK; };
        if (s.phase === 'ready' && age >= READY) enter(s, 'choose');
        else if (s.phase === 'choose') {
            const involved = s.players.map((_, i) => i).filter(i => playing(s, i));
            for (const i of involved) {
                const p = s.players[i];
                if (!(p.bot || p.away)) continue;
                const them = s.players[partnerOf(s, i)];
                p.think ||= 2 + random(s) * 8;
                if (p.bot && !p.spoke && age > p.think * .3) { p.spoke = true; if (STYLES[p.style].promises(s)) p.promised = true; }
                if (!p.choice && age >= p.think) p.choice = p.bot ? STYLES[p.style].act(p, them, s) : 'share';
            }
            if (settled(involved.map(i => s.players[i].choice)) || age >= CHOOSE) {
                for (const i of involved) s.players[i].choice ||= 'share';        // the dithering share
                for (const p of s.players) p.spoke = false;
                s.all = null;
                spotlight(s);
            }
        } else if (s.phase === 'bet') {
            const watching = bettors(s);
            for (const i of watching) {
                const p = s.players[i];
                if (!p.bot) continue;
                p.guess ||= 1 + random(s) * 4;
                if (!p.bet && age >= p.guess) p.bet = hunch(s);
            }
            if (settled(watching.map(i => s.players[i].bet || s.players[i].away)) || age >= BET) { s.all = null; reveal(s); }
        } else if (s.phase === 'reveal' && age >= REVEAL) onward(s);
    }
    function step(s, dt) {
        for (let left = Math.min(dt, 5); left > 1e-9; left -= TICK) tick(s, Math.min(TICK, left));
    }

    // What screens are told. A choice is nobody else's business until its chest is opened.
    function view(s, me = null) {
        const opened = i => {
            const at = s.pairs.findIndex(pair => pair.includes(i));
            return at >= 0 && (at < s.spot || (at === s.spot && (s.phase === 'reveal' || s.phase === 'over')));
        };
        const shown = s.phase === 'reveal' || s.phase === 'over';
        return {
            time: s.time, since: s.since, phase: s.phase, round: s.round, rounds: s.rounds, chest: s.chest,
            pairs: s.pairs.map(p => p.slice()), spot: s.spot,
            blessed: shown && !!s.history[s.history.length - 1]?.blessed,
            players: s.players.map((p, i) => {
                const own = p.id === me;
                return {
                    id: p.id, name: p.name, seat: p.seat, face: p.face, bot: p.bot, away: p.away,
                    score: p.score, gain: shown ? p.gain : 0, shared: p.shared, snatched: p.snatched, fibs: p.fibs, suckered: p.suckered, guessed: p.guessed,
                    promised: p.promised, chosen: p.choice !== null,
                    choice: opened(i) || own ? p.choice : null, did: opened(i) ? p.did : null,
                    betted: p.bet !== null, bet: shown || own ? p.bet : null, betRight: shown ? p.betRight : null,
                    // what my own past holds about each opponent, for my phone alone
                    history: own ? { ...p.against } : null,
                    style: s.phase === 'over' && p.style ? STYLES[p.style].name : null
                };
            })
        };
    }

    // what happened to one opened chest, and who the story is about: { kind, names }
    function outcome(pair) {
        const [a, b] = pair;
        const tell = (kind, who) => ({ kind, names: [who.name, (who === a ? b : a).name] });
        for (const p of pair) if (p.promised && p.choice === 'snatch') return tell('fib', p);
        if (a.did === 'share' && b.did === 'share') return tell('trust', a);
        if (a.did === 'snatch' && b.did === 'snatch') return tell('boom', a);
        return tell('betrayal', a.did === 'snatch' ? a : b);
    }

    // ── what gets said ──────────────────────────────────────────────────────
    // {a} is whoever it is about, {b} the other one
    const BANK = {
        trust: ['{a} and {b} shared. Somebody fetch a tissue.', 'Honour among critters! Well done, {a} and {b}.', '{a} trusted {b}. And got away with it.', 'A lovely, profitable truce.', '{a} and {b} are now best friends. For one round.'],
        betrayal: ['{a} took the lot. Sorry, {b}.', '{b} believed in friendship. {a} believed in gold.', '{a} has no regrets and all the money.', 'Cold, {a}. Very cold.', '{b} will remember that, {a}.', '{a} didn’t even blink.'],
        fib: ['{a} PROMISED. {a} lied.', 'Cross my heart, said {a}, while picking {b}’s pocket.', 'The fibbing on {a} is breathtaking.', '{b}, never believe {a} again.', '{a}’s trousers are visibly on fire.'],
        boom: ['{a} and {b} both grabbed. Boom went the gold.', 'Greed meets greed. Smoke all round.', '{a} and {b} deserve each other.', 'Nobody trusted anybody, and the chest noticed.'],
        winner: ['{a} leaves with the gold, and fewer friends.', '{a} is rich. Do not lend {a} anything.', 'All hail {a}, master of the straight face.', '{a} wins. Count your spoons.'],
        saint: ['{a} never snatched once, and still won!', 'Nice critters finish first: {a} did.'],
        spoon: ['{a} takes the spoon. It was probably stolen.', '{a} trusted too much, or far too little.', 'A wooden spoon for {a}. Share it, if you like.', '{a} has learned a great deal and earned very little.'],
        level: ['A tie! Nobody out-sneaked anybody.', 'Dead level. Suspiciously fair.']
    };
    function pick(bank, names, recent = [], rand = Math.random) {
        const ids = BANK[bank].map((_, i) => bank + ':' + i);
        let fresh = ids.filter(id => !recent.includes(id));
        if (!fresh.length) {
            const oldest = Math.min(...ids.map(id => recent.lastIndexOf(id)));
            fresh = ids.filter(id => recent.lastIndexOf(id) === oldest);
        }
        const id = fresh[Math.floor(rand() * fresh.length)];
        return { line: BANK[bank][id.split(':')[1]].replace(/\{a\}/g, names[0] || '').replace(/\{b\}/g, names[1] || ''), recent: [...recent, id].slice(-60) };
    }

    return { MAX, ROUNDS, PAY, BROKE, RIGHT, BLESSING, SAT_OUT, CHESTS, GUESSES, STYLES, BANK, READY, CHOOSE, BET, REVEAL, pairsFor, create, choose, promise, bet, step, view, outcome, pick };
})();
