# StillTrue

[Scan your folder](https://leonsh10.github.io/stilltrue/#scan) · [Try an example](https://leonsh10.github.io/stilltrue/) · [How it works](#what-it-checks) · [GitHub Action](#use-it-in-a-pull-request) · [MIT](LICENSE)

I’d run Tracebench so many times that I forgot its results folder doesn’t exist on a fresh clone. StillTrue flagged the path in my README. I fixed it by explaining when the folder gets created.

StillTrue checks the paths, scripts and setup instructions in your docs against the files in your repo. It runs locally and never executes the commands it reads.

## Try it on your project

[Choose a project folder](https://leonsh10.github.io/stilltrue/#scan) and start with **Errors**. Each result shows the document, line and evidence. If you’d rather see what happens before picking a folder, [fix a moved file in a sample pull request](https://leonsh10.github.io/stilltrue/#pull-request).

The browser may call this an upload. It gives the page access to the folder you choose. The scanner runs in your tab, with no upload or persistent storage. It indexes names and reads supported instructions, relevant package manifests, Node version files and StillTrue’s ignore settings. **Clear results** drops the report. Feedback opens a blank GitHub issue form without sending any scan data.

The browser shows up to 200 checks per category. It accepts up to 50,000 files, 2 MiB per text file and 12 MiB of text in total. A folder picker can omit hidden files and empty directories. For larger projects, Git comparisons or browsers without folder selection, use the CLI below.

## Try the release candidate

With Node.js 22 or newer and Git, run this from the repository you want to check. It compares your working tree with HEAD in advisory mode.

```sh
npx --yes --allow-git=root --package=github:leonsh10/stilltrue#v1.1.0-rc.1 stilltrue --base HEAD --fail-on none
```

The `--allow-git=root` flag lets npm 12 fetch this GitHub release for this command only. If your environment restricts Git dependencies, use the clone instructions below.

To try a pull request without installing anything, open the [interactive demo](https://leonsh10.github.io/stilltrue/#pull-request) and switch between **Before** and **Pull request**. Fix the moved path and the two older warnings stay out of the way.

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
StillTrue · 1 document · 5 passed · 1 error · 2 for review · 0 informational · fail on high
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
| `--all` | Include passing checks, old findings and informational items in local text output |
| `--fail-on high\|medium\|none` | Override the configured failure threshold |
| `--base REF` | Compare against a locally available Git commit, tag or branch |
| `--json` | Print every check, including source file, line, rule, status, evidence and any suggested fix |
| `--strict` | Treat review items as blocking |
| `--github` | Emit workflow annotations |
| `--example` | Run a built-in example instead of reading the current directory. The intentional findings exit successfully. |

A real scan returns **0** when nothing blocks it, **1** for blocking findings and **2** for invalid arguments or a read error. A document with no recognized references contributes zero checks. A count of zero means nothing was verified.

## Choose what belongs in a scan

If you maintain a monorepo, start with comments only. Save this as **.stilltrue.json** in the directory you scan.

```json
{
  "ignore": ["third_party/**", "**/fixtures/**", "examples/**"],
  "failOn": "none"
}
```

Patterns are relative to that directory and case-sensitive. A single star stays inside one segment. A double star matches zero or more complete segments. An ignored directory excludes its entire subtree. Use forward slashes. Negated patterns, absolute paths and parent traversal are unsupported. Ignored items aren't counted as passes.

- **high** is the default. Only high-confidence findings block.
- **medium** also blocks review items, the same as strict mode.
- **none** reports findings without failing. Invalid input and read errors still stop the scan.

The command line takes priority. Choose either the strict switch or the threshold switch. For pull requests, the base commit supplies the configuration for both scans. A PR that adds a new exclusion cannot use it to hide its own findings. The working copy configuration is still validated.

## Only flag new problems

I use this when a repository already has a long list of warnings. From the target checkout, run StillTrue with `--base HEAD` to compare local files with the last commit. Use `--base origin/main` to compare against a local copy of the main branch. The commit must be available locally. The scanner never switches branches.

```sh
node cli.js --base HEAD
node cli.js --base HEAD --json
```

The scanner checks both trees, including instructions you didn't edit. Deleting a file can break an old link. Adding blank lines won't make an existing alert new. It matches on document path, rule and reference text, counts repetitions, and treats an increase in severity as new. A renamed document or changed command can therefore report again. Identical repeated references are matched by count, so their individual line attribution can be ambiguous.

The normal output hides existing findings and informational details. Use `--all` to inspect them locally. In JSON, `counts` covers the entire checkout. Use `comparison.counts` for the new finding totals, and `change` on each finding to see which ones were already present. GitHub annotations include only new errors and reviews in comparison mode.

| Confidence | Example | Default | Strict |
| --- | --- | --- | --- |
| High | Missing linked file, explicit relative path or unambiguous script | Block | Block |
| Medium | Abbreviated filename, workspace ambiguity or runtime mismatch | Review | Block |
| Low | Possible output, placeholder or local configuration | Information | Information |

Confidence describes the strength of a rule. It isn't a probability. A link to a route rendered by a documentation site can still look like a missing local file.

## What it checks

The scanner walks the directory for AGENTS.md, AGENTS.override.md, CLAUDE.md, GEMINI.md, README.md, SKILL.md and copilot-instructions.md. It reads Markdown links, code spans, common shell fences and simple Node version instructions.

| Rule | Evidence | If they disagree |
| --- | --- | --- |
| Path | A local Markdown link or a file path in backticks vs. the file tree | **Error**. Short references can require review. Likely generated output is informational. |
| Script | Explicit run commands, `npm test` and common pnpm shortcuts like dev and build vs. the nearest package.json | **Error** for a missing script. Ambiguous workspace and lifecycle cases go to review. |
| Package manager | Checkout install or script commands vs. the nearest packageManager field or lockfile | **Review**. Multiple lockfiles can be intentional. |
| Node version | A direct instruction like “Use Node 22” vs. the major version pinned in .nvmrc or .node-version | **Review**. A local development pin is different from a minimum supported version. |

For example, a single test command can pass the script check and still use the wrong package manager. That's why the report counts checks rather than lines.

### Where the checks stop

- Links resolve from the document. Plain paths in backticks can also resolve from the nearest package or project root. For a Markdown link, only its destination is checked. Paths are case-sensitive. Use forward slashes.
- A bare `Node.js` in backticks refers to the runtime. Use an explicit relative path or a Markdown link to refer to a file with that name.
- Installing a named dependency may be an example for consumers. StillTrue checks checkout installs without package names. It recognizes explicit repository-root directions on a command line or immediately before a shell block. Commands with working-directory or workspace flags are skipped.
- File naming examples, common output paths and filename suffixes in prose may be skipped. Use a direct Markdown link for paths readers should be able to open in the checkout.
- StillTrue recognizes common pnpm shortcuts for dev, build, lint, preview, watch, typecheck, type-check, format, check and test, including colon suffixes like lint:ci. For other script names, write the full run command. This keeps built-in commands and arbitrary executables out of the script check.
- This is a small pattern matcher. It can't tell if a script works or a policy still makes sense. It skips external URLs, anchors, paths outside the root, and commands after a directory change in a shell block. It doesn't interpret arbitrary shell syntax, workspace graphs or CI version matrices.
- It checks files on disk, including untracked files. It skips symlinks and [common dependency and output folders](scan.js). It doesn't read gitignore rules. Missing generated paths and examples of intentionally broken commands may need human judgment.
- Only recognized instructions and metadata files are read, with a 2 MiB limit per file. A malformed root manifest or one above a scanned document stops the scan. Unrelated nested manifests, including test fixtures, are ignored. Reports can include filenames and matched text, so review them before sharing.

## Use it in a pull request

Copy this workflow from the **GitHub Actions** section of the [scanner](https://leonsh10.github.io/stilltrue/#scan) or save the YAML below as a new workflow in your repository. The action needs read access to the checkout. It doesn't install your dependencies or run your package scripts.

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
          fetch-depth: 0
      - uses: leonsh10/stilltrue@f67117cab0fcdaab907923fc404011234911feae # v1.1.0-rc.1
        with:
          base: ${{ github.event.pull_request.base.sha }}
          directory: '.'
          fail_on: 'none'
```

This example starts in advisory mode. Remove the fail_on input to use your project policy. On a pull request the example uses the base commit and the checked out merge result. For a full scan, omit the base input. On a shallow clone, an unavailable base exits with code 2 so a comparison cannot silently pass. Use recent Git with a full checkout and local history.

The example pins the action to the release candidate’s commit. Set `strict` to `true` without fail_on to block review items too. See the [workflow that checks this repository](.github/workflows/test.yml).

## What I learned from 80 repositories

A broken link and a missing example file can look identical to a scanner. I kept running into that when I tried StillTrue on framework tutorials and AI skill templates.

I checked 8,760 documents in 80 pinned projects. The last 30 were originally an independent test. I used that review to improve the rules, so these latest numbers measure regressions on known cases.

| Fixed review set | Before this revision | Release candidate |
| --- | ---: | ---: |
| All blocking findings | 759 | 569 |
| Previously verified missing references that still block | 49/49 | 49/49 |
| Context or example cases that blocked, first 50 projects | 3 | 3 |
| Context cases that blocked, next 30 projects | 45 | 2 |
| Controlled changes with the expected outcome | 239/240 | 240/240 |

I compared an earlier local build with the release candidate, using the same snapshots and no project-specific exclusions. [Reproduce both runs](benchmark/README.md#reproduce-the-comparison) with the archived checker. One failure was especially useful. Removing a script in a nested package left a script with the same name at the root. Comparing the manifests let me distinguish a confirmed deletion from an ambiguous command.

The 240 controls repeat eight scenarios in 30 workspaces. They don't measure accuracy in the wild. The reviewed findings are a sample. Some templates, routes and references to other checkouts still need a person. [Benchmark details and reproducibility](benchmark/README.md)

## Did I flag something I shouldn’t have?

[Send a small example](https://github.com/leonsh10/stilltrue/issues/new?template=feedback.yml) with the line, a made-up file tree and the result you expected. Issues are public. Please leave out company names, credentials and private paths.

## Development

```sh
node --test
node cli.js --strict
```

The [CLI](cli.js) and [browser](docs/playground.js) use the same [checker](docs/checks.js). The CLI builds a snapshot from the filesystem. The playground builds one from [three small examples](docs/examples.js). To add a rule, start with a failing case in [the test suite](test/checks.test.js), then run both commands above.

Built by [Leon Shala](https://leonshala.dev/).
