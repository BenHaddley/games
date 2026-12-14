// Bindings used by the repository's shared tone() function.
let AC;
let sfxGain;

(() => {
    const $ = id => document.getElementById(id);
    const { WIDTH, HEIGHT, GROUND, FLOOR } = CityBomber;
    const renderBoards = RetroRooms.makeBoards($('boards'), WIDTH, HEIGHT);
    const localCtx = $('screen').getContext('2d');
    const team = document.body.dataset.variant === 'team';
    const pilotColors = ['#8feeff', '#ff9ce6', '#ffdc8b', '#a9eda9'];
    const colors = [
        ['#79689d', '#514574', '#f7c581'], ['#657bb2', '#405780', '#a8e6ee'],
        ['#ad758a', '#744f71', '#ffe293'], ['#6d929d', '#456a7e', '#c6e7a0']
    ];
    const planeSprite = [
        '....cbb.......', '...cbbbc..ww..', '.cwbbbccccw...', 'cccccccccccccw',
        '..bbbbbbbbbc..', '....bccc......', '......c.......'
    ];
    const planeColors = { c: '#ffc877', b: '#a85a4a', w: '#fff2bd' };
    const melody = [330, 0, 392, 330, 440, 0, 392, 294, 330, 0, 294, 262, 294, 330, 0, 262];
    const bass = [110, 110, 98, 98, 130.81, 130.81, 98, 110];
    const params = new URLSearchParams(location.search);
    const mode = params.get('mode');
    const tvSim = mode === 'tvsimulation';
    const playerSim = mode === 'playersimulation';
    const simulation = tvSim || playerSim;
    const requestedPlayers = Number(params.get('players'));
    const simPlayers = Number.isInteger(requestedPlayers) && requestedPlayers >= 1 && requestedPlayers <= 4 ? requestedPlayers : 4;
    let solo = false;
    let entries = [];
    let round = null;
    let phase = 'menu';
    let snapshot = { phase: 'menu' };
    let best = 0;
    let soundOn = true;
    let heldPointer = null;
    let heldKey = false;
    let lastFrame = 0;
    let localWorld = null;      // phone-side deterministic copy of the round
    let localKey = '';          // stage + roster/self key the copy was built from
    let phoneLink = true;       // false while the phone's data link is down (the host freezes the flight then anyway)
    let hostClock = { t: 0, at: 0 };   // phone-side estimate of the host's sim clock
    let syncEcho = null;        // host-side: the last phone clock-sync to echo back
    let nextBeat = 0;
    let beat = 0;

    try {
        soundOn = localStorage.getItem('citybomber-sound') !== 'off';
        best = Math.max(0, Number(localStorage.getItem('citybomber-best')) || 0);
    } catch (_) {}

    function note(id, value) {
        const el = $(id);
        if (el.textContent !== value) el.textContent = value;
    }

    note('game-title', document.title);
    note('join-title', 'Join ' + document.title);
    note('intro', team
        ? 'Clear one city and land every pilot safely. Larger crews face taller buildings and a quicker descent. Once the city is clear, the whole crew starts its landing approach.'
        : 'Your plane drops lower on every pass. Clear the skyline before you run out of room to land.');
    if (team) {
        $('team-setup-hint').hidden = false;
    }

    function unlockSound() {
        if (!soundOn || room.mode === 'phone') return;
        const Context = window.AudioContext || window.webkitAudioContext;
        if (!Context) return;
        try {
            if (!AC) {
                AC = new Context();
                sfxGain = AC.createGain();
                sfxGain.gain.value = .46;
                sfxGain.connect(AC.destination);
            }
            if (AC.state === 'suspended') AC.resume().catch(() => {});
        } catch (_) { /* The game still runs when Web Audio is unavailable. */ }
    }

    function sound(event) {
        if (!soundOn || AC?.state !== 'running') return;
        const voice = (freq, dur, slide, vol, type = 'square', when = 0) =>
            tone(freq, dur, { type, vol, slide, when, lp: 1650, attack: .004 });
        if (event === 'drop') voice(695, .28, 108, .20, 'triangle');
        if (event === 'hit') voice(155, .18, 52, .29, 'sawtooth');
        if (event === 'miss') voice(102, .12, 41, .16, 'triangle');
        if (event === 'crash') voice(188, .46, 29, .32, 'sawtooth');
        if (event === 'land') [523, 659, 784, 1047].forEach((freq, i) => voice(freq, .24, 0, .18, 'square', i * .13));
    }

    function music() {
        if (!soundOn || AC?.state !== 'running' || phase !== 'playing' || document.hidden) {
            nextBeat = beat = 0;
            return;
        }
        const now = AC.currentTime;
        if (nextBeat < now - .08) nextBeat = now + .025;
        if (nextBeat >= now + .09) return;
        const when = Math.max(0, nextBeat - now);
        const freq = melody[beat % melody.length];
        if (freq) tone(freq, .14, { type: 'square', vol: .054, when, lp: 1250 });
        if (beat % 2 === 0) tone(bass[(beat / 2) % bass.length], .21, { type: 'triangle', vol: .09, when });
        beat++;
        nextBeat += .18;
    }

    function setSoundLabel() {
        note('sound', soundOn ? 'Sound on' : 'Sound off');
        $('sound').setAttribute('aria-pressed', String(soundOn));
    }

    function active(pilot) {
        return !pilot.forfeit && pilot.game.phase === 'flying';
    }

    function label(row) {
        if (row.status === 'landed') return 'Landed · ' + row.score + ' pts';
        if (row.status === 'crash') return 'Plane down · ' + row.score + ' pts';
        if (row.status === 'forfeit') return 'Disconnected · ' + row.score + ' pts';
        return row.score + ' pts · ' + row.remaining + ' left';
    }

    function stateFor(pilot) {
        return {
            id: pilot.id, name: pilot.name, slot: pilot.slot, score: pilot.game.score, time: pilot.game.time,
            remaining: pilot.game.buildings.filter(b => b.floors).length, busy: Boolean(pilot.game.bomb),
            status: pilot.forfeit ? 'forfeit' : pilot.game.phase
        };
    }

    function show(state) {
        const previous = snapshot;
        const before = previous.phase;
        snapshot = state;
        phoneLink = true;   // receiving any view means the link is live again
        const hostplay = room.mode === 'host';
        const tv = tvSim || room.mode === 'tv' || room.mode === 'viewer';
        const remote = room.mode === 'phone';
        const self = state.rows?.find(p => p.id === (hostplay ? room.selfId : remote ? state.self : 'solo'));
        if (self && before === 'playing' && previous.stage === state.stage && navigator.maxTouchPoints > 0 && !document.hidden) {
            const old = previous.rows.find(p => p.id === self.id);
            if (old && self.remaining < old.remaining) navigator.vibrate?.([40, 35, 50]);
            else if (old && !old.busy && self.busy) navigator.vibrate?.(20);
        }
        const captain = remote ? state.self === state.captain : room.mode !== 'viewer';
        const playing = state.phase === 'playing';
        const over = state.phase === 'results';
        const setup = state.phase === 'lobby';
        const flying = playing && self?.status === 'flying' && !state.paused;
        document.body.classList.toggle('tv', tv);
        document.body.classList.toggle('controller', remote || hostplay);
        $('menu').hidden = state.phase !== 'menu';
        $('lobby').hidden = !(tv || hostplay) || !setup;
        $('brief').hidden = !setup || tv;
        $('setup').hidden = !captain;
        $('run').hidden = !playing;
        $('screen-wrap').hidden = !solo && !((remote || hostplay) && self) && !(tv && team);
        $('boards').hidden = !tv || team;
        $('sound').hidden = remote;
        $('bomb').hidden = !flying;
        $('bomb').toggleAttribute('data-busy', Boolean(self?.busy));
        $('controller-name').hidden = !(remote || hostplay) || !self;
        $('result').hidden = !over;
        $('standings').hidden = solo && !playerSim && !team;
        if (!flying) release();

        if (setup) {
            $('join-info').hidden = room.mode === 'viewer';
            const roster = state.roster || [];
            const names = roster.map(p => (p.slot + 1) + 'P ' + p.name).join('  ·  ');
            const lead = roster.find(p => p.id === state.captain);
            note('roster', names || 'Waiting for pilots…');
            const hint = lead ? lead.name + ' starts the flight from their phone.' : 'Scan to join. Up to four pilots can fly together.';
            note('lobby-hint', hint);
            note('brief-title', captain ? 'Ready to fly' : 'Waiting for the captain');
            note('brief-roster', names);
            if (before !== 'lobby' && state.settings) {
                $('difficulty').value = String(state.settings.difficulty);
                $('speed').value = state.settings.fast ? 'fast' : 'slow';
            }
        }
        if (playing) {
            note('controller-name', self ? (self.slot + 1) + 'P ' + self.name : '');
            const landedCount = state.rows.filter(p => p.status === 'landed').length;
            note('score', 'CITY ' + state.stage + (team ? '  ·  ' + landedCount + '/' + state.rows.length + ' pilots landed'
                : self ? '  ·  ' + self.score.toLocaleString() + ' PTS' : ''));
            const remaining = team ? state.rows[0]?.remaining : self?.remaining;
            note('remaining', remaining === undefined ? '' : remaining ? remaining + ' obstacles left'
                : team ? 'Runway clear · Landing' : 'Runway clear');
            note('run-hint', state.paused ? 'Flight paused while a pilot reconnects.' : tv ? '' : !flying ? (self ? label(self) + '. ' : '') + 'Waiting for the round to finish.'
                : remote ? 'Press and release to drop a bomb.' : 'Space or press and release the button.');
            note('bomb', self?.busy ? 'Bomb in air' : 'Drop bomb');
        }
        if (playing && remote) {
            // Event-driven local prediction: rebuild the deterministic world once per
            // round (or on rejoin into a fresh round), then only bomb launches and
            // status changes cross the wire, inside this same change-driven view.
            // In team mode every phone carries the whole shared city; in competitive
            // mode each phone carries just its own plane and its own copy of the city.
            const key = state.stage + '|' + (team ? state.rows.map(p => p.slot + ':' + p.id).join(',') : state.self);
            if (!localWorld || before !== 'playing' || localKey !== key) {
                localKey = key;
                if (team) {
                    let buildings;
                    localWorld = state.rows.map(row => {
                        const game = CityBomber.create({
                            difficulty: state.settings.difficulty, fast: state.settings.fast,
                            seed: state.settings.seed, stage: state.settings.stage,
                            buildings, slot: row.slot, crewSize: state.rows.length, team: true
                        });
                        if (team) buildings = game.buildings;
                        return { id: row.id, slot: row.slot, game };
                    });
                } else {
                    localWorld = [{
                        id: state.self,
                        slot: 0,
                        game: CityBomber.create({
                            difficulty: state.settings.difficulty, fast: state.settings.fast,
                            seed: state.settings.seed, stage: state.settings.stage
                        })
                    }];
                }
                // A phone builds its copy the moment the first view arrives, so it
                // starts behind the host by the network latency. Fast-forward the
                // copy to the host's published clock in small deterministic steps —
                // same seed, same inputs, so it lands exactly where the host is.
                const anchor = team
                    ? Math.max(...state.rows.map(r => r.time ?? 0))
                    : state.rows.find(r => r.id === state.self)?.time ?? 0;
                const games = localWorld.map(p => p.game);
                let remain = Math.max(0, anchor - (games[0]?.time ?? 0));
                while (remain > .02) {
                    const hop = Math.min(remain, .1);
                    if (team) CityBomber.stepTeam(games, hop);
                    else CityBomber.step(games[0], hop);
                    remain -= hop;
                }
                // Measure the clock offset right away, so the fast-forward is
                // refined by a true round-trip measurement on the next view.
                room.send({ type: 'sync', at: performance.now() });
            }
            for (const bomb of state.bombs || []) {
                if (!team && bomb.id !== state.self) continue;
                const pilot = localWorld.find(p => p.id === bomb.id);
                if (pilot?.game.phase === 'flying' && !pilot.game.bomb) pilot.game.bomb = { x: bomb.x, y: bomb.y };
            }
            for (const row of state.rows) {
                if (!team && row.id !== state.self) continue;
                const game = localWorld.find(p => p.id === row.id)?.game;
                if (game && row.status !== 'forfeit' && game.phase !== row.status) {
                    game.phase = row.status;
                    if (row.status === 'landed') game.y = GROUND - 4;
                    if (row.status === 'crash' && !game.blast) game.blast = { x: game.x, y: game.y, age: 0 };
                }
            }
        } else if (remote) {
            localWorld = null;
            localKey = '';
        }
        if (over) {
            const landed = team ? state.rows.every(p => p.status === 'landed') : state.rows.some(p => (!playerSim || p.id === 'solo') && p.status === 'landed');
            note('result-title', team ? (landed ? 'Everyone landed safely' : 'Team flight failed')
                : solo && !playerSim ? (landed ? 'Safe landing' : 'Plane down') : 'Flight results');
            note('result-score', solo && !playerSim && !team ? self.score.toLocaleString() + ' points · Best ' + state.best.toLocaleString() : 'City ' + state.stage);
            const lead = state.roster?.find(p => p.id === state.captain);
            note('result-hint', captain && !tv ? (landed ? 'The next city has a taller skyline.' : 'Retry this skyline or change the flight settings.')
                : tvSim ? 'The next flight starts automatically.' : lead ? lead.name + ' can start the next flight.' : 'Join room ' + room.code + ' to start another flight.');
            $('result-actions').hidden = tv || !captain;
            note('next', landed ? 'Next city' : 'Retry city');
            if (!solo || playerSim || team) RetroRooms.scorecard($('standings'), state.rows, label, !team);
        }
    }

    function publish() {
        const roster = room.roster().filter(p => p.online);
        const rows = entries.map(stateFor);
        if (phase === 'results' && !team) rows.sort((a, b) =>
            Number(b.status === 'landed') - Number(a.status === 'landed')
            || Number(a.status === 'forfeit') - Number(b.status === 'forfeit') || b.score - a.score || a.time - b.time);
        const paused = team && (room.mode === 'tv' || room.mode === 'host') && phase === 'playing'
            && entries.some(p => active(p) && !roster.some(seat => seat.id === p.id));
        // Phones run the same deterministic simulation, so in-round traffic is only
        // what changed: each bomb launch rides this snapshot in `bombs`, and every
        // hit/land/crash already triggers one of these publishes. No 50 ms
        // positional stream — the phone knows where its plane is going to be.
        // Spectator TVs mirror the sims the same way.
        const state = { phase, roster, rows, paused, captain: room.captain(), stage: round?.stage, settings: round, best,
            bombs: entries.flatMap(p => p.game.bomb ? [{ id: p.id, x: p.game.bomb.x, y: p.game.bomb.y }] : []),
            sims: entries.map(p => ({ id: p.id, slot: p.slot, name: p.name, forfeit: p.forfeit, game: p.game })),
            sync: syncEcho };
        syncEcho = null;
        show(state);
        if (room.mode === 'tv' || room.mode === 'host') room.publish(state);
    }

    function bindRoster() {
        if (phase === 'menu') {
            phase = 'lobby';
            note('room-code', room.code);
            room.qr($('qr'));
        }
        publish();
    }

    const room = RetroRooms.connect(team ? 'skyline-team-' : 'citybomber-v2-', {
        accepting: () => phase !== 'playing', notice: message => note('notice', message),
        onRoster: bindRoster, onInput: command,
        onView(state) {
            // The host echoed a clock sync: its sim time was `hostT` when our
            // ping was processed, which was roughly half the round-trip ago.
            if (state.sync && state.sync.id === state.self) {
                hostClock = { t: state.sync.hostT + (performance.now() - state.sync.at) / 2000, at: performance.now() };
            } else if (state.phase === 'playing' && hostClock.at === 0) {
                // First playing view: anchor to this pilot's row time (lobby
                // views carry no clock worth extrapolating).
                hostClock = { t: state.rows?.find(r => r.id === state.self)?.time ?? 0, at: performance.now() };
            }
            show(state);
            // A spectator TV mirrors every pilot's deterministic world and steps it
            // locally between publishes, exactly like the phones do.
            if (room.mode === 'viewer') {
                phase = state.phase;
                if (state.sims) entries = state.sims.map(sim => ({ ...sim, online: true }));
            }
        },
        onLink(up) { phoneLink = up; }
    });

    function start(settings, carry = false) {
        const difficulty = Number(settings.difficulty);
        if (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > 5 || typeof settings.fast !== 'boolean') return;
        const prior = entries;
        const advanced = carry && (team ? CityBomber.teamCleared(prior.map(p => p.game))
            : prior.some(p => (!playerSim || p.id === 'solo') && p.game.phase === 'landed'));
        const stage = carry ? round.stage + Number(advanced) : 1;
        const seed = carry ? round.seed : Math.floor(Math.random() * 2 ** 32);
        const pilotList = solo ? [{ id: 'solo', name: 'You', slot: 0 }] : room.roster().filter(p => p.online);
        if (simulation || (team && solo)) {
            const total = simulation ? simPlayers : 4;
            for (let slot = pilotList.length; slot < total; slot++) {
                pilotList.push({ id: 'bot-' + slot, name: ['Aster', 'Cleo', 'Finn', 'Rory'][slot], slot, bot: true });
            }
        }
        if (!pilotList.length) return;
        room.prune();
        round = { difficulty, fast: settings.fast, seed, stage };
        let buildings;
        entries = pilotList.map(p => {
            const game = CityBomber.create({
                ...round, buildings, slot: team ? p.slot : 0, crewSize: team ? pilotList.length : 1, team,
                score: solo && advanced && !team ? prior[0].game.score : 0
            });
            if (team) buildings = game.buildings;
            return { ...p, online: true, forfeit: false, game };
        });
        phase = 'playing';
        release();
        publish();
        if (solo) $('bomb').focus({ preventScroll: true });
    }

    function command(id, msg, captain) {
        if (msg.type === 'sync') {
            // A phone is measuring the clock offset: echo its timestamp back
            // with this host's sim time, in the very next publish.
            const pilot = entries.find(p => p.id === id);
            if (pilot && phase === 'playing') {
                syncEcho = { id, at: msg.at, hostT: team ? Math.max(...entries.map(p => p.game.time)) : pilot.game.time };
                publish();
            }
            return;
        }
        if (msg.type === 'drop' && phase === 'playing' && !snapshot.paused) {
            const pilot = entries.find(p => p.id === id && active(p));
            if (pilot && CityBomber.drop(pilot.game)) {
                sound('drop');
                publish();
            }
        } else if (captain) {
            if (msg.type === 'start' && phase === 'lobby') start(msg);
            if (msg.type === 'continue' && phase === 'results') start(round, true);
            if (msg.type === 'settings' && phase === 'results') {
                phase = 'lobby';
                publish();
            }
        }
    }

    function send(msg) {
        if (room.mode === 'phone') room.send(msg);
        else if (solo) {
            unlockSound();
            command('solo', msg, true);
        } else if (room.mode === 'host') {
            // The host plays from its own device: its inputs are applied locally.
            command(room.selfId, msg, true);
        }
    }

    function drop() {
        const self = snapshot.rows?.find(p => p.id === (solo ? 'solo' : room.mode === 'host' ? room.selfId : snapshot.self));
        if (snapshot.phase === 'playing' && self?.status === 'flying') send({ type: 'drop' });
    }

    function release() {
        heldPointer = null;
        heldKey = false;
        $('bomb').removeAttribute('data-held');
    }

    // ── the standardised home screen (the same four cards as bouncingbabies) ──
    const ui = { name: savedName().slice(0, 16), code: (params.get('room') || '').slice(0, 4).toUpperCase(), vcode: '' };
    const fromQR = /^[A-Z]{4}$/.test(ui.code);
    let qrSilent = fromQR;   // true until a role chip is tapped on a ?room= page
    window.sl = ui;

    function escAttr(value) {
        return String(value ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    }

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
            note('notice', 'Enter your name and the room code.');
            return;
        }
        if (!solo && !room.mode) room.join(ui.code, name);
    }

    window.slJoin = joinRoom;
    window.slWatch = () => {
        if (!/^[A-Z]{4}$/.test(ui.vcode)) {
            note('notice', 'Enter a room code.');
            return;
        }
        if (!solo) { unlockSound(); room.join(ui.vcode, ui.name || 'TV', 'viewer'); }
    };

    function renderMenu() {
        const tvCard = `
        <div class="card">
            <div class="slbl">TV / Big Screen</div>
            <button type="button" id="host-tv" class="primary">📺 Host the party on this TV</button>
            <p class="hint" style="text-align:center; margin:0">Shows a big QR code to join — the first player’s phone gets the start button</p>
            <hr>
            <label>…or show the scoreboard for an existing room
                ${codeField({ role: 'viewer', id: 'menu-vcode', value: ui.vcode, setter: 'sl.vcode', onEnter: 'slWatch()' })}
            </label>
            <button type="button" id="watch-tv">📺 Open TV screen</button>
        </div>`;
        const youCard = `
        <div class="card">
            <div class="slbl">Who are you?</div>
            <label>Pilot name
                <input id="pilot" type="text" maxlength="16" placeholder="Enter name" data-save-name value="${escAttr(ui.name)}"
                    autocomplete="nickname" style="text-transform:none" oninput="sl.name=this.value">
            </label>
        </div>`;
        const joinCard = `
        <div class="card${fromQR && qrSilent ? ' highlight' : ''}">
            <div class="slbl">Join a game</div>
            <label>Room code
                ${codeField({ role: 'player', id: 'menu-code', value: ui.code, setter: 'sl.code', onEnter: 'slJoin()' })}
            </label>
            <button type="button" id="join-btn">📱 Join with your phone</button>
        </div>`;
        const hostCard = `
        <div class="card">
            <div class="slbl">Start a game</div>
            <button type="button" id="host-play-btn" class="primary">🗣️ Host &amp; play on this phone</button>
            <p class="hint">No TV handy? This phone hosts the game and joins in as a player.</p>
            <hr>
            <button type="button" id="solo-btn">${team ? '🎮 Practice with bots' : '🎮 Play solo on this device'}</button>
            <p class="hint">${team ? 'One shared city, three bot pilots, on this screen — no network at all.'
                : 'One pilot, one skyline, on this screen — no network at all.'}</p>
        </div>`;
        // Ordering, promotion and the inert states come from common.js's homeCardsHTML.
        // On a ?room= link the page opens with "Join games" selected (display-only —
        // nothing is written until a chip is tapped), and the join card highlighted.
        $('home-cards').innerHTML =
            (typeof roleSwitchHTML === 'function' ? roleSwitchHTML(qrSilent ? { current: 'player' } : {}) : '') +
            (typeof homeCardsHTML === 'function'
                ? homeCardsHTML({ tv: tvCard, you: youCard, join: joinCard, host: hostCard })
                : tvCard + youCard + joinCard + hostCard);
        $('host-tv').onclick = () => { if (!solo && !room.mode) { unlockSound(); room.host(); } };
        $('watch-tv').onclick = window.slWatch;
        $('join-btn').onclick = joinRoom;
        $('host-play-btn').onclick = () => {
            if (solo || room.mode) return;
            if (!ui.name.trim()) { note('notice', 'Enter your name.'); return; }
            unlockSound();
            room.hostAndPlay(ui.name);
        };
        $('solo-btn').onclick = () => {
            if (solo || room.mode) return;
            solo = true;
            unlockSound();
            phase = 'lobby';
            publish();
        };
        if (fromQR) $('pilot').focus();
        note('notice', '');
    }
    renderMenu();
    // Tapping a role chip commits it — from then on the page behaves like a
    // normal open (the remembered role drives promotion and inert states).
    window.addEventListener('dsh-role', () => { if (!room.mode && !solo) { qrSilent = false; renderMenu(); } });
    // Keep the phone's sim clock honest: re-measure the offset every couple of
    // seconds, so drift from throttled frames or network changes never builds up.
    setInterval(() => { if (room.mode === 'phone') room.send({ type: 'sync', at: performance.now() }); }, 2000);

    $('qr-library').addEventListener('load', () => { if (room.mode === 'tv') room.qr($('qr')); });
    $('setup').onsubmit = event => {
        event.preventDefault();
        send({ type: 'start', difficulty: Number($('difficulty').value), fast: $('speed').value === 'fast' });
    };
    $('next').onclick = () => send({ type: 'continue' });
    $('settings').onclick = () => send({ type: 'settings' });
    $('sound').onclick = () => {
        soundOn = !soundOn;
        if (sfxGain) sfxGain.gain.value = soundOn ? .46 : 0;
        if (soundOn) unlockSound();
        try { localStorage.setItem('citybomber-sound', soundOn ? 'on' : 'off'); } catch (_) {}
        setSoundLabel();
    };
    setSoundLabel();
    $('bomb').onpointerdown = event => {
        if (heldPointer !== null || event.button !== 0) return;
        event.preventDefault();
        heldPointer = event.pointerId;
        $('bomb').setPointerCapture(event.pointerId);
        $('bomb').setAttribute('data-held', '');
    };
    $('bomb').onpointerup = event => {
        if (heldPointer !== event.pointerId) return;
        release();
        drop();
    };
    $('bomb').onlostpointercapture = event => { if (heldPointer === event.pointerId) release(); };
    $('bomb').onclick = event => { if (event.detail === 0) drop(); };
    document.addEventListener('keydown', event => {
        if (event.code !== 'Space' || $('bomb').hidden || event.target.matches('input, select, a, button:not(#bomb)')) return;
        event.preventDefault();
        if (event.repeat) return;
        heldKey = true;
        $('bomb').setAttribute('data-held', '');
    });
    document.addEventListener('keyup', event => {
        if (event.code !== 'Space' || !heldKey) return;
        event.preventDefault();
        release();
        drop();
    });
    window.addEventListener('blur', release);
    document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });

    function draw(ctx, game) {
        function rect(x, y, width, height, color) {
            ctx.fillStyle = color;
            ctx.fillRect(Math.round(x), Math.round(y), width, height);
        }
        rect(0, 0, WIDTH, HEIGHT, '#0d1027');
        const skyline = Math.min(36, game.time * 1.15);
        for (let i = 0; i < 23; i++) rect((i * 53 + 29) % WIDTH, 21 + (i * 31) % 105, i % 4 === 0 ? 2 : 1, 1, '#746990');
        for (let y = -19; y <= 19; y += 2) {
            const w = Math.floor(Math.sqrt(400 - y * y));
            rect(257 - w, 132 + y + skyline, w * 2, 2, y < 1 ? '#ffb679' : '#d98478');
        }
        rect(0, 150, WIDTH, 15, '#241931');
        rect(0, 165, WIDTH, 14, '#33233b');
        for (let i = 0; i < 16; i++) rect(i * 22, 147 + (i * 7) % 17, 19, 25, i % 2 ? '#261b34' : '#30213d');
        rect(0, GROUND, WIDTH, 15, '#624653');
        rect(0, GROUND, WIDTH, 2, '#e5a17e');
        for (let x = 2; x < WIDTH; x += 21) rect(x, GROUND + 8, 11, 1, '#a47473');
        for (const b of game.buildings) {
            if (!b.floors) continue;
            const x = b.x - Math.floor(b.width / 2);
            const y = GROUND - FLOOR * b.floors;
            if (b.tree) {
                rect(b.x - 1, GROUND - 9, 3, 9, '#c48d61');
                rect(x, y + 4, b.width, 7, '#4d926c');
                rect(x + 2, y, b.width - 4, 8, '#79b888');
                continue;
            }
            const [front, side, window] = colors[b.palette];
            rect(x, y, b.width, FLOOR * b.floors, front);
            rect(x + b.width - 4, y, 4, FLOOR * b.floors, side);
            rect(x, y, b.width, 2, '#c0a5b9');
            for (let floor = 0; floor < b.floors; floor++) {
                rect(x + 2, y + floor * FLOOR + 3, 3, 3, window);
                rect(x + 7, y + floor * FLOOR + 3, 3, 3, floor % 3 ? window : '#312640');
            }
        }
        for (const plane of game.planes || [game]) {
            if (plane.phase !== 'crash') {
                ctx.save();
                ctx.translate(Math.round(plane.x), Math.round(plane.y));
                ctx.scale(plane.direction, 1);
                planeSprite.forEach((row, y) => {
                    [...row].forEach((pixel, x) => {
                        if (planeColors[pixel]) rect(x - 7, y - 3, 1, 1, pixel === 'c' && team ? pilotColors[plane.slot] : planeColors[pixel]);
                    });
                });
                ctx.restore();
                if (team) {
                    ctx.fillStyle = pilotColors[plane.slot];
                    ctx.font = 'bold 7px monospace';
                    ctx.textAlign = 'center';
                    ctx.fillText(plane.slot + 1 + 'P', plane.x, plane.y - 7);
                }
            }
            if (plane.bomb) rect(plane.bomb.x - 1, plane.bomb.y - 2, 3, 5, '#fff4ae');
            if (plane.blast) {
                const { x, y, age } = plane.blast;
                const size = 5 + Math.floor(age * 26);
                rect(x - size, y - 2, size * 2, 5, age < .2 ? '#ffc377' : '#db725d');
                rect(x - 2, y - size, 5, size * 2, '#d37c64');
                rect(x - 3, y - 3, 7, 7, '#ffefac');
            }
        }
    }

    function sharedView(list) {
        const { buildings, time } = list[0].game;
        return { buildings, time, planes: list.map(({ slot, game }) => ({
            slot, x: game.x, y: game.y, direction: game.direction, phase: game.phase,
            bomb: game.bomb, blast: game.blast
        })) };
    }

    function frame(now) {
        const dt = Math.min(.04, (now - (lastFrame || now)) / 1000);
        lastFrame = now;
        if ((phase === 'playing' || room.mode === 'viewer') && entries.length) {
            const seats = room.mode === 'viewer' ? [] : room.roster();
            const sounds = new Set();
            let changed = false;
            for (const pilot of entries) {
                const seat = seats.find(p => p.id === pilot.id);
                pilot.online = pilot.bot || solo || room.mode === 'viewer' || Boolean(seat?.online);
                if (!active(pilot)) continue;
                if (pilot.online && !snapshot.paused) {
                    if (pilot.bot && pilot.game.buildings.some(b => b.floors && (pilot.game.precisionBombs
                        ? CityBomber.centerHit(b, pilot.game.x)
                        : Math.abs(pilot.game.x - b.x - (pilot.slot - 1.5) * 2) < b.width * .35))) {
                        if (CityBomber.drop(pilot.game)) sounds.add('drop');
                    }
                    if (!team) {
                        const event = CityBomber.step(pilot.game, dt);
                        if (event) sounds.add(event);
                    }
                } else if (seat?.awaySince != null && now - seat.awaySince >= RetroRooms.AWAY_LIMIT) {
                    pilot.forfeit = true;
                    changed = true;
                }
                if (!team && !simulation && pilot.game.score > best) {
                    best = pilot.game.score;
                    try { localStorage.setItem('citybomber-best', String(best)); } catch (_) {}
                }
            }
            if (team && !snapshot.paused) CityBomber.stepTeam(entries.map(p => p.game), dt).forEach(event => sounds.add(event));
            sounds.forEach(sound);
            if (room.mode !== 'viewer' && (!entries.some(active) || (team && entries.some(p => p.forfeit || p.game.phase === 'crash')))) {
                phase = 'results';
                room.prune();
                changed = true;
                if (tvSim) setTimeout(() => start(round, true), 4500);
            }
            if (room.mode !== 'viewer' && (changed || sounds.size)) publish();
            if (team) {
                draw(localCtx, sharedView(entries));
            } else if (solo || room.mode === 'host') draw(localCtx, (entries.find(p => p.id === room.selfId) || entries[0]).game);
            else {
                renderBoards(entries, pilot => active(pilot) && !pilot.online ? 'Reconnecting…' : label(stateFor(pilot)), draw);
            }
        } else if (room.mode === 'phone' && localWorld) {
            // The phone advances its own deterministic copy of the round; the host
            // froze the pilot's game while the phone was away, so stepping resumes
            // when the link is back and the last view says the flight is still on.
            const selfRow = snapshot.rows?.find(p => p.id === snapshot.self);
            const games = localWorld.map(p => p.game);
            if (phoneLink && !snapshot.paused && (team || selfRow?.status === 'flying')) {
                // Track the host's sim clock: the last synced anchor plus the
                // wall time since it was measured. A phone that has drifted
                // behind catches up in small deterministic steps; one that ran
                // ahead simply waits a beat for the host to pass it — the sim
                // can only step forward, never rewind.
                const hostTime = hostClock.t + Math.max(0, performance.now() - hostClock.at) / 1000;
                if (hostTime - games[0].time > .05) {
                    const hop = Math.min(.1, hostTime - games[0].time);
                    if (team) CityBomber.stepTeam(games, hop);
                    else CityBomber.step(games[0], hop);
                } else if (games[0].time - hostTime <= .1) {
                    if (team) CityBomber.stepTeam(games, dt);
                    else CityBomber.step(games[0], dt);
                }
            }
            draw(localCtx, team ? sharedView(localWorld) : localWorld[0].game);
        }
        music();
        requestAnimationFrame(frame);
    }
    if (simulation) {
        solo = playerSim;
        start({ difficulty: 3, fast: false });
    }
    requestAnimationFrame(frame);
})();
