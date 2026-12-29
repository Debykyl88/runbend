import { clock, compact, duration } from '../report.ts';
import { html } from './html.ts';
import { icon } from './icons.ts';
import type { Session } from './state.ts';

function ticks(total: number) {
  const values: number[] = [0];
  const unit =
    [
      1, 2, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 300, 600, 900, 1200, 1800, 3600, 7200, 14400, 28800,
      86400,
    ].find((n) => total / n <= 6.5) ?? Math.ceil(total / 5);
  for (let i = unit; i < total * 0.85; i += unit) values.push(i);
  return [...values, total];
}

function metric(n: number) {
  const value = n >= 3600 ? clock(n) : duration(n);
  return html`<strong class="${value.length > 7 ? 'long' : ''}" title="${duration(n)}">${value}</strong>`;
}

export function metrics(s: Session) {
  const { baseline } = s.graph;
  const { projection: p, plan } = s.result;
  const pct = Math.round((p.saved / baseline) * 100);
  return html`<div class="run-metric">
      <div><div class="metric-label">Observed</div>${metric(baseline)}</div>
      <span class="time-arrow">${icon('arrow', 25)}</span>
      <div><div class="metric-label">${plan?.feasible === false ? 'Earliest possible' : 'Projected'}</div>${metric(p.elapsed)}</div>
    </div>
    <div class="saved-metric"><div class="metric-label">Elapsed time saved</div>
      <div class="measure">${metric(p.saved)}<span class="rate">${pct}%</span></div>
    </div>
    <div class="work-metric"><div class="metric-label">Total job time saved</div>
      ${metric(p.workSaved)}
    </div>`;
}

export function chart(s: Session) {
  const { nodes, baseline } = s.graph;
  const { projection: p } = s.result;
  const scale = (n: number) => Number(((n * 100) / baseline).toFixed(5));
  const values = ticks(baseline);
  const marker = scale(p.elapsed);
  const filter = s.search.trim().toLowerCase();
  const active = new Set(s.ids);
  const rows = s.order.filter(
    (i) =>
      (!s.critical || p.times[i].slack === 0) &&
      (!filter ||
        nodes[i].job.name.toLowerCase().includes(filter) ||
        compact(nodes[i].job.name).toLowerCase().includes(filter)),
  );
  return html`<div class="axis grid-row">
      <div class="axis-title">Job</div>
      <div class="scale">${values.map((n) => html`<span style="left:${scale(n)}%">${clock(n)}</span>`)}</div>
      <div class="axis-end">After</div>
    </div>
    <div class="tracks">
      <div class="guide grid-row" aria-hidden="true"><div class="guide-track">
        ${values.map((n) => html`<span style="left:${scale(n)}%"></span>`)}
        ${rows.length > 0 && marker < 99.95 && html`<i style="left:${marker}%"></i>`}
      </div></div>
      ${rows.map((i) => {
        const { job } = nodes[i];
        const time = p.times[i];
        const beforeEnd = job.start + job.duration;
        const isPlanned = s.mode === 'target' || s.allSteps;
        const selected = isPlanned ? time.cut > 0 : active.has(job.id);
        const critical = time.slack === 0;
        const shifted = job.start > time.start;
        const after = time.finish - time.start;
        const name = compact(job.name);
        const timing = `${clock(time.start)} – ${clock(time.finish)} · ${critical ? 'Critical path' : `${duration(time.slack)} slack`}`;
        return html`<div class="lane grid-row ${selected ? 'active' : ''} ${critical ? 'critical' : ''}">
          <div class="lane-label">
            <button type="button" class="lane-pick" data-action="pick" data-value="${i}" aria-pressed="${selected ? 'true' : 'false'}" title="${job.name} · ${timing}" aria-label="${name} · ${timing}">
              <span class="lane-dot"></span><span class="ellipsis">${name}</span>
            </button>
          </div>
          <div class="track" aria-hidden="true">
            ${
              shifted &&
              html`<span class="shift" style="left:${scale(time.finish)}%;width:${scale(beforeEnd - time.finish)}%"></span>
              <span class="former" style="left:${scale(job.start)}%;width:${scale(job.duration)}%"></span>`
            }
            ${time.cut > 0 && html`<span class="hatch" style="left:${scale(time.finish)}%;width:${scale(time.cut)}%"></span>`}
            ${after > 0 && html`<span class="bar" style="left:${scale(time.start)}%;width:${scale(after)}%"></span>`}
          </div>
          <span class="lane-clock">${clock(after)}</span>
        </div>`;
      })}
      ${!rows.length && html`<p class="empty">No jobs match. <button data-action="clear-filter" class="text-btn">Clear filters</button></p>`}
    </div>`;
}

