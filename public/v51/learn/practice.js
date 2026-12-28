// 연습 트리(/tree?g=ex): 배우기가 마음껏 눌러 보이는 트리. 서버에도 기기에도 남기지 않는다. 고친 것은 account.js 가 'ex' 를 보고 삼킨다.
const WORDS = ['웃을 때 눈이 없어짐', '여기서 심장 멈춤', '이 사람 이름이 뭐지?', '손끝까지 완벽', '0:12 여기 봐', '다시 봐도 좋다', '친구한테 보내야지', '오늘 힘들었는데 웃었다', '이날부터였다'], FEELS = ['하트', '별', '멋짐', '귀여움', '물방울'];
let made = null;
export function tree() {
  if (made) return made;
  const ms = [], trees = SITE.trees.slice(0, 30);
  for (let j = 0; j < 3 && ms.length < 9; j++) for (const t of trees) {
    const m = t.moments[j]; if (!m || ms.some((x) => x.id === m.id) || j === 0 && ms.some((x) => x.from === t.name)) continue;
    ms.push({ ...m, from: t.name }); if (ms.length >= 9) break;
  }
  const at = Date.now();
  return made = { kind: 'basic', name: '연습 트리', skin: 'blossom', key: 'ex', given: '', mine: true, who: Store.nick || '', characterId: Store.me?.characterId || 'wave', open: false, looks: {}, loose: [], stay: '',
    moments: ms.map(({ from, ...m }, i) => ({ ...m, momentKey: 'ex' + i, memo: WORDS[i], ticks: [], shape: FEELS[i % 5], at: at - (8 - i) * 86400000 * 2 })) };
}
