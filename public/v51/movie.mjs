// #3213 74 뮤비로 보기: 내 순간에서 몇 장면을 골라 날짜 차례로 짧게 잇는다(AI 를 쓰지 않는다). 확정 디자인 v7.12 의 mv.js.
//   유튜브 규칙: 영상 위에는 아무것도 얹지 않고, 자르거나 기울이지 않고, 소리를 바꾸거나 덧대지 않는다. 재생기는 하나다. 내려받거나 파일로 굽지 않는다.
//   그래서 꾸밈은 모두 영상의 둘레와 영상 사이에만 둔다. 사이 장면이 도는 동안에는 다음 영상을 소리도 재생도 없이 걸어만 둔다(player.js 의 warm).
import { gather } from './story-weave.mjs';
// 이 창에서만 쓰는 말. 첫 화면이 받지 않게 창을 열 때 함께 온다
for (const [k, s] of Object.entries({
 mv_night: "밤에 피는 꽃",
 mv_nightSay: "순간마다 꽃이 한 겹씩 피어요",
 mv_tape: "마음 테이프",
 mv_tapeSay: "감정길을 따라 테이프가 돌아요",
 mv_film: "시네마틱",
 mv_filmSay: "영화 예고편처럼 크게",
 mv_spring: "봄 편지",
 mv_springSay: "꽃잎과 메모가 편지가 돼요",
 mv_title: "{x|이|}에게 빠진 {n}일",
 mv_mine: "내가 멈춘 {n}일",
 mv_mineAt: "내가 멈춘 순간",
 mv_info: "순간 {n}개에서 고른 {k}장면 · {t}쯤",
 mv_sec: "{n}초",
 mv_min: "{n}분",
 mv_play: "▶ 틀기",
 mv_no: "{n}번째 순간",
 mv_day: "{n}일째",
 mv_same: "같은 날, 또",
 mv_d1: "다음 날",
 mv_d2: "이틀 뒤",
 mv_d3: "사흘 뒤",
 mv_d4: "나흘 뒤",
 mv_d5: "닷새 뒤",
 mv_days: "{n}일 뒤",
 mv_months: "{n}달 뒤",
 mv_years: "{n}년 뒤",
 mv_days1: "빠진 날",
 mv_stops: "멈춘 순간",
 mv_feel: "가장 많은 느낌",
 mv_again: "다시 보기",
 mv_other: "다른 분위기로",
 mv_nth: "{n}번째 장면",
 mv_few: "순간이 셋은 있어야 뮤비로 엮을 수 있어요",
 mv_soundOn: "소리 켜기",
 mv_soundOff: "소리 끄기",
 mv_ai: "배경 AI 그림"
})) (globalThis.LT_LANG_FALLBACK?.ko || LANG)[k] ??= s;
const { el, button } = LT, { tints, mood, feelName } = Feel51, A = '/v51/mv/', DAY = 864e5, SKINS = ['night', 'tape', 'film', 'spring'], YT = /^[\w-]{11}$/;
const box = el('dialog'); box.id = 'movie'; box.setAttribute('aria-labelledby', 'mvTitle'); document.body.append(box);
const low = new Set(), slot = el('div', 'mvSlot');      // low: 큰 그림이 없는 영상(없으면 회색 그림이 오므로 작은 것을 쓴다)
let S = null, at = 0, timer = 0, player = null, sent = false, bg, page, bar, mute, skin = 'night', turn = 0, loudest = 60;

