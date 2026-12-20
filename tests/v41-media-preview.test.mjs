import { MSG } from '../public/v41/frame-messages.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
import {parseMomentLink} from '../src/media.js';
import {createTree,addMoment,validateState,importTrees} from '../src/domain.js';
import {validateState as validateReader} from '../public/v41/domain.mjs';
import {workspaceModel} from '../public/v41/workspace-model.mjs';
import {createMemberSession} from '../public/v41/member-session.mjs';
import '../public/v41/youtube-id.mjs'; // #1060: 정본이 등록한 globalThis.LTYouTubeId 를 vm 에도 넣는다.
import '../public/v41/html-escape.mjs'; // A-15: 글자 막기 정본을 vm 에도 넣는다.
import { momentSourceOf, storedSourceOf, sourceFieldsOf, sourceArrowText, playerPlatformOf } from '../public/v41/moment-source.mjs';
import { fetchTiktokMetadata, tiktokSaveFields } from '../public/v41/video-title.mjs';
import { thumbnailCandidates } from '../public/v41/thumb-fallback.mjs';
const scope={ LT41_MSG: MSG,window:{},URL,URLSearchParams,LTYouTubeId:globalThis.LTYouTubeId,LTEscapeHtml:globalThis.LTEscapeHtml};vm.runInNewContext(readFileSync(new URL('../public/v41/media-rules.js',import.meta.url),'utf8'),scope);
vm.runInNewContext(readFileSync(new URL('../public/v41/media-preview.js',import.meta.url),'utf8'),scope);const media=scope.window.LTMedia;
const urls=['https://youtu.be/abc123DEF45?t=2분','https://www.youtube.com/watch?v=abc123DEF45&start=83','https://youtube.com/shorts/abc123DEF45','https://youtube.com/live/abc123DEF45','https://youtube.com/playlist?list=x','https://youtube.com.evil.test/watch?v=abc123DEF45','https://example.test/a.png?size=2','https://example.test/a.mp4','https://example.test/notes','javascript:alert(1)','https://user:pass@example.test/a.jpg'];
test('member media reuses current YouTube parser and exact-host/time normalization',()=>{for(const url of urls){const original=parseMomentLink(url),next=media.describe(url);assert.equal(next.openUrl,original.openUrl);if(original.kind==='youtube'){assert.equal(next.videoId,original.videoId);assert.equal(next.startSeconds,original.startSeconds);}}});
test('file-extension classification is URL-path based and preserves the original value',()=>{assert.equal(media.describe(urls[6]).kind,'photo');assert.equal(media.describe(urls[7]).kind,'video');assert.equal(media.describe('https://example.test/notes?name=x.jpg').kind,'link');assert.equal(media.describe('https://example.test/photo%2Ewebp').kind,'photo');for(const url of urls)assert.equal(media.describe(url).original,url);});
test('initial markup defers external media requests, escapes text and uses no-referrer links',()=>{for(const url of urls.filter(u=>media.describe(u).openUrl)){const html=media.markup(url,'안전한 제목'),escaped=media.markup(url,'"><img src=x onerror=alert(1)>');assert.doesNotMatch(html,/<img|<video|<iframe/i);assert.doesNotMatch(html,/<[^>]*\s(?:src|srcdoc)\s*=/i);assert.match(escaped,/&lt;img/);assert.match(html,/target="_blank"/);assert.match(html,/rel="noopener noreferrer"/);assert.match(html,/referrerpolicy="no-referrer"/);}assert.doesNotMatch(media.markup('javascript:alert(1)'),/href=/);});
const fields={subject:'검수',title:'미디어 기록',note:'남기고 싶은 장면',emotion:'설렘',date:'2026-11-01',url:urls[6]};
test('all URL types survive backend/reader validation, JSON, import ids and parent/related mapping',()=>{let tree=createTree(fields);for(const url of urls.slice(0,9))tree=addMoment(tree,{...fields,url},tree.moments[0].id);const state={version:1,trees:[tree],prefs:{ theme: 'night', titleDisplay:'both', displayName: '', accentColor: '', dateStyle:'dot', startPlace:'resume', shareView:'book', shareDiscover:false, treeChipOrder: [], bookDisplay: 'book', shelfView: 'shelf', shelfOpenMode: 'preview', homeMoment: { mode: 'last', treeId: '', momentId: '' } }},roundtrip=validateState(JSON.parse(JSON.stringify(state)));assert.deepEqual(roundtrip,state);assert.deepEqual(validateReader(roundtrip),state);const model=workspaceModel({revision:1,state});assert.deepEqual(model.trees[0].moments.map(m=>m.url),tree.moments.map(m=>m.url));const imported=importTrees({version:1,trees:[]},state);assert.deepEqual(imported.trees[0].moments.map(m=>m.url),tree.moments.map(m=>m.url));assert.notEqual(imported.trees[0].id,tree.id);});

