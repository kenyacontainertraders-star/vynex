/* VYNEX/public/bg-scene.js — High-impact modern studio canvas:
   Vivid flowing aurora silk curtains, traveling light pulses along constellation paths,
   interactive cursor gravity/halo, perspective grids & orbital light rings.
   Respects prefers-reduced-motion and pauses when hidden. */
(function () {
  "use strict";
  var script = document.currentScript;
  var admin = script && script.dataset.mode === "admin";
  var scene = (script && script.dataset.scene) || "glass";
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var canvas = document.createElement("canvas");
  canvas.id = "vynex-bg";
  canvas.setAttribute("aria-hidden", "true");
  document.body.insertBefore(canvas, document.body.firstChild);
  var ctx = canvas.getContext("2d");
  if (!ctx) return;

  var BLUE = [59, 130, 246], INDIGO = [106, 92, 240], CYAN = [34, 211, 238],
      YELLOW = [255, 205, 0], ORANGE = [255, 138, 0], VIOLET = [168, 85, 247];
  var rgba = function (c, a) { return "rgba(" + (c[0] | 0) + "," + (c[1] | 0) + "," + (c[2] | 0) + "," + a.toFixed(3) + ")"; };
  var mix = function (a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
  var rnd = function (a, b) { return a + Math.random() * (b - a); };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };

  var W = 0, H = 0, dpr = 1;
  var stars = [], ribbons = [], orbits = [], nodes = [], trails = [], beams = [], pulses = [];
  var mouse = { x: 0.5, y: 0.35, tx: 0.5, ty: 0.35, active: false };
  var scrollY = window.pageYOffset || 0, running = false, last = 0, pulseTimer = 0;

  function makeTrail(first) {
    var cols = [CYAN, BLUE, YELLOW, INDIGO, ORANGE];
    return {
      y0: rnd(0.14, 0.86), amp: rnd(0.05, 0.14), freq: rnd(0.7, 1.5), ph: rnd(0, 6.28),
      slope: rnd(-0.35, 0.35), t: first ? rnd(-0.2, 1.1) : rnd(-0.45, -0.05),
      speed: rnd(0.09, 0.2), len: rnd(0.24, 0.48), w: rnd(1.5, 3.2),
      c: cols[(Math.random() * cols.length) | 0], par: rnd(0.3, 0.9)
    };
  }

  function build() {
    var small = W < 700;
    stars = []; ribbons = []; orbits = []; nodes = []; trails = []; beams = []; pulses = [];

    // Vivid layered aurora curtains
    ribbons = [
      { y: 0.20, amp: 0.095, freq: 1.35, sp: 0.34, ph: 0.0, c1: BLUE, c2: CYAN, a: 0.24, h: 0.36 },
      { y: 0.46, amp: 0.085, freq: 1.05, sp: -0.26, ph: 2.2, c1: INDIGO, c2: VIOLET, a: 0.20, h: 0.38 },
      { y: 0.72, amp: 0.075, freq: 1.55, sp: 0.24, ph: 4.1, c1: ORANGE, c2: YELLOW, a: 0.15, h: 0.34 }
    ];

    var nStars = admin ? (small ? 24 : 42) : (small ? 38 : 82);
    var starCols = [CYAN, BLUE, YELLOW, INDIGO, [255, 255, 255]];
    for (var i = 0; i < nStars; i++) {
      stars.push({
        x: Math.random() * W, y: Math.random() * H,
        vx: rnd(-9, 9), vy: rnd(-11, -3),
        r: rnd(0.9, 2.3), tw: rnd(0, 6.28), sp: rnd(1.4, 3.2),
        c: starCols[i % starCols.length], par: rnd(0.25, 0.95)
      });
    }

    if (scene === "glass") {
      var nOrb = admin ? 2 : (small ? 3 : 5);
      var oCols = [CYAN, BLUE, YELLOW, VIOLET, INDIGO];
      for (var o = 0; o < nOrb; o++) {
        orbits.push({
          cx: rnd(0.16, 0.86), cy: rnd(0.18, 0.82),
          rx: rnd(0.18, 0.36), ry: rnd(0.06, 0.15),
          rot: rnd(-0.65, 0.65), vr: rnd(-0.12, 0.12),
          ph: rnd(0, 6.28), c: oCols[o % oCols.length], par: rnd(0.4, 1.0)
        });
      }
    }

    if (scene === "network") {
      var nn = admin ? 36 : (small ? 42 : 76);
      for (var k = 0; k < nn; k++) {
        var cc = k % 7 === 0 ? YELLOW : (k % 5 === 0 ? ORANGE : (k % 2 === 0 ? CYAN : BLUE));
        nodes.push({ x: rnd(-1, 1), y: rnd(-0.75, 0.75), z: rnd(-1, 1), ph: rnd(0, 6.28), c: cc, hub: k % 12 === 0 });
      }
    }

    if (scene === "grid") {
      for (var b = 0; b < (small ? 28 : 58); b++) {
        beams.push({ x: Math.random() * W, y: rnd(0.42, 1.0) * H, v: rnd(22, 60), len: rnd(22, 54), r: rnd(1.1, 2.4), c: b % 3 === 0 ? YELLOW : CYAN, ph: rnd(0, 6.28) });
      }
    }

    if (scene === "trails") {
      var nt = admin ? 6 : (small ? 8 : 14);
      for (var t = 0; t < nt; t++) trails.push(makeTrail(true));
    }
  }

  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, W < 700 ? 1.5 : 2);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.width = W + "px"; canvas.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    build();
    if (reduced) frame(0, true);
  }

  // ---------- 1. Flowing Aurora Ribbons ----------
  function drawAuroras(t, aMul) {
    var mx = (mouse.x - 0.5), my = (mouse.y - 0.5);
    for (var i = 0; i < ribbons.length; i++) {
      var rb = ribbons[i];
      var baseY = rb.y * H - my * 36 - (scrollY * 0.05) % (H * 0.35);
      var bandH = rb.h * H;
      var grad = ctx.createLinearGradient(0, baseY - bandH * 0.5, W, baseY + bandH * 0.8);
      grad.addColorStop(0, rgba(rb.c1, 0));
      grad.addColorStop(0.26, rgba(rb.c1, rb.a * aMul));
      grad.addColorStop(0.68, rgba(rb.c2, rb.a * 0.92 * aMul));
      grad.addColorStop(1, rgba(rb.c2, 0));

      ctx.beginPath();
      var step = W < 700 ? 30 : 18;
      for (var x = -step; x <= W + step; x += step) {
        var nx = x / W;
        var wave = Math.sin(nx * rb.freq * 6.283 + t * rb.sp + rb.ph) * (rb.amp * H)
                 + Math.cos(nx * 3.1 - t * rb.sp * 0.75 + rb.ph) * (rb.amp * H * 0.4);
        var y = baseY + wave - mx * 22 * (nx - 0.5);
        if (x === -step) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.lineTo(W + step, baseY + bandH);
      ctx.lineTo(-step, baseY + bandH);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      // luminous silk crest
      ctx.beginPath();
      for (x = -step; x <= W + step; x += step) {
        nx = x / W;
        wave = Math.sin(nx * rb.freq * 6.283 + t * rb.sp + rb.ph) * (rb.amp * H)
             + Math.cos(nx * 3.1 - t * rb.sp * 0.75 + rb.ph) * (rb.amp * H * 0.4);
        y = baseY + wave - mx * 22 * (nx - 0.5);
        if (x === -step) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = rgba(mix(rb.c1, rb.c2, 0.5), rb.a * 1.65 * aMul);
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }
  }

  // ---------- 2. Interactive Starlight + Traveling Energy Pulses ----------
  function drawStars(t, dt, aMul) {
    var mx = mouse.x * W, my = mouse.y * H;
    var linkDist = W < 700 ? 105 : 145;
    var mouseDist = W < 700 ? 140 : 220;

    if (mouse.active && !admin) {
      var mg = ctx.createRadialGradient(mx, my, 0, mx, my, mouseDist * 1.25);
      mg.addColorStop(0, rgba(CYAN, 0.13 * aMul));
      mg.addColorStop(0.45, rgba(BLUE, 0.06 * aMul));
      mg.addColorStop(1, rgba(BLUE, 0));
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(mx, my, mouseDist * 1.25, 0, 6.2832);
      ctx.fill();
    }

    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      s.x += s.vx * dt; s.y += s.vy * dt;
      if (s.x < -12) s.x = W + 12; else if (s.x > W + 12) s.x = -12;
      if (s.y < -12) s.y = H + 12; else if (s.y > H + 12) s.y = -12;
    }

    var links = [];
    ctx.lineWidth = 0.85;
    for (i = 0; i < stars.length; i++) {
      var a = stars[i];
      var ay = (((a.y - scrollY * 0.06 * a.par) % H) + H) % H;
      if (mouse.active && !admin) {
        var mdx = a.x - mx, mdy = ay - my, mdd = Math.hypot(mdx, mdy);
        if (mdd < mouseDist) {
          ctx.strokeStyle = rgba(CYAN, (1 - mdd / mouseDist) * 0.44 * aMul);
          ctx.beginPath(); ctx.moveTo(a.x, ay); ctx.lineTo(mx, my); ctx.stroke();
        }
      }
      for (var j = i + 1; j < stars.length; j++) {
        var b = stars[j];
        var by = (((b.y - scrollY * 0.06 * b.par) % H) + H) % H;
        var dx = a.x - b.x, dy = ay - by, dd = dx * dx + dy * dy;
        if (dd < linkDist * linkDist) {
          var k = 1 - Math.sqrt(dd) / linkDist;
          ctx.strokeStyle = rgba(mix(a.c, b.c, 0.5), k * 0.22 * aMul);
          ctx.beginPath(); ctx.moveTo(a.x, ay); ctx.lineTo(b.x, by); ctx.stroke();
          if (links.length < 120) links.push([a.x, ay, b.x, by, a.c]);
        }
      }
      var tw = 0.5 + 0.5 * Math.sin(t * s.sp + a.tw);
      ctx.beginPath();
      ctx.arc(a.x, ay, a.r * (0.9 + tw * 0.4), 0, 6.2832);
      ctx.fillStyle = rgba(a.c, (0.42 + 0.55 * tw) * aMul);
      ctx.fill();
    }

    // Spawn luminous data pulses gliding along links
    pulseTimer -= dt;
    if (pulseTimer <= 0 && links.length && pulses.length < 10 && !admin) {
      var lk = links[(Math.random() * links.length) | 0];
      pulses.push({ x1: lk[0], y1: lk[1], x2: lk[2], y2: lk[3], c: lk[4], p: 0, sp: rnd(0.85, 1.55) });
      pulseTimer = rnd(0.18, 0.45);
    }
    for (i = pulses.length - 1; i >= 0; i--) {
      var u = pulses[i]; u.p += dt * u.sp;
      if (u.p >= 1) { pulses.splice(i, 1); continue; }
      var px = u.x1 + (u.x2 - u.x1) * u.p, py = u.y1 + (u.y2 - u.y1) * u.p;
      var pg = ctx.createRadialGradient(px, py, 0, px, py, 8);
      pg.addColorStop(0, rgba([255, 255, 255], 0.95 * aMul));
      pg.addColorStop(0.35, rgba(u.c, 0.65 * aMul));
      pg.addColorStop(1, rgba(u.c, 0));
      ctx.fillStyle = pg;
      ctx.beginPath(); ctx.arc(px, py, 8, 0, 6.2832); ctx.fill();
    }
  }

  // ---------- 3. Scene: glass (Orbital Light Rings + Glowing Beacons) ----------
  function drawOrbits(t, dt, aMul) {
    var mx = (mouse.x - 0.5), my = (mouse.y - 0.5);
    for (var i = 0; i < orbits.length; i++) {
      var o = orbits[i];
      o.rot += o.vr * dt;
      var cx = o.cx * W - mx * 36 * o.par;
      var cy = o.cy * H - my * 28 * o.par - (scrollY * 0.06 * o.par) % (H * 0.4);
      var rx = o.rx * Math.min(W, H * 1.3), ry = o.ry * Math.min(W, H * 1.3);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(o.rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, 6.2832);
      ctx.strokeStyle = rgba(o.c, 0.25 * aMul);
      ctx.lineWidth = 1.15;
      ctx.stroke();

      var ang = t * (0.42 + i * 0.09) + o.ph;
      var bx = Math.cos(ang) * rx, by = Math.sin(ang) * ry;
      var bg = ctx.createRadialGradient(bx, by, 0, bx, by, 16);
      bg.addColorStop(0, rgba([255, 255, 255], 0.95 * aMul));
      bg.addColorStop(0.3, rgba(o.c, 0.65 * aMul));
      bg.addColorStop(1, rgba(o.c, 0));
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.arc(bx, by, 16, 0, 6.2832); ctx.fill();
      ctx.restore();
    }
  }

  // ---------- 4. Scene: network ----------
  function drawNetwork(t, aMul) {
    var ang = t * 0.08 + (mouse.x - 0.5) * 0.85;
    var tilt = -0.14 + (mouse.y - 0.5) * 0.35 + Math.sin(t * 0.09) * 0.12;
    var ca = Math.cos(ang), sa = Math.sin(ang), ct = Math.cos(tilt), st = Math.sin(tilt);
    var R = Math.max(W, H) * 0.48, P = [], i, j, n;
    for (i = 0; i < nodes.length; i++) {
      n = nodes[i];
      var x = n.x + Math.sin(t * 0.32 + n.ph) * 0.04, y = n.y + Math.cos(t * 0.28 + n.ph) * 0.04, z = n.z;
      var x1 = x * ca - z * sa, z1 = x * sa + z * ca, y1 = y * ct - z1 * st, z2 = y * st + z1 * ct;
      var k = 3.2 / (3.2 + z2);
      P.push({ x: W / 2 + x1 * R * k * 0.85, y: H / 2 + y1 * R * k * 0.62, k: k, a: clamp((k - 0.6) / 1.1, 0.16, 1), n: n, x3: x1, y3: y1, z3: z2 });
    }
    ctx.lineWidth = 0.9;
    for (i = 0; i < P.length; i++) {
      for (j = i + 1; j < P.length; j++) {
        var dx = P[i].x3 - P[j].x3, dy = P[i].y3 - P[j].y3, dz = P[i].z3 - P[j].z3, dd = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dd < 0.62) {
          ctx.strokeStyle = rgba(mix(P[i].n.c, P[j].n.c, 0.5), (1 - dd / 0.62) * 0.38 * Math.min(P[i].a, P[j].a) * aMul);
          ctx.beginPath(); ctx.moveTo(P[i].x, P[i].y); ctx.lineTo(P[j].x, P[j].y); ctx.stroke();
        }
      }
    }
    for (i = 0; i < P.length; i++) {
      var p = P[i], r = (p.n.hub ? 3.3 : 1.5) * p.k * 1.4;
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 3.2, 0, 6.2832); ctx.fillStyle = rgba(p.n.c, 0.12 * p.a * aMul); ctx.fill();
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fillStyle = rgba(mix(p.n.c, [255, 255, 255], 0.4), 0.9 * p.a * aMul); ctx.fill();
      if (p.n.hub) {
        var pr = ((t * 32 + p.n.ph * 20) % 46);
        ctx.beginPath(); ctx.arc(p.x, p.y, 4 + pr, 0, 6.2832);
        ctx.strokeStyle = rgba(p.n.c, (1 - pr / 46) * 0.4 * p.a * aMul); ctx.lineWidth = 1.15; ctx.stroke(); ctx.lineWidth = 0.9;
      }
    }
  }

  // ---------- 5. Scene: grid ----------
  function drawGrid(t, dt, aMul) {
    var hy = H * 0.52 - (mouse.y - 0.5) * 26, vx = W / 2 - (mouse.x - 0.5) * 75;
    var N = 16, flow = t * 0.5, k = Math.floor(flow), phase = flow - k, i;
    var glow = ctx.createLinearGradient(0, hy - H * 0.1, 0, hy + H * 0.1);
    glow.addColorStop(0, rgba(CYAN, 0)); glow.addColorStop(0.5, rgba(CYAN, 0.22 * aMul)); glow.addColorStop(1, rgba(CYAN, 0));
    ctx.fillStyle = glow; ctx.fillRect(0, hy - H * 0.1, W, H * 0.2);

    var span = H - hy;
    for (i = 0; i < N; i++) {
      var u = (i + phase) / N, y = hy + span * Math.pow(u, 2.2);
      var gold = (((i - k) % 5) + 5) % 5 === 0, col = gold ? YELLOW : BLUE;
      ctx.strokeStyle = rgba(col, (gold ? 0.36 : 0.26) * u * aMul); ctx.lineWidth = 0.85 + u * 0.85;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    for (var kx = -14; kx <= 14; kx++) {
      var xb = vx + kx * W * 0.12, yb = H;
      var g = ctx.createLinearGradient(vx, hy, xb, yb);
      g.addColorStop(0, rgba(CYAN, 0)); g.addColorStop(1, rgba(kx % 4 === 0 ? YELLOW : BLUE, 0.28 * aMul));
      ctx.strokeStyle = g; ctx.lineWidth = 0.9;
      ctx.beginPath(); ctx.moveTo(vx, hy); ctx.lineTo(xb, yb); ctx.stroke();
    }
    for (i = 0; i < beams.length; i++) {
      var b = beams[i]; b.y -= b.v * dt;
      if (b.y < hy - 40) { b.y = H + 20; b.x = Math.random() * W; }
      var ba = clamp((b.y - (hy - 40)) / (H * 0.4), 0, 1) * aMul;
      var bg = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.len);
      bg.addColorStop(0, rgba(b.c, 0.85 * ba)); bg.addColorStop(1, rgba(b.c, 0));
      ctx.strokeStyle = bg; ctx.lineWidth = b.r;
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x, b.y + b.len); ctx.stroke();
    }
  }

  // ---------- 6. Scene: waves ----------
  function drawWaves(t, aMul) {
    var rows = admin ? 8 : 13, step = W < 700 ? 22 : 14, base = H * 0.42 + (mouse.y - 0.5) * 16, r, x;
    var grad = ctx.createLinearGradient(0, 0, W, 0);
    grad.addColorStop(0, rgba(BLUE, 1)); grad.addColorStop(0.5, rgba(CYAN, 1)); grad.addColorStop(1, rgba(YELLOW, 1));
    for (r = 0; r < rows; r++) {
      var f = r / (rows - 1), y0 = base + H * 0.58 * Math.pow(f, 1.5), amp = 10 + 56 * f;
      ctx.beginPath();
      for (x = -step; x <= W + step; x += step) {
        var y = y0 + amp * (Math.sin(x * 0.004 + t * 0.6 + r * 0.45 + (mouse.x - 0.5) * 1.1) + 0.45 * Math.sin(x * 0.01 - t * 0.85 + r * 0.7)) * 0.6;
        if (x === -step) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.lineTo(W + step, H + 4); ctx.lineTo(-step, H + 4); ctx.closePath();
      ctx.fillStyle = "rgba(3,5,14," + (0.48 + 0.36 * f).toFixed(2) + ")"; ctx.fill();
      ctx.globalAlpha = (0.18 + 0.55 * f) * aMul; ctx.lineWidth = 0.9 + f * 1.2; ctx.strokeStyle = grad; ctx.stroke(); ctx.globalAlpha = 1;
    }
  }

  // ---------- 7. Scene: trails ----------
  function drawTrails(dt, aMul) {
    ctx.globalCompositeOperation = "lighter";
    var M = 32, mx = (mouse.x - 0.5), my = (mouse.y - 0.5);
    for (var i = 0; i < trails.length; i++) {
      var tr = trails[i]; tr.t += tr.speed * dt;
      if (tr.t - tr.len > 1.05) { trails[i] = tr = makeTrail(false); }
      var pos = function (tt) {
        return [(-0.2 + tt * 1.4) * W - mx * 30 * tr.par,
                (tr.y0 + Math.sin(tt * tr.freq * 6.283 + tr.ph) * tr.amp + (tt - 0.5) * tr.slope) * H - my * 30 * tr.par - scrollY * 0.04 * tr.par];
      };
      var prev = pos(tr.t);
      for (var s = 1; s <= M; s++) {
        var cur = pos(tr.t - tr.len * s / M), f = 1 - s / M;
        ctx.strokeStyle = rgba(tr.c, Math.pow(f, 1.3) * 0.85 * aMul);
        ctx.lineWidth = tr.w * (0.3 + 0.7 * f); ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(prev[0], prev[1]); ctx.lineTo(cur[0], cur[1]); ctx.stroke();
        prev = cur;
      }
      var h = pos(tr.t);
      ctx.beginPath(); ctx.arc(h[0], h[1], tr.w * 3.2, 0, 6.2832); ctx.fillStyle = rgba(tr.c, 0.16 * aMul); ctx.fill();
      ctx.beginPath(); ctx.arc(h[0], h[1], tr.w * 1.1, 0, 6.2832); ctx.fillStyle = rgba(mix(tr.c, [255, 255, 255], 0.65), 0.9 * aMul); ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
  }

  function frame(ts, still) {
    var dt = still ? 0 : Math.min((ts - last) / 1000 || 0.016, 0.05) * 0.8;
    last = ts;
    var t = ts * 0.001;
    mouse.x += (mouse.tx - mouse.x) * 0.07;
    mouse.y += (mouse.ty - mouse.y) * 0.07;
    var aMul = admin ? 0.45 : 0.92;

    ctx.clearRect(0, 0, W, H);
    drawAuroras(t, aMul);
    drawStars(t, dt, aMul);

    if (scene === "network") drawNetwork(t, aMul);
    else if (scene === "grid") drawGrid(t, dt, aMul);
    else if (scene === "waves") drawWaves(t, aMul);
    else if (scene === "trails") drawTrails(dt, aMul);
    else drawOrbits(t, dt, aMul);
  }

  function loop(ts) { if (!running) return; frame(ts); requestAnimationFrame(loop); }
  function start() { if (running || reduced) return; running = true; last = performance.now(); requestAnimationFrame(loop); }
  function stop() { running = false; }

  window.addEventListener("resize", resize);
  window.addEventListener("scroll", function () { scrollY = window.pageYOffset || 0; }, { passive: true });
  window.addEventListener("mousemove", function (e) { mouse.active = true; mouse.tx = e.clientX / W; mouse.ty = e.clientY / H; }, { passive: true });
  document.addEventListener("visibilitychange", function () { document.hidden ? stop() : start(); });

  resize();
  if (reduced) frame(0, true); else start();
})();
