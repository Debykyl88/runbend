# From one run to a time budget

Runbend answers two questions on the same directed acyclic graph.

1. If some durations shrink, when would this run finish?
2. Which job durations could we shorten to meet a deadline with the smallest total number of seconds removed?

The second question is a special case of the [project time–cost tradeoff](https://www.cmu.edu/cee/projects/PMbook/11_Advanced_Scheduling_Techniques.html) with a uniform price of one per second. It says nothing about which job is cheapest for an engineer to optimize.

## Build a schedule

The [importer](../src/input/github.ts) loads metadata and [jobs for one attempt](https://docs.github.com/en/rest/actions/workflow-jobs#list-jobs-for-a-workflow-run-attempt). It tries to match their display names to [workflow job definitions and needs](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idneeds) at the head SHA reported by GitHub.

- Exact labels take precedence. The matcher also recognizes reusable-call prefixes, automatic matrix suffixes and the literal parts of templated names. It never evaluates expressions.
- A dependency on a matrix fans in the matched timed jobs. Skipped jobs do not contribute durations.
- Unmatched names, missing parents and impossible timestamps keep the affected start fixed. Reusable calls use only outer links. Inspect the resulting graph before relying on it. Some matrices and generated or changed workflow files can still produce plausible but incorrect matches.
- Without YAML, all starts are absolute. For precision, edit a [snapshot](snapshot.md) with explicit dependencies.
- For step experiments, both sides of any overlap and intervals outside the job are omitted. Step cuts assume a serial reduction to the parent job.
- The clock starts at `run_started_at` or the first active job if no usable attempt start is available. The finish is the last timed job. This excludes later metadata updates and may differ from when a particular PR can merge.

## Forward replay

Let `d[i]` be a job duration and `gap[i]` its observed start minus the latest observed parent finish. A root's gap is its observed start offset. The maximum over an empty set is zero.

```text
ready[i]  = max(finish[parent] for parent in needs[i])
start[i]  = ready[i] + gap[i]
finish[i] = start[i] + d[i] - cut[i]
elapsed   = max(finish)
```

An induction in topological order shows that zero cuts reproduce the input exactly. Multiple paths can tie. The reverse pass gives each job a latest allowable finish. Initially every job can finish by `elapsed`. Each child then tightens its parents' deadlines to the child's latest start minus its gap. The difference between the latest and projected finish is slack. Zero slack marks every critical path, including ties.

Both passes use linear time and space in jobs plus links. A job can have zero slack yet offer zero individual savings when another path ties it. See [the fork example](../examples/fork.json).

## Inverse problem

Given deadline `T`, let `c[i]` be the maximum cut, rounded down from the percentage cap. A locked job has `c[i] = 0`. First replay at every cap. This is the earliest possible finish by monotonicity. If even that misses `T`, return an explicit infeasible result. If the original run meets `T`, the optimum is zero.

For the remaining cases, give each job two vertices, start and end. Introduce a source at time 0 and a sink at time `T`. The constraints on event times `t` are

```text
t[start] >= t[parent end] + gap        for every parent
t[start] >= gap                        for roots
t[end]   >= t[start] + d - cut
t[sink]  >= t[end]                     for every job
0 <= cut <= c
```

Minimize `sum(cut)`. Waiting is permitted in these inequalities. Replaying a solution at the earliest allowed times can only improve its finish.

### A lower bound from flow

Give each fixed constraint an arc with weight equal to its required time difference and unbounded capacity. For a job use two parallel start-to-end arcs.

| Capacity | Weight |
| ---: | ---: |
| 1 | Original duration `d` |
| Unbounded | Shortest allowed duration `d - c` |

Send any nonnegative integral flow of value `F` from source to sink. Its total weight minus `F × T` is a lower bound on the objective.

To see why, for a fixed arc its weight is at most the difference of the endpoint times. For a job's first arc it can exceed that difference by at most `cut`, charged at most once thanks to capacity one. The second arc contributes no excess. Sum over the flow. Interior time differences cancel by flow conservation, leaving `F × T` and at most the sum of cuts.

### Reaching the bound

[The solver](../src/core/target.ts) augments one unit along the highest-weight residual path while its weight exceeds `T`. Reverse arcs allow earlier choices to be undone. Each augmentation raises the lower bound by the path weight minus `T`.

1. Start with the observed timestamps as feasible potentials. An arc's loss is `time[v] - time[u] - weight`, initially nonnegative.
2. Run Dijkstra from the source on residual losses. Subtract the shortest losses from the potentials. The new potentials satisfy every residual arc and make the chosen path tight. Its reverse arcs have zero loss.
3. Include a direct source-to-sink arc of weight `T` to keep the sink anchored. It never carries flow. Continue processing reachable vertices beyond the sink to propagate its constraint through reverse arcs.
4. Stop when the best path has weight `T`. For each job recover `max(0, d - (time[end] - time[start]))`. Residual forward arcs ensure the cap and fixed constraints. A positive cut requires a saturated first arc. Each arc with flow is tight, except for the exact excess of a saturated first arc. Summing recovers equality with the bound.

Every improving unit must justify at least one full-duration arc. More formally, a flow of value greater than the job count decomposes into paths, at least one of which uses only fixed and minimum-duration arcs. That path has weight at most `T` by the initial feasibility check. Removing it cannot worsen the dual objective, so the strictly improving augmentations stop within the job count. Capacity `number of jobs + 1` suffices for unbounded arcs.

For `n` jobs and `m` links, the worst-case running time is `O(n (n+m) log(n+m))` with a binary heap. Storage is `O(n+m)`. All arithmetic uses whole seconds. The solver checks the recovered cap limits, replays the plan and verifies equality to the flow lower bound before returning a feasible result. The plan need not be unique.

### Independent checks

[The tests](../test/core.test.ts) generate 600 seeded DAGs with up to six jobs, nonzero gaps, ties, different caps and fixed jobs. An independent enumerator tries every allowed assignment and checks every deadline from zero to the original finish. This includes cases where shortening just one critical job gives no improvement.

## Where the model stops

A runner may become available at a different time, a cache hit may change another job, and an approval may be tied to a wall clock. Concurrency groups, `max-parallel`, reused workflow internals and dynamic scheduling are not resimulated. The observed gaps absorb their past effects. A real rerun is the check on a proposed change.

[Back to Runbend](../README.md)
