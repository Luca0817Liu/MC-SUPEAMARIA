/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useEffect, useState, useCallback } from 'react';
import {
  Actor, ActorType, Block, BlockType, BouncingCoin, ControlKeys, LevelDef,
  MarioForm, ModeConfig, Particle, RunStats, StageName
} from '../types';
import { audio } from '../utils/audio';
import { getBlockSprite } from '../utils/textures';
import { generateLevel, hashSeed, todayKey } from '../generator';
import { getLevel, isGeneratedStage } from '../levels';

interface GameCanvasProps {
  stage: StageName;
  mode: ModeConfig;
  onGameOver: (score: number, coins: number, stats: RunStats) => void;
  onVictory: (score: number, coins: number, stats: RunStats) => void;
  onScoreUpdate: (
    score: number, coins: number, lives: number, form: MarioForm,
    isStarActive: boolean, combo: number, stats: RunStats
  ) => void;
  paused: boolean;
  lives: number;
  onMinusLife: () => void;
  onPauseToggle?: () => void;
}

/** Tunables for the new movement model. */
const PHYS = {
  gravity: 0.34,
  /** Gravity while the jump key is held and we are rising. */
  gravityHeld: 0.12,
  /** Extra gravity after the jump key is released (variable jump height). */
  gravityCut: 0.55,
  maxFall: 10.5,
  baseAccel: 0.34,
  friction: 0.78,
  airControl: 0.55,
  turnBoost: 0.85,
  smallSpeed: 3.0,
  bigSpeed: 3.6,
  fireSpeed: 3.9,
  runSpeed: 5.6,
  jumpForce: 8.6,
  doubleJumpForce: 7.6,
  /** Frames of coyote time after leaving a ledge. */
  coyoteFrames: 7,
  /** Frames a jump press is remembered before landing. */
  bufferFrames: 8,
  /** Frames of i-frames after taking damage. */
  invulnFrames: 100,
  /** Frames of star power. */
  starFrames: 600,
};

const COMBO_WINDOW = 90; // frames without a kill before the combo drops

type Fireball = { x: number; y: number; vx: number; vy: number; id: string; life: number };

type MovingPlatform = {
  id: string;
  x: number; y: number;
  w: number; h: number;
  axis: 'HORIZONTAL' | 'VERTICAL';
  range: number;
  speed: number;
  baseX: number; baseY: number;
  t: number;
  dx: number; dy: number;
};

type FloatingText = { x: number; y: number; text: string; life: number; color: string; vy: number };

