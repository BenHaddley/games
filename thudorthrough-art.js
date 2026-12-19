// What Thud or Through draws: a game-show course, a wall of four doors, and the Kaboom critters
// (kaboomcritters-art.js) in crash helmets running at them. The picture depends only on the view
// and how long its phase has lasted, so any moment can be shown again.
const ThudArt = (() => {
    const W = 960, H = 540;
    const calm = () => typeof REDUCED !== 'undefined' && REDUCED;
    const { words, oval, shape, line, curve, ball, shade, gloss } = KaboomArt;
    const INK = '#1a1030';
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const ease = k => k * k * (3 - 2 * k);

    const WALL_Y = 330;                           // where the wall meets the sand
    const DOOR = { w: 138, h: 200 };
    const doorX = i => 150 + i * 220;
    const START_Y = 458;

    function course(ctx, t) {
        const sky = ctx.createLinearGradient(0, 0, 0, WALL_Y);
        sky.addColorStop(0, '#4fb4ff'); sky.addColorStop(1, '#cfeeff');
        ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
        for (let i = 0; i < 5; i++) {
            const x = (i * 231 + (calm() ? 0 : t * 9)) % (W + 160) - 80, y = 40 + (i % 3) * 24;
            for (const [dx, dy, r] of [[-28, 6, 20], [0, -6, 28], [30, 4, 22]]) oval(ctx, x + dx, y + dy, r, r * .7, 'rgba(255,255,255,.85)', 0, null);
        }
        curve(ctx, [-20, 260], [[W * .25, 150, W * .5, 240], [W * .78, 140, W + 20, 230], [W + 20, H, -20, H]], '#6cc26a', 0);
        const sand = ctx.createLinearGradient(0, WALL_Y, 0, H);
        sand.addColorStop(0, '#e5b867'); sand.addColorStop(1, '#f7d999');
        ctx.fillStyle = sand; ctx.fillRect(0, WALL_Y, W, H - WALL_Y);
        for (let i = 0; i < 80; i++) oval(ctx, (i * 149) % W, WALL_Y + 8 + (i * 61) % (H - WALL_Y - 12), 2.5, 1.5, 'rgba(120,80,30,.3)', 0, null);
    }
    function wallBoards(ctx) {
        ctx.fillStyle = '#c4473b'; ctx.fillRect(0, WALL_Y - DOOR.h - 40, W, DOOR.h + 40);
        ctx.fillStyle = 'rgba(0,0,0,.14)';
        for (let y = WALL_Y - DOOR.h - 40; y < WALL_Y; y += 24) ctx.fillRect(0, y, W, 3);
        line(ctx, [[0, WALL_Y - DOOR.h - 40], [W, WALL_Y - DOOR.h - 40]], INK, 6);
        line(ctx, [[0, WALL_Y], [W, WALL_Y]], INK, 5);
        for (let i = 0; i < 25; i++) shape(ctx, [[i * 40, WALL_Y - DOOR.h - 40], [i * 40 + 30, WALL_Y - DOOR.h - 40], [i * 40 + 15, WALL_Y - DOOR.h - 14]], ['#ffd21f', '#3f9bff', '#3ccf5e', '#ffffff'][i % 4], INK, 2);
    }
    // state: 'shut' | 'paper' (torn open) | 'solid' (hit, and stayed)
    function door(ctx, i, state, age) {
        const x = doorX(i) - DOOR.w / 2, y = WALL_Y - DOOR.h, d = Thud.DOORS[i];
        const shudder = state === 'solid' && age < .5 && !calm() ? Math.sin(age * 70) * (1 - age * 2) * 6 : 0;
        shape(ctx, [[x - 12, WALL_Y], [x - 12, y - 14], [x + DOOR.w + 12, y - 14], [x + DOOR.w + 12, WALL_Y]], '#fff6df', INK, 4);
        ctx.save();
        ctx.translate(shudder, 0);
        const face = shade(ctx, x + DOOR.w / 2, y + DOOR.h / 2, DOOR.w * .8, DOOR.h * .7, [d.color, d.color, '#00000055']);
        ctx.fillStyle = d.color; ctx.fillRect(x, y, DOOR.w, DOOR.h);
        ctx.fillStyle = face; ctx.globalAlpha = .35; ctx.fillRect(x, y, DOOR.w, DOOR.h); ctx.globalAlpha = 1;
        ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.strokeRect(x, y, DOOR.w, DOOR.h);
        words(ctx, d.mark, x + DOOR.w / 2, y + 62, 54, '#fff');
        words(ctx, d.name.toUpperCase(), x + DOOR.w / 2, y + 94, 19, '#fff');
        if (state === 'solid') {                      // planks and bolts show themselves
            ctx.globalAlpha = clamp(age * 3, 0, 1);
            for (let k = 1; k < 4; k++) line(ctx, [[x + k * DOOR.w / 4, y], [x + k * DOOR.w / 4, WALL_Y]], 'rgba(60,25,10,.55)', 4);
            for (const dy of [30, DOOR.h - 30]) {
                line(ctx, [[x, y + dy], [x + DOOR.w, y + dy]], '#5b5468', 12);
                for (let k = 0; k < 4; k++) oval(ctx, x + 16 + k * 35, y + dy, 4, 4, '#d8d0e8', 0, INK, 1.5);
            }
            ctx.globalAlpha = 1;
        }
        if (state === 'paper') {                      // a ragged hole, with daylight
            const cx = x + DOOR.w / 2, cy = y + DOOR.h * .62, grow = ease(clamp(age / .18, 0, 1));
            const hole = Array.from({ length: 22 }, (_, k) => {
                const a = k / 22 * Math.PI * 2, r = (k % 2 ? 1 : .72) * grow;
                return [cx + Math.cos(a) * 62 * r, cy + Math.sin(a) * 76 * r];
            });
            shape(ctx, hole, '#fff3b0', '#ffffff', 6);
            oval(ctx, cx, cy, 30 * grow, 44 * grow, 'rgba(255,255,255,.8)', 0, null);
        }
        ctx.restore();
    }
    function shreds(ctx, i, age) {
        if (age > 1.4 || calm()) return;
        const d = Thud.DOORS[i];
        for (let k = 0; k < 26; k++) {
            const a = -Math.PI * (.1 + (k % 13) / 16), speed = 150 + (k * 53) % 220;
            const x = doorX(i) + Math.cos(a) * speed * age + (k % 2 ? 40 : -40) * age, y = WALL_Y - 90 + Math.sin(a) * speed * age + 380 * age * age;
            ctx.save(); ctx.translate(x, y); ctx.rotate(age * 9 + k);
            shape(ctx, [[-9, -5], [10, -2], [-3, 9]], k % 3 ? d.color : '#ffffff', INK, 1.5);
            ctx.restore();
        }
    }

    const spread = (i, n) => (i - (n - 1) / 2);
    const startX = (i, n) => W / n * (i + .5);
    const sizeFor = n => n > 4 ? .5 : .58;

    // view: from Thud.view. `me` marks your own critter.
    function draw(ctx, view, me = null, t = view.time) {
        const canvas = ctx.canvas;
        if (canvas.width !== W) { canvas.width = W; canvas.height = H; }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const age = Math.max(0, view.time - view.since);
        const n = view.players.length;
        const crashed = view.phase === 'crash' || view.phase === 'over';
        ctx.save();
        const thud = view.phase === 'crash' && view.open && view.players.some(p => !view.open[p.pick]);
        if (thud && age < .4 && !calm()) ctx.translate(Math.sin(age * 80) * (.4 - age) * 22, Math.cos(age * 66) * (.4 - age) * 16);
        course(ctx, t);
        wallBoards(ctx);
        for (let i = 0; i < 4; i++) {
            const hit = crashed && view.players.some(p => p.pick === i);
            door(ctx, i, !hit ? 'shut' : view.open[i] ? 'paper' : 'solid', view.phase === 'over' ? 9 : age);
        }
        // runners at the same door queue side by side
        const rank = view.players.map((p, i) => view.players.slice(0, i).filter(o => o.pick === p.pick).length);
        const crowd = view.players.map(p => view.players.filter(o => o.pick === p.pick).length);
        view.players.forEach((p, i) => {
            const cast = Kaboom.CAST[p.seat];
            const home = startX(i, n), size = sizeFor(n);
            let x = home, y = START_Y, scale = size, pose = 'idle', extra = {};
            const color = CritterSpecies.accent(p.face || cast.key);
            const gear = { kind: 'helmet', color };
            const mine = p.pick !== null && p.pick !== undefined;
            const atX = mine ? doorX(p.pick) + spread(rank[i], crowd[i]) * Math.min(46, 130 / crowd[i]) : home;
            if (view.phase === 'choose') { pose = p.chosen ? 'ready' : 'idle'; extra.look = mine ? Math.sign(atX - home) : Math.round(Math.sin(t * 2 + i * 2)); }
            else if (view.phase === 'ready') pose = 'idle';
            else if (view.phase === 'charge') {
                const k = ease(clamp(age / Thud.CHARGE, 0, 1));
                x = home + (atX - home) * k; y = START_Y + (WALL_Y + 6 - START_Y) * k; scale = size * (1 - .14 * k);
                pose = 'run'; extra.beat = t * 7 + i; extra.look = Math.sign(atX - home);
            } else if (view.phase === 'crash' && view.open[p.pick]) {
                // through the paper, gone for a blink, then back out in triumph
                if (age < .35) { x = atX; y = WALL_Y - 20; scale = size * (.86 - age); pose = 'run'; extra.beat = t * 7; }
                else {
                    const k = ease(clamp((age - .9) / .8, 0, 1));
                    if (age < .9) return;
                    x = atX + (home - atX) * k; y = WALL_Y + (START_Y - WALL_Y) * k; scale = size * (.82 + .18 * k); pose = 'cheer';
                }
            } else if (view.phase === 'crash') {
                // flat on the door, then a long slide down, then flat on the sand
                const slide = ease(clamp((age - .7) / 1.3, 0, 1)), flat = ease(clamp((age - 2) / .5, 0, 1));
                x = atX; y = WALL_Y - 56 + slide * 70 + flat * 26; scale = size * (1.02 - .06 * flat);
                pose = age < 2 ? 'splat' : 'boom';
            } else {
                const best = Math.max(...view.players.map(o => o.score)), worst = Math.min(...view.players.map(o => o.score));
                pose = p.score === best ? 'cheer' : p.score === worst ? 'sulk' : 'idle';
            }
            if (view.phase === 'choose' || view.phase === 'ready' || view.phase === 'over') oval(ctx, x, y + 4, 52, 11, null, 0, color, 5);
            KaboomArt.critter(ctx, p.face || cast.key, x, y, pose, t, { scale, seat: p.seat, gear, ...extra });
            if (view.phase === 'crash' && !view.open[p.pick] && age < .5) words(ctx, 'THUD!', x, y - 190 * scale - age * 30, 30, '#fff');
            if (view.phase === 'choose' && p.chosen) words(ctx, mine ? Thud.DOORS[p.pick].mark : '✓', x, y - 200 * size, 30, mine ? Thud.DOORS[p.pick].color : '#3ccf5e');
        });
        if (view.phase === 'crash') for (let i = 0; i < 4; i++) if (view.open[i] && view.players.some(p => p.pick === i)) shreds(ctx, i, age);

        // names and scores along the bottom
        ctx.fillStyle = 'rgba(18,9,40,.82)'; ctx.fillRect(0, H - 66, W, 66);
        view.players.forEach((p, i) => {
            const x = startX(i, n), cast = Kaboom.CAST[p.seat];
            words(ctx, p.name, x, H - 40, n > 4 ? 19 : 23, CritterSpecies.accent(p.face || cast.key), W / n - 8);
            words(ctx, String(p.score), x, H - 10, 28, '#fff');
            if (view.phase === 'crash' && age > .5 && p.gain) words(ctx, '+' + p.gain, x, H - 76, 24, '#3ccf5e');
        });
        words(ctx, `WALL ${view.wall} OF ${view.walls}`, 108, 34, 24, '#fff');
        words(ctx, `${view.paper} paper · ${view.worth} pts`, 108, 64, 20, '#fff');
        // the host, sitting up on the wall: flags them off and winces at the noise
        const thudded = view.phase === 'crash' && view.players.some(p => !view.open[p.pick]);
        KaboomArt.host(ctx, 900, WALL_Y - DOOR.h - 38, t, {
            scale: .47, age,
            mood: view.phase === 'ready' || view.phase === 'charge' ? 'start' : view.phase === 'crash' ? (thudded && age < 2.2 ? 'wince' : 'cheer') : view.phase === 'over' ? 'spoon' : 'idle'
        });
        if (view.phase === 'ready') words(ctx, 'HELMETS ON!', W / 2, 92, 54, '#fff');
        if (view.phase === 'choose') {
            const left = Math.max(0, Math.ceil(Thud.CHOOSE - age));
            words(ctx, 'PICK A DOOR', W / 2, 52, 40, '#fff');
            words(ctx, String(left), W / 2, 112, left <= 3 ? 62 : 46, left <= 3 ? '#ff5d5d' : '#ffd21f');
        }
        if (view.phase === 'charge') words(ctx, 'CHARGE!', W / 2, 84, 62, '#fff');
        if (view.phase === 'over') words(ctx, 'END OF THE COURSE', W / 2, 92, 46, '#fff');
        if (view.quip && view.phase === 'crash' && age > .9) words(ctx, view.quip, W / 2, 88, 28, '#ffd21f', W - 40);
        ctx.restore();
    }

    return { draw, W, H };
})();
