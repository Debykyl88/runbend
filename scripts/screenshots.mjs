import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
  args: ['--disable-lcd-text'],
});
try {
  await mkdir('docs', { recursive: true });
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 1280, height: 910 },
    deviceScaleFactor: 1.5,
  });
  await page.goto(new URL('../dist/site/index.html', import.meta.url).href);
  await page.evaluate(() => document.fonts.ready);
  await page.locator('.lane.active').waitFor();
  const height =
    Math.ceil(
      (await page.locator('#stage').boundingBox()).y +
        (await page.locator('#stage').boundingBox()).height,
    ) + 24;
  await page.screenshot({ path: 'docs/demo.png', clip: { x: 0, y: 0, width: 1280, height } });
  await page.locator('[data-action="export"]').click();
  const download = page.waitForEvent('download');
  await page.locator('[data-action="png"]').click();
  await (await download).saveAs('docs/preview.png');
} finally {
  await browser.close();
}
