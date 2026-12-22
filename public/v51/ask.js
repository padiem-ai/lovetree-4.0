// #3063 묶음 ㅁ: 러브트리 5.1 AI에게 묻기 창.
// 4.1 도우미 엔진(/api/ai-assist)에 그대로 잇는다 — 상태 읽기(GET /api/ai-assist/status)와 대화(POST /api/ai-assist/ask, 흘러 나오는 답).
// 답은 글자로만 그린다(HTML 로 넣지 않는다). 링크는 http(s) 주소만 새 창으로 열고 rel=noopener noreferrer 를 붙인다.
// 대화 본문은 서버에 저장하지 않는다. 이 탭의 sessionStorage 에만 남아, 닫았다 열어도 이번 대화가 남는다.
import { streamAiAssist, fetchAiAssistStatus } from '/v41/ai-assist.mjs';
import { esc } from '/v5/limone/views/kit.js';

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
  + '<div class="akLog" id="askLog" role="log" aria-live="polite"></div>'
  + '<form class="akForm" id="askForm"><textarea id="askInput" rows="1" maxlength="500" autocomplete="off" placeholder="' + esc(T('ak_ph')) + '" aria-label="' + esc(T('ak_ph')) + '"></textarea>'
  + '<button type="submit" id="askSend" aria-label="' + esc(T('send')) + '">' + ic('up') + '</button>'
  + '<button type="button" class="akStop" id="askStop" aria-label="' + esc(T('ak_stop')) + '" title="' + esc(T('ak_stop')) + '" hidden>' + ic('stop') + '</button></form>'
  + '<p class="akNote" id="askNote" role="status"></p>';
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

let on = false, busy = false, ctrl = null, opener = null, engine = null, checkedAt = 0, composing = false;
let turns = [];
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

// ---------- 대화 기억: 이 탭에만. 닫았다 열어도 이번 대화가 남는다 ----------
function restore() {
  turns = [];
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    if (saved && Array.isArray(saved.turns)) {
      turns = saved.turns.filter((t) => t && (t.role === 'user' || t.role === 'assistant') && typeof t.text === 'string' && t.state !== 'stream').slice(-40);
    }
  } catch { turns = []; }
}
function save() {
  try {
    const keep = turns.filter((t) => t.role === 'user' || t.state !== 'stream').slice(-40)
      .map((t) => ({ role: t.role, text: String(t.text || '').slice(0, 4000), state: t.state || 'ok', code: t.code || '', q: t.q || '' }));
    sessionStorage.setItem(KEY, JSON.stringify({ turns: keep }));
  } catch { /* 저장소가 막혀도 이번 화면의 대화는 그대로다 */ }
}

