// Cinderhall's pictures. Everything is made in code (shapes, a few painted canvases): no art files.
// This module only builds and animates things; the rules live in cinderhall-play.js.
import * as THREE from 'three';

const lambert = (color, emissive = 0x000000) => new THREE.MeshLambertMaterial({ color, emissive });
const glow = color => new THREE.MeshBasicMaterial({ color });
const mesh = (geometry, material, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); return m; };

// ── painted canvases ─────────────────────────────────────────────────────────
function paint(size, draw) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    draw(cv.getContext('2d'), size);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
}

export function makeTextures(rng) {
    const speckle = (g, s, n, light) => {
        for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${light ? '255,200,150' : '0,0,0'},${.05 + rng() * .1})`; g.fillRect(rng() * s, rng() * s, 1 + rng() * 3, 1 + rng() * 3); }
    };
    const wall = paint(256, (g, s) => {
        g.fillStyle = '#1a0f0d'; g.fillRect(0, 0, s, s);
        const rows = 4, h = s / rows;
        for (let r = 0; r < rows; r++) {
            const off = r % 2 ? s / 4 : 0;
            for (let x = -s / 2; x < s; x += s / 2) {
                const v = 46 + rng() * 34;
                g.fillStyle = `rgb(${v + 26},${v * .62 + 12},${v * .52 + 10})`;
                g.fillRect(x + off + 3, r * h + 3, s / 2 - 6, h - 6);
                g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(x + off + 3, r * h + 3, s / 2 - 6, 3);
            }
        }
        speckle(g, s, 260, false); speckle(g, s, 60, true);
        g.strokeStyle = 'rgba(255,120,30,.55)'; g.lineWidth = 1.5;                       // a crack with a glow in it
        g.beginPath(); let x = 30 + rng() * 190, y = 8; g.moveTo(x, y);
        for (let i = 0; i < 6; i++) { x += (rng() - .5) * 26; y += 14 + rng() * 22; g.lineTo(x, y); }
        g.stroke();
    });
    const floor = paint(256, (g, s) => {
        g.fillStyle = '#120a09'; g.fillRect(0, 0, s, s);
        for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
            const v = 38 + rng() * 26;
            g.fillStyle = `rgb(${v + 14},${v * .7 + 8},${v * .62 + 8})`;
            g.fillRect(i * s / 2 + 4, j * s / 2 + 4, s / 2 - 8, s / 2 - 8);
        }
        speckle(g, s, 300, false); speckle(g, s, 40, true);
    });
    const ceil = paint(128, (g, s) => {
        g.fillStyle = '#0d0706'; g.fillRect(0, 0, s, s);
        g.fillStyle = '#1b100d'; g.fillRect(0, 0, s, 14); g.fillRect(0, s - 14, s, 14);
        speckle(g, s, 120, false);
    });
    return { wall, floor, ceil };
}

let glowTex = null;
export function glowTexture() {
    if (glowTex) return glowTex;
    glowTex = paint(64, (g, s) => {
        const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
        grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(.3, 'rgba(255,200,120,.55)'); grad.addColorStop(1, 'rgba(255,120,30,0)');
        g.fillStyle = grad; g.fillRect(0, 0, s, s);
    });
    glowTex.wrapS = glowTex.wrapT = THREE.ClampToEdgeWrapping;
    return glowTex;
}
export function makeGlow(color, size) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    s.scale.set(size, size, 1);
    return s;
}

// ── the hall ─────────────────────────────────────────────────────────────────
// One mesh for all the walls, one for the floor, one for the ceiling, so a whole level is a
// handful of draw calls (a headset has none to spare).
export function buildHall(C, world, tex, rng) {
    const T = C.TILE, H = C.WALL_H, group = new THREE.Group();
    const bufs = { wall: { p: [], n: [], u: [], c: [], i: [] }, floor: { p: [], n: [], u: [], c: [], i: [] }, ceil: { p: [], n: [], u: [], c: [], i: [] } };
    const quad = (b, a0, a1, a2, a3, n, uw, vh) => {
        const k = b.p.length / 3, shade = .72 + rng() * .28;
        [a0, a1, a2, a3].forEach(a => { b.p.push(a[0], a[1], a[2]); b.n.push(n[0], n[1], n[2]); b.c.push(shade, shade, shade); });
        b.u.push(0, 0, uw, 0, uw, vh, 0, vh);
        // wind it so it faces the way `n` says
        const ux = a1[0] - a0[0], uy = a1[1] - a0[1], uz = a1[2] - a0[2], vx = a3[0] - a0[0], vy = a3[1] - a0[1], vz = a3[2] - a0[2];
        const dot = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
        if (dot >= 0) b.i.push(k, k + 1, k + 2, k, k + 2, k + 3); else b.i.push(k, k + 2, k + 1, k, k + 3, k + 2);
    };
    const open = (x, z) => !C.solid(world, x, z);
    for (let tz = 0; tz < world.n; tz++) {
        for (let tx = 0; tx < world.n; tx++) {
            const x0 = tx * T, x1 = x0 + T, z0 = tz * T, z1 = z0 + T;
            if (!C.solid(world, tx, tz)) {
                quad(bufs.floor, [x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1], [0, 1, 0], 1, 1);
                quad(bufs.ceil, [x0, H, z0], [x1, H, z0], [x1, H, z1], [x0, H, z1], [0, -1, 0], 1, 1);
                continue;
            }
            const v = H / T;
            if (open(tx + 1, tz)) quad(bufs.wall, [x1, 0, z0], [x1, 0, z1], [x1, H, z1], [x1, H, z0], [1, 0, 0], 1, v);
            if (open(tx - 1, tz)) quad(bufs.wall, [x0, 0, z0], [x0, 0, z1], [x0, H, z1], [x0, H, z0], [-1, 0, 0], 1, v);
            if (open(tx, tz + 1)) quad(bufs.wall, [x0, 0, z1], [x1, 0, z1], [x1, H, z1], [x0, H, z1], [0, 0, 1], 1, v);
            if (open(tx, tz - 1)) quad(bufs.wall, [x0, 0, z0], [x1, 0, z0], [x1, H, z0], [x0, H, z0], [0, 0, -1], 1, v);
        }
    }
    const geoms = [];
    for (const [key, map] of [['wall', tex.wall], ['floor', tex.floor], ['ceil', tex.ceil]]) {
        const b = bufs[key], g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2));
        g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3));
        g.setIndex(b.i);
        geoms.push(g);
        group.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map, vertexColors: true })));
    }

    // torches: brackets and flames, each drawn in a single call
    const torches = world.torches, count = torches.length;
    const brackets = new THREE.InstancedMesh(new THREE.BoxGeometry(.08, .32, .08), lambert(0x2a1a14), count);
    const flames = new THREE.InstancedMesh(new THREE.ConeGeometry(.09, .3, 6).translate(0, .15, 0), glow(0xffa23a), count);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    torches.forEach((t, i) => { m4.compose(p.set(t.x + t.nx * .1, 1.75, t.z + t.nz * .1), q.identity(), s); brackets.setMatrixAt(i, m4); });
    group.add(brackets, flames);
    const flicker = time => {
        torches.forEach((t, i) => {
            const k = 1 + Math.sin(time * 9 + i * 2.1) * .14 + Math.sin(time * 17 + i) * .08;
            m4.compose(p.set(t.x + t.nx * .1, 1.9, t.z + t.nz * .1), q.identity(), s.set(k, k * 1.12, k));
            flames.setMatrixAt(i, m4);
        });
        flames.instanceMatrix.needsUpdate = true;
    };
    flicker(0);
    group.userData.flicker = flicker;
    group.userData.dispose = () => { geoms.forEach(g => g.dispose()); brackets.geometry.dispose(); flames.geometry.dispose(); };
    return group;
}

// ── creatures ────────────────────────────────────────────────────────────────
// Each is a little skeleton of groups (hips, knees, shoulders, elbows, neck, jaw) so it can
// walk, breathe, snarl, wind up, strike and fall. Parts that never move on their own are
// baked into one mesh, so a creature is a dozen draw calls rather than fifty.
const G = (x, y, z, parent) => { const g = new THREE.Group(); g.position.set(x, y, z); if (parent) parent.add(g); return g; };
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cone = (r, h, n = 5) => new THREE.ConeGeometry(r, h, n);
const ball = (r, n = 6) => new THREE.SphereGeometry(r, n, n);

function bake(material, parts) {
    const pos = [], nor = [], uv = [], idx = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), n = new THREE.Matrix3(), v = new THREE.Vector3();
    let base = 0;
    for (const { g, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1] } of parts) {
        m.compose(new THREE.Vector3(...p), q.setFromEuler(e.set(...r)), new THREE.Vector3(...s)); n.getNormalMatrix(m);
        const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
        for (let i = 0; i < P.count; i++) {
            v.fromBufferAttribute(P, i).applyMatrix4(m); pos.push(v.x, v.y, v.z);
            v.fromBufferAttribute(N, i).applyMatrix3(n).normalize(); nor.push(v.x, v.y, v.z);
            uv.push(U.getX(i), U.getY(i));
        }
        if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + base); else for (let i = 0; i < P.count; i++) idx.push(i + base);
        base += P.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    out.setIndex(idx);
    return new THREE.Mesh(out, material);
}
const hangs = (w, h, d, dy = 0) => box(w, h, d).translate(0, -h / 2 + dy, 0);      // a box that hangs from its top, so it swings from there

const BIPEDS = {
    cinderling: { hipsY: .62, legW: .14, legU: .32, legL: .3, torsoH: .62, r0: .2, r1: .3, armW: .1, armU: .3, armL: .3, shoulder: .3, headR: .22, claws: true, hunch: .3, stride: .85, bob: .06,
        skin: [0x4a1d18, 0x2a0c06], dark: [0x2d1613, 0x1a0804], bone: 0xd8c7a8 },
    brute: { hipsY: .95, legW: .3, legU: .5, legL: .45, torsoH: .95, r0: .5, r1: .6, armW: .28, armU: .5, armL: .5, shoulder: .66, headR: .2, headBox: true, fist: true, plate: true, hunch: .12, stride: .6, bob: .1,
        skin: [0x6a4070, 0x2c1230], dark: [0x2e1a24, 0x14060c], bone: 0xd8c7a8 },
    king: { hipsY: .95, legW: .3, legU: .5, legL: .45, torsoH: .95, r0: .5, r1: .6, armW: .28, armU: .5, armL: .5, shoulder: .66, headR: .2, headBox: true, fist: true, plate: true, crown: true, hunch: .08, stride: .5, bob: .08,
        skin: [0x5a301e, 0x34120a], dark: [0x2e1a24, 0x14060c], bone: 0xffc040 }
};

function buildBiped(c, type) {
    const o = BIPEDS[type], root = c.root;
    const mat = (pair) => { const m = lambert(pair[0], pair[1]); c.flash.push([m, pair[1]]); return m; };
    const skin = mat(o.skin), dark = mat(o.dark), bone = lambert(o.bone, 0x201808);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffd23a }); c.eyeMat = eyeMat;
    const body = c.body = G(0, 0, 0, root);
    c.hips = G(0, o.hipsY, 0, body);
    c.legs = [-1, 1].map(side => {
        const hip = G(side * o.legW * .9, 0, 0, c.hips), knee = G(0, -o.legU, 0, hip);
        hip.add(bake(dark, [{ g: hangs(o.legW, o.legU, o.legW) }]));
        knee.add(bake(dark, [{ g: hangs(o.legW * .85, o.legL, o.legW * .85) }, { g: box(o.legW, o.legW * .35, o.legW * 1.6), p: [0, -o.legL + .02, o.legW * .4] }]));
        return { hip, knee };
    });
    c.torso = G(0, 0, 0, c.hips);
    const spikes = type === 'cinderling' ? [{ g: cone(.05, .18), p: [0, .55, -.2], r: [-.6, 0, 0] }, { g: cone(.05, .16), p: [0, .4, -.25], r: [-.6, 0, 0] }, { g: cone(.04, .14), p: [0, .25, -.27], r: [-.5, 0, 0] }]
        : [-1, 1].flatMap(s => [{ g: cone(.1, .38), p: [s * (o.shoulder + .05), o.torsoH + .02, 0], r: [0, 0, -s * .5] }, { g: cone(.08, .3), p: [s * (o.shoulder * .55), o.torsoH + .12, -.1], r: [-.3, 0, -s * .3] }]);
    c.torso.add(bake(skin, [{ g: new THREE.CylinderGeometry(o.r0 * .8, o.r1 * .8, o.torsoH, 8), p: [0, o.torsoH / 2, 0], s: o.headBox ? [1.25, 1, .8] : [1, 1, 1] }, ...spikes.map(p => ({ ...p, g: p.g }))]));
    if (o.plate) {
        c.furnace = new THREE.Mesh(box(.34, .26, .05), new THREE.MeshBasicMaterial({ color: 0xff5a10 }));
        c.furnace.position.set(0, o.torsoH * .6, o.r1 * .8 * .8 + .02); c.torso.add(c.furnace);
    }
    c.chest = G(0, o.torsoH * .92, 0, c.torso);
    c.arms = [-1, 1].map(side => {
        const sh = G(side * o.shoulder, 0, 0, c.chest), el = G(0, -o.armU, 0, sh);
        sh.add(bake(skin, [{ g: hangs(o.armW, o.armU, o.armW) }, ...(o.fist ? [{ g: ball(o.armW * .9, 6), p: [0, 0, 0] }] : [])]));
        const fore = [{ g: hangs(o.armW * .85, o.armL, o.armW * .85) }];
        if (o.fist) fore.push({ g: box(o.armW * 1.5, o.armW * 1.4, o.armW * 1.5), p: [0, -o.armL - o.armW * .5, 0] });
        if (o.claws) [-.03, 0, .03].forEach(x => fore.push({ g: cone(.022, .15, 4), p: [x, -o.armL - .06, .03], r: [Math.PI, 0, 0] }));
        el.add(bake(o.fist ? dark : skin, fore));
        return { sh, el };
    });
    c.neck = G(0, o.torsoH * .96, o.hipsY > .8 ? .1 : .1, c.torso);
    const head = [{ g: o.headBox ? box(o.headR * 2.1, o.headR * 1.8, o.headR * 2) : new THREE.IcosahedronGeometry(o.headR, 1), p: [0, o.headR * .6, 0] }];
    if (!o.headBox) [-1, 1].forEach(s => head.push({ g: cone(.045, .24), p: [s * .13, o.headR + .12, 0], r: [0, 0, -s * .5] }));
    else [-1, 1].forEach(s => head.push({ g: cone(.07, .36), p: [s * .2, o.headR * 1.4, 0], r: [0, 0, -s * .6] }));
    c.neck.add(bake(o.headBox ? dark : skin, head));
    c.jaw = G(0, o.headR * .05, o.headR * .45, c.neck);
    c.jaw.add(bake(o.headBox ? dark : skin, [{ g: box(o.headR * 1.5, o.headR * .3, o.headR * 1.3), p: [0, -o.headR * .15, o.headR * .3] }, ...[-.06, .06].map(x => ({ g: cone(.02, .07, 4), p: [x * o.headR * 4, o.headR * .05, o.headR * .85] }))]));
    const ez = o.headR * (o.headBox ? .95 : .85), ey = o.headR * .75;
    c.neck.add(bake(eyeMat, [-1, 1].map(s => ({ g: ball(o.headR * (o.headBox ? .22 : .22)), p: [s * o.headR * .45, ey, ez] }))));
    if (o.crown) {
        c.crown = [0, 1, 2, 3, 4].map(i => { const m = new THREE.Mesh(cone(.07, .4, 5), new THREE.MeshBasicMaterial({ color: 0xffc040 })); m.position.set((i - 2) * .13, o.headR * 1.5 + .2, 0); c.neck.add(m); return m; });
        c.neck.add(makeGlow(0xff4a10, 1.4).translateY(o.headR * 1.5 + .2));
    }
}

function buildSpitter(c) {
    const root = c.root, cloth = lambert(0x3a1810, 0x6a2008), coreMat = lambert(0xff7a1a, 0xff5a08);
    c.flash.push([cloth, 0x6a2008], [coreMat, 0xff5a08]);
    c.hover = G(0, 1.3, 0, root);
    c.core = new THREE.Mesh(new THREE.IcosahedronGeometry(.27, 1), coreMat); c.hover.add(c.core);
    c.eyeMat = new THREE.MeshBasicMaterial({ color: 0x1a0400 });
    const eye = new THREE.Mesh(ball(.1, 8), c.eyeMat); eye.position.z = .23; c.hover.add(eye);
    const spark = new THREE.Mesh(ball(.035), glow(0xffe08a)); spark.position.z = .32; c.hover.add(spark); c.spark = spark;
    const robe = new THREE.Mesh(new THREE.ConeGeometry(.34, 1.0, 9, 1, true).rotateX(Math.PI), cloth); robe.material.side = THREE.DoubleSide; robe.position.y = -.62; c.hover.add(robe); c.robe = robe;
    c.rings = [0, 1].map(i => { const r = new THREE.Mesh(new THREE.TorusGeometry(.42 + i * .1, .03, 6, 22), lambert(0x3a1a10, 0x802000)); c.hover.add(r); return r; });
    c.embers = [0, 1, 2].map(() => { const m = new THREE.Mesh(ball(.06), glow(0xffb040)); c.hover.add(m); return m; });
    c.glow = makeGlow(0xff6a10, 1.5); c.hover.add(c.glow);
}

export function makeCreature(type) {
    const root = new THREE.Group();
    const c = { root, flash: [], type, phase: 0, huntT: 0, last: null, speed: 0, eyeMat: null };
    const shadowR = type === 'king' ? 1.5 : type === 'brute' ? .8 : .5;
    const shadow = mesh(new THREE.CircleGeometry(shadowR, 14), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .5, depthWrite: false }), 0, .02, 0);
    shadow.rotation.x = -Math.PI / 2; root.add(shadow);
    if (type === 'spitter') buildSpitter(c); else {
        buildBiped(c, type);
        if (type === 'king') root.scale.setScalar(1.9);
        root.add(makeGlow(type === 'king' ? 0xff4a10 : 0xff3a10, type === 'king' ? 3 : 0).translateY(1.3));
        if (type !== 'king') root.children[root.children.length - 1].visible = false;
    }
    c.flashOn = on => c.flash.forEach(([m, base]) => m.emissive.setHex(on ? 0xffffff : base));
    return c;
}

const ease = t => t * t * (3 - 2 * t);
// pose a creature for this moment (e is the rules' record of it)
export function animateCreature(c, e, time, dt = .016) {
    const root = c.root, hunting = e.state === 'hunt', id = e.id;
    root.position.set(e.x, 0, e.z);
    root.rotation.set(0, e.face, 0);
    c.flashOn(e.hurt > 0);
    // how fast is it really going? (so feet land where they should)
    const moved = c.last ? Math.hypot(e.x - c.last.x, e.z - c.last.z) : 0;
    c.last = { x: e.x, z: e.z };
    c.speed += (moved / Math.max(dt, 1e-3) - c.speed) * Math.min(1, dt * 8);
    c.phase += moved * (c.type === 'spitter' ? 0 : (c.type === 'cinderling' ? 5.5 : 3.6));
    c.huntT = hunting ? c.huntT + dt : 0;
    if (c.eyeMat && c.type !== 'spitter') c.eyeMat.color.setHex(e.dead ? 0x201008 : hunting ? 0xffd23a : 0x6a3a10);

    if (c.type === 'spitter') return animateSpitter(c, e, time, hunting);

    const o = BIPEDS[c.type], p = c.phase, running = c.speed > .25, charge = e.charge > 0, wind = e.wind > 0;
    const swing = e.swing > 0 ? e.swing / (c.type === 'cinderling' ? .35 : .5) : 0;        // 1 right after a strike, down to 0
    const roar = hunting && c.huntT < .8 && !e.dead ? Math.sin(Math.min(1, c.huntT / .8) * Math.PI) : 0;
    const stride = o.stride * (charge ? 1.5 : 1) * Math.min(1, c.speed / 1.4 + .3);

    // legs
    c.legs.forEach((l, i) => {
        const ph = p + i * Math.PI, a = running ? Math.sin(ph) * stride : 0;
        l.hip.rotation.x = -a;
        l.knee.rotation.x = running ? Math.max(0, Math.sin(ph + 1.2)) * stride * 1.3 : .08;
    });
    // body: hunch, lean, bob, breathing
    const breathe = Math.sin(time * 2 + id) * .02;
    let lean = o.hunch + (running ? .08 : 0) + (charge ? .5 : 0) - (wind ? .4 : 0) - roar * .45 + swing * .35 - e.hurt * 2;
    c.body.rotation.x = lean * .35; c.torso.rotation.x = lean * .65;
    c.torso.rotation.z = running && c.type !== 'cinderling' ? Math.sin(p) * .06 : 0;
    c.torso.scale.y = 1 + breathe;
    c.hips.position.y = o.hipsY - (running ? Math.abs(Math.sin(p)) * o.bob : 0) - swing * .06 + (wind ? -.12 : 0);
    // arms
    c.arms.forEach((a, i) => {
        const ph = p + (1 - i) * Math.PI, walk = running ? Math.sin(ph) * stride * .7 : Math.sin(time * 1.4 + i * 2 + id) * .05;
        let sh = walk, el = -.55 - (running ? .25 : 0);
        if (charge) { sh = .7; el = -.3; }
        if (wind) { sh = -2.6; el = -.4; }
        if (roar > 0) { sh = -2.5 * roar + sh * (1 - roar); el = -.8 * roar + el * (1 - roar); }
        if (swing > 0) { const t = ease(1 - swing); sh = (c.type === 'cinderling' ? -1.9 : -2.4) * (1 - t) + .5 * t; el = -.2 - (1 - t) * .3; }
        if (c.type === 'king' && swing > 0) { sh = -2.8 * Math.min(1, swing * 1.5); el = -.2; a.sh.rotation.z = (i ? 1 : -1) * 1.0 * swing; } else a.sh.rotation.z = (i ? 1 : -1) * (.12 + roar * .4);
        a.sh.rotation.x = sh; a.el.rotation.x = el;
    });
    // head and jaw
    const snarl = hunting ? (.25 + Math.max(0, Math.sin(time * 5 + id)) * .15) : 0;
    c.jaw.rotation.x = Math.max(snarl * .6, roar * .9, swing * .8, wind ? .7 : 0);
    c.neck.rotation.x = -roar * .6 + (hunting ? .12 : 0) + (running ? Math.sin(p * 2) * .03 : 0) - e.hurt * 2.5 - lean * .5 * (charge ? 1 : 0);
    c.neck.rotation.y = hunting ? 0 : Math.sin(time * .7 + id * 1.3) * .5;
    if (c.furnace) { const k = .7 + Math.sin(time * 4 + id) * .2 + (wind ? .8 : 0) + swing * .6 + roar * .4; c.furnace.scale.set(k, k, 1); c.furnace.material.color.setRGB(1, .2 + Math.min(.28, k * .12), .04); }
    if (c.crown) c.crown.forEach((m, i) => { const k = 1 + Math.sin(time * 9 + i * 2) * .22; m.scale.set(k, k * 1.2, k); });

    if (e.dead) {
        const t = e.deadFor, fall = ease(Math.min(1, t * 2.2));
        root.rotation.x = -fall * 1.45;
        root.position.y = fall * (c.type === 'cinderling' ? .3 : .45);
        c.arms.forEach((a, i) => { a.sh.rotation.x = -2.6 * (1 - fall) + 1.2 * fall; a.sh.rotation.z = (i ? 1 : -1) * 1.2 * fall; });
        c.legs.forEach(l => { l.hip.rotation.x = -.5 * fall; l.knee.rotation.x = .9 * fall; });
        c.jaw.rotation.x = .9; c.neck.rotation.x = -.5 * fall;
        if (t > 3.2) root.scale.multiplyScalar(Math.max(.01, 1 - (t - 3.2) * 1.2));
    }
}

function animateSpitter(c, e, time, hunting) {
    const id = e.id, t = e.deadFor, root = c.root;
    const charge = hunting && !e.dead ? Math.max(0, Math.min(1, 1 - e.cd / .7)) : 0;      // swells just before it fires
    const recoil = e.swing > 0 ? e.swing / .3 : 0;
    c.hover.position.y = 1.3 + Math.sin(time * 2 + id) * .1 - (e.dead ? Math.min(1.2, t * 2.4) : 0);
    c.hover.position.z = -recoil * .25;
    const k = 1 + charge * .55 - recoil * .25 + Math.sin(time * 6 + id) * .03;
    c.core.scale.setScalar(k);
    c.core.material.emissive.setRGB(1, .35 + charge * .55, .03 + charge * .3);
    c.rings.forEach((r, i) => { r.rotation.set(Math.PI / 2 + Math.sin(time * (1.1 + i * .6)) * .6 * i, 0, time * (2.4 + i * 1.8 + charge * 6) * (i ? -1 : 1)); r.scale.setScalar(1 + charge * .25); });
    c.embers.forEach((m, i) => { const a = time * (2.2 + charge * 4) + i * 2.1, rad = .58 - charge * .18; m.position.set(Math.cos(a) * rad, Math.sin(a * 1.7) * .15, Math.sin(a) * rad); });
    c.robe.scale.set(1 + Math.sin(time * 3 + id) * .06, 1 + Math.sin(time * 2.2) * .08, 1 + Math.cos(time * 3) * .06);
    c.glow.scale.setScalar(1.5 + charge * 1.6);
    c.eyeMat.color.setHex(hunting ? 0xffe08a : 0x1a0400);
    if (e.hurt > 0) root.position.x += Math.sin(time * 90) * .04;
    if (e.dead) {
        c.rings.forEach((r, i) => { r.position.y = -t * (1.5 + i); r.rotation.z += t * 6; });
        root.scale.setScalar(Math.max(.01, 1 - t * .3 - (t > 3 ? (t - 3) * 2 : 0)));
        c.core.scale.setScalar(Math.max(.1, 1 - t * .6) * (Math.sin(t * 40) > 0 ? 1 : .6));
    }
}

// ── people (Slayer) ──────────────────────────────────────────────────────────
export function makePistol(accent = 0xffa030) {
    const g = new THREE.Group(), steel = lambert(0x3a3d44, 0x0a0a0c);
    g.add(mesh(new THREE.BoxGeometry(.045, .07, .2), steel, 0, 0, -.03));
    g.add(mesh(new THREE.CylinderGeometry(.014, .014, .14, 8).rotateX(Math.PI / 2), lambert(0x22252a), 0, .01, -.17));
    const grip = mesh(new THREE.BoxGeometry(.04, .1, .05), lambert(0x4a2a1a), 0, -.07, .03); grip.rotation.x = .25; g.add(grip);
    g.add(mesh(new THREE.BoxGeometry(.048, .012, .12), glow(accent), 0, .042, -.05));
    // a gloved fist around the grip, so your hand is there when you look down
    const leather = lambert(0x5a3826, 0x120804);
    g.add(mesh(new THREE.BoxGeometry(.07, .075, .085), leather, 0, -.085, .04));
    g.add(mesh(new THREE.BoxGeometry(.075, .03, .05), leather, 0, -.04, .07));
    g.add(mesh(new THREE.BoxGeometry(.025, .05, .06), leather, .045, -.03, .02));
    g.add(mesh(new THREE.BoxGeometry(.07, .04, .06), leather, 0, -.135, .05));
    const flash = makeGlow(0xffd080, .3); flash.position.set(0, .01, -.27); flash.visible = false; g.add(flash);
    g.userData.flash = flash;
    return g;
}

function nameTexture(name, color) {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
    const g = cv.getContext('2d');
    g.font = '900 34px Trebuchet MS, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.85)'; g.strokeText(name, 128, 32);
    g.fillStyle = color; g.fillText(name, 128, 32);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

// somebody else: a head with a glowing visor, a body, and a pistol in each hand
export function makeAvatar(colorHex, name) {
    const root = new THREE.Group(), color = new THREE.Color(colorHex);
    const head = new THREE.Group();
    head.add(mesh(new THREE.SphereGeometry(.14, 12, 10), lambert(0x2a2024, 0x120808)));
    head.add(mesh(new THREE.BoxGeometry(.2, .06, .05), glow(color), 0, .015, -.11));
    head.add(mesh(new THREE.ConeGeometry(.035, .13, 5), glow(color), -.1, .14, 0).rotateZ(.5));
    head.add(mesh(new THREE.ConeGeometry(.035, .13, 5), glow(color), .1, .14, 0).rotateZ(-.5));
    const body = new THREE.Group();
    const torso = mesh(new THREE.CylinderGeometry(.17, .13, .55, 8), lambert(color.getHex(), color.clone().multiplyScalar(.12).getHex()), 0, 0, 0);
    const legs = mesh(new THREE.CylinderGeometry(.12, .09, .8, 8), lambert(0x2a2024, 0x0a0606), 0, 0, 0);
    body.add(torso, legs);
    const pistols = { left: makePistol(color.getHex()), right: makePistol(color.getHex()) };
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: nameTexture(name, '#' + color.getHexString()), transparent: true, depthWrite: false }));
    tag.scale.set(.7, .175, 1);
    root.add(head, body, pistols.left, pistols.right, tag);
    const av = { root, head, body, pistols, tag, target: null, shown: { h: [0, 1.6, 0], q: [0, 0, 0, 1] }, hurt: 0, name };
    const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), v = new THREE.Vector3(), e = new THREE.Euler(0, 0, 0, 'YXZ');
    av.set = p => { av.target = p; if (!av.placed) { av.placed = true; av.shown = { h: p.h.slice(), q: p.q.slice() }; av.sl = p.l && p.l.slice(); av.sr = p.r && p.r.slice(); } };
    av.tick = dt => {
        const t = av.target; if (!t) return;
        const k = 1 - Math.exp(-dt * 14), s = av.shown;
        for (let i = 0; i < 3; i++) s.h[i] += (t.h[i] - s.h[i]) * k;
        qa.set(s.q[0], s.q[1], s.q[2], s.q[3]); qb.set(t.q[0], t.q[1], t.q[2], t.q[3]); qa.slerp(qb, k);
        s.q = [qa.x, qa.y, qa.z, qa.w];
        const [x, y, z] = s.h;
        head.position.set(x, y, z); head.quaternion.copy(qa);
        e.setFromQuaternion(qa); const yaw = e.y;
        body.position.set(x, 0, z); body.rotation.y = yaw;
        torso.position.y = y - .48; legs.position.y = Math.max(.4, (y - .85) / 2) ; legs.scale.y = Math.max(.5, (y - .75) / .8);
        tag.position.set(x, y + .42, z);
        const hand = (side, pose, dx) => {
            const pst = pistols[side];
            if (pose) { av['s' + side[0]] = av['s' + side[0]] ? av['s' + side[0]].map((a, i) => a + (pose[i] - a) * k) : pose.slice(); const m = av['s' + side[0]]; pst.position.set(m[0], m[1], m[2]); pst.quaternion.set(m[3], m[4], m[5], m[6]).normalize(); }
            else { av['s' + side[0]] = null; v.set(dx, -.42, -.32).applyQuaternion(qa); pst.position.set(x + v.x, y + v.y, z + v.z); pst.quaternion.copy(qa); }
        };
        hand('left', t.l, -.24); hand('right', t.r, .24);
        const flick = av.hurt > 0 ? 1 : 0; av.hurt = Math.max(0, av.hurt - dt);
        torso.material.emissive.setHex(flick ? 0xffffff : color.clone().multiplyScalar(.12).getHex());
    };
    av.muzzle = side => { const f = pistols[side].userData.flash; f.visible = true; setTimeout(() => { f.visible = false; }, 50); };
    av.dispose = () => root.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); });
    return av;
}

// ── things on the floor ──────────────────────────────────────────────────────
export function makePickup(type) {
    const g = new THREE.Group(), inner = new THREE.Group();
    if (type === 'health') {
        const m = glow(0x40ff80);
        inner.add(mesh(new THREE.BoxGeometry(.5, .16, .16), m), mesh(new THREE.BoxGeometry(.16, .5, .16), m));
        g.add(makeGlow(0x40ff80, 1.1).translateY(.55));
    } else if (type === 'ember') {
        inner.add(mesh(new THREE.OctahedronGeometry(.26, 0), glow(0xff8a20)));
        g.add(makeGlow(0xff8a20, 1.2).translateY(.55));
    } else {
        inner.add(mesh(new THREE.OctahedronGeometry(.3, 0).scale(.7, 1.3, .7), glow(0xff2a4a)));
        g.add(mesh(new THREE.CylinderGeometry(.18, .18, 3, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xff2a4a, transparent: true, opacity: .22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), 0, 1.5, 0));
        g.add(makeGlow(0xff2a4a, 1.6).translateY(.7));
    }
    inner.position.y = .7;
    g.add(inner);
    g.userData.inner = inner;
    return g;
}

export function makePortal() {
    const g = new THREE.Group();
    const ring = mesh(new THREE.TorusGeometry(1.1, .07, 8, 36), glow(0xff3a2a), 0, .06, 0); ring.rotation.x = Math.PI / 2;
    const disc = mesh(new THREE.CircleGeometry(1.05, 28), new THREE.MeshBasicMaterial({ color: 0xff3a2a, transparent: true, opacity: .3, blending: THREE.AdditiveBlending, depthWrite: false }), 0, .05, 0); disc.rotation.x = -Math.PI / 2;
    const beam = mesh(new THREE.CylinderGeometry(.95, .95, 3.2, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xff3a2a, transparent: true, opacity: .14, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), 0, 1.6, 0);
    g.add(ring, disc, beam);
    g.userData.setOpen = open => { const c = open ? 0x3affc0 : 0xff3a2a; ring.material.color.setHex(c); disc.material.color.setHex(c); beam.material.color.setHex(c); };
    return g;
}

export function makeFireball() {
    const g = new THREE.Group();
    g.add(mesh(new THREE.IcosahedronGeometry(.15, 1), glow(0xff6a1a)), mesh(new THREE.IcosahedronGeometry(.08, 0), glow(0xffe8a0)), makeGlow(0xff5a10, .9));
    return g;
}

// ── light and noise ──────────────────────────────────────────────────────────
export class Sparks {
    constructor(scene, max = 360) {
        this.max = max; this.i = 0;
        this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3);
        this.vel = new Float32Array(max * 3); this.life = new Float32Array(max); this.tint = new Float32Array(max * 3);
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
        this.points = new THREE.Points(g, new THREE.PointsMaterial({ size: .09, vertexColors: true, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
        this.points.frustumCulled = false;
        scene.add(this.points);
    }
    burst(x, y, z, color, n = 12, speed = 2.5) {
        const c = new THREE.Color(color);
        for (let k = 0; k < n; k++) {
            const i = this.i = (this.i + 1) % this.max;
            this.pos.set([x, y, z], i * 3);
            const a = Math.random() * 6.283, b = Math.random() * 2 - .6, s = speed * (.4 + Math.random());
            this.vel.set([Math.cos(a) * s, b * s, Math.sin(a) * s], i * 3);
            this.tint.set([c.r, c.g, c.b], i * 3);
            this.life[i] = .35 + Math.random() * .5;
        }
    }
    update(dt) {
        for (let i = 0; i < this.max; i++) {
            const l = this.life[i];
            if (l <= 0) { this.col[i * 3] = this.col[i * 3 + 1] = this.col[i * 3 + 2] = 0; continue; }
            this.life[i] = l - dt;
            this.vel[i * 3 + 1] -= 5 * dt;
            for (let a = 0; a < 3; a++) { this.pos[i * 3 + a] += this.vel[i * 3 + a] * dt; this.col[i * 3 + a] = this.tint[i * 3 + a] * Math.min(1, l * 2.2); }
        }
        this.points.geometry.attributes.position.needsUpdate = true;
        this.points.geometry.attributes.color.needsUpdate = true;
    }
}

export class Tracers {
    constructor(scene, count = 18) {
        this.list = Array.from({ length: count }, () => {
            const m = mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffd080, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
            m.visible = false; m.userData.ttl = 0; scene.add(m); return m;
        });
        this.next = 0;
    }
    fire(from, to, color = 0xffd080) {
        const m = this.list[this.next++ % this.list.length];
        const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), len = a.distanceTo(b);
        m.position.copy(a).lerp(b, .5); m.lookAt(b); m.scale.set(.012, .012, Math.max(.01, len));
        m.material.color.setHex(color); m.material.opacity = .9; m.userData.ttl = .09; m.visible = true;
    }
    update(dt) { for (const m of this.list) { if (!m.visible) continue; m.userData.ttl -= dt; m.material.opacity = Math.max(0, m.userData.ttl / .09); if (m.userData.ttl <= 0) m.visible = false; } }
}

// a flat sign of words
export function makePanel(w, h, px, py) {
    const cv = document.createElement('canvas'); cv.width = px; cv.height = py;
    const g = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false }));
    m.renderOrder = 50;
    return { mesh: m, g, cv, tex, w: px, h: py, refresh() { tex.needsUpdate = true; } };
}
