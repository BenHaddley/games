// Bouncing Babies.
// Each pilot's device owns and steps its own BouncingBabies sim, so taps never wait
// on the network. The host keeps the roster and the seed and is told what happened:
//  • only a phone's own reports can finish or fail its rescue;
//  • big screens REPLAY each phone a moment late (bouncingbabies-mirror.js), never guess;
//  • the fastest RACE time wins, not whichever report arrives first.
//
(() => {
    const $ = id => document.getElementById(id);
    const { WIDTH, HEIGHT, NET, POSITIONS } = BouncingBabies;
    const localCtx = $('field').getContext('2d');
    const renderBoards = RetroRooms.makeBoards($('boards'), WIDTH, HEIGHT, pilot => (pilot.logo ? pilot.logo + ' ' : '') + pilot.name);
    const pads = [...$('pad').querySelectorAll('button')];
    const magenta = '#ff55ef';
    const cyan = '#55f5ff';
    const white = '#fff8ff';
    const draw = BBArt.draw;   // all the pictures live in bouncingbabies-art.js
    let solo = false;
    let entries = [];
    let phase = 'menu';
    let view = { phase: 'menu' };
    let top = 0;
    let sound = true;
    let musicPref = null;    // 'on' / 'off' once chosen; until then phones stay quiet, everything else plays
    let musicShown = null;
    let voiceOn = true;      // spoken commentary for the device that drives the game
    let spokenOver = false;
    let spokenSeq = 0;       // last comment the captain's device spoke
    let captainWave = 0;     // host-side: the captain's current wave, for wave calls
    let soloWave = 0;        // solo: this device's current wave
    let comment = null;      // host-side: the latest room commentary line
    let commentSeq = 0;
    let previousFrame = 0;
    let frameWall = 0;
    let round = 0;
    let raceSeed = 0;          // shared difficulty seed for the round (each phone sims it locally)
    let localRound = -1;       // last race round this phone adopted
    let localPilot = null;     // phone's authoritative pilot entry
    let lastFull = 0;
    let publishTimer = null;
    const REPORT_MS = 250;     // a playing pilot sends a full snapshot this often (moves go at once)
    const TV_LAG_MS = 600;     // extra delay on replayed boards, to ride out late packets
    const STALE_MS = 1500;     // a replay waits, rather than invents, when its phone goes quiet
    const FINISH_WAIT_MS = 8000;   // how long the first finisher waits for race clocks to catch up
    const replays = new Map(); // big screens: id -> { mirror, world, heard }
    let replayRound = -1;      // spectator: the round its replays belong to
    const AGAIN_GUARD_MS = 2000; // thumbs are still tapping: "Play again" waits this long
    const REEL_LEAD_MS = 1200; // title card, while the replays catch up with the finish
    const DEMO_SECONDS = 5;    // how long the looping demo holds its results
    let finale = null;         // { from, reelMs, ... } while highlights and send-off play
    let reel = null;           // a big screen's record of the round's best moments
    let reelRound = null;
    let quips = null, quipRound = null;   // this round's jokes, chosen once by whoever runs it
    let againAt = 0;           // performance.now() before which a restart is ignored
    let finaleTimer = 0, againTimer = 0;
    let firstWinAt = 0;        // host: when the first 'cleared wave 5' came in
    let wonPlayed = false;
    const PUBLISH_MS = 250;    // while playing, full views go out no more often than this...
    const KEYFRAME_MS = 500;   // ...and no less often than this
    // The skippable pre-round tutorial and the per-player faces.
    let briefing = null;       // the device running the room: directs Chief Pepper (bouncingbabies-intro.js)
    let introScene = 0;
    const briefed = new Set(); // names that have already had the full briefing
    let alwaysSkip = false;
    let hostSkipIntro = false;   // the captain's always-skip pref, for TV-hosted rooms
    const LOGOS = ['🦊', '🐻', '🐸', '🦁', '🐼', '🐯', '🦄', '🐷'];
    // A player may pick any face in the shared pool; the bots keep to LOGOS.
    const FACES = typeof AVATAR_POOL !== 'undefined' ? AVATAR_POOL : LOGOS;
    let myLogo = '';

    try {
        voiceOn = localStorage.getItem('bouncingbabies-voice') !== 'off';
        alwaysSkip = localStorage.getItem('bouncingbabies-intro') === 'off';
        myLogo = localStorage.getItem('bouncingbabies-logo') || '';
    } catch (_) {}
    const sharedFace = typeof savedAvatar === 'function' ? savedAvatar() : '';
    if (FACES.includes(sharedFace)) myLogo = sharedFace;   // picked in another game
    if (!FACES.includes(myLogo)) myLogo = FACES[Math.floor(Math.random() * FACES.length)];

    // Attract/demo modes, like the launcher's TV sim / Player sim buttons open
    // for the other games: bots play the game locally — no room, no network.
    const params = new URLSearchParams(location.search);
    // The scoreboard link: ?tv=CODE (or ?scoreboard=CODE) opens straight onto
    // the big screen - a code joins the room as a watching TV, no clicks.
    const watchParam = params.get('tv') ?? params.get('scoreboard');
    const watchCode = (watchParam || '').slice(0, 4).toUpperCase();
    // A ?tv= link is a DECLARATION: whoever opens it is the Big screen. Written, not just
    // shown, exactly like common.js does for a ?room= link (role 'player') — so the role
    // chip reads "Big screen" and the TV card is the promoted one if the menu ever shows.
    if (watchParam !== null && typeof saveRole === 'function') saveRole('tv');

    // ── the scoreboard link is its own STATE, not the home menu with a join behind it ──
    // While the room can't be reached the page shows one card ("Connecting to scoreboard
    // ABCD…") and keeps trying, instead of leaving the whole menu up — with a Host button
    // and a blank code field — for a TV nobody is going to tap. `watching` is true for a
    // ?tv= link carrying a valid code, until somebody chooses "Use the menu instead".
    let watching = watchParam !== null && /^[A-Z]{4}$/.test(watchCode);
    let watchTries = 0;
    let watchTimer = null;
    let watchSince = 0;
    const WATCH_RETRY_MS = [1500, 3000, 5000, 8000];   // back-off, then every 8s for as long as the TV is on
    // "No room view yet": still dialling, or the dial failed (retro-rooms' reset() hands
    // back a `menu` view). A real view from the host always has another phase.
    const watchWaiting = state => watching && state.phase === 'menu';

    function watchPaint() {
        const noPeer = typeof Peer !== 'function';
        const dialing = noPeer || room.mode === 'viewer';
        text('watch-status', noPeer
            ? (Date.now() - watchSince > 10000
                ? 'Can’t load the network library — check this device’s internet connection.'
                : 'Connecting to room ' + watchCode + '…')
            : dialing
                ? (watchTries > 1 ? 'Still trying to reach room ' + watchCode + '… (attempt ' + watchTries + ')'
                    : 'Connecting to room ' + watchCode + '…')
                : 'Couldn’t reach room ' + watchCode + ' yet — trying again…');
        $('watch-retry').hidden = dialing;
        $('watch-cancel').hidden = dialing;
    }

    function watchDial() {
        watchTimer = null;
        if (!watching || solo || room.mode) return;
        // PeerJS loads async from its CDN; wait for it instead of racing it.
        if (typeof Peer !== 'function') { watchPaint(); watchTimer = setTimeout(watchDial, 300); return; }
        watchTries++;
        room.join(watchCode, 'TV', 'viewer');
        watchPaint();
    }

    // The last dial gave up (3 quick attempts inside retro-rooms). Don't leave it there:
    // the host may simply not have opened the room yet, or its broker registration may
    // have dropped for a moment. Wait a little longer each time, and never stop.
    function watchRetrySoon() {
        if (watchTimer || !watching) return;
        watchTimer = setTimeout(watchDial, WATCH_RETRY_MS[Math.min(Math.max(watchTries, 1), WATCH_RETRY_MS.length) - 1]);
    }

    function watchRetryNow() {
        if (!watching || room.mode) return;
        clearTimeout(watchTimer);
        watchDial();
    }

    function watchGiveUp() {
        watching = false;
        clearTimeout(watchTimer);
        watchTimer = null;
        document.body.classList.remove('watching', 'tv');
        $('watching').hidden = true;
        $('menu').hidden = false;
        text('notice', '');
        renderMenu();
    }
    const mode = params.get('mode');
    const tvSim = mode === 'tvsimulation';
    const playerSim = mode === 'playersimulation';
    const simulation = tvSim || playerSim;
    const requestedPlayers = Number(params.get('players'));
    const simPlayers = Number.isInteger(requestedPlayers) && requestedPlayers >= 1 && requestedPlayers <= 4 ? requestedPlayers : 4;

    try {
        top = Math.max(0, Number(localStorage.getItem('bouncingbabies-best')) || 0);
        sound = localStorage.getItem('bouncingbabies-sound') !== 'off';
        musicPref = localStorage.getItem('bouncingbabies-music');
    } catch (_) {}

    function text(id, value) {
        const el = $(id);
        if (el.textContent !== value) el.textContent = value;
    }

    // The engine and the tunes live in bouncingbabies-sound.js.
    function unlock() {
        BBSound.unlock();
    }

    function beep(event) {
        let info;
        if (event === 'bounce') {
            // which net it was, so the spring is pitched and placed to match
            const games = entries.map(p => p.game);
            const hit = games.flatMap(g => g.effects.filter(e => e.kind === 'bounce' && g.time - e.at < .12)).pop();
            if (hit) info = { lane: hit.lane };
        }
        BBSound.play(event, info);
    }

    const musicOn = () => musicPref ? musicPref === 'on' : room.mode !== 'phone';

    function updateMusicLabel() {
        musicShown = musicOn();
        BBSound.setMusic(musicShown);
        text('music', musicShown ? 'Music on' : 'Music off');
        $('music').setAttribute('aria-pressed', String(musicShown));
    }

    // Pick the tune for what is on screen. This device's own net drives it where
    // there is one; a big screen follows whoever is furthest along.
    function soundtrack() {
        if (musicOn() !== musicShown) updateMusicLabel();
        const mine = entries.find(p => p.id === (solo ? 'solo' : room.mode === 'host' ? room.selfId : view.self));
        const focus = (mine ? [mine] : entries).filter(active);
        if (view.phase === 'playing' && focus.length) {
            const wave = Math.max(...focus.map(p => p.game.wave));
            BBSound.music(wave >= 5 ? 'finale' : wave === 4 ? 'zigzag' : 'play',
                { level: Math.min(3, wave), urgent: focus.some(p => p.game.chances <= 1) });
        } else if (view.phase === 'results') BBSound.music('results');
        else BBSound.music('menu', { level: view.phase === 'intro' ? 1 : 2 });
    }

    function active(pilot) {
        return !pilot.forfeit && pilot.game.phase === 'playing';
    }

    function rowFor(pilot) {
        return {
            id: pilot.id, slot: pilot.slot, name: pilot.name, logo: pilot.logo || '', lane: pilot.game.lane, saved: pilot.game.saved,
            wave: pilot.game.wave, chances: pilot.game.chances, time: pilot.game.time,
            status: pilot.forfeit ? 'forfeit' : pilot.game.phase
        };
    }

    function scoreText(row) {
        return 'Wave ' + row.wave + ' · Saved ' + row.saved + ' · Chances ' + row.chances + ' · Net ' + ['left', 'middle', 'right'][row.lane];
    }

    // race time: the pilot's own game clock, which misses push out and the network never touches
    function clock(seconds) {
        const tenths = Math.round(seconds * 10);
        return Math.floor(tenths / 600) + ':' + String((tenths % 600) / 10 | 0).padStart(2, '0') + '.' + tenths % 10;
    }

    function label(row) {
        const count = row.status === 'won' ? 'Cleared in ' + clock(row.time) + ' · ' + row.saved + ' saved'
            : row.saved + ' saved · Wave ' + row.wave;
        return row.status === 'forfeit' ? count + ' · Disconnected' : count;
    }

    // The device running the round picks the words and the gag, and remembers them.
    function pickQuips(rows) {
        let recent = [];
        try { recent = JSON.parse(localStorage.getItem('bouncingbabies-jokes')) || []; } catch (_) {}
        const picked = BBJokes.choose(BBReel.finishes(rows).map(scene => scene.kind), rows, Array.isArray(recent) ? recent : []);
        try { localStorage.setItem('bouncingbabies-jokes', JSON.stringify(picked.recent)); } catch (_) {}
        return { lines: picked.lines, titles: picked.titles, gag: picked.gag };
    }
    const bigScreen = () => room.mode === 'tv' || room.mode === 'viewer' || tvSim;
    // how long the highlights run, for a round won by `winner` (0: nothing to show)
    function reelLength(winner) {
        const clips = reel ? reel.count(winner) : 0;
        return clips ? REEL_LEAD_MS + clips * BBReel.SHOW * 1000 : 0;
    }
    const celebrate = () => {
        if (typeof startConfetti === 'function') startConfetti(2600, ['#55f5ff', '#ff55ef', '#ffe45c', '#7dff9a', '#ffffff']);
    };

    // A round has just ended. A big screen shows the highlights first - its players were
    // watching their phones - then every screen plays the finishes the scores call for
    // (BBReel.finishes). Each screen runs its own; the results are already in.
    function beginEnding(state) {
        const rows = state.rows || [];
        const mine = solo ? 'solo' : room.mode === 'host' ? room.selfId : state.self;
        clearTimeout(finaleTimer);
        clearTimeout(againTimer);
        finale = null;
        const winnerId = BBReel.champion(rows);
        const scenes = BBReel.finishes(rows, mine);
        const scenesMs = scenes.reduce((ms, scene) => ms + scene.ms, 0);
        const reelMs = bigScreen() ? reelLength(winnerId) : 0;
        const wait = reelMs + scenesMs;
        // a captain's phone leaves the TV to finish its highlights
        const hold = Math.max(wait, (state.reelMs || 0) + scenesMs) + AGAIN_GUARD_MS;
        againAt = performance.now() + hold;
        againTimer = setTimeout(() => { $('again').disabled = false; }, hold);
        if (tvSim) {
            text('demo-next', '');
            setTimeout(() => demoAgain(DEMO_SECONDS), wait);
        }
        if (!wait) return;
        for (const scene of scenes) {
            scene.line = state.quips?.lines[scene.kind] || '';
            scene.title = state.quips?.titles[scene.kind] || scene.title;
            scene.gag = state.quips?.gag;
        }
        if (scenes.length && !bigScreen() && state.reelMs) scenes[scenes.length - 1].sub = 'NOW LOOK AT THE TV!';
        finale = {
            from: performance.now(), reelMs, clips: null, clip: -1, heard: 0, scenes, scene: -1,
            winnerId, round: state.round || 0, script: null,
            names: new Map(rows.map(row => [row.id, row.name]))
        };
        finaleTimer = setTimeout(() => { finale = null; show(view); }, wait);
    }

    const SCENE_SOUND = { sendoff: 'sendoff', points: 'sendoff', deadheat: 'wave', nobody: 'over', lost: 'over', spoon: 'save' };
    // two of the finishes borrow another's picture
    const SCENE_ART = { sendoff: 'finale', points: 'finale', lost: 'nobody' };
    // One frame of whatever the ending is up to.
    function drawEnding(now) {
        const t = now - finale.from;
        if (t < finale.reelMs) {
            if (t < REEL_LEAD_MS) {
                // let each replay reach the end of its rescue before cutting the clips
                for (const pilot of entries) reel.note(pilot.id, replayed(pilot, new Set()));
                BBArt.card(localCtx, 'HERE ARE THE HIGHLIGHTS', 'THAT WAS THE RESCUE');
                return;
            }
            if (!finale.clips) {
                const champion = entries.find(p => p.id === finale.winnerId);
                if (champion) reel.note(champion.id, champion.game);
                finale.clips = reel.clips(finale.winnerId);
                finale.script = BBReel.script(finale.clips, id => finale.names.get(id) || '', finale.round);
            }
            const index = Math.min(finale.clips.length - 1, Math.floor((t - REEL_LEAD_MS) / (BBReel.SHOW * 1000)));
            const clip = finale.clips[index];
            if (!clip) return;
            if (index !== finale.clip) {
                finale.clip = index;
                finale.heard = 0;
                BBArt.forget(localCtx);
                beep('count');
                // the big screen is the commentator; phones keep quiet while it talks
                if (voiceOn && BBSound.primed) BBSound.say(finale.script[index].line, { urgent: true });
            }
            const game = BBReel.frameAt(clip, (t - REEL_LEAD_MS) / 1000 - index * BBReel.SHOW);
            for (const effect of game.effects) {
                if (effect.at > finale.heard) { finale.heard = effect.at; BBSound.play(effect.kind, { lane: effect.lane }); }
            }
            BBArt.draw(localCtx, game);
            BBArt.banner(localCtx, finale.script[index].title, 'HIGHLIGHTS', finale.script[index].line);
            return;
        }
        let into = t - finale.reelMs, index = 0;
        while (index < finale.scenes.length && into >= finale.scenes[index].ms) into -= finale.scenes[index++].ms;
        const scene = finale.scenes[index];
        if (!scene) return;
        if (index !== finale.scene) {
            finale.scene = index;
            beep(SCENE_SOUND[scene.kind]);
            if (finale.reelMs && ['sendoff', 'points', 'deadheat'].includes(scene.kind)) celebrate();
            if (bigScreen() && voiceOn && BBSound.primed) BBSound.say(scene.line || scene.say, { urgent: true });
        }
        BBArt[SCENE_ART[scene.kind] || scene.kind](localCtx, into / 1000, scene.kind === 'lost' ? { ...scene, dry: true } : scene);
        BBArt.gag(localCtx, scene.gag, into / 1000);
        if (scene.line && into > 700) BBArt.quip(localCtx, scene.line);
    }

    // The demo loops: count down on the results card, then fly again.
    function demoAgain(seconds) {
        if (view.phase !== 'results') return;
        if (!seconds) { start(); return; }
        text('demo-next', 'Demo: next rescue in ' + seconds + '…');
        setTimeout(() => demoAgain(seconds - 1), 1000);
    }

    function show(state) {
        const before = view.phase;
        view = state;
        if (state.phase !== before) stayAwake();
        const hostplay = room.mode === 'host';
        const tv = room.mode === 'tv' || room.mode === 'viewer' || tvSim;
        const remote = room.mode === 'phone';
        const playing = state.phase === 'playing';
        const intro = state.phase === 'intro';
        const over = state.phase === 'results';
        const lobby = state.phase === 'lobby';
        const self = state.rows?.find(p => p.id === (solo ? 'solo' : hostplay ? room.selfId : state.self));
        const captain = remote ? state.self === state.captain : room.mode !== 'viewer';
        const speaking = solo || room.mode === 'host' || (remote && state.self === state.captain);
        const catching = playing && self?.status === 'playing';
        const lead = state.roster?.find(p => p.id === state.captain);
        if (state.round !== reelRound) { reelRound = state.round; reel = BBReel.create(); }
        if (over && before !== 'results') beginEnding(state);
        else if (!over && finale) { clearTimeout(finaleTimer); finale = null; }
        const sendingOff = over && finale !== null;
        // A ?tv= link that has no room view yet (connecting, or the last dial failed) is
        // still the Big screen: keep the TV layout and show the connecting card.
        const waiting = watchWaiting(state);
        document.body.classList.toggle('tv', tv || waiting);
        document.body.classList.toggle('watching', waiting);
        document.body.classList.toggle('controller', remote || hostplay);
        $('menu').hidden = state.phase !== 'menu' || waiting;
        $('watching').hidden = !waiting;
        if (waiting) {
            watchPaint();
            if (!room.mode) watchRetrySoon();
        } else if (watching) watchTries = 0;   // in: the next drop starts the back-off afresh
        $('voice').hidden = room.mode === 'viewer' || (remote && state.self !== state.captain);
        $('lobby').hidden = !(tv || hostplay) || !lobby;
        $('remote-start').hidden = !(remote || hostplay) || !lobby;
        $('start').hidden = !captain;
        $('game').hidden = !(playing || intro || sendingOff);
        $('field').hidden = !(sendingOff || solo || hostplay || intro || (remote && playing));
        document.body.classList.toggle('briefing', intro);
        $('intro-banner').hidden = $('intro-say').hidden = !intro;
        if (intro) text('intro-line', BBIntro.SCENES[state.intro || 0].line);
        $('boards').hidden = !tv || intro || sendingOff;
        $('pad').hidden = !catching;
        $('keys').hidden = tv || intro || sendingOff;
        $('scoreline').hidden = sendingOff;
        $('controller-name').hidden = !(remote || hostplay) || !self || intro || sendingOff;
        $('results').hidden = !over || sendingOff;
        $('again').hidden = tv || !captain;
        $('again').disabled = performance.now() < againAt;
        const tvBusy = over && !bigScreen() && state.reelMs > 0;
        $('demo-next').hidden = !(tvSim || tvBusy);
        // between rounds is when somebody new can join: show them how
        const inviting = over && !sendingOff && !tvSim && (bigScreen() || hostplay) && Boolean(room.code || state.roomCode);
        $('results-join').hidden = !inviting;
        if (inviting) {
            text('results-code', room.code || state.roomCode);
            if (!$('results-qr').innerHTML) room.qr($('results-qr'));
        } else $('results-qr').innerHTML = '';
        if (tvBusy) text('demo-next', 'Watch the highlights on the TV!');
        $('result-hint').hidden = solo || simulation;
        $('standings').hidden = solo;
        // The skippable tutorial: on the display (or the captain's phone) while
        // it plays, and on the captain's device in the lobby to set Always skip.
        $('intro-ui').hidden = !((intro && (solo || hostplay || room.mode === 'tv' || (remote && captain)))
            || (lobby && (hostplay || (remote && captain))));
        $('intro-skip').hidden = !intro || (state.intro || 0) >= BBIntro.SCENES.length - 1;
        $('intro-always').checked = alwaysSkip;
        // (confetti waits for the send-off where highlights come first)
        if (over && before !== 'results' && !finale?.reelMs) {
            const happy = solo ? self?.status === 'won' : state.rows.some(row => row.status !== 'forfeit' && row.saved > 0);
            if (happy) celebrate();
        }
        if (lobby) {
            if (bigScreen() && !tvSim && room.code && !$('qr').innerHTML) room.qr($('qr'));   // a watching screen invites too
            const names = state.roster.map(p => (p.logo ? p.logo + ' ' : '') + p.name).join('  ·  ');
            text('roster', names || 'Waiting for players…');
            text('brief-roster', names);
            $('brief-roster').hidden = hostplay;   // the lobby card above lists everyone
            text('lobby-hint', hostplay ? 'Scan to join, then press Start rescue below.'
                : lead ? 'Scan to join. ' + lead.name + ' starts the rescue from their phone.' : 'Scan to join. Up to four players race on their own phones — the fastest to clear wave 5 wins.');
            text('start-hint', captain ? (hostplay || remote ? 'Your playfield is on this screen. Tap ← or → to move your net.'
                : 'Your playfield is on your phone. Tap ← or → to move your net.')
                : 'Waiting for ' + (lead?.name || 'the captain') + ' to start.');
            const code = room.code || state.roomCode || '';
            if (hostplay || room.mode === 'tv') fillHostInvite();
            fillGuestInvite(code);
        } else {
            const gi = $('guest-invite-wrap');
            if (gi) { gi.hidden = true; gi.innerHTML = ''; }
        }
        // The captain's device speaks the room's commentary lines — whoever
        // they are about.
        if (speaking && voiceOn && BBSound.primed && !intro && state.comment && state.commentSeq > spokenSeq) {
            spokenSeq = state.commentSeq;
            say(state.comment);
        }
        if (!over) spokenOver = false;
        if (playing) {
            text('controller-name', self ? (self.logo ? self.logo + ' ' : '') + self.name : '');
            text('scoreline', self ? scoreText(self) : '');
            text('keys', !catching ? 'Rescue over. Waiting for the round to finish.'
                : hostplay || remote ? 'Tap ← or → to move the net.'
                : 'Press ← → to move the net.');
        }
        if (intro) text('scoreline', '');
        if (over) {
            const first = solo ? [] : BBReel.leaders(state.rows);
            const tied = first.length > 1 ? first : [];
            const winner = first.length === 1 ? first[0] : null;
            const crowned = row => first.some(t => t.id === row.id);
            // No winner can mean nobody saved any, or just that one player had nobody to beat.
            const lone = solo || first.length ? null : state.rows.filter(row => row.saved > 0)
                .sort((a, b) => (a.status === 'forfeit') - (b.status === 'forfeit') || b.saved - a.saved)[0];
            const nobody = !solo && !first.length && !lone;
            const soloWon = solo && self && self.status === 'won';
            const names = tied.map(row => row.name).join(' and ');
            text('result-score', solo
                ? (soloWon
                    ? 'Rescue complete — wave 5 cleared · ' + self.saved + ' rescued · Best ' + state.top
                    : self.saved + ' rescued · Wave ' + self.wave + ' · Best ' + state.top)
                : tied.length
                    ? '🤝 Dead heat! ' + names + (tied[0].status === 'won'
                        ? ' both cleared wave 5 in ' + clock(tied[0].time) : ' — ' + tied[0].saved + ' rescued each')
                : winner
                    ? (winner.status === 'won'
                        ? '👑 ' + (winner.logo ? winner.logo + ' ' : '') + winner.name + ' clears wave 5 in ' + clock(winner.time) + ' — ' + winner.saved + ' rescued'
                        : '👑 ' + (winner.logo ? winner.logo + ' ' : '') + winner.name + ' wins — ' + winner.saved + ' rescued · Wave ' + winner.wave)
                    : lone
                        ? (lone.logo ? lone.logo + ' ' : '') + lone.name + ' rescued ' + lone.saved + ' · Wave ' + lone.wave
                        : 'Nobody saved a single baby!');
            text('result-quip', Object.values(state.quips?.lines || {}).join(' '));
            $('awards').replaceChildren(...BBJokes.awards(state.rows, state.round || 0).map(award => {
                const item = document.createElement('li');
                item.textContent = award.icon + ' ' + award.title + ': ' + award.name + ' (' + award.why + ')';
                return item;
            }));
            text('result-hint', tv || !captain ? (lead ? lead.name + ' can start another rescue.'
                : 'Join room ' + room.code + ' to play again.') : '');
            if (!solo) {
                // level players share a place; whoever is last holds the spoon
                const level = BBReel.level, spoons = new Set(BBReel.lasts(state.rows).map(row => row.id));
                let place = 1;
                RetroRooms.scorecard($('standings'), state.rows.map((row, i) => {
                    if (!level(row, state.rows[i - 1])) place = i + 1;
                    const shared = level(row, state.rows[i - 1]) || level(row, state.rows[i + 1]);
                    return { ...row, name: (shared ? '=' : '') + place + '. ' + (crowned(row) ? '👑 ' : '') + (row.logo ? row.logo + ' ' : '') + row.name
                        + (spoons.has(row.id) ? ' 🥄' : '') };
                }), label, false);
            }
            if (speaking && voiceOn && BBSound.primed && !spokenOver && !(state.reelMs && !bigScreen())) {
                spokenOver = true;
                const joke = Object.values(state.quips?.lines || {})[0];
                if (joke) say(joke);
                else if (solo) say(soloWon ? 'Rescue complete — wave 5 cleared!' : 'Rescue over — ' + (self?.saved ?? 0) + ' rescued.');
                else if (tied.length) say('A dead heat!');
                else if (nobody) say('Nobody saved a single baby!');
                else if (lone) say('Rescue over — ' + lone.saved + ' rescued.');
                else if (winner) say(winner.id === (room.mode === 'host' ? room.selfId : state.self)
                    ? (winner.status === 'won' ? 'You cleared wave 5!' : 'You win — ' + winner.saved + ' rescued!')
                    : winner.name + (winner.status === 'won' ? ' cleared wave 5!' : ' wins with ' + winner.saved + ' rescued!'));
            }
        }
    }

    // The cross-game test harness reads the same globals the self-contained
    // games keep: H (phase + live player rows with a real score field) and
    // connectedPlayers() for presence. The score accessor sits on the entry
    // itself, so a test can plant a score and watch a reconnect keep it.
    window.hostStartGame = () => start();
    // Test hook: a big screen's replays, by pilot id.
    window.bbReplays = () => replays;
    function publish() {
        try {
            // The cross-game harness's H: persistent name-keyed seat rows (so a
            // reconnecting phone keeps its row) with a score accessor that reads
            // and writes the running entry's saved count.
            const seatRows = (window.HSeats = window.HSeats || new Map());
            for (const s of room.roster()) {
                let row = seatRows.get(s.name);
                if (!row) { row = { name: s.name }; seatRows.set(s.name, row); }
                row.id = s.id; row.slot = s.slot; row.online = s.online; row.seen = s.seen;
                if (!Object.prototype.hasOwnProperty.call(row, 'score'))
                    Object.defineProperty(row, 'score', {
                        configurable: true,
                        get: () => { const e = entries.find(x => x.name === row.name); return e && e.game ? e.game.saved : 0; },
                        set: v => { const e = entries.find(x => x.name === row.name); if (e && e.game) e.game.saved = v; }
                    });
            }
            window.H = { phase, players: [...seatRows.values()] };
            window.connectedPlayers = () => room.roster().filter(s => s.online).map(s => ({ name: s.name }));
        } catch (_) {}
        const roster = room.roster().filter(p => p.online);
        const rows = entries.map(rowFor);
        // Cleared wave 5 (status 'won') ranks above everyone still falling or out.
        if (phase === 'results') rows.sort((a, b) =>
            Number(a.status === 'forfeit') - Number(b.status === 'forfeit')
            || Number(b.status === 'won') - Number(a.status === 'won')
            || (a.status === 'won' && b.status === 'won' ? a.time - b.time
                : b.saved - a.saved || b.wave - a.wave || b.time - a.time));
        // `sims` is where a late spectator starts each pilot's replay from.
        // How long phones should leave the TV to its highlights. A phone that hosts cannot
        // know what a watching TV will pick, so it allows for the most there can be.
        const reelMs = phase !== 'results' ? 0
            : room.mode === 'tv' ? reelLength(BBReel.champion(rows))
            : room.mode === 'host' && room.viewers ? REEL_LEAD_MS + 4 * BBReel.SHOW * 1000 : 0;
        if (phase === 'results' && quipRound !== round) { quips = pickQuips(rows); quipRound = round; }
        const state = { phase, intro: introScene, roster, rows, top, reelMs, quips: phase === 'results' ? quips : null, captain: room.captain(), comment, commentSeq, round,
            raceSeed,
            sims: entries.map(p => ({ id: p.id, slot: p.slot, name: p.name, logo: p.logo || '', forfeit: p.forfeit, ack: p.ack || 0,
                owned: p.owned || 'local', en: p.en || 0,
                game: BouncingBabies.wire(p.game) })) };
        lastFull = performance.now();
        show(state);
        if (room.mode === 'tv' || room.mode === 'host') room.publish(state);
    }

    // Mid-round views are summaries, not a news feed: coalesce them.
    function queuePublish() {
        if (phase !== 'playing') { publish(); return; }
        const wait = PUBLISH_MS - (performance.now() - lastFull);
        if (wait <= 0) publish();
        else if (!publishTimer) publishTimer = setTimeout(() => { publishTimer = null; if (phase === 'playing') publish(); }, wait);
    }

    function bindRoster() {
        if (phase === 'menu') {
            phase = 'lobby';
            text('room-code', room.code);
            room.qr($('qr'));
            fillHostInvite();
        }
        publish();
    }

    function joinInviteHTML(code) {
        if (typeof shareRoomHTML !== 'function' || !code) return '';
        const c = String(code).toUpperCase();
        const joinUrl = location.origin + location.pathname + '?room=' + c;
        return shareRoomHTML(c, joinUrl);
    }

    function fillHostInvite() {
        const isHostLobby = room.mode === 'tv' || room.mode === 'host';
        const invite = $('invite-wrap');
        if (invite) {
            if (isHostLobby && room.code) {
                invite.hidden = false;
                invite.innerHTML = joinInviteHTML(room.code);
            } else {
                invite.hidden = true;
                invite.innerHTML = '';
            }
        }
        const linkWrap = $('watch-link-wrap');
        if (linkWrap) {
            linkWrap.hidden = !isHostLobby;
            const btn = $('watch-link-btn');
            if (btn && isHostLobby && room.code) {
                const boardUrl = location.origin + location.pathname + '?tv=' + room.code;
                btn.onclick = () => {
                    if (typeof copyRoomLink === 'function') copyRoomLink(boardUrl, btn);
                    else {
                        try { navigator.clipboard.writeText(boardUrl); } catch (_) {}
                    }
                };
            }
        }
    }

    function fillGuestInvite(code) {
        const wrap = $('guest-invite-wrap');
        if (!wrap) return;
        const show = room.mode === 'phone' && code;   // a hosting phone already has the lobby's invite
        if (!show) {
            wrap.hidden = true;
            wrap.innerHTML = '';
            return;
        }
        wrap.hidden = false;
        wrap.innerHTML = joinInviteHTML(code);
    }

    const room = RetroRooms.connect('bouncingbabies-v3-', {
        holdMs: 3 * 60000,   // a phone that dozes off keeps its seat
        accepting: () => phase !== 'playing', notice: message => text('notice', message),
        onRoster: bindRoster, onInput: command,
        onFrame(frame) {
            if (frame?.k === 'pilot' && room.mode === 'viewer') hear(frame.report);
        },
        onView(state) {
            show(state);
            top = Math.max(top, state.top ?? 0);
            if (room.mode === 'viewer') {
                // Spectator: the view says who is flying; their boards are replayed from
                // the reports the host forwards. The view's snapshot only starts one off.
                phase = state.phase;
                if (state.round !== replayRound) { replayRound = state.round; replays.clear(); }
                entries = (state.sims || []).map(s => ({
                    id: s.id, slot: s.slot, name: s.name, logo: s.logo || '',
                    forfeit: !!s.forfeit, online: true, owned: 'remote',
                    game: BouncingBabies.unwire(s.game)
                }));
                if (state.phase === 'playing') {
                    for (const s of state.sims || []) {
                        if (!replays.has(s.id)) hear({ type: 'progress', id: s.id, round: state.round, n: s.en, game: s.game });
                    }
                } else replays.clear();
                return;
            }
            if (room.mode === 'phone') {
                phase = state.phase;
                // Adopt a new race when the host is actually playing (after intro).
                if (state.phase === 'playing' && state.raceSeed != null && state.round !== localRound) {
                    beginPhoneRace(state);
                }
            }
        }
    });

    // A phone that dims while its owner watches the TV drops out of the room, so it is
    // asked to stay awake for as long as it is in one.
    let wake = null, waking = false;
    function stayAwake() {
        if (wake || waking || typeof navigator === 'undefined' || !navigator.wakeLock) return;
        if (document.visibilityState !== 'visible' || !(solo || room.mode === 'phone' || room.mode === 'host' || room.mode === 'tv')) return;
        waking = true;
        navigator.wakeLock.request('screen').then(lock => {
            wake = lock;
            lock.addEventListener('release', () => { wake = null; });
        }).catch(() => {}).finally(() => { waking = false; });
    }
    document.addEventListener('visibilitychange', stayAwake);

    // A report from a pilot (a snapshot or a net move), fed to this screen's replay of them.
    function hear(report) {
        if (room.mode !== 'tv' && room.mode !== 'viewer') return;
        let replay = replays.get(report.id);
        if (!replay) replays.set(report.id, replay = { mirror: BBMirror.create(), world: null, heard: 0 });
        const now = performance.now();
        replay.heard = now;
        if (report.type === 'move') {
            replay.mirror.move({ id: report.id, lane: report.lane, t: report.t, n: report.n });
            return;
        }
        replay.mirror.adopt({ round: report.round, t: report.game.time, en: report.n,
            sims: [{ id: report.id, game: report.game }] }, now);
    }

    // What a big screen should draw for this pilot, TV_LAG_MS behind what it has heard.
    function replayed(pilot, sounds) {
        const replay = replays.get(pilot.id);
        if (!replay) return pilot.game;
        const now = performance.now();
        if (now - replay.heard < STALE_MS) {
            const out = replay.mirror.advance(now - TV_LAG_MS);
            if (out.ready) {
                replay.world = out.worlds[0].game;
                out.events.forEach(event => sounds.add(event));
            }
        }
        return replay.world || pilot.game;
    }

    // What this device's own pilot just did: a phone tells the host, a host that also
    // plays tells the spectator screens.
    function report(pilot, message) {
        const full = { ...message, id: pilot.id, round };
        if (room.mode === 'phone') room.send({ ...full, round: localRound, name: pilot.name, logo: pilot.logo });
        else if (room.mode === 'host') room.toViewers({ k: 'pilot', report: full });
    }

    function snapshot(pilot, event) {
        pilot.reported = performance.now();
        report(pilot, { type: 'progress', event: event || null, n: pilot.en || 0, game: BouncingBabies.wire(pilot.game) });
    }

    // Move this device's own net: its sim is the truth, so it happens at once.
    function steer(pilot, lane) {
        if (!BouncingBabies.move(pilot.game, lane)) return;
        pilot.en = (pilot.en || 0) + 1;
        report(pilot, { type: 'move', lane, t: pilot.game.laneSince, n: pilot.en });
    }

    // May the host call the round? Only on what pilots have reported. After the first
    // finisher, wait for every other race clock to pass that time: a phone that started
    // later, or whose report is still on its way, may yet have been faster.
    function decided(now) {
        const won = entries.filter(p => !p.forfeit && p.game.phase === 'won');
        if (!won.length) return !entries.some(active);
        firstWinAt = firstWinAt || now;
        const best = Math.min(...won.map(p => p.game.time));
        return entries.every(p => !active(p) || p.game.time >= best) || now - firstWinAt > FINISH_WAIT_MS;
    }

    function start() {
        let pilots;
        if (simulation) {
            pilots = [];
            const total = Math.max(1, simPlayers);
            for (let slot = 0; slot < total; slot++) {
                pilots.push({
                    id: playerSim && slot === 0 ? 'solo' : 'bot-' + slot,
                    name: playerSim && slot === 0 ? myName() : (['Ace', 'Cleo', 'Finn', 'Rory'][slot] || 'Bot'),
                    logo: playerSim && slot === 0 ? myLogo : LOGOS[slot % LOGOS.length],
                    slot, bot: !(playerSim && slot === 0)
                });
            }
        } else {
            pilots = solo ? [{ id: 'solo', name: myName(), slot: 0 }] : room.roster().filter(p => p.online);
        }
        if (!pilots.length) return;
        const seed = Math.floor(Math.random() * 2 ** 32);
        room.prune();
        round++;
        raceSeed = seed;
        // Host creates a board per pilot. Local seats (solo, host-and-play, bots)
        // own their sim here; remote phones own theirs and will replace the host's
        // placeholder via progress messages (same seed = same wave plan).
        const self = room.selfId;
        // ?mode=tvsimulation&wave=4 starts the demo at a later wave
        const startWave = simulation ? Math.min(5, Math.max(1, Number(params.get('wave')) || 1)) : 1;
        const fresh = () => {
            const game = BouncingBabies.create(seed);
            if (startWave > 1) {
                game.wave = startWave;
                game.quota = BouncingBabies.quotaFor(startWave);
                BouncingBabies.planWave(game);
            }
            return game;
        };
        entries = pilots.map(p => {
            const local = solo || simulation || p.bot
                || (room.mode === 'host' && p.id === self)
                || (room.mode === 'tv' && false);
            return {
                ...p, online: true, forfeit: false, ack: 0,
                owned: local ? 'local' : 'remote',
                game: fresh()
            };
        });
        localPilot = entries.find(p => p.owned === 'local' && (solo || p.id === self)) || null;
        if (solo) localPilot = entries[0];
        captainWave = 0;
        soloWave = 0;
        comment = null;
        replays.clear();
        firstWinAt = 0;
        // The skippable tutorial plays just before the round, unless this
        // device (or the captain) has switched it off.
        if (simulation || (solo || room.mode === 'host' ? alwaysSkip : hostSkipIntro)) {
            phase = 'playing';
            frameWall = performance.now();
            publish();
        } else {
            beginIntro();
        }
    }

    function beginIntro() {
        phase = 'intro';
        introScene = 0;
        briefing = BBIntro.director((line, done) => voiceOn && BBSound.say(line, { urgent: true, onend: done }));
        // "Play again" with the same crew goes straight to the countdown.
        if (entries.every(p => briefed.has(p.name))) {
            briefing.skip();
            introScene = briefing.scene;
        }
        for (const pilot of entries) briefed.add(pilot.name);
        publish();
    }

    // Skip goes to the countdown, so nobody is dropped into a rescue unawares.
    function skipIntro() {
        if (phase !== 'intro' || !briefing?.skip()) return;
        BBSound.hush();
        introScene = briefing.scene;
        publish();
    }

    function endIntro() {
        if (phase !== 'intro') return;
        phase = 'playing';
        frameWall = performance.now();
        briefing = null;
        publish();
    }

    function command(id, msg, captain) {
        if (msg.type === 'skip_intro' && captain && phase === 'intro') {
            skipIntro();
            return;
        }
        // Lane taps are applied on the phone. The host is told: snapshots
        // and moves, which are the only thing that changes a remote pilot's rescue.
        if ((msg.type === 'progress' || msg.type === 'move') && (phase === 'playing' || phase === 'intro')) {
            let pilot = entries.find(p => p.id === id);
            // A seated player whose phone slept through the start joins the race as it wakes.
            // Race time is each phone's own clock, so starting late costs nothing.
            const late = !pilot && msg.round === round && room.roster().find(s => s.id === id);
            if (late) {
                pilot = { ...late, forfeit: false, ack: 0, owned: 'remote', game: BouncingBabies.create(raceSeed) };
                entries.push(pilot);
            }
            if (!pilot || msg.round !== round) return;       // a straggler from the last rescue
            pilot.owned = 'remote';
            pilot.forfeit = false;
            pilot.online = true;
            pilot.heard = performance.now();
            const passed = { ...msg, id };
            hear(passed);
            if (room.mode === 'tv' || room.mode === 'host') room.toViewers({ k: 'pilot', report: passed });
            if (msg.type !== 'progress' || !msg.game) return;
            pilot.game = BouncingBabies.unwire(msg.game);
            if (msg.name) pilot.name = msg.name;
            if (msg.logo) pilot.logo = msg.logo;
            // Commentary from remote events is best-effort via status fields.
            const who = (pilot.logo ? pilot.logo + ' ' : '') + pilot.name;
            const line = msg.event === 'won' ? who + ' cleared wave 5!'
                : msg.event === 'over' ? who + ' is out — ' + pilot.game.saved + ' rescued'
                : msg.event === 'miss' ? who + ' missed — delayed · ' + pilot.game.chances + ' left'
                : msg.event === 'wave' ? 'Wave ' + pilot.game.wave + (pilot.game.zigzag ? ' — zig-zag!' : (pilot.game.wave === 5 ? ' — finale' : ''))
                : null;
            if (line) { comment = line; commentSeq++; }
            if (msg.event) publish(); else queuePublish();
            return;
        }
        if (msg.type === 'start' && captain && ['lobby', 'results'].includes(phase)) {
            hostSkipIntro = msg.skipIntro === true;
            start();
        }
    }

    function beginPhoneRace(state) {
        localRound = state.round;
        raceSeed = state.raceSeed;
        const me = state.roster?.find(p => p.id === state.self) || { id: state.self, name: 'You', slot: 0, logo: myLogo };
        // After a refresh the room still has this rescue as this phone last reported it: carry
        // on from there. (For a race that is only starting, that is a fresh board anyway.)
        const kept = state.sims?.find(s => s.id === state.self);
        localPilot = {
            id: state.self, name: me.name, slot: me.slot ?? 0, logo: me.logo || myLogo,
            online: true, forfeit: false, owned: 'local', ack: 0, en: kept?.en || 0,
            game: kept?.game ? BouncingBabies.unwire(kept.game) : BouncingBabies.create(raceSeed)
        };
        entries = [localPilot];
        phase = 'playing';
        frameWall = performance.now();       // the race starts now, not at the last drawn frame
        wonPlayed = localPilot.game.phase === 'won';
        soloWave = 0;
        snapshot(localPilot, 'join_race');
    }

    function send(msg) {
        primeSpeech();
        if (msg.type === 'lane') BBSound.play('move');
        if (room.mode === 'phone') {
            if (msg.type === 'lane') {
                // AUTHORITY: move the local sim immediately. Host only gets progress.
                if (!localPilot || phase !== 'playing') return;
                steer(localPilot, msg.lane);
                return;
            }
            room.send(msg);
        } else if (solo) {
            unlock();
            if (msg.type === 'lane' && localPilot && phase === 'playing') {
                BouncingBabies.move(localPilot.game, msg.lane);
                return;
            }
            command('solo', msg, true);
        } else if (room.mode === 'host') {
            // Host-and-play: this device owns its seat locally.
            if (msg.type === 'lane' && phase === 'playing') {
                const mine = entries.find(p => p.id === room.selfId && p.owned === 'local');
                if (mine) steer(mine, msg.lane);
                return;
            }
            command(room.selfId, msg, true);
        }
    }

    function updateSoundLabel() {
        text('sound', sound ? 'Sound on' : 'Sound off');
        $('sound').setAttribute('aria-pressed', String(sound));
    }

    // ── captain commentary, spoken by the device that drives the game ──
    function updateVoiceLabel() {
        text('voice', voiceOn ? 'Voice on' : 'Voice off');
        $('voice').setAttribute('aria-pressed', String(voiceOn));
    }

    // Voices, ranking and iOS unlocking live in bouncingbabies-sound.js.
    function say(line) {
        if (voiceOn) BBSound.say(line);
    }

    function primeSpeech() {
        BBSound.prime();
    }

    // the name this device's player goes by: what they typed, else "You"
    function myName() {
        return String(typeof savedName === 'function' ? savedName() : '').trim().slice(0, 16) || 'You';
    }

    function playSolo() {
        if (solo || room.mode) return;
        solo = true;
        unlock();
        start();
    }

    // ── the standardised home screen (the same four cards as the party games) ──
    const ui = {
        name: savedName().slice(0, 16),
        code: (new URLSearchParams(location.search).get('room') || '').slice(0, 4).toUpperCase(),
        vcode: watchCode   // a ?tv= link carries the room, so the scoreboard field never starts blank
    };
    const fromQR = /^[A-Z]{4}$/.test(ui.code);
    let qrSilent = fromQR;   // true until a role chip is tapped on a ?room= page
    window.bb = ui;

    function escAttr(value) {
        return String(value ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    }

    // The room-code field comes from common.js (data-room-code hooks and all); a stale
    // cached common.js falls back to identical local markup.
    function codeField(o) {
        if (typeof roomCodeInputHTML === 'function') return roomCodeInputHTML(o);
        return `<input id="${o.id}" type="text" maxlength="4" placeholder="4-letter code" data-room-code="${o.role}"` +
            ` value="${escAttr(o.value)}" autocapitalize="characters" autocomplete="off" spellcheck="false"` +
            ` style="text-transform:uppercase; letter-spacing:.3em"` +
            ` oninput="${o.setter}=this.value=this.value.toUpperCase()"` +
            (o.onEnter ? ` onkeydown="if(event.key==='Enter'){${o.onEnter}}"` : '') + `>`;
    }

    function joinRoom() {
        const name = ui.name.trim();
        if (!name || !/^[A-Z]{4}$/.test(ui.code)) {
            text('notice', 'Enter your name and the room code.');
            return;
        }
        if (!solo && !room.mode) room.join(ui.code, name, 'player', myLogo);
    }

    window.bbJoin = joinRoom;
    window.bbWatch = () => {
        if (!/^[A-Z]{4}$/.test(ui.vcode)) {
            text('notice', 'Enter a room code.');
            return;
        }
        if (!solo) { unlock(); room.join(ui.vcode, ui.name || 'TV', 'viewer'); }
    };

    // Twelve faces and "Show other faces", from common.js. Painted into its own box so
    // a reshuffle leaves the name being typed alone.
    function paintFaces() {
        const box = $('faces');
        if (!box) return;
        box.innerHTML = typeof avatarPicker === 'function'
            ? avatarPicker({ store: 'bouncingbabies', current: myLogo, pool: FACES, cls: 'logo' })
            : `<div class="avrow">${LOGOS.map(l => `<div class="logo${l === myLogo ? ' sel' : ''}" onclick="pickAvatar('${l}')">${l}</div>`).join('')}</div>`;
    }
    window.pickAvatar = face => {
        myLogo = face;
        if (typeof saveAvatar === 'function') saveAvatar(face);
        try { localStorage.setItem('bouncingbabies-logo', face); } catch (_) {}
        paintFaces();
    };
    window.render = paintFaces;   // common.js calls this after "Show other faces"

    function renderMenu() {
        const tvCard = `
        <div class="card">
            <div class="slbl">TV / Big Screen</div>
            <button type="button" id="host-tv" class="primary">📺 Host the party on this TV</button>
            <p class="help" style="text-align:center; margin:0">Shows a big QR code to join — the first player’s phone gets the start button</p>
            <hr>
            <label>…or watch an existing room on this screen
                ${codeField({ role: 'viewer', id: 'menu-vcode', value: ui.vcode, setter: 'bb.vcode', onEnter: 'bbWatch()' })}
            </label>
            <button type="button" id="watch-tv">📺 Watch this room</button>
        </div>`;
        const youCard = `
        <div class="card">
            <div class="slbl">Who are you?</div>
            <label>Player name
                <input id="pilot" type="text" maxlength="16" placeholder="Enter name" data-save-name value="${escAttr(ui.name)}"
                    autocomplete="nickname" style="text-transform:none" oninput="bb.name=this.value">
            </label>
            <div id="faces"></div>
        </div>`;
        const joinCard = `
        <div class="card${fromQR && qrSilent ? ' highlight' : ''}">
            <div class="slbl">Join a game</div>
            <label>Room code
                ${codeField({ role: 'player', id: 'menu-code', value: ui.code, setter: 'bb.code', onEnter: 'bbJoin()' })}
            </label>
            <button type="button" id="join-btn" class="primary">📱 Join with your phone</button>
        </div>`;
        const hostCard = `
        <div class="card">
            <div class="slbl">Start a game</div>
            <button type="button" id="host-play-btn" class="primary">🗣️ Host &amp; play on this phone</button>
            <p class="help">No TV handy? This phone hosts the game and joins in as a player.</p>
        </div>`;
        // The fourth THIS-DEVICE choice: solo needs no captain, no room, no
        // network — the same one-net rescue, alone.
        const soloCard = `
        <div class="card">
            <div class="slbl">This device</div>
            <button type="button" id="solo-btn" class="primary">🎮 Play solo</button>
            <p class="help">One firefighter, one net, on this screen — no network, no captain.</p>
        </div>`;
        // Ordering, promotion and the inert states come from common.js's homeCardsHTML,
        // exactly as in letterstorm/bigmouth; the role switch re-renders on 'dsh-role'.
        // On a ?room= link common.js already wrote role 'player', so homeCardsHTML
        // promotes Join and inerts Host/TV. Join stays highlighted while qrSilent.
        $('home-cards').innerHTML =
            (typeof roleSwitchHTML === 'function'
                ? roleSwitchHTML(qrSilent ? { current: 'player', roles: ['tv', 'phone', 'player', 'solo'] }
                    : { roles: ['tv', 'phone', 'player', 'solo'] })
                : '') +
            (typeof homeCardsHTML === 'function'
                ? homeCardsHTML({ tv: tvCard, you: youCard, join: joinCard, host: hostCard, solo: soloCard })
                : tvCard + youCard + joinCard + hostCard + soloCard);
        $('host-tv').onclick = () => { if (!solo && !room.mode) { unlock(); room.host(); } };
        $('watch-tv').onclick = window.bbWatch;
        $('join-btn').onclick = joinRoom;
        $('host-play-btn').onclick = () => {
            if (solo || room.mode) return;
            if (!ui.name.trim()) { text('notice', 'Enter your name.'); return; }
            unlock();
            room.hostAndPlay(ui.name, myLogo);
        };
        // The default card order shows the solo card only once the device picks
        // the solo role, so its button may legitimately be absent here.
        const soloButton = $('solo-btn');
        if (soloButton) soloButton.onclick = playSolo;
        paintFaces();
        if (fromQR) $('pilot').focus();
        text('notice', '');
    }
    renderMenu();
    // A self-playing demo under the title - not on a join link, where the form matters.
    if (fromQR) $('marquee').hidden = true;
    else BBArt.attract($('marquee'));
    // The scoreboard link opens in TV layout at once; with a valid code it
    // also joins the room as a watching TV, so a second screen goes straight
    // to the scoreboard.
    if (watchParam !== null) {
        document.body.classList.add('tv');
        if (watching && !solo && !room.mode) {
            unlock();
            // Swap the menu for the connecting card at once — before the first dial, not
            // after it fails — then dial; show() takes it from there on every outcome.
            document.body.classList.add('watching');
            $('menu').hidden = true;
            $('watching').hidden = false;
            watchSince = Date.now();
            $('watch-retry').onclick = watchRetryNow;
            $('watch-cancel').onclick = watchGiveUp;
            watchDial();
        }
    }
    // Tapping a role chip commits it — from then on the page behaves like a
    // normal open (the remembered role drives promotion and inert states).
    window.addEventListener('dsh-role', () => { if (!room.mode && !solo) { qrSilent = false; renderMenu(); } });
    if (tvSim) start();
    else if (playerSim) { solo = true; start(); }

    $('qr-library').addEventListener('load', () => { if (room.mode === 'tv' || room.mode === 'viewer') room.qr($('qr')); });
    $('start').onclick = $('again').onclick = () => send({ type: 'start', skipIntro: alwaysSkip });
    $('sound').onclick = () => {
        sound = !sound;
        BBSound.setSound(sound);
        try { localStorage.setItem('bouncingbabies-sound', sound ? 'on' : 'off'); } catch (_) {}
        updateSoundLabel();
    };
    updateSoundLabel();
    BBSound.setSound(sound);
    $('music').onclick = () => {
        musicPref = musicOn() ? 'off' : 'on';
        try { localStorage.setItem('bouncingbabies-music', musicPref); } catch (_) {}
        unlock();
        updateMusicLabel();
    };
    updateMusicLabel();
    $('voice').onclick = () => {
        voiceOn = !voiceOn;
        primeSpeech();
        if (!voiceOn) BBSound.hush();
        if (voiceOn) say('Commentary on');
        try { localStorage.setItem('bouncingbabies-voice', voiceOn ? 'on' : 'off'); } catch (_) {}
        updateVoiceLabel();
    };
    updateVoiceLabel();
    $('intro-skip').onclick = () => {
        if (room.mode === 'phone') send({ type: 'skip_intro' });
        else skipIntro();
    };
    $('intro-always').onchange = event => {
        alwaysSkip = event.target.checked;
        try { localStorage.setItem('bouncingbabies-intro', alwaysSkip ? 'off' : 'on'); } catch (_) {}
    };

    // The lane THIS device's net is in right now: the live world, never the last
    // published row. A keyframe is up to a round trip stale, and a second quick
    // tap computed from a stale lane is silently the first tap again - the net
    // could not cross two lanes in under two round trips.
    function myLane(self) {
        if (room.mode === 'phone') {
            const lane = localPilot ? localPilot.game.lane : null;
            if (lane !== null) return lane;
        } else {
            const mine = entries.find(p => p.id === (solo ? 'solo' : room.selfId));
            if (mine) return mine.game.lane;
        }
        return self.lane;
    }

    function nudge(delta) {
        // Trust this device's own sim, not a possibly-stale host row.
        if (room.mode === 'phone' || solo) {
            const pilot = localPilot || entries.find(p => p.owned === 'local') || entries[0];
            if (!pilot || phase !== 'playing' || pilot.game.phase !== 'playing') return;
            const current = pilot.game.lane;
            const lane = Math.max(0, Math.min(2, current + delta));
            if (lane !== current) send({ type: 'lane', lane });
            return;
        }
        const self = view.rows?.find(p => p.id === (room.mode === 'host' ? room.selfId : view.self));
        if (!self || view.phase !== 'playing' || self.status !== 'playing') return;
        const current = myLane(self);
        const lane = Math.max(0, Math.min(2, current + delta));
        if (lane !== current) send({ type: 'lane', lane });
    }

    for (const button of pads) {
        const delta = Number(button.dataset.delta);
        button.onpointerdown = event => {
            if (event.button !== 0) return;
            button.classList?.add('pressed');
            nudge(delta);
        };
        button.onpointerup = button.onpointercancel = button.onpointerleave = () => button.classList?.remove('pressed');
        button.onclick = event => { if (event.detail === 0) nudge(delta); };
    }

    document.addEventListener('keydown', event => {
        if (event.target.matches('input') || event.repeat) return;
        if (event.code === 'Space' && event.target.matches('button, a')) return;
        if (event.code === 'Space' && !$('menu').hidden && !solo && !room.mode) {
            event.preventDefault();
            playSolo();
        } else if (event.code === 'Space' && view.phase === 'results' && room.mode !== 'tv') {
            event.preventDefault();
            if (performance.now() >= againAt) send({ type: 'start' });
        } else if (!$('pad').hidden) {
            const self = view.rows.find(p => p.id === (solo ? 'solo' : room.mode === 'host' ? room.selfId : view.self));
            const digit = /^(?:Digit|Numpad)([123])$/.exec(event.code);
            const current = myLane(self);
            const lane = digit ? Number(digit[1]) - 1 : event.code === 'ArrowLeft' ? Math.max(0, current - 1)
                : event.code === 'ArrowRight' ? Math.min(2, current + 1) : null;
            if (lane !== null) {
                event.preventDefault();
                send({ type: 'lane', lane });
            }
        }
    });

    function frame(now) {
        soundtrack();
        // step() no longer cares how time is sliced, so a slow frame can be stepped
        // whole (up to a tab-switch guard) instead of running the sim slow.
        const dt = Math.min(.1, (now - (previousFrame || now)) / 1000);
        previousFrame = now;
        const sounds = new Set();
        // A device steps only the pilots it owns. Everyone else's rescue is exactly what
        // they last reported, and big screens replay it a moment late.
        const elapsed = Math.max(0, Math.min(10, (now - (frameWall || now)) / 1000));
        frameWall = now;
        if (phase === 'playing' && entries.length) {
            const seats = (room.mode === 'viewer' || room.mode === 'phone') ? [] : room.roster();
            let changed = false;
            for (const pilot of entries) {
                const seat = seats.find(p => p.id === pilot.id);
                pilot.online = solo || simulation || room.mode === 'phone' || room.mode === 'viewer' || Boolean(seat?.online);
                if (!active(pilot)) continue;
                if (!pilot.online) {
                    if (seat?.awaySince != null && now - seat.awaySince >= RetroRooms.AWAY_LIMIT) {
                        pilot.forfeit = true;
                        changed = true;
                    }
                } else if (pilot.owned === 'local') {
                    // In a room your rescue carries on while you look away, like everyone's.
                    const events = BouncingBabies.step(pilot.game, room.mode ? elapsed : dt);
                    for (const event of events) sounds.add(event);
                    const label = (solo ? '' : (pilot.logo ? pilot.logo + ' ' : '')) + pilot.name;
                    const bounces = events.filter(event => event === 'bounce').length;
                    let line = null;
                    let notable = null;
                    if (events.includes('won')) { line = label + ' cleared wave 5!'; notable = 'won'; }
                    else if (events.includes('over')) { line = label + ' is out — ' + pilot.game.saved + ' rescued'; notable = 'over'; }
                    else if (bounces >= 3) line = label + ' triple-bounced!';
                    else if (bounces >= 2) line = label + ' double-bounced!';
                    else if (events.includes('miss')) {
                        notable = 'miss';
                        line = solo
                            ? 'Miss! Time penalty — ' + pilot.game.chances + ' chance' + (pilot.game.chances === 1 ? '' : 's') + ' left'
                            : label + ' missed — delayed · ' + pilot.game.chances + ' left';
                    } else if (events.includes('wave')) notable = 'wave';
                    if (solo && pilot.game.wave !== soloWave) {
                        soloWave = pilot.game.wave;
                        line = 'Wave ' + pilot.game.wave + (pilot.game.zigzag ? ' — zig-zag!' : (pilot.game.wave === 5 ? ' — finale' : ''));
                    }
                    if (line && line !== comment && (solo || room.mode === 'host' || room.mode === 'tv')) {
                        comment = line;
                        commentSeq++;
                    }
                    if (notable || now - (pilot.reported || 0) > REPORT_MS) snapshot(pilot, notable);
                } else if (room.mode === 'tv' || room.mode === 'host') {
                    // a phone that stops reporting is not waited for, however open its connection
                    pilot.heard = pilot.heard || performance.now();
                    if (performance.now() - pilot.heard > RetroRooms.AWAY_LIMIT) {
                        pilot.forfeit = true;
                        changed = true;
                    }
                }
                // Bots play like people: they only react as the baby nears the
                // net, and each occasionally misreads a catch — Rory is the most
                // distractible. Ace, the first, never misses but has only a person's
                // hands (BouncingBabies.autoplay), so the demo shows every wave. The wrong-lane misses
                // keep an attract demo honest, and tvSim ends the round when
                // anyone runs out of chances, so the demo loops.
                if (pilot.bot && pilot.slot === 0) BouncingBabies.autoplay(pilot.game, pilot.hands || (pilot.hands = {}));
                else if (pilot.bot) {
                    if (!pilot.ai) pilot.ai = { skill: [0.04, 0.07, 0.11, 0.16][pilot.slot] ?? 0.1, baby: null, leg: -1, target: 0 };
                    const ai = pilot.ai;
                    const next = pilot.game.babies.filter(b => b.leg < 3)
                        .sort((a, b) => (a.start + a.legMs[a.leg]) - (b.start + b.legMs[b.leg]))[0];
                    if (!next) ai.baby = null;
                    else if (ai.baby !== next || ai.leg !== next.leg) {
                        ai.baby = next;
                        ai.leg = next.leg;
                        const distracted = Math.random() < ai.skill;
                        ai.target = distracted ? (next.leg + 1 + Math.floor(Math.random() * 2)) % 3 : next.leg;
                    }
                    if (ai.baby && pilot.game.time >= ai.baby.start + ai.baby.legMs[ai.baby.leg] - .32) {
                        BouncingBabies.move(pilot.game, ai.target);
                    }
                }
                if (!simulation && pilot.game.saved > top) {
                    top = pilot.game.saved;
                    try { localStorage.setItem('bouncingbabies-best', String(top)); } catch (_) {}
                }
            }
            // First pilot to clear wave 5 ends the round for EVERYONE — misses
            // delay a pilot's schedule, so a clean run usually gets there first
            // and the rest never finish. Also ends when nobody is still playing.
            // TV sim plays on as bots drop out, until one clears wave 5 (or all are out);
            // player sim ends when the human is done.
            const someoneWon = entries.some(p => p.game.phase === 'won');
            // Room host (TV / host-and-play / solo / sim) owns phase transitions.
            // Phones only report; they follow host views into results.
            const isRoomHost = solo || simulation || room.mode === 'tv' || room.mode === 'host';
            const roundOver = simulation
                ? (tvSim ? (someoneWon || !entries.some(active)) : playerSim && !entries.some(p => !p.bot && active(p)))
                : isRoomHost && decided(performance.now());
            // a big screen's other pilots make their noises from the replay
            const shown = room.mode === 'tv' || room.mode === 'viewer'
                ? entries.map(p => p.owned === 'local' ? p : { ...p, game: replayed(p, sounds) })
                : entries;
            if (bigScreen()) for (const pilot of shown) reel?.note(pilot.id, pilot.game);
            if (roundOver && isRoomHost && !wonPlayed) sounds.add('win');
            if (room.mode === 'phone' && someoneWon && !wonPlayed) { sounds.add('win'); wonPlayed = true; }
            if (isRoomHost) wonPlayed = roundOver;
            sounds.forEach(beep);
            if (isRoomHost && roundOver) {
                phase = 'results';
                room.prune();
                changed = true;
            }
            if (isRoomHost) {
                if (changed) publish();
                else if (phase === 'playing' && performance.now() - lastFull >= KEYFRAME_MS) publish();
            }
            if (solo || room.mode === 'host') {
                const mine = entries.find(p => p.owned === 'local') || entries.find(p => p.id === (solo ? 'solo' : room.selfId)) || entries[0];
                draw(localCtx, mine.game);
                if (view.phase === 'playing') text('scoreline', scoreText(rowFor(mine)));
            } else if (room.mode === 'phone') {
                const mine = localPilot || entries[0];
                if (mine) {
                    draw(localCtx, mine.game);
                    if (view.phase === 'playing' && !$('pad').hidden) text('scoreline', scoreText(rowFor(mine)));
                }
            }
            else renderBoards(shown, pilot => active(pilot) && !pilot.online ? 'Reconnecting…' : label(rowFor(pilot)), draw);
        }
        if (view.phase === 'intro') {
            if (briefing) {
                const moved = briefing.tick(performance.now());
                if (moved === 'done') endIntro();
                else if (moved) { introScene = briefing.scene; publish(); }
            }
            if (view.phase === 'intro') {
                BBIntro.render(localCtx, view.intro || 0, { sounds: briefing !== null });
            }
        }
        if (finale) drawEnding(performance.now());
        requestAnimationFrame(frame);
    }
    if (!simulation && watchParam === null) room.resume?.(myLogo);   // a refreshed phone walks back in
    requestAnimationFrame(frame);
})();
