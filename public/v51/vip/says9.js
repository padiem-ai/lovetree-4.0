// 공연의 속마음 창: 위에 내 것, 아래에 다른 러비들과 레몬 친구들이 한 말. 처음 열 때 받는다.
//   [모두에게 보이기]를 켠 것만 다른 회원에게 간다. [나만 보기]는 손님이면 이 기기에만, 회원이면 내 계정의 체험 기록에도 둔다(keep11.js). 나만 읽는다.
//   캐릭터의 말은 화면의 파일에만 있고, 캐릭터라고 밝히며, 공감과 신고를 붙이지 않는다. 표가 아직 없으면 회원의 자리와 단추를 보이지 않는다.
import { call, named, why } from './post9.js';
const VW = window.VW, COLOR = { 설렘: '#ff98be', 웃음: '#ffb454', 뭉클: '#8aceff', 멋짐: '#c3a3ff', 귀여움: '#7fd69a' }, API = '/api/v5/show-says';
const NAME = { wave: VW('says1'), heart: VW('says2'), sleep: VW('says3'), laugh: VW('says4'), glasses: VW('says5'), phones: VW('says6'), rewind: VW('says7') };
const box = {}, el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; if (t === 'button') e.type = 'button'; return e; };
const face = (who) => { const i = el('img'); i.alt = ''; i.src = '/v5/lemon/' + (NAME[who] ? who : 'wave') + '.png'; return i; };
const memo = (k, v) => { const B = window.러브트리; if (v !== undefined) B.메모쓰기(k, v); return B.메모읽기(k); }, at = (key) => API + '?show=' + encodeURIComponent(key);

export async function load(key) {
  let n = 0; for (let i = 0; i < key.length; i += 1) n = (n * 31 + key.charCodeAt(i)) % 16;
  box[n] ||= fetch('/v51/vip/says-' + n + '.json').then((r) => { if (!r.ok) throw new Error('says ' + r.status); return r.json(); }).catch(() => { delete box[n]; return {}; });
  return ((await box[n])[key] || []).filter((x) => NAME[x[0]]);
}

// ---------- 회원의 속마음 ---------- 같은 공연은 잠깐 담아 둔다. 꺼졌다고 답하면 이 화면에서는 더 묻지 않는다
const talks = new Map(); let off = false;
const soon = () => window.VipKeep?.soon(true), time = (m) => Date.parse(m.edited || m.at) || 0;
// 쓴 때: 그보다 먼저 물은 답으로는 이 기기의 글을 맞추지 않는다
const wrote = new Map(), within = (job) => Promise.race([Promise.resolve(job).then(() => true), new Promise((ok) => setTimeout(ok, 3000, false))]);
const put = (key) => call('PUT', API, { show: key, text: memo('say|' + key), feel: memo('feel|' + key) }).then((v) => { memo('wait|' + key, ''); wrote.set(key, Date.now()); if (memo('open|' + key) && memo('say|' + key) === v.mine.text) memo('at|' + key, String(time(v.mine))); void soon(); return v; });
function talk(key) {
  if (off) return Promise.resolve(null);
  if (!talks.has(key)) {
    // 보이기로 골랐는데 아직 못 보낸 것은 다음에 열 때 조용히 보낸다. 그사이 다른 기기에서 나만 보게 고쳤을 수 있으니 계정과 먼저 맞춘다
    const left = () => memo('open|' + key) && memo('wait|' + key) && memo('say|' + key);
    const late = left() ? within(window.VipKeep?.soon()).then((ok) => (ok && left() ? put(key) : null)).catch(() => {}) : Promise.resolve(); let asked = 0;
    const p = late.then(() => { asked = Date.now(); return call('GET', at(key)); }).then((v) => { if (v.on === true) return { ...v, asked }; off = v.on === false; return null; }).catch(() => null);
    talks.set(key, p); setTimeout(() => { if (talks.get(key) === p) talks.delete(key); }, 30000);
  }
  return talks.get(key);
}
// 티켓이 많아도 보이는 것만 묻는다
const near = (e) => new Promise((ok) => { const o = new IntersectionObserver((l) => { if (l.some((x) => x.isIntersecting)) { o.disconnect(); ok(); } }, { rootMargin: '500px' }); o.observe(e); });
/** 회원의 것(내 것 먼저, 공감 많은 것, 새것)과 친구들의 것. */
async function all(key) {
  const [pals, got] = await Promise.all([load(key), talk(key)]), me = got?.mine;
  return [...(me && !me.hidden ? [{ ...me, mine: true }] : []), ...(got?.says || []).sort((a, b) => b.hearts - a.hearts || Date.parse(b.at) - Date.parse(a.at)), ...pals.map(([who, feel, text]) => ({ pal: who, feel, text }))];
}
const whose = (x) => (x.pal ? NAME[x.pal] : x.mine ? VW('says27') : named(x));