const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches, phone = () => innerWidth < 761;
const noon = (t) => new Date(new Date(t).toDateString()).getTime(), gap = (a, b) => Math.round((noon(b) - noon(a)) / DAY), md = (t) => { const d = new Date(t); return T('bg_md', { m: d.getMonth() + 1, d: d.getDate() }); };
const said = (x) => String(x.memo || x.m.note || '').replace(/\s+/g, ' ').trim(), tube = (m) => (!m.kind || m.kind === 'youtube') && YT.test(m.id);
const pic = (m, big) => (tube(m) ? 'https://i.ytimg.com/vi/' + m.id + '/' + (big && !low.has(m.id) ? 'hq720' : 'mqdefault') + '.jpg' : /^https:\/\/[^"'()\\\s]+$/.test(m.poster || '') ? m.poster : '');
const paper = (e, m) => { const l = [pic(m, true), pic(m)].filter(Boolean); if (l.length) e.style.backgroundImage = [...new Set(l)].map((u) => 'url("' + u + '")').join(','); return e; };
// 장면 길이: 처음은 넉넉하게, 가운데는 빠르게, 가장 길게 적은 순간에서 오래. 적은 글이 길면 읽을 만큼 늘린다
export function clip(x, i, peak) {
  const m = x.m, want = Math.max(i === peak ? 10 : i === 0 ? 8 : 6, Math.min(12, 3.5 + said(x).length / 7)), real = !m.whole && m.end > m.start, from = m.start || 0, hit = m.hit || from;
  const start = real ? (m.end - from <= want ? from : Math.max(from, Math.min(hit - want * 0.5, m.end - want))) : hit > from ? Math.max(0, hit - want * 0.5) : from;
  return { ...m, start, hit: start, end: real ? Math.min(m.end, start + want) : start + want, whole: false };
}
// 사이 글: 날짜에서 셈한 사실만 적는다. 날짜를 모르면 몇 번째 순간인지만 적는다
export function when(items, i) {
  const a = items[i - 1]?.at, b = items[i].at; if (!b || i && !a) return T('mv_no', { n: i + 1 }); if (!i) return T('bg_first');
  const d = gap(a, b); return d < 1 ? T('mv_same') : d >= 360 ? T('mv_years', { n: Math.round(d / 365) }) : d >= 45 ? T('mv_months', { n: Math.round(d / 30) }) : d <= 5 ? T(`mv_d${d}`) : T('mv_days', { n: d });
}

// ---------- 재생기 하나 ----------
const quiet = () => Volume.now === 0, tone = () => { if (mute) mute.textContent = T(quiet() ? 'mv_soundOn' : 'mv_soundOff'); };
const later = (ms) => { clearTimeout(timer); timer = setTimeout(next, ms); }, next = () => { if (S && at < S.list.length - 1) go(at + 1); };
function engine() {
  return player ??= makePlayer(slot, { focusBack: () => box, state: tone, end: () => { if (S?.list[at].k === 'shot') next(); }, fail: () => { if (S?.list[at].k === 'shot') next(); },
    tick: (t) => { if (S?.list[at].k !== 'shot' || !player.playing()) return; if (!sent) { sent = true; clearTimeout(timer); } const c = S.now; bar.style.setProperty('--in', Math.max(0, Math.min(1, (t - c.start) / Math.max(1, c.end - c.start)))); } });
}
const ready = (i) => { const x = S.items[i]; if (x && tube(x.m)) void makePlayer.warm(clip(x, i, S.peak)); };
function roll(i) { S.now = clip(S.items[i], i, S.peak); sent = false; void engine().play(S.now); tone(); later(14000); }      // 14초 안에 움직이지 않으면 다음으로
// 영상이 놓일 자리: 화면 크기에서 셈한다. 유튜브가 정한 가장 작은 크기(200)보다 늘 크다
export function room(m, W, H, spring) {
  W -= spring ? 30 : 0; const ph = W < 761, up = !!m.vertical, h = up ? Math.min(ph ? H * 0.6 : H * 0.72, (ph ? W * 0.86 : W * 0.5) * 16 / 9) : Math.min(ph ? W * 0.94 * 9 / 16 : W * 0.58 * 9 / 16, H * 0.62);
  return [Math.max(200, up ? h * 9 / 16 : h * 16 / 9), Math.max(200, h)];
}
const size = (m) => room(m, innerWidth, innerHeight, skin === 'spring');

// ---------- 바탕 ----------
const NS = 'http://www.w3.org/2000/svg', line = (d, stroke, width, dash) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('stroke', stroke); p.setAttribute('stroke-width', width); if (dash) p.setAttribute('stroke-dasharray', dash); return p; };
const frameOf = (g) => g.k === 'open' ? 0 : g.k === 'end' ? 47 : ((g.i + 1) / (S.items.length + 1)) * 47;
const BG = {
  night: {
    on() { const c = el('canvas', 'mvFlower'); bg.append(c); S.f = 0; S.fr ??= new Map(); this.c = c; },
    load(a, b) {
      S.fr ??= new Map(); const lo = Math.max(0, Math.floor(a)), hi = Math.min(47, Math.ceil(b)), wait = [];
      for (let n = lo; n <= hi; n++) if (!S.fr.has(n)) { const im = new Image(); im.src = A + 'bloom' + String(n).padStart(2, '0') + '.webp'; S.fr.set(n, im); }
      for (let n = lo; n <= hi; n++) { const im = S.fr.get(n); if (!im.complete) wait.push(new Promise((r) => { const done = () => r(); im.addEventListener('load', done, { once: true }); im.addEventListener('error', done, { once: true }); })); }
      return Promise.all(wait);
    },
    to(v, ms) {
      const a = S.f, b = v * 47, t0 = performance.now(), mark = ++S.ft, lo = Math.min(a, b), hi = Math.max(a, b);
      const watch = () => {
        if (!S || mark !== S.ft || !this.c.isConnected) return;
        const at = Math.floor(b), need = new Set([at, b - at > 0.02 ? at + 1 : at]);
        for (const n of need) { const im = S.fr?.get(n); if (im && !im.complete) im.addEventListener('load', () => { if (!S || mark !== S.ft || !this.c.isConnected) return; this.draw(); }, { once: true }); }
      };
      const step = () => { if (!S || mark !== S.ft || !this.c.isConnected) return; const k = calm() || !ms ? 1 : Math.min(1, (performance.now() - t0) / ms), e = k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2; S.f = a + (b - a) * e; this.draw(); if (k < 1) requestAnimationFrame(step); else watch(); };
      void this.load(lo, hi); step();
    },
    draw() {
      const c = this.c, g = c.getContext('2d'), r = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight; if (c.width !== Math.round(W * r) || c.height !== Math.round(H * r)) { c.width = Math.round(W * r); c.height = Math.round(H * r); } g.setTransform(r, 0, 0, r, 0, 0);
      const w = Math.max(W, Math.min(H * 16 / 9, W * 1.7)), h = w * 9 / 16, x = (W - w) / 2, y = H - h + (H > h ? 0 : (h - H) * 0.35), i = Math.floor(S.f), k = S.f - i, end = g.createLinearGradient(0, y + h * 0.84, 0, y + h * 0.93); end.addColorStop(0, '#03020800'); end.addColorStop(1, '#030208');
      const put = (n, o) => { let im = S.fr?.get(n); if (!im?.complete || !im.naturalWidth) { im = null; for (let d = 1; d < 48 && !im; d++) for (const q of [n - d, n + d]) { const c = S.fr?.get(q); if (c?.complete && c.naturalWidth) { im = c; break; } } } if (!im?.complete || !im.naturalWidth) return; g.globalAlpha = o; g.drawImage(im, x, y, w, h); }; g.fillStyle = '#030208'; g.fillRect(0, 0, W, H); put(i, 1); if (k > 0.02) put(i + 1, k); g.globalAlpha = 1; g.fillStyle = end; g.fillRect(0, y + h * 0.84, W, h * 0.16 + 2);
    }
  },
  tape: {
    on() {
      const n = S.items.length, raw = [], heart = (t) => [16 * Math.sin(t) ** 3, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]; let len = 0; for (let k = 0; k <= 1200; k++) { const p = heart(k / 1200 * Math.PI * 2); if (k) len += Math.hypot(p[0] - raw[k - 1][0], p[1] - raw[k - 1][1]); raw.push([...p, len]); }
      const z = Math.max(4, n) * 640 / len, pt = (q) => { const w = ((q % 1) + 1) % 1 * len, k = Math.max(1, raw.findIndex((p) => p[2] >= w)), a = raw[k - 1], b = raw[k], f = (w - a[2]) / ((b[2] - a[2]) || 1); return [(a[0] + (b[0] - a[0]) * f) * z, (a[1] + (b[1] - a[1]) * f) * z]; };
      S.road = S.items.map((x, i) => { const q = (i + 0.5) / n, p = pt(q), a = pt(q - 0.012), b = pt(q + 0.012); let r = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI; if (r > 90) r -= 180; if (r < -90) r += 180; return { x: p[0], y: p[1], r }; });
      const d = 'M' + raw.filter((p, k) => k % 6 === 0).map((p) => (p[0] * z).toFixed(1) + ' ' + (p[1] * z).toFixed(1)).join('L') + 'Z', w = el('div', 'mvWorld'), R = 16 * z + 260, svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', [-R, -R, 2 * R, 2 * R].join(' ')); svg.setAttribute('fill', 'none'); svg.setAttribute('stroke-linejoin', 'round'); for (const [k, v] of [['left', -R], ['top', -R], ['width', 2 * R], ['height', 2 * R]]) svg.style.setProperty(k, v + 'px');
      svg.append(...S.items.map((x, i) => { const s = []; for (let k = 0; k <= 16; k++) s.push(pt((i + k / 16) / n).map((v) => v.toFixed(1)).join(' ')); return line('M' + s.join('L'), x.feel < 5 ? tints[x.feel] : '#d9cdb8', 330); }), line(d, '#1b1512', 306), line(d, '#efe6d6', 286, '20 26'), line(d, '#1b1512', 250)); w.append(svg);
      S.items.forEach((x, i) => { const p = S.road[i], f = paper(el('i', 'mvFrame'), x.m); f.style.setProperty('left', p.x + 'px'); f.style.setProperty('top', p.y + 'px'); f.style.setProperty('--r', p.r + 'deg'); w.append(f); }); bg.append(w); this.w = w; S.R = R;
    },
    cam(i, k, ms, y = innerHeight * 0.46) { const w = this.w, p = i < 0 ? { x: 0, y: 0, r: 0 } : S.road[i]; if (i < 0) y = innerHeight * (phone() ? 0.24 : 0.5); w.style.transition = ms && !calm() ? 'transform ' + ms + 'ms cubic-bezier(.6,0,.2,1)' : 'none'; w.style.transform = 'translate(' + innerWidth / 2 + 'px,' + y + 'px) scale(' + k + ') rotate(' + -p.r + 'deg) translate(' + -p.x + 'px,' + -p.y + 'px)'; },
    whole() { return phone() ? innerWidth * 0.86 / (2 * S.R * 0.84) : Math.min(innerWidth * 0.98, innerHeight * 1.22) / (2 * S.R * 0.84); }
  },
  film: { on() { bg.append(el('div', 'mvStill')); }, still(m) { const w = bg.firstChild; w.append(paper(el('i'), m)); while (w.children.length > 2) w.firstChild.remove(); } },
  spring: { on() { const c = el('div', 'mvPetals'); for (let k = 0; k < (calm() ? 0 : 16); k++) { const p = el('i', k % 3 ? 'one' : ''); for (const [a, v] of [['--x', k * 61 % 100 + 'vw'], ['--d', 9 + k * 7 % 8 + 's'], ['--w', -(k * 5 % 13) + 's'], ['--z', 16 + k * 9 % 22 + 'px']]) p.style.setProperty(a, v); c.append(p); } bg.append(el('i', 'mvFl a'), el('i', 'mvFl b'), c); } }
};
function dress() { ++turn; bg.replaceChildren(); ++S.ft; box.dataset.skin = skin; BG[skin].on(); bg.classList.remove('on'); requestAnimationFrame(() => bg?.classList.add('on')); }
// 영상 칸이 놓인 높이에 테이프의 그 칸을 맞춘다
const height = () => { const r = page.querySelector('.mv-shot .mvSlot')?.getBoundingClientRect(); return r?.height ? r.top + r.height / 2 : innerHeight * 0.46; };
// 지금 장면에 맞는 바탕
function scene(g, quick) {
  const n = S.items.length, i = g.k === 'open' ? -1 : g.k === 'end' ? n : g.i;
  if (skin === 'night') BG.night.to(g.k === 'open' ? 0 : g.k === 'end' ? 1 : (i + 1) / (n + 1), quick ? 0 : g.k === 'end' ? 2600 : 1900);
  if (skin === 'tape') { if (g.i == null) BG.tape.cam(-1, BG.tape.whole(), quick || g.k === 'open' ? 0 : 2600); else { const m = S.items[i].m, z = m.vertical ? Math.min(1.15, innerHeight / 620) : size(m)[0] / 392; BG.tape.cam(i, g.k === 'shot' ? z : Math.min(z, 0.95) * 0.72, quick ? 0 : g.k === 'shot' ? 700 : 1500, height()); } }
  if (skin === 'film') BG.film.still((S.items[i] || S.items[i < 0 ? S.peak : n - 1]).m);
}

// ---------- 장면 ----------
const words = (tag, cls, t) => { const w = el(tag, cls); t.split(' ').forEach((x, k) => { const s = el('span', '', x + ' '); s.style.setProperty('--k', k); w.append(s); }); return w; };
const long = () => { const s = S.items.reduce((a, x, i) => { const c = clip(x, i, S.peak); return a + c.end - c.start + 1.9; }, 5); if (s < 56) return T('mv_sec', { n: Math.round(s / 5) * 5 }); const t = Math.round(s / 10) * 10, m = Math.floor(t / 60); return T('mv_min', { n: m }) + (t % 60 ? ' ' + T('mv_sec', { n: t % 60 }) : ''); };
const VIEW = {
  open(v) {
    const t = el('div', 'mvOpen'), row = el('div', 'mvPick');
    row.append(...SKINS.map((k) => { const b = button('', '', () => { skin = k; storeLocal('movieSkin', k); dress(); scene(S.list[0], true); for (const x of row.children) x.setAttribute('aria-pressed', x === b); }); b.append(el('b', '', T(`mv_${k}`)), el('small', '', T(`mv_${k}Say`))); b.dataset.k = k; b.setAttribute('aria-pressed', k === skin); return b; }));
    const play = button('mvGo', T('mv_play'), () => go(1)); t.append(words('h1', '', S.title), el('p', '', T('mv_info', { n: S.all, k: S.items.length, t: long() })), play, row); v.append(t); ready(0); return play;
  },
  bridge(v, g) {
    const x = S.items[g.i], t = el('div', 'mvBridge'), a = S.items[0].at;
    if (skin === 'spring') { const p = el('figure', 'mvPola'); p.append(paper(el('i'), x.m), el('figcaption', '', x.at ? md(x.at) : '')); t.append(p); }
    t.append(el('small', '', x.at ? md(x.at) + (g.i && a ? ' · ' + T('mv_day', { n: gap(a, x.at) + 1 }) : '') : ''), words('h2', '', when(S.items, g.i))); v.append(t); if (skin === 'tape') Sound.hit(8); else Sound.pop(g.i); later(calm() ? 1200 : g.i ? 1650 : 2100); ready(g.i);
  },
  shot(v, g) {
    const x = S.items[g.i], [w, h] = size(x.m), t = el('div', 'mvShot' + (x.m.vertical ? ' up' : '')), memo = said(x), side = el('div', 'mvSay'); slot.style.width = w + 'px'; slot.style.height = h + 'px';
    if (x.feel < 5) { const f = el('span', 'mvFeel', feelName(x.feel)); f.style.setProperty('--c', tints[x.feel]); side.append(f); t.style.setProperty('--c', tints[x.feel]); }
    if (memo) side.append(words('blockquote', memo.length > 60 ? 'mvLong' : '', memo.slice(0, 140))); if (x.at) side.append(el('small', '', md(x.at))); t.append(slot, ...(side.children.length ? [side] : [])); v.append(t); roll(g.i);
  },
  end(v) {
    const top = Math.max(...S.feels) ? S.feels.indexOf(Math.max(...S.feels)) : -1, t = el('div', 'mvEnd'), f = el('div', 'mvNums'), one = (a, b) => { const d = el('div'); d.append(el('b', '', a), el('span', '', b)); return d; };
    f.append(...(S.days ? [one(T('bg_days', { n: S.days }), T('mv_days1'))] : []), one(T('bg_times', { n: S.all }), T('mv_stops')), ...(top < 0 ? [] : [one(feelName(top), T('mv_feel'))]));
    const a = el('div', 'mvActs'), id = S.id, again = button(id ? 'mvLine' : 'mvGo', T('mv_again'), () => go(1)), brag = id ? button('mvGo', T('bg_open'), () => { close(); void import('./brag.mjs').then((m) => m.open(id)); }) : null;
    a.append(...(brag ? [brag] : []), again, button('mvLine', T('mv_other'), () => go(0))); t.append(words('h2', '', S.title), f, a); v.append(t); return brag || again;
  }
};
export function go(i, quick) {
  if (!S) return; clearTimeout(timer); player?.drop(); at = Math.max(0, Math.min(S.list.length - 1, i)); const g = S.list[at], v = el('div', 'mvPage mv-' + g.k), had = page.contains(document.activeElement);
  page.replaceChildren(v); box.dataset.k = g.k; bar.style.setProperty('--in', 0); [...bar.children].forEach((b, k) => { b.className = g.k === 'open' ? '' : g.k === 'end' || k < g.i ? 'was' : k === g.i && g.k === 'shot' ? 'now' : ''; if (g.k === 'shot' && k === g.i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
  const focus = VIEW[g.k](v, g); scene(g, quick); if (skin === 'night' && g.k !== 'open' && S.list[at + 1]) { const a = frameOf(g), b = frameOf(S.list[at + 1]); void BG.night.load(Math.min(a, b), Math.max(a, b)); } if (focus) focus.focus({ preventScroll: true }); else if (had) box.focus({ preventScroll: true });
}

// 지워진 영상은 뺀다(그림이 없는 것으로 안다). 같은 때의 다른 순간이 있으면 그것으로 바꾼다.
// 볼 수 없는 영상에 유튜브가 주는 회색 그림: 네 귀퉁이가 모두 같은 밝은 회색이다
const blank = (i) => { try { const c = document.createElement('canvas'); c.width = 16; c.height = 9; const g = c.getContext('2d'); g.drawImage(i, 0, 0, 16, 9); const p = [[0, 0], [15, 0], [0, 8], [15, 8]].map(([x, y]) => [...g.getImageData(x, y, 1, 1).data]); return p.every((q) => q[0] > 140 && q[0] < 245 && Math.abs(q[0] - q[1]) < 5 && Math.abs(q[1] - q[2]) < 5 && Math.abs(q[0] - p[0][0]) < 5); } catch { return false; } };
const look = (src, cors, done) => new Promise((r) => { const i = new Image(), t = setTimeout(() => r(done(null)), 2500); if (cors) i.crossOrigin = 'anonymous'; i.onload = () => { clearTimeout(t); r(done(i)); }; i.onerror = () => { clearTimeout(t); r(done(false)); }; i.src = src; });
const seen = (i) => i === null || !!i && i.naturalWidth > 120;
async function alive(m) { if (!tube(m)) return true; const ok = await look(pic(m), true, (i) => (i === false ? null : seen(i) && !(i && blank(i)))); return ok === null ? look(pic(m), false, seen) : ok; }      // 그림의 색을 읽지 못하게 막혔으면 크기만 본다
// 한 사람의 순간으로(id 가 없으면 모두). n: 몇 장면
export async function open(id = '', n = 8) {
  const mark = ++turn, trees = Store.trees.map((t) => ({ ...t, moments: t.moments.filter((m) => tube(m) || m.kind === 'tiktok' && m.videoId) })), how = { whoOf: (m, t) => People.wide(m, t), hit: (...a) => Folks.hit(...a), mood };
  const got = gather(trees, { who: id ? [id] : [], days: 0, from: '', to: '', tree: '', n }, how), kept = (await Promise.all(got.items.map(async (x) => { if (await alive(x.m)) return x; for (const a of x.alts.slice(0, 3)) if (await alive(a.m)) return a; return null; }))).filter(Boolean).sort((a, b) => (a.at || Infinity) - (b.at || Infinity) || 0);
  if (mark !== turn || box.open) return false; if (kept.length < 3) { LT.toast(T('mv_few')); return false; }
  await Promise.all(kept.filter((x) => tube(x.m)).map((x) => look(pic(x.m, true), false, (i) => { if (i === false || i && i.naturalWidth <= 120) low.add(x.m.id); }))); if (mark !== turn || box.open) return false;
  const dates = got.all.map((x) => x.at).filter(Boolean), days = dates.length ? gap(Math.min(...dates), Math.max(...dates)) + 1 : 0, half = Math.floor(kept.length / 2), feels = [0, 0, 0, 0, 0]; for (const x of got.all) { const k = mood(x.m); if (k < 5) feels[k]++; }
  const peak = kept.reduce((b, x, i) => (i >= kept.length / 2 && said(x).length >= said(kept[b]).length ? i : b), half), name = id ? People.call(id) : '';
  S = { id, items: kept, peak, all: got.all.length, feels, days, ft: 0, title: name ? T(days ? 'mv_title' : 'bg_fellAt', { x: name, n: days }) : T(days ? 'mv_mine' : 'mv_mineAt', { n: days }), list: [{ k: 'open' }, ...kept.flatMap((x, i) => [{ k: 'bridge', i }, { k: 'shot', i }]), { k: 'end' }] };
  skin = SKINS.includes(readLocal('movieSkin')) ? readLocal('movieSkin') : 'night';
  const top = el('header'), h = el('b', '', S.title); h.id = 'mvTitle'; mute = button('mvBtn', '', () => { if (quiet()) Volume.set(loudest); else { loudest = Volume.now; Volume.set(0); } tone(); }); top.append(h, mute, button('mvBtn mvX', '✕', close, T('close'))); tone();
  bg = el('div', 'mvBg'); page = el('div', 'mvBody'); bar = el('footer'); bar.append(...kept.map((x, i) => { const b = button('', '', () => go(1 + i * 2), T('mv_nth', { n: i + 1 })); b.append(el('i')); return b; }));
  if (skin === 'night') { S.fr ??= new Map(); await BG.night.load(0, 0); if (mark !== turn || box.open) return false; }
  box.replaceChildren(bg, page, top, bar, el('small', 'mvBy', T('mv_ai'))); box.tabIndex = -1; LT.quiet?.(); box.showModal(); dress(); go(0, true); return true;
}
function rest() { clearTimeout(timer); ++turn; if (S?.fr) { for (const im of S.fr.values()) if (!im.complete) im.src = 'data:,'; S.fr.clear(); } S = null; player?.drop(); makePlayer.cool(); box.replaceChildren(); bg = page = bar = mute = null; }
export function close() { if (box.open) box.close(); rest(); }
box.addEventListener('close', () => { if (!box.open && S) rest(); }); addEventListener('popstate', () => { if (box.open) close(); });
box.addEventListener('keydown', (e) => { if (!S || e.altKey || e.ctrlKey || e.metaKey) return; if (e.key === 'ArrowRight') next(); else if (e.key === 'ArrowLeft') go(at - (S.list[at].k === 'shot' ? 3 : 2)); else return; e.preventDefault(); e.stopPropagation(); });
let rs = 0; addEventListener('resize', () => { if (!S) return; clearTimeout(rs); rs = setTimeout(() => { if (!S) return; const g = S.list[at]; if (g.k === 'shot') { const [w, h] = size(S.items[g.i].m); slot.style.width = w + 'px'; slot.style.height = h + 'px'; } scene(g, true); }, 120); });
export const now = () => (S ? { at, k: S.list[at].k, i: S.list[at].i, n: S.list.length, clip: S.now } : null);
