/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Persistent progression: unlocked stages, best scores, best ranks and settings.
 */

import { Rank, RunStats, StageName } from './types';

export interface StageRecord {
  bestScore: number;
  bestCoins: number;
  bestRank: Rank;
  cleared: boolean;
  /** Best completion time in seconds (0 = never). */
  bestTime: number;
}

export interface Settings {
  sfxVolume: number;
  musicVolume: number;
  showCombo: boolean;
  reducedMotion: boolean;
}

export interface SaveData {
  version: number;
  records: Record<string, StageRecord>;
  unlocked: number;
  settings: Settings;
}

const KEY = 'super_craft_bros_save_v2';

export const DEFAULT_SETTINGS: Settings = {
  sfxVolume: 0.7,
  musicVolume: 0.45,
  showCombo: true,
  reducedMotion: false
};

export function emptyRecord(): StageRecord {
  return { bestScore: 0, bestCoins: 0, bestRank: 'C', cleared: false, bestTime: 0 };
}

export function loadSave(): SaveData {
  if (typeof localStorage === 'undefined') {
    return { version: 2, records: {}, unlocked: 1, settings: { ...DEFAULT_SETTINGS } };
  }
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) {
      return { version: 2, records: {}, unlocked: 1, settings: { ...DEFAULT_SETTINGS } };
    }
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      version: 2,
      records: parsed.records ?? {},
      unlocked: parsed.unlocked ?? 1,
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) }
    };
  } catch {
    return { version: 2, records: {}, unlocked: 1, settings: { ...DEFAULT_SETTINGS } };
  }
}

export function saveSave(data: SaveData) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // Storage may be unavailable (private mode); the game still works in-memory.
  }
}

/**
 * Compute the stage rating.
 *
 * The rating rewards: score, coin collection, speed, no-damage play,
 * secret discovery and combo mastery.
 */
export function computeRank(
  stats: RunStats,
  score: number,
  parTime: number,
  totalCoins: number
): { rank: Rank; breakdown: { label: string; value: string; points: number }[]; total: number } {
  const coinRatio = totalCoins > 0 ? Math.min(1, stats.coins / totalCoins) : 1;
  const coinPts = Math.round(coinRatio * 30);

  const timeRatio = parTime > 0 ? Math.min(1, parTime / Math.max(1, stats.time)) : 1;
  const timePts = Math.round(timeRatio * 25);

  // Taking damage should sting but not zero out the run.
  const noDamagePts =
    stats.damageTaken === 0 ? 20 :
    stats.damageTaken === 1 ? 14 :
    stats.damageTaken === 2 ? 9 :
    stats.damageTaken <= 4 ? 4 : 0;

  const secretPts = stats.secretsFound > 0 ? 15 : 0;

  const comboPts = Math.min(10, stats.maxCombo);

  const total = coinPts + timePts + noDamagePts + secretPts + comboPts;

  // Thresholds are tuned so that a clean, efficient, secret-finding run reaches S,
  // a solid run lands on A/B, and a sloppy run lands on C.
  let rank: Rank = 'C';
  if (total >= 82) rank = 'S';
  else if (total >= 66) rank = 'A';
  else if (total >= 48) rank = 'B';

  const breakdown = [
    { label: '金币收集', value: `${stats.coins}/${totalCoins}`, points: coinPts },
    { label: '通关用时', value: `${stats.time.toFixed(1)}s / ${parTime}s`, points: timePts },
    { label: '无伤程度', value: stats.damageTaken === 0 ? '完美无伤' : `受击 ${stats.damageTaken} 次`, points: noDamagePts },
    { label: '秘密区域', value: stats.secretsFound > 0 ? '已发现' : '未发现', points: secretPts },
    { label: '最高连击', value: `x${stats.maxCombo}`, points: comboPts }
  ];

  return { rank, breakdown, total };
}

const RANK_ORDER: Rank[] = ['C', 'B', 'A', 'S'];

export function rankIsBetter(a: Rank, b: Rank): boolean {
  return RANK_ORDER.indexOf(a) > RANK_ORDER.indexOf(b);
}

/** Merge a run result into the save file and return the updated copy. */
export function applyRunResult(
  save: SaveData,
  stage: StageName,
  score: number,
  coins: number,
  stats: RunStats,
  rank: Rank,
  parTime: number,
  totalCoins: number
): SaveData {
  const next: SaveData = {
    ...save,
    records: { ...save.records },
    settings: { ...save.settings }
  };

  const prev = next.records[stage] ?? emptyRecord();
  const record: StageRecord = {
    bestScore: Math.max(prev.bestScore, score),
    bestCoins: Math.max(prev.bestCoins, coins),
    bestRank: rankIsBetter(rank, prev.bestRank) ? rank : prev.bestRank,
    cleared: true,
    bestTime: prev.bestTime === 0 ? stats.time : Math.min(prev.bestTime, stats.time)
  };
  next.records[stage] = record;

  // Unlocking: clearing stage N unlocks stage N+1 in the handcrafted sequence.
  const order: StageName[] = ['1-1', '1-2', '1-3', '1-4', '1-5', '1-6', '1-7', '1-8'];
  const idx = order.indexOf(stage);
  if (idx >= 0) {
    next.unlocked = Math.max(next.unlocked, Math.min(order.length, idx + 2));
  } else {
    // Generated stages unlock everything (they are opt-in modes anyway).
    next.unlocked = Math.max(next.unlocked, 8);
  }

  void parTime;
  void totalCoins;
  return next;
}
