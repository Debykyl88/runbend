import type { Experiment } from '../core/experiment.ts';
import { reference, runURL } from '../input/url.ts';
import { parseTime, website } from '../report.ts';
import type { Session } from './state.ts';

export interface Scenario {
  source: string;
  experiment: Experiment;
  pinned?: Experiment;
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
  const put = (e: Experiment, prefix = '') => {
    if (e.kind === 'target') {
      params.set(`${prefix}target`, String(e.deadline));
      params.set(`${prefix}cap`, String(e.cap));
      if (e.locked?.length) params.set(`${prefix}lock`, e.locked.join(','));
    } else {
      if (e.kind === 'step') {
        params.set(`${prefix}step`, e.name);
        if (e.id) params.set(`${prefix}job`, e.id);
      } else params.set(`${prefix}job`, e.ids.join(','));
      params.set(`${prefix}cut`, String(e.percent));
    }
  };
  put(s.result.experiment);
  if (s.pinned) put(s.pinned.experiment, 'a_');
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

  const read = (prefix = ''): Experiment => {
    const target = take(`${prefix}target`);
    if (target !== undefined) {
      return {
        kind: 'target',
        deadline: parseTime(target),
        cap: percentage(`${prefix}cap`),
        locked: ids(`${prefix}lock`),
      };
    }
    const jobs = ids(`${prefix}job`);
    const step = take(`${prefix}step`);
    const percent = percentage(`${prefix}cut`);
    if (step) {
      if (jobs.length > 1) invalid();
      return { kind: 'step', name: step, id: jobs[0], percent };
    }
    if (!jobs.length) invalid();
    return { kind: 'jobs', ids: jobs, percent };
  };
  const experiment = read();
  const pinned = [...fields.keys()].some((key) => key.startsWith('a_')) ? read('a_') : undefined;
  if (fields.size > 0) invalid();
  return pinned ? { source, experiment, pinned } : { source, experiment };
}
