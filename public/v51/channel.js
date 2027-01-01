// #3213 내 채널. 순간을 열 때 이 파일을 받는다. 첫 화면 목록에는 넣지 않는다.
import { CHANNEL_PACE } from './channel-pace.js';
import { isChan, channelSearch } from './channel-url.js';
export { isChan };
const PAGE = 24;
const empty = () => ({ chans: [], videos: [], alert: false, fresh: 0, added: '' });
const { el, button } = LT;
let box = null, P = null, input = null, go = null, data = null, pick = '', adding = false, busy = false, saving = false, pendingSearch = null;
let turn = 0, seq = 0, yt = null, now = null, drawn = 0, chipB = null, asked = 0, owner = '';
let cards = new Map(), gen = 0, railSeq = 0, old = null, api = null, guard = 0;
const known = new Map(), titles = new Map();
const shown = () => !!box && !box.hidden;
const page = () => document.getElementById('moments');
const css = () => new Promise((ok) => {
  const had = document.getElementById('channelCss');
  if (had?.sheet) { ok(); return; }
  const link = had || document.createElement('link');
  if (!had) {
    link.id = 'channelCss'; link.rel = 'stylesheet'; link.href = '/v51/channel.css';
    document.head.append(link);
  }
  if (link.sheet) { ok(); return; }
  link.addEventListener('load', () => ok(), { once: true });
  link.addEventListener('error', () => ok(), { once: true });
});
const dot = () => { if (chipB) chipB.classList.toggle('fvDot', !!(data?.fresh) && !shown()); };
const why = (e) => {
  const s = String(e?.status || e?.message || '');
  if (s === '404') return T('ch_badUrl');
  if (s === '413') return T('ch_cap');
  if (s === '429') return T('ch_slow');
  if (s === '503') return T('ch_ytDown');
  return T('pleaseTryAgain');
};
let askN = 0;
async function ask(body = {}) {
  const mine = ++askN;
  const d = await account.channels(body);
  if (mine !== askN) return null;
  data = d; owner = Store.nick || ''; asked = Date.now(); dot();
  if (d.reading && !body.again) watchRead(sign(d), 0);
  return d;
}
const sign = (d) => (d?.videos?.[0]?.id || '') + '/' + (d?.videos?.length || 0);
function watchRead(prev, step) {
  if (step >= CHANNEL_PACE.length) return;
  const mark = askN;
  setTimeout(async () => {
    if (mark !== askN || !box?.isConnected || box.hidden) return;
    try {
      const next = await ask({ again: 1 });
      if (!next || !box?.isConnected || box.hidden || now || adding) return;
      const sig = sign(next);
      if (sig !== prev) draw();
      if (next.reading) watchRead(sig, step + 1);
    } catch { /* 다음 열기 */ }
  }, CHANNEL_PACE[step]);
}
const chanOf = (v) => data?.chans.find((c) => c.id === v.chan);
const kept = (v) => Store.trees.some((t) => t.moments.some((m) => m.id === v.id && !m.out));
const saw = () => readJson('fvSaw', []), seenIt = (id) => saw().includes(id);
const mark9 = (id) => storeLocal('fvSaw', JSON.stringify([id, ...saw().filter((x) => x !== id)].slice(0, 600)));
const onlyNew = () => readLocal('fvOnly') === '1';
const isNew = (v) => { const c = chanOf(v); return !!c?.at && !!v.up && v.found > c.at + 2000 && v.up > c.at - 36e5 && Date.now() - v.up < 14 * 864e5 && !seenIt(v.id); };
const lost = (v) => known.get(v.id) === 'lost';
const shut = (v) => known.get(v.id) === 'shut';
async function look(ids) {
  const left = ids.filter((id) => !known.has(id));
  let k = 0, hit = false;
  await Promise.all(Array.from({ length: Math.min(6, left.length) }, async () => {
    while (k < left.length) {
      const id = left[k++];
      try {
        const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id), { credentials: 'omit', signal: AbortSignal.timeout(6000) });
        if (r.ok) { known.set(id, 'ok'); const j = await r.json().catch(() => null); if (j?.title) titles.set(id, String(j.title)); }
        else if (r.status === 403 || r.status === 404) { known.set(id, 'lost'); hit = true; }
        else if (r.status === 401) { known.set(id, 'shut'); hit = true; }
      } catch { /* 이번 화면에서만 */ }
    }
  }));
  return hit;
}
const tube = (v) => window.open('https://www.youtube.com/watch?v=' + v.id, '_blank', 'noopener');
const ytApi = () => api ||= new Promise((ok) => {
  if (window.YT?.Player) return ok();
  const was = window.onYouTubeIframeAPIReady;
  window.onYouTubeIframeAPIReady = () => { was?.(); ok(); };
  if (!document.querySelector('script[src*="iframe_api"]')) {
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.append(s);
  }
  const t = setInterval(() => { if (window.YT?.Player) { clearInterval(t); ok(); } }, 200);
});
function stop() {
  ++turn; now = null; clearInterval(guard);
  if (yt) { try { yt.destroy(); } catch { /* 이미 닫힘 */ } yt = null; }
  P?.stage.replaceChildren();
}
function paintKeep(b, v) {
  const done = kept(v);
  b.textContent = done ? T('ch_savedBtn') : T('ch_save');
  b.classList.toggle('fvDone', done); b.disabled = done;
  b.ariaLabel = v.title + (done ? ' ' + T('ch_savedBtn') : ' ' + T('ch_save'));
}
function keepBtn(v) {
  if (shut(v)) return button('fvKeep fvOut', T('ch_watchYt'), () => tube(v));
  const b = button('fvKeep', '', () => save(v)); b.dataset.v = v.id; paintKeep(b, v); return b;
}
async function save(v) {
  if (!Store.nick) { LT.login(T('ch_loginSave')); return; }
  if (saving || kept(v)) return;
  saving = true;
  try {
    const name = (chanOf(v)?.title || T('ch_defaultName')).slice(0, 40);
    const tree = Store.trees.find((t) => t.kind === 'basic' && !t.play && !t.copied && t.name === name && t.moments.length < 1000);
    const m = { momentKey: newKey(), id: v.id, vertical: !!v.vertical, videoTitle: v.title, start: 0, hit: 0, end: 0, whole: true, note: '', memo: '', at: Date.now() };
    const got = tree ? await account.add(tree.key, [m]) : await account.save({ name, kind: 'basic', skin: 'auto', moments: [m] });
    await Store.load();
    box.querySelectorAll('.fvKeep').forEach((b) => { if (b.dataset.v === v.id) paintKeep(b, v); });
    LT.toast(T('ch_kept', { x: name }), [T('ch_viewTree'), () => LT.go('/tree?t=' + (got?.key || tree.key), { at: m.momentKey })]);
  } catch { LT.toast(T('pleaseTryAgain')); }
  finally { saving = false; }
}
function dodge() {
  const frame = P?.stage.querySelector('.fvFrame'), ball = document.querySelector('#limo > button');
  if (!frame || !ball || !ball.getClientRects().length) return;
  const a = frame.getBoundingClientRect(), b = ball.getBoundingClientRect();
  if (b.right <= a.left || b.left >= a.right || b.bottom <= a.top || b.top >= a.bottom) return;
  const y = Math.min(innerHeight - b.height - 74, a.bottom + 12);
  if (y >= a.bottom) ball.style.top = y + 'px';
}
function play(v) {
  if (shut(v)) { tube(v); return; }
  LT.quiet(); stop();
  try { old?.yt?.pauseVideo?.(); } catch { /* 이어 보기 */ }
  now = v; mark9(v.id);
  const card = cards.get(v.id);
  if (card && !card.classList.contains('fvSeen')) { card.classList.add('fvSeen'); card.querySelector('small')?.append(el('span', 'fvDid', T('ch_saw'))); }
  const mark = turn;
  const stage = el('section', 'fvStage' + (v.vertical ? ' fvTall' : '')), frame = el('div', 'fvFrame'), spot = el('div'), info = el('div', 'fvInfo'), txt = el('div');
  frame.append(spot);
  txt.append(el('strong', '', v.title), el('small', '', LT.list(chanOf(v)?.title || '', v.up ? LT.ago(v.up) : '')));
  info.append(txt, keepBtn(v), button('fvShut', T('close'), stop));
  stage.append(frame, info); P.stage.replaceChildren(stage);
  const host = page();
  if (host) {
    const bar = host.querySelector('.mmBar');
    const gap = (bar ? bar.getBoundingClientRect().height : 0) + 12;
    host.scrollTo({ top: Math.max(0, stage.getBoundingClientRect().top - host.getBoundingClientRect().top + host.scrollTop - gap) });
  }
  setTimeout(dodge, 80); setTimeout(dodge, 700);
  guard = setInterval(() => { try { if (mark === turn && makePlayer.last?.playing()) stop(); } catch { /* 다른 재생기 */ } }, 700);
  ytApi().then(() => {
    if (mark !== turn) return;
    yt = new YT.Player(spot, {
      host: 'https://www.youtube-nocookie.com', width: '100%', height: '100%', videoId: v.id,
      playerVars: { origin: location.origin, playsinline: 1, rel: 0, autoplay: 1 },
      events: { onError: (e) => bad(v, e.data) }
    });
  });
}
function bad(v, code) {
  if (now !== v) return;
  if (code === 100) { known.set(v.id, 'lost'); stop(); draw(); LT.toast(T('ch_lost')); }
  else if (code === 101 || code === 150) { known.set(v.id, 'shut'); stop(); fresh(v); LT.toast(T('ch_shut'), [T('ch_watchYt'), () => tube(v)]); }
}
function fresh(v) {
  const c = cards.get(v.id); if (!c) return;
  if (lost(v)) { c.remove(); cards.delete(v.id); }
  else c.replaceWith(card(v));
}
function card(v) {
  const c = el('article', 'fvCard'), pic = el('div', 'fvPic'), img = LT.pic(el('img'), { id: v.id }), meta = el('div', 'fvMeta'), s = el('small');
  pic.tabIndex = 0; pic.setAttribute('role', 'button');
  pic.onclick = () => play(v);
  pic.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); play(v); } };
  img.alt = ''; img.loading = 'lazy'; pic.append(img);
  pic.ariaLabel = v.title + (shut(v) ? ' ' + T('ch_watchYt') : ' ' + T('ch_play'));
  cards.set(v.id, c);
  if (isNew(v)) s.append(el('b', 'fvTag', T('ch_newTag')));
  s.append(LT.list(chanOf(v)?.title || '', v.up ? LT.ago(v.up) : ''));
  if (seenIt(v.id)) { c.classList.add('fvSeen'); s.append(el('span', 'fvDid', T('ch_saw'))); }
  meta.append(s, keepBtn(v));
  c.append(pic, el('strong', '', v.title), meta);
  return c;
}
const oneChan = () => { const d = data || empty(); return d.chans.find((c) => c.id === pick) || (d.chans.length === 1 ? d.chans[0] : null); };
function shutOld() {
  if (!old) return;
  clearInterval(old.t);
  try { old.yt?.destroy(); } catch { /* 이미 닫힘 */ }
  old = null; P?.old.replaceChildren();
}
async function past(c) {
  shutOld();
  const me = old = { id: c.id, yt: null, t: 0 };
  const frame = el('div', 'fvFrame'), spot = el('div'), say = el('small', '', T('ch_pastOpening')), info = el('div', 'fvInfo'), txt = el('div'), stage = el('section', 'fvStage'), grid = el('div', 'fvGrid'), foot = el('div', 'fvMore');
  txt.append(el('strong', '', T('ch_pastTitle', { x: c.title })), say);
  info.append(txt); frame.append(spot); stage.append(frame, info);
  P.more.replaceChildren(); P.old.replaceChildren(stage, grid, foot);
  stage.scrollIntoView({ block: 'center' });
  await ytApi(); if (old !== me) return;
  me.yt = new YT.Player(spot, {
    host: 'https://www.youtube-nocookie.com', width: '100%', height: '100%',
    playerVars: { origin: location.origin, playsinline: 1, rel: 0, listType: 'playlist', list: 'UU' + c.id.slice(2) },
    events: { onStateChange: (e) => { if (e.data === 1 && now) stop(); } }
  });
  let ids = null;
  for (let i = 0; i < 30 && old === me; i++) {
    await new Promise((r) => setTimeout(r, 500));
    try { ids = me.yt.getPlaylist?.(); } catch { /* 아직 */ }
    if (ids?.length) break;
  }
  if (old !== me) return;
  if (!ids?.length) {
    say.textContent = T('ch_pastFail');
    foot.append(button('line', T('ch_watchYt'), () => window.open('https://www.youtube.com/channel/' + c.id + '/videos', '_blank', 'noopener')));
    return;
  }
  const had = new Set(data.videos.filter((v) => v.chan === c.id).map((v) => v.id));
  const list = ids.filter((id) => !had.has(id)).slice(0, 200).map((id) => ({ id, title: '', up: 0, chan: c.id, vertical: false }));
  let n = 0;
  say.textContent = T('ch_pastReady', { n: ids.length });
  const more = async () => {
    foot.replaceChildren();
    const part = list.slice(n, n + PAGE); n += part.length;
    await look(part.map((v) => v.id).filter((id) => !titles.has(id)));
    if (old !== me) return;
    part.forEach((v) => { v.title = titles.get(v.id) || T('ch_pastVideo', { x: c.title }); });
    grid.append(...part.filter((v) => !lost(v)).map(card));
    if (n < list.length) foot.replaceChildren(button('line', T('ch_more'), more));
  };
  more();
}
const cutQuery = (q) => { const a = [...String(q || '')]; return a.length > 20 ? a.slice(0, 20).join('') + '…' : a.join(''); };
const searchLine = (q) => Lang.now === 'ko' ? `'${cutQuery(q)}'로 찾은 영상만 담으려면 유튜브 재생목록에 모은 뒤 가져와 주세요` : T('ch_askDoing');
const wholeWord = () => Lang.now === 'ko' ? '채널 통째로 따라가기' : T('ch_whole');
const openImport = () => { void import('/v51/playlist-import.js').then((m) => m.PlaylistImport.ask()).catch(() => {}); };
export function open(url, whole = false) {
  if (!url && !Store.nick) { LT.login(T('ch_loginFollow')); return; }
  css();
  if (typeof Composer === 'object' && Composer.on) Composer.shut();
  LT.go('/moments');
  if (typeof Moments === 'object' && Moments.pick) Moments.pick('channel');
  if (url) setTimeout(() => follow(url, whole), 60);
  else {
    let left = 100;      // [순간]은 처음 열 때 화면 파일과 목록을 받는다. [내 채널] 칸이 다 열린 뒤에 주소 칸을 연다
    const aim = () => { if (shown() && data) { adding = true; draw(); input.focus(); } else if (left--) setTimeout(aim, 80); };
    setTimeout(aim, 60);
  }
}
async function follow(text, whole = false) {
  text = String(text || '').trim();
  if (!box) make();
  if (!text || busy) return;
  if (!Store.nick) { LT.login(T('ch_loginFollow')); return; }
  if (!whole) { const info = channelSearch(text); if (info) { pendingSearch = info; draw(); return; } }
  pendingSearch = null; busy = true; go.disabled = true; go.textContent = T('ch_finding');
  try {
    await ask({ url: text });
    input.value = ''; adding = false; pick = ''; draw();
    LT.toast(T('ch_followed', { x: data.chans.find((c) => c.id === data.added)?.title || T('ch_defaultName') }));
  } catch (e) { LT.toast(why(e)); }
  finally { busy = false; go.disabled = false; go.textContent = T('ch_follow'); go.hidden = !input.value.trim(); }
}
async function unfollow(c) {
  if (busy) return;
  busy = true;
  try {
    await ask({ off: c.id }); pick = '';
    if (now && now.chan === c.id) stop();
    draw();
    LT.toast(T('ch_stopped', { x: c.title }), [T('ch_undo'), () => follow(c.id)]);
  } catch { LT.toast(T('pleaseTryAgain')); }
  finally { busy = false; }
}
function make() {
  css();
  box = el('section', ''); box.id = 'fvBox'; box.hidden = true;
  P = {
    add: el('form', 'fvAdd'), search: el('div'), tip: el('p', 'fvTip'), rail: el('nav', 'fvRail'), picked: el('div', 'fvPicked'),
    stage: el('div', 'fvStageHost'), top: el('div', 'fvHead'), news: el('div', 'fvGrid'), again: el('div', 'fvHead'),
    grid: el('div', 'fvGrid'), note: el('p', 'fvNote'), more: el('div', 'fvMore'), old: el('div', 'fvOld')
  };
  input = el('input'); input.type = 'text'; input.inputMode = 'url'; input.autocomplete = 'off'; input.spellcheck = false; input.maxLength = 300;
  input.placeholder = input.ariaLabel = T('ch_ph');
  go = button('', T('ch_follow')); go.type = 'submit'; go.hidden = true;
  input.oninput = () => { go.hidden = !input.value.trim(); if (pendingSearch && input.value.trim() !== pendingSearch.url) { pendingSearch = null; draw(); } };
  input.addEventListener('paste', () => setTimeout(() => { if (/youtu\.?be|^@|^UC[\w-]{22}$/i.test(input.value.trim())) follow(input.value); }, 0));
  P.add.onsubmit = (e) => { e.preventDefault(); follow(input.value); };
  P.search.id = 'fvSearch'; P.search.hidden = true; P.add.append(input, go);
  P.tip.append(T('ch_tipBefore'), el('b', '', T('ch_tipEm')), T('ch_tipAfter'));
  P.rail.setAttribute('aria-label', T('ch_rail'));
  box.append(...Object.values(P));
  document.getElementById('mmGrid')?.before(box);
}
function more(list) {
  const part = list.slice(drawn, drawn + PAGE), mark = gen;
  P.grid.append(...part.map(card)); drawn += part.length;
  look(part.map((v) => v.id)).then((hit) => { if (mark !== gen || !hit) return; part.forEach((v) => { if (lost(v) || shut(v)) fresh(v); }); rail(); });
  const c = oneChan();
  P.more.replaceChildren(...(drawn < list.length ? [button('line', T('ch_more'), () => more(list))] : c && c.ok && !old ? [button('line', T('ch_past'), () => past(c))] : []));
}
function rail() {
  const d = data || empty(), none = !d.chans.length, tops = [], mark = ++railSeq;
  const chans = d.chans.slice().sort((a, b) => (b.n > 0) - (a.n > 0) || b.up - a.up);
  P.rail.hidden = none;
  const plus = button('fvChan fvPlus', '', () => { adding = !adding; draw(); if (adding) input.focus(); });
  const face = el('span', 'fvFace', '＋');
  plus.append(face, el('b', '', T('ch_add')));
  plus.setAttribute('aria-expanded', String(adding));
  P.rail.replaceChildren(...chans.map((c) => {
    const b = button('fvChan' + (c.n ? ' fvHas' : ''), '', () => { pick = pick === c.id ? '' : c.id; draw(); });
    const circle = el('span', 'fvFace');
    const top = d.videos.find((v) => v.chan === c.id && !lost(v))?.id;
    if (top) { circle.style.backgroundImage = 'url(https://i.ytimg.com/vi/' + top + '/mqdefault.jpg)'; tops.push(top); }
    else circle.textContent = [...c.title][0] || '';
    b.append(circle, el('b', '', c.title));
    b.title = c.title; b.setAttribute('aria-pressed', String(pick === c.id));
    if (c.n) b.ariaLabel = T('ch_newN', { x: c.title, n: c.n });
    const slot = el('span', 'fvSlot'), x = button('fvX', '✕', () => unfollow(c));
    x.ariaLabel = c.title + ' ' + T('ch_remove'); x.title = T('ch_remove');
    slot.append(b, x); return slot;
  }), plus);
  look(tops).then((hit) => { if (hit && mark === railSeq) rail(); });
}
function draw() {
  if (!box) return;
  const d = data || empty(), none = !d.chans.length;
  if (pick && !d.chans.some((c) => c.id === pick)) pick = '';
  box.classList.toggle('fvNone', none);
  P.add.hidden = P.tip.hidden = !(none || adding);
  P.search.hidden = !pendingSearch;
  if (pendingSearch) {
    const v = pendingSearch.url, acts = el('div', 'fvMore');
    acts.append(button('line', T('al_list'), () => openImport()), button('line', wholeWord(), () => void follow(v, true)));
    P.search.replaceChildren(el('p', 'fvTip', searchLine(pendingSearch.query)), acts);
  } else P.search.replaceChildren();
  rail();
  const c = d.chans.find((row) => row.id === pick);
  P.picked.hidden = !c;
  P.picked.replaceChildren(...(c ? [el('strong', '', c.title), button('fvOff', T('ch_stop'), () => unfollow(c))] : []));
  const list = d.videos.filter((v) => (!pick || v.chan === pick) && !lost(v));
  if (old && old.id !== oneChan()?.id) shutOld();
  drawn = 0; ++gen; cards = new Map(); P.grid.replaceChildren(); P.more.replaceChildren();
  const news = list.filter(isNew), rest = list.filter((v) => !isNew(v)), only = onlyNew();
  const sw = button('fvOnly', T('ch_onlyNew'), () => { storeLocal('fvOnly', only ? '0' : '1'); draw(); });
  sw.setAttribute('aria-pressed', String(only));
  P.top.hidden = P.news.hidden = none;
  P.top.replaceChildren(el('h3', '', news.length ? T('ch_newCount', { n: news.length }) : T('ch_new')), ...(news.length ? [] : [el('p', '', T('ch_caughtUp'))]), sw);
  P.news.replaceChildren(...news.slice(0, 48).map(card));
  P.again.hidden = none || only || !rest.length;
  P.again.replaceChildren(el('h3', '', T('ch_again')));
  P.grid.hidden = P.more.hidden = only;
  if (!only) more(rest);
  P.note.hidden = none || !!list.length;
  P.note.textContent = c && !c.ok ? T('ch_unreadable') : T('ch_empty');
}
function nudge(button) {
  document.querySelector('#moments .chNudge')?.remove();
  if (!Store.nick || !data || data.chans.length || readLocal('chNudge') === '1' || button?.getAttribute('aria-pressed') === 'true') return;
const chips = document.getElementById('mmChips');
  // 모양은 한 줄 알림 하나로 같다(nudge11.js)
  void import('/v51/nudge11.js').then(async (m) => {
    await m.ready; if (!chips?.isConnected || document.querySelector('#moments .chNudge') || document.getElementById('moments').hidden || !data || data.chans.length || button?.getAttribute('aria-pressed') === 'true') return;
    const row = m.row(T('ch_nudge'), T('ch_nudgeGo'), () => open(), () => storeLocal('chNudge', '1'), T('ch_nudgeStop')); row.classList.add('chNudge'); chips.after(row);
  }, () => {});
}
export async function show(on) {
  css();
  if (!box) make();
  if (!on) { box.hidden = true; stop(); shutOld(); dot(); return; }
  document.querySelector('#moments .chNudge')?.remove();
  if (owner !== (Store.nick || '')) { data = null; pick = ''; adding = false; stop(); shutOld(); }
  const first = box.hidden; box.hidden = false; dot();
  if (first || !data) draw();
  const mark = ++seq;
  try { await ask(Store.nick ? { seen: true } : {}); }
  catch { data ||= empty(); }
  if (mark !== seq || box.hidden || !data) return;
  draw(); data.fresh = 0; dot();
}
export function watch(button) {
  css(); chipB = button; dot();
  if (!button || button.getAttribute('aria-pressed') === 'true') return;
  if (Store.nick && Date.now() - asked > 60000) { asked = Date.now(); ask().then(() => nudge(button)).catch(() => {}); }
  else nudge(button);
}
export async function composer(shut) {
  await css();
  const go = document.getElementById('chanGo'); if (go) go.onclick = () => { shut(); open(); };      // 단추는 담기 창(compose-view.js)이 만든다
  const address = document.getElementById('address');
  if (!address || address.dataset.chan) return;
  address.dataset.chan = '1';
  const err = document.getElementById('videoError'), why = document.getElementById('videoWhy'), orig = document.getElementById('original');
  let composeActs = [], composeShown = false;
  const clearCompose = () => {
    if (!composeShown) return; composeShown = false; composeActs.forEach((b) => b.remove()); composeActs = [];
    if (err) err.hidden = true; if (orig) orig.hidden = false; if (why) why.textContent = '';
  };
  const showCompose = (info) => {
    if (!err || !why) return; clearCompose(); composeShown = true; why.textContent = searchLine(info.query); if (orig) orig.hidden = true; err.hidden = false;
    const list = button('line', T('al_list'), () => { clearCompose(); openImport(); });
    const whole = button('line', wholeWord(), () => { clearCompose(); address.value = ''; shut(); open(info.url, true); });
    composeActs = [list, whole]; err.append(list, whole);
  };
  const take = () => {
    const v = address.value.trim(), info = channelSearch(v);
    if (info) { if (!Store.nick) { LT.login(T('ch_loginFollow')); return; } showCompose(info); return; }
    if (!isChan(v)) return; clearCompose(); address.value = ''; shut(); open(v);
  };
  address.addEventListener('input', clearCompose);
  address.addEventListener('paste', () => setTimeout(take, 0));
  address.addEventListener('keydown', (e) => { if (e.key === 'Enter' && isChan(address.value.trim())) { e.preventDefault(); e.stopPropagation(); take(); } }, true);
}
// 한국어 화면은 디자인 11판의 글과 묻는 말을 따른다
const HELP = '**내 채널**\n좋아하는 유튜브 채널의 영상이 통째로 와요.\n1. [순간] 의 [내 채널] 을 눌러요.\n2. 채널 주소를 붙여요. 여기에 붙여도 돼요.\n새 영상이 올라오면 저절로 들어와요. 그만 보고 싶으면 채널 사진 위의 ✕ 를 눌러요.';
export function fromAsk(q, tools) {
  const search = channelSearch(q);
  if (search) {
    if (!Store.nick) { if (innerWidth < 761) tools.close(); open(q); tools.put(q, T('ch_askDoing')); return true; }
    tools.put(q, searchLine(search.query), [], [
      [T('al_list'), () => { if (innerWidth < 761) tools.close(); openImport(); }],
      [wholeWord(), () => { if (innerWidth < 761) tools.close(); open(search.url, true); }]
    ]);
    return true;
  }
  if (isChan(q)) { if (innerWidth < 761) tools.close(); open(q); tools.put(q, T('ch_askDoing')); return true; }
  const ko = Lang.now === 'ko';
  if (ko ? /채널/.test(q) && /(어떻게|어떡|방법|추가|넣|따라|구독|새 ?영상|가져|옮|통째|저절로|자동|지우|빼|\?$)/.test(q) : /(내 ?채널|채널 주소|my channel|channel url)/i.test(q) && /(어떻게|방법|넣|따라|추가|how|add|follow)/i.test(q)) {
    tools.put(q, ko ? HELP : T('ch_askHelp'), [], [[T('ch_askAct'), () => { if (innerWidth < 761) tools.close(); open(); }]]);
    return true;
  }
  return false;
}
export function stopAll() { stop(); shutOld(); }
globalThis.Channel51 = { stop: stopAll };
