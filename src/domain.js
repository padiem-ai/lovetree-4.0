// #1924(2): 검증 규칙은 서버와 화면이 함께 쓰는 한 벌(public/v41/domain.mjs)이다.
// 이 파일은 옛 이름(src/domain.js)으로 부르는 코드와 4.0 화면 보관 원칙(#1676)을 위해 이름만 이어 준다.
// 규칙을 고칠 때는 public/v41/domain.mjs 한 곳만 고친다. 여기에 규칙을 다시 적지 않는다.
export * from '../public/v41/domain.mjs';

// 화면 정본은 날짜 규칙을 local-date.mjs에 두고 domain.mjs에서는 내보내지 않는다.
// 서버·시험이 이 이름을 쓰므로 여기서 그대로 이어 준다(규칙 본문은 local-date.js 한 벌).
export { localDateOnly, localDaysBetween } from '../public/v41/local-date.mjs';
