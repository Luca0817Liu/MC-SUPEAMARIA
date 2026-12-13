/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import { RotateCcw, Home, Award, ArrowRight, Skull, Trophy, Target, Zap, Timer } from 'lucide-react';
import { Rank, RunStats, StageName } from '../types';
import { audio } from '../utils/audio';

interface GameOverMenuProps {
  status: 'GAMEOVER' | 'VICTORY';
  score: number;
  coins: number;
  clearedStage: StageName;
  highscore: number;
  globalHighscore: number;
  isNewHighscore: boolean;
  stats: RunStats;
  result: {
    rank: Rank;
    breakdown: { label: string; value: string; points: number }[];
    total: number;
    isNewBest: boolean;
  } | null;
  onRestart: () => void;
  onNextLevel?: () => void;
  onHome: () => void;
}

const RANK_STYLE: Record<Rank, { ring: string; text: string; label: string }> = {
  S: { ring: 'border-yellow-400', text: 'text-yellow-300', label: '完美表现!' },
  A: { ring: 'border-emerald-400', text: 'text-emerald-300', label: '出色!' },
  B: { ring: 'border-sky-400', text: 'text-sky-300', label: '不错!' },
  C: { ring: 'border-zinc-500', text: 'text-zinc-300', label: '继续加油!' }
};

