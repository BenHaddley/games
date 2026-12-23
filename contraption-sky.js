// The Contraption: the world outside, lit and moving. One GLSL function, world(scene, direction),
// gives the colour seen in any direction, so the cabin's windows, its porthole and the big screen all
// look into the same place. Everything is worked out in the shader: no pictures are downloaded.
// The viewer is at the origin, the ground is 6 m below, -z is straight ahead.
const ContraptionSky = (() => {
    const SCENES = { dino: 0, pharaohs: 1, sail: 2, home: 3, vortex: 4, space: 5, ice: 6, stonehenge: 7, greece: 8, rome: 9, maya: 10, viking: 11, moai: 12, wall: 13, west: 14, moon: 15 };
    const FRAG = `
precision highp float;
varying vec2 vUv;
uniform float uTime, uScene, uDest, uPeep, uAspect, uYaw;
uniform int uMode;                 // 0: all round, for the glass. 1: straight ahead, through a lens
uniform sampler2D uGlyphs;
#define PI 3.14159265
#define GROUND -6.0

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
}
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; } return v; }
// noise that joins up with itself all the way round
float ring(float ang, float y, float k) { return fbm(vec2(cos(ang), sin(ang)) * k + y); }

// a real-looking sky: blue overhead, haze at the horizon, a sun with its glow, clouds lit from it
vec3 sky(vec3 rd, vec3 sun, vec3 top, vec3 low, vec3 glow, float cover) {
    float h = max(rd.y, 0.0), s = max(dot(rd, sun), 0.0);
    vec3 c = mix(low, top, pow(h, 0.45));
    c += glow * (pow(s, 6.0) * 0.35 + pow(s, 60.0) * 0.6);
    c += vec3(1.0, 0.95, 0.85) * smoothstep(0.9993, 0.9997, s) * 2.0;
    if (rd.y > 0.0 && cover > 0.0) {
        vec2 uv = rd.xz / (rd.y + 0.12) * 1.3 + vec2(uTime * 0.05, uTime * 0.017);
        float d = fbm(uv + 0.6 * fbm(uv * 2.0 - uTime * 0.05));
        float m = smoothstep(1.0 - cover, 1.25 - cover, d);
        float lit = clamp((d - fbm(uv + sun.xz * 0.25)) * 4.0 + 0.5, 0.0, 1.0);
        vec3 cc = mix(low * 0.75 + top * 0.2, vec3(1.0, 0.96, 0.9) * 0.85 + glow * 0.3, lit);
        c = mix(c, cc, m * smoothstep(0.0, 0.14, rd.y));
    }
    return c;
}

// ── flat shapes standing at a distance: x is metres round the circle, y is metres above the eye ──
vec2 standing(vec3 rd, float dist) { return vec2(atan(rd.x, -rd.z) * dist, rd.y / max(length(rd.xz), 0.05) * dist); }
float capsule(vec2 p, vec2 a, vec2 b, float ra, float rb) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h) - mix(ra, rb, h); }
float ellipse(vec2 p, vec2 r) { return (length(p / r) - 1.0) * min(r.x, r.y); }
float quad(vec2 p, vec2 half_) { vec2 d = abs(p) - half_; return max(d.x, d.y); }
float fill(float d, float soft) { return 1.0 - smoothstep(-soft, soft, d); }
// ridges of far hills or dunes, ragged along the top
float ridge(vec3 rd, float k, float seed) { return ring(atan(rd.x, -rd.z), seed, k); }

vec3 air(vec3 c, vec3 haze, float t, float thick) { return mix(c, haze, 1.0 - exp(-t * thick)); }
// where this direction falls among a procession going round at a given distance, one every 'gap' metres
vec2 march(vec3 rd, float dist, float speed, float gap, float start, out float which) {
    float round_ = 2.0 * PI * dist, n = max(floor(round_ / gap), 1.0), each = round_ / n;
    float x = mod(atan(rd.x, -rd.z) * dist - speed * uTime + start, round_);
    which = floor(x / each);
    return vec2(x - (which + 0.5) * each, rd.y / max(length(rd.xz), 0.05) * dist - GROUND);
}
void paintOver(inout vec3 c, float d, vec3 col, vec3 haze, float dist, float thick) { c = mix(c, air(col, haze, dist, thick), fill(d, 0.012 * dist * 0.12 + 0.02)); }
void blowing(vec3 rd, inout vec3 c, vec3 col, float speed, float thick) {
    float ang = atan(rd.x, -rd.z);
    float a = fbm(vec2(ang * 9.0 - uTime * speed, rd.y * 45.0 + sin(ang * 4.0 + uTime) * 0.6));
    float b = fbm(vec2(ang * 22.0 - uTime * speed * 2.1, rd.y * 90.0));
    c = mix(c, col, smoothstep(0.48, 0.8, a * 0.65 + b * 0.35) * smoothstep(0.09, 0.0, abs(rd.y + 0.045)) * thick);
}
// shooting stars
vec3 meteors(vec3 rd, float rate, vec3 tint) {
    vec3 c = vec3(0);
    float ang = atan(rd.x, -rd.z);
    for (int i = 0; i < 3; i++) {
        float f = float(i), t = uTime * rate + f * 0.37, k = fract(t), n = floor(t) + f * 13.0;
        vec2 from = vec2(hash(vec2(n, 1.0)) * 4.0 - 2.0, 0.35 + hash(vec2(n, 2.0)) * 0.4), go = vec2(0.55, -0.28);
        vec2 p = vec2(ang, rd.y), head = from + go * k, tail = from + go * max(k - 0.22, 0.0);
        float d = capsule(p, tail, head, 0.0005, 0.005);
        c += tint * (fill(d, 0.003) + exp(-length(p - head) * 90.0)) * (1.0 - k);
    }
    return c;
}

// ── solid things ──────────────────────────────────────────────────────────
void side(vec3 ro, vec3 rd, vec3 n, vec3 pt, inout float tin, inout float tout, inout vec3 nin) {
    float den = dot(n, rd), num = dot(n, pt - ro);
    if (abs(den) < 1e-5) { if (num < 0.0) tout = -1.0; return; }
    float t = num / den;
    if (den < 0.0) { if (t > tin) { tin = t; nin = n; } } else tout = min(tout, t);
}
float pyramid(vec3 ro, vec3 rd, vec3 base, float a, float h, out vec3 n) {
    float tin = 0.0, tout = 1e5; n = vec3(0, 1, 0);
    vec3 tip = base + vec3(0, h, 0);
    side(ro, rd, normalize(vec3(h, a, 0)), tip, tin, tout, n);
    side(ro, rd, normalize(vec3(-h, a, 0)), tip, tin, tout, n);
    side(ro, rd, normalize(vec3(0, a, h)), tip, tin, tout, n);
    side(ro, rd, normalize(vec3(0, a, -h)), tip, tin, tout, n);
    side(ro, rd, vec3(0, -1, 0), base, tin, tout, n);
    return tin > 0.0 && tin < tout ? tin : 1e5;
}
float pillar(vec3 rd, vec2 c, float r, float y0, float y1, out vec3 n) {
    float a = dot(rd.xz, rd.xz), b = dot(rd.xz, -c), k = dot(c, c) - r * r, d = b * b - a * k;
    n = vec3(0);
    if (d < 0.0) return 1e5;
    float t = (-b - sqrt(d)) / a, y = rd.y * t;
    if (t < 0.0 || y < y0 || y > y1) return 1e5;
    n = vec3(rd.x * t - c.x, 0, rd.z * t - c.y) / r;
    return t;
}
vec3 carved(vec2 uv, vec3 stone, float light) {
    vec4 g = texture2D(uGlyphs, fract(uv));
    float edge = g.a - texture2D(uGlyphs, fract(uv + vec2(0.004, -0.004))).a;      // cut into the stone
    vec3 c = stone * (0.86 + 0.28 * fbm(uv * 18.0));
    c = mix(c, g.rgb, g.a * 0.85);
    return c * light + edge * 0.25;
}

// ── Egypt ─────────────────────────────────────────────────────────────────
vec3 egypt(vec3 rd) {
    vec3 sun = normalize(vec3(0.55, 0.42, -0.72)), haze = vec3(0.93, 0.74, 0.52);
    vec3 c = sky(rd, sun, vec3(0.20, 0.45, 0.78), haze, vec3(1.0, 0.72, 0.35), 0.28);
    float far = 1e5, soft = 0.12;
    // distant dunes
    for (int i = 0; i < 3; i++) {
        float f = float(i), top = (ridge(rd, 2.0 + f * 1.3, f * 9.0) - 0.42) * (0.16 - f * 0.03) - f * 0.018;
        float lit = ridge(rd, 2.0 + f * 1.3, f * 9.0 + 0.09) - ridge(rd, 2.0 + f * 1.3, f * 9.0);
        if (rd.y < top) c = mix(mix(vec3(0.66, 0.45, 0.24), vec3(0.95, 0.74, 0.44), clamp(lit * 9.0 + 0.55, 0.0, 1.0)), haze, 0.55 - f * 0.17);
    }
    // the sand underfoot, ripples and all
    vec3 base[5]; float ha[5], hh[5];
    base[0] = vec3(-6, GROUND, -92); ha[0] = 21.0; hh[0] = 27.0;
    base[1] = vec3(46, GROUND, -108); ha[1] = 17.0; hh[1] = 22.0;
    base[2] = vec3(-62, GROUND, -30); ha[2] = 18.0; hh[2] = 24.0;
    base[3] = vec3(74, GROUND, 28); ha[3] = 22.0; hh[3] = 29.0;
    base[4] = vec3(-20, GROUND, 96); ha[4] = 24.0; hh[4] = 30.0;
    vec3 n, nb;
    if (rd.y < -0.004) {
        float t = GROUND / rd.y; vec3 p = rd * t;
        float wave = p.x * 1.7 + p.z * 0.6 + fbm(p.xz * 0.12) * 9.0;
        float rip = cos(wave) * exp(-t * 0.02), grain = fbm(p.xz * 1.6);
        vec3 sand = vec3(0.86, 0.64, 0.36) * (0.82 + 0.22 * grain + 0.13 * rip + 0.3 * (fbm(p.xz * 0.045) - 0.5));
        float shade = 1.0;
        for (int i = 0; i < 5; i++) if (pyramid(p + vec3(0, 0.02, 0), sun, base[i], ha[i], hh[i], nb) < 1e4) shade = 0.52;
        // the Nile, off to the left
        float bank = abs(p.x + 40.0 + 9.0 * sin(p.z * 0.045)) - 9.0;
        if (bank < 0.0) {
            vec3 wn = normalize(vec3((noise(p.xz * 0.9 + uTime * 0.5) - 0.5) * 0.14, 1.0, (noise(p.xz * 1.1 - uTime * 0.4) - 0.5) * 0.14));
            vec3 r = reflect(rd, wn); r.y = abs(r.y);
            sand = mix(vec3(0.06, 0.20, 0.22), sky(r, sun, vec3(0.2, 0.45, 0.78), haze, vec3(1.0, 0.72, 0.35), 0.0), 0.55);
        } else if (bank < 4.0) sand = mix(vec3(0.20, 0.34, 0.10) * (0.7 + grain), sand, smoothstep(1.0, 4.0, bank));
        c = mix(sand * shade, haze, 1.0 - exp(-t * 0.0045));
        far = t;
    }
    for (int i = 0; i < 5; i++) {
        float t = pyramid(vec3(0), rd, base[i], ha[i], hh[i], n);
        if (t < far) {
            far = t; vec3 p = rd * t;
            float course = floor((p.y - GROUND) * 1.25), along = abs(n.x) > abs(n.z) ? p.z : p.x;
            float block = hash(vec2(course, floor(along * 0.6 + course * 0.37)));
            float joint = smoothstep(0.0, 0.14, fract((p.y - GROUND) * 1.25));
            vec3 stone = vec3(0.80, 0.62, 0.38) * (0.86 + 0.2 * block + 0.12 * fbm(vec2(along, p.y) * 1.4)) * (0.72 + 0.28 * joint);
            float lit = 0.34 + 0.86 * max(dot(n, sun), 0.0);
            c = mix(stone * lit, haze, 1.0 - exp(-t * 0.0035));
        }
    }
    // palms along the river, swaying
    vec2 q = standing(rd, 40.0);
    float cell = floor(q.x / 13.0), lx = mod(q.x, 13.0) - 6.5 + (hash(vec2(cell, 3.0)) - 0.5) * 5.0;
    if (hash(vec2(cell, 7.0)) > 0.45 && 40.0 < far) {
        float tall = 4.5 + hash(vec2(cell, 1.0)) * 4.0, sway = sin(uTime * 0.9 + cell) * 0.18;
        vec2 p = vec2(lx, q.y - GROUND), tip = vec2(0.7 + sway, tall);
        float d = capsule(p, vec2(0), tip, 0.34, 0.17);
        for (int i = 0; i < 7; i++) {
            float a = 0.15 + float(i) * 0.47 + sin(uTime * 1.3 + float(i) + cell) * 0.05;
            vec2 dir = vec2(cos(a), sin(a)), mid = tip + dir * 1.5, end = mid + vec2(dir.x * 1.6, dir.y * 0.5 - 1.1);
            d = min(d, min(capsule(p, tip, mid, 0.10, 0.34 + 0.1 * noise(p * 9.0)), capsule(p, mid, end, 0.34, 0.02)));
        }
        vec3 leaf = vec3(0.13, 0.19, 0.07) * (0.7 + 0.8 * noise(p * 6.0));
        c = mix(c, mix(leaf, haze, 0.18), fill(d, 0.07));
    }
    {                                                   // reed boats working the river
        float which; vec2 q = march(rd, 44.0, 0.3, 24.0, 4.0, which);
        float ang = atan(rd.x, -rd.z);
        if (ang < -0.55 && ang > -2.3 && 44.0 < far + 6.0) {
            q.y -= 0.35 + sin(uTime * 1.3 + which) * 0.08;
            float d = max(ellipse(q - vec2(0, 0.7), vec2(3.2, 0.8)), q.y - 0.75);
            d = min(d, capsule(q, vec2(0, 0.7), vec2(0, 5.2), 0.09, 0.06));
            float sail = max(max(q.x - 0.1 - (5.0 - q.y) * 0.55, 0.1 - q.x), abs(q.y - 3.1) - 1.9);
            paintOver(c, d, vec3(0.28, 0.17, 0.06), haze, 44.0, 0.003);
            paintOver(c, sail, vec3(0.95, 0.90, 0.74) * (0.85 + 0.2 * fbm(q * 2.0)), haze, 44.0, 0.003);
        }
    }
    blowing(rd, c, vec3(0.98, 0.82, 0.55), 1.4, 0.85);
    // the temple we have arrived in: painted columns, and a lintel carried on them
    for (int i = 0; i < 8; i++) {
        float a = (float(i) + 0.5) * PI / 4.0;
        vec2 at = vec2(sin(a), -cos(a)) * 17.0;
        float t = pillar(rd, at, 0.95, GROUND, 6.0, n), cap = 0.0;
        for (int k = 0; k < 4; k++) {                  // the flared lotus head, in rings
            vec3 m; float u = pillar(rd, at, 1.05 + float(k) * 0.2, 6.0 + float(k) * 0.34, 6.34 + float(k) * 0.34, m);
            if (u < t) { t = u; n = m; cap = 1.0; }
        }
        if (t < far) {
            far = t; vec3 p = rd * t;
            float ang = atan(n.x, n.z), lit = 0.3 + 0.9 * max(dot(n, sun), 0.0) + 0.18 * max(n.y + 0.5, 0.0);
            vec3 stone = vec3(0.86, 0.68, 0.44);
            vec3 col = carved(vec2(ang / PI, p.y * 0.17), stone, lit);
            float band = step(5.3, p.y) + step(abs(p.y + 3.6), 0.25);
            if (band > 0.0) col = mix(vec3(0.60, 0.16, 0.10), vec3(0.08, 0.30, 0.45), step(0.5, fract(p.y * 2.2))) * lit;
            if (cap > 0.5) col = mix(vec3(0.10, 0.42, 0.36), vec3(0.78, 0.55, 0.14), step(0.5, fract(ang * 5.0 + p.y))) * lit;
            c = col;
        }
    }
    float tl = 17.6 / max(length(rd.xz), 0.05), ly = rd.y * tl;
    if (ly > 7.3 && ly < 9.9 && tl < far) {
        float ang = atan(rd.x, -rd.z), lit = 0.62 + 0.3 * max(-rd.x, 0.0);
        vec3 col = carved(vec2(ang * 3.0 / PI * 2.0, (ly - 7.3) / 2.6 * 0.5), vec3(0.88, 0.72, 0.47), lit);
        if (ly < 7.55 || ly > 9.65) col = vec3(0.10, 0.30, 0.44) * lit;
        c = col;
    }
    return c;
}

// ── the sea ───────────────────────────────────────────────────────────────
float swell(vec2 p) {
    return sin(p.x * 0.21 + uTime * 1.1) * 0.35 + sin(p.y * 0.33 - uTime * 1.3 + p.x * 0.1) * 0.22
        + (noise(p * 0.55 + uTime * 0.45) - 0.5) * 0.75 + (noise(p * 1.7 - uTime * 0.7) - 0.5) * 0.24;
}
float ship(vec2 p, float t) {          // p in metres, keel at (0, 0)
    float d = max(ellipse(p - vec2(0, 1.6), vec2(9.0, 2.3)), p.y - 2.0);
    d = min(d, capsule(p, vec2(8.0, 2.0), vec2(13.0, 4.0), 0.16, 0.06));
    for (int i = 0; i < 3; i++) {
        float x = -5.0 + float(i) * 4.8, tall = i == 1 ? 14.0 : 11.5;
        d = min(d, capsule(p, vec2(x, 2.0), vec2(x, tall), 0.18, 0.09));
        for (int k = 0; k < 3; k++) {
            float y = 4.3 + float(k) * (tall - 5.0) / 3.0, high = (tall - 5.0) / 3.5, w = 2.3 - float(k) * 0.5;
            vec2 s = p - vec2(x, y + high * 0.5);
            float belly = (1.0 - s.y * s.y / (high * high * 0.25)) * 0.45 * sin(t * 1.7 + float(i + k));
            d = min(d, quad(vec2(s.x - belly, s.y), vec2(w, high * 0.46)));
        }
    }
    return d;
}
vec3 sea(vec3 rd) {
    vec3 sun = normalize(vec3(0.35, 0.34, -0.87)), top = vec3(0.14, 0.36, 0.72), haze = vec3(0.68, 0.80, 0.90), glow = vec3(1.0, 0.86, 0.6);
    vec3 c = sky(rd, sun, top, haze, glow, 0.5);
    float far = 1e5;
    if (rd.y < -0.002) {
        float t = GROUND / rd.y; vec3 p = rd * t;
        for (int i = 0; i < 2; i++) { t = (GROUND + swell(p.xz)) / rd.y; p = rd * t; }
        float e = 0.12 + t * 0.004, h = swell(p.xz);
        vec3 n = normalize(vec3(h - swell(p.xz + vec2(e, 0)), e, h - swell(p.xz + vec2(0, e))));
        n = normalize(mix(n, vec3(0, 1, 0), smoothstep(30.0, 400.0, t)));
        vec3 r = reflect(rd, n); r.y = abs(r.y);
        float fres = 0.03 + 0.97 * pow(1.0 - max(dot(n, -rd), 0.0), 5.0);
        vec3 deep = vec3(0.01, 0.10, 0.16) + vec3(0.02, 0.22, 0.22) * max(h + 0.25, 0.0);
        c = mix(deep, sky(r, sun, top, haze, glow, 0.5), fres);
        c += glow * pow(max(dot(r, sun), 0.0), 220.0) * 2.2;                       // glitter
        float foam = smoothstep(0.42, 0.75, h + noise(p.xz * 3.0 + uTime) * 0.25);
        c = mix(c, vec3(0.92), foam * 0.6 * exp(-t * 0.02));
        c = mix(c, haze, 1.0 - exp(-t * 0.0028));
        far = t;
    }
    // ships of the line, near and far, riding the swell
    for (int i = 0; i < 5; i++) {
        float f = float(i), ang = -0.3 + f * 1.27 + (i == 1 ? -0.35 : 0.0), dist = i == 0 ? 75.0 : 95.0 + mod(f * 57.0, 140.0);
        if (dist > far + 3.0) continue;
        float a = atan(rd.x, -rd.z) - ang - uTime * 0.0016 * (1.0 + mod(f, 2.0));
        a = mod(a + PI, 2.0 * PI) - PI;
        if (abs(a) > 0.45) continue;
        float roll = sin(uTime * 0.8 + f) * 0.035;
        vec2 q = vec2(a * dist, rd.y / length(rd.xz) * dist - GROUND - sin(uTime * 1.1 + f) * 0.25);
        q = vec2(q.x - q.y * roll, q.y + q.x * roll);
        float d = ship(q, uTime + f);
        if (d < 0.3) {
            vec3 col = q.y < 2.1 ? vec3(0.16, 0.08, 0.04) * (0.8 + 0.5 * step(0.55, fract(q.y * 1.7)))
                : vec3(0.93, 0.88, 0.76) * (0.62 + 0.38 * smoothstep(-2.5, 2.5, mod(q.x + 5.0, 4.8) - 2.4)) * (0.92 + 0.16 * fbm(q * 1.5));
            if (q.y > 2.1 && (abs(mod(q.x + 5.0 + 2.4, 4.8) - 2.4) < 0.14)) col = vec3(0.2, 0.12, 0.07);
            c = mix(c, mix(col, haze, 1.0 - exp(-dist * 0.0028)), fill(d, 0.12));
        }
    }
    return c;
}

// ── among the dinosaurs ───────────────────────────────────────────────────
vec3 jungle(vec3 rd) {
    vec3 sun = normalize(vec3(-0.6, 0.22, -0.76)), haze = vec3(0.93, 0.62, 0.36), top = vec3(0.30, 0.36, 0.55);
    vec3 c = sky(rd, sun, top, haze, vec3(1.0, 0.55, 0.2), 0.42);
    float ang = atan(rd.x, -rd.z);
    // the volcano, its glow and its smoke
    float a = mod(ang + 0.28 + PI, 2.0 * PI) - PI;
    float cone = 0.30 - abs(a) * 0.55 + (ring(ang, 3.0, 9.0) - 0.5) * 0.035;
    cone = min(cone, 0.215 + (ring(ang, 8.0, 30.0) - 0.5) * 0.02);
    float up = rd.y - 0.205;
    if (up > 0.0) {
        float drift = a - up * up * 0.9, wide = 0.05 + up * 0.55;
        float puff = fbm(vec2(drift * 11.0 - uTime * 0.04, rd.y * 11.0 - uTime * 0.35) + fbm(vec2(drift * 22.0, rd.y * 22.0 - uTime * 0.5)));
        float m = smoothstep(wide, wide * 0.25, abs(drift + (puff - 0.5) * 0.12)) * smoothstep(0.32, 0.62, puff);
        c = mix(c, mix(vec3(0.16, 0.10, 0.10), vec3(0.62, 0.40, 0.32), smoothstep(0.45, 0.75, puff)) + vec3(1.0, 0.35, 0.05) * exp(-up * 22.0), m);
        float spark = step(0.985, noise(vec2(drift * 140.0, rd.y * 140.0 - uTime * 9.0))) * exp(-up * 9.0) * smoothstep(wide * 1.6, 0.0, abs(drift));
        c += vec3(1.0, 0.55, 0.1) * spark * 2.0;
    }
    if (rd.y < cone) {
        float rock = fbm(vec2(a * 38.0, rd.y * 60.0));
        vec3 col = vec3(0.22, 0.13, 0.12) * (0.6 + 0.8 * rock);
        float flow = smoothstep(0.55, 0.75, fbm(vec2(a * 30.0 + fbm(vec2(rd.y * 25.0, a * 9.0)) * 2.0, rd.y * 5.0 + uTime * 0.06))) * smoothstep(0.05, 0.21, rd.y);
        col = mix(col, vec3(1.0, 0.36, 0.04) * (1.0 + 0.5 * sin(uTime * 3.0 + rd.y * 90.0)), flow);
        c = mix(col, haze, 0.32);
    }
    // forested ridges, then the forest we are in
    for (int i = 0; i < 2; i++) {
        float f = float(i), edge = 0.075 - f * 0.085 + (ring(ang, 20.0 + f, 4.0) - 0.5) * 0.14 + (ring(ang, f, 40.0) - 0.5) * 0.04;
        if (rd.y < edge) c = mix(vec3(0.07, 0.13, 0.06) * (0.6 + noise(vec2(ang * 160.0, rd.y * 160.0))), haze, 0.55 - f * 0.25);
    }
    if (rd.y < -0.003) {
        float t = GROUND / rd.y; vec3 p = rd * t;
        float mud = fbm(p.xz * 0.35), leaf = fbm(p.xz * 2.2);
        vec3 col = mix(vec3(0.24, 0.16, 0.08), vec3(0.15, 0.26, 0.07), smoothstep(0.4, 0.6, mud)) * (0.55 + 0.9 * leaf);
        c = mix(col, haze, 1.0 - exp(-t * 0.01));
    }
    // lava bombs thrown from the crater, trailing fire
    for (int i = 0; i < 14; i++) {
        float f = float(i), t = uTime * 0.45 + f * 0.173, k = fract(t), n = floor(t) + f * 7.0;
        float vx = (hash(vec2(n, 3.0)) - 0.5) * 0.55, vy = 0.35 + hash(vec2(n, 4.0)) * 0.3;
        vec2 p = vec2(a, rd.y), at = vec2(vx * k, 0.215 + vy * k - 0.62 * k * k), was = vec2(vx * (k - 0.06), 0.215 + vy * (k - 0.06) - 0.62 * (k - 0.06) * (k - 0.06));
        if (at.y > 0.03) c += vec3(1.0, 0.42, 0.06) * (fill(capsule(p, was, at, 0.0004, 0.0045), 0.002) * 1.6 + exp(-length(p - at) * 130.0) * 0.7);
    }
    c += vec3(1.0, 0.4, 0.1) * exp(-length(vec2(a, (rd.y - 0.22) * 1.4)) * 7.0) * (0.25 + 0.25 * pow(0.5 + 0.5 * sin(uTime * 2.3), 6.0));
    c += meteors(rd, 0.3, vec3(1.0, 0.75, 0.4)) * step(0.1, rd.y);
    // tree ferns close by, stirring
    vec2 q = standing(rd, 21.0);
    float cell = floor(q.x / 9.0), lx = mod(q.x, 9.0) - 4.5 + (hash(vec2(cell, 3.0)) - 0.5) * 3.0;
    if (hash(vec2(cell, 11.0)) > 0.5) {
        float tall = 2.5 + hash(vec2(cell, 1.0)) * 7.0;
        vec2 p = vec2(lx, q.y - GROUND), tip = vec2(sin(uTime * 0.7 + cell) * 0.2, tall);
        float d = capsule(p, vec2(0), tip, 0.3, 0.18);
        for (int i = 0; i < 6; i++) {
            float an = -0.1 + float(i) * 0.66 + sin(uTime * 1.6 + float(i) * 2.0 + cell) * 0.07;
            vec2 mid = tip + vec2(cos(an), sin(an)) * 1.3, end = mid + vec2(cos(an) * 1.4, sin(an) * 0.4 - 0.9);
            float frill = 0.28 + 0.22 * abs(sin((p.x + p.y) * 9.0));
            d = min(d, min(capsule(p, tip, mid, 0.08, frill), capsule(p, mid, end, frill, 0.02)));
        }
        c = mix(c, vec3(0.04, 0.09, 0.04) * (0.6 + 1.2 * noise(p * 5.0)), fill(d, 0.06));
    }
    return c;
}

// ── home ──────────────────────────────────────────────────────────────────
vec3 home(vec3 rd) {
    vec3 sun = normalize(vec3(0.6, 0.3, -0.74)), haze = vec3(0.95, 0.76, 0.62), glow = vec3(1.0, 0.68, 0.35);
    vec3 c = sky(rd, sun, vec3(0.24, 0.42, 0.74), haze, glow, 0.45);
    float ang = atan(rd.x, -rd.z), far = 1e5;
    for (int i = 0; i < 3; i++) {
        float f = float(i), edge = 0.09 - f * 0.055 + (ring(ang, 30.0 + f * 5.0, 2.2 + f) - 0.5) * 0.16;
        float trees = (ring(ang, f, 55.0) - 0.5) * 0.02;
        if (rd.y < edge + trees) c = mix(vec3(0.16, 0.28, 0.10) * (0.75 + 0.5 * ring(ang, rd.y * 30.0, 14.0)), haze, 0.68 - f * 0.22);
    }
    if (rd.y < -0.003) {
        float t = GROUND / rd.y; vec3 p = rd * t;
        float field = hash(floor(p.xz / 17.0 + vec2(fbm(p.xz * 0.04) * 1.5)));
        vec3 col = mix(vec3(0.20, 0.40, 0.10), vec3(0.62, 0.52, 0.18), step(0.68, field));
        col *= 0.75 + 0.3 * fbm(p.xz * 1.4) + 0.2 * fbm(p.xz * 0.2) + 0.06 * sin(p.x * 3.0 + p.z) * step(0.68, field);
        col *= 0.8 + 0.35 * smoothstep(0.35, 0.65, fbm(p.xz * 0.03 + uTime * 0.02));      // cloud shadows
        c = mix(col, haze, 1.0 - exp(-t * 0.006));
        far = t;
    }
    for (int i = 0; i < 6; i++) {
        float f = float(i), a = -0.36 + f * 1.05 + (i == 1 ? -0.1 : 0.0), dist = i == 0 ? 34.0 : 42.0 + mod(f * 23.0, 34.0);
        vec3 b = vec3(sin(a) * dist, GROUND, -cos(a) * dist), n; float tin = 0.0, tout = 1e5; n = vec3(0, 1, 0);
        side(vec3(0), rd, vec3(1, 0, 0), b + vec3(3.6, 0, 0), tin, tout, n); side(vec3(0), rd, vec3(-1, 0, 0), b - vec3(3.6, 0, 0), tin, tout, n);
        side(vec3(0), rd, vec3(0, 0, 1), b + vec3(0, 0, 3), tin, tout, n); side(vec3(0), rd, vec3(0, 0, -1), b - vec3(0, 0, 3), tin, tout, n);
        side(vec3(0), rd, vec3(0, -1, 0), b, tin, tout, n);
        side(vec3(0), rd, normalize(vec3(0, 3.0, 3.4)), b + vec3(0, 7.6, 0), tin, tout, n); side(vec3(0), rd, normalize(vec3(0, 3.0, -3.4)), b + vec3(0, 7.6, 0), tin, tout, n);
        if (tin > 0.0 && tin < tout && tin < far) {
            far = tin; vec3 p = rd * tin - b;
            float lit = 0.4 + 0.75 * max(dot(n, sun), 0.0) + 0.1 * n.y;
            vec3 col = vec3(0.72, 0.42, 0.30) * (0.85 + 0.3 * hash(floor(vec2((p.x + p.z) * 2.2 + floor(p.y * 4.0) * 0.5, p.y * 4.0))));
            if (n.y > 0.3) col = vec3(0.30, 0.13, 0.11) * (0.8 + 0.35 * step(0.5, fract(p.y * 2.6)));
            col *= lit;
            vec2 w = abs(n.x) > 0.5 ? vec2(p.z, p.y) : vec2(p.x, p.y);
            if (n.y < 0.3 && abs(abs(w.x) - 1.8) < 0.75 && abs(w.y - 2.6) < 0.8) {
                col = vec3(1.0, 0.78, 0.38) * (0.85 + 0.15 * sin(uTime * 0.7 + f));
                if (abs(abs(w.x) - 1.8) < 0.06 || abs(w.y - 2.6) < 0.06) col = vec3(0.95);
            }
            if (n.y < 0.3 && abs(w.x) < 0.6 && w.y < 2.2) col = vec3(0.16, 0.24, 0.30) * lit;
            c = mix(col, haze, 1.0 - exp(-tin * 0.006));
        }
        vec2 q = standing(rd, dist); float x = (mod(atan(rd.x, -rd.z) - a + PI, 2.0 * PI) - PI) * dist, y = q.y - GROUND - 8.0;
        if (y > 0.0 && abs(x) < 9.0) {                 // chimney smoke
            float puff = fbm(vec2(x * 0.7 - y * 0.35 - uTime * 0.2, y * 0.6 - uTime * 0.7));
            float m = smoothstep(0.4 + y * 0.22, 0.0, abs(x - y * y * 0.05)) * smoothstep(0.42, 0.7, puff) * smoothstep(9.0, 1.0, y);
            c = mix(c, vec3(0.96, 0.92, 0.9), m * 0.75);
        }
    }
    for (int i = 0; i < 2; i++) {                    // hot air balloons drifting over
        float f = float(i), dist = 60.0 + f * 40.0, x = (mod(atan(rd.x, -rd.z) - 0.25 + f * 2.4 - uTime * 0.02 * (1.0 + f) + PI, 2.0 * PI) - PI) * dist;
        float y = rd.y / length(rd.xz) * dist - 14.0 - f * 7.0 - sin(uTime * 0.5 + f) * 1.2;
        if (abs(x) < 7.0 && abs(y) < 11.0) {
            float d = min(ellipse(vec2(x, y - 2.0), vec2(5.0, 5.6)), capsule(vec2(x, y), vec2(0, -1.5), vec2(0, -4.4), 2.6, 0.7));
            vec3 col = mix(vec3(0.86, 0.14, 0.10), vec3(0.98, 0.80, 0.18), step(0.5, fract(asin(clamp(x / 5.2, -1.0, 1.0)) * 1.9))) * (0.75 + 0.35 * clamp(x / 5.0, -0.6, 1.0));
            paintOver(c, d, col, haze, dist, 0.004);
            paintOver(c, quad(vec2(x, y + 6.6), vec2(0.8, 0.6)), vec3(0.28, 0.16, 0.06), haze, dist, 0.004);
            c += vec3(1.0, 0.6, 0.15) * exp(-length(vec2(x, y + 4.8)) * 1.8) * step(0.6, sin(uTime * 1.7 + f * 3.0));
        }
    }
    vec2 q = standing(rd, 27.0);
    float cell = floor(q.x / 11.0), lx = mod(q.x, 11.0) - 5.5;
    if (hash(vec2(cell, 13.0)) > 0.55 && far > 27.0) {      // trees, breathing in the breeze
        vec2 p = vec2(lx, q.y - GROUND);
        float d = min(capsule(p, vec2(0), vec2(0, 2.6), 0.3, 0.2), ellipse(p - vec2(sin(uTime + cell) * 0.1, 4.2), vec2(2.1, 2.4)) + (fbm(p * 2.6 + cell) - 0.5) * 1.3);
        c = mix(c, vec3(0.10, 0.22, 0.07) * (0.55 + 1.0 * fbm(p * 4.0)) * (0.7 + 0.5 * smoothstep(-2.0, 2.0, p.x)), fill(d, 0.07));
    }
    return c;
}

float stars(vec3 rd, float k) {
    vec3 p = rd * k, i = floor(p), f = fract(p) - 0.5;
    float h = hash(i.xy + i.z * 31.7);
    return h > 0.93 ? smoothstep(0.16, 0.0, length(f)) * (h - 0.93) * 14.0 * (0.75 + 0.25 * sin(uTime * 3.0 + h * 99.0)) : 0.0;
}
// ── tools for the other places ─────────────────────────────────────────────
float box(vec3 rd, vec3 lo, vec3 hi, out vec3 n) {
    vec3 t0 = lo / rd, t1 = hi / rd, a = min(t0, t1), b = max(t0, t1);
    float tin = max(max(a.x, a.y), a.z), tout = min(min(b.x, b.y), b.z);
    n = vec3(0);
    if (tin > tout || tin < 0.0) return 1e5;
    n = tin == a.x ? vec3(-sign(rd.x), 0, 0) : tin == a.y ? vec3(0, -sign(rd.y), 0) : vec3(0, 0, -sign(rd.z));
    return tin;
}
// flat ground with two tones of growth, lit; returns how far off it is
float land(vec3 rd, inout vec3 c, vec3 a, vec3 b, vec3 haze, float thick) {
    if (rd.y >= -0.003) return 1e5;
    float t = GROUND / rd.y; vec3 p = rd * t;
    float patchy = fbm(p.xz * 0.09), fine = fbm(p.xz * 1.8);
    c = air(mix(a, b, smoothstep(0.35, 0.65, patchy)) * (0.65 + 0.7 * fine), haze, t, thick);
    return t;
}
// a range of mountains round the horizon, lit on one side, snowy above a line
void range(vec3 rd, inout vec3 c, float height, float k, float seed, vec3 rock, vec3 snow, float line, vec3 haze, float fade) {
    float ang = atan(rd.x, -rd.z);
    float top = height * (0.25 + 1.5 * max(ring(ang, seed, k) - 0.28, 0.0)) + (ring(ang, seed + 4.0, k * 9.0) - 0.5) * height * 0.3;
    if (rd.y >= top) return;
    float lit = clamp((ring(ang + 0.03, seed, k) - ring(ang, seed, k)) * 22.0 + 0.6, 0.25, 1.15);
    float crag = fbm(vec2(ang * k * 16.0, rd.y * 70.0));
    vec3 col = rock * (0.6 + 0.8 * crag);
    col = mix(col, snow, smoothstep(line - 0.015, line + 0.015, rd.y + (crag - 0.5) * 0.09));
    c = mix(col * lit, haze, fade);
}
// a block of worked stone
void masonry(vec3 rd, inout vec3 c, inout float far, vec3 lo, vec3 hi, vec3 stone, vec3 sun, vec3 haze, float course) {
    vec3 n; float t = box(rd, lo, hi, n);
    if (t >= far) return;
    far = t; vec3 p = rd * t;
    float along = abs(n.x) > 0.5 ? p.z : p.x, row = floor(p.y / course), blk = floor(along / (course * 2.2) + row * 0.5);
    float joint = smoothstep(0.0, 0.08, fract(p.y / course)) * smoothstep(0.0, 0.05, fract(along / (course * 2.2) + row * 0.5));
    vec3 col = stone * (0.82 + 0.3 * hash(vec2(row, blk)) + 0.25 * (fbm(vec2(along, p.y) * 1.3) - 0.5)) * (0.7 + 0.3 * joint);
    c = air(col * (0.35 + 0.8 * max(dot(n, sun), 0.0) + 0.1 * n.y), haze, t, 0.004);
}
// falling snow and the like, nearer and farther
float flakes(vec3 rd, float speed) {
    float s = 0.0, ang = atan(rd.x, -rd.z), y = rd.y / max(length(rd.xz), 0.2);
    for (int i = 0; i < 3; i++) {
        float k = 34.0 + float(i) * 24.0;
        vec2 p = vec2(ang * k + sin(uTime * 0.7 + y * 3.0 + float(i)) * 0.6, y * k + uTime * speed * (1.0 + float(i) * 0.3));
        vec2 cell = floor(p), f = fract(p) - 0.5 - (vec2(hash(cell), hash(cell + 7.0)) - 0.5) * 0.6;
        s += step(0.72, hash(cell + float(i) * 13.0)) * smoothstep(0.14, 0.03, length(f));
    }
    return s;
}

// ── the Ice Age ───────────────────────────────────────────────────────────
vec3 iceage(vec3 rd) {
    vec3 sun = normalize(vec3(-0.5, 0.18, -0.85)), haze = vec3(0.72, 0.78, 0.86);
    vec3 c = sky(rd, sun, vec3(0.10, 0.22, 0.46), haze, vec3(1.0, 0.72, 0.5), 0.55);
    float ang = atan(rd.x, -rd.z);
    float curtain = fbm(vec2(ang * 7.0 + fbm(vec2(ang * 3.0, uTime * 0.05)) * 2.0, uTime * 0.04));      // the northern lights
    c += vec3(0.1, 0.9, 0.55) * smoothstep(0.45, 0.8, curtain) * smoothstep(0.12, 0.26, rd.y) * smoothstep(0.75, 0.3, rd.y) * 0.45;
    range(rd, c, 0.17, 2.4, 50.0, vec3(0.20, 0.24, 0.34), vec3(0.92, 0.95, 1.0), 0.075, haze, 0.25);
    if (rd.y < -0.003) {
        float t = GROUND / rd.y; vec3 p = rd * t;
        float drift = fbm(p.xz * vec2(0.05, 0.14)), fine = fbm(p.xz * 1.5);
        vec3 col = vec3(0.80, 0.86, 0.95) * (0.72 + 0.45 * drift + 0.1 * fine);
        col += step(0.985, hash(floor(p.xz * 7.0))) * 0.35 * exp(-t * 0.04);                               // sparkle
        float pool = smoothstep(0.62, 0.66, fbm(p.xz * 0.045 + 9.0));
        col = mix(col, vec3(0.20, 0.36, 0.52) + 0.2 * noise(p.xz * 0.4), pool);
        c = air(col, haze, t, 0.005);
    }
    blowing(rd, c, vec3(0.95, 0.97, 1.0), 2.2, 0.9);
    c += flakes(rd, 4.0) * (0.55 + 0.45 * sin(uTime * 0.6));
    return c;
}

// ── Stonehenge ────────────────────────────────────────────────────────────
vec3 henge(vec3 rd) {
    vec3 sun = normalize(vec3(0.15, 0.16, -0.97)), haze = vec3(0.82, 0.74, 0.70);
    vec3 c = sky(rd, sun, vec3(0.24, 0.36, 0.62), haze, vec3(1.0, 0.62, 0.3), 0.5);
    range(rd, c, 0.035, 3.0, 61.0, vec3(0.16, 0.26, 0.14), vec3(0.2, 0.3, 0.15), 1.0, haze, 0.55);
    float far = land(rd, c, vec3(0.14, 0.30, 0.07), vec3(0.34, 0.36, 0.12), haze, 0.008);
    for (int i = 0; i < 12; i++) {
        float a = float(i) / 12.0 * 2.0 * PI + 0.26;
        vec2 at = vec2(sin(a), -cos(a)) * 19.0;
        vec3 half_ = vec3(1.15, 0.0, 1.15);
        float tall = 7.4 + hash(vec2(float(i), 4.0)) * 0.8;
        masonry(rd, c, far, vec3(at.x, GROUND, at.y) - half_, vec3(at.x, GROUND + tall, at.y) + half_, vec3(0.52, 0.51, 0.47), sun, haze, 3.0);
        if (mod(float(i), 3.0) < 1.5) {                        // lintels across some of them
            float b = a + 2.0 * PI / 24.0; vec2 m = vec2(sin(b), -cos(b)) * 18.4;
            vec3 h = vec3(abs(cos(b)) * 4.4 + 0.8, 0.0, abs(sin(b)) * 4.4 + 0.8);
            masonry(rd, c, far, vec3(m.x, GROUND + 7.6, m.y) - h, vec3(m.x, GROUND + 9.0, m.y) + h, vec3(0.50, 0.49, 0.46), sun, haze, 2.0);
        }
    }
    for (int k = 0; k < 2; k++) {
        float dist = k == 0 ? 14.5 : 33.0, which; vec2 q = march(rd, dist, 0.0, 2.6, float(k) * 9.0, which);
        if (dist < far && mod(which, 9.0) < 6.0 && q.y < 3.4) {
            float d = capsule(q, vec2(0.45, 0.0), vec2(0.5, 2.25), 0.05, 0.035);
            paintOver(c, d, vec3(0.13, 0.11, 0.10) + vec3(0.25, 0.12, 0.02) * smoothstep(-0.1, 0.0, d), haze, dist, 0.006);
            float flick = fbm(vec2(q.x * 9.0, q.y * 6.0 - uTime * 7.0 + which));
            c += vec3(1.0, 0.52, 0.10) * (fill(ellipse(q - vec2(0.5, 2.45), vec2(0.13, 0.26)) + (flick - 0.5) * 0.2, 0.05) + exp(-length(q - vec2(0.5, 2.45)) * 3.0) * 0.5);
        }
    }
    // mist lying on the plain
    float mist = fbm(vec2(atan(rd.x, -rd.z) * 9.0 + uTime * 0.06, rd.y * 40.0));
    c = mix(c, vec3(0.90, 0.82, 0.76), smoothstep(0.07, 0.0, abs(rd.y + 0.02)) * smoothstep(0.35, 0.75, mist) * 0.75);
    return c;
}

// ── Athens ────────────────────────────────────────────────────────────────
vec3 athens(vec3 rd) {
    vec3 sun = normalize(vec3(0.6, 0.55, -0.55)), haze = vec3(0.74, 0.84, 0.94), marble = vec3(0.95, 0.91, 0.83);
    vec3 c = sky(rd, sun, vec3(0.10, 0.34, 0.78), haze, vec3(1.0, 0.85, 0.6), 0.3);
    range(rd, c, 0.07, 2.6, 70.0, vec3(0.34, 0.34, 0.24), vec3(0.6, 0.55, 0.45), 0.1, haze, 0.5);
    float ang = atan(rd.x, -rd.z);
    if (rd.y < 0.0 && ang > 0.5 && ang < 2.4) c = mix(vec3(0.05, 0.28, 0.50), haze, exp(rd.y * 60.0)) + step(0.83, noise(vec2(ang * 260.0, rd.y * 900.0 + uTime * 2.0))) * 0.25;
    float far = 1e5;
    if (rd.y < -0.012) {
        far = GROUND / rd.y; vec3 p = rd * far;
        vec2 tile = abs(fract(p.xz / 3.0) - 0.5);
        vec3 floor_ = marble * (0.72 + 0.12 * hash(floor(p.xz / 3.0)) + 0.14 * fbm(p.xz * 0.7)) * (max(tile.x, tile.y) > 0.485 ? 0.75 : 1.0);
        if (length(p.xz) < 34.0) c = air(floor_, haze, far, 0.002); else far = land(rd, c, vec3(0.45, 0.40, 0.24), vec3(0.24, 0.32, 0.14), haze, 0.004);
    }
    {
        float which; vec2 q = march(rd, 26.0, 0.3, 40.0, 0.0, which);
        float ang = atan(rd.x, -rd.z);
        if (ang > 0.55 && ang < 2.35) {
            float d = max(ellipse(q - vec2(0, 0.8), vec2(2.6, 0.7)), q.y - 0.85);
            d = min(d, capsule(q, vec2(0, 0.8), vec2(0, 4.0), 0.07, 0.05));
            paintOver(c, d, vec3(0.20, 0.10, 0.05), haze, 26.0, 0.004);
            paintOver(c, quad(vec2(q.x - 0.25 * (1.0 - pow((q.y - 2.7) / 1.0, 2.0)), q.y - 2.7), vec2(1.3, 1.0)), mix(vec3(0.96, 0.92, 0.82), vec3(0.65, 0.12, 0.08), step(0.6, fract(q.y * 1.4))), haze, 26.0, 0.004);
        }

    }
    // a colonnade all round: fluted drums, and the beam they carry
    for (int i = 0; i < 12; i++) {
        float a = (float(i) + 0.5) * PI / 6.0;
        vec3 n; float t = pillar(rd, vec2(sin(a), -cos(a)) * 17.0, 0.85, GROUND, 6.9, n);
        if (t >= far) continue;
        far = t; vec3 p = rd * t;
        float flute = 0.82 + 0.18 * abs(sin(atan(n.x, n.z) * 10.0));
        float drum = smoothstep(0.0, 0.05, fract(p.y * 0.55));
        c = marble * flute * (0.82 + 0.18 * drum) * (0.86 + 0.25 * fbm(vec2(atan(n.x, n.z) * 3.0, p.y))) * (0.38 + 0.75 * max(dot(n, sun), 0.0));
        if (p.y > 6.3) c = marble * (0.5 + 0.6 * max(dot(n, sun), 0.0));
    }
    float tl = 17.4 / max(length(rd.xz), 0.05), y = rd.y * tl;
    if (y > 6.9 && y < 9.6 && tl < far) {
        vec3 col = marble * (0.78 + 0.2 * fbm(vec2(ang * 30.0, y * 3.0))) * (0.62 + 0.3 * max(-rd.x, 0.0));
        if (y > 7.9 && y < 8.9) col *= 0.7 + 0.3 * step(0.45, fract(ang * 14.0));        // the frieze
        if (abs(y - 7.85) < 0.1 || y > 9.3) col *= 0.6;
        c = col;
    }
    return c;
}

// ── Rome ──────────────────────────────────────────────────────────────────
vec3 rome(vec3 rd) {
    vec3 sun = normalize(vec3(-0.6, 0.45, -0.66)), haze = vec3(0.90, 0.76, 0.60);
    vec3 c = sky(rd, sun, vec3(0.18, 0.40, 0.76), haze, vec3(1.0, 0.75, 0.4), 0.35);
    range(rd, c, 0.05, 3.0, 82.0, vec3(0.20, 0.27, 0.13), vec3(0.3, 0.3, 0.2), 1.0, haze, 0.55);
    float far = 1e5;
    if (rd.y < -0.003) {
        far = GROUND / rd.y; vec3 p = rd * far;
        vec2 cobble = fract(p.xz * 0.8 + noise(p.xz * 0.5) * 0.6) - 0.5;
        c = air(vec3(0.55, 0.46, 0.36) * (0.7 + 0.35 * hash(floor(p.xz * 0.8)) + 0.2 * fbm(p.xz)) * (1.0 - 0.3 * smoothstep(0.3, 0.5, max(abs(cobble.x), abs(cobble.y)))), haze, far, 0.006);
    }
    // the great amphitheatre ahead: a curved wall of arches, three rows and a crown
    float ang = atan(rd.x, -rd.z);
    vec2 centre = vec2(0.0, -58.0);
    float a_ = dot(rd.xz, rd.xz), b_ = dot(rd.xz, -centre), k_ = dot(centre, centre) - 27.0 * 27.0, disc_ = b_ * b_ - a_ * k_;
    if (disc_ > 0.0) {
        float t = (-b_ - sqrt(disc_)) / a_; vec3 p = rd * t;
        float round_ = atan(p.x, p.z - centre.y), top = 17.0 - 5.0 * smoothstep(0.35, 0.75, round_) - (noise(vec2(round_ * 14.0, 1.0)) * 1.6) * step(0.35, round_);
        if (t < far && p.y < top) {
            far = t;
            vec3 n = normalize(vec3(p.x, 0.0, p.z - centre.y));
            float lit = 0.4 + 0.75 * max(dot(n, sun), 0.0), h = p.y - GROUND;
            float storey = mod(h, 5.6), bay = fract(round_ * 7.6) - 0.5;
            vec3 col = vec3(0.80, 0.66, 0.46) * (0.8 + 0.3 * fbm(vec2(round_ * 40.0, p.y * 0.9)) + 0.1 * hash(floor(vec2(round_ * 30.0, h * 1.2))));
            bool arch = h < 16.8 && abs(bay) < 0.3 && (storey < 3.2 || length(vec2(bay / 0.3, (storey - 3.2) / 1.1)) < 1.0) && storey > 0.4;
            if (arch) col = mix(vec3(0.16, 0.10, 0.07), col * 0.45, smoothstep(0.12, 0.3, abs(bay)));
            else if (abs(abs(bay) - 0.42) < 0.05) col *= 1.15;
            if (storey > 4.7) col *= 1.2;
            if (storey > 4.55 && storey < 4.7) col *= 0.6;
            c = air(col * lit, haze, t, 0.003);
        }
    }
    // umbrella pines and the red roofs of the city
    for (int i = 0; i < 9; i++) {
        float a = 1.0 + float(i) * 0.54, dist = 30.0 + mod(float(i) * 17.0, 28.0);
        vec3 at = vec3(sin(a) * dist, GROUND, -cos(a) * dist);
        if (mod(float(i), 2.0) < 0.5) {
            masonry(rd, c, far, at - vec3(3.5, 0, 3.5), at + vec3(3.5, 4.0 + mod(float(i), 3.0), 3.5), vec3(0.86, 0.68, 0.48), sun, haze, 0.8);
            masonry(rd, c, far, at + vec3(-3.9, 4.0 + mod(float(i), 3.0), -3.9), at + vec3(3.9, 4.8 + mod(float(i), 3.0), 3.9), vec3(0.62, 0.22, 0.12), sun, haze, 0.25);
        } else if (dist < far) {
            vec2 p = vec2((mod(ang - a + PI, 2.0 * PI) - PI) * dist, rd.y / length(rd.xz) * dist - GROUND);
            float d = capsule(p, vec2(0), vec2(0.6, 7.5), 0.34, 0.2);
            d = min(d, ellipse(p - vec2(0.6 + sin(uTime * 0.6 + a) * 0.1, 8.4), vec2(4.0, 1.5)) + (fbm(p * 2.2) - 0.5) * 1.4);
            c = mix(c, air(vec3(0.08, 0.17, 0.07) * (0.6 + fbm(p * 3.0)), haze, dist, 0.006), fill(d, 0.08));
        }
    }
    return c;
}

// ── the Maya ──────────────────────────────────────────────────────────────
vec3 maya(vec3 rd) {
    vec3 sun = normalize(vec3(0.55, 0.5, -0.67)), haze = vec3(0.70, 0.80, 0.76);
    vec3 c = sky(rd, sun, vec3(0.16, 0.40, 0.70), haze, vec3(1.0, 0.85, 0.55), 0.55);
    float ang = atan(rd.x, -rd.z), far = land(rd, c, vec3(0.20, 0.34, 0.09), vec3(0.50, 0.42, 0.25), haze, 0.006);
    for (int i = 0; i < 2; i++) {                                  // the forest, all round
        float f = float(i), edge = 0.11 - f * 0.085 + (ring(ang, 90.0 + f, 6.0) - 0.5) * 0.11 + (noise(vec2(ang * 70.0, f)) - 0.5) * 0.022;
        if (rd.y < edge && (f < 0.5 || far > 45.0)) c = mix(vec3(0.05, 0.17, 0.06) * (0.45 + 1.3 * fbm(vec2(ang * 90.0, rd.y * 90.0))), haze, 0.45 - f * 0.3);
    }
    vec3 stone = vec3(0.74, 0.70, 0.58);
    for (int i = 0; i < 6; i++) {                                  // the stepped temple, ahead
        float f = float(i), w = 15.0 - f * 2.1;
        masonry(rd, c, far, vec3(-w, GROUND + f * 2.5, -52.0 - w), vec3(w, GROUND + f * 2.5 + 2.5, -52.0 + w), stone, sun, haze, 0.85);
    }
    masonry(rd, c, far, vec3(-3.2, 9.0, -54.0), vec3(3.2, 13.0, -50.0), vec3(0.70, 0.45, 0.32), sun, haze, 0.8);
    for (int i = 0; i < 12; i++) masonry(rd, c, far, vec3(-2.4, GROUND, -36.0 - float(i) * 1.4), vec3(2.4, GROUND + float(i + 1) * 1.25, -37.0 - float(i) * 1.4), stone * 1.08, sun, haze, 0.4);
    vec2 q = standing(rd, 24.0);
    float cell = floor(q.x / 9.0), lx = mod(q.x, 9.0) - 4.5 + (hash(vec2(cell, 3.0)) - 0.5) * 3.0;
    if (hash(vec2(cell, 21.0)) > 0.45 && abs(ang) > 0.5 && far > 24.0) {
        float tall = 3.5 + hash(vec2(cell, 1.0)) * 6.0;
        vec2 p = vec2(lx, q.y - GROUND), tip = vec2(sin(uTime * 0.7 + cell) * 0.25, tall);
        float d = capsule(p, vec2(0), tip, 0.3, 0.18);
        for (int k = 0; k < 6; k++) {
            float a = -0.1 + float(k) * 0.66 + sin(uTime * 1.5 + float(k) * 2.0 + cell) * 0.07;
            vec2 mid = tip + vec2(cos(a), sin(a)) * 1.4, end = mid + vec2(cos(a) * 1.5, sin(a) * 0.4 - 0.9);
            d = min(d, min(capsule(p, tip, mid, 0.08, 0.4), capsule(p, mid, end, 0.4, 0.02)));
        }
        c = mix(c, vec3(0.05, 0.14, 0.05) * (0.6 + 1.3 * noise(p * 5.0)), fill(d, 0.06));
    }
    return c;
}

// ── a fjord ───────────────────────────────────────────────────────────────
float longship(vec2 p, float t) {
    float d = max(ellipse(p - vec2(0, 1.5), vec2(8.0, 1.6)), p.y - 1.5);
    for (int i = 0; i < 2; i++) { float s = i == 0 ? -1.0 : 1.0; d = min(d, capsule(p, vec2(s * 7.2, 1.3), vec2(s * 8.8, 3.6), 0.3, 0.14)); d = min(d, ellipse(p - vec2(s * 8.7, 3.9), vec2(0.55, 0.4))); }
    d = min(d, capsule(p, vec2(0, 1.4), vec2(0, 9.6), 0.14, 0.09));
    float belly = sin(t * 1.3) * 0.25 + 0.55, y = p.y - 6.0;
    d = min(d, quad(vec2(p.x - belly * (1.0 - y * y / 10.0), y), vec2(3.6, 3.1)));
    for (int i = 0; i < 6; i++) { float x = -4.5 + float(i) * 1.8, pull = sin(t * 2.6) * 1.0; d = min(d, capsule(p, vec2(x, 1.2), vec2(x + pull, -0.1 + max(cos(t * 2.6), 0.0) * 0.6), 0.07, 0.11)); }
    return d;
}
vec3 fjord(vec3 rd) {
    vec3 sun = normalize(vec3(0.3, 0.3, -0.9)), haze = vec3(0.66, 0.74, 0.82), top = vec3(0.18, 0.30, 0.50), glow = vec3(1.0, 0.8, 0.6);
    vec3 r_ = rd; float t = 1e5; vec2 wet = vec2(0);
    if (rd.y < -0.002) {                                          // still water mirrors everything above it
        t = GROUND / rd.y; vec3 p = rd * t;
        wet = vec2(noise(p.xz * 0.5 + uTime * 0.4) - 0.5, noise(p.xz * 0.9 - uTime * 0.3) - 0.5);
        r_ = normalize(vec3(rd.x + wet.x * 0.05, -rd.y + wet.y * 0.04, rd.z));
    }
    vec3 c = sky(r_, sun, top, haze, glow, 0.6);
    float ang = atan(r_.x, -r_.z), open = smoothstep(0.12, 0.6, abs(ang));
    vec3 behind = c;
    range(r_, c, 0.30, 2.2, 33.0, vec3(0.15, 0.20, 0.22), vec3(0.93, 0.95, 1.0), 0.17, haze, 0.3);
    range(r_, c, 0.16, 3.6, 47.0, vec3(0.08, 0.17, 0.10), vec3(0.9, 0.93, 0.95), 0.2, haze, 0.12);
    c = mix(behind, c, 0.25 + 0.75 * open);                       // the way out to sea, ahead
    float side_ = abs(sin(ang * 9.0 + 2.0));
    if (abs(ang) > 0.7 && r_.y < 0.03 + side_ * 0.012 && r_.y > 0.0) c = mix(c, vec3(0.05, 0.11, 0.07), step(noise(vec2(ang * 140.0, r_.y * 260.0)), 0.72));    // firs on the shore
    if (rd.y < -0.002) {
        c = mix(c * 0.55, vec3(0.04, 0.12, 0.16), 0.25);
        c += glow * pow(max(dot(r_, sun), 0.0), 90.0) * (0.6 + wet.x * 3.0);
        c = air(c, haze, t, 0.0015);
    }
    for (int i = 0; i < 2; i++) {
        float f = float(i), dist = f < 0.5 ? 48.0 : 90.0, a = atan(rd.x, -rd.z) - (f < 0.5 ? -0.18 : 0.42) - uTime * 0.012 * (1.0 + f);
        if (abs(a) > 0.4 || dist > t + 3.0) continue;
        a = mod(a + PI, 2.0 * PI) - PI;
        vec2 q = vec2(a * dist, rd.y / length(rd.xz) * dist - GROUND - sin(uTime * 0.9 + f) * 0.15);
        float d = longship(q, uTime + f * 2.0);
        if (d < 0.3) {
            vec3 col = q.y < 1.7 ? vec3(0.20, 0.10, 0.05) * (0.8 + 0.4 * step(0.5, fract(q.y * 2.6)))
                : q.y > 2.8 && abs(q.x - 0.5) < 3.9 ? mix(vec3(0.66, 0.09, 0.07), vec3(0.90, 0.85, 0.72), step(0.5, fract(q.x * 0.55))) * (0.75 + 0.25 * fbm(q))
                : vec3(0.22, 0.12, 0.06);
            if (q.y > 1.0 && q.y < 2.1 && length(vec2(mod(q.x, 1.3) - 0.65, q.y - 1.55)) < 0.45 && abs(q.x) < 6.0) col = mod(floor(q.x / 1.3), 2.0) < 0.5 ? vec3(0.75, 0.6, 0.15) : vec3(0.12, 0.28, 0.45);
            c = mix(c, air(col, haze, dist, 0.003), fill(d, 0.1));
        }
    }
    return c;
}

// ── Easter Island ─────────────────────────────────────────────────────────
float moaiHead(vec2 p) {
    float d = quad(p - vec2(0, 2.0), vec2(1.7, 2.0)) - 0.3;                                  // shoulders
    d = min(d, quad(p - vec2(0, 6.4), vec2(1.15 - (p.y - 6.4) * 0.03, 2.5)) - 0.35);           // the long face
    d = min(d, capsule(p, vec2(-1.55, 7.2), vec2(-1.55, 5.2), 0.22, 0.22));
    d = min(d, capsule(p, vec2(1.55, 7.2), vec2(1.55, 5.2), 0.22, 0.22));
    return d;
}
vec3 easter(vec3 rd) {
    vec3 sun = normalize(vec3(-0.75, 0.25, -0.6)), haze = vec3(0.95, 0.70, 0.52);
    vec3 c = sky(rd, sun, vec3(0.20, 0.28, 0.56), haze, vec3(1.0, 0.55, 0.25), 0.55);
    float ang = atan(rd.x, -rd.z), far = 1e5;
    if (rd.y < 0.0) c = mix(vec3(0.05, 0.16, 0.30), haze, exp(rd.y * 55.0)) + step(0.82, noise(vec2(ang * 300.0, rd.y * 800.0 + uTime * 2.5))) * 0.22 * vec3(1.0, 0.8, 0.6);
    float shore = -0.045 + (ring(ang, 14.0, 3.0) - 0.5) * 0.05;
    float wave = fract(uTime * 0.22 + ring(ang, 5.0, 2.0) * 1.5);                   // breakers rolling in
    if (rd.y < 0.0 && rd.y > shore) c = mix(c, vec3(1.0, 0.93, 0.88), smoothstep(0.004, 0.0, abs(rd.y - mix(-0.008, shore, wave * wave))) * wave * step(0.35, noise(vec2(ang * 120.0, uTime))));
    if (rd.y < shore) far = land(rd, c, vec3(0.20, 0.30, 0.08), vec3(0.42, 0.34, 0.16), haze, 0.008);
    for (int i = 0; i < 8; i++) {
        float a = -0.34 + float(i) * 0.78 + (i == 1 ? -0.14 : 0.0), dist = 30.0 + mod(float(i) * 13.0, 20.0);
        float x = (mod(ang - a + PI, 2.0 * PI) - PI) * dist, y = rd.y / length(rd.xz) * dist - GROUND;
        if (abs(x) > 2.6 || dist > far + 2.0) continue;
        vec2 p = vec2(x, y);
        float d = moaiHead(p);
        if (d > 0.2) continue;
        float lit = clamp(0.55 - x * 0.35, 0.25, 1.1);                                        // the low sun from the left
        vec3 col = vec3(0.42, 0.37, 0.32) * (0.65 + 0.7 * fbm(p * 2.4 + float(i)));
        if (y > 7.35 && y < 7.9) col *= 1.25;                                                  // brow
        if (y > 6.65 && y < 7.35 && abs(abs(x) - 0.55) < 0.42) col *= 0.35;                    // eye sockets
        if (y > 5.0 && y < 7.4 && abs(x) < 0.3) col *= x < 0.0 ? 1.35 : 0.6;                   // nose
        if (y > 4.45 && y < 4.75 && abs(x) < 0.75) col *= 0.45;                                // mouth
        if (abs(y - 4.1) < 0.1 && abs(x) < 1.1) col *= 0.7;
        c = mix(c, air(col * lit + vec3(0.25, 0.10, 0.03) * smoothstep(-0.35, 0.0, d) * step(x, 0.0), haze, dist, 0.004), fill(d, 0.07));
        far = min(far, dist);
    }
    blowing(rd, c, vec3(0.95, 0.80, 0.62), 1.0, 0.35);
    return c;
}

// ── the Great Wall ────────────────────────────────────────────────────────
vec3 greatwall(vec3 rd) {
    vec3 sun = normalize(vec3(0.6, 0.4, -0.7)), haze = vec3(0.76, 0.81, 0.86), stone = vec3(0.62, 0.56, 0.47);
    vec3 c = sky(rd, sun, vec3(0.20, 0.40, 0.72), haze, vec3(1.0, 0.82, 0.55), 0.45);
    float ang = atan(rd.x, -rd.z);
    for (int i = 0; i < 4; i++) {                    // ridge behind ridge, the wall riding over them
        float f = float(i), seed = 100.0 + f * 7.0, k = 2.0 + f * 0.7;
        float top = 0.19 - f * 0.075 + (ring(ang, seed, k) - 0.5) * 0.24;
        float rough = (noise(vec2(ang * 90.0, seed)) - 0.5) * 0.012, fade = 0.66 - f * 0.19;
        if (rd.y < top + rough) c = mix(vec3(0.11, 0.21, 0.09) * (0.5 + 1.1 * fbm(vec2(ang * 40.0, rd.y * 60.0 + seed))), haze, fade);
        if (i > 0) {
            float high = 0.03 - f * 0.001 + f * 0.004, up = rd.y - top;
            float merlon = step(0.5, fract(ang * (60.0 - f * 8.0))) * 0.005 * f;
            if (up > 0.0 && up < high * 0.6 + merlon) c = mix(stone * (0.75 + 0.35 * hash(floor(vec2(ang * 200.0, up * 500.0)))), haze, fade * 0.8);
            float tower = fract(ang * (1.6 + f * 0.3) + f * 0.37) - 0.5;
            if (abs(tower) < 0.028 + f * 0.006 && up > 0.0 && up < high * 1.7) {
                vec3 col = stone * (tower < 0.0 ? 0.7 : 1.1) * (0.8 + 0.3 * hash(floor(vec2(tower * 300.0, up * 400.0))));
                if (abs(tower) < 0.008 && abs(up - high * 1.1) < high * 0.25) col *= 0.3;
                c = mix(col, haze, fade * 0.8);
            }
        }
    }
    if (rd.y < -0.19) {                              // the walkway we have come down on
        float t = GROUND / rd.y; vec3 p = rd * t;
        c = air(stone * (0.65 + 0.35 * hash(floor(p.xz * 0.8)) + 0.25 * fbm(p.xz)), haze, t, 0.006);
    }
    for (int i = 0; i < 4; i++) {                    // fireworks, from the country that thought of them
        float f = float(i), t = uTime * 0.42 + f * 0.27, k = fract(t), n = floor(t) + f * 11.0;
        vec2 at = vec2(hash(vec2(n, 1.0)) * 2.4 - 1.2, 0.2 + hash(vec2(n, 2.0)) * 0.2), p = vec2(mod(ang + PI, 2.0 * PI) - PI, rd.y);
        vec3 col = 0.5 + 0.5 * cos(vec3(0.0, 2.1, 4.2) + hash(vec2(n, 3.0)) * 6.28);
        if (k < 0.3) c += vec3(1.0, 0.8, 0.5) * fill(capsule(p, vec2(at.x, mix(0.03, at.y, k / 0.3 - 0.2)), vec2(at.x, mix(0.03, at.y, k / 0.3)), 0.0004, 0.004), 0.002);
        else {
            float u = (k - 0.3) / 0.7; vec2 d = p - at; d.y += u * u * 0.05;
            float r = length(d), a = atan(d.y, d.x), spoke = smoothstep(0.55, 1.0, cos(a * 18.0 + n));
            c += col * (exp(-pow((r - 0.13 * sqrt(u)) * 90.0, 2.0)) * spoke * 2.0 + exp(-pow((r - 0.07 * sqrt(u)) * 120.0, 2.0)) * spoke) * (1.0 - u);
        }
    }
    {
        float which; vec2 q = march(rd, 17.0, 0.0, 2.4, 0.0, which);
        if (rd.y < 0.05 && mod(which, 16.0) < 7.0 && q.y < 3.2) {
            float d = capsule(q, vec2(0.4, 0.0), vec2(0.45, 2.9), 0.04, 0.03);
            paintOver(c, d, vec3(0.30, 0.07, 0.06), haze, 17.0, 0.006);
            paintOver(c, quad(vec2(q.x - 0.9, q.y - 2.6 - sin(q.x * 7.0 - uTime * 8.0) * 0.07), vec2(0.45, 0.26)), vec3(0.82, 0.10, 0.06), haze, 17.0, 0.004);
        }
    }
    float mist = fbm(vec2(ang * 6.0 - uTime * 0.12, rd.y * 30.0));
    c = mix(c, vec3(0.90, 0.92, 0.95), smoothstep(0.06, 0.0, abs(rd.y - 0.01)) * smoothstep(0.45, 0.75, mist) * 0.6);
    return c;
}

// ── the Wild West ─────────────────────────────────────────────────────────
vec3 west(vec3 rd) {
    vec3 sun = normalize(vec3(0.3, 0.2, -0.93)), haze = vec3(0.98, 0.64, 0.38);
    vec3 c = sky(rd, sun, vec3(0.18, 0.30, 0.62), haze, vec3(1.0, 0.6, 0.2), 0.32);
    float ang = atan(rd.x, -rd.z);
    for (int i = 0; i < 2; i++) {                    // flat topped mesas
        float f = float(i), n = ring(ang, 120.0 + f * 9.0, 3.2 + f), top = smoothstep(0.50, 0.55, n) * (0.17 - f * 0.07) + smoothstep(0.38, 0.55, n) * 0.035 - f * 0.01;
        if (rd.y < top + (noise(vec2(ang * 120.0, f)) - 0.5) * 0.008) {
            float band = fbm(vec2(rd.y * 130.0, f * 5.0)), crack = fbm(vec2(ang * 90.0, rd.y * 8.0));
            vec3 rock = mix(vec3(0.52, 0.18, 0.09), vec3(0.82, 0.42, 0.20), band) * (0.55 + 0.9 * crack);
            c = mix(rock, haze, 0.42 - f * 0.25);
        }
    }
    float far = land(rd, c, vec3(0.70, 0.36, 0.18), vec3(0.58, 0.42, 0.20), haze, 0.006);
    for (int i = 0; i < 12; i++) {                   // saguaro
        float f = float(i), a = -0.45 + f * 0.53, dist = 22.0 + mod(f * 19.0, 34.0);
        float x = (mod(ang - a + PI, 2.0 * PI) - PI) * dist, y = rd.y / length(rd.xz) * dist - GROUND;
        if (abs(x) > 3.0 || dist > far + 1.0) continue;
        vec2 p = vec2(x, y); float tall = 4.5 + mod(f * 7.0, 4.0);
        float d = capsule(p, vec2(0), vec2(0, tall), 0.45, 0.4);
        d = min(d, min(capsule(p, vec2(0, tall * 0.45), vec2(-1.4, tall * 0.5), 0.3, 0.3), capsule(p, vec2(-1.4, tall * 0.5), vec2(-1.45, tall * 0.8), 0.3, 0.26)));
        d = min(d, min(capsule(p, vec2(0, tall * 0.6), vec2(1.2, tall * 0.63), 0.28, 0.28), capsule(p, vec2(1.2, tall * 0.63), vec2(1.25, tall * 0.87), 0.28, 0.24)));
        float rib = 0.75 + 0.35 * abs(sin(x * 11.0));
        c = mix(c, air(vec3(0.12, 0.22, 0.08) * rib * clamp(0.8 + x * 0.3, 0.4, 1.3), haze, dist, 0.006), fill(d, 0.06));
    }
    blowing(rd, c, vec3(1.0, 0.70, 0.42), 1.8, 0.6);
    // a steam train crossing, far off
    float dist = 80.0, x = (mod(ang - uTime * 0.11 + PI, 2.0 * PI) - PI) * dist, y = rd.y / length(rd.xz) * dist - GROUND;
    if (abs(x) < 34.0 && dist < far + 4.0) {
        float car = mod(x, 6.5) - 3.25, d = x < 8.0 && x > -18.0 ? quad(vec2(car, y - 2.2), vec2(2.9, 1.2)) : 9.0;
        d = min(d, min(capsule(vec2(x, y), vec2(9.0, 2.0), vec2(14.0, 2.0), 1.1, 1.1), quad(vec2(x - 8.8, y - 2.9), vec2(1.2, 1.9))));
        d = min(d, quad(vec2(x - 13.2, y - 3.9), vec2(0.4, 1.0)));
        d = min(d, min(length(vec2(mod(x, 2.2) - 1.1, y - 0.7)) - 0.65, 9.0) + step(14.5, x) * 9.0 + step(x, -18.0) * 9.0);
        c = mix(c, air(vec3(0.10, 0.06, 0.05), haze, dist, 0.003), fill(d, 0.12));
        float s = 13.2 - x, puff = fbm(vec2(s * 0.3 - uTime * 2.0, (y - 5.0) * 0.45 - uTime * 0.2));
        float m = step(0.0, s) * smoothstep(1.0 + s * 0.16, 0.0, abs(y - 5.4 - s * 0.14)) * smoothstep(0.38, 0.65, puff) * smoothstep(30.0, 4.0, s);
        c = mix(c, vec3(0.85, 0.74, 0.68), m);
    }
    return c;
}

// ── the Moon ──────────────────────────────────────────────────────────────
float craters(vec2 p, out float slope) {
    float h = 0.0; slope = 0.0;
    for (int i = 0; i < 3; i++) {
        float k = 0.07 * pow(2.7, float(i)); vec2 cell = floor(p * k), f = fract(p * k) - 0.5 - (vec2(hash(cell), hash(cell + 3.0)) - 0.5) * 0.4;
        float R = 0.12 + hash(cell + 9.0) * 0.16, r = length(f);
        if (hash(cell + 5.0) > 0.4) { float rim = exp(-pow((r - R) * 22.0, 2.0)); slope += (f.x / max(r, 0.01)) * (r < R ? (r / R) : -rim) * 0.55; h += rim * 0.2 - step(r, R) * 0.12; }
    }
    return h;
}
vec3 moonscape(vec3 rd) {
    vec3 sun = normalize(vec3(-0.65, 0.34, -0.68));
    vec3 c = vec3(0.004, 0.004, 0.008) + vec3(1.0) * (stars(rd, 70.0) + stars(rd, 140.0) * 0.6);
    // the Earth, hanging there
    vec3 o = normalize(vec3(0.2, 0.4, -0.9)); float cs = dot(rd, o);
    if (cs > 0.99) {
        vec3 rx = normalize(cross(o, vec3(0, 1, 0))), ry = cross(rx, o);
        vec2 p = vec2(dot(rd, rx), dot(rd, ry)) / 0.075; float r2 = dot(p, p);
        if (r2 < 1.0) {
            vec3 n = vec3(p, sqrt(1.0 - r2)); float spin = uTime * 0.01;
            float land_ = smoothstep(0.50, 0.55, fbm(vec2(atan(n.x, n.z) * 2.0 + spin, n.y * 2.6) + 3.0)), cloud = smoothstep(0.45, 0.75, fbm(vec2(atan(n.x, n.z) * 3.0 + spin * 2.0, n.y * 6.0) + fbm(n.xy * 4.0)));
            vec3 col = mix(vec3(0.03, 0.17, 0.48), mix(vec3(0.10, 0.34, 0.12), vec3(0.62, 0.48, 0.28), noise(n.xy * 5.0)), land_);
            col = mix(col, vec3(0.96), cloud);
            c = col * (0.04 + 1.1 * max(dot(n, normalize(vec3(-0.6, 0.3, 0.75))), 0.0)) + vec3(0.2, 0.45, 1.0) * pow(1.0 - n.z, 2.0) * 0.6;
        } else c += vec3(0.15, 0.35, 0.8) * exp(-(r2 - 1.0) * 14.0) * 0.5;
    }
    float far = 1e5;
    float ridge_ = 0.015 + (ring(atan(rd.x, -rd.z), 140.0, 3.0) - 0.5) * 0.09;
    if (rd.y < ridge_) c = vec3(0.30, 0.30, 0.32) * (0.4 + 1.1 * fbm(vec2(atan(rd.x, -rd.z) * 30.0, rd.y * 90.0)));
    if (rd.y < -0.012) {
        far = GROUND / rd.y; vec3 p = rd * far; float slope;
        float h = craters(p.xz, slope), grit = fbm(p.xz * 2.5) - 0.5, pebble = step(0.86, noise(p.xz * 1.6)) * exp(-far * 0.03);
        float lit = 0.46 + h + slope * -sign(sun.x) * -1.0 + grit * 0.35 + pebble * 0.3;
        c = vec3(0.62, 0.61, 0.60) * clamp(lit, 0.06, 1.15);
    }
    // the lander: gold foil box on splayed legs, and a flag
    vec3 gold = vec3(0.90, 0.66, 0.16), n; 
    float t = box(rd, vec3(-13.0, -3.6, -33.0), vec3(-7.0, -0.6, -27.0), n);
    if (t < far) { far = t; vec3 p = rd * t; c = gold * (0.45 + 0.8 * fbm(p.xy * 3.0 + p.z)) * (0.3 + 0.95 * max(dot(n, sun), 0.0)); }
    t = box(rd, vec3(-12.0, -0.6, -32.0), vec3(-8.0, 2.4, -28.0), n);
    if (t < far) { far = t; vec3 p = rd * t; c = vec3(0.68, 0.70, 0.74) * (0.3 + 0.9 * max(dot(n, sun), 0.0)) * (abs(p.x + 10.0) < 0.6 && abs(p.y - 1.1) < 0.6 ? 0.2 : 0.85 + 0.3 * fbm(p.xy * 4.0)); }
    vec2 q = standing(rd, 30.0);
    float x = (mod(atan(rd.x, -rd.z) + 0.325 + PI, 2.0 * PI) - PI) * 30.0, y = q.y - GROUND;
    float legs = min(capsule(vec2(x, y), vec2(-2.6, 2.6), vec2(-5.2, 0.1), 0.16, 0.16), capsule(vec2(x, y), vec2(2.6, 2.6), vec2(5.2, 0.1), 0.16, 0.16));
    if (far > 29.0) c = mix(c, vec3(0.75, 0.62, 0.35), fill(legs, 0.07));
    float fx = (mod(atan(rd.x, -rd.z) - 0.2 + PI, 2.0 * PI) - PI) * 22.0, fy = rd.y / length(rd.xz) * 22.0 - GROUND;
    if (abs(fx - 1.2) < 1.4 && fy < 5.1 && fy > 0.0 && far > 22.0) {
        if (abs(fx) < 0.07) c = vec3(0.8);
        float wave = sin(fx * 4.0) * 0.08;
        if (fx > 0.0 && fx < 2.4 && fy > 3.5 + wave && fy < 5.0 + wave) c = (fx < 1.0 && fy > 4.25 + wave ? vec3(0.08, 0.14, 0.42) : mix(vec3(0.8, 0.1, 0.1), vec3(0.95), step(0.5, fract(fy * 3.2)))) * (0.8 + 0.3 * cos(fx * 5.0));
    }
    {
        float ang = atan(rd.x, -rd.z), a = mod(ang - uTime * 0.09 + PI, 2.0 * PI) - PI;
        c += vec3(1.0) * exp(-length(vec2(a, rd.y - 0.3)) * 260.0) * (0.6 + 0.4 * step(0.0, sin(uTime * 9.0)));
    }
    c += meteors(rd, 0.45, vec3(0.8, 0.9, 1.0)) * step(ridge_, rd.y);
    return c;
}

// ── the way between ───────────────────────────────────────────────────────
vec3 tunnel(vec3 rd) {
    float hue = mod(uDest, 3.0);
    vec3 a = hue < 0.5 ? vec3(0.45, 0.14, 0.02) : hue < 1.5 ? vec3(0.02, 0.12, 0.42) : vec3(0.32, 0.03, 0.30);
    vec3 b = hue < 0.5 ? vec3(1.0, 0.68, 0.22) : hue < 1.5 ? vec3(0.25, 0.72, 1.0) : vec3(1.0, 0.45, 0.66);
    float r = length(rd.xy), ang = atan(rd.y, rd.x), z = -rd.z / max(r, 0.02);
    float depth = z * 1.4 + uTime * 5.5, twist = ang + depth * 0.22 + uTime * 0.7;
    vec2 ringp = vec2(cos(twist), sin(twist));
    float cloud = fbm(ringp * 2.4 + vec2(depth * 0.55, -depth * 0.4));
    float wisps = fbm(ringp * 5.0 + vec2(depth * 1.1) + cloud * 2.0);
    vec3 c = mix(a * 0.25, a * 1.4, smoothstep(0.3, 0.65, cloud));
    c = mix(c, b, smoothstep(0.52, 0.8, wisps) * 0.9);
    c += b * pow(smoothstep(0.62, 0.9, fbm(ringp * 14.0 + vec2(depth * 0.25))), 2.0) * 1.3;      // streaks
    float core = exp(-r * (rd.z < 0.0 ? 4.0 : 12.0));
    c += mix(b, vec3(1.0), 0.6) * core * (rd.z < 0.0 ? 1.2 : 0.25);
    for (int i = 0; i < 4; i++) {                     // rings of light and lightning rushing at us
        float k = fract(uTime * 0.6 + float(i) * 0.25), rr = k * k * 2.2;
        c += b * exp(-pow((r - rr - (noise(vec2(ang * 7.0, uTime * 9.0 + float(i))) - 0.5) * 0.09 * k) * (40.0 - 26.0 * k), 2.0)) * k;
    }
    c += vec3(0.9, 0.95, 1.0) * pow(1.0 - abs(noise(vec2(ang * 5.0, depth * 0.5 - uTime * 2.0)) * 2.0 - 1.0), 26.0) * step(0.6, noise(vec2(uTime * 6.0, ang * 2.0))) * smoothstep(0.05, 0.4, r);
    c += vec3(1.0) * step(0.93, noise(vec2(ang * 60.0, depth * 2.2))) * step(0.5, hash(floor(vec2(ang * 60.0, depth * 2.2)))) * 0.6;
    return c;
}
vec3 space(vec3 rd) {
    float n = fbm(rd.xy * 2.2 + rd.z * 1.7), m = fbm(rd.zy * 3.1 - rd.x);
    vec3 c = vec3(0.008, 0.01, 0.03) + vec3(0.22, 0.06, 0.34) * smoothstep(0.45, 0.85, n) + vec3(0.02, 0.16, 0.28) * smoothstep(0.5, 0.9, m);
    c += vec3(1.0, 0.96, 0.9) * (stars(rd, 55.0) + stars(rd, 120.0) * 0.7);
    vec3 sun = normalize(vec3(-0.7, 0.35, 0.2));
    for (int i = 0; i < 2; i++) {
        vec3 o = i == 0 ? vec3(26, 9, -62) : vec3(-58, 4, -8); float R = i == 0 ? 11.0 : 8.0;
        float b = dot(rd, o), h = b * b - dot(o, o) + R * R, hit = h > 0.0 ? b - sqrt(h) : 1e5;
        vec3 axis = normalize(vec3(0.25, 1.0, 0.35));
        float tr = dot(o, axis) / dot(rd, axis), rr = length(rd * tr - o) / R;
        if (h > 0.0 && b > 0.0) {
            vec3 nn = normalize(rd * hit - o);
            float band = fbm(vec2(dot(nn, axis) * 7.0 + fbm(nn.xz * 3.0 + uTime * 0.02) * 1.3, 2.0));
            vec3 col = i == 0 ? mix(vec3(0.82, 0.55, 0.30), vec3(0.95, 0.85, 0.65), band) : mix(vec3(0.10, 0.28, 0.55), vec3(0.6, 0.8, 0.9), band);
            c = col * (0.04 + max(dot(nn, sun), 0.0) * 1.1) + vec3(0.2, 0.35, 0.6) * pow(1.0 - max(dot(nn, -rd), 0.0), 3.0) * 0.5;
        }
        if (i == 0 && tr > 0.0 && tr < hit && rr > 1.35 && rr < 2.3) c = mix(c, vec3(0.86, 0.76, 0.60) * (0.5 + 0.7 * noise(vec2(rr * 34.0, 1.0))), 0.75);
    }
    c += meteors(rd, 0.9, vec3(0.8, 0.9, 1.0));
    for (int i = 0; i < 14; i++) {                    // rocks tumbling past
        float f = float(i), k = fract(uTime * 0.11 + f * 0.0713), n = floor(uTime * 0.11 + f * 0.0713) + f * 5.0;
        vec3 at = vec3((hash(vec2(n, 1.0)) - 0.5) * 70.0, (hash(vec2(n, 2.0)) - 0.3) * 34.0, mix(-90.0, 18.0, k));
        float R = 0.7 + hash(vec2(n, 3.0)) * 1.6, b = dot(rd, at), h = b * b - dot(at, at) + R * R;
        if (b > 0.0 && h > -2.0 * R) {
            vec3 q = rd * b - at; float ang = atan(q.y, q.x) + uTime * (hash(vec2(n, 4.0)) - 0.5) * 3.0, edge = R * (0.75 + 0.45 * noise(vec2(cos(ang) * 2.0 + n, sin(ang) * 2.0)));
            float d = length(q) - edge;
            if (d < 0.0) c = vec3(0.30, 0.25, 0.22) * (0.35 + fbm(vec2(q.x, q.y) * 2.0 + n)) * clamp(0.5 - q.x / R * 0.6 + q.y / R * 0.3, 0.08, 1.2);
        }
    }
    return c;
}

//WORLD
void main() {
    vec3 rd; vec3 c;
    if (uMode == 0) {                              // matches the inside of a sphere
        float phi = vUv.x * 2.0 * PI, th = (1.0 - vUv.y) * PI;
        rd = vec3(-cos(phi) * sin(th), cos(th), sin(phi) * sin(th));
        c = world(uScene, rd);
    } else {
        vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
        rd = normalize(vec3(p.x * 1.05, p.y * 1.05 + 0.07, -1.0));
        rd.xz = mat2(cos(uYaw), sin(uYaw), -sin(uYaw), cos(uYaw)) * rd.xz;
        // on the way, a peephole on where we are headed, wider with every fault put right
        float r = length(p), hole = uScene > 3.5 && uScene < 4.5 ? uPeep : 0.0;
        if (r < hole) c = world(uDest, normalize(vec3(p / hole * 0.62, -1.0) + vec3(0, 0.07, 0)));
        else c = world(uScene, rd) + vec3(1.0) * (hole > 0.0 ? exp(-(r - hole) * 90.0) : 0.0);
        c *= 1.0 - 0.22 * dot(p, p) / max(uAspect * uAspect * 0.25, 0.25);
    }
    gl_FragColor = vec4(pow(clamp(c, 0.0, 1.0), vec3(0.96)), 1.0);
}`;
    const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

    // One program for all sixteen places takes seconds to compile, so each place gets its own: the
    // compiler throws away everything world() does not call. The time tunnel also needs the place
    // glimpsed through its peephole.
    const PAINTERS = ['jungle', 'egypt', 'sea', 'home', 'tunnel', 'space', 'iceage', 'henge', 'athens', 'rome', 'maya', 'fjord', 'easter', 'greatwall', 'west', 'moonscape'];
    const variant = scene => scene.name === 'vortex' && scene.to && scene.to !== 'vortex' ? 'vortex>' + scene.to : scene.name;
    function fragment(scene) {
        const [here, there] = variant(scene).split('>').map(n => PAINTERS[SCENES[n]]);
        const pick = there ? `if (abs(s - ${SCENES.vortex}.0) < 0.5) return ${here}(rd); return ${there}(rd);` : `return ${here}(rd);`;
        return FRAG.replace('//WORLD', () => `vec3 world(float s, vec3 rd) { ${pick} }`);
    }

    // the picture writing on the temple stones, drawn once
    function glyphSheet() {
        const c = document.createElement('canvas'); c.width = c.height = 512;
        const g = c.getContext('2d');
        for (let col = 0; col < 8; col++) for (let row = 0; row < 8; row++) ContraptionEras.glyph(g, (col * 3 + row * 7 + (col * row) % 5) % 10, col * 64 + 32, row * 64 + 32, 2.3);
        g.fillStyle = 'rgba(90,50,20,.55)'; for (let col = 0; col < 8; col += 2) g.fillRect(col * 64 - 1, 0, 3, 512);
        return c;
    }
    // what to tell the shader for a scene ({ name, to }) from ContraptionEras
    const settings = (scene, progress = 0) => ({ uScene: SCENES[scene.name], uDest: SCENES[scene.to || scene.name], uPeep: .07 + progress * .14 });

    // a canvas of its own, for the big screen (the cabin runs the same shader inside Three.js)
    // Is this a WebGL with no graphics chip behind it? Then the world must stand still (and small).
    function weak(gl) {
        const info = gl.getExtension('WEBGL_debug_renderer_info');
        return /swiftshader|llvmpipe|software|basic render/i.test(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '');
    }
    function offscreen() {
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl', { antialias: false, preserveDrawingBuffer: true });
        if (!gl) return null;
        const parallel = gl.getExtension('KHR_parallel_shader_compile');
        const shader = (type, source) => { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); return s; };
        const vertex = shader(gl.VERTEX_SHADER, 'attribute vec2 p; varying vec2 vUv; void main() { vUv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }');
        const programs = new Map();
        // Starts building a place's program if need be; says whether it can be used yet. Asking for
        // the link status waits for the compiler, so where it can work in the background, ask that first.
        function ready(scene) {
            const key = variant(scene);
            let p = programs.get(key);
            if (!p) {
                p = { program: gl.createProgram(), fragment: shader(gl.FRAGMENT_SHADER, fragment(scene)), where: null };
                gl.attachShader(p.program, vertex); gl.attachShader(p.program, p.fragment);
                gl.bindAttribLocation(p.program, 0, 'p'); gl.linkProgram(p.program);
                programs.set(key, p);
            }
            if (p.where || p.failed) return !p.failed;
            if (parallel && !gl.getProgramParameter(p.program, parallel.COMPLETION_STATUS_KHR)) return false;
            if (!gl.getProgramParameter(p.program, gl.LINK_STATUS)) { p.failed = true; console.warn('contraption sky:', key, gl.getShaderInfoLog(p.fragment) || gl.getProgramInfoLog(p.program)); return false; }
            p.where = {};
            for (const n of ['uTime', 'uScene', 'uDest', 'uPeep', 'uAspect', 'uMode', 'uGlyphs', 'uYaw']) p.where[n] = gl.getUniformLocation(p.program, n);
            return true;
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, glyphSheet());
        gl.generateMipmap(gl.TEXTURE_2D);
        let warmed = 0;
        return {
            canvas, weak: weak(gl), parallel: !!parallel,
            // get the places still to come ready, one at a time and spaced out
            warm(scenes) {
                const next = scenes.find(s => !programs.get(variant(s))?.where && !programs.get(variant(s))?.failed);
                if (!next || performance.now() - warmed < 500) return;
                warmed = performance.now(); ready(next);
            },
            // false while this place is still being built: the canvas keeps the last picture
            draw(w, h, scene, time, progress, yaw = 0) {
                if (!ready(scene)) return false;
                const { program, where } = programs.get(variant(scene));
                if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
                gl.viewport(0, 0, w, h);
                gl.useProgram(program);
                const v = settings(scene, progress);
                gl.uniform1i(where.uMode, 1); gl.uniform1f(where.uYaw, yaw); gl.uniform1f(where.uAspect, w / h); gl.uniform1f(where.uTime, time);
                for (const k in v) gl.uniform1f(where[k], v[k]);
                gl.drawArrays(gl.TRIANGLES, 0, 3);
                return true;
            }
        };
    }
    return { SCENES, VERT, variant, fragment, glyphSheet, settings, weak, offscreen };
})();
if (typeof module !== 'undefined') module.exports = ContraptionSky;