/** 내 속마음 칸에 [나만 보기 | 모두에게 보이기]를 붙인다. 켜지지 않았으면 붙이지 않는다. ui: { row, st, text, feel(q), save(), done() }. 저장할 때 부를 것을 돌려준다. */
export async function share(show, ui) {
  const key = show.key; await near(ui.row); const got = await talk(key); if (!got) return null;
  const is = () => !!memo('open|' + key), set = (v) => { memo('open|' + key, v ? '1' : ''); if (!v) memo('wait|' + key, ''); two(); }, touch = () => memo('at|' + key, String(Math.max(Date.now(), seen + 1))), say = (x) => { ui.st.textContent = x; };
  const lb = el('div', 'syOpen'), b0 = el('button', '', VW('says20')), b1 = el('button', '', VW('says21')), two = () => { b0.setAttribute('aria-pressed', !is()); b1.setAttribute('aria-pressed', is()); };
  let live = !!got.mine, seen = got.mine ? time(got.mine) : 0, open = got.mine?.text || '', chain = Promise.resolve();
  // 모두에게 보이는 글은 서버에 있는 것이 사실이다. 나만 보는 글과 부딪히면 나중에 고친 것을 남긴다. 어느 쪽이든 고르지 않은 글이 모두에게 나가지 않는다
  const later = () => live && !is() && !!memo('say|' + key) && (Number(memo('at|' + key)) || 0) > seen;
  const settle = async () => {
    if (memo('wait|' + key) || got.asked <= (wrote.get(key) || 0)) return; const to = (o) => { const k = Object.keys(o).filter((k) => memo(k + key) !== o[k]); for (const x of k) memo(x + key, o[x]); if (k.length) void soon(); ui.fill(); };
    // 나만 보기로 나중에 고쳤다: 계정과 먼저 맞춰 보고, 그래도 그러면 보이던 글을 내린다
    if (later()) { two(); await within(soon()); if (memo('wait|' + key)) return; if (later()) { send(); return; } }
    if (got.asked <= (wrote.get(key) || 0)) return;
    if (live) to({ 'say|': got.mine.text, 'feel|': got.mine.feel, 'at|': String(seen), 'open|': '1' });
    // 다른 기기에서 삭제했거나 나만 보기로 돌렸다. 나만 보는 글은 계정에서 온다
    else if (is() && window.VipMember?.id) to({ 'say|': '', 'feel|': '', 'at|': '', 'open|': '' });
    two();
  };
  const send = () => { chain = chain.then(async () => {
    try {
      // 나만 보기로 돌릴 때는 계정에 먼저 두고 내린다. 계정이 답하지 않아도 내리는 일은 한다
      if (is()) { memo('wait|' + key, live ? '2' : '1'); const v = await put(key); live = true; seen = time(v.mine); open = v.mine.text; say(VW('book12')); }
      else { await within(soon()); if (is()) return; await call('DELETE', at(key)); wrote.set(key, Date.now()); live = false; }
    } catch (e) {
      const no = /^40[0139]$/.test(e.message);      // 다시 보내도 안 되는 것. 그 밖은 다음에 보낸다
      // 내리지 못했다: 아직 보이는 글 그대로일 때만 켜진 것으로 되돌린다. 그사이 고친 글은 나만 보기로 두고 다음에 열 때 다시 내린다
      if (!is()) { if (live && memo('say|' + key) === open) set(true); say(why(e, VW('says22'), VW('says30'))); } else if (no) { memo('wait|' + key, ''); if (!live) set(false); say(e.message === '401' ? VW('says22') : e.say || VW('says30')); } else say(live ? VW('says30') : VW('says25'));
    }
    talks.delete(key); void soon(); ui.done?.();
  }); };
  b0.onclick = () => { if (!is()) return; set(false); touch(); say(VW('book12')); send(); };
  b1.onclick = () => { if (is()) return; if (!ui.text.value.trim()) { say(VW('says23')); ui.text.focus(); return; } ui.save(); set(true); memo('wait|' + key, '1'); say(''); send(); };
  lb.setAttribute('role', 'group'); lb.setAttribute('aria-label', VW('says24')); lb.append(b0, b1); two(); ui.row.prepend(lb); if (got.mine?.hidden) say(VW('says26'));
  if (document.activeElement === ui.text) ui.text.addEventListener('blur', settle, { once: true }); else void settle();
  addEventListener('vip:says', function come() { if (lb.isConnected) two(); else removeEventListener('vip:says', come); });
  return (text) => { if (!is()) return; if (!text) set(false); else say(''); send(); };
}

