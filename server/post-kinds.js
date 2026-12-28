// #3376 러브트리 5.1 에서 회원이 모두에게 보이는 짧은 글의 종류. 번호의 앞 세 글자로 가른다(공유 번호에는 점이 없다).
// 신고 표 · 감사 표에 칸을 더하지 않고, 번호만으로 무엇인지 안다.
export const V5_POST_KINDS = Object.freeze({ 'sy.': 'say', 'fs.': 'seat', 'ed.': 'edit', 'dn.': 'dance' });

export const postPrefixOf = id => { const head = typeof id === 'string' ? id.slice(0, 3) : ''; return Object.hasOwn(V5_POST_KINDS, head) ? head : ''; };
export const postKindOf = id => V5_POST_KINDS[postPrefixOf(id)] || '';

// stores: { say: 저장소 } 처럼 종류마다 하나. 저장소는 find({ productId, id }) 와 setHidden({ productId, id, hidden, at, text }) 를 가진다.
// find 의 답: { id, subjectId, text, hiddenAt, updatedAt, open? } 또는 null(없거나 표가 아직 없음).
export const postStoreOf = (stores, id) => stores?.[postKindOf(id)] || null;