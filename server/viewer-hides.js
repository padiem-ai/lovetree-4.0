// 회원이 그만 보기로 가린 것을 읽는 한 곳. 저장소(listViewerHides)는 { kind, id, title, at } 를 준다.
// 칸의 이름과 주인을 맞추는 규칙을 여기에만 둔다. 읽는 곳마다 따로 적으면 이름이 어긋나도 드러나지 않는다.
const KINDS = { tree: 'trees', moment: 'moments', comment: 'comments', owner: 'owners' };
const lower = value => String(value || '').trim().toLowerCase();

/** 가린 것을 종류별 집합으로 읽는다. 주인은 소문자로 맞춘다(화면은 공개 아이디로 적고, 계정 번호로 적힌 것도 있다). */
export async function readViewerHides(communityRepo, { productId, subjectId }) {
  const hides = { trees: new Set(), moments: new Set(), comments: new Set(), owners: new Set() };
  if (!subjectId || typeof communityRepo?.listViewerHides !== 'function') return hides;
  for (const row of await communityRepo.listViewerHides({ productId, subjectId }) || []) {
    const box = hides[KINDS[row?.kind]], id = row?.kind === 'owner' ? lower(row.id) : String(row?.id || '');
    if (box && id) box.add(id);
  }
  return hides;
}

/** 이 주인을 가렸는가. 공개 아이디와 계정 번호 가운데 하나라도 맞으면 가린 것이다. */
export const hidesOwner = (hides, { subjectId = '', handle = '' }) =>
  hides.owners.size > 0 && [subjectId, handle].some(value => hides.owners.has(lower(value)));

/** 보는 사람이 이 주인을 가렸는가. 목록을 읽지 못하면 가리지 않은 것으로 본다(차단 · 제재는 따로 막는다). */
export async function ownerHiddenBy(communityRepo, { productId, viewerSubjectId, subjectId, handle = '' }) {
  if (!viewerSubjectId || viewerSubjectId === subjectId) return false;
  try { return hidesOwner(await readViewerHides(communityRepo, { productId, subjectId: viewerSubjectId }), { subjectId, handle }); }
  catch { return false; }
}
