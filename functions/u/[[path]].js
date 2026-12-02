import { createPersonLink } from '../_lib/person-link.mjs';

// /u/<공개 아이디> — 개인 페이지 공유 주소(#1443). _routes.json 의 '/u/*' 가 이 함수로 보낸다.
export const onRequest = createPersonLink();
