// #3115 5.1 내 메뉴 추가: 운영 공지·내 의견·공개 아이디·프로필의 규칙(화면 없이).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  NOTICE_SEEN_KEY, NOTICE_DISMISSED_KEY, REPLY_SEEN_KEY,
  readIds, writeIds, readSeenReplies, writeSeenReplies, unreadReplyCount, chooseBanner,
  bioLength, handleErrorKey, profileErrorKey
} from '../public/v51/me51-core.mjs';

function memoryStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem(key) { return map.has(key) ? map.get(key) : null; },
    setItem(key, value) { map.set(key, String(value)); },
    dump() { return Object.fromEntries(map); }
  };
}

test('#3115 운영 공지 기기 저장: 4.1 과 같은 열쇠에 중복 없이 글자로 남기고, 깨진 값은 빈 목록', () => {
  assert.equal(NOTICE_SEEN_KEY, 'lt41.notices.seen');
  assert.equal(NOTICE_DISMISSED_KEY, 'lt41.notices.dismissed');
  const store = memoryStorage();
  writeIds(store, NOTICE_SEEN_KEY, [1, '1', 'notice-b', null]);
  assert.equal(store.getItem(NOTICE_SEEN_KEY), '["1","notice-b","null"]');
  writeIds(store, NOTICE_DISMISSED_KEY, ['n1']);
  assert.deepEqual(readIds(store, NOTICE_DISMISSED_KEY), ['n1']);
  assert.deepEqual(readIds(memoryStorage({ [NOTICE_SEEN_KEY]: '{broken' }), NOTICE_SEEN_KEY), []);
  assert.deepEqual(readIds(null, NOTICE_SEEN_KEY), []);
});

test('#3115 띠 고르기: 닫은 공지는 빼고 중요도·게시 시각 순(4.1 chooseBanner 와 같다)', () => {
  const active = [
    { id: 'info-old', priority: 'info', publishedAt: '2026-12-01T00:00:00Z' },
    { id: 'important-new', priority: 'important', publishedAt: '2026-12-03T00:00:00Z' },
    { id: 'important-old', priority: 'important', publishedAt: '2026-12-02T00:00:00Z' },
    { id: 'critical', priority: 'critical', publishedAt: '2026-12-01T00:00:00Z' }
  ];
  assert.equal(chooseBanner(active, []).id, 'critical');
  assert.equal(chooseBanner(active, ['critical']).id, 'important-new');
  assert.equal(chooseBanner(active, ['critical', 'important-new']).id, 'important-old');
  assert.equal(chooseBanner(active, ['critical', 'important-new', 'important-old']).id, 'info-old');
  assert.equal(chooseBanner(active, active.map((x) => x.id)), null);
  assert.equal(chooseBanner(null, []), null);
});

test('#3115 내 의견 안 읽은 답 수: 운영 답변(내 덧붙임 제외) 가운데 본 적 없는 것만 센다', () => {
  const posts = [
    { id: 1, replies: [{ id: 10, mine: false }, { id: 11, mine: true }, { id: 12, mine: false }] },
    { id: 2, kind: 'journal', replies: [] },
    { id: 3, replies: [{ id: 13, mine: false }] }
  ];
  assert.equal(unreadReplyCount(posts, new Set()), 3);
  assert.equal(unreadReplyCount(posts, new Set([10, 13])), 1);
  assert.equal(unreadReplyCount(posts, [10, 12, 13]), 0);
  assert.equal(unreadReplyCount(null, []), 0);
});

test('#3115 본 답 id 저장: 4.1 과 같은 열쇠·정수만·마지막 500개', () => {
  assert.equal(REPLY_SEEN_KEY, 'lt41.replySeen');
  const store = memoryStorage({ [REPLY_SEEN_KEY]: '[1,"2",3,null,4]' });
  assert.deepEqual([...readSeenReplies(store)], [1, 3, 4]);
  const many = Array.from({ length: 520 }, (_, i) => i + 1);
  writeSeenReplies(store, new Set(many));
  const kept = [...readSeenReplies(store)];
  assert.equal(kept.length, 500);
  assert.deepEqual([kept[0], kept.at(-1)], [21, 520]);
  assert.deepEqual([...readSeenReplies(memoryStorage({ [REPLY_SEEN_KEY]: '{broken' }))], []);
});

test('#3115 한마디 글자 수: 앞뒤 공백을 빼고 코드 포인트로 센다', () => {
  assert.equal(bioLength('  안녕하세요  '), 5);
  assert.equal(bioLength('😀'.repeat(60)), 60, '이모지는 두 코드 유닛이어도 한 글자');
  assert.equal(bioLength(''), 0);
});

