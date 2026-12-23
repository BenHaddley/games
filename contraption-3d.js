// The Contraption: the cabin, seen only by the operator. Three.js, WebXR and the hands.
// Everything is drawn from the host's picture of the machine; a press only ever says which control.
import * as THREE from 'three';

const C = Contraption;
const hex = name => new THREE.Color(C.HEX[name]).getHex();
const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: .55, metalness: .25, ...extra });
const BRASS = 0xc89b3c, IRON = 0x3a3540, WOOD = 0x5a3a26;

function canvasPanel(w, h, pw, ph) {
    const canvas = document.createElement('canvas'); canvas.width = pw; canvas.height = ph;
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texture, transparent: true }));
    return { mesh, g: canvas.getContext('2d'), w: pw, h: ph, refresh: () => { texture.needsUpdate = true; } };
}
function write(panel, lines, { bg = 'rgba(20,12,10,.9)', size = 40, color = '#fff1dc', align = 'center' } = {}) {
    const { g, w, h } = panel;
    g.clearRect(0, 0, w, h);
    if (bg) { g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, w, h, 24); g.fill(); }
    g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color;
    lines.forEach((l, i) => {
        let px = size;
        do { g.font = `800 ${px}px Trebuchet MS, sans-serif`; px -= 2; } while (g.measureText(l).width > w - 30 && px > 12);
        g.fillText(l, align === 'left' ? 16 : w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.25);
    });
    panel.refresh();
}
function label(text, w = .26, h = .045) { const p = canvasPanel(w, h, Math.round(w * 1600), Math.round(h * 1600)); write(p, [text], { size: 40, color: '#ffd36b' }); return p.mesh; }
function patternTexture(color, pattern) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = C.HEX[color]; g.fillRect(0, 0, 128, 128); g.fillStyle = '#fbf6ea';
    if (pattern === 'striped') for (let y = 8; y < 128; y += 32) g.fillRect(0, y, 128, 13);
    if (pattern === 'spotted') for (let y = 16; y < 128; y += 32) for (let x = 16; x < 128; x += 42) { g.beginPath(); g.arc(x + (y % 64 ? 20 : 0), y, 11, 0, 7); g.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2);
    return t;
}
const mesh = (geo, material, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, material); m.position.set(x, y, z); return m; };
const box = (w, h, d, material, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z);
const cyl = (r, len, material, x, y, z, seg = 20) => mesh(new THREE.CylinderGeometry(r, r, len, seg), material, x, y, z);
const ball = (r, material, x, y, z) => mesh(new THREE.SphereGeometry(r, 20, 14), material, x, y, z);

function makeDino() {
    const d = new THREE.Group(), skin = mat(0x4f8a3c, { metalness: 0 });
    d.add(box(1.6, .9, .8, skin, 0, 0, 0));
    const neck = box(.45, 1.1, .45, skin, .75, .7, 0); neck.rotation.z = -.45; d.add(neck);
    const head = new THREE.Group(); head.position.set(1.25, 1.3, 0); d.add(head);
    head.add(box(.8, .4, .5, skin, .1, .05, 0), box(.7, .13, .42, skin, .12, -.3, 0));
    for (let i = 0; i < 6; i++) head.add(mesh(new THREE.ConeGeometry(.035, .13, 6), mat(0xfff6dd), -.15 + i * .11, -.19, .2));
    for (const z of [-.2, .2]) head.add(ball(.07, mat(0xffe34a, { emissive: 0x665500 }), .15, .18, z * 1.3), ball(.03, mat(0x111111), .19, .18, z * 1.55));
    const tail = mesh(new THREE.ConeGeometry(.35, 1.6, 10), skin, -1.45, .1, 0); tail.rotation.z = Math.PI / 2; d.add(tail);
    for (const x of [-.4, .4]) d.add(box(.3, .8, .35, skin, x, -.8, .1));
    d.userData.head = head;
    return d;
}

