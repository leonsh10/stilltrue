'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');
const {compare} = require('../compare.js');
const {check} = require('../docs/checks.js');
const {gitInventory,resolveCommit} = require('../git-inventory.js');
const {scan} = require('../scan.js');

const report = body=>check({files:[],docs:{'AGENTS.md':body}});
const change = (a,b)=>compare(report(a),report(b),'HEAD');
const main = path.resolve(__dirname,'..','cli.js');
const action = path.resolve(__dirname,'..','action.js');

function repo(t, files) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(),'stilltrue git '));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const write = (file,body)=>{
    const name=path.join(cwd,file);
    fs.mkdirSync(path.dirname(name),{recursive:true});
    fs.writeFileSync(name,body);
  };
  const git=(...args)=>cp.execFileSync('git',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  git('init','-q');
  for (const [name,body] of Object.entries(files)) write(name,body);
  git('add','-f','.');
  git('-c','user.name=Local test','-c','user.email=tests@example.invalid',
    '-c','commit.gpgSign=false','-c','core.hooksPath=no-hooks','commit','-qm','Base');
  const exec=(entry,args,env={})=>cp.spawnSync(process.execPath,[entry,...args],{cwd,encoding:'utf8',env:{...process.env,...env}});
  return {cwd,write,git,cli:(...args)=>exec(main,args),action:env=>exec(action,[],env)};
}

test('the three confidence levels have separate counts and correct reasons',()=>{
  const result=report('[doc](guide.md) `types.ts` Create `notes.json`');
  assert.deepEqual(result.results.map(h=>[h.status,h.confidence]),[['error','high'],['review','medium'],['info','low']]);
  assert.deepEqual(result.counts,{pass:0,error:1,review:1,info:1});
});

test('new duplicate occurrences are not hidden by an old one',()=>{
  const r=change('[a](dead.md)','\n[a](dead.md)\n[b](dead.md)');
  assert.deepEqual(r.results.map(h=>h.change),['existing','new']);
  assert.equal(r.comparison.counts.error,1);
});

test('an explicit link replacing ambiguous text escalates to a new error',()=>{
  assert.equal(change('`job.ts`','[job](job.ts)').comparison.counts.error,1);
  assert.equal(change('[job](job.ts)','`job.ts`').comparison.introduced,0);
});

test('a reorder preserves the right severity and does not mutate the source',()=>{
  const old = report('[x](x.ts) `x.ts`'), now=report('`x.ts` [x](x.ts)');
  assert.equal(compare(old,now,'v1').comparison.existing,2);
  assert.equal(now.results[0].change,undefined);
});

test('identical references in different docs are independent',()=>{
  const current=check({files:[],docs:{'README.md':'[old](old.md)'}});
  assert.equal(compare(report('[old](old.md)'),current,'v1').comparison.introduced,1);
});

test('line movement and corrected links never block, new links do',t=>{
  const r=repo(t,{'README.md':'[old](old.md)\n[fixed](fixed.md)'});
  r.write('README.md','title\n\n[old](old.md)');
  const out=r.cli('--base','HEAD','--json');
  assert.equal(out.status,0,out.stderr);
  const j=JSON.parse(out.stdout);
  assert.equal(j.comparison.base,r.git('rev-parse','HEAD'));
  assert.equal(j.comparison.existing,1);
  assert.equal(j.comparison.unmatchedPrevious,1);
  assert.equal(j.counts.error,1);
  assert.equal(r.cli().status,1);
  r.write('README.md','[old](old.md)\n[new](new.md)');
  const bad=r.cli('--base','HEAD');
  assert.equal(bad.status,1);
  assert.match(bad.stdout,/new.md/);
  assert.doesNotMatch(bad.stdout,/old.md/);
  assert.match(r.cli('--base','HEAD','--all').stdout,/existing.*old.md/);
});

test('removing a target or a script breaks unchanged instructions',t=>{
  const r=repo(t,{'AGENTS.md':'[guide](guide.md)\n`npm run docs`','guide.md':'ok',
    'package.json':'{"scripts":{"docs":"x"}}'});
  fs.unlinkSync(path.join(r.cwd,'guide.md'));
  r.write('package.json','{}');
  const out=r.cli('--json','--base','HEAD');
  assert.equal(out.status,1);
  assert.equal(JSON.parse(out.stdout).comparison.counts.error,2);
  assert.equal(fs.existsSync(path.join(r.cwd,'guide.md')),false);
});

test('unavailable base, duplicate option and incompatible modes fail closed',t=>{
  const r=repo(t,{'README.md':''});
  for(const args of [['--base'],['--base','--json'],['--base','no-such-branch'],['--base','HEAD','--example'],
    ['--base','HEAD','--base','HEAD'],['--base','HEAD:README.md']]) {
    assert.equal(r.cli(...args).status,2);
  }
});

test('strict mode only gates new reviews and never gates info',t=>{
  const r=repo(t,{'README.md':'`old.ts`'});
  r.write('README.md','`old.ts` Create `new.ts`');
  assert.equal(r.cli('--base','HEAD','--strict').status,0);
  r.write('README.md','`old.ts` `new.ts`');
  assert.equal(r.cli('--base','HEAD').status,0);
  assert.equal(r.cli('--base','HEAD','--strict').status,1);
});

