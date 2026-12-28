// #3184 #3213: 러브트리 5.1 의 AI 창. 모양 · 차례 · 글은 확정 디자인 v7.12 의 ask.js 그대로다. 창은 하나이고 크기만 둘이다:
//   구석의 친구를 누르면 작게(넓은 화면), 머리줄의 [AI]를 누르면 옆으로 크게. 휴대폰은 아래에서 올라오는 한 가지다.
//   적은 말은 먼저 러브트리 안에서 답한다(hub.js 의 answer: 세기 · 쓰는 법 · 순간 찾기). 못 하는 것만 AI 에게 넘긴다. AI 가 꺼져 있으면 아는 것만 답한다.
//   디자인과 다른 것(정해진 것만): 재생기에 겹치는 동안 영상을 쉬게 한다(limo.js 의 cover) · 트리와 취향은 회원이 켠 때에만 함께 보낸다.
// 엔진은 4.1 도우미(/api/ai-assist)다. 답은 글자로만 그린다. 링크는 http(s) 주소만 새 창으로 연다.
// 지난 대화는 이 기기에만, 회원마다 따로 둔다. 누구인지 확인되기 전에는 그리지 않고, 나가거나 회원이 바뀌면 화면에서 비운다.
// 메모가 든 말과 화면 안에서 찾은 답은 AI 에게 보내는 앞 대화에 넣지 않는다(own · ai 표시).
import { streamAiAssist, fetchAiAssistStatus } from '/v41/ai-assist.mjs';
import { esc } from '/v5/limone/views/kit.js';
import { openNote } from '/v41/memo-heads.mjs';

