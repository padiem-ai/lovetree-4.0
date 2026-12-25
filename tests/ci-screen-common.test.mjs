// #1611: 공통 소유 시험 이동은 파일·실행 인수·환경·시간 제한을 하나도 잃지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {TEST_OWNERS,COMMON_OWNER_TESTS,SCREEN_SOURCE_TESTS} from '../tools/ci/screen-owners.mjs';
import {jobTestFiles,selectJobs,selectScreens,SELECTABLE_JOBS} from '../tools/ci/screen-changes.mjs';
import {screenInvocations,invocationSignatures} from '../tools/ci/screen-invocations.mjs';
import {checkScreenResults} from '../tools/ci/screen-results.mjs';

const workflow=readFileSync(new URL('../.github/workflows/preview-check.yml',import.meta.url),'utf8');
const baseline=JSON.parse(readFileSync(new URL('../tools/ci/screen-commands.baseline.json',import.meta.url),'utf8'));
const prior=JSON.parse(readFileSync(new URL('../tools/ci/screen-invocations.before-common.json',import.meta.url),'utf8'));
const jobs=jobTestFiles(workflow);
const actual=screenInvocations(workflow,Object.keys(jobs));
const unique=[...new Set(actual.map(x=>x.file))].sort();
const signatures=invocationSignatures(actual);
// #1925: 긴 공통 잡 A·B를 넷(A·B·C·D)으로 나눴다. 공통 소유 시험은 이 네 잡에만 있다.
// #2817: 공통 소유 검증 B를 나눠 다섯(A~E)이 됐다 — 공통 소유 시험은 이 다섯 잡에만 있다.
const common=['screen-common-a','screen-common-b','screen-common-c','screen-common-d','screen-common-e'];
// #2295: 첫 화면 잡 제한 시간을 12분에서 20분으로 올렸다. 이 네 파일만 기준 스냅샷의 시간 제한을 따른다.
// #2761의 방문 묶음 단계가 더해지면서 저장·재적재 잡도 같은 이유로 20분으로 올렸다.
const homeRaised=['tests/v41-home-add-1349.test.mjs','tests/v41-home-back-1289.test.mjs','tests/v41-home-discover-history-1289.test.mjs','tests/v41-home-screen-952.test.mjs'];
const reloadRaised=['tests/v41-book-play-584.test.mjs','tests/v41-explore-1918.test.mjs','tests/v41-explore-2633.test.mjs','tests/v41-explore-card-count-pad-2235.test.mjs','tests/v41-explore-card-story-2270.test.mjs','tests/v41-explore-cycle-2318.test.mjs','tests/v41-explore-moments-1025.test.mjs','tests/v41-explore-moments-orientation-2271.test.mjs','tests/v41-explore-sort-search-1363.test.mjs','tests/v41-explore-views-2270.test.mjs','tests/v41-moment-list-2614.test.mjs','tests/v41-stage-same-video-2627.test.mjs','tests/v41-tree-check-2521.test.mjs','tests/v41-visit-caption-1765.test.mjs','tests/v41-visit-moments-entry-2271.test.mjs'];
// #2817: 저장 재적재·둘러보기 순간 잡을 나눠(screen-reload-b) 옮긴 실행도 같은 20분 제한을 이어받는다.
const reloadSigs=new Set(['screen-reload','screen-reload-b'].flatMap(job=>Object.values(baseline.jobs[job]||[])).map(e=>e.file+'\u0000'+e.command));
const raiseHomeTimeout=s=>{
  let obj; try{obj=JSON.parse(s);}catch{return s;}
  if(obj.timeoutMinutes!==12||!(homeRaised.includes(obj.file)||reloadSigs.has(obj.file+'\u0000'+obj.command)))return s;
  obj.timeoutMinutes=20; return JSON.stringify(obj);
};

