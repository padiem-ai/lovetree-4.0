import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createChannelService } from '../server/channel-service.js';
import { createYouTubeReader, findTarget, parseFeed } from '../server/channel-feed.js';
import { createMemoryChannelRepo } from '../server/testing/memory-channel-repo.js';
import { applyKeep } from '../server/channel-keep.js';
import { createPool } from '../server/db/postgres.js';
import { applySchema } from '../server/db/postgres.js';
import { createAccountRepo } from '../server/db/account-postgres.js';
import { subjectHash } from '../server/account-service.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';
import { CHANNEL_PACE } from '../public/v51/channel-pace.js';
import { isChan, channelSearch } from '../public/v51/channel-url.js';

const CID = 'UC' + 'a'.repeat(22);
const feed = (id, title, videos) => `<?xml version="1.0"?><feed><title>${title}</title>${videos.map((v) => `<entry><yt:videoId>${v.id}</yt:videoId><title>${v.title}</title><published>${v.up}</published><link rel="alternate" href="${v.shorts ? 'https://www.youtube.com/shorts/' + v.id : 'https://www.youtube.com/watch?v=' + v.id}"/></entry>`).join('')}</feed>`;
const page = (id) => `<html><link rel="canonical" href="https://www.youtube.com/channel/${id}"></html>`;

function world(handlers, now = () => Date.parse('2026-12-26T00:00:00Z')) {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    const hit = await handlers(url);
    const status = hit.status || 200;
    return { status, headers: { get: () => null }, arrayBuffer: async () => Buffer.from(hit.body || '') };
  };
  const service = createChannelService({
    repo: createMemoryChannelRepo(), reader: createYouTubeReader({ fetch: fetchImpl }), productId: 'lovetree', now
  });
  return { service, calls };
}


test('채널 안의 검색 주소를 가려내고 검색어를 안전하게 읽는다', () => {
  const CID = 'UC' + 'a'.repeat(22);
  const ok = (u) => channelSearch(u)?.query;
  for (const u of [
    'youtube.com/@sample/search?query=live',
    'https://www.youtube.com/@sample/search?query=live',
    'm.youtube.com/@sample/search?query=live&persist=1',
    'https://youtube.com/channel/' + CID + '/search?query=live',
    'https://www.youtube.com/c/sample/search/?query=live',
    'http://youtube.com/user/sample/search?query=live#top'
  ]) assert.equal(ok(u), 'live', u);
  assert.equal(ok('https://www.youtube.com/@sample/search?query=%ED%95%9C%EA%B8%80'), '한글');
  assert.equal(ok('https://www.youtube.com/@sample/search?query=%E0%A4%A'), '%E0%A4%A', '깨진 %값도 멈추지 않는다');
  assert.equal(channelSearch('https://www.youtube.com/@sample/search?query='), null, '빈 검색어는 채널 주소다');
  assert.equal(channelSearch('https://www.youtube.com/@sample/search'), null);
  assert.equal(channelSearch('https://www.youtube.com/@sample'), null);
  assert.equal(channelSearch('https://www.youtube.com/watch?v=abcdefghijk'), null);
  assert.equal(channelSearch('https://www.youtube.com/playlist?list=PLabcdefghijklmnop'), null);
  assert.equal(isChan('https://www.youtube.com/@sample/search?query=live'), true);
  assert.equal(isChan('https://www.youtube.com/watch?v=abcdefghijk'), false);
});

test('채널 주소의 여러 모양을 가른다', () => {
  assert.equal(findTarget(CID).value, CID);
  assert.equal(findTarget('@sample').kind, 'page');
  assert.equal(findTarget('https://www.youtube.com/channel/' + CID + '/videos').value, CID);
  assert.equal(findTarget('https://youtu.be/abcdefghijk').value, 'abcdefghijk');
  assert.equal(findTarget('https://www.youtube.com/watch?v=abcdefghijk').kind, 'video');
  assert.equal(findTarget('https://www.youtube.com/shorts/abcdefghijk').kind, 'video');
  assert.equal(findTarget('https://example.com/@nope'), null);
});

