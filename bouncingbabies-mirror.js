// How a big screen shows a rescue that is happening on somebody's phone.
//
// The phone owns its game and reports it: snapshots ("keyframes") a few times a second, and each
// net move the moment it happens. The screen never guesses ahead. It draws
//
//        world(R) = replay( newest keyframe at or before R, the moves since, up to R )
//
// where R trails the phone by a PLAYOUT DELAY measured from how late its own arrivals run (the
// slow tail, plus a margin) - a video jitter buffer. By the time R reaches a baby's landing, the
// move that decides the catch has normally arrived, so nothing is corrected.
//
// It depends on step() giving the same answer however time is sliced (see bouncingbabies-play.js).
// Pure: no DOM, no timers, the wall clock is an argument.
const BBMirror = (() => {
    const G = typeof BouncingBabies !== 'undefined' ? BouncingBabies : require('./bouncingbabies-play.js');

    const MIN_DELAY = .05;       // a spectator on the host's own wifi still wants a beat of margin
    const MAX_DELAY = .8;
    const DELAY_MARGIN = .03;
    const WINDOW_MS = 16000;     // how long an arrival sample counts
    const MAX_SAMPLES = 40;
    const RESYNC = .75;          // further out than this the clock jumps instead of slewing
    const DEADBAND = .004;
    const GAIN = .6;             // seconds of rate change per second of error...
    const MAX_SLEW = .06;        // ...never more than 6% - slower is invisible, faster is a wobble
    const MAX_KEYFRAMES = 40;
    const GLIDE = .12;           // seconds for a correction to fade out of view (see carryShift)

    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

    function create() {
        const m = {
            round: null, pilots: new Map(), R: null, lastW: null,
            samples: [],          // when keyframes arrived vs the game time they carry
            stats: { resyncs: 0, holds: 0, rebases: 0, lateMoves: 0, delay: MIN_DELAY, keyframes: 0 }
        };

        function pilot(id) {
            if (!m.pilots.has(id)) {
                m.pilots.set(id, { id, order: 0, slot: 0, name: '', logo: '', forfeit: false, snaps: [], moves: [],
                    world: null, applied: 0, dirty: true });
            }
            return m.pilots.get(id);
        }

        function reset(round) {
            m.round = round;
            m.pilots.clear();
            m.samples = [];
            m.R = null;
            m.lastW = null;
        }

        // ── what arrives ───────────────────────────────────────────────────
        // Keyframes: { round, t, en, sims: [{ id, game, ... }] }. `w` is the local wall clock (ms).
        function adopt(state, w) {
            if (!state || !state.sims) return;
            if (state.round !== m.round) reset(state.round);
            // `t` is the game clock the keyframe was taken at
            const hostT = typeof state.t === 'number' ? state.t
                : state.sims.length ? Math.max(...state.sims.map(s => s.game.time)) : null;
            if (hostT !== null) {
                m.samples.push({ w, o: w / 1000 - hostT });
                while (m.samples.length > MAX_SAMPLES || (m.samples.length > 1 && w - m.samples[0].w > WINDOW_MS)) m.samples.shift();
            }
            const seen = new Set();
            state.sims.forEach((sim, order) => {
                seen.add(sim.id);
                const rec = pilot(sim.id);
                rec.order = order; rec.slot = sim.slot; rec.name = sim.name; rec.logo = sim.logo || ''; rec.forfeit = sim.forfeit;
                const last = rec.snaps[rec.snaps.length - 1];
                if (!last || sim.game.time !== last.t || state.en !== last.en) {
                    rec.snaps.push({ t: sim.game.time, en: state.en ?? 0, game: sim.game });
                    m.stats.keyframes++;
                }
                if (rec.snaps.length > MAX_KEYFRAMES) rec.snaps.shift();
                rec.dirty = true;
            });
            for (const id of [...m.pilots.keys()]) if (!seen.has(id)) m.pilots.delete(id);
        }

        // A net move as it happened: { id, lane, t, n }.
        function move(ev) {
            const rec = m.pilots.get(ev.id);
            if (!rec) return;
            if (rec.moves.some(x => x.n === ev.n)) return;
            rec.moves.push({ n: ev.n, t: ev.t, lane: ev.lane });
            rec.moves.sort((a, b) => a.n - b.n);
            if (rec.world && ev.t < rec.world.time - 1e-9) { rec.dirty = true; m.stats.lateMoves++; }
            if (rec.moves.length > 200) rec.moves.splice(0, rec.moves.length - 200);
        }

        // ── the clock ──────────────────────────────────────────────────────
        function target(w) {
            if (!m.samples.length) return null;
            let min = Infinity;
            for (const s of m.samples) if (s.o < min) min = s.o;
            const excess = m.samples.map(s => s.o - min).sort((a, b) => a - b);
            const tail = excess[Math.min(excess.length - 1, Math.floor(excess.length * .95))];
            m.stats.delay = clamp(tail + DELAY_MARGIN, MIN_DELAY, MAX_DELAY);
            return w / 1000 - min - m.stats.delay;
        }

        function steer(w) {
            const goal = target(w);
            if (goal === null) return false;
            if (m.R === null) {
                m.R = goal;
            } else {
                // Free-run one frame at the nominal rate FIRST, then measure the error
                // at the same instant as the target. (Comparing the target at "now"
                // with an R from the previous frame reads one frame behind, and the
                // controller then parks R a frame ahead of where it was asked to be.)
                const dt = Math.max(0, w - m.lastW) / 1000;
                m.R += dt;
                const err = goal - m.R;
                if (err > RESYNC) {
                    m.R = goal;                      // far behind: skipping FORWARD is harmless
                    m.stats.resyncs++;
                } else if (err < -RESYNC) {
                    // Far ahead (the host's own clock stalled, say): stand still until the
                    // target catches up. Rewinding a world the audience has already watched
                    // is the one thing a spectator must never do.
                    m.R -= dt;
                    m.stats.holds++;
                } else {
                    const slew = Math.abs(err) < DEADBAND ? 0 : clamp(err * GAIN, -MAX_SLEW, MAX_SLEW);
                    m.R += dt * slew;
                }
            }
            m.lastW = w;
            return true;
        }

        // ── the worlds ─────────────────────────────────────────────────────
        function stepTo(world, t, events) {
            if (t > world.time) for (const e of G.step(world, t - world.time)) if (events) events.add(e);
        }

        // When a keyframe disagrees with what is on screen (the host applied a late
        // tap a little after we guessed), the baby should GLIDE to where it really
        // is, not teleport. Remember how far each baby is from its true place and let
        // draw() fade that out over GLIDE seconds. Both worlds are at the same R.
        function carryShift(rec, before, after) {
            const shift = {};
            const old = rec.shift || {};
            for (const twin of after.babies) {
                // (a baby this screen had already given up on as a miss is only in `seen`)
                const baby = before.babies.find(b => b.born === twin.born);
                const a = baby ? G.pointFor(baby, before.time) : rec.seen?.get(twin.born);
                if (!a) continue;
                const b = G.pointFor(twin, after.time);
                const left = baby && old[twin.born];
                const k = left ? Math.exp(-(before.time - left.at) / GLIDE) : 0;
                const dx = a.x + (left ? left.dx * k : 0) - b.x, dy = a.y + (left ? left.dy * k : 0) - b.y;
                if (Math.hypot(dx, dy) >= .75 && Math.hypot(dx, dy) <= 60) shift[twin.born] = { dx, dy, at: after.time };
            }
            rec.shift = shift;
            after.shift = shift;
        }

        function derive(rec, R) {
            m.stats.rebases++;
            let base = null;
            for (const s of rec.snaps) if (s.t <= R) base = s;
            base = base || rec.snaps[0];
            const world = G.unwire(base.game);
            rec.applied = base.en;
            for (const mv of rec.moves) {
                if (mv.n <= base.en) continue;
                if (mv.t > R) break;
                stepTo(world, Math.max(mv.t, world.time));
                G.move(world, mv.lane);
                rec.applied = mv.n;
            }
            stepTo(world, R);
            if (rec.world) carryShift(rec, rec.world, world);
            rec.world = world;
            rec.baseT = base.t;
            rec.dirty = false;
            // keyframes older than the base are history
            while (rec.snaps.length > 1 && rec.snaps[1].t <= base.t) rec.snaps.shift();
        }

        // The world each pilot should be drawn as at wall time `w`, plus the
        // sounds that happened on the way there.
        function advance(w) {
            const out = { worlds: [], events: new Set(), ready: false };
            if (!steer(w)) return out;
            const R = m.R;
            for (const rec of [...m.pilots.values()].sort((a, b) => a.order - b.order)) {
                if (!rec.snaps.length) continue;
                // a keyframe newer than the one this world was built from has come into
                // reach: take the phone's word over our own stepping
                if (!rec.dirty && rec.snaps.some(s => s.t > rec.baseT && s.t <= R)) rec.dirty = true;
                if (rec.dirty || !rec.world) {
                    if (rec.world) stepTo(rec.world, R, out.events);
                    derive(rec, R);
                } else {
                    for (const mv of rec.moves) {
                        if (mv.n <= rec.applied) continue;
                        if (mv.t > R) break;
                        stepTo(rec.world, Math.max(mv.t, rec.world.time), out.events);
                        G.move(rec.world, mv.lane);
                        rec.applied = mv.n;
                    }
                    stepTo(rec.world, R, out.events);
                }
                // A screen may hear of a catch only after giving the baby up as a miss:
                // remember babies waiting on the net, so it can glide back and not pop up.
                rec.seen = rec.seen || new Map();
                for (const baby of rec.world.babies) {
                    if (rec.world.time < baby.start + baby.legMs[baby.leg]) rec.seen.delete(baby.born);
                    else rec.seen.set(baby.born, { ...G.pointFor(baby, rec.world.time), at: rec.world.time });
                }
                for (const [born, last] of rec.seen) if (rec.world.time - last.at > .5) rec.seen.delete(born);
                out.worlds.push({ id: rec.id, slot: rec.slot, name: rec.name, logo: rec.logo, forfeit: rec.forfeit, game: rec.world, online: true });
            }
            out.ready = out.worlds.length > 0;
            return out;
        }

        return { adopt, move, advance, get stats() { return m.stats; }, get time() { return m.R; }, _m: m };
    }

    return { create, MIN_DELAY, MAX_DELAY, MAX_SLEW, RESYNC };
})();
if (typeof module !== 'undefined') module.exports = BBMirror;
