/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Volume2, VolumeX, Pause, Star, Heart, Flame, Layers, Zap, Timer, Trophy, Target } from 'lucide-react';
import { GameState, StageName, MarioForm, ModeConfig, RunStats, Rank } from './types';
import MainMenu from './components/MainMenu';
import GameCanvas from './components/GameCanvas';
import PauseMenu from './components/PauseMenu';
import GameOverMenu from './components/GameOverMenu';
import Controls from './components/Controls';
import { audio } from './utils/audio';
import { applyRunResult, computeRank, loadSave, saveSave, SaveData, Settings } from './progress';

export const MODES: Record<string, ModeConfig> = {
  NORMAL: {
    id: 'NORMAL',
    label: '普通模式',
    desc: '3 条命 · 检查点 · 完整关卡',
    lives: 3,
    enemySpeedMul: 1,
    enemyHealthBonus: 0,
    scoreMul: 1
  },
  HARDCORE: {
    id: 'HARDCORE',
    label: '硬核模式',
    desc: '2 条命 · 巨大形态一击致死 · 死亡分数减半',
    lives: 2,
    enemySpeedMul: 1.15,
    enemyHealthBonus: 1,
    scoreMul: 1.6,
    halveScoreOnDeath: true,
    fragile: true
  },
  ENDLESS: {
    id: 'ENDLESS',
    label: '无尽模式',
    desc: '无限生命 · 随机生成 · 难度持续攀升',
    lives: 99,
    enemySpeedMul: 1.2,
    enemyHealthBonus: 1,
    scoreMul: 1.4,
    speedRamp: true
  }
};

