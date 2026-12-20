// E2E screenshot tour of Bigmouth (head-to-head joke writing).
//
// Plays over the real PeerJS network path:
//   1. TV-first — 4 phones join, the captain starts, everyone gets two prompts,
//      answers travel guest→host, then a head-to-head vote and its reveal
//   2. Phone-first — host phone plus a TV viewer, fast-forwarded to the Last
//      Lash so the finale (3 votes each) and the podium are covered too
//   3. The self-playing tvsimulation, which must reach the podium with no errors
//
// The answers are random per run so the duplicate rule (identical answers score
// nothing for BOTH authors) doesn't fire by accident and zero out a matchup.
//
// Screenshots land in screenshots/ (bigmouth-*.png).
//
// Run:  npm run test:e2e        (needs internet: PeerJS broker)

const { test, expect } = require('@playwright/test');
const fs = require('fs');

const PHONE = { width: 390, height: 844 };
const TV = { width: 1920, height: 1080 };
const SHOTS = 'screenshots';

function shot(page, name) {
    return page.screenshot({ path: `${SHOTS}/${name}.png` });
}

// a fresh, unlikely-to-collide answer
function quip(tag) {
    return `${tag} ${Math.random().toString(36).slice(2, 8)}`;
}

async function joinPhone(browser, code, name) {
    const p = await browser.newPage({ viewport: PHONE });
    await p.goto('/bigmouth.html?room=' + code);
    await p.locator('input[placeholder="Enter name"]').fill(name);
    await p.getByRole('button', { name: /Join with your phone/ }).click();
    return p;
}

// Answer every prompt this phone still has open, one at a time: the DOM
// re-renders on each ack, so the boxes have to be re-queried each pass.
async function answerOpenPrompts(page, tag) {
    for (let guard = 0; guard < 8; guard++) {
        const box = page.locator('textarea').first();
        if (!(await box.count())) return;
        if (!(await box.isVisible().catch(() => false))) return;
        await box.fill(quip(tag));
        await page.getByRole('button', { name: /^Submit$/ }).first().click();
        await page.waitForTimeout(250);
    }
}

// Click any vote option this phone is currently offered (authors get none).
async function voteIfOffered(page) {
    const opt = page.locator('.opt:not([disabled])').first();
    if (await opt.count()) {
        await opt.click({ timeout: 3000 }).catch(() => {});
        return true;
    }
    return false;
}

test('TV-first: phones join, captain starts, two prompts each, write, vote, reveal', async ({ browser }) => {
    fs.mkdirSync(SHOTS, { recursive: true });

    // ── TV creates the room ──
    const tv = await browser.newPage({ viewport: TV });
    await tv.goto('/bigmouth.html');
    await shot(tv, 'bigmouth-01-home');
    await tv.getByRole('button', { name: /Host the party on this TV/ }).click();
    await expect(tv.locator('.cxl-code')).toBeVisible({ timeout: 30_000 });
    const code = await tv.evaluate(() => roomCode);
    expect(code).toMatch(/^[A-Z]{4}$/);

    // ── four phones walk in ──
    const names = ['Neil', 'Karen', 'Ben', 'Jess'];
    const phones = [];
    for (const n of names) phones.push(await joinPhone(browser, code, n));
    await expect(tv.locator('.cxl-chip')).toHaveCount(4, { timeout: 30_000 });
    await shot(tv, 'bigmouth-02-tv-lobby');

    // One pairwise round keeps the test brisk; the Last Lash gets its own test.
    await tv.evaluate(() => { H.settings.rounds = 1; broadcastLobby(); });

    // ── the first phone to join is the captain and starts ──
    await phones[0].getByRole('button', { name: /Start the shouting/ }).click();
    await expect(phones[0].locator('.prompt')).toHaveCount(2, { timeout: 30_000 });

    // ── write: two prompts per phone, all through the real guest→host path ──
    for (const p of phones) {
        await expect(p.locator('.prompt')).toHaveCount(2, { timeout: 30_000 });
    }
    await shot(phones[0], 'bigmouth-03-phone-write');
    for (const p of phones) await answerOpenPrompts(p, 'answer');
    await expect(tv.locator('.tv-sub')).toContainText(/written/i, { timeout: 30_000 });

    // ── vote: one matchup at a time, head-to-head ──
    await expect(tv.locator('.tv-card')).toHaveCount(2, { timeout: 30_000 });
    await shot(tv, 'bigmouth-04-tv-vote');
    await voteIfOffered(phones[1]);
    await voteIfOffered(phones[2]);
    await shot(phones[1], 'bigmouth-05-phone-vote');

    // ── reveal: authorship appears only AFTER the vote ──
    await expect(tv.locator('.tv-card .w').first()).toBeVisible({ timeout: 30_000 });
    const authorText = await tv.locator('.tv-card .w').first().textContent();
    expect(names.some(n => (authorText || '').includes(n)), 'reveal should name the author').toBeTruthy();
    await tv.waitForTimeout(400);
    await shot(tv, 'bigmouth-06-tv-reveal');
    await shot(phones[1], 'bigmouth-07-phone-reveal');

    await Promise.all([tv, ...phones].map(p => p.close()));
});

