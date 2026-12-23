// Cross-cutting tests: the things common.js promises EVERY game, checked against every
// game, so one game quietly dropping the shared core can't go unnoticed.
//
// The per-game specs prove their own rules; this one proves the shared furniture — the
// control strip, the day/night theme, the shared name, the focus-preserving render, and
// that every attract mode actually plays itself.
//
// Run:  npx playwright test tests/shared.e2e.spec.js

const { test, expect } = require('@playwright/test');

const PHONE = { width: 390, height: 844 };
const TV = { width: 1920, height: 1080 };

const GAMES = [
    'letterstorm', 'familytrivia', 'fibbers', 'doodleparty', 'oddsheep', 'herdmind',
    'categoryclash', 'bestguess', 'brokenpencil', 'moonlightvillage', 'goinggone',
    'bingo', 'liarsdice', 'cornerthemarket', 'ticktacktoe', 'rockpaperscissors',
    'lastlaugh', 'buzzin', 'plumptrek', 'kingscorner', 'blackjack', 'gofish', 'idoubtit', 'lastcard',
];
// noise we don't care about (offline broker, missing favicon, …)
const IGNORE = /favicon|net::ERR|Failed to load resource|PeerJS|peerjs|ERR_INTERNET/i;

// ── the control strip, on every game and the launcher ─────────────────────────
for (const g of [...GAMES, 'index']) {
    test(`${g}: the shared control strip is mounted`, async ({ page }) => {
        await page.goto(`/${g}.html`, { waitUntil: 'load' });
        await expect(page.locator('#game-controls')).toBeVisible();
        // fullscreen and day/night come from common.js; music/sound are the game's own
        await expect(page.locator('#btn-fullscreen')).toBeVisible();
        await expect(page.locator('#theme-btn')).toBeVisible();
        // and nothing is in a room yet, so no connection badge
        await expect(page.locator('#btn-relay')).toHaveCount(0);
    });
}

// ── prefs really are shared between games ─────────────────────────────────────
test('day/night: chosen in one game, honoured in another', async ({ page }) => {
    await page.goto('/bingo.html', { waitUntil: 'load' });
    const startedDark = await page.evaluate(() => !document.body.classList.contains('day'));
    expect(startedDark, 'dark is the default').toBe(true);

    await page.locator('#theme-btn').click();
    await expect.poll(() => page.evaluate(() => document.body.classList.contains('day'))).toBe(true);
    expect(await page.evaluate(() => localStorage.getItem('games-theme'))).toBe('day');

    // a completely different game, same browser → still light
    await page.goto('/plumptrek.html', { waitUntil: 'load' });
    await expect.poll(() => page.evaluate(() => document.body.classList.contains('day'))).toBe(true);

    // and back again
    await page.locator('#theme-btn').click();
    await page.goto('/fibbers.html', { waitUntil: 'load' });
    await expect.poll(() => page.evaluate(() => document.body.classList.contains('day'))).toBe(false);
});

test('your name follows you from game to game', async ({ page }) => {
    await page.goto('/herdmind.html', { waitUntil: 'load' });
    await page.locator('input[data-save-name]').first().fill('Ottoline');
    await expect.poll(() => page.evaluate(() => localStorage.getItem('games-name'))).toBe('Ottoline');

    for (const g of ['plumptrek', 'bingo', 'lastlaugh']) {
        await page.goto(`/${g}.html`, { waitUntil: 'load' });
        await expect(page.locator('input[data-save-name]').first()).toHaveValue('Ottoline', { timeout: 10_000 });
    }
});

test('every game exposes a name input wired to the shared key', async ({ page }) => {
    for (const g of GAMES) {
        await page.goto(`/${g}.html`, { waitUntil: 'load' });
        const n = await page.locator('input[data-save-name]').count();
        expect(n, `${g} has a data-save-name input`).toBeGreaterThan(0);
    }
});

