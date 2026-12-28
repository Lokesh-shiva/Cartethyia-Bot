import type { WaveDefinition } from "../dungeons";

export type NodeKind = "FIGHT" | "EVENT" | "REST" | "STORY_BREN_FIGHT" | "BOSS" | "PUZZLE";
export type Difficulty = "NORMAL" | "HARD";
export type PuzzleKind = "SEQUENCE" | "LANTERNS" | "SCAR_COUNT";

export type CurrencyBundle = { credits: number; fractonite: number; emberShards: number; fractureKeys?: number };

export interface EventOption {
  id: string;
  label: string;
  hpCostFraction: number;
  setsFlag?: string;
  resultText: string;
}

export interface PuzzleDefinition {
  kind: PuzzleKind;
  limit: number;
  failCostFraction: number;
  hintCostFraction: number;
  success: { hpGainFraction: number; setsFlag?: string };
  forceOption?: { label: string; hpCostFraction: number; setsFlag?: string };
  /** SEQUENCE only: four button symbols replacing the default set. */
  symbols?: string[];
  /** SCAR_COUNT only: the numbers the player collected; the answer is their sum. */
  clues?: number[];
}

export interface PuzzleState {
  kind: PuzzleKind;
  seed: number;
  progress: number[];
  mistakes: number;
  hintsUsed: number;
}

export interface NodeDefinition {
  kind: NodeKind;
  title: string;
  intro: string;
  /** Scene image file name (without .png) under the chapter art folder. */
  art?: string;
  /** Text posted after the node is cleared (clues for the Scar Count live here). */
  resultText?: string;
  waves?: WaveDefinition[];
  options?: EventOption[];
  restFraction?: number;
  puzzle?: PuzzleDefinition;
}

export interface ChapterRewards {
  /** Null for events, which grant no weapon. */
  weaponId: string | null;
  firstClear: CurrencyBundle;
  replay: CurrencyBundle;
}

/** Present on limited-time events (see EVENTS): open to all, once per player, fought as a fixed-stat loaner. */
export interface EventSettings {
  /** Folder under assets/story. */
  artKey: string;
  accent: string;
  closesAt: Date;
  loaner: { characterId: string; level: number; kitLevel: number };
  /** Extra ending text by run flag. */
  endings: Record<string, string>;
}

export interface ChapterDefinition {
  id: number;
  title: string;
  blurb: string;
  requiresWorldLevel: number;
  /** Null when clearing does not raise the World Level. */
  clearsToWorldLevel: number | null;
  enemyWorldLevel: number;
  hardModeMult: number;
  nodes: NodeDefinition[];
  rewards: ChapterRewards;
  event?: EventSettings;
}

export interface RunState {
  nodeIndex: number;
  flags: string[];
  hpFraction: number;
  allyHpFractions: Record<string, number>;
  difficulty: Difficulty;
  puzzle: PuzzleState | null;
}
