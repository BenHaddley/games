// The headset side every vrparty game shares: the renderer, WebXR, and easy-to-touch controls.
// A game builds its scene and registers controls; nothing is ever grabbed or aimed precisely.
// Everything hangs off `root`, laid out for eyes 1.6 m up at (0, 0), looking towards -z.
import * as THREE from 'three';

const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: .65, ...extra });
const mesh = (geo, material, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, material); m.position.set(x, y, z); return m; };
export const kit = {
    THREE, mat, mesh,
    box: (w, h, d, material, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z),
    cyl: (r, h, material, x, y, z, r2 = r, seg = 24) => mesh(new THREE.CylinderGeometry(r, r2, h, seg), material, x, y, z),
    ball: (r, material, x, y, z) => mesh(new THREE.SphereGeometry(r, 20, 14), material, x, y, z),
    cone: (r, h, material, x, y, z, seg = 20) => mesh(new THREE.ConeGeometry(r, h, seg), material, x, y, z),
    // a flat board you can write on
    panel(w, h, pw, ph) {
        const canvas = document.createElement('canvas'); canvas.width = pw; canvas.height = ph;
        const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4;
        const m = mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texture, transparent: true }));
        let last = '';
        m.userData.write = (lines, { bg = 'rgba(16,12,28,.88)', size = 60, color = '#fff1dc' } = {}) => {
            const key = lines.join('|') + bg + color;
            if (key === last) return;
            last = key;
            const g = canvas.getContext('2d');
            g.clearRect(0, 0, pw, ph);
            if (bg) { g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, pw, ph, 28); g.fill(); }
            g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color;
            lines.forEach((l, i) => { g.font = `900 ${size}px Trebuchet MS, sans-serif`; g.fillText(l, pw / 2, ph / 2 + (i - (lines.length - 1) / 2) * size * 1.2, pw - 24); });
            texture.needsUpdate = true;
        };
        return m;
    }
};

