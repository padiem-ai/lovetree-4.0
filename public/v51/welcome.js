// #3213 처음 고르기: 가입하고 나서 한 번, 여섯 가지를 고른다(모두 안 골라도 된다). 모양 · 차례 · 글은 확정 디자인 v7.12 의 welcome.js 그대로다. 쓸 때 받는다.
//   고른 것은 전처럼 계정(prefs.taste · 내 나라)에 남는다(taste.js 의 choose). 직접 적은 이름과 분야는 이 기기에만 둔다.
import { FolkPick, ready } from '/v51/folkpick.js';
import { paintCountrySelect } from '/v5/limone/world.js';
export { ready };

const { el, button } = LT, { tints, feelName } = Feel51, d = el('dialog'); d.id = 'welcome'; document.body.append(d);
const SAY = { wave: 'wc_say_wave', heart: 'wc_say_heart', sleep: 'wc_say_sleep', laugh: 'wc_say_laugh', glasses: 'wc_say_glasses', phones: 'wc_say_phones', rewind: 'wc_say_rewind' };
const TONE = { chat: ['taste_t_chat', 'taste_t_chatSay'], sweet: ['taste_t_sweet', 'taste_t_sweetSay'], chic: ['taste_t_chic', 'taste_t_chicSay'] };
const name = (id) => T(Brand.nameKey(id)), end = (w, a, b) => { const c = w.charCodeAt(w.length - 1) - 44032; return w + (c >= 0 && c < 11172 && c % 28 ? a : b); };
let at = 0, pick = null, first = null, land = null, busy = false, after = null, resume = null, home = null;
const now = () => { const k = Taste.keys(), of = (c) => k.filter((x) => x[0] === c).map((x) => x.slice(2)); return { friend: Brand.now, people: of('p'), fields: of('f'), feels: of('m').map(Number), land: '', tone: account.tasteNow()?.tone || 'sweet' }; };
const lands = (s) => { paintCountrySelect(s, pick.land); s.options[0].textContent = T('wc_land'); };
const flip = (list, k) => { const i = list.indexOf(k); if (i < 0) list.push(k); else list.splice(i, 1); };
const STEPS = [
  { q: 'wc_q1', s: 'wc_s1', draw() { const w = el('div', 'wcPals'), say = el('p', 'wcSay'), see = () => { w.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === pick.friend))); say.textContent = name(pick.friend) + ' · "' + T(SAY[pick.friend]) + '"'; const f = d.querySelector('.wcFace'); if (f) f.src = LT.lemon(pick.friend); }; say.setAttribute('role', 'status'); w.append(...TASTE_DATA.friends.map((id) => { const b = button('', '', () => { pick.friend = id; Sound.pop(3, innerWidth / 2); see(); }), i = el('img'); i.src = LT.lemon(id); i.alt = ''; b.dataset.id = id; b.append(i, el('span', '', name(id))); return b; })); see(); return [w, say]; } },
  { q: 'wc_q2', s: 'wc_s2', draw() { const s = el('select', 'wcLand'); s.ariaLabel = T('myCountry'); s.disabled = land === null; lands(s); s.onchange = () => { pick.land = s.value; }; return [s]; } },
  { q: 'wc_q3', s: 'wc_s3', draw() { return [FolkPick(pick.people, { land: pick.land })]; } },
  { q: 'wc_q4', s: 'wc_s4', draw() {
    const box = el('div', 'fpGrid'), row = el('div', 'wcOwn'), inp = el('input', 'wcSeek'), tile = (k, t) => { const b = button('fpTile', '', () => { flip(pick.fields, k); b.setAttribute('aria-pressed', String(pick.fields.includes(k))); }); b.append(el('span', '', t)); b.setAttribute('aria-pressed', String(pick.fields.includes(k))); return b; }, known = TASTE_DATA.fields.map((k) => [k, Taste.name('f:' + k)]);
    const paint = () => box.replaceChildren(...known.map(([k, t]) => tile(k, t)), ...pick.fields.filter((k) => k.startsWith('x:')).map((k) => tile(k, k.slice(2)))), put = () => { const v = Folks.clean(inp.value); if (!v) return; const same = known.find((f) => f[1] === v)?.[0] || 'x:' + v; if (!pick.fields.includes(same)) pick.fields.push(same); inp.value = ''; paint(); };
    inp.placeholder = T('wc_other'); inp.ariaLabel = T('wc_otherName'); inp.maxLength = 20; inp.autocomplete = 'off'; inp.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); put(); } }; row.append(inp, button('', T('fp_put'), put)); paint(); const w = el('div', 'fp'); w.append(box, row); return [w]; } },
  { q: 'wc_q5', s: 'wc_s5', draw() { const w = el('div', 'wcChips'); w.append(...TASTE_DATA.feels.map((k) => { const b = button('', feelName(k), () => { flip(pick.feels, k); b.setAttribute('aria-pressed', String(pick.feels.includes(k))); }); b.style.setProperty('--c', tints[k]); b.setAttribute('aria-pressed', String(pick.feels.includes(k))); return b; })); return [w]; } },
  { q: 'wc_q6', s: '', draw() { const w = el('div', 'wcTones'), see = () => w.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === pick.tone))); w.append(...TASTE_DATA.tones.map((k) => { const b = button('', '', () => { pick.tone = k; see(); }); b.dataset.k = k; b.append(el('b', '', T(TONE[k][0])), el('span', '', '"' + T(TONE[k][1]) + '"')); return b; })); see(); return [w]; } }];
