# StillTrue

[Try the interactive demo](https://leonsh10.github.io/stilltrue/) · [How it works](#what-it-checks) · [GitHub Action](#use-it-in-a-pull-request) · [MIT](LICENSE)

**Your coding agent followed the instructions. The instructions were six months out of date.**

Somebody moves the auth code, switches package managers and updates the Node version. The tests pass. The next person to open a coding agent gets sent straight to a file that no longer exists.

StillTrue checks the instructions in your repo against what's actually there. It runs locally with Node.js, reads files without executing their contents and makes no network calls.

## Try it in a minute

You'll need Git and Node.js 22 or newer. No install step, account or model key.

```sh
git clone https://github.com/leonsh10/stilltrue.git
cd stilltrue
node cli.js --example
```

The built-in checkout example has three problems on purpose. Here's the output, shortened a little.

```text
[review] AGENTS.md:4   Different Node version      .nvmrc specifies Node 24
[review] AGENTS.md:5   Different package manager   package.json → pnpm@10.8.0
[error]  AGENTS.md:12  Missing path               Same name found at src/auth/auth.ts
StillTrue · 1 document · 5 passed · 1 error · 2 for review
```

[Open the playground](https://leonsh10.github.io/stilltrue/) or double-click [docs/index.html](docs/index.html) offline. Click **Repository** to see the sample files. Apply the three suggestions, then change the test command to run a script that doesn't exist. The checks run as you type. Changes stay in the tab and Reset restores the example.

## Scan a real project

Run these from the StillTrue folder. Replace the example path with your own project directory.

```sh
node cli.js --all
node cli.js "../my project"
node cli.js "../my project" --json
node cli.js "../my project" --strict
```

The first command checks StillTrue itself, including this README. The others can scan any local checkout. Use the clone above to make sure you're running this project. The unscoped npm package with the same name belongs to someone else.

| Option | Behavior |
| --- | --- |
| No directory | Scan the current working directory |
| `--all` | Include passing checks in the text report |
| `--json` | Print every check, including source file, line, rule, status, evidence and any suggested fix |
| `--strict` | Treat review items as blocking |
| `--github` | Emit workflow annotations |
| `--example` | Run a built-in example instead of reading the current directory. The intentional findings exit successfully. |

A real scan returns **0** when nothing blocks it, **1** for blocking findings and **2** for invalid arguments or a read error. A document with no recognized references contributes zero checks. A count of zero means nothing was verified.

## What it checks

The scanner walks the directory for AGENTS.md, AGENTS.override.md, CLAUDE.md, GEMINI.md, README.md, SKILL.md and copilot-instructions.md. It reads Markdown links, code spans, common shell fences and simple Node version instructions.

| Rule | Evidence | If they disagree |
| --- | --- | --- |
| Path | A local Markdown link or a file path in backticks vs. the file tree | **Error**. A unique matching filename is a hint, never an automatic rename. |
| Script | Explicit run commands, `npm test` and common pnpm shortcuts like dev and build vs. the nearest package.json | **Error** for a missing script. Ambiguous workspace and lifecycle cases go to review. |
| Package manager | Install or script commands vs. the nearest packageManager field or lockfile | **Review**. Multiple lockfiles can be intentional. |
| Node version | A direct instruction like “Use Node 22” vs. the major version pinned in .nvmrc or .node-version | **Review**. A local development pin is different from a minimum supported version. |

For example, a single test command can pass the script check and still use the wrong package manager. That's why the report counts checks rather than lines.

### Where the checks stop

- Links resolve from the document. Plain paths in backticks can also resolve from the project root. Paths are case-sensitive. Use forward slashes.
- A bare `Node.js` in backticks refers to the runtime. Use an explicit relative path or a Markdown link to refer to a file with that name.
- StillTrue recognizes common pnpm shortcuts for dev, build, lint, preview, watch, typecheck, type-check, format, check and test, including colon suffixes like lint:ci. For other script names, write the full run command. This keeps built-in commands and arbitrary executables out of the script check.
- This is a small pattern matcher. It can't tell if a script works or a policy still makes sense. It skips external URLs, anchors, paths outside the root, and commands after a directory change in a shell block. It doesn't interpret arbitrary shell syntax, workspace graphs or CI version matrices.
- It checks files on disk, including untracked files. It skips symlinks and [common dependency and output folders](scan.js). It doesn't read gitignore rules. Missing generated paths and examples of intentionally broken commands may need human judgment.
- Only recognized instructions and metadata files are read, with a 2 MiB limit per file. A malformed package manifest stops the scan. Reports can include filenames and matched text, so review them before sharing.

## Use it in a pull request

Add this workflow to the repository you want to check. The action needs read access to the checkout. It doesn't install your dependencies or run your package scripts.

```yaml
name: Check agent instructions
on: [pull_request]
permissions:
  contents: read
jobs:
  instructions:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          persist-credentials: false
      - uses: leonsh10/stilltrue@main
        with:
          directory: '.'
          strict: 'false'
```

For a reproducible build, replace `main` with a reviewed commit SHA. Set `strict` to `true` to block review items too. See the [workflow that checks this repository](.github/workflows/test.yml).

## Development

```sh
node --test
node cli.js --strict
```

The [CLI](cli.js) and [browser](docs/playground.js) use the same [checker](docs/checks.js). The CLI builds a snapshot from the filesystem. The playground builds one from [three small examples](docs/examples.js). To add a rule, start with a failing case in [the test suite](test/checks.test.js), then run both commands above.

Built by [Leon Shala](https://leonshala.dev/).
