/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Volume2, VolumeX, Play, Info, Layers, Lock, Settings as SettingsIcon,
  Calendar, Infinity as InfinityIcon, Swords, Trophy
} from 'lucide-react';
import { ModeConfig, Rank, StageName } from '../types';
import { audio } from '../utils/audio';
import { SaveData, Settings } from '../progress';
import { LEVELS, STAGE_ORDER } from '../levels';

interface MainMenuProps {
  onStartGame: (stage: StageName, mode: ModeConfig) => void;
  highscore: number;
  globalHighscore: number;
  isMuted: boolean;
  onToggleMute: () => void;
  save: SaveData;
  onSettingsChange: (patch: Partial<Settings>) => void;
  modes: Record<string, ModeConfig>;
}

const STAGE_META: Record<string, { icon: string; bg: string; border: string }> = {
  '1-1': { icon: '🌱', bg: 'bg-emerald-950/80', border: 'border-emerald-500' },
  '1-2': { icon: '⛏️', bg: 'bg-slate-900/80', border: 'border-slate-500' },
  '1-3': { icon: '☁️', bg: 'bg-sky-950/80', border: 'border-sky-400' },
  '1-4': { icon: '🔥', bg: 'bg-red-950/80', border: 'border-red-600' },
  '1-5': { icon: '🍄', bg: 'bg-purple-950/80', border: 'border-purple-500' },
  '1-6': { icon: '🌊', bg: 'bg-cyan-950/80', border: 'border-cyan-500' },
  '1-7': { icon: '🏜️', bg: 'bg-amber-950/80', border: 'border-amber-500' },
  '1-8': { icon: '🐉', bg: 'bg-fuchsia-950/80', border: 'border-fuchsia-500' }
};

const RANK_COLOR: Record<Rank, string> = {
  S: 'text-yellow-300', A: 'text-emerald-300', B: 'text-sky-300', C: 'text-zinc-400'
};

