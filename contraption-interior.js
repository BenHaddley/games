// The Contraption: how the INSIDE of the machine looks, wherever and whenever it is. One theme for
// each scene outside (contraption-sky.js), and two more for the journey: the time stream and deep
// space. Only colours and 2D ornament; contraption-3d.js paints them onto the cabin.
const ContraptionInterior = (() => {
    const TAU = Math.PI * 2;
    const dot = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
    const ring = (g, x, y, r, c, wide) => { g.strokeStyle = c; g.lineWidth = wide; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke(); };
    const line = (g, pts, c, wide) => { g.strokeStyle = c; g.lineWidth = wide; g.lineCap = g.lineJoin = 'round'; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); };
    const shape = (g, pts, c) => { g.fillStyle = c; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill(); };
    const oval = (g, x, y, rx, ry, turn, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, turn, 0, TAU); g.fill(); };

    // Each ornament is drawn about (x, y) in a square of side s, in colour c (and a second, d). i varies it.
    const MOTIFS = {
        ferns(g, x, y, s, c, d, i) {
            line(g, [[x, y + s * .5], [x + s * .06, y - s * .45]], c, s * .05);
            for (let k = 0; k < 6; k++) { const py = y + s * .35 - k * s * .15, len = s * (.34 - k * .04); for (const side of [-1, 1]) oval(g, x + side * len * .6, py - s * .04, len * .6, s * .05, side * -.5, i % 2 ? d : c); }
        },
        snow(g, x, y, s, c, d) {
            for (let k = 0; k < 6; k++) { const a = k * TAU / 6, at = r => [x + Math.cos(a) * s * r, y + Math.sin(a) * s * r]; line(g, [[x, y], at(.45)], c, s * .045);
                for (const t of [-.6, .6]) line(g, [at(.27), [at(.27)[0] + Math.cos(a + t) * s * .14, at(.27)[1] + Math.sin(a + t) * s * .14]], c, s * .035); }
            dot(g, x, y, s * .07, d);
        },
        glyphs(g, x, y, s, c, d, i) {
            g.fillStyle = d; g.fillRect(x - s * .3, y - s * .52, s * .6, s * 1.04);
            if (typeof ContraptionEras !== 'undefined') for (let k = 0; k < 3; k++) ContraptionEras.glyph(g, i * 3 + k, x, y - s * .33 + k * s * .33, s / 68);
        },
        spirals(g, x, y, s, c, d, i) {
            const pts = []; for (let a = 0; a < TAU * 3; a += .2) { const r = s * .022 * a; pts.push([x + Math.cos(a * (i % 2 ? 1 : -1)) * r, y + Math.sin(a) * r]); }
            line(g, pts, c, s * .06);
        },
        meander(g, x, y, s, c) {
            const u = s / 6, p = (a, b) => [x - s / 2 + a * u, y - s / 2 + b * u];
            line(g, [p(0, 6), p(0, 0), p(5, 0), p(5, 5), p(2, 5), p(2, 2), p(3, 2), p(3, 3)], c, u * .7); line(g, [p(0, 6), p(6, 6)], c, u * .7);
        },
        laurel(g, x, y, s, c, d) {
            for (const side of [-1, 1]) for (let k = 0; k < 7; k++) { const a = Math.PI / 2 + side * (.35 + k * .36); oval(g, x + Math.cos(a) * s * .38, y + Math.sin(a) * s * .38, s * .12, s * .045, a + side * 1.1, c); }
            dot(g, x, y, s * .1, d); dot(g, x, y + s * .4, s * .05, d);
        },
        fret(g, x, y, s, c, d) {
            for (let k = 0; k < 4; k++) { const w = s * (.9 - k * .22); g.fillStyle = k % 2 ? d : c; g.fillRect(x - w / 2, y + s * .28 - k * s * .2, w, s * .18); }
            dot(g, x, y - s * .42, s * .08, d);
        },
        shields(g, x, y, s, c, d, i) {
            dot(g, x, y, s * .45, d);
            for (let k = 0; k < 8; k += 2) { g.fillStyle = c; g.beginPath(); g.moveTo(x, y); g.arc(x, y, s * .45, k * TAU / 8 + i, (k + 1) * TAU / 8 + i); g.fill(); }
            ring(g, x, y, s * .45, '#8a8f96', s * .08); dot(g, x, y, s * .12, '#c9ced6');
        },
        waves(g, x, y, s, c, d) {
            for (let k = 0; k < 3; k++) { const pts = []; for (let t = -.5; t <= .5; t += .05) pts.push([x + t * s, y - s * .24 + k * s * .24 + Math.sin(t * TAU * 1.5 + k) * s * .08]); line(g, pts, k === 1 ? d : c, s * .06); }
        },
        lattice(g, x, y, s, c, d) {
            const h = s * .46; g.strokeStyle = c; g.lineWidth = s * .06; g.strokeRect(x - h, y - h, h * 2, h * 2);
            line(g, [[x, y - h], [x + h, y], [x, y + h], [x - h, y], [x, y - h]], c, s * .045);
            g.strokeRect(x - h * .42, y - h * .42, h * .84, h * .84); dot(g, x, y, s * .08, d);
        },
        wheels(g, x, y, s, c, d) {
            ring(g, x, y, s * .3, c, s * .07);
            for (let k = 0; k < 8; k++) { const a = k * TAU / 8; line(g, [[x, y], [x + Math.cos(a) * s * .45, y + Math.sin(a) * s * .45]], c, s * .05); dot(g, x + Math.cos(a) * s * .46, y + Math.sin(a) * s * .46, s * .05, c); }
            dot(g, x, y, s * .1, d);
        },
        badges(g, x, y, s, c, d) {
            ring(g, x, y, s * .42, d, s * .05);
            shape(g, Array.from({ length: 10 }, (_, k) => { const a = k * Math.PI / 5 - Math.PI / 2, r = s * (k % 2 ? .16 : .38); return [x + Math.cos(a) * r, y + Math.sin(a) * r]; }), c);
        },
        lights(g, x, y, s, c, d, i) {
            g.fillStyle = 'rgba(10,14,22,.75)'; g.fillRect(x - s * .46, y - s * .46, s * .92, s * .92); g.strokeStyle = d; g.lineWidth = s * .04; g.strokeRect(x - s * .46, y - s * .46, s * .92, s * .92);
            for (let k = 0; k < 9; k++) dot(g, x + (k % 3 - 1) * s * .24, y + (Math.floor(k / 3) - 1) * s * .24, s * .07, (k * 7 + i * 3) % 5 < 2 ? c : '#2a3448');
        },
        flowers(g, x, y, s, c, d) {
            for (let k = 0; k < 5; k++) { const a = k * TAU / 5; oval(g, x + Math.cos(a) * s * .2, y + Math.sin(a) * s * .2, s * .17, s * .11, a, c); }
            dot(g, x, y, s * .11, d); for (const side of [-1, 1]) oval(g, x + side * s * .34, y + s * .32, s * .14, s * .06, side * -.6, '#5a8a4a');
        },
        vortex(g, x, y, s, c, d, i) {
            for (let k = 1; k <= 4; k++) { g.strokeStyle = k % 2 ? c : d; g.lineWidth = s * .045; g.beginPath(); g.arc(x, y, s * .11 * k, k * 1.3 + i, k * 1.3 + i + 4.4); g.stroke(); }
        }
    };

    // plate: the riveted upper wall. wood: panelling [ground, seams]. trim: frames, gears, columns [dark, light].
    // ink: ornament [main, second]. floor: three boards. glass: the roof [middle, edge]. lamp: the light.
    const theme = (motif, plate, wood, trim, ink, floor, glass, lamp) => ({ motif, plate, wood, trim, ink, floor, glass, lamp });
    const THEMES = {
        dino: theme('ferns', ['#4f5a34', '#2a331e'], ['#3d4a24', '#232b14'], ['#8a7a42', '#d8c98a'], ['#9fc25a', '#e8dcb0'], ['#4a3a20', '#3f321c', '#554326'], ['#4a5a32', '#1c2412'], 0xd8e890),
        ice: theme('snow', ['#a9c4d8', '#6c8aa6'], ['#47647e', '#2e465c'], ['#8fa9bd', '#eef8ff'], ['#eaf7ff', '#7fd0ff'], ['#9db6c8', '#8ba6ba', '#b4cbda'], ['#bfe0f4', '#5a7a94'], 0xcfe8ff),
        pharaohs: theme('glyphs', ['#d9b46a', '#a87c3c'], ['#c99a4e', '#8a6226'], ['#c8922a', '#ffe08a'], ['#1d4e7a', '#f1ddab'], ['#d2ad6e', '#c39c5c', '#dcba7c'], ['#1d4e7a', '#0e2a46'], 0xffd27a),
        stonehenge: theme('spirals', ['#77756c', '#4a4942'], ['#5c5a52', '#393831'], ['#8a8676', '#c4c0ac'], ['#c9d6a0', '#e8e4d0'], ['#5c5a50', '#504e46', '#66645a'], ['#5a6472', '#2a2f38'], 0xffc890),
        greece: theme('meander', ['#efeadf', '#c4bcab'], ['#2f5f8f', '#1c4064'], ['#b8ac8c', '#fffaf0'], ['#f4efe0', '#e0a83a'], ['#dcd6c8', '#c9c2b2', '#e8e3d6'], ['#7fb4e0', '#2f5f8f'], 0xfff4dc),
        rome: theme('laurel', ['#a8402e', '#6e2418'], ['#7c2a1c', '#4c160e'], ['#b8913c', '#f4dc96'], ['#e8c660', '#f6ecd0'], ['#cdbfa6', '#8a3a2a', '#d8ccb4'], ['#8a3a2a', '#3a140e'], 0xffc27a),
        maya: theme('fret', ['#2f7a66', '#1a4a3e'], ['#8a4a2a', '#5a2c16'], ['#3a9a7a', '#8fe0c0'], ['#e8b84a', '#d8603a'], ['#7a7462', '#6c6756', '#88826e'], ['#2a6a52', '#10302a'], 0xffd890),
        sail: theme('wheels', ['#8a5c34', '#5a3818'], ['#6a4020', '#3c220e'], ['#b8913c', '#ecd48a'], ['#e8d5a0', '#c8402e'], ['#8a6038', '#7c542e', '#986c42'], ['#3a5a7a', '#14263a'], 0xffdca0),
        viking: theme('shields', ['#5a4434', '#34261c'], ['#3e2a1c', '#22160c'], ['#7a6a52', '#c0ae8a'], ['#c8402e', '#e8dcc0'], ['#4a3424', '#402c1e', '#543c2a'], ['#46586a', '#1a2430'], 0xffa85a),
        moai: theme('waves', ['#9a6a5a', '#5e3c34'], ['#5a4a42', '#36281f'], ['#8a7468', '#d0b8a4'], ['#f0d8b8', '#5ac0c0'], ['#6a5244', '#5e483c', '#765c4c'], ['#c87a5a', '#4a2a3a'], 0xffb090),
        wall: theme('lattice', ['#b8281e', '#7a140e'], ['#8a1a12', '#4a0a06'], ['#c89b2c', '#ffdf70'], ['#ffd24a', '#2f7a66'], ['#5a2418', '#4c1c12', '#682c1e'], ['#b8281e', '#3a0a08'], 0xffc060),
        west: theme('badges', ['#a0724a', '#6a4626'], ['#7a5230', '#48301a'], ['#8a6a46', '#caa878'], ['#e8c070', '#3a2414'], ['#96704a', '#866240', '#a67e56'], ['#d88a4a', '#5a2a1a'], 0xffb060),
        moon: theme('lights', ['#aab0b8', '#6e747e'], ['#4e545e', '#2e323a'], ['#8a909a', '#e8ecf2'], ['#ffb020', '#c0c8d4'], ['#6a7078', '#5e646c', '#767c84'], ['#20283a', '#05070e'], 0xe8f0ff),
        home: theme('flowers', ['#e8d0a8', '#c8a878'], ['#7a5236', '#4a2e1c'], ['#b89050', '#f0d898'], ['#d8607a', '#f2c230'], ['#8a5c38', '#7c5030', '#986842'], ['#f0c890', '#8a5a6a'], 0xffe0b0),
        vortex: theme('vortex', ['#3a1a6a', '#160a30'], ['#240e48', '#0a0418'], ['#b038d8', '#ff9cf4'], ['#5ce8ff', '#ff6ad8'], ['#1c0c38', '#160830', '#241046'], ['#8a2ac0', '#14062c'], 0xd060ff),
        space: theme('lights', ['#24405e', '#0e1a2c'], ['#122238', '#070d18'], ['#4a80b0', '#b0e0ff'], ['#4cf0c0', '#3a6a9a'], ['#14243a', '#0f1c2e', '#1a2e48'], ['#1a3a60', '#04080f'], 0x80c0ff)
    };
    const of = name => THEMES[name] || THEMES.dino;
    const motif = (g, t, x, y, s, i = 0) => MOTIFS[t.motif](g, x, y, s, t.ink[0], t.ink[1], i);
    return { THEMES, MOTIFS, of, motif };
})();
if (typeof module !== 'undefined') module.exports = ContraptionInterior;
