// Cinderhall: the page. Draws the rules in cinderhall-play.js (the campaign) and
// cinderhall-slayer.js (the multiplayer match), reads the controllers, and talks to the room.
//
// WebXR in one paragraph: a THREE camera sits in a "dolly". In a headset the camera follows your
// head inside the dolly; walking and turning move the DOLLY, never the camera. Each pistol is a
// child of a controller, so it points where your hand points. On a screen, the same dolly is
// driven by keys, a mouse, a game pad or two thumbs, and the pistols ride on the camera.
import * as THREE from 'three';
import { makeTextures, buildHall, makeCreature, animateCreature, makePistol, makeAvatar, makePickup, makePortal, makeFireball, makeGlow, Sparks, Tracers, makePanel } from './cinderhall-art.js?v=1';

const C = Cinderhall, S = Slayer;
const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const DEMO = params.get('mode') === 'demo';
const EYE = 1.6, SPEED = 3, PUBLISH_MS = 66, LASER_MAX = 12;

// ── the world ────────────────────────────────────────────────────────────────
let renderer;
try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
} catch (e) {
    $('vr-status').textContent = 'This browser cannot draw 3D graphics, so Cinderhall cannot run here.';
    throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
try { renderer.xr.setFoveation(1); } catch (_) {}
$('stage').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0504);
scene.fog = new THREE.FogExp2(0x0b0504, .05);
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, .05, 80);
const dolly = new THREE.Group();
dolly.add(camera); scene.add(dolly);
camera.position.y = EYE;
scene.add(new THREE.AmbientLight(0x8a6050, 1.9));
const lantern = new THREE.PointLight(0xffb070, 14, 16, 1.4); scene.add(lantern);
const torchLights = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xff8a3a, 0, 12, 1.6); scene.add(l); return l; });
const tex = makeTextures(C.rng(7));
const sparks = new Sparks(scene), tracers = new Tracers(scene);

