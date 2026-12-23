// Keeper of the Light, Short-Order Shambles and The Reluctant Orchestra: a real PeerJS room (big screen,
// a star in an emulated Quest 3, a phone) and the demo of each.
// Run:  npx playwright test tests/vrparty.e2e.spec.js
const { test, expect } = require('@playwright/test');

const TV = { width: 1280, height: 720 }, PHONE = { width: 390, height: 844 };
const IGNORE = /favicon|net::ERR|Failed to load resource|PeerJS|peerjs|ERR_INTERNET|GPU stall|WebGL|swiftshader/i;
test.describe.configure({ retries: 1 });
test.setTimeout(180_000);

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
const pull = async page => {
    await page.waitForTimeout(600);
    await page.evaluate(() => window.xrDevice.controllers.right.updateButtonValue('trigger', 1));
    await page.waitForTimeout(150);
    await page.evaluate(() => window.xrDevice.controllers.right.updateButtonValue('trigger', 0));
};
// point the right controller at a spot, a couple of degrees off on purpose
const point = (page, at, off = 2) => page.evaluate(([at, off]) => {
    const d = window.xrDevice, from = [.15, 1.3, 0];
    d.controllers.right.position.set(...from);
    const v = at.map((a, i) => a - from[i]), len = Math.hypot(...v), n = v.map(x => x / len);
    const yaw = Math.atan2(-n[0], -n[2]) + off * Math.PI / 180, pitch = Math.asin(n[1]), cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cp = Math.cos(pitch / 2), sp = Math.sin(pitch / 2);
    d.controllers.right.quaternion.set(cy * sp, sy * cp, -sy * sp, cy * cp);
}, [at, off]);
async function press(page, id) {
    await point(page, await page.evaluate(i => window.party.stage.worldOf(i), id));
    await expect.poll(() => page.evaluate(() => window.party.stage.targets()), { message: id }).toContain(id);
    await pull(page);
}
async function room(browser, file, errors) {
    const tv = await open(browser, TV, `/${file}`, errors);
    await tv.locator('#tv-btn').click();
    await expect(tv.locator('#room-code')).toHaveText(/^[A-Z]{4}$/, { timeout: 30_000 });
    const code = await tv.locator('#room-code').textContent();
    const join = async (name, size, headset) => {
        const p = await open(browser, size, `/${file}?room=${code}`, errors, headset);
        await p.locator('#name').fill(name); await p.locator('#join-btn').click();
        await expect(p.locator('#lobby')).toBeVisible({ timeout: 30_000 });
        return p;
    };
    const star = await join('Sam', TV, true), ann = await join('Ann', PHONE);
    await star.locator('#claim-btn').click();
    await star.locator('#enter-vr').click();
    await expect.poll(() => star.evaluate(() => !!window.party.stage?.presenting), { timeout: 30_000 }).toBe(true);
    await expect.poll(() => tv.evaluate(() => window.party.game.players.map(p => p.name))).toEqual(['Ann']);
    await pull(star);                                        // any trigger pull begins
    await expect(ann.locator('#phone')).toBeVisible({ timeout: 15_000 });
    return { tv, star, ann };
}
const shots = async (name, p) => { await p.tv.waitForTimeout(500); await p.tv.screenshot({ path: `screenshots/${name}-tv.png` }); await p.ann.screenshot({ path: `screenshots/${name}-phone.png` }); };

test('Keeper of the Light: the keeper points the lamp, the skipper steers', async ({ browser }) => {
    const errors = [], p = await room(browser, 'keeperofthelight.html', errors);
    // hold the trigger and point: the lamp goes there
    await point(p.star, [1.0, -.2, -1.6], 0);
    await p.star.evaluate(() => window.xrDevice.controllers.right.updateButtonValue('trigger', 1));
    await expect.poll(() => p.tv.evaluate(() => window.party.game.beam.x), { timeout: 10_000 }).toBeGreaterThan(.25);
    const z = await p.tv.evaluate(() => window.party.game.players[0].z);
    await p.ann.evaluate(() => { document.querySelector('#phone').steer = { dx: 0, dz: 1 }; });
    await expect.poll(() => p.tv.evaluate(() => window.party.game.players[0].z), { timeout: 10_000 }).toBeGreaterThan(z + .05);
    await p.ann.locator('#k-horn').click();
    await expect.poll(() => p.tv.evaluate(() => window.party.game.events.some(e => e.type === 'horn'))).toBe(true);
    await shots('keeper', p);
    await p.tv.evaluate(() => { window.party.game.time = .2; });
    await expect(p.ann.locator('#over')).toContainText('harbour log', { timeout: 10_000 });
    expect(errors).toEqual([]);
});