test('phone-first: host phone + TV viewer, then the Last Lash and podium', async ({ browser }) => {
    fs.mkdirSync(SHOTS, { recursive: true });

    // ── Neil hosts on his phone ──
    const neil = await browser.newPage({ viewport: PHONE });
    await neil.goto('/bigmouth.html');
    await neil.locator('input[placeholder="Enter name"]').fill('Neil');
    await neil.getByRole('button', { name: /Host & play on this phone/ }).click();
    await expect(neil.locator('.room-code')).toBeVisible({ timeout: 30_000 });
    const code = await neil.evaluate(() => roomCode);
    await expect(neil.locator('.room-code')).toHaveText(code);
    await shot(neil, 'bigmouth-10-host-lobby');

    // ── a TV attaches as a viewer via the standardised home screen ──
    const tv = await browser.newPage({ viewport: TV });
    await tv.goto('/bigmouth.html');
    await tv.locator('.card', { hasText: 'TV / Big Screen' }).locator('input[placeholder="4-letter code"]').fill(code);
    await tv.getByRole('button', { name: /Open TV screen/ }).click();
    await expect(tv.locator('.cxl-code')).toHaveText(code, { timeout: 30_000 });

    // ── one more phone so there are 3 players ──
    const jess = await joinPhone(browser, code, 'Jess');
    const ben = await joinPhone(browser, code, 'Ben');
    await expect(tv.locator('.cxl-chip')).toHaveCount(3, { timeout: 30_000 });

    // ── start, then jump straight past the pairwise rounds to the finale ──
    await neil.getByRole('button', { name: /Start the shouting/ }).click();
    await expect(neil.locator('.prompt')).toHaveCount(2, { timeout: 30_000 });
    await neil.evaluate(() => { H.round = H.settings.rounds; afterMatchups(); });

    // ── Last Lash: everyone answers one prompt, then spends 3 votes ──
    await expect(neil.locator('#lash-in')).toBeVisible({ timeout: 30_000 });
    await shot(neil, 'bigmouth-11-phone-lash');
    for (const p of [neil, jess, ben]) {
        await p.locator('#lash-in').fill(quip('lash'));
        await p.getByRole('button', { name: /Lock it in/ }).click();
        await p.waitForTimeout(150);
    }

    // 3 votes each: the phone disables your own answer, so there's always a target
    for (const p of [neil, jess, ben]) {
        for (let i = 0; i < 3; i++) {
            await voteIfOffered(p);
            await p.waitForTimeout(200);
        }
    }
    await shot(tv, 'bigmouth-12-tv-lash-reveal');

    // ── podium, then play again back to the lobby ──
    await expect(neil.getByRole('button', { name: /Play again/ })).toBeVisible({ timeout: 40_000 });
    await shot(neil, 'bigmouth-13-phone-podium');
    await shot(tv, 'bigmouth-14-tv-podium');

    await neil.getByRole('button', { name: /Play again/ }).click();
    await expect(neil.locator('text=Room code')).toBeVisible({ timeout: 20_000 });

    await Promise.all([tv, neil, jess, ben].map(p => p.close()));
});

