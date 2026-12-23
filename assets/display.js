/* =====================================================================
   Event display: an ATLAS-like detector and one collision, in WebGL2.

   Lengths are metres and times are nanoseconds, both true to scale. Charged
   particles follow helices in the 2 T solenoid; muons bend again in the
   toroid. Everything is drawn additively on black, so there is no depth test.
   Radii and lengths are rounded values for the real detector; the chamber
   layout is simplified.
   ===================================================================== */

(function () {
    "use strict";

    const C_LIGHT = 0.299792458; /* m/ns */
    const TAU = Math.PI * 2;
    const COLOUR = {
        ink: [0.8, 0.86, 0.95],
        e: [0.25, 0.92, 0.66],
        mu: [1.0, 0.33, 0.27],
        signal: [1.0, 0.71, 0.28]
    };

    /* ---------- geometry builders ---------- */

    /* a segment is 13 floats: a(3) b(3) rgba(4) width t0 t1 */
    const SEG = 13;

    class Lines {
        constructor() {
            this.data = [];
        }
        seg(a, b, c, alpha, width, t0 = -1, t1 = -1) {
            this.data.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], alpha, width, t0, t1);
        }
        path(points, c, alpha, width, closed) {
            for (let i = 1; i < points.length; i++) this.seg(points[i - 1], points[i], c, alpha, width);
            if (closed) this.seg(points[points.length - 1], points[0], c, alpha, width);
        }
        ring(r, z, n, c, alpha, width) {
            const pts = [];
            for (let i = 0; i < n; i++) pts.push([r * Math.cos((TAU * i) / n), r * Math.sin((TAU * i) / n), z]);
            this.path(pts, c, alpha, width, true);
        }
        rails(r, z0, z1, n, c, alpha, width, phase = 0) {
            for (let i = 0; i < n; i++) {
                const f = (TAU * (i + phase)) / n;
                const x = r * Math.cos(f);
                const y = r * Math.sin(f);
                this.seg([x, y, z0], [x, y, z1], c, alpha, width);
            }
        }
        spokes(r0, r1, z, n, c, alpha, width) {
            for (let i = 0; i < n; i++) {
                const f = (TAU * i) / n;
                this.seg([r0 * Math.cos(f), r0 * Math.sin(f), z], [r1 * Math.cos(f), r1 * Math.sin(f), z], c, alpha, width);
            }
        }
    }

    /* a triangle vertex is 8 floats: xyz rgba t0 */
    class Faces {
        constructor() {
            this.data = [];
        }
        quad(a, b, c, d, col, alpha, t0 = -1) {
            for (const p of [a, b, c, a, c, d]) this.data.push(p[0], p[1], p[2], col[0], col[1], col[2], alpha, t0);
        }
    }

    /* muon chambers: corners are kept so a crossing track can light them */
    const chambers = [];

    function buildChambers() {
        const barrel = [
            { r: 5.0, zmax: 6.8, n: 6 },
            { r: 7.6, zmax: 9.4, n: 6 },
            { r: 10.1, zmax: 12.4, n: 6 }
        ];
        for (const layer of barrel) {
            for (let s = 0; s < 16; s++) {
                const small = s % 2 === 1;
                const f = (TAU * s) / 16;
                const r = layer.r + (small ? 0.45 : 0);
                const half = r * Math.tan(Math.PI / 16) * (small ? 0.78 : 1.02);
                const n = [Math.cos(f), Math.sin(f)];
                const t = [-n[1], n[0]];
                const dz = layer.zmax / layer.n;
                for (let k = -layer.n; k < layer.n; k++) {
                    const z0 = k * dz + 0.06;
                    const z1 = (k + 1) * dz - 0.06;
                    const p = (u, z) => [n[0] * r + t[0] * u, n[1] * r + t[1] * u, z];
                    chambers.push({ kind: "barrel", n, t, r, half, z0, z1, corners: [p(-half, z0), p(half, z0), p(half, z1), p(-half, z1)] });
                }
            }
        }
        const wheels = [
            { z: 7.4, r: [1.2, 2.8, 4.4, 6.0] },
            { z: 14.0, r: [2.0, 4.6, 7.2, 9.6, 11.8] },
            { z: 21.6, r: [3.0, 5.6, 8.0, 10.2, 12.2] }
        ];
        for (const w of wheels) {
            for (const side of [-1, 1]) {
                for (let s = 0; s < 16; s++) {
                    const f0 = (TAU * (s - 0.47)) / 16;
                    const f1 = (TAU * (s + 0.47)) / 16;
                    for (let k = 0; k < w.r.length - 1; k++) {
                        const r0 = w.r[k] + 0.05;
                        const r1 = w.r[k + 1] - 0.05;
                        const z = side * w.z;
                        chambers.push({
                            kind: "wheel", z, r0, r1, sector: s,
                            corners: [
                                [r0 * Math.cos(f0), r0 * Math.sin(f0), z],
                                [r1 * Math.cos(f0), r1 * Math.sin(f0), z],
                                [r1 * Math.cos(f1), r1 * Math.sin(f1), z],
                                [r0 * Math.cos(f1), r0 * Math.sin(f1), z]
                            ]
                        });
                    }
                }
            }
        }
    }

    function racetrack(r0, r1, z0, z1, corner, f, offset) {
        const pts = [];
        const arc = (cr, cz, a0) => {
            for (let i = 0; i <= 6; i++) {
                const a = a0 + (Math.PI / 2) * (i / 6);
                pts.push([cr + corner * Math.cos(a), cz + corner * Math.sin(a)]);
            }
        };
        arc(r1 - corner, z1 - corner, 0);
        arc(r0 + corner, z1 - corner, Math.PI / 2);
        arc(r0 + corner, z0 + corner, Math.PI);
        arc(r1 - corner, z0 + corner, (3 * Math.PI) / 2);
        const c = Math.cos(f);
        const s = Math.sin(f);
        return pts.map(([r, z]) => [r * c - offset * s, r * s + offset * c, z]);
    }

    function buildDetector() {
        const ink = COLOUR.ink;
        const inner = new Lines();
        const calo = new Lines();
        const outer = new Lines();

        /* beam pipe */
        inner.seg([0, 0, -23], [0, 0, 23], ink, 0.3, 1);

        /* silicon and straw trackers */
        for (const r of [0.0335, 0.0505, 0.0885, 0.1225]) {
            for (const z of [-0.4, 0, 0.4]) inner.ring(r, z, 36, ink, 0.34, 1);
            inner.rails(r, -0.4, 0.4, 14, ink, 0.12, 1);
        }
        for (const r of [0.299, 0.371, 0.443, 0.514]) {
            for (const z of [-0.75, 0.75]) inner.ring(r, z, 56, ink, 0.26, 1);
            inner.rails(r, -0.75, 0.75, 24, ink, 0.05, 1);
        }
        for (const z of [0.86, 1.1, 1.4, 1.75, 2.15, 2.72]) {
            for (const s of [-1, 1]) {
                inner.ring(0.56, s * z, 48, ink, 0.12, 1);
                inner.ring(0.28, s * z, 36, ink, 0.08, 1);
            }
        }
        for (const z of [-2.7, -0.75, 0.75, 2.7]) inner.ring(1.07, z, 72, ink, 0.2, 1);
        for (const z of [-2.9, 2.9]) inner.ring(1.26, z, 80, ink, 0.55, 1.4);
        inner.rails(1.26, -2.9, 2.9, 32, ink, 0.1, 1);

        /* liquid-argon electromagnetic calorimeter */
        for (const z of [-3.2, 0, 3.2]) {
            calo.ring(1.45, z, 80, ink, 0.24, 1);
            calo.ring(1.98, z, 80, ink, 0.34, 1);
        }
        for (const s of [-1, 1]) {
            calo.spokes(1.45, 1.98, s * 3.2, 64, ink, 0.14, 1);
            calo.ring(2.03, s * 3.75, 80, ink, 0.24, 1);
            calo.ring(0.35, s * 3.75, 40, ink, 0.24, 1);
            calo.spokes(0.35, 2.03, s * 3.75, 32, ink, 0.06, 1);
        }
        calo.rails(1.98, -3.2, 3.2, 32, ink, 0.07, 1);

        /* tile hadronic calorimeter: 64 modules, barrel and two extended barrels */
        for (const z of [-6.1, -3.55, -2.82, 2.82, 3.55, 6.1]) {
            calo.ring(4.25, z, 96, ink, 0.38, 1.1);
            calo.ring(2.28, z, 80, ink, 0.2, 1);
        }
        for (const z of [-6.1, -2.82, 2.82, 6.1]) calo.spokes(2.28, 4.25, z, 64, ink, 0.13, 1);
        calo.rails(4.25, -2.82, 2.82, 64, ink, 0.1, 1);
        calo.rails(4.25, 3.55, 6.1, 64, ink, 0.08, 1);
        calo.rails(4.25, -6.1, -3.55, 64, ink, 0.08, 1);

        /* the eight barrel toroid coils, and the end-cap toroids */
        for (let k = 0; k < 8; k++) {
            const f = (TAU * (k + 0.5)) / 8;
            for (const off of [-0.28, 0.28]) {
                outer.path(racetrack(4.8, 10.0, -12.65, 12.65, 1.3, f, off), ink, 0.42, 1.3, true);
                outer.path(racetrack(5.35, 9.45, -12.1, 12.1, 0.9, f, off), ink, 0.22, 1, true);
            }
            const g = (TAU * k) / 8;
            for (const s of [-1, 1]) {
                const [a, b] = s > 0 ? [8.0, 12.6] : [-12.6, -8.0];
                outer.path(racetrack(0.9, 5.2, a, b, 0.6, g, 0), ink, 0.14, 1, true);
            }
        }

        /* muon chambers */
        buildChambers();
        for (const ch of chambers) outer.path(ch.corners, ink, ch.kind === "barrel" ? 0.085 : 0.07, 1, true);

        return { inner, calo, outer };
    }

    /* ---------- particles ---------- */

    /* returns a polyline [{x,y,z,t}] for a charged particle from (0,0,z0) */
    function propagate(o) {
        const { pt, phi, eta, q, z0 = 0, kind } = o;
        const pts = [];
        const sinh = Math.sinh(eta);
        const cosh = Math.cosh(eta);
        const R = pt / 0.6; /* metres, for pT in GeV and B = 2 T */
        let x = 0;
        let y = 0;
        let z = z0;
        let f = phi;
        let s = 0;
        const push = () => pts.push([x, y, z, (s * cosh) / C_LIGHT]);
        push();

        /* inside the solenoid: a helix */
        const step = Math.min(0.045, R * 0.16);
        const zEnd = 3.3;
        for (let i = 0; i < 900; i++) {
            const df = (-q * step) / R;
            x += step * Math.cos(f + df / 2);
            y += step * Math.sin(f + df / 2);
            z += step * sinh;
            f += df;
            s += step;
            push();
            if (Math.hypot(x, y) > 1.2 || Math.abs(z) > zEnd) break;
            if (kind === "soft" && s > R * 9) return pts;
        }
        if (kind === "soft") return pts;

        /* straight on, to the calorimeter face or out through the muon system */
        const stop = kind === "e" ? { r: 1.5, z: 3.78 } : kind === "hadron" ? { r: 2.5, z: 4.3 } : { r: 10.9, z: 22.2 };
        let theta = Math.atan2(1, sinh);
        const p = pt * cosh;
        const h = kind === "mu" ? 0.25 : 0.05;
        for (let i = 0; i < 400; i++) {
            const r = Math.hypot(x, y);
            if (kind === "mu" && r > 4.8 && r < 10) theta += (((q * 0.15) / p) * h * (o.bend || 1));
            const st = Math.sin(theta);
            x += h * st * Math.cos(f);
            y += h * st * Math.sin(f);
            z += h * Math.cos(theta);
            s += h / cosh;
            push();
            if (Math.hypot(x, y) > stop.r || Math.abs(z) > stop.z) break;
        }
        return pts;
    }

    function strokeTrack(lines, pts, c, alpha, width) {
        for (let i = 1; i < pts.length; i++) lines.seg(pts[i - 1], pts[i], c, alpha, width, pts[i - 1][3], pts[i][3]);
    }

    /* an energy deposit: a tower standing on the calorimeter face */
    function tower(lines, faces, phi, eta, et, c, alpha, t0, size) {
        const barrel = Math.abs(Math.sinh(eta) * 1.5) < 3.2;
        const h = Math.min(1.5, 0.06 + et * 0.022);
        const d = size / 2;
        const corner = (e, f, k) => {
            if (barrel) {
                const r = 1.5 + k * h;
                return [r * Math.cos(f), r * Math.sin(f), r * Math.sinh(e)];
            }
            const z = Math.sign(e) * (3.78 + k * h);
            const r = Math.abs(z / Math.sinh(e));
            return [r * Math.cos(f), r * Math.sin(f), z];
        };
        const base = [corner(eta - d, phi - d, 0), corner(eta + d, phi - d, 0), corner(eta + d, phi + d, 0), corner(eta - d, phi + d, 0)];
        const top = [corner(eta - d, phi - d, 1), corner(eta + d, phi - d, 1), corner(eta + d, phi + d, 1), corner(eta - d, phi + d, 1)];
        for (let i = 0; i < 4; i++) {
            const j = (i + 1) % 4;
            faces.quad(base[i], base[j], top[j], top[i], c, alpha * 0.32, t0);
            lines.seg(top[i], top[j], c, alpha, 1, t0, t0 + 0.4);
            lines.seg(base[i], top[i], c, alpha * 0.8, 1, t0, t0 + 0.4);
        }
        faces.quad(top[0], top[1], top[2], top[3], c, alpha * 0.55, t0);
    }

    function litChambers(pts) {
        const hits = [];
        for (let i = 1; i < pts.length; i++) {
            const a = pts[i - 1];
            const b = pts[i];
            const r = Math.hypot(b[0], b[1]);
            if (r < 4.2 && Math.abs(b[2]) < 7) continue;
            for (const ch of chambers) {
                if (hits.some((h) => h.ch === ch)) continue;
                if (ch.kind === "barrel") {
                    const da = a[0] * ch.n[0] + a[1] * ch.n[1] - ch.r;
                    const db = b[0] * ch.n[0] + b[1] * ch.n[1] - ch.r;
                    if (da > 0 || db < 0) continue;
                    const k = da / (da - db);
                    const u = (a[0] + k * (b[0] - a[0])) * ch.t[0] + (a[1] + k * (b[1] - a[1])) * ch.t[1];
                    const z = a[2] + k * (b[2] - a[2]);
                    if (Math.abs(u) <= ch.half && z >= ch.z0 - 0.07 && z <= ch.z1 + 0.07) hits.push({ ch, t: a[3] });
                } else {
                    if ((a[2] - ch.z) * (b[2] - ch.z) > 0 || r < ch.r0 || r > ch.r1) continue;
                    const sector = Math.round(((Math.atan2(b[1], b[0]) + TAU) % TAU) / (TAU / 16)) % 16;
                    if (sector === ch.sector) hits.push({ ch, t: a[3] });
                }
            }
        }
        return hits;
    }

    /* build one collision. `leptons` are laboratory-frame, from physics.js */
    function buildEvent(leptons, P, rand, pileup) {
        const soft = new Lines();
        const hard = new Lines();
        const faces = new Faces();
        const labels = [];

        for (let i = 0; i < pileup; i++) {
            const pts = propagate({
                pt: 0.42 - 0.6 * Math.log(1 - rand()),
                phi: TAU * rand(),
                eta: 5 * rand() - 2.5,
                q: rand() < 0.5 ? 1 : -1,
                z0: 0.045 * P.gauss(rand),
                kind: "soft"
            });
            strokeTrack(soft, pts, COLOUR.ink, 0.085 + 0.09 * rand(), 1);
        }
        for (let i = 0; i < pileup * 0.55; i++) {
            const eta = 6 * rand() - 3;
            tower(soft, faces, TAU * rand(), eta, 1 - 2.2 * Math.log(1 - rand()), COLOUR.ink, 0.11, 5 + 4 * rand(), 0.1);
        }

        for (const l of leptons) {
            const pt = P.pt(l.p);
            const phi = P.phi(l.p);
            const eta = P.eta(l.p);
            if (Math.abs(eta) > 4) continue;
            const c = COLOUR[l.flavour];
            const pts = propagate({ pt, phi, eta, q: l.charge, kind: l.flavour, bend: 1 });
            strokeTrack(hard, pts, c, 1, l.flavour === "mu" ? 2.4 : 2.6);
            const end = pts[pts.length - 1];
            if (l.flavour === "e") {
                const f = Math.atan2(end[1], end[0]);
                const h = Math.asinh(end[2] / Math.hypot(end[0], end[1]));
                const t = end[3];
                tower(hard, faces, f, h, pt, c, 1, t, 0.1);
                for (const [de, df, k] of [[0.1, 0, 0.32], [-0.1, 0, 0.26], [0, 0.1, 0.22], [0, -0.1, 0.24]]) {
                    tower(hard, faces, f + df, h + de, pt * k, c, 0.55, t, 0.1);
                }
                const r = Math.hypot(end[0], end[1]) + 0.35 + pt * 0.022;
                labels.push({ at: [r * Math.cos(f), r * Math.sin(f), end[2] * (r / Math.hypot(end[0], end[1]))], t: t + 1, lepton: l, pt });
            } else {
                for (const { ch, t } of litChambers(pts)) {
                    faces.quad(...ch.corners, c, 0.2, t);
                    for (let k = 0; k < 4; k++) hard.seg(ch.corners[k], ch.corners[(k + 1) % 4], c, 0.85, 1.4, t, t + 0.5);
                }
                /* several places along the track, so the label can stay on screen */
                const spots = [3.4, 2.7, 2.1, 1.6].map((d) => pts.find((q) => Math.hypot(q[0], q[1], q[2]) > d)).filter(Boolean);
                labels.push({ at: spots[0].slice(0, 3), spots, far: end.slice(0, 3), t: spots[0][3], lepton: l, pt });
            }
        }
        return { soft: new Float32Array(soft.data), hard: new Float32Array(hard.data), faces: new Float32Array(faces.data), labels };
    }

    /* ---------- WebGL ---------- */

    const LINE_VS = `#version 300 es
    precision highp float;
    layout(location=0) in vec2 corner;
    layout(location=1) in vec3 a;
    layout(location=2) in vec3 b;
    layout(location=3) in vec4 colour;
    layout(location=4) in vec3 meta;
    uniform mat4 view, proj;
    uniform vec2 res, shift, fog;
    uniform float now, widen, gain;
    out vec4 vColour;
    out float vSide;
    out float vHalf;
    void main() {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        vColour = vec4(0.0); vSide = 0.0; vHalf = 1.0;
        float grow = meta.y < 0.0 ? 1.0 : clamp((now - meta.y) / max(meta.z - meta.y, 1e-4), 0.0, 1.0);
        if (grow <= 0.0) return;
        vec4 p = view * vec4(a, 1.0);
        vec4 q = view * vec4(mix(a, b, grow), 1.0);
        const float NEAR = -0.12;
        if (p.z > NEAR && q.z > NEAR) return;
        if (p.z > NEAR) p = mix(p, q, (NEAR - p.z) / (q.z - p.z));
        if (q.z > NEAR) q = mix(q, p, (NEAR - q.z) / (p.z - q.z));
        vec4 cp = proj * p;
        vec4 cq = proj * q;
        vec2 sp = cp.xy / cp.w * res * 0.5;
        vec2 sq = cq.xy / cq.w * res * 0.5;
        vec2 d = sq - sp;
        float len = length(d);
        d = len > 1e-4 ? d / len : vec2(1.0, 0.0);
        float halfW = 0.5 * meta.x * widen + 0.75;
        vec2 at = mix(sp, sq, corner.x) + vec2(-d.y, d.x) * corner.y * halfW + d * (corner.x * 2.0 - 1.0) * 0.3;
        gl_Position = vec4(at / (res * 0.5) + shift, 0.0, 1.0);
        float depth = -mix(p.z, q.z, corner.x);
        float cue = mix(1.0, 0.3, smoothstep(fog.x, fog.y, depth)) * smoothstep(0.1, 1.2, depth);
        vColour = vec4(colour.rgb, colour.a * gain * cue);
        vSide = corner.y * halfW;
        vHalf = halfW;
    }`;

    const LINE_FS = `#version 300 es
    precision highp float;
    in vec4 vColour;
    in float vSide;
    in float vHalf;
    uniform float glow;
    out vec4 frag;
    void main() {
        float x = abs(vSide);
        float core = clamp(vHalf - x, 0.0, 1.0);
        float halo = pow(max(0.0, 1.0 - x / vHalf), 2.6);
        frag = vec4(vColour.rgb * vColour.a * mix(core, halo, glow), 1.0);
    }`;

    const FACE_VS = `#version 300 es
    precision highp float;
    layout(location=0) in vec3 at;
    layout(location=1) in vec4 colour;
    layout(location=2) in float born;
    uniform mat4 view, proj;
    uniform vec2 shift;
    uniform float now, gain;
    out vec4 vColour;
    void main() {
        vec4 p = view * vec4(at, 1.0);
        vec4 c = proj * p;
        gl_Position = vec4(c.xy + shift * c.w, c.zw);
        float on = born < 0.0 ? 1.0 : clamp((now - born) / 1.4, 0.0, 1.0);
        vColour = vec4(colour.rgb, colour.a * on * gain);
    }`;

    const FACE_FS = `#version 300 es
    precision highp float;
    in vec4 vColour;
    out vec4 frag;
    void main() { frag = vec4(vColour.rgb * vColour.a, 1.0); }`;

    function create(canvas) {
        const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "high-performance" });
        if (!gl) return null;

        const compile = (vs, fs) => {
            const prog = gl.createProgram();
            for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
                const sh = gl.createShader(type);
                gl.shaderSource(sh, src);
                gl.compileShader(sh);
                if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
                gl.attachShader(prog, sh);
            }
            gl.linkProgram(prog);
            if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
            const u = {};
            const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
            for (let i = 0; i < n; i++) {
                const { name } = gl.getActiveUniform(prog, i);
                u[name] = gl.getUniformLocation(prog, name);
            }
            return { prog, u };
        };

        const lineProg = compile(LINE_VS, LINE_FS);
        const faceProg = compile(FACE_VS, FACE_FS);
        const corners = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, corners);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 1, -1, 0, 1, 1, 1]), gl.STATIC_DRAW);

        const lineBatch = (data) => {
            const vao = gl.createVertexArray();
            const buf = gl.createBuffer();
            gl.bindVertexArray(vao);
            gl.bindBuffer(gl.ARRAY_BUFFER, corners);
            gl.enableVertexAttribArray(0);
            gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
            gl.bindBuffer(gl.ARRAY_BUFFER, buf);
            gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
            [[1, 3, 0], [2, 3, 3], [3, 4, 6], [4, 3, 10]].forEach(([loc, size, off]) => {
                gl.enableVertexAttribArray(loc);
                gl.vertexAttribPointer(loc, size, gl.FLOAT, false, SEG * 4, off * 4);
                gl.vertexAttribDivisor(loc, 1);
            });
            gl.bindVertexArray(null);
            return { vao, buf, count: data.length / SEG };
        };

        const faceBatch = (data) => {
            const vao = gl.createVertexArray();
            const buf = gl.createBuffer();
            gl.bindVertexArray(vao);
            gl.bindBuffer(gl.ARRAY_BUFFER, buf);
            gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
            [[0, 3, 0], [1, 4, 3], [2, 1, 7]].forEach(([loc, size, off]) => {
                gl.enableVertexAttribArray(loc);
                gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 32, off * 4);
            });
            gl.bindVertexArray(null);
            return { vao, buf, count: data.length / 8 };
        };

        const det = buildDetector();
        const detector = {
            inner: lineBatch(new Float32Array(det.inner.data)),
            calo: lineBatch(new Float32Array(det.calo.data)),
            outer: lineBatch(new Float32Array(det.outer.data))
        };

        const upload = (ev) => ({ soft: lineBatch(ev.soft), hard: lineBatch(ev.hard), faces: faceBatch(ev.faces), labels: ev.labels });
        const release = (g) => {
            for (const k of ["soft", "hard", "faces"]) {
                gl.deleteVertexArray(g[k].vao);
                gl.deleteBuffer(g[k].buf);
            }
        };

        let W = 1;
        let H = 1;
        let dpr = 1;
        const view = new Float32Array(16);
        const proj = new Float32Array(16);

        function resize(maxDpr) {
            dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
            W = Math.max(1, Math.round(canvas.clientWidth * dpr));
            H = Math.max(1, Math.round(canvas.clientHeight * dpr));
            if (canvas.width !== W || canvas.height !== H) {
                canvas.width = W;
                canvas.height = H;
            }
        }

        /* orbit camera around the interaction point; the beam runs along z */
        function setMatrices(cam) {
            const cy = Math.cos(cam.yaw);
            const sy = Math.sin(cam.yaw);
            const cp = Math.cos(cam.pitch);
            const sp = Math.sin(cam.pitch);
            view.set([cy, sp * sy, -cp * sy, 0, 0, cp, sp, 0, sy, -sp * cy, cp * cy, 0, 0, 0, -cam.dist, 1]);
            const f = 1 / Math.tan(((cam.fov || 38) * Math.PI) / 360);
            const near = 0.1;
            const far = 200;
            /* the field of view applies to the smaller side, so phones see as much */
            const ax = W > H ? H / W : 1;
            const ay = W > H ? 1 : W / H;
            proj.set([f * ax, 0, 0, 0, 0, f * ay, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
        }

        function project(p, cam) {
            const x = view[0] * p[0] + view[4] * p[1] + view[8] * p[2];
            const y = view[1] * p[0] + view[5] * p[1] + view[9] * p[2];
            const z = view[2] * p[0] + view[6] * p[1] + view[10] * p[2] + view[14];
            if (z > -0.3) return null;
            return [((proj[0] * x) / -z + cam.x) * 0.5 + 0.5, 0.5 - ((proj[5] * y) / -z + cam.y) * 0.5];
        }

        function render(cam, event, now) {
            gl.viewport(0, 0, W, H);
            gl.clearColor(0, 0, 0, 1);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE, gl.ONE);
            setMatrices(cam);

            const { u } = lineProg;
            gl.useProgram(lineProg.prog);
            gl.uniformMatrix4fv(u.view, false, view);
            gl.uniformMatrix4fv(u.proj, false, proj);
            gl.uniform2f(u.res, W, H);
            gl.uniform2f(u.shift, cam.x, cam.y);
            gl.uniform2f(u.fog, cam.dist * 0.75, cam.dist + 14);
            gl.uniform1f(u.now, now);

            const draw = (batch, gain, widen, glow) => {
                if (gain <= 0.004 || !batch.count) return;
                gl.uniform1f(u.gain, gain * cam.gain);
                gl.uniform1f(u.widen, widen * dpr);
                gl.uniform1f(u.glow, glow);
                gl.bindVertexArray(batch.vao);
                gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, batch.count);
            };

            draw(detector.outer, cam.outer, 1, 0);
            draw(detector.calo, cam.calo, 1, 0);
            draw(detector.inner, cam.inner, 1, 0);
            if (event) {
                draw(event.soft, cam.soft, 1, 0);

                gl.useProgram(faceProg.prog);
                gl.uniformMatrix4fv(faceProg.u.view, false, view);
                gl.uniformMatrix4fv(faceProg.u.proj, false, proj);
                gl.uniform2f(faceProg.u.shift, cam.x, cam.y);
                gl.uniform1f(faceProg.u.now, now);
                gl.uniform1f(faceProg.u.gain, cam.gain);
                gl.bindVertexArray(event.faces.vao);
                gl.drawArrays(gl.TRIANGLES, 0, event.faces.count);

                gl.useProgram(lineProg.prog);
                draw(event.hard, 0.16, 9, 1);
                draw(event.hard, 1, 1, 0);
            }
            gl.bindVertexArray(null);
        }

        return { resize, render, project, upload, release, get lost() { return gl.isContextLost(); } };
    }

    window.EventDisplay = { create, buildEvent, C_LIGHT };
})();
