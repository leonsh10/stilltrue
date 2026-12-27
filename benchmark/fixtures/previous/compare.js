'use strict';

// Match occurrences, not lines. A repeated old typo has a limited allowance.
// Reserve exact matches first so a weaker occurrence cannot hide an escalation.
const levels = ['info','review','error'];
function key(hit) {
  return JSON.stringify([hit.file,hit.rule,hit.value]);
}

function compare(previous, current, base) {
  const remaining = new Map();
  let before = 0;
  for (const hit of previous.results) {
    if (hit.status==='pass') continue;
    const id = key(hit);
    if (!remaining.has(id)) remaining.set(id,{info:0,review:0,error:0});
    remaining.get(id)[hit.status]++;
    before++;
  }
  const counts = {pass:current.counts.pass,error:0,review:0,info:0};
  const results = current.results.map(hit=>({...hit}));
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
  return {...current, results, comparison:{base, existing, unmatchedPrevious:before-existing,
    introduced:counts.error+counts.review+counts.info, counts}};
}

module.exports = {compare};