test('공개 목록은 영상 번호와 세로를 읽고, 문서 선언은 거절한다', () => {
  const parsed = parseFeed(feed(CID, 'Sample &amp; Co', [{ id: 'abcdefghijk', title: 'One', up: '2026-12-20T00:00:00Z' }, { id: 'bbbccccdddd', title: 'Two', up: '2026-12-21T00:00:00Z', shorts: true }]));
  assert.equal(parsed.title, 'Sample & Co');
  assert.equal(parsed.rows[1].tall, true);
  assert.throws(() => parseFeed('<!DOCTYPE html><feed></feed>'));
});

test('따라가기와 그만은 회원마다 따로이고, 같은 채널은 한 번만 읽는다', async () => {
  let fetches = 0;
  const { service } = world((url) => {
    if (url.includes('/feeds/')) { fetches += 1; return { body: feed(CID, 'Sample', [{ id: 'abcdefghijk', title: 'One', up: '2026-12-20T00:00:00Z' }]) }; }
    return { body: page(CID) };
  });
  const a = await service.act({ subjectId: 'alice', body: { url: 'https://www.youtube.com/@sample' } });
  const b = await service.act({ subjectId: 'bob', body: { url: '@sample' } });
  assert.equal(fetches, 1);
  assert.equal(a.chans[0].title, 'Sample');
  assert.equal(b.chans[0].id, a.chans[0].id);
  assert.equal((await service.view({ subjectId: 'carol' })).chans.length, 0);
  const left = await service.act({ subjectId: 'alice', body: { off: a.added } });
  assert.equal(left.chans.length, 0);
  assert.equal((await service.view({ subjectId: 'bob' })).chans.length, 1);
});

test('잘못된 주소와 없는 채널은 까닭을 돌려준다', async () => {
  const { service } = world((url) => {
    if (String(url).includes('@gone')) return { status: 404, body: '' };
    if (String(url).includes('/feeds/')) return { body: feed(CID, 'N', [{ id: 'abcdefghijk', title: 'One', up: '2026-12-20T00:00:00Z' }]) };
    return { body: page(CID) };
  });
  await assert.rejects(service.act({ subjectId: 'alice', body: { url: 'https://example.com/nope' } }), (e) => e.status === 404);
  await assert.rejects(service.act({ subjectId: 'alice', body: { url: 'https://www.youtube.com/@gone' } }), (e) => e.status === 404);
});

test('한 사람이 따라갈 수 있는 채널은 100개다', async () => {
  let clock = Date.parse('2026-12-26T00:00:00Z');
  const { service } = world((url) => {
    const id = (String(url).match(/UC[\w-]{22}/) || [CID])[0];
    if (String(url).includes('/feeds/')) return { body: feed(id, id.slice(0, 8), [{ id: 'abcdefghijk', title: 'One', up: '2026-12-20T00:00:00Z' }]) };
    return { body: page(id) };
  }, () => clock);
  for (let i = 0; i < 100; i++) {
    if (i % 20 === 0) clock += 61000;
    const id = 'UC' + String(i).padStart(22, '0');
    await service.act({ subjectId: 'alice', body: { url: id } });
  }
  clock += 61000;
  await assert.rejects(service.act({ subjectId: 'alice', body: { url: 'UC' + 'z'.repeat(22) } }), (e) => e.status === 413);
  assert.equal((await service.view({ subjectId: 'alice' })).chans.length, 100);
});

