'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {check} = require('../docs/checks.js');
const {snapshot,examples} = require('../docs/examples.js');
const sample = text => check(snapshot(examples[0],text));
const analyze = (body, options) => check({files:[], docs:{'README.md': body}, ...options}).results;

test('the playground and CLI example agree on lines and counts', () => {
  const report = check(snapshot(examples[0]));
  assert.deepEqual(report.counts,{pass:5,review:2,error:1,info:0});
  assert.deepEqual(report.results.filter(r => r.fix).map(r => r.line),[4,5,12]);
});
test('the suggested edits repair the checkout instructions', () => {
  let body = examples[0].body;
  for (const hit of sample(body).results) if (hit.fix) body = body.replace(hit.value,hit.fix);
  assert.deepEqual(sample(body).counts,{pass:8,review:0,error:0,info:0});
});
test('the design system needs a human to pick the new script', () => {
  const hits = check(snapshot(examples[1])).results;
  assert.equal(hits.find(r => r.rule === 'script' && r.status === 'error').fix,undefined);
});
test('release notes match', () => {
  assert.deepEqual(check(snapshot(examples[2])).counts,{pass:5,review:0,error:0,info:0});
});
test('only links and explicit inline code, never plain prose', () => {
  assert.equal(analyze('Read src/a.js, then [docs](https://example.org) or [next](#next).').length,0);
});
test('markdown anchors and encoded paths', () => {
  assert.equal(analyze('[link](./a%20b.md#two)',{files:['a b.md']})[0].status,'pass');
});
test('relative links are resolved from the document', () => {
  const hits = analyze('',{docs:{'docs/README.md':'[a](../a.ts) [b](b.ts) `src/test.ts`'},files:['a.ts','b.ts','src/test.ts']});
  assert.deepEqual(hits.map(r => r.status),['pass','error','pass']);
});
test('out-of-tree paths and ignored entries are skipped', () => {
  assert.deepEqual(analyze('[a](../../a.js) `dist/out.js` [d](//example.com)',{ignored:['dist']}),[]);
});
test('no suggestion when two paths share the same name', () => {
  const hit = analyze('`old/auth.ts`',{files:['v1/auth.ts','v2/auth.ts']})[0];
  assert.equal(hit.status,'review');
  assert.equal(hit.fix,undefined);
});
test('missing root file and POSIX path preserve CRLF line numbers', () => {
  const hits = analyze('One\r\n`cli.js`\r\n`./src/jobs.ts`');
  assert.deepEqual(hits.map(x=>x.line),[2,3]);
});
test('skip HTML comments and non-shell fences', () => {
  assert.equal(sample('<!-- `old.ts` -->\n<!--\n`a/b.js`\n-->\n~~~js\nnpm run fake\n~~~').results.length,0);
});
test('scan shell chains but stop when the working directory changes', () => {
  const result = sample('```bash\n$ pnpm test && pnpm run missing\ncd api && npm run local\nnpm test\n```');
  assert.deepEqual(result.counts,{pass:3,review:0,error:1,info:0});
});
test('explicit packageManager takes precedence over an old lockfile', () => {
  const data = snapshot(examples[0],'`pnpm run lint`');
  data.files.push('yarn.lock');
  assert.deepEqual(check(data).counts,{pass:2,review:0,error:0,info:0});
});
test('two different lockfiles are ambiguous', () => {
  const hit = analyze('`npm ci`',{files:['yarn.lock','package-lock.json']})[0];
  assert.equal(hit.status,'review');
  assert.equal(hit.fix,undefined);
});
test('a nested manifest owns scripts but can inherit the root manager', () => {
  const hits = analyze('',{files:['pnpm-lock.yaml'],packages:{
    'package.json': {scripts:{wrong:'node a'}}, 'app/package.json': {scripts:{right:'node b'}}
  },docs:{'app/AGENTS.md':'`pnpm run right` `pnpm run wrong`'}});
  assert.deepEqual(hits.map(r=>r.status),['pass','pass','pass','error']);
});
test('a runtime pin is a review item, never a hard error', () => {
  for (const s of ['Use Node 18.', 'Requires Node.js v16','Install Node 20']) {
    assert.equal(sample(s).results[0].status,'review');
  }
});
test('do not treat minimums or ranges as exact pins', () => {
  assert.deepEqual(sample('Use Node 18 or higher.').results,[]);
  assert.deepEqual(sample('Use Node 22+').results,[]);
  assert.deepEqual(sample('Requires Node 18.x').results,[]);
});
test('missing metadata never produces invented checks', () => {
  assert.equal(analyze('Use Node 20. `npm run test`').length,0);
});
test('unsupported workspace flags do not check root scripts', () => {
  assert.equal(sample('`pnpm run custom --filter ui`').counts.error,0);
});
test('an inherited Object method is not a script', () => {
  assert.equal(sample('`pnpm run constructor`').counts.error,1);
});
