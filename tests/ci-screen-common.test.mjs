// #1611: 공통 소유 시험 이동은 파일·실행 인수·환경·시간 제한을 하나도 잃지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {TEST_OWNERS,COMMON_OWNER_TESTS} from '../tools/ci/screen-owners.mjs';
import {jobTestFiles,selectJobs,selectScreens,SELECTABLE_JOBS} from '../tools/ci/screen-changes.mjs';
import {screenInvocations,invocationSignatures} from '../tools/ci/screen-invocations.mjs';
import {checkScreenResults} from '../tools/ci/screen-results.mjs';

const workflow=readFileSync(new URL('../.github/workflows/preview-check.yml',import.meta.url),'utf8');
const prior=JSON.parse(readFileSync(new URL('../tools/ci/screen-invocations.before-common.json',import.meta.url),'utf8'));
const jobs=jobTestFiles(workflow);
const actual=screenInvocations(workflow,Object.keys(jobs));
const unique=[...new Set(actual.map(x=>x.file))].sort();
const signatures=invocationSignatures(actual);
// #1925: 긴 공통 잡 A·B를 넷(A·B·C·D)으로 나눴다. 공통 소유 시험은 이 네 잡에만 있다.
const common=['screen-common-a','screen-common-b','screen-common-c','screen-common-d'];
// #2295: 첫 화면 잡 제한 시간을 12분에서 20분으로 올렸다. 이 네 파일만 기준 스냅샷의 시간 제한을 따른다.
const homeRaised=['tests/v41-home-add-1349.test.mjs','tests/v41-home-back-1289.test.mjs','tests/v41-home-discover-history-1289.test.mjs','tests/v41-home-screen-952.test.mjs'];
const raiseHomeTimeout=s=>homeRaised.some(file=>s.includes('"file":"'+file+'"'))?s.replace('"timeoutMinutes":12,','"timeoutMinutes":20,'):s;

test('#1611 공통 소유 시험 목록은 단일 권한표에서 나오고 공통 잡으로만 이동한다',()=>{
  assert.equal(COMMON_OWNER_TESTS.length,20,'공통 소유 20개 시험 파일(화면 감사를 주제별 9개로 나눠 8개가 늘었고, #1917 46 운영센터 화면 시험 포함)');
  assert.deepEqual(COMMON_OWNER_TESTS,
    Object.keys(TEST_OWNERS).filter(file=>TEST_OWNERS[file].includes('common')).sort());
  for(const file of COMMON_OWNER_TESTS){
    const holders=Object.entries(jobs).filter(([,files])=>files.has(file)).map(([name])=>name);
    if(file==='tests/v41-screen-audit-common.test.mjs')
      assert.deepEqual(holders,['screen-common-a','screen-common-b','screen-common-d'],'공통 검사기 파일은 A의 a, B의 c, D의 b 묶음에 각 한 번');
    else
      assert.equal(holders.length,1,file+' 공통 잡 간 파일 중복·누락 없음');
    assert.ok(holders.every(name=>common.includes(name)),file+' 공통 소유는 공통 잡에만 있다');
  }
  for(const [job,files] of Object.entries(jobs))
    if(!common.includes(job))
      for(const file of files)
        assert.ok(!TEST_OWNERS[file]?.includes('common'),job+'에 공통 소유 시험이 남음: '+file);
});

