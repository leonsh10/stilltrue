'use strict';
const path = require('node:path');
const fs = require('node:fs');
const {run} = require('./cli.js');

try {
  const root = fs.realpathSync('.');
  const dir = fs.realpathSync(process.env.INPUT_DIRECTORY || '.');
  const relative = path.relative(root, dir);
  if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
    throw Error('Choose a directory inside the checkout.');
  }
  const flags = [dir, '--github'];
  if (process.env.INPUT_STRICT?.toLowerCase() === 'true') flags.push('--strict');
  run(flags);
} catch {
  console.error('StillTrue could not open the requested directory inside the checkout.');
  process.exitCode = 2;
}
