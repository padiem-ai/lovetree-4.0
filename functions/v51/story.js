import { createStoryPreview } from '../_lib/story-preview.mjs';

// /v51/story?b=<책 번호> — 이야기책 링크의 미리보기 카드. 사람에게는 /v51/ 앱 문서를 그대로 준다.
export const onRequest = createStoryPreview();
