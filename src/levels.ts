/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Declarative stage data for "Super Craft Bros".
 *
 * Every stage is described as data (blocks, enemies, items, secrets) instead of
 * hard-coded `if (c === 33)` statements. That keeps the renderer dumb and lets us
 * generate levels procedurally for the daily challenge and endless mode.
 */

import { BlockSpawn, BlockType, LevelDef, SecretRoomDef, StageName } from './types';

const G = 32; // grid size in pixels (kept in sync with GameCanvas)

const B = (
  col: number,
  row: number,
  type: BlockType,
  containsItem?: 'MUSHROOM' | 'FLOWER' | 'STAR' | 'COIN'
): BlockSpawn => ({
  col, row, type, containsItem
});

/** Build a horizontal run of bricks with lucky blocks punched in. */
function run(
  col: number,
  row: number,
  w: number,
  type: BlockType = 'BRICK',
  item?: 'MUSHROOM' | 'FLOWER' | 'STAR' | 'COIN',
  every = 0
): BlockSpawn[] {
  const out: BlockSpawn[] = [];
  for (let i = 0; i < w; i++) {
    const isItem = every > 0 && i % every === every - 1;
    out.push({
      col: col + i,
      row,
      type: isItem ? 'QUESTION_BLOCK' : type,
      containsItem: isItem ? item : undefined
    });
  }
  return out;
}

/** Two-row high pipe with a lip. */
function pipe(col: number, topRow: number, height = 2): BlockSpawn[] {
  const out: BlockSpawn[] = [];
  for (let i = 0; i < height; i++) {
    const r = topRow + i;
    out.push({ col, row: r, type: i === 0 ? 'PIPE_TOP_L' : 'PIPE_BODY_L' });
    out.push({ col: col + 1, row: r, type: i === 0 ? 'PIPE_TOP_R' : 'PIPE_BODY_R' });
  }
  return out;
}

/** Flag pole + flag at the end of a stage. */
function flagpole(col: number, topRow = 3, height = 10): BlockSpawn[] {
  const out: BlockSpawn[] = [{ col, row: topRow, type: 'FLAG' }];
  for (let i = 1; i <= height; i++) {
    out.push({ col, row: topRow + i, type: 'FLAG_POLE' });
  }
  out.push({ col, row: topRow + height, type: 'BEDROCK' });
  return out;
}

// ---------------------------------------------------------------------------
// Shared secret room builders
// ---------------------------------------------------------------------------

function meadowSecret(): SecretRoomDef {
  return {
    entranceCol: 32,
    exitCol: 36,
    returnCol: 68,
    width: 40,
    theme: 'MEADOW',
    floorType: 'GRASS',
    platforms: [
      { col: 10, row: 8, w: 19, h: 1, type: 'BRICK' },
      { col: 14, row: 5, w: 11, h: 1, type: 'BRICK' },
      { col: 17, row: 6, w: 5, h: 1, type: 'QUESTION_BLOCK', containsItem: 'MUSHROOM' },
    ],
    enemies: [
      { type: 'ZOMBIE', col: 22, row: 7 }
    ],
    items: [
      { type: 'COIN', col: 10, row: 7 },
      { type: 'COIN', col: 11, row: 7 },
      { type: 'COIN', col: 12, row: 7 },
      { type: 'COIN', col: 15, row: 4 },
      { type: 'COIN', col: 17, row: 4 },
      { type: 'COIN', col: 21, row: 4 },
      { type: 'COIN', col: 23, row: 4 },
      { type: 'COIN', col: 25, row: 7 },
      { type: 'COIN', col: 27, row: 7 }
    ],
    bonus: 2000
  };
}

function geodeSecret(): SecretRoomDef {
  return {
    entranceCol: 38,
    exitCol: 36,
    returnCol: 80,
    width: 40,
    theme: 'GEODE',
    floorType: 'STONE',
    platforms: [
      { col: 11, row: 8, w: 17, h: 1, type: 'COAL_ORE' },
      { col: 15, row: 8, w: 1, h: 1, type: 'QUESTION_BLOCK', containsItem: 'FLOWER' },
      { col: 23, row: 8, w: 1, h: 1, type: 'QUESTION_BLOCK', containsItem: 'FLOWER' },
      { col: 16, row: 4, w: 7, h: 1, type: 'STONE' }
    ],
    enemies: [
      { type: 'TURTLE', col: 20, row: 7 },
      { type: 'SPIDER', col: 30, row: 6 }
    ],
    items: [
      { type: 'COIN', col: 17, row: 3 },
      { type: 'COIN', col: 18, row: 3 },
      { type: 'COIN', col: 19, row: 3 },
      { type: 'COIN', col: 20, row: 3 },
      { type: 'COIN', col: 21, row: 3 },
      { type: 'COIN', col: 12, row: 7 },
      { type: 'COIN', col: 26, row: 7 }
    ],
    bonus: 2500
  };
}

