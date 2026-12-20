// Bouncing Babies' own network modes: the self-playing TV sim, the player sim,
// solo (the fourth THIS-DEVICE role), and the scoreboard link (?tv=CODE).
// Run:  npx playwright test tests/bouncingbabies.e2e.spec.js
const { test, expect } = require('@playwright/test');
const { GAMES, TV, PHONE } = require('./games');
const fs = require('node:fs');
const path = require('node:path');

test.describe.configure({ retries: 1 });
test.setTimeout(150_000);

test('tvsimulation self-plays a round to the results board with no errors', async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

    // The first bot never misses, so a round runs all five waves: play it at four times the speed.
    await page.addInitScript(() => {
        const raf = window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame = callback => raf(now => callback(now * 4));
    });
    await page.setViewportSize(TV);
    await page.goto('/bouncingbabies.html?mode=tvsimulation&players=4');

    // Four bots run the whole round; the scoreboard is the TV's field of view.
    await expect(page.locator('#boards .arcade-boards, #boards')).toBeVisible({ timeout: 30_000 });
    // The round ends in the results screen (briefly, then a fresh flight starts).
    await expect(page.locator('#results')).toBeVisible({ timeout: 120_000 });
    await expect(page.locator('#standings li').first()).toContainText('Cleared in');
    await expect(page.locator('#demo-next')).toContainText('next rescue in');   // the loop says it is one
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

test('on a sideways phone Left and Right flank the picture, all without scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 667, height: 375 });
    await page.addInitScript(() => localStorage.setItem('bouncingbabies-intro', 'off'));
    await page.goto('/bouncingbabies.html?mode=playersimulation&players=4');
    const left = page.locator('.move[data-delta="-1"]'), right = page.locator('.move[data-delta="1"]');
    await expect(left).toBeVisible();
    const [l, f, r] = await Promise.all([left, page.locator('#field'), right].map(x => x.boundingBox()));
    expect(l.x + l.width).toBeLessThanOrEqual(f.x);
    expect(r.x).toBeGreaterThanOrEqual(f.x + f.width);
    for (const box of [l, f, r]) expect(box.y + box.height).toBeLessThanOrEqual(375);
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

test('the face picker offers twelve faces and more on request, without losing the name', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto('/bouncingbabies.html');
    const faces = page.locator('#faces .logo');
    await expect(faces).toHaveCount(12);
    await page.locator('#pilot').fill('Nia');
    const before = await faces.allTextContents();
    await page.getByRole('button', { name: /Show other faces/ }).click();
    await expect.poll(async () => (await faces.allTextContents()).join()).not.toBe(before.join());
    await expect(page.locator('#pilot')).toHaveValue('Nia');
    const face = await faces.nth(7).textContent();
    await faces.nth(7).click();
    await expect(page.locator('#faces .logo.sel')).toHaveText(face);
    await page.reload();
    await expect(page.locator('#faces .logo.sel')).toHaveText(face);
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
    await expect(page.getByRole('button', { name: /Watch this room/ })).toHaveCount(1);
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
    await expect(board.locator('#qr svg')).toBeVisible();   // a watching screen can invite players
    await expect(board.locator('#boards')).not.toHaveAttribute('hidden', /.*/);
    expect(await board.evaluate(() => document.body.classList.contains('tv'))).toBe(true);
});

test('on iOS the Left/Right labels are part of the button, not separately selectable text', async ({ page }) => {
    // iOS Safari ignores the unprefixed user-select, so a long press on the pad used to select
    // the "Left"/"Right" word and the arrow independently of the button. Chromium treats the
    // prefixed property as an alias, so it can only prove the elements carry it; the source
    // check is what pins the -webkit- spelling Safari actually needs.
    await page.setViewportSize(PHONE);
    await page.goto('/bouncingbabies.html');
    const styles = await page.evaluate(() => [...document.querySelectorAll('#pad, #pad .move, #pad .move span')]
        .map(el => ({ tag: el.tagName + (el.className ? '.' + el.className : ''), webkit: getComputedStyle(el).webkitUserSelect, std: getComputedStyle(el).userSelect })));
    expect(styles.length, 'the pad, both buttons and both arrow spans').toBe(5);
    for (const s of styles) { expect(s.webkit, s.tag).toBe('none'); expect(s.std, s.tag).toBe('none'); }
    const source = fs.readFileSync(path.join(__dirname, '..', 'bouncingbabies.html'), 'utf8');
    const rule = /#pad,\s*#pad \*\s*\{[^}]*\}/.exec(source);
    expect(rule, 'a rule that covers the pad and everything inside it').not.toBeNull();
    expect(rule[0]).toMatch(/-webkit-user-select:\s*none/);
    expect(rule[0]).toMatch(/-webkit-touch-callout:\s*none/);
});

// A real room across a slow link. Every WebRTC data channel on the TV and the phone delays what
// it sends by 120ms, so anything that had to ask the host first would take ~240ms - Minnesota to
// New Zealand without leaving the machine. (Order is preserved: the channel is reliable and
// ordered, and so is a FIFO of equal timers.)
const lag = ms => `(() => {
    const send = RTCDataChannel.prototype.send;
    RTCDataChannel.prototype.send = function (data) { setTimeout(() => { try { send.call(this, data); } catch (_) {} }, ${ms}); };
})();`;

test('over a slow link the phone\'s net answers at once, and the big screens replay it', async ({ browser }) => {
    test.setTimeout(360_000);
    const errors = [];
    const watch = (name, page) => {
        page.on('pageerror', e => errors.push(name + ' pageerror: ' + e.message));
        page.on('console', m => { if (m.type() === 'error') errors.push(name + ' console: ' + m.text()); });
    };

    const tvCtx = await browser.newContext({ viewport: TV });
    await tvCtx.addInitScript(lag(120));
    const tv = await tvCtx.newPage();
    watch('tv', tv);
    await tv.goto('/bouncingbabies.html');
    await tv.getByRole('button', { name: /Host the party on this TV/ }).first().click();
    await expect.poll(() => tv.evaluate(() => (typeof roomCode !== 'undefined' ? roomCode : null)), { timeout: 30_000 }).toMatch(/^[A-Z]{4}$/);
    const code = await tv.evaluate(() => roomCode);

    // the phone: same lag, and "always skip" the tutorial so the round starts at once
    const phoneCtx = await browser.newContext({ viewport: PHONE });
    await phoneCtx.addInitScript(lag(120));
    await phoneCtx.addInitScript(() => { try { localStorage.setItem('bouncingbabies-intro', 'off'); } catch (_) {} });
    const phone = await phoneCtx.newPage();
    watch('phone', phone);
    await phone.goto('/bouncingbabies.html?room=' + code);
    await phone.locator('input[placeholder="Enter name"]').first().fill('Kiwi');
    await phone.getByRole('button', { name: /Join with your phone/ }).first().click();

    // a spectator laptop joins by the scoreboard link
    const laptop = await tvCtx.newPage();
    watch('laptop', laptop);
    await laptop.goto('/bouncingbabies.html?tv=' + code);

    await expect(phone.locator('#start')).toBeVisible({ timeout: 45_000 });
    await expect(laptop.locator('#lobby')).toBeVisible({ timeout: 45_000 });
    await phone.locator('#start').click();
    await expect(phone.locator('#pad')).toBeVisible({ timeout: 45_000 });
    await expect(phone.locator('#scoreline')).toContainText('Net left');

    // two taps: the net is across THIS INSTANT, not a round trip from now
    const line = await phone.evaluate(() => new Promise(resolve => {
        const right = document.querySelector('.move[data-delta="1"]');
        right.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true }));
        right.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true }));
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(document.getElementById('scoreline').textContent)));
    }));
    expect(line).toContain('Net right');

    // and both big screens' replays arrive at the same place a moment later
    for (const screen of [tv, laptop]) {
        await expect.poll(() => screen.evaluate(() => [...window.bbReplays().values()].map(r => r.world?.lane)), { timeout: 20_000 }).toEqual([2]);
    }

    // Nobody touches the net again, so the rescue is soon lost. The big screens have
    // watched it happen, and show the highlights before the scores.
    await expect(tv.locator('#field')).toBeVisible({ timeout: 150_000 });
    await expect(tv.locator('#results')).toBeHidden();
    for (const screen of [laptop, tv, phone]) await expect(screen.locator('#results')).toBeVisible({ timeout: 40_000 });
    await expect(phone.locator('#again')).toBeEnabled({ timeout: 30_000 });
    for (const screen of [tv, laptop]) await expect(screen.locator('#results-qr svg')).toBeVisible();
    await expect(tv.locator('#results-code')).toHaveText(code);
    expect(errors, 'no console or page errors on any device').toEqual([]);
    await tvCtx.close();
    await phoneCtx.close();
});