test('bound member PUT and a new session GET preserve media URLs without a schema change',async()=>{let state={version:1,trees:[]},revision=0;const api={get:async()=>({ok:true,state,revision,subject:'qa',writeSubjectBound:true}),put:async b=>{state=validateState(b.state);return {ok:true,revision:++revision}},logout:async()=>({ok:true})};const session=createMemberSession({api,delay:()=>new Promise(()=>{})});await session.start();const first=session.apply('new',fields);session.apply('add',{...fields,url:urls[0]},first);await session.act('retry');assert.equal(revision,1);const restored=createMemberSession({api});await restored.start();assert.deepEqual(restored.state(),state);assert.equal(restored.state().trees[0].moments[1].url,new URL(urls[0]).href);session.dispose();restored.dispose();});

test('private aliases fetch on the current official host without rewriting stored values or trusting lookalikes',()=>{
 const name='12345678-1234-4234-8234-123456789abc.png',path='/api/media/'+name;
 for(const origin of ['https://lovetree.padiem.net','https://lovetree-4-0.pages.dev']){
  const scope={ LT41_MSG: MSG,window:{},location:{origin},URL,URLSearchParams,LTYouTubeId:globalThis.LTYouTubeId,LTEscapeHtml:globalThis.LTEscapeHtml};
  vm.runInNewContext(readFileSync(new URL('../public/v41/media-rules.js',import.meta.url),'utf8'),scope);
vm.runInNewContext(readFileSync(new URL('../public/v41/media-preview.js',import.meta.url),'utf8'),scope);
  const media=scope.window.LTMedia;
  for(const old of ['https://lovetree.padiem.net','https://lovetree-4-0.pages.dev']){
   const value=old+path,m=media.describe(value);assert.equal(m.privateFile,true);
   assert.equal(m.original,value);assert.equal(m.loadUrl,origin+path);assert.equal(media.privateAssetName(value),name);
   assert.doesNotMatch(media.markup(value),/target="_blank"/);
  }
  for(const value of ['https://evil.test'+path,'https://lovetree.padiem.net.evil.test'+path,origin+path+'?x=1',origin+'/api/media/not-a-uuid.png'])assert.equal(media.privateAssetName(value),null);
 }
 assert.equal(media.privateAssetName('https://lovetree-4-0.pages.dev'+path,'https://preview.test'),null);
});

// #1871 첫 열기 미리보기: 서버가 주인을 확인하고 내준 기록이다. 확인이 끝나기 전에도 썸네일을 처음부터 그려, 전체 문서가 온 뒤 카드 크기가 바뀌어 자리가 움직이지 않게 한다.
test('#1871 미리보기: ownerVerified면 확인 전에도 썸네일을 내 기록처럼 그리고, 저장본·로그아웃·공유는 예전 규칙 그대로다', () => {
  const source = readFileSync(new URL('../public/v41/media-preview.js', import.meta.url), 'utf8');
  // HTML 과 같은 순서: 규칙 정본(media-rules.js)을 먼저 실행한 뒤 재생기를 실행한다(#1924 표 55).
  const rulesSource = readFileSync(new URL('../public/v41/media-rules.js', import.meta.url), 'utf8');
  const load = win => {
    const scope = { LT41_MSG: MSG, window: win, URL, URLSearchParams, LTYouTubeId: globalThis.LTYouTubeId, LTEscapeHtml: globalThis.LTEscapeHtml };
    vm.runInNewContext(rulesSource, scope);
    vm.runInNewContext(source, scope);
    return win.LTMedia;
  };
  const shell = (LT41, member) => ({ LT41, document: { body: { dataset: { member, recordSource: LT41?.source || '' } } } });
  const owned = win => load(win).currentContext().owned;
  // 확인 전(member out)인데 서버가 주인을 확인한 미리보기 → 내 기록이다.
  assert.equal(owned(shell({ source: 'server', ownerVerified: true }, 'out')), true);
  // 기기 저장본으로 먼저 그릴 때(표지 없음)와 로그아웃은 예전 규칙: 서버 확인 뒤(member in)에만 내 기록이다.
  assert.equal(owned(shell({ source: 'server' }, 'out')), false);
  assert.equal(owned(shell({ source: 'server', ownerVerified: false }, 'out')), false);
  assert.equal(owned(shell({ source: 'server' }, 'in')), true);
  // 표지가 있어도 서버 기록이 아니면(공유·예시) 내 기록이 아니다.
  assert.equal(owned(shell({ source: 'share', ownerVerified: true }, 'out')), false);
  assert.equal(owned(shell({ source: 'example', ownerVerified: true }, 'out')), false);
  // 화면 문서(iframe)는 셸의 표지를 읽는다.
  assert.equal(owned({ parent: shell({ source: 'server', ownerVerified: true }, 'out') }), true);
  // 그려지는 모양: 미리보기 카드 = 확인 뒤 카드, 둘 다 로그아웃 카드와 다르다(그래서 카드 크기가 바뀌지 않는다).
  const url = 'https://www.youtube.com/watch?v=abc123DEF45';
  const draw = win => load(win).markup(url, '제목', null, 'm1', null, { treeId: 't1' });
  const preview = draw(shell({ source: 'server', ownerVerified: true }, 'out'));
  const confirmed = draw(shell({ source: 'server' }, 'in'));
  const guest = draw(shell({ source: 'server' }, 'out'));
  assert.equal(preview, confirmed);
  assert.notEqual(preview, guest);
});