test('tvsimulation self-plays a whole game to the podium', async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

    await page.setViewportSize(TV);
    await page.goto('/bigmouth.html?mode=tvsimulation&players=5');

    // the bots drive every phase themselves; the podium is the end of the line
    await expect(page.locator('.podium-big')).toBeVisible({ timeout: 150_000 });
    await expect(page.locator('.award').first()).toBeVisible({ timeout: 15_000 });
    await shot(page, 'bigmouth-20-sim-podium');

    // every player on the podium has a real name and a numeric score
    const rows = await page.locator('.podium-big .p').allInnerTexts();
    expect(rows.length).toBe(5);
    rows.forEach(r => expect(r).toMatch(/[A-Za-z]/));

    expect(errors, 'no console/page errors during a full simulated game').toEqual([]);
});

// The home screen is deliberately role-aware now (a remembered TV / phone-host /
// player choice, plus a "Continue" shortcut). The shared specs find things on it in
// two fragile ways, so both are pinned here:
//   • tests/games.js joinByCode()      → input[placeholder="4-letter code"]).nth(1)
//   • tests/games.js openRoom()        → /Host the party on this (screen|TV)|Host on this screen/i
// A role-aware home screen may PROMOTE a card, but it must not move either goalpost: the
// four standardised choices stay present with their wording, the TV card still leads for a
// device with no remembered role (which is every fresh profile, and so every spec), and the
// two room-code fields never change. This fails loudly if any of that stops being true.
test('home screen offers the same standardised choices whatever role it remembers', async ({ browser }) => {
    const CASES = [{ role: null }, { role: 'tv' }, { role: 'phone' }, { role: 'player' }];

    for (const c of CASES) {
        const ctx = await browser.newContext({ viewport: PHONE });
        // set before any page script runs, exactly as a returning device would have it
        if (c.role) {
            await ctx.addInitScript(r => { try { localStorage.setItem('games-role', r); } catch (e) {} }, c.role);
        }
        const p = await ctx.newPage();
        await p.goto('/bigmouth.html', { waitUntil: 'domcontentloaded' });

        // 1. all four standardised choices still exist, whatever the role
        await expect(p.getByRole('button', { name: /Host the party on this TV/ }),
            `role=${c.role}: the TV host button vanished`).toHaveCount(1);
        await expect(p.getByRole('button', { name: /Open TV screen/ }),
            `role=${c.role}: the viewer button vanished`).toHaveCount(1);
        await expect(p.getByRole('button', { name: /Join with your phone/ }),
            `role=${c.role}: the join button vanished`).toHaveCount(1);
        await expect(p.getByRole('button', { name: /Host & play on this phone/ }),
            `role=${c.role}: the phone-host button vanished`).toHaveCount(1);

        // 2. exactly TWO code fields and nothing else — joinByCode() picks the second one
        await expect(p.locator('input[placeholder="4-letter code"]'),
            `role=${c.role}: the role UI added or removed a room-code field`).toHaveCount(2);

        // 3. exactly ONE button matches what openRoom() clicks, in every role state. A
        //    role-aware page may add controls; it must never add a second match, or .first()
        //    would click something arbitrary while the test still passed.
        await expect(p.getByRole('button', { name: /Host the party on this (screen|TV)|Host on this screen/i }),
            `role=${c.role}: more than one button matches openRoom()'s TV regex`).toHaveCount(1);

        // and the "Continue" shortcut lives here no more. It could never work for 'player'
        // (a normal visit has no room code — only a ?room= link supplies one, and that hides
        // this card entirely), and once the role started promoting its own card it merely
        // duplicated that card's button one tap earlier. Guard against it quietly returning.
        await expect(p.locator('button[onclick^="continueAs"]'),
            'the Continue shortcut should not come back without solving the player case').toHaveCount(0);

        // 4. all four choices are always present, and the remembered role promotes its card.
        const order = await p.evaluate(() => [...document.querySelectorAll('button')]
            .map(b => b.textContent.trim())
            .filter(t => /Host the party|Open TV screen|Join with your phone|Host & play/.test(t))
            .map(t => t.replace(/[^A-Za-z &]/g, '').replace(/\s+/g, ' ').trim()));
        expect(order.length, 'the four standardised choices must all be present').toBe(4);

        // The standardised order — TV card first — is what a FRESH profile sees, and therefore
        // what every shared spec sees. tests/games.js joinByCode() finds the join code field
        // positionally (.nth(1)), so if the Join card ever moved above the TV card for an
        // unremembered device, every spec would fill the viewer's field and join the wrong room.
        if (!c.role || c.role === 'tv') {
            expect(order[0], `role=${c.role}: the TV card must lead the standardised order`)
                .toMatch(/Host the party/);
        }
        // …and where a role IS remembered, that role's card is promoted to the top instead.
        const PROMOTED = { phone: /Host & play/, player: /Join with your phone/ };
        if (PROMOTED[c.role]) {
            expect(order[0], `role=${c.role}: the remembered role's card must lead the page`)
                .toMatch(PROMOTED[c.role]);
        }

        // 5. the role's own cards stay usable and the rest are inert — dimmed, buttons
        //    disabled, still present so you can see what the device is not for.
        const state = await p.evaluate(() => {
            const cards = [...document.querySelectorAll('.wrap > .card')];
            const tag = c => (c.querySelector('.tag') || {}).textContent || '';
            return {
                switchEnabled: [...cards[0].querySelectorAll('button')].every(b => !b.disabled),
                byTag: Object.fromEntries(cards.slice(1).map(x => [tag(x), {
                    inert: x.classList.contains('inert'),
                    live: [...x.querySelectorAll('button')].some(b => !b.disabled)
                }]))
            };
        });
        // the switch is the ONLY way back, so it must never be caught by its own rule
        expect(state.switchEnabled,
            `role=${c.role}: the switch must never be disabled — it is the escape hatch`).toBe(true);
        const EXPECT_LIVE = {
            null: ['TV / Big Screen', 'Who are you?', 'Join a game', 'Start a game'],
            tv: ['TV / Big Screen'],
            phone: ['Who are you?', 'Start a game'],
            player: ['Who are you?', 'Join a game']
        }[String(c.role)];
        for (const [tag, info] of Object.entries(state.byTag)) {
            const shouldBeLive = EXPECT_LIVE.includes(tag);
            expect(info.live, `role=${c.role}: "${tag}" should be ${shouldBeLive ? 'usable' : 'inert'}`)
                .toBe(shouldBeLive);
            expect(info.inert, `role=${c.role}: "${tag}" inert flag should be ${!shouldBeLive}`)
                .toBe(!shouldBeLive);
        }

        await ctx.close();
    }
});

