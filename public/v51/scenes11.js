// 장면 뽑기와 장면 고르기(디자인 11판 scenes.js, #3376). 뮤비 · 이야기책 · 발표회가 함께 쓴다. 쓸 때 받는다.
//   처음에는 무작위로 뽑아 주고(볼 수 없는 영상은 미리 뺀다), 내가 갯수를 정해 빈칸을 채울 수도 있다. 가위로 자른 것은 여기서만 쓰이고 원래 트리는 그대로다.
import { data, own } from './report-core.js';
import * as Gone from './gone-videos.js';
const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: import.meta.resolve('/v51/scenes11.css') });
export const ready9 = new Promise((ok) => { css.onload = css.onerror = ok; document.head.append(css); });
const { el, button } = LT, { mood, tints } = Feel51, KEY = 'scenes11';
const d = el('dialog'); d.id = 'scenes'; d.setAttribute('aria-labelledby', 'scTitle'); document.body.append(d);
let from = null;
d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
d.addEventListener('close', () => { if (d.open) return; d.replaceChildren(); const f = from; from = null; if (f?.isConnected) f.focus({ preventScroll: true }); });
// 음악이 있을 만한 영상: 제목으로만 짐작한다
export const MUSIC = /직캠|세로캠|페이스캠|fan ?cam|\bM\/?V\b|뮤비|뮤직비디오|무대|\bstage\b|커버|\bcover\b|노래|라이브|\blive\b|\bsong\b|안무|댄스|\bdance|퍼포|performance|인기가요|뮤직뱅크|엠카|음악중심|쇼챔|더쇼|music|concert|콘서트|보컬|vocal|\bost\b|챌린지|challenge|sing|버스킹/i;
export const said = (m) => String(m.memo || m.note || '').replace(/\s+/g, ' ').trim();
const film = (m) => (!m.kind || m.kind === 'youtube') && /^[\w-]{11}$/.test(m.id);
// at0: 적어 둔 날(없으면 0). 이야기책은 없는 날을 지어내지 않으려고 이 값을 쓴다
export const item = (x) => ({ m: x.m, tree: x.t.key, at: x.at, at0: Number.isFinite(x.m.at) && x.m.at > 0 ? x.m.at : 0, feel: mood(x.m), memo: x.m.memo || '' });
const rows = (id) => (id ? data(id).list : own()).filter((x) => !x.m.out && film(x.m));
export const pool = (id) => { const s = new Set(); return rows(id).filter((x) => !Gone.has(x.m.id) && !s.has(x.m.id) && s.add(x.m.id)).map(item); };
// 무작위. 속마음 · 느낌이 있는 것이 조금 더 잘 뽑힌다. music 이면 열에 일곱은 음악이 있는 영상에서 뽑는다(없으면 있는 만큼)
export function random(id, n, { music = false, only = null } = {}) {
  const w = (x) => 1 + (x.memo ? 1.2 : 0) + (x.feel < 5 ? 0.6 : 0), draw = (l, k) => l.map((x) => [Math.random() ** (1 / w(x)), x]).sort((a, b) => b[0] - a[0]).slice(0, k).map((a) => a[1]);
  const all = pool(id).filter((x) => !only || only(x)), song = music ? draw(all.filter((x) => MUSIC.test(x.m.videoTitle || '')), Math.ceil(n * 0.7)) : [];
  return [...song, ...draw(all.filter((x) => !song.includes(x)), n - song.length)].sort((a, b) => a.at - b.at);
}
// 뽑은 것을 확인하고, 볼 수 없는 것이 있으면 다시 뽑는다
export async function ready(id, n, o) { let l = []; for (let k = 0; k < 5; k++) { l = random(id, n, o); if (!(await Gone.check(l.map((x) => x.m.id))).size) break; } return l.filter((x) => !Gone.has(x.m.id)); }

