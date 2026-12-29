import type { Result } from './core/experiment.ts';
import type { Graph, Run } from './core/model.ts';
import { seconds } from './core/model.ts';
import { rank } from './core/replay.ts';

export const project = 'https://github.com/chidori31/runbend';
export const website = 'https://chidori31.github.io/runbend/';
export const models: Record<Run['model'], string> = {
  needs: 'Workflow dependencies',
  partial: 'Partial dependencies',
  fixed: 'Fixed starts',
  manual: 'Custom dependencies',
};
export const assumption =
  'Root starts and observed gaps stay fixed. Runner contention and billing are outside the model.';

export function compact(name: string): string {
  return name
    .replace(/\bmacos-latest\b/gi, 'macOS')
    .replace(/\bwindows-latest\b/gi, 'Windows')
    .replace(/\bubuntu-latest\b/gi, 'Ubuntu');
}

export function clock(n: number): string {
  const pad = (v: number) => String(v).padStart(2, '0');
  if (n >= 3600) return `${Math.floor(n / 3600)}:${pad(Math.floor(n / 60) % 60)}:${pad(n % 60)}`;
  return `${Math.floor(n / 60)}:${pad(n % 60)}`;
}

export function duration(n: number): string {
  const hours = Math.floor(n / 3600);
  const minutes = Math.floor(n / 60) % 60;
  const secs = n % 60;
  return [hours ? `${hours}h` : '', minutes ? `${minutes}m` : '', secs || !n ? `${secs}s` : '']
    .filter(Boolean)
    .join(' ');
}

export function parseTime(value: string): number {
  const text = value.trim();
  const parts = /^(?:(\d+):)?(\d+):([0-5]\d)$/.exec(text);
  let total = Number.NaN;
  if (parts && (!parts[1] || Number(parts[2]) < 60)) {
    total = Number(parts[1] ?? 0) * 3600 + Number(parts[2]) * 60 + Number(parts[3]);
  } else if (/^\d+$/.test(text)) total = Number(text);
  else {
    const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(text.replace(/\s+/g, ''));
    if (m && text) total = Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
  }
  if (!seconds(total)) throw new Error('Use whole seconds, 4m30s or 4:30 for a target time.');
  return total;
}

export function summary(result: Pick<Result, 'experiment'>): string {
  const e = result.experiment;
  if (e.kind === 'target')
    return `Finish by ${duration(e.deadline)} with at most ${e.cap}% off each eligible job${e.locked?.length ? ` (${e.locked.length} locked)` : ''}`;
  if (e.kind === 'step')
    return `Cut “${e.name}” by ${e.percent}% ${e.id ? 'in one job' : 'in all matching jobs'}`;
  return `Cut ${e.ids.length === 1 ? 'one job' : `${e.ids.length} jobs`} by ${e.percent}%`;
}

export function report(graph: Graph, result: Result) {
  const { run, nodes, baseline, work } = graph;
  const { experiment, projection: p, plan } = result;
  const jobs = nodes.map(({ job }, i) => ({
    id: job.id,
    name: job.name,
    needs: job.needs,
    observedStart: job.start,
    duration: job.duration,
    projectedStart: p.times[i].start,
    projectedFinish: p.times[i].finish,
    cut: p.times[i].cut,
    slack: p.times[i].slack,
  }));
  return {
    format: 'runbend/report-v1',
    unit: 'seconds',
    title: run.title,
    source: run.source,
    model: run.model,
    assumption,
    notes: run.notes,
    skipped: run.skipped,
    experiment,
    observed: baseline,
    projected: p.elapsed,
    saved: p.saved,
    work,
    workSaved: p.workSaved,
    target: plan
      ? { feasible: plan.feasible, earliest: plan.earliest, minimumCut: plan.minimum }
      : undefined,
    jobs,
  };
}

export function md(text: string): string {
  return text
    .replace(/[\r\n]/g, ' ')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replace(/[\\|`*_[\]()!~#]/g, '\\$&')
    .replaceAll('@', '&#64;');
}

export function markdown(graph: Graph, result: Result): string {
  const r = report(graph, result);
  const lines = [`### ${md(r.title)} · Runbend estimate`, '', `${md(summary(result))}.`, ''];
  if (r.target && !r.target.feasible) {
    lines.push(
      `**Target unreachable.** The earliest modeled finish is ${duration(r.target.earliest)} at the cap on every eligible job.`,
      '',
    );
  }
  lines.push(
    `**${duration(r.observed)} → ${duration(r.projected)}** · ${duration(r.saved)} elapsed saved · ${duration(r.workSaved)} less total job time`,
    '',
  );
  if (r.target?.feasible)
    lines.push(`Minimum total cut for this target under the model: **${duration(r.workSaved)}**.`, '');
  const changed = r.jobs.filter((j) => j.cut).sort((a, b) => b.cut - a.cut);
  if (changed.length) {
    lines.push('| Job | Before | Cut | After |', '|:----|-------:|----:|------:|');
    for (const j of changed.slice(0, 30)) {
      lines.push(
        `| ${md(j.name)} | ${duration(j.duration)} | ${duration(j.cut)} | ${duration(j.duration - j.cut)} |`,
      );
    }
    if (changed.length > 30) lines.push('', `Plus ${changed.length - 30} more modified jobs.`);
    lines.push('');
  }
  if (
    r.experiment.kind === 'jobs' &&
    r.experiment.ids.length === 1 &&
    !r.saved &&
    r.experiment.percent
  ) {
    lines.push('This job alone does not move the finish. Try a group of jobs or a target time.', '');
  }
  lines.push(`${models[r.model]}. ${assumption}`);
  for (const note of r.notes) lines.push(`- ${md(note)}`);
  lines.push('', `${r.source ? `[Original run](${r.source}) · ` : ''}[Runbend](${project})`);
  return lines.join('\n');
}

export function terminal(graph: Graph, result: Result): string {
  const r = report(graph, result);
  const lines = [
    `Runbend   ${r.title}  /  ${r.jobs.length} jobs  /  ${models[r.model]}`,
    ...(r.source ? [r.source] : []),
    '',
    summary(result),
  ];
  if (r.target) {
    lines.push(
      r.target.feasible
        ? `Minimum total cut   ${duration(r.workSaved)}`
        : `Unreachable. Best time at the cap on every eligible job is ${duration(r.target.earliest)}.`,
    );
  }
  lines.push(
    `Elapsed   ${duration(r.observed)} -> ${duration(r.projected)}   (save ${duration(r.saved)})`,
    `Job time  ${duration(r.work)} -> ${duration(r.work - r.workSaved)}   (cut ${duration(r.workSaved)})`,
    '',
  );
  for (const j of r.jobs.filter((j) => j.cut).sort((a, b) => b.cut - a.cut)) {
    lines.push(`  -${duration(j.cut).padEnd(10)} ${j.name}  [${j.id}]`);
  }
  if (r.experiment.kind === 'jobs') {
    lines.push(
      '',
      `Individual scenarios at ${r.experiment.percent}%   (each from baseline)`,
      '  Elapsed saved  Job cut       Job',
    );
    for (const row of rank(graph, r.experiment.percent).slice(0, 5)) {
      lines.push(`  ${duration(row.saved).padEnd(15)}${duration(row.cut).padEnd(14)}${row.job.name}`);
    }
  }
  lines.push('', assumption, ...r.notes.map((n) => `! ${n}`));
  return lines.join('\n');
}
