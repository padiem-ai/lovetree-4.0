// #2014 시제품 — 미리보기 전용 예시 자료(가짜).
// PR 미리보기에는 서버 저장 주소가 없어 공개 순간 API가 늘 503이고, 그래서 열이 숨는다.
// 주소에 ltflow=1 을 붙인 PR 미리보기·로컬에서만 이 파일을 불러와 열의 모양과 흐름을 볼 수 있게 한다
// (문은 home-flow-order.mjs 의 flowPreviewAllowed). 운영 주소에서는 불러오지 않는다.
// 사진은 첫 화면 궤도에 이미 쓰는 저장소의 예시 사진이고, 제목·숫자·트리는 모두 지어낸 것이다.
// 실제 공개 순간의 썸네일은 쇼츠의 세로 그림이다. 예시도 세로 카드(4:5)에 맞게 사람이 서로 다른 그림 8장을 쓴다
// (세로 사진 넷, 정사각 사진 넷 — 모두 첫 화면 궤도에 이미 쓰는 저장소의 예시 그림이다).
const PHOTOS = ['3b61d7d061c33670.webp', '1d36199b5642fed0.webp', 'c869a58cc9010a7f.jpg', '5a0aaa877c77b8ed.webp', '9027d991f1957064.webp', '5e82f7ad91873326.webp', 'd6d37634af4cc69f.jpg', '5cb238840878962e.webp'];
const TITLES = ['눈이 마주친 3초', '앙코르에서 웃던 순간', '첫 소절에 숨이 멎던 순간', '리허설의 장난스런 표정', '끝인사에서 울컥한 순간', '무대 뒤에서 건넨 한마디', '비 오는 날의 거리 공연', '생일 노래가 시작된 순간'];
const PEOPLE = [12, 9, 7, 4, 3, 2, 0, 0];

export const PREVIEW_FLOW_ITEMS = TITLES.map((title, i) => ({
  id: 'preview-moment-' + (i + 1), shareId: 'preview-share-' + (i + 1), title,
  thumbnail: '/media/orbit/' + PHOTOS[i], date: '2026-11-' + String(30 - i).padStart(2, '0'),
}));
export const PREVIEW_FLOW_COUNTS = PREVIEW_FLOW_ITEMS.map((item, i) => [item.shareId + '/' + item.id, PEOPLE[i]]);
