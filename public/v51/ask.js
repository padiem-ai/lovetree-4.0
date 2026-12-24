// #3063 묶음 ㅁ: 러브트리 5.1 AI에게 묻기 창.
// 4.1 도우미 엔진(/api/ai-assist)에 그대로 잇는다 — 상태 읽기(GET /api/ai-assist/status)와 대화(POST /api/ai-assist/ask, 흘러 나오는 답).
// 답은 글자로만 그린다(HTML 로 넣지 않는다). 링크는 http(s) 주소만 새 창으로 열고 rel=noopener noreferrer 를 붙인다.
// 대화 본문은 서버에 저장하지 않는다. 이 탭의 sessionStorage 에만 남아, 닫았다 열어도 이번 대화가 남는다.
// #3094: 대화에는 누구 것인지(서버가 주는 회원 번호) 함께 적고, 지금 회원이 확인되기 전에는 그리지 않는다. 나가거나 회원이 바뀌면 모두 지운다.
// #3094: 보통은 이 창에 쓴 글만 보낸다. 보고 있는 트리는 서버의 화면 문맥 설정이 켜져 있고 회원이 이 창에서 켰을 때만, 공개 사본에 있는 글만 보낸다.
import { streamAiAssist, fetchAiAssistStatus } from '/v41/ai-assist.mjs';
import { esc } from '/v5/limone/views/kit.js';
import { openNote } from '/v41/memo-heads.mjs';

const KEY = 'ask51.chat.v1';
const IC = { up: 'M12 20V4M5 11l7-7 7 7', stop: 'M7 7h10v10H7z', plus: 'M12 5v14M5 12h14', close: 'M5 5l14 14M5 19L19 5' };
const ic = (k) => '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="' + IC[k] + '"/></svg>';

const box = document.createElement('section');
box.id = 'askBox';
box.hidden = true;
box.setAttribute('role', 'dialog');
box.setAttribute('aria-label', T('ak_title'));
box.innerHTML = '<header><b>' + esc(T('ak_title')) + '</b>'
  + '<button type="button" id="askNew" title="' + esc(T('ak_new')) + '" aria-label="' + esc(T('ak_new')) + '">' + ic('plus') + '</button>'
  + '<button type="button" id="askClose" title="' + esc(T('close')) + '" aria-label="' + esc(T('close')) + '">' + ic('close') + '</button></header>'
  + '<div class="akLog" id="askLog" role="log" aria-live="off"></div>'
  + '<button type="button" class="akSee" id="askSee" aria-pressed="false" hidden><span><b>' + esc(T('ak_see')) + '</b><small>' + esc(T('ak_seeSay')) + '</small></span><i class="mnKnob"></i></button>'
  + '<form class="akForm" id="askForm"><textarea id="askInput" rows="1" maxlength="500" autocomplete="off" placeholder="' + esc(T('ak_ph')) + '" aria-label="' + esc(T('ak_ph')) + '"></textarea>'
  + '<button type="submit" id="askSend" aria-label="' + esc(T('send')) + '">' + ic('up') + '</button>'
  + '<button type="button" class="akStop" id="askStop" aria-label="' + esc(T('ak_stop')) + '" title="' + esc(T('ak_stop')) + '" hidden>' + ic('stop') + '</button></form>'
  + '<p class="akNote" id="askNote"></p>';
document.body.append(box);

const head = box.querySelector('header');
const log = box.querySelector('#askLog');
const form = box.querySelector('#askForm');
const inp = box.querySelector('#askInput');
const sendBtn = box.querySelector('#askSend');
const stopBtn = box.querySelector('#askStop');
const note = box.querySelector('#askNote');
const newBtn = box.querySelector('#askNew');
const closeBtn = box.querySelector('#askClose');
const seeBtn = box.querySelector('#askSee');
// 머리줄의 [AI]: 오른쪽 묶음의 맨 앞, 알림 바로 왼쪽(디자인 v6.24 의 AI · 알림 · 밝기 · 사람 차례). 손님에게는 보이지 않는다(calm.css).
const aiGo = document.createElement('button');
aiGo.id = 'aiGo'; aiGo.type = 'button'; aiGo.textContent = 'AI'; aiGo.title = T('ak_title');
aiGo.setAttribute('aria-label', T('ak_title')); aiGo.setAttribute('aria-expanded', 'false'); aiGo.setAttribute('aria-haspopup', 'dialog'); aiGo.setAttribute('aria-controls', 'askBox');
$('bell').before(aiGo);
if (typeof Calm === 'object') Calm.fit();

