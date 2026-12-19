// Music and sound effects for Bouncing Babies (both pages). Everything is synthesised;
// the tunes are original. Loaded after audio.js, whose tone() plays through these two
// bindings.
let AC;
let sfxGain;

const BBSound = (() => {
    const SFX_LEVEL = .95;
    const MUSIC_LEVEL = .19;
    let musicGain = null, echo = null, noiseBuffer = null;
    let soundOn = true, musicOn = true;
    let track = 'menu', options = { level: 2, urgent: false };
    let timer = null, step = 0, next = 0, fill = 0;

    const hz = midi => 440 * Math.pow(2, (midi - 69) / 12);

    function build() {
        const Context = window.AudioContext || window.webkitAudioContext;
        if (!Context) return false;
        AC = new Context();
        const limiter = AC.createDynamicsCompressor();
        limiter.threshold.value = -10;
        limiter.ratio.value = 6;
        limiter.connect(AC.destination);
        sfxGain = AC.createGain();
        sfxGain.gain.value = soundOn ? SFX_LEVEL : 0;
        sfxGain.connect(limiter);
        musicGain = AC.createGain();
        musicGain.gain.value = musicOn ? MUSIC_LEVEL : 0;
        musicGain.connect(limiter);
        // a short echo for the melody
        echo = AC.createGain();
        echo.gain.value = .22;
        const delay = AC.createDelay(1), feedback = AC.createGain();
        delay.delayTime.value = .23;
        feedback.gain.value = .28;
        echo.connect(delay); delay.connect(feedback); feedback.connect(delay); delay.connect(musicGain);
        noiseBuffer = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        return true;
    }

    // Call from any user gesture: browsers only let audio start from one.
    function unlock() {
        try {
            if (!AC && !build()) return;
            if (AC.state === 'suspended') AC.resume().catch(() => {});
            if (!timer) timer = setInterval(schedule, 30);
        } catch (_) { /* A browser can play without Web Audio support. */ }
    }

    function noise(dur, { vol = .3, when = 0, type = 'highpass', freq = 6000, slide = 0, dest = null } = {}) {
        if (!AC) return;
        const t = AC.currentTime + when;
        const source = AC.createBufferSource(), filter = AC.createBiquadFilter(), gain = AC.createGain();
        source.buffer = noiseBuffer;
        filter.type = type;
        filter.frequency.setValueAtTime(freq, t);
        if (slide) filter.frequency.exponentialRampToValueAtTime(slide, t + dur);
        gain.gain.setValueAtTime(vol, t);
        gain.gain.exponentialRampToValueAtTime(.001, t + dur);
        source.connect(filter); filter.connect(gain); gain.connect(dest || sfxGain);
        source.start(t, Math.random() * .5);
        source.stop(t + dur + .02);
    }

    // A tone that wobbles: springs, cries and sirens.
    function wobble(freqs, dur, { type = 'sine', vol = .3, when = 0, rate = 18, depth = 30, lp = 0, dest = null } = {}) {
        if (!AC) return;
        const t = AC.currentTime + when;
        const osc = AC.createOscillator(), lfo = AC.createOscillator(), amount = AC.createGain(), gain = AC.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freqs[0], t);
        freqs.slice(1).forEach((f, i) => osc.frequency.exponentialRampToValueAtTime(f, t + dur * (i + 1) / (freqs.length - 1)));
        lfo.frequency.value = rate;
        amount.gain.value = depth;
        lfo.connect(amount); amount.connect(osc.frequency);
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(vol, t + .02);
        gain.gain.exponentialRampToValueAtTime(.001, t + dur);
        let out = osc;
        if (lp) {
            const filter = AC.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = lp;
            osc.connect(filter);
            out = filter;
        }
        out.connect(gain); gain.connect(dest || sfxGain);
        osc.start(t); lfo.start(t);
        osc.stop(t + dur + .03); lfo.stop(t + dur + .03);
    }

    // ── sound effects ────────────────────────────────────────────────────────
    function duck(seconds = .8) {
        if (!AC || !musicOn) return;
        const g = musicGain.gain, t = AC.currentTime;
        g.cancelScheduledValues(t);
        g.setValueAtTime(g.value, t);
        g.linearRampToValueAtTime(MUSIC_LEVEL * .25, t + .05);
        g.setValueAtTime(MUSIC_LEVEL * .25, t + seconds);
        g.linearRampToValueAtTime(MUSIC_LEVEL, t + seconds + .4);
    }

    function panner(lane) {
        if (!AC.createStereoPanner || lane === undefined) return sfxGain;
        const node = AC.createStereoPanner();
        node.pan.value = (lane - 1) * .6;
        node.connect(sfxGain);
        return node;
    }

    const effects = {
        jump() {
            wobble([520, 980], .2, { vol: .12, rate: 14, depth: 18 });
            tone(1180, .07, { type: 'triangle', vol: .08, when: .17 });
        },
        bounce({ lane = 1 } = {}) {
            // the spring rises with each net position, so a full rescue plays a little scale
            const base = [196, 247, 294][lane] ?? 247, dest = panner(lane);
            wobble([base, base * 3, base * 2.2], .26, { vol: .34, rate: 26, depth: base * .22, dest });
            tone(base * 4, .09, { type: 'square', vol: .1, slide: base * 6, lp: 3200, dest });
            noise(.05, { vol: .18, type: 'lowpass', freq: 900, dest });
        },
        save() {
            [72, 76, 79, 84].forEach((n, i) => tone(hz(n), .13, { type: 'square', vol: .13, when: i * .055, lp: 4200 }));
            tone(hz(96), .25, { type: 'sine', vol: .1, when: .22 });
            wobble([880, 660, 880], .32, { vol: .07, when: .05, rate: 3, depth: 8 });
        },
        miss() {
            noise(.16, { vol: .5, type: 'lowpass', freq: 500, slide: 80 });
            tone(150, .22, { type: 'sine', vol: .5, slide: 45 });
            // a cartoon "waah" from a baby who is cross, not hurt
            for (const [when, pitch] of [[.16, 620], [.45, 560]]) {
                wobble([pitch * .8, pitch, pitch * .7], .26, { type: 'sawtooth', vol: .09, when, rate: 9, depth: 28, lp: 1700 });
            }
            duck(.6);
        },
        wave() {
            [67, 72, 76, 79].forEach((n, i) => tone(hz(n), .14, { type: 'square', vol: .14, when: i * .09, lp: 3000 }));
            tone(hz(84), .45, { type: 'square', vol: .14, when: .36, lp: 3000 });
            for (let i = 0; i < 6; i++) noise(.05, { vol: .1 + i * .02, when: i * .055, type: 'bandpass', freq: 1800 });
            noise(.5, { vol: .16, when: .36, freq: 5000 });
            duck(.9);
        },
        sendoff() {
            // a ragged "hoo-ray" from the crew, then the ambulance's two-tone as it leaves
            for (const [when, pitch] of [[.15, 330], [.2, 415], [.27, 494], [.75, 370], [.8, 466], [.88, 554]]) {
                wobble([pitch * .85, pitch * 1.25, pitch], .42, { type: 'sawtooth', vol: .05, when, rate: 7, depth: 9, lp: 1800 });
            }
            noise(1.1, { vol: .1, when: .15, type: 'bandpass', freq: 1500 });
            for (let i = 0; i < 7; i++) {
                tone(i % 2 ? 660 : 880, .4, { type: 'square', vol: .13 * (1 - i / 9), when: 1.5 + i * .42, lp: 2000 });
            }
            duck(4.4);
        },
        win() {
            // opens with the title theme's own hook, then the flourish
            [[76, 0], [79, .11], [84, .22], [79, .39], [81, .5], [84, .61], [88, .78]].forEach(([n, when]) => {
                tone(hz(n), .2, { type: 'square', vol: .15, when, lp: 3800 });
                tone(hz(n - 12), .2, { type: 'triangle', vol: .2, when });
            });
            [72, 76, 79, 84].forEach(n => tone(hz(n), .9, { type: 'square', vol: .07, when: 1, lp: 2600 }));
            noise(1.1, { vol: .22, when: 1, freq: 4200 });
            duck(2.2);
        },
        over() {
            [[58, 0, .28], [57, .3, .28], [56, .6, .28]].forEach(([n, when, dur]) =>
                wobble([hz(n + 1), hz(n)], dur, { type: 'sawtooth', vol: .2, when, rate: 5, depth: 3, lp: 900 }));
            wobble([hz(55), hz(52)], .9, { type: 'sawtooth', vol: .2, when: .9, rate: 6, depth: 6, lp: 800 });
            duck(1.9);
        },
        count() {
            tone(660, .14, { type: 'square', vol: .2, lp: 3000 });
            noise(.05, { vol: .12, type: 'bandpass', freq: 1500 });
        },
        go() {
            [1320, 1320].forEach((f, i) => tone(f, .18, { type: 'square', vol: .2, when: i * .12, lp: 4000 }));
            noise(.4, { vol: .14, freq: 5000 });
        },
        move() {
            noise(.07, { vol: .07, type: 'bandpass', freq: 700, slide: 2400 });
            tone(330, .05, { type: 'triangle', vol: .08, slide: 440 });
        }
    };

    function play(name, info) {
        if (!soundOn || AC?.state !== 'running') return;
        effects[name]?.(info);
    }

    // ── music: a little step sequencer, 16 steps to the bar ──────────────────
    // Each bar: bass root, triad, and a 16-step melody (0 = rest).
    const bar = (root, chord, melody) => ({ root, chord, melody: melody.split(' ').map(Number) });
    const TRACKS = {
        menu: {
            bpm: 112, swing: .14, bars: [
                bar(48, [64, 67, 72], '76 0 79 84 0 0 79 0 81 0 84 0 79 0 0 0'),
                bar(45, [64, 69, 72], '76 0 0 72 0 74 76 0 81 0 79 0 76 0 0 0'),
                bar(41, [65, 69, 72], '77 0 81 84 0 0 81 0 77 0 76 0 74 0 72 0'),
                bar(43, [62, 67, 71], '74 0 79 0 83 0 86 0 84 83 81 79 74 0 0 0')
            ]
        },
        play: {
            bpm: 132, swing: 0, bars: [
                bar(45, [64, 69, 72], '81 0 76 0 81 83 84 0 83 0 81 0 76 0 0 0'),
                bar(41, [65, 69, 72], '81 0 77 0 81 0 84 0 86 84 81 0 77 0 0 0'),
                bar(48, [64, 67, 72], '79 0 76 0 79 81 84 0 88 0 84 0 79 0 0 0'),
                bar(43, [62, 67, 71], '79 0 74 0 79 0 83 0 86 83 79 0 81 83 0 0')
            ]
        },
        zigzag: {
            bpm: 140, swing: 0, bars: [
                bar(50, [65, 69, 74], '86 0 81 0 86 0 81 0 85 86 89 0 86 0 0 0'),
                bar(45, [64, 69, 72], '84 0 81 0 84 0 81 0 83 84 88 0 84 0 0 0'),
                bar(52, [64, 68, 71], '83 0 80 0 83 0 80 0 88 0 86 0 83 0 80 0'),
                bar(45, [64, 69, 72], '81 84 88 84 81 84 88 84 93 0 88 0 81 0 0 0')
            ]
        },
        finale: {
            bpm: 148, swing: 0, bars: [
                bar(47, [66, 71, 74], '83 0 83 86 90 0 86 0 88 0 86 0 83 0 86 0'),
                bar(43, [67, 71, 74], '86 0 86 91 95 0 91 0 90 0 86 0 83 0 0 0'),
                bar(50, [66, 69, 74], '90 0 86 0 90 93 0 90 88 0 86 0 81 0 86 0'),
                bar(45, [64, 69, 73], '88 0 85 0 81 0 85 0 88 90 92 93 95 0 0 0')
            ]
        },
        results: {
            bpm: 92, swing: .12, bars: [
                bar(41, [65, 69, 72], '81 0 0 0 84 0 0 0 81 0 79 0 77 0 0 0'),
                bar(43, [62, 67, 71], '79 0 0 0 83 0 0 0 86 0 83 0 79 0 0 0'),
                bar(40, [64, 67, 71], '79 0 0 0 76 0 79 0 83 0 0 0 81 0 79 0'),
                bar(45, [64, 69, 72], '81 0 0 0 76 0 0 0 72 0 74 0 76 0 0 0')
            ]
        }
    };

    function schedule() {
        if (!AC || AC.state !== 'running' || !musicOn || document.hidden) { next = 0; return; }
        const song = TRACKS[track];
        const sixteenth = 60 / song.bpm / 4;
        if (next < AC.currentTime) next = AC.currentTime + .05;
        while (next < AC.currentTime + .15) {
            const swing = step % 2 ? sixteenth * song.swing * 2 : 0;
            playStep(song, step, next - AC.currentTime + swing, sixteenth);
            next += sixteenth;
            step = (step + 1) % (song.bars.length * 16);
        }
    }

    function playStep(song, index, when, sixteenth) {
        const s = index % 16;
        const { root, chord, melody } = song.bars[Math.floor(index / 16)];
        const { level, urgent } = options;
        const soft = track === 'results';
        const dest = musicGain;
        if (fill > 0) {
            fill--;
            noise(.06, { vol: .12 + (4 - fill) * .05, when, type: 'bandpass', freq: 1700, dest });
        }
        // drums
        if (!soft && (s % 8 === 0 || (level > 1 && s === 10))) tone(140, .11, { vol: .75, slide: 45, when, dest });
        if (!soft && s % 8 === 4) {
            noise(.11, { vol: .3, when, type: 'bandpass', freq: 1900, dest });
            tone(210, .06, { type: 'triangle', vol: .2, when, dest });
        }
        if (urgent ? true : s % 2 === 0) noise(.03, { vol: s % 4 === 2 ? .13 : .06, when, freq: 8000, dest });
        // walking, octave-bouncing bass
        const walk = { 0: 0, 3: 0, 4: 12, 6: 7, 8: 0, 11: 12, 12: 7, 14: 10 }[s];
        if (walk !== undefined && (!soft || s % 4 === 0)) tone(hz(root + walk), sixteenth * 1.7, { type: 'triangle', vol: .55, when, dest });
        // chord stabs on the off-beat, then an arpeggio when things hot up
        if (level >= 2 && !soft && s % 4 === 2) {
            for (const note of chord) tone(hz(note), sixteenth * .9, { type: 'square', vol: .06, when, lp: 2600, dest });
        }
        if (soft && s === 0) for (const note of chord) tone(hz(note), sixteenth * 15, { type: 'triangle', vol: .13, when, attack: .08, dest });
        if (level >= 3 && s % 2 === 1) tone(hz(chord[(s >> 1) % 3] + 12), sixteenth * .8, { type: 'square', vol: .045, when, lp: 3800, dest });
        const note = melody[s];
        if (note && level >= 1) {
            const pitch = hz(note - 12 + (urgent ? 12 : 0));
            const length = sixteenth * (soft ? 3.5 : 1.7);
            tone(pitch, length, { type: soft ? 'triangle' : 'square', vol: soft ? .3 : .15, when, lp: 3400, dest });
            tone(pitch, length, { type: 'square', vol: .05, when, lp: 2400, dest: echo });
        }
    }

    // Which tune, how full (0 rhythm only … 3 everything) and whether to panic.
    function music(name, wanted = {}) {
        options = { level: wanted.level ?? 2, urgent: Boolean(wanted.urgent) };
        if (name === track || !TRACKS[name]) return;
        track = name;
        step = 0;
        fill = name === 'results' || name === 'menu' ? 0 : 4;   // a snare pick-up into the chase
    }

    // ── speech ───────────────────────────────────────────────────────────────
    // Browsers default to whatever voice comes first, often the flattest one installed,
    // so rank them: neural and downloaded voices, then Chrome's network voices.
    const NOVELTY = /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|junior|ralph|fred|kathy)\b/;
    const ROBOTIC = /\b(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley|espeak)\b/;
    const LIKED = ['google uk english male', 'google uk english female', 'daniel', 'serena', 'kate', 'oliver',
        'arthur', 'google us english', 'samantha', 'karen', 'moira', 'alex'];
    const broken = new Set();
    let primed = false, current = null, queued = null, cancelledAt = 0;
    const synth = () => typeof speechSynthesis === 'undefined' ? null : speechSynthesis;

    function voiceScore(voice) {
        const name = voice.name.toLowerCase();
        const liked = LIKED.findIndex(v => name.includes(v));
        return (NOVELTY.test(name) ? -300 : 0) + (ROBOTIC.test(name) ? -200 : 0)
            + (/natural|neural|premium/.test(name) ? 120 : 0) + (/enhanced/.test(name) ? 90 : 0)
            + (/google/.test(name) ? 60 : 0) + (liked < 0 ? 0 : (LIKED.length - liked) * 3)
            + (/^en[-_]gb/i.test(voice.lang) ? 4 : 0);
    }
    function pickVoice() {
        const english = (synth()?.getVoices?.() || []).filter(v => /^en/i.test(v.lang) && !broken.has(v.name));
        return english.sort((a, b) => voiceScore(b) - voiceScore(a))[0] || null;
    }
    // Emoji and dashes get read aloud ("fox face, Aster") - say only the words.
    const clean = text => String(text).replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, '')
        .replace(/\s*[—–·]\s*/g, ', ').replace(/\s+/g, ' ').replace(/^[,\s]+/, '').trim();

    // ── lip sync ─────────────────────────────────────────────────────────────
    // A timeline of mouth shapes for a line: one shape per vowel group, lips shut on
    // m/b/p and at punctuation. `open` and `wide` are 0..1; times are seconds at rate 1.
    function mouthPlan(text) {
        const keys = [];
        let time = 0;
        const add = (seconds, open, wide, char) => { keys.push({ t: time, open, wide, char }); time += seconds * 1.1; };
        for (const match of String(text).matchAll(/[A-Za-z'’]+|\d+|[.!?:;,]/g)) {
            const token = match[0].toLowerCase(), at = match.index;
            if (/^[.!?:;]$/.test(token)) { add(.36, 0, .5, at); continue; }
            if (token === ',') { add(.18, 0, .5, at); continue; }
            const word = /^\d/.test(token) ? 'one' : token.replace(/([^aeiouy'’l])e$/, '$1');
            let end = 0;
            for (const vowel of word.matchAll(/[aeiouy]+/g)) {
                const before = word.slice(end, vowel.index);
                if (/[mbp]/.test(before)) add(.06, 0, .45, at);
                else if (/[fv]/.test(before)) add(.06, .14, .75, at);
                else if (before) add(.045, .25, .6, at);
                const v = vowel[0];
                const [open, wide] = /^(oo|u|ew)/.test(v) ? [.42, 0] : v[0] === 'o' ? [.78, .15]
                    : v[0] === 'a' ? [1, .65] : [.52, 1];
                add(v.length > 1 ? .13 : .1, open, wide, at);
                end = vowel.index + v.length;
            }
            const tail = word.slice(end);
            if (tail) add(.05, /[mbp]$/.test(tail) ? 0 : .2, .55, at);
            add(.02, .15, .5, at);
        }
        return { keys, duration: time };
    }
    function mouthAt(plan, seconds) {
        if (seconds < 0 || seconds >= plan.duration) return { open: 0, wide: .5 };
        let found = plan.keys[0];
        for (const key of plan.keys) { if (key.t > seconds) break; found = key; }
        return { open: found.open, wide: found.wide };
    }

    // One utterance per sentence: every sentence start re-syncs the mouth, which matters for
    // network voices (they report no word positions).
    function sentences(text) {
        const parts = [];
        for (const piece of text.match(/[^.!?:]+[.!?:]*\s*/g) || [text]) {
            if (parts.length && parts[parts.length - 1].length < 14) parts[parts.length - 1] += piece;
            else parts.push(piece);
        }
        return parts.map(part => part.trim()).filter(Boolean).map(part => ({ text: part, plan: mouthPlan(part) }));
    }
    let pace = 1;               // how this voice's speed compares with the plan, learnt as it talks

    // Speech has to be unlocked from a gesture too (iOS allows it no other way).
    function prime() {
        if (primed || !synth()) return;
        try { synth().speak(new SpeechSynthesisUtterance(' ')); primed = true; pickVoice(); } catch (_) {}
    }

    function hush() {
        const cut = current;
        if (cut) { clearTimeout(cut.timer); clearTimeout(cut.watch); }
        current = queued = null;
        cancelledAt = performance.now();
        try { synth()?.cancel(); } catch (_) {}
        cut?.onend?.(false);
    }

    function finish(job) {
        if (current !== job) return;
        clearTimeout(job.timer); clearTimeout(job.watch);
        current = null;
        job.onend?.(job.started);      // false: it never made a sound
        if (queued && !current) { const next = queued; queued = null; start(next); }
    }

    function start(job) {
        current = job;
        job.partStarted = false;
        // never cancel and speak in the same tick - that wedges Chrome
        setTimeout(() => speakPart(job), Math.max(0, cancelledAt + 90 - performance.now()));
    }

    function speakPart(job) {
        if (current !== job) return;
        const part = job.parts[job.index];
        try {
            const u = new SpeechSynthesisUtterance(part.text);
            const voice = pickVoice();
            if (voice) { u.voice = voice; u.lang = voice.lang; }
            u.rate = 1.02;
            job.partStarted = false;
            // a network voice can fail or stall: drop it and use the next best
            const giveUp = () => {
                if (current !== job || !voice || job.retried) return finish(job);
                job.retried = true;
                broken.add(voice.name);
                clearTimeout(job.timer);
                try { synth().cancel(); } catch (_) {}
                cancelledAt = performance.now();
                start(job);
            };
            let began = 0;
            u.onstart = () => {
                if (job.utterance !== u) return;
                job.started = job.partStarted = true;
                began = job.partAt = performance.now();
                clearTimeout(job.watch);
                duck(Math.min(8, .4 + part.text.length * .075));
            };
            // local voices say where they are: pull the mouth back into step
            u.onboundary = event => {
                if (job.utterance !== u || event.name === 'sentence') return;
                const key = part.plan.keys.find(k => k.char >= event.charIndex);
                if (key) job.partAt = performance.now() - key.t * pace * 1000;
            };
            u.onend = () => {
                if (job.utterance !== u || current !== job) return;
                const ratio = began ? (performance.now() - began) / 1000 / part.plan.duration : 0;
                if (ratio > .6 && ratio < 1.7) pace = (pace + ratio) / 2;
                if (++job.index >= job.parts.length) { job.index--; return finish(job); }
                clearTimeout(job.timer);
                speakPart(job);
            };
            u.onerror = () => { if (job.utterance === u && current === job) giveUp(); };
            job.utterance = u;                       // keep it alive, or Chrome drops its events
            clearTimeout(job.watch);
            job.watch = setTimeout(() => { if (!job.partStarted) giveUp(); }, 2500);
            clearTimeout(job.timer);
            job.timer = setTimeout(() => finish(job), 4000 + part.text.length * 110);
            synth().speak(u);
        } catch (_) { finish(job); }
    }

    // What the voice is doing right now, for a face to follow: null when nothing is being said.
    function speech() {
        if (!current) return null;
        const part = current.parts[current.index];
        const seconds = current.partStarted ? (performance.now() - current.partAt) / 1000 / pace : -1;
        const before = current.parts.slice(0, current.index).reduce((n, q) => n + q.text.length, 0);
        const total = current.parts.reduce((n, q) => n + q.text.length, 0);
        const within = Math.max(0, Math.min(1, seconds / part.plan.duration));
        return { mouth: mouthAt(part.plan, seconds), progress: (before + within * part.text.length) / total };
    }

    // Returns true if the line will be spoken. A line already being said is allowed to
    // finish (only the newest waits behind it) unless the new one is urgent.
    function say(text, { urgent = false, onend } = {}) {
        if (!primed || !synth() || document.hidden) return false;
        const words = clean(text);
        if (!words) return false;
        const job = { parts: sentences(words), index: 0, onend };
        if (current && !urgent) { queued = job; return true; }
        if (current) hush();
        start(job);
        return true;
    }

    function setSound(on) {
        soundOn = on;
        if (sfxGain) sfxGain.gain.value = on ? SFX_LEVEL : 0;
    }

    function setMusic(on) {
        musicOn = on;
        if (musicGain) {
            musicGain.gain.cancelScheduledValues(AC.currentTime);
            musicGain.gain.value = on ? MUSIC_LEVEL : 0;
        }
    }

    // Audio can only start from a gesture, so the first tap or key anywhere opens it.
    if (typeof document !== 'undefined' && typeof window !== 'undefined' && window.addEventListener) {
        for (const type of ['pointerdown', 'keydown', 'touchend', 'click']) {
            window.addEventListener(type, () => { unlock(); prime(); }, { passive: true, capture: true });
        }
    }

    return { unlock, play, music, duck, setSound, setMusic, say, prime, hush, TRACKS, mouthPlan, mouthAt,
        get speech() { return speech(); },
        get track() { return track; },
        get primed() { return primed; } };
})();
