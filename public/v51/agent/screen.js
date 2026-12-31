// 에이전트의 나무와 대화창(디자인 11판 agent/app.js): 머리(mind.js)가 내보낸 걸음을 받아 그리기만 한다. 친구가 하는 말은 여기 없다.
//   대화와 가지는 이 기기에만 적는다(vip1633.agent). 회원이 나가면 다가가기의 기록과 함께 비운다.
import { fresh, hands } from './hands.js';
import { work, 받은가방, 보기말 } from './mind.js';
import { ready, BAG } from './boot.js';
import { holdGuide, afterVideo } from './guide.js';

const COLOR = {"설렘":"#ff98be","웃음":"#ffb454","뭉클":"#8aceff","멋짐":"#c3a3ff","귀여움":"#7fd69a"};
await ready;
const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));
function el(tag, cls, txt){ const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
const Q = new URLSearchParams(location.search);
const RM = matchMedia('(prefers-reduced-motion: reduce)'), PH = matchMedia('(max-width: 900px)'), DK = matchMedia('(prefers-color-scheme: dark)');
const KEY = 'vip1633.agent', app = $('#app'), view = $('#tview'), world = $('#world'), wood = $('#wood'), rosie = $('#rosie'), log = $('#log'), inp = $('#i'), quick = $('#quick'), dock = $('#dock'), screen = $('#screen');
const S = {busy: false, ask: null, pend: null, queue: [], whole: false, steps: null, stepLog: null};
const T = {pending: null, pos: {}, geo: [], u: 60, W: 0, H: 0};
const thumb = id => 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg';
const nap = ms => new Promise(res => setTimeout(res, Math.max(0, ms)));
function pic(id){ const im = el('img'); im.src = thumb(id); im.alt = ''; im.loading = 'lazy'; return im; }

let 기억 = fresh();
try { const j = JSON.parse(localStorage.getItem(KEY)); if (j && j.v === 1) 기억 = Object.assign(fresh(), j); } catch (e) {}
기억.보는중 = ''; 기억.하는중 = null;
const 친구 = {wave: ['레미', '#a87400', '#ffe04d'], heart: ['로지', '#cf4630', '#ff9480'], sleep: ['루나', '#7257dc', '#b9a8ff'], laugh: ['팡이', '#bd5a0a', '#ffb35c'], glasses: ['라임', '#5b8511', '#d6f77a'], phones: ['모니', '#1c8269', '#7fe0c8'], rewind: ['또리', '#3565cf', '#8fb8ff']}, 누구 = 친구[Q.get('who')] ? Q.get('who') : 'heart';
{ const [이름, 밝을때, 어두울때] = 친구[누구], 에게 = 이름 === '라임' ? '라임이에게' : 이름 + '에게', st = document.createElement('style'); if (누구 !== 'heart') { st.textContent = ':root{--a:' + 밝을때 + '}:root[data-mode=dark]{--a:' + 어두울때 + ';--on:#17130a}'; document.head.append(st); }
  document.title = 에게 + ' 맡기기'; rosie.setAttribute('aria-label', 이름); rosie.querySelector('img').src = '/v5/lemon/' + 누구 + '.png'; inp.placeholder = 에게 + ' 맡길 말'; }
// 회원이 바뀌는 중이면 앞 회원의 말을 다시 적지 않는다
const save = () => { if (window.VipMember?.gone) return; try { localStorage.setItem(KEY, JSON.stringify(기억)); } catch (e) {} };
const 손 = hands(기억, save), 색 = COLOR;
const site = () => { try { const t = localStorage.getItem('lt72.theme'); return t === 'dark' || t === 'light' ? t : ''; } catch (e) { return ''; } };
const setMode = () => { document.documentElement.dataset.mode = 기억.모드 || Q.get('mode') || site() || (DK.matches ? 'dark' : 'light'); };
setMode(); DK.addEventListener('change', setMode);
// 같이 물어 온 친구들이 나무 곁에 서 있다
{ const d = el('div', 'pals9'); d.setAttribute('aria-hidden', 'true'); ['wave', 'heart', 'sleep', 'laugh', 'glasses', 'phones', 'rewind'].filter(k => k !== 누구).forEach((k, i) => { const n = el('i'); n.style.setProperty('--i', i); n.style.backgroundImage = 'url(/v51/agent/pal/' + k + '-' + ['hi', 'smile', 'stick'][i % 3] + '.webp)'; d.append(n); }); $('#tbox').append(d); }
$('#tname').textContent = '말하는 대로 자라는 나무';

// ── 트리 ─────────────────────────────────────────
const limbs = () => 기억.가지.concat(T.pending ? [T.pending] : []);
const moOf = id => $$('.mo', world).filter(b => b.dataset.id === id)[0];
function layout(){
  const W = Math.max(300, view.clientWidth), ph = PH.matches, vh = view.clientHeight || 0, full = ph ? Math.max(380, app.clientHeight - 128) : (vh || 600), half = W / 2;
  const u = Math.round(Math.max(46, Math.min(ph ? 56 : 104, /* 가지가 적을 때는 나무를 크게(들판이 비어 보이지 않게) */ !ph && limbs().length < 3 ? (full - 150) / 4.8 : (full - 288) / 6.1 * (ph ? .94 : .8), (half - 48) / (ph ? 3 : 4.2))));
  const tw = Math.max(5, u * .1), start = tw + 10 + u / 2;
  const maxCols = ph ? 3 : Math.max(3, Math.floor((half - 8 - start - u / 2) / (u * 1.16) + 1.001));
  const stepX = ph ? Math.max(u + 3, (half - 8 - start - u / 2) / 2) : u * 1.16;
  const geo = [], rel = {}, up = [u * .5, u * .5 + (u + 56) * .5];
  limbs().forEach((lb, i) => {
    const sd = i % 2, dir = sd ? 1 : -1, n = lb.items.length, two = n > maxCols, cols = two ? Math.ceil(n / 2) : Math.max(1, n);
    const dip = Math.round(u * .24), yc = up[sd] + (two ? u + 46 : dip + 34); up[sd] = yc + u + 22;
    const len = start + (cols - 1) * stepX + u / 2 + 6, rise = Math.min(16, len * .06);
    lb.items.forEach((it, k) => { const c = two ? Math.floor(k / 2) : k, bot = two && k % 2 === 1, x = start + c * stepX; rel[it.id] = {x: dir * x, up: yc + rise * x / len + (bot ? -(u / 2 + 9) : u / 2 + 6)}; });
    geo.push({id: lb.id, dir: dir, yc: yc, len: len, rise: rise, two: two, name: lb.이름, pend: !!lb.pending, items: lb.items, labUp: yc - (two ? u + 20 : dip + 8), start: start});
  });
  const topUp = Math.max(up[0], up[1]) - 6, rs = Math.max(56, Math.round(u * 1.12)); const most = topUp + rs * .95;
  const groundH = u * .45 + 22, H = Math.max(vh, Math.ceil(groundH + most + 24)), gy = H - groundH;
  T.W = W; T.H = H; T.u = u; T.cx = half; T.gy = gy; T.tw = tw; T.geo = geo; T.topY = gy - topUp; T.rs = rs; T.pos = {};
  Object.keys(rel).forEach(id => { T.pos[id] = {x: half + rel[id].x, y: gy - rel[id].up}; });
  T.seat = {x: half, y: gy - topUp - rs * .42};
}
function place(e, x, y){ e.style.transform = 'translate(' + (x - T.u / 2) + 'px,' + (y - T.u / 2) + 'px)'; }
function drawTree(o){
  o = o || {}; const prevH = T.H, st = view.scrollTop; layout();
  const u = T.u, cx = T.cx, gy = T.gy, ty = T.topY, bw = u * .2, tw = T.tw, cols = Object.keys(색).map(k => 색[k]);
  world.style.width = T.W + 'px'; world.style.height = T.H + 'px'; world.style.setProperty('--u', u + 'px'); world.style.setProperty('--rs', T.rs + 'px');
  wood.setAttribute('width', T.W); wood.setAttribute('height', T.H); wood.setAttribute('viewBox', '0 0 ' + T.W + ' ' + T.H);
  let s = '<ellipse class="gr" cx="' + cx + '" cy="' + (gy + 8) + '" rx="' + Math.min(T.W * .46, u * 4.4) + '" ry="' + u * .26 + '"/>';
  s += '<path class="tr" d="M' + (cx - bw) + ',' + gy + ' C' + (cx - bw * .4) + ',' + (gy - u) + ' ' + (cx - tw) + ',' + (ty + u) + ' ' + (cx - tw * .6) + ',' + ty + ' L' + (cx + tw * .6) + ',' + ty + ' C' + (cx + tw) + ',' + (ty + u) + ' ' + (cx + bw * .4) + ',' + (gy - u) + ' ' + (cx + bw) + ',' + gy + ' Z"/>';
  const fl = (x, y, r, c) => { let t = '<g class="fl" style="fill:' + c + '">'; for (let k = 0; k < 5; k++) { const a = (k * 72 - 90) * Math.PI / 180; t += '<circle cx="' + (x + Math.cos(a) * r * .62).toFixed(1) + '" cy="' + (y + Math.sin(a) * r * .62).toFixed(1) + '" r="' + (r * .5).toFixed(1) + '"/>'; } return t + '</g><circle class="fc" cx="' + x + '" cy="' + y + '" r="' + (r * .3).toFixed(1) + '"/>'; }; // 꽃잎 다섯 장
  T.geo.forEach(g => {
    if (g.pend) return; const y = gy - g.yc, x1 = cx + g.dir * g.len;
    s += '<path class="lm' + (o.grow === g.id ? ' grow' : '') + '" pathLength="1" d="M' + cx + ',' + (y + u * .24) + ' Q' + (cx + g.dir * g.len * .3) + ',' + (y + 3) + ' ' + x1 + ',' + (y - g.rise) + '"/>';
    s += '<ellipse class="lf" cx="' + (x1 + g.dir * u * .1) + '" cy="' + (y - g.rise - u * .05) + '" rx="' + u * .13 + '" ry="' + u * .06 + '" transform="rotate(' + (g.dir > 0 ? -28 : 28) + ' ' + x1 + ' ' + (y - g.rise) + ')"/>';
    g.items.forEach((it, k) => { if (k % 2 === 0) { const p = T.pos[it.id], c = 'var(--a)'; s += fl(p.x + g.dir * u * .62, gy - g.yc - g.rise * .5 + (k % 4 ? 4 : -3), u * .1, c); } });
  });
  [[0, -.16, .13], [-.34, .02, .1], [.36, .0, .11], [-.17, -.4, .09], [.2, -.38, .1], [-.52, .24, .08], [.54, .22, .09], [0, .3, .08]].forEach((q, i) => { s += fl(cx + q[0] * u, ty + q[1] * u, q[2] * u, cols[i % cols.length]); });
  wood.innerHTML = s;
  $$('.mo,.lab', world).forEach(e => e.remove());
  T.geo.forEach(g => {
    if (g.pend) return;
    g.items.forEach((it, k) => {
      const b = el('button', 'mo' + (it.세로 ? ' tall' : '') + ' ro' + (기억.막힌[it.id] ? ' blk' : '') + (o.hide && o.hide[it.id] ? ' hid' : '') + (o.pop === g.id ? ' pop' : '')), p = T.pos[it.id];
      b.type = 'button'; b.dataset.id = it.id; b.dataset.g = g.id; b.setAttribute('aria-label', it.제목 + (it.느낌 ? ' · ' + it.느낌 : '')); b.title = it.제목; b.style.setProperty('--i', k);
      if (it.느낌 && 색[it.느낌]) b.style.setProperty('--c', 색[it.느낌]);
      if (기억.보는중 === it.id) b.classList.add('on');
      b.append(pic(it.id)); place(b, p.x, p.y); world.append(b);
    });
    const lab = el('p', 'lab ro', g.name), off = g.start - u / 2;
    lab.style.top = (gy - g.labUp) + 'px'; if (g.dir > 0) lab.style.left = (cx + off) + 'px'; else lab.style.right = (T.W - cx + off) + 'px';
    world.append(lab);
  });
  $$('.gh', world).forEach(gh => { const p = T.pos[gh.dataset.id]; if (p) place(gh, p.x, p.y); });
  if (prevH && T.H !== prevH) view.scrollTop = st + (T.H - prevH);
  if (!S.busy || o.seat) rosieTo(T.seat.x, T.seat.y, 0);
  if (S.whole) setWhole(true);
  $('#fit').hidden = !(S.whole || T.H > view.clientHeight + 6) || view.clientHeight < 120;
}
function rosieTo(x, y, ms){ T.rx = x; T.ry = y; rosie.style.setProperty('--ms', (RM.matches ? 0 : ms) + 'ms'); rosie.style.transform = 'translate(' + (x - T.rs / 2) + 'px,' + (y - T.rs / 2) + 'px)'; return nap(ms); }
function focusY(y){ if (S.whole) return; const top = Math.max(0, Math.min(T.H - view.clientHeight, y - view.clientHeight * .45)); view.scrollTo({top: top, behavior: RM.matches ? 'auto' : 'smooth'}); }
function setWhole(on){ S.whole = on; const z = on ? Math.min(1, view.clientHeight / T.H) : 1; world.style.zoom = z < 1 ? z : ''; world.classList.toggle('whole', on && z < 1 && PH.matches); world.classList.toggle('far', on && z < .93); const f = $('#fit'); f.setAttribute('aria-pressed', on ? 'true' : 'false'); if (on) view.scrollTop = 0; }
function ring(p){ $('.rp', rosie).style.strokeDashoffset = 289 * (1 - Math.max(0, Math.min(1, p))); }
function clearWork(){ T.pending = null; $$('.gh', world).forEach(e => e.remove()); drawTree({seat: true}); }
function ghost(it, x, y){ const g = el('div', 'gh' + (it.세로 ? ' tall' : '')); g.dataset.id = it.id; g.append(pic(it.id)); place(g, x, y); world.append(g); return g; }
const ghostOf = id => $$('.gh', world).filter(g => g.dataset.id === id)[0];
async function act(a){
  if (!a) return nap(420);
  if (RM.matches) { if (a.k === 'bring') T.pending = {id: 'pend', 이름: '', items: a.items, pending: true}; else if (a.k === 'drop' && T.pending) T.pending.items = T.pending.items.filter(x => a.ids.indexOf(x.id) < 0); return nap(350); }
  if (a.k === 'bring') {
    T.pending = {id: 'pend', 이름: '', items: a.items, pending: true}; drawTree(); const g = T.geo[T.geo.length - 1]; focusY(T.gy - g.yc); await nap(380);
    const edge = g.dir > 0 ? T.W + T.u : -T.u;
    for (const it of a.items) { const p = T.pos[it.id]; await rosieTo(g.dir > 0 ? T.W - T.rs * .4 : T.rs * .4, p.y, 150); const gh = ghost(it, edge, p.y); gh.getBoundingClientRect(); place(gh, p.x, p.y); await rosieTo(p.x, p.y - T.u * .8, 250); }
  } else if (a.k === 'drop') {
    for (const g of $$('.gh', world)) { const p = T.pos[g.dataset.id]; if (p) await rosieTo(p.x, p.y - T.u * .8, 90); g.classList.add('seen'); }
    if (a.ids.length && T.pending) { a.ids.forEach(id => { const g = ghostOf(id); if (g) g.classList.add('fall'); }); T.pending.items = T.pending.items.filter(x => a.ids.indexOf(x.id) < 0); await nap(480); $$('.gh.fall', world).forEach(e => e.remove()); drawTree(); await nap(280); } else await nap(260);
  } else if (a.k === 'measure') {
    for (const id of a.ids) { const g = ghostOf(id), p = T.pos[id]; if (!g || !p) continue; rosieTo(p.x, p.y - T.u * .8, 100); g.classList.add('tick'); await nap(120); } await nap(260);
  } else await nap(420);
}
async function plant(id){
  const had = $$('.gh', world).length > 0; T.pending = null;
  const g0 = 기억.가지.filter(x => x.id === id)[0]; if (!g0) { drawTree({seat: true}); return; }
  if (RM.matches) { $$('.gh', world).forEach(e => e.remove()); drawTree({seat: true}); return; }
  const keep = {}; g0.items.forEach(x => { keep[x.id] = 1; });
  drawTree({grow: id, hide: had ? keep : null, pop: had ? '' : id});
  const g = T.geo.filter(x => x.id === id)[0]; focusY(T.gy - g.yc - T.u);
  if (had) { $$('.gh', world).forEach(gh => { const p = T.pos[gh.dataset.id]; if (keep[gh.dataset.id] && p) { gh.classList.add('set'); place(gh, p.x, p.y); } else gh.classList.add('fall'); }); await nap(620); $$('.gh', world).forEach(e => e.remove()); $$('.mo.hid', world).forEach(b => b.classList.remove('hid')); }
  else await nap(420 + g0.items.length * 90);
  await rosieTo(T.seat.x, T.seat.y, 420); rosie.classList.add('hop'); setTimeout(() => rosie.classList.remove('hop'), 750);
}

// ── 지금 보는 순간 (유튜브는 여기 하나뿐) ─────────
const P = {yt: null, api: null, cur: null, timer: 0, segEnd: false};
const itemOf = id => 손.찾기(id);
function loadYT(){ if (!P.api) P.api = new Promise(res => { if (window.YT && YT.Player) { res(); return; } window.onYouTubeIframeAPIReady = res; const s = el('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.append(s); }); return P.api; }
function killPlayer(){ clearInterval(P.timer); if (P.yt) { try { P.yt.destroy(); } catch (e) {} P.yt = null; } }
function onYT(e){
  const c = P.cur; if (!c) return; if (e.data === 1) P.segEnd = false;
  if (e.data === 2 && c.초 && !P.segEnd) { let t = 0; try { t = P.yt.getCurrentTime(); } catch (x) {} if (t > 1) side({명령: '멈춤', id: c.id, 초: t}); }
  if (e.data === 0 && c.초 && 기억.멈춘곳[c.id] != null) { delete 기억.멈춘곳[c.id]; save(); refreshLists(); }
}
async function openMoment(id, o){
  o = o || {}; const it = itemOf(id); if (!it) return; P.cur = it; 기억.보는중 = id;
  if (dock.hidden) holdGuide(); dock.hidden = false; app.classList.add('docked'); dock.classList.toggle('tall', !!it.세로); screen.className = it.세로 ? 'tall' : 'wide';
  $('#dt').textContent = it.제목; const f = $('#dfeel'); f.hidden = !it.느낌; if (it.느낌) { f.textContent = it.느낌; f.style.setProperty('--c', 색[it.느낌]); }
  $('#dnote').textContent = o.note || '';
  $('#dyt').href = 'https://www.youtube.com/watch?v=' + id + (it.시작 ? '&t=' + it.시작 + 's' : '');
  relayout(); { const p = T.pos[id]; if (p) focusY(p.y); } // 보는 순간이 트리에서도 보이게
  if (o.still || 기억.막힌[id]) { killPlayer(); screen.textContent = ''; const im = el('img', 'still'); im.src = thumb(id); im.alt = ''; screen.append(im); return; }
  if (!P.yt) { screen.textContent = ''; const im = el('img', 'still'); im.src = thumb(id); im.alt = ''; screen.append(im); } // 재생기가 올 때까지는 사진
  await loadYT(); if (P.cur !== it) return;
  const start = it.초 && 기억.멈춘곳[id] != null ? 기억.멈춘곳[id] : (it.시작 || 0); P.segEnd = false;
  P.quiet = !!o.quiet; // 로지가 스스로 틀 때는 소리를 끄고, 내가 눌러 틀 때만 소리가 난다
  if (P.yt && P.yt.loadVideoById) { try { if (P.quiet) P.yt.mute(); else P.yt.unMute(); } catch (x) {} P.yt.loadVideoById({videoId: id, startSeconds: start}); }
  else { screen.innerHTML = '<div id="yt"></div>'; P.yt = new YT.Player($('#yt'), {width: '100%', height: '100%', videoId: id, playerVars: {start: start, autoplay: 1, playsinline: 1, rel: 0, origin: location.origin, mute: P.quiet ? 1 : 0}, events: {onReady: e => { try { if (P.quiet) e.target.mute(); e.target.playVideo(); } catch (x) {} }, onStateChange: onYT, onError: e => { if (!P.cur) return; const c = e && e.data; side({명령: c === 100 || c === 101 || c === 150 ? '막힘' : '안틀림', id: P.cur.id}); }}}); }
  clearInterval(P.timer);
  P.timer = setInterval(() => { const c = P.cur; if (!P.yt || !c || !c.끝 || !P.yt.getCurrentTime) return; try { if (P.yt.getPlayerState() === 1 && P.yt.getCurrentTime() >= c.끝) { P.segEnd = true; P.yt.pauseVideo(); } } catch (e) {} }, 250);
}
function closeDock(resume){ killPlayer(); screen.textContent = ''; dock.hidden = true; app.classList.remove('docked'); P.cur = null; 기억.보는중 = ''; relayout(); afterVideo(resume); }
async function side(o){ // 영상에서 생긴 일(멈춤 · 막힘)을 머리에 알리고, 돌아온 걸음만 그린다
  const gen = work(o, 기억, 손);
  for (;;) { const r = await gen.next(); if (r.done) break; const st = r.value; if (st.t === 'note') $('#dnote').textContent = st.text; else if (st.t === 'play') openMoment(st.id, {note: st.note, quiet: P.quiet}); else if (st.t === 'still') openMoment(st.id, {still: true, note: st.note}); else if (st.t === 'say') bubble('ro', st.text, true); }
  save(); refreshLists(); $$('.mo', world).forEach(b => { if (기억.막힌[b.dataset.id]) b.classList.add('blk'); });
}
let rzT = 0;
function relayout(){ drawTree(); }

// ── 말 ───────────────────────────────────────────
function scrollLog(){ log.scrollTop = log.scrollHeight; }
function remember(e){ 기억.대화.push(e); if (기억.대화.length > 90) 기억.대화.splice(0, 기억.대화.length - 90); }
function bubble(who, text, keep){ const b = el('div', 'b ' + who, text); log.append(b); if (who === 'ro') $('#peek').textContent = text; scrollLog(); if (keep) remember({w: who, text: text}); return b; }
function setQuick(opts){ quick.textContent = ''; (opts || []).forEach(t => { const b = el('button', 'q', t); b.type = 'button'; b.onclick = () => submit(t); quick.append(b); }); quick.hidden = !(opts && opts.length); scrollLog(); }
function doneSteps(){ if (S.steps) $$('li', S.steps).forEach(li => { li.className = 'ok'; }); }
function addStep(text){ if (!S.steps) { S.steps = el('ol', 'steps'); log.append(S.steps); S.stepLog = {w: 'steps', list: []}; remember(S.stepLog); } doneSteps(); S.steps.append(el('li', 'now', text)); S.stepLog.list.push(text); $('#peek').textContent = text; scrollLog(); }
function btn(b){
  if (b.주소) { const a = el('a', 'btn' + (b.세게 ? ' pri' : ''), b.글); a.href = b.주소; if (!/^tel:/.test(b.주소)) { a.target = '_blank'; a.rel = 'noopener'; } return a; }
  const x = el('button', 'btn' + (b.세게 ? ' pri' : ''), b.글); x.type = 'button';
  x.onclick = () => { if (b.명령) command(b.명령); };
  return x;
}
function rowsCard(st){
  const c = el('div', 'card'); if (st.제목) c.append(el('b', 'ct', st.제목)); if (st.큰) c.append(el('strong', 'big', st.큰));
  (st.줄 || []).forEach(r => {
    const d = el('div', 'row'), m = el('div', 'rm'); if (r.머리) d.append(el('span', 'rh', r.머리));
    m.append(el('span', 'rt', r.글)); if (r.둘째) m.append(el('span', 'r2', r.둘째)); d.append(m);
    if (r.단추) d.append(btn(r.단추));
    if (r.작게) { const sm = el('small', '', r.작게); sm.style.gridColumn = '1/-1'; d.append(sm); }
    c.append(d);
  });
  if (!(st.줄 || []).length && st.빈) c.append(el('p', 'soft', st.빈));
  if (st.단추) { const bx = el('div', 'cb'); st.단추.forEach(b => bx.append(btn(b))); c.append(bx); }
  return c;
}
function listCard(st){
  const g = 기억.가지.filter(x => x.id === st.가지)[0], c = el('div', 'card list'); c.dataset.g = st.가지; if (!g) { c.hidden = true; return c; }
  c.append(el('b', 'ct', g.이름));
  g.items.forEach(it => { const b = el('button', 'li'), th = el('span', 'th' + (it.세로 ? ' tall' : '')); b.type = 'button'; th.append(pic(it.id)); b.append(th, el('span', 'lt', it.제목)); const meta = [it.초 ? 손.말.시계(it.초) : '', 기억.멈춘곳[it.id] != null ? 손.말.시계(기억.멈춘곳[it.id]) + ' 에서 멈춤' : '', 기억.막힌[it.id] ? '유튜브에서만 틀어져' : ''].filter(Boolean).join(' · '); if (meta) b.append(el('span', 'lm2', meta)); b.onclick = () => openMoment(it.id); c.append(b); });
  return c;
}
function refreshLists(){ $$('.card.list', log).forEach(c => { const n = listCard({가지: c.dataset.g}); c.replaceWith(n); }); }
function card(st){ const c = (st.k === 'list' ? listCard : rowsCard)(st); if (st.자리) c.dataset.slot = st.자리; return c; }
function addCard(st, old){
  const c = card(st), was = st.자리 ? $('[data-slot="' + st.자리 + '"]', log) : null;
  if (was) { was.replaceWith(c); if (!old) { for (let i = 기억.대화.length - 1; i >= 0; i--) if (기억.대화[i].w === 'card' && 기억.대화[i].st.자리 === st.자리) { 기억.대화[i].st = st; break; } } }
  else { log.append(c); if (!old) remember({w: 'card', st: st}); }
  scrollLog(); return c;
}
function ask(st){
  bubble('ro', st.text, true); doneSteps();
  setQuick(st.opts);
  if (S.pend) { const p = S.pend; S.pend = null; setQuick(null); return Promise.resolve({답: p}); } // 일하는 동안 넣은 말이 있으면 그 말이 답이다
  return new Promise(res => { S.ask = {res: res, st: st}; });
}
async function draw(st){
  if (st.p != null) ring(st.p);
  switch (st.t) {
    case 'echo': bubble('ro', st.text, true); S.steps = null; rosie.classList.add('work'); ring(.04); await nap(380); break;
    case 'step': addStep(st.text); await act(st.act); break;
    case 'say': bubble('ro', st.text, true); setQuick(st.opts); await nap(260); break;
    case 'card': addCard(st); await nap(220); break;
    case 'plant': await plant(st.id); refreshLists(); break;
    case 'redraw': if (st.gone && !RM.matches) { $$('.mo', world).forEach(b => { if (b.dataset.g === st.gone) b.classList.add('fall'); }); await nap(450); } drawTree({seat: true}); refreshLists(); break;
    case 'clear': clearWork(); break;
    case 'play': openMoment(st.id, {note: st.note, quiet: false}); await nap(300); break;
    case 'reset': resetAll(); break;
    case 'look': setMode(); break;
    case 'ask': return await ask(st);
  }
}
function endWork(){
  doneSteps(); S.steps = null; rosie.classList.remove('work'); ring(0);
  if (T.pending || $('.gh', world)) clearWork(); else rosieTo(T.seat.x, T.seat.y, 300);
  rosie.classList.add('hop'); setTimeout(() => rosie.classList.remove('hop'), 750);
}
async function run(말){
  S.busy = true; let v; const gen = work(말, 기억, 손);
  try { for (;;) { const r = await gen.next(v); v = undefined; if (r.done) break; v = await draw(r.value); if (!v && S.pend && r.value.t === 'step') { v = {말: S.pend}; S.pend = null; } } } catch (e) { console.error(e); }
  S.busy = false; endWork(); save();
  const nx = S.pend || S.queue.shift(); S.pend = null; if (nx) run(nx);
}
function command(o){ if (S.busy) S.queue.push(o); else run(o); }
function submit(text){
  text = String(text || '').trim(); if (!text) { inp.focus(); return; }
  bubble('me', text, true); setQuick(null); inp.value = '';
  if (S.ask) { const a = S.ask; S.ask = null; a.res({답: text}); return; }
  if (S.busy) { S.pend = text; return; }
  run(text);
}
function resetAll(){ // 처음부터 다시: 대화 · 맡긴 일 · 새 가지를 지운다(밝기만 남김)
  closeDock(); const 모드 = 기억.모드, f = fresh(); Object.keys(기억).forEach(k => { delete 기억[k]; }); Object.assign(기억, f, {모드: 모드}); 기억.하는중 = null;
  log.textContent = ''; S.steps = null; S.stepLog = null; setQuick(null); $('#peek').textContent = ''; T.pending = null; $$('.gh', world).forEach(e => e.remove()); if (S.whole) setWhole(false);
  drawTree({seat: true}); view.scrollTop = 0; save(); hint();
}
function restore(){
  기억.대화.forEach(e => { if (e.w === 'me' || e.w === 'ro') { log.append(el('div', 'b ' + e.w, e.text)); if (e.w === 'ro') $('#peek').textContent = e.text; } else if (e.w === 'steps') { const ol = el('ol', 'steps'); e.list.forEach(t => ol.append(el('li', 'ok', t))); log.append(ol); } else if (e.w === 'card') { try { addCard(e.st, true); } catch (x) {} } });
  $$('.b', log).forEach(b => { b.style.animation = 'none'; }); $$('.card', log).forEach(b => { b.style.animation = 'none'; }); scrollLog();
}

// ── 누르기 · 창 크기 · 글쇠판 ─────────────────────
$('#f').addEventListener('submit', e => { e.preventDefault(); submit(inp.value); });
// 마이크: 누를 때만 듣는다. 브라우저가 받아 적어 준 글만 칸에 넣고, 소리는 우리 서버로 보내거나 남기지 않는다
{ const SR = window.SpeechRecognition || window.webkitSpeechRecognition, m = $('#mic');
  if (m && SR && isSecureContext) { m.hidden = false; let r = null, cancel = false;
    const off = () => { m.setAttribute('aria-pressed', 'false'); r = null; cancel = false; };
    const lang = () => { const k = String((typeof Lang === 'object' && Lang.now) || document.documentElement.lang || 'ko').slice(0, 2).toLowerCase(); return ({ko:'ko-KR',en:'en-US',ja:'ja-JP',es:'es-ES',pt:'pt-BR',th:'th-TH'})[k] || k + '-' + k.toUpperCase(); };
    const shut = () => { if (cancel || !r) return; cancel = true; const x = r; try { (x.abort || x.stop).call(x); } catch (e) { if (r === x) off(); } };
    m.onclick = () => {
      if (r) { const x = r; try { x.stop(); } catch (e) { if (r === x) off(); } return; }
      let rec; try { rec = r = new SR(); } catch (e) { return; }
      cancel = false; rec.lang = lang(); rec.interimResults = true; m.setAttribute('aria-pressed', 'true'); let t = '';
      rec.onresult = e => { if (r !== rec) return; let s = ''; try { s = Array.from(e.results).map(x => x[0] && x[0].transcript || '').join(''); } catch (x) {} if (s) { t = s; inp.value = t; } };
      rec.onerror = () => {};
      rec.onend = () => { if (r !== rec) return; const was = cancel; off(); if (was) return; if (t) submit(t); };
      try { rec.start(); } catch (e) { if (r === rec) off(); }
    };
    addEventListener('pagehide', shut); document.addEventListener('visibilitychange', () => { if (document.hidden) shut(); });
  } else if (m) m.hidden = true;
}
world.addEventListener('click', e => { const b = e.target.closest('.mo'); if (!b) return; if (S.whole && PH.matches) return; openMoment(b.dataset.id); });
$('#dx').addEventListener('click', () => closeDock(true));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !dock.hidden) closeDock(true); });
$('#fit').addEventListener('click', e => { e.stopPropagation(); setWhole(!S.whole); if (!S.whole) drawTree(); });
$('#grip').addEventListener('click', () => { const down = app.classList.toggle('down'); $('#grip').setAttribute('aria-expanded', down ? 'false' : 'true'); $('#grip').setAttribute('aria-label', down ? '말 올리기' : '말 내리기'); relayout(); scrollLog(); });
let pressT = 0, longP = false;
rosie.addEventListener('pointerdown', () => { longP = false; clearTimeout(pressT); pressT = setTimeout(() => { longP = true; command({명령: '일목록'}); }, 600); });
['pointerup', 'pointerleave', 'pointercancel'].forEach(k => rosie.addEventListener(k, () => clearTimeout(pressT)));
rosie.addEventListener('click', e => { e.stopPropagation(); if (longP) return; if (app.classList.contains('down')) $('#grip').click(); inp.focus(); });

rosie.addEventListener('contextmenu', e => e.preventDefault());
function vv(){ const h = window.visualViewport ? visualViewport.height : innerHeight; document.documentElement.style.setProperty('--vh', h + 'px'); if (window.visualViewport) app.style.top = visualViewport.offsetTop + 'px'; }
function onSize(){ vv(); clearTimeout(rzT); rzT = setTimeout(() => { relayout(); scrollLog(); }, 80); }
addEventListener('resize', onSize); if (window.visualViewport) { visualViewport.addEventListener('resize', onSize); visualViewport.addEventListener('scroll', vv); }
// ── 처음 ─────────────────────────────────────────
vv(); drawTree({seat: true}); view.scrollTop = 0; restore();
if (!PH.matches) inp.focus();
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (!S.busy) drawTree({seat: true}); });
setTimeout(loadYT, 1500); // 재생기는 누를 때 만들고, 재생기 틀만 미리 받아 둔다
const HINT = inp.placeholder; let hintN = 0; // 빈 말 줄의 보기: 처음에는 3초마다 바뀐다
function hint(){ const first = !기억.대화.some(e => e.w === 'me' && e.text.length > 4); inp.placeholder = first ? 보기말[hintN++ % 보기말.length] : HINT; }
hint(); setInterval(() => { if (!inp.value) hint(); }, 3000);
// 들판에서 왔으면 친구들이 물어 온 것부터 건다
const bag = (() => { if (!Q.get('bag')) return null; try { const b = JSON.parse(sessionStorage.getItem(BAG)); sessionStorage.removeItem(BAG); return b && b.q && b.up && b.up.length ? b : null; } catch (e) { return null; } })();
if (bag) { 받은가방(bag); submit(bag.q); }
else if (Q.get('q')) submit(Q.get('q'));
else run({명령: '처음'});
// 회원이 바뀌면 새로 열릴 때까지 멈춘다. 손님이 로그인해 앞의 기억이 돌아왔으면 다시 읽는다
window.vip = { stop: closeDock, tell: (t) => bubble('ro', t), veil: () => { const was = P.cur; closeDock(); return () => { if (was) openMoment(was.id, {quiet: true}); }; } };