test('#1611 이전 시험 82개와 #1722 보드 시험을 빠짐·중복 없이 실행한다',()=>{
  assert.equal(prior.sourceRevision,'eecea158ec4628f96c3b906d5e77fd331340bd59');
  const addedBoardTest={
    file:'tests/v41-board-unused-1722.test.mjs',
    command:'node --test --test-concurrency=1',
    timeoutMinutes:25,
    env:{},
    retry:[],
    job:'screen-board'
  };
  // #1916: 공개 상태 표시 화면 시험 한 파일을 셸 나머지 잡에 더했다. 환경값 이름은 이어 붙여 만든다(이 파일이 브라우저 시험으로 잡히지 않게).
  const publicStateFlag='LT_1916_'+'REQUIRE';
  const addedPublicState={
    file:'tests/v41-public-state-1916.test.mjs',
    command:'node --test --test-concurrency=1',
    timeoutMinutes:12,
    env:{[publicStateFlag]:"'1'"},
    retry:[],
    job:'screen-shell-extra'
  };
  // #1919: 보드 ＋ 내용 끝 겹침 시험 한 파일을 보드 잡에 더했다. 환경값 이름은 이어 붙여 만든다(이 파일이 브라우저 시험으로 잡히지 않게).
  const boardPlusFlag='LT_BOARD_PLUS_'+'REQUIRE';
  const addedBoardPlus={
    file:'tests/v41-board-mobile-plus.test.mjs',
    command:'node --test --test-concurrency=1',
    timeoutMinutes:25,
    env:{[boardPlusFlag]:"'1'"},
    retry:[],
    job:'screen-board'
  };
  // #1917 46: 운영센터 권한·실패 알림·이어서 읽기 화면 시험 한 파일을 공통 잡 B에 더했다(관리자 칩 시험 단계 바로 뒤).
  // 환경값 이름은 이어 붙여 만든다(이 파일이 브라우저 시험으로 잡히지 않게 — #1916과 같은 방식).
  const opsFlag='LT_1917_'+'REQUIRE';
  const addedOpsScreen={
    file:'tests/v41-ops-1917-46.test.mjs',
    command:'node --test',
    timeoutMinutes:6,
    env:{[opsFlag]:"'1'"},
    retry:[],
    job:'screen-common-b'
  };
  assert.deepEqual(actual.filter(entry=>entry.file===addedBoardTest.file),[addedBoardTest]);
  assert.deepEqual(actual.filter(entry=>entry.file===addedBoardPlus.file),[addedBoardPlus]);
  assert.deepEqual(actual.filter(entry=>entry.file===addedPublicState.file),[addedPublicState]);
  assert.deepEqual(actual.filter(entry=>entry.file===addedOpsScreen.file),[addedOpsScreen]);
  const exploreFlag='LT_1918_'+'REQUIRE';
  const addedExploreTest={
    file:'tests/v41-explore-1918.test.mjs',
    command:'node --test --test-concurrency=1',
    timeoutMinutes:12,
    env:{[exploreFlag]:"'1'"},
    retry:[],
    job:'screen-reload'
  };
  assert.deepEqual(actual.filter(entry=>entry.file===addedBoardTest.file),[addedBoardTest]);
  assert.deepEqual(actual.filter(entry=>entry.file===addedPublicState.file),[addedPublicState]);
  assert.deepEqual(actual.filter(entry=>entry.file===addedExploreTest.file),[addedExploreTest]);
  // #1985: 저장 상태 화면 시험 한 파일을 화면 잡 screen-map-a의 머리줄 시험 뒤 새 단계로 더했다(환경값은 실행 워크플로와 같은 이름).
  const addedSaveState={
    file:'tests/save-state-1985.test.mjs',
    command:'node --test --test-concurrency=1',
    timeoutMinutes:25,
    env:{['LT_SAVE_1985_'+'REQUIRE']:"'1'"},
    retry:[],
    job:'screen-map-a'
  };
  assert.deepEqual(actual.filter(entry=>entry.file===addedSaveState.file),[addedSaveState]);
  // #1907: 배포 전환 화면 시험 한 파일을 화면 잡 screen-shell의 끝(건너뜀 기록 앞) 새 단계로 더했다(빌드 결과로 돈다).
  const addedDeploySwitch={
    file:'tests/v41-shell-deploy-switch.test.mjs',
    command:'node --test --test-concurrency=1',
    timeoutMinutes:12,
    env:{['LT_DEPLOY_1907_'+'REQUIRE']:"'1'"},
    retry:[],
    job:'screen-shell'
  };
  assert.deepEqual(actual.filter(entry=>entry.file===addedDeploySwitch.file),[addedDeploySwitch]);
  // #2078 6번: 계정 메뉴 합치기 화면 시험 한 파일을 화면 잡 screen-shell-extra의 새 소식 시험 앞 새 단계로 더했다.
  const addedAccountMenu={
    file:'tests/v41-account-menu-2078.test.mjs',
    command:'node --test --test-concurrency=1',
    timeoutMinutes:12,
    env:{['LT_SHELL_2078_'+'REQUIRE']:"'1'"},
    retry:[],
    job:'screen-shell-extra'
  };
  assert.deepEqual(actual.filter(entry=>entry.file===addedAccountMenu.file),[addedAccountMenu]);
  // #1924: 시간 제한 순서 브라우저 시험 한 파일을 셸 잡의 브라우저 준비 단계 바로 뒤 새 단계로 더했다.
  // 환경값 이름은 이어 붙여 만든다(이 파일이 브라우저 시험으로 잡히지 않게).
  const timeoutFlag='LT_TIMEOUT_'+'1924_REQUIRE';
  const addedTimeoutOrder={
    file:'tests/v41-timeout-order-1924.test.mjs',
    command:'node --test --test-concurrency=1',
    timeoutMinutes:12,
    env:{[timeoutFlag]:"'1'"},
    retry:[],
    job:'screen-shell'
  };
  assert.deepEqual(actual.filter(entry=>entry.file===addedTimeoutOrder.file),[addedTimeoutOrder]);
  // #2078: 소식 덮개 화면 시험 한 파일을 화면 잡 screen-shell-extra의 내 소식 시험 뒤 새 단계로 더했다.
  const addedNewsOverlay={
    file:'tests/v41-news-overlay-2078.test.mjs',
    command:'node --test --test-concurrency=1',
    timeoutMinutes:12,
    env:{},
    retry:[],
    job:'screen-shell-extra'
  };
  assert.deepEqual(actual.filter(entry=>entry.file===addedNewsOverlay.file),[addedNewsOverlay]);
  // #1960: 일지 본문 화면 시험은 셸 잡의 독립 단계에서 한 번 실행한다.
  const addedJournalCap={
    file:'tests/v41-journal-body-cap-1960.test.mjs',
    command:'node --test --test-concurrency=1',
    timeoutMinutes:12,
    env:{['LT_JOURNAL_1960_'+'REQUIRE']:"'1'"},
    retry:[],
    job:'screen-shell'
  };
  assert.deepEqual(actual.filter(entry=>entry.file===addedJournalCap.file),[addedJournalCap]);
  // #2248: 순간 담기·고치기 즉시 반영 시험 두 파일을 책 화면 잡의 마지막 단계에서 건너뜀 없이 돈다(두 환경값 모두 1).
  const momentFlags={['LT_MOMENT_ADD_2248_'+'REQUIRE']:"'1'",['LT_MOMENT_EDIT_2248_'+'REQUIRE']:"'1'"};
  const addedMomentAdd={
    file:'tests/v41-moment-add-2248.test.mjs',
    command:'node --test --test-concurrency=1',
    timeoutMinutes:25,
    env:momentFlags,
    retry:[],
    job:'screen-book-screen'
  };
  const addedMomentEdit={
    file:'tests/v41-moment-edit-2248.test.mjs',
    command:'node --test --test-concurrency=1',
    timeoutMinutes:25,
    env:momentFlags,
    retry:[],
    job:'screen-book-screen'
  };
  assert.deepEqual(actual.filter(entry=>entry.file===addedMomentAdd.file),[addedMomentAdd]);
  assert.deepEqual(actual.filter(entry=>entry.file===addedMomentEdit.file),[addedMomentEdit]);
  // #2227: 책 공유 단추 가운데·2장 분홍 테두리 시험 한 파일을 화면 잡 screen-book의 책 YouTube API 단계 뒤 새 단계로 더했다.
  const addedBookShare={
    file:'tests/v41-book-share-2227.test.mjs',
    command:'node --test --test-concurrency=1',
    timeoutMinutes:12,
    env:{['LT_BOOK_2227_'+'REQUIRE']:"'1'"},
    retry:[],
    job:'screen-book'
  };
  assert.deepEqual(actual.filter(entry=>entry.file===addedBookShare.file),[addedBookShare]);
  // #2225: 웹 글꼴 지연 조건 첫 화면 시험 한 파일을 첫 화면 잡의 첫 그림 단계 안에서 952 뒤에 더했다.
  // 환경값 이름은 이어 붙여 만든다(이 파일이 브라우저 시험으로 잡히지 않게).
  const fontFallbackFlag='LT_2225_'+'REQUIRE';
  const addedFontFallback={
    file:'tests/v41-2225-font-fallback.test.mjs',
    command:fontFallbackFlag+'=1 node --test --test-concurrency=1',
    timeoutMinutes:20,
    env:{['LT_HOME_952_'+'REQUIRE']:"'1'"},
    retry:[],
    job:'screen-home'
  };
  assert.deepEqual(actual.filter(entry=>entry.file===addedFontFallback.file),[addedFontFallback]);
  // #2230·#2248: 순간 자세히 화면 시험 한 파일을 첫 화면 잡의 독립 단계에 더했다.
  const momentDetailFlag='LT_MOMENT_DETAIL_2230_'+'REQUIRE';
  const addedMomentDetail={
    file:'tests/v41-moment-detail-2230.test.mjs',
    command:'run: node --test --test-concurrency=1',
    timeoutMinutes:20,
    env:{[momentDetailFlag]:"'1'"},
    retry:[],
    job:'screen-home'
  };
  assert.deepEqual(actual.filter(entry=>entry.file===addedMomentDetail.file),[addedMomentDetail]);
  const addedMapFlight={
    file:'tests/v41-map-fly-2290.test.mjs',
    command:'node --test --test-concurrency=1',
    timeoutMinutes:3,
    env:{['LT_MAP_FLY_'+'REQUIRE']:"'1'"},
    retry:[],
    job:'screen-map-b'
  };
  assert.deepEqual(actual.filter(entry=>entry.file===addedMapFlight.file),[addedMapFlight]);
  assert.deepEqual(unique,[...prior.uniqueFiles,addedBoardTest.file,addedPublicState.file,addedOpsScreen.file,addedBoardPlus.file,addedExploreTest.file,addedSaveState.file,addedDeploySwitch.file,addedTimeoutOrder.file,addedAccountMenu.file,addedNewsOverlay.file,addedJournalCap.file,addedBookShare.file,addedFontFallback.file,addedMomentAdd.file,addedMomentEdit.file,addedMomentDetail.file,addedMapFlight.file].sort());
  // #1961: 공통 b·c 단계가 서재·탭, 보드·지도·영상 파일을 b2·c2 단계와 한 번씩 더 돌리던 4회를 뺐다(106 → 102). 도는 파일 목록은 그대로다.
  assert.equal(actual.length,114,'화면 감사를 주제별 파일로 나눠 실행이 늘었다(파일 묶음 a 5, 공통 b/c 각 1, 묶음 b2·c2 각 2 와 공개 상태 표시 시험 1회), 운영센터 화면 시험 1회, 보드 ＋ 시험 1회, 둘러보기 새 화면 시험 1회, 저장 상태 화면 시험 1회(#1985), 배포 전환 화면 시험 1회(#1907), 시간 제한 순서 브라우저 시험 1회(#1924), 계정 메뉴 화면 시험 1회(#2078), 소식 덮개 화면 시험 1회(#2078), 일지 본문 화면 시험 1회(#1960), 웹 글꼴 지연 첫 화면 시험 1회(#2225), 책 공유 단추·2장 테두리 시험 1회(#2227), 순간 자세히 화면 시험 1회(#2230), 순간 담기·고치기 즉시 반영 시험 2회(#2248), 지도 날아가며 보기 시험 1회(#2290)');
  assert.equal(signatures.length,new Set(signatures).size,'동일한 실행 중복 0');
  // #1925: 보드 '그림 지연 도착에도' 시험을 PR 잡에 되살렸다 — 그 단계 두 파일의 명령에서 이름 빼기 인수만 사라진다.
  const skipOption=" --test-skip-pattern='그림 지연 도착에도'";
  assert.deepEqual(prior.signatures.filter(s=>s.includes(skipOption)).map(s=>JSON.parse(s).file).sort(),
    ['tests/v41-board-cursor-detail.test.mjs','tests/v41-board-pinboard-582.test.mjs'],'이름 빼기가 있던 실행은 보드 단계 두 파일뿐');
  assert.ok(!workflow.includes(skipOption.trim()),'되살린 시험을 다시 이름으로 빼지 않는다');
  // #1923의 24번(#1925): 이름 무늬 사이로 빠져 어디에서도 돌지 않던 책 시험을 도는 실행 하나를 책 잡에 더했다.
  // 이 파일이 브라우저 시험으로 잡히지 않게 환경값 이름은 이어 붙여 만든다(tools/ci/test-coverage.mjs의 표시 낱말).
  const bookFlag='LT_BOOK_584_'+'REQUIRE';
  const addedBookRest={
    file:'tests/v41-book-play-584.test.mjs',
    command:bookFlag+"=1 node --test --test-concurrency=1 --test-skip-pattern='^(584|#800|642|26|792|1030)' --test-skip-pattern='1001'",
    timeoutMinutes:12,
    env:{[bookFlag]:"'1'"},
    retry:[],
    job:'screen-book'
  };
  assert.deepEqual(actual.filter(entry=>entry.file===addedBookRest.file&&entry.command.includes("--test-skip-pattern='1001'")),[addedBookRest]);
  assert.deepEqual(signatures,[...prior.signatures.map(s=>raiseHomeTimeout(s.replace(skipOption,''))),...invocationSignatures([addedBoardTest,addedBookRest,addedPublicState,addedOpsScreen,addedBoardPlus,addedExploreTest,addedSaveState,addedDeploySwitch,addedTimeoutOrder,addedAccountMenu,addedNewsOverlay,addedJournalCap,addedBookShare,addedFontFallback,addedMomentAdd,addedMomentEdit,addedMomentDetail,addedMapFlight])].sort(),
    '파일별 실제 node --test 명령 인수·환경 변수·timeout·retry까지 정확히 같아야 한다');
  assert.equal(Object.keys(jobs).length,17,'공통 A~D와 순간 보기 잡을 더하고 첫 화면 휴대폰 잡을 합친 총 17개(#1925)');
  assert.deepEqual(common.filter(x=>!SELECTABLE_JOBS.includes(x)),[],'공통 잡 모두 선택 가능');
});

