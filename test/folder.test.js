'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {scanFolder} = require('../docs/folder.js');
const {scan} = require('../scan.js');

function entry(key,body) {
  return {webkitRelativePath:'example/'+key, size:body?.length ?? 0,
    async text() {
      assert.notEqual(body,undefined,'Unexpected file read: '+key);
      return body;
    }};
}

test('browser and CLI agree on the same checkout including the root config',async t=>{
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'stilltrue-folder-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  fs.mkdirSync(path.join(root,'app'));
  fs.writeFileSync(path.join(root,'.stilltrue.json'),'{"ignore":["drafts.md"]}');
  fs.writeFileSync(path.join(root,'README.md'),'[draft](drafts.md)\n[real](./app/AGENTS.md)');
  fs.writeFileSync(path.join(root,'app','AGENTS.md'),'Use `npm run start`. See [file](./moved.ts)');
  fs.writeFileSync(path.join(root,'app','package.json'),'{"scripts":{"start":"node index.js"}}');
  fs.writeFileSync(path.join(root,'drafts.md'),'hello');
  const files = fs.readdirSync(root,{recursive:true,withFileTypes:true})
    .filter(item=>item.isFile()).map(item=>{
      const absolute = path.join(item.parentPath,item.name);
      return {webkitRelativePath:'repo/'+path.relative(root,absolute).split(path.sep).join('/'),
        size:fs.statSync(absolute).size, text:()=>fs.promises.readFile(absolute,'utf8')};
    });
  const report = await scanFolder(files);
  const cli = scan(root);
  assert.deepEqual(report.counts,cli.counts);
  assert.equal(report.documents,cli.documents);
  assert.deepEqual(report.results.map(x=>JSON.stringify(x)).sort(),cli.results.map(x=>JSON.stringify(x)).sort());
});

test('folder input only reads instructions, version files, config and relevant manifests',async()=>{
  const report = await scanFolder([
    entry('.stilltrue.json','{"ignore":["drafts/**"]}'),
    entry('package.json','{"scripts":{"dev":"node app.js"}}'),
    entry('app/package.json','{"scripts":{"test":"do not run"}}'),
    entry('app/AGENTS.md','Run `npm run dev` and see [source](./file.js)'),
    entry('app/file.js'),entry('drafts/README.md'),entry('node_modules/x/README.md'),
    entry('.git/config'),entry('.env'),entry('fixture/package.json')
  ]);
  assert.equal(report.documents,1);
  assert.equal(report.counts.error,1);
  assert.ok(report.results.some(hit=>hit.status==='pass' && hit.rule==='path'));
  assert.equal(report.results[0].rule,'script');
  assert.equal(report.results[0].file,'app/AGENTS.md');
});

test('empty, ambiguous, invalid or oversized scans cannot appear clean',async()=>{
  await assert.rejects(scanFolder([]),/No files/);
  await assert.rejects(scanFolder([entry('secret.txt')]),/No supported/);
  await assert.rejects(scanFolder([entry('../README.md')]),/one project/);
  await assert.rejects(scanFolder([entry('README.md'),entry('README.md')]),/Duplicate/);
  await assert.rejects(scanFolder([entry('README.md',''),entry('package.json','{')]),/Invalid JSON/);
  await assert.rejects(scanFolder([entry('.stilltrue.json','null')]),/Expected/);
  await assert.rejects(scanFolder([{...entry('README.md'),size:2097153}]),/too large/);
  await assert.rejects(scanFolder(Array(50001)),/50,000/);
});

test('summary counts include results beyond the display limit',async()=>{
  const report = await scanFolder([entry('README.md','[broken](./gone.js)\n'.repeat(210))]);
  assert.equal(report.counts.error,210);
  assert.equal(report.results.length,200);
});

test('copyable workflow matches the README',()=>{
  const read = name=>fs.readFileSync(path.resolve(__dirname,'..',name),'utf8').replaceAll('\r','');
  const yaml = read('docs/index.html').split('<pre id="yaml" tabindex="0">')[1].split('</pre>')[0];
  assert.ok(read('README.md').includes(yaml));
  assert.match(yaml,/stilltrue@[a-f0-9]{40}/);
  assert.match(yaml,/fail_on: 'none'/);
});
