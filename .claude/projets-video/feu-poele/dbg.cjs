const { chromium } = require('playwright'); const { spawn } = require('child_process');
(async () => {
  const srv = spawn('python3', ['-m', 'http.server', '8791', '--bind', '127.0.0.1'], { cwd: __dirname + '/prj', stdio: 'ignore' }); await new Promise(r => setTimeout(r, 1000));
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 } }); p.on('pageerror', e => console.log('ERR', e.message));
  await p.goto('http://127.0.0.1:8791/index.html'); await p.waitForFunction(() => window.ready === true, null, { timeout: 90000 });
  const r = await p.evaluate(() => { window.renderAt(24.5); return window.__dbg ? window.__dbg() : 'nodbg'; }); console.log(r);
  await b.close(); srv.kill();
})();
