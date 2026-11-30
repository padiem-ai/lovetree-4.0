import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createPool } from '../server/db/postgres.js';
import { createAccountRepo } from '../server/db/account-postgres.js';
import { createAdminRoleRepo } from '../server/db/admin-roles-postgres.js';
import { createAdminRoleService } from '../server/admin-roles.js';
import { createHandleRepo } from '../server/db/handles-postgres.js';
import { createNoticeRepo } from '../server/db/notice-postgres.js';
import { createNoticeService, normalizeNotice } from '../server/notice-service.js';

const COMMANDS = new Set(['create','live','end','list','preview']);

export function parseNoticeArgs(argv = []) {
  const result = { command: '', file: '', id: '', actor: 'ops-cli', apply: false };
  const args = [...argv];
  if (args.length) result.command = args.shift();
  if (!COMMANDS.has(result.command)) throw new Error('명령은 create·live·end·list·preview 중 하나입니다.');
  while (args.length) {
    const flag = args.shift();
    if (flag === '--apply') { result.apply = true; continue; }
    if (!['--file','--id','--actor'].includes(flag)) throw new Error('알 수 없는 인자입니다: ' + flag);
    const value = args.shift();
    if (!value || value.startsWith('--')) throw new Error(flag + ' 값이 필요합니다.');
    result[flag.slice(2)] = value;
  }
  if ((result.command === 'create' || result.command === 'preview') && !result.file) throw new Error('create·preview에는 --file이 필요합니다.');
  if ((result.command === 'live' || result.command === 'end') && !result.id) throw new Error('live·end에는 --id가 필요합니다.');
  return result;
}

function summary(row) {
  return {
    id: row.id || null,
    kind: row.kind,
    priority: row.priority,
    title: row.title,
    channels: row.channels,
    pinned: Boolean(row.pinned),
    status: row.status || null,
    endsAt: row.endsAt || null
  };
}

async function loadFile(path) {
  const text = await readFile(path, 'utf8');
  return JSON.parse(text);
}

async function main() {
  const args = parseNoticeArgs(process.argv.slice(2));
  const productId = process.env.LOVETREE_PRODUCT_ID;
  const databaseUrl = process.env.LOVETREE_DATABASE_URL;
  if (!productId || !databaseUrl) throw new Error('제품 id와 저장 주소 설정이 필요합니다.');
  const pool = await createPool(databaseUrl);
  try {
    const admin = createAdminRoleService({ store: createAdminRoleRepo(pool), productId });
    const service = createNoticeService({
      repo: createNoticeRepo(pool),
      productId,
      admin,
      createdAtFor: ({ productId: p, subjectId: s }) => pool.query(
        'SELECT created_at FROM lovetree_account_emails WHERE product_id = $1 AND subject_id = $2',
        [p, s]
      ).then(({ rows }) => rows[0] ? rows[0].created_at.toISOString() : null),
      handleSourceFor: async ({ productId: p, subjectId: s }) => (await createHandleRepo(pool).get({ productId: p, subjectId: s }))?.source || null
    });
    if (args.command === 'create') {
      const input = await loadFile(args.file);
      if (!args.apply) {
        const normalized = normalizeNotice(input);
        console.log(JSON.stringify({ mode: 'DRY_RUN', command: 'create', notice: summary(normalized) }));
      } else {
        const row = await service.create(input, args.actor);
        console.log(JSON.stringify({ mode: 'APPLY', command: 'create', notice: summary(row) }));
      }
      return;
    }
    if (args.command === 'preview') {
      const input = await loadFile(args.file);
      const result = await service.preview(input, args.actor);
      console.log(JSON.stringify({ mode: 'READ_ONLY', command: 'preview', count: result.count }));
      return;
    }
    if (args.command === 'list') {
      const result = await service.adminList();
      console.log(JSON.stringify({ mode: 'READ_ONLY', command: 'list', items: result.items.map(summary) }));
      return;
    }
    const current = await service.adminList();
    const row = current.items.find((item) => item.id === args.id);
    if (!args.apply) {
      console.log(JSON.stringify({ mode: 'DRY_RUN', command: args.command, notice: row ? summary(row) : null, id: args.id }));
      return;
    }
    const updated = await service[args.command](args.id, args.actor);
    console.log(JSON.stringify({ mode: 'APPLY', command: args.command, notice: summary(updated) }));
  } finally {
    await pool.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => { console.error(String(error?.message || error)); process.exitCode = 1; });
}