// #1871: 같은 주소 글자는 한 번만 풀어 돌려 쓴다(순간이 많은 책에서 화면이 순간마다 같은 주소를 여러 번 읽었다). 값은 전과 같아야 한다.
test('#1871 describe는 같은 주소를 다시 불러도 같은 값을 내고, 돌려받은 값을 고쳐도 다음 값에 번지지 않는다', () => {
  const scope = { LT41_MSG: MSG, window: {}, location: { origin: 'https://lovetree-4-0.pages.dev' }, URL, URLSearchParams, LTYouTubeId: globalThis.LTYouTubeId, LTEscapeHtml: globalThis.LTEscapeHtml };
  vm.runInNewContext(readFileSync(new URL('../public/v41/media-rules.js', import.meta.url), 'utf8'), scope);
vm.runInNewContext(readFileSync(new URL('../public/v41/media-preview.js', import.meta.url), 'utf8'), scope);
  const media = scope.window.LTMedia;
  const urls = ['https://youtu.be/dQw4w9WgXcQ?t=83', 'https://www.youtube.com/shorts/abcdefghijk', 'https://example.com/a/photo.JPG?x=1', 'https://example.com/clip.mp4',
    'https://example.com/page', 'https://lovetree-4-0.pages.dev/api/media/12345678-1234-4234-8234-123456789abc.png', '', '  ', 'not a url', 'ftp://example.com/a'];
  for (const url of urls) {
    const first = media.describe(url);
    const second = media.describe(url);
    assert.deepEqual(second, first, url + ' 같은 값');
    assert.notEqual(second, first, url + ' 돌려받은 것은 매번 새 객체');
    first.openUrl = 'https://evil.test/';
    first.kind = 'x';
    first.loadUrl = 'https://evil.test/x.png';
    assert.deepEqual(media.describe(url), second, url + ' 돌려받은 값을 고쳐도 다음 값은 그대로');
  }
  assert.equal(media.describe('https://example.com/a/photo.JPG?x=1').kind, 'photo');
  assert.equal(media.describe('https://lovetree-4-0.pages.dev/api/media/12345678-1234-4234-8234-123456789abc.png').privateFile, true);
});

