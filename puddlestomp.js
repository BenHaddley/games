// Puddle Stomp: the page. As in Bouncing Babies, each phone is the judge of its own feet: the
// host says which rhythm and when a round starts, every device plays it against its own clock,
// and phones report what they did. Rooms and seats are retro-rooms.js.
(() => {
    const $ = id => document.getElementById(id);
    const stageCtx = $('stage').getContext('2d');
    const params = new URLSearchParams(location.search);
    const mode = params.get('mode');
    const tvSim = mode === 'tvsimulation';
    const playerSim = mode === 'playersimulation';
    const simulation = tvSim || playerSim;
    const asked = Number(params.get('players'));
    const simPlayers = asked >= 1 && asked <= 6 ? Math.floor(asked) : 4;
    const watchCode = (params.get('tv') || '').slice(0, 4).toUpperCase();
    const MAX = 6;
    const RESULTS = 3.4;          // seconds between rounds
    const GRACE = 3;              // how long the host waits for a slow phone's report

    let game = null;              // host only: the match
    let view = { phase: 'menu' };
    let solo = false, robots = 0;
    let sound = true, music = true;
    let againAt = 0, demoAt = 0, published = 0;
    let local = null;             // this device's copy of the round in progress
    const feet = new Map();       // id -> what each dancer last did, for drawing

    try {
        sound = localStorage.getItem('puddlestomp-sound') !== 'off';
        music = localStorage.getItem('puddlestomp-music') !== 'off';
    } catch (_) {}

    function text(id, value) {
        const el = $(id);
        if (el.textContent !== value) el.textContent = value;
    }
    const clock = () => performance.now() / 1000;

    const room = RetroRooms.connect('puddlestomp-', {
        holdMs: 3 * 60000,
        limit: MAX,
        accepting: () => !game || game.phase === 'over',
        notice: message => text('notice', message),
        onRoster: () => { publish(); if (!$('qr').innerHTML) room.qr($('qr')); },
        onInput: command,
        onView: show,
        onFrame: frame => { if (frame?.k === 'tap') footfall(frame.id, frame.grade); }
    });

    const hosting = () => solo || simulation || room.mode === 'tv' || room.mode === 'host';
    const bigScreen = () => tvSim || room.mode === 'tv' || room.mode === 'viewer';
    const myId = () => solo || playerSim ? 'solo' : room.mode === 'host' ? room.selfId : room.mode === 'phone' ? view.self : null;
    const humans = () => room.roster().filter(seat => seat.online);
    const botCount = people => Math.max(0, Math.min(MAX - people, Math.max(solo ? (robots || 3) : robots, people === 1 && !solo ? 1 : 0)));

    function footfall(id, grade) {
        const foot = feet.get(id) || { side: 1 };
        const t = clock();
        if (grade === 'stray') foot.zapAt = t;
        foot.tapAt = t; foot.grade = grade; foot.side = -foot.side;
        feet.set(id, foot);
    }

    // ── the host ────────────────────────────────────────────────────────────
    // Somebody who came back on a new tab has a new id: their player is still theirs.
    function reseat() {
        if (!game) return;
        for (const seat of humans()) {
            if (game.players.some(p => p.id === seat.id)) continue;
            const player = game.players.find(p => !p.bot && p.name === seat.name);
            if (player) player.id = seat.id;
        }
    }

    function publish() {
        if (!solo && !simulation) reseat();
        const people = solo || simulation ? [] : humans();
        const state = {
            phase: game ? 'game' : 'lobby',
            game: game && {
                phase: game.phase, round: game.round, seed: game.seed, results: game.results, quip: game.quip, serial: game.serial,
                into: clock() - game.since,
                players: game.players.map(p => ({ id: p.id, name: p.name, seat: p.seat, face: p.face, bot: p.bot, score: p.score, last: p.last, stats: p.stats }))
            },
            roster: people.map(seat => ({ id: seat.id, name: seat.name, seat: seat.slot, face: CritterSpecies.seatFace(seat, seat.slot) })),
            captain: room.captain(), robots: botCount(people.length)
        };
        // the shared tests read these: a row per seat that stays tied to the player's real score
        window.H = { phase: game ? game.phase : 'lobby', players: game
            ? game.players.map(p => ({ name: p.name, get score() { return Math.round(p.score); }, set score(v) { p.score = v; } }))
            : state.roster.map(p => ({ name: p.name, score: 0 })) };
        window.connectedPlayers = () => humans().map(seat => ({ name: seat.name }));
        published = performance.now();
        show(state);
        if (room.mode === 'tv' || room.mode === 'host') room.publish(state);
    }

    function start() {
        let players;
        const taken = new Set();                  // animals in use
        const robot = seat => {
            const face = CritterSpecies.spare(taken);
            taken.add(face);
            return { id: 'bot-' + seat, name: CritterSpecies.robotName(seat), seat, face, bot: true };
        };
        if (simulation) {
            if (playerSim) taken.add(CritterSpecies.myFace());
            players = Array.from({ length: simPlayers }, (_, i) => playerSim && i === 0
                ? { id: 'solo', name: CritterSpecies.myName(), seat: 0, face: CritterSpecies.myFace() } : robot(i));
        } else {
            const people = solo ? [{ id: 'solo', name: CritterSpecies.myName(), slot: 0, logo: CritterSpecies.myFace() }] : humans();
            if (!people.length) return;
            players = people.map(seat => ({ id: seat.id, name: seat.name, seat: seat.slot, face: CritterSpecies.seatFace(seat, seat.slot) }));
            for (const player of players) taken.add(player.face);
            const seated = new Set(players.map(p => p.seat));
            for (let i = 0, wanted = botCount(players.length); i < MAX && wanted > 0; i++) {
                if (seated.has(i)) continue;
                players.push(robot(i));
                wanted--;
            }
            players.sort((a, b) => a.seat - b.seat);
        }
        game = {
            seed: Math.floor(Math.random() * 1e9), round: 0, serial: (game?.serial || 0) + 1, quip: '',
            players: players.map(p => ({ ...p, score: 0, last: null, stats: { hits: 0, perfect: 0, of: 0, strays: 0, best: 0, clean: 0 }, skill: .35 + Math.random() * .6 }))
        };
        nextRound();
    }
    function nextRound() {
        game.round++;
        game.phase = 'round';
        game.since = clock();
        game.results = {};
        const line = Puddle.timeline(game.seed, game.round);
        // the robots' feet for this round, decided now
        game.robots = game.players.filter(p => p.bot).map(p => ({ p, taps: Puddle.robot(line, p.skill), next: 0, taken: [], grades: line.due.map(() => 'miss'), strays: 0 }));
        publish();
    }
    function report(player, result) {
        if (!player || game.results[player.id]) return;
        game.results[player.id] = result;
        player.last = result.score;
        player.score += result.score;
        const s = player.stats;
        s.hits += result.hits; s.perfect += result.perfect; s.of += result.of; s.strays += result.strays;
        s.best = Math.max(s.best, result.best); s.clean += result.clean ? 1 : 0;
    }
    function hostStep() {
        if (!game || game.phase === 'over') return;
        const into = clock() - game.since;
        if (game.phase === 'round') {
            const line = Puddle.timeline(game.seed, game.round);
            for (const bot of game.robots) {
                while (bot.next < bot.taps.length && bot.taps[bot.next] <= into) {
                    const got = Puddle.judge(line, bot.taps[bot.next++], bot.taken);
                    if (got.index < 0) bot.strays++; else bot.grades[got.index] = got.grade;
                    footfall(bot.p.id, got.grade);
                    room.toViewers({ k: 'tap', id: bot.p.id, grade: got.grade });
                }
                if (into >= line.endAt + .3) report(bot.p, Puddle.tally(bot.grades, bot.strays));
            }
            const waiting = game.players.filter(p => !game.results[p.id] && (p.bot || solo || simulation || humans().some(seat => seat.id === p.id)));
            if (into >= line.endAt + .3 && (!waiting.length || into > line.endAt + GRACE)) {
                game.phase = 'results';
                game.since = clock();
                publish();
            }
        } else if (into >= RESULTS) {
            if (game.round >= Puddle.ROUNDS) finish(); else nextRound();
        }
    }
    function joke(bank, name) {
        let recent = [];
        try { recent = JSON.parse(localStorage.getItem('puddlestomp-jokes')) || []; } catch (_) {}
        const got = Puddle.pick(bank, name, Array.isArray(recent) ? recent : []);
        try { localStorage.setItem('puddlestomp-jokes', JSON.stringify(got.recent)); } catch (_) {}
        return got.line;
    }
    const wetness = players => Puddle.rain(players.map(p => p.stats));
    function finish() {
        const order = players => players.slice().sort((a, b) => b.score - a.score);
        const list = order(game.players), first = list[0], last = list[list.length - 1], wet = wetness(game.players);
        const words = [];
        if (list.length > 1 && first.score === last.score) words.push(joke('level', ''));
        else {
            words.push(joke(first.stats.clean ? 'clean' : 'winner', first.name));
            if (list.length > 1) words.push(joke(last.stats.strays >= 8 ? 'zapped' : 'spoon', last.name));
        }
        if (wet > .75) words.push(joke('flood', ''));
        else if (wet < .3) words.push(joke('drought', ''));
        game.quip = words.join('|');
        game.phase = 'over';
        game.since = clock();
        publish();
    }

    function command(id, msg, captain) {
        if (game && msg.type === 'tap') {
            footfall(id, msg.grade);
            room.toViewers({ k: 'tap', id, grade: msg.grade });
            return;
        }
        if (game && msg.type === 'done' && msg.round === game.round && game.phase === 'round') {
            const player = game.players.find(p => p.id === id);
            if (player && Array.isArray(msg.grades)) {
                const length = Puddle.pattern(game.seed, game.round).length;
                const grades = Array.from({ length }, (_, i) => ['perfect', 'good'].includes(msg.grades[i]) ? msg.grades[i] : 'miss');
                report(player, Puddle.tally(grades, Math.max(0, Math.min(40, Math.floor(msg.strays) || 0))));
                publish();
            }
            return;
        }
        if (!captain || (game && game.phase !== 'over')) return;
        if (msg.type === 'start') start();
        else if (msg.type === 'robots') { robots = Math.max(0, Math.min(MAX - 1, Math.floor(msg.count) || 0)); publish(); }
    }
    function send(msg) {
        PuddleSound.unlock();
        if (room.mode === 'phone') room.send(msg);
        else command(myId() || room.selfId, msg, true);
    }

    // ── this device's feet ──────────────────────────────────────────────────
    function beginLocal(g) {
        const line = Puddle.timeline(g.seed, g.round);
        local = { key: g.serial + ':' + g.round, line, from: clock() - (g.into || 0), taken: [], marks: line.due.map(() => undefined), strays: 0, sent: false };
        PuddleSound.round(line, g.into || 0);
    }
    function stomp() {
        PuddleSound.unlock();
        const id = myId();
        if (!id || !local || view.game?.phase !== 'round') return;
        const at = clock() - local.from;
        if (at < local.line.turnAt - Puddle.GOOD || at > local.line.endAt + Puddle.GOOD) return;    // not your turn yet
        const got = Puddle.judge(local.line, at, local.taken);
        if (got.index < 0) local.strays++; else local.marks[got.index] = got.grade;
        footfall(id, got.grade);
        PuddleSound.play(got.grade === 'stray' ? 'zap' : got.grade);
        if (got.grade === 'stray') navigator.vibrate?.(200);
        send({ type: 'tap', grade: got.grade });
    }
    function localStep() {
        if (!local) return;
        const at = clock() - local.from;
        local.line.due.forEach((due, i) => { if (!local.taken[i] && at > due + Puddle.GOOD) local.marks[i] = 'miss'; });
        if (!local.sent && at > local.line.endAt + .25 && myId() && view.game?.players.some(p => p.id === myId())) {
            local.sent = true;
            send({ type: 'done', round: view.game.round, grades: local.marks.map(m => m || 'miss'), strays: local.strays });
        }
    }

    // ── what this screen shows ──────────────────────────────────────────────
    function celebrate() {
        if (typeof startConfetti === 'function') startConfetti(2600, ['#4cc9ff', '#ff8a3d', '#5fe06a', '#ffd93d']);
    }
    function show(state) {
        const before = view.game;
        view = state;
        const g = state.game;
        const lobby = state.phase === 'lobby';
        const over = g?.phase === 'over';
        const tv = bigScreen();
        const captain = room.mode === 'phone' ? state.self === state.captain : room.mode !== 'viewer';
        document.body.classList.toggle('tv', tv);
        $('menu').hidden = state.phase !== 'menu';
        $('lobby').hidden = !lobby;
        $('game').hidden = !g;
        $('results').hidden = !over;
        if (g?.phase === 'round' && local?.key !== g.serial + ':' + g.round) beginLocal(g);
        if (g && before?.phase !== g.phase) {
            if (g.phase === 'results') { PuddleSound.stop(); if (wetness(g.players) > .5) PuddleSound.play('thunder'); }
            if (g.phase === 'over') {
                PuddleSound.stop();
                PuddleSound.play('win');
                celebrate();
                againAt = performance.now() + 2000;
                setTimeout(() => { $('again').disabled = false; }, 2000);
                if (tvSim) demoAt = performance.now() + 8000;
            }
        }
        if (lobby) {
            const inviting = room.mode === 'tv' || room.mode === 'host' || room.mode === 'viewer';
            $('join-info').hidden = !inviting;
            text('room-code', room.code || '');
            if (inviting && !$('qr').innerHTML) room.qr($('qr'));
            const invite = $('invite-wrap');
            const wanted = (room.mode === 'tv' || room.mode === 'host' || room.mode === 'phone') && room.code ? room.code : '';
            if (invite.dataset.code !== wanted && typeof shareRoomHTML === 'function') {
                invite.dataset.code = wanted;
                invite.innerHTML = wanted ? shareRoomHTML(wanted, location.origin + location.pathname + '?room=' + wanted) : '';
            }
            $('watch-link-btn').hidden = !(room.mode === 'tv' || room.mode === 'host');
            const people = state.roster.map(p => p.face + ' ' + p.name);
            text('roster', people.join('  ·  ') || 'Waiting for dancers…');
            $('captain-controls').hidden = !captain;
            text('robot-count', String(state.robots));
            const lead = state.roster.find(p => p.id === state.captain);
            text('lobby-hint', captain ? 'Watch the tortoise, then stomp the same rhythm. Up to six dancers.'
                : lead ? lead.name + ' starts the dance.' : 'Scan to join. The first player starts the dance.');
            $('start').hidden = !captain;
            $('start').disabled = !state.roster.length;
        }
        const playing = Boolean(g && !over && g.players.some(p => p.id === myId()));
        $('stomp').hidden = !playing;
        if (over) {
            const list = g.players.slice().sort((a, b) => b.score - a.score);
            const best = list[0].score, worst = list[list.length - 1].score;
            const winners = list.filter(p => p.score === best);
            text('result-score', winners.length > 1 ? '🤝 Dead heat! ' + winners.map(p => p.name).join(' and ') : '👑 ' + list[0].name + ' wins with ' + best);
            let place = 1;
            $('standings').replaceChildren(...list.map((p, i) => {
                if (i && p.score !== list[i - 1].score) place = i + 1;
                const item = document.createElement('li');
                item.style.setProperty('--critter', CritterSpecies.accent(p.face || CritterSpecies.seatFace(null, p.seat)));
                const name = document.createElement('strong');
                name.textContent = place + '. ' + p.name + (list.length > 1 && p.score === worst && worst < best ? ' 🥄' : '');
                const score = document.createElement('span');
                score.textContent = p.score + ' · ' + p.stats.perfect + ' perfect · zapped ' + p.stats.strays + '×';
                item.append(name, score);
                return item;
            }));
            const only = value => {
                const top = Math.max(...g.players.map(value)), holders = g.players.filter(p => value(p) === top);
                return top > 0 && holders.length === 1 ? holders[0] : null;
            };
            const awards = [
                [only(p => p.stats.best), '🔥 On a Roll', p => p.stats.best + ' in a row'],
                [only(p => p.stats.perfect), '🎯 Twinkle Toes', p => p.stats.perfect + ' perfect'],
                [only(p => p.stats.strays), '⚡ Lightning Rod', p => 'zapped ' + p.stats.strays + '×'],
                [g.players.find(p => p.stats.of && !p.stats.strays), '🧘 Cool Head', () => 'never zapped']
            ];
            $('awards').replaceChildren(...awards.filter(([p]) => p).slice(0, 3).map(([p, title, why]) => {
                const item = document.createElement('li');
                item.textContent = title + ': ' + p.name + ' (' + why(p) + ')';
                return item;
            }));
            text('result-quip', g.quip.split('|').join(' '));
            $('again').hidden = !captain || tv;
            $('again').disabled = performance.now() < againAt;
            const invite = Boolean(room.code) && (tv || room.mode === 'host');
            $('results-join').hidden = !invite;
            if (invite) { text('results-code', room.code); if (!$('results-qr').innerHTML) room.qr($('results-qr')); }
            const lead = state.roster.find(p => p.id === state.captain);
            text('result-hint', captain && !tv ? '' : lead ? lead.name + ' can start another dance.' : '');
        } else $('results-qr').innerHTML = '';
    }

    function scene(g) {
        const t = clock(), list = g.players.slice().sort((a, b) => b.score - a.score);
        const best = list[0]?.score, worst = list[list.length - 1]?.score;
        const line = local?.line, at = local ? t - local.from : 0;
        let phase = g.phase, banner = '', sub = '';
        if (g.phase === 'round' && line) {
            phase = at < line.watchAt ? 'count' : at < line.turnAt - .05 ? 'watch' : 'turn';
            if (phase === 'count') { banner = String(4 - Math.min(3, Math.floor(at / line.beat))); sub = 'Round ' + g.round + ' of ' + Puddle.ROUNDS; }
            if (phase === 'watch') sub = 'Watch her feet…';
            if (phase === 'turn') { banner = at < line.turnAt + line.beat * 2 ? 'STOMP!' : ''; }
            if (at > line.endAt) phase = 'turn';
        } else if (g.phase === 'results') {
            const wet = wetness(g.players);
            banner = wet > .75 ? 'POURING!' : wet > .5 ? 'RAIN!' : wet > .3 ? 'A FEW DROPS' : 'STILL DRY';
            sub = 'Round ' + g.round + ' of ' + Puddle.ROUNDS;
        } else if (g.phase === 'over') banner = 'THE DANCE IS DONE';
        const me = myId();
        return {
            t, phase, wet: wetness(g.players), round: line, at, marks: me ? local?.marks : undefined, banner, sub,
            dancers: g.players.map(p => ({
                ...feet.get(p.id), seat: p.seat, name: p.name, score: p.score, me: p.id === me,
                face: p.face, roundScore: g.phase === 'results' ? g.results?.[p.id]?.score ?? 0 : undefined,
                place: p.score === best ? 'first' : p.score === worst ? 'last' : ''
            }))
        };
    }

    function frame() {
        requestAnimationFrame(frame);
        if (hosting()) hostStep();
        if (demoAt && performance.now() > demoAt) { demoAt = 0; start(); }
        localStep();
        if (view.game) PuddleArt.draw(stageCtx, scene(view.game));
    }

    // ── menu, buttons and keys ──────────────────────────────────────────────
    const ui = { name: savedName().slice(0, 16), code: (params.get('room') || '').slice(0, 4).toUpperCase(), vcode: watchCode };
    const fromQR = /^[A-Z]{4}$/.test(ui.code);
    window.ps = ui;
    const escAttr = value => String(value ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    window.psJoin = () => {
        if (!ui.name.trim() || !/^[A-Z]{4}$/.test(ui.code)) { text('notice', 'Enter your name and the room code.'); return; }
        PuddleSound.unlock();
        if (!solo && !room.mode) room.join(ui.code, ui.name.trim(), 'player', CritterSpecies.myFace());
    };
    window.psWatch = () => {
        if (!/^[A-Z]{4}$/.test(ui.vcode)) { text('notice', 'Enter a room code.'); return; }
        PuddleSound.unlock();
        if (!solo && !room.mode) room.join(ui.vcode, ui.name || 'TV', 'viewer');
    };
    function renderMenu() {
        const cards = {
            tv: `<div class="card"><div class="slbl">TV / Big Screen</div>
                <button type="button" id="host-tv" class="primary">📺 Host the party on this TV</button>
                <p class="help">Shows a big QR code to join. The first player’s phone gets the start button.</p><hr>
                <label>…or watch an existing room on this screen
                    ${roomCodeInputHTML({ role: 'viewer', id: 'menu-vcode', value: ui.vcode, setter: 'ps.vcode', onEnter: 'psWatch()' })}</label>
                <button type="button" id="watch-tv">📺 Watch this room</button></div>`,
            you: `<div class="card"><div class="slbl">Who are you?</div>
                <label>Player name<input id="pilot" type="text" maxlength="16" placeholder="Enter name" data-save-name value="${escAttr(ui.name)}"
                    autocomplete="nickname" oninput="ps.name=this.value"></label><div id="faces"></div></div>`,
            join: `<div class="card"><div class="slbl">Join a game</div>
                <label>Room code ${roomCodeInputHTML({ role: 'player', id: 'menu-code', value: ui.code, setter: 'ps.code', onEnter: 'psJoin()' })}</label>
                <button type="button" id="join-btn" class="primary">📱 Join with your phone</button></div>`,
            host: `<div class="card"><div class="slbl">Start a game</div>
                <button type="button" id="host-play-btn" class="primary">🗣️ Host &amp; play on this phone</button>
                <p class="help">No TV handy? This phone hosts the dance and joins in.</p></div>`,
            solo: `<div class="card"><div class="slbl">This device</div>
                <button type="button" id="solo-btn" class="primary">🎮 Play solo</button>
                <p class="help">You and three robots. No network needed.</p></div>`
        };
        $('home-cards').innerHTML = (typeof roleSwitchHTML === 'function'
            ? roleSwitchHTML(fromQR ? { current: 'player', roles: ['tv', 'phone', 'player', 'solo'] } : { roles: ['tv', 'phone', 'player', 'solo'] }) : '')
            + (typeof homeCardsHTML === 'function' ? homeCardsHTML(cards) : Object.values(cards).join(''));
        CritterSpecies.startPicker();
        $('host-tv').onclick = () => { if (!solo && !room.mode) { PuddleSound.unlock(); room.host(); } };
        $('watch-tv').onclick = window.psWatch;
        $('join-btn').onclick = window.psJoin;
        $('host-play-btn').onclick = () => {
            if (solo || room.mode) return;
            if (!ui.name.trim()) { text('notice', 'Enter your name.'); return; }
            PuddleSound.unlock();
            room.hostAndPlay(ui.name, CritterSpecies.myFace());
        };
        const soloButton = $('solo-btn');
        if (soloButton) soloButton.onclick = () => {
            if (solo || room.mode) return;
            solo = true;
            PuddleSound.unlock();
            start();
        };
    }
    function labels() {
        text('sound', sound ? 'Sound on' : 'Sound off');
        text('music', music ? 'Drums on' : 'Drums off');
        $('sound').setAttribute('aria-pressed', String(sound));
        $('music').setAttribute('aria-pressed', String(music));
        PuddleSound.setSound(sound);
        PuddleSound.setMusic(music);
    }
    for (const [id, key] of [['sound', 'puddlestomp-sound'], ['music', 'puddlestomp-music']]) {
        $(id).onclick = () => {
            if (id === 'sound') sound = !sound; else music = !music;
            try { localStorage.setItem(key, (id === 'sound' ? sound : music) ? 'on' : 'off'); } catch (_) {}
            PuddleSound.unlock();
            labels();
        };
    }
    $('start').onclick = $('again').onclick = () => send({ type: 'start' });
    $('robot-less').onclick = () => send({ type: 'robots', count: view.robots - 1 });
    $('robot-more').onclick = () => send({ type: 'robots', count: view.robots + 1 });
    $('watch-link-btn').onclick = () => {
        if (typeof copyRoomLink === 'function') copyRoomLink(location.origin + location.pathname + '?tv=' + room.code, $('watch-link-btn'));
    };
    $('stomp').onpointerdown = event => { event.preventDefault(); stomp(); };
    $('stomp').onclick = event => { if (event.detail === 0) stomp(); };
    document.addEventListener('keydown', event => {
        if (event.target.matches('input, button') || event.repeat) return;
        if (event.code === 'Space' && !$('stomp').hidden) { event.preventDefault(); stomp(); }
    });
    document.addEventListener('pointerdown', () => PuddleSound.unlock(), { once: true });

    window.hostStartGame = () => start();
    window.psRound = () => local && { from: local.from, due: local.line.due, marks: local.marks };   // test hook
    window.addEventListener('dsh-role', () => { if (!room.mode && !solo) renderMenu(); });
    renderMenu();
    labels();
    $('qr-library').addEventListener('load', () => { if (room.mode && room.mode !== 'phone') room.qr($('qr')); });
    if (simulation) start();
    else if (/^[A-Z]{4}$/.test(watchCode)) {
        const dial = () => { if (typeof Peer === 'function') room.join(watchCode, 'TV', 'viewer'); else setTimeout(dial, 250); };
        dial();
    } else room.resume?.(CritterSpecies.myFace());
    requestAnimationFrame(frame);
})();
