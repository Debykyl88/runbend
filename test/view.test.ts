import assert from 'node:assert/strict';
import test from 'node:test';
import { read } from '../src/input/read.ts';
import { html } from '../src/ui/html.ts';
import { combine, exportPanel, header, loader, method, page } from '../src/ui/page.ts';
import { example, Session } from '../src/ui/state.ts';

test('views escape labels, options, attribute values and nested templates', () => {
  const dirty = '</button><img src=x title="bad"> & \'';
  const markup = html`<p>${[html`<b>${dirty}</b>`, dirty]}</p>`;
  assert.ok(markup.value.includes('<b>&lt;/button&gt;'));
  const session = new Session(
    read({
      format: 'runbend/v1',
      title: dirty,
      model: 'manual',
      jobs: [{ name: dirty, id: 'a', start: 0, duration: 20, steps: [{ name: dirty, duration: 11 }] }],
    }),
  );
  for (const view of [page(session), combine(session), combine(session, true)]) {
    assert.ok(view.value.includes('&lt;img'));
    assert.doesNotMatch(view.value, /<img|title="bad"/);
  }
});

test('example selection changes are reversible', () => {
  const session = example();
  const original = session.result.projection.saved;
  session.select(session.graph.nodes[1].job.id);
  assert.equal(session.result.projection.saved, 0);
  assert.match(page(session).value, /finish stays put/);
  session.select(session.suggestions[0].job.id, true);
  assert.match(page(session).value, /2 jobs selected/);
  session.select(session.suggestions[0].job.id, true);
  assert.equal(session.ids.length, 1);
  session.chooseStep('Test serve');
  assert.equal(session.result.projection.saved, 51);
  assert.match(page(session).value, /6 matching jobs/);
  session.allSteps = false;
  session.percent = 0;
  session.update();
  assert.match(page(session).value, /Original timing/);
  assert.equal(session.reset().result.projection.saved, original);
});

test('the offline viewer reopens a plan including fixed jobs', () => {
  const s = example();
  s.mode = 'target';
  s.locked = [s.graph.nodes[0].job.id];
  s.update();
  const next = new Session(s.graph, 'local', s.result.experiment);
  assert.equal(next.result.plan?.minimum, 136);
  assert.match(page(next).value, /1 fixed/);
  next.deadline = 1;
  next.update();
  assert.match(page(next).value, /Target out of reach/);
  next.mode = 'experiment';
  next.critical = true;
  next.search = 'does not exist';
  next.update();
  assert.match(page(next).value, /No jobs match/);
});

test('the step scenario and loader are available without signing in', () => {
  const session = new Session(example().graph, 'local', {
    kind: 'step',
    name: 'Test serve',
    percent: 50,
  });
  assert.equal(session.allSteps, true);
  assert.equal(session.result.projection.workSaved, 172);
  for (const view of [header(), loader(), loader(true), method(), exportPanel(session), page(session)]) {
    assert.ok(view.value.length > 100);
    assert.doesNotMatch(view.value, /type="password"/);
  }
});

test('a zero-saving Windows cut points to macOS rather than a small shared setup job', () => {
  const session = example({ kind: 'jobs', ids: ['161260266313'], percent: 50 });
  assert.equal(session.result.projection.saved, 0);
  assert.match(page(session).value, /macOS<\/b> is still on the critical path/);
});