let on = false, busy = false, ctrl = null, engine = null, checkedAt = 0, composing = false;
let turns = [];
let who = '', gen = 0, stale = false;   // 확인된 회원 · 회원이 바뀔 때마다 커지는 번호 · 화면이 앞사람 것으로 남았는지
let allow = false, see = false;         // 서버의 화면 문맥 설정 · 회원이 이 창에서 켰는지
let ready = null;                       // 이름 붙이기: 보내기 전에 보여 주는 글 {text, tree}
let signed = null;                      // 화면 문맥과 함께 보낸 문답과 서버 확인값(4.1 과 같다)
let nodes = new Map();   // 지금 그린 답 말풍선의 글자 칸(흘러 나오는 동안 그 자리만 다시 쓴다)

const low = () => { log.scrollTop = log.scrollHeight; };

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
// 회원 번호를 읽는다: 글자 = 그 회원, '' = 로그인이 풀림, null = 지금은 알 수 없음(연결 실패).
async function readWho() {
  const ask = () => fetch('/api/subject', { credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json' } });
  try {
    let r = await ask();
    // 접속 열쇠가 끝난 것뿐이면 공용 길이 한 번 새로 받는다. 그래도 401 이면 로그인이 풀린 것이다.
    if (r.status === 401) { await account.handleInfo().catch(() => null); r = await ask(); }
    if (r.status === 401) return '';
    const id = r.ok ? (await r.json())?.subject : null;
    return typeof id === 'string' && id ? id : null;
  } catch { return null; }
}
// 저장한 대화 · 말풍선 · 입력 칸 · 이름 제안을 지우고, 흘러나오던 답을 멈춘다. 늦게 온 답은 gen 이 달라 버려진다.
function wipe() {
  gen++; who = '';
  const c = ctrl; ctrl = null; busy = false;
  try { c?.abort(); } catch { /* 무시 */ }
  turns = []; ready = null; signed = null; see = false; engine = null; allow = false;
  try { sessionStorage.removeItem(KEY); } catch { /* 무시 */ }
  inp.value = ''; grow(); renderLog(); syncButtons(); note.textContent = noteText(); Reach.say('');
  globalThis.Limo51?.wipe();   // 리모네에서 찾은 것도 함께 비운다
}
// 앞사람의 화면이 남아 있으므로 창도 닫는다. 다음에 열 때 화면을 새로 읽는다.
function gone(tell = true) {
  const was = on;
  wipe(); stale = true; closeAsk();
  if (was && tell) LT.toast(T('ak_login'));
}
let asking = null;
function confirmWho() {
  asking ??= (async () => {
    const g = gen, id = await readWho();
    if (g !== gen) return false;
    if (id === null) return false;
    if (!id || (who && id !== who)) { gone(!!id); if (!id && Store.nick) LT.login(); return false; }
    if (!who) { who = id; restore(); if (on) { renderLog(); syncButtons(); } }
    return true;
  })().finally(() => { asking = null; });
  return asking;
}

// ---------- 대화 기억: 이 탭에만. 닫았다 열어도 이번 대화가 남는다 ----------
function restore() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    if (!saved) return;
    if (saved.who !== who || !Array.isArray(saved.turns)) { sessionStorage.removeItem(KEY); return; }
    turns = saved.turns.filter((t) => t && (t.role === 'user' || t.role === 'assistant') && typeof t.text === 'string' && t.state !== 'stream').slice(-40);
    see = saved.see === true;
  } catch { turns = []; }
}
function save() {
  if (!who) return;
  try {
    const keep = turns.filter((t) => t.role === 'user' || t.state !== 'stream').slice(-40)
      .map((t) => ({ role: t.role, text: String(t.text || '').slice(0, 4000), state: t.state || 'ok', code: t.code || '', q: t.q || '' }));
    sessionStorage.setItem(KEY, JSON.stringify({ who, see, turns: keep }));
  } catch { /* 저장소가 막혀도 이번 화면의 대화는 그대로다 */ }
}

