# Four public runs, four different decisions

These are single observations from public GitHub Actions attempts. All savings are counterfactual. Runbend did not modify any of these projects or run their code.

| Recorded run | Timed jobs | Observed | Change tried | Total job cut | Elapsed saving |
| --- | ---: | ---: | --- | ---: | ---: |
| [Vite](https://github.com/vitejs/vite/actions/runs/52150544006) | 9 | 6m 16s | Halve the macOS matrix job | 177s | 158s |
| [GitHub CLI](https://github.com/cli/cli/actions/runs/51394248910) | 6 | 6m 35s | Halve the Windows build | 196s | 141s |
| [Ruff](https://github.com/astral-sh/ruff/actions/runs/52147991586) | 40 | 12m 16s | Halve the shared instrumented ty benchmark build | 100s | 100s |
| [uv](https://github.com/astral-sh/uv/actions/runs/52149742920) | 52 | 20m 28s | Halve the final walltime benchmark | 322s | 189s |

## Vite · Watch the handoff

The macOS test job ran from second 15 to 369. Windows ended at 211. The final gate followed the last test by 3 seconds and ran for 4 more.

- Original finish — `max(369, 211) + 3 + 4 = 376`.
- Half-duration macOS job — `max(192, 211) + 3 + 4 = 218`.
- Savings — 158 elapsed seconds for 177 seconds of work removed.
- Cutting Windows alone makes no difference to that original finish.

Run these against the [bundled snapshot](../src/input/sample.json) with no network after [building](../CONTRIBUTING.md).

```sh
node dist/runbend.mjs --demo
node dist/runbend.mjs --demo --job "Build&Test: node-26, windows-latest"
node dist/runbend.mjs --demo --step "Test serve"
node dist/runbend.mjs --demo --job 161260266265 --job 161260266313
node dist/runbend.mjs --demo --target 3m20s --markdown
```

The last command needs 189 seconds of total cuts to remove 176 seconds of elapsed time at a 50% cap. Multiple branches must change.

![A PNG exported from the built-in Vite experiment](preview.png)

## GitHub CLI · Independent starts

There are six timed jobs and no declared dependencies between them. The Windows build ends at 395 seconds. The macOS build ends at 254. Shortening Windows beyond the 141-second gap shifts the bottleneck to macOS.

## Ruff · Optimize the shared parent

Halving the longest individual job would remove 252 job seconds and save 69 elapsed seconds. Halving the shorter shared build saves 100 elapsed seconds. The shared build is a better candidate in this run because it moves an entire group of benchmarks. Some reported step intervals fall outside their parent job. The viewer omits those intervals from step experiments.

## uv · Read the model label

The uv example invokes reusable workflows. Runbend can recover outer links but cannot see every internal dependency from the top-level YAML. Here the model is **partial**. Use it to identify branches to inspect. Supply explicit links through a [snapshot](snapshot.md) before treating a deadline as a planning constraint.

## Recheck the source

```sh
node dist/runbend.mjs https://github.com/cli/cli/actions/runs/51394248910/attempts/1
node dist/runbend.mjs https://github.com/astral-sh/ruff/actions/runs/52147991586/attempts/1
node dist/runbend.mjs https://github.com/astral-sh/uv/actions/runs/52149742920/attempts/1
```

GitHub can expire old runs. The Vite fixture preserves timing facts and labels from [attempt 1](https://github.com/vitejs/vite/actions/runs/52150544006/attempts/1), matched to [its workflow definition](https://github.com/vitejs/vite/blob/6acbba1c64c2ce7957e92bf2bac215ba1b2d74f1/.github/workflows/ci.yml). It contains no job logs or workflow code. Project names identify the sources and imply no endorsement.

[Back to Runbend](../README.md)
