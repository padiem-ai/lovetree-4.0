import { onGuess } from '../../_lib/guess-preview.mjs';

// /v51/guess/ — 뮤비 맞히기 도전장의 미리보기 카드. 사람에게는 놀이 문서를 그대로 준다.
export const onRequest = onGuess;
