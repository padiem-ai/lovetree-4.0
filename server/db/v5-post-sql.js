// #3376 회원의 짧은 글 저장소가 함께 쓰는 것.
import { suspendedOwnerSql } from './social-visibility-sql.js';
import { ROLE_TESTER } from '../admin-roles.js';

export const iso = value => value instanceof Date ? value.toISOString() : value ? String(value) : null;
/** 표가 아직 없는 구간(마이그레이션 전). */
export const tableMissing = error => error?.code === '42P01';
/** 기록을 한 번도 저장하지 않은 회원: 워크스페이스 줄이 없어 외래키가 막는다. */
export const noWorkspace = error => error?.code === '23503' && /workspace_fk$/.test(String(error.constraint || ''));
/** 공감 · 보탠 수에서 시험 계정과 정지된 회원의 것은 뺀다(댓글의 공감 수와 같은 규칙). */
export const countedSql = alias => `NOT ${suspendedOwnerSql(`${alias}.product_id`, `${alias}.subject_id`)}
  AND NOT EXISTS (SELECT 1 FROM lovetree_product_roles pr WHERE pr.product_id=${alias}.product_id AND pr.subject_id=${alias}.subject_id AND pr.role='${ROLE_TESTER}')`;
/** 저장소 한 번의 일. 표가 없으면 { missing: true }, 기록 줄이 없는 회원이면 { noWorkspace: true } 로 답한다. */
export async function settled(work) {
  try { return { missing: false, ...await work() }; }
  catch (error) {
    if (tableMissing(error)) return { missing: true };
    if (noWorkspace(error)) return { missing: false, noWorkspace: true };
    throw error;
  }
}
/** 한 회원의 수를 세고 넣는 일을 차례로 한다. 같은 때 여러 번 눌러도 정한 수를 넘지 않는다. */
export async function inTurn(pool, { name, productId, subjectId }, work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))', [name, JSON.stringify([productId, subjectId])]);
    const out = await work(client);
    await client.query('COMMIT');
    return out;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
}
