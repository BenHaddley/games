// Giant's Pantry: the table in 3D. Used by the giant (WebXR or a screen) and by the big screen.
// Table coordinates from giantspantry-play.js are metres times SCALE, centred in front of the giant.
import * as THREE from 'three';

const P = Pantry, SCALE = 1.05, TOP = .88;
const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: .7, ...extra });
const mesh = (geo, material, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, material); m.position.set(x, y, z); return m; };
const box = (w, h, d, material, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z);
const cyl = (r, h, material, x, y, z, r2 = r) => mesh(new THREE.CylinderGeometry(r, r2, h, 24), material, x, y, z);
const flat = (geo, color, opacity, y) => { const m = mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }), 0, y, 0); m.rotation.x = -Math.PI / 2; return m; };
function textSprite(text, size = .07, colour = '#fff1dc') {
    const c = document.createElement('canvas'); c.width = 512; c.height = 128;
    const g = c.getContext('2d'); g.font = '900 74px Trebuchet MS, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 14; g.strokeStyle = '#1c0f18'; g.strokeText(text, 256, 64, 490); g.fillStyle = colour; g.fillText(text, 256, 64, 490);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false })); s.scale.set(size * 4, size, 1); s.renderOrder = 8;
    return s;
}
// a critter is the shared puppet painted onto a card that always faces you
function critterCard(face, name) {
    const g = new THREE.Group(), canvas = document.createElement('canvas'), art = document.createElement('canvas');
    canvas.width = 160; canvas.height = 150;
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, alphaTest: .05 }));
    sprite.center.set(.5, .06); sprite.scale.set(.176, .165, 1); g.add(sprite);
    const shadow = flat(new THREE.CircleGeometry(.055, 20), 0x000000, .3, .002); g.add(shadow);
    const tag = textSprite(name, .038); tag.position.y = .19; g.add(tag);
    const cheese = mesh(new THREE.ConeGeometry(.022, .03, 3), mat(0xffc933, { emissive: 0x4a3400 }), .062, .1, 0); cheese.rotation.z = -1.2; g.add(cheese);
    let shown = '';
    g.userData.draw = (pose, t) => {
        const beat = pose === 'run' ? Math.floor(t * 9) % 4 : Math.floor(t * 3) % 2;
        if (shown !== pose + beat) { shown = pose + beat; KaboomArt.portrait(canvas, face, pose, t); texture.needsUpdate = true; }
        sprite.position.y = pose === 'run' ? Math.abs(Math.sin(t * 14)) * .012 : 0;
    };
    g.userData.cheese = cheese;
    return g;
}
function handModel() {
    const h = new THREE.Group(), skin = mat(0xf0b98a);
    h.add(box(.13, .04, .12, skin, 0, 0, .01));
    for (let i = 0; i < 4; i++) h.add(box(.027, .035, .1, skin, -.049 + i * .033, 0, -.095));
    const thumb = box(.03, .035, .08, skin, .085, 0, .005); thumb.rotation.y = -.7; h.add(thumb);
    h.add(box(.11, .05, .14, mat(0x7a3b8a), 0, .005, .13));
    return h;
}

