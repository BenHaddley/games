// Thud or Through: the page. The device that opens the room runs the game (thudorthrough-play.js);
// phones only say which door. Rooms and seats are retro-rooms.js, as in Bouncing Babies.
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
    const REPLAY_LEAD = 3000, CLIP = 3400;

    let game = null;               // host only
    let view = { phase: 'menu' };
    let solo = false, robots = 0;
    let sound = true, music = true;
    let published = 0, lastKey = '', previous = 0, againAt = 0, demoAt = 0, stepAt = 0, tickAt = 0;
    let quip = '', overQuip = '';
    let replay = null, seenAt = 0; // a big screen's highlights; when the last view arrived

    try {
        sound = localStorage.getItem('thudorthrough-sound') !== 'off';
        music = localStorage.getItem('thudorthrough-music') !== 'off';
    } catch (_) {}

    function text(id, value) {
        const el = $(id);
        if (el.textContent !== value) el.textContent = value;
    }

    const room = RetroRooms.connect('thudorthrough-', {
        holdMs: 3 * 60000,
        limit: Thud.MAX,
        accepting: () => !game || game.phase === 'over',
        notice: message => text('notice', message),
        onRoster: () => { publish(); if (!$('qr').innerHTML) room.qr($('qr')); },
        onInput: command,
        onView: show
    });

    const hosting = () => solo || simulation || room.mode === 'tv' || room.mode === 'host';
    const bigScreen = () => tvSim || room.mode === 'tv' || room.mode === 'viewer';
    const myId = () => solo || playerSim ? 'solo' : room.mode === 'host' ? room.selfId : room.mode === 'phone' ? view.self : null;
    const humans = () => room.roster().filter(seat => seat.online);
    const botCount = people => Math.max(0, Math.min(Thud.MAX - people, Math.max(solo ? (robots || 3) : robots, people === 1 && !solo ? 1 : 0)));

    function joke(bank, name) {
        let recent = [];
        try { recent = JSON.parse(localStorage.getItem('thudorthrough-jokes')) || []; } catch (_) {}
        const got = Thud.pick(bank, name, Array.isArray(recent) ? recent : []);
        try { localStorage.setItem('thudorthrough-jokes', JSON.stringify(got.recent)); } catch (_) {}
        return got.line;
    }
    function closing() {
        const list = game.players.slice().sort((a, b) => b.score - a.score), first = list[0], last = list[list.length - 1];
        if (list.length > 1 && first.score === last.score) return joke('level', '');
        return joke('winner', first.name) + (list.length > 1 ? ' ' + joke('spoon', last.name) : '');
    }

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
        if (game?.phase === 'crash' && !quip) { const m = Thud.moment(game.history[game.history.length - 1]); quip = joke(m.bank, m.name); }
        if (game && game.phase !== 'crash') quip = '';
        if (game?.phase === 'over' && !overQuip) overQuip = closing();
        const base = {
            phase: game ? 'game' : 'lobby',
            roster: people.map(seat => ({ id: seat.id, name: seat.name, seat: seat.slot, face: CritterSpecies.seatFace(seat, seat.slot) })),
            captain: room.captain(), robots: botCount(people.length), overQuip,
            history: game?.phase === 'over' ? game.history : null,
            showing: game?.phase === 'over' && room.mode === 'tv' ? REPLAY_LEAD + Math.min(3, game.history.length) * CLIP : 0
        };
        const seen = me => game && { ...Thud.view(game, me), quip };
        // the shared tests read these: a row per seat that stays tied to the player's real score
        window.H = { phase: game ? game.phase : 'lobby', players: game
            ? game.players.map(p => ({ name: p.name, get score() { return Math.round(p.score); }, set score(v) { p.score = v; } }))
            : base.roster.map(p => ({ name: p.name, score: 0 })) };
        window.connectedPlayers = () => humans().map(seat => ({ name: seat.name }));
        published = performance.now();
        show({ ...base, game: seen(myId()) });
        // each phone may see its own pick, so it is filled in per seat
        if (room.mode === 'tv' || room.mode === 'host') {
            const picks = game ? Object.fromEntries(game.players.map(p => [p.id, p.pick])) : {};
            room.publish({ ...base, game: seen(null), picks });
        }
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
            for (let i = 0, wanted = botCount(players.length); i < Thud.MAX && wanted > 0; i++) {
                if (seated.has(i)) continue;
                players.push(robot(i));
                wanted--;
            }
            players.sort((a, b) => a.seat - b.seat);
        }
        game = Thud.create(players);
        quip = overQuip = '';
        publish();
    }

    function command(id, msg, captain) {
        if (msg.type === 'pick' && game) {
            if (Thud.choose(game, game.players.findIndex(p => p.id === id), msg.door)) publish();
            return;
        }
        if (!captain || (game && game.phase !== 'over')) return;
        if (msg.type === 'start') start();
        else if (msg.type === 'robots') { robots = Math.max(0, Math.min(Thud.MAX - 1, Math.floor(msg.count) || 0)); publish(); }
    }
    function send(msg) {
        KaboomSound.unlock();
        if (room.mode === 'phone') room.send(msg);
        else command(myId() || room.selfId, msg, true);
    }

    function celebrate() {
        if (typeof startConfetti === 'function') startConfetti(2600, ['#3f9bff', '#ff8a2a', '#3ccf5e', '#ffd21f']);
    }
    function show(state) {
        // a phone is sent everyone's picks blank, and its own in `picks`
        if (state.picks && state.game && state.self in state.picks) {
            const mine = state.game.players.find(p => p.id === state.self);
            if (mine) mine.pick = state.picks[state.self];
        }
        const before = view.game;
        view = state;
        seenAt = performance.now();
        const g = state.game;
        const lobby = state.phase === 'lobby';
        const over = g?.phase === 'over';
        const tv = bigScreen();
        const captain = room.mode === 'phone' ? state.self === state.captain : room.mode !== 'viewer';
        document.body.classList.toggle('tv', tv);
        $('menu').hidden = state.phase !== 'menu';
        $('lobby').hidden = !lobby;
        $('game').hidden = !g;
        if (g && before?.phase !== g.phase) {
            if (g.phase === 'choose' || g.phase === 'ready') KaboomSound.play('ready');
            if (g.phase === 'charge') KaboomSound.play('throw');
            if (g.phase === 'crash') {
                if (g.players.some(p => g.open[p.pick])) KaboomSound.play('rip');
                if (g.players.some(p => !g.open[p.pick])) { KaboomSound.play('thud'); if (g.players.some(p => p.id === myId() && !g.open[p.pick])) navigator.vibrate?.(350); }
            }
            if (over) {
                KaboomSound.play('win');
                const clips = tv && state.history ? Thud.highlights(state.history) : [];
                replay = clips.length ? { clips, from: performance.now() + REPLAY_LEAD, index: -1 } : null;
                if (!replay) celebrate();
                const hold = 2000 + Math.max(replay ? REPLAY_LEAD + clips.length * CLIP : 0, state.showing || 0);
                againAt = performance.now() + hold;
                setTimeout(() => { $('again').disabled = false; }, hold);
                if (tvSim) demoAt = performance.now() + hold + 7000;
            }
        }
        if (!over) replay = null;
        $('results').hidden = !over || replay !== null;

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
            text('roster', state.roster.map(p => p.face + ' ' + p.name).join('  ·  ') || 'Waiting for runners…');
            $('captain-controls').hidden = !captain;
            text('robot-count', String(state.robots));
            const lead = state.roster.find(p => p.id === state.captain);
            text('lobby-hint', captain ? 'Eight walls of doors. Some are paper. Up to six runners.'
                : lead ? lead.name + ' starts the course.' : 'Scan to join. The first player starts the course.');
            $('start').hidden = !captain;
            $('start').disabled = !state.roster.length;
        }
        const me = g?.players.find(p => p.id === myId());
        $('doors').hidden = !me || over;
        if (me) {
            for (const button of $('doors').children) {
                button.disabled = g.phase !== 'choose';
                button.classList.toggle('on', me.pick === Number(button.dataset.door));
                button.setAttribute('aria-pressed', String(me.pick === Number(button.dataset.door)));
            }
        }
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
                score.textContent = p.score + ' · through ' + p.through + ' · thud ' + p.splats;
                item.append(name, score);
                return item;
            }));
            const only = value => {
                const top = Math.max(...g.players.map(value)), holders = g.players.filter(p => value(p) === top);
                return top > 0 && holders.length === 1 ? holders[0] : null;
            };
            const awards = [
                [only(p => p.best), '🔮 Sees Through Walls', p => p.best + ' in a row'],
                [only(p => p.splats), '🥞 The Pancake', p => p.splats + ' thuds'],
                [g.players.find(p => !p.splats), '✨ Not a Bruise', () => 'never hit wood']
            ];
            $('awards').replaceChildren(...awards.filter(([p]) => p).slice(0, 3).map(([p, title, why]) => {
                const item = document.createElement('li');
                item.textContent = title + ': ' + p.name + ' (' + why(p) + ')';
                return item;
            }));
            text('result-quip', state.overQuip || '');
            $('again').hidden = !captain || tv;
            $('again').disabled = performance.now() < againAt;
            const invite = Boolean(room.code) && (tv || room.mode === 'host');
            $('results-join').hidden = !invite;
            if (invite) { text('results-code', room.code); if (!$('results-qr').innerHTML) room.qr($('results-qr')); }
            const lead = state.roster.find(p => p.id === state.captain);
            text('result-hint', !tv && state.showing ? 'Highlights are on the TV!' : captain && !tv ? '' : lead ? lead.name + ' can start another course.' : '');
        } else $('results-qr').innerHTML = '';
    }

    // a wall from the history, as a view at `seconds` into the replay of it
    function replayView(record, seconds) {
        const charging = seconds < Thud.CHARGE;
        const paper = record.open.filter(Boolean).length;
        return {
            time: seconds, since: charging ? 0 : Thud.CHARGE, phase: charging ? 'charge' : 'crash', wall: record.wall, walls: Thud.WALLS.length,
            paper, worth: Thud.WORTH[paper], open: record.open,
            players: record.runners.map(r => ({ ...r, id: r.seat, chosen: true }))
        };
    }

    function frame(now) {
        requestAnimationFrame(frame);
        const dt = previous ? (now - previous) / 1000 : 0;
        previous = now;
        const wall = performance.now();
        if (hosting() && game && game.phase !== 'over') {
            const online = new Set(solo || simulation ? [] : humans().map(seat => seat.id));
            for (const p of game.players) p.away = !p.bot && !solo && !simulation && !online.has(p.id);
            Thud.step(game, dt);
            const key = [game.phase, game.wall, game.players.filter(p => p.pick !== null).length].join();
            if (key !== lastKey || wall - published > 500) { lastKey = key; publish(); }
        }
        if (demoAt && wall > demoAt) { demoAt = 0; start(); }
        const g = view.game;
        KaboomSound.music(Boolean(g && g.phase !== 'over'), g ? g.wall / g.walls * .7 : 0);
        if (!g) return;
        // between messages, time goes on
        const time = g.time + Math.min(1, (wall - seenAt) / 1000);
        if (g.phase === 'charge' && wall > stepAt) { KaboomSound.play('catch'); stepAt = wall + 190; }
        if (g.phase === 'choose' && time - g.since > Thud.CHOOSE - 3 && wall > tickAt) { KaboomSound.play('tick'); tickAt = wall + 500; }
        if (replay && wall >= replay.from) {
            const index = Math.floor((wall - replay.from) / CLIP), record = replay.clips[index];
            if (!record) {
                replay = null;
                $('results').hidden = false;
                celebrate();
            } else {
                const seconds = (wall - replay.from) / 1000 - index * CLIP / 1000;
                if (index !== replay.index) { replay.index = index; replay.hit = false; const m = Thud.moment(record); replay.line = joke(m.bank, m.name); }
                if (seconds >= Thud.CHARGE && !replay.hit) { replay.hit = true; KaboomSound.play(record.runners.some(r => !r.through) ? 'thud' : 'rip'); }
                const shot = replayView(record, seconds);
                ThudArt.draw(stageCtx, { ...shot, quip: replay.line }, null, wall / 1000);
                KaboomArt.words(stageCtx, 'HIGHLIGHTS', 480, 134, 30, '#7fe9f1');
                return;
            }
        }
        ThudArt.draw(stageCtx, { ...g, time }, myId(), wall / 1000);
    }

    // ── menu, buttons and keys ──────────────────────────────────────────────
    const ui = { name: savedName().slice(0, 16), code: (params.get('room') || '').slice(0, 4).toUpperCase(), vcode: watchCode };
    const fromQR = /^[A-Z]{4}$/.test(ui.code);
    window.tt = ui;
    const escAttr = value => String(value ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    window.ttJoin = () => {
        if (!ui.name.trim() || !/^[A-Z]{4}$/.test(ui.code)) { text('notice', 'Enter your name and the room code.'); return; }
        KaboomSound.unlock();
        if (!solo && !room.mode) room.join(ui.code, ui.name.trim(), 'player', CritterSpecies.myFace());
    };
    window.ttWatch = () => {
        if (!/^[A-Z]{4}$/.test(ui.vcode)) { text('notice', 'Enter a room code.'); return; }
        KaboomSound.unlock();
        if (!solo && !room.mode) room.join(ui.vcode, ui.name || 'TV', 'viewer');
    };
    function renderMenu() {
        const cards = {
            tv: `<div class="card"><div class="slbl">TV / Big Screen</div>
                <button type="button" id="host-tv" class="primary">📺 Host the party on this TV</button>
                <p class="help">Shows a big QR code to join. The first player’s phone gets the start button.</p><hr>
                <label>…or watch an existing room on this screen
                    ${roomCodeInputHTML({ role: 'viewer', id: 'menu-vcode', value: ui.vcode, setter: 'tt.vcode', onEnter: 'ttWatch()' })}</label>
                <button type="button" id="watch-tv">📺 Watch this room</button></div>`,
            you: `<div class="card"><div class="slbl">Who are you?</div>
                <label>Player name<input id="pilot" type="text" maxlength="16" placeholder="Enter name" data-save-name value="${escAttr(ui.name)}"
                    autocomplete="nickname" oninput="tt.name=this.value"></label><div id="faces"></div></div>`,
            join: `<div class="card"><div class="slbl">Join a game</div>
                <label>Room code ${roomCodeInputHTML({ role: 'player', id: 'menu-code', value: ui.code, setter: 'tt.code', onEnter: 'ttJoin()' })}</label>
                <button type="button" id="join-btn" class="primary">📱 Join with your phone</button></div>`,
            host: `<div class="card"><div class="slbl">Start a game</div>
                <button type="button" id="host-play-btn" class="primary">🗣️ Host &amp; play on this phone</button>
                <p class="help">No TV handy? This phone hosts the course and runs it too.</p></div>`,
            solo: `<div class="card"><div class="slbl">This device</div>
                <button type="button" id="solo-btn" class="primary">🎮 Play solo</button>
                <p class="help">You against three robots. No network needed.</p></div>`
        };
        $('home-cards').innerHTML = (typeof roleSwitchHTML === 'function'
            ? roleSwitchHTML(fromQR ? { current: 'player', roles: ['tv', 'phone', 'player', 'solo'] } : { roles: ['tv', 'phone', 'player', 'solo'] }) : '')
            + (typeof homeCardsHTML === 'function' ? homeCardsHTML(cards) : Object.values(cards).join(''));
        CritterSpecies.startPicker();
        $('host-tv').onclick = () => { if (!solo && !room.mode) { KaboomSound.unlock(); room.host(); } };
        $('watch-tv').onclick = window.ttWatch;
        $('join-btn').onclick = window.ttJoin;
        $('host-play-btn').onclick = () => {
            if (solo || room.mode) return;
            if (!ui.name.trim()) { text('notice', 'Enter your name.'); return; }
            KaboomSound.unlock();
            room.hostAndPlay(ui.name, CritterSpecies.myFace());
        };
        const soloButton = $('solo-btn');
        if (soloButton) soloButton.onclick = () => {
            if (solo || room.mode) return;
            solo = true;
            KaboomSound.unlock();
            start();
        };
    }
    function labels() {
        text('sound', sound ? 'Sound on' : 'Sound off');
        text('music', music ? 'Music on' : 'Music off');
        $('sound').setAttribute('aria-pressed', String(sound));
        $('music').setAttribute('aria-pressed', String(music));
        KaboomSound.setSound(sound);
        KaboomSound.setMusic(music && room.mode !== 'phone');
    }
    for (const id of ['sound', 'music']) {
        $(id).onclick = () => {
            if (id === 'sound') sound = !sound; else music = !music;
            try { localStorage.setItem('thudorthrough-' + id, (id === 'sound' ? sound : music) ? 'on' : 'off'); } catch (_) {}
            KaboomSound.unlock();
            labels();
        };
    }
    $('doors').replaceChildren(...Thud.DOORS.map((d, i) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'door';
        button.dataset.door = i;
        button.style.setProperty('--door', d.color);
        button.innerHTML = `<span aria-hidden="true">${d.mark}</span>${d.name}`;
        button.onclick = () => send({ type: 'pick', door: i });
        return button;
    }));
    $('start').onclick = $('again').onclick = () => send({ type: 'start' });
    $('robot-less').onclick = () => send({ type: 'robots', count: view.robots - 1 });
    $('robot-more').onclick = () => send({ type: 'robots', count: view.robots + 1 });
    $('watch-link-btn').onclick = () => {
        if (typeof copyRoomLink === 'function') copyRoomLink(location.origin + location.pathname + '?tv=' + room.code, $('watch-link-btn'));
    };
    document.addEventListener('keydown', event => {
        if (event.target.matches('input') || event.repeat || $('doors').hidden) return;
        const n = /^(?:Digit|Numpad)([1-4])$/.exec(event.code);
        if (n && view.game?.phase === 'choose') send({ type: 'pick', door: Number(n[1]) - 1 });
    });
    document.addEventListener('pointerdown', () => KaboomSound.unlock(), { once: true });

    window.hostStartGame = () => start();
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
