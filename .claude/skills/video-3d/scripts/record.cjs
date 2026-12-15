// Enregistreur image par image (Playwright + Chromium headless, WebGL logiciel SwiftShader).
// node record.cjs <url> preview [t1,t2,...] <dossier-projet>   -> apercus/t_X.png
// node record.cjs <url> full "" <dossier-projet>               -> frames/fNNNNN.jpg + frames/fps.txt
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) {
  console.error('Playwright introuvable : npm i -g playwright (ou npm i playwright dans le projet)'); process.exit(1);
}
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const [url, mode = 'preview', times = '', dir = process.cwd()] = process.argv.slice(2);
  const opts = { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] };
  if (process.env.CHROMIUM_PATH) opts.executablePath = process.env.CHROMIUM_PATH;
  const browser = await chromium.launch(opts);
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => { errors.push(e.message); console.error('ERREUR PAGE', e.message); });
  page.on('console', (m) => { if (m.type() === 'error') { errors.push(m.text()); console.error('CONSOLE', m.text()); } });
  await page.goto(url, { waitUntil: 'load' });
  try {
    await page.waitForFunction(() => window.ready === true, null, { timeout: 60000 });
  } catch (e) {
    console.error('La page ne signale pas window.ready = true (erreur JS ?)', errors.join(' | ')); process.exit(1);
  }
  const { duree, fps } = await page.evaluate(() => window.VIDEO || { duree: 10, fps: 30 });

  if (mode === 'preview') {
    const out = path.join(dir, 'apercus');
    fs.mkdirSync(out, { recursive: true });
    const list = times ? times.split(',').map(Number) : Array.from({ length: 8 }, (_, i) => +(i * duree / 8 + 0.5).toFixed(2));
    for (const t of list) {
      await page.evaluate((tt) => window.renderAt(tt), t);
      const f = path.join(out, `t_${String(t).replace('.', '_')}.png`);
      await page.screenshot({ path: f });
      console.log(f);
    }
  } else {
    const out = path.join(dir, 'frames');
    fs.rmSync(out, { recursive: true, force: true });
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'fps.txt'), String(fps));
    const N = Math.round(duree * fps), t0 = Date.now();
    for (let i = 0; i < N; i++) {
      await page.evaluate((tt) => window.renderAt(tt), i / fps);
      await page.screenshot({ path: path.join(out, `f${String(i).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 93 });
      if (i % 90 === 0) {
        const el = (Date.now() - t0) / 1000, eta = i ? el / i * (N - i) : 0;
        console.log(`image ${i}/${N} — ${el.toFixed(0)} s écoulées, ~${eta.toFixed(0)} s restantes`);
      }
    }
    console.log(`${N} images dans ${out}`);
  }
  await browser.close();
  if (errors.length) process.exit(3);
})().catch((e) => { console.error('ÉCHEC', e); process.exit(1); });
