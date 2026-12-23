// Giant's Pantry: the page. The host owns the game (giantspantry-play.js). The giant and the big
// screen draw it in 3D (giantspantry-3d.js); each critter phone draws a map and moves itself.
(() => {
    const P = Pantry;
    const $ = id => document.getElementById(id);
    const params = new URLSearchParams(location.search);
    const DEMO = params.get('mode') === 'demo';
    const ROBOTS = ['Bolt', 'Widget', 'Sprocket', 'Gizmo', 'Cog', 'Beep'];

    let room = null, game = null, solo = false, bots = 0;
    let view = null, giantId = null, giantName = '';
    let table = null, tableLoading = null, inside = false, vrOK = false;
    let seen = 0, lastTick = performance.now(), lastPublish = 0, sentPos = 0, poseSent = 0;
    const me = { x: 0, z: -.5, life: -1, moving: false, judged: new Set(), slams: new Map() };
    const stick = { x: 0, y: 0 }, keys = new Set();

    const isHost = () => !!game && !!room && (room.mode === 'host' || room.mode === 'tv');
    const isBig = () => !!room && (room.mode === 'tv' || room.mode === 'viewer');
    const myId = () => solo ? 'me' : room ? (room.mode === 'host' ? room.selfId : view?.self ?? null) : null;
    const amGiant = () => solo || (!!view && !isBig() && view.giant != null && view.giant === myId());
    const myName = () => ($('name').value.trim() || savedName() || 'Player').slice(0, 16);
    const notice = msg => { $('notice').textContent = msg || ''; };
    const clock = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');

    // ── sound ───────────────────────────────────────────────────────────────
    function unlock() { ac(); if (AC && AC.state === 'suspended') AC.resume(); if (musicOn) startPad(); }
    function note(freq, dur, type = 'triangle', gain = .2, after = 0, to) {
        if (!sfxOn || !AC) return;
        const t = AC.currentTime + after, o = AC.createOscillator(), g = AC.createGain();
        o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
        g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
        o.connect(g); g.connect(sfxGain); o.start(t); o.stop(t + dur + .03);
    }
    const tune = (notes, gap) => notes.forEach((f, i) => note(f, .25, 'triangle', .22, i * gap));
    const NEWS = {
        start: e => ['DINNER IS SERVED!', `${e.goal} crumbs or bust`], squash: e => ['SQUASHED!', `${e.name} is now two-dimensional`], sneeze: e => ['AH-CHOO!', `${e.name} deploys the pepper`],
        crumb: e => ['CRUMB HOME!', `${e.name} delivers: ${e.home} of ${e.goal}`], found: e => ['FOUND YOU!', `${e.name} was under a teacup`], hurry: e => [`${e.secs} SECONDS!`, 'The giant is getting peckish'],
        over: e => e.winner === 'critters' ? ['CRITTERS WIN!', 'The mousehole is throwing a party'] : ['THE GIANT WINS!', 'Nothing left but a polite burp']
    };
    function hear(ev) {
        const at = ev.id && view?.players.find(p => p.id === ev.id);
        switch (ev.type) {
            case 'land': note(90, .25, 'sine', .5, 0, 40); table?.pop('THUMP', ev.x, ev.z, '#fff1dc'); break;
            case 'slam': note(300, .7, 'sawtooth', .06, 0, 90); break;
            case 'squash': note(600, .3, 'square', .16, 0, 80); if (at) table?.pop('SPLAT!', at.x, at.z, '#ff7a6a'); if (ev.id === myId() && navigator.vibrate) { try { navigator.vibrate(120); } catch (_) {} } break;
            case 'grab': if (ev.id === myId()) tune([660, 880], .08); break;
            case 'crumb': tune([523, 784], .09); table?.pop('+1', P.HOLE.x, P.HOLE.z, '#9dff9a'); break;
            case 'squeak': note(1400, .12, 'sine', .2, 0, 2200); table?.pop('squeak!', ev.x, ev.z, '#ffd36b'); break;
            case 'sneeze': note(500, .25, 'sawtooth', .12, 0, 900); note(200, .5, 'sawtooth', .35, .3, 50); break;
            case 'lift': note(900, .08, 'square', .1); break;
            case 'hide': note(250, .08, 'square', .1); break;
            case 'hurry': tune([660, 660, 660], .16); break;
            case 'over': tune(ev.winner === 'critters' ? [523, 659, 784, 1047] : [392, 330, 262, 196], .16); break;
        }
    }
    function hearNew(events) {
        if (!events?.length) return;
        if (events[events.length - 1].seq < seen) seen = 0;
        for (const ev of events) {
            if (ev.seq <= seen) continue;
            seen = ev.seq; hear(ev);
            const n = NEWS[ev.type]?.(ev);
            if (n && isBig()) {
                $('stamp').textContent = n[0]; $('news').textContent = n[1];
                $('stamp').classList.remove('pop'); void $('stamp').offsetWidth; $('stamp').classList.add('pop');
            }
        }
    }

    // ── the host ────────────────────────────────────────────────────────────
    function makeRoom() {
        if (room) return room;
        room = RetroRooms.connect('PANTRY-', {
            limit: 7, holdMs: 30000, accepting: () => true, notice,
            onRoster: roster,
            onInput: (id, msg, captain) => hostInput(id, msg, captain),
            onView: v => { if (!v || v.phase === 'menu') { if (view) leave(); return; } if (v.pantry) { view = v; show(); } },
            onFrame: f => { if (f.pose) table?.pose(f.pose); }
        });
        return room;
    }
    function roster() {
        if (!isRoomHost()) return;
        if (!game) { game = P.newGame(); if (room.mode === 'host') { giantId = room.selfId; giantName = myName(); } }
        const rows = room.roster();
        const mine = rows.find(r => r.id === giantId) || rows.find(r => r.name === giantName);
        if (mine) { if (giantId !== mine.id) giantId = mine.id; giantName = mine.name; }
        seatCritters();
        publish();
    }
    const isRoomHost = () => !!room && (room.mode === 'host' || room.mode === 'tv');
    // everyone in the room but the giant is a critter; robots make up any the captain asked for
    function seatCritters() {
        const rows = room.roster().filter(r => r.id !== giantId);
        for (const r of rows) {
            const old = game.players.find(p => !p.bot && p.name === r.name && p.id !== r.id);
            if (old) P.rekey(game, old.id, r.id);
            if (r.online || game.players.some(p => p.id === r.id)) P.addPlayer(game, r.id, r.name, faceFor(r));
        }
        for (const p of [...game.players]) if (!p.bot && !rows.some(r => r.id === p.id && r.online)) P.removePlayer(game, p.id);
        setBots(Math.min(bots, 6 - game.players.filter(p => !p.bot).length));
    }
    const faceFor = r => CritterSpecies.LOOKS[r.logo] ? r.logo : CritterSpecies.seatFace({}, r.slot);
    function setBots(n) {
        const robots = game.players.filter(p => p.bot);
        for (let i = robots.length; i < n; i++) { const taken = new Set(game.players.map(p => p.face)); P.addPlayer(game, 'bot' + i, ROBOTS[i], CritterSpecies.spare(taken), true); }
        for (let i = robots.length - 1; i >= Math.max(0, n); i--) P.removePlayer(game, robots[i].id);
    }
    function hostInput(id, msg, captain) {
        if (!game) return;
        if (msg.type === 'pos') P.setPos(game, id, msg);
        else if (msg.type === 'act') { if (P.act(game, id)) publish(); }
        else if (msg.type === 'verdict') P.verdict(game, id, msg.slam, msg.hit);
        else if (msg.type === 'slam' && id === giantId) slam(msg.x, msg.z);
        else if (msg.type === 'pose' && id === giantId) { table?.pose(msg.pose); room.toViewers({ pose: msg.pose }); }
        else if (msg.type === 'claim') claim(id, room.roster().find(r => r.id === id)?.name);
        else if (msg.type === 'go' && (captain || id === giantId)) go();
        else if (msg.type === 'bots' && captain) { bots = Math.max(0, Math.min(5, Number(msg.n) || 0)); roster(); }
    }
    function claim(id, name) {
        const current = room.roster().find(r => r.id === giantId);
        if (!name || (current?.online && game.phase === 'play')) return;
        giantId = id; giantName = name; if (game.phase === 'over') game.phase = 'lobby'; roster();
    }
    function go() {
        if (!game.players.length || (!solo && !room.roster().some(r => r.id === giantId && r.online))) return;
        if (P.start(game)) publish();
    }
    function slam(x, z) { if (P.giant(game, x, z)) publish(); }
    function publish() {
        if (!game) return;
        const rows = room ? room.roster() : [];
        const v = { pantry: 1, ...P.view(game), giant: solo ? 'me' : giantId, giantName: solo ? 'You' : giantName || 'the giant', captain: room?.captain() ?? null, bots,
            crew: rows.map(r => ({ id: r.id, name: r.name, online: r.online })) };
        lastPublish = performance.now();
        if (!solo) { if (!isRoomHost()) return; room.publish(v); }
        view = { ...v, self: room?.mode === 'host' ? room.selfId : null };
        show();
    }

    function tick() {
        const now = performance.now(), dt = Math.min(.1, (now - lastTick) / 1000);
        if (dt < .02) return;
        lastTick = now;
        if (game && (solo || isRoomHost())) {
            const phase = game.phase, seq = game.seq;
            P.step(game, dt);
            if (DEMO || (solo && params.get('robogiant'))) { const at = P.botAim(game); if (at) P.giant(game, at.x, at.z); if (game.phase !== 'play' && (tick.rest = (tick.rest || 0) + dt) > 4) { tick.rest = 0; game.phase = 'lobby'; P.start(game); } }
            if (game.phase !== phase || game.seq !== seq || (game.phase === 'play' && now - lastPublish > 70) || now - lastPublish > 1500) { if (!solo && now - lastPublish > 1500) room.prune(); publish(); }
        }
        critter(dt, now);
        if (inside && table && !solo && now - poseSent > 100) { poseSent = now; const pose = table.head(); if (room.mode === 'host') room.toViewers({ pose }); else room.send({ type: 'pose', pose }); }
    }

    // ── my critter (a phone moves it at once, and judges its own near misses) ──
    const mine = () => view?.players.find(p => p.id === myId());
    function critter(dt, now) {
        const p = !amGiant() && !isBig() && mine();
        if (!p) return;
        if (p.life !== me.life || p.stun > 0 || p.hidden >= 0 || view.phase !== 'play') { me.life = p.life; me.x = p.x; me.z = p.z; me.moving = false; }
        else {
            const dx = stick.x + (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0);
            const dz = stick.y + (keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0) - (keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0);
            const to = P.walk(me, dx, dz, dt);
            me.moving = Math.hypot(to.x - me.x, to.z - me.z) > 1e-5; me.x = to.x; me.z = to.z;
        }
        // each slam is counted from when this phone heard of it
        for (const s of view.slams) if (!me.slams.has(s.id)) me.slams.set(s.id, { at: now + Math.max(0, P.SLAM.warn - Math.min(s.age, .1)) * 1000, x: s.x, z: s.z });
        for (const [id, s] of me.slams) {
            if (now < s.at || me.judged.has(id)) continue;
            me.judged.add(id);
            const hit = p.stun <= 0 && P.under({ x: me.x, z: me.z, hidden: p.hidden }, s);
            if (isHost()) P.verdict(game, myId(), id, hit); else room.send({ type: 'verdict', slam: id, hit });
        }
        if (view.phase !== 'play') { me.slams.clear(); me.judged.clear(); }
        if (view.phase === 'play' && now - sentPos > 66) {
            sentPos = now;
            const msg = { type: 'pos', x: +me.x.toFixed(3), z: +me.z.toFixed(3), moving: me.moving, life: me.life };
            if (isHost()) P.setPos(game, myId(), msg); else room.send(msg);
        }
    }
    function press() {
        if (!view || view.phase !== 'play') return;
        if (isHost()) { if (P.act(game, myId())) publish(); } else room.send({ type: 'act' });
    }

    // ── the phone's map ─────────────────────────────────────────────────────
    const map = $('map'), ctx = map.getContext('2d'), M = 600;
    const sx = x => (x + P.HALF) / (P.HALF * 2) * M, sr = r => r / (P.HALF * 2) * M;
    const disc = (x, z, r, fill) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(sx(x), sx(z), sr(r), 0, 7); ctx.fill(); };
    const word = (text, x, z, size, colour) => { ctx.font = `900 ${size}px Trebuchet MS, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 6; ctx.strokeStyle = '#1c0f18'; ctx.strokeText(text, sx(x), sx(z)); ctx.fillStyle = colour; ctx.fillText(text, sx(x), sx(z)); };
    function drawMap(now) {
        requestAnimationFrame(drawMap);
        tick();
        if ($('play').hidden || !view) return;
        const t = now / 1000, p = mine();
        ctx.fillStyle = '#f3e6c4'; ctx.fillRect(0, 0, M, M);
        ctx.fillStyle = 'rgba(200,70,60,.18)'; for (let i = 0; i < 8; i += 2) { ctx.fillRect(i * M / 8, 0, M / 8, M); ctx.fillRect(0, i * M / 8, M, M / 8); }
        disc(P.HOLE.x, P.HOLE.z, P.HOLE.r, '#1c0f18'); word('HOME', P.HOLE.x, P.HOLE.z + .02, 24, '#9dff9a');
        disc(P.CHEESE.x, P.CHEESE.z, P.CHEESE.r, '#dfe6ee'); disc(P.CHEESE.x, P.CHEESE.z, P.CHEESE.r * .6, '#ffc933'); word('CHEESE', P.CHEESE.x, P.CHEESE.z, 22, '#fff1dc');
        disc(P.PEPPER.x, P.PEPPER.z, .05, view.pepper > 0 ? '#9a94a0' : '#3a3540'); word(view.pepper > 0 ? String(view.pepper) : 'PEPPER', P.PEPPER.x, P.PEPPER.z + .09, 20, '#fff1dc');
        for (const q of view.players) {
            if (q.hidden >= 0) continue;
            const self = q.id === myId(), at = self && q.stun <= 0 ? me : q;
            if (self) { ctx.strokeStyle = '#2f9a43'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(sx(at.x), sx(at.z), sr(.052), 0, 7); ctx.stroke(); }
            KaboomArt.critter(ctx, q.face, sx(at.x), sx(at.z) + 34, q.stun > 0 ? 'splat' : (self ? me.moving : q.moving) ? 'run' : 'idle', t, { scale: .36 });
            if (q.carry) disc(at.x + .042, at.z - .02, .022, '#ffc933');
            word(self ? 'YOU' : q.name, at.x, at.z + .075, 18, self ? '#9dff9a' : '#fff1dc');
        }
        P.CUPS.forEach((c, i) => {
            const up = view.lifts[i] > 0, mineHere = p?.hidden === i;
            ctx.globalAlpha = up ? .35 : mineHere ? .6 : 1;
            disc(c.x, c.z, .075, ['#6fb6f0', '#ff93bd', '#a6f28a', '#fff39a'][i]); disc(c.x, c.z, .045, 'rgba(0,0,0,.18)');
            ctx.globalAlpha = 1;
            if (mineHere) word('hiding', c.x, c.z, 20, '#fff1dc');
        });
        for (const s of me.slams.values()) {                 // the shadow, on this phone's own count
            const k = 1 - (s.at - now) / (P.SLAM.warn * 1000);
            if (k > 1.6) continue;
            disc(s.x, s.z, P.SLAM.r, `rgba(0,0,0,${k >= 1 ? .55 * (1.6 - k) : .2 + k * .4})`);
            if (k < 1) { ctx.strokeStyle = '#c8321e'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(sx(s.x), sx(s.z), sr(P.SLAM.r * (2 - k)), 0, 7); ctx.stroke(); }
        }
        if (view.phase === 'play' && p) {
            const what = p.stun > 0 ? null : P.action({ pepper: view.pepper }, { x: me.x, z: me.z, hidden: p.hidden });
            $('act').textContent = { out: 'Pop out!', hide: 'Hide!', pepper: 'Tip the pepper!', squeak: 'Squeak' }[what] || 'Flattened!';
            $('act').disabled = !what;
        }
    }
    requestAnimationFrame(drawMap);
    setInterval(tick, 50);

    // ── screens ─────────────────────────────────────────────────────────────
    function signLines() {
        const v = view;
        if (v.phase === 'lobby') return solo ? ['GIANT’S PANTRY', 'Pull a trigger or click to begin'] : ['ROOM ' + room.code, `Critters: ${v.players.length} · pull a trigger to begin`];
        if (v.phase === 'over') return [v.winner === 'critters' ? 'THE CRITTERS WIN' : 'YOU WIN, GIANT', 'Pull a trigger to go again'];
        return [`${clock(v.time)} · ${v.home}/${v.goal}`, v.sneeze > 0 ? 'AH… AH… CHOO!' : 'Stop them!'];
    }
    const awardsHTML = list => `<h2>Kitchen gossip</h2><ul>${list.map(([a, b]) => `<li><b>${esc(a)}</b><span>${esc(b)}</span></li>`).join('')}</ul>`;
    function drawTable() {
        if (!table || !view) return;
        table.update(view, signLines());
    }
    async function loadTable() {
        tableLoading ||= import('./giantspantry-3d.js?v=1').then(m => {
            table = m.createTable($('stage'), {
                watching: isBig(), onTick: tick,
                onSlam: (x, z) => {
                    if (view.phase !== 'play') { if (solo) { game.phase = 'lobby'; P.start(game); publish(); } else if (isHost()) go(); else room.send({ type: 'go' }); return; }
                    if (solo || isHost()) slam(x, z); else room.send({ type: 'slam', x, z });
                },
                onSession: on => { if (!on && !DEMO) { inside = false; show(); } }
            });
            // before a round the giant's click or trigger means "begin", so the table is always ready for it
            return table;
        });
        return tableLoading;
    }
    async function enter(vr) {
        unlock(); inside = true; show();
        try { await loadTable(); drawTable(); if (vr) await table.enterVR(); }
        catch (e) { notice('Could not open the kitchen: ' + (e?.message || e)); if (!table) { inside = false; tableLoading = null; show(); } }
    }

    function show() {
        if (!view) return;
        const v = view, big = isBig(), giant = amGiant(), playing = v.phase !== 'lobby';
        const screen = big ? 'tv' : giant ? (inside ? 'table' : 'lobby') : playing ? 'play' : 'lobby';
        hearNew(v.events);
        document.body.dataset.screen = screen;
        $('menu').hidden = true;
        $('lobby').hidden = !(screen === 'lobby' || (big && !playing));
        $('table-wrap').hidden = !(screen === 'table' || big);
        $('play').hidden = screen !== 'play';
        $('tv-hud').hidden = !big;
        if (big && !table) loadTable().then(drawTable).catch(() => notice('This screen cannot draw the kitchen.'));
        const captain = !big && v.captain === myId();

        if (!$('lobby').hidden) {
            $('room-code').textContent = room.code;
            if (room.mode === 'host' || room.mode === 'tv') room.qr($('qr')); else $('qr').hidden = true;
            setHTML($('roster'), v.crew.map(c => `<li class="${c.online ? '' : 'away'}">${c.id === v.giant ? '🧌' : '🐭'} ${esc(c.name)} <small>${c.id === v.giant ? 'giant' : 'critter'}${c.id === myId() ? ' · you' : ''}</small></li>`).join('')
                + v.players.filter(p => p.bot).map(p => `<li>🤖 ${esc(p.name)} <small>robot critter</small></li>`).join(''));
            const ready = v.players.length > 0 && v.crew.some(c => c.id === v.giant && c.online);
            $('lobby-status').textContent = v.giant == null ? 'Who is wearing the headset? That player taps “I’ll be the giant”.' : !v.players.length ? 'The giant needs at least one critter (a phone, or a robot).' : ready ? 'The kitchen is ready.' : 'Waiting for the giant…';
            $('claim-btn').hidden = big || giant;
            $('enter-btns').hidden = !giant; $('enter-vr').hidden = !vrOK;
            $('bot-row').hidden = !(captain || (giant && room.mode === 'host'));
            document.querySelectorAll('#bot-row button').forEach(b => b.classList.toggle('on', Number(b.dataset.n) === v.bots));
            $('start-btn').hidden = !(ready && (captain || giant) && !big);
        }
        if (screen === 'play') {
            const p = mine();
            $('top').innerHTML = `<b>🧀 ${v.home}/${v.goal}</b><time>${clock(v.time)}</time>`;
            const over = v.phase === 'over';
            $('over').hidden = !over; $('controls').hidden = over;
            if (over) setHTML($('over'), `<h2 class="big">${v.winner === 'critters' ? 'CRITTERS WIN!' : 'THE GIANT WINS'}</h2>` + awardsHTML(v.awards || []) + (captain ? '<button class="btn" data-go>Another round</button>' : '') + '<button class="btn ghost" data-claim>My turn to be the giant</button>');
            $('tip').textContent = !p ? 'The kitchen is full. You’re next!' : p.stun > 0 ? 'Flattened! Back in a moment…' : p.carry ? 'Take it HOME!' : 'Fetch the cheese. Watch for shadows!';
        }
        if (screen === 'table' || big) {
            drawTable();
            $('hud').textContent = signLines().join(' · ');
            $('hud').hidden = big;
            $('quit-btn').hidden = big || DEMO;
            $('log').hidden = v.phase !== 'over';
            if (v.phase === 'over') setHTML($('log'), awardsHTML(v.awards || []));
            if (big) { $('tv-clock').textContent = v.phase === 'play' ? clock(v.time) : ''; $('tv-score').textContent = playing ? `🧀 ${v.home} of ${v.goal}` : ''; if (!playing) $('stamp').textContent = $('news').textContent = ''; }
        }
    }

    // ── controls ────────────────────────────────────────────────────────────
    const pad = $('pad'), knob = pad.firstElementChild;
    let drag = null;
    pad.addEventListener('pointerdown', e => { if (drag !== null) return; drag = e.pointerId; try { pad.setPointerCapture(drag); } catch (_) {} move(e); });
    pad.addEventListener('pointermove', move);
    const release = e => { if (e.pointerId !== drag) return; drag = null; stick.x = stick.y = 0; knob.style.transform = ''; };
    pad.addEventListener('pointerup', release); pad.addEventListener('pointercancel', release);
    function move(e) {
        if (e.pointerId !== drag) return;
        const r = pad.getBoundingClientRect(), R = r.width / 2;
        let x = (e.clientX - r.left - R) / (R * .6), y = (e.clientY - r.top - R) / (R * .6);
        const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
        stick.x = x; stick.y = y; knob.style.transform = `translate(${x * R * .55}px, ${y * R * .55}px)`;
    }
    $('act').addEventListener('pointerdown', e => { e.preventDefault(); press(); });
    addEventListener('keydown', e => { if (/INPUT/.test(document.activeElement?.tagName || '')) return; keys.add(e.code); if (e.code === 'Space' && !$('play').hidden) { e.preventDefault(); if (!e.repeat) press(); } });
    addEventListener('keyup', e => keys.delete(e.code));
    addEventListener('blur', () => keys.clear());

    // ── the menu ────────────────────────────────────────────────────────────
    function practise(vr) {
        unlock(); solo = true; game = P.newGame(); bots = 3;
        setBots(3);
        if (DEMO) P.start(game);
        inside = true; publish(); enter(vr);
    }
    function leave() { if (typeof forgetRoom === 'function') forgetRoom(); location.href = location.pathname; }
    const logo = () => CritterSpecies.myFace();
    $('tv-btn').addEventListener('click', () => { unlock(); makeRoom().host(); });
    $('host-btn').addEventListener('click', () => { unlock(); makeRoom().hostAndPlay(myName(), logo()); });
    $('join-btn').addEventListener('click', () => { unlock(); makeRoom().join($('join-code').value, myName(), 'player', logo()); });
    $('join-code').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4); });
    $('solo-btn').addEventListener('click', () => practise(false));
    $('solo-vr').addEventListener('click', () => practise(true));
    $('enter-screen').addEventListener('click', () => enter(false));
    $('enter-vr').addEventListener('click', () => enter(true));
    const start = () => { if (isHost()) go(); else room.send({ type: 'go' }); };
    const claimMe = () => { if (isHost()) claim(myId(), myName()); else room.send({ type: 'claim' }); };
    $('start-btn').addEventListener('click', start);
    $('claim-btn').addEventListener('click', claimMe);
    $('over').addEventListener('click', e => { if (e.target.closest('[data-claim]')) claimMe(); else if (e.target.closest('[data-go]')) start(); });
    document.querySelectorAll('#bot-row button').forEach(b => b.addEventListener('click', () => { if (isHost()) { bots = Number(b.dataset.n); roster(); } else room.send({ type: 'bots', n: Number(b.dataset.n) }); }));
    $('leave-btn').addEventListener('click', leave);
    $('quit-btn').addEventListener('click', () => { if (solo) leave(); else { table?.endVR(); inside = false; show(); } });
    addEventListener('pointerdown', unlock, { once: true });

    CritterSpecies.startPicker();
    (async () => {
        try { vrOK = !!(navigator.xr && await navigator.xr.isSessionSupported('immersive-vr')); } catch (_) {}
        $('solo-vr').hidden = !vrOK;
        if (view) show();
    })();
    if (params.get('room')) { $('join-code').value = params.get('room').toUpperCase().slice(0, 4); $('menu').classList.add('invited'); }
    if (params.get('tv')) setTimeout(() => makeRoom().join(params.get('tv'), 'TV', 'viewer'), 0);
    else if (DEMO) { practise(false); $('demo-tag').hidden = false; }
    else if (!params.get('room')) { try { if (savedRoom()) makeRoom().resume(logo()); } catch (_) {} }

    window.pantry = {
        get game() { return game; }, get view() { return view; }, get room() { return room; }, get table() { return table; },
        get me() { return me; }, stick, publish
    };
})();