export function createCabin(container, { onControl, onPress = () => {}, onSession = () => {}, onTick = () => {} }) {
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType('local-floor');
    container.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene(); scene.background = new THREE.Color(0x140d18);
    const camera = new THREE.PerspectiveCamera(65, 1, .05, 60);
    camera.position.set(0, 1.55, .25);
    scene.add(new THREE.HemisphereLight(0xffe9c8, 0x2a1c30, 1.6));
    const lamp = new THREE.PointLight(0xffc27a, 3.5, 8); lamp.position.set(0, 2.3, .2); scene.add(lamp);

    // the cabin is built round a standing adult's eyes (1.55 m) and moved to fit whoever is inside
    const cabin = new THREE.Group(); scene.add(cabin);
    cabin.add(box(4, .1, 4, mat(WOOD), 0, -.05, 0));
    const wall = mat(0x3d2a3a, { metalness: .1 });
    cabin.add(box(.1, 3, 3.2, wall, -1.6, 1.5, 0), box(.1, 3, 3.2, wall, 1.6, 1.5, 0), box(3.2, 3, .1, wall, 0, 1.5, 1.6));
    // the back wall has a round window in it: top, bottom and sides
    cabin.add(box(3.2, .5, .1, wall, 0, 2.75, -1.5), box(3.2, 1.75, .1, wall, 0, .87, -1.5), box(1.2, .75, .1, wall, -1, 2.12, -1.5), box(1.2, .75, .1, wall, 1, 2.12, -1.5));
    const rim = mesh(new THREE.TorusGeometry(.46, .05, 12, 40), mat(BRASS), 0, 2.12, -1.45); cabin.add(rim);
    // outside: a swirl of stars, or a jungle with a visitor
    const stars = new THREE.Group(); stars.position.set(0, 2.12, -4); cabin.add(stars);
    for (let i = 0; i < 160; i++) { const a = i * 2.4, rr = .15 + (i % 40) * .06; stars.add(ball(.02, new THREE.MeshBasicMaterial({ color: [0xffffff, 0x9fd4ff, 0xffd36b][i % 3] }), Math.cos(a) * rr, Math.sin(a) * rr, -(i % 7) * .2)); }
    const jungle = new THREE.Group(); jungle.visible = false; cabin.add(jungle);
    jungle.add(mesh(new THREE.PlaneGeometry(9, 6), new THREE.MeshBasicMaterial({ color: 0x9fd8e8 }), 0, 2.2, -5));
    for (let i = 0; i < 14; i++) jungle.add(mesh(new THREE.ConeGeometry(.45, 2.2, 7), mat(i % 2 ? 0x2f6b35 : 0x3e8441), -3 + i * .46, 1.1 + (i % 3) * .15, -4.2 - (i % 2) * .4));
    const dino = makeDino(); dino.scale.setScalar(.55); dino.position.set(-.45, 1.55, -2.6); jungle.add(dino);

    const sign = canvasPanel(1.15, .3, 920, 240); sign.mesh.position.set(0, 2.62, -1.3); sign.mesh.rotation.x = .2; cabin.add(sign.mesh);
    const notes = canvasPanel(.62, .84, 620, 840); notes.mesh.position.set(1.15, 1.5, -.35); notes.mesh.rotation.y = -1.15; notes.mesh.visible = false; cabin.add(notes.mesh);

    // Every control has an invisible touch area far bigger than what you see. Aiming and touching
    // use only these areas, so nobody ever has to hit a small or moving thing.
    const controls = new Map();          // id -> { obj, hit }
    const ghost = new THREE.MeshBasicMaterial({ visible: false });
    function control(id, obj, w, h, d = .09) {
        const hit = box(w, h, d, ghost, 0, 0, .01);
        hit.userData.control = id; hit.userData.size = [w, h, d];
        obj.add(hit);
        controls.set(id, { obj, hit });
        return obj;
    }
    // the great cord: departing, and leaving again after home
    const cordStand = new THREE.Group(); cordStand.position.set(0, 1.25, -.62); cabin.add(cordStand);
    const goKnob = new THREE.Group(); goKnob.add(ball(.075, mat(0xe5484d, { emissive: 0x551010 }), 0, 0, 0), cyl(.008, .5, mat(BRASS), 0, .3, 0, 8));
    const goText = label('PULL TO DEPART', .36, .06); goText.position.y = -.14; cordStand.add(goKnob, goText);
    control('depart', goKnob, .3, .3, .18);

    // In a headset the stations wrap round you, all within reach. On a flat screen they stand side by
    // side (two by two on a tall one) and the camera backs off far enough to see them all.
    const ARCS = { 1: [0], 2: [-24, 24], 3: [-42, 0, 42], 4: [-66, -22, 22, 66] };
    function layout() {
        const list = stations.children, n = list.length;
        if (!n) return;
        const tall = camera.aspect < 1 && n > 1;
        list.forEach((g, i) => {
            if (session) {
                const a = ARCS[n][i] * Math.PI / 180, radius = n > 3 ? .74 : .66;
                g.position.set(Math.sin(a) * radius, 1.2, .1 - Math.cos(a) * radius); g.rotation.y = -a;
            } else {
                const cols = tall ? 2 : n, rows = Math.ceil(n / cols), col = i % cols, row = Math.floor(i / cols);
                g.position.set((col - (Math.min(cols, n - row * cols) - 1) / 2) * .57, rows > 1 ? 1.72 - row * .86 : 1.25, -.8);
                g.rotation.y = 0;
            }
        });
    }
    const stations = new THREE.Group(); cabin.add(stations);
    let parts = {}, builtKey = '', state = null;

    function station(kind) {
        const g = new THREE.Group();
        g.add(box(.54, .66, .04, mat(IRON), 0, 0, -.06));
        const title = label(C.NAMES[kind].replace('The ', '').toUpperCase(), .34, .05); title.position.set(0, .38, -.02);
        const done = ball(.022, mat(0x553030, { emissive: 0x330000 }), .23, .38, -.02);
        g.add(title, done); stations.add(g);
        return { g, done };
    }
    function build(list) {
        stations.clear();
        for (const id of [...controls.keys()]) if (id !== 'depart') controls.delete(id);
        parts = {};
        for (const f of list) {
            const s = station(f.kind), p = parts[f.kind] = { done: s.done };
            if (f.kind === 'pipes') {
                p.puffs = [];
                f.pipes.forEach((pipe, i) => {
                    const x = -.2 + i * .1;
                    s.g.add(cyl(.03, .4, mat(0xffffff, { map: patternTexture(pipe.color, pipe.pattern), metalness: .05 }), x, .08, .005));
                    const wheel = new THREE.Group(); wheel.position.set(x, -.2, .03);
                    wheel.add(mesh(new THREE.TorusGeometry(.038, .011, 8, 20), mat(BRASS)), box(.075, .01, .01, mat(BRASS)), box(.01, .075, .01, mat(BRASS)));
                    s.g.add(wheel); control('pipes:' + i, wheel, .098, .17); (p.wheels ||= []).push(wheel);
                });
                for (let i = 0; i < 9; i++) { const puff = ball(.018, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .6 }), 0, 0, 0); s.g.add(puff); p.puffs.push(puff); }
                p.hissX = -.2 + f.hiss * .1;
            } else if (f.kind === 'levers') {
                const bulb = ball(.035, mat(hex(f.lamp), { emissive: hex(f.lamp), emissiveIntensity: .8 }), 0, .23, 0); s.g.add(bulb);
                p.arms = f.knobs.map((knob, i) => {
                    const pivot = new THREE.Group(); pivot.position.set(-.2 + i * .1, .02, -.02);
                    const arm = new THREE.Group(); arm.add(cyl(.008, .13, mat(0xb8b8c0), 0, .065, 0, 8), ball(.034, mat(hex(knob)), 0, .14, 0));
                    pivot.add(arm); s.g.add(pivot, box(.035, .12, .01, mat(0x16121a), -.2 + i * .1, .02, -.028));
                    control('levers:' + i, pivot, .098, .3, .13);
                    return arm;
                });
                const cord = new THREE.Group(); cord.position.set(0, -.22, .03);
                cord.add(box(.24, .09, .05, mat(BRASS))); const t = label('PULL', .16, .05); t.position.z = .03; cord.add(t);
                s.g.add(cord); control('levers:cord', cord, .42, .12); p.cord = cord;
            } else if (f.kind === 'glyphs') {
                p.keys = f.buttons.map((name, i) => {
                    const key = new THREE.Group(); key.position.set(i % 2 ? .12 : -.12, i < 2 ? .12 : -.12, 0);
                    key.add(box(.17, .17, .045, mat(0xe9dcc0, { metalness: 0 })));
                    const face = canvasPanel(.14, .14, 128, 128), g = face.g;
                    g.strokeStyle = '#1c1220'; g.lineWidth = 8; g.lineCap = g.lineJoin = 'round'; g.translate(14, 14); g.stroke(new Path2D(C.GLYPHS[name]));
                    face.refresh(); face.mesh.position.z = .024; key.add(face.mesh);
                    const led = ball(.012, mat(0x333333), .065, .065, .03); key.add(led); key.userData.led = led;
                    s.g.add(key); control('glyphs:' + i, key, .23, .23);
                    return key;
                });
            } else if (f.kind === 'cuckoo') {
                const roof = mesh(new THREE.ConeGeometry(.16, .11, 4), mat(hex(f.roof)), 0, .24, -.01); roof.rotation.y = Math.PI / 4; roof.scale.z = .5;
                s.g.add(roof, box(.2, .15, .06, mat(WOOD), 0, .11, -.01), cyl(.035, .01, mat(0x120c0c), 0, .12, .025));
                const bird = new THREE.Group(); bird.position.set(0, .12, .045);
                const beak = mesh(new THREE.ConeGeometry(.012, .03, 8), mat(0xff9a3a), 0, 0, .035); beak.rotation.x = Math.PI / 2;
                bird.add(ball(.028, mat(0xfff1c4)), beak); s.g.add(bird); control('cuckoo:bird', bird, .34, .23); p.bird = bird;
                p.dial = canvasPanel(.1, .1, 128, 128); p.dial.mesh.position.set(0, -.06, .01); s.g.add(p.dial.mesh);
                for (const [what, x, ch] of [['down', -.16, '−'], ['up', .16, '+']]) {
                    const b = new THREE.Group(); b.position.set(x, -.06, .02); b.add(box(.1, .09, .04, mat(BRASS)));
                    const t = label(ch, .05, .05); t.position.z = .022; b.add(t); s.g.add(b); control('cuckoo:' + what, b, .17, .12);
                }
                const cord = new THREE.Group(); cord.position.set(0, -.22, .03);
                cord.add(box(.24, .09, .05, mat(BRASS))); const t = label('PULL', .16, .05); t.position.z = .03; cord.add(t);
                s.g.add(cord); control('cuckoo:cord', cord, .42, .12); p.cord = cord;
            } else makeFace(s, p, f);
        }
        layout();
    }

    // the other faults are flat: painted blocks and a painted screen, laid out by the fault itself
    function makeFace(s, p, f) {
        const P = C.MORE[f.kind], plan = P.layout(f);
        p.painted = [];
        const painted = (w, h, paint) => { const art = canvasPanel(w, h, Math.round(w * 1400), Math.round(h * 1400)); p.painted.push({ art, paint }); return art.mesh; };
        for (const b of plan.buttons) {
            const g = new THREE.Group(); g.position.set(b.x, b.y, 0);
            const face = painted(b.w, b.h, (art, s, t) => P.face(art.g, art.w, art.h, s, b.what)); face.position.z = .024;
            g.add(box(b.w, b.h, .044, mat(IRON)), face); s.g.add(g);
            control(f.kind + ':' + b.what, g, b.w + .012, b.h + .012);
        }
        if (plan.screen) {
            const { x, y, w, h } = plan.screen, face = painted(w, h, (art, s, t) => P.screen(art.g, art.w, art.h, s, t));
            face.position.set(x, y, .005); s.g.add(face);
        }
    }
    // repainted only when what they show has changed
    function repaint(t) {
        for (const f of state?.faults || []) {
            const P = C.MORE[f.kind], p = parts[f.kind];
            if (!P || !p?.painted) continue;
            const key = JSON.stringify(f) + (P.tick ? P.tick(f, t) : '');
            if (key === p.key) continue;
            p.key = key;
            for (const { art, paint } of p.painted) { art.g.clearRect(0, 0, art.w, art.h); paint(art, f, t); art.refresh(); }
        }
    }

    // the manual on a board beside you, for one person practising
    function drawCards(cards) {
        const { g, w, h } = notes;
        g.clearRect(0, 0, w, h); g.fillStyle = '#f3e6c4'; g.fillRect(0, 0, w, h);
        g.textAlign = 'left'; g.textBaseline = 'top';
        let y = 14;
        const wrap = (text, font, colour, line) => {
            g.font = font; g.fillStyle = colour;
            let row = '';
            for (const word of text.split(' ')) {
                if (row && g.measureText(row + ' ' + word).width > w - 32) { g.fillText(row, 16, y); y += line; row = word; }
                else row = row ? row + ' ' + word : word;
            }
            g.fillText(row, 16, y); y += line;
        };
        for (const card of cards) {
            wrap(card.title, '900 24px Trebuchet MS, sans-serif', '#8a2f1a', 28);
            if (card.glyphs) {
                card.glyphs.forEach((name, i) => { g.save(); g.translate(16 + i * 58, y); g.scale(.5, .5); g.strokeStyle = '#1c1220'; g.lineWidth = 8; g.lineCap = g.lineJoin = 'round'; g.stroke(new Path2D(C.GLYPHS[name])); g.restore(); });
                y += 58;
            } else for (const l of card.lines) wrap(l, '700 21px Trebuchet MS, sans-serif', '#1c1220', 25);
            if (card.grid) {
                const { n, on, ring } = card.grid, k = 72 / n;
                for (let c = 0; c < n * n; c++) {
                    g.fillStyle = on.includes(c) ? '#1c1220' : '#cdbb8e'; g.fillRect(16 + c % n * k, y + Math.floor(c / n) * k, k - 3, k - 3);
                    if (c === ring) { g.strokeStyle = '#e5484d'; g.lineWidth = 4; g.beginPath(); g.arc(16 + c % n * k + k / 2 - 1, y + Math.floor(c / n) * k + k / 2 - 1, k * .34, 0, 7); g.stroke(); }
                }
                y += 78;
            }
            y += 8;
        }
        notes.refresh();
    }

    // picture: { phase, faults (the machine), sign: [lines], canDepart, notes: [lines] | null, key }
    function update(picture) {
        state = picture;
        if (picture.key !== builtKey) { builtKey = picture.key; build(picture.faults || []); }
        const playing = picture.phase === 'jump';
        stations.visible = playing;
        cordStand.visible = !!picture.canDepart;
        jungle.visible = picture.phase === 'dino'; stars.visible = !jungle.visible;
        for (const f of picture.faults || []) {
            const p = parts[f.kind]; if (!p) continue;
            p.done.material.color.setHex(f.fixed ? 0x4cff7a : 0x883030); p.done.material.emissive.setHex(f.fixed ? 0x1a9a3a : 0x330000);
            if (f.kind === 'levers') p.arms.forEach((a, i) => { a.userData.target = f.up[i] ? -.1 : 1.9; });
            if (f.kind === 'glyphs') p.keys.forEach((k, i) => { const on = f.fixed || f.done.includes(i); k.userData.led.material.color.setHex(on ? 0x4cff7a : 0x333333); k.userData.led.material.emissive.setHex(on ? 0x1a9a3a : 0); });
            if (f.kind === 'cuckoo' && p.shown !== f.dial) { p.shown = f.dial; write(p.dial, [String(f.dial)], { bg: '#f3e6c4', size: 80, color: '#1c1220' }); }
            if (f.kind === 'pipes') p.fixed = f.fixed;
        }
        const signKey = picture.sign.join('|');
        if (signKey !== sign.key) { sign.key = signKey; write(sign, picture.sign, { size: 62 }); }
        const noteKey = picture.notes ? JSON.stringify(picture.notes) : '';
        notes.mesh.visible = !!picture.notes && playing;
        if (noteKey && noteKey !== notes.key) { notes.key = noteKey; drawCards(picture.notes); }
    }

    const shown = o => { for (let n = o; n; n = n.parent) if (!n.visible) return false; return true; };
    const reachable = () => [...controls.values()].filter(c => shown(c.obj));
    const ray = new THREE.Raycaster(), tmp = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), centre = new THREE.Vector3();
    function direct() {
        let best = null, near = Infinity;
        for (const { object } of ray.intersectObjects(reachable().map(c => c.hit), false)) {
            const a = object.getWorldPosition(centre).sub(ray.ray.origin).angleTo(ray.ray.direction);
            if (a < near) { near = a; best = object.userData.control; }
        }
        return best;
    }
    const SNAP = 8 * Math.PI / 180, HOLD = 11 * Math.PI / 180;
    // what a pointing hand means: whatever the ray is on; failing that, what it is nearly on
    function pointed(origin, dir, held) {
        ray.set(origin, dir);
        const hit = direct();
        if (hit) return hit;
        const angleTo = c => c.hit.getWorldPosition(centre).sub(origin).angleTo(dir);
        const old = held && controls.get(held);
        if (old && shown(old.obj) && angleTo(old) < HOLD) return held;
        let best = null, d = SNAP;
        for (const c of reachable()) { const a = angleTo(c); if (a < d) { d = a; best = c.hit.userData.control; } }
        return best;
    }
    // what a hand is touching: inside a touch area, or within a few centimetres of one
    function touched(point) {
        let best = null, d = .05;
        for (const c of reachable()) {
            const [w, h, deep] = c.hit.userData.size;
            const p = c.hit.worldToLocal(tmp.copy(point));
            const dd = Math.hypot(Math.max(0, Math.abs(p.x) - w / 2), Math.max(0, Math.abs(p.y) - h / 2), Math.max(0, Math.abs(p.z) - deep / 2));
            const off = dd + Math.hypot(p.x, p.y) * .01;        // between two, the nearer middle wins
            if (dd < .05 && off < d + .01) { d = off; best = c.hit.userData.control; }
        }
        return best;
    }
    // a glowing frame round whatever is about to be pressed
    function halo() {
        const h = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0xfff27a, depthTest: false }));
        const glow = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffd34a, transparent: true, opacity: .16, depthWrite: false }));
        h.add(glow); h.visible = false; h.renderOrder = 10; scene.add(h); return h;
    }
    function frame(h, id) {
        const c = id && controls.get(id);
        h.visible = !!c && shown(c.obj);
        if (!h.visible) return;
        c.hit.getWorldPosition(h.position); c.hit.getWorldQuaternion(h.quaternion);
        const [w, ht, d] = c.hit.userData.size; h.scale.set(w * .94, ht * .94, d * .6);
    }
    const hover = halo();
    const pressed = new Map(), when = new Map();          // id -> seconds of squash; id -> last press
    function press(id) {
        if (!id || !controls.has(id)) return false;
        const now = performance.now();
        if (now - (when.get(id) || 0) < 350) return false;         // one squeeze is one press
        when.set(id, now);
        pressed.set(id, .18); onPress(id); onControl(id); return true;
    }

    // ── on a screen: click or tap; drag to look about ─────────────────────────
    let yaw = 0, pitch = 0, drag = null;
    const el = renderer.domElement; el.style.touchAction = 'none';
    el.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, moved: false }; try { el.setPointerCapture(e.pointerId); } catch (_) {} });
    const atPointer = e => {
        const r = el.getBoundingClientRect();
        ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera);
        return direct();
    };
    let over = null;
    el.addEventListener('pointermove', e => {
        over = atPointer(e); el.style.cursor = over ? 'pointer' : 'grab';
        if (!drag) return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!drag.moved && (Math.hypot(dx, dy) < 14 || (over && Math.hypot(dx, dy) < 40))) return;
        drag.moved = true; drag.x = e.clientX; drag.y = e.clientY;
        yaw = Math.max(-1.2, Math.min(1.2, yaw + dx * .004)); pitch = Math.max(-.8, Math.min(.6, pitch + dy * .004));
    });
    el.addEventListener('pointerup', e => {
        const click = drag && !drag.moved; drag = null;
        if (!click) return;
        press(atPointer(e));
    });
    el.addEventListener('pointercancel', () => { drag = null; });

    // ── in a headset: touch it, or point at it, and pull the trigger ──────────
    let session = null, fitFrames = 0;
    function fit() {                                   // put the cabin round the head, wherever it is
        camera.updateWorldMatrix(true, false); camera.getWorldPosition(tmp); camera.getWorldQuaternion(tmpQ);
        const turn = new THREE.Euler().setFromQuaternion(tmpQ, 'YXZ').y;
        cabin.rotation.y = turn; cabin.position.set(tmp.x, Math.max(-.8, Math.min(.35, tmp.y - 1.55)), tmp.z);
    }
    const hands = [0, 1].map(i => {
        const c = renderer.xr.getController(i);
        const beam = box(.003, .003, 1, new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: .5 }), 0, 0, -.5);
        const tip = ball(.016, mat(0xffd36b, { emissive: 0x664a10 }), 0, 0, -.03);
        c.add(beam, tip); scene.add(c);
        const hand = { c, beam, tip, target: null, source: null, down: false, stick: false, halo: halo() };
        const act = () => { if (press(hand.target)) buzz(hand, .7, 50); };
        c.addEventListener('connected', e => { hand.source = e.data; });
        c.addEventListener('disconnected', () => { hand.source = null; });
        c.addEventListener('selectstart', act);              // trigger, or a pinch with bare hands
        c.addEventListener('squeezestart', act);             // grip
        hand.act = act;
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
            h.beam.scale.z = next ? controls.get(next).hit.getWorldPosition(centre).distanceTo(h.c.getWorldPosition(tmp)) : 1; h.beam.position.z = -h.beam.scale.z / 2;
            h.tip.scale.setScalar(next ? 1.8 : 1);
            frame(h.halo, next);
            const b = h.source?.gamepad?.buttons || [];
            const face = !!(b[4]?.pressed || b[5]?.pressed);       // A / B, X / Y
            if (face && !h.down) h.act();
            h.down = face;
            const click = !!b[3]?.pressed;
            if (click && !h.stick) fit();
            h.stick = click;
        }
    }
    async function enterVR() {
        const s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
        session = s; fitFrames = 8; layout();
        s.addEventListener('end', () => { session = null; cabin.position.set(0, 0, 0); cabin.rotation.set(0, 0, 0); camera.position.set(0, 1.55, .25); resize(); layout(); onSession(false); });
        await renderer.xr.setSession(s);
        onSession(true);
    }

    let size = '';
    function resize() {
        const w = container.clientWidth || innerWidth, h = container.clientHeight || innerHeight;
        size = w + 'x' + h;
        if (renderer.xr.isPresenting) return;
        renderer.setSize(w, h, false); camera.aspect = w / h;
        camera.updateProjectionMatrix();
        layout();
    }
    function frameScreen() {                  // back off until every station is in view
        const n = stations.visible ? stations.children.length : 0;
        const tall = camera.aspect < 1 && n > 1;
        const wide = n ? (tall ? 2 : n) * .57 + .06 : 1.3, high = n && tall && n > 2 ? 1.85 : 1.15;
        const half = Math.tan(camera.fov * Math.PI / 360);
        const back = Math.max(wide / 2 / (half * camera.aspect), high / 2 / half);
        camera.position.set(0, 1.55, -.8 + back);
    }

    let last = performance.now(), t = 0, song = 0, songLength = 0;
    renderer.setAnimationLoop(() => {
        const now = performance.now(), dt = Math.min(.1, (now - last) / 1000); last = now; t += dt;
        if (!session) {
            if (size !== (container.clientWidth || innerWidth) + 'x' + (container.clientHeight || innerHeight)) resize();
            frameScreen(); camera.rotation.set(pitch - .08, yaw, 0, 'YXZ');
        }
        const still = typeof REDUCED !== 'undefined' && REDUCED;
        if (!still) stars.rotation.z += dt * .5;
        for (const [id, left] of pressed) { const o = controls.get(id)?.obj; if (o) o.scale.setScalar(left > dt ? .86 : 1); if (left > dt) pressed.set(id, left - dt); else pressed.delete(id); }
        if (parts.levers) for (const a of parts.levers.arms) a.rotation.x += ((a.userData.target ?? 0) - a.rotation.x) * Math.min(1, dt * 14);
        onTick();
        repaint(t);
        if (song > 0 && parts.cuckoo) { song -= dt; const k = (songLength - song) / .55; parts.cuckoo.bird.position.z = .045 + (song > 0 ? Math.max(0, Math.sin((k % 1) * Math.PI)) * .09 : 0); }
        const p = parts.pipes;
        if (p) {
            p.puffs.forEach((puff, i) => {
                const k = (t * 1.4 + i / p.puffs.length) % 1;
                puff.visible = !p.fixed;
                puff.position.set(p.hissX + Math.sin(i * 5) * .05 * k, .14 + k * .14, .05 + k * .07); puff.scale.setScalar(.4 + k * 1.6); puff.material.opacity = .7 * (1 - k);
            });
            p.wheels.forEach(w => { w.rotation.z = p.fixed ? w.rotation.z : 0; });
        }
        if (jungle.visible && !still) { dino.userData.head.rotation.z = Math.sin(t * 3) * .18; dino.position.x = -.45 + Math.sin(t * .8) * .35; }
        // the cabin shudders as the pressure runs out
        const worry = state && state.phase === 'jump' && state.time < 30 && !still;
        stations.position.x = worry ? Math.sin(t * 47) * .0025 : 0;
        if (session && fitFrames > 0 && --fitFrames === 0) fit();
        cabin.updateMatrixWorld(true);
        aim();
        frame(hover, session ? null : over);
        renderer.render(scene, camera);
    });
    resize();

    return {
        update, enterVR, fit,
        sing(calls) { songLength = song = calls * .55; },
        endVR: () => session?.end(),
        get presenting() { return renderer.xr.isPresenting; },
        press,
        // where a control is on the screen, for tests (they really click it)
        screenOf(id) {
            const o = controls.get(id)?.hit; if (!o) return null;
            cabin.updateMatrixWorld(true); camera.updateMatrixWorld(true);
            o.getWorldPosition(tmp).project(camera);
            const r = el.getBoundingClientRect();
            return { x: r.left + (tmp.x + 1) / 2 * r.width, y: r.top + (1 - tmp.y) / 2 * r.height };
        },
        worldOf(id) { const o = controls.get(id)?.hit; if (!o) return null; cabin.updateMatrixWorld(true); const v = o.getWorldPosition(new THREE.Vector3()); return [v.x, v.y, v.z]; },
        targets: () => hands.map(h => h.target),
        pose() {
            const e = new THREE.Euler().setFromQuaternion(camera.getWorldQuaternion(tmpQ), 'YXZ'), head = camera.getWorldPosition(new THREE.Vector3());
            const turn = session ? cabin.rotation.y : 0;
            return { yaw: Math.atan2(Math.sin(e.y - turn), Math.cos(e.y - turn)), pitch: e.x, hands: hands.map(h => {
                if (!session || !h.source) return null;
                const p = h.c.getWorldPosition(new THREE.Vector3()).sub(head).applyAxisAngle(new THREE.Vector3(0, 1, 0), -turn);
                return [+p.x.toFixed(2), +p.y.toFixed(2)];
            }) };
        },
        dispose() { renderer.setAnimationLoop(null); renderer.dispose(); }
    };
}
