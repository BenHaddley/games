// Everything Kaboom Critters draws. All art is original and painted here in code.
//
// draw(ctx, view, now) takes the host's view and animates from how it changes: a screen keeps its
// own memory (who just threw, who just caught, when it went off, and where every limb was last
// frame), so nothing about looks has to cross the network. `now` is seconds on this device.
const KaboomArt = (() => {
    const W = 960, H = 540, FLOOR = 430;
    const calm = () => typeof REDUCED !== 'undefined' && REDUCED;
    const INK = '#1a1030';
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

    // ── little helpers ──────────────────────────────────────────────────────
    function ink(ctx, width = 4) {
        ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        ctx.strokeStyle = INK; ctx.stroke();
    }
    function ovalPath(ctx, x, y, rx, ry, angle = 0) {
        ctx.beginPath();
        ctx.ellipse(x, y, Math.max(.1, rx), Math.max(.1, ry), angle, 0, Math.PI * 2);
    }
    function oval(ctx, x, y, rx, ry, fill, angle = 0, stroke = INK, width = 4) {
        ovalPath(ctx, x, y, rx, ry, angle);
        if (fill) { ctx.fillStyle = fill; ctx.fill(); }
        if (stroke) { ctx.lineWidth = width; ctx.strokeStyle = stroke; ctx.stroke(); }
    }
    function shape(ctx, points, fill, stroke = INK, width = 4) {
        ctx.beginPath();
        points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        if (fill) { ctx.fillStyle = fill; ctx.fill(); }
        if (stroke) { ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.strokeStyle = stroke; ctx.stroke(); }
    }
    // a path that starts at `from` and goes through [cx, cy, x, y] curves
    function curve(ctx, from, curves, fill, width = 4) {
        ctx.beginPath();
        ctx.moveTo(...from);
        for (const c of curves) ctx.quadraticCurveTo(...c);
        ctx.closePath();
        if (fill) { ctx.fillStyle = fill; ctx.fill(); }
        if (width) ink(ctx, width);
    }
    function line(ctx, points, color, width) {
        ctx.beginPath();
        points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = width; ctx.strokeStyle = color;
        ctx.stroke();
    }
    function arc(ctx, x0, y0, cx, cy, x1, y1, color = INK, width = 4) {
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(cx, cy, x1, y1);
        ctx.lineCap = 'round'; ctx.lineWidth = width; ctx.strokeStyle = color; ctx.stroke();
    }
    function words(ctx, text, x, y, size, color = '#fff', max = 0) {
        ctx.font = `900 ${size}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(3, size / 6);
        ctx.strokeStyle = INK;
        ctx.strokeText(text, x, y, max || undefined);
        ctx.fillStyle = color;
        ctx.fillText(text, x, y, max || undefined);
    }
    // round things are lit from the upper left
    function shade(ctx, x, y, rx, ry, [light, base, dark]) {
        const g = ctx.createRadialGradient(x - rx * .4, y - ry * .5, Math.min(rx, ry) * .1, x, y, Math.max(rx, ry) * 1.15);
        g.addColorStop(0, light); g.addColorStop(.45, base); g.addColorStop(1, dark);
        return g;
    }
    function ball(ctx, x, y, rx, ry, tones, angle = 0, width = 4) {
        oval(ctx, x, y, rx, ry, shade(ctx, x, y, rx, ry, tones), angle, width ? INK : null, width);
    }
    const gloss = (ctx, x, y, rx, ry, a = .28) => oval(ctx, x, y, rx, ry, `rgba(255,255,255,${a})`, -.6, null);

    // ── who is who ──────────────────────────────────────────────────────────
    // coat: [light, base, dark]. body: half width and height, and how high its middle sits.
    const LOOKS = CritterSpecies.LOOKS;
    const SOOT = { coat: ['#7b7286', '#4d4558', '#2a2533'], belly: ['#a59dae', '#857d90', '#645c70'] };

    // ── limbs ───────────────────────────────────────────────────────────────
    // From the shoulder at angle `a` (0 hangs down, π is straight up), bending at the elbow.
    function arm(ctx, look, tones, side, sx, sy, a, bend) {
        if (look.arm === 'none') return [sx, sy];
        const flat = look.arm === 'flipper' || look.arm === 'wing' || look.arm === 'fin';
        const len = flat ? 52 : look.arm === 'tiny' ? 26 : 46;
        const mx = sx + side * Math.sin(a - bend) * len * .55, my = sy + Math.cos(a - bend) * len * .55;
        const hx = mx + side * Math.sin(a + bend) * len * .5, hy = my + Math.cos(a + bend) * len * .5;
        const angle = Math.atan2(hy - my, hx - mx);
        if (flat) {
            const nx = Math.cos(angle + Math.PI / 2), ny = Math.sin(angle + Math.PI / 2);
            const wide = look.arm === 'wing' ? 19 : 13;
            curve(ctx, [sx - nx * 9, sy - ny * 9], [
                [mx - nx * wide, my - ny * wide, hx + Math.cos(angle) * 8, hy + Math.sin(angle) * 8],
                [mx + nx * wide, my + ny * wide, sx + nx * 9, sy + ny * 9]
            ], shade(ctx, mx, my, len * .5, wide, tones));
            if (look.arm === 'wing') for (let i = 0; i < 3; i++) {                  // feather tips
                const k = .5 + i * .18, out = wide * (1 - k * .75) * side * -1;
                const fx = sx + (hx - sx) * k, fy = sy + (hy - sy) * k;
                arc(ctx, fx + nx * out * .9, fy + ny * out * .9, fx + Math.cos(angle) * 10, fy + Math.sin(angle) * 10, fx + nx * out * .2, fy + ny * out * .2, INK, 2.5);
            }
            return [hx, hy];
        }
        if (look.arm === 'leg' || look.arm === 'tentacle') {
            const thick = look.arm === 'leg' ? 9 : 19, wave = look.arm === 'tentacle' ? Math.sin(a * 3 + side) * 14 : 0;
            ctx.beginPath(); ctx.moveTo(sx, sy); ctx.bezierCurveTo(mx + wave, my - wave, mx - wave, my + wave, hx, hy);
            ctx.lineCap = 'round'; ctx.lineWidth = thick + 7; ctx.strokeStyle = INK; ctx.stroke();
            ctx.lineWidth = thick; ctx.strokeStyle = tones[1]; ctx.stroke();
            ball(ctx, hx, hy, thick * .62, thick * .62, tones, 0, 2.5);
            if (look.arm === 'tentacle') for (const k of [.45, .75]) oval(ctx, sx + (hx - sx) * k, sy + (hy - sy) * k + 4, 3.5, 3.5, '#ffd6e8', 0, null);
            return [hx, hy];
        }
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(mx, my, hx, hy);
        ctx.lineCap = 'round'; ctx.lineWidth = 23; ctx.strokeStyle = INK; ctx.stroke();
        ctx.lineWidth = 15; ctx.strokeStyle = tones[1]; ctx.stroke();
        arc(ctx, sx - 2, sy - 3, mx - 3, my - 4, hx - 2, hy - 3, tones[0], 4);
        if (look.arm === 'claw') {
            for (const s of [-1, 1]) curve(ctx, [hx, hy], [
                [hx + Math.cos(angle + s * 1.2) * 30, hy + Math.sin(angle + s * 1.2) * 30, hx + Math.cos(angle + s * .2) * 34, hy + Math.sin(angle + s * .2) * 34],
                [hx + Math.cos(angle) * 18, hy + Math.sin(angle) * 18, hx, hy]], shade(ctx, hx, hy, 24, 24, tones), 3.5);
        } else if (look.arm === 'webbed') {
            for (const spread of [-.7, 0, .7]) {
                const tx = hx + Math.cos(angle + spread) * 14, ty = hy + Math.sin(angle + spread) * 14;
                line(ctx, [[hx, hy], [tx, ty]], INK, 10);
                line(ctx, [[hx, hy], [tx, ty]], tones[1], 5);
                ball(ctx, tx, ty, 5.5, 5.5, tones, 0, 2.5);
            }
            ball(ctx, hx, hy, 9, 9, tones, 0, 0);
        } else {
            ball(ctx, hx, hy, look.arm === 'tiny' ? 8 : 11.5, look.arm === 'tiny' ? 8 : 11.5, look.arm === 'hoof' ? ['#8a7a90', '#4a3c4e', '#241a2a'] : tones, 0, 3.5);
            if (look.arm === 'paw') for (const spread of [-.55, 0, .55]) oval(ctx, hx + Math.cos(angle + spread) * 6, hy + Math.sin(angle + spread) * 6, 2.3, 2.3, '#ffd2b0', 0, null);
            else if (look.arm !== 'tiny') line(ctx, [[hx, hy], [hx + Math.cos(angle) * 11, hy + Math.sin(angle) * 11]], INK, 3);   // the cleft
        }
        return [hx, hy];
    }

    function foot(ctx, key, look, side, lift, tilt, tones, clock) {
        const kind = look.feet;
        // some stand on something that is not a pair of feet: drawn once, both sides at once
        if (['tentacles', 'coil', 'fishtail', 'slime', 'crablegs'].includes(kind)) {
            if (side > 0) return;
            const w = Math.sin(clock * 3);
            if (kind === 'tentacles') for (let i = -3; i <= 3; i++) {
                if (!i) continue;
                const x = i * 18, sway = Math.sin(clock * 4 + i) * 7;
                ctx.beginPath(); ctx.moveTo(x * .6, -30); ctx.quadraticCurveTo(x + sway, 6, x * 1.35 + sway, -8);
                ctx.lineCap = 'round'; ctx.lineWidth = 21; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = 14; ctx.strokeStyle = tones[1]; ctx.stroke();
            }
            if (kind === 'coil') for (const [x, y, rx, ry] of [[0, -8, 58, 16], [2, -24, 46, 15], [-2, -40, 34, 14]]) ball(ctx, x + w * 2, y, rx, ry, tones);
            if (kind === 'fishtail') curve(ctx, [-12, -22], [[-22, -4, -52 + w * 6, 6], [-18, 4, w * 4, -6], [18, 4, 52 + w * 6, 6], [22, -4, 12, -22]], shade(ctx, 0, -8, 50, 20, tones), 4);
            if (kind === 'slime') curve(ctx, [-60, 2], [[-56, -24, -10, -22], [40, -20, 72, -2], [20, 10, -60, 2]], shade(ctx, 0, -10, 70, 20, look.belly), 4);
            if (kind === 'crablegs') for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
                const x = s * (36 + i * 9), y = -36 + i * 9, step = Math.sin(clock * 8 + i * 2 + s) * 4;
                line(ctx, [[x, y], [x + s * 30, y - 8 + step], [x + s * 38, 2 - step * .5]], INK, 10);
                line(ctx, [[x, y], [x + s * 30, y - 8 + step], [x + s * 38, 2 - step * .5]], tones[1], 5);
            }
            return;
        }
        const wide = look.body[0] > 48 && kind === 'webbed';
        const x = side * (wide ? 36 : 24), y = -6 - lift;
        if (kind === 'leg') { line(ctx, [[side * 16, -34], [x, y]], INK, 9); ball(ctx, x, y + 1, 11, 7, look.limbs || tones, 0, 3); return; }
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(side * tilt);
        const skin = look.limbs || tones;
        if (kind === 'webbed') {
            const toes = wide ? 26 : 21;
            curve(ctx, [-side * 8, -7], [
                [side * toes * .7, -12, side * toes, -3], [side * toes * .72, -1, side * toes * .86, 6],
                [side * toes * .4, 3, side * toes * .3, 9], [0, 5, -side * 10, 7], [-side * 15, -2, -side * 8, -7]
            ], shade(ctx, 0, 0, toes, 11, [skin[0], look.foot, look.foot]), 3.5);
        } else if (kind === 'talon') {
            for (const dx of [-11, 0, 11]) { oval(ctx, dx, 3, 6, 8, look.foot, 0, INK, 3); line(ctx, [[dx, 8], [dx, 12]], INK, 3); }
        } else if (kind === 'hoof') {
            ball(ctx, 0, -1, 17, 11, [skin[0], look.foot, look.foot], 0, 3.5);
            line(ctx, [[0, 2], [0, 10]], INK, 3);
        } else if (kind === 'stump') {
            ball(ctx, 0, -2, 22, 13, skin, 0, 3.5);
            for (const dx of [-11, 0, 11]) oval(ctx, dx, 6, 4.5, 3.5, '#fff1c8', 0, INK, 1.5);
        } else {
            ball(ctx, 0, 0, 19, 10, [skin[1], look.foot, look.foot], 0, 3.5);
            for (const dx of [-6, 6]) arc(ctx, dx, 3, dx + 1, 7, dx, 9, 'rgba(255,230,210,.8)', 2);
        }
        ctx.restore();
    }
    function boot(ctx, key, side, lift, color) {
        const x = side * 25;
        curve(ctx, [x - 13, -24 - lift], [
            [x, -28 - lift, x + 13, -24 - lift], [x + 12, -10 - lift, x + side * 8 + 12, -6 - lift],
            [x + side * 22, 5 - lift, x + side * 2, 7 - lift], [x - side * 18, 7 - lift, x - 13, -24 - lift]
        ], color, 3.5);
        line(ctx, [[x - 11, -18 - lift], [x + 11, -18 - lift]], 'rgba(255,255,255,.55)', 3);
    }
    function rainHat(ctx, hw, hh, hy, color) {
        ctx.save();
        ctx.translate(2, hy - hh * .86);
        ctx.rotate(-.1);
        curve(ctx, [-hw * .5, 2], [[-hw * .42, -30, 0, -30], [hw * .42, -30, hw * .5, 2], [0, 12, -hw * .5, 2]], color, 3.5);
        curve(ctx, [-hw * .78, 6], [[0, -6, hw * .78, 6], [0, 20, -hw * .78, 6]], color, 3.5);
        gloss(ctx, -hw * .2, -16, 5, 9, .45);
        ctx.restore();
    }

    function helmet(ctx, hw, hh, hy, color) {
        curve(ctx, [-hw * .86, hy - hh * .42], [[-hw * .9, hy - hh * 1.5, 0, hy - hh * 1.48], [hw * .9, hy - hh * 1.5, hw * .86, hy - hh * .42], [0, hy - hh * .8, -hw * .86, hy - hh * .42]], color, 4);
        curve(ctx, [-7, hy - hh * 1.46], [[0, hy - hh * 1.52, 7, hy - hh * 1.46], [6, hy - hh, 5, hy - hh * .76], [0, hy - hh * .8, -5, hy - hh * .76]], '#ffffff', 2);
        gloss(ctx, -hw * .45, hy - hh * 1.14, 7, 12, .5);
        for (const s of [-1, 1]) line(ctx, [[s * hw * .84, hy - hh * .4], [s * hw * .5, hy + hh * .74]], INK, 3);
    }

    // ── tails, ears and tufts, which lag behind the rest ────────────────────
    function tail(ctx, key, look, tones, swing) {
        const kind = look.tail;
        if (!kind) return;
        const rope = (points, width, color) => { line(ctx, points, INK, width + 7); line(ctx, points, color, width); };
        ctx.save();
        ctx.translate(look.body[0] * .7, -40);
        ctx.rotate(swing);
        if (kind === 'bush' || kind === 'ringed') {
            curve(ctx, [0, 6], [[46, 26, 70, -14], [86, -50, 58, -74], [52, -44, 30, -36], [10, -26, 0, 6]], shade(ctx, 42, -30, 46, 46, tones));
            if (kind === 'bush') curve(ctx, [58, -74], [[86, -50, 72, -20], [66, -36, 58, -34], [50, -48, 58, -74]], '#fff4e8', 3);
            else for (const [x, y] of [[36, -4], [58, -24], [62, -50]]) line(ctx, [[x - 12, y - 8], [x + 8, y + 4]], '#2a2030', 9);
        } else if (kind === 'curl') {
            ctx.beginPath();
            for (let i = 0; i <= 26; i++) {
                const a = i / 26 * Math.PI * 3.4, r = 11 - i * .22;
                const x = 14 + i * .7 + Math.cos(a + 3) * r, y = -10 + Math.sin(a + 3) * r;
                if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
            }
            ctx.lineCap = 'round'; ctx.lineWidth = 11; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = 5; ctx.strokeStyle = tones[1]; ctx.stroke();
        } else if (kind === 'feather') curve(ctx, [-4, 14], [[24, 14, 32, -8], [20, 2, 22, 10], [32, 14, 12, 28], [0, 30, -4, 14]], shade(ctx, 12, 10, 22, 18, tones), 3.5);
        else if (kind === 'puff') ball(ctx, 18, 6, 19, 18, ['#ffffff', '#fdf6ee', '#d8cfc4'], 0, 3.5);
        else if (kind === 'thick') curve(ctx, [-14, -4], [[30, 0, 56, 26], [76, 40, 92, 30], [70, 56, 34, 44], [0, 34, -18, 30]], shade(ctx, 30, 24, 60, 30, tones));
        else if (kind === 'stinger') curve(ctx, [0, 6], [[14, 6, 34, 24], [14, 26, 0, 22]], '#2a2030', 3);
        else if (kind === 'sting') { rope([[0, 6], [40, -8], [52, -52], [32, -78]], 15, tones[1]); curve(ctx, [32, -90], [[10, -82, 12, -66], [26, -72, 38, -70]], '#7a2f18', 3); }
        else {
            const path = kind === 'curly' ? [[0, 4], [34, 6], [48, -20], [34, -40], [20, -30], [30, -20]] : kind === 'flow' ? [[0, 0], [30, -2], [44, 24], [40, 46]]
                : kind === 'wag' ? [[0, 0], [24, -12], [34, -38]] : [[0, 4], [32, 8], [48, -14], [52, -42]];
            rope(path, kind === 'flow' ? 17 : kind === 'wag' ? 13 : 9, kind === 'flow' ? tones[2] : tones[1]);
            if (kind === 'tuft') ball(ctx, 52, -46, 11, 13, ['#8a7060', '#4a3428', '#241810'], 0, 3);
        }
        ctx.restore();
    }

    function ears(ctx, key, look, tones, hy, flick) {
        const kind = look.ears, t = look.earTone && tones !== SOOT.coat ? look.earTone : tones;
        const hw = look.head[0], hh = look.head[1];
        if (kind) for (const side of [-1, 1]) {
            ctx.save();
            const out = kind === 'side' || kind === 'jug' || kind === 'fan' || kind === 'flop';
            ctx.translate(side * (out ? hw - 6 : kind === 'long' ? 18 : 28), hy - (out ? (kind === 'flop' ? hh * .5 : 8) : hh * .66));
            ctx.rotate(side * flick * (kind === 'long' ? 1.6 : 1));
            if (kind === 'point') {
                curve(ctx, [-side * 18, 0], [[side * 2, -30, side * 24, -48], [side * 30, -20, side * 20, 12]], shade(ctx, 0, -18, 26, 34, t));
                curve(ctx, [-side * 6, -4], [[side * 6, -24, side * 18, -34], [side * 21, -16, side * 14, 2]], '#4a1c2e', 0);
            } else if (kind === 'pig') {
                curve(ctx, [-side * 16, -4], [[side * 4, -40, side * 28, -30], [side * 30, -20, side * 22, 2], [side * 20, -14, side * 14, -14]], shade(ctx, 4, -14, 26, 24, t));
                curve(ctx, [-side * 4, -8], [[side * 8, -28, side * 22, -26], [side * 20, -12, side * 10, -4]], '#f26da0', 0);
            } else if (kind === 'tuft') curve(ctx, [-side * 16, -6], [[side * 8, -20, side * 24, -40], [side * 26, -16, side * 18, 10]], shade(ctx, 4, -16, 24, 30, t));
            else if (kind === 'round' || kind === 'fluffy' || kind === 'huge') {
                const r = kind === 'huge' ? 29 : kind === 'fluffy' ? 26 : 19;
                ball(ctx, side * (kind === 'round' ? 8 : 16), -8, r, r, t);
                oval(ctx, side * (kind === 'round' ? 8 : 16), -7, r * .55, r * .55, kind === 'fluffy' ? '#ffffff' : '#c96a86', 0, null);
            } else if (kind === 'long') {
                ball(ctx, side * 6, -34, 14, 42, t, side * .14);
                oval(ctx, side * 6, -32, 6, 30, '#f7a8c4', side * .14, null);
            } else if (kind === 'flop') ball(ctx, side * 12, 24, 17, 36, t, -side * .3);
            else if (kind === 'side') { ball(ctx, side * 18, 0, 24, 12, t, side * .25); oval(ctx, side * 20, 0, 13, 5.5, '#e8a0a8', side * .25, null); }
            else if (kind === 'jug') { ball(ctx, side * 12, 4, 19, 20, t); oval(ctx, side * 13, 5, 10, 11, look.belly[1], 0, null); }
            else if (kind === 'fan') { ball(ctx, side * 28, 6, 40, 46, t, side * .2); oval(ctx, side * 30, 8, 26, 32, '#e8b0bc', side * .2, null); }
            ctx.restore();
        }
        if (look.tuft === 'duck') for (const [dx, tip] of [[-6, -10], [4, 4], [12, 18]]) arc(ctx, dx * .5, hy - hh + 4, dx + flick * 30, hy - hh - 16, tip + flick * 60, hy - hh - 20, INK, 5);
        if (look.tuft === 'curl') arc(ctx, 0, hy - hh + 2, 4 + flick * 40, hy - hh - 16, 16 + flick * 60, hy - hh - 10, INK, 5);
    }

    // ── faces ───────────────────────────────────────────────────────────────
    function eye(ctx, look, tones, x, y, rx, ry, gazeX, gazeY, pupil, shut, happy) {
        if (happy) { arc(ctx, x - rx, y + 4, x, y - ry, x + rx, y + 4, INK, 5.5); return; }
        if (shut > .95) { arc(ctx, x - rx, y, x, y + ry * .6, x + rx, y, INK, 5); return; }   // a blink
        ovalPath(ctx, x, y, rx, ry);
        ctx.fillStyle = shade(ctx, x, y, rx, ry, ['#ffffff', '#ffffff', '#cfd4ee']);
        ctx.fill(); ink(ctx, 3);
        ctx.save();
        ovalPath(ctx, x, y, rx - 1.5, ry - 1.5);
        ctx.clip();
        const px = x + gazeX * rx * .38, py = y + gazeY * ry * .34;
        oval(ctx, px, py, pupil * 1.45, pupil * 1.6, look.iris, 0, null);
        oval(ctx, px, py, pupil, pupil * 1.15, INK, 0, null);
        oval(ctx, px - pupil * .5, py - pupil * .7, pupil * .45, pupil * .45, '#ffffff', 0, null);
        oval(ctx, px + pupil * .55, py + pupil * .6, pupil * .22, pupil * .22, 'rgba(255,255,255,.8)', 0, null);
        if (shut > 0) { ctx.fillStyle = tones[1]; ctx.fillRect(x - rx, y - ry, rx * 2, ry * 2 * shut); line(ctx, [[x - rx, y - ry + ry * 2 * shut], [x + rx, y - ry + ry * 2 * shut]], INK, 3); }
        ctx.restore();
    }

    function mouth(ctx, key, pose, hy, open, clock, chatter, sad) {
        const kind = LOOKS[key].face, my = hy + 17;
        if (kind === 'beak' || kind === 'bill') {
            const wide = kind === 'bill' ? 29 : 16, tall = kind === 'bill' ? 9 : 10;
            const gap = open * 13 + chatter;
            if (gap > 2) {
                oval(ctx, 0, my - 1 + gap * .5, wide * .55, gap * .62 + 2, '#7a1536', 0, INK, 3);
                oval(ctx, 0, my + gap * .8, wide * .28, gap * .22, '#ff6f91', 0, null);
            }
            curve(ctx, [-wide, my - 5], [[-wide * .5, my - 6 - tall, 0, my - 5 - tall], [wide * .5, my - 6 - tall, wide, my - 5], [0, my + 3, -wide, my - 5]], shade(ctx, 0, my - 8, wide, tall, ['#ffd07a', '#ffa62b', '#d9731a']), 3.5);
            curve(ctx, [-wide * .72, my - 1 + gap], [[0, my + 2 + gap, wide * .72, my - 1 + gap], [0, my + 11 + gap, -wide * .72, my - 1 + gap]], '#ef8a17', 3);
            for (const s of [-1, 1]) oval(ctx, s * wide * .28, my - 10, 1.8, 1.2, INK, 0, null);
            return;
        }
        if (kind === 'owl' || kind === 'hook') {
            if (open > .2) oval(ctx, 0, my + 4, 9, 3 + open * 8, '#7a1536', 0, INK, 3);
            curve(ctx, [-11, my - 13], [[0, my - 19, 11, my - 13], [6, my - 1, 0, my + 3], [-6, my - 1, -11, my - 13]], shade(ctx, 0, my - 9, 11, 12, ['#ffd07a', '#ffa62b', '#d9731a']), 3);
            return;
        }
        if (kind === 'trunk') return;
        const wide = kind === 'wide' ? 36 : kind === 'jaws' || kind === 'croc' ? 32 : 17;
        const y = { fox: my + 7, snout: my + 11, muzzle: my + 8, ape: my + 9, long: my + 14, broad: my + 13, bignose: my + 11, croc: my + 10, jaws: my + 4 }[kind] ?? my - 2;
        if (open > .12 || chatter > 0) {
            const depth = 5 + open * 13 + chatter;
            curve(ctx, [-wide * .7, y], [[0, y - 3, wide * .7, y], [wide * .5, y + depth * 1.5, 0, y + depth * 1.5], [-wide * .5, y + depth * 1.5, -wide * .7, y]], '#7a1536', 3.5);
            oval(ctx, 0, y + depth * .95, wide * .34, depth * .3, '#ff6f91', 0, null);
            ctx.fillStyle = '#fff';
            const teeth = kind === 'wide' ? [] : [-wide * .34, wide * .08];
            for (const tx of teeth) ctx.fillRect(tx, y, wide * .26, 4 + (chatter ? Math.abs(Math.sin(clock * 40)) * 2 : 0));
        } else if (sad) arc(ctx, -wide * .6, y + 8, 0, y - 2, wide * .6, y + 8);
        else {
            arc(ctx, -wide, y - 2, 0, y + 12, wide, y - 2, INK, 4.5);
            for (const s of [-1, 1]) arc(ctx, s * wide, y - 2, s * (wide + 4), y - 3, s * (wide + 3), y - 7, INK, 3);
        }
    }

    // ── one critter ─────────────────────────────────────────────────────────
    // Standing on (x, foot). `pose`: idle | hold | catch | throw | incoming | boom | cheer | sulk
    // `anim` is that critter's memory between frames, so it moves from pose to pose.
    // Puddle Stomp adds poses (dance | stomp | zap, with `beat` and `side`) and rain gear.
    function critter(ctx, key, x, floor, pose, t, { look = 0, scale = 1, age = 9, panic = 0, seat = 0, anim = null, beat = 0, side: foot1 = 1, gear = null } = {}) {
        key = CritterSpecies.face(key);
        const who = LOOKS[key];
        const painter = { ctx, oval, ball, curve, line, arc, shade };
        // struck: it flickers between soot and itself
        const charred = pose === 'boom' || (pose === 'zap' && (calm() || Math.floor(t * 14) % 2 === 0));
        const tones = charred ? SOOT.coat : who.coat;
        const bellyTones = charred ? SOOT.belly : who.belly;
        const still = calm();
        const clock = still ? 0 : t + seat * 1.7;
        const breath = Math.sin(clock * 2.6);
        // now and then, while safe, each does its party trick
        const antic = pose === 'idle' && !still && (clock % 7) < 1.3 ? (clock % 7) / 1.3 : 0;
        const trick = antic ? Math.sin(antic * Math.PI) : 0;

        // where the body wants to be
        const want = { armL: .32, armR: .32, bend: .12, jump: 0, squash: 1 + breath * .022, lean: Math.sin(clock * 1.3) * .025, open: 0, big: 1, lid: 0, brow: 0, headX: look * 5, headTilt: look * .06 };
        const both = a => { want.armL = a; want.armR = a; };
        if (pose === 'hold') {
            both(2.72); want.bend = -.3; want.open = .85; want.big = 1.28 + panic * .2; want.brow = 1;
            if (!still) {
                want.jump = Math.abs(Math.sin(t * (9 + panic * 9))) * (5 + panic * 13);
                want.lean = Math.sin(t * 21) * .045 * (1 + panic * 1.4);
                want.armL += Math.sin(t * 15) * .13; want.armR += Math.sin(t * 15 + 2) * .13;
            }
        } else if (pose === 'incoming') {
            both(1.75); want.bend = .35; want.open = .65; want.big = 1.2; want.brow = .8; want.lean = -look * .12; want.squash = .97;
        } else if (pose === 'catch') {
            both(2.5); want.bend = -.2; want.open = .7; want.big = 1.3; want.squash = 1 - Math.max(0, .24 - age) * 1.3;
        } else if (pose === 'throw') {
            const k = clamp(age / .4, 0, 1);
            const fling = k < .25 ? -k * 4 : Math.sin((k - .25) / .75 * Math.PI);      // wind up, then let go
            const near = .5 + Math.max(0, fling) * 2.2, far = .4 - fling * .5;
            want.armL = look < 0 ? near : far; want.armR = look < 0 ? far : near;
            want.lean = fling * .24 * Math.sign(look || 1); want.open = .5; want.brow = -.7; want.squash = 1 + fling * .06;
        } else if (pose === 'cheer') {
            both(2.55 + Math.sin(t * 9 + seat) * .35); want.bend = -.25; want.open = .75; want.brow = .2;
            if (!still) {
                const hop = Math.abs(Math.sin(t * 5.5 + seat));
                want.jump = hop * 36; want.lean = Math.sin(t * 2.8 + seat) * .13; want.squash = hop < .25 ? .9 + hop * .4 : 1.04;
            }
        } else if (pose === 'boom') {
            both(1.05); want.bend = .5; want.open = .15; want.brow = .5; want.squash = .97;
            want.lean = Math.sin(clock * 3) * .09; want.headTilt = Math.sin(clock * 3 + 1) * .15;
        } else if (pose === 'dance') {
            const sway = Math.sin(beat * Math.PI);
            want.armL = .9 + sway * .8; want.armR = .9 - sway * .8; want.bend = .2; want.open = .3; want.brow = -.2;
            want.lean = sway * .13; want.jump = still ? 0 : Math.abs(sway) * 9; want.squash = 1.04 - Math.abs(sway) * .06; want.headTilt = -sway * .14;
        } else if (pose === 'stomp') {
            const k = clamp(age / .32, 0, 1), up = Math.sin(k * Math.PI);
            want.armL = foot1 < 0 ? 2.5 : .5; want.armR = foot1 > 0 ? 2.5 : .5; want.bend = -.2; want.open = .8; want.brow = -.3;
            want.jump = still ? 0 : up * 30; want.squash = k < .75 ? 1.06 : .86; want.lean = foot1 * .16; want.headTilt = -foot1 * .1;
        } else if (pose === 'zap') {
            both(2.3); want.bend = -.6; want.open = 1; want.big = 1.35; want.brow = 1;
            if (!still) { want.lean = Math.sin(t * 60) * .08; want.jump = Math.abs(Math.sin(t * 34)) * 12; }
        } else if (pose === 'ready') {                       // crouched for the off
            want.armL = .9; want.armR = .9; want.bend = -.5; want.squash = .88; want.brow = -.6; want.open = .15;
            if (!still) want.lean = Math.sin(t * 9 + seat) * .03;
        } else if (pose === 'run') {
            const s = Math.sin(beat * Math.PI);
            want.armL = .7 + s * 1.3; want.armR = .7 - s * 1.3; want.bend = -.6; want.open = .7; want.brow = -.5;
            want.jump = still ? 0 : Math.abs(s) * 14; want.lean = s * .09; want.squash = 1.03;
        } else if (pose === 'splat') {                       // flat against something that did not give
            both(2.0); want.bend = .1; want.open = 1; want.big = 1.3; want.brow = .9; want.squash = .78;
        } else if (pose === 'ponder') {                      // chin in hand, weighing it up
            want.armR = 2.15; want.bend = -.55; want.armL = .2; want.brow = .5; want.headTilt = -.14 + Math.sin(clock * 1.7) * .1;
            want.lean = Math.sin(clock * 1.2) * .05;
        } else if (pose === 'poker') {                       // hands behind the back, nothing to see here
            both(-.25); want.open = .16; want.brow = -.15; want.headTilt = Math.sin(clock * 2.1) * .12;
            want.squash = 1.02 + Math.sin(clock * 5) * .015;
        } else if (pose === 'promise') {                     // hand on heart
            want.armL = -.95; want.armR = 2.5; want.bend = -.2; want.open = .45; want.big = 1.15; want.brow = .9;
            want.headTilt = .1;
        } else if (pose === 'offer') {                       // open hands: after you
            both(1.55); want.bend = .2; want.open = .35; want.brow = .1; want.headTilt = .06 * Math.sin(clock * 3);
        } else if (pose === 'grab') {                        // a lunge for it
            const side_ = Math.sign(look || 1);
            want.armL = side_ < 0 ? 1.75 : .2; want.armR = side_ > 0 ? 1.75 : .2; want.bend = -.1;
            want.lean = side_ * .34; want.open = .6; want.brow = -.9; want.squash = .93;
        } else if (pose === 'gloat') {                       // all mine
            want.armL = 2.5 + Math.sin(t * 9) * .25; want.armR = .5; want.open = .7; want.brow = -.8;
            if (!still) { want.jump = Math.abs(Math.sin(t * 5)) * 16; want.lean = Math.sin(t * 5) * .11; }
        } else if (pose === 'heartbroken') {
            both(.02); want.bend = -.2; want.squash = .9; want.open = .8; want.big = 1.2; want.brow = 1.3; want.headTilt = .2;
            if (!still) want.lean = Math.sin(t * 22) * .025;
        } else if (pose === 'highfive') {
            const side_ = Math.sign(look || 1), slap = Math.abs(Math.sin(t * 5));
            want.armL = side_ < 0 ? 2.2 + slap * .3 : .6; want.armR = side_ > 0 ? 2.2 + slap * .3 : .6; want.bend = -.2;
            want.lean = side_ * .14; want.open = .8; want.brow = .1; want.jump = still ? 0 : slap * 20;
        } else if (pose === 'sulk') {
            both(.05); want.squash = .93; want.lid = .42; want.brow = .9; want.headTilt = .12;
        } else if (antic) {
            want.brow = -.5;
            const trick_ = who.trick;
            if (trick_ === 'waddle') { want.lean = Math.sin(antic * Math.PI * 4) * .16; both(.35 + trick * 1.1); }
            if (trick_ === 'pounce') { want.jump = trick * 30; want.open = trick * .7; }
            if (trick_ === 'puff') { want.squash = 1 + trick * .22; want.open = 0; }
            if (trick_ === 'shimmy') { want.lean = Math.sin(antic * Math.PI * 6) * .11; want.armR = .4 + trick * 2.2; }
            if (trick_ === 'jiggle') { want.squash = 1 - Math.abs(Math.sin(antic * Math.PI * 3)) * .15; both(.35 + trick); }
            if (trick_ === 'tilt') { want.headTilt = Math.sin(antic * Math.PI * 2) * .42; both(.35 + trick * .9); }
        }

        // ease towards it, unless this is a one-off picture
        let now = want;
        if (anim) {
            const dt = clamp(t - (anim.t ?? t), 0, .1);
            const k = anim.pose && dt ? 1 - Math.exp(-dt * 17) : 1;
            anim.pose ||= {};
            for (const part of Object.keys(want)) anim.pose[part] = (anim.pose[part] ?? want[part]) + (want[part] - (anim.pose[part] ?? want[part])) * k;
            anim.t = t;
            now = anim.pose;
        }

        const [bw, bh, by] = who.body, [hw, hh] = who.head, hy = who.headY;
        ctx.save();
        ctx.translate(x, floor);
        ctx.scale(scale, scale);
        oval(ctx, 0, 3, (bw + 18) * (1 - now.jump / 180), 12 * (1 - now.jump / 160), 'rgba(10,0,30,.4)', 0, null);
        ctx.translate(0, -now.jump);
        ctx.rotate(now.lean);
        ctx.scale(2 - now.squash, now.squash);

        const running = pose === 'hold' && !still;
        const metrics = { bw, bh, by, hw, hh, hy, t: clock };
        const limbTones = who.limbs && !charred ? who.limbs : tones;
        CritterSpecies.behind(painter, who, tones, metrics);
        tail(ctx, key, who, tones, still ? 0 : Math.sin(clock * (pose === 'hold' ? 13 : 3)) * (pose === 'hold' ? .3 : .18));
        for (const side of [-1, 1]) {
            const step = running ? Math.max(0, Math.sin(t * 17 + side * 1.6)) : 0;
            const raised = pose === 'stomp' && side === foot1 ? Math.sin(clamp(age / .32, 0, 1) * Math.PI) * 26 : 0;
            foot(ctx, key, who, side, step * 12 + raised, step * -.25 + (now.jump > 8 ? .3 : 0), tones, clock);
            const stride = pose === 'run' ? Math.max(0, Math.sin(beat * Math.PI) * side) * 22 : 0;
            if (stride) foot(ctx, key, who, side, stride, side * -.3, tones, clock);
            if (gear && gear.kind !== 'helmet') boot(ctx, key, side, step * 12 + raised, gear);
        }
        if (CritterSpecies.has(who, 'thighs')) for (const side of [-1, 1]) ball(ctx, side * 44, -30, 21, 26, tones, side * .5);

        ball(ctx, 0, -by, bw, bh, tones);
        oval(ctx, 0, -by + bh * .2, bw * .68, bh * .66, shade(ctx, 0, -by + bh * .2, bw * .68, bh * .66, bellyTones), 0, null);
        CritterSpecies.body(painter, who, tones, metrics);
        gloss(ctx, -bw * .45, -by - bh * .45, bw * .18, bh * .24);

        // arms go behind the head unless they are up
        const shoulders = [[-1, now.armL], [1, now.armR]];
        const drawArms = up => {
            for (const [side, a] of shoulders) if ((a > 1.4) === up) arm(ctx, who, limbTones, side, side * (bw - 9), -by - bh * .25, a, now.bend * side * side);
        };
        drawArms(false);

        // head
        ctx.save();
        ctx.translate(now.headX, hy + 40);
        ctx.rotate(now.headTilt);
        ctx.translate(0, -(hy + 40));
        const lag = still ? 0 : Math.sin(clock * 2.6 - 1) * .05 + (pose === 'hold' ? Math.sin(t * 21 - 1) * .14 : 0) - now.lean * .8;
        ears(ctx, key, who, tones, hy, lag);
        if (CritterSpecies.has(who, 'bumps')) for (const side of [-1, 1]) ball(ctx, side * 29, hy - 30, 24, 24, tones);
        if (CritterSpecies.has(who, 'cheeks')) for (const side of [-1, 1]) curve(ctx, [side * 36, hy - 14], [[side * 52, hy + 4, side * 66, hy + 14], [side * 50, hy + 16, side * 52, hy + 28], [side * 30, hy + 34, side * 12, hy + 24]], shade(ctx, side * 40, hy + 8, 26, 26, tones));
        ball(ctx, 0, hy, hw, hh, who.headTone && !charred ? who.headTone : tones);
        if (pose !== 'boom') {
            CritterSpecies.headMarks(painter, who, tones, metrics);
            const muzzle = (rx, ry, y) => oval(ctx, 0, y, rx, ry, shade(ctx, 0, y, rx, ry, who.belly), 0, null);
            if (who.face === 'fox') curve(ctx, [-hw * .92, hy + 4], [[-22, hy + 2, 0, hy - 6], [22, hy + 2, hw * .92, hy + 4], [30, hy + 34, 0, hy + 39], [-30, hy + 34, -hw * .92, hy + 4]], shade(ctx, 0, hy + 18, 42, 24, who.belly), 0);
            if (who.face === 'muzzle' || who.face === 'bignose') muzzle(25, 19, hy + 19);
            if (who.face === 'ape') { for (const s_ of [-1, 1]) muzzle_at(s_); muzzle(30, 21, hy + 18); }
            if (who.face === 'long') muzzle(29, 25, hy + 23);
            if (who.face === 'broad') muzzle(37, 22, hy + 24);
            if (who.face === 'croc') muzzle(40, 20, hy + 24);
            if (who.face === 'jaws') muzzle(hw * .8, hh * .55, hy + 18);
            if (who.face === 'owl') for (const side of [-1, 1]) oval(ctx, side * 20, hy - 6, 24, 25, shade(ctx, side * 20, hy - 6, 24, 25, who.belly), 0, tones[2], 2.5);
            function muzzle_at(s_) { oval(ctx, s_ * 17, hy - 7, 20, 22, who.belly[1], 0, null); }
        }
        gloss(ctx, -hw * .5, hy - hh * .52, hw * .17, hh * .2);
        if (pose === 'boom') {
            for (let i = -3; i <= 3; i++) curve(ctx, [i * 11 - 6, hy - hh * .75], [[i * 17, hy - hh - 30 - (i & 1) * 12, i * 17 + 2, hy - hh - 26 - (i & 1) * 10], [i * 14, hy - hh - 4, i * 11 + 6, hy - hh * .75]], tones[2], 3);
            for (const [sx, sy, r] of [[-26, hy + 14, 9], [30, hy - 4, 7], [8, hy - 26, 5]]) oval(ctx, sx, sy, r, r * .7, 'rgba(20,10,30,.45)', .4, null);
        }

        // eyes and brows
        const frog = CritterSpecies.has(who, 'bumps') && who.face === 'wide', owl = who.face === 'owl';
        const stalks = CritterSpecies.has(who, 'stalks');
        const eyeY = stalks ? hy - hh - 18 : frog ? hy - 31 : hy - 8, eyeX = stalks ? 24 : frog ? 29 : owl ? 20 : 17;
        if (stalks) for (const side of [-1, 1]) { line(ctx, [[side * 16, hy - hh * .7], [side * 24, eyeY + 6]], INK, 13); line(ctx, [[side * 16, hy - hh * .7], [side * 24, eyeY + 6]], tones[1], 7); }
        const base = owl ? [15, 16] : [12, 14];
        const blink = !still && (clock % 3.4) < .14 && pose !== 'hold' ? 1 : 0;
        const gazeY = pose === 'hold' ? -.95 : pose === 'sulk' || pose === 'heartbroken' ? .9 : pose === 'ponder' || pose === 'poker' ? -.85 : .15;
        const gazeX = pose === 'hold' ? (still ? 0 : Math.sin(t * 29) * .2) : pose === 'ponder' || pose === 'poker' ? (still ? 0 : Math.sin(clock * 1.4)) : clamp(look, -1, 1) * .9;
        const small = pose === 'hold' || pose === 'incoming' || pose === 'catch';
        for (const side of [-1, 1]) {
            const dizzy = pose === 'boom';
            eye(ctx, who, tones, side * eyeX, eyeY, base[0] * now.big, base[1] * now.big,
                dizzy ? Math.cos(clock * 7 + side) : gazeX, dizzy ? Math.sin(clock * 7 + side) : gazeY,
                small ? 3.6 : owl ? 7 : 5.6, Math.max(blink, now.lid), pose === 'cheer' || pose === 'highfive' || pose === 'gloat');
            if (pose !== 'cheer' && pose !== 'highfive') {
                const top = eyeY - base[1] * now.big - 7, tip = now.brow * 7;
                line(ctx, [[side * (eyeX - 11), top - tip], [side * (eyeX + 10), top + tip * .5]], INK, 4.5);
            }
        }
        const nose = (y, rx, ry) => { ball(ctx, 0, y, rx, ry, ['#6a4a6a', '#2a1630', '#140d1f'], 0, 0); oval(ctx, -rx * .3, y - ry * .35, rx * .28, ry * .25, 'rgba(255,255,255,.7)', 0, null); };
        if (who.face === 'fox') nose(hy + 13, 9, 6.5);
        if (who.face === 'muzzle') nose(hy + 12, 9, 7);
        if (who.face === 'bignose') nose(hy + 9, 13, 17);
        if (who.face === 'ape' || who.face === 'long' || who.face === 'broad') for (const side of [-1, 1]) oval(ctx, side * 9, hy + (who.face === 'ape' ? 14 : 20), 3.5, 4.5, INK, 0, null);
        if (who.face === 'croc') for (const side of [-1, 1]) ball(ctx, side * 15, hy + 12, 9, 7, tones, 0, 3);
        if (who.face === 'snout') {
            ball(ctx, 0, hy + 11, 21, 14, [who.coat[0], who.coat[1], who.coat[2]], 0, 3);
            for (const side of [-1, 1]) oval(ctx, side * 7.5, hy + 11, 3.4, 5.4, '#4a1630', side * .2, null);
        }
        if (who.face === 'trunk') {
            const curl = still ? 0 : Math.sin(clock * 2) * 10 + (pose === 'cheer' || pose === 'hold' ? -46 : 0);
            ctx.beginPath(); ctx.moveTo(0, hy + 6); ctx.bezierCurveTo(0, hy + 40, 4, hy + 62, 30 + curl * .3, hy + 54 + curl);
            ctx.lineCap = 'round'; ctx.lineWidth = 27; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = 19; ctx.strokeStyle = tones[1]; ctx.stroke();
        }
        if (pose !== 'boom') for (const side of [-1, 1]) oval(ctx, side * (frog ? 40 : 32), hy + (frog ? 2 : 10), 9, 5.5, 'rgba(255,80,130,.32)', 0, null);
        const chatter = pose === 'hold' && !still ? Math.abs(Math.sin(t * 32)) * panic * 6 : 0;
        mouth(ctx, key, pose, hy, now.open, clock, chatter, pose === 'sulk' || pose === 'boom');
        const extras = { ...metrics, t: clock, open: now.open, mouthY: hy + (who.face === 'long' || who.face === 'broad' ? 29 : who.face === 'snout' || who.face === 'fox' || who.face === 'muzzle' ? 24 : 17) };
        CritterSpecies.front(painter, who, tones, extras);
        CritterSpecies.crown(painter, who, tones, extras);
        // a raspberry, from those who are safe for now
        if (antic > .35 && antic < .82 && (frog || who.trick === 'pounce') && who.face !== 'trunk') {
            curve(ctx, [look * 6 - 9, hy + (frog ? 22 : 32)], [[look * 10 - 11, hy + 48 + Math.sin(t * 40) * 3, look * 9, hy + 47], [look * 10 + 11, hy + 48 - Math.sin(t * 40) * 3, look * 6 + 9, hy + (frog ? 22 : 32)]], '#ff6f91', 3);
        }
        if (gear) (gear.kind === 'helmet' ? helmet : rainHat)(ctx, hw, hh, hy, gear.color || gear);
        ctx.restore();
        drawArms(true);

        if (pose === 'heartbroken') for (const side of [-1, 1]) for (let i = 0; i < 2; i++) {
            const fall = still ? i / 2 : (t * 1.3 + i / 2 + side * .2) % 1;
            const dx = side * (20 + fall * 10), dy = hy + 6 + fall * 66;
            curve(ctx, [dx, dy - 9], [[dx + 7, dy + 3, dx, dy + 5], [dx - 7, dy + 3, dx, dy - 9]], '#9fe3ff', 2);
        }
        if (pose === 'ponder' && !still) words(ctx, '?', 46, hy - hh - 8 + Math.sin(t * 4 + seat) * 5, 32, '#ffd93d');
        if (pose === 'poker' && !still && Math.sin(t * 2 + seat) > 0) words(ctx, '♪', 52 + Math.sin(t * 3) * 6, hy - 6 - ((t * 24) % 30), 26, '#ffffff');
        if (pose === 'promise') { ctx.globalAlpha = .9; ball(ctx, 0, hy - hh - 30, 24, 7, ['#fff3b0', '#ffd93d', '#c99212'], 0, 3); ctx.globalAlpha = 1; }
        if (pose === 'highfive' && !still) for (let i = 0; i < 3; i++) {
            const up = (t * .9 + i / 3) % 1;
            words(ctx, '♥', Math.sign(look || 1) * 40 + Math.sin(up * 8 + i) * 14, hy - hh - up * 60, 24 * (1 - up * .4), '#ff6f91');
        }
        if (pose === 'gloat') {                             // the sack of loot, held high
            const sx = -58, sy = hy - 30 + Math.sin(t * 9) * 5;
            curve(ctx, [sx - 8, sy - 20], [[sx - 40, sy + 6, sx - 24, sy + 26], [sx, sy + 36, sx + 24, sy + 24], [sx + 40, sy + 4, sx + 8, sy - 20], [sx, sy - 12, sx - 8, sy - 20]], shade(ctx, sx, sy + 6, 30, 28, ['#d6b07a', '#a87c46', '#6b4a24']), 4);
            line(ctx, [[sx - 10, sy - 19], [sx + 10, sy - 19]], '#e8b830', 6);
            words(ctx, '$', sx, sy + 16, 26, '#ffd93d');
        }

        // sweat, smoke and stars
        if (pose === 'hold' && !still) for (let i = 0; i < 2 + panic * 5; i++) {
            const p = (t * (1.4 + i * .1) + i * .37) % 1, side = i % 2 ? 1 : -1;
            const dx = side * (52 + p * 38), dy = hy - 26 + p * p * 60;
            curve(ctx, [dx, dy - 11], [[dx + 8, dy + 3, dx, dy + 6], [dx - 8, dy + 3, dx, dy - 11]], '#9fe3ff', 2);
        }
        if (pose === 'boom') {
            for (let i = 0; i < 5; i++) {
                const p = still ? i / 5 : (t * .45 + i / 5) % 1;
                oval(ctx, -24 + i * 12 + Math.sin(p * 9 + i) * 10, hy - hh - 6 - p * 92, 8 + p * 19, 8 + p * 19, `rgba(196,188,208,${.5 * (1 - p)})`, 0, null);
            }
            for (let i = 0; i < 4; i++) {
                const a = clock * 4 + i * Math.PI / 2;
                words(ctx, '★', Math.cos(a) * (hw + 14), hy - hh + 4 + Math.sin(a) * 13, 20 + Math.sin(a) * 5, '#ffd93d');
            }
        }
        ctx.restore();
    }

    // ── the bomb ────────────────────────────────────────────────────────────
    // `heat` 0..1 is only how long this round has gone on: the fuse itself is a secret.
    function bomb(ctx, x, y, t, heat, spin = 0, size = 1) {
        const still = calm();
        const throb = still ? 0 : Math.sin(t * (6 + heat * 20)) * (.03 + heat * .09);
        ctx.save();
        ctx.translate(x + (still ? 0 : Math.sin(t * 40) * heat * 3), y);
        const glow = ctx.createRadialGradient(0, 0, 20, 0, 0, 66 + heat * 24);
        glow.addColorStop(0, `rgba(255,${120 - heat * 80},40,${.18 + heat * .32})`); glow.addColorStop(1, 'rgba(255,80,40,0)');
        oval(ctx, 0, 0, 90, 90, glow, 0, null);
        ctx.rotate(spin);
        ctx.scale(size * (1 + throb), size * (1 - throb * .6));
        ball(ctx, 0, 0, 31, 31, [`rgb(${150 + heat * 100},${110 - heat * 40},160)`, `rgb(${44 + heat * 130},28,58)`, '#0d0718'], 0, 4);
        gloss(ctx, -11, -13, 8, 5, .6);
        oval(ctx, 16, 14, 4, 3, 'rgba(255,255,255,.18)', 0, null);
        curve(ctx, [4, -33], [[14, -36, 23, -28], [22, -20, 16, -17], [6, -20, -1, -26]], shade(ctx, 12, -26, 14, 10, ['#d8d0e8', '#8a809c', '#4a4260']), 3);
        ctx.beginPath(); ctx.moveTo(14, -30); ctx.bezierCurveTo(22, -48, 30, -52, 42, -40);
        ctx.lineWidth = 7; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = 3.5; ctx.strokeStyle = '#d9ac68'; ctx.stroke();
        // it has a face, and it is enjoying this
        const squint = heat * 3;
        for (const side of [-1, 1]) {
            oval(ctx, side * 10, 0, 6.5, 7.5 - squint * .5, '#fff', 0, null);
            oval(ctx, side * 9, 1, 2.8, 3.4, INK, 0, null);
            line(ctx, [[side * 3, -8 + squint], [side * 17, -11 - squint]], '#fff', 3);
        }
        curve(ctx, [-12, 13], [[0, 12, 12, 13], [0, 22 + heat * 9, -12, 13]], '#fff', 2);
        line(ctx, [[-4, 14], [-4, 19]], INK, 1.5); line(ctx, [[4, 14], [4, 19]], INK, 1.5);
        if (!still) for (let i = 0; i < 11; i++) {
            const a = t * 13 + i * .57, r = 8 + ((t * 40 + i * 5) % 16);
            line(ctx, [[42 + Math.cos(a) * 5, -40 + Math.sin(a) * 5], [42 + Math.cos(a) * r, -40 + Math.sin(a) * r]], i % 3 ? '#ffd93d' : '#ff7a2a', 2.5);
        }
        oval(ctx, 42, -40, 6.5, 6.5, '#fff6c2', 0, null);
        ctx.restore();
    }

    // ── the host ────────────────────────────────────────────────────────────
    // An old tortoise in gold spectacles runs all three games. Nobody can be him: players are the
    // animals above. mood: idle | dance | stomp | light | duck | wince | start | cheer | spoon
    function host(ctx, x, floor, t, { beat = 0, mood = 'idle', age = 9, side = 1, scale = 1, look = 0, umbrella = false } = {}) {
        const still = calm();
        const sway = mood === 'dance' && !still ? Math.sin(beat * Math.PI) : 0;
        const hop = mood === 'stomp' && !still ? Math.sin(clamp(age / .3, 0, 1) * Math.PI) * 24
            : mood === 'cheer' && !still ? Math.abs(Math.sin(t * 6)) * 14 : 0;
        const hiding = mood === 'duck' || mood === 'wince';
        ctx.save();
        ctx.translate(x, floor);
        ctx.scale(scale, scale);
        oval(ctx, 0, 4, 78, 13, 'rgba(20,10,30,.35)', 0, null);
        ctx.translate(sway * 10 + (mood === 'duck' && !still ? Math.sin(t * 40) * 2 : 0), -hop);
        ctx.rotate(sway * .08 + (mood === 'stomp' ? side * .12 : 0));
        const nod = mood === 'duck' ? 34 : mood === 'wince' ? 20 : (still ? 0 : Math.sin(t * 3) * 2) + (mood === 'stomp' ? 6 : 0);
        const face = () => {
            ball(ctx, 0, -130 + nod, 33, 31, ['#dcefa6', '#a6c962', '#66863a']);
            for (const s of [-1, 1]) {
                if (hiding) arc(ctx, s * 13 - 9, -136 + nod, s * 13, -129 + nod, s * 13 + 9, -136 + nod, INK, 4);
                else {
                    oval(ctx, s * 13, -136 + nod, 11, 12, '#fff', 0, INK, 3);
                    oval(ctx, s * 13 + sway * 3 + look * 4, -134 + nod, 4.5, 5, INK, 0, null);
                }
                oval(ctx, s * 13, -136 + nod, 14, 14, null, 0, '#ffd93d', 3);                     // spectacles
                arc(ctx, s * 3, -150 + nod - (mood === 'wince' ? 4 : 0), s * 15, -158 + nod, s * 25, -148 + nod, '#f4f4f4', 6);   // eyebrows
            }
            arc(ctx, -12, -116 + nod, 0, hiding ? -122 + nod : mood === 'stomp' || mood === 'cheer' ? -102 + nod : -108 + nod, 12, -116 + nod);
        };
        for (const s of [-1, 1]) ball(ctx, s * 34, -12 - (mood === 'stomp' && s === side ? hop * .7 : 0), 20, 16, ['#c7e08a', '#8fb550', '#55752c']);
        if (hiding) face();                                  // head drawn in behind the shell
        ball(ctx, 0, -62, 66, 56, ['#d9a35f', '#a8692f', '#673a17']);
        for (const [dx, dy] of [[0, -20], [-30, -2], [30, -2], [0, 18]]) {
            const hex = Array.from({ length: 6 }, (_, i) => [dx + Math.cos(i * Math.PI / 3) * 17, -66 + dy + Math.sin(i * Math.PI / 3) * 15]);
            shape(ctx, hex, 'rgba(255,220,160,.25)', '#673a17', 3);
        }
        if (!hiding) face();
        // what he has in his hand
        ctx.save();
        ctx.translate(58, -66);
        if (mood === 'light') {                              // a long match, for the fuse
            ctx.rotate(.5 + (still ? 0 : Math.sin(t * 7) * .08));
            line(ctx, [[0, 14], [20, -58]], INK, 10); line(ctx, [[0, 14], [20, -58]], '#e8c48a', 5);
            curve(ctx, [20, -84], [[34, -68, 26, -58], [14, -56, 12, -66], [12, -74, 20, -84]], '#ff8a2a', 3);
            oval(ctx, 20, -66, 4, 7, '#fff3b0', 0, null);
        } else if (mood === 'start') {                       // a chequered flag
            ctx.rotate(age < .4 ? -.2 + age * 3 : -.25);
            line(ctx, [[0, 18], [10, -90]], INK, 10); line(ctx, [[0, 18], [10, -90]], '#d8d0e8', 5);
            for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) shape(ctx, [[10 + c * 15, -90 + r * 13], [25 + c * 15, -90 + r * 13], [25 + c * 15, -77 + r * 13], [10 + c * 15, -77 + r * 13]], (r + c) % 2 ? '#ffffff' : '#241a2e', INK, 1.5);
        } else if (mood === 'spoon') {
            ctx.rotate(.25 + (still ? 0 : Math.sin(t * 4) * .15));
            line(ctx, [[0, 18], [8, -56]], INK, 16); line(ctx, [[0, 18], [8, -56]], '#b5773c', 10);
            ball(ctx, 11, -76, 19, 26, ['#e0a866', '#b5773c', '#7a4a20'], .1, 4);
            oval(ctx, 11, -77, 10, 16, '#8f5a2b', .1, null);
        } else if (umbrella && !hiding) {                    // a leaf umbrella, for the rain dance
            ctx.rotate(mood === 'stomp' ? -.5 : mood === 'cheer' ? -.3 : sway * .45);
            line(ctx, [[0, 20], [14, -86]], INK, 10); line(ctx, [[0, 20], [14, -86]], '#c89b5a', 5);
            curve(ctx, [-34, -78], [[2, -140, 66, -88], [42, -96, 30, -80], [16, -98, 2, -74], [-14, -92, -34, -78]], shade(ctx, 14, -96, 50, 30, ['#b6f07a', '#56b84a', '#2c7a36']), 4);
            line(ctx, [[14, -112], [14, -84]], '#2c7a36', 3);
        }
        ctx.restore();
        ctx.restore();
    }

    // ── the fairground ──────────────────────────────────────────────────────
    function stage(ctx, t) {
        const still = calm();
        const sky = ctx.createLinearGradient(0, 0, 0, FLOOR);
        sky.addColorStop(0, '#140c38'); sky.addColorStop(.6, '#43206c'); sky.addColorStop(1, '#b84a6c');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, W, H);
        for (let i = 0; i < 70; i++) {
            const x = (i * 157.3) % W, y = (i * 83.7) % 260, r = i % 9 ? 1.3 : 2.3;
            oval(ctx, x, y, r, r, `rgba(255,255,255,${still ? .6 : .3 + .4 * Math.sin(t * 2 + i)})`, 0, null);
        }
        const moon = ctx.createRadialGradient(830, 92, 30, 830, 92, 110);
        moon.addColorStop(0, 'rgba(255,234,168,.35)'); moon.addColorStop(1, 'rgba(255,234,168,0)');
        oval(ctx, 830, 92, 110, 110, moon, 0, null);
        ball(ctx, 830, 92, 40, 40, ['#fffbe0', '#ffeaa8', '#e8c878'], 0, 0);
        for (const [dx, dy, r] of [[-12, -8, 8], [10, 12, 6], [14, -14, 4]]) oval(ctx, 830 + dx, 92 + dy, r, r, 'rgba(180,140,80,.28)', 0, null);
        // a big wheel, lit up, and the tents under it
        ctx.save();
        ctx.translate(150, 262);
        ctx.rotate(still ? 0 : t * .12);
        ctx.strokeStyle = 'rgba(20,10,45,.8)'; ctx.lineWidth = 5;
        for (const r of [118, 96]) { ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke(); }
        for (let i = 0; i < 8; i++) {
            const a = i * Math.PI / 4;
            line(ctx, [[0, 0], [Math.cos(a) * 118, Math.sin(a) * 118]], 'rgba(20,10,45,.8)', 4);
            oval(ctx, Math.cos(a) * 118, Math.sin(a) * 118, 13, 13, ['#ff8a3d', '#4cc9ff', '#5fe06a', '#ffd93d'][i % 4], 0, null);
        }
        ctx.restore();
        for (let i = 0; i < 6; i++) {
            const x = 90 + i * 172 + (i % 2) * 24, top = 292 + (i % 3) * 16;
            shape(ctx, [[x - 78, FLOOR], [x - 66, top + 46], [x, top], [x + 66, top + 46], [x + 78, FLOOR]], '#2b1650', null);
            for (let s = -2; s <= 2; s += 2) shape(ctx, [[x, top], [x + s * 20 - 10, top + 46], [x + s * 20 + 10, top + 46]], 'rgba(255,93,143,.22)', null);
            oval(ctx, x, top - 4, 4, 4, '#ffd93d', 0, null);
        }
        // the crowd, bobbing
        for (let i = 0; i < 34; i++) {
            const x = i * 30 + 4, y = FLOOR - 14 - (i * 7 % 3) * 6 - (still ? 0 : Math.abs(Math.sin(t * 3 + i * 1.3)) * 5);
            oval(ctx, x, y, 11, 11, '#1d0e3a', 0, null);
            oval(ctx, x, y + 22, 17, 18, '#1d0e3a', 0, null);
            if (i % 5 === 0) line(ctx, [[x + 12, y + 14], [x + 20, y - 12]], '#1d0e3a', 7);
        }
        // strings of lights
        for (const [drop, shift] of [[30, 0], [54, 26]]) {
            ctx.beginPath();
            for (let x = 0; x <= W; x += 20) ctx.lineTo(x, drop + Math.abs(Math.sin((x + shift) / 150)) * 22);
            ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(10,5,25,.8)'; ctx.stroke();
            for (let x = 14; x < W; x += 46) {
                const y = drop + Math.abs(Math.sin((x + shift) / 150)) * 22 + 6, on = still || Math.sin(t * 4 + x) > -.4;
                const color = ['#ff5d8f', '#ffd93d', '#4cc9ff', '#5fe06a'][(x / 46 | 0) % 4];
                if (on) oval(ctx, x, y, 11, 11, color + '33', 0, null);
                oval(ctx, x, y, 4.5, 6, on ? color : '#5a4a70', 0, INK, 1.5);
            }
        }
        const boards = ctx.createLinearGradient(0, FLOOR, 0, H);
        boards.addColorStop(0, '#a56c46'); boards.addColorStop(1, '#4e2e20');
        ctx.fillStyle = boards; ctx.fillRect(0, FLOOR - 8, W, H - FLOOR + 8);
        ctx.fillStyle = 'rgba(40,18,10,.45)';
        for (let y = FLOOR + 16; y < H; y += 26) ctx.fillRect(0, y, W, 3);
        for (let i = 0; i < 22; i++) ctx.fillRect((i * 97) % W, FLOOR + (i % 4) * 26 + 16, 3, 26);
        ctx.fillStyle = '#e0a874'; ctx.fillRect(0, FLOOR - 8, W, 5);
    }
    function spotlight(ctx, x, color) {
        const beam = ctx.createLinearGradient(0, 0, 0, FLOOR);
        beam.addColorStop(0, color + '00'); beam.addColorStop(1, color + '55');
        shape(ctx, [[x - 18, 0], [x + 18, 0], [x + 96, FLOOR + 6], [x - 96, FLOOR + 6]], beam, null);
    }
    function firework(ctx, x, y, age, color) {
        for (let i = 0; i < 16; i++) {
            const a = i / 16 * Math.PI * 2, r = 70 * Math.sqrt(age);
            const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r + age * age * 40;
            ctx.globalAlpha = Math.max(0, 1 - age);
            line(ctx, [[px, py], [px - Math.cos(a) * 9, py - Math.sin(a) * 9]], color, 3.5);
            ctx.globalAlpha = 1;
        }
    }

    const sizeFor = count => count > 4 ? .78 : count > 3 ? 1 : 1.12;
    const spots = count => Array.from({ length: count }, (_, i) => W / count * (i + .5));

    // ── a screen's memory of what has been happening ────────────────────────
    const memory = new WeakMap();
    function remember(ctx, view, now) {
        let m = memory.get(ctx);
        if (!m || view.time < m.time - 1) memory.set(ctx, m = { time: view.time, threwAt: -9, thrower: -1, caughtAt: -9, catcher: -1, boomAt: -9, phase: '', flight: false, anims: [], trail: [] });
        if (view.flight && !m.flight) { m.thrower = view.flight.from; m.threwAt = now; m.trail = []; }
        if (!view.flight && m.flight && view.phase === 'live') { m.catcher = view.holder; m.caughtAt = now; }
        if (view.phase === 'boom' && m.phase !== 'boom') m.boomAt = now;
        m.flight = !!view.flight;
        m.phase = view.phase;
        m.time = view.time;
        return m;
    }

    function prepare(ctx) {
        const canvas = ctx.canvas;
        if (canvas.width !== W) { canvas.width = W; canvas.height = H; }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
    }

    function draw(ctx, view, now, me = null) {
        prepare(ctx);
        const m = remember(ctx, view, now);
        const xs = spots(view.players.length);
        const size = sizeFor(view.players.length);
        const since = now - m.boomAt;
        const booming = view.phase === 'boom';
        ctx.save();
        if (booming && since < .6 && !calm()) ctx.translate(Math.sin(since * 90) * (.6 - since) * 34, Math.cos(since * 71) * (.6 - since) * 26);
        stage(ctx, now);
        const heat = Math.min(1, view.lit / 26);
        const best = view.phase === 'over' ? Math.max(...view.players.map(p => p.score)) : null;
        const worst = view.phase === 'over' ? Math.min(...view.players.map(p => p.score)) : null;
        const bombAt = view.flight ? view.flight.to : view.holder;
        if (view.phase === 'live' || view.phase === 'ready') spotlight(ctx, xs[bombAt], CritterSpecies.accent(view.players[bombAt].face || Kaboom.CAST[view.players[bombAt].seat].key));
        if (view.phase === 'over' && !calm()) for (let i = 0; i < 3; i++) {
            const age = (now * .7 + i / 3) % 1, turn = Math.floor(now * .7 + i / 3);
            firework(ctx, 180 + ((turn * 233 + i * 300) % 620), 110 + (turn * 71 + i * 40) % 90, age, ['#ff5d8f', '#ffd93d', '#4cc9ff'][i]);
        }

        view.players.forEach((p, i) => {
            const cast = Kaboom.CAST[p.seat], x = xs[i];
            const color = CritterSpecies.accent(p.face || cast.key);
            let pose = 'idle', age = 9, look = 0;
            if (bombAt !== i) look = Math.sign(xs[bombAt] - x);
            if (view.phase === 'over') pose = p.score === best ? 'cheer' : p.score === worst ? 'sulk' : 'idle';
            else if (booming && view.boomed === i) pose = 'boom';
            else if (booming) { pose = 'cheer'; look = Math.sign(xs[view.boomed] - x); }
            else if (view.flight?.from === i) { pose = 'throw'; age = now - m.threwAt; look = Math.sign(xs[view.flight.to] - x); }
            else if (view.flight?.to === i) { pose = 'incoming'; look = Math.sign(xs[view.flight.from] - x); }
            else if (view.holder === i && view.phase === 'live') {
                pose = m.catcher === i && now - m.caughtAt < .22 ? 'catch' : 'hold';
                age = now - m.caughtAt;
            } else if (view.holder === i && view.phase === 'ready') pose = 'incoming';

            // a ring of their colour underfoot says who is who
            oval(ctx, x, FLOOR + 4, Math.min(80, W / view.players.length * .46), 17, view.holder === i && view.phase === 'live' && !view.flight ? color : null, 0, color, 6);
            critter(ctx, p.face || cast.key, x, FLOOR, pose, now, { look, scale: size, age, panic: heat, seat: p.seat, anim: (m.anims[i] ||= {}) });

            words(ctx, p.name, x, FLOOR + 50, view.players.length > 4 ? 23 : 28, color, W / view.players.length - 12);
            words(ctx, String(p.score), x, FLOOR + 92, 38, '#fff');
            // this round's points, still at risk
            if (p.pot) words(ctx, '+' + p.pot, x, FLOOR + 22, view.players.length > 4 ? 22 : 26, '#ffd93d');
            if (pose === 'hold' || pose === 'catch') words(ctx, '+' + Math.round(Kaboom.rate(view.held)) + '/s', x + 92 * size, 214 - Math.min(20, view.held * 4), 22 + Math.min(10, view.held * 2), '#ffd93d');
            if (view.phase === 'over' && p.score === best) words(ctx, '👑', x, 186 - (calm() ? 0 : Math.abs(Math.sin(now * 5.5 + p.seat)) * 36), 44);
            if (view.phase === 'over' && p.score === worst && worst < best) words(ctx, '🥄', x + 70, 300, 52);
            if (p.away) words(ctx, 'z z z', x + 56, 214, 24, '#c9c2e8');
        });

        // the bomb: overhead, or in the air
        const hands = i => [xs[i], FLOOR - 236 * size];
        if (view.phase === 'live' || view.phase === 'ready') {
            if (view.flight) {
                const k = Math.min(1, (view.time - view.flight.at + Math.max(0, now - m.threwAt - (view.time - view.flight.at))) / Kaboom.FLIGHT);
                const [ax, ay] = hands(view.flight.from), [bx, by] = hands(view.flight.to);
                const x = ax + (bx - ax) * k, y = ay + (by - ay) * k - Math.sin(k * Math.PI) * 120;
                if (!calm()) {
                    m.trail.push({ x, y, at: now });
                    m.trail = m.trail.filter(p => now - p.at < .35);
                    for (const p of m.trail) { const old = (now - p.at) / .35; oval(ctx, p.x, p.y, 20 * (1 - old) + 6, 20 * (1 - old) + 6, `rgba(255,${180 - old * 100},80,${.35 * (1 - old)})`, 0, null); }
                }
                bomb(ctx, x, y, now, heat, k * Math.PI * 4 * Math.sign(bx - ax), size);
            } else {
                const [x, y] = hands(view.holder);
                const bounce = view.phase === 'ready' || calm() ? 0 : Math.abs(Math.sin(now * (9 + heat * 9))) * (6 + heat * 12);
                bomb(ctx, x, y - bounce, now, view.phase === 'ready' ? 0 : heat, 0, size);
            }
        }

        // the host on his perch: lights each fuse, ducks for the bang, hands out the spoon
        ctx.fillStyle = '#5a3822'; ctx.fillRect(862, 188, 86, 12);
        line(ctx, [[880, 198], [880, 214]], '#3f2412', 7); line(ctx, [[932, 198], [932, 214]], '#3f2412', 7);
        host(ctx, 902, 190, now, {
            scale: .55, age: since,
            mood: view.phase === 'ready' ? 'light' : booming ? (since < 1.8 ? 'duck' : 'wince') : view.phase === 'over' ? 'spoon' : heat > .65 ? 'wince' : 'idle',
            look: view.phase === 'live' ? clamp((xs[bombAt] - 900) / 300, -1, 1) : 0
        });
        words(ctx, `ROUND ${view.round} OF ${view.rounds}`, W / 2, 40, 24, '#ffd93d');
        if (view.phase === 'ready') {
            const pop = calm() ? 1 : 1 + Math.sin(now * 8) * .04;
            words(ctx, 'GET READY!', W / 2, 138, 62 * pop, '#fff');
            words(ctx, view.players[view.holder].name + ' has the bomb', W / 2, 178, 26, '#ffd93d');
        }
        if (booming) {
            const [x, y] = hands(view.boomed);
            const k = Math.min(1, since / .5);
            if (since < 1.2) {
                for (let ring = 0; ring < 3; ring++) {
                    const r = 40 + k * (210 - ring * 56);
                    const points = Array.from({ length: 24 }, (_, i) => {
                        const a = i / 24 * Math.PI * 2 + ring + since, out = i % 2 ? r : r * .6;
                        return [x + Math.cos(a) * out, y + 40 + Math.sin(a) * out];
                    });
                    ctx.globalAlpha = Math.max(0, 1 - since / 1.2);
                    shape(ctx, points, ['#ff5d2a', '#ffd93d', '#fff6c2'][ring], null);
                    ctx.globalAlpha = 1;
                }
            }
            if (since < 2.2 && !calm()) {
                for (let i = 0; i < 12; i++) {                      // smoke rolling out
                    const a = i / 12 * Math.PI * 2, r = 30 + since * (60 + (i % 3) * 30);
                    oval(ctx, x + Math.cos(a) * r, y + 60 + Math.sin(a) * r * .6 - since * 40, 22 + since * 20, 22 + since * 20, `rgba(90,80,110,${Math.max(0, .55 - since * .25)})`, 0, null);
                }
                for (let i = 0; i < 18; i++) {                      // and bits flying
                    const a = -Math.PI * (i + .5) / 18, speed = 260 + (i * 67 % 180);
                    const px = x + Math.cos(a) * speed * since, py = y + 50 + Math.sin(a) * speed * since + 420 * since * since;
                    ctx.save(); ctx.translate(px, py); ctx.rotate(since * 12 + i);
                    shape(ctx, [[-6, -4], [8, 0], [-4, 6]], ['#ff7a2a', '#ffd93d', '#2a2533'][i % 3], INK, 1.5);
                    ctx.restore();
                }
            }
            const victim = view.players[view.boomed];
            words(ctx, 'KABOOM!', W / 2, 150, 88 * (calm() ? 1 : .6 + .4 * Math.min(1, since / .25)), '#ff7a3d');
            words(ctx, view.lost ? `${victim.name} loses ${view.lost} points` : `${victim.name} had nothing to lose`, W / 2, 196, 30, '#fff');
            if (view.quip) words(ctx, view.quip, W / 2, 232, 28, '#ffd93d', W - 60);
            if (since < .12 && !calm()) { ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillRect(-40, -40, W + 80, H + 80); }
        }
        if (view.phase === 'over') words(ctx, 'THAT’S THE LAST BOMB!', W / 2, 130, 52, '#ffd93d');
        ctx.restore();
    }

    // over a replayed moment: its headline, and what the commentator says
    function banner(ctx, title, line) {
        ctx.fillStyle = 'rgba(18,9,40,.82)';
        ctx.fillRect(0, 52, W, 108);
        words(ctx, 'HIGHLIGHTS', W / 2, 76, 20, '#ffd93d');
        words(ctx, title, W / 2, 112, 40, '#7fe9f1');
        words(ctx, line || '', W / 2, 148, 27, '#fff', W - 40);
    }

    // a head-and-shoulders picture for a throw button or a lobby seat
    function portrait(canvas, face, pose = 'idle', t = 0) {
        const ctx = canvas.getContext('2d');
        if (canvas.width !== 160) { canvas.width = 160; canvas.height = 150; }
        ctx.clearRect(0, 0, 160, 150);
        const look = CritterSpecies.of(face);
        critter(ctx, face, 80, 92 - look.headY * 1.02, pose, t, { scale: 1.02 });
    }

    return { draw, critter, host, bomb, banner, portrait, words, oval, shape, line, arc, curve, ball, shade, gloss, W, H };
})();
