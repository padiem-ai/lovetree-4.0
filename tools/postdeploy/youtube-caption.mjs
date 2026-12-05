import { visibleViewFrame } from './browser-runtime.mjs';
import { record } from './result-report.mjs';
export { checkYoutubeCaption };

async function checkYoutubeCaption(page, videoId) {
  const frame = await visibleViewFrame(page);
  let foundMemory = false;
  if (frame) {
    foundMemory = await frame.evaluate(() =>
      !!document.querySelector('.lt-media[data-lt-url*="youtube.com"], .lt-media[data-lt-url*="youtu.be"]')
    ).catch(() => false);
  }
  if (foundMemory && frame) {
    const result = await frame.evaluate(async () => {
      const root = document.querySelector('.lt-media[data-lt-url*="youtube.com"], .lt-media[data-lt-url*="youtu.be"]');
      if (!root) return { ok: false, reason: 'no-memory' };
      const existing = root.querySelector('.lt-media-body .lt-media-title');
      if (existing && existing.textContent.trim()) return { ok: true, caption: existing.textContent.trim() };
      const btn = root.querySelector('[data-lt-load]');
      if (!btn) return { ok: false, reason: 'no-load-button' };
      btn.click();
      const deadline = Date.now() + 9000;
      while (Date.now() < deadline) {
        const caption = root.querySelector('.lt-media-body .lt-media-title');
        if (caption && caption.textContent.trim()) return { ok: true, caption: caption.textContent.trim() };
        await new Promise((r) => setTimeout(r, 150));
      }
      return { ok: false, reason: 'caption-timeout' };
    }).catch((error) => ({ ok: false, reason: String(error.message || error) }));
    if (result.ok) {
      const parts = result.caption.split('·').map((s) => s.trim()).filter(Boolean);
      const both = parts.length >= 2;
      record('youtube-caption-memory', 'youtube', both ? 'pass' : 'fail',
        both ? `기억 매체 캡션(제목·채널): "${result.caption}"` : `캡션에 제목만 있고 채널이 없음: "${result.caption}"`,
        result);
      return both;
    }
    record('youtube-caption-memory', 'youtube', 'fail', `YouTube 기억 매체에서 캡션을 못 봄(${result.reason})`, result);
    return false;
  }

  const url = `https://www.youtube.com/watch?v=${videoId}`;
  const result = await page.evaluate(async (ytUrl) => {
    const form = document.querySelector('#moment-form');
    if (!form || !form.elements.url) return { ok: false, reason: 'no-editor' };
    const input = form.elements.url;
    const previous = input.value;
    input.value = ytUrl;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 60));
    const host = document.querySelector('#url-media-preview');
    const media = host?.querySelector('.lt-media[data-lt-url]');
    if (!media) { input.value = previous; input.dispatchEvent(new Event('input', { bubbles: true })); return { ok: false, reason: 'no-preview' }; }
    const btn = media.querySelector('[data-lt-load]');
    if (!btn) { input.value = previous; input.dispatchEvent(new Event('input', { bubbles: true })); return { ok: false, reason: 'no-load-button' }; }
    btn.click();
    const deadline = Date.now() + 9000;
    let caption = null;
    while (Date.now() < deadline) {
      const node = media.querySelector('.lt-media-body .lt-media-title');
      if (node && node.textContent.trim()) { caption = node.textContent.trim(); break; }
      await new Promise((r) => setTimeout(r, 150));
    }
    input.value = previous;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return caption ? { ok: true, caption } : { ok: false, reason: 'caption-timeout' };
  }, url).catch((error) => ({ ok: false, reason: String(error.message || error) }));

  if (result.ok) {
    const parts = result.caption.split('·').map((s) => s.trim()).filter(Boolean);
    const both = parts.length >= 2;
    record('youtube-caption-editor', 'youtube', both ? 'pass' : 'fail',
      both ? `작성 미리보기 캡션(제목·채널): "${result.caption}"` : `작성 미리보기 캡션에 채널이 없음: "${result.caption}"`,
      result);
    return both;
  }
  if (result.reason === 'no-editor') {
    record('youtube-caption-editor', 'youtube', 'skip', 'YouTube 기억이 없고 작성 미리보기에도 접근 못 해 캡션 확인 건너뜀');
    return null;
  }
  record('youtube-caption-editor', 'youtube', 'warn', `작성 미리보기 캡션 미확인(${result.reason}) — 썸네일 네트워크 의존`, result);
  return false;
}