test('#1611 공통 소유 시험 목록은 단일 권한표에서 나오고 공통 잡으로만 이동한다',()=>{
  assert.deepEqual(COMMON_OWNER_TESTS,
    Object.keys(TEST_OWNERS).filter(file=>TEST_OWNERS[file].includes('common')).sort());
  for(const file of COMMON_OWNER_TESTS){
    const holders=Object.entries(jobs).filter(([,files])=>files.has(file)).map(([name])=>name);
    if(file==='tests/v41-screen-audit-common.test.mjs')
      assert.deepEqual(holders,['screen-common-a','screen-common-d','screen-common-e'],'공통 검사기 파일은 A의 a, D의 b, E의 c 묶음에 각 한 번(#2817에서 c 몫이 B에서 E로 감)');
    else
      assert.equal(holders.length,1,file+' 공통 잡 간 파일 중복·누락 없음');
    assert.ok(holders.every(name=>common.includes(name)),file+' 공통 소유는 공통 잡에만 있다');
  }
  for(const [job,files] of Object.entries(jobs))
    if(!common.includes(job))
      for(const file of files)
        assert.ok(!TEST_OWNERS[file]?.includes('common'),job+'에 공통 소유 시험이 남음: '+file);
});

// #2302: 이후 PR이 더한 실행 값은 테스트에 손으로 적지 않는다. 기준 스냅샷(#1611 이전 82개)만 고정하고,
// 나머지 실행은 워크플로에서 읽어 소유 표·기준 파일과 맞춰 본다.
test('#1611 이전 시험 실행은 빠짐 없이 이어지고 실행 목록은 소유 표·기준 파일과 같다',()=>{
  assert.equal(prior.sourceRevision,'eecea158ec4628f96c3b906d5e77fd331340bd59');
  // #1925: 보드 '그림 지연 도착에도' 시험을 PR 잡에 되살렸다 — 그 단계 두 파일의 명령에서 이름 빼기 인수만 사라진다.
  const skipOption=" --test-skip-pattern='그림 지연 도착에도'";
  assert.deepEqual(prior.signatures.filter(s=>s.includes(skipOption)).map(s=>JSON.parse(s).file).sort(),
    ['tests/v41-board-cursor-detail.test.mjs','tests/v41-board-pinboard-582.test.mjs'],'이름 빼기가 있던 실행은 보드 단계 두 파일뿐');
  assert.ok(!workflow.includes(skipOption.trim()),'되살린 시험을 다시 이름으로 빼지 않는다');
  const remaining=[...signatures];
  for(const sig of prior.signatures.map(s=>raiseHomeTimeout(s.replace(skipOption,'')))){
    const at=remaining.indexOf(sig);
    assert.ok(at>=0,'이전 실행이 빠짐: '+sig);
    remaining.splice(at,1);
  }
  assert.equal(signatures.length,new Set(signatures).size,'동일한 실행 중복 0');
  // #2750: 소스 소유로 골라지는 시험은 기준 잡 명령에 없어도 된다 — 화면 계획이 별도 항목으로 더한다.
  const ownedDynamic=new Set(Object.values(SCREEN_SOURCE_TESTS).flat());
  assert.deepEqual(unique,Object.keys(TEST_OWNERS).filter(file=>!ownedDynamic.has(file)||unique.includes(file)).sort(),'실행 파일 목록 = 소유 표(등록 누락·소유 없는 등록 0)');
  assert.deepEqual(Object.keys(jobs).sort(),Object.keys(baseline.jobs).sort(),'실행 잡 목록 = 기준 파일');
  assert.deepEqual(signatures,invocationSignatures(Object.values(baseline.jobs).flat()),
    '워크플로 실행 = 기준 파일(tools/ci/screen-commands.mjs 출력): 인수·환경·시간 제한·재시도까지');
  assert.deepEqual(common.filter(x=>!SELECTABLE_JOBS.includes(x)),[],'공통 잡 모두 선택 가능');
});

// #2302: 브라우저 시험이 읽는 REQUIRE 환경값은 그 시험을 도는 모든 실행이 넘긴다(빠지면 건너뛰고 통과하던 검사를 잡는다).
test('#2302 브라우저 시험이 읽는 REQUIRE 환경값은 그 시험을 도는 모든 실행에 있다',()=>{
  const requireNames=file=>[...new Set([...readFileSync(new URL('../'+file,import.meta.url),'utf8').matchAll(/LT_[A-Z0-9_]+_REQUIRE/g)].map(m=>m[0]))];
  const missing=actual.filter(entry=>{
    const names=requireNames(entry.file);
    return names.length>0&&!names.some(name=>name in entry.env||entry.command.includes(name));
  }).map(entry=>entry.job+' '+entry.file);
  assert.deepEqual(missing,[],'REQUIRE 환경값 누락 실행');
});

