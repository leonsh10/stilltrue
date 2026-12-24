// Same pure checker in the CLI and the offline playground. No filesystem access.
(function (root) {
  'use strict';

  const locks = {
    'pnpm-lock.yaml': 'pnpm', 'yarn.lock': 'yarn', 'package-lock.json': 'npm',
    'npm-shrinkwrap.json': 'npm', 'bun.lock': 'bun', 'bun.lockb': 'bun'
  };

  function dirname(path) {
    return path.slice(0, path.lastIndexOf('/') + 1);
  }

  // Paths in a snapshot always use forward slashes, relative to its root.
  function resolve(base, path) {
    const parts = base.split('/').filter(Boolean);
    for (const part of path.split('/')) {
      if (part === '..') {
        if (!parts.length) return null;
        parts.pop();
      } else if (part && part !== '.') parts.push(part);
    }
    return parts.join('/');
  }

  function* parents(dir) {
    while (true) {
      yield dir;
      if (!dir) return;
      dir = dirname(dir.slice(0, -1));
    }
  }

  function managerAt(dir, files, packages) {
    for (const base of parents(dir)) {
      const declared = packages[base + 'package.json']?.packageManager;
      if (declared) {
        const name = /^(npm|pnpm|bun|yarn)@/.exec(declared)?.[1];
        return name ? { name, evidence: base + 'package.json → ' + declared } : null;
      }
      const present = Object.keys(locks).filter(f => files.has(base + f));
      if (present.length) {
        const names = new Set(present.map(f => locks[f]));
        return names.size === 1 ? { name: locks[present[0]], evidence: base + present[0] }
          : { evidence: present.map(f => base + f).join(', ') };
      }
    }
    return null;
  }

  function parseCommand(text) {
    const command = /^(npm|pnpm|yarn|bun)\s+(.+)$/.exec(text.replace(/^\$\s+/, ''));
    if (!command) return;
    const [, manager, args] = command;
    const script = /^(?:run(?:-script)?\s+([\w:.-]+)|(test|start|stop|restart))(?=\s|$)/.exec(args);
    // pnpm can also run built-ins and local binaries. Only infer common script names.
    const shorthand = manager === 'pnpm' &&
      /^(?:dev|build|lint|preview|watch|typecheck|type-check|format|check|test)(?::[\w.-]+)*(?=\s|$)/.exec(args);
    const install = /^(install|ci|i)(?:\s|$)/.test(args);
    if (manager === 'bun' && /^test(?:\s|$)/.test(args)) return; // Built-in test runner
    if (script) return { manager, script: script[1] || script[2] };
    if (shorthand) return { manager, script: shorthand[0], shorthand: true };
    if (install) return { manager };
  }

  function check(snapshot) {
    const { docs, packages = {}, versions = {}, ignored = [] } = snapshot;
    const files = new Set(snapshot.files);
    const names = new Map();
    for (const file of files) {
      const name = file.split('/').pop();
      names.set(name, names.has(name) ? null : file);
    }
    const results = [];
    for (const [file, body] of Object.entries(docs)) {
      const dir = dirname(file);
      const manifest = [...parents(dir)].map(d => d + 'package.json').find(f => Object.hasOwn(packages, f));
      const pkg = packages[manifest];
      const manager = managerAt(dir, files, packages);
      const pin = [...parents(dir)].flatMap(d => [d + '.nvmrc', d + '.node-version'])
        .find(f => Object.hasOwn(versions, f));
      let fence = '';
      let shell = false;
      let comment = false;
      let changedDirectory = false;

      for (const [index, raw] of body.split(/\r?\n/).entries()) {
        const line = index + 1;
        const report = (rule, status, value, title, evidence, fix) => {
          results.push({file, line, rule, status, value, title, evidence, ...(fix ? {fix} : {})});
        };
        const delimiter = /^\s*(`{3,}|~{3,})(.*)$/.exec(raw);
        if (delimiter && (!fence || delimiter[1].startsWith(fence))) {
          fence = fence ? '' : delimiter[1];
          changedDirectory = false;
          shell = /^(?:sh|bash|shell|zsh|console|powershell|pwsh)?$/i.test(delimiter[2].trim());
          continue;
        }
        if (fence && !shell) continue;
        let text = raw;
        if (!fence) {
          if (comment) {
            if (!text.includes('-->')) continue;
            text = text.slice(text.indexOf('-->') + 3);
            comment = false;
          }
          text = text.replace(/<!--.*?-->/g, '');
          if (text.includes('<!--')) {
            comment = true;
            text = text.slice(0, text.indexOf('<!--'));
          }
        }

        // Only explicit pins. A CI runtime or minimum version is not a requirement.
        const node = !fence && /\b(?:use|requires?|install)\s+node(?:\.js)?\s+v?(\d{1,3})\b(?!\.\w|[+-]|\s+or\b)/i.exec(text);
        if (node && pin) {
          const actual = /^v?(\d+)(?:\.\d+){0,2}$/.exec(versions[pin])?.[1];
          if (actual) {
            const ok = actual === node[1];
            report('node-version', ok ? 'pass' : 'review', node[0],
              ok ? 'Node version matches' : 'Different Node version', pin + ' specifies Node ' + versions[pin],
              ok ? undefined : node[0].replace(/\d+$/, actual));
          }
        }

        function inspectCommand(value) {
          const cmd = parseCommand(value);
          if (!cmd) return false;
          if (manager) {
            const ok = manager.name === cmd.manager;
            const fix = !ok && manager.name && !/^(?:\$\s+)?\w+\s+(ci|i)\b/.test(value)
              ? value.replace(cmd.manager, cmd.shorthand ? manager.name + ' run' : manager.name) : undefined;
            report('package-manager', ok ? 'pass' : 'review', value,
              ok ? 'Package manager matches' : manager.name ? 'Different package manager' : 'Multiple lockfiles',
              manager.evidence, fix);
          }
          if (cmd.script && pkg && !/\s(?:--(?:prefix|workspace|filter|dir)|-C|-w)(?:[=\s]|$)/.test(value)) {
            const scripts = pkg.scripts || {};
            const ok = Object.hasOwn(scripts, cmd.script);
            const implicit = ['start', 'restart', 'stop'].includes(cmd.script) || pkg.workspaces;
            report('script', ok ? 'pass' : implicit ? 'review' : 'error', value,
              ok ? 'Script exists' : 'Script “' + cmd.script + '” not listed',
              manifest + ' scripts → ' + (Object.keys(scripts).join(', ') || '(none)'));
          }
          return true;
        }

        function inspectPath(value, link) {
          let path = value.split(/[?#]/)[0];
          // In prose, `Node.js` names the runtime. Links and explicit paths are unambiguous.
          if (!link && /^node\.js$/i.test(value)) return;
          if (!path || /^(?:[a-z]+:|\/|~)/i.test(path) || /[<>`*{}|$\\]/.test(path)) return;
          if (!link && !/^(?:(?:\.{1,2}\/|[\w.-]+\/)[\w./@-]*|[\w.-]+\.(?:ts|tsx|js|jsx|mjs|cjs|py|md|json|yaml|yml|toml))$/.test(path)) return;
          if (!link && !/\/$|\.[\w-]+$/.test(path)) return;
          try { path = decodeURIComponent(path); } catch { return; }
          const bases = link || path.startsWith('.') ? [dir] : [dir, ''];
          const options = bases.map(base => resolve(base, path)).filter(Boolean);
          if (!options.length) return;
          const found = options.find(p => files.has(p));
          if (found) {
            report('path','pass', value, 'Path exists', found);
            return;
          }
          if (options.some(p => ignored.some(skip => p === skip || p.startsWith(skip + '/')))) return;
          const match = names.get(path.split('/').pop());
          const hint = match && !dir ? match + value.slice(value.split(/[?#]/)[0].length) : undefined;
          report('path', 'error', value, 'Missing path', match ? 'Same name found at ' + match
            : 'No entry at ' + options[0], hint);
        }

        if (fence) {
          for (const part of text.split(/\s*(?:&&|\|\||;)\s*/)) {
            if (/^(?:\$\s+)?(?:cd|pushd|popd)(?:\s|$)/.test(part.trim())) changedDirectory = true;
            if (!changedDirectory) inspectCommand(part.trim());
          }
        } else {
          const references = /`([^`\n]+)`|\]\(([^)\s]+)(?:\s+["'][^)]*["'])?\)/g;
          for (const [, code, link] of text.matchAll(references)) {
            if (link) inspectPath(link, true);
            else if (!inspectCommand(code.trim())) inspectPath(code, false);
          }
        }
      }
    }
    const counts = {pass: 0, error: 0, review: 0};
    for (const result of results) counts[result.status]++;
    return {documents: Object.keys(docs).length, counts, results};
  }

  if (typeof module === 'object' && module.exports) module.exports = {check};
  else root.StillTrue = {check};
})(globalThis);
