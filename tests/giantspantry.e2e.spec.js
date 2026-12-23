// Giant's Pantry in real browsers and a real WebXR session (IWER), over a real PeerJS room.
// Run:  npx playwright test tests/giantspantry.e2e.spec.js
const { test, expect } = require('@playwright/test');

const TV = { width: 1280, height: 720 }, PHONE = { width: 390, height: 844 };
const IGNORE = /favicon|net::ERR|Failed to load resource|PeerJS|peerjs|ERR_INTERNET|GPU stall|WebGL|swiftshader/i;
test.describe.configure({ retries: 1 });
test.setTimeout(150_000);

async function open(browser, size, url, errors, headset) {
    const context = await browser.newContext({ viewport: size });
    if (headset) {
        await context.addInitScript({ path: require.resolve('iwer/build/iwer.js') });
        await context.addInitScript(() => { const d = new IWER.XRDevice(IWER.metaQuest3); d.installRuntime({ forceInstall: true }); window.xrDevice = d; });
    }
    const page = await context.newPage();
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !IGNORE.test(m.text())) errors.push('console: ' + m.text()); });
    await page.goto(url);
    return page;
}

test('a room: a giant in a headset, a critter on a phone, and a big screen', async ({ browser }) => {
    const errors = [];
    const tv = await open(browser, TV, '/giantspantry.html', errors);
    await tv.locator('#tv-btn').click();
    await expect(tv.locator('#room-code')).toHaveText(/^[A-Z]{4}$/, { timeout: 30_000 });
    const code = await tv.locator('#room-code').textContent();
    const join = async (name, size, headset) => {
        const p = await open(browser, size, `/giantspantry.html?room=${code}`, errors, headset);
        await p.locator('#name').fill(name); await p.locator('#join-btn').click();
        await expect(p.locator('#lobby')).toBeVisible({ timeout: 30_000 });
        return p;
    };
    const giant = await join('Sam', TV, true), ann = await join('Ann', PHONE);
    await giant.locator('#claim-btn').click();
    await giant.locator('#enter-vr').click();
    await expect.poll(() => giant.evaluate(() => !!window.pantry.table?.presenting), { timeout: 25_000 }).toBe(true);
    await expect.poll(() => tv.evaluate(() => window.pantry.game.players.map(p => p.name))).toEqual(['Ann']);
    // the giant begins from inside the headset: any trigger pull, pointing anywhere
    await giant.waitForTimeout(600);
    await giant.evaluate(() => window.xrDevice.controllers.right.updateButtonValue('trigger', 1));
    await giant.waitForTimeout(200);
    await giant.evaluate(() => window.xrDevice.controllers.right.updateButtonValue('trigger', 0));
    await expect(ann.locator('#map')).toBeVisible({ timeout: 15_000 });

    // the phone's thumb pad moves its critter, and the host hears
    const before = await tv.evaluate(() => window.pantry.game.players[0].z);
    await ann.evaluate(() => { window.pantry.stick.y = 1; });
    await expect.poll(() => tv.evaluate(() => window.pantry.game.players[0].z), { timeout: 8000 }).toBeGreaterThan(before + .2);
    await ann.evaluate(() => { window.pantry.stick.y = 0; });
    await ann.screenshot({ path: 'screenshots/giantspantry-phone.png' });

    // the giant points roughly at the critter and pulls the trigger
    await giant.waitForTimeout(500);
    await giant.evaluate(() => {
        const d = window.xrDevice, p = window.pantry.view.players[0], at = window.pantry.table.worldOf(p.x + .025, p.z), from = [.2, 1.3, -.1];
        d.controllers.right.position.set(...from);
        const v = at.map((a, i) => a - from[i]), len = Math.hypot(...v), n = v.map(x => x / len);
        const yaw = Math.atan2(-n[0], -n[2]), pitch = Math.asin(n[1]), cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cp = Math.cos(pitch / 2), sp = Math.sin(pitch / 2);
        d.controllers.right.quaternion.set(cy * sp, sy * cp, -sy * sp, cy * cp);
    });
    await giant.waitForTimeout(300);
    await giant.evaluate(() => window.xrDevice.controllers.right.updateButtonValue('trigger', 1));
    await giant.waitForTimeout(200);
    await giant.evaluate(() => window.xrDevice.controllers.right.updateButtonValue('trigger', 0));
    await expect.poll(() => tv.evaluate(() => window.pantry.game.squashes), { timeout: 8000, message: 'the near-enough aim snapped onto the critter' }).toBe(1);
    await expect(tv.locator('#stamp')).toHaveText('SQUASHED!');
    await expect(ann.locator('#tip')).toContainText('Flattened');
    await tv.waitForTimeout(300);
    await tv.screenshot({ path: 'screenshots/giantspantry-tv.png' });

    await tv.evaluate(() => { window.pantry.game.time = .2; });
    await expect(ann.locator('#over')).toContainText('GIANT WINS', { timeout: 10_000 });
    await expect(tv.locator('#log')).toContainText('Kitchen gossip');
    expect(errors).toEqual([]);
});

test('on a screen: the giant clicks the table, and the demo plays itself', async ({ browser }) => {
    const errors = [];
    const page = await open(browser, TV, '/giantspantry.html', errors);
    await page.locator('#solo-btn').click();
    await expect.poll(() => page.evaluate(() => !!window.pantry.table), { timeout: 25_000 }).toBe(true);
    const click = async (x, z) => { await page.waitForTimeout(1200); const p = await page.evaluate(([x, z]) => window.pantry.table.screenOf(x, z), [x, z]); await page.mouse.click(p.x, p.y); };
    await click(-.4, .4);
    await expect.poll(() => page.evaluate(() => window.pantry.game.phase)).toBe('play');
    await click(-.4, .4);
    await expect.poll(() => page.evaluate(() => window.pantry.game.events.some(e => e.type === 'slam'))).toBe(true);
    await page.screenshot({ path: 'screenshots/giantspantry-giant.png' });
    await page.goto('/giantspantry.html?mode=demo');
    await expect.poll(() => page.evaluate(() => window.pantry.game.home + window.pantry.game.squashes), { timeout: 40_000 }).toBeGreaterThan(0);
    expect(errors).toEqual([]);
});
