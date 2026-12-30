// Read only supported text files. Everything else is evidence by name alone.
(function (root) {
  'use strict';
  const rules = typeof module === 'object' ? require('./checks.js') : root.StillTrue;
  const {check, guidance, skip, filename, parseConfig, manifestPaths, parseManifest} = rules;

  async function scanFolder(selection) {
    const entries = new Map(), omitted = new Set(), paths = new Set();
    let bytes = 0;
    if (!selection.length) throw Error('No files selected. Choose the project root.');
    if (selection.length > 50000) throw Error('Over 50,000 files. Try the CLI below for a large checkout.');
    const folder = selection[0].webkitRelativePath.split('/')[0];
    for (const file of selection) {
      const [base,...parts] = file.webkitRelativePath.split('/');
      if (!folder || base !== folder || !parts.length || parts.length > 100 ||
          parts.some(p=> !p || p === '.' || p === '..' || p.includes('\\'))) {
        throw Error('Choose one project folder with relative paths.');
      }
      const key = parts.join('/');
      if (entries.has(key)) throw Error('Duplicate path: ' + key);
      entries.set(key,file);
    }

    async function read(key, limit=2*1024*1024) {
      const file = entries.get(key);
      if (file.size > limit) throw Error(key + ' is too large. Limit: ' + limit/1024 + ' KiB.');
      bytes += file.size;
      if (bytes > 12*1024*1024) throw Error('Over 12 MiB of supported text. Use the CLI below.');
      return (await file.text()).replace(/^\uFEFF/,'');
    }

    const config = parseConfig(entries.has(filename) ? await read(filename,rules.limit) : undefined);
    const docs = Object.create(null), packages = Object.create(null), versions = Object.create(null);
    for (const key of [...entries.keys()].sort()) {
      const parts = key.split('/');
      let prefix = '';
      for (const [i,part] of parts.entries()) {
        prefix = prefix ? prefix + '/' + part : part;
        if (omitted.has(prefix) || (i < parts.length-1 && skip.has(part)) || config.excludes(prefix)) {
          omitted.add(prefix);
          break;
        }
        paths.add(prefix);
      }
      if (!paths.has(key)) continue;
      const name = parts.at(-1);
      if (guidance.test(name)) docs[key] = await read(key);
      else if (name === '.nvmrc' || name === '.node-version') versions[key] = (await read(key)).trim();
    }
    if (!Object.keys(docs).length) throw Error('No supported instructions found. Choose a project with a README.md or AGENTS.md.');
    for (const key of manifestPaths(Object.keys(docs))) {
      if (entries.has(key) && paths.has(key)) packages[key] = parseManifest(key,await read(key));
    }
    const report = check({docs,packages,versions,files:[...paths],ignored:[...omitted]});
    // Keep the transfer to the page bounded even for repetitive instructions.
    const results = ['error','review','info','pass'].flatMap(status =>
      report.results.filter(hit=>hit.status===status).slice(0,200));
    return {...report,results};
  }

  if (typeof module === 'object') module.exports = {scanFolder};
  else root.StillTrue.scanFolder = scanFolder;
})(globalThis);
