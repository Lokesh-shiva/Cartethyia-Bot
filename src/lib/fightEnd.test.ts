import { test } from "node:test";
import assert from "node:assert/strict";
import { fightClosed, fightWasDeleted, raidIsAbandoned } from "./fightEnd";

test("a fight closes on timeout and when its message, thread, channel or server is deleted", () => {
  for (const r of ["time", "messageDelete", "threadDelete", "channelDelete", "guildDelete"]) assert.equal(fightClosed(r), true, r);
});

test("a normal turn (limit) or a deliberate stop (user) does not close the fight", () => {
  assert.equal(fightClosed("limit"), false);
  assert.equal(fightClosed("user"), false);
});

test("deletion is distinguished from a timeout so nobody wins a duel by deleting it", () => {
  assert.equal(fightWasDeleted("threadDelete"), true);
  assert.equal(fightWasDeleted("time"), false);
});

test("a raid is abandoned once every living player has missed a turn in a row", () => {
  assert.equal(raidIsAbandoned(2, 3), false);
  assert.equal(raidIsAbandoned(3, 3), true);
});

test("a last survivor gets two missed turns, not one", () => {
  assert.equal(raidIsAbandoned(1, 1), false);
  assert.equal(raidIsAbandoned(2, 1), true);
});
