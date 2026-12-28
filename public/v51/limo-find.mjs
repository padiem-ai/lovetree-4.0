// #3063 리모네: 말로 순간 찾기의 규칙(디자인 v7.3 limo.js 의 낱말 나누기와 점수). 화면도 서버도 부르지 않는 순수한 셈이라 따로 시험한다.
// AI 가 아니다. 적힌 글자에서만 찾는다.
// 낱말 맞추기는 느슨하다: 띄어쓰기와 대소문자가 달라도 찾고, 낱말 여럿 가운데 일부만 맞아도 보여 주되 많이 맞은 것이 위로 온다.
const STOP = /^(그|저|이|거|것|게|영상|동영상|장면|순간|부분|트리|찾아|찾아줘|찾아봐|찾기|줘|줄래|보여|보여줘|있는|있던|나오는|나온|나왔던|하는|하던|했던|한|할|좀|다|그런|이런|비슷한|말하는|말한|말했던|언제|어디|누가|뭐|해줘|하고|하니까|막|아주|너무|제일|같은|거기|그거|이거|저거)$/;
const JOSA = /(이가|이는|이를|이의|에게|한테|에서|이랑|하고|처럼|보다|까지|부터|으로|이|가|은|는|을|를|의|도|랑|로|와|과|야|아)$/;
const VERB = /(는|던|서|고|니까|요|해|어|아|기|며|면|지|네|냐|자|러)$/;
// 뜻이 같은 말 몇 가지(다른 나라 말로 적힌 글도 걸리게). 더 넓은 뜻풀이는 하지 않는다.
const SAME = [['안아', '안으', '안겨', '포옹', '허그', 'hug'], ['뽀뽀', '키스', 'kiss'], ['울었', '우는', '울어', '눈물', 'cry', 'tear'], ['웃는', '웃음', '웃다', '미소', 'smile', 'laugh'], ['달려', '뛰어', 'run'], ['춤', '안무', '댄스', 'dance'], ['노래', '보컬', 'sing', 'vocal'], ['윙크', 'wink'], ['장난', '놀려', '놀리', 'tease'], ['귀여', '귀엽', 'cute'], ['팬싸', '사인회', 'fansign'], ['질투', 'jealous'], ['막내', 'maknae']];
export const WEIGHT = { memo: 5, note: 5, title: 2, tree: 1 };
const low = (s) => String(s || '').normalize('NFKC').toLowerCase();
const flat = (s) => low(s).replace(/\s+/g, '');
// 짧은 영어 낱말(ai, rm)은 다른 낱말 속 글자로 걸리지 않게 낱말째로 본다.
const has = (text, w) => (/^[a-z0-9]{1,3}$/.test(w) ? new RegExp('(?:^|[^a-z0-9])' + w + '(?=$|[^a-z0-9])').test(low(text)) : flat(text).includes(flat(w)));
// 뷔 · 산 · 진 · RM 처럼 짧은 이름은 다른 낱말 속 글자(부산 · 사진 · VVV)에 걸리지 않게 이름으로 쓰인 것만 본다(디자인 11판)
const SHORT = /^([a-z0-9]{1,2}|[가-힣])$/, safe = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const alone = (text, w) => new RegExp(/^[a-z0-9]/.test(w) ? '(?:^|[^a-z0-9])' + safe(w) + '(?:$|[^a-z0-9])' : w.length > 1 ? safe(w) : '(?:^|[^가-힣])' + w + '(?:$|[^가-힣]|(?:이랑|이가|이는|한테|에게|[이가은는을를의도야와랑])(?![가-힣]))').test(low(text));
// 짧은 이름을 부른 말이면, 그 이름이 있는 순간인가. 트리 이름에서는 한글 이름만 본다
const called = (word, r) => word.alt.some((w) => ['memo', 'note', 'title'].some((k) => r.fields[k] && alone(r.fields[k], w)) || /[가-힣]/.test(w) && !!r.fields.tree && alone(r.fields.tree, w)) || !!r.m.people?.includes?.(word.who);

// 말 → 찾을 낱말. people = 글에서 사람을 찾는 함수(이름 열쇠 목록을 돌려준다), nameOf = 열쇠의 이름, one = 한 글자 이름의 열쇠.
// 낱말 하나 = { alt: [같은 뜻의 꼴], who: 사람 열쇠, nm: 짧은 이름인가 }. 같은 낱말은 한 번만 센다.
export function split(text, { people = () => [], nameOf = (id) => id, one = () => '' } = {}) {
  const raw = low(text).replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim().split(' ').filter((w) => w && !STOP.test(w));
  const words = [], seen = new Set();
  const push = (word) => { const key = word.who ? 'who:' + word.who : 'word:' + (word.alt[0] || ''); if (!key || seen.has(key)) return; seen.add(key); words.push(word); };
  const name1 = (id, alt) => { const nm = alt.some((w) => SHORT.test(w)); push(nm ? { who: id, nm, alt: [...new Set([...alt, ...(/^[a-z0-9]+$/.test(id) ? [id] : [])])] } : { who: id, alt }); };
  for (const id of people(text)) {
    const name = low(nameOf(id)), alt = [...new Set([name.split(' ').at(-1), name])].filter(Boolean);
    if (alt.length) name1(id, alt);
  }
  for (const w of raw) {
    const b = w.length < 3 ? w.replace(/(?<=.)[이가은는을를의]$/, '') : '';
    if (!/^[가-힣]$/.test(b) || words.some((x) => x.alt.includes(b))) continue;
    const id = one(b); if (id) name1(id, [...new Set([b, low(nameOf(id))])]);
  }
  for (const w of raw) {
    if (words.some((x) => x.nm && x.alt.includes(w.replace(/(?<=.)[이가은는을를의]$/, '')))) continue;
    let base = w.length > 2 ? w.replace(JOSA, '') : w;
    if (base.length < 2) base = w;
    if (base.length < 2 && !/[\u3040-\u30ff\u4e00-\u9fff가-힣]/.test(base)) continue;
    if (words.some((x) => x.who && x.alt.some((a) => a.split(' ').some((part) => part === base || part === w || part.length > 1 && w.startsWith(part))))) continue;
    const alt = [...new Set([base, w, flat(base), flat(w)])].filter(Boolean);
    if (/^[가-힣]{3,}$/.test(base) && VERB.test(base)) alt.push(base.slice(0, 2));
    const same = SAME.find((s) => s.some((x) => alt.some((a) => (/^[a-z]/.test(x) ? a === x : a.startsWith(x)))));
    if (same) alt.push(...same);
    push({ who: '', alt: [...new Set(alt)] });
  }
  return { words: words.slice(0, 8), phrase: raw.join('').slice(0, 40) };
}

