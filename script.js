(() => {
  const root = document.documentElement;
  root.classList.remove('no-js');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Theme toggle ---------- */
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
  };
  const saved = store.get('theme');
  if (saved === 'light' || saved === 'dark') root.dataset.theme = saved;
  const isDark = () =>
    root.dataset.theme ? root.dataset.theme === 'dark'
      : window.matchMedia('(prefers-color-scheme: dark)').matches;
  const themeBtn = document.getElementById('theme');
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      const next = isDark() ? 'light' : 'dark';
      root.dataset.theme = next;
      store.set('theme', next);
      readColors();
      if (reduce) draw(0);
    });
  }

  /* ---------- Topographic contour background ---------- */
  const canvas = document.getElementById('topo');
  const ctx = canvas.getContext('2d');
  const CELL = window.innerWidth < 720 ? 10 : 14;
  let W = 0, H = 0, cols = 0, rows = 0, field = new Float32Array(0);
  let cThin = '', cStrong = '';

  function readColors() {
    const s = getComputedStyle(root);
    cThin = s.getPropertyValue('--contour').trim();
    cStrong = s.getPropertyValue('--contour-strong').trim();
  }

  // Value noise with a fixed seed so the "terrain" is always the same map.
  const P = new Uint8Array(512);
  (() => {
    let seed = 0x2f6b9a1d;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const p = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
    for (let i = 0; i < 512; i++) P[i] = p[i & 255];
  })();
  const fade = t => t * t * (3 - 2 * t);
  const hash = (x, y) => P[(P[x & 255] + y) & 511] / 255;
  function noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = fade(xf), v = fade(yf);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y) {
    return noise(x, y) * 0.55 + noise(x * 2.03, y * 2.03) * 0.3 + noise(x * 4.1, y * 4.1) * 0.15;
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cols = Math.ceil(W / CELL) + 1;
    rows = Math.ceil(H / CELL) + 1;
    field = new Float32Array(cols * rows);
  }

  const LEVELS = 14;
  function draw(t) {
    const scrollShift = window.scrollY * 0.0006;
    const sx = 0.0042, ox = t * 0.00002, oy = t * 0.000013 + scrollShift;
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++)
        field[j * cols + i] = fbm(i * CELL * sx + ox, j * CELL * sx + oy);

    ctx.clearRect(0, 0, W, H);
    for (let l = 1; l < LEVELS; l++) {
      const iso = 0.18 + (l / LEVELS) * 0.66;
      const strong = l % 4 === 0;
      ctx.strokeStyle = strong ? cStrong : cThin;
      ctx.lineWidth = strong ? 1.2 : 0.8;
      ctx.beginPath();
      for (let j = 0; j < rows - 1; j++) {
        for (let i = 0; i < cols - 1; i++) {
          const a = field[j * cols + i], b = field[j * cols + i + 1];
          const c = field[(j + 1) * cols + i + 1], d = field[(j + 1) * cols + i];
          const k = (a > iso ? 8 : 0) | (b > iso ? 4 : 0) | (c > iso ? 2 : 0) | (d > iso ? 1 : 0);
          if (k === 0 || k === 15) continue;
          const x = i * CELL, y = j * CELL;
          const top = [x + CELL * (iso - a) / (b - a), y];
          const right = [x + CELL, y + CELL * (iso - b) / (c - b)];
          const bottom = [x + CELL * (iso - d) / (c - d), y + CELL];
          const left = [x, y + CELL * (iso - a) / (d - a)];
          const seg = (p, q) => { ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); };
          switch (k) {
            case 1: case 14: seg(left, bottom); break;
            case 2: case 13: seg(bottom, right); break;
            case 3: case 12: seg(left, right); break;
            case 4: case 11: seg(top, right); break;
            case 5: seg(left, top); seg(bottom, right); break;
            case 6: case 9: seg(top, bottom); break;
            case 7: case 8: seg(left, top); break;
            case 10: seg(left, bottom); seg(top, right); break;
          }
        }
      }
      ctx.stroke();
    }
  }

  readColors();
  resize();
  window.addEventListener('resize', () => { resize(); draw(performance.now()); });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { readColors(); draw(performance.now()); });

  if (reduce) {
    draw(0);
  } else {
    let last = 0;
    const loop = now => {
      if (now - last > 50 && !document.hidden) { draw(now); last = now; }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  /* ---------- Reveal on scroll ---------- */
  const io = new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }, { threshold: 0.18 });
  document.querySelectorAll('.reveal, .lead').forEach(el => io.observe(el));

  /* ---------- Route drawing ---------- */
  const route = document.querySelector('.route');
  const fill = document.querySelector('.rail-fill');
  const stops = [...document.querySelectorAll('.stop')];
  let ticking = false;
  function updateRoute() {
    ticking = false;
    if (!route) return;
    const r = route.getBoundingClientRect();
    const pivot = window.innerHeight * 0.6;
    const p = Math.max(0, Math.min(1, (pivot - r.top) / r.height));
    fill.style.setProperty('--p', p.toFixed(4));
    for (const s of stops) {
      const dot = s.querySelector('.dot').getBoundingClientRect();
      s.classList.toggle('on', dot.top < pivot);
    }
  }
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(updateRoute); } }, { passive: true });
  updateRoute();
})();
