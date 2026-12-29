# Command line

The [single-file CLI](https://github.com/chidori31/runbend/releases/latest/download/runbend.mjs) needs Node.js 22.18 or later. It bundles the HTML viewer and YAML parser. There is nothing to install alongside the file.

```sh
node runbend.mjs --demo
node runbend.mjs --demo --percent 75 --html report.html
node runbend.mjs --demo --target 4:00 --lock "Get changed files" --json
```

You can also install the release tarball in a project. No npm registry package is required.

```sh
npm install --save-dev https://github.com/chidori31/runbend/releases/download/v0.2.0/runbend-0.2.0.tgz
npx runbend --demo
```

## Load one completed attempt

```sh
node runbend.mjs https://github.com/vitejs/vite/actions/runs/52150544006 --snapshot vite.json
node runbend.mjs vite.json --step "Test serve" --percent 50 --markdown
```

A URL with `/attempts/2` selects attempt 2. A plain run URL uses the latest attempt when requested. A job link selects its containing run. Reruns can have fewer jobs than the original.

The CLI requests run metadata, all pages of that attempt's jobs and the workflow file at the reported head SHA. It never requests logs. The hosted viewer makes the same requests anonymously. Only `https://github.com` run URLs are supported.

## Compare several attempts

Save each attempt to its own file with `--snapshot`. In [the series viewer](https://chidori31.github.io/runbend/series/), select **Open snapshots** and choose the files together. It accepts 2–40 snapshots up to 16 MiB combined and computes each projection locally. Use comparable workflows. A job name must identify exactly one job per run. A step name matches every occurrence in every job.

The CSV uses input order and numeric timings. The chart omits names from local files. The reported values still reveal timing information. Review them before sharing. [Eleven Vite runs and the selection criteria](series/).

## Private projects

Use `--auth` to opt in to `GH_TOKEN` or `GITHUB_TOKEN`, in that order. The CLI ignores both by default. Give the token Actions read and Contents read access only to the project you want to inspect. Never pass a token in the URL or command arguments.

If you already use GitHub CLI, export one attempt and work offline. In the example below, set `REPO` to `owner/name` and `RUN_ID` to a numeric run ID. Replace `1` with the desired attempt.

```sh
gh api --paginate --slurp "repos/$REPO/actions/runs/$RUN_ID/attempts/1/jobs?per_page=100" > jobs.json
node runbend.mjs jobs.json --workflow .github/workflows/ci.yml --html report.html
```

On PowerShell, use the same commands with `$REPO` and `$RUN_ID` set in your shell. Save JSON as UTF-8. Use the workflow definition for the same revision. For raw jobs without a run start, the clock starts with the first timed job. A snapshot from `--snapshot` retains the initial delay.

Raw API data can include runner labels, repository details and names. A saved snapshot omits most API metadata but still contains job names, step names and the source URL when known. Review files before sharing. The viewer can open the same files at **Load run → Local file**.

## Experiments

| Option | Meaning |
| --- | --- |
| `--demo` | Use the bundled Vite timings. Works offline. |
| `--job NAME_OR_ID` | Shorten one job. Repeat for a group. Pass IDs to disambiguate duplicate labels. |
| `--step NAME` | Shorten all exact matches across the run. With one `--job`, limit this to that job. |
| `--percent N` | Remove N percent of each selection, rounded down per job. Default 50. |
| `--target TIME` | Minimize the total job seconds removed. Accepts whole seconds, `4m30s`, `4:30` or `1:02:03`. |
| `--cap N` | Limit the percentage removed from any eligible job in target mode. Default 50. |
| `--lock NAME_OR_ID` | Keep a job's duration fixed in target mode. Repeat as needed. Its start may move. |
| `--workflow FILE` | Supply workflow YAML with raw jobs or override the file fetched for a URL. Snapshots already include links. |
| `--auth` | Use a token from the environment for this URL only. |

Use whole percentages from 0 to 100. Without a selection, Runbend ranks jobs by the elapsed saving from shortening them individually. Ties favor the larger job cut. A zero-saving suggestion can indicate parallel critical paths. Try several jobs together or a target.

## Compare two changes

Put `--vs` between two experiments. A and B run independently against one attempt. Selection, percentages, locks and caps apply only to their own side. Input, authentication and output files are shared. Specify the source once.

```sh
node runbend.mjs --demo --job 161260266313 --vs --job 161260266265 --markdown
node runbend.mjs --demo --step "Test serve" --vs --target 4m --html review.html
node runbend.mjs --demo --job 161260266265 --percent 50 --vs --job 161260266265 --percent 75 --json
```

In the [first comparison](https://chidori31.github.io/runbend/#demo=vite&job=161260266265&cut=50&a_job=161260266313&a_cut=50), A halves Windows and still finishes at 6:16. B halves macOS and finishes at 3:38. The [second comparison](https://chidori31.github.io/runbend/#demo=vite&target=240&cap=50&a_step=Test+serve&a_cut=50) opens offline with A pinned and B editable. The third cuts an additional 88 job seconds on macOS with no additional saving in elapsed time.

With `--vs --json` (and an experiment on each side), the output format is `runbend/comparison-v1`. Fields `a` and `b` each contain a complete `runbend/report-v1`. Each delta is **B minus A**, measured in seconds. For the first comparison, `delta` is `{"projected":-158,"saved":158,"workSaved":79}`. A negative `projected` value means B finishes earlier. If either target is unreachable, the command prints both results and exits with code `2`.

## Outputs

| Option | Result |
| --- | --- |
| `--json` | Print `runbend/report-v1` or, with `--vs`, `runbend/comparison-v1`. Times are integer seconds. Each job has a projected start, finish, cut and slack. |
| `--markdown` | Print a PR summary. Up to 30 changed rows are shown. |
| `--snapshot FILE` | Write the [reusable original graph](snapshot.md), without the experiment. |
| `--html FILE` | Save the current experiment and, for comparisons, its pinned alternative in an interactive standalone viewer. |

Choose at most one print format. Output files use exclusive creation, so a previous report is left intact. Use `-` to read a UTF-8 JSON document from standard input. JSON report output and an input snapshot have different purposes.

Exit codes are `0` for success, `1` for invalid input or runtime failure, and `2` for an unreachable target. In the last case, the projection shows all eligible jobs at the cap, and `target.minimumCut` is `null`.

[Back to Runbend](../README.md)
