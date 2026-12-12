// Bouncing Babies' own network modes: the self-playing TV sim, the player sim,
// solo (the fourth THIS-DEVICE role), and the scoreboard link (?tv=CODE).
// Run:  npx playwright test tests/bouncingbabies.e2e.spec.js
const { test, expect } = require('@playwright/test');
const { GAMES, TV, PHONE } = require('./games');

test.describe.configure({ retries: 1 });
test.setTimeout(150_000);

test('tvsimulation self-plays a round to the results board with no errors', async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

    await page.setViewportSize(TV);
    await page.goto('/bouncingbabies.html?mode=tvsimulation&players=4');

    // Four bots run the whole round; the scoreboard is the TV's field of view.
    await expect(page.locator('#boards .arcade-boards, #boards')).toBeVisible({ timeout: 30_000 });
    // The round ends in the results screen (briefly, then a fresh flight starts).
    await expect(page.locator('#results')).toBeVisible({ timeout: 120_000 });
    expect(errors, 'no console/page errors during a full simulated round').toEqual([]);
});

test('playersimulation puts a human net on screen with bots', async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));

    await page.setViewportSize(PHONE);
    await page.goto('/bouncingbabies.html?mode=playersimulation&players=4');

    await expect(page.locator('#field')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('#scoreline')).toHaveText(/Wave/, { timeout: 120_000 });
    expect(errors).toEqual([]);
});

test('Play solo starts a one-net rescue with no captain UI', async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));

    await page.setViewportSize(PHONE);
    await page.goto('/bouncingbabies.html');
    // Pick the THIS-DEVICE solo role (the switch chip), then the promoted
    // card's button starts the rescue.
    await page.locator('.role-seg button').filter({ hasText: 'Play solo' }).click();
    await page.locator('#solo-btn').click();

    // One net on this screen: the field shows, the scoreboard stays away, the
    // intro runs (with the new spoken lines) and Skip gets straight to play.
    await expect(page.locator('#field')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('#boards')).toBeHidden();
    await page.getByRole('button', { name: 'Skip ⏭' }).click();
    await expect(page.locator('#scoreline')).toHaveText(/Wave/, { timeout: 120_000 });
    expect(errors).toEqual([]);
});

test('the fourth THIS-DEVICE role promotes the solo card and inerts the captain card', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto('/bouncingbabies.html');

    await page.locator('.role-seg button').filter({ hasText: 'Play solo' }).click();
    // The solo card is promoted; the host card (captain) goes inert.
    await expect(page.locator('#home-cards .card.promoted')).toContainText('Play solo');
    await expect(page.locator('#home-cards .card.inert').filter({ hasText: 'Host & play on this phone' })).toHaveCount(1);
    // And the standard choices are all still present.
    await expect(page.getByRole('button', { name: /Host the party on this TV/ })).toHaveCount(1);
    await expect(page.getByRole('button', { name: /Open Scoreboard/ })).toHaveCount(1);
    await expect(page.getByRole('button', { name: /Join with your phone/ })).toHaveCount(1);
    await expect(page.locator('input[placeholder="4-letter code"]')).toHaveCount(2);
});

test('the scoreboard link opens a hosted room straight onto the big screen', async ({ browser }) => {
    const tv = await browser.newPage({ viewport: TV });
    await tv.goto('/bouncingbabies.html');
    await tv.getByRole('button', { name: /Host the party on this TV/ }).first().click();
    await expect.poll(() => tv.evaluate(() => (typeof roomCode !== 'undefined' ? roomCode : null)))
        .toMatch(/^[A-Z]{4}$/);
    const code = await tv.evaluate(() => roomCode);

    const board = await browser.newPage({ viewport: TV });
    await board.goto('/bouncingbabies.html?tv=' + code);
    // The lobby (with the room's roster) is the viewer's first screen; the
    // scoreboard frame is unhidden but empty until the round starts, so its
    // visibility is checked on the attribute, not the bounding box.
    await expect(board.locator('#lobby')).toBeVisible({ timeout: 30_000 });
    await expect(board.locator('#boards')).not.toHaveAttribute('hidden', /.*/);
    expect(await board.evaluate(() => document.body.classList.contains('tv'))).toBe(true);
});