test('#1611 화면별 선택 수는 줄이고 공통 잡(A~E)만 모든 화면에 따라간다',()=>{
  // #1925: 공통 잡이 둘 늘어 화면마다 2씩 늘었다. 순간 보기 잡은 둘러보기·설정 소유라 아래 화면에서는 고르지 않는다.
  // 첫 화면은 '첫 화면 휴대폰' 잡을 '첫 화면 후속'에 합쳐 하나 줄었다(7 + 2 - 1).
  const cases=[
    // 2026-12-12: 보드·첫 화면 잡을 나눠 screen-board-c·screen-home-detail이 늘었다. 소유(test → 화면)에 따라 선택 수가 맞물린다:
    // 첫 화면 +1(home-detail의 순간 자세히 시험들), 보드·책 +2(board-c의 상세 시험(board·book 소유)·home-detail의 가운데 추가 시험(board·book 소유)),
    // 지도 +1(home-detail의 가운데 추가 시험(map 소유)), #2608 영어 화면 시험이 지도 소유를 더해 지도 파일은 +1, 서재는 새 잡 시험에 shelf 소유가 없어 그대로다.
    // 2026-12-12: 셸·설정·나머지 잡을 나눠 screen-shell-extra-b가 늘었다 — 그 잡의 시험에 board·book·shelf·map 소유가 있어
    // 보드·책·서재·지도 선택이 각각 +1이고, 첫 화면 소유 시험이 없어 첫 화면 선택은 그대로다.
    // #2794: 도우미 시험들이 screen-assist 잡으로 모였다 — shell·shelf·home·board·book 소유라
    // 첫 화면·보드·책·서재 선택이 각각 +1이고, 지도(지도 소유 시험 없음)는 그대로다.
    // #2832: 도우미 문맥 시험에 지도 배치 시험이 들어가 map 소유가 더해져 지도 선택이 +1(17→18)이다.
    // #2817: 긴 잡 넷을 나눠 새 잡 넷이 늘었다 — 공통 E가 모든 화면 선택에 +1,
    // shell-b(트리 드롭다운·인증: board·book·shelf·map·shell 소유)가 보드·책·서재·지도에 +1,
    // book-b(책 한 장 보기: book·shelf 소유)가 책·서재에 +1. 첫 화면은 +1(공통 E)만 는다.
    // 지도 도구 줄 잡을 둘로 나눠 screen-map-c가 늘었다 — 옮긴 시험이 모두 지도 소유라 지도 선택만 +1(18→19)이다.
    ['src/views/orbit.js',11],
    ['public/v41/views/board/board.js',20],
    // #2608: 영어 화면 한글 잔존 시험(책·서재 소유)이 서재 잡에 들어가 책 파일 변경에도 서재 잡이 따라 선택된다(+1).
    ['public/v41/views/book/book.css',22],
    // #2562: 영어 넘침 시험은 보드 잡에서 서재까지 재므로 서재 파일 변경에도 보드 잡이 따라 선택된다(+1). 소유표 등록과 함께 맞춘다.
    // 2026-12-12: 첫 화면 952 시험에서 나눈 순간 목록·상세 시험(서재 소유 포함)이 screen-home-detail에 있어 서재 변경에도 그 잡이 따라 선택된다(+1, 나누기 전 screen-home이 하던 일).
    ['public/v41/views/shelf/shelf-views.mjs',17],
    ['public/v41/views/network/network.js',19],
    ['public/v41/views/network/network-render.js',19],
    ['public/v41/views/network/network-layout.js',19],
    ['public/v41/views/network/network-detail.js',19],
    ['public/v41/views/network/network-selection.js',19],
    ['public/v41/views/network/network-input.js',19],
    ['public/v41/views/network/network-playback.js',19],
    ['public/v41/shell.css',SELECTABLE_JOBS.length],
    ['docs/a.md',0]
  ];
  for(const [file,count] of cases){
    const selection=selectJobs([file]);
    const selected=selection==='all'?[...SELECTABLE_JOBS]:selection==='none'?[]:selection.split(',');
    assert.equal(selected.length,count,file+' 선택 잡 수');
    if(count>0)for(const name of common)assert.ok(selected.includes(name),file+' 공통 잡 누락: '+name);
    if(count<SELECTABLE_JOBS.length&&count>0)for(const job of selected)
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
  assert.doesNotMatch(workflow,/\n  schedule:\n/);
  assert.match(workflow,/workflow_dispatch:/);
  assert.match(body('screen-common-a'),/runs-on: ubuntu-latest/);
  assert.match(body('screen-common-b'),/runs-on: ubuntu-latest/);
  assert.match(body('screen-common-e'),/runs-on: ubuntu-latest/);
  // #1925: 공통 검사 조합은 잡마다 하나씩 돈다 — A는 a, D는 b, B는 c. C에는 공통 검사기가 없다.
  // #2817: B의 c 조합은 새 잡 E로 옮겼다(B는 나머지 단계만 돈다).
  const auditRuns=name=>body(name).match(/LT_SCREEN_AUDIT_SHARD=[abc] .*tests\/v41-screen-audit-common\.test\.mjs/g)||[];
  for(const [name,shard] of [['screen-common-a','a'],['screen-common-d','b'],['screen-common-e','c']]){
    const runs=auditRuns(name);
    assert.equal(runs.length,1,name+'의 공통 검사 조합은 하나');
    assert.ok(runs[0].startsWith('LT_SCREEN_AUDIT_SHARD='+shard+' '),name+' 검사 조합 '+shard);
    // #1961: 파일 묶음 단계를 더한 잡(B·D)은 단계가 하나 늘어 10분 상한이 셋이다.
    assert.equal((body(name).match(/timeout-minutes: 10/g)||[]).length,{ 'screen-common-a':2, 'screen-common-d':3, 'screen-common-e':3 }[name],
      name+' 글꼴 준비·'+shard+' 검사·파일 묶음 단계의 10분 상한');
    assert.ok(body(name).includes('LT_SCREEN_AUDIT_SCREENS: ${{ needs.screen-changes.outputs.screens }}'),
      name+' 검사 조합은 고른 화면 목록을 받는다');
  }
  assert.equal(auditRuns('screen-common-c').length,0,'C에는 공통 검사기가 없다');
  assert.equal(auditRuns('screen-common-b').length,0,'B에는 공통 검사기가 없다(#2817에서 c 조합을 E로 옮김)');
  for(const key of ['c','d','e'])
    assert.match(body('screen-common-'+key),/runs-on: ubuntu-latest/);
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
      /(  preview:\n[\s\S]*?    needs: \[[^\]\n]*?)screen-common-a(?=, screen-common-b, screen-common-c, screen-common-d, screen-common-e, deploy\])/m,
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
  // #2817: 화면 잡도 PR head가 아니라 병합 결과(github.sha — pull_request에서는 merge ref)를 꺼낸다.
  // PR head를 꺼내면 main 워크플로가 부르는 새 시험 파일이 PR head에 없어 'Could not find tests/…'로 실패했다.
  for(const job of ['screen-changes','deploy','preview',...SELECTABLE_JOBS]){
    const checkout=jobBody(job).match(/- uses: actions\/checkout@v4\n\s+with:\n\s+ref: ([^\n]+)/);
    assert.ok(checkout,job+' 체크아웃 설정');
    assert.match(checkout[1],/github\.sha/,'실행 워크플로의 merge SHA');
    assert.doesNotMatch(checkout[1],/pull_request\.head\.sha/,'오래된 PR head 선택 금지');
  }
  assert.doesNotMatch(workflow,/ref: \$\{\{ github\.event\.pull_request\.head\.sha/,
    'PR head를 꺼내는 잡이 없다(#2817)');
  assert.match(jobBody('deploy'),/PR_SHA: .*pull_request\.head\.sha/,
    '주소 조회 대상은 배포한 PR head다');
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