const noteText = () => (engine === false ? T('ak_off') : T(allow && see ? 'ak_note' : 'ak_noteOnly'));
const syncButtons = () => { const was = document.activeElement === stopBtn; sendBtn.disabled = busy; stopBtn.hidden = !busy; if (was && !busy) Reach.put(toWrite()); inp.readOnly = false; seeBtn.hidden = !allow; seeBtn.setAttribute('aria-pressed', String(see)); };
const grow = () => { inp.style.height = 'auto'; inp.style.height = Math.min(160, inp.scrollHeight || 44) + 'px'; };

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
// 나만 보는 메모는 질문에 넣지 않는다(디자인과 같음).
const history = () => turns.filter((t) => t.role === 'user' || (t.role === 'assistant' && t.state === 'ok' && t.text))
  .slice(-10).map((t) => ({ role: t.role, content: String(t.text).slice(0, 1000) }));

// ---------- 그리기 ----------
const msgOf = (code) => ({
  login: T('ak_login'), off: T('ak_off'), limited: T('ak_limit'), slow: T('ak_slow'), cut: T('ak_cut'), bad: T('ak_bad')
}[code] || T('ak_fail'));

function bubble(t, i) {
  if (t.role === 'user') {
    const w = document.createElement('div'); w.className = 'akTurn user';
    const p = document.createElement('p'); p.textContent = t.text; w.append(p);
    return w;
  }
  const w = document.createElement('div'); w.className = 'akTurn assistant';
  if (t.state === 'stream') {
    const b = document.createElement('div'); b.className = 'akText';
    if (t.text) write(b, t.text); else { const d = document.createElement('span'); d.className = 'akDots'; d.textContent = '···'; d.setAttribute('aria-label', T('ak_wait')); b.append(d); }
    nodes.set(i, b); w.append(b);
    return w;
  }
  if (t.state === 'error') {
    const e = document.createElement('div'); e.className = 'akErr';
    const p = document.createElement('p'); p.textContent = msgOf(t.code); e.append(p);
    const acts = document.createElement('div'); acts.className = 'akActs';
    const again = document.createElement('button'); again.type = 'button'; again.className = 'akAgain'; again.textContent = T('ak_again');
    again.onclick = () => retry(t);
    acts.append(again); e.append(acts); w.append(e);
    return w;
  }
  const b = document.createElement('div'); b.className = 'akText';
  write(b, t.text || ''); w.append(b);
  if (t.state === 'stopped') {
    const m = document.createElement('p'); m.className = 'akMeta'; m.textContent = T('ak_stopped'); w.append(m);
    const acts = document.createElement('div'); acts.className = 'akActs';
    const again = document.createElement('button'); again.type = 'button'; again.className = 'akAgain'; again.textContent = T('ak_again');
    again.onclick = () => retry(t);
    acts.append(again); w.append(acts);
  }
  if (t.offer && !t.offer.dropped) w.append(offerCard(t.offer));
  return w;
}

// 바꾸는 일은 먼저 보여 주고 [적용]을 눌렀을 때만 저장한다. 되돌리기는 화면 아래 [되돌리기]로.
function offerCard(o) {
  const card = document.createElement('div'); card.className = 'akOffer';
  const p = document.createElement('p'); p.textContent = T('ak_nameHead');
  const b = document.createElement('b'); b.textContent = o.name;
  card.append(p, b);
  if (o.done) {
    const d = document.createElement('p'); d.className = 'akDone'; d.textContent = T('ak_nameDone'); card.append(d);
    return card;
  }
  const acts = document.createElement('div'); acts.className = 'akActs';
  const yes = document.createElement('button'); yes.type = 'button'; yes.className = 'akYes'; yes.textContent = T('ak_apply'); yes.disabled = !!o.busy;
  const no = document.createElement('button'); no.type = 'button'; no.className = 'akNo'; no.textContent = T('cancel'); no.disabled = !!o.busy;
  yes.onclick = () => applyName(o); no.onclick = () => { o.dropped = true; renderLog(); };
  acts.append(yes, no); card.append(acts);
  return card;
}

// 이름 붙이기: 무엇을 보내는지 먼저 보여 주고 [보내기]를 눌러야 나간다.
function readyCard() {
  const card = document.createElement('div'); card.className = 'akOffer akReady';
  const p = document.createElement('p'); p.textContent = T('ak_nameSee');
  const q = document.createElement('blockquote'); q.textContent = ready.text;
  const acts = document.createElement('div'); acts.className = 'akActs';
  const yes = document.createElement('button'); yes.type = 'button'; yes.className = 'akYes'; yes.textContent = T('send');
  const no = document.createElement('button'); no.type = 'button'; no.className = 'akNo'; no.textContent = T('cancel');
  yes.onclick = () => { const r = ready; if (busy || !r) return; ready = null; send(r.text, 'name', r.tree); };
  no.onclick = () => { ready = null; renderLog(); log.querySelector('.akChip')?.focus({ preventScroll: true }); };
  acts.append(yes, no); card.append(p, q, acts);
  return card;
}

