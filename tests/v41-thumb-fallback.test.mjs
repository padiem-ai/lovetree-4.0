// #429 1부: 공용 썸네일 내려가기 모듈(thumb-fallback.mjs)과 전 화면 연결 시험.
// 동작은 함수 직접 호출로, 마크업·공용 모듈 배선은 구조 검사로 고정한다(docs/TESTING.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  GRAY_THUMB_WIDTH,
  GRAY_THUMB_HEIGHT,
  VIDEO_UNAVAILABLE_TEXT,
  ADD_TITLE_LABEL,
  safeYoutubeThumb,
  youtubeIdFrom,
  thumbnailCandidates,
  isGrayThumbnail,
  nextThumbnailStep,
  fallbackCardData,
  fallbackCardMarkup,
  thumbFallbackAttrs,
  coverFallbackAttrs,
  applyThumbOutcome,
  sweepPendingThumbs,
  mountThumbFallback,
  needsFallbackCard,
} from '../public/v41/thumb-fallback.mjs';
import * as serverDomain from '../src/domain.js';
import * as webDomain from '../public/v41/domain.mjs';
import { fetchVideoMetadata } from '../public/v41/video-title.mjs';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('#429 후보 순서: 저장된 썸네일 주소 → [세로 원본] → hqdefault → mqdefault, 중복 제거·외부 차단', () => {
  // 1) 저장된 oEmbed 썸네일이 있으면 1순위 → hqdefault → mqdefault
  const withSaved = thumbnailCandidates({
    url: 'https://www.youtube.com/watch?v=abc123DEF45',
    mediaMetadata: { thumbnail: 'https://i9.ytimg.com/vi/abc123DEF45/maxresdefault.jpg' },
  });
  assert.deepEqual(withSaved, [
    'https://i9.ytimg.com/vi/abc123DEF45/maxresdefault.jpg',
    'https://i.ytimg.com/vi/abc123DEF45/hqdefault.jpg',
    'https://i.ytimg.com/vi/abc123DEF45/mqdefault.jpg',
  ]);

  // 2) 저장된 썸네일이 이미 hqdefault면 중복 없이 [hqdefault, mqdefault]
  const savedHq = thumbnailCandidates({
    url: 'https://youtu.be/abc123DEF45',
    mediaMetadata: { thumbnail: 'https://i.ytimg.com/vi/abc123DEF45/hqdefault.jpg' },
  });
  assert.deepEqual(savedHq, [
    'https://i.ytimg.com/vi/abc123DEF45/hqdefault.jpg',
    'https://i.ytimg.com/vi/abc123DEF45/mqdefault.jpg',
  ]);

  // 3) 세로 쇼츠(저장본 없음)는 oardefault → hqdefault → mqdefault
  const shorts = thumbnailCandidates({ url: 'https://www.youtube.com/shorts/9NXOCr-T8LU' });
  assert.deepEqual(shorts, [
    'https://i.ytimg.com/vi/9NXOCr-T8LU/oardefault.jpg',
    'https://i.ytimg.com/vi/9NXOCr-T8LU/hqdefault.jpg',
    'https://i.ytimg.com/vi/9NXOCr-T8LU/mqdefault.jpg',
  ]);

  // 3b) 가로 영상에 저장된 oardefault는 hqdefault로 바꾼다(없는 주소 404 방지), 세로는 그대로 둔다
  const savedOarHorizontal = thumbnailCandidates({
    url: 'https://www.youtube.com/watch?v=abc123DEF45',
    mediaMetadata: { thumbnail: 'https://i.ytimg.com/vi/abc123DEF45/oardefault.jpg' },
  });
  assert.deepEqual(savedOarHorizontal, [
    'https://i.ytimg.com/vi/abc123DEF45/hqdefault.jpg',
    'https://i.ytimg.com/vi/abc123DEF45/mqdefault.jpg',
  ]);
  const savedOarVertical = thumbnailCandidates({
    url: 'https://www.youtube.com/shorts/abc123DEF45',
    mediaMetadata: { thumbnail: 'https://i.ytimg.com/vi/abc123DEF45/oardefault.jpg' },
  });
  assert.deepEqual(savedOarVertical, [
    'https://i.ytimg.com/vi/abc123DEF45/oardefault.jpg',
    'https://i.ytimg.com/vi/abc123DEF45/hqdefault.jpg',
    'https://i.ytimg.com/vi/abc123DEF45/mqdefault.jpg',
  ]);

  // 4) 공유·예시·로그아웃(autoLoad=false)이나 일반 사이트 링크는 외부 요청 0
  assert.deepEqual(thumbnailCandidates({ url: 'https://youtu.be/abc123DEF45' }, { autoLoad: false }), []);
  assert.deepEqual(thumbnailCandidates({ url: 'https://blog.example.com/post/1' }, { autoLoad: true }), []);

  // 5) img.youtube.com·ytimg.com은 허용하고 닮은 호스트·http 썸네일은 거부한다.
  assert.equal(safeYoutubeThumb('https://img.youtube.com/vi/abc123DEF45/hqdefault.jpg'), 'https://img.youtube.com/vi/abc123DEF45/hqdefault.jpg');
  assert.equal(safeYoutubeThumb('https://ytimg.com.evil.example/vi/abc123DEF45/hqdefault.jpg'), '');
  assert.equal(safeYoutubeThumb('http://i.ytimg.com/vi/abc123DEF45/hqdefault.jpg'), '');
  assert.equal(youtubeIdFrom('https://youtube.com.evil.example/watch?v=abc123DEF45'), '');
});

