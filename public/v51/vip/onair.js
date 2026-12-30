// 러브트리 방송국: 러비가 고른 카메라 차례를 방송으로 내보내고, 다른 러비가 보고 공감하고 가져와서 고친다.
//   영상이 아니라 "노래 몇 초에 어느 카메라"만 오간다. 다음 공연 투표와 요청, 내가 신청한 직캠도 여기에 있다.
import { VW, dress, lang, ready } from './words.js';
import { first } from './member.js';
import { call, gone, named, open, why } from './post9.js';
import { $, code, el, guide, json, longest, nameOf, parse, pic, seg, shows, stageOf } from './cut9.js';
import { demo, steps } from './how9.js';

window.VW = VW;
if (ready) document.documentElement.lang = lang;
dress();
const LIST = '/v51/vip/?list=1', FACE = /^(wave|heart|sleep|laugh|glasses|phones|rewind)$/, Q = new URLSearchParams(location.search);
const NAME = { wave: VW('says1'), heart: VW('says2'), sleep: VW('says3'), laugh: VW('says4'), glasses: VW('says5'), phones: VW('says6'), rewind: VW('says7') };
const face = (who) => { const i = el('img'); i.src = '/v51/agent/pal/' + who + '-pd.webp'; i.alt = ''; return i; };
let L = [], bad = false, loaded = false, rows = [], how = 'new', team = '', shown = 12, timer = 0;
const say = (x) => { $('msg').textContent = x; $('msg').className = 'on'; clearTimeout(timer); timer = setTimeout(() => { $('msg').className = ''; }, 3200); };
const fail = (e) => say(e.code === 'too_many_picks' ? VW('air2') : why(e, VW('air3'), VW('air4')));

// ---------- 방송 한 장 ----------
// x: {who, title, cut, id?, mine?, hearts?, hearted?}  캐릭터의 방송에는 번호도 공감도 없다
function card(x, S, p, who) {
  const o = el('article', 'card'), shot = el('a', 'pic'), top = longest(p), cut = 'cut=' + S.자리들[0].id + '&c=' + code(p), d = el('div', 'tx'), by = el('p', 'by'), r = el('div', 'row'), go = el('a', 'see', VW('air5')), fix = el('a', 'fix', VW('air6'));
  if (x.id) o.dataset.id = x.id;
  shot.href = go.href = '/v51/vip/?' + cut + '&by=' + encodeURIComponent(x.who.replace(/[<>]/g, '').slice(0, 10)) + (x.id && !x.mine ? '&cast=' + x.id : '');
  shot.style.backgroundImage = pic(top); shot.setAttribute('aria-label', VW('air7', { title: x.title })); fix.href = '/v51/vip/edit/?fav=1&' + cut;
  by.append(face(who), el('span', '', x.mine ? VW('air8') : VW('air9', { who: x.name || x.who })));
  d.append(by, el('h3', '', x.title), el('p', 'song', S.누구 + ' · ' + S.이름), seg(p, S), el('p', 'top1', VW('air10', { n: p.l.length, seat: nameOf(S, top) })));
  if (x.mine && x.id) { fix.href = '/v51/vip/edit/?' + cut + '&e=' + x.id; fix.textContent = VW('air11'); }
  r.append(go, fix);
  if (x.id && !x.mine) {
    const h = el('button', 'heart'), t = el('span'), paint = () => { h.setAttribute('aria-pressed', x.hearted); h.setAttribute('aria-label', VW('air12') + ' ' + x.hearts); t.textContent = VW('air12') + (x.hearts ? ' ' + x.hearts : ''); };
    h.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20C6 15.900 3.500 12.900 3.500 9.300A4.600 4.600 0 0 1 12 7a4.600 4.600 0 0 1 8.500 2.300C20.500 12.900 18 15.900 12 20z"/></svg>'; h.append(t); paint();
    h.onclick = () => { const on = !x.hearted; h.disabled = true; call('PUT', '/api/v5/casts/' + x.id + '/heart', { on }).then((v) => { x.hearted = on; x.hearts = v.hearts; paint(); }).catch(fail).then(() => { h.disabled = false; }); };
    r.append(h);
  } else if (x.id) r.append(el('span', 'got', VW('air12') + ' ' + x.hearts));
  d.append(r); o.append(shot, d); return o;
}

