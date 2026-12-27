'use strict';
const assert = require('node:assert/strict');
function experiment(snapshot,repo,sha,check,compare) {
  const trials = [];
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
  return trials;
}
module.exports = {experiment};