export default function GameCanvas({
  stage, mode, onGameOver, onVictory, onScoreUpdate, paused, lives, onMinusLife, onPauseToggle
}: GameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [levelVersion, setLevelVersion] = useState(0);

  /**
   * The live score is only shown during stage 1-1, which doubles as the
   * tutorial. From stage 1-2 onwards the running score stays hidden and the
   * player only sees the final result when the stage is cleared.
   */
  const showLiveScore = stage === '1-1';

  // ---------------------------------------------------------------------------
  // Game state (kept in a ref so the rAF loop stays closure-free)
  // ---------------------------------------------------------------------------
  const gameRef = useRef<ReturnType<typeof createGameState>>();

  if (!gameRef.current) {
    gameRef.current = createGameState();
  }

  // ---------------------------------------------------------------------------
  // Level building
  // ---------------------------------------------------------------------------

  const buildLevel = useCallback((selectedStage: StageName, keepProgress: boolean) => {
    const g = gameRef.current!;
    const def = resolveLevel(selectedStage);

    if (!keepProgress) {
      g.score = 0;
      g.coins = 0;
      g.combo = 0;
      g.comboTimer = 0;
      g.maxCombo = 0;
      g.stats = emptyStats();
      g.stats.totalCoins = def.totalCoins;
      g.elapsedTime = 0;
      g.checkpoint = null;
      g.secretFound = false;
      g.secretRewardTaken = false;
      g.marioForm = 'SMALL';
      g.player.height = 28;
      g.starTimer = 0;
      g.isStarActive = false;
      g.lives = mode.lives;
    } else {
      // Respawn: keep score/coins, reset the run's per-life counters a little.
      g.stats.deaths++;
    }

    g.def = def;
    g.worldCols = def.cols;
    g.worldRows = def.rows;
    g.groundRow = def.groundRow;
    g.inSecretArea = false;
    g.secretSavedState = null;
    g.winSequence = false;
    g.winSequenceTimer = 0;
    g.invincibleTimer = 0;
    g.isDead = false;
    g.actors = [];
    g.particles = [];
    g.bouncingCoins = [];
    g.fireballs = [];
    g.floatingTexts = [];
    g.platforms = [];
    g.seenSecretHint = false;
    g.bossActive = false;
    g.bossDef = undefined;
    g.bossHealth = 0;
    g.bossMaxHealth = 0;
    g.bossX = 0;
    g.bossY = 0;
    g.bossVy = 0;
    g.bossDirection = -1;
    g.bossAttackTimer = 0;
    g.bossPhase = 1;
    g.bossDiveTimer = 0;
    g.bossDiving = false;

    g.blocks = [];
    g.blockIndex = new Map();

    const groundRow = def.groundRow;
    const rows = def.rows;

    const addBlock = (col: number, row: number, type: BlockType, containsItem?: ActorType) => {
      if (col < 0 || col >= def.cols || row < 0 || row >= rows) return;
      if (type === 'AIR') return;
      const b: Block = { x: col, y: row, type, containsItem };
      g.blocks.push(b);
      g.blockIndex.set(`${col},${row}`, b);
    };

    // --- Ground layer -------------------------------------------------------
    const inHole = (col: number) =>
      (def.holes ?? []).some(([a, b]) => col >= a && col <= b) ||
      (def.lavaPools ?? []).some(([a, b]) => col >= a && col <= b) ||
      (def.waterPools ?? []).some(([a, b]) => col >= a && col <= b);

    for (let c = 0; c < def.cols; c++) {
      for (let r = groundRow; r < rows; r++) {
        if (inHole(c)) {
          // Lava pools take priority over the generic floor.
          if ((def.lavaPools ?? []).some(([a, b]) => c >= a && c <= b)) {
            if (r === groundRow) addBlock(c, r, 'LAVA');
          }
          continue;
        }
        if ((def.waterPools ?? []).some(([a, b]) => c >= a && c <= b)) {
          if (r === groundRow) addBlock(c, r, 'WATER');
          continue;
        }
        addBlock(c, r, r === groundRow ? def.floorType : def.subFloorType);
      }
    }

    // --- Structures ---------------------------------------------------------
    for (const rect of def.rects) {
      for (let i = 0; i < rect.w; i++) {
        for (let j = 0; j < rect.h; j++) {
          addBlock(rect.col + i, rect.row + j, rect.type);
        }
      }
    }

    for (const b of def.blocks) addBlock(b.col, b.row, b.type, b.containsItem);

    // --- Moving platforms ---------------------------------------------------
    (def.platforms ?? []).forEach((p, i) => {
      g.platforms.push({
        id: `plat_${i}`,
        x: p.col * g.gridSize,
        y: p.row * g.gridSize,
        w: p.width * g.gridSize,
        h: 16,
        axis: p.axis,
        range: p.range * g.gridSize,
        speed: p.speed,
        baseX: p.col * g.gridSize,
        baseY: p.row * g.gridSize,
        t: p.phase ?? 0,
        dx: 0,
        dy: 0
      });
    });

    // --- Enemies ------------------------------------------------------------
    for (const e of def.enemies) {
      g.actors.push(makeEnemy(e.type, e.col, e.row, e.offsetX ?? 0, e.offsetY ?? 0, e.vx ?? 0, mode));
    }

    // --- Free items ---------------------------------------------------------
    for (const it of def.items) {
      g.actors.push(makeItem(it.type, it.col, it.row, it.offsetX ?? 0, it.offsetY ?? 0, it.vx ?? 0));
    }

    // --- Checkpoints --------------------------------------------------------
    // Checkpoints are placed automatically at roughly even intervals.
    g.checkpoints = [];
    const cpCount = Math.max(2, Math.floor(def.cols / 55));
    for (let i = 1; i <= cpCount; i++) {
      const col = Math.floor((def.cols - 20) * (i / (cpCount + 1)));
      g.checkpoints.push({ col, active: false, x: col * g.gridSize, y: (groundRow - 1) * g.gridSize });
    }

    // --- Boss ---------------------------------------------------------------
    if (def.boss) {
      g.bossDef = def.boss;
      g.bossActive = true;
      g.bossHealth = def.boss.health;
      g.bossMaxHealth = def.boss.health;
      g.bossX = def.boss.col * g.gridSize;
      // Start inside the hover band (rows 6-9) so the dragon is always reachable.
      g.bossY = 6.5 * g.gridSize;
      g.bossVy = 1.5;
      g.bossDirection = -1;
      g.bossAttackTimer = 0;
      g.bossPhase = 1;
    }

    // --- Player spawn -------------------------------------------------------
    g.player.x = 80;
    g.player.y = (groundRow - 2) * g.gridSize;
    g.player.vx = 0;
    g.player.vy = 0;
    g.player.isGrounded = false;
    g.player.doubleJumpsUsed = 0;
    g.player.coyote = 0;
    g.player.jumpBuffer = 0;
    g.player.jumpHeld = false;
    g.player.invulnTimer = 0;
    g.player.stompChain = 0;
    g.player.airCombo = 0;
    g.cameraX = 0;
    g.lookAhead = 0;
    g.cameraTarget = 0;
    g.cameraSnap = false;

    audio.startMusic(musicTrackFor(selectedStage, def.theme));

    onScoreUpdate(g.score, g.coins, g.lives, g.marioForm, g.isStarActive, g.combo, g.stats);
  }, [mode, onScoreUpdate]);

  useEffect(() => {
    buildLevel(stage, false);
  }, [stage, mode.id, buildLevel, levelVersion]);

  // Keep the parent life counter in sync.
  useEffect(() => {
    gameRef.current!.lives = lives;
  }, [lives]);

  // ---------------------------------------------------------------------------
  // Input
  // ---------------------------------------------------------------------------

  const triggerJump = useCallback(() => {
    const g = gameRef.current!;
    const p = g.player;
    if (g.winSequence) return;

    // Jump buffering: remember the press for a few frames.
    p.jumpBuffer = PHYS.bufferFrames;

    if (p.isGrounded || p.coyote > 0) {
      p.vy = -PHYS.jumpForce;
      p.isGrounded = false;
      p.coyote = 0;
      p.jumpBuffer = 0;
      p.jumpHeld = true;
      p.doubleJumpsUsed = 1;
      audio.playSFX('JUMP');
      spawnParticles(p.x + p.width / 2, p.y + p.height, 'DEBRIS', '#ffffff', 5);
    } else if (p.doubleJumpsUsed < 2) {
      // Directional double jump: holding a direction gives a forward boost.
      const dir = g.keys.left ? -1 : g.keys.right ? 1 : 0;
      p.vy = -PHYS.doubleJumpForce;
      p.doubleJumpsUsed = 2;
      p.jumpBuffer = 0;
      p.jumpHeld = true;
      if (dir !== 0) p.vx += dir * 1.5;
      audio.playSFX('DOUBLE_JUMP');
      spawnParticles(p.x + p.width / 2, p.y + p.height / 2, 'PORTAL', '#38bdf8', 10);
    }
  }, []);

  const triggerFireball = useCallback(() => {
    const g = gameRef.current!;
    if (g.marioForm !== 'FIRE') return;
    if (g.fireballs.length < 3) {
      audio.playSFX('FIREBALL');
      g.fireballs.push({
        id: Math.random().toString(),
        x: g.player.x + (g.player.facing === 1 ? g.player.width : -8),
        y: g.player.y + g.player.height / 2 - 4,
        vx: g.player.facing * 6.5,
        vy: 2,
        life: 240
      });
      spawnParticles(
        g.player.x + (g.player.facing === 1 ? g.player.width : 0),
        g.player.y + g.player.height / 2, 'FIRE', '#f97316', 4
      );
    }
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const g = gameRef.current!;

      if (e.code === 'KeyP' || e.code === 'Escape') {
        e.preventDefault();
        onPauseToggle?.();
        return;
      }
      if (paused || g.winSequence) return;

      // Prevent the page from scrolling while playing.
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) {
        e.preventDefault();
      }

      switch (e.code) {
        case 'ArrowLeft': case 'KeyA': g.keys.left = true; break;
        case 'ArrowRight': case 'KeyD': g.keys.right = true; break;
        case 'ArrowUp': case 'KeyW': case 'Space':
          if (!g.keys.up) triggerJump();
          g.keys.up = true;
          break;
        case 'ArrowDown': case 'KeyS': g.keys.down = true; break;
        case 'KeyX': case 'KeyF':
          if (!g.keys.fire) triggerFireball();
          g.keys.fire = true;
          break;
        case 'ShiftLeft': case 'ShiftRight': g.keys.run = true; break;
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const g = gameRef.current!;
      switch (e.code) {
        case 'ArrowLeft': case 'KeyA': g.keys.left = false; break;
        case 'ArrowRight': case 'KeyD': g.keys.right = false; break;
        case 'ArrowUp': case 'KeyW': case 'Space':
          g.keys.up = false;
          g.player.jumpHeld = false;
          break;
        case 'ArrowDown': case 'KeyS': g.keys.down = false; break;
        case 'KeyX': case 'KeyF': g.keys.fire = false; break;
        case 'ShiftLeft': case 'ShiftRight': g.keys.run = false; break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [paused, triggerJump, triggerFireball, onPauseToggle]);

  // Expose the touch handler for the on-screen controls.
  useEffect(() => {
    (window as any).marioControlsTrigger = handleTouchAction;
    return () => {
      delete (window as any).marioControlsTrigger;
    };
  }, [paused]);

  // Development-only introspection hook. Lets the automated test-suite drive the
  // game (teleport, force a form, take damage) and read internal state.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as any).__dshGameState = () => {
      const g = gameRef.current!;
      return {
        score: g.score,
        coins: g.coins,
        lives: g.lives,
        marioForm: g.marioForm,
        combo: g.combo,
        bossActive: g.bossActive,
        bossHealth: g.bossHealth,
        bossX: g.bossX,
        bossY: g.bossY,
        playerX: g.player.x,
        playerY: g.player.y,
        playerVY: g.player.vy,
        playerVX: g.player.vx,
        playerGrounded: g.player.isGrounded,
        cameraX: g.cameraX,
        lookAhead: g.lookAhead,
        inSecretArea: g.inSecretArea,
        secretFound: g.secretFound,
        checkpoints: g.checkpoints.map(c => ({ col: c.col, active: c.active })),
        stats: g.stats
      };
    };
    (window as any).__dshDebug = {
      teleport: (x: number) => {
        const g = gameRef.current!;
        g.player.x = x;
        g.player.vx = 0;
        g.player.vy = 0;
        // Land on top of whatever solid block occupies this column.
        const col = Math.floor((x + g.player.width / 2) / g.gridSize);
        let top = g.groundRow;
        for (let r = 0; r < g.groundRow; r++) {
          const b = g.blockIndex.get(`${col},${r}`);
          if (b && isSolid(b.type)) { top = r; break; }
        }
        g.player.y = top * g.gridSize - g.player.height;
        g.cameraTarget = Math.max(0, x - 250);
        g.cameraSnap = true;
      },
      setForm: (form: MarioForm) => {
        const g = gameRef.current!;
        g.marioForm = form;
        g.player.height = form === 'SMALL' ? 28 : 36;
      },
      damage: () => handleHazardDamage('DEBUG'),
      setDown: (down: boolean) => {
        gameRef.current!.keys.down = down;
      },
      snapshot: () => (window as any).__dshGameState()
    };
    return () => {
      delete (window as any).__dshGameState;
      delete (window as any).__dshDebug;
    };
  }, []);

  const handleTouchAction = (key: 'left' | 'right' | 'up' | 'down' | 'fire' | 'run', pressed: boolean) => {
    const g = gameRef.current!;
    if (g.winSequence || paused) return;
    g.keys[key] = pressed;
    if (pressed) {
      if (key === 'up') triggerJump();
      else if (key === 'fire') triggerFireball();
    } else if (key === 'up') {
      g.player.jumpHeld = false;
    }
  };

  // ---------------------------------------------------------------------------
  // Main loop
  // ---------------------------------------------------------------------------

  useEffect(() => {
    let frameId: number;
    let last = performance.now();
    let acc = 0;
    const STEP = 1000 / 60;

    const loop = (now: number) => {
      frameId = requestAnimationFrame(loop);
      if (paused) {
        last = now;
        return;
      }
      // Fixed timestep so physics is frame-rate independent.
      acc += Math.min(now - last, 100);
      last = now;
      let steps = 0;
      while (acc >= STEP && steps < 5) {
        acc -= STEP;
        steps++;
        updatePhysics();
      }
      drawGame();
    };

    frameId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frameId);
  }, [paused, stage]);

  // ---------------------------------------------------------------------------
  // Physics
  // ---------------------------------------------------------------------------

  const updatePhysics = () => {
    const g = gameRef.current!;
    const p = g.player;
    g.frame++;

    if (g.winSequence) {
      g.winSequenceTimer++;
      p.vx = 1.0;
      p.x += p.vx;
      p.vy = Math.min(3, p.vy + 0.3);
      p.y += p.vy;
      if (g.winSequenceTimer % 3 === 0) {
        spawnParticles(p.x + 10, p.y + 10, 'SHINE', '#facc15', 2);
      }
      if (g.winSequenceTimer > 150) {
        finishLevel();
      }
      return;
    }

    g.elapsedTime += 1 / 60;
    g.stats.time = g.elapsedTime;

    // ---- Star power --------------------------------------------------------
    if (g.isStarActive) {
      g.starTimer--;
      if (g.starTimer <= 0) {
        g.isStarActive = false;
        audio.restartCurrentTrack();
        onScoreUpdate(g.score, g.coins, g.lives, g.marioForm, g.isStarActive, g.combo, g.stats);
      }
      if (g.starTimer % 2 === 0) {
        const rainbow = ['#f59e0b', '#3b82f6', '#10b981', '#ef4444', '#ec4899'];
        const c = rainbow[Math.floor(Math.random() * rainbow.length)];
        spawnParticles(p.x + Math.random() * p.width, p.y + Math.random() * p.height, 'SHINE', c, 2);
      }
    }

    if (g.invincibleTimer > 0) g.invincibleTimer--;
    if (p.invulnTimer > 0) p.invulnTimer--;
    if (g.comboTimer > 0) {
      g.comboTimer--;
      if (g.comboTimer === 0) {
        g.combo = 0;
        onScoreUpdate(g.score, g.coins, g.lives, g.marioForm, g.isStarActive, g.combo, g.stats);
      }
    }

    // ---- Moving platforms --------------------------------------------------
    for (const pl of g.platforms) {
      const prevX = pl.x;
      const prevY = pl.y;
      pl.t += pl.speed / 60;
      const off = Math.sin(pl.t) * pl.range;
      if (pl.axis === 'HORIZONTAL') {
        pl.x = pl.baseX + off;
        pl.y = pl.baseY;
      } else {
        pl.x = pl.baseX;
        pl.y = pl.baseY + off;
      }
      pl.dx = pl.x - prevX;
      pl.dy = pl.y - prevY;
    }

    // ---- Horizontal movement ----------------------------------------------
    const baseSpeed =
      g.marioForm === 'SMALL' ? PHYS.smallSpeed :
      g.marioForm === 'BIG' ? PHYS.bigSpeed : PHYS.fireSpeed;
    // Running (or star power) pushes the top speed well past the base speed.
    const running = g.keys.run || g.isStarActive;
    const starBoost = g.isStarActive ? 1.25 : 1;
    const maxSpeed = running
      ? Math.max(baseSpeed, PHYS.runSpeed) * starBoost
      : baseSpeed * starBoost;

    const accel = p.isGrounded ? PHYS.baseAccel : PHYS.baseAccel * PHYS.airControl;

    if (g.keys.left && !g.keys.right) {
      const turning = p.vx > 0.5;
      p.vx = Math.max(-maxSpeed, p.vx - (turning ? PHYS.turnBoost : accel));
      p.facing = -1;
      p.runAnimationTimer++;
    } else if (g.keys.right && !g.keys.left) {
      const turning = p.vx < -0.5;
      p.vx = Math.min(maxSpeed, p.vx + (turning ? PHYS.turnBoost : accel));
      p.facing = 1;
      p.runAnimationTimer++;
    } else {
      p.vx *= PHYS.friction;
      if (Math.abs(p.vx) < 0.1) {
        p.vx = 0;
        p.runAnimationTimer = 0;
      }
    }

    p.x += p.vx;
    resolveCollisionsHorizontal();

    // ---- Gravity (variable jump height) -----------------------------------
    let gravity = PHYS.gravity;
    if (p.vy < 0) {
      if (p.jumpHeld && g.keys.up) {
        gravity = PHYS.gravityHeld; // holding keeps the jump floating
      } else {
        gravity = PHYS.gravityCut; // released -> cut the jump short
      }
    }
    p.vy = Math.min(PHYS.maxFall, p.vy + gravity);
    p.y += p.vy;
    p.wasGrounded = p.isGrounded;
    p.isGrounded = false;
    resolveCollisionsVertical();

    // Carry the player along with any platform they stand on.
    for (const pl of g.platforms) {
      if (
        p.x + p.width > pl.x && p.x < pl.x + pl.w &&
        p.y + p.height >= pl.y - 6 && p.y + p.height <= pl.y + pl.h + 8 &&
        p.vy >= 0
      ) {
        p.y = pl.y - p.height;
        p.vy = 0;
        p.isGrounded = true;
        p.x += pl.dx;
        p.y += pl.dy;
        break;
      }
    }

    // ---- Coyote time & jump buffer ----------------------------------------
    if (p.isGrounded) {
      p.coyote = PHYS.coyoteFrames;
      p.doubleJumpsUsed = 0;
      p.stompChain = 0;
    } else if (p.coyote > 0) {
      p.coyote--;
    }
    if (p.jumpBuffer > 0) {
      p.jumpBuffer--;
      if (p.isGrounded || p.coyote > 0) {
        p.vy = -PHYS.jumpForce;
        p.isGrounded = false;
        p.coyote = 0;
        p.jumpBuffer = 0;
        p.jumpHeld = true;
        p.doubleJumpsUsed = 1;
        audio.playSFX('JUMP');
        spawnParticles(p.x + p.width / 2, p.y + p.height, 'DEBRIS', '#ffffff', 5);
      }
    }

    // ---- Secret room warp --------------------------------------------------
    if (g.keys.down && p.isGrounded) {
      const gridX = Math.floor((p.x + p.width / 2) / g.gridSize);
      const gridY = Math.floor((p.y + p.height + 2) / g.gridSize);
      const blockStand = getBlockAtGrid(gridX, gridY);
      const isPipe = blockStand && blockStand.type.startsWith('PIPE');
      if (isPipe) {
        if (g.inSecretArea) {
          // Only the actual exit pipe leaves the room.
          const exitCol = g.def.secret?.exitCol;
          if (exitCol !== undefined && Math.abs(gridX - exitCol) <= 1) {
            exitSecretArea();
          }
        } else {
          const entrance = g.def.secret?.entranceCol;
          if (entrance !== undefined && Math.abs(gridX - entrance) <= 1) {
            enterSecretArea();
          }
        }
      }
    }

    // ---- Bottomless pit ----------------------------------------------------
    if (p.y > g.worldRows * g.gridSize) {
      handlePlayerDeath();
      return;
    }

    updateActors();
    updateFireballs();
    updateBouncingCoins();
    updateParticles();
    updateFloatingTexts();

    // ---- Checkpoints -------------------------------------------------------
    for (const cp of g.checkpoints) {
      if (!cp.active && p.x > cp.x) {
        cp.active = true;
        audio.playSFX('CHECKPOINT');
        spawnParticles(cp.x + 16, cp.y, 'SHINE', '#38bdf8', 16);
        addFloatingText(cp.x + 16, cp.y - 12, 'CHECKPOINT!', '#38bdf8');
        g.score += 500;
        onScoreUpdate(g.score, g.coins, g.lives, g.marioForm, g.isStarActive, g.combo, g.stats);
      }
    }

    // ---- Secret room hint --------------------------------------------------
    if (!g.inSecretArea && !g.seenSecretHint && g.def.secret) {
      const entrance = g.def.secret.entranceCol;
      const dist = Math.abs(p.x / g.gridSize - entrance);
      if (dist < 7 && p.isGrounded) {
        g.seenSecretHint = true;
        addFloatingText(p.x + 16, p.y - 20, '↓ 按下方向键试试？', '#34d399');
      }
    }

    // ---- Camera ------------------------------------------------------------
    // A smooth, frame-rate independent follow camera.
    //
    // Two things made the old camera feel jerky:
    //  1. The look-ahead offset flipped instantly when the player turned, so the
    //     target jumped 120px in one frame.
    //  2. The follow used a fixed `* 0.12` lerp, which is frame-rate dependent
    //     and leaves a visible rubber-band lag at low speeds.
    //
    // Now the look-ahead is eased towards the facing direction and the camera
    // uses an exponential (framerate independent) smoothing.
    const canvasWidth = canvasRef.current?.width || 768;
    const worldWidth = g.worldCols * g.gridSize;
    const maxCameraX = Math.max(0, worldWidth - canvasWidth);

    // After a respawn the camera has to travel a long way. Glide there with an
    // ease-out instead of cutting, so the transition reads as a whip-pan rather
    // than a glitch. The rate ramps up briefly (to cover the distance) and then
    // eases off (so it settles gently).
    if (g.cameraSnap) {
      const gap = g.cameraTarget - g.cameraX;
      if (Math.abs(gap) < 1) {
        g.cameraSnap = false;
        g.cameraX = g.cameraTarget;
      } else {
        // Ease-out: fast at the start, slow at the end — but capped so even the
        // first frame never moves more than a readable amount.
        const t = Math.min(1, Math.abs(gap) / 420);
        const rate = 1 - Math.exp(-(6 + 22 * t) / 60);
        const step = gap * rate;
        const MAX_STEP = 26; // px per frame
        g.cameraX += Math.abs(step) > MAX_STEP ? Math.sign(step) * MAX_STEP : step;
      }
    }

    // Ease the look-ahead so turning around does not snap the camera.
    const desiredLookAhead = p.facing * 52;
    g.lookAhead += (desiredLookAhead - g.lookAhead) * (1 - Math.exp(-6 / 60));

    const target = p.x + p.width / 2 - canvasWidth / 2 + g.lookAhead;

    // Exponential smoothing: the rate is per-second, so the feel is identical
    // whether the game runs at 30fps, 60fps or 144fps.
    if (!g.cameraSnap) {
      const followRate = 1 - Math.exp(-9 / 60);
      g.cameraX += (target - g.cameraX) * followRate;
    }

    // Clamp without snapping: only pull back in when the camera would leave the
    // world, and never push past the edges.
    if (g.cameraX < 0) {
      g.cameraX += (0 - g.cameraX) * (1 - Math.exp(-14 / 60));
    } else if (g.cameraX > maxCameraX) {
      g.cameraX += (maxCameraX - g.cameraX) * (1 - Math.exp(-14 / 60));
    }
    // Hard clamp with a tiny margin so we never show the void beyond the level.
    g.cameraX = Math.max(-2, Math.min(maxCameraX + 2, g.cameraX));
  };

  // ---------------------------------------------------------------------------
  // Block helpers
  // ---------------------------------------------------------------------------

  const getBlockAtGrid = (col: number, row: number): Block | null => {
    const g = gameRef.current!;
    if (col < 0 || col >= g.worldCols || row < 0 || row >= g.worldRows) return null;
    return g.blockIndex.get(`${col},${row}`) ?? null;
  };

  const isSolid = (type: BlockType): boolean => {
    return SOLID_TYPES.has(type);
  };

  const isBlockSolid = (block: Block): boolean => {
    // The walkthrough secret walls stay passable.
    if (block.isSecret) return false;
    return isSolid(block.type);
  };

  const resolveCollisionsHorizontal = () => {
    const g = gameRef.current!;
    const p = g.player;
    const leftCol = Math.floor(p.x / g.gridSize);
    const rightCol = Math.floor((p.x + p.width) / g.gridSize);
    const topRow = Math.floor(p.y / g.gridSize);
    const bottomRow = Math.floor((p.y + p.height - 1) / g.gridSize);

    if (p.x < 0) { p.x = 0; p.vx = 0; }

    for (let r = topRow; r <= bottomRow; r++) {
      const blockL = getBlockAtGrid(leftCol, r);
      if (blockL && isBlockSolid(blockL)) {
        p.x = (leftCol + 1) * g.gridSize;
        p.vx = 0;
      }
      const blockR = getBlockAtGrid(rightCol, r);
      if (blockR && isBlockSolid(blockR)) {
        p.x = rightCol * g.gridSize - p.width;
        p.vx = 0;
      }
    }
  };

  const resolveCollisionsVertical = () => {
    const g = gameRef.current!;
    const p = g.player;
    const leftCol = Math.floor(p.x / g.gridSize);
    const rightCol = Math.floor((p.x + p.width - 1) / g.gridSize);
    const topRow = Math.floor(p.y / g.gridSize);
    const bottomRow = Math.floor((p.y + p.height) / g.gridSize);

    for (let c = leftCol; c <= rightCol; c++) {
      const blockB = getBlockAtGrid(c, bottomRow);
      if (blockB) {
        if (blockB.type === 'LAVA') {
          handleHazardDamage('LAVA');
          return;
        }
        if (blockB.type === 'WATER') {
          // Water slows you down and lets you swim upward.
          p.vy = Math.min(p.vy, 1.2);
          p.vy -= 0.18;
          if (g.keys.up) p.vy = -2.4;
          continue;
        }
        if (isBlockSolid(blockB)) {
          p.y = bottomRow * g.gridSize - p.height;
          p.vy = 0;
          p.isGrounded = true;
          p.doubleJumpsUsed = 0;
        }
      }

      const blockT = getBlockAtGrid(c, topRow);
      if (blockT && isBlockSolid(blockT) && p.vy < 0) {
        p.y = (topRow + 1) * g.gridSize;
        p.vy = 0.5;
        handleBlockHit(blockT);
      } else if (!blockT && p.vy < 0) {
        if (checkAndSpawnInvisibleBlock(c, topRow)) {
          p.y = (topRow + 1) * g.gridSize;
          p.vy = 0.5;
        }
      }
    }
  };

  const checkAndSpawnInvisibleBlock = (col: number, row: number): boolean => {
    const g = gameRef.current!;
    if (g.inSecretArea) return false;
    const found = g.def.invisibleBlocks.find(([c, r]) => c === col && r === row);
    if (!found) return false;
    const awardItem = found[2];
    const newBlock: Block = { x: col, y: row, type: 'QUESTION_BLOCK', containsItem: awardItem, isRevealed: true };
    g.blocks.push(newBlock);
    g.blockIndex.set(`${col},${row}`, newBlock);
    handleBlockHit(newBlock);
    spawnParticles(col * g.gridSize + 16, row * g.gridSize + 16, 'PORTAL', '#38bdf8', 20);
    return true;
  };

  const handleBlockHit = (block: Block) => {
    const g = gameRef.current!;

    if (block.type === 'QUESTION_BLOCK') {
      if (block.isHit) return;
      block.isHit = true;
      block.hitTimer = 10;
      audio.playSFX('BLOCK_HIT');
      if (block.containsItem) spawnItem(block.x, block.y - 1, block.containsItem);
      // The boss arena keeps one refilling block so the player can never be locked out.
      if (!g.bossActive || block.x !== 141) {
        block.type = 'EMPTY_BLOCK';
        g.blockIndex.set(`${block.x},${block.y}`, block);
      }
    } else if (block.type === 'BRICK' || block.type === 'COAL_ORE' || block.type === 'PLANKS') {
      if (g.marioForm !== 'SMALL') {
        block.isBroken = true;
        g.blockIndex.delete(`${block.x},${block.y}`);
        audio.playSFX('BLOCK_BREAK');
        spawnParticles(block.x * g.gridSize + 16, block.y * g.gridSize + 16, 'DEBRIS', '#a16207', 8);
        g.score += 50;
        onScoreUpdate(g.score, g.coins, g.lives, g.marioForm, g.isStarActive, g.combo, g.stats);
      } else {
        block.isHit = true;
        block.hitTimer = 10;
        audio.playSFX('BLOCK_HIT');
      }
    }
  };

  const spawnItem = (col: number, row: number, type: ActorType) => {
    const g = gameRef.current!;
    if (type === 'COIN') {
      g.coins++;
      g.score += 200;
      audio.playSFX('COIN');
      g.bouncingCoins.push({ x: col * g.gridSize + 8, y: row * g.gridSize + g.gridSize, vy: -4.5, life: 25 });
      onScoreUpdate(g.score, g.coins, g.lives, g.marioForm, g.isStarActive, g.combo, g.stats);
    } else {
      audio.playSFX('SPAWN');
      g.actors.push({
        id: Math.random().toString(),
        type,
        x: col * g.gridSize + 4,
        y: row * g.gridSize,
        vx: type === 'FLOWER' ? 0 : 1.2,
        vy: -2.0,
        width: 24,
        height: 24,
        direction: 1,
        isGrounded: false,
        health: 1,
        state: 'SPAWNING',
        stateTimer: 20
      });
    }
  };

  // ---------------------------------------------------------------------------
  // Actors
  // ---------------------------------------------------------------------------

  const updateActors = () => {
    const g = gameRef.current!;
    const p = g.player;

    g.actors = g.actors.filter((act) => {
      if (act.y > g.worldRows * g.gridSize + 100) return false;
      if (act.hitFlash && act.hitFlash > 0) act.hitFlash--;

      // --- Boss projectiles -------------------------------------------------
      if (act.type === 'BOSS_FIRE') {
        act.x += act.vx;
        act.y += act.vy;
        if (Math.random() < 0.4) spawnParticles(act.x + 7, act.y + 7, 'FIRE', '#d946ef', 2);

        // Boss fireballs collide with solid blocks (so walls actually protect you).
        const col = Math.floor(act.x / g.gridSize);
        const row = Math.floor(act.y / g.gridSize);
        const wall = getBlockAtGrid(col, row);
        if (wall && isSolid(wall.type) && wall.type !== 'LAVA') {
          spawnParticles(act.x, act.y, 'FIRE', '#a21caf', 8);
          return false;
        }

        if (getIntersection(p, act) && !g.winSequence) {
          handleHazardDamage('BOSS_FIRE');
          return false;
        }
        if (act.x < g.cameraX - 100 || act.x > g.cameraX + 1100 ||
            act.y < -100 || act.y > g.worldRows * g.gridSize + 100) {
          return false;
        }
        return true;
      }

      if (act.state === 'SPAWNING') {
        act.y += act.vy;
        act.stateTimer--;
        if (act.stateTimer <= 0) { act.state = 'WALKING'; act.vy = 0; }
        return true;
      }

      // --- Per-type AI ------------------------------------------------------
      switch (act.type) {
        case 'SPIDER':
          updateSpider(act);
          break;
        case 'SLIME':
          updateSlime(act);
          break;
        case 'ENDERMAN':
          updateEnderman(act);
          break;
        case 'BLAZE':
          updateBlaze(act);
          break;
        case 'SKELETON':
          updateSkeleton(act);
          break;
        case 'CREEPER':
          updateCreeper(act);
          break;
        case 'SHELL':
          if (act.state === 'SHELL_SLIDING') {
            act.x += act.direction * 5.2 * mode.enemySpeedMul;
            resolveActorHorizontalCollision(act, act.direction * 5.2);
            // Sliding shells destroy other enemies.
            for (const other of g.actors) {
              if (other.id !== act.id && other.type !== 'SHELL' &&
                  other.type !== 'COIN' && other.type !== 'STAR' &&
                  other.type !== 'MUSHROOM' && other.type !== 'FLOWER' &&
                  getIntersection(act, other)) {
                audio.playSFX('STOMP');
                spawnParticles(other.x + 12, other.y + 12, 'DEBRIS', '#ef4444', 8);
                other.y = 9999;
              }
            }
          }
          break;
        default: {
          // ZOMBIE / TURTLE: standard patrol.
          if (act.type !== 'FLOWER') {
            act.vy = Math.min(8.0, act.vy + 0.3);
            act.y += act.vy;
            act.isGrounded = false;
            resolveActorVerticalCollision(act);
          }
          if (act.type !== 'FLOWER' && act.state !== 'SHELL_STATIONARY') {
            const vx = act.vx * mode.enemySpeedMul;
            act.x += vx;
            resolveActorHorizontalCollision(act, vx);
          }
        }
      }

      // --- Player collision -------------------------------------------------
      if (getIntersection(p, act) && !g.winSequence) {
        if (act.type === 'MUSHROOM') {
          g.marioForm = g.marioForm === 'SMALL' ? 'BIG' : 'FIRE';
          p.height = 36;
          g.score += 1000;
          audio.playSFX('POWER_UP');
          onScoreUpdate(g.score, g.coins, g.lives, g.marioForm, g.isStarActive, g.combo, g.stats);
          spawnParticles(p.x + 10, p.y + 10, 'SHINE', '#ef4444', 12);
          return false;
        }
        if (act.type === 'FLOWER') {
          g.marioForm = 'FIRE';
          p.height = 36;
          g.score += 1000;
          audio.playSFX('POWER_UP');
          onScoreUpdate(g.score, g.coins, g.lives, g.marioForm, g.isStarActive, g.combo, g.stats);
          spawnParticles(p.x + 10, p.y + 10, 'FIRE', '#f97316', 15);
          return false;
        }
        if (act.type === 'STAR') {
          g.isStarActive = true;
          g.starTimer = PHYS.starFrames;
          g.score += 1000;
          audio.playSFX('POWER_UP');
          audio.startMusicVariant(musicTrackFor(stage, g.def.theme), 'STAR');
          onScoreUpdate(g.score, g.coins, g.lives, g.marioForm, g.isStarActive, g.combo, g.stats);
          addFloatingText(p.x + 16, p.y - 10, 'STAR POWER!', '#facc15');
          return false;
        }
        if (act.type === 'COIN') {
          g.coins++;
          g.score += 200;
          audio.playSFX('COIN');
          onScoreUpdate(g.score, g.coins, g.lives, g.marioForm, g.isStarActive, g.combo, g.stats);
          spawnParticles(act.x + 12, act.y + 12, 'SHINE', '#ffd700', 10);
          return false;
        }

        if (ENEMY_TYPES.has(act.type)) {
          if (g.isStarActive) {
            audio.playSFX('STOMP');
            awardKill(act, 200, 'STAR');
            return false;
          }
          // Stomp check: falling and the feet were above the enemy last frame.
          const stompYThreshold = p.y + p.height - Math.max(0, p.vy);
          const isStomping = p.vy > 0 && stompYThreshold <= act.y + 14;

          if (isStomping) {
            audio.playSFX('STOMP');
            p.vy = -5.4;
            p.stompChain++;
            p.airCombo++;

            if (act.type === 'TURTLE') {
              act.type = 'SHELL';
              act.state = 'SHELL_STATIONARY';
              act.vx = 0;
              act.height = 18;
              act.width = 18;
              act.y = act.y + 6;
              awardKill(act, 200, 'STOMP');
              return true;
            }
            if (act.type === 'SHELL') {
              if (act.state === 'SHELL_STATIONARY') {
                act.state = 'SHELL_SLIDING';
                act.direction = p.facing;
                awardKill(act, 100, 'STOMP');
              } else {
                act.state = 'SHELL_STATIONARY';
                act.vx = 0;
              }
              return true;
            }
            // Air-stomp chains pay more.
            const chainMul = Math.min(4, 1 + (p.stompChain - 1) * 0.5);
            awardKill(act, Math.round(200 * chainMul), 'STOMP');
            return false;
          }

          // Not stomping.
          if (act.type === 'SHELL' && act.state === 'SHELL_STATIONARY') {
            act.state = 'SHELL_SLIDING';
            act.direction = p.x < act.x ? 1 : -1;
            audio.playSFX('STOMP');
          } else {
            handleHazardDamage('ENEMY');
            return true;
          }
        }
      }

      return true;
    });

    // --- Boss update -------------------------------------------------------
    if (g.bossActive) updateBossPattern();

    // --- Exit trigger ------------------------------------------------------
    const exitBlock = g.blocks.find(b => b.type === 'FLAG_POLE' || b.type === 'END_PORTAL');
    if (exitBlock) {
      const exitColPixels = exitBlock.x * g.gridSize;
      const dx = Math.abs((p.x + p.width / 2) - (exitColPixels + 16));
      if (dx < 22 && p.y < 14 * g.gridSize) {
        // The End portal only opens once the dragon is defeated.
        if (!g.bossActive || g.bossHealth <= 0) {
          g.winSequence = true;
          g.winSequenceTimer = 0;
          audio.playSFX('WIN');
          g.score += 2000;
          onScoreUpdate(g.score, g.coins, g.lives, g.marioForm, g.isStarActive, g.combo, g.stats);
        }
      }
    }
  };

  /** Award points for a kill, tracking the combo multiplier. */
  const awardKill = (act: Actor, base: number, kind: string) => {
    const g = gameRef.current!;
    g.combo++;
    g.comboTimer = COMBO_WINDOW;
    if (g.combo > g.maxCombo) g.maxCombo = g.combo;
    g.stats.maxCombo = g.maxCombo;
    g.stats.enemiesDefeated++;

    const comboMul = Math.min(5, 1 + (g.combo - 1) * 0.25);
    const gained = Math.round(base * comboMul * mode.scoreMul);
    g.score += gained;

    if (g.combo > 1) {
      audio.setComboTier(Math.min(8, g.combo));
      audio.playSFX('COMBO');
      // Stage 1-1 is the tutorial and shows the point value; from 1-2 onwards
      // the running score stays hidden, so only the multiplier is shown.
      const label = showLiveScore
        ? `x${g.combo} COMBO! +${gained}`
        : `x${g.combo} COMBO!`;
      addFloatingText(
        act.x + 12, act.y - 6,
        label,
        g.combo >= 5 ? '#f472b6' : g.combo >= 3 ? '#fbbf24' : '#e2e8f0'
      );
    }

    // Air-stomp chains get an extra callout.
    if (g.player.airCombo > 1) {
      addFloatingText(act.x + 12, act.y - 22, `AIR x${g.player.airCombo}`, '#38bdf8');
    }

    onScoreUpdate(g.score, g.coins, g.lives, g.marioForm, g.isStarActive, g.combo, g.stats);
  };

  // --- Individual enemy AI --------------------------------------------------

  const updateSpider = (act: Actor) => {
    const g = gameRef.current!;
    // Spiders climb along walls and ceilings, dropping onto the player.
    if (act.stateTimer === undefined) act.stateTimer = 0;
    act.stateTimer--;
    if (act.stateTimer <= 0) {
      act.stateTimer = 40 + Math.floor(Math.random() * 50);
      act.direction = (Math.random() < 0.5 ? 1 : -1) as 1 | -1;
    }
    act.vy = Math.min(8, act.vy + 0.3);
    act.y += act.vy;

    // Wall climb: if a wall is ahead, climb it.
    const aheadCol = act.direction === 1
      ? Math.floor((act.x + act.width + 3) / g.gridSize)
      : Math.floor((act.x - 3) / g.gridSize);
    const midRow = Math.floor((act.y + act.height / 2) / g.gridSize);
    const ahead = getBlockAtGrid(aheadCol, midRow);
    if (ahead && isSolid(ahead.type)) {
      act.y -= 1.4;
      act.vy = -1.2;
    } else {
      act.x += act.direction * 1.5 * mode.enemySpeedMul;
    }

    // Descend toward the player when directly above.
    const p = g.player;
    if (Math.abs(p.x - act.x) < 40 && p.y > act.y) {
      act.vy = Math.min(4, act.vy + 0.4);
    }
  };

  const updateSlime = (act: Actor) => {
    const g = gameRef.current!;
    const p = g.player;
    act.cooldown = (act.cooldown ?? 0) - 1;
    if (act.isGrounded && act.cooldown <= 0) {
      act.cooldown = 55 + Math.floor(Math.random() * 30);
      // Hop toward the player.
      const dir = p.x < act.x ? -1 : 1;
      act.vx = dir * 2.1 * mode.enemySpeedMul;
      act.vy = -5.2;
      act.isGrounded = false;
    }
    act.vy = Math.min(8, act.vy + 0.3);
    act.y += act.vy;
    act.isGrounded = false;
    resolveActorVerticalCollision(act);
    act.x += act.vx;
    resolveActorHorizontalCollision(act, act.vx);
  };

  const updateEnderman = (act: Actor) => {
    const g = gameRef.current!;
    const p = g.player;
    act.cooldown = (act.cooldown ?? 60) - 1;
    if (act.cooldown <= 0) {
      act.cooldown = 80 + Math.floor(Math.random() * 70);
      // Teleport toward the player, staying on solid ground when possible.
      const targetX = p.x + (Math.random() < 0.5 ? -70 : 70);
      const targetY = p.y;
      spawnParticles(act.x + 12, act.y + 14, 'PORTAL', '#a855f7', 18);
      act.x = Math.max(0, targetX);
      act.y = targetY;
      act.vy = 0;
      act.vx = p.x < act.x ? -1.4 : 1.4;
      spawnParticles(act.x + 12, act.y + 14, 'PORTAL', '#c026d3', 18);
    }
    act.vy = Math.min(8, act.vy + 0.3);
    act.y += act.vy;
    act.isGrounded = false;
    resolveActorVerticalCollision(act);
    act.x += act.vx;
    resolveActorHorizontalCollision(act, act.vx);
  };

  const updateBlaze = (act: Actor) => {
    const g = gameRef.current!;
    const p = g.player;
    // Blazes hover and fire three-shot volleys.
    act.vy = Math.min(8, act.vy + 0.3);
    act.y += act.vy;
    act.isGrounded = false;
    // Only shoot (and make noise) when near the player; off-screen blazes
    // otherwise pepper the endless run with fireball chirps.
    if (Math.abs(act.x - p.x) > 900) return;
    act.cooldown = (act.cooldown ?? 90) - 1;
    if (act.cooldown <= 0) {
      act.cooldown = 110 + Math.floor(Math.random() * 60);
      for (let i = 0; i < 3; i++) {
        const dx = p.x - act.x;
        const dy = p.y + 10 - act.y;
        const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
        g.actors.push({
          id: Math.random().toString(),
          type: 'BOSS_FIRE',
          x: act.x,
          y: act.y + 8,
          vx: (dx / dist) * 4.2,
          vy: (dy / dist) * 4.2,
          width: 12,
          height: 12,
          direction: 1,
          isGrounded: false,
          health: 1,
          state: 'WALKING',
          stateTimer: 0
        });
      }
      audio.playSFX('FIREBALL');
      spawnParticles(act.x + 12, act.y + 8, 'FIRE', '#fbbf24', 8);
    }
  };

  const updateSkeleton = (act: Actor) => {
    const g = gameRef.current!;
    act.vy = Math.min(8, act.vy + 0.3);
    act.y += act.vy;
    act.isGrounded = false;
    resolveActorVerticalCollision(act);
    act.x += act.vx * mode.enemySpeedMul;
    resolveActorHorizontalCollision(act, act.vx);
    // Only lob a bone (with its SFX) when the skeleton is near the player.
    if (Math.abs(act.x - g.player.x) > 900) return;
    act.cooldown = (act.cooldown ?? 100) - 1;
    if (act.cooldown <= 0) {
      act.cooldown = 120 + Math.floor(Math.random() * 70);
      // Lobs a bone in an arc.
      g.actors.push({
        id: Math.random().toString(),
        type: 'BOSS_FIRE',
        x: act.x + 12,
        y: act.y,
        vx: (g.player.x > act.x ? 1 : -1) * 3.2,
        vy: -3.4,
        width: 10,
        height: 10,
        direction: 1,
        isGrounded: false,
        health: 1,
        state: 'WALKING',
        stateTimer: 0
      });
      audio.playSFX('FIREBALL');
    }
  };

  const updateCreeper = (act: Actor) => {
    const g = gameRef.current!;
    const p = g.player;
    const dx = Math.abs((p.x + p.width / 2) - (act.x + act.width / 2));
    const dy = Math.abs((p.y + p.height / 2) - (act.y + act.height / 2));

    if (dx < 72 && dy < 62) {
      if (act.state !== 'EXPLODING') {
        act.state = 'EXPLODING';
        act.stateTimer = 48;
      } else {
        act.stateTimer--;
        if (act.stateTimer % 3 === 0) {
          spawnParticles(act.x + 12, act.y + 12, 'EXPLOSION', '#ffffff', 2);
        }
        if (act.stateTimer <= 0) {
          audio.playSFX('EXPLODE');
          spawnParticles(act.x + 12, act.y + 12, 'EXPLOSION', '#22c55e', 26);
          const blastDx = Math.abs(p.x - act.x);
          const blastDy = Math.abs(p.y - act.y);
          if (blastDx < 78 && blastDy < 68) handleHazardDamage('EXPLOSION');
          // The blast also breaks nearby blocks.
          for (const b of g.blocks) {
            if (b.type === 'BRICK' || b.type === 'COAL_ORE') {
              if (Math.abs(b.x * g.gridSize - act.x) < 80 && Math.abs(b.y * g.gridSize - act.y) < 70) {
                b.isBroken = true;
                g.blockIndex.delete(`${b.x},${b.y}`);
                spawnParticles(b.x * g.gridSize + 16, b.y * g.gridSize + 16, 'DEBRIS', '#a16207', 6);
              }
            }
          }
          return;
        }
      }
    } else if (act.state === 'EXPLODING') {
      act.state = 'STATIONARY';
      act.stateTimer = 0;
    }
  };

  const resolveActorVerticalCollision = (act: Actor) => {
    const g = gameRef.current!;
    const colMid = Math.floor((act.x + act.width / 2) / g.gridSize);
    const rowBottom = Math.floor((act.y + act.height) / g.gridSize);
    const blockB = getBlockAtGrid(colMid, rowBottom);
    if (blockB && isSolid(blockB.type)) {
      act.y = rowBottom * g.gridSize - act.height;
      act.vy = 0;
      act.isGrounded = true;
    }
  };

  const resolveActorHorizontalCollision = (act: Actor, currentVx: number) => {
    const g = gameRef.current!;
    const colCheck = currentVx > 0
      ? Math.floor((act.x + act.width) / g.gridSize)
      : Math.floor(act.x / g.gridSize);
    const rowMid = Math.floor((act.y + act.height / 2) / g.gridSize);
    const blockH = getBlockAtGrid(colCheck, rowMid);
    if (blockH && isSolid(blockH.type)) {
      act.vx *= -1;
      act.direction = act.direction === 1 ? -1 : 1;
      if (currentVx > 0) act.x = colCheck * g.gridSize - act.width - 2;
      else act.x = (colCheck + 1) * g.gridSize + 2;
    }
    if (act.isGrounded && act.type !== 'SHELL') {
      const colEdge = act.direction === 1
        ? Math.floor((act.x + act.width + 4) / g.gridSize)
        : Math.floor((act.x - 4) / g.gridSize);
      const rowEdge = Math.floor((act.y + act.height + 4) / g.gridSize);
      const blockEdge = getBlockAtGrid(colEdge, rowEdge);
      if (!blockEdge || blockEdge.type === 'AIR') {
        act.vx *= -1;
        act.direction = act.direction === 1 ? -1 : 1;
      }
    }
  };

  // ---------------------------------------------------------------------------
  // Boss
  // ---------------------------------------------------------------------------

  const updateBossPattern = () => {
    const g = gameRef.current!;
    const def = g.bossDef!;

    // Phase transition: below half health the dragon gets faster and angrier.
    const phase = g.bossHealth <= g.bossMaxHealth / 2 ? 2 : 1;
    if (phase !== g.bossPhase) {
      g.bossPhase = phase;
      addFloatingText(g.bossX + 32, g.bossY - 10, 'PHASE 2!', '#f472b6');
      audio.playSFX('EXPLODE');
    }

    // Hover. The dragon stays low enough that the player can always reach its
    // head with a jump, so the fight is never unwinnable. The position is
    // clamped (not just reversed) so it can never drift out of reach.
    const hoverTop = 6 * g.gridSize;
    const hoverBottom = 9 * g.gridSize;
    g.bossY += g.bossVy * (g.bossPhase === 2 ? 1.8 : 1);
    if (g.bossY <= hoverTop) {
      g.bossY = hoverTop;
      g.bossVy = Math.abs(g.bossVy);
    } else if (g.bossY >= hoverBottom) {
      g.bossY = hoverBottom;
      g.bossVy = -Math.abs(g.bossVy);
    }

    // Chase the player horizontally. The dragon's HEAD is drawn to the left of
    // its origin, so we offset by that amount to put the head over the player.
    const headOffset = 24;
    const idealBossX = Math.max(
      (def.col - 10) * g.gridSize,
      Math.min((def.col + 12) * g.gridSize, g.player.x + headOffset + 10)
    );
    g.bossX += (idealBossX - g.bossX) * 0.05;

    // Only engage the player (dive + fireballs + their SFX) when the dragon is
    // actually close. In endless mode the dragon is active from the start but
    // sits far ahead in its arena; without this gate it spams EXPLODE/FIREBALL
    // sound effects for the whole run, which reads as "continuous noise".
    const inBossRange = Math.abs(g.bossX - g.player.x) < 1200;

    // Dive attack.
    if (inBossRange && def.dive && g.bossDiving) {
      g.bossDiving = false;
      g.bossAttackTimer = def.attackCooldown;
    }
    if (inBossRange && def.dive && !g.bossDiving && g.bossAttackTimer > def.attackCooldown - 30) {
      g.bossDiving = true;
      const dx = g.player.x - g.bossX;
      const dy = g.player.y - g.bossY;
      const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      g.bossVx = (dy / dist) * 4.2;
      g.bossX += (dx / dist) * 40;
      g.bossY += (dy / dist) * 40;
      g.bossDiving = true;
      g.bossAttackTimer = 0;
      audio.playSFX('EXPLODE');
    }

    // Fireball volley (also only when the dragon is near the player).
    if (inBossRange) {
      g.bossAttackTimer++;
      if (g.bossAttackTimer > def.attackCooldown) {
        g.bossAttackTimer = 0;
        audio.playSFX('FIREBALL');
        const shots = g.bossPhase === 2 ? 3 : 1;
        for (let i = 0; i < shots; i++) {
          const spread = (i - (shots - 1) / 2) * 0.35;
          const dx = g.player.x - g.bossX;
          const dy = g.player.y - g.bossY;
          const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
          const angle = Math.atan2(dy, dx) + spread;
          g.actors.push({
            id: Math.random().toString(),
            type: 'BOSS_FIRE',
            x: g.bossX,
            y: g.bossY + 20,
            vx: Math.cos(angle) * 4.5,
            vy: Math.sin(angle) * 4.5,
            width: 14,
            height: 14,
            direction: -1,
            isGrounded: false,
            health: 1,
            state: 'WALKING',
            stateTimer: 0
          });
        }
        spawnParticles(g.bossX, g.bossY + 20, 'FIRE', '#a21caf', 10);
      }
    }

    // --- Melee damage: the player can stomp the dragon's head ---------------
    const p = g.player;
    const headX = g.bossX - 24;
    const headY = g.bossY + 4;
    const headBox = { x: headX - 6, y: headY - 6, width: 40, height: 40 };
    if (getIntersection(p, headBox) && !g.winSequence) {
      // Landing on top of the head damages the dragon. Coming at it from the
      // side or from below hurts the player instead.
      const cameFromAbove = p.y + p.height - p.vy <= headY + 30;
      if (p.vy > 0 && cameFromAbove) {
        p.vy = -6.5;
        // Brief mercy window so the player is not hit again while bouncing off.
        g.invincibleTimer = 18;
        p.invulnTimer = 18;
        damageBoss(1);
      } else if (p.vy < 0 && p.y + p.height <= headY) {
        // Jumping up into the underside of the head also counts.
        p.vy = -4;
        g.invincibleTimer = 18;
        p.invulnTimer = 18;
        damageBoss(1);
      } else {
        handleHazardDamage('BOSS');
      }
    }
  };

  const damageBoss = (amount: number) => {
    const g = gameRef.current!;
    if (!g.bossActive) return;
    g.bossHealth -= amount;
    audio.playSFX('BOSS_HIT');
    spawnParticles(g.bossX, g.bossY + 20, 'EXPLOSION', '#a855f7', 15);
    g.score += 500 * mode.scoreMul;
    onScoreUpdate(g.score, g.coins, g.lives, g.marioForm, g.isStarActive, g.combo, g.stats);

    if (g.bossHealth <= 0) {
      g.bossActive = false;
      g.score += 10000 * mode.scoreMul;
      onScoreUpdate(g.score, g.coins, g.lives, g.marioForm, g.isStarActive, g.combo, g.stats);
      audio.playSFX('WIN');
      spawnParticles(g.bossX + 32, g.bossY + 24, 'EXPLOSION', '#ec4899', 60);
      // Clear the arena barrier so the portal is reachable.
      g.blocks = g.blocks.filter(b => b.x !== 145);
      g.blockIndex = new Map(g.blocks.map(b => [`${b.x},${b.y}`, b]));
      addFloatingText(g.bossX + 32, g.bossY, 'DRAGON SLAIN!', '#facc15');
    }
  };

  // ---------------------------------------------------------------------------
  // Fireballs
  // ---------------------------------------------------------------------------

  const updateFireballs = () => {
    const g = gameRef.current!;
    g.fireballs = g.fireballs.filter((fb) => {
      fb.life--;
      fb.x += fb.vx;
      fb.vy = Math.min(6.0, fb.vy + 0.3);
      fb.y += fb.vy;

      const colCell = Math.floor(fb.x / g.gridSize);
      const rowCell = Math.floor(fb.y / g.gridSize);
      const rowBottom = Math.floor((fb.y + 8) / g.gridSize);

      const blockBottom = getBlockAtGrid(colCell, rowBottom);
      if (blockBottom && isSolid(blockBottom.type) && blockBottom.x !== 145) {
        fb.vy = -3.8;
        fb.y = rowBottom * g.gridSize - 9;
      }
      const blockSide = getBlockAtGrid(colCell, rowCell);
      if (blockSide && isSolid(blockSide.type) && blockSide.x !== 145) {
        spawnParticles(fb.x, fb.y, 'FIRE', '#f97316', 5);
        return false;
      }

      // Fireballs destroy enemies.
      let hitEnemy = false;
      for (const act of g.actors) {
        if (!hitEnemy && ENEMY_TYPES.has(act.type)) {
          const dx = Math.abs(fb.x - act.x);
          const dy = Math.abs(fb.y - act.y);
          if (dx < act.width && dy < act.height) {
            hitEnemy = true;
            awardKill(act, 300, 'FIRE');
            act.y = 9999;
          }
        }
      }

      // Fireballs damage the boss.
      if (g.bossActive && !hitEnemy) {
        const dx = Math.abs(fb.x - g.bossX - 32);
        const dy = Math.abs(fb.y - g.bossY - 24);
        if (dx < 48 && dy < 48) {
          hitEnemy = true;
          damageBoss(1);
        }
      }

      if (hitEnemy) return false;
      if (fb.x < g.cameraX - 200 || fb.x > g.cameraX + 1200) return false;
      if (fb.life <= 0) return false;
      return true;
    });
  };

  const updateBouncingCoins = () => {
    const g = gameRef.current!;
    g.bouncingCoins = g.bouncingCoins.filter((coin) => {
      coin.y += coin.vy;
      coin.vy += 0.3;
      coin.life--;
      return coin.life > 0;
    });
  };

  const updateParticles = () => {
    const g = gameRef.current!;
    g.particles = g.particles.filter((p) => {
      p.x += p.vx;
      p.y += p.vy;
      if (p.type === 'FIRE') p.vy -= 0.02;
      p.life--;
      return p.life > 0;
    });
  };

  const updateFloatingTexts = () => {
    const g = gameRef.current!;
    g.floatingTexts = g.floatingTexts.filter((ft) => {
      ft.y += ft.vy;
      ft.vy *= 0.94;
      ft.life--;
      return ft.life > 0;
    });
  };

  // ---------------------------------------------------------------------------
  // Damage & death
  // ---------------------------------------------------------------------------

  const handleHazardDamage = (source: string) => {
    const g = gameRef.current!;
    if (g.isStarActive) return;
    if (g.invincibleTimer > 0) return;
    if (g.player.invulnTimer > 0) return;

    g.stats.damageTaken++;

    const p = g.player;
    if (g.marioForm === 'FIRE') {
      // FIRE downgrades to BIG but keeps its fire ability (no more soft-lock).
      g.marioForm = 'BIG';
      p.height = 36;
      g.invincibleTimer = PHYS.invulnFrames;
      p.invulnTimer = PHYS.invulnFrames;
      audio.playSFX('DAMAGE');
      onScoreUpdate(g.score, g.coins, g.lives, g.marioForm, g.isStarActive, g.combo, g.stats);
      spawnParticles(p.x + 10, p.y + 10, 'DEBRIS', '#ef4444', 8);
    } else if (g.marioForm === 'BIG') {
      if (mode.fragile) {
        // Hardcore: one hit from BIG is fatal.
        handlePlayerDeath();
        return;
      }
      g.marioForm = 'SMALL';
      p.height = 28;
      g.invincibleTimer = PHYS.invulnFrames;
      p.invulnTimer = PHYS.invulnFrames;
      audio.playSFX('DAMAGE');
      onScoreUpdate(g.score, g.coins, g.lives, g.marioForm, g.isStarActive, g.combo, g.stats);
      spawnParticles(p.x + 10, p.y + 10, 'DEBRIS', '#fbbf24', 8);
    } else {
      handlePlayerDeath();
    }
  };

  const handlePlayerDeath = () => {
    const g = gameRef.current!;
    // Guard against multiple deaths in the same frame (e.g. pit + boss contact).
    if (g.isDead) return;
    g.isDead = true;
    g.lives--;
    audio.playSFX('DAMAGE');
    audio.playSFX('DEATH');
    g.combo = 0;
    g.comboTimer = 0;

    if (mode.halveScoreOnDeath) {
      g.score = Math.floor(g.score / 2);
    }

    onMinusLife();

    if (g.lives <= 0) {
      g.lives = 0;
      onGameOver(g.score, g.coins, g.stats);
    } else {
      // Respawn at the last checkpoint (or the start) WITHOUT wiping progress.
      respawn();
      g.isDead = false;
    }
  };

  const respawn = () => {
    const g = gameRef.current!;
    const cp = [...g.checkpoints].reverse().find(c => c.active);
    const startX = cp ? cp.x : 80;
    const startY = cp ? cp.y : (g.groundRow - 2) * g.gridSize;

    g.player.x = startX;
    g.player.y = startY;
    g.player.vx = 0;
    g.player.vy = 0;
    g.player.isGrounded = false;
    g.player.doubleJumpsUsed = 0;
    g.player.coyote = 0;
    g.player.jumpBuffer = 0;
    g.player.stompChain = 0;
    g.player.airCombo = 0;
    g.marioForm = 'SMALL';
    g.player.height = 28;
    g.invincibleTimer = 60;
    g.player.invulnTimer = 60;
    g.isStarActive = false;
    g.starTimer = 0;
    g.fireballs = [];
    g.particles = [];
    g.bouncingCoins = [];

    // Do NOT snap the camera. Tell the smooth follow to glide to the respawn
    // point instead — a hard camera cut here was the most jarring artefact in
    // the whole game.
    g.cameraTarget = Math.max(0, startX - 250);
    g.cameraSnap = true;

    // Reset the enemies so they do not immediately spawn on top of the player.
    g.actors = g.actors.filter(a => a.type === 'COIN' || a.type === 'STAR' || a.type === 'MUSHROOM' || a.type === 'FLOWER');

    audio.restartCurrentTrack();
    spawnParticles(g.player.x + 14, g.player.y + 14, 'PORTAL', '#38bdf8', 24);
  };

  const finishLevel = () => {
    const g = gameRef.current!;
    // Completion bonuses.
    const timeBonus = g.elapsedTime <= g.def.parTime ? 3000 : Math.max(0, 2000 - Math.floor((g.elapsedTime - g.def.parTime) * 20));
    const coinBonus = g.coins * 100;
    const flawlessBonus = g.stats.damageTaken === 0 ? 5000 : 0;
    const secretBonus = g.secretFound ? 3000 : 0;
    const comboBonus = g.maxCombo * 250;
    g.score += (timeBonus + coinBonus + flawlessBonus + secretBonus + comboBonus) * mode.scoreMul;
    onScoreUpdate(g.score, g.coins, g.lives, g.marioForm, g.isStarActive, g.combo, g.stats);
    onVictory(g.score, g.coins, g.stats);
  };

  // ---------------------------------------------------------------------------
  // Secret rooms
  // ---------------------------------------------------------------------------

  const enterSecretArea = () => {
    const g = gameRef.current!;
    if (g.inSecretArea || !g.def.secret) return;
    const secret = g.def.secret;

    g.secretSavedState = {
      blocks: [...g.blocks],
      actors: [...g.actors],
      playerX: g.player.x,
      playerY: g.player.y,
      cameraX: g.cameraX,
      worldCols: g.worldCols,
      blockIndex: g.blockIndex
    };

    g.inSecretArea = true;
    g.worldCols = secret.width;
    g.blocks = [];
    g.blockIndex = new Map();

    const rows = g.worldRows;
    const addBlock = (col: number, row: number, type: BlockType, containsItem?: ActorType) => {
      if (col < 0 || col >= secret.width || row < 0 || row >= rows) return;
      const b: Block = { x: col, y: row, type, containsItem };
      g.blocks.push(b);
      g.blockIndex.set(`${col},${row}`, b);
    };

    // Floor & walls.
    for (let c = 0; c < secret.width; c++) {
      for (let r = g.groundRow; r < rows; r++) {
        if (secret.floorType === 'AIR') {
          if (c >= 3 && c <= 8) addBlock(c, r, 'BEDROCK');
          if (c >= secret.width - 9 && c <= secret.width - 4) addBlock(c, r, 'BEDROCK');
        } else {
          addBlock(c, r, r === g.groundRow ? secret.floorType : secret.floorType);
        }
      }
    }
    for (let r = 3; r < rows; r++) {
      addBlock(0, r, 'BEDROCK');
      addBlock(secret.width - 1, r, 'BEDROCK');
    }

    // Entrance & exit pipes.
    const ent = secret.entranceCol;
    for (let i = 0; i < 2; i++) {
      const r = g.groundRow - 3 + i;
      addBlock(ent, r, i === 0 ? 'PIPE_TOP_L' : 'PIPE_BODY_L');
      addBlock(ent + 1, r, i === 0 ? 'PIPE_TOP_R' : 'PIPE_BODY_R');
    }
    const ex = secret.exitCol;
    for (let i = 0; i < 2; i++) {
      const r = g.groundRow - 3 + i;
      addBlock(ex, r, i === 0 ? 'PIPE_TOP_L' : 'PIPE_BODY_L');
      addBlock(ex + 1, r, i === 0 ? 'PIPE_TOP_R' : 'PIPE_BODY_R');
    }

    for (const rect of secret.platforms) {
      for (let i = 0; i < rect.w; i++) {
        for (let j = 0; j < rect.h; j++) {
          addBlock(rect.col + i, rect.row + j, rect.type, rect.containsItem);
        }
      }
    }

    g.actors = [];
    for (const e of secret.enemies) {
      g.actors.push(makeEnemy(e.type, e.col, e.row, e.offsetX ?? 0, e.offsetY ?? 0, e.vx ?? 0, mode));
    }
    for (const it of secret.items) {
      g.actors.push(makeItem(it.type, it.col, it.row, it.offsetX ?? 0, it.offsetY ?? 0, it.vx ?? 0));
    }

    // Place the player standing on top of the entrance pipe.
    g.player.x = (ent + 0.3) * g.gridSize;
    g.player.y = (g.groundRow - 3) * g.gridSize - g.player.height;
    g.player.vx = 0;
    g.player.vy = 0;
    g.player.isGrounded = true;
    g.cameraX = 0;

    g.secretFound = true;
    g.stats.secretsFound = 1;
    g.score += (secret.bonus ?? 2000) * mode.scoreMul;
    audio.playSFX('SECRET');
    addFloatingText(g.player.x + 16, g.player.y - 16, 'SECRET FOUND!', '#34d399');
    spawnParticles(g.player.x + 14, g.player.y + 14, 'PORTAL', '#22c55e', 45);
    onScoreUpdate(g.score, g.coins, g.lives, g.marioForm, g.isStarActive, g.combo, g.stats);
  };

  const exitSecretArea = () => {
    const g = gameRef.current!;
    if (!g.inSecretArea || !g.secretSavedState) return;
    const saved = g.secretSavedState;
    const secret = g.def.secret!;

    g.blocks = saved.blocks;
    g.blockIndex = saved.blockIndex;
    g.actors = saved.actors;
    g.worldCols = saved.worldCols;

    // Grant the room's unique reward once.
    if (secret.reward && !g.secretRewardTaken) {
      g.secretRewardTaken = true;
      const type = secret.reward;
      g.actors.push({
        id: `secret_reward_${Date.now()}`,
        type,
        x: saved.playerX + 40,
        y: saved.playerY,
        vx: 0,
        vy: -1,
        width: 24,
        height: 24,
        direction: 1,
        isGrounded: false,
        health: 1,
        state: 'SPAWNING',
        stateTimer: 24
      });
      addFloatingText(saved.playerX + 40, saved.playerY - 20, 'SPECIAL REWARD!', '#facc15');
    }

    // Place the player back in the main level above the return pipe, safely
    // clear of the pipe geometry so they never end up embedded in a block.
    const returnCol = secret.returnCol;
    const targetX = (returnCol + 0.3) * g.gridSize;
    g.player.x = targetX;
    // Find the topmost solid block in that column and stand on it.
    let standRow = g.groundRow;
    for (let r = 0; r < g.groundRow; r++) {
      const b = g.blockIndex.get(`${returnCol},${r}`);
      if (b && isSolid(b.type)) { standRow = r; break; }
    }
    g.player.y = standRow * g.gridSize - g.player.height;
    g.player.vx = 0;
    g.player.vy = -2;
    // Glide the camera back to the main level instead of cutting.
    g.cameraTarget = Math.max(0, targetX - 250);
    g.cameraSnap = true;
    g.inSecretArea = false;
    g.secretSavedState = null;

    audio.playSFX('SPAWN');
    spawnParticles(g.player.x + 14, g.player.y + 14, 'SHINE', '#10b981', 45);
  };

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  const spawnParticles = (
    x: number, y: number,
    type: 'DEBRIS' | 'SHINE' | 'FIRE' | 'PORTAL' | 'EXPLOSION' | 'SMOKE',
    color: string, count: number
  ) => {
    const g = gameRef.current!;
    for (let i = 0; i < count; i++) {
      const spread = type === 'EXPLOSION' ? 3.5 : 1.8;
      const vx = (Math.random() * 2 - 1) * spread;
      const vy = (Math.random() * 2 - 1) * spread - (type === 'FIRE' ? 1.5 : 0);
      const size = Math.random() * (type === 'EXPLOSION' ? 6 : 4) + 2;
      const life = Math.random() * 15 + 15;
      g.particles.push({ x, y, vx, vy, size, life, maxLife: life, color, type });
    }
    // Keep the particle count bounded.
    if (g.particles.length > 600) g.particles.splice(0, g.particles.length - 600);
  };

  const addFloatingText = (x: number, y: number, text: string, color: string) => {
    const g = gameRef.current!;
    g.floatingTexts.push({ x, y, text, color, life: 70, vy: -0.8 });
  };

  const getIntersection = (
    r1: { x: number; y: number; width: number; height: number },
    r2: { x: number; y: number; width: number; height: number }
  ) => {
    return r1.x < r2.x + r2.width &&
           r1.x + r1.width > r2.x &&
           r1.y < r2.y + r2.height &&
           r1.y + r1.height > r2.y;
  };

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------

  const drawGame = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const g = gameRef.current!;
    const p = g.player;
    const width = canvas.width;
    const height = canvas.height;

    // ---- Background --------------------------------------------------------
    drawBackground(ctx, g, width, height);

    ctx.save();
    ctx.translate(-Math.round(g.cameraX), 0);

    const size = g.gridSize;

    // ---- Blocks (pre-rendered sprites) ------------------------------------
    for (const block of g.blocks) {
      if (block.isBroken) continue;
      const bx = block.x * size;
      const by = block.y * size;
      if (bx + size < g.cameraX - size || bx > g.cameraX + width + size) continue;

      let bOffset = 0;
      if (block.isHit && block.hitTimer) {
        block.hitTimer--;
        if (block.hitTimer > 5) bOffset = -(10 - block.hitTimer);
        else bOffset = -block.hitTimer;
        if (block.hitTimer <= 0) block.isHit = false;
      }

      ctx.drawImage(getBlockSprite(block.type, size), bx, by + bOffset);
    }

    // ---- Moving platforms -------------------------------------------------
    for (const pl of g.platforms) {
      ctx.drawImage(getBlockSprite('MOVING_PLATFORM', size), pl.x, pl.y);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(pl.x, pl.y + 12, pl.w, 4);
    }

    // ---- Bouncing coins ----------------------------------------------------
    for (const coin of g.bouncingCoins) {
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(coin.x, coin.y, 14, 14);
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(coin.x + 2, coin.y + 2, 10, 10);
    }

    // ---- Particles ---------------------------------------------------------
    for (const pt of g.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x, pt.y, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;

    // ---- Player fireballs --------------------------------------------------
    for (const fb of g.fireballs) {
      ctx.fillStyle = '#ea580c';
      ctx.fillRect(fb.x, fb.y, 8, 8);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(fb.x + 2, fb.y + 2, 4, 4);
    }

    // ---- Actors ------------------------------------------------------------
    for (const act of g.actors) {
      if (act.y > g.worldRows * size) continue;
      drawActor(ctx, act, g.frame);
    }

    // ---- Boss --------------------------------------------------------------
    if (g.bossActive) drawEnderDragon(ctx, g.bossX, g.bossY, g.bossHealth, g.bossMaxHealth, g.frame);

    // ---- Player ------------------------------------------------------------
    let displayPlayer = true;
    if (g.invincibleTimer > 0 && Math.floor(g.invincibleTimer / 3) % 2 === 0) displayPlayer = false;
    if (displayPlayer) drawPlayer(ctx, g);

    // ---- Checkpoints -------------------------------------------------------
    for (const cp of g.checkpoints) {
      if (cp.x < g.cameraX - 60 || cp.x > g.cameraX + width + 60) continue;
      // Flag pole
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(cp.x + 14, cp.y - 26, 3, 58);
      ctx.fillStyle = cp.active ? '#22c55e' : '#64748b';
      ctx.fillRect(cp.x + 17, cp.y - 26, 16, 12);
      if (cp.active) {
        ctx.fillStyle = '#4ade80';
        ctx.fillRect(cp.x + 17, cp.y - 26 + (Math.floor(g.frame / 20) % 2) * 2, 16, 8);
      }
    }

    // ---- Secret room pipes (glow hint) ------------------------------------
    if (!g.inSecretArea && g.def.secret && !g.seenSecretHint) {
      const ent = g.def.secret.entranceCol;
      const ex = ent * size;
      if (ex > g.cameraX - 40 && ex < g.cameraX + width + 40) {
        ctx.globalAlpha = 0.35 + Math.sin(g.frame / 22) * 0.2;
        ctx.fillStyle = '#34d399';
        ctx.fillRect(ex, (g.groundRow - 3) * size + 2, size * 2, size * 3 - 4);
        ctx.globalAlpha = 1;
      }
    }

    // ---- Floating text -----------------------------------------------------
    ctx.font = '8px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    for (const ft of g.floatingTexts) {
      ctx.globalAlpha = Math.min(1, ft.life / 30);
      ctx.fillStyle = '#000';
      ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';

    ctx.restore();

    // ---- Canvas HUD --------------------------------------------------------
    drawCanvasHud(ctx, g, width, height);
  };

  return (
    <div className="relative border-4 border-[#3a3b45] bg-[#0c0d12] shadow-[8px_8px_0px_#000]">
      <canvas
        ref={canvasRef}
        width={768}
        height={480}
        className="block max-w-full h-auto mx-auto image-render-pixelated bg-[#bae6fd]"
        style={{ imageRendering: 'pixelated' }}
        id="game_viewport_canvas"
      />
    </div>
  );
}

