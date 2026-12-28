/* Two small teaching demonstrations. No libraries.
   1. Frank-Kamenetskii equation u_t = u_xx + lambda e^u on (-1,1), u = 0 at the walls and at t = 0,
      advanced by Strang splitting: exact half reaction, Crank-Nicolson diffusion, exact half reaction.
   2. Euler's polynomial n^2 + n + 41. */
(function () {
  function solve(lam) {
    var N = 80, h = 2 / N, u = new Float64Array(N + 1), t = 0, frames = [{ t: 0, m: 0, u: u.slice() }];
    var c = new Float64Array(N + 1), d = new Float64Array(N + 1), next = 0, i;
    function react(tau) { // exact flow of u' = lambda e^u; false when it blows up inside the step
      for (var i = 1; i < N; i++) { var a = Math.exp(-u[i]) - lam * tau; if (a <= 0) return false; u[i] = -Math.log(a); }
      return true;
    }
    for (var k = 0; k < 400000; k++) {
      var m0 = u[N / 2], dt = Math.min(5e-4, 0.05 * Math.exp(-m0) / lam);
      if (!react(dt / 2)) break;
      var r = dt / (2 * h * h);
      c[0] = 0; d[0] = 0;
      for (i = 1; i < N; i++) {
        var rhs = u[i] + r * (u[i - 1] - 2 * u[i] + u[i + 1]), den = 1 + 2 * r + r * c[i - 1];
        c[i] = -r / den; d[i] = (rhs + r * d[i - 1]) / den;
      }
      for (i = N - 1; i > 0; i--) u[i] = d[i] - c[i] * u[i + 1];
      if (!react(dt / 2)) break;
      t += dt;
      var m = u[N / 2];
      if (t >= next || m - frames[frames.length - 1].m > 0.08) { frames.push({ t: t, m: m, u: u.slice() }); next = t + 0.01; }
      if (m > 12) return { blow: true, T: t + Math.exp(-m) / lam, frames: frames };
      if ((m - m0) / dt < 1e-5) return { blow: false, T: t, frames: frames };
    }
    return { blow: false, T: t, frames: frames };
  }
  window.fkSolve = solve;

  var A = document.getElementById('fk-profile'), B = document.getElementById('fk-max');
  if (A) {
    var slider = document.getElementById('fk-lam'), lab = document.getElementById('fk-val'), out = document.getElementById('fk-out');
    var sol, pos, raf = 0, still = matchMedia('(prefers-reduced-motion: reduce)').matches, YM = 8;
    var css = function (v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim(); };
    function axes(cv, x0, x1, xl, yl, tx) {
      var w = cv.clientWidth, H = cv.clientHeight, q = window.devicePixelRatio || 1, g = cv.getContext('2d');
      cv.width = w * q; cv.height = H * q; g.setTransform(q, 0, 0, q, 0, 0); g.clearRect(0, 0, w, H);
      var L = 34, R = w - 10, T = 10, Bt = H - 34;
      var X = function (x) { return L + (x - x0) / (x1 - x0) * (R - L); }, Y = function (y) { return Bt - y / YM * (Bt - T); };
      g.font = '12px ' + css('--sans'); g.fillStyle = css('--ink-soft'); g.strokeStyle = css('--rule'); g.lineWidth = 1;
      for (var y = 0; y <= YM; y += YM / 4) { g.beginPath(); g.moveTo(L, Y(y)); g.lineTo(R, Y(y)); g.stroke(); g.textAlign = 'right'; g.fillText(y, L - 7, Y(y) + 4); }
      g.textAlign = 'center'; tx.forEach(function (v) { g.fillText(+v.toFixed(2), Math.min(X(v), R - 8), Bt + 15); });
      g.fillText(xl, (L + R) / 2, H - 4);
      g.beginPath(); g.rect(L, 0, R - L + 4, Bt + 2); g.clip();
      return { g: g, X: X, Y: Y };
    }
    function draw() {
      var fr = sol.frames, f = fr[Math.min(Math.floor(pos), fr.length - 1)], col = sol.blow ? css('--hot') : css('--ok'), i;
      var a = axes(A, -1, 1, 'position x', 'u', [-1, -0.5, 0, 0.5, 1]), n = f.u.length - 1;
      a.g.strokeStyle = col; a.g.lineWidth = 2.2; a.g.beginPath();
      for (i = 0; i <= n; i++) a.g[i ? 'lineTo' : 'moveTo'](a.X(-1 + 2 * i / n), a.Y(f.u[i])); a.g.stroke();
      var T = sol.T, b = axes(B, 0, T, 'time t', 'max', [0, T / 4, T / 2, 3 * T / 4, T]);
      b.g.strokeStyle = col; b.g.lineWidth = 2.2; b.g.beginPath();
      for (i = 0; i < fr.length && i <= pos; i++) b.g[i ? 'lineTo' : 'moveTo'](b.X(fr[i].t), b.Y(fr[i].m)); b.g.stroke();
    }
    function play() {
      cancelAnimationFrame(raf); var len = sol.frames.length, step = Math.max(len / 150, 0.5); pos = still ? len : 0;
      (function tick() { draw(); if (pos < len) { pos += step; raf = requestAnimationFrame(tick); } })();
    }
    function run() {
      var lam = +slider.value; lab.textContent = lam.toFixed(2); sol = solve(lam); YM = sol.blow ? 8 : 2;
      out.innerHTML = sol.blow
        ? '<b class="hot">Blow-up.</b> Heat is released faster than the walls can carry it away: the temperature becomes infinite near t = ' + sol.T.toFixed(3) + '.'
        : '<b class="ok">Steady state.</b> The walls win: the temperature levels off with a maximum of ' + sol.frames[sol.frames.length - 1].m.toFixed(3) + '.';
      play();
    }
    slider.addEventListener('input', run);
    document.getElementById('fk-replay').addEventListener('click', play);
    window.addEventListener('resize', draw); document.addEventListener('themechange', draw);
    run();
  }

  var G = document.getElementById('euler-grid');
  if (G) {
    var n = 0, say = document.getElementById('euler-out'), LAST = 49;
    var factor = function (v) { for (var p = 2; p * p <= v; p++) if (v % p === 0) return p; return 0; };
    for (var j = 0; j <= LAST; j++) { var s = document.createElement('span'); s.textContent = j; G.appendChild(s); }
    var test = function () {
      if (n > LAST) return;
      var v = n * n + n + 41, p = factor(v); G.children[n].className = p ? 'c' : 'p';
      say.innerHTML = p ? 'n = ' + n + ': ' + v + ' = ' + p + ' × ' + v / p + '. <b class="hot">Not prime. One number is enough.</b>'
        : 'n = ' + n + ': ' + v + ' is prime.' + (n < 40 ? ' ' + (n + 1) + ' out of ' + (n + 1) + ' so far. Convinced?' : ' But the claim is already dead.');
      n++; return p;
    };
    document.getElementById('euler-next').addEventListener('click', test);
    document.getElementById('euler-run').addEventListener('click', function () { while (n <= LAST && !test()); });
    document.getElementById('euler-reset').addEventListener('click', function () { n = 0; [].forEach.call(G.children, function (c) { c.className = ''; }); say.textContent = 'Test n = 0 to begin.'; });
  }
})();
