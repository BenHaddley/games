// What Puddle Stomp draws. The dancers are the Kaboom critters (kaboomcritters-art.js) in rain
// hats and boots; the valley, the tortoise who leads and the beat track are painted here.
const PuddleArt = (() => {
    const W = 960, H = 540, FLOOR = 340;      // high enough that the beat track clears the scores
    const calm = () => typeof REDUCED !== 'undefined' && REDUCED;
    const { words, oval, shape, line, arc, curve, ball, shade, gloss } = KaboomArt;
    const INK = '#1a1030';
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const mix = (a, b, k) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k)
        .toString(16).padStart(2, '0')).join('');

    // `wet` 0..1: how much rain has been danced up. The valley goes from parched to in bloom.
    function valley(ctx, t, wet) {
        const still = calm();
        const sky = ctx.createLinearGradient(0, 0, 0, FLOOR);
        sky.addColorStop(0, mix('#f7a14a', '#2b3a6b', wet)); sky.addColorStop(1, mix('#ffe0a3', '#7f97c4', wet));
        ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
        if (wet < .7) {
            ctx.globalAlpha = 1 - wet / .7;
            ball(ctx, 830, 96, 46, 46, ['#fffbe0', '#ffd93d', '#ff9a2a'], 0, 0);
            ctx.globalAlpha = 1;
        }
        const hill = (y, color, f) => curve(ctx, [-20, y], [[W * .2, y - 70 * f, W * .42, y - 8], [W * .66, y - 96 * f, W * .84, y - 14], [W * .93, y - 40, W + 20, y - 10], [W + 20, H, -20, H]], color, 0);
        hill(FLOOR - 40, mix('#d8a066', '#3f7a63', wet), 1);
        hill(FLOOR + 6, mix('#c5823f', '#2f8f55', wet), .5);
        // clouds gather as the dancing goes well
        for (let i = 0; i < 7; i++) {
            const show = clamp(wet * 9 - i, 0, 1);
            if (!show) continue;
            const x = (i * 171 + (still ? 0 : t * (8 + i % 3 * 5))) % (W + 200) - 100, y = 58 + (i % 3) * 30;
            ctx.globalAlpha = show;
            for (const [dx, dy, r] of [[-42, 8, 26], [-10, -8, 38], [28, 0, 32], [56, 10, 22]]) oval(ctx, x + dx, y + dy, r, r * .78, mix('#ffffff', '#8d93b8', wet), 0, null);
            ctx.globalAlpha = 1;
        }
        const ground = ctx.createLinearGradient(0, FLOOR, 0, H);
        ground.addColorStop(0, mix('#c9894a', '#4f9d57', wet)); ground.addColorStop(1, mix('#7a4a24', '#1f5238', wet));
        ctx.fillStyle = ground; ctx.fillRect(0, FLOOR, W, H - FLOOR);
        // flowers that lift their heads as it wets
        for (let i = 0; i < 26; i++) {
            const x = 18 + (i * 137) % (W - 36), y = FLOOR + 12 + (i * 53) % 54;
            const up = clamp(wet * 2.2 - (i % 5) * .18, 0, 1), bend = (1 - up) * 14;
            arc(ctx, x, y + 14, x, y - 2, x + bend, y - 6 * up + bend * .6, '#3f6b2f', 3);
            for (let p = 0; p < 5; p++) {
                const a = p / 5 * Math.PI * 2 + i;
                oval(ctx, x + bend + Math.cos(a) * 6 * (.4 + up * .6), y - 6 * up + bend * .6 + Math.sin(a) * 6 * (.4 + up * .6), 4, 4, mix('#9a7a5a', ['#ff5d8f', '#ffd93d', '#b58cff', '#4cc9ff'][i % 4], up), 0, null);
            }
            oval(ctx, x + bend, y - 6 * up + bend * .6, 3, 3, '#fff3b0', 0, null);
        }
    }

    function rainfall(ctx, t, wet) {
        if (calm() || wet < .25) return;
        const drops = Math.round((wet - .25) * 220);
        for (let i = 0; i < drops; i++) {
            const x = (i * 97.7 + t * 40) % (W + 40) - 20, y = (i * 61.3 + t * (520 + i % 7 * 40)) % (H + 30) - 20;
            line(ctx, [[x, y], [x - 3, y + 14]], 'rgba(190,225,255,.6)', 2);
        }
    }

    function puddle(ctx, x, y, width, wet, splash) {
        const rx = width * (.45 + wet * .55);
        oval(ctx, x, y, rx, 11, mix('#8a5a2f', '#6fc2ff', clamp(wet * 1.6, .15, 1)), 0, INK, 2.5);
        oval(ctx, x - rx * .3, y - 2, rx * .3, 3, 'rgba(255,255,255,.55)', 0, null);
        if (splash < .5) for (let i = 0; i < 9; i++) {
            const a = -Math.PI * (i + .5) / 9, v = 90 + (i * 37 % 60);
            const px = x + Math.cos(a) * v * splash * 1.4, py = y + Math.sin(a) * v * splash * 1.6 + 420 * splash * splash;
            oval(ctx, px, py, 4.5 * (1 - splash), 6 * (1 - splash), '#bfe6ff', 0, INK, 1);
        }
    }

    function bolt(ctx, x, top, bottom, age) {
        if (age > .45 || (!calm() && Math.floor(age * 24) % 3 === 2)) return;
        const points = [[x + 34, top]];
        for (let i = 1; i < 6; i++) points.push([x + (i % 2 ? -18 : 16) + (5 - i) * 4, top + (bottom - top) * i / 6]);
        points.push([x, bottom]);
        line(ctx, points, '#fff6c2', 12); line(ctx, points, '#ffd93d', 6); line(ctx, points, '#ffffff', 2);
    }

    // The beat track: notes slide in from the right and are stomped as they cross the ring.
    // marks: per note 'perfect' | 'good' | 'miss' | undefined
    const LINE = 210, SPEED = 190;          // where the beat is struck, and pixels a second
    function track(ctx, round, at, marks) {
        const y = H - 62;
        ctx.fillStyle = 'rgba(18,9,40,.82)'; ctx.fillRect(0, y - 38, W, 76);
        line(ctx, [[0, y], [W, y]], 'rgba(255,255,255,.25)', 3);
        const notes = (times, color, hollow, state) => times.forEach((when, i) => {
            const x = LINE + (when - at) * SPEED;
            if (x < -30 || x > W + 30) return;
            const mark = state?.[i];
            const fill = mark === 'perfect' ? '#5fe06a' : mark === 'good' ? '#ffd93d' : mark === 'miss' ? '#ff5d5d' : color;
            oval(ctx, x, y, hollow ? 15 : 19, hollow ? 15 : 19, hollow ? 'rgba(255,255,255,.08)' : fill, 0, hollow ? color : INK, 4);
            if (!hollow) words(ctx, mark === 'miss' ? '✕' : '●', x, y + 7, 19, INK);
        });
        for (let i = 0; i < 40; i++) {                          // beat ticks
            const x = LINE + (i * round.beat - at) * SPEED;
            if (x > 0 && x < W) line(ctx, [[x, y - 9], [x, y + 9]], 'rgba(255,255,255,.3)', 2);
        }
        notes(round.shown, '#c9bce0', true);                    // hers: just watch
        notes(round.due, '#4cc9ff', false, marks);              // yours
        const near = round.due.some(d => Math.abs(d - at) < .06);
        oval(ctx, LINE, y, near ? 30 : 26, near ? 30 : 26, null, 0, '#fff', 5);
    }

    const memory = new WeakMap();
    // scene: { t, phase, wet, round, at, mine: {marks}, dancers: [{seat,name,score,pot,taps:{at,side,grade}, zapAt, me, place}], leader, banner, sub, quip }
    function draw(ctx, scene) {
        const canvas = ctx.canvas;
        if (canvas.width !== W) { canvas.width = W; canvas.height = H; }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        let mem = memory.get(ctx);
        if (!mem) memory.set(ctx, mem = { anims: [] });
        const { t, phase, wet, round, at } = scene;
        const beat = round ? at / round.beat : t * 1.6;
        valley(ctx, t, wet);

        const count = scene.dancers.length || 1;
        const size = count > 4 ? .66 : count > 3 ? .74 : .82;
        const span = W - 230, left = 230;
        // the leader, out front to one side
        const note = round && round.shown.find(when => at >= when && at - when < .3);
        const leading = phase === 'watch' ? (note !== undefined ? 'stomp' : 'dance') : phase === 'over' ? 'dance' : 'idle';
        KaboomArt.host(ctx, 112, FLOOR + 34, t, { umbrella: true, beat, mood: leading, age: note !== undefined ? at - note : 9, side: round && note !== undefined && round.shown.indexOf(note) % 2 ? 1 : -1 });
        if (phase === 'watch') words(ctx, 'WATCH', 112, FLOOR - 160, 30, '#ffd93d');

        scene.dancers.forEach((d, i) => {
            const cast = Kaboom.CAST[d.seat], x = left + span / count * (i + .5);
            const since = d.tapAt ? t - d.tapAt : 9, zapped = d.zapAt && t - d.zapAt < .8;
            let pose = 'idle';
            if (phase === 'over') pose = d.place === 'first' ? 'cheer' : d.place === 'last' ? 'sulk' : 'dance';
            else if (zapped) pose = 'zap';
            else if (since < .32) pose = 'stomp';
            else if (phase === 'watch' || phase === 'count') pose = 'dance';
            else if (phase === 'results') pose = d.roundScore > 0 ? 'cheer' : 'sulk';
            puddle(ctx, x, FLOOR + 38, Math.min(66, span / count * .5), wet, since);
            KaboomArt.critter(ctx, d.face || cast.key, x, FLOOR + 30, pose, t, {
                scale: size, age: since, seat: d.seat, beat, side: d.side || 1, gear: CritterSpecies.accent(d.face || cast.key),
                look: phase === 'watch' ? -1 : 0, anim: (mem.anims[i] ||= {})
            });
            if (zapped) bolt(ctx, x, 40, FLOOR - 170 * size, t - d.zapAt);
            words(ctx, d.name, x, FLOOR + 68, count > 4 ? 19 : 23, CritterSpecies.accent(d.face || cast.key), span / count - 8);
            words(ctx, String(d.score), x, FLOOR + 96, 28, '#fff');
            if (d.grade && since < .6) words(ctx, d.grade === 'perfect' ? 'PERFECT!' : d.grade === 'good' ? 'GOOD' : 'ZAP!', x, 206 - since * 40, count > 4 ? 19 : 25, d.grade === 'perfect' ? '#5fe06a' : d.grade === 'good' ? '#ffd93d' : '#ff5d5d');
            if (phase === 'results' && d.roundScore !== undefined) words(ctx, '+' + d.roundScore, x, 180, 30, '#ffd93d');
            if (phase === 'over' && d.place === 'first') words(ctx, '👑', x, 172 - (calm() ? 0 : Math.abs(Math.sin(t * 5.5 + i)) * 28), 38);
            if (phase === 'over' && d.place === 'last') words(ctx, '🥄', x + 44, 260, 42);
        });
        rainfall(ctx, t, wet);
        if (round && (phase === 'count' || phase === 'watch' || phase === 'turn')) track(ctx, round, at, scene.marks);
        if (scene.banner) words(ctx, scene.banner, W / 2, 92, 56, '#fff', W - 40);
        if (scene.sub) words(ctx, scene.sub, W / 2, 130, 27, '#ffd93d', W - 40);
        if (scene.quip) words(ctx, scene.quip, W / 2, 166, 26, '#7fe9f1', W - 40);
        // the rain gauge
        oval(ctx, 910, 40, 0, 0, null, 0, null);
        ctx.fillStyle = 'rgba(18,9,40,.6)'; ctx.fillRect(W - 186, 12, 174, 22);
        ctx.fillStyle = '#4cc9ff'; ctx.fillRect(W - 183, 15, 168 * clamp(wet, 0, 1), 16);
        words(ctx, '🌧 RAIN ' + Math.round(wet * 100) + '%', W - 99, 29, 15, '#fff');
    }

    return { draw, W, H };
})();
