import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { transform } from 'esbuild';
import { evaluate } from '../src/core/experiment.ts';
import { read } from '../src/input/read.ts';
import { clock, project, website } from '../src/report.ts';
import { scenarioLink } from '../src/ui/share.ts';

const note = `${website}98-seconds/`;
const win = '161260266313';
const mac = '161260266265';
const lanes = [
  [win, 'Windows'],
  [mac, 'macOS'],
  ['161260266288', 'Ubuntu'],
];
const choices = [
  ['original', [win], 0],
  ['windows', [win], 50],
  ['mac', [mac], 50],
  ['both', [mac, win], 50],
];

const en = {
  title: '98 seconds less work. Why does CI still take 6:16?',
  heading: '98 seconds less work.<br>Why is CI still <em>6:16?</em>',
  description:
    'One Vite build, nine GitHub Actions jobs. Cut a test job in half and see how much sooner the workflow would finish.',
  kicker: 'Field notes',
  legend: 'Which tests should take half as long?',
  labels: ['Original', 'Windows', 'macOS', 'Both'],
  metrics: ['CI duration', 'Job time cut', 'Wait saved'],
  seconds: 's',
  explanations: [
    'Windows finishes at 3:31. The final check still needs the macOS result at 6:09.',
    'Windows finishes at 1:53. The last macOS test still ends at 6:09. Try macOS instead.',
    'macOS finishes at 3:12. Windows now finishes last at 3:31. Try both to recover those 19 seconds.',
    'macOS finishes at 3:12, just three seconds after Ubuntu. Improving Windows further won’t change the result.',
  ],
  replay: 'Open this replay',
  caption:
    'Three of six parallel test jobs. The last one to finish is green. The hatched area shows work removed.',
  footer: 'Source code',
  demo: 'Try Runbend',
};
const ru = {
  title: 'Минус 98 секунд. Почему сборка по-прежнему длится 6:16?',
  heading: 'Минус <em>98 секунд.</em><br>Почему CI не ускорился?',
  description:
    'Одна сборка Vite, девять задач GitHub Actions. Сократите время тестов вдвое и проверьте, когда закончится вся сборка.',
  kicker: 'Разбор',
  legend: 'Какие тесты ускорить вдвое?',
  labels: ['Исходно', 'Windows', 'macOS', 'Обе ОС'],
  metrics: ['Сборка', 'Экономия на задачах', 'Выигрыш в CI'],
  seconds: ' с',
  explanations: [
    'Тесты Windows завершились на отметке 3:31. Последняя проверка ждала результатов macOS до 6:09.',
    'Тесты Windows заканчиваются на отметке 1:53. Тесты macOS по-прежнему идут до 6:09. Теперь выберите macOS.',
    'Тесты macOS закончились бы на отметке 3:12. До 3:31 пришлось бы ждать Windows. Ускорьте обе задачи, чтобы вернуть 19 секунд.',
    'Тесты macOS заканчиваются на отметке 3:12, всего на три секунды позже Ubuntu. Дальше ускорять Windows уже бесполезно.',
  ],
  replay: 'Открыть в Runbend',
  caption:
    'Три из шести параллельных задач. Зелёным выделена последняя по времени завершения, штриховкой показано сокращение.',
  footer: 'Исходный код',
  demo: 'Открыть Runbend',
};

