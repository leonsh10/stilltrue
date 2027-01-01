'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {verifyFixtures,evaluate} = require('../benchmark/reproduce.js');
const {experiment} = require('../benchmark/controls.js');
const {measure} = require('../benchmark/field.js');
const previous = {...require('../benchmark/fixtures/previous/checks.js'), ...require('../benchmark/fixtures/previous/compare.js')};
const current = {...require('../docs/checks.js'), ...require('../compare.js')};
const head = {docs:{'AGENTS.md':'[broken](missing.md)'},files:['AGENTS.md','package.json','pnpm-workspace.yaml'],
  packages:{'package.json':{scripts:{check:'noop'}}}};

test('the field run verifies nested link suggestions without rewriting its snapshot',()=>{
  const snapshot = {...head,repo:'demo/app',sha:'abc',skipped:[],
    files:[...head.files,'guide.md','app','app/README.md'],
    docs:{'app/README.md':'[guide](guide.md)'}};
  const result = measure(snapshot);
  assert.equal(result.suggestions,1);
  assert.equal(result.after,1);
  assert.equal(result.controls,8);
  assert.equal(snapshot.docs['app/README.md'],'[guide](guide.md)');
  assert.throws(()=>measure({...snapshot,skipped:['app/package.json']}),assert.AssertionError);
});

test('the archived checker reproduces the original workspace miss',()=>{
  verifyFixtures();
  const failures = engine => experiment(head,'demo','abc',engine.check,engine.compare)
    .filter(t=>!t.ok).map(t=>t.scenario);
  assert.deepEqual(failures(previous),['removed script']);
  assert.deepEqual(failures(current),[]);
});

test('a paired snapshot scores both versions and rejects the wrong pin',t=>{
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'reproduce-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const pin = {repo:'demo/app',sha:'abc'};
  fs.writeFileSync(path.join(dir,'demo--app.json'),JSON.stringify({...pin,head}));
  const run = p=>evaluate([p],[],dir,[previous,current],true);
  const result = run(pin);
  assert.equal(result.documents,1);
  assert.equal(result.previous.controls,7);
  assert.equal(result.current.controls,8);
  assert.equal(result.current.blocking,1);
  assert.throws(()=>run({...pin,sha:'other'}),assert.AssertionError);
});
