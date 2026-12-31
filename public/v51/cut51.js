/* 가위 편집(44). 확정 디자인 v7.12 의 cut.js 를 그대로 옮겼다. 모양은 /v5/cut.css(디자인과 같은 파일)와 cut51.css.
   · 달라진 것: 글은 사전에 · 재생기 파일은 player.js 가 받은 것 하나 · 저장은 지금 순간을 고치는 길로 한 번에(맨 아래 store) · 저장한 뒤 [되돌리기].
   · 여는 길은 Cut51.scissors() 하나다. 내 트리에서만 열린다. 재생기 위에는 아무것도 올리지 않는다. */
(function () {
'use strict';
var DIRTY = false, view = null, hooks = null;
var PLAY = 'M8 5.2v13.6L19 12z';
var NS = 'http://www.w3.org/2000/svg';
var IC = {
  x: ['M6 6l12 12M18 6L6 18'],
  loop: ['M17 2l4 4-4 4', 'M3 11V9a4 4 0 0 1 4-4h14', 'M7 22l-4-4 4-4', 'M21 13v2a4 4 0 0 1-4 4H3']
};
function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function sv(tag, attrs) { var e = document.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
function icon(d, cls) { var s = sv('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }); if (cls) s.setAttribute('class', cls); s.appendChild(sv('path', { d: d })); return s; }
function sicon(name) { var s = sv('svg', { viewBox: '0 0 24 24', 'class': 'i', 'aria-hidden': 'true' }); IC[name].forEach(function (d) { s.appendChild(sv('path', { d: d })); }); return s; }
function isVid(s) { return s.kind === 'video' && !!s.v; }
var MOOD = '#d6f77a';
function thumb(v, k) { return 'https://i.ytimg.com/vi/' + v + '/' + (k || 'mqdefault') + '.jpg'; }
function fmt(t) { t = Math.max(0, t); var m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + (Math.round(s * 10) / 10).toFixed(s % 1 ? 1 : 0); }
function fmt1(t) { t = Math.max(0, Math.round(t * 10) / 10); var m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1); }
/* 초 적기: 63.5 / 1:03.5 / 1:03 / 0:01:03 을 초로 바꾼다. 알아볼 수 없으면 NaN */
function parseTime(x) { var s = String(x == null ? '' : x).trim().replace(/\s*초$/, ''), m;
  if (/^\d+(\.\d+)?$/.test(s)) return parseFloat(s);
  if ((m = s.match(/^(\d+):(\d{1,2})(\.\d+)?$/)) && +m[2] < 60) return +m[1] * 60 + +m[2] + (m[3] ? parseFloat(m[3]) : 0);
  if ((m = s.match(/^(\d+):(\d{1,2}):(\d{1,2})(\.\d+)?$/)) && +m[2] < 60 && +m[3] < 60) return +m[1] * 3600 + +m[2] * 60 + +m[3] + (m[4] ? parseFloat(m[4]) : 0);
  return NaN; }
function setDirty(on) { DIRTY = !!on; }
function mkPlayer(slot, onErr) { return new Promise(function (res) { var host = el('div'); slot.appendChild(host);
  var p = new window.YT.Player(host, { host: 'https://www.youtube-nocookie.com', width: '100%', height: '100%', playerVars: { playsinline: 1, rel: 0, controls: 1, origin: location.origin },
    events: { onReady: function () { var f = slot.querySelector('iframe'); if (f) f.setAttribute('tabindex', '-1'); res(p); }, onError: function (e) { p.__err = e.data; if (onErr) onErr(p, e.data); } } });
  p.__slot = slot; p.__v = ''; p.__err = 0; }); }

function parseId(s) { s = String(s || '').trim(); var m = s.match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([A-Za-z0-9_-]{11})/); if (m) return m[1]; return /^[A-Za-z0-9_-]{11}$/.test(s) ? s : ''; }
function r1(x) { return Math.round(x * 10) / 10; }
function cutView(E, sid) {
  var alive = true, pl = null, raf = 0, deb = 0, prevOn = false, loopOn = false, loopAt = 0, freeze = false, lastSeek = 0, hint = null, target = null, drag = null, D = 0, win = [0, 60], est = { raw: -1, at: 0 }, stops = [];
  var list = E.scenes.filter(function (s) { return s.kind !== 'end'; });
  var sc = list.filter(function (s) { return s.id === sid; })[0] || list[0];
  var sec = el('section', 'cut'); view.appendChild(sec);
  var sl = el('div', 'sl'), mid = el('div', 'cmid'), side = el('div', 'cside'); sec.appendChild(sl); sec.appendChild(mid); sec.appendChild(side);
  var cpw = el('div', 'cpw'), pf = el('div', 'pframe'), ph = el('div', 'cph'); pf.appendChild(ph); cpw.appendChild(pf);
  var tl = el('div', 'tl'), tlr = el('div', 'tlr'), tlen = el('span', 'tlen'), bars = {};
  var ctl = el('div', 'ctl'), saveBtn = el('button', 'save', T('cutSave')), mark = el('span', 'mark'), go = el('a', 'rb');
  saveBtn.type = 'button'; mark.hidden = true; go.setAttribute('aria-label', T('ct_go')); go.title = T('ct_go'); go.href = '#'; go.hidden = !hooks.canGo; go.onclick = function (e) { e.preventDefault(); hooks.go(sc); }; go.appendChild(icon(PLAY, 'f'));
  var tvS = null, tvE = null, pv = null, lp = null;

  function candOf(v) { return (sc.cands || []).filter(function (c) { return c.v === v; })[0]; }
  function syncCand() { var c = candOf(sc.v); if (c) { c.start = sc.start; c.end = sc.end; } }
  function touch() { setDirty(true); mark.hidden = true; paint(); }
  function pst() { try { return pl ? pl.getPlayerState() : -9; } catch (e) { return -9; } }
  function nowT() { try { return pl && pl.getCurrentTime ? pl.getCurrentTime() : null; } catch (e) { return null; } }
  function realDur() { try { if (pl && (pl.getVideoData() || {}).video_id === sc.v) { var d = pl.getDuration(); if (d > 0) return d; } } catch (e) {} var c = candOf(sc.v); return c && c.len || 0; }
  function curDur() { return realDur() || Math.max(60, Math.ceil(sc.end + 30)); }
  /* 지금 장면의 초: 방금 옮긴 자리가 있으면 그 값(재생기가 알려 주는 값은 조금 늦다) */
  function curT() { var now = performance.now(), s = pst(); if (target && now - target.at < 700) return target.t; if (s === 5 || s === -1 || s === -9) return sc.start; var t = nowT(); return t == null ? sc.start : t; }
  function needleT() { var now = performance.now(), s = pst(), ct = nowT(); if (drag && drag.kind === 'scrub') return drag.t;
    if (ct == null || s === 5 || s === -1 || s === -9) ct = hint ? hint.t : sc.start;
    if (hint) { if (now > hint.until || (ct >= hint.t - .05 && ct <= hint.t + 1.5)) hint = null; else return hint.t; }
    if (ct !== est.raw) { est.raw = ct; est.at = now; }
    return s === 1 ? ct + Math.min(.5, (now - est.at) / 1000) : ct; }

  /* 바 두 줄 */
  function mkBar(name) { var b = el('div', 'tbar ' + name), trk = el('div', 'trk'), o = { el: b, trk: trk, win: el('i', 'win'), sel: el('i', 'sel'), ndl: el('i', 'ndl'), hs: el('i', 'hd s'), he: el('i', 'hd e'), tip: el('span', 'tip') };
    o.ndl.appendChild(el('b')); o.hs.appendChild(el('b')); o.he.appendChild(el('b')); o.tip.hidden = true;
    (name === 'full' ? [o.win, o.sel, o.ndl, o.hs, o.he, o.tip] : [o.sel, o.ndl, o.hs, o.he, o.tip]).forEach(function (x) { trk.appendChild(x); }); b.appendChild(trk); b.setAttribute('aria-hidden', 'true');
    b.addEventListener('pointerdown', function (e) { var h = e.target.closest ? e.target.closest('.hd') : null; down(name, h ? (h === o.hs ? 'start' : 'end') : 'scrub', e); });
    b.addEventListener('pointermove', move); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
    bars[name] = o; return b; }
  function rangeOf(b) { return b === 'full' ? [0, D] : win; }
  function pct(b, t, raw) { var r = rangeOf(b), p = (t - r[0]) / Math.max(.001, r[1] - r[0]) * 100; return raw ? p : Math.max(0, Math.min(100, p)); }
  function xOf(b, t) { var R = bars[b].trk.getBoundingClientRect(); return R.left + pct(b, t, true) / 100 * R.width; }
  function tAt(b, x) { var r = rangeOf(b), R = bars[b].trk.getBoundingClientRect(); return Math.max(r[0], Math.min(r[1], r[0] + (x - R.left) / Math.max(1, R.width) * (r[1] - r[0]))); }
  function paintBars() { if (sc.kind !== 'video') return; D = curDur();
    if (!(drag && drag.bar === 'zoom')) { win = [Math.max(0, sc.start - 30), Math.min(D, sc.end + 30)]; if (win[1] - win[0] < 1) win[1] = win[0] + 1; }   /* 확대 바를 끄는 동안에는 눈금이 움직이지 않게 둔다 */
    tlen.textContent = T('ct_sec', r1(sc.end - sc.start).toFixed(1).replace(/\.0$/, ''));
    ['full', 'zoom'].forEach(function (b) { var B = bars[b], a = pct(b, sc.start), z = pct(b, sc.end), W = B.trk.clientWidth, M = parseFloat(getComputedStyle(B.trk).marginLeft) || 0;
      B.sel.style.left = a + '%'; B.sel.style.width = Math.max(0, z - a) + '%';
      var xs = a / 100 * W, xe = z / 100 * W, ls = Math.max(-M, xs - 44), le = Math.min(W + M - 44, xe);   /* 손잡이 터치 영역(44px)은 구간 바깥쪽에 붙이되 바 밖으로 나가지 않게 */
      B.hs.style.left = ls + 'px'; B.hs.style.setProperty('--gx', (xs - ls) + 'px'); B.he.style.left = le + 'px'; B.he.style.setProperty('--gx', (xe - le) + 'px'); });
    var span = win[1] - win[0], Wz = bars.zoom.trk.clientWidth, step = span > 150 ? 30 : (span > 70 ? 10 : 5);
    bars.zoom.trk.style.backgroundSize = (step / span * Wz) + 'px 45%'; bars.zoom.trk.style.backgroundPosition = (-(win[0] % step) / span * Wz) + 'px 100%';
    bars.full.win.style.left = pct('full', win[0]) + '%'; bars.full.win.style.width = (pct('full', win[1]) - pct('full', win[0])) + '%'; }
  function paint() { if (tvS) tvS.textContent = fmt(sc.start); if (tvE) tvE.textContent = fmt(sc.end); saveBtn.disabled = !DIRTY;
    if (lp) lp.setAttribute('aria-pressed', String(loopOn)); paintBars(); }
  function shake(x) { x.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(0)' }], { duration: 260 }); }

  /* 영상 옮기기. 재생 중이면 그 자리부터 계속 재생, 멈춰 있었으면 그 장면에서 멈춘 채 보여 준다 */
  function seek(t, fin) { if (!pl || !sc.v) return; var now = performance.now(); hint = { t: t, until: now + 900 }; target = { t: t, at: now };
    if (!fin && now - lastSeek < 120) return; lastSeek = now; var s = pst();
    try { if (s !== 1 && s !== 2 && s !== 3) freeze = true;   /* 준비만 된 상태나 끝난 상태에서 옮기면 재생이 시작된다 → 시작되자마자 멈춘다 */
      pl.seekTo(t, !!fin || s !== 1); } catch (e) {} }
  function show(t, fin, soft) { if (soft && prevOn && pst() === 1) return; prevOn = false; seek(t, fin); }
  function setSeg(k, t, strict) { var d = realDur(); if (!(t >= 0)) return false; t = r1(t);
    if (strict && ((d && t > r1(d) + .05) || (k === 'start' ? t > sc.end - .5 : t < sc.start + .5))) return false;   /* 적어 넣은 값이 틀리면 받지 않는다 */
    if (k === 'start') { if (d) t = Math.min(t, Math.max(0, r1(d - .5))); var len = sc.end - sc.start; sc.start = t;
      if (sc.end < t + .5) sc.end = r1(d ? Math.min(d, t + len) : t + len); if (sc.end <= sc.start) sc.start = Math.max(0, r1(sc.end - .5)); }
    else { if (d) t = Math.min(t, r1(d)); if (t < sc.start + .5) { shake(tl); return false; } sc.end = t; }
    syncCand(); touch(); return true; }
  function dragSeg(k, t) { var d = realDur(); if (k === 'start') t = Math.max(0, Math.min(t, r1(sc.end - .5))); else { t = Math.max(t, r1(sc.start + .5)); if (d) t = Math.min(t, r1(d)); }
    if (sc[k] !== t) { sc[k] = t; syncCand(); touch(); } return t; }
  function stamp(k) { if (!pl || !sc.v) return; setSeg(k, curT()); }
  function nudge(d) { if (!pl || !sc.v) return; prevOn = false; seek(Math.max(0, Math.min(D || 1e9, r1(curT() + d))), true); }
  function toggle() { if (!pl || !sc.v) return; var s = pst(); freeze = false; prevOn = false; try { if (s === 1 || s === 3) pl.pauseVideo(); else pl.playVideo(); } catch (e) {} }

  /* 바 누르기 · 끌기 */
  function tipAt(b, t) { var B = bars[b]; B.tip.hidden = false; B.tip.textContent = fmt1(t); B.tip.style.left = pct(b, t) + '%'; }
  function moveTo(x, fin) { var b = drag.bar, t = r1(tAt(b, x - drag.off));
    if (drag.kind === 'scrub') { drag.t = t; prevOn = false; seek(t, fin); } else { drag.t = dragSeg(drag.kind, t); show(drag.t, fin); }
    tipAt(b, drag.t); }
  function down(b, kind, e) { if (e.button || !pl || sc.kind !== 'video' || !sc.v) return; e.preventDefault(); try { bars[b].el.setPointerCapture(e.pointerId); } catch (x) {}
    var ae = view.getRootNode().activeElement; if (ae && ae.blur) ae.blur();
    drag = { bar: b, kind: kind, id: e.pointerId, off: kind === 'scrub' ? 0 : e.clientX - xOf(b, sc[kind]), t: 0 }; bars[b].el.classList.add('on'); moveTo(e.clientX, false); }
  function move(e) { if (drag && e.pointerId === drag.id) moveTo(e.clientX, false); }
  function up(e) { if (!drag || e.pointerId !== drag.id) return; moveTo(e.clientX, true); var b = drag.bar; drag = null; bars[b].el.classList.remove('on'); bars[b].tip.hidden = true;
    tl.classList.add('ease'); setTimeout(function () { tl.classList.remove('ease'); }, 260); paintBars(); }

  /* 길게 누르면 계속 움직이는 단추 */
  function hold(btn, fn, endFn) { var t1 = 0, t2 = 0, used = false;
    function stop() { if (t1 || t2) { clearTimeout(t1); clearInterval(t2); t1 = t2 = 0; if (endFn) endFn(); } setTimeout(function () { used = false; }, 80); }
    btn.addEventListener('pointerdown', function (e) { if (e.button) return; used = true; clearTimeout(t1); clearInterval(t2); t2 = 0; fn(); t1 = setTimeout(function () { t2 = setInterval(fn, 90); }, 420); });
    ['pointerup', 'pointerleave', 'pointercancel', 'blur'].forEach(function (nm) { btn.addEventListener(nm, stop); });
    btn.addEventListener('click', function () { if (used) return; fn(); if (endFn) endFn(); });   /* 글쇠로 누른 경우 */
    btn.addEventListener('contextmenu', function (e) { e.preventDefault(); }); stops.push(function () { clearTimeout(t1); clearInterval(t2); }); }
  /* 시간 글자를 누르면 입력칸으로 바뀐다. Enter · 칸 밖 누름 = 적용, Esc = 취소. 틀린 값은 흔들리고 원래 값으로 */
  function editTime(k, tv) { if (tv.hidden) return; var inp = el('input', 'tin'), done = false, lab = k === 'start' ? T('segStart') : T('segEnd');
    inp.type = 'text'; inp.value = fmt(sc[k]); inp.autocomplete = 'off'; inp.spellcheck = false; inp.setAttribute('aria-label', T('ct_type', lab));
    tv.hidden = true; tv.parentNode.insertBefore(inp, tv.nextSibling); inp.focus(); inp.select();
    function finish(apply) { if (done) return; done = true; var raw = inp.value.trim(), ok = true;
      if (apply && raw !== fmt(sc[k])) { ok = setSeg(k, parseTime(raw), true); if (ok) show(sc[k], true); }
      inp.remove(); tv.hidden = false; paint(); if (!ok) shake(tv.parentNode); }
    inp.onkeydown = function (e) { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') { e.preventDefault(); finish(false); } };
    inp.onblur = function () { finish(true); }; }
  function tbtn(label, k) { var w = el('div', 'tb'), mi = el('button', 'nd', '−'), main = el('button', 'main', label), tv = el('button', 'tv'), plus = el('button', 'nd', '＋'), key = k === 'start' ? '[' : ']';
    var tMain = T('ct_mark', { x: label, k: key }), tTv = T('ct_typeTip', label), tMi = T('ct_less', label), tPl = T('ct_more', label);
    [mi, main, tv, plus].forEach(function (b) { b.type = 'button'; }); mi.className = 'nd minus'; plus.className = 'nd plus';
    main.setAttribute('aria-label', tMain); main.title = tMain; tv.setAttribute('aria-label', tTv); tv.title = tTv; mi.setAttribute('aria-label', tMi); mi.title = tMi; plus.setAttribute('aria-label', tPl); plus.title = tPl;
    main.onclick = function () { stamp(k); }; tv.onclick = function () { editTime(k, tv); };
    var fin = function () { show(sc[k], true, true); };
    hold(mi, function () { if (setSeg(k, sc[k] - .5)) show(sc[k], false, true); }, fin); hold(plus, function () { if (setSeg(k, sc[k] + .5)) show(sc[k], false, true); }, fin);
    w.appendChild(mi); w.appendChild(main); w.appendChild(tv); w.appendChild(plus); if (k === 'start') tvS = tv; else tvE = tv; return w; }
  function cueCur() { prevOn = false; freeze = false; hint = null; target = null; est.raw = -1; if (!pl) return;
    if (sc.kind !== 'video' || !sc.v) { try { pl.pauseVideo(); } catch (e) {} return; } pl.__v = sc.v; try { pl.cueVideoById({ videoId: sc.v, startSeconds: sc.start }); } catch (e) {} }
  function preview() { if (!pl || !sc.v) return; var s = pst(); freeze = false; hint = { t: sc.start, until: performance.now() + 900 }; target = null;
    if (s === 5 || s === -1 || pl.__v !== sc.v) { pl.__v = sc.v; pl.loadVideoById({ videoId: sc.v, startSeconds: sc.start }); } else { pl.seekTo(sc.start, true); pl.playVideo(); } prevOn = true; loopAt = performance.now(); }
  function card(c, on, added) { var b = el('button', 'cd'), t = el('span', 't'), x = el('span', 'x'), im = new Image(); b.type = 'button'; im.alt = ''; im.src = thumb(c.v); t.appendChild(im);
    x.appendChild(el('b', '', (added ? '＋ ' : '') + (c.title || c.v))); x.appendChild(el('span', '', c.channel || '')); b.appendChild(t); b.appendChild(x); b.setAttribute('aria-pressed', String(!!on)); return b; }
  function choose(c) { sc.v = c.v; sc.vert = !!c.vert; sc.start = c.start; sc.end = c.end; touch(); render(); cueCur(); }
  function onKey(e) { if (e.ctrlKey || e.metaKey || e.altKey) return; var tg = (e.composedPath && e.composedPath()[0]) || e.target, tn = tg && tg.tagName; if (tn === 'INPUT' || tn === 'TEXTAREA' || tn === 'SELECT' || (tg && tg.isContentEditable)) return;
    if (sc.kind !== 'video' || !sc.v || !pl) return; var k = e.key;
    if (k === ' ' || e.code === 'Space') { e.preventDefault(); if (e.type === 'keydown' && !e.repeat) toggle(); return; }
    if (e.type !== 'keydown') return;
    if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); nudge((k === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? .1 : .5)); }
    else if (k === '[') { e.preventDefault(); stamp('start'); } else if (k === ']') { e.preventDefault(); stamp('end'); } }

  function render() { sec.style.setProperty('--mc', sc.kind === 'video' ? MOOD : '#b08cff');
    /* 왼쪽: 순간 목록 */
    sl.textContent = '';
    list.forEach(function (s) { var b = el('button', 'sb'), t = el('span', 't'), dot = el('i'); b.type = 'button'; if (isVid(s)) { var im = new Image(); im.alt = ''; im.src = thumb(s.v); t.appendChild(im); }
      dot.style.setProperty('--c', s.kind === 'video' ? MOOD : '#565c4c'); b.appendChild(t); b.appendChild(el('b', '', s.id)); b.appendChild(dot); b.setAttribute('aria-current', String(s === sc));
      b.onclick = function () { if (s === sc) return; sc = s; render(); cueCur(); }; sl.appendChild(b); });
    /* 가운데 · 오른쪽 */
    ctl.textContent = ''; side.textContent = ''; tvS = tvE = pv = lp = null; stops.forEach(function (f) { f(); }); stops = [];
    var has = sc.kind === 'video' && !!sc.v; cpw.hidden = sc.kind !== 'video'; cpw.classList.toggle('empty', !has); cpw.classList.toggle('vert', has && !!sc.vert); tl.hidden = !has;
    {
      if (has) { var row = el('div', 'crow'), rbs = el('div', 'rbs'), tPv = T('ct_play'), tLp = T('ct_loop');
        pv = el('button', 'rb'); pv.type = 'button'; pv.setAttribute('aria-label', tPv); pv.title = tPv; pv.appendChild(icon(PLAY, 'f')); pv.onclick = preview;
        lp = el('button', 'rb loop'); lp.type = 'button'; lp.setAttribute('aria-label', tLp); lp.title = tLp; lp.appendChild(sicon('loop')); lp.setAttribute('aria-pressed', String(loopOn));
        lp.onclick = function () { loopOn = !loopOn; lp.setAttribute('aria-pressed', String(loopOn)); };
        rbs.appendChild(pv); rbs.appendChild(lp); row.appendChild(tbtn(T('segStart'), 'start')); row.appendChild(tbtn(T('segEnd'), 'end')); row.appendChild(rbs); ctl.appendChild(row); }
      var ni = el('input', 'inp'), chips = el('div', 'chips'); ni.type = 'text'; ni.maxLength = 120; ni.placeholder = T('yourLine'); ni.value = sc.note || ''; ni.setAttribute('aria-label', T('yourLine'));
      var syncChips = function () { Array.prototype.slice.call(chips.children).forEach(function (b) { b.setAttribute('aria-pressed', String(b.textContent === sc.note)); }); };
      ni.oninput = function () { sc.note = ni.value; syncChips(); touch(); };
      (sc.notes || []).forEach(function (t) { var b = el('button', 'chip', t); b.type = 'button'; b.onclick = function () { sc.note = t; ni.value = t; syncChips(); touch(); }; chips.appendChild(b); }); syncChips();
      ctl.appendChild(ni); ctl.appendChild(chips); if (sc.src && sc.src.memo) { var mm = el('p', 'memoSay'); mm.appendChild(el('b', '', Lang.now==='ko'?'내 속마음':T('ct_memo'))); mm.appendChild(document.createTextNode(' ' + String(sc.src.memo).slice(0, 160))); ctl.appendChild(mm); }
      (sc.cands || []).forEach(function (c) { var b = card(c, c.v === sc.v); b.onclick = function () { if (c.v !== sc.v) choose(c); }; side.appendChild(b); });
      var ur = el('div', 'urlrow'), ui = el('input', 'inp'), res = el('div'); ui.type = 'text'; ui.placeholder = T('ct_url'); ui.setAttribute('aria-label', T('ct_url')); ui.autocomplete = 'off'; ui.spellcheck = false; ur.appendChild(ui);
      ui.oninput = function () { clearTimeout(deb); res.textContent = ''; var id = parseId(ui.value); if (!id) return;
        deb = setTimeout(function () { hooks.lookup(id).then(function (j) { if (!alive || parseId(ui.value) !== id) return; res.textContent = '';
          if (!j.ok) { var no = el('span', 'mark no', '✕'); no.setAttribute('aria-label', T('ct_cant')); res.appendChild(no); return; }
          var c = { v: id, title: j.title, channel: j.channel, vert: !!j.vert, start: 5, end: 11, added: true }, b = card(c, false, true);
          b.onclick = function () { if (!candOf(id)) { sc.cands = sc.cands || []; sc.cands.unshift(c); } choose(candOf(id)); }; res.appendChild(b); }).catch(function () { res.textContent = ''; res.appendChild(el('span', 'mark no', '✕')); }); }, 350); };
      side.appendChild(ur); side.appendChild(res); }
    var sr = el('div', 'saverow'); sr.appendChild(saveBtn); sr.appendChild(mark); sr.appendChild(go); side.appendChild(sr); paint(); }

  saveBtn.onclick = function () { saveBtn.disabled = true; hooks.save(E).then(function (j) { mark.hidden = false; mark.className = 'mark ' + (j.ok ? 'ok' : 'no'); mark.textContent = j.ok ? '✓' : '✕'; mark.setAttribute('aria-label', T(j.ok ? 'cr_saved' : 'ct_failed')); if (j.ok) setDirty(false); saveBtn.disabled = !DIRTY; })
    .catch(function () { mark.hidden = false; mark.className = 'mark no'; mark.textContent = '✕'; saveBtn.disabled = false; }); };
  tlr.appendChild(mkBar('full')); tlr.appendChild(tlen); tl.appendChild(tlr); tl.appendChild(mkBar('zoom'));
  bars.full.el.title = T('ct_full'); bars.zoom.el.title = T('ct_zoom');
  tlen.title = T('ct_len');
  mid.appendChild(cpw); mid.appendChild(tl); mid.appendChild(ctl); render();
  document.addEventListener('keydown', onKey); document.addEventListener('keyup', onKey); window.addEventListener('resize', paint);
  /* 바늘 · 구간 끝에서 멈춤(또는 반복) */
  function loop() { raf = requestAnimationFrame(loop); if (!pl || sc.kind !== 'video' || !sc.v) return; var s = pst(), now = performance.now();
    if (freeze) { if (s === 1) { try { pl.pauseVideo(); } catch (e) {} freeze = false; } else if (s === 2) freeze = false; }
    if (prevOn && now - loopAt > 700) { var t = nowT(); if (s === 0 || (s === 1 && t != null && t >= sc.end - .03)) {
        if (loopOn) { loopAt = now; hint = { t: sc.start, until: now + 900 }; try { pl.seekTo(sc.start, true); if (s === 0) pl.playVideo(); } catch (e) {} }
        else { prevOn = false; try { pl.pauseVideo(); } catch (e) {} } }
      else if (s === 2 && !loopOn) prevOn = false; }
    if (curDur() !== D) paintBars();
    var nt = needleT(); ['full', 'zoom'].forEach(function (b) { var p = pct(b, nt, true), nd = bars[b].ndl; nd.hidden = p < -.01 || p > 100.01; nd.style.left = p + '%'; }); }
  apiReady.then(function () { return mkPlayer(ph); }).then(function (p) { if (!alive) { try { p.destroy(); } catch (e) {} return; } pl = p; cueCur(); paint(); raf = requestAnimationFrame(loop); });
  return { again: function () { render(); cueCur(); }, destroy: function () { alive = false; cancelAnimationFrame(raf); clearTimeout(deb); stops.forEach(function (f) { f(); }); document.removeEventListener('keydown', onKey); document.removeEventListener('keyup', onKey); window.removeEventListener('resize', paint); try { if (pl) pl.destroy(); } catch (e) {} } };
}

/* ───────── 열고 닫기 ───────── */
var dlg = null, cur = null, sureT = 0;
function r01(x) { return Math.round(x * 10) / 10; }
function film(m) { return !!m && (!m.kind || m.kind === 'youtube') && /^[\w-]{11}$/.test(m.id); }
function scenesOf(o) { var ms = o.moments || [], pool = o.pool || [], said = [];
  ms.forEach(function (m) { var t = (m.note || '').trim(); if (t && said.indexOf(t) < 0) said.push(t); });
  return ms.map(function (m, i) { if (!film(m)) return null; var st = +m.start || 0, en = m.end > st ? +m.end : st + 6, note = (m.note || '').trim(), mine = note ? [note] : [];
    said.forEach(function (t) { if (mine.length < 3 && mine.indexOf(t) < 0) mine.push(t); });
    var cands = [{ v: m.id, title: m.videoTitle || '', channel: '', vert: !!m.vertical, start: st, end: en }], who = '';
    pool.some(function (x) { if (x.m.id === m.id && x.who[0]) { who = x.who[0]; return true; } return false; });
    if (who) People.momentsOf(who, pool).forEach(function (x) { var y = x.m; if (cands.length >= 3 || !film(y) || y.out || !(y.end > y.start) || cands.some(function (c) { return c.v === y.id; })) return;
      cands.push({ v: y.id, title: y.videoTitle || People.name(who), channel: y.videoTitle ? People.name(who) : '', vert: !!y.vertical, start: +y.start, end: +y.end }); });
    return { id: 'S' + (i + 1), kind: 'video', v: m.id, start: st, end: en, vert: !!m.vertical, note: note, notes: mine, cands: cands, src: m, was: { v: m.id, start: st, end: en, note: note } }; }).filter(Boolean); }
function patchOf(s) { var w = s.was, vid = s.v !== w.v, cut = vid || s.start !== w.start || s.end !== w.end, note = (s.note || '').trim(); if (!cut && note === w.note) return null;
  if (!cut) return { m: s.src, video: false, patch: { note: note } };
  var st = r01(s.start), en = Math.max(r01(s.end), st + .1), h = s.src.hit; if (vid || !(h >= st && h < en)) h = r01(st + Math.min(4, (en - st) / 2));
  var p = { start: st, hit: h, end: en, note: note, whole: false };
  if (vid) { var c = (s.cands || []).filter(function (x) { return x.v === s.v; })[0] || {}; p.id = s.v; p.vertical = !!s.vert; p.videoTitle = String(c.title || '').slice(0, 64); p.out = false; }
  return { m: s.src, video: vid, patch: p }; }
/* 알림의 [되돌리기] 는 창 안에 있어야 눌린다. 여는 동안 알림을 창 안으로 옮기고, 닫을 때 돌려놓는다 */
function seat(home) { var t = $('toast'), on = t.matches(':popover-open'); home.appendChild(t); return on; }
function close() { if (!cur) return; var o = cur.o; clearTimeout(sureT); try { cur.v.destroy(); } catch (e) {} window.removeEventListener('resize', cur.size); var said = seat(document.body); try { dlg.close(); } catch (e) {} dlg.textContent = ''; if (said) try { $('toast').showPopover(); } catch (e) {} cur = null; view = null; hooks = null; setDirty(false); if (o.shut) o.shut(); }
function ask() { if (!cur) return; var x = cur.x; if (DIRTY && !x.classList.contains('sure')) { x.classList.add('sure'); x.title = T('ct_sure'); x.setAttribute('aria-label', T('ct_sure')); sureT = setTimeout(function () { x.classList.remove('sure'); x.title = ''; x.setAttribute('aria-label', T('close')); }, 3000); return; } close(); }
function open(o) { if (cur) close();
  var E = { id: 'tree', name: o.name || '', scenes: scenesOf(o) }; if (!E.scenes.length) return false;
  LT.quiet();
  if (!dlg) { dlg = el('dialog'); dlg.id = 'cutEdit'; document.body.appendChild(dlg); dlg.addEventListener('cancel', function (e) { e.preventDefault(); ask(); }); }
  dlg.textContent = ''; dlg.setAttribute('aria-label', T('scissors'));
  var host = el('div', 'cutHost'), sh = host.attachShadow({ mode: 'open' }), root = el('div', 'root'), app = el('div', 'app'), bar = el('header', 'bar'), x = el('button', 'rb xb');
  root.style.visibility = 'hidden';
  Promise.all(['/v5/cut.css', '/v51/cut51.css'].map(function (href) { return new Promise(function (res) { var link = el('link'); link.rel = 'stylesheet'; link.href = href; link.onload = link.onerror = res; sh.appendChild(link); }); })).then(function () { root.style.visibility = ''; if (dlg.open) window.dispatchEvent(new Event('resize')); });
  x.type = 'button'; x.setAttribute('aria-label', T('close')); x.appendChild(sicon('x')); x.onclick = ask;
  bar.appendChild(el('b', 'ttl', o.name || '')); bar.appendChild(el('span', 'sp')); bar.appendChild(x);
  view = el('main', 'view'); app.appendChild(bar); app.appendChild(view); root.appendChild(app); sh.appendChild(root); dlg.appendChild(host);
  function size() { root.setAttribute('data-v', window.innerWidth < 700 ? 'tall' : 'wide'); root.classList.toggle('light', document.documentElement.dataset.theme === 'light'); }
  size(); window.addEventListener('resize', size);
  hooks = { canGo: !!o.go,
    lookup: function (id) { return fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id), { credentials: 'omit' }).then(function (r) { if (!r.ok) return { ok: false }; return r.json().then(function (j) { return { ok: true, title: j.title || '', channel: j.author_name || '', vert: j.height > j.width }; }); }).catch(function () { return { ok: false }; }); },
    save: function () { var list = E.scenes.map(patchOf); if (!list.some(Boolean)) return Promise.resolve({ ok: true });
      return Promise.resolve().then(function () { return o.save(list); }).then(function (res) { if (!res) return { ok: false };
        E.scenes.forEach(function (s, i) { if (!list[i]) return; if (res[i]) s.src = res[i]; s.note = (s.note || '').trim(); s.was = { v: s.v, start: s.start, end: s.end, note: s.note }; }); return { ok: true }; }, function () { return { ok: false }; }); },
    go: function (s) { var done = function () { var m = s.src; close(); o.go(m); }; if (!DIRTY) return done(); hooks.save().then(function (j) { if (j.ok) { setDirty(false); done(); } }); } };
  setDirty(false); seat(dlg); dlg.showModal();
  setTimeout(function () { if (!dlg.open || !cur || cur.sh !== sh) return; var q = function (s) { return function () { return sh.querySelector(s); }; };
    import('/v51/tips.js').then(function (t) { t.Walk.run('cut', [[q('.tbar.zoom'), T('ct_tip1')], [q('.ctl .rb'), T('ct_tip2')], [q('.save'), T('ct_tip3')]], { who: 'phones', into: dlg, films: function () { return [sh.querySelector('.cpw').getBoundingClientRect()]; } }); }); }, 1500);
  [250, 900].forEach(function (ms) { setTimeout(function () { if (dlg.open) window.dispatchEvent(new Event('resize')); }, ms); });
  var at = E.scenes.filter(function (s) { return s.src === (o.moments || [])[o.at || 0]; })[0] || E.scenes[0];
  cur = { v: cutView(E, at.id), size: size, o: o, E: E, x: x, sh: sh }; return true; }

/* ───────── 저장: 지금 순간을 고치는 길(ServerApi.editRecord)로 4.1 문서의 그 칸만 바꾼다. 고친 순간이 여럿이어도 한 번에 저장된다.
   순간의 번호는 그대로라 느낌 · 날짜 · 메모 · 이어진 자리 · 댓글이 남는다. 소수점 초와 쿵한 자리는 5 값(tree-extras)에 둔다. ───────── */
var SPAN = ['start', 'hit', 'end', 'whole', 'vertical', 'out'], KEPT = ['note', 'startSeconds', 'endSeconds', 'url', 'title', 'mediaMetadata', 'platform', 'videoId'];
function one(doc, key) { var m = doc.moments.filter(function (x) { return x.id === key; })[0]; if (!m) throw Object.assign(Error('404'), { status: 404 }); return m; }
function put(m, j, domain) { var p = j.patch; m.note = p.note; if (!('start' in p)) return;
  m.startSeconds = Math.floor(p.start); m.endSeconds = Math.max(m.startSeconds + 1, Math.ceil(p.end)); if (!j.video) return;
  /* 영상을 바꾸면 영상 제목도 새것으로. 사람이 따로 적은 제목은 둔다 */
  var old = (m.mediaMetadata && m.mediaMetadata.title) || '', own = !!old && !!m.title && m.title.slice(0, 60) !== old.slice(0, 60);
  m.url = (p.vertical ? 'https://www.youtube.com/shorts/' : 'https://www.youtube.com/watch?v=') + p.id; delete m.platform; delete m.videoId;
  if (p.videoTitle || p.vertical) { m.mediaMetadata = {}; if (p.videoTitle) m.mediaMetadata.title = p.videoTitle; if (p.vertical) m.mediaMetadata.vertical = true; } else delete m.mediaMetadata;
  if (!own) m.title = p.videoTitle || domain.suggestMomentTitle({ url: m.url }); }
function spans(t, rows) { var ms = {}; rows.forEach(function (r) { ms[r[0]] = r[1]; }); if (!rows.length) return Promise.resolve();
  return account.saveTreeExtras(t.key, { moments: ms }).catch(function () {}); }      /* 못 보내면 이 기기에 남았다가 다음에 간다 */
function pickOf(m, keys) { var o = {}; keys.forEach(function (k) { if (m[k] !== undefined) o[k] = m[k]; }); return o; }
function fresh(t) { return Store.load().catch(function () {}).then(function () { if (TreePage.tree && TreePage.tree.key === t.key) return TreePage.refresh().then(function () { if (cur) TreePage.rest(); }); }).catch(function () {}); }
async function store(t, list) { var jobs = list.filter(Boolean), old = {};
  await ServerApi.editRecord(t.key, function (doc, domain) { jobs.forEach(function (j) { var m = one(doc, j.m.momentKey); old[m.id] = pickOf(JSON.parse(JSON.stringify(m)), KEPT); put(m, j, domain); }); return doc; });
  await spans(t, jobs.filter(function (j) { return 'start' in j.patch; }).map(function (j) { return [j.m.momentKey, pickOf(j.patch, SPAN)]; }));
  await fresh(t);
  LT.toast(T('cr_saved'), [T('undo'), function () { back(t, jobs, old); }]);
  return list.map(function (j) { return j ? Object.assign({}, j.m, j.patch) : null; }); }
async function back(t, jobs, old) {
  try { await ServerApi.editRecord(t.key, function (doc) { jobs.forEach(function (j) { var m = one(doc, j.m.momentKey), w = old[m.id]; KEPT.forEach(function (k) { if (k in w) m[k] = w[k]; else delete m[k]; }); }); return doc; }); }
  catch (e) { LT.toast(T('couldntUndo')); return; }
  await spans(t, jobs.filter(function (j) { return 'start' in j.patch; }).map(function (j) { return [j.m.momentKey, { start: j.m.start, hit: j.m.hit, end: j.m.end, whole: !!j.m.whole, vertical: !!j.m.vertical, out: !!j.m.out }]; }));
  await fresh(t);
  if (cur && cur.t === t.key) { cur.E.scenes.forEach(function (s) { var j = jobs.filter(function (x) { return x.m.momentKey === s.src.momentKey; })[0]; if (!j) return; var m = j.m, st = +m.start || 0;
      s.src = m; s.v = m.id; s.vert = !!m.vertical; s.start = st; s.end = m.end > st ? +m.end : st + 6; s.note = (m.note || '').trim(); s.was = { v: s.v, start: s.start, end: s.end, note: s.note }; });
    setDirty(cur.E.scenes.some(patchOf)); cur.v.again(); }
  LT.toast(T('ct_undone')); }
/* 같은 사람이 나온 다른 영상: 내 트리와 공개 트리에서 찾는다 */
async function rows() { var got = { trees: [] }, out = []; try { got = await account.browse(); } catch (e) {}
  (got.trees || []).concat(Store.trees).forEach(function (t) { t.moments.forEach(function (m) { if (m.out || !film(m) || !Safe.shows(t, m)) return; var who = People.wide(m, t); if (who.length) out.push({ m: m, t: t, who: who }); }); }); return out; }
function can(t) { return !!(t && t.key && t.mine && !t.mix && ServerApi.mode() === 'server' && t.moments.some(film)); }
async function scissors(t, at) { if (!t) { t = TreePage.tree; at = TreePage.at; } if (!can(t)) return false; TreePage.rest();
  var here = LT.here(), pool = []; try { pool = await Promise.race([rows(), new Promise(function (r) { setTimeout(function () { r([]); }, 1500); })]); } catch (e) {}
  if (LT.here() !== here) return false;
  var ok = open({ name: t.name, moments: t.moments, at: at || 0, pool: pool, save: function (list) { return store(t, list); }, go: function (m) { if (TreePage.tree && TreePage.tree.key === t.key) TreePage.play(m.momentKey); } });
  if (ok) cur.t = t.key; return ok; }
addEventListener('popstate', close);
/* 트리 화면은 can(트리) 이 참일 때 단추를 두고 scissors() 를 부른다. scissors(트리, 몇 번째) 로 다른 곳에서도 연다. */
window.Cut51 = { open: open, close: close, can: can, scissors: scissors, get on() { return !!cur; }, get dirty() { return DIRTY; } };
})();