test('Short-Order Shambles: the order is on the phone only, and the cook can fill it', async ({ browser }) => {
    const errors = [], p = await room(browser, 'shortordershambles.html', errors);
    await expect(p.ann.locator('#phone .order li').first()).toBeVisible();
    expect(await p.tv.evaluate(() => window.party.me), 'no orders on the big screen').toBeNull();
    expect(await p.star.evaluate(() => window.party.me), 'nor in the kitchen').toBeNull();
    const order = await p.ann.evaluate(() => window.party.me.order);
    await press(p.star, 'plate:0');
    for (const f of order) await press(p.star, 'food:' + f);
    await shots('diner', p);
    await press(p.star, 'bell');
    await expect.poll(() => p.tv.evaluate(() => window.party.game.good), { timeout: 8000 }).toBe(1);
    await expect(p.tv.locator('#stamp')).toHaveText('ORDER UP!');
    expect(errors).toEqual([]);
});

test('The Reluctant Orchestra: cue a musician, who then plays', async ({ browser }) => {
    const errors = [], p = await room(browser, 'reluctantorchestra.html', errors);
    await expect(p.ann.locator('#o-tap')).toBeDisabled();
    const seat = await p.tv.evaluate(() => window.party.game.players[0].seat);
    await press(p.star, 'cue:' + seat);
    await expect(p.ann.locator('#o-tap')).toBeEnabled({ timeout: 8000 });
    // tap as each note reaches the line
    await p.ann.evaluate(() => setInterval(() => { const el = document.querySelector('#phone'), n = el.notes.find(x => !x.done && Math.abs(x.at - performance.now()) < 120); if (n) el.querySelector('#o-tap').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); }, 60));
    await expect.poll(() => p.tv.evaluate(() => window.party.game.players[0].hits), { timeout: 15_000 }).toBeGreaterThan(1);
    await shots('orchestra', p);
    expect(errors).toEqual([]);
});

test('each demo plays itself, and each can be played on a screen', async ({ browser }) => {
    const errors = [];
    for (const [file, progress] of [['keeperofthelight', g => g.home + g.wrecks], ['shortordershambles', g => g.good], ['reluctantorchestra', g => g.applause]]) {
        const page = await open(browser, TV, `/${file}.html?mode=demo&seed=4`, errors);
        await expect.poll(() => page.evaluate(() => !!window.party.stage), { timeout: 30_000 }).toBe(true);
        await expect.poll(() => page.evaluate(`(${progress})(window.party.game)`), { timeout: 60_000, message: file }).toBeGreaterThan(0);
        await page.screenshot({ path: `screenshots/${file}-demo.png` });
        await page.context().close();
    }
    const page = await open(browser, TV, '/shortordershambles.html?seed=4', errors);
    await page.locator('#solo-btn').click();
    await expect.poll(() => page.evaluate(() => !!window.party.stage), { timeout: 30_000 }).toBe(true);
    const click = async id => { await page.waitForTimeout(600); const at = await page.evaluate(i => window.party.stage.screenOf(i), id); await page.mouse.click(at.x, at.y); };
    await click('food:bun');
    await expect.poll(() => page.evaluate(() => window.party.game.phase)).toBe('play');
    await click('food:bun');
    await expect.poll(() => page.evaluate(() => window.party.game.plates[0].food)).toEqual(['bun']);
    expect(errors).toEqual([]);
});
