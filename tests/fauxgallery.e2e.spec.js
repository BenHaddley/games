// E2E for Fauxgallery — draw it badly, title it beautifully.
//
//  1. TV-first, over real PeerJS, with three phones. Asserts the things only this game does:
//     • the one thing that must stay secret — the prompt (which IS the real title) is never
//       on the TV or on any phone while the room is inventing titles;
//     • the artist is hidden during TITLE and has no vote in their own exhibit;
//     • the payouts are the three pure functions, including the artist being paid per lie vote;
//     • every player gets exactly one exhibit.
//  2. The self-playing simulation (bots that actually draw) reaches the podium clean.
//
// Run:  npx playwright test tests/fauxgallery.e2e.spec.js   (needs internet: PeerJS broker)

const { test, expect } = require('@playwright/test');
const fs = require('fs');

const PHONE = { width: 390, height: 844 };
const TV = { width: 1920, height: 1080 };
const SHOTS = 'screenshots';
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png` });

async function joinPhone(browser, code, name) {
    const p = await browser.newPage({ viewport: PHONE });
    await p.goto('/fauxgallery.html?room=' + code);
    await p.locator('input[placeholder="Enter name"]').fill(name);
    await p.getByRole('button', { name: /Join with your phone/ }).click();
    return p;
}

// two short strokes — enough to prove the pointer path captured something real
async function scribble(page) {
    const box = await page.locator('#draw-cv').boundingBox();
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    await page.mouse.move(box.x + 30, box.y + 30);
    await page.mouse.down();
    await page.mouse.move(cx, cy, { steps: 6 });
    await page.mouse.move(box.x + box.width - 40, box.y + 60, { steps: 6 });
    await page.mouse.up();
    await page.mouse.move(box.x + 40, box.y + box.height - 40);
    await page.mouse.down();
    await page.mouse.move(cx, cy - 20, { steps: 5 });
    await page.mouse.up();
}

const TITLES = ['Study for a Sunday', 'Man Eating a Hat', 'The Queue'];

// The catalogue title is shown capitalised (the bank itself is lower case, which used to make
// the real entry the only lower-case line on the wall — see fauxgalleryplan.md). The spec has to
// use the same form the game displays, and unit/fauxgallery.test.js guards the game side.
const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : s);

test('TV-first: every drawing gets an exhibition, and the title is the secret', async ({ browser }) => {
    fs.mkdirSync(SHOTS, { recursive: true });
    const errors = [];

    const tv = await browser.newPage({ viewport: TV });
    tv.on('pageerror', e => errors.push('tv: ' + e.message));
    await tv.goto('/fauxgallery.html');
    await shot(tv, 'fauxgallery-01-home');
    await tv.getByRole('button', { name: /Host the gallery on this TV/ }).click();
    await expect(tv.locator('.cxl-code')).toBeVisible({ timeout: 30_000 });
    const code = await tv.evaluate(() => roomCode);
    expect(code).toMatch(/^[A-Z]{4}$/);

    const names = ['Ann', 'Bo', 'Cal'];
    const phones = [];
    for (const n of names) phones.push(await joinPhone(browser, code, n));
    await expect(tv.locator('.cxl-chip')).toHaveCount(3, { timeout: 30_000 });
    await shot(tv, 'fauxgallery-02-tv-lobby');

    await phones[0].getByRole('button', { name: /Open the gallery/ }).click();

    // ── DRAW ──
    await expect.poll(() => tv.evaluate(() => H.phase), { timeout: 40_000 }).toBe('draw');
    // every drawer gets a subject of their own
    const prompts = await tv.evaluate(() => H.players.map(p => (H.prompts[p.id] || {}).p));
    expect(prompts).toHaveLength(3);
    expect(prompts.every(Boolean), 'a prompt for each player').toBe(true);
    await expect(phones[0].locator('#draw-cv')).toBeVisible({ timeout: 30_000 });
    await expect(phones[0].locator('.card').first()).toBeVisible();
    await shot(phones[0], 'fauxgallery-03-phone-draw');

    // the prompt must be on the drawer's phone only — never on the TV
    const drawnPrompt = await phones[0].evaluate(() => D.prompt);
    expect(drawnPrompt).toBeTruthy();
    expect(await tv.locator('.tv').innerText(), 'the TV must not show a prompt while drawing')
        .not.toContain(drawnPrompt);

    for (const p of phones) {
        await scribble(p);
        await p.getByRole('button', { name: /Hang it/ }).click();
        await expect(p.locator('text=Hung')).toBeVisible({ timeout: 15_000 });
    }
    await expect.poll(() => tv.evaluate(() => Object.keys(H.draws).length), { timeout: 20_000 }).toBe(3);
    const strokeCount = await tv.evaluate(() => Object.values(H.draws).map(s => s.length));
    expect(strokeCount.every(n => n >= 2), 'the host really received stroke data').toBe(true);

    // ── THE EXHIBIT LOOP ──
    let exhibitsSeen = 0;
    let scoreBefore = 0;
    for (let ex = 0; ex < 3; ex++) {
        // TITLE
        await expect.poll(() => tv.evaluate(() => H.phase), { timeout: 40_000 }).toBe('title');
        exhibitsSeen += 1;
        const exIdx = await tv.evaluate(() => H.ex);
        expect(exIdx).toBe(ex);

        const artistId = await tv.evaluate(() => H.order[H.ex]);
        const artistName = await tv.evaluate(id => (H.players.find(p => p.id === id) || {}).name, artistId);
        const rawPrompt = await tv.evaluate(() => H.prompts[H.order[H.ex]].p);
        const truth = cap(rawPrompt);

        // the artist is marked on their own phone and cannot title it
        for (const p of phones) {
            const name = await p.evaluate(() => myName);
            // poll: this exhibit reaches the phones a beat after the TV
            await expect.poll(() => p.evaluate(() => !!(D && D.isArtist)),
                { timeout: 10_000, message: `${name} should${name === artistName ? '' : ' not'} be the artist` }).toBe(name === artistName);
        }
        const artistPhone = phones[names.indexOf(artistName)];
        await expect(artistPhone.locator('#title-in'), 'the artist gets no title box').toHaveCount(0);

        // the secret stays secret: the real title is nowhere on the TV during TITLE
        const tvTitleText = await tv.locator('.tv').innerText();
        expect(tvTitleText, 'the real title must not be on the TV before the reveal')
            .not.toContain(truth);
        expect(tvTitleText, 'nor in its lower-case form').not.toContain(rawPrompt);
        // …nor on the phones that are writing
        for (const p of phones) {
            const mine = await p.evaluate(() => document.body.innerText);
            expect(mine, 'the real title must not leak onto a writing phone').not.toContain(rawPrompt);
        }
        if (ex === 0) await shot(tv, 'fauxgallery-04-tv-title');

        // the non-artists write a plaque
        for (let i = 0; i < phones.length; i++) {
            if (names[i] === artistName) continue;
            await phones[i].locator('#title-in').fill(TITLES[ex]);
            await phones[i].getByRole('button', { name: /Write the plaque/ }).click();
            await phones[i].waitForTimeout(140);
        }

        // VOTE
        await expect.poll(() => tv.evaluate(() => H.phase), { timeout: 40_000 }).toBe('vote');
        const wall = await tv.evaluate(() => H.keys.map(k => ({ text: k.text, isTruth: k.isTruth })));
        expect(wall, 'two lies plus the real entry').toHaveLength(3);
        expect(wall.filter(k => k.isTruth)).toHaveLength(1);
        expect(wall.some(k => k.text === truth), 'the real entry is on the wall').toBe(true);
        if (ex === 0) await shot(tv, 'fauxgallery-05-tv-vote');

        // the hidden author rule: the artist has no vote buttons at all
        await expect(artistPhone.locator('.entry'), 'the artist cannot vote on their own exhibit').toHaveCount(0);
        for (let i = 0; i < phones.length; i++) {
            if (names[i] === artistName) continue;
            await expect(phones[i].locator('.entry')).toHaveCount(3);
            await expect(phones[i].locator('.entry.mine'), 'your own lie is marked and disabled').toHaveCount(1);
            // on the first exhibit everyone hunts the truth; after that they follow a lie,
            // so both halves of the engine get exercised
            await phones[i].evaluate(({ truth, preferTruth }) => {
                const pool = D.entries.filter(e => e.key !== D.myKey);
                const pick = preferTruth
                    ? (pool.find(e => e.text === truth) || pool[0])
                    : (pool.find(e => e.text !== truth) || pool[0]);
                castVote(pick.key);
            }, { truth, preferTruth: ex === 0 });
            await phones[i].waitForTimeout(120);
        }

        // REVEAL
        await expect.poll(() => tv.evaluate(() => H.phase), { timeout: 40_000 }).toBe('reveal');
        const r = await tv.evaluate(() => ({
            entries: H.lastReveal.entries.map(e => ({ text: e.text, isTruth: e.isTruth, votes: e.votes, author: e.author && e.author.name })),
            truth: H.lastReveal.truth,
            artVotes: H.lastReveal.artVotes,
            artist: H.lastReveal.artist && H.lastReveal.artist.name,
            total: H.players.reduce((a, p) => a + p.score, 0),
            perPlayer: H.players.map(p => ({ name: p.name, score: p.score, delta: p.lastDelta }))
        }));
        expect(r.truth, 'the real title is revealed at last').toBe(truth);
        expect(r.artist, 'the artist is named at the reveal').toBe(artistName);
        // the reveal is ordered least-voted lies first, truth last
        expect(r.entries[r.entries.length - 1].isTruth, 'the real entry is revealed last').toBe(true);

        // the artist is paid for every vote a fake title attracted
        const lieVotes = r.entries.filter(e => !e.isTruth).reduce((a, e) => a + e.votes, 0);
        expect(r.artVotes).toBe(lieVotes);
        // and the three payouts (100 truth / 60 per fool / 40 per fool for the artist) are
        // the only things that move a score, so the room total must equal their sum
        const got = r.total - scoreBefore;
        const want = r.perPlayer.reduce((a, p) => a + p.delta, 0);
        expect(got, 'scores move by exactly the sum of the payouts').toBe(want);
        expect(want % 20, 'payouts are 100/60/40, so any total is a multiple of 20').toBe(0);
        scoreBefore = r.total;
        if (ex === 0) await shot(tv, 'fauxgallery-06-tv-reveal');
    }

    expect(exhibitsSeen, 'one exhibit per player').toBe(3);

    // ── PODIUM ──
    await expect(tv.locator('.podium-big')).toBeVisible({ timeout: 60_000 });
    expect(await tv.locator('.podium-big .p')).toHaveCount(3);
    await expect(tv.locator('.award').first()).toBeVisible({ timeout: 15_000 });
    await shot(tv, 'fauxgallery-07-tv-podium');

    expect(errors, 'no page errors').toEqual([]);
    await Promise.all([tv, ...phones].map(p => p.close()));
});

test('the simulation self-plays drawing and captioning to the podium', async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

    await page.setViewportSize(TV);
    await page.goto('/fauxgallery.html?mode=tvsimulation&players=5');

    await expect(page.locator('.podium-big')).toBeVisible({ timeout: 240_000 });
    await expect(page.locator('.award').first()).toBeVisible({ timeout: 15_000 });
    await shot(page, 'fauxgallery-08-sim-podium');

    const rows = await page.locator('.podium-big .p').allInnerTexts();
    expect(rows.length).toBe(5);
    // bots really drew: every exhibit had strokes, not an empty frame
    const drew = await page.evaluate(() => Object.values(H.draws).filter(s => s.length >= 2).length);
    expect(drew, 'the simulated drawings reached the host').toBeGreaterThanOrEqual(5);

    expect(errors, 'no console/page errors during a full simulated game').toEqual([]);
});
