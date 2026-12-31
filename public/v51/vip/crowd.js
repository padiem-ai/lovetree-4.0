// 184번: VIP 다 같이 보는 콘서트. 내 리모네가 객석에 서 있고, 친 말이 내 이름 위 말풍선으로 뜬다.
// 화면은 영상 아래 띠(#pit)에만 그린다. 글은 모두 textContent 로만 넣는다. 지금은 혼자 보는 데까지이고, 친 말은 이 화면에만 있다.
(function(){
  'use strict';
  if (document.documentElement.classList.contains('tour')) return;
  var LEM = ['wave', 'heart', 'sleep', 'laugh', 'glasses', 'phones', 'rewind'], B = window.러브트리, V = window.V;
  // 움직임 줄이기: 러브트리 설정 [움직임](motion.js 가 matchMedia 로 알려 준다)이나 폰의 "움직임 줄이기" 가운데 하나라도 켜져 있으면 작게 통통만
  var mq = matchMedia('(prefers-reduced-motion: reduce)'), RM = function(){ return mq.matches; };
  var $ = function(i){ return document.getElementById(i); }, seat = $('seat'), dock = $('dock'), screenEl = $('screen');
  function el(t, a, text){ var e = document.createElement(t), k; for (k in a) e.setAttribute(k, a[k]); if (text != null) e.textContent = text; return e; }
  function rnd(n){ var a = crypto.getRandomValues(new Uint8Array(n)), s = ''; a.forEach(function(x){ s += (x % 36).toString(36); }); return s; }
  function ss(k, v){ try { if (v === undefined) return sessionStorage.getItem('vip1633.pit.' + k); sessionStorage.setItem('vip1633.pit.' + k, v); } catch (e) {} return v; }
  function ls(k, v){ try { if (v === undefined) return JSON.parse(localStorage.getItem('vip1633.pit.' + k)); localStorage.setItem('vip1633.pit.' + k, JSON.stringify(v)); } catch (e) {} return v; }
  var clamp = function(v, a, b){ return v < a ? a : v > b ? b : v; };
  // 리모네 친구 일곱. 이름은 러브트리의 것 그대로. 성격: tempo = 박자 몇 번에 한 번 통통(2 = 두 배 빠르게, .5 = 느리게) · amp = 뛰는 높이 · sway = 기우는 버릇
  var PERS = {wave: {name: VW('crowdn1'), tempo: 1, amp: 1, sway: .07}, heart: {name: VW('crowdn2'), tempo: 1, amp: .9, sway: .1}, sleep: {name: VW('crowdn3'), tempo: .5, amp: .6, sway: .02}, laugh: {name: VW('crowdn4'), tempo: 1, amp: 1.35, sway: .04},
    glasses: {name: VW('crowdn5'), tempo: 1, amp: .7, sway: .03}, phones: {name: VW('crowdn6'), tempo: 2, amp: .8, sway: .05}, rewind: {name: VW('crowdn7'), tempo: 1, amp: 1, sway: .05}};

  // ── 화면 조각 ─────────────────────────────────────
  var pit = el('div', {id: 'pit', hidden: ''}), cv = el('canvas', {id: 'pitC', role: 'img', 'aria-label': VW('crowdn8')}), layer = el('div', {id: 'pitB'}),
    form = el('form', {id: 'pitF', autocomplete: 'off'}), upB = el('button', {id: 'pitUp', 'class': 'pk', type: 'button', 'aria-label': VW('crowdn9')}, VW('page28')),
    inp = el('input', {id: 'pitI', maxlength: '60', enterkeyhint: 'send', placeholder: VW('crowdn10'), 'aria-label': VW('crowdn11')}), goB = el('button', {id: 'pitGo', 'class': 'pk', type: 'submit', 'aria-label': VW('crowdn12')}, '↑'),
    qB = el('button', {id: 'pitQ', 'class': 'pk', type: 'button', 'aria-pressed': 'false', 'aria-label': VW('crowdn13')}, VW('crowdn14')), liveEl = el('p', {id: 'pitL', 'aria-live': 'polite'}), sheet = el('div', {id: 'pitS', hidden: ''}),
    tRow = el('div', {id: 'pitT'}), tk = el('button', {id: 'pitTk', type: 'button', 'aria-label': VW('crowdn15'), hidden: ''}), allEl = el('span', {id: 'pitAll'}), histEl = el('div', {id: 'pitH', hidden: '', role: 'dialog', 'aria-label': VW('crowdn16')}),
    pickEl = el('div', {id: 'pitP', hidden: '', role: 'dialog', 'aria-label': VW('crowdn17')}), actB = el('button', {id: 'pitAct', 'class': 'pk', type: 'button', 'aria-expanded': 'false', 'aria-label': VW('crowdn18')}, VW('crowdn19')), actM = el('div', {id: 'pitM', hidden: '', role: 'group', 'aria-label': VW('crowdn19')});
  form.appendChild(upB); form.appendChild(actB); form.appendChild(inp); form.appendChild(goB); form.appendChild(qB); tRow.appendChild(tk); tRow.appendChild(allEl);
  pit.appendChild(cv); pit.appendChild(layer); pit.appendChild(tRow); pit.appendChild(form); pit.appendChild(histEl); pit.appendChild(pickEl); pit.appendChild(actM); pit.appendChild(sheet); pit.appendChild(liveEl); seat.insertBefore(pit, dock);
  var g = cv.getContext('2d');

  // ── 나 ───────────────────────────────────────────
  var sid = ss('sid') || ss('sid', rnd(20)), me = {id: '', mine: true, name: ss('name') || VW('crowdn20'), char: LEM.indexOf(ls('char')) >= 0 ? ls('char') : 'heart', x: +(ss('x') || (.3 + Math.random() * .4).toFixed(3)), y: +(ss('y') || (.6 + Math.random() * .35).toFixed(3)), tx: null, ty: null, up: false, u: 0, wt: 0, walk: false, say: null, seed: Math.random(), ox: 0, dir: 1, landAt: -1e9, hopAt: -1e9, act: null};
  var guest = true, others = {}, sec = 0, secs = 1, here = 1, all = 1, upAll = 0, quiet = ls('quiet') === true, hid = ls('hide') || {ids: {}, names: {}}, echoes = [], echoN = {}, lastN = -1, shown = [], room = '', on = false, lostAt = 0, hist = [], tq = [];
  var wantSec = 0, host9 = ''; try { var q9 = new URLSearchParams(location.search), invitedBy = q9.get('with'); wantSec = parseInt(q9.get('sec'), 10) || 0; if (LEM.includes(invitedBy)) host9 = invitedBy; } catch (e) {}
  // 친구: 여기서 고른 적이 있으면 그것, 아니면 들어온 사람은 내 러비의 친구 그대로, 둘 다 아니면 처음에 고른다
  //   들어온 사람이 여기서 [친구 바꾸기]를 하면 그때의 러비 친구(charBase)도 같이 적어 둔다. 나중에 러비의 친구가 바뀌면 다시 러비를 따른다
  var siteChar = '', picked = LEM.indexOf(ls('char')) >= 0, whoP = (B && B.나 ? B.나() : Promise.resolve(null)).then(function(w){ if (w && w.name) { guest = false; me.name = String(w.name).slice(0, 12); if (LEM.indexOf(w.characterId) >= 0) { siteChar = w.characterId; if (!picked || ls('charBase') !== siteChar) { me.char = siteChar; picked = true; ls('char', siteChar); ls('charBase', siteChar); } } } }, function(){});
  function hidden(o){ return !!(hid.ids[o.id] || (o.name !== '손님' && hid.names[o.name])); }

  // ── 노래의 초와 박자(재생기에서 읽는다. 재생 중일 때만 흔든다) ──────
  var song = 0, songAt = 0, playing = false, per = 1, amp = 0, col = '#b699ff', col2 = '#ff78be';
  function readSong(now){ var s = null; try { s = window.vip && window.vip.s; } catch (e) {} if (!s) return; playing = s.state === 'seat' && s.ps === 1; if (typeof s.song === 'number') { song = s.song; songAt = now; } }
  function songNow(now){ return playing ? song + (now - songAt) / 1000 : song; }

  // ── 자리 재기: 바닥(x 0~1 왼쪽~오른쪽, y 0~1 먼 곳~가까운 곳) → 화면 ──
  var W = 0, H = 0, DPR = 1, F0 = 0, F1 = 0, MEH = 50, OTH = 34, NV = 8, CAPB = 2, FW = 0, limitTop = 0, topLimit = 0, vid = {x: 0, y: 0, w: 0, h: 0}, big = false;
  // 말풍선은 영상 위와 맨 위 줄에는 올라가지 못한다
  function banned(r){ return r.y < topLimit || (r.x < vid.x + vid.w + 6 && vid.x < r.x + r.w + 6 && r.y < vid.y + vid.h + 6 && vid.y < r.y + r.h); }
  var lift9 = 0;      // 몸짓 창이 친구를 가리지 않게 바닥을 그만큼 올린다
  function size(){ var r = pit.getBoundingClientRect(); if (!r.width) return; W = r.width; H = r.height; DPR = Math.min(2, window.devicePixelRatio || 1); cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    var tr = tRow.getBoundingClientRect(), sr = screenEl.getBoundingClientRect(); big = W > 900; NV = big ? 20 : 8; CAPB = big ? 4 : 2; MEH = big ? 72 : 50; OTH = big ? 52 : 34; F1 = tr.top - r.top - 12 - lift9; F0 = F1 - (big ? 62 : 44); FW = Math.min(W - 36, 1180);
    limitTop = sr.bottom - r.top + 6; vid = {x: sr.left - r.left, y: sr.top - r.top, w: sr.width, h: sr.height}; topLimit = 62 - r.top; seat.style.setProperty('--pt', Math.round(r.top - seat.getBoundingClientRect().top) + 'px'); sprites = {}; lightN = -1; }
  function P(o){ var d = o.y, s = .62 + .38 * d, sp = .7 + .3 * d; return {x: W / 2 + (o.x - .5) * FW * sp, y: F0 + (F1 - F0) * d, s: s}; }
  function unP(px, py){ var d = clamp((py - F0) / (F1 - F0), 0, 1); return {x: clamp(.5 + (px - W / 2) / (FW * (.7 + .3 * d)), .02, .98), y: d}; }

  // ── 리모네 그림(이미 있는 /lemon/ 그림). 멀수록 작고 어둡게, 위쪽에 무대 빛 ─
  var imgs = {}, sprites = {};
  LEM.forEach(function(c){ var i = new Image(); i.src = '/v5/lemon/' + c + '.png'; imgs[c] = i; });
  function sprite(c, h, shade){ var im = imgs[c] || imgs.heart; if (!im.complete || !im.naturalWidth) return null; var hh = Math.max(8, Math.round(h / 2) * 2), k = c + '|' + hh + '|' + shade, s = sprites[k]; if (s) return s;
    var w = Math.round(hh * im.naturalWidth / im.naturalHeight), cn = document.createElement('canvas'), x = cn.getContext('2d'); cn.width = Math.round(w * DPR); cn.height = Math.round(hh * DPR); x.drawImage(im, 0, 0, cn.width, cn.height);
    x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(10,7,26,' + (shade * .15).toFixed(2) + ')'; x.fillRect(0, 0, cn.width, cn.height);
    var lg = x.createLinearGradient(0, 0, 0, cn.height * .5); lg.addColorStop(0, 'rgba(255,244,226,' + (.3 - shade * .05).toFixed(2) + ')'); lg.addColorStop(1, 'rgba(255,244,226,0)'); x.fillStyle = lg; x.fillRect(0, 0, cn.width, cn.height);
    return sprites[k] = {c: cn, w: w, h: hh}; }
  function rgba(hex, a){ var n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')'; }

  // ── 객석의 응원봉 불빛: 캐릭터로 서지 않은 모든 사람. 사람이 많을수록 촘촘해진다 ──
  var lightA = document.createElement('canvas'), lightB = document.createElement('canvas'), lightN = -1, LMAX = 1400;
  function lights(n){ n = Math.min(LMAX, Math.max(0, n)); if (n === lightN) return; lightN = n; [lightA, lightB].forEach(function(c){ c.width = cv.width; c.height = cv.height; });
    var xa = lightA.getContext('2d'), xb = lightB.getContext('2d'), top = 8, bot = F1 - 2, seedN = 1234567;
    function r(){ seedN = (seedN * 1103515245 + 12345) & 0x7fffffff; return seedN / 0x7fffffff; }      // 늘 같은 자리(사람이 늘면 불빛이 더해질 뿐 옮겨 다니지 않는다)
    for (var i = 0; i < n; i++) { var d = Math.pow(r(), .75), y = top + (bot - top) * d, sp = .55 + .45 * d, x = W / 2 + (r() - .5) * (W - 10) * sp / .78, rad = .8 + 2 * d, a = .3 + .55 * d, c = i % 2 ? xb : xa;
      if (x < 2 || x > W - 2) x = 2 + r() * (W - 4);
      c.setTransform(DPR, 0, 0, DPR, 0, 0); c.fillStyle = rgba(i % 5 === 0 ? col2 : col, (a * .28).toFixed(3)); c.beginPath(); c.arc(x, y, rad * 3, 0, 7); c.fill(); c.fillStyle = rgba('#ffffff', (a * .9).toFixed(3)); c.beginPath(); c.arc(x, y, rad, 0, 7); c.fill(); } }

  // ── 움직이기 ───────────────────────────────────────
  var keys = {}, rings = [], ringAt = {}, wave = 0, waving = false, vis = [];
  function step(dt, now){
    var dx = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0), dy = (keys.ArrowDown ? 1 : 0) - (keys.ArrowUp ? 1 : 0), moved = false, k, x0 = me.x;
    if (dx || dy) { me.tx = me.ty = null; me.x = clamp(me.x + dx * .34 * dt, .02, .98); me.y = clamp(me.y + dy * .8 * dt, 0, 1); moved = true; }
    else if (me.tx != null) { var ex = me.tx - me.x, ey = (me.ty - me.y) * .42, d = Math.hypot(ex, ey), st = .34 * dt; if (d <= st) { me.x = me.tx; me.y = me.ty; me.tx = me.ty = null; } else { me.x += ex / d * st; me.y += ey / d * st / .42; } moved = true; }
    if (me.x !== x0) me.dir = me.x > x0 ? 1 : -1; if (me.walk && !moved) me.landAt = now;      // 가는 쪽 · 멈춘 때(살짝 눌렸다 펴진다)
    me.walk = moved; if (moved) me.wt += dt;
    // 서버는 0.5초에 한 번 알려 준다. 그 사이는 여기서 부드럽게 잇는다
    for (var i = 0; i < vis.length; i++) { var o = vis[i], ax = o.sx - o.x, ay = o.sy - o.y, was = o.walk; o.walk = Math.abs(ax) + Math.abs(ay) > .006; if (o.walk && Math.abs(ax) > .002) o.dir = ax > 0 ? 1 : -1; if (was && !o.walk) o.landAt = now; o.x += ax * Math.min(1, dt * 4); o.y += ay * Math.min(1, dt * 4); if (o.walk) o.wt += dt; o.u += ((o.up ? 1 : 0) - o.u) * Math.min(1, dt * 9); }
    me.u += ((me.up ? 1 : 0) - me.u) * Math.min(1, dt * 9); amp += ((playing ? 1 : 0) - amp) * Math.min(1, dt * 3);
    // 함께 든 사람이 많을수록 물결이 자주 번진다(공연장 전체 숫자). 공연장 뒤쪽 불빛(V.WAVE)도 같이 흐른다
    if (upAll > 0 && !RM()) { vis.concat([me]).forEach(function(o){ if (!o.up) return; var id = o.id || 'me'; if (!(now - (ringAt[id] || 0) < 900)) { ringAt[id] = now; rings.push({x: o.x, y: o.y, t: now}); } });
      wave += dt * (.3 + .5 * Math.min(1, upAll / Math.max(4, all * .5))); if (wave > 1.2) wave = 0; if (V) { V.WAVE = clamp(wave, .001, .999); V.dirty = true; } waving = true; }
    else if (waving) { waving = false; wave = 0; if (V) { V.WAVE = 0; V.dirty = true; } }
    rings = rings.filter(function(r){ return now - r.t < 2300; });
  }

  // ── 그리기 ────────────────────────────────────────
  var order = [], blocks = [], blockAt = 0, sheetFor = '';
  function draw(now){
    g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, W, H);
    var rm = RM(), t = songNow(now), ph = t / per, beat = rm ? 0 : amp * Math.pow(Math.abs(Math.cos(ph * Math.PI)), 6), fl = g.createLinearGradient(0, 0, 0, H);
    fl.addColorStop(0, 'rgba(8,6,18,0)'); fl.addColorStop(Math.max(.05, (F0 - MEH * 1.3) / H), 'rgba(8,6,18,.62)'); fl.addColorStop(Math.min(.99, F1 / H), 'rgba(8,6,18,.9)'); fl.addColorStop(1, 'rgba(8,6,18,.96)'); g.fillStyle = fl; g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'lighter';
    var up = upAll / Math.max(1, all), sx = W / 2 + (rm ? 0 : Math.sin(now / 2600) * W * .12), rg = g.createRadialGradient(sx, F0 - MEH * .4, 8, sx, F0 - MEH * .4, Math.max(W * .55, 260));
    rg.addColorStop(0, rgba(col, (.18 + .1 * beat + .2 * up).toFixed(3))); rg.addColorStop(.55, rgba(col2, (.05 + .08 * up).toFixed(3))); rg.addColorStop(1, rgba(col2, 0)); g.fillStyle = rg; g.fillRect(0, 0, W, H);
    // 불빛 객석: 두 겹이 번갈아 숨 쉰다. 함께 들면 밝은 띠가 물결처럼 지나간다
    lights(all - 1 - vis.length);
    if (lightN > 0) { g.setTransform(1, 0, 0, 1, 0, 0); var tw = rm ? 0 : Math.sin(ph * Math.PI) * amp * .22 + Math.sin(now / 900) * .1; g.globalAlpha = clamp(.72 + tw + up * .28, 0, 1); g.drawImage(lightA, 0, 0); g.globalAlpha = clamp(.72 - tw + up * .28, 0, 1); g.drawImage(lightB, 0, 0);
      if (upAll > 0) { var bw = cv.width * (.16 + .3 * up), wx = rm ? cv.width / 2 : (wave * 1.3 - .15) * cv.width; g.save(); g.beginPath(); g.rect(wx - bw / 2, 0, bw, cv.height); g.clip(); g.globalAlpha = clamp(.55 + up, 0, 1); g.drawImage(lightA, 0, 0); g.drawImage(lightB, 0, 0); g.drawImage(lightA, 0, 0); g.restore(); }
      g.globalAlpha = 1; g.setTransform(DPR, 0, 0, DPR, 0, 0); }
    rings.forEach(function(r){ var k = (now - r.t) / 2300, q = P(r), rad = 12 + k * Math.max(180, W * .3); g.strokeStyle = rgba(col, ((1 - k) * (1 - k) * .5).toFixed(3)); g.lineWidth = 2 + 4 * (1 - k); g.beginPath(); g.ellipse(q.x, q.y, rad, rad * .3, 0, 0, 7); g.stroke(); });
    g.globalCompositeOperation = 'source-over';
    shown.filter(function(e){ return e.el; }).forEach(function(e){ var q = P(e); g.setLineDash([5, 5]); g.strokeStyle = 'rgba(255,249,237,.55)'; g.lineWidth = 1.5; g.beginPath(); g.ellipse(q.x, q.y - 2, 18 * q.s, 6 * q.s, 0, 0, 7); g.stroke(); g.setLineDash([]); });
    // 캐릭터는 가까운 사람만. 서로 겹치지 않게 옆으로 비켜 세운다(나는 내 자리 그대로)
    var list = picked ? vis.concat([me]) : vis.slice(), i, j, it;
    for (i = 0; i < list.length; i++) { var o = list[i]; o.q = P(o); o.h = (o.mine ? MEH : OTH) * o.q.s; o.w = o.h * 1.04; o.px = o.q.x; }
    for (it = 0; it < 8; it++) for (i = 0; i < list.length; i++) for (j = i + 1; j < list.length; j++) { var a = list[i], b = list[j]; if (Math.abs(a.q.y - b.q.y) > Math.max(a.h, b.h) * .9) continue; var need = (a.w + b.w) * .47, dxx = b.px - a.px; if (Math.abs(dxx) >= need) continue; var dir = dxx > 0 ? 1 : dxx < 0 ? -1 : (a.seed > b.seed ? 1 : -1), push = need - Math.abs(dxx);
      if (a.mine) b.px += dir * push; else if (b.mine) a.px -= dir * push; else { a.px -= dir * push / 2; b.px += dir * push / 2; } }
    list.forEach(function(o){ var tgt = o.mine ? 0 : clamp(o.px, o.w / 2 + 2, W - o.w / 2 - 2) - o.q.x; o.ox += (tgt - o.ox) * (rm ? 1 : .18); o.q.x += o.ox; });
    list.sort(function(a, b){ return a.q.y - b.q.y; }); list.forEach(function(o){ one(o, now, ph, rm); }); order = list;
  }
  // 몸짓: 그림은 그대로 두고 올리고(lift) · 늘이고(sx, sy) · 기울이고(rot) · 뒤집어(spin) 살린다
  var ACT_MS = {jump: 760, spin: 820, wave: 1100, fall: 2100};
  function pose(o, now, ph, rm){
    var c = PERS[o.char] || PERS.heart, h = o.h, t = now / 1000 + o.seed * 7, bp = ph * c.tempo + o.seed * .1 + o.x * .3, bs = Math.abs(Math.sin(bp * Math.PI)), p = {lift: 0, sx: 1, sy: 1, rot: 0, spin: 1, dx: 0, fall: 0, heart: 0}, k, a = o.act;
    if (a && now - a.at > (ACT_MS[a.code] || 0)) a = o.act = null;
    if (rm) { p.lift = (amp * bs * .035 + (1 - amp) * (.5 + .5 * Math.sin(t * 1.6)) * .01) * h; if (a) { k = (now - a.at) / ACT_MS[a.code]; p.lift += Math.sin(Math.min(1, k * 2.5) * Math.PI) * h * .05; } return p; }      // 움직임 줄이기: 작게 통통만
    if (o.walk) { var wob = Math.sin(o.wt * 11); p.rot = o.dir * .15 + wob * .1; p.lift = Math.abs(wob) * h * .08; p.sy = 1 + Math.abs(wob) * .04; p.sx = 1 - Math.abs(wob) * .03; }      // 가는 쪽으로 기울며 뒤뚱뒤뚱
    else { var bi = .5 + .5 * Math.sin(t * 1.8 * c.tempo), sq = amp * c.amp * (bs - .5) * .09 + (1 - amp) * (bi - .5) * .03; p.lift = (amp * c.amp * bs * .1 + (1 - amp) * bi * .012) * h; p.sy = 1 + sq; p.sx = 1 - sq * .7; p.rot = amp * Math.sin(bp * Math.PI) * c.sway;      // 박자에 맞춰 통통(멈춘 영상에서는 숨만 쉰다)
      // 친구마다 버릇
      if (o.char === 'sleep') { k = (t % 4.4) / 4.4; if (k < .32) { var nod = Math.sin(k / .32 * Math.PI); p.rot += nod * .24; p.sy -= nod * .06; } }      // 루나: 느리게 꾸벅
      else if (o.char === 'laugh') { k = (t % 1.9) / 1.9; if (k < .24) p.lift += Math.sin(k / .24 * Math.PI) * h * .24; }      // 팡이: 자주 폴짝
      else if (o.char === 'heart') p.rot += Math.sin(t * 1.6) * .05;      // 로지: 살랑살랑
      else if (o.char === 'wave') { k = (t % 5) / 5; if (k < .2) p.rot += Math.sin(k / .2 * Math.PI * 2) * .17; }      // 레미: 가끔 갸웃
      else if (o.char === 'glasses') { k = (t % 3.6) / 3.6; if (k < .18) p.sy -= Math.abs(Math.sin(k / .18 * Math.PI * 2)) * .07; }      // 라임: 끄덕끄덕
      else if (o.char === 'phones') p.rot += amp * Math.sin(bp * Math.PI * 2) * .07;      // 모니: 두 배로 까딱
      else if (o.char === 'rewind') p.dx = Math.sin(t * 2.2) * h * .07; }      // 또리: 좌우로 종종
    k = (now - o.landAt) / 380; if (k >= 0 && k < 1) { var s2 = Math.sin(k * Math.PI) * (1 - k) * .2; p.sy -= s2; p.sx += s2 * .8; }      // 멈출 때 살짝 눌렸다 펴진다
    k = (now - o.hopAt) / 480; if (k >= 0 && k < 1) { p.lift += Math.sin(k * Math.PI) * h * .36; p.sy += Math.sin(k * Math.PI) * .07; }      // 말할 때 폴짝
    if (a) { k = (now - a.at) / ACT_MS[a.code];
      if (a.code === 'jump') { if (k < .16) { var cr = Math.sin(k / .16 * Math.PI) * .18; p.sy -= cr; p.sx += cr * .7; } else if (k < .86) { var j = Math.sin((k - .16) / .7 * Math.PI); p.lift += j * h * .85; p.sy += j * .1; p.sx -= j * .06; } else { var ld = Math.sin((k - .86) / .14 * Math.PI) * .2; p.sy -= ld; p.sx += ld * .8; } }
      else if (a.code === 'spin') { p.spin = Math.cos(k * Math.PI * 4); p.lift += Math.sin(k * Math.PI) * h * .16; }      // 빙글: 두 바퀴
      else if (a.code === 'wave') p.rot += Math.sin(k * Math.PI * 6) * .26 * (1 - k * .35);      // 갸웃갸웃
      else if (a.code === 'fall') { var f = k < .16 ? k / .16 : k < .78 ? 1 : 1 - (k - .78) / .22; f = f * f * (3 - 2 * f); p.fall = f; p.rot = o.dir * (1.5 * f + (k > .16 && k < .3 ? Math.sin((k - .16) / .14 * Math.PI) * -.12 : 0)); p.lift = p.lift * (1 - f); p.heart = k; } }      // 심쿵: 옆으로 쓰러졌다 일어난다
    p.lift += o.u * h * .04; return p;
  }
  function one(o, now, ph, rm){
    var q = o.q, h = o.h, shade = o.mine ? 0 : 1 + Math.round((1 - o.y) * 3), sp = sprite(o.char, h, shade), w = sp ? sp.w : h, p2 = (ph + o.seed * .12 + o.x * .35) * Math.PI, p = pose(o, now, ph, rm), cx = q.x + p.dx, air = Math.min(1, p.lift / (h * .9));
    // 그림자도 같이: 뜨면 작고 옅게, 눌리면 넓게, 쓰러지면 길게
    g.fillStyle = 'rgba(0,0,0,' + (.42 * (1 - air * .55)).toFixed(2) + ')'; g.beginPath(); g.ellipse(cx + o.dir * p.fall * h * .3, q.y - 1, w * (.36 * p.sx * (1 - air * .4) + p.fall * .22), h * .07 * (1 - air * .3), 0, 0, 7); g.fill();
    if (o.mine) { g.strokeStyle = 'rgba(255,223,74,.85)'; g.lineWidth = 2; g.beginPath(); g.ellipse(q.x, q.y - 1, w * .46, h * .1, 0, 0, 7); g.stroke(); }
    if (sp) { g.save(); g.translate(cx, q.y - p.lift); g.rotate(p.rot); g.scale(p.sx * p.spin, p.sy); g.drawImage(sp.c, -w / 2, -sp.h, w, sp.h); g.restore(); }
    if (p.heart) { g.globalAlpha = Math.max(0, Math.min(1, p.heart * 6) * (1 - p.heart)); g.fillStyle = '#ff7aa8'; g.font = '700 ' + Math.round(h * .5) + 'px sans-serif'; g.textAlign = 'center'; g.fillText('♥', cx, q.y - h * (.9 + p.heart * .8)); g.globalAlpha = 1; }
    // 응원봉: 박자에 맞춰 흔들고, 들면 머리 위로. 쓰러져 있는 동안은 내려놓는다
    var sa = 1 - p.fall; if (sa > .05) { var hx = cx + w * .4 * p.spin * p.sx, hy = q.y - p.lift - h * p.sy * (.42 + .3 * o.u), a = (.55 + (rm ? 0 : amp * Math.sin(p2) * .4)) * (1 - o.u) + (rm ? 0 : Math.sin(now / 130 + o.seed * 9) * .08 * o.u) + p.rot * .6, len = h * (.46 + .3 * o.u), tx = hx + Math.sin(a) * len * (p.spin < 0 ? -1 : 1), ty = hy - Math.cos(a) * len, r = Math.max(2, h * .085 * (1 + .3 * o.u)), dim = (1 - shade * .1) * sa;
      g.strokeStyle = 'rgba(236,232,255,' + (.9 * dim).toFixed(2) + ')'; g.lineWidth = Math.max(1.4, h * .035); g.lineCap = 'round'; g.beginPath(); g.moveTo(hx, hy); g.lineTo(tx, ty); g.stroke();
      g.globalCompositeOperation = 'lighter'; var R = r * (3.2 + 3 * o.u), gl = g.createRadialGradient(tx, ty, 0, tx, ty, R); gl.addColorStop(0, rgba(col, (.8 * dim).toFixed(2))); gl.addColorStop(1, rgba(col, 0)); g.fillStyle = gl; g.fillRect(tx - R, ty - R, R * 2, R * 2); g.globalCompositeOperation = 'source-over';
      g.fillStyle = 'rgba(255,255,255,' + (.92 * dim).toFixed(2) + ')'; g.beginPath(); g.arc(tx, ty, r, 0, 7); g.fill(); }
    o.top = q.y - Math.min(p.lift, h * .4) - h * (1 - p.fall * .55); o.w = w; o.pose = p;
  }

  // ── 이름과 말풍선(글자는 DOM 으로). 이름은 나와 지금 말하는 사람만. 말풍선은 폰 2 · PC 4개까지, 겹치지 않게 ──
  var nodes = {}, talking = false;
  function node(o){ var id = o.mine ? 'me' : o.id, n = nodes[id]; if (!n) { n = nodes[id] = {n: el('span', {'class': 'pn' + (o.mine ? ' mine' : '')}), b: null, name: null, sn: 0}; layer.appendChild(n.n); } n.live = true;
    if (n.name !== o.name) { n.name = o.name; n.n.textContent = o.name; n.nw = n.n.offsetWidth; } return n; }
  function put(e, x, y){ e.style.transform = 'translate3d(' + Math.round(x) + 'px,' + Math.round(y) + 'px,0)'; }
  function hits(a, b){ return a.x < b.x + b.w + 6 && b.x < a.x + a.w + 6 && a.y < b.y + b.h + 4 && b.y < a.y + a.h + 4; }
  function place(now){
    var k, placed = [], freshAny = false; for (k in nodes) nodes[k].live = false;
    var talk = order.filter(function(o){ return o.say && !quiet; }).sort(function(a, b){ return b.say.at - a.say.at; }), keepers = [];
    talk.forEach(function(o){ if (o.mine || keepers.filter(function(x){ return !x.mine; }).length < CAPB - (me.say && !quiet ? 1 : 0)) keepers.push(o); else o.say = null; });      // 넘는 말풍선은 가장 오래된 것부터 내린다
    if (now - blockAt > 300) { blockAt = now; blocks = []; var pr = pit.getBoundingClientRect(); document.querySelectorAll('#under > *, #walkTip').forEach(function(e){ var b = e.getBoundingClientRect(); if (b.width && b.height && getComputedStyle(e).visibility !== 'hidden') blocks.push({x: b.left - pr.left, y: b.top - pr.top, w: b.width, h: b.height}); }); }
    var named = picked && keepers.indexOf(me) < 0 ? keepers.concat([me]) : keepers;
    named.forEach(function(o){ if (!o.q) return; var n = node(o), ny = o.top - 21; o.ny = ny; put(n.n, clamp(o.q.x - n.nw / 2, 2, W - n.nw - 2), ny); if (!o.say || quiet) { if (n.b) { n.b.remove(); n.b = null; n.sn = 0; } } });
    keepers.sort(function(a, b){ return (b.mine ? 1 : 0) - (a.mine ? 1 : 0); });
    keepers.forEach(function(o){ if (!o.q) return; var n = nodes[o.mine ? 'me' : o.id], s = o.say;
      if (!n.b || n.sn !== s.n) { if (n.b) n.b.remove(); n.b = el('div', {'class': 'pb pop' + (o.mine ? ' mine' : '')}, s.text); layer.appendChild(n.b); n.sn = s.n; n.bw = n.b.offsetWidth; n.bh = n.b.offsetHeight; }
      var old = now - s.at > 6000; n.b.classList.toggle('old', old);
      var x0 = o.q.x - n.bw / 2, y0 = o.ny - n.bh - 8, r = null, free = function(q){ if (banned(q)) return false; for (var j = 0; j < placed.length; j++) if (hits(q, placed[j])) return false; return true; };
      [[0, 0], [-22, 0], [22, 0], [0, 1], [-44, 0], [44, 0], [-66, 0], [66, 0], [-88, 0], [88, 0], [0, 2], [-120, 0], [120, 0], [-190, 0], [190, 0]].some(function(c9){ var q = {x: clamp(x0 + c9[0], 6, W - n.bw - 6), y: y0 - c9[1] * (n.bh + 7), w: n.bw, h: n.bh}; if (free(q)) { r = q; return true; } });
      if (!r) { r = {x: clamp(x0, 6, W - n.bw - 6), y: y0, w: n.bw, h: n.bh}; var tries = 0, bad = true; while (bad && tries++ < 8) { bad = false; for (var j = 0; j < placed.length; j++) if (hits(r, placed[j])) { r.y = placed[j].y - r.h - 6; bad = true; } } }      // 안 되면 위로
      var lost = banned(r); if (lost && o.mine) { r.y = Math.max(y0, limitTop); r.x = clamp(x0, 6, W - n.bw - 6); lost = banned(r); }      // 내 말은 자리가 없어도 내 머리 위에 둔다
      if (!lost && old) lost = blocks.some(function(b){ return hits(r, b); }); n.b.classList.toggle('lost', lost); if (!lost) { placed.push(r); if (!old) freshAny = true; } put(n.b, r.x, r.y); });
    // 또렷한 말풍선이 떠 있는 동안(6초)에는 [자리로 가기]와 "폰을 눕히면" 안내를 숨긴다. 옅어진 뒤에는 그 둘이 먼저다
    if (freshAny !== talking) { talking = freshAny; seat.classList.toggle('talking', freshAny); }
    for (k in nodes) if (!nodes[k].live) { nodes[k].n.remove(); if (nodes[k].b) nodes[k].b.remove(); delete nodes[k]; }
    // 그 초의 말
    shown = shown.filter(function(e){ if (now > e.until || quiet) { if (e.el) e.el.remove(); return false; } return true; });
    shown.forEach(function(e){ var q = P(e); if (!e.el) { e.el = el('div', {'class': 'pe'}); e.el.appendChild(el('b', {}, clock(e.t) + ' · ' + e.name)); e.el.appendChild(document.createTextNode(e.text)); layer.appendChild(e.el); e.w = e.el.offsetWidth; e.h = e.el.offsetHeight; }
      var r = {x: clamp(q.x - e.w / 2, 6, W - e.w - 6), y: q.y - 14 - e.h, w: e.w, h: e.h}, tries = 0, bad = true; while (bad && tries++ < 8) { bad = false; for (var j = 0; j < placed.length; j++) if (hits(r, placed[j])) { r.y = placed[j].y - r.h - 6; bad = true; } }
      var lost = banned(r); e.el.classList.toggle('lost', lost || now > e.until - 900); if (!lost) placed.push(r); put(e.el, r.x, r.y); });
  }
  function clock(t){ t = Math.max(0, Math.floor(t)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); }
  var prevSong = -1;
  function echoCheck(now){ var t = songNow(now), wall = Date.now(); if (playing && !quiet && prevSong >= 0 && t > prevSong && t - prevSong < 1.5) echoes.forEach(function(e){ if (e.t > prevSong && e.t <= t && wall - e.born > 8000 && !hidden(e) && shown.length < (big ? 2 : 1) && !(now - (e.last || -1e9) < 6000)) { e.last = now; shown.push({t: e.t, name: e.name, text: e.text, x: e.x, y: e.y, until: now + 5500, el: null}); } }); prevSong = t; }

  // ── 한 줄 채팅: 말풍선으로 못 뜬 말이 입력 칸 위에서 한 줄씩 올라간다. 누르면 지난 말 ──
  var tkT = 0;
  function tick(){ if (!tq.length) return; if (tq.length > 5) tq = tq.slice(-4); var m = tq.shift(); if (quiet) return; tk.textContent = ''; var ln = el('span', {'class': 'ln'}); ln.appendChild(el('b', {}, m.name)); ln.appendChild(document.createTextNode(' ' + m.text)); tk.appendChild(ln); tk.hidden = false; tk.classList.remove('dim'); clearTimeout(tkT); tkT = setTimeout(function(){ tk.classList.add('dim'); }, 5000); }
  function histOpen(){ closeSheet(); histEl.textContent = ''; var head = el('div', {'class': 'hh'}); head.appendChild(el('b', {}, sec + VW('crowdn21'))); var x = el('button', {type: 'button', 'aria-label': VW('ticket16')}, VW('ticket16')); x.onclick = histClose; head.appendChild(x); histEl.appendChild(head);
    var box = el('div', {'class': 'hl'}), l = hist.slice(-60); if (!l.length) box.appendChild(el('p', {}, VW('crowdn22'))); l.forEach(function(m){ var p = el('p', m.mine ? {'class': 'mine'} : {}); p.appendChild(el('b', {}, m.name)); p.appendChild(document.createTextNode(' ' + m.text)); box.appendChild(p); }); histEl.appendChild(box); histEl.hidden = false; box.scrollTop = box.scrollHeight; x.focus(); }
  function histClose(){ histEl.hidden = true; histEl.textContent = ''; }
  tk.addEventListener('click', histOpen);
  function note(m){ hist.push(m); if (hist.length > 120) hist = hist.slice(-100); if (!m.old && !m.mine && hist.length && tk.hidden && !quiet) { /* 첫 말이 오면 줄이 생긴다 */ } }

  // ── 서버와 말하기 ───────────────────────────────────
  var sending = false, again = false, sayQ = '', saidAt = 0, timer = 0;
  // 여럿이 함께 보는 서버가 아직 없다. 혼자 보는 객석으로 돌려준다
  function post(body){ return Promise.resolve({me: 'me', sec: 1, secs: 1, here: 1, all: 1, up: body.up ? 1 : 0, n: lastN < 0 ? 0 : lastN, who: [], msgs: [], echo: []}); }
  function beatNow(){ if (!on || !room || !picked) return; if (sending) { again = true; return; } sending = true; var b = {sid: sid, room: room, name: me.name, char: me.char, x: +me.x.toFixed(3), y: +me.y.toFixed(3), up: me.up, t: +songNow(performance.now()).toFixed(1), since: lastN}; if (wantSec && !sec) b.sec = wantSec; if (sayQ) { b.say = sayQ; sayQ = ''; } if (actQ) { b.act = actQ; actQ = ''; }
    post(b).then(got, function(){ if (!lostAt) lostAt = Date.now(); if (Date.now() - lostAt > 8000) { others = {}; vis = []; all = here = 1; upAll = me.up ? 1 : 0; label(); } }).then(function(){ sending = false; if (again) { again = false; beatNow(); } }); }
  function fresh(now){ var n = me.say && now - me.say.at < 6000 ? 1 : 0; vis.forEach(function(o){ if (o.say && now - o.say.at < 6000) n++; }); return n; }
  function got(d){ if (!on) return; lostAt = 0; me.id = d.me; sec = d.sec; secs = d.secs; here = d.here; all = d.all; upAll = Math.max(d.up, me.up ? 1 : 0); var seen = {}, now = performance.now(), wall = Date.now(), k;
    (d.who || []).forEach(function(w){ var id = w[0]; if (id === d.me) return; seen[id] = 1; var o = others[id]; if (!o) o = others[id] = {id: id, x: w[3], y: w[4], u: 0, wt: 0, ox: 0, seed: (parseInt(id.slice(0, 6), 16) % 997) / 997, say: null, vis: false, dir: 1, landAt: -1e9, hopAt: -1e9, act: null}; o.name = w[1]; o.char = w[2]; o.sx = w[3]; o.sy = w[4]; o.up = !!w[5]; if (o.actN === undefined) o.actN = w[7] || 0; else if (w[7] && w[7] !== o.actN) { o.actN = w[7]; if (ACT_MS[w[6]]) o.act = {code: w[6], at: now}; } });
    // 초대받아 왔으면 부른 친구 바로 옆으로 걸어간다
    if (host9 && window.With9?.incoming) for (k in others) if (others[k].char === host9) { var h9 = others[k]; me.tx = clamp(h9.sx + (h9.sx > .5 ? -.07 : .07), .02, .98); me.ty = clamp(h9.sy, 0, 1); host9 = ''; break; }
    for (k in others) if (!seen[k]) delete others[k]; if (sheetFor && !others[sheetFor]) closeSheet();
    // 가까운 사람만 캐릭터로(폰 8 · PC 20). 이미 서 있던 사람은 조금 더 붙잡아 둔다(깜박이지 않게)
    var arr = []; for (k in others) { var o2 = others[k]; if (hidden(o2)) { o2.vis = false; continue; } o2.d = Math.hypot(o2.sx - me.x, (o2.sy - me.y) * .5) * (o2.vis ? .8 : 1) - (o2.say && now - o2.say.at < 6000 ? 9 : 0); arr.push(o2); }
    arr.sort(function(a, b){ return a.d - b.d; }); arr.forEach(function(o3, i){ var v = i < NV; if (v && !o3.vis) { o3.x = o3.sx; o3.y = o3.sy; o3.ox = 0; } if (!v) o3.say = null; o3.vis = v; }); vis = arr.slice(0, NV);
    (d.msgs || []).forEach(function(m){ if (m.n > lastN) lastN = m.n; if (!echoN[m.n]) { echoN[m.n] = 1; echoes.push({t: m.t, name: m.name, text: m.text, x: m.x, y: m.y, id: m.id, born: wall - m.age * 1000}); }
      if (m.id === d.me) { if (m.age > 6) note({name: m.name, text: m.text, mine: true, old: true}); return; } if (hidden(m)) return; var e = {name: m.name, text: m.text, id: m.id}; note(e); if (m.age > 6) return;
      var o = others[m.id]; if (o && o.vis && m.age < 2) o.hopAt = now; if (o && o.vis && !quiet && fresh(now) < CAPB) o.say = {n: m.n, text: m.text, at: now - m.age * 1000}; else tq.push(e); });
    (d.echo || []).forEach(function(m){ if (m.n > lastN) lastN = m.n; if (echoN[m.n]) return; echoN[m.n] = 1; echoes.push({t: m.t, name: m.name, text: m.text, x: m.x, y: m.y, id: m.id, born: wall - m.age * 1000}); });
    if (lastN < d.n) lastN = d.n; if (echoes.length > 500) echoes = echoes.slice(-450);
    if (d.fast) tell(VW('crowdn23')); label(); }
  function label(){ inp.placeholder = flash || (here > 1 ? (big ? VW('crowdn24') + (here - 1) + VW('crowdn25') : (here - 1) + VW('crowdn25')) : VW('crowdn10')); upB.textContent = upAll > 0 ? VW('crowdn26') + upAll.toLocaleString('ko-KR') : VW('page28'); allEl.textContent = all > 1 ? VW('crowdn27') + all.toLocaleString('ko-KR') + VW('crowdn28') : ''; }
  var flash = '', flashT = 0;
  function tell(t){ flash = t; liveEl.textContent = t; label(); clearTimeout(flashT); flashT = setTimeout(function(){ flash = ''; label(); }, 1800); }
  function say(){ var t = inp.value.replace(/\s+/g, ' ').trim().slice(0, 60); if (!t) return; if (!picked) { pickOpen(); return; } var now = performance.now(); if (now - saidAt < 1000) { tell(VW('crowdn23')); return; }
    saidAt = now; inp.value = ''; me.hopAt = now; me.say = {n: 'm' + now, text: t, at: now}; note({name: me.name, text: t, mine: true}); if (tk.hidden) { tk.hidden = false; tk.textContent = ''; tk.appendChild(el('span', {'class': 'ln'}, VW('crowdn15'))); tk.classList.add('dim'); } sayQ = t; beatNow(); }
  form.addEventListener('submit', function(e){ e.preventDefault(); say(); });
  // VIP 화면이 입력 칸의 엔터를 먼저 가져가므로 여기서 바로 보낸다(한글을 조합하는 중의 엔터는 넘긴다)
  inp.addEventListener('keydown', function(e){ if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); say(); } });

  // ── 누르기: 빈 바닥 = 걷기, 사람 = 이름과 작은 창 ─────────────────
  cv.addEventListener('pointerdown', function(e){ var r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, hit = null, best = 1e9; closeSheet(); if (!histEl.hidden) { histClose(); return; } if (!picked) { pickOpen(); return; }
    order.forEach(function(o){ if (o.q && x > o.q.x - o.w / 2 - 4 && x < o.q.x + o.w / 2 + 4 && y > o.top - 4 && y < o.q.y + 4) { var d = Math.hypot(x - o.q.x, y - (o.top + o.h / 2)); if (d < best) { best = d; hit = o; } } });
    if (hit) { openSheet(hit); return; } var p = unP(x, y); me.tx = p.x; me.ty = p.y; });
  // 친구 고르기: 일곱이 한 줄로. 처음 들어올 때 한 번, 그 뒤에는 내 캐릭터를 눌러 [친구 바꾸기]
  function pickOpen(){ if (document.body.classList.contains('pd9')) return; closeSheet(); histClose(); actClose(); pickEl.textContent = ''; pickEl.appendChild(el('b', {}, picked ? VW('crowdn29') : host9 && window.With9?.incoming ? VW('withHost', {name: PERS[host9].name}) : VW('crowdn30'))); var row = el('div', {'class': 'pr'});
    LEM.forEach(function(c){ var b = el('button', {type: 'button', 'aria-pressed': picked && me.char === c ? 'true' : 'false', 'data-c': c}), im = el('img', {src: '/v5/lemon/' + c + '.png', alt: '', draggable: 'false'}); b.appendChild(im); b.appendChild(el('span', {}, PERS[c].name));
      b.onclick = function(){ var first = !picked; me.char = c; ls('char', c); ls('charBase', siteChar); picked = true; pickEl.hidden = true; me.hopAt = performance.now(); if (first) { var on9 = document.querySelector('#msg .btn'); if (on9 && on9.textContent === VW('app94')) on9.click(); } if (first) tell(PERS[c].name + VW('crowdn31')); beatNow(); }; row.appendChild(b); });
    pickEl.appendChild(row); if (picked) { var x = el('button', {type: 'button', 'class': 'px'}, VW('ticket16')); x.onclick = function(){ pickEl.hidden = true; }; pickEl.appendChild(x); } pickEl.hidden = false; var f = row.querySelector('[aria-pressed="true"]') || row.firstChild; try { f.focus({preventScroll: true}); } catch (e) {} }
  function actClose(){ actM.hidden = true; if (lift9) { lift9 = 0; size(); } actB.setAttribute('aria-expanded', 'false'); }
  function closeSheet(){ sheet.hidden = true; sheet.textContent = ''; sheetFor = ''; }
  function openSheet(o){ sheet.textContent = ''; sheetFor = o.mine ? '' : o.id; sheet.appendChild(el('b', {}, o.mine ? me.name + VW('crowdn32') + sec + VW('crowdn33') : o.name)); var row = el('div', {'class': 'r'});
    if (o.mine) { var cb = el('button', {'class': 'go', type: 'button'}, VW('crowdn29')); cb.onclick = function(){ closeSheet(); pickOpen(); }; row.appendChild(cb); sheet.appendChild(row); row = el('div', {'class': 'r'});
      if (!document.getElementById('invite9').hidden) { var iv = el('button', {type: 'button'}, VW('withInvite')); iv.onclick = function(){ closeSheet(); window.With9?.open(); }; row.appendChild(iv); sheet.appendChild(row); }
      if (guest) { row = el('div', {'class': 'r'}); var ni = el('input', {maxlength: '12', 'aria-label': VW('crowdn34'), placeholder: VW('crowdn34')}); ni.value = me.name === '손님' ? '' : me.name; var ok = el('button', {type: 'button'}, VW('crowdn35')); ok.onclick = function(){ var v = ni.value.replace(/\s+/g, ' ').trim().slice(0, 12); if (v) { me.name = v; ss('name', v); beatNow(); } closeSheet(); }; row.appendChild(ni); row.appendChild(ok); sheet.appendChild(row); }
      var hn = Object.keys(hid.ids).length; if (hn) { row = el('div', {'class': 'r'}); var un = el('button', {type: 'button'}, VW('crowdn36') + hn + VW('crowdn37')); un.onclick = function(){ hid = {ids: {}, names: {}}; ls('hide', hid); closeSheet(); }; row.appendChild(un); sheet.appendChild(row); } }
    else { var hb = el('button', {'class': 'go', type: 'button'}, VW('crowdn38')), no = el('button', {type: 'button'}, VW('ticket16')); hb.onclick = function(){ hid.ids[o.id] = 1; if (o.name !== '손님') hid.names[o.name] = 1; ls('hide', hid); o.vis = false; o.say = null; vis = vis.filter(function(x){ return x !== o; }); closeSheet(); tell(o.name + VW('crowdn39')); }; no.onclick = closeSheet; row.appendChild(hb); row.appendChild(no); sheet.appendChild(row); }
    sheet.hidden = false; var sw = sheet.offsetWidth, sh = sheet.offsetHeight, sr2 = {x: clamp(o.q.x - sw / 2, 8, W - sw - 8), y: o.top - sh - 8, w: sw, h: sh}; if (banned(sr2)) sr2.y = Math.max(limitTop, sr2.y); sheet.style.left = sr2.x + 'px'; sheet.style.top = sr2.y + 'px'; }
  // 말하는 칸은 아래 단추들보다 늘 위에: 아래 줄이 늘어나면(컷 띠 · 느낌 고르기) 같이 올라간다
  (function(){ var dk = document.getElementById('dock'); if (!dk || !window.ResizeObserver) return; new ResizeObserver(function(){ if (dk.offsetHeight) seat.style.setProperty('--pf', Math.max(96, Math.min(190, dk.offsetHeight + 22)) + 'px'); }).observe(dk); })();
  // [몸짓]: 점프 · 빙글 · 갸웃 · 심쿵. 누르면 내 화면에서는 바로, 옆 사람에게는 다음 묶음(0.5초 안)에
  var actQ = '', actAt = 0;
  [['jump', VW('crowdn40')], ['spin', VW('crowdn41')], ['wave', VW('crowdn42')], ['fall', VW('crowdn43')]].forEach(function(a){ var b = el('button', {type: 'button', 'data-a': a[0]}, a[1]); b.onclick = function(){ doAct(a[0]); }; actM.appendChild(b); });
  (function(){ var x = el('button', {type: 'button', 'class': 'mx', 'aria-label': VW('crowdn44')}, '✕'); x.onclick = actClose; actM.appendChild(x); })();
  function doAct(code){ var now = performance.now(); if (!picked) { pickOpen(); return; } if (now - actAt < 600) return; actAt = now; me.act = {code: code, at: now}; me.tx = me.ty = null; actQ = code; beatNow(); }
  actB.addEventListener('click', function(){ var open = actM.hidden; closeSheet(); histClose(); actM.hidden = !open; actB.setAttribute('aria-expanded', open ? 'true' : 'false'); if (open) { var r = actB.getBoundingClientRect(), pr = pit.getBoundingClientRect(), fr = form.getBoundingClientRect(), left = fr.left - pr.left - actM.offsetWidth - 8, side = left >= 6; actM.style.left = (side ? left : clamp(r.left - pr.left, 6, W - actM.offsetWidth - 6)) + 'px'; actM.style.top = (side ? r.top - pr.top - (actM.offsetHeight - r.height) / 2 : r.top - pr.top - actM.offsetHeight - 8) + 'px'; lift9 = side ? 0 : actM.offsetHeight - 14; size(); } else actClose(); });
  // 꾹 누르면 응원봉을 높이
  function setUp(v){ if (me.up === v) return; me.up = v; upB.classList.toggle('on', v); upAll = Math.max(0, upAll + (v ? 1 : -1)); label(); beatNow(); }
  upB.addEventListener('pointerdown', function(e){ e.preventDefault(); try { upB.setPointerCapture(e.pointerId); } catch (x) {} setUp(true); });
  ['pointerup', 'pointercancel'].forEach(function(n){ upB.addEventListener(n, function(){ setUp(false); }); });
  upB.addEventListener('contextmenu', function(e){ e.preventDefault(); });
  upB.addEventListener('keydown', function(e){ if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); setUp(true); } });
  upB.addEventListener('keyup', function(e){ if (e.key === ' ' || e.key === 'Enter') setUp(false); }); upB.addEventListener('blur', function(){ setUp(false); });
  function setQuiet(v){ quiet = v; ls('quiet', v); qB.setAttribute('aria-pressed', v ? 'true' : 'false'); qB.textContent = v ? VW('crowdn45') : VW('crowdn14'); if (v) { tq = []; tk.classList.add('dim'); } }
  qB.addEventListener('click', function(){ setQuiet(!quiet); tell(quiet ? VW('crowdn46') : VW('crowdn47')); }); setQuiet(quiet);
  // 설정의 [공연장에서 다른 러비의 말풍선 보기]와 같은 값(vip1633.pit.quiet)을 쓴다. 다른 창에서 바꾸면 여기에도 바로 반영
  addEventListener('storage', function(e){ if(e.key!=='vip1633.pit.quiet') return; var v=false; try{ v=JSON.parse(e.newValue)===true }catch(x){} if(v!==quiet) setQuiet(v); });
  addEventListener('keydown', function(e){ if (!on) return; if (e.key === 'Escape') { closeSheet(); histClose(); actClose(); if (picked) pickEl.hidden = true; return; } if (!/^Arrow/.test(e.key)) return; var a = document.activeElement, typing = a && /^(INPUT|TEXTAREA)$/.test(a.tagName); if (typing && (a !== inp || inp.value)) return; if (a && a.closest && a.closest('#seatRow,#feelRow,#side,#map,#pitH')) return; keys[e.key] = true; e.preventDefault(); });
  addEventListener('keyup', function(e){ delete keys[e.key]; }); addEventListener('blur', function(){ keys = {}; setUp(false); });

  // ── 켜고 끄기: 자리에 앉아 있을 때만. 1인칭(스포츠)에서는 켜지 않는다 ────
  var raf = 0, last = 0, readAt = 0, tickI = 0, fpsN = 0, fpsAt = 0, fps = 0, worst = 0;
  function frame(now){ raf = requestAnimationFrame(frame); var gap = now - last, dt = Math.min(.05, gap / 1000 || 0); last = now; fpsN++; if (gap > worst) worst = gap; if (now - fpsAt >= 1000) { fps = Math.round(fpsN * 1000 / (now - fpsAt)); fpsN = 0; fpsAt = now; }
    if (now - readAt > 200) { readAt = now; readSong(now); } if (!W) size(); if (!W) return; step(dt, now); echoCheck(now); draw(now); place(now); }
  function start(sh){ on = true; room = 'vip|' + sh.key; var lk = sh.look || {}; col = /^#[0-9a-f]{6}$/i.test(lk.col || '') ? lk.col : '#b699ff'; col2 = /^#[0-9a-f]{6}$/i.test(lk.col2 || '') ? lk.col2 : '#ff78be'; per = lk.per > .2 ? lk.per : 1;
    pit.style.setProperty('--c', col); pit.hidden = false; seat.classList.add('chat'); others = {}; vis = []; echoes = []; echoN = {}; hist = []; tq = []; lastN = -1; sec = 0; prevSong = -1; all = here = 1; upAll = 0; tk.hidden = true; label(); requestAnimationFrame(function(){ size(); dispatchEvent(new Event('resize')); setTimeout(size, 60); setTimeout(size, 400); });
    cancelAnimationFrame(raf); last = fpsAt = performance.now(); raf = requestAnimationFrame(frame); clearInterval(timer); timer = setInterval(beatNow, 500); clearInterval(tickI); tickI = setInterval(tick, 380); var rm0 = room; whoP.then(function(){ if (!on || room !== rm0) return; if (picked) beatNow(); else pickOpen(); }); }
  function stop(){ if (!on) return; on = false; cancelAnimationFrame(raf); clearInterval(timer); clearInterval(tickI); bye(); pit.hidden = true; seat.classList.remove('chat', 'talking'); talking = false; closeSheet(); histClose(); pickEl.hidden = true; actClose(); setUp(false); if (waving && V) { V.WAVE = 0; waving = false; } ss('x', me.x.toFixed(3)); ss('y', me.y.toFixed(3)); requestAnimationFrame(function(){ dispatchEvent(new Event('resize')); }); }
  function bye(){}
  function check(){ var sh = null; try { sh = window.vip && window.vip.show; } catch (e) {} var want = document.body.dataset.scr === 'seat' && sh && !sh.sport; if (want && (!on || room !== 'vip|' + sh.key)) { if (on) stop(); start(sh); } else if (!want && on) stop(); }
  new MutationObserver(check).observe(document.body, {attributes: true, attributeFilter: ['data-scr']}); setInterval(check, 700); check();
  new MutationObserver(function(){ if (on) setTimeout(size, 30); }).observe(seat, {attributes: true, attributeFilter: ['data-tall', 'data-open', 'class']});
  addEventListener('resize', function(){ if (on) size(); }); addEventListener('pagehide', bye);
  window.vipchat = {get s(){ var now = performance.now(); return {on: on, room: room, sec: sec, secs: secs, here: here, all: all, total: all, upAll: upAll, upN: upAll, picked: picked, me: {id: me.id, name: me.name, char: me.char, x: me.x, y: me.y, up: me.up, say: me.say && me.say.text, h: me.h, act: me.act && me.act.code, pose: me.pose, walk: me.walk, dir: me.dir}, others: Object.keys(others).map(function(k){ var o = others[k]; return {id: o.id, name: o.name, char: o.char, act: o.act && o.act.code, pose: o.vis ? o.pose : null, x: o.x, y: o.y, up: o.up, say: o.say && o.say.text, vis: o.vis, d: o.d, px: o.vis && o.q ? o.q.x : null, py: o.vis && o.q ? o.top + o.h / 2 : null, w: o.w, h: o.h, top: o.top, hid: hidden(o)}; }), vis: vis.length, lights: lightN, mePx: me.q && {x: me.q.x, y: me.top + me.h / 2, w: me.w, top: me.top},
    quiet: quiet, echoes: echoes.length, shown: shown.length, hist: hist.length, tq: tq.length, fps: fps, worst: Math.round(worst), W: W, H: H, F0: F0, F1: F1, limitTop: limitTop}; }, get inviteChar(){ return LEM.includes(me.char) ? me.char : ''; }, walkTo: function(x, y){ me.tx = x; me.ty = y; }, resetWorst: function(){ worst = 0; }};
})();
