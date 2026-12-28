import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { CHAPTERS, EVENTS, getChapter } from "./chapters";
import { NEW_YEAR_EVENT } from "./newYear";
import { validateChapter, chapterNodeDungeon, storyCommandFor, victoryText } from "./chapterRules";
import { decideEventStart } from "./release";
import { planClearRewards } from "./rewards";
import { loanerFightIdentity } from "./loaner";
import { newRunState } from "./runEngine";
import { getScaledWaveEnemy } from "../dungeons";
import { baselineAtk } from "../combat";

const closes = NEW_YEAR_EVENT.event!.closesAt;
const during = new Date(closes.getTime() - 86_400_000);
const opened = new Date(closes.getTime() - 5 * 86_400_000);
const base = { chapter: NEW_YEAR_EVENT, clearedChapterIds: [] as number[], releaseAt: opened as Date | null, now: during, activeRun: null as { id: string } | null, bypassRelease: false };

test("the event is valid, resolvable by id, and never part of the monthly chapters", () => {
  assert.deepEqual(validateChapter(NEW_YEAR_EVENT), []);
  assert.deepEqual(EVENTS, [NEW_YEAR_EVENT]);
  assert.equal(getChapter(NEW_YEAR_EVENT.id), NEW_YEAR_EVENT);
  assert.ok(!CHAPTERS.includes(NEW_YEAR_EVENT));
  assert.deepEqual(NEW_YEAR_EVENT.nodes.map(n => n.kind), ["FIGHT", "PUZZLE", "EVENT", "PUZZLE", "BOSS"]);
});

test("the event closes at midnight IST ending Jan 8", () => {
  assert.equal(closes.toISOString(), "2027-01-08T18:30:00.000Z");
});

test("decideEventStart: opens only between release and close, once per player", () => {
  assert.deepEqual(decideEventStart(base), { action: "START" });
  assert.deepEqual(decideEventStart({ ...base, releaseAt: null }), { action: "DENIED", reason: "NOT_OPEN" });
  assert.deepEqual(decideEventStart({ ...base, now: new Date(opened.getTime() - 1) }), { action: "DENIED", reason: "NOT_OPEN" });
  assert.deepEqual(decideEventStart({ ...base, now: closes }), { action: "DENIED", reason: "ENDED" });
  assert.deepEqual(decideEventStart({ ...base, clearedChapterIds: [NEW_YEAR_EVENT.id] }), { action: "DENIED", reason: "CLEARED" });
});

test("decideEventStart: a started run can be finished after closing; the owner can test before opening but not re-clear", () => {
  assert.deepEqual(decideEventStart({ ...base, now: new Date(closes.getTime() + 1), activeRun: { id: "r" } }), { action: "RESUME", runId: "r" });
  assert.deepEqual(decideEventStart({ ...base, releaseAt: null, bypassRelease: true }), { action: "START" });
  assert.deepEqual(decideEventStart({ ...base, clearedChapterIds: [NEW_YEAR_EVENT.id], bypassRelease: true }), { action: "DENIED", reason: "CLEARED" });
});

test("first clear pays the approved bundle; a second clear pays nothing; never a weapon or World Level", () => {
  const first = planClearRewards(NEW_YEAR_EVENT, false, "NORMAL");
  assert.deepEqual(first.currencies, { credits: 20000, fractonite: 1000, emberShards: 0, fractureKeys: 10 });
  const again = planClearRewards(NEW_YEAR_EVENT, true, "NORMAL");
  assert.deepEqual(again.currencies, { credits: 0, fractonite: 0, emberShards: 0, fractureKeys: 0 });
  for (const p of [first, again]) {
    assert.equal(p.advanceWorldLevelTo, null);
    assert.equal(p.grantWeaponId, null);
    assert.equal(p.grantWeaponCopyId, null);
  }
});

test("each choice is free and has its own ending", () => {
  const options = NEW_YEAR_EVENT.nodes[2]!.options!;
  assert.equal(options.length, 3);
  const endings = options.map(o => {
    assert.equal(o.hpCostFraction, 0);
    return victoryText(NEW_YEAR_EVENT, [o.setsFlag!]);
  });
  assert.equal(new Set(endings).size, 3);
  for (const e of endings) assert.notEqual(e, victoryText(NEW_YEAR_EVENT, []));
  assert.equal(victoryText(CHAPTERS[0]!, ["relic"]), CHAPTERS[0]!.nodes.slice(-1)[0]!.resultText);
});