addEventListener('resize', () => { if (view === 'preview') return; renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

// ── state ────────────────────────────────────────────────────────────────────
let mode = 'menu';                 // 'menu' | 'solo' | 'slayer'
let view = 'none';                 // 'none' | 'desktop' | 'xr'
let xrSession = null;
let game = null, hall = null, portal = null;
const creatures = new Map(), balls = new Map(), pickupMeshes = new Map();
const head = new THREE.Vector3(), headQ = new THREE.Quaternion();
let smoothTurn = false;
try { smoothTurn = localStorage.getItem('cinderhall-smooth') === '1'; } catch (_) {}
const turnState = {}, prevPads = {};
let testPads = null, brain = {}, demoAim = null, stateT = 0, lastPhase = '', placing = null;
let hurtAmt = 0, toastText = '', toastT = 0, aimT = 20;
const feed = [];
let previewing = false;
const marquee = $('marquee'), marqueeCtx = marquee.getContext('2d');
const auto = () => DEMO || view === 'preview' || vrFake;          // a bot is at the controls
let vrFake = false, fakeCtl = [], eyeL = null, eyeR = null;

// Slayer
let room = null, match = null, isHost = false, isTV = false, myId = null, lastView = null, snap = null, seenSeq = 0, pubSeq = 0, pubT = 0, poseT = 0, reconT = 0;
const avatars = new Map();
let arenaSeed = -1, lastSpawns = -1, prevMyHp = 100, lastKiller = '';
const localCd = { left: 0, right: 0 };

// ── pistols ──────────────────────────────────────────────────────────────────
const hands = {};
for (const side of ['left', 'right']) {
    const laser = new THREE.Mesh(new THREE.BoxGeometry(.004, .004, 1), new THREE.MeshBasicMaterial({ color: 0xff3a2a, transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false }));
    const dot = makeGlow(0xff3a2a, .2);
    laser.visible = dot.visible = false; scene.add(laser, dot);
    // The pistol group is the AIM reference (its world pose is where shots start and point), so it never
    // moves for recoil. The parts live one level down in `body`, and that is what kicks.
    const pistol = makePistol(side === 'left' ? 0x38d6ff : 0xffa030), body = new THREE.Group();
    while (pistol.children.length) body.add(pistol.children[0]);
    pistol.add(body);
    hands[side] = { pistol, body, obj: null, laser, dot, flashT: 0, kick: 0 };
}
const deskHand = { left: new THREE.Group(), right: new THREE.Group() };
deskHand.left.position.set(-.3, -.3, -.62); deskHand.right.position.set(.3, -.3, -.62);
deskHand.left.scale.setScalar(.7); deskHand.right.scale.setScalar(.7);
camera.add(deskHand.left, deskHand.right);
function mount(side, parent) { parent.add(hands[side].pistol); hands[side].obj = parent; }
function mountDesktop() { mount('left', deskHand.left); mount('right', deskHand.right); }
mountDesktop();

const wrist = makePanel(.13, .088, 256, 174);
wrist.mesh.position.set(0, .05, .06); wrist.mesh.rotation.x = -1.0; wrist.mesh.visible = false;
const board = makePanel(1.8, .9, 1024, 512);
board.mesh.visible = false; scene.add(board.mesh);
const hurtSphere = new THREE.Mesh(new THREE.SphereGeometry(.4, 16, 12), new THREE.MeshBasicMaterial({ color: 0xff1a0a, transparent: true, opacity: 0, side: THREE.BackSide, depthTest: false }));
hurtSphere.renderOrder = 40; camera.add(hurtSphere);

// ── sound ────────────────────────────────────────────────────────────────────
const sfxOK = () => view !== 'preview' && (typeof sfxOn === 'undefined' || sfxOn);
function audioUnlock() {
    ac();
    if (typeof AC !== 'undefined' && AC && AC.state === 'suspended') AC.resume();
    if (typeof musicOn === 'undefined' || musicOn) startPad();
}
function outFor(pos) {
    if (!pos) return sfxGain;
    const p = AC.createPanner();
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 2; p.rolloffFactor = 1.1;
    if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z);
    p.connect(sfxGain);
    return p;
}
function blip(f0, f1, dur, type = 'square', gain = .2, pos) {
    if (!ac() || !sfxOK()) return;
    const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g); g.connect(outFor(pos)); o.start(t); o.stop(t + dur + .03);
}
let noiseBuf = null;
function hiss(dur, f0, f1, gain = .25, pos) {
    if (!ac() || !sfxOK()) return;
    if (!noiseBuf) { noiseBuf = AC.createBuffer(1, AC.sampleRate >> 1, AC.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const t = AC.currentTime, s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
    s.buffer = noiseBuf; f.type = 'bandpass'; f.Q.value = .9;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    s.connect(f); f.connect(g); g.connect(outFor(pos)); s.start(t); s.stop(t + dur + .02);
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const sfx = {
    shot: pos => { hiss(.1, 2800, 500, .3, pos); blip(240, 60, .12, 'sawtooth', .16, pos); },
    hit: pos => blip(900, 700, .05, 'square', .1, pos),
    head: pos => { blip(1300, 2000, .12, 'triangle', .2, pos); },
    kill: pos => { blip(300, 50, .38, 'sawtooth', .2, pos); hiss(.3, 900, 200, .2, pos); },
    wake: pos => blip(130, 70, .45, 'sawtooth', .12, pos),
    roar: pos => { blip(90, 45, .7, 'sawtooth', .28, pos); hiss(.6, 400, 80, .2, pos); },
    spit: pos => blip(520, 150, .25, 'sawtooth', .1, pos),
    splat: pos => hiss(.18, 1500, 300, .15, pos),
    hurt: () => { blip(120, 45, .28, 'square', .3); hiss(.22, 600, 100, .3); },
    bite: pos => blip(170, 80, .12, 'square', .14, pos),
    pickup: () => { blip(520, 520, .08, 'triangle', .18); setTimeout(() => blip(780, 780, .1, 'triangle', .18), 70); },
    key: () => [392, 523, 659, 784].forEach((f, i) => setTimeout(() => blip(f, f, .2, 'triangle', .2), i * 90)),
    siren: () => { blip(400, 800, .5, 'sawtooth', .1); setTimeout(() => blip(800, 400, .5, 'sawtooth', .1), 520); },
    clear: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => blip(f, f, .3, 'triangle', .22), i * 120)),
    dead: () => { blip(220, 40, 1.2, 'sawtooth', .25); },
    tick: () => blip(660, 660, .09, 'square', .12),
    go: () => blip(660, 1320, .3, 'square', .16)
};
function listen() {
    if (typeof AC === 'undefined' || !AC) return;
    const L = AC.listener, f = V(0, 0, -1).applyQuaternion(headQ);
    if (L.positionX) { L.positionX.value = head.x; L.positionY.value = head.y; L.positionZ.value = head.z; L.forwardX.value = f.x; L.forwardY.value = f.y; L.forwardZ.value = f.z; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
}
let thumpT = 0;

// ── words ────────────────────────────────────────────────────────────────────
function drawBoard(title, lines) {
    const g = board.g, w = board.w, h = board.h;
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(14,6,4,.82)'; g.strokeStyle = 'rgba(255,180,90,.7)'; g.lineWidth = 8;
    g.beginPath(); g.roundRect(8, 8, w - 16, h - 16, 36); g.fill(); g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const fit = (text, size, face, max) => { do { g.font = face.replace('#', size + 'px'); size -= 3; } while (g.measureText(text).width > max && size > 24); };
    fit(title, 96, '900 #  Impact, Arial Black, sans-serif', w - 90); g.fillStyle = '#ffd36b'; g.fillText(title, w / 2, lines.length ? 120 : h / 2);
    g.fillStyle = '#fff1dc';
    lines.slice(0, 6).forEach((l, i) => { fit(l, 44, '800 # Trebuchet MS, sans-serif', w - 90); g.fillText(l, w / 2, 215 + i * 56); });
    board.refresh();
}
let boardKey = '';
function showBoard(title, lines = []) {
    const key = title + '|' + lines.join('|');
    if (key !== boardKey) {
        boardKey = key; drawBoard(title, lines);
        const b = $('banner'); b.innerHTML = '<b></b><span></span>'; b.firstChild.textContent = title; b.lastChild.innerHTML = lines.map(l => l.replace(/[<>&]/g, '')).join('<br>');
    }
    board.mesh.visible = view === 'xr'; $('banner').hidden = view === 'xr';
}
function hideBoard() { boardKey = ''; board.mesh.visible = false; $('banner').hidden = true; }
function toast(text, secs = 2.6) { toastText = text; toastT = secs; }
function say(line) { feed.unshift({ text: line, t: 7 }); feed.length = Math.min(feed.length, 4); }
const fwdFlat = () => { const f = V(0, 0, -1).applyQuaternion(headQ); f.y = 0; return f.lengthSq() > 1e-6 ? f.normalize() : V(0, 0, -1); };

function setHud(level, hp, goal, score) {
    $('hud-level').textContent = level; $('hud-hp').textContent = Math.ceil(hp);
    $('hp').firstElementChild.style.width = Math.max(0, Math.min(100, hp)) + '%';
    $('hud-goal').textContent = goal; $('hud-score').textContent = score;
}
let wristT = 0;
function drawWrist(hp, line1, line2) {
    const g = wrist.g, w = wrist.w, h = wrist.h;
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(10,5,4,.8)'; g.beginPath(); g.roundRect(2, 2, w - 4, h - 4, 14); g.fill();
    g.fillStyle = '#2a0f0a'; g.fillRect(14, 14, w - 28, 22);
    g.fillStyle = hp > 35 ? '#3ad86a' : '#ff5a3a'; g.fillRect(14, 14, (w - 28) * Math.max(0, hp) / 100, 22);
    g.fillStyle = '#fff1dc'; g.font = '800 30px Trebuchet MS, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'top';
    g.fillText(Math.ceil(hp) + ' HP', 14, 46); g.font = '700 24px Trebuchet MS, sans-serif'; g.fillStyle = '#ffd36b';
    g.fillText(line1, 14, 90); g.fillStyle = '#d9b9a0'; g.fillText(line2, 14, 128);
    wrist.refresh();
}

// ── building the hall ───────────────────────────────────────────────────────
function clearLevel() {
    if (hall) { scene.remove(hall); hall.userData.dispose(); hall = null; }
    for (const c of creatures.values()) scene.remove(c.root);
    creatures.clear();
    for (const b of balls.values()) scene.remove(b);
    balls.clear();
    for (const p of pickupMeshes.values()) scene.remove(p);
    pickupMeshes.clear();
    if (portal) { scene.remove(portal); portal = null; }
    for (const [, a] of avatars) { scene.remove(a.root); a.dispose(); }
    avatars.clear();
}

function placeRig(x, z, yaw) { placing = { x, z, yaw, frames: view === 'xr' ? 4 : 1 }; applyPlacing(); }
function applyPlacing() {
    if (!placing) return;
    dolly.rotation.y = placing.yaw; dolly.position.set(0, 0, 0); dolly.updateMatrixWorld(true);
    if (gyro.on && gyro.has) { gyroRead(); gyro.offset = placing.yaw - wrapPi(gyro.yaw - gyro.ref); }
    camera.updateWorldMatrix(true, false); camera.getWorldPosition(head);
    dolly.position.x += placing.x - head.x; dolly.position.z += placing.z - head.z; dolly.updateMatrixWorld(true);
    if (--placing.frames <= 0) placing = null;
}

function loadLevel() {
    clearLevel();
    const w = game.world;
    hall = buildHall(C, w, tex, C.rng(w.n * 7 + game.level)); scene.add(hall);
    for (const k of game.pickups) { const m = makePickup(k.type); m.position.set(k.x, 0, k.z); scene.add(m); pickupMeshes.set(k.id, m); }
    portal = makePortal(); portal.position.set(w.exit.x, 0, w.exit.z); portal.visible = !w.cfg.boss; scene.add(portal);
    const field = C.field(w, w.exit.x, w.exit.z), tx = C.tileOf(w.start.x), tz = C.tileOf(w.start.z);
    let best = field[tz * w.n + tx], dx = 0, dz = -1;
    for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const d = field[(tz + az) * w.n + tx + ax]; if (d >= 0 && d < best) { best = d; dx = ax; dz = az; } }
    placeRig(w.start.x, w.start.z, Math.atan2(-dx, -dz));
    brain = {}; stateT = 0; lastPhase = ''; hurtAmt = 0; feed.length = 0;
}

function ensureArena(seed) {
    if (arenaSeed === seed && hall) return;
    clearLevel();
    const world = C.generate(seed, 'arena');
    hall = buildHall(C, world, tex, C.rng(seed)); scene.add(hall);
    pickupMeshes.clear();
    arenaSeed = seed; lastSpawns = -1;
}

// ── a rig that walks and turns ──────────────────────────────────────────────
function updateHead() {
    camera.updateWorldMatrix(true, false);
    camera.getWorldPosition(head); camera.getWorldQuaternion(headQ);
}
function rotateRig(rad) {                              // turn right by rad, around the head
    updateHead();
    const x0 = head.x, z0 = head.z;
    dolly.rotation.y -= rad; dolly.updateMatrixWorld(true);
    if (gyro.on) gyro.offset -= rad;
    updateHead();
    dolly.position.x += x0 - head.x; dolly.position.z += z0 - head.z; dolly.updateMatrixWorld(true);
}
function walkRig(world, dx, dz) {
    updateHead();
    const to = C.slide(world, head.x, head.z, dx, dz, .3);
    dolly.position.x += to.x - head.x; dolly.position.z += to.z - head.z; dolly.updateMatrixWorld(true);
    head.x = to.x; head.z = to.z;
}
function stickWalk(world, inp, dt) {
    if (!inp.moveX && !inp.moveZ) return;
    const f = fwdFlat(), r = V(-f.z, 0, f.x);
    walkRig(world, (f.x * inp.moveZ + r.x * inp.moveX) * SPEED * dt, (f.z * inp.moveZ + r.z * inp.moveX) * SPEED * dt);
}

// ── input: every kind of player becomes the same little object ──────────────
const keys = new Set(), mouse = { l: false, r: false }, touch = { mx: 0, mz: 0, fireL: false, fireR: false, lx: 0, ly: 0 };
let tapQueued = false, lookX = 0, lookY = 0;

// A phone as a window: turn your body and the view turns with it. (Needs a motion sensor; an
// iPhone asks permission, once, from a tap.)
const gyro = { on: false, has: false, a: 0, b: 0, g: 0, ref: 0, offset: 0, yaw: 0, pitch: 0 };
const _ge = new THREE.Euler(), _gq = new THREE.Quaternion(), _gq0 = new THREE.Quaternion(), _gq1 = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), _zee = new THREE.Vector3(0, 0, 1);
const wrapPi = a => Math.atan2(Math.sin(a), Math.cos(a));
function gyroRead() {
    const d = Math.PI / 180, ang = (screen.orientation && screen.orientation.angle != null ? screen.orientation.angle : (window.orientation || 0)) * d;
    _ge.set(gyro.b * d, gyro.a * d, -gyro.g * d, 'YXZ'); _gq.setFromEuler(_ge);
    _gq.multiply(_gq1); _gq.multiply(_gq0.setFromAxisAngle(_zee, -ang));
    _ge.setFromQuaternion(_gq, 'YXZ'); gyro.yaw = _ge.y; gyro.pitch = _ge.x;
}
addEventListener('deviceorientation', e => { if (e.alpha == null || e.beta == null) return; gyro.a = e.alpha; gyro.b = e.beta; gyro.g = e.gamma || 0; gyro.has = true; });
function gyroRecenter() { gyroRead(); gyro.ref = gyro.yaw; gyro.offset = dolly.rotation.y; }
function gyroUI() { $('t-gyro').textContent = '📱 Gyro: ' + (gyro.on ? 'on' : 'off'); $('t-gyro').classList.toggle('on', gyro.on); $('t-recenter').hidden = !gyro.on; }
async function gyroToggle() {
    if (gyro.on) { gyro.on = false; gyroUI(); return; }
    try {
        if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) {
            if (await DeviceOrientationEvent.requestPermission() !== 'granted') { toast('Motion sensors are off for this page', 3); return; }
        }
    } catch (_) { return; }
    gyro.on = true; gyroRecenter(); gyroUI();
    setTimeout(() => { if (gyro.on && !gyro.has) toast('No motion sensor found', 3); }, 1500);
}
if (typeof DeviceOrientationEvent === 'undefined') $('t-gyro-row').hidden = true;
$('t-gyro').addEventListener('click', gyroToggle);
$('t-recenter').addEventListener('click', gyroRecenter);
addEventListener('keydown', e => {
    if (view === 'none' || /INPUT|TEXTAREA/.test(document.activeElement?.tagName || '')) return;
    keys.add(e.code);
    if (e.code === 'Enter' || e.code === 'Space') { tapQueued = true; e.preventDefault(); }
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); mouse.l = mouse.r = false; });
renderer.domElement.addEventListener('mousedown', e => {
    if (view !== 'desktop') return;
    if (document.pointerLockElement !== renderer.domElement) { try { const r = renderer.domElement.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (_) {} }
    if (e.button === 0) mouse.l = true; if (e.button === 2) mouse.r = true;
    tapQueued = true;
});
addEventListener('mouseup', e => { if (e.button === 0) mouse.l = false; if (e.button === 2) mouse.r = false; });
renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => { if (view === 'desktop' && document.pointerLockElement === renderer.domElement) { lookX += e.movementX; lookY += e.movementY; } });
document.addEventListener('pointerlockchange', () => { $('tip').hidden = DEMO || view !== 'desktop' || document.pointerLockElement === renderer.domElement || matchMedia('(pointer:coarse)').matches; });

