// The Contraption: the page. One player (the operator) works the machine; everybody else reads the
// manual to them. The host owns the game (contraption-play.js); the cabin (contraption-3d.js) and
// the big screen's cartoon (contraption-tv.js) only draw it.
(() => {
    const C = Contraption;
    const $ = id => document.getElementById(id);
    const params = new URLSearchParams(location.search);
    const MODE = params.get('mode');
    const DEMO = MODE === 'demo' || MODE === 'controllersimulation';          // the controller's view plays itself
    const SIM = MODE === 'tvsimulation' ? 'tv' : MODE === 'playersimulation' ? 'player' : '';
    const MAX = 7;

    let room = null, game = null, solo = false;
    let view = null, frame = null;               // what this device has been told
    let tvClues = [];                            // and, on a spectating big screen, the clues
    let operator = null, operatorName = '';      // host only
    let cabin = null, cabinLoading = null, inside = false, vrOK = false;
    let tv = null, seen = 0, lastPublish = 0, lastTick = performance.now(), botT = 0, lastKey = '', shownKind = '';     // which fault's pages a crew phone is showing; '' is all

    let homeCode = (params.get('room') || '').toUpperCase().slice(0, 4), lobbyHTML = '';
    let intro = null, introView = null, speaking = false, briefArt = null, wantBrief = false;
    const briefed = new Set();                    // names that have sat through it, on this big screen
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
            case 'home': tune([523, 659, 784, 659, 784, 1047, 1047], .16, .35); break;
            case 'dino': note(110, 1.3, 'sawtooth', .35, 0, 45); note(73, 1.3, 'square', .2, .1, 40); break;
        }
    }
    // Professor Ticktock's voice. Muting sound effects mutes it too; the words are always on screen.
    function speak(line, done) {
        const synth = window.speechSynthesis;
        if (!sfxOn || !synth || !synth.getVoices().length) return false;
        const u = new SpeechSynthesisUtterance(line), voices = synth.getVoices();
        u.voice = voices.find(v => /en.GB/i.test(v.lang) && /male|daniel|arthur/i.test(v.name)) || voices.find(v => /^en/i.test(v.lang)) || null;
        u.rate = 1.02; u.pitch = 1.1;
        u.onstart = () => { speaking = true; };
        u.onend = () => { speaking = false; done(true); };
        u.onerror = () => { speaking = false; done(false); };
        synth.cancel(); setTimeout(() => synth.speak(u), 60);                    // cancel-then-speak in one tick wedges Chrome
        return true;
    }
    const hush = () => { speaking = false; window.speechSynthesis?.cancel(); };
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
            onView: v => {
                if (!v || v.phase === 'menu') { if (view) leave(); return; }
                if (!v.contraption) return;
                view = v;
                if (isBig()) { frame = null; show(); }
            },
            onFrame: f => { if (f.clues && !f.sheets && !f.machine) { tvClues = f.clues; show(); return; } frame = f; show(); }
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
        else if (msg.type === 'skipintro' && (captain || id === operator)) skipIntro();
        else if (msg.type === 'skipvote' && id !== operator) castVote(id, msg.kind);
        else if (msg.type === 'blots' && (captain || id === operator)) setBlots(!!msg.on);
        else if (msg.type === 'unclaim' && id === operator) unclaim();
        else if (msg.type === 'howto' && (captain || id === operator)) briefAgain();
        else if (msg.type === 'press' && id === operator) pressed(String(msg.id));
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
        if ((current && current.online) || !name) return;               // taken is taken, until they give it up or go
        operator = id; operatorName = name; publish();
    }
    function unclaim() {
        if (room.mode === 'host' || (game.phase !== 'lobby' && game.phase !== 'home')) return;
        operator = null; operatorName = ''; publish();
    }
    // the captain asks for the Professor again
    function briefAgain() {
        if (room.mode !== 'tv' || intro || (game.phase !== 'lobby' && game.phase !== 'home')) return;
        wantBrief = true;
        if (crewRows().length && room.roster().some(r => r.id === operator && r.online)) go();
        else { intro = ContraptionIntro.director(speak, game.blots); wantBrief = false; publish(); }
    }
    const crewRows = () => room.roster().filter(r => r.online && r.id !== operator);
    function go() {
        if (!solo && (!crewRows().length || !room.roster().some(r => r.id === operator && r.online))) return;
        if (intro) { skipIntro(); return; }                      // pulling again hurries the Professor up
        // the big screen briefs a crew with anybody new in it, before the clock exists
        const aboard = !solo && room.mode === 'tv' && params.get('brief') !== '0' ? room.roster().filter(r => r.online).map(r => r.name) : [];
        if ((game.phase === 'lobby' || game.phase === 'home') && (wantBrief || aboard.some(n => !briefed.has(n)))) {
            wantBrief = false; aboard.forEach(n => briefed.add(n));
            intro = ContraptionIntro.director(speak, game.blots); publish(); return;
        }
        if (C.start(game)) publish();
    }
    function skipIntro() { if (intro?.skip()) { hush(); publish(); } }
    function castVote(id, kind) { if (C.vote(game, id, String(kind))) publish(); }
    function pressed(id) {
        if (id === 'depart') { go(); return; }
        if (C.act(game, id)) publish();
    }
    function hostView() {
        const rows = room ? room.roster() : [];
        return { contraption: 1, ...C.status(game), intro: intro ? intro.scene : null, tvHost: room?.mode === 'tv', operator, opName: operatorName || 'the controller', captain: room?.captain() ?? null,
            crew: rows.map(r => ({ id: r.id, name: r.name, online: r.online })),
            awards: game.phase === 'home' ? C.awards(game, operatorName || 'The controller') : null };
    }
    function publish() {
        if (solo) {
            view = { contraption: 1, ...C.status(game), operator: 'me', opName: 'You', crew: [], awards: game.phase === 'home' ? C.awards(game, 'You') : null };
            frame = { machine: C.machine(game), sheets: C.manual(game, 1)[0] };
            show(); return;
        }
        if (!isHost()) return;
        lastPublish = performance.now();
        const crew = crewRows();
        C.settleVotes(game, crew.map(r => r.id));
        const v = { ...hostView(), votes: game.votes }, hands = game.phase === 'lobby' ? [] : C.manual(game, crew.length);
        // who holds pages about what, so the big screen can say who to ask
        v.holders = {};
        hands.forEach((hand, i) => hand.forEach(c => { if (crew[i] && c.kind !== 'scrap') (v.holders[c.kind] ||= new Set()).add(crew[i].name); }));
        for (const k in v.holders) v.holders[k] = [...v.holders[k]];
        const frameFor = id => {
            if (id === operator) return { machine: C.machine(game) };
            const i = crew.findIndex(r => r.id === id);
            return { sheets: hands[i] || [], clues: C.clues(game) };
        };
        room.publish(v, frameFor);
        room.toViewers({ clues: C.clues(game) });
        view = { ...v, self: room.mode === 'host' ? room.selfId : null };
        frame = room.mode === 'host' ? frameFor(room.selfId) : null;
        show();
    }

    // one tick, driven by a timer and (in a headset, where page timers may stall) by the cabin
    function tick() {
        const now = performance.now(), dt = Math.min(.5, (now - lastTick) / 1000);
        if (dt < .05) return;
        lastTick = now;
        if (intro) {
            const step = intro.tick(now);
            if (step === 'done') { intro = null; hush(); if (crewRows().length) C.start(game); publish(); }
            else if (step === 'next' || now - lastPublish > 1500) { room.prune(); publish(); }
        }
        else if (game && (solo || isHost())) {
            const before = game.seq + '|' + game.phase + '|' + Math.ceil(game.time);
            C.step(game, dt);
            if (DEMO) bot(dt);
            if (SIM) simBot(dt);
            if (before !== game.seq + '|' + game.phase + '|' + Math.ceil(game.time)) publish();
            else if (!solo && now - lastPublish > 1500) { room.prune(); publish(); }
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

    // The big screen's and a clue giver's views playing themselves: the real page with a pretend room
    // round it, so what they show is what a game shows.
    function simulate() {
        const rows = ['Sam', 'Ann', 'Ben', 'Cat'].map(name => ({ id: name.toLowerCase(), name, online: true }));
        room = { mode: SIM === 'tv' ? 'tv' : 'host', code: 'DEMO', selfId: 'ann', roster: () => rows, captain: () => 'ann',
            publish() {}, toViewers() {}, prune() {}, send() {}, qr(el) { el.hidden = true; } };
        game = C.newGame(Number(params.get('seed')) || Math.random() * 1e9);
        operator = 'sam'; operatorName = 'Sam';
        document.body.classList.add('sim');
        $('demo-tag').querySelector('span').textContent = SIM === 'tv' ? 'TV sim' : 'Player sim';
        $('demo-tag').hidden = false;
        publish();
    }
    function simBot(dt) {
        botT += dt;
        if (game.phase === 'lobby' || game.phase === 'home') { if (botT > 7) { botT = 0; C.start(game); publish(); } return; }
        const move = C.nextMove(game);
        if (!move || botT < 3) return;                              // slow enough to read along
        botT = 0;
        if (C.act(game, (Math.random() < .08 && C.wrongMove(game)) || move)) publish();
    }

    // ── pressing things ─────────────────────────────────────────────────────
    function onControl(id) {
        if (solo) { if (id === 'depart') C.start(game); else if (id === 'skip') C.skip(game); else C.act(game, id); publish(); }
        else if (isHost()) pressed(id);
        else room.send(id === 'depart' ? { type: 'go' } : { type: 'press', id });
    }
    async function loadCabin() {
        cabinLoading ||= import('./contraption-3d.js?v=22').then(m => {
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
        if (s.intro != null) return ['BRIEFING', 'Listen to the Professor', 'Pull the knob to skip'];
        if (s.phase === 'lobby') return solo ? ['STRANDED!', 'Pull the red knob to head home'] : ['ROOM ' + room.code, `Crew aboard: ${s.crew.filter(c => c.online && c.id !== s.operator).length}`, 'Pull the red knob to head home'];
        if (s.phase === 'jump') return [`JUMP ${s.jump + 1} of ${s.jumps} · ${clock(s.time)}`, 'Strikes ' + ('✖'.repeat(s.strikes) || 'none')];
        if (s.phase === 'dino') return ['DINOSAURS!', 'Hold on tight…'];
        return ['HOME, IN TIME FOR TEA!', 'You made it!', 'Pull again for a new adventure', '(from somewhere new)'];
    }
    function drawCabin() {
        if (!cabin || !view || !amOperator() || !frame?.machine) return;
        const open = frame.machine.find(f => !f.fixed)?.kind;
        const waiting = view.phase === 'lobby' || view.phase === 'home' || view.intro != null;
        cabin.update({ key: view.phase + view.jump + (view.intro ?? '') + frame.machine.map(f => f.kind + f.id).join(),
            phase: view.phase, jump: view.jump, from: view.from, route: view.route, time: view.time, faults: frame.machine, sign: signLines(), canDepart: waiting, canSkip: solo && !DEMO && view.phase === 'jump',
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
    // help from outside the window, as time runs short
    const clueList = list => list?.length ? `<aside class="clues"><h3>${['', '🔎 A little bird says…', '💡 A strong hint', '🆘 Just tell them this!'][list[0].level]}</h3>${list.map(c => `<p><b>${esc(C.NAMES[c.kind].replace('The ', ''))}:</b> ${esc(c.text)}</p>`).join('')}</aside>` : '';
    // the failsafe: every connected crew member votes for the same fault and it is passed over
    const tally = (s, kind) => { const crew = s.crew.filter(c => c.online && c.id !== s.operator); return [crew.filter(c => s.votes?.[kind]?.includes(c.id)).length, crew.length]; };
    function voteButtons(s) {
        if (solo || s.phase !== 'jump' || s.operator === myId()) return '';
        const rows = s.faults.filter(f => !f.fixed).map(f => {
            const [have, need] = tally(s, f.kind), mine = !!s.votes?.[f.kind]?.includes(myId());
            return `<button type="button" class="btn ghost vote${mine ? ' mine' : ''}" data-skip="${f.kind}" aria-pressed="${mine}">${mine ? '✋' : '🙋'} Skip ${esc(C.NAMES[f.kind].replace('The ', 'the '))} · ${have}/${need}</button>`;
        }).join('');
        return rows ? `<section class="votes"><p class="tip">Truly stuck? If <b>all</b> the crew vote for the same one, it is skipped.</p>${rows}</section>` : '';
    }
    const strikes = n => Array.from({ length: C.STRIKES }, (_, i) => `<i class="${i < n ? 'on' : ''}">✖</i>`).join('');
    function awardsHTML(list) { return `<h2>The ship’s log</h2><ul>${list.map(([a, b]) => `<li><b>${esc(a)}</b><span>${esc(b)}</span></li>`).join('')}</ul>`; }

    function show() {
        if (!view) return;
        const s = view, big = isBig(), op = amOperator(), waiting = s.phase === 'lobby';
        const playingCabin = inside && op;
        const screen = big ? 'tv' : playingCabin ? 'cabin' : (waiting || (op && !solo) || (s.phase === 'home' && !solo && !s.sheets)) && !(s.phase !== 'lobby' && !op) ? 'lobby' : 'crew';
        hearNew(s.events);
        const briefing = s.intro ?? null;
        document.body.classList.toggle('briefing', briefing != null);
        $('brief').hidden = !(big && briefing != null); $('brief-skip').hidden = briefing == null || briefing === ContraptionIntro.LAST || !(room?.mode === 'tv' || op || s.captain === myId());
        introView = briefing;
        document.body.dataset.screen = solo && !DEMO && !inside ? 'cabin' : screen;
        $('menu').hidden = true;
        $('lobby').hidden = screen !== 'lobby' || big;
        $('tv-lobby').hidden = !(big && waiting);
        if (big && waiting) showTVLobby(s);
        $('cabin-wrap').hidden = screen !== 'cabin';
        $('crew').hidden = screen !== 'crew';
        $('tv').hidden = !big;

        const crew = s.crew.filter(c => c.id !== s.operator && c.online);
        if (!$('lobby').hidden) {
            $('room-code').textContent = room.code;
            if (room.mode === 'host') room.qr($('qr')); else $('qr').hidden = true;
            setHTML($('roster'), s.crew.map(c => `<li class="${c.online ? '' : 'away'}">${c.id === s.operator ? '🕹️' : '📖'} ${esc(c.name)} <small>${c.id === s.operator ? 'controller' : 'clue giver'}${c.id === myId() ? ' · you' : ''}</small></li>`).join(''));
            const taken = s.operator != null && s.crew.some(c => c.id === s.operator && c.online);
            const ready = taken && crew.length > 0;
            const mayStart = op || s.captain === myId();
            $('job').textContent = op ? 'You are the CONTROLLER. Step inside, and say out loud what you see. Keep your screen to yourself.'
                : !taken ? 'On a headset or laptop? Tap “I’ll be the controller”. On a phone, just wait: your pages of the manual will appear here.'
                : 'You are a CLUE GIVER. Your pages of the manual appear here when the machine sets off. You can’t see the machine, so ask.';
            $('lobby-status').textContent = !taken ? 'Still needed: a controller, in a headset or on a laptop.'
                : !crew.length ? 'Still needed: at least one clue giver with a phone.'
                : s.phase === 'home' ? 'Ready for another adventure?' : mayStart ? 'All aboard. Start when everyone is in.' : `${s.opName} is the controller. Waiting to depart…`;
            if (briefing != null) $('lobby-status').textContent = '📺 ' + ContraptionIntro.scenes(s.blots)[briefing].line;
            $('claim-btn').hidden = taken || !(waiting || s.phase === 'home');
            $('unclaim-btn').hidden = !(op && room.mode !== 'host' && (waiting || s.phase === 'home'));
            $('enter-btns').hidden = !op; $('enter-vr').hidden = !vrOK;
            $('start-btn').hidden = briefing != null || !(mayStart && ready && (waiting || s.phase === 'home'));
            $('replay-btn').hidden = !(s.tvHost && mayStart && briefing == null && waiting);
            // whoever may start the voyage may set this; everybody sees it
            $('blots-btn').textContent = '✂️ Torn-out words: ' + (s.blots ? 'ON' : 'OFF');
            $('blots-btn').disabled = !mayStart;
            $('blots-btn').setAttribute('aria-pressed', String(!!s.blots));
            setHTML($('share'), typeof shareRoomHTML === 'function' ? shareRoomHTML(room.code) : '');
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
            const hints = clueList(frame?.clues);
            const banner = s.phase === 'dino' ? `<h2 class="big">🦖 DINOSAURS!</h2><p>Same jump again in a moment. New faults, new pages.</p>`
                : s.phase === 'home' ? awardsHTML(s.awards || []) + (s.captain === myId() ? '<button class="btn" data-go>New adventure (somewhere new!)</button>' : '') + (s.crew.some(c => c.id === s.operator && c.online) ? '' : '<button class="btn ghost" data-claim>I’ll be the controller</button>')
                : '';
            const stolen = s.phase === 'jump' && !s.crew.some(c => c.id === s.operator && c.online) ? '<button class="btn" data-claim>The controller has gone. Take over!</button>' : '';
            const peeks = s.phase !== 'jump' ? '' : `<div class="peeks">${s.faults.filter(f => !f.fixed && (!shownKind || f.kind === shownKind)).map(f =>
                `<article><h3>${esc(C.NAMES[f.kind])}</h3><figure>${peekHTML(f.peek)}</figure><p>❓ ${esc(ASK[f.kind] || 'What do you see?')}</p></article>`).join('')}</div>`;
            const html = banner || stolen + hints + `<p class="tip">You can’t see the machine. Ask ${esc(s.opName)} what they see.</p>` + peeks + none + sheets.map(cardHTML).join('') + voteButtons(s);
            if (html !== lastKey) { lastKey = html; setHTML($('pages'), html); }
        }
        if (screen === 'cabin') {
            $('cabin-hud').textContent = signLines().join(' · ');
            $('practice').hidden = !(solo && s.phase === 'jump');
            const stuck = solo && !DEMO && s.phase === 'jump' && s.faults.find(f => !f.fixed);
            $('skip-btn').hidden = !stuck;
            if (stuck) $('skip-btn').textContent = `⏭ Skip ${C.NAMES[stuck.kind].replace('The ', 'the ')}`;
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
            $('tv-jump').textContent = s.phase === 'lobby' ? '' : `Jump ${s.jump + 1} of ${s.jumps}`;
            $('tv-clock-label').hidden = s.phase !== 'jump';
            $('tv-strike-note').textContent = s.phase !== 'jump' ? '' : `${C.STRIKES - s.strikes} more wrong press${C.STRIKES - s.strikes === 1 ? '' : 'es'} and it’s dinosaurs!`;
            setHTML($('tv-strikes'), s.phase === 'jump' ? strikes(s.strikes) : '');
            showTVHelp(s);
            // the big screen is the host (read the game) or a spectator (told by the host)
            setHTML($('tv-clues'), s.phase === 'jump' ? clueList(game && isHost() ? C.clues(game) : tvClues) : '');
            $('tv-log').hidden = s.phase !== 'home';
            if (s.phase === 'home') setHTML($('tv-log'), awardsHTML(s.awards || []));
        }
    }

    const peekHTML = p => p ? `<div class="peek" style="--cols:${p.cols || p.cells.length}">${p.cells.map((c, i) => `<i class="${p.lit?.includes(i) ? 'lit' : ''}">${esc(c)}</i>`).join('')}</div><small>${esc(p.line)}</small>` : '';
    function showTVLobby(s) {
        const online = s.crew.filter(c => c.online), taken = online.some(c => c.id === s.operator), readers = online.filter(c => c.id !== s.operator).length;
        const captain = online.find(c => c.id === s.captain)?.name;
        const hint = !online.length ? '👑 The first to join is the captain and starts the game'
            : !taken ? '🕹️ Still needed: a controller, in a headset or on a laptop'
            : !readers ? '📖 Still needed: at least one clue giver with a phone'
            : `👑 All aboard. ${captain || 'The captain'}, start from your phone (or the controller pulls the red knob)`;
        const address = location.host + location.pathname.replace(/\.html$/, '.html');
        const html = tvLobby({ title: 'THE CONTRAPTION', roomCode: room.code, accent: '#ffd36b', hint, settings: `Torn-out words: ${s.blots ? 'ON' : 'OFF'}`,
            players: online.map(c => ({ name: `${c.name}${c.id === s.operator ? ' · controller' : ''}`, avatar: c.id === s.operator ? '🕹️' : '📖', captain: c.id === s.captain })) })
            + `<div class="roles">
                <div><b>🕹️ 1 controller</b>A headset or a laptop. Go to ${esc(address)}, enter the code, join, then tap “I’ll be the controller”. You see the machine but have no manual.</div>
                <div><b>📖 Everyone else: clue givers</b>Scan the code with your phone. You get pages of the manual but can’t see the machine.</div>
                <div><b>🗣️ Talk!</b>Controller says what they see. Clue givers find the page and say what to press. Three jumps gets you home.</div>
            </div>`;
        if (html !== lobbyHTML) { lobbyHTML = html; $('tv-lobby').innerHTML = html; }
    }
    // what a clue giver needs to ask about each fault: never anything the machine shows
    const ASK = {
        pipes: 'What colour and pattern is each pipe, left to right? Which one hisses?',
        levers: 'What colour is the lamp? And each lever knob, left to right?',
        glyphs: 'Describe the four symbols on the buttons.',
        cuckoo: 'What colour is the roof? Press the bird: how many calls?',
        stars: 'Which squares have a star? Say row and column.',
        ballast: 'What number is on the gauge? What colour is each crate?',
        signal: 'Watch the lamp: four flashes. Which are long, which short?',
        copycat: 'What shape is the badge? Which colours flash, in order?',
        tickets: 'SPELL the word on the ticket, letter by letter.',
        compass: 'What colour is the flag? Which way is the needle, and the dot?',
        marsh: 'What colour is the lantern? Where are the hat and the flag?',
        tea: 'No need to look: read every tea note aloud and agree the order.',
        stowaway: 'Describe each face: hat, scarf, glasses, moustache.',
        cogworks: 'What colour is each cog’s hub? Which way does each arrow point?',
        tray: 'What colour is the lamp? Read out the letters row by row.'
    };
    const TIPS = [
        'Say what you see → find the page with that name → say what to press.',
        'Read the whole page aloud before anybody presses anything.',
        'Clue givers: tap a fault’s name on your phone to see just its pages.',
        'One fault at a time: agree which one you are all working on.',
        'Truly stuck? Every clue giver can vote on their phone to skip a fault.'
    ];
    function showTVHelp(s) {
        const stops = [s.from, ...s.route], waiting = s.phase === 'lobby';
        setHTML($('tv-journey'), waiting ? '' : stops.map((k, i) => {
            const place = k === 'home' ? '🏠 Home' : C.STOPS[k]?.where || '';
            return `<li class="${i <= s.jump || s.phase === 'home' ? 'done' : i === s.jump + 1 ? 'next' : ''}">${i ? '➜ ' : '📍 '}${esc(place)}</li>`;
        }).join(''));
        $('tv-help').hidden = !(s.phase === 'jump' || s.phase === 'dino');
        if ($('tv-help').hidden) return;
        if (s.phase === 'dino') { setHTML($('tv-help'), '<p class="now">🦖 DINOSAURS! The same jump starts again in a moment, with new faults and new pages.</p>'); return; }
        const tips = s.blots ? [...TIPS, 'A blotted word ▓▓▓ is on somebody else’s torn scrap. Ask around!'] : TIPS;
        const now = s.time < 30 ? '⏳ Nearly out of steam! Short, clear orders.'
            : s.strikes === C.STRIKES - 1 ? '⚠️ One more wrong press means dinosaurs. Check before you press.'
            : tips[Math.floor(s.time / 10) % tips.length];
        const cards = s.faults.map(f => {
            const [votes, need] = tally(s, f.kind), who = s.holders?.[f.kind] || [];
            return `<article class="${f.fixed ? 'done' : ''}"><h3>${f.fixed ? '✅' : '⚠️'} ${esc(C.NAMES[f.kind])}</h3>` + (f.fixed ? '<p>Mended!</p>'
                : `<div class="row"><figure>${peekHTML(f.peek)}</figure><div><p>❓ Ask ${esc(s.opName)}: ${esc(ASK[f.kind] || 'What do you see?')}</p><p class="who">📖 Pages: ${esc(who.join(', ') || 'nobody yet')}${votes ? ` · 🙋 ${votes}/${need} to skip` : ''}</p></div></div>`) + '</article>';
        }).join('');
        setHTML($('tv-help'), `<p class="now">${esc(now)}</p><div class="faults">${cards}</div>`);
    }

    function drawTV(now) {
        requestAnimationFrame(drawTV);
        if ($('tv').hidden || !view) return;
        const dt = Math.min(.1, (now - (drawTV.last || now)) / 1000); drawTV.last = now;
        if (introView != null) {
            const c = $('brief'), bw = Math.min(1600, c.clientWidth), bh = Math.round(bw * c.clientHeight / c.clientWidth);
            if (bw && (c.width !== bw || c.height !== bh)) { c.width = bw; c.height = bh; }
            briefArt ||= ContraptionIntro.create(c);
            briefArt.draw(introView, view.blots, dt, isHost() && sfxOn && window.speechSynthesis?.getVoices().length ? speaking : null);
            return;
        }
        tv ||= ContraptionTV.create($('tv-canvas'));
        const canvas = $('tv-canvas'), w = Math.min(1600, canvas.clientWidth), h = Math.round(w * canvas.clientHeight / canvas.clientWidth);
        if (w && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; }
        tv.draw(view, view.opName, dt);
    }
    requestAnimationFrame(drawTV);
    setInterval(tick, 100);

    // ── the menu ────────────────────────────────────────────────────────────
    function practise(vr) {
        unlock(); solo = true; game = C.newGame(Number(params.get('seed')) || Math.random() * 1e9);
        game.bag = (params.get('puzzles') || '').split(',').filter(k => C.KINDS.includes(k));      // for trying particular ones
        game.wanted = (params.get('stops') || '').split(',');                              // or particular places
        C.start(game); inside = true; publish(); enter(vr);
    }
    function leave() { if (typeof forgetRoom === 'function') forgetRoom(); location.href = location.pathname; }

    // The same home screen as the other games. Somebody who scanned the QR code (?room=) is offered
    // joining and nothing else.
    const invited = !!params.get('room');
    let homeName = savedName(), tvCode = '';
    function renderHome() {
        const card = (title, body) => `<div class="card"><div class="slbl">${title}</div>${body}</div>`;
        const code = (id, value) => `<input id="${id}" maxlength="4" placeholder="4-letter code" autocomplete="off" autocapitalize="characters" value="${esc(value)}">`;
        const you = card('Who are you?', `<input id="name" data-save-name maxlength="16" placeholder="Your name" autocomplete="off" value="${esc(homeName)}">`);
        const join = card('Join a game', code('join-code', homeCode) +
            `<button class="btn" id="join-btn">📖 Join the game</button><p class="hint">Everyone joins here. On a headset or laptop you can then offer to be the controller.</p>`);
        const cards = invited ? { you, join } : {
            you, join,
            tv: card('TV / Big screen', `<button class="btn" id="tv-btn">📺 Host the game on this TV</button><p class="hint">Shows a big QR code to join. The first player’s phone gets the start button.</p>
                <p class="hint">…or show an existing game on this screen</p>${code('tv-code', tvCode)}<button class="btn ghost" id="watch-btn">📺 Open big screen</button>`),
            host: card('No TV handy?', `<button class="btn ghost" id="host-btn">🕹️ Host &amp; be the controller here</button><p class="hint">This headset or laptop hosts the game and shows the code for the phones.</p>`),
            solo: card('On your own', `<button class="btn ghost" id="solo-btn">Practise (manual included)</button><button class="btn ghost" id="solo-vr"${vrOK ? '' : ' hidden'}>🥽 Practise in VR</button><p class="hint">👁 Or watch it play itself:</p><a class="btn ghost" href="?mode=tvsimulation">TV sim</a><a class="btn ghost" href="?mode=playersimulation">Player sim</a><a class="btn ghost" href="?mode=controllersimulation">Controller sim</a>`)
        };
        const roles = invited ? '' : roleSwitchHTML({ roles: ['tv', 'phone', 'player', 'solo'] });
        setHTML($('home'), roles + homeCardsHTML(cards, { silent: invited }));
    }
    const named = () => { if (homeName.trim()) { notice(''); saveName(homeName.trim().slice(0, 16)); return true; } notice('Type your name first.'); $('name').focus(); return false; };
    const HOME = {
        'tv-btn': () => { unlock(); window.speechSynthesis?.speak(new SpeechSynthesisUtterance(' ')); makeRoom().host(); },
        'watch-btn': () => { unlock(); makeRoom().join(tvCode, 'TV', 'viewer'); },
        'host-btn': () => { unlock(); if (named()) makeRoom().hostAndPlay(myName()); },
        'join-btn': () => { unlock(); if (named()) makeRoom().join(homeCode, myName()); },
        'solo-btn': () => practise(false), 'solo-vr': () => practise(true)
    };
    $('home').addEventListener('click', e => { const b = e.target.closest('button[id]'); if (b) HOME[b.id]?.(); });
    $('home').addEventListener('input', e => {
        const el = e.target;
        if (el.id === 'name') homeName = el.value;
        else if (el.id === 'join-code' || el.id === 'tv-code') {
            el.value = el.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
            if (el.id === 'join-code') homeCode = el.value; else tvCode = el.value;
        }
    });
    addEventListener('dsh-role', renderHome);
    renderHome();

    $('brief-skip').addEventListener('click', () => { if (isHost()) skipIntro(); else room.send({ type: 'skipintro' }); });
    $('replay-btn').addEventListener('click', () => { if (isHost()) briefAgain(); else room.send({ type: 'howto' }); });
    $('unclaim-btn').addEventListener('click', () => { if (isHost()) unclaim(); else room.send({ type: 'unclaim' }); });
    $('enter-screen').addEventListener('click', () => enter(false));
    $('enter-vr').addEventListener('click', () => enter(true));
    $('start-btn').addEventListener('click', () => { if (isHost()) go(); else room.send({ type: 'go' }); });
    const claimMe = () => { if (isHost()) claim(myId(), myName()); else room.send({ type: 'claim' }); };
    $('claim-btn').addEventListener('click', claimMe);
    $('skip-btn').addEventListener('click', () => { if (solo && C.skip(game)) publish(); });
    $('blots-btn').addEventListener('click', () => { if (isHost()) setBlots(!game.blots); else room.send({ type: 'blots', on: !view.blots }); });
    $('pages').addEventListener('click', e => {
        const skipping = e.target.closest('[data-skip]');
        if (skipping) { if (isHost()) castVote(myId(), skipping.dataset.skip); else room.send({ type: 'skipvote', kind: skipping.dataset.skip }); }
        else if (e.target.closest('[data-claim]')) claimMe();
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
        renderHome();
        if (view) show();
    })();

    if (params.get('tv')) setTimeout(() => makeRoom().join(params.get('tv'), 'TV', 'viewer'), 0);
    else if (SIM) simulate();
    else if (DEMO) { practise(false); $('demo-tag').querySelector('span').textContent = 'Controller sim'; $('demo-tag').hidden = false; }
    else if (!params.get('room')) {
        try { if (savedRoom()) makeRoom().resume(); } catch (_) {}
    }

    window.contraption = {
        get game() { return game; }, get view() { return view; }, get frame() { return frame; }, get room() { return room; },
        get cabin() { return cabin; }, get tv() { return tv; }, publish,
        next: () => game ? C.nextMove(game) : null, wrong: () => game ? C.wrongMove(game) : null
    };
})();
