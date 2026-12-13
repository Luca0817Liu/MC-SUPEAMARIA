/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type GameState = 'START' | 'PLAYING' | 'PAUSED' | 'GAMEOVER' | 'VICTORY';

/** Stage identifiers. Handcrafted: 1-1 .. 1-8. Generated: 'DAILY' | 'ENDLESS'. */
export type StageName =
  | '1-1' | '1-2' | '1-3' | '1-4' | '1-5' | '1-6' | '1-7' | '1-8'
  | 'DAILY' | 'ENDLESS';

export type MarioForm = 'SMALL' | 'BIG' | 'FIRE';

export type ActorType =
  | 'ZOMBIE'        // Standard walking mob
  | 'TURTLE'        // Walks, retreats to shell, can be kicked
  | 'SHELL'         // Sliding shell
  | 'CREEPER'       // Proximity fuse bomber
  | 'SPIDER'        // Climbs walls and ceilings, drops down
  | 'SLIME'         // Bouncing hopper that chases the player
  | 'ENDERMAN'      // Teleports toward the player
  | 'BLAZE'         // Ranged three-shot fireball thrower
  | 'SKELETON'      // Throws bones in an arc
  | 'BOSS'          // Ender Dragon - 1-4 / 1-8 BOSS
  | 'MUSHROOM'      // Red Mushroom item
  | 'STAR'          // Nether Star item
  | 'FLOWER'        // Fire Flower replacement (Fire Rose)
  | 'COIN'          // Gold Coin
  | 'FIREBALL'      // Fireballs thrown by fire state
  | 'BOSS_FIRE';    // Fireballs shot by the Ender Dragon

export type ParticleType = 'DEBRIS' | 'SHINE' | 'FIRE' | 'PORTAL' | 'EXPLOSION' | 'SMOKE';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
  maxLife: number;
  type: ParticleType;
}

export interface BouncingCoin {
  x: number;
  y: number;
  vy: number;
  life: number;
}

export interface Actor {
  id: string;
  type: ActorType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  direction: 1 | -1;
  isGrounded: boolean;
  health: number;
  state: string;  // WALKING | SHELL_STATIONARY | SHELL_SLIDING | EXPLODING | SPAWNING | ...
  stateTimer: number;
  deathTimer?: number;
  isInvulnerable?: boolean;
  /** Slime hop cadence / enderman cooldown / blaze shot cooldown */
  cooldown?: number;
  /** Anchor column for wall-climbing spiders */
  anchorCol?: number;
  /** Damage flash counter */
  hitFlash?: number;
}

export interface Block {
  x: number; // Grid column index
  y: number; // Grid row index
  type: BlockType;
  containsItem?: ActorType;
  coinCount?: number;
  isHit?: boolean;
  hitTimer?: number;
  isBroken?: boolean;
  isRevealed?: boolean;
  /** Blocks that can be destroyed by a bomb-creeper explosion */
  isSecret?: boolean;
}

export type BlockType =
  | 'AIR'
  | 'GRASS'
  | 'DIRT'
  | 'STONE'
  | 'COAL_ORE'
  | 'DIAMOND_ORE'
  | 'GOLD_ORE'
  | 'BRICK'
  | 'QUESTION_BLOCK'
  | 'EMPTY_BLOCK'
  | 'BEDROCK'
  | 'PIPE_TOP_L'
  | 'PIPE_TOP_R'
  | 'PIPE_BODY_L'
  | 'PIPE_BODY_R'
  | 'OBSIDIAN'
  | 'NETHERRACK'
  | 'LAVA'
  | 'WATER'
  | 'SAND'
  | 'ICE'
  | 'LOG'
  | 'LEAVES'
  | 'PLANKS'
  | 'GLASS'
  | 'GLOWSTONE'
  | 'PRISMARINE'
  | 'END_STONE'
  | 'FLAG_POLE'
  | 'FLAG'
  | 'END_PORTAL'
  | 'MOVING_PLATFORM';

export interface GameSettings {
  gravity: number;
  playerSpeed: number;
  playerJumpForce: number;
  gridSize: number;
  canvasWidth: number;
  canvasHeight: number;
}

export interface ControlKeys {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  fire: boolean;
  run: boolean;
  pause: boolean;
}

/** Difficulty / mode modifiers applied on top of a level definition. */
export interface ModeConfig {
  id: 'NORMAL' | 'HARDCORE' | 'ENDLESS';
  label: string;
  desc: string;
  lives: number;
  enemySpeedMul: number;
  enemyHealthBonus: number;
  scoreMul: number;
  /** Endless: level speed ramps up over time. */
  speedRamp?: boolean;
  /** Hardcore: no checkpoints, half score on death. */
  halveScoreOnDeath?: boolean;
  /** Hardcore: one hit from BIG kills. */
  fragile?: boolean;
}