// ── the scoreboard link is its own state (Big screen) ─────────────────────────────────────
// ?tv=CODE declares the device the Big screen, shows ONE connecting card instead of the home menu,
// retries by itself, and can fall back to the menu with the code already filled in.
const freshCode = () => Array.from({ length: 4 }, () => 'BCDFGHJKLMNPQRSTVWXZ'[Math.floor(Math.random() * 20)]).join('');

test('a ?tv= link to a live room goes straight to the scoreboard, never the menu', async ({ browser }) => {
    const host = await browser.newPage({ viewport: TV });
    await host.goto('/bouncingbabies.html');
    await host.getByRole('button', { name: /Host the party on this TV/ }).first().click();
    await expect(host.locator('#lobby')).toBeVisible({ timeout: 30_000 });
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
    await tv.goto('/bouncingbabies.html?tv=' + code);
    await expect(tv.locator('#lobby')).toBeVisible({ timeout: 30_000 });
    await expect(tv.locator('#watching')).toBeHidden();
    expect(await tv.evaluate(() => window.__menuSeen), 'the home menu never flashed up').toBe(false);
});

test('a ?tv= link to a room that is not there shows a connecting card, keeps trying, and can fall back to the menu', async ({ browser }) => {
    const code = freshCode();
    const ctx = await browser.newContext({ viewport: TV });
    const tv = await ctx.newPage();
    await tv.goto('/bouncingbabies.html?tv=' + code);

    await expect(tv.locator('#watching')).toBeVisible();
    await expect(tv.locator('#menu')).toBeHidden();
    await expect(tv.locator('#watch-status')).toContainText(code);
    expect(await tv.evaluate(() => localStorage.getItem('games-role')), 'the link declared this device the Big screen').toBe('tv');

    await expect(tv.locator('#watch-status')).toContainText(/trying again/i, { timeout: 45_000 });
    await expect(tv.locator('#menu')).toBeHidden();
    await expect(tv.locator('#watch-status')).toContainText(/attempt [2-9]/, { timeout: 45_000 });

    await expect.poll(() => tv.locator('#watch-cancel').isVisible(), { timeout: 45_000 }).toBe(true);
    await tv.locator('#watch-cancel').click();
    await expect(tv.locator('#menu')).toBeVisible();
    await expect(tv.locator('.role-seg button.on')).toContainText('Big screen');
    await expect(tv.locator('#home-cards .card.promoted')).toContainText('TV / Big Screen');
    await expect(tv.locator('#menu-vcode')).toHaveValue(code);
    await ctx.close();
});

