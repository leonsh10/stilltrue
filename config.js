'use strict';
const fs = require('node:fs');
const path = require('node:path');

const {parseConfig,thresholds,filename,limit} = require('./docs/checks.js');

function loadConfig(root) {
  const file=path.join(root,filename);
  const stat=fs.lstatSync(file,{throwIfNoEntry:false});
  if (!stat) return parseConfig();
  if (!stat.isFile() || stat.size>limit) throw Error('Expected a regular '+filename+' file up to 64 KiB');
  return parseConfig(fs.readFileSync(file,'utf8'));
}

module.exports = {loadConfig,parseConfig,thresholds,filename,limit};
