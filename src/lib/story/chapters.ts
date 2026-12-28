import { CHAPTER_1 } from "./chapter1";
import { NEW_YEAR_EVENT } from "./newYear";
import type { ChapterDefinition } from "./types";

export { validateChapter, chapterNodeDungeon, storyCommandFor, victoryText } from "./chapterRules";

export const CHAPTERS: ChapterDefinition[] = [CHAPTER_1];

/** Limited-time events. Kept apart from CHAPTERS so they never affect monthly chapter order. */
export const EVENTS: ChapterDefinition[] = [NEW_YEAR_EVENT];

export function getChapter(id: number): ChapterDefinition | null {
  return [...CHAPTERS, ...EVENTS].find(c => c.id === id) ?? null;
}
