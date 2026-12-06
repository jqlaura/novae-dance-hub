// Slow week (85%): node tests/slow.js <port> <member video> <practice video> <m:ss part start> [out.mp4]
// Serves the member video from disk as a test assignment that is slowed every week, uploads the
// practice video, and prints the match (d is on the slowed clock: member real time = (kid time + d) × rate).
const { chromium, webkit } = require('playwright');   // BROWSER=webkit for the Safari engine
const fs = require('fs'), path = require('path');
(async () => {
  const [port, memberFile, ownFile, part, out] = process.argv.slice(2);
  const browser = process.env.BROWSER === 'webkit' ? await webkit.launch() : await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 400, height: 860 } });
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log('[console]', m.text()); });
  const slowWeeks = {}; for (let i = 1; i < 100; i++) slowWeeks['HW' + i] = +(process.env.SPEED || 0.85);   // SPEED=0.9 for a 90% week
  await page.route('**/assignments.json*', async (route) => {
    const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assignments.json'), 'utf8'));
    cfg.assignments.push({ id: 'slowtest', title: 'Slow test', demo: true, slowWeeks, members: [{ name: 'Test', video: '__media/member.mp4', mirror: true }] });
    route.fulfill({ contentType: 'application/json', body: JSON.stringify(cfg) });
  });
  await page.route('**/__media/member.mp4', (route) => route.fulfill({ path: memberFile, contentType: 'video/mp4' }));
  await page.goto(`http://127.0.0.1:${port}/index.html`);
  await page.waitForFunction(() => window.__dance && window.__dance.assignments.length, null, { timeout: 20000 });
  await page.evaluate(() => { const s = document.getElementById('assignment'); s.value = 'slowtest'; s.dispatchEvent(new Event('change')); });
  console.log('note:', await page.evaluate(() => { const n = document.getElementById('slowNote'); return n.hidden ? '(hidden)' : n.textContent; }));
  await page.click('#members button:has-text("Test")');
  await page.setInputFiles('#fileP', ownFile);
  await page.waitForFunction(() => window.__dance.env.p, null, { timeout: 60000 });
  await page.click('#mirrorChoice button[data-v="yes"]');
  const [mm, ss] = part.split(':'); await page.fill('#partMin', mm); await page.fill('#partSec', ss);
  await page.click('#videoReady');
  await page.waitForFunction(() => window.__dance.aligned, null, { timeout: 180000 });
  console.log('match:', JSON.stringify(await page.evaluate(() => { const S = window.__dance; return { rate: S.rate, d: +S.d.toFixed(3), memberAtKid0: +((S.d) * S.rate).toFixed(3), how: S.lastAlign.how, notes: S.lastAlign.notes, cscore: S.lastAlign.cscore && +S.lastAlign.cscore.toFixed(3), L: +S.L.toFixed(2) }; })));
  console.log('status:', await page.textContent('#statusSub').catch(() => ''));
  if (out) {
    await page.waitForFunction(() => !document.getElementById('result').hidden || document.getElementById('status').className.includes('err'), null, { timeout: 300000 });
    console.log('result:', await page.textContent('#statusMain'), '|', await page.textContent('#reviewHint'));
    const b64 = await page.evaluate(async () => { const S = window.__dance; if (!S.outBlob) return ''; const buf = new Uint8Array(await S.outBlob.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000)); return btoa(s); });
    if (b64) { fs.writeFileSync(out, Buffer.from(b64, 'base64')); console.log('saved', out); }
  }
  await browser.close();
})();
