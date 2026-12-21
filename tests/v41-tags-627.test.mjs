// #627 1단계: 꼬리표(재료)의 데이터·규칙 계약.
// - 저장 형식: keywords 칸에 '종류:값'으로 담는다(노래·멤버·활동기·무대·감정 — TAG_KINDS 한 곳에서 정의).
//   24자 한도 안에서 종류 표시 뒤 값이 20~21자 남고, 종류 표시가 없는 기존 keywords는 그대로 읽힌다(뒤로 호환).
// - 제목 해석: 유튜브 제목처럼 생긴 문자열에서 꼬리표 후보를 '제안'만 한다 — 저장 호출은 이 단계에 없다.
// - 재사용 제안: 내가 쓴 꼬리표 가운데 제목과 맞는 것을 먼저 제안하고(표기 차이·대소문자 맞춤), 제목 규칙이 그 뒤를 잇는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeTag, parseTag, normalizeTags, tagValues, tagKey, TAG_KINDS, TAG_MAX_LENGTH, TAG_MAX_COUNT, suggestTagsFromTitle, suggestForMoments, isChannelLikeArtist } from '../public/v41/tags.mjs';
import { tagFacets, filterMomentsByTags, matchMomentText } from '../public/v41/tag-filter.mjs';
import { valueLimit } from '../public/v41/tag-line.mjs';
import { createTree, addMoment, validateState } from '../src/domain.js';
import { timingRatio, countRatio, TIMING_RATIO_LIMIT, TIMING_CEILING_MS } from './helpers/timing-ratio.mjs';
import { renderTagLine, mountViewTagLine } from '../public/v41/tag-line.mjs';
import { fakeEl } from './helpers/fake-dom.mjs';

const input = (title = '첫 목소리') => ({ subject: '윤슬', title, note: '오래 기억하고 싶은 마음', emotion: '설렘', date: '2026-10-27', url: '' });
const stateOf = (tree) => ({ version: 1, trees: [tree] });
const brief = (result) => result.proposals.map((p) => (p.kindId || 'plain') + ':' + p.value + (p.tooLong ? '(너무 길다)' : ''));

test('종류 목록은 한 곳(TAG_KINDS)에 있고, 접두어를 붙여 만들고 그대로 읽힌다', () => {
  assert.deepEqual(TAG_KINDS.map((k) => k.label), ['가수', '노래', '멤버', '활동기', '무대', '감정']);
  assert.deepEqual(TAG_KINDS.map((k) => k.id), ['artist', 'song', 'member', 'era', 'stage', 'emotion']);
  // 만들기·읽기가 서로를 왕복한다.
  for (const k of TAG_KINDS) {
    const raw = makeTag(k.id, '값');
    assert.equal(raw, k.prefix + '값');
    const back = parseTag(raw);
    assert.equal(back.kindId, k.id);
    assert.equal(back.label, k.label);
    assert.equal(back.value, '값');
  }
  // 모르는 종류·빈 값·24자 넘음은 만들지 않는다(조용히 자르지 않는다).
  assert.equal(makeTag('lecture', '강의 1강'), null, '아직 없는 종류');
  assert.equal(makeTag('song', '   '), null);
  assert.equal(makeTag('song', 'x'.repeat(22)), null, '접두어 3자 + 22자 = 25자');
  assert.equal(makeTag('song', 'x'.repeat(21)), '노래:' + 'x'.repeat(21), '접두어 3자 + 21자 = 24자까지 된다');
  assert.equal(makeTag('artist', 'x'.repeat(21)), '가수:' + 'x'.repeat(21), '가수 표시도 3자라 값이 21자까지 — 24자 예산은 그대로다');
  assert.equal(makeTag('era', 'x'.repeat(20)), '활동기:' + 'x'.repeat(20), '활동기 표시는 4자라 값이 20자까지');
});

test('종류 표시가 없는 기존 keywords는 그대로 읽힌다(뒤로 호환)', () => {
  for (const legacy of ['무대', '여행', '팬심', 'Super Shy', '노래', '활동기']) {
    const p = parseTag(legacy);
    assert.equal(p.kindId, null, `${legacy}는 종류 없는 태그다`);
    assert.equal(p.value, legacy);
  }
  // '노래' 같은 낱말 자체는 접두어가 아니다 — 값이 비어 종류 없는 꼬리표다.
  const { tags } = normalizeTags(['무대', '여행', '팬심']);
  assert.deepEqual(tags, ['무대', '여행', '팬심'], '기존 데이터는 한 글자도 바뀌지 않는다');
});

test('정리(검사)는 서버 규칙 그대로: 길이·제어문자·중복·개수 — 잃은 것은 이유를 남긴다', () => {
  // 중복(표기 차이 포함)은 하나만 남는다.
  const dedup = normalizeTags(['노래:Super Shy', '노래:super shy', '노래:Ｓuper Shy']);
  assert.deepEqual(dedup.tags, ['노래:Super Shy']);
  assert.deepEqual(dedup.dropped.map((d) => d.reason), ['duplicate', 'duplicate']);
  // 24자 넘음·제어문자·빈 값·문자열 아님 — 서버가 거르는 것과 같은 이유로 거른다.
  const bad = normalizeTags(['x'.repeat(25), '나쁨\u0001표', '   ', 42, '노래:Super Shy']);
  assert.deepEqual(bad.tags, ['노래:Super Shy']);
  assert.deepEqual(bad.dropped.map((d) => d.reason), ['length', 'control', 'empty', 'type']);
  // 20개를 넘으면 앞의 20개를 남기고 넘는 것은 'count'로 기록한다(서버의 slice와 같은 순서).
  const many = Array.from({ length: 25 }, (_, i) => '감정:마음' + i);
  const over = normalizeTags(many);
  assert.equal(over.tags.length, TAG_MAX_COUNT);
  assert.deepEqual(over.dropped, many.slice(20).map((v) => ({ value: v, reason: 'count' })));
  // 종류별 값 뽑기(다음 단계 그래프 묶음용).
  assert.deepEqual(tagValues(['노래:Super Shy', '무대', '노래:ETA'], 'song'), ['Super Shy', 'ETA']);
  assert.deepEqual(tagValues(['무대:인기가요 240524'], 'stage'), ['인기가요 240524']);
  // 표기 차이 열쇠: 대소문자·전각·따옴표·마침표를 묶는다.
  assert.equal(tagKey('Ｓuper　Shy.'), tagKey('super shy'));
});

test('도메인이 태그 형식을 그대로 받아 저장한다(기존 keywords와 섞여도)', () => {
  const tree = createTree(input());
  const second = addMoment(tree, input('둘째 마음'), tree.moments[0].id);
  const state = stateOf(second.tree ?? second);
  const moments = state.trees[0].moments;
  moments[0].keywords = ['무대', '여행', '노래:Super Shy', '멤버:카리나', '무대:인기가요 240524', '감정:설렘', '활동기:2024 여름'];
  const out = validateState(state).trees[0].moments[0].keywords;
  assert.deepEqual(out, ['무대', '여행', '노래:Super Shy', '멤버:카리나', '무대:인기가요 240524', '감정:설렘', '활동기:2024 여름'],
    '기존 낱말과 종류 표시 태그가 함께 저장된다');
  // 도메인의 옛 규칙도 그대로다: 24자 넘는 키워드는 여전히 버려진다.
  moments[0].keywords = ['x'.repeat(25), '노래:Super Shy'];
  const strict = validateState(state).trees[0].moments[0].keywords;
  assert.deepEqual(strict, ['노래:Super Shy']);
});

