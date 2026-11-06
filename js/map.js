// World map renderer: Web Mercator, wrap-around panning, great-circle routes, animated aircraft.
(function (root) {
  'use strict';
  const { AIRPORTS, AIRCRAFT_BY_ID } = root.DATA;
  const G = root.G;
  const DEG = Math.PI / 180;

  let canvas, ctx, W = 0, H = 0, dpr = 1;
  const view = { cx: 0.26, cy: 0.37, s: 1200 };
  let anim = null;
  let worldLo = null, worldHi = null;
  const pathCache = new Map();
  const floats = [];
  let planeHits = [], apHits = [];
  let handlers = {};
  const M = {
    view, hover: null, selected: null, pick: null, demandFrom: null, highlightRoute: null
  };

  // ---------- world geometry ----------
  function decode(T) {
    const [sx, sy] = T.s, [tx, ty] = T.t;
    const south = G.mercY(-84.9);
    const arcs = T.a.map(arc => {
      let x = 0, y = 0;
      const out = new Float64Array(arc.length * 2);
      for (let i = 0; i < arc.length; i++) {
        x += arc[i][0]; y += arc[i][1];
        out[i * 2] = (x * sx + tx + 180) / 360;
        out[i * 2 + 1] = G.mercY(y * sy + ty);
      }
      return out;
    });
    const use = new Uint16Array(arcs.length);
    const land = new Path2D();
    for (const [type, spec] of T.g) {
      const polys = type === 0 ? [spec] : spec;
      for (const poly of polys) for (const ring of poly) {
        let started = false, prev = 0, off = 0;
        for (const idx of ring) {
          const rev = idx < 0, ai = rev ? ~idx : idx, a = arcs[ai], n = a.length / 2;
          use[ai]++;
          for (let k = 0; k < n; k++) {
            if (k === 0 && started) continue;
            const j = rev ? n - 1 - k : k;
            let x = a[j * 2] + off;
            // keep rings that cross the antimeridian continuous
            if (started && x - prev > 0.5) { off -= 1; x -= 1; } else if (started && prev - x > 0.5) { off += 1; x += 1; }
            prev = x;
            if (!started) { land.moveTo(x, a[j * 2 + 1]); started = true; } else land.lineTo(x, a[j * 2 + 1]);
          }
        }
        land.closePath();
      }
    }
    const coast = new Path2D(), borders = new Path2D();
    const edge = (x, y, x2, y2) => (Math.abs(x - x2) < 1e-9 && (x < 1e-6 || x > 1 - 1e-6)) || (y >= south && y2 >= south);
    arcs.forEach((a, i) => {
      const p = use[i] > 1 ? borders : coast;
      const n = a.length / 2;
      p.moveTo(a[0], a[1]);
      for (let k = 1; k < n; k++) {
        if (edge(a[k * 2 - 2], a[k * 2 - 1], a[k * 2], a[k * 2 + 1]) || Math.abs(a[k * 2] - a[k * 2 - 2]) > 0.5) p.moveTo(a[k * 2], a[k * 2 + 1]);
        else p.lineTo(a[k * 2], a[k * 2 + 1]);
      }
    });
    return { land, coast, borders };
  }

  function routePath(a, b) {
    const k = G.pairKey(a, b);
    let c = pathCache.get(k);
    if (!c) {
      const lo = Math.min(a, b), hi = Math.max(a, b);
      const pts = G.gcPoints(lo, hi);
      const path = new Path2D();
      let minx = Infinity, maxx = -Infinity;
      for (let i = 0; i < pts.length; i += 2) {
        if (i === 0) path.moveTo(pts[0], pts[1]); else path.lineTo(pts[i], pts[i + 1]);
        minx = Math.min(minx, pts[i]); maxx = Math.max(maxx, pts[i]);
      }
      c = { lo, hi, pts, path, minx, maxx };
      pathCache.set(k, c);
    }
    return c;
  }
  // position along great circle from a to b at fraction t, plus heading
  function along(a, b, t) {
    const c = routePath(a, b);
    if (a !== c.lo) t = 1 - t;
    const n = c.pts.length / 2 - 1;
    const f = Math.max(0, Math.min(1, t)) * n;
    const i = Math.min(n - 1, Math.floor(f)), u = f - i;
    const x0 = c.pts[i * 2], y0 = c.pts[i * 2 + 1], x1 = c.pts[i * 2 + 2], y1 = c.pts[i * 2 + 3];
    let ang = Math.atan2(y1 - y0, x1 - x0);
    if (a !== c.lo) ang += Math.PI;
    return { x: x0 + (x1 - x0) * u, y: y0 + (y1 - y0) * u, ang };
  }

  // ---------- view math ----------
  const sMin = () => Math.max(W, H) * 1.0;
  const sMax = 600000;
  function clampView() {
    view.s = Math.max(sMin(), Math.min(sMax, view.s));
    const half = H / 2 / view.s;
    view.cy = Math.max(half, Math.min(1 - half, view.cy));
    view.cx = ((view.cx % 1) + 1) % 1;
  }
  const toSx = (x, k) => (x + k - view.cx) * view.s + W / 2;
  const toSy = y => (y - view.cy) * view.s + H / 2;
  function copies(minx, maxx) {
    const xl = view.cx - W / 2 / view.s, xr = view.cx + W / 2 / view.s;
    const out = [];
    for (let k = Math.floor(xl - maxx) ; k <= Math.ceil(xr - minx); k++) {
      if (maxx + k >= xl && minx + k <= xr) out.push(k);
    }
    return out;
  }
  function screenToWorld(sx, sy) { return { x: (sx - W / 2) / view.s + view.cx, y: (sy - H / 2) / view.s + view.cy }; }

  function flyTo(x, y, s, ms) {
    // choose the wrapped x closest to the current center
    let dx = x - view.cx; dx -= Math.round(dx);
    anim = { t0: performance.now(), ms: ms || 700, from: { ...view }, to: { cx: view.cx + dx, cy: y, s: s || view.s } };
  }
  function flyToAirport(i, s) { const a = AIRPORTS[i]; flyTo(a.mx, a.my, s || Math.max(view.s, 9000)); }

  // ---------- drawing ----------
  let css = {};
  function readCss() {
    const st = getComputedStyle(document.documentElement);
    const g = n => st.getPropertyValue(n).trim();
    css = {
      ocean: g('--ocean'), ocean2: g('--ocean-deep'), land: g('--land'), land2: g('--land-hi'), coast: g('--coast'), border: g('--border'),
      grid: g('--graticule'), ink: g('--ink'), dim: g('--ink-dim'), signal: g('--signal'), bad: g('--bad'), good: g('--good'), night: g('--night')
    };
  }

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    clampView();
  }

  function setWorldTransform(k) {
    ctx.setTransform(dpr * view.s, 0, 0, dpr * view.s, dpr * ((k - view.cx) * view.s + W / 2), dpr * (H / 2 - view.cy * view.s));
  }

  function nightPath() {
    const d = G.date();
    const start = Date.UTC(d.getUTCFullYear(), 0, 1);
    const doy = (d - start) / 864e5;
    let dec = -23.44 * Math.cos(2 * Math.PI / 365 * (doy + 10));
    if (Math.abs(dec) < 0.3) dec = dec < 0 ? -0.3 : 0.3;
    const hours = d.getUTCHours() + d.getUTCMinutes() / 60;
    const lonS = -15 * (hours - 12);
    const p = new Path2D();
    const tanD = Math.tan(dec * DEG);
    const pts = [];
    for (let lon = -180; lon <= 180; lon += 3) {
      const lat = Math.atan(-Math.cos((lon - lonS) * DEG) / tanD) / DEG;
      pts.push([(lon + 180) / 360, G.mercY(lat)]);
    }
    // night is around the pole opposite the sun's declination
    const capY = dec > 0 ? 1.0 : 0.0;
    p.moveTo(pts[0][0], capY);
    for (const [x, y] of pts) p.lineTo(x, y);
    p.lineTo(1, capY);
    p.closePath();
    return p;
  }

  function planeGlyph(size) {
    const s = size;
    const p = new Path2D();
    const pts = [[1, 0], [0.55, 0.08], [0.15, 0.1], [-0.1, 0.7], [-0.25, 0.7], [-0.1, 0.1], [-0.55, 0.09], [-0.72, 0.32], [-0.84, 0.32], [-0.78, 0.04], [-0.86, 0]];
    p.moveTo(pts[0][0] * s, pts[0][1] * s);
    for (let i = 1; i < pts.length; i++) p.lineTo(pts[i][0] * s, pts[i][1] * s);
    for (let i = pts.length - 2; i >= 1; i--) p.lineTo(pts[i][0] * s, -pts[i][1] * s);
    p.closePath();
    return p;
  }
  const glyphCache = new Map();
  function glyph(size) {
    const k = Math.round(size * 2);
    if (!glyphCache.has(k)) glyphCache.set(k, planeGlyph(k / 2));
    return glyphCache.get(k);
  }

  function minSizeVisible() {
    const s = view.s;
    if (s < 1600) return 4;
    if (s < 3200) return 3;
    if (s < 7000) return 2;
    return 1;
  }

  function draw(now) {
    if (anim) {
      const u = Math.min(1, (now - anim.t0) / anim.ms), e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      const ls = Math.log(anim.from.s) + (Math.log(anim.to.s) - Math.log(anim.from.s)) * e;
      view.cx = anim.from.cx + (anim.to.cx - anim.from.cx) * e;
      view.cy = anim.from.cy + (anim.to.cy - anim.from.cy) * e;
      view.s = Math.exp(ls);
      if (u >= 1) anim = null;
      clampView();
    }
    const s = G.state;
    if (!s) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, css.ocean2); grad.addColorStop(0.5, css.ocean); grad.addColorStop(1, css.ocean2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    const world = view.s < 2600 ? worldLo : worldHi;
    const ks = copies(-0.02, 1.02);
    // graticule
    for (const k of ks) {
      setWorldTransform(k);
      ctx.lineWidth = 1 / view.s;
      ctx.strokeStyle = css.grid;
      ctx.beginPath();
      for (let lon = -180; lon <= 180; lon += 15) { const x = (lon + 180) / 360; ctx.moveTo(x, 0); ctx.lineTo(x, 1); }
      for (let lat = -75; lat <= 75; lat += 15) { const y = G.mercY(lat); ctx.moveTo(0, y); ctx.lineTo(1, y); }
      ctx.stroke();
      ctx.fillStyle = css.land;
      ctx.fill(world.land, 'evenodd');
      ctx.lineWidth = 1.1 / view.s;
      ctx.strokeStyle = css.coast;
      ctx.stroke(world.coast);
      ctx.lineWidth = 0.8 / view.s;
      ctx.strokeStyle = css.border;
      ctx.stroke(world.borders);
    }
    // day/night
    const night = nightPath();
    for (const k of copies(0, 1)) { setWorldTransform(k); ctx.fillStyle = css.night; ctx.fill(night); }

    // rival routes
    if (s.settings.rivals) {
      ctx.globalAlpha = 0.28;
      for (const r of s.rivals) {
        if (!r.alive) continue;
        ctx.strokeStyle = r.color;
        for (const rt of r.routes) {
          const c = routePath(rt.a, rt.b);
          for (const k of copies(c.minx, c.maxx)) { setWorldTransform(k); ctx.lineWidth = 0.9 / view.s; ctx.stroke(c.path); }
        }
      }
      ctx.globalAlpha = 1;
    }
    // demand lines
    if (M.demandFrom !== null) {
      const from = M.demandFrom;
      const top = AIRPORTS.filter(a => a.i !== from).map(a => ({ i: a.i, d: G.marketDemand(from, a.i) })).sort((a, b) => b.d - a.d).slice(0, 14);
      const max = top[0] ? top[0].d : 1;
      ctx.setLineDash([]);
      for (const t of top) {
        const c = routePath(from, t.i);
        const allowed = G.routeAllowed(from, t.i);
        for (const k of copies(c.minx, c.maxx)) {
          setWorldTransform(k);
          ctx.lineWidth = (1 + 3 * t.d / max) / view.s;
          ctx.strokeStyle = allowed ? 'rgba(120, 220, 255, 0.55)' : 'rgba(160,160,170,0.25)';
          ctx.setLineDash([5 / view.s, 4 / view.s]);
          ctx.stroke(c.path);
        }
      }
      ctx.setLineDash([]);
    }
    // player routes
    const color = s.airline.color;
    for (const r of s.routes) {
      const c = routePath(r.a, r.b);
      const hl = M.highlightRoute === r.id;
      for (const k of copies(c.minx, c.maxx)) {
        setWorldTransform(k);
        ctx.strokeStyle = color;
        ctx.globalAlpha = hl ? 1 : 0.7;
        ctx.lineWidth = (hl ? 3.2 : 1.6) / view.s;
        ctx.stroke(c.path);
      }
    }
    ctx.globalAlpha = 1;
    // pick mode preview line
    if (M.pick && M.pick.from !== undefined && M.hover !== null && M.hover !== M.pick.from) {
      const c = routePath(M.pick.from, M.hover);
      for (const k of copies(c.minx, c.maxx)) {
        setWorldTransform(k);
        ctx.setLineDash([6 / view.s, 5 / view.s]);
        ctx.strokeStyle = color; ctx.lineWidth = 2 / view.s; ctx.stroke(c.path);
      }
      ctx.setLineDash([]);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawAirports();
    drawPlanes();
    drawFloats(now);
  }

  function drawAirports() {
    const s = G.state;
    const minSize = minSizeVisible();
    apHits = [];
    const labels = [];
    const t = performance.now() / 1000;
    const color = s.airline.color;
    for (const a of AIRPORTS) {
      const base = s.bases[a.i];
      const inPick = M.pick && M.pick.from !== undefined;
      const show = a.size >= minSize || base || M.selected === a.i || (inPick && a.size >= minSize - 1) || M.demandFrom === a.i;
      if (!show) continue;
      const y = toSy(a.my);
      if (y < -20 || y > H + 20) continue;
      for (const k of copies(a.mx, a.mx)) {
        const x = toSx(a.mx, k);
        if (x < -20 || x > W + 20) continue;
        const r = 1.6 + a.size * 0.65;
        const closed = G.closedAp(a.i);
        let allowed = true;
        if (inPick) allowed = G.routeAllowed(M.pick.from, a.i);
        ctx.globalAlpha = inPick && !allowed ? 0.35 : 1;
        if (base && base.hub) {
          ctx.fillStyle = color;
          ctx.beginPath(); ctx.moveTo(x, y - r - 2.5); ctx.lineTo(x + r + 2.5, y); ctx.lineTo(x, y + r + 2.5); ctx.lineTo(x - r - 2.5, y); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = css.ocean2; ctx.lineWidth = 1.2; ctx.stroke();
        } else {
          ctx.fillStyle = base ? color : (a.size >= 4 ? '#dfe7ea' : '#a9bcc4');
          ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = css.ocean2; ctx.lineWidth = 1; ctx.stroke();
        }
        if (closed) {
          ctx.strokeStyle = css.bad; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(x, y, r + 4 + Math.sin(t * 4) * 1.5, 0, Math.PI * 2); ctx.stroke();
        }
        if (M.selected === a.i || M.hover === a.i || (M.pick && M.pick.from === a.i)) {
          ctx.strokeStyle = css.ink; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(x, y, r + 5, 0, Math.PI * 2); ctx.stroke();
        }
        ctx.globalAlpha = 1;
        apHits.push({ x, y, i: a.i, r: Math.max(10, r + 6) });
        if (s.settings.labels) labels.push({ x, y, a, base, pri: (base ? 10 : 0) + a.size + (M.selected === a.i ? 20 : 0), r });
      }
    }
    // labels with simple collision avoidance
    labels.sort((p, q) => q.pri - p.pri);
    const taken = [];
    const showCity = view.s > 9000;
    for (const l of labels) {
      const text = showCity && (l.a.size >= 3 || l.base || view.s > 22000) ? `${l.a.code} ${l.a.city}` : l.a.code;
      ctx.font = `${l.base ? 600 : 500} 11px ${root.FONT_MONO}`;
      const w = ctx.measureText(text).width;
      const bx = l.x + l.r + 4, by = l.y - 7, bw = w + 6, bh = 14;
      if (taken.some(b => bx < b.x + b.w && bx + bw > b.x && by < b.y + b.h && by + bh > b.y)) continue;
      taken.push({ x: bx, y: by, w: bw, h: bh });
      ctx.fillStyle = 'rgba(6, 18, 26, 0.72)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = l.base ? G.state.airline.color : css.ink;
      ctx.fillText(text, bx + 3, by + 10.5);
      if (taken.length > 140) break;
    }
  }

  function drawPlanes() {
    const s = G.state;
    planeHits = [];
    const zoomBoost = Math.min(1.6, Math.max(0.8, Math.log2(view.s / 1500) * 0.25 + 0.9));
    // rival aircraft (cosmetic, computed from time)
    if (s.settings.rivals) {
      ctx.globalAlpha = 0.8;
      for (const r of s.rivals) {
        if (!r.alive) continue;
        ctx.fillStyle = r.color;
        for (const rt of r.routes) {
          const t = AIRCRAFT_BY_ID[rt.type];
          const d = G.dist(rt.a, rt.b);
          const fh = G.flightHours(t, d), th = 0.35 + t.seats * 0.0045;
          const cyc = 2 * (fh + th);
          for (let n = 0; n < rt.n; n++) {
            const ph = ((s.time / cyc) + rt.ph + n / rt.n) % 1;
            const leg = ph * cyc;
            let from, to, u;
            if (leg < fh) { from = rt.a; to = rt.b; u = leg / fh; }
            else if (leg < fh + th) continue;
            else if (leg < 2 * fh + th) { from = rt.b; to = rt.a; u = (leg - fh - th) / fh; }
            else continue;
            const p = along(from, to, u);
            const g = glyph(4.5 * zoomBoost);
            const y = toSy(p.y);
            if (y < -10 || y > H + 10) continue;
            for (const k of copies(p.x, p.x)) {
              const x = toSx(p.x, k);
              if (x < -10 || x > W + 10) continue;
              ctx.setTransform(dpr, 0, 0, dpr, dpr * x, dpr * y);
              ctx.rotate(p.ang);
              ctx.fill(g);
            }
          }
        }
      }
      ctx.globalAlpha = 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    const color = s.airline.color;
    for (const p of s.planes) {
      if (p.st !== 'fly') continue;
      const t = AIRCRAFT_BY_ID[p.t];
      const pos = along(p.from, p.to, p.prog);
      const size = (5.5 + Math.min(6, t.seats / 70)) * zoomBoost;
      const g = glyph(size);
      const y = toSy(pos.y);
      if (y < -20 || y > H + 20) continue;
      for (const k of copies(pos.x, pos.x)) {
        const x = toSx(pos.x, k);
        if (x < -20 || x > W + 20) continue;
        ctx.setTransform(dpr, 0, 0, dpr, dpr * x, dpr * y);
        ctx.rotate(pos.ang);
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.translate(1.5, 2);
        ctx.fill(g);
        ctx.translate(-1.5, -2);
        ctx.fillStyle = p.kind === 'ferry' ? '#c9d3d8' : color;
        ctx.fill(g);
        if (M.selected === 'p' + p.id) {
          ctx.strokeStyle = css.ink; ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.arc(0, 0, size + 5, 0, Math.PI * 2); ctx.stroke();
        }
        planeHits.push({ x, y, id: p.id, r: size + 6 });
      }
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function addFloat(ap, text, good) {
    if (floats.length > 40) return;
    const a = AIRPORTS[ap];
    floats.push({ x: a.mx, y: a.my, text, good, born: performance.now(), jitter: (Math.random() - 0.5) * 14 });
  }
  function drawFloats(now) {
    ctx.font = `600 11px ${root.FONT_MONO}`;
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      const age = (now - f.born) / 1600;
      if (age >= 1) { floats.splice(i, 1); continue; }
      const y = toSy(f.y) - 12 - age * 26;
      for (const k of copies(f.x, f.x)) {
        const x = toSx(f.x, k) + f.jitter;
        ctx.globalAlpha = 1 - age * age;
        ctx.fillStyle = 'rgba(4,14,20,0.8)';
        const w = ctx.measureText(f.text).width;
        ctx.fillRect(x - w / 2 - 3, y - 10, w + 6, 14);
        ctx.fillStyle = f.good ? css.good : css.bad;
        ctx.fillText(f.text, x - w / 2, y + 1);
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---------- input ----------
  const pointers = new Map();
  let drag = null, pinch = null, moved = 0;
  function hitTest(sx, sy) {
    let best = null, bd = Infinity;
    for (const h of planeHits) { const d = Math.hypot(h.x - sx, h.y - sy); if (d < h.r && d < bd) { bd = d; best = { type: 'plane', id: h.id }; } }
    if (best) return best;
    for (const h of apHits) { const d = Math.hypot(h.x - sx, h.y - sy); if (d < h.r && d < bd) { bd = d; best = { type: 'ap', id: h.i }; } }
    return best;
  }
  function zoomAt(sx, sy, factor) {
    const before = screenToWorld(sx, sy);
    view.s *= factor;
    clampView();
    const after = screenToWorld(sx, sy);
    view.cx += before.x - after.x;
    view.cy += before.y - after.y;
    clampView();
  }
  function onDown(e) {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    anim = null;
    if (pointers.size === 1) { drag = { x: e.offsetX, y: e.offsetY, cx: view.cx, cy: view.cy }; moved = 0; }
    else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: view.s, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      drag = null; moved = 99;
    }
  }
  function onMove(e) {
    const p = pointers.get(e.pointerId);
    if (p) { p.x = e.offsetX; p.y = e.offsetY; }
    if (pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const target = pinch.s * d / pinch.d;
      zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, target / view.s);
      return;
    }
    if (drag) {
      const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y;
      moved = Math.max(moved, Math.hypot(dx, dy));
      if (moved > 4) {
        view.cx = drag.cx - dx / view.s;
        view.cy = drag.cy - dy / view.s;
        clampView();
        canvas.style.cursor = 'grabbing';
      }
      return;
    }
    if (e.pointerType === 'mouse') {
      const h = hitTest(e.offsetX, e.offsetY);
      const ap = h && h.type === 'ap' ? h.id : null;
      M.hover = ap;
      canvas.style.cursor = h ? 'pointer' : 'grab';
      if (handlers.hover) handlers.hover(h, e.clientX, e.clientY);
    }
  }
  function onUp(e) {
    pointers.delete(e.pointerId);
    canvas.style.cursor = 'grab';
    if (pointers.size < 2) pinch = null;
    if (drag && moved <= 4) {
      const h = hitTest(e.offsetX, e.offsetY);
      if (handlers.click) handlers.click(h, e.clientX, e.clientY);
    }
    if (pointers.size === 0) drag = null;
    else if (pointers.size === 1) { const [q] = [...pointers.values()]; drag = { x: q.x, y: q.y, cx: view.cx, cy: view.cy }; }
  }
  function onWheel(e) {
    e.preventDefault();
    anim = null;
    const f = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0018));
    zoomAt(e.offsetX, e.offsetY, f);
  }

  function init(el, h) {
    canvas = el;
    ctx = canvas.getContext('2d');
    handlers = h || {};
    readCss();
    worldLo = decode(root.WORLD_LO);
    worldHi = decode(root.WORLD_HI);
    resize();
    window.addEventListener('resize', resize);
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('pointerleave', () => { M.hover = null; if (handlers.hover) handlers.hover(null); });
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('dblclick', e => zoomAt(e.offsetX, e.offsetY, 2));
  }

  Object.assign(M, { init, draw, resize, flyTo, flyToAirport, addFloat, zoomAt, routePath, readCss,
    zoomBy: f => zoomAt(W / 2, H / 2, f), size: () => ({ W, H }) });
  root.MapView = M;
})(window);
