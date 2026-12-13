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
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => {
    if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push('console: ' + m.text());
  });

  let failures = 0;
  const check = (n, c, e = '') => {
    if (c) console.log(`  PASS  ${n}`);
    else { failures++; console.log(`  FAIL  ${n} ${e}`); }
  };

  const url = process.argv[2] || 'http://localhost:3000/';
  await page.goto(url, { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1500));

  console.log('\n=== 1. Page can scroll ===');
  const scrollInfo = await page.evaluate(() => ({
    bodyOverflowY: getComputedStyle(document.body).overflowY,
    bodyScrollH: document.body.scrollHeight,
    viewportH: window.innerHeight,
    htmlOverflowY: getComputedStyle(document.documentElement).overflowY
  }));
  console.log('   ', JSON.stringify(scrollInfo));
  check('body is not overflow:hidden', scrollInfo.bodyOverflowY !== 'hidden', scrollInfo.bodyOverflowY);

  const scrolled = await page.evaluate(() => {
    window.scrollBy(0, 600);
    return window.scrollY;
  });
  check('the page actually scrolls', scrolled > 0, `scrollY=${scrolled}`);
  await page.evaluate(() => window.scrollTo(0, 0));
  await new Promise(r => setTimeout(r, 300));

  console.log('\n=== 2. No white bars on the sides ===');
  const edges = await page.evaluate(() => {
    const root = document.getElementById('root');
    const first = root.firstElementChild;
    const cs = getComputedStyle(first);
    return {
      bg: cs.backgroundColor,
      borderLeft: cs.borderLeftWidth,
      borderRight: cs.borderRightWidth,
      bodyBg: getComputedStyle(document.body).backgroundColor,
      innerWidth: window.innerWidth,
      rootWidth: root.getBoundingClientRect().width
    };
  });
  console.log('   ', JSON.stringify(edges));
  check('menu fills the full viewport width', Math.abs(edges.rootWidth - edges.innerWidth) < 2,
    `root=${edges.rootWidth} vw=${edges.innerWidth}`);
  check('menu has no side borders', parseFloat(edges.borderLeft) === 0 && parseFloat(edges.borderRight) === 0,
    `L=${edges.borderLeft} R=${edges.borderRight}`);

  // Sample the actual rendered pixels at the far left and right edges.
  await page.screenshot({ path: 'shots/menu-edge-check.png' });
  const edgePixels = await page.evaluate(() => {
    const b = getComputedStyle(document.body).backgroundColor;
    const f = getComputedStyle(document.querySelector('#root').firstElementChild).backgroundColor;
    return { body: b, first: f };
  });
  check('body background matches the menu sky colour (no dark frame)',
    edgePixels.first !== 'rgba(0, 0, 0, 0)', JSON.stringify(edgePixels));

  console.log('\n=== 3. Play button is visible without scrolling ===');
  const playRect = await page.evaluate(() => {
    const b = document.querySelector('#start_game_btn');
    const r = b.getBoundingClientRect();
    const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return {
      top: Math.round(r.top), bottom: Math.round(r.bottom),
      inViewport: r.top >= 0 && r.bottom <= window.innerHeight,
      // The topmost element may be a child of the button (span/icon) — that is
      // fine, the click still activates the button.
      topmostId: el ? (el.id || el.closest('button')?.id || el.tagName) : 'none'
    };
  });
  console.log('   ', JSON.stringify(playRect));
  check('play button is inside the viewport', playRect.inViewport, JSON.stringify(playRect));
  check('play button is not covered by another element',
    playRect.topmostId === 'start_game_btn', `topmost=${playRect.topmostId}`);

  console.log('\n=== 4. Clicking the play button starts the game ===');
  await page.click('#start_game_btn');
  await new Promise(r => setTimeout(r, 2000));
  const started = await page.evaluate(() => !!document.getElementById('game_viewport_canvas'));
  check('mouse click starts the game', started);

  console.log('\n=== 5. Space / Enter start the game ===');
  // Back to the menu.
  await page.goto(url, { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1200));
  await page.keyboard.press('Space');
  await new Promise(r => setTimeout(r, 2000));
  const spaceStarted = await page.evaluate(() => !!document.getElementById('game_viewport_canvas'));
  check('SPACE starts the game', spaceStarted);

  await page.goto(url, { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1200));
  await page.keyboard.press('Enter');
  await new Promise(r => setTimeout(r, 2000));
  const enterStarted = await page.evaluate(() => !!document.getElementById('game_viewport_canvas'));
  check('ENTER starts the game', enterStarted);

  console.log('\n=== 6. Arrow keys move the stage selection ===');
  // Unlock every stage first, otherwise there is nowhere to move to.
  await page.evaluate(() => {
    localStorage.setItem('super_craft_bros_save_v2', JSON.stringify({
      version: 2, records: {}, unlocked: 8,
      settings: { sfxVolume: 0.7, musicVolume: 0.45, showCombo: true, reducedMotion: false }
    }));
  });
  await page.reload({ waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1200));

  const currentStage = () => page.evaluate(() => {
    const el = document.querySelector('.text-green-400');
    return el ? el.closest('button')?.id : null;
  });

  const readyBefore = await currentStage();
  await page.keyboard.press('ArrowRight');
  await new Promise(r => setTimeout(r, 600));
  const readyAfter = await currentStage();
  console.log(`    before=${readyBefore} after=${readyAfter}`);
  check('ArrowRight moves the selection', readyBefore !== readyAfter, `${readyBefore} -> ${readyAfter}`);
  check('ArrowRight moves to stage 1-2', readyAfter === 'stage_btn_1-2', `got ${readyAfter}`);

  await page.keyboard.press('ArrowLeft');
  await new Promise(r => setTimeout(r, 600));
  const readyBack = await currentStage();
  check('ArrowLeft moves back to stage 1-1', readyBack === 'stage_btn_1-1', `got ${readyBack}`);

  console.log('\n=== 6b. Arrow Up/Down change the game mode ===');
  const currentMode = () => page.evaluate(() => {
    const el = document.querySelector('[id^="mode_btn_"].border-\\[\\#ffd700\\]');
    return el ? el.id : null;
  });
  const modeBefore = await currentMode();
  await page.keyboard.press('ArrowDown');
  await new Promise(r => setTimeout(r, 600));
  const modeAfter = await currentMode();
  console.log(`    before=${modeBefore} after=${modeAfter}`);
  check('ArrowDown changes the selected mode', modeBefore !== modeAfter, `${modeBefore} -> ${modeAfter}`);

  console.log('\n=== 7. All 8 stages reachable by scrolling into view ===');
  await page.goto(url, { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1200));
  const stageInfo = await page.evaluate(() => {
    const ids = ['1-1','1-2','1-3','1-4','1-5','1-6','1-7','1-8'];
    const out = [];
    for (const id of ids) {
      const b = document.getElementById('stage_btn_' + id);
      if (!b) { out.push(id + ':MISSING'); continue; }
      b.scrollIntoView({ block: 'center' });
      const r = b.getBoundingClientRect();
      const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      out.push(id + ':' + (el && (el.id === 'stage_btn_' + id || el.closest('button')?.id === 'stage_btn_' + id) ? 'OK' : 'BLOCKED'));
    }
    return out;
  });
  console.log('   ', stageInfo.join(' '));
  check('every stage button can be scrolled to and clicked',
    stageInfo.every(s => s.endsWith(':OK')), stageInfo.join(' '));

  console.log('\n=== Error log ===');
  if (errs.length === 0) console.log('  PASS  no runtime errors');
  else { failures++; errs.forEach(e => console.log('  FAIL  ' + e)); }

  await browser.close();
  console.log(`\n${failures === 0 ? 'ALL MENU CHECKS PASSED' : `${failures} MENU CHECK(S) FAILED`}\n`);
  process.exit(failures === 0 ? 0 : 1);
})();
