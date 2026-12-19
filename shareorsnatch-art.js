// What Share or Snatch draws. While everyone decides, all the pairs stand with their chests.
// Then one pair at a time takes the spotlight, the watchers lined up below with their bets. The
// picture depends only on the view and how long its phase has lasted.
const SnatchArt = (() => {
    const W = 960, H = 540, TOP = 104;
    const calm = () => typeof REDUCED !== 'undefined' && REDUCED;
    const { words, oval, shape, line, curve, ball } = KaboomArt;
    const INK = '#1a1030';
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const ease = k => k * k * (3 - 2 * k);
    const DRUM = 1.5;                                   // the drumroll before the lids come up
    const BET_MARK = { trust: '🤝', steal: '🫳', boom: '💥' };

    const faceOf = p => p.face || Kaboom.CAST[p.seat].key;
    const colorOf = p => CritterSpecies.accent(faceOf(p));

    function backdrop(ctx, t) {
        const sky = ctx.createLinearGradient(0, 0, 0, H);
        sky.addColorStop(0, '#140c38'); sky.addColorStop(.62, '#4a2370'); sky.addColorStop(1, '#a8446a');
        ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
        for (let i = 0; i < 60; i++) oval(ctx, (i * 157.3) % W, (i * 83.7) % 250, 1.4, 1.4, `rgba(255,255,255,${calm() ? .6 : .3 + .4 * Math.sin(t * 2 + i)})`, 0, null);
    }
    function ground(ctx, floor) {
        ctx.fillStyle = '#6e452c'; ctx.fillRect(0, floor, W, H - floor);
        line(ctx, [[0, floor], [W, floor]], '#e0a874', 5);
    }
    function chest(ctx, x, y, size, open) {
        ctx.save(); ctx.translate(x, y); ctx.scale(size, size);
        oval(ctx, 0, 4, 70, 11, 'rgba(10,0,30,.4)', 0, null);
        shape(ctx, [[-54, 0], [-50, -46], [50, -46], [54, 0]], '#8a5030', INK, 4);
        for (const bx of [-28, 28]) line(ctx, [[bx, -46], [bx, 0]], '#e8b830', 8);
        if (open) {
            for (let i = 0; i < 9; i++) ball(ctx, -34 + i * 8.5, -48 - (i % 3) * 6, 10, 9, ['#fff3b0', '#ffd93d', '#c99212'], 0, 2.5);
            curve(ctx, [-50, -46], [[-58, -108, 0, -112], [58, -108, 50, -46], [0, -70, -50, -46]], '#6b3a20', 4);
        } else {
            curve(ctx, [-52, -46], [[-48, -86, 0, -88], [48, -86, 52, -46], [0, -40, -52, -46]], '#a8643c', 4);
            oval(ctx, 0, -42, 9, 11, '#e8b830', 0, INK, 3);
        }
        ctx.restore();
    }
    function coin(ctx, x, y, r) { ball(ctx, x, y, r, r, ['#fff3b0', '#ffd93d', '#c99212'], 0, 2.5); }

    // every pair, deciding
    function deciding(ctx, view, pairs, me, t) {
        const w = W / pairs.length, floor = 420;
        ground(ctx, floor);
        const size = clamp(w / 480, .55, 1);
        pairs.forEach((pair, n) => {
            const two = pair.map(i => view.players[i]);
            if (me && two[1].id === me) two.reverse();
            const mid = w * (n + .5), side = Math.min(w * .3, 190);
            if (n) line(ctx, [[w * n, TOP + 30], [w * n, H]], 'rgba(255,255,255,.25)', 3);
            chest(ctx, mid, floor + 6, size * .9, false);
            two.forEach((p, i) => {
                const x = mid + (i ? side : -side);
                const pose = view.phase === 'ready' ? 'idle' : p.promised ? 'promise' : p.chosen ? 'poker' : 'ponder';
                oval(ctx, x, floor + 8, 52 * size, 11 * size, null, 0, colorOf(p), p.id === me ? 7 : 4);
                KaboomArt.critter(ctx, faceOf(p), x, floor + 6, pose, t, { scale: size * .92, seat: p.seat, look: i ? -1 : 1 });
                const head = floor - 228 * size;
                if (p.promised) words(ctx, '🤝 I promise!', x, head, 20 * size + 8, '#ffd93d', side * 1.9);
                const picked = p.choice === 'share' ? '🤲 Share' : p.choice === 'snatch' ? '🫳 Snatch' : p.chosen ? '✓' : '';
                if (picked) words(ctx, picked, x, head + 30, 18 * size + 8, p.choice ? '#fff' : '#3ccf5e');
                words(ctx, p.name, x, floor + 42, 26, colorOf(p), side * 1.8);
                words(ctx, String(p.score), x, floor + 74, 28, '#fff');
            });
        });
        // anybody with no partner this round watches from the side
        const out = view.players.filter((_, i) => !pairs.some(p => p.includes(i)));
        if (out.length && !me) words(ctx, view.chest === 'final' ? 'Watching: ' + out.map(p => p.name).join(', ') : 'Sitting this one out (+' + Snatch.SAT_OUT + '): ' + out.map(p => p.name).join(', '), W / 2, H - 12, 18, '#c9bce0', W - 40);
    }

    // one pair in the spotlight, and the watchers beneath them
    function spotlit(ctx, view, me, age, t) {
        const pair = view.pairs[view.spot].map(i => view.players[i]);
        const floor = 356, side = 250, mid = W / 2;
        const shown = (view.phase === 'reveal' && age > DRUM) || view.phase === 'over';
        const after = view.phase === 'over' ? 6 : age - DRUM;
        const takers = shown ? pair.filter(p => p.did === 'snatch').length : 0;
        for (const i of [0, 1]) {
            const x = mid + (i ? side : -side);
            const beam = ctx.createLinearGradient(0, TOP, 0, floor);
            beam.addColorStop(0, 'rgba(255,240,190,0)'); beam.addColorStop(1, 'rgba(255,240,190,.3)');
            shape(ctx, [[x - 20, TOP], [x + 20, TOP], [x + 110, floor + 10], [x - 110, floor + 10]], beam, null);
        }
        ground(ctx, floor);
        const boom = shown && takers === 2;
        if (!boom || after < .4) {
            const taker = shown && takers === 1 ? pair.findIndex(p => p.did === 'snatch') : -1;
            const k = ease(clamp(after / .9, 0, 1));
            const shake = view.phase === 'reveal' && !shown && !calm() ? Math.sin(t * 40) * (age / DRUM) * 6 : 0;
            chest(ctx, (taker < 0 ? mid : mid + (taker ? 1 : -1) * side * .62 * k) + shake, floor + 6, 1.25, shown && takers === 0);
        }
        pair.forEach((p, i) => {
            const toward = i ? -1 : 1;
            let x = mid - toward * side, pose = 'poker';
            if (shown) {
                if (takers === 0) pose = after < 1.2 ? 'offer' : 'highfive';
                else if (takers === 2) { pose = after < .4 ? 'grab' : 'boom'; if (after < .4) x += toward * side * .4 * ease(clamp(after / .4, 0, 1)); }
                else if (p.did === 'snatch') {
                    pose = after < 1.3 ? 'grab' : 'gloat';
                    x += toward * side * .5 * ease(clamp(after / .6, 0, 1)) * (after < 1.3 ? 1 : 1 - ease(clamp((after - 1.3) / .7, 0, 1)));
                } else pose = after < 1.3 ? 'offer' : 'heartbroken';
            } else if (p.promised) pose = 'promise';
            oval(ctx, mid - toward * side, floor + 8, 66, 14, null, 0, colorOf(p), p.id === me ? 8 : 5);
            KaboomArt.critter(ctx, faceOf(p), x, floor + 6, pose, t, { scale: 1.12, seat: p.seat, look: toward });
            const head = floor - 252, at = mid - toward * side;
            if (p.promised && !shown) words(ctx, '🤝 I promise!', at, head + 4, 26, '#ffd93d');
            if (shown) {
                words(ctx, p.did === 'share' ? 'SHARE' : 'SNATCH', at, head, 46, p.did === 'share' ? '#3ccf5e' : '#ff5d5d');
                if (p.promised && p.choice === 'snatch') words(ctx, '🤥 FIBBER', at, head + 36, 28, '#ff8f9f');
                if (after > .8) words(ctx, (p.gain >= 0 ? '+' : '') + p.gain, at + toward * 92, floor + 62, 30, p.gain < 0 ? '#ff5d5d' : '#ffd93d');
                if (takers === 0 && !calm()) for (let c = 0; c < 5; c++) {
                    const u = clamp((after - .2 - c * .12) / .7, 0, 1);
                    if (u > 0 && u < 1) coin(ctx, mid + (at - mid) * u, floor - 70 - Math.sin(u * Math.PI) * 110, 13);
                }
            }
            words(ctx, p.name, at, floor + 40, 32, colorOf(p), 190);
            words(ctx, String(p.score), at, floor + 70, 28, '#fff');
        });
        if (boom && after < 1.6) {
            const u = clamp(after / .35, 0, 1);
            for (let ring = 0; ring < 3; ring++) {
                const r = 30 + u * (210 - ring * 56);
                ctx.globalAlpha = clamp(1.6 - after, 0, 1);
                shape(ctx, Array.from({ length: 22 }, (_, n) => {
                    const a = n / 22 * Math.PI * 2 + ring, out = n % 2 ? r : r * .6;
                    return [mid + Math.cos(a) * out, floor - 60 + Math.sin(a) * out];
                }), ['#ff5d2a', '#ffd93d', '#fff6c2'][ring], null);
                ctx.globalAlpha = 1;
            }
            words(ctx, 'KABOOM!', mid, floor - 190, 68, '#ff7a3d');
        }
        if (view.phase === 'reveal' && !shown) words(ctx, 'DRUMROLL…', mid, floor - 170, 40 + (calm() ? 0 : Math.sin(t * 30) * 3), '#fff');

        // the watchers, and where their money is
        const watchers = view.players.filter((_, i) => !view.pairs[view.spot].includes(i));
        watchers.forEach((p, i) => {
            const x = mid + (i - (watchers.length - 1) / 2) * Math.min(150, 560 / watchers.length), y = H - 34;
            const happy = shown && p.betRight === true, sad = shown && p.betRight === false;
            KaboomArt.critter(ctx, faceOf(p), x, y, happy ? 'cheer' : sad ? 'sulk' : p.betted ? 'idle' : 'ponder', t, { scale: .33, seat: p.seat });
            words(ctx, p.name + ' · ' + p.score, x, H - 8, 17, colorOf(p), 140);
            const bubble = shown ? (p.bet ? BET_MARK[p.bet] + (p.betRight ? ' +1' : ' ✗') : '') : p.bet ? BET_MARK[p.bet] : p.betted ? '✓' : view.phase === 'bet' ? '?' : '';
            if (bubble) words(ctx, bubble, x + 40, y - 50, 22, happy ? '#3ccf5e' : sad ? '#ff8f9f' : '#fff');
        });
    }

    // `me`: a phone's own player. Everybody sees the spotlight; while deciding, you see your pair.
    function draw(ctx, view, me = null, t = view.time, quip = '') {
        const canvas = ctx.canvas;
        if (canvas.width !== W) { canvas.width = W; canvas.height = H; }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const age = Math.max(0, view.time - view.since);
        backdrop(ctx, t);
        const chestNow = Snatch.CHESTS[view.chest];
        const final = !!chestNow.final;
        const choosing = view.phase === 'ready' || view.phase === 'choose';
        if (choosing) {
            const own = view.pairs.filter(pair => pair.some(i => view.players[i].id === me));
            deciding(ctx, view, own.length ? own : view.pairs, me, t);
        } else spotlit(ctx, view, me, age, t);

        const anyBoom = view.phase === 'reveal' && age > DRUM && view.pairs[view.spot].every(i => view.players[i].did === 'snatch');
        KaboomArt.host(ctx, 912, TOP + 6, t, { scale: .44, age, mood: view.phase === 'ready' ? 'start' : view.phase === 'bet' ? 'idle' : anyBoom ? 'duck' : view.phase === 'reveal' && age > DRUM ? 'wince' : view.phase === 'over' ? 'spoon' : 'idle' });
        words(ctx, final ? 'FINAL' : `ROUND ${view.round} OF ${view.rounds - 1}`, 96, 30, 22, final ? '#ff8a2a' : '#ffd93d');
        words(ctx, chestNow.icon + ' ' + chestNow.name, W / 2, 34, final ? 36 : 30, final ? '#ffd93d' : '#fff', W - 400);
        words(ctx, chestNow.rule, W / 2, 62, 20, '#7fe9f1', W - 240);
        if (view.phase === 'ready') words(ctx, 'SHARE OR SNATCH?', W / 2, 96, 30, '#ffd93d');
        if (view.phase === 'choose') {
            const left = Math.max(0, Math.ceil(Snatch.CHOOSE - age));
            words(ctx, 'Talk it out! ' + left, W / 2, 96, left <= 5 ? 32 : 26, left <= 5 ? '#ff5d5d' : '#ffd93d');
        }
        if (view.phase === 'bet') words(ctx, 'Place your bets! ' + Math.max(0, Math.ceil(Snatch.BET - age)), W / 2, 96, 28, '#ffd93d');
        if (view.phase === 'reveal' && age > DRUM + .8) words(ctx, (view.blessed ? '🐢 Everybody shared: +3! ' : '') + quip, W / 2, 94, 24, '#fff', W - 240);
    }

    // The finishes, one at a time: the winner (or a dead heat) and the wooden spoon.
    // scene: { kind: 'win' | 'level' | 'spoon', players: [...], title, sub, line }
    function finale(ctx, scene, age, t) {
        const canvas = ctx.canvas;
        if (canvas.width !== W) { canvas.width = W; canvas.height = H; }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        backdrop(ctx, t);
        const floor = 440, still = calm();
        ground(ctx, floor);
        const shown = scene.players.slice(0, 4), wide = W / (shown.length + 1);
        if (scene.kind !== 'spoon') {
            if (!still) for (let i = 0; i < 26; i++) {                // gold falling from the sky
                const u = (age * .45 + i / 26) % 1;
                coin(ctx, (i * 137) % W, u * (floor + 40) - 30, 9);
            }
            chest(ctx, wide * .5 + 40, floor + 30, .8, true);
        }
        shown.forEach((p, i) => {
            const x = shown.length === 1 ? W / 2 : wide * (i + 1) + (scene.kind === 'spoon' ? 0 : 40);
            KaboomArt.critter(ctx, faceOf(p), x, floor + 14, scene.kind === 'spoon' ? 'heartbroken' : scene.kind === 'level' ? 'highfive' : 'gloat', t, { scale: shown.length > 2 ? .85 : 1.1, seat: p.seat });
            words(ctx, p.name, x, floor + 62, 30, colorOf(p), wide);
            words(ctx, p.score + ' gold', x, floor + 92, 24, '#fff');
            if (scene.kind === 'spoon') words(ctx, '🥄', x + 108, floor - 70 + (still ? 0 : Math.sin(age * 4) * 8), 74);
        });
        KaboomArt.host(ctx, 850, floor + 24, t, { scale: .8, age, mood: scene.kind === 'spoon' ? 'spoon' : 'cheer' });
        const drop = still ? 1 : clamp(age / .35, 0, 1);
        const top = -90 + 112 * drop;
        ctx.fillStyle = 'rgba(18,9,40,.86)'; ctx.fillRect(60, top, W - 120, 86);
        words(ctx, scene.title, W / 2, top + 48, 48, scene.kind === 'spoon' ? '#ff8bf1' : '#7fe9f1', W - 150);
        words(ctx, scene.sub, W / 2, top + 76, 21, '#ffd93d', W - 150);
        if (scene.line && age > .7) words(ctx, scene.line, W / 2, top + 126, 27, '#fff', W - 60);
    }

    return { draw, finale, DRUM, W, H };
})();
