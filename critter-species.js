// Every profile animal as a game character: who looks like what. The critters are one puppet
// (kaboomcritters-art.js) dressed differently, so a species is a list of parts, and the extra
// parts - manes, horns, shells, wings, stripes - are drawn here. All original art.
const CritterSpecies = (() => {
    const INK = '#1a1030';

    // coat / belly: [light, base, dark]
    const tone = (light, base, dark) => [light, base, dark];
    const C = {
        orange: tone('#ffb877', '#ff8a3d', '#c4561a'), white: tone('#ffffff', '#f4f2fa', '#c4c0d6'), cream: tone('#ffffff', '#fff0df', '#f0caa5'),
        gold: tone('#ffd98a', '#f2ab3c', '#b97712'), green: tone('#a6f28a', '#4fc45c', '#23823c'), mint: tone('#f6ffd9', '#d9f7a8', '#a9d977'),
        purple: tone('#c3a4f5', '#8a63d2', '#543596'), lilac: tone('#ffffff', '#e8dbff', '#bfa6ea'), yellow: tone('#fff39a', '#ffd63d', '#d99d0c'),
        butter: tone('#fffbe0', '#fff1a8', '#f2d263'), brown: tone('#c79a72', '#96623c', '#5c3820'), tan: tone('#f0d3a8', '#d6a56c', '#9a6b38'),
        grey: tone('#cfd2e0', '#989db3', '#5e637a'), slate: tone('#a3adc4', '#66708c', '#3c4459'), pink: tone('#ffd0e2', '#ff93bd', '#d55a8a'),
        blush: tone('#fff0f6', '#ffd3e5', '#f4a9c8'), blue: tone('#6fb6f0', '#2f74b8', '#17406e'), sky: tone('#b6e6ff', '#5fc0f0', '#2a82b4'),
        ice: tone('#ffffff', '#f2f7ff', '#c3d6f0'), red: tone('#ff9a8a', '#e8483a', '#9e241c'), black: tone('#6a6478', '#3a3548', '#1f1b2a'),
        teal: tone('#a5efd8', '#3fbf9c', '#1f7a66'), mustard: tone('#f5e08a', '#d8b23a', '#96781a'),
        navy: tone('#666b8a', '#343954', '#171a2c'), mallard: tone('#5fd08a', '#1f8a52', '#0f5232'), dusk: tone('#8a6a5a', '#54392e', '#2c1c16')
    };
    // body [half width, half height, middle above the ground], head [half width, half height], head height
    const BUILD = {
        normal: { body: [46, 55, 60], head: [46, 40], headY: -134 },
        round: { body: [56, 55, 60], head: [47, 41], headY: -133 },
        slim: { body: [38, 54, 60], head: [44, 40], headY: -136 },
        squat: { body: [52, 46, 50], head: [58, 38], headY: -114 },
        small: { body: [40, 44, 48], head: [46, 42], headY: -112 },
        tall: { body: [40, 52, 58], head: [38, 36], headY: -156 },
        big: { body: [60, 58, 62], head: [52, 44], headY: -134 },
        egg: { body: [46, 60, 62], head: [44, 42], headY: -132 },
        swim: { body: [44, 66, 70], head: [44, 40], headY: -128 }
    };
    const animal = (name, coat, belly, parts = {}) => ({
        name, coat, belly, ...BUILD[parts.build || 'normal'],
        arm: 'paw', feet: 'paw', face: 'muzzle', iris: '#5a3a1a', foot: coat[2], trick: 'pounce', extras: [], ...parts
    });
    const bird = (name, coat, belly, parts = {}) => animal(name, coat, belly, { arm: 'wing', feet: 'webbed', face: 'beak', foot: '#ff8a2a', trick: 'shimmy', tail: 'feather', iris: '#2b6fa8', ...parts });
    const swimmer = (name, coat, belly, parts = {}) => animal(name, coat, belly, { build: 'swim', arm: 'fin', feet: 'fishtail', face: 'lips', trick: 'waddle', iris: '#1f4a6e', ...parts });

    const LOOKS = {
        '🦊': animal('Fox', C.orange, C.cream, { build: 'slim', ears: 'point', face: 'fox', tail: 'bush', iris: '#7a4a12', foot: '#5a2710', extras: ['cheeks'] }),
        '🐼': animal('Panda', C.white, C.white, { build: 'round', ears: 'round', earTone: C.black, limbs: C.black, foot: '#2a2536', extras: ['patches'], trick: 'tilt' }),
        '🦁': animal('Lion', C.gold, C.cream, { ears: 'round', tail: 'tuft', extras: ['mane'] }),
        '🐸': animal('Frog', C.green, C.mint, { build: 'squat', arm: 'webbed', feet: 'webbed', face: 'wide', iris: '#c9801c', foot: '#2f9a43', trick: 'puff', extras: ['bumps', 'thighs'] }),
        '🐙': animal('Octopus', C.red, C.blush, { build: 'round', arm: 'tentacle', feet: 'tentacles', face: 'wide', trick: 'jiggle', iris: '#5b3a8a' }),
        '🦄': animal('Unicorn', C.white, C.lilac, { ears: 'point', face: 'long', arm: 'hoof', feet: 'hoof', foot: '#b58cff', tail: 'flow', iris: '#7b4fd0', extras: ['rainbow', 'unihorn'] }),
        '🐝': animal('Bee', C.yellow, C.butter, { build: 'small', arm: 'leg', feet: 'leg', face: 'plain', trick: 'shimmy', tail: 'stinger', extras: ['gauze', 'stripes', 'antennae'] }),
        '🐶': animal('Dog', C.tan, C.cream, { ears: 'flop', earTone: C.brown, tail: 'wag', extras: ['tongue'], trick: 'pounce' }),
        '🐨': animal('Koala', C.grey, C.white, { build: 'round', ears: 'fluffy', face: 'bignose', trick: 'tilt' }),
        '🐯': animal('Tiger', C.orange, C.cream, { ears: 'round', tail: 'ringed', extras: ['tigerstripes', 'cheeks'] }),
        '🐢': animal('Turtle', C.green, C.mint, { build: 'squat', face: 'plain', feet: 'stump', trick: 'tilt', extras: ['shell'] }),
        '🦉': bird('Owl', C.brown, C.cream, { build: 'egg', ears: 'tuft', face: 'owl', feet: 'talon', trick: 'tilt', iris: '#ff9f1c', foot: '#ffa62b', tail: null, extras: ['chest'] }),
        '🐱': animal('Cat', C.gold, C.cream, { build: 'slim', ears: 'point', tail: 'thin', iris: '#3fae4c', extras: ['whiskers'] }),
        '🐭': animal('Mouse', C.grey, C.blush, { build: 'small', ears: 'huge', tail: 'thin', extras: ['whiskers', 'teeth'] }),
        '🐹': animal('Hamster', C.gold, C.cream, { build: 'small', ears: 'round', extras: ['pouches', 'teeth'], trick: 'puff' }),
        '🐰': animal('Rabbit', C.white, C.blush, { ears: 'long', tail: 'puff', iris: '#b4446a', extras: ['teeth', 'whiskers'] }),
        '🐻': animal('Bear', C.brown, C.tan, { build: 'big', ears: 'round', trick: 'jiggle' }),
        '🐷': animal('Pig', C.pink, C.blush, { build: 'round', ears: 'pig', face: 'snout', arm: 'trotter', feet: 'hoof', tail: 'curl', foot: '#8e3a5c', iris: '#5b3a8a', trick: 'jiggle', extras: ['button'] }),
        '🐮': animal('Cow', C.white, C.cream, { build: 'round', ears: 'side', face: 'broad', arm: 'hoof', feet: 'hoof', tail: 'tuft', foot: '#3a3040', extras: ['spots', 'horns', 'udder'] }),
        '🐵': animal('Monkey', C.brown, C.tan, { build: 'slim', ears: 'jug', face: 'ape', tail: 'curly', trick: 'waddle' }),
        '🐔': bird('Chicken', C.white, C.white, { build: 'normal', extras: ['comb', 'wattle'], foot: '#ffa62b', feet: 'talon' }),
        '🐧': bird('Penguin', C.navy, C.ice, { build: 'egg', arm: 'flipper', tuft: 'curl', trick: 'waddle', extras: ['penguinface'], foot: '#ffa62b', iris: '#2f74b8' }),
        '🐦': bird('Bluebird', C.sky, C.cream, { build: 'small', feet: 'talon', tuft: 'curl' }),
        '🐺': animal('Wolf', C.slate, C.ice, { ears: 'point', face: 'fox', tail: 'bush', iris: '#d99d0c', extras: ['cheeks'] }),
        '🐴': animal('Horse', C.brown, C.tan, { ears: 'point', face: 'long', arm: 'hoof', feet: 'hoof', tail: 'flow', foot: '#3a2a1a', extras: ['crest'] }),
        '🦒': animal('Giraffe', C.yellow, C.butter, { build: 'tall', ears: 'side', face: 'long', arm: 'hoof', feet: 'hoof', tail: 'tuft', foot: '#6b4a1a', extras: ['neck', 'giraffespots', 'ossicones'] }),
        '🦓': animal('Zebra', C.white, C.white, { ears: 'point', face: 'long', arm: 'hoof', feet: 'hoof', tail: 'tuft', foot: '#2a2536', extras: ['blackcrest', 'zebrastripes'] }),
        '🐘': animal('Elephant', C.grey, C.lilac, { build: 'big', ears: 'fan', face: 'trunk', arm: 'hoof', feet: 'stump', tail: 'tuft', trick: 'tilt', extras: ['tusks'] }),
        '🐑': animal('Sheep', C.cream, C.white, { build: 'round', ears: 'side', earTone: C.black, limbs: C.black, arm: 'hoof', feet: 'hoof', foot: '#2a2536', tail: 'puff', extras: ['wool'] }),
        '🐐': animal('Goat', C.cream, C.white, { ears: 'side', face: 'long', arm: 'hoof', feet: 'hoof', tail: 'puff', foot: '#3a3040', iris: '#c9801c', extras: ['horns', 'beard'] }),
        '🦌': animal('Deer', C.tan, C.cream, { build: 'slim', ears: 'side', face: 'fox', arm: 'hoof', feet: 'hoof', tail: 'puff', foot: '#4a3020', extras: ['antlers', 'fawn'] }),
        '🐗': animal('Boar', C.brown, C.tan, { build: 'big', ears: 'point', face: 'snout', arm: 'trotter', feet: 'hoof', tail: 'curl', foot: '#2a1a12', extras: ['bristles', 'tusks'] }),
        '🦃': bird('Turkey', C.brown, C.tan, { build: 'round', feet: 'talon', tail: null, extras: ['fan', 'wattle'] }),
        '🦆': bird('Duck', C.brown, C.tan, { face: 'bill', tuft: 'duck', headTone: C.mallard, foot: '#ff8a2a' }),
        '🦅': bird('Eagle', C.brown, C.tan, { face: 'hook', feet: 'talon', foot: '#ffc02a', iris: '#d99d0c', trick: 'tilt', extras: ['whitehead', 'brows'] }),
        '🦇': animal('Bat', C.dusk, C.tan, { build: 'small', ears: 'huge', arm: 'leg', feet: 'talon', extras: ['batwings', 'fangs'], iris: '#c0392b', trick: 'tilt' }),
        '🐊': animal('Crocodile', C.green, C.mustard, { build: 'normal', face: 'croc', arm: 'webbed', feet: 'paw', tail: 'thick', iris: '#d99d0c', extras: ['plates', 'fangs'], trick: 'waddle' }),
        '🐍': animal('Snake', C.green, C.mustard, { build: 'slim', arm: 'none', feet: 'coil', face: 'wide', iris: '#d99d0c', trick: 'waddle', extras: ['forked', 'diamonds'] }),
        '🐳': swimmer('Whale', C.blue, C.ice, { build: 'big', face: 'wide', extras: ['spout'] }),
        '🐬': swimmer('Dolphin', C.sky, C.ice, { face: 'broad', extras: ['dorsal'] }),
        '🐟': swimmer('Fish', C.sky, C.ice, { build: 'small', extras: ['dorsal', 'scales', 'gills'] }),
        '🦈': swimmer('Shark', C.slate, C.ice, { face: 'jaws', extras: ['dorsal', 'gills'] }),
        '🦀': animal('Crab', C.red, C.orange, { build: 'squat', arm: 'claw', feet: 'crablegs', face: 'wide', trick: 'shimmy', extras: ['stalks'] }),
        '🦋': animal('Butterfly', C.blue, C.sky, { build: 'small', arm: 'leg', feet: 'leg', face: 'plain', trick: 'tilt', extras: ['butterfly', 'antennae'] }),
        '🐌': animal('Snail', C.tan, C.cream, { build: 'small', arm: 'none', feet: 'slime', face: 'plain', trick: 'tilt', extras: ['snailshell', 'stalks'] }),
        '🐞': animal('Ladybird', C.red, C.red, { build: 'round', limbs: C.black, arm: 'leg', feet: 'leg', face: 'plain', trick: 'jiggle', extras: ['dots', 'antennae', 'blackhead'] }),
        '🦂': animal('Scorpion', C.brown, C.tan, { build: 'squat', arm: 'claw', feet: 'crablegs', face: 'plain', trick: 'pounce', tail: 'sting', extras: ['segments'] }),
        '🐜': animal('Ant', C.dusk, C.brown, { build: 'small', arm: 'leg', feet: 'leg', face: 'plain', trick: 'pounce', extras: ['abdomen', 'antennae'] }),
        '🐛': animal('Caterpillar', C.green, C.mint, { build: 'small', arm: 'leg', feet: 'slime', face: 'plain', trick: 'jiggle', extras: ['caterpillar', 'antennae'] }),
        '🦔': animal('Hedgehog', C.tan, C.cream, { build: 'round', ears: 'round', face: 'fox', foot: '#5c3820', extras: ['spikes'], trick: 'puff' }),
        '🐇': animal('Hare', C.white, C.cream, { build: 'slim', ears: 'long', tail: 'puff', extras: ['teeth', 'whiskers'] }),
        '🐤': bird('Chick', C.yellow, C.butter, { build: 'small', tuft: 'duck', feet: 'talon' }),
        '🦕': animal('Diplodocus', C.teal, C.mint, { build: 'tall', face: 'long', feet: 'stump', tail: 'thick', trick: 'tilt', extras: ['neck', 'giraffespots'] }),
        '🦖': animal('T-Rex', C.green, C.mustard, { build: 'big', face: 'croc', arm: 'tiny', feet: 'talon', tail: 'thick', foot: '#1f6a30', extras: ['plates', 'fangs', 'brows'], trick: 'pounce' })
    };
    // the first games' names for the original six
    const ALIAS = { fox: '🦊', penguin: '🐧', frog: '🐸', duck: '🦆', pig: '🐷', owl: '🦉' };
    const face = key => (LOOKS[key] ? key : ALIAS[key] || '🦊');
    const of = key => LOOKS[face(key)];
    const has = (look, part) => look.extras.includes(part);

    const light = hex => [1, 3, 5].reduce((sum, i, k) => sum + parseInt(hex.slice(i, i + 2), 16) * [.299, .587, .114][k], 0) / 255;
    // pale coats and very dark ones need a colour of their own to be told apart
    const TINTS = { '🐼': '#d9dcec', '🐧': '#8f9ad6', '🦆': '#3fbf72', '🦄': '#c9a8ff', '🐔': '#ff7a6a', '🦓': '#e6e8f4', '🐘': '#aab0c8', '🐑': '#efe4d4' };
    function accent(key) {
        const id = face(key), [bright, base] = LOOKS[id].coat;
        return TINTS[id] || (light(base) < .45 ? bright : base);
    }

    // ── extra parts ─────────────────────────────────────────────────────────
    // `p` is the painter: { ctx, oval, ball, curve, line, arc, shade }. Coordinates are the
    // puppet's own: feet at 0,0, head centred at (0, hy).
    function behind(p, look, tones, m) {
        const { ctx, oval, ball, curve, line, shade } = p, { bw, bh, by, hw, hh, hy, t } = m;
        if (has(look, 'fan')) for (let i = -4; i <= 4; i++) {
            const a = i * .34;
            ctx.save(); ctx.translate(0, -by); ctx.rotate(a);
            ball(ctx, 0, -86, 17, 40, i % 2 ? ['#ff9a8a', '#c0472f', '#7a2418'] : ['#f5e08a', '#d8892a', '#8a4a12'], 0, 3);
            ctx.restore();
        }
        if (has(look, 'batwings') || has(look, 'gauze') || has(look, 'butterfly')) for (const s of [-1, 1]) {
            const flap = Math.sin(t * (has(look, 'gauze') ? 30 : 5)) * (has(look, 'gauze') ? .16 : .12);
            ctx.save(); ctx.translate(s * 20, -by - 16); ctx.rotate(s * flap);
            if (has(look, 'batwings')) curve(ctx, [0, -10], [[s * 70, -84, s * 104, -30], [s * 80, -34, s * 76, -6], [s * 58, -20, s * 50, 8], [s * 34, -8, s * 20, 22], [0, 14, 0, -10]], tones[2], 4);
            else if (has(look, 'gauze')) oval(ctx, s * 50, -30, 40, 22, 'rgba(225,245,255,.8)', s * -.5, INK, 3);
            else {
                ball(ctx, s * 56, -40, 44, 38, ['#8fdcff', '#2f8fe0', '#1a4f9a'], s * -.3, 4);
                ball(ctx, s * 42, 22, 30, 28, ['#8fdcff', '#2f8fe0', '#1a4f9a'], s * .3, 4);
                for (const [x, y, r] of [[62, -44, 13], [44, 24, 9]]) oval(ctx, s * x, y, r, r, '#b6e6ff', 0, INK, 3);
            }
            ctx.restore();
        }
        if (has(look, 'spikes')) for (let i = 0; i < 17; i++) {
            const a = Math.PI * (.92 + i / 16 * 1.16), r = bw + 6;
            const x = Math.cos(a) * r, y = -by - 14 + Math.sin(a) * (bh + 20);
            curve(ctx, [x * .7, y * .9 - 8], [[x * 1.2, y - 16, x * 1.34, y - 18], [x * 1.1, y + 4, x * .7, y * .9 + 14]], shade(ctx, x, y, 20, 20, ['#c79a72', '#7a4a2a', '#3f2412']), 2.5);
        }
        if (has(look, 'mane')) for (let i = 0; i < 16; i++) {
            const a = i / 16 * Math.PI * 2;
            ball(ctx, Math.cos(a) * (hw + 4), hy + Math.sin(a) * (hh + 4), 19, 19, ['#e8a04a', '#c46a1e', '#7a3a0e'], 0, 3);
        }
        if (has(look, 'rainbow')) ['#ff5d8f', '#ffd93d', '#5fe06a', '#4cc9ff', '#b58cff'].forEach((color, i) => oval(ctx, hw * .8 - i * 4, hy - hh * .5 + i * 17, 20, 15, color, .6, INK, 3));
        if (has(look, 'crest') || has(look, 'blackcrest')) for (let i = 0; i < 5; i++) oval(ctx, hw * .7 + i * 2, hy - hh * .6 + i * 18, 13, 14, has(look, 'blackcrest') ? '#2a2536' : '#3f2412', .5, INK, 3);
        if (has(look, 'shell')) { ball(ctx, 0, -by - 10, bw + 18, bh + 8, ['#a9d977', '#5f8f34', '#345018'], 0, 5); for (const [x, y] of [[-52, -34], [52, -34], [-40, 26], [40, 26], [0, -58]]) oval(ctx, x, -by + y, 12, 11, 'rgba(255,240,190,.3)', 0, '#345018', 3); }
        if (has(look, 'snailshell')) {
            ball(ctx, 36, -by - 20, 56, 54, ['#d6a070', '#9c5a30', '#5c3018'], 0, 5);
            ctx.beginPath();
            for (let i = 0; i <= 60; i++) { const a = i / 60 * Math.PI * 5, r = 44 - i * .66; const x = 40 + Math.cos(a) * r, y = -by - 20 + Math.sin(a) * r; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
            ctx.lineWidth = 3.5; ctx.strokeStyle = '#7a2f18'; ctx.stroke();
        }
        if (has(look, 'abdomen')) ball(ctx, 40, -by + 14, 34, 28, tones, .4);
        if (has(look, 'caterpillar')) for (let i = 4; i >= 1; i--) ball(ctx, i * 26, -26 - Math.abs(Math.sin(t * 4 + i)) * 7, 27 - i * 2, 27 - i * 2, tones);
        if (has(look, 'dorsal')) curve(ctx, [10, -by - bh * .7], [[54, -by - bh * 1.2, 74, -by - bh * 1.02], [46, -by - bh * .6, 46, -by - 10], [20, -by - 30, 10, -by - bh * .7]], tones[1], 4);
        if (has(look, 'plates')) for (let i = 0; i < 6; i++) {
            const y = hy - 6 + i * 20, x = hw * .66 + i * 3;
            curve(ctx, [x, y - 10], [[x + 24, y - 6, x + 26, y], [x + 16, y + 8, x, y + 10]], '#d8892a', 3);
        }
        if (has(look, 'wool')) for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; ball(ctx, Math.cos(a) * bw, -by + Math.sin(a) * bh, 17, 17, look.coat, 0, 3); }
        if (has(look, 'neck')) { ctx.lineCap = 'round'; line(ctx, [[0, -by - bh * .5], [0, hy + hh * .5]], INK, 44); line(ctx, [[0, -by - bh * .5], [0, hy + hh * .5]], tones[1], 36); }
    }

    function body(p, look, tones, m) {
        const { ctx, oval, curve, line, arc } = p, { bw, bh, by } = m;
        const spot = (x, y, rx, ry, color) => oval(ctx, x, y, rx, ry, color, .5, null);
        if (has(look, 'stripes')) for (let i = 0; i < 3; i++) curve(ctx, [-bw * .92, -by - 6 + i * 22], [[0, -by + 8 + i * 22, bw * .92, -by - 6 + i * 22], [bw * .86, -by + 6 + i * 22], [0, -by + 20 + i * 22, -bw * .86, -by + 6 + i * 22]].map(c => (c.length === 2 ? [c[0], c[1], c[0], c[1]] : c)), '#2a2536', 0);
        if (has(look, 'tigerstripes') || has(look, 'zebrastripes')) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
            curve(ctx, [s * bw * .98, -by - 26 + i * 24], [[s * bw * .5, -by - 18 + i * 24, s * bw * .34, -by - 20 + i * 24], [s * bw * .62, -by - 10 + i * 24, s * bw * .97, -by - 14 + i * 24]], '#2a2030', 0);
        }
        if (has(look, 'spots')) { spot(-bw * .5, -by - 18, 17, 13, '#2a2536'); spot(bw * .55, -by + 8, 13, 17, '#2a2536'); spot(bw * .3, -by - 34, 10, 8, '#2a2536'); }
        if (has(look, 'giraffespots')) for (const [x, y, r] of [[-.6, -24, 11], [.58, -30, 9], [-.66, 12, 9], [.66, 16, 11], [0, -40, 8]]) spot(x * bw, -by + y, r, r * .85, 'rgba(90,50,10,.45)');
        if (has(look, 'fawn')) for (const [x, y] of [[-.6, -18], [-.68, 4], [.6, -24], [.7, 0]]) oval(ctx, x * bw, -by + y, 5, 5, '#fff6e8', 0, null);
        if (has(look, 'dots')) for (const [x, y, r] of [[-.55, -20, 11], [.55, -20, 11], [-.66, 18, 9], [.66, 18, 9], [0, -40, 8]]) oval(ctx, x * bw, -by + y, r, r, '#241a2e', 0, null);
        if (has(look, 'diamonds')) for (let i = 0; i < 3; i++) curve(ctx, [0, -by - 22 + i * 24], [[9, -by - 14 + i * 24, 9, -by - 12 + i * 24], [0, -by - 2 + i * 24, 0, -by - 2 + i * 24], [-9, -by - 12 + i * 24, -9, -by - 14 + i * 24]], '#e8b830', 2);
        if (has(look, 'scales')) for (let row = 0; row < 3; row++) for (let i = -1; i <= 1; i++) arc(ctx, i * 22 - 8, -by - 14 + row * 18, i * 22, -by - 2 + row * 18, i * 22 + 8, -by - 14 + row * 18, 'rgba(120,50,10,.5)', 3);
        if (has(look, 'segments')) for (let i = 0; i < 3; i++) arc(ctx, -bw * .8, -by - 16 + i * 20, 0, -by - 4 + i * 20, bw * .8, -by - 16 + i * 20, tones[2], 3.5);
        if (has(look, 'chest')) for (let row = 0; row < 3; row++) for (let i = -1; i <= 1; i++) {
            const x = i * 17 + (row % 2) * 4, y = -by + row * 14;
            arc(ctx, x - 6, y - 2, x, y + 7, x + 6, y - 2, tones[1], 3);
        }
        if (has(look, 'button')) arc(ctx, -4, -by + bh * .42, 0, -by + bh * .5, 4, -by + bh * .42, '#e0709c', 3);
        if (has(look, 'udder')) { oval(ctx, 0, -by + bh * .62, 22, 13, '#ffb3cf', 0, INK, 3); for (const x of [-8, 8]) oval(ctx, x, -by + bh * .8, 4, 6, '#ff93bd', 0, INK, 2); }
        if (has(look, 'gills')) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) arc(ctx, s * (bw - 8 - i * 9), -by - 20, s * (bw - 2 - i * 9), -by - 6, s * (bw - 10 - i * 9), -by + 8, tones[2], 3);
    }

    // markings that go on the head, under the eyes
    function headMarks(p, look, tones, m) {
        const { ctx, oval, curve, line, shade, ball } = p, { hw, hh, hy } = m;
        if (has(look, 'whitehead')) ball(ctx, 0, hy, hw - 3, hh - 3, C.white, 0, 0);
        if (has(look, 'blackhead')) ball(ctx, 0, hy, hw - 2, hh - 2, C.black, 0, 0);
        if (has(look, 'penguinface')) { for (const s of [-1, 1]) oval(ctx, s * 14, hy + 2, 22, 27, '#ffffff', s * -.2, null); oval(ctx, 0, hy + 16, 27, 19, '#ffffff', 0, null); }
        if (has(look, 'patches')) for (const s of [-1, 1]) oval(ctx, s * 19, hy - 5, 16, 20, '#2a2536', s * -.45, null);
        if (has(look, 'tigerstripes') || has(look, 'zebrastripes')) {
            for (const x of [-12, 0, 12]) curve(ctx, [x - 4, hy - hh + 2], [[x, hy - hh + 22, x + 4, hy - hh + 2], [x, hy - hh - 2, x - 4, hy - hh + 2]], '#2a2030', 0);
            for (const s of [-1, 1]) for (const dy of [0, 13]) curve(ctx, [s * (hw - 2), hy - 6 + dy], [[s * (hw - 26), hy + dy, s * (hw - 26), hy + 1 + dy], [s * (hw - 14), hy + 6 + dy, s * (hw - 3), hy + 4 + dy]], '#2a2030', 0);
        }
        if (has(look, 'giraffespots')) for (const [x, y] of [[-24, -22], [22, -26], [30, 10]]) oval(ctx, x * hw / 44, hy + y * hh / 40, 7, 6, 'rgba(90,50,10,.4)', 0, null);
        if (has(look, 'spots')) oval(ctx, -hw * .45, hy - hh * .3, 19, 17, '#2a2536', .4, null);
        if (has(look, 'pouches')) for (const s of [-1, 1]) ball(ctx, s * hw * .72, hy + 14, 20, 17, look.belly, 0, 0);
    }

    // things that stand on top of the head
    function crown(p, look, tones, m) {
        const { ctx, oval, curve, line, shade, ball, arc } = p, { hw, hh, hy, t } = m;
        if (has(look, 'unihorn')) { curve(ctx, [-10, hy - hh * .88], [[-4, hy - hh - 30, 0, hy - hh - 48], [4, hy - hh - 30, 10, hy - hh * .88]], '#ffd93d', 3.5); for (const k of [.2, .5]) line(ctx, [[-7 + k * 8, hy - hh - 40 * k], [7 - k * 8, hy - hh - 40 * k - 7]], '#d99d0c', 3); }
        if (has(look, 'horns')) for (const s of [-1, 1]) curve(ctx, [s * 14, hy - hh * .86], [[s * 20, hy - hh - 30, s * 40, hy - hh - 34], [s * 34, hy - hh - 14, s * 28, hy - hh * .8]], '#fff1c8', 3.5);
        if (has(look, 'antlers')) for (const s of [-1, 1]) for (const [w, c] of [[11, INK], [5, '#a8692f']]) {
            line(ctx, [[s * 16, hy - hh * .8], [s * 30, hy - hh - 26], [s * 34, hy - hh - 48]], c, w);
            line(ctx, [[s * 29, hy - hh - 22], [s * 52, hy - hh - 34]], c, w);
            line(ctx, [[s * 33, hy - hh - 36], [s * 18, hy - hh - 52]], c, w);
        }
        if (has(look, 'ossicones')) for (const s of [-1, 1]) { line(ctx, [[s * 12, hy - hh * .8], [s * 16, hy - hh - 26]], INK, 10); line(ctx, [[s * 12, hy - hh * .8], [s * 16, hy - hh - 26]], tones[1], 5); ball(ctx, s * 16, hy - hh - 28, 8, 8, C.brown, 0, 3); }
        if (has(look, 'comb')) for (const [x, r] of [[-12, 9], [1, 12], [14, 9]]) ball(ctx, x, hy - hh - 5, r, r + 2, C.red, 0, 3);
        if (has(look, 'antennae')) for (const s of [-1, 1]) { const w = Math.sin(t * 4 + s) * 4; arc(ctx, s * 12, hy - hh * .9, s * 16, hy - hh - 34, s * 34 + w, hy - hh - 40, INK, 4.5); ball(ctx, s * 34 + w, hy - hh - 41, 7, 7, look.coat, 0, 3); }
        if (has(look, 'bristles')) for (let i = -3; i <= 3; i++) line(ctx, [[i * 8, hy - hh * .9], [i * 11, hy - hh - 18 + Math.abs(i) * 3]], '#3f2412', 6);
        if (has(look, 'spout')) for (const [dx, dy] of [[-16, -30], [0, -44], [16, -30]]) { const b = Math.sin(t * 6 + dx) * 4; arc(ctx, 0, hy - hh, dx * .5, hy - hh + dy + b, dx * 1.6, hy - hh + dy * .6 + b, '#bfe6ff', 6); oval(ctx, dx * 1.6, hy - hh + dy * .5 + b, 5, 7, '#bfe6ff', 0, INK, 2); }
        if (has(look, 'wool')) for (const [x, y, r] of [[-22, -.82, 17], [0, -1, 21], [22, -.82, 17]]) ball(ctx, x, hy + hh * y, r, r, look.coat, 0, 3);
    }

    // things that go over the face
    function front(p, look, tones, m) {
        const { ctx, oval, curve, line, arc, ball } = p, { hy, hw, mouthY, open } = m;
        if (has(look, 'whiskers')) for (const s of [-1, 1]) for (const dy of [-5, 3]) line(ctx, [[s * 16, hy + 14 + dy], [s * (hw + 10), hy + 10 + dy * 2.4]], INK, 2);
        if (has(look, 'teeth') && open < .2) for (const x of [-7, .5]) { ctx.fillStyle = '#fff'; ctx.fillRect(x, mouthY + 2, 6.5, 10); ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.strokeRect(x, mouthY + 2, 6.5, 10); }
        if (has(look, 'fangs')) for (const s of [-1, 1]) curve(ctx, [s * 11 - 4, mouthY + 1], [[s * 11, mouthY + 14, s * 11, mouthY + 13], [s * 11 + 4, mouthY + 1, s * 11 + 4, mouthY + 1]], '#fff', 2);
        if (has(look, 'tongue') && open < .2) curve(ctx, [-7, mouthY + 4], [[0, mouthY + 6, 7, mouthY + 4], [8, mouthY + 20, 0, mouthY + 20], [-8, mouthY + 20, -7, mouthY + 4]], '#ff6f91', 2.5);
        if (has(look, 'tusks')) for (const s of [-1, 1]) curve(ctx, [s * 20, mouthY + 4], [[s * 36, mouthY + 6, s * 36, mouthY - 16], [s * 30, mouthY - 2, s * 20, mouthY - 6]], '#fff8e8', 3);
        if (has(look, 'beard')) curve(ctx, [-12, hy + 36], [[-8, hy + 62, 0, hy + 68], [8, hy + 62, 12, hy + 36], [0, hy + 44, -12, hy + 36]], '#f4f0e8', 3);
        if (has(look, 'wattle')) curve(ctx, [-6, mouthY + 6], [[-14, mouthY + 28, 0, mouthY + 28], [14, mouthY + 28, 6, mouthY + 6], [0, mouthY + 10, -6, mouthY + 6]], '#e8483a', 3);
        if (has(look, 'forked')) { const flick = Math.sin((m.t || 0) * 7) > .4; if (flick) { line(ctx, [[0, mouthY + 6], [0, mouthY + 26]], '#e8303e', 5); line(ctx, [[0, mouthY + 26], [-8, mouthY + 35]], '#e8303e', 4); line(ctx, [[0, mouthY + 26], [8, mouthY + 35]], '#e8303e', 4); } }
        if (has(look, 'brows')) for (const s of [-1, 1]) line(ctx, [[s * 32, hy - 30], [s * 6, hy - 20]], '#5c3820', 6);
    }

    // ── choosing who you are (the three critter games share this) ───────────
    const FACES = Object.keys(LOOKS);
    let chosen = null;
    function myFace() {
        if (!chosen) {
            const saved = typeof savedAvatar === 'function' ? savedAvatar() : '';
            chosen = LOOKS[saved] ? saved : FACES[Math.floor(Math.random() * FACES.length)];
        }
        return chosen;
    }
    // the tiles' look travels with the picker, so no page can forget it
    function style() {
        if (document.getElementById('face-style')) return;
        const st = document.createElement('style');
        st.id = 'face-style';
        st.textContent = `#faces .avrow { max-width: 22rem; margin-inline: auto; }
#faces .face { display: grid; place-items: center; cursor: pointer; font-size: 1.5rem; line-height: 1; background: var(--bg); border: 1px solid var(--edge); border-radius: .38rem; }
#faces .face.sel { border-color: transparent; background: var(--cyan); }`;
        document.head.appendChild(st);
    }
    function paintPicker() {
        const box = document.getElementById('faces');
        if (!box || typeof avatarPicker !== 'function') return;
        style();
        box.innerHTML = avatarPicker({ store: 'critters', current: myFace(), pool: FACES, cls: 'face' });
    }
    function startPicker() {
        window.pickAvatar = face_ => { chosen = face_; if (typeof saveAvatar === 'function') saveAvatar(face_); paintPicker(); };
        window.render = paintPicker;          // common.js calls this after "Show other faces"
        paintPicker();
    }
    // a robot gets an animal nobody else has
    const spare = taken => ['🐧', '🦊', '🐸', '🦆', '🐷', '🦉', ...FACES].find(face_ => !taken.has(face_));
    // the name this device's player goes by: what they typed, else "You"
    const myName = () => String(typeof savedName === 'function' ? savedName() : '').trim().slice(0, 16) || 'You';
    // robots have names of their own, whatever they are wearing
    const robotName = seat => ['Bolt', 'Widget', 'Sprocket', 'Gizmo', 'Cog', 'Beep'][seat % 6];
    // the face a seated player plays as
    const seatFace = (seat, i) => (LOOKS[seat?.logo] ? seat.logo : ['🐧', '🦊', '🐸', '🦆', '🐷', '🦉'][i % 6]);

    return { LOOKS, ALIAS, face, of, has, behind, body, headMarks, crown, front, FACES, myFace, startPicker, spare, seatFace, robotName, myName, accent };
})();
