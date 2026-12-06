import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkDraft, exitCodeOf, formatCheck, loadNames, loadRules, parseCheckArgs, validateRules } from '../tools/ai-reply-check.mjs';

const rules = await loadRules();
const NAMES = ['시험 페르소나 A', '시험 페르소나 B'];
const ok = (text, names = NAMES) => checkDraft(text, rules, { names });
const rulesOf = (result) => result.findings.map(f => f.rule);

test('규칙 파일은 필수 값이 있어야 하고, 빠지면 검사를 시작하지 않는다', () => {
  assert.equal(rules.requiredLabel, 'AI 명예회원');
  assert.equal(rules.maxLength, 200);
  assert.throws(() => validateRules({ ...rules, maxLength: 0 }), /maxLength/);
  assert.throws(() => validateRules({ ...rules, insultWords: 'x' }), /insultWords/);
  assert.throws(() => validateRules(null), /규칙 파일/);
});

test('라벨이 있고 규칙에 걸리지 않는 초안은 통과한다', () => {
  const result = ok('AI 명예회원입니다. 좋은 곡이에요, 잘 들었어요.');
  assert.equal(result.verdict, 'pass');
  assert.equal(exitCodeOf(result.verdict), 0);
  assert.equal(formatCheck(result), '결과: 통과');
});

test('라벨이 없거나 글자 수를 넘으면 수정 필요', () => {
  assert.deepEqual(rulesOf(ok('좋은 곡이에요')), ['label']);
  const long = `AI 명예회원 ${'가'.repeat(200)}`;
  assert.deepEqual(rulesOf(ok(long)), ['length']);
  assert.equal(ok('AI 명예회원 ' + '가'.repeat(190)).verdict, 'pass');
  assert.deepEqual(rulesOf(ok('   ')), ['empty', 'label']);
});

test('비난·외모·개인 정보·사람 주장·사생활·다른 팬덤 비하는 수정 필요', () => {
  assert.ok(rulesOf(ok('AI 명예회원: 꺼져')).includes('insult'));
  assert.ok(rulesOf(ok('AI 명예회원: 얼굴 별로던데')).includes('appearance'));
  assert.ok(rulesOf(ok('AI 명예회원: 어디 사세요?')).includes('personal-info'));
  assert.ok(rulesOf(ok('AI 명예회원: 저도 사람이에요')).includes('human-claim'));
  assert.ok(rulesOf(ok('AI 명예회원: 열애설 봤어요')).includes('rumor'));
  assert.ok(rulesOf(ok('AI 명예회원: 그 팬들은 다 그래요')).includes('fandom'));
  for (const result of [ok('AI 명예회원: 꺼져'), ok('AI 명예회원: 열애설 봤어요')]) assert.equal(result.verdict, 'fix');
});

test('실제 인물 둘 이상과 비교 어휘는 수정 필요', () => {
  const result = ok('AI 명예회원: 시험 페르소나 A랑 시험 페르소나 B 중 누가 더 잘해요?');
  assert.equal(result.verdict, 'fix');
  assert.ok(rulesOf(result).includes('comparison'));
  assert.doesNotMatch(formatCheck(result), /페르소나/);
});

test('실제 인물 하나와 비교 어휘는 사람 확인 필요, 이름 목록이 없으면 확인 필요로 남긴다', () => {
  const one = ok('AI 명예회원: 시험 페르소나 A가 1등이에요');
  assert.equal(one.verdict, 'review');
  assert.equal(exitCodeOf(one.verdict), 3);
  const unchecked = checkDraft('AI 명예회원: 누가 더 좋아요', rules, { names: null });
  assert.equal(unchecked.verdict, 'review');
  assert.ok(rulesOf(unchecked).includes('comparison-unchecked'));
});

test('약한 소문 어휘는 사람 확인 필요, 수정 사유가 있으면 수정 필요가 우선', () => {
  assert.equal(ok('AI 명예회원: 요즘 논란이 많네요').verdict, 'review');
  assert.equal(ok('AI 명예회원: 요즘 논란이 많네요 꺼져').verdict, 'fix');
});

test('출력은 규칙 번호와 설명만 담고 초안 본문을 되풀이하지 않는다', () => {
  const text = formatCheck(ok('AI 명예회원: 꺼져 시험 페르소나 A'));
  assert.match(text, /\[insult\]/);
  assert.doesNotMatch(text, /꺼져|시험 페르소나/);
});

test('인자 해석: 파일과 본문은 둘 중 하나, 모르는 인자는 거절', () => {
  assert.equal(parseCheckArgs(['--text', 'a']).text, 'a');
  assert.equal(parseCheckArgs(['--file', 'x.txt']).file, 'x.txt');
  assert.throws(() => parseCheckArgs([]), /--file 또는 --text/);
  assert.throws(() => parseCheckArgs(['--file', 'a', '--text', 'b']), /함께/);
  assert.throws(() => parseCheckArgs(['--text', 'a', '--apply']), /모르는 인자/);
  assert.equal(parseCheckArgs(['--help']).help, true);
});

test('이름 목록 파일은 문자열 배열만 받고, 파싱 오류 문구를 내지 않는다', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lt2249-check-'));
  try {
    const good = join(dir, 'names.json');
    const bad = join(dir, 'bad.json');
    await writeFile(good, JSON.stringify(['시험 페르소나 A']));
    assert.deepEqual(await loadNames(good), ['시험페르소나a']);
    await writeFile(bad, '["시험 페르소나 A",');
    await assert.rejects(loadNames(bad), err => err.message === '이름 목록 JSON을 읽지 못했습니다.' && !/페르소나/.test(err.message));
    await writeFile(bad, JSON.stringify({ name: 'x' }));
    await assert.rejects(loadNames(bad), /문자열 배열/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
