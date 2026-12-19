import { getLang } from '../i18n/index.mjs';

// Local-only prompts and previews; none of these strings go into the conversation.
// #790: 화면 언어가 ko면 한국어, en이면 영어, ja면 일본어를 돌려준다.
export function writeCopy() {
  const lang = getLang();
  const en = lang === 'en';
  const ja = lang === 'ja';
  const pick = (ko, eng, jpn) => (en ? eng : ja ? jpn : ko);
  return {
    choose: pick('선택해 주세요', 'Choose…', '選んでください'),
    link: pick('관련 순간', 'Related moment', '関連する瞬間'),
    needLink: pick('같은 트리에서 아직 연결하지 않은 순간을 골라 주세요.', 'Choose an unlinked moment in this tree.', '同じツリーの中でまだつながっていない瞬間を選んでください。'),
    linkLimit: pick('관련 순간을 더 연결할 수 없는 순간이 있어요.', 'One of these moments has reached its link limit.', '関連する瞬間をこれ以上つなげられない瞬間があります。'),
    destination: pick('옮겨 담을 트리', 'Move to another tree', '移し先のツリー'),
    needTree: pick('이 순간을 담을 수 있는 다른 트리를 골라 주세요.', 'Choose another tree with room for this moment.', 'この瞬間を入れられる別のツリーを選んでください。'),
    last: pick('트리의 마지막 순간은 남겨 주세요.', 'The last moment must stay in this tree.', 'ツリーの最後の瞬間は残してください。'),
    detach: pick('아래 순간은 원래 트리에 남아요. 이 순간의 연결·길·표지 지정은 풀려요.', 'Child moments stay in this tree. Previous links, path entries and cover selection for this moment are removed.', '下の瞬間は元のツリーに残ります。この瞬間のつながり・道・表紙の指定は外れます。'),
    duplicate: pick('같은 순간이 이미 있어요.', 'There is already a matching moment here.', '同じ瞬間がすでにあります。'),
    url: pick('링크 (http 또는 https)', 'Link (http or https)', 'リンク（http または https）'),
    badUrl: pick('로그인 정보가 없는 올바른 http 또는 https 링크를 적어 주세요.', 'Enter a valid http or https link without credentials.', 'ログイン情報を含まない正しい http または https のリンクを入力してください。'),
    after: pick('다음에 담을 위치', 'Add after', '次に入れる位置'),
    noRoom: pick('순간이 있고 새 순간을 담을 수 있는 트리를 선택해 주세요.', 'Choose a tree with at least one moment and space for another.', '瞬間があり、新しい瞬間を入れられるツリーを選んでください。'),
    pathTitle: pick('길 제목', 'Path title', '道のタイトル'),
    privatePath: pick('나만 보는 새 길', 'New private path', '自分だけの新しい道'),
    order: pick('순간을 고른 순서대로 추가', 'Add moments in order', '瞬間を選んだ順に追加'),
    removeLast: pick('마지막 선택 빼기', 'Remove last choice', '最後の選択を外す'),
    needTitle: pick('길 제목을 1~100자로 적어 주세요.', 'Enter a path title (1–100 characters).', '道のタイトルを1〜100文字で入力してください。'),
    needPath: pick('이 트리에서 서로 다른 순간을 두 개 이상 골라 주세요.', 'Choose at least two different moments in this tree.', 'このツリーから異なる瞬間を2つ以上選んでください。'),
    trash: pick('최근 지운 항목에 최대 30일 보관해요. 용량이 부족하면 더 일찍 지워질 수 있어요.', 'Move to Recently deleted for up to 30 days. Storage limits may shorten this period.', '最近削除した項目に最大30日保管します。容量が足りないと早く消えることがあります。'),
    cannotRestore: pick('안전하게 복원할 수 없는 순간이라 지우지 않았어요.', 'This moment could not be restored safely. No changes made.', '安全に復元できない瞬間なので削除しませんでした。'),
    filter: pick('제목이나 번호로 찾기 (앞에서 100개까지 표시)', 'Filter by title or number (first 100 matches)', 'タイトルや番号で探す（先頭100件まで表示）'),
    noMatches: pick('일치하는 항목이 없어요', 'No matches', '一致する項目がありません'),
    title: pick('제목', 'Title', 'タイトル'),
    note: pick('메모', 'Memo', 'メモ'),
    empty: pick('(비움)', '(empty)', '（空）'),
    unchanged: pick('제목이나 메모를 먼저 바꿔 주세요.', 'Change the title or memo first.', '先にタイトルかメモを変えてください。'),
    invalidText: pick('제목은 1~80자, 메모는 500자까지 적어 주세요.', 'Check the title (1–80 characters) and memo (up to 500).', 'タイトルは1〜80文字、メモは500文字までで入力してください。'),
    changed: pick('기록이나 선택이 바뀌었어요. 다시 확인해 주세요.', 'This change is no longer valid. Check your records and try again.', '記録や選択が変わりました。もう一度確認してください。'),
    failed: pick('저장을 확인하지 못했어요. 다시 시도하기 전에 기록을 확인해 주세요.', 'Could not confirm the save. Check your records before trying again.', '保存を確認できませんでした。もう一度試す前に記録を確認してください。'),
    saved: pick('변경 내용을 저장했어요.', 'Saved your changes.', '変更内容を保存しました。'),
    undone: pick('변경을 되돌렸어요.', 'Change undone.', '変更を元に戻しました。'),
    undoFailed: pick('되돌리기를 확인하지 못했어요. 기록을 확인해 주세요.', 'Could not confirm undo. Check your records.', '元に戻したことを確認できませんでした。記録を確認してください。')
  };
}