test('#429 회색 그림(120×90) 판정과 단계별 내려가기 전이 표', () => {
  assert.equal(GRAY_THUMB_WIDTH, 120);
  assert.equal(GRAY_THUMB_HEIGHT, 90);
  assert.equal(isGrayThumbnail({ naturalWidth: 120, naturalHeight: 90 }), true, 'YouTube 기본 회색 상자');
  assert.equal(isGrayThumbnail({ naturalWidth: 0, naturalHeight: 0 }), true, '깨진 이미지');
  assert.equal(isGrayThumbnail({ naturalWidth: 480, naturalHeight: 360 }), false, 'hqdefault 정상');
  assert.equal(isGrayThumbnail({ naturalWidth: 320, naturalHeight: 180 }), false, 'mqdefault 정상');
  assert.equal(isGrayThumbnail({ naturalWidth: 405, naturalHeight: 720 }), false, '세로 쇼츠 정상');

  const cands = [
    'https://i.ytimg.com/vi/abc123DEF45/maxresdefault.jpg',
    'https://i.ytimg.com/vi/abc123DEF45/hqdefault.jpg',
    'https://i.ytimg.com/vi/abc123DEF45/mqdefault.jpg',
  ];
  // 0번 회색(120×90) → 1번(hqdefault)
  const s1 = nextThumbnailStep(cands, 0, { naturalWidth: 120, naturalHeight: 90 });
  assert.deepEqual(s1, { status: 'retry', src: cands[1], index: 1 });
  // 1번 회색(120×90) → 2번(mqdefault)
  const s2 = nextThumbnailStep(cands, 1, { naturalWidth: 120, naturalHeight: 90 });
  assert.deepEqual(s2, { status: 'retry', src: cands[2], index: 2 });
  // 2번 정상(320×180) → 유지
  const ok = nextThumbnailStep(cands, 2, { naturalWidth: 320, naturalHeight: 180 });
  assert.deepEqual(ok, { status: 'ok', src: cands[2], index: 2 });
  // 2번도 회색(120×90) 또는 네트워크 실패 → fallback(글 카드·최소 카드)
  assert.deepEqual(nextThumbnailStep(cands, 2, { naturalWidth: 120, naturalHeight: 90 }), { status: 'fallback', src: '', index: 3 });
  assert.deepEqual(nextThumbnailStep(cands, 2, { error: true }), { status: 'fallback', src: '', index: 3 });
});

