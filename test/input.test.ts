import assert from 'node:assert/strict';
import test from 'node:test';
import { rank, replay, stepCuts } from '../src/core/replay.ts';
import { target } from '../src/core/target.ts';
import { fetchRun } from '../src/input/github.ts';
import { parseJSON, read } from '../src/input/read.ts';
import sample from '../src/input/sample.json' with { type: 'json' };
import { reference, runURL } from '../src/input/url.ts';

const url = 'https://github.com/demo/run/actions/runs/99';
const at = (s: number) => new Date(Date.UTC(2026, 1, 1, 0, 0, s)).toISOString();
const job = (id: number, name: string, start: number, duration: number) => ({
  id,
  name,
  run_id: 99,
  run_attempt: 1,
  status: 'completed',
  conclusion: 'success',
  started_at: at(start),
  completed_at: at(start + duration),
});
const meta = {
  id: 99,
  run_attempt: 1,
  name: 'Tests',
  status: 'completed',
  run_started_at: at(0),
  head_sha: 'a'.repeat(40),
  path: '.github/workflows/test.yml',
};
const jobs = [
  job(1, 'Prep', 1, 12),
  job(2, 'Build Linux', 14, 25),
  job(3, 'Build Mac', 15, 30),
  job(4, 'final', 46, 6),
];
const workflow = `jobs:
  setup:
    name: Prep
  build:
    name: Build \${{ matrix.os }}
    needs: setup
    strategy:
      matrix:
        os: [Linux, Mac]
  final:
    needs: [build]
`;

test('the bundled Vite example is replayable without the API', () => {
  const graph = read(sample);
  assert.equal(graph.baseline, 376);
  assert.equal(graph.work, 1233);
  assert.equal(graph.nodes.length, 9);
  const [best] = rank(graph);
  assert.equal(best.job.name, 'Build&Test: node-26, macos-latest');
  assert.equal(best.saved, 158);
  assert.equal(best.cut, 177);
  assert.equal(replay(graph, stepCuts(graph, 'Test serve', 50)).saved, 51);
  assert.equal(target(graph, 240).minimum, 136);
  assert.equal(target(graph, 180).feasible, false);
});

test('fan-in covers all matrix jobs and reads paginated responses', () => {
  const graph = read(
    [
      { jobs: jobs.slice(0, 2), total_count: 4 },
      { jobs: jobs.slice(2), total_count: 4 },
    ],
    { meta, workflow },
  );
  assert.equal(graph.run.model, 'needs');
  assert.deepEqual(
    graph.nodes.map((n) => n.gap),
    [1, 1, 2, 1],
  );
  assert.deepEqual(graph.nodes[3].parents, [1, 2]);
  assert.equal(replay(graph, new Map([['3', 20]])).saved, 6);
  assert.equal(read(graph.run).baseline, 52);
  assert.throws(() => read({ jobs, total_count: 5 }), /Incomplete/);
  assert.throws(() => read([{ ...jobs[0], run_id: 18 }, jobs[1]]), /Mixed/);
});

test('CLI output can be used without YAML, status or a workflow start', () => {
  const raw = {
    workflowName: 'CI',
    jobs: jobs.map((j) => ({
      databaseId: j.id,
      name: j.name,
      startedAt: j.started_at,
      completedAt: j.completed_at,
    })),
  };
  const graph = read(raw);
  assert.equal(graph.run.model, 'fixed');
  assert.equal(graph.run.title, 'CI');
  assert.equal(graph.baseline, 51);
  assert.equal(graph.run.notes.length, 2);
  assert.equal(replay(graph, new Map([['1', 10]])).saved, 0);
});

test('conflicting times or missing dependencies pin the affected join', () => {
  const data = jobs.map((j) => (j.id === 4 ? job(4, 'final', 40, 8) : j));
  const graph = read(data, { workflow });
  assert.equal(graph.run.model, 'partial');
  assert.equal(graph.nodes.find((n) => n.job.id === '4')?.parents.length, 0);
  assert.equal(graph.nodes.find((n) => n.job.id === '2')?.parents.length, 1);
  assert.equal(
    read(jobs, { workflow: workflow.replace('[build]', '[build, other]') }).run.model,
    'partial',
  );
});

test('name matching is literal, skips ambiguous templates and honors matrix suffixes', () => {
  const matrix = 'jobs: {test: {strategy: {matrix: {os: [linux]}}}, end: {needs: test}}';
  const graph = read([job(1, 'test (linux)', 0, 8), job(2, 'end', 8, 3)], { workflow: matrix });
  assert.deepEqual(graph.nodes[1].parents, [0]);
  const duplicate = `${workflow}  other:
    name: Build \${{ matrix.name }}
`;
  assert.equal(read(jobs, { workflow: duplicate }).run.model, 'partial');
  assert.equal(read(jobs, { workflow: 'jobs: [oops' }).run.model, 'fixed');
  assert.equal(read(jobs, { workflow: 'jobs: {}' }).run.model, 'fixed');
  assert.equal(read(jobs, { workflow: 'jobs: {unknown: {}}' }).run.model, 'fixed');
});