// ---------- 러비 방송 ---------- 많아지면 열두 개씩, 팀으로 골라 본다
const when = (x) => Date.parse(x.at) || 0;
function paint() {
  const b = $('cast'), tb = $('teams'), count = {}, all = rows.map((x) => { const S = stageOf(L, x.stage), p = S && parse(x.cut, S); return p && { x, S, p }; }).filter(Boolean);
  for (const { S } of all) count[S.누구] = (count[S.누구] || 0) + 1;
  const names = Object.keys(count).sort((a, c) => count[c] - count[a]); if (!count[team]) team = '';
  tb.hidden = names.length < 2;
  tb.replaceChildren(...['', ...names.slice(0, 30)].map((k) => { const t = el('button', '', k || VW('air13')); t.setAttribute('aria-pressed', k === team); t.onclick = () => { team = k; shown = 12; paint(); }; return t; }));
  const list = all.filter(({ S }) => !team || S.누구 === team).sort((a, c) => (how === 'heart' && c.x.hearts - a.x.hearts) || when(c.x) - when(a.x));
  b.replaceChildren(...list.slice(0, shown).map(({ x, S, p }) => card(x, S, p, FACE.test(x.characterId) ? x.characterId : 'wave')));
  if (list.length > shown) { const m = el('button', 'more9', VW('air14', { n: list.length - shown })); m.onclick = () => { shown += 12; paint(); }; b.append(m); }
  if (!loaded) return;      // 답을 기다리는 중에는 빈 목록도 못 받음도 보여 주지 않는다
  if (!list.length && bad) { const n = el('div', 'none'); n.append(el('p', '', VW('ed42'))); b.append(n); }      // 못 받은 것을 '아직 없다'고 하지 않는다
  else if (!list.length) { const n = el('div', 'none'), a = el('a', 'yes', VW('air15')); a.href = LIST + '&door=pd'; n.append(face('wave'), el('p', '', VW('air16')), a); b.append(n); }
}

// ---------- 레몬 친구들 방송 ---------- 저마다 버릇대로 찍는다. 캐릭터라고 밝히고, 공감 수는 붙이지 않는다
//   steps: 초마다 [몇 초, 누구]. '*' 앞에 세운 사람, '전' 전체, '.' 다른 사람 차례대로
function pals(list) {
  for (const w of list) {
    const S = L.find((m) => m.누구 === w.artist && m.이름 === w.song && m.묶음 === '멤버' && m.자리들.some((z) => z.자리 === w.star) && m.자리들.some((z) => z.자리 === '전체')); if (!S) continue;
    const by = (n) => S.자리들.find((z) => z.자리 === n).id, me = by(w.star), full = by('전체'), rest = S.자리들.filter((z) => z.id !== me && z.id !== full && !/얼굴|세로/.test(z.자리)).map((z) => z.id); if (!rest.length) continue;
    // 노래의 처음부터 끝까지. 가장 먼저 끝나는 카메라에 맞춘다
    const end = Math.min(...[me, full, ...rest].map((v) => { const z = S.자리들.find((q) => q.id === v); return (z.길이초 || 180) - (z.차이 || 0); })) - 3, step = w.steps.split(' '), l = [];
    for (let t = 0, k = 0, n = 0; t < end - 4; k += 1) {
      const [, sec, kind] = /^(\d+)(.)$/.exec(step[k % step.length]), v = kind === '*' ? me : kind === '.' ? rest[n++ % rest.length] : full;
      if (v !== l.at(-1)?.[1]) l.push([t, v]); t += +sec;
    }
    $('pals').append(card({ who: NAME[w.who], title: w.title }, S, { l, end }, w.who));
  }
}

// ---------- 다음에 열 공연 ---------- 표 수는 보여 주지 않고 차례도 바꾸지 않는다. 뽑혀서 열린 공연은 맨 위에(next.json 에 "열림": 영상 번호)
function votes(list, mine) {
  if (!list?.length) return;
  $('nextS').hidden = false;
  // 후보에서 빠졌거나 이미 열린 공연에 준 표는 돌려준다
  const old = mine.filter((id) => !list.some((x) => x.id === id && !x.열림));
  if (old.length) { void Promise.all(old.map((what) => call('PUT', '/api/v5/next-votes', { what, on: false }))).catch(() => {}); mine = mine.filter((id) => !old.includes(id)); }
  const up = list.filter((x) => x.열림), won = $('won'); won.hidden = !up.length; won.replaceChildren(...(up.length ? [el('h3', '', VW('air17'))] : []));
  for (const x of up) {
    const a = el('a', 'wonC'), t = el('span'); a.href = '/v51/vip/?hall=1&v=' + x.열림; a.style.backgroundImage = 'linear-gradient(90deg,#0c0b12f2 20%,#0c0b1266),' + pic(x.열림);
    t.append(el('b', '', x.누구 + ' ' + x.이름), el('small', '', x.곳)); a.append(t, el('em', '', VW('air18'))); won.append(a);
  }
  $('next').replaceChildren(...list.filter((x) => !x.열림).map((x) => {
    const on = mine.includes(x.id), a = el('button'), t = el('span'); t.append(el('b', '', x.누구 + ' ' + x.이름), el('small', '', x.곳)); a.append(t, el('em', '', on ? VW('air19') : VW('air20'))); a.setAttribute('aria-pressed', on);
    a.onclick = () => call('PUT', '/api/v5/next-votes', { what: x.id, on: !on }).then((v) => votes(list, v.mine)).catch(fail); return a;
  }));
}