// two thumbs and two fire buttons, for a phone
// Each half of the screen is both a thumbstick and a trigger: a quick tap (or a touch held still)
// fires that side's pistol, and a drag pulls out a floating stick (left walks, right turns).
function wireTouch() {
    const R = 55, MOVE = 14, HOLD_MS = 180;
    const side = (zone, stickEl, fireKey, onVec, onEnd) => {
        let pid = null, cx = 0, cy = 0, mode = '', timer = 0;
        const knob = stickEl.firstElementChild;
        zone.addEventListener('pointerdown', e => {
            if (pid !== null) return;
            pid = e.pointerId; cx = e.clientX; cy = e.clientY; mode = 'pending'; tapQueued = true;
            try { zone.setPointerCapture(pid); } catch (_) {}
            const r = document.createElement('i'); r.className = 'ripple'; r.style.left = cx + 'px'; r.style.top = cy + 'px'; $('touch').appendChild(r); setTimeout(() => r.remove(), 400);
            timer = setTimeout(() => { if (mode === 'pending') { mode = 'firing'; touch[fireKey] = true; } }, HOLD_MS);   // held still: keep firing
        });
        zone.addEventListener('pointermove', e => {
            if (e.pointerId !== pid) return;
            let dx = e.clientX - cx, dy = e.clientY - cy; const m = Math.hypot(dx, dy);
            if (mode !== 'stick') {
                if (m < MOVE) return;
                clearTimeout(timer); touch[fireKey] = false; mode = 'stick';       // it is a drag: a stick, not a shot
                stickEl.hidden = false; stickEl.style.left = cx + 'px'; stickEl.style.top = cy + 'px';
            }
            if (m > R) { dx *= R / m; dy *= R / m; }
            knob.style.transform = `translate(${dx}px,${dy}px)`;
            onVec(Math.abs(dx) < 6 ? 0 : dx / R, Math.abs(dy) < 6 ? 0 : dy / R);
        });
        const end = e => {
            if (e.pointerId !== pid) return;
            clearTimeout(timer);
            if (mode === 'pending') { touch[fireKey] = true; setTimeout(() => { touch[fireKey] = false; }, 90); }   // a quick tap: one shot
            else touch[fireKey] = false;
            pid = null; mode = ''; stickEl.hidden = true; onEnd();
        };
        zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
    };
    side($('t-move'), $('stick-l'), 'fireL', (x, y) => { touch.mx = x; touch.mz = -y; }, () => { touch.mx = touch.mz = 0; });
    side($('t-look'), $('stick-r'), 'fireR', (x, y) => { touch.lx = x; touch.ly = y; }, () => { touch.lx = touch.ly = 0; });
}
wireTouch();

function gamepadInput() {
    const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
    const gp = pads.find(p => p.mapping === 'standard') || pads[0];
    if (!gp) return null;
    const dz = v => (Math.abs(v) < .18 ? 0 : v);
    const b = i => !!(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > .5));
    return { mx: dz(gp.axes[0] || 0), mz: -dz(gp.axes[1] || 0), lx: dz(gp.axes[2] || 0), ly: dz(gp.axes[3] || 0), fireL: b(6) || b(4), fireR: b(7) || b(5), tap: b(0) || b(9) };
}

let gpTap = false;
function readInput(dt) {
    const inp = { moveX: 0, moveZ: 0, fireL: false, fireR: false, tap: false, click: false };
    const pads = view === 'xr' && xrSession ? [...xrSession.inputSources] : testPads;
    if (pads) {
        const r = C.readPads(pads, prevPads);
        inp.moveX = r.moveX; inp.moveZ = r.moveZ; inp.fireL = r.fire.left; inp.fireR = r.fire.right; inp.tap = r.tap; inp.click = r.click;
        const turn = C.turnStep(turnState, r.turn, dt, smoothTurn);
        if (turn) rotateRig(turn);
        if (view === 'xr') return inp;
    }
    if (view !== 'desktop') return inp;
    const k = c => keys.has(c);
    inp.moveZ += (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0);
    inp.moveX += (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0);
    inp.moveX += touch.mx; inp.moveZ += touch.mz;
    lookX += touch.lx * 1100 * dt; lookY += touch.ly * 800 * dt;
    // a trackpad has one real button, so the keys fire too: Space both pistols, Q the left, E the right
    inp.fireL = inp.fireL || mouse.l || touch.fireL || k('KeyQ') || k('Space'); inp.fireR = inp.fireR || mouse.r || touch.fireR || k('KeyE') || k('Space');
    const gp = gamepadInput();
    if (gp) {
        inp.moveX += gp.mx; inp.moveZ += gp.mz; inp.fireL = inp.fireL || gp.fireL; inp.fireR = inp.fireR || gp.fireR;
        lookX += gp.lx * 900 * dt; lookY += gp.ly * 700 * dt;
        if (gp.tap && !gpTap) tapQueued = true; gpTap = gp.tap;
    }
    const m = Math.hypot(inp.moveX, inp.moveZ); if (m > 1) { inp.moveX /= m; inp.moveZ /= m; }
    if (lookX || lookY) {
        if (gyro.on) gyro.offset -= lookX * .0024;              // with the gyro on, the stick only adds turning
        else { dolly.rotation.y -= lookX * .0024; camera.rotation.x = Math.max(-1.25, Math.min(1.25, camera.rotation.x - lookY * .0024)); }
        lookX = lookY = 0;
    }
    if (gyro.on && gyro.has) {
        gyroRead();
        dolly.rotation.y = gyro.offset + wrapPi(gyro.yaw - gyro.ref);
        camera.rotation.x = Math.max(-1.4, Math.min(1.4, gyro.pitch));
    }
    inp.tap = inp.tap || tapQueued; tapQueued = false;
    return inp;
}

// ── aiming ───────────────────────────────────────────────────────────────────
const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _t = new THREE.Vector3();
function aimOf(side) {
    const h = hands[side];
    h.pistol.updateWorldMatrix(true, false);
    h.pistol.getWorldPosition(_o); h.pistol.getWorldQuaternion(_q);
    _d.set(0, 0, -1).applyQuaternion(_q);
    _o.add(_t.set(0, .01, -.27).applyQuaternion(_q));
    if (demoAim && !vrFake) _d.set(demoAim.x - _o.x, demoAim.y - _o.y, demoAim.z - _o.z).normalize();   // (the stand-in headset shoots where its hands point)
    else if (view !== 'xr') {                           // on a screen, pistols converge on the crosshair
        _t.set(0, 0, -1).applyQuaternion(headQ).multiplyScalar(aimT).add(head);
        _d.copy(_t).sub(_o).normalize();
    }
    return { o: _o, d: _d };
}
function remotePlayers() {
    return [...avatars].map(([id, a]) => { const p = snap?.players.find(x => x.id === id); return { id, alive: !!p?.alive, pose: { head: a.shown.h } }; });
}
function computeAim() {
    const d = V(0, 0, -1).applyQuaternion(headQ);
    if (mode === 'solo' && game) aimT = Math.max(3, Math.min(40, C.rayHit(game, head.x, head.y, head.z, d.x, d.y, d.z).t));
    else if (mode === 'slayer' && snap) {
        const o = [head.x, head.y, head.z], dd = [d.x, d.y, d.z];
        let t = S.reach(slayerWorld(), o, dd, 40);
        const hit = S.rayPlayers(remotePlayers(), o, dd, t, myId);
        aimT = Math.max(3, Math.min(40, hit ? hit.t : t));
    } else aimT = 20;
}
let worldCache = null, worldSeed = -1;
function slayerWorld() { const seed = isHost ? match.seed : snap.seed; if (worldSeed !== seed) { worldCache = isHost ? match.world : C.generate(seed, 'arena'); worldSeed = seed; } return worldCache; }

