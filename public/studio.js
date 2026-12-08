/* VYNEX/public/studio.js — interactive visual enhancements:
   1. Enriches #tech pills with crisp inline SVG badges
   2. Refined desktop 3D perspective tilt on cards/steps/stats
   3. Live animated Services Hero showcase (#servicesStage) illustrating real VYNEX work */
(function () {
  "use strict";
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---- 1. Enrich tech pills with icons ---- */
  var TECH_ICONS = {
    "html5": "code",
    "css3": "palette",
    "javascript": "zap",
    "gsap": "sparkle",
    "supabase": "server",
    "postgresql": "layers",
    "android": "android",
    "ios": "ios",
    "m-pesa": "card",
    "rest apis": "plug",
    "netlify": "globe",
    "cloud hosting": "cloud"
  };

  function enhanceTech() {
    if (!window.VX_ICON) return;
    document.querySelectorAll(".tech-wrap .tech").forEach(function (el) {
      if (el.dataset.enhanced) return;
      el.dataset.enhanced = "1";
      var label = el.textContent.trim();
      var icoName = TECH_ICONS[label.toLowerCase()] || "sparkle";
      var span = document.createElement("span");
      span.className = "tech-dot";
      span.setAttribute("aria-hidden", "true");
      span.innerHTML = window.VX_ICON(icoName);
      el.textContent = "";
      el.appendChild(span);
      el.appendChild(document.createTextNode(label));
    });
  }

  /* ---- 2. Subtle mature 3D card tilt on desktop ---- */
  function initTilt() {
    if (reduce || !window.matchMedia || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    var active = null;
    document.addEventListener("pointermove", function (e) {
      var card = e.target.closest && e.target.closest(".card, .cmd, .stat-big");
      if (card && card.classList.contains("pf-card")) card = null;
      if (active && active !== card) {
        active.style.transform = "";
        active = null;
      }
      if (!card) return;
      active = card;
      var r = card.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var px = (e.clientX - r.left) / r.width - 0.5;
      var py = (e.clientY - r.top) / r.height - 0.5;
      var rx = (-py * 2.2).toFixed(2);
      var ry = (px * 2.2).toFixed(2);
      card.style.transform = "perspective(1100px) rotateX(" + rx + "deg) rotateY(" + ry + "deg) translateY(-4px)";
    }, { passive: true });

    document.addEventListener("pointerout", function (e) {
      if (!active) return;
      if (!e.relatedTarget || !active.contains(e.relatedTarget)) {
        active.style.transform = "";
        active = null;
      }
    });
  }

  /* ---- 3. Live Animated Services Hero Showcase (#servicesStage) ---- */
  function buildServicesStage() {
    var stage = document.getElementById("servicesStage");
    if (!stage || stage.dataset.built) return;
    stage.dataset.built = "1";

    var EVENTS = [
      { tag: "M-Pesa STK Push", title: "KSh 4,850 Paid Instantly", sub: "Online store checkout · Order #2419 confirmed", col: "#34d399" },
      { tag: "Android & iOS App", title: "Driver Dispatched · 6 min", sub: "Live GPS tracking + push alert sent to customer", col: "#3b82f6" },
      { tag: "POS & Inventory", title: "Sale #8912 Synced", sub: "Receipt printed · 3 store branches updated live", col: "#ffcd00" },
      { tag: "School & Property", title: "SMS Receipt Delivered", sub: "Fee & rent statement updated automatically", col: "#a855f7" }
    ];

    stage.innerHTML =
      '<div class="ss-glow"></div>' +
      '<svg class="ss-links" viewBox="0 0 480 440" preserveAspectRatio="none">' +
        '<path class="ss-beam" d="M120 120 C240 120, 260 190, 360 190"/>' +
        '<path class="ss-beam b2" d="M130 220 C220 260, 250 320, 330 340"/>' +
      '</svg>' +
      '<div class="ss-card ss-code">' +
        '<div class="ss-top"><i></i><i></i><i></i><span>vynex-deploy.ts</span><em>● live</em></div>' +
        '<div class="ss-lines">' +
          '<div><span class="k">await</span> <span class="f">vynex</span>.ship({</div>' +
          '<div>  web: <span class="s">"custom-fast"</span>,</div>' +
          '<div>  apps: [<span class="s">"Android"</span>, <span class="s">"iOS"</span>],</div>' +
          '<div>  pay: <span class="s">"M-Pesa STK"</span></div>' +
          '<div>}); <span class="c">// ✓ 0 errors</span></div>' +
        '</div>' +
        '<div class="ss-bar"><span></span></div>' +
      '</div>' +
      '<div class="ss-card ss-metrics">' +
        '<div class="ss-mhead"><span>Performance &amp; SEO</span><b>99 / 100</b></div>' +
        '<svg class="ss-chart" viewBox="0 0 200 68">' +
          '<defs><linearGradient id="ssCg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#22d3ee" stop-opacity=".42"/><stop offset="1" stop-color="#22d3ee" stop-opacity="0"/></linearGradient></defs>' +
          '<path class="ss-area" d="M4 58 C38 56, 62 42, 92 40 S145 20, 196 8 L196 66 L4 66 Z" fill="url(#ssCg)"/>' +
          '<path class="ss-line" d="M4 58 C38 56, 62 42, 92 40 S145 20, 196 8"/>' +
          '<circle class="ss-dot" cx="196" cy="8" r="4"/>' +
        '</svg>' +
        '<div class="ss-pills"><span>✓ SSL Secured</span><span>✓ Mobile-First</span><span>✓ Google Ready</span></div>' +
      '</div>' +
      '<div class="ss-card ss-feed">' +
        '<div class="ss-fhead"><i></i><span>Live Client Workflow</span><em id="ssIdx">1 / 4</em></div>' +
        '<div class="ss-fbody" id="ssFeedBody"></div>' +
      '</div>';

    var body = document.getElementById("ssFeedBody");
    var idxEl = document.getElementById("ssIdx");
    var cur = 0;

    function renderEvent(i) {
      var ev = EVENTS[i];
      if (!body) return;
      body.classList.add("is-swap");
      setTimeout(function () {
        body.innerHTML =
          '<span class="ss-tag" style="--tc:' + ev.col + '">' + ev.tag + '</span>' +
          '<strong>' + ev.title + '</strong>' +
          '<small>' + ev.sub + '</small>';
        if (idxEl) idxEl.textContent = (i + 1) + " / " + EVENTS.length;
        body.classList.remove("is-swap");
      }, reduce ? 0 : 180);
    }

    renderEvent(0);
    if (!reduce) {
      setInterval(function () {
        if (document.hidden) return;
        cur = (cur + 1) % EVENTS.length;
        renderEvent(cur);
      }, 3600);
    }
  }

  /* ---- 4. Ambient Cursor Spotlight ---- */
  function initSpotlight() {
    if (reduce || !window.matchMedia || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    var spot = document.createElement("div");
    spot.className = "vx-spotlight";
    spot.setAttribute("aria-hidden", "true");
    document.body.appendChild(spot);
    var tx = 0, ty = 0, cx = 0, cy = 0, shown = false, raf = 0;
    function tick() {
      cx += (tx - cx) * 0.14;
      cy += (ty - cy) * 0.14;
      spot.style.transform = "translate3d(" + cx.toFixed(1) + "px," + cy.toFixed(1) + "px,0)";
      if (Math.abs(tx - cx) > 0.5 || Math.abs(ty - cy) > 0.5) raf = requestAnimationFrame(tick);
      else raf = 0;
    }
    document.addEventListener("pointermove", function (e) {
      tx = e.clientX; ty = e.clientY;
      if (!shown) { shown = true; cx = tx; cy = ty; spot.classList.add("on"); }
      if (!raf) raf = requestAnimationFrame(tick);
    }, { passive: true });
  }

  function boot() {
    enhanceTech();
    initTilt();
    buildServicesStage();
    initSpotlight();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
  window.addEventListener("load", enhanceTech);
})();
