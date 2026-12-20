// Kaboom Critters: the page. There is one bomb, so the device that opens the room runs the whole
// game (kaboomcritters-play.js) and tells everybody else what to show; phones only ever ask to
// throw. Rooms, seats and reconnection are retro-rooms.js, as in Bouncing Babies.
(() => {
    const $ = id => document.getElementById(id);
    const REPLAY_LEAD = 3000;   // let the last bang and the cheering land before rewinding
    const stageCtx = $('stage').getContext('2d');

    const params = new URLSearchParams(location.search);
    const mode = params.get('mode');
    const tvSim = mode === 'tvsimulation';
    const playerSim = mode === 'playersimulation';
    const simulation = tvSim || playerSim;
    const asked = Number(params.get('players'));
    const simPlayers = asked >= 2 && asked <= 6 ? Math.floor(asked) : 4;
    const watchCode = (params.get('tv') || '').slice(0, 4).toUpperCase();

    let game = null;            // host only
    let view = { phase: 'menu' };
    let solo = false;
    let robots = 0, rounds = 5; // the captain's lobby choices
    let sound = true, music = true;
    let beatAt = 0;
    let previous = 0, published = 0, lastKey = '', tickAt = 0, againAt = 0, demoAt = 0;
    let seats = '';             // which throw buttons are built
    let quip = '', overQuip = '';   // host: the words for this explosion, and for the end
    let reel = null, replay = null; // a big screen's highlights, and the playback of them

    try {
        sound = localStorage.getItem('kaboomcritters-sound') !== 'off';
        music = localStorage.getItem('kaboomcritters-music') !== 'off';
        rounds = Number(localStorage.getItem('kaboomcritters-rounds')) || 5;
    } catch (_) {}

    function text(id, value) {
        const el = $(id);
        if (el.textContent !== value) el.textContent = value;
    }

    const room = RetroRooms.connect('kaboomcritters-', {
        holdMs: 3 * 60000,
        limit: Kaboom.MAX_PLAYERS,
        accepting: () => !game || game.phase === 'over',
        notice: message => text('notice', message),
        onRoster: () => { publish(); if ($('qr') && !$('qr').innerHTML) room.qr($('qr')); },
        onInput: command,
        onView: show
    });

    const hosting = () => solo || simulation || room.mode === 'tv' || room.mode === 'host';
    const bigScreen = () => tvSim || room.mode === 'tv' || room.mode === 'viewer';
    const myId = () => solo || playerSim ? 'solo' : room.mode === 'host' ? room.selfId : view.self;
    const humans = () => room.roster().filter(seat => seat.online);
    // at least two round the bomb: robots make up the numbers
    const botCount = people => Math.max(0, Math.min(Kaboom.MAX_PLAYERS - people,
        Math.max(solo ? (robots || 3) : robots, Kaboom.MIN_PLAYERS - people)));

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
        const sent = game && Kaboom.view(game);
        // the host picks the words, once each, so every screen says the same thing
        if (sent?.phase === 'boom' && !quip) {
            const lost = sent.lost, bank = !lost ? 'cheap' : lost > 120 ? 'dear' : 'boom';
            quip = joke(bank, [sent.players[sent.boomed].name]);
        }
        if (sent && sent.phase !== 'boom') quip = '';
        if (sent?.phase === 'over' && !overQuip) overQuip = closing(sent);
        const state = {
            phase: game ? 'game' : 'lobby',
            game: sent && { ...sent, quip }, overQuip,
            showing: sent?.phase === 'over' && room.mode === 'tv' ? REPLAY_LEAD + 4 * KaboomFun.SHOW * 1000 : 0,
            roster: people.map(seat => ({ id: seat.id, name: seat.name, seat: seat.slot, face: CritterSpecies.seatFace(seat, seat.slot) })),
            captain: room.captain(), robots: botCount(people.length), rounds
        };
        // the shared tests read the same globals every game keeps
        // the shared tests read these: a row per seat that stays tied to the player's real score
        window.H = { phase: game ? game.phase : 'lobby', players: game
            ? game.players.map(p => ({ name: p.name, get score() { return Math.round(p.score); }, set score(v) { p.score = v; } }))
            : state.roster.map(p => ({ name: p.name, score: 0 })) };
        window.connectedPlayers = () => humans().map(seat => ({ name: seat.name }));
        published = performance.now();
        show(state);
        if (room.mode === 'tv' || room.mode === 'host') room.publish(state);
    }

    function joke(bank, names) {
        let recent = [];
        try { recent = JSON.parse(localStorage.getItem('kaboomcritters-jokes')) || []; } catch (_) {}
        const got = KaboomFun.pick(bank, names, Array.isArray(recent) ? recent : []);
        try { localStorage.setItem('kaboomcritters-jokes', JSON.stringify(got.recent)); } catch (_) {}
        return got.line;
    }
    function closing(g) {
        const order = Kaboom.standings(g.players), first = order[0], last = order[order.length - 1];
        if (first.score === last.score) return joke('level', []);
        return joke(first.booms ? 'winner' : 'unsinged', [first.name]) + ' ' + joke('spoon', [last.name]);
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
            for (let i = 0, wanted = botCount(players.length); i < Kaboom.MAX_PLAYERS && wanted > 0; i++) {
                if (seated.has(i)) continue;
                players.push(robot(i));
                wanted--;
            }
            players.sort((a, b) => a.seat - b.seat);
        }
        game = Kaboom.create(players, { rounds });
        quip = overQuip = '';
        publish();
    }

    // Everything a player or captain can ask for. The host decides.
    function command(id, msg, captain) {
        if (msg.type === 'pass' && game) {
            const from = game.players.findIndex(p => p.id === id);
            if (from >= 0 && Kaboom.pass(game, from, msg.to)) publish();
            return;
        }
        if (!captain || (game && game.phase !== 'over')) return;
        if (msg.type === 'start') start();
        else if (msg.type === 'robots') {
            robots = Math.max(0, Math.min(Kaboom.MAX_PLAYERS - 1, Math.floor(msg.count) || 0));
            publish();
        } else if (msg.type === 'rounds' && [3, 5, 7].includes(msg.count)) {
            rounds = msg.count;
            try { localStorage.setItem('kaboomcritters-rounds', String(rounds)); } catch (_) {}
            publish();
        }
    }
    function send(msg) {
        KaboomSound.unlock();
        if (room.mode === 'phone') room.send(msg);
        else command(myId(), msg, true);
    }

    // ── what this screen shows ──────────────────────────────────────────────
    function sounds(before, after) {
        if (!after) return;
        if (after.flight && !before?.flight) KaboomSound.play('throw');
        // a buzz in the hand when it is heading for you
        const mine = after.players.findIndex(p => p.id === myId());
        if (after.flight && !before?.flight && after.flight.to === mine) navigator.vibrate?.([60, 40, 90]);
        if (after.phase === 'boom' && before?.phase !== 'boom' && after.boomed === mine) navigator.vibrate?.(500);
        if (!after.flight && before?.flight && after.phase === 'live') KaboomSound.play('catch');
        if (after.phase !== before?.phase) {
            if (after.phase === 'boom') KaboomSound.play('boom');
            if (after.phase === 'ready') KaboomSound.play('ready');
            if (after.phase === 'over') {
                KaboomSound.play('win');
                if (!bigScreen()) celebrate();      // a big screen saves it until the highlights are over
            }
        }
    }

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
        sounds(before, g);
        if (g && tv) {
            if (!reel || (before && g.time < before.time)) reel = KaboomFun.createReel();
            reel.note(g);
        }
        document.body.classList.toggle('tv', tv);
        $('menu').hidden = state.phase !== 'menu';
        $('lobby').hidden = !lobby;
        $('game').hidden = !g;

        if (lobby) {
            const inviting = room.mode === 'tv' || room.mode === 'host' || room.mode === 'viewer';
            $('join-info').hidden = !inviting;
            const code = room.code || '';
            text('room-code', code);
            if (inviting && !$('qr').innerHTML) room.qr($('qr'));
            const invite = $('invite-wrap');
            const wanted = (room.mode === 'tv' || room.mode === 'host' || room.mode === 'phone') && code ? code : '';
            if (invite.dataset.code !== wanted && typeof shareRoomHTML === 'function') {
                invite.dataset.code = wanted;
                invite.innerHTML = wanted ? shareRoomHTML(wanted, location.origin + location.pathname + '?room=' + wanted) : '';
            }
            $('watch-link-btn').hidden = !(room.mode === 'tv' || room.mode === 'host');
            paintSeats(state);
            $('captain-controls').hidden = !captain;
            text('robot-count', String(state.robots));
            for (const button of $('rounds').querySelectorAll('button')) button.classList.toggle('on', Number(button.dataset.rounds) === state.rounds);
            const lead = state.roster.find(p => p.id === state.captain);
            text('lobby-hint', captain ? 'Two to six critters. Robots make up the numbers.'
                : lead ? lead.name + ' starts the game.' : 'Scan to join. The first player starts the game.');
            $('start').hidden = !captain;
            $('start').disabled = !state.roster.length;
        }

        if (g) paintThrows(g);
        if (over && before?.phase !== 'over') {
            const clips = tv && reel ? reel.clips() : [];
            const show_ = clips.length * KaboomFun.SHOW * 1000;
            replay = clips.length ? { clips, from: performance.now() + REPLAY_LEAD, index: -1 } : null;
            if (tv && !replay) celebrate();
            // a phone leaves the TV to finish its highlights
            const hold = 2000 + Math.max(replay ? REPLAY_LEAD + show_ : 0, state.showing || 0);
            againAt = performance.now() + hold;
            setTimeout(() => { $('again').disabled = false; }, hold);
            if (tvSim) demoAt = performance.now() + (replay ? REPLAY_LEAD + show_ : 0) + 7000;
        }
        if (!over) replay = null;
        $('results').hidden = !over || replay !== null;
        if (over) {
            paintResults(g);
            $('again').hidden = !captain || tv;
            $('again').disabled = performance.now() < againAt;
            const code = room.code || '';
            const invite = Boolean(code) && (tv || room.mode === 'host');
            $('results-join').hidden = !invite;
            if (invite) {
                text('results-code', code);
                if (!$('results-qr').innerHTML) room.qr($('results-qr'));
            }
            const lead = state.roster.find(p => p.id === state.captain);
            text('result-hint', !tv && state.showing ? 'Highlights are on the TV!' : captain && !tv ? '' : lead ? lead.name + ' can start another game.' : '');
        } else $('results-qr').innerHTML = '';
    }

    function paintSeats(state) {
        const list = $('seats');
        const people = new Map(state.roster.map(p => [p.seat, p]));
        const spare = Kaboom.CAST.map((_, i) => i).filter(i => !people.has(i)).slice(0, state.robots);
        const inUse = new Set([...people.values()].map(person => person.face));
        const robotsFaces = spare.map(() => { const face = CritterSpecies.spare(inUse); inUse.add(face); return face; });
        const key = JSON.stringify([[...people.values()], spare]);
        if (list.dataset.key === key) return;
        list.dataset.key = key;
        list.replaceChildren(...Kaboom.CAST.map((cast, i) => {
            const item = document.createElement('li');
            const face = document.createElement('canvas');
            const person = people.get(i);
            const animal = person ? person.face : robotsFaces[spare.indexOf(i)] || CritterSpecies.seatFace(null, i);
            KaboomArt.portrait(face, animal, person ? 'cheer' : spare.includes(i) ? 'idle' : 'sulk');
            const label = document.createElement('strong');
            label.textContent = person ? person.name : spare.includes(i) ? '🤖 ' + CritterSpecies.robotName(i) : 'Free seat';
            item.style.setProperty('--critter', CritterSpecies.accent(animal));
            item.className = person || spare.includes(i) ? '' : 'free';
            item.append(face, label);
            return item;
        }));
    }

    // one big button per rival, in their colour
    function paintThrows(g) {
        const pad = $('throws');
        const me = g.players.findIndex(p => p.id === myId());
        const playing = me >= 0 && g.phase !== 'over';
        pad.hidden = !playing;
        $('turn').hidden = !playing;
        if (!playing) { seats = ''; return; }
        const rivals = g.players.map((p, i) => ({ p, i })).filter(entry => entry.i !== me);
        const key = rivals.map(({ p }) => p.seat + p.name).join('|');
        if (seats !== key) {
            seats = key;
            pad.replaceChildren(...rivals.map(({ p, i }, n) => {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'throw';
                button.dataset.to = i;
                button.style.setProperty('--critter', CritterSpecies.accent(p.face || CritterSpecies.seatFace(null, p.seat)));
                const face = document.createElement('canvas');
                KaboomArt.portrait(face, p.face || CritterSpecies.seatFace(null, p.seat));
                const label = document.createElement('span');
                label.textContent = (n + 1) + ' · Throw to ' + p.name;
                button.append(face, label);
                button.onpointerdown = event => { event.preventDefault(); send({ type: 'pass', to: i }); };
                button.onclick = event => { if (event.detail === 0) send({ type: 'pass', to: i }); };   // keyboard
                return button;
            }));
        }
        const mine = g.phase === 'live' && !g.flight && g.holder === me;
        for (const button of pad.children) button.disabled = !mine || g.held < Kaboom.CATCH_LOCK - .05;
        pad.classList.toggle('mine', mine);
        text('turn', mine ? '💣 You have it! Hold on for points, if you dare.'
            : g.phase === 'boom' ? (g.boomed === me ? '💥 That one was yours.' : 'Phew.')
            : g.phase === 'ready' ? 'Get ready…'
            : g.flight?.to === me ? 'Incoming!' : g.players[g.holder].name + ' has the bomb.');
    }

    function paintResults(g) {
        const order = Kaboom.standings(g.players);
        const best = order[0].score, worst = order[order.length - 1].score;
        const winners = order.filter(p => p.score === best);
        text('result-score', winners.length > 1 ? '🤝 Dead heat! ' + winners.map(p => p.name).join(' and ') : '👑 ' + best + ' points: ' + winners[0].name + ' wins');
        let place = 1;
        $('standings').replaceChildren(...order.map((p, i) => {
            if (i && p.score !== order[i - 1].score) place = i + 1;
            const item = document.createElement('li');
            item.style.setProperty('--critter', CritterSpecies.accent(p.face || CritterSpecies.seatFace(null, p.seat)));
            const name = document.createElement('strong');
            name.textContent = place + '. ' + p.name + (p.score === worst && worst < best ? ' 🥄' : '');
            const score = document.createElement('span');
            score.textContent = p.score + ' points · blown up ' + p.booms + '×';
            item.append(name, score);
            return item;
        }));
        const only = value => {
            const top = Math.max(...g.players.map(value));
            const holders = g.players.filter(p => value(p) === top);
            return top > 0 && holders.length === 1 ? holders[0] : null;
        };
        const awards = [
            [only(p => p.longest), '🧊 Nerves of Steel', p => 'held on for ' + p.longest.toFixed(1) + 's'],
            [only(p => p.booms), '🔥 Extra Crispy', p => 'blown up ' + p.booms + '×'],
            [only(p => p.targeted), '🎯 Public Enemy', p => 'thrown at ' + p.targeted + '×'],
            [g.players.find(p => !p.booms), '🪶 Not a Hair Singed', () => 'never blown up']
        ];
        $('awards').replaceChildren(...awards.filter(([p]) => p).slice(0, 3).map(([p, title, why]) => {
            const item = document.createElement('li');
            item.textContent = title + ': ' + p.name + ' (' + why(p) + ')';
            return item;
        }));
        text('result-quip', view.overQuip || '');
    }

    // the big screen is the commentator, where the browser has a voice
    function say(line) {
        if (!sound || typeof speechSynthesis === 'undefined') return;
        speechSynthesis.cancel();
        speechSynthesis.speak(new SpeechSynthesisUtterance(line));
    }

    // ── the clock ───────────────────────────────────────────────────────────
    function frame(now) {
        requestAnimationFrame(frame);
        const dt = previous ? (now - previous) / 1000 : 0;
        previous = now;
        if (hosting() && game && game.phase !== 'over') {
            const online = new Set(solo || simulation ? [] : humans().map(seat => seat.id));
            for (const p of game.players) p.away = !p.bot && !solo && !simulation && !online.has(p.id);
            Kaboom.step(game, dt);
            const key = [game.phase, game.holder, !!game.flight, game.round].join();
            if (key !== lastKey || now - published > 200) {
                lastKey = key;
                publish();
            }
        }
        const wall = performance.now();
        if (demoAt && wall > demoAt) { demoAt = 0; start(); }
        const g = view.game;
        const heat = g ? Math.min(1, g.lit / 26) : 0;
        KaboomSound.music(Boolean(g && !replay && (g.phase === 'live' || g.phase === 'ready')), heat);
        // your own heart, quickening, while you have it
        if (g?.phase === 'live' && !g.flight && g.players[g.holder]?.id === myId() && wall > beatAt) {
            KaboomSound.play('heart');
            beatAt = wall + 900 - Math.min(1, g.held / 6 + heat / 2) * 520;
        }
        if (g?.phase === 'live' && wall > tickAt) {
            KaboomSound.play('tick');
            tickAt = wall + 700 - heat * 560;
        }
        if (replay && wall >= replay.from) {
            const index = Math.floor((wall - replay.from) / (KaboomFun.SHOW * 1000));
            const clip = replay.clips[index];
            if (!clip) {                       // done: back to the winner, and the scores
                replay = null;
                $('results').hidden = false;
                celebrate();
            } else {
                if (index !== replay.index) {
                    replay.index = index;
                    replay.line = joke(clip.kind === 'boom' ? 'boom' : clip.kind, clip.who);
                    say(replay.line);
                }
                const frame = KaboomFun.frameAt(clip, (wall - replay.from) / 1000 - index * KaboomFun.SHOW);
                if (frame.flight && !replay.flying) KaboomSound.play('throw');
                if (frame.phase === 'boom' && replay.phase !== 'boom') KaboomSound.play('boom');
                replay.flying = !!frame.flight;
                replay.phase = frame.phase;
                KaboomArt.draw(stageCtx, { ...frame, quip: '' }, now / 1000);
                KaboomArt.banner(stageCtx, KaboomFun.TITLES[clip.kind], replay.line);
                return;
            }
        }
        if (g) KaboomArt.draw(stageCtx, g, now / 1000, myId());
    }

    // ── menu, buttons and keys ──────────────────────────────────────────────
    const ui = {
        name: savedName().slice(0, 16),
        code: (params.get('room') || '').slice(0, 4).toUpperCase(),
        vcode: watchCode
    };
    const fromQR = /^[A-Z]{4}$/.test(ui.code);
    window.kc = ui;
    const escAttr = value => String(value ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    const codeField = o => roomCodeInputHTML(o);

    window.kcJoin = () => {
        const name = ui.name.trim();
        if (!name || !/^[A-Z]{4}$/.test(ui.code)) { text('notice', 'Enter your name and the room code.'); return; }
        KaboomSound.unlock();
        if (!solo && !room.mode) room.join(ui.code, name, 'player', CritterSpecies.myFace());
    };
    window.kcWatch = () => {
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
                    ${codeField({ role: 'viewer', id: 'menu-vcode', value: ui.vcode, setter: 'kc.vcode', onEnter: 'kcWatch()' })}</label>
                <button type="button" id="watch-tv">📺 Watch this room</button></div>`,
            you: `<div class="card"><div class="slbl">Who are you?</div>
                <label>Player name<input id="pilot" type="text" maxlength="16" placeholder="Enter name" data-save-name value="${escAttr(ui.name)}"
                    autocomplete="nickname" oninput="kc.name=this.value"></label><div id="faces"></div></div>`,
            join: `<div class="card"><div class="slbl">Join a game</div>
                <label>Room code ${codeField({ role: 'player', id: 'menu-code', value: ui.code, setter: 'kc.code', onEnter: 'kcJoin()' })}</label>
                <button type="button" id="join-btn" class="primary">📱 Join with your phone</button></div>`,
            host: `<div class="card"><div class="slbl">Start a game</div>
                <button type="button" id="host-play-btn" class="primary">🗣️ Host &amp; play on this phone</button>
                <p class="help">No TV handy? This phone hosts the game and joins in as a player.</p></div>`,
            solo: `<div class="card"><div class="slbl">This device</div>
                <button type="button" id="solo-btn" class="primary">🎮 Play solo</button>
                <p class="help">You against three robots. No network needed.</p></div>`
        };
        $('home-cards').innerHTML = (typeof roleSwitchHTML === 'function'
            ? roleSwitchHTML(fromQR ? { current: 'player', roles: ['tv', 'phone', 'player', 'solo'] } : { roles: ['tv', 'phone', 'player', 'solo'] }) : '')
            + (typeof homeCardsHTML === 'function' ? homeCardsHTML(cards) : Object.values(cards).join(''));
        CritterSpecies.startPicker();
        $('host-tv').onclick = () => { if (!solo && !room.mode) { KaboomSound.unlock(); room.host(); } };
        $('watch-tv').onclick = window.kcWatch;
        $('join-btn').onclick = window.kcJoin;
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
    $('sound').onclick = () => {
        sound = !sound;
        try { localStorage.setItem('kaboomcritters-sound', sound ? 'on' : 'off'); } catch (_) {}
        KaboomSound.unlock(); labels();
    };
    $('music').onclick = () => {
        music = !music;
        try { localStorage.setItem('kaboomcritters-music', music ? 'on' : 'off'); } catch (_) {}
        KaboomSound.unlock(); labels();
    };
    $('start').onclick = $('again').onclick = () => send({ type: 'start' });
    $('robot-less').onclick = () => send({ type: 'robots', count: view.robots - 1 });
    $('robot-more').onclick = () => send({ type: 'robots', count: view.robots + 1 });
    for (const button of $('rounds').querySelectorAll('button')) button.onclick = () => send({ type: 'rounds', count: Number(button.dataset.rounds) });
    $('watch-link-btn').onclick = () => {
        const url = location.origin + location.pathname + '?tv=' + room.code;
        if (typeof copyRoomLink === 'function') copyRoomLink(url, $('watch-link-btn'));
    };
    document.addEventListener('pointerdown', () => KaboomSound.unlock(), { once: true });
    document.addEventListener('keydown', event => {
        if (event.target.matches('input') || event.repeat || $('throws').hidden) return;
        const n = /^(?:Digit|Numpad)([1-5])$/.exec(event.code);
        const button = n && $('throws').children[Number(n[1]) - 1];
        if (button && !button.disabled) send({ type: 'pass', to: Number(button.dataset.to) });
    });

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
