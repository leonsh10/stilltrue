'use strict';

const {execFileSync} = require('node:child_process');
const {manifestPaths, guidance, skip, parseManifest} = require('./scan.js');

const {filename,limit,parseConfig} = require('./config.js');

function gitConfig(root,sha) {
  const entry = git(root,['ls-tree','-z',sha,'--',filename]).toString();
  if (!entry) return parseConfig();
  const [mode,,id] = entry.split('\t')[0].split(' ');
  if (!/^100(644|755)$/.test(mode) || Number(git(root,['cat-file','-s',id])) > limit) {
    throw Error('Invalid '+filename+' in the base commit');
  }
  return parseConfig(git(root,['cat-file','blob',id]).toString('utf8'));
}

// Read raw Git objects. Never switch branches, apply checkout filters or fetch missing objects.
function git(root, args, input) {
  return execFileSync('git', ['-C',root,...args], {
    input, windowsHide:true, maxBuffer:128*1024*1024,
    stdio:['pipe','pipe','pipe'], env:{...process.env, GIT_NO_LAZY_FETCH:'1', GIT_TERMINAL_PROMPT:'0'}
  });
}

function resolveCommit(root, ref) {
  if (!ref || ref.startsWith('-') || /[\s:\0]/.test(ref)) throw Error('Expected a Git commit or ref for --base');
  try {
    return git(root,['rev-parse','--verify','--end-of-options',ref+'^{commit}']).toString().trim();
  } catch {
    throw Error('Base commit unavailable. Check the ref and fetch history before using --base.');
  }
}

// The optional prefetch callback is only used by the standalone benchmark downloader.
function gitInventory(root, sha, prefetch, config=parseConfig()) {
  if (!/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(sha)) throw Error('Expected a commit ID');
  const excludedDirs = new Set();
  const tree = git(root,['ls-tree','-rzt',sha]).toString().split('\0');
  const files = [], ignored = [], metadata = [], documents = [];
  for (const row of tree) {
    if (!row) continue;
    const tab = row.indexOf('\t');
    const [mode,,id] = row.slice(0,tab).split(' ');
    const key = row.slice(tab+1);
    const parts = key.split('/');
    const name = parts.pop();
    if (parts.some(p=>skip.has(p)) || excludedDirs.has(parts.join('/'))) {
      if (mode==='040000' && excludedDirs.size) excludedDirs.add(key);
      continue;
    }
    if (config.excludes(key)) {
      ignored.push(key);
      if (mode==='040000') excludedDirs.add(key);
      continue;
    }
    if (mode==='120000' || mode==='160000' || (mode==='040000' && skip.has(name))) {
      ignored.push(key);
      continue;
    }
    files.push(key);
    if (mode==='040000') continue;
    if (guidance.test(name)) documents.push(key);
    else if (!['package.json','.nvmrc','.node-version'].includes(name)) continue;
    metadata.push({key,id,name});
  }
  const needed = manifestPaths(documents);
  const entries = metadata.filter(({key,name})=>name!=='package.json'||needed.has(key));
  const ids = [...new Set(entries.map(entry=>entry.id))];
  if (prefetch) prefetch(ids);

  const values = new Map();
  // Bound the size of each batch and reject oversized documents before parsing.
  for (let offset=0; offset<ids.length; offset+=32) {
    const batch = ids.slice(offset,offset+32);
    const input = batch.join('\n')+'\n';
    const sizes = git(root,['cat-file','--batch-check'],input).toString().trim().split('\n');
    for (const [i,row] of sizes.entries()) {
      const [id,type,size] = row.split(' ');
      if (id!==batch[i] || type!=='blob') throw Error('Missing Git blob in base commit');
      if (Number(size)>2*1024*1024) throw Error(entries.find(e=>e.id===id).key+' exceeds the 2 MiB limit');
    }
    const data = git(root,['cat-file','--batch'],input);
    let cursor = 0;
    for (const id of batch) {
      const end = data.indexOf(10,cursor);
      const [got,type,size] = data.toString('utf8',cursor,end).split(' ');
      if (got!==id || type!=='blob') throw Error('Cannot read Git object '+id);
      cursor = end+1;
      values.set(id,data.toString('utf8',cursor,cursor+Number(size)).replace(/^\uFEFF/,''));
      cursor += Number(size)+1;
    }
  }
  const docs = Object.create(null), packages = Object.create(null), versions = Object.create(null);
  for (const {key,id,name} of entries) {
    const value = values.get(id);
    if (guidance.test(name)) docs[key]=value;
    else if (name==='package.json') packages[key]=parseManifest(key,value);
    else versions[key]=value.trim();
  }
  return {files, ignored, docs, packages, versions};
}

module.exports = {resolveCommit, gitInventory, gitConfig};
