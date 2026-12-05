import { sleep } from './browser-runtime.mjs';
import { record } from './result-report.mjs';
export { writeChecks };

async function resolveShareTitle(page, shareId) {
  return page.evaluate(async (id) => {
    const res = await fetch('/api/community/shares', { headers: { accept: 'application/json' }, credentials: 'same-origin' });
    if (!res.ok) return { status: res.status };
    const data = await res.json();
    const items = data.shares || data.items || data.results || [];
    const found = items.find((item) => String(item.shareId || item.id) === String(id));
    return { status: 200, title: found ? String(found.title || '') : null, count: items.length };
  }, shareId).catch((error) => ({ status: 0, error: String(error.message || error) }));
}

async function writeChecks(page, opts) {
  if (!opts.share) {
    record('write-guard', 'write', 'fail', '--write 를 쓰려면 --share <id> 가 필요함');
    return;
  }
  const resolved = await resolveShareTitle(page, opts.share);
  if (resolved.status !== 200 || !resolved.title) {
    record('write-guard', 'write', 'skip', `공유 ${opts.share} 를 발견 목록에서 찾지 못해(상태 ${resolved.status}) 쓰기 검사를 건너뜀`, resolved);
    return;
  }
  const title = resolved.title;
  const cleanup = { reactionToggled: null, commentId: null };

  try {
    const toggle = await page.evaluate(({ title, kind }) => {
      const cards = [...document.querySelectorAll('#community-panel #community-list .community-card')];
      const card = cards.find((c) => (c.querySelector('h3')?.textContent.trim() || '') === title);
      if (!card) return { ok: false, reason: 'card-not-found' };
      const btn = card.querySelector(`button.community-reaction[data-reaction-kind="${kind}"]`);
      if (!btn) return { ok: false, reason: 'button-not-found' };
      const before = btn.getAttribute('aria-pressed') === 'true';
      btn.click();
      return { ok: true, before };
    }, { title, kind: 'heart' });
    if (!toggle.ok) {
      record('write-reaction', 'write', 'warn', `반응 버튼 클릭 실패(${toggle.reason})`);
    } else {
      cleanup.reactionToggled = !toggle.before;
      await sleep(900);
      const after = await page.evaluate(({ title, kind }) => {
        const cards = [...document.querySelectorAll('#community-panel #community-list .community-card')];
        const card = cards.find((c) => (c.querySelector('h3')?.textContent.trim() || '') === title);
        const btn = card?.querySelector(`button.community-reaction[data-reaction-kind="${kind}"]`);
        return btn ? { pressed: btn.getAttribute('aria-pressed') === 'true', label: btn.textContent.trim() } : null;
      }, { title, kind: 'heart' });
      const expected = !toggle.before;
      const ok = after && after.pressed === expected;
      record('write-reaction', 'write', ok ? 'pass' : 'fail',
        ok ? `공감 반응 토글 확인(버튼 텍스트 "${after.label}")` : `반응 상태가 기대(${expected})와 다름: ${JSON.stringify(after)}`);
      const restore = await page.evaluate(({ title, kind, before }) => {
        const cards = [...document.querySelectorAll('#community-panel #community-list .community-card')];
        const card = cards.find((c) => (c.querySelector('h3')?.textContent.trim() || '') === title);
        const btn = card?.querySelector(`button.community-reaction[data-reaction-kind="${kind}"]`);
        if (!btn) return { ok: false };
        if ((btn.getAttribute('aria-pressed') === 'true') !== before) btn.click();
        return { ok: true };
      }, { title, kind: 'heart', before: toggle.before });
      if (restore.ok) cleanup.reactionToggled = null;
      await sleep(700);
    }

    const openOk = await page.evaluate((title) => {
      const cards = [...document.querySelectorAll('#community-panel #community-list .community-card')];
      const card = cards.find((c) => (c.querySelector('h3')?.textContent.trim() || '') === title);
      const details = card?.querySelector('details.community-details');
      if (!details) return false;
      details.open = true;
      details.dispatchEvent(new Event('toggle'));
      return true;
    }, title);
    if (!openOk) {
      record('write-comment', 'write', 'warn', '댓글 영역(details)을 열지 못함');
      return;
    }
    await page.waitForFunction(() => !!document.querySelector('#community-panel .community-comment-form textarea'), null, { timeout: opts.timeout })
      .catch(() => {});
    const body = `배포 확인 댓글 ${Date.now()}`;
    const created = await page.evaluate(({ title, body }) => {
      const cards = [...document.querySelectorAll('#community-panel #community-list .community-card')];
      const card = cards.find((c) => (c.querySelector('h3')?.textContent.trim() || '') === title);
      const form = card?.querySelector('.community-comment-form');
      const input = form?.querySelector('textarea');
      if (!form || !input) return { ok: false, reason: 'no-form' };
      input.value = body;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      form.requestSubmit();
      return { ok: true };
    }, { title, body });
    if (!created.ok) {
      record('write-comment', 'write', 'warn', `댓글 작성 폼 없음(${created.reason})`);
      return;
    }
    const appeared = await page.waitForFunction(
      ({ title, body }) => {
        const cards = [...document.querySelectorAll('#community-panel #community-list .community-card')];
        const card = cards.find((c) => (c.querySelector('h3')?.textContent.trim() || '') === title);
        return !!card && [...card.querySelectorAll('article.community-comment p')].some((p) => p.textContent.trim() === body);
      },
      { title, body },
      { timeout: opts.timeout }
    ).then(() => true).catch(() => false);
    if (!appeared) {
      record('write-comment', 'write', 'fail', '작성한 댓글이 목록에 나타나지 않음');
      return;
    }
    record('write-comment', 'write', 'pass', '댓글 작성 확인(수정·삭제 단계 진행)');

    const edited = await page.evaluate(({ title, body }) => {
      const cards = [...document.querySelectorAll('#community-panel #community-list .community-card')];
      const card = cards.find((c) => (c.querySelector('h3')?.textContent.trim() || '') === title);
      const row = [...card.querySelectorAll('article.community-comment')].find((r) => r.querySelector('p')?.textContent.trim() === body);
      const edit = row?.querySelector('.community-comment-tools button.community-link');
      if (!edit) return { ok: false, reason: 'no-edit-button' };
      edit.click();
      const form = row.querySelector('form.community-comment-edit');
      const input = form?.querySelector('textarea');
      if (!form || !input) return { ok: false, reason: 'no-edit-form' };
      input.value = body + ' (수정)';
      form.requestSubmit();
      return { ok: true };
    }, { title, body });
    if (!edited.ok) {
      record('write-comment-edit', 'write', 'warn', `본인 댓글 수정 버튼/폼 없음(${edited.reason})`);
    } else {
      const editedShown = await page.waitForFunction(
        ({ title, body }) => {
          const cards = [...document.querySelectorAll('#community-panel #community-list .community-card')];
          const card = cards.find((c) => (c.querySelector('h3')?.textContent.trim() || '') === title);
          return !!card && [...card.querySelectorAll('article.community-comment')].some((r) => {
            const text = r.querySelector('p')?.textContent.trim() || '';
            const head = r.querySelector('small')?.textContent || '';
            return text === `${body} (수정)` && /수정됨/.test(head);
          });
        },
        { title, body },
        { timeout: opts.timeout }
      ).then(() => true).catch(() => false);
      record('write-comment-edit', 'write', editedShown ? 'pass' : 'fail',
        editedShown ? '댓글 수정 + "수정됨" 표시 확인' : '수정 결과 또는 "수정됨" 표시를 확인하지 못함');
    }

    const removed = await page.evaluate(({ title, body }) => {
      const cards = [...document.querySelectorAll('#community-panel #community-list .community-card')];
      const card = cards.find((c) => (c.querySelector('h3')?.textContent.trim() || '') === title);
      const rows = [...card.querySelectorAll('article.community-comment')];
      const row = rows.find((r) => /^\+?.*\(수정\)$/.test((r.querySelector('p')?.textContent || '').trim()) && (r.querySelector('p')?.textContent || '').includes(body))
        || rows.find((r) => (r.querySelector('p')?.textContent || '').includes(body));
      const buttons = [...(row?.querySelectorAll('.community-comment-tools button.community-link') || [])];
      const remove = buttons.find((b) => /삭제/.test(b.textContent));
      if (!remove) return { ok: false, reason: 'no-delete-button' };
      remove.click();
      return { ok: true };
    }, { title, body });
    if (!removed.ok) {
      record('write-comment-cleanup', 'write', 'warn', `삭제 버튼 없음(${removed.reason}) — 시험 댓글이 남았을 수 있음`);
    } else {
      const gone = await page.waitForFunction(
        ({ title, body }) => {
          const cards = [...document.querySelectorAll('#community-panel #community-list .community-card')];
          const card = cards.find((c) => (c.querySelector('h3')?.textContent.trim() || '') === title);
          return !!card && ![...card.querySelectorAll('article.community-comment p')].some((p) => p.textContent.includes(body));
        },
        { title, body },
        { timeout: opts.timeout }
      ).then(() => true).catch(() => false);
      record('write-comment-cleanup', 'write', gone ? 'pass' : 'warn',
        gone ? '시험 댓글 삭제 확인' : '시험 댓글이 아직 보임 — 수동 정리 필요');
    }
  } finally {
    if (cleanup.reactionToggled !== null) {
      await page.evaluate(({ title, kind, target }) => {
        const cards = [...document.querySelectorAll('#community-panel #community-list .community-card')];
        const card = cards.find((c) => (c.querySelector('h3')?.textContent.trim() || '') === title);
        const btn = card?.querySelector(`button.community-reaction[data-reaction-kind="${kind}"]`);
        if (btn && (btn.getAttribute('aria-pressed') === 'true') !== target) btn.click();
      }, { title, kind: 'heart', target: cleanup.reactionToggled }).catch(() => {});
      await sleep(500);
    }
  }
}
