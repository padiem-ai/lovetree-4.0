#!/usr/bin/env node
// #2010 — AI 고객 페르소나 키 운영 도구(서버 위에서 운영자가 실행). 운영자 API 와 **같은 서버 함수**를 쓴다:
// createPersonaKeyService(...).issue / list / revoke. SQL 을 직접 쓰지 않는다.
//
// 키 원문은 화면에 찍지 않는다. 발급하면 --out 으로 지정한 **저장소 밖** 파일에 바로 쓰고(없던 파일만, 권한 0600),
// 화면에는 키 id 와 구분용 앞 글자만 보인다. 계정은 이메일이나 계정 식별자로 지정하고 둘 다 화면에는 가려서 보인다.
//
// 쓰는 법:
//   node tools/persona-key.mjs issue  (--email <AI 고객 이메일> | --account <계정 식별자 또는 앞 12자>) --out <키 파일> [--env <경로>]
//   node tools/persona-key.mjs list   [--email <이메일> | --account <계정 식별자>] [--env <경로>]
//   node tools/persona-key.mjs revoke --key <키 id> [--env <경로>]
// 종료 코드: 0 성공, 2 설정·인자 문제, 3 계정을 못 찾음, 4 서버 함수가 거절(AI 고객 아님·없는 키 등).

import { open, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnvFile } from './env-file.mjs';

const DEFAULT_ENV = '/opt/padiem/lovetree-api/.env';
const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ACTOR = 'operator:persona-key-tool';
const COMMANDS = new Set(['issue', 'list', 'revoke']);

/** 인자 검사(순수) — 잘못된 값은 한 줄 이유로 거부한다. */
export function parsePersonaKeyArgs(argv) {
  const [command, ...rest] = argv;
  if (!COMMANDS.has(command)) throw new Error('명령은 issue | list | revoke 중 하나여야 합니다.');
  const args = { command, email: null, account: null, keyId: null, out: null, envPath: DEFAULT_ENV };
  for (let i = 0; i < rest.length; i += 1) {
    const flag = rest[i];
    const value = rest[i + 1] ?? '';
    if (flag === '--email') args.email = value;
    else if (flag === '--account') args.account = value;
    else if (flag === '--key') args.keyId = value;
    else if (flag === '--out') args.out = value;
    else if (flag === '--env') args.envPath = value;
    else throw new Error('모르는 인자입니다.');
    i += 1;
  }
  if (args.email && args.account) throw new Error('--email 과 --account 는 하나만 씁니다.');
  if (command === 'issue') {
    if (!args.email && !args.account) throw new Error('발급할 계정이 필요합니다(--email 또는 --account).');
    if (!args.out) throw new Error('키를 쓸 파일 경로가 필요합니다(--out). 키는 화면에 찍지 않습니다.');
  }
  if (command === 'revoke' && !/^pk_[0-9a-f]{16}$/.test(args.keyId ?? '')) throw new Error('끊을 키 id 가 필요합니다(--key pk_…).');
  if (!args.envPath) throw new Error('환경 파일 경로(--env)가 비어 있습니다.');
  return args;
}

/** 출력용 가림 — 이메일·계정 식별자를 화면에 남기지 않는다. */
export const mask = (value) => createHash('sha256').update(String(value ?? '')).digest('hex').slice(0, 8);

/** 키 파일 자리 검사: 저장소(설치 폴더) 안에는 쓰지 않는다. */
export function keyFileTarget(out, appRoot = APP_ROOT) {
  const target = resolve(String(out ?? ''));
  const inside = relative(resolve(appRoot), target);
  if (!inside || (!inside.startsWith('..') && !isAbsolute(inside))) throw new Error('키 파일은 저장소(설치 폴더) 밖에 두어야 합니다.');
  return target;
}

/** 키 원문을 파일에 쓴다. 이미 있는 파일은 덮어쓰지 않고(wx), 주인만 읽고 쓰게(0600) 만든다. */
export async function writeKeyFile(target, plainKey) {
  const handle = await open(target, 'wx', 0o600);
  try { await handle.writeFile(plainKey + '\n', 'utf8'); await handle.chmod(0o600).catch(() => {}); }
  finally { await handle.close(); }
}

/**
 * 명령 실행(순수하게 주입 받는다 — 시험이 같은 함수를 메모리 저장소로 돌린다).
 * service: createPersonaKeyService 의 결과. accountByEmail: 이메일 → 계정 식별자(없으면 null).
 */