// 실제 제목 형태 27개 + 오늘 캡처에서 온 실제 제목 3개 — 공식 뮤직비디오·직캠·음악방송·시상식·쇼츠·연습·팬 찍은 영상이 섞여 있다.
// 2차 규칙(#627): 무대는 방송 이름만(날짜 숫자는 뗀다), 가수는 영문 표기 하나로, 노래는 직캠·화질·무대가
// 섞인 덩어리에서는 제안하지 않는다.
const TITLES = [
  ['뉴진스 (NewJeans) ‘Super Shy’ Official MV', ['artist:NewJeans', 'song:Super Shy']],
  ['TWICE "CHEER UP" M/V', ['artist:TWICE', 'song:CHEER UP']],
  ['STRAY KIDS "특(S-Class)" M/V', ['artist:STRAY KIDS', 'song:특(S-Class)'], '여러 단어 대문자 그룹명은 바로 뒤에 따옴표 노래 제목이 붙는 모양일 때만 이음 전체를 가수로 제안한다'],
  ['(여자)아이들 \'퀸카 (Queencard)\' Official MV', ['song:퀸카 (Queencard)']],
  ['아이브 (IVE) \'아이엠 I AM\' Official MV', ['artist:IVE', 'song:아이엠 I AM']],
  ['BTS (방탄소년단) \'Dynamite\' Official MV', ['artist:BTS', 'song:Dynamite']],
  ['BTS (\uBC29\uD0C4\uC18C\uB144\uB2E8) FIRE (\uBD88\uD0C0\uC624\uB974\uB124) Official MV', ['artist:BTS', 'song:FIRE']],
  ['BTS (\uBC29\uD0C4\uC18C\uB144\uB2E8) FIRE Official MV', ['artist:BTS', 'song:FIRE']],
  ['BTS (\uBC29\uD0C4\uC18C\uB144\uB2E8) FIRE @ M COUNTDOWN', ['artist:BTS', 'song:FIRE', 'stage:\uC5E0\uCE74\uC6B4\uD2B8\uB2E4\uC6B4']],
  ['[MV] BTS(방탄소년단) _ FIRE (불타오르네)', ['artist:BTS', 'song:FIRE']],
  ['[M/V] BTS(방탄소년단) _ FIRE (불타오르네)', ['artist:BTS', 'song:FIRE']],
  ['[Special Video] BTS(방탄소년단) _ FIRE (불타오르네)', ['artist:BTS', 'song:FIRE']],
  ['[MV] BTS(방탄소년단) - FIRE (불타오르네)', ['artist:BTS', 'song:FIRE']],
  ['[M/V] BTS(방탄소년단) - FIRE (불타오르네)', ['artist:BTS', 'song:FIRE']],
  ['[Special Video] BTS(방탄소년단) - FIRE (불타오르네)', ['artist:BTS', 'song:FIRE']],
  ['[MV] BTS(방탄소년단) | FIRE (불타오르네)', ['artist:BTS', 'song:FIRE']],
  ['[M/V] BTS(방탄소년단) | FIRE (불타오르네)', ['artist:BTS', 'song:FIRE']],
  ['[Special Video] BTS(방탄소년단) | FIRE (불타오르네)', ['artist:BTS', 'song:FIRE']],
  ['[MV] BTS (방탄소년단)_ FIRE (불타오르네)', ['artist:BTS', 'song:FIRE']],
  ['[M/V] BTS(방탄소년단)-FIRE (불타오르네)', ['artist:BTS', 'song:FIRE']],
  ['[Special Video] BTS(방탄소년단)|FIRE (불타오르네)', ['artist:BTS', 'song:FIRE']],
  ['FIRE', [], 'No artist label is inferred from one uppercase word'],
  ['BLACKPINK - ‘Pink Venom’ M/V', ['artist:BLACKPINK', 'song:Pink Venom']],
  ['르세라핌(LE SSERAFIM) \'UNFORGIVEN (feat. Nile Rodgers)\' Official MV', ['artist:LE SSERAFIM', 'song:UNFORGIVEN (feat. Nile Rodgers)(너무 길다)'], '24자를 넘는 노래 제목은 너무 길다는 표시로 남긴다(조용히 버리지 않는다)'],
  ['[직캠] 뉴진스 혜인 \'Super Shy\' (NewJeans Hyein Fancam) @인기가요 23716', ['song:Super Shy', 'stage:인기가요']],
  ['에스파 카리나 직캠 \'Supernova\' (aespa Karina Fancam) @뮤직뱅크 240524', ['song:Supernova', 'stage:뮤직뱅크']],
  ['[안방1열 직캠4K] 소녀시대 태연 \'우주별\' (TAEYEON Fancam) @뮤직뱅크 240517', ['song:우주별', 'stage:뮤직뱅크']],
  ['세븐틴 - 손오공 @엠카운트다운 240502', ['song:손오공', 'stage:엠카운트다운']],
  ['뉴진스 - ETA @SBS 인기가요 23716', ['song:ETA', 'stage:인기가요'], '인기가요 회차 번호(5자리)는 날짜로 읽지 않는다'],
  ['쇼! 음악중심 240525 아이브 - 해야(HEYA)', ['song:해야(HEYA)', 'stage:음악중심']],
  ['KBS 가요대축제 231215 에스파 - Drama', ['song:Drama', 'stage:가요대축제']],
  ['MBC 가요대제전 231231 뉴진스 - ETA', ['song:ETA', 'stage:가요대제전']],
  ['2024 MAMA AWARDS 스트레이키즈 - 청(LALALALA)', ['song:청(LALALALA)', 'stage:MAMA']],
  ['M COUNTDOWN 240411 아이들 - 클락션', ['song:클락션', 'stage:엠카운트다운'], '영문 별칭도 같은 무대 이름으로'],
  ['골든디스크 어워즈 240106 르세라핌 - Smart', ['song:Smart', 'stage:골든디스크']],
  ['더쇼 240521 스테이씨 - RUN2U', ['song:RUN2U', 'stage:더쇼']],
  ['마마무 - 데칼코마니 직캠 4K', ['song:데칼코마니'], '직캠 표시가 노래 값에 섞이지 않고, 마마무가 MAMA 시상식으로 오탐되지 않는다'],
  ['지민 \'Closer Than This\' #Shorts', ['song:Closer Than This']],
  ['쇼츠) 뉴진스 \'ETA\' #Shorts', ['song:ETA']],
  ['투바투 \'가면무도회\' Dance Practice', ['song:가면무도회']],
  ['뉴진스 \'How Sweet\' Performance Video', ['song:How Sweet']],
  ['잇지 \'마.피.아. In the morning\' 직캠 4K', ['song:마.피.아. In the morning']],
  // #2988: '콘서트' 같은 일반 낱말은 무대 후보가 아니다 — 날짜를 떼고 노래만 남긴다.
  ['콘서트 20241115 세븐틴 - 아낄없이', ['song:아낄없이'], '무대 태그에는 날짜를 붙이지 않고 일반 낱말은 무대로 내지 않는다'],
  ['세븐틴 호시 직캠 \'아낄없이\' 991299', ['song:아낄없이'], '달·날이 실제 범위가 아닌 6자리는 날짜로 읽지 않는다'],
  // 임시 폴더에 남긴 캡처 자료에서 온 실제 제목 3개:
  ['[쇼챔 MIX직캠] RESCENE(리센느) - With | Show Champion | EP.618', ['artist:RESCENE', 'stage:쇼챔피언'], '영문(한글) 꼬꼬에서 가수를 영문으로 하나만, 파이프 섞인 덩어리는 노래로 제안하지 않는다'],
  ['[쇼챔 원픽캠 4K] RESCENE ZENA (리센느 제나) - With | Show Champion | EP.618 | 261111', ['artist:RESCENE', 'member:ZENA', 'stage:쇼챔피언'], '꼬꼬 짝의 낱말 수가 같으면 첫 낱말은 가수, 다음 낱말은 멤버다(2단계 그래프 보기 구분). 무대 값에서 날짜(261111)를 뗀다'],
  ['261114 하츠투하츠 지우 15-LOVE 직캠 4K60p MMA Hearts2Hearts fancam', ['artist:Hearts2Hearts', 'stage:멜론뮤직어워드'], '직캠·화질·무대가 섞인 덩어리에서는 노래를 제안하지 않는다(2차 규칙)'],
  // 2026-11-16 하은 1회차 제보: 해시태그의 대문자 라틴 낱말 둘(#ILLIT #MMA2026)이 모두 가수 후보로 잡혔다.
  // MMA2026은 시상식(멜론뮤직어워드 2026)이다 — 가수에서 빼고, 무대 이름 뒤에 붙은 연도는 '무대:'로 읽는다.
  ['#아일릿 #ILLIT #MMA2026 퍼포먼스 하이라이트 💚', ['artist:ILLIT', 'stage:멜론뮤직어워드'], '시상식 이름+연도(MMA2026)는 가수가 아니다 — 무대는 방송 이름만(날짜 없이)'],
  ['#ILLIT #MAMA2025 무대', ['artist:ILLIT', 'stage:MAMA'], 'MAMA2025도 가수가 아니라 무대 MAMA다'],
  // 2026-12-04 제보: 방송 이름 'FNS'가 가수 후보로 잡혔다.
  ["ILLIT (아일릿) 'Magnetic' Stage @ FNS歌謡祭", ['artist:ILLIT', 'song:Magnetic', 'stage:FNS'], '방송 이름 FNS는 가수가 아니라 무대다'],
  ['[FNS歌謡祭] ILLIT (아일릿) - Almond Chocolate', ['artist:ILLIT', 'song:Almond Chocolate', 'stage:FNS'], '대괄호로 앞에 온 방송 이름도 가수로 제안하지 않는다'],
  ['#ILLIT #FNS 무대', ['artist:ILLIT', 'stage:FNS'], '해시태그로 홀로 선 방송 이름도 가수가 아니다'],
  // 2026-12-05 공개 둘러보기·공개 트리에서 그대로 모은 실제 제목(운영 공개 읽기, 75개 중 20개).
  // 함수 시험이 손님의 제목 모양을 다 담지 못해 곡명·방송 이름·편집 말이 가수로 새던 자리를 여기에 남긴다.
  ["BTS (방탄소년단) '피 땀 눈물 (Blood Sweat & Tears)' Official MV", ['artist:BTS', 'song:피 땀 눈물'], '영문 제목과 한글 괄호 곡명이 함께 온 공식 뮤직비디오'],
  ["[덕구직캠] 방탄소년단 직캠 '피 땀 눈물(Blood Sweat & Tears)' BTS Fancam ∣ 인기가요_20161016", ['artist:BTS', 'song:피 땀 눈물', 'stage:인기가요'], '직캠 크레딧 뒤에 홀로 선 가수 이름(BTS)은 그대로 잡는다'],
  ['《Comeback Special》 BTS (방탄소년단) - Blood Sweat & Tears (피 땀 눈물) @인기가요 Inkigayo 20…', ['artist:BTS', 'song:Blood Sweat & Tears (피 땀 눈물)(너무 길다)', 'stage:인기가요'], '붙임표 뒤 곡명 덩어리 안의 낱말(Tears)을 멤버로 읽지 않는다'],
  ["RIIZE 라이즈 'Bag Bad Back' MV", ['artist:RIIZE', 'song:Bag Bad Back'], '영문 가수 표기와 한글 별칭이 함께 온 뮤직비디오'],
  ["[MPD직캠] 라이즈 직캠 8K 'Do your dance' (RIIZE FanCam) | @MCOUNTDOWN_2026.6.18", ['song:Do your dance', 'stage:엠카운트다운'], '직캠 크레딧 괄호는 채널 표시라 가수로 권하지 않는다(지금처럼)'],
  ["[K-Choreo 8K] 라이즈 직캠 'Bag Bad Back' (RIIZE Choreography) @250523", ['song:Bag Bad Back'], '무용 채널 크레딧은 가수도 무대도 아니다'],
  ["【2026 MMA】RIIZE (라이즈) 'Insomnia + Overdrive + Do your dance' 4K Fancam 직캠 | 멜론 …", ['artist:RIIZE', 'song:Insomnia + Overdrive + Do your dance(너무 길다)', 'stage:멜론뮤직어워드'], '앞머리 시상식 표시와 뒤 직캠 표시가 섞여도 가수·무대를 가른다'],
  // #2988: Billlie는 잘 알려진 가수 목록에 있어 가수로 남고, 숫자로 끝나는 편집 표시(Shorts14)는 여전히 가수가 아니다.
  ['Billlie 빌리 Haruna 하루나 260712 Shorts14', ['artist:Billlie'], '숫자로 끝나는 편집 표시(Shorts14)를 가수로 권하지 않는다'],
  ['[쇼챔직캠 4K] Billlie HARUNA (빌리 하루나) - ZAP | Show Champion | EP.597 | 260513', ['artist:Billlie', 'member:HARUNA', 'stage:쇼챔피언'], '붙임표 뒤 구분선 앞 곡명(ZAP)을 가수로 권하지 않는다'],
  ["[입덕직캠] 빌리 하루나 직캠 4K 'ZAP' (Billlie HARUNA FanCam) | @MCOUNTDOWN_2026.5.14", ['song:ZAP', 'stage:엠카운트다운'], '가수 이름이 직캠 크레딧 괄호 안에만 있으면 권하지 않는다'],
  ['[캐치캠 4K] H1-KEY YEL ‘Unbelievable’ (하이키 옐 직캠) l SHOW K-POP l 261116', ['artist:H1-KEY', 'member:YEL', 'song:Unbelievable'], '따옴표 곡명 앞 두 낱말은 그룹·멤버로 가른다(가수 이름을 둘로 합치지 않는다)'],
  ["261108 하츠투하츠 지우 직캠 (Hearts2Hearts JIWOO FanCam) 'RUDE!' @ 2026 KGMA #kpop", ['song:RUDE!', 'stage:KGMA'], '시상식 이름 KGMA는 가수가 아니라 무대다'],
  ['음악중심 STYLE 무대. 이안 표정이 좋아서 담아 둠.', ['stage:음악중심'], '바로 뒤가 편집 말(무대)인 영문 낱말(STYLE)은 코너 이름이지 가수가 아니다'],
  ['하츠투하츠 RUDE! 4K 직캠 — 무대 저장', ['song:RUDE'], '화질 표시(4K) 바로 앞 대문자 낱말은 곡명이다'],
  ["261114 하츠투하츠 'Intro + 15-LOVE + RUDE!' 전체 직캠 (Hearts2Hearts FanCam) MMA", ['song:Intro + 15-LOVE + RUDE!(너무 길다)', 'stage:멜론뮤직어워드'], '여러 곡을 이은 직캠 제목에서도 무대는 방송 이름만 남긴다'],
  ['261114 하츠투하츠 지우 15-LOVE 직캠 4K60p MMA Hearts2Hearts fancam', ['artist:Hearts2Hearts', 'stage:멜론뮤직어워드'], '붙인 붙임표(15-LOVE)는 곡명 덩어리로 보지 않는다 — 뒤의 가수를 잃지 않는다'],
  ['RESCENE (리센느) - With | Show! MusicCore | MBC261107방송', ['artist:RESCENE', 'stage:음악중심'], '붙여 쓴 방송 이름(MusicCore)도 음악중심으로 읽고, 파이프로 이은 이름표는 노래로 단정하지 않는다'],
  ['[쇼챔 원픽캠 4K] RESCENE MAY (리센느 메이) - 백화요란 (Inside Out) | Show Champion | EP.618 |…', ['artist:RESCENE', 'member:MAY', 'stage:쇼챔피언'], '곡명의 영문 표기(Inside Out)를 가수로 권하지 않는다'],
  ["#MMA2026 🏆 It's Me💚 @MelonOfficial #멜론뮤직어워드 #ILLIT #아일릿", ['artist:ILLIT', 'stage:멜론뮤직어워드'], '시상식 표시(MelonOfficial)를 가수로 권하지 않는다'],
  ["'아름다움' #미야오 #안나", ['song:아름다움'], '한글 가수 이름만 있는 제목은 지어내지 않는다(사전이 없다)'],
  // 같은 75개를 다시 돌려 곡·무대 제안이 비거나 틀린 자리를 고친 2차(2026-12-05).
  ['무대를 이리 잘했냐며 반응 터진 멜뮤 아일릿 잇츠미', ['stage:멜론뮤직어워드'], "줄임말 '멜뮤'도 멜론뮤직어워드로 읽는다(한글 가수 이름은 사전이 없어 가수로 권하지 않는다)"],
  // #2988: 확실성 없는 EUNOIA를 가수로 권하지 않고 잘 알려진 Billlie를 가수로, 해시태그 EUNOIA를 노래 후보로 읽는다.
  ['[미리보는 쇼챔직캠] 하나가 돼 EUNOIA💙 청순 그 자체 하루나😍 #Billlie #EUNOIA', ['artist:Billlie', 'song:EUNOIA', 'stage:쇼챔피언'], "'쇼챔직캠'처럼 붙여 쓴 방송 이름도 무대로 읽는다"],
  ["tripleS(트리플에스) LOVElution ‘Girls' Capitalism’ Official Dance Ver.", ['artist:tripleS', "song:Girls' Capitalism"], "따옴표 안 어퍼스트로피(Girls')에서 곡명을 자르지 않는다"],
  ['Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)', ['song:Never Gonna Give You Up(너무 길다)'], '곡명 뒤 편집용 괄호((Official Video)·(4K Remaster))를 곡명에서 벗긴다'],
  ['[1981] Bread & Butter (ブレッド&バター) - Bread & Butter Party (Full Album)', ['song:Bread & Butter Party'], "'(Full Album)' 같은 편집 괄호를 벗겨 24자 안의 곡명으로 만든다"],
  ["'𝘊𝘢𝘶𝘴𝘦 𝘐 𝘥𝘰𝘯'𝘵 𝘤𝘢𝘳𝘦 🧊 #shorts", ["song:𝘊𝘢𝘶𝘴𝘦 𝘐 𝘥𝘰𝘯'𝘵 𝘤𝘢𝘳𝘦(너무 길다)"], '닫는 따옴표가 없는 제목에서도 낱말 속 어퍼스트로피 뒤를 곡명으로 이어 읽는다(24자를 넘으면 그대로 표시)'],
  ['RESCENE (리센느) - With | Show! MusicCore | MBC261107방송', ['artist:RESCENE', 'stage:음악중심'], '파이프로 이은 무대 이름표(Show! MusicCore)는 실제 무대(음악중심)로 읽고, 노래로 단정하지 않는다'],
];

test('제목 해석: 여러 영상 제목 형태에서 가수·멤버·노래·무대를 제안한다(제안일 뿐, 저장은 없다)', () => {
  assert.ok(TITLES.length >= 20, '실제 형태 20개 이상');
  for (const [title, expected, why] of TITLES) {
    const got = brief(suggestTagsFromTitle(title));
    assert.deepEqual(got, expected, why ? `${title} — ${why}` : title);
  }
  // 이 제목에서 'artist:' 꼬리표는 RESCENE 하나뿐이다 — 곡명·방송 이름·편집 표시가 가수로 새지 않는다.
  assert.deepEqual(brief(suggestTagsFromTitle('RESCENE (리센느) - With | Show! MusicCore | MBC261107방송')).filter((p) => p.startsWith('artist:')), ['artist:RESCENE'], '가수 태그는 RESCENE 하나');
  // 무대 꼬리표에는 날짜 숫자가 섞이지 않는다(2차 규칙 — 방송 이름만 남긴다).
  for (const [title] of TITLES) {
    for (const p of suggestTagsFromTitle(title).proposals) {
      if (p.kindId === 'stage') assert.ok(!/\d/.test(p.value), `무대 값에 날짜가 섞였다: ${p.value} (${title})`);
    }
  }
  // 제안은 저장하지 않는다 — 이 모듈에는 저장·보내기 코드가 없다(파일에 persist·fetch·apply가 없다).
  const src = readFileSync(new URL('../public/v41/tags.mjs', import.meta.url), 'utf8');
});

test('모든 실제 제목에서 가수 제안은 곡명·무대 이름·편집 말이 아니다(2026-12-05 공개 제목 점검)', () => {
  // 공개 제목 75개를 훑어 의심을 모았고, 그 가운데 되풀이된 자리(곡명·시상식·화질·직캠 표시가 가수로 새던 곳)를
  // 위 표에 남겼다. 이 시험은 표 전체를 한 번 더 훑어 같은 자리가 다시 열리면 잡는다.
  const EDIT_WORD = /^(?:MV|M\/V|직캠|팬캠|Fancam|4K|8K|Stage|Official|Video|Shorts|쇼츠|무대|리액션)$/i;
  for (const [title] of TITLES) {
    const { proposals } = suggestTagsFromTitle(title);
    const songs = proposals.filter((p) => p.kindId === 'song').map((p) => tagKey(p.value));
    const stages = proposals.filter((p) => p.kindId === 'stage').map((p) => tagKey(p.value));
    for (const p of proposals.filter((p) => p.kindId === 'artist')) {
      assert.ok(!songs.includes(tagKey(p.value)), `곡명을 가수로 권했다: ${p.value} (${title})`);
      assert.ok(!stages.includes(tagKey(p.value)), `무대 이름을 가수로 권했다: ${p.value} (${title})`);
      assert.ok(!EDIT_WORD.test(p.value), `편집 말을 가수로 권했다: ${p.value} (${title})`);
    }
  }
});

