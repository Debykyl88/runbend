import type { Experiment } from '../core/experiment.ts';
import { type Summary, series, sharedTargets, type Target } from '../core/series.ts';
import { read } from '../input/read.ts';
import { SeriesInputError, snapshots } from '../input/series.ts';
import { clock } from '../report.ts';
import { scenarioLink } from '../ui/share.ts';
import { Session } from '../ui/state.ts';
import { seriesCard } from './card.ts';

const t = (en: string, ru: string) => (document.documentElement.lang === 'ru' ? ru : en);
function get<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error('Missing layout element');
  return el as T;
}
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '') => {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
};
const fixtures = JSON.parse(get('fixtures').textContent ?? '') as { runs: unknown[]; numbers: number[] };
const vite = fixtures.runs.map((run) => read(run));
const viteTargets = sharedTargets(vite);
const cut = get<HTMLInputElement>('cut');
const target = get<HTMLSelectElement>('target');
const open = get<HTMLButtonElement>('open');
const files = get<HTMLInputElement>('files');
const restore = get<HTMLButtonElement>('restore');
const bars = get('bars');
const rows = get('rows');
const format = new Intl.NumberFormat(document.documentElement.lang, {
  maximumFractionDigits: 1,
  useGrouping: false,
});
const seconds = (n: number) => format.format(n) + t('s', ' с');
const initial = get('intro').cloneNode(true) as HTMLElement;
const scenarios: Record<string, Target> = {
  mac: { kind: 'job', name: 'Build&Test: node-26, macos-latest' },
  windows: { kind: 'job', name: 'Build&Test: node-26, windows-latest' },
  step: { kind: 'step', name: 'Test serve' },
};
let graphs = vite;
let targets = viteTargets;
let details: Summary;
let index = 5;
const local = () => graphs !== vite;
const selected = () => targets[Number(target.value)];
const current = () => cut.valueAsNumber;
const number = (i: number) => (local() ? i + 1 : fixtures.numbers[i]);
const names = (i: number) => (local() ? `${i + 1} · ${graphs[i].run.title}` : `#${number(i)}`);
const kindName = (kind: Target['kind']) => (kind === 'job' ? t('Job', 'Задача') : t('Step', 'Шаг'));
const preset = (input: string) => (Object.hasOwn(scenarios, input) ? input : 'mac');
const equal = (a: Target, b: Target) => a.name === b.name && a.kind === b.kind;

function fillOptions() {
  target.replaceChildren();
  for (const kind of ['job', 'step'] as const) {
    const group = el('optgroup');
    group.label = kindName(kind);
    for (const [i, tgt] of targets.entries()) {
      if (tgt.kind === kind) group.append(new Option(tgt.name, String(i)));
    }
    if (group.childElementCount) target.append(group);
  }
}

function inspect(i: number) {
  index = i;
  for (const [k, btn] of Array.from(bars.children).entries())
    btn.setAttribute('aria-pressed', String(k === i));
  const result = details.rows[i];
  const graph = graphs[i];
  get('attempt').textContent = names(i);
  get('result').textContent =
    `${clock(result.baseline)} → ${clock(result.elapsed)} · ${t('work cut', 'снято работы')} ${seconds(result.workSaved)} · ${t('saved', 'выигрыш')} ${seconds(result.saved)}`;
  const source = get<HTMLAnchorElement>('source');
  const replay = get<HTMLAnchorElement>('replay');
  for (const a of [source, replay]) {
    a.hidden = true;
    a.removeAttribute('href');
  }
  // File imports are never converted to remote links, even when a snapshot has a source.
  if (local()) return;
  const { name, kind } = selected();
  const percent = current();
  const exp: Experiment =
    kind === 'step'
      ? { kind, name, percent }
      : { kind: 'jobs', ids: graph.run.jobs.filter((j) => j.name === name).map((j) => j.id), percent };
  const link = scenarioLink(new Session(graph, 'public', exp));
  if (link) {
    replay.href = link;
    replay.hidden = false;
  }
  if (graph.run.source) {
    source.href = graph.run.source;
    source.hidden = false;
  }
}

function draw() {
  const choice = selected();
  details = series(graphs, choice, current());
  const { median, low, high, improved } = details;
  const count = details.rows.length;
  get('amount').textContent = `${cut.value}%`;
  cut.setAttribute('aria-valuetext', `${cut.value}%`);
  get('median').textContent = seconds(median);
  get('hits').textContent = `${improved} / ${count}`;
  get('range').textContent = `${low}–${seconds(high)}`;
  for (const button of document.querySelectorAll<HTMLButtonElement>('#presets button')) {
    const which = scenarios[button.dataset.case ?? ''];
    button.setAttribute('aria-pressed', String(equal(choice, which)));
  }
  const max = Math.max(1, high);
  bars.replaceChildren();
  rows.replaceChildren();
  bars.style.setProperty('--count', String(count));
  bars.style.minWidth = `${count * (count > 11 ? 32 : 24)}px`;
  for (const [i, row] of details.rows.entries()) {
    const btn = el('button');
    btn.type = 'button';
    const title = `${names(i)} · ${t('saved', 'выигрыш')} ${seconds(row.saved)}`;
    btn.title = title;
    btn.addEventListener('click', () => inspect(i));
    const fill = el('span');
    fill.className = 'fill';
    fill.style.height = `${(100 * row.saved) / max}%`;
    if (!row.saved) fill.style.minHeight = '1px';
    const value = el('strong', String(row.saved));
    if (row.saved >= 1000) value.className = 'rotate';
    fill.append(value);
    const track = el('span');
    track.className = 'track';
    track.append(fill);
    const saved = el('span', t('Seconds saved', 'Выигрыш в секундах'));
    const ordinal = el('span', t('Run', 'Запуск'));
    saved.className = ordinal.className = 'assist';
    btn.append(saved, track, ordinal, el('span', String(i + 1)));
    bars.append(btn);
    const tr = el('tr');
    const th = el('th', names(i));
    th.scope = 'row';
    tr.append(th);
    for (const n of [row.baseline, row.affectedJobs, row.workSaved, row.elapsed, row.saved])
      tr.append(el('td', String(n)));
    rows.append(tr);
  }
  bars.classList.toggle('long', high >= 1000);
  inspect(index);
}

