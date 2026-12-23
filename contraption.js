// The Contraption: the page. One player (the operator) works the machine; everybody else reads the
// manual to them. The host owns the game (contraption-play.js); the cabin (contraption-3d.js) and
// the big screen's cartoon (contraption-tv.js) only draw it.
(() => {
    const C = Contraption;
    const $ = id => document.getElementById(id);
    const params = new URLSearchParams(location.search);
    const DEMO = params.get('mode') === 'demo';
    const MAX = 7;

    let room = null, game = null, solo = false;
    let view = null, frame = null;               // what this device has been told
    let operator = null, operatorName = '';      // host only
    let cabin = null, cabinLoading = null, inside = false, vrOK = false;
    let tv = null, tvPose = null, seen = 0, lastPublish = 0, lastTick = performance.now(), botT = 0, lastKey = '', shownKind = '';     // which fault's pages a crew phone is showing; '' is all

    const isHost = () => !!game && !!room && (room.mode === 'host' || room.mode === 'tv');
    const isBig = () => !!room && (room.mode === 'tv' || room.mode === 'viewer');
    const myId = () => room ? (room.mode === 'host' ? room.selfId : view?.self ?? null) : null;
    const amOperator = () => solo || (!!view && !isBig() && view.operator != null && view.operator === myId());
    const myName = () => ($('name').value.trim() || savedName() || 'Player').slice(0, 16);
    const clock = secs => Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0');
    const notice = msg => { $('notice').textContent = msg || ''; };

    // ── sound ───────────────────────────────────────────────────────────────
    function unlock() { ac(); if (AC && AC.state === 'suspended') AC.resume(); if (musicOn) startPad(); }
    function note(freq, dur, type = 'triangle', gain = .2, after = 0, to) {
        if (!sfxOn || !AC) return;
        const t = AC.currentTime + after, o = AC.createOscillator(), g = AC.createGain();
        o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
        g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
        o.connect(g); g.connect(sfxGain); o.start(t); o.stop(t + dur + .03);
    }
    const tune = (notes, gap, dur = .25) => notes.forEach((f, i) => note(f, dur, 'triangle', .22, i * gap));
    function hear(ev) {
        switch (ev.type) {
            case 'clunk': note(180, .09, 'square', .16); break;
            case 'click': note(700, .05, 'square', .09); break;
            case 'turn': note(300, .2, 'sawtooth', .1, 0, 120); break;
            case 'cuckoo': if (amOperator()) for (let i = 0; i < ev.calls; i++) { note(784, .18, 'sine', .3, i * .55); note(622, .24, 'sine', .3, i * .55 + .2); } cabin?.sing(ev.calls); break;
            case 'strike': note(150, .5, 'sawtooth', .3, 0, 50); break;
            case 'fixed': tune([523, 659, 784], .09); break;
            case 'hurry': tune(ev.secs === 10 ? [880, 880, 880, 880] : [660, 660], .18, .1); break;
            case 'jump': note(120, .9, 'sawtooth', .18, 0, 900); break;
            case 'away': tune([392, 523, 659, 784, 1047], .11); break;
            case 'home': tune([523, 659, 784, 659, 784, 1047, 1047], .16, .35); break;
            case 'dino': note(110, 1.3, 'sawtooth', .35, 0, 45); note(73, 1.3, 'square', .2, .1, 40); break;
        }
    }
    function hearNew(events) {
        if (!events?.length) return;
        if (events[events.length - 1].seq < seen) seen = 0;
        for (const ev of events) if (ev.seq > seen) { seen = ev.seq; hear(ev); }
    }

    // ── the host ────────────────────────────────────────────────────────────
    function makeRoom() {
        if (room) return room;
        room = RetroRooms.connect('CONTRAPTION-', {
            limit: MAX, holdMs: 30000,
            accepting: () => true,
            notice,
            onRoster: roster,
            onInput: (id, msg, captain) => hostInput(id, msg, captain),
            onView: v => { if (!v || v.phase === 'menu') { if (view) leave(); return; } if (v.contraption) { view = v; if (isBig()) { frame = null; show(); } } },
            onFrame: f => { if (f.pose) { tvPose = f.pose; return; } frame = f; show(); }
        });
        return room;
    }
    function roster() {
        if (!room || (room.mode !== 'host' && room.mode !== 'tv')) return;
        if (!game) { game = C.newGame(Math.random() * 1e9); game.blots = blotsWanted(); if (room.mode === 'host') { operator = room.selfId; operatorName = myName(); } }
        const rows = room.roster();
        // a phone that came back with a new id is found again by its name
        const mine = rows.find(r => r.id === operator) || rows.find(r => r.name === operatorName);
        if (mine) { operator = mine.id; operatorName = mine.name; }
        publish();
    }
    function hostInput(id, msg, captain) {
        if (!game) return;
        const row = room.roster().find(r => r.id === id);
        if (msg.type === 'claim') claim(id, row?.name);
        else if (msg.type === 'go' && (captain || id === operator)) go();
        else if (msg.type === 'blots' && (captain || id === operator)) setBlots(!!msg.on);
        else if (msg.type === 'press' && id === operator) pressed(String(msg.id));
        else if (msg.type === 'pose' && id === operator) { tvPose = msg.pose; room.toViewers({ pose: msg.pose }); }
    }
    // torn-out words, on unless this host last switched them off; only changed between voyages
    function blotsWanted() { try { return localStorage.getItem('contraption-blots') !== '0'; } catch (_) { return true; } }
    function setBlots(on) {
        if (!game || (game.phase !== 'lobby' && game.phase !== 'home')) return;
        game.blots = on; try { localStorage.setItem('contraption-blots', on ? '1' : '0'); } catch (_) {}
        publish();
    }
    // the operator's seat changes hands between voyages, or when its owner has gone
    function claim(id, name) {
        const current = room.roster().find(r => r.id === operator);
        const free = !current || !current.online || game.phase === 'lobby' || game.phase === 'home';
        if (!free || !name) return;
        operator = id; operatorName = name; publish();
    }
    const crewRows = () => room.roster().filter(r => r.online && r.id !== operator);
    function go() {
        if (!solo && (!crewRows().length || !room.roster().some(r => r.id === operator && r.online))) return;
        if (C.start(game)) publish();
    }
    function pressed(id) {
        if (id === 'depart') { go(); return; }
        if (C.act(game, id)) publish();
    }
    function hostView() {
        const rows = room ? room.roster() : [];
        return { contraption: 1, ...C.status(game), operator, opName: operatorName || 'the operator', captain: room?.captain() ?? null,
            crew: rows.map(r => ({ id: r.id, name: r.name, online: r.online })),
            awards: game.phase === 'home' ? C.awards(game, operatorName || 'The operator') : null };
    }
    function publish() {
        if (solo) {
            view = { contraption: 1, ...C.status(game), operator: 'me', opName: 'You', crew: [], awards: game.phase === 'home' ? C.awards(game, 'You') : null };
            frame = { machine: C.machine(game), sheets: C.manual(game, 1)[0] };
            show(); return;
        }
        if (!isHost()) return;
        lastPublish = performance.now();
        const v = hostView(), crew = crewRows(), hands = game.phase === 'lobby' ? [] : C.manual(game, crew.length);
        const frameFor = id => {
            if (id === operator) return { machine: C.machine(game) };
            const i = crew.findIndex(r => r.id === id);
            return { sheets: hands[i] || [] };
        };
        room.publish(v, frameFor);
        view = { ...v, self: room.mode === 'host' ? room.selfId : null };
        frame = room.mode === 'host' ? frameFor(room.selfId) : null;
        show();
    }

    // one tick, driven by a timer and (in a headset, where page timers may stall) by the cabin
    function tick() {
        const now = performance.now(), dt = Math.min(.5, (now - lastTick) / 1000);
        if (dt < .05) return;
        lastTick = now;
        if (game && (solo || isHost())) {
            const before = game.seq + '|' + game.phase + '|' + Math.ceil(game.time);
            C.step(game, dt);
            if (DEMO) bot(dt);
            if (before !== game.seq + '|' + game.phase + '|' + Math.ceil(game.time)) publish();
            else if (!solo && now - lastPublish > 1500) { room.prune(); publish(); }
        }
        if (inside && cabin && room && !solo) {
            const pose = cabin.pose();
            if (room.mode === 'host') room.toViewers({ pose }); else room.send({ type: 'pose', pose });
        }
    }
    function bot(dt) {
        botT += dt;
        if (game.phase === 'lobby' || (game.phase === 'home' && botT > 6)) { botT = 0; C.start(game); publish(); return; }
        const move = C.nextMove(game);
        if (!move || botT < 1.3) return;
        botT = 0;
        cabin?.press((Math.random() < .08 && C.wrongMove(game)) || move);     // even robots blunder
    }

    // ── pressing things ─────────────────────────────────────────────────────
    function onControl(id) {
        if (solo) { if (id === 'depart') C.start(game); else C.act(game, id); publish(); }
        else if (isHost()) pressed(id);
        else room.send(id === 'depart' ? { type: 'go' } : { type: 'press', id });
    }
    async function loadCabin() {
        cabinLoading ||= import('./contraption-3d.js?v=2').then(m => {
            cabin = m.createCabin($('cabin'), { onControl, onTick: tick, onPress: () => note(420, .04, 'square', .08), onSession: on => { if (!on && !DEMO) { inside = false; lastKey = ''; show(); } } });
            return cabin;
        });
        return cabinLoading;
    }
    async function enter(vr) {
        unlock(); inside = true; lastKey = '';
        show();
        try {
            await loadCabin();
            drawCabin();
            if (vr) await cabin.enterVR();
        } catch (e) {
            notice('Could not open the machine: ' + (e?.message || e));
            if (!cabin) { inside = false; cabinLoading = null; show(); }
        }
    }

    // ── drawing ─────────────────────────────────────────────────────────────
    function signLines() {
        const s = view;
        if (s.phase === 'lobby') return solo ? ['THE CONTRAPTION', 'Pull the red knob to depart'] : ['ROOM ' + room.code, `Crew aboard: ${s.crew.filter(c => c.online && c.id !== s.operator).length}`, 'Pull the red knob to depart'];
        if (s.phase === 'jump') return [`JUMP ${s.jump + 1} of ${s.jumps} · ${clock(s.time)}`, 'Strikes ' + ('✖'.repeat(s.strikes) || 'none')];
        if (s.phase === 'dino') return ['DINOSAURS!', 'Hold on tight…'];
        if (s.phase === 'between') return ['WE’RE OFF!', 'Next stop: ' + (s.jump === 0 ? 'the Pharaohs' : 'home')];
        return ['HOME, IN TIME FOR TEA!', 'Pull the red knob to go again'];
    }
    function drawCabin() {
        if (!cabin || !view || !amOperator() || !frame?.machine) return;
        const open = frame.machine.find(f => !f.fixed)?.kind;
        const waiting = view.phase === 'lobby' || view.phase === 'home';
        cabin.update({ key: view.phase + view.jump + frame.machine.map(f => f.kind + f.id).join(),
            phase: view.phase, time: view.time, faults: frame.machine, sign: signLines(), canDepart: waiting,
            notes: solo && !DEMO ? (frame.sheets || []).filter(c => c.kind === open) : null });
    }
    // a little map for a card: lit stars with one ringed, or the safe stones across the marsh
    const grid = ({ n, on, ring }) => `<svg class="map" viewBox="0 0 ${n * 40} ${n * 40}" role="img" aria-label="Safe or lit squares: ${on.map(c => `row ${Math.floor(c / n) + 1} column ${c % n + 1}`).join(', ')}${ring == null ? '' : `. Ringed: row ${Math.floor(ring / n) + 1} column ${ring % n + 1}`}">`
        + Array.from({ length: n * n }, (_, c) => `<rect x="${c % n * 40 + 2}" y="${Math.floor(c / n) * 40 + 2}" width="36" height="36" rx="7" class="${on.includes(c) ? 'on' : ''}"/>`
            + (c === ring ? `<circle cx="${c % n * 40 + 20}" cy="${Math.floor(c / n) * 40 + 20}" r="14"/>` : '')).join('') + '</svg>';
    const glyph = name => `<svg viewBox="0 0 100 100" role="img" aria-label="${name}"><path d="${C.GLYPHS[name]}"/></svg>`;
    function cardHTML(c) {
        return `<article class="card ${c.kind}"><h3>${esc(c.title)}</h3>${c.lines.map(l => `<p>${esc(l)}</p>`).join('')}${c.glyphs ? `<div class="glyphs">${c.glyphs.map(glyph).join('')}</div>` : ''}${c.grid ? grid(c.grid) : ''}</article>`;
    }
    const strikes = n => Array.from({ length: C.STRIKES }, (_, i) => `<i class="${i < n ? 'on' : ''}">✖</i>`).join('');
    function awardsHTML(list) { return `<h2>The ship’s log</h2><ul>${list.map(([a, b]) => `<li><b>${esc(a)}</b><span>${esc(b)}</span></li>`).join('')}</ul>`; }

    function show() {
        if (!view) return;
        const s = view, big = isBig(), op = amOperator(), waiting = s.phase === 'lobby';
        const playingCabin = inside && op;
        const screen = big ? 'tv' : playingCabin ? 'cabin' : (waiting || (op && !solo) || (s.phase === 'home' && !solo && !s.sheets)) && !(s.phase !== 'lobby' && !op) ? 'lobby' : 'crew';
        hearNew(s.events);
        document.body.dataset.screen = solo && !DEMO && !inside ? 'cabin' : screen;
        $('menu').hidden = true;
        $('lobby').hidden = screen !== 'lobby' && !(big && waiting);
        $('cabin-wrap').hidden = screen !== 'cabin';
        $('crew').hidden = screen !== 'crew';
        $('tv').hidden = !big;

        const crew = s.crew.filter(c => c.id !== s.operator && c.online);
        if (!$('lobby').hidden) {
            $('room-code').textContent = room.code;
            if (room.mode === 'host' || room.mode === 'tv') room.qr($('qr')); else $('qr').hidden = true;
            const rows = s.crew.map(c => `<li class="${c.online ? '' : 'away'}">${c.id === s.operator ? '🕹️' : '📖'} ${esc(c.name)} <small>${c.id === s.operator ? 'operator' : 'crew'}${c.id === myId() ? ' · you' : ''}</small></li>`).join('');
            setHTML($('roster'), rows);
            const ready = s.operator != null && s.crew.some(c => c.id === s.operator && c.online) && crew.length > 0;
            const mayStart = !big && (op || s.captain === myId());
            $('lobby-status').textContent = s.operator == null ? 'Who is wearing the headset? That player taps “I’ll work the machine”.'
                : !crew.length ? 'Waiting for at least one crew member with a phone.' : mayStart ? 'All aboard.' : `${s.opName} is in the machine. Waiting to depart…`;
            $('claim-btn').hidden = big || op || !(waiting || s.phase === 'home');
            $('enter-btns').hidden = !op; $('enter-vr').hidden = !vrOK;
            $('start-btn').hidden = !(mayStart && ready && (waiting || s.phase === 'home'));
            // whoever may start the voyage (or the screen hosting it) may set this; everybody sees it
            const maySet = mayStart || room.mode === 'tv';
            $('blots-btn').textContent = '✂️ Torn-out words: ' + (s.blots ? 'ON' : 'OFF');
            $('blots-btn').disabled = !maySet;
            $('blots-btn').setAttribute('aria-pressed', String(!!s.blots));
        }
        if (screen === 'crew') {
            $('crew-top').innerHTML = `<b>${s.phase === 'jump' ? `Jump ${s.jump + 1}/${s.jumps}` : 'The Contraption'}</b><time class="${s.time < 30 ? 'hot' : ''}">${s.phase === 'jump' ? clock(s.time) : ''}</time><span class="strikes">${strikes(s.strikes)}</span>`;
            // a new jump brings new faults: back to every page
            if (s.phase !== 'jump' || !s.faults.some(f => f.kind === shownKind)) shownKind = '';
            const tab = (kind, text, done) => `<button type="button" data-kind="${kind}" class="${done ? 'done' : ''}${kind === shownKind ? ' on' : ''}" aria-pressed="${kind === shownKind}">${text}</button>`;
            const lamps = tab('', 'All pages') + s.faults.map(f => tab(f.kind, `${f.fixed ? '✅' : '⚠️'} ${C.NAMES[f.kind]}`, f.fixed)).join('');
            setHTML($('lamps'), s.phase === 'jump' ? lamps : '');
            const all = frame?.sheets || [];
            // torn scraps stay whatever is picked: the blot they fill may be on anybody's page
            const sheets = shownKind ? all.filter(c => c.kind === shownKind || c.kind === 'scrap') : all;
            const none = shownKind && !all.some(c => c.kind === shownKind) ? `<p class="tip">You hold no pages for ${esc(C.NAMES[shownKind].replace('The ', 'the '))}. Ask the others.</p>` : '';
            const banner = s.phase === 'dino' ? `<h2 class="big">🦖 DINOSAURS!</h2><p>Same jump again in a moment. New faults, new pages.</p>`
                : s.phase === 'between' ? `<h2 class="big">⏳ Away you go!</h2><p>Fresh pages are coming.</p>`
                : s.phase === 'home' ? awardsHTML(s.awards || []) + (s.captain === myId() ? '<button class="btn" data-go>Travel again</button>' : '') + '<button class="btn ghost" data-claim>I’ll work the machine</button>'
                : '';
            const stolen = s.phase === 'jump' && !s.crew.some(c => c.id === s.operator && c.online) ? '<button class="btn" data-claim>The operator has gone. Take over!</button>' : '';
            const html = banner || stolen + `<p class="tip">You can’t see the machine. Ask ${esc(s.opName)} what they see.</p>` + none + sheets.map(cardHTML).join('');
            if (html !== lastKey) { lastKey = html; setHTML($('pages'), html); }
        }
        if (screen === 'cabin') {
            $('cabin-hud').textContent = signLines().join(' · ');
            $('practice').hidden = !(solo && s.phase === 'jump');
            if (solo && s.phase === 'jump') {
                const open = frame.machine.find(f => !f.fixed)?.kind;
                const html = (frame.sheets || []).filter(c => c.kind === open).map(cardHTML).join('');
                if (html !== $('practice').dataset.html) { $('practice').dataset.html = html; $('practice').innerHTML = html; }
            }
            $('log').hidden = s.phase !== 'home';
            if (s.phase === 'home') setHTML($('log'), awardsHTML(s.awards || []));
            drawCabin();
        }
        if (big) {
            $('tv-clock').textContent = s.phase === 'jump' ? clock(s.time) : '';
            $('tv-clock').classList.toggle('hot', s.time < 30);
            $('tv-jump').textContent = s.phase === 'lobby' ? '' : `Jump ${s.jump + 1} of ${s.jumps} · bound for ${s.era}`;
            setHTML($('tv-strikes'), s.phase === 'jump' ? strikes(s.strikes) : '');
            setHTML($('tv-lamps'), s.phase === 'jump' ? s.faults.map(f => `<span class="${f.fixed ? 'done' : ''}">${f.fixed ? '✅' : '⚠️'} ${C.NAMES[f.kind]}</span>`).join('') : '');
            $('tv-log').hidden = s.phase !== 'home';
            if (s.phase === 'home') setHTML($('tv-log'), awardsHTML(s.awards || []));
        }
    }

    function drawTV(now) {
        requestAnimationFrame(drawTV);
        if ($('tv').hidden || !view) return;
        tv ||= ContraptionTV.create($('tv-canvas'));
        const canvas = $('tv-canvas'), w = Math.min(1600, canvas.clientWidth), h = Math.round(w * canvas.clientHeight / canvas.clientWidth);
        if (w && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; }
        if (tvPose) tv.pose(tvPose);
        const dt = Math.min(.1, (now - (drawTV.last || now)) / 1000); drawTV.last = now;
        tv.draw(view, view.opName, dt);
    }
    requestAnimationFrame(drawTV);
    setInterval(tick, 100);

    // ── the menu ────────────────────────────────────────────────────────────
    function practise(vr) {
        unlock(); solo = true; game = C.newGame(Number(params.get('seed')) || Math.random() * 1e9);
        game.bag = (params.get('puzzles') || '').split(',').filter(k => C.KINDS.includes(k));      // for trying particular ones
        C.start(game); inside = true; publish(); enter(vr);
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
    $('start-btn').addEventListener('click', () => { if (isHost()) go(); else room.send({ type: 'go' }); });
    const claimMe = () => { if (isHost()) claim(myId(), myName()); else room.send({ type: 'claim' }); };
    $('claim-btn').addEventListener('click', claimMe);
    $('blots-btn').addEventListener('click', () => { if (isHost()) setBlots(!game.blots); else room.send({ type: 'blots', on: !view.blots }); });
    $('pages').addEventListener('click', e => {
        if (e.target.closest('[data-claim]')) claimMe();
        else if (e.target.closest('[data-go]')) { if (isHost()) go(); else room.send({ type: 'go' }); }
    });
    $('lamps').addEventListener('click', e => {
        const tab = e.target.closest('[data-kind]'); if (!tab) return;
        shownKind = tab.dataset.kind === shownKind ? '' : tab.dataset.kind;      // tap again for everything
        show(); scrollTo(0, 0);
    });
    $('leave-btn').addEventListener('click', leave);
    $('quit-btn').addEventListener('click', () => { if (solo) leave(); else { cabin?.endVR(); inside = false; lastKey = ''; show(); } });
    addEventListener('pointerdown', unlock, { once: true });

    (async () => {
        try { vrOK = !!(navigator.xr && await navigator.xr.isSessionSupported('immersive-vr')); } catch (_) {}
        $('solo-vr').hidden = !vrOK;
        if (view) show();
    })();

    if (params.get('room')) { $('join-code').value = params.get('room').toUpperCase().slice(0, 4); $('menu').classList.add('invited'); }
    if (params.get('tv')) setTimeout(() => makeRoom().join(params.get('tv'), 'TV', 'viewer'), 0);
    else if (DEMO) { practise(false); $('demo-tag').hidden = false; }
    else if (!params.get('room')) {
        try { if (savedRoom()) makeRoom().resume(); } catch (_) {}
    }

    window.contraption = {
        get game() { return game; }, get view() { return view; }, get frame() { return frame; }, get room() { return room; },
        get cabin() { return cabin; }, get tv() { return tv; }, publish,
        next: () => game ? C.nextMove(game) : null, wrong: () => game ? C.wrongMove(game) : null
    };
})();
