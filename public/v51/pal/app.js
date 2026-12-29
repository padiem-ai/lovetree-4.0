// 말 놀이 둘(디자인 11판 pal.js). 주소는 /v51/pal/ 과 /v51/pal/?m=who, 친구가 보낸 결과는 ?r=친구.
//   이 말, 누구한테 끌려?: 이름과 얼굴을 가리고 말만 보고 열 번 고르면 단짝이 나온다. 친구마다 나온 횟수가 비슷하게 섞고, 나온 것에 견줘 얼마나 골랐는지로 정한다.
//   이 말, 누가 했을까?: 자막으로 확인한 말만 쓴다. 고르면 그 자리에서 공식 재생기로 그 장면이 나오고, 끝나면 같은 문제를 친구에게 보낸다.
//   서버에 적는 것은 끝에 나온 단짝 하나뿐이고 회원만 적는다. 여러 사람의 수는 서버가 켜지고 다섯 명이 넘을 때만 보인다.
import { CLIPS, ASKS, PALS } from './words.js';
import { SAYS } from './says.js';
import { row as shotRow } from '../shot9.js';
import { leaveBy } from '../goback.js';
import { call } from '../vip/post9.js';

const N = 10, IDS = Object.keys(PALS), box = document.getElementById('pal');
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const mix = (list) => { const l = list.slice(); for (let i = l.length - 1; i > 0; i -= 1) { const k = Math.floor(Math.random() * (i + 1)); [l[i], l[k]] = [l[k], l[i]]; } return l; };
const read = (k, d) => { try { return JSON.parse(localStorage.getItem('lt72.' + k)) ?? d; } catch { return d; } };
const keep = (k, v) => { try { localStorage.setItem('lt72.' + k, JSON.stringify(v)); } catch { /* 저장할 수 없는 브라우저 */ } };
const seenOf = (k) => { const v = read(k, []); return Array.isArray(v) ? v : []; };
const button = (cls, text, act) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = act; return b; };
// 자판으로 고른 사람은 다음 장면에서도 단추에 서 있는다
const put = (node, keyed) => { box.replaceChildren(node); if (keyed) node.querySelector('a[href],button')?.focus({ preventScroll: true }); };
const keyed = () => !!document.activeElement?.matches?.('button:focus-visible');

