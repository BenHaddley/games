// The Contraption: the big screen. A cartoon of the voyage from OUTSIDE the machine, so the crew
// can watch it without ever seeing a control. The face in the porthole copies the operator's head
// and hands; events become stamps and news flashes.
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
            case 'away': return { stamp: 'WE’RE OFF!', news: 'Passengers cheer. Dinosaurs disappointed', colour: '#6dff9a' };
            case 'home': return { stamp: 'HOME!', news: `${who} is home in time for tea`, colour: '#ffd36b' };
            default: return null;
        }
    }

    function create(canvas) {
        const g = canvas.getContext('2d');
        let pose = { yaw: 0, pitch: 0, hands: [null, null] }, shown = { yaw: 0, pitch: 0 };
        let stamp = null, news = '', shake = 0, seen = 0, t = 0, confetti = [];

        function take(state, who) {
            for (const ev of state.events) {
                if (ev.seq <= seen) continue;
                seen = ev.seq;
                const h = headline(ev, who);
                if (!h) continue;
                if (ev.type === 'strike' || ev.type === 'dino') confetti = [];
                stamp = { text: h.stamp, colour: h.colour, age: 0 }; news = h.news; shake = Math.max(shake, h.shake || 0);
                if (ev.type === 'home' || ev.type === 'away' || ev.type === 'fixed') for (let i = 0; i < (ev.type === 'home' ? 160 : 40); i++) confetti.push({ x: Math.random(), y: -Math.random() * .4, v: .15 + Math.random() * .3, c: PICK(['#ff6a5a', '#ffd36b', '#6dff9a', '#9fd4ff', '#d79bff']) });
            }
            if (state.events.length && state.events[state.events.length - 1].seq < seen) seen = 0;       // a new game
        }
        const disc = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
        const poly = (pts, c) => { g.fillStyle = c; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill(); };

        function scenery(w, h, state) {
            const era = state.phase === 'between' ? state.jump : state.phase === 'home' ? 2 : -1;
            if (state.phase === 'dino') {
                g.fillStyle = '#8fd0e0'; g.fillRect(0, 0, w, h);
                for (let i = 0; i < 14; i++) { const x = ((i * w / 9 - t * w * .25) % (w * 1.5) + w * 1.5) % (w * 1.5) - w * .2; poly([[x, h * .84], [x + w * .05, h * (.38 + (i % 3) * .08)], [x + w * .1, h * .84]], i % 2 ? '#2f6b35' : '#3e8441'); }
                g.fillStyle = '#6b4b2a'; g.fillRect(0, h * .82, w, h * .18);
            } else if (era >= 0) {
                g.fillStyle = ['#7ec8f0', '#f6c46a', '#ffb3a0'][era]; g.fillRect(0, 0, w, h);
                if (era === 0) { g.fillStyle = '#2a6fb0'; g.fillRect(0, h * .72, w, h * .28); poly([[w * .08, h * .66], [w * .3, h * .66], [w * .26, h * .76], [w * .12, h * .76]], '#5a3a26'); poly([[w * .19, h * .3], [w * .19, h * .63], [w * .3, h * .6]], '#fff6e0'); }
                if (era === 1) { g.fillStyle = '#d9a648'; g.fillRect(0, h * .76, w, h * .24); poly([[w * .02, h * .78], [w * .17, h * .4], [w * .32, h * .78]], '#b9832f'); poly([[w * .68, h * .78], [w * .86, h * .32], [w * 1.02, h * .78]], '#c89038'); disc(w * .8, h * .14, h * .07, '#fff0a0'); }
                if (era === 2) { g.fillStyle = '#5a9a4a'; g.fillRect(0, h * .78, w, h * .22); g.fillStyle = '#c96a4a'; g.fillRect(w * .07, h * .5, w * .18, h * .3); poly([[w * .05, h * .5], [w * .16, h * .34], [w * .27, h * .5]], '#7a2f2a'); g.fillStyle = '#ffe9a0'; g.fillRect(w * .1, h * .58, w * .05, h * .08); }
            } else {
                g.fillStyle = '#140d28'; g.fillRect(0, 0, w, h);
                const still = typeof REDUCED !== 'undefined' && REDUCED, speed = still ? 0 : state.phase === 'jump' ? 1 : .2;
                for (let i = 0; i < 130; i++) {
                    const a = i * 2.399 + t * .25 * speed, k = ((i * .061 + t * .22 * speed) % 1), r = k * w * .62;
                    disc(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r * .75, 1 + k * h * .008, ['#fff', '#9fd4ff', '#ffd36b', '#d79bff'][i % 4]);
                }
            }
        }
        function dinosaur(x, y, s) {
            g.save(); g.translate(x, y); g.scale(s, s);
            const skin = '#4f8a3c', bob = Math.sin(t * 9) * 6;
            poly([[-90, -10], [-190, 10], [-85, 30]], skin);
            g.fillStyle = skin; g.beginPath(); g.ellipse(-30, 10, 70, 45, 0, 0, 7); g.fill();
            for (const [dx, p] of [[-60, 0], [-5, 3.14]]) g.fillRect(dx + Math.sin(t * 9 + p) * 14, 40, 22, 50);
            poly([[10, -10], [55, -75 + bob], [85, -55 + bob], [40, 20]], skin);
            g.fillStyle = skin; g.fillRect(45, -105 + bob, 90, 45); g.fillRect(55, -52 + bob + Math.abs(bob), 70, 15);
            for (let i = 0; i < 6; i++) poly([[62 + i * 12, -60 + bob], [68 + i * 12, -46 + bob], [74 + i * 12, -60 + bob]], '#fff6dd');
            disc(78, -90 + bob, 9, '#ffe34a'); disc(81, -90 + bob, 4, '#111');
            g.restore();
        }
        // the capsule, with whoever is in it looking out
        function capsule(cx, cy, r, state, who) {
            disc(cx, cy, r, '#8a6a2c'); disc(cx, cy, r * .93, '#c89b3c');
            for (let i = 0; i < 12; i++) disc(cx + Math.cos(i * .5236) * r * .82, cy + Math.sin(i * .5236) * r * .82, r * .025, '#6a4f1e');
            g.fillStyle = '#6a4f1e'; g.fillRect(cx - r * .1, cy - r * 1.32, r * .2, r * .36);
            for (let i = 0; i < 4; i++) { const k = (t * .7 + i / 4) % 1; g.globalAlpha = .6 * (1 - k); disc(cx + Math.sin(i * 4) * r * .2 * k, cy - r * (1.32 + k * .5), r * (.07 + k * .16), state.strikes ? '#555' : '#fff'); g.globalAlpha = 1; }
            disc(cx, cy, r * .66, '#3a2a40');
            g.save(); g.beginPath(); g.arc(cx, cy, r * .62, 0, 7); g.clip();
            g.fillStyle = '#5a3f5e'; g.fillRect(cx - r, cy - r, r * 2, r * 2);
            shown.yaw += (pose.yaw - shown.yaw) * .2; shown.pitch += (pose.pitch - shown.pitch) * .2;
            const fx = cx - Math.sin(shown.yaw) * r * .3, fy = cy + r * .05 - shown.pitch * r * .25, f = r * .34, panic = state.phase === 'dino' || (state.phase === 'jump' && (state.time < 30 || state.strikes > 1));
            g.fillStyle = '#2f6fb0'; g.fillRect(cx - r * .3 - Math.sin(shown.yaw) * r * .1, cy + r * .3, r * .6, r * .5);
            disc(fx, fy, f, '#f2c095'); disc(fx, fy - f * .72, f * .62, '#7a4a28');
            const look = -Math.sin(shown.yaw) * f * .25;
            for (const s of [-1, 1]) { disc(fx + s * f * .38 + look, fy - f * .08, f * .3, '#c89b3c'); disc(fx + s * f * .38 + look, fy - f * .08, f * .23, '#eef9ff'); disc(fx + s * f * .38 + look * 1.5, fy - f * .08, f * (panic ? .06 : .11), '#1c1220'); }
            g.fillStyle = '#6a2a2a'; g.beginPath();
            if (panic) g.ellipse(fx + look, fy + f * .5, f * .2, f * (.24 + Math.sin(t * 14) * .05), 0, 0, 7);
            else g.ellipse(fx + look, fy + f * .42, f * .28, f * .14, 0, 0, Math.PI);
            g.fill();
            pose.hands.forEach((hand, i) => {
                const side = i ? 1 : -1;
                const x = hand ? cx + hand[0] * r * 1.1 : cx + side * r * .42 + (panic ? Math.sin(t * 13 + i) * r * .08 : 0);
                const y = hand ? cy - hand[1] * r * 1.1 - r * .1 : cy + (panic ? -r * .2 + Math.cos(t * 11 + i) * r * .15 : r * .45);
                disc(x, y, r * .1, '#f2c095');
            });
            g.restore();
            g.lineWidth = r * .05; g.strokeStyle = '#eecf7a'; g.beginPath(); g.arc(cx, cy, r * .64, 0, 7); g.stroke();
            g.fillStyle = '#fff1dc'; g.textAlign = 'center'; g.font = `900 ${r * .16}px Trebuchet MS, sans-serif`; g.fillText(who.toUpperCase(), cx, cy + r * .88);
        }

        function draw(state, who, dt) {
            t += dt;
            const w = canvas.width, h = canvas.height;
            take(state, who);
            shake = Math.max(0, shake - dt * 1.2);
            const still = typeof REDUCED !== 'undefined' && REDUCED;
            scenery(w, h, state);
            const jx = still ? 0 : Math.sin(t * 53) * shake * h * .02, jy = still ? 0 : Math.cos(t * 47) * shake * h * .02;
            const r = Math.min(w, h) * .25, chased = state.phase === 'dino';
            const cx = w * (chased ? .68 : .5) + jx, cy = h * .5 + jy + (still ? 0 : Math.sin(t * 1.7) * h * .015);
            if (chased) dinosaur(w * (.26 + Math.sin(t * 1.3) * .05), h * .68, h / 420);
            capsule(cx, cy, r, state, who);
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
        return { draw, pose(p) { if (p && Array.isArray(p.hands)) pose = p; }, get news() { return news; }, get stamp() { return stamp?.text || ''; } };
    }
    return { create, headline };
})();
if (typeof module !== 'undefined') module.exports = ContraptionTV;
