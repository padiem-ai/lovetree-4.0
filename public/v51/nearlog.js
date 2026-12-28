// 체험에서 한 것이 남는 곳(디자인 11판 mine11.js): 나의 공간의 [체험]. 티켓 · 배운 춤 · 내 캐릭터를 읽어 보여 줄 뿐이고 새로 저장하지 않는다.
//   이 기기와 계정은 keep11.js 가 맞춘다. 처음 볼 때 받는다.
import { sync, dances } from './keep11.js';
import { call } from './vip/post9.js';
const { el, button } = LT, raw = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, list = (k) => { const l = raw(k, []); return Array.isArray(l) ? l : []; };
const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: import.meta.resolve('/v51/nearlog.css') });
export const ready = new Promise((ok) => { css.onload = css.onerror = ok; document.head.append(css); });
let shows = null; const stage = () => (shows ??= fetch(import.meta.resolve('/v51/vip/data.json')).then((r) => r.json()).then((j) => j.무대.map((m) => ({ key: m.이름 + '|' + m.곳 + '|' + m.날 + (m.팀 ? '|' + m.누구 : ''), who: m.누구, song: m.이름, where: m.곳, day: m.날.replace(/-/g, '.'), sport: !!m.종류, ids: m.자리들.map((x) => x.id), pic: (m.자리들.find((x) => x.자리 === '전체') || m.자리들[0]).id }))).catch(() => { shows = null; return []; }));
export async function data() {
  await sync().catch(() => {}); const [s, d, edits] = await Promise.all([stage(), dances().catch(() => []), call('GET', '/api/v5/edits').then((v) => (v.on === true ? v.edits : [])).catch(() => [])]), stubs = raw('vip1633.stubs', {}) || {}, ms = list('vip1633.moments'), of = (x) => ms.filter((m) => x.ids.includes(m.id));
  return { tickets: s.filter((x) => !x.sport && (stubs[x.key] || of(x).length)).map((x) => ({ ...x, stub: stubs[x.key], n: of(x).length })).sort((a, b) => (b.stub?.last || 0) - (a.stub?.last || 0)), eyes: s.filter((x) => x.sport && of(x).length).map((x) => ({ ...x, last: of(x).at(-1), n: of(x).length })), edits, dances: d, chars: list('lt72.dance.chars') };
}
export const total = (x) => x.tickets.length + x.eyes.length + x.edits.length + x.dances.length + x.chars.length;
const md = (t) => { const d = new Date(t); return (d.getMonth() + 1) + '월 ' + d.getDate() + '일'; }, pic = (id) => { const i = el('img'); i.alt = ''; i.loading = 'lazy'; i.src = 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg'; return i; };
const vip = (id, more = '') => { try { sessionStorage.setItem('lt72.vipFrom', '/space'); } catch { /* 돌아올 자리는 없어도 된다 */ } location.href = '/v51/vip/?v=' + encodeURIComponent(id) + more; };
export async function draw(box) {
  await ready; const x = await data(), w = el('div', 'my11'), part = (t, l) => { if (!l.length) return; const s = el('section'), g = el('div'), h = el('h3', '', t + ' '); h.append(el('small', '', String(l.length))); g.append(...l); s.append(h, g); w.append(s); };
  part('티켓', x.tickets.map((t) => { const m = t.stub?.m || 1, b = button('my11Tk', '', () => vip(t.pic, '&hall=1')); b.style.backgroundImage = 'url(/v51/vip/ticket' + (m === 1 ? 2 : m) + '.webp)'; b.append(el('small', '', t.where + ' · ' + t.day), el('b', '', t.who), el('span', '', t.song), el('small', '', (t.stub ? md(t.stub.at) + '에 끊음' : '다녀온 공연') + (t.n ? ' · 순간 ' + t.n : ''))); return b; }));
  part('내가 된 순간', x.eyes.map((t) => { const b = button('my11Pic', '', () => vip(t.last.id, '&t=' + Math.floor(t.last.start || 0))); b.append(pic(t.last.id), el('b', '', t.who + ' · ' + t.song), el('small', '', t.last.seat || '')); return b; }));
  part('내 방송', x.edits.slice(0, 30).map((e) => { const b = button('my11Pic', '', () => { location.href = '/v51/vip/edit/?cut=' + e.stage + '&c=' + e.cut + '&e=' + e.id; }); b.append(pic(/~([\w-]{11})/.exec(e.cut)?.[1] || e.stage), el('b', '', e.title), el('small', '', e.song + ' · 컷 ' + (e.cut.split('.').length - 1))); return b; }));
  part('배운 춤', x.dances.map((d) => { const b = button('my11Pic', '', () => { location.href = '/v51/dance/' + (d.yt ? '?v=' + encodeURIComponent(d.yt) : ''); }); b.append(d.yt ? pic(d.yt) : el('i', '', '♪'), el('b', '', d.name || '배운 춤'), el('small', '', md(d.at) + '에 배움')); return b; }));
  part('내 캐릭터', x.chars.map((c) => { const b = button('my11Me', '', () => { location.href = '/v51/dance/?who=' + encodeURIComponent(c.id); }), i = el('img'); i.alt = ''; if (c.icon) i.src = c.icon; b.append(c.icon ? i : el('i', '', '🙂'), el('b', '', c.name || '내 캐릭터')); return b; }));
  if (!w.childElementCount) { const e = el('div', 'my11None'); e.append(el('b', '', '아직 남은 것이 없어요'), el('p', '', '티켓을 끊거나, 춤을 배우거나, 캐릭터를 꾸미면 여기에 모여요'), button('yes', '체험하러 가기', () => LT.go('/play?c=cam'))); w.append(e); }
  box.replaceChildren(w);
}
