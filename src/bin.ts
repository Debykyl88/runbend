import { cli } from './cli.ts';

declare const __VIEWER__: string;
declare const __VERSION__: string;

try {
  const { output, code } = await cli(process.argv.slice(2), __VERSION__, __VIEWER__);
  process.stdout.write(output.endsWith('\n') ? output : `${output}\n`);
  process.exitCode = code;
} catch (error) {
  const message = error instanceof Error ? error.message : 'Unexpected error.';
  process.stderr.write(`Runbend: ${message.replace(/\p{Cc}/gu, ' ')}\n`);
  process.exitCode = 1;
}
