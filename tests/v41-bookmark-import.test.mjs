import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// #822 1단계 북마크에서 가져오기: 판정·추출 계산은 함수를 직접 불러 표로 확인한다(docs/TESTING.md).
// 창 연결은 tests/v41-bookmark-import-flow.test.mjs가 createBookmarkImport를 가짜 DOM으로 직접 부른다.
// 시험 자료는 네 브라우저 형식의 가짜 북마크 파일(tests/fixtures/bookmarks)이다 — 실제 북마크는 쓰지 않는다.
import {
  BOOKMARK_SCAN_MAX, NO_FOLDER_LABEL, UNNAMED_FOLDER_LABEL, READ_NOT_BOOKMARK, READ_NO_VIDEO,
  isBookmarkFile, parseBookmarkHtml, classifyBookmarkUrl, cleanBookmarkTitle, bookmarkDate, folderLabel,
  collectBookmarkVideos, readBookmarkVideos, readPastedVideos, folderGroups, foundSummaryText,
  existingVideoTrees, defaultPicked, scopeState, pickScope, pickOne, createTitleQueue, pickedCountText,
  NEW_TREE_VALUE, importOrder, saveBlockText, momentInputFor, saveBookmarkVideos, waitForSync, progressText, savedSummaryText,
  buildBookmarkGroups, applyGroupEdits, saveBookmarkGroups, BOOKMARK_PER_TREE_DEFAULT, BOOKMARK_CHANNEL_PENDING_LABEL,
  SYNC_DONE, SYNC_PENDING, SYNC_FAILED, SAVE_FAILED_TEXT, BOOKMARK_IMPORT_MAX, limitNoteText, limitRefusedText,
} from '../public/v41/bookmark-import.mjs';
import { PLAYLIST_IMPORT_MAX, playlistVideosOf, playlistSummaryText, fetchPlaylistPreview, momentInputForPlaylist, playlistFailureText } from '../public/v41/playlist-import.mjs';
import { createMemberSession } from '../public/v41/member-session.mjs';
import { createTree, addMoment, latestMomentId, validateState, MAX_MOMENTS, MAX_TREES } from '../public/v41/domain.mjs';
import { createWorkspaceApi } from '../public/v41/api.mjs';
import * as Bring from '../public/v51/bring-model.mjs';
import { isUnlimitedMember, setUnlimited } from '../public/v41/unlimited-state.mjs';

