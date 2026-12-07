#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnvFile } from './env-file.mjs';
import { fetchVideoTitle } from '../public/v41/video-title.mjs';
import { titleBackfillTargets } from '../public/v41/title-backfill.mjs';

export const DEFAULT_ENV = '/opt/padiem/lovetree-api/.env';
// 출력에 실패 목록을 몇 줄까지 보일지. 나머지는 개수만 센다(운영 로그가 길어지지 않게).
const FAILURE_LINES = 20;

export function parseTitleBackfillArgs(argv) {
  const args = { apply: false, help: false, envPath: DEFAULT_ENV, origin: '' };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === '--apply') args.apply = true;
    else if (flag === '--help' || flag === '-h') args.help = true;
    else if (flag === '--env') args.envPath = argv[++i] ?? '';
    else if (flag === '--origin') args.origin = argv[++i] ?? '';
    else throw new Error('모르는 인자입니다.');
  }
  if (!args.help && !args.envPath) throw new Error('환경 파일 경로가 비어 있습니다.');
  return args;
}

/**
 * 가짜 서비스도 주입할 수 있는 계획기. 기본은 쓰기 경로를 호출하지 않는다.
 * #2256: 예전에는 새 제목 조회가 실패하면 그 순간을 조용히 건너뛰어 '후보 0개'로 보였다.
 * 이제 조회 실패·기록 읽기 실패를 failures로 따로 세어 보고한다(0이 실패를 숨기지 않게).
 * apply일 때는 저장한 계정의 둘러보기 공유 카드를 기존 갱신 경로(refreshProjection)로 다시 만든다.
 */
export async function runTitleBackfill({ records, service, productId, apply = false, fetchTitle = fetchVideoTitle, makeClientKey = randomUUID, refreshProjection = null } = {}) {
  const changes = [];
  const failures = [];
  const changeSubjects = new Set();
  const projection = { refreshed: 0, failed: 0 };
  let appliedAccounts = 0;
  for (const record of records ?? []) {
    const subjectId = String(record?.subjectId ?? '');
    if (!subjectId) continue;
    const accountPrefix = subjectId.slice(0, 8);
    const principal = { productId, subjectId };
    let loaded;
    try {
      loaded = await service.read(principal);
    } catch {
      failures.push({ accountPrefix, treeId: '', momentId: '', videoId: '', reason: '기록 읽기 실패' });
      continue;
    }
    if (!loaded?.state || !Array.isArray(loaded.state.trees)) {
      failures.push({ accountPrefix, treeId: '', momentId: '', videoId: '', reason: '기록 모양이 달라 건너뜀' });
      continue;
    }
    const targets = titleBackfillTargets(loaded.state);
    if (!targets.length) continue;
    const nextState = structuredClone(loaded.state);
    const changed = [];
    for (const target of targets) {
      let fetched = '';
      let reason = '';
      try {
        fetched = await fetchTitle(target.videoId);
      } catch {
        reason = '제목 조회 실패';
      }
      const title = typeof fetched === 'string' ? fetched.trim().slice(0, 80) : '';
      if (!title) {
        failures.push({
          accountPrefix, treeId: target.treeId, momentId: target.momentId, videoId: target.videoId,
          reason: reason || '제목 없음(영상 삭제·비공개·조회 값 비어 있음)'
        });
        continue;
      }
      const tree = nextState.trees.find(item => item.id === target.treeId);
      const moment = tree?.moments?.find(item => item.id === target.momentId);
      if (!moment) {
        failures.push({ accountPrefix, treeId: target.treeId, momentId: target.momentId, videoId: target.videoId, reason: '순간을 찾지 못함' });
        continue;
      }
      changes.push({ accountPrefix, treeId: target.treeId, momentId: target.momentId, videoId: target.videoId, before: String(moment.title ?? ''), title });
      // 사람이 쓴 큰 제목은 그대로 두고, 자동 문구가 남은 자리만 바로잡는다.
      if (target.replaceTitle) moment.title = title;
      moment.mediaMetadata = { ...(moment.mediaMetadata ?? {}), title };
      changed.push(target.momentId);
      changeSubjects.add(subjectId);
    }
    if (!apply || !changed.length) continue;
    await service.write(principal, { state: nextState, expectedRevision: loaded.revision, clientKey: makeClientKey() });
    appliedAccounts += 1;
    if (refreshProjection) {
      try {
        await refreshProjection(principal);
        projection.refreshed += 1;
      } catch {
        projection.failed += 1;
      }
    }
  }
  return { changes, failures, appliedAccounts, projection, changeAccounts: changeSubjects.size, applied: !!apply };
}

