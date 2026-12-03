// #2014 시제품 — 미리보기 전용 예시 자료(가짜).
// PR 미리보기에는 서버 저장 주소가 없어 공개 순간 API가 늘 503이고, 그래서 열이 숨는다.
// 주소에 ltflow=1 을 붙인 PR 미리보기·로컬에서만 이 파일을 불러와 열의 모양과 흐름을 볼 수 있게 한다
// (문은 home-flow-order.mjs 의 flowPreviewAllowed). 운영 주소에서는 불러오지 않는다.
// 사진은 첫 화면 궤도에 이미 쓰는 저장소의 예시 사진이고, 제목·숫자·트리는 모두 지어낸 것이다.
// 실제 공개 순간의 썸네일은 쇼츠의 세로 그림이라 16:9 카드에서는 위쪽을 중심으로 잘려 보인다.
// 예시도 그렇게 보이도록 세로 사진 넷(3·5·7·8번)과 가로 사진 넷을 섞었다.
const PHOTOS = ['5e0b1b72f1954406.webp', '1da3b35cba558e2f.webp', '3b61d7d061c33670.webp', 'd5626978e9183459.webp', '9027d991f1957064.webp', '55642e9bfcf00913.webp', 'c869a58cc9010a7f.jpg', 'd6d37634af4cc69f.jpg'];
const TITLES = ['첫 소절에 숨이 멎던 순간', '앙코르에서 활짝 웃던 순간', '눈이 마주친 3초', '마지막 인사에서 울컥한 순간', '리허설에서 장난치던 표정', '무대 뒤에서 건넨 한마디', '비 오는 날의 거리 공연', '생일 축하 노래가 시작되던 순간'];
const PEOPLE = [12, 9, 7, 4, 3, 2, 0, 0];

export const PREVIEW_FLOW_ITEMS = TITLES.map((title, i) => ({
  id: 'preview-moment-' + (i + 1), shareId: 'preview-share-' + (i + 1), title,
  thumbnail: '/media/orbit/' + PHOTOS[i], date: '2026-11-' + String(30 - i).padStart(2, '0'),
}));
export const PREVIEW_FLOW_COUNTS = PREVIEW_FLOW_ITEMS.map((item, i) => [item.shareId + '/' + item.id, PEOPLE[i]]);