// ===========================================================================
// Module-level helpers
// ===========================================================================

const SOLID_TYPES = new Set<BlockType>([
  'GRASS', 'DIRT', 'STONE', 'COAL_ORE', 'DIAMOND_ORE', 'GOLD_ORE', 'BRICK',
  'QUESTION_BLOCK', 'EMPTY_BLOCK', 'BEDROCK',
  'PIPE_TOP_L', 'PIPE_TOP_R', 'PIPE_BODY_L', 'PIPE_BODY_R',
  'OBSIDIAN', 'NETHERRACK', 'SAND', 'ICE', 'LOG', 'LEAVES', 'PLANKS',
  'GLASS', 'GLOWSTONE', 'PRISMARINE', 'END_STONE', 'MOVING_PLATFORM'
]);

const ENEMY_TYPES = new Set<ActorType>([
  'ZOMBIE', 'TURTLE', 'SHELL', 'CREEPER', 'SPIDER', 'SLIME', 'ENDERMAN', 'BLAZE', 'SKELETON'
]);

function emptyStats(): RunStats {
  return {
    coins: 0, totalCoins: 0, enemiesDefeated: 0, secretsFound: 0,
    damageTaken: 0, deaths: 0, time: 0, flawless: true, maxCombo: 0
  };
}

function createGameState() {
  return {
    frame: 0,
    score: 0,
    coins: 0,
    lives: 3,
    /** Guards against several deaths registering in the same frame. */
    isDead: false,
    marioForm: 'SMALL' as MarioForm,
    isStarActive: false,
    starTimer: 0,
    invincibleTimer: 0,
    combo: 0,
    comboTimer: 0,
    maxCombo: 0,
    elapsedTime: 0,
    stats: emptyStats(),

    player: {
      x: 80, y: 100, vx: 0, vy: 0,
      width: 28, height: 28,
      isGrounded: false,
      wasGrounded: false,
      doubleJumpsUsed: 0,
      facing: 1 as 1 | -1,
      runAnimationTimer: 0,
      coyote: 0,
      jumpBuffer: 0,
      jumpHeld: false,
      invulnTimer: 0,
      stompChain: 0,
      airCombo: 0
    },

    def: getLevel('1-1'),
    blocks: [] as Block[],
    blockIndex: new Map<string, Block>(),
    gridSize: 32,
    worldCols: 190,
    worldRows: 15,
    groundRow: 13,
    actors: [] as Actor[],
    particles: [] as Particle[],
    bouncingCoins: [] as BouncingCoin[],
    fireballs: [] as Fireball[],
    floatingTexts: [] as FloatingText[],
    platforms: [] as MovingPlatform[],
    checkpoints: [] as { col: number; active: boolean; x: number; y: number }[],

    cameraX: 0,
    /** Eased horizontal look-ahead offset, in pixels. */
    lookAhead: 0,
    /** Camera position the follow is gliding towards after a respawn. */
    cameraTarget: 0,
    /** True while the camera is catching up to `cameraTarget`. */
    cameraSnap: false,
    winSequence: false,
    winSequenceTimer: 0,

    inSecretArea: false,
    secretFound: false,
    secretRewardTaken: false,
    seenSecretHint: false,
    secretSavedState: null as null | {
      blocks: Block[];
      actors: Actor[];
      playerX: number;
      playerY: number;
      cameraX: number;
      worldCols: number;
      blockIndex: Map<string, Block>;
    },

    keys: {
      left: false, right: false, up: false, down: false,
      fire: false, run: false, pause: false
    } as ControlKeys,

    bossActive: false,
    bossDef: undefined as LevelDef['boss'],
    bossHealth: 0,
    bossMaxHealth: 0,
    bossX: 0,
    bossY: 0,
    bossVy: 0,
    bossDirection: -1 as 1 | -1,
    bossAttackTimer: 0,
    bossPhase: 1,
    bossDiveTimer: 0,
    bossDiving: false
  };
}

