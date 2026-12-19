// What Splinter Sprint draws: a split screen. Every runner has a panel with their own wall of
// four big doors; a strip across the top shows who is where in the race. A phone shows just its
// own runner's panel, full size. The picture depends only on the view and its clock, so a
// recorded moment can be shown again.
const SprintArt = (() => {
    const W = 960, H = 540, STRIP = 82;
    const calm = () => typeof REDUCED !== 'undefined' && REDUCED;
    const { words, oval, shape, line } = KaboomArt;
    const INK = '#1a1030';
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const ease = k => k * k * (3 - 2 * k);
    const PLACES = ['1st', '2nd', '3rd', '4th', '5th', '6th'];

    // how the screen is cut up for so many runners: [across, down]
    const grid = n => n <= 1 ? [1, 1] : n <= 3 ? [n, 1] : n === 4 ? [2, 2] : [3, 2];

    function strip(ctx, view, t) {
        ctx.fillStyle = '#140d2c'; ctx.fillRect(0, 0, W, STRIP);
        const from = 190, to = 880, y = 66;
        line(ctx, [[from, y], [to, y]], '#e0a874', 8);
        for (let i = 0; i < Sprint.WALLS; i++) {
            const x = from + (to - from) * (i + .5) / Sprint.WALLS;
            line(ctx, [[x, y - 13], [x, y + 9]], '#c4473b', 6);
            words(ctx, String(i + 1), x, y - 17, 12, '#c9bce0');
        }
        for (let k = 0; k < 8; k++) { ctx.fillStyle = k % 2 ? '#fff' : '#241a2e'; ctx.fillRect(to + (k % 2) * 7, y - 18 + k * 4, 7, 4); }
        view.runners.forEach((r, i) => {
            const cast = Kaboom.CAST[r.seat], face = r.face || cast.key;
            const running = r.state === 'run' ? clamp((view.time - r.at) / Sprint.RUN, 0, 1) * .5 : 0;
            const along = r.state === 'done' ? 1 : (r.wall + running) / Sprint.WALLS;
            const x = from + (to - from) * along + (i - view.runners.length / 2) * 3;
            KaboomArt.critter(ctx, face, x, y + 6, r.state === 'splat' ? 'boom' : 'idle', t, { scale: .2, seat: r.seat });
            oval(ctx, x, y + 9, 7, 4, CritterSpecies.accent(face), 0, INK, 1.5);
        });
        words(ctx, `RACE ${view.race} OF ${view.races}`, 94, 32, 21, '#fff');
        if (view.phase === 'race') words(ctx, (view.time - view.since).toFixed(1) + 's', 94, 66, 26, '#ffd21f');
        KaboomArt.host(ctx, 925, STRIP - 4, t, {
            scale: .36, age: view.time - view.since,
            mood: view.phase === 'ready' || view.runners.some(r => r.state === 'done') && view.phase === 'race' ? 'start' : view.phase === 'over' ? 'spoon' : view.runners.some(r => r.state === 'splat') ? 'wince' : 'idle'
        });
    }

    // one door: its state is 'shut' | 'bricks' | 'open'
    function door(ctx, x, y, w, h, i, state, left) {
        const d = Sprint.DOORS[i];
        shape(ctx, [[x - 4, y + h], [x - 4, y - 4], [x + w + 4, y - 4], [x + w + 4, y + h]], '#fff6df', INK, 3);
        ctx.fillStyle = state === 'bricks' ? '#8a5040' : d.color; ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.strokeRect(x, y, w, h);
        if (state === 'bricks') {
            for (let row = 0, by = y + h / 8; by < y + h; row++, by += h / 8) {
                line(ctx, [[x + 2, by], [x + w - 2, by]], '#d9b59a', 2);
                for (let bx = x + (row % 2 ? w / 4 : w / 2); bx < x + w - 4; bx += w / 2) line(ctx, [[bx, by - h / 8 + 2], [bx, by - 2]], '#d9b59a', 2);
            }
            words(ctx, '✕', x + w / 2, y + h * .36, Math.min(w * .6, h * .34), '#fff');
            return;
        }
        if (state === 'open') {                       // a ragged hole, and the crew on its way
            const cx = x + w / 2, cy = y + h * .62;
            const hole = Array.from({ length: 20 }, (_, k) => {
                const a = k / 20 * Math.PI * 2, r = k % 2 ? 1 : .74;
                return [cx + Math.cos(a) * w * .48 * r, cy + Math.sin(a) * h * .4 * r];
            });
            shape(ctx, hole, '#fff3b0', '#ffffff', 4);
            words(ctx, 'OPEN', cx, cy + 6, Math.min(18, w * .28), '#ff8a2a');
            ctx.fillStyle = INK; ctx.fillRect(x + 4, y + 4, w - 8, 9);
            ctx.fillStyle = '#ffffff'; ctx.fillRect(x + 6, y + 6, (w - 12) * left, 5);
            return;
        }
        words(ctx, d.mark, x + w / 2, y + h * .36, Math.min(w * .6, h * .34), '#fff');
        words(ctx, d.name.toUpperCase(), x + w / 2, y + h * .52, Math.min(13, w * .2), '#fff');
    }

    function shreds(ctx, cx, cy, color, age, size) {
        if (age > .7 || calm()) return;
        for (let k = 0; k < 16; k++) {
            const a = -Math.PI * (.05 + (k % 8) / 9), speed = (130 + (k * 53) % 180) * size;
            const x = cx + Math.cos(a) * speed * age + (k % 2 ? 26 : -26) * age, y = cy + Math.sin(a) * speed * age + 340 * age * age * size;
            ctx.save(); ctx.translate(x, y); ctx.rotate(age * 9 + k);
            shape(ctx, [[-9 * size, -5 * size], [10 * size, -2 * size], [-3 * size, 9 * size]], k % 3 ? color : '#ffffff', INK, 1.5);
            ctx.restore();
        }
    }

    // a runner's own panel: their wall, and them
    function panel(ctx, view, r, x, y, w, h, t, mine, places) {
        const cast = Kaboom.CAST[r.seat], face = r.face || cast.key, color = CritterSpecies.accent(face);
        const look = CritterSpecies.of(face), age = Math.max(0, view.time - r.at);
        ctx.save();
        ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
        const floor = y + h * .72;
        ctx.fillStyle = '#b63f35'; ctx.fillRect(x, y, w, floor - y);
        ctx.fillStyle = 'rgba(0,0,0,.14)';
        for (let by = y + 34; by < floor; by += 20) ctx.fillRect(x, by, w, 3);
        const sand = ctx.createLinearGradient(0, floor, 0, y + h);
        sand.addColorStop(0, '#d9a957'); sand.addColorStop(1, '#f7d999');
        ctx.fillStyle = sand; ctx.fillRect(x, floor, w, y + h - floor);
        line(ctx, [[x, floor], [x + w, floor]], INK, 4);

        const wall = view.walls[Math.min(r.wall, Sprint.WALLS - 1)];
        const gap = w * .05, dw = Math.min((w - gap * 5) / 4, h * .3), dh = h * .5;
        const left = x + (w - dw * 4 - gap * 3) / 2, top = floor - dh;
        const doorX = i => left + i * (dw + gap) + dw / 2;
        const done = r.state === 'done';
        if (!done) for (let i = 0; i < 4; i++) door(ctx, doorX(i) - dw / 2, top, dw, dh, i, wall.hole === i ? 'open' : wall.bricks[i] ? 'bricks' : 'shut',
            clamp(1 - (view.time - wall.holeAt) / Sprint.HOLE, 0, 1));

        const home = y + h - 8, size = h / 540;
        const gear = { kind: 'helmet', color };
        let px = x + w / 2, py = home, scale = size, pose = view.phase === 'ready' ? 'ready' : 'idle', extra = {};
        const burst = r.state === 'choose' && r.wall > 0 && age < .5 && view.phase === 'race';
        if (view.phase === 'over') pose = places[0].id === r.id ? 'cheer' : places[places.length - 1].id === r.id ? 'sulk' : 'idle';
        else if (done) { pose = 'cheer'; scale = size * 1.15; }
        else if (r.state === 'run') {
            const k = ease(clamp(age / Sprint.RUN, 0, 1));
            px += (doorX(r.door) - px) * k; py = home + (floor + 6 - home) * k; scale = size * (1 - .22 * k);
            pose = 'run'; extra = { beat: t * 8 + r.seat, look: Math.sign(doorX(r.door) - x - w / 2) };
        } else if (r.state === 'splat') {
            const slide = ease(clamp((age - .6) / .8, 0, 1));
            px = doorX(r.door); py = floor - dh * .2 + slide * (home - floor + dh * .2) * .7; scale = size * .92;
            pose = age < 1.1 ? 'splat' : 'boom';
        } else if (burst) pose = 'cheer';
        KaboomArt.critter(ctx, face, px, py, pose, t, { scale, seat: r.seat, gear, ...extra });
        if (r.state === 'splat' && age < .7) words(ctx, 'THUD!', px, py + look.headY * scale * 1.25 - age * 16, Math.max(16, h * .11), '#fff');
        if (burst) {
            for (let i = 0; i < 2; i++) shreds(ctx, x + w * (.3 + i * .4), floor - dh * .4, '#ffd21f', age, size * 1.6);
            words(ctx, 'THROUGH!', x + w / 2, y + h * .34, Math.max(16, h * .12), '#3ccf5e');
        }

        // who, where, and how it stands
        ctx.fillStyle = 'rgba(18,9,40,.82)'; ctx.fillRect(x, y, w, 30);
        const font = clamp(w * .06, 14, 24);
        words(ctx, r.name, x + 10 + Math.min(70, w * .22), y + 22, font, color, w * .42);
        words(ctx, done ? 'HOME' : 'Wall ' + (r.wall + 1) + '/' + Sprint.WALLS, x + w * .62, y + 22, font * .82, '#fff', w * .26);
        words(ctx, r.points + ' pts', x + w - Math.min(44, w * .14), y + 22, font * .82, '#ffd21f', w * .26);
        if (done && view.phase === 'race') words(ctx, '🏁 ' + r.finished.toFixed(1) + 's', x + w / 2, y + h * .34, Math.max(18, h * .13), '#fff');
        if (places) words(ctx, PLACES[places.findIndex(p => p.id === r.id)], x + w / 2, y + h * .36, Math.max(26, h * .22), '#ffd21f');
        ctx.restore();
        ctx.strokeStyle = mine ? '#ffffff' : color; ctx.lineWidth = mine ? 6 : 4; ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
    }

    // `me`: a phone shows only its own runner. A big screen passes nobody and shows them all.
    function draw(ctx, view, me = null, t = view.time) {
        const canvas = ctx.canvas;
        if (canvas.width !== W) { canvas.width = W; canvas.height = H; }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = '#140d2c'; ctx.fillRect(0, 0, W, H);
        const places = view.phase === 'done' || view.phase === 'over' ? Sprint.order(view.runners) : null;
        const own = view.runners.find(r => r.id === me);
        const shown = own ? [own] : view.runners;
        const [across, down] = grid(shown.length);
        const w = W / across, h = (H - STRIP) / down;
        shown.forEach((r, i) => panel(ctx, view, r, (i % across) * w, STRIP + Math.floor(i / across) * h, w, h, t, r.id === me, places));
        strip(ctx, view, t);
        const age = view.time - view.since;
        if (view.phase === 'ready') words(ctx, age > Sprint.READY - .6 ? 'GO!' : String(Math.ceil((Sprint.READY - .6 - age) / .8)), W / 2, H / 2 + 40, 130, '#ffd21f');
        if (view.phase === 'done' || view.phase === 'over') {
            ctx.fillStyle = 'rgba(18,9,40,.85)'; ctx.fillRect(0, H - 62, W, 62);
            words(ctx, view.phase === 'over' ? 'END OF THE SPRINT' : places[0].name + ' takes the race!', W / 2, H - 20, 38, '#ffd21f', W - 40);
        }
    }

    return { draw, grid, W, H };
})();
