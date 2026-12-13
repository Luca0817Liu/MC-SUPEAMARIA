const puppeteer = require('puppeteer-core');
const launcher = puppeteer.default || puppeteer;

(async () => {
  const browser = await launcher.launch({
    headless: 'new', executablePath: process.env.CHROME_PATH,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });

  const errs = [];
  page.on('pageerror', e => errs.push(e.message));

  let failures = 0;
  const check = (n, c, e = '') => {
    if (c) console.log(`  PASS  ${n}`);
    else { failures++; console.log(`  FAIL  ${n} ${e}`); }
  };

  const url = process.argv[2] || 'http://localhost:3000/';

  console.log('\n=== Menu: page may scroll (content is taller than viewport) ===');
  await page.goto(url, { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1200));
  const menuD = await page.evaluate(() => ({
    docScrollH: document.documentElement.scrollHeight,
    viewportH: window.innerHeight
  }));
  console.log('   ', JSON.stringify(menuD));
  check('menu content exceeds the viewport (so scrolling is meaningful)',
    menuD.docScrollH > menuD.viewportH, `${menuD.docScrollH} > ${menuD.viewportH}`);

  console.log('\n=== Gameplay: page must NOT scroll ===');
  await page.click('#start_game_btn');
  await new Promise(r => setTimeout(r, 2000));

  const gameD = await page.evaluate(() => {
    const html = document.documentElement;
    const canvas = document.getElementById('game_viewport_canvas');
    const cr = canvas ? canvas.getBoundingClientRect() : null;
    return {
      docScrollH: html.scrollHeight,
      viewportH: window.innerHeight,
      scrollY: window.scrollY,
      canvasTop: cr ? Math.round(cr.top) : null,
      canvasBottom: cr ? Math.round(cr.bottom) : null,
      canvasW: cr ? Math.round(cr.width) : null
    };
  });
  console.log('   ', JSON.stringify(gameD));
  check('gameplay view fits the viewport (no page scroll)',
    gameD.docScrollH <= gameD.viewportH + 2, `scrollH=${gameD.docScrollH} vh=${gameD.viewportH}`);
  check('canvas is fully visible',
    gameD.canvasTop >= 0 && gameD.canvasBottom <= gameD.viewportH + 2,
    `top=${gameD.canvasTop} bottom=${gameD.canvasBottom}`);

  // Scrolling the wheel must not move the page during gameplay.
  await page.mouse.move(640, 450);
  await page.mouse.wheel({ deltaY: 400 });
  await new Promise(r => setTimeout(r, 500));
  const afterWheel = await page.evaluate(() => window.scrollY);
  check('scrolling during gameplay does not move the page', afterWheel === 0, `scrollY=${afterWheel}`);

  console.log('\n=== Pause / game-over overlays still work ===');
  await page.keyboard.press('KeyP');
  await new Promise(r => setTimeout(r, 700));
  const paused = await page.evaluate(() =>
    Array.from(document.querySelectorAll('span')).some(s => s.textContent === 'GAME PAUSED'));
  check('pause menu opens', paused);

  check('no runtime errors', errs.length === 0, errs.join('; '));

  await browser.close();
  console.log(`\n${failures === 0 ? 'ALL VIEWPORT CHECKS PASSED' : `${failures} VIEWPORT CHECK(S) FAILED`}\n`);
  process.exit(failures === 0 ? 0 : 1);
})();
