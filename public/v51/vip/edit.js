// 내 방송: 다가가기에서 고른 카메라 차례를 칸마다 고치고, 이름을 붙여 여러 개 모으고, 같은 노래로 만든 다른 방송과 견준다.
//   영상은 저장하지 않는다. "노래 몇 초에 어느 카메라"만 적는다. 회원은 계정에, 손님은 이 기기에 둔다.
//   주소: /v51/vip/edit/?cut=공연&c=초*10~영상…끝&e=번호  ·  주소에 아무것도 없으면 내 방송 모두
import { VW, dress, lang, ready } from './words.js';
import { first } from './member.js';
import { call, gone, named, open, why } from './post9.js';
import { $, code, el, guide, hue, json, longest, nameOf, parse, pic, seg, shows, stageOf } from './cut9.js';
import { demo, steps } from './how9.js';

window.VW = VW;
if (ready) document.documentElement.lang = lang;
dress();
const Q = new URLSearchParams(location.search), HERE = '/v51/vip/edit/', LIST = '/v51/vip/?list=1', KEY = 'vip1633.edits', CLOSE = /얼굴/;
const member = () => !!window.VipMember.id;
const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(v) ? v : []; } catch { return []; } };
const write = (v) => { if (window.VipMember.gone) return; try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* 저장할 수 없는 브라우저 */ } };
const mm = (s) => { s = Math.max(0, s); return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); }, m1 = (s) => mm(s) + '.' + Math.floor(s * 10 % 10);
const say = (x) => { $('msg').textContent = x || ''; };
let L = [], SHOW = null, SYNC = {}, cut = [], end = 0, sel = -1, me = null, id = '', dirty = false, T0 = 0;
const name = (v) => nameOf(SHOW, v), now9 = () => ({ l: cut, end }), stage = () => SHOW.자리들[0].id, song = () => SHOW.누구 + ' · ' + SHOW.이름;
const off = (v) => { const x = SHOW.자리들.find((z) => z.id === v); return typeof x?.차이 === 'number' ? x.차이 : typeof SYNC[v]?.차이 === 'number' ? SYNC[v].차이 : 0; };
const until = (k) => (k < cut.length - 1 ? cut[k + 1][0] : end);

