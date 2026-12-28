// 에이전트의 머리(디자인 11판 real.js 와 brain.js 가운데 진짜 에이전트가 쓰는 것): 말 한마디를 받아 걸음을 하나씩 내보낸다. 화면(screen.js)은 걸음을 받아 그리기만 한다.
//   말뜻은 정해 둔 규칙으로 읽고 바깥 AI 를 부르지 않는다. 모아 둔 상자와(말로 시킬 때) 유튜브(주소를 줄 때)에서만 찾고, 없는 것을 있다고 하지 않는다.
//   work(말, 기억, 손) 은 async generator 다. 물음(ask)의 답과 끼어든 말은 next(값) 으로 돌아온다.
import { openBox } from './box.js';
import { sameTime, hunt, WHY } from './same.js';
import { chat, outside, CRISIS } from './ears.js';

let BOX = null, 가방 = null;
// 들판에서 친구들이 물어 온 것. 한 번 쓰면 비운다
export const 받은가방 = (b) => { 가방 = b; };
var say = function(t, o){ return {t: 'say', text: t, opts: o}; }, step = function(t, p, act){ return {t: 'step', text: t, p: p, act: act}; }, ids = function(v){ return v.map(function(x){ return x.id; }); };
var 이름 = function(r){ return ((r[1] && r[2].indexOf(r[1]) < 0 ? r[1] + ' ' : '') + r[2] + (r[3] ? ' · ' + r[3] : '')).trim().slice(0, 60); };
var 달 = function(r){ return {id: r[0], 제목: 이름(r), 초: r[6] || 0, 날: r[7] || '', 세로: !!r[9], 시작: Math.max(0, r[4] || 0), 끝: r[5] || 0, 줄: r, 느낌: (String(r[8]).match(/설렘|웃음|뭉클|멋짐|귀여움/) || [])[0]}; };
var 제목지기 = function(q){ return q.replace(/https?:\/\/\S+/g, '').replace(/\s*(\d+|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*(개|편|장면)(만|씩|정도|쯤)?/g, '').replace(/\s*(좀|만|으로|로)?\s*(다 ?)?(트리|나무)?(를|을)?\s*(모아|찾아|가져|골라|보여|물어|만들어|심어|걸어)\s*(와|다|줘|줄래|주라|봐|서)*\s*(줘|주라|줄래|요)?[.!~?]*$/, '').trim().slice(0, 24) || q.slice(0, 24); };
var 읽은말 = function(p, q){ var k = p.kinds.map(function(z){ return z[1]; }), w = 제목지기(q); return "'" + w + "' " + (k.length && !/순간|직캠|무대/.test(w) ? '(' + k.join(' · ') + ') ' : ''); };
async function* 걸(c, st){ var 들 = yield st; if (들 && 들.말) { if (/^(그만|멈춰|됐어|스톱)|하지 ?마/.test(들.말)) c.그만 = true; else c.다음말 = 들.말; } }
// 찾은 것을 물어 와 가지로 건다. 모두 = 찾은 차례대로, n = 몇 개
async function* 걸기(c, q, 모두, n, 앞말, 뒤){
  var 손 = c.손, M = c.M, 있 = 손.가진것(), 본 = {}, 새 = 모두.filter(function(x){ if (본[x.id]) return false; 본[x.id] = 1; return true; }), 겹 = 새.filter(function(x){ return 있[x.id]; }), 남 = 새.filter(function(x){ return !있[x.id]; });
  if (!남.length) { yield {t: 'clear'}; yield say('그건 이미 다 걸려 있어. 다른 걸 시켜 봐.'); return null; }
  var 고 = 남.slice(0, n), 물 = 고.concat(겹.slice(0, 2));
  yield* 걸(c, step(앞말, .3, {k: 'bring', items: 물})); if (c.그만) { yield {t: 'clear'}; yield say('알았어. 여기서 멈출게.'); return null; }
  if (겹.length) yield* 걸(c, step('이미 걸린 ' + M.몇(Math.min(2, 겹.length)) + ' 개는 내려놓을게', .55, {k: 'drop', ids: ids(겹.slice(0, 2))}));
  var 잰 = 고.filter(function(x){ return x.초; }).length; if (잰) yield* 걸(c, step(잰 === 고.length ? '길이를 재는 중' : '좋은 장면부터 나오게 맞추는 중', .8, {k: 'measure', ids: ids(고)}));
  if (c.그만) { yield {t: 'clear'}; yield say('알았어. 여기서 멈출게.'); return null; }
  var g = 손.가지심기({이름: 제목지기(q), 일: '찾기', items: 고, 원래: 고, 말: q}); yield {t: 'plant', id: g.id, p: 1};
  c.기억.마지막 = {일: '찾기', 가지: g.id, 남은: 남.slice(n, n + 60), 더: 뒤 || [], 말: q}; 손.끝낸일적기("'" + g.이름 + "' 모으기", g.id); return g;
}
async function* 물음(c, g){
  var 남 = (c.기억.마지막.남은 || []).length + (c.기억.마지막.더 || []).length, 답 = c.다음말 ? null : (yield {t: 'ask', text: '마음에 들어?', opts: ['내 트리에 심어 줘'].concat(남 ? ['더 찾아와'] : [], ['처음부터 볼래'])}), a = 답 && 답.답 || ''; if (a) c.다음말 = a;
}
// 들판에서 일곱 친구가 물어 온 것을 그대로 건다
async function* 받기(c, q, b){
  yield {t: 'echo', text: '친구들이 물어 온 걸 걸게.'}; var g = yield* 걸기(c, q, b.up.map(달), b.up.length, b.all.toLocaleString('ko-KR') + '개 가운데 ' + c.M.몇(b.up.length) + ' 개를 골라 왔어', b.rest); if (!g) return;
  var 합 = g.items.reduce(function(a, x){ return a + (x.초 || 0); }, 0); yield say(c.M.몇(g.items.length) + ' 개 걸었어.' + (합 > 60 ? ' 다 보면 ' + c.M.길이(합) + '.' : '')); yield {t: 'card', k: 'list', 가지: g.id}; yield* 물음(c, g);
}
async function* 찾기(c, q){
  if (가방 && 가방.q === q && 가방.up && 가방.up.length) { var b9 = 가방; 가방 = null; yield* 받기(c, q, b9); return; }
  if (!BOX) { yield step('기억 상자를 여는 중', .1); try { BOX = await openBox(); } catch (e) {} if (!BOX) { yield {t: 'clear'}; yield say('지금은 상자가 안 열려. 잠깐 뒤에 다시 말해 줘.'); return; } }
  var M = c.M, F = BOX.ears, p = F.read(q), r = F.find(p), n = Math.min(12, p.n || 6); c.기억.하는중 = '모으는 중: ' + 제목지기(q);
  var tk = chat(q); if (tk) { yield {t: 'clear'}; yield say(tk.say, tk.opts); return; }
  // 여기 없는 것은 유튜브에서 지금 찾는다. 거기에도 없으면 없다고 하고, 다녀오지 못했으면 까닭을 말한다
  if (outside(p, r)) {
    yield {t: 'echo', text: "'" + 제목지기(q) + "' 은 아직 여기 없어. 유튜브에 다녀올게."}; yield* 걸(c, step('유튜브에서 찾는 중', .2)); var y = await hunt(q);
    if (y.items && y.items.length) { var g9 = yield* 걸기(c, q, y.items.map(function(x){ return {id: x.id, 제목: x.title, 초: x.len, 날: '', 세로: false, 시작: 0, 끝: 0, 줄: [x.id, '', x.title, x.by, 0, 0, x.len, '', '유튜브', 0, 2]}; }), n, '유튜브에서 ' + y.items.length + '개 찾았어'); if (!g9) return; yield say(M.몇(g9.items.length) + ' 개 걸었어. 유튜브에서 지금 찾아온 거라, 맞는지 눌러서 봐 줘.'); yield {t: 'card', k: 'list', 가지: g9.id}; yield* 물음(c, g9); return; }
    if (!r.ids.length || !p.words.length) { yield {t: 'clear'}; yield say(y.items ? '유튜브에도 다녀왔는데 못 찾았어. 이름이나 말을 조금 바꿔 줄래?' : y.why === 'skip' ? '그건 내가 가진 데 없어. 누구를, 어떤 장면을 모을지 말해 줘.' : '그건 내가 가진 데 없어. ' + WHY[y.why], ['여상이 웃는 순간 모아 줘', '손흥민 관중석에서 본 골']); return; }
  }
  if (!r.ids.length) { yield {t: 'clear'}; yield say(p.lost.length ? "'" + p.lost.slice(0, 2).join(' ') + "' 는 내가 가진 데서 못 찾았어. 유튜브 주소를 주면 거기서부터 찾아볼게." : '누구를, 어떤 장면을 모을지 말해 줘.', ['여상이 웃는 순간 모아 줘', '방탄 콘서트 직캠 여섯 개', '손흥민 관중석에서 본 골']); return; }
  yield {t: 'echo', text: 읽은말(p, q) + '찾아볼게.'}; var 골; try { 골 = await BOX.fill(r.ids.slice(0, n + 4)); } catch (e) { yield {t: 'clear'}; yield say('지금은 상자가 안 열려. 잠깐 뒤에 다시 말해 줘.'); return; }
  var g = yield* 걸기(c, q, 골.map(달), n, F.n.toLocaleString('ko-KR') + '개 가운데 ' + r.ids.length.toLocaleString('ko-KR') + '개 찾았어', r.ids.slice(골.length, 골.length + 60)); if (!g) return;
  var 합 = g.items.reduce(function(a, x){ return a + (x.초 || 0); }, 0);
  yield say((r.part ? '딱 맞는 건 없어서 ' + (typeof r.part === 'string' ? r.part + ' 말고 ' : '') + '가장 가까운 걸로 골랐어. ' : '') + M.몇(g.items.length) + ' 개 걸었어.' + (합 > 60 ? ' 다 보면 ' + M.길이(합) + '.' : '') + (p.lost.length ? " '" + p.lost[0] + "' 는 못 알아들었어." : ''));
  yield {t: 'card', k: 'list', 가지: g.id}; yield* 물음(c, g);
}
// 주소를 주면 그 영상과 같은 때의 그 사람을 유튜브에서 찾는다(same.py)
async function* 같은때(c, q){
  yield {t: 'echo', text: '이 영상이 언제인지부터 볼게.'}; yield* 걸(c, step('유튜브에서 날짜와 이름을 읽는 중', .15)); var r;
  r = await sameTime(q); if (r.why) { yield {t: 'clear'}; yield say(WHY[r.why]); return; }
  if (!r.who) { yield {t: 'clear'}; yield say('누구를 찾을지 이름도 같이 적어 줘. 주소 뒤에 "여상이 다 골라 줘" 처럼.'); return; }
  if (!r.items.length) { yield {t: 'clear'}; yield say(r.who + '의 같은 때 영상은 아직 못 찾았어.'); return; }
  var D = r.day ? c.M.날말(r.day) : '', g = yield* 걸기(c, (r.who + ' ' + D).trim(), r.items.map(function(x){ return {id: x.id, 제목: x.title, 초: x.len || 0, 날: x.day || '', 세로: false, 시작: 0, 끝: 0, 줄: [x.id, r.team || '', x.title, '', 0, 0, x.len || 0, x.day || '', '직캠', 0, 2]}; }), 10, D ? D + '의 ' + r.who + ', ' + r.items.length + '개 찾았어' : r.items.length + '개 찾았어'); if (!g) return;
  yield say(c.M.몇(g.items.length) + ' 개 걸었어. 유튜브에서 지금 찾아온 거야.'); yield {t: 'card', k: 'list', 가지: g.id}; yield* 물음(c, g);
}
var 막가지 = function(c){ var id = c.기억.마지막 && c.기억.마지막.가지; return c.기억.가지.filter(function(g){ return g.id === id; })[0] || c.기억.가지[c.기억.가지.length - 1]; };
async function* 더(c, s){
  var L = c.기억.마지막, m = s.match(/(\d+)/), n = m ? Math.min(10, +m[1]) : 3, 남 = L && L.남은 || []; if (남.length < n && L && (L.더 || []).length) { try { BOX = await openBox(); var 새 = L.더.slice(0, 12); 남 = 남.concat((await BOX.fill(새)).map(달)); L.더 = L.더.slice(새.length); } catch (e) {} } if (!남.length) { yield say('이 부탁으로는 다 가져왔어. 다른 말로 시켜 봐.'); return; }
  yield {t: 'echo', text: '더 물어 올게.'}; var g = yield* 걸기(c, L.말, 남, n, c.M.몇(Math.min(n, 남.length)) + ' 개 더 가져왔어', L.더); if (!g) return; yield say(c.M.몇(g.items.length) + ' 개 더 걸었어.'); yield {t: 'card', k: 'list', 가지: g.id}; yield* 물음(c, g);
}
async function* 심기(c){
  var g = 막가지(c); if (!g) { yield say('아직 건 게 없어. 뭘 모을지 먼저 말해 줘.'); return; }
  yield* 걸(c, step('네 트리로 옮겨 심는 중', .6));
  var l = g.items.map(function(x){ var r = x.줄 || [x.id, '', x.제목, '', x.시작 || 0, (x.시작 || 0) + 14, x.초 || 0]; return {id: x.id, t: (r[4] || 0) + 1, from: r[4] || 0, to: Math.max(r[5] || 0, (r[4] || 0) + 6), len: r[6] || 0, feel: '', memo: '', line: x.제목.slice(0, 44), seat: r[3] || '순간', tall: !!x.세로, title: x.제목}; });
  try { var z = await window.러브트리.내트리심기(g.이름, l); yield {t: 'clear'}; yield say(z.guest ? '심어 뒀어. 로그인하면 네 트리가 돼.' : "심었어! '" + g.이름 + "' 트리가 생겼어."); yield {t: 'card', k: 'rows', 줄: [{글: g.이름, 작게: g.items.length + '개의 순간'}], 단추: [{글: z.guest ? '들어가서 내 트리로 만들기' : '심은 트리 보기', 주소: z.url, 세게: true}]}; }
  catch (e) { yield {t: 'clear'}; yield say('지금은 심지 못했어. 잠깐 뒤에 다시 말해 줘.'); }
}
async function* 보기(c){ var g = 막가지(c); if (!g) { yield say('아직 건 게 없어. 뭘 모을지 먼저 말해 줘.'); return; } yield {t: 'play', id: g.items[0].id, note: '첫 번째부터 틀었어. 다음 것은 나무에서 눌러 줘.'}; yield say('첫 번째 것부터 틀었어.'); }
async function* 빼기(c, s){
  var g = 막가지(c); if (!g) return yield* 찾기(c, s); var w = s.replace(/(은|는|을|를|이|가)?\s*(다 ?)?(빼|치워|내려).*$/, '').trim(), 순 = {첫: 0, 두: 1, 세: 2, 네: 3, 다섯: 4, 여섯: 5}, m = w.match(/^(첫|두|세|네|다섯|여섯|\d+) ?번째/), 뺀 = m ? [g.items[/\d/.test(m[1]) ? +m[1] - 1 : 순[m[1]]]].filter(Boolean) : g.items.filter(function(x){ return w && x.제목.toLowerCase().indexOf(w.toLowerCase().replace(/이$/, '')) >= 0; });
  if (!뺀.length || 뺀.length === g.items.length) { yield say(뺀.length ? '그걸 빼면 다 없어져. "되돌려" 하면 이 가지를 통째로 내려 줄게.' : '이 가지에 그런 건 안 걸려 있어.'); return; }
  c.손.가지고치기(g.id, g.items.filter(function(x){ return 뺀.indexOf(x) < 0; })); yield {t: 'redraw', gone: ''}; yield say(c.M.몇(뺀.length) + ' 개 뺐어.');
}
async function* 위로(c, s){ yield say('오늘 많이 힘들었구나. 기운 나는 걸로 골라 올게.'); yield* 찾기(c, (/([가-힣]{2,})(이|가)? ?(보고|때문)/.exec(s) || ['', ''])[1] + ' 웃긴 순간 다섯 개'); }
async function* 첫인사(c){ if (c.기억.대화.length) return; yield say('말만 해. 찾아서 이 나무에 걸어 줄게.', ['여상이 웃는 순간 모아 줘', '방탄 콘서트 직캠 여섯 개', '손흥민 관중석에서 본 골']); }
async function* 밝기(c, s){ var 모 = /어둡/.test(s) ? 'dark' : 'light'; c.기억.모드 = 모; yield {t: 'look', mode: 모}; yield say(모 === 'dark' ? '어둡게 했어.' : '밝게 했어.'); }
async function* 쉬는중(c){ yield say('지금 하는 일은 없어.'); }
async function* 곁에(c){
  yield say('많이 힘들구나. 지금 괜찮아?');
  yield say('혼자 버티지 말고, 믿을 만한 사람한테 지금 말해 보자. 자살예방 상담전화 109 는 밤에도 받아.');
  yield {t: 'card', k: 'rows', 줄: [{글: '자살예방 상담전화', 둘째: '109'}], 단추: [{글: '109 에 전화하기', 주소: 'tel:109', 세게: true}]};
}
function 돈카드(c){ var 손 = c.손, 기억 = c.기억, M = c.M, 달 = 손.오늘().slice(0, 7), 이달 = 기억.장부.filter(function(x){ return x.날.slice(0, 7) === 달; }); return {t: 'card', k: 'rows', 자리: 'money', 제목: +달.slice(5) + '월에 쓴 돈', 큰: M.원(손.장부합(달)), 줄: 이달.map(function(x){ return {머리: M.날말(x.날), 글: x.무엇, 둘째: M.원(x.원), 단추: {글: '지우기', 명령: {명령: '장부지움', id: x.id}}}; }), 빈: '아직 적은 게 없어.'}; }
async function* 돈적기(c, s){
  var m = s.match(/(.*?)\s*([\d,]+)\s*원/), 무엇 = (m[1] || '').replace(/^(이번 ?달|오늘)\s*/, '').replace(/(을|를|은|는|에|로)$/, '').trim() || '쓴 돈', 원 = +m[2].replace(/,/g, '');
  c.손.장부적기(무엇, 원);
  yield 돈카드(c);
  yield say('적었어. 이번 달은 모두 ' + c.M.원(c.손.장부합(c.손.오늘().slice(0, 7))) + '. 카드나 계좌는 안 물어. 네가 말한 것만 적어.');
}
async function* 돈보기(c){ yield 돈카드(c); yield say(c.기억.장부.length ? '네가 적어 달라고 한 것만 더했어.' : "아직 적은 게 없어. '응원봉 49000원 적어 줘' 처럼 말해 줘."); }
// 하던 일 · 아는 것 · 되돌리기
function 일카드(c){ return {t: 'card', k: 'rows', 자리: 'tasks', 제목: '맡긴 일', 줄: (c.기억.하는중 ? [{머리: '하는 중', 글: c.기억.하는중}] : []).concat(c.기억.끝낸.slice().reverse().map(function(e){ return {머리: '끝낸 것', 글: e.무엇, 단추: e.가지 && c.기억.가지.some(function(g){ return g.id === e.가지; }) ? {글: '되돌리기', 명령: {명령: '일되돌림', id: e.id}} : null}; })), 빈: '맡긴 일이 아직 없어.', 단추: [{글: '처음부터 다시', 명령: {명령: '다시물음'}}]}; }
async function* 일목록(c){ var k = 일카드(c); yield k; yield say(k.줄.length ? '기다리는 일은 없어. 하나씩 되돌릴 수 있어.' : '맡긴 일이 아직 없어.'); }
function 아는카드(c){
  var 기억 = c.기억, M = c.M, 줄 = [{머리: '읽은 것', 글: '이 나무에 건 순간 ' + 기억.가지.reduce(function(a, g){ return a + g.items.length; }, 0) + '개'}];
  Object.keys(기억.멈춘곳).forEach(function(id){ var x = c.손.찾기(id); 줄.push({머리: '멈춘 곳', 글: (x ? x.제목 : id) + ' · ' + M.시계(기억.멈춘곳[id]), 단추: {글: '지우기', 명령: {명령: '잊기', 열쇠: id}}}); });
  if (기억.장부.length) 줄.push({머리: '적어 둔 돈', 글: 기억.장부.length + '건', 작게: "'이번 달 얼마 썼지?' 라고 하면 하나씩 지울 수 있어"});
  return {t: 'card', k: 'rows', 자리: 'known', 제목: '내가 읽고 적어 둔 것', 줄: 줄};
}
async function* 아는것(c){ yield 아는카드(c); yield say('이게 전부야. 지우고 싶은 건 지워. 네가 어떤 사람인지는 짐작하지 않아.'); }
async function* 되돌림(c){
  var k = c.손.되돌리기(); if (!k) { yield say('되돌릴 게 없어.'); return; }
  if (k.무엇 !== '장부') yield {t: 'redraw', gone: k.무엇 === '가지' ? k.id : ''};
  yield say(k.무엇 === '가지' ? "'" + k.이름 + "' 가지를 내렸어." : k.무엇 === '가지고침' ? "'" + k.이름 + "' 가지를 아까대로 돌려놨어." : k.이름 + ' 적은 걸 지웠어.');
}
async function* 다시묻기(c){ // 비우기 전에 한 번 묻는다
  var 답 = yield {t: 'ask', text: '대화랑 새로 건 가지까지 다 지우고 처음부터 할까?', opts: ['지울게', '그만둘래']}, a = 답 && 답.답 || '';
  if (/^(지울게|지워|다 ?지워|응|웅|그래|좋아|네$|예$)/.test(a)) { yield {t: 'reset'}; yield* 첫인사(c); return; }
  if (a && !/^(괜찮|아니|됐어|싫|안 ?해|하지 ?마|나중에|그만)/.test(a)) { c.다음말 = a; return; }
  yield say('알았어. 그대로 둘게.');
}
// 화면에서 온 일: 멈춘 곳 적기, 막힌 영상 건너뛰기, 카드의 단추
async function* 명령(c, o){
  var 손 = c.손, 기억 = c.기억, k = o.명령;
  if (k === '처음') { yield* 첫인사(c); return; }
  if (k === '일목록') { yield* 일목록(c); return; }
  if (k === '다시물음') { yield* 다시묻기(c); return; }
  if (k === '멈춤') { 손.멈춘곳적기(o.id, o.초); yield {t: 'note', text: c.M.시계(o.초) + ' 에서 멈췄어. 적어 뒀어.'}; return; }
  if (k === '안틀림') { yield {t: 'note', text: '지금은 안 틀어져. 한 번 더 눌러 줘.'}; return; }
  if (k === '막힘') {
    손.막힘적기(o.id); var g = 기억.가지.filter(function(x){ return x.items.some(function(y){ return y.id === o.id; }); })[0], 다음 = g ? g.items.slice(g.items.findIndex(function(y){ return y.id === o.id; }) + 1).filter(function(y){ return !기억.막힌[y.id]; })[0] : null;
    if (다음) yield {t: 'play', id: 다음.id, note: '앞의 것은 여기서 못 틀어서 다음 걸 틀었어.'}; else yield {t: 'still', id: o.id, note: '이건 여기서 못 틀어. 유튜브에서는 볼 수 있어.'};
    return;
  }
  if (k === '일되돌림') { var e = 기억.끝낸.filter(function(x){ return x.id === o.id; })[0]; if (!e) return; 기억.끝낸 = 기억.끝낸.filter(function(x){ return x !== e; }); var h = 손.가지뽑기(e.가지); yield {t: 'redraw', gone: e.가지}; yield 일카드(c); yield say(h ? "'" + h.이름 + "' 가지를 내렸어." : '이미 내려가 있어.'); return; }
  if (k === '잊기') { delete 기억.멈춘곳[o.열쇠]; yield 아는카드(c); yield say('지웠어.'); return; }
  if (k === '장부지움') { 손.장부빼기(o.id); yield 돈카드(c); yield say('지웠어. 이번 달은 모두 ' + c.M.원(손.장부합(손.오늘().slice(0, 7))) + '.'); }
}
var 맡김 = [
  [CRISIS, 곁에], [/처음부터 ?다시|다 ?지워 ?줘|초기화/, 다시묻기], [/되돌려|되돌리|취소해|원래대로/, 되돌림], [/뭐 ?하고 ?있|맡긴 ?일/, 일목록], [/나에 ?대해|뭘 ?알아/, 아는것], [/어둡게|밝게/, 밝기],
  [/^(그만|멈춰)/, 쉬는중], [/[\d,]+\s*원.*(적어|썼|샀|냈)/, 돈적기], [/얼마 ?썼|쓴 ?돈/, 돈보기],
  [/youtu\.?be.*\/|https?:\/\//i, 같은때], [/힘들|우울|지쳤|지친다|속상|슬퍼|울고 ?싶|기운 ?없/, 위로], [/(내 ?트리|심어)/, 심기], [/^(더|또)( |$)|더 ?(찾아|가져|보여|줘)|\d+ ?개 ?더/, 더], [/처음부터 ?(볼|봐|보)|^(틀어|재생|볼래)/, 보기], [/(빼 ?줘|빼|치워|내려 ?줘)[.!]?$/, 빼기]];
export const 보기말 = ['여상이 웃는 순간 모아 줘', '방탄 콘서트 직캠 여섯 개', '메시 관중석에서 본 골', '페이커 여러 눈으로 보여 줘'];
export async function* work(말, 기억, 손){
  var c = {기억: 기억, 손: 손, M: 손.말};
  if (typeof 말 === 'object') yield* 명령(c, 말);
  else {
    var s = String(말).trim(), h = 맡김.filter(function(x){ return x[0].test(s) && !(x[1] === 심기 && /모아|찾아/.test(s)); })[0];
    if (!h && /^(고마워|잘했어|최고|수고|귀여워|이쁘|예쁘|응|좋아|마음에 들어)[!.~]*$/.test(s)) { yield say('헤헤. 또 시켜 줘.'); return; }
    try { yield* (h ? h[1] : 찾기)(c, s); } finally { 기억.하는중 = null; }
  }
  if (c.다음말) yield* work(c.다음말, 기억, 손);
}
