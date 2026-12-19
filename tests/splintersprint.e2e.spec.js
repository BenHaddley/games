// Splinter Sprint: the demo, and a real TV room with two phones.
// Run:  npx playwright test tests/splintersprint.e2e.spec.js
const { test, expect } = require('@playwright/test');
const { TV, PHONE } = require('./games');

test.describe.configure({ retries: 1 });
test.setTimeout(240_000);

const watch = (errors, name, page) => {
    page.on('pageerror', e => errors.push(name + ': ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/favicon|net::ERR|Failed to load resource|PeerJS/i.test(m.text())) errors.push(name + ': ' + m.text()); });
};

test('six robots race three times, the highlights play, and the scores arrive', async ({ page }) => {
    const errors = [];
    watch(errors, 'tv', page);
    await page.setViewportSize(TV);
    await page.goto('/splintersprint.html?mode=tvsimulation&players=6');
    await expect.poll(() => page.evaluate(() => H.phase), { timeout: 30_000 }).toBe('race');
    await page.waitForTimeout(5000);
    await page.screenshot({ path: 'screenshots/splintersprint-race.png' });
    await expect(page.locator('#results')).toBeVisible({ timeout: 200_000 });
    await expect(page.locator('#standings li')).toHaveCount(6);
    await expect(page.locator('#result-quip')).not.toBeEmpty();
    expect(errors).toEqual([]);
});

test('two phones race in a TV room: a tap charges, and the doors show what has been found out', async ({ browser }) => {
    const errors = [];
    const open = async (name, viewport) => {
        const page = await (await browser.newContext({ viewport })).newPage();
        watch(errors, name, page);
        return page;
    };
    const tv = await open('tv', TV);
    await tv.goto('/splintersprint.html');
    await tv.getByRole('button', { name: /Host the party on this TV/ }).first().click();
    await expect.poll(() => tv.evaluate(() => (typeof roomCode !== 'undefined' ? roomCode : null)), { timeout: 30_000 }).toMatch(/^[A-Z]{4}$/);
    const code = await tv.evaluate(() => roomCode);
    const phones = [];
    for (const name of ['Ann', 'Bo']) {
        const phone = await open(name, PHONE);
        await phone.goto('/splintersprint.html?room=' + code);
        await phone.locator('#pilot').fill(name);
        await phone.locator('#join-btn').click();
        await expect.poll(() => tv.evaluate(() => (typeof connectedPlayers === 'function' ? connectedPlayers().map(p => p.name) : [])), { timeout: 45_000 }).toContain(name);
        phones.push(phone);
    }
    const [ann] = phones;
    await ann.locator('#start').click();
    await expect(ann.locator('.door')).toHaveCount(4);
    await expect(ann.locator('#turn')).toContainText('Wall 1', { timeout: 30_000 });     // the off
    await expect(ann.locator('.door').first()).toBeEnabled();
    await ann.locator('.door').nth(1).dispatchEvent('pointerdown');
    // either through (on to wall 2) or flat on the back
    await expect(ann.locator('#turn')).toContainText(/Wall 2|Flat/, { timeout: 10_000 });
    await ann.screenshot({ path: 'screenshots/splintersprint-phone.png' });
    expect(errors).toEqual([]);
    for (const page of [tv, ...phones]) await page.context().close();
});