test('#1871 YouTube 썸네일 주소는 썸네일 모듈이 늦게 와도 그 뒤에 부른 값에 붙는다(처음 값을 굳히지 않는다)', () => {
  const scope = { LT41_MSG: MSG, window: {}, URL, URLSearchParams, LTEscapeHtml: globalThis.LTEscapeHtml };
  vm.runInNewContext(readFileSync(new URL('../public/v41/media-rules.js', import.meta.url), 'utf8'), scope);
vm.runInNewContext(readFileSync(new URL('../public/v41/media-preview.js', import.meta.url), 'utf8'), scope);
  const media = scope.window.LTMedia;
  const url = 'https://youtu.be/dQw4w9WgXcQ';
  assert.equal(media.describe(url).kind, 'youtube');
  assert.equal(media.describe(url).loadUrl, '', '썸네일 모듈이 오기 전에는 비어 있다');
  scope.LTYouTubeId = globalThis.LTYouTubeId; // 모듈이 늦게 등록한다
  assert.match(media.describe(url).loadUrl, /ytimg\.com\/vi\/dQw4w9WgXcQ\//, '등록된 뒤에 부르면 썸네일 주소가 붙는다');
});

// #791: 순간의 출처는 moment-source 한 곳이 정한다 — 주소 판정·저장 모양·출처 문구.
const TT_ID = '7300000000000000001';
const ttLong = 'https://www.tiktok.com/@artist/video/' + TT_ID;
const ttShort = 'https://vm.tiktok.com/ZM8abc/';
const describeOf = (moment) => momentSourceOf(moment, (u) => media.describe(u));

test('#791 주소: 긴 틱톡 주소는 번호를 바로 알고, 짧은 주소는 조회가 필요하고, 유튜브·사진은 틱톡이 아니다', () => {
  const long = describeOf({ url: ttLong });
  assert.deepEqual([long.platform, long.videoId, long.vertical, long.needsResolve], ['tiktok', TT_ID, true, false]);
  assert.equal(long.openUrl, ttLong);
  const short = describeOf({ url: ttShort });
  assert.deepEqual([short.platform, short.videoId, short.needsResolve], ['tiktok', '', true], '짧은 주소는 번호가 없어 서버 조회가 필요하다');
  assert.equal(short.openUrl, ttShort);
  const yt = describeOf({ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' });
  assert.deepEqual([yt.platform, yt.videoId, yt.needsResolve], ['youtube', 'dQw4w9WgXcQ', false]);
  const shorts = describeOf({ url: 'https://www.youtube.com/shorts/dQw4w9WgXcQ' });
  assert.equal(shorts.vertical, true, '쇼츠는 세로로 본다');
  assert.equal(describeOf({ url: 'https://example.test/photo.jpg' }), null);
  assert.equal(describeOf({ url: '' }), null);
  assert.equal(describeOf({}), null);
  assert.equal(playerPlatformOf({ url: ttLong }, (u) => media.describe(u)), 'tiktok');
  assert.equal(playerPlatformOf({ url: 'https://example.test/photo.jpg' }, (u) => media.describe(u)), '');
});

test('#791 저장 모양: 틱톡만 platform·videoId 칸을 갖고 유튜브는 칸을 넣지 않는다', () => {
  assert.deepEqual(storedSourceOf({ platform: 'tiktok', videoId: TT_ID }), { platform: 'tiktok', videoId: TT_ID });
  assert.equal(storedSourceOf({ platform: 'tiktok', videoId: '123' }), null, '19자리가 아니면 저장 칸으로 보지 않는다');
  assert.equal(storedSourceOf({ platform: 'youtube', videoId: TT_ID }), null);
  assert.deepEqual(sourceFieldsOf({ platform: 'tiktok', videoId: TT_ID }), { platform: 'tiktok', videoId: TT_ID });
  assert.deepEqual(sourceFieldsOf({ platform: 'youtube', videoId: 'dQw4w9WgXcQ' }), {}, '유튜브는 칸을 넣지 않는다');
  assert.deepEqual(sourceFieldsOf(null), {});
  // 저장 칸이 있으면 짧은 주소로 저장돼도 번호를 바로 안다.
  const stored = describeOf({ url: ttShort, platform: 'tiktok', videoId: TT_ID });
  assert.deepEqual([stored.videoId, stored.needsResolve], [TT_ID, false]);
  // 저장 칸이 있고 주소 판정이 틱톡이 아니면 정식 주소 모양으로 돌려준다.
  const orphan = describeOf({ url: 'https://example.test/watch', platform: 'tiktok', videoId: TT_ID });
  assert.equal(orphan.openUrl, 'https://www.tiktok.com/@x/video/' + TT_ID);
});

test('#791 출처 문구: 원본 링크 글자는 플랫폼 이름 하나로 정해진다', () => {
  assert.equal(sourceArrowText('tiktok'), 'TikTok ↗');
  assert.equal(sourceArrowText('youtube'), 'YouTube ↗');
  assert.equal(sourceArrowText(''), ' ↗', '이름 없는 플랫폼은 화살표만 남는다(부르는 쪽이 플랫폼을 먼저 확인한다)');
});

test('#791 담기 저장 칸: 받은 정보가 있으면 platform·videoId·영상 정보·정식 주소를 함께 싣는다', () => {
  const meta = { videoId: TT_ID, title: '바다 산책', channel: '러브트리', thumbnail: 'https://p16-common-sign.tiktokcdn.com/x.jpg', canonicalUrl: ttLong };
  assert.deepEqual(tiktokSaveFields(meta), {
    platform: 'tiktok', videoId: TT_ID,
    mediaMetadata: { vertical: true, title: '바다 산책', channel: '러브트리', thumbnail: 'https://p16-common-sign.tiktokcdn.com/x.jpg' },
    url: ttLong
  });
  const noCanon = tiktokSaveFields({ videoId: TT_ID });
  assert.deepEqual(noCanon, { platform: 'tiktok', videoId: TT_ID, mediaMetadata: { vertical: true } });
  assert.equal('url' in noCanon, false, '정식 주소가 없으면 url 칸을 넣지 않는다');
  assert.deepEqual(tiktokSaveFields(null), {});
  assert.deepEqual(tiktokSaveFields({}), {});
});

test('#791 영상 정보 조회: 서버 주소로 묻고 받은 칸만 옮기며 실패하면 null이다', async () => {
  let asked = '';
  const okFetch = async (url) => {
    asked = url;
    return { ok: true, async json() { return { videoId: TT_ID, title: ' 바다 산책 ', authorName: ' 러브트리 ', thumbnailUrl: 'https://p16-common-sign.tiktokcdn.com/x.jpg', canonicalUrl: ttLong }; } };
  };
  const found = await fetchTiktokMetadata(ttShort, okFetch);
  assert.match(asked, /^\/api\/tiktok\/oembed\?url=https%3A%2F%2Fvm\.tiktok\.com%2FZM8abc%2F$/);
  assert.deepEqual(found, { videoId: TT_ID, title: '바다 산책', channel: '러브트리', thumbnail: 'https://p16-common-sign.tiktokcdn.com/x.jpg', canonicalUrl: ttLong });
  assert.equal(await fetchTiktokMetadata(ttShort, async () => ({ ok: false, status: 502, async json() { return {}; } })), null);
  assert.equal(await fetchTiktokMetadata(ttShort, async () => ({ ok: true, async json() { return { videoId: '123' }; } })), null, '번호가 틀리면 쓰지 않는다');
  assert.equal(await fetchTiktokMetadata('', okFetch), null);
});

test('#791 썸네일 후보: 저장된 틱톡 썸네일이 있으면 그 주소만 오고 없으면 빈 목록이라 링크 상자로 물러난다', () => {
  const withThumb = { url: ttLong, mediaMetadata: { thumbnail: 'https://p16-common-sign.tiktokcdn.com/x.jpg' } };
  assert.deepEqual(thumbnailCandidates(withThumb, { vertical: true, autoLoad: true }), ['https://p16-common-sign.tiktokcdn.com/x.jpg']);
  assert.deepEqual(thumbnailCandidates({ url: ttLong }, { vertical: true, autoLoad: true }), [], '썸네일이 없으면 후보가 없어 대체 상자가 나온다');
  assert.deepEqual(thumbnailCandidates({ url: ttShort, platform: 'tiktok', videoId: TT_ID, mediaMetadata: { thumbnailUrl: 'https://p16-common-sign.tiktokcdn.com/y.jpg' } }, { vertical: true, autoLoad: true }), ['https://p16-common-sign.tiktokcdn.com/y.jpg']);
  assert.deepEqual(thumbnailCandidates({ url: ttLong, mediaMetadata: { thumbnail: 'https://evil.example/x.jpg' } }, { vertical: true, autoLoad: true }), [], '허용 호스트가 아닌 주소는 쓰지 않는다');
});

// #791 2단계: 비메오 순간은 출처 한 벌에서 가로 영상으로 정해지고, 카드는 유튜브 가로 칸으로 그려진다.
const VM_ID = '123456789';
const vmUrl = 'https://vimeo.com/' + VM_ID;

test('#791 비메오 출처: 주소에서 바로 번호를 알고 가로는 세로가 아니며 저장 칸을 받는다', () => {
  const fromUrl = describeOf({ url: vmUrl });
  assert.deepEqual([fromUrl.platform, fromUrl.videoId, fromUrl.vertical, fromUrl.needsResolve], ['vimeo', VM_ID, false, false]);
  assert.equal(fromUrl.openUrl, vmUrl);
  assert.equal(playerPlatformOf({ url: vmUrl }, (u) => media.describe(u)), 'vimeo');
  assert.deepEqual(storedSourceOf({ platform: 'vimeo', videoId: VM_ID }), { platform: 'vimeo', videoId: VM_ID });
  assert.equal(storedSourceOf({ platform: 'vimeo', videoId: 'abc' }), null);
  assert.deepEqual(sourceFieldsOf({ platform: 'vimeo', videoId: VM_ID }), { platform: 'vimeo', videoId: VM_ID });
  assert.equal(sourceArrowText('vimeo'), 'Vimeo ↗');
  const withRange = describeOf({ url: vmUrl + '#t=42s' });
  assert.equal(withRange.openUrl, vmUrl + '#t=42s');
});

test('#791 비메오 카드: 저장 썸네일은 주인·방문자 모두 가로 칸에 그리고 재생 단추와 실패 안내를 겹치지 않는다', () => {
  const source = readFileSync(new URL('../public/v41/media-preview.js', import.meta.url), 'utf8');
  const rulesSource = readFileSync(new URL('../public/v41/media-rules.js', import.meta.url), 'utf8');
  const load = (win) => {
    const scope = { LT41_MSG: MSG, window: win, URL, URLSearchParams, LTYouTubeId: globalThis.LTYouTubeId, LTEscapeHtml: globalThis.LTEscapeHtml, LTThumbFallback: globalThis.LTThumbFallback };
    vm.runInNewContext(rulesSource, scope);
    vm.runInNewContext(source, scope);
    return win.LTMedia;
  };
  const ownedWin = () => ({ LT41: { source: 'server' }, document: { body: { dataset: { member: 'in', recordSource: 'server' } } } });
  const withThumb = load(ownedWin());
  const record = { id: 'vm1', url: vmUrl, title: '바다 산책', startSeconds: 42, endSeconds: 90, mediaMetadata: { thumbnail: 'https://i.vimeocdn.com/video/123456789_640.jpg' } };
  const html = withThumb.markup(record.url, record.title, record.mediaMetadata, 'vm1', null, record);
  assert.match(html, /lt-yt-preview/);
  assert.doesNotMatch(html, /lt-tiktok-preview/, '세로 틱톡 칸이 아니다');
  assert.match(html, /i\.vimeocdn\.com\/video\/123456789_640\.jpg/);
  assert.match(html, /data-lt-play/, '재생 단추가 있다');
  assert.match(html, /data-lt-vimeo="1"/);
  assert.match(html, /data-lt-start="42"/);
  assert.match(html, /data-lt-end="90"/);
  assert.match(html, /Vimeo에서 열기/);
  assert.doesNotMatch(html, /원본 사이트에서 확인할 수 있어요\./, '재생 단추가 보이면 미리 실패 안내를 하지 않는다');
  assert.doesNotMatch(html, /<iframe/, '처음부터 재생기를 만들지 않는다');
  const visitorWin = () => ({ LT41: { source: 'share' }, document: { body: { dataset: { member: 'out', recordSource: 'share' } } } });
  const visitor = load(visitorWin()).markup(record.url, record.title, record.mediaMetadata, 'vm1', null, record);
  assert.match(visitor, /<img src="https:\/\/i\.vimeocdn\.com\/video\/123456789_640\.jpg"/, '공개 트리 방문자도 저장 썸네일을 본다');
  assert.match(visitor, /data-lt-play/, '방문자도 재생 단추를 쓸 수 있다');
  assert.doesNotMatch(visitor, /원본 사이트에서 확인할 수 있어요\./);
  // 썸네일이 없으면 링크 상자로 물러난다(못 가져오면 vimeo.com 링크 상자).
  const bareRecord = { id: 'vm2', url: vmUrl, mediaMetadata: {} };
  const bare = withThumb.markup(bareRecord.url, '', bareRecord.mediaMetadata, 'vm2', null, bareRecord);
  assert.match(bare, /Vimeo 링크/);
  assert.match(bare, /data-lt-play/, '썸네일이 없어도 비메오 재생을 시도할 수 있다');
  assert.doesNotMatch(bare, /원본 사이트에서 확인할 수 있어요\./, '재생 단추와 실패 안내를 함께 보이지 않는다');
  assert.doesNotMatch(bare, /lt-yt-preview/, '썸네일 없는 상자는 그림 칸이 아니다');
  // 허용 호스트가 아닌 그림은 쓰지 않는다.
  const evilRecord = { id: 'vm3', url: vmUrl, mediaMetadata: { thumbnail: 'https://evil.example/x.jpg' } };
  const evil = withThumb.markup(evilRecord.url, '', evilRecord.mediaMetadata, 'vm3', null, evilRecord);
  assert.doesNotMatch(evil, /evil\.example/);
});

test('#791 비메오 썸네일 후보: 저장된 비메오 썸네일만 오고 없으면 빈 목록이다', () => {
  const withThumb = { url: vmUrl, platform: 'vimeo', videoId: VM_ID, mediaMetadata: { thumbnail: 'https://i.vimeocdn.com/video/123456789_640.jpg' } };
  assert.deepEqual(thumbnailCandidates(withThumb, { vertical: false, autoLoad: true }), ['https://i.vimeocdn.com/video/123456789_640.jpg']);
  assert.deepEqual(thumbnailCandidates({ url: vmUrl, platform: 'vimeo', videoId: VM_ID }, { vertical: false, autoLoad: true }), [], '썸네일이 없으면 후보가 없어 대체 상자가 나온다');
  assert.deepEqual(thumbnailCandidates({ url: vmUrl, mediaMetadata: { thumbnail: 'https://evil.example/x.jpg' } }, { vertical: false, autoLoad: true }), [], '허용 호스트가 아닌 주소는 쓰지 않는다');
});

// #2814: 원본 전체 재생 화면의 순간 위치 계산 — 화면과 나뉜 순수 모듈(moment-markers.mjs)을 시험한다.
import { segmentsForVideo, segmentsAt, activeSegmentAt, segmentContains, segmentRangeText, segmentsForViewer } from '../public/v41/moment-markers.mjs';
import { setLang } from '../public/v41/i18n/index.mjs';

const MARKER_YT = 'https://www.youtube.com/watch?v=abc123DEF45';
const MARKER_MOMENTS = [
  { id: 'm1', title: '첫 장면', url: 'https://youtu.be/abc123DEF45?t=10', startSeconds: 10, endSeconds: 25 },
  { id: 'm2', title: '겹친 장면', url: 'https://www.youtube.com/shorts/abc123DEF45', startSeconds: 20, endSeconds: 40 },
  { id: 'm3', title: '다른 영상', url: 'https://www.youtube.com/watch?v=ZZZ99999999', startSeconds: 0, endSeconds: 5 },
  { id: 'm4', title: '끝 없는 장면', url: MARKER_YT, startSeconds: 50 }
];

test('#2814 순간 0·1·여러 개 — 같은 영상만 기존 영상 ID 추출로 고르고 시작 초 순서로 돌려준다', () => {
  assert.deepEqual(segmentsForVideo({ moments: [], url: MARKER_YT, platform: 'youtube' }), [], '순간 0개');
  const one = segmentsForVideo({ moments: [MARKER_MOMENTS[0]], url: MARKER_YT, platform: 'youtube' });
  assert.equal(one.length, 1);
  assert.deepEqual({ id: one[0].id, title: one[0].title, start: one[0].start, end: one[0].end }, { id: 'm1', title: '첫 장면', start: 10, end: 25 });
  const many = segmentsForVideo({ moments: MARKER_MOMENTS, url: MARKER_YT, platform: 'youtube' });
  assert.deepEqual(many.map(m => m.id), ['m1', 'm2', 'm4'], '같은 영상(youtu.be·shorts·watch)만, 다른 영상은 빠진다');
  assert.deepEqual(many.map(m => m.start), [10, 20, 50], '시작 초 순서');
  assert.equal(many[2].end, null, '끝이 없으면 열린 구간');
  assert.equal(segmentsForVideo({ moments: MARKER_MOMENTS, url: 'https://www.youtube.com/watch?v=QQQ99999999', platform: 'youtube' }).length, 0, '이 영상에 담은 순간이 없으면 0개');
});

test('#2814 구간 겹침 — 합치지 않고 모두 남기며 지금 시점이 든 구간을 모두 골라낸다', () => {
  const segments = segmentsForVideo({ moments: MARKER_MOMENTS, url: MARKER_YT, platform: 'youtube' });
  const overlap = segmentsAt(segments, 22);
  assert.deepEqual(overlap.map(m => m.id), ['m1', 'm2'], '겹친 20~25초는 두 구간 모두 현재 구간');
  assert.equal(activeSegmentAt(segments, 22).id, 'm2', '옆 판 대표 구간은 가장 늦게 시작한 구간');
  assert.deepEqual(segmentsAt(segments, 10).map(m => m.id), ['m1'], '시작 포함');
  assert.deepEqual(segmentsAt(segments, 40).map(m => m.id), [], '끝 제외');
  assert.deepEqual(segmentsAt(segments, 55).map(m => m.id), ['m4'], '끝 없는 구간은 시작부터 끝까지');
  assert.equal(segmentContains(segments[2], 99999), true);
  assert.equal(segmentContains(segments[2], 49.9), false);
});

test('#2814 내 트리는 전부, 남의 공개 트리·비공개 표식 있는 순간은 공개 순간만 보인다', () => {
  const withPrivate = [
    ...MARKER_MOMENTS,
    { id: 'p1', title: '비공개 표식', url: MARKER_YT, startSeconds: 70, endSeconds: 80, public: false },
    { id: 'p2', title: '비공개', url: MARKER_YT, startSeconds: 80, endSeconds: 90, visibility: 'private' },
    { id: 'p3', title: '비공개 플래그', url: MARKER_YT, startSeconds: 90, endSeconds: 100, private: true }
  ];
  const own = segmentsForVideo({ moments: withPrivate, url: MARKER_YT, platform: 'youtube', publicOnly: false });
  assert.deepEqual(own.map(m => m.id), ['m1', 'm2', 'm4', 'p1', 'p2', 'p3'], '내 트리는 내 순간 전부');
  const pub = segmentsForVideo({ moments: withPrivate, url: MARKER_YT, platform: 'youtube', publicOnly: true });
  assert.deepEqual(pub.map(m => m.id), ['m1', 'm2', 'm4'], '남의 공개 트리는 비공개 표식 순간을 뺀다');
  // 화면 문맥: 공개 감상(source=share)·로그아웃 방문·로그인 방문(visitReadOnly)은 공개 규칙, 내 서버 트리는 전부.
  const shareWin = { LTDEMO: { source: 'share', moments: withPrivate } };
  assert.deepEqual(segmentsForViewer({ url: MARKER_YT, platform: 'youtube' }, shareWin).map(m => m.id), ['m1', 'm2', 'm4']);
  const visitWin = { LT41: { source: 'server', visitReadOnly: true, tree: { moments: withPrivate } } };
  assert.deepEqual(segmentsForViewer({ url: MARKER_YT, platform: 'youtube' }, visitWin).map(m => m.id), ['m1', 'm2', 'm4']);
  const ownWin = { LTDEMO: { source: 'server', writable: true, moments: withPrivate }, LT41: { source: 'server', writable: true, tree: { moments: withPrivate } } };
  assert.deepEqual(segmentsForViewer({ url: MARKER_YT, platform: 'youtube' }, ownWin).map(m => m.id), ['m1', 'm2', 'm4', 'p1', 'p2', 'p3']);
});

test('#2814 구간 글과 사전: 닫힌 구간은 시간 범위, 끝 없음은 ko/en 사전 문구를 쓴다', () => {
  setLang('ko');
  assert.equal(segmentRangeText({ start: 42, end: 68 }), '0:42–1:08');
  assert.equal(segmentRangeText({ start: 42, end: null }), '0:42부터');
  setLang('en');
  assert.equal(segmentRangeText({ start: 42, end: null }), 'from 0:42');
  setLang('ko');
});

test('#2814 화면 문맥: 예시 화면(공개)도 비공개 표식 순간은 빼고, 내 트리 문맥은 모두 남긴다', () => {
  const withPrivate = [{ id: 'a', title: '공개', url: MARKER_YT, startSeconds: 1, endSeconds: 2 }, { id: 'b', title: '비공개', url: MARKER_YT, startSeconds: 3, endSeconds: 4, public: false }];
  assert.deepEqual(segmentsForVideo({ moments: withPrivate, url: MARKER_YT, platform: 'youtube', publicOnly: true }).map(m => m.id), ['a']);
  assert.deepEqual(segmentsForViewer({ url: MARKER_YT, platform: 'youtube' }, { LTDEMO: { source: 'example', moments: withPrivate } }).map(m => m.id), ['a']);
});

// #2815: 쪽지 — 같은 구간 계산에 마음 한마디·감정을 싣고, 남의 공개 트리는 비공개 메모·숨긴 순간을 내보내지 않는다.
test('#2815 쪽지 글: 내 순간은 note·memo·emotion을 싣고 남의 공개 트리는 비공개 메모를 비우고 숨긴 순간을 뺀다', () => {
  const moments = [
    { id: 'a', title: '첫 장면', note: '첫 마음', emotion: '설렘', url: MARKER_YT, startSeconds: 10, endSeconds: 25 },
    { id: 'b', title: '메모 별칭', memo: '저장된 메모', emotion: '그리움', url: MARKER_YT, startSeconds: 20, endSeconds: 40 },
    { id: 'c', title: '비공개 메모', note: '비밀 한마디', emotion: '아쉬움', notePublic: false, url: MARKER_YT, startSeconds: 30, endSeconds: 50 },
    { id: 'd', title: '숨긴 순간', note: '숨긴 글', emotion: '분노', hidden: true, url: MARKER_YT, startSeconds: 50, endSeconds: 60 },
    { id: 'e', title: '비공개 순간', note: '비공개 글', emotion: '슬픔', visibility: 'private', url: MARKER_YT, startSeconds: 60, endSeconds: 70 },
    { id: 'f', title: '메모 잠금', memo: '메모 비밀', memoPublic: false, url: MARKER_YT, startSeconds: 70, endSeconds: 80 }
  ];
  const own = segmentsForVideo({ moments, url: MARKER_YT, platform: 'youtube', publicOnly: false });
  assert.equal(own.find(m => m.id === 'a').note, '첫 마음', 'note를 싣는다');
  assert.equal(own.find(m => m.id === 'a').emotion, '설렘', '감정을 싣는다');
  assert.equal(own.find(m => m.id === 'b').note, '저장된 메모', 'memo 별칭도 읽는다');
  assert.equal(own.find(m => m.id === 'c').note, '비밀 한마디', '내 트리는 비공개 메모도 보여 준다');
  assert.equal(own.length, 6, '내 트리는 숨김이든 비공개든 저장된 순간 전부');
  const pub = segmentsForVideo({ moments, url: MARKER_YT, platform: 'youtube', publicOnly: true });
  assert.deepEqual(pub.map(m => m.id), ['a', 'b', 'c', 'f'], '남의 트리는 숨김·비공개 순간을 빼고 비공개 메모 순간은 남긴다');
  assert.equal(pub.find(m => m.id === 'c').note, '', '비공개 메모 원문은 비운다');
  assert.equal(pub.find(m => m.id === 'c').title, '비공개 메모', '제목·감정은 공개된 순간 글로 남는다');
  assert.equal(pub.find(m => m.id === 'f').note, '', 'memoPublic=false 메모도 비운다');
  assert.equal(pub.find(m => m.id === 'b').note, '저장된 메모', '공개 메모는 그대로');
  assert.equal(activeSegmentAt(own, 12).id, 'a', '구간 안이면 그 순간이 쪽지 대상');
  assert.equal(activeSegmentAt(own, 22).id, 'b', '겹치면 가장 늦게 시작한 구간');
  assert.equal(activeSegmentAt(own, 5), null, '구간 밖이면 쪽지 없음');
  assert.equal(activeSegmentAt(pub, 55), null, '숨긴 순간 구간은 공개 쪽지 대상도 아니다');
  const share = segmentsForViewer({ url: MARKER_YT, platform: 'youtube' }, { LTDEMO: { source: 'share', moments } });
  assert.equal(share.find(m => m.id === 'c').note, '', '공개 감상 문맥도 같은 규칙');
  const visit = segmentsForViewer({ url: MARKER_YT, platform: 'youtube' }, { LT41: { source: 'server', visitReadOnly: true, tree: { moments } } });
  assert.equal(visit.find(m => m.id === 'c').note, '', '로그인 방문 문맥도 같은 규칙');
  assert.equal(visit.some(m => m.id === 'd' || m.id === 'e'), false, '방문 문맥은 숨긴·비공개 순간 제외');
});