export default function App() {
  const [gameState, setGameState] = useState<GameState>('START');
  const [currentStage, setCurrentStage] = useState<StageName>('1-1');
  const [mode, setMode] = useState<ModeConfig>(MODES.NORMAL);
  const [score, setScore] = useState(0);
  const [coins, setCoins] = useState(0);
  const [lives, setLives] = useState(3);
  const [marioForm, setMarioForm] = useState<MarioForm>('SMALL');
  const [isStarActive, setIsStarActive] = useState(false);
  const [combo, setCombo] = useState(0);
  const [stats, setStats] = useState<RunStats>({
    coins: 0, totalCoins: 0, enemiesDefeated: 0, secretsFound: 0,
    damageTaken: 0, deaths: 0, time: 0, flawless: true, maxCombo: 0
  });
  const [isMuted, setIsMuted] = useState(false);
  const [showVirtualControls, setShowVirtualControls] = useState(false);
  const [save, setSave] = useState<SaveData>(() => loadSave());
  const [lastResult, setLastResult] = useState<{
    rank: Rank; breakdown: { label: string; value: string; points: number }[]; total: number;
    isNewBest: boolean;
  } | null>(null);

  // Load settings and detect touch capability.
  useEffect(() => {
    const data = loadSave();
    setSave(data);
    audio.setSfxVolume(data.settings.sfxVolume);
    audio.setMusicVolume(data.settings.musicVolume);
    const isTouch = window.matchMedia('(pointer: coarse)').matches ||
      ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
    setShowVirtualControls(isTouch);
  }, []);

  const persist = useCallback((next: SaveData) => {
    setSave(next);
    saveSave(next);
  }, []);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSave(prev => {
      const next = { ...prev, settings: { ...prev.settings, ...patch } };
      saveSave(next);
      return next;
    });
  }, []);

  useEffect(() => {
    audio.setSfxVolume(save.settings.sfxVolume);
    audio.setMusicVolume(save.settings.musicVolume);
  }, [save.settings.sfxVolume, save.settings.musicVolume]);

  const handleToggleMute = () => {
    const isNowMuted = audio.toggleMute();
    setIsMuted(isNowMuted);
    if (!isNowMuted && gameState === 'PLAYING') {
      audio.startMusic(currentStage as any);
    }
  };

  const handleStartGame = (selectedStage: StageName, selectedMode: ModeConfig = MODES.NORMAL) => {
    setCurrentStage(selectedStage);
    setMode(selectedMode);
    setScore(0);
    setCoins(0);
    setLives(selectedMode.lives);
    setMarioForm('SMALL');
    setIsStarActive(false);
    setCombo(0);
    setStats({
      coins: 0, totalCoins: 0, enemiesDefeated: 0, secretsFound: 0,
      damageTaken: 0, deaths: 0, time: 0, flawless: true, maxCombo: 0
    });
    setLastResult(null);
    setGameState('PLAYING');
  };

  const handleResumeGame = () => {
    setGameState('PLAYING');
    audio.startMusic(currentStage as any);
  };

  const handlePauseToggle = useCallback(() => {
    if (gameState === 'PLAYING') {
      setGameState('PAUSED');
      audio.stopMusic();
    } else if (gameState === 'PAUSED') {
      setGameState('PLAYING');
      audio.startMusic(currentStage as any);
    }
  }, [gameState, currentStage]);

  const handleMinusLife = () => {
    setLives(prev => prev - 1);
  };

  const handleGameOver = (finalScore: number, finalCoins: number, runStats: RunStats) => {
    setScore(finalScore);
    setCoins(finalCoins);
    setStats(runStats);
    setGameState('GAMEOVER');
    audio.stopMusic();
    audio.startMusic('GAMEOVER');
  };

  const handleVictory = (finalScore: number, finalCoins: number, runStats: RunStats) => {
    setScore(finalScore);
    setCoins(finalCoins);
    setStats(runStats);
    setGameState('VICTORY');
    audio.stopMusic();
    audio.startMusic('VICTORY');

    // Compute the rating and persist the result.
    const parTime = currentStage === 'DAILY' ? 105 : currentStage === 'ENDLESS' ? 140 : 120;
    const totalCoins = Math.max(runStats.totalCoins, runStats.coins);
    const { rank, breakdown, total } = computeRank(runStats, finalScore, parTime, totalCoins);
    const prev = save.records[currentStage];
    const isNewBest = !prev || finalScore > prev.bestScore;
    setLastResult({ rank, breakdown, total, isNewBest });

    const next = applyRunResult(save, currentStage, finalScore, finalCoins, runStats, rank, parTime, totalCoins);
    persist(next);
    audio.playSFX('RANK');
  };

  const handleNextLevel = () => {
    const order: StageName[] = ['1-1', '1-2', '1-3', '1-4', '1-5', '1-6', '1-7', '1-8'];
    const idx = order.indexOf(currentStage);
    const next = idx >= 0 && idx < order.length - 1 ? order[idx + 1] : order[0];
    // Only advance to a stage the player has actually unlocked.
    const unlockedCount = save.unlocked;
    const targetIdx = order.indexOf(next);
    const allowed = targetIdx < unlockedCount ? next : order[0];
    handleStartGame(allowed, mode);
  };

  const handleReturnToHome = () => {
    setGameState('START');
    audio.stopMusic();
  };

  const handleVirtualKeyPress = (
    key: 'left' | 'right' | 'up' | 'down' | 'fire' | 'run',
    pressed: boolean
  ) => {
    if ((window as any).marioControlsTrigger) {
      (window as any).marioControlsTrigger(key, pressed);
    }
  };

  // Stable identity: GameCanvas depends on this callback, so an inline arrow
  // function would re-create the level on every render (infinite loop).
  //
  // It also avoids needless re-renders: React state setters bail out when the
  // value is unchanged, but the stats object is always a new reference, so we
  // only push it when something meaningful actually changed.
  const handleScoreUpdate = useCallback((
    s: number, c: number, l: number, f: MarioForm, st: boolean, cb: number, runStats: RunStats
  ) => {
    setScore(s);
    setCoins(c);
    setLives(l);
    setMarioForm(f);
    setIsStarActive(st);
    setCombo(cb);
    setStats(prev => {
      // Only replace the stats object when a tracked field actually changed.
      if (
        prev.coins === runStats.coins &&
        prev.enemiesDefeated === runStats.enemiesDefeated &&
        prev.secretsFound === runStats.secretsFound &&
        prev.damageTaken === runStats.damageTaken &&
        prev.deaths === runStats.deaths &&
        prev.maxCombo === runStats.maxCombo &&
        prev.totalCoins === runStats.totalCoins
      ) {
        return prev;
      }
      return runStats;
    });
  }, []);

  const comboVisible = save.settings.showCombo && combo > 1;

  /**
   * The live score is only shown while playing stage 1-1 — that stage doubles as
   * the tutorial and teaches how scoring works. From stage 1-2 onwards the
   * running score is hidden and only the final result is presented.
   */
  const showLiveScore = currentStage === '1-1';

  const rankForLast = useMemo(() => lastResult?.rank ?? null, [lastResult]);

  return (
    <div className="w-full min-h-screen bg-[#7299ff] text-white flex flex-col select-none relative font-sans overflow-x-hidden">

      {/* 1) MAIN HOME MENU SCREEN STATE */}
      {gameState === 'START' && (
        <MainMenu
          onStartGame={handleStartGame}
          highscore={save.records[currentStage]?.bestScore ?? 0}
          globalHighscore={globalBest(save)}
          isMuted={isMuted}
          onToggleMute={handleToggleMute}
          save={save}
          onSettingsChange={updateSettings}
          modes={MODES}
        />
      )}

      {/* 2) MAIN GAMEPLAY VIEW (SCREENS AND HUD) */}
      {(gameState === 'PLAYING' || gameState === 'PAUSED' || gameState === 'GAMEOVER' || gameState === 'VICTORY') && (
        <div className="flex-1 min-h-screen flex flex-col items-center justify-center p-1 sm:p-4 relative overflow-hidden">

          <div className="absolute inset-x-0 top-0 bottom-0 overflow-hidden pointer-events-none z-0">
            <div className="absolute top-12 left-10 w-28 h-10 bg-white/80 shadow-[12px_0_0_0_#fff,24px_0_0_0_#fff,0_12px_0_0_#fff,12px_12px_0_0_#fff] opacity-65"></div>
            <div className="absolute top-28 right-16 w-40 h-12 bg-white/80 shadow-[16px_0_0_0_#fff,32px_0_0_0_#fff,16px_16px_0_0_#fff] opacity-65 hidden md:block"></div>
          </div>

          {/* Header HUD panel */}
          <div className="w-full max-w-4xl bg-[#3d3d3d] border-2 sm:border-4 border-white p-2 sm:p-3.5 shadow-[4px_4px_0px_rgba(0,0,0,0.4)] sm:shadow-[8px_8px_0px_rgba(0,0,0,0.4)] mb-2 sm:mb-3 flex flex-col gap-2 relative z-10">

            <div className="flex justify-between items-center text-[10px] sm:text-xs">

              {showLiveScore ? (
                <div className="flex flex-col drop-shadow-[2px_2px_0_rgba(0,0,0,0.5)]">
                  <span className="font-retro text-gray-300 text-[7px] sm:text-[8px] tracking-wide">MARIO SCORE</span>
                  <span className="font-retro text-[#ffd700] text-xs sm:text-base tracking-widest leading-none font-bold">
                    {score.toString().padStart(7, '0')}
                  </span>
                </div>
              ) : (
                // From stage 1-2 the running score is hidden; the result is
                // revealed once the stage is cleared.
                <div className="flex flex-col drop-shadow-[2px_2px_0_rgba(0,0,0,0.5)] opacity-70">
                  <span className="font-retro text-gray-400 text-[7px] sm:text-[8px] tracking-wide">MARIO SCORE</span>
                  <span className="font-retro text-gray-500 text-xs sm:text-base tracking-widest leading-none font-bold">
                    •••••
                  </span>
                </div>
              )}

              <div className="flex items-center gap-1 sm:gap-2 drop-shadow-[2px_2px_0_rgba(0,0,0,0.5)] bg-black/35 px-1.5 sm:px-2.5 py-0.5 sm:py-1 border border-white/20">
                <div className="w-3.5 h-3.5 sm:w-5 sm:h-5 bg-[#ffd700] border border-[#b8860b] shadow-[inset_-2px_-2px_0_#daa520] shrink-0"></div>
                <span className="font-retro text-white text-[10px] sm:text-sm font-bold">
                  x{coins.toString().padStart(2, '0')}
                </span>
              </div>

              <div className="flex items-center gap-1.5 px-2 py-0.5 sm:py-1 bg-black/40 border sm:border-2 border-[#ffd700] text-[#ffd700] font-retro text-[8px] sm:text-[10px] shadow-[2px_2px_0px_rgba(0,0,0,0.3)]">
                <Layers className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 text-[#ffd700]" />
                <span className="font-bold">W-{currentStage}</span>
                {mode.id !== 'NORMAL' && (
                  <span className="text-[#f97316] hidden sm:inline">·{mode.label}</span>
                )}
              </div>

              <div className="hidden lg:flex items-center gap-2">
                {marioForm === 'BIG' && (
                  <span className="px-2.5 py-0.5 bg-red-600 border border-white text-white font-retro text-[8px] tracking-wider shadow-[2px_2px_0_rgba(0,0,0,0.3)]">
                    🍄 BIG FORM
                  </span>
                )}
                {marioForm === 'FIRE' && (
                  <span className="px-2.5 py-0.5 bg-orange-500 border border-white text-white font-retro text-[8px] flex items-center gap-1 shadow-[2px_2px_0_rgba(0,0,0,0.3)] animate-pulse">
                    <Flame className="w-3 h-3 fill-orange-200 text-orange-200" />
                    <span>FIRE FORM</span>
                  </span>
                )}
                {isStarActive && (
                  <span className="px-2.5 py-0.5 bg-yellow-400 border border-white text-black font-retro text-[8px] flex items-center gap-1 shadow-[2px_2px_0_rgba(0,0,0,0.3)] animate-[bounce_1.5s_infinite]">
                    <Star className="w-3 h-3 fill-black text-black" />
                    <span>STAR MOD</span>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 bg-black/25 px-1.5 py-0.5 border border-white/10">
                <span className="font-retro text-red-400 text-[9px] hidden sm:inline font-bold">LIVES:</span>
                <div className="flex gap-0.5">
                  {Array.from({ length: Math.min(3, Math.max(lives, 0)) }).map((_, i) => (
                    <Heart
                      key={i}
                      className="w-3.5 h-3.5 sm:w-5 sm:h-5 drop-shadow-[1px_1px_0_rgba(0,0,0,0.6)] text-red-500 fill-red-500 animate-[pulse_1.5s_infinite]"
                    />
                  ))}
                  {lives > 3 && (
                    <span className="font-retro text-[9px] text-red-400 self-center">x{lives}</span>
                  )}
                  {lives <= 0 && (
                    <span className="font-retro text-[9px] text-zinc-500 self-center">--</span>
                  )}
                </div>
              </div>
            </div>

            {/* Second HUD row: timer + combo */}
            <div className="flex justify-between items-center border-t border-white/25 pt-2 text-[9px] sm:text-[10px] text-gray-300 font-mono">
              <div className="flex gap-3 items-center">
                <span className="hidden md:inline text-white/90 font-semibold">
                  ⌨️ [WASD] 移动 | [空格] 跳/二段跳 | [Shift] 冲刺 | [X] 火球 | [P] 暂停
                </span>
                <span className="md:hidden text-white/90 font-semibold text-[8px]">
                  📱 下方虚拟按键：左右 / 跳 / 冲 / 火 / 下
                </span>
              </div>

              <div className="flex items-center gap-2 sm:gap-3">
                <span className="flex items-center gap-1 text-[#7dd3fc]">
                  <Timer className="w-3 h-3" />
                  <span className="font-retro">{stats.time.toFixed(1)}s</span>
                </span>

                {comboVisible && (
                  <span className="flex items-center gap-1 px-1.5 py-0.5 bg-pink-600/70 border border-pink-300 font-retro text-[8px] font-bold animate-[pulse_0.6s_infinite]">
                    <Zap className="w-3 h-3 fill-yellow-200 text-yellow-200" />
                    x{combo} COMBO
                  </span>
                )}

                <div className="flex items-center gap-1 sm:gap-2 pointer-events-auto">
                  <button
                    id="header_controls_btn"
                    onClick={() => {
                      audio.playSFX('CLICK');
                      setShowVirtualControls(prev => !prev);
                    }}
                    className={`p-1 px-1.5 text-white font-retro text-[8px] border shrink-0 cursor-pointer shadow-[2px_2px_0_rgba(0,0,0,0.3)] active:scale-95 transition-all ${
                      showVirtualControls ? 'bg-amber-600 border-amber-300 font-bold' : 'bg-white/10 border-white/50 hover:bg-white/20'
                    }`}
                    title="Toggle Virtual Touchscreen Buttons"
                  >
                    📱 {showVirtualControls ? '键ON' : '键OFF'}
                  </button>

                  <button
                    id="header_pause_btn"
                    onClick={handlePauseToggle}
                    className="px-1.5 sm:px-3 py-1 bg-white/10 hover:bg-white/20 text-white font-retro text-[8px] border cursor-pointer active:translate-y-0.5 shrink-0 shadow-[2px_2px_0_rgba(0,0,0,0.3)]"
                  >
                    {gameState === 'PAUSED' ? '▶ RESUME' : '|| PAUSE'}
                  </button>

                  <button
                    id="header_mute_btn"
                    onClick={handleToggleMute}
                    className="p-1 px-1.5 bg-white/10 hover:bg-white/20 text-white border active:scale-95 cursor-pointer shadow-[2px_2px_0_rgba(0,0,0,0.3)]"
                    title="Toggle Audio"
                  >
                    {isMuted ? <VolumeX className="w-3 sm:w-3.5 h-3 sm:h-3.5" /> : <Volume2 className="w-3 sm:w-3.5 h-3 sm:h-3.5" />}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Core Interactive Canvas Element */}
          <div className="relative w-full max-w-4xl select-none">
            <GameCanvas
              stage={currentStage}
              mode={mode}
              onGameOver={handleGameOver}
              onVictory={handleVictory}
              onScoreUpdate={handleScoreUpdate}
              paused={gameState === 'PAUSED'}
              lives={lives}
              onMinusLife={handleMinusLife}
              onPauseToggle={handlePauseToggle}
            />

            {gameState === 'PAUSED' && (
              <PauseMenu
                onResume={handleResumeGame}
                onRestart={() => handleStartGame(currentStage, mode)}
                onHome={handleReturnToHome}
                settings={save.settings}
                onSettingsChange={updateSettings}
                isMuted={isMuted}
                onToggleMute={handleToggleMute}
              />
            )}

            {gameState === 'GAMEOVER' && (
              <GameOverMenu
                status="GAMEOVER"
                score={score}
                coins={coins}
                clearedStage={currentStage}
                highscore={save.records[currentStage]?.bestScore ?? 0}
                globalHighscore={globalBest(save)}
                isNewHighscore={lastResult?.isNewBest ?? false}
                stats={stats}
                result={lastResult}
                onRestart={() => handleStartGame(currentStage, mode)}
                onHome={handleReturnToHome}
              />
            )}

            {gameState === 'VICTORY' && (
              <GameOverMenu
                status="VICTORY"
                score={score}
                coins={coins}
                clearedStage={currentStage}
                highscore={save.records[currentStage]?.bestScore ?? 0}
                globalHighscore={globalBest(save)}
                isNewHighscore={lastResult?.isNewBest ?? false}
                stats={stats}
                result={lastResult}
                onRestart={() => handleStartGame(currentStage, mode)}
                onNextLevel={handleNextLevel}
                onHome={handleReturnToHome}
              />
            )}
          </div>

          {showVirtualControls && (
            <Controls
              onPress={handleVirtualKeyPress}
              onPauseToggle={handlePauseToggle}
              marioForm={marioForm}
            />
          )}
        </div>
      )}

      {/* Footer — only on the menu, so the gameplay view fits the viewport. */}
      {gameState === 'START' && (
        <div className="relative pb-3 text-center text-[10px] text-gray-600 font-mono tracking-wide">
          Super Craft Bros © 2026. React + Canvas 2D. Built with ❤️ for AI Studio Build.
        </div>
      )}
    </div>
  );
}

function globalBest(save: SaveData): number {
  return Object.values(save.records).reduce((max, r) => Math.max(max, r.bestScore), 0);
}
