// Solo mode (you + bots) — launcher preference + the two card-table references.
// Solo is NOT attract mode: the human seat must stay under human control.
//
// Run:  npx playwright test tests/solo.e2e.spec.js

const { test, expect } = require('@playwright/test');

const PHONE = { width: 390, height: 844 };

test.describe.configure({ retries: 1 });

test('launcher offers Play solo and remembers it without writing a default', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 900, height: 900 } });
    const page = await ctx.newPage();
    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForTimeout(300);

    const chips = page.locator('.role-seg button');
    await expect(chips).toHaveCount(4);
    await expect(chips.filter({ hasText: 'Play solo' })).toHaveCount(1);
    expect(await page.evaluate(() => localStorage.getItem('games-role'))).toBeNull();

    const before = await page.evaluate(() => ({
        all: document.querySelectorAll('#rail a.game').length,
        visible: document.querySelectorAll('#rail a.game:not(.hidden)').length,
        soloMarked: document.querySelectorAll('#rail a.game[data-solo="1"]').length,
    }));
    expect(before.visible).toBe(before.all);
    expect(before.soloMarked, 'solo-capable games are marked on the rail').toBeGreaterThanOrEqual(5);

    await chips.filter({ hasText: 'Play solo' }).click();
    await page.waitForTimeout(250);
    expect(await page.evaluate(() => localStorage.getItem('games-role'))).toBe('solo');
    expect(await page.evaluate(() => window.effectiveRole())).toBe('solo');
    // Solo is still a person on this device — name/face stay available.
    expect(await page.evaluate(() => !!document.getElementById('profile-strip').offsetParent)).toBe(true);

    // The shelf narrows to solo-capable games only — no dead ends on Fibbers etc.
    const after = await page.evaluate(() => ({
        visible: [...document.querySelectorAll('#rail a.game:not(.hidden)')].map(a => a.getAttribute('href')),
        count: document.getElementById('menu-count').textContent.trim(),
        stageHref: document.getElementById('stage-play').getAttribute('href'),
        hint: document.querySelector('.rolewrap .role-hint')?.textContent || '',
    }));
    expect(after.visible.length).toBe(before.soloMarked);
    for (const href of after.visible) {
        const marked = await page.evaluate(h =>
            document.querySelector(`#rail a.game[href="${h}"]`)?.getAttribute('data-solo'), href);
        expect(marked, href + ' should be solo-capable').toBe('1');
    }
    expect(after.count).toMatch(/solo/);
    expect(after.hint.toLowerCase()).toMatch(/alone|solo/);
    // Stage must point at a visible solo game, not a hidden multiplayer one.
    expect(after.visible).toContain(after.stageHref);

    // Switching back to Join restores the full shelf.
    await chips.filter({ hasText: 'Join games' }).click();
    await page.waitForTimeout(200);
    const restored = await page.evaluate(() =>
        document.querySelectorAll('#rail a.game:not(.hidden)').length);
    expect(restored).toBe(before.all);
    await ctx.close();
});

