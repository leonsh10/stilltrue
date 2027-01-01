'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {execFileSync} = require('node:child_process');
const {manifestPaths} = require('../scan.js');
const {experiment} = require('./controls.js');
const manifest = require('./comparison.json');

const digest = data => createHash('sha256').update(data).digest('hex');
function verifyFixtures() {
  for (const [file,hash] of Object.entries(manifest.fixtures)) {
    const source = fs.readFileSync(path.join(__dirname,file),'utf8').replaceAll('\r\n','\n');
    assert.equal(digest(source),hash,'Historical fixture changed: '+file);
  }
}

function evaluate(pins, labels, cache, engines, paired) {
  const totals = engines.map(()=>({blocking:0,alerts:0,missing:0,context:0,controls:0}));
  const review = new Map(labels.map(item=>[item.id,item.assessment ?? item.label]));
  let documents = 0;
  for (const {repo,sha} of pins) {
    const saved = JSON.parse(fs.readFileSync(path.join(cache,repo.replace('/','--')+'.json')));
    assert.equal(saved.sha,sha);
    assert.equal(saved.repo,repo);
    const input = paired ? saved.head : saved;
    documents += Object.keys(input.docs).length;
    if (!paired) {
      const needed = manifestPaths(Object.keys(input.docs));
      for (const p of input.skipped) assert(!needed.has(p),'Missing manifest '+p);
      input.packages = Object.fromEntries(Object.entries(input.packages).filter(([p])=>needed.has(p)));
    }
    for (const [i,{check,compare}] of engines.entries()) {
      const t = totals[i];
      const {results,counts} = check(input);
      t.blocking += counts.error;
      t.alerts += counts.error + counts.review + counts.info;
      // A repeated link can appear more than once on a reviewed line.
      const seen = new Set();
      for (const h of results) {
        if (h.status !== 'error') continue;
        const id = digest(JSON.stringify([repo,h.file,h.line,h.rule,h.value]));
        if (seen.has(id)) continue;
        seen.add(id);
        const label = review.get(id);
        if (label === 'missing') t.missing++;
        if (label === 'context' || label === 'example') t.context++;
      }
      if (paired) {
        const trials = experiment(input,repo,sha,check,compare);
        assert.equal(trials.length,8);
        t.controls += trials.filter(t=>t.ok).length;
      }
    }
  }
  return {projects:pins.length,documents,previous:totals[0],current:totals[1]};
}

function run(dir) {
  verifyFixtures();
  const engines = [
    {...require('./fixtures/previous/checks.js'), ...require('./fixtures/previous/compare.js')},
    {...require('./fixtures/rc1/checks.js'), ...require('./fixtures/rc1/compare.js')}
  ];
  const first = path.join(dir,'first-50'), next = path.join(dir,'next-30');
  for (const [script,cache] of [['capture.js',first],['collect-holdout.js',next]]) {
    execFileSync(process.execPath,[path.join(__dirname,script),cache],{stdio:'inherit'});
  }
  const result = {
    first50:evaluate(require('./projects.json'),require('./review.json'),first,engines,false),
    next30:evaluate(require('./holdout.json'),require('./holdout-review.json'),next,engines,true)
  };
  const file = path.join(dir,'comparison.json');
  fs.writeFileSync(file,JSON.stringify(result,null,2)+'\n');
  const {first50:a,next30:b} = result;
  console.table(['previous','current'].map(version=>{
    const x = a[version], y = b[version];
    return {version, documents:a.documents+b.documents, blocking:x.blocking+y.blocking,
      alerts:x.alerts+y.alerts, missing:x.missing+y.missing, context:x.context+y.context,
      controls:y.controls+'/240'};
  }));
  console.log('Per-panel results saved to '+file);
  assert.deepEqual(result,manifest.expected,'Results differ from the published comparison');
}
if (require.main === module) {
  if (process.argv.length !== 3) throw Error('Usage: node benchmark/reproduce.js ../stilltrue-cache');
  const cache = path.resolve(process.argv[2]);
  const relative = path.relative(path.resolve(__dirname,'..'),cache);
  if (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..'+path.sep)) {
    throw Error('Use a cache outside this checkout.');
  }
  run(cache);
}
module.exports = {verifyFixtures,evaluate};
