'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {check} = require('./docs/checks.js');
const {loadConfig} = require('./config.js');

const skip = new Set(['.git', 'node_modules', 'vendor', 'coverage', 'build', 'dist',
  '.next', '.nuxt', '.cache', '.venv', '__pycache__', '.turbo', 'target']);
const guidance = /^(?:AGENTS(?:\.override)?|CLAUDE|README|SKILL|GEMINI|copilot-instructions)\.md$/i;

// Index names only. Never import package code or execute documented commands.
function inventory(root, config=loadConfig(root)) {
  const files = [], ignored = [], manifests = [];
  const docs = Object.create(null), packages = Object.create(null), versions = Object.create(null);
  function walk(dir, prefix) {
    const entries = fs.readdirSync(dir, {withFileTypes: true}).sort((a,b) => a.name.localeCompare(b.name, 'en'));
    for (const entry of entries) {
      const key = prefix + entry.name;
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink() || config.excludes(key) || (entry.isDirectory() && skip.has(entry.name))) {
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
      if (pkg) {
        manifests.push([key, full]);
        continue;
      }
      if (fs.statSync(full).size > 2 * 1024 * 1024) throw Error(key + ' exceeds the 2 MiB limit');
      const value = fs.readFileSync(full, 'utf8').replace(/^\uFEFF/, '');
      if (doc) docs[key] = value;
      else versions[key] = value.trim();
    }
  }
  walk(path.resolve(root), '');
  // A nested fixture may intentionally contain invalid JSON. Only manifests
  // above a document can determine its scripts and package manager.
  const relevant = manifestPaths(Object.keys(docs));
  for (const [key, full] of manifests) {
    if (!relevant.has(key)) continue;
    if (fs.statSync(full).size > 2 * 1024 * 1024) throw Error(key + ' exceeds the 2 MiB limit');
    const value = fs.readFileSync(full, 'utf8').replace(/^\uFEFF/, '');
    packages[key] = parseManifest(key,value);
  }
  return {files, docs, packages, versions, ignored};
}

function parseManifest(key,value) {
  let data;
  try { data = JSON.parse(value); } catch { throw Error('Invalid JSON in ' + key); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('Invalid manifest in ' + key);
  return data;
}

function manifestPaths(documents) {
  const paths = new Set(['package.json']);
  for (const file of documents) {
    for (let i = file.indexOf('/'); i >= 0; i = file.indexOf('/', i + 1)) {
      paths.add(file.slice(0, i + 1) + 'package.json');
    }
  }
  return paths;
}

function scan(root, config) { return check(inventory(root,config)); }
module.exports = {inventory, scan, manifestPaths, guidance, skip, parseManifest};
