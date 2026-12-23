// The Contraption: the big screen. A cartoon of the voyage from OUTSIDE the machine, so the crew
// can watch it without ever seeing a control. Events become stamps and news flashes.
const ContraptionTV = (() => {
    const PICK = list => list[Math.floor(Math.random() * list.length)];
    const thing = kind => (typeof Contraption !== 'undefined' ? Contraption : require('./contraption-play.js')).THINGS[kind];
    // { stamp, news, shake, colour } for one event. Nothing here says what was right or wrong.
    function headline(ev, who) {
        switch (ev.type) {
            case 'jump': return { stamp: `JUMP ${ev.jump + 1}!`, news: PICK([`${who} insists this has all been tested`, 'Neighbours report a loud whooshing', 'Kettle reported missing from the machine']), colour: '#9fd4ff' };
            case 'fixed': return { stamp: `${thing(ev.kind)} FIXED!`, news: ev.took < 20 ? PICK([`Only ${ev.took} seconds! Suspiciously good`, `${who} claims it was "obvious"`]) : PICK([`Peace restored after ${ev.took} seconds of shouting`, 'Crew agree that they meant that all along']), colour: '#6dff9a' };
            case 'strike': return { stamp: ev.left ? PICK(['KABOOM!', 'OOPS!', 'NOT THAT ONE!', 'CLANG!']) : 'UH OH…', news: PICK([`${who} "definitely heard someone say that"`, 'Crew deny everything', 'Smoke is perfectly normal, says nobody', `Something fell off ${thing(ev.kind).toLowerCase()} and will not be found`]), shake: 1, colour: '#ff6a5a' };
            case 'hurry': return { stamp: `${ev.secs} SECONDS!`, news: ev.secs === 10 ? 'EVERYBODY TALK AT ONCE' : PICK(['Pressure rising. So are voices', 'The kettle is screaming']), shake: ev.secs < 60 ? .4 : 0, colour: '#ffd36b' };
            case 'dino': return { stamp: 'DINOSAURS!', news: ev.why === 'strikes' ? 'Time machine lands in somebody’s lunch hour' : 'Out of steam, into the Jurassic', shake: 1.4, colour: '#ff9a3a' };
            case 'home': return { stamp: 'HOME!', news: `${who} is home in time for tea`, colour: '#ffd36b' };
            default: return null;
        }
    }

    function create(canvas) {
        const g = canvas.getContext('2d');
        let stamp = null, news = '', shake = 0, seen = 0, t = 0, confetti = [];
        const outside = typeof ContraptionSky !== 'undefined' ? ContraptionSky.offscreen() : null;
        let clockNow = 0, lite = !!outside?.weak, slow = 0, painted = '';

        function take(state, who) {
            for (const ev of state.events) {
                if (ev.seq <= seen) continue;
                seen = ev.seq;
                const h = headline(ev, who);
                if (!h) continue;
                if (ev.type === 'strike' || ev.type === 'dino') confetti = [];
                stamp = { text: h.stamp, colour: h.colour, age: 0 }; news = h.news; shake = Math.max(shake, h.shake || 0);
                if (ev.type === 'home' || ev.type === 'fixed') for (let i = 0; i < (ev.type === 'home' ? 160 : 40); i++) confetti.push({ x: Math.random(), y: -Math.random() * .4, v: .15 + Math.random() * .3, c: PICK(['#ff6a5a', '#ffd36b', '#6dff9a', '#9fd4ff', '#d79bff']) });
            }
            if (state.events.length && state.events[state.events.length - 1].seq < seen) seen = 0;       // a new game
        }
        const disc = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
        
        // the craft from outside: the same arched windows, glass roof and panelling the operator sees
        // from within, painted in the look of wherever it is. Nobody is drawn inside.
        function arch(x, half, foot, spring, rise) { g.beginPath(); g.moveTo(x - half, foot); g.lineTo(x - half, spring); g.ellipse(x, spring, half, rise, 0, Math.PI, 0); g.lineTo(x + half, foot); g.closePath(); }
        function craft(cx, cy, r, state, who, place) {
            const Inside = typeof ContraptionInterior !== 'undefined' ? ContraptionInterior : require('./contraption-interior.js');
            const look = Inside.of(place), [dim, bright] = look.trim;
            const panic = state.phase === 'dino' || (state.phase === 'jump' && (state.time < 30 || state.strikes > 1));
            const slab = (x, y, w, h, round, colour) => { g.fillStyle = colour; g.beginPath(); g.roundRect(x, y, w, h, round); g.fill(); };
            const edge = (wide, colour) => { g.lineWidth = wide; g.strokeStyle = colour; g.stroke(); };
            // chimney and smoke, then the glass roof over it all
            slab(cx + r * .3, cy - r * 1.3, r * .18, r * .5, r * .03, dim);
            for (let i = 0; i < 4; i++) { const k = (t * .7 + i / 4) % 1; g.globalAlpha = .6 * (1 - k); disc(cx + r * .39 + Math.sin(i * 4) * r * .2 * k, cy - r * (1.32 + k * .5), r * (.06 + k * .14), state.strikes ? '#555' : '#fff'); g.globalAlpha = 1; }
            g.beginPath(); g.ellipse(cx, cy - r * .68, r * .95, r * .42, 0, Math.PI, 0); g.closePath(); g.fillStyle = 'rgba(190,220,255,.35)'; g.fill(); edge(r * .045, dim);
            for (const k of [.32, .66]) { g.beginPath(); g.ellipse(cx, cy - r * .68, r * .95 * k, r * .42, 0, Math.PI, 0); edge(r * .025, dim); }
            // skids, body, cornice
            for (const side of [-1, 1]) slab(cx + side * r * .8 - r * .24, cy + r * .9, r * .48, r * .12, r * .06, dim);
            slab(cx - r * 1.1, cy - r * .7, r * 2.2, r * 1.62, r * .09, look.plate[0]);
            slab(cx - r * 1.16, cy - r * .74, r * 2.32, r * .1, r * .05, dim); slab(cx - r * 1.16, cy - r * .74, r * 2.32, r * .03, r * .015, bright);
            // the windows, lit from within: red when things are going badly
            const glow = g.createRadialGradient(cx, cy - r * .3, r * .05, cx, cy - r * .1, r * .9);
            glow.addColorStop(0, panic ? '#ff9a7a' : '#fff1c8'); glow.addColorStop(1, panic ? '#7a1c1c' : '#8a5a2c');
            for (const [x, half] of [[cx, r * .66], [cx - r * .9, r * .13], [cx + r * .9, r * .13]]) {
                arch(x, half, cy + r * .36, cy - r * .32, r * .22); g.fillStyle = glow; g.fill(); edge(r * .05, dim); edge(r * .014, bright);
            }
            // the panelling below, with this place's ornament
            slab(cx - r * 1.1, cy + r * .42, r * 2.2, r * .5, r * .05, look.wood[0]);
            slab(cx - r * 1.13, cy + r * .4, r * 2.26, r * .06, r * .02, dim);
            for (let i = 0; i < 6; i++) Inside.motif(g, look, cx + (i - 2.5) * r * .36, cy + r * .69, r * .28, i);
            g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 ${r * .14}px Trebuchet MS, sans-serif`;
            const wide = Math.min(r * 1.8, g.measureText(who.toUpperCase()).width + r * .2);
            slab(cx - wide / 2, cy + r * 1.03, wide, r * .2, r * .05, 'rgba(20,10,24,.85)');
            g.fillStyle = '#fff1dc'; g.fillText(who.toUpperCase(), cx, cy + r * 1.135, wide - r * .1);
        }

        // the same dashboard the operator has: when and where the machine is
        function dashboard(w, h, state) {
            const r = ContraptionEras.readout(state), high = h * (r.next ? .13 : .1), wide = Math.min(w * .9, h * 1.15), x = (w - wide) / 2, y = h * .885 - high;
            g.fillStyle = '#c89b3c'; g.beginPath(); g.roundRect(x, y, wide, high, high * .2); g.fill();
            g.fillStyle = '#1c1220'; g.beginPath(); g.roundRect(x + 4, y + 4, wide - 8, high - 8, high * .16); g.fill();
            g.textAlign = 'center'; g.textBaseline = 'middle';
            [['WHEN', r.when, .25, '#6dff9a'], ['WHERE', r.where.toUpperCase(), .73, '#ffd36b']].forEach(([caption, text, k, colour]) => {
                g.fillStyle = '#b9a7c8'; g.font = `800 ${h * .022}px Trebuchet MS, sans-serif`; g.fillText(caption, x + wide * k, y + h * .026);
                g.fillStyle = colour; g.font = `900 ${h * .044}px Trebuchet MS, sans-serif`; g.fillText(text, x + wide * k, y + h * .066, wide * .44);
            });
            g.fillStyle = '#fff1dc'; g.font = `800 ${h * .024}px Trebuchet MS, sans-serif`; g.fillText(r.next, x + wide / 2, y + high - h * .022, wide * .96);
        }
        function draw(state, who, dt) {
            t += dt;
            const w = canvas.width, h = canvas.height;
            take(state, who);
            shake = Math.max(0, shake - dt * 1.2);
            const still = typeof REDUCED !== 'undefined' && REDUCED;
            if (!still) clockNow += dt;
            // what surrounds the machine just now, the camera drifting round it
            const scene = ContraptionEras.skyFor(state), faults = state.faults || [];
            const pan = still || lite || scene.name === 'vortex' ? 0 : Math.sin(clockNow * .13) * .75;
            // a screen that cannot keep up gets one small still picture of each place
            if (!lite) { slow = dt >= .09 ? slow + 1 : 0; lite = slow >= 20; }
            const done = faults.length ? faults.filter(f => f.fixed).length / faults.length : 0;
            const size = lite ? .3 : .6, key = [scene.name, scene.to, done, w, h].join();
            if (outside) {
                if ((!lite || key !== painted) && outside.draw(Math.round(w * size), Math.round(h * size), scene, still || lite ? 3 : clockNow, done, pan)) painted = key;
                // with no compiling in the background, only get ahead while nobody is against the clock
                if (outside.parallel || state.phase !== 'jump') outside.warm(ContraptionEras.ahead(state));
                g.fillStyle = '#140d28'; g.fillRect(0, 0, w, h);
                g.drawImage(outside.canvas, 0, 0, w, h);
            }
            else { g.fillStyle = '#140d28'; g.fillRect(0, 0, w, h); }
            const jx = still ? 0 : Math.sin(t * 53) * shake * h * .02, jy = still ? 0 : Math.cos(t * 47) * shake * h * .02;
            const r = Math.min(w, h) * .21;
            const cx = w * .5 + jx, cy = h * .48 + jy + (still ? 0 : Math.sin(t * 1.7) * h * .015);
            craft(cx, cy, r, state, who, scene.name);
            dashboard(w, h, state);
            for (const c of confetti) { c.y += c.v * dt; g.fillStyle = c.c; g.fillRect(c.x * w, c.y * h, w * .008, w * .012); }
            confetti = confetti.filter(c => c.y < 1.05);
            if (stamp && (stamp.age += dt) < 2.6) {
                const pop = still ? 1 : 1 + Math.max(0, .25 - stamp.age) * 3;
                g.save(); g.translate(w / 2, h * .17); g.rotate(-.05); g.scale(pop, pop); g.textAlign = 'center'; g.textBaseline = 'middle';
                g.font = `900 ${h * .13}px Impact, Arial Black, sans-serif`; g.lineWidth = h * .022; g.strokeStyle = '#1c0a12'; g.strokeText(stamp.text, 0, 0, w * .9); g.fillStyle = stamp.colour; g.fillText(stamp.text, 0, 0, w * .9); g.restore();
            }
            if (news) {
                g.fillStyle = 'rgba(10,5,14,.82)'; g.fillRect(0, h * .9, w, h * .1);
                g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = `900 ${h * .042}px Trebuchet MS, sans-serif`;
                g.fillStyle = '#ff6a5a'; g.fillText('NEWS FLASH', w * .02, h * .95);
                g.fillStyle = '#fff1dc'; g.fillText(news, w * .2, h * .95, w * .78);
            }
        }
        return { draw, get news() { return news; }, get stamp() { return stamp?.text || ''; } };
    }
    return { create, headline };
})();
if (typeof module !== 'undefined') module.exports = ContraptionTV;
