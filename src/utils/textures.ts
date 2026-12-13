/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Block texture pre-rendering.
 *
 * The original renderer drew every block from scratch each frame with ~10 canvas
 * calls, which meant thousands of draw calls per frame. Here each block type is
 * rendered once into an offscreen canvas and afterwards blitted with a single
 * `drawImage` call — roughly a 10x reduction in draw calls.
 */

import { BlockType } from '../types';

const cache = new Map<string, HTMLCanvasElement>();

function makeCanvas(size: number): { cv: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return { cv, ctx };
}

/** Public entry: get the cached sprite for a block type. */
export function getBlockSprite(type: BlockType, size: number): HTMLCanvasElement {
  const key = `${type}@${size}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const { cv, ctx } = makeCanvas(size);
  drawTexturedVoxelBlock(ctx, 0, 0, size, type);
  cache.set(key, cv);
  return cv;
}

export function clearTextureCache() {
  cache.clear();
}

type TextureStyle =
  | 'GRASS_STEM' | 'DIRT_GRID' | 'STONE_CRACK' | 'COAL' | 'BRICK_LINES'
  | 'LUCKY_OR_GOLD' | 'EMPTY_COBBLE' | 'PIPE' | 'OBSIDIAN_NETHER' | 'NONE'
  | 'DIAMOND' | 'GOLD' | 'SAND' | 'ICE' | 'LOG' | 'LEAVES' | 'PLANKS'
  | 'GLASS' | 'GLOWSTONE' | 'PRISMARINE' | 'END_STONE' | 'WATER' | 'LAVA'
  | 'PLATFORM' | 'SANDSTONE';

export function drawTexturedVoxelBlock(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  size: number,
  type: BlockType
) {
  let primaryColor = '#78716c';
  let shadowedColor = '#44403c';
  let highlightColor = '#a8a29e';
  let style: TextureStyle = 'NONE';
  let bevel = true;

  switch (type) {
    case 'GRASS':
      primaryColor = '#795548'; shadowedColor = '#5d4037'; highlightColor = '#8d6e63';
      style = 'GRASS_STEM'; break;
    case 'DIRT':
      primaryColor = '#795548'; shadowedColor = '#5d4037'; highlightColor = '#8d6e63';
      style = 'DIRT_GRID'; break;
    case 'STONE':
      primaryColor = '#57534e'; shadowedColor = '#292524'; highlightColor = '#78716c';
      style = 'STONE_CRACK'; break;
    case 'COAL_ORE':
      primaryColor = '#44403c'; shadowedColor = '#1c1917'; highlightColor = '#57534e';
      style = 'COAL'; break;
    case 'DIAMOND_ORE':
      primaryColor = '#44403c'; shadowedColor = '#1c1917'; highlightColor = '#57534e';
      style = 'DIAMOND'; break;
    case 'GOLD_ORE':
      primaryColor = '#5d5347'; shadowedColor = '#2e2a25'; highlightColor = '#7a6f60';
      style = 'GOLD'; break;
    case 'BRICK':
      primaryColor = '#7c3a23'; shadowedColor = '#522517'; highlightColor = '#a0522d';
      style = 'BRICK_LINES'; break;
    case 'QUESTION_BLOCK':
      primaryColor = '#ffc107'; shadowedColor = '#bf9106'; highlightColor = '#ffd54f';
      style = 'LUCKY_OR_GOLD'; break;
    case 'EMPTY_BLOCK':
      primaryColor = '#4b5563'; shadowedColor = '#1f2937'; highlightColor = '#9ca3af';
      style = 'EMPTY_COBBLE'; break;
    case 'BEDROCK':
      primaryColor = '#1e293b'; shadowedColor = '#0f172a'; highlightColor = '#3b82f6';
      style = 'EMPTY_COBBLE'; break;
    case 'PIPE_TOP_L':
    case 'PIPE_TOP_R':
    case 'PIPE_BODY_L':
    case 'PIPE_BODY_R':
      primaryColor = '#2d8d2d'; shadowedColor = '#1a5d1a'; highlightColor = '#1f6e1f';
      style = 'PIPE'; break;
    case 'OBSIDIAN':
      primaryColor = '#3b0764'; shadowedColor = '#1e1b4b'; highlightColor = '#581c87';
      style = 'OBSIDIAN_NETHER'; break;
    case 'NETHERRACK':
      primaryColor = '#7f1d1d'; shadowedColor = '#450a0a'; highlightColor = '#991b1b';
      style = 'OBSIDIAN_NETHER'; break;
    case 'LAVA':
      primaryColor = '#ea580c'; shadowedColor = '#c2410c'; highlightColor = '#f97316';
      style = 'LAVA'; break;
    case 'WATER':
      primaryColor = '#2563eb'; shadowedColor = '#1e40af'; highlightColor = '#3b82f6';
      style = 'WATER'; break;
    case 'SAND':
      primaryColor = '#e2c88f'; shadowedColor = '#c4a86a'; highlightColor = '#f0dfae';
      style = 'SAND'; break;
    case 'ICE':
      primaryColor = '#a5d8f3'; shadowedColor = '#74a9cf'; highlightColor = '#d3ecfb';
      style = 'ICE'; break;
    case 'LOG':
      primaryColor = '#6b4423'; shadowedColor = '#4a2f16'; highlightColor = '#8b5a2b';
      style = 'LOG'; break;
    case 'LEAVES':
      primaryColor = '#2f7a1f'; shadowedColor = '#1f5a13'; highlightColor = '#4a9c2f';
      style = 'LEAVES'; break;
    case 'PLANKS':
      primaryColor = '#b08b54'; shadowedColor = '#8a6b3f'; highlightColor = '#c9a76c';
      style = 'PLANKS'; break;
    case 'GLASS':
      primaryColor = '#bfe6f2'; shadowedColor = '#8fc4d4'; highlightColor = '#e6f7fb';
      style = 'GLASS'; break;
    case 'GLOWSTONE':
      primaryColor = '#f5d97a'; shadowedColor = '#c9a94b'; highlightColor = '#fff3c4';
      style = 'GLOWSTONE'; break;
    case 'PRISMARINE':
      primaryColor = '#2e8b84'; shadowedColor = '#1c605c'; highlightColor = '#45b3aa';
      style = 'PRISMARINE'; break;
    case 'END_STONE':
      primaryColor = '#dcd9a0'; shadowedColor = '#b0ac7a'; highlightColor = '#eeebc6';
      style = 'END_STONE'; break;
    case 'FLAG_POLE':
      primaryColor = '#737373'; shadowedColor = '#404040'; highlightColor = '#a3a3a3';
      style = 'NONE'; break;
    case 'FLAG':
      primaryColor = '#ef4444'; shadowedColor = '#991b1b'; highlightColor = '#f56565';
      style = 'NONE'; break;
    case 'END_PORTAL':
      primaryColor = '#a21caf'; shadowedColor = '#4a044e'; highlightColor = '#d946ef';
      style = 'NONE'; break;
    case 'MOVING_PLATFORM':
      primaryColor = '#8b5a2b'; shadowedColor = '#5c3a17'; highlightColor = '#b0763c';
      style = 'PLATFORM'; break;
  }

  // Transparent-ish blocks (glass, water) use a lighter bevel.
  if (type === 'GLASS') bevel = false;

  ctx.save();

  ctx.fillStyle = primaryColor;
  ctx.fillRect(bx, by, size, size);

  if (bevel) {
    ctx.fillStyle = shadowedColor;
    ctx.fillRect(bx, by + size - 4, size, 4);
    ctx.fillRect(bx + size - 4, by, 4, size);
    ctx.fillStyle = highlightColor;
    ctx.fillRect(bx, by, size, 4);
    ctx.fillRect(bx, by, 4, size);
  }

  const s = size;
  switch (style) {
    case 'GRASS_STEM':
      ctx.fillStyle = '#49a031'; ctx.fillRect(bx, by, s, 9);
      ctx.fillStyle = '#3e8a2a'; ctx.fillRect(bx, by + 9, s, 2);
      ctx.fillStyle = '#1e5a14';
      ctx.fillRect(bx + 4, by + 9, 3, 4);
      ctx.fillRect(bx + 16, by + 9, 4, 3);
      ctx.fillRect(bx + 26, by + 9, 3, 5);
      break;
    case 'DIRT_GRID':
      ctx.fillStyle = '#5d4037';
      ctx.fillRect(bx + 6, by + 8, 3, 3);
      ctx.fillRect(bx + 18, by + 22, 3, 3);
      ctx.fillRect(bx + 24, by + 12, 4, 4);
      break;
    case 'STONE_CRACK':
      ctx.fillStyle = '#292524';
      ctx.fillRect(bx + 2, by + 8, 14, 2);
      ctx.fillRect(bx + 12, by + 10, 2, 8);
      ctx.fillRect(bx + 14, by + 18, 14, 2);
      break;
    case 'COAL':
      ctx.fillStyle = '#1c1917';
      ctx.fillRect(bx + 4, by + 4, 6, 6);
      ctx.fillRect(bx + 18, by + 16, 8, 6);
      ctx.fillRect(bx + 8, by + 22, 4, 5);
      break;
    case 'DIAMOND':
      ctx.fillStyle = '#67e8f9';
      ctx.fillRect(bx + 5, by + 5, 7, 7);
      ctx.fillRect(bx + 18, by + 14, 8, 8);
      ctx.fillRect(bx + 8, by + 21, 5, 5);
      ctx.fillStyle = '#a5f3fc';
      ctx.fillRect(bx + 7, by + 7, 3, 3);
      ctx.fillRect(bx + 20, by + 16, 3, 3);
      break;
    case 'GOLD':
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(bx + 5, by + 6, 7, 6);
      ctx.fillRect(bx + 18, by + 15, 8, 7);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(bx + 7, by + 8, 3, 3);
      break;
    case 'BRICK_LINES':
      ctx.fillStyle = '#522517';
      ctx.fillRect(bx, by + 10, s, 2);
      ctx.fillRect(bx, by + 20, s, 2);
      ctx.fillRect(bx + 10, by, 2, 10);
      ctx.fillRect(bx + 22, by + 10, 2, 10);
      ctx.fillRect(bx + 14, by + 20, 2, 10);
      break;
    case 'LUCKY_OR_GOLD':
      ctx.fillStyle = '#78350f';
      ctx.fillRect(bx + 14, by + 22, 4, 4);
      ctx.fillRect(bx + 14, by + 14, 4, 4);
      ctx.fillRect(bx + 14, by + 8, 10, 4);
      ctx.fillRect(bx + 20, by + 12, 4, 3);
      ctx.fillRect(bx + 8, by + 8, 8, 4);
      ctx.fillStyle = '#ca8a04';
      ctx.fillRect(bx + 3, by + 3, 3, 3);
      ctx.fillRect(bx + s - 6, by + 3, 3, 3);
      ctx.fillRect(bx + 3, by + s - 6, 3, 3);
      ctx.fillRect(bx + s - 6, by + s - 6, 3, 3);
      break;
    case 'EMPTY_COBBLE':
      ctx.fillStyle = '#111827';
      ctx.fillRect(bx + 4, by + 4, 4, 4);
      ctx.fillRect(bx + 20, by + 20, 5, 5);
      ctx.fillRect(bx + 12, by + 14, 4, 4);
      break;
    case 'PIPE':
      ctx.fillStyle = '#4ade80'; ctx.fillRect(bx + 4, by, 4, s);
      ctx.fillStyle = '#14532d'; ctx.fillRect(bx + s - 8, by, 4, s);
      break;
    case 'OBSIDIAN_NETHER':
      ctx.fillStyle = '#581c87';
      ctx.fillRect(bx + 6, by + 6, 2, 2);
      ctx.fillRect(bx + 20, by + 18, 3, 3);
      ctx.fillStyle = '#1e1b4b';
      ctx.fillRect(bx + 14, by + 10, 3, 3);
      break;
    case 'LAVA':
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(bx + 5, by + 7, 9, 4);
      ctx.fillRect(bx + 17, by + 18, 8, 4);
      ctx.fillStyle = '#fed7aa';
      ctx.fillRect(bx + 6, by + 8, 4, 2);
      break;
    case 'WATER':
      ctx.fillStyle = '#60a5fa';
      ctx.fillRect(bx + 3, by + 9, 14, 3);
      ctx.fillRect(bx + 16, by + 20, 12, 3);
      ctx.fillStyle = '#bfdbfe';
      ctx.fillRect(bx + 4, by + 10, 5, 2);
      break;
    case 'SAND':
      ctx.fillStyle = '#c4a86a';
      ctx.fillRect(bx + 5, by + 7, 3, 3);
      ctx.fillRect(bx + 17, by + 15, 4, 3);
      ctx.fillRect(bx + 24, by + 24, 3, 3);
      break;
    case 'ICE':
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(bx + 4, by + 5, 10, 3);
      ctx.fillRect(bx + 16, by + 16, 11, 3);
      ctx.fillRect(bx + 9, by + 25, 12, 3);
      break;
    case 'LOG':
      ctx.fillStyle = '#4a2f16';
      ctx.fillRect(bx + 6, by, 3, s);
      ctx.fillRect(bx + 18, by, 3, s);
      ctx.fillRect(bx + 6, by + 10, 3, s);
      ctx.fillRect(bx + 18, by + 20, 3, s);
      break;
    case 'LEAVES':
      ctx.fillStyle = '#4a9c2f';
      ctx.fillRect(bx + 4, by + 4, 7, 6);
      ctx.fillRect(bx + 18, by + 14, 9, 7);
      ctx.fillRect(bx + 10, by + 23, 6, 5);
      ctx.fillStyle = '#1f5a13';
      ctx.fillRect(bx + 20, by + 4, 5, 5);
      break;
    case 'PLANKS':
      ctx.fillStyle = '#8a6b3f';
      ctx.fillRect(bx, by + 9, s, 2);
      ctx.fillRect(bx, by + 21, s, 2);
      ctx.fillRect(bx + 15, by, 2, 9);
      ctx.fillRect(bx + 8, by + 11, 2, 10);
      break;
    case 'GLASS':
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(bx + 2, by + 2, s - 4, s - 4);
      ctx.strokeStyle = '#e6f7fb';
      ctx.lineWidth = 2;
      ctx.strokeRect(bx + 3, by + 3, s - 6, s - 6);
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fillRect(bx + 6, by + 6, 12, 3);
      break;
    case 'GLOWSTONE':
      ctx.fillStyle = '#fff3c4';
      ctx.fillRect(bx + 6, by + 6, 6, 6);
      ctx.fillRect(bx + 19, by + 15, 7, 7);
      ctx.fillRect(bx + 9, by + 21, 5, 5);
      break;
    case 'PRISMARINE':
      ctx.fillStyle = '#45b3aa';
      ctx.fillRect(bx + 4, by + 5, 9, 4);
      ctx.fillRect(bx + 17, by + 13, 10, 4);
      ctx.fillRect(bx + 8, by + 22, 8, 4);
      break;
    case 'END_STONE':
      ctx.fillStyle = '#b0ac7a';
      ctx.fillRect(bx + 6, by + 6, 4, 4);
      ctx.fillRect(bx + 17, by + 12, 5, 5);
      ctx.fillRect(bx + 9, by + 22, 4, 4);
      break;
    case 'PLATFORM':
      ctx.fillStyle = '#5c3a17';
      ctx.fillRect(bx, by + s - 6, s, 3);
      ctx.fillRect(bx + 6, by + 4, 4, 4);
      ctx.fillRect(bx + 20, by + 4, 4, 4);
      break;
  }

  ctx.restore();
}
