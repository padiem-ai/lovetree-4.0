import { previewSkippedConsoleErrors } from './preview-target.mjs';

const MASK = '[가림]';
const SCREEN_NAMES = new Map(Object.entries({
  '': '첫 화면',
  home: '첫 화면',
  shelf: '서재',
  tree: '트리',
  board: '보드',
  book: '책',
  network: '지도',
  graph: '그래프 보기',
  explore: '둘러보기',
  journey: '첫 여정',
  share: '공개 감상',
  visit: '공개 감상'
}));

function webUrl(value) {
  if (!/^(?:https?:\/\/|\/)/i.test(value)) return null;
  try { return new URL(value, 'https://postdeploy.invalid'); }
  catch { return null; }
}

function screenName(value) {
  const url = webUrl(value);
  if (!url) return '화면 열기 전';
  if (url.pathname.startsWith('/auth/')) return '로그인';
  const route = url.hash.slice(1).split('?')[0].replace(/^my\//, '');
  if (route === 'explore/moments') return '쇼츠';
  if (!route && url.pathname.startsWith('/t/')) return '공개 감상';
  return SCREEN_NAMES.get(route.split('/')[0]) || '화면 이름 없음';
}

function redact(text) {
  return String(text)
    .replace(/(?:https?:)?\/\/[^\s"'<>()[\]{}]+/gi, url => webUrl(url)?.pathname || MASK)
    .replace(/(\/[^\s"'<>()[\]{}?#]*)[?#][^\s"'<>()[\]{}]*/g, '$1')
    .replace(/\b((?:authorization|proxy-authorization|cookie|set-cookie)["']?[ \t]*[:=][ \t]*)[^\r\n]*(?:\r?\n[ \t]+[^\r\n]*)*/gi, '$1' + MASK)
    .replace(/\b(Bearer|Basic)[ \t]+[^\s"',;()[\]{}]+/gi, '$1 ' + MASK)
    .replace(/\b((?:[\w-]*(?:token|secret|password|passwd|session(?:[-_]?id)?|api[-_]?key|csrf|xsrf|cookie)|sid|__(?:Host|Secure)-[\w-]+)["']?[ \t]*[:=][ \t]*)(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s"',;()[\]{}]+)/gi, '$1' + MASK)
    .replace(/\/((?:[\w-]*token|password|secret|session[-_]?id)\/)[^/\s"'<>()[\]{}]+/gi, '/$1' + MASK)
    .replace(/\b(?:eyJ[\w-]+\.[\w-]+(?:\.[\w-]*)+|gh[pousr]_[a-z\d]+|github_pat_[\w]+)\b/gi, MASK)
    .replace(/(?<![\p{L}\p{N}.+_%!-])[\p{L}\p{N}.+_%!-]+(?:@|%40)[\p{L}\p{N}-]+(?:(?:\.|%2e)[\p{L}\p{N}-]+)+/giu, MASK)
    .replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]/g, ' ')
    .replaceAll('##[', '#\\u0023[');
}

function pathname(value) {
  return redact(webUrl(value)?.pathname || '');
}

export function isIgnorableConsoleError(text) {
  const t = String(text);
  if (/favicon\.ico/i.test(t) || /ERR_BLOCKED_BY_CLIENT/i.test(t)) return true;
  if (!/^Failed to load resource/i.test(t)) return false;
  if (/status of (401|403)/.test(t)) return true;
  if (/\/api\/(lovetree\/)?(account|session)/.test(t)) return true;
  return false;
}

// i.ytimg.com 썸네일 404 — 실제로 지워진 영상과 가짜 주소 모두에서 나고, 화면은 대체 그림으로 처리한다.
// 주소와 상태가 확실한 이 줄만 '알려진 것'으로 세고, 다른 404·페이지 오류는 그대로 실패다(#운영 점검).
export function isYoutubeThumbnail404(text, source) {
  if (!/^Failed to load resource/i.test(String(text))) return false;
  if (!/status of 404\b/.test(String(text))) return false;
  try {
    const url = new URL(String(source || ''));
    return url.hostname === 'i.ytimg.com' && /^\/vi\/[\w-]+\//.test(url.pathname);
  } catch { return false; }
}

export function createConsoleReport() {
  const entries = [];
  let stage = '페이지 열기';

  function capture(kind, text, source, pageUrl) {
    const line = source ? `${text} [${source}]` : text;
    entries.push({ kind, line, text, source, stage, pageUrl });
  }

  function summarize(target) {
    const consoleErrors = entries.filter(entry => entry.kind === 'error');
    const pageErrors = entries.filter(entry => entry.kind === 'pageerror');
    const storageSkipped = previewSkippedConsoleErrors(consoleErrors.map(entry => entry.line), target);
    // 원래 줄로 판정하고, 내보내는 값에서만 주소와 민감한 글자를 가린다.
    const ignored = new Set(storageSkipped);
    const thumbnail404 = consoleErrors.filter(entry => isYoutubeThumbnail404(entry.text, entry.source));
    const fatalConsole = new Set(consoleErrors.filter(entry => !isIgnorableConsoleError(entry.line) && !ignored.has(entry.line)
      && !isYoutubeThumbnail404(entry.text, entry.source)));
    const failures = entries.filter(entry => entry.kind === 'pageerror' || fatalConsole.has(entry)).map(entry => ({
      kind: entry.kind === 'pageerror' ? '페이지 오류' : '콘솔 오류',
      screen: screenName(entry.pageUrl),
      stage: entry.stage,
      path: pathname(entry.source) || pathname(entry.pageUrl) || '알 수 없음',
      message: [...redact(entry.text)].slice(0, 300).join('')
    }));
    const cleanLine = entry => {
      const source = pathname(entry.source);
      const message = redact(entry.text);
      return source ? `${message} [${source}]` : message;
    };
    const report = {
      errors: consoleErrors.map(cleanLine),
      pageErrors: pageErrors.map(entry => redact(entry.text)),
      warnings: entries.filter(entry => entry.kind === 'warning').map(cleanLine),
      failures
    };
    return {
      status: failures.length ? 'fail' : 'pass',
      detail: failures.length
        ? `콘솔 ${fatalConsole.size}건 / 페이지 오류 ${pageErrors.length}건`
        : `콘솔 오류 0 (무시 ${consoleErrors.length - fatalConsole.size - thumbnail404.length}건${thumbnail404.length ? `, 썸네일 404 ${thumbnail404.length}건` : ''})`,
      storageSkipped: storageSkipped.length,
      data: {
        consoleErrors: [...fatalConsole].slice(0, 20).map(cleanLine),
        pageErrors: report.pageErrors.slice(0, 20),
        consoleWarnings: report.warnings.slice(0, 20),
        thumbnail404Count: thumbnail404.length,
        consoleThumbnail404: thumbnail404.slice(0, 20).map(cleanLine)
      },
      report,
      printFailures(log = console.log) {
        for (const [index, error] of failures.slice(0, 10).entries()) {
          log(`  [오류 ${index + 1}] ${error.kind} · 화면 ${error.screen} · 단계 ${error.stage} · 경로 ${error.path} — ${error.message}`);
        }
      }
    };
  }

  return {
    capture,
    setStage(name) { stage = name; },
    clear() { entries.length = 0; },
    summarize
  };
}
