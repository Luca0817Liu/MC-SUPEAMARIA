/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Play, RotateCcw, Home, Volume2, VolumeX } from 'lucide-react';
import { audio } from '../utils/audio';
import { Settings } from '../progress';

interface PauseMenuProps {
  onResume: () => void;
  onRestart: () => void;
  onHome: () => void;
  settings: Settings;
  onSettingsChange: (patch: Partial<Settings>) => void;
  isMuted: boolean;
  onToggleMute: () => void;
}

export default function PauseMenu({
  onResume, onRestart, onHome, settings, onSettingsChange, isMuted, onToggleMute
}: PauseMenuProps) {
  const triggerAction = (action: () => void) => {
    audio.playSFX('STOMP');
    action();
  };

  return (
    <div className="absolute inset-0 z-40 bg-[#7299ff]/75 flex items-center justify-center p-4 backdrop-blur-xs overflow-y-auto">
      <div className="w-full max-w-sm bg-[#3d3d3d] border-4 sm:border-8 border-white p-4 sm:p-6 shadow-[6px_6px_0px_0px_rgba(0,0,0,0.5)] sm:shadow-[12px_12px_0px_0px_rgba(0,0,0,0.5)] text-center my-2">
        {/* Title */}
        <div className="mb-6">
          <span className="block font-retro text-xl text-[#ffd700] tracking-wider animate-[pulse_1.5s_infinite] drop-shadow-[2px_2px_0_#000]">
            GAME PAUSED
          </span>
          <span className="block text-[10px] font-retro text-gray-300 mt-1">
            —— 游戏已暂停 ——
          </span>
        </div>

        {/* Info panel */}
        <div className="bg-black/40 p-3 text-left border border-white/20 mb-4 rounded-none">
          <div className="flex justify-between items-center text-xs mb-1">
            <span className="text-[#ffd700] font-retro text-[9px] font-bold">INFO PANEL</span>
            <span className="text-white font-mono text-[10px]">⌨️ WASD / 📱 Touch</span>
          </div>
          <p className="text-[11px] text-gray-300 font-mono leading-relaxed">
            方向键移动，<strong className="text-white">空格/↑ 跳跃（按住更高，空中可二段跳）</strong>，
            <strong className="text-white">Shift 冲刺</strong>，
            <strong className="text-white">↓ 进入管道密室</strong>，
            火焰形态按 X 发射火球。
          </p>
        </div>

        {/* Quick settings */}
        <div className="bg-black/40 p-3 text-left border border-white/20 mb-6 rounded-none space-y-3">
          <div className="flex justify-between items-center text-xs">
            <span className="text-[#ffd700] font-retro text-[9px] font-bold">QUICK SETTINGS</span>
            <button
              onClick={onToggleMute}
              className={`p-1 px-2 border text-[10px] flex items-center gap-1 cursor-pointer ${
                isMuted ? 'bg-red-600 border-red-400 text-white' : 'bg-green-700 border-green-400 text-white'
              }`}
            >
              {isMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
              {isMuted ? 'MUTED' : 'SOUND'}
            </button>
          </div>

          <div>
            <div className="flex justify-between items-center mb-1">
              <span className="text-[10px] text-gray-300">音效音量</span>
              <span className="font-retro text-[9px] text-[#7dd3fc]">{Math.round(settings.sfxVolume * 100)}%</span>
            </div>
            <input
              type="range" min={0} max={100} value={Math.round(settings.sfxVolume * 100)}
              onChange={(e) => onSettingsChange({ sfxVolume: Number(e.target.value) / 100 })}
              className="w-full accent-[#38bdf8]"
            />
          </div>

          <div>
            <div className="flex justify-between items-center mb-1">
              <span className="text-[10px] text-gray-300">音乐音量</span>
              <span className="font-retro text-[9px] text-[#7dd3fc]">{Math.round(settings.musicVolume * 100)}%</span>
            </div>
            <input
              type="range" min={0} max={100} value={Math.round(settings.musicVolume * 100)}
              onChange={(e) => onSettingsChange({ musicVolume: Number(e.target.value) / 100 })}
              className="w-full accent-[#38bdf8]"
            />
          </div>

          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-[10px] text-gray-300">显示连击提示</span>
            <input
              type="checkbox" checked={settings.showCombo}
              onChange={(e) => onSettingsChange({ showCombo: e.target.checked })}
              className="w-3.5 h-3.5 accent-[#38bdf8]"
            />
          </label>
        </div>

        {/* Buttons */}
        <div className="flex flex-col gap-3">
          <button
            onClick={() => triggerAction(onResume)}
            className="w-full py-3 bg-[#4caf50] hover:bg-[#43a047] border-4 border-white text-white font-retro text-xs tracking-wider flex items-center justify-center gap-2 active:translate-y-0.5 shadow-[4px_4px_0_rgba(0,0,0,0.4)] cursor-pointer"
          >
            <Play className="w-4 h-4 fill-white text-white" />
            <span>继续游戏 RESUME</span>
          </button>

          <button
            onClick={() => triggerAction(onRestart)}
            className="w-full py-3 bg-[#ffd700] hover:bg-[#fbc02d] border-4 border-white text-[#3d3d3d] font-retro text-xs tracking-wider flex items-center justify-center gap-2 active:translate-y-0.5 shadow-[4px_4px_0_rgba(0,0,0,0.4)] cursor-pointer font-bold"
          >
            <RotateCcw className="w-4 h-4 text-[#3d3d3d] stroke-[3]" />
            <span>重新开始 RESTART</span>
          </button>

          <button
            onClick={() => triggerAction(onHome)}
            className="w-full py-3 bg-[#585860] hover:bg-[#484850] border-4 border-white text-white font-retro text-xs tracking-wider flex items-center justify-center gap-2 active:translate-y-0.5 shadow-[4px_4px_0_rgba(0,0,0,0.4)] cursor-pointer"
          >
            <Home className="w-4 h-4 text-white" />
            <span>返回大厅 MENU</span>
          </button>
        </div>

        <div className="flex justify-center gap-2.5 mt-6">
          <div className="w-3 h-3 bg-[#4caf50] border border-white/40"></div>
          <div className="w-3 h-3 bg-[#ffd700] border border-white/40"></div>
          <div className="w-3 h-3 bg-[#ff3333] border border-white/40"></div>
        </div>
      </div>
    </div>
  );
}
