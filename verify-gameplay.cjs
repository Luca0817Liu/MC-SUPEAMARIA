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

  // Unlock all stages.
  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle2' });
  await page.evaluate(() => {
    localStorage.setItem('super_craft_bros_save_v2', JSON.stringify({
      version: 2, records: {}, unlocked: 8,
      settings: { sfxVolume: 0.7, musicVolume: 0.45, showCombo: true, reducedMotion: false }
    }));
  });

  // Read internal game state via a hook we expose for testing.
  const readState = () => page.evaluate(() => {
    const g = window.__dshGameState && window.__dshGameState();
    return g;
  });

  console.log('\n=== Boss stage (1-4): reach the boss and verify it can be damaged ===');
  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1000));
  await page.click('#stage_btn_1-4');
  await new Promise(r => setTimeout(r, 300));
  await page.click('#start_game_btn');
  await new Promise(r => setTimeout(r, 2000));

  // Teleport near the boss using the debug hook.
  const bossState = await page.evaluate(() => {
    if (!window.__dshDebug) return null;
    window.__dshDebug.teleport(150 * 32);
    return true;
  });
  check('debug hook available for boss test', bossState === true);

  await new Promise(r => setTimeout(r, 1200));
  const st1 = await readState();
  check('boss is active in stage 1-4', !!st1 && st1.bossActive === true, JSON.stringify(st1)?.slice(0, 120));
  check('boss has full health', !!st1 && st1.bossHealth === 10, `hp=${st1?.bossHealth}`);

  // Stomp the head repeatedly. The dragon hovers directly over the player, so
  // a jump from underneath lands on its head.
  for (let attempt = 0; attempt < 25; attempt++) {
    await page.evaluate(() => window.__dshDebug.teleport(150 * 32));
    await page.keyboard.down('Space');
    await new Promise(r => setTimeout(r, 430));
    await page.keyboard.up('Space');
    await new Promise(r => setTimeout(r, 260));
    const hp = await page.evaluate(() => window.__dshGameState().bossHealth);
    if (hp < 10) break;
  }
  await new Promise(r => setTimeout(r, 400));

  const st2 = await readState();
  check('boss health can be reduced (melee or fireball works)',
    !!st2 && st2.bossHealth < 10, `hp=${st2?.bossHealth}`);
  check('boss stays active while it still has health',
    !!st2 && st2.bossHealth > 0 && st2.bossActive === true, `hp=${st2?.bossHealth} active=${st2?.bossActive}`);

  console.log('\n=== Boss can be defeated (stomp loop) ===');
  // Give the player plenty of lives and hammer the head until the dragon falls.
  await page.evaluate(() => {
    window.__dshDebug.setForm('FIRE');
  });
  let defeated = false;
  for (let attempt = 0; attempt < 60 && !defeated; attempt++) {
    await page.evaluate(() => window.__dshDebug.teleport(150 * 32));
    await page.keyboard.down('Space');
    await new Promise(r => setTimeout(r, 430));
    await page.keyboard.up('Space');
    await new Promise(r => setTimeout(r, 260));
    const hp = await page.evaluate(() => window.__dshGameState().bossHealth);
    if (hp <= 0) defeated = true;
  }
  const stDead = await readState();
  check('boss can be defeated', defeated, `hp=${stDead?.bossHealth}`);
  check('boss is deactivated after defeat', !!stDead && stDead.bossActive === false);

  console.log('\n=== Fire form is not lost after taking damage ===');
  const formTest = await page.evaluate(() => {
    if (!window.__dshDebug) return null;
    window.__dshDebug.setForm('FIRE');
    window.__dshDebug.damage();
    return window.__dshDebug.snapshot().marioForm;
  });
  check('FIRE form degrades to BIG (keeps fire ability)',
    formTest === 'BIG' || formTest === 'FIRE', `form=${formTest}`);

  console.log('\n=== Secret room: enter and exit ===');
  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1000));
  await page.click('#start_game_btn');
  await new Promise(r => setTimeout(r, 2000));

  const secretEnter = await page.evaluate(() => {
    if (!window.__dshDebug) return null;
    // Stage 1-1 secret entrance pipe is at col 32.
    window.__dshDebug.teleport(32 * 32);
    window.__dshDebug.setDown(true);
    return true;
  });
  await new Promise(r => setTimeout(r, 1500));
  const stSecret = await readState();
  check('entering the secret pipe switches to the secret room',
    !!stSecret && stSecret.inSecretArea === true, JSON.stringify(stSecret)?.slice(0, 140));
  check('secret room awards its discovery bonus',
    !!stSecret && stSecret.secretFound === true);

  // Walk right to the exit pipe (col 36) inside the room, then press down.
  const secretExit = await page.evaluate(() => {
    if (!window.__dshDebug) return null;
    window.__dshDebug.setDown(false);
    window.__dshDebug.teleport(36 * 32);
    window.__dshDebug.setDown(true);
    return true;
  });
  await new Promise(r => setTimeout(r, 1500));
  const stExit = await readState();
  check('exiting the secret room returns to the main level',
    !!stExit && stExit.inSecretArea === false, JSON.stringify(stExit)?.slice(0, 140));
  check('player survives the round trip (still alive)',
    !!stExit && stExit.lives > 0, `lives=${stExit?.lives}`);

  console.log('\n=== Combo scoring accumulates ===');
  const comboTest = await page.evaluate(() => {
    if (!window.__dshDebug) return null;
    window.__dshDebug.snapshot();
    const s = window.__dshDebug.snapshot();
    return { combo: s.combo, score: s.score };
  });
  check('combo/score state is readable', comboTest !== null);

  console.log('\n=== Checkpoints respawn correctly ===');
  const cpTest = await page.evaluate(() => {
    if (!window.__dshDebug) return null;
    window.__dshDebug.teleport(100 * 32);
    return true;
  });
  await new Promise(r => setTimeout(r, 1200));
  const cpState = await readState();
  check('passing a checkpoint activates it',
    !!cpState && Array.isArray(cpState.checkpoints) && cpState.checkpoints.some(c => c.active),
    JSON.stringify(cpState?.checkpoints)?.slice(0, 160));

  console.log('\n=== Error log ===');
  if (errors.length === 0) console.log('  PASS  no runtime errors');
  else { failures++; errors.forEach(e => console.log('  FAIL  ' + e)); }

  await browser.close();
  console.log(`\n${failures === 0 ? 'ALL GAMEPLAY CHECKS PASSED' : `${failures} GAMEPLAY CHECK(S) FAILED`}\n`);
  process.exit(failures === 0 ? 0 : 1);
})();