test('the scoreboard link opened BEFORE the host exists lands by itself once the room opens', async ({ browser }) => {
    const code = freshCode();
    const tv = await browser.newPage({ viewport: TV });
    await tv.goto('/bouncingbabies.html?tv=' + code);
    await expect(tv.locator('#watch-status')).toContainText(/trying again|attempt/i, { timeout: 45_000 });

    const host = await browser.newPage({ viewport: TV });
    await host.goto('/bouncingbabies.html');
    await host.evaluate(c => { window.makeRoomCode = () => c; }, code);   // a global function declaration: retro-rooms calls this one
    await host.getByRole('button', { name: /Host the party on this TV/ }).first().click();
    await expect(host.locator('#lobby')).toBeVisible({ timeout: 30_000 });
    expect(await host.evaluate(() => window.roomCode)).toBe(code);

    await expect(tv.locator('#lobby')).toBeVisible({ timeout: 60_000 });
    await expect(tv.locator('#watching')).toBeHidden();
    await expect(tv.locator('#menu')).toBeHidden();
});

// A phone that goes quiet WITHOUT closing (a locked iPhone, a suspended tab, a flat battery)
// sends no close event, so the host never gave up on it: the phones that had finished sat on
// "Rescue over. Waiting for the round to finish." for ever. See retro-rooms.js `awaySince`.
test('a phone that goes silent mid-round cannot hold the room hostage', async ({ browser }) => {
    test.setTimeout(240_000);
    const host = await browser.newPage({ viewport: TV });
    await host.goto('/bouncingbabies.html');
    await host.getByRole('button', { name: /Host the party on this TV/ }).first().click();
    await expect(host.locator('#lobby')).toBeVisible({ timeout: 30_000 });
    const code = await host.evaluate(() => window.roomCode);

    async function phone(name) {
        const ctx = await browser.newContext({ viewport: PHONE });
        await ctx.addInitScript(() => { try { localStorage.setItem('bouncingbabies-intro', 'off'); } catch (_) {} });
        const page = await ctx.newPage();
        await page.goto('/bouncingbabies.html?room=' + code);
        await page.locator('#pilot').fill(name);
        await page.getByRole('button', { name: /Join with your phone/ }).click();
        await expect(page.locator('#remote-start')).toBeVisible({ timeout: 30_000 });
        return page;
    }
    const ann = await phone('Ann');
    const ben = await phone('Ben');
    await expect(host.locator('#roster')).toContainText('Ben', { timeout: 30_000 });

    await ann.locator('#start').click();
    await expect(ann.locator('#keys')).toBeVisible({ timeout: 30_000 });
    await expect(ben.locator('#keys')).toBeVisible({ timeout: 30_000 });

    // Ben's phone goes quiet: no heartbeat, no taps — and no close event
    await ben.evaluate(() => { window.hostConn.send = () => {}; });

    // Ann plays on, untouched (her net catches nothing, ~40s), while Ben is given up on (~28s after
    // he fell quiet). Whichever comes second ends the round: the results MUST arrive. Before the fix
    // Ann sat on "Rescue over. Waiting for the round to finish." for ever, waiting for a phone that
    // was never coming back.
    await expect(ann.locator('#results')).toBeVisible({ timeout: 150_000 });
    await expect(host.locator('#results')).toBeVisible();
});

