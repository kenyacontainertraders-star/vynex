/* VYNEX/public/animations.js — Modern, expressive GSAP choreography:
   - Hero masked typography reveal + scroll-scrubbed depth parallax
   - 3D perspective card wave entrances & clip-path heading wipes
   - Live SVG icon stroke draw-in on scroll
   - Smooth count-up stats, scroll progress bar, and page cross-fades
   Skipped entirely if GSAP fails to load or the visitor prefers reduced motion. */
(function () {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!window.gsap || reduce) return;

  const phone = window.matchMedia("(max-width: 820px), (hover: none)").matches;
  const SLOW = phone ? 0.58 : 0.68;
  const d = (s) => s * SLOW;
  const gsap = window.gsap;
  if (window.ScrollTrigger) gsap.registerPlugin(window.ScrollTrigger);
  document.documentElement.classList.add("js-anim");

  function hero() {
    const lines = document.querySelectorAll(".hero h1 .line > span");
    if (!lines.length) return;
    const tl = gsap.timeline({ defaults: { ease: "expo.out" } });
    tl.from(".hero-status", { y: 12, opacity: 0, duration: d(.65), clearProps: "transform" })
      .from(".hero .eyebrow", { y: 12, opacity: 0, filter: "blur(4px)", duration: d(.7), clearProps: "transform,filter" }, "-=.45")
      .from(lines, { yPercent: 108, opacity: 0, duration: d(1.05), stagger: d(.13), ease: "expo.out", clearProps: "transform" }, "-=.48")
      .from(".hero-lead", { y: 18, opacity: 0, filter: "blur(3px)", duration: d(.85), clearProps: "transform,filter" }, "-=.65")
      .from(".hero-badges span", { y: 12, opacity: 0, scale: .94, duration: d(.65), stagger: d(.07), clearProps: "transform" }, "-=.6")
      .from(".hero-actions .btn", { y: 14, opacity: 0, scale: .96, duration: d(.75), stagger: d(.1), clearProps: "transform" }, "-=.55")
      .from(".hero-meta span", { y: 10, opacity: 0, duration: d(.6), stagger: d(.06), clearProps: "transform" }, "-=.5")
      .from(".devices", { y: 28, opacity: 0, scale: .96, duration: d(1.15), ease: "expo.out", clearProps: "transform" }, 0.12)
      .from(".hero-float", { y: 18, opacity: 0, scale: .9, duration: d(.85), stagger: d(.13), ease: "expo.out", clearProps: "transform" }, "-=.55");

    const hv = document.querySelector(".hero");
    if (hv && !phone) {
      hv.addEventListener("pointermove", (e) => {
        const x = (e.clientX / innerWidth - .5), y = (e.clientY / innerHeight - .5);
        gsap.to(".orb-1", { x: x * 32, y: y * 24, duration: 2.2, ease: "sine.out", overwrite: "auto" });
        gsap.to(".orb-2", { x: x * -38, y: y * -24, duration: 2.2, ease: "sine.out", overwrite: "auto" });
        gsap.to(".devices", { rotationY: x * 3, rotationX: y * -3, transformPerspective: 1150, duration: 1.8, ease: "sine.out", overwrite: "auto" });
      });

      if (window.ScrollTrigger) {
        gsap.to(".hero-visual", {
          y: -36, ease: "none",
          scrollTrigger: { id: "vx", trigger: hv, start: "top top", end: "bottom top", scrub: 1.1 }
        });
      }
    }
  }

  function scrollAnims() {
    if (!window.ScrollTrigger) { document.documentElement.classList.remove("js-anim"); return; }
    ScrollTrigger.getAll().forEach((t) => { if (t.vars && t.vars.id === "vx") t.kill(); });

    gsap.utils.toArray("[data-reveal]").forEach((el) => {
      if (el.dataset.done) return; el.dataset.done = 1;
      gsap.fromTo(el,
        { y: 34, clipPath: "inset(0 0 14% 0)", opacity: 0 },
        { y: 0, clipPath: "inset(0 0 0% 0)", opacity: 1, duration: d(1.1), ease: "expo.out", clearProps: "transform,clipPath",
          scrollTrigger: { id: "vx", trigger: el, start: "top 88%", once: true } }
      );
    });

    gsap.utils.toArray("[data-stagger]").forEach((wrap) => {
      if (wrap.dataset.done && wrap._kid === wrap.firstElementChild) return;
      wrap.dataset.done = 1; wrap._kid = wrap.firstElementChild;
      gsap.fromTo(wrap.children,
        { y: 42, rotationX: phone ? 0 : 9, scale: .94, opacity: 0, transformPerspective: 900 },
        { y: 0, rotationX: 0, scale: 1, opacity: 1, duration: d(1.05), stagger: d(.1), ease: "expo.out", clearProps: "transform",
          scrollTrigger: { id: "vx", trigger: wrap, start: "top 88%", once: true } }
      );
    });

    // Live SVG icon stroke draw-in
    gsap.utils.toArray(".card .icon svg, .stat-ico svg, .svc-ico svg").forEach((svg) => {
      if (svg.dataset.drawn) return; svg.dataset.drawn = 1;
      const shapes = svg.querySelectorAll("path, circle, rect, line, polyline");
      const prep = [];
      shapes.forEach((sh) => {
        try {
          const len = sh.getTotalLength();
          if (len > 2 && len < 400) {
            sh.style.strokeDasharray = len;
            sh.style.strokeDashoffset = len;
            prep.push(sh);
          }
        } catch (_) {}
      });
      if (!prep.length) return;
      gsap.to(prep, {
        strokeDashoffset: 0, duration: d(1.15), stagger: .05, ease: "power2.out", clearProps: "strokeDasharray,strokeDashoffset",
        scrollTrigger: { id: "vx", trigger: svg, start: "top 90%", once: true }
      });
    });

    gsap.utils.toArray(".sec-gfx").forEach((el) => {
      if (el.dataset.gfxAnim) return; el.dataset.gfxAnim = 1;
      gsap.fromTo(el, { scale: .84, opacity: 0, y: 18 }, { scale: 1, opacity: 1, y: 0, duration: d(1.05), ease: "expo.out", clearProps: "transform",
        scrollTrigger: { id: "vx", trigger: el, start: "top 90%", once: true } });
    });

    gsap.utils.toArray("[data-img-reveal]").forEach((el) => {
      if (el.dataset.done) return; el.dataset.done = 1;
      gsap.fromTo(el, { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: d(1.6), ease: "power3.inOut",
        scrollTrigger: { id: "vx", trigger: el, start: "top 88%", once: true } });
    });

    gsap.utils.toArray("[data-parallax]").forEach((el) => {
      if (el.dataset.px) return; el.dataset.px = 1;
      const amt = parseFloat(el.dataset.parallax) || 40;
      gsap.to(el, { y: -amt, ease: "none", scrollTrigger: { id: "vx", trigger: el, start: "top bottom", end: "bottom top", scrub: 1.5 } });
    });

    gsap.utils.toArray("[data-count]").forEach((el) => {
      if (el.dataset.done) return; el.dataset.done = 1;
      const end = parseFloat(el.dataset.count) || 0, o = { v: 0 };
      ScrollTrigger.create({ id: "vx", trigger: el, start: "top 90%", once: true, onEnter: () => {
        el.textContent = "0";
        gsap.to(o, { v: end, duration: d(2.0), ease: "power2.out", onUpdate: () => (el.textContent = Math.round(o.v)), onComplete: () => (el.textContent = end) });
      } });
    });
  }

  function progress() {
    const bar = document.createElement("div"); bar.className = "scroll-progress"; bar.setAttribute("aria-hidden", "true");
    document.body.appendChild(bar);
    const set = gsap.quickSetter(bar, "scaleX");
    const upd = () => { const h = document.documentElement.scrollHeight - innerHeight; set(h > 0 ? Math.min(1, scrollY / h) : 0); };
    addEventListener("scroll", upd, { passive: true }); addEventListener("resize", upd); upd();
  }

  function transitions() {
    gsap.fromTo("body", { opacity: 0 }, { opacity: 1, duration: .45, ease: "power1.out", clearProps: "opacity" });
    document.addEventListener("click", (e) => {
      const a = e.target.closest("a[href]");
      if (!a || a.target === "_blank" || e.metaKey || e.ctrlKey || e.shiftKey) return;
      if (/^(tel:|mailto:)/i.test(a.getAttribute("href"))) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname === location.pathname || a.hasAttribute("download")) return;
      e.preventDefault();
      let gone = false; const go = () => { if (!gone) { gone = true; location.href = a.href; } };
      gsap.to("body", { opacity: 0, duration: .18, ease: "power1.in", onComplete: go });
      setTimeout(go, 550);
    });
    window.addEventListener("pageshow", () => gsap.set("body", { opacity: 1 }));
  }

  window.vynexAnimate = { refresh: () => { scrollAnims(); if (window.ScrollTrigger) ScrollTrigger.refresh(); } };

  transitions();
  const safe = (fn) => { try { fn(); } catch (e) { console.warn("[vynex] animation step failed:", e); } };
  let started = false;
  const boot = () => {
    if (started) return; started = true;
    safe(hero); safe(scrollAnims); safe(progress);
    if (window.ScrollTrigger) addEventListener("load", () => ScrollTrigger.refresh());
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
  addEventListener("load", boot);
  window.addEventListener("load", () => {
    const rescue = () => {
      document.querySelectorAll("[data-reveal], [data-stagger] > *").forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.top < innerHeight + 180 && parseFloat(getComputedStyle(el).opacity) < 0.05) {
          gsap.to(el, { opacity: 1, y: 0, rotationX: 0, scale: 1, clipPath: "inset(0 0 0% 0)", duration: .35, overwrite: "auto" });
        }
      });
    };
    let n = 0; const iv = setInterval(() => { rescue(); if (++n > 20) clearInterval(iv); }, 500);
    let t; addEventListener("scroll", () => { clearTimeout(t); t = setTimeout(rescue, 140); }, { passive: true });
  });
  setTimeout(() => { if (!window.ScrollTrigger) document.documentElement.classList.remove("js-anim"); }, 4000);
})();
