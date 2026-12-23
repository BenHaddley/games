// Keeper of the Light: the view from the top of the lighthouse.
import { kit } from './vrparty-3d.js?v=2';
const { THREE, mat, box, cyl, ball, cone, panel } = kit;
const SEA = -.2, SCALE = 2.6;                              // one unit of sea is 2.6 m
const at = (p, y = 0) => new THREE.Vector3(p.x * SCALE, SEA + y, p.z * SCALE);

export const set = {
    sky: 0x070b1a,
    camera: { eye: [0, 1.6, .25], look: [0, SEA, -1.5], fov: 68 },
    spectator: { eye: [0, 3.6, .9], look: [0, SEA, -1.35], fov: 52 },
    build({ root }) {
        const sea = new THREE.Mesh(new THREE.CircleGeometry(SCALE * 1.04, 48, 0, Math.PI), mat(0x0d2140, { roughness: .35 }));
        sea.rotation.x = -Math.PI / 2; sea.position.y = SEA; root.add(sea);
        root.add(cyl(.22, 1.1, mat(0xe9e2d0), 0, SEA - .1, .62, .3), cyl(.29, .08, mat(0xc0392b), 0, SEA + .5, .62));       // behind the harbour, never over it
        const harbour = new THREE.Mesh(new THREE.RingGeometry(.22, .31, 40), new THREE.MeshBasicMaterial({ color: 0x6dff9a })); harbour.rotation.x = -Math.PI / 2; harbour.position.y = SEA + .012; root.add(harbour);
        for (let i = 0; i < 90; i++) root.add(ball(.012, new THREE.MeshBasicMaterial({ color: 0xbfd4ff }), Math.sin(i * 2.4) * 6, 1.4 + (i % 13) * .22, -3.5 - (i % 7) * .4));
        const spot = new THREE.Group(); root.add(spot);
        const glow = new THREE.Mesh(new THREE.CircleGeometry(.2 * SCALE, 48), new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: .26, depthWrite: false })); glow.rotation.x = -Math.PI / 2; glow.position.y = .015; spot.add(glow);
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.04, .2 * SCALE, 1, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: .07, side: THREE.DoubleSide, depthWrite: false })); root.add(shaft);
        const sign = panel(1.5, .34, 900, 204); sign.position.set(0, 1.85, -2.6); root.add(sign);
        const rocks = [], boats = new Map();
        const monster = new THREE.Group(); root.add(monster);
        monster.add(ball(.13, mat(0x2f8a5a), 0, .05, 0), ball(.09, mat(0x2f8a5a), -.18, 0, .04), ball(.07, mat(0x2f8a5a), -.31, -.01, 0));
        for (const x of [-.05, .05]) monster.add(ball(.035, mat(0xffe34a, { emissive: 0xaa8800 }), x, .14, .08));
        monster.visible = false;
        function boat(p, colour) {
            const g = new THREE.Group();
            g.add(box(.2, .06, .11, mat(0x8a5a32), 0, .035, 0), box(.012, .17, .012, mat(0x6a4426), 0, .14, 0));
            const sail = cone(.075, .13, mat(colour), .01, .14, 0, 3); g.add(sail);
            g.add(ball(.025, new THREE.MeshBasicMaterial({ color: colour }), 0, .24, 0));
            const ping = new THREE.Mesh(new THREE.RingGeometry(.14, .17, 32), new THREE.MeshBasicMaterial({ color: colour, side: THREE.DoubleSide })); ping.rotation.x = -Math.PI / 2; ping.position.y = .02; g.add(ping);
            const tag = panel(.34, .09, 340, 90); tag.position.y = .34; tag.userData.write([p.name], { size: 56, bg: 'rgba(0,0,0,.6)', color: colour }); g.add(tag);
            g.userData = { ping, sail };
            root.add(g); return g;
        }
        let view = null;
        const beam = new THREE.Vector3(0, SEA, -1.3);
        return {
            update(v, star, lines) {
                view = v;
                sign.userData.write(lines, { size: 70 });
                // rocks appear and vanish with the light
                v.rocks.forEach((o, i) => {
                    if (!rocks[i]) { const m = new THREE.Mesh(new THREE.DodecahedronGeometry(1), mat(0x8a8796, { flatShading: true })); root.add(m); rocks[i] = m; }
                    rocks[i].position.copy(at(o, .03)); rocks[i].scale.setScalar(o.r * SCALE); rocks[i].visible = true;
                });
                for (let i = v.rocks.length; i < rocks.length; i++) rocks[i].visible = false;
                monster.visible = !!v.monster; if (v.monster) monster.position.copy(at(v.monster));
                const seen = new Set();
                for (const p of v.players) {
                    seen.add(p.id);
                    let b = boats.get(p.id);
                    if (!b) { b = boat(p, ['#ff7a6a', '#6fb6f0', '#8fe27a', '#ffd34a', '#d79bff', '#ff9ad0'][p.seat % 6]); b.position.copy(at(p)); boats.set(p.id, b); }
                    b.userData.p = p;
                }
                for (const [id, b] of boats) if (!seen.has(id)) { root.remove(b); boats.delete(id); }
            },
            frame(dt, t) {
                if (!view) return;
                const k = Math.min(1, dt * 12);
                beam.lerp(at(view.beam), k);
                spot.position.copy(beam);
                const lamp = new THREE.Vector3(0, SEA + .75, .1), mid = lamp.clone().add(beam).multiplyScalar(.5), len = lamp.distanceTo(beam);
                shaft.position.copy(mid); shaft.scale.set(1, len, 1);
                shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), lamp.clone().sub(beam).normalize());
                for (const b of boats.values()) {
                    const p = b.userData.p, to = at(p);
                    if (b.position.distanceTo(to) > .8) b.position.copy(to); else {
                        const dx = to.x - b.position.x, dz = to.z - b.position.z;
                        if (Math.hypot(dx, dz) > .004) b.rotation.y = Math.atan2(-dz, dx);
                        b.position.lerp(to, k);
                    }
                    b.rotation.z = p.down ? 1.4 : Math.sin(t * 2.4 + p.seat) * .08;
                    b.userData.ping.visible = p.horn;
                    if (p.horn) b.userData.ping.scale.setScalar(1 + (t * 3 % 1) * 1.6);
                }
            }
        };
    }
};