export default function MainMenu({
  onStartGame, highscore, globalHighscore, isMuted, onToggleMute,
  save, onSettingsChange, modes
}: MainMenuProps) {
  const [selectedStage, setSelectedStage] = useState<StageName>('1-1');
  const [selectedMode, setSelectedMode] = useState<ModeConfig>(modes.NORMAL);
  const [showTutorial, setShowTutorial] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const unlockedCount = Math.max(1, Math.min(STAGE_ORDER.length, save.unlocked));

  const isStageLocked = (stage: StageName): boolean => {
    const idx = STAGE_ORDER.indexOf(stage);
    return idx >= unlockedCount;
  };

  const handleStart = useCallback(() => {
    audio.playSFX('POWER_UP');
    onStartGame(selectedStage, selectedMode);
  }, [selectedStage, selectedMode, onStartGame]);

  const startGenerated = (stage: StageName) => {
    audio.playSFX('POWER_UP');
    onStartGame(stage, stage === 'ENDLESS' ? modes.ENDLESS : modes.NORMAL);
  };

  // --- Keyboard navigation -------------------------------------------------
  // Space / Enter starts the game. Arrow keys move the stage / mode selection.
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      // Ignore key presses aimed at a focused button/input so that Space and
      // Enter still activate the focused control natively.
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isFormControl = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.code === 'Escape') {
        if (showTutorial || showSettings) {
          setShowTutorial(false);
          setShowSettings(false);
          e.preventDefault();
        }
        return;
      }

      if (isFormControl) return;

      const panelsOpen = showTutorial || showSettings;

      switch (e.code) {
        case 'Space':
        case 'Enter': {
          // Let a focused button handle its own activation.
          if (tag === 'BUTTON') return;
          e.preventDefault();
          if (panelsOpen) return; // don't start the game while reading a panel
          handleStart();
          break;
        }
        case 'ArrowLeft':
        case 'KeyA': {
          e.preventDefault();
          if (panelsOpen) return;
          const cur = STAGE_ORDER.indexOf(selectedStage);
          for (let i = cur - 1; i >= 0; i--) {
            if (!isStageLocked(STAGE_ORDER[i])) {
              audio.playSFX('STOMP');
              setSelectedStage(STAGE_ORDER[i]);
              break;
            }
          }
          break;
        }
        case 'ArrowRight':
        case 'KeyD': {
          e.preventDefault();
          if (panelsOpen) return;
          const cur = STAGE_ORDER.indexOf(selectedStage);
          for (let i = cur + 1; i < STAGE_ORDER.length; i++) {
            if (!isStageLocked(STAGE_ORDER[i])) {
              audio.playSFX('STOMP');
              setSelectedStage(STAGE_ORDER[i]);
              break;
            }
          }
          break;
        }
        case 'ArrowUp':
        case 'KeyW': {
          e.preventDefault();
          if (panelsOpen) return;
          const keys = Object.keys(modes) as (keyof typeof modes)[];
          const cur = keys.indexOf(selectedMode.id as keyof typeof modes);
          const next = keys[(cur - 1 + keys.length) % keys.length];
          audio.playSFX('STOMP');
          setSelectedMode(modes[next]);
          break;
        }
        case 'ArrowDown':
        case 'KeyS': {
          e.preventDefault();
          if (panelsOpen) return;
          const keys = Object.keys(modes) as (keyof typeof modes)[];
          const cur = keys.indexOf(selectedMode.id as keyof typeof modes);
          const next = keys[(cur + 1) % keys.length];
          audio.playSFX('STOMP');
          setSelectedMode(modes[next]);
          break;
        }
        case 'KeyT':
          e.preventDefault();
          setShowTutorial(t => !t);
          setShowSettings(false);
          break;
        case 'KeyM':
          e.preventDefault();
          onToggleMute();
          break;
      }
    };

    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [selectedStage, selectedMode, showTutorial, showSettings, handleStart, modes, unlockedCount, onToggleMute]);

  // Keep the selected stage button in view when navigating with the keyboard.
  const selectedRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [selectedStage, selectedMode]);

  return (
    <div className="relative w-full min-h-screen bg-[#7299ff] flex flex-col items-center p-2 sm:p-4 font-sans">
      {/* Sky decorations */}
      <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
        <div className="absolute top-16 left-12 w-32 h-10 bg-white/80 shadow-[12px_0_0_0_#fff,24px_0_0_0_#fff,0_12px_0_0_#fff,12px_12px_0_0_#fff] opacity-90"></div>
        <div className="absolute top-44 right-20 w-48 h-14 bg-white/80 shadow-[16px_0_0_0_#fff,32px_0_0_0_#fff,16px_16px_0_0_#fff] opacity-90 hidden sm:block"></div>
        <div className="absolute bottom-32 left-1/3 w-28 h-8 bg-white/40 shadow-[12px_0_0_0_rgba(255,255,255,0.4),0_12px_0_0_rgba(255,255,255,0.4)] opacity-50 block md:hidden"></div>
        <div className="absolute top-24 right-1/4 w-4 h-4 bg-[#ffd700] border-2 border-[#b8860b] shadow-[inset_-2px_-2px_0_#daa520] animate-bounce"></div>
        <div className="absolute bottom-48 left-20 w-4 h-4 bg-[#ffd700] border-2 border-[#b8860b] shadow-[inset_-2px_-2px_0_#daa520] animate-[bounce_3s_infinite]"></div>
      </div>

      <div className="relative z-10 w-full max-w-4xl my-auto bg-[#3d3d3d]/95 border-2 sm:border-4 border-white/80 p-4 sm:p-8 shadow-[6px_6px_0px_0px_rgba(0,0,0,0.5)] sm:shadow-[12px_12px_0px_0px_rgba(0,0,0,0.5)] flex flex-col items-center shrink-0">

        {/* Top bar */}
        <div className="w-full flex justify-between items-center mb-6 border-b-4 border-white/20 pb-4">
          <div className="flex items-center gap-4 flex-wrap">
            <span className="flex items-center gap-1.5 text-[#f1f5f9] font-retro text-[10px] sm:text-xs tracking-wider">
              <Trophy className="w-3.5 h-3.5 text-[#ffd700]" />
              BEST:
              <span className="text-[#ffd700] font-retro text-[12px] sm:text-sm drop-shadow-[2px_2px_0_rgba(0,0,0,0.5)]">
                {globalHighscore.toString().padStart(6, '0')}
              </span>
            </span>
          </div>

          <div className="flex gap-2">
            <button
              id="tutorial_btn"
              onClick={() => { audio.playSFX('COIN'); setShowTutorial(!showTutorial); setShowSettings(false); }}
              className="px-3 py-1.5 bg-white/10 hover:bg-white/20 border-2 border-white/50 text-xs font-bold text-white flex items-center gap-1 shadow-[2px_2px_0px_0px_rgba(0,0,0,0.5)] active:translate-y-0.5 transition-all cursor-pointer"
            >
              <Info className="w-3.5 h-3.5" />
              <span>{showTutorial ? "返回" : "玩前必看"}</span>
            </button>
            <button
              id="settings_btn"
              onClick={() => { audio.playSFX('COIN'); setShowSettings(!showSettings); setShowTutorial(false); }}
              className="px-3 py-1.5 bg-white/10 hover:bg-white/20 border-2 border-white/50 text-xs font-bold text-white flex items-center gap-1 shadow-[2px_2px_0px_0px_rgba(0,0,0,0.5)] active:translate-y-0.5 transition-all cursor-pointer"
            >
              <SettingsIcon className="w-3.5 h-3.5" />
              <span>{showSettings ? "返回" : "设置"}</span>
            </button>
            <button
              id="mute_btn"
              onClick={onToggleMute}
              className={`p-1.5 border-2 border-white/50 shadow-[2px_2px_0px_0px_rgba(0,0,0,0.5)] active:translate-y-0.5 cursor-pointer ${
                isMuted ? 'bg-red-600 hover:bg-red-500' : 'bg-green-600 hover:bg-green-500'
              } text-white`}
              title={isMuted ? "Unmute" : "Mute"}
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Title */}
        <div className="flex flex-col items-center justify-center text-center mb-6 sm:mb-8 relative">
          <div className="relative animate-[bounce_4s_infinite]">
            <span className="block font-retro text-2xl sm:text-4xl md:text-5xl text-[#ff3333] tracking-tight drop-shadow-[2px_2px_0px_#000] sm:drop-shadow-[4px_4px_0px_#000]">
              SUPER CRAFT
            </span>
            <div className="flex items-center justify-center gap-2 mt-1">
              <span className="font-retro text-lg sm:text-2xl md:text-4xl text-[#ffd700] drop-shadow-[2px_2px_0px_#000] sm:drop-shadow-[4px_4px_0px_#000] tracking-wide">
                BROS
              </span>
            </div>
            <span className="mt-2.5 inline-block px-3 py-1 bg-[#4caf50] text-[9px] sm:text-[10px] font-retro text-white border-2 border-white/30 shadow-[3px_3px_0_rgba(0,0,0,0.3)]">
              8 STAGES · ENDLESS · DAILY
            </span>
          </div>
        </div>

        {showTutorial ? (
          /* Tutorial */
          <div className="w-full max-w-2xl bg-[#14151a] border-4 border-[#31323a] p-5 mb-6 text-sm text-gray-300">
            <h3 className="font-retro text-sm text-[#f3ad2e] mb-4 text-center border-b-2 border-[#31323a] pb-2">【操作指令】 Controls</h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
              <div className="bg-[#1c1d24] p-3 border-2 border-slate-700">
                <span className="font-bold text-[#e2e8f0] block mb-2 font-retro text-[10px] text-green-400">⌨️ 电脑键盘</span>
                <ul className="space-y-1.5 text-xs">
                  <li><strong className="text-white">← / →</strong> : 左右移动（带惯性与转身加速）</li>
                  <li><strong className="text-white">↑ / 空格</strong> : 跳跃（<strong>按住跳得更高</strong>，空中可二段跳）</li>
                  <li><strong className="text-white">Shift</strong> : 冲刺（速度大幅提升）</li>
                  <li><strong className="text-white">↓</strong> : 站在管道上进入秘密房间</li>
                  <li><strong className="text-white">X</strong> : 火焰形态发射火球</li>
                  <li><strong className="text-white">P / Esc</strong> : 暂停游戏</li>
                </ul>
              </div>

              <div className="bg-[#1c1d24] p-3 border-2 border-slate-700">
                <span className="font-bold text-[#e2e8f0] block mb-2 font-retro text-[10px] text-cyan-400">📱 手机触屏</span>
                <ul className="space-y-1.5 text-xs">
                  <li>左下：← / → 移动，<strong>↓ 进入管道</strong></li>
                  <li>右下：<strong>JUMP</strong>（长按更高）、<strong>⚡ 冲刺</strong>、<strong>FIRE 火球</strong></li>
                  <li>顶部可开关虚拟按键面板</li>
                </ul>
              </div>
            </div>

            <h3 className="font-retro text-sm text-[#f3ad2e] mb-2 text-center border-b-2 border-[#31323a] pb-2 mt-4">【特色机制】 MC Elements</h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-center text-[11px]">
              <div className="bg-[#241a1a] p-2 border border-red-950">
                <span className="text-xl block">🍄</span>
                <span className="font-bold text-white block">红蘑菇</span>
                <span className="text-gray-400 block">变大并提升容错</span>
              </div>
              <div className="bg-[#1d1f14] p-2 border border-yellow-950">
                <span className="text-xl block">⭐</span>
                <span className="font-bold text-white block">下界之星</span>
                <span className="text-gray-400 block">无敌冲刺 + 反杀</span>
              </div>
              <div className="bg-[#152324] p-2 border border-cyan-950">
                <span className="text-xl block">🌹</span>
                <span className="font-bold text-white block">火焰玫瑰</span>
                <span className="text-gray-400 block">发射火球攻击</span>
              </div>
              <div className="bg-[#142319] p-2 border border-emerald-950">
                <span className="text-xl block">🐉</span>
                <span className="font-bold text-white block">末影神龙</span>
                <span className="text-gray-400 block">可踩头 / 火球破血</span>
              </div>
            </div>

            <h3 className="font-retro text-[10px] text-[#ffd700] mb-2 mt-4 text-center border-b border-[#31323a] pb-2">【新系统】 Combo 连击 · 技巧分 · 评级</h3>
            <p className="text-xs text-gray-300 leading-relaxed text-center">
              连续踩敌人或用火球击杀会累积 <strong>COMBO 连击倍率</strong>（最高 x5），
              空中连续踩踏还有 <strong>AIR CHAIN 加成</strong>。
              通关时会根据 <strong>金币收集 / 用时 / 无伤 / 秘密房间 / 最高连击</strong> 打出
              <strong> S / A / B / C 评级</strong>。
            </p>
          </div>
        ) : showSettings ? (
          /* Settings */
          <div className="w-full max-w-2xl bg-[#14151a] border-4 border-[#31323a] p-5 mb-6 text-sm text-gray-300">
            <h3 className="font-retro text-sm text-[#f3ad2e] mb-4 text-center border-b-2 border-[#31323a] pb-2">【设置】 Settings</h3>

            <div className="space-y-5">
              <div>
                <div className="flex justify-between items-center mb-2">
                  <span className="font-bold text-white text-xs">🔊 音效音量</span>
                  <span className="font-retro text-[10px] text-[#7dd3fc]">{Math.round(save.settings.sfxVolume * 100)}%</span>
                </div>
                <input
                  type="range" min={0} max={100} value={Math.round(save.settings.sfxVolume * 100)}
                  onChange={(e) => onSettingsChange({ sfxVolume: Number(e.target.value) / 100 })}
                  className="w-full accent-[#38bdf8]"
                />
              </div>

              <div>
                <div className="flex justify-between items-center mb-2">
                  <span className="font-bold text-white text-xs">🎵 音乐音量</span>
                  <span className="font-retro text-[10px] text-[#7dd3fc]">{Math.round(save.settings.musicVolume * 100)}%</span>
                </div>
                <input
                  type="range" min={0} max={100} value={Math.round(save.settings.musicVolume * 100)}
                  onChange={(e) => onSettingsChange({ musicVolume: Number(e.target.value) / 100 })}
                  className="w-full accent-[#38bdf8]"
                />
              </div>

              <label className="flex items-center justify-between cursor-pointer">
                <span className="font-bold text-white text-xs">显示连击提示</span>
                <input
                  type="checkbox" checked={save.settings.showCombo}
                  onChange={(e) => onSettingsChange({ showCombo: e.target.checked })}
                  className="w-4 h-4 accent-[#38bdf8]"
                />
              </label>

              <label className="flex items-center justify-between cursor-pointer">
                <span className="font-bold text-white text-xs">减少动态效果（无障碍）</span>
                <input
                  type="checkbox" checked={save.settings.reducedMotion}
                  onChange={(e) => onSettingsChange({ reducedMotion: e.target.checked })}
                  className="w-4 h-4 accent-[#38bdf8]"
                />
              </label>

              <button
                onClick={() => {
                  if (confirm('确定要清空所有进度与记录吗？')) {
                    localStorage.removeItem('super_craft_bros_save_v2');
                    window.location.reload();
                  }
                }}
                className="w-full py-2 bg-red-700 hover:bg-red-600 border-2 border-white text-white font-retro text-[10px] cursor-pointer"
              >
                清除全部进度
              </button>
            </div>
          </div>
        ) : (
          /* Normal Layout */
          <div className="w-full flex flex-col items-center">

            {/* Mode selector */}
            <div className="w-full text-center mb-2">
              <span className="font-retro text-xs text-gray-400">选择模式 SELECT MODE</span>
            </div>
            <div className="w-full grid grid-cols-1 sm:grid-cols-3 gap-2 mb-6">
              {(Object.keys(modes) as (keyof typeof modes)[]).map((key) => {
                const m = modes[key];
                const isSel = selectedMode.id === m.id;
                return (
                  <button
                    key={m.id}
                    id={`mode_btn_${m.id}`}
                    onClick={() => { audio.playSFX('STOMP'); setSelectedMode(m); }}
                    className={`p-2.5 border-2 text-left transition-all cursor-pointer ${
                      isSel ? 'border-[#ffd700] bg-black/50 shadow-[3px_3px_0_#111]' : 'border-[#2d2e38] opacity-70 hover:opacity-100'
                    }`}
                  >
                    <span className="font-retro text-[10px] text-[#f3ad2e] block">{m.label}</span>
                    <span className="text-[10px] text-gray-400 block mt-1 leading-snug">{m.desc}</span>
                  </button>
                );
              })}
            </div>

            {/* Play button — placed right under the mode selector so it is
                always reachable without scrolling. */}
            <button
              id="start_game_btn"
              onClick={handleStart}
              className="w-full max-w-sm py-4 mb-6 bg-[#22c55e] hover:bg-[#1fb353] border-b-8 border-r-8 border-[#15803d]/90 hover:border-[#166534] text-white font-retro text-sm tracking-widest shadow-[4px_4px_0px_0px_#111] flex items-center justify-center gap-3 transition-transform active:translate-y-1 active:translate-x-1 active:border-b-4 active:border-r-4 hover:scale-[1.03] cursor-pointer shrink-0"
            >
              <Play className="w-5 h-5 fill-white" />
              <span>进入世界 PLAY GAME</span>
            </button>

            {/* Level selector title */}
            <div className="w-full text-center mb-3">
              <span className="font-retro text-xs text-gray-400">选择关卡 SELECT WORLD STAGE</span>            </div>

            {/* Stages grid */}
            <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
              {STAGE_ORDER.map((stage) => {
                const def = LEVELS[stage];
                const meta = STAGE_META[stage];
                const isSelected = selectedStage === stage;
                const locked = isStageLocked(stage);
                const record = save.records[stage];
                return (
                  <button
                    key={stage}
                    id={`stage_btn_${stage}`}
                    ref={isSelected ? selectedRef : undefined}
                    disabled={locked}
                    onClick={() => { audio.playSFX('STOMP'); setSelectedStage(stage); }}
                    className={`relative text-left p-3 border-4 flex items-center gap-3 transition-all ${meta.bg} ${
                      locked
                        ? 'border-[#2d2e38] opacity-40 cursor-not-allowed'
                        : isSelected
                          ? `${meta.border} scale-[1.02] shadow-[4px_4px_0px_0px_#111] translate-y-[-2px]`
                          : 'border-[#2d2e38] opacity-70 hover:opacity-100'
                    }`}
                  >
                    <div className="w-12 h-12 flex items-center justify-center bg-black/40 text-2xl border-2 border-white/10 shrink-0">
                      {locked ? <Lock className="w-5 h-5 text-gray-400" /> : meta.icon}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between items-center">
                        <span className="text-[10px] font-retro text-[#f3ad2e]">Stage {stage}</span>
                        {record?.cleared && (
                          <span className={`font-retro text-[11px] font-bold ${RANK_COLOR[record.bestRank]}`}>
                            {record.bestRank}
                          </span>
                        )}
                        {isSelected && !locked && <span className="animate-[pulse_1s_infinite] text-xs text-green-400">▶ READY</span>}
                      </div>
                      <span className="block font-bold text-sm text-white truncate mt-0.5">{def.title}</span>
                      <span className="block text-[11px] text-gray-400 truncate mt-0.5">{def.subtitle}</span>
                    </div>

                    {record?.cleared && (
                      <span className="absolute bottom-1.5 right-2 font-mono text-[9px] text-gray-500">
                        BEST {record.bestScore.toString().padStart(6, '0')}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Generated modes */}
            <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-3 mb-8">
              <button
                id="daily_btn"
                onClick={() => startGenerated('DAILY')}
                className="relative text-left p-3 border-4 border-sky-500 bg-sky-950/80 flex items-center gap-3 transition-all hover:scale-[1.01] shadow-[4px_4px_0px_0px_#111] cursor-pointer"
              >
                <div className="w-12 h-12 flex items-center justify-center bg-black/40 text-2xl border-2 border-white/10 shrink-0">
                  <Calendar className="w-6 h-6 text-sky-300" />
                </div>
                <div className="flex-1 min-w-0">
                  <span className="text-[10px] font-retro text-[#f3ad2e] block">DAILY CHALLENGE</span>
                  <span className="block font-bold text-sm text-white mt-0.5">每日挑战</span>
                  <span className="block text-[11px] text-gray-400 mt-0.5">每天重置 · 全服同图 · 冲榜</span>
                </div>
              </button>

              <button
                id="endless_btn"
                onClick={() => startGenerated('ENDLESS')}
                className="relative text-left p-3 border-4 border-orange-500 bg-orange-950/80 flex items-center gap-3 transition-all hover:scale-[1.01] shadow-[4px_4px_0px_0px_#111] cursor-pointer"
              >
                <div className="w-12 h-12 flex items-center justify-center bg-black/40 text-2xl border-2 border-white/10 shrink-0">
                  <InfinityIcon className="w-6 h-6 text-orange-300" />
                </div>
                <div className="flex-1 min-w-0">
                  <span className="text-[10px] font-retro text-[#f3ad2e] block">ENDLESS MODE</span>
                  <span className="block font-bold text-sm text-white mt-0.5">无尽模式</span>
                  <span className="block text-[11px] text-gray-400 mt-0.5">无限生命 · 难度无限攀升</span>
                </div>
              </button>
            </div>
          </div>
        )}

        {/* Footer info */}
        <div className="w-full mt-6 pt-4 border-t-2 border-[#333543] text-center text-gray-500 text-[10px] flex justify-center items-center gap-4 flex-wrap">
          <span>🎮 Canvas 2D Engine</span>
          <span>⛏️ Minecraft Cube Art</span>
          <span>🏆 8 Levels + Endless</span>
        </div>
      </div>
    </div>
  );
}