function resolveLevel(stage: StageName): LevelDef {
  if (stage === 'DAILY') {
    return generateLevel({
      seed: hashSeed('daily-' + todayKey()),
      cols: 190,
      difficulty: 0.5,
      stage: 'DAILY'
    });
  }
  if (stage === 'ENDLESS') {
    return generateLevel({
      seed: hashSeed('endless-' + todayKey()),
      cols: 260,
      difficulty: 0.65,
      endless: true,
      stage: 'ENDLESS'
    });
  }
  return getLevel(stage);
}

function musicTrackFor(stage: StageName, theme: LevelDef['theme']): any {
  if (stage === 'DAILY') return '1-5';
  if (stage === 'ENDLESS') return 'ENDLESS';
  const map: Record<string, any> = {
    '1-1': '1-1', '1-2': '1-2', '1-3': '1-3', '1-4': '1-4',
    '1-5': '1-5', '1-6': '1-6', '1-7': '1-7', '1-8': '1-8'
  };
  return map[stage] ?? '1-1';
}

function makeEnemy(
  type: ActorType, col: number, row: number,
  offsetX: number, offsetY: number, vx: number, mode: ModeConfig
): Actor {
  const G = 32;
  const base: Actor = {
    id: `${type}_${col}_${row}_${Math.random().toString(36).slice(2, 7)}`,
    type,
    x: col * G + offsetX,
    y: row * G + offsetY,
    vx: 0,
    vy: 0,
    width: 24,
    height: 28,
    direction: -1,
    isGrounded: false,
    health: 1 + mode.enemyHealthBonus,
    state: 'WALKING',
    stateTimer: 0,
    cooldown: 60
  };

  switch (type) {
    case 'ZOMBIE':
      base.vx = -1.2 * mode.enemySpeedMul;
      break;
    case 'TURTLE':
      base.vx = -1.0 * mode.enemySpeedMul;
      base.height = 24;
      break;
    case 'CREEPER':
      base.vx = 0;
      base.height = 32;
      base.state = 'STATIONARY';
      break;
    case 'SPIDER':
      base.vx = 0;
      base.height = 22;
      base.state = 'CLIMB';
      break;
    case 'SLIME':
      base.vx = 0;
      base.height = 22;
      base.state = 'HOP';
      break;
    case 'ENDERMAN':
      base.vx = -1.4 * mode.enemySpeedMul;
      base.height = 40;
      base.width = 20;
      break;
    case 'BLAZE':
      base.vx = 0;
      base.height = 26;
      base.state = 'HOVER';
      base.cooldown = 90;
      break;
    case 'SKELETON':
      base.vx = -1.1 * mode.enemySpeedMul;
      base.height = 30;
      break;
    default:
      base.vx = vx;
  }
  return base;
}

