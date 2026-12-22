// Cinderhall: the rules. Pure: no DOM, no Three.js, no clock. The page (cinderhall.js) draws it
// and feeds it a head position; a unit test and a bot play it with neither.
//
// Units are metres. A grid of 3 m tiles (solid or open); y is up; a head is ~1.6 m.
// The player is the HEAD's position (x, y, z): in VR the headset says where that is, and
// walking only moves the rig. Everything the creatures do is aimed at that head.
const Cinderhall = (() => {
    const TILE = 3, WALL_H = 3.2, EYE = 1.6;
    const FIRE_CD = .2, RANGE = 40, MAX_HP = 100, INVULN = .6;

    // Seeded random numbers (mulberry32).
    function rng(seed) {
        let a = seed >>> 0;
        return () => {
            a = (a + 0x6D2B79F5) >>> 0;
            let t = a;
            t = Math.imul(t ^ t >>> 15, t | 1);
            t ^= t + Math.imul(t ^ t >>> 7, t | 61);
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
    }

    // ── what lives in the hall ────────────────────────────────────────────────
    // `hit` is what a pistol can hit: spheres up the body (y is height above the floor).
    // The `head` sphere takes double damage.
    const DEFS = {
        cinderling: { kind: 'melee', hp: 3, r: .38, speed: 3.0, sight: 18, dmg: 12, reach: 1.1, cd: .9, score: 100,
            hit: [{ y: .45, r: .38 }, { y: 1.0, r: .38 }, { y: 1.5, r: .25, head: true }] },
        spitter: { kind: 'caster', hp: 4, r: .35, speed: 1.8, sight: 20, dmg: 14, cd: 1.9, ball: 7, score: 150, fly: 1.3,
            hit: [{ y: 1.3, r: .42, head: true }] },
        brute: { kind: 'charger', hp: 14, r: .6, speed: 2.0, sight: 18, dmg: 25, reach: 1.6, cd: 1.3, score: 350,
            hit: [{ y: .7, r: .55 }, { y: 1.4, r: .6 }, { y: 2.0, r: .3, head: true }] },
        king: { kind: 'boss', hp: 120, r: 1.1, speed: 1.3, sight: 40, dmg: 14, cd: 3.2, ball: 7, score: 2000,
            hit: [{ y: .9, r: 1.0 }, { y: 2.0, r: 1.1 }, { y: 3.0, r: .5, head: true }] }
    };

    const LEVELS = [
        { name: 'The Cellars', size: 30, rooms: 5, cinderling: 10, spitter: 3, brute: 0, boss: false, health: 3, ember: 1 },
        { name: 'The Foundry', size: 36, rooms: 7, cinderling: 14, spitter: 7, brute: 3, boss: false, health: 3, ember: 2 },
        { name: 'The Furnace', size: 30, rooms: 5, cinderling: 8, spitter: 4, brute: 3, boss: true, health: 3, ember: 2 }
    ];

    // Slayer's hall: more rooms, more loops, nothing living in it.
    const ARENA = { name: 'The Arena', size: 32, rooms: 6, cinderling: 0, spitter: 0, brute: 0, boss: false, arena: true, health: 0, ember: 0 };

    // ── the hall: a seeded dungeon of rooms and one-tile corridors ───────────
    const solid = (w, tx, tz) => tx < 0 || tz < 0 || tx >= w.n || tz >= w.n || w.tiles[tz * w.n + tx] === 1;
    const tileOf = v => Math.floor(v / TILE);
    const centre = t => (t + .5) * TILE;

    // distance in tiles from (x, z) to every open tile (-1 = wall or unreachable)
    function field(world, x, z) {
        const n = world.n, d = new Int16Array(n * n).fill(-1);
        const sx = tileOf(x), sz = tileOf(z);
        if (solid(world, sx, sz)) return d;
        const q = [sz * n + sx];
        d[q[0]] = 0;
        for (let i = 0; i < q.length; i++) {
            const c = q[i], cx = c % n, cz = (c - cx) / n;
            for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const nx = cx + ax, nz = cz + az;
                if (solid(world, nx, nz) || d[nz * n + nx] >= 0) continue;
                d[nz * n + nx] = d[c] + 1;
                q.push(nz * n + nx);
            }
        }
        return d;
    }

    function generate(seed, level, attempt = 0) {
        const arena = level === 'arena';
        const cfg = arena ? ARENA : LEVELS[Math.min(level, LEVELS.length) - 1];
        if (arena) level = 9;
        const r = rng(seed * 9973 + level * 131 + attempt * 7919);
        const n = cfg.size, tiles = new Uint8Array(n * n).fill(1);
        const rooms = [];
        const carve = (x0, z0, w, h) => { for (let z = z0; z < z0 + h; z++) for (let x = x0; x < x0 + w; x++) tiles[z * n + x] = 0; };
        for (let tries = 0; tries < 500 && rooms.length < cfg.rooms; tries++) {
            const w = 4 + (r() * 4 | 0), h = 4 + (r() * 4 | 0);
            const x = 1 + (r() * (n - w - 2) | 0), z = 1 + (r() * (n - h - 2) | 0);
            if (rooms.some(o => x < o.x + o.w + 2 && x + w + 2 > o.x && z < o.z + o.h + 2 && z + h + 2 > o.z)) continue;
            rooms.push({ x, z, w, h, cx: x + (w >> 1), cz: z + (h >> 1) });
            carve(x, z, w, h);
        }
        if (rooms.length < 3) return generate(seed, level, attempt + 1);
        rooms.sort((a, b) => a.cx - b.cx);
        const link = (a, b) => {
            const xFirst = r() < .5;
            const hor = (z, x0, x1) => { for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) tiles[z * n + x] = 0; };
            const ver = (x, z0, z1) => { for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) tiles[z * n + x] = 0; };
            if (xFirst) { hor(a.cz, a.cx, b.cx); ver(b.cx, a.cz, b.cz); } else { ver(a.cx, a.cz, b.cz); hor(b.cz, a.cx, b.cx); }
        };
        for (let i = 1; i < rooms.length; i++) link(rooms[i - 1], rooms[i]);
        for (let k = 0; k < (arena ? 4 : 1 + level); k++) { const a = rooms[r() * rooms.length | 0], b = rooms[r() * rooms.length | 0]; if (a !== b) link(a, b); }

        const world = { n, tiles, rooms, level, cfg, torches: [], spawns: [], pickups: [] };
        const start = rooms[0];
        const fromStart = field(world, centre(start.cx), centre(start.cz));
        const dist = room => fromStart[room.cz * n + room.cx];
        const exit = rooms.filter(o => o !== start).sort((a, b) => dist(b) - dist(a))[0];
        const fromExit = field(world, centre(exit.cx), centre(exit.cz));
        const keyRoom = rooms.filter(o => o !== start && o !== exit)
            .sort((a, b) => Math.min(dist(b), fromExit[b.cz * n + b.cx]) - Math.min(dist(a), fromExit[a.cz * n + a.cx]))[0] || exit;
        Object.assign(world, { startRoom: start, exitRoom: exit, keyRoom });
        world.start = { x: centre(start.cx), z: centre(start.cz) };
        world.exit = { x: centre(exit.cx), z: centre(exit.cz) };

        // torches on the walls of every room
        rooms.forEach(room => {
            const spots = [];
            for (let x = room.x; x < room.x + room.w; x++) {
                spots.push({ tx: x, tz: room.z - 1, nx: 0, nz: 1 }, { tx: x, tz: room.z + room.h, nx: 0, nz: -1 });
            }
            for (let z = room.z; z < room.z + room.h; z++) {
                spots.push({ tx: room.x - 1, tz: z, nx: 1, nz: 0 }, { tx: room.x + room.w, tz: z, nx: -1, nz: 0 });
            }
            for (let k = 0; k < (arena ? 4 : 3 + level) && spots.length; k++) {
                const s = spots.splice(r() * spots.length | 0, 1)[0];
                if (!solid(world, s.tx, s.tz)) continue;
                const fx = s.nx ? (s.nx > 0 ? (s.tx + 1) * TILE + .06 : s.tx * TILE - .06) : centre(s.tx);
                const fz = s.nz ? (s.nz > 0 ? (s.tz + 1) * TILE + .06 : s.tz * TILE - .06) : centre(s.tz);
                world.torches.push({ x: fx, y: 1.9, z: fz, nx: s.nx, nz: s.nz });
            }
        });

        // creatures: spread over every room but the first, crowding the key room
        const where = room => ({ x: (room.x + .8 + r() * (room.w - 1.6)) * TILE, z: (room.z + .8 + r() * (room.h - 1.6)) * TILE });
        const others = rooms.filter(o => o !== start);
        let turn = 0;
        for (const type of ['cinderling', 'spitter', 'brute']) {
            for (let k = 0; k < cfg[type]; k++) world.spawns.push({ type, ...where(others[turn++ % others.length]) });
        }
        if (!cfg.boss && !arena) for (let k = 0; k < 2; k++) world.spawns.push({ type: 'cinderling', ...where(keyRoom) });
        if (cfg.boss) world.spawns.push({ type: 'king', x: world.exit.x, z: world.exit.z });

        // things to pick up
        if (!cfg.boss && !arena) world.pickups.push({ type: 'key', x: centre(keyRoom.cx), z: centre(keyRoom.cz) });
        for (let k = 0; k < cfg.health; k++) world.pickups.push({ type: 'health', ...where(others[(k * 2 + 1) % others.length]) });
        for (let k = 0; k < cfg.ember; k++) world.pickups.push({ type: 'ember', ...where(others[(k * 3 + 2) % others.length]) });
        return world;
    }

    // ── rays and circles on the grid ──────────────────────────────────────────
    // how far along (dx, dz) (a unit vector in the floor plane) before the first wall, up to `max`
    function wallDistance(world, ox, oz, dx, dz, max) {
        let tx = tileOf(ox), tz = tileOf(oz);
        if (solid(world, tx, tz)) return 0;
        const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
        const dX = dx === 0 ? Infinity : Math.abs(TILE / dx), dZ = dz === 0 ? Infinity : Math.abs(TILE / dz);
        let nx = dx === 0 ? Infinity : ((dx > 0 ? (tx + 1) * TILE - ox : ox - tx * TILE) / Math.abs(dx));
        let nz = dz === 0 ? Infinity : ((dz > 0 ? (tz + 1) * TILE - oz : oz - tz * TILE) / Math.abs(dz));
        for (let i = 0; i < 400; i++) {
            if (nx < nz) { if (nx > max) return max; tx += sx; if (solid(world, tx, tz)) return nx; nx += dX; }
            else { if (nz > max) return max; tz += sz; if (solid(world, tx, tz)) return nz; nz += dZ; }
        }
        return max;
    }

    function clearBetween(world, ax, az, bx, bz) {
        const d = Math.hypot(bx - ax, bz - az);
        if (d < 1e-6) return true;
        return wallDistance(world, ax, az, (bx - ax) / d, (bz - az) / d, d) >= d - 1e-6;
    }

    // does a circle at (x, z) overlap a wall?
    function blocked(world, x, z, r) {
        for (let tz = tileOf(z - r); tz <= tileOf(z + r); tz++) {
            for (let tx = tileOf(x - r); tx <= tileOf(x + r); tx++) {
                if (!solid(world, tx, tz)) continue;
                const nx = Math.max(tx * TILE, Math.min(x, (tx + 1) * TILE)), nz = Math.max(tz * TILE, Math.min(z, (tz + 1) * TILE));
                if ((x - nx) ** 2 + (z - nz) ** 2 < r * r) return true;
            }
        }
        return false;
    }

    // slide a circle by (dx, dz), one axis at a time; returns where it ended up
    function slide(world, x, z, dx, dz, r) {
        if (!blocked(world, x + dx, z, r)) x += dx;
        if (!blocked(world, x, z + dz, r)) z += dz;
        return { x, z };
    }

    function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
        const lx = cx - ox, ly = cy - oy, lz = cz - oz;
        const t = lx * dx + ly * dy + lz * dz;
        if (t < 0) return -1;
        const d2 = lx * lx + ly * ly + lz * lz - t * t;
        if (d2 > r * r) return -1;
        return t - Math.sqrt(r * r - d2);
    }

    // what a bullet from (o) along (d) hits first: wall, floor, ceiling or a creature
    function rayHit(game, ox, oy, oz, dx, dy, dz, max = RANGE) {
        const world = game.world, flat = Math.hypot(dx, dz);
        let t = max, kind = 'none', enemy = null, head = false;
        if (flat > 1e-6) { const w = wallDistance(world, ox, oz, dx / flat, dz / flat, max * flat) / flat; if (w < t) { t = w; kind = 'wall'; } }
        if (dy < -1e-6) { const f = -oy / dy; if (f < t) { t = f; kind = 'wall'; } }
        if (dy > 1e-6) { const c = (WALL_H - oy) / dy; if (c < t) { t = c; kind = 'wall'; } }
        for (const e of game.enemies) {
            if (e.dead) continue;
            for (const s of e.def.hit) {
                const h = raySphere(ox, oy, oz, dx, dy, dz, e.x, s.y + (e.def.fly ? 0 : 0), e.z, s.r);
                if (h >= 0 && h < t) { t = h; kind = 'enemy'; enemy = e; head = !!s.head; }
            }
        }
        return { kind, t, enemy, head, point: [ox + dx * t, oy + dy * t, oz + dz * t] };
    }

    // ── a game ────────────────────────────────────────────────────────────────
    function newGame(seed = 1) {
        const game = { seed, level: 1, score: 0, deaths: 0, phase: 'ready', events: [], stats: { kills: 0, shots: 0, hits: 0, heads: 0 }, nextId: 1 };
        startLevel(game, 1);
        return game;
    }

    function addEnemy(game, type, x, z, awake) {
        const def = DEFS[type];
        const e = { id: game.nextId++, type, def, hp: def.hp, x, z, face: 0, state: awake ? 'hunt' : 'idle', cd: .6 + game.rand() * .8,
            hurt: 0, t: game.rand() * 6, dead: false, deadFor: 0, swing: 0, wind: 0, charge: 0, chargeCd: 2 + game.rand() * 3, sumCd: 8, strafe: game.rand() < .5 ? 1 : -1 };
        game.enemies.push(e);
        return e;
    }

    function startLevel(game, level, keepHp) {
        game.level = level;
        game.rand = rng(game.seed * 31 + level * 977 + game.deaths * 13);
        game.world = generate(game.seed, level);
        const w = game.world;
        game.enemies = [];
        w.spawns.forEach(s => addEnemy(game, s.type, s.x, s.z, false));
        game.pickups = w.pickups.map(p => ({ ...p, id: game.nextId++, taken: false }));
        game.balls = [];
        game.player = { x: w.start.x, y: EYE, z: w.start.z, hp: keepHp || MAX_HP, inv: 0, key: false, boost: 0, alive: true };
        game.hands = { left: { cd: 0 }, right: { cd: 0 } };
        game.time = 0; game.flowAge = 9; game.flow = null; game.ambushed = false;
        game.levelKills = 0;
        game.phase = 'ready';
    }

    function begin(game) { if (game.phase === 'ready') { game.phase = 'play'; game.events.push({ type: 'begin', level: game.level }); } }
    function nextLevel(game) {
        if (game.level >= LEVELS.length) { game.phase = 'won'; return; }
        startLevel(game, game.level + 1, Math.min(MAX_HP, game.player.hp + 20));
    }
    function retry(game) { game.deaths++; game.score = Math.floor(game.score * .75); startLevel(game, game.level); }

    function hurtPlayer(game, dmg) {
        const p = game.player;
        if (!p.alive || p.inv > 0) return;
        p.hp = Math.max(0, p.hp - dmg);
        p.inv = INVULN;
        game.events.push({ type: 'hurt', dmg, hp: p.hp });
        if (p.hp <= 0) { p.alive = false; game.phase = 'dead'; game.events.push({ type: 'dead' }); }
    }

    function wake(game, e, quiet) {
        if (e.state !== 'idle') return;
        e.state = 'hunt';
        if (!quiet) game.events.push({ type: 'wake', e });
        for (const o of game.enemies) {
            if (o.state === 'idle' && !o.dead && Math.hypot(o.x - e.x, o.z - e.z) < 9) wake(game, o, true);
        }
    }

    function damage(game, e, dmg, head) {
        e.hp -= dmg; e.hurt = .12;
        game.stats.hits++; if (head) game.stats.heads++;
        wake(game, e);
        game.events.push({ type: 'hit', e, head, dmg });
        if (e.hp > 0) return;
        e.dead = true; e.deadFor = 0;
        game.stats.kills++; game.levelKills++;
        game.score += e.def.score + (head ? 25 : 0);
        game.events.push({ type: 'kill', e, head });
        if (e.type === 'king') {
            game.score += 1500;
            game.phase = 'cleared';
            game.events.push({ type: 'clear', won: true });
        } else if (game.rand() < .14) {
            game.pickups.push({ type: 'health', x: e.x, z: e.z, id: game.nextId++, taken: false });
        }
    }

    // pull the trigger: a hand, a muzzle position and a direction (needn't be a unit vector)
    function fire(game, hand, ox, oy, oz, dx, dy, dz) {
        if (game.phase !== 'play') return null;
        const h = game.hands[hand];
        if (!h || h.cd > 0) return null;
        h.cd = FIRE_CD;
        const m = Math.hypot(dx, dy, dz) || 1;
        dx /= m; dy /= m; dz /= m;
        game.stats.shots++;
        const hit = rayHit(game, ox, oy, oz, dx, dy, dz);
        if (hit.enemy) damage(game, hit.enemy, (game.player.boost > 0 ? 2 : 1) * (hit.head ? 2 : 1), hit.head);
        const shot = { type: 'shot', hand, from: [ox, oy, oz], to: hit.point, kind: hit.kind };
        game.events.push(shot);
        return shot;
    }

    // ── the player walks ─────────────────────────────────────────────────────
    // Returns how far the rig really moved (walls stop it); the caller moves the rig by that.
    function walk(game, dx, dz) {
        const p = game.player, r = .3;
        const to = slide(game.world, p.x, p.z, dx, dz, r);
        const out = { x: to.x - p.x, z: to.z - p.z };
        p.x = to.x; p.z = to.z;
        return out;
    }

    // ── creatures ─────────────────────────────────────────────────────────────
    function flowStep(game, e) {
        const w = game.world, f = game.flow, n = w.n;
        if (!f) return null;
        const tx = tileOf(e.x), tz = tileOf(e.z);
        let best = f[tz * n + tx], pick = null;
        if (best < 0) return null;
        for (let az = -1; az <= 1; az++) {
            for (let ax = -1; ax <= 1; ax++) {
                if (!ax && !az) continue;
                const nx = tx + ax, nz = tz + az;
                if (solid(w, nx, nz) || (ax && az && (solid(w, tx + ax, tz) || solid(w, tx, tz + az)))) continue;
                const d = f[nz * n + nx];
                if (d >= 0 && d < best) { best = d; pick = { x: centre(nx), z: centre(nz) }; }
            }
        }
        return pick;
    }

    function moveEnemy(game, e, vx, vz, dt) {
        const to = slide(game.world, e.x, e.z, vx * dt, vz * dt, e.def.r);
        e.x = to.x; e.z = to.z;
        for (const o of game.enemies) {
            if (o === e || o.dead) continue;
            const dx = e.x - o.x, dz = e.z - o.z, d = Math.hypot(dx, dz), min = e.def.r + o.def.r;
            if (d > 0 && d < min) {
                const push = (min - d) * .5, s = slide(game.world, e.x, e.z, dx / d * push, dz / d * push, e.def.r);
                e.x = s.x; e.z = s.z;
            }
        }
    }

    function toward(game, e, p, los) {
        if (los) return { x: p.x - e.x, z: p.z - e.z };
        const s = flowStep(game, e);
        return s ? { x: s.x - e.x, z: s.z - e.z } : { x: p.x - e.x, z: p.z - e.z };
    }

    function ball(game, e, speed, dmg, spread) {
        const p = game.player, y0 = e.def.fly || (e.type === 'king' ? 2.3 : 1.2);
        const tx = p.x - e.x, ty = (p.y - .45) - y0, tz = p.z - e.z, m = Math.hypot(tx, ty, tz) || 1;
        const a = Math.atan2(tx, tz) + (spread || 0), flat = Math.hypot(tx, tz) / m;
        game.balls.push({ x: e.x + Math.sin(a) * e.def.r, y: y0, z: e.z + Math.cos(a) * e.def.r, vx: Math.sin(a) * flat * speed, vy: ty / m * speed, vz: Math.cos(a) * flat * speed, dmg, ttl: 7, id: game.nextId++ });
        game.events.push({ type: 'spit', e });
    }

    function thinkEnemy(game, e, dt) {
        const p = game.player, d = e.def;
        e.t += dt; e.cd -= dt; e.swing = Math.max(0, e.swing - dt); e.hurt = Math.max(0, e.hurt - dt);
        const dx = p.x - e.x, dz = p.z - e.z, dist = Math.hypot(dx, dz);
        const los = clearBetween(game.world, e.x, e.z, p.x, p.z);
        if (e.state === 'idle') { if (dist < d.sight && los) wake(game, e); else return; }
        if (dist > .01) e.face = Math.atan2(dx, dz);
        let v = { x: 0, z: 0 }, speed = d.speed;
        if (d.kind === 'melee' || d.kind === 'charger') {
            if (d.kind === 'charger') {
                e.chargeCd -= dt;
                if (e.wind > 0) { e.wind -= dt; speed = 0; if (e.wind <= 0) { e.charge = .9; e.dir = Math.atan2(dx, dz); } }
                else if (e.charge > 0) { e.charge -= dt; speed = 5.6; v = { x: Math.sin(e.dir), z: Math.cos(e.dir) }; }
                else if (los && dist > 4 && dist < 12 && e.chargeCd <= 0) { e.wind = .55; e.chargeCd = 5; game.events.push({ type: 'roar', e }); }
            }
            if (!(e.charge > 0)) v = toward(game, e, p, los);
            if (dist < d.reach + .3 && e.cd <= 0) { e.cd = d.cd; e.swing = .35; hurtPlayer(game, d.dmg); game.events.push({ type: 'bite', e }); }
            if (dist < d.reach) speed *= .2;
        } else if (d.kind === 'caster') {
            if (los && dist < 6) { v = { x: -dx, z: -dz }; }
            else if (!los || dist > 10) v = toward(game, e, p, los);
            else { v = { x: -dz * e.strafe, z: dx * e.strafe }; speed *= .6; }
            if (los && e.cd <= 0 && dist < d.sight) { ball(game, e, d.ball, d.dmg); e.cd = d.cd + game.rand() * .8; e.swing = .3; }
        } else if (d.kind === 'boss') {
            const frac = e.hp / d.hp;
            if (dist > 7.5) v = toward(game, e, p, los); else if (dist < 4.5) v = { x: -dx, z: -dz }; else { v = { x: -dz * e.strafe, z: dx * e.strafe }; speed *= .7; }
            if (frac < .5) speed *= 1.35;
            if (los && e.cd <= 0) {
                for (let k = -2; k <= 2; k++) ball(game, e, d.ball, d.dmg, k * .22);
                e.cd = frac > .5 ? d.cd : 2.2; e.swing = .5;
            }
            e.sumCd -= dt;
            if (e.sumCd <= 0 && game.enemies.filter(o => !o.dead && o.type === 'cinderling').length < 6) {
                e.sumCd = frac > .5 ? 12 : 8;
                for (let k = 0; k < 2; k++) {
                    const a = game.rand() * 6.28, x = e.x + Math.sin(a) * 2.4, z = e.z + Math.cos(a) * 2.4;
                    if (!blocked(game.world, x, z, .4)) addEnemy(game, 'cinderling', x, z, true);
                }
                game.events.push({ type: 'summon', e });
            }
        }
        const m = Math.hypot(v.x, v.z);
        if (m > 1e-6 && speed > 0) moveEnemy(game, e, v.x / m * speed, v.z / m * speed, dt);
    }

    function ambush(game) {
        const w = game.world, p = game.player, picks = [];
        for (let tries = 0; tries < 300 && picks.length < 4; tries++) {
            const tx = game.rand() * w.n | 0, tz = game.rand() * w.n | 0;
            if (solid(w, tx, tz)) continue;
            const x = centre(tx), z = centre(tz), dist = Math.hypot(x - p.x, z - p.z);
            if (dist < 9 || dist > 22 || clearBetween(w, x, z, p.x, p.z)) continue;
            picks.push({ x, z });
        }
        picks.forEach(s => addEnemy(game, 'cinderling', s.x, s.z, true));
        game.events.push({ type: 'ambush', count: picks.length });
    }

    function step(game, dt) {
        if (game.phase !== 'play') return;
        const p = game.player, w = game.world;
        game.time += dt;
        p.inv = Math.max(0, p.inv - dt);
        p.boost = Math.max(0, p.boost - dt);
        game.hands.left.cd -= dt; game.hands.right.cd -= dt;
        game.flowAge += dt;
        if (game.flowAge > .35) { game.flow = field(w, p.x, p.z); game.flowAge = 0; }

        for (const e of game.enemies) {
            if (e.dead) { e.deadFor += dt; continue; }
            thinkEnemy(game, e, dt);
        }
        game.enemies = game.enemies.filter(e => !e.dead || e.deadFor < 4);

        for (const b of game.balls) {
            b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.ttl -= dt;
            if (solid(w, tileOf(b.x), tileOf(b.z)) || b.y < 0 || b.y > WALL_H) { b.ttl = -1; game.events.push({ type: 'splat', x: b.x, y: b.y, z: b.z }); continue; }
            const head = (b.x - p.x) ** 2 + (b.y - p.y) ** 2 + (b.z - p.z) ** 2 < .32 ** 2;
            const chest = (b.x - p.x) ** 2 + (b.z - p.z) ** 2 < .34 ** 2 && b.y > p.y - 1.0 && b.y < p.y - .15;
            if (head || chest) { b.ttl = -1; hurtPlayer(game, b.dmg); game.events.push({ type: 'splat', x: b.x, y: b.y, z: b.z }); }
        }
        game.balls = game.balls.filter(b => b.ttl > 0);

        for (const k of game.pickups) {
            if (k.taken || Math.hypot(k.x - p.x, k.z - p.z) > .9) continue;
            if (k.type === 'health' && p.hp >= MAX_HP) continue;
            k.taken = true;
            if (k.type === 'health') p.hp = Math.min(MAX_HP, p.hp + 30);
            else if (k.type === 'ember') p.boost = 15;
            else if (k.type === 'key') { p.key = true; if (!game.ambushed) { game.ambushed = true; ambush(game); } }
            game.events.push({ type: 'pickup', what: k.type });
        }

        if (!w.cfg.boss && p.key && Math.hypot(w.exit.x - p.x, w.exit.z - p.z) < 1.7) {
            game.phase = 'cleared';
            game.score += 500 + Math.max(0, 300 - Math.floor(game.time));
            game.events.push({ type: 'clear', won: false });
        }
    }

    // ── controllers ───────────────────────────────────────────────────────────
    // An XR "input source" is { handedness, gamepad: { axes, buttons } }. The standard layout
    // (xr-standard): button 0 trigger, 1 grip, 3 thumbstick click; axes 2 and 3 the thumbstick
    // (axes 0 and 1 are a touchpad that most controllers leave at rest).
    const DEAD = .18;
    function stick(axes) {
        const a = axes || [];
        const x = a.length >= 4 ? a[2] : (a[0] || 0), y = a.length >= 4 ? a[3] : (a[1] || 0);
        const m = Math.hypot(x, y);
        if (m < DEAD) return { x: 0, y: 0 };
        const k = Math.min(1, (m - DEAD) / (1 - DEAD)) / m;
        return { x: x * k, y: y * k };
    }
    const pressed = (pad, i, at = .5) => !!(pad && pad.buttons && pad.buttons[i] && (pad.buttons[i].pressed || pad.buttons[i].value > at));

    // Left stick walks, right stick turns, triggers fire the pistol in that hand. `prev` carries
    // the previous frame's buttons, so a click is seen once.
    function readPads(sources, prev) {
        const out = { moveX: 0, moveZ: 0, turn: 0, fire: { left: false, right: false }, click: false, anyTrigger: false, tap: false };
        const pads = (sources || []).filter(s => s && s.gamepad);
        const one = pads.length === 1 && pads[0].handedness === 'none';
        for (const s of pads) {
            const hand = s.handedness === 'left' || s.handedness === 'right' ? s.handedness : (one ? 'right' : null);
            const st = stick(s.gamepad.axes);
            if (s.handedness === 'left' || one) { out.moveX = st.x; out.moveZ = -st.y; }      // push forward = axis -1
            else if (s.handedness === 'right') out.turn = st.x;
            if (hand) {
                const trig = pressed(s.gamepad, 0);
                out.fire[hand] = trig;
                if (trig) out.anyTrigger = true;
                if (trig && !(prev && prev[hand])) out.tap = true;
                if (prev) prev[hand] = trig;
            }
            const click = pressed(s.gamepad, 3);
            const key = 'click' + (s.handedness || '');
            if (s.handedness === 'right' && click && !(prev && prev[key])) out.click = true;
            if (prev) prev[key] = click;
        }
        return out;
    }

    // Turning the rig. Snap (default, kinder to the stomach) turns a set angle once per push;
    // smooth turns steadily. Returns radians to turn RIGHT.
    const SNAP = 30 * Math.PI / 180, SMOOTH = 110 * Math.PI / 180;
    function turnStep(state, x, dt, smooth) {
        if (smooth) return x * SMOOTH * dt;
        if (Math.abs(x) < .3) { state.armed = true; return 0; }
        if (Math.abs(x) > .7 && state.armed !== false) { state.armed = false; return Math.sign(x) * SNAP; }
        return 0;
    }

    // ── a bot that plays it (the demo, and the tests) ─────────────────────────
    function pilot(game, brain, dt, skill = {}) {
        const acc = skill.acc ?? .6, react = skill.react ?? .25;
        const p = game.player, w = game.world;
        brain.t = (brain.t || 0) + dt;
        brain.rand = brain.rand || rng(game.seed + 17);
        let tgt = null, near = 1e9;
        for (const e of game.enemies) {
            if (e.dead) continue;
            const d = Math.hypot(e.x - p.x, e.z - p.z);
            if (d < 18 && d < near && clearBetween(w, p.x, p.z, e.x, e.z)) { near = d; tgt = e; }
        }
        brain.seen = tgt ? (tgt.id === brain.last ? brain.seen + dt : 0) : 0;
        brain.last = tgt ? tgt.id : null;

        // where to go when nothing needs shooting
        let goal = null;
        const key = game.pickups.find(k => k.type === 'key' && !k.taken);
        const hurt = p.hp < 55 && game.pickups.find(k => k.type === 'health' && !k.taken);
        if (hurt) goal = hurt; else if (key) goal = key; else if (w.cfg.boss) goal = { x: w.exit.x, z: w.exit.z }; else goal = w.exit;
        if (!brain.goal || brain.goal.x !== goal.x || brain.goal.z !== goal.z || brain.t - brain.fieldAt > 1.2) {
            brain.goal = { x: goal.x, z: goal.z }; brain.field = field(w, goal.x, goal.z); brain.fieldAt = brain.t;
        }
        let mx = 0, mz = 0;
        if (tgt && near < 7 && tgt.def.kind !== 'caster') {                 // back off from anything that bites
            mx = p.x - tgt.x; mz = p.z - tgt.z;
        } else if (tgt && (tgt.def.kind === 'caster' || tgt.def.kind === 'boss' || near < 11)) {     // dodge sideways
            const s = Math.sin(brain.t * 1.3) > 0 ? 1 : -1;
            mx = -(tgt.z - p.z) * s; mz = (tgt.x - p.x) * s;
        } else {
            const n = w.n, tx = tileOf(p.x), tz = tileOf(p.z);
            let best = brain.field[tz * n + tx], pick = null;
            for (let az = -1; az <= 1; az++) for (let ax = -1; ax <= 1; ax++) {
                if ((!ax && !az) || solid(w, tx + ax, tz + az) || (ax && az && (solid(w, tx + ax, tz) || solid(w, tx, tz + az)))) continue;
                const d = brain.field[(tz + az) * n + tx + ax];
                if (d >= 0 && d < best) { best = d; pick = { x: centre(tx + ax), z: centre(tz + az) }; }
            }
            if (pick && best > 0) { mx = pick.x - p.x; mz = pick.z - p.z; }
            else { mx = brain.goal.x - p.x; mz = brain.goal.z - p.z; }       // in the right tile: walk onto it
        }
        const m = Math.hypot(mx, mz) || 1, still = Math.hypot(mx, mz) < .15;
        const out = { mx: still ? 0 : mx / m, mz: still ? 0 : mz / m, aim: null };
        if (tgt && brain.seen > react) {
            const spot = brain.rand() < .3 ? tgt.def.hit.find(s => s.head) || tgt.def.hit[0] : tgt.def.hit[Math.min(1, tgt.def.hit.length - 1)];
            const miss = (1 - acc) * 1.0 * (near / 10 + .3);
            out.aim = { x: tgt.x + (brain.rand() - .5) * miss * 2, y: spot.y + (brain.rand() - .5) * miss, z: tgt.z + (brain.rand() - .5) * miss * 2 };
        }
        return out;
    }

    return { TILE, WALL_H, EYE, MAX_HP, FIRE_CD, RANGE, DEFS, LEVELS, ARENA, rng, generate, field, solid, tileOf, centre, wallDistance, clearBetween, blocked, slide, rayHit, raySphere,
        newGame, startLevel, begin, nextLevel, retry, step, fire, walk, damage, hurtPlayer, addEnemy, readPads, turnStep, stick, pilot };
})();
if (typeof module !== 'undefined') module.exports = Cinderhall;
