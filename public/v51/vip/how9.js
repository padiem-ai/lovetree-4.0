// 내가 PD 가 무엇인지 보여 주는 작은 화면: 누른다 → 화면이 바뀐다 → 띠가 쌓인다 → 내보낸다. 화면 속 사람은 레몬 친구들이다. 방송국과 내 방송이 같이 쓴다
import { VW } from './words.js';
import { el } from './cut9.js';

const P = [[VW('says1'), 'wave', '#ffcf4a'], [VW('says2'), 'heart', '#ff9dbb'], [VW('says5'), 'glasses', '#baf0a0'], [VW('says6'), 'phones', '#8fe3d2']];
const T = [[1, 2.2], [0, 1.4], [2, 2], [3, 1.6], [1, 2.4]], wait = (ms) => new Promise((r) => setTimeout(r, ms));
export function demo() {
  const o = el('div', 'h9'), sc = el('div', 'h9s'), im = el('img'), who = el('b'), row = el('div', 'h9r'), bar = el('div', 'h9b'), go = el('span', 'h9g', VW('how1')), fin = el('i', 'h9f'), say = el('p', 'h9t');
  o.setAttribute('role', 'img'); o.setAttribute('aria-label', VW('how2')); im.alt = ''; sc.append(im, who);
  const bs = P.map((p) => { const b = el('span', '', p[0]); b.style.setProperty('--c', p[2]); row.append(b); return b; });
  o.append(say, sc, row, bar, go, fin);
  let on = false, live = 0;
  const put = (k) => { const p = P[k]; im.src = '/v51/pal/' + p[1] + '-hi.webp'; who.textContent = p[0]; sc.style.setProperty('--c', p[2]); bs.forEach((b, i) => b.classList.toggle('on', i === k)); };
  const seg = (k, n, s) => { const i = el('i'); i.style.background = P[k][2]; i.style.flex = '0 0 ' + n * 10 + '%'; if (s) i.style.animationDuration = s + 's'; else i.style.animation = 'none'; bar.append(i); };
  const tap = (t) => { const a = o.getBoundingClientRect(), r = t.getBoundingClientRect(); fin.style.left = r.left - a.left + r.width * .6 + 'px'; fin.style.top = r.top - a.top + r.height * .62 + 'px'; fin.classList.add('on'); };
  async function run() {
    const me = ++live, ok = () => on && me === live && o.isConnected;
    while (ok()) {
      bar.replaceChildren(); go.className = 'h9g'; o.classList.remove('out'); say.textContent = VW('how3'); put(0); fin.classList.remove('on'); await wait(700);
      for (let k = 0; k < T.length; k += 1) {
        if (!ok()) return; tap(bs[T[k][0]]); await wait(480); if (!ok()) return;
        fin.classList.add('hit'); put(T[k][0]); seg(T[k][0], T[k][1] * 1.04, T[k][1] * .62);
        if (k === 1) say.textContent = VW('how4'); if (k === 3) say.textContent = VW('how5');
        await wait(150); fin.classList.remove('hit'); await wait(T[k][1] * 470);
      }
      if (!ok()) return;
      go.classList.add('on'); say.textContent = VW('how6'); await wait(500); tap(go); await wait(560); fin.classList.add('hit'); await wait(160); fin.classList.remove('hit', 'on');
      go.textContent = VW('how7'); say.textContent = VW('how8'); o.classList.add('out'); await wait(2600); go.textContent = VW('how1');
    }
  }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { T.forEach((x) => seg(x[0], x[1] * 1.04, 0)); put(1); go.classList.add('on'); say.textContent = VW('how9'); }
  else new IntersectionObserver((e) => { const v = e.at(-1).isIntersecting; if (v === on) return; on = v; if (on) void run(); else live += 1; }).observe(o);
  return o;
}
export function steps() {
  const l = el('ol', 'h9l');
  for (const [a, b] of [[VW('how10'), VW('how11')], [VW('how12'), VW('how13')], [VW('how1'), VW('how14')]]) { const i = el('li'); i.append(el('b', '', a), el('span', '', b)); l.append(i); }
  return l;
}
