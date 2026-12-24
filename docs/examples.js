(function (root) {
  'use strict';
  const examples = [
    {
      name: 'Checkout service',
      file: 'AGENTS.md',
      body: [
        '# Checkout service',
        '',
        '## Getting started',
        'Use Node 18 for local development.',
        'Install packages with `npm install`.',
        '',
        '## Before opening a PR',
        'Run `pnpm run lint`.',
        'Run `pnpm test` before pushing.',
        '',
        '## Where to look',
        'Auth lives in `src/auth.ts`.',
        'See [checkout](src/checkout.ts) for payments.'
      ].join('\n'),
      files: ['src','src/auth','src/auth/auth.ts','src/checkout.ts','pnpm-lock.yaml'],
      packages: {'package.json': {packageManager: 'pnpm@10.8.0', scripts: {lint: 'eslint src', test: 'node --test'}}},
      versions: {'.nvmrc': '24'}
    },
    {
      name: 'Design system',
      file: 'CLAUDE.md',
      body: [
        '# Component library',
        '',
        'Use Node.js 22.',
        'Run `npm ci` to install dependencies.',
        '',
        '## Preview',
        'Run `npm run storybook`.',
        'Read [theme docs](docs/theme.md).',
        '',
        '## Checks',
        '```sh',
        'npm run build && npm test',
        '```'
      ].join('\n'),
      files: ['package-lock.json','guides','guides/theme.md','src','src/index.ts'],
      packages: {'package.json': {scripts: {preview: 'storybook dev', test: 'vitest', build: 'tsc'}}},
      versions: {'.node-version': '22.12.0'}
    },
    {
      name: 'Release notes',
      file: 'SKILL.md',
      body: [
        '# Write release notes',
        '',
        'Read [the template](notes/template.md).',
        'Check `src/format.ts` for heading styles.',
        '',
        'Before release, run `yarn run build`.',
        'Use Node 22.',
        '',
        'Try renaming the build script above.'
      ].join('\n'),
      files: ['yarn.lock','notes','notes/template.md','src','src/format.ts'],
      packages: {'package.json': {scripts: {build: 'tsc', test: 'vitest'}}},
      versions: {'.nvmrc': '22'}
    }
  ];
  function snapshot(example, body = example.body) {
    const {file, files, packages, versions} = example;
    return {docs: {[file]: body}, packages, versions,
      files: [file, ...files, ...Object.keys(packages), ...Object.keys(versions)]};
  }
  if (typeof module === 'object' && module.exports) module.exports = {examples, snapshot};
  else Object.assign(root.StillTrue, {examples, snapshot});
})(globalThis);
