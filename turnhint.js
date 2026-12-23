// turnhint.js — "turn your phone sideways", for the games whose controls are two thumbs.
//
// Some games read better held sideways (a thumb under each side of the screen; Cinderhall has two
// sticks and two triggers) and say so with an @media (orientation: landscape) layout. Nothing used
// to tell the player to turn the phone, so most never did. This adds the nudge and nothing else.
//
// It does NOT know it is on a phone — nothing can. It asks three questions the browser CAN answer:
// is the main pointer a finger (pointer:coarse), is the screen portrait, and is the short side under
// 700px (so a tablet is left alone). No user-agent sniffing.
//
// Configure with data attributes on the script tag:
//   data-when="CSS selector"   show only while document.querySelector(it) matches
//                              (default 'body:not(.tv)': any screen that is not the big-screen view)
//   data-strong                a full card with "play upright anyway", not a pill. Cinderhall's.
//   data-text="…"              the line shown
//
// Soft form: a small pill at the top that never blocks a tap, fades after 9s, comes back each time
// the phone is turned upright again, and has a ✕ that silences it for the session.
// Everything is injected, namespaced `th-`, and the file declares one global: TurnHint.
var TurnHint = (function () {
    'use strict';
    // the unit tests and sim/bouncingbabies-net.js run a page's scripts against a stub DOM; do nothing there
    if (typeof document === 'undefined' || typeof document.querySelector !== 'function' || typeof window === 'undefined' || !window.addEventListener)
        return { wanted: function () { return false; }, config: {}, silence: function () {} };
    var tag = document.currentScript || document.querySelector('script[src^="turnhint.js"]');
    var cfg = {
        when: (tag && tag.getAttribute('data-when')) || 'body:not(.tv)',
        strong: !!(tag && tag.hasAttribute('data-strong')),
        text: (tag && tag.getAttribute('data-text')) || (tag && tag.hasAttribute('data-strong')
            ? 'Hold your phone sideways: a thumb on each side'
            : 'Turn your phone sideways for bigger buttons')
    };
    var KEY = 'turnhint-off', el = null, hideT = 0, wasUpright = false;

    function mq(q) { try { return !!(window.matchMedia && matchMedia(q).matches); } catch (e) { return false; } }
    function off() { try { return sessionStorage.getItem(KEY) === '1'; } catch (e) { return false; } }
    function silence() { try { sessionStorage.setItem(KEY, '1'); } catch (e) {} sync(); }
    // the whole decision, pure of side effects so a test can call it
    function wanted() {
        if (off()) return false;
        if (!mq('(pointer: coarse)') || !mq('(orientation: portrait)')) return false;
        if (Math.min(window.innerWidth, window.innerHeight) >= 700) return false;
        try { return !!document.querySelector(cfg.when); } catch (e) { return false; }
    }
    function css() {
        var s = document.createElement('style');
        s.textContent =
            '#turn-hint{position:fixed;z-index:60;font:800 .85rem/1.25 system-ui,sans-serif;color:#fff;display:none}' +
            '#turn-hint .th-ph{display:inline-block;transform-origin:50% 50%}' +
            '#turn-hint.soft{top:.5rem;left:.6rem;right:4.4rem;max-width:22rem;margin:0 auto;padding:.4rem .5rem .4rem .8rem;border-radius:99px;' +
            'background:rgba(20,20,30,.88);box-shadow:0 2px 10px rgba(0,0,0,.35);align-items:center;gap:.5rem;pointer-events:none;transition:opacity .5s}' +
            '#turn-hint.soft.show{display:flex}#turn-hint.soft.fade{opacity:0}' +
            '#turn-hint.soft button{pointer-events:auto;margin-left:auto;background:none;border:0;color:#fff;font-size:1rem;padding:.25rem .5rem;min-width:2rem;min-height:2rem}' +
            '#turn-hint.card{inset:0;background:rgba(8,8,14,.94);flex-direction:column;align-items:center;justify-content:center;gap:1rem;text-align:center;padding:2rem;font-size:1.15rem}' +
            '#turn-hint.card.show{display:flex}' +
            '#turn-hint.card .th-ph{font-size:4rem;animation:th-turn 2.4s ease-in-out infinite}' +
            '#turn-hint.card button{background:none;border:2px solid rgba(255,255,255,.5);color:#fff;border-radius:99px;padding:.6rem 1.2rem;font:inherit;font-size:.9rem;min-height:2.75rem}' +
            '@keyframes th-turn{0%,25%{transform:rotate(0)}55%,100%{transform:rotate(-90deg)}}' +
            '@media (prefers-reduced-motion:reduce){#turn-hint .th-ph{animation:none!important}#turn-hint.soft{transition:none}}';
        document.head.appendChild(s);
    }
    function build() {
        el = document.createElement('div');
        el.id = 'turn-hint'; el.className = cfg.strong ? 'card' : 'soft';
        el.setAttribute('role', 'status');
        el.innerHTML = '<span class="th-ph" aria-hidden="true">📱</span><span class="th-tx"></span>' +
            '<button type="button" aria-label="' + (cfg.strong ? 'Play upright anyway' : 'Dismiss') + '">' + (cfg.strong ? 'Play upright anyway' : '✕') + '</button>';
        el.querySelector('.th-tx').textContent = cfg.text;
        el.querySelector('button').addEventListener('click', silence);
        document.body.appendChild(el);
    }
    function sync() {
        if (!document.body) return;
        if (!el) { css(); build(); }
        var w = wanted();
        if (w) {
            if (!wasUpright) {                      // only on the way in: a faded pill must not pop back every poll
                el.classList.add('show'); el.classList.remove('fade');
                clearTimeout(hideT);
                if (!cfg.strong) hideT = setTimeout(function () { el.classList.add('fade'); setTimeout(function () { el.classList.remove('show'); }, 520); }, 9000);
            }
        } else { el.classList.remove('show', 'fade'); clearTimeout(hideT); }
        wasUpright = w;
        if (w && !cfg.strong) dodge();
    }
    // the shared control strip (⛶ 🌙 🎵 🔊 Aa) sits top-right and its width varies by page; if the pill
    // would land on it, drop the pill just below the strip instead of covering a button
    function dodge() {
        var strip = document.getElementById('game-controls');
        el.style.top = '';
        if (!strip) return;
        var a = el.getBoundingClientRect(), b = strip.getBoundingClientRect();
        if (!b.width || !b.height) return;
        if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) el.style.top = (b.bottom + 6) + 'px';
    }
    function start() {
        sync();
        addEventListener('resize', sync); addEventListener('orientationchange', sync);
        setInterval(function () { if (wasUpright || mq('(orientation: portrait)')) sync(); }, 700);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
    return { wanted: wanted, config: cfg, silence: silence };
})();
