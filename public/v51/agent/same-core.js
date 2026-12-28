// 영상 주소 하나와 "이때 여상이 다 골라 줘"(디자인 11판 same.py): 누구의 언제인지 알아내 같은 때의 그 사람 영상을 고른다.
//   우리 서버에 이미 있는 길만 쓴다: 제목은 /api/youtube/oembed, 찾기는 /api/youtube/search(회원만, 하루 횟수가 있다). 그래서 부탁 하나에 찾기는 한 번이다.
//   날짜는 제목에 적힌 것만 믿는다. 올린 날은 서버가 주지 않으므로 짐작하지 않는다.

const VID = /(?:youtu\.be\/|\/shorts\/|\/live\/|\/embed\/|[?&]v=)([\w-]{11})(?![\w-])/;
const CHORE = /이\s*영상|이때|그때|그날|이날|다\s*골라|전부|모두|진짜|제일|직캠|영상|사진|무대|순간|골라|모아|찾아|보여|가져|주라|줄래|예뻤던|예쁜|이쁜|나온|나오는|[.!?~,]/g;
// 돈을 내고 받는 메시지를 옮긴 것과 숙소까지 따라간 것은 넣지 않는다
const PAID = /보이스 ?팝|라이브 ?팝|팝 ?라이브|(?:live|voice) ?pop|버블|bubble|프롬|fromm|멤버십|유료|숙소|사생/i;
const two = (n) => String(n).padStart(2, '0'), DAY = 864e5;
export function dayOf(s) {
  for (const m of String(s || '').matchAll(/(?<!\d)(20\d\d|\d\d)[.\-/ ]{0,2}(0[1-9]|1[0-2])[.\-/ ]{0,2}(0[1-9]|[12]\d|3[01])(?!\d)/g)) {
    const t = Date.UTC(Number(m[1]) + (m[1].length === 2 ? 2000 : 0), m[2] - 1, m[3]), d = new Date(t);
    if (d.getUTCDate() === Number(m[3]) && t >= Date.UTC(2005, 0, 1) && t <= Date.now() + DAY) return d.getUTCFullYear() + '-' + two(d.getUTCMonth() + 1) + '-' + two(d.getUTCDate());
  }
  return '';
}
let names = null;
const people = () => (names ??= fetch('/v51/know/who.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then((j) => Object.keys(j.p).filter((k) => k.startsWith('p:')).map((k) => { const [a, b] = k.slice(2).split('|'); return b ? [b, a] : [a, '']; }).sort((x, y) => y[0].length - x[0].length)).catch((e) => { names = null; throw e; }));
export function whoIn(list, ask, title) {
  const called = ([n]) => ask.includes(n) && (n.length > 1 || new RegExp('(^|\\s)' + n + '(이|의|은|는|가|을|를|만|\\s|$)').test(ask)), hit = list.find(called), same = hit ? list.filter(([n]) => n === hit[0]) : [];
  return (same.length > 1 && same.find(([, t]) => t && (title + ' ' + ask).includes(t))) || hit || list.find(([n, t]) => n.length > 1 && title.includes(n) && (!t || title.includes(t))) || null;
}
// 찾은 것 가운데 같은 사람 · 같은 때(열흘 안)만, 가까운 차례로
export function pick(found, { id, who, team, day, word, rivals }) {
  const words = word.toLowerCase().split(' ').filter(Boolean), out = [];
  found.forEach((x, i) => {
    const t = String(x.title || ''), len = Number(x.durationSeconds) || 0, d = dayOf(t), hit = words.some((w) => t.toLowerCase().includes(w));
    if (x.videoId === id || !/^[\w-]{11}$/.test(x.videoId || '') || PAID.test(t) || who && !t.includes(who) || len > 2400) return;
    if (team && !t.includes(team) && rivals.some((r) => r && r !== team && t.includes(r))) return;      // 이름만 같은 다른 팀
    const far = d && day ? Math.abs(Date.parse(d) - Date.parse(day)) / DAY : null; if (!hit && (far === null || far > 10)) return;      // 언제인지 모르거나 다른 때의 것은 넣지 않는다
    out.push([hit && (far === null || far <= 10) ? 0 : far === 0 ? 1 : far !== null && far <= 3 ? 2 : 3, far || 0, i, { id: x.videoId, title: t.slice(0, 120), len, day: d, same: far === 0 }]);
  });
  return out.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).slice(0, 24).map((x) => x[3]);
}
const get = async (path) => { const r = await fetch(path, { credentials: 'same-origin', headers: { accept: 'application/json' } }); const j = (r.headers.get('content-type') || '').includes('json') ? await r.json() : null; if (!r.ok || !j) throw Object.assign(new Error(String(r.status)), { status: r.status, code: j?.error?.code || '' }); return j; };
// 답: {who, team, day, items} 또는 {why: 'login' · 'limit' · 'when' · 'off'}
// member: 회원인지 묻는 함수(화면마다 다르다)
export async function sameTime(text, member) {
  const id = VID.exec(text)?.[1]; if (!id) return { why: 'off' };
  if (!await member()) return { why: 'login' };
  const ask = text.replace(/https?:\/\/\S+/g, ' ').replace(/\s+/g, ' ').trim();
  try {
    const [list, meta] = await Promise.all([people(), get('/api/youtube/oembed?v=' + id)]), title = String(meta.title || ''), got = whoIn(list, ask, title), [who, team] = got || ['', ''], day = dayOf(title);
    if (!who) return { who: '', items: [] };
    const word = ask.replace(who, ' ').replace(team || '\0', ' ').replace(CHORE, ' ').split(/\s+/).filter((w) => w.length > 1 && !/^(이|가|는|은|을|를|의|다|좀|만|줘|봐|와|해|요|때|거|것)+$/.test(w)).join(' ').slice(0, 40);
    if (!day && !word) return { why: 'when', who };
    const q = [team, who, word || day.slice(2).replaceAll('-', ''), '직캠'].filter(Boolean).join(' '), found = await get('/api/youtube/search?q=' + encodeURIComponent(q));
    return { who, team, day, items: pick(Array.isArray(found.items) ? found.items : [], { id, who, team, day, word, rivals: list.filter(([n]) => n === who).map(([, t]) => t) }) };
  } catch (e) { return { why: e.status === 401 ? 'login' : e.code === 'youtube_search_limit' ? 'limit' : 'off' }; }
}
// 상자에 없는 것을 유튜브에서 찾는다(디자인 11판 same.py 의 hunt). 제목에 부탁한 말이 있는 것만, 많이 맞는 차례로. 부탁 하나에 찾기는 한 번이다.
// 답: { items } 또는 { why: 'login' · 'limit' · 'off' · 'skip' }. skip 은 찾을 말이 없거나 찾지 않는 말이라 다녀오지 않은 것이다
const ADULT = /19금|성인|노출|야한|섹시|벗방|nude|sexy|엉덩|가슴|허벅|속옷|비키니/i;
const DULL = new Set('영상 순간 장면 무대 모아 모아줘 찾아 찾아줘 보여 보여줘 가져와 골라 골라줘 줘 좀 다 전부 개 여러 제일 가장 많이 나오는 나온 있는 하는 하는거 거 것 내 나 유튜브 유튜브에서'.split(' '));
export const wordsOf = (text) => String(text || '').replace(/\d+\s*(개|편|장면)|[?!.,~"“”]/g, ' ').trim().slice(0, 80).split(/\s+/).map((w) => (w.length > 2 ? w.replace(/(에서|에게|이랑|랑|하고|의|을|를|은|는|이|가|도|만)$/, '') : w)).filter((w) => w.length > 1 && !DULL.has(w)).slice(0, 6);
export function choose(found, words) {
  const flat = (s) => String(s || '').replace(/\s+/g, '').toLowerCase(), seen = new Set(), out = [];
  found.forEach((x, i) => {
    const t = String(x.title || ''), len = Number(x.durationSeconds) || 0, all = flat(t + (x.channelTitle || '')), hit = words.filter((w) => all.includes(flat(w))).length;
    if (!/^[\w-]{11}$/.test(x.videoId || '') || seen.has(x.videoId) || PAID.test(t) || ADULT.test(t) || len > 5400 || !hit) return;
    seen.add(x.videoId); out.push([-hit, i, { id: x.videoId, title: t.slice(0, 120), by: String(x.channelTitle || '').slice(0, 60), len }]);
  });
  return out.sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 12).map((x) => x[2]);
}
export async function hunt(text, member) {
  const words = wordsOf(text); if (!words.length || ADULT.test(text) || PAID.test(text)) return { why: 'skip' };
  if (!await member()) return { why: 'login' };
  try { const found = await get('/api/youtube/search?q=' + encodeURIComponent(words.join(' '))); return { items: choose(Array.isArray(found.items) ? found.items : [], words) }; }
  catch (e) { return { why: e.status === 401 ? 'login' : e.code === 'youtube_search_limit' ? 'limit' : 'off' }; }
}
export const WHY = {
  login: '유튜브에서 찾는 건 로그인하면 해 줄 수 있어.', limit: '오늘은 유튜브에서 찾을 수 있는 만큼 다 찾았어. 내일 다시 해 줘.',
  when: '제목에 날짜가 없어서 언제인지 모르겠어. 무슨 무대인지 같이 적어 줘.', off: '지금은 유튜브에서 못 찾았어. 잠깐 뒤에 다시 해 줘.'
};
