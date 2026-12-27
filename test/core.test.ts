import assert from 'node:assert/strict';
import test from 'node:test';
import { compile, type Job, type Run } from '../src/core/model.ts';
import { fraction, gain, rank, replay, stepCuts } from '../src/core/replay.ts';
import { target } from '../src/core/target.ts';

function job(id: string, start: number, duration: number, ...needs: string[]): Job {
  return { id, name: id, start, duration, needs, steps: [] };
}

function run(...jobs: Job[]): Run {
  return { format: 'runbend/v1', title: 'Checks', jobs, skipped: 0, model: 'manual', notes: [] };
}

const fork = compile(
  run(
    job('publish', 32, 5, 'linux', 'mac'),
    job('docs', 4, 13),
    job('linux', 12, 18, 'code'),
    job('mac', 11, 14, 'code'),
    job('code', 1, 9),
  ),
);

test('replays the observed schedule, independent of input order', () => {
  const base = replay(fork);
  assert.equal(base.elapsed, 37);
  assert.equal(base.workSaved, 0);
  assert.equal(fork.work, 59);
  for (const [i, { job: j }] of fork.nodes.entries()) {
    assert.equal(base.times[i].start, j.start);
    assert.equal(base.times[i].finish, j.start + j.duration);
  }
  assert.deepEqual(
    base.times.map((t) => t.slack),
    [0, 20, 0, 5, 0],
  );
});

test('a different branch takes over, retaining the observed gap', () => {
  const projection = replay(fork, new Map([['linux', 10]]));
  assert.equal(projection.elapsed, 32);
  assert.equal(projection.saved, 5);
  assert.equal(projection.workSaved, 10);
  assert.equal(projection.times[4].start, 27);
  assert.deepEqual(
    projection.times.map((t) => t.slack),
    [0, 15, 5, 0, 0],
  );
  assert.equal(gain(fork, projection, 3, 7), 5);
  assert.equal(gain(fork, projection, 2, 7), 0);
  assert.equal(rank(fork)[0].job.id, 'linux');
  assert.equal(rank(fork)[0].saved, 5);
});

test('equal critical paths can give zero marginal savings', () => {
  const both = compile(run(job('x', 3, 20), job('y', 3, 20)));
  assert.deepEqual(
    replay(both).times.map((t) => t.slack),
    [0, 0],
  );
  assert.deepEqual(
    rank(both).map((t) => t.saved),
    [0, 0],
  );
  const plan = target(both, 18);
  assert.equal(plan.minimum, 10);
  assert.deepEqual([...plan.cuts.values()], [5, 5]);
  assert.equal(replay(both, plan.cuts).elapsed, 18);
});

test('a shared upstream second is charged only once', () => {
  const graph = compile(run(job('a', 0, 10), job('b', 10, 10, 'a'), job('c', 10, 10, 'a')));
  assert.equal(target(graph, 15).minimum, 5);
  assert.deepEqual([...target(graph, 15).cuts], [['a', 5]]);
  assert.equal(target(graph, 12).minimum, 11);
  const impossible = target(graph, 9);
  assert.equal(impossible.earliest, 10);
  assert.equal(impossible.minimum, null);
  assert.equal(impossible.feasible, false);
  assert.equal(target(graph, 21).minimum, 0);
  assert.equal(target(graph, 0, 100).minimum, 30);
});

test('steps aggregate by exact name and round down once per job', () => {
  const a = job('a', 1, 10);
  a.steps = [
    { name: 'test', duration: 3 },
    { name: 'test', duration: 5 },
  ];
  const b = job('b', 0, 7);
  b.steps = [{ name: 'test', duration: 7 }];
  const graph = compile(run(a, b));
  assert.deepEqual(
    [...stepCuts(graph, 'test', 50)],
    [
      ['b', 3],
      ['a', 4],
    ],
  );
  assert.throws(() => stepCuts(graph, 'Test', 50), /exact/);
  assert.equal(fraction(5, 50), 2);
});

test('invalid inputs never trigger speculative projections', () => {
  assert.throws(() => compile(run()), /Expected/);
  assert.throws(() => compile(run(job('0', 0, 0))), /measurable/);
  assert.throws(() => compile(run(job('x', 0, 1), job('x', 0, 2))), /duplicate/);
  assert.throws(() => compile(run(job('x', 0, 1, 'bad'))), /missing/);
  assert.throws(() => compile(run(job('x', -1, 2))), /time/);
  assert.throws(() => compile(run(job('x', 1, 1, 'y', 'y'))), /Duplicate/);
  assert.throws(() => compile(run(job('x', 0, 1, 'y'), job('y', 0, 1, 'x'))), /Cycle/);
  assert.throws(() => compile(run(job('x', 0, 1), job('y', 0, 2, 'x'))), /before/);
  assert.throws(
    () => compile(run({ ...job('x', 0, 1), steps: [{ name: 'foo', duration: 2 }] })),
    /exceeds/,
  );
  assert.throws(() => replay(fork, new Map([['missing', 0]])), /Unknown/);
  assert.throws(() => replay(fork, new Map([['mac', 32]])), /outside/);
  assert.throws(() => fraction(30, 101), /percentage/);
  assert.throws(() => target(fork, -1), /Target/);
  assert.throws(() => target(fork, 9, 10.5), /percentage/);
});

test('random small DAGs match exhaustive enumeration for every deadline', () => {
  // The oracle calculates its own schedules directly from the generated data.
  let seed = 501;
  function random(n: number) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * n);
  }
  const cases = 600;
  for (let trial = 0; trial < cases; trial++) {
    const n = 1 + random(6);
    const cap = [25, 50, 75, 100][random(4)];
    const jobs: Job[] = [];
    const gaps: number[] = [];
    for (let i = 0; i < n; i++) {
      const parents = jobs.filter(() => random(3) === 0);
      const gap = random(4);
      gaps.push(gap);
      const start = gap + Math.max(0, ...parents.map((p) => p.start + p.duration));
      jobs.push(job(String(i), start, 1 + random(4), ...parents.map((p) => p.id)));
    }
    const graph = compile(run(...jobs.slice().reverse()));
    const locked = trial % 2 ? jobs.filter(() => random(4) === 0).map((j) => j.id) : [];
    const optimal = new Array<number>(graph.baseline + 1).fill(Number.POSITIVE_INFINITY);
    const ends: number[] = [];
    function enumerate(i: number, price: number) {
      if (i === n) {
        const finish = Math.max(...ends);
        optimal[finish] = Math.min(optimal[finish], price);
        return;
      }
      const j = jobs[i];
      const start = gaps[i] + Math.max(0, ...j.needs.map((id) => ends[Number(id)]));
      const max = locked.includes(j.id) ? 0 : Math.floor((j.duration * cap) / 100);
      for (let cut = 0; cut <= max; cut++) {
        ends[i] = start + j.duration - cut;
        enumerate(i + 1, price + cut);
      }
    }
    enumerate(0, 0);
    let best = Number.POSITIVE_INFINITY;
    for (let t = 0; t <= graph.baseline; t++) {
      best = Math.min(best, optimal[t]);
      const plan = target(graph, t, cap, locked);
      for (const id of locked) assert.equal(plan.cuts.get(id) ?? 0, 0);
      assert.equal(plan.feasible, Number.isFinite(best));
      if (plan.feasible) {
        assert.equal(plan.minimum, best);
        const projection = replay(graph, plan.cuts);
        assert.equal(projection.workSaved, best);
        assert.ok(projection.elapsed <= t);
      } else {
        assert.ok(t < plan.earliest);
      }
    }
  }
});
