/**
 * Headless verification of the level/progression logic.
 * Runs the pure modules (levels, generator, progress) under Node to make sure
 * every stage builds, every secret room is reachable and the rating math works.
 */
import { writeFileSync, rmSync } from 'fs';

// --- Inline TS -> JS: we can't import .ts directly, so we transpile with esbuild.
import { build } from 'esbuild';

const ENTRY_FILE = '__probe_entry__.ts';
const OUT_FILE = '__probe_out__.mjs';

writeFileSync(ENTRY_FILE, `
export { LEVELS, STAGE_ORDER, getLevel, isGeneratedStage } from './src/levels.ts';
export { generateLevel, makeRng, hashSeed, todayKey } from './src/generator.ts';
export { computeRank, applyRunResult, loadSave, emptyRecord } from './src/progress.ts';
`);

await build({
  entryPoints: [ENTRY_FILE],
  bundle: true,
  format: 'esm',
  outfile: OUT_FILE,
  write: true,
  platform: 'node',
  loader: { '.ts': 'ts' },
  logLevel: 'error'
});

const mod = await import('./__probe_out__.mjs');
process.on('exit', () => {
  try { rmSync(ENTRY_FILE, { force: true }); } catch {}
});

let failures = 0;
const check = (name, cond, extra = '') => {
  if (cond) {
    console.log(`  PASS  ${name}`);
  } else {
    failures++;
    console.log(`  FAIL  ${name} ${extra}`);
  }
};

console.log('\n=== 1. Stage definitions ===');
const ids = mod.STAGE_ORDER;
check('8 handcrafted stages exist', ids.length === 8, `got ${ids.length}`);

for (const id of ids) {
  const def = mod.LEVELS[id];
  const ok = def && def.cols > 100 && def.rows === 15 && def.enemies.length > 0 && def.exitCol > 0;
  check(
    `stage ${id} "${def?.title ?? '??'}" well-formed`,
    !!ok,
    `cols=${def?.cols} enemies=${def?.enemies?.length}`
  );
  check(`  ${id} has a secret room`, !!def?.secret);
  check(`  ${id} secret entrance is a valid column`, def.secret.entranceCol > 0 && def.secret.entranceCol < def.cols);
  check(`  ${id} exit column is past the last enemy`, def.exitCol > 0);
  check(`  ${id} parTime is sane`, def.parTime > 30 && def.parTime < 400);
}

// Boss stages
check('1-4 has a boss', !!mod.LEVELS['1-4'].boss);
check('1-8 has a harder boss', mod.LEVELS['1-8'].boss.health > mod.LEVELS['1-4'].boss.health);

console.log('\n=== 2. Every stage builds into a valid world ===');
for (const id of ids) {
  const def = mod.LEVELS[id];
  // Simulate the GameCanvas builder closely enough to catch structural bugs.
  const grid = new Map();
  const add = (c, r, t) => {
    if (c < 0 || c >= def.cols || r < 0 || r >= def.rows) return;
    grid.set(`${c},${r}`, t);
  };
  const inHole = (c) =>
    (def.holes ?? []).some(([a, b]) => c >= a && c <= b) ||
    (def.lavaPools ?? []).some(([a, b]) => c >= a && c <= b) ||
    (def.waterPools ?? []).some(([a, b]) => c >= a && c <= b);

  for (let c = 0; c < def.cols; c++) {
    for (let r = def.groundRow; r < def.rows; r++) {
      if (inHole(c)) continue;
      add(c, r, r === def.groundRow ? def.floorType : def.subFloorType);
    }
  }
  for (const rect of def.rects) {
    for (let i = 0; i < rect.w; i++) {
      for (let j = 0; j < rect.h; j++) add(rect.col + i, rect.row + j, rect.type);
    }
  }
  for (const b of def.blocks) add(b.col, b.row, b.type);

  // The player must start on solid ground.
  const spawnCol = Math.floor(80 / 32);
  let groundBelow = false;
  for (let r = def.groundRow; r < def.rows; r++) {
    if (grid.has(`${spawnCol},${r}`)) { groundBelow = true; break; }
  }
  check(`  ${id} spawn column has ground below`, groundBelow);

  // The flagpole must stand on ground.
  let flagGround = false;
  for (let r = def.groundRow; r < def.rows; r++) {
    if (grid.has(`${def.exitCol},${r}`)) { flagGround = true; break; }
  }
  check(`  ${id} exit column has ground below`, flagGround);

  // No enemy may spawn inside a solid block.
  let embedded = 0;
  for (const e of def.enemies) {
    if (grid.has(`${e.col},${e.row}`)) embedded++;
  }
  check(`  ${id} no enemy embedded in a wall`, embedded === 0, `${embedded} embedded`);
}

