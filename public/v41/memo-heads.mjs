// #3192: 나만 보는 메모의 첫머리가 옮겨 간 한마디·제목을 알아보는 규칙. 서버와 화면이 이 한 벌을 쓴다.
const flat = value => String(value ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
const uncut = value => flat(value).replace(/\s*(?:…|\.{3})$/, '');
// 이보다 길게 메모의 앞과 같으면 옮겨 간 글로 본다. 짧은 글은 메모 전체·첫 줄·첫 문장과 같을 때만 본다.
export const MEMO_HEAD_LENGTH = 20;

export function isMemoHead(text, memo) {
  const said = uncut(text), whole = flat(memo);
  if (!said || !whole) return false;
  if (said === uncut(whole)) return true;
  const line = flat(String(memo).split(/\r?\n/).find(part => part.trim()));
  if (said === uncut(line)) return true;
  const sentence = /^.*?[.!?。！？]+(?=\s|$)/u.exec(line)?.[0] || '';
  if (sentence && uncut(sentence).replace(/[.!?。！？]+$/u, '') === said.replace(/[.!?。！？]+$/u, '')) return true;
  // 말줄임표로 끝나면 잘라 옮긴 글이 분명하므로 짧아도 본다.
  const cut = /(?:…|\.{3})$/.test(flat(text));
  return Array.from(said).length >= (cut ? 4 : MEMO_HEAD_LENGTH) && whole.startsWith(said);
}
export const isAnyMemoHead = (text, memos) => (Array.isArray(memos) ? memos : []).some(memo => isMemoHead(text, memo));

const isPlain = value => !!value && typeof value === 'object' && !Array.isArray(value);
const words = value => typeof value === 'string' && value.trim() ? value : '';

// 트리 전용 값 한 줄에서 나만 보는 글: 순간 번호 → 글 목록. 떼어 둔 메모는 메모를 공개한 트리에서도 나만 본다.
export function closedMemos(row) {
  const out = new Map();
  const put = (id, text) => { if (words(text) && typeof id === 'string' && id) out.set(id, [...(out.get(id) || []), text]); };
  if (!isPlain(row)) return out;
  if (row.memoOpen !== true && isPlain(row.moments)) for (const [id, value] of Object.entries(row.moments)) put(id, value?.memo);
  for (const slip of Array.isArray(row.loose) ? row.loose : []) put(slip?.from, slip?.text);
  return out;
}

// 순간의 한마디·제목 가운데 메모에서 옮겨 간 칸.
export function memoHeadFields(moment, memos) {
  return memos?.length ? ['note', 'title'].filter(key => typeof moment?.[key] === 'string' && isAnyMemoHead(moment[key], memos)) : [];
}

// byTree: 트리 번호 → (순간 번호 → 글 목록). 바뀐 것이 없으면 받은 문서를 그대로 돌려준다.
export function withoutMemoHeads(doc, byTree) {
  if (!byTree?.size || !Array.isArray(doc?.trees)) return doc;
  let touched = false;
  const trees = doc.trees.map(tree => {
    const memos = byTree.get(tree?.id);
    if (!memos?.size || !Array.isArray(tree.moments)) return tree;
    let changed = false;
    const moments = tree.moments.map(moment => {
      const fields = memoHeadFields(moment, memos.get(moment?.id));
      if (!fields.length) return moment;
      changed = true;
      return { ...moment, ...Object.fromEntries(fields.map(key => [key, ''])) };
    });
    if (!changed) return tree;
    touched = true;
    return { ...tree, moments };
  });
  return touched ? { ...doc, trees } : doc;
}

// 화면이 들고 있는 순간 하나에서 밖으로 내보내도 되는 한마디. 메모에서 옮겨 간 글이면 비운다.
export const openNote = moment => typeof moment?.note === 'string' && !isMemoHead(moment.note, moment.memo) ? moment.note : '';
