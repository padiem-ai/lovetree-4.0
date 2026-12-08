// #1924: 요청 기한은 서버 → 프록시 → 화면 순서다.
// 긴 미디어 전송은 본문 수신(최대 30초)과 처리 시간을 합쳐 서버에서 최대 60초다.
export const SERVER_REQUEST_TIMEOUT_MS = 30_000;
export const SERVER_MEDIA_TIMEOUT_MS = SERVER_REQUEST_TIMEOUT_MS * 2;
// #2380: AI 상담은 창구 대기가 최대 45초다 — 서버 요청 기한도 그보다 길게 둔다.
export const SERVER_ASSIST_TIMEOUT_MS = 50_000;
// 요청이 끊긴 뒤에도 DB 작업이 끝없이 남지 않도록 질의에도 같은 시간 상한을 둔다.
export const SERVER_DB_QUERY_TIMEOUT_MS = SERVER_REQUEST_TIMEOUT_MS;
