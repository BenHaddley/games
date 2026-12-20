// Share or Snatch: the page. The device that opens the room runs the game (shareorsnatch-play.js);
// phones only say what they choose or bet, and are told nobody else's choice until that chest is
// opened. Rooms and seats are retro-rooms.js; the finishes are Bouncing Babies'.
(() => {
    const $ = id => document.getElementById(id);
    const stageCtx = $('stage').getContext('2d');
    const params = new URLSearchParams(location.search);
    const mode = params.get('mode');
    const tvSim = mode === 'tvsimulation';
    const playerSim = mode === 'playersimulation';
    const simulation = tvSim || playerSim;
    const asked = Number(params.get('players'));
    const simPlayers = asked >= 2 && asked <= 6 ? asked : 5;
    const watchCode = (params.get('tv') || '').slice(0, 4).toUpperCase();
    const FINISH = 5200;

    let game = null;               // host only
    let view = { phase: 'menu' };
    let solo = false, robots = 0;
    let sound = true, music = true;
    let published = 0, lastKey = '', previous = 0, againAt = 0, demoAt = 0, tickAt = 0, seenAt = 0;
    let quip = '', words = null;   // host: what is said this round, and at the end
    let ending = null;             // this screen's finishes

    try {
        sound = localStorage.getItem('shareorsnatch-sound') !== 'off';
        music = localStorage.getItem('shareorsnatch-music') !== 'off';
    } catch (_) {}

    function text(id, value) {
        const el = $(id);
        if (el.textContent !== value) el.textContent = value;
    }

    const room = RetroRooms.connect('shareorsnatch-', {
        holdMs: 3 * 60000,
        limit: Snatch.MAX,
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
    // a partner is needed; an odd table is fine, since whoever sits out has bets to place
    const botCount = people => Math.max(0, Math.min(Snatch.MAX - people, Math.max(solo ? (robots || 3) : robots, people === 1 ? 1 : 0)));

    function joke(bank, names) {
        let recent = [];
        try { recent = JSON.parse(localStorage.getItem('shareorsnatch-jokes')) || []; } catch (_) {}
        const got = Snatch.pick(bank, names, Array.isArray(recent) ? recent : []);
        try { localStorage.setItem('shareorsnatch-jokes', JSON.stringify(got.recent)); } catch (_) {}
        return got.line;
    }
    // the finishes: the winner or a dead heat, then whoever is last
    function finishes() {
        const list = game.players.slice().sort((a, b) => b.score - a.score);
        const best = list[0].score, worst = list[list.length - 1].score;
        const short = p => ({ name: p.name, seat: p.seat, face: p.face, score: p.score });
        const winners = list.filter(p => p.score === best), last = list.filter(p => p.score === worst);
        if (best === worst) return [{ kind: 'level', players: winners.map(short), title: 'DEAD HEAT!', sub: 'ALL ON ' + best + ' GOLD', line: joke('level', []) }];
        const names = players => players.map(p => p.name.toUpperCase()).join(' & ');
        const scenes = [winners.length > 1
            ? { kind: 'level', players: winners.map(short), title: 'DEAD HEAT!', sub: names(winners) + ': ' + best + ' EACH', line: joke('level', []) }
            : { kind: 'win', players: winners.map(short), title: names(winners) + ' WINS!', sub: best + ' GOLD', line: joke(winners[0].snatched ? 'winner' : 'saint', [winners[0].name]) }];
        scenes.push({ kind: 'spoon', players: last.map(short), title: 'WOODEN SPOON!', sub: 'AWARDED TO ' + names(last), line: joke('spoon', [last[0].name]) });
        return scenes;
    }

    // Somebody who came back on a new tab has a new id: their critter is still theirs.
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
        if (game?.phase === 'reveal' && !quip) { const o = Snatch.outcome(game.history[game.history.length - 1].pair); quip = joke(o.kind, o.names); }
        if (game && game.phase !== 'reveal') quip = '';
        if (game?.phase === 'over' && !words) words = { finishes: finishes() };
        const base = {
            phase: game ? 'game' : 'lobby', quip, over: game?.phase === 'over' ? words : null,
            roster: people.map(seat => ({ id: seat.id, name: seat.name, seat: seat.slot, face: CritterSpecies.seatFace(seat, seat.slot) })),
            captain: room.captain(), robots: botCount(people.length)
        };
        // the shared tests read these: a row per seat that stays tied to the player's real score
        window.H = { phase: game ? game.phase : 'lobby', players: game
            ? game.players.map(p => ({ name: p.name, get score() { return p.score; }, set score(v) { p.score = v; } }))
            : base.roster.map(p => ({ name: p.name, score: 0 })) };
        window.connectedPlayers = () => humans().map(seat => ({ name: seat.name }));
        published = performance.now();
        show({ ...base, game: game && Snatch.view(game, myId()) });
        // each phone may see its own choice, bet and grudges, so those are sent seat by seat
        if (room.mode === 'tv' || room.mode === 'host') {
            const mine = game ? Object.fromEntries(game.players.map(p => {
                const own = Snatch.view(game, p.id).players.find(o => o.id === p.id);
                return [p.id, { choice: own.choice, bet: own.bet, history: own.history }];
            })) : {};
            room.publish({ ...base, game: game && Snatch.view(game), mine });
        }
    }

    function start() {
        let players;
        const taken = new Set();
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
            for (let i = 0, wanted = botCount(players.length); i < Snatch.MAX && wanted > 0; i++) {
                if (seated.has(i)) continue;
                players.push(robot(i));
                wanted--;
            }
            players.sort((a, b) => a.seat - b.seat);
        }
        game = Snatch.create(players);
        quip = '';
        words = null;
        publish();
    }

    function command(id, msg, captain) {
        if (game && ['choose', 'promise', 'bet'].includes(msg.type)) {
            const index = game.players.findIndex(p => p.id === id);
            const done = msg.type === 'choose' ? Snatch.choose(game, index, msg.choice)
                : msg.type === 'promise' ? Snatch.promise(game, index, msg.on) : Snatch.bet(game, index, msg.guess);
            if (done) publish();
            return;
        }
        if (!captain || (game && game.phase !== 'over')) return;
        if (msg.type === 'start') start();
        else if (msg.type === 'robots') { robots = Math.max(0, Math.min(Snatch.MAX - 1, Math.floor(msg.count) || 0)); publish(); }
    }
    function send(msg) {
        KaboomSound.unlock();
        if (room.mode === 'phone') room.send(msg);
        else command(myId() || room.selfId, msg, true);
    }

    function celebrate() {
        if (typeof startConfetti === 'function') startConfetti(2600, ['#5fe06a', '#ffd93d', '#ff5d8f', '#4cc9ff']);
    }
    const meIn = g => g?.players.find(p => p.id === myId());

    // your buttons, and the line that tells you where you stand
    function paintChoices(g, me) {
        const index = g.players.indexOf(me);
        const pair = g.pairs.find(p => p.includes(index));
        const spot = g.pairs[g.spot].map(i => g.players[i]);
        const watching = g.phase === 'bet' && !g.pairs[g.spot].includes(index);
        const choosing = g.phase === 'choose' && Boolean(pair);
        $('acts').hidden = !choosing;
        $('bets').hidden = !watching;
        const set = (button, on) => { button.classList.toggle('on', on); button.setAttribute('aria-pressed', String(on)); };
        for (const b of $('acts').querySelectorAll('[data-choice]')) set(b, me.choice === b.dataset.choice);
        set($('promise'), me.promised);
        for (const b of $('bets').querySelectorAll('[data-guess]')) set(b, me.bet === b.dataset.guess);
        const them = pair ? g.players[pair[0] === index ? pair[1] : pair[0]] : null;
        // a grudge, or a warm memory
        const last = them && me.history?.[them.id];
        const memory = last === 'snatch' ? ' Last time, ' + them.name + ' robbed you!' : last === 'share' ? ' Last time, ' + them.name + ' shared with you.' : '';
        const gained = (me.gain >= 0 ? '+' : '') + me.gain;
        text('turn', g.phase === 'ready' || g.phase === 'choose'
            ? (them ? 'You and ' + them.name + '. Talk it out, then choose.' + memory + (them.promised ? ' ' + them.name + ' promises to share.' : '') : g.chest === 'final' ? 'The top two play for it. Get ready to bet.' : 'You sit this one out: +' + Snatch.SAT_OUT + ' gold. Get ready to bet.')
            : g.phase === 'bet' ? (watching ? 'What will ' + spot[0].name + ' and ' + spot[1].name + ' do?' : 'You’re up! Look innocent.')
            : g.phase === 'reveal' && (me.gain || me.betRight !== null) ? (me.betRight === false ? 'Bad guess.' : gained + ' for you.')
            : 'Watch the screen…');
    }

    function show(state) {
        if (state.mine && state.game && state.self in state.mine) {
            const me = state.game.players.find(p => p.id === state.self);
            if (me) Object.assign(me, state.mine[state.self]);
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
            if (g.phase === 'ready' || g.phase === 'choose') KaboomSound.play('ready');
            if (g.phase === 'bet') KaboomSound.play('tick');
            if (g.phase === 'reveal') {
                // the drumroll, then whatever the chest had in it
                for (let i = 0; i < 10; i++) setTimeout(() => KaboomSound.play('tick'), i * SnatchArt.DRUM * 100);
                setTimeout(() => {
                    const takers = g.pairs[g.spot].filter(i => g.players[i].did === 'snatch').length;
                    KaboomSound.play(takers === 2 ? 'boom' : takers === 1 ? 'thud' : 'rip');
                    if (takers === 2 && g.pairs[g.spot].some(i => g.players[i].id === myId())) navigator.vibrate?.(350);
                    say(view.quip);
                }, SnatchArt.DRUM * 1000);
            }
            if (over) {
                const scenes = state.over ? state.over.finishes : [];
                ending = { scenes, from: performance.now(), at: -1 };
                const hold = 2000 + scenes.length * FINISH;
                againAt = performance.now() + hold;
                setTimeout(() => { $('again').disabled = false; }, hold);
                if (tvSim) demoAt = performance.now() + hold + 7000;
            }
        }
        if (!over) ending = null;
        $('results').hidden = !over || ending !== null;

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
            text('roster', state.roster.map(p => p.face + ' ' + p.name).join('  ·  ') || 'Waiting for partners in crime…');
            $('captain-controls').hidden = !captain;
            text('robot-count', String(state.robots));
            const lead = state.roster.find(p => p.id === state.captain);
            text('lobby-hint', captain ? 'Two to six. Pairs take turns in the spotlight while the rest bet on them.'
                : lead ? lead.name + ' opens the first chest.' : 'Scan to join. The first player starts.');
            $('start').hidden = !captain;
            $('start').disabled = !state.roster.length;
        }
        const me = meIn(g);
        $('choices').hidden = !me || over;
        $('turn').hidden = !me || over;
        if (me && !over) paintChoices(g, me);
        if (over) {
            const list = g.players.slice().sort((a, b) => b.score - a.score);
            const best = list[0].score, worst = list[list.length - 1].score;
            const winners = list.filter(p => p.score === best);
            text('result-score', winners.length > 1 ? '🤝 Dead heat! ' + winners.map(p => p.name).join(' and ') : '👑 ' + list[0].name + ' wins with ' + best + ' gold');
            let place = 1;
            $('standings').replaceChildren(...list.map((p, i) => {
                if (i && p.score !== list[i - 1].score) place = i + 1;
                const item = document.createElement('li');
                item.style.setProperty('--critter', CritterSpecies.accent(p.face || CritterSpecies.seatFace(null, p.seat)));
                const name = document.createElement('strong');
                name.textContent = place + '. ' + p.name + (p.score === worst && worst < best ? ' 🥄' : '') + (p.style ? ' (' + p.style + ')' : '');
                const score = document.createElement('span');
                score.textContent = p.score + ' gold · shared ' + p.shared + ' · snatched ' + p.snatched;
                item.append(name, score);
                return item;
            }));
            const only = value => {
                const top = Math.max(...g.players.map(value)), holders = g.players.filter(p => value(p) === top);
                return top > 0 && holders.length === 1 ? holders[0] : null;
            };
            const awards = [
                [only(p => p.fibs), '🤥 Biggest Fibber', p => p.fibs + ' broken promises'],
                [only(p => p.guessed), '🔮 Best Guesser', p => p.guessed + ' good bets'],
                [only(p => p.suckered), '🐑 Too Trusting', p => 'robbed ' + p.suckered + '×'],
                [only(p => p.snatched), '🧤 Stickiest Fingers', p => 'snatched ' + p.snatched + '×'],
                [g.players.find(p => !p.snatched && p.shared), '😇 Never Snatched', () => 'every single time']
            ];
            $('awards').replaceChildren(...awards.filter(([p]) => p).slice(0, 3).map(([p, title, why]) => {
                const item = document.createElement('li');
                item.textContent = title + ': ' + p.name + ' (' + why(p) + ')';
                return item;
            }));
            text('result-quip', (state.over?.finishes || []).map(s => s.line).join(' '));
            $('again').hidden = !captain || tv;
            $('again').disabled = performance.now() < againAt;
            const invite = Boolean(room.code) && (tv || room.mode === 'host');
            $('results-join').hidden = !invite;
            if (invite) { text('results-code', room.code); if (!$('results-qr').innerHTML) room.qr($('results-qr')); }
            const lead = state.roster.find(p => p.id === state.captain);
            text('result-hint', captain && !tv ? '' : lead ? lead.name + ' can start another.' : '');
        } else $('results-qr').innerHTML = '';
    }

    // the finishes, then the scores
    function drawEnding(wall) {
        const age = wall - ending.from, i = Math.floor(age / FINISH), scene = ending.scenes[i];
        if (!scene) return false;
        if (ending.at !== i) {
            ending.at = i;
            KaboomSound.play(scene.kind === 'spoon' ? 'thud' : 'win');
            if (scene.kind !== 'spoon') celebrate();
            say(scene.line);
        }
        SnatchArt.finale(stageCtx, scene, (age - i * FINISH) / 1000, wall / 1000);
        return true;
    }
    // the big screen is the commentator, where the browser has a voice
    function say(line) {
        if (!sound || !bigScreen() || typeof speechSynthesis === 'undefined') return;
        speechSynthesis.cancel();
        speechSynthesis.speak(new SpeechSynthesisUtterance(line));
    }

    function frame(now) {
        requestAnimationFrame(frame);
        const dt = previous ? (now - previous) / 1000 : 0;
        previous = now;
        const wall = performance.now();
        if (hosting() && game && game.phase !== 'over') {
            const online = new Set(solo || simulation ? [] : humans().map(seat => seat.id));
            for (const p of game.players) p.away = !p.bot && !solo && !simulation && !online.has(p.id);
            Snatch.step(game, dt);
            const key = [game.phase, game.round, game.spot, ...game.players.map(p => [p.choice ? 1 : 0, p.promised ? 1 : 0, p.bet].join(''))].join();
            if (key !== lastKey || wall - published > 500) { lastKey = key; publish(); }
        }
        if (demoAt && wall > demoAt) { demoAt = 0; start(); }
        const g = view.game;
        KaboomSound.music(Boolean(g && g.phase !== 'over'), g ? (g.phase === 'bet' ? .5 : .1) + g.round / g.rounds * .4 : 0);
        if (!g) return;
        const time = g.time + Math.min(1, (wall - seenAt) / 1000);
        const limit = g.phase === 'choose' ? Snatch.CHOOSE : g.phase === 'bet' ? Snatch.BET : 0;
        if (limit && time - g.since > limit - 4 && wall > tickAt) { KaboomSound.play('tick'); tickAt = wall + 500; }
        if (ending) {
            if (drawEnding(wall)) return;
            ending = null;
            $('results').hidden = false;
        }
        SnatchArt.draw(stageCtx, { ...g, time }, myId(), wall / 1000, view.quip);
    }

    // ── menu, buttons and keys ──────────────────────────────────────────────
    const ui = { name: savedName().slice(0, 16), code: (params.get('room') || '').slice(0, 4).toUpperCase(), vcode: watchCode };
    const fromQR = /^[A-Z]{4}$/.test(ui.code);
    window.ss = ui;
    const escAttr = value => String(value ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    window.ssJoin = () => {
        if (!ui.name.trim() || !/^[A-Z]{4}$/.test(ui.code)) { text('notice', 'Enter your name and the room code.'); return; }
        KaboomSound.unlock();
        if (!solo && !room.mode) room.join(ui.code, ui.name.trim(), 'player', CritterSpecies.myFace());
    };
    window.ssWatch = () => {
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
                    ${roomCodeInputHTML({ role: 'viewer', id: 'menu-vcode', value: ui.vcode, setter: 'ss.vcode', onEnter: 'ssWatch()' })}</label>
                <button type="button" id="watch-tv">📺 Watch this room</button></div>`,
            you: `<div class="card"><div class="slbl">Who are you?</div>
                <label>Player name<input id="pilot" type="text" maxlength="16" placeholder="Enter name" data-save-name value="${escAttr(ui.name)}"
                    autocomplete="nickname" oninput="ss.name=this.value"></label><div id="faces"></div></div>`,
            join: `<div class="card"><div class="slbl">Join a game</div>
                <label>Room code ${roomCodeInputHTML({ role: 'player', id: 'menu-code', value: ui.code, setter: 'ss.code', onEnter: 'ssJoin()' })}</label>
                <button type="button" id="join-btn" class="primary">📱 Join with your phone</button></div>`,
            host: `<div class="card"><div class="slbl">Start a game</div>
                <button type="button" id="host-play-btn" class="primary">🗣️ Host &amp; play on this phone</button>
                <p class="help">No TV handy? This phone hosts the game and plays too.</p></div>`,
            solo: `<div class="card"><div class="slbl">This device</div>
                <button type="button" id="solo-btn" class="primary">🎮 Play solo</button>
                <p class="help">You and three robots, each with its own idea of fair play.</p></div>`
        };
        $('home-cards').innerHTML = (typeof roleSwitchHTML === 'function'
            ? roleSwitchHTML(fromQR ? { current: 'player', roles: ['tv', 'phone', 'player', 'solo'] } : { roles: ['tv', 'phone', 'player', 'solo'] }) : '')
            + (typeof homeCardsHTML === 'function' ? homeCardsHTML(cards) : Object.values(cards).join(''));
        CritterSpecies.startPicker();
        $('host-tv').onclick = () => { if (!solo && !room.mode) { KaboomSound.unlock(); room.host(); } };
        $('watch-tv').onclick = window.ssWatch;
        $('join-btn').onclick = window.ssJoin;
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
            try { localStorage.setItem('shareorsnatch-' + id, (id === 'sound' ? sound : music) ? 'on' : 'off'); } catch (_) {}
            KaboomSound.unlock();
            labels();
        };
    }
    for (const button of $('acts').querySelectorAll('[data-choice]')) button.onclick = () => send({ type: 'choose', choice: button.dataset.choice });
    $('promise').onclick = () => send({ type: 'promise', on: !meIn(view.game)?.promised });
    for (const button of $('bets').querySelectorAll('[data-guess]')) button.onclick = () => send({ type: 'bet', guess: button.dataset.guess });
    $('start').onclick = $('again').onclick = () => send({ type: 'start' });
    $('robot-less').onclick = () => send({ type: 'robots', count: view.robots - 1 });
    $('robot-more').onclick = () => send({ type: 'robots', count: view.robots + 1 });
    $('watch-link-btn').onclick = () => {
        if (typeof copyRoomLink === 'function') copyRoomLink(location.origin + location.pathname + '?tv=' + room.code, $('watch-link-btn'));
    };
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