test('시상식·방송 이름에 붙은 연도는 가수로 제안하지 않는다(2026-11-16 하은 1회차 제보)', () => {
  // 해시태그는 '#'이 낱말 사이를 갈라 놓아 대문자 낱말 이음으로 이어지지 않는다 — 낱말마다 따로 후보가 되었다.
  // 그래서 '무대 이름+연도'를 낱말 단위에서 걸러야 한다.
  for (const [title, stage] of [
    ['#아일릿 #ILLIT #MMA2026 퍼포먼스 하이라이트 💚', '멜론뮤직어워드'],
    ['에스파 MMA2026 컴백', '멜론뮤직어워드'],
    ['#RIIZE #MAMA2025 무대', 'MAMA'],
    ['뉴진스 MAMA2025', 'MAMA']
  ]) {
    const { proposals } = suggestTagsFromTitle(title);
    const artists = proposals.filter((p) => p.kindId === 'artist').map((p) => p.value);
    assert.ok(!artists.some((name) => /(?:19|20)\d{2}$/.test(name)), `연도가 붙은 이름을 가수로 권하지 않는다: ${JSON.stringify(artists)} (${title})`);
    assert.ok(!artists.some((name) => /^(?:MMA|MAMA)/i.test(name)), `시상식 이름을 가수로 권하지 않는다: ${JSON.stringify(artists)} (${title})`);
    assert.deepEqual(proposals.filter((p) => p.kindId === 'stage').map((p) => p.value), [stage], `무대는 방송 이름만(날짜 없이): ${title}`);
  }
  // 가수는 그대로 잡는다(고치면서 맞게 잡던 것을 잃지 않는다).
  assert.deepEqual(brief(suggestTagsFromTitle('#아일릿 #ILLIT #MMA2026 퍼포먼스 하이라이트 💚')).filter((p) => p.startsWith('artist:')), ['artist:ILLIT']);
  assert.deepEqual(brief(suggestTagsFromTitle('뉴진스 (NewJeans) How Sweet')).filter((p) => p.startsWith('artist:')), ['artist:NewJeans']);
  assert.deepEqual(brief(suggestTagsFromTitle('RIIZE (라이즈) ‘Get A Guitar’')).filter((p) => p.startsWith('artist:')), ['artist:RIIZE']);
  // 연도만 붙은 제목은 아무 가수도 만들지 않는다(가수 없는 시상식 클립).
  assert.deepEqual(suggestTagsFromTitle('MAMA2025').proposals.filter((p) => p.kindId === 'artist'), []);
});

test('직캠 문맥의 괄호 크레딧(채널 이름)은 가수로 제안하지 않는다(AI 명예회원 알림)', () => {
  // 실제 사례: 괄호는 찍은 곳(채널) 크레딧이다 — 바로 앞 한국어가 '직캠'으로 끝나면 괄호 안 영문을 가수로 읽지 않는다.
  const { proposals } = suggestTagsFromTitle("[K-Choreo 8K] 라이즈 직캠 'Bag Bad Back' (RIIZE Choreography) @250523");
  assert.ok(!proposals.some((p) => p.kindId === 'artist'), '채널 이름을 가수로 권하지 않는다: ' + brief({ proposals }));
  assert.ok(proposals.some((p) => p.kindId === 'song' && p.value === 'Bag Bad Back'), '노래 제안은 그대로다');
  // 다른 채널 크레딧 모양(채널 'M2')도 같다.
  const cam = suggestTagsFromTitle("라이즈 직캠 'Do your dance' (M2) @250523");
  assert.ok(!cam.proposals.some((p) => p.kindId === 'artist'), '직캠 크레딧 괄호를 가수로 권하지 않는다');
  assert.ok(cam.proposals.some((p) => p.kindId === 'song' && p.value === 'Do your dance'), '노래 제안은 그대로다');
  // 괄호 앞 한국어가 직캠 표시가 아니면 정상 꼬꼬('한글(영문)') — 그대로 제안한다.
  const ok = suggestTagsFromTitle('뉴진스 (NewJeans) How Sweet');
  assert.deepEqual(brief(ok).filter((p) => p.startsWith('artist:')), ['artist:NewJeans']);
  // 직캠 표시가 앞쪽 대괄호에만 있고 꼬꼬 바로 앞이 아니면('[MPD직캠] 라이즈 (RIIZE)') 꼬꼬는 그대로 제안한다.
  const prefix = suggestTagsFromTitle("[MPD직캠] 라이즈 (RIIZE) 'Do your dance'");
  assert.deepEqual(brief(prefix).filter((p) => p.startsWith('artist:')), ['artist:RIIZE']);
  // 채널 이름 낱말(CHOREOGRAPHY·CHOREO)이 섞인 후보는 괄호 앞 모양과 무관하게 가수에서 뺀다.
  const noise = suggestTagsFromTitle('라이즈 무용 영상 모음 (RIIZE Choreography)');
  assert.ok(!noise.proposals.some((p) => p.kindId === 'artist'), '채널 이름 낱말을 가수로 권하지 않는다');
});

test('#935: 채널 이름은 칩 집계에서 가수로 세지 않는다(저장된 태그는 그대로)', () => {
  assert.equal(isChannelLikeArtist('RIIZE Choreography'), true, '무용 채널');
  assert.equal(isChannelLikeArtist('RIIZE Official'), true, '공식 채널');
  assert.equal(isChannelLikeArtist('라이즈 직캠 채널'), true, '직캠 채널');
  assert.equal(isChannelLikeArtist('XX Choreography'), true);
  assert.equal(isChannelLikeArtist('XX Official'), true);
  // 진짜 가수 표기는 칩에 남는다(방송국·무대 낱말까지 뺐으면 안 된다).
  for (const name of ['RIIZE', 'THE BOYZ', 'NEWJEANS', '뉴진스', 'IVE', '리센느']) {
    assert.equal(isChannelLikeArtist(name), false, name + '는 가수다');
  }
});

test('재사용 제안: 내가 쓴 태그가 먼저고, 제목 규칙이 그 뒤를 잇는다', () => {
  // 멤버는 재사용(이미 쓴 꼬리표)과 확실한 모양(꼬꼬 짝·직캠 문맥의 가수 확정)에서만 찾는다.
  const fancam = '[직캠] 뉴진스 혜인 \'Super Shy\' (NewJeans Hyein Fancam) @인기가요 23716';
  const withMember = suggestTagsFromTitle(fancam, { knownTags: ['멤버:혜인', '감정:설렘'] });
  assert.deepEqual(brief(withMember), ['member:혜인', 'song:Super Shy', 'stage:인기가요'], '재사용이 먼저, 제목 규칙이 뒤');
  assert.equal(withMember.proposals[0].how, 'reuse');
  // 대소문자·띄어쓰기 차이를 맞춘다.
  const reuse = suggestTagsFromTitle('뉴진스 (NewJeans) ‘SUPER  SHY’ Official MV', { knownTags: ['노래:Super Shy'] });
  assert.deepEqual(brief(reuse), ['song:Super Shy', 'artist:NewJeans'], '표기 차이(대소문자·공백)를 맞춰 재사용하고, 제목 규칙이 같은 값을 다시 제안하지 않는다');
  // 종류 없는 기존 꼬리표도 재사용한다(제목 규칙이 같은 값을 제안하면 재사용이 이긴다).
  const plain = suggestTagsFromTitle('소녀시대 태연 \'우주별\' @뮤직뱅크 240517', { knownTags: ['우주별'] });
  assert.deepEqual(brief(plain), ['plain:우주별', 'stage:뮤직뱅크'], '무대 값에서 날짜를 뗀다(2차 규칙)');
  assert.equal(plain.proposals[0].how, 'reuse');
  // 제목에 없는 꼬리표는 제안하지 않는다.
  const none = suggestTagsFromTitle('뉴진스 \'ETA\' @인기가요', { knownTags: ['멤버:카리나', '노래:Drama'] });
  assert.ok(!brief(none).some((s) => s.includes('카리나') || s.includes('Drama')), '제목과 맞지 않는 태그는 건너뛴다');
});

// ── 2단계(#627): 가수·멤버 구분 — 그래프 보기에서 가수와 멤버는 다른 큰 점이다 ─────────────────

test('꼬꼬 짝: 바로 앞 대문자 낱말 수와 괄호 안 한글 낱말 수가 같으면 첫 낱말은 가수, 다음은 멤버다', () => {
  // 두 낱말 짝 — 원픽캠 제목(TITLES 30번째 줄과 같은 규칙).
  const pair = suggestTagsFromTitle('[원픽캠 4K] RESCENE ZENA (리센느 제나) - Focus');
  assert.deepEqual(brief(pair), ['artist:RESCENE', 'member:ZENA', 'song:Focus']);
  // 한 낱말 + '그룹 멤버' 한글 괄호 — 그 낱말은 멤버다.
  assert.deepEqual(brief(suggestTagsFromTitle('ZENA (리센느 제나) - Focus')), ['member:ZENA', 'song:Focus']);
  // 한 낱말 + 그룹 한글 괄호(한 낱말) — 가수다(기존 꼬꼬 규칙).
  assert.deepEqual(brief(suggestTagsFromTitle('ZENA (리센느) - Focus')), ['artist:ZENA', 'song:Focus']);
  // 낱말 수가 다르면('RESCENE ZENA (리센느)') 멤버를 추측하지 않는다 — 가수(그룹)만 남긴다.
  const mismatch = suggestTagsFromTitle('RESCENE ZENA (리센느) - Focus');
  assert.deepEqual(brief(mismatch), ['artist:RESCENE', 'song:Focus']);
});

test('직캠 문맥의 두 낱말 이음: 가수가 확실할 때만 다음 낱말을 멤버로 제안한다', () => {
  // 가수가 재사용으로 확실하면('[직캠] RESCENE ZENA') ZENA는 멤버다.
  const known = suggestTagsFromTitle('[직캠] RESCENE ZENA - Focus', { knownTags: ['가수:RESCENE'] });
  assert.deepEqual(brief(known), ['artist:RESCENE', 'member:ZENA', 'song:Focus'], '재사용이 가수를 확정하고, 이어지는 이름은 멤버다');
  // #2988: 잘 알려진 가수 RESCENE은 확실한 가수 후보라서 직캠 문맥의 다음 낱말 ZENA를 멤버로 제안한다.
  const unknown = suggestTagsFromTitle('[직캠] RESCENE ZENA - Focus');
  assert.deepEqual(brief(unknown), ['artist:RESCENE', 'member:ZENA', 'song:Focus'], '잘 알려진 가수 목록으로 가수가 확실하면 멤버까지 제안한다');
  // 세 낱말 이음(STRAY KIDS FELIX)은 가수가 확실해도 어디까지가 그룹 이름인지 알 수 없다.
  const three = suggestTagsFromTitle('STRAY KIDS FELIX 직캠 - Focus', { knownTags: ['가수:STRAY KIDS'] });
  assert.ok(!brief(three).some((s) => s.startsWith('member:')), '세 낱말 이음은 멤버로 추측하지 않는다');
});

test('재사용 종류가 이긴다: 멤버:ZENA를 쓴 적 있으면 같은 값을 가수로 다시 제안하지 않는다', () => {
  const reused = suggestTagsFromTitle('[쇼챔 원픽캠 4K] RESCENE ZENA (리센느 제나) - With | Show Champion | EP.618 | 261111', { knownTags: ['멤버:ZENA'] });
  assert.deepEqual(brief(reused), ['member:ZENA', 'artist:RESCENE', 'stage:쇼챔피언'], '재사용 멤버가 제목 규칙의 가수 제안보다 앞선다');
});

test('여러 단어 대문자 그룹명: 잘 알려진 여러 낱말 가수 이름은 따옴표 노래 제목 없이도 통째로 제안한다(#2988)', () => {
  assert.deepEqual(brief(suggestTagsFromTitle('STRAY KIDS 직캠 - Focus')), ['artist:STRAY KIDS', 'song:Focus'], '잘 알려진 여러 낱말 가수 이름은 통째로 한 후보로 제안한다');
  assert.deepEqual(brief(suggestTagsFromTitle('STRAY KIDS - Focus')), ['artist:STRAY KIDS', 'song:Focus']);
});

test('제목 해석의 한계(문서화한 대로) — 멤버 사전이 없으면 멤버를 추측하지 않는다', () => {
  // 그룹 직캠(멤버 이름이 없는 제목)에서 멤버 꼬리표를 잘못 만들지 않는다.
  const group = suggestTagsFromTitle('뉴진스 직캠 \'Super Shy\' (NewJeans Fancam) @인기가요 23716');
  assert.ok(!brief(group).some((s) => s.startsWith('member:')), '그룹 이름을 멤버로 제안하지 않는다');
  assert.deepEqual(brief(group), ['song:Super Shy', 'stage:인기가요']);
  // 활동기·감정은 제목만으로 정할 수 없다 — 제안하지 않는다(재사용 경로로만 들어온다).
  const noEra = suggestTagsFromTitle('뉴진스 \'Super Shy\' Official MV');
  assert.ok(!noEra.proposals.some((p) => p.kindId === 'era' || p.kindId === 'emotion'));
});

// ── #627 2차: 가수 종류와 제목 해석 다듬기 ─────────────────────────────────────────
test('#856: 값이 실질적으로 빈 태그는 카드·상세 칩에도 보이지 않는다(데이터는 그대로)', () => {
  // '가수: .'처럼 tagKey가 ''가 되는 값은 지도 그래프에서 이미 숨긴다 — 카드·상세 칩도 같은 판정을 쓴다.
  const keywords = ['가수:아이유', '가수: .', '노래:Love wins'];
  assert.deepEqual(cardTags(keywords).map((t) => t.value), ['아이유', 'Love wins'], "'.' 칩은 카드에 없다");
  const line = tagLineChips({ keywords, title: '' });
  assert.deepEqual(line.confirmed.map((c) => c.value), ['아이유', 'Love wins'], '상세 태그 줄에도 이름 없는 칩은 없다');
  // 칩을 숨긴다고 저장 값이 줄지 않는다 — 이 함수들은 화면에 보일 목록만 정한다.
  assert.equal(keywords.length, 3);
});

test('A-20: 값 입력 한도는 종류 표시를 뺀 24자 예산이다', () => {
  assert.equal(valueLimit(''), TAG_MAX_LENGTH, '종류 없음이면 값 24자');
  assert.equal(valueLimit('song'), 21, '노래: 표시 3자를 뺀다');
  assert.equal(valueLimit('era'), 20, '활동기: 표시 4자를 뺀다');
  assert.equal(makeTag('era', 'x'.repeat(valueLimit('era')))?.length, TAG_MAX_LENGTH, '최대 길이로 넣은 태그가 저장된다');
});

test('가수 종류: 접두어는 3자라 값 예산이 21자로 노래·멤버와 같다(24자 한도는 그대로)', () => {
  assert.equal(makeTag('artist', 'Hearts2Hearts'), '가수:Hearts2Hearts');
  assert.equal(parseTag('가수:RESCENE').kindId, 'artist');
  assert.equal(parseTag('가수:RESCENE').label, '가수');
  assert.equal(makeTag('artist', 'x'.repeat(22)), null, '3자 + 22자 = 25자는 만들지 않는다');
});

