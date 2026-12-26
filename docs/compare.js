'use strict';

// Match occurrences, not lines. A repeated old typo has a limited allowance.
// Reserve exact matches first so a weaker occurrence cannot hide an escalation.
const levels = ['info','review','error'];
function key(hit) {
  return JSON.stringify([hit.file,hit.rule,hit.value]);
}

function compare(previous, current, base) {
  const remaining = new Map();
  const priorScripts = new Set();
  const scriptKey = hit=>JSON.stringify([hit.file,hit.manifest,hit.script]);
  let before = 0;
  for (const hit of previous.results) {
    if (hit.status==='pass') {
      if (hit.rule==='script') priorScripts.add(scriptKey(hit));
      continue;
    }
    const id = key(hit);
    if (!remaining.has(id)) remaining.set(id,{info:0,review:0,error:0});
    remaining.get(id)[hit.status]++;
    before++;
  }
  const counts = {pass:current.counts.pass,error:0,review:0,info:0};
  const fullCounts = {...current.counts};
  const results = current.results.map(hit=>{
    // A root fallback is ambiguous on a single scan. Git can prove that the
    // very same local manifest previously supplied the documented script.
    if (hit.rootFallback && hit.status==='review' && priorScripts.has(scriptKey(hit))) {
      fullCounts.review--;
      fullCounts.error++;
      return {...hit,status:'error',confidence:'high',title:'Local script removed',
        evidence:hit.manifest+' previously defined '+hit.script+'. The root script still exists.'};
    }
    return {...hit};
  });
  let existing = 0;
  function use(hit,status) {
    const allowance = remaining.get(key(hit));
    if (!allowance?.[status]) return false;
    allowance[status]--;
    hit.change = 'existing';
    existing++;
    return true;
  }
  for (const hit of results) if (hit.status!=='pass') use(hit,hit.status);
  for (const hit of results) {
    if (hit.status==='pass' || hit.change) continue;
    const stronger = levels.slice(levels.indexOf(hit.status)+1);
    if (!stronger.some(status=>use(hit,status))) {
      hit.change = 'new';
      counts[hit.status]++;
    }
  }
  return {...current, counts:fullCounts, results, comparison:{base, existing, unmatchedPrevious:before-existing,
    introduced:counts.error+counts.review+counts.info, counts}};
}

if (typeof module==='object' && module.exports) module.exports = {compare};
else globalThis.StillTrue.compare = compare;
