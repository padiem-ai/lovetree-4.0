// 말 놀이 둘(디자인 11판 pal.js). 주소는 /v51/pal/ 과 /v51/pal/?m=who, 친구가 보낸 결과는 ?r=친구.
//   이 말, 누구한테 끌려?: 이름과 얼굴을 가리고 말만 보고 열 번 고르면 단짝이 나온다. 친구마다 나온 횟수가 비슷하게 섞고, 나온 것에 견줘 얼마나 골랐는지로 정한다.
//   이 말, 누가 했을까?: 공식 채널이 영상 제목에 적은 말만 쓰고, 맞힌 다음 그 영상으로 간다.
//   서버를 부르지 않는다. 여러 사람의 수(가장 많이 고른 단짝)는 셀 표가 생길 때까지 자리를 두지 않는다.
import { CLIPS, ASKS, QUOTES, PALS } from './words.js';
import { leaveBy } from '../goback.js';

const N = 10, IDS = Object.keys(PALS), box = document.getElementById('pal');
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const mix = (list) => { const l = list.slice(); for (let i = l.length - 1; i > 0; i -= 1) { const k = Math.floor(Math.random() * (i + 1)); [l[i], l[k]] = [l[k], l[i]]; } return l; };
const read = (k, d) => { try { return JSON.parse(localStorage.getItem('lt72.' + k)) ?? d; } catch { return d; } };
const keep = (k, v) => { try { localStorage.setItem('lt72.' + k, JSON.stringify(v)); } catch { /* 저장할 수 없는 브라우저 */ } };
const seenOf = (k) => { const v = read(k, []); return Array.isArray(v) ? v : []; };
const button = (cls, text, act) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = act; return b; };
// 자판으로 고른 사람은 다음 장면에서도 단추에 서 있는다
const put = (node, keyed) => { box.replaceChildren(node); if (keyed) node.querySelector('button')?.focus({ preventScroll: true }); };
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
function start() { const k = keyed(); history.replaceState(null, '', location.pathname); at = 0; lock = false; seen = Object.fromEntries(IDS.map((x) => [x, 0])); won = { ...seen }; rows = deal(); ask(k); }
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
  s.append(dl, act);
  const send = button('', '친구에게 보내기', () => {
    const url = location.origin + '/v51/pal/?r=' + id, text = '내 덕질 단짝은 ' + p[0] + '. 너는 누구한테 끌려?';
    if (navigator.share) { navigator.share({ title: text, text, url }).catch(() => {}); return; }
    (navigator.clipboard?.writeText(text + ' ' + url) ?? Promise.reject(new Error('clipboard'))).then(() => { send.textContent = '주소를 복사했어요'; }, () => { send.textContent = '복사하지 못했어요'; });
  });
  if (gift) act.append(button('big', '나도 해 보기', start));
  else {
    // 이 친구로 바꾸기: 누르면 5.1 화면의 친구가 이 친구가 된다(brand.js 와 같은 기억)
    const swap = button('', withTo(p[0]) + ' 내 친구 바꾸기', () => { try { localStorage.setItem('lt72.brandPin', id); localStorage.setItem('lt72.brandHintSeen', '1'); } catch { return; } swap.textContent = '이제 내 친구는 ' + p[0]; swap.disabled = true; });
    try { swap.hidden = localStorage.getItem('lt72.brandPin') === id; } catch { swap.hidden = true; }
    act.append(swap, send, button('', '다시 하기', start), button('', '이 말, 누가 했을까?', who));
  }
  put(s, k); scrollTo(0, 0);
}

// ---------- 이 말, 누가 했을까? ----------
function who() {
  const by = keyed(), list = mix(QUOTES).slice(0, 7), names = [...new Set(QUOTES.map((x) => x[1]))]; let i = 0, hit = 0;
  history.replaceState(null, '', '?m=who'); next(by);
  function next(k) {
    if (i >= list.length) { finish(k); return; }
    const [say, name, video] = list[i], s = el('section', 'ask who9'); let done = false;
    s.append(bar(i / list.length), el('p', 'no', i + 1 + ' / ' + list.length), el('p', 'on', '이 말, 누가 했을까?'), el('h1', '', '“' + say + '”'));
    const opts = mix([...mix(names.filter((n) => n !== name)).slice(0, 3), name]).map((n) => {
      const b = button('say', n, () => {
        if (done) return; done = true; const ok = n === name; if (ok) hit += 1;
        for (const z of opts) { if (z.textContent === name) z.classList.add('right'); else if (z === b) z.classList.add('wrong'); z.disabled = true; }
        const r = el('div', 'ans9'), pic = el('i', 'pic9'), text = el('div'), link = el('a', 'see9', '그 장면 보기');
        link.href = 'https://www.youtube.com/watch?v=' + video; link.target = '_blank'; link.rel = 'noopener';
        pic.style.backgroundImage = 'url(https://i.ytimg.com/vi/' + video + '/mqdefault.jpg)';
        text.setAttribute('role', 'status'); text.append(el('b', '', ok ? '맞았어!' : name + '의 말이야'), link); r.append(pic, text);
        const go = button('big', i < list.length - 1 ? '다음' : '결과 보기', () => { const y = keyed(); i += 1; next(y); });
        s.append(r, go); go.focus(); go.scrollIntoView({ block: 'nearest' });
      });
      return b;
    });
    s.append(...opts); put(s, k); scrollTo(0, 0);
  }
  function finish(k) {
    const s = el('section', 'end'), pic = el('img'), act = el('div', 'act'), top = hit > 5, mid = hit > 2;
    pic.src = '/v51/pal/' + (top ? 'glasses-hi' : mid ? 'wave-stick' : 'laugh-wow') + '.webp'; pic.alt = ''; s.style.setProperty('--c', top ? '#b7dc4f' : mid ? '#ffd84a' : '#ffb35c');
    s.append(el('p', 'on', '일곱 개 가운데'), pic, el('h1', '', hit + '개 맞혔어'), el('p', 'job', top ? '말투만 듣고도 아는 사람' : mid ? '목소리가 들리기 시작한 사람' : '이제 영상 보러 갈 핑계가 생긴 사람'), act);
    act.append(button('big', '다른 말로 한 번 더', who), button('', '이 말, 누구한테 끌려?', start)); put(s, k);
  }
}

const q = new URLSearchParams(location.search), gift = q.get('r');
if (gift && Object.hasOwn(PALS, gift)) show(gift, '', true); else if (q.get('m') === 'who') who(); else start();
leaveBy(document.getElementById('out'));
