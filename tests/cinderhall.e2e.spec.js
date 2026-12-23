// Cinderhall in a real browser: no headset, so the VR controllers are faked at the one place the
// game reads them (window.cinderhall.setPads), and the screen controls are the real ones.
// Slayer runs over a real PeerJS room between two pages.
// Run:  npx playwright test tests/cinderhall.e2e.spec.js
const { test, expect } = require('@playwright/test');

const TV = { width: 1280, height: 720 };
const IGNORE = /favicon|net::ERR|Failed to load resource|PeerJS|peerjs|ERR_INTERNET|GPU stall|WebGL|swiftshader/i;
test.describe.configure({ retries: 1 });
test.setTimeout(120_000);

const watch = (page, errors) => {
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !IGNORE.test(m.text())) errors.push('console: ' + m.text()); });
};
const info = page => page.evaluate(() => window.cinderhall.info());
// a fake XR controller, in the shape the WebXR input source has
const pad = (handedness, axes = [0, 0, 0, 0], held = []) => ({ handedness,
    gamepad: { axes, buttons: [0, 1, 2, 3, 4].map(i => ({ pressed: held.includes(i), value: held.includes(i) ? 1 : 0 })) } });

test('the page loads with the shared strip, a menu and no errors', async ({ page }) => {
    const errors = []; watch(page, errors);
    await page.setViewportSize(TV);
    await page.goto('/cinderhall.html', { waitUntil: 'load' });
    await expect(page.locator('h1')).toHaveText('Cinderhall');
    await expect(page.locator('#game-controls')).toBeVisible();
    await expect(page.locator('#play-desktop')).toBeEnabled();
    await expect(page.locator('#enter-vr'), 'no headset here, so no VR button').toBeDisabled();
    await expect(page.locator('#vr-status')).toContainText('No VR headset');
    expect(errors).toEqual([]);
});

test('the demo plays itself: it moves, shoots and puts creatures down', async ({ page }) => {
    const errors = []; watch(page, errors);
    await page.setViewportSize(TV);
    await page.goto('/cinderhall.html?mode=demo&seed=3', { waitUntil: 'load' });
    await expect.poll(async () => (await info(page)).phase, { timeout: 15_000 }).toBe('play');
    await expect.poll(async () => (await info(page)).kills, { timeout: 60_000 }).toBeGreaterThan(0);
    const i = await info(page);
    expect(i.calls, 'the whole hall is a handful of draw calls').toBeLessThan(160);
    await page.screenshot({ path: 'screenshots/cinderhall-demo.png' });
    expect(errors).toEqual([]);
});

test('keyboard and mouse: walk, look, and click to start; left click fires the left pistol', async ({ page }) => {
    const errors = []; watch(page, errors);
    await page.setViewportSize(TV);
    await page.goto('/cinderhall.html?seed=3', { waitUntil: 'load' });
    await page.locator('#play-desktop').click();
    await expect.poll(async () => (await info(page)).view).toBe('desktop');
    expect((await info(page)).phase).toBe('ready');
    await page.mouse.click(640, 360);                                       // click to begin
    await expect.poll(async () => (await info(page)).phase).toBe('play');
    const a = (await info(page)).head;
    await page.keyboard.down('KeyW'); await page.waitForTimeout(700); await page.keyboard.up('KeyW');
    const b = (await info(page)).head;
    expect(Math.hypot(b[0] - a[0], b[2] - a[2]), 'W walks').toBeGreaterThan(.8);
    const head0 = (await info(page)).head, yaw0 = (await info(page)).yaw;
    await page.keyboard.down('ArrowUp'); await page.waitForTimeout(500); await page.keyboard.up('ArrowUp');
    const after = await info(page);
    expect(Math.hypot(after.head[0] - head0[0], after.head[2] - head0[2]), 'the up arrow walks').toBeGreaterThan(.8);
    expect(after.yaw, 'and does not turn').toBeCloseTo(yaw0, 3);
    const shots = () => page.evaluate(() => window.cinderhall.game.stats.shots);
    const before = await shots();
    await page.mouse.down({ button: 'left' }); await page.waitForTimeout(500); await page.mouse.up({ button: 'left' });
    expect(await shots(), 'left click fires').toBeGreaterThan(before);
    const hands = await page.evaluate(() => ({ L: window.cinderhall.game.hands.left.cd, R: window.cinderhall.game.hands.right.cd }));
    expect(hands).toBeTruthy();
    // a trackpad has one button, so keys fire as well
    await page.evaluate(() => { const C = window.cinderhall.C, f = C.fire; window.__fired = []; C.fire = (g, h, ...rest) => { const r = f(g, h, ...rest); if (r) window.__fired.push(h); return r; }; });
    await page.keyboard.down('KeyQ'); await page.waitForTimeout(300); await page.keyboard.up('KeyQ');
    await page.keyboard.down('KeyE'); await page.waitForTimeout(300); await page.keyboard.up('KeyE');
    await page.keyboard.down('Space'); await page.waitForTimeout(300); await page.keyboard.up('Space');
    const fired = await page.evaluate(() => window.__fired);
    expect(fired[0], 'Q fires the left pistol').toBe('left');
    expect(fired.indexOf('right'), 'E fires the right pistol').toBeGreaterThan(0);
    expect(fired.slice(-2).sort(), 'Space fires both').toEqual(['left', 'right']);
    expect(errors).toEqual([]);
});

