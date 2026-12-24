#!/usr/bin/env node
'use strict';
const {scan} = require('./scan.js');
const {check} = require('./docs/checks.js');
const {examples, snapshot} = require('./docs/examples.js');

const help = `StillTrue • Check written instructions against a repository

  node cli.js [directory] [--json | --github] [--strict] [--all]
  node cli.js --example
  node cli.js --help

  --example  Run the checkout example without reading your repository
  --json     Print the complete report as JSON
  --github   Print GitHub Actions annotations
  --all      Include passing checks in text output
  --strict   Fail on review items as well as errors

Exit 0: no blocking findings   1: findings   2: usage or read error`;

function clean(s) {
  return s.replace(/[\x00-\x1f\x7f-\x9f]/g, ' ');
}
function escapeData(s) {
  return clean(s).replaceAll('%', '%25');
}
function render(report, args, prefix = '') {
  if (args.includes('--json')) return console.log(JSON.stringify(report, null, 2));
  for (const hit of report.results) {
    const {file, line, rule, status, title, value, evidence, fix} = hit;
    const message = title + ' [' + value + '] — ' + evidence + (fix ? ' · Try ' + fix : '');
    if (args.includes('--github')) {
      if (status === 'pass') continue;
      const name = escapeData(prefix + file).replaceAll(':', '%3A').replaceAll(',', '%2C');
      console.log('::' + (status === 'error' ? 'error' : 'warning') +
        ' file=' + name + ',line=' + line + ',title=StillTrue ' + rule + '::' + escapeData(message));
    } else if (status !== 'pass' || args.includes('--all')) {
      console.log(clean('[' + status + '] ' + file + ':' + line + '  ' + message));
    }
  }
  const {pass, error, review} = report.counts;
  const documents = report.documents + (report.documents === 1 ? ' document' : ' documents');
  const errors = error + (error === 1 ? ' error' : ' errors');
  console.log('StillTrue · ' + documents + ' · ' + pass + ' passed · ' + errors + ' · ' + review + ' for review');
  if (!report.results.length) console.log('No supported references found. Nothing was verified.');
}

function main(args) {
  if (args.includes('--help') || args.includes('-h')) return console.log(help);
  const paths = args.filter(a => !a.startsWith('-'));
  const flags = ['--strict','--json','--example','--all','--github'];
  if (args.some(a => a.startsWith('-') && !flags.includes(a)) || paths.length > 1 ||
      (args.includes('--example') && paths.length) || (args.includes('--github') && args.includes('--json'))) {
    throw Error('Invalid arguments. See node cli.js --help');
  }
  const report = args.includes('--example') ? check(snapshot(examples[0])) : scan(paths[0] || '.');
  const relative = require('node:path').relative(process.cwd(), paths[0] || '.').replaceAll('\\', '/');
  render(report, args, relative ? relative + '/' : '');
  if (args.includes('--example')) return;
  if (report.counts.error || (report.counts.review && args.includes('--strict'))) process.exitCode = 1;
}

function run(args) {
  try { main(args); }
  catch (error) {
    console.error('StillTrue: ' + clean(error.message));
    process.exitCode = 2;
  }
}
if (require.main === module) run(process.argv.slice(2));
module.exports = {run};