test("players are pointed at the right command", () => {
  assert.equal(storyCommandFor(NEW_YEAR_EVENT), "/story event");
  assert.equal(storyCommandFor(CHAPTERS[0]!), "/story play");
});

test("the loaner replaces the player's stats, bonuses, element and level", () => {
  const { characterId, level, kitLevel } = NEW_YEAR_EVENT.event!.loaner;
  const f = loanerFightIdentity(characterId, level, kitLevel);
  assert.equal(f.dbUser.element, "GLACIO");
  assert.equal(f.dbUser.level, level);
  assert.equal(f.dbUser.worldLevel, 0);
  assert.equal(f.stats.atk, f.bundle.solaceStats.atk);
  assert.equal(f.bonuses.echoSkill, null);
  assert.equal(f.bonuses.set4pc, null);
  assert.equal(f.roster.position1, "feyra");
});

/** Average result for a player using Frostbind every turn and the Ultimate when ready, with the wave engine's formulas. */
function simulate(nodeIndex: number, startFraction: number, runs = 2000): { winRate: number; hpLeft: number } {
  const { characterId, level, kitLevel } = NEW_YEAR_EVENT.event!.loaner;
  const f = loanerFightIdentity(characterId, level, kitLevel);
  const s = f.stats, elem = 1 + f.bundle.bonuses.elemDmgBonus;
  const gear = 1 + Math.max(0, s.atk / baselineAtk(level) - 1) * 0.4;
  const d = chapterNodeDungeon(NEW_YEAR_EVENT, nodeIndex, "NORMAL");
  let wins = 0, left = 0;
  for (let r = 0; r < runs; r++) {
    let hp = f.bundle.hpMax * startFraction, energy = 0, alive = true;
    for (let w = 0; w < d.waves.length && alive; w++) {
      const e = getScaledWaveEnemy(d, w, 0), vibMax = d.waves[w]!.vibBar ?? 50;
      let ehp = e.hp * gear, vib = vibMax, stun = 0;
      while (alive) {
        const red = stun > 0 ? 0 : Math.min(0.9, e.def_ / (e.def_ + 600));
        const ult = energy >= 100;
        const dmg = s.atk * (ult ? 2.84 : 1.46) * (1 - red) * (ult || Math.random() < s.critRate ? s.critDmg : 1) * elem;
        energy = ult ? 0 : energy + 20;
        vib -= dmg * (ult ? 0.8 : 0.55);
        ehp -= dmg;
        if (vib <= 0 && stun === 0) stun = 2;
        if (ehp <= 0) break;
        if (stun > 0) { stun--; if (stun === 0) vib = vibMax; continue; }
        // Feyra's weaken is up (-20%); Glacio's Frost Shield absorbs 40% of a hit, 25% of the time.
        hp -= Math.max(1, e.atk * 0.9 * 0.8 - s.def * 0.4) * (Math.random() < 0.25 ? 0.6 : 1);
        if (hp <= 0) alive = false;
      }
    }
    if (alive) { wins++; left += hp / f.bundle.hpMax; }
  }
  return { winRate: wins / runs, hpLeft: wins ? left / wins : 0 };
}

test("the fights are winnable by anyone using Frostbind, but the enemies do get to hit back", () => {
  const open = simulate(0, 1), boss = simulate(4, 1), tiredBoss = simulate(4, 0.65);
  assert.ok(open.winRate > 0.97 && open.hpLeft < 0.97, JSON.stringify(open));
  assert.ok(boss.winRate > 0.95 && boss.hpLeft > 0.3 && boss.hpLeft < 0.8, JSON.stringify(boss));
  assert.ok(tiredBoss.winRate > 0.75, JSON.stringify(tiredBoss));
});

test("normal dungeon and chapter waves keep the default vibration bar", () => {
  for (const c of CHAPTERS) for (const n of c.nodes) for (const w of n.waves ?? []) assert.equal(w.vibBar, undefined);
});

test("every scene, the map backdrop and the victory picture exist", () => {
  const dir = path.join("assets", "story", NEW_YEAR_EVENT.event!.artKey);
  for (const name of [...NEW_YEAR_EVENT.nodes.map(n => n.art!), "backdrop", "victory"]) {
    assert.ok(fs.existsSync(path.join(dir, `${name}.png`)), name);
  }
});
