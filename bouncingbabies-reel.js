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

    return { create, frameAt, TITLES, CLIP: BEFORE + AFTER };
})();
