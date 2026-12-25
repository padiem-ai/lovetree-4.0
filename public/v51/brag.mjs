// #3213 75 자랑하기: 한 사람에게 빠진 날들을 그림 한 장으로. 확정 디자인 v7.12 의 brag.js.
//   그림은 이 기기 안에서 그린다. 센 숫자와 이름만 들어가고, 메모와 영상 사진은 넣지 않는다. 서버를 부르지 않는다.
//   담은 날이 적혀 있지 않은 순간은 수에만 넣고 날짜를 지어내지 않는다.
import { ymd } from './story-weave.mjs';
const { el, button } = LT, { tints, mood, feelName } = Feel51, DAY = 864e5;
export const LOOKS = [['lemon', 'bg_lemon'], ['night', 'bg_night'], ['spring', 'bg_spring']], SIZES = [['bg_tall', 1080, 1920], ['bg_post', 1080, 1350]];
const d = el('dialog'); d.id = 'brag'; d.setAttribute('aria-labelledby', 'bgTitle'); document.body.append(d);
d.addEventListener('click', (e) => { if (e.target === d) d.close(); }); d.addEventListener('close', () => { if (d.open) return; d.replaceChildren(); live = null; });
let live = null;

const noon = (t) => new Date(ymd(t) + 'T12:00').getTime();
export const say = (t, now = Date.now()) => { const k = Math.round((noon(now) - noon(t)) / DAY), x = new Date(t), v = { y: x.getFullYear(), m: x.getMonth() + 1, d: x.getDate() }; return k === 0 ? T('today') : k === 1 ? T('bg_yesterday') : T(v.y === new Date(now).getFullYear() ? 'bg_md' : 'bg_ymd', v); };
// 그림에 들어가는 것 전부. 메모 · 한마디 · 영상 제목은 여기서부터 없다
export function facts(id) {
  const list = Space51.fell(id).list, feels = [0, 0, 0, 0, 0], by = new Map(); for (const x of list) { const k = mood(x.m); if (k < 5) feels[k]++; }
  const dated = list.filter((x) => x.m.at > 0).map((x) => ({ at: x.m.at, feel: mood(x.m) })).sort((a, b) => a.at - b.at); for (const x of dated) { const k = ymd(x.at); by.set(k, [...(by.get(k) || []), x]); }
  const first = dated[0]?.at || 0, last = dated.at(-1)?.at || 0;
  return { name: People.call(id), n: list.length, feels, dated, by, first, last, days: dated.length ? Math.round((noon(last) - noon(first)) / DAY) + 1 : 0, peak: [...by].sort((a, b) => b[1].length - a[1].length)[0] || null };
}

