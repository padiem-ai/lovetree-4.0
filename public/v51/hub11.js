// AI 창에서 한국어 화면에만 있는 것(디자인 11판 ask.js · hub.js · whois.js): 누구야 · 공연 티켓 석 장 · 찾은 것에서 골라 주기 · 말로 부르면 열기 · 쓰는 법 · 같은 때의 영상.
//   hub.js 가 한국어일 때만 받는다. 모두 AI 를 부르지 않고 우리 것에서 먼저 찾는다. 못 하는 것은 miss 로 돌려주고, AI 가 켜져 있으면 그때 넘긴다.
//   디자인과 다른 것: 누구인지는 모아 둔 소개(know/ 폴더)로만 답하고 위키백과는 그 글로 가는 길만 둔다(이 화면은 바깥에 묻지 않는다).
let H = null; export const bind = (h) => { H = h; };
const narrow = () => { if (innerWidth <= 760) Ask51.close(); }, lost = () => LT.toast(T('listLoadFailed')), flat = (s) => String(s || '').replace(/\s+/g, '').toLowerCase();
const web = (u) => () => window.open(u, '_blank', 'noopener'), tube = (q) => ['유튜브에서 더 찾기', web('https://www.youtube.com/results?search_query=' + encodeURIComponent(q))];

// 이 창의 한국어 말. 여기 없는 열쇠는 전부터 있던 말을 쓴다
export const W = {
  hb_look: '내 성적표 보기', hb_lookSay: '내가 얼마나 빠졌는지 한눈에', hb_story: '이야기책', hb_storySay: '속마음을 읽고 친구에게 보내요', gt_title: '최애 조합', gt_say: '둘이 나온 순간만 한 그루로',
  hb_saidNone: '아직 여기에 쓴 말이 없어. 속마음에 한 줄 남겨 줘', hb_guide: '이 화면 배우기', hub_make: '덕질친구에게 맡기기', hub_makeSay: '말 한마디면 찾아서 트리로 엮어 줘요',
  ak_noteOff: '지어내지 않아요. 모아 둔 정보를 먼저 보고, 없으면 위키백과에서 찾아요', ak_note: 'AI가 틀릴 수 있어요. 나만 보는 속마음은 보내지 않아요.',
  ak_tasteSay: '내 취향에서 고른 사람 · 분야 · 느낌 이름과 말투를 보내요. 속마음과 순간은 보내지 않아요.', ak_seeSay: '공개한 트리의 이름 · 순간 수 · 지금 순간의 영상 제목만 보내요. 한마디와 속마음은 보내지 않아요.',
  ak_q_open: '새 트리는 나만 볼 수 있어요. 트리 위의 **나만 보기**를 누르면 모두에게 보여 줄 수 있어요. 속마음은 트리를 공개해도 따로 켜야 보여요.',
  ak_q_black: '영상이 지워졌거나 다른 사이트에서 못 틀게 막아 둔 경우예요. 안내가 나오면 **원본에서 보기**를 눌러 보세요. 담은 날과 속마음은 그대로 남아 있어요.',
  ak_q_pal: '오른쪽 아래 친구는 순간을 찾아 주고 이야기책을 엮어 줘요. 어떤 친구를 둘지는 내 메뉴의 **화면 친구**에서 골라요.',
  al_memos: '속마음을 쓴 순간은 **{n}개**예요. 담은 순간은 모두 {m}개예요.', al_feelT: '느낌과 속마음', al_feel: '순간 이름 옆 단추로 설렘 · 웃음 · 뭉클 · 멋짐 · 귀여움을 골라|순간 아래 속마음은 처음에 나만 보여요',
  al_share: '[공유]를 누르면 지금 모양 그대로 보내져|속마음까지 보낼지 영상만 보낼지 고를 수 있어',
  al_deep: '이건 읽고 생각해서 써야 하는 일이라 AI 가 맡아요. 아직 준비하고 있어요.\n그동안 내 속마음을 그대로 엮은 이야기는 볼 수 있어요.'
};
export const MORE = [[/캐릭터|친구|레몬|리모네/, 'ak_q_pal']];
export const deepActs = (who) => [['내 이야기 보기', () => { Ask51.close(); if (who) void Storybook.mine(who); else Storybook.weave(); }]];

