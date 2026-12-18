// #2895: 일반 창구(AI) 다섯 기능을 짧은 입력으로 한 번씩 불러 상태만 출력하는 스모크 시험.
// 서버 환경변수가 이미 들어 있는 셸에서 실행한다(이 스크립트는 .env 파일을 열지 않는다).
// 출력은 기능별 {"feature","ok","ms"} 뿐이다 — 키·주소·요청/응답 본문·오류 원문은 출력하지 않는다.
import { pathToFileURL } from 'node:url';
import { assistUserHash, createAiAssistHandler, ASSIST_ASK_PATH } from '../server/ai-assist.js';
import { createAssistJsonHandler, TIDY_PATH } from '../server/ai-assist-json.js';
import { buildAiModerationPayload, createModerationJudgeWithFallback } from '../server/ai-auto-moderation.js';
import { requestScoutDraftWithFallback } from '../server/scout-draft.js';
import { createTranslationRequester } from '../server/text-translation.js';

const PRODUCT = () => String(process.env.LOVETREE_PRODUCT_ID || 'lovetree').trim();
const SECRET = () => String(process.env.LOVETREE_PROXY_SECRET || '');
const hashFor = (subjectId) => assistUserHash(subjectId, SECRET());

async function runFeature(feature, check) {
  const started = performance.now();
  let ok = false;
  try { ok = (await check()) === true; } catch { ok = false; }
  console.log(JSON.stringify({ feature, ok, ms: Math.max(0, Math.round(performance.now() - started)) }));
  return ok;
}

async function smokeTranslate() {
  const requester = createTranslationRequester({
    enabled: process.env.LT_AI_TRANSLATE_ENABLED === '1',
    url: process.env.LT_AI_TRANSLATE_URL || '',
    key: process.env.LT_AI_TRANSLATE_KEY || '',
    genericEnabled: process.env.LT_TRANSLATE_GENERIC_ENABLED === '1',
    genericUrl: process.env.LT_TRANSLATE_GENERIC_URL || '',
    genericKey: process.env.LT_TRANSLATE_GENERIC_KEY || '',
    userHashSecret: SECRET()
  });
  const answer = await requester.request({
    userHash: hashFor('generic-smoke'),
    contentType: 'comment',
    text: '안녕하세요',
    targetLanguage: 'en'
  });
  return typeof answer?.translatedText === 'string' && answer.translatedText.trim().length > 0;
}

async function smokeScoutDraft() {
  const answer = await requestScoutDraftWithFallback({
    genericEnabled: process.env.LT_SCOUT_DRAFT_GENERIC_ENABLED === '1',
    genericUrl: process.env.LT_SCOUT_DRAFT_GENERIC_URL || '',
    genericKey: process.env.LT_SCOUT_DRAFT_GENERIC_KEY || '',
    userHash: hashFor('generic-smoke'),
    payload: {
      video: { id: 'dQw4w9WgXcQ', title: '시험 영상', channel: '시험 채널' },
      tag_candidates: [{ key: '가수:시험', type: '가수', label: '시험' }],
      emotion_choices: ['설렘'],
      locale: 'ko'
    },
    draftUrl: process.env.LT_AI_DRAFT_URL || '',
    draftKey: process.env.LT_AI_DRAFT_KEY || '',
    timeoutMs: 15_000,
    genericTimeoutMs: 15_000
  });
  return answer?.status === 'ok' || answer?.status === 'partial';
}

async function smokeModeration() {
  const decide = createModerationJudgeWithFallback({
    genericEnabled: process.env.LT_MODERATION_GENERIC_ENABLED === '1',
    genericUrl: process.env.LT_MODERATION_GENERIC_URL || '',
    genericKey: process.env.LT_MODERATION_GENERIC_KEY || '',
    productId: PRODUCT(),
    userHashSecret: SECRET(),
    url: process.env.LT_AI_MODERATION_URL || '',
    key: process.env.LT_AI_MODERATION_KEY || '',
    timeoutMs: 15_000,
    genericTimeoutMs: 15_000
  });
  const payload = buildAiModerationPayload({
    target_id: 'smoke-check-1',
    target_type: 'comment',
    title: '시험',
    text: '오늘 공연 정말 좋았어요.',
    url: '',
    video_title: '',
    video_channel: '',
    tags: []
  });
  const answer = await decide(payload);
  return answer?.status === 'ok' && ['hide', 'review', 'allow'].includes(answer?.decision?.verdict);
}

