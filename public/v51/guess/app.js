// 뮤비 한 장면, 몇 초 만에?(디자인 11판 guess.js). 주소는 /v51/guess/, 도전장은 ?q=영상 번호.번호…&t=0.1초 단위의 초.…&n=이름&b=건 초.
//   재생기는 틀 때와 멈출 때 제목을 보여 주고 재생기는 가릴 수 없다. 그래서 문제는 유튜브가 주는 장면 그림 셋으로 내고, 정답만 공식 재생기로 튼다.
//   점수판은 없다. 가장 빠른 평균만 이 기기에 남고, 서버에는 아무것도 보내지 않는다.
import { SONGS } from './songs.js';
import { row as shotRow } from '../shot9.js';
import { leaveBy } from '../goback.js';

const $ = (s) => document.querySelector(s), G = $('#g');
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; if (t === 'button') e.type = 'button'; return e; };
const N = 10, MAX = 30, OPEN = [0, 4, 8], HINT = 13, FOUR = 19;
const DB = SONGS.map((x) => ({ id: x[0], s: x[1], a: x[2], y: x[3], k: x[4], v: x[5], p: x[6] })), byId = new Map(DB.map((x) => [x.id, x]));
let Q = new URLSearchParams(location.search), run = null, me = '';
const get = (k, d) => { try { return JSON.parse(localStorage.getItem('lt72.guess.' + k)) || d; } catch { return d; } };
const put = (k, v) => { try { localStorage.setItem('lt72.guess.' + k, JSON.stringify(v)); } catch { /* 저장할 수 없는 브라우저 */ } };
let sayT = 0;
const say = (t) => { $('#msg').textContent = t; clearTimeout(sayT); sayT = setTimeout(() => { $('#msg').textContent = ''; }, 2400); };
const norm = (s) => String(s || '').toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^0-9a-z가-힣ぁ-んァ-ヶ\u4e00-\u9fa5]/g, '');
const pic = (id, n) => 'https://i.ytimg.com/vi/' + id + '/sd' + n + '.jpg', f1 = (x) => (Math.round(x * 10 + 1e-6) / 10).toFixed(1);
// 큰 장면 그림이 없는 영상은 작은 빈 그림이 온다. 그때는 한 단계 작은 것으로
const small = (i) => { i.addEventListener('load', () => { if (i.naturalWidth && i.naturalWidth <= 120 && /\/sd/.test(i.src)) i.src = i.src.replace('/sd', '/hq'); }); return i; };
const KO = (x) => /[가-힣]/.test(x.a), old = (x) => x.y && x.y < 2012;
const rnd = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
const mix = (list, r) => { const l = list.slice(); for (let i = l.length - 1; i > 0; i -= 1) { const j = Math.floor(r() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
const today = () => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
// 한 팀에서 둘 넘게 나오지 않게
function draw(l, r, n) { const c = {}, out = [], rest = []; for (const x of mix(l, r)) { c[x.a] = (c[x.a] || 0) + 1; (c[x.a] <= 2 ? out : rest).push(x); } return out.concat(rest).slice(0, n); }
const ids = (l) => l.map((x) => x.id);
const LINES = {
  start: [['wave', '손은 입력칸에, 눈은 화면에!'], ['laugh', '틀려도 웃기면 이긴 거야'], ['glasses', '옷이랑 색을 먼저 봐']],
  two: [['heart', '아… 이 얼굴 아는데'], ['rewind', '분명히 테이프로 있는데'], ['sleep', '꿈에서 본 것 같아']],
  three: [['glasses', '마지막 장면이야. 배경을 봐'], ['laugh', '배고파지기 전에 맞혀 줘']],
  hint: [['wave', '팀 이름은 내가 알려 줄게']], four: [['heart', '넷 중에 하나야. 마음 가는 대로']],
  good: [['wave', '와, 진짜 빠르다!'], ['heart', '너 이 노래 좋아하는구나'], ['laugh', '손가락에 바퀴 달렸어?']],
  ok: [['phones', '노래까지 듣고 가자'], ['rewind', '역시 기억은 천천히 와']],
  miss: [['sleep', '괜찮아, 지금부터 알면 돼'], ['laugh', '이 노래가 너한테 반할 차례야']]
};
function pal(k) { const l = LINES[k], p = l[Math.floor(Math.random() * l.length)], w = el('div', 'pal'), i = el('img'); i.src = '/v5/lemon/' + p[0] + '.png'; i.alt = ''; w.append(i, el('p', '', p[1])); return w; }
function screen(c) { const s = el('section', c); document.body.classList.toggle('answer', c === 'ans'); G.replaceChildren(s); scrollTo(0, 0); return s; }

// ---------- 시작 ----------
function home() {
  stop();
  const s = screen('home'), d = dare(), p = el('div', 'peek'), kp = DB.filter(KO), ex = kp[today() % kp.length];
  for (const n of [1, 2, 3]) { const c = el('div', 'pc'); if (n < 3) { const i = small(el('img')); i.src = pic(ex.id, n); i.alt = ''; c.append(i); } else c.append(el('i', '', '?')); p.append(c); }
  s.append(el('h1', '', '뮤비 한 장면, 몇 초 만에?'));
  const m = el('div', 'modes');
  if (d) {
    const w = el('p', 'dare'); w.append(el('b', '', d.name || '친구'), '의 도전이에요. ' + d.ids.length + '장면 평균 ', el('b', '', f1(d.avg) + '초'), '.');
    if (d.bet) w.append(el('br'), '나는 ', el('b', '', d.bet + '초'), ' 걸릴 거래요. 정말일까요?');
    const go = el('button', 'big', '받아들이기'); go.onclick = () => play(d.ids, { dare: d }); m.append(go); s.append(w, p, m); return;
  }
  s.append(el('p', 'lead', '장면이 하나씩 열려요. 노래 이름을 적는 순간 초가 멈춰요. 정답은 뮤비로 나와요'), p);
  const a = el('button', 'big', '오늘의 열 장면'), sel = el('select'), c = {}, line = (text, act) => { const b = el('button', 'line', text); b.onclick = act; return b; };
  for (const x of DB) c[x.a] = (c[x.a] || 0) + 1;
  sel.setAttribute('aria-label', '누구의 뮤비로 할까요'); sel.append(new Option('최애 팀만', ''));
  for (const k of Object.keys(c).filter((x) => c[x] >= 3).sort((x, y) => x.localeCompare(y, 'ko'))) sel.append(new Option(k + ' ' + c[k] + '곡', k));
  a.onclick = () => play(ids(draw(kp, rnd(today()), N)), { day: today() });
  sel.onchange = () => { if (sel.value) play(ids(mix(DB.filter((x) => x.a === sel.value), Math.random).slice(0, N)), { who: sel.value }); };
  m.append(a, sel, line('아무거나 열 개', () => play(ids(draw(kp, Math.random, N)), {})));
  if (DB.length - kp.length >= N) m.append(line('팝송으로', () => play(ids(draw(DB.filter((x) => !KO(x)), Math.random, N)), {})));
  if (DB.filter(old).length >= N) m.append(line('2000년대까지 옛 노래', () => play(ids(draw(DB.filter(old), Math.random, N)), {})));
  s.append(m);
  const best = get('best', 0); if (best) s.append(el('p', 'best', '내 가장 빠른 평균 ' + f1(best) + '초'));
}
// 받은 도전장. 모르는 번호는 빼고, 셋이 안 되거나 초가 모자라면 보통 때의 첫 화면이다
function dare() {
  const all = (Q.get('q') || '').split('.').slice(0, N), secs = (Q.get('t') || '').split('.').map(Number), q = [], t = [];
  if (secs.length < all.length) return null;
  all.forEach((x, i) => { if (byId.has(x) && !q.includes(x)) { q.push(x); t.push(Math.min(MAX, Math.max(0, secs[i] / 10 || 0))); } });
  if (q.length < 3) return null;
  return { ids: q, t, avg: t.reduce((a, b) => a + b, 0) / t.length, name: (Q.get('n') || '').trim().slice(0, 12), bet: Math.min(MAX, Math.max(0, Math.round(Number(Q.get('b')) || 0))) };
}

// ---------- 문제 ----------
function play(list, o) { run = { ids: list, o, t: [], i: 0, iv: 0 }; step(); }
function stop() { if (run?.iv) clearInterval(run.iv); if (YP) { try { YP.destroy(); } catch { /* 이미 닫힘 */ } YP = null; } }
function step() {
  stop();
  const x = byId.get(run.ids[run.i]), s = screen('ask9'), top = el('div', 'top'), bar = el('div', 'bar'), fill = el('i'), sec = el('div', 'sec'), num = el('span', '', '0.0');
  fill.style.width = run.i / run.ids.length * 100 + '%'; bar.append(fill); sec.append(num, el('em', '', '초')); top.append(el('span', 'no', run.i + 1 + ' / ' + run.ids.length), bar, sec);
  let open = 0, t0 = 0, done = false, hint = 0;
  const shot = el('div', 'shot'), im = [1, 2, 3].map((n) => { const i = small(el('img')); i.alt = ''; i.src = pic(x.id, n); shot.append(i); return i; });
  const three = el('div', 'three'), th = [1, 2, 3].map((n, k) => { const b = el('button', 'pc'); b.setAttribute('aria-label', n + '번째 장면'); b.append(el('i', '', n)); b.onclick = () => { if (k < open) show(k); }; three.append(b); return b; });
  const ask = el('div', 'ask'), inp = el('input'), pass = el('button', 'line', '모르겠어'), sug = el('div', 'sug'), palBox = el('div'), look = el('div', 'look');
  inp.type = 'text'; inp.placeholder = '노래 이름이나 팀 이름'; inp.setAttribute('aria-label', '노래 이름이나 팀 이름'); inp.autocomplete = 'off'; inp.spellcheck = false;
  ask.append(inp, pass); look.append(shot, three); s.append(top, look, ask, sug, palBox); palBox.replaceChildren(pal('start'));
  const show = (k) => { im.forEach((i, j) => i.classList.toggle('on', j === k)); th.forEach((b, j) => b.setAttribute('aria-pressed', String(j === k))); };
  const unlock = () => { const k = open; open += 1; const i = small(el('img')); i.src = pic(x.id, k + 1); i.alt = ''; th[k].replaceChildren(i); show(k); if (k) palBox.replaceChildren(pal(k === 1 ? 'two' : 'three')); };
  const end = (ok) => { if (done) return; done = true; clearInterval(run.iv); const t = ok ? Math.min(MAX, (performance.now() - (t0 || performance.now())) / 1000) : MAX; run.t.push(Math.round(t * 10) / 10); answer(x, t, ok); };
  const chip = (y, plain) => {
    const b = el('button', '', y.s); if (!plain) b.append(el('small', '', y.a));
    b.onclick = () => { if (y.id === x.id || norm(y.s) === norm(x.s) && y.a === x.a) { end(true); return; } b.classList.remove('no9'); void b.offsetWidth; b.classList.add('no9'); t0 -= 2000; say('아니에요. 2초 더해요'); };
    return b;
  };
  const find = () => {
    const v = norm(inp.value); if (hint > 1 && !v) return; if (!v) { sug.replaceChildren(); return; }
    if (v === norm(x.s) || x.k.some((k) => norm(k) === v)) { end(true); return; }
    const seen = new Set(), l = DB.filter((y) => norm(y.s).includes(v) || norm(y.a).includes(v) || y.k.some((k) => norm(k).includes(v))).filter((y) => { const k = y.a + norm(y.s); return seen.has(k) ? false : seen.add(k); });
    l.sort((a, b) => (norm(b.s).indexOf(v) === 0) - (norm(a.s).indexOf(v) === 0) || a.s.localeCompare(b.s, 'ko')); sug.replaceChildren(...l.slice(0, innerWidth < 761 ? 7 : 12).map((y) => chip(y)));
  };
  inp.oninput = find; inp.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) sug.querySelector('button')?.click(); }; pass.onclick = () => end(false);
  const tick = () => {
    if (document.hidden) { t0 += 100; return; }      // 다른 창을 보는 동안에는 초가 가지 않는다
    const t = (performance.now() - t0) / 1000; num.textContent = f1(Math.min(MAX, t));
    while (open < 3 && t >= OPEN[open]) unlock();
    if (!hint && t >= HINT) { hint = 1; palBox.replaceChildren(pal('hint')); inp.placeholder = x.a + '의 노래예요'; say(x.a + '의 노래예요'); }
    if (hint === 1 && t >= FOUR) {
      hint = 2; if (!inp.value) {
        palBox.replaceChildren(pal('four')); let o = draw(DB.filter((y) => y.a === x.a && norm(y.s) !== norm(x.s)), Math.random, 3);
        if (o.length < 3) o = o.concat(draw(DB.filter((y) => y.a !== x.a), Math.random, 3 - o.length)); sug.replaceChildren(...mix(o.concat(x), Math.random).map((y) => chip(y, true)));
      }
    }
    if (t >= MAX) end(false);
  };
  const begin = () => { if (t0 || done || !s.isConnected) return; t0 = performance.now(); unlock(); if (innerWidth > 760) inp.focus(); run.iv = setInterval(tick, 100); };
  if (im[0].complete) begin(); else { im[0].addEventListener('load', begin); im[0].addEventListener('error', begin); setTimeout(begin, 2500); }
}

// ---------- 정답: 뮤비를 튼다 ----------
let YP = null, API = null;
const api = () => (API ??= new Promise((ok) => { if (window.YT?.Player) { ok(); return; } window.onYouTubeIframeAPIReady = ok; const s = el('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.append(s); }));
function answer(x, t, ok) {
  const s = screen('ans'), w = el('div', 'win'), last = run.i + 1 >= run.ids.length, d = run.o.dare;
  w.append(el('b', '', ok ? f1(t) + '초' : '아쉬워요'), el('strong', '', x.s), el('span', '', x.a + (d ? ' · ' + (d.name || '친구') + '는 ' + (d.t[run.i] >= MAX ? '못 맞혔어요' : f1(d.t[run.i]) + '초') : '')));
  const mv = el('div', 'mv'), hole = el('div'); mv.append(hole);
  const act = el('div', 'act'), n = el('button', 'big', last ? '내 기록 보기' : '다음 장면'), k = el('a', 'line', '+ 담기');
  n.onclick = () => { run.i += 1; if (last) finish(); else step(); };
  k.href = '/v51/?link=' + encodeURIComponent('https://youtu.be/' + x.id); act.append(n, k);
  if (x.v) { const g = el('a', 'line', '이 노래 무대로'); g.href = '/v51/vip/?v=' + x.v; act.append(g); }
  s.append(w, mv, act, pal(!ok ? 'miss' : t < 6 ? 'good' : 'ok')); if (innerWidth > 760) n.focus({ preventScroll: true });
  void api().then(() => { if (!hole.isConnected) return; YP = new YT.Player(hole, { width: '100%', height: '100%', videoId: x.id, playerVars: { autoplay: 1, playsinline: 1, rel: 0, start: x.p || 0, origin: location.origin }, events: { onReady: (e) => { try { e.target.setVolume(45); e.target.playVideo(); } catch { /* 닫힌 뒤 */ } } } }); });
}

// ---------- 끝: 내 기록, 친구는 몇 초? ----------
function finish() {
  stop();
  const s = screen('end'), t = run.t, avg = t.reduce((a, b) => a + b, 0) / t.length, d = run.o.dare, hit = t.filter((x) => x < MAX).length, sc = el('p', 'score', f1(avg));
  sc.append(el('em', '', '초')); s.append(el('h1', '', d ? (avg < d.avg ? '내가 더 빨라요!' : avg === d.avg ? '똑같아요!' : (d.name || '친구') + ' 승') : hit + '장면을 맞혔어요'), sc);
  if (d) { const c = el('p', 'dare'); c.append((d.name || '친구') + ' ', el('b', '', f1(d.avg) + '초')); if (d.bet) c.append(' · 내가 ' + d.bet + '초 걸릴 거라더니 진짜는 ', el('b', '', f1(avg) + '초')); s.append(c); }
  const best = get('best', 0); if (!d && t.length >= 5 && (!best || avg < best)) { put('best', avg); if (best) s.append(el('p', 'best', '내 기록을 새로 세웠어요. 전에는 ' + f1(best) + '초')); }
  const rows = el('div', 'rows');
  run.ids.forEach((id, i) => { const x = byId.get(id), r = el('div'), u = el('u'), b = el('i'); b.style.width = Math.max(3, t[i] / MAX * 100) + '%'; u.append(b); r.append(el('span', '', x.s + ' · ' + x.a), u, el('b', '', t[i] >= MAX ? '못 맞힘' : f1(t[i]))); rows.append(r); }); s.append(rows);
  const g = el('div', 'guess'), nums = el('div', 'nums'); let bet = 0; g.append(el('h2', '', '친구는 몇 초 걸릴까요?'), nums);
  for (const v of [3, 5, 8, 12, 20]) { const b = el('button', '', v + '초'); b.setAttribute('aria-pressed', 'false'); b.onclick = () => { bet = v; for (const q of nums.children) q.setAttribute('aria-pressed', String(q === b)); }; nums.append(b); }
  const send = el('button', 'big', '같은 장면으로 도전장 보내기'); send.onclick = () => void share(bet, avg); g.append(send);
  const act = el('div', 'act'), again = el('button', 'line', '다른 장면으로'); again.onclick = () => { history.replaceState(null, '', location.pathname); Q = new URLSearchParams(); home(); }; act.append(again);
  const side = el('div', 'side9'); side.append(g, shotRow(() => ({ title: '뮤비 한 장면, 몇 초 만에?', big: f1(avg), unit: '초', sub: run.ids.length + '장면 가운데 ' + hit + '장면을 맞혔어요', rows: run.ids.map((id, i) => { const x = byId.get(id); return [x.s + ' · ' + x.a, t[i] / MAX, t[i] >= MAX ? '못 맞힘' : f1(t[i])]; }), text: '뮤비 ' + run.ids.length + '장면, 나는 평균 ' + f1(avg) + '초. 너는 몇 초?', url: dareUrl(bet), file: '뮤비 맞히기 ' + f1(avg) + '초' }), say), act); s.append(side);
  void who();
}
// 도전장에 적을 내 별명. 이 기기에 로그인 표시가 있을 때만 묻는다. 못 받으면 이름 없이 보낸다
async function who() {
  try { if (me || !localStorage.getItem('lovetree.v41.login-subject')) return; const r = await fetch('/api/account/handle', { credentials: 'same-origin', headers: { accept: 'application/json' } }); if (r.ok) me = String((await r.json())?.handle || '').slice(0, 12); } catch { /* 이름 없이 */ }
}
const dareUrl = (bet) => location.origin + '/v51/guess/?q=' + run.ids.join('.') + '&t=' + run.t.map((x) => Math.round(x * 10)).join('.') + (me ? '&n=' + encodeURIComponent(me) : '') + (bet ? '&b=' + bet : '');
async function share(bet, avg) {
  const u = dareUrl(bet);
  const text = '뮤비 ' + run.ids.length + '장면, 나는 평균 ' + f1(avg) + '초.' + (bet ? ' 너는 ' + bet + '초쯤 걸릴 것 같은데?' : ' 너는 몇 초?');
  try {
    if (navigator.share && matchMedia('(pointer:coarse)').matches) await navigator.share({ title: '뮤비 한 장면, 몇 초 만에?', text, url: u });
    else { await navigator.clipboard.writeText(text + '\n' + u); say('도전장을 복사했어요. 친구에게 붙여넣어 보내세요'); }
  } catch (e) { if (e?.name !== 'AbortError') say('지금은 보내지 못했어요'); }
}
leaveBy($('#out'));
home();
