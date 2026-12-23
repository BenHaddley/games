// "Turn your phone sideways" (turnhint.js): every page that lays out differently when held sideways
// must also TELL the player, or nobody ever turns the phone and the sideways layout is dead code.
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const pages = fs.readdirSync(ROOT).filter(f => f.endsWith('.html'));

// what a page's styling is: its own <style> blocks plus any local stylesheet it links
function styling(html) {
    let css = (html.match(/<style[^>]*>[\s\S]*?<\/style>/g) || []).join('\n');
    for (const m of html.matchAll(/<link[^>]+href="([^":?]+\.css)[^"]*"/g)) {
        const f = path.join(ROOT, m[1]); if (fs.existsSync(f)) css += fs.readFileSync(f, 'utf8');
    }
    return css;
}
// pages with a sideways play layout that is not an @media rule (Cinderhall draws its own sticks)
const SIDEWAYS_OTHERWISE = ['cinderhall.html'];

test('every page with a sideways layout loads turnhint.js', () => {
    const missing = [];
    for (const f of pages) {
        const html = fs.readFileSync(path.join(ROOT, f), 'utf8');
        const sideways = /@media\s*\(orientation:\s*landscape\)/.test(styling(html)) || SIDEWAYS_OTHERWISE.includes(f);
        if (sideways && !/<script[^>]+src="turnhint\.js\?v=\d+"/.test(html)) missing.push(f);
    }
    assert.deepEqual(missing, [], 'these pages have a sideways layout but never say so');
});

test('turnhint.js is only loaded where it was meant to be, and the file exists', () => {
    assert.ok(fs.existsSync(path.join(ROOT, 'turnhint.js')));
    for (const f of pages) {
        const html = fs.readFileSync(path.join(ROOT, f), 'utf8');
        if (!/turnhint\.js/.test(html)) continue;
        const sideways = /@media\s*\(orientation:\s*landscape\)/.test(styling(html)) || SIDEWAYS_OTHERWISE.includes(f);
        assert.ok(sideways, f + ' loads turnhint.js but has no sideways layout to point at');
    }
});

test('turnhint.js decides from the screen, never from the user-agent, and declares one global', () => {
    const src = fs.readFileSync(path.join(ROOT, 'turnhint.js'), 'utf8');
    assert.ok(!/userAgent|navigator\.platform/.test(src.replace(/\/\/.*$/gm, '')), 'no user-agent sniffing');
    for (const q of ['pointer: coarse', 'orientation: portrait']) assert.ok(src.includes(q), q);
    // one top-level name only: a shared lexical scope means a clash would blank a game
    const tops = [...src.matchAll(/^(?:var|let|const|function|class)\s+([A-Za-z_$][\w$]*)/gm)].map(m => m[1]);
    assert.deepEqual(tops, ['TurnHint']);
});