function makeItem(
  type: ActorType, col: number, row: number,
  offsetX: number, offsetY: number, vx: number
): Actor {
  const G = 32;
  return {
    id: `${type}_item_${col}_${row}_${Math.random().toString(36).slice(2, 7)}`,
    type,
    x: col * G + offsetX,
    y: row * G + offsetY,
    vx,
    vy: 0,
    width: 24,
    height: 24,
    direction: 1,
    isGrounded: true,
    health: 1,
    state: type === 'COIN' ? 'STATIONARY' : 'SPAWNING',
    stateTimer: type === 'COIN' ? 0 : 16
  };
}

// ---------------------------------------------------------------------------
// Drawing helpers (module level so they do not re-create every frame)
// ---------------------------------------------------------------------------

function drawBackground(
  ctx: CanvasRenderingContext2D,
  g: ReturnType<typeof createGameState>,
  width: number,
  height: number
) {
  const theme = g.inSecretArea ? 'SECRET' : g.def.theme;
  const cam = g.cameraX;

  if (g.inSecretArea) {
    const secret = g.def.secret!;
    const palettes: Record<string, [string, string]> = {
      MEADOW: ['#05180c', '#0d321c'],
      GEODE: ['#0c0714', '#1c122b'],
      CLOUD: ['#061624', '#0f2942'],
      MAGMA: ['#210505', '#3a0c0c'],
      MUSHROOM: ['#1a0f1c', '#3a1a2e'],
      PRISMARINE: ['#04202a', '#0b3d4a']
    };
    const [bg, fg] = palettes[secret.theme] ?? palettes.MEADOW;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = fg;
    for (let i = 0; i < 24; i++) {
      const cx = (i * 149) % (width + 100) - cam * 0.2;
      const cy = (i * 81) % height;
      ctx.fillRect(cx, cy, 32, 12);
    }
    return;
  }

  switch (theme) {
    case 'CAVE': {
      ctx.fillStyle = '#101015';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#1a1a24';
      for (let i = 0; i < 50; i++) {
        const cx = (i * 123) % (width + 200) - cam * 0.3;
        const cy = (i * 97) % height;
        ctx.fillRect(cx, cy, 32, 16);
      }
      break;
    }
    case 'NETHER': {
      ctx.fillStyle = '#190a0a';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#221526';
      for (let i = 0; i < 12; i++) {
        ctx.fillRect((i * 240) - cam * 0.2, 0, 48, height);
      }
      break;
    }
    case 'SKY': {
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#e0f2fe';
      for (let i = 0; i < 15; i++) {
        const cx = (i * 280) - cam * 0.45;
        const cy = (i * 85) % (height / 2);
        ctx.fillRect(cx, cy, 96, 24);
        ctx.fillRect(cx + 16, cy - 12, 64, 12);
      }
      break;
    }
    case 'OCEAN': {
      ctx.fillStyle = '#0b4a6f';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#075985';
      for (let i = 0; i < 18; i++) {
        const cx = (i * 190) - cam * 0.25;
        ctx.fillRect(cx, 0, 24, height);
      }
      ctx.fillStyle = '#155e75';
      for (let i = 0; i < 12; i++) {
        ctx.fillRect((i * 320) - cam * 0.4, height - 120, 60, 120);
      }
      break;
    }
    case 'JUNGLE': {
      ctx.fillStyle = '#4a7c2f';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#3a6324';
      for (let i = 0; i < 10; i++) {
        const cx = (i * 260) - cam * 0.3;
        ctx.fillRect(cx, 0, 34, height);
      }
      ctx.fillStyle = '#6aa03f';
      for (let i = 0; i < 14; i++) {
        const cx = (i * 210) - cam * 0.45;
        const cy = (i * 61) % (height / 2);
        ctx.fillRect(cx, cy, 70, 22);
      }
      break;
    }
    case 'END': {
      ctx.fillStyle = '#0a0a12';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#1c1030';
      for (let i = 0; i < 16; i++) {
        const cx = (i * 230) - cam * 0.18;
        ctx.fillRect(cx, 0, 40, height);
      }
      ctx.fillStyle = '#2e1065';
      for (let i = 0; i < 30; i++) {
        ctx.fillRect((i * 97) % width, (i * 53) % (height / 2), 3, 3);
      }
      break;
    }
    default: {
      ctx.fillStyle = '#7299ff';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#86efac';
      for (let i = 0; i < 8; i++) {
        const mountX = (i * 350) - cam * 0.35;
        ctx.beginPath();
        ctx.moveTo(mountX, height);
        ctx.lineTo(mountX + 160, height - 120);
        ctx.lineTo(mountX + 320, height);
        ctx.fill();
      }
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(520 - cam * 0.1, 40, 48, 48);
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 8; i++) {
        const cx = (i * 450) - cam * 0.5;
        const cy = 60 + (i * 40) % 80;
        ctx.fillRect(cx, cy, 110, 28);
        ctx.fillRect(cx + 20, cy - 12, 70, 16);
      }
    }
  }
}

