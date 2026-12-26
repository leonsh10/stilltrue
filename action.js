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
  if (process.env.INPUT_FAIL_ON) flags.push('--fail-on',process.env.INPUT_FAIL_ON);
  if (process.env.INPUT_BASE) flags.push('--base',process.env.INPUT_BASE);
  run(flags);
} catch {
  console.error('StillTrue could not open the requested directory inside the checkout.');
  process.exitCode = 2;
}