test('action scopes the Git snapshot to the chosen directory and annotates only new findings',t=>{
  const r=repo(t,{'README.md':'[out](x.md)','work space/README.md':'[old](a.md)'});
  r.write('work space/README.md','[old](a.md)\n[new](b.md)\nCreate `generated.md`');
  const out=r.action({INPUT_BASE:'HEAD',INPUT_DIRECTORY:'work space',INPUT_STRICT:'false'});
  assert.equal(out.status,1,out.stderr);
  assert.match(out.stdout,/::error file=work space\/README.md,line=2/);
  assert.match(out.stdout,/1 existing/);
  assert.doesNotMatch(out.stdout,/a\.md|generated\.md|x\.md/);
});

test('Git inventory and filesystem agree for Unicode, manifests, pins, and ignored entries',t=>{
  const r=repo(t,{'café/AGENTS.md':'Use Node 18.\n`npm test` [x](missing.md)','café/package.json':'{"scripts":{"test":"a"}}',
    'café/.nvmrc':'22','dist/README.md':'[x](other.md)','fixtures/no-doc/package.json':'bad',
    'README.md':'[example](caf%C3%A9/AGENTS.md)'});
  const gitReport=check(gitInventory(r.cwd,resolveCommit(r.cwd,'HEAD')));
  assert.deepEqual(gitReport.counts,scan(r.cwd).counts);
  assert.equal(gitReport.documents,2);
});

test('bad base manifest governing a document never becomes an empty baseline',t=>{
  const r=repo(t,{'README.md':'hello','package.json':'{'});
  r.write('package.json','{}');
  assert.equal(r.cli('--base','HEAD').status,2);
});

test('ignored trees do not load manifests, scan docs or conceal neighboring problems',t=>{
  const r=repo(t,{'.stilltrue.json':'{"ignore":["**/fixtures/**","examples/**"]}',
    'app/fixtures/package.json':'{', 'app/fixtures/AGENTS.md':'[x](x.md)',
    'examples/README.md':'[x](x.md)','example/README.md':'[bad](bad.md)'});
  const out=r.cli('--json');
  assert.equal(out.status,1);
  const data=JSON.parse(out.stdout);
  assert.equal(data.documents,1);
  assert.equal(data.results[0].file,'example/README.md');
  assert.equal(r.cli('--base','HEAD').status,0);
});

test('the base policy governs both sides of a comparison',t=>{
  const r=repo(t,{'app/.stilltrue.json':'{"ignore":["ignored/**"]}','app/README.md':'ok',
    'app/ignored/README.md':'[x](broken.md)'});
  r.write('app/.stilltrue.json','{"ignore":["README.md"],"failOn":"none"}');
  r.write('app/README.md','[new](missing.md)');
  const out=r.cli('app','--base','HEAD','--json');
  assert.equal(out.status,1,out.stderr);
  const data=JSON.parse(out.stdout);
  assert.equal(data.policy.source,'base');
  assert.equal(data.comparison.counts.error,1);
  assert.equal(data.results[0].file,'README.md');
  assert.equal(data.documents,1);
});

test('advisory mode keeps the findings and explicitly requested strict mode wins',t=>{
  const r=repo(t,{'.stilltrue.json':'{"failOn":"none"}','README.md':'[x](missing.md)'});
  assert.equal(r.cli().status,0);
  assert.equal(r.cli('--strict').status,1);
  assert.equal(r.cli('--fail-on','high').status,1);
  const output=r.action({INPUT_DIRECTORY:'.',INPUT_FAIL_ON:'none'});
  assert.equal(output.status,0);
  assert.match(output.stdout,/::warning .*missing.md/);
  assert.doesNotMatch(output.stdout,/::error/);
});

test('medium threshold gates reviews, never info',t=>{
  const r=repo(t,{'.stilltrue.json':'{"failOn":"medium"}','README.md':'`short.ts`'});
  assert.equal(r.cli().status,1);
  assert.equal(r.cli('--fail-on','high').status,0);
  assert.equal(r.cli('--strict','--fail-on','none').status,2);
  r.write('README.md','Create `settings.json`');
  assert.equal(r.cli().status,0);
});

test('malformed or non-file configuration fails closed',t=>{
  const r=repo(t,{'.stilltrue.json':'{"ignore":true}','README.md':'hello'});
  assert.equal(r.cli().status,2);
  r.write('.stilltrue.json','{}');
  assert.equal(r.cli('--base','HEAD').status,2);
  r.write('.stilltrue.json',' '.repeat(65537));
  assert.equal(r.cli().status,2);
});

test('workspace root script does not conceal a proven local script deletion',t=>{
  const r=repo(t,{'package.json':'{"workspaces":["apps/*"],"scripts":{"check":"root"}}',
    'apps/ui/package.json':'{"scripts":{"check":"local"}}','apps/ui/AGENTS.md':'`npm run check`'});
  r.write('apps/ui/package.json','{}');
  assert.equal(r.cli().status,0);
  const out=r.cli('--base','HEAD','--json');
  assert.equal(out.status,1);
  const j=JSON.parse(out.stdout);
  assert.deepEqual(j.counts,{pass:0,error:1,review:0,info:0});
  assert.equal(j.comparison.counts.error,1);
  assert.equal(j.results[0].title,'Local script removed');
});