function updateLasers() {
    for (const side of ['left', 'right']) {
        const h = hands[side], show = view === 'xr' && ((mode === 'solo' && game?.phase === 'play') || (mode === 'slayer' && snap?.phase === 'play'));
        h.laser.visible = h.dot.visible = show;
        if (!show) continue;
        const a = aimOf(side);
        let t = LASER_MAX;
        if (mode === 'solo') t = Math.min(t, C.rayHit(game, a.o.x, a.o.y, a.o.z, a.d.x, a.d.y, a.d.z, LASER_MAX).t);
        else t = Math.min(t, S.reach(slayerWorld(), [a.o.x, a.o.y, a.o.z], [a.d.x, a.d.y, a.d.z], LASER_MAX));
        _t.copy(a.o).addScaledVector(a.d, t);
        h.laser.position.copy(a.o).lerp(_t, .5); h.laser.lookAt(_t); h.laser.scale.set(1, 1, t);
        h.dot.position.copy(_t);
    }
}

function haptic(side, strength, ms) {
    if (!xrSession) return;
    for (const s of xrSession.inputSources) {
        if (s.handedness !== side) continue;
        try {
            const gp = s.gamepad;
            if (gp?.hapticActuators?.[0]?.pulse) gp.hapticActuators[0].pulse(strength, ms);
            else gp?.vibrationActuator?.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength });
        } catch (_) {}
    }
}
function muzzle(side) {
    const h = hands[side];
    h.flashT = .05; h.pistol.userData.flash.visible = true; h.kick = 1;
    // a phone has no controller to buzz, so it uses its own motor (Android; iOS Safari has no vibrate)
    if (view === 'desktop' && matchMedia('(pointer:coarse)').matches && navigator.vibrate) { try { navigator.vibrate(14); } catch (_) {} }
}
// Recoil: the pistol's body snaps back and the barrel flicks up, then eases home. On a screen it is a
// big kick (you are looking at a gun in front of the camera); in a headset your own hand holds the gun,
// so it is only a hint. Nothing here touches the aim, which reads the pistol group.
const KICK = { screen: { back: .045, up: .16 }, xr: { back: .014, up: .05 } };
function recoil(dt) {
    const still = typeof REDUCED !== 'undefined' && REDUCED;
    const k = (view === 'xr' || vrFake) ? KICK.xr : KICK.screen;
    for (const side of ['left', 'right']) {
        const h = hands[side];
        h.kick = still ? 0 : h.kick * Math.exp(-dt * 13);
        if (h.kick < .002) h.kick = 0;
        h.body.position.z = h.kick * k.back;
        h.body.rotation.x = h.kick * k.up;
    }
}
function hurtFlash(amount = .55) { hurtAmt = Math.max(hurtAmt, amount); sfx.hurt(); haptic('left', .8, 120); haptic('right', .8, 120); }

// ── the campaign ─────────────────────────────────────────────────────────────
function newSolo() {
    mode = 'solo'; match = null; snap = null;
    const seed = Number(params.get('seed')) || (Math.random() * 1e9 | 0);
    game = C.newGame(seed);
    const lvl = Math.min(3, Math.max(1, Number(params.get('level')) || 1));
    if (lvl > 1) C.startLevel(game, lvl);
    loadLevel();
}

const GOAL = { 1: 'Find the Ember Key', 2: 'Find the Ember Key', 3: 'Defeat the Furnace King' };
function soloEvents() {
    for (const ev of game.events) {
        switch (ev.type) {
            case 'shot': tracers.fire(ev.from, ev.to); sfx.shot(); muzzle(ev.hand); haptic(ev.hand, .35, 30); if (ev.kind === 'wall') sparks.burst(ev.to[0], ev.to[1], ev.to[2], 0xffb060, 4, 1.4); break;
            case 'hit': sparks.burst(ev.e.x, ev.e.def.hit[0].y + .4, ev.e.z, ev.head ? 0xffe070 : 0xff5a2a, ev.head ? 10 : 6, 2); (ev.head ? sfx.head : sfx.hit)(V(ev.e.x, 1.2, ev.e.z)); break;
            case 'kill': sparks.burst(ev.e.x, 1, ev.e.z, 0xff6a20, 26, 3.4); sfx.kill(V(ev.e.x, 1, ev.e.z)); haptic('left', .6, 60); haptic('right', .6, 60); break;
            case 'wake': sfx.wake(V(ev.e.x, 1.2, ev.e.z)); break;
            case 'roar': case 'summon': sfx.roar(V(ev.e.x, 1.5, ev.e.z)); break;
            case 'spit': sfx.spit(V(ev.e.x, 1.2, ev.e.z)); break;
            case 'bite': sfx.bite(V(ev.e.x, 1, ev.e.z)); break;
            case 'splat': sparks.burst(ev.x, ev.y, ev.z, 0xff7a2a, 8, 2); sfx.splat(V(ev.x, ev.y, ev.z)); break;
            case 'hurt': hurtFlash(); break;
            case 'pickup': sfx.pickup(); toast(ev.what === 'health' ? '+30 health' : ev.what === 'ember' ? 'EMBER ROUNDS · double damage' : 'EMBER KEY FOUND · run for the portal', 2.6); if (ev.what === 'key') sfx.key(); break;
            case 'ambush': sfx.siren(); toast('They are coming!', 2.4); break;
            case 'begin': toast(game.world.cfg.name + ' · ' + GOAL[game.level], 3.5); break;
            case 'dead': sfx.dead(); break;
            case 'clear': sfx.clear(); break;
        }
    }
    game.events.length = 0;
}

function updateSolo(dt, time, inp) {
    const p = game.player, w = game.world;
    updateHead();
    p.x = head.x; p.z = head.z; p.y = head.y;
    if (game.phase !== lastPhase) { lastPhase = game.phase; stateT = 0; } else stateT += dt;

    if (auto()) {
        if (game.phase === 'ready' && stateT > 1.2) C.begin(game);
        else if (game.phase === 'dead' && stateT > 2.5) { C.retry(game); loadLevel(); }
        else if (game.phase === 'cleared' && stateT > 2.5) { C.nextLevel(game); if (game.phase === 'won') {} else loadLevel(); }
        else if (game.phase === 'won' && stateT > 4) { newSolo(); }
    } else if (inp.tap) {
        if (game.phase === 'ready') C.begin(game);
        else if (game.phase === 'dead' && stateT > 1.2) { C.retry(game); loadLevel(); }
        else if (game.phase === 'won' && stateT > 1.2) newSolo();
    }
    if (!auto() && game.phase === 'cleared' && stateT > 3.5) { C.nextLevel(game); if (game.phase !== 'won') loadLevel(); }

    if (game.phase === 'play') {
        let fireL = inp.fireL, fireR = inp.fireR;
        if (auto()) {
            const plan = C.pilot(game, brain, dt, { acc: .55, react: .3 });
            walkRig(w, plan.mx * SPEED * dt, plan.mz * SPEED * dt);
            demoAim = plan.aim;
            const want = plan.aim ? Math.atan2(-(plan.aim.x - head.x), -(plan.aim.z - head.z)) : (plan.mx || plan.mz ? Math.atan2(-plan.mx, -plan.mz) : dolly.rotation.y);
            let dy = want - dolly.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
            dolly.rotation.y += dy * Math.min(1, dt * 7);
            const wantPitch = plan.aim ? Math.atan2(plan.aim.y - head.y, Math.hypot(plan.aim.x - head.x, plan.aim.z - head.z)) : 0;
            camera.rotation.x += (wantPitch - camera.rotation.x) * Math.min(1, dt * 7);
            fireL = fireR = !!plan.aim;
        } else stickWalk(w, inp, dt);
        updateHead();
        p.x = head.x; p.z = head.z; p.y = head.y;
        for (const [side, on] of [['left', fireL], ['right', fireR]]) {
            if (!on) continue;
            const a = aimOf(side);
            C.fire(game, side, a.o.x, a.o.y, a.o.z, a.d.x, a.d.y, a.d.z);
        }
        C.step(game, dt);
    }
    soloEvents();

    // pictures
    const live = new Set();
    for (const e of game.enemies) {
        live.add(e.id);
        let c = creatures.get(e.id);
        if (!c) { c = makeCreature(e.type); scene.add(c.root); creatures.set(e.id, c); }
        animateCreature(c, e, time, dt);
        c.root.visible = (e.x - head.x) ** 2 + (e.z - head.z) ** 2 < 900;
    }
    for (const [id, c] of creatures) if (!live.has(id)) { scene.remove(c.root); creatures.delete(id); }
    const liveBalls = new Set();
    for (const b of game.balls) {
        liveBalls.add(b.id);
        let m = balls.get(b.id);
        if (!m) { m = makeFireball(); scene.add(m); balls.set(b.id, m); }
        m.position.set(b.x, b.y, b.z);
    }
    for (const [id, m] of balls) if (!liveBalls.has(id)) { scene.remove(m); balls.delete(id); }
    for (const k of game.pickups) {
        const m = pickupMeshes.get(k.id);
        if (!m) { const n = makePickup(k.type); n.position.set(k.x, 0, k.z); scene.add(n); pickupMeshes.set(k.id, n); continue; }
        m.visible = !k.taken;
        m.userData.inner.rotation.y = time * 1.6; m.userData.inner.position.y = .7 + Math.sin(time * 2 + k.id) * .08;
    }
    if (portal) { portal.userData.setOpen(!!p.key); portal.rotation.y = time * .5; if (w.cfg.boss) portal.visible = false; }

    // words
    const phaseBoard = {
        ready: () => showBoard(game.level === 1 ? 'CINDERHALL' : 'LEVEL ' + game.level, [w.cfg.name, GOAL[game.level], view === 'xr' ? 'Pull a trigger to begin' : 'Click to begin']),
        dead: () => showBoard('YOU FELL', ['Score ' + game.score, stateT > 1.2 ? (view === 'xr' ? 'Pull a trigger to try again' : 'Click to try again') : '']),
        cleared: () => showBoard(game.world.cfg.boss ? 'THE KING IS DOWN' : 'HALL CLEARED', ['Score ' + game.score, game.stats.kills + ' creatures put down']),
        won: () => showBoard('YOU WON', ['Final score ' + game.score, bestScore(game.score) ? 'A new best!' : 'Best ' + best(), view === 'xr' ? 'Pull a trigger to play again' : 'Click to play again'])
    }[game.phase];
    if (view === 'preview') hideBoard(); else if (phaseBoard) phaseBoard(); else if (toastT > 0) showBoard(toastText); else hideBoard();
    setHud('Level ' + game.level, p.hp, p.key ? 'Reach the portal' : GOAL[game.level] + (p.boost > 0 ? ' · ⚡ x2' : ''), game.score);
    wristT -= dt;
    if (wristT <= 0) { wristT = .2; drawWrist(p.hp, 'Lv ' + game.level + (p.key ? ' · 🔑' : ''), 'Score ' + game.score); }
    if (game.phase === 'dead' || p.hp < 30) hurtAmt = Math.max(hurtAmt, .25);
}
function best() { try { return Number(localStorage.getItem('cinderhall-best')) || 0; } catch (_) { return 0; } }
function bestScore(score) { if (score > best()) { try { localStorage.setItem('cinderhall-best', String(score)); } catch (_) {} return true; } return false; }