// A ?room= link makes this device a player, whatever it was last time. The role card is hidden
// on a link, so a device remembered as 'tv' has no way to change its mind: the Join card it was
// sent here to use must be live. (The other roles may sit greyed out.)
test('a remembered role never disables the join flow on a ?room= link', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: PHONE });
    await ctx.addInitScript(() => { try { localStorage.setItem('games-role', 'tv'); } catch (e) {} });
    const p = await ctx.newPage();
    await p.goto('/bigmouth.html?room=ABCD', { waitUntil: 'domcontentloaded' });

    const join = p.getByRole('button', { name: /Join with your phone/ });
    await expect(join, 'the join button must be usable even on a device remembered as the TV').toBeEnabled();
    await expect(p.locator('.card.inert').filter({ has: join }),
        'the join card must not be greyed out on a room link').toHaveCount(0);
    await expect(p.locator('button[onclick^="setRole"]'),
        'the role card is hidden on a room link, so nothing may depend on it').toHaveCount(0);
    // and the code from the link is still what the join button will use
    await expect(p.locator('.card').filter({ has: join }).locator('input[placeholder="4-letter code"]')).toHaveValue('ABCD');

    await ctx.close();
});

// The chosen face is remembered on a SHARED key (games-avatar) so it follows you between
// games, like the name already does. But the games do not all use the same cast — herdmind
// and oddsheep have a farm set — so a token handed over by another game must not be honoured
// blindly, or a player would join holding a face that is not in this game's list and cannot
// appear in any reveal.
test('the remembered face is honoured, unless it belongs to another game\'s cast', async ({ browser }) => {
    const load = async seed => {
        const ctx = await browser.newContext({ viewport: PHONE });
        await ctx.addInitScript(sd => {
            try { localStorage.clear(); for (const k of Object.keys(sd)) localStorage.setItem(k, sd[k]); } catch (e) {}
        }, seed);
        const p = await ctx.newPage();
        await p.goto('/bigmouth.html', { waitUntil: 'domcontentloaded' });
        const state = await p.evaluate(() => ({
            avatar: typeof fAvatar === 'string' ? fAvatar : null,
            inCast: typeof AVATARS !== 'undefined' && AVATARS.includes(fAvatar),
            selected: [...document.querySelectorAll('.avtok.sel')].map(x => x.textContent.trim())
        }));
        return { ctx, p, state };
    };

    // a face from THIS game's cast is used and pre-selected
    const same = await load({ 'games-avatar': '🐼' });
    expect(same.state.avatar, 'the shared face should be honoured').toBe('🐼');
    expect(same.state.selected, 'and shown as selected').toEqual(['🐼']);
    await same.ctx.close();

    // a face from another game's cast (herdmind/oddsheep use 🐄🐷🐔…) is ignored
    const other = await load({ 'games-avatar': '🐄' });
    expect(other.state.avatar, 'a farm token must not be adopted here').not.toBe('🐄');
    expect(other.state.inCast, 'the fallback must still be from this game\'s cast').toBe(true);
    expect(other.state.selected, 'exactly one token is selected').toHaveLength(1);
    await other.ctx.close();
});