test('#1611 화면별 선택 수는 줄이고 공통 잡(A~D)만 모든 화면에 따라간다',()=>{
  // #1925: 공통 잡이 둘 늘어 화면마다 2씩 늘었다. 순간 보기 잡은 둘러보기·설정 소유라 아래 화면에서는 고르지 않는다.
  // 첫 화면은 '첫 화면 휴대폰' 잡을 '첫 화면 후속'에 합쳐 하나 줄었다(7 + 2 - 1).
  const cases=[
    ['src/views/orbit.js',8],
    ['public/v41/views/board/board.js',14],
    ['public/v41/views/book/book.css',14],
    ['public/v41/views/shelf/shelf-views.mjs',10],
    ['public/v41/views/network/network.js',12],
    ['public/v41/views/network/network-render.js',12],
    ['public/v41/views/network/network-layout.js',12],
    ['public/v41/views/network/network-detail.js',12],
    ['public/v41/views/network/network-selection.js',12],
    ['public/v41/views/network/network-input.js',12],
    ['public/v41/views/network/network-playback.js',12],
    ['public/v41/shell.css',17],
    ['docs/a.md',0]
  ];
  for(const [file,count] of cases){
    const selection=selectJobs([file]);
    const selected=selection==='all'?[...SELECTABLE_JOBS]:selection==='none'?[]:selection.split(',');
    assert.equal(selected.length,count,file+' 선택 잡 수');
    if(count>0)for(const name of common)assert.ok(selected.includes(name),file+' 공통 잡 누락: '+name);
    if(count<17&&count>0)for(const job of selected)
      if(!common.includes(job))
        assert.ok([...jobs[job]].some(f=>TEST_OWNERS[f].some(area=>selectScreens([file]).split(',').includes(area))),
          file+' 원래 화면 소유 잡을 선택한다');
  }
});

