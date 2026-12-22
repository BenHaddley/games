// Cinderhall Slayer: the multiplayer rules. Pure, like cinderhall-play.js.
//
// Everyone hunts everyone in one arena. First to KILL_LIMIT kills, or most when the clock runs out.
// The HOST owns the match (this object). Each player's device sends where its head and hands are,
// and says what its pistols hit, because a shot has to land where the shooter SAW the target;
// the host checks the claim (cooldown, alive, not through a wall) before it counts.
const Slayer = (() => {
    const C = Cinderhall;
    const KILL_LIMIT = 10, MATCH_SECS = 300, RESPAWN = 3, SPAWN_INV = 2, COUNTDOWN = 3, OVER_SECS = 12;
    const BODY = 10, HEAD = 25, MAX_HP = 100, MIN_GAP = .12, MAX_PLAYERS = 6;
    const COLORS = ['#ff5a3c', '#38d6ff', '#b86bff', '#7dff6a', '#ffd23c', '#ff6bd0'];
    const BOT_NAMES = ['Ember', 'Ash', 'Soot', 'Cinder', 'Smoke'];

    const round = (v, k = 100) => Math.round(v * k) / k;
    const fin = a => Array.isArray(a) && a.every(Number.isFinite);

    function newMatch(seed = 1) {
        const world = C.generate(seed, 'arena'), T = C.TILE;
        const spawnPoints = [];
        world.rooms.forEach(r => {
            spawnPoints.push({ x: C.centre(r.cx), z: C.centre(r.cz) }, { x: (r.x + .5) * T, z: (r.z + .5) * T }, { x: (r.x + r.w - .5) * T, z: (r.z + r.h - .5) * T });
        });
        const pickups = [];
        let id = 1;
        world.rooms.forEach((r, i) => {
            if (i % 2 === 1) pickups.push({ id: id++, type: 'health', x: C.centre(r.cx) + T * .8, z: C.centre(r.cz), at: 0, wait: 14 });
            if (i % 3 === 2) pickups.push({ id: id++, type: 'ember', x: C.centre(r.cx), z: C.centre(r.cz) - T * .8, at: 0, wait: 28 });
        });
        return { seed, world, spawnPoints, pickups, phase: 'lobby', clock: 0, count: 0, timeLeft: MATCH_SECS, limit: KILL_LIMIT, players: new Map(),
            events: [], seq: 0, rand: C.rng(seed + 99), winners: [], overAt: 0, bots: 0, botSkill: .5 };
    }

    function emit(m, ev) { ev.seq = ++m.seq; m.events.push(ev); if (m.events.length > 80) m.events.shift(); return ev; }

    function addPlayer(m, id, name, bot) {
        if (m.players.has(id)) return m.players.get(id);
        if (m.players.size >= MAX_PLAYERS) return null;
        const used = new Set([...m.players.values()].map(p => p.color));
        const color = [0, 1, 2, 3, 4, 5].find(i => !used.has(i));
        const p = { id, name: String(name || 'Slayer').slice(0, 16), color, bot: !!bot, hp: MAX_HP, score: 0, deaths: 0, alive: true, inv: 0, boost: 0, respawnAt: 0,
            spawns: 0, spawn: { x: 0, z: 0, yaw: 0 }, pose: { head: [0, 1.6, 0], hq: [0, 0, 0, 1], l: null, r: null }, shot: { left: -9, right: -9 }, ai: {} };
        m.players.set(id, p);
        respawn(m, p);
        emit(m, { type: 'join', id, name: p.name });
        return p;
    }

    function removePlayer(m, id) {
        const p = m.players.get(id);
        if (!p) return;
        m.players.delete(id);
        emit(m, { type: 'leave', id, name: p.name });
        if (m.phase !== 'lobby' && humans(m).length < 1) toLobby(m);
    }

    const humans = m => [...m.players.values()].filter(p => !p.bot);

    // the spawn point farthest from everybody else, out of a handful tried
    function respawn(m, p) {
        const others = [...m.players.values()].filter(o => o !== p && o.alive);
        let best = null, bestScore = -1;
        for (let k = 0; k < 8; k++) {
            const s = m.spawnPoints[m.rand() * m.spawnPoints.length | 0];
            let score = others.length ? 1e9 : 1;
            for (const o of others) score = Math.min(score, Math.hypot(o.pose.head[0] - s.x, o.pose.head[2] - s.z) + (C.clearBetween(m.world, s.x, s.z, o.pose.head[0], o.pose.head[2]) ? 0 : 12));
            if (score > bestScore) { bestScore = score; best = s; }
        }
        const mid = m.world.rooms[m.world.rooms.length >> 1];
        const dx = C.centre(mid.cx) - best.x, dz = C.centre(mid.cz) - best.z;
        p.spawn = { x: round(best.x), z: round(best.z), yaw: round(Math.atan2(-dx, -dz)) };
        p.pose = { head: [best.x, 1.6, best.z], hq: [0, 0, 0, 1], l: null, r: null };
        p.hp = MAX_HP; p.alive = true; p.inv = SPAWN_INV; p.boost = 0; p.spawns++;
        emit(m, { type: 'spawn', id: p.id });
    }

    function setBots(m, n) {
        n = Math.max(0, Math.min(MAX_PLAYERS - 1, n | 0));
        m.bots = n;
        const bots = [...m.players.values()].filter(p => p.bot);
        for (const b of bots.slice(n)) m.players.delete(b.id);
        for (let k = bots.length; k < n; k++) if (!addPlayer(m, 'bot' + (k + 1), BOT_NAMES[k], true)) break;
    }

    function start(m) {
        if (m.phase !== 'lobby' || m.players.size < 2) return false;
        for (const p of m.players.values()) { p.score = 0; p.deaths = 0; respawn(m, p); p.inv = COUNTDOWN + SPAWN_INV; }
        for (const k of m.pickups) k.at = 0;
        m.phase = 'countdown'; m.count = COUNTDOWN; m.timeLeft = MATCH_SECS; m.winners = [];
        emit(m, { type: 'phase', phase: 'countdown' });
        return true;
    }

    function toLobby(m) { m.phase = 'lobby'; m.count = 0; emit(m, { type: 'phase', phase: 'lobby' }); }

    function finish(m) {
        const top = Math.max(...[...m.players.values()].map(p => p.score));
        m.winners = [...m.players.values()].filter(p => p.score === top && top > 0).map(p => p.id);
        m.phase = 'over'; m.overAt = m.clock;
        emit(m, { type: 'phase', phase: 'over', winners: m.winners });
    }

    function setPose(m, id, pose) {
        const p = m.players.get(id);
        if (!p || p.bot || !pose || !fin(pose.head) || pose.head.length !== 3) return;
        const lim = m.world.n * C.TILE;
        const hq = fin(pose.hq) && pose.hq.length === 4 ? pose.hq : p.pose.hq;
        const hand = h => (fin(h) && h.length === 7 ? h.map(v => round(v)) : null);
        p.pose = { head: [Math.max(0, Math.min(lim, pose.head[0])), Math.max(0, Math.min(3.2, pose.head[1])), Math.max(0, Math.min(lim, pose.head[2]))], hq, l: hand(pose.l), r: hand(pose.r) };
    }

    // ── hitting people ────────────────────────────────────────────────────────
    // a body is three spheres under the head (the head itself being the weak spot)
    function bodyOf(p) {
        const [x, y, z] = p.pose.head;
        return [{ y, r: .2, head: true }, { y: y - .45, r: .27 }, { y: Math.max(.35, y - .95), r: .24 }].map(s => ({ ...s, x, z }));
    }
    function rayPlayers(players, o, d, max, skip) {
        let best = null;
        for (const p of players) {
            if (!p.alive || p.id === skip) continue;
            for (const s of bodyOf(p)) {
                const t = C.raySphere(o[0], o[1], o[2], d[0], d[1], d[2], s.x, s.y, s.z, s.r);
                if (t >= 0 && t < max && (!best || t < best.t)) best = { id: p.id, head: !!s.head, t };
            }
        }
        return best;
    }
    // how far a shot flies before a wall, the floor or the ceiling
    function reach(world, o, d, max) {
        const flat = Math.hypot(d[0], d[2]);
        let t = max;
        if (flat > 1e-6) t = Math.min(t, C.wallDistance(world, o[0], o[2], d[0] / flat, d[2] / flat, max * flat) / flat);
        if (d[1] < -1e-6) t = Math.min(t, -o[1] / d[1]);
        if (d[1] > 1e-6) t = Math.min(t, (C.WALL_H - o[1]) / d[1]);
        return Math.max(0, t);
    }

    function hurt(m, by, v, head) {
        if (!v.alive || v.inv > 0 || by === v) return false;
        const dmg = (head ? HEAD : BODY) * (by.boost > 0 ? 2 : 1);
        v.hp = Math.max(0, v.hp - dmg);
        emit(m, { type: 'hit', id: v.id, by: by.id, head: !!head, dmg });
        if (v.hp > 0) return true;
        v.alive = false; v.deaths++; v.respawnAt = m.clock + RESPAWN;
        by.score++;
        emit(m, { type: 'kill', killer: by.id, victim: v.id, kn: by.name, vn: v.name, head: !!head });
        if (by.score >= m.limit) finish(m);
        return true;
    }

    // a player says: I fired this pistol from o towards `to`, and it hit {id, head}
    function claim(m, id, c) {
        const p = m.players.get(id);
        if (!p || !p.alive || m.phase !== 'play' || !c || !fin(c.o) || !fin(c.to) || c.o.length !== 3 || c.to.length !== 3) return false;
        const hand = c.hand === 'left' ? 'left' : 'right';
        if (m.clock - p.shot[hand] < MIN_GAP) return false;
        p.shot[hand] = m.clock;
        const o = c.o.map(v => round(v)), to = c.to.map(v => round(v));
        emit(m, { type: 'shot', id, hand, o, to });
        const v = c.hit && m.players.get(c.hit.id);
        if (!v || v === p || !v.alive) return true;
        const head = p.pose.head, vh = v.pose.head;
        if (Math.hypot(o[0] - vh[0], o[2] - vh[2]) > C.RANGE) return true;
        // not through a wall: clear from the muzzle or from the shooter's eyes
        if (!C.clearBetween(m.world, o[0], o[2], vh[0], vh[2]) && !C.clearBetween(m.world, head[0], head[2], vh[0], vh[2])) return true;
        hurt(m, p, v, !!c.hit.head);
        return true;
    }

    // ── bots ──────────────────────────────────────────────────────────────────
    function botThink(m, b, dt) {
        const ai = b.ai, p = b.pose.head, dtn = dt;
        ai.t = (ai.t || 0) + dtn;
        let tgt = null, best = 1e9;
        for (const o of m.players.values()) {
            if (o === b || !o.alive) continue;
            const d = Math.hypot(o.pose.head[0] - p[0], o.pose.head[2] - p[2]);
            if (d < best) { best = d; tgt = o; }
        }
        if (!tgt) return;
        const tx = tgt.pose.head[0], tz = tgt.pose.head[2];
        const los = C.clearBetween(m.world, p[0], p[2], tx, tz);
        if (!ai.field || ai.tid !== tgt.id || ai.t - ai.fieldAt > .6) { ai.field = C.field(m.world, tx, tz); ai.fieldAt = ai.t; ai.tid = tgt.id; }
        let mx = 0, mz = 0;
        if (los && best < 10) {
            const s = Math.sin(ai.t * 1.1 + b.color) > 0 ? 1 : -1;
            mx = -(tz - p[2]) * s; mz = (tx - p[0]) * s;
            if (best > 7) { mx += (tx - p[0]) * .6; mz += (tz - p[2]) * .6; } else if (best < 3.5) { mx -= (tx - p[0]) * 1.2; mz -= (tz - p[2]) * 1.2; }
        } else {
            const n = m.world.n, ttx = C.tileOf(p[0]), ttz = C.tileOf(p[2]);
            let low = ai.field[ttz * n + ttx], pick = null;
            for (let az = -1; az <= 1; az++) for (let ax = -1; ax <= 1; ax++) {
                if ((!ax && !az) || C.solid(m.world, ttx + ax, ttz + az) || (ax && az && (C.solid(m.world, ttx + ax, ttz) || C.solid(m.world, ttx, ttz + az)))) continue;
                const d = ai.field[(ttz + az) * n + ttx + ax];
                if (d >= 0 && d < low) { low = d; pick = { x: C.centre(ttx + ax), z: C.centre(ttz + az) }; }
            }
            if (pick) { mx = pick.x - p[0]; mz = pick.z - p[2]; } else { mx = tx - p[0]; mz = tz - p[2]; }
        }
        const mm = Math.hypot(mx, mz) || 1;
        const to = C.slide(m.world, p[0], p[2], mx / mm * 2.6 * dt, mz / mm * 2.6 * dt, .3);
        const yaw = Math.atan2(-(tx - p[0]), -(tz - p[2]));
        b.pose.head = [to.x, 1.6, to.z];
        b.pose.hq = [0, round(Math.sin(yaw / 2), 1000), 0, round(Math.cos(yaw / 2), 1000)];
        ai.seen = los && best < 30 ? (ai.seen || 0) + dt : 0;
        if (ai.seen > .45) {
            for (const hand of ['left', 'right']) {
                if (m.clock - b.shot[hand] < .3) continue;
                b.shot[hand] = m.clock;
                const miss = (1 - m.botSkill) * .9 * (best / 10 + .3);
                const spot = m.rand() < .2 ? 1.6 : 1.15;
                const o = [to.x, 1.4, to.z], d = [tx - to.x + (m.rand() - .5) * miss * 2, spot - 1.4 + (m.rand() - .5) * miss, tz - to.z + (m.rand() - .5) * miss * 2];
                const dm = Math.hypot(d[0], d[1], d[2]) || 1; d[0] /= dm; d[1] /= dm; d[2] /= dm;
                const wall = reach(m.world, o, d, C.RANGE), hit = rayPlayers(m.players.values(), o, d, wall, b.id);
                const t = hit ? hit.t : wall;
                emit(m, { type: 'shot', id: b.id, hand, o: o.map(v => round(v)), to: [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t].map(v => round(v)) });
                if (hit) hurt(m, b, m.players.get(hit.id), hit.head);
            }
        }
    }

    // ── time ──────────────────────────────────────────────────────────────────
    function step(m, dt) {
        m.clock += dt;
        if (m.phase === 'countdown') {
            m.count -= dt;
            if (m.count <= 0) { m.phase = 'play'; m.count = 0; emit(m, { type: 'phase', phase: 'play' }); }
        } else if (m.phase === 'play') {
            m.timeLeft -= dt;
            if (m.timeLeft <= 0) { m.timeLeft = 0; finish(m); }
        } else if (m.phase === 'over' && m.clock - m.overAt > OVER_SECS) toLobby(m);
        for (const p of m.players.values()) {
            p.inv = Math.max(0, p.inv - dt); p.boost = Math.max(0, p.boost - dt);
            if (!p.alive && m.phase !== 'over' && m.clock >= p.respawnAt) respawn(m, p);
            if (p.bot && p.alive && m.phase === 'play') botThink(m, p, dt);
        }
        if (m.phase === 'play' || m.phase === 'lobby') {
            for (const k of m.pickups) {
                if (m.clock < k.at) continue;
                for (const p of m.players.values()) {
                    if (!p.alive || Math.hypot(k.x - p.pose.head[0], k.z - p.pose.head[2]) > .9) continue;
                    if (k.type === 'health' && p.hp >= MAX_HP) continue;
                    if (k.type === 'health') p.hp = Math.min(MAX_HP, p.hp + 40); else p.boost = 12;
                    k.at = m.clock + k.wait;
                    emit(m, { type: 'pickup', id: p.id, what: k.type, pid: k.id });
                    break;
                }
            }
        }
    }

    // ── what crosses the wire ─────────────────────────────────────────────────
    const pq = q => (q || []).map(v => round(v));
    function view(m, since = 0) {
        return {
            game: 'slayer', seed: m.seed, phase: m.phase, count: Math.ceil(m.count), timeLeft: Math.ceil(m.timeLeft), limit: m.limit, bots: m.bots,
            clock: round(m.clock), seq: m.seq, winners: m.winners,
            players: [...m.players.values()].map(p => ({
                id: p.id, name: p.name, color: p.color, bot: p.bot, hp: p.hp, score: p.score, deaths: p.deaths, alive: p.alive, inv: round(p.inv, 10), boost: round(p.boost, 10),
                spawns: p.spawns, spawn: p.spawn, h: p.pose.head.map(v => round(v)), q: pq(p.pose.hq), l: p.pose.l, r: p.pose.r
            })),
            pickups: m.pickups.map(k => ({ id: k.id, type: k.type, x: round(k.x), z: round(k.z), up: m.clock >= k.at })),
            events: m.events.filter(e => e.seq > since)
        };
    }

    return { KILL_LIMIT, MATCH_SECS, RESPAWN, SPAWN_INV, COUNTDOWN, BODY, HEAD, MAX_HP, MIN_GAP, MAX_PLAYERS, COLORS, newMatch, addPlayer, removePlayer, setBots, start, setPose, claim, rayPlayers, reach, bodyOf, step, view, respawn, hurt, humans };
})();
if (typeof module !== 'undefined') module.exports = Slayer;