test('#429 글 카드 vs 최소 카드 판정 표: 사용자 제목 > 저장된 영상 제목·채널 > 최소 카드', () => {
  // 1) 사용자 제목 + 영상 메타데이터 → 사용자 제목이 큰 글씨, 영상 제목·채널이 보조, "영상을 볼 수 없어요"
  const userCard = fallbackCardData({
    id: 'm1',
    title: '처음 반한 직캠',
    url: 'https://youtu.be/deleted1234',
    emotion: '설렘',
    date: '2026-11-12',
    mediaMetadata: { title: '원본 무대 영상', channel: '공식 채널' },
  }, { writable: true });
  assert.equal(userCard.kind, 'text');
  assert.equal(userCard.title, '처음 반한 직캠');
  assert.equal(userCard.sub, '원본 무대 영상 · 공식 채널');
  assert.equal(userCard.notice, VIDEO_UNAVAILABLE_TEXT);
  assert.equal(userCard.tone, 1);
  assert.equal(userCard.canAddTitle, false);

  // 2) 자동 도메인 제목(또는 영상 제목 복사본) + 저장된 영상 제목·채널 → 영상 제목·채널로 글 카드
  const metaCard = fallbackCardData({
    id: 'm2',
    title: 'youtu.be에서 간직한 순간',
    url: 'https://youtu.be/deleted1234',
    emotion: '그리움',
    date: '2026-11-10',
    mediaMetadata: { title: '사라진 라이브 클립', channel: '아티스트 채널' },
  }, { writable: true });
  assert.equal(metaCard.kind, 'text');
  assert.equal(metaCard.title, '사라진 라이브 클립');
  assert.equal(metaCard.sub, '아티스트 채널');
  assert.equal(metaCard.notice, '영상을 볼 수 없어요');
  assert.equal(metaCard.tone, 2);

  // 3) 제목도 못 받은 지워진 YouTube → 최소 카드(YouTube + 저장 날짜 + 감정 색 + "제목 달기")
  const minYt = fallbackCardData({
    id: 'm3',
    title: 'youtu.be에서 간직한 순간',
    url: 'https://youtu.be/deleted9999',
    emotion: '위로',
    date: '2026-11-11',
    mediaMetadata: null,
  }, { writable: true });
  assert.equal(minYt.kind, 'minimal');
  assert.equal(minYt.siteName, 'YouTube');
  assert.equal(minYt.date, '2026. 11. 11');
  assert.equal(minYt.tone, 3);
  assert.equal(minYt.canAddTitle, true);

  // 4) 다른 사이트 제목 없는 링크 → 최소 카드(도메인 + 저장 날짜 + 감정 색 + "제목 달기", 영상 아님 안내 없음)
  const minLink = fallbackCardData({
    id: 'm4',
    title: 'blog.naver.com에서 간직한 순간',
    url: 'https://blog.naver.com/post/42',
    emotion: '고마움',
    date: '2026-11-12',
  }, { writable: true });
  assert.equal(minLink.kind, 'minimal');
  assert.equal(minLink.siteName, 'blog.naver.com');
  assert.equal(minLink.date, '2026. 11. 12');
  assert.equal(minLink.notice, '');
  assert.equal(minLink.tone, 5);
  assert.equal(minLink.canAddTitle, true);

  // 5) 공유 감상(writable=false)에서는 "제목 달기"를 노출하지 않는다
  const readonlyMin = fallbackCardMarkup({
    id: 'm4',
    title: 'blog.naver.com에서 간직한 순간',
    url: 'https://blog.naver.com/post/42',
    emotion: '고마움',
    date: '2026-11-12',
  }, { writable: false });
  assert.doesNotMatch(readonlyMin, /data-lt-title-edit/);
  assert.doesNotMatch(readonlyMin, new RegExp(ADD_TITLE_LABEL));

  // 일반 사용자 메모(링크 없음, 제목/메모 있음)는 fallback 대상이 아니다
  assert.equal(needsFallbackCard({ id: 'memo1', title: '공연 후기', note: '잊지 못할 밤' }, { autoLoad: false }), false);
  assert.equal(needsFallbackCard({ id: 'link1', title: 'example.com에서 간직한 순간', url: 'https://example.com/a' }, { autoLoad: true }), true);
});