// ---------- 이 말, 누구한테 끌려? ----------
let clips = false, seen = {}, won = {}, rows = [], at = 0, lock = false;
// 안 나온 질문부터. 다 돌면 처음부터 다시
function fresh(list, key) { const old = seenOf(key), l = list.filter((r) => !old.includes(r[0])); if (l.length < N) { keep(key, []); return list.slice(); } return l; }
function used(key, list) { keep(key, [...new Set([...seenOf(key), ...list.map((r) => r[0])])]); }
function deal() {
  const turn = Number(read('palTurn', 0)) || 0, count = Object.fromEntries(IDS.map((k) => [k, 0])), out = [];
  clips = turn % 2 === 1; keep('palTurn', clips ? 2 : 1);
  if (!clips) {
    for (const r of mix(fresh(ASKS, 'palW')).slice(0, N)) {
      const three = mix(r[1]).sort((a, b) => count[a[0]] - count[b[0]]).slice(0, 3);
      for (const x of three) count[x[0]] += 1;
      out.push([r[0], mix(three)]);
    }
    used('palW', out); return out;
  }
  const left = mix(fresh(CLIPS, 'palR')), load = (r) => r[1].reduce((n, x) => n + count[x[0]] ** 2, 0);
  while (out.length < N && left.length) { left.sort((a, b) => load(a) - load(b)); const r = left.shift(); for (const x of r[1]) count[x[0]] += 1; out.push([r[0], mix(r[1])]); }
  used('palR', out); return mix(out);
}
function start() { const k = keyed(); drop(); document.body.classList.remove('film9'); history.replaceState(null, '', location.pathname); at = 0; lock = false; seen = Object.fromEntries(IDS.map((x) => [x, 0])); won = { ...seen }; rows = deal(); ask(k); }
const bar = (part) => { const b = el('div', 'bar'), f = el('i'); f.style.width = part * 100 + '%'; b.append(f); return b; };
function ask(k) {
  const r = rows[at], s = el('section', 'ask');
  s.append(bar(at / N), el('p', 'no', at + 1 + ' / ' + N), el('h1', '', clips ? '끌리는 말 하나만' : r[0]), el('p', 'on', clips ? r[0] : '누구 대답이 끌려?'));
  for (const x of r[1]) {
    const b = button('say', x[1], () => {
      if (lock) return; lock = true; const by = keyed();
      for (const y of r[1]) seen[y[0]] += 1; won[x[0]] += 1; b.classList.add('pick');
      setTimeout(() => { lock = false; at += 1; if (at < N) ask(by); else end(by); }, 330);
    });
    s.append(b);
  }
  put(s, k);
}
function end(k) { const rank = IDS.map((x) => [x, (won[x] + 0.3) / (seen[x] + 1), won[x]]).sort((a, b) => b[1] - a[1] || b[2] - a[2]); show(rank[0][0], rank[1][0], false, k); }
const withTo = (name) => name + ((name.charCodeAt(name.length - 1) - 44032) % 28 > 0 ? '으로' : '로');
function show(id, two, gift, k) {
  const p = PALS[id], s = el('section', 'end'), pic = el('img'), dl = el('dl'), act = el('div', 'act');
  s.style.setProperty('--c', p[5]); pic.src = '/v51/pal/' + id + '-hi.webp'; pic.alt = p[0];
  s.append(el('p', 'on', gift ? '친구가 고른 단짝' : '내 덕질 단짝은'), pic, el('h1', '', p[0]), el('p', 'job', p[1]), el('q', '', p[4]));
  for (const [a, b] of [['성격', p[2]], ['약점', p[3]], ...(two ? [['두 번째', PALS[two][0] + ' · ' + PALS[two][1]]] : [])]) dl.append(el('dt', '', a), el('dd', '', b));
  s.append(dl, act); void many(gift ? '' : id).then((t) => { if (t && s.isConnected) dl.after(el('p', 'cnt', t)); });
  if (gift) act.append(button('big', '나도 해 보기', start));
  else {
    // 친구마다 처음 심은 트리의 고정 주소다. 회원 이름으로 찾지 않는다.
    const trees = { wave: 's1000', heart: 's1001', sleep: 's1002', laugh: 's1003', glasses: 's1004', phones: 's1005', rewind: 's1006' };
    const tree = el('a', 'big', p[0] + '의 트리 보러 가기');
    tree.href = '/v51/tree?g=' + trees[id];
    // 이 친구로 바꾸기: 누르면 5.1 화면의 친구가 이 친구가 된다(brand.js 와 같은 기억)
    const swap = button('', withTo(p[0]) + ' 내 친구 바꾸기', () => { try { localStorage.setItem('lt72.brandPin', id); localStorage.setItem('lt72.brandHintSeen', '1'); } catch { return; } swap.textContent = '이제 내 친구는 ' + p[0]; swap.disabled = true; });
    try { swap.hidden = localStorage.getItem('lt72.brandPin') === id; } catch { swap.hidden = true; }
    act.append(tree, swap, button('', '다시 하기', start), button('', '이 말, 누가 했을까?', () => round('all')));
    s.append(shotRow(() => ({ title: '내 덕질 단짝은 ' + p[0], sub: p[1], lines: ['“' + p[4] + '”', p[2], '약점: ' + p[3]], face: pic.src, bg: p[5], ink: '#221d14', tone: '#221d14', text: '내 덕질 단짝은 ' + p[0] + '. 너는 누구한테 끌려?', url: location.origin + '/v51/pal/?r=' + id, file: '내 덕질 단짝 ' + p[0] }), tell));
  }
  put(s, k); scrollTo(0, 0);
}

