'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {verifyFixtures} = require('./reproduce.js');
const {experiment} = require('./controls.js');
const {compare} = require('../compare.js');
const {check, manifestPaths} = require('../docs/checks.js');
const rc = require('./fixtures/rc1/checks.js');
const pins = require('./field.json');

function measure(snapshot) {
  const {repo, sha, docs, skipped} = snapshot;
  const needed = manifestPaths(Object.keys(docs));
  for (const key of skipped) assert(key.endsWith('package.json') && !needed.has(key), key);
  const packages = Object.fromEntries(Object.entries(snapshot.packages).filter(([key])=>needed.has(key)));
  const input = {...snapshot, packages};
  const before = rc.check(input), after = check(input);
  const trials = experiment(input, repo, sha, check, compare);
  const suggestions = after.results.filter(h=>h.rule==='path' && h.file.includes('/') && h.fix);
  for (const h of suggestions) {
    // Exercise each proposed link in its original document without editing the checkout.
    const lines = docs[h.file].split('\n');
    const old = '](' + h.value + ')';
    assert(lines[h.line-1].includes(old));
    lines[h.line-1] = lines[h.line-1].replace(old, () => '](' + h.fix + ')');
    const revised = check({...input, docs:{[h.file]:lines.join('\n')}});
    assert(revised.results.some(x=>x.line===h.line && x.value===h.fix && x.status==='pass'));
  }
  return {projects:1, covered:Number(after.results.length>0), documents:after.documents,
    before:before.counts.error, after:after.counts.error, reviewBefore:before.counts.review,
    reviewAfter:after.counts.review, suggestions:suggestions.length, controls:trials.filter(t=>t.ok).length};
}

function run(folder) {
  verifyFixtures();
  const directory = path.resolve(folder);
  const relative = path.relative(path.resolve(__dirname,'..'),directory);
  assert(path.isAbsolute(relative) || relative==='..' || relative.startsWith('..'+path.sep),
    'Keep the benchmark cache outside the checkout.');
  const all = [...require('./projects.json'), ...require('./holdout.json'), ...pins];
  assert.equal(new Set(all.map(p=>p.repo.toLowerCase())).size,180);
  assert.equal(new Set(all.map(p=>p.sha)).size,180);
  execFileSync(process.execPath, [path.join(__dirname,'capture.js'),directory,'0','1','field'], {stdio:'inherit'});
  const totals = {development:{},validation:{}};
  for (const {repo,sha,split} of pins) {
    const snapshot = JSON.parse(fs.readFileSync(path.join(directory,repo.replace('/','--')+'.json')));
    assert.equal(snapshot.repo,repo);
    assert.equal(snapshot.sha,sha);
    const group = totals[split];
    for (const [k,v] of Object.entries(measure(snapshot))) group[k]=(group[k]||0)+v;
  }
  console.table(totals);
  assert.deepEqual(totals, {
    development:{projects:75, covered:70, documents:4278, before:377, after:322,
      reviewBefore:5440, reviewAfter:5432, suggestions:30, controls:600},
    validation:{projects:25, covered:24, documents:2056, before:183, after:183,
      reviewBefore:3467, reviewAfter:3447, suggestions:3, controls:200}
  });
}
if (require.main === module) {
  if (process.argv.length!==3) throw Error('Usage: node benchmark/field.js ../stilltrue-field');
  run(process.argv[2]);
}
module.exports = {measure};
