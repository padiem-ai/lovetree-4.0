import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cloudflareCheck, waitForProduction, ASSETS, sha256 } from '../tools/postdeploy/production-gate.mjs';

const workflow = readFileSync(new URL('../.github/workflows/production-postdeploy.yml', import.meta.url), 'utf8');
test('production postdeploy registered on each main push as required check', () => {
  assert.match(workflow, /push:\s*\n\s*branches: \[main\]/);
  assert.match(workflow, /checks: read/);
  assert.match(workflow, /timeout-minutes: 30/);
  assert.match(workflow, /production-gate\.mjs/);
  assert.match(workflow, /postdeploy\.mjs https:\/\/lovetree-4-0\.pages\.dev\/v41\//);
  assert.match(workflow, /--strict/);
  assert.match(workflow, /production-routes\.mjs/);
  assert.doesNotMatch(workflow, /--write|--login|--auto-login|--share/);
});
test('fingerprint includes shell and view entry assets', () => {
  assert.ok(ASSETS.includes('v41/community-api.mjs'));
  assert.ok(ASSETS.includes('v41/shell/messages.mjs'));
  assert.equal(sha256(Buffer.from('a')), sha256(Buffer.from('a')));
  assert.notEqual(sha256(Buffer.from('a')), sha256(Buffer.from('b')));
});
test('checks must belong to Cloudflare Pages app and exact SHA API', async () => {
  const calls = [];
  const fetcher = async (url) => {
    calls.push(url);
    return { ok: true, json: async () => ({ check_runs: [
      { id: 1, name: 'Cloudflare Pages', app: { slug: 'github-actions' }, status: 'completed', conclusion: 'success' },
      { id: 2, name: 'Cloudflare Pages', app: { slug: 'cloudflare-workers-and-pages' }, status: 'completed', conclusion: 'failure' }
    ] }) };
  };
  const check = await cloudflareCheck(fetcher, 'padiem-ai/lovetree-4.0', 'a'.repeat(40), 'test');
  assert.equal(check.id, 2);
  assert.match(calls[0], /commits\/a{40}\/check-runs/);
});
test('failed Cloudflare check rejects before any production read', async () => {
  let count = 0;
  const fetcher = async () => {
    count++;
    return { ok: true, json: async () => ({ check_runs: [
      { id: 1, name: 'Cloudflare Pages', app: { slug: 'cloudflare-workers-and-pages' }, status: 'completed', conclusion: 'failure' }
    ] }) };
  };
  await assert.rejects(waitForProduction({ fetcher, repo: 'padiem-ai/lovetree-4.0', sha: 'a'.repeat(40), token: 'test', deadlineMs: 20 }), /concluded failure/);
  assert.equal(count, 1);
});
test('missing Cloudflare check times out instead of being skipped', async () => {
  let clock = 0;
  const fetcher = async () => ({ ok: true, json: async () => ({ check_runs: [] }) });
  await assert.rejects(waitForProduction({
    fetcher, repo: 'padiem-ai/lovetree-4.0', sha: 'a'.repeat(40), token: 'test',
    deadlineMs: 20, intervalMs: 10, now: () => clock, pause: async ms => { clock += ms; },
  }), /within 0.0003333333333333333 min/);
});

test('published bytes mismatch fails instead of passing an old build', async () => {
  const { compareAssets } = await import('../tools/postdeploy/production-gate.mjs');
  const fetcher = async url => ({
    ok: true,
    url: String(url).split('?')[0],
    arrayBuffer: async () => Buffer.from('old deployment bytes'),
  });
  await assert.rejects(compareAssets(fetcher, process.cwd()), /published SHA-256 differs/);
});

test('successful Cloudflare check with stale published files reaches deadline', async () => {
  let clock = 0;
  const check = { id: 12, name: 'Cloudflare Pages', app: { slug: 'cloudflare-workers-and-pages' }, status: 'completed', conclusion: 'success' };
  const fetcher = async url => String(url).includes('/check-runs?')
    ? { ok: true, json: async () => ({ check_runs: [check] }) }
    : { ok: true, url: String(url).split('?')[0], arrayBuffer: async () => Buffer.from('stale') };
  await assert.rejects(waitForProduction({
    fetcher, repo: 'padiem-ai/lovetree-4.0', sha: 'b'.repeat(40), token: 'test',
    deadlineMs: 20, intervalMs: 10, now: () => clock, pause: async ms => { clock += ms; },
  }), /published SHA-256 differs/);
});
