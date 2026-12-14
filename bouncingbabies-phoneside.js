// Bouncing Babies — PHONE-SIDE authority experiment.
// Each pilot's device owns and steps its own BouncingBabies sim. The host only
// keeps shared room state (roster, start seed, first-to-wave-5 ends the round)
// and displays boards from progress reports. No BBMirror: taps never wait on RTT.
//
// Bindings used by the shared Web Audio oscillator in audio.js.
let AC;
let sfxGain;

(() => {
    const $ = id => document.getElementById(id);
    const { WIDTH, HEIGHT, NET, POSITIONS } = BouncingBabies;
    const localCtx = $('field').getContext('2d');
    const renderBoards = RetroRooms.makeBoards($('boards'), WIDTH, HEIGHT, pilot => (pilot.logo ? pilot.logo + ' ' : '') + pilot.name);
    const pads = [...$('pad').querySelectorAll('button')];
    const magenta = '#ff55ef';
    const cyan = '#55f5ff';
    const white = '#fff8ff';
    const floor = 191;
    const pixelColors = { m: magenta, c: cyan, w: white, d: '#34142f' };
    const fire = [
        '.....m......', '.....mm.....', '......mm.m..', '..m...mmmm..',
        '..mm..mmmm..', '..mmm.mmwmm.', '.mmmmmmwwmm.', '.mmwmmwwwmm.',
        'mmmmwwwwmmm.', '.mmmmwmmmm..', '..mmmmmmm...'
    ];
    const child = [
        '.......ww...', '......wmmw..', '......wwww..', '...wwwwww...',
        '.wwmwwwwwcw.', '.mmwwwmww...', '...wwwwmww..', '...ww..www..'
    ];
    // The baby tumbles as it falls: four pixel-perfect quarter-turn frames,
    // cycled on a per-baby clock so each baby spins from its own launch.
    const spinFrames = (() => {
        const frames = [child];
        for (let turn = 0; turn < 3; turn++) {
            const rows = frames[frames.length - 1];
            const rotated = [];
            for (let c = 0; c < rows[0].length; c++) {
                let line = '';
                for (let r = rows.length - 1; r >= 0; r--) line += rows[r][c];
                rotated.push(line);
            }
            frames.push(rotated);
        }
        return frames;
    })();
    const reduced = typeof REDUCED !== 'undefined' && REDUCED;
    const firefighter = [
        '...mmmm....', '..mmmmmmm..', '..wwwwwwww.', '...wddw....',
        '...wwww....', '..ccccc....', '..cccccc...', '..ccccccccc',
        '..ccwwcc...', '...mmmmm...', '..mm..mm...', '..mm..mm...',
        '.mmm..mmm..'
    ];
    let solo = false;
    let entries = [];
    let phase = 'menu';
    let view = { phase: 'menu' };
    let top = 0;
    let sound = true;
    let voiceOn = true;      // spoken commentary for the device that drives the game
    let speechOK = false;    // primed inside a user gesture (iOS needs the grant)
    let spokenOver = false;
    let spokenSeq = 0;       // last comment the captain's device spoke
    let captainWave = 0;     // host-side: the captain's current wave, for wave calls
    let soloWave = 0;        // solo: this device's current wave
    let comment = null;      // host-side: the latest room commentary line
    let commentSeq = 0;
    let spokenStage = -1;    // last intro caption stage spoken, so each is said once
    let previousFrame = 0;
    // Phones and spectator TVs draw a replay of the host's world, not their own
    // guess at it - see bouncingbabies-mirror.js for why that is the whole fix.
    let mirror = null;         // unused in phone-side (kept so stray refs stay harmless)
    let round = 0;
    let raceSeed = 0;          // shared difficulty seed for the round (each phone sims it locally)
    let localRound = -1;       // last race round this phone adopted
    let localPilot = null;     // phone's authoritative pilot entry
    let lastProgress = 0;      // phone: last progress send
    let laneSeq = 0;
    let lastFull = 0;
    let publishTimer = null;
    let stepWall = 0;
    let pingAt = 0;
    let wonPlayed = false;
    const PUBLISH_MS = 250;    // while playing, full views go out no more often than this...
    const KEYFRAME_MS = 500;   // ...and no less often than this
    // The skippable pre-round tutorial and the per-player logos.
    let introGame = null;
    let introAt = 0;
    let alwaysSkip = false;
    let hostSkipIntro = false;   // the captain's always-skip pref, for TV-hosted rooms
    const LOGOS = ['🦊', '🐻', '🐸', '🦁', '🐼', '🐯', '🦄', '🐷'];
    let myLogo = '';

    try {
        voiceOn = localStorage.getItem('bouncingbabies-ps-voice') !== 'off';
        alwaysSkip = localStorage.getItem('bouncingbabies-ps-intro') === 'off';
        myLogo = localStorage.getItem('bouncingbabies-ps-logo') || '';
    } catch (_) {}
    if (!LOGOS.includes(myLogo)) myLogo = LOGOS[Math.floor(Math.random() * LOGOS.length)];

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
                : 'Connecting to scoreboard ' + watchCode + '…')
            : dialing
                ? (watchTries > 1 ? 'Still trying to reach room ' + watchCode + '… (attempt ' + watchTries + ')'
                    : 'Connecting to scoreboard ' + watchCode + '…')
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
        top = Math.max(0, Number(localStorage.getItem('bouncingbabies-ps-best')) || 0);
        sound = localStorage.getItem('bouncingbabies-ps-sound') !== 'off';
    } catch (_) {}

    function text(id, value) {
        const el = $(id);
        if (el.textContent !== value) el.textContent = value;
    }

    function unlock() {
        if (!sound || room.mode === 'phone') return;
        const Context = window.AudioContext || window.webkitAudioContext;
        if (!Context) return;
        try {
            if (!AC) {
                AC = new Context();
                sfxGain = AC.createGain();
                sfxGain.gain.value = .43;
                sfxGain.connect(AC.destination);
            }
            if (AC.state === 'suspended') AC.resume().catch(() => {});
        } catch (_) { /* A browser can play without Web Audio support. */ }
    }

    const notes = {
        jump: [[350, .07, 241, .077]],
        bounce: [[403, .10, 730, .20]],
        save: [[645, .14, 812, .17], [816, .20, 650, .15]],
        miss: [[205, .22, 70, .21]],
        wave: [[523, .10, 0, .15], [659, .10, 0, .15], [784, .2, 0, .15]],
        win: [[523, .11, 0, .16], [659, .11, 0, .16], [784, .11, 0, .16], [1047, .16, 0, .16], [784, .24, 0, .18]],
        over: [[392, .13, 0, .13], [294, .13, 0, .13], [196, .29, 0, .13]]
    };

    function beep(event) {
        if (!sound || AC?.state !== 'running') return;
        let when = 0;
        for (const [freq, dur, slide, vol] of notes[event]) {
            tone(freq, dur, { type: 'square', vol, slide, when, lp: 2250, attack: .004 });
            when += dur * .83;
        }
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

    function label(row) {
        const count = row.saved + ' saved · Wave ' + row.wave;
        return row.status === 'forfeit' ? count + ' · Disconnected' : count;
    }

    function show(state) {
        const before = view.phase;
        view = state;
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
        $('sound').hidden = remote;
        $('voice').hidden = room.mode === 'viewer' || (remote && state.self !== state.captain);
        $('lobby').hidden = !(tv || hostplay) || !lobby;
        $('remote-start').hidden = !(remote || hostplay) || !lobby;
        $('start').hidden = !captain;
        $('game').hidden = !(playing || (intro && room.mode !== 'viewer'));
        $('field').hidden = !(solo || hostplay || (remote && playing) || (intro && room.mode === 'tv'));
        $('boards').hidden = !tv || intro;
        $('pad').hidden = !catching;
        $('keys').hidden = tv;
        $('controller-name').hidden = !(remote || hostplay) || !self;
        $('results').hidden = !over;
        $('again').hidden = tv || !captain;
        $('result-hint').hidden = solo || simulation;
        $('standings').hidden = solo;
        // The skippable tutorial: on the display (or the captain's phone) while
        // it plays, and on the captain's device in the lobby to set Always skip.
        $('intro-ui').hidden = !((intro && (solo || hostplay || tv || (remote && captain)))
            || (lobby && (hostplay || (remote && captain))));
        $('intro-skip').hidden = !intro;
        $('intro-always').checked = alwaysSkip;
        if (lobby) {
            $('join-info').hidden = room.mode === 'viewer';
            const names = state.roster.map(p => (p.logo ? p.logo + ' ' : '') + p.name).join('  ·  ');
            text('roster', names || 'Waiting for players…');
            text('brief-roster', names);
            text('lobby-hint', lead ? lead.name + ' starts the rescue from their phone.' : 'Scan to join. Up to four players can rescue together — extra TVs can watch by entering the code.');
            text('start-hint', captain ? (hostplay || remote ? 'Your playfield is on this screen. Tap ← or → to move your net.'
                : 'Watch your playfield on the TV. Tap ← or → to move your net.')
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
        if (speaking && voiceOn && speechOK && state.comment && state.commentSeq > spokenSeq) {
            spokenSeq = state.commentSeq;
            say(state.comment);
        }        if (playing) {
            text('controller-name', self ? (self.logo ? self.logo + ' ' : '') + self.name : '');
            text('scoreline', self ? scoreText(self) : '');
            text('keys', !catching ? 'Rescue over. Waiting for the round to finish.'
                : hostplay || remote ? 'Tap ← or → to move the net.'
                : 'Press ← → to move the net.');
        }
        if (intro) text('scoreline', '');
        if (over) {
            const winner = !solo && state.rows.length && state.rows[0].status !== 'forfeit' ? state.rows[0] : null;
            const soloWon = solo && self && self.status === 'won';
            text('result-score', solo
                ? (soloWon
                    ? 'Rescue complete — wave 5 cleared · ' + self.saved + ' rescued · Best ' + state.top
                    : self.saved + ' rescued · Wave ' + self.wave + ' · Best ' + state.top)
                : winner
                    ? (winner.status === 'won'
                        ? '👑 ' + (winner.logo ? winner.logo + ' ' : '') + winner.name + ' clears wave 5 — ' + winner.saved + ' rescued'
                        : '👑 ' + (winner.logo ? winner.logo + ' ' : '') + winner.name + ' wins — ' + winner.saved + ' rescued · Wave ' + winner.wave)
                    : 'Rescue scores');
            text('result-hint', tv || !captain ? (lead ? lead.name + ' can start another rescue.'
                : 'Join room ' + room.code + ' to play again.') : '');
            if (!solo) RetroRooms.scorecard($('standings'),
                state.rows.map(row => ({ ...row, name: (winner && row.id === winner.id ? '👑 ' : '') + (row.logo ? row.logo + ' ' : '') + row.name })), label);
            if (speaking && voiceOn && speechOK && !spokenOver) {
                spokenOver = true;
                if (solo) say(soloWon ? 'Rescue complete — wave 5 cleared!' : 'Rescue over — ' + (self?.saved ?? 0) + ' rescued.');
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
    // Test hook: the phone's / spectator's replay, for the net simulator and unit checks.
    window.bbMirror = () => null; // phone-side has no host-replay mirror
    window.bbPhoneSide = true;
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
            || b.saved - a.saved || b.wave - a.wave || b.time - a.time);
        // `sims` is the keyframe mirrors rebuild a world from: wire() drops what is
        // history (and the ever-growing launch log), `t` is the host's sim clock for
        // spectators to measure arrivals against, `en` says which net moves it
        // already contains, and each pilot's `ack` tells a phone which taps landed.
        const state = { phase, roster, rows, top, captain: room.captain(), comment, commentSeq, round,
            raceSeed, phoneSide: true, t: simNow(), en: laneSeq,
            sims: entries.map(p => ({ id: p.id, slot: p.slot, name: p.name, logo: p.logo || '', forfeit: p.forfeit, ack: p.ack || 0,
                owned: p.owned || 'local',
                game: BouncingBabies.wire(p.game) })) };
        lastFull = performance.now();
        show(state);
        if (room.mode === 'tv' || room.mode === 'host') room.publish(state);
    }

    // The host's sim clock right now: the last step plus the wall time since it.
    function simNow() {
        const live = entries.filter(active);
        if (!live.length) return entries.length ? Math.max(...entries.map(p => p.game.time)) : 0;
        return Math.max(...live.map(p => p.game.time)) + Math.min(.05, Math.max(0, (performance.now() - stepWall) / 1000));
    }

    // Mid-round views are keyframes, not a news feed: a net move already went out
    // as its own tiny message, so coalesce the rest instead of re-sending every
    // pilot's world to everyone on every tap.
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
        const show = (room.mode === 'phone' || room.mode === 'host') && code;
        if (!show) {
            wrap.hidden = true;
            wrap.innerHTML = '';
            return;
        }
        wrap.hidden = false;
        wrap.innerHTML = joinInviteHTML(code);
    }

    const room = RetroRooms.connect('bouncingbabies-ps-', {
        accepting: () => phase !== 'playing', notice: message => text('notice', message),
        onRoster: bindRoster, onInput: command,
        onFrame(frame) {
            // Phone-side: no move/pong mirror traffic. Host may still broadcast
            // race-end nudges later; ignore unknown frames.
            if (!frame) return;
            if (frame.k === 'race_over' && room.mode === 'phone' && phase === 'playing') {
                // Host declared a winner — stop local run and show results on next view.
            }
        },
        onView(state) {
            show(state);
            top = Math.max(top, state.top ?? 0);
            if (room.mode === 'viewer') {
                // Spectator: draw whatever boards the host last published (progress snaps).
                phase = state.phase;
                if (state.sims && state.sims.length) {
                    entries = state.sims.map(s => ({
                        id: s.id, slot: s.slot, name: s.name, logo: s.logo || '',
                        forfeit: !!s.forfeit, online: true, owned: 'remote',
                        game: BouncingBabies.unwire(s.game)
                    }));
                }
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

    function ping() {
        const now = performance.now();
        if (now - pingAt < 400) return;
        pingAt = now;
        room.send({ type: 'sync', at: now });
    }

    function start() {
        let pilots;
        if (simulation) {
            pilots = [];
            const total = Math.max(1, simPlayers);
            for (let slot = 0; slot < total; slot++) {
                pilots.push({
                    id: playerSim && slot === 0 ? 'solo' : 'bot-' + slot,
                    name: playerSim && slot === 0 ? 'You' : (['Aster', 'Cleo', 'Finn', 'Rory'][slot] || 'Bot'),
                    logo: playerSim && slot === 0 ? myLogo : LOGOS[slot % LOGOS.length],
                    slot, bot: !(playerSim && slot === 0)
                });
            }
        } else {
            pilots = solo ? [{ id: 'solo', name: 'You', slot: 0 }] : room.roster().filter(p => p.online);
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
        entries = pilots.map(p => {
            const local = solo || simulation || p.bot
                || (room.mode === 'host' && p.id === self)
                || (room.mode === 'tv' && false);
            return {
                ...p, online: true, forfeit: false, ack: 0,
                owned: local ? 'local' : 'remote',
                game: BouncingBabies.create(seed)
            };
        });
        localPilot = entries.find(p => p.owned === 'local' && (solo || p.id === self)) || null;
        if (solo) localPilot = entries[0];
        captainWave = 0;
        soloWave = 0;
        comment = null;
        // The skippable tutorial plays just before the round, unless this
        // device (or the captain) has switched it off.
        if (simulation || (solo || room.mode === 'host' ? alwaysSkip : hostSkipIntro)) {
            phase = 'playing';
            publish();
        } else {
            beginIntro();
        }
    }

    function beginIntro() {
        phase = 'intro';
        introAt = performance.now();
        introGame = BouncingBabies.create(Math.floor(Math.random() * 2 ** 32));
        introGame.quota = 3;
        BouncingBabies.planWave(introGame);
        spokenStage = -1;
        // The spoken introduction: the title first, then one line per caption
        // stage, through the same voice toggle as the commentary.
        say('Bouncing Babies!');
        publish();
    }

    function endIntro() {
        if (phase !== 'intro') return;
        phase = 'playing';
        introGame = null;
        publish();
    }

    function command(id, msg, captain) {
        if (msg.type === 'skip_intro' && captain && phase === 'intro') {
            endIntro();
            return;
        }
        // Phone-side: lane taps are applied on the phone. The host only accepts
        // progress snapshots (and race-ending won/over already inside them).
        if (msg.type === 'progress' && (phase === 'playing' || phase === 'intro')) {
            const pilot = entries.find(p => p.id === id);
            if (!pilot || !msg.game) return;
            pilot.owned = 'remote';
            pilot.forfeit = false;
            pilot.game = BouncingBabies.unwire(msg.game);
            pilot.online = true;
            if (msg.name) pilot.name = msg.name;
            if (msg.logo) pilot.logo = msg.logo;
            // Commentary from remote events is best-effort via status fields.
            if (msg.event === 'won') {
                comment = (pilot.logo ? pilot.logo + ' ' : '') + pilot.name + ' cleared wave 5!';
                commentSeq++;
            } else if (msg.event === 'miss') {
                comment = (pilot.logo ? pilot.logo + ' ' : '') + pilot.name + ' missed — delayed · ' + (pilot.game.chances) + ' left';
                commentSeq++;
            } else if (msg.event === 'wave') {
                comment = 'Wave ' + pilot.game.wave + (pilot.game.zigzag ? ' — zig-zag!' : (pilot.game.wave === 5 ? ' — finale' : ''));
                commentSeq++;
            }
            queuePublish();
            return;
        }
        // Ignore lane on the host — phone already applied it. (Keeps old clients harmless.)
        if (msg.type === 'lane') return;
        if (msg.type === 'start' && captain && ['lobby', 'results'].includes(phase)) {
            hostSkipIntro = msg.skipIntro === true;
            start();
        }
    }

    function beginPhoneRace(state) {
        localRound = state.round;
        raceSeed = state.raceSeed;
        const me = state.roster?.find(p => p.id === state.self) || { id: state.self, name: 'You', slot: 0, logo: myLogo };
        localPilot = {
            id: state.self, name: me.name, slot: me.slot ?? 0, logo: me.logo || myLogo,
            online: true, forfeit: false, owned: 'local', ack: 0,
            game: BouncingBabies.create(raceSeed)
        };
        entries = [localPilot];
        phase = 'playing';
        lastProgress = 0;
        wonPlayed = false;
        soloWave = 0;
        sendProgress('join_race');
    }

    function sendProgress(event) {
        if (room.mode !== 'phone' || !localPilot || !localPilot.game) return;
        const g = localPilot.game;
        room.send({
            type: 'progress',
            name: localPilot.name,
            logo: localPilot.logo,
            event: event || null,
            game: BouncingBabies.wire(g)
        });
        lastProgress = performance.now();
    }

    function send(msg) {
        primeSpeech();
        if (room.mode === 'phone') {
            if (msg.type === 'lane') {
                // AUTHORITY: move the local sim immediately. Host only gets progress.
                if (!localPilot || phase !== 'playing') return;
                BouncingBabies.move(localPilot.game, msg.lane);
                sendProgress('lane');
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
                if (mine) BouncingBabies.move(mine.game, msg.lane);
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

    function say(text) {
        if (!voiceOn || !speechOK || typeof speechSynthesis === 'undefined' || document.hidden) return;
        try {
            speechSynthesis.cancel();
            // Never cancel and speak in the same tick — that wedges Chrome.
            setTimeout(() => {
                try {
                    const u = new SpeechSynthesisUtterance(text);
                    u.rate = 1; u.pitch = 1;
                    speechSynthesis.speak(u);
                } catch (_) { /* speech stays silent; the game carries on */ }
            }, 0);
        } catch (_) {}
    }

    // iOS grants permission to speak ONCE, only inside a user gesture. Call
    // this from every input path; the first tap anywhere spends one silent
    // utterance on it.
    function primeSpeech() {
        if (speechOK || typeof speechSynthesis === 'undefined') return;
        try {
            speechSynthesis.speak(new SpeechSynthesisUtterance(' '));
            speechOK = true;
        } catch (_) { /* speech stays off — say() guards anyway */ }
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

    function renderMenu() {
        const tvCard = `
        <div class="card">
            <div class="slbl">TV / Big Screen</div>
            <button type="button" id="host-tv" class="primary">📺 Host the party on this TV</button>
            <p class="help" style="text-align:center; margin:0">Shows a big QR code to join — the first player’s phone gets the start button</p>
            <hr>
            <label>…or show the scoreboard for an existing room
                ${codeField({ role: 'viewer', id: 'menu-vcode', value: ui.vcode, setter: 'bb.vcode', onEnter: 'bbWatch()' })}
            </label>
            <button type="button" id="watch-tv">📺 Open Scoreboard</button>
        </div>`;
        const youCard = `
        <div class="card">
            <div class="slbl">Who are you?</div>
            <label>Player name
                <input id="pilot" type="text" maxlength="16" placeholder="Enter name" data-save-name value="${escAttr(ui.name)}"
                    autocomplete="nickname" style="text-transform:none" oninput="bb.name=this.value">
            </label>
            <div class="logo-row">${LOGOS.map(l => `<button type="button" class="logo${l === myLogo ? ' on' : ''}" data-logo="${l}">${l}</button>`).join('')}</div>
        </div>`;
        const joinCard = `
        <div class="card${fromQR && qrSilent ? ' highlight' : ''}">
            <div class="slbl">Join a game</div>
            <label>Room code
                ${codeField({ role: 'player', id: 'menu-code', value: ui.code, setter: 'bb.code', onEnter: 'bbJoin()' })}
            </label>
            <button type="button" id="join-btn">📱 Join with your phone</button>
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
            <p class="help">One firefighter, one net, on this screen — phone-side solo (local sim).</p>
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
        for (const button of $('home-cards').querySelectorAll('.logo')) {
            button.onclick = () => {
                myLogo = button.dataset.logo;
                try { localStorage.setItem('bouncingbabies-ps-logo', myLogo); } catch (_) {}
                for (const other of $('home-cards').querySelectorAll('.logo')) other.classList.toggle('on', other === button);
            };
        }
        if (fromQR) $('pilot').focus();
        text('notice', '');
    }
    renderMenu();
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
    setInterval(() => {
        // A phone re-measures its up-link every couple of seconds - but only while
        // the heartbeat timer is on, so a silenced phone (the shared stopHeartbeat)
        // really does fall silent and the host stops counting it, exactly like the
        // self-contained games. Spectator TVs need no ping: they time the keyframes
        // that arrive anyway.
        if (room.mode === 'phone' && (typeof _hbTimer !== 'undefined' && _hbTimer)) ping();
    }, 2000);
    if (tvSim) start();
    else if (playerSim) { solo = true; start(); }

    $('qr-library').addEventListener('load', () => { if (room.mode === 'tv') room.qr($('qr')); });
    $('start').onclick = $('again').onclick = () => send({ type: 'start', skipIntro: alwaysSkip });
    $('sound').onclick = () => {
        sound = !sound;
        if (sfxGain) sfxGain.gain.value = sound ? .43 : 0;
        if (sound) unlock();
        try { localStorage.setItem('bouncingbabies-ps-sound', sound ? 'on' : 'off'); } catch (_) {}
        updateSoundLabel();
    };
    updateSoundLabel();
    $('voice').onclick = () => {
        voiceOn = !voiceOn;
        primeSpeech();
        if (voiceOn) say('Commentary on');
        try { localStorage.setItem('bouncingbabies-ps-voice', voiceOn ? 'on' : 'off'); } catch (_) {}
        updateVoiceLabel();
    };
    updateVoiceLabel();
    $('intro-skip').onclick = () => {
        if (room.mode === 'phone') send({ type: 'skip_intro' });
        else endIntro();
    };
    $('intro-always').onchange = event => {
        alwaysSkip = event.target.checked;
        try { localStorage.setItem('bouncingbabies-ps-intro', alwaysSkip ? 'off' : 'on'); } catch (_) {}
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
        // Phone-side: trust the local sim, not a possibly-stale host row.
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
        button.onpointerdown = event => { if (event.button === 0) nudge(delta); };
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
            send({ type: 'start' });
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

    function draw(ctx, game) {
        function rect(x, y, width, height, color) {
            ctx.fillStyle = color;
            ctx.fillRect(Math.round(x), Math.round(y), width, height);
        }

        function sprite(pattern, x, y, mirror = false) {
            for (const [r, row] of pattern.entries()) {
                for (let c = 0; c < row.length; c++) {
                    const color = pixelColors[row[c]];
                    if (color) rect(x + (mirror ? row.length - c - 1 : c), y + r, 1, 1, color);
                }
            }
        }

        function caption(label, x, y, color = white, size = 9, align = 'left') {
            ctx.font = 'bold ' + size + 'px monospace';
            ctx.textAlign = align;
            ctx.fillStyle = color;
            ctx.fillText(label, x, y);
        }

        function building(time, wave) {
            rect(0, 27, 24, floor - 27, magenta);
            rect(0, 27, 24, 2, white);
            rect(23, 28, 1, floor - 28, white);
            for (const y of [39, 65, 91, 117, 143]) {
                rect(0, y, 23, 15, white);
                rect(0, y + 1, 22, 13, '#000');
                const burning = y === 65 || (Math.floor(time * 3 + y + wave) % 6 < 3);
                if (burning) sprite(fire, 5 + Math.floor(time * 8 + y) % 5, y + 1, Math.floor(time * 5 + y) % 2 === 0);
            }
            sprite(fire, 5 + Math.floor(time * 7) % 5, 16, Math.floor(time * 4) % 2 === 0);
        }

        function ambulance(time) {
            // A proper ambulance: white box body, cab window, a medical cross
            // on the patient area, and a flashing roof light bar — no pole
            // beacon, so it stops reading as a fire truck.
            rect(281, 157, 39, 25, white);
            rect(294, 178, 26, 6, magenta);
            rect(285, 162, 12, 13, '#140d17');
            rect(285, 176, 36, 1, magenta);
            rect(307, 152, 9, 3, Math.floor(time * 5) % 2 ? cyan : white);
            rect(304, 155, 15, 1, magenta);
            rect(301, 180, 17, 9, magenta);
            rect(299, 182, 21, 5, magenta);
            rect(303, 182, 13, 5, '#000');
            rect(307, 183, 5, 3, white);
            rect(308, 163, 7, 3, magenta);
            rect(310, 161, 3, 7, magenta);
        }
        const { time, lane, babies, effects, wave, saved, chances } = game;
        rect(0, 0, WIDTH, HEIGHT, '#000');
        building(time, wave);
        ambulance(time);
        rect(0, floor, WIDTH, 1, white);
        for (let i = 0; i < chances; i++) sprite(child, 31 + i * 16, 5);
        caption('WAVE ' + String(wave).padStart(2, '0'), 130, 12, cyan);
        caption('SAVED ' + String(saved).padStart(3, '0'), 311, 12, white, 9, 'right');
        for (let i = 0; i < 3; i++) {
            const x = POSITIONS[i + 1].x;
            const active = i === lane;
            rect(x - 16, floor + 1, 32, 1, active ? cyan : '#63345d');
        }
        const x = POSITIONS[lane + 1].x;
        sprite(firefighter, x - 28, 177);
        sprite(firefighter, x + 17, 177, true);
        const bounce = effects.some(e => e.kind === 'bounce' && e.lane === lane && time - e.at < .12);
        rect(x - 18, NET, 36, 1, magenta);
        rect(x - 12, NET + (bounce ? 3 : 1), 24, 1, white);
        for (const baby of babies) {
            const p = BouncingBabies.pointFor(baby, time);
            // A mirror that was corrected shows the baby gliding to its true place, not jumping.
            const glide = game.shift && game.shift[baby.born];
            if (glide) {
                const k = Math.exp(-(time - glide.at) / .12);
                if (k < .02) delete game.shift[baby.born];
                else { p.x += glide.dx * k; p.y += glide.dy * k; }
            }
            // ~1.25 spins a second, from each baby's own launch. The tumble is
            // core game animation, so it always spins (reduced-motion only
            // calms the decorative splat effects).
            const frame = spinFrames[Math.floor((time - (baby.born ?? baby.start)) * 5) % 4];
            sprite(frame, p.x - Math.round(frame[0].length / 2), p.y - Math.round(frame.length / 2));
        }
        for (const effect of effects) {
            const cx = POSITIONS[effect.lane + 1].x;
            if (effect.kind === 'miss') {
                caption('MISS', cx, 158, magenta, 9, 'center');
                // Time penalty is the race cost — show it next to the splat so
                // players learn misses delay the wave, not only spend a chance.
                if (time - effect.at < .55) caption('+TIME', cx, 148, cyan, 8, 'center');
                // Cartoon splat: the baby tumbles off the net, flattens with a
                // dust puff, and sits dazed under orbiting dizzy stars.
                const age = time - effect.at;
                if (age < .15) {
                    const f = age / .15;
                    const y = NET - 7 + (floor - 7 - (NET - 7)) * f * f;
                    sprite(spinFrames[Math.floor(age * 26) % 4], cx - 6, Math.round(y));
                } else if (age < .26) {
                    const flat = ['..wwwwwwwwww..', 'wwwwwwwwwwwwww', 'wwwwwwwwwwwwww'];
                    sprite(flat, cx - 7, floor - 9);
                    for (const [dx, dy] of [[-10, -1], [10, -1], [-7, 1], [7, 1]]) {
                        rect(cx + dx, floor - 8 + dy, 2, 2, '#cfc3d8');
                    }
                } else if (!reduced) {
                    ctx.save();
                    ctx.globalAlpha = Math.max(0, 1 - (age - .26) / .3);
                    const flat = ['..wwwwwwwwww..', 'wwwwwwwwwwwwww', 'wwwwwwwwwwwwww'];
                    sprite(flat, cx - 7, floor - 9);
                    for (let s = 0; s < 3; s++) {
                        const ang = age * 9 + s * 2.1;
                        const sx = cx + Math.round(Math.cos(ang) * 9);
                        const sy = floor - 14 + Math.round(Math.sin(ang) * 4);
                        rect(sx, sy - 1, 1, 3, s % 2 ? magenta : cyan);
                        rect(sx - 1, sy, 3, 1, s % 2 ? magenta : cyan);
                    }
                    ctx.restore();
                } else {
                    const flat = ['..wwwwwwwwww..', 'wwwwwwwwwwwwww', 'wwwwwwwwwwwwww'];
                    sprite(flat, cx - 7, floor - 9);
                }
            } else if (time - effect.at < .20) {
                rect(cx - 9, NET - 4, 2, 2, cyan);
                rect(cx + 8, NET - 5, 2, 2, white);
            }
        }
        if (game.phase === 'won') caption('RESCUE COMPLETE', WIDTH / 2, 83, cyan, 16, 'center');
        else if (game.phase === 'over') caption('RESCUE OVER', WIDTH / 2, 83, magenta, 16, 'center');
        else if (game.launched === 0) {
            const tag = game.zigzag ? ' · ZIGZAG' : (wave === 5 ? ' · FINALE' : '');
            caption(wave === 1 ? 'READY' : 'WAVE ' + wave + tag, WIDTH / 2, 83, cyan, 14, 'center');
        }
    }

    function fieldCaption(label, x, y, color, size) {
        localCtx.font = 'bold ' + size + 'px monospace';
        localCtx.textAlign = 'center';
        localCtx.fillStyle = color;
        localCtx.fillText(label, x, y);
    }

    function frame(now) {
        // step() no longer cares how time is sliced, so a slow frame can be stepped
        // whole (up to a tab-switch guard) instead of running the sim slow.
        const dt = Math.min(.1, (now - (previousFrame || now)) / 1000);
        previousFrame = now;
        const sounds = new Set();
        // Phone-side: the phone always steps its own pilot; host steps only
        // locally-owned seats; viewer just paints last progress snaps (and may
        // step them for smooth display between reports).
        if ((phase === 'playing' || phase === 'intro') && entries.length) {
            const seats = (room.mode === 'viewer' || room.mode === 'phone') ? [] : room.roster();
            let changed = false;
            for (const pilot of entries) {
                const seat = seats.find(p => p.id === pilot.id);
                pilot.online = solo || simulation || room.mode === 'phone' || room.mode === 'viewer' || Boolean(seat?.online);
                if (!active(pilot)) continue;
                if (pilot.online) {
                    // owned==='local' means this device is authority for that pilot.
                    // owned==='remote' means we only display (and may step for smoothness
                    // between progress snaps on the TV/host).
                    const ownLocal = pilot.owned === 'local';
                    const displayStep = pilot.owned === 'remote'
                        && (room.mode === 'viewer' || room.mode === 'tv' || room.mode === 'host');
                    if (ownLocal || displayStep) {
                        const events = BouncingBabies.step(pilot.game, dt);
                        for (const event of events) sounds.add(event);
                        if (ownLocal) {
                            const label = (solo ? '' : (pilot.logo ? pilot.logo + ' ' : '')) + pilot.name;
                            const bounces = events.filter(event => event === 'bounce').length;
                            let line = null;
                            let progressEvent = null;
                            if (events.includes('won')) { line = (solo ? 'You' : label) + ' cleared wave 5!'; progressEvent = 'won'; }
                            else if (events.includes('over')) { line = label + ' is out — ' + pilot.game.saved + ' rescued'; progressEvent = 'over'; }
                            else if (bounces >= 3) line = label + ' triple-bounced!';
                            else if (bounces >= 2) line = label + ' double-bounced!';
                            else if (events.includes('miss')) {
                                progressEvent = 'miss';
                                line = solo
                                    ? 'Miss! Time penalty — ' + pilot.game.chances + ' chance' + (pilot.game.chances === 1 ? '' : 's') + ' left'
                                    : label + ' missed — delayed · ' + pilot.game.chances + ' left';
                            } else if (events.includes('wave')) {
                                progressEvent = 'wave';
                            }
                            if (solo && pilot.game.wave !== soloWave) {
                                soloWave = pilot.game.wave;
                                line = 'Wave ' + pilot.game.wave + (pilot.game.zigzag ? ' — zig-zag!' : (pilot.game.wave === 5 ? ' — finale' : ''));
                            } else if (!solo && ownLocal && pilot.game.wave !== captainWave && (room.mode === 'host' || room.mode === 'tv')) {
                                // local host seat wave calls
                            }
                            if (line && line !== comment && (solo || room.mode === 'host' || room.mode === 'tv')) {
                                comment = line;
                                commentSeq++;
                            }
                            // Phone reports progress on notable events and on a tick.
                            if (room.mode === 'phone') {
                                if (progressEvent || performance.now() - lastProgress > 120) sendProgress(progressEvent);
                            }
                        }
                    }
                } else if (seat?.awaySince != null && now - seat.awaySince >= RetroRooms.AWAY_LIMIT) {
                    pilot.forfeit = true;
                    changed = true;
                }
                // Bots play like people: they only react as the baby nears the
                // net, and each occasionally misreads a catch — Aster is the
                // steadiest, Rory the most distractible. The wrong-lane misses
                // keep an attract demo honest, and tvSim ends the round when
                // anyone runs out of chances, so the demo loops.
                if (pilot.bot) {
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
                    try { localStorage.setItem('bouncingbabies-ps-best', String(top)); } catch (_) {}
                }
            }
            // First pilot to clear wave 5 ends the round for EVERYONE — misses
            // delay a pilot's schedule, so a clean run usually gets there first
            // and the rest never finish. Also ends when nobody is still playing.
            // TV sim ends if any bot drops out so the attract loop turns over;
            // player sim ends when the human is done.
            const someoneWon = entries.some(p => p.game.phase === 'won');
            const roundOver = simulation
                ? (tvSim ? (someoneWon || entries.some(p => !active(p))) : playerSim && !entries.some(p => !p.bot && active(p)))
                : (someoneWon || !entries.some(active));
            // Room host (TV / host-and-play / solo / sim) owns phase transitions.
            // Phones only report progress; they follow host views into results.
            const isRoomHost = solo || simulation || room.mode === 'tv' || room.mode === 'host';
            if (isRoomHost) stepWall = performance.now();
            if (roundOver && isRoomHost && !wonPlayed) sounds.add('win');
            if (roundOver && room.mode === 'phone' && someoneWon && !wonPlayed) sounds.add('win');
            if (isRoomHost) wonPlayed = roundOver;
            else if (phase === 'results') wonPlayed = true;
            sounds.forEach(beep);
            if (isRoomHost && roundOver) {
                phase = 'results';
                room.prune();
                changed = true;
                if (tvSim) setTimeout(() => { if (phase === 'results') start(); }, 4500);
            }
            if (isRoomHost) {
                const hosting = solo || room.mode === 'tv' || room.mode === 'host';
                if (changed) publish();
                else if ([...sounds].some(event => ['save', 'miss', 'wave', 'over', 'won'].includes(event))) {
                    if (hosting) queuePublish(); else publish();
                }
                else if (hosting && phase === 'playing' && performance.now() - lastFull >= KEYFRAME_MS) publish();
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
            else renderBoards(entries, pilot => active(pilot) && !pilot.online ? 'Reconnecting…' : label(rowFor(pilot)), draw);
        }
        if (phase === 'intro' && introGame && (solo || room.mode === 'host' || room.mode === 'tv')) {
            // The skippable tutorial plays itself: a bot catches every baby
            // while staged captions explain the game.
            const events = BouncingBabies.step(introGame, dt);
            const next = introGame.babies.filter(b => b.leg < 3)
                .sort((a, b) => (a.start + a.legMs[a.leg]) - (b.start + b.legMs[b.leg]))[0];
            if (next && introGame.time >= next.start + next.legMs[next.leg] - .5) {
                BouncingBabies.move(introGame, next.leg);
            }
            events.forEach(event => beep(event));
            draw(localCtx, introGame);
            const stage = introGame.saved > 0 ? 2 : (introGame.babies[0]?.leg >= 1 ? 1 : 0);
            if (stage !== spokenStage) {
                spokenStage = stage;
                say(stage === 0 ? 'Move the net to catch the baby.'
                    : stage === 1 ? 'Bounce it! One net, three bounces.'
                    : 'Saved, into the ambulance! Tap skip to start.');
            }
            if (stage === 0) {
                fieldCaption('MOVE THE NET', WIDTH / 2, 28, cyan, 12);
                fieldCaption('TO CATCH THE BABY', WIDTH / 2, 42, white, 9);
            } else if (stage === 1) {
                fieldCaption('BOUNCE IT!', WIDTH / 2, 28, cyan, 12);
                fieldCaption('ONE NET, THREE BOUNCES', WIDTH / 2, 42, white, 9);
            } else {
                fieldCaption('SAVED — INTO THE AMBULANCE!', WIDTH / 2, 28, cyan, 12);
                fieldCaption('TAP SKIP TO START', WIDTH / 2, 42, white, 9);
            }
            fieldCaption('← → MOVE THE NET', WIDTH / 2, 191, magenta, 8);
            if (performance.now() - introAt > 11000) endIntro();
        }
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
})();