export function createTable(container, { onSlam = () => {}, onPress = () => {}, onTick = () => {}, onSession = () => {}, watching = false }) {
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local-floor');
    container.replaceChildren(renderer.domElement);
    const scene = new THREE.Scene(); scene.background = new THREE.Color(0x2b1d2e);
    scene.add(new THREE.HemisphereLight(0xfff1dc, 0x3a2430, 2));
    const sun = new THREE.DirectionalLight(0xffdca8, 1.4); sun.position.set(-1, 2.5, 1); scene.add(sun);

    const camera = new THREE.PerspectiveCamera(55, 1, .05, 20);         // the giant's eyes
    const over = new THREE.PerspectiveCamera(45, 1, .05, 20);           // the big screen's view
    const porthole = new THREE.PerspectiveCamera(75, 1.5, .05, 20);     // "what the giant sees"
    camera.position.set(0, 1.6, .02);

    const room = new THREE.Group(); scene.add(room);                    // the kitchen
    room.add(box(5, .1, 5, mat(0x5a4636), 0, -.05, 0));
    const wall = mat(0x6d8a86); room.add(box(5, 3, .1, wall, 0, 1.5, -1.8), box(.1, 3, 4, wall, -2.2, 1.5, 0), box(.1, 3, 4, wall, 2.2, 1.5, 0));
    for (let i = 0; i < 9; i++) room.add(cyl(.09, .2, mat([0xc96a4a, 0xe0b34a, 0x5a8fbf][i % 3]), -1.2 + i * .3, 1.55, -1.66));
    room.add(box(2.9, .05, .2, mat(0x8a6038), 0, 1.42, -1.66));

    const table = new THREE.Group(); table.position.set(0, TOP, -.56); table.scale.setScalar(SCALE); scene.add(table);
    const size = P.HALF * 2;
    table.add(box(size + .08, .05, size + .08, mat(0x8a5a32), 0, -.026, 0));
    const cloth = document.createElement('canvas'); cloth.width = cloth.height = 256;
    { const g = cloth.getContext('2d'); g.fillStyle = '#f3e6c4'; g.fillRect(0, 0, 256, 256); g.fillStyle = 'rgba(200,70,60,.22)'; for (let i = 0; i < 8; i += 2) { g.fillRect(i * 32, 0, 32, 256); g.fillRect(0, i * 32, 256, 32); } }
    const clothTex = new THREE.CanvasTexture(cloth); clothTex.colorSpace = THREE.SRGBColorSpace;
    const top = mesh(new THREE.PlaneGeometry(size, size), mat(0xffffff, { map: clothTex }), 0, 0, 0); top.rotation.x = -Math.PI / 2; table.add(top);
    for (const x of [-1, 1]) for (const z of [-1, 1]) table.add(box(.07, TOP / SCALE, .07, mat(0x6a4426), x * .55, -TOP / SCALE / 2, z * .55));
    // the mousehole, the cheese, the pepper pot and the cups
    const holeDisc = flat(new THREE.CircleGeometry(P.HOLE.r, 32), 0x1c0f18, 1, .003); holeDisc.position.set(P.HOLE.x, .003, P.HOLE.z); table.add(holeDisc);
    const arch = mesh(new THREE.TorusGeometry(.07, .022, 10, 24, Math.PI), mat(0x6a4426), P.HOLE.x, 0, P.HOLE.z - .05); table.add(arch);
    const holeText = textSprite('HOME', .035, '#9dff9a'); holeText.position.set(P.HOLE.x, .12, P.HOLE.z - .05); table.add(holeText);
    table.add(cyl(P.CHEESE.r, .012, mat(0xdfe6ee), P.CHEESE.x, .006, P.CHEESE.z));
    const wedge = cyl(.065, .06, mat(0xffc933), P.CHEESE.x, .042, P.CHEESE.z); wedge.geometry = new THREE.CylinderGeometry(.065, .065, .06, 3); table.add(wedge);
    const pot = new THREE.Group(); pot.position.set(P.PEPPER.x, 0, P.PEPPER.z);
    pot.add(cyl(.038, .11, mat(0x3a3540), 0, .055, 0, .046), mesh(new THREE.SphereGeometry(.038, 16, 10), mat(0xb8b8c0, { metalness: .6 }), 0, .115, 0)); table.add(pot);
    const potText = textSprite('PEPPER', .03); potText.position.set(P.PEPPER.x, .2, P.PEPPER.z); table.add(potText);
    const cups = P.CUPS.map((c, i) => {
        const g = new THREE.Group(), china = mat([0x6fb6f0, 0xff93bd, 0xa6f28a, 0xfff39a][i], { side: THREE.DoubleSide });
        g.add(mesh(new THREE.CylinderGeometry(.055, .078, .095, 24, 1, true), china, 0, .048, 0), cyl(.055, .006, china, 0, .096, 0));
        const handle = mesh(new THREE.TorusGeometry(.03, .009, 8, 20), china, .075, .05, 0); g.add(handle);
        g.position.set(c.x, 0, c.z); table.add(g); return g;
    });

    const marker = new THREE.Group(); marker.visible = false;
    marker.add(flat(new THREE.RingGeometry(.075, .095, 40), 0xfff27a, .95, .012), flat(new THREE.CircleGeometry(.075, 40), 0xffd34a, .2, .011)); table.add(marker);
    const sign = document.createElement('canvas'); sign.width = 1024; sign.height = 256;
    const signTex = new THREE.CanvasTexture(sign); signTex.colorSpace = THREE.SRGBColorSpace;
    const signMesh = mesh(new THREE.PlaneGeometry(1.2, .3), new THREE.MeshBasicMaterial({ map: signTex, transparent: true }), 0, 1.6, -1.45); scene.add(signMesh);
    function writeSign(lines) {
        const g = sign.getContext('2d'); g.clearRect(0, 0, 1024, 256);
        g.fillStyle = 'rgba(28,15,24,.85)'; g.beginPath(); g.roundRect(0, 0, 1024, 256, 30); g.fill();
        g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff1dc';
        lines.forEach((l, i) => { g.font = `900 ${i ? 46 : 70}px Trebuchet MS, sans-serif`; g.fillText(l, 512, 128 + (i - (lines.length - 1) / 2) * 74, 990); });
        signTex.needsUpdate = true;
    }

    const cards = new Map(), slams = new Map(), pops = [];
    let view = null, t = 0, sneeze = 0;
    function update(v, signLines) {
        view = v;
        const key = signLines.join('|');
        if (key !== writeSign.key) { writeSign.key = key; writeSign(signLines); }
        const seen = new Set();
        for (const p of v.players) {
            seen.add(p.id);
            let c = cards.get(p.id);
            if (!c) { c = critterCard(p.face, p.name); c.position.set(p.x, 0, p.z); table.add(c); cards.set(p.id, c); }
            c.userData.p = p;
        }
        for (const [id, c] of cards) if (!seen.has(id)) { table.remove(c); cards.delete(id); }
        const live = new Set();
        for (const s of v.slams) {
            live.add(s.id);
            if (slams.has(s.id)) continue;
            const g = new THREE.Group(); g.position.set(s.x, 0, s.z);
            const shadow = flat(new THREE.CircleGeometry(P.SLAM.r, 36), 0x000000, .2, .008), hand = handModel();
            g.add(shadow, hand); table.add(g); slams.set(s.id, { g, shadow, hand, age: s.age });
        }
        for (const [id, s] of slams) if (!live.has(id)) s.gone = true;
    }
    function pop(text, x, z, colour) {
        const s = textSprite(text, .055, colour); s.position.set(x, .2, z); table.add(s); pops.push({ s, age: 0 });
    }

    // ── the giant's hands ─────────────────────────────────────────────────────
    const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TOP), tmp = new THREE.Vector3();
    function onTable(origin, dir) {
        ray.set(origin, dir);
        if (!ray.ray.intersectPlane(plane, tmp)) return null;
        const p = table.worldToLocal(tmp.clone());
        if (Math.abs(p.x) > P.HALF + .08 || Math.abs(p.z) > P.HALF + .08) return null;
        const at = { x: Math.max(-P.HALF, Math.min(P.HALF, p.x)), z: Math.max(-P.HALF, Math.min(P.HALF, p.z)) };
        return view ? P.snap(view, at.x, at.z) : at;
    }
    let lastSlam = 0;
    function slam(at) {
        const now = performance.now();
        // between rounds any press means "begin", wherever the hand is pointing
        if (!view || now - lastSlam < 500 && view.phase !== 'play' || now - lastSlam < 300) return false;
        if (view.phase === 'play' && (!at || !view.ready)) return false;
        lastSlam = now; onPress(); onSlam(at?.x ?? 0, at?.z ?? 0); return true;
    }
    const el = renderer.domElement; el.style.touchAction = 'none';
    let hover = null;
    const atPointer = e => {
        const r = el.getBoundingClientRect();
        ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera);
        return onTable(ray.ray.origin.clone(), ray.ray.direction.clone());
    };
    if (!watching) {
        el.addEventListener('pointermove', e => { hover = atPointer(e); });
        el.addEventListener('pointerdown', e => { hover = atPointer(e); slam(hover); });
    }

    let session = null, fitFrames = 0;
    const rig = new THREE.Group(); scene.add(rig);
    function fit() {                                          // the table comes to you: in front, a little below your chin
        camera.updateWorldMatrix(true, false); camera.getWorldPosition(tmp);
        const e = new THREE.Euler().setFromQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()), 'YXZ');
        const height = Math.max(.45, Math.min(1.15, tmp.y - .68));
        table.rotation.y = e.y;
        table.position.set(tmp.x - Math.sin(e.y) * .62, height, tmp.z - Math.cos(e.y) * .62);
        plane.constant = -height;
        signMesh.rotation.y = e.y; signMesh.position.set(tmp.x - Math.sin(e.y) * 1.5, height + .75, tmp.z - Math.cos(e.y) * 1.5);
    }
    const hands = watching ? [] : [0, 1].map(i => {
        const c = renderer.xr.getController(i), model = handModel();
        model.scale.setScalar(.55); c.add(model); scene.add(c);
        const beam = box(.003, .003, 1, new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: .5 }), 0, 0, -.5); c.add(beam);
        const hand = { c, beam, source: null, target: null, down: false, stick: false, y: null };
        const act = () => { if (slam(hand.target)) buzz(hand, .8, 70); };
        hand.act = act;
        c.addEventListener('connected', e => { hand.source = e.data; });
        c.addEventListener('disconnected', () => { hand.source = null; });
        c.addEventListener('selectstart', act);
        c.addEventListener('squeezestart', act);
        return hand;
    });
    function buzz(h, power, ms) { try { h.source?.gamepad?.hapticActuators?.[0]?.pulse(power, ms); } catch (_) {} }
    function aim(dt) {
        let shown = null;
        for (const h of hands) {
            h.c.visible = !!session;
            if (!session) continue;
            const at = h.c.getWorldPosition(new THREE.Vector3()), dir = new THREE.Vector3(0, 0, -1).applyQuaternion(h.c.getWorldQuaternion(new THREE.Quaternion()));
            h.target = onTable(at, dir);
            // slapping the table: the hand coming down through table height
            const local = table.worldToLocal(at.clone());
            const over = Math.abs(local.x) < P.HALF && Math.abs(local.z) < P.HALF;
            if (h.y !== null && over && local.y < .07 && h.y >= .07 && (h.y - local.y) / Math.max(.001, dt) > .35) { if (slam(P.snap(view || { players: [] }, local.x, local.z))) buzz(h, 1, 90); }
            h.y = local.y;
            h.beam.visible = !!h.target;
            if (h.target) { const len = table.localToWorld(new THREE.Vector3(h.target.x, 0, h.target.z)).distanceTo(at); h.beam.scale.z = len; h.beam.position.z = -len / 2; shown ||= h.target; }
            const b = h.source?.gamepad?.buttons || [];
            const face = !!(b[4]?.pressed || b[5]?.pressed);
            if (face && !h.down) h.act();
            h.down = face;
            const click = !!b[3]?.pressed;
            if (click && !h.stick) fit();
            h.stick = click;
        }
        return shown;
    }
    async function enterVR() {
        const s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
        session = s; fitFrames = 8;
        s.addEventListener('end', () => { session = null; table.position.set(0, TOP, -.56); table.rotation.y = 0; plane.constant = -TOP; signMesh.position.set(0, 1.6, -1.45); signMesh.rotation.y = 0; camera.position.set(0, 1.6, .02); size_ = ''; onSession(false); });
        await renderer.xr.setSession(s);
        onSession(true);
    }

    let size_ = '';
    function resize() {
        const w = container.clientWidth || innerWidth, h = container.clientHeight || innerHeight;
        size_ = w + 'x' + h;
        if (renderer.xr.isPresenting) return;
        renderer.setSize(w, h, false);
        camera.aspect = over.aspect = w / h;
        // far enough back that the whole table fits, whatever the shape of the screen
        const spread = Math.max(1, 1.15 / camera.aspect);
        camera.position.set(0, .88 + .86 * spread, -.56 + .86 * spread); camera.lookAt(0, .84, -.56);
        over.position.set(0, .88 + 1.25 * spread, -.56 + .95 * spread); over.lookAt(0, .86, -.56);
        camera.updateProjectionMatrix(); over.updateProjectionMatrix();
    }

    let pose = null, last = performance.now();
    renderer.setAnimationLoop(() => {
        const now = performance.now(), dt = Math.min(.1, (now - last) / 1000); last = now; t += dt;
        if (!session && size_ !== (container.clientWidth || innerWidth) + 'x' + (container.clientHeight || innerHeight)) resize();
        onTick();
        const still = typeof REDUCED !== 'undefined' && REDUCED;
        for (const c of cards.values()) {
            const p = c.userData.p;
            c.visible = p.hidden < 0;
            const k = Math.min(1, dt * 14);
            if (Math.hypot(p.x - c.position.x, p.z - c.position.z) > .2) c.position.set(p.x, 0, p.z);
            else { c.position.x += (p.x - c.position.x) * k; c.position.z += (p.z - c.position.z) * k; }
            c.userData.draw(p.stun > 0 ? 'splat' : view.phase === 'over' ? (view.winner === 'critters' ? 'cheer' : 'sulk') : p.moving ? 'run' : 'idle', t);
            c.userData.cheese.visible = p.carry;
        }
        cups.forEach((g, i) => {
            const lift = view?.lifts[i] > 0;
            g.position.y += ((lift ? .2 : 0) - g.position.y) * Math.min(1, dt * 12);
            const occupied = view?.players.some(p => p.hidden === i);
            g.rotation.z = occupied && !lift && !still ? Math.max(0, Math.sin(t * 5 + i) - .93) * 1.6 : 0;     // a telltale rattle, now and then
        });
        for (const [id, s] of slams) {
            s.age += dt;
            const k = Math.min(1, s.age / P.SLAM.warn);
            s.shadow.material.opacity = .15 + k * .45; s.shadow.scale.setScalar(.5 + k * .5);
            s.hand.position.y = .03 + (1 - k * k * k) * .55 + (s.age > P.SLAM.warn + .25 ? (s.age - P.SLAM.warn - .25) * 1.2 : 0);
            if (s.age > P.SLAM.warn + .6 && s.gone) { table.remove(s.g); slams.delete(id); }
            else if (s.age > P.SLAM.warn + .6) s.g.visible = false;
        }
        for (let i = pops.length - 1; i >= 0; i--) { const q = pops[i]; q.age += dt; q.s.position.y += dt * .12; if (q.age > 1.3) { table.remove(q.s); pops.splice(i, 1); } }
        sneeze = view?.sneeze || 0;
        pot.rotation.z = sneeze > 0 ? 1.4 : 0; potText.visible = view ? view.pepper <= 0 : true;
        if (session && fitFrames > 0 && --fitFrames === 0) fit();
        table.updateMatrixWorld(true);
        const target = session ? aim(dt) : hover;
        marker.visible = !!target && !watching && view?.phase === 'play';
        if (marker.visible) { marker.position.set(target.x, 0, target.z); marker.scale.setScalar(view.ready ? 1 : .6); }
        // a sneeze: everything wobbles
        scene.position.x = sneeze > P.SLAM.r && !still ? Math.sin(t * 40) * .012 * Math.min(1, sneeze - 2.8 > 0 ? (sneeze - 2.8) : .15) : 0;

        if (!watching) { renderer.render(scene, camera); return; }
        const w = container.clientWidth, h = container.clientHeight;
        renderer.setScissorTest(false); renderer.setViewport(0, 0, w, h); renderer.render(scene, over);
        if (pose) {                                            // the inset: through the giant's eyes
            const iw = Math.round(w * .24), ih = Math.round(iw / porthole.aspect), x = w - iw - 16, y = Math.round(h * .12);
            porthole.position.set(pose.x, 1.6, -.56 + pose.z); porthole.rotation.set(pose.pitch, pose.yaw, 0, 'YXZ'); porthole.updateProjectionMatrix();
            renderer.setScissorTest(true); renderer.setViewport(x, y, iw, ih); renderer.setScissor(x, y, iw, ih); renderer.render(scene, porthole); renderer.setScissorTest(false);
        }
    });
    resize();

    return {
        update, pop, enterVR, fit,
        endVR: () => session?.end(),
        get presenting() { return renderer.xr.isPresenting; },
        pose(p) { if (p) pose = p; },
        // the giant's head, relative to the table's centre, for the big screen's inset
        head() {
            const e = new THREE.Euler().setFromQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()), 'YXZ'), at = camera.getWorldPosition(new THREE.Vector3());
            const local = table.worldToLocal(at.clone()).multiplyScalar(SCALE);
            return { x: +local.x.toFixed(2), z: +local.z.toFixed(2), yaw: +(e.y - table.rotation.y).toFixed(2), pitch: +e.x.toFixed(2) };
        },
        // for tests: where a table point is on screen and in the world
        screenOf(x, z) { camera.updateMatrixWorld(true); const v = table.localToWorld(new THREE.Vector3(x, 0, z)).project(camera), r = el.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; },
        worldOf(x, z) { const v = table.localToWorld(new THREE.Vector3(x, 0, z)); return [v.x, v.y, v.z]; },
        targets: () => hands.map(h => h.target)
    };
}