test('a phone that dozed off before the restart is back in the race when it wakes', async ({ browser }) => {
    const tv = await browser.newPage({ viewport: TV });
    await tv.goto('/bouncingbabies.html');
    await tv.getByRole('button', { name: /Host the party on this TV/ }).first().click();
    await expect.poll(() => tv.evaluate(() => (typeof roomCode !== 'undefined' ? roomCode : null)), { timeout: 30_000 }).toMatch(/^[A-Z]{4}$/);
    const code = await tv.evaluate(() => roomCode);

    const join = async name => {
        const context = await browser.newContext({ viewport: PHONE });
        await context.addInitScript(() => localStorage.setItem('bouncingbabies-intro', 'off'));
        const page = await context.newPage();
        await page.goto('/bouncingbabies.html?room=' + code);
        await page.locator('input[placeholder="Enter name"]').first().fill(name);
        await page.getByRole('button', { name: /Join with your phone/ }).first().click();
        await expect.poll(() => tv.evaluate(() => connectedPlayers().map(p => p.name)), { timeout: 45_000 }).toContain(name);
        return page;
    };
    const ann = await join('Ann'), bo = await join('Bo');

    // Bo's phone goes quiet, long enough to count as gone, and the captain starts without them
    await bo.evaluate(() => stopHeartbeat());
    await expect.poll(() => tv.evaluate(() => connectedPlayers().map(p => p.name)), { timeout: 30_000 }).toEqual(['Ann']);
    await ann.locator('#start').click();
    await expect(tv.locator('#boards')).toContainText('Ann', { timeout: 30_000 });
    await expect(tv.locator('#boards')).not.toContainText('Bo');

    // it wakes: same seat, and into the round that is running
    await bo.evaluate(() => startHeartbeat(() => hostConn.send({ type: 'hb' })));
    await expect(bo.locator('#pad')).toBeVisible({ timeout: 30_000 });
    await expect(tv.locator('#boards')).toContainText('Bo', { timeout: 30_000 });
    for (const page of [tv, ann, bo]) await page.context().close();
});