// 적은 말의 갈 곳(#3184). 'write' = 읽고 써야 하는 부탁이라 AI 대화로 · 'find' = 순간 찾기 · 'both' = 헷갈리니 먼저 찾고 [AI에게 물어보기]를 함께 둔다.
const WRITE = /(설명|요약|분석|비교|번역|정리|해석)\s*(좀\s*)?해\s*(줘|주세요|주라|줄래|봐|줄 수)|(글|문장|편지|시|가사|답장|댓글|문구|이야기|제목|이름|한마디)[^.!?\n]{0,16}?(써|지어|적어|다듬어|고쳐)\s*(줘|주세요|주라|줄래|봐)|\b(explain|summari[sz]e|translate|rewrite)\b|\bwrite (me |a |an |my )/i;
const SEEK = /(찾아|보여|틀어)\s*(줘|주세요|주라|줄래|봐)|찾기|찾을래/;
const ASKING = /[?？]\s*$|어때|어떻게|어떡|왜|뭐야|뭔가요|무슨 뜻|알려\s*(줘|주세요)|추천|할까|인가요|나요|까요|방법/;
export function kindOf(text, lang = 'ko') {
  const s = String(text || '').trim();
  if (WRITE.test(s)) return 'write';
  if (SEEK.test(s)) return 'find';
  if (ASKING.test(s) || s.length > 30) return 'both';
  return s.split(/\s+/).length > (lang === 'ko' ? 5 : 3) ? 'both' : 'find';
}

// 순간 하나의 점수. fields = { memo, note, title, tree }. 어디에서 맞았는지(why)와 그 글을 함께 돌려준다. 하나도 안 맞으면 null.
export function score(q, fields, { people = () => [], also = () => false } = {}) {
  let hit = 0, n = 0, why = '', best = 0;
  for (const word of q.words) {
    let top = 0;
    for (const k of Object.keys(WEIGHT)) {
      const text = fields[k];
      if (!text || WEIGHT[k] <= top) continue;
      if (word.nm ? word.alt.some((w) => (k !== 'tree' || /[가-힣]/.test(w)) && alone(text, w)) : word.who && people(text).includes(word.who) || word.alt.some((w) => has(text, w)) || !word.who && also(word.alt[0], text)) { top = WEIGHT[k]; if (top > best) { best = top; why = k; } }
    }
    if (top) { hit++; n += top; }
  }
  if (q.phrase.length > 2) for (const k of ['memo', 'note', 'title']) if (fields[k] && flat(fields[k]).includes(q.phrase)) { n += 8; if (!hit) { hit = 1; why = k; } break; }
  return hit ? { hit, n, why, text: fields[why] || '' } : null;
}

// 낱말 여럿 가운데 일부만 맞아도 보여 준다. 많이 맞은 것 · 무거운 곳(메모·한마디)에서 맞은 것 · 내 것 · 먼저 온 것 차례.
export function order(q, rows, opt = {}) {
  const short = q.words.filter((w) => w.nm), got = rows.filter((r) => short.every((w) => called(w, r))).map((r) => ({ ...r, ...(score(q, r.fields, opt) || { hit: 0 }) })).filter((r) => r.hit);
  const sorted = got.map((r, i) => ({ r, i })).sort((a, b) => b.r.hit - a.r.hit || b.r.n - a.r.n || Number(b.r.mine) - Number(a.r.mine) || a.i - b.i).map((x) => x.r);
  return sorted;
}
export function rank(q, rows, opt = {}) {
  const seen = new Set();
  return order(q, rows, opt).filter((r) => { const k = spot(r.m); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 24);
}
export const spot = (m) => m.id + ' ' + Math.round(m.start || 0);

// 맞은 낱말이 보이게 글을 자른다: [앞, 맞은 글, 뒤]
export function cut(text, q) {
  const s = String(text || '').replace(/\s+/g, ' ').trim(), l = s.toLowerCase();
  let at = -1, w = '';
  if (l.length === s.length) for (const word of q.words) for (const x of word.alt) { const k = l.indexOf(x); if (k >= 0 && (at < 0 || x.length > w.length)) { at = k; w = x; } }
  if (at < 0) return [s.slice(0, 70), '', ''];
  const from = Math.max(0, at - 16);
  return [(from ? '…' : '') + s.slice(from, at), s.slice(at, at + w.length), s.slice(at + w.length, at + w.length + 40)];
}
