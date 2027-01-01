// 내 프로필 창의 머리와 설정의 새 줄들(디자인 11판 app.js 의 me · realm.js · mymenu.js). 창을 처음 열 때 받는다.
//   수는 모두 내 트리에서 센 것이다. 성적표는 아직 없어 숫자 칸은 누를 수 없는 글로 둔다.
const { el, button } = LT, ko = (k, v = {}) => (KO[k] ?? k).replace(/\{(\w+)\}/g, (_, x) => v[x] ?? '');
const KO = {
  nick: '별명 바꾸기', nickNew: '새 별명', nickGo: '바꾸기', nickDone: '별명을 바꿨어요',
  face: '내 얼굴', taste: '내 취향', tasteNone: '좋아하는 것 고르기', tasteSay: '홈과 AI가 이걸 보고 골라요. 누르면 고쳐요.',
  sum: '{who} 빠진 지 {n}일째', n: '담은 순간', memos: '적은 속마음', felt: '고른 느낌',
  shorts: '쇼츠', atHome: '보이기', atFirst: '들어오면 바로', atHide: '숨기기',
  sayLook: '폰에서 흐르는 댓글 모양', sayIt: '너무 좋아', solid: '하얗게', dark: '까맣게', clear: '비치게',
  back: '폰에서 영상 뒤의 트리', hide: '안 보이게', soft: '은은하게', show: '보이게',
  record: '취향과 기록', pickTaste: '내 취향 고르기', yet: '아직', recent: '최근 본 것과 찾은 말', drop: '지우기', sure: '정말 지울까요?', dropped: '지웠어요',
  seen: '본 것에 맞춰 칩과 홈 바꾸기', quiet: '공연장에서 다른 러비의 말풍선 보기',
  land: '나라', landSay: '이 나라의 순간과 트리를 먼저 보여 줘요', landAll: '모든 나라', landDone: '바꿨어요. 다음부터 먼저 나와요',
  cam: '체험', paper: '티켓 종이', paper1: '검은 종이', paper2: '홀로그램', paper3: '아크릴', paper4: '오래된 종이',
  room: '따라 하기 배경', slate: '잿빛 연습실', wood: '밝은 나무 연습실', grid: '격자 조명 연습실', white: '새하얀 연습실', amber: '노란 조명 연습실', ballet: '발레 연습실', pilates: '필라테스', fitness: '헬스장', court: '체육관', tv: '음악방송', arena: '콘서트장', club: '클럽'
};
export const keys = Object.keys(KO);
const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: import.meta.resolve('/v51/mine11.css') });
export const ready = new Promise((ok) => { css.onload = css.onerror = ok; document.head.append(css); });

// 두 나라 고르개는 한 차례로 저장한다. 답이 늦어도 마지막 선택은 버리지 않는다.
let landWork = null;
const landCode = (v) => String(v || '').toLowerCase();
function landPaint(work, value) {
  for (const s of document.querySelectorAll('#meLand, #mine .mnLand select')) if (s.dataset.had !== undefined) { s.dataset.had = work.had; s.value = value; }
}
async function landRead(s, kr) {
  const who = Store.nick, before = landWork, busy = before?.busy;
  const [w, now] = await Promise.all([import('/v5/limone/world.js'), account.myCountry()]);
  if (Store.nick !== who) return;
  const work = landWork, fresh = work && work.who === who && (work.busy || work !== before || busy), had = fresh ? work.had : landCode(now);
  w.paintCountrySelect(s, had); if (kr && s.options[0]) s.options[0].textContent = ko('landAll');
  s.dataset.had = had; s.value = fresh && work.busy ? (work.next?.want ?? work.want) : had; s.disabled = false;
}
function landSave(s, done) {
  const who = Store.nick, want = s.value; if (!who) return;
  let work = landWork;
  if (!work?.busy || work.who !== who) landWork = work = { who, had: s.dataset.had || '', next: null, want, busy: false };
  work.next = { want, done }; landPaint(work, want);
  if (work.busy) return;
  work.busy = true; void landFlush(work);
}
async function landFlush(work) {
  let changed = false;
  while (work.next && landWork === work && Store.nick === work.who) {
    const { want, done } = work.next; work.next = null; work.want = want;
    let saved = false;
    try { work.had = landCode(await account.saveMyCountry(want)); saved = changed = true; } catch { /* 서버에 남지 않았다 */ }
    if (landWork !== work || Store.nick !== work.who) break;
    if (work.next) continue;      // 다음 선택이 남아 있으면 앞의 답으로 고르개나 알림을 덮지 않는다
    landPaint(work, work.had);
    // 저장은 끝났다. 목록을 다시 그리지 못해도 저장 실패로 알리지 않는다.
    if (changed) { const warn = () => console.warn('나라를 바꾼 뒤 목록을 다시 그리지 못했어요'); try { void Promise.resolve(Home.again()).catch(warn); } catch { warn(); } }
    LT.toast(saved ? done : T('pleaseTryAgain'));
  }
  work.busy = false;
}

