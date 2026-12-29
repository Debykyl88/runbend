import { difference, labelFor } from '../compare.ts';
import { reference } from '../input/url.ts';
import { clock, compact, duration, models, summary } from '../report.ts';
import type { Session } from './state.ts';

/** Draw a portable chart from timing data alone. No remote images or HTML capture. */
export async function card(s: Session): Promise<Blob> {
  const { graph, result, pinned } = s;
  const { projection: p, experiment: e } = result;
  const { run, nodes, baseline } = graph;
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('PNG export requires Canvas support.');
  await document.fonts.ready;
  const ink = '#f5f6f7',
    muted = '#a9afba',
    green = '#c0f56c',
    purple = '#b1a3ff';
  function rect(x: number, y: number, w: number, h: number, color: string, r = 0) {
    if (!ctx) return;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
  }
  function label(
    value: string,
    x: number,
    y: number,
    size: number,
    color = ink,
    weight = 500,
    width = 1220,
    mono = false,
  ) {
    if (!ctx) return;
    ctx.fillStyle = color;
    ctx.font = `${weight} ${size}px ${mono ? 'Mono' : 'Geist'}, sans-serif`;
    let text = value;
    if (ctx.measureText(value).width > width) {
      let low = 0;
      let high = value.length;
      while (high - low > 1) {
        const mid = Math.floor((high + low) / 2);
        if (ctx.measureText(`${value.slice(0, mid)}…`).width <= width) low = mid;
        else high = mid;
      }
      text = `${value.slice(0, low)}…`;
    }
    ctx.fillText(text, x, y);
  }
  const ref = run.source ? reference(run.source) : null;
  const who = ref ? `${ref.repo}   /   ${run.title}   #${ref.id}` : run.title;
  const headline =
    e.kind === 'jobs' && e.ids.length === 1
      ? `What if ${compact(s.job.name)} took ${e.percent}% less time?`
      : summary(result);
  rect(0, 0, 1280, 640, '#101113');
  ctx.save();
  ctx.translate(50, 27);
  ctx.strokeStyle = green;
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'square';
  ctx.lineJoin = 'round';
  ctx.stroke(new Path2D('M3 7h15l4 4-4 4H9M4 15h.1M3 23h10l4-4M23 18l5 5'));
  ctx.restore();
  label('Runbend', 94, 52, 29, ink, 660);
  label('GitHub Actions simulator', 245, 51, 19, muted, 440);
  ctx.textAlign = 'right';
  label(who, 1228, 51, 18, muted, 450, 655, true);
  ctx.textAlign = 'left';
  rect(52, 79, 1176, 1, '#33363b');
  if (pinned) {
    label('Compare two changes', 52, 138, 35, ink, 600);
    ctx.textAlign = 'right';
    label(`Observed   ${clock(baseline)}`, 1228, 136, 21, muted, 500, 530, true);
    const alternatives = [pinned, result];
    for (const [i, row] of alternatives.entries()) {
      const { elapsed, workSaved } = row.projection;
      const y = 172 + i * 156;
      const color = i ? green : purple;
      rect(52, y, 1176, 140, '#191b1f', 16);
      rect(78, y + 22, 38, 38, i ? '#27311f' : '#2c263e', 8);
      ctx.textAlign = 'center';
      label(i ? 'B' : 'A', 97, y + 49, 23, color, 650, 34, true);
      ctx.textAlign = 'left';
      const name = labelFor(graph, row);
      ctx.font = '550 23px Geist';
      if (ctx.measureText(name).width > 595 && name.includes(' + ')) {
        const split = name.indexOf(' + ');
        label(name.slice(0, split), 132, y + 34, 21, ink, 550, 595);
        label(name.slice(split + 1), 132, y + 63, 21, ink, 550, 595);
      } else {
        label(name, 132, y + 50, 23, ink, 550, 595);
      }
      rect(78, y + 88, 645, 14, '#34373e', 6);
      if (elapsed) rect(78, y + 88, Math.max(3, (elapsed / baseline) * 645), 14, color, 6);
      ctx.textAlign = 'right';
      label(row.plan?.feasible === false ? 'Earliest finish' : 'Finish', 940, y + 47, 19, muted);
      label(clock(elapsed), 940, y + 102, 32, color, 550, 195, true);
      label('Job time cut', 1196, y + 47, 19, muted);
      label(clock(workSaved), 1196, y + 102, 32, ink, 550, 232, true);
    }
    ctx.textAlign = 'left';
    label(difference(pinned, result), 52, 535, 28, ink, 550, 1176);
    label(
      `${models[run.model]}  ·  Same run  ·  Estimated with fixed gaps`,
      52,
      603,
      17,
      muted,
      440,
      835,
    );
    ctx.textAlign = 'right';
    label('github.com/chidori31/runbend', 1228, 603, 17, green, 520, 320, true);
    return png(canvas);
  }
  label(headline, 52, 134, 34, ink, 560, 1176);
  const values = [
    { x: 52, title: 'Observed', time: baseline },
    {
      x: 355,
      title: result.plan?.feasible === false ? 'Earliest possible' : 'Projected',
      time: p.elapsed,
    },
    { x: 666, title: 'Elapsed time saved', time: p.saved },
    { x: 985, title: 'Job time saved', time: p.workSaved },
  ];
  for (const { x, title, time } of values) {
    label(title, x, 188, 19, muted, 460);
    const value = time >= 3600 ? clock(time) : duration(time);
    const width = x === 666 ? 296 : 239;
    let size = 49;
    do {
      ctx.font = `550 ${size}px Geist`;
      if (ctx.measureText(value).width <= width) break;
      size--;
    } while (size > 18);
    label(value, x, 245, size, x === 666 ? green : ink, 550, width);
  }
  ctx.strokeStyle = '#7d828c';
  ctx.lineWidth = 2.5;
  ctx.stroke(new Path2D('M286 227h30m-10-10 10 10-10 10'));
  rect(632, 171, 1, 80, '#36383e');
  rect(952, 171, 1, 80, '#36383e');

  const priority = (i: number) => (p.times[i].cut > 0 ? 3 : p.times[i].slack === 0 ? 2 : 1);
  const visible = [...s.order]
    .sort((a, b) => priority(b) - priority(a) || nodes[b].job.duration - nodes[a].job.duration)
    .slice(0, 5)
    .sort((a, b) => nodes[a].job.start - nodes[b].job.start);
  const left = 420;
  const right = 1130;
  const x = (t: number) => left + (t / baseline) * (right - left);
  const height = 270;
  rect(52, 284, 1176, height, '#191b1f', 16);
  for (let i = 0; i < 6; i++) rect(x((i * baseline) / 5), 299, 1, height - 30, '#2d3037');
  for (const [row, i] of visible.entries()) {
    const { job } = nodes[i];
    const t = p.times[i];
    const y = 284 + (height * (row + 0.5)) / visible.length;
    const color = t.cut ? green : t.slack === 0 ? purple : '#707a8c';
    const name = compact(job.name);
    rect(76, y - 4, 8, 8, color, 3);
    label(name, 99, y + 6, 18, t.cut ? green : ink, 470, left - 120);
    const from = x(t.start),
      to = x(t.finish);
    if (t.start !== job.start) rect(to, y - 1, x(job.start + job.duration) - to, 2, '#525864');
    if (t.cut) {
      const w = x(t.finish + t.cut) - to;
      ctx.save();
      ctx.beginPath();
      ctx.rect(to, y - 10, w, 20);
      ctx.clip();
      rect(to, y - 10, w, 20, '#25301c');
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = '#87af4d';
      for (let j = to - 18; j < to + w; j += 7) {
        ctx.beginPath();
        ctx.moveTo(j, y + 10);
        ctx.lineTo(j + 14, y - 10);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (to > from) rect(from, y - 10, Math.max(4, to - from), 20, color, 4);
    ctx.textAlign = 'right';
    label(clock(t.finish - t.start), 1207, y + 6, 16, t.cut ? green : ink, 440, 72, true);
    ctx.textAlign = 'left';
  }
  if (p.saved) {
    for (let i = 300; i < 540; i += 8) rect(x(p.elapsed), i, 2, 4, green);
  }
  const status = result.plan?.feasible === false ? 'Target unreachable' : models[run.model];
  label(
    `${status}  ·  ${visible.length} of ${nodes.length} jobs shown  ·  Estimated with fixed gaps`,
    52,
    603,
    17,
    muted,
    440,
    866,
  );
  ctx.textAlign = 'right';
  label('github.com/chidori31/runbend', 1228, 603, 17, green, 520, 320, true);
  return png(canvas);
}

function png(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('PNG export failed.'))),
      'image/png',
    ),
  );
}