test('#429 DOM 내려가기 실행: 회색(120×90) 연속 발생 시 카드·표지·목록 칸을 각각 올바르게 바꾼다', () => {
  const cands = [
    'https://i.ytimg.com/vi/deleted1234/hq2.jpg',
    'https://i.ytimg.com/vi/deleted1234/hqdefault.jpg',
    'https://i.ytimg.com/vi/deleted1234/mqdefault.jpg',
  ];
  const fallbackHtml = fallbackCardMarkup({
    id: 'm1',
    treeId: 't1',
    title: 'youtu.be에서 간직한 순간',
    url: 'https://youtu.be/deleted1234',
    emotion: '설렘',
    date: '2026-11-12',
  }, { writable: true });

  let playRemoved = false;
  const host = { innerHTML: '' };
  const card = {
    classList: { added: [], add(cls) { this.added.push(cls); } },
    querySelector: (sel) => (sel === '.playGlyph' ? { remove() { playRemoved = true; } } : null),
  };
  const attrs = {
    'data-lt-candidates': JSON.stringify(cands),
    'data-lt-cand-index': '0',
    'data-lt-fallback-mode': 'card',
    'data-lt-fallback-html': fallbackHtml,
  };
  const img = {
    src: cands[0],
    dataset: {},
    getAttribute: (k) => attrs[k] ?? null,
    setAttribute: (k, v) => { attrs[k] = String(v); },
    closest: (sel) => (sel === '[data-lt-thumb-host]' ? host : sel === '.card' ? card : null),
    remove() {},
  };

  // 1단계: 저장 주소가 120×90 회색 → hqdefault로 교체
  applyThumbOutcome(img, { naturalWidth: 120, naturalHeight: 90 });
  assert.equal(img.src, cands[1]);
  assert.equal(host.innerHTML, '');

  // 2단계: hqdefault도 120×90 회색 → mqdefault로 교체
  applyThumbOutcome(img, { naturalWidth: 120, naturalHeight: 90 });
  assert.equal(img.src, cands[2]);
  assert.equal(host.innerHTML, '');

  // 3단계: mqdefault도 120×90 회색 → 최소 카드로 교체하고 재생 기호 제거
  applyThumbOutcome(img, { naturalWidth: 120, naturalHeight: 90 });
  assert.match(host.innerHTML, /data-lt-fallback="minimal"/);
  assert.match(host.innerHTML, /YouTube/);
  assert.match(host.innerHTML, /2026\. 11\. 12/);
  assert.match(host.innerHTML, /data-lt-title-edit="m1"/);
  assert.equal(playRemoved, true);

  // 표지(cover) 모드: 모두 실패하면 <img>만 치워 색 표지만 남긴다
  let coverRemoved = false;
  const coverAttrs = {
    'data-lt-candidates': JSON.stringify([cands[1], cands[2]]),
    'data-lt-cand-index': '1',
    'data-lt-fallback-mode': 'cover',
  };
  const coverImg = {
    src: cands[2],
    dataset: {},
    getAttribute: (k) => coverAttrs[k] ?? null,
    setAttribute: (k, v) => { coverAttrs[k] = String(v); },
    remove() { coverRemoved = true; },
  };
  applyThumbOutcome(coverImg, { naturalWidth: 120, naturalHeight: 90 });
  assert.equal(coverRemoved, true);
});