// ---------- 내 프로필 ----------
// 11판 app.js 의 shrink: 고른 사진을 160짜리 정사각 그림으로 줄여 이 브라우저에만 둔다
const shrinkPhoto = (file) => new Promise((ok, no) => { const img = new Image(), u = URL.createObjectURL(file); img.onload = () => { const c = document.createElement('canvas'), s = Math.min(img.width, img.height); c.width = c.height = 160; c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 160, 160); URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', .82)); }; img.onerror = no; img.src = u; });
const last = (id) => People.name(id).split(' ').at(-1), batchim = (s) => { const c = s.charCodeAt(s.length - 1) - 44032; return c >= 0 && c < 11172 && c % 28 > 0; };
const toWho = (n) => n + (batchim(n) ? '이에게' : '에게');      // 여상이에게 · 뷔에게
const day = (t) => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5; };
// 가장 많이 담은 사람과 그 사람의 순간들. 때를 모르는 순간은 며칠째인지에 쓰지 않는다
function best() {
  const by = new Map(), seen = new Set();
  for (const t of Store.trees) for (const m of t.moments) { if (m.out || seen.has(m.momentKey)) continue; seen.add(m.momentKey); const x = { m, at: Number(m.at) || Number(m.put) || Number(t.firstSavedAt) || 0 }; for (const p of People.of(m, t)) by.set(p, [...(by.get(p) || []), x]); }
  const [id, list] = [...by].sort((a, b) => b[1].length - a[1].length)[0] || []; if (!id) return null;
  const at = list.map((x) => x.at).filter(Boolean); if (!at.length) return null;
  return { id, n: list.length, memos: list.filter((x) => x.m.memo).length, felt: list.filter((x) => Feel51.mood(x.m) < 5).length, since: day(Date.now()) - day(Math.min(...at)) + 1 };
}
export function profile() {
  const d = document.getElementById('me'), name = document.getElementById('meName'), who = Store.nick;
  let head = d.querySelector('.meNick');
  if (!head) {
    head = el('div', 'meNick'); name.before(head); head.append(name); const pen = button('', '', null, ko('nick')); pen.id = 'meNickGo'; pen.title = ko('nick'); pen.innerHTML = icon('pen'); head.append(pen);
    const form = el('form', 'meNickForm'), input = el('input'), go = el('button', '', ko('nickGo')), why = el('p', 'meWhy'); form.id = 'meNickForm'; form.hidden = why.hidden = true; input.id = 'meNickIn'; input.maxLength = 20; input.autocomplete = 'off'; input.autocapitalize = 'off'; input.spellcheck = false; input.ariaLabel = ko('nickNew'); go.type = 'submit'; why.id = 'meNickWhy'; why.setAttribute('role', 'status'); form.append(input, go); head.after(form, why);
    const photo = el('label', 'plain'), photoIn = el('input'); photo.id = 'mePhoto'; photoIn.type = 'file'; photoIn.accept = 'image/*'; photoIn.hidden = true; photo.append(photoIn, el('span', '', T('changePhoto')));
    // 사진은 11판과 같이 이 브라우저에만 둔다(서버로 올리지 않는다)
    photoIn.onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { LT.setMePhoto(await shrinkPhoto(f)); if (d.open) LT.me(); } catch { LT.toast(T('pleaseTryAgain')); } };
    const sum = button('', '', null); sum.type = 'button'; sum.id = 'meSum'; why.after(photo, sum); const cap = el('p', 'meCap', ko('face')); sum.after(cap);
    const faceSay = document.getElementById('meFaceSay');
    const mine = el('p', 'meCap', ko('taste')), taste = button('meTaste', '', null), say = el('p', 'meWhy', ko('tasteSay')); taste.id = 'meTaste'; faceSay.after(mine, taste, say);
    // 나라: 설정 메뉴의 나라 줄과 같은 값 · 같은 길을 쓴다(#3583). 한쪽에서 바꾸면 다른 쪽에도 그대로 보인다
    let land = document.getElementById('meLand');
    if (!land) {
      const landCap = el('p', 'meCap', ko('land')), landWhy = el('p', 'meWhy', T('countryNote')); land = el('select'); land.id = 'meLand'; land.ariaLabel = ko('land'); land.disabled = true; faceSay.after(landCap, land, landWhy);
      land.onchange = () => landSave(land, T('countryChanged'));
    }
    pen.onclick = () => { why.hidden = false; why.textContent = T('me51_handle_rule'); form.hidden = false; input.value = Store.nick; input.focus(); input.select(); };
    // 별명은 공개 아이디다. 저장과 규칙(언제 바꿀 수 있는지 · 이미 있는지)은 있는 길이 답한다
    form.onsubmit = async (e) => {
      e.preventDefault(); const to = input.value.trim(), me = Store.nick; if (!to || to === me || go.disabled) return; go.disabled = true;
      let status = 0, code = '', handle = '';
      try { const r = await fetch('/api/account/handle', { method: 'PUT', credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ handle: to }) }), j = await r.json().catch(() => null); status = r.status; code = j?.error?.code || j?.code || ''; handle = r.ok ? j?.handle || to.toLowerCase() : ''; } catch { /* 이어지지 않음 */ }
      go.disabled = false; if (Store.nick !== me) return;
      if (!handle) { const m = await import('/v51/me51-core.mjs'); why.textContent = T(m.handleErrorKey({ status, code })); return; }
      LT.toast(ko('nickDone')); await Store.load().catch(() => {}); if (d.open) LT.me(); LT.swap(LT.here());
    };
    taste.onclick = () => { d.close(); Taste.open(); };
  }
  document.getElementById('meNickForm').hidden = document.getElementById('meNickWhy').hidden = true;
  const sel = document.getElementById('meLand'); if (sel) void loadLand(sel);
  // 창을 열 때마다 지금 나라를 다시 읽는다: 설정 메뉴에서 바꿔 두어도 그대로 보인다
  function loadLand(land) {
    void landRead(land, Lang.now === 'ko').catch(() => { const c = land.previousElementSibling, n = land.nextElementSibling; land.remove(); if (c && c.classList?.contains('meCap')) c.remove(); if (n && n.classList?.contains('meWhy')) n.remove(); });
  }
  const b = best(), sum = document.getElementById('meSum'); sum.hidden = !b;
  if (b) { const nums = el('span', 'meNums'); nums.append(...[['n', b.n], ['memos', b.memos], ['felt', b.felt]].map(([k, n]) => { const x = el('span', ''); x.append(el('strong', '', String(n)), el('small', '', ko(k))); return x; })); sum.replaceChildren(el('b', '', ko('sum', { who: toWho(last(b.id)), n: b.since })), nums); sum.disabled = Lang.now !== 'ko'; }
  // 누르면 성적표. 셈은 성적표와 같은 것(report-core.js)을 쓴다: 마지막 칸은 센 것이 있을 때만 그 분야의 말(끊은 티켓 …)이 된다
  if (Lang.now === 'ko' && Store.trees.length) void import('/v51/report-core.js').then(async (r) => {
    const p = r.people()[0] || r.fields()[0], s = p && r.sheet(p[0]); if (!s || Store.nick !== who) return; const cs = await r.cells(s); if (Store.nick !== who || !d.open) return;
    const nums = el('span', 'meNums'); nums.append(...cs.map(([a, n]) => { const x = el('span', ''); x.append(el('strong', '', String(n)), el('small', '', a)); return x; })); sum.hidden = sum.disabled = false; sum.replaceChildren(el('b', '', r.head9(s)), nums); sum.ariaLabel = r.head9(s) + ' 성적표 보기'; sum.onclick = () => { d.close(); Space51.record(p[0]); };
  }, () => {});
  const likes = Taste.keys().map(Taste.name); document.getElementById('meTaste').replaceChildren(...(likes.length ? likes.slice(0, 12) : [ko('tasteNone')]).map((x) => el('span', '', x)));
  return who;
}