async function smokeAssistJson() {
  const productId = PRODUCT();
  const tree = {
    id: 'smoke-tree-1', title: '시험 트리', subject: '시험',
    moments: [{ id: 'm1', parentId: null, title: '첫 순간', note: '짧은 기록', keywords: [], date: '2026-01-01', createdOrder: 1, url: '' }]
  };
  const handler = createAssistJsonHandler({
    authenticate: async () => ({ productId, subjectId: 'smoke-check' }),
    productId,
    assistUrl: process.env.LT_AI_ASSIST_URL || '',
    assistKey: process.env.LT_AI_ASSIST_KEY || '',
    enabled: process.env.LT_AI_ASSIST_ENABLED === '1',
    genericEnabled: process.env.LT_ASSIST_JSON_GENERIC_ENABLED === '1',
    genericUrl: process.env.LT_ASSIST_JSON_GENERIC_URL || '',
    genericKey: process.env.LT_ASSIST_JSON_GENERIC_KEY || '',
    genericReasoningEffort: process.env.LT_ASSIST_JSON_GENERIC_REASONING_EFFORT || '',
    genericFirstContentMs: process.env.LT_ASSIST_JSON_GENERIC_FIRST_CONTENT_MS || '',
    userHashSecret: SECRET(),
    loadTrees: async () => [tree],
    timeoutMs: 15_000,
    genericTimeoutMs: 15_000,
    log: () => {}
  });
  const response = await handler({ path: TIDY_PATH, method: 'POST', body: JSON.stringify({ tree_id: tree.id }) });
  return response?.status === 200 && ['ok', 'partial'].includes(response?.body?.status);
}

function completeStatus(text) {
  for (const block of String(text || '').split(/\r?\n\r?\n/)) {
    if (!/^event: *complete\s*$/m.test(block)) continue;
    const data = block.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).replace(/^ /, '')).join('\n');
    try { return JSON.parse(data)?.status || ''; } catch { return ''; }
  }
  return '';
}

async function smokeAssistAsk() {
  const productId = PRODUCT();
  const handler = createAiAssistHandler({
    authenticate: async () => ({ productId, subjectId: 'smoke-check' }),
    productId,
    assistUrl: process.env.LT_AI_ASSIST_URL || '',
    assistKey: process.env.LT_AI_ASSIST_KEY || '',
    enabled: process.env.LT_AI_ASSIST_ENABLED === '1',
    askGenericEnabled: process.env.LT_ASSIST_ASK_GENERIC_ENABLED === '1',
    askGenericUrl: process.env.LT_ASSIST_JSON_GENERIC_URL || '',
    askGenericKey: process.env.LT_ASSIST_JSON_GENERIC_KEY || '',
    askGenericReasoningEffort: process.env.LT_ASSIST_JSON_GENERIC_REASONING_EFFORT || '',
    askGenericFirstContentMs: process.env.LT_ASSIST_JSON_GENERIC_FIRST_CONTENT_MS || '',
    userHashSecret: SECRET(),
    askTimeoutMs: 20_000,
    timeoutMs: 20_000,
    log: () => {}
  });
  const response = await handler({
    path: ASSIST_ASK_PATH, method: 'POST',
    body: JSON.stringify({ question: '안녕하세요? 짧게 한 문장으로 인사해 주세요.', locale: 'ko' })
  });
  if (response?.status !== 200 || !response.stream) return false;
  const text = await new Response(response.stream).text();
  return ['ok', 'partial'].includes(completeStatus(text));
}

export async function main() {
  const results = [];
  for (const [feature, check] of [
    ['translate', smokeTranslate],
    ['scout_draft', smokeScoutDraft],
    ['moderation', smokeModeration],
    ['assist_json', smokeAssistJson],
    ['assist_ask', smokeAssistAsk]
  ]) results.push(await runFeature(feature, check));
  if (results.some((ok) => !ok)) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch(() => { process.exitCode = 1; });
}
