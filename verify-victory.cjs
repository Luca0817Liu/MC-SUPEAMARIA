const puppeteer = require('puppeteer-core');
const launcher = puppeteer.default || puppeteer;

(async () => {
  const browser = await launcher.launch({
    headless: 'new',
    executablePath: process.env.CHROME_PATH,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1100, height: 950 });

  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => {
    if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push('console: ' + m.text());
  });

  let failures = 0;
  const check = (n, c, e = '') => {
    if (c) console.log(`  PASS  ${n}`);
    else { failures++; console.log(`  FAIL  ${n} ${e}`); }
  };

  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle2' });
  await page.evaluate(() => {
    localStorage.setItem('super_craft_bros_save_v2', JSON.stringify({
      version: 2, records: {}, unlocked: 1,
      settings: { sfxVolume: 0.7, musicVolume: 0.45, showCombo: true, reducedMotion: false }
    }));
  });
  await page.reload({ waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1000));

  console.log('\n=== Victory + rating flow (stage 1-1) ===');
  await page.click('#start_game_btn');
  await new Promise(r => setTimeout(r, 2000));

  // Grab a bit of score and a combo, then jump to the flagpole.
  await page.keyboard.down('ArrowRight');
  await new Promise(r => setTimeout(r, 2000));
  await page.keyboard.up('ArrowRight');

  // Teleport onto the flagpole (col 165) to trigger the win sequence.
  await page.evaluate(() => window.__dshDebug.teleport(165 * 32));
  await new Promise(r => setTimeout(r, 4500));

  const victoryShown = await page.evaluate(() =>
    !!Array.from(document.querySelectorAll('span')).find(s => s.textContent === 'STAGE CLEARED!')
  );
  check('reaching the flag triggers the victory screen', victoryShown);

  const rankShown = await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll('span')).find(s =>
      ['S', 'A', 'B', 'C'].includes(s.textContent.trim()) &&
      s.className.includes('font-retro') &&
      s.className.includes('text-4xl')
    );
    return el ? el.textContent.trim() : null;
  });
  check('a rank badge (S/A/B/C) is displayed', !!rankShown, `rank=${rankShown}`);

  // The settlement screen now shows only the final total score (no step-by-step
  // rating breakdown with +points rows and a "TOTAL / 100" sum).
  const breakdownHidden = await page.evaluate(() =>
    !Array.from(document.querySelectorAll('span')).some(s => /评级明细|SCORE BREAKDOWN/.test(s.textContent || ''))
  );
  check('the score breakdown panel is hidden (final score only)', breakdownHidden);

  // The save file must record the clear and unlock stage 1-2.
  const save = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('super_craft_bros_save_v2') || '{}')
  );
  check('the stage is recorded as cleared', save.records && save.records['1-1'] && save.records['1-1'].cleared === true);
  check('the best score is stored', save.records && save.records['1-1'] && save.records['1-1'].bestScore > 0,
    `score=${save.records?.['1-1']?.bestScore}`);
  check('a best rank is stored', save.records && save.records['1-1'] && ['S','A','B','C'].includes(save.records['1-1'].bestRank),
    `rank=${save.records?.['1-1']?.bestRank}`);
  check('stage 1-2 is now unlocked', save.unlocked >= 2, `unlocked=${save.unlocked}`);

  console.log('\n=== Unlock reflected in the menu ===');
  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1200));
  // Clearing 1-1 unlocks 1-2, so 1-1 and 1-2 are open and 6 remain locked.
  const openCount = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[id^="stage_btn_"]')).filter(b => !b.disabled).length
  );
  check('2 stages are open after clearing 1-1', openCount === 2, `open=${openCount}`);

  const bestShown = await page.evaluate(() =>
    Array.from(document.querySelectorAll('span')).some(s => /BEST:/.test(s.textContent || ''))
  );
  check('the menu shows the best-score label', bestShown);

  console.log('\n=== Error log ===');
  if (errors.length === 0) console.log('  PASS  no runtime errors');
  else { failures++; errors.forEach(e => console.log('  FAIL  ' + e)); }

  await browser.close();
  console.log(`\n${failures === 0 ? 'ALL VICTORY CHECKS PASSED' : `${failures} VICTORY CHECK(S) FAILED`}\n`);
  process.exit(failures === 0 ? 0 : 1);
})();
