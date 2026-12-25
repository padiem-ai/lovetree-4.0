'use strict';
// 전체 지도의 자리 잡기(자세히). 원본 시험판 v7-1 의 app.js 985 ~ 1525 · 1676 ~ 1704 를 숫자까지 그대로 옮겼다.
// 원본의 이름(view · cards · whys …)은 맨 위에서 이 화면의 것으로 이어 준다. 끌어 옮기는 일은 sort.js 가 맡아 drag 는 언제나 비어 있다.
const DeepMap=(()=>{
  var SVGNS = 'http://www.w3.org/2000/svg', NEWKEY = '\u0001', RX_LEAF = 2, drag = null, measPath = null, twigCache = new Map(), autoFold = { tree: null, set: new Set() };
  var BODY = 92, TAB = 38, LINE = 24, view = { fold: {} }, cards = new Map(), whys = new Map(), opened = new Set(), treeId = '', z = 1, tall = new Set(), mobileNow = false;
  function tree() { return { id: treeId }; }
  function zoom() { return z; }
  function trayCover() { return 0; }
  function sizeF() { return 1; }
  function noteState(m) { return opened.has(m.id) ? 'o' : 'f'; }
  function noteTab(m) { return m && m.note ? TAB : 0; }
  // 펼친 쪽지는 여섯 줄까지 보인다.
  function noteH(m, w) { return !m || !m.note ? 0 : noteState(m) === 'o' ? TAB + 16 + LINE * Math.min(6, Math.max(1, m.note.split('\n').reduce(function (n, l) { return n + Math.max(1, Math.ceil(l.length * 15.2 / Math.max(80, w - 28))); }, 0))) : TAB; }
  function measureBody() { return { body: BODY, tools: 0, tab: TAB }; }
  function center(r) { return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; }
  function hit(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }
  function distPointSeg(p, a, b) { var dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy || 1, t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l, 0, 1); return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); }
  function exitT(from, to, shape) {
    var dx = to.x - from.x, dy = to.y - from.y, len = Math.hypot(dx, dy) || 1;
    if (shape.r != null) return Math.min(1, shape.r / len);
    return Math.min(1, Math.min(dx ? (shape.w / 2) / Math.abs(dx) : Infinity, dy ? (shape.h / 2) / Math.abs(dy) : Infinity));
  }
  function colorOf(S, id) { return S.byId.get(id).color; }
  function bundleKey(m) { return m.mood || ''; }
  function bundleList(S) { var map = new Map(), out = []; S.sorted.forEach(function (m) { var k = bundleKey(m), b = map.get(k); if (!b) { b = { key: k, name: k, ids: [] }; map.set(k, b); out.push(b); } b.ids.push(m.id); }); return out; }
  // 재생 중인 카드는 그 자리에서 커진다. 세로 영상은 세로로 커진다. 재생기는 늘 가로 358 · 세로 200 이상.
  function playSize(pm, w0, vw, vh, rem, bodyH, toolsH, maxW) {
    var lim = maxW || Infinity, nh = noteH(pm, Math.min(w0 * 1.7, vw * 0.5, lim));
    if (pm.tall) { var h1 = Math.max(400, vh - 2 * rem - bodyH - nh), wv = Math.min(Math.max(225, h1 * 9 / 16), lim); return { w: wv, h: wv * 16 / 9 + bodyH + noteH(pm, wv) }; }
    var w1 = Math.max(Math.min(w0, lim), Math.min(Math.max(w0 * 1.7, vw * 0.44), vw * 0.5, lim, (vh - 2 * rem - bodyH - nh) * 16 / 9));
    w1 = Math.max(w1, Math.min(lim, 358));
    return { w: w1, h: w1 * 9 / 16 + bodyH + noteH(pm, w1) };
  }
  function superPts(rx, ry, p) {
    var S = 720, xs = [], ys = [], cum = [0], i, e = 2 / (p || 2);
    for (i = 0; i <= S; i++) {
      var a = -Math.PI / 2 + 2 * Math.PI * i / S, c = Math.cos(a), sn = Math.sin(a);
      xs.push(rx * (c < 0 ? -1 : 1) * Math.pow(Math.abs(c), e)); ys.push(ry * (sn < 0 ? -1 : 1) * Math.pow(Math.abs(sn), e));
      if (i) cum.push(cum[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]));
    }
    return { xs: xs, ys: ys, cum: cum, L: cum[S], S: S };
  }
  function ringAt(g, f) {
    f = f % 1; if (f < 0) f += 1;
    var s = f * g.L, lo = 0, hi = g.S;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (g.cum[mid] < s) lo = mid + 1; else hi = mid; }
    var j = Math.max(1, lo), sg = g.cum[j] - g.cum[j - 1] || 1, w = (s - g.cum[j - 1]) / sg;
    return { x: g.xs[j - 1] + (g.xs[j] - g.xs[j - 1]) * w, y: g.ys[j - 1] + (g.ys[j] - g.ys[j - 1]) * w };
  }
  function ringPts(ws, rx, ry, frac, p) {
    var g = superPts(rx, ry, p), n = ws.length, sum = 0, acc = 0, pts = [], k;
    for (k = 0; k < n; k++) sum += ws[k];
    for (k = 0; k < n; k++) { pts.push(ringAt(g, (acc + ws[k] / 2 - ws[0] / 2) / sum + frac / n)); acc += ws[k]; }
    return pts;
  }
  function makeRoom(rects, pid, heart, CW, CH, rem) {
    var P = rects.get(pid), gap = 0.9 * rem, pc = center(P), placed = [P], others = [], padX = rem, padY = 0.6 * rem;
    var hr = { x: heart.cx - heart.r - 0.3 * rem, y: heart.cy - heart.r - 0.3 * rem, w: 2 * heart.r + 0.6 * rem, h: 2 * heart.r + 0.6 * rem };
    rects.forEach(function (r, id) { if (id !== pid) others.push(r); });
    others.sort(function (a, b) { var ca = center(a), cb = center(b); return Math.hypot(ca.x - pc.x, ca.y - pc.y) - Math.hypot(cb.x - pc.x, cb.y - pc.y); });
    function over(a, b) { return a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y; }
    function outCost(x, y, r) { return Math.max(0, padX - x) + Math.max(0, x + r.w - (CW - padX)) + Math.max(0, padY - y) + Math.max(0, y + r.h - (CH - padY)); }
    others.forEach(function (r) {
      var movedR = false;
      for (var it = 0; it < 14; it++) {
        var o = null, i;
        for (i = 0; i < placed.length && !o; i++) if (over(r, placed[i])) o = placed[i];
        if (!o && movedR && over(r, hr)) o = hr;
        if (!o) break;
        var rc = center(r), dx = rc.x - pc.x, dy = rc.y - pc.y;
        var nx = dx >= 0 ? o.x + o.w + gap : o.x - gap - r.w, ny = dy >= 0 ? o.y + o.h + gap : o.y - gap - r.h;
        var costX = Math.abs(nx - r.x) + 1.5 * outCost(nx, r.y, r), costY = Math.abs(ny - r.y) + 1.5 * outCost(r.x, ny, r);
        if (costX <= costY) r.x = nx; else r.y = ny;
        movedR = true;
      }
      placed.push(r);
    });
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    rects.forEach(function (r) { minX = Math.min(minX, r.x); minY = Math.min(minY, r.y); maxX = Math.max(maxX, r.x + r.w); maxY = Math.max(maxY, r.y + r.h); });
    var sx = minX < padX ? padX - minX : 0, sy = minY < padY ? padY - minY : 0;
    if (sx || sy) rects.forEach(function (r) { r.x += sx; r.y += sy; });
    return { dx: sx, dy: sy, W: Math.max(CW + sx, Math.ceil(maxX + sx + padX)), H: Math.max(CH + sy, Math.ceil(maxY + sy + padY)) };
  }
  function layoutDesktop(S, n, W, H, rem, anyWhy, pm) {
    var pb = measureBody(rem), bodyH = pb.body;
    var R = clamp(Math.min(W, H) * 0.11, 4.6 * rem, 7 * rem);
    var padX = 1.4 * rem, padY = 1.0 * rem, gapX = 2.2 * rem, gapY = 2.4 * rem, hGap = (anyWhy ? 4.2 : 3.2) * rem;
    var fs = S.ring.map(function (id) { return sizeF(S.byId.get(id).size || 'm'); }), fmax = Math.max.apply(null, fs);
    var cwMax = Math.min(W * 0.27, 31 * rem, W * 0.4 / fmax), cwMin = Math.min(13 * rem, cwMax);
    var SHAPES = [2, 2.6, 3.4, 4.6, 6.5], FRACS = n === 1 ? [0.25] : [-0.5, 0];
    var HYS = n < 3 ? [0] : [0, -0.05 * H, 0.05 * H, -0.1 * H, 0.1 * H];   /* 하트를 위아래로 조금 옮기면 카드가 더 커지는 경우가 있다 */
    var anyNote = S.ring.some(function (id) { var m0 = S.byId.get(id); return !!m0.note && noteState(m0) !== 'd'; });
    /* 배치는 쪽지를 접은 높이로 잡는다 — 쪽지를 펴고 접을 때마다 지도가 다시 짜이지 않게. 펼친 만큼은 아래에서 따로 늘린다. */
    function sizes(cw) { return fs.map(function (f, i) { var w = cw * f; return { w: w, h: w * 9 / 16 + bodyH + noteTab(S.byId.get(S.ring[i])) }; }); }
    function maxH(sz) { var h = 0; sz.forEach(function (s) { if (s.h > h) h = s.h; }); return h; }
    function clash(pts, sz, hy) {
      for (var i = 0; i < pts.length; i++) {
        var a = pts[i], sa = sz[i];
        if (Math.hypot(Math.max(Math.abs(a.x) - sa.w / 2, 0), Math.max(Math.abs(a.y - hy) - sa.h / 2, 0)) < R + hGap) return true;
        for (var j = i + 1; j < pts.length; j++) {
          var b = pts[j], sb = sz[j];
          if (Math.abs(a.x - b.x) < (sa.w + sb.w) / 2 + gapX - 0.5 && Math.abs(a.y - b.y) < (sa.h + sb.h) / 2 + gapY - 0.5) return true;
        }
      }
      return false;
    }
    function test(cw, RX, RY, p, fr, hy, sz) {
      if (RX <= 0 || RY <= 0) return null;
      sz = sz || sizes(cw);
      var pts = ringPts(sz.map(function (s) { return s.w; }), RX, RY, fr, p);
      return clash(pts, sz, hy) ? null : { pts: pts, sz: sz, cw: cw, hy: hy };
    }
    function full(cw, t, p, fr, hy) { var sz = sizes(cw), w = cw * fmax, h = maxH(sz); return test(cw, (W / 2 - w / 2 - padX) * t, (H / 2 - h / 2 - padY) * t, p, fr, hy, sz); }
    /* 카드가 많을 때: 하트 둘레를 바둑판처럼 촘촘히 채운다. 칸 수(가로×세로)는 남는 칸이 가장 적은 것으로 고르고,
       하트에서 먼 모서리 칸부터 비운다. 놓는 차례는 시계 방향이다. */
    function grid(cw, limit) {
      var sz = sizes(cw), cwc = cw * fmax, ch = cwc * 9 / 16 + bodyH + (anyNote ? pb.tab : 0), gy = anyWhy ? Math.max(gapY, 3.3 * rem) : gapY, px = cwc + gapX, py = ch + gy, padT = anyWhy ? Math.max(padY, 3.3 * rem) : padY;
      function cellsOf(cols, rows) {
        var out = [], c, r0;
        for (r0 = 0; r0 < rows; r0++) for (c = 0; c < cols; c++) {
          var x = (c - (cols - 1) / 2) * px, y = (r0 - (rows - 1) / 2) * py;
          if (Math.hypot(Math.max(Math.abs(x) - cwc / 2, 0), Math.max(Math.abs(y) - ch / 2, 0)) < R + hGap) continue;      /* 하트 자리 */
          out.push({ x: x, y: y, row: r0, d: Math.hypot(x / (cols * px), y / (rows * py)), a: (Math.atan2(x, -y) + 2 * Math.PI) % (2 * Math.PI) });
        }
        return out;
      }
      var maxC = limit ? Math.floor((W - 2 * padX + gapX) / px) : 26, maxR = limit ? Math.floor((H - 2 * padT + gy) / py) : 18, bestG = null, cols, rows;
      for (cols = 2; cols <= maxC; cols++) for (rows = 2; rows <= maxR; rows++) {
        if (cols * rows < n) continue;
        var cs = cellsOf(cols, rows); if (cs.length < n) continue;
        var w0 = cols * px - gapX + 2 * padX, h0 = rows * py - gy + 2 * padT, over = Math.max(w0 / W, h0 / H, 1), waste = cs.length - n;
        var score = limit ? waste * 10 + Math.abs(w0 / W - h0 / H) : over * 1000 + waste;
        if (!bestG || score < bestG.score) bestG = { score: score, cells: cs, rows: rows };
      }
      if (!bestG) return null;
      var cells = bestG.cells.sort(function (p, q) { return p.d - q.d || p.a - q.a; }).slice(0, n).sort(function (p, q) { return p.a - q.a || p.d - q.d; });
      cells.forEach(function (c, i) { c.y = c.y - ch / 2 + sz[i].h / 2; });      /* 같은 줄의 카드는 윗선을 맞춘다 */
      if (clash(cells, sz, 0)) return null;
      if (limit) { var myL = 0; cells.forEach(function (c, i) { myL = Math.max(myL, Math.abs(c.y) + sz[i].h / 2); }); if (2 * (myL + padT) > H + 1) return null; }
      return { pts: cells, sz: sz, cw: cw, hy: 0, grid: true, gy: gy, padT: padT };
    }
    var best = null, fit = null, t, r, CW = W, CH = H;
    HYS.forEach(function (hy) {
      if (Math.abs(hy) + R + padY > H / 2) return;
      SHAPES.forEach(function (p) {
        FRACS.forEach(function (fr) {
          if (!full(cwMin, 1, p, fr, hy)) return;
          var lo = cwMin, hi = cwMax, k, mid;
          if (full(hi, 1, p, fr, hy)) lo = hi;
          else for (k = 0; k < 9; k++) { mid = (lo + hi) / 2; if (full(mid, 1, p, fr, hy)) lo = mid; else hi = mid; }
          if (!best || lo > best.cw * 1.04) best = { cw: lo, p: p, fr: fr, hy: hy };   /* 비슷하면 하트는 가운데, 고리는 더 둥글게 */
        });
      });
    });
    if (best) {
      best.cw = Math.floor(best.cw);
      for (t = 0.3; t <= 1.0001 && !fit; t += 0.02) {      /* 맞는 것 중 가장 오붓한 고리 */
        r = full(best.cw, t, best.p, best.fr, best.hy);
        if (r) fit = full(best.cw, Math.min(1, t * 1.1), best.p, best.fr, best.hy) || r;
      }
      if (fit) fit.fits = true;
    }
    if (!fit && n > 3) {
      var cwm = Math.min(11.5 * rem, cwMin), g1 = grid(cwm, true);
      if (g1) {                                            /* 한 화면에 들어간다 → 카드를 키울 수 있는 만큼 키운다 */
        fit = g1;
        var lo2 = cwm, hi2 = cwMin, it, mid2;
        for (it = 0; it < 6 && hi2 - lo2 > 2; it++) { mid2 = (lo2 + hi2) / 2; r = grid(mid2, true); if (r) { lo2 = mid2; fit = r; } else hi2 = mid2; }
        fit.fits = true;
      } else {                                             /* 안 들어가면 판을 넓힌다(끌거나 줄여서 본다) */
        fit = grid(cwm, false);
        if (fit) {
          var mx = 0, my = 0, slim = anyWhy ? 2.7 * rem : 0.4 * rem;
          fit.pts.forEach(function (p, i) { mx = Math.max(mx, Math.abs(p.x) + fit.sz[i].w / 2); my = Math.max(my, Math.abs(p.y) + fit.sz[i].h / 2); });
          CW = 2 * mx + 0.8 * rem <= W ? W : Math.ceil(2 * (mx + padX));          /* 조금만 넘치면 가장자리 여백을 줄여 화면에 맞춘다 */
          CH = 2 * (my + slim) <= H ? H : Math.ceil(2 * (my + fit.padT));
          fit.fits = CW <= W && CH <= H;
        }
      }
    }
    if (!fit) {                                            /* 그래도 안 되면 아래로만 길어진다 */
      for (var k3 = 1.1; k3 < 14 && !fit; k3 += 0.1) {
        CH = Math.ceil(H * k3);
        for (var q2 = 0; q2 < FRACS.length && !fit; q2++) { var szq = sizes(cwMin), wq = cwMin * fmax, hq = maxH(szq); fit = test(cwMin, W / 2 - wq / 2 - padX, CH / 2 - hq / 2 - padY, 6.5, FRACS[q2], 0, szq); }
      }
      if (!fit) { CH = H; var sz0 = sizes(cwMin); fit = { pts: ringPts(sz0.map(function (s) { return s.w; }), Math.max(10, W / 2 - cwMin / 2 - padX), Math.max(10, H / 2 - cwMin / 2 - padY), -0.5, 6.5), sz: sz0, cw: cwMin, hy: 0 }; }
      fit.fits = false;
    }
    var ox = CW / 2 - (n === 1 ? fit.pts[0].x / 2 : 0), oy = CH / 2, cx = ox, cy = oy + (fit.hy || 0), rects = new Map();
    S.ring.forEach(function (id, k) { rects.set(id, { x: ox + fit.pts[k].x - fit.sz[k].w / 2, y: oy + fit.pts[k].y - fit.sz[k].h / 2, w: fit.sz[k].w, h: fit.sz[k].h }); });
    /* 펼친 쪽지: 그 카드만 길어진다. 하트 위쪽 카드는 위로, 아래쪽 카드는 아래로 길어지고, 그 길에 놓인 카드는 그만큼 밀려난다. */
    var grown = false, fitBefore = !!fit.fits, mgx = 0.5 * rem, mgy = 0.9 * rem, upG = [], dnG = [];
    S.ring.forEach(function (id) {
      var rc = rects.get(id), m0 = S.byId.get(id), d = noteH(m0, rc.w) - noteTab(m0), up = rc.y + rc.h / 2 < cy - 1;
      if (d > 0.5) {
        grown = true;
        if (up) {       /* 위쪽 카드라도 바로 아래가 비어 있으면(하트 · 다른 카드에 닿지 않으면) 아래로 길어진다. 그러면 아무것도 밀리지 않는다. */
          var nx = rc.x + rc.w / 2, ny = rc.y + (rc.h + d) / 2, free = Math.hypot(Math.max(Math.abs(nx - cx) - rc.w / 2, 0), Math.max(Math.abs(ny - cy) - (rc.h + d) / 2, 0)) >= R + 0.8 * rem;
          if (free) rects.forEach(function (o2, id2) { if (id2 !== id && free && rc.x < o2.x + o2.w + mgx && rc.x + rc.w + mgx > o2.x && rc.y < o2.y + o2.h && rc.y + rc.h + d + mgy > o2.y) free = false; });
          if (free) up = false; else rc.y -= d;
        }
        rc.h += d;
      }
      (up ? upG : dnG).push(rc);
    });
    if (grown) {
      var overX = function (a, b) { return a.x < b.x + b.w + mgx && a.x + a.w + mgx > b.x; }, gi, gj, ga, gb;
      dnG.sort(function (a, b) { return a.y - b.y; });
      for (gj = 0; gj < dnG.length; gj++) for (gi = 0; gi < gj; gi++) { ga = dnG[gi]; gb = dnG[gj]; if (overX(ga, gb) && ga.y < gb.y && ga.y + ga.h + mgy > gb.y) gb.y = ga.y + ga.h + mgy; }
      upG.sort(function (a, b) { return (b.y + b.h) - (a.y + a.h); });
      for (gj = 0; gj < upG.length; gj++) for (gi = 0; gi < gj; gi++) { ga = upG[gi]; gb = upG[gj]; if (overX(ga, gb) && gb.y + gb.h <= ga.y + ga.h && gb.y + gb.h + mgy > ga.y) gb.y = ga.y - mgy - gb.h; }
      var topE = Infinity, botE = -Infinity, padE = fit.padT || padY;
      rects.forEach(function (rc) { topE = Math.min(topE, rc.y); botE = Math.max(botE, rc.y + rc.h); });
      var dyE = topE < padE ? padE - topE : 0;
      if (dyE) { rects.forEach(function (rc) { rc.y += dyE; }); cy += dyE; oy += dyE; CH += dyE; botE += dyE; }
      if (botE + padE > CH) CH = Math.ceil(botE + padE);
      if (CH > H) fit.fits = false;
    }
    /* 재생 중인 카드는 그 자리에서 커진다. 커진 카드에 덮이는 이웃 카드는 옆으로 비켜 준다(4차). */
    if (pm && rects.has(pm.id)) {
      var zz = zoom(), r0 = rects.get(pm.id), ps = playSize(pm, r0.w, Math.min(CW, W / zz), Math.min(CH, H / zz), rem, bodyH, pb.tools);
      var maxX = Math.max(rem, CW - ps.w - rem), dw = trayCover();
      if (dw > 0 && CW * zz <= W + 1) maxX = Math.max(rem, Math.min(maxX, (W - dw) / zz - ps.w - 0.6 * rem));      /* 열린 쪽지 서랍 밑으로 들어가지 않게 */
      rects.set(pm.id, { x: clamp(r0.x + r0.w / 2 - ps.w / 2, rem, maxX), y: clamp(r0.y + r0.h / 2 - ps.h / 2, 0.6 * rem, Math.max(0.6 * rem, CH - ps.h - 0.6 * rem)), w: ps.w, h: ps.h });
      var mr = makeRoom(rects, pm.id, { cx: cx, cy: cy, r: R }, CW, CH, rem);
      cx += mr.dx; cy += mr.dy; CW = mr.W; CH = mr.H;
      if (CW > W || CH > H) fit.fits = false;
    }
    var heart = { cx: cx, cy: cy, r: R };

    /* 굵은 가지: 하트 → 카드(카드마다 색이 다르다). 말풍선은 그 가지 위에 놓는다. */
    var links = [], bubbles = new Map(), placed = [], obstacles = [], H0 = { x: cx, y: cy };
    rects.forEach(function (rc) { obstacles.push(rc); });
    function placeBubble(M, bw, bh, near) {
      var mg = near ? 3 : 6;
      function ok(x, y) {
        var b = { x: x - bw / 2 - mg, y: y - bh / 2 - mg, w: bw + 2 * mg, h: bh + 2 * mg }, i;
        if (b.x < 6 || b.y < 6 || b.x + b.w > CW - 6 || b.y + b.h > CH - 6) return false;
        for (i = 0; i < obstacles.length; i++) if (hit(b, obstacles[i])) return false;
        for (i = 0; i < placed.length; i++) if (hit(b, placed[i])) return false;
        if (Math.hypot(Math.max(Math.abs(x - cx) - bw / 2 - 6, 0), Math.max(Math.abs(y - cy) - bh / 2 - 6, 0)) < R) return false;
        return true;
      }
      for (var rr = 0; rr <= (near || 300); rr += near ? 6 : 12) {
        for (var k = 0, steps = rr ? 28 : 1; k < steps; k++) {
          var a = k * 2 * Math.PI / steps, x = M.x + rr * Math.cos(a), y = M.y + rr * Math.sin(a);
          if (ok(x, y)) return { x: x, y: y };
        }
      }
      return near ? null : { x: M.x, y: M.y };
    }
    function curve(P0, T, P2, tm) {      /* P0 에서 P2 로, 비율 tm 에서 T 를 지나는 굽은 선 */
      var k2 = 2 * tm * (1 - tm);
      var C = { x: (T.x - (1 - tm) * (1 - tm) * P0.x - tm * tm * P2.x) / k2, y: (T.y - (1 - tm) * (1 - tm) * P0.y - tm * tm * P2.y) / k2 };
      return 'M' + P0.x.toFixed(1) + ' ' + P0.y.toFixed(1) + ' Q' + C.x.toFixed(1) + ' ' + C.y.toFixed(1) + ' ' + P2.x.toFixed(1) + ' ' + P2.y.toFixed(1);
    }
    S.pre.forEach(function (id) {
      var rc = rects.get(id), P2 = center(rc), dx = P2.x - cx, dy = P2.y - cy, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
      var t0 = exitT(H0, P2, { r: R }), t1 = 1 - exitT(P2, H0, rc);
      var tm = t1 > t0 ? clamp(t0 + (t1 - t0) * 0.58, 0.15, 0.85) : 0.5;
      var sg = S.idx.get(id) % 2 ? 1 : -1, off = Math.min(len * 0.06, 1.3 * rem);
      var M = { x: cx + dx * tm + nx * sg * off, y: cy + dy * tm + ny * sg * off }, T = M, w = whys.get(id);
      if (w && fit.grid) {
        w.classList.add('one'); w.style.maxWidth = Math.floor(rc.w + gapX * 0.4) + 'px';
        var bw1 = w.offsetWidth, bh1 = w.offsetHeight, B = placeBubble({ x: P2.x, y: rc.y - fit.gy / 2 }, bw1, bh1, 1.2 * rem);
        if (B) { placed.push({ x: B.x - bw1 / 2, y: B.y - bh1 / 2, w: bw1, h: bh1 }); bubbles.set(id, { x: B.x - bw1 / 2, y: B.y - bh1 / 2 }); }
      } else if (w) {
        var bw = w.offsetWidth, bh = w.offsetHeight;
        T = placeBubble({ x: cx + dx * tm, y: cy + dy * tm }, bw, bh);
        placed.push({ x: T.x - bw / 2, y: T.y - bh / 2, w: bw, h: bh });
        bubbles.set(id, { x: T.x - bw / 2, y: T.y - bh / 2 });
      }
      links.push({ id: id, kind: 'branch', w0: 0.38, d: curve(H0, T, P2, tm) });
    });
    /* 가는 점선: 앞 순간 → 이 순간('어느 순간 다음인가요?'에서 고른 것) */
    S.pre.forEach(function (id) {
      var p = S.par.get(id); if (!p) return;
      var P0 = center(rects.get(p)), P2 = center(rects.get(id)), dx = P2.x - P0.x, dy = P2.y - P0.y, len = Math.hypot(dx, dy) || 1;
      var M = { x: (P0.x + P2.x) / 2, y: (P0.y + P2.y) / 2 }, ux = M.x - cx, uy = M.y - cy, ul = Math.hypot(ux, uy);
      if (ul < 1) { ux = -dy / len; uy = dx / len; ul = 1; }
      if (distPointSeg(H0, P0, P2) < R + 1.6 * rem) M = { x: cx + ux / ul * (R + 3.2 * rem), y: cy + uy / ul * (R + 3.2 * rem) };   /* 하트를 가로지르면 돌아간다 */
      else { var off = Math.min(len * 0.1, 2.2 * rem); M = { x: M.x + ux / ul * off, y: M.y + uy / ul * off }; }                  /* 바깥쪽으로 살짝 굽는다 */
      links.push({ id: id, kind: 'seq', color: colorOf(S, id), d: curve(P0, M, P2, 0.5) });
    });
    return { mobile: false, W: CW, H: CH, fits: fit.fits, heart: heart, rects: rects, links: links, bubbles: bubbles, bodyH: bodyH, toolsH: pb.tools, noteGrown: grown && fitBefore };
  }
  function layoutMobile(S, n, W, rem) {
    var Wc = Math.min(W, 40 * rem), side = (W - Wc) / 2 + 0.8 * rem, gap = 1.7 * rem, colW = Math.floor((Wc - 1.6 * rem - gap) / 2), cx = W / 2;      /* 넓은 화면에서는 가운데 폭만 쓴다(카드가 너무 커지지 않게) */
    var R = Math.min(4.9 * rem, W * 0.21), heart = { cx: cx, cy: R + 1.0 * rem, r: R };
    var rects = new Map(), bubbles = new Map(), links = [];
    function widthOf(id) { var k = S.byId.get(id).size || 'm'; return k === 'l' ? W - 2 * side : k === 's' ? Math.floor(colW * 0.74) : colW; }
    cards.forEach(function (a, id) { if (S.byId.has(id)) a.style.width = widthOf(id) + 'px'; });
    whys.forEach(function (w) { w.style.maxWidth = (colW + gap / 2 - 4) + 'px'; });
    var bottom = { L: heart.cy + R + 1.1 * rem, R: heart.cy + R + 1.1 * rem }, lastTop = -1e9, prevY = heart.cy + R - 2, alt = 0;
    S.pre.forEach(function (id, i) {
      var a = cards.get(id), cw = widthOf(id), big = cw > colW, h = a.offsetHeight, w = whys.get(id);
      var bh = w ? w.offsetHeight : 0, bw = w ? w.offsetWidth : 0, top, x;
      if (big) {
        top = Math.max(Math.max(bottom.L, bottom.R) + (i ? 0.9 * rem : 0) + (bh ? bh + 0.45 * rem : 0), lastTop + 4.4 * rem);
        rects.set(id, { x: side, y: top, w: cw, h: h });
        if (w) bubbles.set(id, { x: cx + 6, y: top - bh - 0.45 * rem });
        links.push({ id: id, color: colorOf(S, id), d: 'M' + cx + ' ' + prevY.toFixed(1) + ' L' + cx + ' ' + (top + 2).toFixed(1), from: { x: cx, y: top }, w0: 0.3 - 0.16 * i / Math.max(1, n - 1), w1: (0.3 - 0.16 * i / Math.max(1, n - 1)) * 0.8 });      /* 줄기는 아래로 갈수록 가늘어진다 */
        prevY = top + h - 2; bottom.L = bottom.R = top + h; lastTop = top;
        return;
      }
      var left = alt % 2 === 0, sd = left ? 'L' : 'R'; alt++;
      top = Math.max(bottom[sd] + (i < 2 ? 0 : 0.9 * rem) + (bh ? bh + 0.45 * rem : 0), lastTop + 4.4 * rem, prevY + 0.4 * rem);
      x = left ? side + (colW - cw) : side + colW + gap;
      rects.set(id, { x: x, y: top, w: cw, h: h });
      if (w) bubbles.set(id, { x: left ? cx - 3 - bw : cx + 3, y: top - bh - 0.45 * rem });
      var jy = top + Math.min(cw * 9 / 32, 2.8 * rem), ex = left ? x + cw - 2 : x + 2, rad = Math.max(0, Math.min(10, Math.abs(ex - cx) - 1, jy - prevY));
      links.push({ id: id, color: colorOf(S, id), d: 'M' + cx + ' ' + prevY.toFixed(1) + ' L' + cx + ' ' + (jy - rad).toFixed(1) + ' Q' + cx + ' ' + jy.toFixed(1) + ' ' + (cx + (left ? -rad : rad)) + ' ' + jy.toFixed(1) + ' L' + ex + ' ' + jy.toFixed(1), from: { x: cx, y: jy }, w0: 0.3 - 0.16 * i / Math.max(1, n - 1) });
      prevY = jy; bottom[sd] = top + h; lastTop = top;
    });
    return { mobile: true, W: W, H: Math.ceil(Math.max(bottom.L, bottom.R) + 1.4 * rem), fits: true, heart: heart, rects: rects, links: links, bubbles: bubbles };
  }
  function layoutBundle(S, n, W, H, rem, pm) {
    var pb = measureBody(rem), bodyH = pb.body, t = tree(), list = bundleList(S).filter(function (b) { return b.key !== NEWKEY; }), zones = [];
    var explicit = Array.isArray(view.fold[t.id]), folded = new Set();
    var kp = drag && drag.keep ? drag.keep.pc : null;      /* 6차(지시서 30): 끄는 동안 지켜 둘 것 — keepList 설명 참고 */
    if (kp && (kp.W !== W || kp.H !== H)) { kp = null; drag.keep.pc = null; }
    if (kp) list = keepList(list, kp);
    var pad = 1.4 * rem, R = clamp(Math.min(W, H) * 0.1, 4.6 * rem, 6.4 * rem);
    var pillW = clamp(W * 0.115, 9 * rem, 12 * rem), pillH = 3.9 * rem, gap1 = clamp(W * 0.025, 1.8 * rem, 3.2 * rem), gap2 = clamp(W * 0.02, 1.6 * rem, 2.6 * rem);
    var gapX = 1.3 * rem, gapY = 1.3 * rem, bGap = 1.9 * rem, fGap = 0.7 * rem, room = H - 2 * pad, minW = 13 * rem;
    /* 한쪽: 하트가 왼쪽 끝, 묶음과 카드가 오른쪽으로.  양쪽: 하트가 가운데, 묶음이 양옆으로(카드가 적을 때 한 화면에 들어간다). */
    var avail1 = Math.max(minW, W - (pad + 2 * R + gap1 + pillW + gap2) - pad), avail2 = W / 2 - R - gap1 - pillW - gap2 - pad;
    function column(items, avail, cw, real) {       /* real = 펼친 쪽지 높이까지 넣어서(마지막에 놓을 때만) */
      var y = 0, blocks = [], prev = null;
      items.forEach(function (b) {
        var isF = folded.has(b.key);
        var gb = prev != null ? (prev && isF ? fGap : bGap) : 0; y += gb;      /* 접힌 묶음끼리는 바짝 붙인다 */
        var blk = { b: b, y: y, rows: [], h: pillH, gb: prev != null ? gb : bGap, ga: bGap }; if (blocks.length) blocks[blocks.length - 1].ga = blk.gb;      /* 6차: 앞뒤 묶음과의 틈(묶음 둘레의 경계를 틈 한가운데에 두려고) */
        if (!isF) {
          var x = 0, rowH = 0, rowY = y, row = [];
          b.ids.forEach(function (id) {
            var m = S.byId.get(id), w = Math.min(cw * sizeF(m.size || 'm'), avail), h = w * 9 / 16 + bodyH + (real ? noteH(m, w) : noteTab(m));
            if (real && pm && id === pm.id) { var ps = playSize(pm, w, W / zoom(), H / zoom(), rem, bodyH, pb.tools, avail); w = ps.w; h = ps.h; }      /* 재생 중인 카드는 커지고, 같은 줄의 카드가 그만큼 비켜 준다(4차) */
            if (x > 0 && x + w > avail + 0.5) { blk.rows.push(row); rowY += rowH + gapY; x = 0; rowH = 0; row = []; }
            row.push({ id: id, x: x, y: rowY, w: w, h: h });
            x += w + gapX; rowH = Math.max(rowH, h);
          });
          blk.rows.push(row);
          blk.h = Math.max(pillH, rowY + rowH - y);
        }
        if (kp && real) { blk.h = Math.max(blk.h, kp.h[b.key] || 0); kp.h[b.key] = blk.h; }      /* 6차: 끄는 동안 묶음의 높이는 줄지 않는다 */
        blocks.push(blk); y += blk.h; prev = isF;
      });
      return { blocks: blocks, total: y };
    }
    function plan(two, cw, k, real) {
      if (!two) { var c1 = column(list, avail1, cw, real); return { two: false, cw: cw, right: c1, left: null, total: c1.total, k: 0 }; }
      if (k == null) {       /* 앞쪽 묶음은 오른쪽, 뒤쪽 묶음은 왼쪽. 두 쪽 높이가 비슷해지는 곳에서 나눈다. */
        var best = Infinity, i, a, b; k = 1;
        for (i = 1; i < list.length; i++) { a = column(list.slice(0, i), avail2, cw).total; b = column(list.slice(i), avail2, cw).total; if (Math.max(a, b) < best) { best = Math.max(a, b); k = i; } }
      }
      var cr = column(list.slice(0, k), avail2, cw, real), cl = column(list.slice(k), avail2, cw, real);
      return { two: true, cw: cw, right: cr, left: cl, total: Math.max(cr.total, cl.total), k: k };
    }
    function widths(avail) {
      var top = Math.min(22 * rem, avail), lo = Math.min(minW, top), out = [top, lo], k, w;
      for (k = 1; k <= 8; k++) { w = (avail - (k - 1) * gapX) / k - 0.01; if (w < top && w > lo) out.push(w); }
      for (k = 1; k < 8; k++) out.push(lo + (top - lo) * k / 8);
      return out.sort(function (p, q) { return q - p; });
    }
    function bestOf(two, k) {       /* 화면 높이에 다 들어가는 가장 큰 카드. 안 들어가면 가장 작은 카드로 두고 아래로 길어진다. */
      var ws = widths(two ? avail2 : avail1), i, p;
      for (i = 0; i < ws.length; i++) { p = plan(two, ws[i], k); if (p.total <= room) { p.fit = true; return p; } }
      p = plan(two, ws[ws.length - 1], k); p.fit = false; return p;
    }
    /* ① 모양(한쪽 · 양쪽)과 나누는 곳은 "모두 폈을 때"를 기준으로 정한다 — 접고 펼 때 묶음이 이쪽저쪽으로 옮겨 다니지 않게. */
    var P, two, splitK;
    if (!kp) {
    P = bestOf(false, null);
    var twoOk = list.length > 1 && avail2 >= minW && !(pm && avail2 < 358);      /* 5차: 양쪽 배치의 한쪽 칸이 좁아 재생 화면 세로가 200 이 안 되면, 재생하는 동안만 한쪽 배치로 둔다(유튜브 규정) */
    if (twoOk) {
      var P2 = bestOf(true, null);
      if ((P2.fit && !P.fit) || (P2.fit === P.fit && (P.fit ? P2.cw > P.cw + 1 : P2.total < P.total - 1))) P = P2;
    }
    if (drag && drag.two != null && drag.two !== P.two && twoOk) P = bestOf(drag.two, null);      /* 끄는 동안에는 한쪽 · 양쪽 모양을 바꾸지 않는다(5차) */
    two = P.two; splitK = P.k;
    /* ② 접힌 묶음: 손댄 적이 있으면 그대로. 아직 손대지 않은 트리는 한 화면에 들어가는 만큼만 펴 둔다(긴 화면을 굴리지 않게). */
    if (explicit) { folded = new Set(view.fold[t.id]); P = bestOf(two, two ? splitK : null); }
    else if (!P.fit) {
      var pri = [], i2;
      if (two) { for (i2 = 0; i2 < Math.max(splitK, list.length - splitK); i2++) { if (i2 < splitK) pri.push(i2); if (splitK + i2 < list.length) pri.push(splitK + i2); } }
      else for (i2 = 0; i2 < list.length; i2++) pri.push(i2);
      list.forEach(function (b) { folded.add(b.key); });
      var opened = 0, Q = null;
      for (i2 = 0; i2 < pri.length; i2++) {
        var kk = list[pri[i2]].key; folded.delete(kk);
        var T = bestOf(two, two ? splitK : null);
        if (!T.fit && opened > 0) { folded.add(kk); break; }
        Q = T; opened++;
      }
      P = Q || bestOf(two, two ? splitK : null);
    }
    if (!explicit) autoFold = { tree: t.id, set: new Set(folded) };
    } else { folded = new Set(kp.fold); P = { two: kp.two, cw: kp.cw, k: kp.k }; }
    P = plan(P.two, P.cw, P.two ? P.k : null, true);      /* 카드 크기는 그대로 두고, 펼친 쪽지만큼 줄이 길어진다 */
    var total = P.total, CH = Math.max(H, Math.ceil(total + 2 * pad)), rects = new Map(), pillsL = new Map(), links = [], order = [], maxRight = 0;
    var hx = P.two ? W / 2 : pad + R, heart = { cx: hx, cy: kp ? kp.hcy : Math.min(CH / 2, Math.max(H / 2, pad + R)), r: R };
    function f1(v) { return v.toFixed(1); }
    function place(col, dir) {            /* dir 1 = 하트 오른쪽으로, -1 = 왼쪽으로 뻗는다 */
      var oy = kp ? kp.oy[dir] : clamp(heart.cy - col.total / 2, pad, Math.max(pad, CH - pad - col.total));
      var px = dir > 0 ? hx + R + gap1 : hx - R - gap1 - pillW, cx0 = dir > 0 ? px + pillW + gap2 : px - gap2;
      col.oy = oy;
      col.blocks.forEach(function (blk) {
        var zn = { key: blk.b.key, dir: dir, x0: dir > 0 ? px - gap1 * 0.5 : -1e9, x1: dir > 0 ? 1e9 : px + pillW + gap1 * 0.5, y0: oy + blk.y - blk.gb / 2, y1: oy + blk.y + blk.h + blk.ga / 2 }, farB = 0;
        zones.push(zn);      /* 이 묶음의 둘레(끌어 놓는 곳) */
        var py = oy + blk.y + (blk.h - pillH) / 2, pcy = py + pillH / 2, isF = folded.has(blk.b.key);
        pillsL.set(blk.b.key, { x: px, y: py, w: pillW, h: pillH, name: blk.b.name, count: blk.b.ids.length, folded: isF });
        var hx0 = hx + dir * R, pe = dir > 0 ? px : px + pillW, mx = (hx0 + pe) / 2;
        links.push({ id: 'b:' + blk.b.key, key: blk.b.key, ids: blk.b.ids, w0: 0.34, w1: 0.19, d: 'M' + f1(hx0) + ' ' + f1(heart.cy) + ' C' + f1(mx) + ' ' + f1(heart.cy) + ' ' + f1(mx) + ' ' + f1(pcy) + ' ' + f1(pe) + ' ' + f1(pcy) });
        blk.rows.forEach(function (row) {
          if (!row.length) return;
          var minW2 = Infinity, far = 0;
          row.forEach(function (c) {
            var x = dir > 0 ? cx0 + c.x : cx0 - c.x - c.w;
            rects.set(c.id, { x: x, y: oy + c.y, w: c.w, h: c.h }); order.push(c.id);
            minW2 = Math.min(minW2, c.w); far = Math.max(far, c.x + c.w); maxRight = Math.max(maxRight, x + c.w);
          });
          var ry = oy + row[0].y + minW2 * 9 / 32, sx = dir > 0 ? px + pillW : px, m2 = (sx + cx0) / 2, ex = cx0 + dir * (far - 4);      /* 줄마다 가지 하나, 카드는 그 가지에 줄줄이 달린다 */
          links.push({ id: row[0].id, key: blk.b.key, ids: row.map(function (c) { return c.id; }), w0: 0.19, d: 'M' + f1(sx) + ' ' + f1(pcy) + ' C' + f1(m2) + ' ' + f1(pcy) + ' ' + f1(m2) + ' ' + f1(ry) + ' ' + f1(cx0) + ' ' + f1(ry) + ' L' + f1(ex) + ' ' + f1(ry) });
          farB = Math.max(farB, far);
          row.forEach(function (c) { var rc = rects.get(c.id); rc.tip = { x: dir > 0 ? rc.x - gapX / 2 : rc.x + rc.w + gapX / 2, y: ry, max: gapX }; });      /* 꽃 · 잎이 필 자리: 카드 바로 앞 가지 위 */
        });
        /* 6차(지시서 30): 묶음의 둘레는 마지막 카드 뒤로 카드 반 장 남짓까지만이다. 그보다 먼 빈 곳은 어느 묶음도 아니어서 "새 묶음"이 된다
           (5차에서는 묶음 옆 빈 곳이 화면 끝까지 그 묶음이어서, 빈 곳에 놓아도 옆 묶음에 들어갔다). */
        if (kp) { farB = Math.max(farB, kp.far[blk.b.key] || 0); kp.far[blk.b.key] = farB; }      /* 끄는 동안 옆으로도 줄지 않는다 */
        blk.far = farB;
        var reach = farB + gapX + Math.max(P.cw * 0.6, 6 * rem);
        if (dir > 0) zn.x1 = cx0 + reach; else zn.x0 = cx0 - reach;
      });
    }
    place(P.right, 1); if (P.left) place(P.left, -1);
    if (kp) CH = Math.max(CH, Math.ceil(P.right.oy + P.right.total + pad), P.left ? Math.ceil(P.left.oy + P.left.total + pad) : 0);
    var CW = Math.max(W, Math.ceil(maxRight + pad));
    if (drag) {       /* 끄는 동안(5차): 오른쪽 묶음들 아래에 "새 묶음" 자리를 보여 준다. 다른 카드는 움직이지 않게, 판만 아래로 늘린다. */
      var nx = hx + R + gap1, ny = P.right.oy + P.right.total + bGap, ncx = nx + pillW + gap2, dm = S.byId.get(drag.id), nh = pillH;
      pillsL.set(NEWKEY, { x: nx, y: ny, w: pillW, h: pillH, name: '', count: 0, folded: false, isNew: true });
      if (dm && bundleKey(dm) === NEWKEY) {
        var nw = Math.min(P.cw * sizeF(dm.size || 'm'), P.two ? avail2 : avail1);
        nh = nw * 9 / 16 + bodyH + noteH(dm, nw);
        rects.set(drag.id, { x: ncx, y: ny, w: nw, h: nh }); order.push(drag.id); CW = Math.max(CW, Math.ceil(ncx + nw + pad));
      }
      zones.push({ key: NEWKEY, dir: 1, x0: nx - gap1 * 0.5, x1: 1e9, y0: ny - bGap / 2, y1: 1e9 });
      CH = Math.max(CH, Math.ceil(ny + Math.max(pillH, nh) + pad));
    }
    if (drag && drag.keep && !drag.keep.pc) {      /* 6차: 카드를 집어 든 순간의 모양을 적어 둔다 */
      var kh = {}, kf = {}; [P.right, P.left].forEach(function (c) { if (c) c.blocks.forEach(function (blk) { kh[blk.b.key] = blk.h; kf[blk.b.key] = blk.far || 0; }); });
      drag.keep.pc = { W: W, H: H, fold: new Set(folded), two: P.two, cw: P.cw, k: P.k, oy: { '1': P.right.oy, '-1': P.left ? P.left.oy : 0 }, hcy: heart.cy, h: kh, far: kf, keys: list.map(function (b) { return b.key; }), names: list.map(function (b) { return b.name; }) };
    }
    return { mobile: false, W: CW, H: CH, fits: CW <= W && CH <= H, heart: heart, rects: rects, links: links, bubbles: new Map(), bodyH: bodyH, toolsH: pb.tools, pills: pillsL, order: order, bundle: true, two: P.two, zones: zones };
  }
  function layoutBundleMobile(S, n, W, rem) {
    var t = tree(), list = bundleList(S).filter(function (b) { return b.key !== NEWKEY; }), folded, zones = [];
    var km = drag && drag.keep ? drag.keep.mb : null, kh = {};      /* 6차(지시서 30): 끄는 동안 묶음 차례 · 접힘 · 높이를 집어 든 순간 그대로 — keepList 설명 참고 */
    if (km && km.W !== W) { km = null; drag.keep.mb = null; }
    if (km) { list = keepList(list, km); folded = new Set(km.fold); }
    else if (Array.isArray(view.fold[t.id])) folded = new Set(view.fold[t.id]);
    else {       /* 손대지 않은 트리: 앞에서부터 카드 6개쯤까지만 펴 둔다 */
      var cnt = 0, stop = false; folded = new Set();
      list.forEach(function (b, i) { if (i > 0 && (stop || cnt + b.ids.length > 6)) { stop = true; folded.add(b.key); } else cnt += b.ids.length; });
      autoFold = { tree: t.id, set: new Set(folded) };
    }
    var Wc = Math.min(W, 40 * rem), side = (W - Wc) / 2 + 0.8 * rem, gap = 0.7 * rem, colW = Math.floor((Wc - 1.6 * rem - gap) / 2), cx = W / 2;
    var R = Math.min(4.9 * rem, W * 0.21), heart = { cx: cx, cy: R + 1.0 * rem, r: R };
    var rects = new Map(), pillsL = new Map(), links = [], order = [], pillH = 3 * rem, hide = new Set();
    function widthOf(id) { var k = S.byId.get(id).size || 'm'; return k === 'l' ? W - 2 * side : k === 's' ? Math.floor(colW * 0.74) : colW; }
    list.forEach(function (b) { if (folded.has(b.key)) b.ids.forEach(function (id) { hide.add(id); }); });
    cards.forEach(function (a, id) { if (!S.byId.has(id)) return; a.style.display = hide.has(id) ? 'none' : ''; if (!hide.has(id)) a.style.width = widthOf(id) + 'px'; });
    var y = heart.cy + R + 1.2 * rem, stemTop = heart.cy + R - 2, stemBot = y;
    list.forEach(function (b) {
      var isF = folded.has(b.key), yb = y, zn = { key: b.key, dir: 1, x0: -1e9, x1: 1e9, y0: zones.length ? y - 0.5 * rem : -1e9, y1: 0 };
      zones.push(zn);
      pillsL.set(b.key, { x: side, y: y, w: W - 2 * side, h: pillH, name: b.name, count: b.ids.length, folded: isF });
      stemBot = y; y += pillH + 0.7 * rem; zn.y1 = y - 0.2 * rem;
      if (isF) { kh[b.key] = y - yb; return; }
      var x = 0, rowH = 0, row = [], rxS = {};
      function blooms(id) { return (+rxS[id] || 0) >= RX_LEAF; }
      function flush() {       /* 한 줄을 놓는다. 꽃 · 잎(시연용 반응)이 필 카드가 있으면 줄 위에 그 자리를 비워 둔다 — 카드나 이름표 밑에 숨지 않게 */
        if (!row.length) return;
        if (row.some(function (q) { return blooms(q.id); })) y += 1.5 * rem;
        row.forEach(function (q) { var rc = { x: side + q.x, y: y, w: q.w, h: q.h }; if (blooms(q.id)) rc.tip = { x: rc.x + 1.2 * rem, y: y - 0.85 * rem }; rects.set(q.id, rc); order.push(q.id); });
        y += rowH; row = [];
      }
      b.ids.forEach(function (id) {
        var a = cards.get(id), w = widthOf(id), h = a.offsetHeight;
        if (x > 0 && x + w > W - 2 * side + 0.5) { flush(); y += gap; x = 0; rowH = 0; }
        row.push({ id: id, x: x, w: w, h: h });
        x += w + gap; rowH = Math.max(rowH, h);
      });
      flush();
      if (km && y - yb < (km.h[b.key] || 0)) y = yb + km.h[b.key];      /* 6차: 끄는 동안 줄지 않는다 */
      kh[b.key] = y - yb; if (km) km.h[b.key] = kh[b.key];
      y += 1.0 * rem; zn.y1 = y - 0.5 * rem;
    });
    if (drag) {       /* 끄는 동안(5차): 맨 아래에 "새 묶음" 자리 */
      var dm = S.byId.get(drag.id), da = cards.get(drag.id);
      pillsL.set(NEWKEY, { x: side, y: y, w: W - 2 * side, h: pillH, name: '', count: 0, folded: false, isNew: true });
      zones.push({ key: NEWKEY, dir: 1, x0: -1e9, x1: 1e9, y0: y - 0.5 * rem, y1: 1e9 });
      y += pillH + 0.7 * rem;
      if (dm && da && bundleKey(dm) === NEWKEY) { rects.set(drag.id, { x: side, y: y, w: widthOf(drag.id), h: da.offsetHeight }); order.push(drag.id); y += da.offsetHeight + 1.0 * rem; }
      else y += 2.2 * rem;
    }
    if (drag && drag.keep && !drag.keep.mb) drag.keep.mb = { W: W, fold: new Set(folded), h: kh, keys: list.map(function (b) { return b.key; }), names: list.map(function (b) { return b.name; }) };
    links.push({ id: '_stem', w0: 0.26, w1: 0.1, d: 'M' + cx + ' ' + stemTop.toFixed(1) + ' L' + cx + ' ' + stemBot.toFixed(1) });
    return { mobile: true, W: W, H: Math.ceil(y + 0.4 * rem), fits: true, heart: heart, rects: rects, links: links, bubbles: new Map(), pills: pillsL, order: order, bundle: true, zones: zones };
  }
  function measure(d) {
    if (!measPath) {
      var sv = document.createElementNS(SVGNS, 'svg'); sv.setAttribute('width', '0'); sv.setAttribute('height', '0'); sv.setAttribute('aria-hidden', 'true');
      sv.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;pointer-events:none';
      measPath = document.createElementNS(SVGNS, 'path'); sv.appendChild(measPath); document.body.appendChild(sv);
    }
    measPath.setAttribute('d', d);
    var len = 0; try { len = measPath.getTotalLength(); } catch (e) {}
    return len;
  }
  function twigShape(d, w0, w1) {
    var key = d + '|' + w0.toFixed(1) + '|' + w1.toFixed(1), v = twigCache.get(key);
    if (v) return v;
    var len = measure(d);
    if (!(len > 2)) return d;
    var n = clamp(Math.round(len / 9), 6, 72), pts = [], i, p, A = [], B = [];
    for (i = 0; i <= n; i++) { p = measPath.getPointAtLength(len * i / n); pts.push({ x: p.x, y: p.y }); }
    for (i = 0; i <= n; i++) {
      var a = pts[Math.max(0, i - 1)], b = pts[Math.min(n, i + 1)], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
      var w = (w1 + (w0 - w1) * Math.pow(1 - i / n, 1.5)) / 2, nx = -dy / l * w, ny = dx / l * w;
      A.push((pts[i].x + nx).toFixed(1) + ' ' + (pts[i].y + ny).toFixed(1)); B.push((pts[i].x - nx).toFixed(1) + ' ' + (pts[i].y - ny).toFixed(1));
    }
    v = 'M' + A.join('L') + 'L' + B.reverse().join('L') + 'Z';
    if (twigCache.size > 1500) twigCache.clear();
    twigCache.set(key, v);
    return v;
  }
  // 이어 보기: 지금 순간이 가운데 크게, 앞뒤가 양옆에 작게
  function layoutStory(S, n, W, H, rem, pm) {
    var i = S.idx.get(pm.id), rects = new Map(), gap = 2 * rem, nh = noteH(pm, W * 0.6), r = pm.tall ? 9 / 16 : 16 / 9, w = Math.min(W < 760 ? W - 1.6 * rem : W * 0.64, (H - 2 * rem - BODY - nh) * r), x = (W - w) / 2, h = w / r + BODY + nh, y = Math.max(rem, (H - h) / 2);
    rects.set(pm.id, { x: x, y: y, w: w, h: h });
    [1, -1].forEach(function (d) { var sw = W < 760 ? 150 : Math.min(W * 0.2, 250), at = d > 0 ? x + w + gap : x - gap - sw; for (var k = i + d; k >= 0 && k < n && Math.abs(k - i) < 5; k += d) { var m = S.sorted[k], hh = sw * 9 / 16 + BODY + (W < 760 ? 42 : 0) + noteTab(m); rects.set(m.id, { x: at, y: (H - hh) / 2, w: sw, h: hh }); at += d * (sw + gap); } });
    return { mobile: false, W: W, H: H, fits: true, rects: rects, links: [], bubbles: new Map(), bodyH: BODY, story: true };
  }
  return { twigShape: twigShape, BODY: BODY,
    // rows: [{id,note,mood,color,tall,parent}] 차례대로. o: {kind, W, H, playing, cards, whys, opened, fold, zoom, phone, key}
    lay: function (rows, o) {
      var S = { sorted: rows, ring: rows.map(function (m) { return m.id; }), byId: new Map(), idx: new Map(), par: new Map() }, rem = 16, pm = rows.find(function (m) { return m.id === o.playing; }) || null;
      S.pre = S.ring; rows.forEach(function (m, i) { S.byId.set(m.id, m); S.idx.set(m.id, i); if (m.parent) S.par.set(m.id, m.parent); });
      cards = o.cards; whys = o.whys; opened = o.opened; view.fold = o.fold ? { [o.key]: o.fold } : {}; treeId = o.key; z = o.zoom || 1; mobileNow = !!o.phone;
      if (o.kind === 'story') return layoutStory(S, rows.length, o.W, o.H, rem, pm || rows[0]);
      if (o.phone) { if (pm) pm.size = 'l'; var L = o.kind === 'bundle' ? layoutBundleMobile(S, rows.length, o.W, rem) : layoutMobile(S, rows.length, o.W, rem); return L; }
      if (o.spread && o.kind === 'bundle' && !drag) {      /* 화면에 다 안 들어가면 묶음을 접는 대신 판을 넓게 잡고 통째로 줄인다. 반보다 작아지면 그때만 접는다(디자인 v7.12) */
        for (var q = 1; q >= 0.5; q -= 0.05) { var B = layoutBundle(S, rows.length, o.W / q, o.H / q, rem, pm); if (B.fits && (o.fold || !autoFold.set.size)) return B; }
      }
      return o.kind === 'bundle' ? layoutBundle(S, rows.length, o.W, o.H, rem, pm) : layoutDesktop(S, rows.length, o.W, o.H, rem, whys.size > 0, pm);
    },
    folded: function (key) { return autoFold.tree === key ? Array.from(autoFold.set) : []; } };
})();
