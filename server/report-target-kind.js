import { postKindOf } from './post-kinds.js';

// 신고 줄의 종류. 신고 표에 칸을 더하지 않는다.
// 회원의 짧은 글(#3376)은 번호의 앞 세 글자로 안다: 공연 속마음 sy. 은 say.
// 댓글 번호가 있으면 comment, 순간 번호가 있으면 moment,
// 주소가 이야기책(sb. 로 시작, 공유 주소에는 점이 없다)이면 story, 아니면 share.
export function reportTargetKind(row) {
  if (!row || typeof row !== 'object') return 'share';
  const commentId = row.commentId ?? row.comment_id;
  const momentId = row.momentId ?? row.moment_id;
  const shareId = row.shareId ?? row.share_id ?? '';
  if (commentId) return 'comment';
  if (momentId) return 'moment';
  if (String(shareId).startsWith('sb.')) return 'story';
  if (postKindOf(shareId)) return postKindOf(shareId);
  return 'share';
}
