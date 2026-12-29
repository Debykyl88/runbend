import { createHash } from 'node:crypto';
import { chmod, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { build, transform } from 'esbuild';
import { publishNote } from './field-note.mjs';
import { publishSeries } from './series.mjs';

const utf = (path) => readFile(path, 'utf8');
const { version } = JSON.parse(await utf('package.json'));
const shared = {
  bundle: true,
  charset: 'utf8',
  minify: true,
  legalComments: 'none',
  logLevel: 'warning',
};
const web = await build({
  ...shared,
  platform: 'browser',
  format: 'iife',
  entryPoints: ['src/ui/app.ts'],
  target: 'es2022',
  write: false,
});
const script = web.outputFiles[0].text.replace(/\r\n/g, '\n');
const hash = createHash('sha256').update(script).digest('base64');
const { code: styles } = await transform(
  `${await utf('src/ui/style.css')}\n${await utf('src/ui/layout.css')}`,
  { loader: 'css', minify: true },
);
const font = async (family) =>
  (
    await readFile(`node_modules/@fontsource-variable/${family}/files/${family}-latin-wght-normal.woff2`)
  ).toString('base64');
const css = styles
  .replace('GEIST_SANS', await font('geist'))
  .replace('GEIST_MONO', await font('geist-mono'));
const notices = `${await utf('LICENSE')}\n${await utf('THIRD_PARTY_NOTICES.md')}`;
const viewer = (await utf('src/ui/index.html'))
  .replace('__HASH__', hash)
  .replace('/*__STYLE__*/', () => css)
  .replace('/*__SCRIPT__*/', () => script)
  .replace('</html>', () => `<!--\n${notices.replaceAll('--', '==')}\n-->\n</html>`);
await mkdir('dist/site', { recursive: true });
await writeFile('dist/site/index.html', viewer);
await writeFile('dist/site/.nojekyll', '');
await copyFile('src/input/sample.json', 'dist/site/vite.json');
await publishNote(notices);
await publishSeries(notices);
try {
  await copyFile('docs/preview.png', 'dist/site/preview.png');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
// Resolve the same YAML ESM entry point as the viewer. Keep Node built-ins native.
await build({
  ...shared,
  platform: 'neutral',
  external: ['node:*'],
  format: 'esm',
  target: 'node22',
  entryPoints: ['src/bin.ts'],
  outfile: 'dist/runbend.mjs',
  banner: {
    js: `#!/usr/bin/env node\n/*! Runbend v${version}, MIT. Third-party notices included in the embedded viewer. */`,
  },
  define: { __VIEWER__: JSON.stringify(viewer), __VERSION__: JSON.stringify(version) },
});
await chmod('dist/runbend.mjs', 0o755);
process.stdout.write(
  `Runbend v${version} · interactive HTML ${Math.ceil(Buffer.byteLength(viewer) / 1024)} KiB · Node CLI bundled\n`,
);