test('#3115 공개 아이디 오류 문구 갈래: 4.1·서버와 같은 코드를 같은 말로 바꾼다', () => {
  assert.equal(handleErrorKey({ status: 400, code: 'handle_required' }), 'me51_handle_required');
  assert.equal(handleErrorKey({ status: 400, code: 'handle_invalid' }), 'me51_handle_invalid');
  assert.equal(handleErrorKey({ status: 400, code: 'handle_reserved' }), 'me51_handle_reserved');
  assert.equal(handleErrorKey({ status: 409, code: 'handle_taken' }), 'me51_handle_taken');
  assert.equal(handleErrorKey({ status: 429, code: 'handle_change_too_soon' }), 'me51_handle_cooldown');
  assert.equal(handleErrorKey({ status: 401, code: 'unauthenticated' }), 'me51_handle_login');
  assert.equal(handleErrorKey({ status: 0, code: 'offline' }), 'me51_handle_offline');
  assert.equal(handleErrorKey({ status: 500, code: 'x' }), 'me51_handle_fail');
});

test('#3115 프로필 오류 문구 갈래: 4.1 peopleProfileErrorKey 와 같은 갈래', () => {
  assert.equal(profileErrorKey({ status: 400, code: 'profile_bio_too_long' }), 'me51_prof_bio_too_long');
  assert.equal(profileErrorKey({ status: 400, code: 'profile_bio_newline' }), 'me51_prof_bio_newline');
  assert.equal(profileErrorKey({ status: 400, code: 'profile_bio_contact' }), 'me51_prof_bio_contact');
  assert.equal(profileErrorKey({ status: 400, code: 'profile_tree_not_public' }), 'me51_prof_tree_not_public');
  assert.equal(profileErrorKey({ status: 400, code: 'profile_tree_invalid' }), 'me51_prof_tree_not_public');
  assert.equal(profileErrorKey({ status: 403, code: 'member_write_restricted' }), 'me51_prof_restricted');
  assert.equal(profileErrorKey({ status: 503, code: 'profile_unavailable' }), 'me51_prof_unavailable');
  assert.equal(profileErrorKey({ status: 401, code: 'unauthenticated' }), 'me51_prof_login');
  assert.equal(profileErrorKey({ status: 429, code: 'rate_limited' }), 'me51_prof_too_fast');
  assert.equal(profileErrorKey({ status: 500, code: 'x' }), 'me51_prof_save_fail');
});

test('#3115 새 문구는 ko.js 에만 있고, 공개 아이디·프로필 안내에 바뀐 값이 보이는 곳을 적는다', async () => {
  await import('../public/v5/limone/lang/ko.js');
  const ko = globalThis.LANG;
  for (const key of ['me51_op_notice', 'me51_op_posts', 'me51_op_handle', 'me51_op_profile', 'me51_handle_saved', 'me51_prof_saved', 'me51_posts_delete_confirm']) {
    assert.equal(typeof ko[key], 'string');
    assert.ok(ko[key].length > 0, key);
  }
  assert.ok(ko.me51_handle_note.includes('/lovee?n=') && ko.me51_handle_note.includes('사람 카드'), '공개 아이디가 보이는 곳');
  assert.ok(ko.me51_prof_note.includes('/lovee?n=') && ko.me51_prof_note.includes('사람 카드'), '한마디·대표 트리가 보이는 곳');
  for (const [key, value] of Object.entries(ko)) {
    if (!key.startsWith('me51_')) continue;
    assert.equal(/지우/.test(value), false, key + ': 공개 문구는 삭제를 쓴다');
    assert.equal(/[\u4E00-\u9FFF]/.test(value), false, key + ': 한자 없음');
  }
  const core = await readFile(new URL('../public/v51/me51-core.mjs', import.meta.url), 'utf8');
  const code = core.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.equal(/[\uAC00-\uD7A3]/.test(code), false, '규칙 파일에는 한글 문장을 박지 않는다');
});

test('#3115 5.1 껍데기는 새 CSS·모듈을 절대 경로로 싣고, mymenu 는 새 파일을 조금만 부른다', async () => {
  const html = await readFile(new URL('../public/v51/index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('<link rel="stylesheet" href="/v51/me51.css">'));
  assert.ok(html.includes('<script type="module" src="/v51/me51.js"></script>'));
  const menu = await readFile(new URL('../public/v51/mymenu.js', import.meta.url), 'utf8');
  assert.ok(menu.includes('Me51.menu()'));
  assert.ok(menu.includes('ext.pages'));
  assert.ok(menu.includes('go(k'));
});
