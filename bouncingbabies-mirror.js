// How a phone or a spectator TV shows a world that lives on the host.
//
// The host TV owns every pilot's game. Everyone else holds a copy, and the whole
// problem is that a copy only knows what has ARRIVED. The first version stepped
// its own copy forward and swapped in each new host snapshot; across an ocean
// that made the picture jump (a snapshot is a round trip stale), made the net
// answer a tap a full round trip late, and steered the clock off one noisy
// ping. This replaces all three with one idea: a screen draws
//
//        world(R) = replay( newest keyframe it trusts, the moves since, up to R )
//
// and the whole job is choosing R, the sim time this screen shows right now.
//
//  • SPECTATOR (`viewer`) - has no input, so it can afford to be late. R trails
//    the host by a PLAYOUT DELAY measured from how late its own arrivals run
//    (the slow tail, plus a margin) - a video jitter buffer. By the time R
//    reaches a baby's landing, the move that decides the catch has already
//    arrived, so nothing is ever guessed and nothing is ever corrected.
//
//  • PHONE - is the only source of its own pilot's moves, so its world is a pure
//    function of the host's keyframe plus its own taps. It runs AHEAD of the
//    host, by the measured up-link delay: R is "the host time at which a tap
//    sent now will arrive". A tap moves the net at once (no round trip), and
//    what the player sees when they tap is what the host will judge.
//
// Both depend on step() giving the same answer however time is sliced (see
// bouncingbabies-play.js), which is what lets a copy fast-forward a whole second
// in one call and land exactly where the host is. Pure: no DOM, no timers, the
// wall clock is an argument. The simulator (sim/bouncingbabies-net.js) and the
// unit tests drive it directly.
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
    const LEAD_MARGIN = 0;       // no deliberate bias: on a clean link the stamps here and on the host must agree exactly
    const GLIDE = .12;           // seconds for a correction to fade out of view (see carryShift)

    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

    function create(role = 'viewer') {
        const m = {
            role, round: null, pilots: new Map(), R: null, lastW: null, seq: 0, selfId: null,
            samples: [],          // spectator: when keyframes arrived vs the host time they carry
            pings: [],            // phone: round trips, for the up-link delay
            stats: { resyncs: 0, holds: 0, rebases: 0, lateMoves: 0, delay: MIN_DELAY, rtt: null, keyframes: 0 }
        };

        function pilot(id) {
            if (!m.pilots.has(id)) {
                m.pilots.set(id, { id, order: 0, slot: 0, name: '', logo: '', forfeit: false, snaps: [], moves: [],
                    world: null, applied: 0, dirty: true, pending: [], ack: 0 });
            }
            return m.pilots.get(id);
        }

        function reset(round) {
            m.round = round;
            m.pilots.clear();
            m.samples = [];
            m.R = null;
            m.lastW = null;
            m.pinged = false;
            m.pings = [];
        }

        // ── input from the host ────────────────────────────────────────────
        // A published view. `w` is the local wall clock (ms) it arrived at.
        function adopt(state, w, selfId) {
            if (!state || !state.sims) return;
            m.selfId = selfId ?? m.selfId;
            if (state.round !== m.round) reset(state.round);
            // `t` is the host's sim clock at publish. A host still running an older cached
            // script does not send one: the pilots' own clocks are the next best thing (less
            // fresh, but a picture beats a blank screen until its page refreshes).
            const hostT = typeof state.t === 'number' ? state.t
                : state.sims.length ? Math.max(...state.sims.map(s => s.game.time)) : null;
            if (hostT !== null) {
                m.samples.push({ w, o: w / 1000 - hostT });
                while (m.samples.length > MAX_SAMPLES || (m.samples.length > 1 && w - m.samples[0].w > WINDOW_MS)) m.samples.shift();
            }
            const seen = new Set();
            state.sims.forEach((sim, order) => {
                if (m.role === 'phone' && sim.id !== m.selfId) return;
                seen.add(sim.id);
                const rec = pilot(sim.id);
                rec.order = order; rec.slot = sim.slot; rec.name = sim.name; rec.logo = sim.logo || ''; rec.forfeit = sim.forfeit;
                const last = rec.snaps[rec.snaps.length - 1];
                if (!last || sim.game.time !== last.t || state.en !== last.en) {
                    rec.snaps.push({ t: sim.game.time, en: state.en ?? 0, game: sim.game });
                    m.stats.keyframes++;
                }
                if (rec.snaps.length > MAX_KEYFRAMES) rec.snaps.shift();
                if (m.role === 'phone') {
                    rec.ack = Math.max(rec.ack, sim.ack || 0);
                    rec.pending = rec.pending.filter(p => p.seq > rec.ack);
                }
                rec.dirty = true;
            });
            for (const id of [...m.pilots.keys()]) if (!seen.has(id)) m.pilots.delete(id);
        }

        // A net move as it happened on the host: { id, lane, t, n, seq }.
        function move(ev) {
            const rec = m.pilots.get(ev.id);
            if (!rec) return;
            if (m.role === 'phone') {
                rec.ack = Math.max(rec.ack, ev.seq || 0);
                rec.pending = rec.pending.filter(p => p.seq > rec.ack);
                return;
            }
            if (rec.moves.some(x => x.n === ev.n)) return;
            rec.moves.push({ n: ev.n, t: ev.t, lane: ev.lane });
            rec.moves.sort((a, b) => a.n - b.n);
            if (rec.world && ev.t < rec.world.time - 1e-9) { rec.dirty = true; m.stats.lateMoves++; }
            if (rec.moves.length > 200) rec.moves.splice(0, rec.moves.length - 200);
        }

        // A round trip: sent at local `w0`, the host handled it at its sim time `h`,
        // the reply arrived at `w1`. A tap sent at local time w reaches the host at
        // h + (w - w0) - the up-link delay cancels, so no symmetry is assumed.
        function pong({ at, t }, w1) {
            m.pings.push({ w0: at, h: t, rtt: w1 - at, seen: w1 });
            while (m.pings.length > 10 || (m.pings.length > 1 && w1 - m.pings[0].seen > 20000)) m.pings.shift();
            m.stats.rtt = Math.min(...m.pings.map(p => p.rtt));
        }

        // ── the clock ──────────────────────────────────────────────────────
        function viewerTarget(w) {
            if (!m.samples.length) return null;
            let min = Infinity;
            for (const s of m.samples) if (s.o < min) min = s.o;
            const excess = m.samples.map(s => s.o - min).sort((a, b) => a - b);
            const tail = excess[Math.min(excess.length - 1, Math.floor(excess.length * .95))];
            m.stats.delay = clamp(tail + DELAY_MARGIN, MIN_DELAY, MAX_DELAY);
            return w / 1000 - min - m.stats.delay;
        }

        function phoneTarget(w) {
            if (m.pings.length) {
                // h - w0 is (host clock - phone clock) + that ping's UP-link delay. The
                // clocks' difference is constant, so the smallest value is the ping with
                // the fastest trip up - which is the delay a tap needs. (Picking the
                // lowest ROUND trip instead lets a fast return hide a slow outbound
                // trip, and the phone then runs ahead of where its taps really land.)
                let best = Infinity;
                for (const p of m.pings) best = Math.min(best, p.h - p.w0 / 1000);
                return best + w / 1000 + LEAD_MARGIN;
            }
            // No ping answered yet: the freshest keyframe, which is one transit old.
            if (!m.samples.length) return null;
            return w / 1000 - Math.min(...m.samples.map(s => s.o));
        }

        function steer(w) {
            const target = m.role === 'phone' ? phoneTarget(w) : viewerTarget(w);
            if (target === null) return false;
            // The first answered ping replaces a one-transit-stale guess with the
            // real thing; at round start nothing is moving, so jump rather than slew.
            const firstPing = m.role === 'phone' && m.pings.length > 0 && !m.pinged;
            if (firstPing) m.pinged = true;
            if (m.R === null || firstPing) {
                m.R = target;
            } else {
                // Free-run one frame at the nominal rate FIRST, then measure the error
                // at the same instant as the target. (Comparing the target at "now"
                // with an R from the previous frame reads one frame behind, and the
                // controller then parks R a frame ahead of where it was asked to be.)
                const dt = Math.max(0, w - m.lastW) / 1000;
                m.R += dt;
                const err = target - m.R;
                if (err > RESYNC) {
                    m.R = target;                    // far behind: skipping FORWARD is harmless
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
            for (const baby of before.babies) {
                const twin = after.babies.find(b => b.born === baby.born);
                if (!twin) continue;
                const a = G.pointFor(baby, before.time), b = G.pointFor(twin, after.time);
                const left = old[baby.born];
                const k = left ? Math.exp(-(before.time - left.at) / GLIDE) : 0;
                const dx = a.x + (left ? left.dx * k : 0) - b.x, dy = a.y + (left ? left.dy * k : 0) - b.y;
                if (Math.hypot(dx, dy) >= .75 && Math.hypot(dx, dy) <= 60) shift[baby.born] = { dx, dy, at: after.time };
            }
            rec.shift = shift;
            after.shift = shift;
        }

        function derive(rec, R) {
            m.stats.rebases++;
            let base = null;
            if (m.role === 'phone') base = rec.snaps[rec.snaps.length - 1];
            else for (const s of rec.snaps) if (s.t <= R) base = s;
            base = base || rec.snaps[0];
            const world = G.unwire(base.game);
            if (m.role === 'phone') {
                // a tap the host never acknowledged within a few seconds was lost (a
                // dropped link): replaying it now would move the net for no reason
                rec.pending = rec.pending.filter(p => p.t > R - 3);
                for (const p of rec.pending) { stepTo(world, Math.max(p.t, world.time)); G.move(world, p.lane); }
                rec.applied = 0;
            } else {
                rec.applied = base.en;
                for (const mv of rec.moves) {
                    if (mv.n <= base.en) continue;
                    if (mv.t > R) break;
                    stepTo(world, Math.max(mv.t, world.time));
                    G.move(world, mv.lane);
                    rec.applied = mv.n;
                }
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
                // reach: take the host's word over our own stepping
                if (m.role === 'viewer' && !rec.dirty && rec.snaps.some(s => s.t > rec.baseT && s.t <= R)) rec.dirty = true;
                if (rec.dirty || !rec.world) {
                    if (rec.world) stepTo(rec.world, R, out.events);
                    derive(rec, R);
                } else {
                    if (m.role === 'viewer') {
                        for (const mv of rec.moves) {
                            if (mv.n <= rec.applied) continue;
                            if (mv.t > R) break;
                            stepTo(rec.world, Math.max(mv.t, rec.world.time), out.events);
                            G.move(rec.world, mv.lane);
                            rec.applied = mv.n;
                        }
                    }
                    stepTo(rec.world, R, out.events);
                }
                if (rec.pendingEvents) { rec.pendingEvents.forEach(e => out.events.add(e)); rec.pendingEvents = null; }
                out.worlds.push({ id: rec.id, slot: rec.slot, name: rec.name, logo: rec.logo, forfeit: rec.forfeit, game: rec.world, online: true });
            }
            out.ready = out.worlds.length > 0;
            return out;
        }

        // ── the phone's own input ─────────────────────────────────────────
        // Move the net NOW, on this screen, and say what to tell the host.
        function tap(lane, w) {
            const rec = m.pilots.get(m.selfId);
            if (m.role !== 'phone' || !rec || !rec.world || rec.world.phase !== 'playing') return null;
            // Stamp the tap at the instant it happened, not at the last frame: the host
            // judges a catch to the millisecond, and a tap on the edge of the grace
            // window must land on the same side here as there.
            if (w !== undefined && m.lastW !== null) stepTo(rec.world, m.R + (w - m.lastW) / 1000, rec.pendingEvents = rec.pendingEvents || new Set());
            if (!G.move(rec.world, lane)) return null;
            const entry = { seq: ++m.seq, lane, t: rec.world.time };
            rec.pending.push(entry);
            return entry;
        }

        // The lane this screen's own net is in right now (what a tap is relative to).
        function laneOf(id) {
            const rec = m.pilots.get(id ?? m.selfId);
            return rec && rec.world ? rec.world.lane : null;
        }

        return { adopt, move, pong, advance, tap, laneOf, role, get stats() { return m.stats; }, get time() { return m.R; }, _m: m };
    }

    return { create, MIN_DELAY, MAX_DELAY, MAX_SLEW, RESYNC };
})();
if (typeof module !== 'undefined') module.exports = BBMirror;
