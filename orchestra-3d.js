// The Reluctant Orchestra: the view from the conductor's podium.
import { kit } from './vrparty-3d.js?v=2';
const { THREE, mat, box, cyl, ball, panel } = kit;
const COLOURS = ['#ff7a6a', '#6fb6f0', '#8fe27a', '#ffd34a', '#d79bff', '#ff9ad0'];

export const set = {
    sky: 0x1c1024,
    camera: { eye: [0, 1.68, .3], look: [0, 1.12, -.9], fov: 70 },
    spectator: { eye: [0, 2.5, 1.1], look: [0, .95, -.9], fov: 55 },
    build({ root, control }) {
        root.add(box(6, .1, 6, mat(0x6a4430), 0, -.05, 0), box(6, 4, .1, mat(0x5a1c2e), 0, 2, -2.8), box(.7, .12, .5, mat(0x3a2418), 0, .06, .1));
        for (let i = 0; i < 13; i++) root.add(cyl(.09, 3.6, mat(i % 2 ? 0x6e2238 : 0x52182a), -2.4 + i * .4, 1.8, -2.7));
        const players = new Map(), notes = [];
        const sign = panel(1.5, .34, 900, 204); sign.position.set(0, 2.2, -2.1); root.add(sign);
        const card = panel(.62, .16, 620, 160); card.position.set(0, 1.02, -.5); card.rotation.x = -.6; root.add(card);
        let view = null;
        function musician(p) {
            const g = new THREE.Group(), colour = COLOURS[p.seat % 6];
            const body = new THREE.Group(); g.add(body);
            body.add(cyl(.09, .32, mat(colour), 0, .72, 0, .13), ball(.1, mat(0xf2c095), 0, .98, 0));
            for (const x of [-.035, .035]) body.add(ball(.014, mat(0x1c1220), x, 1.0, .092));
            const horn = cyl(.02, .22, mat(0xe0b34a, { metalness: .6 }), 0, .8, .14, .07); horn.rotation.x = -1.2; body.add(horn);
            g.add(box(.36, .5, .04, mat(0x2a1a14), 0, .3, .12));
            const stand = new THREE.Group(); stand.position.set(0, .66, .2); g.add(stand);
            const lamp = box(.3, .14, .03, mat(0x333040)); stand.add(lamp);
            const tag = panel(.3, .14, 360, 168); tag.position.z = .022; stand.add(tag);
            const eye = new THREE.Group(); eye.position.set(0, 1.3, 0); g.add(eye);
            const eyeArt = panel(.18, .12, 180, 120); eyeArt.userData.write(['👁'], { size: 80, bg: 'rgba(0,0,0,.45)' }); eye.add(eyeArt);
            root.add(g);
            control('cue:' + p.seat, stand, .4, .3, .2);
            control('glare:' + p.seat, eye, .24, .17, .2);
            return { g, body, lamp, tag, eye, bounce: 0, wonky: 0 };
        }
        return {
            update(v, star, lines, who) {
                view = v;
                sign.userData.write(lines, { size: 66 });
                const n = v.players.length, seen = new Set();
                v.players.forEach((p, i) => {
                    seen.add(p.id);
                    let m = players.get(p.id);
                    if (!m) { m = musician(p); players.set(p.id, m); }
                    // a curve of chairs, all within a glance and a point
                    const a = n > 1 ? (i / (n - 1) - .5) * Math.min(2.1, .45 * n) : 0;
                    m.g.position.set(Math.sin(a) * 1.25, 0, .15 - Math.cos(a) * 1.25); m.g.rotation.y = -a;
                    const wanted = who.star && star?.wants.includes(p.seat);
                    m.tag.userData.write([p.name, p.cued ? '♪ playing' : wanted ? 'CUE ME' : 'resting'], { size: 46, bg: p.cued ? '#1d6a3a' : wanted ? '#8a6a10' : 'rgba(16,12,28,.9)' });
                    m.eye.visible = v.phase === 'play' && v.hunting && !v.caught;
                });
                for (const [id, m] of players) if (!seen.has(id)) { root.remove(m.g); players.delete(id); }
                card.visible = who.star && v.phase === 'play' && !!star;
                if (card.visible) card.userData.write(['THE SCORE: ' + (v.players.filter(p => star.wants.includes(p.seat)).map(p => p.name).join(' + ') || '…'), `new page in ${star.next}`], { size: 40 });
            },
            event(ev) {
                const m = players.get(ev.id);
                if (!m || (ev.type !== 'note' && ev.type !== 'fluff')) return;
                m.bounce = .25; if (ev.odd) m.wonky = .45;
                if (ev.type === 'note') { const note = ball(.028, new THREE.MeshBasicMaterial({ color: 0xfff1dc })); note.position.copy(m.g.position).y = 1.12; root.add(note); notes.push({ note, age: 0 }); }
            },
            frame(dt, t) {
                for (const m of players.values()) {
                    m.bounce = Math.max(0, m.bounce - dt); m.wonky = Math.max(0, m.wonky - dt);
                    m.body.position.y = m.bounce * .2; m.body.rotation.z = Math.sin(t * 30) * m.wonky * .12;
                }
                for (let i = notes.length - 1; i >= 0; i--) { const n = notes[i]; n.age += dt; n.note.position.y += dt * .5; if (n.age > .8) { root.remove(n.note); notes.splice(i, 1); } }
            }
        };
    }
};
