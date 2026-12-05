import { createConsoleReport, isYoutubeThumbnail404 } from './console-report.mjs';
import { probeThumbnailFallback } from './thumbnail-fallback.mjs';
export { wireConsole };

function wireConsole(page) {
  const report = createConsoleReport();
  // i.ytimg.com 썸네일 404는 알려진 것(화면은 대체 그림으로 처리)으로 따로 센다.
  // 그 순간의 화면을 잠깐 뒤에 재서 정말 대체 그림이 그려졌는지 같은 검사에서 확인한다.
  let thumbnailProbe = Promise.resolve(null);
  const thumbnailUrls = [];
  page.on('console', (message) => {
    const type = message.type();
    if (type !== 'error' && type !== 'warning') return;
    const source = message.location?.()?.url || '';
    report.capture(type, message.text(), source, page.url());
    if (isYoutubeThumbnail404(message.text(), source)) {
      thumbnailUrls.push(source);
      // 첫 404에서 한 번만 잰다 — 그 순간 화면(공개 목록 카드)에 대체 그림이 그려졌는지 본다.
      if (thumbnailUrls.length === 1) {
        thumbnailProbe = probeThumbnailFallback(page, thumbnailUrls)
          .catch((error) => ({ error: String(error?.message || error), failedImages: 0, fallbackVisible: 0, blanks: [] }));
      }
    }
  });
  page.on('pageerror', (error) => {
    const source = error.stack?.match(/^[ \t]*at[ \t].*?(https?:\/\/[^\s)]+):\d+:\d+\)?$/m)?.[1] || '';
    report.capture('pageerror', error.message || String(error), source, page.url());
  });
  report.awaitThumbnailProbe = () => thumbnailProbe;
  return report;
}