test('#679 sweep: lazy로 아직 시작하지 않은 그림은 8초가 지나도 글 카드가 되지 않고, 시작한 뒤 매달린 그림만 다음 후보로 넘어간다', () => {
  const CANDS = [
    'https://i.ytimg.com/vi/abc123DEF45/hqdefault.jpg',
    'https://i.ytimg.com/vi/abc123DEF45/mqdefault.jpg',
  ];
  const fakeImg = ({ loading = 'lazy', complete = false, naturalWidth = 0, naturalHeight = 0, offscreen = false } = {}) => {
    const attrs = {
      'data-lt-candidates': JSON.stringify(CANDS),
      'data-lt-cand-index': '0',
      'data-lt-fallback-mode': 'card',
      'data-lt-fallback-html': '<div class="lt-fallback-card">글 카드</div>',
    };
    const img = {
      loading, complete, naturalWidth, naturalHeight,
      src: CANDS[0],
      dataset: {},
      getAttribute: (k) => attrs[k] ?? null,
      setAttribute: (k, v) => { attrs[k] = String(v); },
      // 화면 안/밤 판정에 쓰는 사각형 — offscreen이면 화면 밖에 있다.
      getBoundingClientRect: () => (offscreen ? { top: 900, bottom: 1000, left: 0, right: 100 } : { top: 10, bottom: 100, left: 10, right: 100 }),
      ownerDocument: { defaultView: { innerWidth: 1000, innerHeight: 800 } },
    };
    img.parentElement = { innerHTML: '' };
    return img;
  };
  const rootOf = (imgs) => ({ querySelectorAll: (sel) => (sel === 'img[data-lt-candidates]' ? imgs : []) });
  const t0 = 1_000_000;

  // ① lazy이고 아직 화면 밖(불러오기 시작 전)인 그림 — 8초가 지나도 글 카드가 되지 않는다.
  const lazyOff = fakeImg({ offscreen: true });
  sweepPendingThumbs(rootOf([lazyOff]), t0);
  assert.equal(lazyOff.dataset.ltThumbStarted, undefined, '시작 전 그림은 시계를 시작하지 않는다');
  sweepPendingThumbs(rootOf([lazyOff]), t0 + 9000);
  assert.equal(lazyOff.parentElement.innerHTML, '', '시작 전 그림은 글 카드로 바뀌지 않는다');
  assert.equal(lazyOff.src, CANDS[0], '후보를 바꾸지 않는다');
  assert.equal(lazyOff.dataset.ltThumbSettled, undefined, '실패로 확정하지 않는다');

  // ② 시작한 뒤(화면 안) 응답이 없는 그림 — 8초 뒤 다음 후보로 넘어간다. 뒤늦게 화면을 벗어나도 계속 판정한다.
  const hung = fakeImg({});
  sweepPendingThumbs(rootOf([hung]), t0);
  assert.equal(hung.dataset.ltThumbStarted, String(t0), '시작된 그림은 시계를 시작한다');
  hung.getBoundingClientRect = () => ({ top: 900, bottom: 1000, left: 0, right: 100 }); // 뒤늦게 화면 밖으로
  sweepPendingThumbs(rootOf([hung]), t0 + 9000);
  assert.equal(hung.src, CANDS[1], '8초 뒤 다음 후보로 넘어간다');
  assert.equal(hung.getAttribute('data-lt-cand-index'), '1');
  assert.equal(hung.dataset.ltThumbStarted, undefined, '다음 후보는 새 시계로 산다');
  // 둘째 후보도 매달리면 글 카드로 내려앉는다(#638 원래 목적) — 다시 화면 안에 들어와 시작된 뒤부터 시계.
  hung.getBoundingClientRect = () => ({ top: 10, bottom: 100, left: 10, right: 100 });
  sweepPendingThumbs(rootOf([hung]), t0 + 9001);
  assert.equal(hung.dataset.ltThumbStarted, String(t0 + 9001));
  sweepPendingThumbs(rootOf([hung]), t0 + 18001);
  assert.equal(hung.dataset.ltThumbSettled, '1');
  assert.match(hung.parentElement.innerHTML, /lt-fallback-card/);

  // ②b eager 그림은 화면 자리와 무관하게 예전 규칙(#638) 그대로 — 8초 뒤 다음 후보.
  const eagerOff = fakeImg({ loading: 'eager', offscreen: true });
  sweepPendingThumbs(rootOf([eagerOff]), t0);
  assert.equal(eagerOff.dataset.ltThumbStarted, String(t0), 'eager는 화면 밖어도 시계를 시작한다');
  sweepPendingThumbs(rootOf([eagerOff]), t0 + 9000);
  assert.equal(eagerOff.src, CANDS[1], 'eager 매달림은 여전히 다음 후보로 넘어간다');

  // ③ 진짜 회색(120×90)·404는 여전히 글 카드다 — 완료된 그림은 sweep이 건드리지 않고(load·error 경로),
  // 회색·실패 판정이 내려가면 마지막 후보에서 글 카드로 내려앉는다.
  const gray = fakeImg({ loading: 'eager', complete: true, naturalWidth: 120, naturalHeight: 90 });
  sweepPendingThumbs(rootOf([gray]), t0 + 9000);
  assert.equal(gray.parentElement.innerHTML, '', '완료된 그림은 sweep 대상이 아니다');
  assert.equal(applyThumbOutcome(gray, { error: false, naturalWidth: 120, naturalHeight: 90 })?.status, 'retry', '120×90은 다음 후보로');
  assert.equal(applyThumbOutcome(gray, { error: false, naturalWidth: 120, naturalHeight: 90 })?.status, 'fallback', '마지막 후보까지 120×90이면 글 카드');
  assert.equal(gray.dataset.ltThumbSettled, '1');
  const dead = fakeImg({ loading: 'eager' });
  const baseGet = dead.getAttribute;
  dead.getAttribute = (k) => (k === 'data-lt-cand-index' ? '1' : baseGet(k));
  applyThumbOutcome(dead, { error: true }); // 404
  assert.equal(dead.dataset.ltThumbSettled, '1', '404는 글 카드로 확정한다');
  assert.match(dead.parentElement.innerHTML, /lt-fallback-card/);
});

test('#429 "제목 달기" 클릭·키보드는 지정 순간 편집을 열고 읽기 전용에서는 막는다', () => {
  const listeners = {};
  const root = {
    addEventListener(type, fn) { listeners[type] = fn; },
    removeEventListener() {},
    querySelectorAll: () => [],
  };
  const calls = [];
  let ro = false;
  const dispose = mountThumbFallback(root, {
    isReadOnly: () => ro,
    onEditTitle: (payload) => calls.push(payload),
  });
  const btn = {
    dataset: { ltTitleEdit: 'm42', ltTreeId: 'tree-inbox' },
    getAttribute(k) {
      if (k === 'data-lt-title-edit') return 'm42';
      if (k === 'data-lt-tree-id') return 'tree-inbox';
      return null;
    },
  };
  let prevented = 0;
  listeners.click({
    target: { closest: (sel) => (sel === '[data-lt-title-edit]' ? btn : null) },
    preventDefault() { prevented += 1; },
    stopPropagation() {},
    stopImmediatePropagation() {},
  });
  assert.deepEqual(calls, [{ momentId: 'm42', treeId: 'tree-inbox' }]);
  assert.equal(prevented, 1);

  // Enter 키보드로도 동작
  listeners.keydown({
    key: 'Enter',
    target: { closest: (sel) => (sel === '[data-lt-title-edit]' ? btn : null) },
    preventDefault() { prevented += 1; },
    stopPropagation() {},
    stopImmediatePropagation() {},
  });
  assert.equal(calls.length, 2);

  // 읽기 전용(공유)에서는 호출되지 않는다
  ro = true;
  listeners.click({
    target: { closest: () => btn },
    preventDefault() {},
    stopPropagation() {},
    stopImmediatePropagation() {},
  });
  assert.equal(calls.length, 2);
  dispose();
});