export function createStage(container, game, { onPress = () => {}, onTick = () => {}, onSession = () => {}, watching = false }) {
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local-floor');
    container.replaceChildren(renderer.domElement);
    const scene = new THREE.Scene(); scene.background = new THREE.Color(game.sky ?? 0x241a30);
    scene.add(new THREE.HemisphereLight(0xfff1dc, 0x2a2440, 2.1));
    const sun = new THREE.DirectionalLight(0xffdca8, 1.2); sun.position.set(-1, 3, 1); scene.add(sun);
    const root = new THREE.Group(); scene.add(root);
    const camera = new THREE.PerspectiveCamera(60, 1, .05, 40);
    const over = new THREE.PerspectiveCamera(50, 1, .05, 40);
    const inset = new THREE.PerspectiveCamera(75, 1.5, .05, 40);
    const view = game.camera, spectator = game.spectator || view;
    const home = () => { camera.position.set(...view.eye); camera.lookAt(...view.look); };

    // ── controls: an invisible area much bigger than the picture ──
    const controls = new Map(), ghost = new THREE.MeshBasicMaterial({ visible: false }), pressed = new Map(), when = new Map();
    function control(id, obj, w, h, d = .12) {
        const hit = kit.box(w, h, d, ghost);
        hit.userData.control = id; hit.userData.size = [w, h, d];
        obj.add(hit); controls.set(id, { obj, hit });
        return obj;
    }
    const api = { ...kit, scene, root, control };
    const built = game.build(api);

    const shown = o => { for (let n = o; n; n = n.parent) if (!n.visible) return false; return true; };
    const reachable = () => [...controls.values()].filter(c => shown(c.hit));
    const ray = new THREE.Raycaster(), tmp = new THREE.Vector3(), q = new THREE.Quaternion(), centre = new THREE.Vector3();
    // the areas are generous and can stand in front of one another: of all the ray passes through,
    // take the one whose middle is nearest to where it points
    function direct() {
        let best = null, near = Infinity;
        for (const { object } of ray.intersectObjects(reachable().map(c => c.hit), false)) {
            const a = object.getWorldPosition(centre).sub(ray.ray.origin).angleTo(ray.ray.direction);
            if (a < near) { near = a; best = object.userData.control; }
        }
        return best;
    }
    const SNAP = 8 * Math.PI / 180, HOLD = 11 * Math.PI / 180;
    function pointed(origin, dir, held) {
        ray.set(origin, dir);
        const hit = direct();
        if (hit) return hit;
        const angle = c => c.hit.getWorldPosition(centre).sub(origin).angleTo(dir);
        const old = held && controls.get(held);
        if (old && shown(old.hit) && angle(old) < HOLD) return held;
        let best = null, near = SNAP;
        for (const c of reachable()) { const a = angle(c); if (a < near) { near = a; best = c.hit.userData.control; } }
        return best;
    }
    function touched(point) {
        let best = null, score = .06;
        for (const c of reachable()) {
            const [w, h, d] = c.hit.userData.size, p = c.hit.worldToLocal(tmp.copy(point));
            const gap = Math.hypot(Math.max(0, Math.abs(p.x) - w / 2), Math.max(0, Math.abs(p.y) - h / 2), Math.max(0, Math.abs(p.z) - d / 2));
            const s = gap + Math.hypot(p.x, p.y) * .01;
            if (gap < .05 && s < score) { score = s; best = c.hit.userData.control; }
        }
        return best;
    }
    function halo() {
        const h = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0xfff27a, depthTest: false }));
        h.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffd34a, transparent: true, opacity: .16, depthWrite: false })));
        h.visible = false; h.renderOrder = 10; scene.add(h); return h;
    }
    function frameHalo(h, id) {
        const c = id && controls.get(id);
        h.visible = !!c && shown(c.hit);
        if (!h.visible) return;
        c.hit.getWorldPosition(h.position); c.hit.getWorldQuaternion(h.quaternion);
        const [w, ht, d] = c.hit.userData.size; h.scale.set(w * .94, ht * .94, d * .6);
    }
    const hover = halo();
    function press(id) {
        const now = performance.now();
        if (id && (!controls.has(id) || now - (when.get(id) || 0) < 350)) return false;
        if (!id && now - (when.get('') || 0) < 500) return false;
        when.set(id || '', now);
        if (id) pressed.set(id, .18);
        onPress(id || null); return true;
    }

    // ── on a screen ──
    const el = renderer.domElement; el.style.touchAction = 'none';
    let over_ = null, pointer = null;
    const cast = e => {
        const r = el.getBoundingClientRect();
        pointer = new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
        ray.setFromCamera(pointer, camera);
        return direct();
    };
    if (!watching) {
        el.addEventListener('pointermove', e => { over_ = cast(e); el.style.cursor = over_ ? 'pointer' : 'default'; });
        el.addEventListener('pointerdown', e => { over_ = cast(e); press(over_); });
    }

    // ── in a headset ──
    let session = null, fitFrames = 0;
    function fit() {                                         // bring the whole set to the head, wherever it is
        camera.updateWorldMatrix(true, false); camera.getWorldPosition(tmp);
        const turn = new THREE.Euler().setFromQuaternion(camera.getWorldQuaternion(q), 'YXZ').y;
        root.rotation.y = turn; root.position.set(tmp.x, Math.max(-.85, Math.min(.35, tmp.y - 1.6)), tmp.z);
    }
    const hands = watching ? [] : [0, 1].map(i => {
        const c = renderer.xr.getController(i);
        const beam = kit.box(.003, .003, 1, new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: .55 }), 0, 0, -.5);
        const tip = kit.ball(.017, mat(0xffd36b, { emissive: 0x664a10 }), 0, 0, -.03);
        c.add(beam, tip); scene.add(c);
        const hand = { c, beam, tip, source: null, target: null, down: false, stick: false, holding: false, halo: halo() };
        const act = () => { if (press(hand.target)) buzz(hand, .7, 50); };
        hand.act = act;
        c.addEventListener('connected', e => { hand.source = e.data; });
        c.addEventListener('disconnected', () => { hand.source = null; hand.holding = false; });
        c.addEventListener('selectstart', () => { hand.holding = true; act(); });
        c.addEventListener('selectend', () => { hand.holding = false; });
        c.addEventListener('squeezestart', act);
        return hand;
    });
    function buzz(h, power, ms) { try { h.source?.gamepad?.hapticActuators?.[0]?.pulse(power, ms); } catch (_) {} }
    function aim() {
        for (const h of hands) {
            h.c.visible = !!session;
            if (!session) { h.halo.visible = false; h.target = null; continue; }
            const near = touched(h.tip.getWorldPosition(new THREE.Vector3()));
            const next = near || pointed(h.c.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(0, 0, -1).applyQuaternion(h.c.getWorldQuaternion(new THREE.Quaternion())), h.target);
            if (next && next !== h.target) buzz(h, .25, 15);
            h.target = next;
            h.beam.visible = !near;
            h.tip.scale.setScalar(next ? 1.8 : 1);
            frameHalo(h.halo, next);
            const b = h.source?.gamepad?.buttons || [];
            const face = !!(b[4]?.pressed || b[5]?.pressed);
            if (face && !h.down) h.act();
            h.down = face;
            const click = !!b[3]?.pressed;
            if (click && !h.stick) fit();
            h.stick = click;
        }
    }
    // where the player is looking or pointing, on a level surface at `height` (in the set's own space)
    function aimAt(height) {
        let origin, dir;
        if (session) {
            const h = hands.find(x => x.holding);
            const from = h ? h.c : camera;
            origin = from.getWorldPosition(new THREE.Vector3()); dir = new THREE.Vector3(0, 0, -1).applyQuaternion(from.getWorldQuaternion(new THREE.Quaternion()));
        } else {
            if (!pointer) return null;
            ray.setFromCamera(pointer, camera); origin = ray.ray.origin.clone(); dir = ray.ray.direction.clone();
        }
        root.updateMatrixWorld(true);
        const a = root.worldToLocal(origin.clone()), b = root.worldToLocal(origin.add(dir));
        const d = b.sub(a);
        if (d.y > -.02) return null;
        const t = (height - a.y) / d.y;
        return { x: a.x + d.x * t, z: a.z + d.z * t };
    }
    async function enterVR() {
        const s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
        session = s; fitFrames = 8;
        s.addEventListener('end', () => { session = null; root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); size = ''; onSession(false); });
        await renderer.xr.setSession(s);
        onSession(true);
    }

    let size = '';
    function resize() {
        const w = container.clientWidth || innerWidth, h = container.clientHeight || innerHeight;
        size = w + 'x' + h;
        if (renderer.xr.isPresenting) return;
        renderer.setSize(w, h, false);
        camera.aspect = over.aspect = w / h;
        // a narrower screen widens its angle so the whole set still fits
        const wide = half => 2 * Math.atan(Math.tan(half * Math.PI / 360) * Math.max(1, 1.6 / (w / h))) * 180 / Math.PI;
        camera.fov = Math.min(100, wide(view.fov || 60)); over.fov = Math.min(100, wide(spectator.fov || 55));
        home(); over.position.set(...spectator.eye); over.lookAt(...spectator.look);
        camera.updateProjectionMatrix(); over.updateProjectionMatrix();
    }
    let pose = null, last = performance.now(), t = 0;
    renderer.setAnimationLoop(() => {
        const now = performance.now(), dt = Math.min(.1, (now - last) / 1000); last = now; t += dt;
        if (!session && size !== (container.clientWidth || innerWidth) + 'x' + (container.clientHeight || innerHeight)) resize();
        onTick();
        for (const [id, left] of pressed) { const o = controls.get(id)?.obj; if (o) o.scale.setScalar(left > dt ? .86 : 1); if (left > dt) pressed.set(id, left - dt); else pressed.delete(id); }
        if (session && fitFrames > 0 && --fitFrames === 0) fit();
        built.frame?.(dt, t, stage);
        scene.updateMatrixWorld(true);
        aim();
        frameHalo(hover, session || watching ? null : over_);
        if (!watching) { renderer.render(scene, camera); return; }
        const w = container.clientWidth, h = container.clientHeight;
        renderer.setScissorTest(false); renderer.setViewport(0, 0, w, h); renderer.render(scene, over);
        if (pose) {                                          // the little window: through the star's eyes
            const iw = Math.round(w * .24), ih = Math.round(iw / inset.aspect), x = w - iw - 16, y = Math.round(h * .12);
            inset.position.set(pose.x, pose.y, pose.z); inset.rotation.set(pose.pitch, pose.yaw, 0, 'YXZ'); inset.updateProjectionMatrix();
            renderer.setScissorTest(true); renderer.setViewport(x, y, iw, ih); renderer.setScissor(x, y, iw, ih); renderer.render(scene, inset); renderer.setScissorTest(false);
        }
    });
    const stage = {
        update: (...args) => built.update(...args), enterVR, fit, press, aimAt,
        endVR: () => session?.end(),
        event: (ev, v) => built.event?.(ev, v),
        get presenting() { return renderer.xr.isPresenting; },
        pose(p) { if (p) pose = p; },
        head() {
            const e = new THREE.Euler().setFromQuaternion(camera.getWorldQuaternion(q), 'YXZ'), at = root.worldToLocal(camera.getWorldPosition(new THREE.Vector3()));
            return { x: +at.x.toFixed(2), y: +at.y.toFixed(2), z: +at.z.toFixed(2), yaw: +(e.y - root.rotation.y).toFixed(2), pitch: +e.x.toFixed(2) };
        },
        // for tests
        screenOf(id) { const o = controls.get(id)?.hit; if (!o) return null; scene.updateMatrixWorld(true); camera.updateMatrixWorld(true); o.getWorldPosition(tmp).project(camera); const r = el.getBoundingClientRect(); return { x: r.left + (tmp.x + 1) / 2 * r.width, y: r.top + (1 - tmp.y) / 2 * r.height }; },
        worldOf(id) { const o = controls.get(id)?.hit; if (!o) return null; scene.updateMatrixWorld(true); const v = o.getWorldPosition(new THREE.Vector3()); return [v.x, v.y, v.z]; },
        targets: () => hands.map(h => h.target)
    };
    resize();
    return stage;
}