function cloudSecret(): SecretRoomDef {
  return {
    entranceCol: 30,
    exitCol: 36,
    returnCol: 60,
    width: 40,
    theme: 'CLOUD',
    floorType: 'AIR',
    platforms: [
      { col: 9, row: 9, w: 21, h: 1, type: 'BRICK' },
      { col: 14, row: 9, w: 1, h: 1, type: 'QUESTION_BLOCK', containsItem: 'STAR' },
      { col: 12, row: 5, w: 15, h: 1, type: 'BRICK' },
      { col: 3, row: 13, w: 6, h: 1, type: 'BEDROCK' },
      { col: 31, row: 13, w: 6, h: 1, type: 'BEDROCK' }
    ],
    enemies: [
      { type: 'SLIME', col: 24, row: 8 }
    ],
    items: [
      { type: 'COIN', col: 12, row: 4 },
      { type: 'COIN', col: 14, row: 4 },
      { type: 'COIN', col: 16, row: 4 },
      { type: 'COIN', col: 22, row: 4 },
      { type: 'COIN', col: 24, row: 4 },
      { type: 'COIN', col: 26, row: 4 },
      { type: 'COIN', col: 13, row: 8 },
      { type: 'COIN', col: 19, row: 8 },
      { type: 'COIN', col: 25, row: 8 }
    ],
    bonus: 3000
  };
}

function magmaSecret(): SecretRoomDef {
  return {
    entranceCol: 30,
    exitCol: 36,
    returnCol: 65,
    width: 40,
    theme: 'MAGMA',
    floorType: 'OBSIDIAN',
    platforms: [
      { col: 10, row: 8, w: 19, h: 1, type: 'OBSIDIAN' },
      { col: 16, row: 4, w: 9, h: 1, type: 'NETHERRACK' }
    ],
    enemies: [
      { type: 'CREEPER', col: 19, row: 12 },
      { type: 'BLAZE', col: 27, row: 6 }
    ],
    items: [
      { type: 'COIN', col: 13, row: 7 },
      { type: 'COIN', col: 14, row: 7 },
      { type: 'COIN', col: 15, row: 7 },
      { type: 'COIN', col: 17, row: 7 },
      { type: 'COIN', col: 23, row: 7 },
      { type: 'COIN', col: 24, row: 7 },
      { type: 'COIN', col: 25, row: 7 }
    ],
    bonus: 4000
  };
}

function mushroomSecret(): SecretRoomDef {
  return {
    entranceCol: 24,
    exitCol: 36,
    returnCol: 58,
    width: 40,
    theme: 'MUSHROOM',
    floorType: 'PLANKS',
    platforms: [
      { col: 8, row: 8, w: 23, h: 1, type: 'PLANKS' },
      { col: 13, row: 8, w: 1, h: 1, type: 'QUESTION_BLOCK', containsItem: 'FLOWER' },
      { col: 19, row: 8, w: 1, h: 1, type: 'QUESTION_BLOCK', containsItem: 'FLOWER' },
      { col: 12, row: 4, w: 13, h: 1, type: 'LOG' }
    ],
    enemies: [
      { type: 'SLIME', col: 18, row: 7 },
      { type: 'SLIME', col: 28, row: 7 }
    ],
    items: [
      { type: 'COIN', col: 9, row: 7 },
      { type: 'COIN', col: 10, row: 7 },
      { type: 'COIN', col: 11, row: 7 },
      { type: 'COIN', col: 15, row: 3 },
      { type: 'COIN', col: 17, row: 3 },
      { type: 'COIN', col: 19, row: 3 },
      { type: 'COIN', col: 21, row: 3 },
      { type: 'COIN', col: 23, row: 3 },
      { type: 'COIN', col: 25, row: 3 },
      { type: 'COIN', col: 27, row: 3 }
    ],
    bonus: 3500,
    reward: 'STAR'
  };
}

