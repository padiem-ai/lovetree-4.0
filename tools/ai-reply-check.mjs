#!/usr/bin/env node
// AI 명예회원 답글 초안 검사기 (#2249 1단계). 초안을 읽고 규칙 데이터 파일로 판정만 한다.
// 게시·저장·모델 호출은 하지 않는다. 초안 본문과 찾은 이름은 출력하지 않는다.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const RULES_PATH = fileURLToPath(new URL('./ai-reply-rules.json', import.meta.url));
export const EXIT = { pass: 0, fix: 1, usage: 2, review: 3 };
const VERDICT_TEXT = { pass: '통과', fix: '수정 필요', review: '사람 확인 필요' };
const LIST_KEYS = ['comparisonWords', 'disparageFandomWords', 'insultWords', 'appearanceWords', 'personalInfoWords', 'humanClaimWords', 'rumorWords', 'weakRumorWords'];

export function parseCheckArgs(argv) {
  const args = { file: '', text: null, namesPath: '', help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === '--help' || flag === '-h') args.help = true;
    else if (flag === '--file') args.file = argv[++i] ?? '';
    else if (flag === '--text') args.text = argv[++i] ?? '';
    else if (flag === '--names') args.namesPath = argv[++i] ?? '';
    else throw new Error('모르는 인자입니다.');
  }
  if (!args.help && !args.file && args.text === null) throw new Error('--file 또는 --text 중 하나가 필요합니다.');
  if (!args.help && args.file && args.text !== null) throw new Error('--file과 --text는 함께 쓸 수 없습니다.');
  return args;
}

/** 규칙 파일을 읽고 모양을 확인한다. 값이 빠지면 검사를 시작하지 않는다. */
export function validateRules(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('규칙 파일이 올바르지 않습니다.');
  if (typeof raw.requiredLabel !== 'string' || !raw.requiredLabel) throw new Error('규칙: requiredLabel이 비어 있습니다.');
  if (!Number.isInteger(raw.maxLength) || raw.maxLength < 1) throw new Error('규칙: maxLength가 올바르지 않습니다.');
  for (const key of LIST_KEYS) {
    if (!Array.isArray(raw[key]) || raw[key].some(word => typeof word !== 'string' || !word)) throw new Error(`규칙: ${key} 형식이 올바르지 않습니다.`);
  }
  return raw;
}

export async function loadRules(path = RULES_PATH) {
  return validateRules(JSON.parse(await readFile(path, 'utf8')));
}

/** 실제 인물 이름 목록(저장소 밖 JSON 배열)을 읽는다. 저장소에는 이름을 두지 않는다. */
export async function loadNames(path) {
  const text = await readFile(path, 'utf8');
  let list;
  try {
    list = JSON.parse(text);
  } catch {
    throw new Error('이름 목록 JSON을 읽지 못했습니다.'); // 파싱 오류 문구에는 이름이 섞일 수 있어 버린다
  }
  if (!Array.isArray(list) || list.some(name => typeof name !== 'string' || !name.trim())) throw new Error('이름 목록은 문자열 배열이어야 합니다.');
  return list.map(name => squash(name)).filter(Boolean);
}

const squash = (value) => String(value ?? '').replace(/\s+/g, '').toLowerCase();
const hasAny = (text, words) => words.filter(word => text.includes(squash(word)));

/**
 * 초안 판정. names가 null이면 이름 목록을 주지 않은 것이다(이름 규칙을 못 돌렸음을 사람 확인으로 남긴다).
 * 반환: { verdict: 'pass'|'fix'|'review', findings: [{ level, rule, message }] } — 초안 본문은 담지 않는다.
 */