// ── Slayer: the room ─────────────────────────────────────────────────────────
function myName() { return ($('name').value || (typeof savedName === 'function' ? savedName() : '') || 'Slayer').trim().slice(0, 16) || 'Slayer'; }
function notice(msg) { $('notice').textContent = msg || ''; }

function makeRoom() {
    if (room) return room;
    room = RetroRooms.connect('CINDERHALL-', {
        limit: S.MAX_PLAYERS, holdMs: 20000,
        accepting: () => true,
        notice,
        onRoster: reconcile,
        onInput: (id, msg, captain) => hostInput(id, msg, captain),
        onView: v => clientView(v),
        onFrame() {}
    });
    return room;
}

function reconcile() {
    stopPreview();
    if (!room || (room.mode !== 'host' && room.mode !== 'tv')) { renderLobby(); return; }
    if (!match) {
        match = S.newMatch(Math.floor(Math.random() * 1e9) + 1); isHost = true; isTV = room.mode === 'tv'; myId = isTV ? null : room.selfId; mode = 'slayer'; game = null; seenSeq = 0; pubSeq = 0;
    }
    const ids = new Set();
    for (const r of room.roster()) { ids.add(r.id); S.addPlayer(match, r.id, r.name); }
    for (const p of S.humans(match)) if (!ids.has(p.id)) S.removePlayer(match, p.id);
    renderLobby();
}

function hostInput(id, msg, captain) {
    if (!match) return;
    if (msg.type === 'pose') S.setPose(match, id, msg);
    else if (msg.type === 'shot') S.claim(match, id, msg);
    else if (msg.type === 'start' && captain) S.start(match);
    else if (msg.type === 'bots' && captain && match.phase === 'lobby') S.setBots(match, Number(msg.n) || 0);
}

function clientView(v) {
    stopPreview();
    if (!v || v.phase === 'menu') { showHome(); return; }
    if (v.game !== 'slayer') return;
    lastView = v; myId = v.self; isHost = false; isTV = room?.mode === 'viewer'; mode = 'slayer';
    if (!snap) { seenSeq = v.seq; }
    snap = v;
    renderLobby();
}

// The room layer has no "leave", so leaving starts the page afresh: that closes our connections.
function leaveRoom() {
    if (typeof forgetRoom === 'function') forgetRoom();
    location.href = location.pathname;
}
function showHome() {
    exitToMenu(true);
    match = null; snap = null; lastView = null; isHost = false; mode = 'menu'; lobbyKey = '';
    clearLevel(); arenaSeed = -1;
    $('lobby').hidden = true; $('home').hidden = false; $('menu').hidden = false; startPreview();
}

let lobbyKey = '';
function renderLobby() {
    const inRoom = room && ['host', 'tv', 'phone', 'viewer'].includes(room.mode);
    if (!inRoom || view !== 'none') { return; }
    const s = isHost && match ? S.view(match, 1e9) : snap;
    if (!s) return;
    $('home').hidden = true; $('lobby').hidden = false; $('menu').hidden = false;
    $('lobby').classList.toggle('tv', isTV);
    const mayStart = isHost || (snap && snap.captain === myId && myId);
    $('room-code').textContent = room.code || '';
    const key = JSON.stringify([s.players.map(p => [p.id, p.name, p.color, p.bot]), s.phase, s.bots, isHost, isTV, !!mayStart]);
    if (key === lobbyKey) return;
    lobbyKey = key;
    $('roster').innerHTML = s.players.map(p => `<li><i style="background:${S.COLORS[p.color]}"></i>${p.name.replace(/[<>&]/g, '')}${p.bot ? ' <small>bot</small>' : ''}${p.id === myId ? ' <small>you</small>' : ''}</li>`).join('');
    $('host-only').hidden = !mayStart;
    $('guest-only').hidden = !!mayStart || isTV;
    $('lobby-enter').hidden = isTV; $('enter-hint').hidden = isTV;
    $('lobby-status').textContent = s.phase === 'lobby' ? (s.players.length < 2 ? 'Scan the code to join: you need one more, or a bot.' : (isTV ? 'The first player to join starts the match.' : 'Ready when you are.')) : 'A match is running.';
    document.querySelectorAll('#bots button').forEach(b => b.classList.toggle('on', Number(b.dataset.n) === s.bots));
    if (isHost || isTV) room.qr($('qr'));
}

// ── Slayer: the match, every frame ───────────────────────────────────────────
function poseOfMe() {
    const handPose = side => {
        if (view !== 'xr') return null;
        const o = hands[side].pistol; o.updateWorldMatrix(true, false);
        const p = new THREE.Vector3(), q = new THREE.Quaternion(); o.getWorldPosition(p); o.getWorldQuaternion(q);
        return [p.x, p.y, p.z, q.x, q.y, q.z, q.w];
    };
    return { head: [head.x, head.y, head.z], hq: [headQ.x, headQ.y, headQ.z, headQ.w], l: handPose('left'), r: handPose('right') };
}

