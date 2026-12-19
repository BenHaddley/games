// Everything Bouncing Babies DRAWS. All art is original and painted here in code.
//
// Rules this file must keep (sim/bouncingbabies-net.js scores screens through them):
//   • draw() opens every frame with ONE full 320x200 fillRect - nothing else paints that rect;
//   • the active lane is a 32x1 bar in LANE_COLOR at y = 192, moved the instant the lane changes
//     (the firefighters may glide to it, the bar may not);
//   • BouncingBabies.pointFor() is called exactly once per baby per frame, and any mirror
//     correction (game.shift) is applied to the returned point;
//   • the MISS / SAVED nnn / WAVE nn / RESCUE captions are real fillText calls.
// Drawing never changes the game: it reads the world and keeps its own memory per canvas.
const BBArt = (() => {
    const { WIDTH, HEIGHT, NET, POSITIONS, LAUNCH_YS } = BouncingBabies;
    const SCALE = 3;                 // backing pixels per game pixel
    const FLOOR = 191;
    const UNIT = 4 / 3;              // characters: one pattern pixel = four backing pixels
    const LANE_COLOR = '#55f5ff';
    const PINK = '#ff55ef';
    const WHITE = '#fff8ff';
    const FONT = 'ui-monospace, Menlo, Consolas, monospace';

    // ── sprites ──────────────────────────────────────────────────────────────
    const PALETTE = {
        s: '#ffcba4', d: '#e2957a', h: '#8a4b2a', e: '#2a1630', m: '#d8466b', r: '#ff8f9f',
        w: '#ffffff', g: '#c3ccf5', H: '#e8403a', D: '#a8222c', y: '#ffe45c', c: '#2b3a86',
        C: '#1c255c', k: '#140d1f', b: '#39406e', W: '#f4f1ff'
    };
    const ONESIES = ['#55f5ff', '#ff6ff0', '#ffe066', '#7dff9a'];
    const BABY = [
        '.....hh....',
        '...sssss...',
        '..sssssss..',
        '..sessses..',
        '..srsmsrs..',
        '...sssss...',
        'ss.ooooo.ss',
        '.sooooooos.',
        '...ooooo...',
        '...wwwww...',
        '..sswgwss..',
        '..ss...ss..'
    ];
    const FIREMAN_TOP = [
        '....HHHH......',
        '...HHHHHH.....',
        '..HHHHyHHH....',
        '..DDDDDDDDD...',
        '...sssse......',
        '...sssss...ss.',
        '....ssd...cc..',
        '...cccccccc...',
        '..ccccccc.....',
        '..yyyyyyy.....',
        '..cccccc......',
        '..ccCcccc.....',
        '..yyyyyy......'
    ];
    const LEGS = {
        stand: ['..bb..bb......', '..bb..bb......', '.kkk..kkk.....'],
        stride: ['.bb....bb.....', 'bb......bb....', 'kkk.....kkk...'],
        pass: ['...bbbb.......', '...bb.bb......', '...kkkkkk.....']
    };

    function rotate(rows) {
        const out = [];
        for (let c = 0; c < rows[0].length; c++) {
            let line = '';
            for (let r = rows.length - 1; r >= 0; r--) line += rows[r][c];
            out.push(line);
        }
        return out;
    }
    const BABY_FRAMES = [BABY];
    for (let i = 0; i < 3; i++) BABY_FRAMES.push(rotate(BABY_FRAMES[i]));

    const cache = new Map();
    function layer(key, width, height, paint) {
        let canvas = cache.get(key);
        if (!canvas) {
            canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            paint(canvas.getContext('2d'));
            cache.set(key, canvas);
        }
        return canvas;
    }
    // Patterns are painted once, with a dark one-pixel outline so they stand off the sky.
    function sprite(key, rows, mirrored, tint) {
        const wide = rows[0].length;
        const colorAt = (c, r) => {
            const ch = rows[r]?.[mirrored ? wide - c - 1 : c];
            return ch === 'o' ? tint : PALETTE[ch];
        };
        return layer(key + (mirrored ? '<' : '') + (tint || ''), wide + 2, rows.length + 2, g => {
            for (let r = -1; r <= rows.length; r++) {
                for (let c = -1; c <= wide; c++) {
                    let color = colorAt(c, r);
                    if (!color && (colorAt(c - 1, r) || colorAt(c + 1, r) || colorAt(c, r - 1) || colorAt(c, r + 1))) color = '#140d1f';
                    if (!color) continue;
                    g.fillStyle = color;
                    g.fillRect(c + 1, r + 1, 1, 1);
                }
            }
        });
    }
    // Draw a sprite with its pattern's top left at (x, y), each pattern pixel ux by uy game pixels.
    function stamp(ctx, image, x, y, ux = UNIT, uy = ux) {
        ctx.drawImage(image, snap(x - ux), snap(y - uy), image.width * ux || 1, image.height * uy || 1);
    }

    // ── small helpers ────────────────────────────────────────────────────────
    const snap = v => Math.round(v * SCALE) / SCALE;
    const calm = () => typeof REDUCED !== 'undefined' && REDUCED;
    const noise = n => {
        const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
        return x - Math.floor(x);
    };
    function rect(ctx, x, y, w, h, color, alpha = 1) {
        if (alpha <= 0) return;
        ctx.globalAlpha = Math.min(1, alpha);
        ctx.fillStyle = color;
        ctx.fillRect(snap(x), snap(y), w, h);
        ctx.globalAlpha = 1;
    }
    function blob(ctx, x, y, r, color, alpha) {
        // a chunky circle: three overlapping bars
        rect(ctx, x - r, y - r * .5, r * 2, r, color, alpha);
        rect(ctx, x - r * .7, y - r * .8, r * 1.4, r * .3, color, alpha);
        rect(ctx, x - r * .7, y + r * .5, r * 1.4, r * .3, color, alpha);
    }
    function caption(ctx, label, x, y, color = WHITE, size = 9, align = 'center') {
        ctx.font = 'bold ' + size + 'px ' + FONT;
        ctx.textAlign = align;
        ctx.fillStyle = '#12091f';
        ctx.fillText(label, x + 1, y + 1);
        ctx.fillStyle = color;
        ctx.fillText(label, x, y);
    }

    // ── the backdrop (painted once per sky) ──────────────────────────────────
    const SKIES = [
        { stops: ['#1c1747', '#4a2a6c', '#c25a7c'], far: '#3a2458', near: '#251a41', stars: 30 },   // dusk
        { stops: ['#131238', '#2a2660', '#7a4380'], far: '#2a2052', near: '#1a1538', stars: 45 },   // evening
        { stops: ['#070a20', '#10183c', '#2c3566'], far: '#1a2248', near: '#10152f', stars: 80 },   // night
        { stops: ['#10051c', '#35103c', '#7d2350'], far: '#2b0f33', near: '#1a0a22', stars: 20 },   // storm
        { stops: ['#1a0814', '#64201e', '#e0682e'], far: '#4a1620', near: '#2a0d18', stars: 12 }    // blaze
    ];
    function mix(a, b, t) {
        const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
        const ch = shift => Math.round(((pa >> shift) & 255) * (1 - t) + ((pb >> shift) & 255) * t);
        return 'rgb(' + ch(16) + ',' + ch(8) + ',' + ch(0) + ')';
    }
    function backdrop(index) {
        const sky = SKIES[index];
        return layer('sky' + index, WIDTH, HEIGHT + 1, g => {
            const box = (x, y, w, h, color) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
            // banded gradient, dithered at each band edge like a 16-bit sky
            const bands = 24;
            const colorAt = t => t < .55 ? mix(sky.stops[0], sky.stops[1], t / .55) : mix(sky.stops[1], sky.stops[2], (t - .55) / .45);
            const tall = FLOOR / bands;
            for (let i = 0; i < bands; i++) {
                const y = Math.floor(i * tall), next = Math.floor((i + 1) * tall);
                box(0, y, WIDTH, next - y, colorAt(i / (bands - 1)));
                if (i + 1 < bands) for (let x = i % 2; x < WIDTH; x += 2) box(x, next - 1, 1, 1, colorAt((i + 1) / (bands - 1)));
            }
            for (let i = 0; i < sky.stars; i++) {
                box(30 + Math.floor(noise(i + index * 97) * 288), 18 + Math.floor(noise(i * 3 + 1) * 90), 1, 1,
                    noise(i * 7) < .25 ? '#ffffff' : '#9c94c8');
            }
            // moon, with a soft halo
            const mx = 262, my = 42;
            g.globalAlpha = .12;
            for (let r = 17; r > 11; r -= 3) for (let dy = -r; dy <= r; dy++) {
                const w = Math.round(Math.sqrt(r * r - dy * dy));
                box(mx - w, my + dy, w * 2, 1, '#fff2c4');
            }
            g.globalAlpha = 1;
            for (let dy = -10; dy <= 10; dy++) {
                const w = Math.round(Math.sqrt(100 - dy * dy));
                box(mx - w, my + dy, w * 2, 1, index === 4 ? '#ffc27a' : '#fbf0cc');
            }
            box(mx - 4, my - 4, 3, 3, '#e3d3a8'); box(mx + 2, my + 2, 4, 3, '#e3d3a8'); box(mx - 3, my + 5, 2, 2, '#e3d3a8');
            // two ranks of city
            for (let rank = 0; rank < 2; rank++) {
                let x = 24;
                for (let i = 0; x < WIDTH; i++) {
                    const w = 16 + Math.floor(noise(i + rank * 51) * 22);
                    const h = (rank ? 10 : 30) + Math.floor(noise(i * 5 + rank * 13) * (rank ? 18 : 34));
                    const color = rank ? sky.near : sky.far;
                    box(x, FLOOR - h, w, h, color);
                    if (noise(i * 11 + rank) < .4) box(x + (w >> 1), FLOOR - h - 6, 1, 6, color);
                    for (let wy = FLOOR - h + 4; wy < FLOOR - 6; wy += 7) {
                        for (let wx = x + 3; wx < x + w - 3; wx += 6) {
                            if (noise(wx * 13 + wy * 7 + rank) < .17) box(wx, wy, 2, 3, rank ? '#b99a5a' : '#8a7390');
                        }
                    }
                    x += w + (rank ? 3 : 1);
                }
            }
            // pavement and street
            box(0, FLOOR, WIDTH, 2, '#8d86a8');
            box(0, FLOOR + 2, WIDTH, HEIGHT - FLOOR - 1, '#2b2640');
            for (let x = 6; x < WIDTH; x += 22) box(x, 197, 10, 1, '#d9b84a');
        });
    }

    // Window openings on the burning block: {top, launch}. The three launch windows sit on
    // LAUNCH_YS (where a baby's first fall starts); the rest are there to burn.
    const WINDOWS = [
        { top: LAUNCH_YS[2] - 10, lane: true }, { top: LAUNCH_YS[1] - 10, lane: true },
        { top: LAUNCH_YS[0] - 10, lane: true }, { top: LAUNCH_YS[3] - 10, lane: true }
    ];
    function tower() {
        return layer('tower', 32, HEIGHT + 1, g => {
            const box = (x, y, w, h, color) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
            box(0, 29, 27, FLOOR - 29, '#96402f');
            for (let row = 0; 29 + row * 5 < FLOOR; row++) {
                const y = 29 + row * 5;
                box(0, y, 27, 1, '#63261f');
                for (let x = row % 2 ? 0 : 4; x < 27; x += 8) box(x, y + 1, 1, 4, '#63261f');
                for (let x = 1; x < 25; x += 8) if (noise(row * 31 + x) < .3) box(x + (row % 2 ? 1 : 5), y + 1, 3, 4, '#ab4d36');
            }
            box(27, 29, 2, FLOOR - 29, '#4d1c1c');
            box(0, 27, 30, 3, '#e6cdb6'); box(0, 30, 29, 1, '#7a5a52');
            for (const win of WINDOWS) {
                box(7, win.top - 2, 20, 22, win.lane ? '#efdcc6' : '#c9ab99');
                box(9, win.top, 16, 18, '#2a0d16');
                box(6, win.top + 19, 22, 2, '#e6cdb6');
                box(6, win.top + 21, 22, 1, '#4d1c1c');
            }
            box(5, 167, 16, FLOOR - 167, '#efdcc6');
            box(7, 169, 12, FLOOR - 169, '#4a2a3a');
            box(16, 180, 2, 2, '#ffe45c');
        });
    }

    function ambulanceBody() {
        return layer('ambulance', 46, 40, g => {
            const box = (x, y, w, h, color) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
            // origin is (276, 152) in game pixels
            box(7, 6, 37, 27, '#f4f1ff'); box(8, 5, 35, 1, '#f4f1ff');
            box(7, 31, 37, 2, '#bcb6d8');
            box(7, 22, 37, 4, '#e8303e'); box(7, 27, 37, 1, '#e8303e');
            box(28, 9, 9, 3, '#e8303e'); box(31, 6, 3, 9, '#e8303e');
            box(38, 9, 6, 9, '#3a2a5c'); box(39, 10, 2, 3, '#8fd8ff');
            box(8, 11, 15, 22, '#3a1a3a'); box(9, 13, 13, 20, '#ffcf7a'); box(11, 16, 9, 17, '#ffe3a6');
            box(2, 10, 5, 23, '#d5d0ea'); box(3, 13, 3, 6, '#3a2a5c');
            box(5, 33, 39, 2, '#6a6480');
            for (const x of [19, 34]) {
                box(x, 32, 8, 7, '#140d1f'); box(x + 1, 31, 6, 9, '#140d1f');
                box(x + 2, 34, 4, 3, '#9a94b4');
            }
        });
    }

    // ── fire, smoke, embers ──────────────────────────────────────────────────
    function flames(ctx, x, base, width, height, now, seed) {
        const t = calm() ? 0 : now;
        for (let c = 0; c < width; c++) {
            const edge = 1 - Math.pow((c - (width - 1) / 2) / (width / 2 + .5), 2);
            const flick = .55 + .45 * Math.sin(t * 9 + c * 1.7 + seed) * Math.sin(t * 5.3 - c * .9 + seed * 2);
            const h = Math.max(1, Math.round(height * edge * (.55 + .45 * flick + .2 * noise(c + seed + Math.floor(t * 11)))));
            rect(ctx, x + c, base - h, 1, h, '#e8362f');
            rect(ctx, x + c, base - Math.round(h * .68), 1, Math.round(h * .68), '#ff8a2a');
            rect(ctx, x + c, base - Math.round(h * .34), 1, Math.round(h * .34), '#ffe45c');
        }
    }
    function fire(ctx, now, wave, ox) {
        const fury = 1 + (wave - 1) * .12;
        // warm light spilling over the street side
        rect(ctx, ox + 29, 30, 7, FLOOR - 30, '#ff7a2a', .07 + .02 * Math.sin(now * 7));
        rect(ctx, ox + 29, 30, 18, FLOOR - 30, '#ff7a2a', .04);
        WINDOWS.forEach((win, i) => {
            const lit = i === 1 || i === 3 || (Math.floor(now * .7 + i * 1.9 + wave) % 4) < 2 + (wave >= 4 ? 1 : 0);
            if (!lit) return;
            flames(ctx, ox + 9, win.top + 18, 16, Math.min(17, 9 * fury), now, i * 4.7);
        });
        flames(ctx, ox, 28, 13, Math.min(20, 12 * fury), now, 1.3);
        flames(ctx, ox + 11, 28, 17, Math.min(24, 14 * fury), now, 8.1);
    }
    function smoke(ctx, now, ox) {
        if (calm()) return;
        for (let i = 0; i < 9; i++) {
            const p = (now * .16 + i / 9) % 1;
            const x = ox + 12 + p * 44 + Math.sin(now * 1.3 + i * 2) * 4;
            blob(ctx, x, 20 - p * 16 + Math.sin(i * 7) * 3, 3 + p * 8, '#4a4260', .34 * (1 - p));
        }
        for (let i = 0; i < 11; i++) {
            const p = (now * (.22 + noise(i) * .2) + noise(i * 9)) % 1;
            rect(ctx, ox + 6 + noise(i * 3) * 22 + p * 30 + Math.sin(now * 3 + i) * 3, 110 * (1 - p) + noise(i * 5) * 40,
                1, 1, i % 2 ? '#ffb13b' : '#ff6a2a', (1 - p) * .9);
        }
    }

    // ── per-canvas memory: what this screen saw last, for effects and gliding ──
    const views = new WeakMap();
    function viewFor(ctx, game, wall) {
        let view = views.get(ctx);
        if (!view || game.time < view.time - 1 || game.wave < view.wave) {
            view = { time: game.time, wave: game.wave, saved: game.saved, wall, netX: POSITIONS[game.lane + 1].x,
                run: 0, fx: [], trails: new Map(), waveAt: wall, savedAt: -9, shakeAt: -9, misses: [] };
            views.set(ctx, view);
        }
        return view;
    }

    // The canvas is bigger than the game so text and in-between positions stay sharp.
    function prepare(ctx) {
        const canvas = ctx.canvas;
        if (!canvas || !ctx.setTransform) return;
        if (canvas.width !== WIDTH * SCALE) {
            canvas.width = WIDTH * SCALE;
            canvas.height = HEIGHT * SCALE;
        }
        ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
        ctx.imageSmoothingEnabled = false;
    }

    function firefighters(ctx, view, ox, oy) {
        const running = view.run > 0;
        const legs = !running ? 'stand' : (Math.floor(view.wall * 14) % 2 ? 'stride' : 'pass');
        const bob = running ? Math.floor(view.wall * 14) % 2 : 0;
        const man = sprite('man-' + legs, FIREMAN_TOP.concat(LEGS[legs]), false);
        const twin = sprite('man-' + legs, FIREMAN_TOP.concat(LEGS[legs]), true);
        const x = view.netX + ox;
        for (const dx of [-26, 25]) rect(ctx, x + dx - 7, FLOOR + 1 + oy, 14, 1, '#000000', .45);
        stamp(ctx, man, x - 33, 172 + oy - bob);
        stamp(ctx, twin, x + 15, 172 + oy - bob);
    }

    function net(ctx, view, game, ox, oy) {
        const x = view.netX + ox;
        let sag = 2;
        for (const effect of game.effects) {
            if (effect.kind !== 'bounce' || effect.lane !== game.lane) continue;
            const age = game.time - effect.at;
            if (age >= 0 && age < .4) sag = 2 + 6 * Math.exp(-age / .1) * Math.cos(age * 30);
        }
        for (let dx = -18; dx < 18; dx++) {
            const curve = 1 - Math.pow((dx + .5) / 18.5, 2);
            const y = NET + oy + sag * curve;
            rect(ctx, x + dx, y, 1, 2, Math.floor((dx + 18) / 4) % 2 ? '#ffffff' : '#ff3b4f');
            if (dx % 3 === 0) rect(ctx, x + dx, y + 2, 1, 1 + curve, '#c3ccf5', .7);
            rect(ctx, x + dx, y + 3 + curve, 1, 1, '#c3ccf5', .45);
        }
        rect(ctx, x - 19, NET - 1 + oy, 2, 3, '#ffe45c');
        rect(ctx, x + 17, NET - 1 + oy, 2, 3, '#ffe45c');
    }

    function ambulance(ctx, view, game, now, ox, oy) {
        const since = view.wall - view.savedAt;
        const bounce = since >= 0 && since < .4 && !calm() ? Math.round(Math.sin(since * 24) * 2 * (1 - since / .4)) : 0;
        ctx.drawImage(ambulanceBody(), snap(276 + ox), snap(152 + oy + bounce), 46, 40);
        const phase = calm() ? 0 : Math.floor(now * 6) % 2;
        const y = 154 + oy + bounce;
        rect(ctx, 300 + ox, y, 7, 3, phase ? '#ff3b4f' : '#7a2030');
        rect(ctx, 308 + ox, y, 7, 3, phase ? '#1f3a78' : '#55c8ff');
        rect(ctx, (phase ? 296 : 308) + ox, y - 3, 11, 9, phase ? '#ff3b4f' : '#55c8ff', .18);
        if (since >= 0 && since < .3) rect(ctx, 285 + ox, 163 + oy + bounce, 13, 21, '#ffffff', .8 * (1 - since / .3));
    }

    function babyAt(ctx, baby, game, p, ox, oy) {
        const born = baby.born ?? baby.start;
        const tint = ONESIES[Math.abs(Math.floor(born * 7)) % ONESIES.length];
        // ~1.25 spins a second, from each baby's own launch. The tumble is core game
        // animation, so it always spins (reduced motion only calms the decoration).
        const index = Math.floor(Math.max(0, game.time - born) * 5) % 4;
        const rows = BABY_FRAMES[index];
        let w = rows[0].length, h = rows.length;
        const since = game.time - (baby.departed ?? -9);
        if (baby.leg > 0 && since >= 0 && since < .09 && !calm()) { w *= 1.25; h *= .75; }   // squash off the net
        stamp(ctx, sprite('baby' + index, rows, false, tint), p.x - w * UNIT / 2 + ox, p.y - 2 - h * UNIT / 2 + oy,
            w * UNIT / rows[0].length, h * UNIT / rows.length);
    }

    function babies(ctx, view, game, ox, oy) {
        const alive = new Set();
        for (const baby of game.babies) {
            const p = BouncingBabies.pointFor(baby, game.time);
            // A mirror that was corrected shows the baby gliding to its true place, not jumping.
            const glide = game.shift && game.shift[baby.born];
            if (glide) {
                const k = Math.exp(-(game.time - glide.at) / .12);
                if (k < .02) delete game.shift[baby.born];
                else { p.x += glide.dx * k; p.y += glide.dy * k; }
            }
            alive.add(baby.born);
            let trail = view.trails.get(baby.born);
            if (!trail) view.trails.set(baby.born, trail = []);
            const last = trail[trail.length - 1];
            if (!last || game.time - last.t > .035) {
                trail.push({ x: p.x, y: p.y, t: game.time });
                if (trail.length > 5) trail.shift();
            }
            if (!calm()) for (let i = 0; i < trail.length - 1; i += 1) {
                rect(ctx, trail[i].x - 1 + ox, trail[i].y - 1 + oy, 2, 2, '#ffffff', .1 + i * .08);
            }
            babyAt(ctx, baby, game, p, ox, oy);
        }
        for (const born of view.trails.keys()) if (!alive.has(born)) view.trails.delete(born);
    }

    // A baby leaning out of the window just before it jumps.
    function peek(ctx, game, now, ox, oy) {
        const next = game.phase === 'playing' && game.schedule[game.nextIndex];
        if (!next) return;
        const wait = next.t - game.time;
        if (wait > .45 || wait < 0) return;
        const y = LAUNCH_YS[next.h];
        const rise = Math.min(1, (.45 - wait) / .2);
        const wiggle = calm() ? 0 : Math.sin(now * 26) * .8;
        rect(ctx, 9 + ox, y - 10 + oy, 16, 18, '#ffe9a0', .25);
        stamp(ctx, sprite('baby0', BABY, false, '#ffe066'), 11 + ox + wiggle, y + 1 - rise * 11 + oy);
        rect(ctx, 7 + ox, y + 8 + oy, 20, 2, '#efdcc6');
    }

    function bounceSparks(ctx, game, ox, oy) {
        for (const effect of game.effects) {
            if (effect.kind !== 'bounce') continue;
            const age = game.time - effect.at;
            if (age < 0 || age > .34) continue;
            const cx = POSITIONS[effect.lane + 1].x + ox;
            const fade = 1 - age / .34;
            if (!calm()) for (let i = 0; i < 10; i++) {
                const angle = Math.PI * (1.05 + i * .1);
                const speed = 70 + noise(i + effect.at) * 60;
                rect(ctx, cx + Math.cos(angle) * (8 + speed * age), NET - 4 + oy + Math.sin(angle) * speed * age + 140 * age * age,
                    2, 2, i % 3 === 0 ? '#ffffff' : (i % 3 === 1 ? '#ffe45c' : LANE_COLOR), fade);
            }
            if (age < .26) caption(ctx, 'BOING!', cx + 27, 171 - age * 40, '#ffe45c', 7);
        }
    }

    // A missed baby: a soft landing on the bottom, stars, tears, then it crawls off to the medics.
    function missed(ctx, view, game, ox, oy) {
        for (const effect of game.effects) {
            if (effect.kind !== 'miss') continue;
            if (view.misses.some(m => m.lane === effect.lane && Math.abs(m.at - effect.at) < .3)) continue;
            view.misses.push({ lane: effect.lane, at: effect.at, wall: view.wall });
            view.shakeAt = view.wall;
        }
        view.misses = view.misses.filter(m => view.wall - m.wall < 1.7);
        for (const miss of view.misses) {
            const age = view.wall - miss.wall;
            const cx = POSITIONS[miss.lane + 1].x + ox;
            const crawl = Math.max(0, age - .85);
            const x = cx + crawl * 34;
            const alpha = age > 1.35 ? Math.max(0, 1 - (age - 1.35) / .35) : 1;
            ctx.globalAlpha = alpha;
            if (age < .16) {
                const f = age / .16;
                stamp(ctx, sprite('baby2', BABY_FRAMES[2], false, '#ffe066'), cx - 7, NET - 10 + oy + 5 * f * f);
            } else {
                const hop = age < .34 && !calm() ? Math.sin((age - .16) / .18 * Math.PI) * 5 : 0;
                const waddle = crawl > 0 ? Math.floor(age * 12) % 2 : 0;
                stamp(ctx, sprite('baby0', BABY, false, '#ffe066'), x - 7, FLOOR - 14 + oy - hop + waddle);
            }
            ctx.globalAlpha = 1;
            if (calm() || age < .16) continue;
            if (age < .4) for (const d of [-1, 1]) blob(ctx, cx + d * (7 + (age - .16) * 50), FLOOR - 2 + oy, 3, '#cfc3d8', .8 - age);
            if (age < 1.1) {
                for (let s = 0; s < 3; s++) {
                    const a = age * 9 + s * 2.1;
                    const sx = x + Math.cos(a) * 9, sy = FLOOR - 15 + oy + Math.sin(a) * 3;
                    rect(ctx, sx, sy - 1, 1, 3, '#ffe45c', alpha);
                    rect(ctx, sx - 1, sy, 3, 1, '#ffe45c', alpha);
                }
                for (const d of [-1, 1]) {
                    const p = (age * 3 + (d > 0 ? .5 : 0)) % 1;
                    rect(ctx, x + d * (5 + p * 6), FLOOR - 8 + oy - Math.sin(p * Math.PI) * 5, 1, 2, '#8fd8ff', alpha);
                }
            }
        }
    }

    function celebrate(ctx, view, ox, oy) {
        view.fx = view.fx.filter(f => view.wall - f.wall < 1.1);
        for (const f of view.fx) {
            const age = view.wall - f.wall;
            const alpha = Math.min(1, (1.1 - age) * 2);
            caption(ctx, '+1', 292 + ox, 150 - age * 26 + oy, '#7dff9a', 10);
            if (calm()) continue;
            for (let i = 0; i < 4; i++) {
                const x = 285 + i * 7 + Math.sin(age * 6 + i * 2) * 4 + ox;
                const y = 160 - age * (30 + i * 7) + oy;
                rect(ctx, x - 2, y, 2, 2, '#ff6ff0', alpha);
                rect(ctx, x + 1, y, 2, 2, '#ff6ff0', alpha);
                rect(ctx, x - 2, y + 1, 5, 2, '#ff6ff0', alpha);
                rect(ctx, x - 1, y + 3, 3, 1, '#ff6ff0', alpha);
                rect(ctx, x, y + 4, 1, 1, '#ff6ff0', alpha);
            }
        }
    }

    function hud(ctx, game, now) {
        const { wave, saved, chances } = game;
        rect(ctx, 30, 2, 61, 13, '#12091f', .55);
        const danger = chances <= 1 && game.phase === 'playing' && !calm() && Math.floor(now * 4) % 2;
        for (let i = 0; i < 5; i++) {
            const x = 33 + i * 11;
            const have = i < chances;
            rect(ctx, x + 1, 4, 6, 9, have ? (danger ? '#ff3b4f' : '#ffcba4') : '#4a3c5c');
            rect(ctx, x, 5, 8, 7, have ? (danger ? '#ff3b4f' : '#ffcba4') : '#4a3c5c');
            if (have) {
                rect(ctx, x + 2, 7, 1, 2, '#2a1630'); rect(ctx, x + 5, 7, 1, 2, '#2a1630');
                rect(ctx, x + 3, 3, 2, 2, '#8a4b2a'); rect(ctx, x + 3, 10, 2, 1, '#d8466b');
            } else {
                for (let k = 0; k < 4; k++) { rect(ctx, x + 2 + k, 7 + k, 1, 1, '#1d1430'); rect(ctx, x + 5 - k, 7 + k, 1, 1, '#1d1430'); }
            }
        }
        caption(ctx, 'WAVE ' + String(wave).padStart(2, '0'), 130, 11, LANE_COLOR, 9, 'left');
        const done = Math.max(0, Math.min(1, (game.quota - (game.schedule.length - game.nextIndex)) / game.quota));
        rect(ctx, 130, 14, 40, 2, '#12091f', .7);
        rect(ctx, 130, 14, Math.round(40 * done), 2, LANE_COLOR);
        caption(ctx, 'SAVED ' + String(saved).padStart(3, '0'), 312, 11, WHITE, 9, 'right');
    }

    const SUBTITLES = ['', 'CATCH THE BABIES!', 'THEY’RE CHASING', 'STACKS INCOMING', 'BACK AND FORTH', 'ALMOST THERE!'];
    function banners(ctx, view, game, now) {
        const { wave } = game;
        if (game.phase === 'won') {
            if (!calm()) for (let burst = 0; burst < 3; burst++) {
                const t = (view.wall * .8 + burst / 3) % 1;
                const cx = 80 + burst * 80, cy = 45 + noise(burst + Math.floor(view.wall * .8 + burst / 3)) * 40;
                for (let i = 0; i < 16; i++) {
                    const a = i / 16 * Math.PI * 2;
                    rect(ctx, cx + Math.cos(a) * t * 34, cy + Math.sin(a) * t * 34 + t * t * 14, 2, 2,
                        ONESIES[(i + burst) % 4], 1 - t);
                }
            }
            rect(ctx, 46, 66, 228, 28, '#12091f', .82);
            caption(ctx, 'RESCUE COMPLETE', WIDTH / 2, 86, LANE_COLOR, 17);
        } else if (game.phase === 'over') {
            rect(ctx, 0, 17, WIDTH, FLOOR - 17, '#12091f', .45);
            rect(ctx, 66, 66, 188, 28, '#12091f', .85);
            caption(ctx, 'RESCUE OVER', WIDTH / 2, 86, PINK, 17);
        } else if (game.launched === 0) {
            const t = Math.min(1, (view.wall - view.waveAt) / .25);
            const slide = calm() ? 0 : Math.pow(1 - t, 3) * 180;
            const tag = game.zigzag ? ' · ZIGZAG' : (wave === 5 ? ' · FINALE' : '');
            rect(ctx, 58 - slide, 66, 204, 34, '#12091f', .82);
            for (let x = 58; x < 262; x += 12) {
                rect(ctx, x - slide, 64, 6, 2, '#ffe45c');
                rect(ctx, x + slide + 6, 100, 6, 2, '#ffe45c');
            }
            caption(ctx, wave === 1 ? 'READY' : 'WAVE ' + wave + tag, WIDTH / 2 + slide, 83, LANE_COLOR, 14);
            caption(ctx, SUBTITLES[wave] || '', WIDTH / 2 - slide, 95, '#ffe45c', 7);
        }
    }

    function draw(ctx, game) {
        const wall = performance.now() / 1000;
        prepare(ctx);
        const view = viewFor(ctx, game, wall);
        const dt = Math.min(.1, Math.max(0, wall - view.wall));
        view.wall = wall;
        if (game.wave !== view.wave) { view.wave = game.wave; view.waveAt = wall; }
        if (game.saved > view.saved) { view.savedAt = wall; view.fx.push({ wall }); }
        view.saved = game.saved;
        view.time = game.time;
        const target = POSITIONS[game.lane + 1].x;
        const gap = target - view.netX;
        view.run = Math.abs(gap) > 1.5 ? 1 : 0;
        view.netX = calm() || Math.abs(gap) < .5 ? target : view.netX + gap * Math.min(1, dt * 32);

        const shaken = wall - view.shakeAt;
        const shake = shaken < .3 && !calm() ? (1 - shaken / .3) * 3 : 0;
        const ox = snap(Math.sin(shaken * 75) * shake), oy = snap(Math.cos(shaken * 61) * shake * .6);

        ctx.fillStyle = '#12091f';
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
        const sky = Math.max(0, Math.min(SKIES.length - 1, game.wave - 1));
        ctx.drawImage(backdrop(sky), 0, 0, WIDTH, HEIGHT + 1);
        if (!calm()) for (let i = 0; i < 6; i++) {
            rect(ctx, 40 + noise(i * 41) * 270, 20 + noise(i * 17) * 80, 1, 1, '#ffffff', .5 + .5 * Math.sin(wall * 3 + i * 2));
        }
        if (sky === 3 && !calm() && noise(Math.floor(wall * 2)) < .06) rect(ctx, 0, 0, WIDTH, FLOOR, '#d9d0ff', .22);
        smoke(ctx, wall, ox);
        ctx.drawImage(tower(), ox, oy, 32, HEIGHT + 1);
        fire(ctx, wall, game.wave, ox);
        peek(ctx, game, wall, ox, oy);
        ambulance(ctx, view, game, wall, ox, oy);

        // the three places the net can be, and the one it is in (see the rules at the top)
        for (let i = 0; i < 3; i++) {
            const x = POSITIONS[i + 1].x;
            if (i === game.lane) rect(ctx, x - 18, 193, 36, 2, LANE_COLOR, .35);
            ctx.fillStyle = i === game.lane ? LANE_COLOR : '#6d5a8c';
            ctx.fillRect(x - 16, FLOOR + 1, 32, 1);
        }

        firefighters(ctx, view, ox, oy);
        net(ctx, view, game, ox, oy);
        babies(ctx, view, game, ox, oy);
        bounceSparks(ctx, game, ox, oy);
        missed(ctx, view, game, ox, oy);
        celebrate(ctx, view, ox, oy);
        if (shaken < .25 && !calm()) rect(ctx, 0, 17, WIDTH, FLOOR - 17, '#ff2a4a', .22 * (1 - shaken / .25));
        for (const effect of game.effects) {
            if (effect.kind !== 'miss') continue;
            const cx = POSITIONS[effect.lane + 1].x;
            caption(ctx, 'MISS', cx, 156, PINK, 10);
            // The time penalty is the race cost: players learn a miss delays the wave too.
            if (game.time - effect.at < .55) caption(ctx, '+TIME', cx, 145, LANE_COLOR, 8);
        }
        hud(ctx, game, wall);
        banners(ctx, view, game, wall);
    }

    // The send-off after wave 5: the fire is out, the babies board the ambulance, it
    // drives away siren going, and the crew cheers. `t` is seconds since the last rescue.
    const DEPART = 1.5;              // when the ambulance pulls away
    function finale(ctx, t, { title, sub }) {
        prepare(ctx);
        const still = calm();
        ctx.drawImage(backdrop(SKIES.length - 1), 0, 0, WIDTH, HEIGHT + 1);
        ctx.drawImage(tower(), 0, 0, 32, HEIGHT + 1);
        smoke(ctx, t, 0);

        if (!still) for (let burst = 0; burst < 3; burst++) {
            const turn = t * .9 + burst / 3, age = turn % 1;
            const cx = 80 + burst * 80, cy = 70 + noise(burst + Math.floor(turn) * 5) * 30;
            for (let i = 0; i < 18; i++) {
                const a = i / 18 * Math.PI * 2;
                rect(ctx, cx + Math.cos(a) * age * 36, cy + Math.sin(a) * age * 36 + age * age * 14, 2, 2,
                    ONESIES[(i + burst) % 4], 1 - age);
            }
        }

        // the ambulance, half as big again for its big moment
        const gone = Math.max(0, t - DEPART);
        const x = still ? 90 : 90 + 42 * gone * gone;
        const y = 133 + (!still && gone > 0 ? Math.floor(t * 16) % 2 : 0);
        ctx.drawImage(ambulanceBody(), snap(x), snap(y), 69, 60);
        const flash = still ? 0 : Math.floor(t * 6) % 2;
        rect(ctx, x + 36, y + 3, 10, 5, flash ? '#ff3b4f' : '#7a2030');
        rect(ctx, x + 48, y + 3, 10, 5, flash ? '#1f3a78' : '#55c8ff');
        rect(ctx, x + (flash ? 30 : 46), y - 3, 18, 14, flash ? '#ff3b4f' : '#55c8ff', .22);
        // three passengers at the back window
        for (let i = 0; i < 3; i++) {
            const boards = .25 + i * .35, hop = still ? 1 : Math.min(1, (t - boards) / .4);
            if (hop < 0) continue;
            const from = 40 + i * 6, to = x + 13 + i * 8;
            const px = from + (to - from) * hop;
            const py = 180 + (y + 24 - 180) * hop - (hop < 1 ? Math.sin(hop * Math.PI) * 30 : 0);
            kit.baby(ctx, px, py, hop < 1 ? Math.floor(t * 10) : 0, ONESIES[i]);
        }
        if (!still && gone > 0 && x < WIDTH) {
            for (let i = 0; i < 5; i++) {
                const age = (t * 2.4 + i / 5) % 1;
                blob(ctx, x - 4 - age * 30, y + 52 - age * 9, 2 + age * 5, '#cfc3d8', .55 * (1 - age));
            }
            if (gone > .5) caption(ctx, 'NEE NAW!', x + 30, y - 8, flash ? '#ff8f9f' : LANE_COLOR, 9);
        }

        // the crew, cheering in the road
        const man = sprite('man-stand', FIREMAN_TOP.concat(LEGS.stand), false);
        const twin = sprite('man-stand', FIREMAN_TOP.concat(LEGS.stand), true);
        [112, 152, 196, 240].forEach((cx, i) => {
            const jump = still ? 0 : Math.abs(Math.sin(t * 6 + i * 1.4)) * 9;
            rect(ctx, cx - 8, FLOOR + 3, 18, 2, '#000000', .4);
            stamp(ctx, i % 2 ? twin : man, cx - 9, 170 - jump, 1.5);
            if (!still && Math.floor(t * 1.5 + i) % 4 === 0) caption(ctx, i % 2 ? 'YAY!' : 'HOORAY!', cx, 160 - jump, '#ffe45c', 7);
        });

        headline(ctx, t, title, sub, LANE_COLOR);
    }

    // the big words that drop in over a finish
    function headline(ctx, t, title, sub, color) {
        const drop = calm() ? 1 : Math.min(1, t / .35);
        const top = -50 + 78 * drop;
        rect(ctx, 14, top, 292, 42, '#12091f', .86);
        for (let i = 16; i < 300; i += 12) {
            rect(ctx, i, top - 2, 6, 2, '#ffe45c');
            rect(ctx, i + 4, top + 42, 6, 2, '#ffe45c');
        }
        // monospace runs about .6 of its size per letter: shrink a long name to fit
        caption(ctx, title, WIDTH / 2, top + 23, color, Math.min(20, Math.floor(280 / (title.length * .62))));
        caption(ctx, sub, WIDTH / 2, top + 36, '#ffe45c', Math.min(8, 280 / (sub.length * .62)));
    }

    // Level scores: a crew and a baby each, bouncing exactly together.
    function deadheat(ctx, t, { title, sub, players }) {
        prepare(ctx);
        const still = calm();
        ctx.drawImage(backdrop(SKIES.length - 1), 0, 0, WIDTH, HEIGHT + 1);
        const shown = players.slice(0, 4), wide = WIDTH / shown.length;
        const beat = still ? .5 : Math.abs(Math.sin(t * 4.5));
        const man = sprite('man-stand', FIREMAN_TOP.concat(LEGS.stand), false);
        const twin = sprite('man-stand', FIREMAN_TOP.concat(LEGS.stand), true);
        shown.forEach((player, i) => {
            const cx = wide * (i + .5);
            for (let x = -12; x <= 12; x++) rect(ctx, cx + x, 176 + (1 - beat) * 4 * (1 - (x / 12) ** 2), 1, 2,
                Math.floor((x + 12) / 4) % 2 ? '#ffffff' : '#ff3b4f');
            stamp(ctx, man, cx - 29, 171);
            stamp(ctx, twin, cx + 11, 171);
            kit.baby(ctx, cx - 7, 160 - beat * 72, still ? 0 : Math.floor(t * 6), ONESIES[i]);
            const tag = player.name + ' ' + player.saved;
            caption(ctx, tag, cx, 198, WHITE, Math.min(8, (wide - 6) / (tag.length * .62)));
            if (i) caption(ctx, '=', wide * i, 150, LANE_COLOR, 16);
        });
        headline(ctx, t, title, sub, LANE_COLOR);
    }

    // a big wooden spoon, bowl uppermost, standing on (cx, foot)
    function woodenSpoon(ctx, cx, foot, tall) {
        const bowl = tall * .24, top = foot - tall;
        const disc = (rx, ry, color, dx = 0, dy = 0) => {
            for (let y = -ry; y <= ry; y++) {
                const half = Math.round(rx * Math.sqrt(1 - (y / ry) ** 2));
                rect(ctx, cx + dx - half, top + bowl + dy + y, half * 2 + 1, 1, color);
            }
        };
        rect(ctx, cx - 5, top + bowl, 11, tall - bowl, '#140d1f');
        rect(ctx, cx - 4, top + bowl, 9, tall - bowl - 1, '#b5773c');
        rect(ctx, cx - 3, top + bowl, 2, tall - bowl - 3, '#e0a866');
        disc(Math.round(bowl * .72) + 1, Math.round(bowl) + 1, '#140d1f');
        disc(Math.round(bowl * .72), Math.round(bowl), '#b5773c');
        disc(Math.round(bowl * .5), Math.round(bowl * .74), '#8f5a2b');
        disc(Math.round(bowl * .12), Math.round(bowl * .4), '#e0a866', -bowl * .34, -bowl * .1);
    }
    function spoon(ctx, t, { title, sub }) {
        prepare(ctx);
        const still = calm();
        ctx.drawImage(backdrop(SKIES.length - 1), 0, 0, WIDTH, HEIGHT + 1);
        const up = still ? 1 : Math.min(1, t / .6);
        const bob = still ? 0 : Math.sin(t * 3) * 3;
        woodenSpoon(ctx, WIDTH / 2, FLOOR + 90 * (1 - up) + bob, 94);
        // a rosette, and two of the crew doing the honours
        blob(ctx, WIDTH / 2, 158 + bob, 9, '#ff3b4f', up);
        blob(ctx, WIDTH / 2, 158 + bob, 4, '#ffe45c', up);
        stamp(ctx, sprite('man-stand', FIREMAN_TOP.concat(LEGS.stand), false), 100, 170, 1.5);
        stamp(ctx, sprite('man-stand', FIREMAN_TOP.concat(LEGS.stand), true), 198, 170, 1.5);
        if (!still) for (let i = 0; i < 8; i++) {
            const age = (t * .8 + i / 8) % 1;
            rect(ctx, WIDTH / 2 - 44 + noise(i * 13) * 88, 90 + noise(i * 29) * 80 - age * 14, 2, 2, '#ffe45c', 1 - age);
        }
        headline(ctx, t, title, sub, PINK);
    }

    // Nobody saved: the crew dozes in the drizzle while the babies see themselves to the ambulance.
    // `dry` is the gentler version for somebody who did save a few: a nap, but no rain cloud
    function nobody(ctx, t, { title, sub, spoon: awarded, dry }) {
        prepare(ctx);
        const still = calm();
        ctx.drawImage(backdrop(2), 0, 0, WIDTH, HEIGHT + 1);
        ctx.drawImage(tower(), 0, 0, 32, HEIGHT + 1);
        smoke(ctx, t, 0);
        ctx.drawImage(ambulanceBody(), 276, 152, 46, 40);
        for (const x of [78, 126]) {
            stamp(ctx, sprite('man-stand', FIREMAN_TOP.concat(LEGS.stand), x > 100), x, 172);
            for (let i = 0; i < 3; i++) {
                const age = still ? i / 3 : (t * .7 + i / 3) % 1;
                caption(ctx, 'z', x + 14 + age * 14, 168 - age * 34, WHITE, 7 + age * 6);
            }
            if (dry) continue;
            for (const d of [-9, 2, 11]) blob(ctx, x + 8 + d, 108 + (d === 2 ? -4 : 0), 9, '#6a6488', .95);
            if (!still) for (let i = 0; i < 9; i++) {
                const fall = (t * 1.6 + noise(i + x)) % 1;
                rect(ctx, x - 8 + noise(i * 7 + x) * 34, 116 + fall * 52, 1, 4, '#8fd8ff', .8);
            }
        }
        for (let i = 0; i < 3; i++) {
            const x = 140 + i * 34 + (still ? 0 : Math.min(150, t * 30));
            if (x < 270) kit.baby(ctx, x, 178 + (still ? 0 : Math.floor(t * 8 + i) % 2 * 2), 0, ONESIES[i]);
        }
        if (awarded) woodenSpoon(ctx, 236, FLOOR + (still ? 0 : Math.max(0, 1 - t) * 90), 74);
        headline(ctx, t, title, sub, PINK);
    }

    // the commentator's words under a finish's headline, on two lines if they are long
    function quip(ctx, line) {
        const words = line.split(' ');
        let rows = [line];
        if (line.length > 40) {
            let cut = 1;
            while (cut < words.length - 1 && words.slice(0, cut).join(' ').length < line.length / 2) cut++;
            rows = [words.slice(0, cut).join(' '), words.slice(cut).join(' ')];
        }
        rect(ctx, 14, 74, 292, rows.length * 11 + 5, '#12091f', .86);
        rows.forEach((row, i) => caption(ctx, row, WIDTH / 2, 84 + i * 11, WHITE, Math.min(9, 282 / (row.length * .62))));
    }

    // Things that wander through a finish.
    const GAGS = {
        // one got out: it waddles after the ambulance
        stowaway(ctx, t) {
            const x = 40 + Math.max(0, t - 1.6) * 62;
            kit.baby(ctx, x, 176 + Math.floor(t * 9) % 2 * 2, 0, ONESIES[3]);
            if (t > 2.2) caption(ctx, 'WAIT FOR ME!', x + 6, 168, '#ffe45c', 7);
        },
        dog(ctx, t) {
            const x = -20 + t * 68, hop = Math.floor(t * 10) % 2 * 2, y = 180 - hop;
            rect(ctx, x, y, 18, 7, '#c98a4b'); rect(ctx, x + 15, y - 6, 8, 8, '#c98a4b');
            rect(ctx, x + 15, y - 9, 3, 4, '#8f5a2b'); rect(ctx, x + 20, y - 3, 1, 2, '#140d1f'); rect(ctx, x - 3, y - 3 - hop, 4, 3, '#c98a4b');
            for (const leg of [1, 6, 11, 15]) rect(ctx, x + leg, y + 7, 2, 4 + (leg % 2 === hop / 2 ? 0 : -1), '#8f5a2b');
            if (Math.floor(t * 3) % 2) caption(ctx, 'WOOF!', x + 24, y - 12, '#ffffff', 7);
        },
        // a stork flies over, returning one
        stork(ctx, t) {
            const x = 340 - t * 70, y = 108 + Math.sin(t * 5) * 4, flap = Math.floor(t * 8) % 2;
            rect(ctx, x, y, 22, 7, '#f4f1ff'); rect(ctx, x - 8, y - 4, 10, 4, '#f4f1ff'); rect(ctx, x - 17, y - 3, 10, 2, '#ff8a2a');
            rect(ctx, x + 6, flap ? y - 9 : y + 6, 11, 9, '#c3ccf5'); rect(ctx, x + 20, y + 6, 1, 8, '#ff8a2a');
            rect(ctx, x - 17, y - 1, 1, 7, '#c3ccf5'); blob(ctx, x - 17, y + 10, 5, '#55f5ff', 1);
            caption(ctx, 'RETURNS DEPT.', x + 6, y - 13, '#ffe45c', 6);
        },
        pizza(ctx, t) {
            const x = 340 - t * 82, y = 181;
            for (const w of [0, 18]) { blob(ctx, x + w, y + 6, 5, '#140d1f', 1); rect(ctx, x + w - 1, y + 5, 2, 2, '#c3ccf5'); }
            rect(ctx, x, y - 2, 19, 4, '#e8303e'); rect(ctx, x + 12, y - 12, 9, 10, '#ffe45c'); rect(ctx, x + 2, y - 10, 7, 9, '#2b3a86'); rect(ctx, x + 2, y - 16, 7, 6, '#ffcba4');
            caption(ctx, 'PIZZA FOR PEPPER?', x + 10, y - 20, '#ffffff', 6);
        },
        cat(ctx, t) {
            const x = 262 - Math.min(3, t) * 6, y = 182;
            rect(ctx, x, y, 12, 9, '#4a4260'); rect(ctx, x - 3, y - 7, 9, 8, '#4a4260'); rect(ctx, x - 3, y - 10, 3, 3, '#4a4260'); rect(ctx, x + 3, y - 10, 3, 3, '#4a4260');
            rect(ctx, x - 1, y - 4, 1, 1, '#ffe45c'); rect(ctx, x + 3, y - 4, 1, 1, '#ffe45c');
            rect(ctx, x + 12, y - 4 + Math.sin(t * 4) * 2, 2, 11, '#4a4260');
            if (t > 1.5) caption(ctx, t > 3.5 ? 'MEH.' : '…', x + 4, y - 14, '#ffffff', 8);
        },
        ducks(ctx, t) {
            for (let i = 0; i < 4; i++) {
                const x = -10 + t * 40 - i * 16, y = 186 + Math.floor(t * 8 + i) % 2, small = i ? 4 : 6;
                blob(ctx, x, y, small, '#ffe45c', 1); rect(ctx, x + small - 3, y - small - 2, 4, 4, '#ffe45c'); rect(ctx, x + small + 1, y - small, 3, 1, '#ff8a2a');
            }
            if (t > 1 && t < 3) caption(ctx, 'QUACK', -10 + t * 40, 172, '#ffffff', 6);
        },
        raspberry(ctx, t) {
            kit.baby(ctx, 292, 96 + Math.sin(t * 6) * 4, Math.floor(t * 4), ONESIES[1]);
            if (Math.floor(t * 2) % 2) caption(ctx, 'PBBBT!', 276, 122, '#ff8f9f', 9);
        }
    };
    function gag(ctx, name, t) {
        if (!calm()) GAGS[name]?.(ctx, t);
    }

    // The highlights: a headline over a replayed frame, or over the night sky on its own.
    function banner(ctx, title, tag = 'HIGHLIGHTS', line = '') {
        rect(ctx, 30, 19, 260, 28, '#12091f', .85);
        for (let i = 32; i < 286; i += 12) rect(ctx, i, 47, 6, 2, '#ffe45c');
        caption(ctx, tag, WIDTH / 2, 27, '#ffe45c', 6);
        caption(ctx, title, WIDTH / 2, 42, LANE_COLOR, Math.min(14, Math.floor(250 / (title.length * .62))));
        if (!line) return;
        // the commentator's words, over the pavement like a television caption
        rect(ctx, 4, 178, 312, 14, '#12091f', .88);
        caption(ctx, line, WIDTH / 2, 188, WHITE, Math.min(9, 300 / (line.length * .62)));
    }
    function card(ctx, title, tag) {
        prepare(ctx);
        ctx.drawImage(backdrop(SKIES.length - 1), 0, 0, WIDTH, HEIGHT + 1);
        ctx.drawImage(tower(), 0, 0, 32, HEIGHT + 1);
        banner(ctx, title, tag);
    }
    // a new clip starts clean: no trails or stars left over from the last one
    const forget = ctx => { views.delete(ctx); };

    // The title-screen demo: a perfect little rescue that plays itself while the menu shows.
    function attract(canvas) {
        if (!canvas || typeof canvas.getBoundingClientRect !== 'function') return;
        const ctx = canvas.getContext('2d');
        let game = null, previous = 0;
        function frame(now) {
            requestAnimationFrame(frame);
            if (document.hidden || !canvas.getClientRects().length) { previous = 0; return; }
            const dt = previous ? Math.min(.05, (now - previous) / 1000) : 0;
            previous = now;
            if (!game || game.phase !== 'playing' || game.wave > 3) {
                game = BouncingBabies.create();
                BouncingBabies.step(game, 1.3);
            }
            const next = game.babies.filter(b => b.leg < 3)
                .sort((a, b) => (a.start + a.legMs[a.leg]) - (b.start + b.legMs[b.leg]))[0];
            if (next && next.start + next.legMs[next.leg] - game.time < .4) BouncingBabies.move(game, next.leg);
            BouncingBabies.step(game, dt);
            draw(ctx, game);
        }
        requestAnimationFrame(frame);
    }

    // the pieces the briefing (bouncingbabies-intro.js) paints its own scenes with
    const kit = {
        prepare, rect, caption, blob, backdrop, tower, fire, smoke,
        baby(ctx, x, y, frame, tint) {
            const index = frame % 4;
            stamp(ctx, sprite('baby' + index, BABY_FRAMES[index], false, tint), x, y);
        }
    };

    return { draw, finale, deadheat, nobody, spoon, quip, gag, banner, card, forget, attract, kit };
})();