const load = (s) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = s; }), F = (w, s) => w + ' ' + s + 'px "Pretendard Variable",Pretendard,sans-serif';
export async function draw(g, look, W, H) {
  const dark = look === 'night', ink = dark ? '#fff' : '#231f17', dim = dark ? '#ffffffb8' : '#231f17a8', cv = document.createElement('canvas'), c = cv.getContext('2d'), M = 84, big = H > 1500; cv.width = W; cv.height = H;
  const text = (t, x, y, w, s, col = ink, al = 'left', sp = -0.045) => { c.font = F(w, s); c.letterSpacing = s * sp + 'px'; c.textAlign = al; c.fillStyle = col; c.fillText(t, x, y); return c.measureText(t).width; };
  const fit = (t, w, s, max) => { for (; s > 30; s -= 2) { c.font = F(w, s); c.letterSpacing = s * -0.06 + 'px'; if (c.measureText(t).width <= max) break; } return s; };
  const box = (x, y, w, h, r, f) => { c.fillStyle = f; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); }, fade = (y, h, col) => { const f = c.createLinearGradient(0, y, 0, y + h); f.addColorStop(0, col); f.addColorStop(1, col + '00'); c.fillStyle = f; c.fillRect(0, y - 2, W, h + 4); };
  const lines = g.days ? [T('bg_fell', { x: g.name }), T('bg_days', { n: g.days }), T('bg_all', { n: g.n })] : [T('bg_fellAt', { x: g.name }), T('bg_count', { n: g.n }), ''];
  try { await document.fonts.load(F(900, 90), lines.join('')); } catch { /* 글꼴을 못 받으면 있는 글꼴로 그린다 */ }
  const pic = await load(dark ? '/v51/mv/tree.webp' : look === 'spring' ? '/v51/mv/flowers.webp' : LT.lemon(Brand.now));
  if (dark) { c.fillStyle = '#070818'; c.fillRect(0, 0, W, H); if (pic) { const h = big ? 860 : 640, w = h * 16 / 9; c.drawImage(pic, (W - w) / 2, H - h, w, h); fade(H - h, 260, '#070818'); } }
  else if (look === 'spring') { c.fillStyle = '#fbf6ec'; c.fillRect(0, 0, W, H); if (pic) { const w = W * 1.05, y = H - w * (big ? 0.62 : 0.42); c.drawImage(pic, -20, y, w, w); fade(y, 280, '#fbf6ec'); } }
  else { c.fillStyle = '#ffe04d'; c.fillRect(0, 0, W, H); c.fillStyle = '#ffd21f'; c.beginPath(); c.arc(W * 0.86, H * 0.99, W * 0.62, 0, 7); c.fill(); if (pic) { const w = big ? 420 : 290; c.drawImage(pic, W - w - 50, H - w * pic.height / pic.width - (big ? 120 : 70), w, w * pic.height / pic.width); } }
  let y = big ? 250 : 150; text(lines[0], M, y, 900, fit(lines[0], 900, big ? 112 : 96, W - 2 * M), ink, 'left', -0.06); y += big ? 230 : 196; text(lines[1], M, y, 900, fit(lines[1], 900, big ? 250 : 210, W - 2 * M), ink, 'left', -0.07);
  y += big ? 84 : 70; text(lines[2], M, y, 760, big ? 50 : 44, ink); y += big ? 90 : 62;
  // 느낌 띠
  const sum = g.feels.reduce((a, b) => a + b, 0), bw = W - 2 * M, order = [0, 1, 2, 3, 4].filter((k) => g.feels[k]).sort((a, b) => g.feels[b] - g.feels[a]), card = dark ? '#0d0e2bd0' : '#ffffffd9';
  if (sum) {
    const h = big ? 250 : 212, yy = y + 44; let x = M; box(M - 28, y, bw + 56, h, 40, card); c.save(); c.beginPath(); c.roundRect(M, yy, bw, 72, 22); c.clip();
    for (const k of order) { const w = g.feels[k] / sum * bw; c.fillStyle = tints[k]; c.fillRect(x, yy, w + 1, 72); if (w > 110) text(Math.round(g.feels[k] / sum * 100) + '%', x + w / 2, yy + 48, 840, 34, '#231f17', 'center'); x += w; }
    c.restore(); x = M; for (const k of order.slice(0, 4)) { c.fillStyle = tints[k]; c.beginPath(); c.arc(x + 13, yy + (big ? 131 : 120), 13, 0, 7); c.fill(); x += 40 + text(feelName(k) + ' ' + g.feels[k], x + 38, yy + (big ? 143 : 132), 720, 34, ink) + 28; }
    y += h + 28;
  }
  // 날마다 탑(두 달이 넘으면 달마다)
  const cols = []; if (g.days > 62) { let a = new Date(g.first); a = new Date(a.getFullYear(), a.getMonth(), 1); while (a <= g.last) { const k = ymd(a).slice(0, 7); cols.push([T('bg_month', { n: a.getMonth() + 1 }), g.dated.filter((i) => ymd(i.at).startsWith(k))]); a = new Date(a.getFullYear(), a.getMonth() + 1, 1); } }
  else for (let i = 0; i < g.days; i++) { const a = new Date(noon(g.first) + i * DAY); cols.push([(a.getMonth() + 1) + '.' + a.getDate(), g.by.get(ymd(a)) || []]); }
  if (cols.length > 1) {
    const h = big ? 430 : 320, most = Math.max(1, ...cols.map((k) => k[1].length)), cw = bw / cols.length, base = y + h - 62, step = Math.ceil(cols.length / 7), u = (h - 150) / most; box(M - 28, y, bw + 56, h, 40, card);
    cols.forEach(([t, l], i) => {
      const x = M + i * cw, n = [0, 0, 0, 0, 0, 0]; let yy = base; for (const z of l) n[z.feel < 5 ? z.feel : 5]++;
      c.save(); c.beginPath(); if (l.length) { c.roundRect(x + cw * 0.12, base - l.length * u, cw * 0.76, l.length * u, Math.min(14, cw * 0.2)); c.clip(); }
      n.forEach((v, k) => { if (!v) return; c.fillStyle = tints[k] || '#c9bfae'; c.fillRect(x, yy - v * u, cw, v * u + 1); yy -= v * u; }); c.restore();
      if (l.length === most) text(String(most), x + cw / 2, base - l.length * u - 14, 840, 32, ink, 'center'); if (i % step === 0) text(t, x + cw / 2, base + 40, 640, 25, dim, 'center');
    }); y += h + 28;
  }
  const rows = g.days ? [[T('bg_first'), say(g.first)], ...(g.peak[1].length > 1 ? [[T('bg_peak'), say(g.peak[1][0].at) + ' · ' + T('bg_times', { n: g.peak[1].length })]] : [])] : [], fw = (bw + 56 - 20 * (rows.length - 1)) / (rows.length || 1);
  rows.forEach(([a, b], i) => { const x = M - 28 + i * (fw + 20); box(x, y, fw, 142, 34, card); text(a, x + 32, y + 54, 640, 28, dim); text(b, x + 32, y + 106, 840, fit(b, 840, 40, fw - 60), ink); });
  text('LoveTree', M, H - (big ? 120 : 64), 900, big ? 56 : 46, ink); if (look !== 'lemon') text(T('bg_ai'), W - M, H - (big ? 120 : 64), 600, 24, dark ? '#ffffff99' : '#231f1799', 'right'); return cv;
}

