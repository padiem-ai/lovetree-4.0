// 영상으로 대사 맞히기(디자인 12판 next/). 주소는 /v51/quiz/ (고르기), ?p=mudo (바로 시작), 친구가 보낸 판은 ?p=mudo&q=문제 번호.…&s=맞힌 수&n=별명.
//   영상이 말 바로 앞에서 멈추면 넷 중에 고르고, 고르면 이어서 진짜 말이 나온다. 재생기는 공식 재생기 하나이고 그 위에는 아무것도 올리지 않는다.
//   문제(mudo.json): v 영상 · s 시작 · p 멈춤 · e 끝 · w 누구 · b 앞말 · a 진짜 말 · x 틀린 말 셋 · c 상황 · q 묻는 말 · g 맞힌 뒤 한마디 · lv 난이도. 번호는 줄의 차례라 줄은 뒤에만 보탠다.
//   서버에는 아무것도 보내지 않는다. 최근에 낸 번호만 이 기기에 남는다.
import { leaveBy } from '../goback.js';

const N = 7, PACK = 'mudo', SEEN = 'lt72.next.mudoseen';
const $ = (s) => document.querySelector(s), G = $('#g'), TOP = $('#popH'), pickButton = TOP.querySelector('button');
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; if (t === 'button') e.type = 'button'; return e; };
const button = (c, x, act) => { const b = el('button', c, x); b.onclick = act; return b; };
const img = (src) => { const i = el('img'); i.alt = ''; i.src = src; return i; };
const still = (id) => img('https://i.ytimg.com/vi/' + id + '/hq2.jpg');
const mix = (list) => { const l = list.slice(); for (let i = l.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
const Q = new URLSearchParams(location.search), asked = Q.has('p') || Q.has('q');
const sent = ['q', 's', 'a', 'm'].some((k) => Q.has(k));
let DB = [], run = null, Y = null, API = null, ready = false, watching = 0, slow = 0, sayT = 0;

const say = (t) => { $('#msg').textContent = t; clearTimeout(sayT); sayT = setTimeout(() => { $('#msg').textContent = ''; }, 2400); };
const seen = () => { try { const v = JSON.parse(localStorage.getItem(SEEN)); return Array.isArray(v) ? v : []; } catch { return []; } };
const keepSeen = (list) => { try { localStorage.setItem(SEEN, JSON.stringify(seen().concat(list).slice(-30))); } catch { /* 저장할 수 없는 브라우저 */ } };
const id = (x) => DB.indexOf(x).toString(36);

function screen(c) { const s = el('section', c); G.replaceChildren(s); scrollTo(0, 0); return s; }
function head() { pickButton.hidden = !asked || sent || !!G.querySelector('.home'); }

// ---------- 그림 단추(12판의 그림 그대로) ----------
const ICON = { again: 'M19.500 12a7.500 7.500 0 1 1-2.300-5.400M19.500 3.500V7.500h-4', plus: 'M12 5v14M5 12h14' };
function icon(kind, name, act) {
  const b = button('ic9 ' + kind, '', act), NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
  b.setAttribute('aria-label', name); b.dataset.n9 = name; svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); path.setAttribute('d', ICON[kind]); svg.append(path); b.append(svg); return b;
}

// ---------- 고르기 ----------
function picker() {
  const s = screen('home hub'), g = el('div', 'packs');
  s.append(el('p', 'lead', '할 때마다 새 문제가 나와. 맞았는지는 영상이 알려 줄 거야'), g);
  for (const [name, line, pic, to] of [
    ['무도학 시험', '학사, 석사, 박사. 너는?', 'iQiPDnlRQuE', '/v51/quiz/?p=mudo'],
    ['이 말, 누가 했을까?', '말만 보고 누군지 맞혀 봐', 'WjLWZqvr8sQ', '/v51/pal/?m=who']
  ]) {
    const b = button('pack', '', () => location.assign(to));
    b.append(still(pic), el('b', '', name), el('small', '', line)); g.append(b);
  }
  head();
}

// ---------- 첫 화면 ----------
// 같은 영상은 한 판에 둘까지, 최근에 낸 것은 뒤로
function draw() {
  const count = {}, old = seen(), out = [];
  const list = mix(DB).sort((a, b) => old.indexOf(id(a)) - old.indexOf(id(b)) || (a.lv === 3) - (b.lv === 3));
  for (const x of list) { count[x.v] = (count[x.v] || 0) + 1; if (out.length < N && count[x.v] <= 2) out.push(x); }
  return mix(out);
}
// 받은 도전장. 주소의 값은 모양과 길이를 본 것만 쓰고, 셋이 안 되면 보통 때의 첫 화면이다
function dare() {
  const q = Q.get('q') || '';
  if (!/^[0-9a-z]{1,3}(\.[0-9a-z]{1,3}){2,19}$/.test(q)) return null;
  const list = [...new Set(q.split('.').map((x) => DB[parseInt(x, 36)]))].filter(Boolean), s = Q.get('s') || '';
  if (list.length < 3) return null;
  return { list, hit: Math.min(list.length, /^\d{1,2}$/.test(s) ? Number(s) : 0), name: (Q.get('n') || '').trim().slice(0, 12) };
}
function home() {
  kill();
  const s = screen('home hero9'), d = dare(), shots = el('div', 'shots'), m = el('div', 'modes'), videos = new Set();
  for (const x of mix(DB)) { if (videos.size < 3 && !videos.has(x.v)) { videos.add(x.v); shots.append(still(x.v)); } }
  s.append(shots, el('h1', '', d ? '그다음 대사는?' : '무도학 시험'));
  if (d) s.append(el('p', 'dare', (d.name || '친구') + '는 ' + d.list.length + '문제 가운데 ' + d.hit + '개 맞혔대. 너는?'));
  s.append(el('p', 'lead', d ? '영상이 딱 멈추면, 그다음에 뭐라고 했을까?' : '무도로 토요일을 보낸 사람만 들어오세요'));
  m.append(button('big', d ? '받아 줄게' : '일곱 문제 시작', () => start(d ? d.list : draw(), d))); s.append(m); head();
}

// ---------- 문제 ----------
function api() {
  return API || (API = new Promise((ok) => {
    if (window.YT?.Player) { ok(); return; }
    window.onYouTubeIframeAPIReady = ok;
    const s = el('script'); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = () => { API = null; say('영상을 불러오지 못했어. 잠시 뒤에 다시 해 줘'); }; document.head.append(s);
  }));
}
function kill() { clearInterval(watching); clearTimeout(slow); if (Y) { try { Y.destroy(); } catch { /* 이미 닫힘 */ } Y = null; } }
// 저절로 켜지는 자막에는 답이 적혀 있다. 영상이 바뀔 때마다 처음에만 끄고, 그 뒤에 켜는 것은 그대로 둔다
let captionsOff = '';
function quiet(p) {
  let v = ''; try { v = p.getVideoData().video_id || ''; } catch { return; }
  if (captionsOff === v) return; captionsOff = v;
  const off = () => { for (const m of ['captions', 'cc']) { try { p.unloadModule?.(m); } catch { /* 자막 없음 */ } } };
  off(); for (const t of [250, 700, 1400]) setTimeout(off, t);
}
function start(list, d) { run = { list: list.slice(), d, i: 0, hit: 0, row: 0, by: {} }; keepSeen(list.map(id)); frame(); }
// 재생기는 한 판 내내 하나를 쓴다. 다음 문제는 그 자리에 싣는다
let box = null;
function frame() {
  kill(); ready = false; captionsOff = '';
  const s = screen('ask'), tv = el('div', 'tv'), hole = el('div'); tv.append(hole); box = el('div', 'side'); s.append(tv, box);
  void api().then(() => {
    if (!hole.isConnected) return;
    const x = run.list[run.i];
    Y = new YT.Player(hole, { width: '100%', height: '100%', videoId: x.v, playerVars: { autoplay: 1, playsinline: 1, rel: 0, start: Math.floor(x.s), origin: location.origin }, events: {
      onReady: () => { ready = true; try { Y.setVolume(60); Y.playVideo(); } catch { /* 손님이 눌러서 튼다 */ } },
      onStateChange: (e) => { if (e.data === 1 || e.data === 3) quiet(e.target); },
      onError: () => { say('이 영상은 지금 안 나와. 다음 걸로 갈게'); next(true); } } });
  });
  step();
}
function step(load) {
  const x = run.list[run.i], top = el('div', 'top'), bar = el('div', 'bar'), fill = el('i'), pre = el('p', 'pre'), opts = el('div', 'opts wait'), q = el('p', 'q', '잘 듣고 있어 봐'), foot = el('div');
  const when = el('div', 'when9'), track = el('div', 'wb9'), told = el('small', '', '곧 문제가 나와'), last = run.i + 1 >= run.list.length;
  let done = false, stopped = false;
  fill.style.width = run.i / run.list.length * 100 + '%'; bar.append(fill);
  top.append(el('span', '', (run.i + 1) + ' / ' + run.list.length), bar, el('span', '', run.hit + '개'));
  pre.append(el('small', '', x.w), x.c);
  track.append(el('i'), el('u')); when.append(track, told);
  foot.append(button('line', '이 문제 넘기기', () => { if (!done) next(true); }));
  box.replaceChildren(top, pre, when, q, opts, foot); box.scrollTop = 0; head();
  const count = (t) => {
    const all = Math.max(0.5, x.p - x.s), left = Math.max(0, x.p - t);
    track.firstChild.style.width = Math.min(100, Math.max(0, (t - x.s) / all * 100)) + '%';
    told.textContent = left > 0.4 ? '문제까지 ' + Math.ceil(left) + '초' : '지금이야. 골라 봐';
    when.classList.toggle('now', left <= 0.4);
  };
  const choose = (b, text) => {
    if (done) return; done = true;
    const ok = text === x.a;
    if (ok) { run.hit += 1; run.by[x.w] = (run.by[x.w] || 0) + 1; }
    run.row = ok ? run.row + 1 : 0;
    opts.classList.add('done');
    for (const n of opts.children) { n.disabled = true; if (n.textContent === x.a) n.classList.add('yes'); }
    if (!ok) b.classList.add('no');
    q.textContent = ok ? '맞았어!' : '이거였어';
    when.remove();
    const left = run.list.length - run.i - 1, tell = el('div', 'pal tell9'), words = el('p', '', ok ? x.g : x.w + ', 진짜로 이렇게 말했어. 들어 봐');
    words.prepend(el('b', 'pt9', (ok ? run.row > 1 ? run.row + '번 연속이야. ' : '' : '아깝다! ') + '지금 ' + run.hit + '개, ' + (left ? left + '문제 남았어' : '이게 마지막이야')));
    tell.append(img(ok ? '/v5/lemon/glasses-wow.webp' : '/v51/pal/rewind-hi.webp'), words);
    const act = el('div', 'act'), go = button('big', last ? '몇 개 맞혔지?' : '다음', () => next());
    act.append(go,
      icon('again', '다시 듣기', () => { try { Y.seekTo(x.s, true); Y.playVideo(); } catch { /* 재생기가 아직 */ } watch(x.e); }),
      icon('plus', '이 순간 담기', () => window.open('/v51/?link=' + encodeURIComponent('https://youtu.be/' + x.v + '?t=' + Math.floor(x.s)), '_blank')));
    foot.replaceChildren(tell, act); if (innerWidth > 900) go.focus();
    try { Y.playVideo(); } catch { /* 재생기가 아직 */ }
    watch(x.e);
  };
  for (const text of mix([x.a, ...x.x])) { const b = button('', text, () => choose(b, text)); b.disabled = true; opts.append(b); }
  const ask = () => {
    if (stopped) return; stopped = true;
    opts.classList.remove('wait'); for (const b of opts.children) b.disabled = false;
    q.textContent = x.q || '그다음 대사는?';
    if (x.b) pre.replaceChildren(el('small', '', '방금'), '“' + x.b.replace(/ \/ /g, '” “') + '”');
  };
  if ((run.i || load) && ready) { try { Y.loadVideoById({ videoId: x.v, startSeconds: x.s }); } catch { /* 재생기가 아직 */ } }
  watch(x.p, ask, count);
  // 폰에서 저절로 틀지 못하면 눌러 달라고 말한다
  clearTimeout(slow); slow = setTimeout(() => {
    if (stopped || !G.contains(opts)) return;
    q.textContent = '화면을 눌러 틀어 줘';
    const skip = button('line', '다른 문제로', () => next(true)); foot.replaceChildren(skip);
    const wait = setInterval(() => {
      let state = 0; try { state = Y.getPlayerState(); } catch { /* 재생기가 아직 */ }
      if (!skip.isConnected) { clearInterval(wait); return; }
      if (state === 1) { clearInterval(wait); skip.remove(); q.textContent = '잘 듣고 있어 봐'; }
    }, 400);
  }, 7000);
}
// 그 초가 되면 멈춘다
function watch(at, then, count) {
  clearInterval(watching);
  let off = 0; const x = run.list[run.i];
  watching = setInterval(() => {
    if (!Y || !ready) return;
    let t = -1, state = -9, v = '';
    try { t = Y.getCurrentTime(); state = Y.getPlayerState(); v = Y.getVideoData().video_id; } catch { /* 재생기가 아직 */ }
    if (v && v !== x.v || state !== 1) return;
    if (t < x.s - 3 || t > x.e + 4) { off += 1; if (off > 25) { off = 0; try { Y.seekTo(x.s, true); } catch { /* 재생기가 아직 */ } } return; }
    count?.(t);
    if (t >= at) { clearInterval(watching); try { Y.pauseVideo(); } catch { /* 재생기가 아직 */ } then?.(); }
  }, 50);
}
function next(skip) {
  if (skip) {
    run.list.splice(run.i, 1);
    if (run.i >= run.list.length) { if (run.list.length) end(); else home(); return; }
    step(true); return;
  }
  run.i += 1; if (run.i >= run.list.length) end(); else step();
}

// ---------- 끝 ----------
function end() {
  kill();
  const s = screen('end'), n = run.list.length, h = run.hit, d = run.d, rate = h / n;
  const fan = Object.keys(run.by).sort((a, b) => run.by[b] - run.by[a])[0] || '';
  const me = '너는 ' + (rate === 1 ? '마음까지 듣는 사람' : rate >= 0.7 ? '한마디면 아는 사람' : rate >= 0.4 ? '느낌으로 아는 사람' : '말보다 얼굴 먼저 보는 사람');
  const score = el('p', 'score', String(h)); score.append(el('em', '', ' / ' + n));
  s.append(el('h1', '', d ? h > d.hit ? '내가 이겼다!' : h === d.hit ? '비겼네' : (d.name || '친구') + '한테 졌다' : me), score, el('p', 'lead', (fan ? fan + ' 말은 특히 잘 듣네. ' : '') + '다시 하면 새 문제가 나와'));
  const url = location.origin + '/v51/quiz/?p=' + PACK + '&q=' + run.list.map(id).join('.') + '&s=' + h, text = '그다음 대사는? 나는 ' + n + '문제 가운데 ' + h + '개 맞혔어. 너는?';
  const m = el('div', 'modes');
  m.append(button('big', h === n ? '한 판 더' : '다시 도전', () => start(draw())), button('line', '친구에게 도전', () => {
    if (navigator.share && matchMedia('(pointer:coarse)').matches) { navigator.share({ title: '그다음 대사는?', text, url }).catch(() => {}); return; }
    Promise.resolve().then(() => navigator.clipboard.writeText(text + '\n' + url)).then(() => say('복사했어. 친구한테 붙여넣어'), () => say('링크를 복사하지 못했어'));
  }));
  s.append(m); head();
}

// ---------- 시작 ----------
const pack = asked ? ['#ffd27a', '무도학 시험'] : ['#ffe79a', '영상으로 대사 맞히기'];
document.documentElement.style.setProperty('--pop', pack[0]); TOP.querySelector('b').textContent = pack[1]; document.title = pack[1] + ' · 러브트리';
leaveBy($('#out'), '/v51/play');
pickButton.onclick = () => { location.hash = 'pick'; location.reload(); };

async function open() {
  if (!asked) { picker(); return; }
  try {
    const got = await fetch('/v51/quiz/mudo.json').then((r) => r.ok ? r.json() : Promise.reject(new Error(r.status)));
    DB = got.map((x) => ({ ...x, e: Math.max(x.e || 0, x.p + 16) }));
  } catch {
    const s = screen('home'); s.append(el('p', 'lead', '문제를 불러오지 못했어'), button('big', '다시 해 보기', () => { void open(); })); return;
  }
  // 보통은 첫 화면에서 한 번 더 누르지 않고 바로 시작한다. 친구가 보낸 판과 [고르기]로 온 때는 첫 화면을 보여 준다
  if (!sent && location.hash !== '#pick') start(draw()); else home();
}
void open();
