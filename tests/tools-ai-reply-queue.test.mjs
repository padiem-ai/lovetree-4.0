import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CANDIDATE_SQL, parseQueueArgs, readCandidates, pendingReplies, formatItem, bodyPreview, elapsedText, maskEmails
} from '../tools/ai-reply-queue.mjs';

const PRODUCT = 'product-test';
const NOW = Date.parse('2026-12-07T12:00:00Z');
const FULL_ID = 'c_0123456789abcdef0123456789abcdef';

/** 통과하는 기본 후보 행. 테스트마다 덮어써서 한 조건만 바꾼다. */
const base = (over = {}) => ({
  product_id: PRODUCT,
  comment_id: FULL_ID,
  status: 'visible',
  parent_id: null,
  target_kind: 'tree',
  moment_id: '',
  author_id: 'sub_fan0000000000000000',
  body: '좋은 곡이에요',
  created_at: new Date(NOW - 3 * 3600_000),
  share_id: 'share-test-000000000000',
  tree_id: 'tree_0123456789abcdef',
  owner_id: 'sub_ai000000000000000000',
  share_status: 'active',
  role: 'ai_customer',
  tree_public: true,
  blocked: false,
  owner_replied: false,
  ...over
});

const run = (rows, opts = {}) => pendingReplies(rows, { productId: PRODUCT, now: NOW, ...opts });

test('인자: 기본값, 범위, 쓰기 옵션 거절', () => {
  assert.deepEqual(parseQueueArgs([]).limit, 50);
  assert.equal(parseQueueArgs(['--limit', '200']).limit, 200);
  assert.throws(() => parseQueueArgs(['--limit', '0']), /1에서 200/);
  assert.throws(() => parseQueueArgs(['--limit', '201']), /1에서 200/);
  assert.throws(() => parseQueueArgs(['--env', '']), /--env/);
  for (const flag of ['--apply', '--post', '--write', '--reply']) {
    assert.throws(() => parseQueueArgs([flag]), /모르는 인자/, flag);
  }
});

test('찾기 SQL은 읽기만 하고, 제품·AI 명예회원 주인으로 좁힌다', () => {
  assert.match(CANDIDATE_SQL.trim(), /^SELECT /);
  assert.doesNotMatch(CANDIDATE_SQL, /\b(insert|update|delete|alter|drop|create|truncate|grant|begin|commit)\b/i);
  assert.match(CANDIDATE_SQL, /c\.product_id=\$1/);
  assert.match(CANDIDATE_SQL, /r\.role='ai_customer'/);
});

test('주인이 아직 답하지 않은 최상위 AI 명예회원 댓글은 대기 목록에 나온다', () => {
  const items = run([base()]);
  assert.equal(items.length, 1);
  assert.equal(items[0].owner, 'sub_ai00');
  assert.equal(items[0].moment, '-');
  assert.equal(items[0].elapsed, '3시간');
});

test('조건을 하나씩 어기면 대기 목록에서 빠진다', () => {
  const cases = {
    '주인이 이미 답했다': { owner_replied: true },
    '주인이 자기 트리에 단 댓글': { author_id: 'sub_ai000000000000000000' },
    '주인 역할이 AI 명예회원이 아니다(시험 계정)': { role: 'tester' },
    '역할 없음': { role: null },
    '공개되지 않은 트리(비공개·숨김 포함)': { tree_public: false },
    '차단한 사이': { blocked: true },
    '답글(한 단계 아래)': { parent_id: 'c_parent' },
    '지워진 댓글': { status: 'deleted' },
    '가려진 댓글': { status: 'hidden' },
    '공유가 해제됨': { share_status: 'revoked' },
    '다른 제품': { product_id: 'other-product' },
    '주인 식별자 없음': { owner_id: '' }
  };
  for (const [label, over] of Object.entries(cases)) {
    assert.deepEqual(run([base(over)]), [], label);
  }
});

test('주인의 보이는 답이 없으면 대기에 나온다', () => {
  assert.equal(run([base({ owner_replied: false })]).length, 1);
});

test('순간 댓글은 순간 번호 앞 8자를 보인다', () => {
  const [item] = run([base({ target_kind: 'moment', moment_id: 'm_abcdef0123456789' })]);
  assert.equal(item.moment, 'm_abcdef');
});