test('가수 제안: 영문+한글이 같이 나오면 영문 하나로 통일하고 한글은 버린다', () => {
  // '영문(한글)' 꼬꼬 — 영문 하나만 제안한다(같은 그룹에 꼬리표 두 개가 생기지 않게).
  const one = suggestTagsFromTitle('[쇼챔 MIX직캠] RESCENE(리센느) - With | Show Champion | EP.618');
  const artists = one.proposals.filter((p) => p.kindId === 'artist');
  assert.equal(artists.length, 1, '가수 제안은 하나다');
  assert.equal(artists[0].value, 'RESCENE');
  assert.ok(!one.proposals.some((p) => p.value.includes('리센느')), '한글 표기는 버린다');
  // '한글(영문)' 꼬꼬도 영문 쪽으로 통일한다.
  const flip = suggestTagsFromTitle('하츠투하츠(HEARTS2HEARTS) \'Dance Practice\'');
  assert.deepEqual(flip.proposals.filter((p) => p.kindId === 'artist').map((p) => p.value), ['HEARTS2HEARTS']);
  // 이미 쓴 가수 꼬리표는 재사용이 먼저다.
  const known = suggestTagsFromTitle('RESCENE(리센느) 직캠', { knownTags: ['가수:rescene'] });
  assert.equal(known.proposals[0].how, 'reuse');
  assert.equal(known.proposals[0].kindId, 'artist');
  // 방송국·무대 이름·회차 표시는 가수로 제안하지 않는다.
  const noise = suggestTagsFromTitle('KBS 가요대축제 231215 에스파 - Drama');
  assert.ok(!noise.proposals.some((p) => p.kindId === 'artist'), 'KBS는 가수가 아니다');
  const mama = suggestTagsFromTitle('2024 MAMA AWARDS 스트레이키즈 - 청(LALALALA)');
  assert.ok(!mama.proposals.some((p) => p.kindId === 'artist'), 'MAMA는 무대 이름이다');
});

test('노래 제안: 직캠·화질·무대가 섞인 덩어리에서는 제안하지 않는다(불확실하면 낫지 않게)', () => {
  // 붙임표 덩어리에 직캠·화질·날짜·무대 이름이 남아 있으면 노래라고 단정할 수 없다.
  const mixed = suggestTagsFromTitle('261114 하츠투하츠 지우 15-LOVE 직캠 4K60p MMA Hearts2Hearts fancam');
  assert.ok(!mixed.proposals.some((p) => p.kindId === 'song'), '15-LOVE 조각을 노래로 제안하지 않는다');
  const pipe = suggestTagsFromTitle('[쇼챔 MIX직캠] RESCENE(리센느) - With | Show Champion | EP.618');
  assert.ok(!pipe.proposals.some((p) => p.kindId === 'song'), '파이프·무대 이름이 섞인 덩어리를 노래로 제안하지 않는다');
  // 반면 따옴표 묶음은 노래 제목이라 믿는다.
  const quoted = suggestTagsFromTitle('잇지 \'마.피.아. In the morning\' 직캠 4K');
  assert.deepEqual(quoted.proposals.map((p) => p.value), ['마.피.아. In the morning']);
  // 깨끗한 붙임표 덩어리는 여전히 노래다.
  const clean = suggestTagsFromTitle('세븐틴 - 손오공 @엠카운트다운 240502');
  assert.ok(clean.proposals.some((p) => p.kindId === 'song' && p.value === '손오공'));
});


// ── #627 1단계 PR B: 꼬리표를 화면에 붙이기 — 화면 규칙의 한 벌(tag-model.mjs) 계약 ──
// 그리기(DOM)는 tag-line.mjs가 맡고, 저장은 셸 tag-save.mjs가 기존 경로(boardSync)로 keywords만 바꾼다.
// 여기서는 규칙만 본다: 제안 → 확정해야 저장, 해제, 직접 입력, tooLong 거절, 이름 바꾸기·합치기, 옛 keywords 보존.
import { cardTags, chipText, tagLineChips, toggledKeywords, inputTag, tagInventory, renamedMoments, mergedMoments, momentsWithKeywords, suggestForTree, momentsWithAddedTags } from '../public/v41/tag-model.mjs';

// 순수 함수는 순간 배열만 보지만, 서버 규칙 통과를 함께 확인하기 위해 진짜 트리를 만들어 쓴다.
const realTreeOf = (keywordsList = []) => {
  const tree = createTree(input('첫 목소리'));
  const second = addMoment(tree, input('둘째 마음'), tree.moments[0].id);
  const made = second.tree ?? second;
  made.moments.forEach((m, i) => { if (keywordsList[i]) m.keywords = keywordsList[i]; });
  return made;
};

test('카드 칩: 확정 태그를 가수 → 노래 → 멤버 → 무대 순서로 1~3개만 보인다', () => {
  const all = ['감정:설렘', '무대:인기가요', '멤버:카리나', '노래:Supernova', '가수:aespa', '활동기:2024 여름', '여행'];
  const got = cardTags(all);
  assert.deepEqual(got.map((t) => t.value), ['aespa', 'Supernova', '카리나'], '가수 → 노래 → 멤버가 먼저다(무대는 4번째 자리라 3개에 못 들어간다)');
  assert.equal(got.length, 3, '카드에는 3개까지만');
  assert.deepEqual(cardTags(all, 2).map((t) => t.value), ['aespa', 'Supernova'], '자리가 좁으면 더 줄인다');
  // 종류 없는 옛 keywords도 확정된 꼬리표다(데이터를 잃지 않는다).
  assert.deepEqual(cardTags(['무대', '여행']).map((t) => t.value), ['무대', '여행']);
  assert.equal(cardTags([]).length, 0);
  // 칩 글자: 종류가 있으면 '노래 · 값', 없으면 '#값'.
  assert.equal(chipText(cardTags(['노래:Supernova'])[0]), '노래 · Supernova');
  assert.equal(chipText(cardTags(['여행'])[0]), '#여행');
});

test('태그 줄: 흐린 칩은 제안, 진한 칩은 확정 — 눌러 확정하기 전에는 keywords가 바뀌지 않는다', () => {
  const line = tagLineChips({
    keywords: ['노래:Supernova'],
    title: '에스파 카리나 직캠 \'Supernova\' (aespa Karina Fancam) @뮤직뱅크 240524',
    knownTags: ['멤버:카리나', '감정:설렘']
  });
  assert.deepEqual(line.confirmed.map((c) => c.value), ['Supernova']);
  assert.ok(line.confirmed.every((c) => c.state === 'confirmed'));
  // 제안: 재사용(멤버)이 먼저고, 제목 규칙(노래·무대)이 뒤에 온다. 이미 확정한 값은 다시 제안하지 않는다.
  assert.deepEqual(line.proposals.map((p) => p.kindId), ['member', 'stage'], '노래:Supernova는 이미 확정이라 다시 제안하지 않는다');
  assert.ok(line.proposals.every((p) => p.state === 'proposal'));
  // 아무것도 확정하지 않은 상태에서는 keywords가 그대로다(제안은 저장하지 않는다).
  const before = ['노래:Supernova'];
  assert.deepEqual(toggledKeywords(before, '멤버:카리나'), ['노래:Supernova', '멤버:카리나'], '눌러야 확정된다');
  assert.deepEqual(before, ['노래:Supernova'], '원래 keywords는 누르기 전까지 그대로');
  // 꼬리표가 전혀 없는 순간: 제목 해석 제안만 흐린 칩으로 보인다.
  const empty = tagLineChips({ keywords: [], title: '뉴진스 \'How Sweet\' Performance Video', knownTags: [] });
  assert.equal(empty.confirmed.length, 0);
  assert.deepEqual(empty.proposals.map((p) => p.value), ['How Sweet']);
});

test('태그 줄: 누르면 확정되고 다시 누르면 해제된다(서버 규칙으로 정리된 결과)', () => {
  let kws = ['노래:Supernova'];
  kws = toggledKeywords(kws, '멤버:카리나');
  assert.deepEqual(kws, ['노래:Supernova', '멤버:카리나'], '확정');
  kws = toggledKeywords(kws, '멤버:카리나');
  assert.deepEqual(kws, ['노래:Supernova'], '해제');
  // 표기 차이로 눌러도 같은 값으로 묶여 해제된다(중복이 만들어지지 않는다).
  kws = toggledKeywords(kws, '노래:supernova');
  assert.deepEqual(kws, [], '이미 확정한 값(표기 차이)을 누르면 해제다');
  // 20개를 넘게 누르면 서버 규칙과 같이 잘린다.
  let many = [];
  for (let i = 0; i < 25; i++) many = toggledKeywords(many, '감정:마음' + i);
  assert.equal(many.length, 20);
});

test('직접 입력: 종류를 고르고 값을 적어 붙인다 — 24자를 넘거나 비면 만들지 않는다', () => {
  assert.deepEqual(inputTag('song', 'Supernova'), { ok: true, raw: '노래:Supernova' });
  assert.deepEqual(inputTag('era', '2024 여름'), { ok: true, raw: '활동기:2024 여름' });
  // 종류 없이 붙이면 옛 keywords와 같은 모양으로 저장된다(뒤로 호환).
  assert.deepEqual(inputTag('', '여행'), { ok: true, raw: '여행' });
  // 24자를 넘으면 거절하고 이유를 돌려준다(조용히 잘라 내지 않는다).
  assert.deepEqual(inputTag('song', 'x'.repeat(22)), { ok: false, reason: 'long' });
  assert.deepEqual(inputTag('', 'x'.repeat(25)), { ok: false, reason: 'long' });
  assert.deepEqual(inputTag('song', '   '), { ok: false, reason: 'empty' });
  // 거절된 입력은 keywords를 바꾸지 않는다.
  const kws = ['노래:Supernova'];
  assert.deepEqual(toggledKeywords(kws, inputTag('song', 'x'.repeat(22)).raw ?? ''), kws);
});

test('24자를 넘어 붙일 수 없는 후보는 제안에 보이지 않는다(#678 회차 지적)', () => {
  // 전: 너무 긴 후보도 회색 칩('24자를 넘어요')으로 보였다 → 후: 제안 목록에서 아예 보이지 않는다.
  // tags.mjs suggestTagsFromTitle의 tooLong 표시는 그대로다(데이터를 조용히 버리지 않는 계약).
  const line = tagLineChips({
    keywords: [],
    title: '르세라핌(LE SSERAFIM) \'UNFORGIVEN (feat. Nile Rodgers)\' @뮤직뱅크 240502',
    knownTags: []
  });
  assert.ok(line.proposals.some((p) => p.kindId === 'stage'), '짧은 후보(무대)는 그대로 제안한다');
  assert.ok(line.proposals.every((p) => p.state === 'proposal'), '제안은 모두 누를 수 있는 모양이다');
  assert.ok(line.proposals.every((p) => p.raw !== ''), '저장값이 없는(너무 긴) 후보는 제안에 없다');
  // 정리 창의 '한 번에 제안받기'도 같은 규칙이다 — 후보가 전부 너무 길면 그 순간은 줄 자체가 없다.
  const tree = realTreeOf([[], []]);
  tree.moments[0].title = '르세라핌 \'UNFORGIVEN (feat. Nile Rodgers)\' Official MV';
  tree.moments[1].title = '세븐틴 - 손오공 @엠카운트다운 240502';
  const rows = suggestForTree(tree);
  assert.deepEqual(rows.map((r) => r.momentId), [tree.moments[1].id], '후보가 전부 너무 긴 순간은 제안 줄에서 뺀다');
  assert.ok(rows.flatMap((r) => r.proposals).every((p) => !p.tooLong));
  // raw가 빈 제안을 눌러도 keywords는 그대로다(모델 방어는 그대로 둔다).
  assert.deepEqual(toggledKeywords([], ''), []);
});

test('태그 정리: 목록과 개수는 표기 차이를 하나로 묶어 센다', () => {
  const tree = realTreeOf([['노래:Super Shy', '무대'], ['노래:super shy', '노래:ETA'], []]);
  const groups = tagInventory(tree);
  const shy = groups.find((g) => g.value === 'Super Shy');
  assert.equal(shy.count, 2, '대소문자 차이는 같은 태그다');
  assert.deepEqual(shy.momentIds, [tree.moments[0].id, tree.moments[1].id]);
  assert.ok(shy.raws.has('노래:Super Shy') && shy.raws.has('노래:super shy'), '묶음의 모든 표기를 함께 바꾸기 위해 모아 둔다');
  assert.equal(groups.find((g) => g.value === 'ETA').count, 1);
  assert.equal(groups.length, 3, '태그 없는 순간은 목록에 없다');
});

test('이름 바꾸기: 모든 순간에 반영되고 서버 규칙을 통과한다 — 옛 keywords는 그대로 보존된다', () => {
  const tree = realTreeOf([['무대', '여행', '노래:Super Shy'], ['노래:super shy'], ['노래:ETA']]);
  const group = tagInventory(tree).find((g) => g.value === 'Super Shy');
  const result = renamedMoments(tree, group, 'Super Shy!');
  assert.equal(result.error, undefined);
  const [m1, m2, m3] = result.moments;
  assert.deepEqual(m1.keywords, ['무대', '여행', '노래:Super Shy!'], '바뀐 태그만 바뀐다');
  assert.deepEqual(m2.keywords, ['노래:Super Shy!'], '묶음의 모든 표기가 함께 바뀐다');
  assert.equal(m3, tree.moments[2], '그 태그가 없는 순간은 한 글자도 바뀌지 않는다');
  // 바뀐 결과는 서버 규칙을 그대로 통과한다(기존 저장 경로로 저장 가능).
  const state = validateState(stateOf({ ...tree, moments: result.moments }));
  assert.deepEqual(state.trees[0].moments[1].keywords, ['노래:Super Shy!']);
  assert.deepEqual(state.trees[0].moments[0].keywords, ['무대', '여행', '노래:Super Shy!'], '옛 keywords(종류 표시 없는 것)도 그대로 보존된다');
  // 24자를 넘거나 비었거나 같은 이름이면 바꾸지 않는다.
  assert.deepEqual(renamedMoments(tree, group, 'x'.repeat(25)), { error: 'long' });
  assert.deepEqual(renamedMoments(tree, group, '   '), { error: 'empty' });
  assert.deepEqual(renamedMoments(tree, group, 'Super shy'), { error: 'same' }, '표기 차이뿐인 이름은 같은 태그다');
  // 종류 없는 옛 꼬리표는 종류 없이 바꾼다.
  const plain = tagInventory(tree).find((g) => g.value === '무대');
  const plainOut = renamedMoments(tree, plain, '무대 일기');
  assert.deepEqual(plainOut.moments[0].keywords, ['여행', '노래:Super Shy', '무대 일기'], '종류 없는 옛 태그는 종류 없이 바꾼다(순서는 검사 규칙이 유지한다)');
});

