'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {check} = require('./docs/checks.js');

const skip = new Set(['.git', 'node_modules', 'vendor', 'coverage', 'build', 'dist',
  '.next', '.nuxt', '.cache', '.venv', '__pycache__', '.turbo', 'target']);
const guidance = /^(?:AGENTS(?:\.override)?|CLAUDE|README|SKILL|GEMINI|copilot-instructions)\.md$/i;

// Index names only. Never import package code or execute documented commands.
function inventory(root) {
  const files = [], ignored = [];
  const docs = Object.create(null), packages = Object.create(null), versions = Object.create(null);
  function walk(dir, prefix) {
    const entries = fs.readdirSync(dir, {withFileTypes: true}).sort((a,b) => a.name.localeCompare(b.name, 'en'));
    for (const entry of entries) {
      const key = prefix + entry.name;
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink() || (entry.isDirectory() && skip.has(entry.name))) {
        ignored.push(key);
        continue;
      }
      if (entry.isDirectory()) {
        files.push(key);
        walk(full, key + '/');
        continue;
      }
      if (!entry.isFile()) continue;
      files.push(key);
      const doc = guidance.test(entry.name);
      const pkg = entry.name === 'package.json';
      if (!doc && !pkg && !['.nvmrc','.node-version'].includes(entry.name)) continue;
      if (fs.statSync(full).size > 2 * 1024 * 1024) throw Error(key + ' exceeds the 2 MiB limit');
      const value = fs.readFileSync(full, 'utf8').replace(/^\uFEFF/, '');
      if (doc) docs[key] = value;
      else if (pkg) {
        let data;
        try { data = JSON.parse(value); } catch { throw Error('Invalid JSON in ' + key); }
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('Invalid manifest in ' + key);
        packages[key] = data;
      } else versions[key] = value.trim();
    }
  }
  walk(path.resolve(root), '');
  return {files, docs, packages, versions, ignored};
}

function scan(root) { return check(inventory(root)); }
module.exports = {inventory, scan};
