// #2504 사람 페이지 시안 3안이 함께 쓰는 시험용 가짜 사람 한 명(공개 트리 4개, 순간 20개).
// 모양은 서버 GET /api/public/people/:handle 응답(community-service.js personTree·personMoment)을 따른다.
// 그림은 저장소의 예시 그림(public/v41/example-media)이고 어떤 서버도 부르지 않는다.
const media = number => '/v41/example-media/ex' + String(number).padStart(2, '0') + '.webp';

// [트리 번호, 순간 그림 번호, 제목, 날짜, 세로 여부] — 날짜는 서버 응답처럼 YYYY-MM-DD.
const ROWS = [
  [3, 14, '새벽 세 시의 첫 소절', '2026-12-09', false],
  [1, 8, '야경이 번지던 앙코르 무대', '2026-12-08', false],
  [2, 11, '첫 입장, 심장 소리', '2026-12-06', false],
  [1, 9, '비 오는 날 떼창', '2026-12-05', false],
  [3, 15, '이어폰 속 웃음소리', '2026-12-02', false],
  [2, 12, '같이 웃은 코너', '2026-11-30', false],
  [1, 10, '무대 위의 조명 한 줄', '2026-11-28', false],
  [4, 22, '직캠 · 보랏빛 무대', '2026-11-26', true],
  [3, 16, '가사가 들린 날', '2026-11-24', false],
  [1, 19, '마이크를 잡은 손', '2026-11-21', false],
  [4, 23, '직캠 · 의자 위 포즈', '2026-11-19', true],
  [2, 13, '깜짝 놀란 팬서비스', '2026-11-17', false],
  [1, 20, '막차 시간 전의 마지막 곡', '2026-11-14', false],
  [3, 18, '조용한 응원법 연습', '2026-11-12', false],
  [2, 21, '무대 의상 전신 컷', '2026-11-09', true],
  [4, 24, '직캠 · 은빛 마무리', '2026-11-05', true],
  [1, 1, '돌아보던 눈빛', '2026-11-02', false],
  [3, 3, '다시 듣는 데뷔곡', '2026-10-30', false],
  [2, 17, '앙코르 인사', '2026-10-26', true],
  [1, 2, '웃음이 터진 순간', '2026-10-19', false]
];

const TREE_DEFS = [
  {n: 1, title: '여름 페스티벌 모음', subject: '달빛 밴드', cover: 8},
  {n: 2, title: '첫 콘서트 기록', subject: '하늘소리', cover: 11},
  {n: 3, title: '혼자 듣는 새벽 노래', subject: '달빛 밴드', cover: 14},
  {n: 4, title: '직캠 모아보기', subject: '하늘소리', cover: 22}
];

const shareIdOf = n => 'preview-share-' + n;
const treeTitleOf = n => TREE_DEFS.find(def => def.n === n).title;

export const PREVIEW_MOMENTS = ROWS.map(([tree, art, title, date, vertical], index) => ({
  shareId: shareIdOf(tree),
  momentId: 'preview-moment-' + (index + 1),
  treeNumber: tree,
  title,
  treeTitle: treeTitleOf(tree),
  date,
  thumbnail: media(art),
  vertical
}));

const lastDateOf = number => PREVIEW_MOMENTS.filter(moment => moment.treeNumber === number).map(moment => moment.date).sort().at(-1) || '';

export const PREVIEW_TREES = TREE_DEFS.map(def => ({
  shareId: shareIdOf(def.n),
  treeNumber: def.n,
  title: def.title,
  subject: def.subject,
  momentCount: PREVIEW_MOMENTS.filter(moment => moment.treeNumber === def.n).length,
  lastDate: lastDateOf(def.n),
  latestTitle: PREVIEW_MOMENTS.filter(moment => moment.treeNumber === def.n).sort((a, b) => b.date.localeCompare(a.date))[0]?.title || '',
  view: 'book',
  cover: {thumbnailUrl: media(def.cover), type: 'video', vertical: def.n === 4}
})).sort((a, b) => b.lastDate.localeCompare(a.lastDate));

// 지금 서버 응답에는 소개 한 줄 칸이 없다. 시안은 공개 트리의 '좋아하는 대상'을 모아 만든 문장으로 자리를 보인다.
export function previewIntro(trees = PREVIEW_TREES) {
  const subjects = [...new Set(trees.map(tree => tree.subject).filter(Boolean))];
  return subjects.length ? subjects.join(' · ') + '의 무대를 모읍니다.' : '';
}

export const PREVIEW_PERSON = {
  handle: 'sample_fan',
  treeCount: PREVIEW_TREES.length,
  momentCount: PREVIEW_MOMENTS.length,
  lastMomentDate: PREVIEW_MOMENTS.map(moment => moment.date).sort().at(-1),
  intro: previewIntro()
};

/** '2026-12-08' → '12월 8일'. 잘못된 값은 빈 글자. */
export function dayLabel(value) {
  const match = /^\d{4}-(\d{2})-(\d{2})$/.exec(String(value || ''));
  return match ? Number(match[1]) + '월 ' + Number(match[2]) + '일' : '';
}
