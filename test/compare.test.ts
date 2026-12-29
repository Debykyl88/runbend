import assert from 'node:assert/strict';
import test from 'node:test';
import { compareMarkdown, difference, labelFor, sameChange } from '../src/compare.ts';
import type { Experiment } from '../src/core/experiment.ts';
import { read } from '../src/input/read.ts';
import { comparison } from '../src/ui/compare.ts';
import { exportPanel, sharedRun } from '../src/ui/page.ts';
import { readScenario, scenarioLink } from '../src/ui/share.ts';
import { example, Session } from '../src/ui/state.ts';

const win = '161260266313';
const mac = '161260266265';
const windows: Experiment = { kind: 'jobs', ids: [win], percent: 50 };
const macOS: Experiment = { kind: 'jobs', ids: [mac], percent: 50 };
const repeated: Experiment = { kind: 'step', name: 'Test serve', percent: 50 };
const target: Experiment = { kind: 'target', deadline: 240, cap: 50, locked: [win] };

test('pin once, keep both trials independent, swap, remove and reset', () => {
  const view = example(windows);
  assert.equal(Boolean(view.pinned), false);
  assert.equal(comparison(view).value, '');
  view.pin();
  assert.ok(view.pinned);
  view.select(mac);
  assert.equal(view.pinned.projection.elapsed, 376);
  assert.equal(view.result.projection.elapsed, 218);
  assert.equal(
    difference(view.pinned, view.result),
    'B finishes 2m 38s earlier. B cuts 1m 19s more job time.',
  );
  const reversed = view.swap();
  assert.ok(reversed.pinned);
  assert.equal(reversed.selected, win);
  assert.equal(reversed.pinned.projection.elapsed, 218);
  assert.equal(reversed.result.projection.elapsed, 376);
  assert.equal(
    difference(reversed.pinned, reversed.result),
    'B finishes 2m 38s later. B cuts 1m 19s less job time.',
  );
  reversed.percent = 75;
  reversed.update();
  assert.equal(reversed.pinned.projection.workSaved, 177);
  assert.equal(reversed.reset().pinned, undefined);
  reversed.unpin();
  assert.equal(reversed.pinned, undefined);
  assert.equal(reversed.swap(), reversed);
});

test('same finish, different amount of job time removed', () => {
  const s = example(macOS, macOS);
  assert.ok(s.pinned);
  s.percent = 75;
  s.update();
  assert.equal(difference(s.pinned, s.result), 'Same finish. B cuts 1m 28s more job time.');
  const report = compareMarkdown(s.graph, s.pinned, s.result);
  assert.match(report, /3m 38s.*2m 38s.*2m 57s/);
  assert.match(report, /3m 38s.*2m 38s.*4m 25s/);
  assert.match(report, /macOS/);
  assert.match(report, /fixed/);
});

test('an unreachable deadline is always labeled as the earliest modeled finish', () => {
  const s = example({ kind: 'target', deadline: 1, cap: 25 }, repeated);
  assert.ok(s.pinned);
  assert.equal(s.result.plan?.feasible, false);
  assert.match(labelFor(s.graph, s.result), /Unreachable/);
  assert.match(comparison(s).value, /Unreachable/);
  assert.match(compareMarkdown(s.graph, s.pinned, s.result), /Unreachable/);
  assert.equal(s.swap().step, 'Test serve');
  assert.equal(s.swap().allSteps, true);
});

test('links reproduce both alternatives using a single attempt and no extra requests', () => {
  const variants: Experiment[] = [
    windows,
    macOS,
    repeated,
    target,
    { kind: 'jobs', ids: [win, mac], percent: 0 },
    { kind: 'step', name: 'Test serve', id: mac, percent: 100 },
  ];
  for (const origin of ['demo', 'public'] as const) {
    for (const [i, active] of variants.entries()) {
      const pin = variants[(i + 1) % variants.length];
      const s = new Session(example().graph, origin, active, pin);
      const link = scenarioLink(s);
      assert.ok(link);
      const decoded = readScenario(new URL(link).hash);
      assert.ok(decoded?.pinned);
      assert.equal(decoded.source, origin === 'demo' ? 'vite' : s.graph.run.source);
      const restored = new Session(s.graph, origin, decoded.experiment, decoded.pinned);
      assert.deepEqual(restored.result.projection, s.result.projection);
      assert.deepEqual(restored.pinned?.projection, s.pinned?.projection);
      assert.match(sharedRun(decoded).value, /Pinned/);
    }
  }
  assert.equal(
    scenarioLink(example(macOS, windows)),
    'https://chidori31.github.io/runbend/#demo=vite&job=161260266265&cut=50&a_job=161260266313&a_cut=50',
  );
});

test('local comparisons stay local, including after a swap', () => {
  const s = new Session(example().graph, 'local', repeated, windows);
  assert.equal(scenarioLink(s), undefined);
  assert.equal(scenarioLink(s.swap()), undefined);
  assert.doesNotMatch(exportPanel(s).value, /Copy scenario link/);
});

test('reject mixed, duplicate, malformed and cross-run pins', () => {
  for (const param of [
    'a_job=1&a_job=2',
    'a_step=',
    'a_job=2&a_target=4m',
    'a_run=org/repo/1/1',
    'a_step=X&a_job=1,2',
    'a_cut=20',
    'a_target=10&a_cap=101',
    'a_job=2&a_cut=51&a_cut=50',
  ]) {
    assert.throws(() => readScenario(`#demo=vite&job=1&${param}`), /Invalid scenario/);
  }
  assert.throws(() => example(windows, { kind: 'jobs', ids: ['99'], percent: 50 }), /missing/);
});

test('job order and empty lock lists have no effect on change identity', () => {
  const pair: Experiment = { kind: 'jobs', ids: [mac, win], percent: 50 };
  assert.ok(sameChange(pair, { ...pair, ids: [win, mac] }));
  assert.ok(!sameChange(pair, macOS));
  assert.ok(sameChange({ ...target, locked: undefined }, { ...target, locked: [] }));
  assert.ok(!sameChange(target, { ...target, locked: [mac] }));
  assert.ok(!sameChange(repeated, { ...repeated, id: mac }));
});

test('distinguish jobs with identical names after display normalization', () => {
  const graph = read({
    format: 'runbend/v1',
    title: 'CI',
    model: 'manual',
    jobs: [
      { id: 'a', name: 'Check macos-latest', start: 0, duration: 12 },
      { id: 'b', name: 'Check macOS', start: 0, duration: 21 },
    ],
  });
  const s = new Session(graph);
  s.pin();
  s.select('a');
  assert.match(comparison(s).value, /Check macOS \[b\][\s\S]*Check macOS \[a\]/);
});

test('names from local reports render literally in both comparison formats', () => {
  const graph = read({
    format: 'runbend/v1',
    title: 'Test <tag>',
    model: 'manual',
    jobs: [{ id: 'a', name: 'QA | @team [run](url) <tag>', start: 0, duration: 12 }],
  });
  const s = new Session(graph);
  s.pin();
  assert.ok(s.pinned);
  assert.doesNotMatch(comparison(s).value, /<tag>/);
  const md = compareMarkdown(graph, s.pinned, s.result);
  assert.doesNotMatch(md, /<tag>|@team|\[run\]\(url\)/);
  assert.match(md, /QA \\\|/);
});
