#!/usr/bin/env node
// Production Pages gate: the Cloudflare check AND published bytes must agree.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

export const PRODUCTION = 'https://lovetree-4-0.pages.dev';
export const ASSETS = [
  'v41/deploy-recovery.js',
  'v41/header-state.mjs',
  'v41/shell/messages.mjs',
  'v41/community-api.mjs',
  'v41/book-usability.mjs',
];
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

export async function cloudflareCheck(fetcher, repo, sha, token) {
  const res = await fetcher(`https://api.github.com/repos/${repo}/commits/${sha}/check-runs?per_page=100`, {
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' },
  });
  if (!res.ok) throw new Error(`GitHub check-runs HTTP ${res.status}`);
  const runs = (await res.json()).check_runs || [];
  return runs.filter(run => run.name === 'Cloudflare Pages' && run.app?.slug === 'cloudflare-workers-and-pages')
    .sort((a, b) => (b.id || 0) - (a.id || 0))[0] || null;
}

export async function compareAssets(fetcher, root, origin = PRODUCTION, now = Date.now()) {
  for (const name of ASSETS) {
    const expected = await readFile(new URL(`../../public/${name}`, import.meta.url));
    const url = new URL(`/${name}`, origin);
    url.searchParams.set('lt-deploy-check', String(now));
    const res = await fetcher(url, { headers: { 'cache-control': 'no-cache' }, redirect: 'follow' });
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    const finalPath = new URL(res.url || url).pathname;
    const expectedPath = name === 'v41/index.html' ? '/v41/' : `/${name}`;
    if (finalPath !== expectedPath) throw new Error(`${name}: unexpected redirect to ${finalPath}`);
    const actual = Buffer.from(await res.arrayBuffer());
    if (sha256(actual) !== sha256(expected)) throw new Error(`${name}: published SHA-256 differs from commit (published=${actual.length}, expected=${expected.length})`);
    console.log(`MATCH ${name} ${sha256(actual).slice(0, 12)}`);
  }
  return true;
}

export async function waitForProduction({ fetcher = fetch, repo, sha, token, deadlineMs = 20 * 60_000, intervalMs = 15_000, now = () => Date.now(), pause = ms => new Promise(resolve => setTimeout(resolve, ms)) }) {
  if (!/^[0-9a-f]{40}$/.test(sha) || !/^[\w.-]+\/[\w.-]+$/.test(repo) || !token) throw new Error('repo, full SHA and GITHUB_TOKEN required');
  const deadline = now() + deadlineMs;
  let last = 'Cloudflare Pages check not found';
  while (now() < deadline) {
    const check = await cloudflareCheck(fetcher, repo, sha, token);
    if (check?.status === 'completed' && check.conclusion !== 'success') {
      throw new Error(`Cloudflare Pages check concluded ${check.conclusion}`);
    }
    if (check?.status === 'completed' && check.conclusion === 'success') {
      try {
        await compareAssets(fetcher, process.cwd(), PRODUCTION, now());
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
    ? compareAssets(fetch, process.cwd())
    : waitForProduction({ repo: process.env.GITHUB_REPOSITORY, sha: process.env.GITHUB_SHA, token: process.env.GITHUB_TOKEN });
  run.catch(err => { console.error(err.message); process.exitCode = 1; });
}