test('VR controllers: left stick walks, right stick snap-turns, each trigger fires its own pistol', async ({ page }) => {
    const errors = []; watch(page, errors);
    await page.setViewportSize(TV);
    await page.goto('/cinderhall.html?seed=3', { waitUntil: 'load' });
    await page.locator('#play-desktop').click();
    await page.evaluate(() => window.cinderhall.C.begin(window.cinderhall.game));
    await expect.poll(async () => (await info(page)).phase).toBe('play');

    const start = await info(page);
    await page.evaluate(([l, r]) => window.cinderhall.setPads([l, r]), [pad('left', [0, 0, 0, -1]), pad('right')]);   // push the left stick forward
    await page.waitForTimeout(800);
    const moved = await info(page);
    expect(Math.hypot(moved.head[0] - start.head[0], moved.head[2] - start.head[2]), 'the left stick walks').toBeGreaterThan(1);
    expect(moved.yaw).toBeCloseTo(start.yaw, 3);                           // and does not turn

    await page.evaluate(([l, r]) => window.cinderhall.setPads([l, r]), [pad('left'), pad('right', [0, 0, 1, 0])]);       // right stick right
    await page.waitForTimeout(300);
    const turned = await info(page);
    expect(start.yaw - turned.yaw, 'a push turns 30 degrees to the right').toBeCloseTo(Math.PI / 6, 2);
    await page.waitForTimeout(400);
    expect((await info(page)).yaw, 'holding it does not keep turning').toBeCloseTo(turned.yaw, 3);

    const shots = () => page.evaluate(() => window.cinderhall.game.stats.shots);
    let before = await shots();
    await page.evaluate(([l, r]) => window.cinderhall.setPads([l, r]), [pad('left', undefined, [0]), pad('right')]);     // left trigger
    await page.waitForTimeout(500);
    const left = await shots() - before;
    expect(left, 'the left trigger fires').toBeGreaterThan(0);
    before = await shots();
    await page.evaluate(([l, r]) => window.cinderhall.setPads([l, r]), [pad('left'), pad('right', undefined, [0])]);    // right trigger
    await page.waitForTimeout(500);
    expect(await shots() - before, 'and so does the right').toBeGreaterThan(0);
    await page.evaluate(() => window.cinderhall.setPads(null));
    expect(errors).toEqual([]);
});

