// Browser simulation of the course project: particle filter, probabilistic roadmap + A*, Pure Pursuit.
// It is not the robot's code. Units are metres, seconds and radians.
(() => {
  const CELL = 0.8, W = 6.4, H = 4, MAX = 3.5, RAYS = 16, DT = 0.05, SPEED = 0.35;
  const V = [[0, 0, 5], [8, 0, 5], [2, 0, 2], [2, 3, 4], [3, 1, 3], [5, 0, 1], [5, 2, 5], [6, 1, 3], [7, 3, 4]];
  const Hz = [[0, 0, 8], [5, 0, 8], [1, 3, 5], [2, 0, 1], [3, 1, 2], [4, 3, 4], [1, 6, 7], [3, 6, 8]];
  const walls = [...V.map(([x, a, b]) => [x, a, x, b]), ...Hz.map(([y, a, b]) => [a, y, b, y])].map(s => s.map(v => v * CELL));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const gauss = s => s * Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(6.2832 * Math.random());
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

  function cast(x, y, a) {
    const c = Math.cos(a), s = Math.sin(a);
    let best = MAX;
    for (const [x0, y0, x1, y1] of walls) {
      if (x0 === x1) {
        if (c === 0) continue;
        const d = (x0 - x) / c;
        if (d > 0 && d < best) { const q = y + d * s; if (q >= y0 && q <= y1) best = d; }
      } else {
        if (s === 0) continue;
        const d = (y0 - y) / s;
        if (d > 0 && d < best) { const q = x + d * c; if (q >= x0 && q <= x1) best = d; }
      }
    }
    return best;
  }
  function clearance(x, y) {
    let best = 9;
    for (const [x0, y0, x1, y1] of walls)
      best = Math.min(best, Math.hypot(x - Math.max(x0, Math.min(x1, x)), y - Math.max(y0, Math.min(y1, y))));
    return best;
  }
  const inside = (x, y) => x > 0 && y > 0 && x < W && y < H;
  function free(a, b, gap) {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.05);
    for (let i = 0; i <= n; i++) if (clearance(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) < gap) return false;
    return true;
  }

  function create() {
    const S = { look: 0.3 };
    const scatter = () => {
      S.p = Array.from({ length: 1000 }, () => ({ x: rnd(0, W), y: rnd(0, H), a: rnd(-Math.PI, Math.PI) }));
      S.phase = 'lost'; S.path = []; S.fit = 1; S.bad = 0;
    };
    S.reset = () => {
      do { S.x = rnd(0.3, W - 0.3); S.y = rnd(0.3, H - 0.3); } while (clearance(S.x, S.y) < 0.3);
      S.a = rnd(-Math.PI, Math.PI); S.w = 0; S.v = 0; S.tick = 0; S.turn = 0; S.trail = []; S.goal = null; S.wait = 0; S.stuck = 0; S.rescue = 0;
      scatter(); S.scan = scan(); estimate();
    };
    const scan = () => Array.from({ length: RAYS }, (_, i) => Math.max(0.05, cast(S.x, S.y, S.a + i * 2 * Math.PI / RAYS) + gauss(0.015)));

    function estimate() {
      let x = 0, y = 0, c = 0, s = 0;
      for (const q of S.p) { x += q.x; y += q.y; c += Math.cos(q.a); s += Math.sin(q.a); }
      const n = S.p.length;
      x /= n; y /= n;
      let v = 0;
      for (const q of S.p) v += (q.x - x) ** 2 + (q.y - y) ** 2;
      S.e = { x, y, a: Math.atan2(s, c), spread: Math.sqrt(v / n), turn: Math.hypot(c, s) / n };
    }
    function correct() {
      const sigma = S.phase === 'lost' ? 0.35 : 0.18, n = S.p.length;
      let total = 0;
      for (const q of S.p) {
        if (!inside(q.x, q.y)) { q.w = 0; continue; }
        let e = 0;
        for (let i = 0; i < RAYS; i++) {
          const d = Math.min(0.8, Math.abs(cast(q.x, q.y, q.a + i * 2 * Math.PI / RAYS) - S.scan[i]));
          e += d * d;
        }
        q.w = Math.exp(-e / (2 * sigma * sigma)); q.e = e / RAYS; total += q.w;
      }
      if (!total) return scatter();
      const keep = S.phase === 'lost' ? n : 25, step = total / keep, out = [];
      let r = Math.random() * step, i = 0, acc = S.p[0].w, err = 0;
      for (let k = 0; k < keep; k++) {
        while (acc < r && i < n - 1) acc += S.p[++i].w;
        const q = S.p[i], loose = S.phase === 'lost' ? 0.035 : 0.012;
        out.push({ x: q.x + gauss(loose), y: q.y + gauss(loose), a: q.a + gauss(loose * 1.6) });
        err += q.e; r += step;
      }
      S.p = out; S.fit = err / keep;
      estimate();
      // A tight cluster that disagrees with the LiDAR is a wrong answer: start again.
      S.bad = S.e.spread < 0.3 && S.fit > 0.03 ? S.bad + 1 : 0;
      if (S.bad > 5) return scatter();
      if (S.phase === 'lost' && S.e.spread < 0.09 && S.e.turn > 0.98 && S.fit < 0.012) { S.phase = 'found'; S.p = S.p.filter((_, j) => j % 40 === 0); S.trail = []; plan(); }
    }

    function plan() {
      const start = [S.e.x, S.e.y];
      if (!S.goal || Math.hypot(S.goal[0] - S.e.x, S.goal[1] - S.e.y) < 0.2) {
        let g;
        do g = [rnd(0.3, W - 0.3), rnd(0.3, H - 0.3)]; while (clearance(...g) < 0.28 || Math.hypot(g[0] - start[0], g[1] - start[1]) < 2.4);
        S.goal = g;
      }
      const nodes = [start, S.goal];
      while (nodes.length < 230) { const q = [rnd(0, W), rnd(0, H)]; if (clearance(...q) > 0.24) nodes.push(q); }
      const dist = (i, j) => Math.hypot(nodes[i][0] - nodes[j][0], nodes[i][1] - nodes[j][1]);
      const g = Array(nodes.length).fill(Infinity), from = [], open = new Set([0]), done = new Set();
      g[0] = 0;
      while (open.size) {
        let c = -1, best = Infinity;
        for (const i of open) { const f = g[i] + dist(i, 1); if (f < best) { best = f; c = i; } }
        if (c === 1) break;
        open.delete(c); done.add(c);
        for (let j = 1; j < nodes.length; j++) {
          const d = dist(c, j);
          if (done.has(j) || d > 0.9 || g[c] + d >= g[j] || !free(nodes[c], nodes[j], c === 0 ? 0.1 : 0.2)) continue;
          g[j] = g[c] + d; from[j] = c; open.add(j);
        }
      }
      if (g[1] === Infinity) { S.goal = null; S.path = []; return; }
      const line = [];
      for (let i = 1; i !== undefined; i = from[i]) line.unshift(nodes[i]);
      let pts = [];
      for (let i = 0; i < line.length - 1; i++) {
        const n = Math.max(1, Math.round(dist2(line[i], line[i + 1]) / 0.06));
        for (let k = 0; k < n; k++) pts.push([line[i][0] + (line[i + 1][0] - line[i][0]) * k / n, line[i][1] + (line[i + 1][1] - line[i][1]) * k / n]);
      }
      pts.push(line.at(-1));
      for (let r = 0; r < 60; r++) for (let i = 1; i < pts.length - 1; i++) {
        const q = [(pts[i - 1][0] + pts[i + 1][0]) / 2, (pts[i - 1][1] + pts[i + 1][1]) / 2];
        if (clearance(...q) > 0.2) pts[i] = q;
      }
      S.path = pts; S.phase = 'drive'; S.age = 0;
    }
    const dist2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

    function command() {
      if (S.phase === 'drive') {
        const e = S.e;
        let near = 0;
        S.path.forEach((q, i) => { if (dist2(q, [e.x, e.y]) < dist2(S.path[near], [e.x, e.y])) near = i; });
        let k = near;
        const look = S.rescue > 0 ? 0.16 : S.look;
        while (k < S.path.length - 1 && dist2(S.path[k], [e.x, e.y]) < look) k++;
        S.target = S.path[k];
        const a = wrap(Math.atan2(S.target[1] - e.y, S.target[0] - e.x) - e.a), L = Math.max(0.08, dist2(S.target, [e.x, e.y]));
        if (Math.abs(a) > 1.3) return [0, Math.sign(a) * 1.6];
        return [SPEED, Math.max(-2.6, Math.min(2.6, 2 * SPEED * Math.sin(a) / L))];
      }
      if (S.phase !== 'lost') return [0, 0];
      // Wall follower: keep the right-hand wall at a fixed distance.
      const at = d => S.scan[((Math.round(d / 360 * RAYS) % RAYS) + RAYS) % RAYS];
      const front = Math.min(at(0), at(22.5) * 0.95, at(-22.5) * 0.95);
      if (S.turn > 0) { S.turn -= DT; return [0, 1.6]; }
      if (front < 0.3) { S.turn = 0.35; return [0, 1.6]; }
      const right = Math.min(at(-90), at(-67.5) * 0.92);
      return [0.3, Math.max(-1.1, Math.min(1.1, right > 0.65 ? -0.95 : (0.32 - right) * 4 + (at(-45) - 0.45) * -1.2))];
    }

    S.step = () => {
      if (S.phase === 'arrived') { if ((S.wait -= DT) <= 0) { S.trail = []; plan(); } return; }
      if (S.phase === 'found') plan();
      if (S.phase === 'drive' && ++S.age > 900) plan();
      const [v, w] = command();
      S.v += (v - S.v) * 0.25; S.w += (w - S.w) * 0.16;
      const nx = S.x + S.v * DT * Math.cos(S.a), ny = S.y + S.v * DT * Math.sin(S.a);
      let moved = 0;
      const gap = clearance(nx, ny);
      if (gap > 0.11 || gap > clearance(S.x, S.y)) { S.x = nx; S.y = ny; moved = S.v * DT; }
      S.a = wrap(S.a + S.w * DT);
      // Touching a wall while driving: look closer for a moment to get off it.
      S.stuck = S.phase === 'drive' && !moved && S.v > 0.1 ? S.stuck + 1 : 0;
      S.rescue = S.stuck > 12 ? 2.5 : Math.max(0, S.rescue - DT);
      for (const q of S.p) {
        const d = moved * (1 + gauss(0.08)), t = S.w * DT * (1 + gauss(0.08));
        q.x += d * Math.cos(q.a); q.y += d * Math.sin(q.a); q.a += t;
      }
      S.scan = scan();
      if (++S.tick % (S.phase === 'lost' ? 8 : 6) === 0) correct(); else estimate();
      if (S.tick % 2 === 0) { S.trail.push([S.x, S.y]); if (S.trail.length > 900) S.trail.shift(); }
      if (S.phase === 'drive' && S.goal && dist2([S.e.x, S.e.y], S.goal) < 0.12) { S.phase = 'arrived'; S.wait = 1.6; }
    };
    S.setGoal = (x, y) => {
      if (S.phase === 'lost' || !inside(x, y) || clearance(x, y) < 0.22) return false;
      S.goal = [x, y]; S.trail = []; plan();
      return true;
    };
    S.reset();
    return S;
  }

  function draw(ctx, S, w, h, split) {
    const k = w / (W + 0.16), o = 0.08 * k, X = v => v * k + o, line = pts => { ctx.beginPath(); pts.forEach((q, i) => ctx[i ? 'lineTo' : 'moveTo'](X(q[0]), X(q[1]))); ctx.stroke(); };
    const body = (x, y, a, fill, stroke) => {
      ctx.beginPath(); ctx.arc(X(x), X(y), 0.11 * k, 0, 7);
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      ctx.strokeStyle = stroke; ctx.lineWidth = Math.max(1.5, 0.022 * k); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(X(x), X(y)); ctx.lineTo(X(x + 0.11 * Math.cos(a)), X(y + 0.11 * Math.sin(a))); ctx.strokeStyle = fill ? '#F3F2EF' : stroke; ctx.stroke();
    };
    ctx.clearRect(0, 0, w, h);
    // The real robot is always visible; the red line uncovers what it believes.
    ctx.strokeStyle = '#11111140'; ctx.lineWidth = 1;
    S.scan.forEach((d, i) => { const a = S.a + i * 2 * Math.PI / RAYS; line([[S.x, S.y], [S.x + d * Math.cos(a), S.y + d * Math.sin(a)]]); });
    ctx.strokeStyle = '#111'; ctx.lineWidth = Math.max(1.5, 0.018 * k); line(S.trail);
    body(S.x, S.y, S.a, '#111', '#111');
    ctx.save(); ctx.beginPath(); ctx.rect(split * w, 0, w, h); ctx.clip();
    ctx.fillStyle = '#D9161B'; ctx.strokeStyle = '#D9161B';
    const r = Math.max(1.4, 0.016 * k);
    for (const q of S.p) ctx.fillRect(X(q.x) - r, X(q.y) - r, 2 * r, 2 * r);
    if (S.path.length) {
      ctx.lineWidth = Math.max(2, 0.026 * k); line(S.path);
      const g = 0.1 * k; ctx.strokeRect(X(S.goal[0]) - g, X(S.goal[1]) - g, 2 * g, 2 * g);
    }
    if (S.phase !== 'lost') body(S.e.x, S.e.y, S.e.a, null, '#D9161B');
    ctx.restore();
    ctx.strokeStyle = '#111'; ctx.lineWidth = Math.max(3, 0.05 * k); ctx.lineCap = 'square';
    walls.forEach(([a, b, c, d]) => line([[a, b], [c, d]]));
  }

  if (typeof document === 'undefined') { globalThis.simCreate = create; return; }

  const root = document.querySelector('[data-sim]');
  if (!root) return;
  const canvas = root.querySelector('canvas'), ctx = canvas.getContext('2d'), $ = s => root.querySelector(s);
  const text = JSON.parse(root.dataset.sim), S = create(), frame = canvas.closest('.split');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let playing = !still, visible = false, last = 0, shown = '', raf = 0;
  const paint = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight, d = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); }
    ctx.setTransform(d, 0, 0, d, 0, 0);
    draw(ctx, S, w, h, frame.splitValue ?? 0.5);
    const state = S.rescue > 0 && S.phase === 'drive' ? 'touch' : S.phase;
    if (state !== shown) { shown = state; $('[data-status]').textContent = text[shown]; }
  };
  const loop = now => {
    raf = 0;
    if (!playing || !visible) return;
    if (now - last > 24) { last = now; S.step(); S.step(); paint(); }
    raf = requestAnimationFrame(loop);
  };
  const run = () => { if (!raf && playing && visible) raf = requestAnimationFrame(loop); };
  const label = () => { $('[data-play]').textContent = playing ? text.pause : text.play; };
  $('[data-play]').addEventListener('click', () => { playing = !playing; label(); run(); });
  $('[data-reset]').addEventListener('click', () => { S.reset(); paint(); });
  $('input').addEventListener('input', e => { S.look = +e.target.value; $('output').textContent = S.look.toLocaleString(document.documentElement.lang, { minimumFractionDigits: 2 }) + ' m'; });
  canvas.addEventListener('click', e => {
    const b = canvas.getBoundingClientRect(), k = b.width / (W + 0.16);
    if (S.setGoal((e.clientX - b.left) / k - 0.08, (e.clientY - b.top) / k - 0.08)) paint();
  });
  frame.addEventListener('split', paint);
  addEventListener('resize', paint);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }).observe(canvas);
  root.sim = { S, paint };
  label(); paint();
})();