test('#1924 기능별 셸 메시지는 그 화면의 잡과 공유 창 검사를 고른다', () => {
  const share = 'public/v41/shell/message-share.mjs';
  const community = 'public/v41/shell/message-community.mjs';
  const frames = 'public/v41/shell/message-frames.mjs';
  assert.equal(selectScreens([share]), 'book,shelf');
  assert.equal(selectScreens([community]), 'explore/settings');
  assert.notEqual(selectJobs([share]), 'all');
  assert.notEqual(selectJobs([community]), 'all');
  assert.ok(selectJobs([share]).split(',').some(job => jobs[job].has('tests/v41-screen-audit-share-window.test.mjs')));
  assert.ok(selectJobs([community]).split(',').some(job => jobs[job].has('tests/v41-my-news-screen-1098.test.mjs')));
  assert.equal(selectJobs([frames]), 'all');
});

test('#1611 예약 전체 검사와 네 필수 검사 이름·실행기 분배는 유지한다',()=>{
  const body=name=>{
    const head=new RegExp('^  '+name+':\\n','m').exec(workflow);
    assert.ok(head,'잡 없음 '+name);
    const start=head.index+head[0].length;
    const tail=workflow.slice(start);
    const next=tail.search(/^  [a-z0-9-]+:\n/m);
    return tail.slice(0,next<0?undefined:next);
  };
  const required={
    'screen-changes':'화면 바뀜 검사',
    deploy:'미리보기 배포 검사(postdeploy)',
    visual:'겉모습 비교(알림용)',
    preview:'미리보기 postdeploy(로그아웃)'
  };
  for(const [job,name] of Object.entries(required))
    assert.ok(body(job).includes('    name: '+name),job+' 필수 검사 이름 그대로');
  assert.match(workflow,/cron: "0 2,10,18 \* \* \*"/);
  assert.match(workflow,/workflow_dispatch:/);
  assert.match(body('screen-common-a'),/runs-on: .*needs\.runner_picker\.outputs\.screen_common_a/);
  assert.match(body('screen-common-b'),/runs-on: .*needs\.runner_picker\.outputs\.screen_common_b/);
  // #1925: 공통 검사 조합은 잡마다 하나씩 돈다 — A는 a, D는 b, B는 c. C에는 공통 검사기가 없다.
  const auditRuns=name=>body(name).match(/LT_SCREEN_AUDIT_SHARD=[abc] .*tests\/v41-screen-audit-common\.test\.mjs/g)||[];
  for(const [name,shard] of [['screen-common-a','a'],['screen-common-d','b'],['screen-common-b','c']]){
    const runs=auditRuns(name);
    assert.equal(runs.length,1,name+'의 공통 검사 조합은 하나');
    assert.ok(runs[0].startsWith('LT_SCREEN_AUDIT_SHARD='+shard+' '),name+' 검사 조합 '+shard);
    // #1961: 파일 묶음 단계를 더한 잡(B·D)은 단계가 하나 늘어 10분 상한이 셋이다.
    assert.equal((body(name).match(/timeout-minutes: 10/g)||[]).length,{ 'screen-common-a':2, 'screen-common-b':3, 'screen-common-d':3 }[name],
      name+' 글꼴 준비·'+shard+' 검사·파일 묶음 단계의 10분 상한');
    assert.ok(body(name).includes('LT_SCREEN_AUDIT_SCREENS: ${{ needs.screen-changes.outputs.screens }}'),
      name+' 검사 조합은 고른 화면 목록을 받는다');
  }
  assert.equal(auditRuns('screen-common-c').length,0,'C에는 공통 검사기가 없다');
  for(const key of ['c','d'])
    assert.match(body('screen-common-'+key),new RegExp('runs-on: .*needs\\.runner_picker\\.outputs\\.screen_common_'+key));
  const deps=body('preview').match(/needs: \[([^\]]+)\]/)?.[1].split(',').map(s=>s.trim());
  assert.ok(deps);
  for(const name of common)assert.ok(deps.includes(name),name+' 필수 집계 의존성');
  for(const old of ['screen-audit-a','screen-audit-b','screen-audit-c'])
    assert.ok(!deps.includes(old),'삭제된 이전 잡을 기다리지 않음');
});

