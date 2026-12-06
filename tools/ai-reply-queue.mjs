#!/usr/bin/env node
// AI 명예회원 답글 대기 댓글 찾기 (#2249 1단계). 읽기 전용이다 — 쓰기 옵션이 없고, 읽기 전용 트랜잭션만 연다.
// 설계는 docs/ai-customer-replies.md 3절을 따른다. 출력은 앞 8자 식별자·본문 앞 40자·경과 시간뿐이다.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseEnvFile } from './env-file.mjs';
import { createPool } from '../server/db/postgres.js';
import { publicUnhiddenShareSql, blockedPairSql } from '../server/db/social-visibility-sql.js';

export const DEFAULT_ENV = '/opt/padiem/lovetree-api/.env';
export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 200;
export const SCAN_CAP = 5000;
export const EXIT = { ok: 0, failed: 1, usage: 2 };
const ROLE_AI_CUSTOMER = 'ai_customer';
const BODY_CHARS = 40;

/** 찾기 SQL — 읽기만 한다. 주인이 ai_customer인 최상위 댓글의 사실(공개·숨김·차단·주인 답)만 모은다.
 *  거르는 일은 pendingReplies가 같은 조건으로 한 번 더 한다(DB 조건이 바뀌어도 잘못된 행이 나가지 않게). */
export const CANDIDATE_SQL = `
SELECT c.product_id, c.comment_id, c.status, c.parent_id, c.target_kind, c.moment_id, c.subject_id AS author_id,
       c.body, c.created_at, s.share_id, s.tree_id, s.subject_id AS owner_id, s.status AS share_status, r.role,
       (${publicUnhiddenShareSql}) AS tree_public,
       (${blockedPairSql('s.product_id', 's.subject_id', 'c.subject_id')}) AS blocked,
       EXISTS (SELECT 1 FROM lovetree_community_comments x
                WHERE x.product_id=c.product_id AND x.parent_id=c.comment_id
                  AND x.subject_id=s.subject_id AND x.status='visible') AS owner_replied
  FROM lovetree_community_comments c
  JOIN lovetree_shares s ON s.product_id=c.product_id AND s.share_id=c.share_id
  JOIN lovetree_product_roles r ON r.product_id=s.product_id AND r.subject_id=s.subject_id
 WHERE c.product_id=$1 AND r.role='${ROLE_AI_CUSTOMER}'
 ORDER BY c.created_at ASC, c.comment_id ASC
 LIMIT ${SCAN_CAP}`;

/** 인자 검사(순수). 쓰기 옵션은 받지 않는다. */
export function parseQueueArgs(argv) {
  const args = { envPath: DEFAULT_ENV, limit: DEFAULT_LIMIT };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (key === '--env') args.envPath = argv[++i] ?? '';
    else if (key === '--limit') args.limit = Number(argv[++i]);
    else throw new Error(`모르는 인자입니다: ${key}`);
  }
  if (!args.envPath) throw new Error('환경 파일 경로(--env)가 비어 있습니다.');
  if (!Number.isInteger(args.limit) || args.limit < 1 || args.limit > MAX_LIMIT) {
    throw new Error(`--limit은 1에서 ${MAX_LIMIT} 사이의 정수여야 합니다.`);
  }
  return args;
}

/** 읽기 전용 트랜잭션으로 후보 행을 가져온다. 실패하면 롤백을 시도하고 원래 오류를 올린다.
 *  롤백도 실패하면 그 연결은 버린다(release에 오류를 넘긴다). 어느 경우든 연결은 반환한다. */
export async function readCandidates(pool, productId) {
  const client = await pool.connect();
  let releaseError = null;
  try {
    await client.query('BEGIN READ ONLY');
    const { rows } = await client.query(CANDIDATE_SQL, [productId]);
    await client.query('COMMIT');
    return rows;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      releaseError = rollbackError;
    }
    throw error;
  } finally {
    client.release(releaseError ?? undefined);
  }
}

/** 이메일처럼 보이는 문자열은 가린다. */
export const maskEmails = (text) => String(text ?? '').replace(/[^\s@<>]+@[^\s@<>]+/g, '[이메일]');