// ---------- 재생 ---------- 칸이 바뀌기 전에 다음 카메라를 뒤에서 준비해 두고, 노래의 같은 초에서 넘긴다
const P = [null, null];
let front = 0, at = -1, on = false, api = null, next = -1, began = 0;
const yt = () => (api ??= new Promise((ok) => { if (window.YT?.Player) { ok(); return; } window.onYouTubeIframeAPIReady = ok; const s = el('script'); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = () => say(VW('splitn1')); document.head.append(s); }));
const vol = () => { try { const v = +localStorage.getItem('vol9'); return v >= 1 && v <= 100 ? v : 100; } catch { return 100; } };
const now = () => { try { return P[front].p.getCurrentTime() - off(P[front].v); } catch { return cut.length ? cut[0][0] : 0; } }, st = (s) => { try { return s.p.getPlayerState(); } catch { return -1; } };
async function slot(k) {
  if (P[k]) return P[k].ready;
  const box = el('div', 'slot'), hole = el('div'), s = P[k] = { box, v: '' }; box.append(hole); $('screen').append(box);
  s.ready = yt().then(() => new Promise((ok) => { s.p = new YT.Player(hole, { host: 'https://www.youtube-nocookie.com', width: '100%', height: '100%', playerVars: { playsinline: 1, rel: 0, fs: 0, origin: location.origin }, events: { onReady: () => ok(s), onError: () => say(VW('ed1')) } }); }));
  return s.ready;
}
const face = (v) => $('screen').classList.toggle('tall', !!SYNC[v]?.세로);
const segAt = (t) => { let k = 0; cut.forEach((x, i) => { if (x[0] <= t + .05) k = i; }); return k; };
async function playFrom(t) {
  on = true; $('play').hidden = true; $('stop').textContent = VW('splitn14'); const k = segAt(t), s = await slot(front); if (!on) return;
  at = k; next = -1; s.v = cut[k][1]; face(s.v); P.forEach((x, i) => x?.box.classList.toggle('on', i === front));
  s.p.loadVideoById({ videoId: s.v, startSeconds: Math.max(0, t + off(s.v)) }); s.p.unMute(); s.p.setVolume(vol());
  try { P[1 - front]?.p?.mute(); P[1 - front]?.p?.pauseVideo(); } catch { /* 아직 서지 않은 재생기 */ } began = Date.now();
}
async function prep(k) {
  if (next === k) return; next = k; const s = await slot(1 - front), v = cut[k]?.[1]; if (next !== k || !v) return;
  s.v = v; s.hot = false; s.p.mute(); s.p.loadVideoById({ videoId: v, startSeconds: Math.max(0, cut[k][0] + off(v) - .6) });
  for (let i = 0; i < 40 && next === k; i += 1) { await new Promise((r) => setTimeout(r, 80)); if (st(s) === 1 && next === k && cut[k]) { s.p.pauseVideo(); s.p.seekTo(Math.max(0, cut[k][0] + off(v)), true); s.hot = true; return; } }
}
function turn(k) {
  const a = P[front], b = P[1 - front], t = now(); if (!b?.p || b.v !== cut[k][1]) { void playFrom(t); return; }
  if (!b.hot) b.p.seekTo(Math.max(0, t + off(b.v) + .3), true); b.p.playVideo(); at = k; let n = 0;
  const w = setInterval(() => {
    if (st(b) !== 1 && ++n < 30) return; clearInterval(w); if (at !== k || !on) return;
    try { const s = a.p.getCurrentTime() - off(a.v); if (Math.abs(b.p.getCurrentTime() - off(b.v) - s) > .3) b.p.seekTo(s + off(b.v) + .15, true); b.p.unMute(); b.p.setVolume(vol()); a.p.mute(); } catch { /* 사라진 재생기 */ }
    front = 1 - front; face(b.v); b.box.classList.add('on'); a.box.classList.remove('on'); setTimeout(() => { try { if (P[1 - front] === a && next < 0) a.p.pauseVideo(); } catch { /* 사라진 재생기 */ } }, 120); next = -1; bar();
  }, 60);
}
function halt(over) { T0 = over ? cut[0][0] : now(); on = false; next = -1; for (const x of P) try { x?.p?.pauseVideo(); } catch { /* 사라진 재생기 */ } $('stop').textContent = VW('ed2'); }
function tick() {
  if (!SHOW || !cut.length) return; const t = on ? now() : T0;
  $('time').textContent = mm(Math.max(cut[0][0], Math.min(end, t))) + ' / ' + mm(end); $('head').style.left = Math.max(0, Math.min(100, (t - cut[0][0]) / (end - cut[0][0]) * 100)) + '%';
  if (!on || !P[front]?.p || st(P[front]) !== 1) return;
  try { const p = P[front].p; if (Date.now() - began > 2500 && !p.isMuted() && p.getVolume() > 0) localStorage.setItem('vol9', Math.round(p.getVolume())); } catch { /* 저장할 수 없는 브라우저 */ }
  if (t >= end) { halt(true); return; } const n = cut[at + 1]; if (!n) return;
  if (n[0] - t < 6) void prep(at + 1); if (t >= n[0] - .08) turn(at + 1);
}
$('play').onclick = () => playFrom(T0 || cut[0][0]); $('stop').onclick = () => { if (on) halt(); else void playFrom(T0 || cut[0][0]); };

