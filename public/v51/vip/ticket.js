

//   처음 가는 공연만 찢는다. 한 번 다녀온 공연은 누르면 바로 들어간다.
window.VTicket = (function(){
  'use strict';
  var RM = matchMedia('(prefers-reduced-motion: reduce)').matches, KEY = 'vip1633.stubs', MAT = 'vip1633.ticketMat', PIC = 'ticket', NAMES = [VW('ticket1'), VW('ticket2'), VW('ticket3'), VW('ticket4')], api = null, on = null, wal = null;
  function read(k, d){ try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function write(k, v){ if (window.VipMember && VipMember.gone) return; try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} if (k === KEY && window.VipKeep) VipKeep.soon(true); }
  function el(t, c, x){ var n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; }
  function btn(c, x, f, say){ var b = el('button', c, x); b.type = 'button'; b.onclick = f; if (say) b.setAttribute('aria-label', say); return b; }
  var stubs = function(){ var v = read(KEY, {}); return v && typeof v === 'object' ? v : {}; }, has = function(k){ return !!stubs()[k]; };
  function note(k, m){ var s = stubs(), x = s[k] || {at: Date.now(), n: 0, m: m || 1}; x.n++; x.last = Date.now(); s[k] = x; write(KEY, s); paintGo(); }
  // 종이 찢는 소리: 짧은 바람 소리를 잘게. 파일은 없다
  var ac = null; function rip(v){ try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); var n = Math.floor(ac.sampleRate * .045), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.2) * (Math.random() > .55 ? 1 : .25); var s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); f.type = 'bandpass'; f.frequency.value = 2300 + Math.random() * 2200; f.Q.value = .7; g.gain.value = v || .16; s.buffer = b; s.connect(f); f.connect(g); g.connect(ac.destination); s.start(); } catch (e) {} }

  // ── 손에 든 티켓 ──
  function hold(s, done, back){
    if (on) return; closeWallet();
    var o = el('div', 'tkHold'), t = el('div', 'hT'), M = el('div', 'hM'), S = el('div', 'hS'), P = el('i', 'hP'), mat = Math.min(4, Math.max(1, +read(MAT, 1) || 1)), up = innerWidth < 700 && innerHeight > innerWidth, W, H, seam, pts = [], p = 0, busy = false;
    o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', VW('ticket5', {who: s.who, song: s.song})); o.style.setProperty('--c', s.look.col || '#fff');
    var ph = el('span', 'hPic'), tx = el('span', 'hTx'), im = el('img'); im.alt = ''; im.src = 'https://i.ytimg.com/vi/' + s.pic + '/hqdefault.jpg'; im.draggable = false; ph.append(im);
    tx.append(el('small', '', s.where), el('b', '', s.who), el('span', '', s.song), el('small', 'hDay', s.day)); M.append(ph, tx, el('i', 'hG'));
    var st = el('span', 'hSt'); st.append(el('small', '', s.who), el('b', '', VW('app195')), el('small', '', s.day)); S.append(st, el('i', 'hG')); S.setAttribute('role', 'button'); S.tabIndex = 0; S.setAttribute('aria-label', VW('ticket6'));
    t.append(M, S, P);
    
    
    var first = !Object.keys(stubs()).length, say = el('p', 'hSay'), hand = el('i', 'hHand'), foot = el('div', 'hFoot'), mats = el('div', 'hMats'); mats.setAttribute('role', 'group'); mats.setAttribute('aria-label', VW('ticket7'));
    say.append(el('b', '', up ? VW('ticket8') : VW('ticket9'))); if (first) say.append(el('span', '', VW('ticket10'))); hand.setAttribute('aria-hidden', 'true'); hand.innerHTML = '<svg viewBox="0 0 48 48"><path d="M17 25V9.500a3.500 3.500 0 0 1 7 0V21l1.200-.1a3.300 3.300 0 0 1 3.500 2.100 3.300 3.300 0 0 1 4.300 1.600 3.200 3.200 0 0 1 4.500 3V33c0 7-4.600 11.500-11.300 11.500-5 0-8-2-10.700-6.300L9.800 29.500c-1.800-3 2-5.700 4.400-3.300z" fill="#fff" stroke="#17171d" stroke-width="2.400" stroke-linejoin="round"/></svg>'; o.classList.toggle('first', first); t.append(hand);
    var show9 = [], hint9 = function(){ if (RM || !S.animate) return; var n = first ? Infinity : 1, d = {duration: 2600, iterations: n, delay: 700, easing: 'ease-in-out'}, mv = up ? 'translate(0,40px)' : 'translate(84px,14px)', rr = up ? 5 : 7; hand.hidden = false; show9 = [hand.animate([{opacity: 0, transform: 'translate(0,0) scale(1.15)'}, {opacity: 1, transform: 'translate(0,0) scale(1)', offset: .22}, {opacity: 1, transform: 'translate(0,0) scale(.88)', offset: .32}, {opacity: 1, transform: mv + ' scale(.88)', offset: .72}, {opacity: 0, transform: mv + ' scale(1.05)', offset: .86}, {opacity: 0, transform: 'translate(0,0) scale(1.15)'}], d), S.animate([{rotate: '0deg'}, {rotate: '0deg', offset: .32}, {rotate: rr + 'deg', offset: .72}, {rotate: '0deg', offset: .92}, {rotate: '0deg'}], d)]; show9[0].onfinish = function(){ hand.hidden = true; }; }, unhint = function(){ show9.forEach(function(a){ a.cancel(); }); show9 = []; hand.hidden = true; }; hand.hidden = true;
    NAMES.forEach(function(n, i){ var b = btn('', '', function(){ mat = i + 1; write(MAT, mat); dress(); }, n); b.title = n; b.style.backgroundImage = 'url(' + PIC + (i + 1) + '.webp)'; mats.append(b); });
    foot.append(mats, btn('btn big', VW('tear'), auto));
    o.append(btn('btn ghost hBack', VW('app53'), function(){ shut(); if (back) back(); }), t, say, foot); document.body.append(o); on = {el: o, shut: shut};
    function dress(){ t.dataset.m = mat; mats.querySelectorAll('button').forEach(function(b, i){ b.setAttribute('aria-pressed', i + 1 === mat); }); M.style.backgroundImage = 'url(' + PIC + mat + '.webp)'; S.style.backgroundImage = 'url(' + PIC + (mat === 1 ? 2 : mat) + '.webp)'; S.classList.toggle('lite', mat === 1); }
    // 크기와 찢어진 자리. 두 조각의 가장자리는 같은 점을 써서 붙어 있을 때 틈이 없다
    function size(){
      up = innerWidth < 700 && innerHeight > innerWidth; o.classList.toggle('up', up);
      if (up) { W = Math.min(330, innerWidth - 44); H = Math.min(W * 1.62, innerHeight - 270); seam = Math.round(H * .77); } else { W = Math.min(860, innerWidth - 80, (innerHeight - 250) * 2.4); H = W / 2.4; seam = Math.round(W * .76); }
      t.style.width = W + 'px'; t.style.height = H + 'px'; var L = up ? W : H, n = Math.round(L / 9); if (pts.length !== n + 1) { pts = []; for (var i = 0; i <= n; i++) pts.push(i % 2 ? 1 + Math.random() * 2.2 : 3.6 + Math.random() * 2.6); }
      var a = [], b = [], at = function(i){ return (i / n * L).toFixed(1) + 'px'; };
      pts.forEach(function(d, i){ if (up) { a.push(at(i) + ' ' + (seam - 4 + d).toFixed(1) + 'px'); b.push(at(i) + ' ' + d.toFixed(1) + 'px'); } else { a.push((seam - 4 + d).toFixed(1) + 'px ' + at(i)); b.push(d.toFixed(1) + 'px ' + at(i)); } });
      [M, S].forEach(function(x){ x.style.backgroundSize = W + 'px ' + H + 'px'; });
      if (up) { M.style.cssText += ';width:' + W + 'px;height:' + (seam + 4) + 'px'; S.style.cssText += ';left:0;top:' + (seam - 4) + 'px;width:' + W + 'px;height:' + (H - seam + 4) + 'px;background-position:0 ' + (4 - seam) + 'px'; M.style.clipPath = 'polygon(0 0,' + W + 'px 0,' + a.slice().reverse().join(',') + ')'; S.style.clipPath = 'polygon(' + b.join(',') + ',' + W + 'px 100%,0 100%)'; P.style.cssText = 'left:0;top:' + (seam - 3) + 'px;width:100%;height:4px'; }
      else { M.style.cssText += ';width:' + (seam + 4) + 'px;height:' + H + 'px'; S.style.cssText += ';top:0;left:' + (seam - 4) + 'px;height:' + H + 'px;width:' + (W - seam + 4) + 'px;background-position:' + (4 - seam) + 'px 0'; M.style.clipPath = 'polygon(0 0,' + a.join(',') + ',0 100%)'; S.style.clipPath = 'polygon(' + b.join(',') + ',100% 100%,100% 0)'; P.style.cssText = 'top:0;left:' + (seam - 3) + 'px;height:100%;width:4px'; }
      pose();
    }
    // 끊는 만큼 벌어진다. 반대쪽 끝은 아직 붙어 있다. 되돌아가지 않는다(종이니까)
    function pose(fx, fy, r){ hand.style.cssText = up ? 'left:' + (W / 2 - 10) + 'px;top:' + (seam + (H - seam) * .3) + 'px' : 'left:' + (seam + (W - seam) * .62) + 'px;top:' + H * .66 + 'px'; S.style.transformOrigin = up ? '0 0' : '0 100%'; S.style.transform = r == null ? 'rotate(' + (p * p * (up ? 9 : 13)).toFixed(2) + 'deg)' : 'translate(' + fx + 'px,' + fy + 'px) rotate(' + r + 'deg)'; P.style.opacity = 1 - p; P.style.clipPath = up ? 'inset(0 ' + p * 100 + '% 0 0)' : 'inset(' + p * 100 + '% 0 0 0)'; }
    var last = 0; function to(v){ v = Math.min(1, Math.max(p, v)); if (Math.floor(v * 26) > Math.floor(last * 26)) { rip(.1 + v * .1); try { navigator.vibrate && navigator.vibrate(6); } catch (e) {} } p = last = v; pose(); if (p >= 1) off(); }
    var dr = null; S.onpointerdown = function(e){ if (busy || e.button) return; unhint(); dr = {x: e.clientX, y: e.clientY, p: p, far: 0}; S.setPointerCapture(e.pointerId); t.classList.add('grab'); };
    S.onpointermove = function(e){ if (!dr || busy) return; var d = Math.hypot(e.clientX - dr.x, e.clientY - dr.y); dr.far = Math.max(dr.far, d); if (d > 5) to(dr.p + (d - 5) / (up ? 130 : 170)); };
    S.onpointerup = S.onpointercancel = function(e){ if (!dr) return; var tap = dr.far < 6 && e.type === 'pointerup'; dr = null; t.classList.remove('grab'); if (tap) auto(); };
    S.onkeydown = function(e){ if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); auto(); } };
    function auto(){ if (busy || p >= 1) return; unhint(); if (RM) { to(1); return; } var a = performance.now(), b = p; (function f(n){ if (!on || p >= 1) return; to(b + (1 - b) * Math.pow(Math.max(0, Math.min(1, (n - a) / 460)), 1.5)); if (p < 1) requestAnimationFrame(f); })(a); }
    // 다 끊겼다: 반쪽은 지갑으로, 남은 표는 어두워지고 공연장이 열린다
    function off(){
      if (busy) return; busy = true; rip(.26); note(s.key, mat); o.classList.add('done'); var g = document.querySelector('.walGo'), r = S.getBoundingClientRect(), q = g && !g.hidden ? g.getBoundingClientRect() : {left: innerWidth - 90, top: 20, width: 70, height: 40}, x = q.left + q.width / 2 - r.left - r.width / 2, y = q.top + q.height / 2 - r.top - r.height / 2, rot = up ? 9 : 13;
      var fin = function(){ if (g) { g.classList.add('got'); setTimeout(function(){ g.classList.remove('got'); }, 700); } if (on && on.el === o) { on = null; o.remove(); } done(); }; if (RM || !S.animate) { fin(); return; }
      S.style.transformOrigin = '50% 50%'; S.animate([{transform: 'rotate(' + rot + 'deg)', opacity: 1}, {transform: 'translate(' + (up ? 0 : 46) + 'px,' + (up ? 46 : 10) + 'px) rotate(' + (rot + 5) + 'deg)', opacity: 1, offset: .32}, {transform: 'translate(' + x + 'px,' + y + 'px) rotate(-8deg) scale(.14)', opacity: .85}], {duration: 760, easing: 'cubic-bezier(.45,.05,.25,1)', fill: 'forwards'}); setTimeout(fin, 740);
    }
    // 기울이면 빛이 흐른다
    o.addEventListener('pointermove', function(e){ if (RM || dr || busy || e.pointerType === 'touch') return; var x = e.clientX / innerWidth - .5, y = e.clientY / innerHeight - .5; t.style.transform = 'rotateX(' + (-y * 9).toFixed(2) + 'deg) rotateY(' + (x * 11).toFixed(2) + 'deg)'; o.style.setProperty('--gx', (50 + x * 90).toFixed(1) + '%'); });
    function shut(){ if (on && on.el === o) on = null; removeEventListener('resize', size); o.remove(); }
    addEventListener('resize', size); dress(); size(); requestAnimationFrame(function(){ o.classList.add('in'); }); S.focus({preventScroll: true}); hint9();
  }

  // ── 티켓 지갑 ──
  function paintGo(){ var h9 = document.getElementById('tkHelp'); if (h9) h9.hidden = !!Object.keys(stubs()).length; var g = document.querySelector('.walGo'); if (g && api) { var n = list().length; g.hidden = !n || document.body.dataset.room === 'sport'; g.textContent = VW('ticket11', {n: n}); } }
  // 끊은 티켓 + 전에 순간을 남긴 공연
  function list(){ var s = stubs(); return api.shows().filter(function(x){ return !x.sport && (s[x.key] || api.moments(x).length); }).map(function(x){ return {show: x, stub: s[x.key] || null, ms: api.moments(x)}; }).sort(function(a, b){ return ((b.stub || {}).last || 0) - ((a.stub || {}).last || 0); }); }
  var when = function(n){ var d = new Date(n); return VW('ticket12', {v: d.getMonth() + 1, v2: d.getDate()}); }, mmss = function(n){ n = Math.max(0, Math.floor(n || 0)); return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0'); };
  function closeWallet(){ if (wal) { wal.remove(); wal = null; } }
  
  function ticketPic(x){ var s = x.show, m = (x.stub || {}).m || 1, im = new Image(); return Promise.all([new Promise(function(ok){ im.onload = im.onerror = ok; im.src = PIC + m + '.webp'; }), document.fonts ? document.fonts.load('800 60px "Pretendard Variable"', s.who + s.song).catch(function(){}) : 0]).then(function(){
    var cv = document.createElement('canvas'), g = cv.getContext('2d'), W = cv.width = 1400, H = cv.height = 620, F = '"Pretendard Variable",Pretendard,sans-serif', P = 40, X = W - 380, dark = m === 1, ink = dark ? '#faf9f3' : '#17171b';
    g.fillStyle = '#0c0a14'; g.fillRect(0, 0, W, H); g.save(); g.beginPath(); g.moveTo(P, P); g.lineTo(W - P, P); for (var y = P; y < H - P; y += 20) g.lineTo(W - P - (y / 20 % 2 ? 9 : 0), y); g.lineTo(W - P, H - P); g.lineTo(P, H - P); g.closePath(); g.clip(); g.fillStyle = dark ? '#17171d' : '#efe9ff'; g.fillRect(0, 0, W, H); if (im.naturalWidth) { var k = Math.max(W / im.naturalWidth, H / im.naturalHeight); g.drawImage(im, 0, 0, im.naturalWidth * k, im.naturalHeight * k); }
    g.strokeStyle = dark ? '#ffffff55' : '#17171b55'; g.lineWidth = 4; g.setLineDash([4, 14]); g.lineCap = 'round'; g.beginPath(); g.moveTo(X, P + 16); g.lineTo(X, H - P - 16); g.stroke(); g.setLineDash([]); g.restore();
    var letter = function(t, x9, y9, z, w, a, mx){ g.font = w + ' ' + z + 'px ' + F; while (mx && g.measureText(t).width > mx && z > 20) { z -= 2; g.font = w + ' ' + z + 'px ' + F; } g.textAlign = a || 'left'; g.fillStyle = ink; g.fillText(t, x9, y9); };
    letter(VW('ticket13'), P + 56, P + 84, 32, 700); letter(s.who, P + 54, P + 262, 130, 850, 'left', X - P - 110); letter(s.song, P + 58, P + 340, 58, 640, 'left', X - P - 110); letter(s.where + ' · ' + s.day, P + 58, H - P - 62, 34, 640);
    var c9 = (X + W - P) / 2, mx9 = W - P - X - 50; letter(VW('app195'), c9, P + 180, 78, 850, 'center'); if (x.stub) { letter(VW('ticket14', {when: when(x.stub.at)}), c9, P + 262, 32, 680, 'center', mx9); letter(VW('ticket15', {n: x.stub.n}), c9, P + 312, 32, 680, 'center', mx9); } letter(VW('record4'), c9, H - P - 62, 34, 760, 'center'); return cv; }); }
  function wallet(){
    closeWallet(); var w = wal = el('div', 'tkWal'), h = el('header'), g = el('div', 'wList'), l = list(); w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-label', VW('wallet'));
    h.append(el('h2', '', VW('wallet')), btn('btn ghost', VW('ticket16'), closeWallet)); w.append(h, g);
    l.forEach(function(x){
      var c = el('section', 'wOne'), s = x.show, m = (x.stub || {}).m || 1, b = btn('wStub', '', function(){ closeWallet(); api.enter(s.i); }, VW('ticket17', {who: s.who, song: s.song})); b.style.backgroundImage = 'url(' + PIC + (m === 1 ? 2 : m) + '.webp)';
      b.append(el('small', '', s.where + ' · ' + s.day), el('b', '', s.who), el('span', '', s.song), el('small', 'wGo', VW('ticket18'))); var r = el('div', 'wMs');
      r.append(el('p', '', (x.stub ? VW('ticket20', {when: when(x.stub.at), v: x.stub.n > 1 ? VW('ticket19', {n: x.stub.n}) : ''}) : VW('ticket21')) + (x.ms.length ? VW('ticket22', {length: x.ms.length}) : '')));
      if (x.ms.length) { var k = el('div', 'wPics'); x.ms.slice(0, 12).forEach(function(q){ var a = el('a'), i = el('img'); a.href = location.pathname + '?v=' + q.id + '&t=' + q.start; i.alt = ''; i.src = 'https://i.ytimg.com/vi/' + q.id + '/mqdefault.jpg'; a.append(i, el('b', '', q.seat || ''), el('small', '', mmss(q.start) + (q.line || q.memo ? ' · ' + (q.line || q.memo) : ''))); k.append(a); }); r.append(k); }
      else r.append(el('p', 'wNo', VW('ticket23')));
      var sv = btn('btn wSave', VW('ticket24'), function(){ var me9 = this; ticketPic(x).then(function(cv){ return window.VIPRecord.save(cv, (VW('ticket25', {who: s.who, song: s.song})).replace(/[^0-9A-Za-z가-힣_ -]/g, '') + '.png'); }).then(function(q){ me9.textContent = q === 'saved' ? VW('ticket26') : VW('ticket27'); setTimeout(function(){ me9.textContent = VW('ticket24'); }, 1800); }); }), left = el('div', 'wLeft'); left.append(b, sv); c.append(left, r); g.append(c);
    });
    document.body.append(w); h.lastChild.focus({preventScroll: true});
  }
  addEventListener('keydown', function(e){ if (e.key !== 'Escape' || (!on && !wal)) return; e.stopImmediatePropagation(); e.preventDefault(); if (wal) closeWallet(); else on.shut(); }, true);
  addEventListener('popstate', function(){ if (on) on.shut(); closeWallet(); });
  return {bind: function(a){ api = a; var g = btn('walGo', '', wallet); document.getElementById('tickets').append(g); paintGo(); }, hold: hold, has: has, note: note, paint: paintGo, wallet: wallet, get on(){ return !!on; }};
})();
