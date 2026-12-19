// The briefing before a rescue: Chief Pepper talks to camera, shows the moves, and counts
// everyone in. Shared by both Bouncing Babies pages.
//
// ONE device directs (solo, host-and-play, or the hosting TV): it speaks the lines and says
// when to move on. Every device draws the current scene itself, from nothing but its number,
// so the phones show the same briefing as the big screen without streaming anything.
const BBIntro = (() => {
    const SCENES = [
        { kind: 'camera', line: "Oh! Hello there. I'm Chief Pepper. Tiny problem: the nursery is on fire.",
            cues: [[0, { mood: 'surprised', right: 'palm' }], [.1, { right: 'wave' }], [.42, {}], [.56, { mood: 'worried', left: 'away' }]] },
        { kind: 'camera', line: "Don't panic! These are professional babies. Extremely bouncy. No sense of direction.",
            cues: [[0, { right: 'palm' }], [.17, { right: 'explain' }], [.5, { right: 'thumb' }], [.72, { mood: 'wink', left: 'shrug', right: 'shrug' }]] },
        { kind: 'demo', line: 'My crew holds the net. You tell them where. Tap left or right, and get it under the baby.',
            cues: [[0, { right: 'point' }], [.55, {}]] },
        { kind: 'demo', line: 'Boing! Boing! Boing! Three bounces, and into the ambulance. Beautiful.',
            cues: [[0, {}], [.72, { mood: 'wink', right: 'thumb' }]] },
        { kind: 'camera', line: 'Miss one and you lose a chance, and some time. Miss five and you are out. Clear five waves to win!',
            cues: [[0, { mood: 'worried', right: 'point' }], [.46, { mood: 'worried', right: 'five' }], [.72, { right: 'thumb' }]] },
        { kind: 'count', line: 'Places, everyone!' }
    ];
    const LAST = SCENES.length - 1;
    const BEAT_MS = 850;                      // one number of the countdown
    const COUNT_MS = BEAT_MS * 4;
    const readMs = line => Math.max(3200, 1100 + line.length * 62);

    // speak(line, done) -> true if the line is being said (then we wait for it). done(false)
    // means it was never heard, or was cut off: fall back to reading time.
    function director(speak) {
        let scene = 0, since = null, spoken = false, saidAt = null;
        return {
            get scene() { return scene; },
            skip() {
                if (scene === LAST) return false;
                scene = LAST;
                since = null;
                return true;
            },
            // Returns 'next' on a scene change, 'done' when the game should begin.
            tick(now) {
                const { kind, line } = SCENES[scene];
                if (since === null) {
                    since = now;
                    saidAt = null;
                    const mine = scene;
                    spoken = speak(line, heard => {
                        if (scene !== mine) return;
                        if (heard === false) spoken = false;
                        else saidAt = performance.now();
                    });
                    return null;
                }
                const age = now - since;
                const move = kind === 'count' ? age >= COUNT_MS
                    : spoken ? (saidAt !== null && now - saidAt > 450 && age > 2200) || age > readMs(line) + 6000
                    : age >= readMs(line);
                if (!move) return null;
                if (scene === LAST) return 'done';
                scene++;
                since = null;
                return 'next';
            }
        };
    }

    // Hazard tape across the top: nobody should think the rescue is already running.
    function tape(ctx, now, label) {
        const { rect, caption } = BBArt.kit;
        rect(ctx, 0, 0, 320, 15, '#ffd23f');
        const shift = Math.floor(now / 60) % 16;
        for (let x = -16; x < 336; x += 16) {
            for (let row = 0; row < 15; row += 3) rect(ctx, x + shift + row / 1.5, row, 7, 3, '#140d1f');
        }
        rect(ctx, 66, 1, 188, 13, '#140d1f');
        caption(ctx, label, 160, 11, '#ffd23f', 9);
    }

    // ── drawing a scene (every device) ───────────────────────────────────────
    const stages = new WeakMap();
    const puppets = new WeakMap();
    const SHUT = { open: 0, wide: .5 };

    // The directing device follows its real voice. The others (and a silent screen) mime
    // the same line on their own clock, a beat late like a voice that has to load.
    function performing(stage, scene, t) {
        const live = BBSound.speech;
        if (live) {
            stage.heard = true;
            stage.progress = Math.max(stage.progress, live.progress);
            return live.mouth;
        }
        if (stage.heard) { stage.progress = 1; return SHUT; }
        const late = t - .35;
        stage.progress = Math.max(0, Math.min(1, late / stage.plan.duration));
        return BBSound.mouthAt(stage.plan, late);
    }

    function render(ctx, index, { sounds = false } = {}) {
        const { kit } = BBArt;
        const now = performance.now();
        const scene = SCENES[index] || SCENES[0];
        let stage = stages.get(ctx);
        // a new scene - or the same canvas coming back for another round's briefing
        if (!stage || stage.index !== index || now - stage.last > 1000) {
            const demo = scene.kind === 'demo' ? stage?.demo || null : null;
            stage = { index, at: now, last: now, beat: -1, demo, heard: false, progress: 0, plan: BBSound.mouthPlan(scene.line) };
            stages.set(ctx, stage);
        }
        const t = (now - stage.at) / 1000;
        const dt = Math.min(.05, (now - stage.last) / 1000);
        stage.last = now;
        if (!puppets.has(ctx)) puppets.set(ctx, BBChief.create());
        const chief = puppets.get(ctx);
        const mouth = scene.kind === 'count' ? SHUT : performing(stage, scene, t);
        let act = {};
        for (const [from, cue] of scene.cues || []) if (stage.progress >= from) act = cue;

        if (scene.kind === 'demo') {
            if (!stage.demo || stage.demo.phase !== 'playing') {
                stage.demo = BouncingBabies.create(7);
                BouncingBabies.step(stage.demo, 1.2);
            }
            const game = stage.demo;
            const next = game.babies.filter(b => b.leg < 3)
                .sort((a, b) => (a.start + a.legMs[a.leg]) - (b.start + b.legMs[b.leg]))[0];
            if (next && next.start + next.legMs[next.leg] - game.time < .55) BouncingBabies.move(game, next.leg);
            const events = BouncingBabies.step(game, dt);
            if (sounds) for (const event of events) if (event !== 'wave') BBSound.play(event, { lane: game.lane });
            BBArt.draw(ctx, game);
            const x = BouncingBabies.POSITIONS[game.lane + 1].x;
            const nudge = Math.floor(now / 300) % 2 * 2;
            if (game.lane > 0) kit.caption(ctx, '◀', x - 42 - nudge, 168, '#ffe45c', 13);
            if (game.lane < 2) kit.caption(ctx, '▶', x + 42 + nudge, 168, '#ffe45c', 13);
            // the Chief, picture in picture
            kit.rect(ctx, 232, 19, 84, 72, '#ffd23f');
            kit.rect(ctx, 234, 21, 80, 68, '#3a2458');
            ctx.save();
            ctx.beginPath();
            ctx.rect(234, 21, 80, 68);
            ctx.clip();
            chief.draw(ctx, { x: 274, y: 120, size: .62, now, mouth, ...act });
            ctx.restore();
            tape(ctx, now, 'PRACTICE DEMO');
            return;
        }

        kit.prepare(ctx);
        const wall = now / 1000;
        ctx.fillStyle = '#12091f';
        ctx.fillRect(0, 0, 320, 200);
        ctx.drawImage(kit.backdrop(scene.kind === 'count' ? 0 : 4), 0, 0, 320, 201);
        kit.smoke(ctx, wall, 0);
        ctx.drawImage(kit.tower(), 0, 0, 32, 201);
        kit.fire(ctx, wall, 3, 0);

        if (scene.kind === 'camera') {
            kit.rect(ctx, 0, 0, 320, 200, '#0d0b1d', .25);
            // a baby sails past behind him, which he does not notice
            if (index === 1) {
                const p = (t * .38) % 1;
                kit.baby(ctx, 24 + p * 290, 70 - Math.sin(p * Math.PI) * 45, Math.floor(t * 8), '#ffe066');
            }
            const arrive = index === 0 ? Math.pow(1 - Math.min(1, t / .55), 3) * 200 : 0;
            chief.draw(ctx, { x: 166 + arrive, y: 200, size: 1.08, now, mouth, ...act });
            kit.rect(ctx, 6, 168, 92, 27, '#140d1f', .92);
            kit.rect(ctx, 6, 168, 3, 27, '#ffd23f');
            kit.caption(ctx, 'CHIEF PEPPER', 14, 180, '#ffffff', 10, 'left');
            kit.caption(ctx, 'FIRE BRIGADE', 14, 190, '#55f5ff', 7, 'left');
            if (Math.floor(now / 500) % 2) kit.rect(ctx, 263, 22, 6, 6, '#ff3b4f');
            kit.caption(ctx, 'LIVE', 273, 29, '#ffffff', 9, 'left');
            tape(ctx, now, 'BRIEFING · NOT STARTED');
            return;
        }

        // the countdown
        kit.rect(ctx, 0, 0, 320, 200, '#0d0b1d', .45);
        const beat = Math.min(3, Math.floor((now - stage.at) / BEAT_MS));
        if (beat !== stage.beat) {
            stage.beat = beat;
            BBSound.play(beat === 3 ? 'go' : 'count');
        }
        const grow = 1 - Math.min(1, ((now - stage.at) % BEAT_MS) / 260);
        kit.caption(ctx, 'GET READY…', 160, 44, '#ffffff', 18);
        kit.caption(ctx, beat === 3 ? 'GO!' : String(3 - beat), 160, 132,
            beat === 3 ? '#7dff9a' : '#ffd23f', Math.round(72 + grow * 36));
        tape(ctx, now, beat === 3 ? 'RESCUE!' : 'STARTING SOON');
    }

    return { SCENES, director, render };
})();
