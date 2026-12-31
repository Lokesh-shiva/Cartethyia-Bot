// Tracks active fight threads in the DB so they can be cleaned up on bot restart.
// Each fight registers on entry and deregisters on any exit (win/lose/flee/timeout).

import prisma from "./prisma";

export async function registerFight(userId: string, threadId: string, guildId: string, command: string, auraCost: number = 0): Promise<void> {
  await prisma.activeFight.upsert({
    where:  { userId },
    create: { userId, threadId, guildId, command, auraCost },
    update: { threadId, guildId, command, startedAt: new Date(), auraCost },
  }).catch(() => {});
}

// Dungeon rechallenges spend additional Aura on the SAME already-registered
// fight (registerFight isn't called again per rechallenge) — accumulate the
// total so a mid-session restart refunds everything actually spent, not just
// the first run's cost.
export async function addFightAuraCost(userId: string, extraCost: number): Promise<void> {
  await prisma.activeFight.update({
    where: { userId },
    data:  { auraCost: { increment: extraCost } },
  }).catch(() => {});
}

/** When this bot process started. Fights registered later are live, not left over from the previous session. */
export function processStartedAt(now = Date.now(), uptimeSeconds = process.uptime()): Date {
  return new Date(now - uptimeSeconds * 1000);
}

/** Prisma filter for fights cut off by a restart. */
export function interruptedFightsWhere(bootedAt: Date) {
  return { startedAt: { lt: bootedAt } };
}

/** What to tell a player whose fight was cut off. Story runs autosave, so only the current fight is lost. */
export function interruptedFightText(command: string, auraCost: number): string {
  const resource = command === "Story"
    ? "Your story progress is saved. Only this fight restarts: use **/story play** or **/story event** to continue."
    : auraCost > 0
    ? `Your progress has been lost, but your **${auraCost} ◈ Resonance Aura** has been refunded.\nYou may start a new fight anytime.`
    : "Your progress has been lost but no resources were deducted.\nYou may start a new fight anytime.";
  return `The **${command}** was interrupted by a system restart.\n\n${resource}`;
}

export async function clearFight(userId: string): Promise<void> {
  await prisma.activeFight.deleteMany({ where: { userId } }).catch(() => {});
}