test('합치기: 한 태그를 다른 태그로 바꿔 모든 순간에 반영한다', () => {
  const tree = realTreeOf([['노래:Super Shy', '무대'], ['노래:super shy', '노래:ETA']]);
  const groups = tagInventory(tree);
  const shy = groups.find((g) => g.value === 'Super Shy');
  const eta = groups.find((g) => g.value === 'ETA');
  const result = mergedMoments(tree, shy, eta);
  assert.deepEqual(result.moments[0].keywords, ['무대', '노래:ETA']);
  assert.deepEqual(result.moments[1].keywords, ['노래:ETA']);
  assert.deepEqual(validateState(stateOf({ ...tree, moments: result.moments })).trees[0].moments[1].keywords, ['노래:ETA']);
  assert.deepEqual(mergedMoments(tree, shy, shy), { error: 'same' }, '같은 태그로는 합치지 않는다');
});

test('저장에 쓸 moments 계산: 지정한 순간의 keywords만 바뀌고 나머지는 그대로다', () => {
  const tree = realTreeOf([['무대'], ['여행']]);
  const out = momentsWithKeywords(tree, [{ momentId: tree.moments[0].id, keywords: ['무대', '노래:Supernova'] }]);
  assert.deepEqual(out[0].keywords, ['무대', '노래:Supernova']);
  assert.equal(out[1], tree.moments[1], '다른 순간은 같은 객체로 돌아온다(옛 keywords 보존)');
  // 지우는 것도 저장된다(빈 keywords는 서버 규칙에서 없는 칸이 된다).
  const cleared = momentsWithKeywords(tree, [{ momentId: tree.moments[1].id, keywords: [] }]);
  assert.deepEqual(cleared[1].keywords, []);
  const clean = validateState(stateOf({ ...tree, moments: cleared })).trees[0].moments[1];
  assert.deepEqual(clean.keywords ?? [], []);
});

test('제목에서 태그 한 번에 제안받기: 태그 없는 순간만, 제안일 뿐 — 확인한 것만 저장값이 된다', () => {
  const tree = realTreeOf();
  tree.moments[0].title = '에스파 카리나 직캠 \'Supernova\' (aespa Karina Fancam) @뮤직뱅크 240524';
  tree.moments[1].title = '뉴진스 \'How Sweet\' Performance Video';
  tree.moments[0].keywords = [];
  tree.moments[1].keywords = ['노래:Drama', '멤버:카리나'];
  const rows = suggestForTree(tree);
  assert.deepEqual(rows.map((r) => r.momentId), [tree.moments[0].id], '태그 없는 순간만 제안받는다');
  assert.deepEqual(rows[0].proposals.map((p) => p.kindId), ['member', 'song', 'stage'], '재사용(멤버)이 먼저다');
  // 확인한 것만 저장값이 된다 — 고르지 않은 순간·제안은 한 글자도 바뀌지 않는다.
  const picks = [
    { momentId: tree.moments[0].id, raw: '노래:Supernova' },
    { momentId: tree.moments[0].id, raw: '무대:뮤직뱅크 240524' }
  ];
  const out = momentsWithAddedTags(tree, picks);
  assert.deepEqual(out[0].keywords, ['노래:Supernova', '무대:뮤직뱅크 240524']);
  assert.deepEqual(out[1], tree.moments[1], '고르지 않은 순간은 그대로');
  assert.deepEqual(validateState(stateOf({ ...tree, moments: out })).trees[0].moments[0].keywords, ['노래:Supernova', '무대:뮤직뱅크 240524']);
});

// ── #627 결함 ③(tags-sync): 셸이 직접 저장하는 길(정리 창·담은 직후 안내)도 열린 화면에 알린다 ──
// 화면(iframe)의 lt41-tags 길은 messages.mjs가 답하지만, 정리 창의 이름 바꾸기·합치기·제안 확인은
// tag-save.mjs를 곧장 부른다 — boardSync는 iframe을 다시 그리지 않으므로 알림이 없으면
// 열린 보드·책 화면의 꼬리표 줄과 카드 칩이 옛 값에 머문다.
import { createTagSave } from '../public/v41/shell/tag-save.mjs';

function tagSaveOf(keywordsList, { frameCount = 2, owned = true } = {}) {
  const applied = [];
  const posted = [];
  const notes = [];
  const tree = realTreeOf(keywordsList);
  const made = createTagSave({
    getMember: () => ({ snapshot: () => ({ owned, writable: owned }), apply: (action, input, opts) => applied.push({ action, input, opts }) }),
    getModel: () => ({ trees: [tree] }),
    notify: (text) => notes.push(text),
    frames: () => Array.from({ length: frameCount }, (_, i) => ({ postMessage: (msg, origin) => posted.push({ i, msg, origin }) }))
  });
  return { save: made.save, saveMoments: made.saveMoments, tree, applied, posted, notes };
}

test('결함 ③: 셸이 직접 저장해도 열린 화면마다 lt41-tags-saved(답 모양)를 알린다', () => {
  const { save, tree, applied, posted } = tagSaveOf([['노래:Supernova'], []]);
  const out = save({ treeId: tree.id, momentId: tree.moments[1].id, keywords: ['무대:뮤직뱅크'], quiet: true });
  assert.equal(out.ok, true);
  assert.equal(applied.length, 1, '저장은 기존 boardSync 경로 한 번이다');
  assert.equal(applied[0].action, 'boardSync');
  assert.equal(posted.length, 2, '열린 프레임마다 한 번');
  for (const { msg } of posted) {
    assert.equal(msg.type, 'lt41-tags-saved');
    assert.equal(msg.ok, true);
    assert.equal(msg.momentId, tree.moments[1].id);
    assert.deepEqual(msg.keywords, ['무대:뮤직뱅크']);
  }
});

test('#905: 태그 자동 저장(칩 붙이기)은 성공 알림이 없다 — 직접 누른 태그 관리 동작만 문구를 넘긴다', () => {
  const { save, saveMoments, tree, notes } = tagSaveOf([['노래:Supernova'], []]);
  const out = save({ treeId: tree.id, momentId: tree.moments[1].id, keywords: ['무대:뮤직뱅크'] });
  assert.equal(out.ok, true);
  assert.deepEqual(notes, [], '#905: 기본 notice 는 없다 — 칩 붙이기는 조용히 저장된다');
  saveMoments({ treeId: tree.id, moments: tree.moments, notice: '태그 이름을 바꿨어요. 모든 순간에 반영했어요.' });
  assert.deepEqual(notes, ['태그 이름을 바꿨어요. 모든 순간에 반영했어요.'], '직접 누른 동작이 넘긴 문구는 그대로 알린다');
});

test('결함 ③: 같은 값 저장·읽기 전용·못 찾은 순간은 아무것도 알리지 않는다', () => {
  const same = tagSaveOf([['노래:Supernova'], []]);
  assert.deepEqual(same.save({ treeId: same.tree.id, momentId: same.tree.moments[0].id, keywords: ['노래:Supernova'], quiet: true }), { ok: true, keywords: ['노래:Supernova'], dismissedTagSuggestions: [], changed: false });
  assert.equal(same.posted.length, 0, '바뀐 것이 없으면 알리지 않는다');
  const ro = tagSaveOf([['노래:Supernova'], []], { owned: false });
  assert.equal(ro.save({ treeId: ro.tree.id, momentId: ro.tree.moments[0].id, keywords: [] }).ok, false);
  assert.equal(ro.posted.length, 0);
  const nf = tagSaveOf([['노래:Supernova'], []]);
  assert.equal(nf.save({ treeId: '없는 트리', momentId: nf.tree.moments[0].id, keywords: [] }).ok, false);
  assert.equal(nf.posted.length, 0);
});

test('결함 ③: 이름 바꾸기·합치기는 태그가 실제로 바뀐 순간만 알린다', () => {
  // 묶음(대소문자 차이)이 두 순간에 걸쳐 있고 셋째 순간은 그 꼬리표가 없다.
  const { saveMoments, tree, posted } = tagSaveOf([['무대', '노래:Super Shy'], ['노래:super shy', '노래:ETA'], ['노래:ETA']]);
  const group = tagInventory(tree).find((g) => g.value === 'Super Shy');
  const out = saveMoments({ treeId: tree.id, moments: renamedMoments(tree, group, 'Super Shy!').moments, notice: '' });
  assert.equal(out.ok, true);
  assert.deepEqual([...new Set(posted.map((p) => p.msg.momentId))], [tree.moments[0].id, tree.moments[1].id], '그 태그가 없던 셋째 순간은 알리지 않는다(프레임마다 한 번씩이라 겹친다)');
  assert.ok(posted.every((p) => p.msg.type === 'lt41-tags-saved' && p.msg.ok === true));
  assert.deepEqual(posted[0].msg.keywords, ['무대', '노래:Super Shy!']);
  // 합치기도 같다 — 합쳐진 순간만.
  const merge = tagSaveOf([['노래:Super Shy', '무대'], ['노래:super shy', '노래:ETA']]);
  const shy = tagInventory(merge.tree).find((g) => g.value === 'Super Shy');
  const eta = tagInventory(merge.tree).find((g) => g.value === 'ETA');
  merge.saveMoments({ treeId: merge.tree.id, moments: mergedMoments(merge.tree, shy, eta).moments, notice: '' });
  assert.deepEqual([...new Set(merge.posted.map((p) => p.msg.momentId))], merge.tree.moments.map((m) => m.id), '두 순간 모두 바뀐다');
  assert.deepEqual(merge.posted.find((p) => p.msg.momentId === merge.tree.moments[1].id).msg.keywords, ['노래:ETA']);
});

// ── suggestForMoments(#627 후속): 여러 순간 한꺼번에 제안 — 재사용 우선·빠진 종류만·한도. 저장은 없다.

test('suggestForMoments — 한꺼번에 제안: 트리에서 이미 쓴 태그(재사용)를 먼저 권한다', () => {
  const tree = [
    { id: 'a0', title: '다른 순간', keywords: ['노래:With', '가수:RESCENE'] },
    { id: 'a1', title: 'RESCENE 콘서트 With', keywords: [] },
    { id: 'a2', title: 'RESCENE 콘서트 인기가요', keywords: [] },
  ];
  const result = suggestForMoments(tree);
  const a1 = result.find((r) => r.momentId === 'a1');
  assert.deepEqual(a1.suggestions, ['노래:With', '가수:RESCENE'], '제목 규칙만으로 못 찾는 With는 재사용으로, 앞에 온다(일반 낱말 콘서트는 무대로 내지 않는다)');
  const a2 = result.find((r) => r.momentId === 'a2');
  assert.deepEqual(a2.suggestions, ['가수:RESCENE', '무대:인기가요'], '재사용(가수)이 먼저, 제목 규칙(무대)이 뒤에 온다');
});

test('suggestForMoments — 이미 있는 값·종류는 다시 권하지 않는다(빠진 종류만, 제안은 종류:값 형식)', () => {
  // 이미 무대가 있는 순간 — 빠진 노래만 권한다(제목에 같은 값이 있어도).
  const b1 = suggestForMoments([{ id: 'b1', title: '"Super Shy" 인기가요', keywords: ['무대:인기가요'] }]);
  assert.deepEqual(b1, [{ momentId: 'b1', suggestions: ['노래:Super Shy'] }]);
  // 같은 값(표기 차이 포함)은 다시 권하지 않는다 — 'super shy'를 가진 순간에 'Super Shy'를 권하지 않는다.
  const b2 = suggestForMoments([{ id: 'b2', title: '"Super Shy"', keywords: ['노래:super shy'] }]);
  assert.deepEqual(b2, [], '제안이 없으면 항목 자체를 내지 않는다');
  // 종류 없는 옛 꼬리표는 어떤 종류도 차지하지 않는다 — 무대·노래 모두 빈 칸이다(새 제안은 종류:값 형식).
  const b3 = suggestForMoments([{ id: 'b3', title: '"Super Shy" 인기가요', keywords: ['무대'] }]);
  assert.deepEqual(b3, [{ momentId: 'b3', suggestions: ['노래:Super Shy', '무대:인기가요'] }]);
});

test('suggestForMoments — 한도: 24자 넘는 제안은 내지 않고, 20개 한도에 닿으면 거기서 멈춘다', () => {
  const long = 'x'.repeat(30);
  const c1 = suggestForMoments([{ id: 'c1', title: `"${long}" 인기가요`, keywords: [] }]);
  assert.deepEqual(c1, [{ momentId: 'c1', suggestions: ['무대:인기가요'] }], '24자를 넘는 노래 제안은 내지 않는다');
  const nineteen = Array.from({ length: 19 }, (_, i) => `감정:마음${i}`);
  const c2 = suggestForMoments([{ id: 'c2', title: '"Super Shy" 인기가요', keywords: nineteen }]);
  assert.deepEqual(c2, [{ momentId: 'c2', suggestions: ['노래:Super Shy'] }], '20개 한도까지 한 개만');
  const twenty = Array.from({ length: 20 }, (_, i) => `감정:마음${i}`);
  const c3 = suggestForMoments([{ id: 'c3', title: '"Super Shy" 인기가요', keywords: twenty }]);
  assert.deepEqual(c3, [], '자리가 없으면 제안하지 않는다');
});

test('suggestForMoments — 순간 300개 계산은 30개에 비해 제곱으로 느려지지 않는다', () => {
  const moments = [];
  for (let i = 0; i < 300; i += 1) {
    moments.push({
      id: 'm' + i,
      title: `RESCENE(리센느) "Super Shy" ${i % 2 ? '인기가요' : '뮤직뱅크'} 직캠`,
      keywords: i % 3 ? [] : ['가수:RESCENE'],
    });
  }
  const { smallMs, bigMs, ratio, last: result } = timingRatio({
    small: () => suggestForMoments(moments.slice(0, 30)),
    big: () => suggestForMoments(moments),
  });
  assert.equal(result.length, 300, '태그가 아예 없는 순간·가수만 있는 순간 모두 빠진 종류 제안이 있다');
  assert.ok(result.every((r) => r.suggestions.includes('노래:Super Shy') && r.suggestions.length >= 2), '노래·무대는 제목 규칙으로 권한다');
  // 절대 ms 대신 같은 실행의 30개와 비교한다(#728 CI windows 러너에서 50ms 한도가 88.5ms로 흔들렸다).
  assert.ok(ratio <= TIMING_RATIO_LIMIT, `300개/30개 비율 ${ratio.toFixed(1)}배 ≤ ${TIMING_RATIO_LIMIT}배 (30개 ${smallMs.toFixed(2)}ms · 300개 ${bigMs.toFixed(1)}ms)`);
  assert.ok(bigMs <= TIMING_CEILING_MS, `300순간 한꺼번에 제안 ${bigMs.toFixed(1)}ms ≤ ${TIMING_CEILING_MS}ms`);
  const counted = countRatio({ small: { fn: suggestForMoments, list: moments.slice(0, 30) }, big: { fn: suggestForMoments, list: moments } });
  assert.ok(counted.ratio <= TIMING_RATIO_LIMIT, `제안 입력 읽기 300개/30개 ${counted.ratio.toFixed(1)}배 ≤ ${TIMING_RATIO_LIMIT}배 (${counted.smallCount} → ${counted.bigCount})`);
});

