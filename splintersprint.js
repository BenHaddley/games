// Splinter Sprint: the page. The device that opens the room runs the race (splintersprint-play.js);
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
    const REPLAY_LEAD = 3000, CLIP = (Sprint.BEFORE + Sprint.AFTER) * 1000 + 600;

    let game = null;               // host only
    let view = { phase: 'menu' };
    let solo = false, robots = 0;
    let sound = true, music = true;
    let published = 0, lastKey = '', previous = 0, againAt = 0, demoAt = 0, stepAt = 0, tickAt = 0;
    let overQuip = '';
    let frames = [], clips = [];    // a big screen's record of the racing, for its highlights
    let replay = null, seenAt = 0; // a big screen's highlights; when the last view arrived

    try {
        sound = localStorage.getItem('splintersprint-sound') !== 'off';
        music = localStorage.getItem('splintersprint-music') !== 'off';
    } catch (_) {}

    function text(id, value) {
        const el = $(id);
        if (el.textContent !== value) el.textContent = value;
    }

    const room = RetroRooms.connect('splintersprint-', {
        holdMs: 3 * 60000,
        limit: Sprint.MAX,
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
    const botCount = people => Math.max(0, Math.min(Sprint.MAX - people, Math.max(solo ? (robots || 3) : robots, people === 1 && !solo ? 1 : 0)));

    function joke(bank, names) {
        let recent = [];
        try { recent = JSON.parse(localStorage.getItem('splintersprint-jokes')) || []; } catch (_) {}
        const got = Sprint.pick(bank, names, Array.isArray(recent) ? recent : []);
        try { localStorage.setItem('splintersprint-jokes', JSON.stringify(got.recent)); } catch (_) {}
        return got.line;
    }
    function closing() {
        const list = game.runners.slice().sort((a, b) => b.points - a.points), first = list[0], last = list[list.length - 1];
        if (list.length > 1 && first.points === last.points) return joke('level', []);
        const sneak = list.slice().sort((a, b) => b.followed - a.followed)[0];
        return joke('winner', [first.name]) + (list.length > 1 ? ' ' + joke(sneak.followed >= 6 ? 'sneaky' : 'spoon', [sneak.followed >= 6 ? sneak.name : last.name]) : '');
    }

    // Somebody who came back on a new tab has a new id: their runner is still theirs.
    function reseat() {
        if (!game) return;
        for (const seat of humans()) {
            if (game.runners.some(r => r.id === seat.id)) continue;
            const runner = game.runners.find(r => !r.bot && r.name === seat.name);
            if (runner) runner.id = seat.id;
        }
    }

    function publish() {
        if (!solo && !simulation) reseat();
        const people = solo || simulation ? [] : humans();
        if (game?.phase === 'over' && !overQuip) overQuip = closing();
        const moments = game?.phase === 'over' ? Sprint.moments(game.log) : null;
        const state = {
            phase: game ? 'game' : 'lobby', game: game && Sprint.view(game), moments, overQuip,
            roster: people.map(seat => ({ id: seat.id, name: seat.name, seat: seat.slot, face: CritterSpecies.seatFace(seat, seat.slot) })),
            captain: room.captain(), robots: botCount(people.length),
            showing: moments && room.mode === 'tv' ? REPLAY_LEAD + moments.length * CLIP : 0
        };
        // the shared tests read these: a row per seat that stays tied to the runner's real score
        window.H = { phase: game ? game.phase : 'lobby', players: game
            ? game.runners.map(r => ({ name: r.name, get score() { return r.points; }, set score(v) { r.points = v; } }))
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
            for (let i = 0, wanted = botCount(players.length); i < Sprint.MAX && wanted > 0; i++) {
                if (seated.has(i)) continue;
                players.push(robot(i));
                wanted--;
            }
            players.sort((a, b) => a.seat - b.seat);
        }
        game = Sprint.create(players);
        overQuip = '';
        publish();
    }

    function command(id, msg, captain) {
        if (msg.type === 'pick' && game) {
            if (Sprint.choose(game, game.runners.findIndex(r => r.id === id), msg.door)) publish();
            return;
        }
        if (!captain || (game && game.phase !== 'over')) return;
        if (msg.type === 'start') start();
        else if (msg.type === 'robots') { robots = Math.max(0, Math.min(Sprint.MAX - 1, Math.floor(msg.count) || 0)); publish(); }
    }
    function send(msg) {
        KaboomSound.unlock();
        if (room.mode === 'phone') room.send(msg);
        else command(myId() || room.selfId, msg, true);
    }

    function celebrate() {
        if (typeof startConfetti === 'function') startConfetti(2600, ['#3f9bff', '#ff8a2a', '#3ccf5e', '#ffd21f']);
    }
    const runnerIn = g => g?.runners.find(r => r.id === myId());
    function show(state) {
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
        if (g && tv) {
            if (before && g.time < before.time) frames = [];
            frames.push(g);
        }
        if (g) {
            const me = runnerIn(g), was = runnerIn(before);
            if (me && was && me.wall > was.wall) KaboomSound.play('rip');
            if (me && me.state === 'splat' && was?.state !== 'splat') { KaboomSound.play('thud'); navigator.vibrate?.(350); }
            if (tv && before) {          // the big screen hears everybody
                if (g.runners.some((r, i) => r.wall > (before.runners[i]?.wall ?? 9))) KaboomSound.play('rip');
                if (g.runners.some((r, i) => r.state === 'splat' && before.runners[i]?.state !== 'splat')) KaboomSound.play('thud');
            }
        }
        if (g && before?.phase !== g.phase) {
            if (g.phase === 'ready') KaboomSound.play('ready');
            if (g.phase === 'done') KaboomSound.play('win');
            if (over) {
                KaboomSound.play('win');
                clips = tv && state.moments ? state.moments.map(m => ({ ...m, frames: frames.filter(f => f.time >= m.at - Sprint.BEFORE && f.time <= m.at + Sprint.AFTER) })).filter(m => m.frames.length) : [];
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
            text('lobby-hint', captain ? 'Three races through six walls of doors. Up to six runners.'
                : lead ? lead.name + ' starts the race.' : 'Scan to join. The first player starts the race.');
            $('start').hidden = !captain;
            $('start').disabled = !state.roster.length;
        }
        const me = runnerIn(g);
        $('doors').hidden = !me || over;
        if (me && !over) {
            const wall = g.walls[Math.min(me.wall, Sprint.WALLS - 1)];
            for (const button of $('doors').children) {
                const door = Number(button.dataset.door), bricks = wall.bricks[door], open = wall.hole === door;
                button.disabled = g.phase !== 'race' || me.state !== 'choose' || bricks;
                button.classList.toggle('on', me.state === 'run' && me.door === door);
                button.classList.toggle('bricks', bricks);
                button.classList.toggle('open', open);
                button.querySelector('em').textContent = bricks ? 'solid!' : open ? 'OPEN!' : '';
            }
            text('turn', me.state === 'done' ? '🏁 Home! Watch the others.' : me.state === 'splat' ? '💫 Flat on your back…'
                : g.phase === 'race' ? 'Wall ' + (me.wall + 1) + ' of ' + Sprint.WALLS : g.phase === 'ready' ? 'On your marks…' : 'Catch your breath.');
        }
        $('turn').hidden = !me || over;
        if (over) {
            const list = g.runners.slice().sort((a, b) => b.points - a.points);
            const best = list[0].points, worst = list[list.length - 1].points;
            const winners = list.filter(p => p.points === best);
            text('result-score', winners.length > 1 ? '🤝 Dead heat! ' + winners.map(p => p.name).join(' and ') : '👑 ' + list[0].name + ' wins with ' + best + ' points');
            let place = 1;
            $('standings').replaceChildren(...list.map((p, i) => {
                if (i && p.points !== list[i - 1].points) place = i + 1;
                const item = document.createElement('li');
                item.style.setProperty('--critter', CritterSpecies.accent(p.face || CritterSpecies.seatFace(null, p.seat)));
                const name = document.createElement('strong');
                name.textContent = place + '. ' + p.name + (list.length > 1 && p.points === worst && worst < best ? ' 🥄' : '');
                const score = document.createElement('span');
                score.textContent = p.points + ' points · smashed ' + p.smashed + ' · thud ' + p.splats;
                item.append(name, score);
                return item;
            }));
            const only = value => {
                const top = Math.max(...g.runners.map(value)), holders = g.runners.filter(p => value(p) === top);
                return top > 0 && holders.length === 1 ? holders[0] : null;
            };
            const awards = [
                [only(p => p.smashed), '🪓 The Trailblazer', p => 'smashed ' + p.smashed + ' doors'],
                [only(p => p.followed), '🐑 The Follower', p => 'used ' + p.followed + ' holes'],
                [only(p => p.splats), '🥞 The Pancake', p => p.splats + ' thuds']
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
            text('result-hint', !tv && state.showing ? 'Highlights are on the TV!' : captain && !tv ? '' : lead ? lead.name + ' can start another sprint.' : '');
        } else $('results-qr').innerHTML = '';
    }

    function frame(now) {
        requestAnimationFrame(frame);
        const dt = previous ? (now - previous) / 1000 : 0;
        previous = now;
        const wall = performance.now();
        if (hosting() && game && game.phase !== 'over') {
            const online = new Set(solo || simulation ? [] : humans().map(seat => seat.id));
            for (const r of game.runners) r.away = !r.bot && !solo && !simulation && !online.has(r.id);
            Sprint.step(game, dt);
            const key = [game.phase, game.race, ...game.runners.map(r => r.wall + r.state), ...game.walls.map(w => w.hole)].join();
            if (key !== lastKey || wall - published > 250) { lastKey = key; publish(); }
        }
        if (demoAt && wall > demoAt) { demoAt = 0; start(); }
        const g = view.game;
        KaboomSound.music(Boolean(g && (g.phase === 'race' || g.phase === 'ready')), g ? .25 + (g.race - 1) * .2 : 0);
        if (!g) return;
        if (replay && wall >= replay.from) {
            const index = Math.floor((wall - replay.from) / CLIP), clip = replay.clips[index];
            if (!clip) {
                replay = null;
                $('results').hidden = false;
                celebrate();
            } else {
                if (index !== replay.index) { replay.index = index; replay.line = joke(clip.kind, clip.who); }
                const want = clip.frames[0].time + (wall - replay.from) / 1000 - index * CLIP / 1000;
                let shot = clip.frames[0];
                for (const f of clip.frames) if (f.time <= want) shot = f;
                SprintArt.draw(stageCtx, { ...shot, time: Math.min(want, clip.frames[clip.frames.length - 1].time) }, null, wall / 1000);
                KaboomArt.banner(stageCtx, Sprint.TITLES[clip.kind], replay.line);
                return;
            }
        }
        // between messages, time goes on
        SprintArt.draw(stageCtx, { ...g, time: g.time + Math.min(.5, (wall - seenAt) / 1000) }, myId(), wall / 1000);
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
                <p class="help">No TV handy? This phone hosts the race and runs in it too.</p></div>`,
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
            try { localStorage.setItem('splintersprint-' + id, (id === 'sound' ? sound : music) ? 'on' : 'off'); } catch (_) {}
            KaboomSound.unlock();
            labels();
        };
    }
    $('doors').replaceChildren(...Sprint.DOORS.map((d, i) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'door';
        button.dataset.door = i;
        button.style.setProperty('--door', d.color);
        button.innerHTML = `<span aria-hidden="true">${d.mark}</span>${d.name}<em></em>`;
        button.onpointerdown = event => { event.preventDefault(); send({ type: 'pick', door: i }); };
        button.onclick = event => { if (event.detail === 0) send({ type: 'pick', door: i }); };   // keyboard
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
        if (n && view.game?.phase === 'race') send({ type: 'pick', door: Number(n[1]) - 1 });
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
