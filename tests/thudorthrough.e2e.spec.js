// Thud or Through: the demo, and a real TV room with two phones.
// Run:  npx playwright test tests/thudorthrough.e2e.spec.js
const { test, expect } = require('@playwright/test');
const { TV, PHONE } = require('./games');

test.describe.configure({ retries: 1 });
test.setTimeout(240_000);

const watch = (errors, name, page) => {
    page.on('pageerror', e => errors.push(name + ': ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/favicon|net::ERR|Failed to load resource|PeerJS/i.test(m.text())) errors.push(name + ': ' + m.text()); });
};

test('six robots run all eight walls, the highlights play, and the scores arrive', async ({ page }) => {
    const errors = [];
    watch(errors, 'tv', page);
    await page.setViewportSize(TV);
    await page.goto('/thudorthrough.html?mode=tvsimulation&players=6');
    await expect.poll(() => page.evaluate(() => H.phase), { timeout: 60_000 }).toBe('charge');
    await page.waitForTimeout(700);
    await page.screenshot({ path: 'screenshots/thudorthrough-charge.png' });
    await expect.poll(() => page.evaluate(() => H.phase), { timeout: 20_000 }).toBe('crash');
    await page.waitForTimeout(1200);
    await page.screenshot({ path: 'screenshots/thudorthrough-crash.png' });
    await expect(page.locator('#results')).toBeVisible({ timeout: 150_000 });
    await expect(page.locator('#standings li')).toHaveCount(6);
    await expect(page.locator('#result-quip')).not.toBeEmpty();
    expect(errors).toEqual([]);
});

test('two phones pick doors in a TV room, and see only their own pick', async ({ browser }) => {
    const errors = [];
    const open = async (name, viewport) => {
        const page = await (await browser.newContext({ viewport })).newPage();
        watch(errors, name, page);
        return page;
    };
    const tv = await open('tv', TV);
    await tv.goto('/thudorthrough.html');
    await tv.getByRole('button', { name: /Host the party on this TV/ }).first().click();
    await expect.poll(() => tv.evaluate(() => (typeof roomCode !== 'undefined' ? roomCode : null)), { timeout: 30_000 }).toMatch(/^[A-Z]{4}$/);
    const code = await tv.evaluate(() => roomCode);
    const phones = [];
    for (const name of ['Ann', 'Bo']) {
        const phone = await open(name, PHONE);
        await phone.goto('/thudorthrough.html?room=' + code);
        await phone.locator('#pilot').fill(name);
        await phone.locator('#join-btn').click();
        await expect.poll(() => tv.evaluate(() => (typeof connectedPlayers === 'function' ? connectedPlayers().map(p => p.name) : [])), { timeout: 45_000 }).toContain(name);
        phones.push(phone);
    }
    const [ann, bo] = phones;
    await ann.locator('#start').click();
    await expect(ann.locator('.door')).toHaveCount(4);
    await expect(ann.locator('.door').first()).toBeEnabled({ timeout: 30_000 });
    await ann.locator('.door').nth(2).click();
    await expect(ann.locator('.door.on')).toHaveText(/Green/);
    await expect(bo.locator('.door.on')).toHaveCount(0);
    await ann.screenshot({ path: 'screenshots/thudorthrough-phone.png' });
    await bo.locator('.door').nth(0).click();
    await expect.poll(() => tv.evaluate(() => H.phase), { timeout: 20_000 }).toBe('crash');
    await expect(bo.locator('.door.on')).toHaveText(/Blue/);
    expect(errors).toEqual([]);
    for (const page of [tv, ann, bo]) await page.context().close();
});
