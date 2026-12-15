import { getLang } from '../i18n/index.mjs';

// Local-only prompts and previews; none of these strings go into the conversation.
export function writeCopy() {
  const en = getLang() === 'en';
  return {
    choose: en ? 'Choose…' : '선택해 주세요',
    link: en ? 'Related moment' : '관련 순간',
    needLink: en ? 'Choose an unlinked moment in this tree.' : '같은 트리에서 아직 연결하지 않은 순간을 골라 주세요.',
    linkLimit: en ? 'One of these moments has reached its link limit.' : '관련 순간을 더 연결할 수 없는 순간이 있어요.',
    destination: en ? 'Move to another tree' : '옮겨 담을 트리',
    needTree: en ? 'Choose another tree with room for this moment.' : '이 순간을 담을 수 있는 다른 트리를 골라 주세요.',
    last: en ? 'The last moment must stay in this tree.' : '트리의 마지막 순간은 남겨 주세요.',
    detach: en ? 'Child moments stay in this tree. Previous links, path entries and cover selection for this moment are removed.' : '아래 순간은 원래 트리에 남아요. 이 순간의 연결·길·표지 지정은 풀려요.',
    duplicate: en ? 'There is already a matching moment here.' : '같은 순간이 이미 있어요.',
    url: en ? 'Link (http or https)' : '링크 (http 또는 https)',
    badUrl: en ? 'Enter a valid http or https link without credentials.' : '로그인 정보가 없는 올바른 http 또는 https 링크를 적어 주세요.',
    after: en ? 'Add after' : '다음에 담을 위치',
    noRoom: en ? 'Choose a tree with at least one moment and space for another.' : '순간이 있고 새 순간을 담을 수 있는 트리를 선택해 주세요.',
    pathTitle: en ? 'Path title' : '길 제목',
    privatePath: en ? 'New private path' : '나만 보는 새 길',
    order: en ? 'Add moments in order' : '순간을 고른 순서대로 추가',
    removeLast: en ? 'Remove last choice' : '마지막 선택 빼기',
    needTitle: en ? 'Enter a path title (1–100 characters).' : '길 제목을 1~100자로 적어 주세요.',
    needPath: en ? 'Choose at least two different moments in this tree.' : '이 트리에서 서로 다른 순간을 두 개 이상 골라 주세요.',
    trash: en ? 'Move to Recently deleted for up to 30 days. Storage limits may shorten this period.' : '최근 지운 항목에 최대 30일 보관해요. 용량이 부족하면 더 일찍 지워질 수 있어요.',
    cannotRestore: en ? 'This moment could not be restored safely. No changes made.' : '안전하게 복원할 수 없는 순간이라 지우지 않았어요.',
    filter: en ? 'Filter by title or number (first 100 matches)' : '제목이나 번호로 찾기 (앞에서 100개까지 표시)',
    noMatches: en ? 'No matches' : '일치하는 항목이 없어요',
    title: en ? 'Title' : '제목',
    note: en ? 'Memo' : '메모',
    empty: en ? '(empty)' : '(비움)',
    unchanged: en ? 'Change the title or memo first.' : '제목이나 메모를 먼저 바꿔 주세요.',
    invalidText: en ? 'Check the title (1–80 characters) and memo (up to 500).' : '제목은 1~80자, 메모는 500자까지 적어 주세요.',
    changed: en ? 'This change is no longer valid. Check your records and try again.' : '기록이나 선택이 바뀌었어요. 다시 확인해 주세요.',
    failed: en ? 'Could not confirm the save. Check your records before trying again.' : '저장을 확인하지 못했어요. 다시 시도하기 전에 기록을 확인해 주세요.',
    saved: en ? 'Saved your changes.' : '변경 내용을 저장했어요.',
    undone: en ? 'Change undone.' : '변경을 되돌렸어요.',
    undoFailed: en ? 'Could not confirm undo. Check your records.' : '되돌리기를 확인하지 못했어요. 기록을 확인해 주세요.'
  };
}
