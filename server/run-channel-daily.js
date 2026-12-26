// #3213 알림을 켠 회원의 채널만 하루 한 번 읽는다. LT_CHANNEL_DAILY=1 이 아니면 바로 끝난다.
// 주소와 열쇠는 환경에만 있고, 이 파일은 그 값을 출력하지 않는다.
import { createPool } from './db/postgres.js';
import { createChannelRepo } from './db/channel-postgres.js';
import { createYouTubeReader } from './channel-feed.js';
import { createChannelService } from './channel-service.js';

const enabled = process.env.LT_CHANNEL_DAILY === '1';
const databaseUrl = process.env.LOVETREE_DATABASE_URL || '';
const productId = process.env.LOVETREE_PRODUCT_ID || '';

if (!enabled) {
  console.log(JSON.stringify({ event: 'lovetree_channel_daily', disabled: true }));
} else if (!databaseUrl || !productId) {
  console.error('LOVETREE_CHANNEL_DAILY=CONFIG_MISSING');
  process.exitCode = 1;
} else {
  const pool = await createPool(databaseUrl, { max: 1, connectionTimeoutMillis: 10_000 });
  try {
    const service = createChannelService({ repo: createChannelRepo(pool), reader: createYouTubeReader(), productId });
    const result = await service.daily();
    console.log(JSON.stringify({ event: 'lovetree_channel_daily', ...result }));
  } catch (error) {
    console.error('LOVETREE_CHANNEL_DAILY=FAIL');
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
