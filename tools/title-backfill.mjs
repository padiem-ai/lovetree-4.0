#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnvFile } from './env-file.mjs';
import { fetchVideoTitle } from '../public/v41/video-title.mjs';
import { titleBackfillTargets } from '../public/v41/title-backfill.mjs';

export const DEFAULT_ENV = '/opt/padiem/lovetree-api/.env';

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

/** 가짜 서비스도 주입할 수 있는 계획기. 기본은 쓰기 경로를 호출하지 않는다. */
export async function runTitleBackfill({ records, service, productId, apply = false, fetchTitle = fetchVideoTitle, makeClientKey = randomUUID } = {}) {
  const changes = [];
  let appliedAccounts = 0;
  for (const record of records ?? []) {
    const subjectId = String(record?.subjectId ?? '');
    if (!subjectId) continue;
    const principal = { productId, subjectId };
    const loaded = await service.read(principal);
    if (!loaded?.state || !Array.isArray(loaded.state.trees)) continue;
    const targets = titleBackfillTargets(loaded.state);
    if (!targets.length) continue;
    const nextState = structuredClone(loaded.state);
    const changed = [];
    for (const target of targets) {
      let fetched = '';
      try { fetched = await fetchTitle(target.videoId); } catch { fetched = ''; }
      const title = typeof fetched === 'string' ? fetched.trim().slice(0, 80) : '';
      if (!title) continue;
      const tree = nextState.trees.find(item => item.id === target.treeId);
      const moment = tree?.moments?.find(item => item.id === target.momentId);
      if (!moment) continue;
      changes.push({ accountPrefix: subjectId.slice(0, 8), treeId: target.treeId, momentId: target.momentId, before: String(moment.title ?? ''), title });
      moment.title = title;
      moment.mediaMetadata = { ...(moment.mediaMetadata ?? {}), title };
      changed.push(target.momentId);
    }
    if (!apply || !changed.length) continue;
    await service.write(principal, { state: nextState, expectedRevision: loaded.revision, clientKey: makeClientKey() });
    appliedAccounts += 1;
  }
  return { changes, appliedAccounts, applied: !!apply };
}

export function formatTitleBackfillReport(result) {
  const lines = [result.applied ? 'APPLY' : 'DRY_RUN (변경 없음)'];
  for (const item of result.changes) lines.push('account#' + item.accountPrefix + ' tree=' + item.treeId + ' moment=' + item.momentId + ' before=' + item.before + ' after=' + item.title);
  lines.push('후보 ' + result.changes.length + '개 · 적용 계정 ' + result.appliedAccounts + '곳');
  return lines.join(String.fromCharCode(10));
}

export function usage() {
  return ['사용: node tools/title-backfill.mjs [--apply] [--env <API .env 경로>] [--origin <https://API 호스트>]', '기본은 시험 실행이며 목록만 출력합니다. --apply일 때만 저장합니다.', '제목 조회는 지정 API의 YouTube oEmbed 프록시를 사용합니다.', '출력에는 계정 식별자 앞 8자만 표시하며 이메일·비밀값은 출력하지 않습니다.'].join(String.fromCharCode(10));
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
  const pool = await createPool(databaseUrl, { max: 2, connectionTimeoutMillis: 8000 });
  try {
    const repo = createWorkspaceRepo(pool);
    const service = createWorkspaceService({ repo, productId });
    const records = await repo.listAll({ productId });
    const fetchTitle = videoId => fetchVideoTitle(videoId, (path, options) => fetch(new URL(path, origin), options));
    const result = await runTitleBackfill({ records, service, productId, apply: args.apply, fetchTitle });
    console.log(formatTitleBackfillReport(result));
  } finally {
    await pool.end().catch(() => {});
  }
}

const invoked = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) main().catch(() => { console.error('제목 다시 채우기를 마치지 못했습니다.'); process.exit(2); });