const fixture = (name) => readFileSync(new URL(`./fixtures/bookmarks/${name}.html`, import.meta.url), 'utf8');
const NOW = new Date(2026, 10, 24, 12, 0, 0);
const pad = (n) => String(n).padStart(2, '0');
// 기대 날짜는 시험 기기의 시간대에서 직접 계산한다(구현의 localDateOnly를 다시 부르지 않는다).
const localDate = (seconds) => { const d = new Date(seconds * 1000); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const TODAY = '2026-11-24';

const HEAD = '<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Bookmarks</TITLE>\n<H1>Bookmarks</H1>\n';
const fileOf = (body) => `${HEAD}<DL><p>\n${body}\n</DL><p>\n`;
const anchor = (href, title = '가짜 영상', date = '1710471600') => `<DT><A HREF="${href}" ADD_DATE="${date}">${title}</A>`;

test('네 브라우저 형식에서 유튜브 영상만 고르고 폴더 이름·제목·날짜를 함께 꺼낸다', () => {
  const rows = [
    // [파일, 영상 id 순서, 폴더 이름 순서, 재생목록, 채널, 같은 영상, 전체 북마크]
    ['chrome', ['FAKEvid0001', 'FAKEvid0002', 'FAKEvid0003', 'FAKEvid0004'], ['북마크바', '북마크바 › 직캠 모음', '북마크바 › 직캠 모음', NO_FOLDER_LABEL], 1, 1, 1, 9],
    ['edge', ['FAKEvid0011', 'FAKEvid0012', 'FAKEvid0013', 'FAKEvid0014'], ['즐겨찾기 모음', '즐겨찾기 모음', '즐겨찾기 모음', '즐겨찾기 모음'], 0, 1, 1, 8],
    ['firefox', ['FAKEvid0101', 'FAKEvid0102', 'FAKEvid0103', 'FAKEvid0104'], [NO_FOLDER_LABEL, '북마크 도구 모음 › 무대', '북마크 도구 모음 › 무대', '기타 북마크'], 1, 1, 0, 7],
    ['safari', ['FAKEvid0201', 'FAKEvid0202', 'FAKEvid0203', 'FAKEvid0204'], ['즐겨찾기', '즐겨찾기 › 콘서트', NO_FOLDER_LABEL, '읽기 목록'], 0, 1, 1, 7],
  ];
  for (const [name, ids, folders, playlists, channels, duplicates, total] of rows) {
    const read = readBookmarkVideos(fixture(name), { now: NOW });
    assert.equal(read.ok, true, `${name}: 읽기 성공`);
    assert.deepEqual(read.videos.map((v) => v.videoId), ids, `${name}: 유튜브 영상만, 파일 순서대로, 같은 영상은 한 번`);
    assert.deepEqual(read.videos.map((v) => v.folder), folders, `${name}: 폴더 이름`);
    assert.equal(read.playlistCount, playlists, `${name}: 재생목록 개수`);
    assert.equal(read.channelCount, channels, `${name}: 채널 개수`);
    assert.equal(read.duplicateCount, duplicates, `${name}: 같은 영상 개수`);
    assert.equal(read.bookmarkCount, total, `${name}: 읽은 북마크 수`);
    assert.equal(read.truncated, false);
    assert.deepEqual(read.videos.map((v) => v.id), ['b0', 'b1', 'b2', 'b3'], `${name}: 항목 이름표는 차례대로`);
    for (const video of read.videos) assert.ok(!/youtube$/i.test(video.title) && video.title.length > 0, `${name}: 제목에서 ' - YouTube' 꼬리를 뗀다 (${video.title})`);
  }
});

test('순간 날짜는 북마크 추가 날짜를 쓰고, 없으면(사파리) 오늘이다', () => {
  const chrome = readBookmarkVideos(fixture('chrome'), { now: NOW });
  assert.deepEqual(chrome.videos.map((v) => [v.date, v.dated]), [1710471600, 1712545200, 1714532400, 1717210800].map((s) => [localDate(s), true]));
  const safari = readBookmarkVideos(fixture('safari'), { now: NOW });
  assert.deepEqual(safari.videos.map((v) => [v.date, v.dated]), Array(4).fill([TODAY, false]));
});

test('북마크 추가 날짜 → 순간 날짜 표', () => {
  const noon = Math.floor(new Date(2024, 2, 15, 12, 0, 0).getTime() / 1000);
  const rows = [
    [String(noon), '2024-03-15', true, '초'],
    [String(noon * 1000), '2024-03-15', true, '천분의 일 초로 적힌 값'],
    [String(noon * 1000000), '2024-03-15', true, '백만분의 일 초로 적힌 값'],
    ['', TODAY, false, '없음'],
    [undefined, TODAY, false, '없음(undefined)'],
    ['0', TODAY, false, '0'],
    ['1', TODAY, false, '유튜브가 생기기 전'],
    ['abc', TODAY, false, '숫자가 아님'],
    ['-5', TODAY, false, '음수'],
    [String(Math.floor(NOW.getTime() / 1000) + 3 * 86400), TODAY, false, '앞날'],
  ];
  for (const [input, date, dated, why] of rows) assert.deepEqual(bookmarkDate(input, NOW), { date, dated }, why);
});

test('주소 가르기 표: 영상(watch·youtu.be·shorts·live·embed)만 영상이고 재생목록·채널은 따로 센다', () => {
  const rows = [
    ['https://www.youtube.com/watch?v=FAKEvid0001', 'video', 'FAKEvid0001'],
    ['https://youtu.be/FAKEvid0002?t=42', 'video', 'FAKEvid0002'],
    ['https://www.youtube.com/shorts/FAKEvid0003', 'video', 'FAKEvid0003'],
    ['https://www.youtube.com/live/FAKEvid0014', 'video', 'FAKEvid0014'],
    ['https://www.youtube.com/embed/FAKEvid0104', 'video', 'FAKEvid0104'],
    ['https://m.youtube.com/watch?v=FAKEvid0012', 'video', 'FAKEvid0012'],
    ['https://music.youtube.com/watch?v=FAKEvid0011', 'video', 'FAKEvid0011'],
    ['http://www.youtube.com/watch?v=FAKEvid0013', 'video', 'FAKEvid0013'],
    ['https://www.youtube.com/watch?v=FAKEvid0004&list=PLfake01&index=2', 'video', 'FAKEvid0004'],
    ['https://www.youtube.com/playlist?list=PLfake01', 'playlist', ''],
    ['https://www.youtube.com/watch?list=PLfake01', 'playlist', ''],
    ['https://music.youtube.com/playlist?list=PLfake01', 'playlist', ''],
    ['https://www.youtube.com/@fakechannel', 'channel', ''],
    ['https://www.youtube.com/@fakechannel/videos', 'channel', ''],
    ['https://www.youtube.com/channel/UCfake000000000000000001', 'channel', ''],
    ['https://www.youtube.com/c/FakeChannelName', 'channel', ''],
    ['https://www.youtube.com/user/fakeuser', 'channel', ''],
    ['https://www.youtube.com/', 'other', ''],
    ['https://www.youtube.com/results?search_query=fake', 'other', ''],
    ['https://www.youtube.com/watch?v=short', 'other', ''],
    ['https://youtube.com.evil.example/watch?v=FAKEvid0001', 'other', ''],
    ['https://example.test/watch?v=FAKEvid0001', 'other', ''],
    ['https://user:pw@www.youtube.com/watch?v=FAKEvid0001', 'other', ''],
    ['https://i.ytimg.com/vi/FAKEvid0001/hqdefault.jpg', 'other', ''],
    ['place:sort=8&maxResults=10', 'other', ''],
    ['javascript:alert(1)', 'other', ''],
    ['', 'other', ''],
    [`https://www.youtube.com/watch?v=FAKEvid0001&x=${'a'.repeat(2100)}`, 'other', ''],
  ];
  for (const [href, kind, videoId] of rows) {
    const found = classifyBookmarkUrl(href);
    assert.equal(found.kind, kind, href.slice(0, 80));
    assert.equal(found.videoId, videoId, href.slice(0, 80));
  }
});

test('북마크 제목 손질 표', () => {
  const rows = [
    ['(3) 봄 무대 직캠 4K - YouTube', '봄 무대 직캠 4K'],
    ['(99+) 봄 무대 - YouTube', '봄 무대'],
    ['첫 음반 타이틀곡 - YouTube Music', '첫 음반 타이틀곡'],
    ['여름 축제 – YouTube', '여름 축제'],
    ['  줄바꿈\n 섞인   제목 - YouTube ', '줄바꿈 섞인 제목'],
    ['(2024) 연말 무대', '(2024) 연말 무대'],
    ['(3) 내가 붙인 이름', '(3) 내가 붙인 이름'],
    ['내가 붙인 이름', '내가 붙인 이름'],
    ['YouTube', ''],
    ['https://www.youtube.com/watch?v=FAKEvid0001', ''],
    ['', ''],
    [undefined, ''],
  ];
  for (const [raw, want] of rows) assert.equal(cleanBookmarkTitle(raw), want, String(raw));
});

test('같은 영상은 주소 모양이 달라도 한 번만, 구간이 다르면 다른 장면으로 남긴다(#876 규칙)', () => {
  const text = fileOf([
    anchor('https://www.youtube.com/watch?v=FAKEvid0001', '첫 북마크'),
    anchor('https://youtu.be/FAKEvid0001', '짧은 주소'),
    anchor('https://www.youtube.com/shorts/FAKEvid0001', '쇼츠 주소'),
    anchor('https://www.youtube.com/watch?v=FAKEvid0001&t=90', '90초부터'),
    anchor('https://youtu.be/FAKEvid0001?t=90', '90초부터 짧은 주소'),
  ].join('\n'));
  const read = readBookmarkVideos(text, { now: NOW });
  assert.deepEqual(read.videos.map((v) => v.title), ['첫 북마크', '90초부터']);
  assert.equal(read.duplicateCount, 3);
});

test('북마크 파일이 아니면 읽지 않고, 영상이 없으면 까닭과 개수를 돌려준다', () => {
  const page = '<!doctype html><html><body><a href="https://www.youtube.com/watch?v=FAKEvid0001">영상</a></body></html>';
  assert.equal(isBookmarkFile(page), false);
  const refused = readBookmarkVideos(page, { now: NOW });
  assert.deepEqual([refused.ok, refused.reason, refused.videos.length], [false, READ_NOT_BOOKMARK, 0]);
  for (const blank of ['', null, undefined, '{"roots":{}}']) assert.equal(readBookmarkVideos(blank).reason, READ_NOT_BOOKMARK);
  const none = readBookmarkVideos(fileOf([anchor('https://example.test/'), anchor('https://www.youtube.com/playlist?list=PLfake01'), anchor('https://www.youtube.com/@fake')].join('\n')), { now: NOW });
  assert.deepEqual([none.ok, none.reason, none.playlistCount, none.channelCount, none.bookmarkCount], [false, READ_NO_VIDEO, 1, 1, 3]);
  assert.equal(isBookmarkFile(`﻿\n\t${HEAD}`), true, '앞에 빈칸·표식이 있어도 북마크 파일이다');
  assert.equal(isBookmarkFile('<!doctype netscape-bookmark-file-1>'), true, '대소문자를 가리지 않는다');
});

test('어긋난 구조도 멈추지 않고 읽는다: 닫히지 않은 태그·속성 안의 >·글자 표기·이름 없는 폴더', () => {
  const text = `${HEAD}<DL><p>
    <DT><H3 ADD_DATE="1">가수 &amp; 무대 &#44032;&#x1F600;</H3>
    <DL><p>
      <DT><A HREF="https://www.youtube.com/watch?v=FAKEvid0301&amp;t=5" ICON="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'></svg>" ADD_DATE="1710471600">꺾쇠 &lt;b&gt; <b>굵게</b> &quot;따옴표&quot;</A>
      <DT><A HREF='https://youtu.be/FAKEvid0302' ADD_DATE=1710471601>따옴표 없는 속성
      <DT><A HREF="https://youtu.be/FAKEvid0303">닫히지 않고 폴더가 닫힘
    </DL><p>
    <DT><H3></H3>
    <DL><p>
      <DT><A HREF="https://youtu.be/FAKEvid0304">이름 없는 폴더 안</A>
    </DL><p>
    <DT><H3>목록 없이 끝난 폴더</H3>
    <DT><A HREF="https://youtu.be/FAKEvid0305">그다음 북마크</A>
    </DL></DL></DL>
    <DT><A HREF="https://youtu.be/FAKEvid0306">남는 닫기 뒤</A>`;
  const read = readBookmarkVideos(text, { now: NOW });
  assert.deepEqual(read.videos.map((v) => [v.videoId, v.title, v.folder]), [
    ['FAKEvid0301', '꺾쇠 <b> 굵게 "따옴표"', '가수 & 무대 가😀'],
    ['FAKEvid0302', '따옴표 없는 속성', '가수 & 무대 가😀'],
    ['FAKEvid0303', '닫히지 않고 폴더가 닫힘', '가수 & 무대 가😀'],
    ['FAKEvid0304', '이름 없는 폴더 안', UNNAMED_FOLDER_LABEL],
    ['FAKEvid0305', '그다음 북마크', NO_FOLDER_LABEL],
    ['FAKEvid0306', '남는 닫기 뒤', NO_FOLDER_LABEL],
  ]);
  assert.equal(read.videos[0].url, 'https://www.youtube.com/watch?v=FAKEvid0301&t=5', '주소의 &amp;는 &로 읽는다');
  assert.equal(read.videos[1].dated, true, '따옴표 없는 ADD_DATE도 읽는다');
});

test('폴더는 깊이 들어가도 바깥부터 차례로 잇고, 폴더별 묶음은 처음 나온 순서를 지킨다', () => {
  const nested = (depth, inner) => depth ? `<DT><H3>단계${depth}</H3>\n<DL><p>\n${nested(depth - 1, inner)}\n</DL><p>` : inner;
  const text = fileOf([
    anchor('https://youtu.be/FAKEvid0401', '바깥 하나'),
    nested(3, anchor('https://youtu.be/FAKEvid0402', '깊은 곳')),
    anchor('https://youtu.be/FAKEvid0403', '바깥 둘'),
    `<DT><H3>단계3</H3>\n<DL><p>\n${anchor('https://youtu.be/FAKEvid0404', '같은 이름의 다른 폴더')}\n</DL><p>`,
  ].join('\n'));
  const read = readBookmarkVideos(text, { now: NOW });
  assert.deepEqual(read.videos.map((v) => v.folderPath), [[], ['단계3', '단계2', '단계1'], [], ['단계3']]);
  const groups = folderGroups(read.videos);
  assert.deepEqual(groups.map((g) => [g.label, g.videos.map((v) => v.videoId)]), [
    [NO_FOLDER_LABEL, ['FAKEvid0401', 'FAKEvid0403']],
    ['단계3 › 단계2 › 단계1', ['FAKEvid0402']],
    ['단계3', ['FAKEvid0404']],
  ]);
  assert.equal(folderLabel([]), NO_FOLDER_LABEL);
  assert.equal(folderLabel(['가', '', '나']), '가 › 나');
});

test('북마크가 아주 많으면 상한까지만 읽고 알린다', () => {
  const many = Array.from({ length: BOOKMARK_SCAN_MAX + 5 }, (_, i) => `<DT><A HREF="https://example.test/${i}">글 ${i}</A>`);
  many[10] = anchor('https://youtu.be/FAKEvid0501', '앞쪽 영상');
  many[BOOKMARK_SCAN_MAX + 2] = anchor('https://youtu.be/FAKEvid0502', '상한 뒤 영상');
  const parsed = parseBookmarkHtml(fileOf(many.join('\n')));
  assert.equal(parsed.entries.length, BOOKMARK_SCAN_MAX);
  assert.equal(parsed.truncated, true);
  const read = readBookmarkVideos(fileOf(many.join('\n')), { now: NOW });
  assert.deepEqual([read.ok, read.truncated, read.videos.map((v) => v.videoId)], [true, true, ['FAKEvid0501']]);
});

test('찾은 것 요약 문구: 개수만 말하고, 없는 항목은 말하지 않는다', () => {
  const videos = (n) => Array.from({ length: n }, () => ({}));
  const rows = [
    [{ videos: videos(4) }, '유튜브 영상 4개를 찾았어요.'],
    [{ videos: videos(4), playlistCount: 2 }, '유튜브 영상 4개를 찾았어요. 재생목록 2개는 이번에는 담지 않아요.'],
    [{ videos: videos(4), channelCount: 5 }, '유튜브 영상 4개를 찾았어요. 채널 5개는 이번에는 담지 않아요.'],
    [{ videos: videos(37), playlistCount: 2, channelCount: 5, duplicateCount: 3 }, '유튜브 영상 37개를 찾았어요. 재생목록 2개·채널 5개는 이번에는 담지 않아요. 같은 영상 3개는 하나로 모았어요.'],
  ];
  for (const [input, want] of rows) assert.equal(foundSummaryText(input), want);
});

test('유튜브가 아닌 북마크의 주소·제목은 결과에 남지 않는다', () => {
  const read = readBookmarkVideos(fixture('chrome'), { now: NOW });
  const dump = JSON.stringify(read);
  for (const secret of ['example.test', '가짜 소식', '가짜 채널', '무대 모음', 'PLfake']) {
    if (secret === 'PLfake') { assert.equal(read.videos.filter((v) => v.url.includes(secret)).length, 1, '재생목록 안의 영상 주소는 영상으로 남는다'); continue; }
    assert.ok(!dump.includes(secret), `${secret} 은(는) 결과에 없어야 한다`);
  }
  assert.equal(collectBookmarkVideos(null).videos.length, 0);
});

// ---- 3단계: 미리보기 목록의 계산 ----
const video = (n, extra = {}) => ({ id: `b${n}`, videoId: `FAKEvid${String(n).padStart(4, '0')}`, url: `https://www.youtube.com/watch?v=FAKEvid${String(n).padStart(4, '0')}`, ...extra });

test('이미 담은 영상은 어느 트리에 있든 찾고(주소 모양이 달라도), 구간이 다른 같은 영상은 새 장면으로 둔다', () => {
  const trees = [
    { id: 't1', title: '첫 트리', moments: [{ id: 'm1', url: 'https://youtu.be/FAKEvid0001' }, { id: 'm2', url: '' }, { id: 'm3', url: 'https://example.test/' }] },
    { id: 't2', subject: '둘째 트리', moments: [{ id: 'm4', url: 'https://www.youtube.com/watch?v=FAKEvid0002&t=30' }, { id: 'm5', url: 'https://www.youtube.com/shorts/FAKEvid0003', startSeconds: 10, endSeconds: 20 }] },
  ];
  const videos = [
    video(1),                                                                 // 첫 트리에 짧은 주소로 있음
    video(2),                                                                 // 둘째 트리에는 30초부터 — 다른 장면
    video(2, { id: 'b2t', url: 'https://youtu.be/FAKEvid0002?t=30' }),         // 같은 30초 장면 → 이미 있음
    video(3),                                                                 // 둘째 트리에는 구간(10~20)으로 — 다른 장면
    video(4),                                                                 // 어디에도 없음
  ];
  const found = existingVideoTrees(videos, trees);
  assert.deepEqual([...found], [['b1', '첫 트리'], ['b2t', '둘째 트리']]);
  assert.deepEqual([...existingVideoTrees(videos, trees, (tree) => `<${tree.id}>`)], [['b1', '<t1>'], ['b2t', '<t2>']], '트리 이름 규칙은 화면이 넘긴다');
  assert.equal(existingVideoTrees(videos, null).size, 0);
  assert.equal(existingVideoTrees(null, trees).size, 0);
});

test('처음 고름은 이미 담은 영상을 빼고 파일 순서대로, 상한까지만', () => {
  const videos = [video(1), video(2), video(3), video(4), video(5)];
  const existing = new Map([['b2', '트리']]);
  assert.deepEqual(defaultPicked(videos, existing), ['b1', 'b3', 'b4', 'b5']);
  assert.deepEqual(defaultPicked(videos, existing, 2), ['b1', 'b3']);
  assert.deepEqual(defaultPicked(videos, new Map(videos.map((v) => [v.id, '트리']))), []);
  assert.deepEqual(defaultPicked(null, existing), []);
});

test('묶음 고르기 칸의 모양 표(전체·폴더 공통)', () => {
  const videos = [video(1), video(2), video(3)];
  const existing = new Map([['b3', '트리']]);
  const rows = [
    [[], { total: 2, on: 0, checked: false, mixed: false, empty: false }, '아무것도 안 고름'],
    [['b1'], { total: 2, on: 1, checked: false, mixed: true, empty: false }, '일부'],
    [['b1', 'b2'], { total: 2, on: 2, checked: true, mixed: false, empty: false }, '새 영상 모두'],
    [['b1', 'b2', 'b3'], { total: 2, on: 2, checked: true, mixed: false, empty: false }, '이미 있음까지 손으로 고름'],
    [['b3'], { total: 2, on: 0, checked: false, mixed: true, empty: false }, '이미 있음만 손으로 고름'],
  ];
  for (const [picked, want, why] of rows) assert.deepEqual(scopeState(videos, existing, new Set(picked)), want, why);
  assert.deepEqual(scopeState([video(3)], existing, new Set()), { total: 0, on: 0, checked: false, mixed: false, empty: true }, '새 영상이 없는 폴더');
});

test('묶음 고르기·하나 고르기 표: 켜면 새 영상만, 끄면 그 묶음을 모두 풀고, 상한이 차면 더 고르지 않는다', () => {
  const videos = [video(1), video(2), video(3), video(4)];
  const existing = new Map([['b2', '트리']]);
  const scope = (picked, on, max) => { const out = pickScope(videos, existing, new Set(picked), on, max); return [[...out.picked], out.clipped]; };
  assert.deepEqual(scope([], true), [['b1', 'b3', 'b4'], 0], '켜기: 이미 있음은 고르지 않는다');
  assert.deepEqual(scope(['b2'], true), [['b2', 'b1', 'b3', 'b4'], 0], '손으로 고른 이미 있음은 그대로 둔다');
  assert.deepEqual(scope(['b1', 'b2', 'b9'], false), [['b9'], 0], '끄기: 이 묶음 것만 모두 푼다(다른 묶음 것은 그대로)');
  assert.deepEqual(scope(['b9'], true, 2), [['b9', 'b1'], 2], '상한 2: 하나만 더 고르고 둘은 못 고른다');
  assert.deepEqual(scope(['b8', 'b9'], true, 2), [['b8', 'b9'], 3], '상한이 이미 찼으면 하나도 못 고른다');
  const one = (picked, id, on, max) => { const out = pickOne(new Set(picked), id, on, max); return [[...out.picked], out.refused]; };
  assert.deepEqual(one([], 'b1', true), [['b1'], false]);
  assert.deepEqual(one(['b1'], 'b1', true), [['b1'], false], '이미 고른 것');
  assert.deepEqual(one(['b1'], 'b1', false), [[], false]);
  assert.deepEqual(one(['b1', 'b2'], 'b3', true, 2), [['b1', 'b2'], true], '상한이 차면 거절');
  assert.deepEqual(one(['b1', 'b2'], 'b2', false, 2), [['b1'], false], '풀기는 언제나 된다');
  assert.equal(pickedCountText(0), '고른 영상이 없어요');
  assert.equal(pickedCountText(12), '12개 고름');
});

test('제목 줄: 한 번에 하나씩 차례로, 상한까지만 부르고, 받은 것은 다시 부르지 않는다', async () => {
  const calls = [];
  let active = 0, peak = 0;
  const gaps = [];
  const got = [];
  const queue = createTitleQueue({
    limit: 4,
    gapMs: 30,
    wait: async (ms) => { gaps.push(ms); },
    fetchTitle: async (id) => {
      calls.push(id);
      active += 1; peak = Math.max(peak, active);
      await new Promise((resolve) => setImmediate(resolve));
      active -= 1;
      if (id === 'bad') throw new Error('조회 실패');
      if (id === 'empty') return '';
      return ` 제목 ${id} `;
    },
    onTitle: (id, title) => got.push([id, title]),
  });
  const first = queue.add(['a', 'bad', 'a', '', null]);
  void queue.add(['empty', 'b', 'c']); // 달리는 중에 더 세워도 줄은 하나다
  await first;
  assert.equal(peak, 1, '동시에 하나만 부른다');
  assert.deepEqual(calls, ['a', 'bad', 'empty', 'b'], '세운 순서대로, 같은 것은 한 번, 상한 4번까지만');
  assert.deepEqual(got, [['a', '제목 a'], ['bad', ''], ['empty', ''], ['b', '제목 b']]);
  assert.deepEqual(gaps, [30, 30, 30], '사이마다 쉰다(상한에 닿은 뒤에는 쉬지 않는다)');
  assert.deepEqual([queue.title('a'), queue.title('bad'), queue.has('bad'), queue.has('c'), queue.asked(), queue.idle()], ['제목 a', '', true, false, 4, true]);
  await queue.add(['a', 'bad', 'c']);
  assert.equal(calls.length, 4, '상한 뒤에는 더 부르지 않고, 받은 것(실패 포함)은 다시 부르지 않는다');
  queue.remember('c', ' 저장 때 받은 제목 ');
  assert.equal(queue.title('c'), '저장 때 받은 제목');
});

test('제목 줄 멈추기: 줄을 비우고 지금 받던 하나만 끝낸다. 다시 세우면 이어서 받는다', async () => {
  const calls = [];
  let release = null;
  const queue = createTitleQueue({ fetchTitle: (id) => { calls.push(id); return new Promise((resolve) => { release = () => resolve(`제목 ${id}`); }); } });
  const running = queue.add(['a', 'b', 'c']);
  assert.deepEqual([calls, queue.waiting()], [['a'], 2]);
  queue.stop();
  release();
  await running;
  assert.deepEqual([calls, queue.title('a'), queue.waiting(), queue.idle()], [['a'], '제목 a', 0, true]);
  const again = queue.add(['b']);
  release();
  await again;
  assert.deepEqual(calls, ['a', 'b']);
});

// ---- 4단계: 담을 트리 고르기와 한 번에 저장 ----
// 저장은 실제 저장 세션(createMemberSession)에 가짜 서버만 붙여 확인한다 — 기존 저장 경로(member.apply → PUT) 그대로다.
const CLOCK = '2026-11-01T00:00:00.000Z';
function seedTree(count, subject = '첫 트리') {
  let tree = createTree({ subject, title: '시작 순간', note: '', date: '2026-11-01', url: '' }, CLOCK);
  for (let i = 1; i < count; i += 1) tree = addMoment(tree, { title: `순간 ${i}`, note: '', date: '2026-11-02', url: '' }, tree.moments[0].id, CLOCK);
  return tree;
}
async function startSession(trees) {
  const writes = [];
  const session = createMemberSession({
    api: {
      get: async () => ({ ok: true, status: 200, revision: 1, subject: 'trial-subject', writeSubjectBound: true, state: { version: 1, trees } }),
      put: async (body) => { writes.push(body); return { ok: true, status: 200, revision: writes.length + 1 }; },
      logout: async () => ({ ok: true, status: 200 }),
    },
    delay: () => Promise.resolve(),
    draftStorage: null,
    cacheStorage: null,
  });
  await session.start();
  return { session, writes };
}
const picked = (rows) => rows.map(([n, date, title]) => video(n, { date, dated: true, title: title ?? `북마크 제목 ${n}` }));

test('담는 순서는 북마크한 날이 이른 것부터, 같은 날은 파일 순서', () => {
  const videos = picked([[1, '2024-05-01'], [2, '2024-03-15'], [3, '2024-05-01'], [4, '2023-12-31'], [5, '2024-03-15']]);
  assert.deepEqual(importOrder(videos).map((v) => v.id), ['b4', 'b2', 'b5', 'b1', 'b3']);
  assert.deepEqual(importOrder(null), []);
});

test('담기 전 판정 표: 고른 것·새 트리 이름·트리 수·트리에 남은 자리', () => {
  const full = { id: 'full', moments: Array(MAX_MOMENTS).fill({}) };
  const near = { id: 'near', moments: Array(MAX_MOMENTS - 2).fill({}) };
  const roomy = { id: 'roomy', moments: Array(5).fill({}) };
  const trees = [full, near, roomy];
  const rows = [
    [{ count: 0, target: 'roomy', trees }, '담을 영상을 골라 주세요.'],
    [{ count: 3, target: 'roomy', trees }, ''],
    [{ count: 2, target: 'near', trees }, ''],
    [{ count: 3, target: 'near', trees }, `이 트리에는 2개만 더 담을 수 있어요(한 트리에 ${MAX_MOMENTS}개까지). 고른 영상을 줄이거나 다른 트리를 골라 주세요.`],
    [{ count: 1, target: 'full', trees }, `이 트리는 가득 찼어요(한 트리에 ${MAX_MOMENTS}개까지). 다른 트리를 골라 주세요.`],
    [{ count: 1, target: 'gone', trees }, '담을 트리를 골라 주세요.'],
    [{ count: 1, target: NEW_TREE_VALUE, trees, newName: '' }, '새 트리 이름을 적어 주세요.'],
    [{ count: 1, target: NEW_TREE_VALUE, trees, newName: '   ' }, '새 트리 이름을 적어 주세요.'],
    [{ count: 1, target: NEW_TREE_VALUE, trees, newName: '가'.repeat(61) }, '트리 이름은 60자까지 적을 수 있어요.'],
    [{ count: 1, target: NEW_TREE_VALUE, trees, newName: '가'.repeat(60) }, ''],
    [{ count: 1, target: NEW_TREE_VALUE, trees: Array(MAX_TREES).fill(roomy), newName: '새 트리' }, `트리는 ${MAX_TREES}개까지 만들 수 있어요.`],
    [{ count: 200, target: NEW_TREE_VALUE, trees: [], newName: '새 트리' }, ''],
  ];
  for (const [input, want] of rows) assert.equal(saveBlockText(input), want, JSON.stringify({ ...input, trees: undefined }));
});

test('순간 저장 입력: 받은 영상 제목 → 북마크 제목(80자) → 주소만', () => {
  const base = video(1, { date: '2024-03-15', title: '북마크 제목' });
  assert.deepEqual(momentInputFor(base, ' 영상 제목 '), { url: base.url, date: '2024-03-15', importedFrom: 'bookmark', mediaMetadata: { title: '영상 제목' } }, '쉬운 추가와 같은 모양');
  assert.deepEqual(momentInputFor(base, ''), { url: base.url, date: '2024-03-15', importedFrom: 'bookmark', title: '북마크 제목' });
  const long = momentInputFor({ ...base, title: '가'.repeat(200) }, '');
  assert.equal(long.title.length, 80, '도메인의 80자 규칙 그대로');
  assert.ok(long.title.endsWith('…'));
  assert.deepEqual(momentInputFor({ ...base, title: '' }, ''), { url: base.url, date: '2024-03-15', importedFrom: 'bookmark' }, '제목이 없으면 기존 자동 제목 규칙에 맡긴다');
});

test('이미 있는 트리에 담기: 순간 수가 고른 만큼 늘고, 날짜는 북마크한 날, 가장 최근 순간 다음에 날짜순으로 이어진다', async () => {
  const tree = seedTree(3);
  const anchor = latestMomentId(tree);
  const { session, writes } = await startSession([tree]);
  const videos = picked([[1, '2024-05-01'], [2, '2024-03-15'], [3, '2024-04-08', '']]);
  const progress = [];
  const outcome = await saveBookmarkVideos({
    videos,
    target: { treeId: tree.id, afterMomentId: anchor },
    apply: (...args) => session.apply(...args),
    titleFor: async (v) => (v.id === 'b1' ? '받은 영상 제목' : ''),
    onProgress: (p) => progress.push([p.done, p.total, p.video?.id || null]),
  });
  await new Promise((resolve) => setImmediate(resolve));
  const grown = session.state().trees.find((t) => t.id === tree.id);
  assert.equal(grown.moments.length, 6, '3개 + 고른 3개');
  assert.deepEqual([outcome.treeId, outcome.saved.length, outcome.failed.length], [tree.id, 3, 0]);
  const added = grown.moments.slice(3);
  assert.deepEqual(added.map((m) => [m.date, m.url, m.title]), [
    ['2024-03-15', videos[1].url, '북마크 제목 2'],
    ['2024-04-08', videos[2].url, '유튜브 영상'],
    ['2024-05-01', videos[0].url, '받은 영상 제목'],
  ], '날짜순, 제목은 받은 영상 제목 → 북마크 제목 → 자동 제목');
  assert.deepEqual(added.map((m) => m.parentId), [anchor, added[0].id, added[1].id], '앞 순간 다음에 한 줄로 잇는다');
  assert.equal(added[2].mediaMetadata?.title, '받은 영상 제목', '받은 제목은 쉬운 추가처럼 영상 정보로 남는다');
  assert.equal(added[0].mediaMetadata, undefined, '북마크 제목은 순간 제목으로만 쓴다');
  assert.deepEqual(outcome.saved.map((item) => item.momentId), added.map((m) => m.id));
  assert.equal(outcome.lastMomentId, added[2].id);
  assert.deepEqual(progress, [[0, 3, 'b2'], [1, 3, 'b3'], [2, 3, 'b1'], [3, 3, null]], '하나 담기 전마다, 그리고 끝에 한 번');
  // 기존 저장 경로로 서버에 간다: 마지막 PUT의 그 트리 순간 수가 같다.
  assert.equal(writes.at(-1)?.state?.trees.find((t) => t.id === tree.id)?.moments.length, 6, '저장 뒤 트리 순간 수');
  assert.doesNotThrow(() => validateState(session.state()));
  session.dispose();
});

test('북마크 순간도 다른 순간이 남아 있으면 지워지고, 혼자 남으면 기존 마지막 순간 규칙을 지킨다', async () => {
  const tree = seedTree(1);
  const { session, writes } = await startSession([tree]);
  const [bookmark] = picked([[1, '2024-03-15', 'PSY - GANGNAM STYLE(강남스타일) M/V']]);
  const outcome = await saveBookmarkVideos({
    videos: [bookmark],
    target: { treeId: tree.id, afterMomentId: tree.moments[0].id },
    apply: (...args) => session.apply(...args),
  });
  const psyId = outcome.saved[0].momentId;
  assert.equal(session.state().trees[0].moments.find(moment => moment.id === psyId)?.importedFrom, 'bookmark');

  session.apply('delete', {}, { treeId: tree.id, momentId: psyId });
  assert.deepEqual(session.state().trees[0].moments.map(moment => moment.id), [tree.moments[0].id], '가져온 순간만 지우고 원래 순간은 남긴다');
  await session.act('retry');
  assert.equal(writes.at(-1).state.trees[0].moments.length, 1, '삭제도 같은 로컬 서버 저장 경로로 나간다');
  assert.throws(() => session.apply('delete', {}, { treeId: tree.id, momentId: tree.moments[0].id }), /마지막 순간이에요/, '마지막 한 개는 출처와 무관하게 트리 삭제 길로 안내한다');
  assert.equal(session.state().trees[0].moments.length, 1, '거절된 마지막 삭제는 자료를 바꾸지 않는다');
  session.dispose();
});

test('새 트리에 담기: 가장 이른 영상으로 트리를 만들고 나머지를 잇는다', async () => {
  const { session, writes } = await startSession([seedTree(2)]);
  const videos = picked([[1, '2024-05-01'], [2, '2024-03-15'], [3, '2024-04-08']]);
  const outcome = await saveBookmarkVideos({ videos, target: { newName: '  가짜 직캠 모음  ' }, apply: (...args) => session.apply(...args) });
  await new Promise((resolve) => setImmediate(resolve));
  const state = session.state();
  assert.equal(state.trees.length, 2);
  const made = state.trees.find((t) => t.id === outcome.treeId);
  assert.deepEqual([made.subject, made.title, made.inbox, made.moments.length], ['가짜 직캠 모음', '가짜 직캠 모음', false, 3]);
  assert.deepEqual(made.moments.map((m) => [m.date, m.parentId === null ? 'root' : m.parentId]), [['2024-03-15', 'root'], ['2024-04-08', made.moments[0].id], ['2024-05-01', made.moments[1].id]]);
  assert.equal(state.trees[0].moments.length, 2, '다른 트리는 그대로');
  assert.equal(writes.at(-1)?.state?.trees.find((t) => t.id === made.id)?.moments.length, 3, '저장 뒤 새 트리 순간 수');
  session.dispose();
});

test('담지 못한 것은 멈추지 않고 실패 목록에 까닭과 함께 적는다(한 트리 한도)', async () => {
  const tree = seedTree(MAX_MOMENTS - 1);
  const { session } = await startSession([tree]);
  const videos = picked([[1, '2024-03-15'], [2, '2024-04-08'], [3, '2024-05-01']]);
  const outcome = await saveBookmarkVideos({ videos, target: { treeId: tree.id, afterMomentId: latestMomentId(tree) }, apply: (...args) => session.apply(...args) });
  assert.deepEqual(outcome.saved.map((item) => item.video.id), ['b1']);
  assert.deepEqual(outcome.failed.map((item) => [item.video.id, item.reason]), [['b2', `한 트리에는 ${MAX_MOMENTS}개의 순간까지 담을 수 있어요.`], ['b3', `한 트리에는 ${MAX_MOMENTS}개의 순간까지 담을 수 있어요.`]]);
  assert.equal(session.state().trees[0].moments.length, MAX_MOMENTS);
  session.dispose();
  // 까닭 없는 실패·제목 조회 실패도 담기를 멈추지 않는다.
  let calls = 0;
  const odd = await saveBookmarkVideos({
    videos,
    target: { treeId: 't', afterMomentId: 'm' },
    apply: () => { calls += 1; if (calls === 2) throw {}; return { treeId: 't', momentId: `m${calls}` }; },
    titleFor: async () => { throw new Error('조회 실패'); },
  });
  assert.deepEqual([odd.saved.length, odd.failed.map((item) => item.reason)], [2, [SAVE_FAILED_TEXT]]);
});

test('새 트리 만들기가 실패하면 다음 영상으로 다시 만들어 본다', async () => {
  const videos = picked([[1, '2024-03-15'], [2, '2024-04-08'], [3, '2024-05-01']]);
  const calls = [];
  const outcome = await saveBookmarkVideos({
    videos,
    target: { newName: '새 트리' },
    apply: (action, input, selection, hint) => {
      calls.push([action, selection?.treeId || '', selection?.momentId || '', hint ? Object.keys(hint).filter((key) => hint[key]).join('+') : '']);
      if (calls.length === 1) throw new Error('만들지 못했어요');
      return { treeId: 'made', momentId: `m${calls.length}` };
    },
  });
  // 새 트리는 화면을 그 트리로 다시 띄우는 기존 길 그대로, 그 뒤 더하기는 모델만 고친다(열린 화면을 순간마다 다시 그리지 않는다).
  assert.deepEqual(calls, [['new', '', '', ''], ['new', '', '', ''], ['add', 'made', 'm2', 'moment+story']]);
  assert.deepEqual([outcome.treeId, outcome.saved.length, outcome.failed.map((item) => item.reason)], ['made', 2, ['만들지 못했어요']]);
});

test('서버 저장 기다림 표: 저장됨·실패·기다림 상한', async () => {
  const run = async (snaps, options = {}) => {
    let i = 0, waits = 0;
    const result = await waitForSync(() => snaps[Math.min(i++, snaps.length - 1)], { timeoutMs: 1000, pollMs: 250, wait: async () => { waits += 1; }, ...options });
    return [result, waits];
  };
  assert.deepEqual(await run([{ dirty: false, phase: 'synced' }]), [SYNC_DONE, 0]);
  assert.deepEqual(await run([{ dirty: true, phase: 'syncing' }, { dirty: true, phase: 'syncing' }, { dirty: false, phase: 'synced' }]), [SYNC_DONE, 2]);
  for (const phase of ['offline', 'rejected', 'conflict', 'login']) assert.deepEqual(await run([{ dirty: true, phase: 'syncing' }, { dirty: true, phase }]), [SYNC_FAILED, 1], phase);
  assert.deepEqual(await run([{ dirty: true, phase: 'syncing' }]), [SYNC_PENDING, 4], '상한(1초)까지 네 번 기다리고 멈춘다');
  assert.deepEqual(await run([null]), [SYNC_PENDING, 4], '상태를 못 읽어도 끝없이 돌지 않는다');
  assert.deepEqual(await waitForSync(() => { throw new Error('읽기 실패'); }, { timeoutMs: 0, wait: async () => {} }), SYNC_PENDING);
});

test('진행 표시와 마친 뒤 한 줄 문구', () => {
  assert.equal(progressText(0, 37), '0 / 37');
  assert.equal(progressText(12, 37), '12 / 37');
  assert.equal(progressText(40, 37), '37 / 37');
  assert.equal(savedSummaryText({ saved: 34, treeName: '가짜 직캠 모음' }), '✓ 34개를 ‘가짜 직캠 모음’에 담았어요');
  assert.equal(savedSummaryText({ saved: 2 }), '✓ 2개를 담았어요');
  assert.equal(savedSummaryText({ saved: 0, treeName: '트리' }), '담지 못했어요.');
});

// ---- 5단계: 한 번에 200개 상한 ----

test('한 번에 담는 상한은 200개다: 넘으면 앞에서부터 200개만 골라 두고, 나눠 담으라고 알린다', () => {
  assert.equal(BOOKMARK_IMPORT_MAX, 200);
  const many = Array.from({ length: 230 }, (_, i) => video(i + 1));
  const existing = new Map([['b3', '트리'], ['b150', '트리']]);
  const first = defaultPicked(many, existing, BOOKMARK_IMPORT_MAX);
  assert.equal(first.length, 200);
  assert.deepEqual([first[0], first[2], first.at(-1)], ['b1', 'b4', 'b202'], '이미 있음(b3·b150)을 건너뛰고 파일 순서대로 200개');
  // 전체 고르기를 눌러도 200개에서 멈추고, 못 고른 수를 알려 준다.
  const all = pickScope(many, existing, new Set(), true, BOOKMARK_IMPORT_MAX);
  assert.deepEqual([all.picked.size, all.clipped], [200, 28]);
  assert.deepEqual(pickOne(all.picked, 'b230', true, BOOKMARK_IMPORT_MAX).refused, true);
  // 안내 문구.
  assert.equal(limitNoteText(200), '');
  assert.equal(limitNoteText(37), '');
  assert.equal(limitNoteText(228), '새 영상이 228개예요. 한 번에 200개까지 담을 수 있어서 먼저 200개를 골라 두었어요. 담고 나면 남은 영상을 이어서 고를 수 있어요.');
  assert.equal(limitRefusedText(), '한 번에 200개까지 담을 수 있어요. 지금 고른 것을 먼저 담고, 남은 영상은 이어서 담아 주세요.');
  assert.equal(pickedCountText(200, BOOKMARK_IMPORT_MAX), '200개 고름 · 한 번에 200개까지');
  assert.equal(pickedCountText(199, BOOKMARK_IMPORT_MAX), '199개 고름');
  assert.equal(pickedCountText(0, BOOKMARK_IMPORT_MAX), '고른 영상이 없어요');
  // 상한을 넘는 수는 담기 전 판정에서도 막는다.
  assert.equal(saveBlockText({ count: 201, target: NEW_TREE_VALUE, trees: [], newName: '새 트리' }), limitRefusedText());
  assert.equal(saveBlockText({ count: 200, target: NEW_TREE_VALUE, trees: [], newName: '새 트리' }), '');
  assert.equal(saveBlockText({ count: 4, target: NEW_TREE_VALUE, trees: [], newName: '새 트리', max: 3 }), limitRefusedText(3));
});

test('#2371 붙여넣은 글에서 영상 주소만 뽑고 중복을 합치며 재생목록은 개수만 센다', () => {
  const text = [
    '오늘 본 영상들 모음',
    'https://www.youtube.com/watch?v=FAKEvid0001',
    'https://youtu.be/FAKEvid0002?t=42, https://www.youtube.com/shorts/FAKEvid0003',
    'https://www.youtube.com/watch?v=FAKEvid0001', // 중복
    'https://www.youtube.com/playlist?list=PLfake01',
    'https://example.com/watch?v=FAKEvid0009',
    'https://www.youtube.com/@fakechannel/videos',
  ].join('\n');
  const read = readPastedVideos(text, { now: NOW });
  assert.equal(read.ok, true);
  assert.deepEqual(read.videos.map((v) => v.videoId), ['FAKEvid0001', 'FAKEvid0002', 'FAKEvid0003']);
  assert.equal(read.playlistCount, 1);
  assert.equal(read.channelCount, 1);
  assert.equal(read.duplicateCount, 1);
  assert.equal(read.videos.every((v) => v.date === TODAY && v.dated === false), true);
  // 201개 이상이면 찾은 것은 모두 두고 고르는 쪽 상한이 막는다(기존 판정 그대로).
  const many = Array.from({ length: 201 }, (_, i) => `https://www.youtube.com/watch?v=FAKEvid${String(i).padStart(4, '0')}`).join('\n');
  const readMany = readPastedVideos(many, { now: NOW });
  assert.equal(readMany.videos.length, 201);
  const picked = defaultPicked(readMany.videos, new Map(), BOOKMARK_IMPORT_MAX);
  assert.equal(picked.length, 200);
  // 이미 있는 영상은 기본으로 빠진다.
  const existing = new Map([[read.videos[0].id, '이미 있는 트리']]);
  assert.equal(defaultPicked(read.videos, existing, Infinity).includes(read.videos[0].id), false);
  // 영상이 없으면 까닭을 돌려준다.
  const none = readPastedVideos('주소 없음\nhttps://example.com/a', { now: NOW });
  assert.equal(none.ok, false);
  assert.equal(none.videos.length, 0);
});

test('#1759 북마크에서 담은 순간 입력에는 출처가 남는다', () => {
 const value=momentInputFor({url:'https://www.youtube.com/watch?v=abc12345678',date:'2026-11-30',title:'가져온 영상'});
 assert.equal(value.importedFrom,'bookmark');
 let tree=createTree({subject:'윤슬',title:'첫 트리',note:'',emotion:'설렘',date:'2026-11-30',url:''},'2026-11-30T00:00:00.000Z');
 tree=addMoment(tree,{...value,title:'가져온 순간'},tree.moments[0].id,'2026-11-30T00:00:01.000Z');
 assert.equal(validateState({version:1,trees:[tree]}).trees[0].moments[1].importedFrom,'bookmark');
});

// ---- 재생목록 가져오기(#822 1단계) 순수 계산 — 서버 미리보기 응답만으로 판정한다 ----

test('재생목록 미리보기는 날짜가 맞고 id가 맞는 것만 남기고 같은 영상을 모은다', () => {
  const parsed = playlistVideosOf({
    skipped: 2, missing: 1, truncated: true,
    items: [
      { videoId: 'abcdefghijk', title: '첫 영상', channelTitle: '채널', thumbnailUrl: 'https://i.ytimg.com/vi/abcdefghijk/hq.jpg', uploadDate: '2024-03-05' },
      { videoId: 'abcdefghijk', title: '같은 영상', channelTitle: '', thumbnailUrl: '', uploadDate: '2024-03-05' },
      { videoId: 'bad', title: '잘못된 id', uploadDate: '2024-01-01' },
      { videoId: '12345678901', title: '날짜 이상', uploadDate: '언제' },
      { videoId: 'xyzXYZ123-_', title: '', uploadDate: '2025-01-02' }
    ]
  });
  assert.equal(parsed.videos.length, 2);
  assert.equal(parsed.duplicateCount, 1);
  assert.equal(parsed.skippedCount, 3);
  assert.equal(parsed.truncated, true);
  assert.deepEqual(parsed.videos[0], {
    id: 'abcdefghijk',
    videoId: 'abcdefghijk',
    url: 'https://www.youtube.com/watch?v=abcdefghijk',
    title: '첫 영상',
    channelTitle: '채널',
    thumbnailUrl: 'https://i.ytimg.com/vi/abcdefghijk/hq.jpg',
    date: '2024-03-05'
  });
  assert.match(playlistSummaryText(parsed), /2개/);
  assert.match(playlistSummaryText(parsed), /3개/);
  assert.equal(PLAYLIST_IMPORT_MAX, 200);
});

test('재생목록 미리보기 요청은 실패를 서버 안내로만 돌려준다', async () => {
  const seen = [];
  const ok = await fetchPlaylistPreview('https://www.youtube.com/playlist?list=PLx', async (url) => {
    seen.push(String(url));
    return { ok: true, json: async () => ({ items: [] }) };
  });
  assert.equal(ok.ok, true);
  assert.match(seen[0], /^\/api\/youtube\/playlist\?url=/);
  const refused = await fetchPlaylistPreview('https://www.youtube.com/playlist?list=PLx', async () => ({
    ok: false,
    json: async () => ({ error: { message: '지금은 불러올 수 없어요.' } })
  }));
  assert.deepEqual(refused, { ok: false, message: '지금은 불러올 수 없어요.' });
  const broken = await fetchPlaylistPreview('https://www.youtube.com/playlist?list=PLx', async () => { throw new Error('down'); });
  assert.deepEqual(broken, { ok: false, message: '지금은 불러올 수 없어요.' });
});

test('#822 재생목록 미리보기 실패는 서버 이유 코드로 안내를 나눈다(믹스·공개 아님·그 밖)', async () => {
  const refusedWith = (status, error) => async () => ({ ok: false, status, json: async () => ({ error }) });
  const address = 'https://www.youtube.com/watch?v=abcdefghijk&list=RDabcdefghijk';
  const mix = await fetchPlaylistPreview(address, refusedWith(404, { code: 'youtube_playlist', message: '재생목록 주소를 확인해 주세요.', details: { reason: 'mix' } }));
  assert.deepEqual(mix, { ok: false, reason: 'mix', message: '믹스 목록은 불러올 수 없어요. 재생목록 주소(list=…)를 넣어 주세요.' });
  const hidden = await fetchPlaylistPreview(address, refusedWith(404, { code: 'youtube_playlist', message: '재생목록 주소를 확인해 주세요.', details: { reason: 'not_found' } }));
  assert.deepEqual(hidden, { ok: false, reason: 'not_found', message: '공개 재생목록이 아닌 것 같아요. 주소를 확인해 주세요.' });
  for (const reason of ['quota', 'upstream', 'unreachable', 'no_key', 'format', 'constructor', '']) {
    const other = await fetchPlaylistPreview(address, refusedWith(503, { code: 'youtube_unavailable', message: 'server text', details: { reason } }));
    assert.deepEqual(other, { ok: false, message: '지금은 불러올 수 없어요.' }, reason || '(이유 없음)');
  }
  // 이유 코드가 없는 주소 모양 확인(400)은 지금처럼 서버 안내를 그대로 보인다.
  const badAddress = await fetchPlaylistPreview('https://www.youtube.com/watch?v=abcdefghijk', refusedWith(400, { code: 'youtube_playlist', message: '재생목록 주소를 확인해 주세요.' }));
  assert.deepEqual(badAddress, { ok: false, message: '재생목록 주소를 확인해 주세요.' });
  assert.equal(playlistFailureText('toString'), '지금은 불러올 수 없어요.');
});

test('재생목록 순간 입력은 업로드 날짜와 출처만 더하고 구간은 넣지 않는다', () => {
  const input = momentInputForPlaylist({
    url: 'https://www.youtube.com/watch?v=abcdefghijk',
    date: '2024-03-05',
    title: '영상 제목',
    channelTitle: '채널',
    thumbnailUrl: 'https://i.ytimg.com/vi/abcdefghijk/hq.jpg'
  });
  assert.equal(input.importedFrom, 'playlist');
  assert.equal(input.date, '2024-03-05');
  assert.equal(input.mediaMetadata.title, '영상 제목');
  assert.equal(input.mediaMetadata.channel, '채널');
  assert.equal(Object.hasOwn(input, 'startSeconds'), false);
  let tree = createTree({ subject: '새상', title: '첫 트리', note: '', emotion: '좋음', date: '2026-11-30', url: '' }, '2026-11-30T00:00:00.000Z');
  tree = addMoment(tree, input, tree.moments[0].id, '2026-11-30T00:00:01.000Z');
  const saved = validateState({ version: 1, trees: [tree] }).trees[0].moments[1];
  assert.equal(saved.importedFrom, 'playlist');
  assert.equal(saved.date, '2024-03-05');
  assert.equal(saved.mediaMetadata.title, '영상 제목');
});

test('한 번에 담기는 저장 입력을 바꿔 낄 수 있고 날짜순으로 잇는다', async () => {
  const applied = [];
  const outcome = await saveBookmarkVideos({
    videos: [
      { id: 'b', videoId: '12345678901', url: 'https://www.youtube.com/watch?v=12345678901', title: '둘째', date: '2024-02-02' },
      { id: 'a', videoId: 'abcdefghijk', url: 'https://www.youtube.com/watch?v=abcdefghijk', title: '첫째', date: '2024-01-01' }
    ],
    target: { treeId: 'tree-1', afterMomentId: 'm0' },
    apply: (kind, input, at) => { applied.push({ kind, input, at }); return { treeId: 'tree-1', momentId: `saved-${applied.length}` }; },
    momentInput: (video) => ({ url: video.url, date: video.date, importedFrom: 'playlist', marker: video.videoId })
  });
  assert.equal(outcome.saved.length, 2);
  assert.deepEqual(applied.map((entry) => entry.input.marker), ['abcdefghijk', '12345678901']);
  assert.deepEqual(applied.map((entry) => entry.input.importedFrom), ['playlist', 'playlist']);
  assert.equal(outcome.lastMomentId, 'saved-2');
});

// #2520 1단계: 규칙 묶음 세 방식 + 미리보기 고치기 + 묶음 저장(기존 저장 길만 쓴다).
const groupFixtureHtml = () => fileOf(`
    <DT><H3 ADD_DATE="1700000000">음악</H3>
    <DL><p>
        ${anchor('https://www.youtube.com/watch?v=GROUPvid001', '첫 곡', '1710471600')}
        ${anchor('https://www.youtube.com/watch?v=GROUPvid002', '둘째 곡', '1710558000')}
        ${anchor('https://www.youtube.com/watch?v=GROUPvid003', '셋째 곡', '1710644400')}
        ${anchor('https://www.youtube.com/watch?v=GROUPvid006', '여섯째 곡', '1710903600')}
    </DL><p>
    <DT><H3 ADD_DATE="1700000100">무대</H3>
    <DL><p>
        ${anchor('https://www.youtube.com/watch?v=GROUPvid004', '무대 곡', '1710817200')}
        ${anchor('https://www.youtube.com/watch?v=GROUPvid005', '무대 둘', '1710990000')}
    </DL><p>
    ${anchor('https://www.youtube.com/watch?v=GROUPvid007', '폴더 없는 곡', '1711076400')}
`);
const groupChannels = { GROUPvid001: '가수 갑', GROUPvid002: '가수 을', GROUPvid003: '가수 갑', GROUPvid006: '가수 을', GROUPvid004: '가수 갑' };
const groupChannelOf = (video) => groupChannels[video.videoId] || '';

test('#2520 규칙 묶음: 가짜 파일 하나로 세 방식의 트리 수·이름·가지 모양·순간 수를 확인한다', () => {
  const read = readBookmarkVideos(groupFixtureHtml(), { now: NOW });
  assert.equal(read.ok, true);
  assert.equal(read.videos.length, 7);
  const byVideoId = new Map(read.videos.map((v) => [v.videoId, v]));
  const chronological = importOrder(read.videos).map((v) => v.id);

  const single = buildBookmarkGroups(read.videos, { mode: 'single', baseName: '내 북마크', channelOf: groupChannelOf });
  assert.equal(single.trees.length, 1);
  assert.equal(single.trees[0].name, '내 북마크');
  assert.deepEqual(single.trees[0].branches, [{ name: '내 북마크', keys: chronological }]);

  const counted = buildBookmarkGroups(read.videos, { mode: 'count', perTree: 3, baseName: '내 북마크', channelOf: groupChannelOf });
  assert.deepEqual(counted.trees.map((t) => t.name), ['내 북마크 1', '내 북마크 2', '내 북마크 3']);
  assert.deepEqual(counted.trees.map((t) => t.branches[0].keys.length), [3, 3, 1]);
  assert.deepEqual(counted.trees.flatMap((t) => t.branches.flatMap((b) => b.keys)), chronological);
  assert.deepEqual(counted.trees.map((t) => t.branches.map((b) => b.name)), [['내 북마크 1'], ['내 북마크 2'], ['내 북마크 3']]);

  const folder = buildBookmarkGroups(read.videos, { mode: 'folder', channelOf: groupChannelOf });
  assert.deepEqual(folder.trees.map((t) => t.name), ['음악', '무대', NO_FOLDER_LABEL]);
  assert.deepEqual(folder.trees[0].branches, [
    { name: '가수 갑', keys: [byVideoId.get('GROUPvid001').id, byVideoId.get('GROUPvid003').id] },
    { name: '가수 을', keys: [byVideoId.get('GROUPvid002').id, byVideoId.get('GROUPvid006').id] },
  ]);
  assert.deepEqual(folder.trees[1].branches, [
    { name: '가수 갑', keys: [byVideoId.get('GROUPvid004').id] },
    { name: BOOKMARK_CHANNEL_PENDING_LABEL, keys: [byVideoId.get('GROUPvid005').id] },
  ]);
  assert.deepEqual(folder.trees[2].branches, [
    { name: BOOKMARK_CHANNEL_PENDING_LABEL, keys: [byVideoId.get('GROUPvid007').id] },
  ]);
  assert.equal(folder.trees.flatMap((t) => t.branches.flatMap((b) => b.keys)).length, 7);
});

test('#2520 트리당 개수 경계: 기본 50개로 50·51·100개를 나눈다', () => {
  assert.equal(BOOKMARK_PER_TREE_DEFAULT, 50);
  const many = (count) => collectBookmarkVideos(Array.from({ length: count }, (_, i) => ({
    href: `https://www.youtube.com/watch?v=BOUND${String(i).padStart(5, '0')}x`,
    title: `영상 ${i}`,
    addDate: String(1710471600 + i * 86400),
    folderPath: [],
  }))).videos;
  const fifty = buildBookmarkGroups(many(50), { mode: 'count' });
  assert.equal(fifty.trees.length, 1);
  assert.equal(fifty.trees[0].branches[0].keys.length, 50);
  assert.equal(fifty.trees[0].name, '가져온 북마크');
  const fiftyOne = buildBookmarkGroups(many(51), { mode: 'count' });
  assert.deepEqual(fiftyOne.trees.map((t) => t.name), ['가져온 북마크 1', '가져온 북마크 2']);
  assert.deepEqual(fiftyOne.trees.map((t) => t.branches[0].keys.length), [50, 1]);
  const hundred = buildBookmarkGroups(many(100), { mode: 'count' });
  assert.equal(hundred.trees.length, 2);
  assert.deepEqual(hundred.trees.map((t) => t.branches[0].keys.length), [50, 50]);
});

test('#2520 미리보기 고치기: 이름 바꾸기와 두 묶음 합치기가 모양에 그대로 반영된다', () => {
  const read = readBookmarkVideos(groupFixtureHtml(), { now: NOW });
  const folder = buildBookmarkGroups(read.videos, { mode: 'folder', channelOf: groupChannelOf });
  const musicKey = folder.trees[0].key;
  const stageKey = folder.trees[1].key;
  const edited = applyGroupEdits(folder, { renames: { [musicKey]: '우리 음악' }, merges: [[musicKey, stageKey]] });
  assert.equal(edited.trees.length, 2);
  assert.equal(edited.trees[0].name, '우리 음악');
  assert.deepEqual(edited.trees[0].branches.map((b) => [b.name, b.keys.length]), [
    ['가수 갑', 3],
    ['가수 을', 2],
    [BOOKMARK_CHANNEL_PENDING_LABEL, 1],
  ]);
  assert.equal(edited.trees[1].name, NO_FOLDER_LABEL);
  assert.equal(edited.trees.flatMap((t) => t.branches.flatMap((b) => b.keys)).length, 7);
});

test('#2520 묶음 저장: 트리마다 새로 만들고 가지는 첫 순간에서 갈라지며 실패는 남긴다', async () => {
  const read = readBookmarkVideos(groupFixtureHtml(), { now: NOW });
  const groups = buildBookmarkGroups(read.videos, { mode: 'folder', channelOf: groupChannelOf });
  const calls = [];
  const progress = [];
  const outcome = await saveBookmarkGroups({
    groups,
    videos: read.videos,
    onProgress: (p) => progress.push({ ...p }),
    momentInput: (video) => ({ url: video.url, date: video.date, marker: video.videoId }),
    apply: (kind, input, at) => {
      calls.push({ kind, input, at });
      if (input.marker === 'GROUPvid002') throw new Error('가짜 실패');
      const momentId = `m${calls.length}`;
      return kind === 'new' ? { treeId: `tree-${input.subject}`, momentId } : { treeId: at.treeId, momentId };
    },
  });
  assert.deepEqual(calls.filter((c) => c.kind === 'new').map((c) => c.input.subject), ['음악', '무대', NO_FOLDER_LABEL]);
  assert.equal(outcome.trees.length, 3);
  assert.equal(outcome.saved.length, 6);
  assert.equal(outcome.failed.length, 1);
  assert.equal(outcome.failed[0].video.videoId, 'GROUPvid002');
  assert.equal(outcome.failed[0].treeName, '음악');
  assert.equal(outcome.failed[0].branchName, '가수 을');
  assert.equal(progress[progress.length - 1].total, 7);
  assert.equal(progress[progress.length - 1].done, 7);
  // 가지 안은 앞 순간에 잇고, 다음 가지의 첫 순간은 트리의 첫 순간(새로 만들기 결과)에 잇는다.
  const savedByMarker = new Map();
  for (const entry of outcome.saved) savedByMarker.set(entry.video.videoId, entry.momentId);
  const stageNewAt = calls.findIndex((c) => c.kind === 'new' && c.input.subject === '무대');
  const stageRootId = `m${stageNewAt + 1}`;
  const stageBranchFirst = calls.find((c) => c.input.marker === 'GROUPvid005');
  assert.equal(stageBranchFirst.kind, 'add');
  assert.equal(stageBranchFirst.at.treeId, 'tree-무대');
  assert.equal(stageBranchFirst.at.momentId, stageRootId);
  const secondInBranch = calls.find((c) => c.input.marker === 'GROUPvid003');
  assert.equal(secondInBranch.at.momentId, savedByMarker.get('GROUPvid001'));
});

// #2528: 화면은 서버가 /api/account 로 알린 unlimited 값만 따른다. 거짓·없음·실패는 모두 일반 회원이다.
test('#2528 계정 읽기가 서버의 unlimited 값을 화면 상태에 옮기고, 실패·옛 응답은 일반 회원으로 둔다', async () => {
  const replies = [
    { status: 200, body: { confirmKind: 'phrase', unlimited: true } },
    { status: 200, body: { confirmKind: 'phrase', unlimited: 'yes' } },
    { status: 200, body: { confirmKind: 'phrase' } },
    { status: 200, body: { confirmKind: 'phrase', unlimited: true } },
    { status: 401, body: { error: { code: 'unauthenticated', message: 'x' }, unlimited: true } }
  ];
  const api = createWorkspaceApi({ fetchImpl: async () => { const next = replies.shift(); return new Response(JSON.stringify(next.body), { status: next.status, headers: { 'content-type': 'application/json' } }); } });
  setUnlimited(false);
  try {
    const seen = [];
    for (let i = 0; i < 5; i += 1) { const answer = await api.account(); seen.push([answer.unlimited === true, isUnlimitedMember()]); }
    assert.deepEqual(seen, [[true, true], [false, false], [false, false], [true, true], [false, false]]);
    setUnlimited('yes');
    assert.equal(isUnlimitedMember(), false, '참 값 true 만 받는다');
  } finally { setUnlimited(false); }
});

// ---------- #3094 5.1 북마크 가져오기: 화면이 더 바라는 계산과 나눠 보내기 ----------
const noonOf = (y, m, d) => +new Date(y, m - 1, d, 12);
const bringRow = (n, path = ['웃음'], at = noonOf(2026, 11, 1) + n * 864e5 / 100) => ({ id: 'BRINGv' + String(n).padStart(5, '0'), path, at, short: false, title: '장면 ' + n, video: { id: 'b' + n, videoId: 'BRINGv' + String(n).padStart(5, '0'), url: 'https://www.youtube.com/watch?v=BRINGv' + String(n).padStart(5, '0'), title: '장면 ' + n, date: '2026-11-01', dated: true } });
const bringTree = (key, name, rows, kind = 'basic') => ({ key, name, kind, moments: rows.map((r) => ({ id: r.id, momentKey: key + r.id })) });
const allOf = (group, more = null) => ({ group, ids: new Set(group.rows.map((r) => r.id)), more });

test('#3094 폴더 이름 앞의 날짜를 읽고 남은 말을 돌려준다', () => {
  const now = noonOf(2026, 12, 22), at = (s, near = 0) => Bring.splitFolderName(s, near, now);
  assert.deepEqual(at('261222 첫눈'), { at: noonOf(2026, 12, 22), text: '첫눈' });
  assert.deepEqual(at('2025-03-09 봄 무대'), { at: noonOf(2025, 3, 9), text: '봄 무대' });
  assert.deepEqual(at('1406여름'), { at: noonOf(2014, 6, 1), text: '여름' });
  assert.deepEqual(at('1010 생일', noonOf(2025, 9, 1)), { at: noonOf(2025, 10, 10), text: '생일' }, '날짜를 아는 폴더 안의 네 자리는 월일');
  assert.deepEqual(at('0105', noonOf(2025, 12, 20)), { at: noonOf(2026, 1, 5), text: '0105' }, '해를 넘긴 월일 · 남은 말이 없으면 이름 그대로');
  for (const name of ['웃음', '20260231 없는 날', '991399', '300101 앞날', '100만 뷰']) assert.deepEqual(at(name), { at: 0, text: name });
});

test('#3094 크롬·엣지·파이어폭스 파일을 묶음으로 나누고, 브라우저의 맨 바깥 폴더는 묶음으로 세지 않는다', () => {
  for (const name of ['chrome', 'edge', 'firefox']) {
    const got = Bring.readBookmarks(fixture(name), { now: NOW }), groups = Bring.groupRows(got.rows, { now: +NOW });
    assert.ok(got.ok && got.rows.length > 1, name);
    assert.equal(groups.reduce((n, g) => n + g.rows.length, 0), got.rows.length, name + ': 빠지거나 겹치는 영상이 없다');
    assert.equal(groups.some((g) => /^(북마크바|즐겨찾기 모음|북마크 도구 모음)$/.test(g.text) && g.rows.some((r) => r.path.length > 1)), false, name);
  }
  const a = (href, title) => `<DT><A HREF="${href}" ADD_DATE="1764600000">${title}</A>\n`;
  const mixed = Bring.readBookmarks(fileOf(a('https://www.tiktok.com/@x/video/7300000000000000001', '틱톡') + a('https://example.com/secret', '다른 곳') + a('https://youtu.be/BRINGv00001', '하나') + a('https://www.youtube.com/watch?v=BRINGv00001', '또 하나')), { now: NOW });
  // #791: 틱톡도 담을 줄로 남는다. 영상 번호는 19자리 글자 그대로다.
  assert.deepEqual([mixed.rows.length, mixed.tiktok, mixed.same], [2, 1, 1]);
  assert.deepEqual([mixed.rows[0].tik.videoId, mixed.rows[0].video.url, mixed.rows[1].id], ['7300000000000000001', 'https://www.tiktok.com/@x/video/7300000000000000001', 'BRINGv00001']);
  assert.equal(/example\.com/.test(JSON.stringify(mixed.rows)), false, '담을 수 없는 주소는 읽은 자리에서 버린다');
  assert.equal(Bring.readBookmarks('<html></html>').reason, 'not');
});

test('#3094 이어 담을 트리: 겹치는 영상으로 찾고, 나눠 담은 트리는 마지막 것에, 우연히 하나 겹친 트리에는 잇지 않는다', () => {
  const rows = Array.from({ length: 100 }, (_, i) => bringRow(i)), [g] = Bring.groupRows(rows), kin = (trees, group = g) => Bring.kinTree(group, Bring.indexTrees(trees))?.key;
  assert.equal(kin([bringTree('a', '아무 이름', rows.slice(0, 90))]), 'a');
  assert.equal(kin([bringTree('a', '웃음 1', rows.slice(0, 30)), bringTree('b', '웃음 2', rows.slice(30, 60)), bringTree('c', '웃음 3', rows.slice(60, 70))]), 'c');
  assert.equal(kin([bringTree('a', '다른 트리', [rows[0], ...Array.from({ length: 9 }, (_, i) => bringRow(900 + i))])]), undefined);
  assert.equal(kin([bringTree('p', '웃음', rows, 'play')]), undefined, '놀이 트리에는 잇지 않는다');
  const [one] = Bring.groupRows([bringRow(7)]);
  assert.equal(kin([bringTree('a', '웃음', [bringRow(7)])], one), 'a', '영상이 하나뿐인 묶음도 이름이 같으면 같은 트리');
});

test('#3094 할 일: 이어 담기는 없는 것만, 같은 이름의 트리는 두 번 만들지 않는다', () => {
  const rows = Array.from({ length: 12 }, (_, i) => bringRow(i)), [g] = Bring.groupRows(rows), tree = bringTree('a', '웃음', rows.slice(0, 10));
  const more = Bring.planJobs({ picks: [allOf(g, tree)], trees: [tree] });
  assert.deepEqual(more.map((j) => [j.name, j.more?.key, j.items.map((x) => x.row.id), j.items.map((x) => x.memo).join('')]), [['웃음', 'a', [rows[10].id, rows[11].id], '']]);
  assert.deepEqual(Bring.planJobs({ picks: [allOf(g)], trees: [tree] }).map((j) => [j.name, j.items.length]), [['웃음 2', 12]], '따로 담으면 이름을 나눈다');
  const two = Bring.groupRows([bringRow(1, ['바깥 하나', '웃음']), bringRow(2, ['바깥 둘', '웃음'])]).map((x) => ({ ...x, text: '웃음' }));
  assert.deepEqual(Bring.planJobs({ picks: two.map((x) => allOf(x)) }).map((j) => j.name), ['웃음', '웃음 2']);
  const cut = Bring.planJobs({ picks: [allOf(g)], way: 'cut', per: 5, name: '모음', words: false });
  assert.deepEqual(cut.map((j) => [j.name, j.items.length]), [['모음 1', 5], ['모음 2', 5], ['모음 3', 2]]);
  assert.equal(cut.flatMap((j) => j.items).some((x) => x.memo), false, '메모 끄기');
});

test('#3094 나눠 보내기: 한도에 걸리면 기다렸다 잇고, 다른 기기가 먼저 저장하면 다시 읽어 붙이고, 끊기면 멈춘 자리부터 겹치지 않게 잇는다', async () => {
  const domain = await import('../public/v41/domain.mjs');
  const rows = Array.from({ length: 1200 }, (_, i) => bringRow(i)), [g] = Bring.groupRows(rows);
  const { parts, notes, lost } = await Bring.buildTrees(Bring.planJobs({ picks: [allOf(g)] }), { domain });
  const steps = Bring.cutSteps(parts), state = { revision: 3, trees: [] }, plan = [], waits = [], seen = [];
  const reply = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers });
  const fetcher = async (path, { method, body } = {}) => {
    if (path.includes('tree-extras')) return reply(200, { imported: Object.keys(JSON.parse(body).trees || {}) });
    if (method === 'GET') return reply(200, { revision: state.revision, subject: 'me', state: { trees: structuredClone(state.trees) } });
    const next = plan.shift(), sent = JSON.parse(body);
    seen.push(sent.trees.upsert[0].moments.length);
    if (next === 429) return reply(429, {}, { 'retry-after': '7' });
    if (next === 'conflict') { state.revision += 1; return reply(409, { error: { code: 'revision_conflict' } }); }
    if (next === 'cut') throw new TypeError('offline');
    if (sent.expectedRevision !== state.revision) return reply(409, { error: { code: 'revision_conflict' } });
    state.trees = [...state.trees.filter((t) => t.id !== sent.trees.upsert[0].id), ...sent.trees.upsert]; state.revision += 1;
    if (next === 'lost') throw new TypeError('answer lost');   // 저장은 됐는데 답을 못 받은 경우
    return reply(200, { revision: state.revision });
  };
  const saver = Bring.createSaver({ steps, notes, fetcher, sleep: async (ms) => { waits.push(ms); } });
  plan.push(429, 'conflict', null, 'lost', 'cut', 'cut', 'cut');
  await assert.rejects(saver.run());
  assert.deepEqual([lost, steps.length, saver.saved, state.trees[0].moments.length], [0, 3, 500, 1000], '화면에는 확인된 것까지만 말한다');
  assert.equal(waits[0], 7000, '서버가 말한 만큼 기다린다');
  await saver.run();
  const [tree] = state.trees;
  assert.deepEqual([saver.saved, state.trees.length, tree.moments.length, new Set(tree.moments.map((m) => m.url)).size], [1200, 1, 1200, 1200]);
  assert.equal(tree.moments.filter((m) => m.parentId === null).length, 1);
  assert.ok(tree.moments.every((m) => m.importedFrom === 'bookmark' && m.date === '2026-11-01'), '북마크한 날과 출처를 지킨다');
  validateState({ version: 1, trees: state.trees, prefs: {} });
});

