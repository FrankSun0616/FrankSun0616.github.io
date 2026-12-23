/* =====================================================================
   A small H -> ZZ* -> 4l Monte Carlo that runs in the browser.

   Leading-order matrix element for a Standard Model scalar decaying through
   two (virtual) Z bosons to massless electrons and muons, with the
   interference between identical leptons in 4e and 4mu. Units are GeV.

   What it leaves out: photon radiation, higher orders, detector material,
   and a real parton distribution. It is a teaching model, not ATLAS
   simulation. The two fiducial selections follow Table 1 of
   ATL-PHYS-PUB-2026-029 (arXiv:2611.30272).
   ===================================================================== */

(function (root, factory) {
    if (typeof module === "object" && module.exports) module.exports = factory();
    else root.HZZ = factory();
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const MH = 125.0;
    const MZ = 91.1876;
    const GZ = 2.4952;
    const SW2 = 0.23153;
    const GL = -0.5 + SW2;
    const GR = SW2;
    const TAU = Math.PI * 2;

    /* reproducible random numbers (mulberry32) */
    function rng(seed) {
        let s = seed | 0;
        return function () {
            s = (s + 0x6d2b79f5) | 0;
            let t = Math.imul(s ^ (s >>> 15), 1 | s);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function gauss(r) {
        let u = 0;
        while (u === 0) u = r();
        return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * r());
    }

    /* ---------- four-vectors: [E, px, py, pz] ---------- */

    const dot = (a, b) => a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3];
    const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + b[3]];
    const mass = (p) => Math.sqrt(Math.max(0, dot(p, p)));
    const pt = (p) => Math.hypot(p[1], p[2]);
    const phi = (p) => Math.atan2(p[2], p[1]);
    const eta = (p) => Math.asinh(p[3] / Math.max(1e-9, pt(p)));

    /* take p from the rest frame of `frame` to the frame where `frame` is measured */
    function boost(p, frame) {
        const m = mass(frame);
        const bp = p[1] * frame[1] + p[2] * frame[2] + p[3] * frame[3];
        const e = (p[0] * frame[0] + bp) / m;
        const k = (p[0] + e) / (frame[0] + m);
        return [e, p[1] + k * frame[1], p[2] + k * frame[2], p[3] + k * frame[3]];
    }

    function isotropic(r, len) {
        const c = 2 * r() - 1;
        const s = Math.sqrt(1 - c * c);
        const f = TAU * r();
        return [len * s * Math.cos(f), len * s * Math.sin(f), len * c];
    }

    /* ---------- matrix element ---------- */

    const LLRR = GL ** 4 + GR ** 4;
    const LR = 2 * GL ** 2 * GR ** 2;

    function propagatorPair(sa, sb) {
        const w = MZ * GZ;
        const ar = sa - MZ * MZ;
        const br = sb - MZ * MZ;
        const re = ar * br - w * w;
        const im = w * (ar + br);
        const n = re * re + im * im;
        return [re / n, -im / n];
    }

    /* p = leptons, k = antileptons; pairs (p1,k1) and (p2,k2) */
    function me2(p1, k1, p2, k2, identical) {
        const s = (a, b) => 2 * dot(a, b);
        const A = propagatorPair(s(p1, k1), s(p2, k2));
        const same = s(p1, p2) * s(k1, k2);
        const crossA = s(p1, k2) * s(k1, p2);
        const absA = A[0] * A[0] + A[1] * A[1];
        if (!identical) return (LLRR * same + LR * crossA) * absA;
        const B = propagatorPair(s(p1, k2), s(p2, k1));
        const absB = B[0] * B[0] + B[1] * B[1];
        const sum = (A[0] + B[0]) ** 2 + (A[1] + B[1]) ** 2;
        const crossB = s(p1, k1) * s(p2, k2);
        return 0.25 * (LLRR * same * sum + LR * (crossA * absA + crossB * absB));
    }

    /* ---------- phase space with importance sampling on the Z peaks ---------- */

    const MG = MZ * GZ;
    const uOf = (s) => Math.atan((s - MZ * MZ) / MG);
    const U0 = uOf(0);

    function bw(smax, r) {
        const du = uOf(smax) - U0;
        return MZ * MZ + MG * Math.tan(U0 + du * r());
    }

    function bwPdf(s, smax) {
        if (s < 0 || s > smax) return 0;
        return MG / ((s - MZ * MZ) ** 2 + MG * MG) / (uOf(smax) - U0);
    }

    const lambda = (a, b, c) => a * a + b * b + c * c - 2 * (a * b + a * c + b * c);

    /* sampling density with respect to four-body phase space */
    function density(sa, sb) {
        const m2 = MH * MH;
        const l = lambda(m2, sa, sb);
        if (l <= 0) return 0;
        const q = (a, b) => bwPdf(a, m2) * bwPdf(b, (MH - Math.sqrt(a)) ** 2);
        return (0.5 * (q(sa, sb) + q(sb, sa)) * m2) / Math.sqrt(l);
    }

    function weightedDecay(r, identical) {
        const m2 = MH * MH;
        let sa = bw(m2, r);
        let sb = bw((MH - Math.sqrt(Math.max(0, sa))) ** 2, r);
        if (r() < 0.5) [sa, sb] = [sb, sa];
        if (sa <= 0 || sb <= 0) return null;
        const l = lambda(m2, sa, sb);
        if (l <= 0) return null;

        const q = Math.sqrt(l) / (2 * MH);
        const n = isotropic(r, q);
        const Z1 = [Math.sqrt(q * q + sa), n[0], n[1], n[2]];
        const Z2 = [Math.sqrt(q * q + sb), -n[0], -n[1], -n[2]];
        const split = (Z, s) => {
            const e = Math.sqrt(s) / 2;
            const d = isotropic(r, e);
            return [boost([e, d[0], d[1], d[2]], Z), boost([e, -d[0], -d[1], -d[2]], Z)];
        };
        const [p1, k1] = split(Z1, sa);
        const [p2, k2] = split(Z2, sb);

        let g = density(sa, sb);
        if (identical) {
            /* both ways of pairing the leptons can produce this configuration */
            g = 0.5 * (g + density(2 * dot(p1, k2), 2 * dot(p2, k1)));
        }
        if (g <= 0) return null;
        return { w: me2(p1, k1, p2, k2, identical) / g, leptons: [p1, k1, p2, k2] };
    }

    /* one pilot run fixes the envelope and the relative 4e : 4mu : 2e2mu rates */
    const pilot = (() => {
        const r = rng(125);
        const out = {};
        for (const identical of [false, true]) {
            let sum = 0;
            let max = 0;
            const N = 12000;
            for (let i = 0; i < N; i++) {
                const d = weightedDecay(r, identical);
                if (!d) continue;
                sum += d.w;
                if (d.w > max) max = d.w;
            }
            out[identical] = { rate: sum / N, max: max * 1.15 };
        }
        return out;
    })();

    const RATE_MIXED = pilot[false].rate;
    const RATE_SAME = pilot[true].rate;

    const FLAVOURS = {
        "2e2mu": ["e", "e", "mu", "mu"],
        "4e": ["e", "e", "e", "e"],
        "4mu": ["mu", "mu", "mu", "mu"]
    };

    function pickChannel(r) {
        const x = r() * (RATE_MIXED + 2 * RATE_SAME);
        if (x < RATE_MIXED) return "2e2mu";
        return x < RATE_MIXED + RATE_SAME ? "4e" : "4mu";
    }

    /* an unweighted decay in the Higgs boson rest frame */
    function decay(r, channel) {
        const ch = channel || pickChannel(r);
        const identical = ch !== "2e2mu";
        const max = pilot[identical].max;
        for (;;) {
            const d = weightedDecay(r, identical);
            if (d && d.w > r() * max) {
                const f = FLAVOURS[ch];
                return {
                    channel: ch,
                    leptons: d.leptons.map((p, i) => ({ p, flavour: f[i], charge: i % 2 ? 1 : -1 }))
                };
            }
        }
    }

    /* ---------- invariant observables ---------- */

    function dileptons(ls) {
        const pairs = [];
        for (let i = 0; i < 4; i++) {
            for (let j = i + 1; j < 4; j++) {
                if (ls[i].flavour === ls[j].flavour && ls[i].charge !== ls[j].charge) {
                    pairs.push({ i, j, m: mass(add(ls[i].p, ls[j].p)) });
                }
            }
        }
        return pairs;
    }

    /* m12: the pair closest to the Z mass. m34: the other two leptons. */
    function pairing(ls) {
        const pairs = dileptons(ls);
        const lead = pairs.reduce((a, b) => (Math.abs(b.m - MZ) < Math.abs(a.m - MZ) ? b : a));
        const other = [0, 1, 2, 3].filter((k) => k !== lead.i && k !== lead.j);
        const m34 = mass(add(ls[other[0]].p, ls[other[1]].p));
        return { m12: lead.m, m34, lowest: Math.min(...pairs.map((p) => p.m)), lead: [lead.i, lead.j], other };
    }

    const total = (ls) => ls.reduce((s, l) => add(s, l.p), [0, 0, 0, 0]);

    const massWindow = (q) => q.m12 > 50 && q.m12 < 106 && q.m34 > 12 && q.m34 < 115 && q.lowest > 5;

    /* Lorentz-invariant fiducial region: evaluated on rest-frame leptons */
    function passLIF(restLeptons, q) {
        const pr = q || pairing(restLeptons);
        if (!massWindow(pr)) return false;
        for (let i = 0; i < 4; i++) {
            for (let j = i + 1; j < 4; j++) {
                const a = restLeptons[i].p;
                const b = restLeptons[j].p;
                const c = (a[1] * b[1] + a[2] * b[2] + a[3] * b[3]) / (a[0] * b[0]);
                if (Math.acos(Math.max(-1, Math.min(1, c))) < 0.1) return false;
            }
        }
        return true;
    }

    /* nominal fiducial phase space: evaluated on laboratory-frame leptons */
    function passNominal(labLeptons, q) {
        const pr = q || pairing(labLeptons);
        if (!massWindow(pr)) return false;
        const pts = [];
        for (const l of labLeptons) {
            if (Math.abs(eta(l.p)) > 2.7) return false;
            pts.push(pt(l.p));
        }
        pts.sort((a, b) => b - a);
        if (pts[0] < 20 || pts[1] < 15 || pts[2] < 10 || pts[3] < 5) return false;
        for (let i = 0; i < 4; i++) {
            for (let j = i + 1; j < 4; j++) {
                let df = Math.abs(phi(labLeptons[i].p) - phi(labLeptons[j].p));
                if (df > Math.PI) df = TAU - df;
                if (Math.hypot(df, eta(labLeptons[i].p) - eta(labLeptons[j].p)) < 0.1) return false;
            }
        }
        return true;
    }

    /* ---------- production: simple shapes standing in for a real calculation ---------- */

    /* rapidity from two gluons with x g(x) ~ (1 - x)^6 at sqrt(s) = 13.6 TeV */
    function rapidity(r, limit = 2.5) {
        const x0 = MH / 13600;
        const f = (y) => ((1 - x0 * Math.exp(y)) * (1 - x0 * Math.exp(-y))) ** 6;
        const top = f(0);
        for (;;) {
            const y = (2 * r() - 1) * limit;
            if (r() * top < f(y)) return y;
        }
    }

    /* transverse momentum: peaks near 17 GeV with a power-law tail */
    function transverse(r) {
        const u = 1 - r();
        return Math.min(500, 30 * Math.sqrt(u ** (-1 / 0.95) - 1));
    }

    function higgs(ptH, y, phiH) {
        const mt = Math.hypot(MH, ptH);
        return [mt * Math.cosh(y), ptH * Math.cos(phiH), ptH * Math.sin(phiH), mt * Math.sinh(y)];
    }

    const toLab = (ls, H) => ls.map((l) => ({ ...l, p: boost(l.p, H) }));

    /* a complete signal event */
    function event(r, channel) {
        const d = decay(r, channel);
        const H = higgs(transverse(r), rapidity(r), TAU * r());
        const lab = toLab(d.leptons, H);
        return { channel: d.channel, rest: d.leptons, lab, H, m4l: mass(total(lab)), ...pairing(lab) };
    }

    /* smear each lepton by a typical calorimeter or tracker resolution */
    function reconstruct(ls, r) {
        return ls.map((l) => {
            const e = l.p[0];
            const res = l.flavour === "e" ? Math.hypot(0.1 / Math.sqrt(e), 0.3 / e, 0.012) : Math.hypot(0.017, 0.00012 * pt(l.p));
            const k = Math.max(0.5, 1 + res * gauss(r));
            return { ...l, p: l.p.map((v) => v * k) };
        });
    }

    return {
        MH, MZ, rng, gauss, dot, add, mass, pt, phi, eta, boost,
        me2, weightedDecay, decay, event, reconstruct, pairing, dileptons, total,
        passLIF, passNominal, massWindow, rapidity, transverse, higgs, toLab,
        rates: { mixed: RATE_MIXED, same: RATE_SAME }
    };
});
