'use strict';
// Fetch trees and selected blobs only. Never check out third-party code.
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const projects = process.argv[5] === 'field' ? require('./field.json') : require('./projects.json');
const cache = path.resolve(process.argv[2] || path.join(require('node:os').tmpdir(), 'stilltrue-benchmark'));
const {skip, guidance:doc} = require('../scan.js');
fs.mkdirSync(cache, {recursive:true});
if (!Number.isInteger(Number(process.argv[4] || 1)) || Number(process.argv[4] || 1)<1) throw Error('Invalid worker count');
const shard = Number(process.argv[3] || 0), workers = Number(process.argv[4] || 1);
for (const [i,{repo,sha}] of projects.entries()) {
  if (i % workers !== shard) continue;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !/^[0-9a-f]{40}$/.test(sha)) throw Error('Invalid project');
  const out = path.join(cache,repo.replace('/','--')+'.json');
  if (fs.existsSync(out) && JSON.parse(fs.readFileSync(out)).sha===sha) continue;
  try {
    const dir = out+'.git';
    const url = 'https://github.com/'+repo+'.git';
    function git(args,input,raw=false) {
      const result = execFileSync('git', ['-c','credential.helper=', '-c','fetch.negotiationAlgorithm=noop',
        ...(process.platform==='win32'?['-c','http.sslBackend=openssl']:[]),'-C',dir,...args],
        {input,maxBuffer:256*1024*1024,timeout:120000,windowsHide:true,env:{...process.env,GIT_TERMINAL_PROMPT:'0'}});
      return raw ? result : result.toString('utf8');
    }
    fs.mkdirSync(dir,{recursive:true});
    if (!fs.existsSync(path.join(dir,'config'))) {
      git(['init','--bare','-q']);
      git(['remote','add','origin',url]);
      git(['config','remote.origin.promisor','true']);
      git(['config','remote.origin.partialclonefilter','blob:none']);
    }
    const opts = ['fetch','-q','--no-tags','--no-auto-maintenance','--recurse-submodules=no','--filter=blob:none'];
    git([...opts,'--depth=1','origin',sha]);
    const rev = git(['rev-parse','FETCH_HEAD']).trim();
    if(rev!==sha) throw Error('Revision mismatch');
    const files=[],ignored=[],read=[],skipped=[],docs=Object.create(null),packages=Object.create(null),versions=Object.create(null);
    const tree=git(['ls-tree','-rz','-t',rev]).split('\0');
    for(const row of tree) {
      if(!row) continue;
      const tab=row.indexOf('\t'), [mode,,id]=row.slice(0,tab).split(' '),key=row.slice(tab+1);
      const parts=key.split('/'), name=parts.pop();
      if(parts.some(p=>skip.has(p))) continue;
      if(mode==='120000' || mode==='160000' || (mode==='040000' && skip.has(name))) {ignored.push(key);continue}
      files.push(key);
      if(mode==='040000') continue;
      if(doc.test(name)||['package.json','.nvmrc','.node-version'].includes(name)) read.push({key,id,name});
    }
    const unique=[...new Set(read.map(x=>x.id))];
    for(let j=0;j<unique.length;j+=400) {
      git([...opts,'--no-write-fetch-head','--stdin','origin'],unique.slice(j,j+400).join('\n')+'\n');
    }
    const blobs = new Map();
    if (unique.length) {
      const buf=git(['--no-lazy-fetch','cat-file','--batch'],unique.join('\n')+'\n',true);
      let cursor=0;
      for(const id of unique) {
        const end=buf.indexOf(10,cursor),[got,type,size]=buf.toString('utf8',cursor,end).split(' ');
        if(got!==id || type!=='blob') throw Error('Missing blob '+id);
        if(+size<=2*1024*1024) blobs.set(id,buf.toString('utf8',end+1,end+1+Number(size)).replace(/^\uFEFF/,''));
        cursor=end+2+Number(size);
      }
    }
    for(const {key,id,name} of read) {
      const body=blobs.get(id);
      if(body===undefined) {skipped.push(key);continue}
      if(doc.test(name)) docs[key]=body;
      else if(name==='package.json') {
        try {
          const data=JSON.parse(body);
          if(!data||typeof data!=='object'||Array.isArray(data))throw Error();
          packages[key]=data;
        } catch {skipped.push(key)}
      } else versions[key]=body.trim();
    }
    fs.writeFileSync(out,JSON.stringify({repo,sha:rev,files,ignored,docs,packages,versions,skipped}));
    console.log(i+1,repo,files.length,Object.keys(docs).length,skipped.length);
  } catch(e) {console.error(repo, e.message.slice(-300)); process.exitCode=1}
}