// #3063 묶음 3: 다시 그려도 초점은 그 자리에. 대화 칸은 스스로 읽지 않고(aria-live=off), 답 · 까닭은 끝났을 때 Reach.say 로 한 번만 읽는다.
const toWrite = () => (Reach.quiet() ? closeBtn : inp);
const renderLog = () => Reach.hold(log, drawLog, toWrite);
const lastText = () => [...log.querySelectorAll('.akTurn.assistant')].at(-1)?.querySelector('.akText')?.textContent || '';
function drawLog() {
  nodes = new Map();
  if (!turns.length) {
    const hi = document.createElement('div'); hi.className = 'akHi';
    const b = document.createElement('b'); b.textContent = T('ak_hi');
    const p = document.createElement('p'); p.textContent = engine === false ? T('ak_off') : T('ak_hiOn');
    hi.append(b, p);
    if (myTree()) {
      const chips = document.createElement('div'); chips.className = 'akChips';
      const chip = document.createElement('button'); chip.type = 'button'; chip.className = 'akChip'; chip.dataset.chip = 'name'; chip.textContent = T('ak_name');
      chip.onclick = () => { const t = myTree(); if (t) { ready = { text: nameAsk(t), tree: { key: t.key, name: t.name } }; renderLog(); log.querySelector('.akYes').focus({ preventScroll: true }); } };
      chips.append(chip); hi.append(ready ? readyCard() : chips);
    }
    log.replaceChildren(hi);
    return;
  }
  log.replaceChildren(...turns.map((t, i) => bubble(t, i)));
  low();
}

function paintStream(at) {
  if (!on) return;
  const t = turns[at], el = nodes.get(at);
  if (!t || !el) return;
  const stay = log.scrollHeight - log.scrollTop - log.clientHeight < 90;
  write(el, t.text);
  if (stay) low();
}

// ---------- 묻기 ----------
async function checkStatus(force = false) {
  if (!force && engine !== null && Date.now() - checkedAt < 30000) return engine;
  const g = gen, st = await fetchAiAssistStatus();
  if (g !== gen) return false;
  engine = st.enabled === true; allow = st.screenContextEnabled === true; checkedAt = Date.now();
  note.textContent = noteText(); syncButtons();
  return engine;
}

function pushError(q, code, kind = '', tree = null) {
  turns.push({ role: 'assistant', state: 'error', code, text: '', q, kind, tree });
  save(); renderLog(); low(); if (on) Reach.say(msgOf(code));
}
function keepText(q) { inp.value = q; grow(); }

// 다시 묻기 · 연달아 눌러도 한 번만 보낸다
function retry(t) {
  if (busy) return;
  const at = turns.indexOf(t);
  if (at >= 0) turns.splice(at, 1);
  renderLog();
  send(t.q || inp.value, t.kind || '', t.tree || null);
}

