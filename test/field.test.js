'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {check} = require('../docs/checks.js');

function run(body, options = {}) {
  return check({
    docs: {'pkg/docs/README.md': body},
    files: ['pnpm-workspace.yaml', 'pkg/src/info.ts', 'pkg/docs/ok.md', '.github/policy.md'],
    packages: {
      'package.json': {packageManager:'pnpm@10', scripts:{build:'tsc'}},
      'pkg/package.json': {packageManager:'npm@10', scripts:{dev:'run-dev'}}
    },
    ...options
  }).results;
}

test('abbreviated labels do not create extra path or script checks', () => {
  const hits = run('[`info.ts`](../src/info.ts) [`npm run fake`](ok.md)');
  assert.deepEqual(hits.map(r => [r.value, r.status]), [['../src/info.ts','pass'],['ok.md','pass']]);
});

test('a broken link is still blocking even if its label or a suffix exists', () => {
  const hits = run('[`ok.md`](src/info.ts) [`old.ts`](old.ts)');
  assert.deepEqual(hits.map(r => [r.value,r.status]), [['src/info.ts','error'],['old.ts','error']]);
});

test('a linked code label never consumes independent code on the same line', () => {
  const hits = run('`first.ts` and [`short.ts`](ok.md), then `last.ts`');
  assert.deepEqual(hits.map(r=>r.status), ['review','pass','review']);
});

test('prose paths may be relative to the nearest package or a hidden root directory', () => {
  assert.deepEqual(run('`src/info.ts` `.github/policy.md`').map(r=>r.evidence),
    ['pkg/src/info.ts','.github/policy.md']);
});

test('explicit relative paths never fall back to a package root', () => {
  assert.deepEqual(run('`./src/info.ts` `../src/info.ts`').map(r=>r.status), ['error','pass']);
});

test('ambiguous shortened names need review, not an automatic rewrite', () => {
  for (const files of [['src/button.ts'],['a/button.ts','b/button.ts']]) {
    const [short, explicit, stale] = run('`button.ts` `./button.ts` `old/button.ts`', {files});
    assert.equal(short.status,'review');
    assert.equal(short.fix,undefined);
    assert.equal(explicit.status,'error');
    assert.equal(stale.status,files.length===1?'error':'review');
  }
});

test('suffix examples, ellipses, and untracked output are not checkout instructions', () => {
  assert.deepEqual(run('`.test.ts` `.int.test.ts` `.d.ts` `web/.../page.ts` `pkg/dist/` `node_modules/a/index.js` [placeholder](...)').map(h=>h.status),['info','info']);
  assert.equal(run('[compiled](dist/main.js)')[0].status,'error');
  assert.equal(run('`types.d.ts`')[0].status,'review');
});

test('MIME examples do not look like JSON paths', () => {
  assert.deepEqual(run('Content-Type: `application/x-amz-json-1.1`'),[]);
  assert.equal(run('`application/config.json`')[0].status,'review');
});

test('consumer install snippets do not conflict with the development lockfile', () => {
  assert.deepEqual(run('`pnpm install example` `pnpm i -D example` `npm i -g @org/tool` `npm install -S example`'),[]);
  assert.deepEqual(run('`pnpm install` `npm ci` `pnpm i --frozen-lockfile`').map(r=>r.status),['review','pass','review']);
});

test('an explicit root instruction chooses the correct manifest and manager', () => {
  const hits = run('From the repository root, run `pnpm build`.\nRun `npm run dev`.');
  assert.deepEqual(hits.map(h=>h.status),['pass','pass','pass','pass']);
  assert.match(hits[1].evidence,/^package.json/);
  assert.match(hits[3].evidence,/^pkg\/package.json/);
});

test('the root introduction only applies to the following code block', () => {
  const hits = run('Run from the project root:\n\n```sh\npnpm build\n```\n```sh\nnpm run dev\n```');
  assert.deepEqual(hits.map(h=>h.status),['pass','pass','pass','pass']);
});

test('pnpm workspace root and inherited script names are ambiguous, local typos still fail', () => {
  assert.equal(run('`pnpm dev`',{docs:{'AGENTS.md':'`pnpm dev`'}}).at(-1).status,'review');
  const hits = run('`npm run build` `npm run bbuild`').filter(h=>h.rule==='script');
  assert.deepEqual(hits.map(h=>h.status),['review','error']);
});

test('Bun working-directory flags cannot become a script name', () => {
  assert.deepEqual(run('`bun run --cwd packages/data sync` `bun run sync --cwd packages/data`'),[]);
});

test('file naming conventions are examples until the next heading', () => {
  const hits = run('## File naming conventions\n`kebab-case.ts` [link](broken.ts)\n## Files\n`missing.ts`');
  assert.deepEqual(hits.map(h=>h.value),['broken.ts','missing.ts']);
});

test('local env files can be untracked but an example template should exist', () => {
  const hits = run('`app/.env` `app/.env.local` `app/.env.example` [template](.env.example)');
  assert.deepEqual(hits.map(h=>h.status),['info','info','review','error']);
});

test('a new file can be absent, a separate prerequisite on the same line still fails', () => {
  const hits = run('Create a new `settings.json` based on `missing.json`.\nSee [source](settings.json).');
  assert.deepEqual(hits.map(h=>h.status),['info','review','error']);
});

test('link placeholders are informational unless the file really exists', () => {
  assert.equal(run('[issue](URL)')[0].status,'info');
  assert.equal(run('[issue](URL)',{files:['pkg/docs/URL']})[0].status,'pass');
});
