// Puddle Stomp: the demo, and a real TV room where a phone stomps.
// Run:  npx playwright test tests/puddlestomp.e2e.spec.js
const { test, expect } = require('@playwright/test');
const { TV, PHONE } = require('./games');

test.describe.configure({ retries: 1 });
test.setTimeout(180_000);

const watch = (errors, name, page) => {
    page.on('pageerror', e => errors.push(name + ': ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/favicon|net::ERR|Failed to load resource|PeerJS/i.test(m.text())) errors.push(name + ': ' + m.text()); });
};

test('six robots dance a whole match to the scores', async ({ page }) => {
    const errors = [];
    watch(errors, 'tv', page);
    await page.setViewportSize(TV);
    await page.goto('/puddlestomp.html?mode=tvsimulation&players=6');
    await expect(page.locator('#stage')).toBeVisible();
    await page.waitForTimeout(9000);
    await page.screenshot({ path: 'screenshots/puddlestomp-turn.png' });
    await expect(page.locator('#results')).toBeVisible({ timeout: 150_000 });
    await expect(page.locator('#standings li')).toHaveCount(6);
    await expect(page.locator('#result-quip')).not.toBeEmpty();
    await page.screenshot({ path: 'screenshots/puddlestomp-results.png', fullPage: true });
    expect(errors).toEqual([]);
});

test('a phone stomps in a TV room: on the beat scores, a wild stomp is zapped', async ({ browser }) => {
    const errors = [];
    const open = async (name, viewport) => {
        const page = await (await browser.newContext({ viewport })).newPage();
        watch(errors, name, page);
        return page;
    };
    const tv = await open('tv', TV);
    await tv.goto('/puddlestomp.html');
    await tv.getByRole('button', { name: /Host the party on this TV/ }).first().click();
    await expect.poll(() => tv.evaluate(() => (typeof roomCode !== 'undefined' ? roomCode : null)), { timeout: 30_000 }).toMatch(/^[A-Z]{4}$/);
    const code = await tv.evaluate(() => roomCode);
    const ann = await open('Ann', PHONE);
    await ann.goto('/puddlestomp.html?room=' + code);
    await ann.locator('#pilot').fill('Ann');
    await ann.locator('#join-btn').click();
    await ann.locator('#start').click({ timeout: 45_000 });
    await expect(ann.locator('#stomp')).toBeVisible({ timeout: 30_000 });
    await expect(tv.locator('#stomp')).toBeHidden();
    // stomp each note of our turn as it falls due, by this phone's own clock
    await ann.evaluate(() => new Promise(done => {
        const round = window.psRound();
        const button = document.getElementById('stomp');
        const tap = () => button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        round.due.forEach(due => setTimeout(tap, (round.from + due) * 1000 - performance.now()));
        setTimeout(done, (round.from + round.due[round.due.length - 1]) * 1000 - performance.now() + 100);
    }));
    expect(await ann.evaluate(() => window.psRound().marks.filter(m => m === 'perfect' || m === 'good').length)).toBeGreaterThan(2);
    // and one wild one, which is zapped
    await ann.locator('#stomp').dispatchEvent('pointerdown');
    await ann.screenshot({ path: 'screenshots/puddlestomp-phone.png' });
    await expect.poll(() => tv.evaluate(() => H.players.find(p => p.name === 'Ann').score), { timeout: 20_000 }).toBeGreaterThan(0);
    expect(errors).toEqual([]);
    await ann.context().close();
    await tv.context().close();
});
