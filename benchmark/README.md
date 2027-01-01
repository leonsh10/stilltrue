# StillTrue field review

## Reproduce the 1.1.0 field run

Run this at the root of the 1.1.0 checkout with Node 22 or newer and Git. Choose a dedicated cache outside the repository.

```sh
node benchmark/field.js ../stilltrue-field
```

The first run fetches the [100 pinned trees](field.json) and selected blobs from GitHub. It reads them as data and never runs code from those projects. Later runs can reuse the same cache offline. The script compares 1.1.0 with the archived release candidate. It checks each suggested nested link in memory, repeats eight controlled changes in every repository and fails if the totals differ from the recorded results.

I picked 20 projects in each of five groups covering AI, user interfaces, developer tools, backends and applications. Every fourth project in each group went into validation before I changed the rules. The 100 projects are separate from the original 80. The sample is handpicked and a repeated instruction counts each time it appears.

| Group | Documents | Blocking findings before → after | Review items before → after | Links verified | Controlled changes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Development (75) | 4,278 | 377 → 322 | 5,440 → 5,432 | 30 | 600/600 |
| Validation (25) | 2,056 | 183 → 183 | 3,467 → 3,447 | 3 | 200/200 |

Six projects had no supported references. The same 55 projects had at least one blocking finding in both versions. Of the 55 individual findings that stopped blocking, nine passed, three were commands the docs warned against, 19 became informational and 24 went to review. One list of generated files accounted for 17 changes. The validation results gave me no evidence of a general drop in blocking findings.

I also reran the original 80 snapshots against 1.1.0. All 49 previously verified missing references still blocked, and all 240 controls passed. The comparison below preserves the original release candidate results.

## Reproduce the comparison

From a clone with Node.js 22 or newer and Git, run this once from the repository root.

```sh
node benchmark/reproduce.js ../stilltrue-cache
```

The first run fetches pinned public Git trees and selected files. Allow time and disk space for 80 projects. Use a dedicated folder outside the checkout. Later runs reuse matching snapshots and can run offline with a populated cache. The script reads third-party files as data and never runs their code.

The comparison uses the [previous checker](fixtures/previous/) and [release candidate](fixtures/rc1/) on the same inputs. Both are archived so later changes to the scanner leave the published comparison reproducible. The script verifies the archived files, reruns the eight controlled changes in each of the last 30 projects, and checks the results against the [recorded totals](comparison.json). It writes `comparison.json` in your cache. A mismatch exits with a nonzero status.

Look for **759 → 569** blocking findings and **239 → 240** passing controls. The total number of alerts actually rose by seven. Most of the difference comes from deciding which findings deserve to stop a merge. The labels for the 303 reviewed entries are fixed. Running this again checks the same judgments.

## Inspect the original 50-project review

The original review below starts from an older public commit. Its 4,602 blocking findings were counted before I added the first confidence rules. The 759 figure above covers all 80 projects at a later stage.

Use Node 22 or newer and recent Git. Run from the StillTrue repository root in a full clone containing the [baseline commit](https://github.com/leonsh10/stilltrue/commit/bd4619dd085136a37a683d93e173981e2205a590). The first step contacts public GitHub repositories. Use a fresh local cache outside the checkout.

```sh
node benchmark/capture.js ../stilltrue-snapshots
node benchmark/run.js ../stilltrue-snapshots
```

Open index.html inside the cache's report folder. It includes each reviewed case and the link to its pinned source. The folder also contains the summary, per-project totals, review notes and current findings in JSON. Keep the raw cache and findings local. The benchmark can be rerun offline after capture. To refresh from scratch, use a new cache directory.

## What was measured

- [Project list](projects.json) pins every Git commit. The capture step reads the tree plus recognized instructions and metadata. It skips submodules, symlinks and excluded directories. It never installs or runs project code. Local untracked files, Git LFS expansion and generated artifacts are outside the snapshot.
- [Comparison](run.js) checks the original and revised engines against the same trees. Nine malformed fixture manifests in four projects stop the original inventory. To compare the engines across all 50 snapshots, the original pass omits those files. The revised inventory only parses the root manifest and manifests above a document. The runner stops if an omitted manifest would affect that scan.
- The full counts include repeated references. For the [manual review](review.json), deduplicate by repository, file, line, rule and value. Sort each group by the SHA-256 of that tuple. Inspect all original flagged Markdown link locations, the first 70 other paths, 25 script references and 25 manager or version checks. The hash orders cases independently of their severity.
- A missing reference means its destination or script was absent where the documentation pointed. Some lines repeat the same issue. Examples include generated output and instructions for consumers. Context covers working directories, labels and shorthand. Uncertain cases need project knowledge.
- A skipped reference contributes no passing check. Review items block only in strict mode. A project with zero supported checks has no verdict.
- This is a development set used to tune the scanner. It cannot estimate recall, general accuracy, how many maintainers agree, or how often repositories have stale docs. Recheck candidate fixes against the current upstream branch before any outreach.

## Repeating the 30-project comparison

The first run was independent. The current revision uses those findings for development. Always write the rerun to a separate directory and keep the frozen original intact.

The [holdout list](holdout.json) was fixed before evaluation. None of these repositories appear in the development set. Fetch the pinned Git commits and their first parents, then run the local comparison. The first command needs network access. All three commands require Node 22 or newer.

```sh
node benchmark/collect-holdout.js ../stilltrue-30
node benchmark/holdout.js ../stilltrue-30
node benchmark/holdout-report.js ../stilltrue-30
```

The second command writes the results before setting a nonzero exit status if any controlled expectation differs. Run the report command even when the experiment disagrees with an expectation. Open the report folder's index.html. For the prior build’s counts alongside the new ones, run `node benchmark/holdout.js ../stilltrue-30 benchmark/fixtures/previous/checks.js` before generating the report.

The real comparisons use all supported instructions at each revision. The eight controls per project use an additional temporary package in memory. They cover line shifts, adding a broken link, adding a duplicate, removing a target, removing a script, shorthand references, generated files and a repair. A duplicate occurrence is new even when the same reference was present before.

The initial review deduplicated by repository, file, line, rule and value, sorted by digest and selected 100 high, 35 medium and 15 low findings. Reruns keep these same 150 references, even when their ratings change. The assessments are tied to these frozen versions and line references. The report checks the reviewed identifiers to prevent applying old labels to a changed sample.

The original run matched 239 of 240 expectations. In the Langfuse control a script of the same name remained at the workspace root. The revised comparison checks whether the same nested manifest previously provided that documented script. It now flags the deletion, while a standalone scan can still ask for review.

## Release candidate results

| Evaluation | Documents | High before | High now | Medium now | Low now |
| --- | ---: | ---: | ---: | ---: | ---: |
| First 50 | 3,178 | 362 | 336 | 4,353 | 263 |
| Next 30 | 5,582 | 397 | 233 | 3,797 | 246 |

Before refers to the previous local build, after the first confidence rules. The original development harness also reports the earlier public Git revision as a separate baseline. No custom exclusions were applied. The total number of alerts increased by seven, from 9,221 to 9,228. Most of the change is a shift in severity.

All 49 previously verified references still blocked. Across the 303 reviewed entries, five context or example cases still blocked. Uncertain cases are separate. Of the 30 real commit pairs, only four changed supported documents. There were two new reviews and zero new errors. This is a small sample of history.

The same 240 controls now match their expectations. The 80 snapshots are known regression cases. No one should infer real-world accuracy from the controls or the reviewed panel.
