# StillTrue

[Scan your folder](https://leonsh10.github.io/stilltrue/#scan) · [Try an example](https://leonsh10.github.io/stilltrue/) · [How it works](#what-it-checks) · [GitHub Action](#use-it-in-a-pull-request) · [MIT](LICENSE)

I’d run Tracebench so many times that I forgot its results folder doesn’t exist on a fresh clone. StillTrue flagged the path in my README. I fixed it by explaining when the folder gets created.

StillTrue checks the paths, scripts and setup instructions in your docs against the files in your repo. It runs locally and never executes the commands it reads.

## Try it in a minute

With Node.js 22 or newer, run the [npm package](https://www.npmjs.com/package/@leonsh10/stilltrue) from any folder.

```sh
npx @leonsh10/stilltrue@latest --example
```

The sample has three mistakes on purpose. It points to a file that moved, recommends the wrong package manager and lists an old Node version. It doesn’t read your files.

Use the full name `@leonsh10/stilltrue`. The unscoped package belongs to another project.

## Try it on your project

[Choose a project folder](https://leonsh10.github.io/stilltrue/#scan) and start with **Errors**. Each result shows the document, line and evidence. If you’d rather see what happens before picking a folder, [fix a moved file in a sample pull request](https://leonsh10.github.io/stilltrue/#pull-request).

The browser may call this an upload. It gives the page access to the folder you choose. The scanner runs in your tab, with no upload or persistent storage. It indexes names and reads supported instructions, relevant package manifests, Node version files and StillTrue’s ignore settings. **Clear results** drops the report. Feedback opens a blank GitHub issue form without sending any scan data.

The browser shows up to 200 checks per category. It accepts up to 50,000 files, 2 MiB per text file and 12 MiB of text in total. A folder picker can omit hidden files and empty directories. For larger projects, Git comparisons or browsers without folder selection, use the CLI below.

<a id="try-the-release-candidate"></a>

## Scan a real project

Run this from your project root. You’ll see errors and anything worth a second look. With `--fail-on none`, a broken link won’t stop your build.

```sh
npx @leonsh10/stilltrue@latest --fail-on none
```

To check only what changed since the last commit, run this inside a Git checkout.

```sh
npx @leonsh10/stilltrue@latest --base HEAD --fail-on none
```

Keep `@latest` in the command if you’re running it from a clone of StillTrue itself so npm uses the published CLI.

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
npx @leonsh10/stilltrue@latest --base HEAD
npx @leonsh10/stilltrue@latest --base HEAD --json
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
- In a nested README, StillTrue can suggest a relative link when the file name is unique and the directory matches. Confirm the destination before changing the link.
- Simple Markdown tables can pair a Command column with From, CWD or Working directory. Use a path from the repository root. If the scanner hasn’t read that package’s manifest, it asks you to check the directory.
- A command immediately following “do not run” or “never use” is skipped. In a list of generated files, missing outputs are informational. A separate prerequisite on the same line is still checked.
- Bun can run a file directly. For a command like `bun run cli.js --help`, StillTrue checks the script first, then looks for the file beside the package manifest.
- If a nested package has no scripts section or the root runs commands in that package with `cd`, a command defined only at the root may need review. A Git comparison still flags a local script that disappeared.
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
      - uses: leonsh10/stilltrue@a72d35da7ef601d74bfb443d200d88e417b331a7 # 1.1.0 checker
        with:
          base: ${{ github.event.pull_request.base.sha }}
          directory: '.'
          fail_on: 'none'
```

This example starts in advisory mode. Remove the fail_on input to use your project policy. On a pull request the example uses the base commit and the checked out merge result. For a full scan, omit the base input. On a shallow clone, an unavailable base exits with code 2 so a comparison cannot silently pass. Use recent Git with a full checkout and local history.

This example pins the action to the commit with the 1.1.0 checker. Set `strict` to `true` without fail_on to block review items too. See the [workflow that checks this repository](.github/workflows/test.yml).

## What I learned from 180 repositories

“There is no `npm run ci`.” I saw that line in a guide and immediately knew why StillTrue had flagged it. The command really was missing, which was exactly what the author was trying to tell the reader.

I found that while checking 6,334 documents in 100 more repositories. I set 25 projects aside before changing the rules. Here’s how the same files scored with the release candidate and 1.1.0.

| Blocking findings | Release candidate | 1.1.0 |
| --- | ---: | ---: |
| 75 projects I used to improve the rules | 377 | 322 |
| 25 projects I held back | 183 | 183 |

Eight projects accounted for the entire drop of 55 findings. A single list of generated files accounted for 17 of them. I wouldn’t treat that as an accuracy score.

The change I find most useful is smaller. When a README sits several folders deep, StillTrue can now suggest the relative path to a file it found elsewhere. All 33 suggestions in this run resolved to an existing destination. You still need to check that it’s the file you meant.

I also went back to the original 80 projects. All 49 missing references I’d verified by hand still triggered errors. Across both runs, the checker passed 1,040 controlled changes covering eight scenarios. [See the snapshots and reproduce the results](benchmark/README.md).

## Did I flag something I shouldn’t have?

[Send a small example](https://github.com/leonsh10/stilltrue/issues/new?template=feedback.yml) with the line, a made-up file tree and the result you expected. Issues are public. Please leave out company names, credentials and private paths.

## Development

To work on StillTrue itself, clone the repository. There are no dependencies to install.

```sh
git clone https://github.com/leonsh10/stilltrue.git
cd stilltrue
node --test
node cli.js --strict
```

The [CLI](cli.js) and [browser](docs/playground.js) use the same [checker](docs/checks.js). The CLI builds a snapshot from the filesystem. The playground builds one from [three small examples](docs/examples.js). To add a rule, start with a failing case in [the test suite](test/checks.test.js), then run both commands above.

Built by [Leon Shala](https://leonshala.dev/).