// ---------- 설정 ----------
const pick = (cls, title, rows, now, set) => { const w = el('div', 'mnBubble' + cls), n = el('nav', ''); n.ariaLabel = title; w.append(el('b', '', title), n); n.append(...rows.map(([k, sample]) => { const b = button('', '', () => { set(k); n.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); }), i = el('i', ''); b.dataset.v = k; i.append(el('span', '', sample)); b.append(i, ko(k)); b.setAttribute('aria-pressed', String(now === k)); return b; })); return w; };
export const shortsRow = (seg) => { const c = el('div', 'mnPick mnThree'); c.append(el('span', '', ko('shorts')), seg(ko('shorts'), [['home', ko('atHome')], ['first', ko('atFirst')], ['hide', ko('atHide')]], readLocal('shortsAt') || 'home', (k) => { storeLocal('shortsAt', k); document.documentElement.dataset.shorts = k; Home.again(); })); return c; };
export const sayRow = () => pick('', ko('sayLook'), ['solid', 'dark', 'clear'].map((k) => [k, ko('sayIt')]), readLocal('sayLook') || 'solid', (k) => { storeLocal('sayLook', k); document.documentElement.dataset.say = k; });
export const backRow = () => pick(' back', ko('back'), ['hide', 'soft', 'show'].map((k) => [k, '']), readLocal('backPick') || 'soft', (k) => { storeLocal('backPick', k); document.documentElement.dataset.back = k; });
export function record(li, away, sw) {
  const c = el('div', 'mnPick'), b = button('line small', ko('drop'), () => { if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = ko('sure'); return; } Recent.keep([]); Seen.clear(); try { for (const k of Object.keys(localStorage)) if (k.startsWith('lt72.finds.')) localStorage.removeItem(k); } catch {} b.textContent = ko('dropped'); b.disabled = true; Home.again(); });
  b.disabled = !Recent.list().length && !Seen.has() && !Object.keys(localStorage).some((k) => k.startsWith('lt72.finds.')); c.append(el('span', '', ko('recent')), b);
  return [ko('record'), li(ko('pickTaste'), Taste.keys().slice(0, 2).map((k) => Taste.name(k).split(' ').at(-1)).join(' · ') || ko('yet'), away(() => Taste.open())), sw(ko('seen'), readLocal('seenOff') !== '1', (on) => { storeLocal('seenOff', on ? '0' : '1'); if (!on) Seen.cancel(); Home.again(); }, 'lt72.seenOff', (v) => v !== '1'), c];
}
// 나라: 프로필의 [내 나라]와 같은 값이다. 고르면 [순간] · [트리]가 그 나라의 것을 먼저 놓는다(flow11.js 의 pool). 새 글은 한국어뿐이라 다른 말에서는 있던 말로 적는다
export function landRow() {
  const kr = Lang.now === 'ko', c = el('label', 'mnPick mnLand'), s = el('select'); s.ariaLabel = kr ? ko('land') : T('myCountry'); s.disabled = true; c.append(el('span', '', kr ? ko('landSay') : T('myCountry')), s);
  s.onchange = () => landSave(s, kr ? ko('landDone') : T('countryChanged'));
  void landRead(s, kr).catch(() => { c.replaceChildren(el('span', '', T('listLoadFailed')), button('line small', T('loadFailedRetry'), () => c.replaceWith(landRow()))); });
  return c;
}
const raw = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } }, put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 저장할 수 없는 브라우저 */ } };
const choose = (title, rows, now, set) => { const c = el('label', 'mnPick mnLand'), s = el('select'); s.ariaLabel = title; s.append(...rows.map(([v, k]) => Object.assign(el('option', '', ko(k)), { value: String(v) }))); s.value = String(now); s.onchange = () => set(s.value); c.append(el('span', '', title), s); return c; };
export const PAPERS = [1, 2, 3, 4], ROOMS = ['slate', 'wood', 'grid', 'white', 'amber', 'ballet', 'pilates', 'fitness', 'court', 'tv', 'arena', 'club'];      // 티켓 종이 · 따라 하기 배경
export const cam = (sw) => [ko('cam'), choose(ko('paper'), PAPERS.map((n) => [n, 'paper' + n]), raw('vip1633.ticketMat', 1), (v) => put('vip1633.ticketMat', +v)), choose(ko('room'), ROOMS.map((k) => [k, k]), raw('lt72.dance.room', 'slate'), (v) => put('lt72.dance.room', v)), sw(ko('quiet'), raw('vip1633.pit.quiet', false) !== true, (on) => put('vip1633.pit.quiet', !on), 'vip1633.pit.quiet', (v) => v !== 'true')];
