// The Contraption in real browsers: a big screen, an operator and two crew phones in one PeerJS room,
// with the operator really clicking the machine.
// Run:  npx playwright test tests/contraption.e2e.spec.js
const { test, expect } = require('@playwright/test');

const TV = { width: 1280, height: 720 }, PHONE = { width: 390, height: 844 };
const IGNORE = /favicon|net::ERR|Failed to load resource|PeerJS|peerjs|ERR_INTERNET|GPU stall|WebGL|swiftshader/i;
test.describe.configure({ retries: 1 });
test.setTimeout(150_000);

const watch = (page, errors) => {
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !IGNORE.test(m.text())) errors.push('console: ' + m.text()); });
};
async function open(browser, size, url, errors) {
    const context = await browser.newContext({ viewport: size });
    const page = await context.newPage(); watch(page, errors);
    await page.goto(url);
    return page;
}
// click a thing in the 3D cabin, where it is on the screen
async function tap(page, id) {
    await expect.poll(() => page.evaluate(i => !!window.contraption.cabin?.screenOf(i), id), { timeout: 20_000, message: id }).toBe(true);
    await page.waitForTimeout(400);                          // one press is one press
    const p = await page.evaluate(i => window.contraption.cabin.screenOf(i), id);
    await page.mouse.click(p.x, p.y);
}

test('practice: clicking the machine works it, all the way home', async ({ page }) => {
    const errors = []; watch(page, errors);
    await page.setViewportSize(TV);
    await page.goto('/contraption.html?seed=5');
    await page.locator('#solo-btn').click();
    await expect.poll(() => page.evaluate(() => window.contraption.game.phase)).toBe('jump');
    await expect(page.locator('#practice .card').first()).toBeVisible();
    await page.screenshot({ path: 'screenshots/contraption-practice.png' });
    for (let i = 0; i < 80; i++) {
        const state = await page.evaluate(() => ({ phase: window.contraption.game.phase, move: window.contraption.next(), seq: window.contraption.game.seq }));
        if (state.phase === 'home') break;
        if (!state.move) { await page.evaluate(() => { window.contraption.game.wait = 0; }); await page.waitForTimeout(300); continue; }
        await tap(page, state.move);
        await expect.poll(() => page.evaluate(() => window.contraption.game.seq), { message: state.move }).toBeGreaterThan(state.seq);
    }
    expect(await page.evaluate(() => window.contraption.game.phase)).toBe('home');
    expect(await page.evaluate(() => window.contraption.game.mistakes), 'every click hit what it aimed at').toBe(0);
    await expect(page.locator('#log')).toContainText('ship’s log');
    expect(errors).toEqual([]);
});

