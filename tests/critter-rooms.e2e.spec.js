// What the five critter games share, tried the hard way: a full room, a distant connection, a
// refreshed phone, and phones held sideways.
// Run:  npx playwright test tests/critter-rooms.e2e.spec.js
const { test, expect } = require('@playwright/test');
const { TV, PHONE } = require('./games');

test.describe.configure({ retries: 1 });
test.setTimeout(240_000);

const NAMES = ['Ann', 'Bo', 'Cy', 'Di', 'Ed', 'Flo'];
const GAMES = [
    { g: 'kaboomcritters', controls: '#throws .throw' },
    { g: 'puddlestomp', controls: '#stomp' },
    { g: 'thudorthrough', controls: '#doors .door' },
    { g: 'splintersprint', controls: '#doors .door' },
    { g: 'shareorsnatch', controls: '#acts [data-choice]' }
];
// every message takes this long to set off: a player a long way from the room
const lag = ms => `(() => {
    const send = RTCDataChannel.prototype.send;
    RTCDataChannel.prototype.send = function (data) { setTimeout(() => { try { send.call(this, data); } catch (_) {} }, ${ms}); };
})();`;

async function room(browser, g, names, { delay = 0 } = {}) {
    const errors = [], pages = [];
    const open = async (name, viewport) => {
        const context = await browser.newContext({ viewport });
        if (delay) await context.addInitScript(lag(delay));
        const page = await context.newPage();
        page.on('pageerror', e => errors.push(name + ': ' + e.message));
        pages.push(page);
        return page;
    };
    const tv = await open('tv', TV);
    await tv.goto(`/${g}.html`);
    await tv.getByRole('button', { name: /Host the party on this TV/ }).first().click();
    await expect.poll(() => tv.evaluate(() => (typeof roomCode !== 'undefined' ? roomCode : null)), { timeout: 30_000 }).toMatch(/^[A-Z]{4}$/);
    const code = await tv.evaluate(() => roomCode);
    const phones = [];
    for (const name of names) {
        const phone = await open(name, PHONE);
        await phone.goto(`/${g}.html?room=${code}`);
        await phone.locator('#pilot').fill(name);
        await phone.locator('#join-btn').click();
        await expect.poll(() => tv.evaluate(() => (typeof connectedPlayers === 'function' ? connectedPlayers().map(p => p.name) : [])), { timeout: 45_000 }).toContain(name);
        phones.push(phone);
    }
    await phones[0].locator('#start').click();
    const close = async () => { for (const page of pages) await page.context().close(); };
    return { tv, phones, errors, close };
}
const scores = tv => tv.evaluate(() => H.players.map(p => p.score));