export default function GameOverMenu({
  status, score, coins, clearedStage, highscore, globalHighscore,
  isNewHighscore, stats, result, onRestart, onNextLevel, onHome
}: GameOverMenuProps) {
  const [scrollSpeed, setScrollSpeed] = useState<'paused' | 'slow' | 'normal' | 'fast'>('slow');
  const [displayedText, setDisplayedText] = useState('');

  useEffect(() => {
    audio.startMusic(status === 'GAMEOVER' ? 'GAMEOVER' : 'VICTORY');
    return () => { audio.stopMusic(); };
  }, [status]);

  const selectedQuote = useMemo(() => {
    if (status === 'GAMEOVER') {
      const deathQuotes = [
        "你被苦力怕近身，原地炸裂了！💣",
        "小心脚底下空岛悬崖！不要踩空。🍃",
        "有些僵尸会在你落地瞬间突然袭击！🚨",
        "海龟的外壳虽然能踢飞，但反弹也会打死自己！🐢",
        "你成为了村民口中另一个冒险失败的故事。"
      ];
      return deathQuotes[Math.floor(Math.random() * deathQuotes.length)];
    }
    if (clearedStage === '1-4' || clearedStage === '1-8') {
      const victoryQuotes = [
        "不可思议！你成功击杀了末影巨龙，解救了方块蘑菇世界！🏆👑",
        "完美的像素跳跃操作，成为了这片像素大陆的终极救世主！🎒"
      ];
      return victoryQuotes[Math.floor(Math.random() * victoryQuotes.length)];
    }
    const regularVictoryQuotes = [
      "太厉害了！成功插旗完成本关，继续挑战下一个世界吧！✨",
      "勇往直前！下一关正等待着你高超的手艺与非凡的勇气！🔥"
    ];
    return regularVictoryQuotes[Math.floor(Math.random() * regularVictoryQuotes.length)];
  }, [status, clearedStage]);

  useEffect(() => {
    let active = true;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let currentCharIndex = 0;
    setDisplayedText('');

    function typeNextChar() {
      if (!active) return;
      const chars = Array.from(selectedQuote);
      if (currentCharIndex < chars.length) {
        const nextChar = chars[currentCharIndex];
        setDisplayedText(chars.slice(0, currentCharIndex + 1).join(''));
        currentCharIndex++;
        if (nextChar !== ' ' && nextChar !== '　') audio.playSFX('CLICK');
        timerId = setTimeout(typeNextChar, 100);
      }
    }
    timerId = setTimeout(typeNextChar, 100);
    return () => {
      active = false;
      if (timerId) clearTimeout(timerId);
    };
  }, [selectedQuote]);

  const triggerAction = (action: () => void) => {
    audio.playSFX('POWER_UP');
    action();
  };

  const rank = result?.rank;
  const rankStyle = rank ? RANK_STYLE[rank] : null;

  return (
    <div className="absolute inset-0 z-40 bg-[#7299ff]/85 flex items-center justify-center p-2 sm:p-4 overflow-y-auto font-sans">
      <div className="w-full max-w-md bg-[#3d3d3d] border-4 sm:border-8 border-white p-4 sm:p-8 shadow-[6px_6px_0px_0px_rgba(0,0,0,0.5)] sm:shadow-[12px_12px_0px_0px_rgba(0,0,0,0.5)] text-center relative overflow-hidden my-2">

        <div className="absolute top-0 left-0 right-0 h-2 bg-gradient-to-r from-[#ff3333] via-[#ffd700] to-[#4caf50]"></div>

        {/* Tips ticker */}
        <div id="retro_hints_ticker" className="mt-2 mb-4 bg-black/40 border-b border-white/10 p-1.5 flex items-center gap-2 overflow-hidden relative text-left">
          <span className="bg-[#ff3333] px-1.5 py-0.5 text-[7px] font-retro text-white border border-white/30 z-10 shrink-0 font-bold shadow-[1px_1px_0_rgba(0,0,0,0.3)] animate-pulse">
            TIPS
          </span>
          <div className="flex-1 overflow-hidden relative h-4">
            <div
              className="animate-marquee font-retro text-[8px] text-[#ffd700] absolute inset-y-0 flex items-center"
              style={{
                '--marquee-duration': scrollSpeed === 'slow' ? '45s' : scrollSpeed === 'normal' ? '25s' : '15s',
                animationPlayState: scrollSpeed === 'paused' ? 'paused' : 'running',
              } as React.CSSProperties}
            >
              <span className="mr-8">💡 [秘籍] 长按跳跃键可以跳得更高，落地前提前按会自动起跳（跳跃缓冲）。</span>
              <span className="mr-8">🔥 [秘籍] 火焰形态受击会退化但不会丢失火力，末影龙依然可以击败！</span>
              <span className="mr-8">⚡ [秘籍] 连续踩踏敌人可累积 COMBO 倍率，最高 x5，空接连踩还有额外加成。</span>
              <span className="mr-8">🏁 [秘籍] 沿途的检查点旗子会记录进度，死亡后从最近的旗子复活。</span>
              <span className="mr-8">💎 [秘籍] 站在发光的绿色管道上按 ↓ 键，可以进入隐藏的密室。</span>
            </div>
          </div>
          <div className="flex gap-1 shrink-0 z-10 pl-1 border-l border-white/20">
            {(['paused', 'slow', 'normal', 'fast'] as const).map((spd) => {
              const labels = { paused: '||', slow: 'S', normal: 'M', fast: 'F' };
              const isSelected = scrollSpeed === spd;
              return (
                <button
                  key={spd}
                  onClick={() => setScrollSpeed(spd)}
                  className={`w-3.5 h-3.5 text-[7px] font-retro flex items-center justify-center border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#ffd700] text-black border-white font-bold'
                      : 'bg-zinc-800 text-gray-400 border-zinc-700 hover:text-white'
                  }`}
                  title={`${spd.toUpperCase()} Speed`}
                >
                  {labels[spd]}
                </button>
              );
            })}
          </div>
        </div>

        {/* Header */}
        <div className="mb-6">
          {status === 'GAMEOVER' ? (
            <div className="flex flex-col items-center">
              <div className="w-16 h-16 bg-[#ff3333]/20 border-4 border-white flex items-center justify-center mb-3 text-red-500 animate-pulse shadow-[2px_2px_0_rgba(0,0,0,0.3)]">
                <Skull className="w-10 h-10 text-red-400" />
              </div>
              <span className="block font-retro text-xl sm:text-2xl text-red-500 tracking-wider drop-shadow-[2px_2px_0_#000] font-bold">
                GAME OVER
              </span>
              <span className="block text-[10px] font-retro text-gray-300 mt-1">
                你失败了，请大侠重新来过
              </span>
            </div>
          ) : (
            <div className="flex flex-col items-center">
              <div className="w-16 h-16 bg-[#ffd700]/20 border-4 border-white flex items-center justify-center mb-3 text-[#ffd700] animate-bounce shadow-[2px_2px_0_rgba(0,0,0,0.3)]">
                <Trophy className="w-10 h-10 text-yellow-400" />
              </div>
              <span className="block font-retro text-xl sm:text-2xl text-[#4caf50] tracking-wider drop-shadow-[2px_2px_0_#000] font-bold">
                STAGE CLEARED!
              </span>
              <span className="block text-[10px] font-retro text-[#ffd700] mt-1 animate-pulse drop-shadow-[1px_1px_0_rgba(0,0,0,0.4)]">
                ★ 通关达成，凯旋归来 ★
              </span>
            </div>
          )}
        </div>

        {isNewHighscore && (
          <div className="mb-4 inline-flex items-center gap-1.5 py-1 px-4 bg-orange-600 border-2 border-white text-white font-retro text-[9px] animate-[bounce_2s_infinite] shadow-[4px_4px_0_rgba(0,0,0,0.3)] font-bold">
            <Award className="w-3.5 h-3.5 animate-[pulse_1s_infinite]" />
            <span>🎉 全新高分纪录 NEW HIGHSCORE!</span>
          </div>
        )}

        {/* Rating badge */}
        {status === 'VICTORY' && rank && rankStyle && (
          <div className={`mb-4 mx-auto w-24 h-24 border-4 ${rankStyle.ring} bg-black/40 flex flex-col items-center justify-center`}>
            <span className={`font-retro text-4xl ${rankStyle.text} drop-shadow-[2px_2px_0_#000]`}>{rank}</span>
            <span className="font-retro text-[7px] text-gray-300 mt-1">{rankStyle.label}</span>
          </div>
        )}

        {/* Stats Panel */}
        <div className="bg-black/30 border border-white/20 p-3 sm:p-4 text-left grid grid-cols-2 gap-y-2 sm:gap-y-3 gap-x-4 mb-4 sm:mb-6">
          <div>
            <span className="text-[9px] sm:text-[10px] font-retro text-gray-400 block">CURRENT WORLD</span>
            <span className="text-xs sm:text-sm font-bold text-white font-mono flex items-center gap-1">
              <span>Stage {clearedStage}</span>
            </span>
          </div>

          <div>
            <span className="text-[9px] sm:text-[10px] font-retro text-gray-400 block">COINS COLLECTED</span>
            <div className="flex items-center gap-1 sm:gap-1.5 mt-0.5">
              <div className="w-3.5 h-3.5 sm:w-4 sm:h-4 bg-[#ffd700] border border-[#b8860b] shadow-[inset_-1px_-1px_0_#daa520] shrink-0"></div>
              <span className="text-xs sm:text-sm font-bold text-[#ffd700] font-mono leading-none">
                {coins} Coins
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <Timer className="w-3.5 h-3.5 text-cyan-300" />
            <span className="text-[9px] sm:text-[10px] font-retro text-gray-400">用时 {stats.time.toFixed(1)}s</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-pink-300" />
            <span className="text-[9px] sm:text-[10px] font-retro text-gray-400">最高连击 x{stats.maxCombo}</span>
          </div>

          <div className="col-span-2 border-t border-white/10 pt-1.5 sm:pt-2">
            <div className="flex justify-between items-center">
              <div>
                <span className="text-[9px] sm:text-[10px] font-retro text-gray-400 block">
                  {status === 'VICTORY' ? 'FINAL SCORE 最终得分' : 'TOTAL SCORE'}
                </span>
                <span className="text-xl sm:text-3xl font-retro text-[#38bdf8] block font-bold drop-shadow-[2px_2px_0_rgba(0,0,0,0.8)]">
                  {score.toString().padStart(6, '0')}
                </span>
              </div>
              <div className="text-right">
                <span className="text-[9px] sm:text-[10px] font-retro text-gray-400 block">BEST HIGHSCORE</span>
                <span className="text-xs sm:text-sm font-retro text-[#ffd700] block font-bold">
                  {highscore.toString().padStart(6, '0')}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Rating breakdown */}
        {status === 'VICTORY' && result && (
          <div className="bg-black/25 border border-white/15 p-3 text-left mb-4">
            <span className="font-retro text-[9px] text-[#f3ad2e] flex items-center gap-1 mb-2">
              <Target className="w-3 h-3" /> 评级明细 SCORE BREAKDOWN
            </span>
            <div className="space-y-1">
              {result.breakdown.map((row) => (
                <div key={row.label} className="flex justify-between items-center text-[10px]">
                  <span className="text-gray-300">{row.label}</span>
                  <span className="font-mono text-gray-400">{row.value}</span>
                  <span className="font-retro text-[#7dd3fc] w-10 text-right">+{row.points}</span>
                </div>
              ))}
              <div className="flex justify-between items-center border-t border-white/10 pt-1 mt-1 text-[10px]">
                <span className="font-retro text-gray-400">TOTAL</span>
                <span className="font-retro text-[#ffd700]">{result.total} / 100</span>
              </div>
            </div>
          </div>
        )}

        <p className="text-[11px] sm:text-xs text-gray-300 font-mono text-center italic mb-5 sm:mb-8 border-l-2 border-white/30 pl-2 leading-relaxed min-h-[2rem]">
          {displayedText || '\u00a0'}
        </p>

        {/* Actions */}
        <div className="flex flex-col gap-3">
          {status === 'VICTORY' && onNextLevel && clearedStage !== '1-8' && (
            <button
              onClick={() => triggerAction(onNextLevel)}
              className="w-full py-3 bg-[#4caf50] hover:bg-[#43a047] border-4 border-white text-white font-retro text-xs tracking-wider flex items-center justify-center gap-2 active:translate-y-0.5 shadow-[4px_4px_0_rgba(0,0,0,0.4)] cursor-pointer"
            >
              <ArrowRight className="w-4 h-4 text-white" />
              <span>挑战下一关 NEXT STAGE</span>
            </button>
          )}

          <button
            onClick={() => triggerAction(onRestart)}
            className="w-full py-3 bg-[#38bdf8] hover:bg-[#0ea5e9] border-4 border-white text-white font-retro text-xs tracking-wider flex items-center justify-center gap-2 active:translate-y-0.5 shadow-[4px_4px_0_rgba(0,0,0,0.4)] cursor-pointer"
          >
            <RotateCcw className="w-4 h-4 text-white" />
            <span>重新挑战 PLAY AGAIN</span>
          </button>

          <button
            onClick={() => triggerAction(onHome)}
            className="w-full py-3 bg-[#585860] hover:bg-[#484850] border-4 border-white text-white font-retro text-xs tracking-wider flex items-center justify-center gap-2 active:translate-y-0.5 shadow-[4px_4px_0_rgba(0,0,0,0.4)] cursor-pointer"
          >
            <Home className="w-4 h-4 text-white" />
            <span>返回游戏大厅 MENU</span>
          </button>
        </div>
      </div>
    </div>
  );
}
