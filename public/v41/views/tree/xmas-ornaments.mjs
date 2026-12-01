// #1423 기본 꾸밈 목록. 저장값은 만들지 않으며 모든 항목은 무료다.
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
  }
].map(item => Object.freeze(item)));
