// 뮤비의 새 모습 셋(디자인 11판 mv.js, #3376): 가사 뮤비 · 30초 예고편 · 속마음 편지. 고르는 장면과 보여 주는 차례가 서로 다르다. AI 를 쓰지 않는다.
//   장면은 무작위로 뽑고(음악이 있는 영상 먼저, 볼 수 없는 영상은 미리 뺀다), [다시 뽑기]와 [장면 고르기]로 바꾼다.
//   유튜브 규칙: 영상 위에는 아무것도 얹지 않고, 소리를 바꾸거나 덧대지 않는다. 재생기는 하나이고, 사이 장면이 도는 동안 다음 영상을 소리 없이 걸어만 둔다. 내려받거나 파일로 굽지 않는다.
//   글은 한국어뿐이다. 다른 말의 화면은 전의 뮤비(movie.mjs)를 그대로 쓴다.
import { data, people, end, call, days } from './report-core.js';
import * as Scenes from './scenes11.js';
const { Gone } = Scenes, css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: import.meta.resolve('/v51/movie11.css') });
export const ready9 = Promise.all([new Promise((ok) => { css.onload = css.onerror = ok; document.head.append(css); }), Scenes.ready9]);
const { el, button } = LT, { tints, word, first } = Feel51, DAY = 864e5;
const SKINS = [['lyric', '가사 뮤비', '내 속마음이 가사처럼 커다랗게 나와요'], ['film', '30초 예고편', '짧은 장면이 빠르게 지나가요'], ['spring', '속마음 편지', '길게 적은 속마음을 읽고, 그 장면을 봐요']], REST = ['#ffe04d', '#f4efe2', '#ff9d6e', '#b9e3ff', '#d6f77a'];
const box = el('dialog'); box.id = 'mw11'; box.tabIndex = -1; box.setAttribute('aria-label', '뮤비'); document.body.append(box);
const film = el('div', 'mwSlot'), low = new Set(), dead = new Set();      // low: 큰 그림이 없는 영상(없으면 회색 그림이 오므로 작은 것을 쓴다)
let S = null, at = 0, timer = 0, player = null, now = null, bg, page, bar, mute, play, head, skin = 'lyric', held = false, back = null, loudest = 60, turn = 0;
const noon = (t) => new Date(new Date(t).toDateString()).getTime(), gap = (a, b) => Math.round((noon(b) - noon(a)) / DAY), md = (t) => { const d = new Date(t); return (d.getMonth() + 1) + '월 ' + d.getDate() + '일'; };
const say = (x) => String(x.memo || x.m.note || '').replace(/\s+/g, ' ').trim(), pic = (m, big) => 'https://i.ytimg.com/vi/' + m.id + '/' + (big ? 'hq720' : 'mqdefault') + '.jpg', src = (m, big) => pic(m, big && !low.has(m.id));
const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches, phone = () => innerWidth < 761, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), feel = (x) => word(x.m) || first(x.feel);

