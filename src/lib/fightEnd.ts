// Why a fight's button collector stopped. discord.js reports deletions with their own reasons,
// so checking only for "time" left the fight registered forever once its thread was deleted.
const DELETED = new Set(["messageDelete", "threadDelete", "channelDelete", "guildDelete"]);

export function fightWasDeleted(reason: string): boolean {
  return DELETED.has(reason);
}

/** True when nobody can act any more: the turn timed out, or its message/thread is gone. */
export function fightClosed(reason: string): boolean {
  return reason === "time" || DELETED.has(reason);
}

/** A raid ends once every living player has missed a turn in a row (a lone survivor gets two). */
export function raidIsAbandoned(consecutiveSkips: number, livingPlayers: number): boolean {
  return consecutiveSkips >= Math.max(2, livingPlayers);
}
