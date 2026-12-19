// Kaboom Critters: the demo, solo, and a real TV room with phones.
// Run:  npx playwright test tests/kaboomcritters.e2e.spec.js
const { test, expect } = require('@playwright/test');
const { TV, PHONE } = require('./games');

test.describe.configure({ retries: 1 });
test.setTimeout(180_000);

const watch = (errors, name, page) => {
    page.on('pageerror', e => errors.push(name + ': ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/favicon|net::ERR|Failed to load resource|PeerJS/i.test(m.text())) errors.push(name + ': ' + m.text()); });
};

test('six robots play a whole game to the scores, and the demo goes round again', async ({ page }) => {
    const errors = [];
    watch(errors, 'tv', page);
    await page.addInitScript(() => {          // eight times as fast
        const raf = window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame = callback => raf(now => callback(now * 8));
    });
    await page.setViewportSize(TV);
    await page.goto('/kaboomcritters.html?mode=tvsimulation&players=6');
    await expect(page.locator('#stage')).toBeVisible();
    await expect(page.locator('#results')).toBeVisible({ timeout: 150_000 });     // after the highlights
    await expect(page.locator('#standings li')).toHaveCount(6);
    await expect(page.locator('#result-quip')).not.toBeEmpty();
    await expect(page.locator('#standings')).toContainText('🥄');
    await page.screenshot({ path: 'screenshots/kaboomcritters-results.png', fullPage: true });
    await expect(page.locator('#results')).toBeHidden({ timeout: 60_000 });
    expect(errors).toEqual([]);
});

test('solo: a button for each of the three robots, and none for yourself', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto('/kaboomcritters.html');
    await page.locator('.role-seg button').filter({ hasText: 'Play solo' }).click();
    await page.locator('#solo-btn').click();
    await expect(page.locator('#throws .throw')).toHaveCount(3);
    await expect(page.locator('#throws')).not.toContainText('Throw to You');
});

test('on a sideways phone the throw buttons sit beside the stage, without scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 340 });     // a phone on its side, toolbars and all
    await page.goto('/kaboomcritters.html?mode=playersimulation&players=6');
    await expect(page.locator('#throws .throw')).toHaveCount(5);
    const stage = await page.locator('#stage').boundingBox(), pad = await page.locator('#throws').boundingBox();
    expect(pad.x).toBeGreaterThanOrEqual(stage.x + stage.width);
    expect(stage.y + stage.height).toBeLessThanOrEqual(340);
    for (const button of await page.locator('#throws .throw').all()) {
        const box = await button.boundingBox();
        expect(box.y + box.height).toBeLessThanOrEqual(340);
    }
});

test('a TV and two phones: the bomb goes from one to the other, and a second screen watches', async ({ browser }) => {
    const errors = [];
    const open = async (name, viewport) => {
        const context = await browser.newContext({ viewport });
        const page = await context.newPage();
        watch(errors, name, page);
        return page;
    };
    const tv = await open('tv', TV);
    await tv.goto('/kaboomcritters.html');
    await tv.getByRole('button', { name: /Host the party on this TV/ }).first().click();
    await expect.poll(() => tv.evaluate(() => (typeof roomCode !== 'undefined' ? roomCode : null)), { timeout: 30_000 }).toMatch(/^[A-Z]{4}$/);
    const code = await tv.evaluate(() => roomCode);
    await expect(tv.locator('#qr svg')).toBeVisible();

    const phones = [];
    for (const name of ['Ann', 'Bo']) {
        const phone = await open(name, PHONE);
        await phone.goto('/kaboomcritters.html?room=' + code);
        await phone.locator('#pilot').fill(name);
        await phone.locator('#join-btn').click();
        await expect.poll(() => tv.evaluate(() => (typeof connectedPlayers === 'function' ? connectedPlayers().map(p => p.name) : [])), { timeout: 45_000 }).toContain(name);
        phones.push(phone);
    }
    const screen = await open('screen', TV);
    await screen.goto('/kaboomcritters.html?tv=' + code);
    await expect(screen.locator('#seats')).toContainText('Ann', { timeout: 30_000 });

    const [ann, bo] = phones;
    await expect(bo.locator('#start')).toBeHidden();             // only the first player starts
    await ann.locator('#start').click();
    for (const page of [tv, screen, ann, bo]) await expect(page.locator('#stage')).toBeVisible({ timeout: 30_000 });
    await expect(ann.locator('#throws .throw')).toHaveCount(1);
    await expect(ann.locator('#throws')).toContainText('Throw to Bo');
    await expect(tv.locator('#throws')).toBeHidden();

    // whoever has it throws it, and the other phone's button comes alive
    const enabled = page => page.locator('#throws .throw').isEnabled();
    await expect.poll(async () => await enabled(ann) || await enabled(bo), { timeout: 30_000 }).toBe(true);
    const [holder, other] = await enabled(ann) ? [ann, bo] : [bo, ann];
    await holder.locator('#throws .throw').dispatchEvent('pointerdown');
    await expect(other.locator('#throws .throw')).toBeEnabled({ timeout: 10_000 });
    await expect(holder.locator('#throws .throw')).toBeDisabled();
    await ann.screenshot({ path: 'screenshots/kaboomcritters-phone.png' });
    await tv.screenshot({ path: 'screenshots/kaboomcritters-tv.png' });

    // it goes off by itself in the end
    await expect.poll(() => tv.evaluate(() => H.phase), { timeout: 45_000 }).toBe('boom');
    expect(errors).toEqual([]);
    for (const page of [tv, screen, ann, bo]) await page.context().close();
});