// ---------- #3063 5.1 북마크 가져오기: 여러 줄 붙여넣기 · 나눠 보기(화면 없는 셈) · 그만두기 ----------
const pasteUrl = (n) => 'https://www.youtube.com/watch?v=PASTE' + String(n).padStart(6, '0');

test('#3063 붙여넣기: 한 줄에 하나·글 사이 주소를 찾고, 같은 영상은 한 번, 못 읽은 줄을 세고, 1,000줄도 빠르게 읽는다', () => {
  const text = [
    pasteUrl(1),
    '이 영상 봐 ' + pasteUrl(2) + ' 진짜 좋아',
    pasteUrl(1),
    'https://youtu.be/PASTE000003?t=10',
    '유튜브가 아닌 줄',
    'https://example.com/watch?v=PASTE00004',
    'https://www.youtube.com/playlist?list=PLfake',
    '  ',
    ''
  ].join('\n');
  const now = new Date(2026, 11, 22, 12, 0, 0);
  const got = Bring.readPasted(text, { now });
  assert.deepEqual(got.rows.map((r) => r.id), ['PASTE000001', 'PASTE000002', 'PASTE000003']);
  assert.deepEqual([got.ok, got.missed, got.same, got.rows.every((r) => r.video.dated === false && r.title === '')], [true, 3, 1, true], '못 읽은 줄 3(글·다른 주소·재생목록), 같은 영상 1');
  const groups = Bring.groupRows(got.rows, { noFolder: '붙여 넣은 영상', now: +now });
  assert.deepEqual(groups.map((g) => [g.text, g.rows.length]), [['붙여 넣은 영상', 3]]);
  const none = Bring.readPasted('그냥 글\nhttps://example.com');
  assert.deepEqual([none.ok, none.rows.length, none.missed], [false, 0, 2]);
  const lines = Array.from({ length: 1000 }, (_, i) => pasteUrl(100 + i));
  const began = performance.now();
  const many = Bring.readPasted(lines.join('\n'), { now });
  const took = performance.now() - began;
  assert.equal(many.rows.length, 1000, '1,000줄 모두 읽는다');
  assert.ok(took < 1000, '1,000줄 붙여넣기 ' + Math.round(took) + 'ms');
});

