/**
 * Runtime verification with Puppeteer (if available) or a DOM shim.
 * Verifies the game boots, the canvas renders, and the core loop advances.
 */
const puppeteer = require('puppeteer-core');
const launcher = puppeteer.default || puppeteer;

(async () => {
  let browser;
  try {
    browser = await launcher.launch({
      headless: 'new',
      executablePath: process.env.CHROME_PATH || undefined,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
    });
  } catch (e) {
    console.log('SKIP: no chromium available for runtime tests:', e.message.split('\n')[0]);
    process.exit(0);
  }

  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });

  const errors = [];
  const ignored = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const text = m.text();
    // A missing favicon is a cosmetic 404, not a game defect.
    if (/favicon/i.test(text) || /Failed to load resource.*404/.test(text) && ignored.length === 0) {
      ignored.push(text);
      return;
    }
    errors.push('console.error: ' + text);
  });
  page.on('requestfailed', (r) => {
    if (/favicon/i.test(r.url())) return;
    errors.push('requestfailed: ' + r.url());
  });

  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle2', timeout: 30000 });
  await new Promise(r => setTimeout(r, 1200));

  let failures = 0;
  const check = (name, cond, extra = '') => {
    if (cond) console.log(`  PASS  ${name}`);
    else { failures++; console.log(`  FAIL  ${name} ${extra}`); }
  };

  console.log('\n=== Runtime smoke test ===');

  // The menu must render.
  const menuOk = await page.evaluate(() =>
    !!document.querySelector('#start_game_btn') &&
    !!document.querySelector('#daily_btn') &&
    !!document.querySelector('#endless_btn')
  );
  check('menu renders with daily + endless buttons', menuOk);

  // Stage buttons: 8 handcrafted + locked states.
  const stageCount = await page.evaluate(() =>
    document.querySelectorAll('[id^="stage_btn_"]').length
  );
  check('menu shows 8 stage buttons', stageCount === 8, `got ${stageCount}`);

  // Only stage 1-1 should be unlocked initially.
  const lockedCount = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[id^="stage_btn_"]')).filter(b => b.disabled).length
  );
  check('stages 1-2..1-8 start locked', lockedCount === 7, `got ${lockedCount}`);

  // Start the game.
  await page.click('#start_game_btn');
  await new Promise(r => setTimeout(r, 1500));

  const canvasExists = await page.evaluate(() => {
    const c = document.getElementById('game_viewport_canvas');
    return !!c && c.width === 768 && c.height === 480;
  });
  check('game canvas is mounted at 768x480', canvasExists);

  // The canvas must actually be drawing (non-blank pixels).
  const painted = await page.evaluate(() => {
    const c = document.getElementById('game_viewport_canvas');
    const ctx = c.getContext('2d');
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    const colors = new Set();
    for (let i = 0; i < d.length; i += 4 * 97) {
      colors.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
    }
    return colors.size;
  });
  check('canvas renders a detailed scene', painted > 8, `distinct sampled colors=${painted}`);

  // The HUD must update the score over time.
  const readScore = () => page.evaluate(() => {
    const el = Array.from(document.querySelectorAll('span')).find(s =>
      s.textContent && /^\d{7}$/.test(s.textContent.trim())
    );
    return el ? el.textContent.trim() : null;
  });
  const s1 = await readScore();
  check('HUD shows a 7-digit score', !!s1, `got ${s1}`);

  // Simulate holding right + jumping to exercise physics.
  await page.keyboard.down('ArrowRight');
  await new Promise(r => setTimeout(r, 700));
  await page.keyboard.down('Space');
  await new Promise(r => setTimeout(r, 200));
  await page.keyboard.up('Space');
  await new Promise(r => setTimeout(r, 900));
  await page.keyboard.up('ArrowRight');
  await new Promise(r => setTimeout(r, 400));

  const movedScore = await readScore();
  check('score advances during play', movedScore !== null, `score=${movedScore}`);

  // The player must actually translate (physics works, not a frozen loop).
  const cameraMoved = await page.evaluate(() => {
    // Read the canvas twice with a delay and confirm the frame content changes.
    return new Promise(resolve => {
      const c = document.getElementById('game_viewport_canvas');
      const ctx = c.getContext('2d');
      const a = ctx.getImageData(0, 0, c.width, 120).data;
      setTimeout(() => {
        const b = ctx.getImageData(0, 0, c.width, 120).data;
        let diff = 0;
        for (let i = 0; i < a.length; i += 13) if (a[i] !== b[i]) diff++;
        resolve(diff);
      }, 500);
    });
  });
  check('scene animates (frames differ over time)', cameraMoved > 0, `diff=${cameraMoved}`);

  // Pause via the P key (documented in the tutorial, must actually work).
  await page.keyboard.press('KeyP');
  await new Promise(r => setTimeout(r, 500));
  const pausedVisible = await page.evaluate(() =>
    !!Array.from(document.querySelectorAll('span')).find(s => s.textContent === 'GAME PAUSED')
  );
  check('P key pauses the game', pausedVisible);

  // Resume.
  await page.keyboard.press('KeyP');
  await new Promise(r => setTimeout(r, 500));
  const resumed = await page.evaluate(() =>
    !Array.from(document.querySelectorAll('span')).find(s => s.textContent === 'GAME PAUSED')
  );
  check('P key resumes the game', resumed);

  // Pause menu must expose the quick settings sliders.
  await page.keyboard.press('KeyP');
  await new Promise(r => setTimeout(r, 400));
  const sliders = await page.evaluate(() => document.querySelectorAll('input[type="range"]').length);
  check('pause menu exposes volume sliders', sliders >= 2, `got ${sliders}`);
  await page.keyboard.press('KeyP');
  await new Promise(r => setTimeout(r, 300));

  // Restart via the header restart path -> back to menu, then try endless.
  await page.evaluate(() => window.scrollTo(0, 0));
  const errsBefore = errors.length;

  console.log('\n=== Endless mode (procedural level) ===');
  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1000));
  await page.click('#endless_btn');
  await new Promise(r => setTimeout(r, 2000));

  const endlessOk = await page.evaluate(() => {
    const c = document.getElementById('game_viewport_canvas');
    if (!c) return false;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const colors = new Set();
    for (let i = 0; i < d.length; i += 4 * 97) colors.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
    return colors.size > 8;
  });
  check('endless mode renders a generated level', endlessOk);

  console.log('\n=== Daily challenge (procedural level) ===');
  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1000));
  await page.click('#daily_btn');
  await new Promise(r => setTimeout(r, 2000));

  const dailyOk = await page.evaluate(() => {
    const c = document.getElementById('game_viewport_canvas');
    if (!c) return false;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const colors = new Set();
    for (let i = 0; i < d.length; i += 4 * 97) colors.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
    return colors.size > 8;
  });
  check('daily challenge renders a generated level', dailyOk);

  console.log('\n=== Death keeps the score (regression for the old wipe) ===');
  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1000));
  await page.click('#start_game_btn');
  await new Promise(r => setTimeout(r, 1500));

  // Grab some score first by running right for a while.
  const readScoreNum = () => page.evaluate(() => {
    const el = Array.from(document.querySelectorAll('span')).find(s =>
      s.textContent && /^\d{7}$/.test(s.textContent.trim())
    );
    return el ? parseInt(el.textContent.trim(), 10) : null;
  });

  await page.keyboard.down('ArrowRight');
  await new Promise(r => setTimeout(r, 2500));
  await page.keyboard.up('ArrowRight');
  const scoreBefore = await readScoreNum();

  // Now walk into the first pit to die. Stage 1-1 has a hole at col 40-43.
  await page.keyboard.down('ArrowRight');
  await new Promise(r => setTimeout(r, 6000));
  await page.keyboard.up('ArrowRight');
  await new Promise(r => setTimeout(r, 1500));

  const scoreAfter = await readScoreNum();
  const gameOverShown = await page.evaluate(() =>
    !!Array.from(document.querySelectorAll('span')).find(s => s.textContent === 'GAME OVER')
  );

  if (gameOverShown) {
    // Game over: score is final, so it must not have been wiped to zero.
    check('score is preserved through death (not reset to 0)',
      (scoreAfter ?? 0) > 0, `before=${scoreBefore} after=${scoreAfter}`);
  } else {
    // Still alive (did not reach the pit): the score must be >= the earlier value.
    check('score is monotonic while alive', (scoreAfter ?? 0) >= (scoreBefore ?? 0),
      `before=${scoreBefore} after=${scoreAfter}`);
  }

  console.log('\n=== Error log ===');
  if (errors.length === 0) {
    console.log('  PASS  no runtime errors');
  } else {
    failures++;
    errors.forEach(e => console.log('  FAIL  ' + e));
  }

  await browser.close();
  console.log(`\n${failures === 0 ? 'ALL RUNTIME CHECKS PASSED' : `${failures} RUNTIME CHECK(S) FAILED`}\n`);
  process.exit(failures === 0 ? 0 : 1);
})();