async function send(raw, kind = '', tree = null) {
  const q = String(raw || '').trim();
  if (busy || !q) return;
  if (!Store.nick) { keepText(q); LT.login(); return; }
  busy = true; syncButtons();
  // 보내기 직전에 지금 로그인한 회원이 이 대화의 주인인지 다시 본다.
  const g = gen, same = await confirmWho();
  if (g !== gen) return;
  if (!same) { busy = false; syncButtons(); keepText(q); pushError(q, 'cut', kind, tree); return; }
  if (engine !== true) {
    const ok = await checkStatus(true);
    if (g !== gen) return;
    if (!ok) { busy = false; syncButtons(); keepText(q); LT.toast(T('ak_off')); pushError(q, 'off', kind, tree); return; }
  }
  const wire = kind === 'name' ? null : await screenOf();
  if (g !== gen) return;
  // 화면 문맥과 함께 보낼 때는 서버가 확인값을 붙인 문답만 이어 보낸다(화면이 바뀌면 새로 시작한다).
  const stamp = wire ? JSON.stringify(wire) : '', kept = wire && signed && signed.stamp === stamp ? signed : null;
  const hist = wire ? (kept ? kept.history : []) : history();
  inp.value = ''; grow();
  turns.push({ role: 'user', text: q });
  const at = turns.push({ role: 'assistant', state: 'stream', text: '', q, kind, tree }) - 1;
  renderLog(); syncButtons();
  note.textContent = T('ak_wait'); Reach.say(T('ak_wait'));
  const c = ctrl = new AbortController();
  const slowTimer = setTimeout(() => { if (ctrl === c && turns[at] && turns[at].state === 'stream' && !turns[at].text) { note.textContent = T('ak_slowWait'); if (on) Reach.say(T('ak_slowWait')); } }, 8000);
  let out = null;
  try {
    out = await streamAiAssist({
      payload: { question: q.slice(0, 500), history: hist, locale: (globalThis.Lang && Lang.now) || 'ko', ...(wire || {}), ...(kept ? { history_proof: kept.proof } : {}) },
      signal: c.signal,
      ask: true,
      onText: (frag) => {
        if (g !== gen) return;
        const t = turns[at];
        if (!t || t.state !== 'stream') return;
        t.text = (t.text + String(frag || '')).slice(0, 8000);
        note.textContent = noteText();
        paintStream(at);
      }
    });
  } catch { out = { status: 'unavailable', text: '' }; }
  clearTimeout(slowTimer);
  if (g !== gen) return;   // 그사이 나갔거나 회원이 바뀌었다 — 늦게 온 답은 버린다
  if (ctrl === c) { busy = false; ctrl = null; }
  syncButtons();
  note.textContent = noteText();
  const t = turns[at];
  if (!t) return;
  const st = out && out.status ? out.status : 'unavailable';
  const text = String((out && out.text) || t.text || '').trim();
  if (st === 'ok' || st === 'partial') {
    t.state = 'ok'; t.text = text || t.text;
    if (wire) signed = out.historyProof ? { stamp, proof: out.historyProof, history: [...hist, { role: 'user', content: q.slice(0, 500) }, { role: 'assistant', content: String(out.text || '').slice(0, 1000) }].slice(-10) } : null;
    if (kind === 'name') offerName(t);
    save(); renderLog(); low(); if (on) Reach.say(lastText());
    return;
  }
  if (st === 'cancelled') {
    t.state = 'stopped'; t.text = t.text || '';
    save(); renderLog(); low(); if (on) Reach.say(T('ak_stopped'));
    return;
  }
  // 실패: 보낸 말은 지우지 않는다. 입력 칸에 되돌려 두고 까닭만 쉽게 알린다.
  turns.splice(at, 1);
  if (at - 1 >= 0 && turns[at - 1] && turns[at - 1].role === 'user') turns.splice(at - 1, 1);
  if (st === 'login') { await confirmWho(); if (g !== gen) return; }
  if (kind !== 'name') keepText(q);
  const code = st === 'off' ? 'off' : st === 'limited' ? 'limited' : st === 'timeout' ? 'slow' : st === 'badRequest' ? 'bad' : 'cut';
  pushError(q, code, kind, tree);
}