test('#3063 나눠 보기: 폴더별·분야별·낱말별·해마다, 제목 글자로 나누고, 어디에도 안 든 줄은 그 밖에, 합은 처음 수와 같다', () => {
  const year = (y) => y + '년';
  const mk = (n, title, path, at) => ({ ...bringRow(n, path, at), title });
  const rows = [
    ...Array.from({ length: 6 }, (_, i) => mk(i, '무대 직캠 ' + i, ['무대'], noonOf(2024, 5, 1) + i * 1000)),
    ...Array.from({ length: 5 }, (_, i) => mk(10 + i, '웃긴 예능 ' + i, ['예능'], noonOf(2025, 5, 1) + i * 1000)),
    ...Array.from({ length: 4 }, (_, i) => mk(20 + i, '봄날 무대 ' + i, ['봄'], 0)),
    ...Array.from({ length: 4 }, (_, i) => mk(30 + i, '봄날 노래 ' + i, ['노래'], noonOf(2023, 5, 1) + i * 1000)),
    ...Array.from({ length: 3 }, (_, i) => mk(40 + i, 'zzz ' + i, ['직캠'], noonOf(2023, 6, 1) + i * 1000)),
    mk(50, 'ㅁㅁㅁ', ['밖'], noonOf(2024, 7, 1)),
  ];
  const labels = { stage: '무대 · 직캠', fun: '예능 · 웃긴 영상', music: '노래 · 뮤비' };
  const now = noonOf(2026, 12, 22);
  for (const by of ['folder', 'field', 'word', 'year']) {
    const groups = Bring.splitGroups(rows, { by, rest: '그 밖에', labels, year, noFolder: '폴더 밖', now });
    assert.equal(groups.reduce((n, g) => n + g.rows.length, 0), rows.length, by + ': 합이 처음 수와 같다');
    assert.equal(new Set(groups.flatMap((g) => g.rows.map((r) => r.id))).size, rows.length, by + ': 겹치는 줄이 없다');
    assert.equal(new Set(groups.map((g) => g.key)).size, groups.length, by + ': 열쇠가 겹치지 않는다');
    if (by !== 'folder') assert.equal(groups.at(-1).text, '그 밖에', by + ': 그 밖에는 맨 끝');
  }
  const field = Bring.splitGroups(rows, { by: 'field', rest: '그 밖에', labels, now });
  assert.deepEqual(field.map((g) => [g.field, g.text, g.rows.length]), [['stage', '무대 · 직캠', 10], ['fun', '예능 · 웃긴 영상', 5], ['music', '노래 · 뮤비', 4], [undefined, '그 밖에', 4]], '분야는 제목 글자로만: 폴더 이름 직캠은 분야를 정하지 않는다');
  const word = Bring.splitGroups(rows, { by: 'word', rest: '그 밖에', now });
  assert.deepEqual(word.map((g) => [g.text, g.rows.length]), [['봄날', 8], ['웃긴', 5], ['zzz', 3], ['그 밖에', 7]], '낱말도 제목 글자로만: 흔한 말 무대는 빼고');
  const yearly = Bring.splitGroups(rows, { by: 'year', rest: '그 밖에', year, now });
  assert.deepEqual(yearly.map((g) => [g.text, g.rows.length]), [['2025년', 5], ['2024년', 7], ['2023년', 7], ['그 밖에', 4]], '해마다: 날짜 없는 줄은 그 밖에');
});