test('a phone that hosts shows one invite and one roster, not two', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto('/bouncingbabies.html');
    await page.locator('.role-seg button').filter({ hasText: /Host here/ }).click();
    await page.locator('#pilot').fill('Dad');
    await page.locator('#host-play-btn').click();
    await expect(page.locator('#start')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: /Copy link/ })).toHaveCount(1);
    await expect(page.locator('#roster')).toContainText('Dad');
    await expect(page.locator('#brief-roster')).toBeHidden();
    await page.screenshot({ path: 'screenshots/bouncingbabies-host-lobby.png', fullPage: true });
});

test('a player with nobody to beat is told what they rescued, not that nobody saved any', async ({ page }) => {
    test.setTimeout(200_000);
    await page.setViewportSize(PHONE);
    await page.addInitScript(() => localStorage.setItem('bouncingbabies-intro', 'off'));
    await page.goto('/bouncingbabies.html');
    await page.locator('.role-seg button').filter({ hasText: /Host here/ }).click();
    await page.locator('#pilot').fill('Dad');
    await page.locator('#host-play-btn').click();
    await page.locator('#start').click({ timeout: 30_000 });
    await expect(page.locator('#keys')).toBeVisible({ timeout: 30_000 });
    // a good score on the board, then leave the net alone until the chances run out
    await page.evaluate(() => { H.players[0].score = 38; });
    await expect(page.locator('#results')).toBeVisible({ timeout: 150_000 });
    await expect(page.locator('#result-score')).toContainText(/Dad rescued \d\d/);
    await expect(page.locator('#result-score')).not.toContainText('Nobody');
});

test('a phone refreshed mid-rescue carries on where it was, not from the start', async ({ browser }) => {
    test.setTimeout(150_000);
    const tv = await browser.newPage({ viewport: TV });
    await tv.goto('/bouncingbabies.html');
    await tv.getByRole('button', { name: /Host the party on this TV/ }).first().click();
    await expect.poll(() => tv.evaluate(() => (typeof roomCode !== 'undefined' ? roomCode : null)), { timeout: 30_000 }).toMatch(/^[A-Z]{4}$/);
    const context = await browser.newContext({ viewport: PHONE });
    await context.addInitScript(() => localStorage.setItem('bouncingbabies-intro', 'off'));
    const ann = await context.newPage();
    await ann.goto('/bouncingbabies.html?room=' + await tv.evaluate(() => roomCode));
    await ann.locator('#pilot').fill('Ann');
    await ann.getByRole('button', { name: /Join with your phone/ }).first().click();
    await ann.locator('#start').click({ timeout: 30_000 });
    // leave the net alone until a chance has gone
    await expect(ann.locator('#scoreline')).toContainText(/Chances [1-4] /, { timeout: 60_000 });

    await ann.reload();
    await expect(ann.locator('#scoreline')).toContainText(/Chances \d/, { timeout: 45_000 });
    await expect(ann.locator('#scoreline')).not.toContainText('Chances 5');
    await context.close();
    await tv.close();
});
