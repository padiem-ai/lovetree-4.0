// 볼 수 없는 영상 미리 알기(디자인 11판 dead.js 에서 장면 고르기가 쓰는 만큼, #3376 #3224).
//   유튜브의 공개된 길(oembed)에 번호만 물어본다. 답은 이 화면이 떠 있는 동안만 기억하고, 기기에도 서버에도 적지 않는다. 못 물어본 것은 볼 수 있는 것으로 둔다.
const bad = new Set(), good = new Set(), asking = new Map(), YT = /^[\w-]{11}$/;
let burst = [];
export const has = (id) => bad.has(id);
// 100: 삭제됨. 101 · 150: 다른 사이트에서 막음. 짧은 사이에 잇달아 막히면 영상이 아니라 유튜브가 이 기기를 잠깐 쉬게 한 것이라 적지 않는다
export function failed(id, code) {
  if (code === 100) { bad.add(id); return; } if (code !== 101 && code !== 150) return;
  const n = Date.now(); burst = burst.filter((x) => n - x[1] < 6e4); if (!burst.some((x) => x[0] === id)) burst.push([id, n]);
  if (burst.length > 4) { for (const [i] of burst) bad.delete(i); return; } bad.add(id);
}
function ask(id) {
  if (!asking.has(id)) asking.set(id, (async () => {
    try {
      const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id), { credentials: 'omit', signal: AbortSignal.timeout(6000) });
      if (r.ok) good.add(id); else if ([401, 403, 404].includes(r.status)) bad.add(id);
    } catch {} asking.delete(id);
  })());
  return asking.get(id);
}
// 번호들을 물어보고, 볼 수 없는 것의 모음을 준다
export async function check(ids) {
  const l = [...new Set(ids)].filter((i) => YT.test(i) && !bad.has(i) && !good.has(i)); let k = 0;
  await Promise.all(Array.from({ length: Math.min(8, l.length) }, async () => { while (k < l.length) await ask(l[k++]); }));
  return new Set(ids.filter(has));
}
