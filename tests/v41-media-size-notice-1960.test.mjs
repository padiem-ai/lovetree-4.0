// #1960: 화면이 손님께 보여 주는 파일 크기 안내가 서버 상한과 같은 바이트를 가리키는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  IMAGE_LIMIT_BYTES, MEDIA_LIMIT_BYTES, MEDIA_QUOTA_BYTES, MEDIA_MAX_ITEMS,
  IMAGE_LIMIT_LABEL, MEDIA_LIMIT_LABEL, MEDIA_QUOTA_LABEL,
  SIZE_PROBLEM, MEDIA_SIZE_MESSAGE, MEDIA_NOTE_KEEP, MEDIA_NOTE_LIMIT,
  mediaUsageText, mediaUsageRange, mediaNoteKeep, MEDIA_NOTE_KEEP_UNLIMITED
} from '../public/v41/media-limits.mjs';
import {
  IMAGE_LIMIT_BYTES as SERVER_IMAGE_LIMIT_BYTES,
  MAX_MEDIA_BYTES as SERVER_MAX_MEDIA_BYTES,
  MEDIA_QUOTA_BYTES as SERVER_QUOTA_BYTES,
  MEDIA_MAX_ITEMS as SERVER_MAX_ITEMS,
  MEDIA_SIZE_MESSAGE as SERVER_SIZE_MESSAGE
} from '../server/private-media.js';

const read = file => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

test('#1960 서버 상한과 화면 정본이 같은 바이트다', () => {
  assert.equal(SERVER_IMAGE_LIMIT_BYTES, 4 * 1024 * 1024, '서버 사진 상한');
  assert.equal(SERVER_MAX_MEDIA_BYTES, 8 * 1024 * 1024, '서버 영상 상한');
  assert.equal(IMAGE_LIMIT_BYTES, SERVER_IMAGE_LIMIT_BYTES, '사진 상한이 서버와 같다');
  assert.equal(MEDIA_LIMIT_BYTES, SERVER_MAX_MEDIA_BYTES, '영상 상한이 서버와 같다');
  assert.equal(MEDIA_QUOTA_BYTES, 100 * 1024 * 1024, '보관 한도 100MB');
  assert.equal(MEDIA_MAX_ITEMS, 200, '보관 개수 200');
});

test('#1960 안내 숫자는 1024 기준 MB로 적고 서버 바이트와 어긋나지 않는다', () => {
  assert.equal(IMAGE_LIMIT_LABEL, '4MB');
  assert.equal(MEDIA_LIMIT_LABEL, '8MB');
  assert.equal(MEDIA_QUOTA_LABEL, '100MB');
  assert.ok(SIZE_PROBLEM.includes('(4MB)') && SIZE_PROBLEM.includes('(8MB)'), SIZE_PROBLEM);
  assert.ok(MEDIA_SIZE_MESSAGE.includes('4MB') && MEDIA_SIZE_MESSAGE.includes('8MB'), MEDIA_SIZE_MESSAGE);
  assert.ok(MEDIA_NOTE_KEEP.includes('4MB') && MEDIA_NOTE_KEEP.includes('100MB'), MEDIA_NOTE_KEEP);
  assert.ok(MEDIA_NOTE_KEEP.includes('200개'), MEDIA_NOTE_KEEP);
  assert.ok(MEDIA_NOTE_LIMIT.includes('4MB') && MEDIA_NOTE_LIMIT.includes('8MB'), MEDIA_NOTE_LIMIT);
  for (const text of [SIZE_PROBLEM, MEDIA_SIZE_MESSAGE, MEDIA_NOTE_KEEP, MEDIA_NOTE_LIMIT]) {
    assert.ok(!text.includes('4.2') && !text.includes('8.4') && !text.includes('105'), text);
  }
});

test('#1960 사용량 표기도 같은 규칙으로 100MB를 적는다', () => {
  assert.equal(mediaUsageText(0, MEDIA_QUOTA_BYTES, 0, MEDIA_MAX_ITEMS), '0 MB / 100 MB 사용 · 0 / 200개');
  assert.equal(mediaUsageRange(0, MEDIA_QUOTA_BYTES, 0, MEDIA_MAX_ITEMS), '0 / 100 MB · 0 / 200개');
});

test('#1960 서버 보관 한도·개수·문구도 화면 정본과 같다', () => {
  assert.equal(SERVER_QUOTA_BYTES, MEDIA_QUOTA_BYTES, '보관 한도가 같다');
  assert.equal(SERVER_MAX_ITEMS, MEDIA_MAX_ITEMS, '보관 개수가 같다');
  assert.equal(SERVER_SIZE_MESSAGE, MEDIA_SIZE_MESSAGE, '413 문구가 같다');
  const source = read('server/private-media.js');
  assert.ok(!source.includes('4MiB') && !source.includes('8MiB'));
});

test('#1960 서버는 화면 정본을 불러오지 않는다 — 묶음에 public/v41 이 빠져도 서버가 켜진다', () => {
  const source = read('server/private-media.js');
  assert.ok(!/^\s*import\b[^\n]*media-limits\.mjs/m.test(source), '서버가 public/v41/media-limits.mjs 를 부르지 않는다');
});

test('#1960 화면 두 곳이 정본에서 값을 가져오고 1000 기준 계산을 쓰지 않는다', () => {
  const upload = read('public/v41/private-upload.mjs');
  const settings = read('public/v41/shell/settings.mjs');
  assert.ok(upload.includes("from './media-limits.mjs'"));
  assert.ok(settings.includes("from '../media-limits.mjs'"));
  assert.ok(upload.includes('IMAGE_LIMIT_BYTES') && upload.includes('MEDIA_LIMIT_BYTES'));
  assert.ok(!upload.includes('*1024*1024'));
  assert.ok(!upload.includes('4.2MB') && !upload.includes('8.4MB') && !upload.includes('105MB'));
  assert.ok(!settings.includes('/1000000'));
});

// #2528: 서버가 한도를 비워 알린 회원(무제한)에게는 한도 없음으로 적고, 파일 하나의 크기 안내는 그대로다.
test('#2528 한도를 비워 알리면 사용량은 한도 없음으로 적고, 보관 안내에서 개수·용량 한도 말을 뺀다', () => {
  assert.equal(mediaUsageText(5 * 1024 * 1024, null, 3, null), '5 MB 사용 · 3개 · 한도 없음');
  assert.equal(mediaUsageRange(5 * 1024 * 1024, null, 3, null), '5 MB · 3개 · 한도 없음');
  assert.equal(mediaUsageText(0, MEDIA_QUOTA_BYTES, 0, MEDIA_MAX_ITEMS), '0 MB / 100 MB 사용 · 0 / 200개', '일반 회원 표기는 그대로다');
  assert.equal(mediaNoteKeep(false), MEDIA_NOTE_KEEP);
  assert.equal(mediaNoteKeep(true), MEDIA_NOTE_KEEP_UNLIMITED);
  assert.ok(MEDIA_NOTE_KEEP.includes(MEDIA_QUOTA_LABEL) && !MEDIA_NOTE_KEEP_UNLIMITED.includes(MEDIA_QUOTA_LABEL) && !MEDIA_NOTE_KEEP_UNLIMITED.includes(String(MEDIA_MAX_ITEMS)));
  assert.ok(MEDIA_NOTE_KEEP_UNLIMITED.includes(IMAGE_LIMIT_LABEL), '사진 한 장의 크기 안내는 남는다');
});
