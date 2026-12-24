// #3184: "여상이랑 산이 웃는 순간 모아 줘" 에서 누구 · 느낌 · 낱말을 규칙으로 읽고, 순간을 고른다. 화면도 서버도 AI 도 부르지 않는 순수한 셈이라 따로 시험한다.
import { split, score } from './limo-find.mjs';

const ASKS = /(트리|모음|모음집|플레이리스트|플리)(를|을|로|도)?.{0,12}(만들|모아|엮|짜)|(만들어|모아|엮어)\s?(줘|주세요|줄래|주라|봐)|\b(make|build|plant)\b.{0,20}\btree\b/i, HOW = /(어떻게|방법|어디서|하려면|\bhow\b)/i;
export const asked = (text) => ASKS.test(text) && !HOW.test(text);
const LIST = /https?:\/\/[^\s<>"']*youtu[^\s<>"']*[?&]list=[\w-]{8,}[^\s<>"']*/i;
export const listUrl = (text) => LIST.exec(String(text || ''))?.[0] || '';

// 느낌을 부르는 말. 차례는 feel.js 와 같다: 설렘 · 웃음 · 뭉클 · 멋짐 · 귀여움.
const FEELS = [/설레|설렘|심쿵|두근|심장/i, /웃기|웃긴|웃는|웃음|웃었|빵 ?터|ㅋㅋ/i, /뭉클|울컥|눈물|감동|찡한/i, /멋있|멋진|멋짐|간지/i, /귀여|귀엽|졸귀/i];
const FEEL_SEEK = [['설레', '심쿵'], ['웃는', '웃긴'], ['뭉클', '울컥'], ['멋있', '멋진'], ['귀여', '귀엽']];
export const feelHit = (k, text) => FEELS[k].test(String(text || ''));
const APART = /(따로|각각|아무나|한\s?명이라도|또는|이나 )/;
// 부탁에만 쓰이는 말은 찾을 낱말이 아니다.
const PLAIN = /^(트리|모음|모음집|플레이리스트|플리)(를|을|로|도|에)?$|^(만들|모아|모으|엮|짜줘|골라|추려|담아)|^(둘|셋|넷|함께|같이|나온|나오는|있는|순간|장면|영상|부분|때|것|거|만|따로|각각|아무나|다|좀|전부|모두|한|명이라도|한명이라도|줘|주세요|줄래|주라|봐|해줘|이|그|새|내|우리|make|build|plant|a|the|tree|me|of|with|and|moments?|please)(이서|이|들|들만|들을|들로|만|을|를|로|으로|은|는|의|도)?$/i;
const JOSA = '(?:이)?(?:랑|이랑|과|와|하고|의|가|는|은|을|를|도|만|한테|이가|이는)?';
const safe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const near = (call, must = false) => new RegExp('(^|[^가-힣a-zA-Z])' + safe(call) + (must ? '(?:이|이랑|랑|과|와|하고|이가|의|만)' : JOSA) + '(?![가-힣a-zA-Z])', 'i');

// names: [{ id, call: 부르는 이름, full }], match(글) = 글에서 찾은 사람 번호들, mine = 내 순간에 나온 사람 번호들.
// 다른 뜻으로도 흔히 쓰는 한 글자 이름(산)은 다른 사람과 함께 부르거나, 내 순간에 있거나, 이름처럼 부른 때에만 사람으로 본다.
const COMMON = new Set(['산']);
export function read(text, { names = [], match = () => [], mine = new Set() } = {}) {
  const s = String(text || '').replace(/\s+/g, ' ').trim(), at = new Map(), put = (id, i) => { if (!at.has(id)) at.set(id, i < 0 ? 999 : i); };
  for (const id of match(s)) { const n = names.find((x) => x.id === id); put(id, n ? s.search(near(n.call)) : -1); }
  for (const n of names) if (!COMMON.has(n.call) && near(n.call).test(s)) put(n.id, s.search(near(n.call)));
  for (const n of names) if (COMMON.has(n.call) && near(n.call).test(s) && (at.size || mine.has(n.id) || near(n.call, true).test(s))) put(n.id, s.search(near(n.call)));
  const who = [...at].sort((a, b) => a[1] - b[1]).map((x) => x[0]).slice(0, 4), feels = FEELS.flatMap((r, k) => (r.test(s) ? [k] : []));
  let rest = ' ' + s + ' ';
  for (const id of who) { const n = names.find((x) => x.id === id); if (n) for (const x of [n.full, n.call]) rest = rest.replace(new RegExp(near(x).source, 'gi'), '$1 '); }
  const left = rest.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim().split(' ').filter((w) => w && !PLAIN.test(w) && !FEELS.some((r) => r.test(w)));
  return { who, feels, words: split(left.join(' ')).words.slice(0, 5), both: who.length > 1 && !APART.test(s) };
}

export const once = (rows) => { const seen = new Set(); return rows.filter((r) => { const k = r.m.id + ' ' + Math.round((r.m.start || 0) / 3); return !seen.has(k) && seen.add(k); }); };
const hits = (r, q, opt) => q.words.filter((w) => score({ words: [w], phrase: '' }, { ...r.fields, memo: r.mine ? r.fields.memo : '' }, opt)).length;
// 느낌은 고른 것으로 본다. 남의 공개 순간만은 느낌 칸을 믿을 수 없어 적힌 말에서 보일 때 맞는 것으로 친다.
// 고르기. hit(번호, 나온 사람들) = 그 사람이 나오나(그룹이면 멤버가 나와도 맞다). least = 맞아야 하는 낱말 수(적지 않으면 모두). whoOf(순간) = 나온 사람들, moodOf(순간) = 느낌 번호. 내 메모는 내 순간에서만 본다.
export function pick(rows, q, { whoOf, moodOf, hit = (p, who) => who.includes(p) }, opt = {}, least = q.words.length) {
  const got = once(rows).filter((r) => {
    if (q.who.length) { const who = whoOf(r); if (!(q.both ? q.who.every((p) => hit(p, who)) : q.who.some((p) => hit(p, who)))) return false; }
    if (q.feels.length && !q.feels.some((k) => moodOf(r) === k || !r.mine && !r.t?.shelf && feelHit(k, [r.fields.note, r.fields.title].filter(Boolean).join(' ')))) return false;
    return hits(r, q, opt) >= least;
  });
  return least < q.words.length ? got.map((r, i) => [r, hits(r, q, opt), i]).sort((a, b) => b[1] - a[1] || a[2] - b[2]).map((x) => x[0]) : got;
}
// 공개 순간 찾기로 보낼 낱말: 부른 이름과 적은 낱말. 느낌만 골랐으면 그 느낌을 적은 말로 찾는다.
export function seek(q, callOf) {
  const l = [...q.who.map(callOf), ...q.words.map((w) => String(w.alt[0] || '').trim())].filter(Boolean);
  return [...new Set(l.length ? l : q.feels.flatMap((k) => FEEL_SEEK[k]))].slice(0, 6);
}
