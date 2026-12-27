import assert from 'node:assert/strict';
import test from 'node:test';
import type { Experiment } from '../src/core/experiment.ts';
import { exportPanel, sharedRun } from '../src/ui/page.ts';
import { readScenario, scenarioLink } from '../src/ui/share.ts';
import { example, Session } from '../src/ui/state.ts';

const win = '161260266313';
const mac = '161260266265';

test('scenario links preserve the result of all three kinds of experiments', () => {
  const cases: Experiment[] = [
    { kind: 'jobs', ids: [win, mac], percent: 0 },
    { kind: 'jobs', ids: [win], percent: 50 },
    { kind: 'step', name: 'Test serve', percent: 50 },
    { kind: 'step', name: 'Test serve', id: mac, percent: 100 },
    { kind: 'target', deadline: 240, cap: 50, locked: [win, mac] },
    { kind: 'target', deadline: 200, cap: 75 },
  ];
  for (const spec of cases) {
    const s = example(spec);
    const link = scenarioLink(s);
    assert.ok(link);
    const url = new URL(link);
    assert.equal(url.origin, 'https://chidori31.github.io');
    assert.equal(url.search, '');
    const decoded = readScenario(url.hash);
    assert.equal(decoded?.source, 'vite');
    assert.deepEqual(example(decoded.experiment).result.projection, s.result.projection);
  }
  assert.equal(example(readScenario('#demo=vite&target=4m')?.experiment).result.plan?.minimum, 136);
});

test('public links pin the exact attempt and local imports never inherit that permission', () => {
  const graph = example().graph;
  const s = new Session(graph, 'public', { kind: 'jobs', ids: [win], percent: 75 });
  const link = scenarioLink(s.reset());
  assert.ok(link);
  assert.equal(readScenario(new URL(link).hash)?.source, graph.run.source);
  assert.match(exportPanel(s).value, /Copy scenario link/);
  const local = new Session(graph);
  assert.equal(scenarioLink(local), undefined);
  assert.equal(scenarioLink(local.reset()), undefined);
  assert.doesNotMatch(exportPanel(local).value, /Copy scenario link/);
});

test('public invitations escape step names and accept spaces, plus, hash and ampersand literally', () => {
  const name = 'Test + bundle #1 & <img onerror=bad>';
  const hash = `#run=owner/repo/123/2&step=${encodeURIComponent(name)}`;
  const scenario = readScenario(hash);
  assert.ok(scenario);
  assert.equal(scenario.source, 'https://github.com/owner/repo/actions/runs/123/attempts/2');
  assert.equal(scenario.experiment.kind, 'step');
  assert.equal(scenario.experiment.name, name);
  const dialog = sharedRun(scenario).value;
  assert.match(dialog, /&lt;img/);
  assert.doesNotMatch(dialog, /<img/);
});

test('reject malformed, ambiguous or oversized links and ignore unrelated anchors', () => {
  assert.equal(readScenario('#how-it-works'), undefined);
  for (const hash of [
    '#run=https://other.example/owner/repo/99/1&job=1',
    '#run=owner/../11/1&job=1',
    '#run=owner/repo/123&job=234',
    '#demo=xyz&run=user/repo/13/1&job=1',
    '#demo=vite&run=user/repo/1/1&job=1',
    '#demo=vite&job=1&token=dummy',
    '#demo=vite&job=01',
    '#demo=vite&job=1,1',
    '#demo=vite&job=1,2&step=Tests',
    '#demo=vite&job=1&cut=101',
    '#demo=vite&target=4m&cap=-1',
    '#demo=vite&target=4m&job=1',
    '#demo=vite&step=',
    '#demo=vite&job=1&job=2',
    `#demo=vite&step=${'a'.repeat(4100)}`,
  ])
    assert.throws(() => readScenario(hash), /Invalid scenario/);
});
