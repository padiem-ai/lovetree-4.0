import { createPlayPreview } from '../_lib/play-preview.mjs';

// /v51/door — 놀이 편·놀이·그룹 링크의 미리보기 카드. 사람에게는 /v51/ 앱 문서를 그대로 준다.
export const onRequest = createPlayPreview();
