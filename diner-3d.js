// Short-Order Shambles: the cook's side of the counter.
import { kit } from './vrparty-3d.js?v=2';
const { THREE, mat, box, cyl, ball, panel } = kit;
const F = Diner.FOOD;
const LOOK = { bun: 0xd9964a, patty: 0x6b3a22, cheese: 0xffc933, lettuce: 0x6dbb45, tomato: 0xe5483a, pickle: 0x4f7a2a };
function food(kind, r = .075) {
    if (kind === 'bun') { const m = ball(r, mat(LOOK.bun)); m.scale.y = .42; return m; }
    if (kind === 'cheese') { const m = box(r * 1.75, .016, r * 1.75, mat(LOOK.cheese)); m.rotation.y = .5; return m; }
    if (kind === 'lettuce') return cyl(r * 1.12, .016, mat(LOOK.lettuce, { flatShading: true }), 0, 0, 0, r * .9, 9);
    if (kind === 'pickle') return cyl(r * .55, .018, mat(LOOK.pickle), 0, 0, 0);
    if (kind === 'tomato') return cyl(r * .85, .02, mat(LOOK.tomato), 0, 0, 0);
    return cyl(r * .95, .034, mat(LOOK.patty), 0, 0, 0);
}
function label(text, w, h, colour = '#ffd36b') { const p = panel(w, h, Math.round(w * 1200), Math.round(h * 1200)); p.userData.write([text], { size: Math.round(h * 800), color: colour }); return p; }

export const set = {
    sky: 0x2a1c22,
    camera: { eye: [0, 1.62, .3], look: [0, .95, -.55], fov: 66 },
    spectator: { eye: [0, 2.25, .55], look: [0, .9, -.65], fov: 52 },
    build({ root, control }) {
        root.add(box(5, .1, 5, mat(0x6a5048), 0, -.05, 0), box(5, 3, .1, mat(0xc9735a), 0, 1.5, -2.2));
        root.add(box(1.7, .06, .72, mat(0xb8bcc8, { metalness: .5, roughness: .35 }), 0, .86, -.66), box(1.7, .83, .06, mat(0x8a3b3b), 0, .42, -1.0));
        // the three plates, up on the pass so the tubs are never in the way
        root.add(box(1.34, .03, .3, mat(0x8a3b3b), 0, 1.085, -.84));
        for (const x of [-.66, .66]) root.add(box(.03, .2, .03, mat(0x8a3b3b), x, .98, -.93));
        const plates = [-.45, 0, .45].map((x, i) => {
            const g = new THREE.Group(); g.position.set(x, 1.12, -.82);
            const dish = cyl(.14, .016, mat(0xf4f2fa), 0, 0, 0, .11); g.add(dish);
            const ring = new THREE.Mesh(new THREE.TorusGeometry(.17, .012, 8, 36), mat(0xfff27a, { emissive: 0x998800 })); ring.rotation.x = -Math.PI / 2; g.add(ring);
            const stack = new THREE.Group(); g.add(stack);
            const name = panel(.34, .09, 408, 108); name.position.set(0, .34, -.1); g.add(name);
            const bar = box(.28, .022, .012, new THREE.MeshBasicMaterial({ color: 0x6dff9a }), 0, .27, -.1); g.add(bar);
            root.add(g); control('plate:' + i, g, .36, .2, .3);
            return { g, ring, stack, name, bar, shown: '' };
        });
        // ingredient tubs, in an arc under the hands
        F.forEach((f, i) => {
            const g = new THREE.Group(); g.position.set(-.55 + i * .22, .93, -.42);
            g.add(cyl(.09, .07, mat(0x3a3540), 0, -.01, 0, .075));
            for (let k = 0; k < 3; k++) { const m = food(f, .062); m.position.y = .035 + k * .022; g.add(m); }
            const t = label(f.toUpperCase(), .19, .045); t.position.set(0, -.02, .1); g.add(t);
            root.add(g); control('food:' + f, g, .205, .24, .2);
        });
        function button(id, x, colour, text) {
            const g = new THREE.Group(); g.position.set(x, .95, -.64);
            g.add(cyl(.07, .05, mat(colour), 0, 0, 0, .085));
            const t = label(text, .17, .05, '#fff1dc'); t.position.y = .1; g.add(t);
            root.add(g); control(id, g, .2, .24, .22);
        }
        button('bell', .74, 0xe0b34a, 'SERVE'); button('bin', -.74, 0x8a3b3b, 'BIN IT');
        const sign = panel(1.5, .34, 900, 204); sign.position.set(0, 1.95, -1.9); root.add(sign);
        const review = panel(1.5, .24, 900, 144); review.position.set(0, 1.62, -1.9); root.add(review); review.visible = false;
        let view = null;
        return {
            update(v, star, lines) {
                view = v;
                sign.userData.write(lines, { size: 70 });
                review.visible = !!v.review;
                if (v.review) review.userData.write([v.review.name + ': ' + v.review.text], { size: 44, color: v.review.ok ? '#9dff9a' : '#ff9a8a' });
                plates.forEach((p, i) => {
                    const d = v.plates[i] || { food: [], name: '', mood: 0 };
                    p.ring.visible = v.phase === 'play' && v.selected === i;
                    p.name.visible = p.bar.visible = !!d.name;
                    if (d.name) { p.name.userData.write([d.name], { size: 68 }); p.bar.scale.x = Math.max(.02, d.mood); p.bar.material.color.setHex(d.mood > .5 ? 0x6dff9a : d.mood > .25 ? 0xffd34a : 0xff5a4a); }
                    const key = d.food.join();
                    if (key !== p.shown) { p.shown = key; p.stack.clear(); d.food.forEach((f, k) => { const m = food(f); m.position.y = .03 + k * .028; p.stack.add(m); }); }
                });
            }
        };
    }
};
