(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;

  // The red line: camera on one side, what the machine computes on the other.
  document.querySelectorAll('.split').forEach(el => {
    const line = el.querySelector('.line');
    const [a, b] = line.querySelectorAll('.side');
    const set = v => {
      el.splitValue = clamp(v);
      el.style.setProperty('--n', el.splitValue * 100);
      const w = el.clientWidth, x = el.splitValue * w;
      line.classList.toggle('lo', x + 1 < a.offsetWidth);
      line.classList.toggle('hi', w - x + 1 < b.offsetWidth);
      line.setAttribute('aria-valuenow', Math.round(el.splitValue * 100));
      el.dispatchEvent(new Event('split'));
    };
    el.setSplit = set;
    const move = e => { const b = el.getBoundingClientRect(); el.touched = true; set((e.clientX - b.left) / b.width); };
    line.addEventListener('pointerdown', e => { if (e.button) return; line.setPointerCapture(e.pointerId); line.classList.add('on'); });
    line.addEventListener('pointermove', e => { if (line.hasPointerCapture(e.pointerId)) move(e); });
    ['pointerup', 'pointercancel'].forEach(n => line.addEventListener(n, () => line.classList.remove('on')));
    line.addEventListener('keydown', e => {
      const step = { ArrowLeft: -0.05, ArrowDown: -0.05, ArrowRight: 0.05, ArrowUp: 0.05, PageDown: -0.2, PageUp: 0.2 }[e.key];
      const to = e.key === 'Home' ? 0 : e.key === 'End' ? 1 : step && el.splitValue + step;
      if (to === undefined) return;
      e.preventDefault(); el.touched = true; set(to);
    });
    set(parseFloat(line.getAttribute('aria-valuenow')) / 100);
  });

  // Videos play only while they are on screen, and never on their own with reduced motion.
  const clips = document.querySelectorAll('video[data-auto]');
  if (clips.length && !still) {
    const seen = new IntersectionObserver(es => es.forEach(e => e.isIntersecting ? e.target.play().catch(() => {}) : e.target.pause()), { threshold: 0.4 });
    clips.forEach(v => seen.observe(v));
  }

  // Changing language keeps your place on the page.
  const KEEP = 'keep-place';
  document.querySelector('.lang').addEventListener('click', () => {
    try { sessionStorage.setItem(KEEP, scrollY / document.documentElement.scrollHeight); } catch {}
  });
  try {
    const place = +sessionStorage.getItem(KEEP);
    sessionStorage.removeItem(KEEP);
    if (place) scrollTo({ top: place * document.documentElement.scrollHeight, behavior: 'instant' });
  } catch {}

  const story = document.querySelector('.story');
  if (!story) return;
  const stage = story.querySelector('.stage'), canvas = stage.querySelector('canvas'), ctx = canvas.getContext('2d');
  const panels = [...story.querySelectorAll('.panel')], data = JSON.parse(stage.dataset.flight);
  const FW = 752, FH = 452, LAST = data.boxes.length - 1, frames = [];
  const LOCK = { body: [364, 203, 91, 122], face: [409, 215, 21, 26] };
  // One value per beat: the opening, then one per panel.
  const END = 3, KEY = { frame: [0, 16, 24, LAST], line: [0.7, 0.3, 0.06, 1] };
  // The last beat ends early, so the person is found by the time the panel says so.
  const at = (k, t) => { const i = Math.min(END - 1, Math.floor(t)), a = KEY[k]; return mix(a[i], a[i + 1], i === END - 1 ? clamp((t - i) / 0.8) : t - i); };
  // Where narrow screens look, by frame: Jorge, the object taken for a person, and Jorge again.
  const FOCUS = [[0, 467], [4.5, 509], [13.5, 488], [24, 340], [31.5, 426], [LAST, 409]];
  const focus = f => { let i = 0; while (i < FOCUS.length - 2 && FOCUS[i + 1][0] < f) i++; const [a, x] = FOCUS[i], [b, y] = FOCUS[i + 1]; return mix(x, y, clamp((f - a) / (b - a))); };
  const log = stage.querySelector('.log');
  let t = 0, seen = null, pos = 0, line = 0.7, last = 0, queued = false, intro = null, w = 0, h = 0, narrow = false, header = 0;

  const load = i => frames[i] ??= new Promise(done => {
    const im = new Image();
    im.src = data.src + String(i).padStart(2, '0') + '.webp';
    // Decoded ahead of time, so drawing it does not stall the scroll.
    im.decode().then(() => { frames[i].image = im; ask(); }, () => {}).then(done);
  });
  const nearest = i => {
    for (let d = 0; d <= LAST; d++) for (const j of [i - d, i + d]) if (frames[j]?.image) return j;
    return -1;
  };

  function measure() {
    narrow = innerWidth < 700;
    header = document.querySelector('header').offsetHeight;
    const d = Math.min(2, devicePixelRatio || 1);
    w = stage.clientWidth; h = stage.clientHeight;
    canvas.width = Math.round(w * d); canvas.height = Math.round(h * d);
    ctx.setTransform(d, 0, 0, d, 0, 0);
  }
  // A beat is reached when its panel comes to rest: over the picture, or on phones at the foot of the screen.
  function progress() {
    const from = story.getBoundingClientRect().top + scrollY - header, foot = header + 24 + h / 2;
    let v = 0, a = from;
    for (const p of panels) {
      const r = p.getBoundingClientRect(), b = scrollY + (narrow ? r.bottom - innerHeight + 16 : r.top + r.height / 2 - foot);
      if (scrollY < b) { v += clamp((scrollY - a) / (b - a)); break; }
      v++; a = b;
    }
    return still ? Math.round(v) : v;
  }
  function box([x, y, bw, bh], map, color, width, text) {
    const [X, Y, k] = map(x, y);
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.strokeRect(X, Y, bw * k, bh * k);
    if (!text) return;
    ctx.font = '600 15px Archivo, Arial, sans-serif';
    const tw = ctx.measureText(text).width + 12;
    // Below the box, or inside it when the box runs off the picture.
    const top = Math.min(Y + bh * k, h - 60);
    ctx.fillStyle = color; ctx.fillRect(X - width / 2, top, tw, 25);
    ctx.fillStyle = color === '#D9161B' ? '#fff' : '#111'; ctx.fillText(text, X + 6 - width / 2, top + 17);
  }
  function render(now) {
    queued = false;
    // The picture follows the scroll with a little inertia, so a mouse wheel does not make it jump.
    // It always comes to rest on a whole frame: a blend of two is only sharp while it moves.
    const dt = Math.min(64, now - last || 16), want = progress(), follow = still ? 1 : 1 - Math.exp(-dt / 130);
    last = now;
    t = seen === null || Math.abs(want - t) < 0.0015 ? want : t + (want - t) * follow;
    const goal = Math.round(at('frame', want));
    pos = seen === null || Math.abs(goal - pos) < 0.04 ? goal : pos + (goal - pos) * follow;
    seen = want;
    story.classList.toggle('moving', want > 0.02);
    if (stage.touched) line = stage.splitValue;
    else if (!intro) {
      // The handle never leaves the picture.
      const to = Math.min(at('line', t), 1 - 24 / w);
      line = Math.abs(to - line) < 0.001 ? to : line + (to - line) * follow;
      stage.setSplit(line);
      if (line !== to) ask();
    }
    if (t !== want || pos !== goal) ask();

    // Two neighbouring frames are mixed, which hides the steps between them.
    const lo = nearest(Math.floor(pos)), up = Math.ceil(pos), hi = up - lo === 1 && frames[up]?.image ? up : lo, f = Math.round(pos);
    if (lo < 0) return;
    const k = Math.max(w / FW, h / FH), sw = w / k, sh = h / k;
    const sx = clamp(focus(pos) - sw / 2, 0, FW - sw), sy = (FH - sh) / 2, x = stage.splitValue * w;
    const paint = top => {
      ctx.drawImage(frames[lo].image, sx, sy + top, sw, sh, 0, 0, w, h);
      if (hi === lo) return;
      ctx.globalAlpha = pos - Math.floor(pos);
      ctx.drawImage(frames[hi].image, sx, sy + top, sw, sh, 0, 0, w, h);
      ctx.globalAlpha = 1;
    };
    ctx.clearRect(0, 0, w, h);
    paint(0);
    ctx.save(); ctx.beginPath(); ctx.rect(x, 0, w - x, h); ctx.clip();
    paint(FH);
    const map = (a, b) => [(a - sx) * k, (b - sy) * k, k];
    if (t > 1.4 && f < LAST) data.boxes[f].forEach(b => box(b, map, '#F3F2EF', 2, data.person + ' ' + b[4].toFixed(1) + ' m'));
    ctx.restore();
    const found = f === LAST;
    if (found) { box(LOCK.face, map, '#D9161B', 2); box(LOCK.body, map, '#D9161B', 3, data.lock); }
    // Seconds of the original recording.
    log.textContent = `${found ? data.found : data.search}  ${(53 + (found ? 77 : f * 2) / 15).toFixed(1)} s`;
    log.classList.toggle('found', found);
    stage.classList.add('ready');
  }
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(render); } };

  addEventListener('scroll', () => { if (intro) line = stage.splitValue; stage.touched = false; intro = null; ask(); }, { passive: true });
  addEventListener('resize', () => { measure(); ask(); });
  stage.addEventListener('split', ask);
  measure();
  load(0).then(() => {
    if (still || scrollY > 40) return;
    // The line crosses the picture once on arrival.
    const start = performance.now(), run = intro = now => {
      if (intro !== run || stage.touched) { intro = null; return; }
      const p = clamp((now - start) / 2200), e = 1 - (1 - p) ** 4;
      stage.setSplit(p < 1 ? mix(1, 0.7, e) - 0.42 * Math.sin(Math.PI * e) : 0.7);
      if (p < 1) requestAnimationFrame(run); else { intro = null; line = 0.7; }
    };
    requestAnimationFrame(run);
  });
  const rest = async () => {
    const all = still ? KEY.frame : data.boxes.map((_, i) => i).sort((a, b) => (KEY.frame.includes(b) - KEY.frame.includes(a)) || a - b);
    for (let i = 0; i < all.length; i += 4) await Promise.all(all.slice(i, i + 4).map(load));
  };
  if (document.readyState === 'complete') rest(); else addEventListener('load', rest);
  ask();
})();