const noteText = () => (engine === false ? T('ak_off') : T('ak_note'));
const syncButtons = () => { sendBtn.disabled = busy; stopBtn.hidden = !busy; inp.readOnly = false; };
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
function scene(kind) {
  const t = (typeof TreePage === 'object' && TreePage && !$('treePage').hidden) ? TreePage.tree : null;
  const m = t ? TreePage.now : null;
  const line = [];
  if (t) line.push('지금 보는 트리: ' + String(t.name || '').slice(0, 64) + ' (순간 ' + ((t.moments && t.moments.length) || 0) + '개)');
  if (m && (m.note || '')) line.push('지금 순간: ' + String(m.note || m.videoTitle || '').slice(0, 160));
  if (kind === 'name' && t) line.push('지금 트리 이름: ' + String(t.name || '').slice(0, 64));
  return { type: 'screen', id: (location.pathname.replace(/^\/(?:v5|v51)/, '') || '/').slice(0, 32), title: String((t && t.name) || T('ak_title')).slice(0, 200), text: line.join('\n').slice(0, 2000) };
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
    const p = document.createElement('p'); p.textContent = msgOf(t.code); p.setAttribute('role', 'alert'); e.append(p);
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

function renderLog() {
  nodes = new Map();
  if (!turns.length) {
    const hi = document.createElement('div'); hi.className = 'akHi';
    const b = document.createElement('b'); b.textContent = T('ak_hi');
    const p = document.createElement('p'); p.textContent = engine === false ? T('ak_off') : T('ak_hiOn');
    hi.append(b, p);
    if (myTree()) {
      const chips = document.createElement('div'); chips.className = 'akChips';
      const chip = document.createElement('button'); chip.type = 'button'; chip.className = 'akChip'; chip.dataset.chip = 'name'; chip.textContent = T('ak_name');
      chip.onclick = () => send(T('ak_nameAsk'), 'name');
      chips.append(chip); hi.append(chips);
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
  const st = await fetchAiAssistStatus();
  engine = st.enabled === true; checkedAt = Date.now();
  note.textContent = noteText();
  return engine;
}

function pushError(q, code, kind = '') {
  turns.push({ role: 'assistant', state: 'error', code, text: '', q, kind });
  save(); renderLog(); low();
}
function keepText(q) { inp.value = q; grow(); }

// 다시 묻기 · 연달아 눌러도 한 번만 보낸다
function retry(t) {
  if (busy) return;
  const at = turns.indexOf(t);
  if (at >= 0) turns.splice(at, 1);
  renderLog();
  send(t.q || inp.value, t.kind || '');
}

async function send(raw, kind = '') {
  const q = String(raw || '').trim();
  if (busy || !q) return;
  if (!Store.nick) { keepText(q); LT.login(); return; }
  busy = true; syncButtons();
  if (engine !== true) {
    const ok = await checkStatus(true);
    if (!ok) { busy = false; syncButtons(); keepText(q); LT.toast(T('ak_off')); pushError(q, 'off'); return; }
  }
  const hist = history();
  inp.value = ''; grow();
  turns.push({ role: 'user', text: q });
  const at = turns.push({ role: 'assistant', state: 'stream', text: '', q, kind }) - 1;
  renderLog(); syncButtons();
  note.textContent = T('ak_wait');
  const c = ctrl = new AbortController();
  const slowTimer = setTimeout(() => { if (ctrl === c && turns[at] && turns[at].state === 'stream' && !turns[at].text) note.textContent = T('ak_slowWait'); }, 8000);
  let out = null;
  try {
    out = await streamAiAssist({
      payload: { question: q.slice(0, 500), history: hist, locale: (globalThis.Lang && Lang.now) || 'ko', item: scene(kind) },
      signal: c.signal,
      ask: true,
      onText: (frag) => {
        const t = turns[at];
        if (!t || t.state !== 'stream') return;
        t.text = (t.text + String(frag || '')).slice(0, 8000);
        note.textContent = noteText();
        paintStream(at);
      }
    });
  } catch { out = { status: 'unavailable', text: '' }; }
  clearTimeout(slowTimer);
  if (ctrl === c) { busy = false; ctrl = null; }
  syncButtons();
  note.textContent = noteText();
  const t = turns[at];
  if (!t) return;
  const st = out && out.status ? out.status : 'unavailable';
  const text = String((out && out.text) || t.text || '').trim();
  if (st === 'ok' || st === 'partial') {
    t.state = 'ok'; t.text = text || t.text;
    if (kind === 'name') offerName(t);
    save(); renderLog(); low();
    return;
  }
  if (st === 'cancelled') {
    t.state = 'stopped'; t.text = t.text || '';
    save(); renderLog(); low();
    return;
  }
  // 실패: 보낸 말은 지우지 않는다. 입력 칸에 되돌려 두고 까닭만 쉽게 알린다.
  turns.splice(at, 1);
  if (at - 1 >= 0 && turns[at - 1] && turns[at - 1].role === 'user') turns.splice(at - 1, 1);
  keepText(q);
  const code = st === 'login' ? 'login' : st === 'off' ? 'off' : st === 'limited' ? 'limited' : st === 'timeout' ? 'slow' : st === 'badRequest' ? 'bad' : 'cut';
  pushError(q, code, kind);
  if (code === 'login') LT.login();
}

// ---------- 이름 붙이기: 제안만 보여 주고 [적용]을 눌렀을 때만 저장한다 ----------
function candidateName(text) {
  const line = String(text || '').split('\n').map((s) => s.replace(/\*\*/g, '').replace(/^[\s"'“‘`\[(<]+|[\s"'”’`\]>).,!?~。]+$/g, '').replace(/^\d+[.)]\s*/, '').trim()).find(Boolean) || '';
  return line.slice(0, 64);
}
function offerName(t) {
  const tree = myTree();
  if (!tree) return;
  const name = candidateName(t.text);
  if (!name || name === tree.name) return;
  t.offer = { name, old: tree.name, treeKey: tree.key, busy: false, done: false };
  t.kind = 'name';
}
async function applyName(o) {
  if (!o || o.busy || o.done) return;
  o.busy = true; renderLog();
  try {
    await account.rename(o.treeKey, o.name);
    await Store.load().catch(() => {});
    try { if (typeof TreePage === 'object' && TreePage && TreePage.refresh) await TreePage.refresh(); } catch { /* 화면 갱신 실패는 저장과 상관없다 */ }
    o.busy = false; o.done = true;
    renderLog();
    LT.toast(T('ak_nameDone'), [T('undo'), () => undoName(o)]);
  } catch {
    o.busy = false; renderLog(); LT.toast(T('ak_nameFail'));
  }
}
async function undoName(o) {
  if (!o || o.busy) return;
  o.busy = true; renderLog();
  try {
    await account.rename(o.treeKey, o.old);
    await Store.load().catch(() => {});
    try { if (typeof TreePage === 'object' && TreePage && TreePage.refresh) await TreePage.refresh(); } catch { /* 무시 */ }
    o.busy = false; o.done = false;
    renderLog();
    LT.toast(T('ak_nameBack'));
  } catch {
    o.busy = false; renderLog(); LT.toast(T('pleaseTryAgain'));
  }
}

// ---------- 여닫기 ----------
const press = () => { try { if (on) document.documentElement.dataset.ask = '1'; else delete document.documentElement.dataset.ask; } catch { /* 무시 */ } };
function openAsk() {
  if (on) return;
  if (!Store.nick) { LT.login(); return; }   // 손님은 로그인 창
  opener = document.activeElement;
  on = true; box.hidden = false; press();
  restore(); renderLog(); note.textContent = noteText(); syncButtons();
  if (innerWidth > 760) setTimeout(() => { if (on) inp.focus({ preventScroll: true }); }, 0);
  void checkStatus(true).then(() => { if (on && !turns.length) renderLog(); note.textContent = noteText(); });
}
function closeAsk() {
  if (!on) return;
  on = false; box.hidden = true; press();
  if (opener && opener.isConnected && typeof opener.focus === 'function') { try { opener.focus({ preventScroll: true }); } catch { /* 무시 */ } }
  opener = null;
}
const toggleAsk = () => (on ? closeAsk() : openAsk());

form.onsubmit = (e) => { e.preventDefault(); if (busy) return; send(inp.value); };
inp.oninput = grow;
inp.addEventListener('compositionstart', () => { composing = true; });
inp.addEventListener('compositionend', () => { composing = false; });
inp.addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.key === 'Escape') { e.preventDefault(); closeAsk(); return; }
  // 한글을 조합하는 중의 Enter 로는 보내지 않는다.
  if (e.key === 'Enter' && !e.shiftKey) {
    if (e.isComposing || composing || e.keyCode === 229) return;
    e.preventDefault();
    if (busy) return;
    form.requestSubmit();
  }
});
newBtn.onclick = () => { if (busy) return; turns = []; save(); renderLog(); grow(); if (innerWidth > 760) inp.focus({ preventScroll: true }); };
closeBtn.onclick = closeAsk;
stopBtn.onclick = () => { if (ctrl) { try { ctrl.abort(); } catch { /* 무시 */ } } };
document.addEventListener('keydown', (e) => {
  if (!on && !box.hidden) return;
  if (e.key !== 'Escape') return;
  const t = e.target;
  if (t && t.closest && t.closest('#askBox')) return;   // 입력 칸 안 Escape 는 위에서 닫는다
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

// 여는 함수 하나 — 나중에 머리줄·내 메뉴에서 이 이름을 부른다.
function openAskFromMenu() { openAsk(); }
globalThis.openAsk = openAskFromMenu;
globalThis.Ask51 = { open: openAsk, close: closeAsk, toggle: toggleAsk, send, get on() { return on; } };