test('#1611 고른 공통 잡을 건너뛰거나 실패·취소하면 필수 결과 집계는 실패한다',()=>{
  const selected=common.join(',')+',screen-home';
  const needs={
    'screen-changes':{result:'success',outputs:{changed:'true',jobs:selected,preview_required:'true'}},
    deploy:{result:'success',outputs:{previewUrl:'https://candidate.lovetree-4-0.pages.dev',postdeploy:'success'}},
    ...Object.fromEntries(SELECTABLE_JOBS.map(job=>[job,{result:selected.split(',').includes(job)?'success':'skipped'}]))
  };
  assert.equal(checkScreenResults(needs).ok,true);
  for(const bad of ['skipped','failure','cancelled']){
    for(const name of common){
      const altered={...needs,[name]:{result:bad}};
      assert.equal(checkScreenResults(altered).ok,false,name+' '+bad);
    }
  }
  const missing={...needs,'screen-changes':{result:'success',outputs:{changed:'true',jobs:'screen-home'}}};
  assert.equal(checkScreenResults(missing).ok,false,'공통 잡이 빠진 선택을 거부');
  // #1925: 새로 나눈 공통 잡 하나만 빠진 선택도 거부한다.
  for(const name of common){
    const partial=common.filter(x=>x!==name).join(',')+',screen-home';
    const dropped={...needs,'screen-changes':{result:'success',outputs:{changed:'true',jobs:partial,preview_required:'true'}},[name]:{result:'skipped'}};
    assert.equal(checkScreenResults(dropped).ok,false,name+'가 빠진 선택을 거부');
  }
});

