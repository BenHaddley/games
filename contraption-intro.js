// The briefing before the first voyage: Professor Ticktock explains on the big screen how to play.
// ONE device directs (the hosting TV): it speaks the lines and says when to move on. Every screen
// draws the current scene from nothing but its number. Nothing in the game runs while it plays.
const ContraptionIntro = (() => {
    const scenes = blots => [
        { art: 'hello', line: "Good evening! I'm Professor Ticktock. My time machine has broken down and stranded us, far from home. Three jumps and we're home." },
        { art: 'operator', line: 'One of you is shut inside the machine. You can see all the controls. You have no idea what they do.' },
        { art: 'crew', line: 'Everyone else has pages of the manual, on their phones. You can read them. You cannot see the machine.' },
        { art: 'talk', line: 'So talk! Say what you can see. Find the page that matches. Then say what to press.' },
        { art: 'clock', line: 'Mend every fault before the clock runs out. Three wrong presses, and it is off to the dinosaurs.' },
        { art: 'help', line: (blots ? 'A blotted word is on somebody else’s scrap of paper. ' : '') + 'Watch this screen for hints. If you are truly stuck, the whole crew can vote to skip.' },
        { art: 'count', line: 'Hold on tight!' }
    ];
    const LAST = 6, COUNT_MS = 3400;
    const readMs = line => Math.max(3200, 1100 + line.length * 62);

    // speak(line, done) -> true if the line is being said (then we wait for it). done(false) means
    // it was never heard: fall back to reading time.
    function director(speak, blots = true) {
        const list = scenes(blots);
        let scene = 0, since = null, spoken = false, saidAt = null, now_ = 0;
        return {
            get scene() { return scene; },
            get line() { return list[scene].line; },
            skip() { if (scene === LAST) return false; scene = LAST; since = null; return true; },
            // 'next' on a change of scene, 'done' when the voyage should begin
            tick(now) {
                const { art, line } = list[scene];
                now_ = now;
                if (since === null) {
                    since = now; saidAt = null;
                    const mine = scene;
                    spoken = speak(line, heard => { if (scene !== mine) return; if (heard === false) spoken = false; else saidAt = now_; });
                    return null;
                }
                const age = now - since;
                const move = art === 'count' ? age >= COUNT_MS
                    : spoken ? (saidAt !== null && now - saidAt > 500 && age > 2200) || age > readMs(line) + 6000
                    : age >= readMs(line);
                if (!move) return null;
                if (scene === LAST) return 'done';
                scene++; since = null;
                return 'next';
            }
        };
    }

    // ── drawing ──────────────────────────────────────────────────────────────
    const disc = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
    const slab = (g, x, y, w, h, r, c) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
    function words(g, str, x, y, px, colour = '#fff1dc', max) { g.fillStyle = colour; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 ${px}px Trebuchet MS, sans-serif`; g.fillText(str, x, y, max); }
    function lines(g, str, width) {
        const out = [''];
        for (const word of str.split(' ')) {
            const next = out[out.length - 1] ? out[out.length - 1] + ' ' + word : word;
            if (g.measureText(next).width > width && out[out.length - 1]) out.push(word); else out[out.length - 1] = next;
        }
        return out;
    }
    function professor(g, x, y, s, t, talking) {
        g.save(); g.translate(x, y); g.scale(s, s);
        const bob = Math.sin(t * 2) * 2;
        slab(g, -75, 55 + bob, 150, 130, 40, '#e9e4f2');                       // lab coat
        g.fillStyle = '#6a3f8a'; g.beginPath(); g.moveTo(-22, 62 + bob); g.lineTo(22, 62 + bob); g.lineTo(0, 110 + bob); g.fill();
        for (const [dx, dy, r] of [[-62, -30, 30], [62, -30, 30], [-48, -58, 28], [48, -58, 28], [0, -72, 30], [-68, 2, 22], [68, 2, 22]]) disc(g, dx, dy + bob, r, '#f4f4fa');   // hair
        disc(g, 0, bob, 62, '#f2c095');
        for (const side of [-1, 1]) {
            disc(g, side * 25, -10 + bob, 23, '#c89b3c'); disc(g, side * 25, -10 + bob, 18, '#eef9ff');
            disc(g, side * 25, -10 + bob, (t % 4) > 3.85 ? 2 : 7, '#1c1220');
        }
        disc(g, 0, 12 + bob, 9, '#e5a57a');
        const open = talking ? 4 + Math.abs(Math.sin(t * 11) * Math.sin(t * 7.3)) * 15 : 3;
        g.fillStyle = '#6a2a2a'; g.beginPath(); g.ellipse(0, 34 + bob, 17, open, 0, 0, 7); g.fill();
        for (const side of [-1, 1]) slab(g, side * 4 - (side < 0 ? 28 : 0), 20 + bob, 28, 9, 5, '#f4f4fa');    // moustache
        g.restore();
    }
    function person(g, x, y, s, shirt) {
        slab(g, x - 34 * s, y + 24 * s, 68 * s, 70 * s, 22 * s, shirt); disc(g, x, y, 28 * s, '#f2c095');
        disc(g, x - 10 * s, y - 3 * s, 4 * s, '#1c1220'); disc(g, x + 10 * s, y - 3 * s, 4 * s, '#1c1220');
    }
    function phone(g, x, y, s) {
        slab(g, x - 34 * s, y - 56 * s, 68 * s, 112 * s, 12 * s, '#1c1220'); slab(g, x - 28 * s, y - 46 * s, 56 * s, 92 * s, 6 * s, '#f3e6c4');
        for (let i = 0; i < 5; i++) slab(g, x - 20 * s, y - 34 * s + i * 16 * s, (i % 2 ? 30 : 40) * s, 6 * s, 3 * s, '#8a2f1a');
    }
    function machine(g, x, y, s, lamps) {
        slab(g, x - 90 * s, y - 70 * s, 180 * s, 140 * s, 18 * s, '#c89b3c'); slab(g, x - 78 * s, y - 58 * s, 156 * s, 116 * s, 12 * s, '#3a2a40');
        ['#e5484d', '#3b8cf0', '#3fb665', '#f2c230'].forEach((c, i) => disc(g, x - 51 * s + i * 34 * s, y - 24 * s, 12 * s, lamps?.[i] ?? c));
        for (let i = 0; i < 3; i++) { slab(g, x - 50 * s + i * 40 * s, y + 2 * s, 20 * s, 44 * s, 6 * s, '#5a4a6a'); disc(g, x - 40 * s + i * 40 * s, y + (i % 2 ? 36 : 12) * s, 13 * s, '#ffd36b'); }
    }
    // the picture for each scene, in a box 640 x 360 centred on nothing in particular
    const ART = {
        hello(g, t) {
            words(g, 'THE CONTRAPTION', 320, 70, 56, '#ffd36b');
            ['HERE', '?', '?', 'HOME'].forEach((label, i) => {
                const x = 80 + i * 160;
                if (i) { g.fillStyle = '#fff1dc'; for (let k = 0; k < 4; k++) g.fillRect(x - 122 + k * 24, 208, 12, 6); }
                disc(g, x, 210, 36, i === 0 ? '#3b8cf0' : i === 3 ? '#e5884d' : '#5a4a6a');
                words(g, i === 0 ? '📍' : i === 3 ? '🏠' : '?', x, 212, 36);
                words(g, label === '?' ? 'somewhere' : label, x, 272, 22);
            });
        },
        operator(g, t) {
            machine(g, 320, 190, 1.45);
            words(g, 'IN THE MACHINE', 320, 44, 40, '#ffd36b'); words(g, 'sees the controls ✔   knows what they do ✖', 320, 336, 26);
        },
        crew(g, t) {
            [['#e5484d', 130], ['#3fb665', 320], ['#8a5ad0', 510]].forEach(([c, x]) => { person(g, x, 130, 1.2, c); phone(g, x + 36, 250, .9); });
            words(g, 'THE CREW', 320, 44, 40, '#ffd36b'); words(g, 'has the manual ✔   sees the machine ✖', 320, 336, 26);
        },
        talk(g, t) {
            machine(g, 130, 240, .8); person(g, 550, 200, 1.4, '#e5484d'); phone(g, 478, 276, .8);
            const turn = t % 6 < 3, say = (x, y, str, on) => { g.globalAlpha = on ? 1 : .25; slab(g, x, y, 330, 70, 24, '#fff1dc'); words(g, str, x + 165, y + 36, 25, '#1c1220', 305); g.globalAlpha = 1; };
            say(60, 40, '“Three brass pipes, one is red!”', turn); say(250, 290, '“Then turn the LEFT valve!”', !turn);
        },
        clock(g, t) {
            const left = 59 - Math.floor(t * 3) % 60;
            words(g, '1:' + String(left).padStart(2, '0'), 200, 140, 110, '#ffd36b');
            ['✖', '✖', '✖'].forEach((x, i) => words(g, x, 130 + i * 70, 250, 60, i <= Math.floor(t) % 4 - 1 ? '#ff5a4a' : '#5a4a6a'));
            words(g, '→', 390, 190, 70); disc(g, 510, 190, 80, '#4f8a3c'); words(g, '🦖', 510, 196, 90);
        },
        help(g, t) {
            slab(g, 60, 80, 240, 190, 16, '#f3e6c4'); words(g, 'Press the ▓▓▓', 180, 140, 30, '#1c1220'); words(g, 'lever.', 180, 185, 30, '#1c1220');
            slab(g, 340, 80, 240, 74, 16, '#1d3a2a'); words(g, '💡 A strong hint', 460, 118, 28, '#6dff9a');
            slab(g, 340, 186, 240, 84, 16, '#5a4a6a'); words(g, '🙋 Skip it · 3/3', 460, 229, 30);
        },
        count(g, t, age) {
            const n = 3 - Math.floor(age / .85);
            words(g, n > 0 ? String(n) : 'GO!', 320, 180, 200, '#ffd36b');
        }
    };
    function create(canvas) {
        const g = canvas.getContext('2d');
        let scene = -1, t = 0, age = 0;
        return {
            // talking: is the voice going (null when this screen has no voice to follow)
            draw(index, blots, dt, talking) {
                if (index !== scene) { scene = index; age = 0; }
                t += dt; age += dt;
                const w = canvas.width, h = canvas.height, { art, line } = scenes(blots)[index];
                const back = g.createLinearGradient(0, 0, 0, h); back.addColorStop(0, '#2a1640'); back.addColorStop(1, '#140d18');
                g.fillStyle = back; g.fillRect(0, 0, w, h);
                const k = Math.min(w / 640, h * .62 / 360);
                g.save(); g.translate((w - 640 * k) / 2, h * .03); g.scale(k, k); ART[art](g, t, age); g.restore();
                const px = Math.round(h * .042);
                g.font = `800 ${px}px Trebuchet MS, sans-serif`;
                const text = lines(g, line, w * .66), bh = text.length * px * 1.3 + px, by = h * .93 - bh;
                slab(g, w * .25, by, w * .72, bh, px * .6, '#fff1dc');
                text.forEach((l, i) => words(g, l, w * .61, by + px * 1.15 + i * px * 1.3, px, '#1c1220'));
                professor(g, w * .13, h * .77, h / 620, t, talking ?? age < readMs(line) / 1000 - 1);
                words(g, `BRIEFING ${index + 1} of ${LAST + 1} · the clock has not started`, w / 2, h * .965, h * .026, '#cdb4c4');
            }
        };
    }
    return { scenes, director, create, LAST };
})();
if (typeof module !== 'undefined') module.exports = ContraptionIntro;
