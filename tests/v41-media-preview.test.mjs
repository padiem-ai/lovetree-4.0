import { MSG } from '../public/v41/frame-messages.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
import {parseMomentLink} from '../src/media.js';
import {createTree,addMoment,validateState,importTrees} from '../src/domain.js';
import {validateState as validateReader} from '../public/v41/domain.mjs';
import {workspaceModel} from '../public/v41/workspace-model.mjs';
import {createMemberSession} from '../public/v41/member-session.mjs';
import '../public/v41/youtube-id.mjs'; // #1060: 정본이 등록한 globalThis.LTYouTubeId 를 vm 에도 넣는다.
import '../public/v41/html-escape.mjs'; // A-15: 글자 막기 정본을 vm 에도 넣는다.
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
