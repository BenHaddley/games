// Kaboom Critters' sound, all made here: a sneaky bass line and the bomb's noises.
const KaboomSound = (() => {
    let ctx = null, master = null, musicGain = null, sfxGain = null, timer = 0, step = 0, next = 0, tempo = .24;
    let soundOn = true, musicOn = false, wanted = false, heated = 0;

    function unlock() {
        const AC = typeof AudioContext !== 'undefined' ? AudioContext : typeof webkitAudioContext !== 'undefined' ? webkitAudioContext : null;
        if (!AC) return;
        if (!ctx) {
            ctx = new AC();
            master = ctx.createGain(); master.connect(ctx.destination);
            musicGain = ctx.createGain(); musicGain.gain.value = .22; musicGain.connect(master);
            sfxGain = ctx.createGain(); sfxGain.gain.value = .55; sfxGain.connect(master);
        }
        if (ctx.state === 'suspended') ctx.resume();
        run();
    }

    function tone(freq, dur, { type = 'square', vol = .2, when = 0, to = 0, bus = sfxGain } = {}) {
        if (!ctx) return;
        const t = ctx.currentTime + when, osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, t);
        if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
        gain.gain.setValueAtTime(vol, t);
        gain.gain.exponentialRampToValueAtTime(.001, t + dur);
        osc.connect(gain); gain.connect(bus);
        osc.start(t); osc.stop(t + dur + .02);
    }
    function noise(dur, { vol = .4, freq = 900, to = 80, when = 0 } = {}) {
        if (!ctx) return;
        const t = ctx.currentTime + when, buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
        source.buffer = buffer;
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(freq, t);
        filter.frequency.exponentialRampToValueAtTime(to, t + dur);
        gain.gain.setValueAtTime(vol, t);
        gain.gain.exponentialRampToValueAtTime(.001, t + dur);
        source.connect(filter); filter.connect(gain); gain.connect(sfxGain);
        source.start(t);
    }

    const effects = {
        // the tick climbs as the round drags on
        tick: () => { tone(1100 + heated * 900, .04, { type: 'square', vol: .08 + heated * .1 }); if (heated > .55) tone(700 + heated * 500, .03, { vol: .07, when: .09 }); },
        // two thumps in the chest, for whoever is holding it
        heart: () => { for (const [when, vol] of [[0, .8], [.17, .55]]) tone(72, .16, { type: 'sine', vol, when, to: 38 }); },
        throw: () => { tone(300, .3, { type: 'triangle', vol: .25, to: 1100 }); noise(.2, { vol: .08, freq: 3000, to: 600 }); },
        catch: () => { tone(520, .09, { vol: .2, to: 240 }); tone(880, .1, { vol: .14, when: .08 }); },
        boom: () => {
            noise(1.4, { vol: .9, freq: 1600, to: 50 });
            tone(120, .9, { type: 'sine', vol: .7, to: 30 });
            [523, 415, 311].forEach((f, i) => tone(f, .28, { type: 'sawtooth', vol: .1, when: .9 + i * .26, to: f * .94 }));
        },
        // Thud or Through: a door that did not give, and paper that did
        thud: () => { noise(.35, { vol: .8, freq: 500, to: 60 }); tone(95, .4, { type: 'sine', vol: .7, to: 40 }); tone(210, .5, { type: 'triangle', vol: .2, when: .12, to: 90 }); },
        rip: () => { noise(.3, { vol: .5, freq: 7000, to: 1200 }); [659, 880, 1175].forEach((f, i) => tone(f, .12, { vol: .12, when: .1 + i * .08 })); },
        ready: () => [392, 494, 587].forEach((f, i) => tone(f, .14, { vol: .14, when: i * .13 })),
        win: () => [523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, .2, { vol: .16, when: i * .12 }))
    };
    function play(name) {
        if (soundOn && ctx?.state === 'running') effects[name]?.();
    }

    // A tiptoeing bass line that gathers more and more on top of it: a drum, then an edgy
    // shimmer, climbing a semitone at a time. It follows how long the round has run, never
    // the hidden fuse.
    const BASS = [110, 0, 131, 0, 147, 0, 156, 147, 110, 0, 131, 0, 165, 156, 147, 0];
    const HIGH = [0, 0, 0, 440, 0, 0, 0, 0, 0, 0, 0, 523, 0, 494, 0, 466];
    function run() {
        if (!ctx || !musicOn || !wanted || timer) return;
        next = ctx.currentTime + .05;
        timer = setInterval(() => {
            while (next < ctx.currentTime + .15) {
                const when = next - ctx.currentTime, beat = step % 16;
                const up = Math.pow(2, Math.floor(heated * 6) / 12);
                if (BASS[beat]) tone(BASS[beat] * up, tempo * .8, { type: 'triangle', vol: .7, when, bus: musicGain });
                if (HIGH[beat]) tone(HIGH[beat] * up, tempo * .5, { type: 'square', vol: .18, when, bus: musicGain });
                if (heated > .25 && beat % 4 === 0) tone(95, .12, { type: 'sine', vol: .75, when, to: 45, bus: musicGain });
                if (heated > .45 && beat % 2 === 1) noise(.04, { vol: .06, freq: 8000, to: 5000, when });
                if (heated > .6) tone((beat % 2 ? 932 : 880) * up, tempo * .9, { type: 'sawtooth', vol: .05 + (heated - .6) * .12, when, bus: musicGain });
                if (heated > .8 && beat % 2 === 0) tone(220 * up, tempo * .6, { type: 'sawtooth', vol: .14, when, bus: musicGain });
                step++;
                next += tempo;
            }
        }, 40);
    }
    function stop() {
        if (timer) clearInterval(timer);
        timer = 0;
    }
    // `heat` 0..1 hurries it along
    function music(playing, heat = 0) {
        wanted = playing;
        heated = heat;
        tempo = .24 - heat * .11;
        if (wanted && musicOn) run(); else stop();
    }
    function setMusic(on) { musicOn = on; if (on) run(); else stop(); }
    function setSound(on) { soundOn = on; }

    return { unlock, play, music, setMusic, setSound };
})();
