'use strict';
// Fetch only the two pinned trees and the objects required for a StillTrue snapshot.
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {gitInventory} = require('../git-inventory.js');
const projects = require('./holdout.json');
const original = new Set(require('./projects.json').map(p=>p.repo.toLowerCase()));
if (projects.length!==30 || new Set(projects.map(p=>p.repo.toLowerCase())).size!==30 ||
    projects.some(p=>original.has(p.repo.toLowerCase()))) throw Error('Expected 30 separate unseen projects');
const cache=path.resolve(process.argv[2] || path.join(require('node:os').tmpdir(),'stilltrue-30'));
const shard=Number(process.argv[3]||0), workers=Number(process.argv[4]||1);
if (!Number.isInteger(workers)||!Number.isInteger(shard)||shard<0||shard>=workers) throw Error('Invalid worker');
fs.mkdirSync(cache,{recursive:true});
for (const [index,{repo,sha}] of projects.entries()) {
  if (index%workers!==shard) continue;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !/^[0-9a-f]{40}$/.test(sha)) throw Error('Invalid pin');
  const file=path.join(cache,repo.replace('/','--')+'.json');
  if (fs.existsSync(file) && JSON.parse(fs.readFileSync(file)).sha===sha) continue;
  const dir=file+'.git';
  fs.mkdirSync(dir,{recursive:true});
  const url='https://github.com/'+repo+'.git';
  function git(args,input) {
    return execFileSync('git',['-c','credential.helper=','-c','fetch.negotiationAlgorithm=noop',
      ...(process.platform==='win32'?['-c','http.sslBackend=openssl']:[]),'-C',dir,...args],
      {input,encoding:'utf8',timeout:180000,windowsHide:true,env:{...process.env,GIT_TERMINAL_PROMPT:'0'}});
  }
  try {
    if (!fs.existsSync(path.join(dir,'config'))) {
      git(['init','--bare','-q']);
      git(['remote','add','origin',url]);
      git(['config','remote.origin.promisor','true']);
      git(['config','remote.origin.partialclonefilter','blob:none']);
    }
    if (git(['remote','get-url','origin']).trim()!==url) throw Error('Unexpected cache remote');
    const fetchArgs=['fetch','-q','--no-tags','--no-auto-maintenance','--recurse-submodules=no','--filter=blob:none'];
    git([...fetchArgs,'--depth=2','origin',sha]);
    const parent=git(['rev-parse','--verify',sha+'^1']).trim();
    const loaded=new Set();
    function prefetch(ids) {
      const todo=ids.filter(id=>!loaded.has(id));
      for(let j=0;j<todo.length;j+=300) {
        git([...fetchArgs,'--no-write-fetch-head','--stdin','origin'],todo.slice(j,j+300).join('\n')+'\n');
      }
      for (const id of todo) loaded.add(id);
    }
    const head=gitInventory(dir,sha,prefetch);
    const base=gitInventory(dir,parent,prefetch);
    fs.writeFileSync(file,JSON.stringify({repo,sha,parent,head,base}));
    console.log(repo,'ready');
  } catch(e) {
    console.error(repo,e.message.slice(-400));
    process.exitCode=1;
  }
}
