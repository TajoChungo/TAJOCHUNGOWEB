/* Fondo de la página: bajo el agua, como la bajada al mar de la web vieja.
   Cuanto más bajas por la página, más hondo y más oscuro; rayos de luz arriba y burbujas que suben.
   Todo en una capa fija detrás del contenido. Las burbujas son las mismas de portada.js. */
(function () {
  var mar = document.getElementById("mar"), canvas = document.getElementById("mar-fx");
  if (!mar || !canvas) return;
  var ctx = canvas.getContext("2d"), quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var vw = 0, vh = 0, dpr = Math.min(window.devicePixelRatio || 1, 1.5);

  /* Color del agua según la profundidad (0 = cerca de la superficie, 1 = lo más hondo) */
  var C_TOP = [[96, 196, 182], [6, 20, 23]], C_MID = [[28, 112, 106], [4, 12, 14]], C_BOT = [[10, 44, 46], [3, 7, 8]];
  function mix(a, b, t) { return Math.round(a + (b - a) * t); }
  function col(c, t) { return "rgb(" + mix(c[0][0], c[1][0], t) + "," + mix(c[0][1], c[1][1], t) + "," + mix(c[0][2], c[1][2], t) + ")"; }
  var hondo = -1;
  function profundidad() {
    var max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    var d = Math.min(1, Math.max(0, scrollY / max));
    d = .34 + d * .66; // arriba ya estamos hundidos: no deslumbra y el texto se lee
    if (Math.abs(d - hondo) < .004) return;
    hondo = d;
    mar.style.setProperty("--top", col(C_TOP, d));
    mar.style.setProperty("--mid", col(C_MID, d));
    mar.style.setProperty("--bot", col(C_BOT, d));
    mar.style.setProperty("--luz", (1 - d).toFixed(3));
  }

  /* Burbujas: casi transparentes por dentro, borde fino que brilla y reflejo de la luz de arriba */
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function burbuja(blur) {
    var R = 48, pad = 4 + blur * 3, size = (R + pad) * 2, c = document.createElement("canvas");
    c.width = c.height = size; var g = c.getContext("2d"), o = size / 2;
    if (blur) g.filter = "blur(" + blur + "px)";
    var body = g.createRadialGradient(o, o, 0, o, o, R);
    body.addColorStop(0, "rgba(60,190,170,0.03)"); body.addColorStop(.72, "rgba(70,205,182,0.06)");
    body.addColorStop(.9, "rgba(95,228,200,0.30)"); body.addColorStop(.975, "rgba(140,246,222,0.62)"); body.addColorStop(1, "rgba(140,246,222,0)");
    g.fillStyle = body; g.beginPath(); g.arc(o, o, R, 0, 6.2832); g.fill();
    var low = g.createRadialGradient(o, o + R * .55, 0, o, o + R * .55, R * .5);
    low.addColorStop(0, "rgba(120,240,214,0.22)"); low.addColorStop(1, "rgba(120,240,214,0)");
    g.fillStyle = low; g.beginPath(); g.arc(o, o, R * .96, 0, 6.2832); g.fill();
    g.save(); g.translate(o - R * .38, o - R * .4); g.rotate(-0.7); g.scale(1, .55);
    var hi = g.createRadialGradient(0, 0, 0, 0, 0, R * .26);
    hi.addColorStop(0, "rgba(200,255,240,0.75)"); hi.addColorStop(.5, "rgba(160,250,228,0.38)"); hi.addColorStop(1, "rgba(160,250,228,0)");
    g.fillStyle = hi; g.beginPath(); g.arc(0, 0, R * .26, 0, 6.2832); g.fill(); g.restore();
    g.fillStyle = "rgba(170,250,230,0.25)"; g.beginPath(); g.arc(o + R * .36, o + R * .38, R * .07, 0, 6.2832); g.fill();
    return { img: c, k: size / (R * 2) };
  }
  var SPR = [burbuja(0), burbuja(3), burbuja(9)];
  var burbujas = [], hilos = [];
  // capa: 0 lejos (pequeña y borrosa) · 1 enfocada · 2 muy cerca (grande y desenfocada)
  function nace(x, y, fina) {
    var l = fina ? 1 : (Math.random() < .35 ? 0 : Math.random() < .92 ? 1 : 2);
    var r = fina ? rnd(.8, 2.2) : .8 + Math.pow(Math.random(), 2.6) * 7;
    if (l === 0) r *= .55; if (l === 2) r = rnd(7, 14);
    burbujas.push({ x: x, y: y, r: r, l: l, ph: rnd(0, 6.28), f: rnd(3, 6.5), amp: r > 2.5 ? r * rnd(.4, .8) : rnd(.6, 2),
      vy: (30 + r * 12) * (l === 0 ? .6 : l === 2 ? 1.4 : 1) * rnd(.85, 1.15), a: l === 0 ? .35 : l === 2 ? .35 : rnd(.55, .85) });
  }

  function medir() {
    vw = innerWidth; vh = innerHeight;
    canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr);
    hilos = [{ x: vw * rnd(.06, .2), t: 0 }, { x: vw * rnd(.8, .94), t: 0 }];
    profundidad();
  }
  addEventListener("resize", medir);
  addEventListener("scroll", profundidad, { passive: true });
  medir();
  if (quieto) return;

  // al entrar ya hay burbujas repartidas por la pantalla
  for (var i = 0; i < 70; i++) nace(Math.random() * vw, Math.random() * vh, false);

  var t0 = performance.now(), cuenta = 0, ultY = scrollY;
  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden) { t0 = now; return; }
    var dt = Math.min(50, now - t0) / 1000; t0 = now;
    // al bajar por la página, las burbujas suben más deprisa (vas hacia abajo, ellas hacia arriba)
    var dy = scrollY - ultY; ultY = scrollY;
    var empuje = Math.max(-600, Math.min(600, dy / Math.max(dt, .016)));
    cuenta += dt;
    var max = vw < 700 ? 60 : 120;
    while (cuenta > .22) { cuenta -= .22; if (burbujas.length < max) nace(Math.random() * vw, vh + 20, false); }
    for (var h = 0; h < hilos.length; h++) {
      var st = hilos[h]; st.t -= dt; st.x += Math.sin(now / 3000 + h) * 6 * dt;
      if (st.t <= 0) { st.t = rnd(.12, .3); if (burbujas.length < max + 20) nace(st.x + rnd(-3, 3), vh + 8, true); }
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);
    var luz = .65 + .35 * (1 - hondo);
    for (var j = burbujas.length - 1; j >= 0; j--) {
      var b = burbujas[j];
      b.ph += b.f * dt;
      b.y -= (b.vy + empuje * .35 * (b.l === 0 ? .5 : b.l === 2 ? 1.4 : 1)) * dt;
      if (b.y < -b.r * 3 || b.y > vh + 200) { burbujas.splice(j, 1); continue; }
      var spr = SPR[b.l === 0 ? 1 : b.l === 2 ? 2 : 0];
      var sq = b.r > 3 ? .09 * Math.sin(b.ph * 2) : 0, w = b.r * 2 * spr.k, x = b.x + Math.sin(b.ph) * b.amp;
      ctx.globalAlpha = b.a * luz;
      ctx.drawImage(spr.img, x - w * (1 + sq) / 2, b.y - w * (1 - sq) / 2, w * (1 + sq), w * (1 - sq));
    }
    ctx.globalAlpha = 1;
  }
  requestAnimationFrame(frame);
})();
