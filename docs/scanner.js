'use strict';
// The example editor and the private folder report never share input state.
(() => {
  const panel = $('folderPanel'), picker = $('directory');
  let worker, revision = 0;
  const supported = 'webkitdirectory' in picker && typeof File.prototype.text === 'function';
  $('choose').hidden = !supported;
  $('scanHelp').hidden = supported;

  function clear() {
    revision++;
    worker?.terminate();
    worker = null;
    picker.value = '';
    $('groups').replaceChildren();
    $('issues').replaceChildren();
    $('scanState').textContent = '';
    $('folderReport').hidden = $('forget').hidden = true;
  }

  function route() {
    const local = location.hash === '#scan';
    panel.hidden = !local;
    $('samplePanel').hidden = $('pull-request').hidden = $('tryFolder').hidden = local;
    $('demoTab').setAttribute('aria-current',local ? 'false' : 'page');
    $('scanTab').setAttribute('aria-current',local ? 'page' : 'false');
    if (!local) clear();
    if (local || location.hash === '#example') window.scrollTo(0,0);
  }
  window.addEventListener('hashchange',route);
  route();

  function display({documents,counts,results}) {
    const total = Object.values(counts).reduce((a,b)=>a+b,0);
    $('scanState').textContent = documents + (documents===1 ? ' document' : ' documents') +
      (total ? ' · ' + total + (total===1 ? ' check' : ' checks') : ' · No supported references found.');
    if (!total) return;
    $('folderReport').hidden = false;
    const tabs = $('groups');
    for (const [status,title] of Object.entries({error:'Errors',review:'Review',info:'Notes',pass:'Passed'})) {
      const button = el('button',status,icon(status),title+' · '+counts[status]);
      button.disabled = !counts[status];
      button.setAttribute('aria-pressed','false');
      tabs.append(button);
      button.onclick = () => {
        for (const tab of tabs.children) tab.setAttribute('aria-pressed',String(tab===button));
        const issues = $('issues');
        issues.replaceChildren();
        for (const item of results.filter(hit=>hit.status===status)) {
          const row = el('article','scanHit',
            el('code','',item.file+':'+item.line),el('strong','',item.title),
            el('div','',item.value),el('p','',item.evidence || ''));
          if (item.fix) row.append(el('p','suggestion','Suggested change: ',el('code','',item.fix)));
          issues.append(row);
        }
        if (counts[status]>200) issues.append(el('p','','Showing the first 200. Use the CLI for the full list.'));
        issues.scrollTop = 0;
      };
    }
    tabs.querySelector('button:enabled').click();
  }

  $('choose').onclick = () => picker.click();
  $('forget').onclick = () => { clear(); $('choose').focus(); };
  picker.onchange = async () => {
    const files = Array.from(picker.files);
    if (!files.length) return;
    clear();
    const id = revision;
    $('forget').hidden = false;
    $('forget').textContent = 'Cancel';
    $('scanState').textContent = 'Checking files locally…';
    function finish({error,report}) {
      if (id !== revision) return;
      worker?.terminate();
      worker = null;
      $('forget').textContent = 'Clear results';
      if (error) $('scanState').textContent = error;
      else display(report);
    }
    try {
      if (location.protocol === 'file:' || !window.Worker) {
        finish({report:await StillTrue.scanFolder(files)});
      } else {
        worker = new Worker('scan-worker.js');
        worker.onmessage = event => finish(event.data);
        worker.onerror = () => finish({error:'The scanner could not start. Reload the page or try the CLI below.'});
        worker.postMessage(files);
      }
    } catch (error) { finish({error:error.message}); }
  };

  $('copyWorkflow').onclick = async () => {
    const code = $('yaml');
    try {
      await navigator.clipboard.writeText(code.textContent+'\n');
      $('copyWorkflow').textContent = 'Copied';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(code);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
      $('copyWorkflow').textContent = 'Selected · copy manually';
    }
  };
})();
