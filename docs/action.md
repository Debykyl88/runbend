# GitHub Action

Add a separate report workflow to the default branch. The analysis starts after a completed attempt and writes to **its own job summary**. It needs no package install, build, checkout of the analyzed revision, logs, PR comments or write token.

Save this as `.github/workflows/runbend.yml` and replace `CI` with the exact `name` of the workflow to analyze.

```yaml
name: Runbend report
on:
  workflow_run:
    workflows: [CI]
    types: [completed]

permissions:
  actions: read
  contents: read

jobs:
  estimate:
    if: github.event.workflow_run.conclusion == 'success'
    runs-on: ubuntu-latest
    steps:
      - uses: chidori31/runbend@v0.1.0
        with:
          run-id: ${{ github.event.workflow_run.id }}
          attempt: ${{ github.event.workflow_run.run_attempt }}
          target: 4m30s
          percent: '50'
```

Omit `target` to try the best individual job at the requested percentage. With a target, `percent` is the maximum reduction allowed per job. If it is out of reach, the summary shows the earliest modeled finish and the step completes successfully. Input and API errors fail the step.

The trigger can access a privileged context. Keep the report job read-only. Do not fetch or execute code or artifacts from an untrusted pull request. Pin the action to the full commit SHA of a reviewed release for controlled environments. See [GitHub's workflow_run guidance](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_run) and [secure use reference](https://docs.github.com/en/actions/reference/security/secure-use).

## Inputs

| Input | Default | Description |
| --- | --- | --- |
| `run-id` | Triggering workflow run ID | Numeric ID of a completed run in this repository. Required outside `workflow_run`. |
| `attempt` | Latest | Pass the event's attempt to avoid a race with reruns. |
| `token` | `github.token` | Used only for GitHub API requests to the current repository. |
| `target` | Empty | Elapsed time goal in seconds, `m:ss` or `4m30s` format. |
| `percent` | 50 | Whole percent from 0 to 100. |

## Outputs

`observed`, `projected`, `saved` and `work-saved` are whole seconds. `model` is `needs`, `partial` or `fixed`. `feasible` is `true`, `false` or `n/a`. A downstream check can use these outputs without parsing Markdown. The report also includes limitations and a link to the original run.

To try the Action on demand in this repository, use the [manual workflow](../.github/workflows/report.yml). The committed [action bundle](../action/index.mjs) is compiled from [TypeScript](../src/action.ts) and checked for drift in CI.

[Back to Runbend](../README.md)