// ---------- 공연 티켓 석 장: 오늘 뭐 볼까 → 셋 가운데 하나 → 끊고 들어가기 ----------
const seat = (id, inside) => () => { try { sessionStorage.setItem('lt72.vipFrom', location.pathname + location.search); } catch { /* 돌아올 자리는 없어도 된다 */ } location.assign('/v51/vip/?v=' + encodeURIComponent(id) + (inside ? '&hall=1' : '')); };
const stages = async () => (await import('/v51/limone/near-data.js')).STAGES;
export async function tickets() {
  let all; try { all = await stages(); } catch { lost(); return; }
  const like = Store.nick ? Taste.keys().map(Taste.name).join(' ') : '', fits = ([who, , seats]) => like.includes(who) || seats.some((s) => like.includes(s[0]));
  const three = all.map((x) => [x, (like && fits(x) ? 1 : 0) + Math.random() * .9]).sort((a, b) => b[1] - a[1]).slice(0, 3).map((x) => x[0]);
  const tone = (Store.nick && account.tasteNow()?.tone) || 'sweet', text = { chat: '셋 중에 하나. 고르면 바로 티켓 끊는다', chic: '셋. 골라' }[tone] || '오늘 갈 만한 공연 셋이야. 고르면 티켓부터 끊어 줄게';
  H.api().put('공연 티켓 석 장', text, three.map(([who, what, seats]) => { const s = seats[Math.floor(Math.random() * seats.length)]; return { moment: { id: s[1], note: who + ' · ' + what, videoTitle: who + ' ' + what }, tree: who, reason: '티켓 끊고 ' + s[0] + ' 앞자리로', go: seat(s[1], true) }; }), [['다른 티켓 석 장', () => void tickets()]]);
}

// ---------- 성적표 아래의 단추와, 말로 부르면 여는 것 ----------
const back = () => Reach.put(document.getElementById('aiGo'));
const show = async (id) => { try { const m = await import('/v51/show11.js'); await m.ready9; await m.open(id, { back }); } catch { lost(); } };
const movie = async (id) => { try { const m = await import('/v51/movie11.js'); await m.ready9; await m.open(id, { back }); } catch { lost(); } };
const brag = async (id) => { try { const m = await import('/v51/brag11.js'); await m.ready; m.open(id); } catch { lost(); } };
const choose = (...x) => { narrow(); void import('/v51/spmenu11.js').then(async (m) => { await m.ready; await m.choose(...x); }).catch(lost); };
const pitch = () => choose('pitch', '최애 발표회', 2, (id) => void show(id)), film = () => choose('movie', '뮤비', 3, (id) => void movie(id));
export const lookActs = (best) => [...Space51.crowd().slice(0, 4).map(([p]) => [People.call(p) + ' 성적표', () => Space51.record(p)]), ...(best?.[1] > 1 ? [['최애 발표회', pitch]] : []), ...(best?.[1] > 2 ? [['뮤비', film]] : []), ...(best ? [['자랑하기', () => void brag(best[0])]] : [])];
const MY = [
  [/과목표/, '내 과목표', '좋아하는 것마다 하트가 몇 개인지', () => Space51.record('', 'subjects')], [/성적표/, '내 성적표', '얼마나 빠졌는지', () => Space51.record()],
  [/(내|나의|덕질) ?기록|기록 ?(보|열)/, '내 기록', '날마다 담은 순간', () => Space51.record('', 'log')], [/최애.*비교|비교.*최애/, '최애 비교', '둘 중 누구에게 더 빠졌는지', () => Space51.record('', 'versus')],
  [/발표회|소개 ?자료/, '최애 발표회', '한 장씩 넘기며 소개해', pitch], [/뮤비/, '뮤비', '네 순간이 흘러가', film], [/이야기책/, '이야기책', '속마음이 책 한 권으로', () => Storybook.weave()], [/최애 ?조합/, '최애 조합', '함께 나온 순간만 한 그루로', () => void Ask51.gather()]
];
function mine(text) {
  const hit = /(보여|열어|틀어|만들|볼래|보고 ?싶|보기|줘|해 ?볼|시작)|^.{0,8}$/.test(text) && MY.find(([r]) => r.test(text)); if (!hit || !H.own().length) return null;
  return { content: '**' + hit[1] + '**\n' + hit[2] + '. [나의 공간] 에도 같은 것이 있어요.', acts: [[hit[1] + ' 열기', () => { narrow(); hit[3](); }]] };
}