const { el, button } = LT, root = document.documentElement;
const IC = { plus: 'M12 5v14M5 12h14', list: 'M12 7v5l3 2M4.500 12a7.500 7.500 0 1 0 2.200-5.300L4 9.400M4 5v4.400h4.400', move: 'M3 8h18l-4-4M21 16H3l4 4', close: 'M5 5l14 14M5 19L19 5', up: 'M12 20V4M5 11l7-7 7 7', stop: 'M7 7h10v10H7z', grow: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7', shrink: 'M20 10h-6V4M14 10l6-6M4 14h6v6M10 14l-6 6' };
const ic = (k) => '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="' + IC[k] + '"/></svg>';
const tool = (id, k, act, key) => { const b = button('', '', act, T(key)); b.id = id; b.innerHTML = ic(k); b.title = T(key); return b; };

const box = el('section'), head = el('header'), log = el('div', 'akLog'), form = el('form', 'akForm'), inp = el('textarea'), sendBtn = el('button'), note = el('p', 'akNote'), withRow = el('div', 'akWith');
box.id = 'askBox'; box.hidden = true; box.setAttribute('role', 'dialog'); box.ariaLabel = T('ak_title');
log.id = 'askLog'; log.setAttribute('role', 'log'); log.setAttribute('aria-live', 'off'); form.id = 'askForm'; inp.id = 'askInput'; note.id = 'askNote'; withRow.id = 'askWith';
inp.rows = 1; inp.maxLength = 3000; inp.autocomplete = 'off'; inp.placeholder = inp.ariaLabel = T('ak_ph'); sendBtn.type = 'submit'; sendBtn.id = 'askSend';
// 함께 보낼 것: 회원이 적기 시작하면 나온다. 켠 것만 보낸다.
withRow.setAttribute('role', 'group'); withRow.ariaLabel = T('ak_with'); withRow.hidden = true;
const chip = (id, key, act) => { const b = button('', T(key), act); b.id = id; b.setAttribute('aria-pressed', 'false'); return b; };
const seeBtn = chip('askSee', 'ak_see', () => { see = !see; signed = null; paintWith(); keepWith(); }), tasteBtn = chip('askTaste', 'ak_taste', () => { tell = !tell; paintWith(); keepWith(); });
withRow.append(seeBtn, tasteBtn); form.append(inp, sendBtn);

const homeBtn = button('akHome', T('ak_title'), () => home()), newBtn = tool('askNew', 'plus', () => fresh(), 'ak_new'), pastBtn = tool('askPast', 'list', () => void past(), 'ak_past'), flipBtn = tool('askSide', 'move', () => { side = side === 'right' ? 'left' : 'right'; storeLocal('askSide', side); seat(); }, 'ak_side'), bigBtn = button('akBig', '', () => resize(small ? 'big' : 'small')), closeBtn = tool('askClose', 'close', () => closeAsk(), 'close');
homeBtn.id = 'askHome'; bigBtn.id = 'askBig';
head.append(homeBtn, newBtn, pastBtn, flipBtn, bigBtn, closeBtn); box.append(head, log, withRow, form, note); document.body.append(box);

// 머리줄의 [AI]
const aiGo = button('', 'AI', () => (on && !small ? closeAsk() : openAsk('big')), T('ak_title'));
aiGo.id = 'aiGo'; aiGo.title = T('ak_title'); aiGo.setAttribute('aria-expanded', 'false'); aiGo.setAttribute('aria-haspopup', 'dialog'); aiGo.setAttribute('aria-controls', 'askBox');
$('bell').before(aiGo);
if (typeof Calm === 'object') Calm.fit();

let on = false, small = false, side = readLocal('askSide') === 'left' ? 'left' : 'right', owner = null, composing = false;
let hub = null, hubJob = null, hubBad = false;      // 첫 화면과 답(hub.js): 창을 처음 열 때 받는다
let now = null, busy = null, making = false;        // 지금 대화 {id, at, title, turns} · 답을 기다리는 중 · [트리 만들어 줘]를 누른 뒤의 첫 말
let engine = null, allow = false, see = false, tell = false, signed = null;      // AI 스위치 · 서버의 화면 문맥 설정 · 회원이 켠 것 둘
let picked = false;                                 // 회원을 확인하기 전에 켜고 끈 것이 있는지
let who = '', gen = 0, stale = false;               // 확인된 회원 · 회원이 바뀔 때마다 커지는 번호 · 화면이 앞사람 것으로 남았는지
let view = '';                                      // 'past' 면 지난 대화 목록

const low = () => { log.scrollTop = log.scrollHeight; };
const blank = () => ({ id: Date.now().toString(36), at: Date.now(), title: '', turns: [] });
const narrow = () => innerWidth <= 760;

// ---------- 답: 글자로만. 굵게(**)와 목록만 그리고, 나머지는 그대로 글자로 쓴다 ----------
function appendLinks(node, text) {
  const re = /(https?:\/\/[^\s<>"']+)/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) node.append(text.slice(last, m.index));
    const raw = m[1].replace(/[).,;:!?]+$/, '');
    let href = '';
    try { const u = new URL(raw); if (u.protocol === 'https:' || u.protocol === 'http:') href = u.href; } catch { /* 주소가 아니면 글자로 둔다 */ }
    if (href) {
      const a = document.createElement('a');
      a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = raw;
      node.append(a);
    } else node.append(raw);
    last = m.index + raw.length;
  }
  if (last < text.length) node.append(text.slice(last));
}
function inline(node, text) {
  for (const part of String(text).split(/(\*\*[^*\n]+\*\*)/)) {
    if (!part) continue;
    if (/^\*\*[^*\n]+\*\*$/.test(part) && part.length > 4) {
      const b = document.createElement('b'); b.textContent = part.slice(2, -2); node.append(b);
    } else appendLinks(node, part);
  }
}
function write(node, text) {
  node.replaceChildren();
  let list = null;
  for (const raw of String(text || '').split('\n')) {
    const s = raw.trim().replace(/^#+\s*/, '');
    const m = /^(?:[-*•]|(\d+)[.)])\s+(.*)$/.exec(s);
    if (m) {
      const tag = m[1] ? 'ol' : 'ul';
      if (!list || list.tagName.toLowerCase() !== tag) { list = document.createElement(tag); node.append(list); }
      const li = document.createElement('li'); inline(li, m[2]); list.append(li);
      continue;
    }
    list = null;
    if (!s) continue;
    const p = document.createElement('p'); inline(p, s); node.append(p);
  }
}


// ---------- 누구의 대화인가 ----------
// 회원 번호: 글자 = 그 회원, '' = 로그인이 풀림, null = 지금은 알 수 없음. store.js 와 같은 함수를 쓴다.
const readWho = () => Store.readWho();
// 화면에서 비운다. 이 기기에 남긴 지난 대화는 그 회원이 다시 들어왔을 때만 보인다.
function wipe() {
  gen++; who = ''; const c = busy; busy = null; try { c?.abort(); } catch { /* 무시 */ }
  now = null; making = false; signed = null; see = tell = picked = false; engine = null; allow = false; view = ''; owner = on ? Store.nick || '' : null;
  inp.value = ''; grow(); if (on) { now = blank(); draw(); } else log.replaceChildren(); Reach.say('');
  hub?.forget(); globalThis.Limo51?.forget();
}
function gone(say = true) { const was = on; wipe(); stale = true; closeAsk(); log.replaceChildren(); if (was && say) LT.toast(T('ak_login')); }
let asking = null;
function confirmWho() {
  asking ??= (async () => {
    const g = gen, id = await readWho();
    if (g !== gen || id === null) return false;
    const page = Store.nick && typeof ServerApi === 'object' ? ServerApi.subject?.() || '' : '';      // 이 화면이 읽은 회원과도 견준다
    if (!id || (who && id !== who) || (page && id !== page)) { gone(!!id); if (!id && Store.nick) LT.login(); return false; }
    if (!who) { who = id; loadWith(); if (on && !now?.turns.length && !view) draw(); }
    return true;
  })().finally(() => { asking = null; });
  return asking;
}

// 함께 보내기를 켠 것은 이 기기에 회원마다 기억한다. 처음 값은 꺼짐이고, 누구인지 확인된 뒤에만 읽고 적는다.
function loadWith() { if (picked) return; const v = readJson('askWith.' + who, null); see = v?.see === true; tell = v?.tell === true; paintWith(); }
function keepWith() { picked = true; const g = gen, put = () => storeLocal('askWith.' + who, JSON.stringify({ see, tell })); if (who) put(); else void confirmWho().then((ok) => { if (ok && g === gen && who) put(); }); }

// ---------- 지난 대화: 이 기기에만, 회원마다 따로 ----------
const KEY = () => (Store.nick ? (who ? 'askChats.' + who : '') : 'askChats.');
const chats = () => { const k = KEY(), v = k ? readJson(k, []) : []; return (Array.isArray(v) ? v : []).filter((c) => c && typeof c.id === 'string' && Array.isArray(c.turns)); };
const keep = (list) => { const k = KEY(); if (k) storeLocal(k, JSON.stringify(list.slice(0, 20))); };
const bareTurn = (t) => ({ role: t.role === 'user' ? 'user' : 'assistant', content: String(t.content || '').slice(0, 4000), ...(t.own ? { own: 1 } : {}), ...(t.ai ? { ai: 1 } : {}) });
function save(chat = now) {
  if (!chat?.turns.length) return;
  if (Store.nick && !who) { const g = gen; void confirmWho().then((ok) => { if (ok && g === gen) save(chat); }); return; }
  keep([{ id: chat.id, at: chat.at, title: chat.title, turns: chat.turns.slice(-40).map(bareTurn) }, ...chats().filter((c) => c.id !== chat.id)]);
}
const openChat = (c) => { view = ''; now = { ...c, turns: c.turns.map(bareTurn) }; draw(); };
async function past() {
  if (Store.nick && !who && !await confirmWho()) { if (on && !stale) LT.toast(T('pleaseTryAgain')); return; }
  if (!on) return; view = 'past'; const rows = chats(), w = el('div', 'akPast');
  w.append(el('b', '', T('ak_past')), ...(rows.length ? rows.map((c) => {
    const r = el('div'), b = button('', '', () => openChat(c)), d = button('akX', '✕', () => {
      keep(chats().filter((x) => x.id !== c.id)); const next = r.nextElementSibling || r.previousElementSibling; r.remove(); next?.querySelector('button')?.focus({ preventScroll: true });
      const g = gen; LT.toast(T('ak_removed'), [T('undo'), () => { if (g !== gen) return; keep([c, ...chats()].sort((x, y) => y.at - x.at)); if (on) void past(); }]);
    }, T('delete'));
    b.append(el('span', '', c.title || T('ak_new')), el('small', '', LT.ago(c.at))); r.append(b, d); return r;
  }) : [el('p', '', T('ak_nothing'))])); log.replaceChildren(w); log.scrollTop = 0;
}
// 한 시간 안에 하던 대화는 첫 화면의 [아까 대화 이어서]로 돌아간다
const last = () => { const c = chats()[0]; return c && Date.now() - c.at < 36e5 ? () => openChat(c) : null; };

// ---------- 그리기 ----------
function cards(rows, few = 4) {
  const w = el('div', 'akCards'), live = rows.filter((r) => !r.src || r.src.mine || !globalThis.Limo51 || Limo51.shows(r.src));
  const one = (r) => {
    const b = button('', '', () => (r.go ? r.go() : Limo51.visit(r.src))), s = el('span');
    s.append(el('b', '', openNoteOr(r)), el('small', '', r.reason || r.tree)); b.append(Limo51.shot(r.moment), s);
    if (r.src && !r.src.mine) Limo51.watch(b, r.src); return b;
  };
  w.append(...live.slice(0, few).map(one));
  if (live.length > few) { const m = button('akMore', T('showMore') + ' ' + (live.length - few), () => { const rest = live.slice(few).map(one); m.remove(); w.append(...rest); rest[0]?.focus({ preventScroll: true }); }); w.append(m); }
  return w;
}
const openNoteOr = (r) => r.moment.note || r.moment.videoTitle || r.tree;
function bubble(t) {
  const w = el('div', 'akTurn ' + t.role);
  if (t.role === 'user') { w.append(el('p', '', t.content)); return w; }
  const b = el('div', 'akText'); write(b, t.content); w.append(b);
  if (t.rows?.length) w.append(cards(t.rows, t.show)); if (t.node) w.append(t.node);
  if (t.picks?.length) { const a = el('div', 'hbPick'); a.append(...t.picks.map(([x, f, c]) => { const p = button('', x, f); if (c) p.style.setProperty('--c', c); return p; })); w.append(a); }
  if (t.offer && !t.offer.dropped) w.append(offerCard(t.offer));
  if (t.acts?.length) { const a = el('div', 'akActs'); a.append(...t.acts.map(([x, f]) => button('', x, f))); w.append(a); }
  return w;
}
function offerCard(o) {
  const w = el('div', 'akOffer'); w.append(el('p', '', T('ak_nameHead')), el('b', '', o.name));
  if (o.done) { w.append(el('p', 'akDone', T('ak_nameDone'))); return w; }
  const a = el('div', 'akActs'), yes = button('akYes', T('ak_apply'), () => applyName(o)), no = button('akNo', T('cancel'), () => { o.dropped = true; renderLog(); }); yes.disabled = no.disabled = !!o.busy; a.append(yes, no); w.append(a); return w;
}
const toWrite = () => (Reach.quiet() ? closeBtn : inp);
const face = () => { sendBtn.innerHTML = ic(busy ? 'stop' : 'up'); sendBtn.ariaLabel = T(busy ? 'ak_stop' : 'send'); };
function paintHead() {
  const deep = !!now?.turns.length; box.classList.toggle('deep', deep); homeBtn.replaceChildren(el('span', '', deep ? '‹ ' + T('ak_first') : T('ak_title'))); homeBtn.ariaLabel = T(deep ? 'ak_first' : 'ak_title');
}
// 아래 한 줄: AI 가 틀릴 수 있다는 것. 함께 보내기를 켜면 무엇이 가는지도 적는다.
const said = (k) => (hub?.word || T)(k), noteText = () => (!engine ? said('ak_noteOff') : [said('ak_note'), Store.nick && allow && see && said('ak_seeSay'), Store.nick && tell && said('ak_tasteSay')].filter(Boolean).join(' '));
function paintWith() { note.textContent = noteText(); withRow.hidden = !(Store.nick && engine === true && inp.value.trim()); seeBtn.hidden = !allow; seeBtn.setAttribute('aria-pressed', String(see)); tasteBtn.setAttribute('aria-pressed', String(tell)); }
function drawLog() {
  if (now?.turns.length) { log.replaceChildren(...now.turns.map(bubble)); return; }
  if (hub) { log.replaceChildren(hub.draw(engine === true)); log.scrollTop = 0; return; }
  const w = el('div', 'akHi'); w.append(el('p', '', T(hubBad ? 'hb_loadFail' : 'loadingDots')));
  if (hubBad) { const a = el('div', 'akActs'); a.append(button('', T('loadFailedRetry'), () => { hubBad = false; drawLog(); void loadHub(); })); w.append(a); }
  log.replaceChildren(w);
}
const renderLog = () => Reach.hold(log, drawLog, toWrite);
function draw() { view = ''; paintWith(); paintHead(); face(); renderLog(); if (now?.turns.length) requestAnimationFrame(now.turns.at(-1)?.show ? atAsk : low); }
// 카드가 여럿인 답(누구야)은 물은 말이 위에 오게 놓는다. 아래로 끌어 읽는다
const atAsk = () => { const u = [...log.querySelectorAll('.akTurn.user')].at(-1); if (u) log.scrollTop += u.getBoundingClientRect().top - log.getBoundingClientRect().top - 8; };
const grow = () => { inp.style.height = 'auto'; inp.style.height = Math.min(160, inp.scrollHeight || 42) + 'px'; paintWith(); };
function home() { making = false; busy?.abort(); busy = null; now = blank(); draw(); }
function fresh() { home(); if (!narrow()) inp.focus({ preventScroll: true }); }

// 첫 화면과 답(hub.js)이 쓰는 길: 내가 한 말과 답 하나를 대화에 넣는다
const api = {
  put(q, text, rows = [], acts = [], node = null, own = false) {
    making = false; view = ''; now ??= blank(); if (q) { now.turns.push({ role: 'user', content: q }); now.title ||= q; }
    const few = !rows.length && acts.length > 2; now.at = Date.now(); now.turns.push({ role: 'assistant', content: text, rows, acts: few ? [] : acts, picks: few ? acts : [], node, own }); draw(); save(); if (on && text) Reach.say(text);
  },
  busy(q, own = false) { view = ''; now ??= blank(); now.turns.push({ role: 'user', content: q, own }); draw(); },
  make() { making = true; if (!narrow()) inp.focus({ preventScroll: true }); },
  write() { inp.focus({ preventScroll: true }); },
  // 트리 만들어 줘: 대화 안의 자리를 주고, 그 자리에 그린다
  inline(q, node) { making = false; view = ''; now ??= blank(); now.title ||= q.slice(0, 40); now.at = Date.now(); now.turns.push({ role: 'user', content: q }, { role: 'assistant', content: '', node }); draw(); save(); },
  say: (q) => void ask(q), last, home, holds: (n) => !!now?.turns.some((t) => t.node?.contains(n)), low
};
function loadHub() {
  hubJob ??= import('/v51/hub.js').then(async (m) => { await m.ready; hub = m; hubBad = false; m.bind(api); }, () => { hubJob = null; hubBad = true; }).then(() => { if (on && !now?.turns.length && !view) draw(); });
  return hubJob;
}

// ---------- AI 에게 함께 보낼 것 ----------
function myTree() {
  try {
    if (typeof TreePage === 'object' && TreePage && !$('treePage').hidden) {
      const t = TreePage.tree;
      if (t && t.mine === true && t.key && !t.mix) return t;
    }
  } catch { /* 아직 트리 화면이 아니다 */ }
  return null;
}
// 보고 있는 트리: 공개 사본을 읽어 트리 이름 · 순간 수 · 지금 순간의 영상 제목만 4.1 과 같은 모양으로 만든다.
// 공개하지 않은 트리와 순간, 한마디와 메모는 넣지 않는다. 서버가 공개 사본과 다시 견준다.
async function screenOf() {
  if (!allow || !see) return null;
  try {
    const t = $('treePage').hidden ? null : TreePage.tree, now = t && TreePage.now;
    if (!t || t.mix || !t.key) return null;
    const shareId = t.mine ? await account.treeShare(t.key) : t.key;
    if (!shareId) return null;
    const res = await fetch('/api/public/shares/' + encodeURIComponent(shareId), { credentials: 'same-origin', headers: { accept: 'application/json' } });
    const tree = res.ok ? (await res.json())?.tree : null;
    if (!tree) return null;
    const { buildScreen, privateCard } = await import('/v41/assist/screen-context.mjs');
    if (privateCard(tree)) return null;
    const seen = (tree.moments || []).filter((m) => m && !privateCard(m)), m = now && seen.find((x) => x.id === now.momentKey);
    const cards = [{ type: 'tree', shareId, title: tree.title || '', count: seen.length }];
    if (m && !Taste.forgets(now, t)) cards.push({ type: 'moment', shareId, momentId: m.id, title: m.title || m.mediaMetadata?.title || '', selected: true });
    const wire = buildScreen({ screen: 'tree', cards }, null, Lang.now);
    return wire.screen_context?.items.length ? wire : null;
  } catch { return null; }
}
// 이름 붙이기에 필요한 글. 보내기 전에 이 글을 그대로 보여 준다.
function nameAsk(t) {
  const now = TreePage.now, said = openNote(now).slice(0, 160);
  return [T('ak_nameAsk'), T('ak_nameFacts', { name: String(t.name || '').slice(0, 64), n: (t.moments && t.moments.length) || 0 }), said && T('ak_nameNow', { note: said })].filter(Boolean).join('\n').slice(0, 500);
}
// 취향 카드: 회원이 이 창에서 켠 때만. 고른 사람 · 분야 · 느낌의 이름과 말투뿐이고, 메모와 순간은 없다. '이건 잊어 줘' 한 것은 Taste.keys 가 이미 뺐다.
function tasteCard() {
  if (!tell || !Store.nick) return {};
  const keys = Taste.keys().filter((k) => !Taste.only(k)), some = (c) => keys.filter((k) => k[0] === c).slice(0, 8).map(Taste.name).filter(Boolean), tone = account.tasteNow()?.tone;
  const card = { people: some('p'), fields: some('f'), feels: some('m'), ...(tone ? { tone } : {}) };
  return card.people.length + card.fields.length + card.feels.length || tone ? { taste: card } : {};
}
// AI 와 주고받은 말만. 화면 안에서 찾은 답과 메모가 든 말은 넣지 않는다.
const history = () => (now?.turns || []).filter((t) => t.ai && !t.own && t.content).slice(-10).map((t) => ({ role: t.role, content: String(t.content).slice(0, 1000) }));
async function checkStatus() {
  const g = gen, st = await fetchAiAssistStatus(); if (g !== gen) return false;
  const was = engine, had = allow; engine = st.enabled === true; allow = st.screenContextEnabled === true; if (was !== engine || had !== allow) { paintWith(); if (on && !now?.turns.length && !view) draw(); } return engine;
}

// ---------- 묻기 ----------
const askLeft = (q) => { try { sessionStorage.setItem('lt5.askSaid', String(q).slice(0, 3000)); } catch { /* 저장소가 막혔으면 가입만 한다 */ } };
async function ask(q, kind = '') {
  q = String(q || '').trim(); if (!q || busy) return;
  if (!kind && /채널|channel|youtube\.com\//i.test(q) && await import('/v51/channel.js').then(m => m.fromAsk(q, { close: closeAsk, put: api.put.bind(api) })).catch(() => false)) return;
  if (engine === null) await checkStatus();
  if (!hub && !hubBad) await loadHub(); if (!on) return;
  // 손님이 적어 보내면 가입 창으로. 적은 말은 들어온 뒤에도 적는 칸에 남는다.
  if (!Store.nick && engine) { inp.value = q; grow(); askLeft(q); LT.login(); return; }
  // 트리 이름은 무엇을 보내는지 먼저 보여 주고 [보내기]를 눌러야 나간다.
  const t = !kind && engine && /이름.{0,8}(지어|붙여|추천)/.test(q) ? myTree() : null; if (t) { const text = nameAsk(t); making = false; api.put(q, T('ak_nameSee') + '\n' + text, [], [[T('send'), () => void ask(text, 'name')]]); return; }
  if (!kind && hub?.wants(q, making)) { making = false; return; } making = false;
  now ??= blank(); view = ''; const chat = now, g = gen, mine = { role: 'user', content: q }, hist = history(); chat.title ||= q.slice(0, 40); chat.at = Date.now(); chat.turns.push(mine);
  const c = busy = new AbortController(); draw();
  const wait = el('div', 'akTurn assistant'), text = el('div', 'akText'); text.append(...(hub ? [hub.crew(Brand.now, T('ak_thinking'))] : [el('span', 'akDots', '···')])); wait.append(text); log.append(wait); low(); Reach.say(T('ak_wait'));
  let out = null;
  try { const known = hub && !kind ? await hub.answer(q) : null; if (g !== gen) return; if (c.signal.aborted) out = { content: T('ak_stopped') }; else if (known && !(known.miss && engine)) out = known; } catch { out = null; }
  if (!out) out = engine ? await fromAi(q, kind, mine, hist, c, text) : { content: T('ak_fail'), acts: [[T('ak_again'), () => again(chat, q, kind)]] };
  if (out?.slow) await typing(text, out.content, () => g !== gen || c.signal.aborted);
  if (g !== gen || !out) return;
  if (out.failed) out = { content: out.content, acts: [[T('ak_again'), () => again(chat, q, kind)]] };
  if (busy === c) busy = null; chat.at = Date.now(); chat.turns.push({ role: 'assistant', rows: [], acts: [], ...out });
  if (now === chat) { draw(); if (on) Reach.say(String(out.content || '').replace(/\*\*/g, '')); } face(); save(chat);
}
// 모아 둔 소개도 말하듯 이어 쓴다. 움직임을 줄인 기기에서는 한 번에 보인다
async function typing(node, s, stop) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; const n = Math.max(2, Math.ceil(s.length / 36));
  for (let i = n; i < s.length && !stop(); i += n) { write(node, s.slice(0, i).replace(/\*\*[^*]*$/, (x) => x.slice(2))); low(); await new Promise((ok) => setTimeout(ok, 22)); }
}
const again = (chat, q, kind) => { if (busy) return; chat.turns.splice(-2); now = chat; void ask(q, kind); };
async function fromAi(q, kind, mine, hist, c, node) {
  const g = gen, same = await confirmWho(); if (g !== gen) return null; if (!same) return { failed: true, content: T('ak_fail') };
  const wire = kind === 'name' ? null : await screenOf(); if (g !== gen) return null;
  // 화면 문맥과 함께 보낼 때는 서버가 확인값을 붙인 문답만 이어 보낸다(화면이 바뀌면 새로 시작한다).
  const stamp = wire ? JSON.stringify(wire) : '', kept = wire && signed?.stamp === stamp ? signed : null, before = wire ? (kept ? kept.history : []) : hist; let part = '', got = null;
  try {
    got = await streamAiAssist({
      payload: { question: q.slice(0, 500), history: before, locale: typeof Lang === 'undefined' ? 'ko' : Lang.now, ...(wire || {}), ...tasteCard(), ...(kept ? { history_proof: kept.proof } : {}) }, signal: c.signal, ask: true,
      onText: (x) => { if (g !== gen) return; part = (part + String(x || '')).slice(0, 8000); const stay = log.scrollHeight - log.scrollTop - log.clientHeight < 90; write(node, part); if (stay) low(); }
    });
  } catch { got = { status: 'unavailable' }; }
  if (g !== gen) return null; const st = got?.status || 'unavailable', full = String(got?.text || part || '').trim();
  if (st === 'ok' || st === 'partial') {
    mine.ai = 1; if (wire) signed = got.historyProof ? { stamp, proof: got.historyProof, history: [...before, { role: 'user', content: q.slice(0, 500) }, { role: 'assistant', content: String(got.text || '').slice(0, 1000) }].slice(-10) } : null;
    return { content: full, ai: 1, ...(kind === 'name' ? offerOf(full) : {}) };
  }
  if (st === 'cancelled') return { content: part || T('ak_stopped') };
  if (st === 'login') { void confirmWho(); return { failed: true, content: T('ak_login') }; }
  if (st === 'off') { engine = false; paintWith(); }
  return { failed: true, content: (part ? part + '\n\n' : '') + T(st === 'limited' ? 'ak_many' : 'ak_fail') };
}

// ---------- 이름 붙이기: 말로 부탁하면 제안만 보여 주고, [적용]을 눌렀을 때만 저장한다 ----------
function candidateName(text) {
  const line = String(text || '').split('\n').map((s) => s.replace(/\*\*/g, '').replace(/^[\s"'“‘`\[(<]+|[\s"'”’`\]>).,!?~。]+$/g, '').replace(/^\d+[.)]\s*/, '').trim()).find(Boolean) || '';
  return line.slice(0, 64);
}
function offerOf(text) { const tree = myTree(), name = candidateName(text); return tree && name && name !== tree.name ? { offer: { name, old: tree.name, treeKey: tree.key, busy: false, done: false } } : {}; }
async function applyName(o) {
  if (!o || o.busy || o.done) return;
  const g = gen;
  o.busy = true; renderLog();
  try {
    await account.rename(o.treeKey, o.name);
    await Store.load().catch(() => {});
    try { if (typeof TreePage === 'object' && TreePage && TreePage.refresh) await TreePage.refresh(); } catch { /* 화면 갱신 실패는 저장과 상관없다 */ }
    if (g !== gen) return;
    o.busy = false; o.done = true;
    renderLog();
    LT.toast(T('ak_nameDone'), [T('undo'), () => { if (g === gen) undoName(o); }]);
  } catch {
    if (g !== gen) return;
    o.busy = false; renderLog(); LT.toast(T('ak_nameFail'));
  }
}
async function undoName(o) {
  if (!o || o.busy) return;
  const g = gen;
  o.busy = true; renderLog();
  try {
    await account.rename(o.treeKey, o.old);
    await Store.load().catch(() => {});
    try { if (typeof TreePage === 'object' && TreePage && TreePage.refresh) await TreePage.refresh(); } catch { /* 무시 */ }
    if (g !== gen) return;
    o.busy = false; o.done = false;
    renderLog();
    LT.toast(T('ak_nameBack'));
  } catch {
    if (g !== gen) return;
    o.busy = false; renderLog(); LT.toast(T('pleaseTryAgain'));
  }
}


// ---------- 여닫기 ----------
const press = () => aiGo.setAttribute('aria-expanded', String(on && !small));
function seat() {
  const tiny = small && !narrow(), left = !!readJson('limoSpot', null)?.left;
  box.className = (tiny ? 'ak-small' + (left ? ' atLeft' : '') : 'ak-' + side) + (now?.turns.length ? ' deep' : '');
  bigBtn.innerHTML = ic(small ? 'grow' : 'shrink') + (small ? '<span>' + esc(T('ak_big')) + '</span>' : ''); bigBtn.title = bigBtn.ariaLabel = T(small ? 'ak_big' : 'ak_small'); flipBtn.hidden = tiny;
  if (on) root.dataset.ask = tiny ? 'small' : 'big'; else delete root.dataset.ask;
  if (on && !tiny && !narrow()) root.dataset.limoSide = side; else delete root.dataset.limoSide;
  press(); dispatchEvent(new Event('resize')); globalThis.Limo51?.cover(on ? box : null);
}
// 손님: AI 가 켜져 있으면 로그인 안내가 먼저다(디자인 11판). 꺼져 있으면 창을 열어 순간을 찾을 수 있게 둔다.
let gate = null;
function openAsk(how = 'big') {
  if (on || Store.nick) { show(how); return Promise.resolve(); }
  return (gate ??= (async () => {
    await Store.ready().catch(() => {}); if (!Store.nick && engine !== true) await checkStatus();
    if (Store.nick || engine !== true) { show(how); return; }
    if (!document.querySelector('dialog[open]')) await import('/v51/ask-guest.js').then((m) => m.hello(), () => LT.login());
  })().finally(() => { gate = null; }));
}
function show(how) {
  const tiny = how === 'small'; if (on) { if (small !== tiny) resize(how); return; }
  if (stale) { location.reload(); return; }      // 앞사람의 화면이 남아 있다 — 지금 회원으로 새로 읽는다
  const back = Reach.mark(() => document.getElementById('limoBall'), () => aiGo, () => document.getElementById('brandToggle')), nick = Store.nick || '';
  if (owner !== null && owner !== nick) wipe();
  owner = nick; small = tiny; on = true; if (!busy) now = blank(); now ??= blank(); box.hidden = false; seat(); draw(); void loadHub().then(() => { if (on) void hub?.news(); });
  Reach.cover(box, back, { first: toWrite(), when: narrow });
  setTimeout(() => { if (on && (!document.activeElement || document.activeElement === document.body)) Reach.put(toWrite()); }, 0);
  if (nick) void confirmWho(); void checkStatus();
}
const withHub = async (act) => { await openAsk('small'); if (!on) return; await loadHub(); if (on && hub) act(hub); };
function resize(how) { small = how === 'small'; seat(); if (small) low(); }
function closeAsk() { if (!on) return; on = false; box.hidden = true; seat(); Reach.uncover(box); globalThis.Limo51?.settle(); }
function checkOwner() { if (owner !== null && owner !== (Store.nick || '')) wipe(); }

form.onsubmit = (e) => { e.preventDefault(); if (busy) { try { busy.abort(); } catch { /* 무시 */ } return; } const v = inp.value.trim(); if (!v) return; inp.value = ''; grow(); void ask(v); };
inp.oninput = grow; form.onclick = (e) => { if (e.target === form) inp.focus({ preventScroll: true }); };      // 보이는 칸은 디자인의 42, 누르는 칸은 둥근 판 전체
inp.addEventListener('compositionstart', () => { composing = true; }); inp.addEventListener('compositionend', () => { composing = false; });
inp.addEventListener('keydown', (e) => {
  e.stopPropagation(); if (e.isComposing || composing || e.keyCode === 229) return;      // 한글을 조합하는 중에는 보내지도 닫지도 않는다
  if (e.key === 'Escape') { e.preventDefault(); closeAsk(); } else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!busy) form.requestSubmit(); }
});
// ---------- 나가기 · 회원 바뀜 ----------
// 한 탭에서만 심는다. 다른 탭에 나가기 알림은 store.js 가 한곳에서 보낸다.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !on || e.target === inp || e.isComposing || e.keyCode === 229 || document.querySelector('dialog[open]')) return;
  if (!narrow() && !box.contains(e.target) && e.target !== document.body) return;      // 넓은 화면에서는 뒤 화면의 Esc 를 빼앗지 않는다
  e.preventDefault(); e.stopImmediatePropagation(); closeAsk();
}, true);
addEventListener('resize', () => { if (on && narrow() !== !(box.classList.contains('ak-small') || root.dataset.limoSide)) seat(); });
// 좁은 화면에서 휴대폰 자판이 올라오면 보이는 높이에 맞춰 입력 칸이 화면 안에 남게 한다.
function fitView() {
  const vv = window.visualViewport;
  const vh = (vv && vv.height) || window.innerHeight || 0;
  const kb = Math.max(0, (window.innerHeight || 0) - vh - ((vv && vv.offsetTop) || 0));
  box.style.setProperty('--ak-vh', vh + 'px');
  box.style.setProperty('--ak-kb', kb + 'px');
}
window.addEventListener('resize', fitView);
if (window.visualViewport) { window.visualViewport.addEventListener('resize', fitView); window.visualViewport.addEventListener('scroll', fitView); }
fitView();