function drawActor(ctx: CanvasRenderingContext2D, act: Actor, frame: number) {
  const flash = act.hitFlash && act.hitFlash > 0 && Math.floor(act.hitFlash / 3) % 2 === 0;

  switch (act.type) {
    case 'ZOMBIE': {
      ctx.fillStyle = flash ? '#ffffff' : '#059669';
      ctx.fillRect(act.x + 4, act.y, 16, 14);
      ctx.fillStyle = '#000000';
      ctx.fillRect(act.x + 7, act.y + 7, 2, 3);
      ctx.fillRect(act.x + 15, act.y + 7, 2, 3);
      ctx.fillStyle = flash ? '#ffffff' : '#0284c7';
      ctx.fillRect(act.x, act.y + 14, act.width, 10);
      ctx.fillStyle = flash ? '#ffffff' : '#1e3a8a';
      ctx.fillRect(act.x + 4, act.y + 24, 16, 4);
      ctx.fillStyle = flash ? '#ffffff' : '#059669';
      ctx.fillRect(act.direction === 1 ? act.x + 20 : act.x - 2, act.y + 12, 6, 4);
      break;
    }
    case 'TURTLE': {
      const f = Math.floor(frame / 8) % 2;
      ctx.fillStyle = flash ? '#ffffff' : '#15803d';
      ctx.fillRect(act.x + 2, act.y + 6, act.width - 4, act.height - 6);
      ctx.strokeStyle = '#22c55e';
      ctx.strokeRect(act.x + 4, act.y + 8, act.width - 8, act.height - 10);
      ctx.fillStyle = flash ? '#ffffff' : '#facc15';
      ctx.fillRect(act.direction === 1 ? act.x + 16 : act.x, act.y, 8, 8);
      ctx.fillStyle = '#000';
      ctx.fillRect(act.direction === 1 ? act.x + 20 : act.x + 2, act.y + 2, 2, 2);
      ctx.fillStyle = flash ? '#ffffff' : '#fef08a';
      ctx.fillRect(act.x + 4 + (f * 4), act.y + 20, 4, 4);
      ctx.fillRect(act.x + 14 - (f * 4), act.y + 20, 4, 4);
      break;
    }
    case 'SHELL': {
      ctx.fillStyle = flash ? '#ffffff' : '#166534';
      ctx.fillRect(act.x, act.y, act.width, act.height);
      ctx.fillStyle = flash ? '#ffffff' : '#22c55e';
      ctx.fillRect(act.x + 2, act.y + 2, act.width - 4, act.height - 4);
      ctx.fillStyle = '#14532d';
      ctx.fillRect(act.x + 4, act.y + 4, 6, 6);
      break;
    }
    case 'CREEPER': {
      const fusing = act.state === 'EXPLODING';
      const white = fusing && Math.floor(act.stateTimer / 4) % 2 === 0;
      ctx.fillStyle = white ? '#ffffff' : '#1fb34c';
      ctx.fillRect(act.x + 5, act.y + 12, 14, 16);
      ctx.fillStyle = white ? '#ffffff' : '#15803d';
      ctx.fillRect(act.x + 3, act.y, 18, 12);
      ctx.fillStyle = '#000000';
      ctx.fillRect(act.x + 6, act.y + 3, 3, 3);
      ctx.fillRect(act.x + 15, act.y + 3, 3, 3);
      ctx.fillRect(act.x + 9, act.y + 6, 6, 5);
      ctx.fillStyle = '#166534';
      ctx.fillRect(act.x + 4, act.y + 28, 6, 4);
      ctx.fillRect(act.x + 14, act.y + 28, 6, 4);
      break;
    }
    case 'SPIDER': {
      // Minecraft cave spider: dark body with red eyes and legs.
      ctx.fillStyle = flash ? '#ffffff' : '#1f1f1f';
      ctx.fillRect(act.x + 4, act.y + 6, 16, 14);
      ctx.fillStyle = flash ? '#ffffff' : '#3b3b3b';
      ctx.fillRect(act.x + 2, act.y, 20, 8);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(act.x + 6, act.y + 3, 3, 2);
      ctx.fillRect(act.x + 15, act.y + 3, 3, 2);
      // Legs animate while climbing.
      const legPhase = Math.floor(frame / 4) % 2;
      ctx.fillStyle = flash ? '#ffffff' : '#111827';
      ctx.fillRect(act.x - 4, act.y + 8 + legPhase * 2, 8, 2);
      ctx.fillRect(act.x + 20, act.y + 8 - legPhase * 2, 8, 2);
      ctx.fillRect(act.x - 4, act.y + 14 - legPhase * 2, 8, 2);
      ctx.fillRect(act.x + 20, act.y + 14 + legPhase * 2, 8, 2);
      break;
    }
    case 'SLIME': {
      const squash = act.isGrounded ? 0 : Math.floor(frame / 3) % 2;
      ctx.fillStyle = flash ? '#ffffff' : '#3b9e4f';
      ctx.fillRect(act.x + 2, act.y + (squash ? 4 : 0), act.width - 4, act.height - (squash ? 4 : 0));
      ctx.fillStyle = flash ? '#ffffff' : '#2f7a37';
      ctx.fillRect(act.x, act.y + act.height - 5, act.width, 5);
      ctx.fillStyle = '#111827';
      ctx.fillRect(act.x + 6, act.y + 8, 3, 3);
      ctx.fillRect(act.x + 15, act.y + 8, 3, 3);
      ctx.fillStyle = '#1a2e1a';
      ctx.fillRect(act.x + 9, act.y + 14, 6, 2);
      break;
    }
    case 'ENDERMAN': {
      // Tall thin Enderman with glowing purple eyes.
      ctx.fillStyle = flash ? '#ffffff' : '#1b1b1f';
      ctx.fillRect(act.x + 3, act.y + 8, act.width - 6, act.height - 8);
      ctx.fillStyle = flash ? '#ffffff' : '#0d0d10';
      ctx.fillRect(act.x + 2, act.y, act.width - 4, 9);
      ctx.fillStyle = '#c026d3';
      ctx.fillRect(act.x + 5, act.y + 3, 3, 2);
      ctx.fillRect(act.x + 13, act.y + 3, 3, 2);
      ctx.fillStyle = '#111';
      ctx.fillRect(act.x + 2, act.y + act.height - 14, 3, 14);
      ctx.fillRect(act.x + act.width - 5, act.y + act.height - 14, 3, 14);
      break;
    }
    case 'BLAZE': {
      // Floating fire column with a glowing core.
      const bob = Math.floor(frame / 10) % 2;
      ctx.fillStyle = flash ? '#ffffff' : '#fbbf24';
      ctx.fillRect(act.x + 6, act.y + 4 + bob, 12, 8);
      ctx.fillRect(act.x + 3, act.y + 12 - bob, 18, 6);
      ctx.fillRect(act.x + 6, act.y + 18 + bob, 12, 6);
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(act.x + 9, act.y + 6 + bob, 6, 4);
      break;
    }
    case 'SKELETON': {
      ctx.fillStyle = flash ? '#ffffff' : '#d6d3d1';
      ctx.fillRect(act.x + 5, act.y, 14, 12);
      ctx.fillStyle = '#111827';
      ctx.fillRect(act.x + 8, act.y + 4, 3, 3);
      ctx.fillRect(act.x + 14, act.y + 4, 3, 3);
      ctx.fillStyle = flash ? '#ffffff' : '#a8a29e';
      ctx.fillRect(act.x + 4, act.y + 12, 16, 12);
      ctx.fillRect(act.x + 5, act.y + 24, 4, 6);
      ctx.fillRect(act.x + 15, act.y + 24, 4, 6);
      ctx.fillStyle = '#57534e';
      ctx.fillRect(act.x, act.y + 14, 4, 10);
      ctx.fillRect(act.x + 20, act.y + 14, 4, 10);
      break;
    }
    case 'BOSS_FIRE': {
      ctx.fillStyle = '#701a75';
      ctx.fillRect(act.x, act.y, act.width, act.height);
      ctx.fillStyle = '#d946ef';
      ctx.fillRect(act.x + 3, act.y + 3, act.width - 6, act.height - 6);
      break;
    }
    case 'MUSHROOM': {
      ctx.fillStyle = flash ? '#ffffff' : '#dc2626';
      ctx.fillRect(act.x, act.y, 24, 12);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(act.x + 3, act.y + 3, 4, 4);
      ctx.fillRect(act.x + 16, act.y + 4, 4, 4);
      ctx.fillStyle = flash ? '#ffffff' : '#fef08a';
      ctx.fillRect(act.x + 6, act.y + 12, 12, 12);
      ctx.fillStyle = '#000000';
      ctx.fillRect(act.x + 8, act.y + 14, 2, 4);
      ctx.fillRect(act.x + 14, act.y + 14, 2, 4);
      break;
    }
    case 'FLOWER': {
      ctx.fillStyle = '#16a34a';
      ctx.fillRect(act.x + 10, act.y + 12, 4, 12);
      ctx.fillStyle = flash ? '#ffffff' : '#ea580c';
      ctx.fillRect(act.x + 4, act.y, 16, 12);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(act.x + 8, act.y + 3, 8, 6);
      break;
    }
    case 'STAR': {
      const pulse = Math.floor(frame / 6) % 2;
      ctx.fillStyle = pulse === 0 ? '#eab308' : '#fef08a';
      ctx.fillRect(act.x + 8, act.y, 8, 24);
      ctx.fillRect(act.x, act.y + 8, 24, 8);
      ctx.fillRect(act.x + 4, act.y + 4, 16, 16);
      break;
    }
    case 'COIN': {
      const spin = Math.floor(frame / 9) % 3;
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#ca8a04';
      ctx.lineWidth = 1.5;
      if (spin === 0) {
        ctx.fillRect(act.x + 5, act.y, 14, 24);
        ctx.strokeRect(act.x + 5, act.y, 14, 24);
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(act.x + 8, act.y + 4, 8, 16);
      } else if (spin === 1) {
        ctx.fillRect(act.x + 9, act.y, 6, 24);
        ctx.strokeRect(act.x + 9, act.y, 6, 24);
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(act.x + 11, act.y + 4, 2, 16);
      } else {
        ctx.fillRect(act.x + 2, act.y, 20, 24);
        ctx.strokeRect(act.x + 2, act.y, 20, 24);
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(act.x + 6, act.y + 4, 12, 16);
      }
      break;
    }
  }
}