test('#3063 그만두기: 지금 차례까지 담고 멈추며, 이미 담은 수를 지키고, 다시 담으면 남은 것만 담는다', async () => {
  const domain = await import('../public/v41/domain.mjs');
  const rows = Array.from({ length: 12 }, (_, i) => bringRow(i)), [g] = Bring.groupRows(rows);
  const { parts, notes } = await Bring.buildTrees(Bring.planJobs({ picks: [allOf(g)], way: 'cut', per: 5, name: '그만두기', words: false }), { domain });
  const steps = Bring.cutSteps(parts, 5);
  let revision = 1, saver;
  const state = { trees: [] };
  const fetcher = async (path, { method, body } = {}) => {
    const reply = (status, data) => new Response(JSON.stringify(data), { status });
    if (path.includes('tree-extras')) return reply(200, { imported: Object.keys(JSON.parse(body).trees || {}) });
    if (method === 'GET') return reply(200, { revision, subject: 'me', state: { trees: structuredClone(state.trees) } });
    const sent = JSON.parse(body), tree = sent.trees.upsert[0];
    state.trees = [...state.trees.filter((t) => t.id !== tree.id), tree]; revision += 1;
    if (revision === 2) saver.stop();
    return reply(200, { revision });
  };
  const seen = [];
  saver = Bring.createSaver({ steps, notes, fetcher, onStep: (a, b) => seen.push([a, b]) });
  await saver.run();
  assert.deepEqual([saver.saved, saver.halted, state.trees.length, state.trees[0].moments.length], [5, true, 1, 5], '첫 차례까지 담고 멈춘다');
  await saver.run();
  assert.deepEqual([saver.saved, saver.halted, state.trees.length, state.trees.reduce((n, t) => n + t.moments.length, 0)], [12, false, 3, 12], '다시 담으면 남은 것만 담는다');
  assert.deepEqual(seen, [[5, 12], [10, 12], [12, 12]]);
});
