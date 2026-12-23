// The page side every vrparty game shares: menu, room, lobby, who wears the headset, the host's
// game loop, sound, and the big screen's news. The game supplies rules, a 3D set and a phone screen.
const VRParty = (() => {
    function run(cfg) {
        const R = cfg.rules;
        const $ = id => document.getElementById(id);
        const params = new URLSearchParams(location.search);
        const DEMO = params.get('mode') === 'demo';
        const BOTS = ['Bolt', 'Widget', 'Sprocket', 'Gizmo', 'Cog', 'Beep'];

        $('app').innerHTML = `
    <main id="menu">
        <h1>${cfg.title}</h1>
        <p class="blurb">${cfg.blurb}</p>
        <label>Your name <input id="name" data-save-name maxlength="16" placeholder="Name" autocomplete="off"></label>
        <section class="panel"><h2>Play together</h2><div class="actions">
            <button class="btn" id="tv-btn">📺 Host on this big screen</button>
            <button class="btn ghost" id="host-btn">${cfg.starEmoji} I’ll be the ${cfg.star} here</button>
        </div></section>
        <section class="panel join"><h2>Join a room</h2><div class="actions">
            <input id="join-code" maxlength="4" placeholder="CODE" autocomplete="off" autocapitalize="characters">
            <button class="btn" id="join-btn">Join</button>
        </div><p class="note">In a headset? Join with the code, then choose to be the ${cfg.star}.</p></section>
        <section class="panel"><h2>On your own</h2><div class="actions">
            <button class="btn ghost" id="solo-btn">Be the ${cfg.star} with robots</button>
            <button class="btn ghost" id="solo-vr" hidden>🥽 …in VR</button>
            <a class="btn ghost" href="?mode=demo">👁 Watch a demo</a>
        </div></section>
        <p id="notice" class="note"></p>
        <a class="back" href="index.html">← all games</a>
    </main>
    <section id="lobby" hidden>
        <h1>${cfg.title}</h1>
        <div id="room-code">----</div>
        <div id="qr" class="qr" hidden></div>
        <ul id="roster"></ul>
        <p id="lobby-status" class="note"></p>
        <div id="bot-row" class="actions" hidden>Robots ${[0, 1, 2, 3].map(n => `<button class="btn ghost" data-n="${n}">${n}</button>`).join('')}</div>
        <button class="btn ghost" id="claim-btn" hidden>${cfg.starEmoji} I’ll be the ${cfg.star}</button>
        <div id="enter-btns" class="actions" hidden>
            <button class="btn" id="enter-vr" hidden>🥽 Step in, in VR</button>
            <button class="btn ghost" id="enter-screen">🖥 Step in on this screen</button>
        </div>
        <button class="btn" id="start-btn" hidden>▶ Start</button>
        <button class="btn ghost" id="leave-btn">Leave</button>
    </section>
    <section id="stage-wrap" hidden><div id="stage"></div><button class="btn ghost" id="quit-btn">☰ Back</button><div id="hud"></div><div id="log" hidden></div></section>
    <section id="play" hidden><div id="top"></div><div id="phone"></div><div id="over" hidden></div></section>
    <div id="tv-hud" hidden><div id="tv-clock"></div><div id="tv-score"></div><div id="stamp"></div><div id="news"></div></div>
    <div id="demo-tag" hidden>Demo <a href="${location.pathname.split('/').pop()}">Play it yourself</a></div>`;

        let room = null, game = null, solo = false, bots = 0;
        let view = null, mine = null, starData = null, starId = null, starName = '';
        let stage = null, loading = null, inside = false, vrOK = false;
        let seen = 0, lastTick = performance.now(), lastPublish = 0, lastPose = 0, phoneBuilt = false, rest = 0;

        const isRoomHost = () => !!room && (room.mode === 'host' || room.mode === 'tv');
        const isHost = () => !!game && isRoomHost();
        const isBig = () => !!room && (room.mode === 'tv' || room.mode === 'viewer');
        const myId = () => solo ? 'me' : room ? (room.mode === 'host' ? room.selfId : view?.self ?? null) : null;
        const amStar = () => solo || (!!view && !isBig() && view.starId != null && view.starId === myId());
        const myName = () => ($('name').value.trim() || savedName() || 'Player').slice(0, 16);
        const notice = msg => { $('notice').textContent = msg || ''; };
        const clock = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');

        // ── sound ──
        function unlock() { ac(); if (AC && AC.state === 'suspended') AC.resume(); if (musicOn && cfg.pad !== false) startPad(); }
        function note(freq, dur, type = 'triangle', gain = .2, after = 0, to) {
            if (!sfxOn || !AC) return;
            const t = AC.currentTime + after, o = AC.createOscillator(), g = AC.createGain();
            o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
            g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
            o.connect(g); g.connect(sfxGain); o.start(t); o.stop(t + dur + .03);
        }
        const tune = (notes, gap) => notes.forEach((f, i) => note(f, .25, 'triangle', .22, i * gap));
        const speaker = () => isBig() || amStar();            // where the game's noises belong
        function hearNew(events) {
            if (!events?.length) return;
            if (events[events.length - 1].seq < seen) seen = 0;
            for (const ev of events) {
                if (ev.seq <= seen) continue;
                seen = ev.seq;
                if (ev.type === 'start') tune([392, 523, 659], .1);
                if (ev.type === 'hurry') tune([660, 660, 660], .16);
                if (ev.type === 'over') tune(ev.won ? [523, 659, 784, 1047] : [392, 330, 262, 196], .16);
                cfg.sound?.(ev, { note, tune, speaker: speaker(), mine: ev.id === myId() });
                stage?.event(ev, view);
                const n = ev.type === 'start' ? ['PLACES, PLEASE!', cfg.kickoff] : ev.type === 'hurry' ? [`${ev.secs} SECONDS!`, 'Hurry, hurry'] : ev.type === 'over' ? [ev.won ? cfg.wonText : cfg.lostText, ''] : cfg.news(ev);
                if (n && isBig()) { $('stamp').textContent = n[0]; $('news').textContent = n[1]; $('stamp').classList.remove('pop'); void $('stamp').offsetWidth; $('stamp').classList.add('pop'); }
            }
        }

        // ── the host ──
        function makeRoom() {
            if (room) return room;
            room = RetroRooms.connect(cfg.prefix, {
                limit: 7, holdMs: 30000, accepting: () => true, notice,
                onRoster: roster,
                onInput: (id, msg, captain) => hostInput(id, msg, captain),
                onView: v => { if (!v || v.phase === 'menu') { if (view) leave(); return; } if (v.vrparty === cfg.prefix) { view = v; if (isBig()) show(); } },
                onFrame: f => { if (f.pose) { stage?.pose(f.pose); return; } mine = f.me ?? null; starData = f.star ?? null; show(); }
            });
            return room;
        }
        function roster() {
            if (!isRoomHost()) return;
            if (!game) { game = R.newGame(Math.random() * 1e9); if (room.mode === 'host') { starId = room.selfId; starName = myName(); } }
            const rows = room.roster();
            const me = rows.find(r => r.id === starId) || rows.find(r => r.name === starName);
            if (me) { starId = me.id; starName = me.name; }
            const crew = rows.filter(r => r.id !== starId);
            for (const r of crew) {
                const old = game.players.find(p => !p.bot && p.name === r.name && p.id !== r.id);
                if (old) R.rekey(game, old.id, r.id);
                if (r.online || game.players.some(p => p.id === r.id)) R.addPlayer(game, r.id, r.name);
            }
            for (const p of [...game.players]) if (!p.bot && !crew.some(r => r.id === p.id && r.online)) R.removePlayer(game, p.id);
            setBots(Math.min(bots, 6 - game.players.filter(p => !p.bot).length));
            publish();
        }
        function setBots(n) {
            const have = game.players.filter(p => p.bot);
            for (let i = have.length; i < n; i++) R.addPlayer(game, 'bot' + i, BOTS[i], true);
            for (let i = have.length - 1; i >= Math.max(0, n); i--) R.removePlayer(game, have[i].id);
        }
        function hostInput(id, msg, captain) {
            if (!game) return;
            if (msg.type === 'in') { R.crew(game, id, msg.data || {}); if (!cfg.quietInput) publish(); }
            else if (msg.type === 'star' && id === starId) star(msg.data || {});
            else if (msg.type === 'pose' && id === starId) { stage?.pose(msg.pose); room.toViewers({ pose: msg.pose }); }
            else if (msg.type === 'claim') claim(id, room.roster().find(r => r.id === id)?.name);
            else if (msg.type === 'go' && (captain || id === starId)) go();
            else if (msg.type === 'bots' && captain) { bots = Math.max(0, Math.min(5, Number(msg.n) || 0)); roster(); }
        }
        function claim(id, name) {
            const current = room.roster().find(r => r.id === starId);
            if (!name || (current?.online && game.phase === 'play')) return;
            starId = id; starName = name; if (game.phase === 'over') game.phase = 'lobby'; roster();
        }
        function go() {
            if (!game.players.length || (!solo && !room.roster().some(r => r.id === starId && r.online))) return;
            if (R.start(game)) publish();
        }
        function star(data) { const before = game.seq; R.star(game, data); if (game.seq !== before) publish(); }
        function publish() {
            if (!game) return;
            lastPublish = performance.now();
            const v = { vrparty: cfg.prefix, ...R.view(game), starId: solo ? 'me' : starId, starName: solo ? 'You' : starName || 'the ' + cfg.star, bots,
                captain: room?.captain() ?? null, crew: room ? room.roster().map(r => ({ id: r.id, name: r.name, online: r.online })) : [] };
            if (solo) { view = v; starData = R.starView(game); show(); return; }
            if (!isRoomHost()) return;
            room.publish(v, id => id === starId ? { star: R.starView(game) } : { me: R.secret(game, id) });
            view = { ...v, self: room.mode === 'host' ? room.selfId : null };
            if (room.mode === 'host') { starData = R.starView(game); mine = R.secret(game, room.selfId); }
            show();
        }

        // what the star does: send it to whoever owns the game
        function act(data) { if (solo || isHost()) star(data); else room.send({ type: 'star', data }); }
        function send(data) { if (isHost()) { R.crew(game, myId(), data); publish(); } else room?.send({ type: 'in', data }); }
        function begin() {
            if (solo) { game.phase = 'lobby'; R.start(game); publish(); }
            else if (isHost()) go(); else room.send({ type: 'go' });
        }

        let phoneT = 0;
        function tick() {
            const now = performance.now(), dt = Math.min(.1, (now - lastTick) / 1000);
            if (dt < .02) return;
            lastTick = now;
            if (game && (solo || isRoomHost())) {
                const seq = game.seq, phase = game.phase;
                R.step(game, dt);
                if (DEMO) {
                    const a = R.botStar(game, dt); if (a) R.star(game, a);
                    if (game.phase !== 'play' && (rest += dt) > 5) { rest = 0; game.phase = 'lobby'; R.start(game); }
                }
                if (game.seq !== seq || game.phase !== phase || (game.phase === 'play' && now - lastPublish > (cfg.rate || 120)) || now - lastPublish > 1500) {
                    if (!solo && now - lastPublish > 1500) room.prune();
                    publish();
                }
            }
            // a star who steers by looking or pointing (the lamp)
            if (cfg.aim && stage && inside && view?.phase === 'play' && !DEMO && (phoneT += dt) > .08) {
                phoneT = 0;
                const a = cfg.aim(stage);
                if (a) { if (solo || isHost()) R.star(game, a); else room.send({ type: 'star', data: a }); }
            }
            if (inside && stage && !solo && now - lastPose > 100) { lastPose = now; const pose = stage.head(); if (room.mode === 'host') room.toViewers({ pose }); else room.send({ type: 'pose', pose }); }
        }
        function frame(now) {
            requestAnimationFrame(frame);
            tick();
            if (!$('play').hidden && view?.phase === 'play') cfg.phone.frame?.($('phone'), tools(), now);
        }
        requestAnimationFrame(frame);
        setInterval(tick, 50);

        // ── screens ──
        const tools = () => ({ view, me: mine, id: myId(), send, note, player: view.players.find(p => p.id === myId()) });
        const awardsHTML = list => `<h2>${cfg.awardsTitle}</h2><ul>${list.map(([a, b]) => `<li><b>${esc(a)}</b><span>${esc(b)}</span></li>`).join('')}</ul>`;
        let awards = null;
        function sign() {
            const v = view;
            if (v.phase === 'lobby') return solo ? [cfg.title.toUpperCase(), 'Click, or pull a trigger, to begin'] : ['ROOM ' + room.code, `Players: ${v.players.length} · pull a trigger to begin`];
            if (v.phase === 'over') return [v.won ? cfg.wonText : cfg.lostText, 'Pull a trigger to go again'];
            return [`${clock(v.time)} · ${cfg.score(v)}`, cfg.hint(v, starData)];
        }
        function drawStage() { stage?.update(view, starData, sign(), { star: amStar() && !isBig() }); }
        async function loadStage() {
            loading ||= Promise.all([import('./vrparty-3d.js?v=2'), import(cfg.set)]).then(([base, set]) => {
                stage = base.createStage($('stage'), set.set, {
                    watching: isBig(), onTick: tick,
                    onPress: id => {
                        note(420, .04, 'square', .08);
                        if (view.phase !== 'play') begin();          // between rounds any press means "begin"
                        else if (id) act({ id });
                    },
                    onSession: on => { if (!on && !DEMO) { inside = false; show(); } }
                });
                return stage;
            });
            return loading;
        }
        async function enter(vr) {
            unlock(); inside = true; show();
            try { await loadStage(); drawStage(); if (vr) await stage.enterVR(); }
            catch (e) {
                notice('Could not open the 3D view: ' + (e?.message || e));
                if (stage) return;
                inside = false; loading = null;
                if (room) show(); else { solo = false; game = null; view = null; $('stage-wrap').hidden = true; $('menu').hidden = false; }
            }
        }
        function show() {
            if (!view) return;
            const v = view, big = isBig(), isStar = amStar(), playing = v.phase !== 'lobby';
            const screen = big ? 'tv' : isStar ? (inside ? 'stage' : 'lobby') : playing ? 'play' : 'lobby';
            hearNew(v.events);
            document.body.dataset.screen = screen;
            $('menu').hidden = true;
            $('lobby').hidden = !(screen === 'lobby' || (big && !playing));
            $('stage-wrap').hidden = !(screen === 'stage' || big);
            $('play').hidden = screen !== 'play';
            $('tv-hud').hidden = !big;
            if (big && !stage) loadStage().then(drawStage).catch(() => notice('This screen cannot draw 3D.'));
            const captain = !big && v.captain === myId();
            if (v.phase === 'over' && game) awards = R.awards(game);
            if (!room) $('lobby').hidden = true;
            if (!$('lobby').hidden) {
                $('room-code').textContent = room.code;
                if (room.mode === 'host' || room.mode === 'tv') room.qr($('qr')); else $('qr').hidden = true;
                setHTML($('roster'), v.crew.map(c => `<li class="${c.online ? '' : 'away'}">${c.id === v.starId ? cfg.starEmoji : cfg.crewEmoji} ${esc(c.name)} <small>${c.id === v.starId ? cfg.star : cfg.crew}${c.id === myId() ? ' · you' : ''}</small></li>`).join('')
                    + v.players.filter(p => p.bot).map(p => `<li>🤖 ${esc(p.name)} <small>robot</small></li>`).join(''));
                const ready = v.players.length > 0 && v.crew.some(c => c.id === v.starId && c.online);
                $('lobby-status').textContent = v.starId == null ? `Who is wearing the headset? That player taps “I’ll be the ${cfg.star}”.` : !v.players.length ? `The ${cfg.star} needs at least one ${cfg.crew} (a phone, or a robot).` : ready ? 'Ready when you are.' : `Waiting for the ${cfg.star}…`;
                $('claim-btn').hidden = big || isStar;
                $('enter-btns').hidden = !isStar; $('enter-vr').hidden = !vrOK;
                $('bot-row').hidden = !(captain || (isStar && room.mode === 'host'));
                document.querySelectorAll('#bot-row button').forEach(b => b.classList.toggle('on', Number(b.dataset.n) === v.bots));
                $('start-btn').hidden = !(ready && (captain || isStar) && !big);
            }
            const list = v.awards || awards || [];
            if (screen === 'play') {
                const over = v.phase === 'over';
                $('top').innerHTML = `<b>${esc(cfg.score(v))}</b><time>${clock(v.time)}</time>`;
                $('phone').hidden = over; $('over').hidden = !over;
                if (over) setHTML($('over'), `<h2 class="big">${v.won ? cfg.wonText : cfg.lostText}</h2>` + awardsHTML(list) + (captain ? '<button class="btn" data-go>Another round</button>' : '') + `<button class="btn ghost" data-claim>My turn to be the ${cfg.star}</button>`);
                else if (v.players.some(p => p.id === myId())) {
                    if (!phoneBuilt) { phoneBuilt = true; cfg.phone.build($('phone'), tools); }
                    cfg.phone.update($('phone'), tools());
                } else { phoneBuilt = false; $('phone').textContent = 'The room is full. You’re next!'; }
            }
            if (screen === 'stage' || big) {
                drawStage();
                $('hud').textContent = sign().join(' · '); $('hud').hidden = big;
                $('quit-btn').hidden = big || DEMO;
                $('log').hidden = v.phase !== 'over';
                if (v.phase === 'over') setHTML($('log'), awardsHTML(list));
                if (big) { $('tv-clock').textContent = v.phase === 'play' ? clock(v.time) : ''; $('tv-score').textContent = playing ? cfg.score(v) : ''; if (!playing) $('stamp').textContent = $('news').textContent = ''; }
            }
        }

        // ── the menu ──
        function practise(vr) {
            unlock(); solo = true; game = R.newGame(Number(params.get('seed')) || Math.random() * 1e9); bots = 3; setBots(3);
            if (DEMO) R.start(game);
            inside = true; publish(); enter(vr);
        }
        function leave() { if (typeof forgetRoom === 'function') forgetRoom(); location.href = location.pathname; }
        $('tv-btn').addEventListener('click', () => { unlock(); makeRoom().host(); });
        $('host-btn').addEventListener('click', () => { unlock(); makeRoom().hostAndPlay(myName()); });
        $('join-btn').addEventListener('click', () => { unlock(); makeRoom().join($('join-code').value, myName()); });
        $('join-code').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4); });
        $('solo-btn').addEventListener('click', () => practise(false));
        $('solo-vr').addEventListener('click', () => practise(true));
        $('enter-screen').addEventListener('click', () => enter(false));
        $('enter-vr').addEventListener('click', () => enter(true));
        const claimMe = () => { if (isHost()) claim(myId(), myName()); else room.send({ type: 'claim' }); };
        $('start-btn').addEventListener('click', begin);
        $('claim-btn').addEventListener('click', claimMe);
        $('over').addEventListener('click', e => { if (e.target.closest('[data-claim]')) claimMe(); else if (e.target.closest('[data-go]')) begin(); });
        document.querySelectorAll('#bot-row button').forEach(b => b.addEventListener('click', () => { if (isHost()) { bots = Number(b.dataset.n); roster(); } else room.send({ type: 'bots', n: Number(b.dataset.n) }); }));
        $('leave-btn').addEventListener('click', leave);
        $('quit-btn').addEventListener('click', () => { if (solo) leave(); else { stage?.endVR(); inside = false; show(); } });
        addEventListener('pointerdown', unlock, { once: true });
        (async () => {
            try { vrOK = !!(navigator.xr && await navigator.xr.isSessionSupported('immersive-vr')); } catch (_) {}
            $('solo-vr').hidden = !vrOK;
            if (view) show();
        })();
        if (params.get('room')) { $('join-code').value = params.get('room').toUpperCase().slice(0, 4); $('menu').classList.add('invited'); }
        if (params.get('tv')) setTimeout(() => makeRoom().join(params.get('tv'), 'TV', 'viewer'), 0);
        else if (DEMO) { practise(false); $('demo-tag').hidden = false; }
        else if (!params.get('room')) { try { if (savedRoom()) makeRoom().resume(); } catch (_) {} }

        window.party = { get game() { return game; }, get view() { return view; }, get me() { return mine; }, get star() { return starData; }, get room() { return room; }, get stage() { return stage; }, rules: R, publish };
    }
    return { run };
})();