test('Slayer: two players in a real room, one shoots the other, and bots join in', async ({ browser }) => {
    const errors = [];
    const host = await browser.newPage({ viewport: TV }); watch(host, errors);
    await host.goto('/cinderhall.html', { waitUntil: 'load' });
    await host.locator('#name').fill('Hosty');
    await host.locator('#host-btn').click();
    await expect(host.locator('#lobby')).toBeVisible({ timeout: 30_000 });
    const code = (await host.locator('#room-code').textContent()).trim();
    expect(code).toMatch(/^[A-Z]{4}$/);

    const guest = await browser.newPage({ viewport: TV }); watch(guest, errors);
    await guest.goto('/cinderhall.html?room=' + code, { waitUntil: 'load' });
    await guest.locator('#name').fill('Gus');
    await guest.locator('#join-btn').click();
    await expect(guest.locator('#lobby')).toBeVisible({ timeout: 30_000 });
    await expect(host.locator('#roster li')).toHaveCount(2, { timeout: 20_000 });
    await expect(guest.locator('#roster li')).toHaveCount(2, { timeout: 20_000 });
    await expect(guest.locator('#guest-only'), 'only the host starts').toBeVisible();

    await host.locator('#lobby-desktop').click();
    await guest.locator('#lobby-desktop').click();
    await expect.poll(async () => (await info(host)).view).toBe('desktop');
    await host.locator('#start-btn, body').first().evaluate(() => window.cinderhall.S.start(window.cinderhall.match));
    await expect.poll(async () => (await info(guest)).phase, { timeout: 15_000 }).toBe('countdown');
    await expect.poll(async () => (await info(guest)).phase, { timeout: 15_000 }).toBe('play');
    await expect.poll(async () => (await info(host)).avatars, { timeout: 10_000 }).toBe(1);
    await expect.poll(async () => (await info(guest)).avatars, { timeout: 10_000 }).toBe(1);

    // put them in the open, face to face, and wait out the spawn protection
    const spot = await host.evaluate(() => {
        const ch = window.cinderhall, w = ch.match.world, r = w.rooms[0], T = ch.C.TILE;
        return { x: (r.x + 1) * T, z: (r.z + r.h / 2) * T + 1.5 };
    });
    await host.evaluate(s => window.cinderhall.teleport(s.x, s.z, -Math.PI / 2), spot);                   // facing +x
    await guest.evaluate(s => window.cinderhall.teleport(s.x + 6, s.z, Math.PI / 2), spot);               // facing -x
    await page_wait(host, 3500);
    const gusHp = () => guest.evaluate(() => window.cinderhall.info().hp);
    expect(await gusHp()).toBe(100);
    await host.evaluate(() => window.cinderhall.setPads([{ handedness: 'right', gamepad: { axes: [0, 0, 0, 0], buttons: [{ pressed: true, value: 1 }] } }]));
    await expect.poll(gusHp, { timeout: 15_000, message: 'the guest was hit' }).toBeLessThan(100);
    await host.evaluate(() => window.cinderhall.setPads(null));
    const feed = await host.evaluate(() => window.cinderhall.match.events.filter(e => e.type === 'hit').length);
    expect(feed).toBeGreaterThan(0);

    // bots fill the room (before a match, from the lobby)
    await host.evaluate(() => { const m = window.cinderhall.match; m.phase = 'lobby'; window.cinderhall.S.setBots(m, 2); });
    await expect.poll(async () => (await info(guest)).avatars, { timeout: 10_000 }).toBe(3);
    expect(errors).toEqual([]);
    await host.close(); await guest.close();
});
const page_wait = (page, ms) => page.waitForTimeout(ms);

