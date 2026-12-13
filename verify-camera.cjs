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

  const unlock = async () => {
    await page.goto(url, { waitUntil: 'networkidle2' });
    await page.evaluate(() => {
      localStorage.setItem('super_craft_bros_save_v2', JSON.stringify({
        version: 2, records: {}, unlocked: 8,
        settings: { sfxVolume: 0.7, musicVolume: 0.45, showCombo: true, reducedMotion: false }
      }));
    });
    await page.reload({ waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 1200));
  };

  const startStage = async (stage) => {
    await page.click(`#stage_btn_${stage}`);
    await new Promise(r => setTimeout(r, 300));
    await page.click('#start_game_btn');
    await new Promise(r => setTimeout(r, 2500));
  };

  /** Sample the camera every animation frame for `ms` milliseconds. */
  const traceCamera = (ms) => page.evaluate((duration) => new Promise(resolve => {
    const samples = [];
    const t0 = performance.now();
    const step = () => {
      const s = window.__dshGameState();
      samples.push({ cam: s.cameraX, px: s.playerX, la: s.lookAhead });
      if (performance.now() - t0 < duration) requestAnimationFrame(step);
      else resolve(samples);
    };
    requestAnimationFrame(step);
  }), ms);

  const analyse = (samples) => {
    const deltas = [];
    for (let i = 1; i < samples.length; i++) {
      deltas.push(Math.abs(samples[i].cam - samples[i - 1].cam));
    }
    const sorted = [...deltas].sort((a, b) => a - b);
    const max = sorted[sorted.length - 1] ?? 0;
    const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
    const mean = deltas.reduce((a, b) => a + b, 0) / (deltas.length || 1);
    // A "spike" is a single-frame discontinuity: a frame that moves far more
    // than its neighbours. A smooth whip-pan (many medium steps) is fine.
    const spikes = deltas.filter((d, i) =>
      i > 0 && i < deltas.length - 1 &&
      d > median * 3 + 8 &&
      d > (deltas[i - 1] + deltas[i + 1]) / 2 + 20
    ).length;
    return { max, median, mean, spikes, frames: deltas.length };
  };

  console.log('\n=== 1. Score visibility ===');
  await unlock();

  const readHudScore = () => page.evaluate(() => {
    const label = Array.from(document.querySelectorAll('span')).find(s =>
      s.textContent.trim() === 'MARIO SCORE');
    if (!label) return null;
    const val = label.parentElement?.querySelector('span:last-child');
    return val ? val.textContent.trim() : null;
  });

  // --- Stage 1-1: live score visible and updating ---
  await startStage('1-1');
  const s1Before = await readHudScore();
  // Run into the lucky blocks near the start of stage 1-1 (cols 16-24) to earn
  // some points, so we can confirm the live score actually updates.
  // Start clear of the brick platform so the player is on the ground, then
  // walk right and jump to bump the blocks from below.
  await page.evaluate(() => window.__dshDebug.teleport(11 * 32));
  await new Promise(r => setTimeout(r, 1000));
  await page.keyboard.down('ArrowRight');
  await new Promise(r => setTimeout(r, 900));
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('Space');
  await new Promise(r => setTimeout(r, 1400));

  const s1After = await readHudScore();
  console.log(`    1-1 score: ${s1Before} -> ${s1After}`);
  check('stage 1-1 shows a live numeric score',
    /^\d{7}$/.test(s1Before || '') && /^\d{7}$/.test(s1After || ''), `${s1Before} -> ${s1After}`);
  check('stage 1-1 score updates while playing',
    s1After !== s1Before && parseInt(s1After, 10) > 0, `${s1Before} -> ${s1After}`);

  // --- Stage 1-2: live score hidden ---
  await unlock();
  await startStage('1-2');
  const s2Before = await readHudScore();
  await page.keyboard.down('ArrowRight');
  await new Promise(r => setTimeout(r, 3000));
  await page.keyboard.up('ArrowRight');
  await new Promise(r => setTimeout(r, 400));
  const s2After = await readHudScore();
  console.log(`    1-2 score display: "${s2Before}" -> "${s2After}"`);
  check('stage 1-2 hides the running score',
    !!s2Before && !/^\d+$/.test(s2Before) && !!s2After && !/^\d+$/.test(s2After),
    `${s2Before} -> ${s2After}`);

  console.log('\n=== 2. Final result shows the score ===');
  await page.evaluate(() => window.__dshDebug.teleport(165 * 32));
  await new Promise(r => setTimeout(r, 4500));
  const victory = await page.evaluate(() => {
    const cleared = Array.from(document.querySelectorAll('span')).some(s => s.textContent === 'STAGE CLEARED!');
    const lbl = Array.from(document.querySelectorAll('span')).find(s => /FINAL SCORE|TOTAL SCORE/.test(s.textContent || ''));
    const val = lbl?.parentElement?.querySelector('span:last-child')?.textContent?.trim();
    return { cleared, val };
  });
  console.log('   ', JSON.stringify(victory));
  check('the clear screen appears', victory.cleared);
  check('the final score is shown on the result screen',
    !!victory.val && /^\d{6}$/.test(victory.val), `got ${victory.val}`);

  console.log('\n=== 3. Camera smoothness while running right ===');
  await unlock();
  await startStage('1-1');
  await page.evaluate(() => window.__dshDebug.teleport(50 * 32));
  await new Promise(r => setTimeout(r, 800));
  await page.keyboard.down('ArrowRight');
  const runSamples = await traceCamera(1600);
  await page.keyboard.up('ArrowRight');
  const runStats = analyse(runSamples);
  console.log('   ', JSON.stringify(runStats));
  check('camera moves smoothly while running (no spikes)',
    runStats.spikes === 0, `spikes=${runStats.spikes} max=${runStats.max.toFixed(2)}`);
  check('camera actually follows the player',
    Math.abs(runSamples[runSamples.length - 1].cam - runSamples[0].cam) > 50,
    `moved ${(runSamples[runSamples.length - 1].cam - runSamples[0].cam).toFixed(1)}px`);

  console.log('\n=== 4. Camera smoothness when turning around ===');
  await unlock();
  await startStage('1-1');
  await page.evaluate(() => window.__dshDebug.teleport(50 * 32));
  await new Promise(r => setTimeout(r, 800));

  // Run right, then immediately reverse. The look-ahead flips 104px in one frame
  // in the old implementation, which produced a visible snap.
  await page.keyboard.down('ArrowRight');
  await new Promise(r => setTimeout(r, 1200));
  const turnSamples = await page.evaluate(() => new Promise(resolve => {
    const samples = [];
    let frames = 0;
    const step = () => {
      const s = window.__dshGameState();
      samples.push({ cam: s.cameraX, la: s.lookAhead });
      if (++frames < 90) requestAnimationFrame(step);
      else resolve(samples);
    };
    requestAnimationFrame(step);
  }));
  // Reverse direction mid-trace.
  await page.keyboard.up('ArrowRight');
  await page.keyboard.down('ArrowLeft');
  const afterTurn = await traceCamera(1200);
  await page.keyboard.up('ArrowLeft');

  const all = turnSamples.concat(afterTurn);
  const turnStats = analyse(all);
  console.log('   ', JSON.stringify(turnStats));

  // The look-ahead must ease rather than jump.
  const laDeltas = [];
  for (let i = 1; i < all.length; i++) laDeltas.push(Math.abs(all[i].la - all[i - 1].la));
  const laMax = Math.max(...laDeltas);
  console.log(`    max look-ahead change per frame: ${laMax.toFixed(2)}px`);
  check('look-ahead eases instead of snapping (no 100px+ jump)',
    laMax < 20, `max look-ahead delta=${laMax.toFixed(2)}px`);
  check('camera has no spikes while turning around',
    turnStats.spikes === 0, `spikes=${turnStats.spikes} max=${turnStats.max.toFixed(2)}`);

  console.log('\n=== Error log ===');
  if (errs.length === 0) console.log('  PASS  no runtime errors');
  else { failures++; errs.forEach(e => console.log('  FAIL  ' + e)); }

  await browser.close();
  console.log(`\n${failures === 0 ? 'ALL SCORE/CAMERA CHECKS PASSED' : `${failures} CHECK(S) FAILED`}\n`);
  process.exit(failures === 0 ? 0 : 1);
})();
