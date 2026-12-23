/* =====================================================================
   Page behaviour: the scroll sequence over the event display, the live
   figures, colour mode, search, and copying. No dependencies.
   ===================================================================== */

(function () {
    "use strict";

    const root = document.documentElement;

    /* if a sibling script did not arrive, show the plain page with its poster */
    if (!window.HZZ || !window.Figures || !window.EventDisplay) {
        root.classList.remove("js", "moving", "still");
        return;
    }
    if (!root.classList.contains("js")) root.classList.add("js", "still");

    let gfx = null;
    try {
        gfx = window.EventDisplay.create(document.getElementById("display"));
    } catch (e) {
        console.warn("Event display unavailable:", e.message);
    }
    if (!gfx) root.classList.replace("moving", "still");
    root.classList.add(gfx ? "gl" : "no-gl");

    const $ = (s, c) => (c || document).querySelector(s);
    const $$ = (s, c) => Array.from((c || document).querySelectorAll(s));
    const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
    const ramp = (v, a, b) => clamp((v - a) / (b - a));
    const smooth = (t) => t * t * (3 - 2 * t);
    const mix = (a, b, t) => a + (b - a) * t;
    const moving = root.classList.contains("moving");
    const P = window.HZZ;
    const F = window.Figures;

    /* ---------- colour mode ---------- */

    const systemDark = matchMedia("(prefers-color-scheme: dark)");
    const isDark = () => (root.dataset.theme ? root.dataset.theme === "dark" : systemDark.matches);

    $("#themeToggle").addEventListener("click", () => {
        const mode = isDark() ? "light" : "dark";
        root.dataset.theme = mode;
        try {
            localStorage.setItem("theme", mode);
        } catch (e) {
            /* private window: the choice lasts for this visit */
        }
    });

    /* ---------- toast and clipboard ---------- */

    const toastEl = $("#toast");
    let toastTimer;

    function toast(text) {
        toastEl.textContent = text;
        toastEl.classList.add("on");
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toastEl.classList.remove("on"), 2400);
    }

    async function copy(text, done) {
        try {
            await navigator.clipboard.writeText(text);
            toast(done);
        } catch (e) {
            const t = document.createElement("textarea");
            t.value = text;
            t.style.cssText = "position:fixed;top:0;opacity:0";
            document.body.appendChild(t);
            t.select();
            const ok = document.execCommand("copy");
            t.remove();
            toast(ok ? done : "Your browser blocked copying. Select the text and copy it by hand.");
        }
    }

    /* ---------------------------------------------------------------
       The event display
       --------------------------------------------------------------- */

    const stage = $(".stage");
    const canvas = $("#display");
    const bar = $("#bar");
    const heroEl = $("#hero");
    const heroLinks = $(".hero-links");
    const eventCard = $("#eventCard");
    const sayScale = $("#sayScale");
    const sayPeak = $("#sayPeak");
    const peak = $("#peak");
    const tagsEl = $("#tags");
    const clockEl = $("#clock");

    const END = 45; /* ns: the muons have left the detector */
    const SPEED = 10.5; /* ns of flight per second of viewing */

    const spectrum = F.Spectrum($("#spectrum"));
    const rand = P.rng((Date.now() ^ (Math.random() * 1e9)) | 0);
    const CHANNEL = { "2e2mu": "2e2μ", "4e": "4e", "4mu": "4μ" };

    let current = null;
    let clock = 0;
    let paused = false;
    let progress = 0;
    let shown = 0;
    let visible = true;
    let frameId = 0;
    let lastTime = 0;
    let tags = [];
    const parade = [];
    const orbit = { yaw: 0.66, pitch: 0.24, vy: 0, vp: 0, dragging: false };

    function describe(ev) {
        const name = CHANNEL[ev.channel];
        const q = P.pairing(ev.seen);
        $("#eventTitle").textContent = "Simulated Higgs boson decay to " + name;
        $("#m4l").textContent = P.mass(P.total(ev.seen)).toFixed(1) + " GeV";
        $("#m12").textContent = q.m12.toFixed(1) + " GeV";
        $("#m34").textContent = q.m34.toFixed(1) + " GeV";
        canvas.setAttribute("aria-label", "Figure 1. A simulated Higgs boson decay to " + name + ", drawn inside a wireframe of the ATLAS detector. Use the arrow keys to rotate it.");
    }

    const blockers = [$("h1", heroEl), $(".hero-lede"), $(".hero-links"), $(".event dl"), $("#fire"), $("#pause"), $(".event-note")];
    const measure = () => tags.forEach((t) => { t.w = t.node.offsetWidth; });

    function show(ev, seed) {
        if (!gfx) return;
        const r = P.rng(seed);
        ev.seen = P.reconstruct(ev.lab, r);
        const built = window.EventDisplay.buildEvent(ev.lab, P, r, innerWidth < 700 ? 150 : 230);
        const old = current;
        current = gfx.upload(built);
        if (old) gfx.release(old);
        describe(ev);
        tagsEl.replaceChildren();
        tags = built.labels.map((l) => {
            const d = document.createElement("span");
            d.className = "tag";
            const name = l.lepton.flavour === "e" ? "e" : "μ";
            d.innerHTML = "<i>" + name + "</i><sup>" + (l.lepton.charge > 0 ? "+" : "−") + "</sup> " + l.pt.toFixed(0) + " GeV";
            tagsEl.appendChild(d);
            return { ...l, node: d, w: 0 };
        });
        measure();
        clock = moving ? 0 : END;
    }

    /* the first event is chosen, and turned about the beam, so that no track
       runs through the title; every later one is random */
    const first = P.event(P.rng(8645), "2e2mu");
    const angle = (44 * Math.PI) / 180;
    first.lab.forEach((l) => {
        const [e, x, y, z] = l.p;
        l.p = [e, x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle), z];
    });
    show(first, 8645);

    function setPaused(v) {
        paused = v;
        const b = $("#pause");
        b.textContent = v ? "Play" : "Pause";
        b.setAttribute("aria-pressed", String(v));
        kick();
    }

    function newCollision() {
        let ev;
        do ev = P.event(rand);
        while (!ev.lab.every((l) => Math.abs(P.eta(l.p)) < 2.4));
        show(ev, (rand() * 1e9) | 0);
        if (paused) setPaused(false);
        kick();
    }

    /* while the spectrum fills, flick through a handful of other events */
    function prepareParade() {
        if (!gfx || !moving || parade.length >= 8) return;
        parade.push(gfx.upload(window.EventDisplay.buildEvent(P.event(rand).lab, P, rand, 110)));
        setTimeout(prepareParade, 60);
    }

    /* on an upright screen the event is centred, and sized, to fit between
       the bar and the name */
    const room = { y: 0.3, dist: 9.5 };

    function measureRoom() {
        const top = 64;
        const name = heroEl.offsetTop + $("h1", heroEl).offsetTop;
        room.y = 1 - (top + name) / innerHeight;
        room.dist = clamp((4.6 * innerHeight) / (name - top), 9.5, 18);
    }

    /* the camera as a function of scroll progress */
    function camera(p) {
        const portrait = innerWidth < 860 && innerWidth < innerHeight * 1.2;
        const out = smooth(ramp(p, 0.05, 0.4));
        const fill = smooth(ramp(p, 0.5, 0.62));
        const near = portrait ? room.dist : 10.5;
        const far = portrait ? 50 : 43;
        return {
            fov: 38,
            yaw: orbit.yaw + out * 0.34,
            pitch: orbit.pitch - out * 0.03,
            dist: near * Math.pow(far / near, out),
            x: portrait ? 0 : mix(mix(innerWidth < 860 ? 0.5 : 0.35, 0.3, out), 0.12, fill),
            y: portrait ? mix(mix(room.y, 0.26, out), 0.3, fill) : mix(0.1, 0.02, out),
            gain: mix(1, 0.34, fill),
            inner: mix(0.8, 0.5, out),
            calo: mix(0.75, 0.62, out),
            outer: mix(0.2, 1, smooth(ramp(p, 0.08, 0.34))),
            soft: mix(0.85, 0.5, out),
            labels: 1 - ramp(p, 0.44, 0.52)
        };
    }

    function placeTags(cam) {
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        const boxes = [];
        /* on the opening view, labels keep clear of the text and buttons */
        const page = canvas.getBoundingClientRect();
        const text = shown < 0.12 ? blockers.map((b) => b.getBoundingClientRect()).filter((r) => r.width) : [];
        const free = (a) => {
            if (!a) return false;
            const x = a[0] * w;
            const y = a[1] * h;
            if (y < 70 || y > h - 40 || x < 8 || x > w - 90) return false;
            return !text.some((r) => x + 100 > r.left - page.left && x < r.right - page.left + 8 && y + 18 > r.top - page.top && y < r.bottom - page.top + 8);
        };
        for (const t of tags) {
            let at = gfx.project(shown > 0.2 && t.far ? t.far : t.at, cam);
            if (shown <= 0.2 && t.spots) at = t.spots.map((s) => gfx.project(s, cam)).find(free) || at;
            const on = at && clock > t.t ? cam.labels : 0;
            if (on <= 0) {
                t.node.style.opacity = 0;
                continue;
            }
            let x = at[0] * w + 12;
            let y = at[1] * h - 7;
            const clear = () => boxes.every((b) => Math.abs(x + t.w / 2 - b[0]) > (t.w + b[2]) / 2 + 6 || Math.abs(y - b[1]) > 18);
            for (let k = 0; k < 8 && !clear(); k++) y += 18;
            x = clamp(x, 8, w - t.w - 8);
            boxes.push([x + t.w / 2, y, t.w]);
            t.node.style.opacity = free([x / w, y / h]) || shown > 0.2 ? on : 0;
            t.node.style.transform = "translate(" + x.toFixed(1) + "px, " + y.toFixed(1) + "px)";
        }
    }

    function tick(now) {
        frameId = 0;
        if (!gfx || !visible || document.hidden) return;
        const dt = Math.min(0.05, (now - lastTime) / 1000 || 0.016);
        lastTime = now;

        /* a little smoothing hides the steps of a mouse wheel */
        shown += (progress - shown) * (1 - Math.exp(-dt * 14));
        if (Math.abs(progress - shown) < 0.0004) shown = progress;

        if (!paused && moving) {
            clock = Math.min(END, clock + dt * SPEED);
            if (!orbit.dragging) orbit.yaw += dt * 0.045;
        }
        if (!orbit.dragging) {
            orbit.yaw += orbit.vy * dt;
            orbit.pitch = clamp(orbit.pitch + orbit.vp * dt, -1.2, 1.2);
            const damp = Math.exp(-dt * 3.2);
            orbit.vy *= damp;
            orbit.vp *= damp;
            if (Math.abs(orbit.vy) + Math.abs(orbit.vp) < 0.002) orbit.vy = orbit.vp = 0;
        }

        const cam = camera(shown);
        const counting = ramp(shown, 0.6, 0.94);
        const others = counting > 0 && counting < 1 && parade.length;
        const event = others ? parade[Math.floor((counting * spectrum.count) / 13) % parade.length] : current;
        gfx.render(cam, event, others ? END + 5 : clock);
        placeTags(cam);
        clockEl.textContent = Math.round(clock) + " ns";

        if ((!paused && moving) || orbit.dragging || orbit.vy || orbit.vp || shown !== progress) kick();
    }

    function kick() {
        if (gfx && !frameId && visible) frameId = requestAnimationFrame(tick);
    }

    /* ---------- rotating by hand ---------- */

    const turn = (yaw, pitch) => {
        orbit.yaw += yaw;
        orbit.pitch = clamp(orbit.pitch + pitch, -1.2, 1.2);
        kick();
    };

    let grab = null;
    canvas.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        grab = { x: e.clientX, y: e.clientY, t: performance.now() };
        orbit.dragging = true;
        orbit.vy = orbit.vp = 0;
        canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
        if (!grab) return;
        const now = performance.now();
        const dt = Math.max(8, now - grab.t) / 1000;
        const yaw = -(e.clientX - grab.x) * 0.0052;
        const pitch = (e.clientY - grab.y) * 0.0042;
        orbit.vy = mix(orbit.vy, clamp(yaw / dt, -4, 4), 0.4);
        orbit.vp = mix(orbit.vp, clamp(pitch / dt, -3, 3), 0.4);
        grab = { x: e.clientX, y: e.clientY, t: now };
        turn(yaw, pitch);
    });
    const letGo = () => {
        if (!grab) return;
        if (performance.now() - grab.t > 90 || !moving) orbit.vy = orbit.vp = 0;
        grab = null;
        orbit.dragging = false;
        kick();
    };
    canvas.addEventListener("pointerup", letGo);
    canvas.addEventListener("pointercancel", letGo);
    canvas.addEventListener("keydown", (e) => {
        const step = { ArrowLeft: [0.12, 0], ArrowRight: [-0.12, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
        if (!step) return;
        e.preventDefault();
        turn(step[0], step[1]);
    });

    $("#fire").addEventListener("click", newCollision);
    $("#pause").addEventListener("click", () => setPaused(!paused));
    if (!moving) $("#pause").hidden = true;

    canvas.addEventListener("webglcontextlost", (e) => {
        e.preventDefault();
        root.classList.replace("gl", "no-gl");
        gfx = null;
    });

    /* ---------- scroll ---------- */

    const fade = (node, v) => {
        node.style.opacity = v.toFixed(3);
        node.style.visibility = v > 0.01 ? "visible" : "hidden";
    };

    const navLinks = $$(".bar-nav a");
    const targets = navLinks.map((a) => $(a.getAttribute("href")));

    function onScroll() {
        const r = stage.getBoundingClientRect();
        if (moving) {
            progress = clamp(-r.top / (r.height - innerHeight));
            const stay = 1 - ramp(progress, 0.035, 0.12);
            heroEl.style.opacity = stay.toFixed(3);
            fade(heroLinks, stay);
            heroEl.style.transform = "translateY(" + (-60 * (1 - stay)).toFixed(1) + "px)";
            fade(eventCard, stay);
            fade(sayScale, Math.min(ramp(progress, 0.2, 0.27), 1 - ramp(progress, 0.44, 0.5)));
            fade(sayPeak, ramp(progress, 0.56, 0.63));
            fade(peak, ramp(progress, 0.53, 0.6));
            if (progress > 0.45) spectrum.draw(ramp(progress, 0.6, 0.94));
            kick();
        }
        bar.classList.toggle("on-paper", r.bottom < 60);
        bar.classList.toggle("past-title", r.top < -innerHeight * 0.18);

        let now = null;
        targets.forEach((sec, i) => {
            if (sec.getBoundingClientRect().top < innerHeight * 0.4) now = navLinks[i];
        });
        navLinks.forEach((a) => (a === now ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
    }

    let waiting = false;
    addEventListener("scroll", () => {
        if (waiting) return;
        waiting = true;
        requestAnimationFrame(() => {
            waiting = false;
            onScroll();
        });
    }, { passive: true });

    /* ---------- figures ---------- */

    const sample = F.Sample();
    const boost = F.Boost({
        rest: $("#restFrame"), lab: $("#labFrame"), plot: $("#acceptance"), input: $("#boostInput"),
        value: $("#boostValue"), status: $("#boostStatus"), lifVerdict: $("#lifVerdict"),
        nominalVerdict: $("#nominalVerdict"), next: $("#nextDecay"), sample
    });
    const softest = F.Softest({
        svg: $("#softest"), input: $("#softInput"), value: $("#softValue"), median: $("#medianText"), sample
    });

    const fitDisplay = () => gfx && gfx.resize(innerWidth < 700 ? 2 : 1.75);

    function layout() {
        fitDisplay();
        measureRoom();
        spectrum.render();
        boost.render();
        softest.render();
        if (!moving) spectrum.draw(1);
        measure();
        onScroll();
        shown = progress;
        kick();
    }

    let lastWidth = innerWidth;
    let lastHeight = innerHeight;
    addEventListener("resize", () => {
        /* phones resize when the address bar hides; skip the full redraw then */
        if (innerWidth === lastWidth && Math.abs(innerHeight - lastHeight) < 130) {
            fitDisplay();
            onScroll();
            kick();
            return;
        }
        lastWidth = innerWidth;
        lastHeight = innerHeight;
        layout();
    });
    layout();
    if (document.fonts) document.fonts.ready.then(measure);

    new IntersectionObserver((es) => {
        visible = es[es.length - 1].isIntersecting;
        lastTime = performance.now();
        kick();
    }).observe(stage);
    document.addEventListener("visibilitychange", () => {
        lastTime = performance.now();
        kick();
    });

    /* heavier work waits until the first screen is up */
    (window.requestIdleCallback || ((fn) => setTimeout(fn, 400)))(prepareParade);
    new IntersectionObserver((es, io) => {
        if (!es.some((e) => e.isIntersecting)) return;
        sample.start();
        io.disconnect();
    }, { rootMargin: "1400px 0px" }).observe($("#figBoost"));

    addEventListener("beforeprint", sample.finish);

    /* ---------- BibTeX ---------- */

    const bib = (key, fields) =>
        "@article{" + key + ",\n" + Object.entries(fields).map(([k, v]) => "    " + k + ' = "' + v + '"').join(",\n") + "\n}\n";

    const BIB = {
        lif: bib("ATLAS:2026ytg", {
            collaboration: "ATLAS",
            title: "{Lorentz-invariant fiducial decay selection for the ATLAS $H\\to ZZ^{*}\\to 4\\ell$ STXS measurement}",
            eprint: "2611.30272", archivePrefix: "arXiv", primaryClass: "hep-ex",
            reportNumber: "ATL-PHYS-PUB-2026-029", month: "11", year: "2026"
        }),
        apj: bib("West:2024ocn", {
            author: "West, Christopher and Heger, Alexander and Cote, Benoit and Serxner, Lev and Sun, Haoxuan",
            title: "{The Impact of Initial Composition on Massive Star Evolution and Nucleosynthesis}",
            eprint: "2410.16594", archivePrefix: "arXiv", primaryClass: "astro-ph.SR",
            doi: "10.3847/1538-4357/add68f", journal: "Astrophys. J.", volume: "987", number: "1", pages: "51", year: "2025"
        }),
        tianlai: bib("Tianlai:2025uib", {
            author: "Ansari, Reza and others", collaboration: "Tianlai",
            title: "{The Tianlai-WIYN North Celestial Cap Redshift Survey}",
            eprint: "2512.23899", archivePrefix: "arXiv", primaryClass: "astro-ph.CO",
            reportNumber: "FERMILAB-PUB-25-0976-PPD", month: "12", year: "2025"
        }),
        gauss: bib("Hu:2024esw", {
            author: "Hu, Zirui and Gao, Zhifu and Sun, Haoxuan and Chen, Cixing and Yang, Xiaofeng",
            title: "{Renormalizable Cosmology Based on Gauss-Bonnet Theory with Torsion}",
            eprint: "2403.07250", archivePrefix: "arXiv", primaryClass: "gr-qc", month: "3", year: "2024"
        }),
        mjpa: bib("Sun:2023mjpa", {
            author: "Sun, Haoxuan",
            title: "{Machine Learning Refinements to Metallicity-Dependent Isotopic Abundances}",
            eprint: "2403.02678", archivePrefix: "arXiv",
            journal: "Macalester Journal of Physics and Astronomy", volume: "11", number: "1", pages: "14", year: "2023"
        })
    };

    $$("[data-bib]").forEach((b) => b.addEventListener("click", () => copy(BIB[b.dataset.bib], "BibTeX copied")));
    $("#copyMail").addEventListener("click", () => copy("hsunbl@connect.ust.hk", "Address copied"));

    /* ---------- search ---------- */

    const finder = $("#finder");
    const input = $("#finderInput");
    const list = $("#finderList");
    const go = (sel) => () => $(sel).scrollIntoView();
    const visit = (url) => () => window.open(url, "_blank", "noopener");

    const ITEMS = [
        ["A fiducial region that ignores the boost", "note LIF STXS fiducial research ATLAS EFT", go("#note")],
        ["Finding the softest electron", "DNN neural network electron identification EGamma research", go("#electrons")],
        ["Decay STXS in ATLAS software", "Athena MadGraph SMEFT projects", go("#more")],
        ["Neural networks for jet calibration", "Brown CMS projects", go("#more")],
        ["Papers", "publications bibliography references", go("#papers")],
        ["Talks and posters", "conferences APS", go("#talks")],
        ["Curriculum vitae", "CV education teaching awards", go("#cv")],
        ["Download the CV as a PDF", "resume", () => { location.href = "Haoxuan_Sun_CV.pdf"; }],
        ["Contact", "email address", go("#contact")],
        ["Lorentz-invariant fiducial decay selection for the ATLAS H → ZZ* → 4ℓ STXS measurement", "paper arXiv 2611.30272 2026", visit("https://arxiv.org/abs/2611.30272")],
        ["The Impact of Initial Composition on Massive Star Evolution and Nucleosynthesis", "paper ApJ 2025", visit("https://doi.org/10.3847/1538-4357/add68f")],
        ["The Tianlai–WIYN North Celestial Cap Redshift Survey", "paper arXiv 2025", visit("https://arxiv.org/abs/2512.23899")],
        ["Renormalizable Cosmology Based on Gauss–Bonnet Theory with Torsion", "paper arXiv 2024", visit("https://arxiv.org/abs/2403.07250")],
        ["Machine Learning Refinements to Metallicity-Dependent Isotopic Abundances", "paper 2023 Macalester", visit("https://digitalcommons.macalester.edu/mjpa/vol11/iss1/14")],
        ["Google Scholar", "profile citations", visit("https://scholar.google.com/citations?hl=en&user=hYP0soIAAAAJ")],
        ["INSPIRE", "profile", visit("https://inspirehep.net/authors/2957887")],
        ["ORCID", "profile", visit("https://orcid.org/0009-0007-5390-7852")],
        ["GitHub", "code", visit("https://github.com/FrankSun0616/")],
        ["CERN GitLab", "code", visit("https://gitlab.cern.ch/haoxuan")]
    ];

    let found = [];
    let at = 0;

    function mark() {
        $$("li[role=option]", list).forEach((li, i) => li.setAttribute("aria-selected", String(i === at)));
        if (found.length) input.setAttribute("aria-activedescendant", "find-" + at);
        else input.removeAttribute("aria-activedescendant");
        if (list.children[at]) list.children[at].scrollIntoView({ block: "nearest" });
    }

    function choose(i) {
        if (!found[i]) return;
        finder.close();
        found[i][2]();
    }

    function filter() {
        const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
        found = ITEMS.filter(([name, extra]) => words.every((w) => (name + " " + extra).toLowerCase().includes(w)));
        at = 0;
        list.replaceChildren();
        if (!found.length) {
            const li = document.createElement("li");
            li.className = "none";
            li.textContent = "No match. Try a topic such as electrons, or a year.";
            list.appendChild(li);
        }
        found.forEach(([name], i) => {
            const li = document.createElement("li");
            li.id = "find-" + i;
            li.setAttribute("role", "option");
            li.textContent = name;
            li.addEventListener("click", () => choose(i));
            li.addEventListener("pointermove", () => {
                if (at === i) return;
                at = i;
                mark();
            });
            list.appendChild(li);
        });
        mark();
    }

    function openFinder() {
        input.value = "";
        filter();
        finder.showModal();
        input.focus();
    }

    $("#finderOpen").addEventListener("click", openFinder);
    input.addEventListener("input", filter);
    input.addEventListener("keydown", (e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!found.length) return;
            at = (at + (e.key === "ArrowDown" ? 1 : found.length - 1)) % found.length;
            mark();
        } else if (e.key === "Enter") {
            e.preventDefault();
            choose(at);
        }
    });
    finder.addEventListener("click", (e) => {
        if (e.target === finder) finder.close();
    });
    document.addEventListener("keydown", (e) => {
        const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && document.activeElement.type !== "range";
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
            e.preventDefault();
            if (finder.open) finder.close();
            else openFinder();
        } else if (e.key === "/" && !typing && !finder.open) {
            e.preventDefault();
            openFinder();
        }
    });

    window.__siteReady = true;
})();
