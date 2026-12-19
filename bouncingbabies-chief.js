// Chief Pepper, the puppet. Original character, drawn with smooth canvas paths around
// (0, 0) = the bottom middle of the coat; about 150 units tall.
//
// The caller says what he is doing (mouth shape, mood, a pose for each arm); the puppet
// eases towards it, so a change of pose is a movement and never a jump.
const BBChief = (() => {
    const INK = '#1a1026';
    const SKIN = '#f6bd95', SKIN_DARK = '#d88a68', HAIR = '#a8612f', HAIR_LIGHT = '#c57a3f';
    const COAT = '#2f408f', COAT_DARK = '#1c2663', GLOVE = '#f4b63f', GLOVE_DARK = '#c98a1d';

    // Elbow and wrist for the arm on the viewer's right (the other one is mirrored).
    const POSES = {
        rest: { elbow: [66, -12], wrist: [66, 22], hand: 'fist', turn: 0 },
        wave: { elbow: [76, -36], wrist: [72, -74], hand: 'open', turn: 0, swing: .42 },
        palm: { elbow: [70, -18], wrist: [58, -46], hand: 'open', turn: -.1, swing: .07 },
        explain: { elbow: [70, -14], wrist: [84, -40], hand: 'open', turn: .55, swing: .14 },
        point: { elbow: [70, -20], wrist: [62, -50], hand: 'point', turn: -.15, swing: .1 },
        five: { elbow: [76, -30], wrist: [70, -66], hand: 'open', turn: 0, swing: .06 },
        thumb: { elbow: [70, -14], wrist: [62, -44], hand: 'thumb', turn: -.2, swing: .05 },
        away: { elbow: [72, -46], wrist: [96, -68], hand: 'point', turn: 1, swing: .08 },
        shrug: { elbow: [68, -12], wrist: [88, -30], hand: 'open', turn: 1.05, swing: .05 }
    };

    function path(ctx, draw, fill, line = 2.2) {
        ctx.beginPath();
        draw();
        if (fill) { ctx.fillStyle = fill; ctx.fill(); }
        if (line) { ctx.lineWidth = line; ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.stroke(); }
    }
    const oval = (ctx, x, y, rx, ry, fill, line) => path(ctx, () => ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2), fill, line);
    function bone(ctx, from, to, width, color) {
        ctx.lineCap = 'round';
        for (const [w, c] of [[width + 4.4, INK], [width, color]]) {
            ctx.beginPath(); ctx.moveTo(from[0], from[1]); ctx.lineTo(to[0], to[1]);
            ctx.lineWidth = w; ctx.strokeStyle = c; ctx.stroke();
        }
    }
    function shade(ctx, x0, y0, x1, y1, light, dark) {
        const g = ctx.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, light);
        g.addColorStop(1, dark);
        return g;
    }

    // ── hands: palm and fingers drawn as one silhouette, wrist at (0,0), fingers up ──
    function hand(ctx, kind, side) {
        const fingers = kind === 'open'
            ? [[-7, -15, -11, -29], [-2.5, -17, -3.5, -33], [2.5, -17, 3.5, -33], [7, -15, 11, -28], [-8 * side, -7, -18 * side, -15]]
            : kind === 'point' ? [[-3 * side, -15, -3 * side, -34], [-7 * side, -7, -10 * side, -16]]
            : kind === 'thumb' ? [[-5 * side, -13, -8 * side, -30]]
            : [];
        const palm = () => {
            ctx.beginPath();
            ctx.moveTo(-8, 1);
            ctx.bezierCurveTo(-13, -6, -12, -18, -4, -19);
            ctx.lineTo(5, -19);
            ctx.bezierCurveTo(13, -18, 13, -6, 8, 1);
            ctx.closePath();
        };
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const strokeFingers = (width, color) => {
            for (const [ax, ay, bx, by] of fingers) {
                ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by);
                ctx.lineWidth = width; ctx.strokeStyle = color; ctx.stroke();
            }
        };
        strokeFingers(9, INK);
        palm(); ctx.lineWidth = 4.4; ctx.strokeStyle = INK; ctx.stroke();
        strokeFingers(5, GLOVE);
        palm(); ctx.fillStyle = GLOVE; ctx.fill();
        if (kind !== 'open') {
            for (const y of [-13, -8]) {
                ctx.beginPath(); ctx.moveTo(1 * side, y); ctx.lineTo(10 * side, y);
                ctx.lineWidth = 1.4; ctx.strokeStyle = GLOVE_DARK; ctx.stroke();
            }
        }
        path(ctx, () => ctx.rect(-9, -2, 18, 7), GLOVE_DARK, 1.8);
    }

    function create() {
        const arms = [-1, 1].map(side => ({
            side, pose: 'rest', x: [...POSES.rest.elbow, ...POSES.rest.wrist], v: [0, 0, 0, 0]
        }));
        const face = { open: 0, wide: .5, brow: 0, tilt: 0 };
        let last = null;

        // a damped spring per coordinate: quick, with a little overshoot
        function settle(arm, dt) {
            const goal = [...POSES[arm.pose].elbow, ...POSES[arm.pose].wrist];
            for (let step = dt; step > 0; step -= 1 / 120) {
                const h = Math.min(step, 1 / 120);
                for (let i = 0; i < 4; i++) {
                    arm.v[i] += ((goal[i] - arm.x[i]) * 150 - arm.v[i] * 18) * h;
                    arm.x[i] += arm.v[i] * h;
                }
            }
        }

        function draw(ctx, {
            x, y, size = 1, now = performance.now(), mouth = null, mood = 'happy', left = 'rest', right = 'rest'
        }) {
            const t = now / 1000;
            const dt = last === null ? 1 / 60 : Math.min(.05, Math.max(0, (now - last) / 1000));
            last = now;
            const calm = typeof REDUCED !== 'undefined' && REDUCED;
            const ease = (from, to, rate) => from + (to - from) * Math.min(1, dt * rate);
            arms[0].pose = POSES[left] ? left : 'rest';
            arms[1].pose = POSES[right] ? right : 'rest';
            for (const arm of arms) {
                if (calm) arm.x = [...POSES[arm.pose].elbow, ...POSES[arm.pose].wrist];
                else settle(arm, dt);
            }
            face.open = ease(face.open, mouth?.open || 0, 28);
            face.wide = ease(face.wide, mouth?.wide ?? .5, 22);
            face.brow = ease(face.brow, mood === 'surprised' ? -5 : mood === 'worried' ? -2 : 0, 12);
            face.tilt = ease(face.tilt, mood === 'wink' ? .09 : mood === 'worried' ? -.05 : 0, 6);
            const breathe = calm ? 0 : Math.sin(t * 2.1) * .9;
            const nod = calm ? 0 : face.open * 1.8;
            const jaw = face.open * 3.5;

            ctx.save();
            ctx.translate(x, y);
            ctx.scale(size, size);

            const jointed = arm => ({
                shoulder: [42 * arm.side, -44 + breathe],
                elbow: [arm.x[0] * arm.side, arm.x[1] + breathe],
                wrist: [arm.x[2] * arm.side, arm.x[3] + breathe]
            });
            const forearm = arm => {
                const j = jointed(arm), pose = POSES[arm.pose];
                bone(ctx, j.elbow, j.wrist, 19, COAT);
                const along = f => [j.elbow[0] + (j.wrist[0] - j.elbow[0]) * f, j.elbow[1] + (j.wrist[1] - j.elbow[1]) * f];
                ctx.lineCap = 'butt';
                for (const [from, to, color] of [[.6, .86, '#ffd83d'], [.69, .77, '#eef0ff']]) {
                    const a = along(from), b = along(to);
                    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
                    ctx.lineWidth = 19; ctx.strokeStyle = color; ctx.stroke();
                }
                const swing = calm ? 0 : Math.sin(t * (arm.pose === 'wave' ? 10 : 5) + arm.side) * (pose.swing || 0);
                // a hanging hand points down; it turns over as the arm comes up
                const hanging = Math.max(0, Math.min(1, (arm.x[3] + 10) / 30));
                ctx.save();
                ctx.translate(j.wrist[0], j.wrist[1]);
                ctx.rotate((pose.turn + swing + hanging * Math.PI) * arm.side);
                hand(ctx, pose.hand, arm.side);
                ctx.restore();
            };
            const hangs = arm => arm.x[3] > -8;
            // upper arms (and any arm that is hanging) tuck in behind the coat...
            for (const arm of arms) {
                const j = jointed(arm);
                bone(ctx, j.shoulder, j.elbow, 22, COAT_DARK);
                if (hangs(arm)) forearm(arm);
            }

            // ── coat ──
            const coat = () => {
                ctx.moveTo(-60, 8);
                ctx.lineTo(-54, -30 + breathe);
                ctx.quadraticCurveTo(-50, -56 + breathe, -18, -60 + breathe);
                ctx.lineTo(18, -60 + breathe);
                ctx.quadraticCurveTo(50, -56 + breathe, 54, -30 + breathe);
                ctx.lineTo(60, 8);
                ctx.closePath();
            };
            path(ctx, coat, shade(ctx, -40, -60, 40, 10, COAT, COAT_DARK), 0);
            ctx.save();
            ctx.beginPath(); coat(); ctx.clip();
            ctx.fillStyle = '#ffd83d'; ctx.fillRect(-62, -20, 124, 13);
            ctx.fillStyle = '#eef0ff'; ctx.fillRect(-62, -16, 124, 5);
            ctx.restore();
            path(ctx, coat, null, 2.4);
            path(ctx, () => { ctx.moveTo(0, -38); ctx.lineTo(0, 8); }, null, 1.8);
            for (const by of [-32, -1]) oval(ctx, 6, by, 2.4, 2.4, '#ffd23f', 1.2);
            path(ctx, () => { ctx.moveTo(-38, -42); ctx.lineTo(-24, -42); ctx.lineTo(-24, -32); ctx.quadraticCurveTo(-31, -23, -38, -32); ctx.closePath(); }, '#ffd23f', 1.6);
            oval(ctx, -31, -35, 3, 3, '#c22a33', 0);

            // ── neck and collar ──
            path(ctx, () => ctx.rect(-11, -68 + breathe, 22, 14), SKIN_DARK, 2);
            for (const s of [-1, 1]) {
                path(ctx, () => {
                    ctx.moveTo(s * 11, -63 + breathe); ctx.lineTo(s * 24, -57 + breathe);
                    ctx.lineTo(s * 9, -43 + breathe); ctx.lineTo(0, -52 + breathe); ctx.closePath();
                }, COAT_DARK, 2);
            }

            // ── head ──
            ctx.save();
            ctx.translate(0, -62 + breathe);
            ctx.rotate(face.tilt + (calm ? 0 : Math.sin(t * 1.3) * .018));
            ctx.translate(0, 62 + nod);
            for (const s of [-1, 1]) {
                oval(ctx, s * 30, -88, 7, 9, SKIN, 2.2);
                oval(ctx, s * 30, -88, 3, 4.5, SKIN_DARK, 0);
            }
            const head = () => {
                ctx.moveTo(-29, -115);
                ctx.bezierCurveTo(-33, -82, -24, -57 + jaw, 0, -55 + jaw);
                ctx.bezierCurveTo(24, -57 + jaw, 33, -82, 29, -115);
                ctx.closePath();
            };
            path(ctx, head, shade(ctx, -20, -110, 30, -55, '#ffd0ac', '#e79d78'), 2.4);
            for (const s of [-1, 1]) {
                path(ctx, () => { ctx.moveTo(s * 29, -108); ctx.quadraticCurveTo(s * 33, -96, s * 29, -84); ctx.quadraticCurveTo(s * 23, -92, s * 23, -108); ctx.closePath(); }, HAIR, 1.6);
                ctx.globalAlpha = .38;
                oval(ctx, s * 19, -80, 7, 4.5, '#ff6f86', 0);
                ctx.globalAlpha = 1;
            }

            // eyes
            const blink = !calm && (t % 3.6) < .12;
            const gaze = calm ? 0 : Math.sin(t * .7) * .9;
            const wide = mood === 'surprised' ? 1.14 : 1;
            for (const s of [-1, 1]) {
                const ex = s * 11.5, ey = -94;
                if (blink || (mood === 'wink' && s > 0)) {
                    path(ctx, () => { ctx.moveTo(ex - 6, ey); ctx.quadraticCurveTo(ex, ey + (mood === 'wink' ? -5 : 4), ex + 6, ey); }, null, 2.4);
                } else {
                    oval(ctx, ex, ey, 6.8 * wide, 7.6 * wide, '#ffffff', 2);
                    oval(ctx, ex + gaze - s * .6, ey + .8, 3.7, 4, '#5a3420', 0);
                    oval(ctx, ex + gaze - s * .6, ey + .8, 2, 2.2, INK, 0);
                    oval(ctx, ex + gaze - s * .6 + 1.3, ey - .8, 1.2, 1.2, '#ffffff', 0);
                }
                // brows: inner ends lift when he is worried
                const inner = -106 + face.brow - (mood === 'worried' ? 3 : 0);
                const outer = -105.5 + face.brow + (mood === 'worried' ? 2 : 0);
                ctx.lineCap = 'round';
                ctx.beginPath(); ctx.moveTo(s * 5, inner); ctx.quadraticCurveTo(s * 12, Math.min(inner, outer) - 3.5, s * 20, outer);
                ctx.lineWidth = 4.6; ctx.strokeStyle = HAIR; ctx.stroke();
            }

            // mouth
            const top = -70;
            if (face.open < .09) {
                path(ctx, () => { ctx.moveTo(-10, top + 2); ctx.quadraticCurveTo(0, top + 9 + (mood === 'worried' ? -9 : 0), 10, top + 2); }, null, 2.4);
            } else {
                const w = 6.5 + face.wide * 7.5, h = 3 + face.open * 12;
                const shape = () => {
                    ctx.moveTo(-w, top);
                    ctx.quadraticCurveTo(0, top - 2, w, top);
                    ctx.bezierCurveTo(w * .95, top + h * 1.15, -w * .95, top + h * 1.15, -w, top);
                    ctx.closePath();
                };
                path(ctx, shape, '#66132a', 0);
                ctx.save();
                ctx.beginPath(); shape(); ctx.clip();
                ctx.fillStyle = '#ffffff'; ctx.fillRect(-w, top - 2, w * 2, 4.6);
                oval(ctx, 0, top + h * .92, w * .68, h * .38, '#ff6b85', 0);
                ctx.restore();
                path(ctx, shape, null, 2.2);
            }
            // the nose and a magnificent moustache
            for (const s of [-1, 1]) {
                path(ctx, () => {
                    const lift = face.open * 1.2;
                    ctx.moveTo(0, -80);
                    ctx.bezierCurveTo(s * 10, -83 - lift, s * 19, -76 - lift, s * 27, -79 - lift);
                    ctx.bezierCurveTo(s * 26, -68 - lift, s * 13, -67 - lift, 0, -71);
                    ctx.closePath();
                }, shade(ctx, 0, -83, 0, -68, HAIR_LIGHT, HAIR), 2);
            }
            oval(ctx, 0, -83, 8, 6.6, '#eda583', 2);
            oval(ctx, -2.5, -85.5, 2.4, 1.8, '#ffd9c0', 0);

            // ── helmet ──
            ctx.translate(0, -7);
            const dome = () => {
                ctx.moveTo(-34, -110);
                ctx.bezierCurveTo(-36, -158, 36, -158, 34, -110);
                ctx.closePath();
            };
            path(ctx, dome, shade(ctx, -24, -145, 28, -108, '#ff5a4a', '#b91f2d'), 2.4);
            path(ctx, () => { ctx.moveTo(-22, -122); ctx.quadraticCurveTo(-22, -140, -8, -143); }, null, 0);
            ctx.lineCap = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.stroke();
            path(ctx, () => { ctx.moveTo(-5, -145); ctx.quadraticCurveTo(0, -152, 5, -145); ctx.lineTo(4, -135); ctx.lineTo(-4, -135); ctx.closePath(); }, '#ffd23f', 2);
            path(ctx, () => { ctx.moveTo(-12, -134); ctx.lineTo(12, -134); ctx.lineTo(11, -122); ctx.quadraticCurveTo(0, -110, -11, -122); ctx.closePath(); }, '#ffd23f', 2);
            path(ctx, () => { ctx.moveTo(0, -131); ctx.bezierCurveTo(8, -124, 6, -117, 0, -117); ctx.bezierCurveTo(-7, -117, -7, -124, -2, -126); ctx.quadraticCurveTo(-1, -123, 1, -124); ctx.closePath(); }, '#d8303c', 0);
            path(ctx, () => {
                ctx.moveTo(-44, -108);
                ctx.quadraticCurveTo(0, -122, 44, -108);
                ctx.quadraticCurveTo(46, -102, 40, -102);
                ctx.quadraticCurveTo(0, -115, -40, -102);
                ctx.quadraticCurveTo(-46, -102, -44, -108);
                ctx.closePath();
            }, '#d42b37', 2.4);
            ctx.restore();

            // ...raised forearms and hands come out in front
            for (const arm of arms) if (!hangs(arm)) forearm(arm);
            ctx.restore();
        }

        return { draw };
    }

    return { create, POSES };
})();