// ---------- 이름 붙이기: 제안만 보여 주고 [적용]을 눌렀을 때만 저장한다 ----------
function candidateName(text) {
  const line = String(text || '').split('\n').map((s) => s.replace(/\*\*/g, '').replace(/^[\s"'“‘`\[(<]+|[\s"'”’`\]>).,!?~。]+$/g, '').replace(/^\d+[.)]\s*/, '').trim()).find(Boolean) || '';
  return line.slice(0, 64);
}
function offerName(t) {
  const tree = t.tree;
  if (!tree) return;
  const name = candidateName(t.text);
  if (!name || name === tree.name) return;
  t.offer = { name, old: tree.name, treeKey: tree.key, busy: false, done: false };
  t.kind = 'name';
}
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
const press = () => { aiGo.setAttribute('aria-expanded', String(on)); try { if (on) document.documentElement.dataset.ask = '1'; else delete document.documentElement.dataset.ask; } catch { /* 무시 */ } globalThis.Limo51?.asked(on); };
function openAsk() {
  if (on) return;
  if (!Store.nick) { LT.login(); return; }   // 손님은 로그인 창
  if (stale) { location.reload(); return; }  // 앞사람의 화면이 남아 있다 — 지금 회원으로 새로 읽는다
  const home = Reach.mark(() => aiGo), narrow = () => innerWidth <= 760;
  on = true; box.hidden = false; press(); ready = null;
  renderLog(); note.textContent = noteText(); syncButtons();
  // #3063 묶음 3: 휴대폰은 화면을 덮는 창이라 초점을 가두고, 넓은 화면은 [AI] 자리의 차례에 끼운다. 휴대폰에서는 자판이 저절로 올라오지 않게 닫기 단추에 둔다.
  Reach.cover(box, home, { first: toWrite(), when: narrow });
  // 늦게 돌아도 사용자가 이미 다른 곳으로 옮긴 초점(창 밖으로 나간 초점)을 도로 잡지 않는다 — 초점이 아예 없을 때만 둔다.
  setTimeout(() => { if (on && (!document.activeElement || document.activeElement === document.body)) Reach.put(toWrite()); }, 0);
  void confirmWho();
  void checkStatus(true).then(() => { if (on && !turns.length) renderLog(); note.textContent = noteText(); });
}
function closeAsk() {
  if (!on) return;
  on = false; box.hidden = true; press();
  Reach.uncover(box);
}
const toggleAsk = () => (on ? closeAsk() : openAsk());

form.onsubmit = (e) => { e.preventDefault(); if (busy) return; send(inp.value); };
inp.oninput = grow;
inp.addEventListener('compositionstart', () => { composing = true; });
inp.addEventListener('compositionend', () => { composing = false; });
inp.addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.key === 'Escape') { if (composing) return; e.preventDefault(); closeAsk(); return; }
  // 한글을 조합하는 중의 Enter 로는 보내지 않는다.
  if (e.key === 'Enter' && !e.shiftKey) {
    if (e.isComposing || composing || e.keyCode === 229) return;
    e.preventDefault();
    if (busy) return;
    form.requestSubmit();
  }
});
newBtn.onclick = () => { if (busy) return; turns = []; ready = null; signed = null; save(); renderLog(); grow(); if (innerWidth > 760) inp.focus({ preventScroll: true }); };
closeBtn.onclick = closeAsk;
aiGo.onclick = toggleAsk;
seeBtn.onclick = () => { see = !see; signed = null; save(); syncButtons(); note.textContent = noteText(); };

// ---------- 나가기 · 회원 바뀜 ----------
// 이 화면에서 나가기: 서버의 답을 기다리지 않고 먼저 지운다. 다른 탭에는 표시 하나로 알린다.
const LEFT = 'lt51.left', leave = Store.leave;
Store.leave = async (...a) => {
  wipe(); closeAsk();
  try { return await leave(...a); } finally { wipe(); try { localStorage.setItem(LEFT, String(Date.now())); } catch { /* 무시 */ } }
};
// 다른 탭(5 · 5.1 · 4.1)에서 나가거나 다른 회원으로 들어왔다.
window.addEventListener('storage', (e) => {
  if (e.storageArea !== localStorage) return;
  const k = e.key || '', out = e.key === null || k === LEFT || ((k === 'lovetree.v41.login-subject' || k.startsWith('lt5.extra.')) && e.oldValue && !e.newValue);
  const other = k === 'lovetree.v41.login-subject' && e.newValue && who && e.newValue !== who;
  if (out || other) gone();
});
const again = () => { if (who && document.visibilityState === 'visible') void confirmWho(); };
document.addEventListener('visibilitychange', again);
window.addEventListener('focus', again);
window.addEventListener('pageshow', (e) => { if (e.persisted) again(); });
stopBtn.onclick = () => { if (ctrl) { try { ctrl.abort(); } catch { /* 무시 */ } } };
document.addEventListener('keydown', (e) => {
  if (!on && !box.hidden) return;
  if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
  const t = e.target;
  if (t === inp) return;   // 입력 칸 안 Escape 는 위에서 닫는다
  if (on) { e.stopPropagation(); e.stopImmediatePropagation(); closeAsk(); }
}, true);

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

// 앞서 남은 대화가 있으면 주인부터 확인한다 — 손님이거나 다른 회원이면 열기 전에 지운다.
try { if (sessionStorage.getItem(KEY)) void Store.ready().then(confirmWho); } catch { /* 무시 */ }

// 여는 함수 하나 — 머리줄의 [AI]와 바깥에서 이 이름을 부른다.
function openAskFromMenu() { openAsk(); }
globalThis.openAsk = openAskFromMenu;
globalThis.Ask51 = { open: openAsk, close: closeAsk, toggle: toggleAsk, send, confirm: confirmWho, get on() { return on; }, get stale() { return stale; } };