test('a phone held sideways: floating thumbsticks walk and turn, and the gyro turns the view with the phone', async ({ browser }) => {
    const errors = [];
    const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage(); watch(page, errors);
    await page.addInitScript(() => { window.__buzz = []; navigator.vibrate = ms => { window.__buzz.push(ms); return true; }; });
    await page.goto('/cinderhall.html?seed=3', { waitUntil: 'load' });
    await page.locator('#play-desktop').click();
    await expect(page.locator('#touch')).toBeVisible();
    await page.evaluate(() => window.cinderhall.C.begin(window.cinderhall.game));
    await expect.poll(async () => (await info(page)).phase).toBe('play');
    const touch = (sel, type, x, y) => page.dispatchEvent(sel, type, { pointerId: 7, clientX: x, clientY: y, bubbles: true });

    // the left thumb: a stick appears under it, and pushing it up walks forward
    const a = await info(page);
    await touch('#t-move', 'pointerdown', 120, 300);
    await touch('#t-move', 'pointermove', 120, 250);
    await expect(page.locator('#stick-l'), 'dragging pulls out a stick under the thumb').toBeVisible();
    await page.waitForTimeout(700);
    const b = await info(page);
    expect(Math.hypot(b.head[0] - a.head[0], b.head[2] - a.head[2]), 'pushing the stick up walks').toBeGreaterThan(.8);
    await touch('#t-move', 'pointerup', 120, 250);
    await expect(page.locator('#stick-l')).toBeHidden();

    // the right thumb: held to one side, it keeps turning
    await touch('#t-look', 'pointerdown', 700, 300);
    await touch('#t-look', 'pointermove', 760, 300);
    await page.waitForTimeout(600);
    await touch('#t-look', 'pointerup', 760, 300);
    expect(Math.abs((await info(page)).yaw - b.yaw), 'the right stick turns').toBeGreaterThan(.5);

    // a tap on the left half fires the left pistol, a tap on the right half the right one
    await page.evaluate(() => { const C = window.cinderhall.C, f = C.fire; window.__fired = []; C.fire = (g, h, ...rest) => { const r = f(g, h, ...rest); if (r) window.__fired.push(h); return r; }; });
    await touch('#t-move', 'pointerdown', 200, 200); await touch('#t-move', 'pointerup', 200, 200);
    await page.waitForTimeout(350);
    await touch('#t-look', 'pointerdown', 640, 200); await touch('#t-look', 'pointerup', 640, 200);
    await page.waitForTimeout(350);
    expect(await page.evaluate(() => window.__fired), 'left tap then right tap').toEqual(['left', 'right']);
    expect((await page.evaluate(() => window.__buzz)).length, 'each shot buzzes the phone').toBeGreaterThanOrEqual(2);
    // holding still keeps firing; dragging does not
    await page.evaluate(() => { window.__fired.length = 0; });
    await touch('#t-look', 'pointerdown', 640, 200);
    await page.waitForTimeout(700);
    await touch('#t-look', 'pointerup', 640, 200);
    expect((await page.evaluate(() => window.__fired)).length, 'held still: it keeps firing').toBeGreaterThan(1);
    await page.evaluate(() => { window.__fired.length = 0; });
    await touch('#t-look', 'pointerdown', 640, 200); await touch('#t-look', 'pointermove', 700, 200);
    await page.waitForTimeout(500);
    await touch('#t-look', 'pointerup', 700, 200);
    expect(await page.evaluate(() => window.__fired), 'a drag is a stick, not a shot').toEqual([]);

    // the gyro: the view follows the phone
    await page.evaluate(() => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 90, gamma: 0 })));
    await page.locator('#t-gyro').click();
    await expect(page.locator('#t-gyro')).toContainText('on');
    const c = await info(page);
    await page.evaluate(() => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 60, beta: 90, gamma: 0 })));
    await page.waitForTimeout(300);
    const d = await info(page);
    expect(Math.abs(d.yaw - c.yaw), 'turning the phone 60 degrees turns the view 60 degrees').toBeCloseTo(Math.PI / 3, 1);
    await page.evaluate(() => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 60, beta: 60, gamma: 0 })));   // tilt it back
    await page.waitForTimeout(300);
    expect((await info(page)).pitch, 'tilting the phone looks up or down').not.toBeCloseTo(d.pitch, 1);
    await page.locator('#t-recenter').click();
    expect(errors).toEqual([]);
    await ctx.close();
});

test('big screen: the TV shows the QR and room, the first player to join is captain, and the TV then follows the match', async ({ browser }) => {
    const errors = [];
    const tv = await browser.newPage({ viewport: { width: 1920, height: 1080 } }); watch(tv, errors);
    await tv.goto('/cinderhall.html', { waitUntil: 'load' });
    await tv.locator('#tv-btn').click();
    await expect(tv.locator('#lobby')).toBeVisible({ timeout: 30_000 });
    const code = (await tv.locator('#room-code').textContent()).trim();
    expect(code).toMatch(/^[A-Z]{4}$/);
    await expect(tv.locator('#qr svg'), 'the big screen shows the join QR').toBeVisible();
    await expect(tv.locator('#lobby-enter'), 'the TV does not play').toBeHidden();

    const ann = await browser.newPage({ viewport: { width: 844, height: 390 } }); watch(ann, errors);
    await ann.goto('/cinderhall.html?room=' + code, { waitUntil: 'load' });
    await ann.locator('#name').fill('Ann');
    await ann.locator('#join-btn').click();
    await expect(tv.locator('#roster li')).toHaveCount(1, { timeout: 20_000 });
    await expect(ann.locator('#start-btn'), 'the first player in is the captain').toBeVisible({ timeout: 20_000 });
    const bo = await browser.newPage({ viewport: { width: 844, height: 390 } }); watch(bo, errors);
    await bo.goto('/cinderhall.html?room=' + code, { waitUntil: 'load' });
    await bo.locator('#name').fill('Bo');
    await bo.locator('#join-btn').click();
    await expect(tv.locator('#roster li')).toHaveCount(2, { timeout: 20_000 });
    await expect(bo.locator('#start-btn'), 'only the captain starts').toBeHidden();

    await ann.locator('#bots button[data-n="1"]').click();
    await expect(tv.locator('#roster li')).toHaveCount(3, { timeout: 15_000 });
    await ann.locator('#start-btn').click();
    await expect.poll(async () => (await info(tv)).view, { timeout: 20_000 }).toBe('tv');
    await expect(tv.locator('#tv-board li')).toHaveCount(3);
    await expect.poll(async () => (await info(tv)).avatars, { timeout: 10_000 }).toBe(3);
    await expect.poll(async () => (await info(tv)).phase, { timeout: 15_000 }).toBe('play');
    const a = await info(tv); await tv.waitForTimeout(3000); const b = await info(tv);
    expect(Math.hypot(a.head[0] - b.head[0], a.head[2] - b.head[2]) + Math.abs(a.yaw - b.yaw), 'the camera follows the action').toBeGreaterThan(.01);
    await tv.screenshot({ path: 'screenshots/cinderhall-tv.png' });
    expect(errors).toEqual([]);
    await tv.close(); await ann.close(); await bo.close();
});

