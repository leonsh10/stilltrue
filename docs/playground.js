'use strict';
const {check, snapshot, examples} = window.StillTrue;
const $ = id => document.getElementById(id);
const input = $('input');
const icons = {
  pass: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M7 12l3 3 7-7',
  error: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M9 9l6 6m0-6-6 6',
  review: 'M10 4a2.3 2.3 0 0 1 4 0l8 14a2 2 0 0 1-2 3H4a2 2 0 0 1-2-3Z M12 9v4m0 4v.2',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M12 11v6 M12 7v.3',
  folder: 'M2 6a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2Z',
  file: 'M5 2h9l5 5v15H5Z M14 2v6h5M9 12h6m-6 4h4',
  down: 'm6 9 6 6 6-6', arrow: 'M6 18 18 6M6 6h12v12',
  reset: 'M3 5v6h6 M3 11a9 9 0 1 1 2 7',
  copy: 'M9 9h12v12H9z M15 5V3H3v12h2',
  pencil: 'm3 21 5-1L21 7l-4-4L4 16Z M13 7l4 4',
  box: 'm12 2 9 5v10l-9 5-9-5V7Z M3 7l9 5 9-5M12 12v10M7 5l9 5',
  terminal: 'm4 6 6 6-6 6m9 0h7'
};
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  const path = document.createElementNS(svg.namespaceURI,'path');
  for (const [attr, value] of Object.entries({d:icons[name], stroke:'currentColor', fill:'none',
    'stroke-width':2, 'stroke-linecap':'round', 'stroke-linejoin':'round'})) path.setAttribute(attr,value);
  svg.append(path);
  return svg;
}
function el(tag, className, ...items) {
  const element = document.createElement(tag);
  element.className = className;
  element.append(...items);
  return element;
}
document.querySelectorAll('[data-icon]').forEach(n => n.append(icon(n.dataset.icon)));

let example;
function showRepo(open) {
  $('tree').hidden = !open;
  $('screen').hidden = open;
  $('repo').setAttribute('aria-pressed',String(open));
  $('edit').setAttribute('aria-pressed',String(!open));
  $('hint').textContent = open ? 'Read-only sample files' : 'Edit any line to recheck';
  $('length').hidden = open;
  syncScroll();
}
function loadProject() {
  example = examples[$('sample').selectedIndex];
  input.value = example.body;
  input.scrollTop = input.scrollLeft = 0;
  $('filename').textContent = example.file;
  $('tree').textContent = [...example.files, ...Object.entries(example.versions).map(([k,v]) => k + ' → ' + v),
    '', 'package.json', JSON.stringify(example.packages['package.json'],null,2)].join('\n');
  $('passes').hidden = true;
  $('passed').setAttribute('aria-expanded','false');
  $('passed').lastChild.textContent = ' Show passed checks';
  showRepo(false);
  render();
}

