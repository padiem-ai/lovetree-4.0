// 휴대폰의 트리 화면. 확정 디자인 11판의 pocket.js 를 가져와 우리 저장과 서버에 이었다(#3213). 트리를 처음 열 때 받는다(tree.js 가 부른다).
//   트리: 화면 가득. 고르고 · 옮기고 · 키우는 곳. 아래는 순서 줄과 단추 한 줄뿐이다.
//   이야기: 순간을 누르거나 [보기] 를 누르면 트리가 그 순간으로 다가가고 그 자리에서 영상 카드가 핀다. 다 보면 다음 순간으로, 끝나면 트리 전체로 물러난다.
//   크게: 영상만. 가로 영상은 눕혀서 화면을 채우고, 단추는 영상 바깥에만 둔다.   쓰기: 위에 영상, 아래에 속마음과 댓글.
//   눕힌 휴대폰: 왼쪽 영상, 오른쪽은 [트리로] · [댓글] · [속마음].
// 재생기가 앉는 칸(#pkCard)은 하나뿐이고 다른 곳으로 옮겨 심지 않는다. 화면이 바뀌면 그 칸의 자리와 크기만 바꾸므로 보던 영상이 끊기지 않는다.
// 그 칸은 이 화면에서 가장 위에 있고 200 × 200 보다 작아지지 않는다. 창이 그 자리에 걸치면 창이 떠 있는 동안 영상이 쉬고 칸이 비켜 준다(veil).
import { GUIDE_WORDS, SHAPE_WORDS } from './pocket-words.js';
{ const got = await fetch('/v51/pocket51.css'), text = got.ok ? await got.text() : ''; if (!text.trim() || text.trimStart().startsWith('<')) throw new Error('pocket51'); const s = new CSSStyleSheet(); s.replaceSync(text); document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]; }
const { el, button } = LT, { glyphs, tints, mood, feelName, feelWord, word, ETC } = Feel51;
const page = $('treePage'), host = $('treeShape'), panel = $('seeTree'), slim = matchMedia('(max-width:760px)');
// 디자인은 폭 600 부터 눕힌 배치인데, 폭이 760 이하면 세운 배치가 함께 걸려 아래 줄이 재생기를 덮는다(667 × 375). 우리는 눕힌 휴대폰이면 눕힌 배치만 쓴다.
const flat = matchMedia('(orientation:landscape) and (max-height:500px) and (min-width:560px)');
const CINE = new Set(['love', 'bloom', 'vine', 'mind', 'board', 'path', 'cells', 'blossom', 'starry', 'lp', 'wall']), CAST = new Set(['book', 'shelf', 'calendar', 'index', 'statue']);
const DEPTH = { tree: 0, story: 1, film: 2, write: 2 }, MIN = 200;
const svg = (d, more = '') => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.100" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ' + more + '>' + d + '</svg>';
const PIC = {
  like: '<path d="M12 20C5 15 3 11.500 3 8.500A4.500 4.500 0 0 1 12 7a4.500 4.500 0 0 1 9 1.500C21 11.500 19 15 12 20Z"/>', memo: '<path d="M4 20l1-4L16 5l3 3L8 19Z"/><path d="M13.500 7.500l3 3"/>', talk: '<path d="M4 5.500h16v11H11l-4.500 4v-4H4Z"/>',
  mute: '<path d="M4 5.500h16v11H11l-4.500 4v-4H4Z"/><path d="M3 3l18 18"/>', cut: '<path d="M20 4 8.500 15.500"/><path d="M20 20 8.500 8.500"/><circle cx="6" cy="6" r="2.500"/><circle cx="6" cy="18" r="2.500"/>',
  shape: '<path d="M4 4h6v6H4Z"/><circle cx="17" cy="7" r="3"/><path d="M7 14l3.500 6h-7Z"/><path d="M14 17h6"/><path d="M17 14v6"/>', prev: '<path d="M15 5l-7 7 7 7"/>', next: '<path d="M9 5l7 7-7 7"/>',
  sound: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500Z"/><path d="M15.500 9a4 4 0 0 1 0 6"/><path d="M18 6.500a8 8 0 0 1 0 11"/>', quiet: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500Z"/><path d="M16 9.500l5 5"/><path d="M21 9.500l-5 5"/>',
  full: '<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/>', shut: '<path d="M6 6l12 12M18 6 6 18"/>', go: '<circle cx="12" cy="12" r="11" fill="currentColor" stroke="none"/><path d="M9.800 7.800v8.400l6.600-4.200Z" fill="var(--bg)" stroke="none"/>',
  order: '<path d="M7 4v16M3.500 16.500 7 20l3.500-3.500M17 20V4M13.500 7.500 17 4l3.500 3.500"/>', add: '<path d="M12 5v14M5 12h14"/>', flow: '<path d="M4 4.500h11v5H7.500L4 12Z"/><path d="M9 13.500h11V21l-3.500-2.500H9Z"/>', all: '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h10"/>',
  tree: '<path d="M12 21V11"/><path d="M12 16.500l3.500-3"/><path d="M9 17H7.500a4.500 4.500 0 0 1-1.200-8.800 6 6 0 0 1 11.500 0A4.500 4.500 0 0 1 16.500 17H15"/>', more: '<circle cx="5" cy="12" r="1.200" fill="currentColor"/><circle cx="12" cy="12" r="1.200" fill="currentColor"/><circle cx="19" cy="12" r="1.200" fill="currentColor"/>',
  wide: '<path d="M4 9V4h5"/><path d="M20 9V4h-5"/><path d="M4 15v5h5"/><path d="M20 15v5h-5"/>', bin: '<path d="M4.500 7h15M9.500 7V4.500h5V7M6.500 7l.9 12.500h9.200L17.500 7M10.300 11v5M13.700 11v5"/>', smile: '<circle cx="12" cy="12" r="9"/><path d="M8.500 14c1.500 2.500 5.500 2.500 7 0"/><path d="M9 9.500h.01M15 9.500h.01"/>', up: '<path d="M12 19V5M5.500 11.500 12 5l6.500 6.500"/>'
};
// 그림과 작은 이름이 있는 단추. say 는 화면 낭독기가 읽는 긴 이름
const mk = (k, name, say, f, cls = '') => { const b = button(cls, '', f, say || name); b.type = 'button'; b.dataset.k = k; b.title = say || name; const i = el('i'); i.innerHTML = svg(PIC[k] || ''); b.append(i, el('b', '', name)); return b; };
const face0 = (b, k) => { if (b.dataset.pic === k) return; b.dataset.pic = k; b.firstChild.innerHTML = svg(PIC[k], k === 'like' && b.getAttribute('aria-pressed') === 'true' ? 'style="fill:currentColor"' : ''); };
const few = (n) => (!(n >= 1000) ? String(n || '') : new Intl.NumberFormat(document.documentElement.lang || undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n));
const txt = (m) => String(m?.memo || '').trim();
const sameBox = (a, b) => !!a && !!b && ['x', 'y', 'w', 'h', 'r'].every((k) => Math.abs((a[k] || 0) - (b[k] || 0)) < 0.5);

