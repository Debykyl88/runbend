import { difference, labelFor, sameChange, warning } from '../compare.ts';
import { clock } from '../report.ts';
import { html } from './html.ts';
import type { Session } from './state.ts';

export function comparison(s: Session) {
  if (!s.pinned) return html``;
  const a = s.pinned;
  const b = s.result;
  const rows = [a, b];
  const same = sameChange(a.experiment, b.experiment);
  return html`<div class="compare-box">
    <div class="compare-head">
      <h2>Compare changes</h2>
      <button class="text-btn" type="button" id="swap" data-action="swap">Swap A and B</button>
    </div>
    <table aria-label="Two independent estimates for the same run">
      <thead><tr><th scope="col">Change</th><th scope="col">Finish</th><th scope="col">Job time cut</th></tr></thead>
      <tbody>${rows.map((row, i) => {
        const name = labelFor(s.graph, row);
        return html`<tr>
          <th scope="row"><div><b>${i ? 'B' : 'A'}</b><span><small>${i ? 'Current' : 'Pinned'}</small><span title="${name}">${name}</span></span></div></th>
          <td>${clock(row.projection.elapsed)}</td>
          <td>${clock(row.projection.workSaved)}</td>
        </tr>`;
      })}</tbody>
    </table>
    <p role="status">${same ? 'A is pinned. Change a job, step or target below to try B.' : difference(a, b)}</p>
    ${rows.some((r) => r.plan?.feasible === false) && html`<p class="compare-warning">${warning}</p>`}
  </div>`;
}