// ---------- 내가 고른 것 기억하기(이 기기). 나가면 keep.js 가 비운다 ----------
export const pack = (l) => l.map((x) => ({ k: x.m.momentKey, id: x.m.id, start: x.m.start, hit: x.m.hit, end: x.m.end, whole: !!x.m.whole, cut: !!x.cut }));
export const unpack = (id, v) => {
  if (!Array.isArray(v)) return null; const by = new Map(rows(id).map((x) => [x.m.momentKey, x]));
  return v.map((s) => { const x = by.get(s?.k); if (!x || Gone.has(s.id)) return null; const i = item(x); return { ...i, cut: s.cut, own: true, m: s.cut ? { ...x.m, id: s.id, start: s.start, hit: s.hit, end: s.end, whole: s.whole } : x.m }; }).filter(Boolean);
};
const book = () => { const v = readJson(KEY, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; };
export const saved = (id, kind) => { const l = unpack(id, book()[kind + '.' + id]); return l?.length ? l : null; };
export const keep = (id, kind, l) => { const v = book(); if (l) v[kind + '.' + id] = pack(l); else delete v[kind + '.' + id]; storeLocal(KEY, JSON.stringify(v)); };

// ---------- 장면 고르기 ----------
const CUT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/></svg>';
const z = (t) => { t = Math.max(0, Math.floor(t || 0)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
export function edit({ id = '', kind = 'mv', items = [], n = 8, sizes = [4, 6, 8, 12, 16], music = false, least = 3, title = '장면 고르기', done }) {
  let slots = Array.from({ length: n }, (_, i) => items[i] || null), on = slots.findIndex((x) => !x), q = '', shown = 48, all = pool(id); if (on < 0) on = 0;
  const head = el('header'), count = el('div', 'scCount'), grid = el('div', 'scSlots'), seek = el('input', 'wcSeek'), box = el('div', 'scPool'), more = button('jnMore', '더 보기', () => { shown += 96; list(); }), foot = el('footer');
  const go = button('yes', '', () => { const l = slots.filter(Boolean).map((x) => ({ ...x, own: true })); keep(id, kind, l); from = null; d.close(); done(l); });
  const mix = button('line', '빈칸 무작위로 채우기', async () => {
    mix.disabled = true; const used = new Set(slots.filter(Boolean).map((x) => x.m.id)), l = await ready(id, Math.min(60, slots.length * 3), { music, only: (x) => !used.has(x.m.id) });
    for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
    slots = slots.map((x) => x || l.shift() || null); mix.disabled = false; all = pool(id); paint();
  });
  seek.type = 'search'; seek.placeholder = '제목이나 속마음으로 찾기'; seek.setAttribute('aria-label', '제목이나 속마음으로 찾기'); seek.autocomplete = 'off'; seek.oninput = () => { q = seek.value.trim().toLowerCase(); shown = 48; list(); };
  const put = (x) => {
    const had = slots.findIndex((s) => s?.m.momentKey === x.m.momentKey);
    if (had >= 0) { slots[had] = null; on = had; } else {
      let i = slots[on] ? slots.findIndex((s) => !s) : on; if (i < 0) i = on; slots[i] = x; const next = slots.findIndex((s) => !s); on = next < 0 ? i : next;
      void Gone.check([x.m.id]).then((b) => { if (!b.size || !d.open) return; slots = slots.map((s) => (s?.m.id === x.m.id ? null : s)); all = pool(id); LT.toast('지금은 볼 수 없는 영상이라 뺐어요'); paint(); });
    }
    paint();
  };
  // 가위: 이 장면에서 볼 부분만 자른다. 원래 트리의 순간은 그대로다
  const snip = (i) => { const x = slots[i]; Cut51.open({ name: '이 장면에서 볼 부분', moments: [x.m], at: 0, async save(l) {
    const j = l[0]; if (!j) return [null]; if (j.video && kind === 'st') { LT.toast('이야기책에는 트리에 담은 영상만 넣을 수 있어요'); return false; }
    const m = { ...x.m, ...j.patch }; slots[i] = { ...x, m, cut: true }; paint(); return [m]; } }); };
  const keepOn = (act) => { const a = document.activeElement, w = [...d.querySelectorAll('button')].indexOf(a), name = a?.getAttribute?.('aria-label') || a?.textContent; act(); if (!d.contains(document.activeElement) && w >= 0) { const l = [...d.querySelectorAll('button')]; (l.find((b) => (b.getAttribute('aria-label') || b.textContent) === name) || l[Math.min(w, l.length - 1)])?.focus({ preventScroll: true }); } };
  function paint() { keepOn(draw); }
  function draw() {
    count.replaceChildren(...(sizes.length > 1 ? [el('span', '', '몇 장면?'), ...sizes.map((k) => { const b = button('', String(k), () => { const have = slots.filter(Boolean); slots = Array.from({ length: k }, (_, i) => have[i] || null); on = Math.max(0, slots.findIndex((x) => !x)); paint(); }); b.setAttribute('aria-pressed', String(slots.length === k)); return b; })] : []));
    grid.style.setProperty('--n', Math.min(slots.length, 4));
    grid.replaceChildren(...slots.map((x, i) => {
      const s = el('div', 'scSlot' + (i === on ? ' on' : '') + (x ? '' : ' none')), b = button('scMain', '', () => { on = i; paint(); }, (i + 1) + '번째 장면'); b.append(el('i', '', String(i + 1)));
      if (x) {
        const p = LT.pic(el('img'), { ...x.m, thumb: true }); p.alt = ''; p.draggable = false; b.append(p, el('span', '', said(x.m) || x.m.videoTitle || '순간'), el('em', '', x.m.whole || !(x.m.end > x.m.start) ? '통째로' : z(x.m.start) + ' ~ ' + z(x.m.end)));
        const a = el('div', 'scTools'), c = button('', '', () => snip(i), '가위로 자르기'); c.innerHTML = CUT; c.append(el('span', '', '자르기')); a.append(c, button('scOff', '✕', () => { slots[i] = null; on = i; paint(); }, '빼기')); s.append(b, a);
        s.draggable = true; s.ondragstart = (e) => { e.dataTransfer.setData('text/plain', String(i)); e.dataTransfer.effectAllowed = 'move'; };
      } else { b.append(el('b', '', '+')); s.append(b); }
      s.ondragover = (e) => e.preventDefault(); s.ondrop = (e) => { e.preventDefault(); const t = e.dataTransfer.getData('text/plain'), f = +t; if (t && Number.isInteger(f) && f >= 0 && f !== i && f < slots.length) { [slots[f], slots[i]] = [slots[i], slots[f]]; paint(); } }; return s;
    }));
    const k = slots.filter(Boolean).length, need = Math.min(least, slots.length); go.textContent = k < need ? (slots.length < 2 ? '장면을 하나 골라 주세요' : need - k + '개만 더 넣어 주세요') : slots.length < 2 ? '이 장면으로 하기' : k + '장면으로 만들기'; go.disabled = k < need; mix.hidden = k === slots.length; list();
  }
  function list() {
    const l = all.filter((x) => !q || [x.m.videoTitle, x.m.note, x.m.memo].join(' ').toLowerCase().includes(q)).reverse(), used = new Map(slots.map((x, i) => [x?.m.momentKey, i]));
    box.replaceChildren(...l.slice(0, shown).map((x) => { const b = button('', '', () => put(x)), i = LT.pic(el('img'), { ...x.m, thumb: true }), k = used.get(x.m.momentKey); i.alt = ''; b.append(i, el('span', '', said(x.m) || x.m.videoTitle || '순간')); if (k != null) { b.classList.add('in'); b.append(el('i', '', String(k + 1))); } if (x.feel < 5) b.style.setProperty('--c', tints[x.feel]); b.setAttribute('aria-pressed', String(k != null)); return b; }), ...(l.length ? [] : [el('p', 'rpTell', '맞는 순간이 없어요')])); more.hidden = l.length <= shown;
  }
  const body = el('div', 'scBody'), side = el('section', 'scA'), right = el('section', 'scB'), h = el('h2', '', title); h.id = 'scTitle';
  head.append(h, button('mnX', '✕', () => d.close(), T('close'))); side.append(count, grid, el('p', 'scSay', (n > 1 ? '칸을 끌면 차례가 바뀌어요. ' : '') + '가위로 자른 것은 여기에만 쓰이고, 원래 트리는 그대로예요.'));
  right.append(el('h3', '', '내가 담은 순간에서 고르기'), seek, box, more); body.append(side, right); foot.append(mix, go); d.replaceChildren(head, body, foot); draw(); from = document.activeElement; if (!d.open) d.showModal();
}
export { Gone };