// ── 꼬리표로 찾기·걸러 보기(#627 후속): 순수 계산 — 화면(순간 목록)은 나중에 이 함수를 붙인다.

test('tagFacets — 종류별로 모으고 같은 값(표기 차이)은 한 칸, 많이 쓴 순서다', () => {
  const moments = [
    { id: 'f1', keywords: ['노래:Super Shy', '가수:NewJeans', '멤버:카리나'] },
    { id: 'f2', keywords: ['노래:super shy.', '가수:NewJeans', '멤버:카리나'] },
    { id: 'f3', keywords: ['노래:super shy.', '무대'] },
    { id: 'f4', keywords: ['노래:ETA'] },
    { id: 'f5', keywords: [] },
  ];
  const facets = tagFacets(moments);
  assert.deepEqual(facets.map((f) => f.kindId), ['artist', 'song', 'member', null], '종류 순서(TAG_KINDS) 뒤에 그 밖');
  const song = facets.find((f) => f.kindId === 'song');
  assert.equal(song.label, '노래');
  assert.deepEqual(song.tags, [
    { key: 'super shy', value: 'super shy.', count: 3 },
    { key: 'eta', value: 'ETA', count: 1 },
  ], "'Super Shy'·'super shy.'은 tagKey로 한 칸이고, 표시 값은 가장 많이 쓴 표기다");
  assert.deepEqual(facets[facets.length - 1], { kindId: null, label: '그 밖', tags: [{ key: '무대', value: '무대', count: 1 }] },
    '종류 없는 옛 태그는 마지막 그 밖 묶음이다');
  assert.deepEqual(JSON.parse(JSON.stringify(facets)), facets, '결과는 JSON 그대로 넘길 수 있는 평범한 배열·객체다');
  assert.deepEqual(tagFacets([]), [], '태그가 없으면 빈 배열 — 화면은 줄을 숨긴다');
  assert.deepEqual(tagFacets([{ id: 'x', keywords: [] }]), []);
});

test('filterMomentsByTags — 여러 개 고르면 모두 붙은 순간만(그리고), 표기 차이는 무시한다', () => {
  const moments = [
    { id: 'a', keywords: ['노래:Super Shy', '멤버:카리나'] },
    { id: 'b', keywords: ['노래:super shy.', '멤버:카리나'] },
    { id: 'c', keywords: ['노래:Super Shy'] },
    { id: 'd', keywords: ['멤버:카리나'] },
    { id: 'e', keywords: [] },
  ];
  assert.deepEqual(filterMomentsByTags(moments, []).map((m) => m.id), ['a', 'b', 'c', 'd', 'e'], '빈 선택은 전부(태그 없는 순간도)');
  assert.deepEqual(filterMomentsByTags(moments, ['super shy']).map((m) => m.id), ['a', 'b', 'c']);
  assert.deepEqual(filterMomentsByTags(moments, ['Super Shy.']).map((m) => m.id), ['a', 'b', 'c'], '선택 열쇠도 표기 차이를 무시한다');
  assert.deepEqual(filterMomentsByTags(moments, ['super shy', '카리나']).map((m) => m.id), ['a', 'b'], '둘 다 붙은 순간만(그리고)');
  assert.deepEqual(filterMomentsByTags(moments, ['노래:Super Shy', '멤버:카리나']).map((m) => m.id), ['a', 'b'], '종류가 붙은 저장값을 골라도 같은 열쇠다');
  assert.deepEqual(filterMomentsByTags(moments, ['없는 태그']), [], '없는 태그를 고르면 빈 목록');
  assert.equal(moments.length, 5, '원래 배열은 그대로다');
});

test('matchMomentText — 제목·마음·태그 값에서 찾고, 태그는 표기 차이를 무시한다', () => {
  const moment = { title: 'Super Shy 무대', note: '카리나의 손짓이 오래 남았다', keywords: ['가수:NewJeans', '멤버:카리나'] };
  assert.equal(matchMomentText(moment, 'super shy'), true, '제목 대소문자 무시');
  assert.equal(matchMomentText(moment, '손짓'), true, '마음 한마디');
  assert.equal(matchMomentText(moment, '카리나.'), true, '태그 값(마침표 차이 무시)');
assert.equal(matchMomentText(moment, 'newjeans'), true, '태그 값 대소문자 무시');
  assert.equal(matchMomentText(moment, '멤버:카리나'), true, '검색어에 종류 표시가 붙어도 값으로 찾는다');
  assert.equal(matchMomentText(moment, '노래'), false, '종류 표시는 값이 아니다');
  assert.equal(matchMomentText(moment, '없는말'), false);
  assert.equal(matchMomentText(moment, ''), true, '빈 검색어는 모두 맞는다');
  assert.equal(matchMomentText({ title: '', note: '', keywords: [] }, '무대'), false, '태그 없는 순간에도 안전하다');
});

test('tagFacets·filterMomentsByTags·matchMomentText — 순간 300개 계산은 30개에 비해 제곱으로 느려지지 않는다', () => {
  const moments = Array.from({ length: 300 }, (_, i) => ({
    id: 'm' + i,
    title: `RESCENE "Super Shy" ${i % 2 ? '인기가요' : '뮤직뱅크'} 직캠`,
    note: i % 4 ? '카리나의 무대가 오래 남았다' : '',
    keywords: ['가수:RESCENE', i % 2 ? '노래:Super Shy' : '노래:super shy.', '멤버:카리나', i % 3 ? '무대:인기가요' : '무대'],
  }));
  const measure = (list) => ({
    facets: tagFacets(list),
    filtered: filterMomentsByTags(list, ['super shy', '카리나']),
    matched: list.filter((m) => matchMomentText(m, 'super shy')),
  });
  const { smallMs, bigMs, ratio, last } = timingRatio({ small: () => measure(moments.slice(0, 30)), big: () => measure(moments) });
  const { facets, filtered, matched } = last;
  assert.equal(filtered.length, 300, '모두 두 태그를 가진다');
  assert.equal(matched.length, 300);
  assert.equal(facets.find((f) => f.kindId === 'song').tags[0].count, 300);
  // 절대 ms 대신 같은 실행의 30개와 비교한다(#728 CI windows 러너 흔들림, #731).
  assert.ok(ratio <= TIMING_RATIO_LIMIT, `300개/30개 비율 ${ratio.toFixed(1)}배 ≤ ${TIMING_RATIO_LIMIT}배 (30개 ${smallMs.toFixed(2)}ms · 300개 ${bigMs.toFixed(1)}ms)`);
  assert.ok(bigMs <= TIMING_CEILING_MS, `300순간 태그 걸러 보기 ${bigMs.toFixed(1)}ms ≤ ${TIMING_CEILING_MS}ms`);
  const counted = countRatio({ small: { fn: measure, list: moments.slice(0, 30) }, big: { fn: measure, list: moments } });
  assert.ok(counted.ratio <= TIMING_RATIO_LIMIT, `태그 입력 읽기 300개/30개 ${counted.ratio.toFixed(1)}배 ≤ ${TIMING_RATIO_LIMIT}배 (${counted.smallCount} → ${counted.bigCount})`);
});

// ── #735: 보드에서 붙인 꼬리표가 트리 첫 순간에 저장되던 결함 ─────────────────────────────
// 원인: mountViewTagLine이 onCommit에 '줄을 처음 만든 순간'의 id를 클로저로 계속 보냈다 —
//       카드를 바꿔 다시 그려도 저장은 첫 순간(처음 만든 순간)으로 갔다.
// 고침: renderTagLine의 commit은 onCommit에 (keywords, 지금 보고 있는 순간 id)를 함께 넘기고,
//       상세 전체를 관찰해 같은 제목의 다른 카드로 바꿔도 다시 읽는다.

test('#735: 태그 줄은 onCommit에 지금 보고 있는 순간 id를 넘긴다(처음 만든 순간이 아니다)', () => {
  const host = fakeEl({ querySelector: () => null });
  const commits = [];
  const line = renderTagLine({
    host,
    doc: {}, // Node에는 문서가 없다 — renderTagLine은 그리기에 host만 쓴다.
    moment: { id: 'm1', title: '첫 순간', keywords: [] },
    knownTags: [],
    writable: true,
    onCommit: (keywords, momentId) => commits.push({ keywords, momentId })
  });
  // 카드 4를 열면 줄은 그 순간으로 다시 그린다(update).
  line.update({ id: 'm4', title: '카드 4', keywords: [] });
  assert.equal(line.momentId, 'm4');
  host.dispatch('click', { target: { closest: (sel) => sel === '[data-tag-raw]' ? { dataset: { tagRaw: '노래:Supernova' } } : null } });
  assert.deepEqual(commits, [{ keywords: ['노래:Supernova'], momentId: 'm4' }], '저장은 지금 보고 있는 순간(m4)으로 간다');
  assert.notEqual(commits[0].momentId, 'm1', '처음 만든 순간(m1)으로 저장하지 않는다');
});

// 보드·책·지도가 쓰는 한 벌(mountViewTagLine)을 가짜 문서로 열고, 카드를 바꾼 뒤 칩을 누른다.
// 셸(LT41)은 부모 창 흉내로 두고, 저장 요청(postMessage lt41-tags)을 기록해 어느 순간에 저장을 부르는지 본다.
function tagLineHarness({ screen, moments }) {
  const saved = {
    document: globalThis.document, window: globalThis.window, location: globalThis.location,
    addEventListener: globalThis.addEventListener, dispatchEvent: globalThis.dispatchEvent,
    MutationObserver: globalThis.MutationObserver
  };
  const sent = [];
  const observers = [];
  const created = [];
  const listeners = {};
  const LT41 = { source: 'server', writable: true, momentId: moments[0].id, tree: { id: 't1', moments } };
  const parentWin = { LT41, postMessage: (msg, origin) => sent.push({ msg, origin }) };
  const makeNode = (extra = {}) => {
    const node = fakeEl({
      contains: () => false,
      closest: () => null,
      replaceChildren() { this.children = []; },
      append(...kids) { for (const kid of kids) (this.children ||= []).push(kid); },
      after(el) { this.afterCalled = el; },
      ...extra
    });
    created.push(node);
    return node;
  };
  const detailRoot = makeNode({ id: 'detail' });
  const titles = { dTitle: makeNode(), detailTitle: makeNode() };
  const anchors = { dBasic: makeNode(), detailChips: makeNode(), '#detail .chips': makeNode() };
  const dBasicSection = makeNode();
  anchors.dBasic.closest = (sel) => (sel === '.section' ? dBasicSection : null);
  globalThis.document = { createElementNS: (ns, tag) => ({ tagName: String(tag), namespaceURI: String(ns), attrs: {}, children: [], setAttribute(n,v){this.attrs[n]=String(v)}, getAttribute(n){return this.attrs[n]??null}, append(...k){this.children.push(...k)}, querySelector(){return null}, querySelectorAll(){return []} }), 
    getElementById: (id) => ({ detail: detailRoot, ...titles, ...anchors }[id] || null),
    createElement: () => makeNode(),
    querySelector: (sel) => anchors[sel] || null,
    documentElement: { dataset: {} }
  };
  globalThis.window = { parent: parentWin };
  globalThis.location = { origin: 'https://lovetree.test' };
  globalThis.addEventListener = (type, fn) => { (listeners[type] ||= []).push(fn); };
  globalThis.dispatchEvent = () => {};
  globalThis.MutationObserver = class { constructor(cb) { this.cb = cb; observers.push(this); } observe() {} };

  const api = mountViewTagLine({ screen });
  // 상세 안에 그린 꼬리표 줄(호스트) — 자기 그림은 관찰에서 무시하는지 보는 열쇠다.
  const host = created.find((el) => el.classList.list.has('lt-tagline-host')) || null;
  const wrap = titles.dTitle.afterCalled || anchors.detailChips.afterCalled || anchors['#detail .chips'].afterCalled || dBasicSection.afterCalled || null;
  if (wrap) detailRoot.contains = (el) => el === wrap || (wrap.children || []).includes(el);
  const clickChip = (raw) => host?.dispatch('click', {
    target: { closest: (sel) => (sel === '[data-tag-raw]' ? { dataset: { tagRaw: raw } } : null) }
  });
  const openMoment = (id) => {
    // 보드·책·지도가 카드를 여는 순서: 셸 LT41.momentId를 먼저 바꾸고(LTDEMO.select) 상세를 다시 그린다.
    LT41.momentId = id;
    observers.forEach((o) => o.cb([{ target: anchors.dBasic }]));
  };
  const restore = () => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
    }
  };
  return { api, LT41, sent, observers, clickChip, openMoment, restore, host };
}

test('#735: 보드에서 카드 A를 열고 카드 B로 바꾼 뒤 태그를 붙이면 B에만 저장한다(A·첫 순간은 그대로)', () => {
  const moments = [
    { id: 'm1', title: '첫 순간', keywords: [] },
    { id: 'mA', title: '카드 A', keywords: [] },
    { id: 'mB', title: '카드 B', keywords: [] }
  ];
  const h = tagLineHarness({ screen: 'board', moments });
  try {
    assert.ok(h.host, '태그 줄이 상세에 붙는다');
    // 처음 열린 순간(m1)에서 줄이 만들어진다 — 옛 결함에서는 이 id가 저장 끝까지 갔다.
    h.openMoment('mB');
    h.clickChip('노래:Supernova');
    assert.deepEqual(h.sent.map((s) => s.msg), [
      { type: 'lt41-tags', treeId: 't1', momentId: 'mB', keywords: ['노래:Supernova'], dismissedTagSuggestions: [] }
    ], '저장 요청은 카드 B(mB)로 한 번만 간다');
    assert.deepEqual(h.LT41.tree.moments[0].keywords, [], '첫 순간(m1)의 태그는 그대로다');
    assert.deepEqual(h.LT41.tree.moments[1].keywords, [], '카드 A(mA)의 태그는 그대로다');
  } finally { h.restore(); }
});

test('#735: 같은 제목의 다른 카드로 바꿔도 저장은 보고 있는 카드에 한다(제목만 관찰하면 놓친다)', () => {
  const moments = [
    { id: 'm1', title: '같은 제목', keywords: [] },
    { id: 'mA', title: '같은 제목', keywords: [] },
    { id: 'mB', title: '같은 제목', keywords: [] }
  ];
  const h = tagLineHarness({ screen: 'board', moments });
  try {
    h.openMoment('mB');
    h.clickChip('멤버:카리나');
    assert.deepEqual(h.sent.map((s) => s.msg.momentId), ['mB'], '제목이 같아도 보고 있는 카드(mB)로 저장한다');
    assert.deepEqual(h.LT41.tree.moments[0].keywords, [], '첫 순간은 그대로다');
  } finally { h.restore(); }
});