try { sessionStorage.removeItem('ask51.chat.v1'); } catch { /* 예전에 이 탭에 두던 대화 */ }
globalThis.openAsk = () => openAsk('big');
globalThis.Ask51 = { open: openAsk, close: closeAsk, resize, send: (q) => ask(q), front: home, confirm: confirmWho, away: () => gone(), rearm: () => { stale = false }, owner: checkOwner, box, holds: (n) => log.contains(n) || api.holds(n), gather: async (start) => { await loadHub(); hub?.gather(start); },
  // 찾은 것에서 골라 주기(찾기 화면) · 이거 뭐야와 누구야(영상 옆 단추). 한국어 화면에만 있다
  dig: (...x) => void withHub((m) => m.dig(...x)), about: (o) => void withHub((m) => m.about(o)), get on() { return on; }, get size() { return small ? 'small' : 'big'; }, get stale() { return stale; }, get engine() { return engine === true; } };
new MutationObserver(() => { if (on && !now?.turns.length && !view) draw(); }).observe(root, { attributes: true, attributeFilter: ['data-brand'] });
// 가입하고 돌아온 때: 적던 말은 적는 칸에, 고르던 것은 그대로 다시 보인다. 한 번만, 저절로 보내거나 저장하지 않는다.
try {
  const said = sessionStorage.getItem('lt5.askSaid') || '', plan = sessionStorage.getItem('lt5.hubPlan');
  if (said || plan) void Store.ready().then(async () => { if (!Store.nick) return; sessionStorage.removeItem('lt5.askSaid'); openAsk('big'); if (said) { inp.value = said; grow(); } await loadHub(); hub?.resume(); });
} catch { /* 무시 */ }