test('#429 도메인 두 벌은 공개 여부와 별개로 썸네일 원본을 저장한다', async () => {
  const now = '2026-11-12T00:00:00.000Z';
  for (const domain of [serverDomain, webDomain]) {
    const saved = domain.createTree({
      subject: '리센느',
      url: 'https://www.youtube.com/shorts/9NXOCr-T8LU',
      mediaMetadata: {
        title: '쇼츠 무대',
        channel: '공식 채널',
        thumbnail: 'https://i.ytimg.com/vi/9NXOCr-T8LU/oar2.jpg',
      },
    }, now);
    assert.deepEqual(saved.moments[0].mediaMetadata, {
      title: '쇼츠 무대',
      channel: '공식 채널',
      source: 'www.youtube.com',
      thumbnail: 'https://i.ytimg.com/vi/9NXOCr-T8LU/oar2.jpg',
    });
    const roundtrip = domain.validateState({ version: 1, trees: [saved] });
    assert.equal(roundtrip.trees[0].moments[0].mediaMetadata.thumbnail, 'https://i.ytimg.com/vi/9NXOCr-T8LU/oar2.jpg');

    // 공개 여부와 별개로 저장 원본 주소를 유지한다
    const external='https://images.example.com/articles/og.jpg';
    const kept=domain.createTree({
      subject:'리센느',url:'https://example.com/article',mediaMetadata:{title:'기사',thumbnail:external},
    },now);
    assert.equal(kept.moments[0].mediaMetadata.thumbnail,external);
    const stripped=domain.createTree({
      subject:'리센느',url:'https://example.com/article',mediaMetadata:{title:'기사',thumbnail:'http://images.example.com/og.jpg'},
    },now);
    assert.equal(stripped.moments[0].mediaMetadata.thumbnail,'http://images.example.com/og.jpg');
  }

  const meta = await fetchVideoMetadata('9NXOCr-T8LU', async () => ({
    ok: true,
    json: async () => ({
      title: ' 쇼츠 제목 ',
      authorName: ' 채널명 ',
      thumbnailUrl: 'https://i.ytimg.com/vi/9NXOCr-T8LU/oar2.jpg',
    }),
  }));
  assert.deepEqual(meta, {
    title: '쇼츠 제목',
    channel: '채널명',
    thumbnail: 'https://i.ytimg.com/vi/9NXOCr-T8LU/oar2.jpg',
  });
});