for (const { g, controls } of GAMES) {
    test(`${g}: a full room of six phones all get to play`, async ({ browser }) => {
        const r = await room(browser, g, NAMES);
        for (const phone of r.phones) await expect(phone.locator(controls).first()).toBeVisible({ timeout: 45_000 });
        expect(await r.tv.evaluate(() => H.players.map(p => p.name).sort())).toEqual([...NAMES].sort());
        if (g === 'kaboomcritters') await expect(r.phones[5].locator(controls)).toHaveCount(5);
        await r.tv.screenshot({ path: `screenshots/${g}-six.png` });
        expect(r.errors).toEqual([]);
        await r.close();
    });

    test(`${g}: a refreshed phone walks straight back into its seat`, async ({ browser }) => {
        const r = await room(browser, g, NAMES.slice(0, 2));
        const [ann] = r.phones;
        await expect(ann.locator(controls).first()).toBeVisible({ timeout: 45_000 });
        await ann.reload();
        await expect(ann.locator(controls).first()).toBeVisible({ timeout: 45_000 });     // no typing, no tapping Join
        await expect(ann.locator('#menu')).toBeHidden();
        expect(await r.tv.evaluate(() => H.players.map(p => p.name))).toEqual(['Ann', 'Bo']);
        expect(await r.tv.evaluate(() => connectedPlayers().map(p => p.name).sort())).toEqual(['Ann', 'Bo']);
        expect(r.errors).toEqual([]);
        await r.close();
    });

    test(`${g}: a quarter of a second of lag each way still plays`, async ({ browser }) => {
        const r = await room(browser, g, NAMES.slice(0, 2), { delay: 250 });
        const [ann, bo] = r.phones;
        await expect(ann.locator(controls).first()).toBeVisible({ timeout: 45_000 });
        if (g === 'kaboomcritters') {
            const ready = page => page.locator(controls).isEnabled();
            await expect.poll(async () => await ready(ann) || await ready(bo), { timeout: 40_000 }).toBe(true);
            const [holder, other] = await ready(ann) ? [ann, bo] : [bo, ann];
            await holder.locator(controls).dispatchEvent('pointerdown');
            await expect(other.locator(controls)).toBeEnabled({ timeout: 10_000 });
        } else if (g === 'puddlestomp') {
            // judged on the phone, so distance must not cost a single beat
            await ann.waitForFunction(() => window.psRound());
            const marks = await ann.evaluate(() => new Promise(done => {
                const round = window.psRound(), button = document.getElementById('stomp');
                round.due.forEach(due => setTimeout(() => button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })), (round.from + due) * 1000 - performance.now()));
                setTimeout(() => done(window.psRound().marks), (round.from + round.due[round.due.length - 1]) * 1000 - performance.now() + 100);
            }));
            expect(marks.filter(m => m === 'perfect' || m === 'good').length).toBeGreaterThanOrEqual(marks.length - 1);
            await expect.poll(async () => (await scores(r.tv))[0], { timeout: 20_000 }).toBeGreaterThan(0);
        } else if (g === 'thudorthrough') {
            await expect(ann.locator(controls).first()).toBeEnabled({ timeout: 30_000 });
            await ann.locator(controls).nth(1).click();
            await expect(ann.locator('.door.on')).toHaveText(/Orange/, { timeout: 5_000 });
        } else if (g === 'splintersprint') {
            await expect(ann.locator('#turn')).toContainText('Wall 1', { timeout: 30_000 });
            await ann.locator(controls).nth(1).dispatchEvent('pointerdown');
            await expect(ann.locator('#turn')).toContainText(/Wall 2|Flat/, { timeout: 8_000 });
        } else {
            await ann.locator('[data-choice="share"]').click();
            await bo.locator('[data-choice="share"]').click();
            await expect.poll(() => scores(r.tv), { timeout: 20_000 }).toEqual([3, 3]);
        }
        expect(r.errors).toEqual([]);
        await r.close();
    });
}

for (const { g, controls } of GAMES) {
    test(`${g}: turned sideways after the game has started, and back again`, async ({ page }) => {
        await page.setViewportSize(PHONE);
        await page.goto(`/${g}.html?mode=playersimulation&players=6`);
        await expect(page.locator(controls).first()).toBeVisible({ timeout: 40_000 });
        const boxes = async () => Promise.all([page.locator('#stage'), ...await page.locator(controls).all()].map(item => item.boundingBox()));

        await page.setViewportSize({ width: 844, height: 340 });     // toolbars and all
        await page.evaluate(() => window.scrollTo(0, 0));
        await expect.poll(async () => { const [stage, first] = await boxes(); return first.x >= stage.x + stage.width - 1; }).toBe(true);   // beside, now
        for (const box of await boxes()) {
            expect(box.y + box.height).toBeLessThanOrEqual(340);
            expect(box.x + box.width).toBeLessThanOrEqual(844);
        }

        await page.setViewportSize(PHONE);
        await expect.poll(async () => { const [stage, first] = await boxes(); return first.y >= stage.y + stage.height - 1; }).toBe(true);  // and below again
    });
}
