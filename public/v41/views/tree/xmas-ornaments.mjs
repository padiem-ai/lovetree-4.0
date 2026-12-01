// #1423 기본 꾸밈 목록. 저장값은 만들지 않으며 모든 항목은 무료다.
// 바탕 그림 네 장은 붓질 코드(tools/xmas-plates)로 직접 그렸다. 바깥 그림 생성 도구나 남의 그림을 쓰지 않았다.
const plate = (id, name, file, width, height) => ({
  id, name,
  graphic: '/v41/views/tree/' + file,
  size: { width, height },
  placement: 'background',
  source: '직접 그림(붓질 코드 tools/xmas-plates)',
  rights: { owner: '서비스 자체 제작', usage: '서비스 화면과 공유 화면', validUntil: null },
  price: { type: 'free', amount: 0, currency: 'KRW' }
});
export const XMAS_ORNAMENTS = Object.freeze([
  {
    id: 'moment-globe',
    name: '순간 오너먼트 공',
    graphic: '/v41/views/tree/xmas-ornaments.svg#moment-globe',
    size: { width: 64, height: 64 },
    placement: 'branch-tip',
    source: '자체 제작 SVG·CSS',
    rights: { owner: '서비스 자체 제작', usage: '서비스 화면과 공유 화면', validUntil: null },
    price: { type: 'free', amount: 0, currency: 'KRW' }
  },
  {
    id: 'gold-star',
    name: '꼭대기 별',
    graphic: '/v41/views/tree/xmas-ornaments.svg#gold-star',
    size: { width: 54, height: 54 },
    placement: 'top',
    source: '자체 제작 SVG',
    rights: { owner: '서비스 자체 제작', usage: '서비스 화면과 공유 화면', validUntil: null },
    price: { type: 'free', amount: 0, currency: 'KRW' }
  },
  {
    id: 'warm-light',
    name: '따뜻한 전구',
    graphic: '/v41/views/tree/xmas-ornaments.svg#warm-light',
    size: { width: 26, height: 34 },
    placement: 'branch-tip',
    source: '자체 제작 SVG',
    rights: { owner: '서비스 자체 제작', usage: '서비스 화면과 공유 화면', validUntil: null },
    price: { type: 'free', amount: 0, currency: 'KRW' }
  },
  {
    id: 'red-ribbon',
    name: '붉은 리본',
    graphic: '/v41/views/tree/xmas-ornaments.svg#red-ribbon',
    size: { width: 42, height: 34 },
    placement: 'branch-tip',
    source: '자체 제작 SVG',
    rights: { owner: '서비스 자체 제작', usage: '서비스 화면과 공유 화면', validUntil: null },
    price: { type: 'free', amount: 0, currency: 'KRW' }
  },
  {
    id: 'winter-snow',
    name: '눈꽃',
    graphic: '/v41/views/tree/xmas-ornaments.svg#winter-snow',
    size: { width: 30, height: 30 },
    placement: 'background',
    source: '자체 제작 SVG',
    rights: { owner: '서비스 자체 제작', usage: '서비스 화면과 공유 화면', validUntil: null },
    price: { type: 'free', amount: 0, currency: 'KRW' }
  },
  {
    id: 'small-gift',
    name: '작은 선물',
    graphic: '/v41/views/tree/xmas-ornaments.svg#small-gift',
    size: { width: 48, height: 48 },
    placement: 'base',
    source: '자체 제작 SVG',
    rights: { owner: '서비스 자체 제작', usage: '서비스 화면과 공유 화면', validUntil: null },
    price: { type: 'free', amount: 0, currency: 'KRW' }
  },
  plate('plate-wide-night', '바탕 그림 · 넓은 화면 · 밤', 'xmas-plate-wide-night.webp', 1920, 1080),
  plate('plate-phone-night', '바탕 그림 · 휴대폰 · 밤', 'xmas-plate-phone-night.webp', 1080, 1960),
  plate('plate-wide-garden', '바탕 그림 · 넓은 화면 · 정원', 'xmas-plate-wide-garden.webp', 1920, 1080),
  plate('plate-phone-garden', '바탕 그림 · 휴대폰 · 정원', 'xmas-plate-phone-garden.webp', 1080, 1960)
].map(item => Object.freeze(item)));