function updateSlayer(dt, time, inp) {
    if (isHost && match) {
        S.step(match, dt);
        reconT += dt;
        if (reconT > 1) { reconT = 0; room.prune(); reconcile(); }
        snap = S.view(match, 1e9); snap.captain = room.captain();
    }
    if (!snap) return;
    const me = snap.players.find(p => p.id === myId), world = slayerWorld();
    const events = isHost ? match.events.filter(e => e.seq > seenSeq) : (lastView?.events || []).filter(e => e.seq > seenSeq);

    const playing = view === 'desktop' || view === 'xr';
    if (playing) { updateHead(); computeAim(); }
    if (playing && me) {
        if (me.spawns !== lastSpawns) { lastSpawns = me.spawns; placeRig(me.spawn.x, me.spawn.z, me.spawn.yaw); updateHead(); }
        const mayMove = me.alive && (snap.phase === 'lobby' || snap.phase === 'play');
        if (mayMove) stickWalk(world, inp, dt);
        updateHead();
        for (const k of ['left', 'right']) localCd[k] -= dt;
        if (me.alive && snap.phase === 'play') {
            for (const [side, on] of [['left', inp.fireL], ['right', inp.fireR]]) {
                if (!on || localCd[side] > 0) continue;
                localCd[side] = C.FIRE_CD;
                const a = aimOf(side), o = [a.o.x, a.o.y, a.o.z], d = [a.d.x, a.d.y, a.d.z];
                const wall = S.reach(world, o, d, C.RANGE), hit = S.rayPlayers(remotePlayers(), o, d, wall, myId);
                const t = hit ? hit.t : wall, to = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
                tracers.fire(o, to, new THREE.Color(S.COLORS[me.color]).getHex()); sfx.shot(); muzzle(side); haptic(side, .35, 30);
                if (hit) { sparks.burst(to[0], to[1], to[2], hit.head ? 0xffe070 : 0xff5a2a, 8, 2); (hit.head ? sfx.head : sfx.hit)(V(to[0], to[1], to[2])); }
                else sparks.burst(to[0], to[1], to[2], 0xffb060, 3, 1.2);
                const claim = { type: 'shot', hand: side, o, to, hit: hit ? { id: hit.id, head: hit.head } : null };
                if (isHost) S.claim(match, myId, claim); else room.send(claim);
            }
        }
        const pose = poseOfMe();
        if (isHost) S.setPose(match, myId, pose);
        else { poseT -= dt; if (poseT <= 0) { poseT = PUBLISH_MS / 1000; room.send({ type: 'pose', ...pose }); } }
        if (inp.tap && snap.phase === 'lobby' && (isHost || snap.captain === myId)) {
            if (isHost) { if (!S.start(match)) toast('Add a bot, or wait for a friend', 2.4); } else room.send({ type: 'start' });
        }
    }

    // other people
    const seen = new Set();
    for (const p of snap.players) {
        if (p.id === myId) continue;
        seen.add(p.id);
        let a = avatars.get(p.id);
        if (!a) { a = makeAvatar(S.COLORS[p.color], p.name); scene.add(a.root); avatars.set(p.id, a); }
        a.set({ h: p.h, q: p.q, l: p.l, r: p.r });
        a.root.visible = p.alive && !!hall;
        a.tick(dt);
        a.torsoFlash = p.inv > 0;
    }
    for (const [id, a] of avatars) if (!seen.has(id)) { scene.remove(a.root); a.dispose(); avatars.delete(id); }
    for (const k of snap.pickups) {
        let m = pickupMeshes.get('s' + k.id);
        if (!m) { m = makePickup(k.type); m.position.set(k.x, 0, k.z); scene.add(m); pickupMeshes.set('s' + k.id, m); }
        m.visible = k.up; m.userData.inner.rotation.y = time * 1.6; m.userData.inner.position.y = .7 + Math.sin(time * 2 + k.id) * .08;
    }

    for (const ev of events) { seenSeq = Math.max(seenSeq, ev.seq); slayerEvent(ev, me); if (isTV && ev.type === 'kill') dir.next = ev.killer; }
    if (isTV) {
        if (snap.phase !== 'lobby' && view === 'none') startTV();
        else if (snap.phase === 'lobby' && view === 'tv') { exitToMenu(); }
        if (view === 'tv') { director(dt); tvHud(); }
    }
    if (me) {
        if (me.hp < prevMyHp && playing) hurtAmt = Math.max(hurtAmt, .5);
        prevMyHp = me.hp;
    }

    // words
    const clock = Math.floor(snap.timeLeft / 60) + ':' + String(snap.timeLeft % 60).padStart(2, '0');
    const top = [...snap.players].sort((a, b) => b.score - a.score);
    if (playing && !isTV) {
        if (snap.phase === 'lobby') showBoard('SLAYER', ['Room ' + (room?.code || ''), snap.players.length + ' here · first to ' + snap.limit, (isHost || snap.captain === myId) ? (view === 'xr' ? 'Pull a trigger to START' : 'Press Enter to START') : 'Waiting for the captain…']);
        else if (snap.phase === 'countdown') showBoard(String(Math.max(1, snap.count)), ['Get ready']);
        else if (snap.phase === 'over') showBoard(snap.winners.length ? (snap.winners.includes(myId) ? 'YOU WIN' : 'GAME OVER') : 'NO WINNER', top.slice(0, 5).map((p, i) => `${i + 1}. ${p.name}  ${p.score}`));
        else if (me && !me.alive) showBoard('SLAIN', [lastKiller ? 'by ' + lastKiller : '', 'Back in a moment…']);
        else if (toastT > 0) showBoard(toastText); else hideBoard();
    }
    const mine = me || { hp: 100, score: 0 };
    if (!isTV) setHud('Slayer · ' + clock, mine.hp, feed[0] ? feed[0].text : 'First to ' + snap.limit, mine.score + ' / ' + snap.limit);
    wristT -= dt;
    if (wristT <= 0) { wristT = .25; drawWrist(mine.hp, mine.score + ' / ' + snap.limit + ' · ' + clock, feed[0] ? feed[0].text : ''); }
    if (isHost && match) { pubT -= dt; if (pubT <= 0) { pubT = PUBLISH_MS / 1000; const v = S.view(match, pubSeq); v.captain = room.captain(); room.publish(v); pubSeq = match.seq; } }
}

function slayerEvent(ev, me) {
    const av = id => avatars.get(id);
    const at = id => { const a = av(id); return a ? V(a.shown.h[0], a.shown.h[1] - .3, a.shown.h[2]) : null; };
    const name = id => snap.players.find(p => p.id === id)?.name || '?';
    switch (ev.type) {
        case 'shot': if (ev.id !== myId) { const col = snap.players.find(p => p.id === ev.id)?.color ?? 0; tracers.fire(ev.o, ev.to, new THREE.Color(S.COLORS[col]).getHex()); sfx.shot(V(...ev.o)); av(ev.id)?.muzzle(ev.hand); } break;
        case 'hit': {
            if (ev.id === myId) { hurtFlash(.5); } else { const p = at(ev.id); if (p) { sparks.burst(p.x, p.y, p.z, ev.head ? 0xffe070 : 0xff4a2a, 8, 2); sfx.hit(p); } const a = av(ev.id); if (a) a.hurt = .12; }
            if (ev.by === myId) { (ev.head ? sfx.head : sfx.hit)(); haptic('right', .5, 40); haptic('left', .5, 40); }
            break;
        }
        case 'kill': {
            say(`${ev.kn} ➜ ${ev.vn}${ev.head ? ' 🎯' : ''}`);
            const p = at(ev.victim); if (p) { sparks.burst(p.x, p.y, p.z, 0xff6a20, 26, 3.4); sfx.kill(p); }
            if (ev.victim === myId) { lastKiller = ev.kn; sfx.dead(); }
            if (ev.killer === myId) toast('You put down ' + ev.vn, 1.8);
            break;
        }
        case 'pickup': if (ev.id === myId) { sfx.pickup(); toast(ev.what === 'health' ? '+40 health' : 'EMBER ROUNDS · double damage', 2.2); } break;
        case 'phase': if (ev.phase === 'countdown') sfx.tick(); else if (ev.phase === 'play') { sfx.go(); toast('GO!', 1.2); } else if (ev.phase === 'over') sfx.clear(); break;
        case 'join': say(ev.name + ' joined'); break;
        case 'leave': say(ev.name + ' left'); break;
    }
}

// ── the big screen: an auto-director and a scoreboard ───────────────────────
const dir = { target: null, t: 0, next: null, pos: new THREE.Vector3(), look: new THREE.Vector3(), ready: false };
function director(dt) {
    const alive = snap.players.filter(p => p.alive);
    dir.t -= dt;
    if (dir.next && alive.some(p => p.id === dir.next)) { dir.target = dir.next; dir.t = 5; }
    dir.next = null;
    if (!alive.some(p => p.id === dir.target) || dir.t <= 0) {
        const pool = alive.length ? alive : snap.players;
        const others = pool.filter(p => p.id !== dir.target);
        dir.target = (others.length ? others : pool)[Math.random() * (others.length || pool.length) | 0]?.id || null;
        dir.t = 6;
    }
    const a = avatars.get(dir.target);
    if (!a) return;
    const [x, y, z] = a.shown.h;
    const q = new THREE.Quaternion(a.shown.q[0], a.shown.q[1], a.shown.q[2], a.shown.q[3]);
    const yaw = new THREE.Euler().setFromQuaternion(q, 'YXZ').y;
    const back = [Math.sin(yaw), 0, Math.cos(yaw)];
    const world = slayerWorld();
    const room = Math.max(.6, S.reach(world, [x, y, z], back, 3.4) - .35);       // don't put the camera in a wall
    const want = V(x + back[0] * room, Math.min(2.7, y + .9 + room * .12), z + back[2] * room);
    if (!dir.ready) { dir.pos.copy(want); dir.ready = true; }
    dir.pos.lerp(want, Math.min(1, dt * 3));
    dir.look.set(x, y - .15, z);
    const d = V(dir.look.x - dir.pos.x, dir.look.y - dir.pos.y, dir.look.z - dir.pos.z);
    dolly.position.set(dir.pos.x, 0, dir.pos.z); dolly.rotation.y = Math.atan2(-d.x, -d.z);
    camera.position.set(0, dir.pos.y, 0); camera.rotation.x = Math.atan2(d.y, Math.hypot(d.x, d.z));
}
let tvKey = '';
function tvHud() {
    const s = snap, mm = Math.floor(s.timeLeft / 60) + ':' + String(s.timeLeft % 60).padStart(2, '0');
    $('tv-clock').textContent = s.phase === 'over' ? 'FINAL' : mm;
    const top = [...s.players].sort((a, b) => b.score - a.score || a.deaths - b.deaths);
    const key = JSON.stringify([top.map(p => [p.id, p.score, p.alive]), feed.map(f => f.text), s.phase, s.count, s.winners, dir.target]);
    if (key === tvKey) return;
    tvKey = key;
    $('tv-board').innerHTML = top.map(p => `<li class="${p.alive ? '' : 'dead'}" style="--c:${S.COLORS[p.color]}">${p.name.replace(/[<>&]/g, '')}${p.bot ? ' 🤖' : ''}<b>${p.score}</b></li>`).join('');
    $('tv-feed').innerHTML = feed.map(f => `<span>${f.text.replace(/[<>&]/g, '')}</span>`).join('');
    const b = $('tv-banner');
    if (s.phase === 'countdown') { b.hidden = false; b.innerHTML = String(Math.max(1, s.count)) + '<small>Get ready</small>'; }
    else if (s.phase === 'over') {
        b.hidden = false;
        const names = s.winners.map(id => s.players.find(p => p.id === id)?.name).filter(Boolean).join(' & ');
        b.innerHTML = (names ? names + ' wins!' : 'No winner') + `<small>First to ${s.limit}</small>`;
    } else b.hidden = true;
    const t = s.players.find(p => p.id === dir.target);
    $('tv-follow').textContent = t ? 'Following ' + t.name : '';
}
function startTV() {
    stopPreview();
    view = 'tv';
    $('menu').hidden = true; $('hud').hidden = true; $('touch').hidden = true; $('tvhud').hidden = false; $('menu-btn').hidden = true;
    deskHand.left.visible = deskHand.right.visible = false;
    camera.rotation.set(0, 0, 0);
    const s = isHost && match ? match.seed : snap?.seed;
    if (s != null) ensureArena(s);
    dir.ready = false; dir.target = null; tvKey = '';
}