function prismarineSecret(): SecretRoomDef {
  return {
    entranceCol: 44,
    exitCol: 36,
    returnCol: 92,
    width: 40,
    theme: 'PRISMARINE',
    floorType: 'PRISMARINE',
    platforms: [
      { col: 9, row: 8, w: 21, h: 1, type: 'PRISMARINE' },
      { col: 12, row: 5, w: 15, h: 1, type: 'GLOWSTONE' },
      { col: 18, row: 5, w: 1, h: 1, type: 'QUESTION_BLOCK', containsItem: 'FLOWER' }
    ],
    enemies: [
      { type: 'ENDERMAN', col: 22, row: 7 },
      { type: 'SKELETON', col: 28, row: 7 }
    ],
    items: [
      { type: 'COIN', col: 10, row: 7 },
      { type: 'COIN', col: 11, row: 7 },
      { type: 'COIN', col: 12, row: 7 },
      { type: 'COIN', col: 13, row: 7 },
      { type: 'COIN', col: 13, row: 4 },
      { type: 'COIN', col: 15, row: 4 },
      { type: 'COIN', col: 17, row: 4 },
      { type: 'COIN', col: 19, row: 4 },
      { type: 'COIN', col: 21, row: 4 },
      { type: 'COIN', col: 23, row: 4 },
      { type: 'COIN', col: 25, row: 4 },
      { type: 'COIN', col: 27, row: 4 }
    ],
    bonus: 3500,
    reward: 'FLOWER'
  };
}

// ---------------------------------------------------------------------------
// The stages
// ---------------------------------------------------------------------------

