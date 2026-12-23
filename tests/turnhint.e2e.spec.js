// "Turn your phone sideways": the nudge shows on a phone held upright, only where a sideways layout
// exists, and never gets in the way (tablets, laptops, landscape, and a ✕ that sticks all stay quiet).
const { test, expect } = require('@playwright/test');

const SOFT = ['bouncingbabies', 'kaboomcritters', 'puddlestomp', 'thudorthrough', 'splintersprint', 'shareorsnatch', 'skyline-landing', 'skyline-team'];
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const SIDEWAYS = { width: 844, height: 390 };

for (const g of SOFT) {
    test(`${g}: a phone held upright is asked to turn; sideways, a tablet and a laptop are left alone`, async ({ browser }) => {
        const ctx = await browser.newContext(PHONE), page = await ctx.newPage();
        await page.goto(`/${g}.html`, { waitUntil: 'load' });
        const hint = page.locator('#turn-hint');
        await expect(hint, 'upright phone sees the hint').toBeVisible();
        await expect(hint).toContainText(/sideways/i);

        await page.setViewportSize(SIDEWAYS);
        await expect(hint, 'turned sideways: gone').toBeHidden();
        await page.setViewportSize(PHONE.viewport);
        await expect(hint, 'turned back upright: asked again').toBeVisible();

        await hint.locator('button').click();
        await expect(hint, 'the ✕ silences it').toBeHidden();
        await page.setViewportSize(SIDEWAYS); await page.setViewportSize(PHONE.viewport);
        await page.waitForTimeout(900);
        await expect(hint, 'and it stays silenced for the session').toBeHidden();
        await ctx.close();

        const tab = await browser.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true });
        const tp = await tab.newPage(); await tp.goto(`/${g}.html`, { waitUntil: 'load' }); await tp.waitForTimeout(900);
        await expect(tp.locator('#turn-hint'), 'a tablet is left alone').toBeHidden();
        await tab.close();

        const lap = await browser.newContext({ viewport: { width: 390, height: 844 } });   // narrow, but a mouse
        const lp = await lap.newPage(); await lp.goto(`/${g}.html`, { waitUntil: 'load' }); await lp.waitForTimeout(900);
        await expect(lp.locator('#turn-hint'), 'no touch screen, no hint').toBeHidden();
        await lap.close();
    });
}

test('slipstream and sky kid only ask once the phone is actually a controller', async ({ browser }) => {
    for (const [g, arm] of [['slipstream', () => { const d = document.createElement('div'); d.className = 'pad'; document.body.appendChild(d); }],
                            ['skykid', () => document.body.classList.add('remote-pad')]]) {
        const ctx = await browser.newContext(PHONE), page = await ctx.newPage();
        await page.goto(`/${g}.html`, { waitUntil: 'load' }); await page.waitForTimeout(900);
        await expect(page.locator('#turn-hint'), g + ': quiet on the home screen').toBeHidden();
        await page.evaluate(arm);
        await expect(page.locator('#turn-hint'), g + ': asks once it is a controller').toBeVisible();
        await ctx.close();
    }
});