// ── the loop ─────────────────────────────────────────────────────────────────
let last = performance.now(), clockT = 0;
function loop() {
    const now = performance.now(), dt = Math.min(.1, (now - last) / 1000);
    last = now;
    tick(dt);
}
function tick(dt) {
    clockT += dt;
    if (mode === 'slayer' && isHost && view === 'none') updateSlayer(dt, clockT, { moveX: 0, moveZ: 0 });
    if (view === 'none') return;
    if (view === 'preview' && (document.hidden || !marquee.getClientRects().length)) return;
    if (placing && view !== 'tv') applyPlacing();
    if (vrFake) fakeHands(clockT);
    updateHead();
    const inp = readInput(dt);
    if (mode === 'solo' && game) updateSolo(dt, clockT, inp);
    else if (mode === 'slayer') updateSlayer(dt, clockT, inp);

    // effects, light and the camera's own furniture
    updateHead(); listen();
    sparks.update(dt); tracers.update(dt);
    recoil(dt);
    for (const side of ['left', 'right']) { const h = hands[side]; if (h.flashT > 0) { h.flashT -= dt; if (h.flashT <= 0) h.pistol.userData.flash.visible = false; } }
    updateLasers();
    toastT = Math.max(0, toastT - dt);
    for (const f of feed) f.t -= dt;
    while (feed.length && feed[feed.length - 1].t <= 0) feed.pop();
    hurtAmt = Math.max(0, hurtAmt - dt * .9);
    hurtSphere.material.opacity = hurtAmt; $('hurt').style.opacity = Math.min(1, hurtAmt * 1.4);
    lantern.position.set(head.x, head.y + .1, head.z);
    if (hall) {
        hall.userData.flicker(clockT);
        const ts = (mode === 'solo' ? game?.world : mode === 'slayer' ? slayerWorld() : null)?.torches || [];
        const near = ts.map(t => ({ t, d: (t.x - head.x) ** 2 + (t.z - head.z) ** 2 })).sort((a, b) => a.d - b.d).slice(0, 3);
        torchLights.forEach((l, i) => { const n = near[i]; if (!n) { l.intensity = 0; return; } l.position.set(n.t.x + n.t.nx * .4, 1.9, n.t.z + n.t.nz * .4); l.intensity = 10 + Math.sin(clockT * 11 + i * 3) * 2; });
    }
    // a thump when something is hunting you
    thumpT -= dt;
    if (thumpT <= 0 && mode === 'solo' && game?.phase === 'play' && game.enemies.some(e => !e.dead && e.state === 'hunt' && (e.x - head.x) ** 2 + (e.z - head.z) ** 2 < 225)) { thumpT = .55; blip(58, 38, .22, 'sine', .35); }
    // keep the sign in front of you
    if (board.mesh.visible) {
        const f = fwdFlat(), tx = head.x + f.x * 2, tz = head.z + f.z * 2;
        board.mesh.position.lerp(_t.set(tx, head.y - .05, tz), Math.min(1, dt * 4));
        board.mesh.lookAt(head.x, head.y - .05, head.z);
    }
    wrist.mesh.visible = view === 'xr';
    if (vrFake) renderStereo(); else renderer.render(scene, camera);
    if (view === 'preview') marqueeCtx.drawImage(renderer.domElement, 0, 0, marquee.width, marquee.height);
}
renderer.setAnimationLoop(loop);

// ── the menu's live preview: a bot plays the campaign in a small window ────
function startPreview() {
    if (DEMO || previewing || $('home').hidden || $('home').classList.contains('invited')) return;
    previewing = true;
    newSolo();
    view = 'preview';
    renderer.setSize(marquee.width, marquee.height, false);
    camera.aspect = marquee.width / marquee.height; camera.updateProjectionMatrix();
    camera.position.set(0, EYE, 0); camera.rotation.set(0, 0, 0);
    deskHand.left.visible = deskHand.right.visible = true; mountDesktop();
}
function stopPreview() {
    if (!previewing) return;
    previewing = false;
    if (view === 'preview') view = 'none';
    if (mode === 'solo') { game = null; mode = 'menu'; }
    clearLevel(); hideBoard(); toastT = 0; demoAim = null;
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}

// ── a stand-in headset, for people without one ─────────────────────────────
// ?mode=vrpreview draws what a headset would: one picture per eye, side by side, a wide field of
// view, the pistols in two (scripted) hands with their laser sights, the wrist display and the
// floating message board. It is the real game; only the head and hands are scripted, and there
// is no lens distortion.
function startVRPreview() {
    stopPreview();
    newSolo();
    view = 'xr'; vrFake = true; document.body.classList.add('vrpreview');
    $('menu').hidden = true; showHud(false); $('demo-tag').hidden = true; $('menu-btn').hidden = true;
    fakeCtl = [0, 1].map(() => { const g = new THREE.Group(); dolly.add(g); return g; });
    mount('left', fakeCtl[0]); mount('right', fakeCtl[1]); fakeCtl[0].add(wrist.mesh);
    eyeL = new THREE.PerspectiveCamera(100, .9, .05, 80); eyeR = new THREE.PerspectiveCamera(100, .9, .05, 80);
    eyeL.position.x = -.032; eyeR.position.x = .032; camera.add(eyeL, eyeR);
    deskHand.left.visible = deskHand.right.visible = false;
}
// Two hands that behave like hands: relaxed and low until there is something to shoot, then lifted
// to eye level and swung onto it, with each pistol kicking up and settling. Every move is eased,
// and there is no arm swing, because with thumbstick walking a player's hands barely move.
const fake = [0, 1].map(() => ({ raise: 0, kick: 0, q: new THREE.Quaternion(), ready: false, since: -9 }));
let fakeT = null;
const drift = (t, k) => Math.sin(t * 1.3 + k) + Math.sin(t * 2.7 + k * 1.7) * .5 + Math.sin(t * 4.9 + k * 2.3) * .25;      // slow, never repeating
function fakeHands(time) {
    const dt = fakeT == null ? .016 : Math.max(.001, Math.min(.1, time - fakeT)); fakeT = time;
    camera.position.set(Math.sin(time * .6) * .03, 1.62 + Math.sin(time * 1.1) * .012, Math.cos(time * .5) * .025);
    const p = V(0, 0, 0), fwd = V(0, 0, -1).applyQuaternion(headQ); fwd.y = 0; fwd.normalize();
    const right = V(-fwd.z, 0, fwd.x), up = V(0, 1, 0), want = new THREE.Quaternion(), m = new THREE.Matrix4(), ease = x => x * x * (3 - 2 * x);
    fakeCtl.forEach((c, i) => {
        const h = fake[i], s = i ? 1 : -1, side = i ? 'right' : 'left';
        if (demoAim) h.since = time;
        // lift for a moment after the last target, so the hands do not bob up and down between shots
        h.raise += ((time - h.since < .7 ? 1 : 0) - h.raise) * (1 - Math.exp(-dt * 5));
        h.kick = Math.max(h.kick * Math.exp(-dt * 12), hands[side].flashT > 0 ? 1 : 0);
        const r = ease(Math.min(1, Math.max(0, h.raise)));
        // relaxed: low and close, pistol angled down.  ready: up at eye level, arm out
        const tremor = (k, a) => drift(time + i * 7, k) * a;
        c.position.set(s * (.24 - r * .04) + tremor(1, .006), 1.13 + r * .24 + tremor(2, .008), -.42 - r * .13 + h.kick * .05 + tremor(3, .006));
        c.updateWorldMatrix(true, false); c.getWorldPosition(p);
        let t;
        if (demoAim && r > .25) {
            t = V(demoAim.x, demoAim.y, demoAim.z).addScaledVector(right, s * .08 + tremor(4, .03)).addScaledVector(up, (i ? -.06 : .08) + tremor(5, .03));
        } else {                                       // low ready: forward, down and slightly outward
            t = V(0, 0, -3).applyQuaternion(headQ).applyAxisAngle(up, -s * .22 + tremor(6, .04)); t.y -= 1.0 + tremor(7, .08); t.add(head);
        }
        // aim: build the orientation whose -z points at the target, then ease towards it
        m.lookAt(p, t, up);                              // (+z ends up pointing away from the target, so the barrel, -z, points at it)
        want.setFromRotationMatrix(m);
        if (!h.ready) { h.q.copy(want); h.ready = true; }
        h.q.slerp(want, 1 - Math.exp(-dt * (6 + r * 8)));
        c.quaternion.copy(c.parent.getWorldQuaternion(new THREE.Quaternion()).invert()).multiply(h.q);
        c.rotateX(h.kick * .13 + tremor(8, .015));                      // the barrel flicks up with each shot
        c.rotateZ(tremor(9, .05) - s * (1 - r) * .12);                  // a little wrist roll, more when relaxed
    });
}
function renderStereo() {
    const size = renderer.getSize(new THREE.Vector2()), w = size.x, h = size.y;
    renderer.setScissorTest(true);
    [eyeL, eyeR].forEach((cam, i) => {
        cam.aspect = (w / 2) / h; cam.updateProjectionMatrix();
        renderer.setViewport(i * w / 2, 0, w / 2, h); renderer.setScissor(i * w / 2, 0, w / 2, h);
        renderer.render(scene, cam);
    });
    renderer.setScissorTest(false); renderer.setViewport(0, 0, w, h);
}