// ---------- 쓰는 법: 다가가기와 따라 하기의 안내와 같은 글로 답한다 ----------
const G11 = [
  [/티켓|표 ?(를 |을 )?(끊|지갑)|감상/, 'vip', 'ticket'], [/직캠|빈 ?자리|자리 ?만들/, 'vip', 'mine'], [/(시간|노래|싱크).*(맞|어긋)|어긋/, 'vip', 'sync'], [/크게 ?보|전체 ?(화면|보기)/, 'vip', 'big'], [/응원봉/, 'vip', 'light'],
  [/안무|춤을? ?(배우|담|추)/, 'dance', 'view'], [/배경/, 'dance', 'back'], [/캐릭터.*(꾸미|바꾸|만들)/, 'dance', 'look'], [/칩|위에 ?(뜨는|나오는)|추천.*(바뀌|기준|어떻게)/, 'chip', '']
];
const CHIP11 = '**위의 칩은 사람마다 달라요**\n내가 고른 것, 자주 본 것, 많이 담은 것이 먼저 나와요. 열흘쯤 안 보면 뒤로 밀려요.\n본 기록은 이 기기에만 있어요. [내 취향] 에서 지울 수 있어요.';
async function how(text) {
  const g = /(어떻게|어떡|방법|안내|알려|하려면|싶|붙이|만들|바꾸|바꿔|맞추|맞춰|뭐야|안 ?맞|\?$)/.test(text) && G11.find(([r]) => r.test(text)); if (!g) return null;
  if (g[1] === 'chip') return { content: CHIP11, acts: [['취향 고르기', () => Taste.open()]] };
  const w = (await (g[1] === 'vip' ? import('/v51/vip/words-ko.js') : import('/v51/dance/words-ko.js'))).default, k = 'g_' + g[2], steps = []; for (let i = 1; w[k + '_' + i]; i++) steps.push(i + '. ' + w[k + '_' + i]);
  return { content: ['**' + w[k] + '**', w[k + '_say'], ...steps, w[k + '_more']].filter(Boolean).join('\n'), acts: [['체험으로 가기', () => { storeLocal('near', g[1] === 'vip' ? '0' : '2'); narrow(); LT.go('/play?c=cam'); }]] };
}

// ---------- 영상 하나 + "이때 여상이 다 골라 줘": 같은 때의 그 사람 영상 ----------
async function same9(text) {
  const { sameTime, WHY } = await import('/v51/agent/same-core.js'), z = await sameTime(text, async () => !!Store.nick), day = (d) => { const [, m, x] = d.split('-').map(Number); return m + '월 ' + x + '일'; };
  if (z.why) return z.why === 'off' ? null : { content: WHY[z.why] };
  if (!z.who) return { content: '누구를 찾을지 이름을 같이 적어 주세요.\n이렇게요: 영상 주소 + 이때 여상이 다 골라 줘' };
  const when = z.day ? day(z.day) + '의 ' : ''; if (!z.items.length) return { content: when + z.who + ' 영상은 아직 못 찾았어요.' };
  return {
    content: when + '**' + z.who + '** 영상 ' + z.items.length + '개를 찾았어요.', show: 6, acts: [['이어서 보기', () => location.assign('/v51/agent/?q=' + encodeURIComponent(text.slice(0, 200)))]],
    rows: z.items.map((x) => ({ moment: { id: x.id, note: x.title, videoTitle: x.title }, tree: '유튜브', reason: x.day ? day(x.day) + (x.same ? '' : ' 무렵') : '유튜브', go: () => { narrow(); void Composer.open({ url: 'https://youtu.be/' + x.id }); } }))
  };
}