test('reusable workflow children retain only outer links', () => {
  const graph = read([jobs[0], job(2, 'Check / lint', 14, 5)], {
    workflow: 'jobs: {Prep: {}, calls: {name: Check, uses: ./tests.yml, needs: Prep}}',
  });
  assert.equal(graph.run.model, 'partial');
  assert.deepEqual(graph.nodes[1].parents, [0]);
  assert.match(graph.run.notes[0], /Reusable/);
});

test('skips and bad step intervals cannot inflate savings', () => {
  const a = {
    ...jobs[0],
    steps: [
      job(6, 'A', 1, 3),
      job(7, 'B', 2, 3),
      job(8, 'C', 7, 4),
      job(9, 'D', 12, 10),
      job(10, 'E', 11, 0),
    ],
  };
  const graph = read([a, { ...jobs[1], conclusion: 'skipped', started_at: null, completed_at: null }], {
    meta,
  });
  assert.equal(graph.run.skipped, 1);
  assert.deepEqual(graph.nodes[0].job.steps, [{ name: 'C', duration: 4 }]);
  assert.match(graph.run.notes.join(' '), /3 step/);
});

test('invalid or incomplete data fails with an actionable diagnostic', () => {
  assert.throws(() => read({}), /Expected/);
  assert.throws(() => read([]), /No timed/);
  assert.throws(() => read([{ ...jobs[0], completed_at: null }]), /unfinished/);
  assert.throws(() => read([{ ...jobs[0], status: 'waiting' }]), /unfinished/);
  assert.throws(() => read({ format: 'runbend/v2' }), /Unsupported/);
  assert.throws(() => read({ ...sample, model: 'other' }), /Unrecognized/);
  assert.throws(() => read({ ...sample, source: 'javascript:alert(1)' }), /Paste/);
  assert.throws(() => read([{ ...jobs[0], id: null }]), /ID/);
  assert.throws(() => read([{ ...jobs[0], name: '' }]), /name/);
  assert.throws(() => parseJSON('not json'), /Invalid JSON/);
  assert.equal(read(parseJSON(`\uFEFF${JSON.stringify(jobs)}`)).nodes.length, 4);
});

test('only canonical GitHub URLs are accepted', () => {
  assert.equal(runURL(reference(`${url}/job/121?x=3#step:1:2`)), url);
  assert.equal(reference(`${url}/attempts/2`).attempt, 2);
  for (const bad of [
    'xxx',
    url.replace('https', 'http'),
    url.replace('github.com', 'github.com.invalid'),
    url.replace('github', 'user@github'),
    `${url}/../jobs`,
    `${url}/attempts/0`,
  ]) {
    assert.throws(() => reference(bad), /Paste/);
  }
});

function fake(...items: (object | string | number)[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), init: init ?? {} });
    const result = items.shift();
    if (typeof result === 'number') return new Response('error', { status: result });
    if (result === undefined) throw new Error('Offline');
    return new Response(typeof result === 'string' ? result : JSON.stringify(result));
  };
  return { calls, fetcher };
}

test('loader pins an attempt, pages all jobs and asks for YAML by SHA', async () => {
  const { calls, fetcher } = fake(
    meta,
    { total_count: 4, jobs: jobs.slice(0, 2) },
    { total_count: 4, jobs: jobs.slice(2) },
    workflow,
  );
  const graph = await fetchRun(url, { fetcher });
  assert.equal(graph.run.source, `${url}/attempts/1`);
  assert.equal(graph.run.model, 'needs');
  assert.equal(calls.length, 4);
  assert.match(calls[2].url, /attempts\/1\/jobs\?per_page=100&page=2/);
  assert.ok(calls[3].url.endsWith(`contents/${meta.path}?ref=${meta.head_sha}`));
  for (const call of calls) {
    assert.ok(call.url.startsWith('https://api.github.com/repos/demo/run/'));
    assert.equal(call.init.redirect, 'error');
    assert.equal(call.init.credentials, 'omit');
    assert.equal(new Headers(call.init.headers).has('Authorization'), false);
  }
});

test('missing YAML keeps fixed starts and token use is explicit', async () => {
  const { fetcher, calls } = fake(meta, { jobs, total_count: 4 }, 404);
  const graph = await fetchRun(`${url}/attempts/1`, { fetcher, token: 'example' });
  assert.equal(graph.run.model, 'fixed');
  assert.equal(new Headers(calls[0].init.headers).get('Authorization'), 'Bearer example');
  assert.equal(JSON.stringify(graph.run).includes('example'), false);
  assert.ok(calls[0].url.endsWith('/attempts/1'));
});

test('API faults do not produce plausible but partial results', async () => {
  for (const status of [401, 403, 404, 429, 500]) await assert.rejects(fetchRun(url, fake(status)));
  await assert.rejects(fetchRun(url, fake()), /Cannot reach/);
  await assert.rejects(fetchRun(url, fake({ ...meta, status: 'in_progress' })), /not finished/);
  await assert.rejects(fetchRun(url, fake({ ...meta, id: 12 })), /Invalid run/);
  await assert.rejects(fetchRun(url, fake(meta, { jobs })), /Invalid GitHub/);
  await assert.rejects(fetchRun(url, fake(meta, { jobs, total_count: 1001 })), /exceeds/);
  await assert.rejects(
    fetchRun(url, fake(meta, { jobs: [{ ...jobs[0], run_attempt: 2 }], total_count: 1 })),
    /different run/,
  );
});