function showCase(key: string, focus = false) {
  const name = preset(key);
  if (local()) return;
  const option = targets.findIndex((tgt) => equal(tgt, scenarios[name]));
  target.value = String(option);
  cut.value = '50';
  index = name === 'mac' ? 4 : 5;
  draw();
  if (focus) {
    get('target').focus({ preventScroll: true });
    get('lab').scrollIntoView({ block: 'start' });
  }
}

function toggleData() {
  get('story').hidden = local();
  get('presets').hidden = local();
  restore.hidden = !local();
  get('feedback').textContent = '';
  const intro = initial.cloneNode(true) as HTMLElement;
  if (local()) {
    const one = el('h1', t('Compare your CI runs', 'Сравнение запусков CI'));
    const lead = el(
      'p',
      t(
        'Files stay in this tab. Choose a job or step shared across all runs.',
        'Файлы остаются в этой вкладке. Выберите задачу или шаг, который есть во всех запусках.',
      ),
    );
    lead.className = 'lead';
    intro.replaceChildren(one, lead);
  }
  get('intro').replaceWith(intro);
  const sample = get('sample');
  const model = t('Dependency models', 'Модели зависимостей');
  sample.textContent = local()
    ? `${t('Your runs', 'Ваши запуски')} · ${graphs.length}`
    : t('Vite · 11 runs', 'Vite · 11 запусков');
  if (local()) {
    const models = [...new Set(graphs.map((g) => g.run.model))];
    const note = el('small', `${model} · ${models.join(', ')}`);
    sample.append(note);
  }
  fillOptions();
  cut.value = '50';
  index = 0;
  if (local()) draw();
  else showCase(location.hash.slice(1));
}

function exportCSV() {
  const lines = ['row,run_number,cut_percent,observed_s,jobs_targeted,work_cut_s,projected_s,saved_s'];
  for (const [i, m] of details.rows.entries()) {
    lines.push(
      [
        i + 1,
        local() ? '' : number(i),
        current(),
        m.baseline,
        m.affectedJobs,
        m.workSaved,
        m.elapsed,
        m.saved,
      ].join(','),
    );
  }
  download(
    new Blob([`${lines.join('\r\n')}\r\n`], { type: 'text/csv;charset=utf-8' }),
    `runbend-${selected().kind}-${current()}.csv`,
  );
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = el('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const messages: Record<string, string> = {
  count: t('Choose 2–40 snapshots together.', 'Выберите от 2 до 40 снимков одновременно.'),
  size: t('Choose up to 16 MiB in total.', 'Общий размер файлов должен быть не больше 16 МиБ.'),
  duplicate: t(
    'The same GitHub attempt appears twice. Remove duplicate attempts.',
    'Одна попытка GitHub встречается дважды. Уберите повторы.',
  ),
  format: t(
    'Use runbend/v1 files from --snapshot.',
    'Выберите файлы runbend/v1, полученные с помощью --snapshot.',
  ),
  common: t(
    'No unique job or shared step appears in every run.',
    'У запусков нет общей задачи с уникальным именем или общего шага.',
  ),
};

open.addEventListener('click', () => files.click());
files.addEventListener('change', async () => {
  if (!files.files?.length) return;
  const chosen = Array.from(files.files);
  files.value = '';
  open.disabled = restore.disabled = true;
  try {
    const loaded = await snapshots(chosen);
    graphs = loaded.graphs;
    targets = loaded.targets;
    toggleData();
  } catch (error) {
    get('feedback').textContent =
      error instanceof SeriesInputError
        ? messages[error.message]
        : t(
            'Could not read the selection. Check that each file contains valid snapshots.',
            'Не удалось открыть выбранные файлы. Проверьте формат каждого снимка.',
          );
  } finally {
    open.disabled = restore.disabled = false;
  }
});
restore.addEventListener('click', () => {
  graphs = vite;
  targets = viteTargets;
  toggleData();
  open.focus();
});
cut.addEventListener('input', draw);
target.addEventListener('change', draw);
get('csv').addEventListener('click', exportCSV);
get('png').addEventListener('click', async () => {
  const name = `runbend-${selected().kind}-${current()}.png`;
  try {
    const blob = await seriesCard(details, selected(), current(), local());
    download(blob, name);
  } catch {
    get('feedback').textContent = t(
      'PNG export is unavailable. Try CSV.',
      'PNG недоступен. Попробуйте CSV.',
    );
  }
});
for (const control of document.querySelectorAll<HTMLElement>('[data-case]')) {
  control.addEventListener('click', (event) => {
    if (local()) return;
    event.preventDefault();
    const key = preset(control.dataset.case ?? 'mac');
    showCase(key, control.tagName === 'A');
    if (location.protocol !== 'file:') history.replaceState(null, '', `#${key}`);
  });
}
window.addEventListener('hashchange', () => showCase(location.hash.slice(1)));
toggleData();
get('lab').hidden = false;
