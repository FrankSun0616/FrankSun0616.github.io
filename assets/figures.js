/* =====================================================================
   Figures 2 to 4, drawn as SVG in the style of ATLAS plots: a closed frame,
   ticks pointing inwards on all four sides, axis titles at the far ends.
   Colours come from CSS variables, so the figures follow the colour mode.
   ===================================================================== */

(function () {
    "use strict";

    const P = window.HZZ;
    const NS = "http://www.w3.org/2000/svg";
    const FLAVOUR = { e: "var(--electron)", mu: "var(--muon)" };

    function el(name, attrs, parent, text) {
        const n = document.createElementNS(NS, name);
        for (const k in attrs) n.setAttribute(k, attrs[k]);
        if (text !== undefined) n.textContent = text;
        if (parent) parent.appendChild(n);
        return n;
    }

    /* text with subscripts and superscripts: "m_{4ℓ} [GeV]" */
    function rich(parent, attrs, source) {
        const t = el("text", attrs, parent);
        let off = 0; /* current baseline shift, in units of the base font size */
        for (const part of source.split(/([_^]\{[^}]*\})/)) {
            if (!part) continue;
            const m = part.match(/^([_^])\{(.*)\}$/);
            const target = m ? (m[1] === "_" ? 0.24 : -0.34) : 0;
            const scale = m ? 0.74 : 1;
            const attrs = { dy: `${((target - off) / scale).toFixed(3)}em` };
            if (m) attrs["font-size"] = "0.74em";
            el("tspan", attrs, t, m ? m[2] : part);
            off = target;
        }
        return t;
    }

    function size(svg) {
        const r = svg.getBoundingClientRect();
        const w = Math.max(200, Math.round(r.width));
        const h = Math.max(160, Math.round(r.height));
        svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
        return [w, h];
    }

    const range = (a, b, s) => {
        const out = [];
        for (let i = 0; a + i * s <= b + 1e-9; i++) out.push(+(a + i * s).toFixed(6));
        return out;
    };

    function frame(svg, o) {
        const [w, h] = size(svg);
        svg.replaceChildren();
        const m = { l: 56, r: 8, t: 8, b: 56, ...o.margin };
        const x0 = m.l;
        const x1 = w - m.r;
        const y0 = m.t;
        const y1 = h - m.b;
        const X = (v) => x0 + ((v - o.x[0]) / (o.x[1] - o.x[0])) * (x1 - x0);
        const Y = (v) => y1 - ((v - o.y[0]) / (o.y[1] - o.y[0])) * (y1 - y0);
        const back = el("g", {}, svg);
        const front = el("g", { style: "fill:var(--ink)", "font-size": 14 }, svg);

        let d = `M${x0} ${y0}H${x1}V${y1}H${x0}Z`;
        const ticks = (vals, len, vertical) => {
            for (const v of vals) {
                if (vertical) {
                    const y = Y(v).toFixed(1);
                    if (y - 0.5 <= y0 || y + 0.5 >= y1) continue;
                    d += `M${x0} ${y}h${len}M${x1} ${y}h${-len}`;
                } else {
                    const x = X(v).toFixed(1);
                    if (x - 0.5 <= x0 || x + 0.5 >= x1) continue;
                    d += `M${x} ${y1}v${-len}M${x} ${y0}v${len}`;
                }
            }
        };
        ticks(o.xMinor, 5, false);
        ticks(o.xMajor, 10, false);
        ticks(o.yMinor, 5, true);
        ticks(o.yMajor, 10, true);
        el("path", { d, style: "fill:none;stroke:var(--ink)", "stroke-width": 1 }, front);

        const drop = o.drop || 20;
        const every = w < 420 && o.xMajor.length > 6 ? 2 : 1;
        o.xMajor.forEach((v, i) => {
            if (i % every === 0) el("text", { x: X(v), y: y1 + drop, "text-anchor": "middle" }, front, String(v));
        });
        for (const v of o.yMajor) el("text", { x: x0 - 9, y: Y(v) + 5, "text-anchor": "end" }, front, o.yText ? o.yText(v) : String(v));
        rich(front, { x: x1, y: y1 + drop + 24, "text-anchor": "end" }, o.xTitle);
        rich(front, { transform: `translate(15 ${y0}) rotate(-90)`, "text-anchor": "end" }, o.yTitle);
        return { X, Y, x0, x1, y0, y1, w, h, back, front };
    }

    /* text that stays readable where it crosses a line */
    const HALO = "fill:var(--ink);stroke:var(--page);stroke-width:5px;paint-order:stroke;stroke-linejoin:round";

    /* ---------------------------------------------------------------
       Figure 2: the four-lepton mass, one event at a time
       --------------------------------------------------------------- */

    function Spectrum(svg) {
        const LO = 70;
        const HI = 170;
        const BW = 2.5;
        const NB = (HI - LO) / BW;
        const TOP = 76;
        const FALL = 30;
        const r = P.rng(4125);

        const events = [];
        const push = (m, signal) => m > LO && m < HI && events.push({ m, signal, bin: Math.floor((m - LO) / BW) });
        for (let i = 0; i < 116; i++) {
            const e = P.event(r);
            push(P.mass(P.total(P.reconstruct(e.lab, r))), true);
        }
        for (let i = 0; i < 104; i++) push(91.19 + 2.3 * P.gauss(r), false);
        for (let i = 0; i < 122; i++) push(LO + (HI - LO) * r(), false);
        for (let i = 0; i < 46; i++) push(LO - 45 * Math.log(1 - r()), false);
        for (let i = events.length - 1; i > 0; i--) {
            const j = Math.floor(r() * (i + 1));
            [events[i], events[j]] = [events[j], events[i]];
        }

        let f;
        let back;
        let sig;
        let line;
        let drops;
        let notes;
        let last = -1;

        function render() {
            f = frame(svg, {
                x: [LO, HI], y: [0, TOP],
                xMajor: range(80, 160, 20), xMinor: range(LO, HI, 5),
                yMajor: range(0, 70, 10), yMinor: range(0, TOP, 2),
                xTitle: "m_{4ℓ} [GeV]", yTitle: "Events / 2.5 GeV"
            });
            back = el("path", { style: "fill:var(--soft)", opacity: 0.55 }, f.back);
            sig = el("path", { style: "fill:var(--signal)" }, f.back);
            line = el("path", { style: "fill:none;stroke:var(--ink)", "stroke-width": 1.3 }, f.back);
            drops = [];
            for (let i = 0; i < FALL; i++) drops.push(el("circle", { r: 2.6, style: "fill:#fff" }, f.front));
            notes = el("g", { "font-size": 15 }, f.front);
            el("text", { x: f.X(125), y: f.Y(69), "text-anchor": "middle", "font-weight": 700, style: HALO }, notes, "Higgs boson");
            el("text", { x: f.X(91.2), y: f.Y(69), "text-anchor": "middle", style: HALO }, notes, "Z boson");
            el("text", { x: f.X(150), y: f.Y(13), "text-anchor": "middle", style: HALO }, notes, "background");
            const p = last;
            last = -1;
            if (p >= 0) draw(p);
        }

        /* progress runs from 0 to 1 */
        function draw(progress) {
            if (!f) render();
            if (progress === last) return;
            last = progress;
            const c = progress * (events.length + FALL) - FALL;
            const n = Math.max(0, Math.min(events.length, Math.floor(c)));
            const b = new Array(NB).fill(0);
            const s = new Array(NB).fill(0);
            for (let i = 0; i < n; i++) (events[i].signal ? s : b)[events[i].bin]++;

            const step = (vals) => vals.map((v, i) => `L${f.X(LO + i * BW).toFixed(1)} ${f.Y(v).toFixed(1)}H${f.X(LO + (i + 1) * BW).toFixed(1)}`).join("");
            const tot = b.map((v, i) => v + s[i]);
            const base = `M${f.x0} ${f.y1}`;
            back.setAttribute("d", `${base}${step(b)}V${f.y1}Z`);
            let d = "";
            for (let i = 0; i < NB; i++) {
                if (!s[i]) continue;
                const x = f.X(LO + i * BW);
                d += `M${x.toFixed(1)} ${(f.Y(b[i]) - (b[i] ? 1 : 0)).toFixed(1)}V${f.Y(tot[i]).toFixed(1)}H${(f.X(LO + (i + 1) * BW)).toFixed(1)}V${(f.Y(b[i]) - (b[i] ? 1 : 0)).toFixed(1)}Z`;
            }
            sig.setAttribute("d", d);
            line.setAttribute("d", n ? `${base}${step(tot)}V${f.y1}` : "");

            for (let k = 0; k < FALL; k++) {
                const i = n + k;
                const dot = drops[k];
                const t = (c - i + FALL) / FALL;
                if (i >= events.length || t <= 0 || t >= 1) {
                    dot.setAttribute("opacity", 0);
                    continue;
                }
                const y = f.y0 + 4 + (f.Y(tot[events[i].bin]) - f.y0 - 4) * t * t;
                dot.setAttribute("cx", f.X(events[i].m).toFixed(1));
                dot.setAttribute("cy", y.toFixed(1));
                dot.setAttribute("opacity", Math.min(1, t * 4).toFixed(2));
            }
            notes.setAttribute("opacity", Math.max(0, Math.min(1, (progress - 0.45) / 0.2)).toFixed(2));
        }

        return { render, draw, count: events.length };
    }

    /* ---------------------------------------------------------------
       Shared sample for figures 3 and 4, generated a few milliseconds
       at a time so the page stays responsive
       --------------------------------------------------------------- */

    const N = 10000;
    const GRID = range(0, 300, 20);

    function Sample() {
        const r = P.rng(272);
        const listeners = [];
        const s = {
            n: 0,
            total: N,
            grid: GRID,
            lif: 0,
            nominal: new Array(GRID.length).fill(0),
            soft: [],
            onUpdate: (fn) => listeners.push(fn)
        };
        let started = false;

        function one() {
            const d = P.decay(r);
            const y = P.rapidity(r);
            const turn = Math.PI * 2 * r();
            if (P.passLIF(d.leptons)) s.lif++;
            for (let i = 0; i < GRID.length; i++) {
                if (P.passNominal(P.toLab(d.leptons, P.higgs(GRID[i], y, turn)))) s.nominal[i]++;
            }
            const lab = P.toLab(d.leptons, P.higgs(P.transverse(r), y, turn));
            s.soft.push(Math.min(...lab.map((l) => P.pt(l.p))));
            s.n++;
        }

        s.start = () => {
            if (started) return;
            started = true;
            const slice = () => {
                const end = performance.now() + 9;
                while (s.n < N && performance.now() < end) for (let k = 0; k < 6 && s.n < N; k++) one();
                listeners.forEach((fn) => fn(s));
                if (s.n < N) setTimeout(slice, 7);
            };
            slice();
        };
        /* all at once, for a page that is about to be printed */
        s.finish = () => {
            started = true;
            if (s.n >= N) return;
            while (s.n < N) one();
            listeners.forEach((fn) => fn(s));
        };
        return s;
    }

    /* line a range input up with a plot, so its thumb rides on the axis */
    function onAxis(label, f, bottom) {
        label.style.marginLeft = `${f.x0 - 13}px`;
        label.style.width = `${f.x1 - f.x0 + 26}px`;
        label.style.marginTop = `${-(bottom + 22)}px`;
        label.style.marginBottom = `${bottom - 22}px`;
        const input = label.querySelector("input");
        input.classList.add("on-axis");
    }

    /* ---------------------------------------------------------------
       Figure 3: boosting one decay, and what each selection accepts
       --------------------------------------------------------------- */

    const NAMES = ["leading", "second", "third", "softest"];
    const CUTS = [20, 15, 10, 5];
    const sign = (q) => (q > 0 ? "+" : "−");

    function Boost(o) {
        const { rest, lab, plot, input, value, status, lifVerdict, nominalVerdict, next, sample } = o;
        const r = P.rng(31);
        let decay = P.decay(P.rng(26308), "2e2mu").leptons;
        let f;
        let marks;

        function arrows(svg, leptons, radius, inLab, ptH) {
            const S = Math.max(110, Math.round(svg.clientWidth) || 300);
            svg.setAttribute("viewBox", `0 0 ${S} ${S}`);
            svg.replaceChildren();
            const c = S / 2;
            const k = (c - 20) / radius;
            const g = el("g", { "font-size": 15 }, svg);
            el("path", { d: `M${c - 6} ${c}h12M${c} ${c - 6}v12`, style: "stroke:var(--soft)" }, g);
            if (inLab) {
                for (const cut of CUTS) el("circle", { cx: c, cy: c, r: cut * k, style: "fill:none;stroke:var(--soft)", "stroke-width": 1, opacity: cut === 20 ? 1 : 0.6 }, g);
                if (20 * k > 15) el("text", { x: c, y: c + 20 * k + 15, "text-anchor": "middle", "font-size": 13, style: `${HALO};fill:var(--soft)` }, g, "20 GeV");
                if (ptH > 4) {
                    const len = Math.min(S * 0.5, 14 + (ptH / 300) * S * 0.48);
                    const y = S - 10;
                    el("path", { d: `M12 ${y}h${len}m-7 -4.5l7 4.5l-7 4.5`, style: "fill:none;stroke:var(--ink)", "stroke-width": 1.5 }, g);
                    el("text", { x: 12, y: y - 9, "font-size": 13, style: HALO }, g, "Higgs boson");
                }
            } else {
                const y = S - 10;
                el("path", { d: `M12 ${y}h${20 * k}M12 ${y - 4}v8M${12 + 20 * k} ${y - 4}v8`, style: "fill:none;stroke:var(--ink)" }, g);
                el("text", { x: 12, y: y - 9, "font-size": 13, style: HALO }, g, "20 GeV");
            }
            const texts = [];
            for (const l of leptons) {
                const px = l.p[1] * k;
                const py = -l.p[2] * k;
                const len = Math.hypot(px, py) || 1;
                const ux = px / len;
                const uy = py / len;
                const style = `stroke:${FLAVOUR[l.flavour]};fill:${FLAVOUR[l.flavour]}`;
                const tip = [c + px, c + py];
                const head = Math.min(11, len * 0.6);
                el("path", { d: `M${c} ${c}L${tip[0] - ux * head * 0.8} ${tip[1] - uy * head * 0.8}`, style, "stroke-width": 3 }, g);
                el("path", { d: `M${tip[0]} ${tip[1]}L${tip[0] - ux * head - uy * head * 0.42} ${tip[1] - uy * head + ux * head * 0.42}L${tip[0] - ux * head + uy * head * 0.42} ${tip[1] - uy * head - ux * head * 0.42}Z`, style: `fill:${FLAVOUR[l.flavour]}` }, g);
                texts.push({ x: Math.max(12, Math.min(S - 12, tip[0] + ux * 15)), y: Math.max(12, Math.min(S - 34, tip[1] + uy * 15)) + 5, l });
            }
            /* keep labels apart */
            for (let pass = 0; pass < 6; pass++) {
                for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
                    const a = texts[i];
                    const b = texts[j];
                    if (Math.abs(a.x - b.x) < 26 && Math.abs(a.y - b.y) < 17) {
                        const s = a.y <= b.y ? -1 : 1;
                        a.y += s * 3;
                        b.y -= s * 3;
                    }
                }
            }
            for (const t of texts) rich(g, { x: t.x, y: t.y, "text-anchor": "middle", style: HALO }, `${t.l.flavour === "e" ? "e" : "μ"}^{${sign(t.l.charge)}}`);
        }

        function judge(ptH) {
            const q = P.pairing(decay);
            const masses = `m₁₂ = ${q.m12.toFixed(1)} GeV, m₃₄ = ${q.m34.toFixed(1)} GeV`;
            const inside = P.passLIF(decay, q);
            lifVerdict.innerHTML = `<b>LIF region: ${inside ? "accepted" : "rejected"}</b>${masses}. The boost cannot change these.`;

            const labLeptons = P.toLab(decay, P.higgs(ptH, 0, 0));
            const pts = labLeptons.map((l) => P.pt(l.p)).sort((a, b) => b - a);
            let why = `The four momenta are ${pts.map((v) => v.toFixed(0)).join(", ")} GeV.`;
            const low = CUTS.map((cut, i) => i).filter((i) => pts[i] < CUTS[i]);
            const pass = P.passNominal(labLeptons, q);
            if (!pass && low.length) why = `The ${NAMES[low[0]]} lepton has ${pts[low[0]].toFixed(1)} GeV and needs ${CUTS[low[0]]}.`;
            else if (!pass && labLeptons.some((l) => Math.abs(P.eta(l.p)) > 2.7)) why = "One lepton is too close to the beam.";
            else if (!pass) why = inside ? "Two leptons are too close together." : "The dilepton masses are outside the window.";
            const text = `<b>Nominal selection: ${pass ? "accepted" : "rejected"}</b>${why}`;
            if (nominalVerdict.innerHTML !== text) nominalVerdict.innerHTML = text;
            return labLeptons;
        }

        const at = (ptH) => {
            const n = Math.max(1, sample.n);
            const i = Math.min(GRID.length - 2, Math.floor(ptH / 20));
            const t = ptH / 20 - i;
            return ((1 - t) * sample.nominal[i] + t * sample.nominal[i + 1]) / n;
        };

        function drawPlot() {
            const narrow = plot.clientWidth < 420;
            f = frame(plot, {
                x: [0, 300], y: [0.4, 1.0],
                xMajor: range(0, 300, 50), xMinor: range(0, 300, 10),
                yMajor: range(0.4, 1, 0.1), yMinor: range(0.4, 1, 0.02), yText: (v) => v.toFixed(1),
                xTitle: "Higgs boson p_{T} [GeV]", yTitle: "Fraction accepted",
                margin: { b: 62, r: 16 }, drop: 30
            });
            el("rect", { x: f.x0 + 1, width: f.x1 - f.x0 - 2, y: f.Y(0.666), height: f.Y(0.526) - f.Y(0.666), style: "fill:var(--wash)" }, f.back);
            el("path", { d: `M${f.x0} ${f.Y(0.8546)}H${f.x1}`, style: "stroke:var(--ink);fill:none", "stroke-dasharray": "2 5", "stroke-width": 1.2 }, f.back);
            marks = {
                nominal: el("path", { style: "fill:none;stroke:var(--ink)", "stroke-width": 2.5, "stroke-linejoin": "round" }, f.back),
                lif: el("path", { style: "fill:none;stroke:var(--signal)", "stroke-width": 3 }, f.back),
                rule: el("path", { style: "stroke:var(--soft)" }, f.back),
                a: el("circle", { r: 6, style: "fill:var(--signal);stroke:var(--page);stroke-width:2" }, f.front),
                b: el("circle", { r: 6, style: "fill:var(--ink);stroke:var(--page);stroke-width:2" }, f.front),
                ta: el("text", { "font-weight": 700, "font-size": 16, style: HALO }, f.front),
                tb: el("text", { "font-weight": 700, "font-size": 16, style: HALO }, f.front)
            };
            const right = f.x1 - 14;
            el("text", { x: right, y: f.Y(0.905), "text-anchor": "end", "font-weight": 700, style: HALO }, f.front, "LIF region");
            el("text", { x: right, y: f.Y(0.8546) + 19, "text-anchor": "end", style: HALO }, f.front, "LIF value in the note");
            el("text", { x: right, y: f.Y(0.69), "text-anchor": "end", "font-weight": 700, style: HALO }, f.front, "Nominal selection");
            el("text", { x: right, y: f.Y(0.533), "text-anchor": "end", style: "fill:var(--ink)" }, f.front, narrow ? "range in the note" : "nominal range across bins in the note");
            onAxis(input.parentElement, f, 62);
            curves();
        }

        function curves() {
            if (!f || !sample.n) return;
            const L = sample.lif / sample.n;
            marks.lif.setAttribute("d", `M${f.x0} ${f.Y(L)}H${f.x1}`);
            marks.nominal.setAttribute("d", GRID.map((g, i) => `${i ? "L" : "M"}${f.X(g).toFixed(1)} ${f.Y(sample.nominal[i] / sample.n).toFixed(1)}`).join(""));
            pointer();
        }

        function pointer() {
            const ptH = +input.value;
            if (!f || !sample.n) return;
            const x = f.X(ptH);
            const L = sample.lif / sample.n;
            const n = at(ptH);
            marks.rule.setAttribute("d", `M${x} ${f.y0}V${f.y1}`);
            for (const [dot, text, v, dy] of [[marks.a, marks.ta, L, -14], [marks.b, marks.tb, n, -14]]) {
                dot.setAttribute("cx", x);
                dot.setAttribute("cy", f.Y(v));
                text.setAttribute("x", Math.max(f.x0 + 24, Math.min(f.x1 - 24, x)));
                text.setAttribute("y", f.Y(v) + dy);
                text.setAttribute("text-anchor", "middle");
                text.textContent = v.toFixed(2);
            }
        }

        function update() {
            const ptH = +input.value;
            value.textContent = `${ptH} GeV`;
            const labLeptons = judge(ptH);
            const most = Math.max(...decay.map((l) => P.pt(l.p)));
            const base = Math.max(46, most * 1.12);
            arrows(rest, decay, base, false, 0);
            arrows(lab, labLeptons, Math.max(base + ptH * 0.32, Math.max(...labLeptons.map((l) => P.pt(l.p))) * 1.08), true, ptH);
            pointer();
        }

        sample.onUpdate((s) => {
            curves();
            status.textContent = s.n < s.total ? `Calculating: ${s.n} of ${s.total} decays so far.` : "";
        });
        input.addEventListener("input", update);
        next.addEventListener("click", () => {
            decay = P.decay(r).leptons;
            update();
        });

        return { render: () => { drawPlot(); update(); } };
    }

    /* ---------------------------------------------------------------
       Figure 4: transverse momentum of the softest lepton
       --------------------------------------------------------------- */

    function Softest(o) {
        const { svg, input, value, median, sample } = o;
        const HI = 30;
        let f;
        let lost;
        let kept;

        function drawFrame() {
            f = frame(svg, {
                x: [0, HI], y: [0, 10],
                xMajor: range(0, HI, 5), xMinor: range(0, HI, 1),
                yMajor: range(0, 10, 2), yMinor: range(0, 10, 0.5),
                xTitle: "Softest lepton p_{T} [GeV]", yTitle: "Decays per GeV [%]",
                margin: { b: 62, r: 16 }, drop: 30
            });
            lost = el("path", { style: "fill:var(--wash)" }, f.back);
            kept = el("path", { style: "fill:var(--soft)" }, f.back);
            f.line = el("path", { style: "fill:none;stroke:var(--ink)", "stroke-width": 1.5 }, f.back);
            f.rule = el("path", { style: "stroke:var(--ink)", "stroke-width": 2 }, f.front);
            f.left = el("text", { "text-anchor": "end", "font-size": 16, style: HALO }, f.front);
            f.right = el("text", { "font-size": 16, "font-weight": 700, style: HALO }, f.front);
            onAxis(input.parentElement, f, 62);
        }

        function update() {
            if (!f || !sample.n) return;
            const cut = +input.value;
            const h = new Array(HI).fill(0);
            let above = 0;
            for (const v of sample.soft) {
                if (v < HI) h[Math.floor(v)]++;
                if (v > cut) above++;
            }
            const y = h.map((v) => Math.min(10, (100 * v) / sample.n));
            const area = (from, to) => {
                if (to <= from) return "";
                let d = `M${f.X(from).toFixed(1)} ${f.y1}`;
                for (let i = Math.floor(from); i < to; i++) d += `V${f.Y(y[i]).toFixed(1)}H${f.X(Math.min(to, i + 1)).toFixed(1)}`;
                return `${d}V${f.y1}Z`;
            };
            lost.setAttribute("d", area(0, cut));
            kept.setAttribute("d", area(cut, HI));
            f.line.setAttribute("d", area(0, HI));
            const x = f.X(cut);
            f.rule.setAttribute("d", `M${x} ${f.y0}V${f.y1}`);
            const share = Math.round((100 * above) / sample.n);
            const ty = f.y0 + 34;
            f.left.setAttribute("x", x - 12);
            f.left.setAttribute("y", ty);
            f.left.textContent = x - f.x0 > 84 ? `${100 - share}% lost` : "";
            f.right.setAttribute("x", x + 12);
            f.right.setAttribute("y", ty);
            f.right.textContent = f.x1 - x > 84 ? `${share}% kept` : "";
            value.innerHTML = `If every lepton must be above <b>${cut} GeV</b>, ${share}% of the decays survive.`;
            if (sample.n === sample.total) {
                const sorted = sample.soft.slice().sort((a, b) => a - b);
                median.textContent = sorted[sorted.length >> 1].toFixed(0);
            }
        }

        sample.onUpdate(update);
        input.addEventListener("input", update);
        return { render: () => { drawFrame(); update(); } };
    }

    window.Figures = { Spectrum, Sample, Boost, Softest };
})();
