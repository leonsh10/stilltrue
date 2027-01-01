'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {check} = require('../docs/checks.js');
const {compare} = require('../docs/compare.js');

function scan(text, options = {}) {
  const {local = {scripts:{test:'unit'}}, root = {scripts:{build:'compile'}}, files = []} = options;
  return check({
    docs:{'app/README.md':text},
    packages:{'package.json':root, 'app/package.json':local},
    files:['package.json','app','app/package.json','app/README.md',...files]
  });
}
const statuses = (...args) => scan(...args).results.map(h => h.status);
const table = '| From | Command |\n| :--- | ---: |\n';

test('a table checks each command where the row says to run it', () => {
  const report = scan(table +
    '| repo root | `npm run build` |\n| `app` | `bun run test` |\n| app | `bun run build` |',
    {root:{packageManager:'npm@11',scripts:{build:'make'}},
      local:{packageManager:'bun@1',scripts:{test:'unit'}}});
  assert.deepEqual(report.results.map(h=>h.status),['pass','pass','pass','pass','pass','error']);
  assert.equal(report.results[1].manifest,'package.json');
  assert.equal(report.results[5].manifest,'app/package.json');
});

test('a table can put the working directory last and omit outer pipes', () => {
  const [hit] = scan('Command | CWD\n--- | ---\n`npm run build` | .').results;
  assert.equal(hit.manifest,'package.json');
  assert.equal(hit.status,'pass');
});

test('an unavailable directory in a table is never proof of a missing script', () => {
  for (const dir of ['not-indexed','../outside','', 'your package']) {
    const [hit] = scan(table + '| '+dir+' | `npm run build` |').results;
    assert.equal(hit.status,'review');
    assert.equal(hit.rule,'working-directory');
    assert.equal(hit.fix,undefined);
  }
});

test('table context ends at blank lines and does not reinterpret unrelated columns', () => {
  assert.deepEqual(statuses(table+'| repo root | `npm run build` |\n\n| repo root | `npm run build` |'),
    ['pass','error']);
  assert.deepEqual(statuses('| Owner | Command |\n| --- | --- |\n| repo root | `npm run build` |'),['error']);
});

test('an explicit package row still catches a missing local script in a workspace', () => {
  assert.deepEqual(statuses(table+'| app | `npm run build` |',{files:['pnpm-workspace.yaml']}),['error']);
});

test('negative instructions do not suppress the next command or link', () => {
  for (const intro of ['Do not run','Never use','Don’t execute',"Don't use",'There is deliberately **no']) {
    const report = scan(intro+' `npm run old`. Run `npm run new` and see [notes](gone.md).');
    assert.deepEqual(report.results.map(h=>h.value),['npm run new','gone.md']);
    assert.equal(report.counts.error,2);
  }
});

test('warnings about forgetting to run a command still check it', () => {
  assert.deepEqual(statuses('Do not forget to run `npm run gone`.\n```sh\nnpm run gone\n```'),['error','error']);
});

test('Bun can invoke a file that is absent from the scripts map', () => {
  const [hit] = scan('`bun run server.ts --port 3000`',{files:['app/server.ts']}).results;
  assert.equal(hit.rule,'path');
  assert.equal(hit.status,'pass');
  assert.equal(hit.evidence,'app/server.ts');
  assert.deepEqual(statuses('`bun run server.ts`',{files:['server.ts']}),['error']);
  assert.deepEqual(statuses('`npm run server.ts`',{files:['app/server.ts']}),['error']);
});

test('a Bun script with the same name takes precedence over a file', () => {
  const [hit] = scan('`bun run server.ts`',{files:['app/server.ts'],local:{scripts:{'server.ts':'build'}}}).results;
  assert.equal(hit.rule,'script');
  assert.equal(hit.status,'pass');
});

test('a root script which enters the package provides context, not proof of success', () => {
  const root = {scripts:{build:'compile', test:'cd ./app && npm test'}};
  assert.deepEqual(statuses('`npm run build` `npm run typo`',{root}),['review','error']);
  assert.deepEqual(statuses('`npm run build`',{root:{scripts:{build:'cd app2 && compile'}}}),['error']);
});

test('an explicit run in a package without a scripts map can refer to the root', () => {
  assert.deepEqual(statuses('`npm run build` `npm run typo`',{local:{}}),['review','error']);
  assert.deepEqual(statuses('`npm run build`',{local:{scripts:{}}}),['error']);
});

test('a previously working local command still breaks when the local script disappears', () => {
  const text = '`npm run build`';
  const before = scan(text,{local:{scripts:{build:'local'}}});
  const after = scan(text,{local:{}});
  assert.equal(compare(before,after,'base').comparison.counts.error,1);
});

test('a comma-separated list of outputs ends before a separate prerequisite', () => {
  assert.deepEqual(statuses('It creates `./one.js`, `./two.js`, and `./three.js` from `./input.js`.'),
    ['info','info','info','error']);
  assert.deepEqual(statuses('It writes `./one.js`, `./two.js`. See [three](./three.js).',
    {files:['app/one.js']}),['pass','info','error']);
});

test('placeholder paths are reviewable in prose and still blocking as links', () => {
  assert.deepEqual(statuses('Use `src/...js` or `path/to/app.js`. [Source](path/to/app.js)'),
    ['review','review','error']);
  assert.deepEqual(statuses('`path/to/app.js`',{files:['app/path/to/app.js']}),['pass']);
});
test('a nested link gets a usable relative correction with its query and anchor', () => {
  const options = {files:['CONTRIBUTING.md','app/guide here.md']};
  const text = '[guide](./CONTRIBUTING.md?plain=1#setup) [next](../guide%20here.md)';
  const [first,second] = scan(text,options).results;
  assert.equal(first.fix,'../CONTRIBUTING.md?plain=1#setup');
  assert.equal(second.fix,'guide%20here.md');
  assert.deepEqual(statuses(text.replace(first.value,first.fix).replace(second.value,second.fix),options),['pass','pass']);
});

test('a link missing a parent traversal keeps the directory suffix', () => {
  const [hit] = scan('[build](./ci/core.yml)',{files:['ci/core.yml']}).results;
  assert.equal(hit.fix,'../ci/core.yml');
});

test('unrelated basenames, duplicates and shorthand get no nested link suggestion', () => {
  for (const files of [['other/guide.md'],['guide.md','other/guide.md']]) {
    assert.equal(scan('[start](guide.md)',{files}).results[0].fix,undefined);
  }
  assert.equal(scan('`./guide.md`',{files:['guide.md']}).results[0].fix,undefined);
});