/** 본문 앞 40자(줄바꿈·여러 칸 띄어쓰기는 한 칸으로, 글자 단위로 자른다). */
export function bodyPreview(body) {
  const flat = maskEmails(String(body ?? '').replace(/\s+/g, ' ').trim());
  return Array.from(flat).slice(0, BODY_CHARS).join('');
}

/** 경과 시간을 분·시간·일 단위 한 말로. */
export function elapsedText(ms) {
  const minutes = Math.max(0, Math.floor(ms / 60000));
  if (minutes < 60) return `${minutes}분`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}시간`;
  return `${Math.floor(hours / 24)}일`;
}

const short = (value) => String(value ?? '').slice(0, 8) || '-';

const byOldest = (a, b) => new Date(a?.created_at).getTime() - new Date(b?.created_at).getTime()
  || String(a?.comment_id ?? "").localeCompare(String(b?.comment_id ?? ""));

/** 후보 행을 같은 조건으로 한 번 더 거른다(순수). 답이 필요한 최상위 댓글만 남기고 최신이 아니라 오래된 순으로 낸다. */
export function pendingReplies(rows, { productId, now = Date.now(), limit = DEFAULT_LIMIT } = {}) {
  const items = [];
  const ordered = (Array.isArray(rows) ? rows : []).slice().sort(byOldest);
  for (const row of ordered) {
    if (!row || row.product_id !== productId) continue;
    if (row.status !== 'visible' || (row.parent_id ?? null) !== null) continue;
    if (row.role !== ROLE_AI_CUSTOMER || row.share_status !== 'active') continue;
    if (row.tree_public !== true || row.blocked === true) continue;
    if (!row.owner_id || row.author_id === row.owner_id) continue;
    if (row.owner_replied === true) continue;
    const created = new Date(row.created_at);
    items.push({
      tree: short(row.tree_id),
      moment: row.target_kind === 'moment' ? short(row.moment_id) : '-',
      comment: short(row.comment_id),
      owner: short(row.owner_id),
      body: bodyPreview(row.body),
      elapsed: elapsedText(now - created.getTime())
    });
    if (items.length >= limit) break;
  }
  return items;
}

/** 한 줄 출력(순수). */
export const formatItem = (item) =>
  `트리 ${item.tree} · 순간 ${item.moment} · 댓글 ${item.comment} · 주인 ${item.owner} · ${item.elapsed} 전 · "${item.body}"`;

const USAGE = [
  '사용법: node tools/ai-reply-queue.mjs [--limit <1-200>] [--env <API .env 경로>]',
  '읽기 전용이다. 주인이 아직 답하지 않은 AI 명예회원 댓글을 보여 준다.'
].join('\n');

async function main() {
  let args;
  try {
    args = parseQueueArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    console.error(USAGE);
    process.exit(EXIT.usage);
  }
  let pool = null;
  let code = EXIT.ok;
  try {
    const parsed = parseEnvFile(await readFile(args.envPath, 'utf8'));
    const databaseUrl = parsed.LOVETREE_DATABASE_URL || '';
    const productId = parsed.LOVETREE_PRODUCT_ID || '';
    if (!databaseUrl) throw Object.assign(new Error('DB 연결 설정이 비어 있습니다.'), { exit: EXIT.usage });
    if (!productId) throw Object.assign(new Error('제품 설정이 비어 있습니다.'), { exit: EXIT.usage });
    pool = await createPool(databaseUrl, { max: 1, connectionTimeoutMillis: 8000 });
    const rows = await readCandidates(pool, productId);
    const items = pendingReplies(rows, { productId, limit: args.limit });
    console.log(`답글 대기 댓글 ${items.length}건 (읽기 전용, 오래된 순)`);
    if (rows.length >= SCAN_CAP) console.log(`주의: 후보가 ${SCAN_CAP}건에서 잘렸습니다. 오래된 댓글만 보였을 수 있습니다.`);
    for (const item of items) console.log(formatItem(item));
  } catch (error) {
    if (error.exit === EXIT.usage) {
      console.error(error.message);
      code = EXIT.usage;
    } else {
      console.error('조회를 끝내지 못했습니다. 연결 설정과 DB 상태를 확인하세요.');
      code = EXIT.failed;
    }
  } finally {
    if (pool) await pool.end().catch(() => {});
  }
  process.exitCode = code;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
