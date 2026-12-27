# Timing snapshot v1

A snapshot describes one observed schedule. Author one by hand, or export it from the viewer or CLI. The example below is also available as [a JSON file](../examples/fork.json).

```json
{
  "format": "runbend/v1",
  "title": "Parallel tests",
  "model": "manual",
  "jobs": [
    { "id": "build", "name": "Build", "start": 2, "duration": 30 },
    { "id": "web", "name": "Web", "start": 34, "duration": 60, "needs": ["build"] },
    { "id": "api", "name": "API", "start": 34, "duration": 60, "needs": ["build"] },
    { "id": "ship", "name": "Package", "start": 96, "duration": 10, "needs": ["web", "api"] }
  ]
}
```

The run ends at 106 seconds. Cutting Web alone saves zero elapsed seconds. Cutting Build by 10 seconds saves all 10. Run `node dist/runbend.mjs examples/fork.json --target 1:36` to try the solver.

## Fields

- `format` must be `runbend/v1`. Use a short `title`. An optional `source` must be a GitHub Actions run URL.
- `model` is `manual` for explicit dependencies. Exported graphs use `needs` for workflow matches, `partial` for incomplete inference or `fixed` for independent starts. The actual links are the `needs` arrays.
- `jobs` is an array of 1–1,000 jobs, in any order. Each has a unique `id`, a nonempty `name`, and whole nonnegative seconds for `start` and `duration`. Zero duration is allowed if the overall run has positive length.
- IDs use letters, numbers, underscores, dots or dashes, up to 80 characters. Numeric IDs must be safe nonnegative integers. Display names can repeat.
- `needs` lists parent IDs. Parents must finish by the stated start. Omitted `needs` means the start is fixed. Cycles, unknown parents and duplicate edges are rejected.
- Optional `steps` is an array of objects like `{"name":"Compile","duration":12}`. Use non-overlapping durations totaling at most the job duration. Duplicate step names are aggregated within the same job.
- Optional `skipped` counts excluded jobs. Optional `notes` is an array of short strings.
- Times must fit in a 90-day window. Runbend accepts at most 50,000 edges and 30,000 steps. The viewer file limits are 16 MiB for JSON and 1 MiB for workflow YAML.

A run exported by the CLI contains no logs, raw YAML or token fields. Names can still reveal private details. Sanitize them before publishing a reproduction.

[Back to Runbend](../README.md)
