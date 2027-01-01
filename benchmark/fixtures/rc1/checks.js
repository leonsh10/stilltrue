// Same pure checker in the CLI and the offline playground. No filesystem access.
(function (root) {
  'use strict';

  // Snapshot rules shared by browser folders, Git comparisons and local scans.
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

  const skip = new Set(['.git', 'node_modules', 'vendor', 'coverage', 'build', 'dist',
    '.next', '.nuxt', '.cache', '.venv', '__pycache__', '.turbo', 'target']);
  const guidance = /^(?:AGENTS(?:\.override)?|CLAUDE|README|SKILL|GEMINI|copilot-instructions)\.md$/i;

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

  // Installing a published library is different from setting up this checkout.
  function installsCheckout(args) {
    const install = /^(?:install|ci|i)(?:\s+|$)(.*)$/.exec(args);
    if (!install) return false;
    return install[1].split(/\s+#|^#/)[0].trim().split(/\s+/)
      .every(arg => !arg || (/^-/.test(arg) && !/^(?:-g|--global)(?:=|$)/.test(arg)));
  }

  function parseCommand(text) {
    const command = /^(npm|pnpm|yarn|bun)\s+(.+)$/.exec(text.replace(/^\$\s+/, ''));
    if (!command) return;
    const [, manager, args] = command;
    const script = /^(?:run(?:-script)?\s+([\w:.-]+)|(test|start|stop|restart))(?=\s|$)/.exec(args);
    // pnpm can also run built-ins and local binaries. Only infer common script names.
    const shorthand = manager === 'pnpm' &&
      /^(?:dev|build|lint|preview|watch|typecheck|type-check|format|check|test)(?::[\w.-]+)*(?=\s|$)/.exec(args);
    if (script?.[1]?.startsWith('-')) return;
    if (manager === 'bun' && /^test(?:\s|$)/.test(args)) return; // Built-in test runner
    if (script) return { manager, script: script[1] || script[2] };
    if (shorthand) return { manager, script: shorthand[0], shorthand: true };
    if (installsCheckout(args)) return { manager };
  }

  // Explain ambiguity instead of silently skipping a possible reference.
  function pathContext(path, link, file, raw, preceding, files) {
    const prose = raw.replace(/\*\*/g, '');
    if (/(?:^|\/)\.env(?:\.[\w.-]+)?$/.test(path) &&
        !/\.(?:example|sample|template|dist)(?:\.|$)/i.test(path)) {
      return ['info','Possible local configuration','This file may only exist after setup.'];
    }
    if (link) {
      // Docs engines commonly turn extensionless slugs into routes.
      if (!/\[https?:\/\/[^\]]+\]\($/i.test(preceding) && !path.startsWith('.') && !path.endsWith('/') && !path.split('/').pop().includes('.') &&
          (/^(?:guide|guides|api|tutorials?|reference)(?:\/|$)/i.test(path) ||
           (path.includes('/') && /(?:^|\/)(?:docs|tutorials|content)\//i.test(file)))) {
        return ['review','Possible site route','Check the route in the rendered documentation.'];
      }
      return;
    }
    const prefix = preceding.replace(/\*\*/g,'');
    if (/\b(?:for example|would be helpful|illustrative|hypothetical)\b|\bexamples?\s*:/i.test(prose) ||
        /\b(?:would be|relative file link\s*\(|same convention as)\s*$/i.test(prefix) ||
        (/(?:^|\/)(?:foo|bar|baz)\.[\w-]+$/i.test(path) && /imports?|sample|placeholder/i.test(raw)) || /yyyy[-_]mm[-_]dd/i.test(path)) {
      return ['review','Possible example','This looks like an illustration. Check the intended project.'];
    }
    if (/\b(?:outputs? of|generated (?:by|during)|build artifacts?|auto-generated)\b/i.test(prose) ||
        /\b(?:downloads?|write only|place (?:the )?.{0,20} as|(?:create|add) [\w -]{1,24}:)\s*$/i.test(prefix) ||
        /(?:^|\/)(?:cache|\.cache)\//.test(path)) {
      return ['info','Possible generated file','This file may be created during setup or a build.'];
    }
    if (/^[A-Z][A-Z0-9_]*_(?:HOME|DIR|ROOT)\//.test(path) ||
        /\b(?:your|a repository.s|a project.s|upstream.s|no longer (?:need to )?live in)\s*$/i.test(prefix)) {
      return ['review','Check the target project','This instruction may refer to a separate checkout or user configuration.'];
    }
    if (path.startsWith('./') && (files.has(path.slice(2).replace(/\/$/,'')) ||
        /\b(?:app|repo|repository|project|workspace) root\b|relative to the root/i.test(prose))) {
      return ['review','Check the working directory','A command may run from the project root instead of beside this document.'];
    }
    if (path.startsWith('.') && path.endsWith('/') && !/(?:^|\/)(?:dist|node_modules|coverage|\.next|\.nuxt|\.turbo|__pycache__)\//.test(path)) return ['review','Unresolved directory','Check whether the directory is created during setup.'];
  }

  function check(snapshot) {
    const { docs, packages = {}, versions = {}, ignored = [] } = snapshot;
    const files = new Set(snapshot.files);
    const byName = new Map();
    for (const file of files) {
      const name = file.split('/').pop();
      if (!byName.has(name)) byName.set(name, []);
      byName.get(name).push(file);
    }
    function uniqueName(name) {
      const paths = byName.get(name);
      return paths?.length === 1 ? paths[0] : undefined;
    }
    const results = [];
    const rootPackage = packages['package.json'];
    const rootManager = managerAt('', files, packages);
    const workspace = files.has('pnpm-workspace.yaml') || rootPackage?.workspaces;
    // A suffix can explain shorthand in prose. It cannot prove a path is correct.
    function suffixExists(path) {
      const key = path.replace(/\/$/, '');
      const matches = byName.get(key.split('/').pop());
      return matches?.some(file => file.endsWith('/' + key));
    }
    for (const [file, body] of Object.entries(docs)) {
      const dir = dirname(file);
      const imported = /(?:^|\/)(?:third[-_]party|__fixtures__|fixtures|testdata|deps)\//i.test(file);
      const nearest = [...parents(dir)].map(d => d + 'package.json').find(f => Object.hasOwn(packages, f));
      const localManager = managerAt(dir, files, packages);
      const pin = [...parents(dir)].flatMap(d => [d + '.nvmrc', d + '.node-version'])
        .find(f => Object.hasOwn(versions, f));
      let fence = '';
      let shell = false;
      let comment = false;
      let changedDirectory = false;
      let rootBlock = false;
      let rootIntro = false;
      let namingExamples = false;

      const lines = body.split(/\r?\n/);
      for (const [index, raw] of lines.entries()) {
        const line = index + 1;
        const report = (rule, status, value, title, evidence, fix, details) => {
          if (imported && status==='error') {
            status = 'review';
            evidence += '. Check the source project or fixture layout.';
            fix = undefined;
          }
          const confidence = {error:'high',review:'medium',info:'low'}[status];
          results.push({file, line, rule, status, ...details, ...(confidence ? {confidence} : {}),
            value, title, evidence, ...(fix ? {fix} : {})});
        };
        const delimiter = /^\s*(`{3,}|~{3,})(.*)$/.exec(raw);
        if (delimiter && (!fence || delimiter[1].startsWith(fence))) {
          fence = fence ? '' : delimiter[1];
          rootBlock = !!fence && rootIntro;
          rootIntro = false;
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

        const heading = !fence && /^\s*#{1,6}\s+(.+)$/.exec(text);
        if (heading) namingExamples = /\b(?:file naming|naming conventions)\b/i.test(heading[1]);
        const fromRoot = fence ? rootBlock :
          /\b(?:from|at|in)\s+(?:the\s+)?(?:repo(?:sitory)?|project|workspace)\s+root\b/i.test(text);
        if (!fence && text.trim()) rootIntro = fromRoot && /:\s*$/.test(text);
        const manifest = fromRoot ? 'package.json' : nearest;
        const pkg = packages[manifest];
        const manager = fromRoot ? rootManager : localManager;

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
          if (/\s(?:--(?:prefix|workspaces?|filter|dir|cwd)|-C|-w)(?:[=\s]|$)/.test(value)) return true;
          if (manager) {
            const ok = manager.name === cmd.manager;
            const fix = !ok && manager.name && !/^(?:\$\s+)?\w+\s+(ci|i)\b/.test(value)
              ? value.replace(cmd.manager, cmd.shorthand ? manager.name + ' run' : manager.name) : undefined;
            report('package-manager', ok ? 'pass' : 'review', value,
              ok ? 'Package manager matches' : manager.name ? 'Different package manager' : 'Multiple lockfiles',
              manager.evidence, fix);
          }
          if (cmd.script && pkg) {
            const scripts = pkg.scripts || {};
            const ok = Object.hasOwn(scripts, cmd.script);
            const workspaceRoot = files.has(dirname(manifest) + 'pnpm-workspace.yaml') || pkg.workspaces;
            const rootScript = workspace && !fromRoot && manifest !== 'package.json' &&
              Object.hasOwn(rootPackage?.scripts || {}, cmd.script);
            const scaffold = /\b(?:npm|pnpm|yarn|bun|npx)\b.*\b(?:init|create)\b.*&&/.test(raw);
            const implicit = ['start', 'restart', 'stop'].includes(cmd.script) || workspaceRoot || rootScript || scaffold;
            report('script', ok ? 'pass' : implicit ? 'review' : 'error', value,
              ok ? 'Script exists' : 'Script “' + cmd.script + '” not listed',
              !ok && rootScript ? 'Listed in the workspace root, absent from ' + manifest + '. Check the working directory.'
                : manifest + ' scripts → ' + (Object.keys(scripts).join(', ') || '(none)'),
              undefined, {manifest,script:cmd.script,...(!ok && rootScript && !imported ? {rootFallback:true} : {})});
          }
          return true;
        }

        function inspectPath(value, link, preceding = '') {
          let path = value.split(/[?#]/)[0];
          // In prose, `Node.js` names the runtime. Links and explicit paths are unambiguous.
          if (!link && /^node\.js$/i.test(value)) return;
          if (!path || /^(?:[a-z]+:|\/|~)/i.test(path) || /[<>`*{}|$\\]/.test(path)) return;
          if (!link && !/^(?:(?:\.{1,2}\/|[\w.-]+\/)[\w./@-]*|[\w.-]+\.(?:ts|tsx|js|jsx|mjs|cjs|py|md|json|yaml|yml|toml))$/.test(path)) return;
          if (!link && !/\/$|\.[\w-]+$/.test(path)) return;
          try { path = decodeURIComponent(path); } catch { return; }
          if (link && (path === '...' || path.includes(']('))) return;
          if (link && /^(?:URL|LINK|TBD)$/.test(path) && !files.has(resolve(dir,path))) {
            report('path','info',value,'Possible link placeholder','Check whether this is part of a template.');
            return;
          }
          const relative = /^\.{1,2}\//.test(path);
          const shorthand = !link && !relative;
          const bases = shorthand ? [dir, ...(nearest ? [dirname(nearest)] : []), ''] : [dir];
          const options = bases.map(base => resolve(base, path)).filter(Boolean);
          if (!options.length) return;
          const found = options.find(p => files.has(p));
          if (found) {
            report('path','pass', value, 'Path exists', found);
            return;
          }
          if (options.some(p => ignored.some(skip => p === skip || p.startsWith(skip + '/')))) return;
          const context = pathContext(path,link,file,raw,preceding,files);
          if (context) {
            report('path',context[0],value,context[1],context[2]);
            return;
          }
          if (!link) {
            // These outputs can be absent from a fresh checkout.
            if (/(?:^|\/)(?:node_modules|dist|coverage|\.next|\.nuxt|\.turbo|__pycache__)\//.test(path)) {
              report('path','info',value,'Possible generated path','Dependencies or build output may be absent on a fresh checkout.');
              return;
            }
            if (/^\.(?:(?:[\w-]+\.)*test\.|d\.)[jt]sx?$/.test(path) || path.includes('/.../')) return;
            if (shorthand && /^(?:application|text|image|audio|video)\/[\w.+-]+$/.test(path) &&
                /\b(?:mime|content-type|media type)\b/i.test(raw)) return;
            if (shorthand && !path.includes('/') && namingExamples) return;
            // Do not mistake an example or a file a reader is about to create for a prerequisite.
            const output = /\b(?:create|generate|write|save|output|emit|write\/update|such as|e\.g\.,?)(?:\s+(?:to|into|as))?(?:\s+(?:an?|the))?(?:\s+new)?(?:\s+file)?\s*$/i;
            if (output.test(preceding)) {
              report('path','info',value,'Possible example or output','This path may be created by the instructions.');
              return;
            }
            if (shorthand && suffixExists(path)) {
              const exact = uniqueName(path.replace(/\/$/, '').split('/').pop());
              report('path', 'review', value, 'Check the base directory',
                exact ? 'Possible shorthand for ' + exact : 'Matches elsewhere. Check which directory was intended.');
              return;
            }
          }
          const match = uniqueName(path.split('/').pop());
          // An unqualified filename in prose often describes a consumer's project.
          // For a shortened path require a known parent, or a likely move, before blocking.
          const parentExists = options.some(p => files.has(dirname(p).slice(0,-1)));
          if (shorthand && (!path.includes('/') || path.endsWith('/') || (!parentExists && !match))) {
            report('path','review',value,'Unresolved shorthand','Check the intended directory or use an explicit relative path.');
            return;
          }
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
          // A link label can abbreviate the actual destination.
          text = text.replace(/\[([^\[\]\n]*)\](?=\()/g, (_, label) => '[' + label.replaceAll('`', ' ') + ']');
          const references = /`([^`\n]+)`|\]\(([^)\s]+)(?:\s+["'][^)]*["'])?\)/g;
          for (const ref of text.matchAll(references)) {
            const [, code, link] = ref;
            if (link) inspectPath(link, true, text.slice(Math.max(0,ref.index-512),ref.index+2));
            else if (!inspectCommand(code.trim())) {
              const prefix = text.slice(Math.max(0,ref.index-80),ref.index);
              const previous = lines[index-1]?.trim() || '';
              const wrapped = /\b(?:downloads?|no longer)$/i.test(previous) && ref.index<24;
              inspectPath(code,false,wrapped ? previous.slice(-40)+' '+prefix : prefix);
            }
          }
        }
      }
    }
    const counts = {pass: 0, error: 0, review: 0, info: 0};
    for (const result of results) counts[result.status]++;
    return {documents: Object.keys(docs).length, counts, results};
  }

  if (typeof module === 'object' && module.exports) module.exports = {check, skip, guidance, parseManifest, manifestPaths, parseConfig, thresholds, filename, limit};
  else root.StillTrue = {check, skip, guidance, parseManifest, manifestPaths, parseConfig, thresholds, filename, limit};
})(globalThis);
