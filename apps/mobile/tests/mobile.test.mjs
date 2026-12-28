import assert from 'node:assert/strict';
import test from 'node:test';
import { readTree } from '../src/tree.ts';
import { canPlay, playerSource } from '../src/player.ts';
import { videoIdOf } from '../src/youtube.ts';

const id = 'abcde-fghij_klmnopqrstuv';
const url = 'https://www.youtube.com/watch?v=Ab1_Cd2-Ef3&t=99';
const card = { shareId: id, cover: { url } };
const feed = { items: [{ ...card, shareId: '../outside' }, card] };

test('공개 목록에서 트리 하나만 읽고 저장된 초를 주소보다 우선한다', async () => {
  const calls = [];
  const tree = await readTree(new AbortController().signal, async (address, options) => {
    calls.push(address);
    assert.equal(options.method, 'GET');
    assert.equal(options.credentials, 'omit');
    assert.ok(options.signal instanceof AbortSignal);
    return Response.json(calls.length === 1 ? feed : {
      tree: { title: '공개 트리', moments: [
        { title: '처음', url, startSeconds: 64, note: '메모' },
        { title: '다음', url: 'https://youtu.be/Ab1_Cd2-Ef3', startSeconds: null },
        { url: 'https://example.org/watch?v=Ab1_Cd2-Ef3' }, null,
      ] },
    });
  });
  assert.deepEqual(calls, [
    'https://lovetree.padiem.net/api/community/shares?sort=latest&limit=24',
    `https://lovetree.padiem.net/api/public/shares/${id}`,
  ]);
  assert.deepEqual(tree, { title: '공개 트리', moments: [
    { title: '처음', videoId: 'Ab1_Cd2-Ef3', start: 64 },
    { title: '다음', videoId: 'Ab1_Cd2-Ef3', start: 0 },
  ] });
});

test('읽기 실패와 공개 트리가 비어 있는 경우를 구별한다', async () => {
  const { signal } = new AbortController();
  await assert.rejects(readTree(signal, async () => new Response(null, { status: 503 })));
  await assert.rejects(readTree(signal, async () => Response.json({})));
  assert.equal(await readTree(signal, async () => Response.json({ items: [] })), null);
  const list = [feed, { tree: { moments: [{ url, startSeconds: -1 }, { url, startSeconds: '5' }] } }];
  const tree = await readTree(signal, async () => Response.json(list.shift()));
  assert.deepEqual(tree.moments.map(m => m.start), [0, 0]);
});

test('공식 재생기 주소와 설치된 앱의 이름표만 만든다', () => {
  const moment = { title: '제목', videoId: 'Ab1_Cd2-Ef3', start: 64 };
  const { uri, headers } = playerSource(moment, 'net.padiem.lovetree.lab');
  const target = new URL(uri);
  assert.equal(target.origin + target.pathname, 'https://www.youtube.com/embed/Ab1_Cd2-Ef3');
  assert.equal(target.searchParams.get('start'), '64');
  assert.equal(target.searchParams.get('playsinline'), '1');
  assert.notEqual(target.searchParams.get('autoplay'), '1');
  assert.deepEqual(headers, { Referer: 'https://net.padiem.lovetree.lab' });
  assert.equal(playerSource(moment, null), null);
  assert.equal(playerSource({ ...moment, videoId: '../bad' }, 'net.example.app'), null);
});

test('재생 중 앱을 내리거나 한 변이라도 200 미만이면 재생기를 닫는다', () => {
  assert.equal(canPlay('active', 200, 200), true);
  for (const state of ['inactive', 'background', 'unknown', null, undefined]) {
    assert.equal(canPlay(state, 390, 270), false);
  }
  assert.equal(canPlay('active', 199, 270), false);
  assert.equal(canPlay('active', 390, 199), false);
});

test('지원하는 영상 주소만 식별자로 바꾼다', () => {
  for (const path of ['m.youtube.com/shorts/', 'youtube.com/live/', 'www.youtube.com/embed/',
    'music.youtube.com/watch?list=x&v=', 'youtu.be/']) {
    assert.equal(videoIdOf(`https://${path}Ab1_Cd2-Ef3`), 'Ab1_Cd2-Ef3');
  }
  for (const invalid of ['https://youtube.com.example.org/watch?v=Ab1_Cd2-Ef3',
    'https://youtube.com@example.org/watch?v=Ab1_Cd2-Ef3', 'https://youtu.be/Ab1_Cd2-Ef3x',
    'https://youtu.be/Ab1_Cd2-Ef3/other', `${url}&v=Ab1_Cd2-Ef3`, 'not a link', null]) {
    assert.equal(videoIdOf(invalid), null);
  }
});
