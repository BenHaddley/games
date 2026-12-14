// Bouncing Babies (phone-side): the scoreboard link, ?tv=CODE, is its own state.
//
// A TV opening that link used to see the ordinary home menu — Host button, blank code
// field and all — for as long as the join took, and for good if it failed. Now the link
// declares the device a Big screen (role 'tv'), shows ONE connecting card, and keeps
// retrying until the room answers.
// Run:  npx playwright test tests/bouncingbabies-phoneside.e2e.spec.js
const { test, expect } = require('@playwright/test');
const { TV } = require('./games');

test.describe.configure({ retries: 1 });
test.setTimeout(150_000);

const PAGE = '/bouncingbabies-phoneside.html';
// A fresh random code per run (the same alphabet makeRoomCode uses), so a leftover broker
// registration — or a real room somebody is playing in — can never be what a test joins.
const freshCode = () => Array.from({ length: 4 }, () => 'BCDFGHJKLMNPQRSTVWXZ'[Math.floor(Math.random() * 20)]).join('');

async function hostTv(browser, code) {
    const host = await browser.newPage({ viewport: TV });
    await host.goto(PAGE);
    // makeRoomCode is a global function declaration, so reassigning it is what retro-rooms calls
    if (code) await host.evaluate(c => { window.makeRoomCode = () => c; }, code);
    await host.locator('#host-tv').click();
    await expect(host.locator('#lobby')).toBeVisible({ timeout: 30_000 });
    return host;
}

test('a ?tv= link to a live room goes straight to the scoreboard, never the menu', async ({ browser }) => {
    const host = await hostTv(browser);
    const code = await host.evaluate(() => window.roomCode);

    const tv = await browser.newPage({ viewport: TV });
    // the menu must not be on screen at ANY point: sample it from the first frame onward
    await tv.addInitScript(() => {
        window.__menuSeen = false;
        document.addEventListener('DOMContentLoaded', () => {
            const menu = document.getElementById('menu');
            const look = () => { if (!menu.hidden) window.__menuSeen = true; };
            new MutationObserver(look).observe(menu, { attributes: true, attributeFilter: ['hidden'] });
            look();
        });
    });
    await tv.goto(PAGE + '?tv=' + code);
    await expect(tv.locator('#lobby')).toBeVisible({ timeout: 30_000 });
    await expect(tv.locator('#watching')).toBeHidden();
    expect(await tv.evaluate(() => window.__menuSeen), 'the home menu never flashed up').toBe(false);
    expect(await tv.evaluate(() => document.body.classList.contains('tv'))).toBe(true);
    expect(await tv.evaluate(() => localStorage.getItem('games-role')), 'the link declared this device the Big screen').toBe('tv');
});

test('a ?tv= link to a room that is not there shows a connecting card, keeps trying, and can fall back to the menu', async ({ browser }) => {
    const code = freshCode();
    const ctx = await browser.newContext({ viewport: TV });
    const tv = await ctx.newPage();
    await tv.goto(PAGE + '?tv=' + code);

    // at once: the connecting card, not the menu
    await expect(tv.locator('#watching')).toBeVisible();
    await expect(tv.locator('#menu')).toBeHidden();
    await expect(tv.locator('#watch-status')).toContainText(code);

    // after the quick attempts give up it says so, offers a way out — and is STILL not the menu
    await expect(tv.locator('#watch-status')).toContainText(/trying again/i, { timeout: 45_000 });
    await expect(tv.locator('#menu')).toBeHidden();
    await expect(tv.locator('#watch-cancel')).toBeVisible();

    // and it really does keep going: the attempt counter climbs with nobody touching it
    await expect(tv.locator('#watch-status')).toContainText(/attempt [2-9]/, { timeout: 45_000 });

    // "Use the menu instead": the menu returns as the Big screen, with the code already in the field
    await expect.poll(() => tv.locator('#watch-cancel').isVisible(), { timeout: 45_000 }).toBe(true);
    await tv.locator('#watch-cancel').click();
    await expect(tv.locator('#menu')).toBeVisible();
    await expect(tv.locator('#watching')).toBeHidden();
    await expect(tv.locator('.role-seg button.on')).toContainText('Big screen');
    await expect(tv.locator('#home-cards .card.promoted')).toContainText('TV / Big Screen');
    await expect(tv.locator('#menu-vcode')).toHaveValue(code);
    // giving up means giving up: nothing re-dials behind the menu
    await tv.waitForTimeout(12_000);
    await expect(tv.locator('#menu')).toBeVisible();
    await expect(tv.locator('#lobby')).toBeHidden();
    await ctx.close();
});

test('the scoreboard link opened BEFORE the host exists lands by itself once the room opens', async ({ browser }) => {
    const code = freshCode();
    const tv = await browser.newPage({ viewport: TV });
    await tv.goto(PAGE + '?tv=' + code);
    await expect(tv.locator('#watch-status')).toContainText(/trying again|attempt/i, { timeout: 45_000 });

    // now the host opens exactly that room
    const host = await hostTv(browser, code);
    expect(await host.evaluate(() => window.roomCode)).toBe(code);

    // no tap, no reload: the next retry gets in
    await expect(tv.locator('#lobby')).toBeVisible({ timeout: 60_000 });
    await expect(tv.locator('#watching')).toBeHidden();
    await expect(tv.locator('#menu')).toBeHidden();
});