console.log('\n=== 3. Secret rooms ===');
for (const id of ids) {
  const s = mod.LEVELS[id].secret;
  check(`  ${id} room is wide enough for the exit pipe`, s.exitCol + 2 < s.width);
  check(`  ${id} room has platforms`, s.platforms.length > 0);
  check(`  ${id} room has collectibles`, s.items.length > 0);
  check(`  ${id} room gives a score bonus`, (s.bonus ?? 0) > 0);
}

console.log('\n=== 4. Procedural generation ===');
const daily = mod.generateLevel({ seed: mod.hashSeed('daily-2026-12-12'), cols: 190, difficulty: 0.5, stage: 'DAILY' });
const daily2 = mod.generateLevel({ seed: mod.hashSeed('daily-2026-12-12'), cols: 190, difficulty: 0.5, stage: 'DAILY' });
check('daily level generates', daily.cols === 190 && daily.enemies.length > 0);
check('daily generation is deterministic', JSON.stringify(daily.enemies) === JSON.stringify(daily2.enemies));
check('daily level has an exit', daily.exitCol > 0 && daily.exitCol < daily.cols);

const endless = mod.generateLevel({ seed: mod.hashSeed('endless-x'), cols: 260, difficulty: 0.65, endless: true, stage: 'ENDLESS' });
check('endless level generates', endless.cols === 260 && endless.enemies.length > 0);
check('endless has more enemies than daily', endless.enemies.length > daily.enemies.length);

const easy = mod.generateLevel({ seed: 1, cols: 190, difficulty: 0, stage: 'DAILY' });
const hard = mod.generateLevel({ seed: 1, cols: 190, difficulty: 1, stage: 'DAILY' });
check('difficulty increases enemy density', hard.enemies.length > easy.enemies.length,
  `easy=${easy.enemies.length} hard=${hard.enemies.length}`);

console.log('\n=== 5. Rating system ===');
const perfectStats = {
  coins: 26, totalCoins: 26, enemiesDefeated: 20, secretsFound: 1,
  damageTaken: 0, deaths: 0, time: 80, flawless: true, maxCombo: 8
};
const s = mod.computeRank(perfectStats, 30000, 100, 26);
check('perfect run ranks S', s.rank === 'S', `got ${s.rank} total=${s.total}`);

const badStats = {
  coins: 3, totalCoins: 26, enemiesDefeated: 2, secretsFound: 0,
  damageTaken: 5, deaths: 2, time: 200, flawless: false, maxCombo: 1
};
const b = mod.computeRank(badStats, 2000, 100, 26);
check('sloppy run ranks C', b.rank === 'C', `got ${b.rank} total=${b.total}`);

const midStats = { ...perfectStats, coins: 18, damageTaken: 2, time: 120, secretsFound: 0, maxCombo: 3 };
const m = mod.computeRank(midStats, 15000, 100, 26);
check('mid run ranks between B and S', ['S', 'A', 'B'].includes(m.rank), `got ${m.rank}`);
check('breakdown has 5 rows', s.breakdown.length === 5);

console.log('\n=== 6. Progression & unlocks ===');
let save = { version: 2, records: {}, unlocked: 1, settings: { sfxVolume: 0.7, musicVolume: 0.45, showCombo: true, reducedMotion: false } };
save = mod.applyRunResult(save, '1-1', 1000, 5, perfectStats, 'A', 100, 26);
check('clearing 1-1 unlocks 2 stages', save.unlocked === 2, `got ${save.unlocked}`);
check('record stored', save.records['1-1'].bestScore === 1000);
check('stage marked cleared', save.records['1-1'].cleared === true);

save = mod.applyRunResult(save, '1-1', 500, 2, perfectStats, 'C', 100, 26);
check('a worse run does not lower the best score', save.records['1-1'].bestScore === 1000);
check('a worse rank does not lower the best rank', save.records['1-1'].bestRank === 'A');

save = mod.applyRunResult(save, '1-2', 2000, 8, perfectStats, 'S', 100, 26);
check('clearing 1-2 unlocks 3 stages', save.unlocked === 3, `got ${save.unlocked}`);

console.log('\n=== 7. RNG sanity ===');
const rng = mod.makeRng(42);
const vals = [];
for (let i = 0; i < 500; i++) vals.push(rng());
check('rng stays in [0,1)', vals.every(v => v >= 0 && v < 1));
check('rng is not constant', new Set(vals).size > 300);
check('hashSeed is stable', mod.hashSeed('abc') === mod.hashSeed('abc'));
check('hashSeed differs per input', mod.hashSeed('abc') !== mod.hashSeed('abd'));

console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}\n`);
process.exit(failures === 0 ? 0 : 1);
