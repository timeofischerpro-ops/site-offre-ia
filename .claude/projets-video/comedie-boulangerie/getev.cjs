const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs');
(async () => {
  const port = 8769;
  const srv = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: __dirname + '/prj', stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 1200));
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  await p.goto(`http://127.0.0.1:${port}/index.html`);
  await p.waitForFunction(() => window.ready === true, null, { timeout: 90000 });
  const ev = await p.evaluate(() => window.EVENTS);
  fs.writeFileSync(__dirname + '/events.json', JSON.stringify(ev));
  console.log(ev.length, 'événements');
  await b.close(); srv.kill();
})();
