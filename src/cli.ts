import { readFile, stat, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { type Experiment, evaluate, suggest } from './core/experiment.ts';
import type { Graph } from './core/model.ts';
import { fetchRun } from './input/github.ts';
import { fileLimit, parseJSON, read } from './input/read.ts';
import sample from './input/sample.json' with { type: 'json' };
import { markdown, parseTime, report, terminal } from './report.ts';

export const usage = `Runbend — explore GitHub Actions timing

  runbend --demo [options]
  runbend <run-url | jobs.json | snapshot.json | -> [options]

Scenarios
  --job NAME_OR_ID     Shorten a job. Repeat for a group.
  --step NAME          Shorten a named step across jobs or in one --job.
  --percent N          Whole percent to remove, default 50.
  --target TIME        Find a minimum total cut for 4m30s, 4:30 or 270.
  --cap N              Max percentage cut per job for --target, default 50.
  --lock NAME_OR_ID    Keep a job's duration fixed in a plan. Repeatable.

Data and output
  --workflow FILE      Read local YAML to resolve job dependencies.
  --auth               Use GH_TOKEN or GITHUB_TOKEN for this GitHub URL.
  --json               Print the timing report as JSON.
  --markdown           Print a pull request summary.
  --snapshot FILE      Save reusable timing data. Contains job and step names.
  --html FILE          Write a self-contained, interactive report.
  --version, --help    Print the version or this help.

With no scenario, try the job with the largest projected saving.
Exit codes: 0 success, 1 input or runtime error, 2 unreachable target.
`;

function percentage(value: string | undefined): number {
  if (value === undefined) return 50;
  if (!/^(?:\d{1,2}|100)$/.test(value)) throw new Error('Expected an integer percentage from 0 to 100.');
  return Number(value);
}

function resolveJob(graph: Graph, name: string): string {
  if (graph.index.has(name)) return name;
  const matches = graph.run.jobs.filter((j) => j.name === name);
  if (!matches.length) throw new Error('No job with that name or ID. Inspect --json for exact values.');
  if (matches.length > 1) throw new Error('Multiple jobs have that name. Pass the ID from --json.');
  return matches[0].id;
}

async function local(path: string, maximum = fileLimit): Promise<string> {
  if (path === '-') {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of process.stdin) {
      size += chunk.length;
      if (size > maximum) throw new Error('Standard input exceeds the size limit.');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
  }
  const info = await stat(path);
  if (!info.isFile() || info.size > maximum)
    throw new Error('Expected a regular file within the size limit.');
  return readFile(path, 'utf8');
}

export function embed(template: string, data: unknown): string {
  const marker = '<script id="seed" type="application/json">{}</script>';
  if (!template.includes(marker)) throw new Error('Invalid viewer template.');
  const payload = JSON.stringify(data).replaceAll('<', '\\u003c');
  return template.replace(marker, () => marker.replace('{}', () => payload));
}

export async function cli(
  args: string[],
  version: string,
  viewer: string,
): Promise<{ code: number; output: string }> {
  const { values: v, positionals } = parseArgs({
    args,
    allowPositionals: true,
    strict: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
      demo: { type: 'boolean' },
      auth: { type: 'boolean' },
      workflow: { type: 'string' },
      job: { type: 'string', multiple: true },
      step: { type: 'string' },
      percent: { type: 'string' },
      target: { type: 'string' },
      cap: { type: 'string' },
      lock: { type: 'string', multiple: true },
      json: { type: 'boolean' },
      markdown: { type: 'boolean' },
      html: { type: 'string' },
      snapshot: { type: 'string' },
    },
  });
  if (v.version) return { code: 0, output: version };
  if (v.help || !args.length) return { code: 0, output: usage };
  if (positionals.length !== (v.demo ? 0 : 1))
    throw new Error('Pass --demo or one URL or JSON file. See --help.');
  if (v.json && v.markdown) throw new Error('Choose one of --json and --markdown.');
  if (v.target !== undefined && (v.job || v.step !== undefined || v.percent !== undefined)) {
    throw new Error('--target cannot be combined with --job, --step or --percent.');
  }
  if (v.target === undefined && v.cap !== undefined) throw new Error('--cap requires --target.');
  if (v.target === undefined && v.lock) throw new Error('--lock requires --target.');
  if (v.step !== undefined && (v.job?.length ?? 0) > 1)
    throw new Error('A step can be scoped to one job or all jobs.');
  if (v.demo && v.workflow) throw new Error('The demo already includes resolved dependencies.');
  if (v.workflow === '-' && positionals[0] === '-') throw new Error('Only one input can use stdin.');
  const input = positionals[0] ?? '';
  const remote = /^https?:/i.test(input);
  if (v.auth && !remote) throw new Error('--auth requires a GitHub run URL.');
  const token = v.auth ? process.env.GH_TOKEN || process.env.GITHUB_TOKEN : undefined;
  if (v.auth && !token) throw new Error('Set GH_TOKEN or GITHUB_TOKEN in the environment first.');
  const workflow = v.workflow ? await local(v.workflow, 1024 * 1024) : undefined;
  const graph = v.demo
    ? read(sample)
    : remote
      ? await fetchRun(input, { token, workflow })
      : read(parseJSON(await local(input)), { workflow });
  const ids = [...new Set((v.job ?? []).map((name) => resolveJob(graph, name)))];
  const percent = percentage(v.percent);
  let experiment: Experiment;
  if (v.target !== undefined)
    experiment = {
      kind: 'target',
      deadline: parseTime(v.target),
      cap: percentage(v.cap),
      locked: [...new Set(v.lock?.map((name) => resolveJob(graph, name)))],
    };
  else if (v.step !== undefined) experiment = { kind: 'step', id: ids[0], name: v.step, percent };
  else if (ids.length) experiment = { kind: 'jobs', ids, percent };
  else experiment = suggest(graph, percent);
  const result = evaluate(graph, experiment);
  if (v.html) {
    const html = embed(viewer, { run: graph.run, experiment });
    await writeFile(v.html, html, { flag: 'wx', mode: 0o600 });
  }
  if (v.snapshot)
    await writeFile(v.snapshot, `${JSON.stringify(graph.run, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  const output = v.json
    ? JSON.stringify(report(graph, result), null, 2)
    : v.markdown
      ? markdown(graph, result)
      : terminal(graph, result);
  return { code: result.plan?.feasible === false ? 2 : 0, output };
}
