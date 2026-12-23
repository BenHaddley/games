// The Contraption through a real WebXR session (IWER: an emulated Quest 3), checking that
// interacting is forgiving: a rough aim, any button, and one squeeze is one press.
// Run:  npx playwright test tests/contraption-xr.e2e.spec.js
const { test, expect } = require('@playwright/test');

const IGNORE = /favicon|net::ERR|Failed to load resource|PeerJS|peerjs|ERR_INTERNET|GPU stall|WebGL|swiftshader/i;
test.setTimeout(120_000);

test('in a headset: rough aiming presses the right thing, with trigger, grip or A', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await context.addInitScript({ path: require.resolve('iwer/build/iwer.js') });
    await context.addInitScript(() => { const d = new IWER.XRDevice(IWER.metaQuest3); d.installRuntime({ forceInstall: true }); window.xrDevice = d; });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !IGNORE.test(m.text())) errors.push('console: ' + m.text()); });

    await page.goto('/contraption.html?seed=5');
    await expect(page.locator('#solo-vr')).toBeVisible({ timeout: 15_000 });
    await page.locator('#solo-vr').click();
    await expect.poll(() => page.evaluate(() => !!window.contraption.cabin?.presenting), { timeout: 20_000 }).toBe(true);
    await page.waitForTimeout(800);                       // the cabin fits itself to the head

    // point the right controller at a control, deliberately a few degrees off
    const aim = (id, offDegrees) => page.evaluate(([id, off]) => {
        const d = window.xrDevice, at = window.contraption.cabin.worldOf(id), from = [.2, 1.25, -.1];
        d.controllers.right.position.set(...from);
        const v = [at[0] - from[0], at[1] - from[1], at[2] - from[2]], len = Math.hypot(...v), n = v.map(x => x / len);
        const yaw = Math.atan2(-n[0], -n[2]) + off * Math.PI / 180, pitch = Math.asin(n[1]);
        const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cp = Math.cos(pitch / 2), sp = Math.sin(pitch / 2);
        d.controllers.right.quaternion.set(cy * sp, sy * cp, -sy * sp, cy * cp);
    }, [id, offDegrees]);
    const press = async button => {
        await page.waitForTimeout(400);
        await page.evaluate(b => window.xrDevice.controllers.right.updateButtonValue(b, 1), button);
        await page.waitForTimeout(150);
        await page.evaluate(b => window.xrDevice.controllers.right.updateButtonValue(b, 0), button);
    };
    const seq = () => page.evaluate(() => window.contraption.game.seq);

    const buttons = ['trigger', 'squeeze', 'a-button'];
    for (let i = 0; i < 60; i++) {
        const s = await page.evaluate(() => ({ phase: window.contraption.game.phase, move: window.contraption.next() }));
        if (s.phase === 'home') break;
        if (!s.move) { await page.evaluate(() => { window.contraption.game.wait = 0; }); await page.waitForTimeout(400); continue; }
        await aim(s.move, i % 2 ? 2 : -2);
        await expect.poll(() => page.evaluate(() => window.contraption.cabin.targets()), { message: s.move }).toContain(s.move);
        const before = await seq();
        await press(buttons[i % 3]);
        await expect.poll(seq, { message: s.move + ' with ' + buttons[i % 3] }).toBeGreaterThan(before);
    }
    expect(await page.evaluate(() => window.contraption.game.phase)).toBe('home');
    expect(await page.evaluate(() => window.contraption.game.mistakes), 'nothing wrong was ever pressed').toBe(0);
    expect(errors).toEqual([]);
    await context.close();
});
