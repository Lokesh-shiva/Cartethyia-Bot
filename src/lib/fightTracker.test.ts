import { test } from "node:test";
import assert from "node:assert/strict";
import { interruptedFightsWhere, interruptedFightText, processStartedAt } from "./fightTracker";

test("only fights from before this process started count as interrupted", () => {
  const boot = processStartedAt(1_000_000, 30);
  assert.equal(boot.getTime(), 970_000);
  const { startedAt } = interruptedFightsWhere(boot);
  assert.ok(new Date(969_999) < startedAt.lt);
  assert.ok(!(new Date(985_000) < startedAt.lt), "a fight started during startup is live");
});

test("a cut-off story fight says the progress is saved", () => {
  assert.match(interruptedFightText("Story", 0), /progress is saved/);
  assert.doesNotMatch(interruptedFightText("Story", 0), /lost/);
  assert.match(interruptedFightText("Dungeon", 1), /1 ◈ Resonance Aura.*refunded/);
  assert.match(interruptedFightText("Duel", 0), /no resources were deducted/);
});
