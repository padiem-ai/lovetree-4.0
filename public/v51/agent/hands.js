// 에이전트의 손(디자인 11판 hands.js 가운데 진짜 에이전트가 쓰는 것): 나무의 가지, 되돌리기, 멈춘 곳, 적어 둔 돈. 기억을 만지는 것은 여기로만 한다.
const KST = 9 * 3600e3, pad = (n) => String(n).padStart(2, '0');
const 날 = (ms) => { const d = new Date(ms + KST); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
const 한 = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉'], 하나 = ['', '하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉'], 십 = ['', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔'];
const 받침 = (w) => { const s = String(w), c = s.charCodeAt(s.length - 1) - 0xAC00; return c >= 0 && c < 11172 && c % 28 > 0; };
export const 말 = {
  // 몇(6) → 여섯 · 몇(1) → 한 · 몇(2, true) → 둘
  몇: (n, 홀로) => (n < 1 || n > 99 ? String(n) : !홀로 && n === 20 ? '스무' : 십[Math.floor(n / 10)] + (홀로 ? 하나 : 한)[n % 10]),
  길이: (x) => { const s = Math.round(x); if (s < 60) return s + '초'; const m = Math.floor(s / 60), r = s % 60; if (s >= 600 || !r) return m >= 60 ? Math.floor(m / 60) + '시간' + (m % 60 ? ' ' + m % 60 + '분' : '') : m + '분'; return m + '분 ' + r + '초'; },
  시계: (x) => { const s = Math.floor(x), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? h + ':' + pad(m) : m) + ':' + pad(s % 60); },
  날말: (d) => Number(d.slice(5, 7)) + '월 ' + Number(d.slice(8)) + '일',
  으로: (w) => { const c = (w.charCodeAt(w.length - 1) - 0xAC00) % 28; return w + (/[가-힣]$/.test(w) && c && c !== 8 ? '으로' : '로'); },
  이야: (w) => w + (받침(w) ? '이야' : '야'),
  원: (n) => Number(n).toLocaleString('ko-KR') + '원'
};
export const fresh = () => ({ v: 1, 대화: [], 가지: [], 끝낸: [], 멈춘곳: {}, 막힌: {}, 장부: [], 되돌릴: [], 마지막: null, 모드: '', 보는중: '' });
export function hands(기억, 바뀜) {
  let 번 = 0; const 새id = (머리) => 머리 + Date.now().toString(36) + 번++, 가지 = (id) => 기억.가지.find((g) => g.id === id);
  const 손 = {
    말, 오늘: () => 날(Date.now()),
    가진것: () => { const o = {}; for (const g of 기억.가지) for (const x of g.items) o[x.id] = 1; return o; },
    찾기: (id) => { for (const g of 기억.가지) { const x = g.items.find((y) => y.id === id); if (x) return x; } return null; },
    가지심기: (x) => { const g = { id: 새id('g'), ...x }; 기억.가지.push(g); 기억.되돌릴.push({ 무엇: '가지', id: g.id }); 바뀜(); return g; },
    가지고치기: (id, items) => { const g = 가지(id); if (!g) return null; 기억.되돌릴.push({ 무엇: '가지고침', id, 전: g.items }); g.items = items; 바뀜(); return g; },
    가지뽑기: (id) => { const g = 가지(id); if (!g) return null; 기억.가지 = 기억.가지.filter((x) => x !== g); 기억.되돌릴 = 기억.되돌릴.filter((k) => k.id !== id); 바뀜(); return g; },
    끝낸일적기: (무엇, 가지id) => { 기억.끝낸.push({ id: 새id('e'), 무엇, 가지: 가지id || '' }); if (기억.끝낸.length > 12) 기억.끝낸.shift(); 바뀜(); },
    되돌리기: () => {
      const k = 기억.되돌릴.pop(); if (!k) return null;
      if (k.무엇 === '장부') { const x = 기억.장부.find((y) => y.id === k.id); if (!x) return 손.되돌리기(); k.이름 = x.무엇 + ' ' + 말.원(x.원); 기억.장부 = 기억.장부.filter((y) => y !== x); }
      else { const g = 가지(k.id); if (!g) return 손.되돌리기(); k.이름 = g.이름; if (k.무엇 === '가지') 기억.가지 = 기억.가지.filter((x) => x !== g); else g.items = k.전; }
      바뀜(); return k;
    },
    멈춘곳적기: (id, 초) => { 기억.멈춘곳[id] = Math.floor(초); 바뀜(); },
    막힘적기: (id) => { 기억.막힌[id] = 1; 바뀜(); },
    장부적기: (무엇, 원) => { const z = { id: 새id('m'), 무엇, 원, 날: 손.오늘() }; 기억.장부.push(z); 기억.되돌릴.push({ 무엇: '장부', id: z.id }); 바뀜(); },
    장부빼기: (id) => { 기억.장부 = 기억.장부.filter((x) => x.id !== id); 바뀜(); },
    장부합: (달) => 기억.장부.filter((x) => x.날.slice(0, 7) === 달).reduce((a, x) => a + x.원, 0)
  };
  return 손;
}
