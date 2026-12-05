// 운영 점검: 공개 목록에 실제로 지워진(또는 가짜 주소) 영상이 있으면 i.ytimg.com 썸네일이 404를 낸다.
// 그 줄만 '알려진 것'으로 세고(대체 그림 확인), 다른 404·페이지 오류는 그대로 실패로 세는지 고정한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createConsoleReport, isIgnorableConsoleError, isYoutubeThumbnail404 } from '../tools/postdeploy/console-report.mjs';
import { summarizeThumbnailFallback } from '../tools/postdeploy/thumbnail-fallback.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const PROD = 'https://lovetree-4-0.pages.dev/v41/';
const THUMB = (name) => `https://i.ytimg.com/vi/abcdefghijk/${name}.jpg`;
const load404 = (url) => ['Failed to load resource: the server responded with a status of 404 ()', url];

test('i.ytimg.com 썸네일 404만 알려진 줄로 알아본다', () => {
  assert.equal(isYoutubeThumbnail404(...load404(THUMB('hqdefault'))), true);
  assert.equal(isYoutubeThumbnail404(...load404(THUMB('mqdefault'))), true);
  assert.equal(isYoutubeThumbnail404(...load404('https://img.youtube.com/vi/abcdefghijk/hqdefault.jpg')), false, '다른 호스트는 알려진 줄이 아니다');
  assert.equal(isYoutubeThumbnail404(...load404('https://i.ytimg.com/logo.png')), false, '/vi/ 경로가 아니면 썸네일이 아니다');
  assert.equal(isYoutubeThumbnail404('Failed to load resource: the server responded with a status of 500 ()', THUMB('hqdefault')), false, '404가 아니면 실패다');
  assert.equal(isYoutubeThumbnail404('Failed to load resource: the server responded with a status of 403 ()', THUMB('hqdefault')), false, '403은 알려진 줄이 아니다');
  assert.equal(isYoutubeThumbnail404('Uncaught ReferenceError: x is not defined', THUMB('hqdefault')), false, '자원 로드 실패가 아니면 실패다');
  assert.equal(isIgnorableConsoleError(...load404(THUMB('hqdefault'))), false, '기존 무시 목록에 슬며시 넣지 않았다');
});

test('썸네일 404만 있으면 콘솔 검사는 통과하고 개수를 따로 남긴다', () => {
  const trace = createConsoleReport();
  trace.setStage('공개 목록과 반응 확인');
  trace.capture('error', ...load404(THUMB('hqdefault')), PROD);
  trace.capture('error', ...load404(THUMB('mqdefault')), PROD);
  const summary = trace.summarize(PROD);
  assert.equal(summary.status, 'pass');
  assert.equal(summary.detail, '콘솔 오류 0 (무시 0건, 썸네일 404 2건)');
  assert.equal(summary.data.thumbnail404Count, 2);
  assert.deepEqual(summary.data.consoleErrors, []);
  assert.equal(summary.data.consoleThumbnail404.length, 2);
  assert.match(summary.data.consoleThumbnail404[0], /^Failed to load resource: the server responded with a status of 404/);
});

test('썸네일 404가 아닌 콘솔 오류·페이지 오류는 그대로 실패다', () => {
  const trace = createConsoleReport();
  trace.capture('error', ...load404(THUMB('hqdefault')), PROD);
  trace.capture('error', ...load404('https://lovetree-4-0.pages.dev/v41/app.js'), PROD);
  trace.capture('pageerror', 'Uncaught ReferenceError: x is not defined', '', PROD);
  const summary = trace.summarize(PROD);
  assert.equal(summary.status, 'fail');
  assert.equal(summary.detail, '콘솔 1건 / 페이지 오류 1건');
  assert.equal(summary.data.thumbnail404Count, 1);
  assert.equal(summary.data.consoleErrors.length, 1, '썸네일 404는 실패 목록에 넣지 않는다');
  assert.equal(summary.report.failures.length, 2);
});

test('보이는 빈 칸이 없으면 경고(개수 기록), 빈 칸·확인 실패는 실패다', () => {
  const ok = summarizeThumbnailFallback(2, { failedImages: 2, shown: 2, fallbackVisible: 2, blanks: [] });
  assert.equal(ok.status, 'warn');
  assert.equal(ok.fallbackOk, true);
  assert.equal(ok.data.count, 2);
  assert.match(ok.detail, /썸네일 404 2건 — 보이는 빈 칸 0/);

  const blank = summarizeThumbnailFallback(1, { failedImages: 1, shown: 1, fallbackVisible: 0, blanks: ['/vi/abcdefghijk/hqdefault.jpg'] });
  assert.equal(blank.status, 'fail');
  assert.equal(blank.fallbackOk, false);
  assert.match(blank.detail, /빈 칸 1곳/);

  const offscreen = summarizeThumbnailFallback(2, { failedImages: 2, shown: 0, fallbackVisible: 0, blanks: [] });
  assert.equal(offscreen.status, 'warn', '실패한 썸네일이 화면에 보이지 않으면 빈 칸이 아니다(다른 화면·미리 고르는 후보)');
  assert.match(offscreen.detail, /화면에 보인 0장/);

  const broken = summarizeThumbnailFallback(1, { error: 'evaluate 실패' });
  assert.equal(broken.status, 'fail');
  assert.match(broken.detail, /확인 실패\(evaluate 실패\)/);
});

test('postdeploy는 썸네일 404를 따로 기록하고, 확인된 경고만 --strict에서 남긴다', () => {
  const source = [read('../tools/postdeploy/postdeploy.mjs'), read('../tools/postdeploy/console-wire.mjs')].join('\n');
  assert.match(source, /if \(consoleCheck\.data\.thumbnail404Count > 0\)/);
  assert.match(source, /record\('thumbnail-404', 'console', verdict\.status, verdict\.detail, verdict\.data\)/);
  assert.match(source, /await browserConsole\.awaitThumbnailProbe\(\)/);
  assert.match(source, /check\.id === 'thumbnail-404' && check\.data\?\.fallbackOk === true/, '확인된 썸네일 404만 --strict에서 경고로 남는다');
  assert.match(source, /isYoutubeThumbnail404\(message\.text\(\), source\)/, '수집하는 그 자리에서 알려진 줄인지 본다');
  assert.match(source, /probeThumbnailFallback\(page, thumbnailUrls\)/, '404가 난 그 주소들로 화면을 잰다');
  const probeSource = read('../tools/postdeploy/thumbnail-fallback.mjs');
  assert.match(probeSource, /frame\.evaluate\(PROBE_THUMBNAIL_FALLBACK, urls\)/, '안쪽 화면(iframe)까지 함께 잰다');
  assert.match(probeSource, /box\.bottom > 0 && box\.top < innerHeight/, '화면에 보이는지(보이는 빈 칸)를 잰다');
});