export const LEVELS: Record<string, LevelDef> = {
  // ===================== 1-1 CLASSIC PLAINS =====================
  '1-1': {
    id: '1-1',
    title: '方块草原',
    subtitle: 'Overworld · 阳光与僵尸',
    theme: 'OVERWORLD',
    cols: 190,
    rows: 15,
    groundRow: 13,
    floorType: 'GRASS',
    subFloorType: 'DIRT',
    holes: [[40, 43], [86, 90], [126, 130]],
    rects: [
      { col: 16, row: 8, w: 9, h: 1, type: 'BRICK' },
      { col: 58, row: 8, w: 3, h: 1, type: 'BRICK' },
      { col: 80, row: 4, w: 3, h: 1, type: 'BRICK' },
      { col: 150, row: 8, w: 9, h: 1, type: 'BRICK' }
    ],
    blocks: [
      B(16, 8, 'QUESTION_BLOCK', 'COIN'),
      B(21, 8, 'QUESTION_BLOCK', 'MUSHROOM'),
      B(23, 8, 'QUESTION_BLOCK', 'COIN'),
      B(59, 8, 'QUESTION_BLOCK', 'FLOWER'),
      B(98, 8, 'QUESTION_BLOCK', 'STAR'),
      B(100, 8, 'QUESTION_BLOCK', 'COIN'),
      B(102, 8, 'QUESTION_BLOCK', 'COIN'),
      B(22, 4, 'QUESTION_BLOCK', 'COIN'),
      ...pipe(32, 10, 2),
      ...pipe(68, 11, 1),
      ...pipe(108, 9, 3),
      ...pipe(150, 8, 4),
      { col: 165, row: 3, type: 'FLAG' },
      ...flagpole(165),
      { col: 165, row: 12, type: 'BEDROCK' }
    ],
    enemies: [
      { type: 'ZOMBIE', col: 14, row: 12 },
      { type: 'ZOMBIE', col: 28, row: 12 },
      { type: 'TURTLE', col: 37, row: 12 },
      { type: 'ZOMBIE', col: 50, row: 12 },
      { type: 'CREEPER', col: 34, row: 10 },
      { type: 'TURTLE', col: 63, row: 12 },
      { type: 'ZOMBIE', col: 74, row: 12 },
      { type: 'SLIME', col: 80, row: 12 },
      { type: 'ZOMBIE', col: 95, row: 12 },
      { type: 'SPIDER', col: 96, row: 8 },
      { type: 'TURTLE', col: 112, row: 12 },
      { type: 'ZOMBIE', col: 118, row: 12 },
      { type: 'CREEPER', col: 120, row: 12 },
      { type: 'SLIME', col: 133, row: 12 },
      { type: 'ZOMBIE', col: 140, row: 12 },
      { type: 'TURTLE', col: 155, row: 12 },
      { type: 'ZOMBIE', col: 158, row: 12 }
    ],
    items: [
      { type: 'COIN', col: 36, row: 11 },
      { type: 'COIN', col: 84, row: 11 },
      { type: 'COIN', col: 124, row: 11 }
    ],
    invisibleBlocks: [[44, 6, 'STAR'], [112, 6, 'COIN']],
    secret: meadowSecret(),
    exitCol: 165,
    parTime: 100,
    totalCoins: 26
  },

  // ===================== 1-2 NETHER MINE =====================
  '1-2': {
    id: '1-2',
    title: '地下矿道',
    subtitle: 'Underground · 圆石与煤炭',
    theme: 'CAVE',
    cols: 190,
    rows: 15,
    groundRow: 13,
    floorType: 'STONE',
    subFloorType: 'STONE',
    holes: [[56, 60], [118, 123]],
    rects: [
      { col: 0, row: 0, w: 155, h: 4, type: 'STONE' },
      { col: 15, row: 8, w: 5, h: 1, type: 'COAL_ORE' },
      { col: 55, row: 8, w: 4, h: 1, type: 'COAL_ORE' },
      { col: 90, row: 8, w: 5, h: 1, type: 'COAL_ORE' },
      { col: 132, row: 5, w: 7, h: 1, type: 'DIAMOND_ORE' }
    ],
    blocks: [
      B(16, 8, 'QUESTION_BLOCK', 'COIN'),
      B(18, 8, 'QUESTION_BLOCK', 'COIN'),
      B(55, 8, 'QUESTION_BLOCK', 'MUSHROOM'),
      B(58, 8, 'QUESTION_BLOCK', 'FLOWER'),
      B(91, 8, 'QUESTION_BLOCK', 'COIN'),
      B(93, 8, 'QUESTION_BLOCK', 'COIN'),
      ...pipe(38, 10, 2),
      ...pipe(80, 10, 2),
      ...pipe(126, 9, 3),
      { col: 72, row: 9, type: 'COAL_ORE' },
      { col: 73, row: 9, type: 'COAL_ORE' },
      { col: 72, row: 10, type: 'COAL_ORE' },
      { col: 73, row: 10, type: 'COAL_ORE' },
      ...flagpole(165)
    ],
    enemies: [
      { type: 'TURTLE', col: 9, row: 12 },
      { type: 'TURTLE', col: 25, row: 12 },
      { type: 'ZOMBIE', col: 31, row: 12 },
      { type: 'SPIDER', col: 34, row: 6 },
      { type: 'SLIME', col: 45, row: 12 },
      { type: 'TURTLE', col: 52, row: 12 },
      { type: 'CREEPER', col: 64, row: 12 },
      { type: 'SPIDER', col: 70, row: 5 },
      { type: 'ZOMBIE', col: 85, row: 12 },
      { type: 'SLIME', col: 96, row: 12 },
      { type: 'SKELETON', col: 105, row: 12 },
      { type: 'TURTLE', col: 112, row: 12 },
      { type: 'SPIDER', col: 128, row: 4 },
      { type: 'ZOMBIE', col: 140, row: 12 },
      { type: 'SLIME', col: 148, row: 12 }
    ],
    items: [
      { type: 'COIN', col: 74, row: 9 },
      { type: 'COIN', col: 75, row: 9 },
      { type: 'STAR', col: 76, row: 8 },
      { type: 'COIN', col: 116, row: 11 },
      { type: 'COIN', col: 120, row: 11 }
    ],
    invisibleBlocks: [[48, 5, 'FLOWER'], [96, 4, 'COIN']],
    secret: geodeSecret(),
    exitCol: 165,
    parTime: 110,
    totalCoins: 24
  },

  // ===================== 1-3 SKY ISLANDS =====================
  '1-3': {
    id: '1-3',
    title: '空岛浮空城',
    subtitle: 'The Sky · 二段跳的艺术',
    theme: 'SKY',
    cols: 190,
    rows: 15,
    groundRow: 13,
    floorType: 'GRASS',
    subFloorType: 'DIRT',
    holes: [[15, 22], [45, 52], [78, 88], [110, 117], [118, 125]],
    rects: [
      { col: 25, row: 9, w: 5, h: 1, type: 'BRICK' },
      { col: 60, row: 9, w: 5, h: 1, type: 'BRICK' },
      { col: 95, row: 9, w: 6, h: 1, type: 'BRICK' },
      { col: 70, row: 5, w: 6, h: 1, type: 'BRICK' },
      { col: 140, row: 8, w: 9, h: 1, type: 'BRICK' }
    ],
    blocks: [
      B(27, 9, 'QUESTION_BLOCK', 'STAR'),
      B(62, 9, 'QUESTION_BLOCK', 'MUSHROOM'),
      B(35, 5, 'QUESTION_BLOCK', 'COIN'),
      B(37, 5, 'QUESTION_BLOCK', 'FLOWER'),
      B(39, 5, 'QUESTION_BLOCK', 'COIN'),
      ...pipe(30, 11, 1),
      ...pipe(60, 11, 1),
      { col: 52, row: 8, type: 'BRICK' },
      { col: 53, row: 8, type: 'BRICK' },
      { col: 52, row: 9, type: 'BRICK' },
      { col: 53, row: 9, type: 'BRICK' },
      ...flagpole(165)
    ],
    enemies: [
      { type: 'ZOMBIE', col: 12, row: 12 },
      { type: 'CREEPER', col: 26, row: 8 },
      { type: 'SLIME', col: 34, row: 12 },
      { type: 'ZOMBIE', col: 40, row: 12 },
      { type: 'TURTLE', col: 56, row: 12 },
      { type: 'SLIME', col: 61, row: 8 },
      { type: 'ENDERMAN', col: 72, row: 12 },
      { type: 'SPIDER', col: 82, row: 4 },
      { type: 'SLIME', col: 92, row: 9 },
      { type: 'ZOMBIE', col: 100, row: 12 },
      { type: 'TURTLE', col: 106, row: 12 },
      { type: 'SPIDER', col: 122, row: 5 },
      { type: 'SLIME', col: 132, row: 12 },
      { type: 'ZOMBIE', col: 145, row: 12 },
      { type: 'CREEPER', col: 152, row: 12 }
    ],
    items: [
      { type: 'COIN', col: 54, row: 7 },
      { type: 'COIN', col: 55, row: 7 },
      { type: 'COIN', col: 128, row: 11 },
      { type: 'COIN', col: 130, row: 11 }
    ],
    invisibleBlocks: [[82, 4, 'MUSHROOM'], [115, 4, 'STAR']],
    secret: cloudSecret(),
    exitCol: 165,
    parTime: 115,
    totalCoins: 22
  },

  // ===================== 1-4 NETHER FORTRESS (BOSS) =====================
  '1-4': {
    id: '1-4',
    title: '下界要塞',
    subtitle: 'Castle Boss · 决战末影龙',
    theme: 'NETHER',
    cols: 190,
    rows: 15,
    groundRow: 13,
    floorType: 'NETHERRACK',
    subFloorType: 'OBSIDIAN',
    lavaPools: [[35, 42], [75, 82], [115, 122]],
    holes: [],
    rects: [
      { col: 25, row: 8, w: 3, h: 1, type: 'NETHERRACK' },
      { col: 60, row: 8, w: 3, h: 1, type: 'OBSIDIAN' },
      { col: 132, row: 5, w: 7, h: 1, type: 'OBSIDIAN' }
    ],
    blocks: [
      B(12, 8, 'QUESTION_BLOCK', 'MUSHROOM'),
      B(50, 8, 'QUESTION_BLOCK', 'FLOWER'),
      B(85, 8, 'QUESTION_BLOCK', 'STAR'),
      B(141, 8, 'QUESTION_BLOCK', 'FLOWER'),
      ...pipe(30, 11, 1),
      ...pipe(65, 11, 1),
      { col: 38, row: 12, type: 'NETHERRACK' },
      { col: 39, row: 12, type: 'NETHERRACK' },
      { col: 78, row: 12, type: 'OBSIDIAN' },
      { col: 79, row: 12, type: 'OBSIDIAN' },
      { col: 118, row: 12, type: 'NETHERRACK' },
      { col: 119, row: 12, type: 'NETHERRACK' },
      { col: 165, row: 12, type: 'END_PORTAL' }
    ],
    enemies: [
      { type: 'ZOMBIE', col: 9, row: 12 },
      { type: 'CREEPER', col: 20, row: 12 },
      { type: 'SLIME', col: 28, row: 12 },
      { type: 'BLAZE', col: 45, row: 11 },
      { type: 'ZOMBIE', col: 52, row: 12 },
      { type: 'SPIDER', col: 61, row: 7 },
      { type: 'SKELETON', col: 70, row: 12 },
      { type: 'CREEPER', col: 84, row: 12 },
      { type: 'ENDERMAN', col: 95, row: 12 },
      { type: 'BLAZE', col: 104, row: 11 },
      { type: 'ZOMBIE', col: 110, row: 12 },
      { type: 'SLIME', col: 126, row: 12 },
      { type: 'SPIDER', col: 134, row: 4 }
    ],
    items: [
      { type: 'COIN', col: 36, row: 11 },
      { type: 'COIN', col: 40, row: 11 },
      { type: 'COIN', col: 76, row: 11 },
      { type: 'COIN', col: 80, row: 11 },
      { type: 'COIN', col: 116, row: 11 },
      { type: 'COIN', col: 120, row: 11 }
    ],
    invisibleBlocks: [[46, 6, 'COIN'], [92, 5, 'FLOWER']],
    secret: magmaSecret(),
    exitCol: 165,
    parTime: 130,
    totalCoins: 20,
    boss: { col: 152, row: 4, health: 10, phases: 2, attackCooldown: 100 }
  },

  // ===================== 1-5 MUSHROOM ISLAND =====================
  '1-5': {
    id: '1-5',
    title: '蘑菇岛',
    subtitle: 'Mushroom Island · 巨型菌菇',
    theme: 'JUNGLE',
    cols: 200,
    rows: 15,
    groundRow: 13,
    floorType: 'PLANKS',
    subFloorType: 'DIRT',
    holes: [[30, 35], [68, 72], [104, 110], [150, 156]],
    rects: [
      { col: 14, row: 8, w: 5, h: 1, type: 'LOG' },
      { col: 40, row: 6, w: 9, h: 1, type: 'LEAVES' },
      { col: 76, row: 8, w: 7, h: 1, type: 'PLANKS' },
      { col: 118, row: 5, w: 11, h: 1, type: 'LEAVES' },
      { col: 160, row: 8, w: 7, h: 1, type: 'LOG' }
    ],
    blocks: [
      B(16, 8, 'QUESTION_BLOCK', 'MUSHROOM'),
      B(18, 8, 'QUESTION_BLOCK', 'COIN'),
      B(43, 6, 'QUESTION_BLOCK', 'STAR'),
      B(78, 8, 'QUESTION_BLOCK', 'FLOWER'),
      B(120, 5, 'QUESTION_BLOCK', 'COIN'),
      B(122, 5, 'QUESTION_BLOCK', 'COIN'),
      B(124, 5, 'QUESTION_BLOCK', 'MUSHROOM'),
      ...pipe(24, 10, 2),
      ...pipe(58, 9, 3),
      ...pipe(96, 10, 2),
      ...pipe(140, 8, 4),
      ...flagpole(175)
    ],
    enemies: [
      { type: 'SLIME', col: 10, row: 12 },
      { type: 'ZOMBIE', col: 20, row: 12 },
      { type: 'TURTLE', col: 26, row: 12 },
      { type: 'SPIDER', col: 44, row: 4 },
      { type: 'SLIME', col: 50, row: 12 },
      { type: 'ENDERMAN', col: 62, row: 12 },
      { type: 'ZOMBIE', col: 78, row: 12 },
      { type: 'TURTLE', col: 86, row: 12 },
      { type: 'SPIDER', col: 92, row: 5 },
      { type: 'CREEPER', col: 112, row: 12 },
      { type: 'SLIME', col: 122, row: 12 },
      { type: 'ENDERMAN', col: 132, row: 12 },
      { type: 'ZOMBIE', col: 146, row: 12 },
      { type: 'TURTLE', col: 158, row: 12 },
      { type: 'SPIDER', col: 168, row: 6 }
    ],
    items: [
      { type: 'COIN', col: 32, row: 11 },
      { type: 'COIN', col: 70, row: 11 },
      { type: 'COIN', col: 106, row: 11 },
      { type: 'COIN', col: 152, row: 11 }
    ],
    invisibleBlocks: [[56, 6, 'FLOWER'], [134, 4, 'STAR']],
    secret: mushroomSecret(),
    exitCol: 175,
    parTime: 125,
    totalCoins: 28
  },

  // ===================== 1-6 OCEAN MONUMENT =====================
  '1-6': {
    id: '1-6',
    title: '海洋神殿',
    subtitle: 'Ocean Monument · 深海回廊',
    theme: 'OCEAN',
    cols: 200,
    rows: 15,
    groundRow: 13,
    floorType: 'SAND',
    subFloorType: 'SAND',
    holes: [],
    waterPools: [[24, 34], [66, 80], [110, 126], [150, 164]],
    rects: [
      { col: 0, row: 0, w: 200, h: 2, type: 'STONE' },
      { col: 20, row: 6, w: 18, h: 1, type: 'PRISMARINE' },
      { col: 62, row: 6, w: 22, h: 1, type: 'PRISMARINE' },
      { col: 106, row: 6, w: 24, h: 1, type: 'PRISMARINE' },
      { col: 146, row: 6, w: 22, h: 1, type: 'PRISMARINE' }
    ],
    blocks: [
      B(18, 6, 'QUESTION_BLOCK', 'MUSHROOM'),
      B(22, 6, 'QUESTION_BLOCK', 'COIN'),
      B(26, 6, 'QUESTION_BLOCK', 'COIN'),
      B(64, 6, 'QUESTION_BLOCK', 'COIN'),
      B(70, 6, 'QUESTION_BLOCK', 'FLOWER'),
      B(76, 6, 'QUESTION_BLOCK', 'COIN'),
      B(108, 6, 'QUESTION_BLOCK', 'STAR'),
      B(116, 6, 'QUESTION_BLOCK', 'COIN'),
      B(120, 6, 'QUESTION_BLOCK', 'MUSHROOM'),
      B(150, 6, 'QUESTION_BLOCK', 'COIN'),
      B(158, 6, 'QUESTION_BLOCK', 'FLOWER'),
      ...pipe(44, 10, 2),
      ...pipe(92, 10, 2),
      ...pipe(138, 10, 2),
      ...flagpole(178)
    ],
    enemies: [
      { type: 'ENDERMAN', col: 12, row: 12 },
      { type: 'SKELETON', col: 20, row: 5 },
      { type: 'SPIDER', col: 28, row: 5 },
      { type: 'SLIME', col: 40, row: 12 },
      { type: 'ENDERMAN', col: 52, row: 12 },
      { type: 'SKELETON', col: 64, row: 5 },
      { type: 'SPIDER', col: 74, row: 5 },
      { type: 'ZOMBIE', col: 84, row: 12 },
      { type: 'ENDERMAN', col: 96, row: 12 },
      { type: 'SKELETON', col: 110, row: 5 },
      { type: 'SPIDER', col: 120, row: 5 },
      { type: 'SLIME', col: 132, row: 12 },
      { type: 'BLAZE', col: 144, row: 11 },
      { type: 'ENDERMAN', col: 158, row: 12 },
      { type: 'SKELETON', col: 168, row: 12 }
    ],
    items: [
      { type: 'COIN', col: 30, row: 10 },
      { type: 'COIN', col: 33, row: 10 },
      { type: 'COIN', col: 74, row: 10 },
      { type: 'COIN', col: 78, row: 10 },
      { type: 'COIN', col: 118, row: 10 },
      { type: 'COIN', col: 122, row: 10 },
      { type: 'COIN', col: 158, row: 10 },
      { type: 'COIN', col: 162, row: 10 }
    ],
    invisibleBlocks: [[38, 4, 'FLOWER'], [142, 4, 'STAR']],
    secret: prismarineSecret(),
    exitCol: 178,
    parTime: 135,
    totalCoins: 30
  },

  // ===================== 1-7 DESERT TEMPLE =====================
  '1-7': {
    id: '1-7',
    title: '沙漠神殿',
    subtitle: 'Desert Temple · 流沙与红石',
    theme: 'CAVE',
    cols: 210,
    rows: 15,
    groundRow: 13,
    floorType: 'SAND',
    subFloorType: 'SAND',
    holes: [[44, 49], [92, 97], [140, 146], [172, 178]],
    rects: [
      { col: 16, row: 7, w: 11, h: 1, type: 'SAND' },
      { col: 52, row: 5, w: 13, h: 1, type: 'SAND' },
      { col: 84, row: 8, w: 5, h: 1, type: 'SAND' },
      { col: 118, row: 6, w: 9, h: 1, type: 'SAND' },
      { col: 156, row: 4, w: 11, h: 1, type: 'SAND' }
    ],
    blocks: [
      B(20, 7, 'QUESTION_BLOCK', 'COIN'),
      B(24, 7, 'QUESTION_BLOCK', 'MUSHROOM'),
      B(56, 5, 'QUESTION_BLOCK', 'STAR'),
      B(60, 5, 'QUESTION_BLOCK', 'FLOWER'),
      B(120, 6, 'QUESTION_BLOCK', 'COIN'),
      B(124, 6, 'QUESTION_BLOCK', 'MUSHROOM'),
      B(160, 4, 'QUESTION_BLOCK', 'COIN'),
      B(164, 4, 'QUESTION_BLOCK', 'FLOWER'),
      ...pipe(34, 9, 3),
      ...pipe(70, 10, 2),
      ...pipe(104, 9, 3),
      ...pipe(130, 8, 4),
      ...pipe(166, 10, 2),
      ...flagpole(188)
    ],
    enemies: [
      { type: 'SKELETON', col: 10, row: 12 },
      { type: 'ZOMBIE', col: 26, row: 12 },
      { type: 'SPIDER', col: 40, row: 4 },
      { type: 'SLIME', col: 56, row: 12 },
      { type: 'CREEPER', col: 64, row: 12 },
      { type: 'ENDERMAN', col: 78, row: 12 },
      { type: 'SKELETON', col: 88, row: 12 },
      { type: 'SPIDER', col: 96, row: 3 },
      { type: 'TURTLE', col: 100, row: 12 },
      { type: 'BLAZE', col: 112, row: 11 },
      { type: 'ENDERMAN', col: 124, row: 12 },
      { type: 'ZOMBIE', col: 136, row: 12 },
      { type: 'SPIDER', col: 148, row: 3 },
      { type: 'SKELETON', col: 156, row: 12 },
      { type: 'CREEPER', col: 164, row: 12 },
      { type: 'SLIME', col: 176, row: 12 },
      { type: 'ZOMBIE', col: 182, row: 12 }
    ],
    items: [
      { type: 'COIN', col: 46, row: 11 },
      { type: 'COIN', col: 94, row: 11 },
      { type: 'COIN', col: 142, row: 11 },
      { type: 'COIN', col: 174, row: 11 }
    ],
    invisibleBlocks: [[36, 4, 'STAR'], [110, 5, 'FLOWER']],
    secret: magmaSecret(),
    exitCol: 188,
    parTime: 140,
    totalCoins: 26
  },

  // ===================== 1-8 THE END (FINAL BOSS) =====================
  '1-8': {
    id: '1-8',
    title: '末地',
    subtitle: 'The End · 终焉末影龙',
    theme: 'END',
    cols: 200,
    rows: 15,
    groundRow: 13,
    floorType: 'END_STONE',
    subFloorType: 'END_STONE',
    holes: [[40, 45], [82, 88], [120, 126]],
    rects: [
      { col: 18, row: 8, w: 7, h: 1, type: 'END_STONE' },
      { col: 56, row: 6, w: 9, h: 1, type: 'END_STONE' },
      { col: 96, row: 8, w: 7, h: 1, type: 'END_STONE' },
      { col: 136, row: 5, w: 9, h: 1, type: 'END_STONE' }
    ],
    blocks: [
      B(20, 8, 'QUESTION_BLOCK', 'MUSHROOM'),
      B(60, 6, 'QUESTION_BLOCK', 'FLOWER'),
      B(64, 6, 'QUESTION_BLOCK', 'STAR'),
      B(98, 8, 'QUESTION_BLOCK', 'FLOWER'),
      B(140, 5, 'QUESTION_BLOCK', 'STAR'),
      ...pipe(28, 10, 2),
      ...pipe(74, 9, 3),
      ...pipe(112, 10, 2),
      ...pipe(150, 8, 4),
      { col: 178, row: 12, type: 'END_PORTAL' }
    ],
    enemies: [
      { type: 'ENDERMAN', col: 14, row: 12 },
      { type: 'BLAZE', col: 34, row: 11 },
      { type: 'SKELETON', col: 50, row: 12 },
      { type: 'ENDERMAN', col: 66, row: 12 },
      { type: 'SPIDER', col: 70, row: 5 },
      { type: 'SLIME', col: 86, row: 12 },
      { type: 'ENDERMAN', col: 100, row: 12 },
      { type: 'BLAZE', col: 116, row: 11 },
      { type: 'SKELETON', col: 130, row: 12 },
      { type: 'ENDERMAN', col: 144, row: 12 },
      { type: 'SPIDER', col: 146, row: 4 },
      { type: 'SLIME', col: 160, row: 12 },
      { type: 'ENDERMAN', col: 168, row: 12 }
    ],
    items: [
      { type: 'COIN', col: 42, row: 11 },
      { type: 'COIN', col: 84, row: 11 },
      { type: 'COIN', col: 122, row: 11 }
    ],
    invisibleBlocks: [[46, 6, 'FLOWER'], [100, 5, 'STAR']],
    secret: cloudSecret(),
    exitCol: 178,
    parTime: 150,
    totalCoins: 24,
    boss: { col: 164, row: 4, health: 16, phases: 3, attackCooldown: 82, dive: true }
  }
};

/** Ordered list of handcrafted stages for the level-select screen. */
export const STAGE_ORDER: StageName[] = [
  '1-1', '1-2', '1-3', '1-4', '1-5', '1-6', '1-7', '1-8'
];

export const isGeneratedStage = (s: StageName) => s === 'DAILY' || s === 'ENDLESS';

export function getLevel(stage: StageName): LevelDef {
  const found = LEVELS[stage];
  if (found) return found;
  // Fall back to 1-1 for unknown ids (should not happen).
  return LEVELS['1-1'];
}

/** Grid size used by every stage (kept in sync with GameCanvas). */
export const GRID = G;