const lineOfFailure = item => [
  'account#' + item.accountPrefix,
  item.treeId ? 'tree=' + item.treeId : '',
  item.momentId ? 'moment=' + item.momentId : '',
  item.videoId ? 'video=' + item.videoId : '',
  item.reason
].filter(Boolean).join(' ');

export function formatTitleBackfillReport(result) {
  const lines = [result.applied ? 'APPLY' : 'DRY_RUN (변경 없음)'];
  for (const item of result.changes) lines.push('account#' + item.accountPrefix + ' tree=' + item.treeId + ' moment=' + item.momentId + ' before=' + item.before + ' after=' + item.title);
  lines.push('후보 ' + result.changes.length + '개 · 적용 계정 ' + result.appliedAccounts + '곳');
  // 조회 실패는 후보 개수와 따로 센다 — 후보 0개가 '대상 없음'인지 '전부 조회 실패'인지 보이게 한다.
  lines.push('제목 조회 실패 ' + result.failures.length + '개 (저장 안 함)');
  for (const item of result.failures.slice(0, FAILURE_LINES)) lines.push(lineOfFailure(item));
  if (result.failures.length > FAILURE_LINES) lines.push('…외 ' + (result.failures.length - FAILURE_LINES) + '개');
  const projection = result.projection ?? { refreshed: 0, failed: 0 };
  lines.push(result.applied
    ? '둘러보기 공유 카드 갱신 ' + projection.refreshed + '곳 (실패 ' + projection.failed + '곳)'
    : '둘러보기 공유 카드 갱신 예정 ' + (result.changeAccounts ?? 0) + '곳 (시험 실행에서는 쓰지 않음)');
  return lines.join(String.fromCharCode(10));
}

export function usage() {
  return [
    '사용: node tools/title-backfill.mjs [--apply] [--env <API .env 경로>] [--origin <https://API 호스트>]',
    '기본은 시험 실행이며 목록만 출력합니다. --apply일 때만 저장합니다.',
    '제목 조회는 지정 API의 YouTube oEmbed 프록시를 사용합니다.',
    '제목 조회가 실패한 순간은 저장하지 않고 \'제목 조회 실패\'로 따로 셉니다.',
    '--apply일 때는 저장한 계정의 둘러보기 공유 카드를 기존 공유 갱신 경로로 다시 만듭니다.',
    '출력에는 계정 식별자 앞 8자만 표시하며 이메일·비밀값은 출력하지 않습니다.'
  ].join(String.fromCharCode(10));
}

async function main() {
  const args = parseTitleBackfillArgs(process.argv.slice(2));
  if (args.help) { console.log(usage()); return; }
  const env = parseEnvFile(await readFile(args.envPath, 'utf8'));
  const databaseUrl = env.LOVETREE_DATABASE_URL || '';
  const productId = env.LOVETREE_PRODUCT_ID || '';
  const origin = args.origin || env.LOVETREE_API_ORIGIN || '';
  if (!databaseUrl || !productId) throw new Error('API 환경 파일에 필요한 설정이 없습니다.');
  if (!origin.startsWith('https://')) throw new Error('HTTPS API 기준 주소를 --origin 또는 LOVETREE_API_ORIGIN으로 지정해 주세요.');
  const { createPool, createWorkspaceRepo } = await import('../server/db/postgres.js');
  const { createWorkspaceService } = await import('../server/workspace-service.js');
  const { createDiscoverProjectionRepo } = await import('../server/db/discover-projection-postgres.js');
  const pool = await createPool(databaseUrl, { max: 2, connectionTimeoutMillis: 8000 });
  try {
    const repo = createWorkspaceRepo(pool);
    const service = createWorkspaceService({ repo, productId });
    const records = await repo.listAll({ productId });
    const fetchTitle = videoId => fetchVideoTitle(videoId, (path, options) => fetch(new URL(path, origin), options));
    // 둘러보기(공개 목록) 갱신은 화면 저장 뒤 쓰는 것과 같은 경로를 쓴다 — 새 표·마이그레이션 없음.
    const projection = createDiscoverProjectionRepo(pool);
    const refreshProjection = async ({ subjectId }) => {
      const outcome = await projection.refreshSubject({ productId, subjectId });
      if (outcome?.available === false) throw new Error('discover_projection_missing');
    };
    const result = await runTitleBackfill({ records, service, productId, apply: args.apply, fetchTitle, refreshProjection });
    console.log(formatTitleBackfillReport(result));
  } finally {
    await pool.end().catch(() => {});
  }
}

const invoked = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) main().catch(() => { console.error('제목 다시 채우기를 마치지 못했습니다.'); process.exit(2); });
