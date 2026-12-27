import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { cli, embed } from '../src/cli.ts';
import { clock, duration, parseTime } from '../src/report.ts';

const viewer = '<script id="seed" type="application/json">{}</script>';
const run = (...args: string[]) => cli(args, '0.1.0', viewer);
const demo = (...args: string[]) => run('--demo', ...args);

test('clock and human time formats round-trip', () => {
  for (const time of [0, 1, 59, 60, 61, 120, 3600, 3660, 3721, 80000, 86400, 333333]) {
    assert.equal(parseTime(clock(time)), time);
    assert.equal(parseTime(duration(time)), time);
    assert.equal(parseTime(String(time)), time);
  }
  for (const bad of ['1:99', '1:60:00', '12:', '', 'oops', '-20', '1.5m'])
    assert.throws(() => parseTime(bad));
});

test('help, version, defaults and terminal ranking', async () => {
  assert.equal((await run('--version')).output, '0.1.0');
  assert.match((await run()).output, /--demo/);
  assert.match((await run('-h')).output, /--step/);
  const { code, output } = await demo();
  assert.equal(code, 0);
  assert.match(output, /6m 16s -> 3m 38s/);
  assert.match(output, /Individual scenarios/);
  assert.match(output, /0s +1m 38s/);
});

test('can restrict a cut to one repeated step, a single job, or several jobs', async () => {
  const result = async (...args: string[]) => JSON.parse((await demo(...args, '--json')).output);
  const family = await result('--step', 'Test serve');
  assert.equal(family.saved, 51);
  assert.equal(family.workSaved, 172);
  const isolated = await result('--step', 'Test serve', '--job', '161260266265');
  assert.equal(isolated.workSaved, 51);
  const both = await result('--job', '161260266265', '--job', 'Build&Test: node-26, windows-latest');
  assert.equal(both.saved, 177);
  assert.equal(both.workSaved, 275);
  assert.match((await demo('--step', 'Test serve', '--markdown')).output, /all matching jobs/);
  assert.match((await demo('--step', 'Test serve', '--job', '161260266265')).output, /in one job/);
});

test('target has an explicit infeasibility exit code and locks', async () => {
  const pass = await demo('--target', '4m', '--lock', 'Get changed files', '--markdown');
  assert.equal(pass.code, 0);
  assert.match(pass.output, /2m 16s/);
  assert.doesNotMatch(pass.output, /Get changed files/);
  const fail = await demo('--target', '3m', '--cap', '50', '--json');
  assert.equal(fail.code, 2);
  assert.equal(JSON.parse(fail.output).target.earliest, 194);
  assert.match((await demo('--target', '2m')).output, /Unreachable/);
  assert.match((await demo('--target', '2m', '--markdown')).output, /Target unreachable/);
});

test('bad flags, unknown jobs and ambiguous scopes are rejected', async () => {
  await assert.rejects(run('--demo', 'oops'), /one URL/);
  await assert.rejects(demo('--cap', '90'), /requires/);
  await assert.rejects(demo('--lock', 'oops'), /requires/);
  await assert.rejects(demo('--auth'), /URL/);
  await assert.rejects(demo('--job', 'absent'), /No job/);
  await assert.rejects(demo('--target', '4m', '--percent', '12'), /cannot/);
  await assert.rejects(demo('--job', 'Get changed files', '--step', 'Test serve'), /does not/);
  await assert.rejects(demo('--json', '--markdown'), /Choose one/);
  await assert.rejects(demo('--step', 'x', '--job', 'a', '--job', 'b'), /one job/);
  await assert.rejects(demo('--workflow', 'foo'), /already/);
  await assert.rejects(demo('--percent', '101'), /percentage/);
  await assert.rejects(run('-', '--workflow', '-'), /stdin/);
});

test('offline outputs round-trip and never overwrite an existing report', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'runbend-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const snap = join(dir, 'timing.json');
  const html = join(dir, 'report.html');
  await demo('--target', '4m', '--snapshot', snap, '--html', html);
  assert.match(await readFile(html, 'utf8'), /"deadline":240/);
  assert.match((await run(snap, '--percent', '0')).output, /save 0s/);
  await assert.rejects(demo('--snapshot', snap), /EEXIST/);
  await assert.rejects(demo('--html', html), /EEXIST/);
  await assert.rejects(run(dir), /regular file/);
  const dirty = {
    format: 'runbend/v1',
    model: 'manual',
    title: '</script><img src=x> $&',
    jobs: [
      { name: '@@Bob|[unsafe](https://bad.invalid)', id: '1', start: 0, duration: 12 },
      { name: '@@Bob|[unsafe](https://bad.invalid)', id: '2', start: 0, duration: 5 },
    ],
  };
  const source = join(dir, 'custom.json');
  await writeFile(source, JSON.stringify(dirty));
  await assert.rejects(run(source, '--job', dirty.jobs[0].name), /Multiple jobs/);
  const { output } = await run(source, '--markdown');
  assert.doesNotMatch(output, /<img|@@Bob|\]\(https:\/\/bad/);
  assert.match(output, /&#64;/);
});

test('snapshot data cannot close or replace the inline JSON element', () => {
  const data = { name: '</script><script>1</script>$&$1$`' };
  const page = embed(viewer, data);
  assert.equal(page.match(/<\/script>/g)?.length, 1);
  assert.deepEqual(JSON.parse(page.slice(page.indexOf('>') + 1, page.lastIndexOf('<'))), data);
  assert.throws(() => embed('', data), /template/);
});
