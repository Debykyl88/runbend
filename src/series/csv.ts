import type { Summary } from '../core/series.ts';

/** Keep exported data numeric. Only the built-in example has public run numbers. */
export function seriesCSV(details: Summary, percent: number, numbers: number[] = []): string {
  const lines = ['row,run_number,cut_percent,observed_s,jobs_targeted,work_cut_s,projected_s,saved_s'];
  for (const [i, m] of details.rows.entries()) {
    lines.push(
      [
        i + 1,
        numbers[i] ?? '',
        percent,
        m.baseline,
        m.affectedJobs,
        m.workSaved,
        m.elapsed,
        m.saved,
      ].join(','),
    );
  }
  return `${lines.join('\r\n')}\r\n`;
}
