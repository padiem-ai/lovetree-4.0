#!/usr/bin/env node
// #3135: run.mjs 가 남긴 결과 폴더를 표로 만든다. 세 번 잰 것은 가운데값을 적고 괄호에 가장 작은 값~가장 큰 값을 적는다.
//   node tools/load/report.mjs <폴더> [--steps] [--slow] [--rows]
import { readdirSync, readFileSync } from 'node:fs';
import { SCENARIOS } from './people.mjs';

const dir = process.argv[2], want = name => process.argv.includes('--' + name);
const groups = new Map();
for (const file of readdirSync(dir).filter(name => name.endsWith('.json'))) {
  const one = JSON.parse(readFileSync(dir + '/' + file, 'utf8')), key = [one.members, one.scenario, one.people].join('|');
  groups.set(key, [...(groups.get(key) || []), one]);
}
const order = Object.keys(SCENARIOS);
const sorted = [...groups.values()].sort(([a], [b]) => a.members - b.members || order.indexOf(a.scenario) - order.indexOf(b.scenario) || a.people - b.people);
const middle = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const ms = value => value >= 1000 ? (value / 1000).toFixed(1) + '초' : Math.round(value) + 'ms';
const span = (list, show = value => String(Math.round(value))) => { const low = Math.min(...list), high = Math.max(...list); return show(middle(list)) + (show(low) === show(high) ? '' : ' (' + show(low) + '~' + show(high) + ')'); };
const share = (runs, field) => middle(runs.map(run => run.all.count ? run.all[field] / run.all.count * 100 : 0)).toFixed(0) + '%';

console.log('| 회원 | 흐름 | 동시 | 가운데 | 95% | 99% | 실패 | 바쁨 | 횟수 제한 | 초당 | CPU | 메모리 | 루프 밀림 99% | DB 연결 | 연결 대기 95% |\n|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
for (const runs of sorted) {
  const [{ members, scenario, people }] = runs, all = field => runs.map(run => run.all[field]), inside = field => runs.map(run => run.server[field]);
  console.log('| ' + [members, SCENARIOS[scenario].label, people, span(all('p50'), ms), span(all('p95'), ms), span(all('p99'), ms), share(runs, 'failed'), share(runs, 'busy'), share(runs, 'limited'),
    span(all('perSecond'), value => value.toFixed(value < 10 ? 1 : 0)), middle(inside('cpuCores')).toFixed(2), Math.round(middle(inside('rssMb'))) + 'MB', ms(middle(inside('lagP99'))), middle(inside('connections')), ms(middle(inside('waitP95')))].join(' | ') + ' |');
}
if (want('steps')) for (const runs of sorted) {
  console.log('\n' + [runs[0].members, SCENARIOS[runs[0].scenario].label, '동시 ' + runs[0].people].join(' · ') + '\n\n| 요청 | 건수 | 가운데 | 95% | 실패 | 바쁨 | 제한 |\n|---|---:|---:|---:|---:|---:|---:|');
  for (const label of [...new Set(runs.flatMap(run => Object.keys(run.steps)))].sort()) {
    const steps = runs.map(run => run.steps[label]).filter(Boolean), sum = field => steps.reduce((total, step) => total + step[field], 0);
    console.log('| ' + [label, sum('count'), ms(middle(steps.map(step => step.p50))), ms(middle(steps.map(step => step.p95))), sum('failed'), sum('busy'), sum('limited')].join(' | ') + ' |');
  }
}
if (want('slow')) for (const runs of sorted) {
  console.log('\n느린 질의: ' + [runs[0].members, runs[0].scenario, runs[0].people].join(' · ') + '\n\n| 부른 수 | 합계 | 평균 | 가장 긴 것 | 질의 |\n|---:|---:|---:|---:|---|');
  for (const row of runs[0].slow) console.log('| ' + [row.calls, ms(row.total), ms(row.mean), ms(row.max), '`' + row.query.replace(/\s+/g, ' ').replaceAll('|', '/').slice(0, 110) + '`'].join(' | ') + ' |');
}
const strange = new Map();
for (const run of sorted.flat()) for (const [text, count] of Object.entries(run.odd)) strange.set(text, (strange.get(text) || 0) + count);
if (strange.size) console.log('\n그 밖의 답: ' + [...strange].map(([text, count]) => text + ' ' + count + '번').join(', '));
