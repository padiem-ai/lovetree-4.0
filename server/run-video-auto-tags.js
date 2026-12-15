import { createPool, createWorkspaceRepo } from './db/postgres.js';
import { createVideoAutoTagsRepo } from './db/video-auto-tags-postgres.js';
import { collectVideoIdsFromDoc, parseNightlyMax, runVideoAutoTagsBatch } from './video-auto-tags-batch.js';
import { createYoutubeDataClient } from './youtube-data.js';

// #2369: 밤 일괄 처리 진입점. LT_VIDEO_AUTO_TAGS_ENABLED=1 일 때만 돈다(기본 꺼짐).
// 회원 문서에서는 영상 id만 뽑고, 제목은 videos.list 원제목만 쓴다. 기록에는 건수만 남긴다.
const databaseUrl = process.env.LOVETREE_DATABASE_URL;
const productId = process.env.LOVETREE_PRODUCT_ID || '';
const draftUrl = process.env.LT_AI_DRAFT_URL || '';
const draftKey = process.env.LT_AI_DRAFT_KEY || '';
const genericEnabled = process.env.LT_SCOUT_DRAFT_GENERIC_ENABLED === '1';
const genericUrl = process.env.LT_SCOUT_DRAFT_GENERIC_URL || '';
const genericKey = process.env.LT_SCOUT_DRAFT_GENERIC_KEY || '';
const userHashSecret = process.env.LOVETREE_PROXY_SECRET || '';
const enabled = process.env.LT_VIDEO_AUTO_TAGS_ENABLED === '1';

if (!enabled) {
  console.log(JSON.stringify({ event: 'lovetree_video_auto_tags', disabled: true }));
} else if (!databaseUrl || !productId || (genericEnabled ? !genericUrl || !genericKey || !userHashSecret : !draftUrl || !draftKey)) {
  console.error('LOVETREE_VIDEO_AUTO_TAGS=CONFIG_MISSING');
  process.exitCode = 1;
} else {
  const pool = await createPool(databaseUrl, { max: 1, connectionTimeoutMillis: 10_000 });
  try {
    const workspaces = createWorkspaceRepo(pool);
    const videoIds = new Set();
    for (const entry of await workspaces.listAll({ productId })) {
      const loaded = await workspaces.load({ productId, subjectId: entry.subjectId });
      if (loaded?.doc) collectVideoIdsFromDoc(loaded.doc, videoIds);
    }
    const youtube = createYoutubeDataClient({});
    const result = await runVideoAutoTagsBatch({
      enabled: true,
      videoIds: [...videoIds],
      repo: createVideoAutoTagsRepo(pool),
      draftUrl,
      draftKey,
      genericEnabled,
      genericUrl,
      genericKey,
      userHashSecret,
      youtubeVideos: (ids) => youtube.videos(ids),
      nightlyMax: parseNightlyMax(process.env.LT_VIDEO_AUTO_TAGS_NIGHTLY_MAX)
    });
    console.log(JSON.stringify({ event: 'lovetree_video_auto_tags', ...result }));
  } finally {
    await pool.end();
  }
}
