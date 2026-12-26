'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {check} = require('../docs/checks.js');

function scan(body, scripts = {}, manager = 'pnpm') {
  return check({
    docs: {'AGENTS.md': body},
    files: ['package.json', 'cli.js'],
    packages: {'package.json': {packageManager: manager + '@10.0.0', scripts}},
  }).results;
}

test('a bare Node.js mention is not a missing file, regardless of capitalization', () => {
  for (const name of ['Node.js', 'node.js', 'NODE.JS']) {
    assert.deepEqual(scan('Use `' + name + '` to run the CLI.'), []);
  }
});

test('explicit paths and Markdown links still identify files named Node.js', () => {
  const hits = scan('`Node.js` `./Node.js` `src/node.js` [module](Node.js) `cli.js` `missing.js`');
  assert.deepEqual(hits.map(h => [h.value, h.status]), [
    ['./Node.js', 'error'], ['src/node.js', 'review'], ['Node.js', 'error'],
    ['cli.js', 'pass'], ['missing.js', 'review']
  ]);
});

test('pnpm dev fails when dev is missing and points to the right line', () => {
  const [manager, script] = scan('# Setup\nRun `pnpm dev`.', {test: 'node --test'});
  assert.equal(manager.status, 'pass');
  assert.equal(script.rule, 'script');
  assert.equal(script.status, 'error');
  assert.equal(script.line, 2);
  assert.equal(script.value, 'pnpm dev');
  assert.match(script.title, /dev/);
});

test('short and explicit forms agree for both missing and present scripts', () => {
  for (const scripts of [{}, {dev: 'vite'}]) {
    const statuses = text => scan(text, scripts).map(h => [h.rule, h.status]);
    assert.deepEqual(statuses('`pnpm dev --port 4000`'), statuses('`pnpm run dev --port 4000`'));
  }
});

test('common shorthand works inside shell blocks, including scoped names and flags', () => {
  const hits = scan('```sh\n$ pnpm build && pnpm lint:ci\npnpm dev --host\n```',
    {build: 'tsc', dev: 'vite'}).filter(h => h.rule === 'script');
  assert.deepEqual(hits.map(h => [h.line, h.status]), [[2,'pass'],[2,'error'],[3,'pass']]);
});

test('pnpm built-ins and arbitrary binaries do not generate missing script errors', () => {
  for (const command of ['add vite', 'exec eslint', 'dlx example', 'list', 'install', 'why vite',
    'vite', 'tsc --noEmit', 'devtools', '--filter ui dev', 'run', 'config get store-dir']) {
    assert.equal(scan('`pnpm ' + command + '`').some(h => h.rule === 'script'), false, command);
  }
});

test('a workspace or directory override is not checked against the root scripts', () => {
  for (const args of ['--filter ui','--dir=apps/site','-C apps/site','-w']) {
    assert.equal(scan('`pnpm dev ' + args + '`').some(h => h.rule === 'script'), false);
  }
});

test('manager suggestions keep shorthand runnable under npm', () => {
  const [manager, script] = scan('`pnpm dev --port 4000`', {dev:'vite'}, 'npm');
  assert.equal(manager.status, 'review');
  assert.equal(manager.fix, 'npm run dev --port 4000');
  assert.equal(script.status, 'pass');
  assert.deepEqual(scan('`' + manager.fix + '`', {dev:'vite'}, 'npm').map(h => h.status), ['pass','pass']);
});

test('shorthand is checked in the nearest package without relying on a lockfile', () => {
  const hits = check({
    docs: {'app/AGENTS.md':'Run `pnpm dev`.'}, files: [],
    packages: {'package.json':{scripts:{dev:'vite'}}, 'app/package.json':{scripts:{}}}
  }).results;
  assert.equal(hits.length,1);
  assert.equal(hits[0].status,'error');
  assert.match(hits[0].evidence,/app\/package.json/);
});

test('npm dev does not become an alias and a workspace root gets review severity', () => {
  assert.deepEqual(scan('`npm dev`'), []);
  const report = check({docs:{'README.md':'`pnpm dev`'},files:[],
    packages:{'package.json':{workspaces:['packages/*']}}});
  assert.equal(report.counts.review,1);
  assert.equal(report.counts.error,0);
});