test('404 와 빈 목록은 있던 영상을 남기고 5분 뒤에 다시 읽게 한다', async () => {
  let mode = 'ok';
  let clock = Date.parse('2026-12-26T00:00:00Z');
  const { service } = world((url) => {
    if (url.includes('/feeds/')) {
      if (mode === '404') return { status: 404, body: '' };
      if (mode === 'empty') return { body: '<feed><title>Sample</title></feed>' };
      return { body: feed(CID, 'Sample', [{ id: 'abcdefghijk', title: 'One', up: '2026-12-20T00:00:00Z' }]) };
    }
    return { body: page(CID) };
  }, () => clock);
  const first = await service.act({ subjectId: 'alice', body: { url: CID } });
  assert.equal(first.videos.length, 1);
  mode = '404';
  clock += 31 * 60 * 1000;
  await service.readChannel(CID);
  const kept = await service.view({ subjectId: 'alice' });
  assert.equal(kept.videos.length, 1);
  assert.equal(kept.chans[0].ok, true);
  mode = 'empty';
  clock += 6 * 60 * 1000;
  await service.readChannel(CID);
  assert.equal((await service.view({ subjectId: 'alice' })).videos.length, 1);
});

test('같이 들어온 읽기는 한 번만 유튜브에 간다', async () => {
  let fetches = 0;
  let release;
  const gate = new Promise((ok) => { release = ok; });
  const { service } = world(async (url) => {
    if (url.includes('/feeds/')) { fetches += 1; await gate; return { body: feed(CID, 'Sample', [{ id: 'abcdefghijk', title: 'One', up: '2026-12-20T00:00:00Z' }]) }; }
    return { body: page(CID) };
  });
  const pending = Promise.all([service.readChannel(CID), service.readChannel(CID)]);
  await new Promise((ok) => setTimeout(ok, 20));
  assert.equal(fetches, 1);
  release();
  await pending;
});

test('표가 없으면 목록은 비고 다른 예외는 그대로다', async () => {
  const repo = createMemoryChannelRepo();
  const boom = async () => { const e = new Error('missing'); e.code = '42P01'; throw e; };
  for (const name of Object.keys(repo)) if (typeof repo[name] === 'function') repo[name] = boom;
  const service = createChannelService({ repo, reader: createYouTubeReader({ fetch: async () => ({ status: 200, headers: { get: () => null }, arrayBuffer: async () => Buffer.from('') }) }), productId: 'lovetree' });
  assert.deepEqual(await service.view({ subjectId: 'alice' }), { reading: 0, chans: [], videos: [], alert: false, fresh: 0, added: '' });
  await assert.rejects(service.act({ subjectId: 'alice', body: { seen: true } }), (e) => e.status === 503);
});

test('내 채널을 연 뒤 새 영상은 1초 안에 다시 묻고, 아직 읽는 중이면 간격을 늘려 몇 번만 더 묻는다', () => {
  assert.ok(CHANNEL_PACE.length >= 2 && CHANNEL_PACE.length <= 5);
  assert.ok(CHANNEL_PACE[0] > 0 && CHANNEL_PACE[0] < 1000);
  for (let i = 1; i < CHANNEL_PACE.length; i += 1) assert.ok(CHANNEL_PACE[i] > CHANNEL_PACE[i - 1]);
});

test('목록에서 빠진 새 영상은 한 시간을 기다리고, 하루 지난 빠짐은 삭제한다', () => {
  const now = 2_000_000;
  const kept = applyKeep([
    { id: 'oldoldoldol', title: 'old', up: 10, first: 10, last: 10, gone: false, tall: false },
    { id: 'midmidmidmi', title: 'mid', up: 1500, first: 500, last: now - 1001, gone: false, tall: false },
    { id: 'newnewnewne', title: 'new', up: 9000, first: 9000, last: now - 100, gone: false, tall: false }
  ], [
    { id: 'seeninseenn', title: 'seen', up: 1000, tall: false },
    { id: 'seeninseee2', title: 's2', up: 1100, tall: false },
    { id: 'seeninseee3', title: 's3', up: 1200, tall: false },
    { id: 'seeninseee4', title: 's4', up: 1300, tall: false },
    { id: 'seeninseee5', title: 's5', up: 1400, tall: false },
    { id: 'seeninseee6', title: 's6', up: 1500, tall: false },
    { id: 'seeninseee7', title: 's7', up: 1600, tall: false },
    { id: 'seeninseee8', title: 's8', up: 1700, tall: false },
    { id: 'seeninseee9', title: 's9', up: 1800, tall: false },
    { id: 'seeninsee10', title: 's10', up: 1900, tall: false },
    { id: 'seeninsee11', title: 's11', up: 2000, tall: false },
    { id: 'seeninsee12', title: 's12', up: 2100, tall: false },
    { id: 'seeninsee13', title: 's13', up: 2200, tall: false },
    { id: 'seeninsee14', title: 's14', up: 2300, tall: false },
    { id: 'seeninsee15', title: 's15', up: 2400, tall: false }
  ], now);
  const ids = kept.videos.map((row) => row.id);
  assert.ok(ids.includes('oldoldoldol'));
  assert.equal(kept.videos.find((row) => row.id === 'midmidmidmi').gone, true);
  assert.equal(kept.videos.find((row) => row.id === 'newnewnewne').gone, false);
});

