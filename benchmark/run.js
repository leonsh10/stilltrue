'use strict';
// Compare both pure checkers over the same Git tree inventories. No third-party code runs.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const assert = require('node:assert/strict');
const projects = require('./projects.json');
const audit = require('./review.json');
const {check} = require('../docs/checks.js');
const {manifestPaths} = require('../scan.js');
const baseline = 'bd4619dd085136a37a683d93e173981e2205a590';
const cache = path.resolve(process.argv[2] || path.join(os.tmpdir(),'stilltrue-benchmark'));
const output = path.resolve(process.argv[3] || path.join(cache,'report'));
fs.mkdirSync(output,{recursive:true});
const dir = fs.mkdtempSync(path.join(os.tmpdir(),'stilltrue-baseline-'));
const filename = path.join(dir,'checks.cjs');
let original;
try {
  const source = execFileSync('git',['show',baseline+':docs/checks.js'],{cwd:__dirname});
  fs.writeFileSync(filename,source);
  original = require(filename).check;
} finally {
  fs.rmSync(filename,{force:true});
  fs.rmdirSync(dir);
}
const keyFor = (repo, h) => createHash('sha256')
  .update(JSON.stringify([repo,h.file,h.line,h.rule,h.value])).digest('hex');
const groups = [new Set(),new Set(),new Set(),new Set()];
const rows = [], checked = [], changes = {};
const reviewed = new Map(audit.map(row => [row.id,row]));
const observations = [];
function counts(report) { return {...report.counts, checks: report.results.length}; }
function index(repo,report) {
  const map = new Map();
  for(const h of report.results) map.set(keyFor(repo,h),h);
  return map;
}
for (const {repo,sha} of projects) {
  const s = JSON.parse(fs.readFileSync(path.join(cache,repo.replace('/','--')+'.json')));
  assert.equal(s.repo,repo);
  assert.equal(s.sha,sha);
  const needed = manifestPaths(Object.keys(s.docs));
  for (const p of s.skipped) assert(p.endsWith('/package.json') && !needed.has(p), 'Cannot omit '+p);
  const packages = Object.fromEntries(Object.entries(s.packages).filter(([p])=>needed.has(p)));
  // For the old checker only, normalize malformed unrelated fixtures to let it finish.
  const old = original(s), current = check({...s, packages});
  const prev = index(repo,old), next = index(repo,current);
  const docCount = Object.keys(s.docs).length;
  const readmes = Object.keys(s.docs).filter(p=>/(^|\/)readme\.md$/i.test(p)).length;
  rows.push({repo,sha,documents:docCount,readmes,skipped:s.skipped,before:counts(old),after:counts(current)});
  for(const [id,h] of prev) {
    if(h.status==='pass') continue;
    const line = s.docs[h.file].split(/\r?\n/)[h.line-1];
    const group = h.rule==='path' ? (line.includes(']('+h.value) ? 0 : 1) : h.rule==='script' ? 2 : 3;
    groups[group].add(id);
    const status = next.get(id)?.status || 'skipped';
    const change = h.status+' to '+status;
    changes[change]=(changes[change]||0)+1;
    if (!reviewed.has(id)) continue;
    const note = reviewed.get(id);
    assert.equal(note.status,h.status);
    assert.equal(keyFor(note.repo,note),id);
    const url='https://github.com/'+repo+'/blob/'+sha+'/'+h.file.split('/').map(encodeURIComponent).join('/')+'#L'+h.line;
    checked.push({...note,after:status,url});
  }
  for (const [id,h] of next) if(h.status!=='pass') {
    observations.push({repo,sha,...h,previous:prev.get(id)?.status||'unseen'});
  }
}
const expected = groups.flatMap((ids,i)=>[...ids].sort().slice(0,[Infinity,70,25,25][i]));
assert.deepEqual(audit.map(r=>r.id),expected);
assert.equal(checked.length,expected.length);
const total = f=>rows.reduce((n,row)=>n+f(row),0);
const stats = side=>({
  checks:total(r=>r[side].checks),pass:total(r=>r[side].pass),
  error:total(r=>r[side].error),review:total(r=>r[side].review),info:total(r=>r[side].info||0),
  withChecks:total(r=>Number(r[side].checks>0)),blocked:total(r=>Number(r[side].error>0))
});
const review = {};
for(const label of ['missing','example','context','uncertain']) {
  const part = checked.filter(r=>r.label===label);
  const counts = (key,status)=>part.filter(r=>r[key]===status).length;
  review[label] = {n:part.length, repos:new Set(part.map(r=>r.repo)).size,
    oldErrors:counts('status','error'), errors:counts('after','error'), reviews:counts('after','review'),
    info:counts('after','info'), pass:counts('after','pass'), skipped:counts('after','skipped')};
}
const summary = {baseline,projects:rows.length,documents:total(r=>r.documents),readmes:total(r=>r.readmes),
  fixtureFiles:total(r=>r.skipped.length),fixtureRepos:rows.filter(r=>r.skipped.length).length,
  before:stats('before'),after:stats('after'),uniqueTransitions:changes,review};
for(const [name,data] of Object.entries({summary,projects:rows,audit:checked,findings:observations})) {
  fs.writeFileSync(path.join(output,name+'.json'),JSON.stringify(data,null,2)+'\n');
}
require('./report.js')(output,{summary,rows,checked});
console.log(JSON.stringify(summary,null,2));