// ---------- 고치기 ----------
function bar() {
  const b = $('bar'); b.replaceChildren($('head'));
  cut.forEach((x, k) => {
    const i = el('button', '', name(x[1])); i.style.background = hue(SHOW, x[1]); i.style.flex = Math.max(1, until(k) - x[0]) + ' 1 0'; i.setAttribute('aria-pressed', k === sel); i.setAttribute('aria-label', VW('ed3', { n: k + 1, seat: name(x[1]), at: mm(x[0]) }));
    i.onclick = () => { sel = sel === k ? -1 : k; T0 = x[0]; if (sel === k && on) void playFrom(x[0]); one(); bar(); }; b.append(i); if (i.scrollWidth > i.clientWidth + 1) i.textContent = '';
  });
}
function put(l, x) {
  cut = l.filter((a, k) => !k || a[1] !== l[k - 1][1]); if (x) sel = Math.max(0, cut.indexOf(x)); if (sel >= cut.length) sel = cut.length - 1; next = -1; if (on) at = segAt(now());
  dirty = true; say(''); one(); bar(); if ($('fav').childElementCount) favs();
}
function one() {
  const o = $('one'); if (sel < 0) { o.replaceChildren(el('p', '', VW('ed4'))); return; }
  const x = cut[sel], c = el('div', 'cams'), r = el('div', 'row'), r2 = el('div', 'row'), lo = sel ? cut[sel - 1][0] + 1 : 0, hi = until(sel) - 1;
  for (const z of SHOW.자리들) { const b = el('button', '', z.자리); b.setAttribute('aria-pressed', z.id === x[1]); b.onclick = () => { const n = [x[0], z.id]; put(cut.map((a) => (a === x ? n : a)), n); if (on) void playFrom(cut[sel][0]); }; c.append(b); }
  const move = (d) => () => { x[0] = Math.round(Math.max(lo, Math.min(hi, x[0] + d)) * 10) / 10; dirty = true; one(); bar(); }, a = el('button', '', VW('ed5')), z = el('button', '', VW('ed6')); a.onclick = move(-.5); z.onclick = move(.5); r.append(a, el('b', '', m1(x[0])), z);
  const sp = el('button', '', VW('ed7')), de = el('button', '', VW('ed8'));
  sp.onclick = () => {
    const e = until(sel); let t = on ? now() : 0; if (!(t > x[0] + 1 && t < e - 1)) t = (x[0] + e) / 2; if (e - x[0] < 2.4) { say(VW('ed9')); return; }
    const other = SHOW.자리들.find((q) => q.id !== x[1] && cut[sel + 1]?.[1] !== q.id); if (!other) return; const n = [Math.round(t * 10) / 10, other.id]; put([...cut.slice(0, sel + 1), n, ...cut.slice(sel + 1)], n); say(VW('ed10'));
  };
  de.onclick = () => { if (cut.length < 2) { say(VW('ed11')); return; } const l = cut.filter((q) => q !== x); if (!sel) l[0] = [x[0], l[0][1]]; put(l); sel = -1; one(); bar(); };
  r2.append(sp, de); o.replaceChildren(el('h3', '', VW('ed12', { n: sel + 1 })), c, r, r2);
}
// 내 최애가 제일 많이 나오게: 칸의 자리는 그대로 두고 한 칸 걸러 최애를 세운다
function fav(v) {
  let times = cut.map((x) => x[0]); const start = cut[0][0], all = SHOW.자리들.filter((z) => z.id !== v && !CLOSE.test(z.자리)).map((z) => z.id), was = [...new Set(cut.map((x) => x[1]))].filter((q) => q !== v), others = was.length > 1 ? was : all;
  if (times.length < 5) { times = []; for (let t = start, k = 0; t < end - 3; t += k++ % 2 ? 6 : 10) times.push(Math.round(t * 10) / 10); }
  let n = 0; const l = times.map((t, i) => [t, i % 2 && others.length ? others[n++ % others.length] : v]);
  for (let g = 0; g < 6 && l.length > 2 && longest({ l, end }) !== v; g += 1) { const big = l.map((x, i) => [(i < l.length - 1 ? l[i + 1][0] : end) - x[0], i]).filter((x) => l[x[1]][1] !== v).sort((p, q) => q[0] - p[0])[0]; if (!big) break; l[big[1]][1] = v; }
  sel = -1; put(l); say(VW('ed13', { seat: name(v) }));
  if (on) void playFrom(cut[0][0]); else { T0 = cut[0][0]; $('screen').style.backgroundImage = pic(v, 'hqdefault'); face(v); }
}
function favs() {
  const b = $('fav'), top = longest(now9()), c = el('div', 'cams'); b.replaceChildren(el('h3', '', VW('ed14')), c);
  for (const z of SHOW.자리들) { if (z.자리 === '전체' || CLOSE.test(z.자리)) continue; const x = el('button', '', z.자리); x.setAttribute('aria-pressed', z.id === top); x.onclick = () => fav(z.id); c.append(x); }
  b.hidden = c.childElementCount < 2;
}

