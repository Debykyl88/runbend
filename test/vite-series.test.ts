import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { Job, Run } from '../src/core/model.ts';
import { series, sharedTargets } from '../src/core/series.ts';
import { read } from '../src/input/read.ts';
import sample from '../src/input/sample.json' with { type: 'json' };

function data(name: string) {
  return JSON.parse(readFileSync(new URL(`../docs/series/${name}.json`, import.meta.url), 'utf8'));
}

const runs: Run[] = data('vite');
const graphs = runs.map((run) => read(run));
const mac = { kind: 'job', name: 'Build&Test: node-26, macos-latest' } as const;
const win = { kind: 'job', name: 'Build&Test: node-26, windows-latest' } as const;
const step = { kind: 'step', name: 'Test serve' } as const;

test('the sample keeps the original attempt separate and includes every eligible row in order', () => {
  const window: [number, number, number, string, boolean][] = data('window');
  assert.deepEqual(
    window.map((r) => r[0]),
    Array.from({ length: 26 }, (_, i) => 34831 + i),
  );
  assert.equal(window.filter((r) => r[3] === 'success').length, 12);
  const eligible = window.filter((r) => r[3] === 'success' && r[0] !== 34833);
  assert.deepEqual(
    window.filter((r) => r[4]),
    eligible,
  );
  assert.equal(eligible.length, 11);
  assert.deepEqual(
    runs.map((r) => r.source),
    eligible.map(
      ([, id, attempt]) => `https://github.com/vitejs/vite/actions/runs/${id}/attempts/${attempt}`,
    ),
  );
  assert.ok(!runs.some((r) => r.source === sample.source));
  const topology = (jobs: Job[]) =>
    jobs.map((j) => [j.name, j.needs.map((n) => jobs.find((p) => p.id === n)?.name).sort()]).sort();
  for (const r of runs) {
    assert.equal(r.model, 'needs');
    assert.deepEqual(r.notes, []);
    assert.deepEqual(topology(r.jobs), topology(sample.jobs));
  }
});

test('published claims hold for the original reference and the eleven follow-ups', () => {
  const results = series(graphs, mac, 50);
  assert.deepEqual(
    results.rows.map((r) => r.saved),
    [28, 20, 102, 106, 52, 0, 0, 40, 146, 86, 99],
  );
  assert.equal(results.median, 52);
  assert.equal(results.improved, 9);
  assert.equal(series(graphs, win, 50).improved, 2);
  const all = series(graphs, step, 50);
  assert.deepEqual([all.median, all.low, all.high, all.improved], [40, 31, 46, 11]);
  assert.ok(all.rows.every((r) => r.affectedJobs === 6));
  assert.deepEqual(series([read(sample), ...graphs], mac, 50).rows[0], {
    baseline: 376,
    elapsed: 218,
    saved: 158,
    workSaved: 177,
    affectedJobs: 1,
  });
});

// Independently recompute the Vite finish from the six branches and the final gate.
test('all displayed percentages agree with the Vite matrix join, including ties and zeroes', () => {
  const targets = [mac, win, step];
  const available = sharedTargets(graphs);
  for (const target of targets) {
    assert.ok(available.some((t) => t.name === target.name && t.kind === target.kind));
    for (let percent = 0; percent <= 100; percent++) {
      const { rows } = series(graphs, target, percent);
      for (const [index, run] of runs.entries()) {
        const jobs = run.jobs;
        const matrix = jobs.filter((j) => j.name.startsWith('Build&Test:'));
        assert.equal(matrix.length, 6);
        const end = (j: Job) => j.start + j.duration;
        const gate = jobs.find((j) => j.name === 'Build & Test Passed or Skipped');
        assert.ok(gate);
        const tail = end(gate) - Math.max(...matrix.map(end));
        const others = jobs.filter((j) => j !== gate && !matrix.includes(j));
        const cut = (j: Job) => {
          const length =
            target.kind === 'job'
              ? j.name === target.name
                ? j.duration
                : 0
              : j.steps.filter((s) => s.name === target.name).reduce((a, s) => a + s.duration, 0);
          return Math.floor((length * percent) / 100);
        };
        const last = Math.max(...matrix.map((j) => end(j) - cut(j)));
        const elapsed = Math.max(...others.map(end), last + tail);
        assert.equal(rows[index].elapsed, elapsed);
        assert.equal(rows[index].saved, Math.max(...jobs.map(end)) - elapsed);
        assert.equal(
          rows[index].workSaved,
          matrix.reduce((a, j) => a + cut(j), 0),
        );
      }
    }
  }
});