test('오래된 순으로 내고, 한도에서 멈춘다', () => {
  const rows = [
    base({ comment_id: 'c_b', created_at: new Date(NOW - 1000) }),
    base({ comment_id: 'c_a', created_at: new Date(NOW - 5 * 86400_000) }),
    base({ comment_id: 'c_c', created_at: new Date(NOW - 2 * 3600_000) })
  ];
  assert.deepEqual(run(rows).map(item => item.comment), ['c_a', 'c_c', 'c_b']);
  assert.equal(run(rows, { limit: 2 }).length, 2);
  assert.equal(run(rows, { limit: 2 })[0].elapsed, '5일');
});

test('출력에는 이메일도, 전체 식별자도 없다', () => {
  const row = base({ body: '문의는 fan.name@example.com 으로 주세요\n줄바꿈 포함 본문입니다 아주 길게 이어지는 문장' });
  const [item] = run([row]);
  const line = formatItem(item);
  assert.doesNotMatch(line, /@|example\.com/);
  assert.doesNotMatch(line, /sub_ai000000000000000000|tree_0123456789abcdef|c_0123456789abcdef0123456789abcdef/);
  assert.match(line, /\[이메일\]/);
  assert.equal(item.body.length <= 40, true);
  assert.doesNotMatch(item.body, /\n/);
});

test('본문은 글자 단위로 앞 40자만 쓴다', () => {
  const body = '가'.repeat(60);
  assert.equal(bodyPreview(body), '가'.repeat(40));
  assert.equal(bodyPreview('a\n\n  b'), 'a b');
});

test('경과 시간은 분·시간·일로 쓴다', () => {
  assert.equal(elapsedText(-5), '0분');
  assert.equal(elapsedText(59 * 60000), '59분');
  assert.equal(elapsedText(23 * 3600_000), '23시간');
  assert.equal(elapsedText(49 * 3600_000), '2일');
  assert.equal(maskEmails('a@b.co 와 c@d.kr'), '[이메일] 와 [이메일]');
});

// ---- 읽기 전용 트랜잭션과 연결 반환 ----

function fakePool({ failSelect = false, failRollback = false } = {}) {
  const calls = [];
  const released = [];
  const client = {
    async query(sql, params) {
      calls.push({ sql: String(sql).trim().split(/\s+/)[0], params });
      if (sql === CANDIDATE_SQL && failSelect) throw new Error('select failed');
      if (sql === 'ROLLBACK' && failRollback) throw new Error('rollback failed');
      return { rows: sql === CANDIDATE_SQL ? [base()] : [] };
    },
    release(error) { released.push(error); }
  };
  return { calls, released, pool: { async connect() { return client; } } };
}

test('찾기는 읽기 전용 트랜잭션에서 한 번 조회하고 커밋한 뒤 연결을 돌려준다', async () => {
  const fake = fakePool();
  const rows = await readCandidates(fake.pool, PRODUCT);
  assert.equal(rows.length, 1);
  assert.deepEqual(fake.calls.map(call => call.sql), ['BEGIN', 'SELECT', 'COMMIT']);
  assert.equal(fake.calls[0].sql, 'BEGIN');
  assert.match(CANDIDATE_SQL, /^\s*SELECT/);
  assert.deepEqual(fake.calls[1].params, [PRODUCT]);
  assert.deepEqual(fake.released, [undefined]);
});

test('조회가 실패하면 롤백하고 원래 오류를 올린 뒤 연결을 돌려준다', async () => {
  const fake = fakePool({ failSelect: true });
  await assert.rejects(readCandidates(fake.pool, PRODUCT), /select failed/);
  assert.deepEqual(fake.calls.map(call => call.sql), ['BEGIN', 'SELECT', 'ROLLBACK']);
  assert.deepEqual(fake.released, [undefined]);
});

test('롤백도 실패하면 원래 오류를 올리고, 연결은 버리도록 돌려준다', async () => {
  const fake = fakePool({ failSelect: true, failRollback: true });
  await assert.rejects(readCandidates(fake.pool, PRODUCT), /select failed/);
  assert.equal(fake.released.length, 1);
  assert.match(fake.released[0].message, /rollback failed/);
});