export function checkDraft(draft, rules, { names = null } = {}) {
  const findings = [];
  const add = (level, rule, message) => findings.push({ level, rule, message });
  const raw = String(draft ?? '');
  const text = squash(raw);

  if (!raw.trim()) add('fix', 'empty', '초안이 비어 있습니다.');
  if (!raw.includes(rules.requiredLabel)) add('fix', 'label', `라벨 '${rules.requiredLabel}'이 없습니다.`);
  if ([...raw.trim()].length > rules.maxLength) add('fix', 'length', `글자 수가 ${rules.maxLength}자를 넘습니다.`);
  if (hasAny(text, rules.insultWords).length) add('fix', 'insult', '비난·욕설 어휘가 있습니다.');
  if (hasAny(text, rules.appearanceWords).length) add('fix', 'appearance', '외모를 평가하는 어휘가 있습니다.');
  if (hasAny(text, rules.personalInfoWords).length) add('fix', 'personal-info', '개인 정보를 묻거나 주는 어휘가 있습니다.');
  if (hasAny(text, rules.humanClaimWords).length) add('fix', 'human-claim', '사람인 것처럼 보이는 표현이 있습니다.');
  if (hasAny(text, rules.rumorWords).length) add('fix', 'rumor', '실제 인물의 사생활·소문 어휘가 있습니다.');
  if (hasAny(text, rules.disparageFandomWords).length) add('fix', 'fandom', '다른 팬덤을 낮추는 어휘가 있습니다.');

  const comparing = hasAny(text, rules.comparisonWords).length > 0;
  if (comparing && names === null) {
    add('review', 'comparison-unchecked', '비교 어휘가 있으나 이름 목록이 없어 실제 인물 비교를 검사하지 못했습니다.');
  } else if (comparing && names !== null) {
    const named = new Set(names.map(squash).filter(name => name && text.includes(name))).size;
    if (named >= 2) add('fix', 'comparison', '실제 인물 둘 이상을 비교하거나 순위를 매기는 표현이 있습니다.');
    else if (named === 1) add('review', 'comparison-one', '실제 인물 하나와 비교 표현이 함께 있습니다. 문맥을 확인하세요.');
  }
  if (hasAny(text, rules.weakRumorWords).length) add('review', 'weak-rumor', '소문과 관련될 수 있는 어휘가 있습니다. 문맥을 확인하세요.');

  const verdict = findings.some(f => f.level === 'fix') ? 'fix' : findings.length ? 'review' : 'pass';
  return { verdict, findings };
}

export function exitCodeOf(verdict) {
  return verdict === 'pass' ? EXIT.pass : verdict === 'fix' ? EXIT.fix : EXIT.review;
}

export function formatCheck(result) {
  const lines = [`결과: ${VERDICT_TEXT[result.verdict]}`];
  for (const f of result.findings) lines.push(`- [${f.rule}] ${f.message}`);
  return lines.join('\n');
}

const USAGE = [
  '사용: node tools/ai-reply-check.mjs (--file <초안 파일> | --text <초안>) [--names <저장소 밖 이름 JSON>]',
  '결과: 통과(0), 수정 필요(1), 사용법 오류(2), 사람 확인 필요(3).',
  '규칙은 tools/ai-reply-rules.json에 있다. 초안 본문과 찾은 이름은 출력하지 않는다.'
].join('\n');

async function main() {
  let args;
  try {
    args = parseCheckArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    console.error(USAGE);
    process.exit(EXIT.usage);
  }
  if (args.help) {
    console.log(USAGE);
    process.exit(EXIT.pass);
  }
  try {
    const rules = await loadRules();
    const draft = args.file ? await readFile(args.file, 'utf8') : args.text;
    const names = args.namesPath ? await loadNames(args.namesPath) : null;
    const result = checkDraft(draft, rules, { names });
    console.log(formatCheck(result));
    process.exit(exitCodeOf(result.verdict));
  } catch (error) {
    console.error(`검사를 끝내지 못했습니다: ${error.code === 'ENOENT' ? '파일을 찾을 수 없습니다.' : error.message}`);
    process.exit(EXIT.usage);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
