/* The route down the page, and one small demo per project. */
(() => {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];

  // ---------- route down the page ----------
  const page = $('#page'), track = $('#track'), legs = $$('.leg');
  let samples = [], total = 0, solid, drone;
  function draw() {
    // needs chart.js and the stylesheet; without them the page is still readable
    if (!window.ChartGutter || getComputedStyle(track).position !== 'absolute') return;
    const W = page.clientWidth, H = page.offsetHeight, top = page.getBoundingClientRect().top;
    track.setAttribute('viewBox', `0 0 ${W} ${H}`); track.textContent = '';
    let x = ChartGutter(innerWidth <= 900 ? 'left' : 'right'), d = `M${x} 0`; const marks = [];
    legs.forEach((s, i) => {
      const y = s.getBoundingClientRect().top - top, g = ChartGutter(s.dataset.side);
      if (g !== x) { d += `L${x} ${y - 78}L${g} ${y + 66}`; x = g; }
      marks.push([x, y + (i ? 170 : 150)]);
    });
    d += `L${x} ${H - 130}L${W / 2} ${H}`;
    const P = (o, w, extra = '') => `<path d="${d}" fill="none" stroke="${o}" stroke-width="${w}" stroke-linejoin="round" ${extra}/>`;
    track.innerHTML = P('#17235B', 2, 'stroke-dasharray="3 9" opacity=".55"') + P('#BE1466', 4.5, 'class="solid"')
      + marks.map(([a, b]) => `<g transform="translate(${a} ${b})"><circle r="13" fill="#FAFCF6" stroke="#1F5FBF" stroke-width="3"/><rect x="-2.5" y="-8" width="5" height="16" fill="#1F5FBF" transform="rotate(35)"/></g>`).join('')
      + '<g class="drone"><path d="M-9-9 9 9M9-9-9 9" stroke="#17235B" stroke-width="3"/><g fill="#FAFCF6" stroke="#17235B" stroke-width="2.5"><circle cx="-9" cy="-9" r="5.5"/><circle cx="9" cy="-9" r="5.5"/><circle cx="-9" cy="9" r="5.5"/><circle cx="9" cy="9" r="5.5"/></g><rect x="-5" y="-5" width="10" height="10" rx="2" fill="#17235B"/></g>';
    solid = track.querySelector('.solid'); drone = track.querySelector('.drone'); total = solid.getTotalLength();
    samples = []; for (let s = 0; s <= total; s += 24) samples.push([solid.getPointAtLength(s).y, s]); samples.push([H, total]);
    progress();
  }
  function progress() {
    if (!solid) return; const y = innerHeight * .55 - page.getBoundingClientRect().top;
    let a = 0, b = samples.length - 1; if (y <= 0) b = 0; while (a < b) { const m = (a + b) >> 1; if (samples[m][0] < y) a = m + 1; else b = m; }
    const s = samples[b][1], p = solid.getPointAtLength(s);
    solid.setAttribute('stroke-dasharray', `${s} ${total + 9}`); drone.setAttribute('transform', `translate(${p.x} ${p.y})`);
  }
  let f = 0; addEventListener('scroll', () => { if (!f) f = requestAnimationFrame(() => { f = 0; progress(); }); }, { passive: true });
  new ResizeObserver(draw).observe(page); if (document.fonts) document.fonts.ready.then(draw);

  // ---------- GARUD: the real planner on a mock field ----------
  if (window.GarudPlan) {
    const c = $('#arena'), x = c.getContext('2d'), out = $('#arena-out'), G = GarudPlan, calm = matchMedia('(prefers-reduced-motion: reduce)');
    const COL = ['#C9303E', '#2D6FD2', '#E3AE0C', '#7E3FA8'];
    let L = 40, mines = [], g, r, seed = 7, raf = 0, began = false;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const start = () => [.5, 5];
    function solve() { g = new G.Grid({ length: L }); g.setMines(mines); r = G.plan(g, start(), { order: true }); }
    function fresh() {
      const n = L / 2; for (let k = 0; k < 60; k++) {
        mines = []; for (let t = 0; mines.length < n && t < 900; t++) { const m = [2.5 + rnd() * (L - 5), .4 + rnd() * 9.2]; if (mines.every(q => Math.hypot(q[0] - m[0], q[1] - m[1]) > 1.4)) mines.push(m); }
        solve(); if (r.ok && r.points.length > 4) return;
      }
    }
    function paint(cells, part) {
      const S = c.width / L; x.fillStyle = '#E6EEDC'; x.fillRect(0, 0, c.width, c.height);
      x.fillStyle = '#C4E0EA'; x.fillRect(0, 0, S, c.height); x.fillRect(c.width - S, 0, S, c.height);
      x.fillStyle = '#1F5FBF33'; const q = g.cell * S; for (let k = 0; k < cells; k++) { const id = r.order[k]; x.fillRect(Math.floor(id / g.ny) * q, (id % g.ny) * q, q + .5, q + .5); }
      mines.forEach(([a, b], i) => {
        x.beginPath(); x.arc(a * S, b * S, S, 0, 7); x.fillStyle = '#C9303E22'; x.fill(); x.strokeStyle = '#17235B77'; x.lineWidth = Math.max(1, S * .05); x.stroke();
        x.beginPath(); x.arc(a * S, b * S, Math.max(.15 * S, 4), 0, 7); x.fillStyle = COL[i % 4]; x.fill();
      });
      if (r.ok && part > 0) {
        const end = r.length * part; let left = end; x.beginPath(); x.moveTo(r.points[0][0] * S, r.points[0][1] * S);
        for (let k = 1; k < r.points.length && left > 0; k++) { const a = r.points[k - 1], b = r.points[k], l = Math.hypot(b[0] - a[0], b[1] - a[1]), t = Math.min(1, left / l); x.lineTo((a[0] + (b[0] - a[0]) * t) * S, (a[1] + (b[1] - a[1]) * t) * S); left -= l; }
        x.strokeStyle = '#BE1466'; x.lineWidth = Math.max(4, S * .16); x.lineJoin = x.lineCap = 'round'; x.stroke();
      }
    }
    function say() { out.textContent = r.ok ? `Safe route: ${r.length.toFixed(1)} m long, never closer than ${r.minClear.toFixed(2)} m to a mine. ${r.expanded.toLocaleString('en-IN')} cells searched.` : 'No safe route. GARUD tells the person to stop.'; }
    function play() {
      cancelAnimationFrame(raf); say(); if (calm.matches) return paint(r.expanded, 1);
      const t0 = performance.now(), step = t => { const u = (t - t0) / 900, v = (t - t0 - 800) / 800; paint(Math.floor(r.expanded * Math.min(1, Math.max(0, u))), Math.min(1, Math.max(0, v))); if (v < 1) raf = requestAnimationFrame(step); }; raf = requestAnimationFrame(step);
    }
    function size() {
      const w = c.clientWidth, d = Math.min(2, devicePixelRatio || 1), n = innerWidth <= 900 ? 20 : 40; if (!w) return;
      const cw = Math.round(w * d); if (cw === c.width && n === L && g) return;
      c.width = cw; c.height = Math.round(cw * 10 / n); if (n !== L || !g) { L = n; fresh(); } paint(began ? r.expanded : 0, began ? 1 : 0); say();
    }
    new ResizeObserver(size).observe(c); size();
    new IntersectionObserver((e, o) => { if (e[0].isIntersecting) { began = true; o.disconnect(); play(); } }, { threshold: .6 }).observe(c);
    c.addEventListener('click', e => {
      const b = c.getBoundingClientRect(), m = [(e.clientX - b.left) / b.width * L, (e.clientY - b.top) / b.height * 10], i = mines.findIndex(q => Math.hypot(q[0] - m[0], q[1] - m[1]) < .7);
      if (i >= 0) mines.splice(i, 1); else mines.push(m); solve(); play();
    });
    $('#arena-new').addEventListener('click', () => { fresh(); play(); });
    $('#arena-wall').addEventListener('click', () => { const at = L * .55; mines = mines.filter(m => Math.abs(m[0] - at) > 1.4); for (let y = .7; y < 10; y += 1.72) mines.push([at + (rnd() - .5) * .5, y]); solve(); play(); });
  }

  // ---------- PulseFlow: handovers ----------
  {
    const li = $$('#relay li'), out = $('#relay-out'), b = $('#relay-next'); let n = 0;
    const T = [['Mira books a visit. Her line starts with her.', 'Hand over to reception'], ['Reception checks her in with a one-time code.', 'Hand over to the doctor'], ['The doctor sees her allergy first, then orders a blood test.', 'Hand over to the lab'], ['The lab enters the result. A critical one is held before release.', 'Hand back to Mira'], ['Mira reads her report in plain words, in her language.', 'Start again']];
    const show = () => { li.forEach((e, i) => { e.classList.toggle('on', i <= n); if (i === n) e.setAttribute('aria-current', 'step'); else e.removeAttribute('aria-current'); }); [out.textContent, b.textContent] = T[n]; };
    b.addEventListener('click', () => { n = (n + 1) % 5; show(); }); show();
  }

  // ---------- Smarty: the decision ----------
  {
    const s = $('#score'), out = $('#score-out');
    const show = () => { const v = +s.value, t = v >= .48 ? 'Asha is marked present once two linked frames agree.' : v >= .363 ? 'Smarty asks the teacher, “Is this Asha?”' : 'Unknown face. Nobody is marked.'; out.textContent = `${v.toFixed(3)}: ${t}`; s.setAttribute('aria-valuetext', out.textContent); };
    s.addEventListener('input', show); show();
  }

  // ---------- Smart AI CA: whole paise, then approval ----------
  {
    const form = $('#bill'), I = ['cgst', 'sgst', 'total'].map(i => $('#' + i)), out = $('#bill-out'), btn = form.querySelector('button'), entry = $('#entry');
    const paise = t => { const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(t.replace(/[,\s₹]/g, '')); return m ? +m[1] * 100 + +(m[2] || '').padEnd(2, '0') : null; };
    const rs = p => (Math.floor(p / 100)).toLocaleString('en-IN') + '.' + String(p % 100).padStart(2, '0');
    const base = 100000, tax = base * 9 / 100, want = [tax, tax, base + 2 * tax], names = ['CGST', 'SGST', 'The total'];
    const check = () => {
      let msg = ''; I.forEach((e, i) => { const v = paise(e.value), bad = v !== want[i]; e.setAttribute('aria-invalid', bad); if (bad && !msg) msg = v === null ? `${names[i]} needs an amount, such as ${rs(want[i])}.` : `${names[i]} should be ${rs(want[i])}. The bill says ${rs(v)}.`; });
      out.textContent = msg || 'All amounts fit together. A person can approve it now.'; out.classList.toggle('good', !msg); btn.disabled = !!msg; entry.hidden = true; return !msg;
    };
    I.forEach(e => e.addEventListener('input', check)); check();
    form.addEventListener('submit', e => { e.preventDefault(); if (check()) { entry.hidden = false; out.textContent = 'Approved. Debit and credit are both 1,180.00.'; } });
  }

  $('#copy').addEventListener('click', async e => {
    const b = e.currentTarget, say = t => { b.textContent = t; $('#copied').textContent = t; setTimeout(() => { b.textContent = 'Copy email'; $('#copied').textContent = ''; }, 2500); };
    try { await navigator.clipboard.writeText('yashkumarpatel2006@gmail.com'); say('Email copied'); } catch { say('Copying is blocked. Select the address above'); }
  });
})();
