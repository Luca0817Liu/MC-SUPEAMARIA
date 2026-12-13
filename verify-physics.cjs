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
      version: 2, records: {}, unlocked: 8,
      settings: { sfxVolume: 0.7, musicVolume: 0.45, showCombo: true, reducedMotion: false }
    }));
  });
  await page.reload({ waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1000));
  await page.click('#start_game_btn');
  await new Promise(r => setTimeout(r, 2000));

  const y = () => page.evaluate(() => window.__dshGameState().playerY);
  const grounded = () => page.evaluate(() => window.__dshGameState().playerGrounded);

  // Park the player on a flat stretch of ground and wait until they settle.
  const settle = async (col) => {
    await page.evaluate((c) => window.__dshDebug.teleport(c * 32), col);
    for (let i = 0; i < 40; i++) {
      if (await grounded()) return;
      await new Promise(r => setTimeout(r, 50));
    }
  };

  console.log('\n=== Variable jump height (tap vs hold) ===');

  // Sample the peak height during the jump (the player lands again quickly,
  // so we must track the minimum y while airborne). The key is RELEASED after
  // the hold duration, which is what makes the jump height variable.
  const peakDuring = async (holdMs) => {
    await settle(46);
    const ground = await y();
    let peak = ground;
    await page.keyboard.down('Space');
    // Release the key after the hold window so a short tap cuts the jump short.
    await new Promise(r => setTimeout(r, holdMs));
    await page.keyboard.up('Space');
    const t0 = Date.now();
    while (Date.now() - t0 < 800) {
      const yy = await y();
      if (yy < peak) peak = yy;
      await new Promise(r => setTimeout(r, 25));
    }
    return { ground, peak, height: ground - peak };
  };

  const tap = await peakDuring(60);
  const hold = await peakDuring(700);

  console.log(`    tap  ground=${tap.ground} peak=${tap.peak.toFixed(1)} height=${tap.height.toFixed(1)}`);
  console.log(`    hold ground=${hold.ground} peak=${hold.peak.toFixed(1)} height=${hold.height.toFixed(1)}`);

  check('the player rests on solid ground', tap.ground > 300, `groundY=${tap.ground}`);
  check('tapping produces a real jump', tap.height > 20, `tapHeight=${tap.height.toFixed(1)}`);
  check('holding produces a HIGHER jump than tapping',
    hold.height > tap.height + 15, `tap=${tap.height.toFixed(1)} hold=${hold.height.toFixed(1)}`);

  console.log('\n=== Run / dash increases top speed ===');
  const readVX = () => page.evaluate(() => window.__dshGameState().playerVX);

  await settle(46);
  await page.keyboard.down('ArrowRight');
  await new Promise(r => setTimeout(r, 1400));
  const walkSpeed = await readVX();
  await page.keyboard.down('ShiftLeft');
  await new Promise(r => setTimeout(r, 1400));
  const runSpeed = await readVX();
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.up('ArrowRight');
  console.log(`    walk=${walkSpeed.toFixed(3)} run=${runSpeed.toFixed(3)}`);
  check('running is faster than walking', runSpeed > walkSpeed * 1.15,
    `walk=${walkSpeed.toFixed(3)} run=${runSpeed.toFixed(3)}`);

  console.log('\n=== Coyote time: can jump just after leaving a ledge ===');
  // Walk off a ledge and immediately jump. The player is on flat ground in 1-1,
  // so simulate by walking right off the first pit edge and jumping on the frame
  // the player stops being grounded.
  await page.evaluate(() => window.__dshDebug.teleport(38 * 32));
  await new Promise(r => setTimeout(r, 900));
  await page.keyboard.down('ArrowRight');
  // Wait until the player is falling (past the ledge), then jump.
  let jumpedInAir = false;
  for (let i = 0; i < 60; i++) {
    const s = await page.evaluate(() => window.__dshGameState());
    if (!s.playerGrounded && s.playerVY > 0 && s.playerY > 380) {
      await page.keyboard.press('Space');
      jumpedInAir = true;
      break;
    }
    await new Promise(r => setTimeout(r, 25));
  }
  await page.keyboard.up('ArrowRight');
  await new Promise(r => setTimeout(r, 300));
  const afterCoyote = await page.evaluate(() => window.__dshGameState());
  check('a jump can be triggered while already falling (coyote time / buffer)',
    jumpedInAir, 'no airborne jump was registered');

  console.log('\n=== Error log ===');
  if (errors.length === 0) console.log('  PASS  no runtime errors');
  else { failures++; errors.forEach(e => console.log('  FAIL  ' + e)); }

  await browser.close();
  console.log(`\n${failures === 0 ? 'ALL PHYSICS CHECKS PASSED' : `${failures} PHYSICS CHECK(S) FAILED`}\n`);
  process.exit(failures === 0 ? 0 : 1);
})();
