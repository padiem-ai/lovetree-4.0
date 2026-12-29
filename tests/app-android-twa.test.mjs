// #789 ③: 플레이스토어용 TWA 싸개(앱 번호 net.padiem.lovetree, 여는 주소 https://lovetree.padiem.net/v51/).
// 서명 열쇠·비밀번호·빌드 결과는 저장소에 없다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const web = new URL('apps/android-web/', root);

test('#789 ③ TWA 프로젝트: 앱 번호·여는 주소·이름·색이 정해진 값이다', async () => {
  const m = JSON.parse(await readFile(new URL('twa-manifest.json', web), 'utf8'));
  assert.equal(m.packageId, 'net.padiem.lovetree');
  assert.equal(m.host, 'lovetree.padiem.net');
  assert.equal(m.startUrl, '/v51/');
  assert.equal(m.name, 'LoveTree');
  assert.equal(m.launcherName, '러브트리');
  assert.equal(m.display, 'standalone');
  assert.equal(String(m.themeColor).toUpperCase(), '#0D0E10');
  assert.equal(String(m.backgroundColor).toUpperCase(), '#0D0E10');
  assert.equal(m.webManifestUrl, 'https://lovetree.padiem.net/v51/manifest.webmanifest');
  assert.equal(m.iconUrl, 'https://lovetree.padiem.net/v41/icons/icon-512.png');
  assert.equal(m.maskableIconUrl, 'https://lovetree.padiem.net/v51/icons/icon-512-maskable.png');
  assert.equal(m.signingKey.path, 'android-test.keystore', '시험용 서명 열쇠만 가리킨다');
  // #789 ①: 매니페스트의 share_target 이 안드로이드 공유 받기에도 들어간다.
  assert.deepEqual(m.shareTarget, { action: 'https://lovetree.padiem.net/v51/share/', method: 'GET', params: { title: 'title', text: 'text', url: 'url' } });
  const androidManifest = await readFile(new URL('app/src/main/AndroidManifest.xml', web), 'utf8');
  assert.ok(androidManifest.includes('android.intent.action.SEND'), '안드로이드 공유 받기(ACTION_SEND)');
  assert.ok(androidManifest.includes('android:mimeType="text/plain"'), '공유 글(text/plain) 받기');
  assert.ok(androidManifest.includes('android.support.customtabs.trusted.METADATA_SHARE_TARGET'), '공유 대상 주소 자리');
  const gradle = await readFile(new URL('app/build.gradle', web), 'utf8');
  assert.ok(gradle.includes('applicationId "net.padiem.lovetree"'));
  assert.ok(gradle.includes("hostName: 'lovetree.padiem.net'"));
  assert.ok(gradle.includes("launchUrl: '/v51/'"));
  assert.equal(gradle.includes('127.0.0.1'), false, '빌드 파일에 시험용 임시 주소가 남지 않는다');
  assert.ok(gradle.includes('https://lovetree.padiem.net/v51/share/'), '안드로이드 공유 대상 주소가 운영 주소다');
  assert.ok(existsSync(new URL('app/src/main/AndroidManifest.xml', web)));
  assert.ok(existsSync(new URL('docs/app-android.md', root)), '만드는 법·올리는 법 문서');
});

test('#789 ③ 서명 열쇠·비밀번호·빌드 결과는 저장소에 넣지 않는다(.gitignore)', async () => {
  const lines = (await readFile(new URL('.gitignore', root), 'utf8')).split(/\r?\n/).map((l) => l.trim());
  for (const want of ['apps/android-web/*.keystore', 'apps/android-web/*.jks', 'apps/android-web/*.aab', 'apps/android-web/*.apk', 'apps/android-web/keystore-pass*.txt']) {
    assert.ok(lines.includes(want), want + ' 가 .gitignore 에 있다');
  }
  // 저장소 안에 시험 열쇠 파일이 실제로 커밋되지 않았다(작업 폴더에 있는 것은 무시된다).
  const manifest = await readFile(new URL('twa-manifest.json', web), 'utf8');
  assert.equal(/\b(store|upload)[-_ ]?key\b/i.test(manifest), false, '스토어용 열쇠를 만들지 않는다');
  // assetlinks.json 은 스토어 서명이 생긴 뒤에 넣는다 — 문서에 자리와 방법만 있다.
  const docs = await readFile(new URL('docs/app-android.md', root), 'utf8');
  assert.ok(docs.includes('https://lovetree.padiem.net/.well-known/assetlinks.json'));
  assert.ok(docs.includes('delegate_permission/common.handle_all_urls'));
  await access(new URL('docs/app-android.md', root));
});