test('#1629 실제 화면 잡 이름과 모음 잡 needs·판정의 이름이 정확히 같아야 한다',()=>{
  const assertContract=source=>{
    const normalized=source.replace(/\r\n/g,'\n');
    const jobIds=[...normalized.matchAll(/^  (screen-[a-z0-9-]+):[ \t]*$/gm)]
      .map(m=>m[1]).filter(id=>id!=='screen-changes').sort();
    const preview=normalized.slice(normalized.indexOf('  preview:\n'));
    const match=/^    needs: \[([^\]\n]+)\]$/m.exec(preview);
    assert.ok(match,'모음 잡의 needs가 있다');
    const expected=match[1].split(',').map(s=>s.trim())
      .filter(id=>id.startsWith('screen-')&&id!=='screen-changes').sort();
    assert.deepEqual(expected,jobIds,'실제 워크플로 잡 이름 = 모음 잡 needs');
    assert.deepEqual(jobIds,[...SELECTABLE_JOBS].sort(),'판정의 선택 가능 잡 = 실제 워크플로 잡');
    assert.deepEqual(jobIds.filter(id=>id.startsWith('screen-common-')),common,'공통 잡은 A~D만 존재한다');
  };
  assertContract(workflow);
  for(const old of ['screen-audit-a','screen-audit-b','screen-audit-c']){
    const changedNeeds=workflow.replace(
      /(  preview:\n[\s\S]*?    needs: \[[^\]\n]*?)screen-common-a(?=, screen-common-b, screen-common-c, screen-common-d, deploy\])/m,
      (_all,prefix)=>prefix+old
    );
    assert.notEqual(changedNeeds,workflow,'이전 잡 이름으로 needs 변경 시험 준비');
    assert.throws(()=>assertContract(changedNeeds),assert.AssertionError,'옛 이름의 needs를 거부한다');
    const changedJob=workflow.replace(/^  screen-common-a:$/m,'  '+old+':');
    assert.notEqual(changedJob,workflow,'이전 잡 이름으로 정의 변경 시험 준비');
    assert.throws(()=>assertContract(changedJob),assert.AssertionError,'옛 이름의 잡 정의를 거부한다');
  }
});

