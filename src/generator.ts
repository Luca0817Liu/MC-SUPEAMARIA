/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Procedural level generation used by the Daily Challenge and Endless mode.
 * Deterministic: the same seed always produces the same level.
 */

import { ActorType, BlockType, LevelDef, StageName } from './types';

/** Small, fast, deterministic PRNG (mulberry32). */
export function makeRng(seed: number) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hash an arbitrary string into a 32-bit seed (FNV-1a). */
export function hashSeed(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Today's date string, e.g. "2026-12-12". */
export function todayKey(d = new Date()): string {
  const y = d.getFullYear();
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const THEMES: LevelDef['theme'][] = ['OVERWORLD', 'CAVE', 'SKY', 'NETHER', 'OCEAN', 'JUNGLE', 'END'];

const FLOOR_BY_THEME: Record<LevelDef['theme'], BlockType> = {
  OVERWORLD: 'GRASS',
  CAVE: 'STONE',
  SKY: 'GRASS',
  NETHER: 'NETHERRACK',
  OCEAN: 'SAND',
  JUNGLE: 'PLANKS',
  END: 'END_STONE'
};

const SUBFLOOR_BY_THEME: Record<LevelDef['theme'], BlockType> = {
  OVERWORLD: 'DIRT',
  CAVE: 'STONE',
  SKY: 'DIRT',
  NETHER: 'OBSIDIAN',
  OCEAN: 'SAND',
  JUNGLE: 'DIRT',
  END: 'END_STONE'
};

const ENEMY_POOL: ActorType[] = [
  'ZOMBIE', 'ZOMBIE', 'TURTLE', 'TURTLE', 'CREEPER',
  'SLIME', 'SPIDER', 'SKELETON', 'ENDERMAN', 'BLAZE'
];

export interface GenOptions {
  seed: number;
  cols: number;
  /** Difficulty ramp 0..1 — raises density and hazard ratio. */
  difficulty: number;
  /** Endless mode: the level scrolls and difficulty keeps rising. */
  endless?: boolean;
  stage: StageName;
}

/**
 * Generate a complete, playable level from a seed.
 */
export function generateLevel(opts: GenOptions): LevelDef {
  const { seed, cols, difficulty, endless, stage } = opts;
  const rng = makeRng(seed);

  const theme = THEMES[Math.floor(rng() * THEMES.length)];
  const floorType = FLOOR_BY_THEME[theme];
  const subFloorType = SUBFLOOR_BY_THEME[theme];
  const rows = 15;
  const groundRow = 13;

  const holes: [number, number][] = [];
  const lavaPools: [number, number][] = [];
  const waterPools: [number, number][] = [];
  const rects: LevelDef['rects'] = [];
  const blocks: LevelDef['blocks'] = [];
  const enemies: LevelDef['enemies'] = [];
  const items: LevelDef['items'] = [];
  const invisibleBlocks: LevelDef['invisibleBlocks'] = [];

  // ---- Holes / hazards ----------------------------------------------------
  const hazardChance = 0.25 + difficulty * 0.4;
  let cursor = 14;
  while (cursor < cols - 22) {
    const gapLen = 2 + Math.floor(rng() * (3 + difficulty * 5));
    const gap = [cursor, cursor + gapLen] as [number, number];
    const roll = rng();
    if (roll < 0.25) {
      lavaPools.push(gap);
    } else if (roll < 0.45 && theme === 'OCEAN') {
      waterPools.push(gap);
    } else {
      holes.push(gap);
    }
    cursor += gapLen + 6 + Math.floor(rng() * 12);
  }

  // ---- Structures ---------------------------------------------------------
  const structCount = 4 + Math.floor(difficulty * 6);
  for (let i = 0; i < structCount; i++) {
    const col = 10 + Math.floor(rng() * (cols - 30));
    const row = 4 + Math.floor(rng() * 7);
    const w = 3 + Math.floor(rng() * 6);
    const type: BlockType =
      theme === 'NETHER' ? 'NETHERRACK' :
      theme === 'OCEAN' ? 'PRISMARINE' :
      theme === 'END' ? 'END_STONE' :
      theme === 'JUNGLE' ? 'LOG' :
      rng() < 0.5 ? 'BRICK' : 'COAL_ORE';
    rects.push({ col, row, w, h: 1, type });
  }

  // Lucky blocks scattered around
  const luckyCount = 5 + Math.floor(difficulty * 5);
  const rewardPool: ActorType[] = ['COIN', 'COIN', 'MUSHROOM', 'FLOWER', 'STAR'];
  for (let i = 0; i < luckyCount; i++) {
    const col = 10 + Math.floor(rng() * (cols - 30));
    const row = 4 + Math.floor(rng() * 7);
    const item = rewardPool[Math.floor(rng() * rewardPool.length)];
    blocks.push({ col, row, type: 'QUESTION_BLOCK', containsItem: item });
  }

  // ---- Pipes --------------------------------------------------------------
  const pipeCount = 2 + Math.floor(difficulty * 4);
  for (let i = 0; i < pipeCount; i++) {
    const col = 8 + Math.floor(rng() * (cols - 24));
    const top = 9 + Math.floor(rng() * 3);
    const h = 1 + Math.floor(rng() * 3);
    for (let k = 0; k < h; k++) {
      const r = top + k;
      blocks.push({ col, row: r, type: k === 0 ? 'PIPE_TOP_L' : 'PIPE_BODY_L' });
      blocks.push({ col: col + 1, row: r, type: k === 0 ? 'PIPE_TOP_R' : 'PIPE_BODY_R' });
    }
  }

  // ---- Enemies ------------------------------------------------------------
  // Density ramps from ~1 enemy per 34 columns at difficulty 0 to ~1 per 16.
  const spacing = Math.max(16, Math.round(34 - difficulty * 18));
  for (let col = 16; col < cols - 16; col += spacing + Math.floor(rng() * spacing)) {
    const type = ENEMY_POOL[Math.floor(rng() * ENEMY_POOL.length)];
    const row = type === 'SPIDER' ? 3 + Math.floor(rng() * 6) : groundRow - 1;
    enemies.push({ type, col, row });
  }

  // ---- Free coins ---------------------------------------------------------
  const coinRows = [11, 10, 9, 8];
  const coinCount = 6 + Math.floor(difficulty * 8);
  for (let i = 0; i < coinCount; i++) {
    const col = 12 + Math.floor(rng() * (cols - 30));
    const row = coinRows[Math.floor(rng() * coinRows.length)];
    items.push({ type: 'COIN', col, row });
  }

  // ---- Invisible blocks ---------------------------------------------------
  const invCount = 2 + Math.floor(rng() * 3);
  for (let i = 0; i < invCount; i++) {
    const col = 12 + Math.floor(rng() * (cols - 30));
    const row = 3 + Math.floor(rng() * 5);
    const item: ActorType = rng() < 0.35 ? 'FLOWER' : rng() < 0.6 ? 'STAR' : 'COIN';
    invisibleBlocks.push([col, row, item]);
  }

  // ---- Exit ---------------------------------------------------------------
  const exitCol = cols - 25;
  if (theme === 'END' || theme === 'NETHER') {
    blocks.push({ col: exitCol, row: 12, type: 'END_PORTAL' });
  } else {
    blocks.push({ col: exitCol, row: 3, type: 'FLAG' });
    for (let i = 0; i < 10; i++) {
      blocks.push({ col: exitCol, row: 4 + i, type: 'FLAG_POLE' });
    }
    blocks.push({ col: exitCol, row: 12, type: 'BEDROCK' });
  }

  // ---- Boss ---------------------------------------------------------------
  const boss =
    stage === 'ENDLESS' && difficulty > 0.55
      ? {
          col: exitCol - 14,
          row: 4,
          health: 6 + Math.floor(difficulty * 12),
          phases: 2,
          attackCooldown: Math.max(60, 110 - Math.floor(difficulty * 45)),
          dive: true
        }
      : undefined;

  // ---- Secret room --------------------------------------------------------
  const secretCol = 18 + Math.floor(rng() * 8);
  const secret = {
    entranceCol: secretCol,
    exitCol: 36,
    returnCol: secretCol + 6,
    width: 40,
    theme: 'MEADOW' as const,
    floorType: 'GRASS' as BlockType,
    platforms: [
      { col: 10, row: 8, w: 19, h: 1, type: 'BRICK' as BlockType },
      { col: 15, row: 5, w: 9, h: 1, type: 'BRICK' as BlockType }
    ],
    enemies: [{ type: 'ZOMBIE' as ActorType, col: 22, row: 7 }],
    items: [
      { type: 'COIN' as ActorType, col: 11, row: 7 },
      { type: 'COIN' as ActorType, col: 12, row: 7 },
      { type: 'COIN' as ActorType, col: 13, row: 7 },
      { type: 'COIN' as ActorType, col: 16, row: 4 },
      { type: 'COIN' as ActorType, col: 18, row: 4 },
      { type: 'COIN' as ActorType, col: 20, row: 4 },
      { type: 'COIN' as ActorType, col: 25, row: 7 }
    ],
    bonus: 2000
  };

  return {
    id: stage,
    title: endless ? '无尽深渊' : '每日挑战',
    subtitle: endless ? 'Endless · 难度持续攀升' : `Daily Challenge · ${todayKey()}`,
    theme,
    cols,
    rows,
    groundRow,
    floorType,
    subFloorType,
    holes,
    lavaPools,
    waterPools,
    rects,
    blocks,
    enemies,
    items,
    invisibleBlocks,
    secret,
    exitCol,
    parTime: Math.round(cols * 0.55),
    totalCoins: 6 + Math.floor(difficulty * 8),
    boss
  };
}
