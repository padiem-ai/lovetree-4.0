

//   처음 가는 공연만 찢는다. 한 번 다녀온 공연은 누르면 바로 들어간다.
window.VTicket = (function(){
  'use strict';
  var RM = matchMedia('(prefers-reduced-motion: reduce)').matches, KEY = 'vip1633.stubs', MAT = 'vip1633.ticketMat', PIC = 'ticket', NAMES = [VW('ticket1'), VW('ticket2'), VW('ticket3'), VW('ticket4')], api = null, on = null, wal = null;
  function read(k, d){ try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function write(k, v){ if (window.VipMember && VipMember.gone) return; try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} if (k === KEY && window.VipKeep) VipKeep.soon(true); }
  function el(t, c, x){ var n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; }
  function btn(c, x, f, say){ var b = el('button', c, x); b.type = 'button'; b.onclick = f; if (say) b.setAttribute('aria-label', say); return b; }
  var stubs = function(){ var v = read(KEY, {}); return v && typeof v === 'object' ? v : {}; }, has = function(k){ return !!stubs()[k]; };
  // 연습이 켜져 있으면 처음 끊은 공연 하나를 연습할 공연으로 정한다. 티켓은 그대로 남긴다
  function note(k, m){
    if (dry && !dry.show) dry.show = k;
    var s = stubs(), x = s[k] || {at: Date.now(), n: 0, m: m || 1}; x.n++; x.last = Date.now(); s[k] = x; write(KEY, s); paintGo();
  }
  // 종이 찢는 소리: 파일 없이 만든다. 결이 뜯기는 소리에 마지막에 툭. 손을 대는 순간 미리 깨워 두어 첫 표부터 난다
  var ac = null, sum9 = null; function wake(){ try { if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); sum9 = VTicketSum(ac); } if (ac.state === 'suspended') ac.resume(); } catch (e) {} return ac; }
  function VTicketSum(c){ var k = c.createDynamicsCompressor(); k.threshold.value = -10; k.ratio.value = 4; k.connect(c.destination); return k; }
  ['pointerdown', 'pointerup', 'keydown'].forEach(function(k){ addEventListener(k, wake, {capture: true, passive: true}); });
  // 뜯기는 결: len초 동안, 처음 세기 a → 끝 세기 b
  function grain(c, out, at, len, a, b){ var R = c.sampleRate, n = Math.floor(R * len), buf = c.createBuffer(1, n, R), d = buf.getChannelData(0), g = 1, to = 1, left = 0, i, t;
    for (i = 0; i < n; i++) { if (left-- <= 0) { left = R * (.0012 + Math.random() * .005); to = Math.random() > .3 ? .35 + Math.random() * .65 : .05; } g += (to - g) * .03; t = i / n; d[i] = (Math.random() * 2 - 1) * g * (a + (b - a) * t) * Math.min(1, t * 24, (1 - t) * 16); }
    var s = c.createBufferSource(), h = c.createBiquadFilter(), p = c.createBiquadFilter(); s.buffer = buf; h.type = 'highpass'; h.frequency.value = 750; p.type = 'peaking'; p.Q.value = .8; p.gain.value = 9; p.frequency.setValueAtTime(2100, at); p.frequency.linearRampToValueAtTime(2100 + 1500 * Math.min(1, len * 2.5), at + len); s.connect(h); h.connect(p); p.connect(out); s.start(at); }
  function snap(c, out, at, v){ grain(c, out, at, .07, v * 1.5, v * .2); var o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(230, at); o.frequency.exponentialRampToValueAtTime(90, at + .08); g.gain.setValueAtTime(v * .8, at); g.gain.exponentialRampToValueAtTime(.0001, at + .1); o.connect(g); g.connect(out); o.start(at); o.stop(at + .12); }
  function rip(v, end){ var c = wake(); if (!c) return; try { grain(c, sum9, c.currentTime + .005, .09, v * .68, v * .54); if (end) snap(c, sum9, c.currentTime + .03, .34); } catch (e) {} }
  // 목록에서 바로 들어갈 때도 표가 찌익 찢긴다
  function whole(c, out, at){ grain(c, out, at, .4, .13, .29); snap(c, out, at + .39, .28); }
  window.RIP9 = function(){ var c = wake(); if (!c) return; try { whole(c, sum9, c.currentTime + .01); navigator.vibrate && navigator.vibrate([6, 24, 6, 24, 14]); } catch (e) {} };

  // ── 손에 든 티켓 ──
  function hold(s, done, back){
    if (on) return; closeWallet();
    var stay, o = el('div', 'tkHold'), t = el('div', 'hT'), M = el('div', 'hM'), S = el('div', 'hS'), P = el('i', 'hP'), mat = Math.min(4, Math.max(1, +read(MAT, 1) || 1)), up = innerWidth < 700 && innerHeight > innerWidth, W, H, seam, pts = [], p = 0, busy = false;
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
    o.append(btn('btn ghost hBack', VW('app53'), function(){ shut(); if (back) back(); }), t, say, foot); document.body.append(o); on = {el: o, shut: shut}; stay = VStay(o, function(){ return o.isConnected; });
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
    var last = 0; function to(v){ v = Math.min(1, Math.max(p, v)); if (Math.floor(v * 26) > Math.floor(last * 26)) { rip(.3 + v * .3); try { navigator.vibrate && navigator.vibrate(6); } catch (e) {} } p = last = v; pose(); if (p >= 1) off(); }
    var dr = null; S.onpointerdown = function(e){ if (busy || e.button) return; unhint(); dr = {x: e.clientX, y: e.clientY, p: p, far: 0}; S.setPointerCapture(e.pointerId); t.classList.add('grab'); };
    S.onpointermove = function(e){ if (!dr || busy) return; var d = Math.hypot(e.clientX - dr.x, e.clientY - dr.y); dr.far = Math.max(dr.far, d); if (d > 5) to(dr.p + (d - 5) / (up ? 130 : 170)); };
    S.onpointerup = S.onpointercancel = function(e){ if (!dr) return; var tap = dr.far < 6 && e.type === 'pointerup'; dr = null; t.classList.remove('grab'); if (tap) auto(); };
    S.onkeydown = function(e){ if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); auto(); } };
    function auto(){ if (busy || p >= 1) return; unhint(); if (RM) { to(1); return; } var a = performance.now(), b = p; (function f(n){ if (!on || p >= 1) return; to(b + (1 - b) * Math.pow(Math.max(0, Math.min(1, (n - a) / 460)), 1.5)); if (p < 1) requestAnimationFrame(f); })(a); }
    // 다 끊겼다: 반쪽은 지갑으로, 남은 표는 어두워지고 공연장이 열린다
    function off(){
      if (busy) return; busy = true; rip(.6, true); note(s.key, mat); o.classList.add('done'); var g = document.querySelector('.walGo'), r = S.getBoundingClientRect(), q = g && !g.hidden ? g.getBoundingClientRect() : {left: innerWidth - 90, top: 20, width: 70, height: 40}, x = q.left + q.width / 2 - r.left - r.width / 2, y = q.top + q.height / 2 - r.top - r.height / 2, rot = up ? 9 : 13;
      var fin = function(){ if (g) { g.classList.add('got'); setTimeout(function(){ g.classList.remove('got'); }, 700); } if (on && on.el === o) { on = null; o.remove(); stay(); } done(); }; if (RM || !S.animate) { fin(); return; }
      S.style.transformOrigin = '50% 50%'; S.animate([{transform: 'rotate(' + rot + 'deg)', opacity: 1}, {transform: 'translate(' + (up ? 0 : 46) + 'px,' + (up ? 46 : 10) + 'px) rotate(' + (rot + 5) + 'deg)', opacity: 1, offset: .32}, {transform: 'translate(' + x + 'px,' + y + 'px) rotate(-8deg) scale(.14)', opacity: .85}], {duration: 760, easing: 'cubic-bezier(.45,.05,.25,1)', fill: 'forwards'}); setTimeout(fin, 740);
    }
    // 기울이면 빛이 흐른다
    o.addEventListener('pointermove', function(e){ if (RM || dr || busy || e.pointerType === 'touch') return; var x = e.clientX / innerWidth - .5, y = e.clientY / innerHeight - .5; t.style.transform = 'rotateX(' + (-y * 9).toFixed(2) + 'deg) rotateY(' + (x * 11).toFixed(2) + 'deg)'; o.style.setProperty('--gx', (50 + x * 90).toFixed(1) + '%'); });
    function shut(){ if (on && on.el === o) on = null; removeEventListener('resize', size); o.remove(); stay(true); }
    addEventListener('resize', size); dress(); size(); requestAnimationFrame(function(){ o.classList.add('in'); }); S.focus({preventScroll: true}); hint9();
  }

  // ── 티켓북 ──
  function paintGo(){ var h9 = document.getElementById('tkHelp'); if (h9) h9.hidden = !!Object.keys(stubs()).length; var g = document.querySelector('.walGo'); if (g && api) { var n = list().length; g.hidden = !n || document.body.dataset.room === 'sport'; g.textContent = VW('ticket11', {n: n}); } }
  // 끊은 티켓 + 전에 순간을 남긴 공연
  function list(){ var s = stubs(); return api.shows().filter(function(x){ return !x.sport && (s[x.key] || api.moments(x).length); }).map(function(x){ return {show: x, stub: s[x.key] || null, ms: api.moments(x)}; }).sort(function(a, b){ return ((b.stub || {}).last || 0) - ((a.stub || {}).last || 0); }); }
  var when = function(n){ var d = new Date(n); return VW('ticket12', {v: d.getMonth() + 1, v2: d.getDate()}); }, mmss = function(n){ n = Math.max(0, Math.floor(n || 0)); return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0'); };
  function closeWallet(){ if (wal) { if (wal.contains(document.activeElement)) document.activeElement.blur(); wal.remove(); wal = null; } }
  
  // 맨 윗줄은 표마다 다르다: 내가 담은 순간이 가장 많은 자리. 한 줄이 있으면 표가 그만큼 길어진다
  function seatOf(x){ var n = {}; x.ms.forEach(function(q){ if (q.seat) n[q.seat] = (n[q.seat] || 0) + 1; }); return Object.keys(n).sort(function(a, b){ return n[b] - n[a]; })[0] || ''; }
  // 내 속마음: 이 기기의 메모 칸에 적고, 회원이면 나만 보는 것도 계정에 맞춘다(keep11.js). 나가거나 회원이 바뀌면 함께 비워진다(member.js)
  //   T 는 연습 자료다. 없으면 저장소(bridge.js)에서 읽는다
  function sayOf(s, T){ return (T || window.러브트리).메모읽기('say|' + s.key); }
  // 따라 하기(learn/lessons.js)의 연습: 메모리에만 있는 속마음. 저장소와 같은 이름으로 읽고 써서 같은 칸을 그대로 쓴다.
  //   칸은 만들 때 받은 자료를 끝까지 쥔다. 연습이 끝난 뒤에 늦게 도는 저장도 그 연습 자료로만 간다.
  //   한 번 켜면 끌 때까지 같은 자료와 같은 공연이다. 끄고 다시 켜면 새 자료다. 켤 때와 끌 때 열린 창을 닫아, 보통 칸과 연습 칸이 서로의 시간에 남지 않게 한다
  var dry = null;
  //   word: 연습 티켓의 [공유 · 저장 · 복사]를 눌렀을 때 대신 보일 말. 안내의 글이라 안내가 준다
  function rehearse(on, word){
    if (on && dry) return;
    [].forEach.call(document.querySelectorAll('#says9 .syX, .tkSh .syX'), function(b){ b.click(); });
    closeWallet();
    dry = on ? practice(word) : null;
  }
  function practice(word){
    var kept = {};
    return {
      word: word || '',
      show: '',
      asked: {},
      메모읽기: function(k){ return kept[k] || ''; },
      메모쓰기: function(k, text){ kept[k] = text; }
    };
  }
  function dryOf(s){ return dry && dry.show === s.key ? dry : null; }
  function ticketPic(x, say){ var s = x.show, m = (x.stub || {}).m || 1, im = new Image(); return Promise.all([new Promise(function(ok){ im.onload = im.onerror = ok; im.src = PIC + m + '.webp'; }), document.fonts ? document.fonts.load('800 60px "Pretendard Variable"', s.who + s.song).catch(function(){}) : 0]).then(function(){
    var cv = document.createElement('canvas'), g = cv.getContext('2d'), W = cv.width = 1400, F = '"Pretendard Variable",Pretendard,sans-serif', P = 40, ln = [], H;
    say = String(say || '').replace(/\s+/g, ' ').trim(); if (say) { g.font = '640 40px ' + F; var cur9 = ''; Array.from('“' + say + '”').forEach(function(ch){ if (g.measureText(cur9 + ch).width > W - 380 - 40 - 110) { var sp = cur9.lastIndexOf(' '), keep9 = sp > 8 ? sp : cur9.length; ln.push(cur9.slice(0, keep9)); cur9 = cur9.slice(keep9).trimStart(); } cur9 += ch; }); ln.push(cur9); } H = cv.height = 620 + (ln.length ? ln.length * 56 + 20 : 0); var X = W - 380, dark = m === 1, ink = dark ? '#faf9f3' : '#17171b';
    g.fillStyle = '#0c0a14'; g.fillRect(0, 0, W, H); g.save(); g.beginPath(); g.moveTo(P, P); g.lineTo(W - P, P); for (var y = P; y < H - P; y += 20) g.lineTo(W - P - (y / 20 % 2 ? 9 : 0), y); g.lineTo(W - P, H - P); g.lineTo(P, H - P); g.closePath(); g.clip(); g.fillStyle = dark ? '#17171d' : '#efe9ff'; g.fillRect(0, 0, W, H); if (im.naturalWidth) { var k = Math.max(W / im.naturalWidth, H / im.naturalHeight); g.drawImage(im, 0, 0, im.naturalWidth * k, im.naturalHeight * k); }
    g.strokeStyle = dark ? '#ffffff55' : '#17171b55'; g.lineWidth = 4; g.setLineDash([4, 14]); g.lineCap = 'round'; g.beginPath(); g.moveTo(X, P + 16); g.lineTo(X, H - P - 16); g.stroke(); g.setLineDash([]); g.restore();
    var letter = function(t, x9, y9, z, w, a, mx){ g.font = w + ' ' + z + 'px ' + F; while (mx && g.measureText(t).width > mx && z > 20) { z -= 2; g.font = w + ' ' + z + 'px ' + F; } g.textAlign = a || 'left'; g.fillStyle = ink; g.fillText(t, x9, y9); };
    var st9 = seatOf(x); letter(st9 ? /자리$|석$/.test(st9) ? VW('book1', {seat: st9}) : VW('book2', {seat: st9}) : VW('book3'), P + 56, P + 84, 32, 700); letter(s.who, P + 54, P + 262, 130, 850, 'left', X - P - 110); letter(s.song, P + 58, P + 340, 58, 640, 'left', X - P - 110); ln.forEach(function(q, i){ letter(q, P + 58, P + 424 + i * 56, 40, 640); }); letter(s.where + ' · ' + s.day, P + 58, H - P - 62, 34, 640);
    var c9 = (X + W - P) / 2, mx9 = W - P - X - 50; letter(VW('app195'), c9, P + 180, 78, 850, 'center'); if (x.stub) { letter(VW('ticket14', {when: when(x.stub.at)}), c9, P + 262, 32, 680, 'center', mx9); letter(VW('ticket15', {n: x.stub.n}), c9, P + 312, 32, 680, 'center', mx9); } letter(VW('record4'), c9, H - P - 62, 34, 760, 'center'); return cv; }); }
  // 티켓 한 장 저장 · 공유. 나가는 그림을 먼저 보여 주고, 속마음은 넣고 뺄 수 있다
  function sheet(x, T){ var s = x.show, say = sayOf(s, T), on9 = !!say, w = el('div', 'tkSh'), c = el('div', 'tkShC'), pic = el('img'), sw = el('button', 'tkSw'), st = el('p', 'tkSt'), nm = VW('ticket25', {who: s.who, song: s.song}).replace(/[^0-9A-Za-z가-힣_ -]/g, '') + '.png', cv = null, from = document.activeElement;
    var shut = function(){ w.remove(); removeEventListener('keydown', esc, true); if (from && from.focus) from.focus({preventScroll: true}); }, esc = function(e){ if (e.key === 'Escape') { e.stopImmediatePropagation(); shut(); } }, draw = function(){ ticketPic(x, on9 ? say : '').then(function(v){ cv = v; pic.src = v.toDataURL('image/jpeg', .9); }); sw.setAttribute('aria-pressed', on9); sw.textContent = (on9 ? '✓ ' : '') + (on9 ? VW('book4') : VW('book5')); };
    w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-label', VW('near41')); w.onclick = function(e){ if (e.target === w) shut(); }; addEventListener('keydown', esc, true); pic.alt = VW('book6', {who: s.who, song: s.song}); sw.type = 'button'; sw.hidden = !say; sw.onclick = function(){ on9 = !on9; draw(); };
    var tell = function(t){ st.textContent = t; }, a = el('div', 'tkA9'), link = location.origin + '/v51/vip/' + '?v=' + ((s.list && s.list[0] || {}).id || '');
    // 연습 티켓: 단추는 그대로 있지만 눌러도 내보내거나 저장하거나 복사하지 않는다. 연습이라고 말해 줄 뿐이다
    var real = function(f){ return T ? function(){ tell(T.word); } : f; };
    a.append(btn('btn main9', VW('page30'), real(function(){ if (cv) window.VIPRecord.share(cv, nm, s.who + ' ' + s.song + ' ' + link).then(function(q){ tell(q === 'copied' ? VW('near42') : q === 'shared' ? VW('near43') : q === 'saved' ? VW('near44') : ''); }); })), btn('btn', VW('page38'), real(function(){ if (cv) window.VIPRecord.save(cv, nm).then(function(q){ tell(q === 'saved' ? VW('ticket26') : VW('near45')); }); })), btn('btn', VW('near46'), real(function(){ navigator.clipboard.writeText(link).then(function(){ tell(VW('near47')); }, function(){ tell(link); }); })));
    c.append(btn('syX', '✕', shut, VW('ticket16')), el('h2', '', VW('near48')), pic, sw, a, st); if (!say) c.append(el('p', 'tkNo', VW('near49'))); w.append(c); document.body.append(w); draw(); a.firstChild.focus({preventScroll: true}); }
  var ASK9 = [VW('book7'), VW('book8'), VW('book9'), VW('book10'), VW('book11')];
  // 내 속마음 쓰는 칸: 한 줄과 느낌 하나. 처음에는 나만 본다. 적힌 것을 다시 읽어 확인한 뒤에만 저장했다고 말한다.
  //   [나만 보기 | 모두에게 보이기]는 서버가 켜졌을 때만 이 칸 아래 줄(.syRow)에 붙는다(says9.js). done: 모두의 속마음이 바뀌었을 때 부를 것
  var FEEL = [[VW('says14'), '#ff98be'], [VW('says15'), '#ffb454'], [VW('says16'), '#8aceff'], [VW('says17'), '#c3a3ff'], [VW('says18'), '#7fd69a']];
  function feelOf(s, T){ return (T || window.러브트리).메모읽기('feel|' + s.key); }
  //   T 가 있으면 연습 칸(.syTry)이다: 연습 자료에만 적고, 계정에 맞추지 않고, 저장했다고 말하지 않는다
  function sayBox(s, ask, done, T){ var link = null, o = el('div', T ? 'syMe syTry' : 'syMe'), t = el('textarea'), fs = el('div', 'syFs'), row = el('div', 'syRow'), st = el('small', 'sySt'), feel = feelOf(s, T), tm = 0, had = [sayOf(s, T), feel], dirty = function(){ return t.value.trim() !== had[0] || feel !== had[1]; };
    // 고치지 않았으면 적지 않는다: 그사이 다른 기기에서 온 글을 이 칸의 옛 글이나 빈 글로 덮지 않는다
    var save = function(){ clearTimeout(tm); var v = t.value.trim(), B = T || window.러브트리; if (!dirty()) return; had = [v, feel]; B.메모쓰기('say|' + s.key, v); B.메모쓰기('feel|' + s.key, feel); B.메모쓰기('at|' + s.key, v || feel ? String(Date.now()) : ''); if (!T && window.VipKeep) VipKeep.soon(true); st.textContent = T ? '' : sayOf(s) === v && feelOf(s) === feel ? v || feel ? VW('book12') : '' : VW('book13'); if (link) link(v); }, grow = function(){ t.style.height = 'auto'; t.style.height = Math.min(240, t.scrollHeight + 2) + 'px'; }, press = function(){ [].forEach.call(fs.children, function(q){ q.setAttribute('aria-pressed', q.textContent === feel); }); };
    t.rows = 2; t.maxLength = 300; t.value = sayOf(s, T); t.placeholder = ask || VW('says13'); t.setAttribute('aria-label', VW('says10')); st.setAttribute('aria-live', 'polite'); t.oninput = function(){ grow(); clearTimeout(tm); tm = setTimeout(save, 700); }; t.onblur = save; t.onkeydown = function(e){ if (e.key !== 'Escape') e.stopPropagation(); };
    FEEL.forEach(function(f){ var w = f[0], b = btn('', w, function(){ feel = feel === w ? '' : w; press(); save(); }); b.style.setProperty('--c', f[1]); b.setAttribute('aria-pressed', feel === w); fs.append(b); });
    row.append(st); o.append(t, fs, row); if (t.value) requestAnimationFrame(grow);
    var fill = function(){ t.value = sayOf(s, T); feel = feelOf(s, T); had = [t.value, feel]; press(); grow(); };
    addEventListener('vip:says', function come(){ if (!o.isConnected) { removeEventListener('vip:says', come); return; } if (!dirty() && (sayOf(s, T) !== had[0] || feelOf(s, T) !== had[1])) fill(); });
    says().then(function(m){ return m && m.share(s, {row: row, st: st, text: t, save: save, done: done, fill: fill}, T); }).then(function(f){ link = f; }); return o; }
  // 모두의 속마음은 티켓북을 처음 열 때 받는다. 못 받으면 내 것만 보인다
  var said = null; function says(){ return said || (said = Promise.all([import('/v51/vip/says9.js'), new Promise(function(ok, no){ var l = el('link'); l.rel = 'stylesheet'; l.href = '/v51/vip/says9.css'; l.onload = ok; l.onerror = function(){ l.remove(); no(new Error('says9.css')); }; document.head.append(l); })]).then(function(a){ return a[0]; }).catch(function(){ said = null; return null; })); }
  function wallet(){
    closeWallet(); var w = wal = el('div', 'tkWal'), h = el('header'), g = el('div', 'wList'), l = list(); w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-label', VW('wallet'));
    h.append(btn('btn ghost', VW('near7'), closeWallet), el('h2', '', VW('wallet'))); var gd = el('div', 'wGuide'); [['1', VW('near51')], ['2', VW('near52')], ['3', VW('near53')]].forEach(function(q){ var i = el('span', '', q[1]); i.dataset.n = q[0]; gd.append(i); }); w.append(h, gd, g);
    l.forEach(function(x){
      var c = el('section', 'wOne'), s = x.show, m = (x.stub || {}).m || 1, b = btn('wStub', '', function(){ closeWallet(); api.enter(s.i); }, VW('ticket17', {who: s.who, song: s.song})); b.style.backgroundImage = 'url(' + PIC + (m === 1 ? 2 : m) + '.webp)';
      b.append(el('small', '', s.where + ' · ' + s.day), el('b', '', s.who), el('span', '', s.song), el('small', 'wGo', VW('ticket18'))); var r = el('div', 'wMs');
      r.append(el('p', '', x.stub ? VW('ticket20', {when: when(x.stub.at), v: x.stub.n > 1 ? VW('ticket19', {n: x.stub.n}) : ''}) : VW('ticket21')));
      if (x.ms.length) { r.append(el('p', 'wCap', VW('near54'))); var k = el('div', 'wPics'); x.ms.slice(0, 12).forEach(function(q){ var a = el('a'), i = el('img'); a.href = location.pathname + '?v=' + q.id + '&t=' + q.start; i.alt = ''; i.src = 'https://i.ytimg.com/vi/' + q.id + '/mqdefault.jpg'; a.append(i, el('b', '', q.seat ? q.seat.replace(/ ?앞자리$/, '') + ' ' + mmss(q.start) : mmss(q.start)), el('small', '', q.line || q.memo || '')); k.append(a); }); r.append(k); }
      // 안내는 연습하는 공연의 줄(.wTry) 안에서만 짚는다
      var T = dryOf(s);
      if (T) c.classList.add('wTry');
      var ask = ASK9[l.indexOf(x) % ASK9.length], q9 = el('div', 'wSay'), li = null, few = function(){ says().then(function(m){ return m && w.isConnected && m.few(s, function(){ m.open(s, function(paint){ return sayBox(s, ask, paint, T); }, function(){ var b = sayBox(s, ask, few, T); own.replaceWith(b); own = b; few(); }, T); }, q9, T); }).then(function(n){ if (!n) return; var held = li && li.contains(document.activeElement); if (li) li.replaceWith(n); else q9.append(n); li = n; if (held && n.lastChild) n.lastChild.focus({preventScroll: true}); }); }, own = sayBox(s, ask, few, T); q9.append(el('b', '', VW('book14')), own); r.append(q9); few();
      var sv = btn('btn wSave', VW('near48'), function(){ sheet(x, T); }), left = el('div', 'wLeft'); left.append(b, sv); c.append(left, r); g.append(c);
    });
    document.body.append(w); h.firstChild.focus({preventScroll: true});
  }
  addEventListener('keydown', function(e){ if (e.key !== 'Escape' || (!on && !wal) || document.querySelector('.tkSh,#says9')) return; e.stopImmediatePropagation(); e.preventDefault(); if (wal) closeWallet(); else on.shut(); }, true);
  addEventListener('popstate', function(){ if (on) on.shut(); closeWallet(); });
  // 공연장과 공연이 끝난 화면의 [속마음]: 같은 창 하나. 못 받으면 못 열었다고 알린다
  var opening = false; function say(s){ if (opening) return; opening = true; var at = document.body.dataset.scr; says().then(function(m){ opening = false; if (document.body.dataset.scr !== at) return; if (!m) { window.vip.tell(VW('says19')); return; } var T = dryOf(s);
    m.open(s, function(paint){ return sayBox(s, '', paint, T); }, paintGo, T); }); }
  return {bind: function(a){ api = a; var g = btn('walGo', '', wallet); document.getElementById('tickets').append(g); paintGo(); }, hold: hold, has: has, note: note, paint: paintGo, wallet: wallet, say: say, rehearse: rehearse, get on(){ return !!on; }};
})();
