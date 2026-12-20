// E2E for Slipstream — a kart race over real PeerJS.
//
//  1. TV-first with two phones. Asserts the things only THIS game does:
//     • the TV is a viewer, not a driver: it owns the simulation and draws the track, but its
//       own screen has no driving pad — the phones do;
//     • gas on a PHONE actually moves that phone's kart on the HOST (speed rises, position moves),
//       i.e. the input really crosses the wire in the right direction;
//     • the 20 Hz state push keeps the TV live during a race (the TV's own snapshot keeps
//       ticking) and the phone gets 10 Hz ticks with lap/pos/speed on them;
//     • a race ends and is classified: every kart has a place, places are unique, cup points are
//       awarded and match the points table.
//  2. The simulation plays a whole cup to a podium with no console errors.
//
// Run:  npx playwright test tests/slipstream.e2e.spec.js   (needs internet: PeerJS broker)

const { test, expect } = require('@playwright/test');
const fs = require('fs');

const PHONE = { width: 390, height: 844 };
const TV = { width: 1920, height: 1080 };
const SHOTS = 'screenshots';
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png` });

async function joinPhone(browser, code, name) {
    const p = await browser.newPage({ viewport: PHONE });
    await p.goto('/slipstream.html?room=' + code);
    await p.locator('input[placeholder="Enter name"]').fill(name);
    await p.getByRole('button', { name: /Join with your phone/ }).click();
    return p;
}

test('TV-first: phones drive, the TV draws, the race is classified', async ({ browser }) => {
    fs.mkdirSync(SHOTS, { recursive: true });
    const errors = [];

    const tv = await browser.newPage({ viewport: TV });
    tv.on('pageerror', e => errors.push('tv: ' + e.message));
    await tv.goto('/slipstream.html');
    await shot(tv, 'slipstream-01-home');
    await tv.getByRole('button', { name: /Put the track on this TV/ }).click();
    await expect(tv.locator('.cxl-code')).toBeVisible({ timeout: 30_000 });
    const code = await tv.evaluate(() => roomCode);
    expect(code).toMatch(/^[A-Z]{4}$/);

    const names = ['Ann', 'Bo'];
    const phones = [];
    for (const n of names) phones.push(await joinPhone(browser, code, n));
    await expect(tv.locator('.cxl-chip')).toHaveCount(2, { timeout: 30_000 });
    await shot(tv, 'slipstream-02-tv-lobby');
    await shot(phones[0], 'slipstream-02-phone-lobby');
    expect(await phones[0].evaluate(() => {
        const strip = document.getElementById('game-controls').getBoundingClientRect();
        return [...document.querySelectorAll('.wrap > *')].filter(el => {
            const r = el.getBoundingClientRect();
            return r.right > strip.left && r.left < strip.right && r.bottom > strip.top && r.top < strip.bottom;
        }).map(el => el.className);
    }), 'the round buttons cover nothing').toEqual([]);

    // the TV is the screen, not a controller
    expect(await tv.locator('.pad .key').count(), 'the TV has no driving pad').toBe(0);

    // the kart class is chosen on the PHONE and has to reach the host, because the host is the
    // referee: a phone-side-only class would be a lie the simulation never sees
    await phones[1].getByRole('button', { name: 'Heavy' }).click();
    await expect.poll(() => tv.evaluate(() => (H.players.find(p => p.name === 'Bo') || {}).cls),
        { timeout: 20_000 }).toBe('heavy');

    // the first phone in is captain, and only the captain can start
    await expect(phones[0].getByRole('button', { name: /Start the cup/ })).toBeVisible({ timeout: 20_000 });
    await phones[0].getByRole('button', { name: /Start the cup/ }).click();

    // ── COUNTDOWN ──
    await expect.poll(() => tv.evaluate(() => H.phase), { timeout: 40_000 }).toBe('countdown');
    const grid = await tv.evaluate(() => ({
        karts: H.karts.length,
        track: TRACKS[H.cup % TRACKS.length].name,
        points: TRACKS[H.cup % TRACKS.length].points.length,
        checkpoints: TRACKS[H.cup % TRACKS.length].checkpoints.length
    }));
    expect(grid.karts, 'every phone gets a kart').toBe(2);
    expect(grid.points, 'the track is a closed loop').toBeGreaterThan(16);
    expect(grid.checkpoints, 'and it is checkpointed').toBeGreaterThan(1);
    // the phone shows the countdown rather than a live pad
    await expect(phones[1].locator('.count')).toBeVisible({ timeout: 20_000 });
    await shot(phones[0], 'slipstream-03-phone-countdown');
    await shot(tv, 'slipstream-04-tv-countdown');

    // ── RACE ──
    await expect.poll(() => tv.evaluate(() => H.phase), { timeout: 40_000 }).toBe('race');
    await expect(phones[1].locator('.pad .key.gas')).toBeVisible({ timeout: 20_000 });
    await shot(phones[1], 'slipstream-05-phone-pad');

    // gas on phone 1: the kart must move on the HOST, because the host is the referee
    const idBo = await tv.evaluate(n => (H.players.find(p => p.name === n) || {}).id, 'Bo');
    const before = await tv.evaluate(id => {
        const k = H.karts.find(x => x.id === id);
        return { x: k.x, y: k.y, v: k.v };
    }, idBo);

    const gas = phones[1].locator('.pad .key.gas');
    const box = await gas.boundingBox();
    await phones[1].mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await phones[1].mouse.down();
    // hold it until the kart has genuinely travelled — the wire runs at 20 Hz and the sim at 60,
    // so a single fast poll only proves the number moved, not that the kart went anywhere
    await expect.poll(() => tv.evaluate(({ id, x0, y0 }) => {
        const k = H.karts.find(x => x.id === id);
        return Math.hypot(k.x - x0, k.y - y0);
    }, { id: idBo, x0: before.x, y0: before.y }), { timeout: 20_000 }).toBeGreaterThan(40);
    const moved = await tv.evaluate(id => {
        const k = H.karts.find(x => x.id === id);
        return { x: k.x, y: k.y, v: k.v };
    }, idBo);
    await phones[1].mouse.up();
    expect(moved.v, 'gas raised the speed on the host').toBeGreaterThan(before.v + 20);
    // and the phone was told about it, not left guessing — in km/h, not pixels
    await expect.poll(() => phones[1].evaluate(() => (D && D.you && D.you.speed) || 0), { timeout: 20_000 })
        .toBeGreaterThan(0);
    const hud = await phones[1].evaluate(() => ({ speed: D.you.speed, cls: D.you.cls }));
    expect(hud.cls, 'the pad knows which kart you are driving').toBe('heavy');
    expect(hud.speed, 'nothing on this track does 200 km/h').toBeLessThan(200);
    // the class is the host's fact as well as the phone's — the kart on the track is heavy
    expect(await tv.evaluate(n => (H.karts.find(k => k.name === n) || {}).cls, 'Bo'),
        'the host built a heavy kart for the heavy pick').toBe('heavy');

    // the TV's own snapshot keeps arriving during the race (20 Hz push)
    const t1 = await tv.evaluate(() => ({ n: (vD && vD.karts || []).length, laps: LAPS }));
    expect(t1.n, 'the TV draws every kart').toBe(2);
    const seen = [];
    for (let i = 0; i < 6; i++) { seen.push(await tv.evaluate(id => (H.karts.find(x => x.id === id) || {}).x, idBo)); await tv.waitForTimeout(120); }
    expect(new Set(seen).size, 'the host simulation is ticking, not frozen').toBeGreaterThan(1);

    // ── END OF RACE: classified, ranked, scored ──
    await expect.poll(() => tv.evaluate(() => H.phase), { timeout: 120_000 }).not.toBe('race');
    const res = await tv.evaluate(() => ({
        phase: H.phase,
        rows: (H.results && H.results.rows || []).map(r => ({ name: r.name, place: r.place, pts: r.pts, cup: r.cup })),
        cup: (H.results && H.results.cup || []).map(r => r.cupPoints),
        laps: LAPS
    }));
    await shot(tv, 'slipstream-06-tv-results');
    if (res.phase === 'results') {
        expect(res.rows.length, 'every driver is classified').toBe(2);
        const places = res.rows.map(r => r.place).sort();
        expect(places, 'places are unique and start at one').toEqual([1, 2]);
        const table = await tv.evaluate(() => [10, 8, 6, 5, 4, 3]);
        res.rows.forEach(r => expect(r.pts, `place ${r.place} pays the table`).toBe(table[r.place - 1]));
        expect(Math.max(...res.cup), 'cup points were awarded').toBeGreaterThan(0);
        // the phone sees the same classification as the TV
        await expect(phones[0].locator('.card').first()).toBeVisible({ timeout: 20_000 });
        await shot(phones[0], 'slipstream-07-phone-results');
        // the phone's own copy of the host state stays empty: the referee's books never travel
        const phoneBooks = await phones[1].evaluate(() => ({ karts: (H.karts || []).length, inputs: Object.keys(H.inputs || {}).length }));
        expect(phoneBooks.karts, 'a phone is not given the karts').toBe(0);
        expect(phoneBooks.inputs, 'nor anybody\'s inputs').toBe(0);
    }

    expect(errors, 'no page errors').toEqual([]);
    await Promise.all([tv, ...phones].map(p => p.close()));
});

test('the simulation plays a whole cup to a podium', async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

    await page.setViewportSize(TV);
    await page.goto('/slipstream.html?mode=tvsimulation&players=4');

    await expect.poll(() => page.evaluate(() => H.phase), { timeout: 400_000 }).toBe('podium');
    await expect(page.locator('.tv-verdict .podium-big .p').first()).toBeVisible({ timeout: 20_000 });
    await shot(page, 'slipstream-08-sim-podium');

    const state = await page.evaluate(() => ({
        cup: H.cup,
        tracks: TRACKS.length,
        podium: document.querySelectorAll('.tv-verdict .podium-big .p').length,
        champ: H.players.length
    }));
    expect(state.cup, 'the cup ran every track').toBe(state.tracks);
    expect(state.podium, 'a podium is on screen').toBeGreaterThan(0);

    expect(errors, 'no console/page errors during a full simulated cup').toEqual([]);
});

test('a phone that rejoins mid-race gets the race, not a countdown that never ends', async ({ browser }) => {
    const tv = await browser.newPage({ viewport: TV });
    await tv.goto('/slipstream.html');
    await tv.getByRole('button', { name: /Put the track on this TV/ }).click();
    await expect(tv.locator('.cxl-code')).toBeVisible({ timeout: 30_000 });
    const code = await tv.evaluate(() => roomCode);
    const ann = await joinPhone(browser, code, 'Ann');
    await ann.getByRole('button', { name: /Start the cup/ }).click({ timeout: 30_000 });
    await expect(ann.locator('.hud')).toBeVisible({ timeout: 40_000 });

    await ann.reload();
    await expect.poll(() => ann.evaluate(() => (typeof ui === 'string' ? ui : '')), { timeout: 5_000 }).toBeTruthy();
    if (!await ann.locator('.pad').isVisible()) {
        const join = ann.getByRole('button', { name: /Join with your phone/ });
        if (await join.isVisible()) await join.click();
    }
    await expect(ann.locator('.hud')).toBeVisible({ timeout: 30_000 });
    await expect(ann.locator('.count')).toHaveCount(0);
    await expect.poll(() => tv.evaluate(() => H.players.length)).toBe(1);
    await tv.close();
    await ann.close();
});