// 티켓북 안에 두 줄만 먼저, 나머지는 누르면
export async function few(show, more, host) {
  await near(host); const o = el('div', 'syFew'), l = await all(show.key);
  if (l.length) {
    o.append(el('b', '', VW('says8', { n: l.length })));
    for (const x of l.slice(0, 2)) { const p = el('p'); p.append(face(x.pal || x.characterId), el('b', '', whose(x)), el('span', '', x.text)); o.append(p); }
    const b = el('button', 'sayB', VW('says9')); b.onclick = more; o.append(b);
  }
  return o;
}

const WHY = [['rude', VW('says32')], ['adult', VW('says33')], ['private', VW('says34')], ['spam', VW('says35')], ['etc', VW('says36')]];
function one(x) {
  const o = el('article', 'syOne'), b = el('div'), h = el('p', 'syH'); h.append(el('b', '', whose(x))); if (x.pal) h.append(el('small', '', VW('says11')));
  if (COLOR[x.feel]) { const f = el('i', 'syF', x.feel); f.style.setProperty('--c', COLOR[x.feel]); h.append(f); } b.append(h, el('p', 'syT', x.text)); o.append(face(x.pal || x.characterId), b); if (x.pal || x.mine) return o;
  const r = el('div', 'syA'), z = el('button', 'syL'), rp = el('button', 'syR', VW('says31')), paint = () => { z.setAttribute('aria-pressed', x.hearted); z.textContent = (x.hearted ? '♥ ' : '♡ ') + VW('air12') + (x.hearts ? ' ' + x.hearts : ''); }; paint();
  z.onclick = () => { z.disabled = true; call('PUT', API + '/' + x.id + '/heart', { on: !x.hearted }).then((v) => { x.hearted = v.on; x.hearts = v.hearts; paint(); }).catch((e) => { z.textContent = why(e, VW('says29'), VW('says30')); }).then(() => { z.disabled = false; }); };
  rp.onclick = () => {
    const had = r.querySelector('.syW'); if (had) { had.remove(); return; } const w = el('div', 'syW');
    for (const [k, name] of WHY) { const c = el('button', '', name); c.onclick = () => { call('POST', API + '/' + x.id + '/reports', { why: k }).then(() => { talks.clear(); o.replaceChildren(el('p', 'syT', VW('says37'))); }).catch((e) => { w.textContent = why(e, VW('says38'), VW('says30')); }); }; w.append(c); }
    r.append(w);
  };
  r.append(z, rp); b.append(r); return o;
}

// 창: 위에 내 것, 아래에 모두의 말. 티켓북 · 공연장 · 공연이 끝난 화면이 함께 쓴다. mine 은 내 것을 쓰는 칸을 만들고(바뀌면 부를 것을 받는다), after 는 닫은 뒤에 부른다
export async function open(show, mine, after) {
  if (document.getElementById('says9')) return;
  let turn = 0; const paint = async () => { const k = ++turn, l = await all(show.key); if (k !== turn) return; list.replaceChildren(el('h3', '', VW('says8', { n: l.length })), ...l.map(one)); if (!l.length) list.append(el('p', 'syE', VW('says39'))); };
  const w = el('section'), c = el('div', 'syC'), x = el('button', 'syX', '✕'), list = el('div'), from = document.activeElement, own = mine(paint);
  const shut = () => { if (w.contains(document.activeElement)) document.activeElement.blur(); w.remove(); removeEventListener('keydown', key, true); removeEventListener('popstate', shut); after?.(); from?.focus?.({ preventScroll: true }); };
  const key = (e) => {
    if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); shut(); return; }
    if (e.key !== 'Tab') return; const t = [...c.querySelectorAll('button,textarea')], n = t.indexOf(document.activeElement), to = e.shiftKey ? n - 1 : n + 1; if (n < 0 || to < 0 || to >= t.length) { e.preventDefault(); t.at(e.shiftKey ? -1 : 0).focus(); }
  };
  w.id = 'says9'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-label', VW('says10')); x.setAttribute('aria-label', VW('ticket16')); x.onclick = shut; w.onclick = (e) => { if (e.target === w) shut(); };
  addEventListener('keydown', key, true); addEventListener('popstate', shut); void paint();
  c.append(x, el('h2', '', VW('says10')), el('p', 'syS', show.who + ' · ' + show.song + ' · ' + show.where), own, list); w.append(c); document.body.append(w); x.focus({ preventScroll: true });
}