// ---------- 장면 고르기: 세 가지가 서로 다르게 고른다 ----------
const once = (l) => { const s = new Set(); return l.filter((x) => !s.has(x.m.id) && s.add(x.m.id)); }, shuffle = (l) => { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
const evenly = (l, n) => (l.length <= n ? l : Array.from({ length: n }, (_, k) => l[Math.floor(k * l.length / n)]));
const LONG = (x) => x.memo.trim().length > 7;
// 내가 골라 둔 것이 있으면 그것을, 없으면 무작위로
async function choose(id) {
  const mine = Scenes.saved(id, 'mv'), music = { music: true };
  const [a, b, c] = await Promise.all([mine || Scenes.ready(id, 8, music), mine || Scenes.ready(id, 7, music), mine?.filter(LONG).length > 2 ? mine.filter(LONG) : Scenes.ready(id, 6, { only: LONG })]); return { mine: !!mine, sets: { lyric: a, film: b, spring: c } };
}
const enough = (k) => S.sets[k].length > 2;
// 장면 길이
export function clip(x, skin) {
  const m = x.m, real = !m.whole && m.end > m.start; if (x.own && (x.cut || skin !== 'film') && real && m.end - m.start <= 40) return { ...m, hit: m.start, whole: false };
  const want = skin === 'film' ? 3.8 : Math.max(6.5, Math.min(12, skin === 'lyric' ? 4 + say(x).length / 6 : 8));
  const s = real ? (m.end - m.start <= want ? m.start : Math.max(m.start, Math.min((m.hit || m.start) - want * 0.5, m.end - want))) : m.hit > m.start ? Math.max(0, m.hit - want * 0.5) : m.start || 0;
  return { ...m, start: s, hit: s, end: real ? Math.min(m.end, s + want) : s + want, whole: false };
}
const NTH = ['', '다음 날', '이틀 뒤', '사흘 뒤', '나흘 뒤', '닷새 뒤'];
const when = (i) => { if (!i) return '처음'; const d = gap(S.items[i - 1].at, S.items[i].at); return d < 1 ? '또' : d >= 360 ? Math.round(d / 365) + '년 뒤' : d >= 45 ? Math.round(d / 30) + '달 뒤' : NTH[d] || d + '일 뒤'; };
const hue = (i) => { const x = S.items[i]; return x.feel < 5 ? tints[x.feel] : REST[i % REST.length]; };

// ---------- 재생기 하나 ----------
const quiet = () => Volume.now === 0, tone = () => { if (mute) mute.textContent = quiet() ? '소리 켜기' : '소리 끄기'; };
function engine() {
  return player ??= makePlayer(film, { focusBack: () => box, state: tone, end: () => { if (now) next(); }, fail: (code) => lost(code),
    tick: (t) => { if (!now || !player.playing()) return; if (!now.sent) { now.sent = true; clearTimeout(timer); } bar?.style.setProperty('--in', clamp((t - now.c.start) / Math.max(1, now.c.end - now.c.start), 0, 1)); } });
}
// 볼 수 없는 영상: 그 자리에서 다른 장면으로 바꾼다. 바꿀 것이 없으면 그 장면을 뺀다
function lost(code = 0) {
  if (!S || !now) return; const i = now.i, x = S.items[i]; park(); if (!x) return; dead.add(x.m.id); Gone.failed(x.m.id, code);
  const n = S.pool.find((y) => !dead.has(y.m.id) && !Gone.has(y.m.id) && !S.items.some((z) => z.m.id === y.m.id) && (skin !== 'spring' || LONG(y))), tries = (x.tries || 0) + 1;
  if (n && tries < 4) { S.items[i] = { ...n, tries }; go(at); } else { x.gone = true; next(); }
}
function ready() { const g = S.list.slice(at + (S.list[at]?.k === 'shot' ? 1 : 0)).find((s) => s.k === 'shot' && !S.items[s.i].gone); if (g) void makePlayer.warm(clip(S.items[g.i], skin)); }
function park() { clearTimeout(timer); if (!now) return; now = null; player?.drop(); }
function roll(i) { now = { i, c: clip(S.items[i], skin), sent: false }; void engine().play(now.c); tone(); const me = now; clearTimeout(timer); timer = setTimeout(() => { if (now === me && !held && !player.playing()) lost(); }, 7000); }      // 7초 안에 움직이지 않으면 다른 장면으로
const later = (ms) => { clearTimeout(timer); if (!held) timer = setTimeout(next, ms); };
export function next() { if (!S) return; for (let i = at + 1; i < S.list.length; i++) { const g = S.list[i]; if (g.i == null || !S.items[g.i].gone) { go(i); return; } } }
// 단추로 넘길 때는 사이 장면을 건너뛰고 바로 앞이나 뒤의 영상으로
export function jump(n) { hold(false, true); const g = S.list[at], l = S.list.map((s, i) => [s, i]).filter(([s]) => s.k === 'shot' && !S.items[s.i].gone), here = g.i ?? (g.k === 'end' ? S.items.length : -1), t = n > 0 ? l.find(([s]) => s.i > here || s.i === here && g.k === 'bridge') : l.filter(([s]) => s.i < here).at(-1); go(t ? t[1] : n > 0 ? S.list.length - 1 : 0); }
export function hold(v, still) {
  held = v; if (play) { play.innerHTML = v ? '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7Z"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M7 5h3.5v14H7ZM13.5 5H17v14h-3.5Z"/></svg>'; play.setAttribute('aria-label', v ? '이어서 보기' : '멈춤'); play.title = v ? '이어서 보기' : '멈춤'; } box.classList.toggle('held', v);
  if (still) return; if (v) { clearTimeout(timer); if (now) player.pause(); } else if (now) { if (player.on) player.resume(); else go(at); } else later(500);
}
// 영상 크기: 화면을 되도록 크게 쓴다. 유튜브가 정한 가장 작은 크기(200)보다 늘 크다
export function room(m, skin, W, H) {
  const ph = W < 761, up = !!m.vertical;
  const h = skin === 'film' ? (up ? Math.min(H * 0.8, W * 0.9 * 16 / 9) : Math.min(H * 0.76, W * (ph ? 1 : 0.94) * 9 / 16)) : skin === 'lyric' ? (up ? Math.min(ph ? H * 0.58 : H - 150, (ph ? W * 0.8 : W * 0.4) * 16 / 9) : Math.min(H * (ph ? 0.4 : 0.6), W * (ph ? 1 : 0.72) * 9 / 16)) : (up ? Math.min(H * (ph ? 0.62 : 0.72), (ph ? W * 0.78 : W * 0.44) * 16 / 9) : Math.min(H * 0.6, W * (ph ? 0.88 : 0.6) * 9 / 16));
  // 눕힌 휴대폰처럼 낮은 화면에서는 머리줄과 아래 단추에 닿지 않게 줄인다. 다른 크기에서는 디자인의 값 그대로다
  const top = Math.max(200, Math.min(h, H - 130 - (skin === 'spring' ? 46 : 0)));
  return [Math.max(200, up ? top * 9 / 16 : top * 16 / 9), top];
}
const size = (i) => { const [w, h] = room(S.items[i].m, skin, innerWidth, innerHeight); film.style.width = w + 'px'; film.style.height = h + 'px'; };

// ---------- 글: 낱말마다 튀어나온다. sec: 이 시간 안에 모두 나온다 ----------
const words = (tag, cls, t, sec = 0.9) => { const w = el(tag, cls), l = t.split(' ').filter(Boolean); l.forEach((x, k) => { const s = el('span', '', x); s.style.setProperty('--d', (k * Math.min(0.42, sec / l.length) + 0.06).toFixed(2) + 's'); w.append(s, ' '); }); return w; };
// 글이 칸을 꽉 채우는 크기를 찾는다
const fill = (w, most) => { const b = w.parentNode.getBoundingClientRect(); let lo = 16, hi = most; for (let i = 0; i < 9; i++) { const z = (lo + hi) / 2; w.style.fontSize = z + 'px'; if (w.scrollHeight <= b.height + 1 && w.scrollWidth <= b.width + 1) lo = z; else hi = z; } w.style.fontSize = Math.floor(lo) + 'px'; };
const still = (m, cls, k = 0) => { const f = el('figure', 'mwStill2 ' + cls), i = el('img'); i.alt = ''; i.src = src(m, 1); i.onerror = () => { if (i.src.includes('hq720')) i.src = src(m); else f.remove(); }; if (m.vertical) f.classList.add('up'); f.style.setProperty('--d', k + 's'); f.append(i); return f; };
const around = (i, n) => { const a = S.items[i], s = S.pool.filter((y) => y.m.id !== a.m.id && !S.items.some((z) => z.m.id === y.m.id) && !dead.has(y.m.id)).sort((p, q) => Math.abs(p.at - a.at) - Math.abs(q.at - a.at) || 0), o = []; for (let k = 0; k < n && s.length; k++) o.push(s.splice((i * 3 + k * 5) % s.length, 1)[0]); return o; };
const VIEW = {
  open(v) {
    const t = el('div', 'mwOpen'), row = el('div', 'mwPick'); box.style.setProperty('--c', hue(0));
    row.append(...SKINS.map(([k, name, why]) => { const ok = enough(k), b = button(ok ? '' : 'no', '', () => { if (!ok) { LT.toast(k === 'spring' ? '속마음을 적은 순간이 셋은 있어야 해요' : '순간이 셋은 있어야 해요'); return; } wear(k); go(0); box.querySelector('.mwPick [aria-pressed=true]')?.focus({ preventScroll: true }); }); b.dataset.k = k; b.append(el('b', '', name), el('small', '', ok ? why : '속마음 셋이 모이면 열려요')); b.setAttribute('aria-pressed', String(k === skin)); return b; }));
    const sec = S.items.reduce((a, x) => { const c = clip(x, skin); return a + c.end - c.start + (skin === 'spring' ? 4.5 : 0.9); }, 4), long = sec < 56 ? Math.round(sec / 5) * 5 + '초' : Math.floor(sec / 60) + '분 ' + (Math.round(sec % 60 / 10) * 10 ? Math.round(sec % 60 / 10) * 10 + '초' : '');
    t.append(el('p', 'mwTop', S.top), words('h1', '', S.name), el('p', '', S.items.length + '장면 · ' + long + '쯤'), button('mwGo', '▶ 틀기', () => go(1)), row, again());
    const f = el('div', 'mwFan'); f.append(...evenly(S.items, phone() ? 3 : 5).map((x, i) => still(x.m, 'f' + i, i * 0.08))); v.append(f, t); ready();
  },
  bridge(v, g) {
    const x = S.items[g.i]; box.style.setProperty('--c', hue(g.i));
    if (skin === 'spring') { const p = el('div', 'mwLetter'); p.append(el('small', '', md(x.at)), el('blockquote', x.memo.length > 90 ? 'mwLong' : '', x.memo.trim().slice(0, 320))); v.append(p); later(Math.min(9000, 1800 + x.memo.length * 75)); ready(); return; }
    const w = when(g.i), t = skin === 'film' && g.i === 0 ? S.name : w === '또' ? (x.feel < 5 ? feel(x) : skin === 'film' ? '그리고' : '또') : w, cut = words('h2', 'mwCut', t, 0.3);
    cut.style.setProperty('--fit', (92 / Math.max(2.1, [...t].reduce((a, c) => a + (c === ' ' ? 0.3 : /[0-9]/.test(c) ? 0.6 : 0.92), 0))).toFixed(1) + 'vw'); v.append(cut); later(calm() ? 900 : skin === 'film' ? 820 : 760); ready();
  },
  shot(v, g) {
    const x = S.items[g.i], up = !!x.m.vertical, t = el('div', 'mwShot' + (up ? ' up' : ' wide')), memo = say(x); size(g.i); box.style.setProperty('--c', hue(g.i));
    if (skin === 'film') { t.append(film); v.append(t); roll(g.i); return; }
    const line = md(x.at) + (x.feel < 5 ? ' · ' + feel(x) : ''); head.textContent = line;
    if (skin === 'spring') { t.append(film, el('small', 'mwWhen', line)); v.append(t); roll(g.i); return; }
    // 가사: 세로 영상은 양옆에, 가로 영상은 아래에. 글이 없으면 그 무렵의 다른 사진과 날짜로 채운다
    const L = memo.slice(0, 90).split(' ').filter(Boolean), half = up && !phone() && L.length > 2 ? Math.ceil(L.length / 2) : 0, side = (c) => el('div', 'mwLy ' + c), c = clip(x, skin), sec = (c.end - c.start) * 0.55, jobs = [];
    const put = (b, s, z, q) => { const e = words('p', '', s, z); if (q) e.querySelectorAll('span').forEach((y) => y.style.setProperty('--d', (parseFloat(y.style.getPropertyValue('--d')) + q).toFixed(2) + 's')); b.append(e); return () => fill(e, phone() ? 72 : up ? 150 : 120); };
    if (up && !phone()) {
      const a = side('l'), b = side('r');
      if (half) jobs.push(put(a, L.slice(0, half).join(' '), sec / 2, 0), put(b, L.slice(half).join(' '), sec / 2, sec / 2));
      else { jobs.push(L.length ? put(a, L.join(' '), 0.6, 0) : put(a, x.feel < 5 ? feel(x) : md(x.at), 0.3, 0)); const f = el('div', 'mwPair'); f.append(...around(g.i, 2).map((y, k) => still(y.m, 's' + k, 0.5 + k * 0.9))); b.append(f); }
      t.append(a, film, b);
    } else { const a = side('u'); jobs.push(put(a, L.length ? L.join(' ') : x.feel < 5 ? feel(x) : md(x.at), sec, 0)); t.append(film, a); }
    v.append(t); jobs.forEach((f) => f()); document.fonts?.ready.then(() => { if (t.isConnected) jobs.forEach((f) => f()); }); roll(g.i);
  },
  end(v) {
    const t = el('div', 'mwEnd'), a = el('div', 'mwActs'), id = S.id; box.style.setProperty('--c', hue(S.items.length - 1));
    a.append(button('mwGo', '다시 보기', () => go(1)), button('mwLine', '다른 뮤비로', () => go(0)), button('mwLine', '성적표 자랑하기', () => void import('/v51/brag11.js').then(async (m) => { await m.ready; m.open(id); }, () => LT.toast(T('listLoadFailed')))), button('mwLine', '닫기', close));
    t.append(el('p', 'mwTop', S.top), words('h2', '', S.all + (S.bulk ? '개를 담았어' : '번 멈췄어')), a); v.append(t);
  }
};
// 다시 뽑기 · 장면 고르기
function again() {
  const w = el('div', 'mwAgain'), id = S.id, fresh = (v) => { if (!S || S.id !== id) return; Object.assign(S, v); wear(enough(skin) ? skin : 'lyric'); go(0); };
  w.append(button('', '다시 뽑기', (e) => { e.currentTarget.disabled = true; Scenes.keep(id, 'mv', null); void choose(id).then(fresh); }),
    button('', '장면 고르기', () => Scenes.edit({ id, kind: 'mv', items: S.items.map((x) => ({ ...x })), n: S.items.length > 6 ? 8 : S.items.length > 4 ? 6 : 4, music: true, title: '뮤비에 넣을 장면', done: () => void choose(id).then(fresh) })), ...(S.mine ? [el('span', '', '내가 고른 장면')] : []));
  return w;
}
export function go(i) {
  if (!S) return; park(); at = clamp(i, 0, S.list.length - 1); const g = S.list[at], v = el('div', 'mwPage mw-' + g.k); if (g.k === 'open' || g.k === 'end' || held) hold(false, true); bg.replaceChildren(); head.textContent = S.top;
  if (skin === 'lyric' && g.k === 'shot') { const x = S.items[g.i], w = x.feel < 5 ? feel(x) : S.name, r = el('div', 'mwRun'); for (let k = 0; k < (phone() ? 0 : 3); k++) r.append(el('p', '', (w + ' ').repeat(14))); bg.append(r); }
  if (skin === 'film') { const m = S.items[g.i ?? (g.k === 'end' ? S.items.length - 1 : 0)].m, s = el('i', 'mwBack' + (g.k === 'shot' ? ' dim' : '')); s.style.backgroundImage = 'url("' + src(m, 1) + '"),url("' + src(m) + '")'; bg.append(s); }
  box.dataset.k = g.k; bar.style.setProperty('--in', 0); [...bar.children].forEach((b, k) => { b.className = g.k === 'open' ? '' : g.k === 'end' || k < g.i ? 'was' : k === g.i && g.k === 'shot' ? 'now' : ''; });
  const lose = page.contains(document.activeElement); page.replaceChildren(v); VIEW[g.k](v, g);
  if (lose || !box.contains(document.activeElement) || (g.k === 'open' || g.k === 'end') && document.activeElement.closest('footer')) box.focus({ preventScroll: true });
}
// 고른 뮤비로 장면을 갈아 끼운다
export function wear(k) {
  skin = k; storeLocal('movieSkin11', k); box.dataset.skin = k; park(); makePlayer.cool(); S.items = S.sets[k].map((x) => ({ ...x })); S.list = [{ k: 'open' }, ...S.items.flatMap((x, i) => [{ k: 'bridge', i }, { k: 'shot', i }]), { k: 'end' }];
  bar.replaceChildren(...S.items.map((x, i) => { const b = button('', '', () => { hold(false, true); go(2 + i * 2); }, (i + 1) + '번째 장면'); b.append(el('i')); return b; }));
}
const big = (m) => new Promise((r) => { const i = new Image(), t = setTimeout(r, 2500); i.onload = () => { clearTimeout(t); if (i.naturalWidth <= 120) low.add(m.id); r(); }; i.onerror = () => { clearTimeout(t); low.add(m.id); r(); }; i.src = pic(m, 1); });
export async function open(id = '', o = {}) {
  if (!Store.nick) { LT.login(); return false; } const mark = ++turn; if (!id) id = people()[0]?.[0] || ''; const g = id ? data(id) : null; if (!g || g.list.length < 3) { LT.toast('한 사람의 순간이 셋은 있어야 뮤비가 돼요'); return false; }
  await ready9; const picked = await choose(id); if (mark !== turn || box.open) return false; const { sets } = picked; if (sets.lyric.length < 3) { LT.toast('볼 수 있는 영상이 셋은 있어야 해요'); return false; }
  const pool = shuffle(Scenes.pool(id)); await Promise.all(once(Object.values(sets).flat()).map((x) => big(x.m))); if (mark !== turn || box.open) return false;
  back = o.back || null; const name = call(id); S = { id, pool, sets, mine: picked.mine, all: g.list.length, bulk: g.list.length > 30 && g.peak[1].length / g.list.length > 0.5, name, top: end(name, '이에게', '에게') + ' 빠진 지 ' + days(g.first.at, Date.now()) + '일째', items: [], list: [] };
  const top = el('header'), foot = el('footer'), ctl = (t, f, d) => { const b = button('mwCtl', '', f, t); b.innerHTML = '<svg viewBox="0 0 24 24"><path d="' + d + '"/></svg>'; b.title = t; return b; };
  mute = button('mwBtn', '', () => { if (Volume.now) { loudest = Volume.now; Volume.set(0); } else Volume.set(loudest); tone(); }); head = el('b', '', S.top); top.append(head, mute, button('mwBtn mwX', '✕', close, T('close')));
  bg = el('div', 'mwBg'); bg.setAttribute('aria-hidden', 'true'); page = el('div', 'mwBody'); bar = el('div', 'mwBarIn'); play = ctl('멈춤', () => hold(!held), ''); foot.append(ctl('앞 장면', () => jump(-1), 'M7 5h2.5v14H7ZM19 5v14l-9-7Z'), play, ctl('다음 장면', () => jump(1), 'M14.5 5H17v14h-2.5ZM5 5v14l9-7Z'), bar);
  LT.quiet(); box.replaceChildren(bg, page, top, foot); const was = readLocal('movieSkin11'); wear(SKINS.some((s) => s[0] === was) && enough(was) ? was : 'lyric'); hold(false, true); tone(); box.showModal(); go(0); box.focus({ preventScroll: true }); return true;
}
export function close() { if (box.open) box.close(); }
box.addEventListener('close', () => { if (box.open || !S) return; park(); makePlayer.cool(); S = null; held = false; box.replaceChildren(); const f = back; back = null; f?.(); });
addEventListener('popstate', () => { ++turn; close(); });
box.addEventListener('keydown', (e) => { if (!S || e.altKey || e.ctrlKey || e.metaKey) return; if (e.key === 'ArrowRight') jump(1); else if (e.key === 'ArrowLeft') jump(-1); else if (e.key === ' ' && !e.target.closest?.('button')) hold(!held); else return; e.preventDefault(); });
let rs = 0; addEventListener('resize', () => { if (!S) return; clearTimeout(rs); rs = setTimeout(() => { const g = S?.list[at]; if (g?.k !== 'shot') return; size(g.i); page.querySelectorAll('.mwLy>p').forEach((e) => fill(e, phone() ? 72 : 150)); }, 120); });
export const live = { get at() { return at; }, get list() { return S?.list; }, get items() { return S?.items; }, get clip() { return now?.c; }, get skin() { return skin; } };