function drawPlayer(ctx: CanvasRenderingContext2D, g: ReturnType<typeof createGameState>) {
  const p = g.player;
  let skinColor = '#fdba74';
  let tshirtColor = '#df3e3e';
  let pantsColor = '#1d4ed8';
  let capColor = '#df3e3e';

  if (g.isStarActive) {
    const randSeed = Math.floor(g.frame / 5) % 4;
    const palette = [
      { s: '#fbbf24', t: '#ec4899', p: '#06b6d4', c: '#a855f7' },
      { s: '#f43f5e', t: '#10b981', p: '#f59e0b', c: '#ec4899' },
      { s: '#10b981', t: '#06b6d4', p: '#6366f1', c: '#22c55e' },
      { s: '#ec4899', t: '#eb5a3c', p: '#10b981', c: '#facc15' }
    ];
    skinColor = palette[randSeed].s;
    tshirtColor = palette[randSeed].t;
    pantsColor = palette[randSeed].p;
    capColor = palette[randSeed].c;
  } else if (g.marioForm === 'FIRE') {
    capColor = '#ffffff';
    tshirtColor = '#ffffff';
    pantsColor = '#df3e3e';
  } else if (g.marioForm === 'BIG') {
    capColor = '#ffffff';
    tshirtColor = '#ffffff';
    pantsColor = '#df3e3e';
  }

  ctx.save();
  ctx.translate(p.x + p.width / 2, p.y + p.height / 2);
  if (p.facing === -1) ctx.scale(-1, 1);

  const pyScale = p.height;
  const pxScale = p.width;

  ctx.fillStyle = capColor;
  ctx.fillRect(-8, -pyScale / 2, 16, pyScale * 0.25);
  ctx.fillStyle = skinColor;
  ctx.fillRect(-8, -pyScale / 2 + pyScale * 0.25, 14, pyScale * 0.25);
  ctx.fillStyle = '#451a03';
  ctx.fillRect(2, -pyScale / 2 + pyScale * 0.35, 4, pyScale * 0.08);
  ctx.fillRect(0, -pyScale / 2 + pyScale * 0.42, 8, pyScale * 0.08);

  ctx.fillStyle = tshirtColor;
  ctx.fillRect(-10, -pyScale / 2 + pyScale * 0.5, 20, pyScale * 0.3);
  ctx.fillStyle = pantsColor;
  ctx.fillRect(-6, -pyScale / 2 + pyScale * 0.5, 4, pyScale * 0.3);
  ctx.fillRect(2, -pyScale / 2 + pyScale * 0.5, 4, pyScale * 0.3);
  ctx.fillRect(-10, -pyScale / 2 + pyScale * 0.8, 20, pyScale * 0.2);
  ctx.fillStyle = '#451a03';
  ctx.fillRect(-11, pyScale / 2 - 4, 8, 4);
  ctx.fillRect(3, pyScale / 2 - 4, 8, 4);

  ctx.fillStyle = tshirtColor;
  if (!p.isGrounded) {
    ctx.fillRect(-14, -pyScale / 2 + pyScale * 0.3, 6, pyScale * 0.22);
  } else if (p.vx !== 0) {
    const sway = Math.sin(g.frame / 6) * 8;
    ctx.fillRect(-14, -pyScale / 2 + pyScale * 0.5 + (sway / 2), 5, pyScale * 0.2);
  } else {
    ctx.fillRect(-14, -pyScale / 2 + pyScale * 0.5, 5, pyScale * 0.2);
  }

  // Show a small "RUN" hint while sprinting.
  if (g.keys.run && Math.abs(p.vx) > 2) {
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillRect(-20, -pyScale / 2 + pyScale * 0.1, 5, 2);
    ctx.fillRect(-24, -pyScale / 2 + pyScale * 0.18, 4, 2);
  }

  ctx.restore();
}