// ---------- 요청 ---------- 공연 이름이나 주소. 주소만 붙이면 제목을 찾아 같이 보낸다
const LINK = /https?:\/\/\S+/, VIDEO = /(?:v=|youtu\.be\/|shorts\/|live\/|embed\/)([\w-]{11})/;
const titleOf = (u) => { const v = VIDEO.exec(u); return v ? fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + v[1]), { credentials: 'omit' }).then((r) => (r.ok ? r.json() : null)).then((z) => z?.title || '').catch(() => '') : Promise.resolve(''); };
$('askF').onsubmit = async (e) => {
  e.preventDefault(); const i = $('askI'), v = i.value.trim(), b = $('askF').querySelector('button'); if (v.length < 2) { i.focus(); say(VW('air21')); return; }
  b.disabled = true;
  try {
    const u = LINK.exec(v)?.[0], id = u && VIDEO.exec(u), t = u === v ? await titleOf(u) : '';
    await call('POST', '/api/v5/show-asks', { kind: 'open', what: t ? t.slice(0, 150) + ' https://youtu.be/' + id[1] : v }); i.value = ''; say(VW('air22')); await load();
  } catch (x) { fail(x); }
  b.disabled = false;
};
function line(head, small, link, blank) {
  const o = el('div', 'fanR'), t = el('span'), h = el('b', '', head); t.append(h, el('small', '', small)); o.append(t);
  if (link) { const a = el('a', '', blank ? VW('air23') : VW('air24')); a.href = link; if (blank) { a.target = '_blank'; a.rel = 'noopener'; } o.append(a); }
  return [o, h];
}
function asks(list) {
  $('asks').replaceChildren(...(list.length ? [el('h3', '', VW('air25'))] : []));
  for (const x of list) {
    const sync = x.kind === 'sync', u = LINK.exec(x.what)?.[0], part = x.what.split(' | '), bare = x.what.replace(LINK, '').trim();
    const [o, h] = line(sync ? part.slice(0, 2).join(' · ') : bare || VW('air26'), x.state === 'ok' ? (sync ? VW('air27') : VW('air28')) : sync ? VW('air29') : VW('air30'), sync ? part[2] && '/v51/vip/?v=' + encodeURIComponent(part[2]) : u && VIDEO.test(u) ? 'https://www.youtube.com/watch?v=' + VIDEO.exec(u)[1] : '', !sync);
    if (!sync && u && !bare.replace(VW('ask1'), '').trim()) void titleOf(u).then((n) => { if (n) h.textContent = n; });
    $('asks').append(o);
  }
}
function fans(list) {
  $('fan').replaceChildren(...(list.length ? [el('h3', '', VW('air31'))] : []));
  for (const x of list) {
    const [o] = line(x.title + ' · ' + x.song, x.hidden || x.state === 'no' ? VW('air32') : x.state === 'ok' ? VW('air33') : VW('air34'), 'https://www.youtube.com/watch?v=' + x.video, true), d = el('button', '', x.state === 'wait' ? VW('air35') : VW('air36'));
    d.onclick = () => call('DELETE', '/api/v5/fan-seats/' + x.id).then(load).catch(fail); o.append(d); $('fan').append(o);
  }
}
const load = () => (window.VipMember.id ? Promise.all([call('GET', '/api/v5/show-asks').then((v) => asks(v.asks)).catch(() => {}), call('GET', '/api/v5/fan-seats').then((v) => fans(v.mine)).catch(() => {})]) : Promise.resolve());

// ---------- 처음 ----------
$('sort').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; how = b.dataset.k; for (const z of $('sort').querySelectorAll('button')) z.setAttribute('aria-pressed', z === b); paint(); };
guide($('guide'));
const [on, small] = await Promise.all([open('casts'), open('seats'), first]);
if (!on && await gone('casts')) location.replace(LIST);
else {
  document.body.hidden = false; $('how9').append(demo()); $('how9l').append(steps()); $('askS').hidden = !small;
  let dataBad = false;
  const next = await json('/v51/vip/next.json') || [], [list, casts, friends, vote] = await Promise.all([shows(() => { dataBad = true; }), call('GET', '/api/v5/casts').catch(() => null), json('/v51/vip/pals9.json'), small ? call('GET', '/api/v5/next-votes?what=' + next.map((x) => x.id).join()).catch(() => null) : null]);
  if (casts?.on === false) location.replace(LIST);
  else {
    L = list; bad = !casts || dataBad; rows = (casts?.casts || []).map((x) => ({ ...x, who: x.handle, name: named(x) })); loaded = true; paint(); pals(friends || []);
    if (vote?.on) votes(next, vote.mine); if (small) void load();
    let y = null; try { y = sessionStorage.getItem('vip1633.onairY'); sessionStorage.removeItem('vip1633.onairY'); } catch { /* 저장할 수 없는 브라우저 */ }
    const id = Q.get('id'), mine = id && [...document.querySelectorAll('#cast [data-id]')].find((x) => x.dataset.id === id);
    if (mine) { mine.classList.add('new9'); mine.scrollIntoView({ block: 'center' }); say(VW('air37')); } else if (y) requestAnimationFrame(() => scrollTo(0, +y));
    addEventListener('click', (e) => { if (e.target.closest?.('.card a')) try { sessionStorage.setItem('vip1633.onairY', scrollY); } catch { /* 저장할 수 없는 브라우저 */ } });
  }
}
