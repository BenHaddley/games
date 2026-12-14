// Bouncing Babies (phone-side): the scoreboard link, ?tv=CODE, is its own state.
//
// A TV opening that link used to see the ordinary home menu — Host button, blank code
// field and all — for as long as the join took, and for good if it failed. Now the link
// declares the device a Big screen (role 'tv'), shows ONE connecting card, and keeps
// retrying until the room answers.
// Run:  npx playwright test tests/bouncingbabies-phoneside.e2e.spec.js
const { test, expect } = require('@playwright/test');
const { TV, PHONE } = require('./games');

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

// A phone that goes quiet WITHOUT closing — a locked iPhone, a suspended tab, a flat battery —
// sends no close event (the data channel just stops), so the host used to count its pilot as
// still playing for ever: the phones that had finished sat on "Rescue over. Waiting for the
// round to finish." and the room never reached the results. A silent seat must forfeit like
// a closed one, so the round ends for everybody else.
test('a phone that goes silent mid-round cannot hold the room hostage', async ({ browser }) => {
    test.setTimeout(240_000);
    const host = await hostTv(browser);
    const code = await host.evaluate(() => window.roomCode);

    async function phone(name) {
        const ctx = await browser.newContext({ viewport: PHONE });
        await ctx.addInitScript(() => { try { localStorage.setItem('bouncingbabies-ps-intro', 'off'); } catch (_) {} });
        const page = await ctx.newPage();
        await page.goto(PAGE + '?room=' + code);
        await page.locator('#pilot').fill(name);
        await page.getByRole('button', { name: /Join with your phone/ }).click();
        await expect(page.locator('#remote-start')).toBeVisible({ timeout: 30_000 });
        return page;
    }
    const ann = await phone('Ann');      // first in: the captain
    const ben = await phone('Ben');
    await expect(host.locator('#roster')).toContainText('Ben', { timeout: 30_000 });

    await ann.locator('#start').click();
    await expect(ann.locator('#keys')).toBeVisible({ timeout: 30_000 });
    await expect(ben.locator('#keys')).toBeVisible({ timeout: 30_000 });

    // Ben's phone goes quiet: no heartbeat, no progress — and, crucially, no close event
    await ben.evaluate(() => { window.hostConn.send = () => {}; });

    // Ann plays on, untouched (her net catches nothing, ~40s), while Ben is given up on (~28s after
    // he fell quiet). Whichever comes second ends the round: the results MUST arrive. Before the fix
    // Ann sat on "Rescue over. Waiting for the round to finish." for ever, waiting for a phone that
    // was never coming back.
    await expect(ann.locator('#results')).toBeVisible({ timeout: 150_000 });
    await expect(host.locator('#results')).toBeVisible();
});