test('#1639 실행 워크플로의 merge 판으로 화면 선택·실행기·모음 판정을 읽는다',()=>{
  const jobBody=name=>{
    const start=workflow.indexOf('\n  '+name+':\n');
    assert.ok(start>=0,'잡 정의: '+name);
    const tail=workflow.slice(start+1);
    const next=tail.slice(3+name.length).search(/\n  [a-z0-9-]+:\n/);
    return next<0?tail:tail.slice(0,3+name.length+next);
  };
  for(const job of ['screen-changes','runner_picker','deploy','preview']){
    const checkout=jobBody(job).match(/- uses: actions\/checkout@v4\n\s+with:\n\s+ref: ([^\n]+)/);
    assert.ok(checkout,job+' 체크아웃 설정');
    assert.match(checkout[1],/github\.sha/,'실행 워크플로의 merge SHA');
    assert.doesNotMatch(checkout[1],/pull_request\.head\.sha/,'오래된 PR head 선택 금지');
  }
  assert.match(jobBody('deploy'),/PR_SHA: .*pull_request\.head\.sha/,
    '주소 조회 대상은 배포한 PR head다');
  assert.match(jobBody('screen-board'),/ref: .*pull_request\.head\.sha/,
    '실제 화면 시험 대상은 PR head 그대로');
});

