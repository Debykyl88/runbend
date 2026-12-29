import type { Experiment, Result } from './core/experiment.ts';
import type { Graph } from './core/model.ts';
import { assumption, clock, compact, duration, md, models, project, report } from './report.ts';

export function sameChange(a: Experiment, b: Experiment) {
  const sameSet = (x: string[] = [], y: string[] = []) => {
    const ids = new Set(x);
    return ids.size === new Set(y).size && y.every((id) => ids.has(id));
  };
  if (a.kind === 'target')
    return (
      b.kind === 'target' && a.deadline === b.deadline && a.cap === b.cap && sameSet(a.locked, b.locked)
    );
  if (a.kind === 'step')
    return b.kind === 'step' && a.name === b.name && a.percent === b.percent && a.id === b.id;
  return b.kind === 'jobs' && a.percent === b.percent && sameSet(a.ids, b.ids);
}

function jobLabel(graph: Graph, id: string) {
  const name = compact(graph.nodes[graph.index.get(id) as number].job.name);
  return graph.nodes.some(({ job }) => job.id !== id && compact(job.name) === name)
    ? `${name} [${id}]`
    : name;
}

export function labelFor(graph: Graph, result: Result) {
  const e = result.experiment;
  const job = (id: string) => jobLabel(graph, id);
  if (e.kind === 'target') {
    const locked = e.locked?.length
      ? ` · fixed ${job(e.locked[0])}${e.locked.length > 1 ? ` + ${e.locked.length - 1} more` : ''}`
      : '';
    const title = result.plan?.feasible === false ? 'Unreachable' : 'Target';
    return `${title} ${clock(e.deadline)} · ${e.cap}% cap${locked}`;
  }
  if (e.kind === 'step') {
    const where = e.id ? job(e.id) : 'all matches';
    return `−${e.percent}% · ${e.name} · ${where}`;
  }
  const first = e.ids.slice(0, 2).map(job).join(' + ');
  return `−${e.percent}% · ${first}${e.ids.length > 2 ? ` + ${e.ids.length - 2} more` : ''}`;
}

/** B is always the editable result. Both projections start from the recorded run. */
export function difference(a: Result, b: Result) {
  const earlier = a.projection.elapsed - b.projection.elapsed;
  const more = b.projection.workSaved - a.projection.workSaved;
  const finish = earlier
    ? `B finishes ${duration(Math.abs(earlier))} ${earlier > 0 ? 'earlier' : 'later'}.`
    : 'Same finish.';
  const work = more
    ? `B cuts ${duration(Math.abs(more))} ${more > 0 ? 'more' : 'less'} job time.`
    : 'Same total job time cut.';
  return `${finish} ${work}`;
}

export const warning = 'Unreachable targets show the earliest finish at the selected cap.';

export function compareReport(graph: Graph, a: Result, b: Result) {
  return {
    format: 'runbend/comparison-v1',
    unit: 'seconds',
    a: report(graph, a),
    b: report(graph, b),
    delta: {
      projected: b.projection.elapsed - a.projection.elapsed,
      saved: b.projection.saved - a.projection.saved,
      workSaved: b.projection.workSaved - a.projection.workSaved,
    },
  };
}

export function compareTerminal(graph: Graph, a: Result, b: Result) {
  const { run } = graph;
  const rows = [a, b];
  return [
    `Runbend   ${run.title}  /  ${models[run.model]}  /  observed ${duration(graph.baseline)}`,
    ...(run.source ? [run.source] : []),
    '',
    ...rows.map((r, i) => `${i ? 'B' : 'A'}   ${labelFor(graph, r)}`),
    '',
    '             Finish   Elapsed saved    Job time cut',
    ...rows.map(
      ({ projection: p }, i) =>
        `${i ? 'B' : 'A'}  ${clock(p.elapsed).padStart(16)}${clock(p.saved).padStart(16)}${clock(p.workSaved).padStart(16)}`,
    ),
    '',
    difference(a, b),
    ...(rows.some((r) => r.plan?.feasible === false) ? [warning] : []),
    assumption,
    ...run.notes.map((n) => `! ${n}`),
  ].join('\n');
}

export function compareMarkdown(graph: Graph, a: Result, b: Result) {
  const { run } = graph;
  const rows = [a, b];
  const lines = [
    `### ${md(run.title)} · Runbend comparison`,
    '',
    `Observed **${duration(graph.baseline)}**. Each alternative starts from the same run.`,
    '',
    '| Option | Change | Finish | Elapsed saved | Job time cut |',
    '|:--|:--|--:|--:|--:|',
    ...rows.map((result, i) => {
      const { elapsed, saved, workSaved } = result.projection;
      return `| ${i ? 'B' : 'A'} | ${md(labelFor(graph, result))} | ${duration(elapsed)} | ${duration(saved)} | ${duration(workSaved)} |`;
    }),
    '',
    `**${difference(a, b)}**`,
    '',
  ];
  if (rows.some((r) => r.plan?.feasible === false)) lines.push(warning, '');
  // Resolve grouped experiments and target plans to actual job names.
  for (const [i, row] of rows.entries()) {
    if (
      row.experiment.kind === 'target' ||
      (row.experiment.kind === 'jobs' && row.experiment.ids.length > 2)
    ) {
      const cuts = row.projection.times.flatMap((time, j) =>
        time.cut ? [`${md(graph.nodes[j].job.name)} (−${duration(time.cut)})`] : [],
      );
      if (cuts.length)
        lines.push(
          `**${i ? 'B' : 'A'} cuts** · ${cuts.slice(0, 30).join(', ')}${cuts.length > 30 ? ` and ${cuts.length - 30} more` : ''}`,
          '',
        );
    }
  }
  lines.push(`${models[run.model]}. ${assumption}`);
  for (const note of run.notes) lines.push(`- ${md(note)}`);
  lines.push('', `${run.source ? `[Original run](${run.source}) · ` : ''}[Runbend](${project})`);
  return lines.join('\n');
}