function syncScroll() {
  $('lines').scrollTop = $('paint').scrollTop = input.scrollTop;
  $('paint').scrollLeft = input.scrollLeft;
}
function paint(lines, findings) {
  const statuses = new Map();
  for (const f of findings) if (!statuses.has(f.line)) statuses.set(f.line,f.status);
  $('paint').replaceChildren();
  $('lines').replaceChildren();
  lines.forEach((text,i) => {
    const status = statuses.get(i+1) || '';
    const line = el('div',status);
    if (text.startsWith('#')) line.append(el('b','',text));
    else text.split(/(`[^`]+`)/).forEach((part,n) => line.append(n%2 ? el('i','',part) : part));
    $('paint').append(line);
    $('lines').append(el('div',status,String(i+1)));
  });
  $('length').textContent = lines.length + ' lines';
  syncScroll();
}

function selectFinding(hit, fix) {
  showRepo(false);
  const lines = input.value.split('\n');
  const before = lines.slice(0,hit.line-1).reduce((n,s) => n+s.length+1,0);
  const source = lines[hit.line-1];
  const quoted = source.indexOf('`' + hit.value + '`');
  const linked = source.indexOf('](' + hit.value + ')');
  const index = quoted >= 0 ? quoted+1 : linked >= 0 ? linked+2 : source.indexOf(hit.value);
  const start = before + Math.max(index,0);
  if (!fix) input.focus({preventScroll:true});
  if (fix && index >= 0) {
    input.setRangeText(hit.fix,start,start+hit.value.length,'select');
    render();
  } else input.setSelectionRange(start,start+hit.value.length);
  const css = getComputedStyle(input);
  input.scrollTop = (hit.line-1)*parseFloat(css.lineHeight) - input.clientHeight/2;
  input.scrollLeft = Math.max(0, index*parseFloat(css.fontSize)*0.6 - 40);
  syncScroll();
  if (!fix) input.scrollIntoView({block:'nearest'});
}

function finding(hit) {
  const jump = el('button','jump','L' + hit.line);
  jump.setAttribute('aria-label','Go to line ' + hit.line);
  jump.onclick = () => selectFinding(hit,false);
  const row = el('div','finding ' + hit.status,
    el('div','item',icon(hit.status),el('b','',hit.title),jump),
    el('p','',hit.confidence ? hit.confidence[0].toUpperCase()+hit.confidence.slice(1)+' confidence · '+hit.evidence : hit.evidence));
  if (hit.fix) {
    const apply = el('button','fix','Apply');
    apply.setAttribute('aria-label','Apply ' + hit.fix);
    apply.onclick = () => selectFinding(hit,true);
    row.append(el('div','diff',el('del','',hit.value),'→',el('ins','',hit.fix),apply));
  } else if (hit.status !== 'pass') row.append(el('p','',hit.value));
  return row;
}

function render() {
  const report = check(snapshot(example,input.value));
  const {error,review,info,pass} = report.counts;
  const issues = ['error','review','info'].flatMap(status=>report.results.filter(f=>f.status===status));
  paint(input.value.split('\n'),issues);
  $('stats').replaceChildren(...[['error',error,error === 1 ? 'error':'errors'],['review',review,'to review'],...(info ? [['info',info,'info']] : []),['pass',pass,'passed']]
    .map(([status,n,label]) => el('span',status,icon(status),n + ' ' + label)));
  $('results').replaceChildren();
  $('passes').replaceChildren();
  $('passed').hidden = !pass;
  if (!issues.length) {
    $('results').append(el('div','success',icon(pass?'pass':'review'),
      el('h2','',pass?'All checks passed':'Nothing to check yet'),
      el('p','',pass?'Every supported reference matches this sample. Try changing a file path.':
        'Type a path like `src/missing.ts` in backticks to check it.')));
  }
  for (const hit of [...issues, ...report.results.filter(f => f.status === 'pass')].slice(0,100)) {
    $(hit.status === 'pass' ? 'passes':'results').append(finding(hit));
  }
  if (report.results.length > 100) $('results').append(el('p','','Only the first 100 checks are shown.'));
}
$('repo').onclick = () => showRepo(true);
$('edit').onclick = () => showRepo(false);
$('passed').onclick = () => {
  $('passes').hidden = !$('passes').hidden;
  $('passed').setAttribute('aria-expanded',String(!$('passes').hidden));
  $('passed').lastChild.textContent = $('passes').hidden ? ' Show passed checks':' Hide passed checks';
};
input.addEventListener('scroll',syncScroll);
input.addEventListener('input',render);
$('sample').onchange = $('reset').onclick = loadProject;
examples.forEach(e => $('sample').add(new Option(e.name)));
loadProject();

document.querySelectorAll('[data-command]').forEach(button => {
  const code = $(button.dataset.command);
  const label = button.querySelector('[aria-live]');
  let timer;
  button.onclick = async () => {
    clearTimeout(timer);
    try {
      await navigator.clipboard.writeText(code.textContent);
      label.textContent = 'Copied!';
    } catch {
      window.getSelection().selectAllChildren(code);
      label.textContent = 'Copy manually';
    }
    timer = setTimeout(() => { label.textContent = 'Copy'; }, 2500);
  };
});

// A separate, repeatable PR example. The CLI and this view use the same
// comparison, including duplicate counts and severity changes.
const checkout = examples[0];
const initial = snapshot(checkout);
const beforeTree = {...initial, files:initial.files.filter(p=>p!=='src/auth' && p!=='src/auth/auth.ts').concat('src/auth.ts')};
const beforeScan = check(beforeTree);
let onPR = true, proposed = checkout.body;
function renderPR() {
  const current = window.StillTrue.compare(beforeScan,check(snapshot(checkout,proposed)),'main');
  const {existing,counts} = current.comparison;
  const broken = current.results.find(h=>h.change==='new' && h.status==='error');
  $('beforePR').setAttribute('aria-pressed',String(!onPR));
  $('afterPR').setAttribute('aria-pressed',String(onPR));
  $('prPath').textContent = onPR ? 'src/auth/auth.ts' : 'src/auth.ts';
  $('prGuide').textContent = (onPR ? proposed : checkout.body).split('\n')[11];
  $('prState').className = !onPR ? 'base' : broken ? 'blocked' : 'clear';
  $('prState').textContent = !onPR ? 'On main' : broken ? 'Merge blocked' : 'Ready to merge';
  $('prCounts').textContent = onPR
    ? counts.error+' new '+(counts.error===1?'error':'errors')+' · '+existing+' existing warnings'
    : beforeScan.counts.pass+' checks passed · '+beforeScan.counts.review+' warnings';
  $('prReason').textContent = !onPR ? 'The file is here. The Node and package manager warnings already existed.'
    : broken ? 'The guide still points to '+broken.value+'. Update the path and run the comparison again.'
    : 'The path matches again. Both older warnings are still visible in a full scan.';
  $('prApply').textContent = !onPR ? 'View pull request →' : broken ? 'Fix path and recheck' : 'Undo fix';
  $('prApply').onclick = () => {
    if (!onPR) onPR = true;
    else proposed = broken ? proposed.replace(broken.value,broken.fix) : checkout.body;
    renderPR();
  };
}
$('beforePR').onclick = ()=>{onPR=false;renderPR();};
$('afterPR').onclick = ()=>{onPR=true;renderPR();};
$('prReset').onclick = ()=>{onPR=true;proposed=checkout.body;renderPR();};
renderPR();