export async function runPersonaKeyCommand({
  args, service, accountByEmail, subjectsForPrefix, print, appRoot = APP_ROOT, saveKey = writeKeyFile
}) {
  let subjectId = args.account || null;
  try {
    if (args.command !== 'revoke' && args.email) {
      subjectId = await accountByEmail(args.email);
      if (!subjectId) {
        print('메일에 연결된 계정을 찾지 못했어요. 최근 계정 목록에서 확인한 식별자를 --account에 넣어 주세요.');
        return 3;
      }
    } else if (args.command !== 'revoke' && subjectId?.length === 12 && subjectsForPrefix) {
      const matches = await subjectsForPrefix(subjectId);
      if (matches.length !== 1) {
        print('앞 12자로 계정 하나를 찾지 못했어요. 전체 식별자를 넣어 주세요.');
        return 3;
      }
      [subjectId] = matches;
    }
    if (args.command === 'issue') {
      // 파일 자리를 먼저 본다 — 쓸 수 없는 자리면 키를 만들지 않는다.
      const target = keyFileTarget(args.out, appRoot);
      const issued = await service.issue({ subjectId, createdBy: ACTOR });
      try { await saveKey(target, issued.plainKey); }
      catch (error) {
        // 파일에 쓰지 못한 키는 아무도 모른다. 쓸모없는 키가 남지 않게 바로 끊는다.
        await service.revoke({ keyId: issued.key.id, revokedBy: ACTOR }).catch(() => {});
        print('키 파일을 쓰지 못해 방금 만든 키를 끊었어요: ' + String(error?.code || error?.message || '오류').slice(0, 60));
        return 2;
      }
      print('발급: 키 id ' + issued.key.id + ' · 앞 글자 ' + issued.key.prefix + ' · 계정 #' + mask(subjectId));
      print('키 원문은 지정한 파일에만 썼어요(권한 0600). 화면에는 찍지 않습니다.');
      return 0;
    }
    if (args.command === 'revoke') {
      const revoked = await service.revoke({ keyId: args.keyId, revokedBy: ACTOR });
      print('끊음: 키 id ' + revoked.key.id + ' · 끊은 때 ' + revoked.key.revokedAt + ' · 끝낸 세션 ' + revoked.sessionsEnded + '개');
      return 0;
    }
    const keys = await service.list({ subjectId });
    for (const key of keys) {
      print('- ' + key.id + ' · ' + key.prefix + ' · 계정 #' + mask(key.account) + ' · 만든 때 ' + key.createdAt
        + ' · ' + (key.revokedAt ? '끊음 ' + key.revokedAt : '쓰는 중') + ' · 마지막 사용 ' + (key.lastUsedAt ?? '없음'));
    }
    print('키 ' + keys.length + '개');
    return 0;
  } catch (error) {
    // 서버 함수의 거절(코드와 쉬운 글)만 보여 준다. 키·계정 값은 싣지 않는다.
    if (typeof error?.status === 'number' && typeof error?.code === 'string') { print('거절: ' + error.code + ' — ' + error.message); return 4; }
    print('계정이나 키 기록을 처리하지 못했어요.');
    return 2;
  }
}

async function main() {
  let args;
  try { args = parsePersonaKeyArgs(process.argv.slice(2)); }
  catch (error) { console.error(String(error?.message ?? error)); process.exit(2); }
  const parsed = parseEnvFile(await readFile(args.envPath, 'utf8'));
  const databaseUrl = parsed.LOVETREE_DATABASE_URL || '';
  const productId = parsed.LOVETREE_PRODUCT_ID || '';
  if (!databaseUrl || !productId) { console.error('DB 연결 또는 제품 설정이 비어 있습니다.'); process.exit(2); }
  // 서버 모듈은 실행할 때만 불러온다(시험은 위 함수들만 쓴다).
  const { createPool } = await import('../server/db/postgres.js');
  const { createAdminRoleRepo } = await import('../server/db/admin-roles-postgres.js');
  const { createAdminRoleService } = await import('../server/admin-roles.js');
  const { createAccountSeenRepo } = await import('../server/db/account-seen-postgres.js');
  const { createPersonaKeyRepo } = await import('../server/db/persona-keys-postgres.js');
  const { createPersonaKeyService } = await import('../server/persona-key.js');
  const pool = await createPool(databaseUrl, { max: 2 });
  let code = 2;
  try {
    const admin = createAdminRoleService({ store: createAdminRoleRepo(pool), productId });
    const service = createPersonaKeyService({ repo: createPersonaKeyRepo(pool), admin, productId });
    const accountSeen = createAccountSeenRepo(pool);
    code = await runPersonaKeyCommand({
      args, service, print: (line) => console.log(line),
      accountByEmail: async email => {
        const rows = await accountSeen.listRecent({ productId, email, limit: 2 });
        return rows.length === 1 ? rows[0].subjectId : null;
      },
      subjectsForPrefix: prefix => accountSeen.subjectsForPrefix({ productId, prefix })
    });
  } finally {
    await pool.end().catch(() => {});
  }
  process.exit(code);
}

if (process.argv[1]?.split(String.fromCharCode(92)).join('/').endsWith('tools/persona-key.mjs')) {
  main().catch(() => { console.error('계정이나 키 도구를 열지 못했어요.'); process.exit(2); });
}