// ---------- 누구야? ----------
const know = async () => { await import('/v51/know.js'); return window.Know; }, bare = (t) => String(t).replace(/\s*\([^)]*\)$/, ''), iga = (n) => H.end(n, '이', '');
let near = null; const eyes = () => (near ??= Promise.all([import('/v51/limone/near-eyes.js').then((m) => m.EYES), fetch('/v51/vip/eyes.json').then((r) => (r.ok ? r.json() : []))]).then(([a, b]) => { const has = new Set(a.map((x) => x[0] + x[1])); return [...a, ...b.filter((x) => !has.has(x[0] + x[1]))]; }).catch(() => { near = null; return []; }));
// 그 사람의 영상: 가장 가까운 자리(이해하기 · 다가가기) → 내가 담은 순간 → 추천 순간
async function films(name, id, more = '') {
  const me = [name, id ? People.name(id) : '', more].map(flat).filter(Boolean), out = [], seen = new Set(), push = (r) => { if (!seen.has(r.moment.id)) { seen.add(r.moment.id); out.push(r); } };
  for (const [list, ball] of [[await eyes(), true], [await stages().catch(() => []), false]]) for (const [who, what, seats] of list) { const all = me.includes(flat(who)); for (const [n, v] of seats) if (all || me.includes(flat(who + n)) || (!id && me.includes(flat(n)))) push({ moment: { id: v, note: ball ? what : all && who !== n ? n + ' · ' + what : what, videoTitle: who + ' ' + what }, tree: who, reason: ball ? n : '가장 가까운 자리', go: seat(v, false) }); }
  if (id) for (const r of [...H.own(), ...H.known(await H.shelf())]) if (H.hit(r, id)) push(H.row(r, r.t.name));
  // 이름 책에 없는 가수도 친구들의 트리에 그 이름이 적혀 있으면 함께 보인다
  if (out.length < 24) {
    const w = me.filter((x) => x.length > 1), l = (await friends()).filter((r) => (id ? H.hit(r, id) : w.some((x) => flat(r.m.videoTitle + ' ' + r.t.name).includes(x))));
    for (let n = 0; n < l.length && out.length < 24; n += 24) for (const r of await fill(l.slice(n, n + 24))) push(H.row(r, r.t.name));
  }
  return out.slice(0, 24);
}
async function who(name, id) {
  const K = await know(), say = id ? People.name(id) : name, w = say.split(' '), one = w.at(-1), team = w.slice(0, -1).join(' '), my = (await K.person(one, team)) || (await K.person(say, '')), rows = await films(name, id, my?.n);
  const links = K.wikis(bare(one), team, String(my?.key || '').startsWith('s:'), my?.w || '').map(([t, u]) => [t, web(u)]);
  if (!my?.s) return { content: '“' + say + '”에 대한 소개는 아직 못 찾았어요.' + (rows.length ? ' 영상은 여기 있어요.' : ''), rows, show: 6, acts: [...links, tube(say)], miss: !rows.length };
  return { slow: true, content: '**' + (my.n || say) + '**' + (my.y ? ' · ' + my.y : '') + '\n' + my.s + '\n' + (K.SRC[my.from || 'us'] || K.SRC.us) + (rows.length ? (rows.length > 23 ? '\n**영상**도 모아 봤어요.' : '\n**영상 ' + rows.length + '개**를 찾았어요.') : ''), rows, show: 6, acts: [...links.filter(([t]) => t !== '나무위키'), ['나무위키에서 보기', web('https://namu.wiki/Go?q=' + encodeURIComponent(bare(my.w || my.n || say)))], tube(say)] };
}
// 러브트리 친구들이 심은 트리의 순간. 찾을 때만 받는다. 적힌 글은 모두 캐릭터의 공개된 말이다
let planted9 = null;
const asRow = ({ m, t, at }) => ({ m, t, at, mine: false, fields: { memo: m.memo, note: m.note, title: m.videoTitle, tree: t.name } });
// 찾는 글만 먼저 받는다(crew51.js). 결과에 들 줄은 fill 로 채운다
export const friends = () => (planted9 ??= import('/v51/crew51.js').then((m) => m.lines()).then((l) => l.map(asRow)).catch(() => { planted9 = null; return []; }));
export const fill = async (rows) => { try { return (await (await import('/v51/crew51.js')).fill(rows)).map(asRow); } catch { planted9 = null; return []; } };
// ---------- 트리에 없거나 적을 때: 에이전트의 상자까지 찾아본다. 상자가 커서 여기까지 왔을 때만 받는다. 찾는 말은 어디로도 보내지 않는다 ----------
export async function crew(text) {
  try {
    const box = await (await import('/v51/agent/box.js')).openBox(), F = box.ears, p = F.read(text); if (!p.words.length || p.lost?.length) return null;
    const r = F.find(p); if (!r.ids.length || r.part) return null;
    const l = [], seen = new Set(); for (const again of [0, 1]) for (const i of r.ids) { const x = F.row(i), k = x[1] + '|' + x[2]; if (l.length > 5 || l.includes(i) || !again && seen.has(k)) continue; seen.add(k); l.push(i); }
    const to = (q) => () => location.assign('/v51/agent/?q=' + encodeURIComponent(q.slice(0, 200))), n = r.ids.length, got = (await box.fill(l)).filter((x) => /^[\w-]{11}$/.test(x[0]));
    return { content: '트리에는 아직 없고, 에이전트가 찾아 둔 영상이 **' + n + '개** 있어요.', n, show: 6, acts: [['에이전트에게 모아 달라고 하기', to(text)]],
      rows: got.map((x) => ({ moment: { id: x[0], start: x[4], hit: x[4], end: x[5], note: [x[1], x[2]].filter(Boolean).join(' · '), videoTitle: (x[1] + ' ' + x[2]).trim() }, tree: x[1], reason: x[3] + (x[7] ? ' ' + x[7].slice(0, 4) : ''), go: to((x[1] + ' ' + x[2]).trim()) })) };
  } catch { return null; }
}
// 지금 보는 영상의 "이거 뭐야?". ctx 는 누른 자리가 알려 주고, 없으면 트리에서 보던 순간
let ctx = null;
async function what(o) {
  const r = await (await know()).what(o);
  return { slow: true, content: r.text + (r.src ? '\n' + r.src : ''), acts: [...r.who.slice(0, 5).map((x) => [iga(x.n) + ' 누구야?', () => { ctx = { ...o, one: x }; H.api().say(x.n + ' 누구야?'); }]), ...r.links.map(([t, u]) => [t, web(u)])] };
}
export function about(o) { const x = o.first && (o.who || []).find((y) => y.n === o.first); ctx = x ? { ...o, one: x } : o; H.api().say(x ? x.n + ' 누구야?' : '이거 뭐야?'); }
const THIS = /^(?:이거|이게|이건|이 ?영상|이 ?장면|지금 ?(?:이거|나오는 ?거))\s*(?:은|는|이|가)?\s*(?:뭐|무슨|어떤)/;
const WHO = /^(.*?)\s*(?:누구(?:야|예요|에요|죠|지|임|니|세요|인가요|인데|)|(?:어떤|뭐 ?하는|무슨) (?:사람|그룹|가수|배우|선수)(?:이야|이에요|야|예요|이지|)|(?:프로필|소개|정보)(?: ?(?:좀 )?(?:해 ?줘|알려 ?줘|보여 ?줘|해 ?주세요))?|에 대해(?:서)?(?: 알려 ?줘)?)\s*[?!.~]*$/;
async function asked(text) {
  const s = text.trim(), c = ctx; ctx = null; const at = H.here();
  if (THIS.test(s)) { const o = c || (at ? { id: at.m.id, t: at.m.start, name: at.m.videoTitle || '' } : null); return o ? what(o) : { content: '영상을 틀어 놓고 물어봐 주세요. 그럼 바로 알려 드릴게요.' }; }
  if (c?.one) { const r = await (await know()).whoIs(c.one); return { slow: true, content: r.text + (r.src ? '\n' + r.src : ''), acts: r.links.map(([t, u]) => [t, web(u)]) }; }
  const m = WHO.exec(s); if (!m) return null; const sure = await (await know()).names().catch(() => new Set());
  // 이름 끝의 '이'를 조사로 떼지 않는다("카와이 누구야"): 아는 이름이면 그대로 둔다
  const n = m[1].replace(/["“”']/g, '').replace(/\s*(?:이는|이가|는|은|가|의|이|란|이란)$/, (x, i, all) => (sure.has(flat(all)) || (People.asked(all).length && !People.asked(all.slice(0, i)).length) ? x : '')).trim();
  if (!n || /^(?:이|저|그|얘|쟤|걔|지금|여기|화면|나오는| |사람|분|애|선수|가수|배우|이거|장면에?)+$/.test(n)) {
    if (!at) return n ? { content: '누구인지 이름을 적어 주면 찾아볼게요.' } : null;
    const p = People.of(at.m, at.t)[0]; return p ? who(People.name(p), p) : { content: '이 장면에는 아직 누구인지 적혀 있지 않아요. 이름을 알려 주면 찾아볼게요.' };
  }
  if (n.length > 20 || /내가|나는|최애|좋아|닮|있던|나온|봤/.test(n)) return null;
  const is = (x, y) => flat(People.name(x)) === flat(y) || flat(People.call(x)) === flat(y), ids = People.asked(n); let id = ids.find((x) => is(x, n)) || (ids.length === 1 && !sure.has(flat(n)) ? ids[0] : '');
  if (!id) { const g = new Set((await stages().catch(() => [])).filter((x) => x[2].some((p) => p[0] === n)).map((x) => x[0])); if (g.size === 1) id = People.asked([...g][0] + ' ' + n).find((x) => flat(People.name(x)) === flat([...g][0] + n)) || ''; }
  return who(n, id);
}
// 보고 있는 순간에서: "여상 누구야?" 셋까지
export const faces = (at) => People.of(at.m, at.t).slice(0, 3).map((p) => [People.call(p) + ' 누구야?', () => H.api().say(People.name(p) + ' 누구야?')]);

// 적은 말의 답 가운데 한국어 화면이 먼저 보는 것. 없으면 null 이고, hub.js 가 이어서 답한다
export async function first(text) {
  if (/https?:\/\/\S*youtu\.?be/i.test(text)) { ctx = null; const a = await same9(text); if (a) return a; }
  const c = ctx ? null : mine(text); if (c) return c;
  try { return (await asked(text)) || (await how(text)); } catch { return null; }      // 소개나 안내 글을 못 받았으면 전부터 하던 답으로
}

// ---------- 찾은 것에서 골라 주기: 까닭은 모두 센 것이다(속마음 · 내가 담음 · 마음 수 · 느낌) ----------
//   list: [{m, t}] 찾기 화면이 찾은 그대로. id: 찾은 사람
export function dig(label, list, id = '') {
  const l = H.once(H.known(list.filter((x) => /^[\w-]{11}$/.test(x.m?.id || '') && !x.m.out && !x.m.gone && !globalThis.Gone51?.has?.(x.m.id) && x.t?.key).map((x) => ({ m: x.m, t: x.t, mine: !!x.t.mine })))), rnd = H.mix(l), out = [], push = (x, why) => { if (x && out.length < 4 && !out.some((r) => r.src === x)) out.push(H.row(x, why)); }, q = label + ' 순간 골라 줘', put = H.api().put;
  if (!l.length) { put(q, '아직 맞는 순간이 없어. 조금 다르게 말해 줄래?'); return; }
  push(rnd.find((x) => x.mine && x.m.memo), '네가 속마음을 적은 순간'); push(rnd.find((x) => x.mine), '네가 담은 순간'); push(l.filter((x) => !x.mine && x.m.likes > 0).sort((a, b) => b.m.likes - a.m.likes)[0], '러비들이 마음을 많이 누른 순간');
  for (const x of rnd) push(x, Feel51.feelWord(x.m) || x.t.name);
  const feels = [0, 1, 2, 3, 4].map((k) => [k, l.filter((x) => Feel51.mood(x.m) === k)]).filter((x) => x[1].length > 1 && x[1].length < l.length).sort((a, b) => b[1].length - a[1].length).slice(0, 3), mate = new Map();
  if (id) for (const x of l) { const w = H.of(x); if (w.length < 4) for (const p of w) if (p !== id && !Folks.isGroup(p)) mate.set(p, (mate.get(p) || 0) + 1); }
  const best = [...mate].sort((a, b) => b[1] - a[1])[0], pair = best?.[1] > 1 ? People.call(id) + ' × ' + People.call(best[0]) : '';
  put(q, l.length > out.length ? '순간 ' + l.length + '개 가운데 ' + out.length + '개 골랐어. 더 좁혀 볼까?' : '찾은 건 이만큼이야', out, [
    ...feels.map(([k, a]) => [Feel51.feelName(k) + '만', () => dig(label + ' · ' + Feel51.feelName(k), a)]), ...(pair ? [[pair, () => dig(pair, l.filter((x) => H.of(x).includes(best[0])))]] : []),
    ...(l.length > 1 ? [H.planted([...out.map((r) => r.src), ...rnd.filter((x) => !out.some((r) => r.src === x)).slice(0, 12)], label)] : [])
  ], null, true);
}