test('gofish: Play solo promotes the card, starts a table, and never auto-plays you', async ({ browser }) => {
    const errors = [];
    const ctx = await browser.newContext({ viewport: PHONE });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(e.message));

    await page.goto('/gofish.html');
    await page.locator('input[placeholder="Enter name"]').fill('Neil');
    await page.locator('.role-seg button').filter({ hasText: 'Play solo' }).click();
    await expect(page.locator('.card.promoted')).toContainText('Play solo');
    await expect(page.locator('.card.inert').filter({ hasText: 'Host a Table' })).toHaveCount(1);

    await page.getByRole('button', { name: /Play the bots/ }).click();

    await expect.poll(() => page.evaluate(() => H && H.phase), { timeout: 10_000 }).toBe('playing');
    const table = await page.evaluate(() => ({
        n: H.players.length,
        names: H.players.map(p => p.name),
        me: myId,
        solo,
        room: roomCode,
        peer: !!peer,
    }));
    expect(table.n).toBe(4);
    expect(table.names[0]).toBe('Neil');
    expect(table.me).toBe('__solo__');
    expect(table.solo).toBe(true);
    expect(table.room).toBe('SOLO');
    expect(table.peer, 'solo must not open PeerJS').toBe(false);

    // Force it to be the human's turn and wait longer than a bot tick — hand size must not
    // change by itself (bots must not play the human seat).
    await page.evaluate(() => {
        H.turnIdx = H.players.findIndex(p => p.id === myId);
        const me = H.players[H.turnIdx];
        // Give the human a known hand so a bot ask could not legally empty it either.
        me.hand = [
            { rank: 2, suit: 'S', id: '2S' },
            { rank: 3, suit: 'H', id: '3H' },
            { rank: 4, suit: 'D', id: '4D' },
        ];
        window.__soloHandBefore = me.hand.map(c => c.id).join(',');
        broadcast();
    });
    await page.waitForTimeout(2000);
    const after = await page.evaluate(() => {
        const me = H.players.find(p => p.id === myId);
        return {
            stillMyTurn: H.players[H.turnIdx]?.id === myId,
            hand: me.hand.map(c => c.id).join(','),
            before: window.__soloHandBefore,
        };
    });
    expect(after.stillMyTurn, 'turn must stay on the human while they have not acted').toBe(true);
    expect(after.hand, 'bots must not touch the human hand').toBe(after.before);

    // Human still gets real controls on their turn.
    await expect(page.locator('button.gf-rankbtn').first()).toBeVisible();
    expect(errors, 'no pageerrors in gofish solo').toEqual([]);
    await ctx.close();
});

test('lastcard: Play solo deals four seats and bots move only on their turns', async ({ browser }) => {
    const errors = [];
    const ctx = await browser.newContext({ viewport: PHONE });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(e.message));

    await page.goto('/lastcard.html');
    await page.locator('input[placeholder="Enter name"]').fill('Neil');
    await page.locator('.role-seg button').filter({ hasText: 'Play solo' }).click();
    await expect(page.locator('.card.promoted')).toContainText('Play solo');

    await page.getByRole('button', { name: /Play the bots/ }).click();

    await expect.poll(() => page.evaluate(() => H && H.phase), { timeout: 10_000 }).toBe('playing');
    const start = await page.evaluate(() => ({
        n: H.players.length,
        solo,
        room: roomCode,
        peer: !!peer,
        myId,
        turn: H.turnIdx,
    }));
    expect(start.n).toBe(4);
    expect(start.solo).toBe(true);
    expect(start.room).toBe('SOLO');
    expect(start.peer).toBe(false);
    expect(start.myId).toBe('__solo__');

    // Park the turn on the human and confirm bots do not play that seat.
    await page.evaluate(() => {
        H.turnIdx = H.players.findIndex(p => p.id === myId);
        H.drawnCard = null;
        H.pendingWild4 = null;
        H.pendingCallout = null;
        const me = H.players[H.turnIdx];
        window.__lcHandBefore = me.hand.length;
        window.__lcDiscardBefore = H.discard.length;
        broadcast();
    });
    await page.waitForTimeout(2000);
    const held = await page.evaluate(() => ({
        stillMine: H.players[H.turnIdx]?.id === myId,
        hand: H.players.find(p => p.id === myId).hand.length,
        handBefore: window.__lcHandBefore,
        discard: H.discard.length,
        discardBefore: window.__lcDiscardBefore,
    }));
    expect(held.stillMine).toBe(true);
    expect(held.hand).toBe(held.handBefore);
    expect(held.discard).toBe(held.discardBefore);

    // Let a bot take a turn — something about the table should change within a few ticks.
    await page.evaluate(() => {
        const botIdx = H.players.findIndex(p => p.id !== myId && !p.spectating);
        H.turnIdx = botIdx;
        H.drawnCard = null;
        window.__lcBotBefore = JSON.stringify({
            turn: H.turnIdx,
            discard: H.discard.length,
            hands: H.players.map(p => p.hand.length),
        });
        broadcast();
    });
    await expect.poll(() => page.evaluate(() => {
        const now = JSON.stringify({
            turn: H.turnIdx,
            discard: H.discard.length,
            hands: H.players.map(p => p.hand.length),
        });
        return now !== window.__lcBotBefore;
    }), { timeout: 8_000 }).toBe(true);

    expect(errors, 'no pageerrors in lastcard solo').toEqual([]);
    await ctx.close();
});
