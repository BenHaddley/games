// Kaboom Critters' joke book and its highlights. Pure: the caller supplies memory and dice, and
// the views to remember. The host picks each line and sends it, so the whole room hears the same.
//
// {a} is whoever the line is about, {b} the other one.
const KaboomFun = (() => {
    const BANK = {
        // the moment it goes off
        boom: [
            '{a} is now a limited edition: chargrilled.',
            'That was not confetti, {a}.',
            '{a} would like to speak to the manufacturer.',
            '{a} is now available in charcoal.', 'That is one crispy {a}.', '{a} did not see that coming. Nobody can see now.',
            'Eyebrows: gone. Dignity: also gone. Sorry, {a}.', '{a} held on for one tick too many.', 'Somebody fetch {a} a mirror. Actually, do not.',
            '{a} has been lightly toasted.', 'The bomb sends its love to {a}.', '{a} will smell of bonfire until Tuesday.',
            'A bold hairstyle choice from {a}.', '{a} took one for the team. The team did not ask.', 'Smoke signals from {a}. They say "ow".',
            '{a} is well done. Medium was an option.', 'That went straight to {a}’s feathers. Or fur. Or whatever.',
            '{a} and the bomb are having a moment.', 'Note to {a}: throwing it is allowed.', '{a} glows in the dark now.',
            'Pop goes the {a}.', '{a} has left a perfect outline on the floor.', 'The insurance people would like a word, {a}.'
        ],
        // it went off with nothing to lose
        cheap: [
            '{a} takes a free explosion. Lovely value.',
            '{a} got blown up for free. A bargain.', 'No points lost, only self-respect. Poor {a}.', '{a} exploded on an empty stomach.',
            '{a} only popped in to say boom.', 'All that noise, and {a} had nothing in their pockets.', '{a}: blown up, but financially secure.'
        ],
        // it cost a lot
        dear: [
            '{a} was rich for a whole second.', 'There goes {a}’s entire fortune, in confetti.', '{a} got greedy. The bomb got {a}.',
            'So many points. So briefly. Farewell, {a}’s savings.', '{a} should have cashed out. There is no cashing out.',
            'That is the sound of {a}’s points going up in smoke.'
        ],
        // thrown with barely a moment left
        escape: [
            '{a} left that bomb like it owed money.',
            'Phew from {a}. Oh dear from {b}.',
            '{a} got rid of it with a blink to spare.', '{a} has the reflexes of a startled cat.', '{a} posted it to {b} by express delivery.',
            'So close! {a} still has both eyebrows.', '{a} passed it to {b} like a hot custard.', '{b} will remember this, {a}.',
            '{a} escapes! {b} is filing a complaint.', 'Timing! {a} either has a gift or a very good guess.'
        ],
        // somebody held on and on
        brave: [
            'Somebody tell {a} it is not a trophy.',
            '{a} just stood there, grinning.', 'Nerves of steel, or has {a} dozed off?', '{a} treats the bomb like a pet.',
            'Look at {a}, milking it.', '{a} is counting points and not seconds.', 'Hold, hold, hold… says {a}, to nobody.',
            '{a} and that bomb are getting married.', 'Is {a} brave, or just bad with buttons?'
        ],
        // back and forth, fast
        rally: [
            'Nobody has ever wanted anything less.',
            'Ping! Pong! Nobody wants it.', 'A lovely rally between {a} and {b}.', '{a} and {b} are playing catch with doom.',
            'Return to sender, says {a}. No, says {b}.', 'That bomb has air miles now.', '{a}, {b}, {a}, {b}. Somebody will tire.'
        ],
        winner: [
            '{a} wins! The others are still picking soot out of their ears.',
            '{a} keeps every eyebrow and takes the crown.', '{a} wins! Suspiciously unsinged.', 'All hail {a}, lord of the fuse.',
            '{a} played with fire and billed it for points.', '{a} is the hottest thing here, and not on fire.', 'Victory for {a}. Smugness to follow.',
            '{a} wins and will be mentioning it at breakfast.', 'The bomb squad wants to hire {a}.', '{a} came, saw, and threw it at somebody else.',
            'A statue of {a}, holding a tiny bomb, is planned.'
        ],
        unsinged: [
            'Never blown up once! {a} is made of luck.', '{a} did not so much as warm a whisker.', 'Not a scorch mark on {a}. Check for cheating.',
            '{a} wins and still smells lovely.'
        ],
        spoon: [
            '{a}, the spoon is wooden. Please keep it that way.',
            '{a} takes the spoon, slightly charred.', 'A wooden spoon for {a}. Keep it away from flames.', '{a}: the bomb’s favourite.',
            '{a} came last, but with real warmth.', 'The spoon goes to {a}, who earned it loudly.', '{a} may stir their soot with this spoon.',
            'Last place, {a}. First in explosions, though.', '{a} is at the bottom, where the ash settles.', 'Somebody had to lose. {a} volunteered repeatedly.',
            'For services to fireworks: a spoon for {a}.'
        ],
        level: [
            'Nothing between you. Except a lot of smoke.',
            'Level pegging! Somebody light another one.', 'A tie. The bomb is very disappointed in you.', 'Dead level. Settle it with another fuse.',
            'All square. Nobody gets to gloat, which is a shame.'
        ]
    };

    const KEEP = 100;
    // One line from a bank, avoiding the recent ones: { line, recent }.
    function pick(bank, names, recent = [], rand = Math.random) {
        const ids = BANK[bank].map((_, i) => bank + ':' + i);
        let fresh = ids.filter(id => !recent.includes(id));
        if (!fresh.length) {
            const oldest = Math.min(...ids.map(id => recent.lastIndexOf(id)));
            fresh = ids.filter(id => recent.lastIndexOf(id) === oldest);
        }
        const id = fresh[Math.floor(rand() * fresh.length)];
        const line = BANK[bank][id.split(':')[1]].replace(/\{a\}/g, names[0] || '').replace(/\{b\}/g, names[1] || '');
        return { line, recent: [...recent, id].slice(-KEEP) };
    }

    // ── highlights ──────────────────────────────────────────────────────────
    const BEFORE = 1.8, AFTER = 1.2;
    const RANK = { escape: 5, boom: 4, brave: 3, rally: 2 };
    const TITLES = { escape: 'CLOSE SHAVE!', boom: 'KABOOM!', brave: 'NERVES OF STEEL', rally: 'HOT POTATO!' };

    // Feed it every view a screen is sent; ask for the clips when the game is over.
    function createReel() {
        const frames = [], moments = [];
        let prev = null, throws = [], braved = false;
        const note_ = (kind, at, who) => moments.push({ kind, at, who });
        function note(view) {
            if (prev && view.time <= prev.time && view.phase === prev.phase) return;
            frames.push(view);
            const name = i => view.players[i]?.name;
            if (view.flight && !prev?.flight) {
                throws.push({ from: view.flight.from, to: view.flight.to, at: view.time });
                const last = throws.slice(-3);
                if (last.length === 3 && view.time - last[0].at < 2.8) {
                    note_('rally', view.time, [name(view.flight.from), name(view.flight.to)]);
                    throws = [];
                }
            }
            if (view.phase === 'live' && !view.flight && view.held >= 4.5 && !braved) {
                braved = true;
                note_('brave', view.time, [name(view.holder)]);
            }
            if (view.flight || view.phase !== 'live') braved = false;
            if (view.phase === 'boom' && prev?.phase !== 'boom') {
                const last = throws[throws.length - 1];
                if (last && view.time - last.at < 1.3 && last.to === view.boomed) note_('escape', view.time, [name(last.from), name(last.to)]);
                else note_('boom', view.time, [name(view.boomed)]);
                throws = [];
            }
            prev = view;
        }
        // Up to `most`, the best first by kind, never two that overlap, shown in the order they happened.
        function clips(most = 4) {
            const chosen = [], seen = new Map();
            const ranked = moments.slice().sort((a, b) => RANK[b.kind] - RANK[a.kind] || b.at - a.at);
            for (const fresh of [true, false]) {
                for (const m of ranked) {
                    if (chosen.length >= most) break;
                    if (chosen.some(c => Math.abs(c.at - m.at) < BEFORE + AFTER) || (fresh && seen.has(m.kind))) continue;
                    seen.set(m.kind, true);
                    chosen.push(m);
                }
            }
            return chosen.sort((a, b) => a.at - b.at)
                .map(m => ({ ...m, frames: frames.filter(f => f.time >= m.at - BEFORE && f.time <= m.at + AFTER) }))
                .filter(m => m.frames.length);
        }
        return { note, clips };
    }
    // the view to show `seconds` into a clip
    function frameAt(clip, seconds) {
        const want = clip.frames[0].time + seconds;
        let found = clip.frames[0];
        for (const frame of clip.frames) {
            if (frame.time > want) break;
            found = frame;
        }
        return found;
    }

    return { BANK, TITLES, pick, createReel, frameAt, CLIP: BEFORE + AFTER, SHOW: 3.8 };
})();