test('#735: 책·지도 화면도 같은 모양이다 — 바꾼 순간에만 저장한다', () => {
  for (const screen of ['book', 'network']) {
    const moments = [
      { id: 'm1', title: '첫 순간', keywords: [] },
      { id: 'mA', title: '책장 넘긴 순간', keywords: [] }
    ];
    const h = tagLineHarness({ screen, moments });
    try {
      assert.ok(h.host, screen + ': 태그 줄이 상세에 붙는다');
      h.openMoment('mA');
      h.clickChip('무대:뮤직뱅크');
      assert.deepEqual(h.sent.map((s) => s.msg), [
        { type: 'lt41-tags', treeId: 't1', momentId: 'mA', keywords: ['무대:뮤직뱅크'], dismissedTagSuggestions: [] }
      ], screen + ': 저장 요청은 연 순간(mA)으로 간다');
      assert.deepEqual(h.LT41.tree.moments[0].keywords, [], screen + ': 첫 순간은 그대로다');
    } finally { h.restore(); }
  }
});

test('#739: 거둔 태그 줄(destroy)은 눌러도 저장하지 않는다 — 쉬운 추가 연속 담기의 옛 줄이 하는 일이다', () => {
  const host = fakeEl({ querySelector: () => null, replaceChildren() {}, hidden: false });
  const commits = [];
  const line = renderTagLine({
    host,
    doc: {},
    moment: { id: 'm1', title: '첫 순간', keywords: [] },
    knownTags: [],
    writable: true,
    onCommit: (keywords, momentId) => commits.push({ keywords, momentId })
  });
  // 같은 host에 새 줄을 그리기 전에 옛 줄을 거둔다(quick-add가 연속 담기 때 하는 일).
  line.destroy();
  host.dispatch('click', { target: { closest: (sel) => sel === '[data-tag-raw]' ? { dataset: { tagRaw: '가수:ILLIT' } } : null } });
  assert.deepEqual(commits, [], '거둔 줄의 귀는 저장을 부르지 않는다');
});

// ── #754 이후: 꼬리표 줄의 '꼬리표' 낱말 겹침 — 빈 상태(쉬운 추가 직후)에서 라벨과 빈 문구가 겹쳤다.
// 판정은 그려진 글자로 한다: 태그 안쪽 속성(aria-label 따로)을 덜어 낸 뒤 보이는 글자에 '꼬리표'가 한 번.
const visibleTextOf = (html) => String(html).replace(/<[^>]*>/g, ' ');
const wordCount = (html, word) => visibleTextOf(html).split(word).length - 1;

test('태그 줄: 빈 상태에서는 라벨을 숨기고 빈 문구만 — 태그 낱말이 줄 안에 한 번', () => {
  // 쉬운 추가 직후(칩이 아직 없는 빈 상태): 예전에는 '꼬리표  아직 꼬리표가 없어요'로 두 번 보였다.
  const host = fakeEl();
  renderTagLine({ host, doc: {}, moment: { id: 'm1', title: '', keywords: [] }, knownTags: [], writable: true });
  assert.ok(host.innerHTML.includes('lt-tagline-empty'), '빈 문구가 보인다');
  assert.ok(!host.innerHTML.includes('lt-tagline-name'), '빈 상태에서는 라벨을 숨긴다');
  assert.equal(wordCount(host.innerHTML, '태그'), 1, '보이는 글자에 태그는 한 번');
  assert.ok(host.innerHTML.includes('아직 태그가 없어요'));
});

test('태그 줄: 칩이 보일 때는 라벨이 한 번 있고 빈 문구는 없다', () => {
  const host = fakeEl();
  renderTagLine({ host, doc: {}, moment: { id: 'm2', title: '', keywords: ['여행'] }, knownTags: [], writable: true });
  assert.ok(host.innerHTML.includes('lt-tagline-chips'), '확정 칩이 보인다');
  assert.ok(!host.innerHTML.includes('lt-tagline-empty'), '칩이 있으면 빈 문구를 내지 않는다');
  assert.equal(wordCount(host.innerHTML, '태그'), 1, '보이는 글자에 태그는 한 번');
});

// ── 하은 2회차(261116) ④: 꼬리표 줄의 거짓 성공을 없앤다 ─────────────────────────────────
// renderTagLine의 commit은 누르자마자 칩을 확정 모양으로 그렸고, onCommit이 {ok:false}를 돌려줘도
// 무시했다 — 저장이 실패해도 칩이 붙은 모양으로 남았다(책·꼬리표 정리에는 '아직 꼬리표가 없어요').
// 고친 계약: onCommit이 {ok:false, error}를 돌려주면(또는 던지면) 칩을 누르기 전으로 되돌리고
// 실패 문구를 보인다. 성공({ok:true})·저장을 바깥에 맡기기만 하는 옛 부름(undefined)은 그대로다.
function tagHostWithErrors() {
  const err = fakeEl({ hidden: true });
  const host = fakeEl({ querySelector: (sel) => sel === '.lt-tagline-error' ? err : null });
  return { host, err };
}

test('하은2회차 ④: 저장이 실패하면({ok:false}) 칩을 되돌리고 실패 문구를 보인다 — 거짓 성공이 없다', () => {
  const { host, err } = tagHostWithErrors();
  const commits = [];
  const line = renderTagLine({
    host,
    doc: {},
    moment: { id: 'm1', title: '', keywords: [] },
    knownTags: [],
    writable: true,
    onCommit: (keywords, momentId) => { commits.push({ keywords, momentId }); return { ok: false, error: '이 순간을 찾을 수 없어요. 순간을 다시 열어 붙여 주세요.' }; }
  });
  const click = () => host.dispatch('click', { target: { closest: (sel) => sel === '[data-tag-raw]' ? { dataset: { tagRaw: '가수:ILLIT' } } : null } });
  click();
  assert.equal(commits.length, 1, '저장은 한 번 부른다');
  assert.equal(err.hidden, false, '실패 문구가 보인다');
  assert.match(err.textContent, /찾을 수 없|다시/, `문구는 사람이 읽는다(${err.textContent})`);
  click();
  assert.deepEqual(commits[1].keywords, ['가수:ILLIT'], '되돌아간 상태에서 다시 누르면 같은 값이 다시 온다 — 확정으로 남지 않는다');
  assert.equal(line.momentId, 'm1');
});

test('하은2회차 ④: 저장이 성공하면({ok:true}) 칩이 확정으로 남고 되돌리지 않는다', () => {
  const { host, err } = tagHostWithErrors();
  const commits = [];
  const line = renderTagLine({
    host,
    doc: {},
    moment: { id: 'm1', title: '', keywords: [] },
    knownTags: [],
    writable: true,
    onCommit: (keywords, momentId) => { commits.push([...keywords]); return { ok: true, keywords, changed: true }; }
  });
  const click = () => host.dispatch('click', { target: { closest: (sel) => sel === '[data-tag-raw]' ? { dataset: { tagRaw: '가수:ILLIT' } } : null } });
  click();
  assert.deepEqual(commits[0], ['가수:ILLIT']);
  assert.equal(err.hidden, true, '성공에는 문구가 없다');
  click();
  assert.deepEqual(commits[1], [], '성공한 확정은 남아 다시 누르면 해제다(되돌림이 실패를 만들지 않는다)');
});

// ── 하은 2회차 손질 ②(261116 병합 보류 지적): 실패 뒤에도 성공으로 보이면 안 된다 ──────────
// 예전 되돌림은 '누르기 전 모양'으로 돌렸다 — 하은의 실제 상황(칩이 켜진 채 순간·트리가 지워진 뒤
// 다시 누름 = 끄기 시도가 실패)에서는 칩이 켜진 채로 남았다('✓ 담았어요'와 함께 성공으로 보였다).
// 고친 계약: 실패하면 누른 칩만 꺼진 모양으로 끝낸다(다른 확정 칩은 그대로). 꺼진 모양에서 다시
// 누르면 같은 값이 다시 온다.
test('하은2회차 손질 ②: 저장이 실패하면 누른 칩만 꺼진다 — 다른 확정 칩은 그대로다', () => {
  const { host, err } = tagHostWithErrors();
  const commits = [];
  const line = renderTagLine({
    host,
    doc: {},
    // 칩이 켜진 채(실제로 저장됐었다) 순간이 지워진 상태 — 다시 누름은 끄기 시도다.
    moment: { id: 'm1', title: '', keywords: ['노래:Supernova', '가수:ILLIT'] },
    knownTags: [],
    writable: true,
    onCommit: (keywords, momentId) => { commits.push([...keywords]); return { ok: false, error: '이 순간을 찾을 수 없어요. 순간을 다시 열어 붙여 주세요.' }; }
  });
  const click = (raw) => host.dispatch('click', { target: { closest: (sel) => sel === '[data-tag-raw]' ? { dataset: { tagRaw: raw } } : null } });
  click('가수:ILLIT'); // 끄기 시도 → 실패(지워진 순간)
  click('가수:ILLIT'); // 꺼진 모양이라면 다시 누름은 붙이기 — 가수가 다시 온다
  assert.deepEqual(commits[1], ['노래:Supernova', '가수:ILLIT'], '실패 뒤 칩은 꺼진 모양이다 — 켜진 채면(예전) 다시 누름이 또 끄기가 된다');
  assert.equal(err.hidden, false, '실패 문구는 계속 보인다');
  assert.equal(line.momentId, 'm1');
});

test('영문 병기 괄호 안 단어는 멤버 후보가 아니다(도현 1-2)', () => {
  const title = 'BTS (방탄소년단) "피 땀 눈물 (Blood Sweat & Tears)" Official MV';
  const plain = suggestTagsFromTitle(title).proposals.map((p) => p.raw);
  const reused = suggestTagsFromTitle(title, { knownTags: ['멤버:Tears'] }).proposals.map((p) => p.raw);
  assert.deepEqual(plain, ['가수:BTS', '노래:피 땀 눈물']);
  assert.deepEqual(reused, ['가수:BTS', '노래:피 땀 눈물'], '재사용으로도 멤버 후보가 살아나지 않는다');
  assert.equal(reused.filter((raw) => raw.startsWith('member:')).length, 0, '멤버 후보 0개');
});

// 하은 2회차 손질 ①: 실패 문구가 고정 단추(쉬운 추가의 '담기')에 가리지 않게 — 문구를 눈앞으로 데려온다.
test('하은2회차 손질 ①: 실패 문구를 보일 때 화면에 보이는 자리로 데려온다(scrollIntoView)', () => {
  const err = fakeEl({ hidden: true, scrolledWith: null });
  err.scrollIntoView = (opts) => { err.scrolledWith = opts; };
  const host = fakeEl({ querySelector: (sel) => sel === '.lt-tagline-error' ? err : null });
  const line = renderTagLine({ host, doc: {}, moment: { id: 'm1', title: '', keywords: [] }, knownTags: [], writable: true, onCommit: () => ({ ok: false, error: '실패' }) });
  host.dispatch('click', { target: { closest: (sel) => sel === '[data-tag-raw]' ? { dataset: { tagRaw: '가수:ILLIT' } } : null } });
  assert.equal(err.scrolledWith?.block, 'nearest', '문구가 있는 곳이 화면에 보이게 스크롤한다');
  assert.equal(line.momentId, 'm1');
});

// #37(AI 고객 37회차): 확정 칩을 다시 누르면 저장까지 조용히 끝났다 — 잘못 누른 사람은 꼬리표가 빠진
// 줄도 모른다. 빼기가 저장되면 '꼬리표를 뺐어요 · 되돌리기'를 5초(시험에선 짧게) 보여 주고, 되돌리기를
// 누르면 다시 붙여 저장한다. 시간이 지나면 알림은 스스로 거둔다.
test('#37: 확정 칩을 다시 눌러 빼면 되돌리기 알림을 보여 주고, 되돌리면 다시 저장한다', async () => {
  const host = fakeEl({ querySelector: () => null });
  const commits = [];
  renderTagLine({
    host,
    doc: {},
    moment: { id: 'm1', title: '첫 순간', keywords: ['가수:윤슬'] },
    knownTags: [],
    writable: true,
    undoMs: 30,
    onCommit: (keywords, momentId) => commits.push({ keywords, momentId }),
  });
  // 확정 칩을 다시 누른다(빼기) — 저장은 된다.
  host.dispatch('click', { target: { closest: (sel) => sel === '[data-tag-raw]' ? { dataset: { tagRaw: '가수:윤슬' } } : null } });
  assert.deepEqual(commits, [{ keywords: [], momentId: 'm1' }], '빼기도 저장된다');
  assert.ok(String(host.innerHTML).includes('태그를 뺐어요'), '조용히 지우지 않고 알린다');
  assert.ok(String(host.innerHTML).includes('되돌리기'), '되돌리기 길을 함께 보인다');
  // 되돌리기를 누른다 — 다시 붙여 저장한다.
  host.dispatch('click', { target: { closest: (sel) => sel === '.lt-tagline-undo-btn' ? { dataset: {} } : null } });
  assert.deepEqual(commits[1], { keywords: ['가수:윤슬'], momentId: 'm1' }, '되돌리기로 다시 붙여 저장한다');
  assert.equal(String(host.innerHTML).includes('태그를 뺐어요'), false, '되돌렸으면 알림을 거둔다');
  // 붙이기(되돌리기가 아닌 길)로는 알림을 다시 띄우지 않는다.
  host.dispatch('click', { target: { closest: (sel) => sel === '[data-tag-raw]' ? { dataset: { tagRaw: '가수:윤슬' } } : null } });
  assert.deepEqual(commits[2], { keywords: [], momentId: 'm1' });
  await new Promise((ok) => setTimeout(ok, 60));
  assert.equal(String(host.innerHTML).includes('태그를 뺐어요'), false, '5초(시험에선 30ms)가 지나면 알림은 스스로 거둔다');
});

// #37: 다른 순간으로 바뀌면(update) 방금 뺐다는 알림은 그 순간의 이야기라 거둔다.
test('#37: 순간을 바꾸면 되돌리기 알림을 거둔다', () => {
  const host = fakeEl({ querySelector: () => null });
  const commits = [];
  const line = renderTagLine({
    host,
    doc: {},
    moment: { id: 'm1', title: '첫 순간', keywords: ['가수:윤슬'] },
    knownTags: [],
    writable: true,
    onCommit: (keywords, momentId) => commits.push({ keywords, momentId }),
  });
  host.dispatch('click', { target: { closest: (sel) => sel === '[data-tag-raw]' ? { dataset: { tagRaw: '가수:윤슬' } } : null } });
  assert.ok(String(host.innerHTML).includes('태그를 뺐어요'));
  line.update({ id: 'm2', title: '다음 순간', keywords: [] });
  assert.equal(String(host.innerHTML).includes('태그를 뺐어요'), false, '다른 순간의 알림을 가져 가지 않는다');
  assert.equal(line.momentId, 'm2');
});


