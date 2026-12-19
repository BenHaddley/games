// The highlights a big screen shows after a round. It watches what the screen draws,
// spots the moments worth seeing again, and keeps a couple of seconds of play around
// each. Pure bookkeeping: no drawing, no clocks of its own (time is each game's).
const BBReel = (() => {
    const BEFORE = 1.5, AFTER = .8;      // seconds of play either side of a moment
    const EVERY = 1 / 31;                // frames kept, per second of play
    const MOMENTS = 3;                   // highlights ahead of the winning finish
    const RANK = { out: 5, lastChance: 4, miss: 3, double: 2.5, zigzag: 1.5 };

    function momentIn(prev, game) {
        if (game.chances < prev.chances) return game.phase === 'over' ? 'out' : 'miss';
        if (game.saved > prev.saved && prev.chances === 1) return 'lastChance';
        const bounces = game.effects.filter(e => e.kind === 'bounce' && game.time - e.at < .25);
        if (bounces.length > 1 && bounces.some(e => e.at > prev.time)) return 'double';
        if (game.zigzag && game.saved > prev.saved) return 'zigzag';
        return null;
    }

    function create() {
        const tracks = new Map();        // id -> { frames, open: [moments still being filmed] }
        const moments = new Map();       // id + kind -> { id, kind, at, frames }

        const cut = (track, at) => track.frames.filter(f => f.time >= at - BEFORE && f.time <= at + AFTER);
        const film = (id, track, moment) => moments.set(id + ':' + moment.kind, { id, ...moment, frames: cut(track, moment.at) });

        // Call with what is on screen, as often as you like.
        function note(id, game) {
            let track = tracks.get(id);
            if (!track) tracks.set(id, track = { frames: [], open: [] });
            const prev = track.frames[track.frames.length - 1];
            if (prev && game.time < prev.time + EVERY && game.phase === prev.phase) return;
            const kind = prev && momentIn(prev, game);
            if (kind && !track.open.some(m => m.kind === kind)) track.open.push({ kind, at: game.time });
            track.frames.push(BouncingBabies.clone(game));
            track.open = track.open.filter(moment => {
                if (game.time < moment.at + AFTER) return true;
                film(id, track, moment);
                return false;
            });
            // keep just enough behind us to cut from
            const oldest = game.time - BEFORE - AFTER;
            while (track.frames[0].time < oldest) track.frames.shift();
        }

        // The best few, one per player before anybody gets a second, in the order they happened.
        function pick(winner) {
            for (const [id, track] of tracks) for (const moment of track.open) film(id, track, moment);
            const ranked = [...moments.values()].sort((a, b) => RANK[b.kind] - RANK[a.kind] || b.at - a.at);
            const chosen = [];
            const shown = new Set(winner ? [winner] : []);   // the winner has the finish to come
            const clear = m => !chosen.some(c => c.id === m.id && Math.abs(c.at - m.at) < BEFORE + AFTER);
            for (const moment of ranked) {
                if (chosen.length >= MOMENTS) break;
                if (shown.has(moment.id)) continue;
                shown.add(moment.id);
                chosen.push(moment);
            }
            for (const moment of ranked) {
                if (chosen.length >= MOMENTS) break;
                if (!chosen.includes(moment) && clear(moment)) chosen.push(moment);
            }
            return chosen.sort((a, b) => a.at - b.at);
        }

        // How many clips there will be, asked the instant a round ends.
        const count = winner => pick(winner).length + (winner && tracks.has(winner) ? 1 : 0);

        function clips(winner) {
            const list = pick(winner);
            const track = winner && tracks.get(winner);
            if (track) {
                const end = track.frames[track.frames.length - 1].time;
                list.push({ id: winner, kind: 'finish', at: end, frames: cut(track, end - AFTER) });
            }
            return list;
        }

        return { note, count, clips };
    }

    // the frame to show `seconds` into a clip (it rests on the last one)
    function frameAt(clip, seconds) {
        const want = clip.frames[0].time + seconds;
        let found = clip.frames[0];
        for (const frame of clip.frames) {
            if (frame.time > want) break;
            found = frame;
        }
        return found;
    }

    const TITLES = {
        out: name => name + ' IS OUT!',
        lastChance: name => name + ': LAST CHANCE!',
        miss: name => name + ' DROPS ONE!',
        double: name => name + ': DOUBLE BOUNCE!',
        zigzag: name => name + ' BEATS THE ZIG-ZAG',
        finish: name => name + ' WINS IT!'
    };

    // What the commentator says over each clip. Short enough to say while it plays.
    const LINES = {
        out: [
            n => 'Goodnight, ' + n + '. Sleep it off.',
            n => n + ' has left the building. Sensibly.',
            n => n + ' is out! The babies are fine. The pride, less so.',
            n => 'That is five. ' + n + ' is off for a cup of tea.',
            n => n + ' bows out. Brave. Brief. Very bouncy.'
        ],
        miss: [
            n => 'That one bounced off ' + n + '’s pride.',
            n => n + ' waved at it as it went past.',
            n => 'Plop. Sorry, what was ' + n + ' doing?',
            n => 'Oh, butterfingers! ' + n + ' has dropped one.',
            n => 'Splat! That baby will be writing to ' + n + '.',
            n => n + ' was looking the other way!',
            n => 'Soft landing, stern face. Not your best, ' + n + '.'
        ],
        hanging: [                       // a miss that leaves one chance
            n => n + ' is down to the last chance!',
            n => 'One more slip and ' + n + ' is going home.'
        ],
        lastChance: [
            n => 'Saved! ' + n + ' can breathe again.',
            n => 'By a toenail! ' + n + ' survives.',
            n => 'Last chance, and ' + n + ' gets it!',
            n => 'Heart in mouth stuff from ' + n + '!',
            n => n + ' will not go quietly!'
        ],
        double: [
            n => 'A double! ' + n + ' wants that on a T-shirt.',
            n => 'Two for one at ' + n + '’s net today.',
            n => 'Two at once! Now ' + n + ' is just showing off.',
            n => 'Buy one, bounce one free, says ' + n + '.',
            n => 'Boing boing! Greedy work from ' + n + '.'
        ],
        zigzag: [
            n => n + ' zigged. ' + n + ' zagged. Magnificent.',
            n => 'Left, right, left! ' + n + ' is dancing out there.',
            n => n + ' eats zig-zags for breakfast.',
            n => 'Look at the feet on ' + n + '!'
        ],
        flawless: [n => 'Not one dropped! ' + n + ' is frankly ridiculous.'],
        squeak: [n => n + ' wins it by the skin of a nappy!'],
        finish: [
            n => n + ' closes the doors and takes a bow.',
            n => 'Sirens on! ' + n + ' has done it.',
            n => n + ' brings them all home!',
            n => 'Ambulance full! The kettle is on for ' + n + '.',
            n => 'And that, my friends, is how ' + n + ' does it.'
        ]
    };
    function mood(clip) {
        const last = clip.frames[clip.frames.length - 1];
        if (clip.kind === 'miss' && last.chances === 1) return 'hanging';
        if (clip.kind === 'finish' && last.chances === 5) return 'flawless';
        if (clip.kind === 'finish' && last.chances === 1) return 'squeak';
        return clip.kind;
    }
    // One { title, line } per clip. `seed` (the round) varies the wording from game to
    // game; no line is used twice in one reel while there is another to use.
    function script(clips, nameOf, seed = 0) {
        const used = new Set();
        return clips.map((clip, i) => {
            const name = nameOf(clip.id), bank = mood(clip), lines = LINES[bank];
            let pick = (seed * 7 + i * 3) % lines.length;
            for (let tries = 0; tries < lines.length && used.has(bank + pick); tries++) pick = (pick + 1) % lines.length;
            used.add(bank + pick);
            return { title: TITLES[clip.kind](name.toUpperCase()), line: lines[pick](name) };
        });
    }

    // ── which finishes a round gets ─────────────────────────────────────────
    // Worked out from the score rows alone, so every screen agrees.
    const played = rows => rows.filter(row => row.status !== 'forfeit');
    // Who is first: the fastest to clear wave 5, or else the most saved. More than
    // one is a dead heat; none means nobody saved anything (or a lone player lost).
    function leaders(rows) {
        const live = played(rows);
        const won = live.filter(row => row.status === 'won');
        if (won.length) {
            const best = Math.min(...won.map(row => row.time));
            return won.filter(row => row.time - best < .001);
        }
        const top = Math.max(0, ...live.map(row => row.saved));
        return top > 0 && live.length > 1 ? live.filter(row => row.saved === top) : [];
    }
    // the one player who cleared wave 5 ahead of everybody, if there is one
    function champion(rows) {
        const first = leaders(rows);
        return first.length === 1 && first[0].status === 'won' ? first[0].id : null;
    }
    // level on the board: the same score, and if they cleared wave 5 the same time
    const level = (x, y) => Boolean(x && y) && x.saved === y.saved && (x.status === 'won') === (y.status === 'won')
        && (x.status !== 'won' || Math.abs(x.time - y.time) < .001);
    // Who is last, and so takes the wooden spoon. Nobody does if everyone is level.
    function lasts(rows) {
        const live = played(rows);
        if (live.length < 2) return [];
        const worse = (a, b) => (a.status === 'won') - (b.status === 'won') || a.saved - b.saved || b.time - a.time;
        const bottom = [...live].sort(worse)[0];
        const all = live.filter(row => level(row, bottom));
        // (all on nothing is no tie to celebrate: that is spoons all round)
        return all.length < live.length || bottom.saved === 0 ? all : [];
    }
    const listed = list => list.length === 2 ? list[0].name + ' & ' + list[1].name : list.length + ' PLAYERS';
    // The scenes to play, in order. `mine` is this screen's own player, if it has one.
    function finishes(rows, mine) {
        const upper = rows.map(row => ({ ...row, name: String(row.name || '').toUpperCase() }));
        const first = leaders(upper);
        const none = played(upper).filter(row => row.saved === 0);
        const scenes = [];
        if (first.length > 1) {
            scenes.push({
                kind: 'deadheat', ms: 5500, title: 'DEAD HEAT!',
                sub: listed(first) + ': ' + first[0].saved + ' EACH',
                players: first.map(row => ({ name: row.name, saved: row.saved })),
                say: 'A dead heat! Nothing between them.'
            });
        } else if (first[0]?.status === 'won') {
            const own = first[0].id === mine;
            scenes.push({
                kind: 'sendoff', ms: 6000, title: own ? 'EVERYONE SAVED!' : first[0].name + ' SAVED EVERYONE!',
                sub: first[0].saved + ' BABIES RESCUED',
                say: (own ? 'Everyone is saved!' : first[0].name + ' saved everyone!')
            });
        } else if (first.length === 1) {
            const own = first[0].id === mine;
            scenes.push({
                kind: 'points', ms: 5500, title: own ? 'YOU WIN!' : first[0].name + ' WINS!',
                sub: 'ON POINTS: ' + first[0].saved + ' RESCUED',
                say: (own ? 'You win' : first[0].name + ' wins') + ' on points.'
            });
        } else if (played(upper).length === 1 && played(upper)[0].saved > 0) {
            const lone = played(upper)[0];
            scenes.push({
                kind: 'lost', ms: 5000, title: 'RESCUE OVER', sub: lone.saved + ' RESCUED · WAVE ' + lone.wave,
                say: 'Rescue over.'
            });
        }
        if (none.length) {
            const own = none.length === 1 && none[0].id === mine;
            const who = own ? 'YOU' : none.length === 1 ? none[0].name : listed(none);
            scenes.push({
                kind: 'nobody', ms: 5500, title: who + ' SAVED NOBODY!', sub: 'THE BABIES MADE THEIR OWN WAY',
                say: (own ? 'You' : who.toLowerCase()) + ' saved nobody. The babies are walking.'
            });
        }
        const last = lasts(upper);
        if (last.length) {
            const scene = none.length ? scenes[scenes.length - 1] : null;
            const own = last.length === 1 && last[0].id === mine;
            if (scene) {                       // saved nobody and came last: one scene does both
                scene.spoon = true;
                scene.sub = last.length === 1 ? 'AND THE WOODEN SPOON' : 'AND A WOODEN SPOON EACH';
                scene.say += ' Wooden spoon.';
            } else {
                const who = own ? 'YOU' : last.length === 1 ? last[0].name : listed(last);
                scenes.push({
                    kind: 'spoon', ms: 5000, title: 'WOODEN SPOON!', spoon: true,
                    sub: own ? 'IT IS ALL YOURS' : 'AWARDED TO ' + who,
                    say: 'And the wooden spoon goes to ' + (own ? 'you' : who.toLowerCase()) + '!'
                });
            }
        }
        return scenes;
    }

    return { create, frameAt, script, level, lasts, leaders, champion, finishes, TITLES, CLIP: BEFORE + AFTER, SHOW: 3.4 };
})();
