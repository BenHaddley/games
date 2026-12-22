// Cinderhall through a REAL WebXR session, against Meta's Immersive Web Emulation Runtime (IWER):
// an emulated Quest 3 with two Touch controllers replaces navigator.xr, so the game's own session
// code, controller wiring and per-frame input reading all run, with no headset.
// Run:  npx playwright test tests/cinderhall-xr.e2e.spec.js
const { test, expect } = require('@playwright/test');

const IGNORE = /favicon|net::ERR|Failed to load resource|PeerJS|peerjs|ERR_INTERNET|GPU stall|WebGL|swiftshader/i;
test.setTimeout(120_000);

async function headset(browser) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await context.addInitScript({ path: require.resolve('iwer/build/iwer.js') });
    await context.addInitScript(() => {
        const device = new IWER.XRDevice(IWER.metaQuest3);
        device.installRuntime({ forceInstall: true });
        window.xrDevice = device;
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !IGNORE.test(m.text())) errors.push('console: ' + m.text()); });
    return { context, page, errors };
}
const info = page => page.evaluate(() => window.cinderhall.info());

test('a real WebXR session: it starts, finds both controllers, and plays from the sticks and triggers', async ({ browser }) => {
    const { context, page, errors } = await headset(browser);
    await page.goto('/cinderhall.html?seed=3', { waitUntil: 'load' });

    // the page finds a headset and offers VR
    await expect(page.locator('#enter-vr')).toBeEnabled({ timeout: 15_000 });
    await expect(page.locator('#vr-status')).toContainText('headset is ready');

    await page.locator('#enter-vr').click();
    await expect.poll(async () => (await info(page)).view, { timeout: 20_000 }).toBe('xr');
    expect(await page.evaluate(() => window.cinderhall.xr.presenting), 'three.js is presenting a real session').toBe(true);
    await expect.poll(() => page.evaluate(() => window.cinderhall.xr.hands), { timeout: 10_000, message: 'both pistols ended up on the controllers' })
        .toEqual({ left: true, right: true });
    await expect(page.locator('#menu')).toBeHidden();

    // pull a trigger to begin, as the floating sign says
    await page.evaluate(() => window.xrDevice.controllers.right.updateButtonValue('trigger', 1));
    await expect.poll(async () => (await info(page)).phase, { timeout: 10_000 }).toBe('play');
    await page.evaluate(() => window.xrDevice.controllers.right.updateButtonValue('trigger', 0));

    // the headset: move your head in the room, the game's idea of where you are follows
    const a = await info(page);
    await page.evaluate(() => window.xrDevice.position.set(.5, 1.7, 0));
    await expect.poll(async () => (await info(page)).head[1], { timeout: 5_000 }).toBeCloseTo(1.7, 1);
    await page.evaluate(() => window.xrDevice.position.set(0, 1.6, 0));

    // left stick forward walks
    await page.evaluate(() => window.xrDevice.controllers.left.updateAxes('thumbstick', 0, -1));
    await page.waitForTimeout(900);
    await page.evaluate(() => window.xrDevice.controllers.left.updateAxes('thumbstick', 0, 0));
    const b = await info(page);
    expect(Math.hypot(b.head[0] - a.head[0], b.head[2] - a.head[2]), 'the left stick walks').toBeGreaterThan(1);

    // right stick snap-turns 30 degrees
    const yaw0 = (await info(page)).yaw;
    await page.evaluate(() => window.xrDevice.controllers.right.updateAxes('thumbstick', 1, 0));
    await page.waitForTimeout(300);
    await page.evaluate(() => window.xrDevice.controllers.right.updateAxes('thumbstick', 0, 0));
    expect(yaw0 - (await info(page)).yaw, 'the right stick turns 30 degrees right').toBeCloseTo(Math.PI / 6, 1);

    // each trigger fires its own pistol, along the way that controller points
    await page.evaluate(() => {
        const C = window.cinderhall.C, f = C.fire; window.__shots = [];
        C.fire = (g, hand, ox, oy, oz, dx, dy, dz) => { const r = f(g, hand, ox, oy, oz, dx, dy, dz); if (r) window.__shots.push({ hand, d: [dx, dy, dz] }); return r; };
    });
    // point the right controller straight ahead, the left one turned sideways
    await page.evaluate(() => {
        const d = window.xrDevice, s = Math.SQRT1_2;
        d.controllers.right.position.set(.2, 1.3, -.3); d.controllers.right.quaternion.set(0, 0, 0, 1);              // -z: straight ahead
        d.controllers.left.position.set(-.2, 1.3, -.3); d.controllers.left.quaternion.set(-s / 2 * 0, -s, 0, s);      // turned 90 degrees sideways
    });
    await page.evaluate(() => window.xrDevice.controllers.right.updateButtonValue('trigger', 1));
    await page.waitForTimeout(500);
    await page.evaluate(() => window.xrDevice.controllers.right.updateButtonValue('trigger', 0));
    await page.evaluate(() => window.xrDevice.controllers.left.updateButtonValue('trigger', 1));
    await page.waitForTimeout(500);
    await page.evaluate(() => window.xrDevice.controllers.left.updateButtonValue('trigger', 0));
    const shots = await page.evaluate(() => window.__shots);
    expect(shots.some(s => s.hand === 'right'), 'the right trigger fires the right pistol').toBe(true);
    expect(shots.some(s => s.hand === 'left'), 'the left trigger fires the left pistol').toBe(true);
    const right = shots.find(s => s.hand === 'right').d, left = shots.find(s => s.hand === 'left').d;
    // the world direction a controller points is its -z axis, turned by the rig's own yaw
    const yaw = await page.evaluate(() => window.cinderhall.info().yaw);
    const fwd = [-Math.sin(yaw), -Math.cos(yaw)];
    expect(right[0] * fwd[0] + right[2] * fwd[1], 'the right pistol points where the controller points (straight ahead)').toBeGreaterThan(.95);
    expect(left[0] * fwd[0] + left[2] * fwd[1], 'and the left one, turned 90 degrees, points sideways').toBeLessThan(.3);

    // taking the headset off ends the session and brings the menu back
    await page.evaluate(() => window.cinderhall.endXR());
    await expect(page.locator('#menu')).toBeVisible({ timeout: 10_000 });
    expect(await page.evaluate(() => window.cinderhall.xr.presenting)).toBe(false);
    expect(errors).toEqual([]);
    await context.close();
});
