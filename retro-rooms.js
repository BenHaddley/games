// Shared TV room wiring for the single-screen arcade games. The games own all simulation and scores.
const RetroRooms = (() => {
    const LIMIT = 4;
    const AWAY_LIMIT = 15000;

    function connect(prefix, options) {
        const limit = Number.isInteger(options.limit) && options.limit > 0 ? options.limit : LIMIT;
        const seats = new Map();
        const viewerConns = new Set();
        const identity = clientId() || Math.random().toString(36).slice(2);
        let mode = '';
        let room = '';
        let link;
        let tvPeer;
        let joinAttempt = 0;
        let order = 0;
        let name = savedName().slice(0, 16);
        let latest = { phase: 'menu' };
        // Presence follows common.js: an open connection is only a start — the
        // seat must also have been heard from within PRESENCE_MS. A flat battery
        // therefore stops counting, exactly like the self-contained games.
        const PRESENCE_MS = 13000;
        const online = seat => seat.local || Boolean(seat.conn?.open
            && (!seat.seen || Date.now() - seat.seen < PRESENCE_MS));

        // When did this seat go away? A `close` event stamps it (below) — but a closed tab, a
        // locked iPhone and a flat battery send NO close: the channel just goes quiet (measured:
        // none across 75s). Left at that, a silent seat was neither played nor given up on, so
        // every game that waits on `awaySince` to forfeit a pilot waited for it for ever, and
        // the phones that had finished sat on "Rescue over. Waiting for the round to finish."
        // So a seat that is no longer online is stamped HERE, from the moment its presence
        // lapsed, and message arrival clears it again (the data handler below).
        const awaySince = seat => {
            if (online(seat)) return seat.awaySince;
            if (seat.awaySince == null) {
                const lapsed = seat.seen ? Math.max(0, Date.now() - (seat.seen + PRESENCE_MS)) : 0;
                seat.awaySince = performance.now() - lapsed;
            }
            return seat.awaySince;
        };

        const roster = () => [...seats.values()].sort((a, b) => a.slot - b.slot).map(seat => ({
            id: seat.id, name: seat.name, slot: seat.slot, logo: seat.logo || '', online: online(seat), awaySince: awaySince(seat)
        }));
        const captain = () => [...seats.values()].filter(online).sort((a, b) => a.order - b.order)[0]?.id || null;
        const trimName = value => (typeof value === 'string' ? value.trim().slice(0, 16) : '') || 'Pilot';

        // `options.holdMs` keeps a quiet seat that long (a locked phone is not a player who left).
        function prune() {
            if (!options.accepting()) return;
            for (const [id, seat] of seats) {
                if (!online(seat) && performance.now() - awaySince(seat) >= (options.holdMs || 0)) seats.delete(id);
            }
        }
        const freeSlot = () => Array.from({ length: limit }, (_, i) => i)
            .find(i => ![...seats.values()].some(player => player.slot === i));

        // A seat given up while its phone was only asleep: the connection is still open and
        // the phone still thinks it is in, so the first thing we hear puts it back.
        function restore(seat) {
            if (seats.has(seat.id) || seats.size >= limit || [...seats.values()].some(s => s.name === seat.name)) return false;
            if ([...seats.values()].some(s => s.slot === seat.slot)) seat.slot = freeSlot();
            seats.set(seat.id, seat);
            return true;
        }

        function publish(view, frameFor) {
            latest = view;
            // The game publishes its own test-facing globals (it knows its rows).
            for (const seat of seats.values()) {
                if (online(seat) && seat.conn) seat.conn.send({ type: 'view', view: { ...view, self: seat.id }, frame: frameFor?.(seat.id) ?? null });
            }
            for (const conn of viewerConns) {
                if (conn.open) conn.send({ type: 'view', view: { ...view, self: null } });
            }
        }

        function bind(conn) {
            let seat;
            let viewer = false;
            conn.on('data', msg => {
                if (!msg || typeof msg.type !== 'string') return;

                if (seat?.conn === conn) {
                    seat.seen = Date.now();
                    seat.awaySince = null;           // heard from again: no longer away
                    if (restore(seat)) options.onRoster();
                    if (msg.type === 'hb') return;   // presence-only; not a game input
                    options.onInput(seat.id, msg, seat.id === captain());
                    return;
                }
                if (viewer) {
                    // Viewers normally only receive; games that need a channel
                    // back (a clock-sync ping, for example) get it here.
                    options.onViewerInput?.(msg);
                    return;
                }
                if (msg.type === 'join_viewer') {
                    // A spectator TV displays every player's world but takes no seat,
                    // never counts toward the player limit, and may join or leave
                    // at any moment — even mid-round.
                    viewer = true;
                    viewerConns.add(conn);
                    conn.send({ type: 'view', view: { ...latest, self: null } });
                    conn.on('close', () => viewerConns.delete(conn));
                    return;
                }
                if (msg.type !== 'join' || typeof msg.id !== 'string' || !/^[a-z0-9]{3,24}$/i.test(msg.id)) return;
                prune();
                const sameDevice = seats.get(msg.id);
                const byName = sameDevice ? null
                    : [...seats.values()].find(s => !s.local && s.name === trimName(msg.name));
                if (byName) {
                    // The common.js rule: a name ALWAYS reclaims its seat, in the
                    // lobby and mid-game alike, so a reconnecting phone is the same
                    // row, never a ghost. (Two people called Ben share a seat - the
                    // documented family-party tradeoff.) An open, recently-heard
                    // connection is taken over, never rejected.
                    seats.delete(byName.id);
                    byName.id = msg.id;
                    byName.conn = conn;
                    byName.awaySince = null;
                    byName.seen = Date.now();
                    seats.set(msg.id, byName);
                    seat = byName;                   // or this phone would be shown the game and never heard
                    options.onRoster();
                    return;
                }
                const reserved = sameDevice;   // the id is this tab's own: a reload, even before the old link has gone quiet
                // a held seat never locks a newcomer out: the longest away makes room
                if (!reserved && options.accepting() && seats.size >= limit) {
                    const gone = [...seats.values()].filter(s => !online(s)).sort((a, b) => awaySince(a) - awaySince(b))[0];
                    if (gone) seats.delete(gone.id);
                }
                if (!reserved && (!options.accepting() || seats.size >= limit)) {
                    conn.send({ type: 'rejected', reason: options.accepting() ? `All ${limit} seats are taken.` : 'A round is in progress. Join after it ends.' });
                    return;
                }
                const slot = reserved?.slot ?? freeSlot();
                seat = { id: msg.id, name: reserved?.name || trimName(msg.name), logo: reserved?.logo || (msg.logo || ''), slot, order: reserved?.order ?? ++order, conn, awaySince: null, seen: Date.now() };
                seats.set(seat.id, seat);
                options.onRoster();
            });
            conn.on('close', () => {
                if (!seat || seat.conn !== conn) return;
                seat.conn = null;
                // keep the earlier stamp if the seat had already gone quiet before it closed
                if (seat.awaySince == null) seat.awaySince = performance.now();
                prune();
                options.onRoster();
            });
        }

        // The spectator TVs only: news the players' phones have no use for.
        function toViewers(frame) {
            for (const conn of viewerConns) if (conn.open) conn.send({ type: 'frame', frame });
        }

        // Open the room on this device. `play` chooses the host's role:
        //   false — the TV shape: this screen renders every board, holds no seat,
        //           and the first connected phone is the captain.
        //   true  — host & play: this device ALSO takes seat 0 as a player, its
        //           inputs are applied locally by the game, and any TV shows the
        //           worlds by watching the room (viewer).
        function open(play) {
            if (mode) return;
            if (typeof Peer !== 'function') {
                options.notice('TV rooms are unavailable. You can still play solo.');
                return;
            }
            mode = 'opening';
            room = makeRoomCode();
            // The test harness (and several games' joinURL patterns) read the room
            // code from a global, exactly like the self-contained games' `roomCode`.
            try { window.roomCode = room; } catch (_) {}
            if (play) { saveName(name); saveRole('phone'); } else saveRole('tv');
            options.notice('Opening room…');
            tvPeer = hostPeer(prefix + room, {
                onOpen() {
                    if (mode !== 'opening') return;
                    mode = play ? 'host' : 'tv';
                    if (play) seats.set(identity, { id: identity, name, logo, slot: 0, order: ++order, conn: null, awaySince: null, local: true });
                    options.notice('');
                    options.onRoster();
                },
                onConnection: bind,
                onFatalError() {
                    if (mode === 'opening') {
                        tvPeer.destroy();
                        mode = '';
                        options.notice('Could not open the room. Try again.');
                    } else options.notice('The room broker disconnected.');
                }
            });
        }

        function host() {
            if (mode) return;
            name = savedName().slice(0, 16);
            open(false);
        }

        function hostAndPlay(pilotName, pilotLogo = '') {
            if (mode) return;
            name = trimName(pilotName);
            logo = String(pilotLogo || '').slice(0, 8);
            open(true);
        }

        function reset(message) {
            if (typeof forgetRoom === 'function') forgetRoom();
            joinAttempt++;
            link = null;
            mode = '';
            options.onView({ phase: 'menu' });
            options.notice(message);
        }

        function join(code, pilotName, role = 'player', pilotLogo = '') {
            if (mode) return;
            room = code.trim().toUpperCase();
            if (typeof Peer !== 'function' || !/^[A-Z]{4}$/.test(room)) {
                options.notice(typeof Peer !== 'function' ? 'TV rooms are unavailable.' : 'Enter a four-letter room code.');
                return;
            }
            name = trimName(pilotName);
            logo = String(pilotLogo || '').slice(0, 8);
            if (role === 'viewer') {
                mode = 'viewer';
            } else {
                saveName(name);
                saveRole('player');
                mode = 'phone';
            }
            options.notice(role === 'viewer' ? 'Watching room ' + room + '…' : 'Joining room ' + room + '…');
            dial(++joinAttempt, false);
        }

        function dial(attempt, reconnecting) {
            joinPeer({
                hostFullId: prefix + room,
                attempts: reconnecting ? 6 : 3,
                delayMs: reconnecting ? 950 : 700,
                onReady(peer, id, conn, fail) {
                    if (attempt !== joinAttempt) {
                        conn.on('open', () => peer.destroy());
                        return;
                    }
                    link = conn;
                    let opened = false;
                    try {
                        window.hostConn = conn;
                        window.send = (c, m) => c.send(m);
                    } catch (_) {}
                    conn.on('open', () => {
                        opened = true;
                        conn.send({ type: mode === 'viewer' ? 'join_viewer' : 'join', id: identity, name, logo });
                        if (mode !== 'viewer') {
                            try { startHeartbeat(() => { if (link && link.open) link.send({ type: 'hb' }); }); } catch (_) {}
                        }
                    });
                    conn.on('error', fail);
                    conn.on('close', () => {
                        if (!opened || attempt !== joinAttempt || link !== conn) return;
                        link = null;
                        peer.destroy();
                        options.onLink?.(false);
                        options.notice('Reconnecting to room ' + room + '…');
                        setTimeout(() => { if (attempt === joinAttempt) dial(attempt, true); }, 600);
                    });
                    conn.on('data', msg => {
                        if (attempt !== joinAttempt || link !== conn) return;
                        if (msg?.type === 'rejected') {
                            reset(msg.reason);
                            peer.destroy();
                        } else if (msg?.type === 'view') {
                            // in: a refresh of this tab walks back here
                            if (typeof rememberRoom === 'function') rememberRoom(room, mode === 'viewer' ? 'viewer' : 'player');
                            options.notice('');
                            options.onView(msg.view);
                            if (msg.frame) options.onFrame?.(msg.frame);
                        } else if (msg?.type === 'frame') {
                            options.onFrame?.(msg.frame);
                        }
                    });
                },
                onGiveUp() {
                    if (attempt === joinAttempt) reset('Could not connect to room ' + room + '.');
                }
            });
        }

        // After a refresh: back into the room this tab was in, without typing anything.
        // A link to a different room wins. (A host cannot resume: its game died with the page.)
        function resume(pilotLogo = '') {
            if (mode || typeof savedRoom !== 'function') return false;
            const saved = savedRoom();
            if (!saved || (saved.role !== 'player' && saved.role !== 'viewer')) return false;
            const asked = new URLSearchParams(location.search).get('room');
            const who = savedName();
            if ((asked && asked.toUpperCase() !== saved.code) || (saved.role === 'player' && !who)) return false;
            const go = () => {
                if (typeof Peer !== 'function') setTimeout(go, 250);      // the library is still loading
                else join(saved.code, who || 'TV', saved.role, pilotLogo);
            };
            go();
            return true;
        }

        function qr(element) {
            const url = new URL(location.href);
            url.search = '';
            url.hash = '';
            url.searchParams.set('room', room);
            const svg = qrModulesSVG(url.href, '#fff', '#211633');
            element.innerHTML = svg;
            element.hidden = !svg;
            element.setAttribute('aria-label', 'Scan to join room ' + room);
        }

        return {
            get mode() { return mode; },
            get code() { return room; },
            get viewers() { return viewerConns.size; },
            get selfId() { return (mode === 'host' || mode === 'viewer') ? identity : null; },
            host, hostAndPlay, join, resume, roster, captain, publish, toViewers, prune, qr,
            send(msg) { if (link?.open) link.send(msg); }
        };
    }

    function makeBoards(container, width, height, titleFor) {
        const boards = new Map();
        let order = '';
        return function render(pilots, label, draw) {
            const next = JSON.stringify(pilots.map(p => [p.id, p.slot, p.name]));
            if (next !== order) {
                const elements = pilots.map((pilot, i) => {
                    const id = pilot.id;
                    const card = document.createElement('article');
                    card.className = 'arcade-board';
                    card.dataset.color = pilot.slot ?? i;
                    const title = document.createElement('p');
                    const status = document.createElement('span');
                    const name = document.createElement('strong');
                    name.textContent = titleFor ? titleFor(pilot) : (pilot.slot + 1) + 'P ' + pilot.name;
                    title.append(name, status);
                    const canvas = document.createElement('canvas');
                    canvas.width = width;
                    canvas.height = height;
                    canvas.setAttribute('aria-label', pilot.name + '’s playfield');
                    card.append(title, canvas);
                    boards.set(id, { status, ctx: canvas.getContext('2d') });
                    return card;
                });
                for (const key of boards.keys()) if (!pilots.some(p => p.id === key)) boards.delete(key);
                container.replaceChildren(...elements);
                container.dataset.count = pilots.length;
                order = next;
            }
            for (const pilot of pilots) {
                const board = boards.get(pilot.id);
                const value = label(pilot);
                if (board.status.textContent !== value) board.status.textContent = value;
                draw(board.ctx, pilot.game);
            }
        };
    }

    function scorecard(container, rows, label, ranked = true) {
        container.replaceChildren(...rows.map((row, i) => {
            const item = document.createElement('li');
            item.dataset.color = row.slot;
            const rank = document.createElement('strong');
            rank.textContent = ranked ? (i + 1) + '. ' + row.name : row.name;
            const score = document.createElement('span');
            score.textContent = label(row);
            item.append(rank, score);
            return item;
        }));
    }

    return { connect, makeBoards, scorecard, AWAY_LIMIT };
})();
