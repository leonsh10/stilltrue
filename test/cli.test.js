'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const {spawnSync} = require('node:child_process');
const {scan} = require('../scan.js');

function project(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'stilltrue test '));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  for (const [name,body] of Object.entries(files)) {
    const file = path.join(root,name);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,body);
  }
  return root;
}
function run(cwd,args=[],env={}) {
  const entry = path.resolve(__dirname,'..',env.INPUT_DIRECTORY ? 'action.js' : 'cli.js');
  return spawnSync(process.execPath,[entry,...args],{cwd,encoding:'utf8',env:{...process.env,...env}});
}

test('all supported docs are discovered, dependency trees skipped', t => {
  const root = project(t,{'AGENTS.md':'','src/AGENTS.override.md':'','CLAUDE.md':'','GEMINI.md':'',
    '.github/copilot-instructions.md':'','a/SKILL.md':'','Readme.md':'','node_modules/x/README.md':'`a.ts`',
    'dist/README.md':'`b.ts`','unrelated.md':'`z.ts`'});
  const result = scan(root);
  assert.equal(result.documents,7);
  assert.equal(result.results.length,0);
});
test('JSON reports the exact line, script, and file without changing content', t => {
  const root = project(t,{'AGENTS.md':'# Test\n`npm run lint`','package.json':'{}'});
  const before = fs.readFileSync(path.join(root,'AGENTS.md'));
  const out = run(root,['--json']);
  assert.equal(out.status,1);
  const hit = JSON.parse(out.stdout).results[0];
  assert.deepEqual([hit.file,hit.line,hit.rule],['AGENTS.md',2,'script']);
  assert.deepEqual(fs.readFileSync(path.join(root,'AGENTS.md')),before);
});
test('commands in repository files are never executed', t => {
  const root = project(t,{'README.md':'`npm test`','package.json':JSON.stringify({scripts:{test:'node create.js'}}),
    'create.js':"require('node:fs').writeFileSync('side-effect','ran')"});
  assert.equal(run(root).status,0);
  assert.equal(fs.existsSync(path.join(root,'side-effect')),false);
});
test('warning policy and strict exit status', t => {
  const root = project(t,{'CLAUDE.md':'Use Node 18.','.nvmrc':'22'});
  assert.equal(run(root).status,0);
  assert.equal(run(root,['--strict']).status,1);
});
test('a demo exits successfully while showing expected issues', t => {
  const root = project(t,{'package.json':'malformed'});
  const out = run(root,['--example','--json']);
  assert.equal(out.status,0);
  assert.equal(JSON.parse(out.stdout).counts.error,1);
});
test('usage and unreadable inputs exit 2', t => {
  const root = project(t,{'package.json':'not json'});
  for (const args of [[],['no-such-dir'],['--unknown'],['--github','--json']]) {
    assert.equal(run(root,args).status,2);
  }
  assert.equal(run(root,['--help']).status,0);
});
test('a directory with no references is reported honestly', t => {
  const out = run(project(t,{}));
  assert.match(out.stdout,/Nothing was verified/);
});
test('a real checkout can mention Node.js and run a declared pnpm dev script', t => {
  const root = project(t, {
    'AGENTS.md':'Use `Node.js` to run the CLI.\nStart with `pnpm dev`.',
    'package.json': JSON.stringify({scripts:{dev:'vite'}})
  });
  const out = run(root,['--strict','--json']);
  assert.equal(out.status,0);
  assert.deepEqual(JSON.parse(out.stdout).counts,{pass:1,review:0,error:0,info:0});
});
test('the action annotates only the missing dev script in a mixed instruction file', t => {
  const root = project(t, {
    'README.md':'Use `Node.js`.\n\n```bash\npnpm dev\n```',
    'package.json':'{"scripts":{"test":"node --test"}}'
  });
  const out = run(root,[],{INPUT_DIRECTORY:'.'});
  assert.equal(out.status,1);
  assert.match(out.stdout,/::error file=README.md,line=4,title=StillTrue script::.*dev/);
  assert.doesNotMatch(out.stdout,/Missing path/);
});
test('the action annotates paths relative to the checkout and escapes commas', t => {
  const root = project(t,{'a,b/README.md':'`./src/old.ts`'});
  const out = run(root,[],{INPUT_DIRECTORY:'a,b'});
  assert.equal(out.status,1);
  assert.match(out.stdout,/::error file=a%2Cb\/README.md,line=1/);
});
test('the action respects strict and rejects directories outside the checkout', t => {
  const root = project(t,{'CLAUDE.md':'Use Node 18.','.node-version':'22'});
  assert.equal(run(root,[],{INPUT_DIRECTORY:'.',INPUT_STRICT:'true'}).status,1);
  assert.equal(run(root,[],{INPUT_DIRECTORY:'..'}).status,2);
});
test('symlinked directories cannot send the scan outside the checkout', t => {
  const external = project(t,{'README.md':'`missing.ts`'});
  const root = project(t,{'README.md':'[link](other/README.md)'});
  fs.symlinkSync(external,path.join(root,'other'),process.platform === 'win32' ? 'junction':'dir');
  assert.equal(scan(root).documents,1);
  assert.equal(scan(root).results.length,0);
});

test('malformed package fixtures without documents do not stop the checkout scan', t => {
  const root = project(t, {'README.md':'`npm test`','package.json':'{"scripts":{"test":"ok"}}',
    'tests/broken/package.json':'{', 'other/fixtures/package.json':'[]'});
  assert.equal(scan(root).counts.pass,1);
});

test('a malformed manifest governing a nested document remains a read error', t => {
  const root = project(t, {'README.md':'','app/package.json':'[]','app/docs/AGENTS.md':'`npm test`'});
  assert.throws(()=>scan(root), /Invalid manifest in app\/package.json/);
});
