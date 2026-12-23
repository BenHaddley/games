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

// ── the inside of the machine: everything round the operator ─────────────────
// Kept darker and softer than the stations, so what has to be pressed still stands out.
function painting(w, h, paint) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    paint(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
}
const dot = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const stroke = (g, c, wide, path) => { g.strokeStyle = c; g.lineWidth = wide; g.lineCap = 'round'; g.beginPath(); path(); g.stroke(); };
// a wall 3.2 m wide and 3 m high, at 320 dots to the metre
function wallPicture(g, w, h, { gauges, windows = [[72, 448], [576, 952]], band }, t) {
    const Inside = ContraptionInterior, [dim, bright] = t.trim;
    g.fillStyle = t.plate[1]; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 256) for (let y = 0; y < 640; y += 213) {          // riveted copper plates
        const f = g.createLinearGradient(x, y, x + 256, y + 213); f.addColorStop(0, t.plate[0]); f.addColorStop(1, t.plate[1]);
        g.fillStyle = f; g.fillRect(x + 5, y + 5, 246, 203);
        for (const [dx, dy] of [[20, 20], [128, 18], [236, 20], [20, 193], [128, 195], [236, 193]]) { dot(g, x + dx, y + dy, 7, t.plate[1]); dot(g, x + dx - 2, y + dy - 2, 4, bright); }
    }
    for (let x = 64, i = 0; x < w; x += 128, i++) Inside.motif(g, t, x, 75, 92, i);        // a frieze along the top
    g.fillStyle = t.wood[0]; g.fillRect(0, 640, w, h - 640);                          // the panelling below
    for (let x = 0, i = 0; x < w; x += 128, i++) {
        g.fillStyle = t.wood[1]; g.fillRect(x, 640, 6, h - 640); g.strokeStyle = dim; g.lineWidth = 5; g.strokeRect(x + 16, 668, 102, h - 690);
        Inside.motif(g, t, x + 67, 742, 92, i);
    }
    g.fillStyle = dim; g.fillRect(0, 628, w, 22); g.fillStyle = bright; g.fillRect(0, 628, w, 5);
    for (const [x, y, r, turn] of gauges) {
        dot(g, x, y, r + 14, dim); dot(g, x, y, r + 4, t.wood[1]); dot(g, x, y, r, '#f3e6c4');
        for (let i = 0; i <= 8; i++) { const a = 2.4 + i * .58; stroke(g, '#1c1220', 4, () => { g.moveTo(x + Math.cos(a) * r * .72, y + Math.sin(a) * r * .72); g.lineTo(x + Math.cos(a) * r * .9, y + Math.sin(a) * r * .9); }); }
        stroke(g, '#c0392b', 7, () => { g.moveTo(x, y); g.lineTo(x + Math.cos(turn) * r * .7, y + Math.sin(turn) * r * .7); }); dot(g, x, y, 8, '#1c1220');
    }
    const shade = g.createLinearGradient(0, 0, 0, h); shade.addColorStop(0, 'rgba(10,4,14,.45)'); shade.addColorStop(.4, 'rgba(10,4,14,0)'); shade.addColorStop(1, 'rgba(10,4,14,.4)');
    g.fillStyle = shade; g.fillRect(0, 0, w, h);
    if (band) {                                     // one wide pane right across, arched like the side windows
        const [top, bottom] = band, rise = 122, half = w / 2 - 40;
        const pane = () => { g.moveTo(40, bottom); g.lineTo(40, top + rise); g.ellipse(w / 2, top + rise, half, rise, 0, Math.PI, 0); g.lineTo(w - 40, bottom); g.closePath(); };
        g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; g.beginPath(); pane(); g.fill(); g.globalCompositeOperation = 'source-over';
        stroke(g, dim, 16, pane); stroke(g, bright, 4, pane);
    }
    // the windows: arches cut clean through, so the view outside shows, then framed in brass
    for (const [left, right] of windows) {
        const r = (right - left) / 2, arch = () => { g.moveTo(left, 612); g.lineTo(left, 150 + r * .6); g.ellipse(left + r, 150 + r * .6, r, r * .6, 0, Math.PI, 0); g.lineTo(right, 612); g.closePath(); };
        g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; g.beginPath(); arch(); g.fill(); g.globalCompositeOperation = 'source-over';
        stroke(g, dim, 16, arch); stroke(g, bright, 4, arch);
        stroke(g, dim, 9, () => { g.moveTo(left + r, 150); g.lineTo(left + r, 612); g.moveTo(left, 400); g.lineTo(right, 400); });
    }
}
function floorPicture(g, w, h, t) {
    for (let i = 0, y = 0; y < h; y += 64, i++) {
        g.fillStyle = t.floor[i % 3]; g.fillRect(0, y, w, 62);
        g.fillStyle = t.wood[1]; g.fillRect(0, y + 62, w, 2);
        for (let x = (i * 137) % 256; x < w; x += 340) { g.fillRect(x, y, 4, 62); dot(g, x + 18, y + 14, 4, t.trim[0]); dot(g, x + 18, y + 48, 4, t.trim[0]); }
    }
    for (const [r, wide] of [[190, 26], [150, 8]]) stroke(g, t.trim[0], wide, () => g.arc(w / 2, h / 2, r, 0, 7));
    ContraptionInterior.motif(g, t, w / 2, h / 2, 220, 1);
}
function roofPicture(g, w, h, t) {
    const f = g.createRadialGradient(w / 2, h / 2, 100, w / 2, h / 2, w * .7); f.addColorStop(0, t.glass[0]); f.addColorStop(1, t.glass[1]);
    g.fillStyle = f; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 12; i++) {
        const a = i / 12 * Math.PI * 2, x = w / 2 + Math.cos(a) * w, y = h / 2 + Math.sin(a) * h;
        stroke(g, t.trim[0], 24, () => { g.moveTo(w / 2, h / 2); g.lineTo(x, y); });
        for (let k = .2; k < .72; k += .1) dot(g, w / 2 + Math.cos(a) * w * k, h / 2 + Math.sin(a) * h * k, 6, t.trim[1]);
    }
    g.globalCompositeOperation = 'destination-out';                  // glass between the ribs
    for (let i = 0; i < 12; i++) for (const [inner, outer] of [[60, 190], [232, 370], [412, 505]]) {
        const a = i / 12 * Math.PI * 2 + .07, b = (i + 1) / 12 * Math.PI * 2 - .07;
        g.beginPath(); g.arc(w / 2, h / 2, outer, a, b); g.arc(w / 2, h / 2, inner, b, a, true); g.closePath(); g.fill();
    }
    g.globalCompositeOperation = 'source-over';
    for (const r of [210, 390]) stroke(g, t.trim[0], 20, () => g.arc(w / 2, h / 2, r, 0, 7));
}
function gear(r, teeth, color) {
    const s = new THREE.Shape(), n = teeth * 4;
    for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, k = i % 4 < 2 ? r : r * .82; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * k, Math.sin(a) * k); }
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; s.holes.push(new THREE.Path().absarc(Math.cos(a) * r * .44, Math.sin(a) * r * .44, r * .17, 0, Math.PI * 2, true)); }
    const g = new THREE.Group();
    g.add(mesh(new THREE.ExtrudeGeometry(s, { depth: .03, bevelEnabled: false }), mat(color, { metalness: .5 })));
    const hub = cyl(r * .13, .05, mat(IRON), 0, 0, .03); hub.rotation.x = Math.PI / 2; g.add(hub);
    return g;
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
    const air = new THREE.HemisphereLight(0xffe9c8, 0x2a1c30, 1.6); scene.add(air);
    const lamp = new THREE.PointLight(0xffc27a, 3.5, 8); lamp.position.set(0, 2.3, .2); scene.add(lamp);

    // the cabin is built round a standing adult's eyes (1.55 m) and moved to fit whoever is inside
    const cabin = new THREE.Group(); scene.add(cabin);
    // Everything painted can be painted again in the look of wherever we are (contraption-interior.js).
    const sheets = [], trims = [];          // trims: metalwork that takes the place's colour
    let look = ContraptionInterior.of('dino'), lookName = 'dino';
    function painted_(w, h, paint) {
        const map = painting(w, h, g => paint(g, w, h, look));
        sheets.push({ map, paint }); return map;
    }
    const skin = (paint, extra) => mat(0xffffff, { map: painted_(1024, 960, (g, w, h, t) => wallPicture(g, w, h, extra, t)), metalness: .1, alphaTest: .5, ...paint });
    cabin.add(box(4, .1, 4, mat(0xffffff, { map: painted_(1024, 1024, floorPicture), metalness: .05 }), 0, -.05, 0));
    cabin.add(box(.1, 3, 3.2, skin({}, { gauges: [[512, 330, 46, 4]] }), -1.6, 1.5, 0),
        box(.1, 3, 3.2, skin({}, { gauges: [[512, 260, 36, 3.4], [512, 390, 46, 5.6]] }), 1.6, 1.5, 0),
        box(3.2, 3, .1, skin({}, { gauges: [[512, 340, 50, 4.9]] }), 0, 1.5, 1.6));
    const roof = box(3.3, .1, 3.3, new THREE.MeshBasicMaterial({ map: painted_(1024, 1024, roofPicture), alphaTest: .5 }), 0, 3.05, 0); cabin.add(roof);
    const wall = skin({}, { gauges: [], windows: [], band: [150, 612] });   // glass from the panelling up to an arch as high as the side windows'
    // gears on the walls: they race while we travel and tick over once we have arrived
    const gears = [[-1.53, 2.05, -.55, .3, 14, BRASS, 1], [-1.53, 1.63, -.2, .17, 9, 0x9a6a3a, -1.75], [-1.53, .9, .7, .24, 12, IRON, .8],
        [1.53, 2.15, .35, .34, 16, 0x9a6a3a, -1], [1.53, 1.72, .72, .18, 10, BRASS, 1.9], [1.53, 1, -.75, .22, 11, IRON, -.9]].map(([x, y, z, r, teeth, color, speed]) => {
        const g = gear(r, teeth, color); trims.push(g.children[0].material); g.position.set(x, y, z); g.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2;
        cabin.add(g);
        return { wheel: g.children[0], speed };
    });
    // the wall facing the operator: one big pane above the panelling, the dashboard plates hung in front of it
    cabin.add(box(3.2, 3, .1, wall, 0, 1.5, -1.5));
    // Outside: one lit world (contraption-sky.js), seen through the windows and the glass roof.
    // It is drawn into a picture which a sphere round the cabin just shows. That keeps the cost the same in a headset.
    const Sky = ContraptionSky;
    const glyphs = new THREE.CanvasTexture(Sky.glyphSheet()); glyphs.wrapS = glyphs.wrapT = THREE.RepeatWrapping;
    const uniforms = { uTime: { value: 0 }, uScene: { value: 0 }, uDest: { value: 0 }, uPeep: { value: 0 }, uAspect: { value: 1 }, uMode: { value: 0 }, uGlyphs: { value: glyphs } };
    const flat = new THREE.Camera();
    const quad = new THREE.PlaneGeometry(2, 2);
    const painters = new Map();                 // one small program per place, built as needed
    const target = (w, h) => new THREE.WebGLRenderTarget(w, h, { depthBuffer: false });
    const shows = (side) => new THREE.ShaderMaterial({ side, uniforms: { map: { value: null }, light: { value: 1 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform sampler2D map; uniform float light; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(map, vUv).rgb * light, 1.0); }' });
    // two pictures, so one is never shown half painted
    const round = { pics: [target(2048, 1024), target(2048, 1024)], mat: shows(THREE.BackSide), front: 0, strip: 0 };
    cabin.add(mesh(new THREE.SphereGeometry(12, 48, 24), round.mat, 0, 1.55, 0));
    // Starts building a place's painter if need be. It is ready at once where the compiler cannot work
    // in the background, and otherwise when the background work is done.
    function painter(scene) {
        const key = Sky.variant(scene);
        let p = painters.get(key);
        if (p) return p;
        p = { scene: new THREE.Scene(), ready: false };
        const quadMesh = new THREE.Mesh(quad, new THREE.ShaderMaterial({ uniforms, vertexShader: Sky.VERT, fragmentShader: Sky.fragment(scene), depthTest: false, depthWrite: false }));
        quadMesh.frustumCulled = false; p.scene.add(quadMesh); painters.set(key, p);
        // compile as it will be drawn: into a picture, not the screen (Three.js builds those differently)
        const xr = renderer.xr.enabled, was = renderer.getRenderTarget();
        renderer.xr.enabled = false; renderer.setRenderTarget(round.pics[0]);
        renderer.compileAsync(p.scene, flat).then(() => { p.ready = true; });
        renderer.setRenderTarget(was); renderer.xr.enabled = xr;
        return p;
    }
    const inBackground = renderer.getContext().getExtension('KHR_parallel_shader_compile');
    let warmed = 0;
    function warm() {                           // the places still to come, one at a time and spaced out
        if (!inBackground && state.phase === 'jump') return;   // not while somebody is against the clock
        const next = ContraptionEras.ahead(state).find(s => !painters.has(Sky.variant(s)));
        if (!next || performance.now() - warmed < 500) return;
        warmed = performance.now(); painter(next);
    }
    function paint(pic, scene, mode, progress, time, strip = -1, strips = 4) {
        const v = Sky.settings(scene, progress), xr = renderer.xr.enabled, was = renderer.getRenderTarget();
        for (const k in v) uniforms[k].value = v[k];
        uniforms.uMode.value = mode; uniforms.uTime.value = time;
        pic.scissorTest = strip >= 0;
        if (strip >= 0) pic.scissor.set(strip * pic.width / strips, 0, pic.width / strips, pic.height);
        renderer.xr.enabled = false; renderer.setRenderTarget(pic);
        renderer.render(painter(scene).scene, flat);
        renderer.setRenderTarget(was); renderer.xr.enabled = xr;
    }
    let skyKey = '', viewing = null, clockNow = 0, skyTime = 0, lastPhase = '';
    // A device that cannot keep up gets one small still picture of each place instead of a moving one.
    let lite = false, slow = 0;
    function goLite() {
        lite = true;
        for (const pic of round.pics) pic.setSize(512, 256);
        skyKey = '';
    }
    if (Sky.weak(renderer.getContext())) goLite();
    function surround(dt, still) {
        if (!lite) { slow = dt >= .09 ? slow + 1 : 0; if (slow >= 20) goLite(); }
        still ||= lite;
        if (!still) clockNow += dt;
        const now = still ? 3 : clockNow;
        const wanted = ContraptionEras.skyFor(state), key = Sky.variant(wanted), there = painter(wanted);
        warm();
        if (key !== skyKey && there.ready) {                  // somewhere new: all at once, then fade up
            skyKey = key; viewing = wanted; round.strip = 0;
            paint(round.pics[round.front], viewing, 0, 0, now);
            round.mat.uniforms.map.value = round.pics[round.front].texture;
            round.mat.uniforms.light.value = still ? .85 : 0;
        }
        const light = round.mat.uniforms.light;
        light.value = Math.min(.85, light.value + dt * 1.4);
        if (!viewing) return;                                 // the first place is still being built
        if (!still) {                                         // a strip a frame (thinner in a headset), then swap
            const strips = session ? 8 : 4;
            if (!round.strip) skyTime = now;
            paint(round.pics[1 - round.front], viewing, 0, 0, skyTime, round.strip, strips);
            if (++round.strip >= strips) { round.strip = 0; round.front = 1 - round.front; round.mat.uniforms.map.value = round.pics[round.front].texture; }
        }
    }

    function redecorate() {
        const name = ContraptionEras.skyFor(state).name;
        if (name === lookName) return;
        lookName = name; look = ContraptionInterior.of(name);
        for (const { map, paint } of sheets) { const c = map.image, g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height); paint(g, c.width, c.height, look); map.needsUpdate = true; }
        for (const m of trims) m.color.set(look.trim[0]);
        lamp.color.setHex(look.lamp); air.color.setHex(look.lamp).lerp(new THREE.Color(0xffffff), .5);
    }

    for (const m of trims) m.color.set(look.trim[0]);
    lamp.color.setHex(look.lamp);

    // the dashboard: two brass plates in front of the glass, WHEN on the left and WHERE on the right
    const plates = [-1, 1].map(side => { const p = canvasPanel(.8, .26, 640, 208); p.mesh.position.set(side, 1.56, -1.44); p.side = side; cabin.add(p.mesh); return p; });
    let dashKey = '';
    function placePlates() {                  // as far apart as the screen lets them be seen
        const half = session ? 2 : Math.tan(camera.fov * Math.PI / 360) * camera.aspect * (camera.position.z + 1.44);
        const room = half * (camera.aspect < 1 ? .76 : .97);        // a narrow screen has buttons down its side
        const size = Math.min(1, room / .82), x = Math.min(1, Math.max(.41 * size, room - .4 * size));
        for (const p of plates) { p.mesh.position.x = p.side * x; p.mesh.scale.setScalar(size); }
    }
    function showDash() {
        placePlates();
        const r = ContraptionEras.readout(state), key = r.when + r.where + r.next;
        if (key === dashKey) return;
        dashKey = key;
        const [next, left = ''] = r.next.split(' · ');           // "Next stop: …" and "mend 2 more"
        [['WHEN ARE WE?', r.when, left, '#6dff9a'], ['WHERE ARE WE?', r.where.toUpperCase(), next, '#ffd36b']].forEach(([caption, text, foot, colour], i) => {
            const { g, w, h } = plates[i];
            g.clearRect(0, 0, w, h);
            g.fillStyle = '#c89b3c'; g.beginPath(); g.roundRect(0, 0, w, h, 30); g.fill();
            g.fillStyle = '#1c1220'; g.beginPath(); g.roundRect(10, 10, w - 20, h - 20, 22); g.fill();
            g.textBaseline = 'middle'; g.textAlign = 'center';
            g.fillStyle = '#b9a7c8'; g.font = '800 30px Trebuchet MS, sans-serif'; g.fillText(caption, w / 2, 45);
            g.fillStyle = colour; g.font = '900 68px Trebuchet MS, sans-serif'; g.fillText(text, w / 2, 112, w - 50);
            g.fillStyle = '#fff1dc'; g.font = '800 32px Trebuchet MS, sans-serif'; g.fillText(foot, w / 2, 172, w - 40);
            plates[i].refresh();
        });
    }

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
    const goText = label('PULL TO GET HOME', .38, .06); goText.position.y = -.14; cordStand.add(goKnob, goText);
    const againText = label('PULL FOR A NEW ADVENTURE', .5, .06); againText.position.y = -.14; cordStand.add(againText);   // once home
    control('depart', goKnob, .3, .3, .18);
    // practice in a headset: a way past a puzzle (on a screen it is an ordinary button)
    const skipper = new THREE.Group(); skipper.position.set(0, .74, -.6); skipper.visible = false; cabin.add(skipper);
    skipper.add(box(.24, .07, .04, mat(BRASS)));
    const skipText = label('SKIP PUZZLE', .22, .05); skipText.position.z = .022; skipper.add(skipText);
    control('skip', skipper, .3, .12);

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
                g.position.set(Math.sin(a) * radius, 1.1, .1 - Math.cos(a) * radius); g.rotation.y = -a;
            } else {
                const cols = tall ? 2 : n, rows = Math.ceil(n / cols), col = i % cols, row = Math.floor(i / cols);
                g.position.set((col - (Math.min(cols, n - row * cols) - 1) / 2) * .57, rows > 1 ? 1.52 - row * .86 : 1.05, -.8);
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
        for (const id of [...controls.keys()]) if (id !== 'depart' && id !== 'skip') controls.delete(id);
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
        cordStand.visible = !!picture.canDepart; againText.visible = picture.phase === 'home'; goText.visible = !againText.visible;
        skipper.visible = !!picture.canSkip && !!session;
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
        const wide = n ? (tall ? 2 : n) * .57 + .06 : 1.3, high = n && tall && n > 2 ? 1.95 : 1.55;      // and the tops of the arched windows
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
        redecorate();
        lamp.intensity = lookName === 'vortex' && !still ? 3.5 + Math.sin(t * 7) * 1.6 : 3.5;      // the time stream throbs
        surround(dt, still);
        showDash();
        if (!still) for (const c of gears) c.wheel.rotation.z += dt * c.speed * (state?.phase === 'jump' || state?.phase === 'dino' ? .9 : .12);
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
        get sky() { return skyKey; }, get look() { return lookName; },
        get dashboard() { return dashKey; },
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
