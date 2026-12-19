// Puddle Stomp's sound. A round's whole beat is scheduled at once on the audio clock, so it
// stays in step with what is being judged however busy the page is.
const PuddleSound = (() => {
    let ctx = null, out = null, beatBus = null, soundOn = true, musicOn = true, live = [];

    function unlock() {
        const AC = typeof AudioContext !== 'undefined' ? AudioContext : typeof webkitAudioContext !== 'undefined' ? webkitAudioContext : null;
        if (!AC) return;
        if (!ctx) {
            ctx = new AC();
            out = ctx.createGain(); out.gain.value = .6; out.connect(ctx.destination);
        }
        if (ctx.state === 'suspended') ctx.resume();
    }
    function tone(freq, dur, { type = 'sine', vol = .2, at = null, to = 0, bus = null } = {}) {
        if (!ctx) return;
        const t = at ?? ctx.currentTime, osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, t);
        if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
        gain.gain.setValueAtTime(vol, t);
        gain.gain.exponentialRampToValueAtTime(.001, t + dur);
        osc.connect(gain); gain.connect(bus || out);
        osc.start(t); osc.stop(t + dur + .02);
        if (bus) live.push(osc);
    }
    function hiss(dur, { vol = .3, type = 'bandpass', freq = 1500, to = 0, at = null, bus = null } = {}) {
        if (!ctx) return;
        const t = at ?? ctx.currentTime, buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
        source.buffer = buffer;
        filter.type = type;
        filter.frequency.setValueAtTime(freq, t);
        if (to) filter.frequency.exponentialRampToValueAtTime(to, t + dur);
        gain.gain.setValueAtTime(vol, t);
        gain.gain.exponentialRampToValueAtTime(.001, t + dur);
        source.connect(filter); filter.connect(gain); gain.connect(bus || out);
        source.start(t);
        if (bus) live.push(source);
    }

    function stop() {
        for (const node of live) try { node.stop(); } catch (_) {}
        live = [];
        beatBus?.disconnect();
        beatBus = null;
    }
    // The drums for a round, and the tortoise's wood blocks on each of her stomps.
    // `elapsed` is how far into the round this device already is.
    function round(line, elapsed = 0) {
        stop();
        if (!ctx || ctx.state !== 'running') return;
        beatBus = ctx.createGain(); beatBus.gain.value = 1; beatBus.connect(out);
        const start = ctx.currentTime - elapsed + .02;
        const when = s => (s >= elapsed - .03 ? start + s : null);
        const beats = Math.round(line.endAt / line.beat);
        const BASS = [98, 98, 131, 98, 147, 131, 98, 117];
        for (let i = 0; i < beats; i++) {
            const at = when(i * line.beat), off = when((i + .5) * line.beat);
            if (at !== null && musicOn) {
                tone(120, .14, { vol: .55, to: 48, at, bus: beatBus });                     // drum
                if (i >= 4) tone(BASS[i % 8], line.beat * .8, { type: 'triangle', vol: .22, at, bus: beatBus });
            }
            if (off !== null && musicOn) hiss(.05, { vol: .12, type: 'highpass', freq: 6000, at: off, bus: beatBus });
        }
        if (soundOn) {
            for (const s of line.shown) { const at = when(s); if (at !== null) tone(880, .09, { type: 'square', vol: .2, to: 660, at, bus: beatBus }); }
            for (let i = 0; i < 4; i++) { const at = when(i * line.beat); if (at !== null) tone(i === 3 ? 988 : 660, .1, { type: 'triangle', vol: .25, at, bus: beatBus }); }
        }
    }
    const effects = {
        perfect: () => { hiss(.18, { vol: .35, freq: 2600, to: 700 }); tone(1320, .12, { vol: .18 }); },
        good: () => { hiss(.15, { vol: .28, freq: 1700, to: 500 }); tone(880, .1, { vol: .12 }); },
        zap: () => { hiss(.35, { vol: .5, type: 'highpass', freq: 2500 }); tone(90, .35, { type: 'sawtooth', vol: .3, to: 40 }); },
        thunder: () => { hiss(1.4, { vol: .5, type: 'lowpass', freq: 500, to: 60 }); },
        win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, .2, { type: 'square', vol: .12, at: ctx ? ctx.currentTime + i * .12 : null }))
    };
    function play(name) {
        if (soundOn && ctx?.state === 'running') effects[name]?.();
    }
    function setSound(on) { soundOn = on; }
    function setMusic(on) { musicOn = on; if (!on) stop(); }

    return { unlock, round, play, stop, setSound, setMusic };
})();
