/* VYNEX/public/refresh.js — small interaction layer (no libraries).
   • Spotlight: a soft light follows the cursor inside cards (sets --mx / --my, used by refresh.css and style.css).
   • Tilt: cards lean slightly toward the cursor (desktop mouse only).
   • Magnetic buttons: the main buttons are gently pulled toward the cursor.
   Skipped for phones/touch screens and for visitors who prefer reduced motion. Safe to delete together with refresh.css. */
(function () {
  "use strict";
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  if (reduce || !fine) return;

  var CARD = ".card, .stat-big, .cmd, .step, .inc, .svc";
  var raf = 0, last = null;

  function apply() {
    raf = 0;
    if (!last) return;
    var el = last.el, e = last.e, r = el.getBoundingClientRect();
    var x = e.clientX - r.left, y = e.clientY - r.top;
    el.style.setProperty("--mx", x + "px");
    el.style.setProperty("--my", y + "px");
    if (el.matches(".card, .stat-big, .step, .cmd") && r.width < 520) {
      var rx = ((y / r.height) - .5) * -6, ry = ((x / r.width) - .5) * 6;      // max 3 degrees each way
      el.style.transform = "perspective(900px) rotateX(" + rx.toFixed(2) + "deg) rotateY(" + ry.toFixed(2) + "deg) translateY(-6px)";
    }
  }

  document.addEventListener("pointermove", function (e) {
    var el = e.target.closest && e.target.closest(CARD);
    if (!el) return;
    last = { el: el, e: e };
    if (!raf) raf = requestAnimationFrame(apply);
  }, { passive: true });

  document.addEventListener("pointerout", function (e) {
    var el = e.target.closest && e.target.closest(CARD);
    if (!el || (e.relatedTarget && el.contains(e.relatedTarget))) return;
    el.style.transform = "";
  }, { passive: true });

  // magnetic buttons
  var BTN = ".hero-actions .btn, .cta-band .btn, .nav-cta";
  document.addEventListener("pointermove", function (e) {
    var b = e.target.closest && e.target.closest(BTN);
    if (!b) return;
    var r = b.getBoundingClientRect();
    var dx = (e.clientX - (r.left + r.width / 2)) * .18, dy = (e.clientY - (r.top + r.height / 2)) * .28;
    b.style.translate = dx.toFixed(1) + "px " + dy.toFixed(1) + "px";
  }, { passive: true });
  document.addEventListener("pointerout", function (e) {
    var b = e.target.closest && e.target.closest(BTN);
    if (b) b.style.translate = "";
  }, { passive: true });
})();