export function setup(a) {
  let mode = '', lie = false, key = '', lines = [], real = 0, demo = '', lit = false, veiled = 0, was = null, step = 0, flying = false, seenAt = -1, seenKind = '', camera = null, touched = false, raf = 0, tab = 'tree', wasOn = null;
  let MemoLook = null, lookJob = null;
  const ensureLook = () => lookJob ??= import('/v51/look12.js').then(async (m) => { await m.ready; MemoLook = m; return m; }, (e) => { lookJob = null; throw e; });
  const tree = () => a.tree, now = () => a.now, kind = () => a.skin(), cine = () => CINE.has(kind()), own = () => !!tree()?.mine && !tree().mix, can = () => own() || !tree()?.key && !tree()?.mix && !tree()?.shelf && !tree()?.workKey;
  const idOf = (t = tree()) => t?.key || t?.given || t?.name || '';
  // 심기 전의 트리와 놀이의 결과는 그 화면에만 있는 단추(심기 · 다시 하기 · 도전)가 있어 전의 배치를 쓴다. 깔끔하게 보기도 디자인처럼 제 배치다.
  const fits = (t) => !!t && (slim.matches || flat.matches) && (!t.play || !!t.key && t.mine) && !t.draft && !(typeof Clean !== 'undefined' && Clean.on());

  // ---------- 재생기 칸 ----------
  const card = el('div', 'pcCard'), shot = button('pcShot', '', () => play(), T('play2')), pic = el('img'), slot = el('div', 'pcSlot'), black = el('div');
  card.id = 'pkCard'; card.hidden = true; pic.alt = ''; shot.append(pic, el('b', '', '▶')); card.append(shot, slot); black.id = 'pkBlack'; black.hidden = true;
  const area = () => panel.getBoundingClientRect(), root = () => host.lime?.box?.isConnected ? host.lime.el : host;
  // 모양 안에서 재생기가 앉을 자리(그림책의 사진 · 서재의 펼친 책 · 달력의 사진 · 정면의 카드)
  function spotOf() {
    const e = host.lime?.el, n = e?.cast?.slot || e?.nook || null; if (n?.isConnected && n.getBoundingClientRect().width > 40) return n;
    for (const q of ['.volume>.right .scPhoto .node', '.volume .node[aria-pressed=true]', '.pbPic', '.obPhone .obPic', '.obPlay', '.obPic', '.ph11 .pad .top .node img', '.pad .top .node', '.pad .node[aria-pressed=true]']) for (const x of root().querySelectorAll(q)) if (x.getBoundingClientRect().width > 100) return x;
    return null;
  }
  const both = (m) => (own() || !!txt(m)) && flowing() && (lines.length > 0 || m.comments > 0 || own());
  // 이야기 카드의 크기. 아래에는 느낌 · 속마음 · 댓글 자리만 남긴다. 낮은 화면(주소줄이 나온 휴대폰)에서는 세로 영상의 카드를 200 까지만 줄여 그 단추들이 아래 줄에 가리지 않게 한다.
  function story() {
    const m = now(), r = area(), W = r.width, H = r.height - bar.offsetHeight - order.offsetHeight, lp = kind() === 'lp' ? 44 : 0, talky = flowing() || own() || !!txt(m); let w, h;
    if (m.vertical) { h = Math.max(356, Math.min(H - 14 - lp - (both(m) ? 168 : talky ? 112 : 58), (W - 24) * 1.7778)); h = Math.max(MIN, Math.min(h, H - 12 - lp - (own() || txt(m) ? 100 : 54))); w = Math.max(MIN, h * 0.5625); }
    else { w = W - 16; h = Math.max(MIN, w * 0.5625); }
    const y = lp + (talky ? 12 : Math.max(12, (H - h - 60) * 0.42)); return { x: r.left + (W - w) / 2, y: r.top + y, w, h, W, H, top: y };
  }
  function box() {
    const m = now(), W = innerWidth, H = innerHeight, up = !!m?.vertical;
    if (mode === 'film') {
      if (lie) { const h = H, w = up ? Math.max(MIN, h * 0.5625) : Math.max(MIN, Math.min(W - 132, h * 1.7778)); return { x: (W - w) / 2, y: 0, w, h }; }
      const top = parseFloat(getComputedStyle(page).getPropertyValue('--safeTop')) || 0, long = Math.min(W * 1.7778, H - 108 - top), short = Math.max(MIN, long * 0.5625);
      return up ? { x: (W - short) / 2, y: top, w: short, h: long } : { x: (W - long) / 2, y: top + (long - short) / 2, w: long, h: short, r: 90 };
    }
    if (lie) { const r = $('seeStage').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }
    if (mode === 'write') { const r = hole.getBoundingClientRect(), w = up ? Math.max(MIN, r.height * 0.5625) : r.width; return { x: r.left + (r.width - w) / 2, y: r.top, w, h: r.height }; }
    if (mode === 'story') return story();
    const n = spotOf(); if (!n) return null;
    const r = n.getBoundingClientRect(), w = Math.max(MIN, r.width), h = Math.max(MIN, r.height); return { x: Math.max(Math.min(4, (W - w) / 2), Math.min(W - w - Math.min(4, (W - w) / 2), r.left + r.width / 2 - w / 2)), y: r.top + r.height / 2 - h / 2, w, h };
  }
  // 칸을 제자리에. 모양 안과 눕힌 화면에서는 그 자리를 따라다닌다
  function place() {
    if (!mode || !now()) { card.hidden = true; return; }
    const b = box(), free = mode === 'tree' && !lie, show = !!b && !veiled && (mode === 'story' || mode === 'write' || mode === 'film' || lie && a.screen.on || free && !cine() && lit && a.screen.on);
    card.hidden = !show && !a.screen.on; card.classList.toggle('off', !show); card.classList.toggle('lit', lit && !veiled && show); card.classList.toggle('bare', free || lie && mode !== 'film'); card.classList.toggle('film', mode === 'film'); card.classList.toggle('pen', mode === 'write');
    if (!b) return; if (!sameBox(b, was)) { was = b; card.style.cssText = 'left:' + b.x.toFixed(1) + 'px;top:' + b.y.toFixed(1) + 'px;width:' + b.w.toFixed(1) + 'px;height:' + b.h.toFixed(1) + 'px;rotate:' + (b.r || 0) + 'deg'; }
    if (mode === 'story') { const o = area(); stand.style.setProperty('--py', b.y - o.top + b.h + 'px'); stand.style.setProperty('--mh', Math.max(56, b.H - b.top - b.h - 62) + 'px'); }
  }
  const run = () => { cancelAnimationFrame(raf); const f = () => { if (!mode || page.hidden) { raf = 0; return; } if (mode === 'tree' || lie || mode === 'write') place();
    // 그림책: 보던 사진 면을 넘겨 글 면으로 가면 소리만 남지 않게 쉰다
    if (mode === 'tree' && !lie && kind() === 'book' && a.screen.on && a.screen.playing() && root().querySelector('.volume[data-face=R]')) a.screen.pause();
    raf = requestAnimationFrame(f); }; raf = requestAnimationFrame(f); };
  // tree.js 가 재생기를 앉히는 자리. when: 모양이 넘어가는 동안 기다렸다가 자리가 멈추면 튼다
  const cast = {
    pocket: true, get slot() { return slot; }, get on() { return lit; }, grown: false, inPlace: true,
    when(f, live = () => true) {
      if (mode !== 'tree' || lie || cine()) { f(); return; }
      const inner = host.lime?.el.cast, wait = () => { let last = null, same = 0, n = 0; const t = () => { if (!live()) return; const b = box(); same = b && sameBox(b, last) ? same + 1 : 0; last = b; if (same >= 2) f(); else if (++n > 40) { go('film'); f(); } else setTimeout(t, 45); }; t(); };
      if (inner?.when) inner.when(wait); else wait();      // 끝내 자리가 없으면 화면 가득 튼다
    },
    lit(v) { lit = v; host.lime?.el.cast?.lit?.(v); place(); }, grow() {}
  };
  // 창이 재생기에 걸치는가. 걸치면 그 창이 떠 있는 동안 영상을 쉬고 칸을 치운다
  function hits(node) { if (card.hidden || !a.screen.on) return false; const r = node.getBoundingClientRect(), c = card.getBoundingClientRect(); return r.width > 0 && r.left < c.right - 1 && r.right > c.left + 1 && r.top < c.bottom - 1 && r.bottom > c.top + 1; }
  function veil(node) { if (!hits(node)) return () => {}; const on = a.screen.playing(); veiled++; a.screen.pause(); place(); let done = false; return () => { if (done) return; done = true; veiled = Math.max(0, veiled - 1); place(); if (on && !veiled && a.screen.on) a.screen.resume(); }; }

  // ---------- 아래 단추 줄 ----------
  const bar = el('nav'); bar.id = 'pkBar'; bar.ariaLabel = T('pt_fullSay');
  const no = el('span'), v = {
    like: mk('like', T('pt_like'), '', () => $('seeLike').click()), memo: mk('memo', T('pt_memo'), T('tw_memo'), () => go('write', { pen: !txt(now()) })), talk: mk('talk', T('pt_talk'), T('comment'), () => talkPop()), cut: mk('cut', T('pt_cut'), T('scissors'), () => a.cut()),
    shape: mk('shape', T('pt_shape'), T('changeView'), () => a.shapes()), prev: mk('prev', '', T('previousMoment2'), () => turn(-1)), no, next: mk('next', '', T('nextMoment'), () => turn(1)), sound: mk('sound', T('pt_sound'), T('volume'), () => soundPop()),
    full: mk('full', T('pt_full'), T('pt_fullSay'), () => { if (!a.screen.on) play(); go('film'); }), shut: mk('shut', T('pt_shut'), T('pt_shutSay'), () => close()), go: mk('go', T('pt_go'), T('pt_goSay'), () => play())
  };
  bar.append(...Object.values(v)); bar.removeAttribute('aria-label'); v.shape.setAttribute('aria-expanded', 'false'); v.shape.setAttribute('aria-controls', 'shapeMenu');
  const turn = (d) => { const i = a.beside(d); if (i >= 0) a.pick(i, kind() !== 'shelf' || a.screen.on); };      // 넘기면 이어서 나온다. 서재만 책을 꺼내 펼친 뒤에 튼다
  // 서재는 책을 꺼내 펼친 다음에 튼다
  function play() {
    const m = now(); if (!m || m.out) return;
    // 그림책의 글 면을 보고 있으면 사진 면으로 넘겨서 튼다
    if (kind() === 'book' && root().querySelector('.volume[data-face=R]')) { root().querySelector('.pbSide:not(.go)')?.click(); const id = idOf(); let n = 0; const t = setInterval(() => { if (!mode || idOf() !== id || kind() !== 'book' || ++n > 30) clearInterval(t); else if (root().querySelector('.volume[data-face=L]')) { clearInterval(t); a.choose(a.at); } }, 100); return; }
    if (kind() !== 'shelf' || spotOf()) { a.choose(a.at); return; }
    root().querySelector('.book-slot.is-selected')?.click(); const id = idOf(); let n = 0; const t = setInterval(() => { if (!mode || idOf() !== id || kind() !== 'shelf' || ++n > 60) clearInterval(t); else if (spotOf()) { clearInterval(t); if (!a.screen.on) a.choose(a.at); } }, 100);
  }
  function close() { if (mode === 'film' || mode === 'write' || mode === 'story') up(); else a.halt(); }
  function paintBar() {
    const t = tree(), m = now(), onfilm = mode === 'film', on = onfilm || mode === 'story' || a.screen.on, mine = own(), c = m.comments || 0, got = mine ? Store.total(t) : 0;
    v.like.hidden = mine || onfilm || $('seeLike').hidden; v.memo.hidden = !can() || onfilm || on && mode === 'story'; v.talk.hidden = !!t.mix || onfilm || $('say').hidden; v.cut.hidden = onfilm || !own() || !Cut51.can(t) || on && mode !== 'story'; v.shape.hidden = onfilm || !!t.mix;
    v.sound.hidden = !on; v.full.hidden = onfilm; v.shut.hidden = !on; v.go.hidden = on; v.go.disabled = !!m.out; v.full.disabled = !!m.out;
    v.like.setAttribute('aria-pressed', String(!!m.liked)); v.like.dataset.pic = ''; face0(v.like, 'like'); v.like.lastChild.textContent = few(m.likes) || T('pt_like'); v.talk.lastChild.textContent = few(c) || T('pt_talk'); face0(v.talk, flowing() ? 'talk' : 'mute');
    if (got && !on) v.talk.dataset.n = few(got); else delete v.talk.dataset.n; const q = a.still() || !Volume.now; face0(v.sound, q ? 'quiet' : 'sound');
    no.textContent = (a.at + 1) + (t.moments.length > 99 ? '/' : ' / ') + t.moments.length; v.prev.disabled = a.beside(-1) < 0; v.next.disabled = a.beside(1) < 0; page.classList.toggle('pkOn', on); wasOn = on;
  }

  // ---------- 순서 줄: 어디쯤이고 다음이 무엇인지 늘 보인다. 누르면 그 순간으로, 길게 눌러 끌면 차례가 바뀐다 ----------
  const order = el('div'), sort = mk('order', T('pt_order'), T('pt_sortTitle'), () => sorter()), plus = mk('add', T('pt_add'), T('pt_addSay'), () => a.add()); order.id = 'pkFilm'; sort.id = 'pkSort'; plus.id = 'pkPlus'; let sig = '';
  function paintOrder() {
    const t = tree(), all = t.moments, at = a.at, from = Math.max(0, Math.floor(at / 30) * 30 - 30), l = all.slice(from, from + 90), mine = own(), s = from + idOf() + mine + l.map((m) => m.momentKey + (m.out ? 'x' : '')).join();
    if (s !== sig || !order.firstChild) {
      sig = s; const row = el('div', 'pfRow'); row.append(...l.map((m, i) => { const b = button('pfOne', '', () => a.choose(from + i), T('momentNo', from + i + 1)), im = LT.pic(el('img'), { ...m, thumb: true }); b.type = 'button'; im.alt = ''; im.draggable = false; b.append(im, el('u', '', String(from + i + 1))); return b; }));
      order.replaceChildren(...(mine && all.length > 1 ? [sort] : []), row, ...(mine ? [plus] : []), pal);
      if (mine) sortable(row, { kids: '.pfOne', done(x, y) { if (x === y) return; const keys = tree().moments.map((m) => m.momentKey), [k] = keys.splice(from + x, 1); keys.splice(from + y, 0, k); a.order(keys); } });
    }
    const row = order.querySelector('.pfRow'), i = at - from, first = !row.scrollLeft, nx = a.beside(1);
    [...row.children].forEach((b, j) => { const f = mood(l[j]); b.style.setProperty('--c', tints[f] || '#cfc6b4'); b.classList.toggle('past', j < i); b.setAttribute('aria-pressed', String(j === i)); if (from + j === nx && nx !== at) b.dataset.next = T('pt_next'); else delete b.dataset.next; });
    const on = row.children[i]; if (on && row.dataset.at !== String(at)) { row.dataset.at = String(at); row.scrollTo({ left: on.offsetLeft - row.clientWidth / 2 + on.offsetWidth / 2, behavior: first || reduced() ? 'auto' : 'smooth' }); }
  }
  // 순서 바꾸기 창: 꾹 눌러 끌거나, 하나 누르고 옮길 자리를 누른다
  function sorter() {
    const d = el('dialog'), head = el('header'), grid = el('div', 'psGrid'), hint = el('p'), pg = el('span', 'psPage'), num = el('b'), all = () => tree().moments, on = a.screen.playing(); let p = Math.floor(a.at / 30), pickd = -1; d.id = 'pkSorter'; hint.setAttribute('role', 'status');
    const shut = () => { if (d.open) d.close(); }, move = (x, y) => { if (x === y || x < 0) return; const keys = all().map((m) => m.momentKey), [k] = keys.splice(x, 1); keys.splice(y, 0, k); pickd = -1; a.order(keys); draw(); };
    const step = (x, t, say) => { const b = button('', t, () => { p += x; draw(); }, say); b.type = 'button'; return b; }, L = step(-1, '‹', T('pt_packPrev')), R = step(1, '›', T('pt_packNext')), h = el('h2', '', T('pt_sortTitle')); h.id = 'pkSortName'; d.setAttribute('aria-labelledby', h.id);
    pg.append(L, num, R); head.append(h, pg, button('', '✕', shut, T('close'))); d.append(head, hint, grid);
    function draw() {
      const l = all(), n = Math.max(1, Math.ceil(l.length / 30)); p = Math.max(0, Math.min(n - 1, p)); const s = p * 30; pg.hidden = n < 2; num.textContent = (p + 1) + ' / ' + n; L.disabled = !p; R.disabled = p >= n - 1; hint.textContent = pickd < 0 ? T('pt_sortSay') : T('pt_sortTo', { n: pickd + 1 });
      Reach.hold(grid, () => grid.replaceChildren(...l.slice(s, s + 30).map((m, i) => { const b = button('psOne', '', () => { if (pickd < 0) { pickd = s + i; draw(); } else if (pickd === s + i) { pickd = -1; draw(); } else move(pickd, s + i); }, T('momentNo', s + i + 1)), im = LT.pic(el('img'), { ...m, thumb: true }), k = mood(m); b.type = 'button'; im.alt = ''; im.draggable = false; b.style.setProperty('--c', k < 5 ? tints[k] : 'transparent'); b.append(im, el('u', '', String(s + i + 1))); b.setAttribute('aria-pressed', String(pickd === s + i)); return b; })));
    }
    sortable(grid, { kids: '.psOne', done(x, y) { if (x !== y) move(p * 30 + x, p * 30 + y); } }); a.screen.pause(); draw(); document.body.append(d); d.showModal(); d.onclick = (e) => { if (e.target === d) shut(); }; d.onclose = () => { d.remove(); if (tree()) { a.repaint(); if (on) a.screen.resume(); sort.focus({ preventScroll: true }); } };
  }

  // ---------- 머리줄: 서른 순간이 넘으면 ‹ 2 / 12 ›, [내 걸로], ⋯ ----------
  const pack = el('span'), packT = button('', '', () => packs(), T('pt_pack')), take = button('', T('pt_take'), () => $('treeMine').click(), T('makeMine')), more = mk('more', '', T('showMore'), (e) => { e?.stopPropagation?.(); if ('more' in document.documentElement.dataset) a.menu(more); else TreeWide.menu(more); });
  pack.id = 'pkPack'; pack.append(mk('prev', '', T('pt_packPrev'), () => jump(-1)), packT, mk('next', '', T('pt_packNext'), () => jump(1))); take.id = 'pkTake'; more.id = 'pkMore'; more.setAttribute('aria-expanded', 'false'); more.setAttribute('aria-controls', 'momentMenu'); for (const b of [packT, take]) b.type = 'button';
  const jump = (d) => { const l = tree().moments, g = Math.floor(a.at / 30) + d; if (g < 0 || g * 30 >= l.length) return; if (a.screen.on) a.pick(g * 30, true); else a.pick(g * 30, false); };
  $('treeName').after(pack); $('treeSend').before(take, more);
  function paintTop() { const n = Math.ceil(tree().moments.length / 30), g = Math.floor(a.at / 30); pack.hidden = n < 2; packT.textContent = (g + 1) + ' / ' + n; pack.firstChild.disabled = !g; pack.lastChild.disabled = g >= n - 1; take.hidden = $('treeMine').hidden; more.hidden = !!tree().shelf && !('more' in document.documentElement.dataset); $('treeName').classList.toggle('long', [...$('treeName').textContent].length > 14); const s = $('treeSend'), t = $('treeTop'); s.classList.remove('thin'); if (!lie && (t.scrollWidth > t.clientWidth + 1 || $('treeName').clientWidth < 48)) s.classList.add('thin'); }      // 말이 길어 자리가 모자라면 [공유]는 그림만 둔다
  // 아래에서 올라오는 판(느낌 · 묶음). 판 바깥은 어둡게만 하고 재생기는 그 위에 그대로 둔다
  let sheet = null; const sheetOff = (back = false) => { if (!sheet) return; const s = sheet; sheet = null; s.open?.(); const list = s.n.querySelector('#trayList'); if (list) $('memoTray').append(list); s.n.remove(); if (back) s.by?.focus({ preventScroll: true }); };
  function sheetOn(cls, title, say, kids, by) { sheetOff(); const n = el('div', cls), w = el('div'), g = el('nav'), h = el('b', '', title); n.id = 'pkFeelBox'; n.setAttribute('role', 'dialog'); h.id = 'pkSheetName'; n.setAttribute('aria-labelledby', h.id); g.append(...kids); w.append(h, el('p', '', say), g); n.append(w); page.append(n); sheet = { n, by, open: veil(w) }; if (document.documentElement.dataset.keys) (g.querySelector('[aria-pressed=true]') || g.firstChild).focus(); if (!reduced()) w.animate([{ translate: '0 40px', opacity: 0.4 }, { translate: '0 0', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' }); }
  function packs() { const l = tree().moments, n = Math.ceil(l.length / 30), at = Math.floor(a.at / 30); sheetOn('packs', T('pt_packAsk'), T('pt_packSay'), Array.from({ length: n }, (_, i) => { const b = button('', '', () => { sheetOff(true); if (i !== at) jump(i - at); }), im = LT.pic(el('img'), { ...l[i * 30], thumb: true }); b.type = 'button'; im.alt = ''; b.append(im, (i * 30 + 1) + '~' + Math.min(l.length, i * 30 + 30)); b.setAttribute('aria-pressed', String(i === at)); return b; }), packT); }
  function pickFeel(by) {
    const m = now(), cur = mood(m); if (!m || !own() && tree().key) return; const had = word(m), other = !!had || cur === ETC;
    sheetOn('', T('pt_feelAsk'), T(cur < 5 ? 'pt_feelHad' : 'pt_feelNew'), [0, 1, 2, 3, 4].map((k) => { const b = button('', '', () => { sheetOff(true); a.feel(m.momentKey, k === cur && !had ? '' : glyphs[k]); }); b.type = 'button'; b.style.setProperty('--c', tints[k]); b.append(el('i'), feelName(k)); b.setAttribute('aria-pressed', String(k === cur && !had)); return b; }).concat((() => { const b = button('', '', () => { sheetOff(true); Feel51.more(had, (s, w) => a.feel(m.momentKey, s, w)); }); b.type = 'button'; b.style.setProperty('--c', tints[other ? cur : ETC]); b.append(el('i'), other ? feelWord(m) : T('feelMore')); b.setAttribute('aria-pressed', String(other)); return b; })()), by);
  }

  // ---------- 작은 창: 댓글 고르기 · 소리 · 안내 ----------
  const popB = el('section'); popB.id = 'pkPop'; popB.hidden = true; let popOf = '', popBy = null, popOpen = null;
  function popShut(back = false) { if (popB.hidden) return; popB.hidden = true; popOf = ''; popOpen?.(); popOpen = null; popBy?.setAttribute('aria-expanded', 'false'); if (back) popBy?.focus({ preventScroll: true }); popBy = null; }
  function pop(k, by, ...nodes) { const same = !popB.hidden && popOf === k; popShut(); if (same) return; popOf = k; popBy = by; popB.dataset.k = k; popB.replaceChildren(...nodes); popB.hidden = false; hintB.hidden = true; by.setAttribute('aria-expanded', 'true'); popOpen = veil(popB); if (document.documentElement.dataset.keys) popB.querySelector('button,input')?.focus({ preventScroll: true }); if (!reduced()) popB.animate([{ opacity: 0, translate: '0 14px' }, { opacity: 1, translate: '0 0' }], { duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)' }); }
  addEventListener('pointerdown', (e) => { if (!popB.hidden && !popB.contains(e.target) && !popBy?.contains(e.target)) popShut(); if (sheet && !sheet.n.firstChild.contains(e.target)) { const s = sheet; e.preventDefault(); sheetOff(); hushTap(document.body); void s; } }, true);
  const flowing = () => TalkWay.way !== 'off'; TalkWay.on(() => { feedNew(); host.lime?.el?.front?.redo?.(); if (mode) paint(); });
  const talkPop = () => pop('talk', v.talk, TalkWay.menu(() => popShut(true)), ...[['open', TalkWay.WRITE, () => go('write')], ...(own() && !real ? [['demo', T('pt_demo'), () => { if (!flowing()) TalkWay.set('chat'); setDemo(!demo); }]] : [])].map(([k, t, f]) => { const b = mk('talk', t, '', () => { popShut(); f(); }); b.dataset.k = k; b.classList.add('twOpen'); if (k === 'demo') b.setAttribute('aria-pressed', String(!!demo)); return b; }));
  const vol = el('input'), volN = el('b'), volB = mk('sound', '', T('soundOn'), () => { a.sound(); if (!a.still() && !Volume.now) Volume.set(60); volFace(); paintBar(); }); vol.type = 'range'; vol.min = '0'; vol.max = '100'; vol.step = '5'; vol.ariaLabel = T('volume');
  const volFace = () => { const n = a.still() ? 0 : Volume.now; vol.value = String(n); vol.setAttribute('aria-valuetext', n + '%'); vol.style.setProperty('--v', n + '%'); volN.textContent = String(n); face0(volB, n ? 'sound' : 'quiet'); volB.ariaLabel = volB.title = T(n ? 'mute' : 'soundOn'); };
  vol.oninput = () => { const n = +vol.value; if (n) { Volume.set(n); if (a.still()) a.sound(); } else if (!a.still()) a.sound(); volFace(); vol.value = String(n); paintBar(); }; vol.onkeydown = (e) => { if (e.key !== 'Escape' && e.key !== 'Tab') e.stopPropagation(); };
  const soundPop = () => { volFace(); pop('sound', v.sound, volB, vol, volN); };

  // ---------- 안내하는 친구: 보는 동안 순서 줄 끝에 앉아 있다가 영상 아래 빈자리로 돌아다닌다 ----------
  const pal = button('', '', () => { const t = moreAt < 0 ? how() : T(['pt_tipTalk', 'pt_tipSound', 'pt_tipFull', 'pt_tipShut'][moreAt % 4]), n = el('nav'); moreAt++; n.append(...[['pt_learn', () => guide(true)], ['pt_ask', () => Ask51.open('small')], ['pt_set', () => Mine.open('set')], ['pt_use', () => Mine.open('use')]].map(([k, f]) => { const b = button('', T(k), () => { popShut(); f(); }); b.type = 'button'; return b; })); pop('help', pal, el('p', '', t), n); }, T('pt_pal')), palI = el('img'), hintB = el('p'); let moreAt = -1, px = null, py = null, roamMotion = null;
  pal.id = 'pkPal'; pal.type = 'button'; palI.alt = ''; palI.draggable = false; pal.append(palI); hintB.id = 'pkHint'; hintB.hidden = true; hintB.setAttribute('role', 'status');
  const HOW = { index: 'pt_howIndex', statue: 'pt_howStatue', book: 'pt_howBook', shelf: 'pt_howShelf', calendar: 'pt_howCalendar' }, how = () => T(HOW[kind()] || 'pt_howCine');
  let hintAt = 0; function hint(t, ms = 5600) { const mine = ++hintAt; hintB.textContent = t; hintB.hidden = false; if (hits(hintB)) { hintB.hidden = true; return; } if (!reduced()) hintB.animate([{ opacity: 0, scale: 0.86 }, { opacity: 1, scale: 1 }], { duration: 260, easing: 'cubic-bezier(.3,1.5,.5,1)' }); setTimeout(() => { if (mine === hintAt) hintB.hidden = true; }, ms); }
  const palHome = () => { if (px === null) return; roamMotion?.cancel(); roamMotion = null; px = py = null; pal.classList.remove('out'); pal.style.translate = ''; };
  function roam() {
    if (!mode || lie || document.hidden) return; if (!pal.getClientRects().length) { palHome(); return; }
    if (reduced() || !popB.hidden || !open.hidden || sheet || flying || !(mode === 'story' || a.screen.on) || document.querySelector('dialog[open],#shapeMenu:not([hidden]),#momentMenu:not([hidden])') || document.activeElement?.matches?.('input,textarea')) { palHome(); return; }
    const S = 66, c = card.getBoundingClientRect(), st = order.getBoundingClientRect(), W = innerWidth, l = [], block = 'button,a,input,textarea,iframe,p,[role=button],.pcRow,.pcMemo,.pcSay,#pkFilm,#pkBar,#treeTop';
    const hit = (x, y) => { for (let n of document.elementsFromPoint(x, y)) { if (pal.contains(n)) continue; for (let i; n?.shadowRoot && (i = n.shadowRoot.elementFromPoint(x, y)) && i !== n;) n = i; return n; } return null; };
    const clear = (x, y) => [[0.5, 0.5], [0.12, 0.15], [0.88, 0.15], [0.12, 0.85], [0.88, 0.85], [0.5, 0.1], [0.5, 0.9]].every(([p, q]) => { const n = hit(x + S * p, y + S * q); return !!n && !n.closest?.(block); });
    for (let y = c.bottom + 10; y <= st.top - S - 4; y += 34) for (const x of [10, W * 0.27 - S / 2, W * 0.5 - S / 2, W * 0.73 - S / 2, W - S - 10]) if (clear(x, y)) l.push([x, y]);
    if (!l.length) { palHome(); return; } const far = l.filter(([x, y]) => px === null || Math.hypot(x - px, y - py) > 70); if (!far.length) return;
    const [x, y] = far[Math.floor(Math.random() * far.length)], old = pal.getBoundingClientRect(); pal.classList.add('out'); pal.style.translate = '0px 0px'; const base = pal.getBoundingClientRect(); pal.style.translate = (x - base.left).toFixed(0) + 'px ' + (y - base.top).toFixed(0) + 'px'; px = x; py = y; const sx = old.left - x, sy = old.top - y;
    roamMotion = pal.animate([{ transform: 'translate(' + sx + 'px,' + sy + 'px)' }, { transform: 'translate(' + sx * 0.5 + 'px,' + (sy * 0.5 - 42) + 'px) rotate(' + (sx < 0 ? 8 : -8) + 'deg)', offset: 0.5 }, { transform: 'none' }], { duration: 1050, easing: 'cubic-bezier(.45,.05,.3,1)' });
  }
  // 돌아다니던 자리에 단추나 글이 새로 나오면 덮지 않고 제자리로 돌아간다
  const covers = () => { const r = pal.getBoundingClientRect(); return [[0.5, 0.5], [0.15, 0.2], [0.85, 0.2], [0.15, 0.85], [0.85, 0.85]].some(([p, q]) => document.elementsFromPoint(r.left + r.width * p, r.top + r.height * q).some((n) => !pal.contains(n) && n.matches('button,a,input,textarea,iframe,.pcRow,.pcMemo,.pcSay'))); };
  let onFor = 0; const beat = () => { if (px !== null && covers()) palHome(); const s = LT.lemon(Brand.now); if (palI.getAttribute('src') !== s) palI.src = s; if (!mode || lie || page.hidden || mode === 'film' || mode === 'write' || !a.screen.playing()) { onFor = 0; return; } if (++onFor < 4 || !popB.hidden || !open.hidden || sheet || document.querySelector('dialog[open],#shapeMenu:not([hidden]),.ltWalk')) return; const k = 'how.' + (HOW[kind()] ? kind() : 'cine'); if (readLocal(k) || readLocal('how.all') === '1') return; storeLocal(k, '1'); hint(how()); };
  // 화면마다 처음 한 번 단추를 하나씩 짚어 준다(tips.js 의 Walk). 디자인 11판 pocket.js 의 G·Walk 부르는 곳을 따른다.
  let held3 = 0;
  const walkWhere = () => mode === 'write' ? 'talk' : mode === 'story' ? 'story' : mode === 'tree' ? 'tree' : '';
  const hushWalk = () => { if (!slim.matches) return; void import('/v51/tips.js').then(({ Walk }) => { if (Walk.on) Walk.stop(); }, () => {}); };
  const soon = (ms, k) => setTimeout(() => { if (slim.matches && walkWhere() === k && readLocal('walk.ph.' + k) !== '1') guide(); }, ms);
  const nodePick = () => { for (const x of [host.lime?.el, host]) for (const n of x?.querySelectorAll('.node[data-pick],.sc-bud:not(.away),.roadOne,.cell[data-pick]') || []) { const q = n.getBoundingClientRect(); if (q.width > 24 && q.top > innerHeight * .18) return n; } return null; };
  const walkSteps = (k) => {
    const chips = () => document.querySelector('#sidePanel .chips');
    if (k === 'tree') return [
      [() => v.go.hidden ? null : v.go, 'pt_g1'], [nodePick, own() ? 'pt_g17' : 'pt_g18'], [() => order, 'pt_g2'], [() => v.shape, 'pt_g3'], [() => zoom.hidden ? root().querySelector('.zoom') || null : zoom, 'pt_g19'],
      ...(own() ? [[() => v.memo, 'pt_g4'], [() => sort, 'pt_g5'], [() => plus, 'pt_g20'], [() => $('treeSend'), 'pt_g21']] : [[() => v.talk.hidden ? null : v.talk, 'pt_g22'], [() => take, 'pt_g6']]),
      [() => $('treeBack'), 'pt_g23'], [() => pal, 'pt_g24']
    ];
    if (k === 'story') return [
      [() => order, 'pt_g2'], [() => memo, own() ? 'pt_g25' : 'pt_g26'], [() => feed.hidden ? null : feed.firstChild, 'pt_g7'], [() => v.talk.hidden ? null : v.talk, 'pt_g27'], [() => v.sound, 'pt_g28'], [() => v.shape, 'pt_g29'], [() => v.full, 'pt_g30'], [() => back, 'pt_g31'], [() => v.shut, 'pt_g8'], [() => pal, 'pt_g32']
    ];
    if (k === 'talk') return own() ? [
      [() => pad, 'pt_g9'], [chips, 'pt_g10'], [() => nav, 'pt_g11'], [() => done, 'pt_g12']
    ] : [
      [() => shutB, 'pt_g13'], [() => nav, 'pt_g11'], [chips, 'pt_g14'], [() => $('sayText'), 'pt_g15']
    ];
    return [];
  };
  function guide(again = false) {
    if (!mode || lie || mode === 'film' || globalThis.Learn51?.on || document.querySelector('#planting:not([hidden]),dialog[open],#pkFeelBox,#shapeMenu:not([hidden])')) return false;
    const k = walkWhere(), G = walkSteps(k);
    if (!k || !G.length) return false;
    if (again) storeLocal('walk.ph.' + k, ''); const rows = []; for (const [f, t] of G) { const s = t in GUIDE_WORDS ? (Lang.now === 'ko' ? GUIDE_WORDS[t] : '') : T(t); if (s && s !== t) rows.push([f, s]); }
    void import('/v51/tips.js').then(({ Walk }) => {
      if (!mode || Walk.on) return;
      const ok = Walk.run('ph.' + k, rows, { films: () => (a.screen.on ? [card.getBoundingClientRect()] : []), asked: again });
      if (!ok || k !== 'story' && !page.classList.contains('pkCast')) return;
      // 짚어 주는 동안 영상은 쉰다. 끝나면 보고 있던 화면일 때만 이어서 재생한다(11판 pocket.js 134~138줄).
      const was = a.screen.playing(); a.screen.pause(); card.classList.remove('lit'); clearInterval(held3);
      held3 = setInterval(() => { if (Walk.on) return; clearInterval(held3); if (was && walkWhere() === k && !page.hidden && a.screen.on) a.screen.resume(); }, 250);
    }, () => {}); return true;
  }

  // ---------- 이야기: 트리로 다가가며 본다 ----------
  const BACK = [['hide', 'pt_backHide', 'pt_backHideSay'], ['soft', 'pt_backSoft', 'pt_backSoftSay'], ['show', 'pt_backShow', 'pt_backShowSay']], backNow = () => { const k = readLocal('backPick'); return BACK.some((b) => b[0] === k) ? k : window.Motion?.slow || flowing() && lines.length && !demo ? 'hide' : 'soft'; };      // 느린 휴대폰은 뒤의 트리를 숨긴다(디자인 11판 pocket.js)
  const stand = el('div'), memo = button('pcMemo', '', () => { const m = now(); if (txt(m)) unfold(memo); else go('write', { pen: true }); }), feel = button('pcFeel', '', () => pickFeel(feel)), back = button('pcBack', '', () => { const n = BACK[(BACK.findIndex((b) => b[0] === backNow()) + 1) % 3]; storeLocal('backPick', n[0]); storeLocal('backTip', '1'); face(); hint(T(n[2]), 2400); }), view = button('pcBack pcView', '', () => { if (open.hidden) unfold(view); else fold(true); }), open = el('section');
  stand.id = 'pkCine'; stand.hidden = true; open.id = 'pkMemo'; open.hidden = view.hidden = true; for (const b of [memo, feel, back, view]) b.type = 'button'; stand.append(memo, feel, back, view, open); stand.onclick = (e) => { if (e.target === stand) close(); };
  let memoFrom = memo;
  function fold(back = false) { if (open.hidden) return; open.hidden = true; stand.classList.remove('opened'); if (back) memoFrom.focus({ preventScroll: true }); }
  // 접힌 속마음을 그 자리에서 편다. 내 것이면 모양과 종류를 고르고, 고치고 삭제한다(look12.js)
  const storyUi = { open: true };
  // 11판 memobig.js처럼 표시한 줄 앞의 초를 누르면 보던 영상의 그때로 간다.
  function paperText(m) {
    const p = el('p'), by = new Map((m.ticks || []).map((x) => [x.line, x.t])); p.dir = 'auto';
    String(m.memo || '').split('\n').forEach((line, i) => { if (i) p.append('\n'); if (by.has(i)) { const t = by.get(i), k = cutTime(Math.floor(t)), b = button('tTime', '', () => { if (mode === 'story' && now()?.momentKey === m.momentKey && a.screen.on) a.screen.seek(t); }, T('pt_toSec', { x: k })); b.type = 'button'; b.append(el('span', '', k)); p.append(b); } p.append(line); }); return p;
  }
  function captionFor(m) { return MemoLook && m ? MemoLook.rowAt(MemoLook.rowsOf(m.memo || '', m.ticks || []), a.screen.time || 0, m.start || 0) : ''; }
  function paintShapeMemo() {
    if (!MemoLook || !tree() || !now()) return;
    const m = now(), t = txt(m), [v, k] = t ? MemoLook.lookOf({ t: tree(), m }, t) : ['letter', ''];
    MemoLook.wear(memo, v, k); view.hidden = !can() || !t;
    if (!view.hidden) { const name = MemoLook.nameOf(v), i = el('i', 'pvIc'); i.innerHTML = MemoLook.svg(v); view.replaceChildren(i, el('span', '', name)); view.ariaLabel = T('r12_shapes') + '. ' + name; }
    const under = MemoLook.under(v);
    memo.classList.toggle('sub', under); memo.classList.toggle('mkSub', under); memo.classList.toggle('stick', v === 'stick');
    if (under) { const cap = captionFor(m); if (memo.dataset.cap !== cap) { memo.dataset.cap = cap; MemoLook.say(memo, cap); } }
    else { delete memo.dataset.cap; memo.textContent = t || T(can() ? 'pt_write' : 'pt_firstTalk'); }
  }
  function unfold(from) {
    if (from) memoFrom = from; palHome(); hintB.hidden = true;
    const m = now(), editable = can(), head = el('div', 'mkTop'), mkIc = (k, t, f) => { const b = button('', '', f, t); b.type = 'button'; b.title = t; b.innerHTML = MemoLook && k !== 'shut' ? MemoLook.svg(k === 'memo' ? 'pen' : k) : svg(PIC[k] || ''); return b; };
    open.dataset.key = m.momentKey;
    const drawHead = () => {
      head.replaceChildren();
      if (!MemoLook || !editable) {
        head.append(el('b', '', T('pt_memo')), ...(editable ? [mkIc('memo', T('pt_memoFix'), () => { fold(); go('write', { pen: true }); }), mkIc('bin', T('pt_memoCut'), () => { fold(); void eraseMemo(m); })] : []), mkIc('shut', T('close'), () => fold(true)));
        open.replaceChildren(head, paperText(m)); return;
      }
      const row = el('div', 'mkShapes'), p = el('div', 'mkPaper'), text = paperText(m);
      const fill = () => {
        const x = { t: tree(), m }, [v, k] = MemoLook.lookOf(x, txt(m));
        MemoLook.wear(open, v, k); MemoLook.wear(p, v, k);
        if (MemoLook.under(v)) { p.className = 'mkPaper mkSub'; MemoLook.say(p, captionFor(m)); }
        else { p.className = 'mkPaper'; p.replaceChildren(text); }
        const st = MemoLook.of(x, storyUi, txt(m)); row.replaceChildren(...MemoLook.shapes(st, fill));
        let kb = open.querySelector('.mkKin'); if (!kb) { kb = el('div', 'mkIn mkKin'); open.append(kb); }
        kb.replaceChildren(MemoLook.kinds(st, fill)); paintShapeMemo();
      };
      head.append(row, mkIc('memo', T('pt_memoFix'), () => { fold(); go('write', { pen: true }); }), mkIc('bin', T('pt_memoCut'), () => { fold(); void eraseMemo(m); }), mkIc('shut', T('close'), () => fold(true)));
      open.replaceChildren(head, el('div', 'mkIn mkKin'), p); fill();
    };
    if (!MemoLook) {
      const p = paperText(m);
      head.append(el('b', '', T('pt_memo')), ...(editable ? [mkIc('memo', T('pt_memoFix'), () => { fold(); go('write', { pen: true }); }), mkIc('bin', T('pt_memoCut'), () => { fold(); void eraseMemo(m); })] : []), mkIc('shut', T('close'), () => fold(true)));
      open.replaceChildren(head, p); open.hidden = false; stand.classList.add('opened');
      if (document.documentElement.dataset.keys) head.lastChild.focus();
      void ensureLook().then(() => { if (mode === 'story' && open.dataset.key === m.momentKey) unfold(); }, () => {});
      return;
    }
    drawHead();
    open.hidden = false; stand.classList.add('opened'); if (document.documentElement.dataset.keys) head.lastChild?.focus();
    if (!reduced()) open.animate([{ opacity: 0.4, translate: '0 -8px' }, { opacity: 1, translate: '0 0' }], { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
  async function eraseMemo(m) { const t = tree(), was = { memo: m.memo, ticks: m.ticks || [] }; if (!await Memo.put(t, m, '', [])) return; if (tree() === t) a.repaint(); LT.toast(T('pt_memoGone'), [T('undo'), async () => { await Memo.put(t, t.moments.find((x) => x.momentKey === m.momentKey) || m, was.memo, was.ticks); if (tree()?.key === t.key) a.repaint(); }]); }
  function face() {
    const m = now(), k = mood(m), t = txt(m), i = BACK.findIndex((b) => b[0] === backNow()); document.documentElement.dataset.back = backNow(); LT.pic(pic, m, true); shot.hidden = !!m.out; card.classList.toggle('tall', !!m.vertical); card.style.setProperty('--c', k < 5 ? tints[k] : '#fffdf6'); stand.style.setProperty('--c', k < 5 ? tints[k] : '#fffdf6'); stand.classList.toggle('up', !!m.vertical);
    feel.hidden = !can() && k > 4; feel.disabled = !can(); feel.classList.toggle('none', k > 4); feel.replaceChildren(...(k < 5 ? [feelWord(m)] : (() => { const x = el('i'); x.innerHTML = svg(PIC.smile); return [x]; })())); feel.ariaLabel = T('feelPick') + (k < 5 ? '. ' + feelWord(m) : '');
    memo.hidden = !t && !can() && (both(m) || m.comments > 0 || lines.length > 0 || $('say').hidden); memo.classList.toggle('none', !t); memo.classList.toggle('both', both(m)); if (open.dataset.key !== m.momentKey) fold();
    if (mode === 'story' || mode === 'write' || lie) {
      if (MemoLook) paintShapeMemo(); else { memo.textContent = t || T(can() ? 'pt_write' : 'pt_firstTalk'); void ensureLook().then(() => { if (mode && tree()) { paintShapeMemo(); if (!open.hidden) unfold(); drawLook(); } }, () => {}); }
    } else { view.hidden = true; memo.textContent = t || T(can() ? 'pt_write' : 'pt_firstTalk'); }
    back.replaceChildren(T('pt_back'), ...[0, 1, 2].map((n) => el('i', i > n ? 'on' : ''))); back.ariaLabel = T('pt_backNow', { x: T(BACK[i][1]) });
  }
  setInterval(() => {
    if (mode !== 'story' || page.hidden || !MemoLook || memo.hidden || !memo.classList.contains('sub')) return;
    const m = now(); if (!m) return; const cap = captionFor(m);
    if (memo.dataset.cap !== cap) { memo.dataset.cap = cap; MemoLook.say(memo, cap); }
  }, 250);
  const mat = () => { const t = getComputedStyle(host).transform, m = t && t !== 'none' ? new DOMMatrix(t) : new DOMMatrix(); return { x: m.e, y: m.f, z: m.a }; }, css = (c) => 'translate(' + c.x.toFixed(1) + 'px,' + c.y.toFixed(1) + 'px) scale(' + c.z.toFixed(4) + ')';
  const bounds = (c, W, H) => { c.x = Math.min(0, Math.max(W - W * c.z, c.x)); c.y = Math.min(0, Math.max(H - H * c.z, c.y)); return c; };
  function fly(to, ms, mid) { const from = mat(); camera?.cancel(); host.style.transform = css(to); if (reduced() || !ms) return; camera = host.animate(mid ? [{ transform: css(from), easing: 'cubic-bezier(.45,0,.6,1)' }, { transform: css(mid), easing: 'cubic-bezier(.3,0,.25,1)' }, { transform: css(to) }] : [{ transform: css(from) }, { transform: css(to) }], { duration: ms, easing: mid ? 'linear' : 'cubic-bezier(.35,0,.2,1)' }); }
  const lamp = () => { for (const q of ['.node[aria-pressed=true]', '.roadOne[aria-pressed=true]', '.sc-bud.now', '.cell[aria-pressed=true]', '[data-pick][aria-pressed=true]']) for (const x of [root(), host]) for (const n of x.querySelectorAll(q)) if (n.getBoundingClientRect().width > 8) return n; return null; };
  // 뒤를 가릴 때는 그 모양의 배경색을 그대로 쓴다
  function skinBg() { const e = host.lime?.el; for (const n of [e?.querySelector('.canvas'), e, host.querySelector(':scope>.roadView'), $('sceneSky').hidden ? null : $('sceneSky'), host]) { if (!n) continue; const c = getComputedStyle(n); if (c.backgroundImage !== 'none') return c.backgroundImage; const b = c.backgroundColor; if (b && b !== 'transparent' && !/, 0\)$/.test(b)) return 'linear-gradient(' + b + ',' + b + ')'; } return 'none'; }
  const hush1 = new CSSStyleSheet(); hush1.replaceSync('.cineOn :is(.zoom,.variant,.tools,.mapLine){visibility:hidden!important}:host(.pkMap) .mapLine .feels,:host(.pkShape) .resident{display:none!important}:host(.pkShape) .twig .node>.slip{font-size:0;width:44px;height:32px;padding:0;left:72%;top:calc(100% - 22px)}:host(.pkShape) .twig .node[aria-pressed=true]{scale:1.3;z-index:4}:host(.pkShape) .twig:has([aria-pressed=true]){z-index:4}:host(.pkShape) .love.full .variant{top:auto;bottom:10px;left:76px;right:auto}:host(.pkShape) .calendar.full:not(.ph11) .pad{width:min(88cqw,372px)}:host(.pkShape) .calendar.full:not(.ph11) .leafday{gap:6px;padding:8px 12px 10px;box-sizing:border-box}:host(.pkShape) .calendar.full:not(.ph11) .leafday .node{width:100%;aspect-ratio:auto;height:200px}:host(.pkShape) .calendar.full:not(.ph11) .leafday .node img{width:100%;height:100%;object-fit:cover}:host(.pkShape) .calendar.full:not(.ph11) .cmGrid>*{aspect-ratio:1.55}');
  const inShape = () => { const b = host.lime?.box, e = host.lime?.el; if (!e) return; const r = b.shadowRoot; if (!r.adoptedStyleSheets.includes(hush1)) r.adoptedStyleSheets = [...r.adoptedStyleSheets, hush1]; b.classList.toggle('pkShape', !!mode && !lie); b.classList.toggle('pkMap', !!mode); e.classList.toggle('cineOn', mode === 'story'); e.write = () => go('write', { pen: can() && !txt(now()) }); };
  function cineOn(on) { page.classList.toggle('pkCine', on); inShape(); }
  // 다가가기. 카드는 처음에만 피고, 넘길 때는 제자리에서 안의 영상만 바뀐다
  function follow() {
    const m = now(); if (mode !== 'story' || !m) return; const mine = ++step, first = stand.hidden, n = lamp(), b = story(), o = area(), at = mat(); cineOn(true); stand.style.setProperty('--kb', skinBg()); stand.hidden = false; flying = first; stand.classList.toggle('fly', first); face(); place(); seenAt = a.at; seenKind = kind();
    let to = { x: 0, y: 0, z: 1 }, mid = null; const by = b.top;
    if (n) { const r = n.getBoundingClientRect(), cx = (r.left + r.width / 2 - o.left - at.x) / at.z, cy = (r.top + r.height / 2 - o.top - at.y) / at.z, w = r.width / at.z, z = Math.max(1.7, Math.min(3.2, 132 / w)); to = bounds({ z, x: b.W / 2 - cx * z, y: by + b.h / 2 - cy * z }, b.W, b.H); { let low = 0; for (const e of [...root().querySelectorAll('.node[data-pick],[data-pick],.sc-bud:not(.away)'), ...host.querySelectorAll('.roadOne,.sc-bud:not(.away)')]) { const q = e.getBoundingClientRect(); if (q.width > 6) low = Math.max(low, (q.bottom - o.top - at.y) / at.z); } if (low) to.y = Math.min(0, Math.max(to.y, b.H - 22 - low * z)); } if (!first && at.z > 1.2) { const z2 = Math.max(1.12, Math.min(at.z, z) * 0.62), mx = ((b.W / 2 - at.x) / at.z + cx) / 2, my = ((b.H / 2 - at.y) / at.z + cy) / 2; mid = bounds({ z: z2, x: b.W / 2 - mx * z2, y: b.H / 2 - my * z2 }, b.W, b.H); }
      if (first && !reduced()) { const x = cx * to.z + to.x - (b.w / 2 + (b.W - b.w) / 2), y = cy * to.z + to.y - (by + b.h / 2), s = Math.min(1, Math.max(0.16, w * to.z / b.w)); shot.animate([{ translate: x + 'px ' + y + 'px', scale: s, opacity: 0 }, { translate: '0 0', scale: 1, opacity: 1 }], { duration: 520, delay: 200, fill: 'backwards', easing: 'cubic-bezier(.2,.9,.25,1.08)' }); } }
    const plain = !first && (backNow() === 'hide' || !!window.Motion?.slow), ms = reduced() ? 0 : plain ? 160 : first ? 900 : mid ? 1250 : 800; fly(to, ms, plain ? null : mid);
    setTimeout(() => { if (mine !== step || mode !== 'story') return; flying = false; stand.classList.remove('fly'); if (!readLocal('backTip') && readLocal('how.all') !== '1' && backNow() === 'hide') { storeLocal('backTip', '1'); hint(T('pt_backTip'), 4200); } if (readLocal('walk.ph.story') !== '1') setTimeout(() => { if (mine === step && mode === 'story') guide(); }, 2600); }, reduced() ? 0 : first ? 620 : 200);
  }
  function away(slow) { fold(); step++; flying = false; if (stand.hidden && !page.classList.contains('pkCine')) return; cineOn(false); stand.hidden = true; fly({ x: 0, y: 0, z: 1 }, slow ? 900 : 0); const mine = step; setTimeout(() => { if (mine === step) host.style.transform = ''; }, slow && !reduced() ? 910 : 0); seenAt = -1; }

  // ---------- 흐르는 댓글: 빈자리를 재서 그만큼 채운다. 넘치면 맨 위 것이 밀려 나간다 ----------
  const feed = el('div'), none = el('div'); feed.id = 'pkFeed'; feed.hidden = true; feed.setAttribute('role', 'log'); feed.ariaLabel = T('liveComments'); feed.ariaLive = 'off'; none.id = 'pkNone'; none.hidden = true; { const x = button('', T('pt_demo'), () => setDemo(true)), y = button('', T('pt_send'), () => $('treeSend').click()); x.type = y.type = 'button'; none.append(el('p', '', T('pt_none')), el('small', '', T('pt_noneSay')), x, y); }
  let feedKey = '', feedAt = 0, feedNo = 0, feedFull = false; const feedNew = () => { feed.replaceChildren(); feedNo = 0; feedFull = false; feedAt = 0; };
  // #3376: 초는 서버 sec 칸이 있으면 그것, 없으면 옛 댓글 글 앞의 0:42 를 /v51/commentsec.js 규칙으로 읽는다(순간 화면 · 트리 목록과 한 곳).
  const saidOfLine = (x) => { const s = CommentSec.saidOf(x), text = String(s.text || '').replace(/\s+/g, ' ').trim(), sec = typeof s.sec === 'number' && Number.isFinite(s.sec) && s.sec >= 0 && (!x.momentId || x.momentId === a.now?.momentKey) ? s.sec : null; return { text, sec, name: sec == null ? '' : cutTime(Math.floor(sec)) }; };
  function setDemo(on) { demo = on ? idOf() : ''; talk(a.rows()); }
  function talk(rows) {
    real = rows.length; if (demo && (demo !== idOf() || real)) demo = ''; lines = (demo ? ['pt_d1', 'pt_d2', 'pt_d3', 'pt_d4', 'pt_d5', 'pt_d6', 'pt_d7'].map((k) => ({ id: k, who: '', demo: true, text: T(k) })) : [...rows].sort(TalkWide.byTime)).slice(-40);
    feedNew(); if (mode && tree()) { face(); paintBar(); place(); }
  }
  function room() {
    if (!mode || lie || page.hidden || mode === 'film' || mode === 'write' || !flowing() || !open.hidden || sheet || a.side) return null;
    if (mode === 'story') { if (stand.hidden || flying) return null; const y = memo.hidden ? (feel.hidden ? card.offsetTop + card.offsetHeight + 53 : feel.offsetTop + 42) : memo.offsetTop + memo.offsetHeight + 10; return { x: 14, y, w: panel.clientWidth - 28, h: panel.clientHeight - bar.offsetHeight - order.offsetHeight - y - 8 }; }
    const n = root().querySelector('.page.front [data-feed],.obPage.right [data-feed]') || root().querySelector('[data-feed]'); if (!n || !a.screen.on) return null; const o = area(), q = n.getBoundingClientRect(); return { x: q.left - o.left, y: q.top - o.top, w: q.width, h: q.height };
  }
  function stream() {
    const r = room(), q = lines.length ? r : null, on = !!q && q.h >= 42, empty = !!r && !lines.length && own() && r.h >= 42 && real === 0 && a.talked();
    if (none.hidden === empty) none.hidden = !empty; if (empty) { none.classList.toggle('slim', r.h < 112); none.style.cssText = 'left:' + r.x.toFixed(0) + 'px;top:' + r.y.toFixed(0) + 'px;width:' + r.w.toFixed(0) + 'px;max-height:' + r.h.toFixed(0) + 'px'; }
    if (feed.hidden === on) feed.hidden = !on; if (!on || document.hidden) return; const k = now().momentKey; if (k !== feedKey) { feedKey = k; feedNew(); }
    feed.style.cssText = 'left:' + q.x.toFixed(0) + 'px;top:' + q.y.toFixed(0) + 'px;width:' + q.w.toFixed(0) + 'px;height:' + q.h.toFixed(0) + 'px;--ln:' + Math.max(1, Math.min(4, Math.floor((q.h - 21) / 21)));
    // 흐르게와 전체 보기(talkwide.js 의 TalkWay). 쌓이게는 아래에서 그대로 쌓는다
    if (TalkWay.way === 'line' || TalkWay.way === 'all') {
      const o = { name: (x) => (x.demo ? T('pt_demo') : a.label(x) || T('comment')) }, open = () => go('write'); feed.classList.remove('slim', 'few', 'full');
      if (TalkWay.way === 'line') { feed.style.height = '44px'; TalkWay.line(feed, lines, k, a.screen.playing(), open, o); } else TalkWay.list(feed, lines, k, open, (t) => a.screen.seek(t), o);
      return;
    }
    if (feed.dataset.tw) { delete feed.dataset.tw; feedNew(); }
    const H = q.h, thin = H < 118; feed.classList.toggle('slim', thin); feed.classList.toggle('few', lines.length < 5 && !feedFull); const top = feed.getBoundingClientRect().top;
    while (feed.childElementCount > 1 && (feed.firstChild.getBoundingClientRect().bottom < top - 2 || thin && feed.lastChild.offsetTop + feed.lastChild.offsetHeight - feed.firstChild.offsetTop > H + 1)) { feed.firstChild.remove(); feedFull = true; }
    { const x = feed.firstChild, z = feed.lastChild; if (x && z.offsetTop + z.offsetHeight - x.offsetTop > H) feedFull = true; feed.classList.toggle('full', feedFull); }
    const t = performance.now(); if (feedNo >= lines.length && !feedFull || lines.length < 2 && feedNo || t - feedAt < (feedFull ? 2600 : 460)) return; feedAt = t;
    const x = lines[feedNo++ % lines.length], c = saidOfLine(x); if (!c.text) return; const row = el('div', 'pcRow' + (x.mine ? ' me' : feedNo % 2 ? '' : ' alt')), b = button('pcSay', c.text, () => go('write'), T('pt_seeTalk') + '. ' + c.text); b.type = 'button'; b.dir = 'auto';
    if (thin) row.append(b); else { const w = el('div', 'pcWho'), who = x.demo ? T('pt_demo') : a.label(x) || T('comment'); w.append(el('small', '', who)); if (c.sec != null) { const s = button('pcSec', c.name, () => a.screen.seek(c.sec), T('pt_toSec', { x: c.name })); s.type = 'button'; w.append(s); } w.append(b); row.append(TalkWide.face(x), w); }
    feed.append(row); if (reduced()) return; const h = row.offsetHeight + 7;
    if (feed.classList.contains('few')) row.animate([{ opacity: 0, translate: '0 16px' }, { opacity: 1, translate: '0 0' }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' }); else { for (const n of feed.children) n.animate([{ translate: '0 ' + h + 'px' }, { translate: '0 0' }], { duration: 420, easing: 'cubic-bezier(.22,.8,.24,1)' }); row.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260 }); }
  }

  // ---------- 쓰기: 위에 영상, 아래에 속마음과 댓글 ----------
  const hole = el('div'), head = el('header'), name = el('b'), nav = el('span'), navN = el('b'), nP = mk('prev', '', T('previousMoment2'), () => turn(-1)), nN = mk('next', '', T('nextMoment'), () => turn(1)), grow = mk('full', '', T('pt_fullSay'), () => { if (!a.screen.on) play(); go('film'); }), shutB = mk('shut', '', T('close'), () => close());
  hole.id = 'pkHole'; head.id = 'pkHead'; name.id = 'pkName'; nav.id = 'pkNav'; grow.id = 'pkGrow'; shutB.id = 'pkShut'; nav.append(nP, navN, nN); head.append(name, nav, grow, shutB);
  const note = el('div'), pad = el('textarea'), said = el('p'), times = el('div', 'tmRow'), stampB = button('tmGo', '', () => mark()), done = button('pkDone', T('pt_done'), async () => { const had = !!owed; if (await put()) { if (had) Reach.say(T('settingsSaved')); pad.blur(); close(); } }), foot = el('footer'); note.id = 'pkNote'; pad.maxLength = 2000; pad.placeholder = pad.ariaLabel = T('pt_padWrite'); stampB.type = done.type = 'button';
  // 한 줄 떼기(커서가 있는 줄)와 떼어 둔 메모: 다른 순간에 붙이거나 삭제한다. 목록은 memo.js 의 #trayList 를 그대로 빌려 쓴다
  const tearB = button('pkTear', T('tearOff'), async () => { const m = now(), at = pad.value.slice(0, pad.selectionStart ?? 0).split('\n').length - 1; if (!await put()) return; const l = String(m.memo || '').split('\n'); let i = Math.min(at, l.length - 1); if (!l[i]?.trim()) i = l.findIndex((x) => x.trim()); if (i >= 0 && await Memo.tearLine(m.momentKey, i, note.getBoundingClientRect())) { note.dataset.key = ''; if (mode && tree()) lower(); } });
  const trayB = button('pkTray', '', () => { sheetOn('tray', T('looseNotes'), '', [$('trayList')], trayB); }); tearB.type = trayB.type = 'button';
  const tornFace = () => { const n = own() ? (tree().loose || []).length : 0; trayB.hidden = !n; trayB.textContent = T('looseNotes') + ' ' + n; tearB.hidden = !own() || !pad.value.trim(); if (sheet?.n.classList.contains('tray') && !n) sheetOff(); };
  // 속마음의 모양과 종류(look12.js): 넓은 화면의 notewide.js 와 같은 한 벌을 쓴다. 종류를 고르면 쓰는 칸의 색과 무늬가 바뀐다
  const shapeUi = { open: false }, shape9 = el('span', 'mkShapes'), kind9 = el('div', 'mkIn'), padBig = button('pkWide', '', () => openBig());
  shape9.setAttribute('role', 'group'); shape9.ariaLabel = T('r12_shapes'); padBig.type = 'button'; padBig.title = padBig.ariaLabel = T('writeBig');
  padBig.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/></svg>';
  async function openBig() { if (!can() || !(await put())) return; try { await ensureLook(); } catch { /* 큰 메모장은 모양 파일 없이도 연다 */ } NoteWide.openPad(now()?.momentKey); }
  function drawLook() {
    const x = tree(), m = now(), editable = can() && !!x && !!m && (mode === 'write' || mode === 'tree' && lie && tab === 'memo');
    shape9.hidden = padBig.hidden = !editable; kind9.hidden = true;
    if (!editable) return;
    if (!MemoLook) { void ensureLook().then(() => { if (mode && tree()) drawLook(); }, () => {}); return; }
    const st = MemoLook.of({ t: x, m }, shapeUi, pad.value.trim());
    shape9.replaceChildren(...MemoLook.shapes(st, () => { drawLook(); paintShapeMemo(); }));
    kind9.hidden = !shapeUi.open; kind9.replaceChildren(...(shapeUi.open ? [MemoLook.kinds(st, () => { drawLook(); paintShapeMemo(); })] : []));
    MemoLook.wear(note, st.now[0], st.now[1]);
  }
  const tools = el('span', 'pkNoteTools'); tools.append(stampB, shape9, padBig, tearB, trayB); foot.append(tools, done); note.append(times, pad, said, kind9, foot);
  let owed = '', late = 0, ticks = [], base = ''; const clock = (t) => cutTime(Math.max(0, Math.floor(t))), secNow = () => (a.screen.on ? a.screen.time : now()?.start || 0);
  // loan: 넓은 화면에서 쓰다 만 글. 폭이 바뀌어 넘어오면 끝줄에 얹어 보이고, 이어 쓰기 전에는 저장하지 않는다
  let loan = null; const lent = (m) => (loan && loan.k === m?.momentKey ? loan.text : ''), whole = (m) => [String(m.memo || ''), lent(m)].filter(Boolean).join('\n');
  function fill(m) { base = String(m.memo || ''); ticks = (m.ticks || []).map((x) => ({ ...x })); pad.value = whole(m); owed = ''; drawTimes(); }
  function drawTimes() { times.hidden = !ticks.length; times.replaceChildren(...[...ticks].sort((x, y) => x.t - y.t).map((x) => { const b = button('', clock(x.t), () => a.screen.on ? a.screen.seek(x.t) : play(), T('pt_toSec', { x: clock(x.t) })); b.type = 'button'; return b; })); }
  const drawStamp = () => { const s = clock(secNow()); if (stampB.dataset.t === s) return; stampB.dataset.t = s; stampB.replaceChildren(el('i'), T('pt_stamp', { x: s })); };
  // 글이 바뀌면 초는 그 줄을 따라다닌다(notewide.js 의 moved)
  function sync() { ticks = NoteWide.moved(base, pad.value, ticks); base = pad.value; drawTimes(); }
  function mark() { sync(); let s = pad.value, at = pad.selectionStart ?? s.length; const line = s.slice(0, at).split('\n').length - 1; ticks = [...ticks.filter((x) => x.line !== line), { line, t: Math.round(Math.max(0, secNow()) * 10) / 10 }]; owed = note.dataset.key; drawTimes(); pad.focus({ preventScroll: true }); clearTimeout(late); late = setTimeout(put, 1200); }
  async function put() {
    clearTimeout(late); if (!owed) return true; const k = owed, t = tree(), m = t?.moments.find((x) => x.momentKey === k); sync(); const text = base, l = text.trim() ? ticks : []; if (!m || String(m.memo || '') === text && JSON.stringify(m.ticks || []) === JSON.stringify(l)) { owed = ''; return true; } owed = ''; const fresh = !String(m.memo || '').trim() && !!text.trim();
    const ok = await Memo.put(t, m, text, l); if (!ok) { if (tree() !== t) return false; if (note.dataset.key === k) owed = k; LT.toast(T('pt_kept')); return false; } if (fresh) void import('/v51/look12.js').then((L) => L.first({ t, m }), () => {});      // 처음 쓴 속마음은 마지막에 고른 모양으로 남는다(넓은 트리 · 담기와 같은 값)
    if (tree() === t && mode !== 'write') a.repaint(); return true;
  }
  pad.oninput = () => { loan = null; owed = note.dataset.key; sync(); clearTimeout(late); late = setTimeout(put, 1200); tearB.hidden = !own() || !pad.value.trim(); drawLook(); }; pad.onblur = () => void put(); pad.onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing) { e.preventDefault(); done.click(); } }; addEventListener('pagehide', () => void put()); document.addEventListener('visibilitychange', () => { if (document.hidden) void put(); });
  // 댓글에 다는 초: 쓰기 시작한 때. ✕ 로 뺀다
  const sec = el('span'), secT = el('b'), secX = button('', '✕', () => { sec.dataset.off = '1'; secFace(); }, T('pt_noSec')); sec.id = 'pkSec'; secX.type = 'button'; sec.append(secT, secX); $('say').querySelector('.sayRow').prepend(sec); let secAt = -1;
  const secFace = () => { sec.hidden = !mode || mode !== 'write' && !lie || !!sec.dataset.off || TalkWide.aim === 'tree' || !a.screen.on && secAt < 0; secT.textContent = clock(secAt >= 0 ? secAt : secNow()); };
  $('sayText').addEventListener('input', () => { if ($('sayText').value && secAt < 0 && a.screen.on) secAt = secNow(); if (!$('sayText').value) { secAt = -1; } secFace(); });
  const saySec = () => !sec.hidden && secAt >= 0 && Number.isFinite(secAt) ? Math.round(Math.max(0, secAt) * 10) / 10 : null, saidIt = (sent = false) => { secAt = -1; delete sec.dataset.off; secFace(); if (sent && page.classList.contains('pkType')) $('sayText').blur(); };
  function lower() {
    const m = now(), n = own() ? Store.total(tree()) : m.comments || 0; name.textContent = T(own() ? 'pt_both' : 'comment') + (n ? ' ' + few(n) : ''); navN.textContent = (a.at + 1) + ' / ' + tree().moments.length; nP.disabled = a.beside(-1) < 0; nN.disabled = a.beside(1) < 0; pad.hidden = foot.hidden = !can(); said.hidden = can(); said.textContent = txt(m) || T('pt_noNote'); times.classList.toggle('gone', !can());
    if (note.dataset.key !== m.momentKey || note.dataset.tree !== idOf()) { void put(); note.dataset.key = m.momentKey; note.dataset.tree = idOf(); fill(m); secAt = -1; } else if (!owed && (document.activeElement === pad ? pad.value.trim() !== whole(m).trim() : pad.value !== whole(m))) fill(m); drawStamp(); secFace(); tornFace(); drawLook();
  }
  // 쓰는 동안 화면은 자판 위에 보이는 만큼만: 영상이 늘 위에 보인다
  const fit = () => { const vv = visualViewport, on = !!mode && !lie && page.classList.contains('pkType') && vv; if (on) { page.style.setProperty('inset', Math.round(vv.offsetTop) + 'px 0 auto 0', 'important'); page.style.setProperty('height', Math.round(vv.height) + 'px', 'important'); } else if (page.style.height) { page.style.removeProperty('inset'); page.style.removeProperty('height'); } place(); };
  visualViewport?.addEventListener('resize', fit); visualViewport?.addEventListener('scroll', fit); for (const [e, on] of [['focusin', true], ['focusout', false]]) page.addEventListener(e, (x) => { if (mode === 'write' && (x.target === pad || x.target.matches?.('#sayText,.talkInput'))) { page.classList.toggle('pkType', on); fit(); } });

  // 적는 중에 단추를 누르면 초점이 먼저 빠져 판이 움직이고 누름이 빗나간다. 누를 때까지 초점을 그대로 둔다
  page.addEventListener('mousedown', (e) => { if (page.classList.contains('pkType') && e.target.closest?.('button')) e.preventDefault(); });

  // ---------- 눕힌 휴대폰의 오른쪽 칸 ----------
  const tabs = el('nav'), TB = [mk('tree', T('pt_toTree'), '', () => side('tree')), mk('talk', T('pt_talk'), T('comment'), () => side('talk')), mk('memo', T('pt_memo'), '', () => side('memo'))], feelB = button('', '', () => pickFeel(feelB)); const growL = mk('full', '', T('pt_fullSay'), () => { if (!a.screen.on) play(); go('film'); }), wideB = mk('wide', '', T('fullView'), () => { wideL = !wideL; if (wideL && a.screen.on) a.screen.pause(); a.repaint(); }); let wideL = false; growL.id = 'pkGrowL'; wideB.id = 'pkWide'; tabs.id = 'pkTabs'; tabs.append(...TB); feelB.id = 'pkFeel'; feelB.type = 'button';
  function side(k) { hushWalk(); if (tab === 'memo') void put(); tab = k; a.side = k === 'talk' ? 'talk' : ''; a.repaint(); }
  function paintLie() {
    if (tab === 'talk' && !a.side) tab = 'tree'; if (tab !== 'tree') wideL = false; page.classList.toggle('pkWideL', wideL); wideB.setAttribute('aria-pressed', String(wideL)); $('treeOpen').title = $('treeOpen').textContent; $('seeShape').title = $('seeShape').textContent; const m = now(), k = mood(m), c = m.comments || 0; TB[1].hidden = $('say').hidden; TB[1].lastChild.textContent = few(c) || T('pt_talk'); TB[2].hidden = !can() && !txt(m); TB.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === tab))); page.dataset.tab = tab;
    feelB.hidden = !can() && k > 4; feelB.disabled = !can(); feelB.style.setProperty('--c', k < 5 ? tints[k] : 'var(--ink)'); feelB.classList.toggle('none', k > 4); if (k < 5) feelB.replaceChildren(el('i'), feelWord(m)); else { feelB.replaceChildren(el('i')); feelB.firstChild.innerHTML = svg(PIC.smile); } feelB.ariaLabel = T('feelPick') + (k < 5 ? '. ' + feelWord(m) : '');
  }

  // ---------- 키우고 줄이기: 두 손가락 · 단추. 나무 · 꽃 나무 · 밤 덩굴 · LP · 영상 벽은 제 것이 있다 ----------
  const OWNZ = new Set(['love', 'bloom', 'vine', 'lp', 'wall']), Z = { x: 0, y: 0, z: 1 }, zoom = el('div'), zn = button('', '100%', () => zoomTo(1), T('fit')); zoom.id = 'pkZoom'; zoom.append(button('', '−', () => zoomTo(Z.z / 1.3), T('zoomOut')), zn, button('', '＋', () => zoomTo(Z.z * 1.3), T('zoomIn'))); for (const b of zoom.children) b.type = 'button';
  const canZoom = () => mode === 'tree' && !lie && cine() && !OWNZ.has(kind()) && !Detail.open;
  function zap() { const W = host.clientWidth, H = host.clientHeight; if (Z.z <= 1) { Z.x = (W - W * Z.z) / 2; Z.y = (H - H * Z.z) / 2; } else bounds(Z, W, H); host.style.transform = Math.abs(Z.z - 1) < 0.005 ? '' : css(Z); host.style.touchAction = Z.z > 1.02 ? 'none' : ''; zn.textContent = Math.round(Z.z * 100) + '%'; }
  function zoomTo(n, cx = host.clientWidth / 2, cy = host.clientHeight / 2) { n = Math.min(4, Math.max(0.6, n)); if (Math.abs(n - 1) < 0.04) n = 1; const k = n / Z.z; Z.x = cx - (cx - Z.x) * k; Z.y = cy - (cy - Z.y) * k; Z.z = n; zap(); }
  const zoomOff = () => { Z.x = Z.y = 0; Z.z = 1; host.style.touchAction = ''; host.style.transform = ''; zn.textContent = '100%'; };
  {
    const tips = new Map(); let far = 0, pull = null; const at = (x, y) => { const o = area(); return [x - o.left, y - o.top]; };
    host.addEventListener('pointerdown', (e) => { pull = null; if (!canZoom() || e.button) return; if (e.pointerType === 'touch') { if (e.isPrimary) tips.clear(); tips.set(e.pointerId, e); if (tips.size === 2) { const [p, q] = [...tips.values()]; far = Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY); return; } } const node = e.composedPath().some((n) => n.matches?.('.node,.sc-bud,.roadOne,[data-pick],.memo,.ties *')); if (Z.z <= 1.02 || node && (e.pointerType === 'mouse' || kind() === 'board') && own()) return; pull = { id: e.pointerId, x: e.clientX, y: e.clientY, zx: Z.x, zy: Z.y, t: performance.now(), on: false }; }, true);
    host.addEventListener('pointermove', (e) => { if (tips.has(e.pointerId)) { tips.set(e.pointerId, e); if (tips.size === 2 && canZoom()) { const [p, q] = [...tips.values()], d = Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY); if (far) zoomTo(Z.z * d / far, ...at((p.clientX + q.clientX) / 2, (p.clientY + q.clientY) / 2)); far = d; pull = null; hushTap(host); return; } } if (!pull || pull.id !== e.pointerId) return; const dx = e.clientX - pull.x, dy = e.clientY - pull.y; if (!pull.on) { if (Math.hypot(dx, dy) < 8) return; if (performance.now() - pull.t > 330 && e.pointerType === 'touch' || document.querySelector('.lifted-card')) { pull = null; return; } pull.on = true; try { host.setPointerCapture(e.pointerId); } catch { /* 이미 뗐다 */ } } Z.x = pull.zx + dx; Z.y = pull.zy + dy; zap(); }, true);
    for (const k of ['pointerup', 'pointercancel']) host.addEventListener(k, (e) => { tips.delete(e.pointerId); far = 0; if (pull?.on) hushTap(host); pull = null; }, true);
    host.addEventListener('touchmove', (e) => { if (e.touches.length > 1 && canZoom()) e.preventDefault(); }, { passive: false });
  }
  // ---------- 영상 아래를 옆으로 밀면 넘어간다. 회전 카드와 조각상은 손을 그대로 넘겨받아 돈다 ----------
  {
    let q = null, slid = 0;
    panel.addEventListener('pointerdown', (e) => { q = null; if (!mode || lie || mode === 'write' || mode === 'film' || e.button || e.target.closest?.('#pkBar,#pkFilm,#pkPop,#pkZoom,.pcBack,.pcFeel,#pkMemo') || mode !== 'story' && !e.target.closest?.('#pkFeed')) return; q = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false }; }, true);
    panel.addEventListener('pointermove', (e) => { if (!q || e.pointerId !== q.id || q.on) return; if (Math.hypot(e.clientX - q.x, e.clientY - q.y) < 9) return; slid = performance.now() + 4e3; const to = mode !== 'story' && (kind() === 'index' || kind() === 'statue') ? host.lime?.el?.querySelector('.canvas') : null; if (to) { const s = q; q = null; to.dispatchEvent(new PointerEvent('pointerdown', { pointerId: s.id, clientX: s.x, clientY: s.y, button: 0, buttons: 1, pointerType: e.pointerType, isPrimary: true, bubbles: true })); return; } q.on = true; }, true);
    const end = (e) => { if (slid) slid = performance.now() + 260; if (!q || e.pointerId !== q.id) return; const { on, x, y } = q; q = null; const dx = e.clientX - x; if (on && e.type === 'pointerup' && Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(e.clientY - y)) turn(dx < 0 ? 1 : -1); };
    addEventListener('pointerup', end, true); addEventListener('pointercancel', end, true);
    panel.addEventListener('click', (e) => { if (!e.isTrusted) return; if (slid && performance.now() < slid && !e.target.closest?.('#pkBar,#pkFilm,#pkPop')) { e.stopPropagation(); e.preventDefault(); } slid = 0; }, true);
  }

  // ---------- 화면 바꾸기. 뒤로 가기는 한 겹씩 ----------
  // 이야기 · 크게 · 쓰기는 기록 한 칸씩을 쓴다. 닫는 단추와 뒤로 가기는 같은 길이다.
  // ⋯ 메뉴가 쓰던 칸이 맨 위에 남아 있으면(tree.js 가 곧 거둔다) 그 칸을 이어 쓴다: 거두는 뒤로 가기가 새로 연 화면을 되돌리지 않는다
  const step1 = (pk) => { const { momentMenu, ...st } = history.state || {}; history[momentMenu ? 'replaceState' : 'pushState']({ ...st, inside: true, pk }, '', location.href); };
  function go(to, { pen = false } = {}) {
    popShut(); sheetOff(); fold(); if (!mode || !tree()) return; hushWalk(); if (lie && to === 'write') { side(pen ? 'memo' : 'talk'); return; }
    if (to !== mode) { if (DEPTH[to] > DEPTH[mode]) step1(to); else history.replaceState({ ...history.state, inside: true, pk: to }, '', location.href); set(to); }
    if (to === 'write') { void ensureLook().then(() => { if (mode === 'write') drawLook(); }, () => {}); setTimeout(() => soon(900, walkWhere()), 0); }
    if (to === 'write' && pen && can()) pad.focus({ preventScroll: true });
  }
  function up() { if (mode === 'write') void put(); if (history.state?.pk === mode) history.back(); else set('tree'); }
  function set(to) {
    if (!mode || to === mode) return; hushWalk(); const from = mode; mode = to; popShut(); sheetOff(); page.classList.remove('pkType'); was = null; if (from === 'write') { void put(); a.side = ''; fit(); } if (to === 'write') a.side = 'talk';
    if (to === 'tree' && (lie ? wideL : cine() || !CAST.has(kind()))) { a.halt(); away(from === 'story'); }
    if (from === 'story' && to !== 'story') cineOn(false); if (to === 'story') { zoomOff(); if (from !== 'tree') seenAt = -1; } black.hidden = to !== 'film'; dress(); a.repaint(); if (to === 'film') v.shut.focus({ preventScroll: true }); else if (from === 'film' && document.activeElement === document.body) (v.full.hidden ? v.shut : v.full).focus({ preventScroll: true });
  }
  addEventListener('popstate', () => { if (mode && !page.hidden && tree()) { const k = history.state?.pk; set(DEPTH[k] >= 0 ? k : 'tree'); } });
  $('treeBack').addEventListener('click', (e) => { if (mode && mode !== 'tree') { e.stopImmediatePropagation(); e.preventDefault(); up(); } }, true);
  // 튼다고 정해진 때(tree.js 의 pick): 다가가거나, 모양 안이면 그 자리에서, 재생목록과 큰 지도에서는 크게
  function start() { if (!mode || mode !== 'tree') return; hushWalk(); if (lie) { if (wideL || Detail.open) go('film'); return; } popShut(); if (Detail.open || !cine() && !CAST.has(kind())) go('film'); else if (cine()) go('story'); }
  function dress() {
    const c = page.classList, w = mode === 'write' && !lie; c.toggle('pkInn', !!mode && !lie && !w); c.toggle('pocket', w); { const was = c.contains('pkLie'); c.toggle('pkLie', !!mode && lie); if (was !== c.contains('pkLie')) TreeWide.care(); } c.toggle('pkFull', mode === 'film'); c.toggle('pkOwn', !!mode && own()); c.toggle('pkPad', !!mode && can()); c.toggle('pkCast', !!mode && CAST.has(kind())); document.documentElement.classList.toggle('pkOnly', !!mode);
    if (mode && bar.parentNode !== (mode === 'film' ? black : panel)) (mode === 'film' ? black : panel).append(bar); if (popB.parentNode !== (mode === 'film' ? black : panel)) (mode === 'film' ? black : panel).append(popB); if (mode) page.dataset.pkkind = kind(); else { delete page.dataset.pkkind; delete page.dataset.tab; }
  }
  // tree.js 가 다시 그릴 때마다
  function paint() {
    const t = tree(), ok = fits(t); if (!ok) { off(); return; } const l = flat.matches, id = idOf();
    if (!mode) { mode = 'tree'; lie = l; key = ''; run(); } if (l !== lie) { lie = l; was = null; if (lie) { if (mode === 'story' || mode === 'write') { const pen = mode === 'write'; away(false); mode = 'tree'; if (pen) { tab = 'talk'; a.side = 'talk'; } } } else { tab = 'tree'; if (a.side) { a.side = ''; mode = 'write'; step1('write'); } else if (a.screen.on && cine()) { mode = 'story'; step1('story'); } } }
    if (id !== key) { key = id; if (mode !== 'tree') { away(false); mode = 'tree'; } if (DEPTH[history.state?.pk] > 0) history.replaceState({ ...history.state, pk: 'tree' }, '', location.href); tab = 'tree'; zoomOff(); demo = ''; lines = []; feedNew(); touched = false; greet(id); }
    if (mode === 'story' && !cine()) { mode = CAST.has(kind()) ? 'tree' : 'film'; history.replaceState({ ...history.state, pk: mode }, '', location.href); away(false); black.hidden = mode !== 'film'; } else if (mode === 'tree' && !lie && cine() && a.screen.on && a.screen.playing() && !Detail.open) { mode = 'story'; step1('story'); }
    if (seenKind && seenKind !== kind()) { zoomOff(); if (mode === 'story') seenAt = -1; } seenKind = kind();
    dress(); if ($('treeShape').previousSibling !== null && order.parentNode !== panel) panel.append(stand, feed, none, zoom, order, bar, hintB); black.hidden = mode !== 'film';
    paintTop(); paintOrder(); paintBar(); face(); lower(); if (lie) paintLie(); zoom.hidden = !canZoom();
    requestAnimationFrame(inShape); if (mode === 'story') { if (seenAt !== a.at || stand.hidden) requestAnimationFrame(() => requestAnimationFrame(follow)); } place();
  }
  // 남의 트리는 누를 때까지 기다린다. 기억조각상·영상 벽과 내 트리의 모양 안 재생은 전처럼 소리 없이 시작한다.
  function greet(id) {
    setTimeout(() => { if (mode === 'tree' && idOf() === id && readLocal('walk.ph.tree') !== '1') guide(); }, 1200);
    if (!own() && tree().key && !tree().shelf && !tree().mix && !tree().play && (!now()?.kind || now().kind === 'youtube') && !['statue', 'wall'].includes(kind())) return;
    const okay = () => idOf() === id && mode === 'tree' && !lie && !page.hidden && !document.hidden && !a.screen.on && !a.autoOff() && !now()?.out && !Detail.open && !sheet && !document.querySelector('dialog[open],#shapeMenu:not([hidden]),#momentMenu:not([hidden])');
    if (CAST.has(kind()) || kind() === 'wall') { setTimeout(() => { if (okay() && (kind() === 'wall' || spotOf()) && (kind() !== 'shelf' || readLocal('auto') !== '0')) a.glide(); }, 400); return; }
    if (own() || tree().mix || !cine() || kind() === 'wall' || tree().moments.length < 2) return; const go1 = () => { if (document.querySelector('.ltWalk')) { touched = false; setTimeout(go1, 500); return; } if (!touched && okay()) a.glide(); }; setTimeout(go1, 2300);
  }
  addEventListener('pointerdown', () => { touched = true; }, true);
  function off() { if (!mode) return; void put(); pad.value = base = ''; ticks = []; loan = null; note.dataset.key = ''; said.textContent = memo.textContent = ''; times.replaceChildren(); open.replaceChildren(); feed.replaceChildren(); lines = []; popShut();      // 떠나면 앞 트리의 글을 남기지 않는다(회원이 바뀔 때도)
    sheetOff(); fold(); away(false); zoomOff(); mode = ''; lie = false; key = ''; tab = 'tree'; lit = false; veiled = 0; was = null; stand.hidden = feed.hidden = none.hidden = hintB.hidden = card.hidden = black.hidden = true; a.side = ''; page.classList.remove('pkType', 'pkOn', 'pkCine', 'pkWideL'); wideL = false; fit(); dress(); for (const n of [stand, feed, none, zoom, order, bar, hintB, popB]) n.remove(); }
  // 다 봤다: 트리 전체로 물러난다
  function end() { if (mode !== 'story' && mode !== 'film') return false; setTimeout(() => { if (mode === 'story' || mode === 'film') { up(); setTimeout(() => LT.toast(T('pt_end')), 600); } }, 300); return true; }

  { let open1 = () => {}; $('treeRanges').addEventListener('toggle', (e) => { open1(); open1 = () => {}; if (mode && e.newState === 'open') open1 = veil($('treeRanges')); }); }
  // 두 줄로도 다 안 보이는 이름은 먼저 전부 펴 보이고, 한 번 더 누르면 고친다
  $('treeName').addEventListener('click', (e) => { const n = $('treeName'); if (!mode || lie) return; if (!n.classList.contains('all') && n.scrollHeight > n.clientHeight + 2) { n.classList.add('all'); e.stopImmediatePropagation(); } else n.classList.remove('all'); }, true); addEventListener('pointerdown', (e) => { if (e.target !== $('treeName')) $('treeName').classList.remove('all'); }, true);
  $('treeCare').title = $('treeCare').ariaLabel = T('cr_treeMenu');
  page.append(hole, head, note, card, black); $('seeTop').prepend(tabs); $('seeTop').append(wideB); $('seg').append(growL); $('seeTurn').after(feelB); panel.append(popB);
  setInterval(stream, 210); setInterval(roam, 4600); setInterval(beat, 1000); setInterval(() => { if (!mode || page.hidden) return; drawStamp(); if (secAt < 0) secFace(); const on = mode === 'film' || mode === 'story' || a.screen.on; if (on !== wasOn) paintBar(); }, 300);
  addEventListener('resize', () => { was = null; if (mode) { place(); if (mode === 'story') face(); } });
  for (const q of [slim, flat]) q.addEventListener('change', () => { if (tree()) a.repaint(); });
  document.addEventListener('ltvolume', () => { if (mode && tree()) paintBar(); });
  // 모양 안의 띠(회전 카드의 속마음 · 첫 댓글)가 누르는 길: 디자인 11판의 Pocket.say · Paper.read 자리
  globalThis.Pocket51 = { shelfOpened() { const id = idOf(), k = now()?.momentKey; setTimeout(() => { if (mode === 'tree' && !lie && kind() === 'shelf' && idOf() === id && now()?.momentKey === k && root().querySelector('.obPhone') && !a.screen.on && readLocal('auto') !== '0' && !a.autoOff() && !document.hidden && !page.hidden && !document.querySelector('dialog[open],.ltWalk')) a.glide(); }, 80); }, say: () => { if (mode) go('write'); }, memo: () => { if (mode) go('write', { pen: !txt(now()) }); }, words: Lang.now === 'ko' ? SHAPE_WORDS : {} };
  return {
    fits, cast, paint, start, end, talk, veil, off, saySec, saidIt, more, shape: v.shape, go, sorter, learn: () => guide(true), word(v) { if (v === undefined) return lent(now()); loan = v ? { k: now()?.momentKey, text: v } : null; if (now() && !owed) fill(now()); return v; }, get mode() { return mode; }, get on() { return !!mode; }, get lie() { return lie; }, get writing() { return !!mode && (!!owed || document.activeElement === pad && !!pad.value.trim()); },
    escape() { if (sheet) sheetOff(true); else if (!popB.hidden) popShut(true); else if (!open.hidden) fold(true); else if (mode && mode !== 'tree') up(); else return false; return true; }
  };
}