function drawEnderDragon(
  ctx: CanvasRenderingContext2D,
  bx: number, by: number,
  health: number, maxHealth: number, frame: number
) {
  ctx.fillStyle = '#1c1917';
  ctx.fillRect(bx, by + 12, 64, 48);
  ctx.strokeStyle = '#44403c';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(bx, by + 12, 64, 48);

  ctx.fillStyle = '#111116';
  ctx.fillRect(bx - 24, by + 4, 28, 28);
  ctx.strokeStyle = '#52525b';
  ctx.strokeRect(bx - 24, by + 4, 28, 28);

  ctx.fillStyle = '#c026d3';
  ctx.fillRect(bx - 18, by + 12, 5, 4);
  ctx.fillStyle = '#f5d0fe';
  ctx.fillRect(bx - 16, by + 13, 2, 2);

  ctx.fillStyle = '#3f3f46';
  ctx.fillRect(bx + 64, by + 20, 16, 16);
  ctx.fillRect(bx + 80, by + 24, 12, 12);

  const flap = Math.sin(frame / 8) * 20;
  ctx.fillStyle = '#1e1b4b';
  ctx.fillRect(bx + 16, by - 12 + flap, 32, 24);
  ctx.fillRect(bx + 24, by - 24 + flap, 16, 12);

  const barWidth = 100;
  const hpPercent = Math.max(0, health / maxHealth);
  ctx.fillStyle = '#444';
  ctx.fillRect(bx - 16, by - 20, barWidth, 6);
  ctx.fillStyle = '#ec4899';
  ctx.fillRect(bx - 16, by - 20, barWidth * hpPercent, 6);
  ctx.fillStyle = '#ffffff';
  ctx.font = '7px "Press Start 2P", monospace';
  ctx.fillText('ENDER DRAGON BOSS', bx - 14, by - 24);
}

function drawCanvasHud(
  ctx: CanvasRenderingContext2D,
  g: ReturnType<typeof createGameState>,
  width: number, height: number
) {
  ctx.font = '8px "Press Start 2P", monospace';
  ctx.textAlign = 'left';

  // Combo counter.
  if (g.combo > 1) {
    const pulse = 1 + Math.min(0.4, g.combo * 0.05);
    ctx.save();
    ctx.translate(width - 92, 26);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(-70, -14, 84, 22);
    ctx.strokeStyle = g.combo >= 5 ? '#f472b6' : '#fbbf24';
    ctx.lineWidth = 1;
    ctx.strokeRect(-70, -14, 84, 22);
    ctx.fillStyle = g.combo >= 5 ? '#f472b6' : '#ffd700';
    ctx.fillText(`x${g.combo} COMBO`, -64, 0);
    ctx.restore();
  }

  // Boss health bar.
  if (g.bossActive) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(width / 2 - 80, 10, 160, 12);
    ctx.strokeStyle = '#ec4899';
    ctx.strokeRect(width / 2 - 80, 10, 160, 12);
    ctx.fillStyle = '#ec4899';
    ctx.fillRect(width / 2 - 78, 12, 156 * Math.max(0, g.bossHealth / g.bossMaxHealth), 8);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.fillText('ENDER DRAGON', width / 2, 30);
    ctx.textAlign = 'left';
  }

  // Secret room banner.
  if (g.inSecretArea) {
    const secret = g.def.secret!;
    const titles: Record<string, string> = {
      MEADOW: 'SECRET MEADOWS',
      GEODE: 'AMETHYST GEODE CAVE',
      CLOUD: 'CLOUD PALACE VAULT',
      MAGMA: 'NETHER VOLCANIC VAULT',
      MUSHROOM: 'MUSHROOM KINGDOM',
      PRISMARINE: 'PRISMARINE SANCTUM'
    };
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(16, 16, 260, 26);
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 2;
    ctx.strokeRect(16, 16, 260, 26);
    ctx.fillStyle = '#34d399';
    ctx.fillText(titles[secret.theme] ?? 'SECRET ROOM', 26, 32);
  }

  // Endless mode ramp indicator.
  if (g.def.id === 'ENDLESS') {
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(width - 130, height - 26, 118, 18);
    ctx.fillStyle = '#f97316';
    ctx.fillText(`DIFFICULTY ${Math.min(99, Math.floor(g.elapsedTime / 6) + 1)}%`, width - 124, height - 13);
  }
}