function panel(graph, choice, index, t) {
  const [key, ids, percent] = choice;
  const result = evaluate(graph, { kind: 'jobs', ids, percent });
  const { elapsed, times, saved, workSaved } = result.projection;
  const values = [clock(elapsed), workSaved + t.seconds, saved + t.seconds];
  const pct = (n) => `${((100 * n) / graph.baseline).toFixed(4)}%`;
  const href = scenarioLink({ origin: 'demo', result }).replaceAll('&', '&amp;');
  const rows = lanes.map(([id, label]) => {
    const i = graph.index.get(id);
    const { start, finish, slack } = times[i];
    const { duration } = graph.nodes[i].job;
    return `<div class="row${slack === 0 ? ' last' : ''}">
      <span>${label}</span>
      <span class="track" aria-hidden="true"><i style="left:${pct(start)};width:${pct(duration)}"><b style="width:${((100 * (finish - start)) / duration).toFixed(4)}%"></b></i></span>
      <span>${clock(finish)}</span>
    </div>`;
  });
  return `<div class="result ${key}">
    <dl>${values.map((v, i) => `<div><dt>${t.metrics[i]}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <div class="plot">
      <div class="row ticks" aria-hidden="true"><span></span><div>${[0, 120, 240, 360].map((s) => `<span style="left:${pct(s)}">${clock(s)}</span>`).join('')}</div></div>
      ${rows.join('')}
    </div>
    <div class="insight"><p>${t.explanations[index]}</p><a href="${href}">${t.replay} <span aria-hidden="true">↗</span></a></div>
  </div>`;
}

export async function publishNote(notices) {
  const graph = read(JSON.parse(await readFile('src/input/sample.json', 'utf8')));
  const out = 'dist/site/98-seconds';
  await mkdir(`${out}/ru`, { recursive: true });
  await copyFile('docs/replay.mp4', `${out}/replay.mp4`);
  const { code } = await transform(await readFile('docs/note/style.css', 'utf8'), {
    loader: 'css',
    minify: true,
  });
  const font = async (set) =>
    (
      await readFile(`node_modules/@fontsource-variable/geist/files/geist-${set}-wght-normal.woff2`)
    ).toString('base64');
  const styles = code
    .replace('SANS_LATIN', await font('latin'))
    .replace('SANS_CYRILLIC', await font('cyrillic'));
  for (const [lang, t] of [
    ['en', en],
    ['ru', ru],
  ]) {
    const path = lang === 'ru' ? 'ru/' : '';
    const alt =
      lang === 'ru' ? '<a lang="en" href="../">English</a>' : '<a lang="ru" href="ru/">По-русски</a>';
    const lead = choices
      .map(
        ([key], i) =>
          `<input type="radio" name="scenario" id="${key}" ${i === 1 ? 'checked' : ''}><label for="${key}">${t.labels[i]}</label>`,
      )
      .join('');
    const body = await readFile(`docs/note/${lang}.html`, 'utf8');
    const page = `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <meta name="theme-color" content="#f6f6f1">
  <meta name="description" content="${t.description}">
  <link rel="canonical" href="${note}${path}">
  <link rel="alternate" hreflang="en" href="${note}">
  <link rel="alternate" hreflang="ru" href="${note}ru/">
  <meta property="og:url" content="${note}${path}">
  <meta property="og:type" content="article">
  <meta property="og:title" content="${t.title}">
  <meta property="og:description" content="${t.description}">
  <meta property="og:image" content="${website}preview.png">
  <meta name="twitter:card" content="summary_large_image">
  <title>${t.title} · Runbend</title>
  <style>${styles}</style>
</head>
<body>
  <header>
    <a class="brand" href="${website}"><svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#141619"/><path fill="none" stroke="#c4f768" stroke-width="3.5" d="M5 8h13l4 4-4 4H9M4 16h2M5 24h8l5-5m4 0 5 5"/></svg>Runbend</a>
    ${alt}<a href="${project}">GitHub ↗</a>
  </header>
  <main>
    <article>
      <div class="tag">${t.kicker} 01 <span>/</span> vitejs/vite <span>/</span> CI</div>
      <h1>${t.heading}</h1>
      <p class="lead">${t.description}</p>
      <figure>
        <fieldset>
          <legend>${t.legend}</legend>
          ${lead}
          <div class="results" aria-live="polite">${choices.map((choice, i) => panel(graph, choice, i, t)).join('')}</div>
        </fieldset>
        <figcaption>${t.caption}</figcaption>
      </figure>
      <div class="copy">${body}</div>
    </article>
  </main>
  <footer><span>Runbend / MIT</span><a href="${project}">${t.footer}</a><a href="${website}">${t.demo} ↗</a></footer>
</body>
<!--${notices.replaceAll('--', '==')}-->
</html>`;
    await writeFile(`${out}/${path}index.html`, page);
  }
}
