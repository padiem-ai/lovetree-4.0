// 20261214 참여트리 play.js의 얼굴과 문 그림
(function(){
 const DEMO={},NS='http://www.w3.org/2000/svg',EN=false,clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),el=(tag,className='',textContent='')=>Object.assign(document.createElement(tag),{className,textContent});
function tr(k, e) { return EN ? e : k; }
function put(par) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) par.appendChild(arguments[i]); return par; }
function btn(cls, label) { var b = el('button', cls, label); b.type = 'button'; return b; }
function f1(x) { return String(Math.round(x * 10) / 10); }
function rad(d) { return d * Math.PI / 180; }
function svg(vb, cls) { var s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', vb); s.setAttribute('class', cls); s.setAttribute('aria-hidden', 'true'); return s; }
function rc(n) { return n.getBoundingClientRect(); }
/* ───────── 꾹 참는 얼굴 ─────────  0 = 그냥 얼굴, 1 ~ 5 = 참는 단계, burst = 터짐, win = 다 참음 */
var FC = ['#ffe45c', '#ffe45c', '#ffd257', '#ffba55', '#ff9d57', '#ff7f5a'];
function drop(x, y, z) { return '<path class="dr" d="M' + x + ' ' + y + 'c' + f1(-.9 * z) + ' ' + f1(1.3 * z) + ' ' + f1(-.9 * z) + ' ' + f1(2.4 * z) + ' 0 ' + f1(2.4 * z) + 's' + f1(.9 * z) + ' ' + f1(-1.1 * z) + ' 0 ' + f1(-2.4 * z) + 'z"/>'; }
function pth(d, c) { return '<path' + (c ? ' class="' + c + '"' : '') + ' d="' + d + '"/>'; }
function faceInner(kind, s) { var k = Math.max(0, (s - 1) / 4), rx, cr, cxo, o = '';
  if (kind === 'burst') return '<ellipse cx="100" cy="106" rx="62" ry="60" fill="#ffe45c"/><circle class="ck" cx="56" cy="122" r="13" opacity=".55"/><circle class="ck" cx="144" cy="122" r="13" opacity=".55"/>' +
    pth('M56 88q14-18 28 0') + pth('M116 88q14-18 28 0') + drop(46, 92, 4.5) + drop(154, 92, 4.5) + pth('M64 114h72q-3 48-36 48t-36-48z', 'f') + pth('M84 150q16-12 32 0q-16 13-32 0z', 'tg') +
    pth('M30 132l-18 8') + pth('M34 148l-14 14') + pth('M170 132l18 8') + pth('M166 148l14 14');
  if (kind === 'win') return '<ellipse cx="100" cy="106" rx="62" ry="60" fill="#ffe45c"/>' + pth('M50 78h44v12q0 16-22 16T50 90z', 'f') + pth('M106 78h44v12q0 16-22 16T106 90z', 'f') + pth('M94 82h12') + pth('M80 136q20 13 40-5');
  rx = s ? 60 + 20 * k : 60; cr = 11 + 13 * k; cxo = 38 + 15 * k;
  o += '<ellipse cx="100" cy="106" rx="' + f1(rx) + '" ry="' + f1(60 + 2 * k) + '" fill="' + FC[s] + '"/>';
  if (s) o += '<circle class="ck" cx="' + f1(100 - cxo) + '" cy="126" r="' + f1(cr) + '" opacity="' + f1(.35 + .5 * k) + '"/><circle class="ck" cx="' + f1(100 + cxo) + '" cy="126" r="' + f1(cr) + '" opacity="' + f1(.35 + .5 * k) + '"/>';
  if (s === 0) return o + '<circle class="f" cx="76" cy="94" r="5"/><circle class="f" cx="124" cy="94" r="5"/>' + pth('M84 136h32');
  if (s <= 2) o += pth('M62 92q12-8 24 0') + pth('M114 92q12-8 24 0'); else if (s < 5) o += pth('M60 82l24 10-24 10') + pth('M140 82l-24 10 24 10'); else o += pth('M58 80l26 11-26 11') + pth('M142 80l-26 11 26 11');
  if (s === 2) o += pth('M58 74l26 7') + pth('M142 74l-26 7'); if (s >= 4) o += pth('M56 68l28 9') + pth('M144 68l-28 9');
  o += pth(['', 'M80 138q10-6 20 0t20 0', 'M79 140q7-9 14 0t14 0 14 0', 'M80 142q5-10 10 0t10 0 10 0 10 0', 'M84 144q4-10 8 0t8 0 8 0 8 0', 'M88 146q4-9 8 0t8 0 8 0'][s]);
  if (s >= 2) o += drop(160, 48, 7); if (s >= 3) o += drop(36, 58, 6); if (s >= 4) o += drop(174, 96, 6); if (s >= 5) o += drop(24, 102, 6) + pth('M78 36q-9-10 1-18') + pth('M100 30q-9-10 1-18') + pth('M122 36q-9-10 1-18');
  return o; }
LT.faceArt = function (host, cls) { var box = el('div', 'fbox' + (cls ? ' ' + cls : '')), s = svg('0 0 200 200', 'fc'), say = el('b', 'puha', tr('푸하', 'PFFT')), st = 0, kind = 'hold'; say.hidden = true; put(box, s, say); host.appendChild(box);
  function draw(pop) { s.innerHTML = faceInner(kind, st); box.dataset.k = kind; box.dataset.s = String(st); if (pop) { box.classList.remove('pop'); void box.offsetWidth; box.classList.add('pop'); } }
  draw(false);
  return { el: box, set: function (n, quiet) { n = clamp(n, 0, 5); var ch = n !== st || kind !== 'hold'; st = n; kind = 'hold'; say.hidden = true; draw(ch && !quiet); },
    burst: function () { kind = 'burst'; say.hidden = false; draw(true); }, win: function () { kind = 'win'; say.hidden = true; draw(true); }, stage: function () { return st; }, kind: function () { return kind; } }; };

/* ───────── 문을 붙잡은 사람 ─────────  p = 끌려간 만큼(0 ~ 1). route = 비행기 길의 점 수(세계 미남) */
var SPIRAL = (function () { var d = '', i, t, r; for (i = 0; i <= 46; i++) { t = i / 46 * 2.4; r = 3 + 25 * t / 2.4; d += (i ? 'L' : 'M') + f1(318 + r * Math.cos(2 * Math.PI * t)) + ' ' + f1(104 + r * Math.sin(2 * Math.PI * t)); } return d; })();
function person(p) { var G = [80, 94], G2 = [80, 107], a = 26 + 22 * p, phi = rad(8 - 6 * p), Sx = G[0] + a * Math.cos(phi), Sy = G[1] + a * Math.sin(phi) + 2, th = rad(82 - 80 * p), T = 40, Lg = 33,
    Hx = Sx + T * Math.cos(th), Hy = Sy + T * Math.sin(th), t1 = th + rad(14 - 8 * p), t2 = th - rad(14 - 6 * p), hd = th + Math.PI + rad(35 * p), cx = Sx + 21 * Math.cos(hd), cy = Sy + 21 * Math.sin(hd), fl = th - rad(75), o = '';
  function P(x, y) { return f1(x) + ' ' + f1(y); }
  o += pth('M' + P(Hx, Hy) + 'L' + P(Hx + Lg * Math.cos(t1), Hy + Lg * Math.sin(t1))) + pth('M' + P(Hx, Hy) + 'L' + P(Hx + Lg * Math.cos(t2), Hy + Lg * Math.sin(t2)));
  o += pth('M' + P(Sx, Sy) + 'L' + P(Hx, Hy), 'bo') + pth('M' + P(Sx, Sy) + 'L' + P(Hx, Hy), 'bi');
  if (p < .45) o += pth('M' + P(Sx, Sy) + 'L' + P(G[0], G[1])) + pth('M' + P(Sx, Sy + 3) + 'L' + P(G2[0], G2[1])) + '<circle class="f" cx="80" cy="94" r="3.6"/><circle class="f" cx="80" cy="107" r="3.6"/>';
  else { o += pth('M' + P(Sx, Sy) + 'L' + P(Sx + 24 * Math.cos(fl), Sy + 24 * Math.sin(fl)));
    if (p < .8) o += pth('M' + P(Sx, Sy) + 'L' + P(G[0], G[1])) + '<circle class="f" cx="80" cy="94" r="3.6"/>';
    else o += pth('M' + P(Sx, Sy) + 'L' + P(G[0] + 8, G[1])) + pth('M' + P(G[0] + 8, G[1]) + 'L' + P(G[0] - 1, G[1]), 'fg1') + pth('M72 82l-5-7M68 92l-9-1M72 104l-6 6', 'st'); }
  o += '<circle class="phd" cx="' + f1(cx) + '" cy="' + f1(cy) + '" r="14"/>';
  if (p < .5) o += '<circle class="f" cx="' + f1(cx - 5) + '" cy="' + f1(cy - 1) + '" r="1.9"/><circle class="f" cx="' + f1(cx + 5) + '" cy="' + f1(cy - 1) + '" r="1.9"/>' + pth('M' + P(cx - 9, cy - 8) + 'l6 2.2M' + P(cx + 9, cy - 8) + 'l-6 2.2', 'thn') + pth('M' + P(cx - 4, cy + 6.5) + 'h8', 'thn');
  else o += pth('M' + P(cx - 9, cy - 4) + 'l5.5 2.6-5.5 2.6M' + P(cx + 9, cy - 4) + 'l-5.5 2.6 5.5 2.6', 'thn') + '<ellipse class="f" cx="' + f1(cx) + '" cy="' + f1(cy + 7) + '" rx="3.2" ry="3.8"/>';
  if (p >= .6) o += drop(f1(cx + 15), f1(cy - 20), 3) + drop(f1(cx - 3), f1(cy - 28), 2.6);
  return o; }
LT.dragArt = function (host, O) { O = O || {}; var box = el('div', 'dbox'), s = svg('0 0 360 190', 'da'), p = 0, n = O.route || 0, at = 0, gone = false, timers = [], A = [104, 26], C = [200, 0], B = [296, 26];
  host.appendChild(box); box.appendChild(s);
  function pos(i) { var t = n > 1 ? i / (n - 1) : 0, u = 1 - t; return [u * u * A[0] + 2 * t * u * C[0] + t * t * B[0], u * u * A[1] + 2 * t * u * C[1] + t * t * B[1]]; }
  function route() { var o = pth('M' + A[0] + ' ' + A[1] + 'Q' + C[0] + ' ' + C[1] + ' ' + B[0] + ' ' + B[1], 'rt'), i, q; for (i = 0; i < n; i++) { q = pos(i); o += '<circle class="rd' + (i < at ? ' was' : i === at ? ' now' : '') + '" cx="' + f1(q[0]) + '" cy="' + f1(q[1]) + '" r="' + (i === at ? 6.5 : 4.5) + '"/>'; }
    q = pos(Math.min(at, n - 1)); return o + '<path class="pln" transform="translate(' + f1(q[0]) + ' ' + f1(q[1] - 15) + ')" d="M-11 -6L12 0L-11 6L-6 0Z"/>'; }
  function wind() { var c = p > .01 ? 2 + Math.round(4 * p) : 0, ys = [58, 126, 78, 144, 44, 110], xs = [176, 200, 232, 168, 214, 246], o = '', i; for (i = 0; i < c; i++) o += '<path class="wd" style="animation-delay:' + (-i * .17).toFixed(2) + 's" d="M' + xs[i] + ' ' + ys[i] + 'h24"/>'; return o; }
  function draw() { s.innerHTML = pth('M6 172H354', 'fl') + '<rect class="door" x="16" y="30" width="62" height="142" rx="4"/>' + pth('M27 43h40v46H27zM27 101h40v58H27z', 'dl') + '<circle class="knob" cx="67" cy="95" r="4.5"/>' +
      '<g class="hole"><circle class="ho" cx="318" cy="104" r="34"/>' + pth(SPIRAL, 'sp') + '</g>' + (n ? route() : '') + wind() + (gone ? '' : '<g class="per">' + person(p) + '</g>') + '<g class="pts"></g>'; box.dataset.p = p.toFixed(2); }
  function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
  draw();
  return { el: box, p: function () { return p; }, gone: function () { return gone; },
    /* 끌려간 만큼을 바꾼다. 확 당겨진 것처럼 한 번 출렁인다 */
    set: function (v, quiet) { var g; p = clamp(v, 0, 1); gone = false; draw(); g = s.querySelector('.per'); if (g && !quiet) { try { g.animate([{ transform: 'translateX(-9px)' }, { transform: 'translateX(4px)', offset: .55 }, { transform: 'none' }], { duration: 380, easing: 'ease-out' }); } catch (e) {} } },
    /* 비행기가 다음 점으로 */
    at: function (i) { var a = pos(Math.min(at, n - 1)), b, g; at = clamp(i, 0, Math.max(0, n - 1)); draw(); b = pos(at); g = s.querySelector('.pln'); if (g && (a[0] !== b[0])) { try { g.animate([{ transform: 'translate(' + f1(a[0]) + 'px,' + f1(a[1] - 15) + 'px)' }, { transform: 'translate(' + f1(b[0]) + 'px,' + f1(b[1] - 15) + 'px)' }], { duration: 520, easing: 'ease-in-out' }); } catch (e) {} } },
    /* [넘어감]: 쏙 빨려 들어가고 꽃잎이 쏟아진다. 모두 2초 안에 끝난다 */
    fallIn: function (done) { var g = s.querySelector('.per'), fin = false, bb, ho, pts, i, e, x1, y1, xm, ym, col = ['#ff9fb2', '#ffd95e', '#ffffff', '#ff9fb2', '#6fd8ff'];
      function end() { if (fin) return; fin = true; if (done) done(); }
      DEMO.fallAt = Math.round(performance.now());
      if (g) { try { bb = g.getBBox(); g.style.transformBox = 'fill-box'; g.style.transformOrigin = 'center'; g.animate([{ transform: 'none' }, { transform: 'translate(' + f1(318 - bb.x - bb.width / 2) + 'px,' + f1(104 - bb.y - bb.height / 2) + 'px) rotate(520deg) scale(.04)' }], { duration: 430, easing: 'cubic-bezier(.6,0,.9,.4)', fill: 'forwards' }); } catch (e2) {} }
      later(function () { gone = true; p = 1; draw(); box.dataset.p = 'in'; ho = s.querySelector('.hole'); pts = s.querySelector('.pts');
        try { ho.style.transformBox = 'fill-box'; ho.style.transformOrigin = 'center'; ho.animate([{ transform: 'none' }, { transform: 'scale(1.3)' }, { transform: 'none' }], { duration: 320, easing: 'ease-out' }); } catch (e3) {}
        for (i = 0; i < 30; i++) { e = document.createElementNS(NS, 'path'); e.setAttribute('class', 'pt'); e.setAttribute('d', 'M0 0c4-7 13-7 14 0c-1 7-10 7-14 0z'); e.setAttribute('fill', col[i % col.length]); pts.appendChild(e);
          x1 = 16 + Math.random() * 300; y1 = i % 3 === 0 ? 60 + Math.random() * 90 : 150 + Math.random() * 28; xm = (318 + x1) / 2 + (Math.random() - .5) * 40; ym = Math.min(104, y1) - 26 - Math.random() * 46;
          try { e.animate([{ transform: 'translate(318px,104px) rotate(0deg) scale(.3)', opacity: 1 }, { transform: 'translate(' + f1(xm) + 'px,' + f1(ym) + 'px) rotate(' + Math.round(140 + Math.random() * 160) + 'deg) scale(1)', opacity: 1, offset: .42 }, { transform: 'translate(' + f1(x1) + 'px,' + f1(y1) + 'px) rotate(' + Math.round(300 + Math.random() * 300) + 'deg) scale(1)', opacity: 1 }], { duration: 800 + Math.random() * 350, delay: Math.random() * 200, easing: 'cubic-bezier(.2,.6,.5,1)', fill: 'both' }); } catch (e4) {} }
      }, 430);
      later(function () { DEMO.fallMs = Math.round(performance.now()) - DEMO.fallAt; end(); }, 1850); },
    destroy: function () { timers.forEach(clearTimeout); box.remove(); } }; };


})();