// ── entering and leaving ────────────────────────────────────────────────────
function showHud(on) { $('hud').hidden = !on; $('touch').hidden = !(on && matchMedia('(pointer:coarse)').matches); }
function startDesktop() {
    view = 'desktop';
    $('menu').hidden = true; showHud(true); $('tip').hidden = DEMO || matchMedia('(pointer:coarse)').matches;
    // Android can hold the phone sideways for us, but only from fullscreen and only after a tap (this
    // runs from the Play button). iOS ignores both. Failing is fine: the turn hint covers it.
    if (!DEMO && matchMedia('(pointer:coarse)').matches && matchMedia('(orientation: portrait)').matches) {
        try {
            const fs = document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
            Promise.resolve(fs).then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape')).catch(() => {});
        } catch (_) {}
    }
    $('menu-btn').hidden = DEMO;
    $('demo-tag').hidden = !DEMO;
    camera.position.set(0, EYE, 0); camera.rotation.set(0, 0, 0);
    mountDesktop();
    if (mode === 'slayer') { updateHead(); lastSpawns = -1; }
}
async function startXR() {
    if (!navigator.xr) { $('vr-status').textContent = 'This browser has no WebXR.'; return; }
    try {
        const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] });
        xrSession = session; view = 'xr';
        session.addEventListener('end', () => { xrSession = null; mountDesktop(); camera.position.set(0, EYE, 0); camera.rotation.set(0, 0, 0); camera.quaternion.identity(); wrist.mesh.parent?.remove(wrist.mesh); exitToMenu(); });
        await renderer.xr.setSession(session);
        $('menu').hidden = true; showHud(false);
        for (const i of [0, 1]) {
            const c = renderer.xr.getController(i);
            if (!c.userData.wired) {
                c.userData.wired = true; dolly.add(c);
                c.addEventListener('connected', e => { const side = e.data.handedness; if (side === 'left' || side === 'right') { mount(side, c); if (side === 'left') c.add(wrist.mesh); } });
            }
        }
        camera.add(hurtSphere);
        if (mode === 'solo') { placeRig(game.world.start.x, game.world.start.z, dolly.rotation.y); } else lastSpawns = -1;
    } catch (err) {
        view = 'none'; xrSession = null;
        $('menu').hidden = false;
        $('vr-status').textContent = 'Could not start VR: ' + (err && err.message ? err.message : err);
    }
}
function exitToMenu(silent) {
    if (xrSession) { try { xrSession.end(); } catch (_) {} xrSession = null; }
    if (document.pointerLockElement) try { document.exitPointerLock(); } catch (_) {}
    view = 'none'; showHud(false); hideBoard(); $('demo-tag').hidden = true; $('tvhud').hidden = true; $('menu-btn').hidden = DEMO;
    deskHand.left.visible = deskHand.right.visible = true;
    for (const side of ['left', 'right']) hands[side].laser.visible = hands[side].dot.visible = false;
    $('menu').hidden = false;
    if (!silent) { if (mode === 'slayer' && room) renderLobby(); else { mode = 'menu'; $('home').hidden = false; $('lobby').hidden = true; startPreview(); } }
}

function beginSolo(kind) {
    audioUnlock(); stopPreview();
    if (mode !== 'solo' || !game || game.phase === 'won') newSolo();
    if (kind === 'xr') startXR(); else startDesktop();
}
function beginSlayer(kind) {
    audioUnlock(); stopPreview();
    const s = isHost && match ? match.seed : snap?.seed;
    if (s == null) return;
    ensureArena(s);
    if (kind === 'xr') startXR(); else startDesktop();
}

// ── the menu ────────────────────────────────────────────────────────────────
$('play-desktop').addEventListener('click', () => beginSolo('desktop'));
$('enter-vr').addEventListener('click', () => beginSolo('xr'));
$('host-btn').addEventListener('click', () => { makeRoom().hostAndPlay(myName()); });
$('tv-btn').addEventListener('click', () => { makeRoom().host(); });
$('join-btn').addEventListener('click', () => { makeRoom().join($('join-code').value, myName()); });
$('join-code').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4); });
$('lobby-desktop').addEventListener('click', () => beginSlayer('desktop'));
$('lobby-vr').addEventListener('click', () => beginSlayer('xr'));
$('start-btn').addEventListener('click', () => {
    if (!isTV && view === 'none') beginSlayer('desktop');          // starting from here puts you in the arena too
    if (isHost && match) { if (!S.start(match)) $('lobby-status').textContent = 'You need one more: a friend, or a bot.'; } else room?.send({ type: 'start' }); });
$('leave-btn').addEventListener('click', leaveRoom);
document.querySelectorAll('#bots button').forEach(b => b.addEventListener('click', () => { if (isHost && match) { S.setBots(match, Number(b.dataset.n)); lobbyKey = ''; renderLobby(); } else room?.send({ type: 'bots', n: Number(b.dataset.n) }); }));
$('menu-btn').addEventListener('click', () => exitToMenu());
$('copy-link').addEventListener('click', () => {
    const url = location.origin + location.pathname + '?room=' + (room?.code || '');
    if (typeof shareRoomLink === 'function') shareRoomLink(url, 'Join my Cinderhall match — room ' + room?.code, $('copy-link')); else if (typeof copyRoomLink === 'function') copyRoomLink(url, $('copy-link'));
});
if (params.get('tv')) { setTimeout(() => makeRoom().join(params.get('tv'), 'TV', 'viewer'), 0); }
if (params.get('room')) { $('join-code').value = params.get('room').toUpperCase().slice(0, 4); $('home').classList.add('invited'); }

(async () => {
    let vr = false;
    try { vr = !!(navigator.xr && await navigator.xr.isSessionSupported('immersive-vr')); } catch (_) {}
    $('enter-vr').disabled = !vr; $('lobby-vr').disabled = !vr;
    $('vr-status').textContent = vr ? 'A headset is ready. Press Enter VR.' : 'No VR headset found. You can play with a keyboard and mouse, a game pad, or touch.';
})();

// ── test and demo hooks ─────────────────────────────────────────────────────
window.cinderhall = {
    C, S, THREE,
    get game() { return game; }, get match() { return match; }, get snap() { return snap; }, get view() { return view; }, get mode() { return mode; },
    setPads(p) { testPads = p; },
    get gyro() { return gyro; },
    get xr() { return { presenting: renderer.xr.isPresenting, session: !!xrSession, hands: { left: hands.left.obj !== null && hands.left.obj !== deskHand.left, right: hands.right.obj !== null && hands.right.obj !== deskHand.right } }; },
    endXR() { if (xrSession) xrSession.end(); },
    get director() { return dir; }, get avatars() { return avatars; },
    teleport(x, z, yaw) { placeRig(x, z, yaw); updateHead(); },
    kick(side) { return hands[side].kick; },
    pistol(side) { return hands[side].pistol; },
    hands() { return fakeCtl.flatMap(c => [+c.position.x.toFixed(2), +c.position.y.toFixed(2), +c.position.z.toFixed(2)]); },
    tick(dt) { tick(dt); }, pause() { renderer.setAnimationLoop(null); }, vrPreview() { startVRPreview(); },
    startSolo(kind = 'desktop') { beginSolo(kind); },
    info() {
        updateHead();
        const g = game, me = snap?.players.find(p => p.id === myId);
        return { view, mode, phase: g ? g.phase : snap?.phase, level: g?.level, hp: g ? g.player.hp : me?.hp, score: g ? g.score : me?.score, kills: g?.stats.kills,
            enemies: g ? g.enemies.filter(e => !e.dead).length : 0, avatars: avatars.size, head: [head.x, head.y, head.z], yaw: dolly.rotation.y, pitch: camera.rotation.x,
            calls: renderer.info.render.calls, tris: renderer.info.render.triangles, myId, isHost };
    }
};

if (params.get('mode') === 'vrpreview') {
    startVRPreview();
} else if (DEMO) {
    newSolo();
    startDesktop();
} else {
    const invited = params.get('room') || params.get('tv');
    // a refresh walks back into the room this tab was in; an invite goes straight to joining
    let resumed = false;
    try { if (!invited && typeof RetroRooms !== 'undefined' && typeof savedRoom === 'function' && savedRoom()) { makeRoom(); resumed = !!room.resume?.(); } } catch (_) {}
    if (!invited && !resumed) startPreview();
}
