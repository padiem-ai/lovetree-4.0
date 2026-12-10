import { sanctionEmailHashCandidates } from './member-sanctions.js';

/** 내부 전용: 검증된 access 토큰이 인증한 계정의 이메일을 모아 둔다. */
// emailHashSecret: 재가입 막기 해시(HMAC)의 서버 비밀값 — 계정 서비스와 같은 값(LOVETREE_PROXY_SECRET)이어야 한다.
export function createAccountEmailStore({ repo, productId, verify, now = () => new Date(), onAccountSeen = null, emailHashSecret = '' }) {
  if (!repo || typeof repo.upsertEmail !== 'function' || typeof repo.emailFor !== 'function') throw new Error('account repo가 필요합니다');
  if (typeof verify !== 'function') throw new Error('토큰 검증기가 필요합니다');

  return async (request) => {
    if (request?.path !== '/internal/account/email') return { status: 404, body: { error: { code: 'not_found' } } };
    if (request?.method !== 'POST') return { status: 405, body: { error: { code: 'method_not_allowed' } } };

    let body;
    try {
      const raw = typeof request.body === 'string' || Buffer.isBuffer(request.body) ? request.body : JSON.stringify(request.body ?? {});
      body = JSON.parse(Buffer.isBuffer(raw) ? raw.toString('utf8') : raw);
    } catch {
      return { status: 400, body: { error: { code: 'invalid_json', message: 'JSON 본문을 읽을 수 없습니다.' } } };
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return { status: 400, body: { error: { code: 'invalid_body' } } };
    }

    const header = request?.headers?.authorization ?? request?.headers?.Authorization;
    const raw = Array.isArray(header) ? header[0] : header;
    if (typeof raw !== 'string' || !/\bBearer\s+/i.test(raw)) {
      return { status: 401, body: { error: { code: 'unauthorized' } } };
    }

    let verified;
    try {
      verified = await verify(raw.replace(/^Bearer\s+/i, '').trim());
    } catch (error) {
      // 서명·만료 문제와 키 조회 장애를 구분한다(인증 경계와 같은 코드 공유).
      if (error?.message === 'jwks_unavailable' || error instanceof TypeError) {
        return { status: 503, body: { error: { code: 'authentication_unavailable', message: '토큰 검증을 준비하는 중이에요. 잠시 후 다시 시도해 주세요.' } } };
      }
      return { status: 401, body: { error: { code: 'unauthorized' } } };
    }

    const canonical = verified?.accountId ?? verified?.subject;
    let email = typeof body.email === 'string' ? body.email.trim() : '';

    if (typeof canonical !== 'string' || !/^sub_[A-Za-z0-9_-]{1,128}$/.test(canonical)) {
      return { status: 401, body: { error: { code: 'unauthorized' } } };
    }
    if (body.canonical_subject_id !== undefined
        && (typeof body.canonical_subject_id !== 'string' || body.canonical_subject_id !== canonical)) {
      return { status: 400, body: { error: { code: 'subject_mismatch', message: '토큰이 인증한 계정과 본문의 계정이 다릅니다.' } } };
    }
    if (!email || email.length > 320 || /[\u0000-\u001f\u007f]/.test(email)) {
      return { status: 400, body: { error: { code: 'invalid_email' } } };
    }

    let stored;
    try { stored = await repo.emailFor({ productId, subjectId: canonical }); }
    catch { return { status: 503, body: { error: { code: 'account_email_unavailable', message: '이메일을 확인하지 못했어요. 다시 로그인하면 채워집니다.' } } }; }

    // #2351 3단계: 강제 탈퇴로 막힌 이메일이면 새 계정으로는 맡지 않는다(이미 있는 계정 행은 그대로 둔다).
    if (!(typeof stored === 'string' && stored.trim()) && typeof repo.isSanctionedEmail === 'function') {
      let blocked = false;
      // 새 해시(HMAC)와 옛 해시(SHA-256, #2377 시기의 행) 둘 다 본다 — 옛 행은 1년 정리로 저절로 사라진다.
      try {
        for (const emailHash of sanctionEmailHashCandidates(email, emailHashSecret)) {
          if (await repo.isSanctionedEmail({ productId, emailHash })) { blocked = true; break; }
        }
      }
      catch { return { status: 503, body: { error: { code: 'account_email_unavailable', message: '이메일을 확인하지 못했어요. 다시 로그인하면 채워집니다.' } } }; }
      if (blocked) return { status: 403, body: { error: { code: 'account_email_blocked', message: '이 이메일로는 다시 가입할 수 없어요.' } } };
    }

    // 이미 저장된 이메일은 요청 본문으로 바꾸지 않는다 — 본문을 고친 요청은 기록만 남기고 저장값을 지킨다.
    if (typeof stored === 'string' && stored.trim()) {
      if (stored.trim().toLowerCase() !== email.toLowerCase()) console.warn('[lovetree-account-email]', JSON.stringify({ result: 'overwrite_attempt' }));
      email = stored.trim();
    }

    try {
      await repo.upsertEmail({ productId, subjectId: canonical, email, at: now().toISOString() });
    } catch {
      return { status: 503, body: { error: { code: 'account_email_unavailable', message: '이메일을 저장하지 못했어요. 다시 로그인하면 채워집니다.' } } };
    }
    // 2026-11-30: 첫 로그인(이메일 기록) 때 공개 아이디가 없으면 랜덤으로 만든다.
    // 핸들 준비 실패가 로그인을 막지 않는다 — 다음 로그인에서 다시 시도하고, 공개 화면은 '이름 없는 정원사'로 읽는다.
    if (typeof onAccountSeen === 'function') {
      try { await onAccountSeen({ productId, subjectId: canonical }); }
      catch { console.warn('[lovetree-account-email]', JSON.stringify({ result: 'handle_ensure_failed' })); }
    }
    return { status: 200, body: { ok: true } };
  };
}