test('recoil: a shot kicks that pistol back and up, then it settles; the other pistol stays put', async ({ page }) => {
    const errors = []; watch(page, errors);
    await page.setViewportSize(TV);
    await page.goto('/cinderhall.html?seed=3', { waitUntil: 'load' });
    await page.locator('#play-desktop').click();
    await page.mouse.click(640, 360);
    await expect.poll(async () => (await info(page)).phase).toBe('play');
    // sample both pistols every frame while Q fires the left one once
    await page.evaluate(() => {
        const ch = window.cinderhall; window.__rec = { l: 0, r: 0, bodyZ: 0, aimMoved: false };
        const rest = ch.pistol('left').position.toArray().join();
        const f = () => {
            const R = window.__rec;
            R.l = Math.max(R.l, ch.kick('left')); R.r = Math.max(R.r, ch.kick('right'));
            R.bodyZ = Math.max(R.bodyZ, ch.pistol('left').children[0].position.z);
            if (ch.pistol('left').position.toArray().join() !== rest) R.aimMoved = true;
            requestAnimationFrame(f);
        }; f();
    });
    await page.keyboard.down('KeyQ'); await page.waitForTimeout(60); await page.keyboard.up('KeyQ');
    await page.waitForTimeout(900);
    const r = await page.evaluate(() => ({ ...window.__rec, end: window.cinderhall.kick('left') }));
    expect(r.l, 'the left pistol kicked').toBeGreaterThan(.5);
    expect(r.r, 'the right pistol did not').toBe(0);
    expect(r.bodyZ, 'the gun came back toward the player').toBeGreaterThan(.01);
    expect(r.aimMoved, 'the aim reference never moves for recoil').toBe(false);
    expect(r.end, 'and it settles').toBe(0);
    expect(errors).toEqual([]);
});

test('a phone held upright is asked to turn sideways; "play upright anyway" lets it carry on', async ({ browser }) => {
    const errors = [];
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage(); watch(page, errors);
    await page.goto('/cinderhall.html?seed=3', { waitUntil: 'load' });
    await expect(page.locator('#turn-tip'), 'the menu says so too').toBeVisible();
    await expect(page.locator('#turn-hint'), 'not before play').toBeHidden();
    await page.locator('#play-desktop').click();
    await expect(page.locator('#touch')).toBeVisible();
    const card = page.locator('#turn-hint');
    await expect(card, 'upright and playing: a card covers the controls').toBeVisible();
    await expect(card).toContainText(/sideways/i);
    // Play asked for fullscreen (so an Android phone can lock to landscape); a test cannot resize a fullscreen window
    await page.evaluate(() => document.fullscreenElement && document.exitFullscreen());
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(card, 'sideways: it goes').toBeHidden();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(card, 'upright again: it returns').toBeVisible();
    await card.getByRole('button', { name: /upright anyway/i }).click();
    await expect(card).toBeHidden();
    expect(errors).toEqual([]);
});
