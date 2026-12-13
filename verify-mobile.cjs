const puppeteer = require('puppeteer-core');
const launcher = puppeteer.default || puppeteer;

const VIEWPORTS = [
  { name: 'phone-portrait', width: 390, height: 844 },
  { name: 'phone-landscape', width: 844, height: 390 },
  { name: 'tablet', width: 820, height: 1180 },
  { name: 'desktop-small', width: 1024, height: 768 }
];

(async () => {
  const browser = await launcher.launch({
    headless: 'new', executablePath: process.env.CHROME_PATH,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  let failures = 0;
  const check = (n, c, e = '') => {
    if (c) console.log(`  PASS  ${n}`);
    else { failures++; console.log(`  FAIL  ${n} ${e}`); }
  };

  const url = process.argv[2] || 'http://localhost:3000/';

  for (const vp of VIEWPORTS) {
    console.log(`\n=== ${vp.name} (${vp.width}x${vp.height}) ===`);
    const page = await browser.newPage();
    await page.setViewport({ width: vp.width, height: vp.height });

    const errs = [];
    page.on('pageerror', e => errs.push(e.message));

    await page.goto(url, { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 1200));

    const d = await page.evaluate(() => {
      const play = document.querySelector('#start_game_btn');
      const pr = play ? play.getBoundingClientRect() : null;
      const html = document.documentElement;
      const body = document.body;
      return {
        // The scrolling element may be <html> or <body> depending on the browser.
        scrollable: html.scrollHeight > html.clientHeight || body.scrollHeight > body.clientHeight,
        bodyOverflowY: getComputedStyle(body).overflowY,
        htmlOverflowY: getComputedStyle(html).overflowY,
        playVisible: pr ? (pr.top >= 0 && pr.bottom <= window.innerHeight) : false,
        playTop: pr ? Math.round(pr.top) : null,
        docScrollH: html.scrollHeight,
        viewportH: window.innerHeight,
        // Horizontal overflow check — nothing should spill sideways.
        horizontalOverflow: html.scrollWidth > window.innerWidth + 1,
        scrollW: html.scrollWidth,
        innerW: window.innerWidth
      };
    });
    console.log('   ', JSON.stringify(d));

    check('page scrolls vertically', d.scrollable, `scrollH=${d.docScrollH} vh=${d.viewportH}`);
    check('page is not overflow:hidden', d.bodyOverflowY !== 'hidden' && d.htmlOverflowY !== 'hidden',
      `body=${d.bodyOverflowY} html=${d.htmlOverflowY}`);
    check('no horizontal overflow', !d.horizontalOverflow, `scrollW=${d.scrollW} innerW=${d.innerW}`);
    check('play button is visible without scrolling', d.playVisible, `top=${d.playTop}`);

    // The last stage must be reachable.
    const lastOk = await page.evaluate(() => {
      const b = document.getElementById('stage_btn_1-8');
      if (!b) return false;
      b.scrollIntoView({ block: 'center' });
      const r = b.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= window.innerHeight;
    });
    check('stage 1-8 can be scrolled into view', lastOk);

    // Clicking a stage selects it.
    await page.evaluate(() => {
      const b = document.getElementById('stage_btn_1-1');
      b.scrollIntoView({ block: 'center' });
      b.click();
    });
    await new Promise(r => setTimeout(r, 400));
    const selected = await page.evaluate(() =>
      !!document.querySelector('#stage_btn_1-1 .text-green-400'));
    check('clicking a stage selects it', selected);

    check('no runtime errors', errs.length === 0, errs.join('; '));

    await page.close();
  }

  await browser.close();
  console.log(`\n${failures === 0 ? 'ALL RESPONSIVE CHECKS PASSED' : `${failures} RESPONSIVE CHECK(S) FAILED`}\n`);
  process.exit(failures === 0 ? 0 : 1);
})();