const title = (t) => { const h = el('h2', '', t); h.id = 'welcomeTitle'; h.tabIndex = -1; d.setAttribute('aria-labelledby', h.id); return h; };
function draw() {
  const st = STEPS[at], last = at === STEPS.length - 1, head = el('header'), dots = el('span', 'wcDots'), face = el('img', 'wcFace'); face.src = LT.lemon(pick.friend); face.alt = ''; dots.append(...STEPS.map((_, i) => el('i', i === at ? 'on' : i < at ? 'did' : ''))); dots.setAttribute('role', 'img'); dots.ariaLabel = (at + 1) + ' / ' + STEPS.length;
  head.append(at ? button('wcBack', '‹', () => { at--; draw(); }, T('goBack')) : el('span', 'wcBack'), dots, button('wcX', '✕', () => void finish(true), T('close')));
  const body = el('div', 'wcBody'), foot = el('footer'), h = title(T(st.q)); body.append(...st.draw()); foot.append(button('line', T('wc_skip'), step), button('yes', T(last ? 'wc_done' : 'wc_next'), step));
  d.replaceChildren(head, face, h, ...(st.s ? [el('p', 'wcWhy', T(st.s))] : []), body, foot); body.scrollTop = 0; h.focus({ preventScroll: true });
}
const step = () => { if (at < STEPS.length - 1) { at++; draw(); } else void finish(); };
// ✕ 로 닫으면 고른 것만 남긴다. 친구와 말투는 골랐거나 끝까지 갔을 때만 남긴다
async function save(cut) {
  await Taste.choose({ people: pick.people, fields: pick.fields, feels: pick.feels, friend: !cut || pick.friend !== first.friend ? pick.friend : '', tone: !cut || pick.tone !== first.tone ? pick.tone : '' });
  if (land !== null && pick.land !== land) { await account.saveMyCountry(pick.land); land = pick.land; }
}
async function finish(cut = false) {
  if (busy) return; busy = true; d.querySelectorAll('footer button').forEach((b) => { b.disabled = true; }); d.querySelector('.wcFail')?.remove();
  try { await save(cut); } catch (e) {
    busy = false; d.querySelectorAll('footer button').forEach((b) => { b.disabled = false; });
    const p = el('p', 'wcWhy wcFail', T(e?.code === 'taste_full' ? 'taste_full' : 'taste_failed')); p.setAttribute('role', 'alert'); p.append(' ', button('', T('loadFailedRetry'), () => void finish(cut)), ' ', button('', T('close'), () => d.close())); d.querySelector('footer').before(p); return;
  }
  busy = false; Home.again(); if (cut) { d.close(); return; }
  const n = name(pick.friend), t = [...pick.people.map((x) => 'p:' + x), ...pick.fields.map((x) => 'f:' + x), ...pick.feels.map((x) => 'm:' + x)].map(Taste.name).filter(Boolean).slice(0, 5), f = el('img', 'wcFace big'), foot = el('footer'), away = (act) => () => { d.close(); act(); }; f.src = LT.lemon(pick.friend); f.alt = '';
  foot.append(button('line', T('wc_home'), away(() => { if (!after) LT.go('/'); })), button('yes', T('wc_talk', { x: end(n, '이랑', '랑') }), away(() => Ask51.open('big'))));
  const move = el('div', 'wcMove'), tags = el('div', 'wcTags'), h = title(T('wc_know', { x: end(n, '이가', '가') })); move.append(el('b', '', T('wc_move')), button('line', T('wc_list'), away(() => PlaylistImport.open())), button('line', T('wc_marks'), away(() => document.getElementById('bringGo').click())));
  tags.append(...t.map((x) => el('span', '', x))); d.replaceChildren(f, h, ...(t.length ? [tags] : []), ...(Store.trees.some((x) => x.moments.length > 2) ? [] : [move]), el('p', 'wcWhy', T('wc_later')), foot); h.focus({ preventScroll: true }); Sound.pop(6, innerWidth / 2);
}
d.addEventListener('cancel', (e) => { e.preventDefault(); if (d.querySelector('.wcDots')) void finish(true); else d.close(); });
d.addEventListener('close', () => { d.replaceChildren(); const f = after, r = resume, h = home; after = resume = home = null; r?.(); f?.(); if (h) Reach.back(h, true); });
addEventListener('popstate', () => { if (d.open) d.close(); });
export function open(done = null) {
  if (d.open || !Store.nick) return; after = done; pick = now(); first = { ...pick }; land = null; at = 0; busy = false;
  home = Reach.mark(() => document.querySelector('.hbFix'), () => document.querySelector('.tasteEdit'), () => document.getElementById('meGo')); resume = globalThis.Limo51?.hush() || null; draw(); d.showModal(); d.querySelector('h2').focus({ preventScroll: true });
  // 내 러비 창의 '내 나라'와 같은 칸이다. 읽지 못하면 고르지 못하게 두고 저장하지 않는다.
  account.myCountry().then((c) => { if (!d.open) return; land = String(c || '').toLowerCase(); pick.land = land; const s = d.querySelector('.wcLand'); if (s) { lands(s); s.disabled = false; } }).catch(() => {});
}