test('#1639 예전 PR head의 잡 목록은 실제 needs의 성공을 실패로 오판하지 않는다',()=>{
  const obsolete=['screen-audit-a','screen-audit-b','screen-audit-c'];
  const oldHeadJobs=SELECTABLE_JOBS.filter(j=>!common.includes(j)).concat(obsolete);
  const runningNeeds={
    'screen-changes':{result:'success',outputs:{changed:'true',jobs:'all',preview_required:'true'}},
    deploy:{result:'success',outputs:{previewUrl:'https://candidate.lovetree-4-0.pages.dev',postdeploy:'success'}},
    ...Object.fromEntries(SELECTABLE_JOBS.map(j=>[j,{result:'success'}]))
  };
  assert.deepEqual(oldHeadJobs.filter(j=>!Object.hasOwn(runningNeeds,j)),obsolete,
    '예전 PR head의 이름은 실제 needs에 없다');
  assert.equal(checkScreenResults(runningNeeds).ok,true,
    '모음 잡은 실행된 merge 판의 이름을 사용한다');
  for(const status of ['skipped','failure','cancelled']){
    for(const job of ['screen-common-a','screen-common-b','screen-board']){
      const broken={...runningNeeds,[job]:{result:status}};
      const result=checkScreenResults(broken);
      assert.equal(result.ok,false,job+' '+status+'는 실패');
      assert.ok(result.failures.some(s=>s.includes(job)),job+' 결과가 판정에 남는다');
    }
  }
  const missing={...runningNeeds};
  delete missing['screen-common-b'];
  assert.equal(checkScreenResults(missing).ok,false,'실제 필요한 공통 잡 누락도 실패');
});
