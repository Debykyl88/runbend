import type { Experiment } from '../core/experiment.ts';
import { reference, runURL } from '../input/url.ts';
import { parseTime, website } from '../report.ts';
import type { Session } from './state.ts';

export interface Scenario {
  source: string;
  experiment: Experiment;
}

const maxLength = 4000;

function invalid(): never {
  throw new Error('Invalid scenario link. Open the example or load a completed run.');
}

/** No JSON snapshots, workflow definitions, or credentials can be encoded here. */
export function scenarioLink(s: Session): string | undefined {
  // A local file may look like an API response or include a public source URL.
  // Never infer that its contents are public from the data itself.
  if (s.origin === 'local') return;
  const params = new URLSearchParams();
  if (s.origin === 'demo') params.set('demo', 'vite');
  else {
    const { repo, id, attempt } = reference(s.graph.run.source ?? '');
    if (!attempt) return;
    params.set('run', `${repo}/${id}/${attempt}`);
  }
  const e = s.result.experiment;
  if (e.kind === 'target') {
    params.set('target', String(e.deadline));
    params.set('cap', String(e.cap));
    if (e.locked?.length) params.set('lock', e.locked.join(','));
  } else {
    if (e.kind === 'step') {
      params.set('step', e.name);
      if (e.id) params.set('job', e.id);
    } else params.set('job', e.ids.join(','));
    params.set('cut', String(e.percent));
  }
  const url = `${website}#${params}`;
  if (url.length > maxLength) throw new Error('This link is too long. Export interactive HTML instead.');
  return url;
}

/** Decode instructions only. The caller must ask before fetching any public run. */
export function readScenario(hash: string): Scenario | undefined {
  if (!/^#(demo|run)=/.test(hash)) return;
  if (hash.length > maxLength) invalid();
  const fields = new URLSearchParams(hash.slice(1));
  const take = (key: string) => {
    const all = fields.getAll(key);
    if (all.length > 1 || all[0] === '') invalid();
    fields.delete(key);
    return all[0] as string | undefined;
  };
  const percentage = (key: string) => {
    const raw = take(key) ?? '50';
    if (!/^(?:\d{1,2}|100)$/.test(raw)) invalid();
    return Number(raw);
  };
  const ids = (key: string) => {
    const value = take(key);
    if (!value) return [];
    const items = value.split(',');
    if (items.some((id) => !/^[1-9]\d{0,18}$/.test(id)) || new Set(items).size !== items.length)
      invalid();
    return items;
  };

  let source: string;
  const demo = take('demo');
  if (demo !== undefined) {
    if (demo !== 'vite') invalid();
    source = 'vite';
  } else {
    const match = /^([a-z0-9-]{1,39}\/[a-z0-9_.-]{1,100})\/([1-9]\d{0,18})\/([1-9]\d{0,5})$/i.exec(
      take('run') ?? '',
    );
    if (!match || /\/\.{1,2}$/.test(match[1])) invalid();
    source = runURL({ repo: match[1], id: match[2], attempt: Number(match[3]) });
  }

  let experiment: Experiment;
  const target = take('target');
  if (target !== undefined) {
    experiment = {
      kind: 'target',
      deadline: parseTime(target),
      cap: percentage('cap'),
      locked: ids('lock'),
    };
  } else {
    const jobs = ids('job');
    const step = take('step');
    const percent = percentage('cut');
    if (step) {
      if (jobs.length > 1) invalid();
      experiment = { kind: 'step', name: step, id: jobs[0], percent };
    } else {
      if (!jobs.length) invalid();
      experiment = { kind: 'jobs', ids: jobs, percent };
    }
  }
  if (fields.size > 0) invalid();
  return { source, experiment };
}
