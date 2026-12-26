'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const cache = path.resolve(process.argv[2] || path.join(require('node:os').tmpdir(),'stilltrue-30'));
const output = path.join(cache,'report');
const load = file => JSON.parse(fs.readFileSync(path.join(output,file+'.json')));
const summary=load('summary'), rows=load('rows'), trials=load('trials');
const labels=require('./holdout-review.json');
const reviewed=load('review').map((h,i)=>{
  assert.equal(h.id,labels[i].id);
  return {...h,...labels[i]};
});
assert.equal(reviewed.length,labels.length);
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const link=(url,name)=>'<a href="'+escape(url)+'" target="_blank" rel="noopener">'+escape(name)+' ↗</a>';
const cells=vals=>vals.map(v=>'<td>'+escape(v)+'</td>').join('');
const heading=vals=>'<thead><tr>'+vals.map(v=>'<th>'+escape(v)+'</th>').join('')+'</tr></thead>';
const status={error:'High',review:'Medium',info:'Low'};
const names={missing:'Missing target',context:'Context explains it',uncertain:'Unresolved'};
const totals=Object.entries(status).map(([k,v])=>{
  const sample=reviewed.filter(h=>h.status===k);
  return [v,sample.length,...Object.keys(names).map(a=>sample.filter(h=>h.assessment===a).length)];
});
const high=totals[0];
const metrics=[['Public projects',summary.repos],['Documents',summary.docs.toLocaleString('en-US')],['New blockers',summary.new.error],['Controlled checks',summary.passed+' / '+summary.trials]];
const full=[['Previous local version',summary.previous],['Release candidate',summary.current],['New findings only',summary.new]];
const differences=trials.filter(t=>!t.ok);
const sampleRows=reviewed.map(h=>'<tr data-level="'+h.status+'" data-verdict="'+h.assessment+'"><td>'+link(h.url,h.repo)+'<br><small>'+escape(h.file)+':'+h.line+'</small></td><td><code>'+escape(h.value)+'</code></td><td>'+status[h.status]+'</td><td><b>'+names[h.assessment]+'</b><br>'+escape(h.note)+'</td></tr>').join('');
const html=`<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>StillTrue / Regression review</title><style>
*{box-sizing:border-box}body{margin:0;color:#163331;background:#f3f6f4;font:16px/1.52 system-ui,sans-serif}main{max-width:1150px;margin:auto;padding:40px 22px}
header{padding:32px;border-radius:22px;background:#103733;color:#f0fffa}h1{font-size:clamp(31px,5vw,52px);margin:16px 0;letter-spacing:-.045em;line-height:1.08}
h2{font-size:26px;line-height:1.16;margin:35px 0 13px;letter-spacing:-.035em}
.eyebrow{letter-spacing:.12em;font:600 14px monospace;color:#90e2c8}p{max-width:84ch;margin:12px 0}
.cards{margin-top:26px;display:grid;gap:12px;grid-template-columns:repeat(4,1fr)}.cards div{padding:14px 18px;background:#ffffff10;border:1px solid #ffffff20;border-radius:12px}
.cards b{display:block;font-size:29px}.cards span{color:#c3e9da}a{color:#006757;text-underline-offset:3px}
section{margin-top:12px;overflow:auto;background:white;border:1px solid #dae5dd;border-radius:13px;padding:8px 14px}
table{width:100%;border-collapse:collapse;font-size:14px;text-align:left}td,th{padding:10px;border-bottom:1px solid #e4ebe6;vertical-align:top;min-width:78px}th{font-size:13px;color:#47665c}
td{overflow-wrap:anywhere}td:first-child{min-width:145px}small{color:#50675e}
#review td:nth-child(2),#review td:last-child{min-width:190px}#review td:first-child{width:31%}
.filters{display:flex;align-items:center;flex-wrap:wrap;gap:10px}input,select{font:inherit;padding:9px 12px;border:1px solid #b5c9be;background:white;color:#163331;border-radius:9px;max-width:100%}
aside{margin-top:16px;background:#fff5df;color:#663d0a;border:1px solid #f0d598;padding:16px 20px;border-radius:12px}summary{cursor:pointer;font-weight:650}details{margin-top:20px}
@media(max-width:700px){main{padding:14px 10px}header{padding:20px 16px}.cards{grid-template-columns:repeat(2,1fr)}.cards div{padding:10px}.cards b{font-size:23px}.cards span{font-size:14px}section{padding:4px}td,th{padding:8px}}
</style></head><body><main>
<header><div class="eyebrow">STILLTRUE / PRIVATE BENCHMARK</div>
<h1>Would this change block a pull request?</h1>
<p>I reran the same 30 projects after refining the rules using their review data. Each comparison uses a pinned commit and its first parent. The controlled changes below are separate experiments.</p>
<div class="cards">${metrics.map(([name,v])=>'<div><b>'+v+'</b><span>'+name+'</span></div>').join('')}</div></header>
<h2>Existing findings and new changes</h2>
<section><table>${heading(['Scope','High','Medium','Low','Repos blocked'])}<tbody>
${full.filter(([,v])=>v).map(([label,r])=>'<tr>'+cells([label,r.error,r.review,r.info,r.blocked])+'</tr>').join('')}</tbody></table></section>
<p>Only ${summary.reposWithDocEdits} of the commits touched supported documents, changing ${summary.docsChanged} files. The two new review items refer to summary files generated by Redux Toolkit. One repository had zero supported checks. These commits offer little evidence about the rate of missed regressions.</p>
<h2>How trustworthy were the alerts?</h2>
<p>The original sample included 100 high, 35 medium and 15 low confidence alerts. The table groups the same cases by their current confidence. I checked the source text and Git paths. A missing target is a reference that failed at the documented location. The project maintainers have not confirmed these findings.</p>
<section><table>${heading(['Confidence','Reviewed','Missing target','Context explains it','Unresolved'])}<tbody>${totals.map(r=>'<tr>'+cells(r)+'</tr>').join('')}</tbody></table></section>
<aside><b>Recommendation for a pilot</b><br>Start with a non-blocking comparison. Of ${high[1]} sampled blockers, ${high[3]} involved examples, generated files, site routes or alternate working directories. A further ${high[4]} need project knowledge. Confidence is a rule category, not a measured probability.</aside>
<h2>Controlled changes</h2>
<p>Eight scripted edits ran inside a temporary in-memory package on every snapshot. This measures specific behavior, not real-world accuracy.</p>
<section><table>${heading(['Scenario','Expected','Matched','Total'])}<tbody>
${Object.entries(Object.groupBy(trials,t=>t.scenario)).map(([name,list])=>'<tr>'+cells([name,['High','Medium','Low'][list[0].expected.indexOf(1)]||'No new finding',list.filter(t=>t.ok).length,list.length])+'</tr>').join('')}</tbody></table></section>
${differences.length?'<p>Review the unexpected cases in trials.json.</p>':'<p>All 240 controls matched. The earlier workspace collision now blocks because the same nested package previously defined the script.</p>'}
<details><summary>All 30 projects and commit comparisons</summary><section><table>${heading(['Snapshot','Docs','Previous high','Current high','New high','New medium','Changes'])}<tbody>
${rows.map(r=>'<tr><td>'+link('https://github.com/'+r.repo+'/tree/'+r.sha,r.repo)+'</td>'+cells([r.docs,r.previous?.error??'–',r.current.error,r.delta.counts.error,r.delta.counts.review])+'<td>'+link('https://github.com/'+r.repo+'/compare/'+r.parent+'...'+r.sha,'Diff')+'</td></tr>').join('')}
</tbody></table></section></details>
<h2>Inspect each decision</h2><p>Follow a source link to see the exact GitHub revision and line the checker read.</p>
<div class="filters"><select id="level" aria-label="Confidence"><option value="">All confidence levels</option>${Object.entries(status).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')}</select>
<select id="verdict" aria-label="Assessment"><option value="">All assessments</option>${Object.entries(names).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')}</select>
<input id="search" aria-label="Search" placeholder="Project, file or phrase"><small id="total" aria-live="polite"></small></div>
<section><table id="review">${heading(['Source','Reference','Confidence','Assessment'])}<tbody>${sampleRows}</tbody></table></section>
<p><small>These 30 projects are separate from the first 50. This rerun uses known examples. Alerts were deduplicated by project, file, line, rule and value and sampled by sorted digest within each level. Repeated templates and large projects can skew the sample. No upstream code ran.</small></p>
</main><script>
const level=document.querySelector('#level'),verdict=document.querySelector('#verdict'),search=document.querySelector('#search');
function filter(){let n=0;for(const row of document.querySelectorAll('#review tbody tr')){
row.hidden=(level.value&&level.value!==row.dataset.level)||(verdict.value&&verdict.value!==row.dataset.verdict)||!row.textContent.toLowerCase().includes(search.value.toLowerCase());
if(!row.hidden)n++}document.querySelector('#total').textContent=n+' cases'}
level.onchange=verdict.onchange=search.oninput=filter;filter()
</script></body></html>`;
fs.writeFileSync(path.join(output,'index.html'),html);
fs.writeFileSync(path.join(output,'assessments.json'),JSON.stringify(reviewed,null,2)+'\n');
