import type { Graph } from './model.ts';
import { fraction, type Projection, rank, replay, stepCuts } from './replay.ts';
import { type Plan, target } from './target.ts';

export type Experiment =
  | { kind: 'jobs'; ids: string[]; percent: number }
  | { kind: 'step'; name: string; id?: string; percent: number }
  | { kind: 'target'; deadline: number; cap: number; locked?: string[] };

export interface Result {
  experiment: Experiment;
  projection: Projection;
  plan?: Plan;
}

export function suggest(graph: Graph, percent = 50): Experiment {
  return { kind: 'jobs', ids: [rank(graph, percent)[0].job.id], percent };
}

export function evaluate(graph: Graph, experiment: Experiment): Result {
  switch (experiment.kind) {
    case 'target': {
      const plan = target(graph, experiment.deadline, experiment.cap, experiment.locked);
      return { experiment, plan, projection: replay(graph, plan.cuts) };
    }
    case 'step': {
      const cuts = stepCuts(graph, experiment.name, experiment.percent);
      if (experiment.id !== undefined) {
        const value = cuts.get(experiment.id);
        if (value === undefined) throw new Error('This job does not have a timed step with that name.');
        return { experiment, projection: replay(graph, new Map([[experiment.id, value]])) };
      }
      return { experiment, projection: replay(graph, cuts) };
    }
    case 'jobs': {
      if (!experiment.ids.length) throw new Error('Select at least one job.');
      const cuts = new Map<string, number>();
      for (const id of experiment.ids) {
        const index = graph.index.get(id);
        if (index === undefined) throw new Error('Selected job is missing from this run.');
        cuts.set(id, fraction(graph.nodes[index].job.duration, experiment.percent));
      }
      return { experiment, projection: replay(graph, cuts) };
    }
    default:
      throw new Error('Unknown experiment.');
  }
}
