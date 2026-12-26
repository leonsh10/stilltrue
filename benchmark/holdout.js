'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const projects = require('./holdout.json');
const {check} = require('../docs/checks.js');
const {compare} = require('../compare.js');
const cache = path.resolve(process.argv[2] || path.join(require('node:os').tmpdir(),'stilltrue-30'));
const output = path.join(cache,'report');
fs.mkdirSync(output,{recursive:true});
const digest = value=>crypto.createHash('sha256').update(value).digest('hex');
const freeze = path.join(cache,'freeze.json');
if (fs.existsSync(freeze)) {
  const {locks} = JSON.parse(fs.readFileSync(freeze));
  for(const [file,expected] of Object.entries(locks)) {
    assert.equal(digest(fs.readFileSync(path.join(__dirname,'..',file))),expected,'Version changed: '+file);
  }
}
// Optional comparison with the exact local pre-confidence version, supplied by the reviewer.
const old = process.argv[3] ? require(path.resolve(process.argv[3])).check : null;
const rows=[], alerts=[], trials=[];
function experiment(snapshot,repo,sha) {
  const file='stilltrue-control/AGENTS.md';
  assert(!snapshot.files.includes('stilltrue-control'));
  const body='[guide](guide.md)\n[legacy](legacy.md)\nRun `npm run check`\n';
  const setup={
    ...snapshot,
    files:[...snapshot.files,'stilltrue-control',file,'stilltrue-control/package.json','stilltrue-control/guide.md'],
    docs:{...snapshot.docs,[file]:body},
    packages:{...snapshot.packages,'stilltrue-control/package.json':{scripts:{check:'noop'},packageManager:'npm@10'}}
  };
  const pivot=check(setup);
  const variants=[
    ['line shift','\n\n'+body,{},[0,0,0]],
    ['new link',body+'[bad](unknown.md)',{},[1,0,0]],
    ['duplicate',body+'[again](legacy.md)',{},[1,0,0]],
    ['deleted target',body,{files:setup.files.filter(p=>p!=='stilltrue-control/guide.md')},[1,0,0]],
    ['removed script',body,{packages:{...setup.packages,'stilltrue-control/package.json':{scripts:{},packageManager:'npm@10'}}},[1,0,0]],
    ['shorthand',body+'`short.ts`',{},[0,1,0]],
    ['generated output',body+'Create `notes.json`',{},[0,0,1]],
    ['repair',body.replace('legacy.md','guide.md'),{},[0,0,0]]
  ];
  for(const [scenario,text,patch,expected] of variants) {
    const current=check({...setup,...patch,docs:{...setup.docs,[file]:text}});
    const {counts}=compare(pivot,current,sha).comparison;
    const observed=[counts.error,counts.review,counts.info];
    trials.push({repo,scenario,expected,observed,ok:observed.every((n,i)=>n===expected[i])});
  }
}
for(const {repo,sha} of projects) {
  const saved=JSON.parse(fs.readFileSync(path.join(cache,repo.replace('/','--')+'.json')));
  assert.equal(saved.sha,sha);
  assert.equal(saved.repo,repo);
  const {parent,base,head}=saved;
  const scan=check(head), prev=check(base), earlier=old?.(head);
  const delta=compare(prev,scan,parent);
  const docs=Object.keys(head.docs);
  const changedDocs=new Set([...docs,...Object.keys(base.docs)].filter(k=>base.docs[k]!==head.docs[k]));
  rows.push({repo,sha,parent,docs:docs.length,agentDocs:docs.filter(n=>!/(^|\/)README\.md$/i.test(n)).length,
    changedDocs:changedDocs.size,previous:earlier?.counts,current:scan.counts,delta:delta.comparison});
  for(const h of delta.results) {
    if (h.status==='pass') continue;
    const id=digest(JSON.stringify([repo,h.file,h.line,h.rule,h.value]));
    const url='https://github.com/'+repo+'/blob/'+sha+'/'+h.file.split('/').map(encodeURIComponent).join('/')+'#L'+h.line;
    alerts.push({id,repo,sha,url,...h});
  }
  experiment(head,repo,sha);
}
function aggregate(field) {
  const entries=rows.map(r=>field==='new'?r.delta.counts:r[field]);
  const sum=key=>entries.reduce((n,c)=>n+(c[key]||0),0);
  return {error:sum('error'),review:sum('review'),info:sum('info'),
    ...(field==='new'?{}:{pass:sum('pass'),zeroChecks:entries.filter(c=>!Object.values(c).some(Boolean)).length}),
    blocked:entries.filter(c=>c.error).length};
}
const summary={repos:rows.length,docs:rows.reduce((n,r)=>n+r.docs,0),agentDocs:rows.reduce((n,r)=>n+r.agentDocs,0),
  docsChanged:rows.reduce((n,r)=>n+r.changedDocs,0),reposWithDocEdits:rows.filter(r=>r.changedDocs).length,
  previous:old?aggregate('previous'):undefined,current:aggregate('current'),new:aggregate('new'),
  trials:trials.length,passed:trials.filter(t=>t.ok).length};
const distinct=[...new Map(alerts.map(h=>[h.id,h])).values()].sort((a,b)=>a.id<b.id?-1:1);
// Keep the original review panel stable when the severity of an alert changes.
const byId = new Map(distinct.map(h=>[h.id,h]));
const review = require('./holdout-review.json').map(({id})=>{
  assert(byId.has(id),'Previously reviewed finding disappeared: '+id);
  return byId.get(id);
});
for (const [file,data] of Object.entries({summary,rows,alerts,trials,review})) {
  fs.writeFileSync(path.join(output,file+'.json'),JSON.stringify(data,null,2)+'\n');
}
console.log(JSON.stringify(summary,null,2));
if (summary.trials!==summary.passed) process.exitCode=1;
