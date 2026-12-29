// 자리의 도구를 세 갈래로 묶고(어떻게 볼까 · 더 해 보기 · 도움), 제목 옆에서 묻고, 보면서 다른 공연을 찾는다.
(function(){
  'use strict';
  var Q = new URLSearchParams(location.search); if (Q.get('tour') || document.documentElement.classList.contains('tour')) return;
  var $ = function(i){ return document.getElementById(i); }, el = function(t, c, x){ var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; if (t === 'button') e.type = 'button'; return e; };
  var tools = $('tools'), seat = $('seat'), L = window.VIPL9; if (!tools || !L) return;
  // ── 보는 방법 넷 ──
  var WAY = [['tHand', VW('near10'), VW('near62')], ['auto9', VW('near63'), VW('near64')], ['tOrd', VW('near16'), VW('near65')], ['tSplit', VW('near66'), VW('near67')]];
  var MORE = ['tWho', 'tSpot', 'tPick', 'tMap', 'stick', 'dance9', 'invite9', 'share'], done = false;
  function group(name, cls){ var s = el('section', 'wg9 ' + cls), h = el('b', '', name), b = el('div', ''); s.append(h, b); s.body = b; return s; }
  var gA = group(VW('appn42'), 'wayA'), gB = group(VW('near68'), 'wayB'), gC = group(VW('near69'), 'wayC');
  function hand(){ var a = $('auto9'), t = $('tHand'); if (t) t.setAttribute('aria-pressed', String(!a || a.getAttribute('aria-pressed') !== 'true')); }
  function arrange(){
    if (!done) { done = true; var h = el('button', 'tool'); h.id = 'tHand'; h.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11V5.500a1.500 1.500 0 0 1 3 0V11l5 1.200a2 2 0 0 1 1.500 2.300L17.700 20H10l-4-5a1.500 1.500 0 0 1 2.300-1.900L9 14"/></svg><span></span>'; h.onclick = function(){ var a = $('auto9'); if (a && a.getAttribute('aria-pressed') === 'true') a.click(); else $('more').click(); hand(); }; gA.body.append(h); tools.append(gA, gB, gC); }
    WAY.forEach(function(w){ var b = $(w[0]); if (!b) return; if (b.parentNode !== gA.body) gA.body.append(b); var s = b.querySelector('span'); if (s && b.dataset.w9 !== w[1]) { b.dataset.w9 = w[1]; s.textContent = w[1]; b.title = w[2]; b.setAttribute('aria-label', w[1] + '. ' + w[2]); } });
    MORE.forEach(function(i){ var b = $(i); if (b && b.parentNode !== gB.body) gB.body.append(b); });
    [].slice.call(tools.children).forEach(function(b){ if (!b.classList.contains('wg9')) gC.body.append(b); });
    [gA, gB, gC].forEach(function(g){ g.hidden = ![].some.call(g.body.children, function(b){ return b.id !== 'tHand' && !b.hidden && getComputedStyle(b).display !== 'none'; }); }); hand();
  }
  var a9 = $('auto9'); if (a9) new MutationObserver(hand).observe(a9, {attributes: true, attributeFilter: ['aria-pressed']});
  new MutationObserver(function(){ if (seat.dataset.open) { arrange(); shut(); } }).observe(seat, {attributes: true, attributeFilter: ['data-open']}); setTimeout(arrange, 1200);

  // ── 누구야? 제목을 누르면 바로 ──
  var ttl = seat.querySelector('.bar .ttl'); if (ttl) { ttl.classList.add('who9'); ttl.setAttribute('role', 'button'); ttl.tabIndex = 0; ttl.title = VW('near70'); var ask = function(){ var w = $('tWho'), v = window.VIP9 && VIP9(); if (!w || !v || v.blind) return;      /* 이름을 가린 놀이에서는 누구인지 묻는 길이 없다 */  shut(); if (seat.dataset.open === 'who') window.VIP9.open(''); else w.click(); }; ttl.addEventListener('click', ask); ttl.addEventListener('keydown', function(e){ if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ask(); } }); }

  // 단추의 말은 장면마다 다르다. 경기와 하루는 data.json 의 물음, 공연은 지금 보는 사람의 이름으로
  if (ttl) { var nb = ttl.querySelector('b'), ga9 = function(n, a, b){ var c = n.charCodeAt(n.length - 1) - 44032; return n + (c >= 0 && c < 11172 && c % 28 ? a : b); }, ask9 = function(){ var w = window.VIP9 && VIP9(); if (!w || !nb) return; ttl.tabIndex = w.blind ? -1 : 0; if (w.blind) { delete nb.dataset.q; delete ttl.dataset.q; return; } var n = w.people ? w.seat || '' : '', q = w.ask; if (!q) { var x = n || w.group || w.who, k = 0; for (var i = 0; i < (w.v || '').length; i++) k += w.v.charCodeAt(i); q = [VW('ways2', {x: ga9(x, VW('ways7'), '')}), VW('ways3', {x: x}), VW('ways4', {x: x})][k % 3]; if (!n) q = w.askS || [VW('ways5'), VW('ways4', {x: x}), VW('ways6')][w.people ? k % 2 : k % 3]; } if (nb.dataset.q !== q) { nb.dataset.q = q; ttl.dataset.q = q; } }; new MutationObserver(ask9).observe(nb, {childList: true, characterData: true, subtree: true}); new MutationObserver(ask9).observe(seat, {attributes: true, attributeFilter: ['data-el', 'data-open']}); ask9(); }

  // ── 보면서 찾기 ──
  var LENS = '<svg viewBox="0 0 24 24" aria-hidden="true" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>', fb = el('button', 'btn find9'), pan = null; fb.innerHTML = LENS; fb.setAttribute('aria-label', VW('near72')); fb.title = VW('near72'); fb.setAttribute('aria-expanded', 'false'); $('bigT').before(fb);
  var norm = function(s){ return String(s || '').toLowerCase().replace(/[\s·.,'’()\-]+/g, ''); }, names = null;
  function rows(q){ var S = L.shows(), sp = !!(document.body.dataset.room === 'sport'), ws = q.trim().split(/\s+/).map(norm).filter(Boolean); if (!names) names = S.map(function(s){ return norm([s.who, s.team, s.song, s.where, s.kind, s.pack].concat((s.list || []).map(function(x){ return x.자리 || ''; })).join(' ')); });
    var out = []; S.forEach(function(s, i){ if (!s.list || !s.list.length) return; if (!ws.length) { if (!!s.sport === sp && out.length < 400) out.push([i, 0]); return; } var ok = ws.every(function(w){ return names[i].indexOf(w) >= 0; }); if (ok) out.push([i, (norm(s.who) === ws[0] ? 3 : norm(s.who).indexOf(ws[0]) >= 0 ? 2 : 0)]); });
    if (ws.length) return out.sort(function(a, b){ return b[1] - a[1] || a[0] - b[0]; }).map(function(x){ return x[0]; });
    var seen = {}, one = []; out.forEach(function(x){ var w = S[x[0]].who; if (!seen[w]) { seen[w] = 1; one.push(x[0]); } }); return one; }
  function shut(){ if (!pan) return; pan.remove(); pan = null; fb.setAttribute('aria-expanded', 'false'); seat.classList.remove('finding9'); dispatchEvent(new Event('resize')); }
  function card(i, q){ var s = L.shows()[i], ws = q.trim().split(/\s+/).map(norm).filter(Boolean), x = ws.length && s.list.filter(function(z){ return z.id && ws.some(function(w){ return norm(z.자리).indexOf(w) === 0; }); })[0] || s.list[0]; if (!x) return null; var b = el('button', 'fr9'), im = el('img'), t = el('span'); im.src = 'https://i.ytimg.com/vi/' + x.id + '/mqdefault.jpg'; im.alt = ''; im.loading = 'lazy'; t.append(el('b', '', s.who + (s.song ? ' ' + s.song : '')), el('small', '', (ws.length ? x.자리 + ' · ' : '') + (s.where || '') )); b.append(im, t); b.onclick = function(){ location.href = '/v51/vip/?v=' + x.id; }; return b; }
  function open(){ if (pan) { shut(); return; } if (seat.dataset.open) $('more').click(); pan = el('aside', 'pan9'); pan.setAttribute('aria-label', VW('near72')); var f = el('label', 'pf9'), i = el('input'), x = el('button', 'px9', '✕'), l = el('div', 'pl9'), n = 0; i.type = 'search'; i.placeholder = document.body.dataset.room === 'sport' ? VW('near73') : VW('near74'); i.setAttribute('aria-label', VW('near72')); i.autocomplete = 'off'; f.innerHTML = LENS; f.append(i); x.setAttribute('aria-label', VW('ticket16')); x.onclick = shut;
    var paint = function(){ var r = rows(i.value); l.replaceChildren(); n = 0; if (!r.length) { l.append(el('p', 'pn9', VW('ways1', {q: i.value.trim()}))); return; } var add = function(){ r.slice(n, n + 24).forEach(function(k){ var c = card(k, i.value); if (c) l.append(c); }); n += 24; }; add(); l.onscroll = function(){ if (n < r.length && l.scrollTop + l.clientHeight > l.scrollHeight - 200) add(); }; l.scrollTop = 0; };
    i.oninput = paint; i.addEventListener('keydown', function(e){ e.stopPropagation(); if (e.key === 'Escape') shut(); if (e.key === 'Enter') { var c = l.querySelector('.fr9'); if (c && i.value.trim()) c.click(); } }); ['pointerdown', 'wheel', 'touchstart'].forEach(function(e){ pan.addEventListener(e, function(z){ z.stopPropagation(); }, {passive: true}); });
    pan.append(f, x, l); seat.append(pan); seat.classList.add('finding9'); dispatchEvent(new Event('resize')); fb.setAttribute('aria-expanded', 'true'); paint(); if (innerWidth > 760) i.focus(); }
  fb.onclick = open; addEventListener('popstate', shut);
})();