export function timeline(s: Session) {
  return html`<section class="panel timeline ${s.graph.baseline >= 3600 ? 'hours' : ''}" aria-label="Job timeline">
    <header class="panel-title">
      <h2>Job timeline <span class="count">${s.graph.nodes.length}</span></h2>
      <div class="filters">
        ${s.graph.nodes.length > 10 && html`<label class="find">${icon('search', 15)}<input id="filter" type="search" aria-label="Filter jobs" placeholder="Find job" value="${s.search}"/></label>`}
        <button id="critical" type="button" data-action="critical" class="toggle" aria-pressed="${s.critical ? 'true' : 'false'}"><span></span>Critical only</button>
      </div>
    </header>
    <div id="chart">${chart(s)}</div>
    <div class="legend">
      <span><i class="key selected"></i>Selected</span>
      <span><i class="key path"></i>Critical path</span>
      <span><i class="key other"></i>Other jobs</span>
      <span><i class="key removed"></i>Time cut</span>
      <span><i class="key line"></i>New finish</span>
    </div>
  </section>`;
}

export function explanation(s: Session) {
  const { projection: p } = s.result;
  const joined = s.graph.nodes.filter((_, i) => s.base.times[i].slack > 0 && p.times[i].slack === 0);
  const during = p.workSaved - p.saved;
  if (!p.workSaved && s.mode === 'experiment' && s.ids.length === 1 && !s.step && !s.job.duration)
    return html`<strong>No recorded job time</strong><p>This job has zero seconds of work to cut. Check Timing model for notes or choose another job.</p>`;
  if (!p.workSaved)
    return html`<strong>Original timing</strong><p>Increase the cut or choose a longer step to see a change in whole seconds.</p>`;
  if (!p.saved) {
    // A small common prerequisite may come first in topological order. Prefer
    // an unchanged critical job with the largest measured single-job opportunity.
    const blocker = s.suggestions.find(({ job }) => {
      const i = s.graph.index.get(job.id);
      return i !== undefined && !p.times[i].slack && !p.times[i].cut;
    });
    return html`<strong>The finish stays put</strong><p>${blocker ? html`<b>${compact(blocker.job.name)}</b> is still on the critical path.` : 'Another branch still determines the finish.'} This frees job time only.</p>`;
  }
  if (joined.length) {
    const one = p.times.filter((t) => t.cut > 0).length === 1;
    const note = one
      ? `The last ${duration(during)} of cuts save no extra elapsed time.`
      : `Of the ${duration(p.workSaved)} removed across jobs, ${duration(p.saved)} moves the finish earlier.`;
    return html`<strong>${during ? 'A new bottleneck' : 'A new tie'}</strong>
    <p><b>${compact(joined[0].job.name)}</b> now sits on the critical path. ${during ? note : 'Shortening just one branch may no longer help.'}</p>`;
  }
  if (during)
    return html`<strong>Some work runs in parallel</strong><p>Only ${duration(p.saved)} of the ${duration(p.workSaved)} cut moves the finish. The remaining ${duration(during)} reduces total job time.</p>`;
  return html`<strong>Every second counts here</strong><p>All ${duration(p.saved)} of this cut moves the finish earlier. The critical path is still the same.</p>`;
}
