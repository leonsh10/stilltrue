'use strict';
const fs = require('node:fs');
const path = require('node:path');

const filename = '.stilltrue.json';
const limit = 64 * 1024;
const thresholds = ['high','medium','none'];

// Root-relative paths. Match one segment at a time so stars cannot consume slashes.
function compile(pattern) {
  if (typeof pattern !== 'string' || !pattern.trim() || pattern.length > 512 ||
      /[\\:\0?![\]{}]/.test(pattern)) throw Error('Invalid ignore pattern in ' + filename);
  const parts = pattern.replace(/\/$/, '').split('/');
  if (parts.some(p => !p || p==='.' || p==='..' || (p!=='**' && p.includes('**')))) {
    throw Error('Expected a root-relative ignore pattern in ' + filename);
  }
  const tokens = parts.map(p => p==='**' ? null : p.split('*'));
  function segment(parts, value) {
    if (parts.length===1) return parts[0]===value;
    if (!value.startsWith(parts[0]) || !value.endsWith(parts.at(-1))) return false;
    let at = parts[0].length;
    for (const word of parts.slice(1,-1)) {
      const index = value.indexOf(word, at);
      if (index<0) return false;
      at = index+word.length;
    }
    return at <= value.length-parts.at(-1).length;
  }
  return key => {
    const seen = new Set();
    function matches(i,j) {
      if (i===tokens.length) return j===key.length;
      const state = i+':'+j;
      if (seen.has(state)) return false;
      seen.add(state);
      if (tokens[i]===null) return matches(i+1,j) || (j<key.length && matches(i,j+1));
      return j<key.length && segment(tokens[i],key[j]) && matches(i+1,j+1);
    }
    return matches(0,0);
  };
}

function parseConfig(body='{}') {
  let data;
  try { data=JSON.parse(body.replace(/^\uFEFF/,'')); }
  catch { throw Error('Invalid JSON in '+filename); }
  if (!data || typeof data!=='object' || Array.isArray(data) ||
      Object.keys(data).some(k=>!['ignore','failOn'].includes(k))) {
    throw Error('Expected an object with only ignore and failOn in '+filename);
  }
  const {ignore=[], failOn='high'}=data;
  if (!thresholds.includes(failOn)) throw Error('failOn must be high, medium or none');
  if (!Array.isArray(ignore) || ignore.length>128) throw Error('Expected up to 128 ignore patterns');
  const rules=ignore.map(compile);
  return {ignore,failOn, excludes(key) {
    if (!rules.length) return false;
    const parts=key.split('/');
    return rules.some(match=>match(parts));
  }};
}

function loadConfig(root) {
  const file=path.join(root,filename);
  const stat=fs.lstatSync(file,{throwIfNoEntry:false});
  if (!stat) return parseConfig();
  if (!stat.isFile() || stat.size>limit) throw Error('Expected a regular '+filename+' file up to 64 KiB');
  return parseConfig(fs.readFileSync(file,'utf8'));
}

module.exports = {loadConfig,parseConfig,thresholds,filename,limit};