// ---------- 저장 ----------
const button = () => { $('save').textContent = $('open').checked ? VW('how1') : VW('ed15'); };
$('title').oninput = $('open').onchange = () => { dirty = true; button(); };
const send = (d) => call('PUT', '/api/v5/edits', d).then((v) => v.edit);
$('save').onclick = async () => {
  const d = { stage: stage(), song: song().slice(0, 60), title: $('title').value.trim() || SHOW.이름.slice(0, 30), cut: code(now9()), open: $('open').checked }, own = read().filter((x) => x.id !== id);
  if (!member()) {
    id = /^-/.test(id) ? id : '-' + Date.now(); write([{ id, at: new Date().toISOString(), ...d }, ...own].slice(0, 60)); if (!read().some((x) => x.id === id && x.cut === d.cut)) { say(VW('ed16')); return; }
    dirty = false; say(d.open ? VW('ed17') : VW('ed18')); $('all').hidden = false; return;
  }
  $('save').disabled = true;
  try {
    const mine = id.startsWith('ed.'), done = await send(mine ? { id, ...d } : d).catch((e) => { if (mine && e.message === '404') return send(d); throw e; });
    if (!mine) write(own); id = done.id; dirty = false; history.replaceState(null, '', HERE + '?cut=' + d.stage + '&c=' + d.cut + '&e=' + id);
    if (d.open) { location.href = '/v51/vip/onair/?id=' + id; return; }
    say(VW('ed19')); $('all').hidden = false; void others();
  } catch (e) { say(why(e, VW('ed20'), e.code === 'edit_hidden' || e.code === 'too_many_edits' ? e.say : VW('ed16'))); }
  $('save').disabled = false;
};
// 보내기: 무엇이 어떻게 가는지 먼저 보여 준다
$('send').onclick = () => {
  if ($('sheet')) return; if (on) halt();
  const u = location.origin + '/v51/vip/?cut=' + stage() + '&c=' + code(now9()) + (me ? '&by=' + encodeURIComponent(me.name.replace(/[<>]/g, '').slice(0, 10)) : ''), t = ($('title').value.trim() || SHOW.이름) + ' · ' + SHOW.누구;
  const w = el('section'), c = el('div', 'card'), x = el('button', 'x', '✕'), ul = el('ol', 'say9'), cp = el('button', 'big', VW('ed21')), sh = el('button', '', VW('splitn23')), pv = el('a', '', VW('ed22')), act = el('div', 'act'), back = $('send');
  const shut = () => { w.remove(); removeEventListener('keydown', key); back.focus(); }, key = (e) => {
    if (e.key === 'Escape') { shut(); return; } if (e.key !== 'Tab') return;
    const all = [...c.querySelectorAll('button,a,input')].filter((z) => !z.hidden), k = all.indexOf(document.activeElement), to = e.shiftKey ? k - 1 : k + 1; if (k < 0 || to < 0 || to >= all.length) { e.preventDefault(); all.at(e.shiftKey ? -1 : 0).focus(); }
  };
  w.id = 'sheet'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-label', VW('page18')); x.setAttribute('aria-label', VW('ticket16')); x.onclick = shut; w.onclick = (e) => { if (e.target === w) shut(); }; addEventListener('keydown', key);
  ul.append(el('li', '', VW('ed23')), el('li', '', VW('ed24')), el('li', '', VW('ed25')));
  const ok = () => { cp.textContent = VW('ed26'); cp.classList.add('ok'); }, no = () => { const f = w.querySelector('.raw') || el('input', 'raw'); f.value = u; f.readOnly = true; f.setAttribute('aria-label', VW('ed27')); act.before(f); f.select(); };
  cp.onclick = () => { try { navigator.clipboard.writeText(u).then(ok, no); } catch { no(); } };
  sh.hidden = !(navigator.share && matchMedia('(pointer: coarse)').matches); sh.onclick = () => navigator.share({ title: t, text: t, url: u }).catch(() => {}); pv.href = u; pv.target = '_blank'; pv.rel = 'noopener';
  act.append(cp, sh, pv); c.append(x, el('h2', '', VW('page18')), el('b', 't9', t), seg(now9(), SHOW, true), ul, act); w.append(c); document.body.append(w); cp.focus();
};
$('all').onclick = () => { if (dirty && !$('all').dataset.sure) { $('all').dataset.sure = '1'; $('all').textContent = VW('ed28'); say(VW('ed29')); return; } location.href = HERE; };