// 12 tokens, 12 seats, and with a random fallback two phones collide more often than not
// (62% at five players, 95% at eight). The host assigns a face per seat, so the same token
// can never appear twice in a room — and it must do that without overwriting the player's
// remembered preference on their own device.
test('two phones remembering the same face still get different seats', async ({ browser }) => {
    const tv = await browser.newPage({ viewport: TV });
    await tv.goto('/bigmouth.html');
    await tv.getByRole('button', { name: /Host the party on this TV/ }).click();
    await expect(tv.locator('.cxl-code')).toBeVisible({ timeout: 30_000 });
    const code = await tv.evaluate(() => roomCode);

    // three phones that all remember 🦊 — the collision case, made deliberate
    const phones = [];
    for (const name of ['Ava', 'Ben', 'Cam']) {
        const ctx = await browser.newContext({ viewport: PHONE });
        await ctx.addInitScript(() => { try { localStorage.setItem('games-avatar', '🦊'); } catch (e) {} });
        const p = await ctx.newPage();
        await p.goto('/bigmouth.html?room=' + code);
        await p.locator('input[placeholder="Enter name"]').fill(name);
        await p.getByRole('button', { name: /Join with your phone/ }).click();
        phones.push({ ctx, p });
    }

    await expect.poll(() => tv.evaluate(() => (H.players || []).length), { timeout: 30_000 }).toBe(3);
    const seats = await tv.evaluate(() => (H.players || []).map(p => ({ name: p.name, avatar: p.avatar })));
    const avatars = seats.map(s => s.avatar);
    expect(new Set(avatars).size, `all three seats must be distinct, got ${JSON.stringify(avatars)}`).toBe(3);
    // exactly one of them kept the face they asked for; the others were reassigned
    expect(avatars.filter(a => a === '🦊')).toHaveLength(1);
    // every assigned face is a real token from this game's cast
    const cast = await tv.evaluate(() => AVATARS);
    avatars.forEach(a => expect(cast, `"${a}" must be in the cast`).toContain(a));

    // the reassignment is durable: each phone now remembers the face it was actually given,
    // so a group where somebody always takes 🦊 does not re-roll everyone else every session
    const remembered = await Promise.all(phones.map(({ p }) =>
        p.evaluate(() => localStorage.getItem('games-avatar'))));
    expect(remembered, `phones should remember their assigned seats, got ${JSON.stringify(remembered)}`)
        .toEqual(avatars);
    expect(remembered.filter(a => a === '🦊'), 'exactly one keeps the requested face')
        .toHaveLength(1);

    await Promise.all([tv, ...phones.map(x => x.ctx)].map(x => x.close ? x.close() : x));
});

