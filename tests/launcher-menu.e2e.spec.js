// The launcher is a MENU, not a shelf: one game owns the stage, the rest are a rail you move
// along. These tests exist because a selector has states a card wall does not — a selection that
// can drift out of sync with the stage, keys that can stop working, a search that can hide the
// selected tile and leave nothing on screen.
//
// They also pin the two behaviours that are easy to lose in a redesign: modified clicks still
// belong to the browser (⌘-click opens a tab, it does not hijack), and the tiles are still real
// <a href> links so the rest of the suite can read them.
const { test, expect } = require('@playwright/test');

const DESK = { width: 1100, height: 900 };

async function stageOf(page) {
    return page.evaluate(() => ({
        name: document.getElementById('stage-name').textContent.trim(),
        href: document.getElementById('stage-play').getAttribute('href'),
        current: (document.querySelector('#rail a.game[aria-current="true"]') || {}).getAttribute
            ? document.querySelector('#rail a.game[aria-current="true"]').getAttribute('href') : null,
        tiles: document.querySelectorAll('#rail a.game').length,
        visible: document.querySelectorAll('#rail a.game:not(.hidden)').length,
        count: document.getElementById('menu-count').textContent.trim(),
    }));
}

test('the launcher opens on a game, with the rail and the stage agreeing', async ({ page }) => {
    await page.setViewportSize(DESK);
    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForTimeout(400);
    const s = await stageOf(page);
    expect(s.tiles, 'every game is on the rail').toBeGreaterThanOrEqual(19);
    expect(s.name.length, 'the stage names a game').toBeGreaterThan(2);
    expect(s.href, 'PLAY points at that game').toMatch(/\.html$/);
    expect(s.current, 'exactly one tile is current').toBe(s.href);
    expect(s.count, 'the count is honest').toBe(s.tiles + ' games');
    // the stage really is showing the current game's own copy
    const desc = await page.locator('#stage-desc').textContent();
    expect(desc.length, 'the stage carries the game’s description').toBeGreaterThan(30);
});

test('arrow keys move the selection and the stage follows', async ({ page }) => {
    await page.setViewportSize(DESK);
    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForTimeout(400);
    const first = await stageOf(page);
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(150);
    const second = await stageOf(page);
    expect(second.href, '→ moves to the next game').not.toBe(first.href);
    expect(second.name, 'and the stage follows it').not.toBe(first.name);
    expect(second.current, 'the current tile is the stage’s game').toBe(second.href);
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(150);
    expect((await stageOf(page)).href, '← goes back').toBe(first.href);
    // it wraps, because a rail has no ends
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(150);
    const wrapped = await stageOf(page);
    expect(wrapped.href, 'the rail wraps around').not.toBe(first.href);
    await page.keyboard.press('End');
    await page.waitForTimeout(150);
    expect((await stageOf(page)).current, 'End jumps to the last game')
        .toBe(await page.evaluate(() => [...document.querySelectorAll('#rail a.game')].pop().getAttribute('href')));
});

test('search narrows the rail and never leaves an empty stage', async ({ page }) => {
    await page.setViewportSize(DESK);
    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForTimeout(400);
    const all = await stageOf(page);
    await page.locator('#menu-search').fill('co-op');
    await page.waitForTimeout(250);
    const hit = await stageOf(page);
    expect(hit.visible, 'the rail is filtered').toBeLessThan(all.tiles);
    expect(hit.visible, 'something matches "co-op"').toBeGreaterThan(0);
    expect(hit.current, 'the selection moved to a visible game').not.toBeNull();
    expect((await page.locator('#rail a.game[aria-current="true"]').count()), 'one current tile').toBe(1);
    expect(hit.name, 'and the stage is not blank').not.toBe('');
    // nonsense matches nothing: the rail empties but the stage keeps the last game rather than
    // rendering an empty screen with a PLAY button pointing nowhere
    await page.locator('#menu-search').fill('zzzznothing');
    await page.waitForTimeout(250);
    const none = await stageOf(page);
    expect(none.visible).toBe(0);
    expect(none.href, 'PLAY still points somewhere real').toMatch(/\.html$/);
    await page.locator('#menu-search').fill('');
    await page.waitForTimeout(250);
    expect((await stageOf(page)).visible, 'clearing the search brings them all back').toBe(all.tiles);
});

test('a tap selects, a second tap plays, and modified clicks are left to the browser', async ({ page }) => {
    await page.setViewportSize(DESK);
    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForTimeout(400);
    const tile = page.locator('#rail a.game').nth(4);
    const href = await tile.getAttribute('href');
    await tile.click();
    await page.waitForTimeout(200);
    expect(page.url(), 'the first tap only selects').toContain('/index.html');
    expect((await stageOf(page)).href, 'and the stage moved to it').toBe(href);
    // A modified click must be left to the BROWSER (⌘-click opens a tab; ctrl-click does the
    // same on Windows). Asserting on real tab creation is platform-dependent — on macOS
    // ctrl-click is a context menu — so this asserts the actual contract: we do not
    // preventDefault a modified click, and we DO take a plain one.
    const prevented = await page.evaluate(() => {
        const a = document.querySelectorAll('#rail a.game')[4];
        const send = mods => {
            const ev = new MouseEvent('click', Object.assign({ bubbles: true, cancelable: true }, mods));
            a.dispatchEvent(ev);
            return ev.defaultPrevented;
        };
        return { modified: send({ ctrlKey: true }), meta: send({ metaKey: true }), plain: send({}) };
    });
    expect(prevented.modified, 'ctrl-click is left to the browser').toBe(false);
    expect(prevented.meta, '⌘-click is left to the browser').toBe(false);
    expect(prevented.plain, 'a plain click is the menu’s').toBe(true);
    expect(page.url(), 'and this page has not moved').toContain('/index.html');
});

test('the menu remembers where you were, and PLAY opens that game', async ({ page }) => {
    await page.setViewportSize(DESK);
    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForTimeout(400);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(200);
    const chosen = await stageOf(page);
    await page.reload({ waitUntil: 'load' });
    await page.waitForTimeout(400);
    expect((await stageOf(page)).href, 'the launcher returns to the last game you looked at')
        .toBe(chosen.href);
    await Promise.all([page.waitForURL(/\.html/, { timeout: 10_000 }), page.locator('#stage-play').click()]);
    expect(page.url(), 'PLAY opens it').toContain(chosen.href.replace('.html', ''));
});

test('simulation buttons follow the selected game and open their own mode from the keyboard', async ({ page }) => {
    await page.goto('/index.html');
    const search = page.locator('#menu-search');
    const modes = page.locator('#stage-sims a');
    await search.fill('Letter Storm');
    await expect(modes).toHaveCount(2);
    await expect(modes.nth(1)).toHaveAttribute('href', 'letterstorm.html?mode=playersimulation');

    await search.fill('Sky Kid');          // a game with no simulation to offer
    await expect(modes).toHaveCount(0);

    await search.fill('Slipstream');
    await expect(modes).toHaveCount(2);
    const drive = page.getByRole('link', { name: 'Test drive for SLIPSTREAM' });
    await drive.focus();
    await drive.press('Enter');
    await expect(page).toHaveURL(/slipstream\.html\?mode=drive$/);
});