const DATABASE_URL = process.env.LOVETREE_TEST_DATABASE_URL ?? '';
const skip = DATABASE_URL ? false : '격리된 PostgreSQL 테스트 DB가 없습니다.';

test('채널 표는 두 번 적용되고 두 번 되돌려도 되며, 탈퇴는 그 회원만 삭제한다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 1 });
  const productId = 'lt-chan-' + Date.now().toString(36);
  try {
    await applySchema(pool);
    const migration = await readFile(new URL('../server/db/migrations/channels-261226.sql', import.meta.url), 'utf8');
    const rollback = await readFile(new URL('../server/db/rollbacks/channels-261226-rollback.sql', import.meta.url), 'utf8');
    await pool.query(migration);
    await pool.query(migration);
    await pool.query(rollback);
    await pool.query(rollback);
    await pool.query(migration);
    await pool.query(`INSERT INTO lovetree_workspaces(product_id, subject_id, doc) VALUES ($1, 'alice', '{"version":1,"trees":[]}')`, [productId]);
    await pool.query(`INSERT INTO lovetree_workspaces(product_id, subject_id, doc) VALUES ($1, 'bob', '{"version":1,"trees":[]}')`, [productId]);
    await pool.query(`INSERT INTO lovetree_channels(product_id, channel_id, title) VALUES ($1, $2, 'Sample')`, [productId, CID]);
    await pool.query(`INSERT INTO lovetree_channel_follows(product_id, subject_id, channel_id) VALUES ($1, 'alice', $2), ($1, 'bob', $2)`, [productId, CID]);
    await pool.query(`INSERT INTO lovetree_channel_alerts(product_id, subject_id, enabled) VALUES ($1, 'alice', true), ($1, 'bob', true)`, [productId]);
    const accounts = createAccountRepo(pool);
    await accounts.deleteAll({ productId, subjectId: 'alice', subjectHash: subjectHash('alice') });
    const follows = await pool.query(`SELECT subject_id FROM lovetree_channel_follows WHERE product_id = $1 ORDER BY subject_id`, [productId]);
    assert.deepEqual(follows.rows.map((row) => row.subject_id), ['bob']);
    const alerts = await pool.query(`SELECT subject_id FROM lovetree_channel_alerts WHERE product_id = $1`, [productId]);
    assert.deepEqual(alerts.rows.map((row) => row.subject_id), ['bob']);
    const channel = await pool.query(`SELECT channel_id FROM lovetree_channels WHERE product_id = $1`, [productId]);
    assert.equal(channel.rowCount, 1);
  } finally {
    await pool.query(`DELETE FROM lovetree_channel_alerts WHERE product_id = $1`, [productId]).catch(() => {});
    await pool.query(`DELETE FROM lovetree_channel_follows WHERE product_id = $1`, [productId]).catch(() => {});
    await pool.query(`DELETE FROM lovetree_channels WHERE product_id = $1`, [productId]).catch(() => {});
    await pool.end();
  }
});
