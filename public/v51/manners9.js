'use strict';
// 거친 말 거르기(디자인 12판 manners9.js 옮김). 규칙은 manners.json 하나이고, 서버도 같은 표로 한 번 더 본다.
// 보내기 전에 한 번 거르고, 걸리면 까닭을 알려 주고 보내지 않는다. 쓴 글은 칸에 그대로 남는다.
let rule = null;
const load = () => rule ??= fetch('/v51/manners.json').then((r) => r.json()).then((j) => ({ ...j, set: j.규칙.map(([w, x]) => [w, new RegExp(x, 'i')]) })).catch(() => { rule = null; return null; });
const plain = (t) => [...String(t).normalize('NFC')].map((c) => c >= 'ㄱ' && c <= 'ㆎ' ? c : c.normalize('NFKC')).join('').replace(/[\u200b-\u200f\u2060\ufeff\u3164\u115f\u1160]/g, '');
// 규칙을 못 불러오면 거르지 않고 보내게 빈 까닭을 돌려준다
export async function why(text) { const r = await load(), t = plain(text); return r?.set.find(([, x]) => x.test(t))?.[0] || ''; }
let at = 0;
export const told = () => Date.now() - at < 900;      // 알림이 겹쳐 두 번 나오지 않게
export function say(w) { void load().then((r) => { at = Date.now(); setTimeout(() => LT.toast(r?.말[w] || r?.말.rude || '다르게 적어 주세요'), 40); }); }
// 서버로 보내기 전에. 걸리면 까닭을 알리고 참을 돌려준다(보내지 않는다)
export async function gate(method, data) {
  const r = await load(), k = r?.칸[method]; if (!k) return true;
  for (const x of k) if (typeof data?.[x] === 'string') { const w = await why(data[x]); if (w) { say(w); return false; } }
  return true;
}

// 보내기 전에 거르고, 걸리면 표 붙은 오류를 던진다(부르는 곳은 짧게)
export async function guard(method, data) { if (!await gate(method, data)) { const e = new Error('422'); e.manners = true; throw e; } }
