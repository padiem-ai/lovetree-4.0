import { createHmac } from 'node:crypto';
import { assertServiceUrl } from './http-client.js';

// 재시도: 1분·5분·30분·2시간·12시간. 마지막 간격을 넘기면 '실패'로 남는다.
export const RETRY_DELAYS_MS = Object.freeze([60_000, 300_000, 1_800_000, 7_200_000, 43_200_000]);
export const OUTBOX_SITE_KEY = 'lovetree';

// #1917 47번: 기록에 남길 오류는 한 줄로 줄이고, 주소·머리에 실린 비밀값은 가린다.
const SECRET_IN_TEXT = /((?:token|secret|password|signature|key|authorization)\s*[=:]\s*)(\S+)/gi;
export function outboxErrorLine(error) {
  const text = String(error && error.message ? error.message : error ?? '').replace(/\s+/g, ' ').trim();
  return text.replace(SECRET_IN_TEXT, (_match, head) => head + '***').slice(0, 300);
}

export function createFeedbackOutboxDispatcher({
  outbox, receiverUrl = '', secret = '', siteKey = OUTBOX_SITE_KEY,
  fetchImpl = fetch, now = () => Date.now(), log = () => {}
} = {}) {
  let running = false;
  function configured() {
    if (!receiverUrl || !secret) return false;
    try { assertServiceUrl(receiverUrl, '보낼 주소'); return true; }
    catch (error) { log({ event: 'outbox_config_invalid', error: outboxErrorLine(error) }); return false; }
  }
  async function sendOne(row) {
    const body = JSON.stringify(row.payload || {});
    const at = String(now());
    const signature = createHmac('sha256', secret).update(`${at}\n${siteKey}\n${body}`, 'utf8').digest('hex');
    const response = await fetchImpl(receiverUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-lt-site': siteKey,
        'x-lt-timestamp': at,
        'x-lt-signature': 'sha256=' + signature
      },
      body
    });
    const status = Number(response?.status) || null;
    return { ok: status !== null && status >= 200 && status < 300, status };
  }
  async function drain({ limit = 20 } = {}) {
    if (running || !outbox || !configured()) return 0;
    running = true;
    let sent = 0;
    try {
      for (const row of await outbox.due({ limit })) {
        let result = { ok: false, status: null };
        let lastError = '';
        try { result = await sendOne(row); }
        catch (error) {
          lastError = outboxErrorLine(error);
          log({ event: 'outbox_send_error', id: row.id, kind: row.kind ?? null, error: lastError });
        }
        if (result.ok) {
          if (await outbox.markSent({ id: row.id })) sent += 1;
          continue;
        }
        const attempts = Number(row.attempts || 0) + 1;
        const failed = attempts >= RETRY_DELAYS_MS.length;
        const delay = RETRY_DELAYS_MS[Math.min(attempts - 1, RETRY_DELAYS_MS.length - 1)];
        await outbox.markAttempt({
          id: row.id, attempts,
          nextAttemptAt: new Date(now() + delay).toISOString(),
          failed
        });
        // #1917 47번: 다섯 번 실패해 포기하는 일은 조용히 지나가면 안 된다 — 무엇을·몇 번·마지막 오류를 남긴다.
        if (failed) {
          log({
            event: 'outbox_give_up',
            id: row.id,
            kind: row.kind ?? null,
            feedbackId: row.feedbackId ?? null,
            eventKey: row.eventKey ?? null,
            attempts,
            error: lastError || (result.status ? 'HTTP ' + result.status : '응답 없음')
          });
        }
      }
    } catch (error) {
      log({ event: 'outbox_drain_failed', error: outboxErrorLine(error) });
    } finally {
      running = false;
    }
    return sent;
  }
  return { drain, configured };
}

