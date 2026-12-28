// 레몬 친구들의 귀(디자인 11판 crew-find.js): 부탁 한마디를 알아듣고 상자(box.js)에서 찾는다. 정해 둔 규칙이고 바깥을 부르지 않는다. 없는 것을 있다고 하지 않는다
var ALIAS = {bts: '방탄소년단', 방탄: '방탄소년단', 스키즈: '스트레이 키즈', skz: '스트레이 키즈', 투바투: '투모로우바이투게더', txt: '투모로우바이투게더', 제베원: '제로베이스원', 르세라핌: '르세라핌', 여돌: '', 블핑: '블랙핑크', 트와: '트와이스', 레벨: '레드벨벳', 소시: '소녀시대', 슈주: '슈퍼주니어', 샤월: '샤이니', 동방: '동방신기', 투애니원: '투애니원', 빅뱅: '빅뱅', 인피: '인피니트', 비투비: '비투비', 엔시티위시: '엔시티 위시', 위시: '엔시티 위시', 보넥도: '보이넥스트도어', 라이즈: '라이즈', 호날두: '호날두', 르브론: '르브론', 에프원: 'f1', 포뮬러원: 'f1', 롤: '게임', 쏘니: '손흥민', 쇼헤이: '오타니', 뉴진스: '뉴진스'};
// 자리나 갈래를 가리키는 말 → 그 줄이 맞는지
var KIND = [
  [/관중석|관객석|객석|직관|팬들/, '관중석', function(r){ return /관중|객석|팬들|펍|거리|응원석|떼창|스탠드|오렌지석/.test(r[3]); }],
  [/중계석|중계|해설/, '중계', function(r){ return /중계|해설|캐스터/.test(r[3]); }],
  [/무전|팀 ?라디오/, '무전', function(r){ return /무전|목소리/.test(r[3]); }],
  [/운전석|온보드|헬멧/, '운전석', function(r){ return /운전석|헬멧|출발|한 바퀴/.test(r[3] + r[2]); }],
  [/1인칭|(선수|본인|그 ?사람)[^ ]* ?눈으로|시점/, '그 사람의 눈', function(r){ return r[10] === 1 && /눈|운전석|헬멧|무전/.test(r[3] + r[2] + r[8]); }],
  [/안무|연습실/, '안무', function(r){ return /안무|연습|dance practice|choreo/i.test(r[2] + r[3] + r[8]); }],
  [/직캠|한 ?명|멤버별/, '직캠', function(r){ return /직캠|fancam|페이스캠|facecam/i.test(r[2] + r[8]); }],
  [/전체 ?(무대|샷|캠)?|풀캠|풀샷|단체/, '전체 무대', function(r){ return /전체|풀캠|fullcam/i.test(r[3] + r[8] + r[2]); }],
  [/알바|일하는|가게|장사/, '일하는 사람', function(r){ return /알바/.test(r[8]) || /주방|피트 크루/.test(r[1] + r[2]); }],
  [/해외|외국|월드 ?투어|콘서트/, '해외 공연', function(r){ return /해외/.test(r[8]) || /tour|concert|콘서트/i.test(r[2] + r[3]); }],
  [/세로|쇼츠|짧은/, '세로', function(r){ return !!r[9]; }],
  [/가로|(^|\s)긴 영상/, '가로', function(r){ return !r[9]; }],
  [/웃긴|웃음|웃기|웃는|웃을|재밌|재미있|빵 ?터/, '웃긴 순간', function(r){ return /웃음/.test(r[8]); }],
  [/설레|설렘|심쿵|두근/, '설레는 순간', function(r){ return /설렘/.test(r[8]); }],
  [/울컥|눈물|뭉클|감동|슬픈|우는|울었/, '뭉클한 순간', function(r){ return /뭉클/.test(r[8]) || /우는|울면서|울었|눈물/.test(r[3] + r[2]); }],
  [/멋진|멋있|멋짐|간지/, '멋진 순간', function(r){ return /멋짐/.test(r[8]); }],
  [/귀여운|귀엽|귀여/, '귀여운 순간', function(r){ return /귀여움/.test(r[8]); }],
  [/2세대|옛날|예전|추억|그 ?시절|오래된/, '옛날', function(r){ return r[7] && +r[7].slice(0, 4) < 2014 && +r[7].slice(0, 4) > 1980; }],
  [/올해|최신|요즘|최근/, '올해', function(r){ return /^2026/.test(r[7]); }],
  [/축구/, '축구', function(r){ return /축구/.test(r[8]); }], [/야구/, '야구', function(r){ return /야구/.test(r[8] + r[1]); }], [/농구/, '농구', function(r){ return /농구/.test(r[8] + r[1]); }],
  [/f1|에프원|레이싱/i, 'F1', function(r){ return /F1/.test(r[8]); }], [/게임|롤드컵|e스포츠/, '게임', function(r){ return /게임/.test(r[8] + r[1]); }], [/골프/, '골프', function(r){ return /골프/.test(r[8] + r[1]); }]
];
var STOP = /^(눈으로|것만|거만|걸로|하는|하는거|하루|사람의|나|내가|우리|또|더|것|거|걸|좀|다|만|의|에서|에게|한테|으로|로|를|을|이|가|는|은|도|랑|와|과|하고|그리고|그|저|이런|그런|영상|동영상|장면|순간|무대|노래|공연|모아|모아줘|모아와|모아서|찾아|찾아줘|찾아와|보여|보여줘|가져와|가져다|줘|주라|해줘|해|해라|보고|싶어|싶은|보고싶어|부탁해|부탁|있는|있어|나오는|나온|나와|본|볼|보는|여러|각도|카메라|눈|트리|심어|심어줘|만들어|만들어줘|빨리|제일|가장|많이|개|편|좋은|예쁜|사람|때|좋아하는|전부|모두|사진|클립)$/;
var N = {한: 1, 하나: 1, 두: 2, 둘: 2, 세: 3, 셋: 3, 네: 4, 넷: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 열두: 12, 열네: 14};
var norm = function(s){ return String(s || '').toLowerCase().replace(/[\s·.,'’‘"“”!?~()[\]#|–-]+/g, ''); };
var strip = function(w){ return w.replace(/(에서의|에서|에게|한테|이랑|랑|하고|으로|이가|들의|들이|들을|들|의|을|를|은|는|이|가|도|만|로|과|와|꺼|거)$/, '') || w; };
export function ears(ROW){
  var txt = ROW.map(function(r){ return norm(r[1] + r[2] + r[3] + r[8]); }), who = ROW.map(function(r){ return norm(r[1] + r[3]); }), CACHE = {};
  var hit = function(w){ if (CACHE[w]) return CACHE[w]; var a = [], one = w.length < 2, re = one ? new RegExp('(^|[ ·])' + (w === '골' ? '\\S*' : '') + w + '($|[ ·,’\'])') : null; for (var i = 0; i < ROW.length; i++) { if (one ? re.test(ROW[i][3]) || re.test(ROW[i][2]) : txt[i].indexOf(w) >= 0) a.push(i); } return CACHE[w] = a; };
  // 부탁 → 무엇을 찾나
  function read(q){ var out = {q: q, kinds: [], not: [], words: [], lost: [], n: 0, many: /여러 ?(눈|각도|카메라|자리|시점)|눈으로|카메라마다|각도/.test(q)}, s = ' ' + q.toLowerCase().replace(/[!?.,~"“”'‘’]/g, ' ') + ' ';
    s = s.replace(/([가-힣a-z0-9 ]+?)\s*(은|는|을|를)?\s*(빼고|말고|제외하고|빼줘|빼 줘|빼)(?=\s)/g, function(a, b){ var l = b.trim().split(/\s+/), w = strip(l.pop()); if (w) out.not.push(w); return ' ' + l.join(' ') + ' '; });
    s = s.replace(/(\d+|[한두세네]|하나|둘|셋|넷|다섯|여섯|일곱|여덟|아홉|열두|열네|열)\s*(개|편|장면|명)(만|씩|정도|쯤)?/g, function(a, b){ out.n = N[b] || +b || 0; return ' '; }); if (!out.n && /많이|잔뜩|다 가져|전부|모두/.test(s)) out.n = 14;
    var ws = s.trim().split(/\s+/).filter(Boolean); s = ' ' + ws.map(function(w){ return ALIAS[w] || ALIAS[strip(w)] || w; }).join(' ') + ' ';
    KIND.forEach(function(k){ if (k[0].test(s)) out.kinds.push(k); }); var rest = s; out.kinds.forEach(function(k){ rest = rest.replace(new RegExp(k[0].source, 'gi'), ' '); });
    var toks = rest.trim().split(/\s+/).filter(Boolean), i = 0; while (i < toks.length) { var two = i + 1 < toks.length ? norm(toks[i] + strip(toks[i + 1])) : ''; if (two.length > 3 && !STOP.test(toks[i]) && !STOP.test(toks[i + 1]) && hit(two).length && (!hit(norm(strip(toks[i]))).length || !hit(norm(strip(toks[i + 1]))).length)) { out.words.push(two); i += 2; continue; } var raw = toks[i], w = STOP.test(raw) ? '' : hit(norm(raw)).length ? norm(raw) : norm(strip(raw)); i++; if (!w || STOP.test(w) || /^(줘|해|와|요|봐)$/.test(w)) continue; if (hit(w).length) out.words.push(w); else out.lost.push(raw); }
    return out; }
  function find(p){ var n = ROW.length, sc = new Float32Array(n), cnt = new Uint8Array(n), i, need = p.words.length;
    p.words.forEach(function(w){ var h = hit(w), idf = Math.log(1 + n / h.length); h.forEach(function(i){ cnt[i]++; sc[i] += idf * (who[i].indexOf(w) >= 0 ? 1.5 : 1); }); });
    var bad = p.not.map(function(w){ return norm(w); }), nk = p.not.map(function(w){ return KIND.filter(function(k){ return k[0].test(w); })[0]; }), ok = [], near = [];
    for (i = 0; i < n; i++) { if (need && !cnt[i]) continue; var r = ROW[i]; if (bad.some(function(w, j){ return nk[j] ? nk[j][2](r) : w.length < 2 ? hit(w).indexOf(i) >= 0 : txt[i].indexOf(w) >= 0; })) continue; var miss = p.kinds.filter(function(k){ return !k[2](r); }), all = cnt[i] === need; if (all && !miss.length) ok.push(i); else if (all && miss.length && need) near.push([i, miss[0][1]]); }
    var part = false; if (!ok.length && need > 1) { var m = 0; for (i = 0; i < n; i++) if (cnt[i] && p.kinds.every(function(k){ return k[2](ROW[i]); })) m = Math.max(m, sc[i]); for (i = 0; i < n; i++) if (cnt[i] && sc[i] > m - .01 && p.kinds.every(function(k){ return k[2](ROW[i]); })) ok.push(i); part = ok.length > 0; }
    if (!ok.length && need && near.length) { ok = near.map(function(x){ return x[0]; }); part = near[0][1]; near = []; }
    if (!need && !p.kinds.length) ok = [];
    // 같은 공연만 줄줄이 나오지 않게 묶음마다 하나씩 돌아가며. 여러 눈으로 보고 싶다면 한 묶음을 다 꺼낸다
    var g = {}, order = []; ok.forEach(function(i){ var k = ROW[i][10] === 2 ? 'm' + i : ROW[i][1] + '|' + ROW[i][2]; if (!g[k]) { g[k] = []; order.push(k); } g[k].push(i); }); order.forEach(function(k){ g[k].sort(function(a, b){ return sc[b] - sc[a]; }); g[k].s = sc[g[k][0]] + (ROW[g[k][0]][10] === 2 ? (p.kinds.some(function(z){ return /순간$/.test(z[1]); }) ? 3 : 0) : 1.2) + Math.random() * .9; }); order.sort(function(a, b){ return (p.many ? g[b].length - g[a].length : 0) || g[b].s - g[a].s; });
    var out = []; if (p.many) order.forEach(function(k){ out = out.concat(g[k]); }); else for (var d = 0, more = true; more; d++) { more = false; order.forEach(function(k){ if (g[k][d] != null) { out.push(g[k][d]); more = true; } }); }
    return {ids: out, near: near, part: part}; }
  return {read: read, find: find, row: function(i){ return ROW[i]; }, kinds: KIND, n: ROW.length};
}
// 많이 힘든 말. 다른 어떤 대답보다 먼저 상담 전화를 알린다(들판과 나무가 함께 쓴다)
export const CRISIS = /죽고 ?싶|죽을래|자해|사라지고 ?싶|끝내고 ?싶|살기 ?싫|죽어 ?버리/;
// 찾아 달라는 말이 아닌 말: 기분 · 인사 · 뭐 볼까. 찾는 척하지 않고 알아듣고, 볼 것을 권한다
const CHAT = [
  [/^(안녕|하이|헬로|ㅎㅇ|반가)/, '안녕! 누구 보러 왔어?', ['여상이 웃는 순간', '손흥민 골 여러 눈으로', '고양이']],
  [/심심|지루|할 ?거 ?없/, '심심할 땐 웃긴 거지. 하나 골라 봐', ['웃긴 순간 다섯 개', '고양이', '웃긴 무대']],
  [/우울|슬퍼|힘들|지쳤|지친다|속상|울고 ?싶/, '오늘 힘들었구나. 말 안 해도 돼, 옆에서 같이 볼게', ['귀여운 순간 다섯 개', '고양이', '뭉클한 순간 세 개']],
  [/기분 ?좋|신나|행복/, '좋은 날엔 신나는 걸로 가야지', ['여름 노래 무대', '콘서트 관객석', '멋진 순간 다섯 개']],
  [/뭐 ?볼까|볼 ?거 ?없|추천 ?해|골라 ?줘$|아무거나|알아서/, '셋 중에 끌리는 거 하나만 골라', ['설레는 순간 다섯 개', '손흥민 골 여러 눈으로', '옛날 2세대 무대']],
  [/잠이? ?안 ?와|못 ?자겠|졸려|잠 ?온다/, '잠은 내일의 내가 자겠지. 조용한 걸로 볼래?', ['아이유 무대', '고양이', '뭉클한 순간 세 개']],
  [/배고|뭐 ?먹/, '먹는 건 나도 못 가져와. 일하는 사람 구경은 어때?', ['김밥 가게 알바의 눈', '알바하는 사람의 하루', '웃긴 순간 다섯 개']],
  [/너 ?(는 ?)?(누구|뭐야|이름)|뭐 ?(를 ?)?할 ?수|뭘 ?할 ?수|뭐 ?해 ?줘/, '우리는 레몬 친구 일곱. 말하면 영상을 물어 와서 나무에 걸어. 여기 없으면 유튜브까지 다녀와', ['에이티즈 산 직캠', '페이커 마지막 한타', '오타니 홈런 관중석에서']]
];
export const chat = (q) => { q = String(q || '').trim(); const hit = q.length > 22 || CRISIS.test(q) ? null : CHAT.find((x) => x[0].test(q)); return hit ? { say: hit[1], opts: hit[2] } : null; };
// 상자에 없는 말이 있거나 하나도 없으면 유튜브에 다녀온다
export const outside = (p, r) => p.lost.some((x) => x.length > 1) || r.part === true && p.words.length > 1 || !r.ids.length && p.words.length > 0;