// ---------- 같은 노래, 다른 방송 ---------- 레몬 친구들은 저마다 고르는 버릇이 있다. 다른 사람 것은 본인이 방송한 것만
function rand(s) { let h = 2166136261; for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return () => { h = Math.imul(h ^ h >>> 15, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; }
function pals() {
  const full = (SHOW.자리들.find((x) => x.자리 === '전체') || SHOW.자리들[0]).id, M = SHOW.자리들.map((x) => x.id).filter((v) => v !== full), r = rand(stage()), s0 = cut[0][0], len = Math.min(75, Math.max(40, end - s0)), out = []; if (M.length < 2) return [];
  const f = M[Math.floor(r() * M.length)], make = (who, img, title, step, pick) => { const l = []; let t = s0, k = 0, p = ''; while (t < s0 + len - 3 && l.length < 30) { const v = pick(k++); if (v !== p) l.push([Math.round(t * 10) / 10, v]); p = v; t += step(k); } if (l.length > 1) out.push({ who, img, title, p: { l, end: s0 + len } }); };
  make(VW('says1'), 'wave', VW('ed30'), () => 4 + r() * 2, (k) => M[k % M.length]);
  make(VW('says2'), 'heart', VW('ed31', { seat: name(f) }), (k) => (k % 2 ? 16 : 5), (k) => { const o = M[(M.indexOf(f) + 1 + k) % M.length]; return k % 2 ? (o === f ? full : o) : f; });
  make(VW('says5'), 'glasses', VW('ed32'), (k) => (k % 2 ? 9 : 7), (k) => (k % 2 ? M[(k * 3 + 1) % M.length] : full));
  return out;
}
let turn9 = 0;
async function others() {
  const k = ++turn9, ask = (path) => call('GET', path).catch(() => null), [mine, all] = member() ? await Promise.all([ask('/api/v5/edits?stage=' + stage()), ask('/api/v5/casts?stage=' + stage())]) : []; if (k !== turn9) return;
  const box = $('more'); box.replaceChildren();
  const add = (who, img, title, p, e) => {
    if (!p) return; const b = el('button', 'ed'), t = el('div', 'top'), d = el('div'); if (img) { const im = el('img'); im.src = '/v5/lemon/' + img + '.png'; im.alt = ''; t.append(im); }
    d.append(el('b', '', title), el('small', '', VW('ed33', { who, n: p.l.length }))); t.append(d); b.append(t, seg(p, SHOW, true)); b.setAttribute('aria-label', VW('ed34', { who, title }));
    b.onclick = () => { if (dirty && !b.dataset.sure) { b.dataset.sure = '1'; say(VW('ed35')); return; } dirty = false; location.href = HERE + '?cut=' + stage() + '&c=' + code(p) + (e ? '&e=' + e : ''); }; box.append(b);
  };
  const rows = [...(mine?.edits || []).map((x) => ({ ...x, mine: true })), ...(all?.casts || []).filter((x) => !x.mine)];
  for (const x of rows.filter((y) => y.id !== id).slice(0, 12)) add(x.mine ? VW('ed36') : named(x), '', x.title, parse(x.cut, SHOW), x.mine ? x.id : '');
  for (const x of pals()) add(x.who, x.img, x.title, x.p); $('moreH').hidden = !box.childElementCount;
}

// ---------- 내 방송 모두 ----------
// 손님일 때 이 기기에 둔 것은 계정으로 옮긴다. 하나씩 옮기고, 옮긴 것만 이 기기에서 뺀다. 남에게 보이는 일은 본인이 다시 누를 때만 한다
async function bring() {
  for (const x of read().reverse()) { if (!stageOf(L, x.stage)) continue; try { await send({ stage: x.stage, song: x.song, title: x.title, cut: x.cut, open: false }); write(read().filter((y) => y.id !== x.id)); } catch { return; } }
}
async function list() {
  $('list').hidden = false; $('ttl').textContent = VW('air8'); let rows = read(), bad = false;
  if (member()) { await bring(); const got = await call('GET', '/api/v5/edits').catch(() => null); bad = !got; rows = [...read(), ...(got?.edits || [])]; }
  const box = $('list'); box.replaceChildren(); let n = 0;
  for (const x of rows) {
    const S = stageOf(L, x.stage), p = S && parse(x.cut, S); if (!p) continue; n += 1;
    const w = el('div', 'edB'), b = el('button', 'ed'), t = el('div', 'top'), d = el('div'), del = el('button', 'x', VW('air36'));
    d.append(el('b', '', x.title), el('small', '', VW('ed37', { song: x.song, n: p.l.length, state: x.open && !x.hidden && x.id.startsWith('ed.') ? VW('ed38') : VW('ed39') }))); t.append(d); b.append(t, seg(p, S, true)); b.onclick = () => { location.href = HERE + '?cut=' + x.stage + '&c=' + x.cut + '&e=' + x.id; };
    del.onclick = async () => {
      if (!del.dataset.sure) { del.dataset.sure = '1'; del.textContent = VW('ed40'); return; }
      if (x.id.startsWith('ed.')) { try { await call('DELETE', '/api/v5/edits/' + x.id); } catch (e) { del.dataset.sure = ''; del.textContent = why(e, VW('ed41'), VW('ed41')); return; } } else write(read().filter((y) => y.id !== x.id));
      void list();
    };
    w.append(b, del); box.append(w);
  }
  $('sub').textContent = n ? n + VW('appn52') : '';
  if (bad) { box.append(el('p', 'none', VW('ed42'))); return; } if (n) return;
  const o = el('div', 'none none9'), a = el('a', '', VW('air15')), t = el('div'); a.href = LIST + '&door=pd'; t.append(el('h2', '', VW('ed43')), el('p', '', VW('ed44')), a); o.append(t, demo(), steps()); box.append(o);
}

// ---------- 처음 ----------
guide($('guide'));
addEventListener('beforeunload', (e) => { if (dirty && !$('all').dataset.sure) e.preventDefault(); });
addEventListener('resize', () => { if (SHOW) bar(); });
const [has] = await Promise.all([open('casts'), first]);
if (!has && await gone('casts')) location.replace(LIST);
else {
  const [all, sync] = await Promise.all([shows(), json('/v51/vip/sync.json')]); L = all; SYNC = sync?.자리 || {}; document.body.hidden = false;
  if (member()) void window.VipMember.me().then((x) => { me = x; }).catch(() => {});
  const S = stageOf(L, Q.get('cut')), p = S && parse(Q.get('c'), S), got = p && member() ? await call('GET', '/api/v5/edits').catch(() => null) : { edits: [] };
  // 고치려는 내 방송을 못 받았으면 열지 않는다: 이름과 [방송하기]가 비어, 저장하면 방송이 내려가거나 둘이 된다
  if (!p || (!got && Q.get('e')?.startsWith('ed.'))) await list();
  else {
    SHOW = S; cut = p.l; end = p.end; T0 = cut[0][0]; $('work').hidden = false; $('ttl').textContent = song(); $('sub').textContent = SHOW.곳 + (SHOW.날 ? ' · ' + SHOW.날.replace(/-/g, '.') : ''); $('back').href = '/v51/vip/?v=' + cut[0][1]; face(cut[0][1]); $('screen').style.backgroundImage = pic(cut[0][1], 'hqdefault');
    const mine = [...read(), ...(got?.edits || [])], was = mine.find((x) => x.id === Q.get('e'));
    if (was) { id = was.id; $('title').value = was.title; $('open').checked = !!was.open; }
    else { $('title').value = VW('ed45', { song: SHOW.이름 }).slice(0, 30); if (Q.get('air') === '1') { $('open').checked = true; $('title').select(); say(VW('ed46')); } }
    button(); $('all').hidden = !mine.length; $('stop').textContent = VW('ed2'); one(); bar(); favs(); void others(); void yt(); setInterval(tick, 60);
    if (Q.get('fav')) { $('fav').classList.add('look'); if (innerWidth < 861) $('fav').scrollIntoView({ block: 'center' }); }
  }
}
window.__edit = () => ({ cut, end, at, on, id, song: on ? now() : T0, front, v: P.map((x) => x?.v) });
