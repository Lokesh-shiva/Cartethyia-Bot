import { test } from "node:test";
import assert from "node:assert/strict";
import { ChannelType } from "discord.js";
import { activeMeter } from "../concertoEnergy";
import { labelLines } from "./mapCard";
import { storyChannelOf } from "./storyFlow";

test("a lone ally shows the meter that unlocks their Ultimate", () => {
  const m = { energy: 100, concerto: 40 };
  assert.deepEqual(activeMeter({ ...m, allyId: "feyra", hasBench: false }), { label: "Ultimate", value: 40 });
  assert.deepEqual(activeMeter({ ...m, allyId: "bren", hasBench: false }), { label: "Ultimate", value: 40 });
  assert.deepEqual(activeMeter({ ...m, allyId: "vesper", hasBench: false }), { label: "Energy", value: 100 });
  assert.deepEqual(activeMeter({ ...m, allyId: "feyra", hasBench: true }), { label: "Energy", value: 100 });
  assert.deepEqual(activeMeter({ ...m, allyId: null, hasBench: false }), { label: "Energy", value: 100 });
});

test("a story can be started or resumed from inside a thread", () => {
  const text = { type: ChannelType.GuildText, threads: {}, isThread: () => false } as any;
  const inside = (parent: any) => ({ isThread: () => true, parent }) as any;
  assert.equal(storyChannelOf(text), text);
  assert.equal(storyChannelOf(inside(text)), text);
  assert.equal(storyChannelOf(inside({ type: ChannelType.GuildForum, threads: {} })), null);
  assert.equal(storyChannelOf(inside(null)), null);
  assert.equal(storyChannelOf({ isThread: () => false } as any), null);
  assert.equal(storyChannelOf(null), null);
});

test("long node names wrap on short maps and shorten on long ones", () => {
  assert.deepEqual(labelLines("The Silent Square", 21, true), ["The Silent Square"]);
  assert.deepEqual(labelLines("What Do You Leave Behind?", 21, true), ["What Do You", "Leave Behind?"]);
  assert.deepEqual(labelLines("The Year That Would Not End", 21, true), ["The Year That", "Would Not End"]);
  assert.deepEqual(labelLines("The Year That Would Not End", 14, false), ["The Year That."]);
});
