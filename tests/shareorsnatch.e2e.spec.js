// Share or Snatch: the demo, and a real TV room with two phones.
// Run:  npx playwright test tests/shareorsnatch.e2e.spec.js
const { test, expect } = require('@playwright/test');
const { TV, PHONE } = require('./games');

test.describe.configure({ retries: 1 });
test.setTimeout(240_000);

const watch = (errors, name, page) => {
    page.on('pageerror', e => errors.push(name + ': ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/favicon|net::ERR|Failed to load resource|PeerJS/i.test(m.text())) errors.push(name + ': ' + m.text()); });
};

test('five robots play every round and the showdown, then the finishes and scores', async ({ page }) => {
    test.setTimeout(420_000);
    const errors = [];
    watch(errors, 'tv', page);
    await page.addInitScript(() => {          // four times as fast
        const real = performance.now.bind(performance), start = real();
        performance.now = () => start + (real() - start) * 4;
        const raf = window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame = callback => raf(() => callback(performance.now()));
    });
    await page.setViewportSize(TV);
    await page.goto('/shareorsnatch.html?mode=tvsimulation&players=5');
    await expect.poll(() => page.evaluate(() => H.phase), { timeout: 60_000 }).toBe('bet');
    await page.screenshot({ path: 'screenshots/shareorsnatch-bet.png' });
    await expect(page.locator('#results')).toBeVisible({ timeout: 300_000 });
    await expect(page.locator('#standings li')).toHaveCount(5);
    await expect(page.locator('#result-quip')).not.toBeEmpty();
    expect(errors).toEqual([]);
});

test('two phones choose in secret in a TV room', async ({ browser }) => {
    const errors = [];
    const open = async (name, viewport) => {
        const page = await (await browser.newContext({ viewport })).newPage();
        watch(errors, name, page);
        return page;
    };
    const tv = await open('tv', TV);
    await tv.goto('/shareorsnatch.html');
    await tv.getByRole('button', { name: /Host the party on this TV/ }).first().click();
    await expect.poll(() => tv.evaluate(() => (typeof roomCode !== 'undefined' ? roomCode : null)), { timeout: 30_000 }).toMatch(/^[A-Z]{4}$/);
    const code = await tv.evaluate(() => roomCode);
    const phones = [];
    for (const name of ['Ann', 'Bo']) {
        const phone = await open(name, PHONE);
        await phone.goto('/shareorsnatch.html?room=' + code);
        await phone.locator('#pilot').fill(name);
        await phone.locator('#join-btn').click();
        await expect.poll(() => tv.evaluate(() => (typeof connectedPlayers === 'function' ? connectedPlayers().map(p => p.name) : [])), { timeout: 45_000 }).toContain(name);
        phones.push(phone);
    }
    const [ann, bo] = phones;
    await ann.locator('#start').click();
    await expect(ann.locator('[data-choice="snatch"]')).toBeVisible({ timeout: 30_000 });
    // Ann promises, which Bo is told; then each chooses in secret
    await ann.locator('#promise').click();
    await expect(bo.locator('#turn')).toContainText('Ann promises to share', { timeout: 10_000 });
    await ann.locator('[data-choice="snatch"]').click();
    await expect(ann.locator('[data-choice="snatch"]')).toHaveClass(/on/);
    await expect(bo.locator('#acts [data-choice].on')).toHaveCount(0);
    await ann.screenshot({ path: 'screenshots/shareorsnatch-phone.png' });
    await bo.locator('[data-choice="share"]').click();
    // two players, so nobody to bet: straight to the drumroll, and she pays for the fib
    await expect.poll(() => tv.evaluate(() => H.players.map(p => p.score)), { timeout: 20_000 }).toEqual([4, 0]);
    // next round, Bo's phone remembers
    await expect(bo.locator('#turn')).toContainText('Last time, Ann robbed you', { timeout: 30_000 });
    expect(errors).toEqual([]);
    for (const page of [tv, ...phones]) await page.context().close();
});