/** Declarative description of one enemy placement inside a level. */
export interface EnemySpawn {
  type: ActorType;
  /** Grid column. */
  col: number;
  /** Grid row (top of the enemy). */
  row: number;
  /** Optional horizontal offset in pixels. */
  offsetX?: number;
  /** Optional vertical offset in pixels. */
  offsetY?: number;
  vx?: number;
  /** Skip spawning this enemy when the player has already cleared the stage. */
  optional?: boolean;
}

/** Declarative description of a free-standing item in the level. */
export interface ItemSpawn {
  type: ActorType;
  col: number;
  row: number;
  offsetX?: number;
  offsetY?: number;
  vx?: number;
}

/** Declarative description of a question/lucky block. */
export interface BlockSpawn {
  col: number;
  row: number;
  type: BlockType;
  containsItem?: ActorType;
}

/** A rectangle of blocks, filled by the level builder. */
export interface BlockRect {
  col: number;
  row: number;
  w: number;
  h: number;
  type: BlockType;
  containsItem?: ActorType;
  /** Only spawn the item when the block is broken. */
  itemEveryOther?: boolean;
}

/** A secret room definition. */
export interface SecretRoomDef {
  /** Pipe column in the main level that leads into the room. */
  entranceCol: number;
  /** Pipe column inside the room that leads back out. */
  exitCol: number;
  /** Column in the MAIN level where the player emerges after leaving the room. */
  returnCol: number;
  /** Room width in columns. */
  width: number;
  theme: 'MEADOW' | 'GEODE' | 'CLOUD' | 'MAGMA' | 'MUSHROOM' | 'PRISMARINE';
  floorType: BlockType;
  platforms: BlockRect[];
  enemies: EnemySpawn[];
  items: ItemSpawn[];
  /** Extra score awarded for discovering the room. */
  bonus?: number;
  /** Unique reward item granted once. */
  reward?: ActorType;
}

/** Complete declarative definition of a stage. */
export interface LevelDef {
  id: StageName;
  title: string;
  subtitle: string;
  /** Background theme used by the renderer. */
  theme: 'OVERWORLD' | 'CAVE' | 'SKY' | 'NETHER' | 'OCEAN' | 'JUNGLE' | 'END';
  /** Total width in columns. */
  cols: number;
  rows: number;
  /** Ground level: row index where solid ground starts. */
  groundRow: number;
  /** Base floor block type. */
  floorType: BlockType;
  /** Secondary sub-floor type. */
  subFloorType: BlockType;
  /** Holes in the ground: [startCol, endCol]. */
  holes?: [number, number][];
  /** Lava pools in the ground (1-4 style). */
  lavaPools?: [number, number][];
  /** Water pools. */
  waterPools?: [number, number][];
  /** Rectangular structures. */
  rects: BlockRect[];
  /** Individual special blocks. */
  blocks: BlockSpawn[];
  /** Enemy placements. */
  enemies: EnemySpawn[];
  /** Free-standing items. */
  items: ItemSpawn[];
  /** Invisible blocks revealed by bumping from below: "col,row,item". */
  invisibleBlocks: [number, number, ActorType][];
  /** Moving platforms: col, row, width, axis, range, speed. */
  platforms?: MovingPlatformDef[];
  /** Secret room attached to this level. */
  secret?: SecretRoomDef;
  /** Flagpole / portal column. */
  exitCol: number;
  /** Boss fight present. */
  boss?: BossDef;
  /** Par time in seconds for the rating. */
  parTime: number;
  /** Total collectible coins in the level (used for rating). */
  totalCoins: number;
}

export interface MovingPlatformDef {
  col: number;
  row: number;
  width: number;
  axis: 'HORIZONTAL' | 'VERTICAL';
  range: number;
  speed: number;
  phase?: number;
}

export interface BossDef {
  /** Column the boss hovers around. */
  col: number;
  /** Row the boss hovers around. */
  row: number;
  health: number;
  /** Boss fight phases. */
  phases: number;
  /** Seconds between fireball volleys. */
  attackCooldown: number;
  /** Does this boss dive at the player? */
  dive?: boolean;
}

/** Runtime per-stage statistics used for the end-of-stage rating. */
export interface RunStats {
  coins: number;
  totalCoins: number;
  enemiesDefeated: number;
  secretsFound: number;
  damageTaken: number;
  deaths: number;
  /** Elapsed play time in seconds. */
  time: number;
  /** Whether the player finished without being hit. */
  flawless: boolean;
  maxCombo: number;
}

export type Rank = 'S' | 'A' | 'B' | 'C';
