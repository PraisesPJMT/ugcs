// Captures a route for visual comparison with Figma.
// Usage: node scripts/screenshot.mjs <url> <out.png> [width] [height] [full=0|1]
import { chromium } from '@playwright/test';
const [, , url, out, w = '1920', h = '1080', full = '0'] = process.argv;
const b = await chromium.launch({ args: ['--disable-gpu-compositing'] });
const p = await b.newPage({ viewport: { width: +w, height: +h } });
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
await p.goto(url);
await p.waitForTimeout(800);
if (full === '1') {
  // expand the scroll container so the full gallery is captured
  await p.addStyleTag({
    content:
      'html,body,#root{height:auto!important;overflow:visible!important} [class*=page]{height:auto!important;overflow:visible!important} [class*=columns]{overflow:visible!important}',
  });
  await p.waitForTimeout(300);
}
await p.screenshot({ path: out, fullPage: full === '1' });
console.log(JSON.stringify({ errs }));
await b.close();