// ── setHTML: a re-render must not strand the on-screen keyboard ───────────────
test('re-rendering keeps focus and the caret in the field you were typing in', async ({ page }) => {
    await page.goto('/plumptrek.html', { waitUntil: 'load' });
    const input = page.locator('input[data-save-name]').first();
    await input.click();
    await input.fill('Neil');
    await input.evaluate(el => el.setSelectionRange(2, 2));     // caret mid-word

    // force the kind of re-render a lobby update causes while you're still typing
    await page.evaluate(() => render());
    await expect.poll(() => page.evaluate(() => document.activeElement && document.activeElement.hasAttribute('data-save-name')))
        .toBe(true);
    const caret = await page.evaluate(() => document.activeElement.selectionStart);
    expect(caret, 'caret preserved across the swap').toBe(2);
    expect(await page.evaluate(() => document.activeElement.value)).toBe('Neil');
});

test('setHTML leaves focus alone when the field is gone after the swap', async ({ page }) => {
    await page.goto('/bingo.html', { waitUntil: 'load' });
    await page.locator('input[data-save-name]').first().click();
    // swap in markup with no inputs at all — must not throw, must not keep phantom focus
    await page.evaluate(() => setHTML(document.getElementById('app'), '<div class="card">nothing here</div>'));
    expect(await page.evaluate(() => document.activeElement.tagName)).not.toBe('INPUT');
    await expect(page.locator('.card')).toContainText('nothing here');
});

// ── the attract modes: every game plays itself without falling over ───────────
for (const g of GAMES) {
    test(`${g}: the self-playing demo runs clean`, async ({ browser }) => {
        const page = await browser.newPage({ viewport: TV });
        const errors = [];
        page.on('pageerror', e => errors.push('pageerror: ' + e.message));
        page.on('console', m => { if (m.type() === 'error' && !IGNORE.test(m.text())) errors.push('console: ' + m.text()); });

        await page.goto(`/${g}.html?mode=tvsimulation&players=4`, { waitUntil: 'load' });
        await page.waitForTimeout(6000);                        // let it actually play a bit

        // something is on screen, and it isn't the home screen
        const app = await page.evaluate(() => {
            const el = document.getElementById('app');
            return { len: el ? el.innerHTML.length : 0, ui: typeof ui === 'string' ? ui : '?' };
        });
        expect(app.len, `${g} rendered something`).toBeGreaterThan(200);
        expect(app.ui, `${g} left the home screen`).not.toBe('home');
        expect(errors, `${g} demo errors:\n${errors.join('\n')}`).toEqual([]);
        await page.close();
    });
}

// ── the launcher ──────────────────────────────────────────────────────────────
test('every launcher card points at a game that exists and loads', async ({ page }) => {
    await page.goto('/index.html', { waitUntil: 'load' });
    const hrefs = await page.locator('a.game').evaluateAll(as => as.map(a => a.getAttribute('href')));
    expect(hrefs.length).toBeGreaterThanOrEqual(19);
    for (const href of hrefs) {
        const res = await page.request.get('/' + href);
        expect(res.status(), `${href} loads`).toBe(200);
    }
});

test('a new device is a phone: the launcher opens on Join games', async ({ browser }) => {
    // Most first visits are somebody's phone, and a phone is here to play. (It defaulted to
    // "Big screen" for a while on the theory that it assumed least about you — the guess was
    // about the hardware, and it was wrong: it asked a phone for a name and a face before it
    // had any use for them.)
    //
    // The default is still a STARTING POINT, not a choice: shown on the switch, not written to
    // storage. Writing it would re-arrange the home screen of all 29 games for a device that has
    // said nothing yet. Two things DO write it — a tap on the switch, and a ?room= link, which
    // is the next test.
    const ctx = await browser.newContext({ viewport: { width: 900, height: 900 } });
    const page = await ctx.newPage();
    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForTimeout(400);

    const first = await page.evaluate(() => ({
        role: window.effectiveRole(),
        stored: localStorage.getItem('games-role'),
        visible: !!document.getElementById('profile-strip').offsetParent,
        on: [...document.querySelectorAll('.role-seg button.on')].map(b => b.textContent.trim()),
        // the profile strip must sit BELOW the device switch, not above it
        order: [...document.querySelectorAll('body > *')].map(e => e.id || e.className).filter(Boolean),
    }));
    expect(first.role, 'a first visit is a joining device').toBe('player');
    expect(first.stored, 'and that is not written down as a choice').toBeNull();
    expect(first.visible, 'so the You strip is offered straight away').toBe(true);
    expect(first.on, 'the switch shows Join games as the current device').toEqual(['📱 Join games']);
    expect(first.order.indexOf('role-slot'), 'the device switch still comes first')
        .toBeLessThan(first.order.indexOf('profile-strip'));

    // choosing the TV role hides "You" again and commits the choice
    await page.getByRole('button', { name: /Big screen/ }).click();
    await page.waitForTimeout(250);
    const tv = await page.evaluate(() => ({
        stored: localStorage.getItem('games-role'),
        visible: !!document.getElementById('profile-strip').offsetParent,
    }));
    expect(tv.stored, 'a tap is what commits a role').toBe('tv');
    expect(tv.visible, 'a television is not asked for a name or a face').toBe(false);
    await ctx.close();
});

