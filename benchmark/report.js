'use strict';
const fs = require('node:fs');
const path = require('node:path');
const escape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replaceAll('>','&gt;').replaceAll('"','&quot;');
const link = (url,text) => '<a href="'+escape(url)+'" target="_blank" rel="noopener">'+escape(text)+' ↗</a>';
function report(output,{summary:s, rows, checked}) {
  const cards=[
    [s.projects, 'Pinned snapshots'],
    [s.documents.toLocaleString('en-US'), 'Instruction files'],
    [checked.length, 'Alerts inspected'],
    [s.review.missing.errors+' / '+s.review.missing.n, 'Verified findings retained']
  ];
  const labels = {missing:'Missing target', example:'Example or output', context:'Context matters', uncertain:'Unresolved'};
  const categories = Object.entries(labels);
  const cell=(v)=>'<td>'+escape(v)+'</td>';
  const status=v=>'<span class="'+v+'">'+v+'</span>';
  const ordered=checked.slice().sort((a,b)=>Object.keys(labels).indexOf(a.label)-Object.keys(labels).indexOf(b.label));
  const html=`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>StillTrue · Field review</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f4f5f3;color:#172b32;font:16px/1.5 system-ui,sans-serif}
main{max-width:1140px;margin:auto;padding:40px 22px}h1,h2,h3,p{margin:0 0 14px}h1{font-size:clamp(30px,5vw,52px);letter-spacing:-.045em;line-height:1.08}h2{margin-top:32px;letter-spacing:-.03em}p{max-width:80ch}
small,.tag{color:#415963}.tag{font:600 13px monospace;text-transform:uppercase;letter-spacing:.11em;color:#096754;margin-bottom:22px}
.cards{display:grid;gap:10px;grid-template-columns:repeat(4,1fr);margin:25px 0}
section,.cards div{background:white;border:1px solid #dde2df;border-radius:12px;padding:18px}
b{display:block;font-size:30px;letter-spacing:-.035em}a{color:#076654;text-decoration-thickness:1px;text-underline-offset:3px}
section{margin-top:12px;overflow:auto}table{border-collapse:collapse;width:100%;text-align:left;font-size:14px}
th,td{padding:10px 8px;border-bottom:1px solid #e5e9e7;vertical-align:top}th{font-size:13px;color:#486065}
td{overflow-wrap:anywhere;min-width:78px}td:first-child{min-width:158px}
#alerts td:nth-child(2),#alerts td:last-child{min-width:175px}#alerts td:nth-child(3){min-width:128px}
.error{color:#9d331f}.review{color:#805508}.pass{color:#096754}.skipped{color:#506170}
input,select{font:inherit;padding:9px 11px;border-radius:8px;border:1px solid #b4c4bd;max-width:100%}
.filters{display:flex;align-items:center;gap:12px;flex-wrap:wrap}details{margin-top:22px}summary{cursor:pointer;font-weight:650}
@media(max-width:700px){.cards{grid-template-columns:1fr 1fr}main{padding:22px 12px}section{padding:8px}.cards div{padding:12px}td{min-width:72px}b{font-size:25px}}
</style></head><body><main>
<div class="tag">StillTrue / Local review</div>
<h1>Which warnings would stop a build?</h1>
<p>Both versions checked the same Git snapshots. A missing target means the file, folder or script was absent at the documented location. Multiple references can describe one issue.</p>
<div class="cards">${cards.map(([count,label])=>'<div><b>'+count+'</b>'+label+'</div>').join('')}</div>
<h2>Full scan</h2>
<section><table><thead><tr><th>Checker</th><th>Checks</th><th>Blocking</th><th>Review</th><th>Info</th><th>Repos blocked</th></tr></thead><tbody>
${[['Original, normalized',s.before],['Local revision',s.after]].map(([name,r])=>'<tr>'+[name,r.checks,r.error,r.review,r.info,r.blocked].map(cell).join('')+'</tr>').join('')}
</tbody></table></section>
<p>For comparison, the original checker ran without ${s.fixtureFiles} invalid test manifests that prevented ${s.fixtureRepos} inventories from loading. The revised scanner ignores those unrelated fixtures. ${s.projects-s.after.withChecks} repositories had no supported checks after the changes.</p>
<h2>What changed in the reviewed cases?</h2>
<section><table><thead><tr><th>Assessment</th><th>Sample</th><th>Old blocks</th><th>New blocks</th><th>Review now</th><th>Info now</th><th>Pass now</th><th>Skipped now</th></tr></thead>
<tbody>${categories.map(([key,label])=>{const r=s.review[key];return '<tr>'+[label,r.n,r.oldErrors,r.errors,r.reviews,r.info,r.pass,r.skipped].map(cell).join('')+'</tr>'}).join('')}</tbody></table></section>
<p>The sample overrepresents links. It includes all 33 distinct flagged link destinations by line and deterministic samples of 70 inline paths, 25 scripts and 25 environment checks. These cases informed the fixes. They cannot establish overall accuracy or recall.</p>
<h2>Review the evidence</h2>
<div class="filters"><select aria-label="Assessment" id="label"><option value="">All assessments</option>${categories.map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')}</select>
<input id="search" aria-label="Search reviewed cases" placeholder="Filter by repo or finding"><small aria-live="polite" id="total"></small></div>
<section><table id="alerts"><thead><tr><th>Source</th><th>Reference</th><th>Before → after</th><th>Assessment</th></tr></thead><tbody>
${ordered.map(h=>'<tr data-label="'+h.label+'"><td>'+link(h.url,h.repo)+'<br><small>'+escape(h.file)+':'+h.line+'</small></td><td><code>'+escape(h.value)+'</code></td><td>'+status(h.status)+' → '+status(h.after)+'</td><td><strong>'+labels[h.label]+'</strong><br>'+escape(h.note)+'</td></tr>').join('')}
</tbody></table></section>
<details><summary>View all ${rows.length} snapshots</summary><section><table><thead><tr><th>Repository</th><th>Files read as docs</th><th>Old blocks</th><th>New blocks</th><th>New reviews</th><th>Checks now</th></tr></thead><tbody>
${rows.map(r=>'<tr><td>'+link('https://github.com/'+r.repo+'/tree/'+r.sha,r.repo)+'</td>'+[r.documents,r.before.error,r.after.error,r.after.review,r.after.checks].map(cell).join('')+'</tr>').join('')}
</tbody></table></section></details>
<p><small>GitHub links open the exact revisions used in this review. No project scripts were run.</small></p>
</main><script>
const label=document.querySelector('#label'), search=document.querySelector('#search');
function update(){
 let n=0;
 for(const row of document.querySelectorAll('#alerts tbody tr')){
   row.hidden=(label.value && label.value!==row.dataset.label)||!row.textContent.toLowerCase().includes(search.value.toLowerCase());
   if(!row.hidden)n++;
 }
 document.querySelector('#total').textContent=n+' matching cases';
}
label.onchange=search.oninput=update;update();
</script></body></html>`;
  fs.writeFileSync(path.join(output,'index.html'),html);
}
module.exports = report;
