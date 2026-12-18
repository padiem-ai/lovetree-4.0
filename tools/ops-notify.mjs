#!/usr/bin/env node
// #2845: 셸 스크립트(DB 일일 백업·되살리기 시험)가 쓰는 운영 알림 보내기 도구.
// 서버(server/ops-notify.js)와 같은 길·같은 머리말·같은 본문 모양으로 한 줄 알림을 보낸다.
// 주소·키는 .env 에서만 읽고 값은 절대 출력하지 않는다(환경 변수 이름은 server/ops-notify.js 한 곳에만 있다).
//
// 실행: node /opt/padiem/lovetree-api/tools/ops-notify.mjs --kind backup_failed --source-id daily-backup-20261218 --env /opt/padiem/lovetree-api/.env
// 결과: LOVETREE_OPS_NOTIFY=sent | skipped reason=... (키·주소·본문 값은 찍지 않는다). 실패해도 스크립트의 본래 결과를 바꾸지 않도록
//       보내지 못함도 종료 코드 0으로 끝내고 마지막 줄에만 남긴다(잘못된 인자·.env 를 못 읽음만 2).
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseEnvFile } from './env-file.mjs';
import { createOpsNotifier, OPS_NOTIFY_URL_ENV, OPS_NOTIFY_KEY_ENV } from '../server/ops-notify.js';

export function parseNotifyArgs(argv) {
  const args = { kind: '', sourceId: '', envPath: '/opt/padiem/lovetree-api/.env' };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key === '--kind') args.kind = argv[++i] ?? '';
    else if (key === '--source-id') args.sourceId = argv[++i] ?? '';
    else if (key === '--env') args.envPath = argv[++i] ?? '';
    else throw new Error(`모르는 인자: ${key}`);
  }
  if (!args.kind) throw new Error('--kind 가 필요합니다.');
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(args.sourceId)) throw new Error('--source-id 는 영문·숫자·-·_ 1~128자여야 합니다.');
  if (!args.envPath) throw new Error('--env 경로가 비어 있습니다.');
  return args;
}

export async function runOpsNotify(argv, { readFileImpl = readFile, log = (line) => console.log(line), env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const args = parseNotifyArgs(argv);
  let text = '';
  try {
    text = await readFileImpl(args.envPath, 'utf8');
  } catch {
    log('LOVETREE_OPS_NOTIFY=skipped reason=env_unreadable');
    return { sent: false, reason: 'env_unreadable' };
  }
  const fileEnv = parseEnvFile(text);
  // 키가 없으면 보내지 않는다(createOpsNotifier 와 같은 판단). 값은 만들어진 객체 밖으로 내지 않는다.
  const notifier = createOpsNotifier({
    env: { [OPS_NOTIFY_URL_ENV]: fileEnv[OPS_NOTIFY_URL_ENV] ?? '', [OPS_NOTIFY_KEY_ENV]: fileEnv[OPS_NOTIFY_KEY_ENV] ?? '' },
    fetchImpl
  });
  const result = await notifier.notify({ kind: args.kind, audience: 'real', sourceId: args.sourceId });
  notifier.close();
  log(result?.sent ? 'LOVETREE_OPS_NOTIFY=sent' : `LOVETREE_OPS_NOTIFY=skipped reason=${result?.reason || 'unknown'}`);
  return result;
}

const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMain) {
  try {
    await runOpsNotify(process.argv.slice(2));
    process.exit(0);
  } catch (error) {
    // 인자 오류만 여기로 온다(키·주소 값은 error 에 들어오지 않는다).
    console.error(`LOVETREE_OPS_NOTIFY=invalid ${error?.message || 'bad_args'}`);
    process.exit(2);
  }
}