// 지금까지 몇 명이 했고 누가 가장 많이 나왔는지. 회원이면 내 단짝을 먼저 적는다. 표가 없거나 다섯 명이 안 되면 자리를 두지 않는다
const signed = () => { try { return !!localStorage.getItem('lovetree.v41.login-subject'); } catch { return false; } };
async function many(id) {
  const got = (id && signed() ? await call('PUT', '/api/v5/pals', { pal: id }, { silent: true }).catch(() => null) : null) || await call('GET', '/api/v5/pals').catch(() => null);
  if (got?.on !== true || !got.pals) return '';
  const top = IDS.slice().sort((a, b) => (got.pals[b] || 0) - (got.pals[a] || 0))[0];
  return got.total + '명이 했고, 지금까지 제일 많이 고른 단짝은 ' + PALS[top][0] + ' (' + got.pals[top] + '명)';
}

// ---------- 이 말, 누가 했을까? ----------
const KINDS = [['all', '모두'], ['bts', '방탄소년단'], ['star', '여러 스타'], ['drama', '드라마 대사']];
const RAW = SAYS.map(([n, q, w, i, s, k]) => ({ n, q, w, i, s, k })), MANY = 7;
let API = null, film = null, msgT = 0;
const api = () => (API ??= new Promise((ok) => { if (window.YT?.Player) { ok(); return; } window.onYouTubeIframeAPIReady = ok; const s = el('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.append(s); }));
const drop = () => { if (film) { try { film.destroy(); } catch { /* 이미 닫힘 */ } film = null; } };
function play(hole, id, at) {
  void api().then(() => { if (!hole.isConnected) return; film = new YT.Player(hole, { width: '100%', height: '100%', videoId: id, playerVars: { autoplay: 1, playsinline: 1, rel: 0, start: Math.floor(at || 0), origin: location.origin }, events: { onReady: (e) => { try { e.target.setVolume(45); e.target.playVideo(); } catch { /* 닫힌 뒤 */ } } } }); });
}
const tell = (t) => { const m = document.getElementById('msg9'); m.textContent = t; clearTimeout(msgT); msgT = setTimeout(() => { m.textContent = ''; }, 2600); };
// 받은 링크(?m=who&k=갈래&h=맞힌 수&l=번호.번호…)면 그 문제 그대로. 셋이 안 되면 보통 때처럼 새로 고른다
function who() {
  const q = new URLSearchParams(location.search), sent = [...new Set((q.get('l') || '').split('.'))].slice(0, MANY).map((n) => RAW.find((x) => String(x.n) === n)).filter(Boolean), k = q.get('k') || 'all';
  if (sent.length >= 3) round(k, sent, Math.min(sent.length, Math.max(0, Math.floor(Number(q.get('h')) || 0)))); else round(k);
}
// sent: 친구가 보낸 문제, from: 친구가 맞힌 수
function round(k, sent = null, from = -1) {
  const by = keyed(); let pool = RAW.filter((x) => k === 'all' || x.k === k); if (pool.length < 4) { k = 'all'; pool = RAW; }
  // 한 사람 말이 몰리지 않게
  const c = {}, list = sent || mix(pool).filter((x) => (c[x.w] = (c[x.w] || 0) + 1) <= (k === 'all' ? 1 : 2)).slice(0, MANY); let i = 0, hit = 0;
  history.replaceState(null, '', '?m=who' + (k === 'all' ? '' : '&k=' + k)); next(by);
  function names(x) { return mix([...mix([...new Set(RAW.filter((y) => y.k === x.k && y.w !== x.w).map((y) => y.w))]).slice(0, 3), x.w]); }
  function next(y) {
    drop(); if (i >= list.length) { finish(y); return; }
    const x = list[i], s = el('section', 'ask who9'), drama = x.k === 'drama'; let done = false;
    if (i === 0 && !sent) {
      const tabs = el('div', 'tabs9'); tabs.setAttribute('role', 'group'); tabs.setAttribute('aria-label', '누구의 말로 할까요');
      for (const [id, name] of KINDS) { const b = button('', name, () => round(id)); b.setAttribute('aria-pressed', String(id === k)); tabs.append(b); } s.append(tabs);
    }
    if (i === 0 && from >= 0) s.append(el('p', 'from9', '친구는 ' + list.length + '개 가운데 ' + from + '개 맞혔어요. 이길 수 있어요?'));
    s.append(bar(i / list.length), el('p', 'no', i + 1 + ' / ' + list.length), el('p', 'on', drama ? '이 대사, 어느 드라마?' : x.k === 'bts' ? '방탄소년단 누가 한 말일까?' : '이 말, 누가 했을까?'), el('h1', '', '“' + x.q + '”'));
    const box9 = el('div', 'opt9'); s.append(box9); void api();
    const opts = names(x).map((n) => button('say', n, () => {
      if (done) return; done = true; const ok = n === x.w; if (ok) hit += 1;
      for (const z of opts) { if (z.textContent === x.w) z.classList.add('right'); else if (z.textContent === n) z.classList.add('wrong'); z.disabled = true; }
      // 유튜브로 나가지 않고 그 자리에서 공식 재생기로 튼다. 재생기 위에는 아무것도 두지 않는다
      const r = el('div', 'ans9'), text = el('div', 'txt9'), mv = el('div', 'mv9'), hole = el('div'), add = el('a', 'see9', '+ 내 트리에 담기'), more = el('a', 'see9', x.w + ' 더 보기');
      add.href = '/v51/?link=' + encodeURIComponent('https://youtu.be/' + x.i + (x.s ? '?t=' + Math.floor(x.s) : '')); more.href = '/v51/find?q=' + encodeURIComponent(drama ? x.w : x.w.split(' ').pop());
      const said = el('b', '', ok ? '맞았어!' : drama ? x.w : x.w + '의 말이야'); said.setAttribute('role', 'status'); mv.append(hole); s.classList.add('told9'); text.append(said, add, more); r.append(mv, text);
      const go = button('big', i < list.length - 1 ? '다음' : '결과 보기', () => { const z = keyed(); i += 1; next(z); }); s.append(r, go); play(hole, x.i, x.s); go.focus({ preventScroll: true });
    }));
    box9.append(...opts); document.body.classList.add('film9'); put(s, y); scrollTo(0, 0);
  }
  function finish(y) {
    const n = list.length, s = el('section', 'end'), pic = el('img'), act = el('div', 'act'), top = hit > n * 0.75, mid = hit > n * 0.3, job = top ? '말투만 듣고도 아는 사람' : mid ? '목소리가 들리기 시작한 사람' : '이제 영상 보러 갈 핑계가 생긴 사람';
    pic.src = '/v51/pal/' + (top ? 'glasses-hi' : mid ? 'wave-stick' : 'laugh-wow') + '.webp'; pic.alt = ''; s.style.setProperty('--c', top ? '#b7dc4f' : mid ? '#ffd84a' : '#ffb35c');
    s.append(el('p', 'on', n === 7 ? '일곱 개 가운데' : n + '개 가운데'), pic, el('h1', '', hit + '개 맞혔어'));
    if (from >= 0) s.append(el('p', 'vs9', hit === from ? '친구랑 똑같이 맞혔어' : hit > from ? '네가 이겼어! 친구보다 더 맞혔어' : '친구가 더 맞혔네. 다시 해 볼래?'));
    act.append(button('big', '다른 말로 한 번 더', () => round(k)), button('', '이 말, 누구한테 끌려?', start));
    // 친구는 같은 문제를 받아 내 성적과 견준다. 주소에는 문제 번호와 맞힌 수만 있다. 가입하지 않아도 된다
    s.append(el('p', 'job', job), act, shotRow(() => ({ title: '이 말, 누가 했을까?', big: hit + ' / ' + n, sub: job, face: pic.src, bg: '#fff8e6', ink: '#221d14', tone: '#e58b00', text: '이 말, 누가 했을까? 나는 ' + n + '개 가운데 ' + hit + '개. 같은 문제로 붙자', url: location.origin + '/v51/pal/?m=who&k=' + k + '&h=' + hit + '&l=' + list.map((x) => x.n).join('.'), file: '이 말 누가 했을까' }), tell));
    document.body.classList.remove('film9'); put(s, y); scrollTo(0, 0);
  }
}

const q = new URLSearchParams(location.search), gift = q.get('r');
if (gift && Object.hasOwn(PALS, gift)) show(gift, '', true); else if (q.get('m') === 'who') who(); else start();
leaveBy(document.getElementById('out'));
