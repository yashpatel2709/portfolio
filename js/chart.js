/* The hero chart: terrain, draggable obstacles, and a route planned with A* round the
   headline and the obstacles. Same method as GARUD's planner (js/garud-planner.js):
   8 moves, no corner cutting, safety rings, then line-of-sight straightening. */
(() => {
  document.documentElement.classList.add('js');
  const $ = s => document.querySelector(s), NS = 'http://www.w3.org/2000/svg';
  const hero = $('.hero'), space = $('#space'), svg = $('#route'), home = $('#home'), out = $('#readout');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const CELL = 12, RING = 46;                       // px: planning cell, ring radius of an obstacle
  const fields = [...document.querySelectorAll('.field')].map(el => ({ el, id: el.dataset.id, name: el.querySelector('b').textContent, tags: el.dataset.tags }));
  const WIDE = { garud: [.10, .13], pulse: [.70, .24], smarty: [.16, .55], ca: [.66, .73] };
  const SLIM = { garud: [.10, .07], pulse: [.94, .30, 1], smarty: [.10, .55], ca: [.94, .80, 1] };
  const DISCS_WIDE = [[.52, .09], [.47, .37], [.93, .47], [.545, .63], [-.04, .35]];
  const DISCS_SLIM = [[.72, .12], [.20, .42], [.64, .53], [.27, .80]];
  let W = 0, H = 0, nx = 0, ny = 0, hard, cost, stops = [], start, end, discs = [], show = 'all', line = [], len = 0, slim = null;

  const mk = (n, a, p = svg) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); p.append(e); return e; };
  const casing = mk('path', { fill: 'none', stroke: '#FAFCF6', 'stroke-width': 9, 'stroke-linejoin': 'round' });
  const path = mk('path', { fill: 'none', stroke: '#BE1466', 'stroke-width': 4.5, 'stroke-linejoin': 'round' });
  const drone = mk('g', {});
  drone.innerHTML = '<g stroke="#17235B" stroke-width="3"><path d="M-11-11 11 11M11-11-11 11"/><g fill="#FAFCF6" stroke-width="2.5"><circle cx="-11" cy="-11" r="6.5"/><circle cx="11" cy="-11" r="6.5"/><circle cx="-11" cy="11" r="6.5"/><circle cx="11" cy="11" r="6.5"/></g></g><rect x="-6" y="-6" width="12" height="12" rx="3" fill="#17235B"/>';

  function layout() {
    const b = hero.getBoundingClientRect(); W = b.width; H = b.height;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    nx = Math.ceil(W / CELL); ny = Math.ceil(H / CELL);
    const narrow = innerWidth <= 900, s = space.getBoundingClientRect();
    const x0 = narrow ? 30 : Math.max(W * .5, 520), y0 = narrow ? s.top - b.top : 40;
    const R = { x: x0, y: y0, w: (narrow ? W - 30 : W - 40) - x0, h: narrow ? s.height : H - 150 };
    const P = narrow ? SLIM : WIDE;
    for (const f of fields) {
      const [u, v, flip] = P[f.id]; f.x = R.x + u * R.w; f.y = R.y + v * R.h;
      f.el.classList.toggle('flip', !!flip);
      f.el.style.left = f.x + 'px'; f.el.style.top = (f.y - (narrow ? y0 : 0)) + 'px';
    }
    start = narrow ? [30, y0 + 26] : [Math.max(30, W * .04), H - 42];
    home.style.left = start[0] + 'px'; home.style.top = start[1] + 'px';
    if (narrow) { fields[0].y += 62; fields[0].el.style.top = fields[0].y - y0 + 'px'; }
    end = [ChartGutter(narrow ? 'left' : 'right'), H - 8];
    if (slim !== narrow) {
      slim = narrow; const box = $('#discs'); box.textContent = '';
      discs = (narrow ? DISCS_SLIM : DISCS_WIDE).map(([u, v], i) => {
        const el = document.createElement('button'); el.type = 'button'; el.className = 'disc';
        el.setAttribute('aria-label', `Obstacle ${i + 1}. Move it with the arrow keys`); box.append(el);
        const d = { el, u, v }; grab(d); return d;
      });
    }
    for (const d of discs) { d.x = R.x + d.u * R.w; d.y = R.y + d.v * R.h; put(d); }
    layout.R = R;

    hard = new Uint8Array(nx * ny); cost = new Float32Array(nx * ny).fill(1);
    const mark = (el, pad, fn) => {
      const r = el.getBoundingClientRect();
      const i0 = Math.max(0, Math.floor((r.left - b.left - pad) / CELL)), i1 = Math.min(nx - 1, Math.floor((r.right - b.left + pad) / CELL));
      const j0 = Math.max(0, Math.floor((r.top - b.top - pad) / CELL)), j1 = Math.min(ny - 1, Math.floor((r.bottom - b.top + pad) / CELL));
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) fn(i * ny + j);
    };
    document.querySelectorAll('.hero [data-keep]').forEach(e => mark(e, 12, k => { hard[k] = 1; }));
    // labels are avoided, but the markers beside them stay open
    fields.forEach(f => f.el.querySelectorAll('b,span').forEach(e => mark(e, 1, k => { cost[k] = 9; })));
    mark(home.querySelector('span'), 0, k => { cost[k] = 5; });
    for (const p of [start, end]) {                       // keep both ends reachable
      const [i, j] = cell(p); for (let a = -1; a < 2; a++) for (let c = -1; c < 2; c++) if (i + a >= 0 && i + a < nx && j + c >= 0 && j + c < ny) hard[(i + a) * ny + j + c] = 0;
    }
    terrain(); replan();
  }
  const cell = p => [Math.min(nx - 1, Math.max(0, Math.floor(p[0] / CELL))), Math.min(ny - 1, Math.max(0, Math.floor(p[1] / CELL)))];
  const mid = k => [(Math.floor(k / ny) + .5) * CELL, (k % ny + .5) * CELL];
  const inRing = (x, y, pad = 0) => discs.some(d => Math.hypot(x - d.x, y - d.y) < RING + pad);

  function leg(a, b) {
    const N = nx * ny, g = new Float32Array(N).fill(Infinity), par = new Int32Array(N).fill(-1), done = new Uint8Array(N);
    const block = hard.slice(), r = RING + CELL * .71;
    for (const d of discs) {
      for (let i = Math.max(0, Math.floor((d.x - r) / CELL)); i <= Math.min(nx - 1, (d.x + r) / CELL); i++)
        for (let j = Math.max(0, Math.floor((d.y - r) / CELL)); j <= Math.min(ny - 1, (d.y + r) / CELL); j++)
          if (Math.hypot((i + .5) * CELL - d.x, (j + .5) * CELL - d.y) < r) block[i * ny + j] = 1;
    }
    const [si, sj] = cell(a), [gi, gj] = cell(b), s = si * ny + sj, t = gi * ny + gj;
    let seen = 0; if (block[s] || block[t]) return { seen };
    const heap = [], push = (f, k) => { let n = heap.push([f, k]) - 1; while (n) { const p = (n - 1) >> 1; if (heap[p][0] <= heap[n][0]) break; [heap[p], heap[n]] = [heap[n], heap[p]]; n = p; } };
    const pop = () => { const top = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let n = 0; for (;;) { let m = n; for (const c of [2 * n + 1, 2 * n + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c; if (m === n) break; [heap[m], heap[n]] = [heap[n], heap[m]]; n = m; } } return top; };
    const h = (i, j) => Math.hypot(i - gi, j - gj);
    g[s] = 0; push(h(si, sj), s);
    while (heap.length) {
      const k = pop()[1]; if (done[k]) continue; done[k] = 1; seen++; if (k === t) break;
      const i = Math.floor(k / ny), j = k % ny;
      for (let di = -1; di < 2; di++) for (let dj = -1; dj < 2; dj++) {
        const a = i + di, c = j + dj; if ((!di && !dj) || a < 0 || c < 0 || a >= nx || c >= ny) continue;
        const q = a * ny + c; if (block[q] || (di && dj && (block[i * ny + c] || block[a * ny + j]))) continue;
        const v = g[k] + (di && dj ? Math.SQRT2 : 1) * (cost[k] + cost[q]) / 2;
        if (v < g[q]) { g[q] = v; par[q] = k; push(v + h(a, c), q); }
      }
    }
    if (!done[t]) return { seen };
    const pts = []; for (let k = t; k >= 0; k = par[k]) pts.push(mid(k)); pts.reverse(); pts[0] = a; pts[pts.length - 1] = b;
    const clear = (p, q) => {
      const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 4);
      for (let m = 1; m < n; m++) { const x = p[0] + (q[0] - p[0]) * m / n, y = p[1] + (q[1] - p[1]) * m / n, [i, j] = cell([x, y]), k = i * ny + j; if (hard[k] || cost[k] > 1 || inRing(x, y)) return false; }
      return true;
    };
    const o = [pts[0]]; let i = 0; while (i < pts.length - 1) { let j = pts.length - 1; while (j > i + 1 && !clear(pts[i], pts[j])) j--; o.push(pts[j]); i = j; }
    return { pts: o, seen };
  }

  function replan() {
    stops = fields.filter(f => show === 'all' || f.tags.includes(show));
    fields.forEach(f => f.el.classList.toggle('off', !stops.includes(f)));
    const t0 = performance.now(), way = [{ x: start[0], y: start[1] }, ...stops, { x: end[0], y: end[1], name: 'the next page' }];
    let seen = 0, pts = [], fail = null;
    for (let i = 1; i < way.length; i++) {
      const r = leg([way[i - 1].x, way[i - 1].y], [way[i].x, way[i].y]); seen += r.seen;
      if (!r.pts) { fail = way[i - 1].name && inRing(way[i - 1].x, way[i - 1].y, 9) ? way[i - 1] : way[i]; break; }
      pts.push(...(pts.length ? r.pts.slice(1) : r.pts));
    }
    const ms = performance.now() - t0;
    line = pts; const d = pts.length > 1 ? 'M' + pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') : '';
    path.setAttribute('d', d); casing.setAttribute('d', d); len = d ? path.getTotalLength() : 0;
    drone.style.display = len ? '' : 'none';
    out.classList.toggle('blocked', !!fail);
    const text = fail ? `No clear route to ${fail.name}. Move a disc out of the way.` : `${stops.length} projects, one route. ${seen.toLocaleString('en-IN')} cells searched in ${ms < 1 ? 'under 1' : Math.round(ms)} ms.`;
    clearTimeout(replan.t); replan.t = setTimeout(() => { out.textContent = text; }, fail ? 0 : 120);
    if (at > len) at = 0; fly(0);
  }

  function put(d) { d.el.style.left = d.x + 'px'; d.el.style.top = d.y + 'px'; }
  function move(d, x, y) {
    d.x = Math.min(W - 24, Math.max(24, x)); d.y = Math.min(H - 24, Math.max(24, y)); put(d);
    const R = layout.R; d.u = (d.x - R.x) / R.w; d.v = (d.y - R.y) / R.h;
    if (!move.f) move.f = requestAnimationFrame(() => { move.f = 0; replan(); });
  }
  function grab(d) {
    let off = null;
    d.el.addEventListener('pointerdown', e => { if (e.button) return; d.el.setPointerCapture(e.pointerId); off = [d.x - e.clientX, d.y - e.clientY]; });
    d.el.addEventListener('pointermove', e => { if (off) move(d, e.clientX + off[0], e.clientY + off[1]); });
    for (const n of ['pointerup', 'pointercancel']) d.el.addEventListener(n, () => { off = null; });
    d.el.addEventListener('keydown', e => {
      const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!k) return;
      e.preventDefault(); const s = e.shiftKey ? 48 : 16; move(d, d.x + k[0] * s, d.y + k[1] * s);
    });
  }

  // flight
  let at = 0, last = 0, on = !still.matches, visible = true;
  function fly(dt) {
    if (!len) return; at = (at + dt * 95) % len;
    const p = path.getPointAtLength(at); drone.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
  }
  function tick(t) { if (!on || !visible) { last = 0; tick.go = false; return; } fly(last ? Math.min(.05, (t - last) / 1000) : 0); last = t; requestAnimationFrame(tick); }
  const run = () => { if (on && visible && !tick.go) { tick.go = true; requestAnimationFrame(tick); } };
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }).observe(hero);
  const pause = $('#pause'), label = () => { pause.textContent = on ? 'Pause the drone' : 'Fly the drone'; };
  pause.addEventListener('click', () => { on = !on; label(); run(); }); label();
  document.querySelectorAll('[name=show]').forEach(r => { if (r.checked) show = r.value; r.addEventListener('change', () => { show = r.value; at = 0; replan(); }); });

  // terrain: value noise cut into height bands, with a contour at each step
  function terrain() {
    const c = $('#terrain'), k = .5, w = c.width = Math.ceil(W * k), h = c.height = Math.ceil(H * k), x = c.getContext('2d'), im = x.createImageData(w, h), D = im.data;
    const rnd = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7 + 74.7) * 43758.5453; return s - Math.floor(s); };
    const nz = (u, v) => { const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g); return (rnd(i, j) * (1 - a) + rnd(i + 1, j) * a) * (1 - b) + (rnd(i, j + 1) * (1 - a) + rnd(i + 1, j + 1) * a) * b; };
    const cut = [.3, .34, .56, .64, .72], col = [[182, 215, 229], [196, 224, 234], [230, 238, 220], [238, 236, 197], [246, 233, 169], [240, 217, 140]];
    const S = 1 / 150, sm = (a, b, t) => { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t); };
    const slimNow = innerWidth <= 900, calmX = slimNow ? 0 : W * .5, top = slimNow ? space.offsetTop : 0;
    for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w; i++, o += 4) {
      const px = i / k, py = j / k; let v = nz(px * S, py * S) * .68 + nz(px * S * 2.3 + 9, py * S * 2.3) * .24 + nz(px * S * 5 + 3, py * S * 5) * .08;
      const calm = Math.max(calmX ? 1 - sm(calmX * .72, calmX * 1.15, px) : 1 - sm(top - 30, top + 110, py), sm(H - 130, H - 14, py)); v = v * (1 - calm) + .45 * calm;
      let b = 0; while (b < 5 && v > cut[b]) b++;
      const e = Math.min(...cut.map(q => Math.abs(v - q))), l = e < .0035 ? .86 : 1, C = col[b];
      D[o] = C[0] * l; D[o + 1] = C[1] * l; D[o + 2] = C[2] * l; D[o + 3] = 255;
    }
    x.putImageData(im, 0, 0);
  }

  // x of the gutter the page route uses, shared with page.js
  function ChartGutter(side) { const w = document.documentElement.clientWidth; if (innerWidth <= 900) return 22; const g = Math.max(51, (w - 1140) / 2); return side === 'left' ? g / 2 : w - g / 2; }
  window.ChartGutter = ChartGutter;

  let w0 = 0; const again = () => { if (Math.abs(hero.clientWidth - w0) > 1 || Math.abs(hero.clientHeight - H) > 1) { w0 = hero.clientWidth; layout(); } };
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => {
    again(); new ResizeObserver(again).observe(hero);
    if (!still.matches && len) for (const p of [path, casing]) p.animate([{ strokeDasharray: `0 ${len}` }, { strokeDasharray: `${len} 0` }], { duration: 1500, easing: 'cubic-bezier(.4,0,.2,1)' });
    run();
  });
})();