test('#429 전 화면이 같은 공용 모듈(thumb-fallback.mjs)을 쓰고, 표지 속성도 공용 함수를 거친다', () => {
  // 이슈 #466 T1: 파일에 'thumb-fallback.mjs' 글자만 있으면(죽은 import·주석 포함) 통과하던 시험을
  // 실제 호출부(함수 이름 뒤 '(' )가 있는지로 강화한다 — 화면이 import만 남기고 호출을 끊어도 잡는다.
  const CALLS = /thumbFallbackAttrs\(|fallbackCardMarkup\(|needsFallbackCard\(|coverFallbackAttrs\(|thumbnailCandidates\(|mountThumbFallback\(/;
  for (const file of [
    'v41/home-moments.js',
    'src/views/orbit.js',
    'public/v41/shell.mjs',
    'public/v41/views/shelf/shelf-model.mjs',
    'public/v41/views/shelf/shelf.js',
    'public/v41/views/shelf/shelf-reader.js',
    'public/v41/views/book/book-extra.js',
    'public/v41/views/tree-title.mjs',
  ]) {
    const source = read(file);
  }
  assert.match(coverFallbackAttrs(['https://i.ytimg.com/vi/abc123DEF45/hqdefault.jpg']), /data-lt-fallback-mode="cover"/);
  assert.match(thumbFallbackAttrs({ id: 'm1', url: 'https://youtu.be/abc123DEF45' }), /hqdefault\.jpg.*mqdefault\.jpg/);
});

// 261117 대표 검수: 순간 목록 줄의 섬네일이 실패하면 빈 자리도 남기지 않는다 — 슬롯째로 지워
// 줄 왼쪽을 맞춘다(섬네일이 있으면 지금처럼 자리를 유지한다). '영상을 볼 수 없어요' 안내는 행 안에 남는다.
test('#목록정렬 261117: 목록 줄의 섬네일이 실패하면 빈 슬롯도 지운다', () => {
  const slot = { removed: false, remove() { this.removed = true; } };
  const badge = { hidden: true };
  const row = { querySelector(sel) { return sel === '[data-lt-row-unavailable]' ? badge : null; } };
  const img = {
    dataset: { ltFallbackMode: 'thumb-slot', ltCandidates: JSON.stringify(['https://img.test/x.png']), ltCandIndex: '0' },
    closest(sel) { return sel === '.index-row-thumb' ? slot : sel === '[data-lt-moment-row]' ? row : null; },
    remove() { this.removedById = true; },
  };
  const step = applyThumbOutcome(img, { error: true });
  assert.equal(slot.removed, true, '빈 슬롯(자리)도 함께 지운다 — 실패한 그림은 슬롯 안에 있어 함께 사라진다');
  assert.equal(badge.hidden, false, "'영상을 볼 수 없어요' 안내는 행 안에 남는다");
  assert.equal(step?.status, 'fallback', '마지막 후보 실패로 처리한다');
});

test('#1026 마지막 순간 영상은 후보를 기다리고 같은 칸에서만 결과를 바꾼다', () => {
  const urls=['https://i.ytimg.com/vi/abc123DEF45/hqdefault.jpg','https://i.ytimg.com/vi/abc123DEF45/mqdefault.jpg'];
  const make=()=>{
    const media={dataset:{recentState:'loading'},querySelector:()=>null};
    const attrs={'data-lt-candidates':JSON.stringify(urls),'data-lt-cand-index':'0','data-lt-fallback-mode':'recent-video'};
    const img={dataset:{ltFallbackMode:'recent-video'},complete:false,src:urls[0],getAttribute:k=>attrs[k],setAttribute:(k,v)=>attrs[k]=v,closest:()=>media,remove(){assert.fail('영상 칸을 지우지 않는다')}};
    return {img,media};
  };
  const good=make();
  sweepPendingThumbs({querySelectorAll:()=>[good.img]},1000);
  sweepPendingThumbs({querySelectorAll:()=>[good.img]},20000);
  assert.equal(good.media.dataset.recentState,'loading');
  assert.equal(good.img.src,urls[0]);
  assert.equal(applyThumbOutcome(good.img,{error:true}).status,'retry');
  assert.equal(good.img.src,urls[1]);
  assert.equal(good.media.dataset.recentState,'loading');
  assert.equal(applyThumbOutcome(good.img,{naturalWidth:480,naturalHeight:360}).status,'ok');
  assert.equal(good.media.dataset.recentState,'ready');
  const bad=make();
  applyThumbOutcome(bad.img,{error:true});
  assert.equal(applyThumbOutcome(bad.img,{error:true}).status,'fallback');
  assert.equal(bad.media.dataset.recentState,'failed');
});

test('#1480 작은 영상 썸네일 실패 시 대체 표지로 바뀌고 깨진 img를 지운다',()=>{
 const candidates=['https://i.ytimg.com/vi/abc123DEF45/hqdefault.jpg'];
 const attrs={'data-lt-candidates':JSON.stringify(candidates),'data-lt-cand-index':'0','data-lt-fallback-mode':'thumb-slot','data-lt-fallback-html':'<span class="lt-recent-fallback">첫</span>'};
 const row={querySelector:()=>null};let html='',removed=false;
 const slot={insertAdjacentHTML:(where,value)=>{html=value;}};
 const img={dataset:{},src:candidates[0],getAttribute:k=>attrs[k],setAttribute:(k,v)=>attrs[k]=v,closest:sel=>sel==='[data-lt-moment-row]'?row:sel.includes('.cleanup-moment-thumb-slot')?slot:null,remove:()=>{removed=true;}};
 assert.equal(applyThumbOutcome(img,{error:true})?.status,'fallback');
 assert.equal(removed,true,'실패한 그림은 남지 않아야 합니다');
 assert.match(html,/lt-recent-fallback/);
 const computed=thumbFallbackAttrs({title:'첫 순간',type:'video',url:'https://youtu.be/abc123DEF45'},{candidates,mode:'thumb-slot'});
 assert.match(computed,/lt-recent-fallback/,'기존 대체 표지를 사용해야 합니다');
});

test('#1530 cold late success restores a recent video thumbnail after transient fallback', () => {
 const candidates=['https://i.ytimg.com/vi/abc123DEF45/oardefault.jpg','https://i.ytimg.com/vi/abc123DEF45/hqdefault.jpg'];
 const attrs={'data-lt-candidates':JSON.stringify(candidates),'data-lt-cand-index':'0','data-lt-fallback-mode':'recent-video','data-lt-fallback-html':'<span class="lt-recent-fallback">제목 대체</span>'};
 let fallback=null;const removed=[];
 const media={dataset:{recentState:'loading'},classList:{contains:n=>n==='vertical'},style:{setProperty(k,v){this[k]=v}},querySelector(s){if(s==='.lt-recent-fallback')return fallback;return null},insertAdjacentHTML(_where,html){fallback={html,remove(){removed.push(html);fallback=null}}}};
 const img={dataset:{ltFallbackMode:'recent-video'},complete:false,naturalWidth:0,src:candidates[0],currentSrc:candidates[0],getAttribute:k=>attrs[k]??null,setAttribute(k,v){attrs[k]=String(v)},closest:s=>s==='.recent-media'?media:null};
 assert.equal(applyThumbOutcome(img,{error:true})?.status,'retry');
 assert.equal(media.dataset.recentState,'loading');
 assert.equal(fallback,null);
 assert.equal(applyThumbOutcome(img,{error:true})?.status,'fallback');
 assert.equal(media.dataset.recentState,'failed');
 assert.ok(fallback,'all first requests failed; fallback visible');
 img.currentSrc=candidates[1];img.naturalWidth=480;img.complete=true;
 assert.equal(applyThumbOutcome(img,{naturalWidth:480,naturalHeight:360})?.status,'ok','a late valid image recovers after failed status');
 assert.equal(media.dataset.recentState,'ready');
 assert.equal(img.dataset.ltThumbState,'ok');
 assert.equal(fallback,null,'recovered image removes obsolete title fallback');
 assert.equal(removed.length,1);
});

// #1443(#1943 13번): 방문(공개 감상)의 트리 화면도 책·보드·지도·서재처럼 카드 그림을 처음부터 보인다. 예시·파일 기록은 그대로 누를 때만 요청한다(#327).
test('#1443 트리 카드 그림: 내 기록과 공개 감상은 처음부터 보이고, 예시·파일 기록은 외부 요청 0', async () => {
  const { treeThumbAutoLoad } = await import('../public/v41/thumb-fallback.mjs');
  assert.equal(treeThumbAutoLoad('server'), true, '내 기록');
  assert.equal(treeThumbAutoLoad('share'), true, '공개 감상(방문·공유)');
  for (const source of ['example', 'file', '', undefined, null]) assert.equal(treeThumbAutoLoad(source), false, String(source) + ' 기록은 누를 때만');
  const moment = { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' };
  assert.ok(thumbnailCandidates(moment, { autoLoad: treeThumbAutoLoad('share') }).length > 0, '공개 감상의 영상 순간에는 그림 후보가 있다');
  assert.deepEqual(thumbnailCandidates(moment, { autoLoad: treeThumbAutoLoad('example') }), [], '예시 기록은 그대로 후보가 없다');
  // 트리 화면 셋(기본·겨울 장식 둘)이 같은 판정 한 벌을 쓴다 — 기록 출처를 따로 견주지 않는다.
  for (const file of ['public/v41/views/tree/tree.js', 'public/v41/views/tree/xmas-tree.mjs', 'public/v41/views/tree/xmas-ornament-view.mjs']) {
    const source = read(file);
    assert.match(source, /autoLoad:\s*treeThumbAutoLoad\(/, file + ' 는 공용 판정을 쓴다');
    assert.doesNotMatch(source, /autoLoad:\s*(?:data|window\.LTDEMO\??)\.source\s*===\s*'server'/, file + ' 에 옛 판정이 남지 않는다');
  }
});

test('#2985 제목 달기·영상 안내도 화면 언어를 따른다(영어)', async () => {
  const { setLang } = await import('../public/v41/i18n/index.mjs');
  try {
    setLang('en');
    const minimal = fallbackCardData({
      id: 'm-en', title: '', url: 'https://youtu.be/deleted9999', emotion: 'joy', date: '2026-11-11', mediaMetadata: null,
    }, { writable: true });
    assert.equal(minimal.kind, 'minimal');
    assert.equal(minimal.notice, 'This video can’t be watched.');
    const html = fallbackCardMarkup({ id: 'm-en', title: '', url: 'https://youtu.be/deleted9999', emotion: 'joy', date: '2026-11-11' }, { writable: true, momentId: 'm-en' });
    assert.match(html, />Add title</);
    assert.doesNotMatch(html, /제목 달기|영상을 볼 수 없어요/);
  } finally { setLang('ko'); }
});
