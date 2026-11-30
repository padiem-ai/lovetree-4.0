#!/usr/bin/env node
// Check Cloudflare completion, built revision, and changed published assets before browser checks.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { resolve, sep } from 'node:path';

export const PRODUCTION = 'https://lovetree-4-0.pages.dev';
export const ASSETS = [
  'v41/deploy-recovery.js', 'v41/header-state.mjs', 'v41/shell/messages.mjs',
  'v41/community-api.mjs', 'v41/book-usability.mjs',
];
export const REVISION = 'v41/build-revision.json';
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

export function changedPublicPaths(base, head, { exec = execFileSync } = {}) {
  if (!/^[a-f0-9]{40}$/.test(base) || !/^[a-f0-9]{40}$/.test(head)) throw new Error('Full commit SHAs required');
  const output = exec('git', ['diff', '--diff-filter=ACMRT', '--name-only', base, head, '--', 'public/'], { encoding: 'utf8' });
  return [...new Set(output.split(/\r?\n/).filter(x => x.startsWith('public/') && !x.includes('..'))
    .map(x => x.slice('public/'.length)))].sort();
}

export function publishedPaths(changed, builtNames, fixed = ASSETS) {
  const included = changed.filter(x => builtNames.has(x) && x !== REVISION);
  // Built HTML is a fallback when no changed public file is directly published.
  const fallback = included.length ? [] : ['v41/index.html'];
  return [...new Set([...fixed, ...included, ...fallback, REVISION])];
}

export async function cloudflareCheck(fetcher, repo, sha, token) {
  const res = await fetcher(`https://api.github.com/repos/${repo}/commits/${sha}/check-runs?per_page=100`, {
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' },
  });
  if (!res.ok) throw new Error(`GitHub check-runs HTTP ${res.status}`);
  const runs = (await res.json()).check_runs || [];
  return runs.filter(run => run.name === 'Cloudflare Pages' && run.app?.slug === 'cloudflare-workers-and-pages')
    .sort((a, b) => (b.id || 0) - (a.id || 0))[0] || null;
}

export async function compareAssets(fetcher, root, origin = PRODUCTION, now = Date.now(), { changed = [], revision } = {}) {
  const dist = resolve(root, 'dist');
  const { stat } = await import('node:fs/promises');
  const candidates = [...new Set([...ASSETS, ...changed, 'v41/index.html', REVISION])];
  const builtNames = new Set();
  for (const name of candidates) {
    if (!/^[\w./-]+$/.test(name) || name.split('/').includes('..')) throw new Error('Invalid public path');
    try {
      if ((await stat(resolve(dist, name))).isFile()) builtNames.add(name);
    } catch {}
  }
  if (!builtNames.has(REVISION)) throw new Error('Missing built revision marker');
  const names = publishedPaths(changed, builtNames);
  for (const name of names) {
    if (!builtNames.has(name)) throw new Error(`Missing built asset: ${name}`);
    const expected = await readFile(resolve(dist, name));
    const url = new URL(`/${name}`, origin);
    url.searchParams.set('lt-deploy-check', String(now));
    const res = await fetcher(url, { headers: { 'cache-control': 'no-cache' }, redirect: 'follow' });
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    const finalPath = new URL(res.url || url).pathname;
    const expectedPath = name === 'v41/index.html' ? '/v41/' : (name.endsWith('.html') ? `/${name.slice(0, -5)}` : `/${name}`);
    if (finalPath !== expectedPath) throw new Error(`${name}: unexpected redirect to ${finalPath}`);
    const actual = Buffer.from(await res.arrayBuffer());
    if (sha256(actual) !== sha256(expected)) throw new Error(`${name}: published SHA-256 differs from commit (published=${actual.length}, expected=${expected.length})`);
    if (name === REVISION && revision) {
      const parsed = JSON.parse(actual.toString('utf8'));
      if (parsed.sha !== revision) throw new Error('Published revision does not match main commit');
    }
    console.log(`MATCH ${name} ${sha256(actual).slice(0, 12)}`);
  }
  return true;
}

export async function waitForProduction({ fetcher = fetch, repo, sha, token, root = process.cwd(), base, changes, deadlineMs = 20 * 60_000, intervalMs = 15_000, now = () => Date.now(), pause = ms => new Promise(resolve => setTimeout(resolve, ms)) }) {
  if (!/^[0-9a-f]{40}$/.test(sha) || !/^[\w.-]+\/[\w.-]+$/.test(repo) || !token) throw new Error('repo, full SHA and GITHUB_TOKEN required');
  const previous = changes ? null : (base || execFileSync('git', ['rev-parse', `${sha}^`], { cwd: root, encoding: 'utf8' }).trim());
  const changed = changes ?? changedPublicPaths(previous, sha);
  console.log(`Changed public paths: ${changed.length}`);
  const deadline = now() + deadlineMs;
  let last = 'Cloudflare Pages check not found';
  while (now() < deadline) {
    const check = await cloudflareCheck(fetcher, repo, sha, token);
    if (check?.status === 'completed' && check.conclusion !== 'success') {
      throw new Error(`Cloudflare Pages check concluded ${check.conclusion}`);
    }
    if (check?.status === 'completed' && check.conclusion === 'success') {
      try {
        await compareAssets(fetcher, root, PRODUCTION, now(), { changed, revision: sha });
        console.log(`PRODUCTION VERIFIED for ${sha}`);
        return;
      } catch (err) {
        last = String(err.message);
      }
    } else {
      last = `Cloudflare Pages check ${check?.status || 'missing'}`;
    }
    console.log(`Waiting for production: ${last}`);
    await pause(Math.min(intervalMs, Math.max(1, deadline - now())));
  }
  throw new Error(`Production did not match ${sha} within ${deadlineMs / 60000} min: ${last}`);
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/production-gate.mjs')) {
  const run = process.argv.includes('--verify-only')
    ? compareAssets(fetch, process.cwd(), PRODUCTION, Date.now(), { revision: process.env.GITHUB_SHA })
    : waitForProduction({ repo: process.env.GITHUB_REPOSITORY, sha: process.env.GITHUB_SHA, token: process.env.GITHUB_TOKEN });
  run.catch(err => { console.error(err.message); process.exitCode = 1; });
}