test('a room: the TV never sees the machine, the crew read, the operator works', async ({ browser }) => {
    const errors = [];
    const tv = await open(browser, TV, '/contraption.html?brief=0', errors);
    await tv.locator('#tv-btn').click();
    await expect(tv.locator('#room-code')).toHaveText(/^[A-Z]{4}$/, { timeout: 30_000 });
    const code = await tv.locator('#room-code').textContent();
    const join = async (name, size) => {
        const p = await open(browser, size, `/contraption.html?room=${code}`, errors);
        await p.locator('#name').fill(name); await p.locator('#join-btn').click();
        await expect(p.locator('#lobby')).toBeVisible({ timeout: 30_000 });
        return p;
    };
    const op = await join('Sam', TV), ann = await join('Ann', PHONE), ben = await join('Ben', PHONE);
    await tv.screenshot({ path: 'screenshots/contraption-tv-lobby.png' });
    await op.locator('#claim-btn').click();
    await expect(op.locator('#enter-screen')).toBeVisible();
    await op.locator('#blots-btn').click();
    await expect(ann.locator('#blots-btn')).toContainText('OFF');
    await expect(tv.locator('#blots-btn')).toContainText('OFF');
    await op.locator('#blots-btn').click();
    await expect(ann.locator('#blots-btn')).toContainText('ON');
    await op.locator('#enter-screen').click();
    // torn-out words: the captain or operator switches it, everyone sees it
    await expect(ben.locator('#blots-btn')).toBeDisabled();
    await op.screenshot({ path: 'screenshots/contraption-lobby-switch.png' });
    await tap(op, 'depart');
    await expect(ann.locator('#pages .card').first()).toBeVisible({ timeout: 15_000 });
    await expect(ben.locator('#pages .card').first()).toBeVisible();
    await ann.screenshot({ path: 'screenshots/contraption-manual.png' });
    // tapping a fault's name shows only its pages (and any torn scraps); tapping again shows all
    const pages = () => ann.locator('#pages .card:not(.scrap)').count();
    const every = await pages(), kind = await tv.evaluate(() => window.contraption.game.faults[0].kind);
    const held = await ann.locator(`#pages .card.${kind}`).count();
    await ann.locator(`#lamps [data-kind="${kind}"]`).click();
    await expect.poll(pages).toBe(held);
    await ann.screenshot({ path: 'screenshots/contraption-manual-one.png' });
    await ann.locator(`#lamps [data-kind="${kind}"]`).click();
    await expect.poll(pages).toBe(every);
    await op.screenshot({ path: 'screenshots/contraption-cabin.png' });
    expect(await tv.evaluate(() => window.contraption.frame), 'no machine on the big screen').toBeNull();
    expect(await ann.evaluate(() => window.contraption.frame.machine), 'nor on a crew phone').toBeUndefined();
    expect(await op.evaluate(() => window.contraption.frame.sheets), 'and no manual in the machine').toBeUndefined();

    // a mistake reaches everybody
    const wrong = await tv.evaluate(() => window.contraption.wrong());
    await tap(op, wrong);
    await expect(ann.locator('#crew-top .strikes i.on')).toHaveCount(1);
    await expect(tv.locator('#tv-strikes i.on')).toHaveCount(1);
    await expect.poll(() => tv.evaluate(() => window.contraption.tv.news), { message: 'a news flash on the TV' }).not.toBe('');
    await tv.screenshot({ path: 'screenshots/contraption-tv-strike.png' });

    // and a fix, pressed by the operator, is made on the host
    for (let i = 0; i < 12; i++) {
        const move = await tv.evaluate(() => window.contraption.next());
        if (!move || await tv.evaluate(() => window.contraption.game.faults.some(f => f.fixed))) break;
        const seq = await tv.evaluate(() => window.contraption.game.seq);
        await tap(op, move);
        await expect.poll(() => tv.evaluate(() => window.contraption.game.seq), { message: move }).toBeGreaterThan(seq);
    }
    await expect(ben.locator('#lamps .done')).toHaveCount(1);

    await tv.evaluate(() => { window.contraption.game.time = 0.1; });
    await expect(ann.locator('#pages')).toContainText('DINOSAURS');
    await tv.waitForTimeout(1200);
    await tv.screenshot({ path: 'screenshots/contraption-tv-dino.png' });
    expect(errors).toEqual([]);
});

test('every new fault can be worked by clicking it, and draws', async ({ page }) => {
    test.setTimeout(300_000);
    const errors = []; watch(page, errors);
    await page.setViewportSize(TV);
    const kinds = ['stars', 'ballast', 'signal', 'copycat', 'tickets', 'compass', 'marsh', 'tea', 'stowaway', 'cogworks', 'tray', 'stars'];
    for (let n = 0; n < kinds.length; n += 2) {
        const pair = kinds.slice(n, n + 2);
        await page.goto(`/contraption.html?seed=6&puzzles=${pair}`);
        await page.locator('#solo-btn').click();
        await expect.poll(() => page.evaluate(() => window.contraption.game.faults.map(f => f.kind))).toEqual(pair);
        // with no graphics chip (this browser) the scenery shader takes a good ten seconds to get ready
        await expect.poll(() => page.evaluate(() => !!window.contraption.cabin?.screenOf(window.contraption.next())), { timeout: 40_000 }).toBe(true);
        await page.waitForTimeout(500);
        await page.screenshot({ path: `screenshots/contraption-${pair.join('-')}.png` });
        for (let i = 0; i < 40; i++) {
            const state = await page.evaluate(() => ({ jump: window.contraption.game.faults.every(f => f.fixed), move: window.contraption.next(), seq: window.contraption.game.seq }));
            if (state.jump || !state.move) break;
            await tap(page, state.move);
            await expect.poll(() => page.evaluate(() => window.contraption.game.seq), { message: state.move }).toBeGreaterThan(state.seq);
        }
        expect(await page.evaluate(() => window.contraption.game.faults.every(f => f.fixed)), pair.join()).toBe(true);
        expect(await page.evaluate(() => window.contraption.game.mistakes), pair.join()).toBe(0);
    }
    expect(errors).toEqual([]);
});