export function open(id) {
  const g = facts(id); if (!g.n) return false; let look = readLocal('bragLook') || 'lemon', size = 0, turn = 0; if (!LOOKS.some((l) => l[0] === look)) look = 'lemon'; const me = live = { canvas: null };
  const head = el('header'), h2 = el('h2', '', T('bg_open')), view = el('div', 'bgView'), a = el('div', 'bgSeg'), b = el('div', 'bgSeg'), acts = el('div', 'bgActs'), touch = matchMedia('(pointer:coarse)').matches; h2.id = 'bgTitle';
  const name = () => T('bg_file', { x: g.name, n: g.days || g.n }).replace(/[\\/:*?"<>|\s]+/g, '_') + '.png', blob = () => new Promise((r, no) => me.canvas.toBlob((x) => (x ? r(x) : no(new Error('png'))), 'image/png'));
  const seg = (box, rows, now, pick) => box.replaceChildren(...rows.map((r, i) => { const x = button('', T(r[0]), () => { pick(i); paint().then(() => box.children[i]?.focus()); }); x.setAttribute('aria-pressed', i === now); return x; }));
  const paint = async () => {
    const k = ++turn; seg(a, LOOKS.map((l) => [l[1]]), LOOKS.findIndex((l) => l[0] === look), (i) => { look = LOOKS[i][0]; storeLocal('bragLook', look); }); seg(b, SIZES, size, (i) => { size = i; });
    const cv = await draw(g, look, SIZES[size][1], SIZES[size][2]); if (k !== turn || live !== me) return; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', T('bg_alt', { x: g.name, n: g.n })); me.canvas = cv; view.replaceChildren(cv); for (const x of acts.children) x.disabled = false;
  };
  const save = async () => { try { const u = URL.createObjectURL(await blob()), l = el('a'); l.href = u; l.download = name(); document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 20000); LT.toast(T('bg_saved')); } catch { LT.toast(T('pleaseTryAgain')); } };
  const send = async () => {
    try { const f = new File([await blob()], name(), { type: 'image/png' }); if (touch && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch (e) { if (e?.name !== 'AbortError') await save(); } return; } } catch { LT.toast(T('pleaseTryAgain')); return; }
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob() })]); LT.toast(T('bg_copied')); } catch { await save(); }
  };
  head.append(h2, button('mnX', '✕', () => d.close(), T('close'))); acts.append(button('yes', T(touch ? 'bg_send' : 'bg_copy'), send), button('line', T('bg_save'), save)); for (const x of acts.children) x.disabled = true;
  d.replaceChildren(head, view, a, b, el('p', 'bgSay', T('bg_none')), acts); LT.quiet?.(); if (!d.open) d.showModal(); void paint(); return true;
}