test('a ?room= link is a join intent, and it overrules a remembered role', async ({ browser }) => {
    // Somebody handed you a code and told you to get in. There is nothing ambiguous about that,
    // so the role is SET to player — not merely displayed. This is the one signal strong enough
    // to overrule a device that had declared itself a TV, and it covers liarsdice's ?join= too.
    const ctx = await browser.newContext({ viewport: { width: 900, height: 900 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('games-role', 'tv'); } catch (e) {} });
    const page = await ctx.newPage();
    await page.goto('/index.html?room=ABCD', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => localStorage.getItem('games-role')),
        'the room link rewrote the remembered role').toBe('player');
    expect(await page.evaluate(() => window.effectiveRole())).toBe('player');
    expect(await page.evaluate(() => !!document.getElementById('profile-strip').offsetParent),
        'and the name and face are offered, because you are about to join').toBe(true);
    await ctx.close();

    // …and it does the same inside a game, before the game reads the role
    const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx2.addInitScript(() => { try { localStorage.setItem('games-role', 'tv'); } catch (e) {} });
    const page2 = await ctx2.newPage();
    await page2.goto('/fibbers.html?room=QWER', { waitUntil: 'domcontentloaded' });
    await page2.waitForTimeout(600);
    expect(await page2.evaluate(() => localStorage.getItem('games-role')),
        'a game opened from a room link is a joining device').toBe('player');
    await ctx2.close();

    // a device that simply prefers being a TV keeps that preference when no link is involved
    const ctx3 = await browser.newContext({ viewport: { width: 900, height: 900 } });
    await ctx3.addInitScript(() => { try { localStorage.setItem('games-role', 'tv'); } catch (e) {} });
    const page3 = await ctx3.newPage();
    await page3.goto('/index.html', { waitUntil: 'load' });
    await page3.waitForTimeout(400);
    expect(await page3.evaluate(() => window.effectiveRole()), 'no link, no reset').toBe('tv');
    await ctx3.close();
});

test('the launcher credits its inspirations and carries the disclaimer', async ({ page }) => {
    await page.goto('/index.html', { waitUntil: 'load' });
    const inspo = await page.locator('.inspo').count();
    expect(inspo, 'the inspired games say so').toBeGreaterThanOrEqual(13);
    await expect(page.locator('.foot .tm')).toContainText('Not affiliated');
    await expect(page.locator('.foot .tm')).toContainText('trademarks');
});

// iPhone Safari has no fullscreen API for a page, so the ⛶ button must not be offered there (it used to
// do nothing, silently). Where the API exists but the browser refuses, the player is told.
test('fullscreen: hidden where the browser cannot do it, explained where it refuses', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await page.addInitScript(() => { delete Element.prototype.requestFullscreen; delete Element.prototype.webkitRequestFullscreen; });
    await page.goto('/bouncingbabies.html', { waitUntil: 'load' });
    await expect(page.locator('#game-controls')).toBeVisible();
    await expect(page.locator('#btn-fullscreen'), 'no API, no button').toHaveCount(0);
    await ctx.close();

    const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const p2 = await ctx2.newPage();
    await p2.addInitScript(() => { Element.prototype.requestFullscreen = () => Promise.reject(new TypeError('denied')); });
    await p2.goto('/bouncingbabies.html', { waitUntil: 'load' });
    await p2.locator('#btn-fullscreen').click();
    await expect(p2.locator('#relay-note'), 'a refusal is explained, not swallowed').toContainText(/fullscreen/i);
    await ctx2.close();
});
