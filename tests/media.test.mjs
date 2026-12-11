import test from 'node:test';
import {readFileSync, readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import { parseTimeToSeconds, formatStart, parseMomentLink, describeLinkForField, mediaLinkView, UNRECOGNIZED_NOTE } from '../src/media.js';

test('시간 파싱은 러브버드 검증된 표를 그대로 쓴다', () => {
  assert.equal(parseTimeToSeconds('83'), 83);
  assert.equal(parseTimeToSeconds('1:23'), 83);
  assert.equal(parseTimeToSeconds('1m23s'), 83);
  assert.equal(parseTimeToSeconds('1:02:03'), 3723);
  assert.equal(parseTimeToSeconds('30초'), 30);
  assert.equal(parseTimeToSeconds('2분'), 120);
  assert.equal(parseTimeToSeconds('invalid'), null);
  assert.equal(parseTimeToSeconds('0'), null);
  assert.equal(parseTimeToSeconds('-5'), null);
  assert.equal(parseTimeToSeconds(''), null);
  assert.equal(parseTimeToSeconds('13시간'), null); // 12시간 상한 밖
});

test('시각 표기는 m:ss / h:mm:ss', () => {
  assert.equal(formatStart(83), '1:23');
  assert.equal(formatStart(3723), '1:02:03');
  assert.equal(formatStart(0), '');
  assert.equal(formatStart(null), '');
});

test('네 가지 YouTube 형태만 영상으로 본다', () => {
  const cases = [
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://youtube.com/watch?v=dQw4w9WgXcQ&t=83', 'dQw4w9WgXcQ'],
    ['https://youtu.be/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/live/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://m.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ']
  ];
  for (const [url, id] of cases) {
    const info = parseMomentLink(url);
    assert.equal(info.kind, 'youtube', url);
    assert.equal(info.videoId, id, url);
    assert.match(info.openUrl, /^https:\/\/www\.youtube\.com\/watch\?v=dQw4w9WgXcQ/);
  }
});

test('시작 위치는 t와 start 모두, 초·m:ss·hms를 가린다', () => {
  assert.equal(parseMomentLink('https://youtu.be/dQw4w9WgXcQ?t=83').startSeconds, 83);
  assert.equal(parseMomentLink('https://youtu.be/dQw4w9WgXcQ?t=1m23s').startSeconds, 83);
  assert.equal(parseMomentLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ&start=90').startSeconds, 90);
  assert.equal(parseMomentLink('https://youtu.be/dQw4w9WgXcQ#t=83').startSeconds, 83);
  assert.equal(parseMomentLink('https://youtu.be/dQw4w9WgXcQ?t=0').startSeconds, null);
  const withStart = parseMomentLink('https://youtu.be/dQw4w9WgXcQ?t=1:23');
  assert.equal(withStart.openUrl, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=83s');
  assert.equal(withStart.label, 'YouTube 링크 · 시작 1:23');
});

test('재생목록만 있는 링크와 닮은 호스트는 일반 링크로 보존한다', () => {
  const playlist = parseMomentLink('https://www.youtube.com/watch?list=PL1234567890');
  assert.equal(playlist.kind, 'link');
  assert.equal(playlist.openUrl, 'https://www.youtube.com/watch?list=PL1234567890');

  const lookalike = parseMomentLink('https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ');
  assert.equal(lookalike.kind, 'link');
  assert.equal(lookalike.label, 'youtube.com.evil.example');

  const badId = parseMomentLink('https://youtu.be/shortid');
  assert.equal(badId.kind, 'link');

  const embed = parseMomentLink('https://www.youtube.com/embed/dQw4w9WgXcQ?start=83');
  assert.equal(embed.kind, 'youtube');
  assert.equal(embed.videoId, 'dQw4w9WgXcQ');
  assert.equal(embed.openUrl, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=83s');
  assert.equal(embed.label, 'YouTube 링크 · 시작 1:23');
});

test('안전하지 않은 입력은 거절하고 원본을 지우지 않는다', () => {
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'not a url', 'https://user:pass@example.com/x']) {
    const info = parseMomentLink(bad);
    assert.equal(info.kind, 'invalid', bad);
    assert.equal(info.original, bad.trim(), bad);
    assert.equal(info.openUrl, '', bad);
  }
  assert.equal(parseMomentLink('   ').kind, 'none');
  assert.equal(parseMomentLink('https://example.com/' + 'a'.repeat(2100)).kind, 'invalid');
  const plain = parseMomentLink('http://example.com/a');
  assert.equal(plain.kind, 'link');
  assert.equal(plain.label, 'example.com');
  assert.equal(plain.actionLabel, '원본 링크 열기');
});

test('작성창 안내는 톤과 문장을 같이 준다', () => {
  assert.deepEqual(describeLinkForField(''), { tone: 'idle', text: '' });
  assert.equal(describeLinkForField('javascript:alert(1)').tone, 'warn');
  const yt = describeLinkForField('https://youtu.be/dQw4w9WgXcQ?t=1:23');
  assert.equal(yt.tone, 'ok');
  assert.match(yt.text, /YouTube/);
  assert.match(yt.text, /1:23/);
  assert.equal(describeLinkForField('https://www.youtube.com/watch?v=dQw4w9WgXcQ').text, 'YouTube 링크로 저장해요');
  assert.match(describeLinkForField('https://example.com/x').text, /일반 링크/);
});

test('화면 표시는 href와 문장만 주고 원본은 노출하지 않는다', () => {
  assert.equal(mediaLinkView(''), null);
  const plain = mediaLinkView('https://example.com/a');
  assert.deepEqual(plain, { kind: 'link', href: 'https://example.com/a', text: '원본 링크 열기' });
  const yt = mediaLinkView('https://www.youtube.com/shorts/dQw4w9WgXcQ?t=90');
  assert.deepEqual(yt, { kind: 'youtube', href: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=90s', text: 'YouTube에서 열기 · 시작 1:30' });
  const bad = mediaLinkView('javascript:alert(1)');
  assert.equal(bad.kind, 'invalid');
  assert.equal(bad.href, '');
  assert.equal(bad.text, UNRECOGNIZED_NOTE);
});

// #1924 표 55: 미디어 규칙은 정본(public/v41/media-rules.js) 한 벌이다 — 화면과 이 모듈이 같은 함수를 쓴다.
test('#1924 미디어 규칙은 화면·모듈이 같은 한 벌을 쓴다', async () => {
  const rules = globalThis.LTMediaRules;
  assert.ok(rules, 'src/media.js 를 불러오면 정본이 globalThis.LTMediaRules 에 올라와 있어야 한다');
  const media = await import('../src/media.js');
  for (const name of ['parseTimeToSeconds', 'formatStart', 'startFrom', 'parseMomentLink', 'mediaLinkView', 'describeLinkForField']) {
    assert.equal(rules[name], media[name], name + ' 은 사본이 아니라 같은 함수여야 한다');
  }
  assert.equal(rules.UNRECOGNIZED_NOTE, UNRECOGNIZED_NOTE);
});

// #1924: 재생기를 싣는 문서는 규칙 정본을 먼저 싣는다. 순서가 틀리면 그 화면 전체가 서지 않는다(#2098 CI 실패).
test('#1924 미디어를 싣는 HTML 문서는 규칙 정본을 먼저 싣는다', () => {
  const offenders = [];
  for (const root of ['../public/v41/', '../v41/']) {
    for (const name of readdirSync(new URL(root, import.meta.url), { recursive: true })) {
      const rel = String(name).replaceAll('\\', '/');
      if (!rel.endsWith('.html')) continue;
      const html = readFileSync(new URL(root + rel, import.meta.url), 'utf8');
      const preview = html.indexOf('media-preview.js');
      if (preview < 0) continue;
      const rules = html.indexOf('media-rules.js');
      if (rules < 0 || rules > preview) offenders.push(root + rel);
    }
  }
  assert.deepEqual(offenders, [], 'media-rules.js 를 media-preview.js 보다 먼저 싣지 않은 문서');
});

test('#1924 media-preview.js 는 링크 규칙 사본을 두지 않는다', () => {
  const source = readFileSync(new URL('../public/v41/media-preview.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /function parseTimeToSeconds|YOUTUBE_HOSTS|const VIDEO_ID/);
  assert.match(source, /globalThis\.LTMediaRules/);
});

// #791: 틱톡 긴 주소는 번호를 뽑고, 짧은 주소는 서버 oEmbed로 얻으므로 일반 링크로 둔다.
test('#791 틱톡 긴 주소는 번호를 뽑고 짧은 주소와 아닌 주소는 일반 링크다', () => {
  const long = parseMomentLink('https://www.tiktok.com/@artist/video/7300000000000000001');
  assert.equal(long.kind, 'tiktok');
  assert.equal(long.videoId, '7300000000000000001');
  assert.equal(long.openUrl, 'https://www.tiktok.com/@artist/video/7300000000000000001');
  assert.equal(long.vertical, true);
  assert.equal(mediaLinkView('https://www.tiktok.com/@artist/video/7300000000000000001').text, 'TikTok에서 열기');
  const short = parseMomentLink('https://vm.tiktok.com/ZM8abc/');
  assert.equal(short.kind, 'tiktok');
  const vt = parseMomentLink('https://vt.tiktok.com/ZM8abc/');
  assert.equal(vt.kind, 'tiktok');
  assert.equal(parseMomentLink('https://www.tiktok.com/@artist').kind, 'link');
  assert.equal(parseMomentLink('https://www.tiktok.com/video/123').kind, 'link');
  assert.equal(parseMomentLink('https://tiktok.com.evil.example/@a/video/7300000000000000001').kind, 'link');
  assert.equal(describeLinkForField('https://www.tiktok.com/@artist/video/7300000000000000001').text, 'TikTok 링크로 저장해요');
});

// #791 2단계: 비메오는 여러 주소 모양에서 번호를 뽑고 가로 영상으로 본다. 시작 위치는 유튜브와 같은 t= 표시를 읽는다.
test('#791 비메오 주소는 번호와 시작 초를 뽑고 닮은 호스트와 다른 모양은 일반 링크다', () => {
  const plain = parseMomentLink('https://vimeo.com/123456789');
  assert.equal(plain.kind, 'vimeo');
  assert.equal(plain.videoId, '123456789');
  assert.equal(plain.vertical, false);
  assert.equal(plain.openUrl, 'https://vimeo.com/123456789');
  assert.equal(parseMomentLink('https://www.vimeo.com/123456789').videoId, '123456789');
  assert.equal(parseMomentLink('https://player.vimeo.com/video/123456789').videoId, '123456789');
  assert.equal(parseMomentLink('https://vimeo.com/channels/staffpicks/123456789').videoId, '123456789');
  const unlisted = parseMomentLink('https://vimeo.com/123456789/abcdef1234');
  assert.equal(unlisted.videoId, '123456789');
  assert.equal(unlisted.openUrl, 'https://vimeo.com/123456789/abcdef1234');
  assert.equal(parseMomentLink('https://vimeo.com/123456789#t=42s').startSeconds, 42);
  assert.equal(parseMomentLink('https://vimeo.com/123456789?t=1m30s').startSeconds, 90);
  assert.equal(parseMomentLink('https://vimeo.com/123456789#t=42s').label, 'Vimeo 링크 · 시작 0:42');
  assert.equal(mediaLinkView('https://vimeo.com/123456789').text, 'Vimeo에서 열기');
  assert.equal(describeLinkForField('https://vimeo.com/123456789#t=42s').text, 'Vimeo 링크로 저장해요 · 시작 0:42');
  assert.equal(parseMomentLink('https://vimeo.com.evil.example/123456789').kind, 'link');
  assert.equal(parseMomentLink('https://vimeo.com/artist').kind, 'link');
  assert.equal(parseMomentLink('https://vimeo.com/').kind, 'link');
  assert.equal(parseMomentLink('https://player.vimeo.com/123456789').kind, 'link');
});
