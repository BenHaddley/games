// The finale's joke book. The device running the round picks a line for each scene (and a
// visual gag), remembers what it used lately, and sends the words to every screen - so the
// room laughs at the same thing. Pure: the caller supplies the memory and the dice.
//
// Tokens: {name} the player concerned · {names} several of them · {babies} their score
// ("1 baby" / "7 babies") · {other} the player just behind.
const BBJokes = (() => {
    const BANK = {
        // ── somebody cleared wave 5 ─────────────────────────────────────────
        'sendoff.any': [
            'The ambulance driver asks {name} for an autograph.',
            '{name} has saved {babies} and one firefighter’s job.',
            'Cancel the fire engine. {name} has it covered.',
            '{name} rescues the lot and still looks unbothered.',
            '{name} saved the day, the babies and possibly the building.',
            'Ambulance full! {name} is taking no further babies.',
            'The mayor wishes to shake {name}’s hand. Wash it first.',
            '{name}: catches babies, drops nothing but hints.',
            'Somewhere, a very relieved stork is applauding {name}.',
            '{name} will now be impossible to live with.',
            'Give {name} a medal. Or a nap. Probably the nap.',
            'The babies have voted. {name} may babysit on Friday.',
            '{name} did it! The insurance company is also thrilled.',
            'Chief Pepper is crying. He says it is smoke. It is not.',
            '{name} has been promoted to Head of Bouncing.',
            'That is how it is done. {name} will not say otherwise.',
            '{name} saved {babies}. The babies expect snacks.',
            'A statue of {name} is planned. A small one.'
        ],
        'sendoff.flawless': [
            '{name} did not drop so much as a hint.',
            'Somebody check {name}’s thumbs for jet engines.',
            'Not one dropped! {name} is frankly showing off.',
            'Zero bumps, zero tears. {name} is some kind of wizard.',
            'A perfect round. {name} has clearly done this before.',
            '{name} missed nothing. Check their pockets for a robot.',
            'Flawless! The babies are asking to go again with {name}.',
            'Five chances in, five chances out. {name} wasted nothing.',
            'Perfection. {name} may now be smug until Tuesday.',
            '{name} was so smooth the babies slept through it.'
        ],
        'sendoff.squeak': [
            '{name} wins it by the skin of a nappy!',
            'One chance left! {name}’s heart is still on wave five.',
            '{name} did that the exciting way. Never do that again.',
            'Held together with tape and hope. Well done, {name}.',
            '{name} saved the day, after dropping most of the morning.',
            'Scrappy? Yes. Winning? Also yes. Take a bow, {name}.',
            'The last chance survived. {name}’s nerves did not.',
            '{name} likes to keep the paramedics interested.'
        ],
        'sendoff.landslide': [
            '{name} won by so much the others are still on their way.',
            'A landslide! {name} could have stopped for lunch.',
            '{name} was playing a different game. A better one.',
            'The rest of you: {name} would like a word. It is "slow".',
            'Daylight second. Then more daylight. Then everyone else.',
            '{name} finished, had a cup of tea, and waved.',
            'That was not a race, that was {name} and some spectators.',
            '{other} is second, in the way the moon is second brightest.'
        ],
        'sendoff.photo': [
            '{name} pips {other}! By roughly one baby’s nose.',
            '{other} was right there. {name} was slightly more there.',
            'So close! {other} is already demanding a replay.',
            '{name} wins. {other} says the net was slippery.',
            'A whisker in it. {name} takes it, {other} takes it badly.',
            '{other}, so near, so bouncy. {name}, so smug.'
        ],
        'sendoff.solo': [
            'All on your own, and every baby accounted for. Lovely.',
            'Nobody to beat, and you beat them beautifully.',
            'A one-firefighter army. The babies salute you.',
            'You won! Second place was also available and empty.',
            'Solo and spotless. Tell someone. Anyone.',
            'The crew of one would like a raise.',
            'Champion of this room, this sofa and this afternoon.',
            'No witnesses? The babies saw. They will remember.'
        ],
        // ── nobody cleared wave 5, but somebody is ahead ────────────────────
        'points.any': [
            '{name} wins! The trophy is slightly singed.',
            'By the power of arithmetic, {name} takes it.',
            'Nobody finished, but {name} finished less unfinished.',
            '{name} wins on points. The building wins on flames.',
            'A victory for {name}, if we do not look too closely.',
            '{name} is the best of a smoky bunch.',
            'Wave five remains undefeated. So, nearly, does {name}.',
            '{name} saved the most. The bar was on the floor.',
            'First place! {name} may collect it from the ashes.',
            'Chief Pepper calls it a win. He is being very kind.',
            '{name} rescued {babies} and then had a little lie down.',
            'Not a clean sweep, more a hopeful dab. Well done, {name}.'
        ],
        'points.landslide': [
            '{name} saved more than the rest had time to drop.',
            'A clear winner! {name} by a pramload.',
            '{name} carried this rescue. Literally, in an ambulance.',
            'The others helped, in the sense of being nearby.'
        ],
        'points.close': [
            '{name} edges it. {other} will bring this up at dinner.',
            'One or two babies in it! {other} wants them recounted.',
            '{name} just ahead of {other}. Friendships are wobbling.',
            '{other} so nearly had it. {name} so barely did.'
        ],
        // ── level at the top ────────────────────────────────────────────────
        'deadheat.two': [
            '{names}: a coin toss was tried. It landed on its edge.',
            '{names} finish level. Recount! Same. Recount! Same.',
            '{names}: separated by absolutely nothing.',
            'A tie! {names} must now share one very small trophy.',
            '{names} are level. Arm wrestling is permitted.',
            'Identical scores. Have {names} been copying?',
            'Nothing between {names}. Not even a nappy.',
            '{names} finish together. How romantic.',
            'The judges have looked twice. Still {names}.',
            '{names} tie! Somebody has to do the washing up. Both.',
            'Twins! {names}, born to bounce.',
            'Rock, paper, scissors. {names}, go.'
        ],
        'deadheat.many': [
            '{names}: a traffic jam at the top.',
            'Everybody wants to win and several of you have.',
            'A pile-up of champions: {names}.',
            '{names} all level. The podium cannot take the weight.',
            'This is less a result than a group hug: {names}.',
            'Too many winners. Chief Pepper is out of biscuits.'
        ],
        'deadheat.all': [
            'Everyone is level. Science cannot explain this.',
            'All equal! What a beautiful, pointless afternoon.',
            'A perfect tie all round. Nobody gets to gloat.',
            'Level pegging from end to end. Play again, immediately.',
            'You all did exactly as well as each other. Suspicious.',
            'No winner, no loser, no spoon. Peace at last.'
        ],
        'deadheat.won': [
            '{names} crossed the line in the very same instant!',
            'The same time, to the tenth! {names}, this is spooky.',
            'Both finished together. Did {names} share a brain?',
            '{names}: two ambulances, one parking space.'
        ],
        // ── somebody saved nobody ───────────────────────────────────────────
        'nobody.one': [
            '{name} let gravity have this one. All of them.',
            '{name} is now legally a spectator.',
            '{name} saved nobody. The babies took the stairs.',
            '{name} was last seen facing the wrong way.',
            'A moment of silence for {name}’s reflexes.',
            '{name} held the net. Near the babies. Ish.',
            '{name} has been offered a desk job.',
            'Not one! {name} is a pacifist when it comes to catching.',
            '{name} scored nothing, but with real conviction.',
            'The babies would like {name}’s name and badge number.',
            '{name} thought this was the ambulance-watching game.',
            'Zero. A lovely round number, {name}.',
            '{name} is still waiting for the tutorial.',
            'Was {name} making a sandwich? Be honest.',
            '{name}’s net has never looked so clean.'
        ],
        'nobody.some': [
            '{names} saved nobody between them. Teamwork.',
            'A combined total of nought from {names}. Remarkable.',
            '{names} formed a support group: Catchers Anonymous.',
            '{names} were very busy not catching anything.',
            '{names}: the babies have filed a joint complaint.',
            'Were {names} even looking? The babies were.'
        ],
        'nobody.all': [
            'The ambulance drove off empty and slightly offended.',
            'Zero all round. The babies are taking over the brigade.',
            'Nobody saved anybody. The fire is as surprised as we are.',
            'A clean sweep of zeros. Historic.',
            'The babies rescued themselves and would like your jobs.',
            'Chief Pepper has gone very quiet.',
            'Not a single catch in the whole brigade. Magnificent.',
            'On the bright side, the net is as good as new.',
            'Everyone lost equally. That is called fairness.',
            'Shall we call that a practice? Let us call it a practice.'
        ],
        'nobody.solo': [
            'No babies, no witnesses. It never happened.',
            'You saved nobody, but you did it all by yourself.',
            'The net goes left AND right. Just so you know.',
            'The babies are fine. Your reputation is resting.',
            'A bold strategy: let them walk. They walked.',
            'Zero! The only way is up. Or sideways. Try sideways.',
            'Even the ambulance looked embarrassed.',
            'You may want to sit the next fire out.'
        ],
        // ── a lone player, out with something to show for it ────────────────
        'lost.early': [
            'Wave one or two. The fire has barely noticed you.',
            '{babies}! It is a start. A very short start.',
            'Chief Pepper suggests warming up your thumbs.',
            'The babies were only just getting going.',
            'A brisk career. Short, but brisk.',
            'You will be remembered, briefly.',
            'The tea has not even brewed yet.',
            'That was the trailer. Now try the film.'
        ],
        'lost.middle': [
            '{babies} saved! Their parents send a lukewarm thank you.',
            'Halfway up the ladder and then, well, gravity.',
            'Respectable. Not heroic. Respectable.',
            'You were doing so well until you were not.',
            'The zig-zag has claimed another one.',
            '{babies}: enough for a very small football team.',
            'Chief Pepper has seen worse. Not today, but he has.',
            'Good effort. The fire was simply more committed.'
        ],
        'lost.late': [
            'So close you could smell the biscuits.',
            'Wave five! And then a moment of personal reflection.',
            '{babies} saved, and heartbreak at the very end.',
            'The finale got you. It gets a lot of people.',
            'One more go. You know you want to.',
            'Nearly a legend. Currently an anecdote.',
            'The ambulance was holding the door for you.',
            'That close! Somebody pause the fire next time.'
        ],
        // ── the wooden spoon ────────────────────────────────────────────────
        'spoon.one': [
            '{name}, please collect your spoon from the lost property.',
            'Ladies and gentlemen: {name}, patron saint of spoons.',
            'The spoon chose {name}. It knew.',
            '{name} takes the spoon. Stir something with pride.',
            'Last but not least. Actually, also least. Sorry, {name}.',
            '{name}, your spoon. It does not catch babies either.',
            'The spoon goes to {name}, who earned it fair and square.',
            '{name} brings up the rear with tremendous dignity.',
            'Somebody had to hold everyone else up. Thank you, {name}.',
            '{name} will treasure this spoon forever, or bin it.',
            'Hand-carved disappointment, presented to {name}.',
            '{name} was not last. Everyone else was just earlier.',
            'The soup is ready and {name} has brought the spoon.',
            '{name}: {babies} saved and one item of cutlery won.',
            'A spoon for {name}. Forks are for second-last.'
        ],
        'spoon.joint': [
            '{names}: a matching pair, like cheap cutlery.',
            'One spoon, several owners. Rota for {names} to follow.',
            'Joint last! {names} may share the spoon. Take turns.',
            '{names} came last together. That is friendship.',
            'Two bottoms, one spoon: {names}.',
            '{names} tied for last. A rare and precious achievement.',
            'We have run short of spoons. {names}, you will share.',
            '{names}: united at the back.',
            'Nobody could separate {names}, and nobody wanted to.',
            'A spoon each for {names}. It is practically a set.'
        ],
        'spoon.close': [
            '{name} misses second-last by a whisker of a baby.',
            'One more catch and someone else had this spoon, {name}.',
            'So near to not being last, {name}. So near.',
            '{name} lost the race to not lose.',
            '{other} escaped the spoon by almost nothing.',
            '{name} will be replaying that one miss all night.'
        ],
        'spoon.miles': [
            '{name} is not so much last as in another postcode.',
            'The spoon was decided quite early on, {name}.',
            '{name} took the scenic route. All of it.',
            'We sent a search party for {name}’s score.',
            '{name} was last by a margin usually reserved for snails.',
            'Daylight, fog, more daylight, and then {name}.'
        ]
    };

    // headlines that have no name in them, so they can change too
    const TITLES = {
        deadheat: ['DEAD HEAT!', 'NECK AND NECK!', 'PHOTO FINISH!', 'SNAP!', 'IT’S A TIE!', 'SHARE NICELY!'],
        spoon: ['WOODEN SPOON!', 'SPOON ALERT!', 'CUTLERY CEREMONY!', 'BEHOLD, THE SPOON!', 'SPOONED!'],
        lost: ['RESCUE OVER', 'THAT’S YOUR LOT', 'DOWN TOOLS!', 'TEA BREAK!', 'OH, WELL!']
    };

    // things that can wander through a finish
    const GAGS = ['stowaway', 'dog', 'stork', 'pizza', 'cat', 'ducks', 'raspberry'];

    const played = rows => rows.filter(row => row.status !== 'forfeit');
    const rank = (a, b) => (b.status === 'won') - (a.status === 'won')
        || (a.status === 'won' && b.status === 'won' ? a.time - b.time : b.saved - a.saved);
    const list = names => names.length < 2 ? names[0] || ''
        : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];

    // Which banks suit a scene, and who it is about. The more particular banks come first.
    function situation(scene, rows) {
        const live = played(rows).slice().sort(rank);
        const first = live[0], second = live[1], last = live[live.length - 1];
        const lasts = live.filter(row => last && rank(row, last) === 0);
        const banks = [], who = { subject: first, names: [], other: second };
        if (scene === 'sendoff' || scene === 'points') {
            if (scene === 'sendoff') {
                if (live.length === 1) banks.push('sendoff.solo');
                if (first.chances === 5) banks.push('sendoff.flawless');
                if (first.chances === 1) banks.push('sendoff.squeak');
            }
            if (second) {
                const gap = first.saved - second.saved;
                if (second.saved <= first.saved / 2) banks.push(scene + '.landslide');
                else if (gap <= 3) banks.push(scene === 'sendoff' ? 'sendoff.photo' : 'points.close');
            }
            if (scene === 'points' || live.length > 1) banks.push(scene + '.any');
        } else if (scene === 'deadheat') {
            const level = live.filter(row => rank(row, first) === 0);
            who.names = level.map(row => row.name);
            if (first.status === 'won') banks.push('deadheat.won');
            if (level.length === live.length && live.length > 2) banks.push('deadheat.all');
            banks.push(level.length > 2 ? 'deadheat.many' : 'deadheat.two');
        } else if (scene === 'nobody') {
            const none = live.filter(row => row.saved === 0);
            who.subject = none[0];
            who.names = none.map(row => row.name);
            if (live.length === 1) banks.push('nobody.solo');
            else if (none.length === live.length) banks.push('nobody.all');
            else banks.push(none.length === 1 ? 'nobody.one' : 'nobody.some');
        } else if (scene === 'spoon') {
            who.subject = last;
            who.names = lasts.map(row => row.name);
            who.other = live[live.length - lasts.length - 1];
            if (lasts.length > 1) banks.push('spoon.joint');
            else {
                const gap = who.other ? who.other.saved - last.saved : 0;
                if (who.other && last.saved <= who.other.saved / 2 && gap >= 4) banks.push('spoon.miles');
                else if (gap > 0 && gap <= 2) banks.push('spoon.close');
                banks.push('spoon.one');
            }
        } else if (scene === 'lost') {
            banks.push(first.wave >= 5 ? 'lost.late' : first.wave >= 3 ? 'lost.middle' : 'lost.early');
        }
        return { banks, who };
    }

    const fill = (text, { subject, names, other }) => text
        .replace(/\{name\}/g, subject?.name || '')
        .replace(/\{names\}/g, list(names))
        .replace(/\{other\}/g, other?.name || '')
        .replace(/\{babies\}/g, subject?.saved === 1 ? '1 baby' : (subject?.saved ?? 0) + ' babies');

    // Draw one of `options` ({ id, weight }) that has not come up lately; if they all have,
    // the one longest unused.
    function draw(options, recent, rand) {
        let fresh = options.filter(option => !recent.includes(option.id));
        if (!fresh.length) {
            const oldest = Math.min(...options.map(option => recent.lastIndexOf(option.id)));
            fresh = options.filter(option => recent.lastIndexOf(option.id) === oldest);
        }
        let roll = rand() * fresh.reduce((sum, option) => sum + option.weight, 0);
        const chosen = fresh.find(option => (roll -= option.weight) < 0) || fresh[fresh.length - 1];
        recent.push(chosen.id);
        return chosen.id;
    }
    const KEEP = 120;   // how far back "lately" goes

    // For the scenes about to play: { lines: {scene: text}, titles: {scene: text}, gag }, and
    // the new memory to keep. A particular bank is three times as likely as the general one.
    function choose(scenes, rows, recent = [], rand = Math.random) {
        const memory = recent.slice();
        const lines = {}, titles = {};
        for (const scene of scenes) {
            const { banks, who } = situation(scene, rows);
            const options = banks.flatMap(bank => BANK[bank].map((_, i) => ({
                id: bank + ':' + i,
                weight: (bank.endsWith('.any') ? 1 : 3) / BANK[bank].length
            })));
            if (options.length) {
                const [bank, i] = draw(options, memory, rand).split(':');
                lines[scene] = fill(BANK[bank][i], who);
            }
            if (TITLES[scene]) {
                const id = draw(TITLES[scene].map((_, i) => ({ id: 'title.' + scene + ':' + i, weight: 1 })), memory, rand);
                titles[scene] = TITLES[scene][id.split(':')[1]];
            }
        }
        const gag = scenes.length
            ? draw(GAGS.map(name => ({ id: 'gag:' + name, weight: 1 })), memory, rand).slice(4) : null;
        return { lines, titles, gag, recent: memory.slice(-KEEP) };
    }

    // ── special awards, pinned under the scores ─────────────────────────────
    // Each is for something that happened; its name is picked from a few, by the round.
    const only = (rows, value, best) => {
        const top = best(...rows.map(value));
        const holders = rows.filter(row => value(row) === top);
        return holders.length === 1 ? holders[0] : null;
    };
    const out = rows => rows.filter(row => row.status === 'over');
    const AWARDS = [
        { icon: '🎯', names: ['Flawless', 'Not One Drop', 'Velcro Mittens'], why: 'never missed',
            who: rows => rows.find(row => row.chances === 5 && row.saved > 0) },
        { icon: '🫀', names: ['Nine Lives', 'Squeaky Bum Time', 'By a Nappy Pin'], why: 'survived on the last chance',
            who: rows => rows.find(row => row.chances === 1 && row.status !== 'over') },
        { icon: '🧤', names: ['Safe Hands', 'The Human Cushion', 'Baby Magnet'], why: 'fewest misses',
            who: rows => { const p = rows.length > 1 && only(rows, row => row.chances, Math.max); return p && p.chances > 2 && p.chances < 5 ? p : null; } },
        { icon: '🧈', names: ['Butterfingers', 'Slippery Mittens', 'Gravity’s Favourite'], why: 'most misses',
            who: rows => rows.length > 1 ? only(rows, row => row.chances, Math.min) : null },
        { icon: '🛁', names: ['Early Bath', 'Home Before Tea', 'First to the Biscuits'], why: 'first one out',
            who: rows => rows.length > 1 && out(rows).length ? only(out(rows), row => row.time, Math.min) : null },
        { icon: '🌀', names: ['Zig When You Should Zag', 'Dizzy', 'Lost in the Middle'], why: 'undone by the zig-zag',
            who: rows => out(rows).find(row => row.wave === 4) },
        { icon: '💔', names: ['So Close', 'Heartbreak Hotel', 'Almost Famous'], why: 'out in the very last wave',
            who: rows => out(rows).find(row => row.wave === 5) },
        { icon: '🐣', names: ['Warm-Up Act', 'Blink and Miss It', 'Short and Sweet'], why: 'never left wave 1',
            who: rows => out(rows).find(row => row.wave === 1 && row.saved > 0) }
    ];
    const MOST_AWARDS = 3;
    // Up to three, to different people where possible. Returns [{ icon, title, why, name }].
    function awards(rows, round = 0) {
        const live = played(rows);
        const earned = AWARDS.map((award, i) => ({ award, i, row: award.who(live) })).filter(a => a.row);
        const given = new Set(), picked = [];
        for (const fresh of [true, false]) {
            for (const entry of earned) {
                if (picked.length >= MOST_AWARDS || picked.includes(entry) || (fresh && given.has(entry.row.id))) continue;
                given.add(entry.row.id);
                picked.push(entry);
            }
        }
        return picked.map(({ award, i, row }) => ({
            icon: award.icon, title: award.names[(round + i) % award.names.length], why: award.why, name: row.name
        }));
    }

    return { BANK, TITLES, GAGS, situation, choose, awards };
})();