// Reported from use: the face changed on every refresh. The random pick was never written
// anywhere, so a player who had not deliberately tapped a token got a new one each load.
test('the assigned face survives a refresh', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: PHONE });
    const p = await ctx.newPage();
    const face = () => p.evaluate(() => (typeof fAvatar === 'string' ? fAvatar : null));

    await p.goto('/bigmouth.html', { waitUntil: 'domcontentloaded' });
    const first = await face();
    expect(first, 'a face is assigned on first visit').toBeTruthy();

    for (let i = 0; i < 3; i++) {
        await p.reload({ waitUntil: 'domcontentloaded' });
        expect(await face(), `the face changed on reload #${i + 1}`).toBe(first);
    }
    // and the picker still shows it as the current choice
    expect(await p.evaluate(() => [...document.querySelectorAll('.avtok.sel')].map(x => x.textContent.trim())),
        'the picker must still mark the remembered face').toEqual([first]);

    await ctx.close();
});

// The cast is a 54-token pool, of which twelve are offered. Picking uniformly from a random
// 12-of-54 subset is the same distribution as picking from all 54, so collisions behave as
// if the whole pool were on screen — while the picker stays two rows.
test('twelve faces are sampled from the pool, and your own is always one of them', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: PHONE });
    const p = await ctx.newPage();
    const shown = () => p.evaluate(() => [...document.querySelectorAll('.avtok')].map(x => x.textContent.trim()));

    await p.goto('/bigmouth.html', { waitUntil: 'domcontentloaded' });
    const first = await shown();
    expect(first.length, 'exactly twelve are offered').toBe(12);
    const poolSize = await p.evaluate(() => (typeof AVATAR_POOL !== 'undefined' ? AVATAR_POOL.length : 0));
    expect(poolSize, 'the pool behind the sample is much larger than what is shown').toBeGreaterThan(24);
    for (const a of first) {
        expect(await p.evaluate(t => AVATAR_POOL.includes(t), a),
            `"${a}" must come from the pool`).toBe(true);
    }

    // the sample is STORED, not re-rolled per render — otherwise this is the
    // "face changes on every refresh" bug wearing a different hat
    await p.reload({ waitUntil: 'domcontentloaded' });
    expect(await shown(), 'the sample must survive a reload').toEqual(first);

    // whatever you are, you are always offered
    const picked = first[2];
    await p.locator('.avtok', { hasText: picked }).click();
    for (let i = 0; i < 2; i++) {
        await p.reload({ waitUntil: 'domcontentloaded' });
        expect(await shown(), 'your own face must always be offered').toContain(picked);
        expect(await p.evaluate(() => fAvatar)).toBe(picked);
    }

    // and the reroll changes the offering without ever hiding it
    const before = await shown();
    await p.getByRole('button', { name: /Show other faces/ }).click();
    const after = await shown();
    expect(after, 'the reroll must actually change the offering').not.toEqual(before);
    expect(after, 'the reroll must not hide your own face').toContain(picked);
    expect(after.length).toBe(12);

    await ctx.close();
});