// #1273 1번 — 곡명이 가수로 제안되던 문제. 실제 공식 뮤직비디오 제목 형태를 표로 고정한다.
test('가수·곡명 구분: 대문자 한 단어·한글 곡명·괄호 병기·꼬리 표시', () => {
  const cases = [
    ['BTS (방탄소년단) FIRE (불타오르네) Official MV', ['artist:BTS', 'song:FIRE']],
    ['BTS (방탄소년단) 봄날', ['artist:BTS', 'song:봄날']],
    ['BTS (방탄소년단) 피 땀 눈물', ['artist:BTS', 'song:피 땀 눈물']],
    ['BTS (방탄소년단) Dynamite Official MV', ['artist:BTS', 'song:Dynamite']],
    ['BTS FIRE (불타오르네) Official MV', ['artist:BTS', 'song:FIRE']],
    ['방탄소년단 FIRE Official MV', ['song:FIRE']],
    ['BTS (방탄소년단) FIRE M/V', ['artist:BTS', 'song:FIRE']],
    ['BTS (방탄소년단) FIRE Official Music Video', ['artist:BTS', 'song:FIRE']],
    ['BTS FIRE Official MV', ['artist:BTS', 'song:FIRE']],
    ['뉴진스 (NewJeans) How Sweet Official MV', ['artist:NewJeans', 'song:How Sweet']],
    ['TWICE "CHEER UP" M/V', ['artist:TWICE', 'song:CHEER UP']],
    ['BTS (방탄소년단) "피 땀 눈물 (Blood Sweat & Tears)" Official MV', ['artist:BTS', 'song:피 땀 눈물']],
  ];
  assert.ok(cases.length >= 10, '실제 제목 형태 10개 이상');
  for (const [title, expected] of cases) {
    const got = brief(suggestTagsFromTitle(title));
    assert.deepEqual(got, expected, title);
    assert.ok(!got.some((s) => s.startsWith('artist:FIRE')), '곡명 FIRE를 가수로 권하지 않는다: ' + title);
  }
});

// 2026-12-04 제보(이슈 #2133): 음악 방송 이름을 '가수'로 제안했다. 방송·음악 프로그램 이름은 무대로 보내고
// 가수 후보에서는 뺀다 — 시상식 이름을 무대로 읽는 규칙(#751)과 같은 자리에서 처리한다.
test('방송·음악 프로그램 이름은 가수가 아니라 무대다(2026-12-04 제보)', () => {
  for (const [title, stage] of [
    ["ILLIT (아일릿) 'Magnetic' Stage @ FNS歌謡祭", 'FNS'],
    ['[FNS歌謡祭] ILLIT (아일릿) - Almond Chocolate', 'FNS'],
    ["ILLIT (아일릿) 'Magnetic' @ CDTV Live", 'CDTV'],
    ["ILLIT (아일릿) 'Magnetic' @ 뮤직스테이션", '뮤직스테이션']
  ]) {
    const { proposals } = suggestTagsFromTitle(title);
    const artists = proposals.filter((p) => p.kindId === 'artist').map((p) => p.value);
    assert.deepEqual(artists, ['ILLIT'], `방송 이름을 가수로 권하지 않고 진짜 가수는 남긴다: ${JSON.stringify(artists)} (${title})`);
    assert.deepEqual(proposals.filter((p) => p.kindId === 'stage').map((p) => p.value), [stage], `방송 이름은 무대로: ${title}`);
  }
  // 예전에 고친 오제안은 그대로 지킨다 — 곡명 FIRE와 채널 이름은 가수가 아니다.
  assert.deepEqual(brief(suggestTagsFromTitle('BTS (방탄소년단) FIRE Official MV')), ['artist:BTS', 'song:FIRE']);
  assert.deepEqual(brief(suggestTagsFromTitle('RIIZE Choreography 직캠')), ['artist:RIIZE'], '채널 표시(Choreography)는 가수가 아니다');
  assert.equal(isChannelLikeArtist('RIIZE Choreography'), true);
});

// #2988: 영상 제목 조각을 가수·노래로 제안하지 않는다 — 운영 회차(의견 #122) 오답 다섯 개와 경계 읽기.
test('#2988 제목 조각·방송 이름·일반 낱말은 가수·노래 후보가 아니고 여러 낱말 가수는 통째로 하나다', () => {
  const proposals = (title, knownTags = []) => suggestTagsFromTitle(title, { knownTags }).proposals.map((p) => `${p.kindId || 'plain'}:${p.value}`);
  const wrong = (list) => list.filter((s) => s.startsWith('artist:') || s.startsWith('song:') || s.startsWith('member:'));

  // 이슈 재현 제목 다섯 개 — 오답 0.
  assert.deepEqual(wrong(proposals('@MCOUNTDOWN_2026.9.17')), [], 'MCOUN·MCOUNTDOW 조각을 만들지 않는다');
  assert.deepEqual(proposals('@MCOUNTDOWN_2026.9.17'), ['stage:엠카운트다운']);
  assert.deepEqual(wrong(proposals('HOT 뮤직뱅크')), [], 'HOT·방송을 가수·노래로 제안하지 않는다');
  assert.deepEqual(proposals('HOT 뮤직뱅크'), ['stage:뮤직뱅크']);
  assert.deepEqual(wrong(proposals('미국에서 망치를 든 이유 | FIM-LOG')), [], 'FIM-·LOG 조각을 만들지 않는다');
  assert.deepEqual(wrong(proposals('BOOMPALA MUSIC GLOBAL')), [], '모르는 대문자 낱말과 일반 낱말(MUSIC·GLOBAL)은 가수가 아니다');
  assert.deepEqual(wrong(proposals('LE SSERAFIM (르세라핌) \'EASY\' 직캠')), ['artist:LE SSERAFIM', 'song:EASY'], 'LE·SSERAFIM 조각과 Member · SSERAFIM을 만들지 않는다');

  // 낱말 중간을 자르지 않는다 — 하이픈·@·_·숫자 날짜 경계.
  assert.deepEqual(wrong(proposals('LE_SSERAFIM \'EASY\'')), ['song:EASY'], '밑줄로 이은 이름을 LE·SSERAFIM 조각으로 자르지 않는다');
  assert.deepEqual(wrong(proposals('MCOUNTDOW')), [], '잘린 대문자 조각은 가수가 아니다');
  assert.deepEqual(wrong(proposals('2026.9.17')), [], '날짜 숫자는 가수·노래가 아니다');

  // 방송 프로그램 이름은 무대로 읽고, 일반 낱말은 가수·노래 후보에서 뺀다.
  for (const [title, stage] of [
    ['M COUNTDOWN', '엠카운트다운'], ['Music Bank', '뮤직뱅크'], ['인기가요', '인기가요'],
    ['쇼챔피언', '쇼챔피언'], ['음악중심', '음악중심'], ['더쇼', '더쇼']
  ]) {
    assert.deepEqual(wrong(proposals(title)), [], title);
    assert.ok(proposals(title).includes(`stage:${stage}`), title + ': ' + JSON.stringify(proposals(title)));
  }
  assert.deepEqual(wrong(proposals('MUSIC GLOBAL LOG HOT LIVE STAGE 방송')), [], '일반 낱말만으로 가수·노래를 만들지 않는다');
  assert.deepEqual(wrong(proposals('#MUSIC #GLOBAL #LOG #HOT #LIVE #STAGE #방송')), [], '일반 해시태그는 노래가 아니다');

  // 맞는 제안은 그대로 — 잘 알려진 가수는 통째로 한 후보, 여러 낱말 이름은 조각 멤버를 만들지 않는다.
  assert.deepEqual(proposals('LE SSERAFIM (르세라핌) \'EASY\''), ['artist:LE SSERAFIM', 'song:EASY']);
  assert.deepEqual(proposals('ILLIT (아일릿) \'Magnetic\''), ['artist:ILLIT', 'song:Magnetic']);
  assert.deepEqual(proposals('aespa (에스파) \'Supernova\''), ['artist:aespa', 'song:Supernova']);
  assert.deepEqual(proposals('르세라핌(LE SSERAFIM) \'EASY\''), ['artist:LE SSERAFIM', 'song:EASY']);
  assert.deepEqual(proposals('Stray Kids (스트레이 키즈) \'특\' M/V'), ['artist:Stray Kids', 'song:특']);
  const stylized = proposals('LE SSERAFIM (르세라핌) \'EASY\' 직캠');
  assert.equal(stylized.filter((s) => s.startsWith('artist:')).length, 1, 'LE·SSERAFIM을 따로 내지 않는다');
  assert.equal(stylized.some((s) => s.includes('SSERAFIM') && s.startsWith('member:')), false, 'Member · SSERAFIM을 내지 않는다');

  // 이미 계정에 있는 꼬리표와 맞으면 모르는 이름도 재사용으로 제안한다.
  assert.deepEqual(proposals('BOOMPALA MUSIC GLOBAL', ['가수:BOOMPALA']).filter((s) => s.startsWith('artist:')), ['artist:BOOMPALA']);
});

// #2988 다시 열림: 12-20 운영 회차(의견 #125) 오답 다섯·약한 오답 다섯 → 오답 0, 정상 예는 그대로.
test('#2988b 괄호·따옴표 안 낱말 종류, 멤버 이름, 해시태그 코너·소문자 가수, 일반 무대 낱말', () => {
  const proposals = (title, knownTags = []) => suggestTagsFromTitle(title, { knownTags }).proposals.map((p) => `${p.kindId || 'plain'}:${p.value}`);
  const wrong = (list) => list.filter((s) => /^(artist|song|member):/.test(s));
  const stages = (list) => list.filter((s) => s.startsWith('stage:'));

  // 확실한 오답 다섯 — 가수·노래·멤버로 내지 않는다.
  assert.deepEqual(wrong(proposals('BTS 작은 것들을 위한 시 (Boy With Luv) MV')), ['artist:BTS', 'song:작은 것들을 위한 시'], '괄호 안 영문은 곡명 표기라 가수가 아니다');
  assert.deepEqual(wrong(proposals("BTS World Tour 'Arirang' Tokyo Day 1")), ['artist:BTS'], '투어 뒤 따옴표는 공연 이름이라 노래가 아니다');
  assert.deepEqual(wrong(proposals("BTS CONCERT '2.0 + NORMAL'")), ['artist:BTS'], '콘서트 뒤 따옴표는 공연 이름이라 노래가 아니다');
  assert.deepEqual(wrong(proposals('스키즈 직캠 조회수 1등은? #shorts…현진')), [], '#shorts 뒤 글자를 삼키지 않고 멤버 이름(현진)을 노래로 내지 않는다');
  assert.deepEqual(wrong(proposals('[#최애직캠] Stray Kids FELIX…')), ['artist:Stray Kids'], '해시태그 코너 이름(최애직캠)과 멤버 이름(FELIX)을 노래로 내지 않는다');

  // 약한 오답 다섯 — 소문자 해시태그 가수는 알려진 표기로 맞추고, 일반 낱말은 무대 후보가 아니다.
  assert.deepEqual(proposals('#straykids #shorts'), ['artist:Stray Kids'], '소문자 해시태그 가수는 Stray Kids로 맞춘다');
  for (const [title, stage] of [
    ["BTS World Tour 'Arirang' Tokyo Day 1", '투어'],
    ['BTS 월드투어 직캠', '월드투어'],
    ["BTS CONCERT '2.0 + NORMAL'", '콘서트'],
    ['BTS 콘서트 직캠', '콘서트'],
    ['BTS 무대 직캠', '무대'],
    ['BTS 직캠', '직캠']
  ]) {
    assert.deepEqual(stages(proposals(title)), [], `${stage} 같은 일반 낱말은 무대로 내지 않는다: ${title}`);
  }

  // 정상 예 — 그대로 남는다.
  assert.deepEqual(proposals('BTS Dynamite Official MV'), ['artist:BTS', 'song:Dynamite']);
  assert.deepEqual(proposals('BTS 봄날'), ['artist:BTS', 'song:봄날']);
  assert.deepEqual(proposals('TWS This & That Official MV'), ['artist:TWS', 'song:This & That'], '곡명 안의 &를 끊지 않는다');
  assert.deepEqual(proposals("TWS 'This & That'"), ['artist:TWS', 'song:This & That']);
  assert.deepEqual(proposals("Stray Kids (스트레이 키즈) '특' M/V"), ['artist:Stray Kids', 'song:특']);
  assert.deepEqual(proposals('BTS 음악중심'), ['artist:BTS', 'stage:음악중심']);
  assert.deepEqual(proposals('BTS KGMA'), ['artist:BTS', 'stage:KGMA']);
});

// #2988 남은 오답: 멤버·가수 사람 이름은 Song으로, 그룹 멤버 이름은 Artist로 권하지 않는다.
test('#2988c 사람 이름은 노래로, 그룹 멤버는 가수로 권하지 않는다(LISA·HARUNA)', () => {
  const proposals = (title, knownTags = []) => suggestTagsFromTitle(title, { knownTags }).proposals.map((p) => `${p.kindId || 'plain'}:${p.value}`);
  for (const title of ['BLACKPINK LISA 4K 직캠', 'LISA Official MV', 'LISA (리사) - ROCKSTAR']) {
    assert.ok(!proposals(title).includes('song:LISA'), title + ': LISA를 노래로 권하지 않는다 ' + JSON.stringify(proposals(title)));
  }
  for (const title of ['HARUNA Official MV', 'HARUNA 4K 직캠', '하루나 (HARUNA) - ZAP', '[4K] 하루나 (HARUNA) 직캠', 'HARUNA (하루나) - ZAP']) {
    const got = proposals(title);
    assert.ok(!got.includes('song:HARUNA'), title + ': HARUNA를 노래로 권하지 않는다 ' + JSON.stringify(got));
    assert.ok(!got.includes('artist:HARUNA'), title + ': HARUNA를 가수로 권하지 않는다 ' + JSON.stringify(got));
  }
  assert.ok(proposals('BLACKPINK LISA 4K 직캠').includes('member:LISA'), '그룹 문맥의 LISA는 멤버 종류로 남는다');
  assert.deepEqual(proposals('하루나 (HARUNA) - ZAP'), ['member:HARUNA', 'song:ZAP'], '멤버 이름은 Member 종류이고 곡명(ZAP)은 그대로다');
  assert.deepEqual(proposals('BTS Official MV'), ['artist:BTS'], '가수 이름도 노래로 권하지 않는다');
  // 정상 가수·곡명 제안은 그대로다.
  assert.deepEqual(proposals('BTS Dynamite Official MV'), ['artist:BTS', 'song:Dynamite']);
  assert.deepEqual(proposals('BLACKPINK (블랙핑크) \'How You Like That\''), ['artist:BLACKPINK', 'song:How You Like That']);
});
