import type { Graph, Job } from './model.ts';
import { seconds } from './model.ts';

/** Total whole seconds to take off each job. IDs, never display labels, are keys. */
export type Cuts = ReadonlyMap<string, number>;
export interface Timing {
  start: number;
  finish: number;
  cut: number;
  /** Extra seconds this job could take without moving the finish. */
  slack: number;
}

export interface Projection {
  elapsed: number;
  saved: number;
  workSaved: number;
  times: Timing[];
}

export function fraction(duration: number, percent: number): number {
  if (!seconds(percent, 100)) throw new Error('Use an integer percentage between 0 and 100.');
  return Math.floor((duration * percent) / 100);
}

export function replay(graph: Graph, cuts: Cuts = new Map()): Projection {
  let workSaved = 0;
  for (const [id, value] of cuts) {
    const i = graph.index.get(id);
    if (i === undefined || !seconds(value, graph.nodes[i].job.duration)) {
      throw new Error('Unknown job or cut outside its duration.');
    }
    workSaved += value;
  }
  const times: Timing[] = [];
  let elapsed = 0;
  for (const { job, parents, gap } of graph.nodes) {
    let ready = 0;
    for (const p of parents) ready = Math.max(ready, times[p].finish);
    const start = ready + gap;
    const cut = cuts.get(job.id) ?? 0;
    const finish = start + job.duration - cut;
    elapsed = Math.max(elapsed, finish);
    times.push({ start, finish, cut, slack: 0 });
  }

  // Every job can gate completion. A parent can also use its child's float,
  // plus the time it currently spends waiting for other parents at the join.
  const deadlines = new Array<number>(times.length).fill(elapsed);
  for (let i = times.length - 1; i >= 0; i--) {
    const time = times[i];
    time.slack = deadlines[i] - time.finish;
    const { parents, gap } = graph.nodes[i];
    for (const p of parents) {
      deadlines[p] = Math.min(deadlines[p], time.start - gap + time.slack);
    }
  }
  return { elapsed, saved: graph.baseline - elapsed, workSaved, times };
}

/** What changes if we shorten just this one job in the current scenario? */
export function gain(graph: Graph, base: Projection, i: number, extra: number): number {
  if (base.times[i].slack > 0 || !extra) return 0;
  const ends = new Array<number>(graph.nodes.length);
  let elapsed = 0;
  for (let k = 0; k < graph.nodes.length; k++) {
    const { parents, gap, job } = graph.nodes[k];
    let ready = 0;
    for (const p of parents) ready = Math.max(ready, ends[p]);
    const remaining = job.duration - base.times[k].cut;
    ends[k] = ready + gap + (k === i ? Math.max(0, remaining - extra) : remaining);
    elapsed = Math.max(elapsed, ends[k]);
  }
  return base.elapsed - elapsed;
}

export interface Opportunity {
  job: Job;
  cut: number;
  saved: number;
}

export function rank(graph: Graph, percent = 50): Opportunity[] {
  const base = replay(graph);
  return graph.nodes
    .map(({ job }, i) => {
      const cut = fraction(job.duration, percent);
      return { job, cut, saved: gain(graph, base, i, cut) };
    })
    .sort((a, b) => b.saved - a.saved || b.cut - a.cut);
}

/** Apply a percentage to the measured time of all steps with an exact name. */
export function stepCuts(graph: Graph, name: string, percent: number): Map<string, number> {
  const cuts = new Map<string, number>();
  for (const { job } of graph.nodes) {
    const matches = job.steps.filter((s) => s.name === name);
    if (matches.length) {
      const total = matches.reduce((sum, step) => sum + step.duration, 0);
      cuts.set(job.id, fraction(total, percent));
    }
  }
  if (!cuts.size) throw new Error('No timed step has that exact name.');
  return cuts;
}
