// New Year event: "The Last Night of the Year". Open to every player; everyone fights as the same loaned Feyra.
// Design: docs/superpowers/specs/2026-12-28-new-year-story-event-design.md
import type { EchoDefinition } from "../echoes";
import type { WaveDefinition } from "../dungeons";
import type { ChapterDefinition } from "./types";

// Event-only enemies: deliberately NOT in ECHO_DEFINITIONS so they never drop or appear elsewhere.
const RIME_SHADE: EchoDefinition = {
  name: "Rime Shade", element: "GLACIO", cost: 1, assetFile: "Rime Shade.png",
  hp: 190, atk: 28, def: 16, rarityWeights: [100, 0, 0],
};
const HOLLOW_REVELER: EchoDefinition = {
  name: "Hollow Reveler", element: "HAVOC", cost: 1, assetFile: "Hollow Reveler.png",
  hp: 210, atk: 30, def: 18, rarityWeights: [100, 0, 0],
};
const ENDLESS_YEAR: EchoDefinition = {
  name: "The Year That Would Not End", element: "SPECTRO", cost: 3, assetFile: "The Year That Would Not End.png",
  hp: 560, atk: 66, def: 52, rarityWeights: [100, 0, 0],
};

// vib is well above the dungeon default: at 50, every Frostbind would shatter and the enemy could never act.
const w = (e: EchoDefinition, hp: number, atk: number, def: number, vib: number): WaveDefinition =>
  ({ enemyName: e.name, hpMult: hp, atkMult: atk, defMult: def, vibBar: vib, customEnemy: e });

export const NEW_YEAR_EVENT_ID = 1000;

export const NEW_YEAR_EVENT: ChapterDefinition = {
  id: NEW_YEAR_EVENT_ID,
  title: "The Last Night of the Year",
  blurb: "In a snowbound town, every clock has stopped one minute before midnight. Feyra has come to find out who is holding it there.",
  requiresWorldLevel: 0,
  clearsToWorldLevel: null,
  enemyWorldLevel: 0,
  hardModeMult: 1,
  event: {
    artKey: "newyear",
    accent: "#7cc7ff",
    // Midnight IST at the end of Jan 8.
    closesAt: new Date("2027-01-08T18:30:00Z"),
    loaner: { characterId: "feyra", level: 60, kitLevel: 5 },
    endings: {
      left_regret: "Behind you, something small lets go of the old year and does not follow. Feyra walks a little lighter. 'Good,' she says. 'It was never yours to carry this far.'",
      left_promise: "The promise you set down in the snow is still there when the light reaches it. Feyra looks back once. 'Unfinished is not the same as broken. You have a whole year to pick it up again.'",
      left_name: "Over the square, one firework opens late and alone. Feyra says the name you left, quietly, exactly once. 'There. Now the new year has heard it too.'",
    },
  },
  rewards: {
    weaponId: null,
    firstClear: { credits: 20000, fractonite: 1000, emberShards: 0, fractureKeys: 10 },
    replay: { credits: 0, fractonite: 0, emberShards: 0, fractureKeys: 0 },
  },
  nodes: [
    {
      kind: "FIGHT", title: "The Silent Square", art: "square",
      intro: "Snow hangs in the air without falling. Fireworks stand unlit in their racks, and every clock reads 11:59. Feyra steps into the square, and the shadows between the stalls turn to look.\n\n*You fight as **Feyra** tonight. Your own gear and level make no difference here.*",
      resultText: "Feyra brushes frost from her sleeve. 'They were not guarding the square. They were waiting in it. Everyone here is waiting.'",
      waves: [w(RIME_SHADE, 3.4, 3.4, 3, 200), w(HOLLOW_REVELER, 3.6, 3.6, 3, 200)],
    },
    {
      kind: "PUZZLE", title: "Light the Lanterns", art: "square",
      intro: "Nine paper lanterns hang over the square, some lit, some dark. Pressing one flips it and its neighbors. Light them all, so the town can find its way back.",
      puzzle: {
        kind: "LANTERNS", limit: 14, failCostFraction: 0.10, hintCostFraction: 0.05,
        success: { hpGainFraction: 0.15, setsFlag: "lanterns_lit" },
      },
      resultText: "Lantern light spills across the snow. In the windows, people stand mid-toast, glasses raised, not quite breathing. The bell tower waits at the end of the street.",
    },
    {
      kind: "EVENT", title: "What Do You Leave Behind?", art: "crossroads",
      intro: "At the foot of the tower, a small stone bowl sits in the snow. The old custom says you leave one thing here before the year turns. Feyra waits without looking at you. 'Take your time. It is the one thing this town has plenty of.'",
      options: [
        { id: "regret", label: "A regret", hpCostFraction: 0, setsFlag: "left_regret", resultText: "You set down a regret" },
        { id: "promise", label: "A promise", hpCostFraction: 0, setsFlag: "left_promise", resultText: "You set down a promise" },
        { id: "name", label: "A name", hpCostFraction: 0, setsFlag: "left_name", resultText: "You set down a name" },
      ],
      resultText: "The bowl fills with snow and covers it. High above, for the first time tonight, the great bell shivers.",
    },
    {
      kind: "PUZZLE", title: "The Midnight Bell", art: "belltower",
      intro: "The bell remembers how midnight goes, but it has lost its place. It hums the pattern to you once. Ring it back.",
      puzzle: {
        kind: "SEQUENCE", limit: 2, failCostFraction: 0.10, hintCostFraction: 0.05,
        symbols: ["🔔", "❄️", "⭐", "🎆"],
        success: { hpGainFraction: 0.25, setsFlag: "bell_rung" },
      },
      resultText: "The sound rolls out over the rooftops, and somewhere a clock ticks. Then something enormous, wound in ribbon and broken clock hands, unfolds itself from the belfry to stop the next one.",
    },
    {
      kind: "BOSS", title: "The Year That Would Not End", art: "boss",
      intro: "It is made of every day nobody wanted to let go of. It is not cruel. It is only afraid of what comes after it. Feyra lets the cold gather in her hands. 'I know. But they have somewhere to be.'",
      waves: [w(ENDLESS_YEAR, 5, 2.2, 2, 300)],
      resultText: "The clock strikes twelve. Snow begins to fall again, glasses meet, and the whole sky goes up in light.",
    },
  ],
};
