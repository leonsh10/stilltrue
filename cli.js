#!/usr/bin/env node
'use strict';
const {compare} = require('./compare.js');
const {loadConfig,parseConfig,thresholds} = require('./config.js');
const {gitInventory,resolveCommit,gitConfig} = require('./git-inventory.js');
const {scan} = require('./scan.js');
const {check} = require('./docs/checks.js');
const {examples, snapshot} = require('./docs/examples.js');

const help = `StillTrue • Check written instructions against a repository

  node cli.js [directory] [--json | --github] [--strict] [--all] [--base REF] [--fail-on LEVEL]
  node cli.js --example
  node cli.js --help

  --example  Run the checkout example without reading your repository
  --json     Print the complete report as JSON
  --github   Print GitHub Actions annotations
  --base REF Compare with a local Git commit and only gate new findings
  --all      Include passing checks, existing findings and information in text output
  --strict   Fail on review items as well as errors
  --fail-on LEVEL   Override the threshold with high, medium or none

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
    if ((hit.change === 'existing' || status === 'info') && (!args.includes('--all') || args.includes('--github'))) continue;
    const message = (hit.confidence ? '(' + hit.confidence + ' confidence) ' : '') + title + ' [' + value + '] — ' + evidence + (fix ? ' · Try ' + fix : '');
    if (args.includes('--github')) {
      if (status === 'pass') continue;
      const blocking = status==='error' ? report.policy.failOn!=='none' : report.policy.failOn==='medium';
      const name = escapeData(prefix + file).replaceAll(':', '%3A').replaceAll(',', '%2C');
      console.log('::' + (blocking ? 'error' : 'warning') +
        ' file=' + name + ',line=' + line + ',title=StillTrue ' + rule + '::' + escapeData(message));
    } else if (status !== 'pass' || args.includes('--all')) {
      console.log(clean((hit.change ? hit.change+' ' : '') + '[' + status + '] ' + file + ':' + line + '  ' + message));
    }
  }
  const {pass, error, review, info} = report.comparison?.counts || report.counts;
  if (report.comparison) {
    const {base, introduced, existing} = report.comparison;
    console.log('Compared with ' + base.slice(0,12) + ' · ' + introduced + ' new findings · ' + existing + ' existing');
  }
  const documents = report.documents + (report.documents === 1 ? ' document' : ' documents');
  const errors = error + (error === 1 ? ' error' : ' errors');
  console.log('StillTrue · ' + documents + ' · ' + pass + ' passed · ' + (report.comparison ? 'new findings only · ' : '') + errors + ' · ' + review + ' for review · ' + info + ' informational · fail on ' + report.policy.failOn);
  if (!report.results.length) console.log('No supported references found. Nothing was verified.');
}

function main(args) {
  if (args.includes('--help') || args.includes('-h')) return console.log(help);
  args = [...args];
  const threshold = args.indexOf('--fail-on');
  let override;
  if (threshold >= 0) {
    override = args[threshold+1];
    if (!thresholds.includes(override) || args.includes('--strict')) throw Error('Choose one of --strict or --fail-on high|medium|none');
    args.splice(threshold,2);
  }
  const pos = args.indexOf('--base');
  let base;
  if (pos >= 0) {
    base = args[pos+1];
    if (!base || base.startsWith('-') || args.includes('--example')) throw Error('Expected --base REF with a checkout.');
    args.splice(pos,2);
  }
  const paths = args.filter(a => !a.startsWith('-'));
  const flags = ['--strict','--json','--example','--all','--github'];
  if (args.some(a => a.startsWith('-') && !flags.includes(a)) || paths.length > 1 ||
      (args.includes('--example') && paths.length) || (args.includes('--github') && args.includes('--json'))) {
    throw Error('Invalid arguments. See node cli.js --help');
  }
  const root = paths[0] || '.';
  const sha = base && resolveCommit(root,base);
  const example = args.includes('--example');
  const working = example ? parseConfig() : loadConfig(root);
  // Keep both sides on the trusted base policy even if the PR changes exclusions.
  const config = sha ? gitConfig(root,sha) : working;
  const failOn = args.includes('--strict') ? 'medium' : override || config.failOn;
  let report = example ? check(snapshot(examples[0])) : scan(root,config);
  if (sha) report = compare(check(gitInventory(root,sha,undefined,config)),report,sha);
  report.policy = {failOn,ignore:config.ignore,source:sha?'base':'local'};
  const relative = require('node:path').relative(process.cwd(), paths[0] || '.').replaceAll('\\', '/');
  render(report, args, relative ? relative + '/' : '');
  if (args.includes('--example')) return;
  const counts = report.comparison?.counts || report.counts;
  if (failOn!=='none' && (counts.error || (counts.review && failOn==='medium'))) process.exitCode = 1;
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
