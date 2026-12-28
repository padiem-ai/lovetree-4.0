// 공연장 그림. 영상 네모 위에는 아무것도 그리지 않는다(둘레에만).
(function(){
  'use strict';
  var RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var FONT = '"Pretendard Variable",Pretendard,system-ui,-apple-system,"Malgun Gothic",sans-serif';
  var cv = document.getElementById('cv'), g = cv.getContext('2d'), W = 0, H = 0, DPR = 1;
  var rad = function(d){ return d * Math.PI / 180; }, L = function(a, b, t){ return a + (b - a) * t; };
  var hy = function(r){ return Math.max(0, 8 + (r - 290) * .19); };
  var SC = [0, 175, -130], ROWS = [], BANDS = [], LIGHTS = [];
  for (var i = 0; i < 11; i++) ROWS.push(230 + 56 * i);
  ROWS.forEach(function(r, i){ var a = [], b = []; for (var j = 0; j <= 26; j++) { var t = rad(-82 + 164 * j / 26), s = Math.sin(t), c = Math.cos(t); a.push([r * s, hy(r), 60 + r * c]); b.push([(r + 50) * s, hy(r), 60 + (r + 50) * c]); } BANDS.push({a: a, b: b, col: i % 2 ? '#120b0a' : '#181010'}); });
  var sd = 11, rnd = function(){ return (sd = sd * 16807 % 2147483647) / 2147483647; };
  ROWS.forEach(function(r, ri){ [8, 26, 42].forEach(function(dr){ var n = Math.floor(r * 2.79 / 15); for (var j = 0; j <= n; j++) { if (rnd() > .62) continue; var a = rad(-80 + 160 * j / n + (rnd() - .5) * 2), x = (r + dr) * Math.sin(a), z = 60 + (r + dr) * Math.cos(a); LIGHTS.push({u: j / n, x: x, z: z, y: hy(r) + 24, ph: rnd() * 6.28, b: .3 + rnd() * .6, row: ri, k: rnd(), c: rnd()}); } }); });
  LIGHTS.sort(function(a, b){ return a.k - b.k; });
  function sprite(c0, c1){ var s = document.createElement('canvas'); s.width = s.height = 64; var x = s.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, c0); gr.addColorStop(.22, c1); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return s; }
  var SPW = sprite('rgba(255,244,222,1)', 'rgba(255,214,150,.34)'), SPO = sprite('rgba(255,214,160,1)', 'rgba(255,148,61,.42)'), SPV = sprite('rgba(244,236,255,1)', 'rgba(150,110,255,.4)'), SPL = sprite('rgba(255,246,190,1)', 'rgba(255,223,74,.42)'), SPH = sprite('rgba(170,130,255,.5)', 'rgba(134,82,255,.22)');

  var V = window.V = {state: 'tickets', K: 0, LUM: .42, MIX: 0, REV: 1, DOOR: 1, yaw: 0, seats: [], at: null, hot: null, VA: '', VB: '', VR: {left: 0, top: 0, width: 1, height: 1}, Q: {sd: 0, el: 0, ps: 1.3}, Q1: {sd: 0, el: 0, ps: 1.3}, slide: 0, others: [], stickOn: true, q: window.Motion && window.Motion.phone ? .7 : 1, stars: null, starN: 0, tree: null, conf: [], dirty: true, right: 0, memoSeats: {}, sparkSeats: {}, C: null, A: null, exit: false, port: false, land: false};
  // 그룹마다 다른 빛: 색과 모양은 러브트리의 것(느낌 색 · 하트 · 꽃 · 별 · 잎 · 물방울 · 반짝 · 레몬). 실제 응원봉을 본뜨지 않는다
  var TH = {col: '#b699ff', rgb: '182,153,255', dk: '113,95,158', shape: '하트', per: 1, pat: 0}, SPT = SPO, CL = CL, SHAPES = ['하트', '꽃', '별', '잎', '물방울', '반짝', '레몬'];
  function hex(c){ var n = parseInt(String(c).slice(1), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  V.setTheme = function(t){ t = t || {}; var ok = function(c){ return /^#[0-9a-f]{6}$/i.test(c || ''); }, c = ok(t.col) ? t.col : '#b699ff', a = hex(c), mix = function(k){ return a.map(function(v){ return Math.round(v + (255 - v) * k); }).join(','); }, dk = a.map(function(v){ return Math.round(v * .62); }).join(','), sh = SHAPES.indexOf(t.shape) < 0 ? '하트' : t.shape;
    TH = {col: c, col2: ok(t.col2) ? t.col2 : c, rgb: a.join(','), dk: dk, shape: sh, per: t.per > .2 ? t.per : 1, pat: SHAPES.indexOf(sh) % 4, sport: t.sport ? 1 : 0}; CL = 'rgb(' + mix(.84) + ')';
    SPV = sprite('rgba(' + mix(.86) + ',1)', 'rgba(' + TH.rgb + ',.42)'); SPH = sprite('rgba(' + TH.rgb + ',.5)', 'rgba(' + dk + ',.22)'); SPT = sprite('rgba(' + mix(.8) + ',1)', 'rgba(' + TH.rgb + ',.46)');
    LC = [TH.rgb, '255,246,232', ok(t.col2) ? hex(t.col2).join(',') : mix(.5), mix(.3)]; V.TH = TH; V.dirty = true; };
  V.TH = TH;
  var IMG = {};
  V.img = function(src){ var m = IMG[src]; if (!m) { m = IMG[src] = new Image(); m.onload = function(){ V.dirty = true; }; m.src = src; } return m.complete && m.naturalWidth ? m : null; };
  var MULTI = {}, one9 = function(v){ return V.img('https://i.ytimg.com/vi/' + v + '/hqdefault.jpg'); };
  // 아이디를 + 로 이으면 그 사람들을 세로 띠로 나란히 놓은 그림 한 장(썸네일 위에 글자는 얹지 않는다)
  var pic = function(v){ if (!v) return null; if (v.indexOf('+') < 0) return one9(v); var ids = v.split('+').slice(0, 8), ims = ids.map(one9), n = ims.filter(Boolean).length, m = MULTI[v]; if (!n) return null; if (m && m.n === n) return m.c;
    var c = (m && m.c) || document.createElement('canvas'); c.width = 480; c.height = 360; c.naturalWidth = 480; c.naturalHeight = 360; var x = c.getContext('2d'), w = 480 / ids.length; x.fillStyle = '#0c0707'; x.fillRect(0, 0, 480, 360);
    ims.forEach(function(im, i){ if (!im) return; var q = im.naturalWidth / 480, tall = V.isTall && V.isTall(ids[i]), sw = tall ? Math.min(w, 148) : Math.min(w, 300), sh = sw * 270 / w; x.drawImage(im, (240 - sw / 2) * q, (45 + (270 - sh) * .18) * q, sw * q, sh * q, i * w, 45, w, 270); if (i) { x.fillStyle = '#0c0707'; x.fillRect(i * w - 1, 45, 2, 270); } });
    MULTI[v] = {c: c, n: n}; return c; };
  V.slot = function(r, deg){ return {x: r * Math.sin(rad(deg)), z: 60 + r * Math.cos(rad(deg)), y: hy(r)}; };

  // 눈(카메라)
  function build(c){ var px = c.p[0], py = c.p[1], pz = c.p[2], fx = c.t[0] - px, fy = c.t[1] - py, fz = c.t[2] - pz, l = Math.hypot(fx, fy, fz) || 1; fx /= l; fy /= l; fz /= l;
    var rx = -fz, rz = fx, rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl; var ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
    return function(x, y, z){ var dx = x - px, dy = y - py, dz = z - pz, d = dx * fx + dy * fy + dz * fz; if (d < 8) return null; var s = c.f / d; return [c.cx + (dx * rx + dz * rz) * s, c.cy - (dx * ux + dy * uy + dz * uz) * s, s]; }; }
  V.poseOver = function(){ var port = W / H < .9, low = !port && H < 500, tg = port ? [0, 20, 330] : [0, 40, 250], up = port ? 950 : 600, dz = port ? 620 : 900;
    var f = port ? Math.min((W / 2 - 30) / .4, H * .714) : Math.min((W / 2 - 30) / .372, H * (low ? 1.16 : 1.05));
    return {p: [tg[0] + dz * Math.sin(V.yaw), tg[1] + up, tg[2] + dz * Math.cos(V.yaw)], t: tg, f: f, cx: W / 2, cy: port ? H * .46 + f * .104 : H * .5 + f * .036 - 6}; };
  V.poseFar = function(){ var o = V.poseOver(); return {p: [0, o.p[1] * 2.1, o.p[2] * 1.9], t: o.t, f: o.f, cx: o.cx, cy: o.cy}; };
  V.poseDoor = function(){ var o = V.poseOver(); return {p: [0, o.p[1] * .5, o.p[2] * 1.55], t: [0, 120, 0], f: o.f * 1.25, cx: o.cx, cy: H * .5}; };
  // 앉은 자리의 눈. E = 지금 서 있는 곳, E1 = 가려는 곳, W3 = 걸어가는 중. 영상은 늘 앞의 큰 화면이고, 가까이 가면 커진다
  V.E = {x: 0, y: 60, z: 344}; V.E1 = {x: 0, y: 60, z: 344}; V.W3 = null; V.px = 0; V.py = 0; V.pxs = 0; V.pys = 0; V.sway = 0; V.k3 = 1; V.BR = null;
  V.eye = function(s){ return {x: s.x, y: s.y + (s.el >= 1 ? 96 : s.el > 0 ? 46 : 58), z: s.z + (s.el >= 1 ? 40 : 0), lift: s.el >= 1 ? 42 : 0}; };
  V.floor = function(x, z){ return hy(Math.hypot(x, z - 60)); };
  V.stand = function(s){ var e = V.eye(s); V.E = {x: e.x, y: e.y, z: e.z, lift: e.lift}; V.E1 = {x: e.x, y: e.y, z: e.z, lift: e.lift}; V.W3 = null; fitK(); V.dirty = true; };
  V.walkTo = function(s, dur){ var e = V.eye(s); V.E1 = {x: e.x, y: e.y, z: e.z, lift: e.lift}; V.W3 = RM ? null : {a: {x: V.E.x, y: V.E.y, z: V.E.z, lift: V.E.lift || 0}, t0: performance.now(), dur: dur || 1500}; if (RM) V.stand(s); };
  // 한 걸음: 옆(+ 오른쪽) · 앞(+ 무대 쪽)
  V.stepBy = function(side, fwd){ var e = V.E1, dx = SC[0] - e.x, dz = SC[2] - e.z, l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; V.W3 = null; var nx = e.x - dz * side + dx * fwd, nz = e.z + dx * side + dz * fwd, out = Math.hypot(nx, nz - 60), max = 720; if (out > max) { nx = nx / out * max; nz = 60 + (nz - 60) / out * max; }
    nz = Math.max(132, nz); nx = Math.max(-430, Math.min(430, nx)); V.E1 = {x: nx, z: nz, lift: e.lift || 0, y: V.floor(nx, nz) + 54 + (e.lift || 0)}; V.dirty = true; };
  function dist(e){ return Math.hypot(e.x - SC[0], e.y - SC[1], e.z - SC[2]); }
  function fitK(){ var b = V.BR; if (!b) return; var lo = Math.min(1, Math.max(.62, 200 / b.w, 200 / b.h, V.kMin || 0)), hi = V.kTop = Math.max(1, Math.min(1.45, V.roomK || 1)), k = Math.min(hi, Math.max(lo, Math.pow(440 / dist(V.E), .6)));
    var L9 = V.leftX || 8, R9 = (V.right || W) - 8; if (b.w * k > R9 - L9) k = Math.max(lo, (R9 - L9) / b.w);
    var half = b.w * k / 2, side = Math.max(-1, Math.min(1, V.E.x / 240)), room = Math.max(0, Math.min(b.cx - L9 - half, R9 - b.cx - half)), cx = b.cx - side * Math.min(room, W * .17); cx = R9 - L9 < half * 2 ? (L9 + R9) / 2 : Math.max(L9 + half, Math.min(R9 - half, cx)); if (V.padL && cx - half < V.padL) { if (b.w * k > R9 - V.padL) k = Math.max(Math.min(k, Math.max(200 / b.w, 200 / b.h)), (R9 - V.padL) / b.w); half = b.w * k / 2; cx = V.padL + half; } var sx = cx - b.cx;
    if (Math.abs(k - V.k3) > .0015 || Math.abs(sx - V.sx) > .4 || !V.VR.k) { V.k3 = k; V.sx = sx; V.VR = {left: cx - half, top: b.cy - b.h * k / 2, width: b.w * k, height: b.h * k, k: k}; if (V.onK) V.onK(k, sx); } }
  V.sx = 0;
  V.fitK = function(){ V.VR.k = 0; fitK(); };
  V.pose3 = function(live){ var r = V.MR || V.VR, e = V.E, p = [e.x, e.y, e.z], d = dist(e), f = r.width * V.k3 * d / 480;
    if (live) { p[0] += V.pxs * 20 + (RM ? 0 : Math.sin(performance.now() / 2600) * 2.4); p[1] += V.pys * -9 + V.bob; }
    return {p: p, t: SC, f: f, cx: r.left + r.width / 2 + (V.sx || 0), cy: r.top + r.height / 2}; };
  V.poseSeat = function(s){ V.stand(s); return V.pose3(); };
  V.bob = 0;
  // 노래의 초: 재생기가 알려 준 초에서 이어 센다. 멈추면 그 자리에서 멎고, 흔들림(V.live)이 잦아든다
  V.beat = {t: 0, at: 0, on: false}; V.live = 0; V.bp = 0; V.WAVE = 0; V.KEEP = null; V.SP = null;
  V.setBeat = function(t, on){ var b = V.beat, now = performance.now(), cur = b.on ? b.t + (now - b.at) / 1000 : b.t; on = !!on; if (on !== b.on || Math.abs(cur - t) > .12) { b.t = t; b.at = now; b.on = on; } };
  V.keepFx = function(col){ if (RM) return; V.KEEP = {t0: performance.now(), col: /^#[0-9a-f]{6}$/i.test(col || '') ? col : TH.col}; V.dirty = true; };
  function walk(now, dt){ var w = V.W3, b = V.E1, x0 = V.E.x, z0 = V.E.z; if (w) { var u = Math.min(1, (now - w.t0) / w.dur), e = ease(u); ['x', 'y', 'z', 'lift'].forEach(function(k){ V.E[k] = L(w.a[k] || 0, b[k] || 0, e); }); V.E.y += Math.sin(Math.PI * e) * 26; if (u >= 1) V.W3 = null; } else { var q = Math.min(1, dt * 11); ['x', 'y', 'z', 'lift'].forEach(function(k){ V.E[k] = L(V.E[k] || 0, b[k] || 0, q); }); }
    var go = Math.hypot(V.E.x - x0, V.E.z - z0) / Math.max(dt, .008); V.bob = L(V.bob, go > 12 ? Math.sin(now / 95) * Math.min(3.2, go * .012) : 0, .3); V.sway = L(V.sway, Math.max(-1, Math.min(1, (V.E.x - x0) / Math.max(dt, .008) / 260)), .12); V.pxs = L(V.pxs, V.px, Math.min(1, dt * 4)); V.pys = L(V.pys, V.py, Math.min(1, dt * 4)); fitK(); }
  var ease = function(t){ return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }, ss = function(a, b, x){ x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  V.fly = function(b, dur, o){ o = o || {}; var kb = o.km === 'in' ? 1 : o.km === 'out' ? 0 : V.K, lb = o.lum == null ? V.LUM : o.lum;
    return new Promise(function(res){
      if (RM || !dur) { cv.style.opacity = 0; setTimeout(function(){ V.C = b; V.K = kb; V.LUM = lb; V.dirty = true; cv.style.opacity = 1; res(); }, RM ? 200 : 0); return; }
      V.A = {a: V.C, b: b, t0: performance.now(), dur: dur, arc: o.arc || 0, km: o.km, kb: kb, la: V.LUM, lb: lb, res: res}; }); };
  function step(now){ var A = V.A, u = Math.max(0, Math.min(1, (now - A.t0) / A.dur)), e = ease(u), s = Math.sin(Math.PI * e), a = A.a, b = A.b, up = Math.pow(s, .7) * A.arc;
    V.C = {p: [L(a.p[0], b.p[0], e), L(a.p[1], b.p[1], e) + up, L(a.p[2], b.p[2], e) + up * .7], t: [L(a.t[0], b.t[0], e), L(a.t[1], b.t[1], e) - up * .45, L(a.t[2], b.t[2], e)], f: L(a.f, b.f, e) * (1 - (A.arc ? .16 : 0) * s), cx: L(a.cx, b.cx, e), cy: L(a.cy, b.cy, e)};
    if (A.km === 'in') V.K = ss(.66, 1, e); else if (A.km === 'out') V.K = 1 - ss(0, .32, e);
    V.LUM = L(A.la, A.lb, e);
    if (u >= 1) { var r = A.res; V.C = b; V.K = A.kb; V.LUM = A.lb; V.A = null; r(); } }
  // 값 하나를 시간에 따라 바꾸기(문 · 불 켜지기)
  var tweens = [];
  V.tween = function(key, to, dur){ return new Promise(function(res){ if (RM || !dur) { V[key] = to; V.dirty = true; res(); return; } tweens.push({key: key, a: V[key], b: to, t0: performance.now(), dur: dur, res: res}); }); };
  V.project = function(s, dy){ if (!V.C) return null; return build(V.C)(s.x, s.y + (dy || 0), s.z); };

  // 그리기 도구
  function rr(x, y, w, h, r){ g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); }
  function poly(P, pts, fill, stroke){ var q = pts.map(function(p){ return P(p[0], p[1], p[2]); }); if (q.some(function(v){ return !v; })) return; g.beginPath(); q.forEach(function(v, i){ if (i) g.lineTo(v[0], v[1]); else g.moveTo(v[0], v[1]); }); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1; g.stroke(); } }
  function tri(im, u0, v0, u1, v1, u2, v2, a, b, c){ var x0 = a[0], y0 = a[1], x1 = b[0], y1 = b[1], x2 = c[0], y2 = c[1], d = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0); if (!d) return;
    var m11 = ((x1 - x0) * (v2 - v0) - (x2 - x0) * (v1 - v0)) / d, m12 = ((y1 - y0) * (v2 - v0) - (y2 - y0) * (v1 - v0)) / d, m21 = ((x2 - x0) * (u1 - u0) - (x1 - x0) * (u2 - u0)) / d, m22 = ((y2 - y0) * (u1 - u0) - (y1 - y0) * (u2 - u0)) / d;
    var mx = (x0 + x1 + x2) / 3, my = (y0 + y1 + y2) / 3, ex = function(x, y){ var dx = x - mx, dy = y - my, l = Math.hypot(dx, dy) || 1; return [x + dx / l * .8, y + dy / l * .8]; }, e0 = ex(x0, y0), e1 = ex(x1, y1), e2 = ex(x2, y2);
    g.save(); g.beginPath(); g.moveTo(e0[0], e0[1]); g.lineTo(e1[0], e1[1]); g.lineTo(e2[0], e2[1]); g.closePath(); g.clip(); g.transform(m11, m12, m21, m22, x0 - m11 * u0 - m21 * v0, y0 - m12 * u0 - m22 * v0); g.drawImage(im, 0, 0); g.restore(); }
  function heart(x, y, s){ g.beginPath(); g.moveTo(x, y + s * .46); g.bezierCurveTo(x - s * .95, y - s * .1, x - s * .5, y - s * .8, x, y - s * .28); g.bezierCurveTo(x + s * .5, y - s * .8, x + s * .95, y - s * .1, x, y + s * .46); g.closePath(); }
  function glyph(x, y, s, sh){ sh = sh || TH.shape; var i, a, r;
    if (sh === '별') { g.beginPath(); for (i = 0; i < 10; i++) { a = i * Math.PI / 5 - Math.PI / 2; r = i % 2 ? s * .5 : s * 1.08; if (i) g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); else g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); }
    else if (sh === '반짝') star4(x, y, s * 1.2);
    else if (sh === '꽃') { g.beginPath(); for (i = 0; i < 5; i++) { a = i * Math.PI * 2 / 5 - Math.PI / 2; g.moveTo(x + Math.cos(a) * s * .52 + s * .5, y + Math.sin(a) * s * .52); g.arc(x + Math.cos(a) * s * .52, y + Math.sin(a) * s * .52, s * .5, 0, 6.3); } }
    else if (sh === '잎') { g.beginPath(); g.moveTo(x, y + s); g.bezierCurveTo(x - s * 1.1, y + s * .2, x - s * .7, y - s * .8, x, y - s); g.bezierCurveTo(x + s * .7, y - s * .8, x + s * 1.1, y + s * .2, x, y + s); g.closePath(); }
    else if (sh === '물방울') { g.beginPath(); g.moveTo(x, y - s * 1.1); g.bezierCurveTo(x + s * .95, y - s * .1, x + s * .9, y + s * .9, x, y + s * .9); g.bezierCurveTo(x - s * .9, y + s * .9, x - s * .95, y - s * .1, x, y - s * 1.1); g.closePath(); }
    else if (sh === '레몬') { g.beginPath(); g.moveTo(x - s * 1.15, y); g.bezierCurveTo(x - s * .8, y - s * .95, x + s * .8, y - s * .95, x + s * 1.15, y); g.bezierCurveTo(x + s * .8, y + s * .95, x - s * .8, y + s * .95, x - s * 1.15, y); g.closePath(); }
    else heart(x, y, s); }
  V.glyph = function(ctx, x, y, s, sh){ var o = g; g = ctx; try { glyph(x, y, s, sh); } finally { g = o; } };
  function star4(x, y, s){ g.beginPath(); for (var i = 0; i < 8; i++) { var a = i * Math.PI / 4 - Math.PI / 2, r = i % 2 ? s * .22 : s; if (i) g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); else g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); }
  function tag(x, y, txt, strong, gold){ g.font = (strong ? '700 ' : '600 ') + '15px ' + FONT; g.textAlign = 'center'; var pw = g.measureText(txt).width + 22, ph = 30; x = Math.max(pw / 2 + 6, Math.min(W - pw / 2 - 6, x)); rr(x - pw / 2, y - ph, pw, ph, 15); g.fillStyle = gold ? '#fff2be' : strong ? '#fff9ed' : 'rgba(20,18,27,.86)'; g.fill(); g.fillStyle = gold || strong ? '#14121b' : '#f6efe2'; g.textBaseline = 'middle'; g.fillText(txt, x, y - ph / 2 + 1); }
  function beam(x0, y0, ang, len, hw, col, al){ var x1 = x0 + Math.cos(ang - hw) * len, y1 = y0 + Math.sin(ang - hw) * len, x2 = x0 + Math.cos(ang + hw) * len, y2 = y0 + Math.sin(ang + hw) * len, gr = g.createLinearGradient(x0, y0, x0 + Math.cos(ang) * len, y0 + Math.sin(ang) * len); gr.addColorStop(0, 'rgba(' + col + ',' + al + ')'); gr.addColorStop(1, 'rgba(' + col + ',0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineTo(x2, y2); g.closePath(); g.fill(); }

  var QC = null;
  function cover(m, r){ var sw = m.naturalWidth, sh = sw * 9 / 16, sy = (m.naturalHeight - sh) / 2, ar = r.width / r.height, cw = Math.min(sw, sh * ar), ch = cw / ar; g.drawImage(m, (sw - cw) / 2, sy + (sh - ch) / 2, cw, ch, r.left, r.top, r.width, r.height); }
  function drawScreen(P){
    var a = pic(V.VA), r = V.MR || V.VR, K = V.K, hv = V.state === 'hall' && !V.A && V.hot ? V.seats.filter(function(s){ return s.id === V.hot && s.v; })[0] : null, ha = hv ? pic(hv.v) : null, m = ha || a;
    QC = null;
    if (K >= .999) { var v = V.VR; g.fillStyle = '#000'; g.fillRect(v.left, v.top, v.width, v.height); if (m) cover(m, v); return; }
    var N = 4, M = N + 1, pts = [];
    for (var j = 0; j <= N; j++) for (var i = 0; i <= N; i++) { var u = i / N, v2 = j / N, q = P(-240 + 480 * u, 310 - 270 * v2, -130); if (!q) return; pts.push(K > 0 ? [L(q[0], r.left + r.width * u, K), L(q[1], r.top + r.height * v2, K)] : q); }
    QC = [pts[0], pts[N], pts[M * M - 1], pts[M * N]]; g.fillStyle = '#000'; g.beginPath(); QC.forEach(function(p, i){ if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); g.closePath(); g.fill();
    if (!m) return; var sw = m.naturalWidth, chh = sw * 9 / 16, y0 = (m.naturalHeight - chh) / 2;
    for (var jj = 0; jj < N; jj++) for (var ii = 0; ii < N; ii++) { var p0 = pts[jj * M + ii], p1 = pts[jj * M + ii + 1], p2 = pts[(jj + 1) * M + ii + 1], p3 = pts[(jj + 1) * M + ii], u0 = sw * ii / N, u1 = sw * (ii + 1) / N, v0 = y0 + chh * jj / N, v1 = y0 + chh * (jj + 1) / N; tri(m, u0, v0, u1, v0, u1, v1, p0, p1, p2); tri(m, u0, v0, u1, v1, u0, v1, p0, p2, p3); }
  }

  // 공연장(위에서 본 그림): 금빛
  
  var FANS = []; (function(){ var s = 7, rnd = function(){ s = (s * 16807) % 2147483647; return s / 2147483647; }; for (var i = 0; i < 620; i++) { var u = rnd(), sd = i % 3; FANS.push(sd ? {x: (sd === 1 ? -1 : 1) * (500 + 250 * u), y: 24 + 210 * u, z: -180 + 760 * rnd(), c: rnd(), ph: rnd() * 6.3} : {x: -640 + 1280 * rnd(), y: 26 + 240 * u, z: -200 - 200 * u, c: rnd(), ph: rnd() * 6.3}); } })();
  function ground(tt, P, im, zM, al){ var k, i, zN = Math.min(620, zM);
    poly(P, [[-680, 20, -196], [680, 20, -196], [680, 280, -410], [-680, 280, -410]], '#0d1424');
    [-1, 1].forEach(function(s){ var z1 = Math.min(560, zM); if (z1 > -150) poly(P, [[s * 490, 20, -180], [s * 490, 20, z1], [s * 760, 250, z1], [s * 760, 250, -180]], '#0b1120'); });
    if (im) plate(P, im, [[-150, 372, -404], [150, 372, -404], [150, 268, -404], [-150, 268, -404]], .85); poly(P, [[-150, 372, -404], [150, 372, -404], [150, 268, -404], [-150, 268, -404]], '', 'rgba(255,255,255,.35)');
    g.globalCompositeOperation = 'lighter'; var nF = Math.floor(FANS.length * Math.max(.4, V.q));
    for (i = 0; i < nF; i++) { var f = FANS[i]; if (f.z > zM) continue; var p = P(f.x, f.y + (RM ? 0 : Math.abs(Math.sin(tt * 2.2 + f.ph)) * 3 * (.25 + V.live)), f.z); if (!p) continue; var fs = Math.min(18, Math.max(2.4, 9 * p[2])); g.globalAlpha = al * (.22 + .5 * f.c) * (RM ? .8 : .7 + .3 * Math.sin(tt * 1.7 + f.ph * 3)); g.drawImage(f.c < .5 ? SPW : SPV, p[0] - fs, p[1] - fs, fs * 2, fs * 2); }
    g.globalAlpha = al; g.globalCompositeOperation = 'source-over';
    poly(P, [[-470, 0, -176], [470, 0, -176], [470, 20, -176], [-470, 20, -176]], '#16233f', 'rgba(' + TH.rgb + ',.55)');
    var hzY = P(0, 0, -176); if (hzY) { var gg = g.createLinearGradient(0, hzY[1], 0, H); gg.addColorStop(0, '#1a6a36'); gg.addColorStop(1, '#0f3f22'); g.fillStyle = gg; if (zM < 9000) g.fillRect(0, hzY[1], W, H - hzY[1]); }
    for (k = 0; k < 14; k++) { var z0 = -176 + 58 * k, z2 = Math.min(z0 + 58, zN); if (z2 <= z0) break; poly(P, [[-470, 0, z0], [470, 0, z0], [470, 0, z2], [-470, 0, z2]], k % 2 ? '#1f7a3f' : '#1a6a36'); }
    var W1 = 'rgba(240,255,244,.82)', line = function(a, b){ if (a[1] > zN && b[1] > zN) return; var a2 = [a[0], 0.4, Math.min(a[1], zN)], b2 = [b[0], 0.4, Math.min(b[1], zN)], q = P(a2[0], 0, a2[2]); seg(P, a2, b2, W1, q ? Math.max(1.2, Math.min(5, 2.6 * q[2])) : 1.5); }, arc = function(cx, cz, r, a0, a1){ for (var j = 0; j < 20; j++) { var t0 = a0 + (a1 - a0) * j / 20, t1 = a0 + (a1 - a0) * (j + 1) / 20, za = cz + r * Math.sin(t0), zb = cz + r * Math.sin(t1); if (za > zN || zb > zN) continue; line([cx + r * Math.cos(t0), za], [cx + r * Math.cos(t1), zb]); } };
    line([-440, -120], [440, -120]); line([-440, -120], [-440, 600]); line([440, -120], [440, 600]); line([-200, -120], [-200, 40]); line([200, -120], [200, 40]); line([-200, 40], [200, 40]); line([-105, -120], [-105, -66]); line([105, -120], [105, -66]); line([-105, -66], [105, -66]); arc(0, -14, 88, .67, Math.PI - .67); line([-440, 340], [440, 340]); arc(0, 340, 92, 0, Math.PI * 2);
    // 골대와 그물
    for (k = 0; k <= 12; k++) seg(P, [-76 + 152 * k / 12, 0, -150], [-76 + 152 * k / 12, 50, -140], 'rgba(255,255,255,.28)', 1); for (k = 0; k <= 5; k++) seg(P, [-76, 10 * k, -150 + 2 * k], [76, 10 * k, -150 + 2 * k], 'rgba(255,255,255,.28)', 1);
    [[[-76, 0, -120], [-76, 50, -120]], [[76, 0, -120], [76, 50, -120]], [[-76, 50, -120], [76, 50, -120]]].forEach(function(e){ var q = P(e[0][0], e[0][1], e[0][2]); seg(P, e[0], e[1], '#ffffff', q ? Math.max(2, 4.6 * q[2]) : 2); }); [-76, 76].forEach(function(x){ seg(P, [x, 50, -120], [x, 50, -140], 'rgba(255,255,255,.6)', 1.5); });
    // 조명탑
    g.globalCompositeOperation = 'lighter'; [[-560, -260], [560, -260], [-700, 160], [700, 160]].forEach(function(t){ if (t[1] > zM) return; for (k = 0; k < 6; k++) { var q = P(t[0] + (k % 3 - 1) * 22, 430 + (k > 2 ? 22 : 0), t[1]); if (!q) continue; var fz = Math.min(120, Math.max(14, 62 * q[2])); g.globalAlpha = al * .95; g.drawImage(SPW, q[0] - fz, q[1] - fz, fz * 2, fz * 2); } }); g.globalAlpha = al; g.globalCompositeOperation = 'source-over'; }
  function drawHall(tt, P){
    var ex = V.exit ? 1 : 0, bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, ex ? '#3a1d12' : '#170c08'); bg.addColorStop(.55, ex ? '#1f100b' : '#0c0707'); bg.addColorStop(1, '#060405'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    if (TH.sport) { ground(tt, P, pic(V.VA), 9999, 1); } else {
    poly(P, [[-390, 0, -150], [390, 0, -150], [390, 430, -150], [-390, 430, -150]], ex ? '#2a160f' : '#150b09');
    poly(P, [[-270, 30, -130], [270, 30, -130], [270, 30, 60], [-270, 30, 60]], '#2b1a12', '#6b4424');
    poly(P, [[-270, 0, 60], [270, 0, 60], [270, 30, 60], [-270, 30, 60]], '#1a0f0b', '#ff943d');
    poly(P, [[-34, 30, 60], [34, 30, 60], [34, 22, 190], [-34, 22, 190]], '#241510', '#6b4424');
    g.globalCompositeOperation = 'lighter';
    var hz = P(0, 150, -125); if (hz) { var R = Math.min(1100, 520 * hz[2]), gr = g.createRadialGradient(hz[0], hz[1], 0, hz[0], hz[1], R); gr.addColorStop(0, 'rgba(255,190,110,.22)'); gr.addColorStop(1, 'rgba(255,150,60,0)'); g.fillStyle = gr; g.fillRect(hz[0] - R, hz[1] - R, R * 2, R * 2); }
    var bk = (1 - .55 * V.K) * (.5 + .5 * V.REV);
    [-300, -180, -60, 60, 180, 300].forEach(function(bx, i){ var sw = Math.sin(tt * .25 + i * 1.3) * 40, a = P(bx * .8, 398, -60); if (!a) return; [[70, .05], [40, .06], [16, .07]].forEach(function(q){ var b = P(bx * 2.1 + sw - q[0], 0, 330), c = P(bx * 2.1 + sw + q[0], 0, 330); if (!b || !c) return; var gr2 = g.createLinearGradient(a[0], a[1], (b[0] + c[0]) / 2, (b[1] + c[1]) / 2); gr2.addColorStop(0, 'rgba(255,236,190,' + (q[1] * bk * 1.5).toFixed(3) + ')'); gr2.addColorStop(1, 'rgba(255,170,90,0)'); g.fillStyle = gr2; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.closePath(); g.fill(); }); });
    g.globalCompositeOperation = 'source-over';
    var t0 = P(-350, 398, -60), t1 = P(350, 398, -60); if (t0 && t1) { g.strokeStyle = '#4a3020'; g.lineWidth = Math.max(1.5, 6 * t0[2]); g.beginPath(); g.moveTo(t0[0], t0[1]); g.lineTo(t1[0], t1[1]); g.stroke(); g.globalCompositeOperation = 'lighter'; for (var k = 0; k <= 10; k++) { var lp = P(-330 + 66 * k, 392, -60); if (lp) { var sz = Math.max(6, 60 * lp[2]); g.globalAlpha = .9; g.drawImage(SPW, lp[0] - sz / 2, lp[1] - sz / 2, sz, sz); } } g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
    poly(P, [[-252, 322, -131], [252, 322, -131], [252, 30, -131], [-252, 30, -131]], '#050404', '#ff943d');
    drawScreen(P); }
    BANDS.forEach(function(B){ var pa = B.a.map(function(p){ return P(p[0], p[1], p[2]); }), pb = B.b.map(function(p){ return P(p[0], p[1], p[2]); }); g.beginPath(); for (var j = 0; j < 26; j++) { var q0 = pa[j], q1 = pa[j + 1], q2 = pb[j + 1], q3 = pb[j]; if (!q0 || !q1 || !q2 || !q3) continue; g.moveTo(q0[0], q0[1]); g.lineTo(q1[0], q1[1]); g.lineTo(q2[0], q2[1]); g.lineTo(q3[0], q3[1]); g.closePath(); } g.fillStyle = B.col; g.fill(); });
    // 응원봉 바다: 무대 쪽 줄부터 켜진다
    g.globalCompositeOperation = 'lighter'; var amb = (.42 + .36 * V.K) * (ex ? .8 : 1), n = Math.floor(LIGHTS.length * V.q), lit = V.REV * 12.5;
    for (var i2 = 0; i2 < n; i2++) { var l = LIGHTS[i2], on = Math.min(1, Math.max(0, lit - l.row)); if (on <= 0) continue; var p = P(l.x + Math.sin(tt * .9 + l.ph) * 5, l.y + Math.cos(tt * 1.2 + l.ph) * 3, l.z); if (!p) continue; var wv = V.WAVE > 0 && V.WAVE < 1 ? Math.exp(-Math.pow((l.u - (V.WAVE * 1.5 - .25)) / .1, 2)) : 0, s2 = Math.min(64, Math.max(4.5, 24 * p[2])) * (1 + .7 * wv); if (p[0] < -s2 || p[0] > W + s2 || p[1] < -s2 || p[1] > H + s2) continue; g.globalAlpha = Math.min(1, on * amb * l.b * (.62 + .38 * Math.sin(tt * .7 + l.ph * 3)) * (1 + 2.2 * wv)); g.drawImage(l.c < .62 ? SPT : SPW, p[0] - s2 / 2, p[1] - s2 / 2 - wv * 9 * p[2], s2, s2); }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    // 자리
    var tags = [];
    V.seats.forEach(function(s){ var p = P(s.x, s.y + 14, s.z); if (!p) return; var sc = p[2], w = Math.min(90, Math.max(9, 26 * sc)), x = p[0], y = p[1], cur = V.at === s.id, memo = !!V.memoSeats[s.id];
      if (s.v && !ex) { g.globalCompositeOperation = 'lighter'; var R = Math.min(300, Math.max(54, 150 * sc)) * (memo ? 1.4 : 1); g.globalAlpha = Math.min(1, (memo ? 1 : .8) * (RM ? 1 : 1 + .08 * Math.sin(tt * 1.6 + s.x))); g.drawImage(cur ? SPL : SPW, x - R / 2, y - w * .5 - R / 2, R, R); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
      if (!ex && !(V.photos && V.state === 'hall')) { g.beginPath(); g.arc(x, y - w * .5, w * .5, 0, 6.3); g.fillStyle = s.v ? (cur ? '#ffdf4a' : '#fff2be') : 'rgba(12,10,12,.7)'; g.fill(); g.lineWidth = s.v ? 2 : 1.2; g.strokeStyle = s.v ? '#14121b' : 'rgba(255,242,190,.4)'; g.stroke(); if (!s.v) { g.strokeStyle = 'rgba(255,242,190,.6)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - w * .2, y - w * .5); g.lineTo(x + w * .2, y - w * .5); g.moveTo(x, y - w * .7); g.lineTo(x, y - w * .3); g.stroke(); } }
      if (V.hot === s.id && V.state === 'hall' && !V.A && !V.photos) { g.beginPath(); g.arc(x, y - w * .5, w * .95, 0, 6.3); g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1.5; g.stroke(); }
      tags.push([s, x, /^f\d*[13579]$/.test(s.id) ? y + 38 : y - w * 1.15 - 8, sc]); });
    // 진짜로 들어온 러비: 빛나는 캐릭터
    V.others.forEach(function(o, k){ var s = V.seats.filter(function(x){ return x.id === o.seat; })[0]; if (!s) return; var p = P(s.x + 26, s.y + 14, s.z + 10); if (!p) return; var im = V.img('/v5/lemon/' + o.char + '.png'), sz = Math.min(110, Math.max(34, 70 * p[2])); g.globalCompositeOperation = 'lighter'; g.globalAlpha = .9; g.drawImage(SPL, p[0] - sz, p[1] - sz * 1.5, sz * 2, sz * 2); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; if (im) g.drawImage(im, p[0] - sz / 2, p[1] - sz, sz, sz); });
    if (V.state === 'hall' && V.K < .9 && !ex) { g.globalAlpha = (1 - V.K) * Math.max(0, (V.REV - .6) / .4); var used9 = []; tags.forEach(function(t){ var s = t[0]; if (V.hot === s.id && !V.A || V.nolab && s.v) return; if (s.v && !V.photos) { var nm9 = W < 700 || H < 500 ? (s.short || s.name) : s.name; g.font = '600 15px ' + FONT; var w9 = g.measureText(nm9).width + 22, c9 = [[0, 0], [w9 / 2 + 14, 14], [-w9 / 2 - 14, 14], [0, -34], [0, 34]].map(function(d){ return [t[1] + d[0], t[2] + d[1]]; }), ok9 = c9.filter(function(c){ return !used9.some(function(u){ return Math.abs(u[0] - c[0]) < (u[2] + w9) / 2 + 4 && Math.abs(u[1] - c[1]) < 33; }); })[0] || c9[0]; used9.push([ok9[0], ok9[1], w9]); tag(ok9[0], ok9[1], nm9, false); } }); tags.forEach(function(t){ var s = t[0]; if (V.hot === s.id && !V.A && !V.photos) tag(t[1], t[2] + 2, s.v ? s.name : VW('scene1'), true); });
      if (V.says && V.says.length && !V.A && !V.photos && V.REV > .95) { var sy9 = V.says[RM ? 0 : Math.floor(tt / 3.6) % V.says.length], tg9 = tags.filter(function(t){ return t[0].id === sy9.seat; })[0]; if (tg9 && V.hot !== sy9.seat) { var up9 = /^f\d*[13579]$/.test(sy9.seat) ? tg9[2] - 38 - 26 : tg9[2] - 34; g.font = '700 15px ' + FONT; var bw9 = g.measureText('“' + sy9.text + '”').width + 22, bx9 = Math.max(bw9 / 2 + 6, Math.min(W - bw9 / 2 - 6, tg9[1])), hit9 = function(y){ return tags.some(function(t){ if (!t[0].v || t === tg9 && !/^f\d*[13579]$/.test(sy9.seat)) return false; var tw = (W < 700 || H < 500 ? (t[0].short || t[0].name) : t[0].name).length * 15 + 26; return Math.abs(t[1] - bx9) < (tw + bw9) / 2 + 2 && y > t[2] - 32 && y - 32 < t[2]; }); }; for (var n9 = 0; n9 < 5 && hit9(up9); n9++) up9 -= 17; var ph9 = RM ? 1 : Math.min(1, (tt / 3.6 % 1) * 6, (1 - tt / 3.6 % 1) * 6); g.globalAlpha = (1 - V.K) * Math.max(0, ph9); tag(tg9[1], up9, '“' + sy9.text + '”', true); } }
      g.globalAlpha = 1; }
    if (ex && V.stars) drawStars(tt, P);
  }
  // 퇴장: 별자리
  function drawStars(tt, P){ var st = V.stars, n = Math.min(st.length, Math.floor(V.starN)), pts = st.map(function(s){ return P(s.x, s.y + 60, s.z); }), T = V.tree, tp = T ? Math.min(1, (performance.now() - T.t0) / T.dur) : 0, te = ease(tp);
    var at = function(i){ var p = pts[i]; if (!p) return null; if (!T) return [p[0], p[1]]; var to = T.to[i]; return [L(p[0], to[0], te), L(p[1], to[1], te)]; };
    if (T) { // 별이 내려와 나무 한 그루
      var bx = W / 2, by = T.by, th = T.h * .56 * te, RR = T.h * .56 * te;
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = .55 * te; g.drawImage(SPL, bx - RR, by - T.h * .74 - RR * .75, RR * 2, RR * 1.5); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      g.fillStyle = 'rgba(240,180,143,.4)'; g.beginPath(); g.ellipse(bx, by + 4, T.h * .24 * te, T.h * .032, 0, 0, 6.3); g.fill();
      g.strokeStyle = '#f0b48f'; g.lineCap = 'round'; g.lineWidth = Math.max(8, T.h * .05); g.beginPath(); g.moveTo(bx, by); g.quadraticCurveTo(bx + T.h * .04, by - th * .5, bx, by - th); g.stroke();
      g.lineWidth = Math.max(3, T.h * .017); st.forEach(function(s, i){ if (s.dim) return; var to = T.to[i], k = Math.max(0, (te - .3) / .7); if (k <= 0) return; var jy = by - th * (.6 + .38 * ((i % 3) / 2)); g.beginPath(); g.moveTo(bx, jy); g.quadraticCurveTo(L(bx, to[0], .25), L(jy, to[1], .8), L(bx, to[0], k), L(jy, to[1], k)); g.stroke(); }); }
    g.strokeStyle = 'rgba(255,242,190,' + (T ? .7 * (1 - te) : .7) + ')'; g.lineWidth = 2; g.beginPath(); var first = true, bright = [];
    for (var i = 0; i < n; i++) { if (st[i].dim) continue; var p = at(i); if (!p) continue; bright.push(i); if (first) { g.moveTo(p[0], p[1]); first = false; } else g.lineTo(p[0], p[1]); } g.stroke();
    for (var j = 0; j < n; j++) { var s = st[j], q = at(j); if (!q) continue; var sz = s.dim ? 9 : 22 + 3 * Math.sin(tt * 1.3 + j);
      if (T && !s.dim && te > .8) { g.fillStyle = s.col || '#fff2be'; heart(q[0], q[1], 19); g.fill(); g.strokeStyle = '#14121b'; g.lineWidth = 1.5; g.stroke(); continue; }
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = s.dim ? .5 : 1; g.drawImage(SPW, q[0] - sz * 1.6, q[1] - sz * 1.6, sz * 3.2, sz * 3.2); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.fillStyle = s.dim ? 'rgba(255,253,245,.6)' : '#fffdf5'; star4(q[0], q[1], sz); g.fill(); }
    if (!T) for (var k2 = 0; k2 < n; k2++) { var s3 = st[k2], q3 = at(k2); if (q3 && s3.label) tag(q3[0], q3[1] > H * .6 ? q3[1] - 26 : q3[1] + 56, s3.label, false); }
  }
  // 앉은 자리: 영상 네모 위에는 아무것도 그리지 않는다(둘레에만)
  var SEA = [], PEO = [], seaKey = '';
  function mkSea(x0, x1, yC, yB){ var key = [Math.round(x0), Math.round(x1), Math.round(yC), Math.round(yB), V.q.toFixed(2)].join('/'); if (key === seaKey) return; seaKey = key; SEA = []; PEO = [];
    var s2 = 5, r2 = function(){ return (s2 = s2 * 16807 % 2147483647) / 2147483647; }, area = Math.max(1, (yB - yC) * (x1 - x0)), n = Math.round(Math.max(70, Math.min(680, area / 300)) * V.q);
    for (var i = 0; i < n; i++) { var z = Math.pow(r2(), .8); SEA.push({x: r2() * 1.1 - .05, z: z, ph: r2() * 6.28, b: .35 + r2() * .6, c: r2(), h: z > .42 && r2() < .5}); }
    SEA.sort(function(a, b){ return a.z - b.z; });
    [.5, .74, 1].forEach(function(z, ri){ for (var k = 0; k < 24; k++) PEO.push({z: z, k: k, ri: ri, j: r2(), r: .82 + r2() * .36, dy: r2(), arm: r2() < .36 ? (r2() < .5 ? -1 : 1) : 0, ph: r2() * 6.28}); }); }
  // 꾸밈 관객: 얼굴 없는 그림자
  function person(x, y, R, col, sd2, p, tt){
    g.fillStyle = col; g.beginPath(); g.moveTo(x - R * 2.3, y + R * 3.4); g.bezierCurveTo(x - R * 2.3, y + R * 1.5, x - R * 1.1, y + R * 1.08, x - R * .42, y + R * .95); g.lineTo(x + R * .42, y + R * .95); g.bezierCurveTo(x + R * 1.1, y + R * 1.08, x + R * 2.3, y + R * 1.5, x + R * 2.3, y + R * 3.4); g.closePath(); g.fill();
    g.beginPath(); g.ellipse(x, y, R * .9, R, 0, 0, 6.3); g.fill();
    if (p.arm) { var sw = RM ? 0 : Math.sin(tt * 1.15 + p.ph) * R * .3, ax = x + p.arm * R * 1.95, hx = ax + sw * .4 + p.arm * R * .15, hy3 = y - R * .75; g.strokeStyle = col; g.lineWidth = R * .6; g.lineCap = 'round'; g.beginPath(); g.moveTo(ax, y + R * 2); g.lineTo(hx, hy3); g.stroke();
      var tx = hx + sw * .8, ty = hy3 - R * 1.5; g.strokeStyle = 'rgba(214,200,255,.75)'; g.lineWidth = Math.max(1.5, R * .13); g.beginPath(); g.moveTo(hx, hy3); g.lineTo(tx, ty + R * .4); g.stroke();
      g.globalCompositeOperation = 'lighter'; g.drawImage(SPV, tx - R * 1.5, ty - R * 1.5, R * 3, R * 3); g.globalCompositeOperation = 'source-over'; g.fillStyle = CL; glyph(tx, ty, R * .62); g.fill(); }
    var c0 = -Math.PI / 2 - sd2 * .75; g.strokeStyle = 'rgba(200,178,255,' + (.2 + .32 * p.z) + ')'; g.lineWidth = Math.max(1, R * .08); g.beginPath(); g.ellipse(x, y, R * .9 - 1, R - 1, 0, c0 - .8, c0 + .8); g.stroke(); }
  function stage(tt, a, S, r, kx, sd2, el, u, right, Hf){
    var l = S.left, t = S.top, w = S.width, h = S.height, cx = l + w / 2, bot = t + h, sw = (w - r.width) / 2, i, k;
    g.globalCompositeOperation = 'lighter';
    if (t > 26) for (i = 0; i < 9; i++) beam(l + w * (i + .5) / 9, t - h * .03, -Math.PI / 2 + (i - 4) * .17 - sd2 * .28 + (RM ? 0 : Math.sin(tt * .21 + i * 1.7) * .05), t * 2.4 + 160, .05, i % 2 ? '238,224,255' : '134,82,255', .2 * a);
    g.globalCompositeOperation = 'source-over';
    if (sw >= 24) { // 무대 안쪽: 영상 양옆
      var wg = g.createLinearGradient(0, t, 0, bot); wg.addColorStop(0, '#0a071c'); wg.addColorStop(.72, '#191140'); wg.addColorStop(1, '#2b1e60'); g.fillStyle = wg; g.fillRect(l, t, w, h);
      var n = Math.max(1, Math.floor(sw / 92)), cw = Math.max(5, Math.min(14, sw * .07));
      [[-1, l], [1, r.left + r.width]].forEach(function(e){ for (var k2 = 0; k2 < n; k2++) { var x = e[1] + sw * (k2 + .5) / n, gr = g.createLinearGradient(0, t, 0, bot); gr.addColorStop(0, 'rgba(134,82,255,.2)'); gr.addColorStop(.5, 'rgba(238,224,255,.8)'); gr.addColorStop(1, 'rgba(134,82,255,.3)'); g.fillStyle = gr; var kk = kx(x), hh = Math.min(h * .9, h * (.6 + .2 * ((k2 + (e[0] > 0 ? 1 : 0)) % 2)) * kk), y1 = t + h * .06 / kk; g.fillRect(x - cw / 2, y1, cw, hh); g.globalAlpha = a * .5; g.fillRect(x - cw * 1.5, y1, cw * .4, hh); g.fillRect(x + cw * 1.1, y1, cw * .4, hh); g.globalAlpha = a; } });
      g.globalCompositeOperation = 'lighter';
      if (sw >= 110) { var m = Math.max(2, Math.floor(sw / 100)); [[-1, l], [1, r.left + r.width]].forEach(function(e, si){ for (var k3 = 0; k3 < m; k3++) beam(e[1] + sw * (k3 + .4) / m, t, Math.PI / 2 + (si ? -.2 : .2) + (k3 - m / 2) * .12 - sd2 * .12 + (RM ? 0 : Math.sin(tt * .19 + k3 * 2.3 + si) * .07), h * 1.04, .12, k3 % 2 ? '238,224,255' : '150,110,255', .24 * a); });
        for (k = 0; k < 4; k++) { var hx = ((k * .31 + (RM ? 0 : tt * .009 * (k % 2 ? 1 : -1))) % 1.2 + 1.2) % 1.2 - .1, R = h * (.34 + .08 * k); g.globalAlpha = a * .42; g.drawImage(SPH, l + hx * w - R, t + h * (.5 + .1 * k) - R * .5, R * 2, R); } g.globalAlpha = a; }
      var fg = g.createLinearGradient(0, bot - h * .18, 0, bot); fg.addColorStop(0, 'rgba(182,153,255,0)'); fg.addColorStop(1, 'rgba(214,196,255,.34)'); g.fillStyle = fg; g.fillRect(l, bot - h * .18, w, h * .18);
      g.globalCompositeOperation = 'source-over'; }
    // 조명대
    var x0 = l - w * .1, x1 = l + w * 1.1, yb = t - Math.max(4, h * .022), th = Math.max(10, Math.min(30, h * .05));
    g.beginPath(); g.moveTo(x0, yb - th * kx(x0)); g.lineTo(x1, yb - th * kx(x1)); g.lineTo(x1, yb); g.lineTo(x0, yb); g.closePath(); g.fillStyle = '#120d24'; g.fill(); g.strokeStyle = '#3a2d68'; g.lineWidth = 1; g.stroke();
    g.beginPath(); for (k = 0; k <= 30; k++) { var xa = L(x0, x1, k / 30), ya = k % 2 ? yb : yb - th * kx(xa); if (k) g.lineTo(xa, ya); else g.moveTo(xa, ya); } g.stroke();
    g.globalCompositeOperation = 'lighter'; for (k = 0; k <= 12; k++) { var xl = L(x0 + 10, x1 - 10, k / 12), sl = 30 * u * kx(xl); g.drawImage(SPV, xl - sl / 2, yb - sl / 2, sl, sl); } g.globalCompositeOperation = 'source-over';
    if (sw < 24) [[-1, r.left], [1, r.left + r.width]].forEach(function(e){ var s = e[0], xe = e[1], pw = Math.max(8, w * .04) * kx(xe); if (s < 0 ? xe - pw < -4 : xe + pw > right + 40) return; var gx = s < 0 ? xe - pw - 8 : xe + 8, gr = g.createLinearGradient(0, t, 0, bot); gr.addColorStop(0, '#8652ff'); gr.addColorStop(.5, '#eee0ff'); gr.addColorStop(1, '#8652ff'); g.globalAlpha = a * .75; g.fillStyle = gr; for (var c = 0; c < 3; c++) g.fillRect(gx + c * pw / 3 + 1, t, pw / 3 - 2.5, h); g.globalAlpha = a; });
    // 무대 턱
    var y0 = bot + 3, lipH = Math.min(40, h * (.03 + .035 * (1 - el))), lx0 = l - w * .13, lx1 = l + w * 1.13, lg = g.createLinearGradient(0, y0, 0, y0 + lipH * 1.3); lg.addColorStop(0, '#3a2a70'); lg.addColorStop(1, '#0e0a1e');
    g.beginPath(); g.moveTo(lx0, y0); g.lineTo(lx1, y0); g.lineTo(lx1, y0 + lipH * kx(lx1)); g.lineTo(lx0, y0 + lipH * kx(lx0)); g.closePath(); g.fillStyle = lg; g.fill();
    g.strokeStyle = '#eee0ff'; g.lineWidth = 2; g.beginPath(); g.moveTo(lx0, y0); g.lineTo(lx1, y0); g.stroke();
    var yC = y0 + lipH * Math.max(kx(lx0), kx(lx1)) + 4;
    if (el > .3) { g.beginPath(); g.moveTo(cx - w * .05, y0 + lipH); g.lineTo(cx + w * .05, y0 + lipH); g.lineTo(cx + w * .09, y0 + lipH + (Hf - y0) * .3 * el); g.lineTo(cx - w * .09, y0 + lipH + (Hf - y0) * .3 * el); g.closePath(); g.fillStyle = '#1d143c'; g.fill(); g.strokeStyle = 'rgba(182,153,255,.6)'; g.lineWidth = 1.5; g.stroke(); }
    g.globalCompositeOperation = 'lighter';
    g.save(); g.translate(cx, y0); g.scale(1, .3); var ug = g.createRadialGradient(0, 0, 0, 0, 0, w * .62); ug.addColorStop(0, 'rgba(214,196,255,.42)'); ug.addColorStop(1, 'rgba(134,82,255,0)'); g.fillStyle = ug; g.fillRect(-w, 0, w * 2, w); g.restore();
    for (k = 0; k < 7; k++) beam(l + w * (k + .5) / 7, y0 + 2, Math.PI / 2 + (k - 3) * .3 - sd2 * .34 + (RM ? 0 : Math.sin(tt * .17 + k * 2.1) * .06), (Hf - y0) * 1.7 + 120, .075, k % 2 ? '134,82,255' : '238,224,255', (k % 2 ? .2 : .11) * a);
    for (k = 0; k < 4; k++) { var hx2 = ((k * .29 + (RM ? 0 : tt * .011 * (k % 2 ? 1 : -1))) % 1.3 + 1.3) % 1.3 - .15, R2 = (190 + 70 * k) * u; g.globalAlpha = a * .5; g.drawImage(SPH, hx2 * right - R2, yC + (Hf - yC) * (.1 + .2 * k) - R2 * .55, R2 * 2, R2 * 1.1); } g.globalAlpha = a;
    g.globalCompositeOperation = 'source-over';
    return yC; }
  function crowd(tt, a, x0, x1, yC, yB, u, q, r){
    var band = yB - yC, el = q.el, sd2 = q.sd, cw = x1 - x0; if (band < 10 || cw < 20) return; mkSea(x0, x1, yC, yB); var sl2 = V.slide * W * .22, i;
    var dk = g.createLinearGradient(0, yC, 0, yB); dk.addColorStop(0, 'rgba(8,6,18,0)'); dk.addColorStop(.55, 'rgba(8,6,18,.45)'); dk.addColorStop(1, 'rgba(6,5,14,.8)'); g.fillStyle = dk; g.fillRect(x0, yC, cw, band);
    g.globalCompositeOperation = 'lighter';
    for (i = 0; i < SEA.length; i++) { var o = SEA[i], yy = yC + band * (.03 + (el ? .84 : .7) * Math.pow(o.z, 1.3)), sz = (2.4 + 12 * o.z * o.z) * u * (el ? .85 : 1), sw = RM ? 0 : Math.sin(tt * 1.15 + o.ph), xx = x0 + o.x * cw + sl2 * (.3 + o.z) + sw * sz * .5; g.globalAlpha = a * o.b * (RM ? .85 : .68 + .32 * Math.sin(tt * .7 + o.ph * 3)); g.drawImage(o.c < .78 ? SPV : SPW, xx - sz * 2, yy - sz * 2, sz * 4, sz * 4);
      if (o.h && sz > 5.5) { g.globalCompositeOperation = 'source-over'; g.strokeStyle = 'rgba(214,200,255,.55)'; g.lineWidth = Math.max(1, sz * .16); g.beginPath(); g.moveTo(xx, yy + sz * .5); g.lineTo(xx - sw * sz * .5, yy + sz * 3.2); g.stroke(); g.fillStyle = CL; glyph(xx, yy, sz * .95); g.fill(); g.globalCompositeOperation = 'lighter'; } }
    g.globalAlpha = a; g.globalCompositeOperation = 'source-over';
    var rows = el >= .9 ? [[.5, .5]] : band < 70 ? [[1, -1]] : band < 130 ? [[.74, .58], [1, 1]] : el > 0 ? [[.5, .5], [.74, .8]] : [[.5, .48], [.74, .72], [1, .97]];
    rows.forEach(function(rw, ri){ PEO.forEach(function(p){ if (p.z !== rw[0]) return; var R = (6 + 30 * p.z * p.z) * u * q.ps * p.r, gap = R * 4.3, x = x0 + (p.k + p.j * .45) * gap - gap * .6 + (ri % 2 ? gap * .5 : 0) + sl2 * (.5 + p.z); if (x - R * 3 > x1 + 20 || x + R * 3 < x0 - 20) return; var y = rw[1] < 0 ? yB - R * .25 : yC + band * rw[1] + (p.dy - .5) * R * .5; person(x, y, R, p.z > .9 ? '#0a0814' : p.z > .6 ? '#110d24' : '#191336', sd2, p, tt); }); });
    if (el >= .9) { var ry = yB - Math.max(18, 30 * u); g.fillStyle = '#0c0a17'; g.fillRect(x0, ry, cw, yB - ry); g.fillStyle = 'rgba(238,224,255,.3)'; g.fillRect(x0, ry, cw, 2); }
    // 같이 들어온 러비: 빛나는 캐릭터
    V.others.forEach(function(o, k){ var sz = Math.max(44, Math.min(86, band * .5)), x = Math.max(x0 + 12, (V.actR || 0) + 30) + 16 + k * (sz + 76), y = yB - sz - 10, im = V.img('/v5/lemon/' + o.char + '.png'); g.globalCompositeOperation = 'lighter'; g.drawImage(SPL, x - sz * .5, y - sz * .5, sz * 2, sz * 2); g.globalCompositeOperation = 'source-over'; if (im) g.drawImage(im, x, y, sz, sz); tag(x + sz / 2, y - 2, o.name + ' · ' + o.seatName, false, true); if (o.say && Date.now() - o.sayAt < 7000) tag(x + sz / 2, y - 36, o.say.length > 18 ? o.say.slice(0, 17) + '…' : o.say, true); });
    myStick(tt, x0, x1, yB, band, r); }
  // 내 응원봉: 하트 나무. 걸으면 몸을 따라 흔들린다
  function myStick(tt, x0, x1, yB, band, r){ var i, room = x1 - r.left - r.width;
    var HS = Math.max(36, Math.min(V.land ? 66 : 104, band * .42)), len = Math.max(64, Math.min(band * .78, HS * 2.7)), xs = room > HS * 2.4 ? r.left + r.width + room * .5 : Math.min(x1 - HS * 1.25, Math.max(x0 + HS, r.left + r.width * .86)), swing = RM ? 0 : (Math.sin(V.bp) * V.live + Math.sin(tt * .9) * .1 * (1 - V.live)) * rad(9), tx9 = xs - (V.sway || 0) * 26, ty9 = yB + len * .2 + Math.abs(V.sway || 0) * 10, th9 = swing + rad(7) + (V.sway || 0) * .16, kp = V.KEEP ? Math.max(0, Math.sin(Math.min(1, (performance.now() - V.KEEP.t0) / 1500) * Math.PI)) : 0;
    g.save(); g.translate(tx9, ty9); g.rotate(th9); V.SP = [tx9 + (len + HS * .3) * Math.sin(th9), ty9 - (len + HS * .3) * Math.cos(th9)];
    g.strokeStyle = '#17112c'; g.lineCap = 'round'; g.lineWidth = HS * .62; g.beginPath(); g.moveTo(HS * .1, -len * .2); g.lineTo(HS * .9, len * .5); g.stroke();
    var stg = g.createLinearGradient(-5, 0, 5, 0); stg.addColorStop(0, '#b9a8e8'); stg.addColorStop(.5, CL); stg.addColorStop(1, '#a998d8'); g.fillStyle = stg; rr(-HS * .07, -len, HS * .14, len * .62, 3); g.fill();
    g.fillStyle = '#2b2148'; rr(-HS * .17, -len * .46, HS * .34, len * .6, HS * .14); g.fill();
    g.fillStyle = '#17112c'; rr(-HS * .36, -len * .36, HS * .72, HS * .62, HS * .2); g.fill(); g.strokeStyle = 'rgba(182,153,255,.35)'; g.lineWidth = 1.5; for (i = 1; i < 4; i++) { g.beginPath(); g.moveTo(-HS * .3, -len * .36 + HS * .155 * i); g.lineTo(HS * .3, -len * .36 + HS * .155 * i); g.stroke(); }
    var hy2 = -len - HS * .3, hs2 = HS * (TH.shape === '하트' ? 1 : TH.shape === '꽃' ? .78 : .84) * (1 + .12 * kp); if (V.stickOn) { g.globalCompositeOperation = 'lighter'; g.drawImage(SPV, -HS * 1.9, hy2 - HS * 1.9, HS * 3.8, HS * 3.8); if (kp > 0) { g.globalAlpha *= kp; g.drawImage(SPW, -HS * 2.6, hy2 - HS * 2.6, HS * 5.2, HS * 5.2); g.globalAlpha /= kp; } g.globalCompositeOperation = 'source-over'; }
    glyph(0, hy2, hs2); g.fillStyle = V.stickOn ? (kp > .05 && V.KEEP ? V.KEEP.col : '#fbf8ff') : '#3b3160'; g.fill(); g.strokeStyle = TH.col; g.lineWidth = Math.max(2, HS * .05); g.stroke();
    
    if (V.stickOn && !(kp > .05 && V.KEEP)) { var ig = g.createLinearGradient(0, hy2 - hs2, 0, hy2 + hs2); ig.addColorStop(0, TH.col); ig.addColorStop(1, TH.col2 || TH.col); glyph(0, hy2, hs2 * .97); g.globalAlpha *= .62; g.fillStyle = ig; g.fill(); g.globalAlpha /= .62; glyph(0, hy2, hs2 * .46); g.fillStyle = '#ffffff'; g.fill(); }
    if (TH.shape === '하트') { g.fillStyle = V.stickOn ? CL : '#4a3f78'; g.beginPath(); g.ellipse(HS * .52, hy2 - HS * .66, HS * .26, HS * .12, -.7, 0, 6.3); g.fill(); }
    g.restore(); }
  // ── 앉은 자리: 진짜 깊이가 있는 공연장. 사람 · 응원봉 · 조명 · 먼지가 저마다 제자리에 있어서, 걸으면 가까운 것은 크게, 먼 것은 조금 움직인다 ──
  var PPL = [], DUST = [], AMB = null, ambKey = '';
  (function(){ var s3 = 7, r3 = function(){ return (s3 = s3 * 16807 % 2147483647) / 2147483647; };
    for (var z = 112, ri = 0; z < 1010; z += 31, ri++) for (var x = -650 + (ri % 2) * 14; x <= 650; x += 29) { var px = x + (r3() - .5) * 12, pz = z + (r3() - .5) * 11, r = r3(); if (Math.abs(px) < 50 && pz < 215) continue; PPL.push({x: px, z: pz, y: hy(Math.hypot(px, pz - 60)), r: .86 + r3() * .3, ph: r3() * 6.28, on: r < .7, arm: r < .7 ? (r3() < .5 ? -1 : 1) : 0, c: r3(), k: r3()}); }
    PPL.sort(function(a, b){ return a.z - b.z; });
    for (var i = 0; i < 90; i++) DUST.push({x: (r3() - .5) * 900, y: 40 + r3() * 330, z: -60 + r3() * 620, ph: r3() * 6.28, b: .3 + r3() * .7}); })();
  // 옆 화면의 빛: 지금 나오는 무대 사진을 아주 작게 줄였다가 크게 편 것(무대 색이 공연장에 번진다)
  function amb(){ var m = pic(V.VA); if (!m) return null; if (ambKey !== V.VA) { ambKey = V.VA; AMB = AMB || document.createElement('canvas'); AMB.width = 16; AMB.height = 9; var c = AMB.getContext('2d'), sw = m.naturalWidth, sh = sw * 9 / 16; c.filter = 'saturate(1.5)'; c.drawImage(m, sw * .28, (m.naturalHeight - sh) / 2, sw * .44, sh, 0, 0, 16, 9); c.fillStyle = 'rgba(76,30,190,.34)'; c.fillRect(0, 0, 16, 9); } return AMB; }
  function plate(P, im, q, al){ var p = q.map(function(v){ return P(v[0], v[1], v[2]); }); if (p.some(function(v){ return !v; })) return; var o = g.globalAlpha; g.globalAlpha = o * al; tri(im, 0, 0, 16, 0, 16, 9, p[0], p[1], p[2]); tri(im, 0, 0, 16, 9, 0, 9, p[0], p[2], p[3]); g.globalAlpha = o; }
  function seg(P, a, b, col, w){ var p = P(a[0], a[1], a[2]), q = P(b[0], b[1], b[2]); if (!p || !q) return; g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); }
  function cone(P, a, b, r, col, al){ var p = P(a[0], a[1], a[2]), q = P(b[0], b[1], b[2]); if (!p || !q) return; var dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1, w0 = Math.max(1, 3 * p[2]), w1 = r * q[2], nx = -dy / l, ny = dx / l, gr = g.createLinearGradient(p[0], p[1], q[0], q[1]); gr.addColorStop(0, 'rgba(' + col + ',' + al + ')'); gr.addColorStop(1, 'rgba(' + col + ',0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(p[0] - nx * w0, p[1] - ny * w0); g.lineTo(p[0] + nx * w0, p[1] + ny * w0); g.lineTo(q[0] + nx * w1, q[1] + ny * w1); g.lineTo(q[0] - nx * w1, q[1] - ny * w1); g.closePath(); g.fill(); }
  var LC = ['150,110,255', '238,224,255', '255,120,190', '110,160,255'];
  
  //   천장 조명대에서 줄 네 개로 매달리고, 양옆에는 빛 기둥이 선다. 영상 위에는 그리지 않는다(둘레에만)
  function casing(tt, P, im, r, right, a){
    var b = Math.max(7, Math.min(18, r.height * .03)), l = r.left - b, t = r.top - b, w = r.width + b * 2, h = r.height + b * 2, x0 = P(-250, 180, -131), x1 = P(250, 180, -131), k, i, beat = RM ? .6 : .55 + .45 * Math.pow(Math.max(0, Math.cos(V.bp || 0)), 2) * V.live;
    // 뒤로 번지는 화면빛
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = a * .8; var gw = w * .5 + h * .55, gh = h * .5; g.drawImage(SPH, l - gw, t - gh, w + gw * 2, h + gh * 2); g.globalAlpha = a; g.globalCompositeOperation = 'source-over';
    // 빛 기둥: 전광판과 날개 화면 사이를 채운다. 가까운 것일수록 높다
    if (x0 && x1) { g.globalCompositeOperation = 'lighter'; [[l - 10, x0[0], -1], [l + w + 10, x1[0], 1]].forEach(function(e){ var gap = (e[1] - e[0]) * e[2]; if (gap < 46) return; var n = Math.max(1, Math.min(7, Math.floor(gap / 74))), st = gap / n; for (k = 0; k < n; k++) { var x = e[0] + e[2] * st * (k + .5), hh = h * (.94 - .5 * (k + .5) / n) * (.88 + .12 * Math.sin((RM ? 0 : tt * 1.1) + k * 1.4)), y1 = t + h - hh, cw = Math.max(5, Math.min(15, st * .13)), gr = g.createLinearGradient(0, y1, 0, t + h); gr.addColorStop(0, 'rgba(' + TH.rgb + ',.1)'); gr.addColorStop(.45, 'rgba(' + LC[1] + ',' + (.5 * beat + .2).toFixed(2) + ')'); gr.addColorStop(1, 'rgba(' + TH.rgb + ',.5)'); g.fillStyle = gr; rr(x - cw / 2, y1, cw, hh, cw / 2); g.fill(); g.globalAlpha = a * .5; g.drawImage(SPV, x - cw * 4, y1 + hh * .3, cw * 8, hh * .6); g.globalAlpha = a; } }); g.globalCompositeOperation = 'source-over'; }
    // 매단 줄과 받침
    g.strokeStyle = 'rgba(150,132,205,.75)'; g.lineWidth = 1.6; [.1, .37, .63, .9].forEach(function(u){ g.beginPath(); g.moveTo(l + w * u, 0); g.lineTo(l + w * u, t); g.stroke(); });
    var fl = P(0, 30, -120), fy = fl ? Math.max(t + h, fl[1]) : t + h; if (fy > t + h + 3) { g.fillStyle = '#1b1437'; [.14, .86].forEach(function(u){ g.fillRect(l + w * u - b * .5, t + h - 1, b, fy - t - h + 2); }); }
    // 틀
    g.save(); g.shadowColor = TH.col; g.shadowBlur = 26; g.fillStyle = '#0b0816'; rr(l, t, w, h, b * .7); g.fill(); g.restore();
    var eg = g.createLinearGradient(l, t, l, t + h); eg.addColorStop(0, '#4a3d7c'); eg.addColorStop(.5, '#221a42'); eg.addColorStop(1, '#3a2e66'); g.strokeStyle = eg; g.lineWidth = Math.max(2, b * .3); rr(l + 1, t + 1, w - 2, h - 2, b * .65); g.stroke();
    g.strokeStyle = 'rgba(' + TH.rgb + ',.9)'; g.lineWidth = 1.6; g.strokeRect(r.left - 2.500, r.top - 2.500, r.width + 5, r.height + 5);
    // 모서리 전구
    g.globalCompositeOperation = 'lighter'; [[l, t], [l + w, t], [l, t + h], [l + w, t + h]].forEach(function(c){ var z = b * 2.200; g.globalAlpha = a * beat; g.drawImage(SPV, c[0] - z, c[1] - z, z * 2, z * 2); }); g.globalAlpha = a; g.globalCompositeOperation = 'source-over'; }
  function drawSeat(tt, a){
    var r = V.VR, right = V.right || W, Hf = Math.min(H, V.bottom || H), P = build(V.pose3(true)), im = amb(), i, k, el = (V.E.lift || 0) / 42;
    g.save(); g.beginPath(); g.rect(0, 0, W, H); g.rect(r.left - 1, r.top - 1, r.width + 2, r.height + 2); g.clip('evenodd'); g.globalAlpha = a;
    var bg = g.createLinearGradient(0, 0, 0, Hf); bg.addColorStop(0, '#07050f'); bg.addColorStop(.6, '#150c30'); bg.addColorStop(1, '#07060f'); g.fillStyle = bg; g.fillRect(0, 0, W, Hf);
    if (TH.sport) { ground(tt, P, im, V.E.z - 10, a); V.SP = [right * .5, Hf - 40]; } else {
    // 뒤 벽과 큰 화면 · 양옆 날개 화면
    poly(P, [[-760, 0, -170], [760, 0, -170], [760, 470, -170], [-760, 470, -170]], '#0c0820');
    if (im) { plate(P, im, [[-520, 330, -40], [-268, 318, -126], [-268, 34, -126], [-520, 22, -40]], .62); plate(P, im, [[268, 318, -126], [520, 330, -40], [520, 22, -40], [268, 34, -126]], .62); }
    g.globalCompositeOperation = 'lighter';
    [-1, 1].forEach(function(sd4){ for (k = 0; k < 11; k++) { var u4 = (k + .5) / 11, x4 = sd4 * (268 + 252 * u4), z4 = -126 + 86 * u4, h4 = .25 + .7 * Math.abs(Math.sin((RM ? 0 : tt * 1.3) + k * .74 + sd4)), p4 = P(x4, 34, z4), q4 = P(x4, 34 + 270 * h4, z4); if (!p4 || !q4) continue; var gr4 = g.createLinearGradient(0, p4[1], 0, q4[1]); gr4.addColorStop(0, 'rgba(' + LC[2] + ',.42)'); gr4.addColorStop(1, 'rgba(' + TH.rgb + ',0)'); g.strokeStyle = gr4; g.lineWidth = Math.max(1.5, 11 * p4[2]); g.beginPath(); g.moveTo(p4[0], p4[1]); g.lineTo(q4[0], q4[1]); g.stroke(); } });
    g.globalCompositeOperation = 'source-over';
    [[[-520, -40], [-268, -126]], [[268, -126], [520, -40]]].forEach(function(e){ poly(P, [[e[0][0], 322, e[0][1]], [e[1][0], 322, e[1][1]], [e[1][0], 30, e[1][1]], [e[0][0], 30, e[0][1]]], '', 'rgba(214,196,255,.5)'); });
    // 무대 바닥: 화면빛이 비치고 줄눈이 깊이를 만든다
    poly(P, [[-430, 30, -130], [430, 30, -130], [430, 30, 60], [-430, 30, 60]], '#130c2c');
    if (im) plate(P, im, [[-300, 30, 58], [300, 30, 58], [250, 30, -130], [-250, 30, -130]], .5); casing(tt, P, im, r, right, a);
    for (k = -7; k <= 7; k++) seg(P, [k * 60, 30.500, -130], [k * 60, 30.500, 60], 'rgba(200,178,255,.2)', 1); for (k = 0; k <= 5; k++) seg(P, [-430, 30.500, -130 + 38 * k], [430, 30.500, -130 + 38 * k], 'rgba(200,178,255,' + (.1 + .04 * k) + ')', 1);
    poly(P, [[-34, 30, 60], [34, 30, 60], [34, 28, 200], [-34, 28, 200]], '#1c1340', 'rgba(182,153,255,.6)');
    poly(P, [[-430, 0, 60], [430, 0, 60], [430, 30, 60], [-430, 30, 60]], '#0d0820'); var lip = P(-430, 30, 60), lip2 = P(430, 30, 60); if (lip && lip2) { g.save(); g.shadowColor = TH.col; g.shadowBlur = 10; seg(P, [-430, 30, 60], [430, 30, 60], CL, Math.max(2, 3 * lip[2])); g.restore(); }
    // 천장 조명대 둘과 움직이는 조명
    [[-70, 404], [120, 440]].forEach(function(t, ti){ for (k = 0; k < 18; k++) { var xa = -540 + 60 * k; seg(P, [xa, t[1], t[0]], [xa + 60, t[1], t[0]], '#2c2150', 3); seg(P, [xa, t[1] + 22, t[0]], [xa + 60, t[1] + 22, t[0]], '#2c2150', 2); seg(P, [xa, t[1], t[0]], [xa + 60, t[1] + 22, t[0]], '#231a42', 1.5); } });
    g.globalCompositeOperation = 'lighter';
    var sdE = Math.max(-1, Math.min(1, V.E.x / 240));
    if (Math.abs(sdE) > .1) { var wx9 = sdE < 0 ? right : 0, wr9 = Math.max(right, Hf) * .85, wg9 = g.createRadialGradient(wx9, Hf * .1, 0, wx9, Hf * .1, wr9); wg9.addColorStop(0, 'rgba(' + TH.rgb + ',' + (.34 * Math.abs(sdE)).toFixed(3) + ')'); wg9.addColorStop(1, 'rgba(' + TH.rgb + ',0)'); g.globalAlpha = a; g.fillStyle = wg9; g.fillRect(0, 0, right, Hf); }
    for (i = 0; i < 12; i++) { var lx = -495 + 90 * i, pt = TH.pat, sw = RM ? 0 : pt === 1 ? (i % 2 ? 1 : -1) * Math.sin(tt * .7) : pt === 3 ? Math.sin(tt * .5) * (i - 5.5) / 3.6 : Math.sin(tt * (pt === 2 ? .38 : .55) + i * .9), sw2 = RM ? 0 : Math.cos(tt * .43 + i * 1.7), la = pt === 2 ? .2 + .16 * (RM ? .5 : .5 + .5 * Math.cos(V.bp)) * (.4 + .6 * V.live) : .3; cone(P, [lx, 402, -70], [lx * .55 + sw * 190 - sdE * 210, 30, 40 + sw2 * 80], 34, LC[i % 4], la * a); var lp = P(lx, 402, -70); if (lp) { var ls = Math.min(90, Math.max(12, 40 * lp[2])); g.globalAlpha = a; g.drawImage(SPV, lp[0] - ls / 2, lp[1] - ls / 2, ls, ls); } }
    for (i = 0; i < 9; i++) { var bx = -400 + 100 * i, s8 = RM ? 0 : Math.sin(tt * .37 + i * 1.31); cone(P, [bx, 32, -100], [bx * 1.5 + s8 * 260 - sdE * 320, 560, 330], 60, LC[(i + 1) % 4], .17 * a); }
    for (i = 0; i < 6; i++) { var bx2 = -375 + 150 * i, s9 = RM ? 0 : Math.sin(tt * .5 + i * 2.1); cone(P, [bx2, 440, 120], [bx2 + s9 * 240, 30, 420 + s9 * 60], 46, LC[(i + 2) % 4], .13 * a); }
    // 안개
    for (k = 0; k < 7; k++) { var hzx = ((k * 211 + (RM ? 0 : tt * 9 * (k % 2 ? 1 : -1))) % 1100 + 1100) % 1100 - 550, hp = P(hzx, 60 + 26 * (k % 3), 20 + 60 * k); if (!hp) continue; var hr = Math.min(620, 190 * hp[2]); g.globalAlpha = a * .3; g.drawImage(SPH, hp[0] - hr, hp[1] - hr * .5, hr * 2, hr); }
    g.globalAlpha = a; g.globalCompositeOperation = 'source-over';
    // 안전 울타리
    for (k = -10; k < 10; k++) poly(P, [[k * 43, 0, 92], [k * 43 + 41, 0, 92], [k * 43 + 41, 22, 92], [k * 43, 22, 92]], '#0b0819', 'rgba(182,153,255,.22)');
    // 사람들: 먼 줄부터. 멀면 불빛만, 가까우면 몸까지
    var n = PPL.length, q = V.q, wave = V.bp, lv = RM ? 0 : V.live, idle = RM ? 0 : (1 - lv) * .1;
    for (i = 0; i < n; i++) { var o = PPL[i]; if (o.k > .35 + q * .65) continue; if (o.z > V.E.z - 24) break; var p = P(o.x, o.y + 32, o.z); if (!p || p[2] > 9) continue; var R = 8.4 * p[2] * o.r; if (p[0] < -R * 5 || p[0] > right + R * 5 || p[1] - R * 6 > Hf || p[1] < -40) continue; if (p[0] - R > r.left && p[0] + R < r.left + r.width && p[1] + R * 3 < r.top + r.height && p[1] - R * 5 > r.top) continue;
      var up = Math.abs(Math.sin(wave + o.ph * .18 + o.x * .004)) * R * .22 * lv, y = p[1] - up, far = Math.min(1, Math.max(0, (V.E.z - o.z) / 420));
      if (R > 3.2) { if (R > 9) person(p[0], y, R, far < .22 ? '#07050f' : far < .5 ? '#0f0a22' : '#1a1238', (o.x - V.E.x) / 420, {arm: 0, z: 1 - far * .6, ph: o.ph}, tt); else { g.fillStyle = far < .5 ? '#0f0a22' : '#1a1238'; g.beginPath(); g.ellipse(p[0], y, R * .9, R, 0, 0, 6.3); g.fill(); g.beginPath(); g.ellipse(p[0], y + R * 2.4, R * 2, R * 1.6, 0, 0, 6.3); g.fill(); } }
      if (o.on) { var st = Math.sin(wave + o.x * .013 + o.z * .009) * lv + Math.sin(tt * .7 + o.ph) * idle, hx = p[0] + o.arm * R * 1.5 + st * R * .8, hy4 = y - R * 2.5 + Math.abs(st) * R * .3, gs = Math.max(4, R * 2.7); if (R > 5) { g.strokeStyle = far < .22 ? '#07050f' : '#120c28'; g.lineCap = 'round'; g.lineWidth = R * .55; g.beginPath(); g.moveTo(p[0] + o.arm * R * 1.7, y + R * 2.2); g.lineTo(p[0] + o.arm * R * 1.6 + st * R * .25, y - R * .5); g.stroke(); g.strokeStyle = 'rgba(214,200,255,.8)'; g.lineWidth = Math.max(1.2, R * .14); g.beginPath(); g.moveTo(p[0] + o.arm * R * 1.6 + st * R * .25, y - R * .5); g.lineTo(hx, hy4 + R * .4); g.stroke(); }
        g.globalCompositeOperation = 'lighter'; g.globalAlpha = a * Math.min(1, .2 + R / 26) * (RM ? .85 : .72 + .28 * Math.sin(tt * 1.4 + o.ph)); g.drawImage(o.c < .74 ? SPV : o.c < .9 ? SPW : SPL, hx - gs, hy4 - gs, gs * 2, gs * 2); g.globalAlpha = a; g.globalCompositeOperation = 'source-over'; if (R > 5) { g.fillStyle = CL; glyph(hx, hy4, R * .74); g.fill(); } } }
    // 떠다니는 빛가루
    g.globalCompositeOperation = 'lighter'; for (i = 0; i < DUST.length * q; i++) { var d = DUST[i], dp = P(d.x + (RM ? 0 : Math.sin(tt * .2 + d.ph) * 26), d.y + (RM ? 0 : Math.sin(tt * .31 + d.ph * 2) * 16), d.z); if (!dp || dp[2] > 7) continue; var ds = Math.min(26, Math.max(2.5, 5 * dp[2])); g.globalAlpha = a * d.b * (.35 + .3 * Math.sin(tt * .9 + d.ph)); g.drawImage(SPW, dp[0] - ds, dp[1] - ds, ds * 2, ds * 2); } g.globalAlpha = a; g.globalCompositeOperation = 'source-over';
    // 다른 자리의 빛 기둥
    if (V.state === 'seat' && !V.quiet3) V.seats.forEach(function(s){ if (!s.v || s.id === V.at || s.z > V.E.z - 40) return; var b0 = P(s.x, s.y, s.z), b1 = P(s.x, s.y + 118, s.z); if (!b0 || !b1) return; g.globalCompositeOperation = 'lighter'; if (b0[2] > 5) { g.globalCompositeOperation = 'source-over'; return; } var w9 = Math.min(26, Math.max(4, 8 * b0[2])), gr9 = g.createLinearGradient(0, b0[1], 0, b1[1]); gr9.addColorStop(0, 'rgba(255,223,74,.34)'); gr9.addColorStop(1, 'rgba(255,223,74,0)'); g.fillStyle = gr9; g.fillRect(b0[0] - w9 / 2, b1[1], w9, b0[1] - b1[1]); g.globalCompositeOperation = 'source-over'; });
    // 같이 들어온 러비: 제자리에 선 빛나는 캐릭터
    V.others.forEach(function(o){ var s = V.seats.filter(function(x){ return x.id === o.seat; })[0]; if (!s) return; var near = s.id === V.at, p = near ? null : P(s.x + 22, s.y + 40, s.z), m = V.img('/v5/lemon/' + o.char + '.png'), sz = near ? 64 : p && Math.min(120, Math.max(30, 44 * p[2])), x = near ? Math.max(16, (V.actR || 0) + 40) : p && p[0] - sz / 2, y = near ? Hf - 80 : p && p[1] - sz; if (!near && (!p || s.z > V.E.z - 30)) return; g.globalCompositeOperation = 'lighter'; g.drawImage(SPL, x - sz * .5, y - sz * .5, sz * 2, sz * 2); g.globalCompositeOperation = 'source-over'; if (m) g.drawImage(m, x, y, sz, sz); tag(x + sz / 2, y - 2, o.name, false, true); if (o.say && Date.now() - o.sayAt < 7000) tag(x + sz / 2, y - 36, o.say.length > 18 ? o.say.slice(0, 17) + '…' : o.say, true); });
    // 자리마다 다른 앞: 스탠딩은 바로 앞사람의 손과 응원봉이 가깝고, 1층은 앞줄 의자와 머리가 가지런하다. 걸어서 무대에 다가가면 스탠딩이 된다
    var rE = Math.hypot(V.E.x, V.E.z - 60), nearK = Math.max(0, Math.min(1, (452 - rE) / 60)) * (1 - Math.min(1, el * 2)), midK = Math.max(0, Math.min(1, (rE - 440) / 60)) * (1 - Math.min(1, el * 2)), bandH = Hf - (r.top + r.height), fx = -V.pxs * 46 - (V.sway || 0) * 34, vL = r.left - 6, vR = r.left + r.width + 6;
    if (midK > .02 && bandH > 60) { var cw9 = Math.max(54, Math.min(120, right / 11)), ch9 = Math.min(bandH * .34, cw9 * .62), cy9 = Hf - ch9 * .86; g.globalAlpha = a * midK; for (k = -1; k * cw9 * 1.16 < right + cw9; k++) { var cx9 = k * cw9 * 1.16 + fx * .7 + cw9 * .3; if (k % 3 !== 1) { g.fillStyle = '#0a0817'; g.beginPath(); g.ellipse(cx9 + cw9 / 2, cy9 - cw9 * .2, cw9 * .2, cw9 * .23, 0, 0, 6.3); g.fill(); g.strokeStyle = 'rgba(' + TH.rgb + ',.34)'; g.lineWidth = 1.5; g.beginPath(); g.ellipse(cx9 + cw9 / 2, cy9 - cw9 * .2, cw9 * .2 - 1, cw9 * .23 - 1, 0, -2.3, -.84); g.stroke(); }
        g.fillStyle = '#100c22'; rr(cx9, cy9, cw9, ch9 * 1.4, cw9 * .2); g.fill(); g.strokeStyle = 'rgba(' + TH.rgb + ',.28)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx9 + cw9 * .2, cy9 + 1); g.lineTo(cx9 + cw9 * .8, cy9 + 1); g.stroke(); } g.globalAlpha = a; }
    if (nearK > .02 && bandH > 40) { var sd9 = V.seedN || 0, hsh = function(n9){ var x9 = Math.sin(sd9 * 12.9898 + n9 * 78.233) * 43758.5453; return x9 - Math.floor(x9); }, nN = Math.max(3, Math.round((right < 600 ? 4 : 7) * (.5 + .5 * q)) + Math.round(hsh(1) * 2.4 - .8)), nRb = Math.max(13, Math.min(30, Hf * .034)), nR = nRb; g.globalAlpha = a * nearK;
      for (k = 0; k < nN; k++) { nR = nRb * (.74 + .7 * hsh(k + 11)); var u9 = (k + .5) / nN, nx = right * (.04 + .92 * u9) + fx * (1 + (k % 3) * .25) + (hsh(k + 3) - .5) * right * .82 / nN, sp9 = V.SP && Math.abs(nx - V.SP[0]) < nR * 4.2; if (sp9) continue; var nst = Math.sin(wave + k * 1.7) * lv + Math.sin(tt * .6 + k) * idle, inV = nx > vL - nR * 2 && nx < vR + nR * 2, hTop = inV ? Math.max(Hf - bandH + nR * 2.6, Hf - bandH * .78) : Hf - Math.min(Hf * .25, bandH + r.height * .2) * (.66 + .34 * ((k * 5) % 3) / 2), hx9 = nx + nst * nR * .9, hy9 = hTop + nR * 2.2 - Math.abs(nst) * nR * .3;
        if (hsh(k + 23) < .46) { g.fillStyle = '#05040c'; g.beginPath(); g.ellipse(nx - nR * 2.4, Hf + nR * .2, nR * 1.5, nR * 1.7, 0, 0, 6.3); g.fill(); g.beginPath(); g.ellipse(nx - nR * 2.4, Hf + nR * 3.4, nR * 3.3, nR * 2.6, 0, 0, 6.3); g.fill(); }
        var lean = (hsh(k + 31) < .5 ? 1 : -1) * nR * 1.5; g.fillStyle = '#05040c'; g.beginPath(); g.moveTo(nx + lean - nR * .78, Hf + nR); g.quadraticCurveTo(nx + lean * .5 - nR * .6, (Hf + hy9) / 2, hx9 - nR * .44, hy9 + nR * .5); g.lineTo(hx9 + nR * .44, hy9 + nR * .5); g.quadraticCurveTo(nx + lean * .5 + nR * .62, (Hf + hy9) / 2, nx + lean + nR * .8, Hf + nR); g.closePath(); g.fill(); g.beginPath(); g.ellipse(hx9, hy9 + nR * .2, nR * .66, nR * .76, 0, 0, 6.3); g.fill(); g.strokeStyle = 'rgba(' + TH.rgb + ',.4)'; g.lineWidth = 1.5; g.beginPath(); g.ellipse(hx9, hy9 + nR * .2, nR * .66 - 1, nR * .76 - 1, 0, -2.5, -.64); g.stroke(); g.lineCap = 'round';
        var tx8 = hx9 + nst * nR * 1.3, ty8 = hy9 - nR * 2.1; if (ty8 - nR < r.top + r.height && tx8 > vL - nR && tx8 < vR + nR) ty8 = r.top + r.height + nR * 1.15;
        g.strokeStyle = 'rgba(' + LC[2] + ',.85)'; g.lineWidth = Math.max(2, nR * .2); g.beginPath(); g.moveTo(hx9, hy9 - nR * .3); g.lineTo(tx8, ty8 + nR * .5); g.stroke();
        g.globalCompositeOperation = 'lighter'; g.drawImage(SPV, tx8 - nR * 2.4, ty8 - nR * 2.4, nR * 4.8, nR * 4.8); g.globalCompositeOperation = 'source-over'; g.fillStyle = CL; glyph(tx8, ty8, nR * .95); g.fill(); }
      g.globalAlpha = a; } }
    // 2층 난간
    if (el > .05) { var ry = Hf - Math.max(20, 34 * el); g.globalAlpha = a * el; g.fillStyle = '#0c0a17'; g.fillRect(0, ry, right, Hf - ry); g.fillStyle = 'rgba(238,224,255,.42)'; g.fillRect(0, ry, right, 2.500); g.globalAlpha = a; }
    var vg = g.createLinearGradient(0, Hf * .72, 0, Hf); vg.addColorStop(0, 'rgba(6,5,14,0)'); vg.addColorStop(1, 'rgba(6,5,14,.62)'); g.fillStyle = vg; g.fillRect(0, Hf * .72, TH.sport ? W : right, Hf * .28);
    if (!TH.sport) myStick(tt, 0, right, Hf, Math.max(90, Math.min(260, Hf - r.top - r.height + 90)), r);
    if (V.KEEP) { var ku = (performance.now() - V.KEEP.t0) / 1500; if (ku >= 1) V.KEEP = null; else { var kc = hex(V.KEEP.col).join(','), ke = 1 - Math.pow(1 - ku, 3), grow = 4 + 40 * ke, sp = V.SP || [right * .8, Hf - 120]; g.globalCompositeOperation = 'lighter';
        g.strokeStyle = 'rgba(' + kc + ',' + (.95 * (1 - ku)).toFixed(3) + ')'; g.lineWidth = 3 + 11 * (1 - ku); rr(r.left - grow, r.top - grow, r.width + grow * 2, r.height + grow * 2, 10 + grow * .5); g.stroke();
        for (i = 0; i < 14; i++) { var pu = Math.max(0, Math.min(1, (ku - i / 14 * .42) / .56)); if (pu <= 0 || pu >= 1) continue; var pe = pu * pu * (3 - 2 * pu), sx = r.left + r.width * (.1 + .8 * ((i * 5) % 14) / 13), sy = r.top + r.height + 6, mx = (sx + sp[0]) / 2 + 40 * Math.sin(i * 2.4), my = Math.max(sy, sp[1]) + 30 + 26 * Math.cos(i * 1.3), x = (1 - pe) * (1 - pe) * sx + 2 * (1 - pe) * pe * mx + pe * pe * sp[0], y = (1 - pe) * (1 - pe) * sy + 2 * (1 - pe) * pe * my + pe * pe * sp[1], z = 7 + 7 * Math.sin(pu * Math.PI); g.globalAlpha = a * (1 - pu * .25); g.drawImage(SPW, x - z * 2, y - z * 2, z * 4, z * 4); g.fillStyle = 'rgb(' + kc + ')'; glyph(x, y, z, '하트'); g.fill(); }
        g.globalAlpha = a; g.globalCompositeOperation = 'source-over'; V.dirty = true; } }
    g.restore(); }
  // 색종이(퇴장)
  V.confetti = function(){ if (RM) return; V.conf = []; for (var i = 0; i < Math.round(110 * V.q); i++) V.conf.push({x: Math.random() * W, y: -Math.random() * H * .8, vx: (Math.random() - .5) * 60, vy: 90 + Math.random() * 120, r: Math.random() * 6.28, vr: (Math.random() - .5) * 6, c: Math.random() < .5 ? '#ff6237' : Math.random() < .5 ? '#72e1cf' : '#fff2be', t0: performance.now()}); };
  function drawConf(now, dt){ if (!V.conf.length) return; V.conf = V.conf.filter(function(c){ return now - c.t0 < 4200 && c.y < H + 20; }); V.conf.forEach(function(c){ c.x += c.vx * dt; c.y += c.vy * dt; c.r += c.vr * dt; g.save(); g.translate(c.x, c.y); g.rotate(c.r); g.globalAlpha = Math.min(1, (4200 - (now - c.t0)) / 600); g.fillStyle = c.c; g.fillRect(-5, -2.5, 10, 5); g.restore(); }); g.globalAlpha = 1; }
  V.plant = function(){ var st = V.stars || [], n = Math.max(1, st.filter(function(s){ return !s.dim; }).length), h = Math.min(H * .5, 400), by = H * .84, cy = by - h * .76, rx = Math.min(W * .3, h * .44), ry = h * .25, to = [], k = 0;
    st.forEach(function(s){ if (s.dim) { to.push([W / 2, by]); return; } var ang = k * 2.39996 - 1.2, rr2 = n === 1 ? 0 : Math.sqrt((k + .6) / n); to.push([W / 2 + rx * rr2 * Math.cos(ang), cy + ry * rr2 * Math.sin(ang)]); k++; });
    V.tree = {t0: performance.now(), dur: RM ? 1 : 2200, to: to, by: by, h: h}; return new Promise(function(res){ setTimeout(res, RM ? 30 : 2300); }); };

  var last = 0, lastT = 0, slow = 0, frames = 0;
  function draw(now){
    var tt = RM ? 0 : now / 1000, dt = Math.min(.05, (now - lastT) / 1000 || 0); lastT = now;
    g.setTransform(DPR, 0, 0, DPR, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    for (var k in {sd: 1, el: 1, ps: 1}) V.Q[k] += (V.Q1[k] - V.Q[k]) * Math.min(1, dt * 4.5); if (V.state === 'seat' && !V.A) walk(now, dt); var b9 = V.beat; V.live = L(V.live, b9.on && V.state === 'seat' ? 1 : 0, Math.min(1, dt * 2.6)); V.bp = RM ? 0 : (b9.on ? b9.t + (now - b9.at) / 1000 : b9.t) * Math.PI * 2 / TH.per;
    if (V.K < .999 || V.state !== 'seat') { drawHall(tt, build(V.C)); if (V.K > .02 && V.state !== 'tickets' && !V.exit) drawSeat(tt, V.K * V.K); }
    else { drawScreen(null); drawSeat(tt, 1); if (V.onRoom) V.onRoom(now); }
    if (V.DOOR < 1) { // 어두운 통로: 바닥의 작은 불을 따라 걸으면 앞의 문이 열리고, 그 너머로 객석이 보인다
      var d = V.DOOR, e2 = d * d, cx0 = W / 2, cy0 = H * .5, s0 = .15 + 3.1 * e2 * d, iw = W * s0, ih = H * s0 * 1.04, wall = Math.min(1, 1.6 * (1 - d));
      g.fillStyle = 'rgba(4,3,7,' + wall.toFixed(3) + ')'; g.beginPath(); g.rect(0, 0, W, H); g.rect(cx0 - iw / 2, cy0 - ih / 2, iw, ih); g.fill('evenodd');
      if (wall > .02) { g.globalAlpha = wall; g.strokeStyle = 'rgba(' + TH.rgb + ',.3)'; g.lineWidth = 1.5; [[0, 0, -1, -1], [W, 0, 1, -1], [W, H, 1, 1], [0, H, -1, 1]].forEach(function(c){ g.beginPath(); g.moveTo(c[0], c[1]); g.lineTo(cx0 + c[2] * iw / 2, cy0 + c[3] * ih / 2); g.stroke(); });
        g.globalCompositeOperation = 'lighter'; for (var di = 0; di < 7; di++) { var u8 = ((di + now / 230) % 7) / 7, k8 = u8 * u8, z8 = 6 + 34 * k8; [-1, 1].forEach(function(sd8){ var x8 = L(cx0 + sd8 * iw * .5, sd8 < 0 ? 0 : W, k8), y8 = L(cy0 + ih * .5, H, k8); g.globalAlpha = wall * (.2 + .7 * u8); g.drawImage(SPT, x8 - z8, y8 - z8, z8 * 2, z8 * 2); }); }
        g.globalAlpha = wall; g.strokeStyle = 'rgba(255,236,200,' + (.9 * (1 - d)).toFixed(3) + ')'; g.lineWidth = 2 + 7 * e2; g.strokeRect(cx0 - iw / 2, cy0 - ih / 2, iw, ih);
        var gl = g.createRadialGradient(cx0, cy0, 0, cx0, cy0, Math.max(iw, ih, 1)); gl.addColorStop(0, 'rgba(255,214,150,' + (.5 * (1 - d)).toFixed(3) + ')'); gl.addColorStop(1, 'rgba(255,148,61,0)'); g.fillStyle = gl; g.fillRect(0, 0, W, H);
        g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; } }
    drawConf(now, dt);
    if (V.LUM < .995) { g.fillStyle = 'rgba(5,4,6,' + (1 - V.LUM).toFixed(3) + ')'; if (V.K >= .999 && V.state === 'seat') { } else g.fillRect(0, 0, W, H); }
  }
  function loop(now){ requestAnimationFrame(loop);
    if (tweens.length) { tweens = tweens.filter(function(t){ var u = Math.max(0, Math.min(1, (now - t.t0) / t.dur)); V[t.key] = L(t.a, t.b, ease(u)); if (u >= 1) { t.res(); return false; } return true; }); V.dirty = true; }
    if (V.A) { step(now); draw(now); return; }
    if (RM) { if (V.dirty) { V.dirty = false; draw(now); } return; }
    if (V.dirty || now - last > 33) { var t0 = performance.now(); last = now; V.dirty = false; draw(now); var ms = performance.now() - t0; frames++; if (ms > 24) slow++; if (frames >= 50) { if (slow > 30 && V.q > .3) { V.q = Math.max(.25, V.q * .6); seaKey = ''; } frames = 0; slow = 0; } } }
  V.size = function(){ DPR = Math.min(window.devicePixelRatio || 1, 2); W = window.innerWidth; H = window.innerHeight; cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR); V.W = W; V.H = H; V.dirty = true; };
  V.start = function(){ V.size(); V.C = V.poseFar(); requestAnimationFrame(loop); };
})();
