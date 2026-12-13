const puppeteer = require('puppeteer-core');
const launcher = puppeteer.default || puppeteer;
const fs = require('fs');

(async () => {
  const browser = await launcher.launch({
    headless: 'new',
    executablePath: process.env.CHROME_PATH,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1100, height: 950, deviceScaleFactor: 1 });

  fs.mkdirSync('shots', { recursive: true });

  const shot = async (name) => {
    await page.screenshot({ path: `shots/${name}.png` });
    console.log('saved', name);
  };

  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1500));
  await shot('01-menu');

  // Tutorial pane
  await page.click('#tutorial_btn');
  await new Promise(r => setTimeout(r, 800));
  await shot('02-tutorial');
  await page.click('#tutorial_btn');
  await new Promise(r => setTimeout(r, 500));

  // Settings pane
  await page.click('#settings_btn');
  await new Promise(r => setTimeout(r, 800));
  await shot('03-settings');
  await page.click('#settings_btn');
  await new Promise(r => setTimeout(r, 500));

  // Play stage 1-1
  await page.click('#start_game_btn');
  await new Promise(r => setTimeout(r, 2500));
  await shot('04-stage-1-1');

  // Move right into the level
  await page.keyboard.down('ArrowRight');
  await new Promise(r => setTimeout(r, 2500));
  await page.keyboard.press('Space');
  await new Promise(r => setTimeout(r, 400));
  await shot('05-running');
  await page.keyboard.up('ArrowRight');

  // Pause menu
  await page.keyboard.press('KeyP');
  await new Promise(r => setTimeout(r, 900));
  await shot('06-pause');
  await page.keyboard.press('KeyP');
  await new Promise(r => setTimeout(r, 500));

  // Unlock everything so we can visit later stages.
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('super_craft_bros_save_v2') || '{}');
    raw.unlocked = 8;
    localStorage.setItem('super_craft_bros_save_v2', JSON.stringify(raw));
  });

  const stages = ['1-2', '1-3', '1-4', '1-5', '1-6', '1-7', '1-8'];
  let i = 7;
  for (const s of stages) {
    await page.goto('http://localhost:3000/', { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 1200));
    await page.click(`#stage_btn_${s}`);
    await new Promise(r => setTimeout(r, 300));
    await page.click('#start_game_btn');
    await new Promise(r => setTimeout(r, 2500));
    await shot(`${String(i).padStart(2, '0')}-stage-${s}`);
    i++;
  }

  await browser.close();
  console.log('done');
})();
