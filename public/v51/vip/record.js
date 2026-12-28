// 오늘의 공연 기록: 앉은 자리의 길과 담은 순간을 한 장의 그림으로. 연예인 사진 · 영상 장면은 넣지 않는다(우리 그림과 내가 쓴 말만).
// 쓰는 곳: vip(공연을 나올 때) · 홍보(VIP 자리 표). rec = {who, song, where, day, col, col2, shape, name, seats:[{id, short, name, x, y}], path:[자리 id], moments:[{seatId, seat, t, feel, col, line}]}
(function(){
  'use strict';
  var FONT = '"Pretendard Variable",Pretendard,system-ui,-apple-system,"Malgun Gothic",sans-serif';
  var KO = {badge: VW('near60'), sub: VW('near61'), stage: VW('app74'), seats: VW('record1'), kept: VW('record2'), none: VW('record3'), brand: VW('record4'), way: VW('record5'), eye: VW('record6'), eye2: VW('record7'), spot: VW('record8'), long: VW('record9'), longSpot: VW('record10'), first: VW('record11'), back: function(n, t){ return VW('record12', {n: n, v: t >= 1 ? ' · ' + span(t) : ''}); }};
  function hex(c){ var n = parseInt(String(c || '#b699ff').slice(1), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function rgba(c, a){ return 'rgba(' + hex(c).join(',') + ',' + a + ')'; }
  function mix(c, k){ return 'rgb(' + hex(c).map(function(v){ return Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k)); }).join(',') + ')'; }
  function mmss(s){ s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  function span(t){ t = Math.round(t); return t < 60 ? VW('app11', {t: t}) : VW('app13', {v: Math.floor(t / 60), v2: t % 60 ? VW('app12', {v: t % 60}) : ''}); }
  // 자꾸 눈에 밟힌 사람: 여러 자리를 본 날에만. 돌아온 횟수와 머문 시간을 반반씩 보고, 둘째와 차이가 뚜렷할 때만 말한다(억지로 뽑지 않는다)
  function fav(rec){ if (!rec.stay) return null; var n = {}, sn = 0, st = 0, l = (rec.seats || []).filter(function(s){ return s.who; }), t = rec.stay; (rec.path || []).forEach(function(id){ n[id] = (n[id] || 0) + 1; });
    l = l.filter(function(s){ return n[s.id]; }); if (l.length < (rec.blind ? 1 : 2)) return null; l.forEach(function(s){ sn += n[s.id]; st += t[s.id] || 0; }); var sc = function(s){ return n[s.id] / sn + (st ? (t[s.id] || 0) / st : 0); }; l.sort(function(a, b){ return sc(b) - sc(a); });
    var a = l[0], k = n[a.id], sec = t[a.id] || 0; if (rec.blind) return {id: a.id, name: a.short || a.name, n: k, sec: sec, back: false}; if (sc(a) < sc(l[1]) * 1.15) return null; if (k >= 2) return {id: a.id, name: a.short || a.name, n: k, sec: sec, back: true}; return sec >= 30 && sec >= st * .4 ? {id: a.id, name: a.short || a.name, n: k, sec: sec, back: false} : null; }
  function rr(g, x, y, w, h, r){ g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); }
  function fit(g, t, w){ t = String(t || ''); if (g.measureText(t).width <= w) return t; while (t.length > 1 && g.measureText(t + '…').width > w) t = t.slice(0, -1); return t + '…'; }
  function shape(g, x, y, s, sh){ var i, a, r;
    if (window.V && window.V.glyph) { window.V.glyph(g, x, y, s, sh); return; }
    g.beginPath();
    if (sh === '별') { for (i = 0; i < 10; i++) { a = i * Math.PI / 5 - Math.PI / 2; r = i % 2 ? s * .5 : s * 1.08; if (i) g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); else g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); }
    else if (sh === '반짝') { for (i = 0; i < 8; i++) { a = i * Math.PI / 4 - Math.PI / 2; r = i % 2 ? s * .27 : s * 1.2; if (i) g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); else g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); }
    else if (sh === '꽃') { for (i = 0; i < 5; i++) { a = i * Math.PI * 2 / 5 - Math.PI / 2; g.moveTo(x + Math.cos(a) * s * .52 + s * .5, y + Math.sin(a) * s * .52); g.arc(x + Math.cos(a) * s * .52, y + Math.sin(a) * s * .52, s * .5, 0, 6.3); } }
    else if (sh === '잎') { g.moveTo(x, y + s); g.bezierCurveTo(x - s * 1.1, y + s * .2, x - s * .7, y - s * .8, x, y - s); g.bezierCurveTo(x + s * .7, y - s * .8, x + s * 1.1, y + s * .2, x, y + s); g.closePath(); }
    else if (sh === '물방울') { g.moveTo(x, y - s * 1.1); g.bezierCurveTo(x + s * .95, y - s * .1, x + s * .9, y + s * .9, x, y + s * .9); g.bezierCurveTo(x - s * .9, y + s * .9, x - s * .95, y - s * .1, x, y - s * 1.1); g.closePath(); }
    else if (sh === '레몬') { g.moveTo(x - s * 1.15, y); g.bezierCurveTo(x - s * .8, y - s * .95, x + s * .8, y - s * .95, x + s * 1.15, y); g.bezierCurveTo(x + s * .8, y + s * .95, x - s * .8, y + s * .95, x - s * 1.15, y); g.closePath(); }
    else { g.moveTo(x, y + s * .46); g.bezierCurveTo(x - s * .95, y - s * .1, x - s * .5, y - s * .8, x, y - s * .28); g.bezierCurveTo(x + s * .5, y - s * .8, x + s * .95, y - s * .1, x, y + s * .46); g.closePath(); } }
  // 응원봉 한 자루(머리 모양 + 나뭇가지 + 손잡이)
  function stick(g, x, y, s, col, sh, tilt){ g.save(); g.translate(x, y); g.rotate(tilt || 0);
    g.fillStyle = mix(col, .7); rr(g, -s * .07, 0, s * .14, s * 1.5, s * .05); g.fill(); g.fillStyle = '#2b2148'; rr(g, -s * .16, s * .8, s * .32, s * .95, s * .13); g.fill();
    var gl = g.createRadialGradient(0, -s * .3, 0, 0, -s * .3, s * 2.3); gl.addColorStop(0, rgba(col, .55)); gl.addColorStop(1, rgba(col, 0)); g.fillStyle = gl; g.fillRect(-s * 2.4, -s * 2.7, s * 4.8, s * 4.8);
    shape(g, 0, -s * .3, s * (sh === '하트' || !sh ? 1 : .84), sh); g.fillStyle = '#fbf8ff'; g.fill(); g.strokeStyle = col; g.lineWidth = Math.max(2, s * .06); g.stroke();
    g.strokeStyle = mix(col, -.38); g.lineWidth = Math.max(2, s * .08); g.lineCap = 'round'; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -s * .32); g.lineTo(-s * .26, -s * .6); g.moveTo(0, -s * .32); g.lineTo(s * .26, -s * .6); g.stroke(); g.restore(); }
  function draw(cv, rec, o){ o = o || {}; var g = cv.getContext('2d'), W = cv.width, H = cv.height, T = o.words || KO, col = /^#[0-9a-f]{6}$/i.test(rec.col || '') ? rec.col : '#b699ff', u = o.u || W / 1080, wide = H / W < 1.1, tall = H / W > 1.5, pad = 64 * u, i;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.textBaseline = 'alphabetic';
    if (o.bare) g.clearRect(0, 0, W, H); var bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#17102e'); bg.addColorStop(.55, '#0d0a1c'); bg.addColorStop(1, '#07060f'); g.fillStyle = bg; if (!o.bare) g.fillRect(0, 0, W, H);
    // 표 머리: 크림색 표와 뜯긴 꼬리(o.bare: 대문의 시연처럼 길만 그릴 때는 없다)
    var hH = o.bare ? 0 : (wide ? 230 : 280) * u, hy = o.bare ? 0 : pad, hx = pad, hw = W - pad * 2, stub = 230 * u;
    if (!o.bare) { g.fillStyle = '#fff9ed'; rr(g, hx, hy, hw - stub, hH, [28 * u, 0, 0, 28 * u]); g.fill(); g.fillStyle = '#14121b'; rr(g, hx + hw - stub, hy, stub, hH, [0, 28 * u, 28 * u, 0]); g.fill();
    g.strokeStyle = '#fff9ed'; g.lineWidth = 3 * u; g.setLineDash([12 * u, 10 * u]); g.beginPath(); g.moveTo(hx + hw - stub, hy + 14 * u); g.lineTo(hx + hw - stub, hy + hH - 14 * u); g.stroke(); g.setLineDash([]);
    stick(g, hx + hw - stub / 2, hy + hH * .5, 58 * u, col, rec.shape, .16);
    var tx = hx + 36 * u, tw = hw - stub - 72 * u; g.textAlign = 'left';
    g.font = '900 ' + 26 * u + 'px ' + FONT; var bw = g.measureText((window.V && V.TH && V.TH.sport ? VW('app45') : T.badge)).width + 26 * u; var bgd = g.createLinearGradient(tx, 0, tx + bw, 0); bgd.addColorStop(0, '#ffe98a'); bgd.addColorStop(1, '#ffc84a'); g.fillStyle = bgd; rr(g, tx, hy + 30 * u, bw, 40 * u, 12 * u); g.fill(); g.fillStyle = '#1d1238'; g.fillText((window.V && V.TH && V.TH.sport ? VW('app45') : T.badge), tx + 13 * u, hy + 60 * u);
    g.font = '700 ' + 28 * u + 'px ' + FONT; g.fillStyle = '#6b5f55'; g.fillText(fit(g, (window.V && V.TH && V.TH.sport ? VW('app46') : T.sub), tw - bw - 16 * u), tx + bw + 16 * u, hy + 61 * u);
    g.font = '800 ' + (wide ? 56 : 66) * u + 'px ' + FONT; g.fillStyle = '#14121b'; g.fillText(fit(g, rec.who, tw), tx, hy + (wide ? 130 : 150) * u);
    g.font = '800 ' + (wide ? 44 : 52) * u + 'px ' + FONT; g.fillStyle = mix(col, -.42); g.fillText(fit(g, rec.song, tw), tx, hy + (wide ? 182 : 214) * u);
    g.font = '600 ' + 28 * u + 'px ' + FONT; g.fillStyle = '#6b5f55'; if (!wide) g.fillText(fit(g, rec.where + ' · ' + rec.day, tw), tx, hy + 256 * u); else { g.textAlign = 'right'; g.fillText(fit(g, rec.where + ' · ' + rec.day, tw * .5), tx + tw, hy + 182 * u); g.textAlign = 'left'; } }
    // 아래 칸: 담은 순간들
    var top1 = fav(rec), favH = top1 ? (wide ? 104 : 150) * u : 0, ms = (rec.moments || []).slice(0, wide ? (top1 ? 1 : 2) : tall ? 5 : top1 ? 2 : 3), rowH = 96 * u, listH = ms.length ? ms.length * rowH + 20 * u : 0, footH = o.bare ? -30 * u : 120 * u, my0 = hy + hH + 34 * u, my1 = H - pad - footH - listH - favH - (ms.length ? 24 * u : 0), mh = my1 - my0, went = {}, low = 214; (rec.path || []).forEach(function(id){ went[id] = 1; });
    var seats = (rec.seats || []).filter(function(s){ return !rec.stay || s.who || went[s.id]; }); if (rec.stay && seats.length) low = Math.min(o.bare ? 260 : 214, Math.max.apply(null, seats.map(function(s){ return s.y; })) + (o.bare ? 84 : 46)); var mw = Math.min(W - pad * (o.bare ? 1 : 2), mh / (.64 * low / 214)), mx = (W - mw) / 2;
    // 자리 지도: 무대와 부채꼴 객석
    var top = my0 + (mh - mw * .64 * low / 214) / 2, MH = mw * .64, X = function(x){ return mx + x / 100 * mw; }, Y = function(y){ return top + y / 214 * MH; };
    g.globalCompositeOperation = 'lighter'; var sg = g.createRadialGradient(W / 2, top, 0, W / 2, top, mw * .7); sg.addColorStop(0, rgba(col, .34)); sg.addColorStop(1, rgba(col, 0)); g.fillStyle = sg; if (!o.bare) g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'rgba(255,249,237,.16)'; for (var r = 0; r < 7; r++) { var R = 22 + r * 12, n = 11 + r * 5; for (var j = 0; j <= n; j++) { var a = (-80 + 160 * j / n) * Math.PI / 180; if (top + (4 + R * Math.cos(a)) / 100 * MH > my1 - 6 * u) continue; g.beginPath(); g.arc(X(50 + R * Math.sin(a) * .56), top + (4 + R * Math.cos(a)) / 100 * MH, 3.4 * u, 0, 6.3); g.fill(); } }
    g.fillStyle = '#fff9ed'; rr(g, W / 2 - 110 * u, top - 16 * u, 220 * u, 44 * u, 14 * u); g.fill(); g.fillStyle = '#14121b'; g.font = '800 ' + 26 * u + 'px ' + FONT; g.textAlign = 'center'; g.fillText((window.V && V.TH && V.TH.sport ? VW('app73') : T.stage), W / 2, top + 16 * u);
    var by = {}; seats.forEach(function(s){ by[s.id] = s; }); var path = (rec.path || []).filter(function(id){ return by[id]; }), seen = {}, order = []; path.forEach(function(id){ if (!seen[id]) { seen[id] = order.length + 1; order.push(id); } });
    var sr = Math.max(24 * u, Math.min(38 * u, mw / 22));
    seats.forEach(function(s){ if (seen[s.id]) return; g.beginPath(); g.arc(X(s.x), Y(s.y), sr * .8, 0, 6.3); g.fillStyle = 'rgba(255,249,237,.08)'; g.fill(); g.strokeStyle = 'rgba(255,249,237,.3)'; g.lineWidth = 2 * u; g.stroke(); });
    if (path.length > 1 && rec.stay) { // 오간 만큼 실이 한 가닥씩 늘어난다
      var used = {}, arcs = []; g.lineJoin = 'round'; g.lineCap = 'round'; path.forEach(function(id, k){ if (!k || id === path[k - 1]) return; var p = path[k - 1], a = p < id ? p : id, b = p < id ? id : p, key = a + '|' + b, m = used[key] = (used[key] || 0) + 1; if (m > 9) return; var A = by[a], B = by[b], x1 = X(A.x), y1 = Y(A.y), x2 = X(B.x), y2 = Y(B.y), L = Math.hypot(x2 - x1, y2 - y1) || 1, f = (m % 2 ? -1 : 1) * Math.ceil(m / 2) * (m === 1 ? .6 : 1), o9 = Math.max(-L * .5, Math.min(L * .5, f * Math.min(30 * u, L * .13) * 1.5)); arcs.push([x1, y1, (x1 + x2) / 2 - (y2 - y1) / L * o9, (y1 + y2) / 2 + (x2 - x1) / L * o9, x2, y2]); });
      [[11 * u, rgba(col, .2)], [3.6 * u, mix(col, .55)]].forEach(function(st){ g.strokeStyle = st[1]; g.lineWidth = st[0]; arcs.forEach(function(c){ g.beginPath(); g.moveTo(c[0], c[1]); g.quadraticCurveTo(c[2], c[3], c[4], c[5]); g.stroke(); }); }); }
    else if (path.length > 1) { g.lineJoin = 'round'; g.lineCap = 'round'; [[14 * u, rgba(col, .28)], [5 * u, mix(col, .5)]].forEach(function(st){ g.strokeStyle = st[1]; g.lineWidth = st[0]; g.beginPath(); path.forEach(function(id, k){ var s = by[id]; if (k) g.lineTo(X(s.x), Y(s.y)); else g.moveTo(X(s.x), Y(s.y)); }); g.stroke(); }); }
    var times = {}, far = 0; path.forEach(function(id){ times[id] = (times[id] || 0) + 1; far = Math.max(far, (rec.stay || {})[id] || 0); });
    var cnt = {}; (rec.moments || []).forEach(function(m){ if (m.seatId) (cnt[m.seatId] = cnt[m.seatId] || []).push(m); });
    var sr0 = sr, tags9 = []; order.forEach(function(id){ var s = by[id], x = X(s.x), y = Y(s.y), sec = (rec.stay || {})[id] || 0, on = top1 && top1.id === id; sr = rec.stay ? sr0 * (.84 + (far ? .5 * Math.sqrt(sec / far) : 0)) : sr0; g.globalCompositeOperation = 'lighter'; var gl = g.createRadialGradient(x, y, 0, x, y, sr * 2.6); gl.addColorStop(0, rgba(col, .6)); gl.addColorStop(1, rgba(col, 0)); g.fillStyle = gl; g.fillRect(x - sr * 2.6, y - sr * 2.6, sr * 5.2, sr * 5.2); g.globalCompositeOperation = 'source-over';
      g.beginPath(); g.arc(x, y, sr, 0, 6.3); g.fillStyle = '#fff9ed'; g.fill(); g.strokeStyle = '#14121b'; g.lineWidth = 3 * u; g.stroke(); g.fillStyle = '#14121b'; g.font = '800 ' + sr * .92 + 'px ' + FONT; g.textAlign = 'center'; if (rec.stay) { g.font = '800 ' + sr * .76 + 'px ' + FONT; g.fillText(VW('app18', {v: times[id]}), x, y + sr * .28); } else g.fillText(String(seen[id]), x, y + sr * .33);
      if (rec.stay && order.length > 1 && id === path[0]) { g.font = '700 ' + 22 * u + 'px ' + FONT; g.fillStyle = '#fff2be'; g.fillText(T.first || KO.first, x, y - sr - 12 * u); }
      g.font = '700 ' + 24 * u + 'px ' + FONT; var nm = (s.short || s.name) + (sec >= 1 ? ' ' + mmss(sec) : ''), nw = g.measureText(nm).width + 22 * u, ny = y + sr + 10 * u, lx = x, low9 = 1e9; [[0, 1], [.5, 1], [-.5, 1], [.8, 1], [-.8, 1], [0, -1], [.5, -1], [-.5, -1]].forEach(function(c9){ if (c9[1] < 0 && rec.stay && id === path[0]) return; var cx9 = x + c9[0] * nw, cy9 = c9[1] > 0 ? y + sr + 10 * u : y - sr - 46 * u, bad = Math.abs(c9[0]) * 6 + (c9[1] < 0 ? 5 : 0); if (cx9 - nw / 2 < 8 * u || cx9 + nw / 2 > W - 8 * u) bad += 900; order.forEach(function(i2){ if (i2 === id) return; var b2 = by[i2], r2 = sr0 * 1.28, dx = Math.max(0, Math.abs(cx9 - X(b2.x)) - nw / 2), dy = Math.max(0, Math.abs(cy9 + 18 * u - Y(b2.y)) - 18 * u); if (dx * dx + dy * dy < r2 * r2) bad += 100 + (r2 - Math.sqrt(dx * dx + dy * dy)); }); tags9.forEach(function(t9){ if (Math.abs(cx9 - t9[0]) < (nw + t9[2]) / 2 + 4 * u && Math.abs(cy9 - t9[1]) < 38 * u) bad += 160; }); if (bad < low9) { low9 = bad; lx = cx9; ny = cy9; } }); tags9.push([lx, ny, nw]); rr(g, lx - nw / 2, ny, nw, 36 * u, 18 * u); g.fillStyle = on ? '#fff2be' : 'rgba(20,18,27,.9)'; g.fill(); g.fillStyle = on ? '#14121b' : '#fff2be'; g.fillText(nm, lx, ny + 26 * u);
      (cnt[id] || []).slice(0, 4).forEach(function(m, k){ var hx2 = x + sr * 1.05 + k * sr * .78, hy2 = y - sr * .95; shape(g, hx2, hy2, sr * .46, '하트'); g.fillStyle = m.col || '#fff2be'; g.fill(); g.strokeStyle = '#14121b'; g.lineWidth = 2 * u; g.stroke(); }); });
    if (top1) { var fy9 = my1 + favH * (wide ? .3 : .28), T9 = function(k){ return T[k] || KO[k]; }; g.textAlign = 'center'; g.font = '700 ' + 28 * u + 'px ' + FONT; g.fillStyle = '#d9cfe6'; g.fillText(rec.best || T9(top1.back ? (rec.spot ? 'spot' : o.bare ? 'eye2' : 'eye') : rec.spot ? 'longSpot' : 'long'), W / 2, fy9);
      g.font = '800 ' + (wide ? 44 : 54) * u + 'px ' + FONT; g.fillStyle = '#fff9ed'; g.fillText(fit(g, top1.name + '  ' + T9('back')(top1.n, top1.sec), W - pad * 2), W / 2, fy9 + (wide ? 50 : 64) * u); }
    // 담은 순간 목록(모두 보는 한 줄만. 나만 보는 메모는 넣지 않는다)
    var ly = my1 + favH + 24 * u; ms.forEach(function(m, k){ var y = ly + k * rowH; g.fillStyle = 'rgba(255,249,237,.07)'; rr(g, pad, y, W - pad * 2, rowH - 14 * u, 22 * u); g.fill(); shape(g, pad + 44 * u, y + (rowH - 14 * u) / 2 + 2 * u, 22 * u, '하트'); g.fillStyle = m.col || '#fff2be'; g.fill();
      g.textAlign = 'left'; g.font = '700 ' + 26 * u + 'px ' + FONT; g.fillStyle = '#cfc5b4'; var hd = m.seat + ' · ' + mmss(m.t) + (m.feel ? ' · ' + (o.feel ? o.feel(m.feel) : m.feel) : ''); g.fillText(fit(g, hd, m.line ? (W - pad * 2) * .42 : W - pad * 2 - 110 * u), pad + 84 * u, y + 50 * u);
      if (m.line) { var hw2 = g.measureText(fit(g, hd, (W - pad * 2) * .42)).width; g.font = '700 ' + 30 * u + 'px ' + FONT; g.fillStyle = '#fff9ed'; g.fillText(fit(g, '“' + m.line + '”', W - pad * 2 - 130 * u - hw2), pad + 84 * u + hw2 + 22 * u, y + 51 * u); } });
    if (o.bare) return cv;
    // 아래 줄: 진짜 기록만
    var fy = H - pad - 30 * u, nSeat = order.length, nM = (rec.moments || []).length; g.textAlign = 'left'; g.font = '700 ' + 30 * u + 'px ' + FONT; g.fillStyle = '#fff2be';
    var parts = []; if (nSeat) parts.push(T.seats + ' ' + nSeat); if (nM) parts.push(T.kept + ' ' + nM); g.fillText(parts.join('  ·  '), pad, fy);
    g.textAlign = 'right'; g.font = '800 ' + 32 * u + 'px ' + FONT; g.fillStyle = '#fff9ed'; var br = (rec.name ? rec.name + ' · ' : '') + T.brand; g.fillText(br, W - pad - 50 * u, fy); stick(g, W - pad - 18 * u, fy - 30 * u, 15 * u, col, '하트', .2);
    return cv; }
  function blob(cv){ return new Promise(function(res){ try { cv.toBlob(function(b){ res(b); }, 'image/png'); } catch (e) { res(null); } }); }
  function fname(rec){ return (VW('record13', {v: rec.who || '', v2: rec.song || ''})).replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 60) + '.png'; }
  window.VIPRecord = {draw: draw, stick: stick, shape: shape,
    save: function(cv, name){ return blob(cv).then(function(b){ if (window.savePic) return window.savePic(b, name); if (!b) return 'no'; var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name || 'record.png'; a.click(); return 'saved'; }); },
    
    share: function(cv, name, text){ var me = this, copy = function(){ try { return navigator.clipboard.write([new ClipboardItem({'image/png': blob(cv)})]).then(function(){ return 'copied'; }, function(){ return me.save(cv, name); }); } catch (e) { return me.save(cv, name); } };
      if (!matchMedia('(pointer: coarse)').matches || !navigator.canShare) return copy();
      return blob(cv).then(function(b){ if (!b) return 'no'; var f = new File([b], name, {type: 'image/png'}); if (!navigator.canShare({files: [f]})) return copy(); return navigator.share({files: [f], text: text || ''}).then(function(){ return 'shared'; }, function(e){ return e && e.name === 'AbortError' ? 'cancel' : copy(); }); }); },
    name: fname, fav: fav };
})();
