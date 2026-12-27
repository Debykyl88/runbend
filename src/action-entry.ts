import { appendFile } from 'node:fs/promises';
import { analyzeAction } from './action.ts';

try {
  const { GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: report } = process.env;
  if (!output || !report) throw new Error('GitHub Actions output paths are missing.');
  const { summary, outputs } = await analyzeAction(process.env);
  await appendFile(report, `${summary}\n`);
  await appendFile(output, `${outputs}\n`);
  process.stdout.write('Runbend wrote a timing estimate to the job summary.\n');
} catch (error) {
  const message = error instanceof Error ? error.message : 'Cannot read this workflow.';
  process.stderr.write(`Runbend: ${message.replace(/\p{Cc}/gu, ' ')}\n`);
  process.exitCode = 1;
}
