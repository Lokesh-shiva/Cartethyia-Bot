import {
  SlashCommandBuilder, ChatInputCommandInteraction,
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  ComponentType, ButtonInteraction, TextChannel, ChannelType,
  AttachmentBuilder, PermissionFlagsBits,
} from "discord.js";
import * as path from "path";
import * as fs   from "fs";
import prisma    from "../../lib/prisma";
import { getBoss, scaledBoss }      from "../../lib/bosses";
import { ALL_FIELD_BOSSES, FieldBoss }  from "../../lib/fieldBosses";
import { calcPlayerDamage, calcEnemyDamage, hpBar, buildRewardText } from "../../lib/combat";
import { awardUser } from "../../lib/economy";
import { fightWasDeleted, raidIsAbandoned } from "../../lib/fightEnd";
import { registerFight, clearFight } from "../../lib/fightTracker";
import {
  resolvePlayerBonuses, applyBonuses, applyAbilityAttack,
  abilityCritRate, abilityVib, applyLifesteal, PlayerBonuses,
  elemIgniteProc, elemFrostShield, elemDischargeEnergy,
  elemWindstrideMult, elemVoidSurgeHeal, elemRadianceRegen, elemRadianceCrit,
  effectiveSkillCooldown, ResolvedStats,
} from "../../lib/setBonus";
import { compositeHasSecondWind } from "../../lib/abilityEffects";
import {
  initNamedSetState, NamedSetState,
  smolderingSovereignOnAction, smolderingSovereignOnDamageTaken, smolderingSovereignOnSkill,
  frostveilBastionOnHitTaken, frostveilBastionCheckPanicShield,
  stormcallersOathOnUltimate, stormcallersOathCheckThunderbolt, stormcallersOathOnBasic,
  windstridersLegacyOnHit, windstridersLegacyOnBigHitTaken, windstridersLegacyCheckExplosion,
  voidbornRemnantOnShatter, voidbornRemnantCheckFrenzy, voidbornRemnantFrenzyActive,
  radiantConvergenceOnTurnHeal, radiantConvergenceOnHitTaken, radiantConvergenceOnCrit, radiantConvergenceCheckBurstHeal,
} from "../../lib/namedSets";
import { echoSkillBaseMult, applyEchoSkill } from "../../lib/echoSkills";
import { incrementWeaponBond }    from "../../lib/weaponAwakening";
import { generateRaidCard }       from "../../lib/versusCard";
import { isOwner }                from "../../lib/owner";
import {
  CombatStats, addCombatStats, emptyCombatStats, formatCombatStats,
  formatCombatStatsSummary, recordDamageDone, recordDamageTaken,
  recordDirectHeal, recordLifesteal, recordShatter, recordVibrationDamage,
  sumCombatStats,
} from "../../lib/combatStats";
import {
  BOSS_ECHO_DEFINITIONS, rollRarity, rollMainStat, substatCount,
  rollSubstats, rollSubstatValue, calcMainStatValue, scaledFieldBossRarityWeights,
} from "../../lib/echoes";
import {
  SOLACE, PLAYER_SELF_INTRO, PLAYER_SELF_OUTRO,
  SOLACE_FORTE_CONFIG, SOLACE_FORTE_GAIN_PER_BASIC,
  getSolaceForteAtkBonus, getSolaceForteCritRateBonus, getSolaceForteDefBonus,
  solaceIntroEffect, solaceOutroEffect, solaceBasicDamageMult, solaceAttunementAtkCritBonus,
  solaceAttunementDefBonus, solaceConvergenceHealPct, solaceConvergenceCleanseCount,
  solaceUltimateDoubleTurns, resolveSolaceStats,
} from "../../lib/solace";
import { resolveIntroOutroEffect, IntroOutroEffect } from "../../lib/introOutro";
import {
  AttunementState, cycleAttunementMode,
  getAttunementAtkMult, getAttunementCritRateBonus, getAttunementDefMult,
} from "../../lib/attunement";
import {
  getWellspringBaseAtkMult, getWellspringBaseEnergyBonus,
  getWellspringAtkBonus, getWellspringCritRateBonus, getWellspringDefBonus,
} from "../../lib/wellspring";
import { ForteState, addForteCharge, isForteMaxed, resetForte } from "../../lib/forte";
import { AllyAction, AllyActionTarget, applyAllyAction, scaleOutgoingHealing } from "../../lib/allyActions";
import { addConcertoEnergy } from "../../lib/concertoEnergy";
import { DebuffState, applyDebuff, tickDebuffs, getWeakenedMult, cleanseDebuffs } from "../../lib/debuffs";
import { AlphaRoundState, beginAlphaRound, recordAlphaAction } from "../../lib/alphaRaidRounds";
import { getOrCreateCharacterProgress, MAX_KIT_LEVEL } from "../../lib/characterProgress";
import { CHARACTER_KITS, PlayableCharacterKit, CharacterCombatContext } from "../../lib/characterKit";
import {
  kaelithStackCap, kaelithBasicStackGain, kaelithUltimateBaseMult, KAELITH_PER_STACK_ULT_BONUS,
  KAELITH_FORTE_CONFIG, KAELITH_FORTE_GAIN_PER_BASIC, KaelithMechanicState,
} from "../../lib/kits/kaelithKit";
import {
  VesperMechanicState, VesperSkillResult, VESPER_FORTE_CONFIG, VESPER_FORTE_GAIN_PER_BASIC, vesperUltimateBaseMult,
} from "../../lib/kits/vesperKit";
import {
  RiloMechanicState, RiloSkillResult, RILO_FORTE_CONFIG, RILO_FORTE_GAIN_PER_BASIC,
  RILO_SHIELD_GAIN_PER_BASIC, RILO_C2_DEF_SHRED_PCT, riloMaxShield, riloUltimateBaseMult, riloUltimateShieldFromDamage, riloOnHitTaken,
} from "../../lib/kits/riloKit";
import {
  RhovenMechanicState, RhovenSkillResult, rhovenUltimateWeaken, rhovenUltimateBaseMult, rhovenMaxTempoStacks,
  RHOVEN_FORTE_CONFIG, RHOVEN_FORTE_GAIN_PER_BASIC,
} from "../../lib/kits/rhovenKit";
import {
  BrenMechanicState, BrenSkillResult, BrenUltimateResult, brenSkillLifestealPct,
  BREN_FORTE_CONFIG, BREN_FORTE_GAIN_PER_BASIC, BREN_C5_LINGER_TURNS, BREN_C5_LINGER_BONUS,
} from "../../lib/kits/brenKit";
import {
  FeyraMechanicState, FeyraSkillResult, FeyraUltimateResult, feyraWeaken, feyraMaxFrostStacks,
  FEYRA_FORTE_CONFIG, FEYRA_FORTE_GAIN_PER_BASIC,
} from "../../lib/kits/feyraKit";
import "../../lib/kits";
import {
  resolveRoster, nextAliveFallback, isTeamWiped, swappableTargets, positionLabel, positionValue,
  ResolvedRoster, PositionIndex,
} from "../../lib/teamPositions";
import { StringSelectMenuBuilder, StringSelectMenuInteraction } from "discord.js";

interface RaidAllyBundle {
  characterId: string; kit: PlayableCharacterKit; hp: number; hpMax: number;
  mechanicState: unknown; basicLevel: number; skillLevel: number; ultimateLevel: number;
  introLevel: number; forteLevel: number; constellation: number; solaceStats: any;
  bonuses: PlayerBonuses;
}

// ── Unified boss handle (works for both World bosses and Field bosses) ─────────
export interface RaidBossConfig {
  id:       string;
  name:     string;
  title:    string;
  element:  string;
  weakness: string;
  artFile:  string;
  baseHp:   number;
  baseAtk:  number;
  baseDef:  number;
  vibBar:   number;
  moves:    { name: string; damage: number; effect: string }[];
  defeatLoot: {
    credits: number; tuningModules: number; sealingTubes: number;
    forgingOres: number; paradoxCores: number; resonanceExp: number;
  };
}

/** Encode / decode a boss choice value ("wl:0" or "field:ignis_behemoth") */
function encodeBossChoice(type: "wl" | "field", key: string | number): string {
  return `${type}:${key}`;
}

function getRaidBoss(choiceValue: string): RaidBossConfig | null {
  const [type, key] = choiceValue.split(":");
  if (type === "wl") {
    const wl   = parseInt(key, 10);
    const boss = getBoss(wl);
    if (!boss) return null;
    return boss as RaidBossConfig; // Boss already has defeatLoot
  }
  if (type === "field") {
    const fb = ALL_FIELD_BOSSES.find(b => b.id === key);
    if (!fb) return null;
    // Generate loot scaled to field boss difficulty
    return {
      ...fb,
      defeatLoot: fieldBossLoot(fb),
    };
  }
  return null;
}

/** Derive loot for a field boss (they have no fixed loot table) */
function fieldBossLoot(fb: FieldBoss) {
  // Scale based on baseHp as a proxy for difficulty
  const tier = fb.baseHp / 2000; // ~1.8 for weakest, up to ~2.94 for toughest (post +20% balance pass)
  return {
    credits:       Math.floor(4000  * tier),
    tuningModules: Math.floor(9     * tier),
    sealingTubes:  Math.floor(7     * tier),
    forgingOres:   Math.floor(6     * tier),
    paradoxCores:  Math.floor(3     * tier),
    resonanceExp:  Math.floor(1200  * tier),
  };
}

// ── Smart party-aware boss scaling ─────────────────────────────────────────────
//
// Boss HP = f(total party ATK) → a geared squad faces a proportionally harder boss
// Boss ATK = f(avg player HP)  → boss damage reflects actual player survivability
// More players → more total HP pool so boss hits slightly harder + more HP total
//
// Raw ATK alone understates real damage output once crit rate/dmg and elemental
// DMG bonus are stacked. This folds in the same multipliers combat actually
// applies: expected crit multiplier (1 + critRate * (critDmg - 1)) and the
// elemental DMG bonus (1 + elemDmg).
// 2026-07-04 correction: the first version of this (full linear multiply)
// overcorrected badly. It was calibrated against one maxed-out outlier account,
// but ANY invested player has non-trivial crit/elemDmg — every element grants
// ~20% elemDmg baseline alone — so the full multiplier (7-11×+ for a normal
// built character) inflated bossHp/DEF/vibBar for basically everyone, not just
// extreme accounts. A 2-player raid of decently-built (not even maxed) Aero
// characters got a computed bossHp of ~8.3M and nearly wiped by turn 4 with the
// boss barely scratched. Dampened via sqrt so the correction is real but far
// gentler: a rawMult of 7.56 (the wipe case) becomes a 2.75× power multiplier
// instead of 7.56×, and the extreme maxed-outlier case (rawMult ~11) becomes
// ~3.3× instead of ~11×.
function effectivePower(p: RaidParticipant): number {
  const critMult = 1 + Math.min(1, p.critRate) * Math.max(0, p.critDmg - 1);
  const elemMult = 1 + Math.max(0, p.elemDmg);
  return p.atk * Math.sqrt(critMult * elemMult);
}

function computeRaidBossStats(
  boss: RaidBossConfig,
  participants: RaidParticipant[],
): { hp: number; atk: number; def: number; vibBar: number } {
  const n          = participants.length;
  const totalPower = participants.reduce((s, p) => s + effectivePower(p), 0);
  const totalHp    = participants.reduce((s, p) => s + p.hpMax, 0);
  const totalAtk   = participants.reduce((s, p) => s + p.atk, 0);
  const avgPower   = totalPower / n;
  const avgHp      = totalHp    / n;
  const avgAtk     = totalAtk   / n;

  // ── HP ──────────────────────────────────────────────────────────────────────
  // Target ~28 skill-cycle turns of the full party to clear the boss.
  // Per turn, an average player deals avgPower * ~2.2 (basic/skill/ult average).
  // We want total HP ≈ totalPower * 2.2 * 28 * 0.80 so geared parties still feel pressure.
  // 2026-07-02 balance pass: multiplied by 1.35 (raids should hit noticeably harder
  // than a solo /field-boss fight).
  // 2026-07-03 difficulty pass: another ×1.37 on top (players reported raids/bosses
  // as too easy — accumulated power from named sets/evolved abilities/awakened
  // weapons had outpaced these targets since they were last tuned).
  // 2026-07-03 (2nd pass): HP/ATK/DEF are now PURELY party-derived — no floor tied
  // to boss.baseHp/baseAtk/baseDef at all. Previously a boss's own base stats could
  // override the party-scaled target (e.g. WL8's huge baseDef vs. a field boss's
  // tiny one), so which boss you picked mattered far more than your party's actual
  // size/gear — a WL0 or field boss raid was trivial next to a WL8 one. The chosen
  // boss is now purely cosmetic (name/element/moves/loot); difficulty is uniform
  // across every raid option for the same party.
  // 2026-07-04: totalAtk → totalPower (folds in crit/elemDmg, see effectivePower above).
  const bossHp  = Math.floor(totalPower * 2.2 * 28 * 0.80 * 1.35 * 1.37);

  // ── ATK ─────────────────────────────────────────────────────────────────────
  // Each AoE response should drain ~12–18% of a player's HP after their DEF.
  // Normal raids retain one response per player action; Alpha Raids use the same
  // response once after every living participant has had one action.
  // Baseline: boss ATK that deals ~15% avgHp against avgDef ≈ avgHp / 7 defense.
  // calcEnemyDamage → dmg = base * (1 - def / (def + 250))
  // Solve: 0.15 * avgHp = baseAtk * 0.6  →  baseAtk ≈ avgHp * 0.25
  // 2026-07-02 balance pass: bumped 0.25 → 0.34 (+36%) so raid boss hits land
  // meaningfully harder than the equivalent solo field-boss fight.
  // 2026-07-03 difficulty pass: bumped again 0.34 → 0.46 (+35%).
  const bossAtk = Math.floor(avgHp * 0.46);

  // ── DEF ─────────────────────────────────────────────────────────────────────
  // Party-derived baseline (150) instead of the selected boss's own baseDef —
  // that ranged 60 (WL0) to 1080 (WL8), an 18× spread that made boss choice
  // dominate difficulty far more than party size/gear ever could.
  // Uses raw avgAtk, NOT avgPower — DEF received shouldn't also get the
  // crit/elemDmg correction on top of HP and vibBar. Stacking the same
  // correction three times (HP harder to burn down, damage-dealt reduced by
  // higher DEF, AND vib bar harder to drain) is what caused the 2026-07-04
  // near-wipe above. DEF only needs to track raw gear investment.
  const gearMult = Math.max(1.55, Math.sqrt(avgAtk / 300));
  const bossDef  = Math.floor(150 * gearMult);

  // ── Vibration bar ───────────────────────────────────────────────────────────
  // Previously scaled off boss.vibBar/boss.baseHp ratio applied to the new
  // totalAtk-scaled bossHp. That's the wrong basis: a single attack's damage
  // only ever comes from ONE player's ATK, not the party's total — so for a
  // minimum-size raid (2 players), vibBar came out sized for roughly one hit.
  // A crit ultimate + weakness hit measured at ~107% of the bar in one attack.
  // Vib bar now scales off avgPower directly (independent of party size) so a
  // single strong hit only ever takes a meaningful bite — target ~15% of the
  // bar for a worst-case crit ultimate + weakness hit.
  const vibBar = Math.max(200, Math.floor(avgPower * 45));

  return { hp: Math.floor(bossHp), atk: Math.floor(bossAtk), def: Math.floor(bossDef), vibBar };
}

// ── In-memory raid state ───────────────────────────────────────────────────────
interface RaidParticipant {
  userId:         string;
  name:           string;
  element:        string;
  worldLevel:     number;
  hp:             number;
  hpMax:          number;
  energy:         number;
  skillCd:        number;
  atk:            number;
  def:            number;
  spd:            number;
  critRate:       number;
  critDmg:        number;
  elemDmg:        number;
  lifesteal:      number;
  bonuses:        PlayerBonuses;
  firstAction:    boolean;
  secondWindUsed: boolean;
  dmgDealt:       number;
  combatStats:    CombatStats;
  isDefeated:     boolean;
  namedState:            NamedSetState;
  glacioShieldTurnsLeft: number;
  glacioShieldElemBonus: number;
  riloDefBuffTurnsLeft:  number;
  riloDefBuffPct:        number;
  brenLingerTurnsLeft: number;
  brenLingerBonus:     number;
  stormBuffTurnsLeft:    number;
  stormBuffCritBonus:    number;
  havocFrenzyAtkMult:    number;
  havocFrenzyLifesteal:  number;
  havocFrenzyDefIgnore:  number;
  echoSkillCd:           number;
  nextCritArmed:         boolean;
  // ── Milestone 3d: per-participant team state (dev guild only) ────────────────
  hasSolace:      boolean;
  allySolaceStats: (ResolvedStats & { hasWellspring?: boolean; wellspringRefinement?: number }) | null; // each participant's own resolved stats
  allyBonuses: PlayerBonuses | null; // the currently-active ally's own full bonus set (elemDmgBonus/lifesteal/echoSkill/named-set/etc.)
  solaceBasicLevel: number;
  solaceSkillLevel: number;
  solaceUltimateLevel: number;
  solaceIntroLevel: number;
  solaceForteLevel: number;
  solaceConstellation: number;
  // Legacy "player"|"ally" flag — kept exactly as before so the existing
  // per-character dispatch logic below doesn't need to change. Derived each
  // turn from activePosition/roster; the REAL source of truth for which of
  // the 3 roster positions is active is activePosition.
  activeUnit:     "player" | "ally";
  allyHp:         number;
  allyHpMax:      number;
  roster:         ResolvedRoster;
  activePosition: PositionIndex;
  allyBundles:    Partial<Record<PositionIndex, RaidAllyBundle>>;
  concertoEnergy: number;
  playerDebuffs:  DebuffState;
  attunement:     AttunementState;
  attunementDoubleTurnsLeft: number;
  solaceForte:    ForteState;
  forteEmpoweredTurnsLeft:   number;
  activeAllyCharacterId: string | null;
  allyKit: PlayableCharacterKit | null;
  allyMechanicState: unknown;
}

interface ActiveRaid {
  bossChoice:    string;
  bossHp:        number;
  bossHpMax:     number;
  bossAtk:       number;   // scaled after party is known
  bossDef:       number;   // scaled after party is known
  bossVib:       number;
  bossVibMax:    number;
  isShattered:   boolean;
  shatterLeft:   number;
  bossDefShredTurnsLeft: number; // Permafrost Sovereign echo skill — shared, since the boss is a single shared target
  bossDefShredPct:       number;
  bossWeakenTurnsLeft: number; // Rhoven's Ultimate — reduces the boss's own outgoing damage, shared like bossDefShredTurnsLeft
  bossWeakenPct:       number;
  feyraBossWeakenTurnsLeft: number; // Feyra's Ultimate — separate shared counter, same shape as Rhoven's own
  feyraBossWeakenPct:       number;
  // ── Alpha Raid Phase 3: real per-character boss AI state ──────────────────
  // Only ever populated when alphaOptions is present — undefined/0 for every
  // normal /raid boss. Mirrors how a player's own allyMechanicState/skillCd
  // round-trip, but for the boss itself.
  bossMechanicState: unknown;
  bossSkillCdTurns:  number;
  bossShieldHp:         number; // absorbs incoming player damage before bossHp, from a kit's SHIELD_ALLY action
  bossShieldTurnsLeft:  number;
  bossAtkBuffPct:        number; // from a kit's BUFF_ALLY_ATK action
  bossAtkBuffTurnsLeft:  number;
  phase:         "RECRUITING" | "FIGHTING";
  threadId?:     string;   // set once the fight thread exists, so "already active" can link to it
  skippedTurns?: number;   // consecutive timed-out turns; everyone missing one ends the raid
  participants:  RaidParticipant[];
  currentIdx:    number;
  turn:          number;
  alphaRound?:   AlphaRoundState;
  channelId:     string;
  guildId:       string;
  organizerId:   string;
  recruitMsg?:   any;      // reference to the recruiting embed message for live updates
  joinCollector?: any;     // stopped when the raid ends so stale collectors don't bleed into new raids
  isDevGuild:    boolean;  // Milestone 3d: gates team-mechanic state/buttons/status line
}

const activeRaids  = new Map<string, ActiveRaid>(); // channelId → raid
const joiningUsers = new Map<string, string>();      // userId → channelId
const ENERGY_PER_TURN = 20;
const SKILL_CD        = 3;
const JOIN_WINDOW_MS  = 5 * 60 * 1000;
const TURN_TIMEOUT_MS = 5 * 60 * 1000;
const MIN_PLAYERS     = 2;
const MAX_PLAYERS     = 6;

function canManageRaids(interaction: ChatInputCommandInteraction): boolean {
  if (isOwner(interaction.user.id)) return true;
  return interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ?? false;
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function elementEmoji(el: string): string {
  const m: Record<string, string> = {
    FUSION:"🔥", GLACIO:"❄️", ELECTRO:"⚡", AERO:"🌪️", HAVOC:"🌑", SPECTRO:"✨", NONE:"◇"
  };
  return m[el] ?? "◇";
}

function setRaidVibration(raid: ActiveRaid, participant: RaidParticipant, next: number): void {
  const before = raid.bossVib;
  raid.bossVib = Math.max(0, next);
  recordVibrationDamage(participant.combatStats, before, raid.bossVib);
}

function raidStatsRow(p: RaidParticipant): string {
  const s = p.combatStats;
  return `${elementEmoji(p.element)} **${p.name}** — DMG ${s.damageDone.toLocaleString()} · Taken ${s.damageTaken.toLocaleString()} · Heal ${s.healed.toLocaleString()} · LS ${s.lifesteal.toLocaleString()} · Vib ${s.vibrationDamage.toLocaleString()} · Shatters ${s.shatters}`;
}

function raidStatsTotal(raid: ActiveRaid): CombatStats {
  return sumCombatStats(raid.participants.map(p => p.combatStats));
}

/**
 * Milestone 3d: party-wide team status line. Empty string outside dev guilds.
 * Lists every participant who has Solace unlocked, their currently-active unit,
 * and (for whoever is piloting Solace right now) her HP + Concerto Energy —
 * this visibility gap (missing Concerto Energy) was the exact bug that shipped
 * in /dungeon's Milestone 3a port, so it's called out explicitly here.
 */
function raidTeamStatusLine(raid: ActiveRaid): string {
  if (!raid.isDevGuild) return "";
  const withSolace = raid.participants.filter(p => p.hasSolace);
  if (withSolace.length === 0) return "";

  const lines = withSolace.map(p => {
    const label = p.allyKit?.label ?? "Ally";
    const kitLine = p.allyKit ? `  ·  ${p.allyKit.statusLineText(p.allyMechanicState)}` : "";
    if (p.activeUnit === "ally") {
      const debuffTag = p.playerDebuffs.length > 0
        ? `  ·  ${p.playerDebuffs.map(d => `${d.type} (${d.turnsLeft})`).join(", ")}`
        : "";
      return `🔄 **${p.name}** → *${label}* — ${p.allyHp}/${p.allyHpMax} HP  ·  Concerto Energy: **${p.concertoEnergy}/100**${kitLine}${debuffTag}`;
    }
    return `◇ **${p.name}** — *${label}* benched  ·  Concerto Energy: **${p.concertoEnergy}/100**${kitLine}`;
  });

  return `\n\n${lines.join("\n")}`;
}

// Resonators list must show whichever unit is CURRENTLY active for each
// participant, not always their own literal HP — otherwise the boss's AoE
// hitting an active ally's HP pool (and correctly falling back on KO) reads
// as if it hit the player instead, even though the mechanics are correct.
function raidActiveIdentity(p: RaidParticipant): { name: string; element: string; hp: number; hpMax: number } {
  if (positionValue(p.roster, p.activePosition) === "self") return { name: p.name, element: p.element, hp: p.hp, hpMax: p.hpMax };
  const b = p.allyBundles[p.activePosition];
  return { name: b ? `${p.name}'s ${b.kit.label}` : p.name, element: b?.kit.element ?? p.element, hp: b?.hp ?? 0, hpMax: b?.hpMax ?? 0 };
}

function raidEmbed(raid: ActiveRaid, boss: RaidBossConfig, lastAction: string): EmbedBuilder {
  const alive = raid.participants.filter(p => !p.isDefeated);
  const current = raid.participants[raid.currentIdx];

  const participantLines = raid.participants.map(p => {
    const s = p.isDefeated ? "~~" : "";
    const active = raidActiveIdentity(p);
    return `${elementEmoji(active.element)} ${s}**${active.name}**${s}  ${hpBar(active.hp, active.hpMax, 12)}`;
  });

  return new EmbedBuilder()
    .setColor(0xEC4899)
    .setTitle(`☄️  Calamity Raid — Turn ${raid.turn}`)
    .setDescription(raidTeamStatusLine(raid) || null)
    .addFields(
      {
        name:  `⚔️  ${boss.name}`,
        value: `*${boss.title}*\n` +
               `${hpBar(raid.bossHp, raid.bossHpMax)}  **${raid.bossHp.toLocaleString()}**/${raid.bossHpMax.toLocaleString()}\n` +
               `Vibration: ${hpBar(raid.bossVib, raid.bossVibMax, 10)}${raid.isShattered ? "  **⚡ SHATTERED**" : ""}`,
        inline: false,
      },
      {
        name:  `Resonators  [${alive.length}/${raid.participants.length} standing]`,
        value: participantLines.join("\n"),
        inline: false,
      },
      {
        name:  "📊 Party Combat Stats",
        value: formatCombatStats(raidStatsTotal(raid)),
        inline: false,
      },
      {
        name:  "Last Action",
        value: lastAction || "*The raid begins.*",
        inline: false,
      },
    )
    .setFooter({ text: `CARTETHYIA  ·  Raid  ·  ${current?.name ?? "?"}'s turn  ·  5 min/turn` });
}

function raidPositionHp(p: RaidParticipant, pos: PositionIndex): number {
  return positionValue(p.roster, pos) === "self" ? p.hp : (p.allyBundles[pos]?.hp ?? 0);
}

function buildRaidButtons(p: RaidParticipant, isDevGuild: boolean): (ActionRowBuilder<ButtonBuilder> | ActionRowBuilder<StringSelectMenuBuilder>)[] {
  const rows: (ActionRowBuilder<ButtonBuilder> | ActionRowBuilder<StringSelectMenuBuilder>)[] = [];

  if (isDevGuild && p.hasSolace && p.activeUnit === "ally" && p.activeAllyCharacterId === "kaelith") {
    const skillReady = p.skillCd === 0;
    rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId("raid_basic").setLabel("⚔️  Basic Attack").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("raid_skill")
        .setLabel(skillReady ? "🌑  Umbral Detonation" : `🌑  Detonation (${p.skillCd}🔄)`)
        .setStyle(ButtonStyle.Secondary).setDisabled(!skillReady),
      new ButtonBuilder().setCustomId("raid_ultimate").setLabel("🌑  Umbral Cataclysm")
        .setStyle(ButtonStyle.Success).setDisabled(p.concertoEnergy < 100),
      new ButtonBuilder().setCustomId("raid_retreat")
        .setLabel("↩  Retreat").setStyle(ButtonStyle.Danger),
    ));
  } else if (isDevGuild && p.hasSolace && p.activeUnit === "ally" && p.activeAllyCharacterId === "vesper") {
    rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId("raid_basic").setLabel("⚔️  Basic Attack").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("raid_skill").setLabel("⚡  Discharge").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("raid_ultimate").setLabel("⚡  Overload")
        .setStyle(ButtonStyle.Success).setDisabled(p.energy < 100),
      new ButtonBuilder().setCustomId("raid_retreat")
        .setLabel("↩  Retreat").setStyle(ButtonStyle.Danger),
    ));
  } else if (isDevGuild && p.hasSolace && p.activeUnit === "ally" && p.activeAllyCharacterId === "rilo") {
    rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId("raid_basic").setLabel("⚔️  Basic Attack").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("raid_skill").setLabel("🛡️  Guard Break").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("raid_ultimate").setLabel("🛡️  Avalanche Slam")
        .setStyle(ButtonStyle.Success).setDisabled(p.concertoEnergy < 100),
      new ButtonBuilder().setCustomId("raid_retreat")
        .setLabel("↩  Retreat").setStyle(ButtonStyle.Danger),
    ));
  } else if (isDevGuild && p.hasSolace && p.activeUnit === "ally" && p.activeAllyCharacterId === "rhoven") {
    rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId("raid_basic").setLabel("⚔️  Basic Attack").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("raid_skill").setLabel("🌪️  Windward Step").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("raid_ultimate").setLabel("🌪️  Eye of the Squall")
        .setStyle(ButtonStyle.Success).setDisabled(p.concertoEnergy < 100),
      new ButtonBuilder().setCustomId("raid_retreat")
        .setLabel("↩  Retreat").setStyle(ButtonStyle.Danger),
    ));
  } else if (isDevGuild && p.hasSolace && p.activeUnit === "ally" && p.activeAllyCharacterId === "bren") {
    rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId("raid_basic").setLabel("⚔️  Basic Attack").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("raid_skill").setLabel("🩸  Bloodprice Cleave").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("raid_ultimate").setLabel("🩸  Last Man Standing")
        .setStyle(ButtonStyle.Success).setDisabled(p.concertoEnergy < 100),
      new ButtonBuilder().setCustomId("raid_retreat")
        .setLabel("↩  Retreat").setStyle(ButtonStyle.Danger),
    ));
  } else if (isDevGuild && p.hasSolace && p.activeUnit === "ally" && p.activeAllyCharacterId === "feyra") {
    rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId("raid_basic").setLabel("⚔️  Basic Attack").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("raid_skill").setLabel("❄️  Frostbind").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("raid_ultimate").setLabel("❄️  Absolute Zero")
        .setStyle(ButtonStyle.Success).setDisabled(p.concertoEnergy < 100),
      new ButtonBuilder().setCustomId("raid_retreat")
        .setLabel("↩  Retreat").setStyle(ButtonStyle.Danger),
    ));
  } else if (isDevGuild && p.hasSolace && p.activeUnit === "ally") {
    const modeLabel = p.attunement.mode ? `(${p.attunement.mode})` : "(inactive)";
    rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId("raid_basic").setLabel("⚔️  Chime Strike").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("raid_skill").setLabel(`✦  Attunement ${modeLabel}`).setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("raid_ultimate").setLabel("⚡  Convergence")
        .setStyle(ButtonStyle.Success).setDisabled(p.concertoEnergy < 100),
      new ButtonBuilder().setCustomId("raid_retreat")
        .setLabel("↩  Retreat").setStyle(ButtonStyle.Danger),
    ));
  } else {
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId("raid_basic").setLabel("⚔️  Basic Attack").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("raid_skill")
        .setLabel(p.skillCd === 0 ? "✦  Skill" : `✦  Skill (${p.skillCd}🔄)`)
        .setStyle(ButtonStyle.Secondary).setDisabled(p.skillCd > 0),
      new ButtonBuilder().setCustomId("raid_ultimate")
        .setLabel("⚡  Ultimate").setStyle(ButtonStyle.Success).setDisabled(p.energy < 100),
    );
    const pRenderBonuses = (p.activeUnit === "ally" && p.allyBonuses) ? p.allyBonuses : p.bonuses;
    if (pRenderBonuses.echoSkill) {
      const echoReady = p.echoSkillCd === 0;
      row.addComponents(
        new ButtonBuilder().setCustomId("raid_echoskill")
          .setLabel(echoReady ? `🌀  ${pRenderBonuses.echoSkill.name}` : `🌀  ${pRenderBonuses.echoSkill.name} (${p.echoSkillCd}🔄)`)
          .setStyle(ButtonStyle.Secondary).setDisabled(!echoReady),
      );
    }
    row.addComponents(
      new ButtonBuilder().setCustomId("raid_retreat")
        .setLabel("↩  Retreat").setStyle(ButtonStyle.Danger),
    );
    rows.push(row);
  }

  if (isDevGuild && p.hasSolace) {
    const targets = swappableTargets(p.roster, p.activePosition).filter(pos => raidPositionHp(p, pos) > 0);
    if (targets.length === 1) {
      const pos = targets[0];
      const label = positionLabel(p.roster, pos, p.name, id => CHARACTER_KITS[id]?.label ?? null);
      rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(`raid_swap_${pos}`).setLabel(`🔄  Swap to ${label}`).setStyle(ButtonStyle.Secondary),
      ));
    } else if (targets.length > 1) {
      const select = new StringSelectMenuBuilder().setCustomId("raid_swap_select").setPlaceholder("🔄  Swap to…")
        .addOptions(targets.map(pos => ({
          label: positionLabel(p.roster, pos, p.name, id => CHARACTER_KITS[id]?.label ?? null),
          value: `${pos}`,
        })));
      rows.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select));
    }
  }

  return rows;
}

function nextParticipant(raid: ActiveRaid): RaidParticipant | null {
  const alive = raid.participants.filter(p => !p.isDefeated);
  if (alive.length === 0) return null;
  let idx      = (raid.currentIdx + 1) % raid.participants.length;
  let attempts = 0;
  while (raid.participants[idx].isDefeated && attempts < raid.participants.length) {
    idx = (idx + 1) % raid.participants.length;
    attempts++;
  }
  raid.currentIdx = idx;
  return raid.participants[idx];
}

function finishPlayerActionState(
  raid: ActiveRaid,
  current: RaidParticipant,
  forcedCritActive: boolean,
  isSwapAction: boolean,
): void {
  if (current.skillCd > 0) current.skillCd--;
  if (current.echoSkillCd > 0) current.echoSkillCd--;
  if (raid.isDevGuild && current.attunementDoubleTurnsLeft > 0) current.attunementDoubleTurnsLeft--;
  if (raid.isDevGuild && current.forteEmpoweredTurnsLeft > 0) current.forteEmpoweredTurnsLeft--;
  if (forcedCritActive && !isSwapAction) current.nextCritArmed = false;
}

// Milestone 3d Task 3: folds together Attunement/Wellspring/Forte contributions
// from EVERY participant currently `activeUnit === "ally"` — unlike boss.ts's
// solo case (exactly one owner, or none), a raid can have 0, 1, or several
// participants with their own Solace active simultaneously (each on their own
// turn). Multiplicative mults are folded via product (stacking naturally),
// additive bonuses via sum. Applies party-wide: the caller uses this result for
// whichever participant is acting/being hit, regardless of whose ally is active.
function partyWideTeamBonuses(raid: ActiveRaid): {
  atkMult: number; critBonus: number; defMult: number;
} {
  let atkMult   = 1;
  let critBonus = 0;
  let defMult   = 1;
  for (const ally of raid.participants) {
    // Only Solace's kit contributes party-wide Attunement/Wellspring/Forte-ATK
    // standing bonuses — Kaelith's Forte payoff ("keeps stacks") isn't a stat
    // buff, so his active-ally participants simply contribute nothing here.
    if (ally.activeUnit !== "ally" || ally.isDefeated || ally.activeAllyCharacterId !== "solace") continue;
    const attuneAtkBonus = solaceAttunementAtkCritBonus(ally.solaceSkillLevel);
    const attuneDefBonus = solaceAttunementDefBonus(ally.solaceSkillLevel);
    const doubled = ally.attunementDoubleTurnsLeft > 0;
    const forteActive = ally.forteEmpoweredTurnsLeft > 0;

    const allyHasWellspring = ally.allySolaceStats?.hasWellspring ?? false;
    const allyWellspringRefinement = ally.allySolaceStats?.wellspringRefinement ?? 1;

    atkMult *= getAttunementAtkMult(ally.attunement, attuneAtkBonus, doubled, ally.solaceConstellation >= 6);
    critBonus += getAttunementCritRateBonus(ally.attunement, attuneAtkBonus, doubled, ally.solaceConstellation >= 6);
    if (allyHasWellspring) critBonus += getWellspringCritRateBonus(ally.attunement, allyWellspringRefinement);
    critBonus += getSolaceForteCritRateBonus(ally.solaceForteLevel, forteActive);
    if (allyHasWellspring) atkMult *= 1 + getWellspringAtkBonus(ally.attunement, allyWellspringRefinement);
    atkMult *= 1 + getSolaceForteAtkBonus(ally.solaceForteLevel, forteActive);
    defMult *= getAttunementDefMult(ally.attunement, attuneDefBonus, doubled, ally.solaceConstellation >= 6);
    if (allyHasWellspring) defMult *= 1 + getWellspringDefBonus(ally.attunement, allyWellspringRefinement);
    defMult *= 1 + getSolaceForteDefBonus(ally.solaceForteLevel, forteActive);
  }
  return { atkMult, critBonus, defMult };
}

// ── Command definition ────────────────────────────────────────────────────────
export const data = new SlashCommandBuilder()
  .setName("raid")
  .setDescription("Calamity Raid — co-op boss fight (2–6 players).")
  .addSubcommand(sub =>
    sub.setName("start")
      .setDescription("[Admin] Spawn a raid boss in this channel.")
      .addStringOption(o =>
        o.setName("boss")
          .setDescription("Which boss to summon")
          .setRequired(true)
          .addChoices(
            // ── World Bosses ──────────────────────────────────────────────────
            { name: "WL0 · Resonant Wraith  (HAVOC)",          value: encodeBossChoice("wl", 0) },
            { name: "WL1 · Tidecaller Sovereign  (GLACIO)",    value: encodeBossChoice("wl", 1) },
            { name: "WL2 · Fractured Arbiter  (SPECTRO)",      value: encodeBossChoice("wl", 2) },
            { name: "WL3 · Nullfire Construct  (ELECTRO)",     value: encodeBossChoice("wl", 3) },
            { name: "WL4 · Sable Harbinger  (HAVOC)",          value: encodeBossChoice("wl", 4) },
            { name: "WL5 · Auric Colossus  (SPECTRO)",         value: encodeBossChoice("wl", 5) },
            { name: "WL6 · Embercrown Tyrant  (FUSION)",       value: encodeBossChoice("wl", 6) },
            { name: "WL7 · Galeborne Phantom  (AERO)",         value: encodeBossChoice("wl", 7) },
            { name: "WL8 · The Resonant Absolute  (SPECTRO)",  value: encodeBossChoice("wl", 8) },
            // ── Field Bosses ──────────────────────────────────────────────────
            { name: "Field · Ignis Behemoth  (FUSION)",        value: encodeBossChoice("field", "ignis_behemoth")       },
            { name: "Field · Permafrost Sovereign  (GLACIO)",  value: encodeBossChoice("field", "permafrost_sovereign") },
            { name: "Field · Voltaic Aberrant  (ELECTRO)",     value: encodeBossChoice("field", "voltaic_aberrant")     },
            { name: "Field · Tempest Ancient  (AERO)",         value: encodeBossChoice("field", "tempest_ancient")      },
            { name: "Field · Null Ravager  (HAVOC)",           value: encodeBossChoice("field", "null_ravager")         },
            { name: "Field · Luminal Specter  (SPECTRO)",      value: encodeBossChoice("field", "luminal_specter")      },
            // ── Named Echo Set Field Bosses (WL2+) ───────────────────────────────
            { name: "Field · Cinderbound Colossus  (FUSION)",  value: encodeBossChoice("field", "cinderbound_colossus") },
            { name: "Field · Cryoveil Warden  (GLACIO)",       value: encodeBossChoice("field", "cryoveil_warden")      },
            { name: "Field · Thundercrown Herald  (ELECTRO)",  value: encodeBossChoice("field", "thundercrown_herald")  },
            { name: "Field · Galebound Sovereign  (AERO)",     value: encodeBossChoice("field", "galebound_sovereign")  },
            { name: "Field · Voidmaw Devourer  (HAVOC)",       value: encodeBossChoice("field", "voidmaw_devourer")     },
            { name: "Field · Lumenwrought Seraph  (SPECTRO)",  value: encodeBossChoice("field", "lumenwrought_seraph")  },
          )
      )
  )
  .addSubcommand(sub =>
    sub.setName("join").setDescription("Join the active raid in this channel.")
  )
  .addSubcommand(sub =>
    sub.setName("begin").setDescription("[Admin] Start the raid with current participants.")
  )
  .addSubcommand(sub =>
    sub.setName("end").setDescription("[Admin] Cancel and end the active raid in this channel.")
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const sub = interaction.options.getSubcommand();
  if (sub === "start")  await startRaid(interaction);
  else if (sub === "join")  await joinRaid(interaction);
  else if (sub === "begin") await beginRaid(interaction);
  else if (sub === "end")   await endRaid(interaction);
}

// ── /raid start ───────────────────────────────────────────────────────────────
async function startRaid(interaction: ChatInputCommandInteraction) {
  if (!canManageRaids(interaction)) {
    await interaction.reply({ content: "You need **Manage Server** to start raids.", flags: 64 }); return;
  }
  await interaction.deferReply();

  const existing = activeRaids.get(interaction.channelId);
  if (existing) {
    const where = existing.threadId ? `: <#${existing.threadId}>` : " and is still recruiting";
    await interaction.editReply({ content: `A raid is already active in this channel${where}.\nIf it's stuck, anyone with **Manage Server** can clear it with \`/raid end\`.` }); return;
  }
  // Resolve the channel BEFORE marking it busy: interaction.channel can be null when uncached,
  // and crashing after the mark left the channel blocked until a bot restart.
  const raidChannel = (interaction.channel ?? await interaction.client.channels.fetch(interaction.channelId).catch(() => null)) as TextChannel | null;
  if (!raidChannel) { await interaction.editReply({ content: "I can't see this channel. Check my permissions, or try another channel." }); return; }


  // `boss` is a slash-only .addChoices(...) dropdown of exact-string values
  // (e.g. "wl:0", "field:ignis_behemoth") — the prefix-command adapter's
  // getString() doesn't enforce "required" the way real slash options do, so
  // typing `c!raid start` with no/garbage boss arg used to crash here
  // (choice came back null, then null.split(":") in getRaidBoss). Guard it
  // and point people at the slash command instead, since prefix has no way
  // to offer a real dropdown.
  const choice = interaction.options.getString("boss", true);
  if (!choice) {
    await interaction.editReply({ content: "◈ Pick a boss from the dropdown — use `/raid start` (slash command) so Discord shows you the boss list." });
    return;
  }
  const boss = getRaidBoss(choice);
  if (!boss) { await interaction.editReply({ content: "Boss not found." }); return; }

  const raid: ActiveRaid = {
    bossChoice:   choice,
    bossHp:       boss.baseHp,    // placeholder until launchRaid scales it
    bossHpMax:    boss.baseHp,
    bossAtk:      boss.baseAtk,
    bossDef:      boss.baseDef,
    bossVib:      boss.vibBar,
    bossVibMax:   boss.vibBar,
    isShattered:  false,
    shatterLeft:  0,
    bossDefShredTurnsLeft: 0,
    bossDefShredPct:       0,
    bossWeakenTurnsLeft: 0,
    bossWeakenPct:       0,
    feyraBossWeakenTurnsLeft: 0,
    feyraBossWeakenPct:       0,
    bossMechanicState: null, bossSkillCdTurns: 0,
    bossShieldHp: 0, bossShieldTurnsLeft: 0,
    bossAtkBuffPct: 0, bossAtkBuffTurnsLeft: 0,
    phase:        "RECRUITING",
    participants: [],
    currentIdx:   0,
    turn:         1,
    channelId:    interaction.channelId,
    guildId:      interaction.guildId!,
    organizerId:  interaction.user.id,
    // NOTE: `isDevGuild` is a legacy name — team-mechanic code paths are
    // always enabled now; real per-player gating happens via each
    // participant's own `hasSolace` (set at join time from their actual
    // /team pick, see joinRaid below). Was hard-gated to the dev guild only
    // during development; that gate is exactly the bug that blocked Solace
    // everywhere after launch.
    isDevGuild:   true,
  };
  activeRaids.set(interaction.channelId, raid);

  const joinRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("raid_join_btn").setLabel("⚔️  Join Raid").setStyle(ButtonStyle.Success),
  );

  let recruitMsg;
  try {
    await interaction.editReply({ embeds: [buildRecruitEmbed(raid, boss)], components: [joinRow] });
    recruitMsg = await interaction.fetchReply();
  } catch (err) {
    activeRaids.delete(interaction.channelId);
    throw err;
  }
  raid.recruitMsg  = recruitMsg;

  const joinCollector = raidChannel.createMessageComponentCollector({
    componentType: ComponentType.Button,
    filter: b => b.customId === "raid_join_btn" && b.message.id === recruitMsg.id,
    time: JOIN_WINDOW_MS,
  });
  raid.joinCollector = joinCollector;

  joinCollector.on("collect", async (btn: ButtonInteraction) => {
    const r = activeRaids.get(interaction.channelId);
    if (!r || r.phase !== "RECRUITING") { await btn.reply({ content: "Raid already started.", flags: 64 }); return; }
    if (r.participants.some(p => p.userId === btn.user.id) || joiningUsers.get(btn.user.id) === interaction.channelId) {
      await btn.reply({ content: "You already joined.", flags: 64 }); return;
    }
    if (r.participants.length >= MAX_PLAYERS) { await btn.reply({ content: "Raid is full.", flags: 64 }); return; }

    joiningUsers.set(btn.user.id, interaction.channelId);
    await btn.deferUpdate();
    let added = false;
    try {
      added = await addParticipant(r, btn.user.id, btn.guild!.members.cache.get(btn.user.id)?.displayName ?? btn.user.displayName);
    } catch (err) {
      console.error("[Raid] addParticipant failed:", err);
    } finally {
      joiningUsers.delete(btn.user.id);
    }

    if (!added) {
      await btn.followUp({ content: "◈ Failed to join — you may not be started (`/start`) or there was a connection issue. Try again.", flags: 64 });
      return;
    }
    await (recruitMsg as any).edit({ embeds: [buildRecruitEmbed(r, boss)], components: [joinRow] });
  });

  setTimeout(async () => {
    const r = activeRaids.get(interaction.channelId);
    if (r !== raid || r.phase !== "RECRUITING") return;
    if (r.participants.length < MIN_PLAYERS) {
      activeRaids.delete(interaction.channelId);
      await (recruitMsg as any).edit({
        embeds: [new EmbedBuilder().setColor(0x4A4A5A)
          .setDescription(`Not enough players joined (need ${MIN_PLAYERS}). Raid cancelled.`)
          .setFooter({ text: "CARTETHYIA  ·  Raid" })],
        components: [],
      }).catch(() => {});
      return;
    }
    joinCollector.stop();
    await launchRaid(raidChannel, interaction.channelId, boss, recruitMsg as any).catch(err => console.error("[Raid] launch failed:", err));
  }, JOIN_WINDOW_MS);
}

function buildRecruitEmbed(raid: ActiveRaid, boss: RaidBossConfig): EmbedBuilder {
  return new EmbedBuilder()
    .setColor(0xEC4899)
    .setTitle(`☄️  Calamity Raid — ${boss.name}`)
    .setDescription(
      `*${boss.title}*\n\n` +
      `${elementEmoji(boss.element)} **${boss.element}**  ·  Weakness: ${elementEmoji(boss.weakness)} **${boss.weakness}**\n\n` +
      `**Players:** ${raid.participants.length}/${MAX_PLAYERS}\n` +
      (raid.participants.length
        ? raid.participants.map(p => `${elementEmoji(p.element)} **${p.name}**`).join("  ") + "\n\n"
        : "\n") +
      `Boss power **scales to your party's gear** — bring your best!\n` +
      `Minimum **${MIN_PLAYERS} players** to begin. Admin uses \`/raid begin\` when ready.\n` +
      `Auto-starts in 5 minutes.`
    )
    .setFooter({ text: "CARTETHYIA  ·  Calamity Raid  ·  Recruiting…" });
}

/** Returns true if the participant was added, false if the user wasn't found or not onboarded. */
async function addParticipant(raid: ActiveRaid, userId: string, displayName: string): Promise<boolean> {
  const db = await prisma.user.findUnique({
    where:  { id: userId },
    select: { baseHp: true, baseAtk: true, baseDef: true, baseSpeed: true, critRate: true, critDmg: true, element: true, isOnboarded: true, worldLevel: true, teamPosition1: true, teamPosition2: true, teamPosition3: true },
  });
  if (!db?.isOnboarded) return false;

  const bonuses = await resolvePlayerBonuses(userId);
  const stats   = applyBonuses(db, bonuses);

  // Full any-to-any 3-position swapping: build this participant's resolved
  // roster + a bundle per owned, non-"self" filled position. activePosition
  // always starts at Position 1 (matches roster order set via /team — /team
  // only lets you pick owned characters, so if Position 1 names a character,
  // its bundle is guaranteed to exist).
  // CRITICAL: real read-only ownership lookup, NOT getOrCreateCharacterProgress
  // — that helper CREATES a row if missing, which would silently re-grant
  // ownership to anyone whose roster names a character they don't own,
  // bypassing the gacha entirely.
  const roster: ResolvedRoster = resolveRoster(db);
  const allyBundles: Partial<Record<PositionIndex, RaidAllyBundle>> = {};
  for (const pos of ([1, 2, 3] as PositionIndex[])) {
    const value = positionValue(roster, pos);
    if (value === null || value === "self") continue;
    const kit = CHARACTER_KITS[value];
    if (!kit) continue;
    const progress = await prisma.characterProgress.findUnique({
      where: { userId_characterId: { userId, characterId: value } },
    });
    if (!progress) continue; // not actually owned — treat this position as unfilled
    const solaceStats = await kit.resolveStats(userId);
    // Ally's own equipped grid's full bonus set — elemDmgBonus/lifesteal/
    // elementPassive/echoSkill/named-set mechanics, NOT the player's. Cheap:
    // resolvePlayerBonuses caches per (userId, characterId) for 30s and
    // kit.resolveStats() already calls it internally for the stat numbers.
    const allyBonuses = await resolvePlayerBonuses(userId, value);
    // Use the ally's own gear/level-resolved HP, not the fixed level-90 base.
    const hpMax = solaceStats.hp;
    allyBundles[pos] = {
      characterId: value, kit, hp: hpMax, hpMax, mechanicState: kit.createInitialMechanicState(),
      basicLevel: progress.basicLevel ?? 1, skillLevel: progress.skillLevel ?? 1, ultimateLevel: progress.ultimateLevel ?? 1,
      introLevel: progress.introLevel ?? 1, forteLevel: progress.forteLevel ?? 1, constellation: progress.constellation ?? 0,
      solaceStats, bonuses: allyBonuses,
    };
  }
  const hasSolaceGate = Object.keys(allyBundles).length > 0;
  const activePosition: PositionIndex = 1;
  const initialBundle = positionValue(roster, activePosition) === "self" ? null : (allyBundles[activePosition] ?? null);
  const activeAllyCharacterId = initialBundle?.characterId ?? null;
  const allyKit: PlayableCharacterKit | null = initialBundle?.kit ?? null;
  const allySolaceStats = initialBundle?.solaceStats as (ResolvedStats & { hasWellspring?: boolean; wellspringRefinement?: number }) | null;
  const allyBonuses = initialBundle?.bonuses ?? null;

  raid.participants.push({
    userId, name: displayName, element: db.element, worldLevel: db.worldLevel,
    hp: stats.hp, hpMax: stats.hp, energy: 0, skillCd: 0,
    atk: stats.atk, def: stats.def, spd: stats.spd,
    critRate: stats.critRate, critDmg: stats.critDmg,
    elemDmg: stats.elemDmgBonus, lifesteal: stats.lifesteal, bonuses,
    firstAction: true, secondWindUsed: false,
    dmgDealt: 0, combatStats: emptyCombatStats(), isDefeated: false,
    namedState: initNamedSetState(),
    glacioShieldTurnsLeft: 0, glacioShieldElemBonus: 0,
    riloDefBuffTurnsLeft: 0, riloDefBuffPct: 0,
    brenLingerTurnsLeft: 0, brenLingerBonus: 0,
    stormBuffTurnsLeft: 0, stormBuffCritBonus: 0,
    havocFrenzyAtkMult: 1.0, havocFrenzyLifesteal: 0, havocFrenzyDefIgnore: 0,
    echoSkillCd: 0, nextCritArmed: false,
    hasSolace: hasSolaceGate,
    allySolaceStats, allyBonuses,
    solaceBasicLevel:    initialBundle?.basicLevel    ?? 1,
    solaceSkillLevel:    initialBundle?.skillLevel    ?? 1,
    solaceUltimateLevel: initialBundle?.ultimateLevel ?? 1,
    solaceIntroLevel:    initialBundle?.introLevel    ?? 1,
    solaceForteLevel:    initialBundle?.forteLevel    ?? 1,
    solaceConstellation: initialBundle?.constellation ?? 0,
    activeUnit: initialBundle ? "ally" : "player",
    allyHp: initialBundle?.hp ?? 0, allyHpMax: initialBundle?.hpMax ?? 0,
    roster, activePosition, allyBundles,
    concertoEnergy: 0,
    playerDebuffs: [],
    attunement: { mode: null },
    attunementDoubleTurnsLeft: 0,
    solaceForte: resetForte(),
    forteEmpoweredTurnsLeft: 0,
    activeAllyCharacterId, allyKit, allyMechanicState: initialBundle?.mechanicState ?? null,
  });
  return true;
}

// ── /raid join ────────────────────────────────────────────────────────────────
async function joinRaid(interaction: ChatInputCommandInteraction) {
  const raid = activeRaids.get(interaction.channelId);
  if (!raid || raid.phase !== "RECRUITING") {
    await interaction.reply({ content: "No raid is recruiting in this channel.", flags: 64 }); return;
  }
  if (raid.participants.some(p => p.userId === interaction.user.id) || joiningUsers.get(interaction.user.id) === interaction.channelId) {
    await interaction.reply({ content: "You already joined this raid.", flags: 64 }); return;
  }
  if (raid.participants.length >= MAX_PLAYERS) {
    await interaction.reply({ content: "Raid is full.", flags: 64 }); return;
  }

  const displayName = interaction.guild?.members.cache.get(interaction.user.id)?.displayName ?? interaction.user.displayName;
  joiningUsers.set(interaction.user.id, interaction.channelId);
  await interaction.deferReply({ flags: 64 });
  let added = false;
  try {
    added = await addParticipant(raid, interaction.user.id, displayName);
  } catch (err) {
    console.error("[Raid] addParticipant failed:", err);
  } finally {
    joiningUsers.delete(interaction.user.id);
  }

  if (!added) {
    await interaction.editReply({ content: "◈ You need to use `/start` before joining a raid." });
    return;
  }

  const boss = getRaidBoss(raid.bossChoice)!;
  await raid.recruitMsg?.edit({ embeds: [buildRecruitEmbed(raid, boss)], components: [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId("raid_join_btn").setLabel("⚔️  Join Raid").setStyle(ButtonStyle.Success),
    ),
  ]}).catch(() => {});

  await interaction.editReply({
    embeds: [new EmbedBuilder().setColor(0x4CAF50)
      .setDescription(`${elementEmoji(raid.participants[raid.participants.length - 1]!.element)} **${displayName}** joined the raid. [${raid.participants.length}/${MAX_PLAYERS}]`)
      .setFooter({ text: "CARTETHYIA  ·  Raid" })],
  });
}

// ── /raid end ─────────────────────────────────────────────────────────────────
async function endRaid(interaction: ChatInputCommandInteraction) {
  if (!canManageRaids(interaction)) {
    await interaction.reply({ content: "You need **Manage Server** to end raids.", flags: 64 }); return;
  }
  const raid = activeRaids.get(interaction.channelId);
  if (!raid) {
    await interaction.reply({ content: "No active raid in this channel.", flags: 64 }); return;
  }
  activeRaids.delete(interaction.channelId);
  for (const p of raid.participants) await clearFight(p.userId).catch(() => {});
  await interaction.reply({
    embeds: [new EmbedBuilder().setColor(0x4A4A5A)
      .setDescription("☄️  The raid has been cancelled by the server admin.")
      .setFooter({ text: "CARTETHYIA  ·  Calamity Raid" })],
  });
}

// ── /raid begin ───────────────────────────────────────────────────────────────
// ── Alpha Raid entrypoint ────────────────────────────────────────────────────
// Reuses launchRaid() directly rather than a second fight loop. The caller
// (interactionCreate.ts's alpharaid_begin_ handler) already has the DB
// participant list — this seeds a fresh in-memory ActiveRaid from it the
// same way addParticipant() already builds one from a live interaction.
export interface AlphaRaidOptions {
  characterId: string;         // CHARACTER_KITS id — which kit the boss's real Skill/Ultimate calls use
  statMultiplier: number;      // applied to every axis of computeRaidBossStats()'s output
  evasionChance: number;       // 0-1, boss dodges a player hit entirely
  bossArtPathOverride: string | null;
  bonusReward: { fractureKeys: number; radiantKeys: number; fractonite: number };
  onComplete: (won: boolean) => Promise<void>; // fired once, after the fight resolves
}

export async function startAlphaRaidFight(
  channel:      TextChannel,
  channelId:    string,
  guildId:      string,
  organizerId:  string,
  boss:         RaidBossConfig,
  participants: { userId: string; displayName: string }[],
  alphaOptions: AlphaRaidOptions,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (activeRaids.has(channelId)) {
    return { ok: false, reason: "A raid is already active in this channel — try again once it finishes." };
  }

  const raid: ActiveRaid = {
    bossChoice:  `alpha:${boss.id}`,
    bossHp: 1, bossHpMax: 1, bossAtk: 0, bossDef: 0, bossVib: 1, bossVibMax: 1, // placeholders — launchRaid rescales immediately
    isShattered: false, shatterLeft: 0,
    bossDefShredTurnsLeft: 0, bossDefShredPct: 0,
    bossWeakenTurnsLeft: 0, bossWeakenPct: 0,
    feyraBossWeakenTurnsLeft: 0, feyraBossWeakenPct: 0,
    bossMechanicState: null, bossSkillCdTurns: 0,
    bossShieldHp: 0, bossShieldTurnsLeft: 0,
    bossAtkBuffPct: 0, bossAtkBuffTurnsLeft: 0,
    phase: "RECRUITING", participants: [], currentIdx: 0, turn: 1,
    channelId, guildId, organizerId, isDevGuild: true,
  };
  activeRaids.set(channelId, raid);

  for (const p of participants) await addParticipant(raid, p.userId, p.displayName);

  if (raid.participants.length < MIN_PLAYERS) {
    activeRaids.delete(channelId);
    return { ok: false, reason: `Need at least ${MIN_PLAYERS} players who have run /start — some joiners may not have onboarded.` };
  }

  await launchRaid(channel, channelId, boss, null, alphaOptions);
  return { ok: true };
}

async function beginRaid(interaction: ChatInputCommandInteraction) {
  if (!canManageRaids(interaction)) {
    await interaction.reply({ content: "You need **Manage Server** to begin raids.", flags: 64 }); return;
  }
  const raid = activeRaids.get(interaction.channelId);
  if (!raid || raid.phase !== "RECRUITING") {
    await interaction.reply({ content: "No raid is recruiting in this channel.", flags: 64 }); return;
  }
  if (raid.participants.length < MIN_PLAYERS) {
    await interaction.reply({ content: `Need at least ${MIN_PLAYERS} players to begin.`, flags: 64 }); return;
  }

  await interaction.reply({ content: "⚔️ Raid is beginning!", flags: 64 });
  const boss = getRaidBoss(raid.bossChoice)!;
  await launchRaid((interaction.channel ?? await interaction.client.channels.fetch(interaction.channelId)) as TextChannel, interaction.channelId, boss, null);
}

// ── Core fight loop ───────────────────────────────────────────────────────────
// A crash while setting up must never leave the channel marked busy.
async function launchRaid(...args: Parameters<typeof runRaid>): Promise<void> {
  const raid = activeRaids.get(args[1]);
  try {
    await runRaid(...args);
  } catch (err) {
    if (raid) {
      if (activeRaids.get(args[1]) === raid) activeRaids.delete(args[1]);
      for (const p of raid.participants) await clearFight(p.userId).catch(() => {});
    }
    throw err;
  }
}

async function runRaid(
  channel:      TextChannel,
  channelId:    string,
  boss:         RaidBossConfig,
  recruitMsg:   any,
  alphaOptions?: AlphaRaidOptions,
) {
  const raid = activeRaids.get(channelId);
  if (!raid) return;

  raid.joinCollector?.stop();
  raid.phase      = "FIGHTING";
  raid.participants.sort((a, b) => b.spd - a.spd); // higher SPD acts earlier each round
  raid.currentIdx = 0;
  if (alphaOptions) {
    raid.alphaRound = beginAlphaRound(raid.participants, raid.currentIdx);
    raid.currentIdx = raid.alphaRound.currentIndex;
  }

  // ── Scale boss stats to this party ──────────────────────────────────────────
  const scaled     = computeRaidBossStats(boss, raid.participants);
  const statMult   = alphaOptions?.statMultiplier ?? 1;
  raid.bossHp      = Math.floor(scaled.hp * statMult);
  raid.bossHpMax   = raid.bossHp;
  raid.bossAtk     = Math.floor(scaled.atk * statMult);
  raid.bossDef     = Math.floor(scaled.def * statMult);
  raid.bossVib     = Math.floor(scaled.vibBar * statMult);
  raid.bossVibMax  = raid.bossVib;

  // Alpha Raid Phase 3: seed the boss's own mechanic-state from its real kit,
  // exactly like a player's allyMechanicState is seeded at join time.
  if (alphaOptions) {
    const bossKit = CHARACTER_KITS[alphaOptions.characterId];
    raid.bossMechanicState = bossKit?.createInitialMechanicState() ?? null;
  }

  // ── Show scaling summary in the recruit embed ────────────────────────────────
  const n          = raid.participants.length;
  const avgAtk     = Math.round(raid.participants.reduce((s, p) => s + p.atk, 0) / n);
  const avgHp      = Math.round(raid.participants.reduce((s, p) => s + p.hpMax, 0) / n);

  // Create thread
  let thread;
  try {
    thread = await channel.threads.create({
      name: alphaOptions ? `⚡ Alpha Raid — ${boss.name}` : `☄️ Calamity Raid — ${boss.name}`,
      autoArchiveDuration: 1440,
      type: ChannelType.PublicThread,
    });
  } catch {
    activeRaids.delete(channelId);
    await channel.send({ content: "☄️ I need **Create Public Threads** + **Send Messages in Threads** permissions to run raids here." }).catch(() => {});
    return;
  }

  raid.threadId = thread.id;
  for (const p of raid.participants) await thread.members.add(p.userId).catch(() => {});
  for (const p of raid.participants) await registerFight(p.userId, thread.id, channel.guildId, "Calamity Raid").catch(() => {});
  if (recruitMsg) await recruitMsg.edit({ components: [] }).catch(() => {});

  await channel.send({
    embeds: [new EmbedBuilder().setColor(0xEC4899)
      .setTitle(`☄️  Calamity Raid — ${boss.name}`)
      .setDescription(
        `*${boss.title}*\n\n` +
        `**${n} Resonators** answered the call.\n` +
        `**Avg ATK:** ${avgAtk.toLocaleString()}  ·  **Avg HP:** ${avgHp.toLocaleString()}\n\n` +
        `Calamity has calibrated — **Boss HP: ${scaled.hp.toLocaleString()}** · **Boss ATK: ${scaled.atk.toLocaleString()}**\n\n` +
        `The fight thread: <#${thread.id}>`
      )
      .setFooter({ text: "CARTETHYIA  ·  Calamity Raid" })],
  });

  // Raid intro card
  const bossArtPath = alphaOptions?.bossArtPathOverride ?? path.join(process.cwd(), "Bosses", boss.artFile);
  const introCard   = await generateRaidCard(
    boss.name, boss.element,
    fs.existsSync(bossArtPath) ? bossArtPath : null,
    raid.participants.map(p => ({ name: p.name, element: p.element })),
  );
  await thread.send({
    content: raid.participants.map(p => `<@${p.userId}>`).join(" "),
    files:   [new AttachmentBuilder(introCard, { name: "raid-intro.webp" })],
  });

  let battleMsg = await thread.send({
    embeds:     [raidEmbed(raid, boss, "*The Calamity manifests. First Resonator, strike!*")],
    components: buildRaidButtons(raid.participants[0]!, raid.isDevGuild),
  });

  // Ends the raid with no win or loss: thread deleted, everyone away, or an internal error.
  const abandonRaid = async (note: string) => {
    if (activeRaids.get(channelId) !== raid) return;
    activeRaids.delete(channelId);
    for (const p of raid.participants) await clearFight(p.userId).catch(() => {});
    await battleMsg.edit({ components: [] }).catch(() => {});
    await thread.send({ embeds: [new EmbedBuilder().setColor(0x4A4A5A).setDescription(note).setFooter({ text: "CARTETHYIA  ·  Calamity Raid" })] }).catch(() => {});
    await thread.setArchived(true).catch(() => {});
    if (alphaOptions) await alphaOptions.onComplete(false).catch((err: any) => console.error("[AlphaRaid] onComplete error:", err));
  };

  const finishRaid = async (won: boolean) => {
    raid.joinCollector?.stop();
    if (activeRaids.get(channelId) === raid) activeRaids.delete(channelId);
    for (const p of raid.participants) await clearFight(p.userId).catch(() => {});

    const contribLines = [...raid.participants]
      .sort((a, b) => b.combatStats.damageDone - a.combatStats.damageDone)
      .map((p, i) => `${i + 1}. ${raidStatsRow(p)}`);
    const totalStats = raidStatsTotal(raid);

    if (won) {
      const loot     = boss.defeatLoot;
      const perPlayer = {
        credits:       Math.floor(loot.credits       / n * 1.5),
        tuningModules: Math.floor(loot.tuningModules  / n * 1.5),
        sealingTubes:  Math.floor(loot.sealingTubes   / n * 1.5),
        forgingOres:   Math.floor(loot.forgingOres     / n * 1.5),
        paradoxCores:  Math.floor(loot.paradoxCores    / n * 1.5),
        resonanceExp:  Math.floor(loot.resonanceExp    / n * 1.5),
      };

      await Promise.all(raid.participants.map(p => awardUser(p.userId, perPlayer, "raid")));
      if (alphaOptions) {
        await Promise.all(raid.participants.map(p => awardUser(p.userId, alphaOptions.bonusReward, "raid")));
      }
      await Promise.all(
        raid.participants.filter(p => !p.isDefeated).map(p =>
          prisma.user.update({ where: { id: p.userId }, data: { raidWins: { increment: 1 } } }).catch(() => {})
        )
      );
      await Promise.all(
        raid.participants.filter(p => !p.isDefeated).map(p =>
          incrementWeaponBond(p.userId).catch(() => null)
        )
      );

      // Each participant gets a guaranteed 4-cost echo drop matching the boss,
      // mirroring solo /field-boss's guaranteed drop (also covers WL bosses,
      // which have their own BOSS_ECHO_DEFINITIONS entries by name).
      // WL8's boss is "The Resonant Absolute" in bosses.ts but its echo def
      // (and every art/display lookup keyed off it — character.ts, canvas.ts,
      // echoCard.ts, gridCard.ts, echoSkills.ts) uses the bare "Resonant
      // Absolute" — strip a leading "The " here rather than touching those
      // other lookups, since this is the only WL boss with the mismatch.
      const raidEchoDef = BOSS_ECHO_DEFINITIONS.find(e => e.name === boss.name.replace(/^The /, ""));
      const isFieldBossRaid = raid.bossChoice.startsWith("field:");
      let raidEchoLine = "";
      if (raidEchoDef) {
        await Promise.all(raid.participants.map(async p => {
          // Field-boss echoes use a flat table that needs WL scaling (same as solo
          // /field-boss); WL-boss echoes already have their own escalating table baked in.
          const weights = isFieldBossRaid
            ? scaledFieldBossRarityWeights(raidEchoDef.rarityWeights as [number, number, number], p.worldLevel)
            : raidEchoDef.rarityWeights as [number, number, number];
          const rarity   = rollRarity(weights);
          const mainSt   = rollMainStat(4, boss.element as any);
          const subCount = substatCount(rarity);
          const substats = rollSubstats(subCount, mainSt);
          const echoData: any = {
            userId: p.userId, name: raidEchoDef.name,
            rarity, element: boss.element, cost: 4,
            ...(raidEchoDef.setId ? { setId: raidEchoDef.setId } : {}),
            mainStatType: mainSt, mainStatValue: calcMainStatValue(mainSt, 0, rarity),
          };
          substats.forEach((s, idx) => {
            echoData[`substat${idx + 1}Type`]  = s;
            echoData[`substat${idx + 1}Value`] = rollSubstatValue(s);
          });
          await prisma.echo.create({ data: echoData });
        }));
        raidEchoLine = `\n🌀 **${raidEchoDef.name}** (4-cost) awarded to every participant!`;
      }

      const winCard = await generateRaidCard(
        boss.name, boss.element,
        fs.existsSync(bossArtPath) ? bossArtPath : null,
        raid.participants.map(p => ({ name: p.name, element: p.element })),
        { victory: true },
      );

      await battleMsg.edit({
        embeds: [new EmbedBuilder().setColor(0xF5A623)
          .setTitle("☄️  Raid — Victory!")
          .setDescription(
            `**${boss.name}** has been defeated!\n\n` +
            `**Rewards per player:**\n${buildRewardText(perPlayer)}${raidEchoLine}\n\n` +
            `**Combat Statistics:**\n${contribLines.join("\n")}\n\n` +
            `**TOTAL:** ${formatCombatStatsSummary(totalStats)}`
          )
          .setImage("attachment://raid-victory.webp")
          .setFooter({ text: "CARTETHYIA  ·  Calamity Raid" })],
        files:      [new AttachmentBuilder(winCard, { name: "raid-victory.webp" })],
        components: [],
      }).catch(() => {});
    } else {
      const loseCard = await generateRaidCard(
        boss.name, boss.element,
        fs.existsSync(bossArtPath) ? bossArtPath : null,
        raid.participants.map(p => ({ name: p.name, element: p.element })),
        { defeat: true },
      );
      await battleMsg.edit({
        embeds: [new EmbedBuilder().setColor(0x4A4A5A)
          .setTitle("☄️  Raid — Defeated")
          .setDescription(
            `All Resonators fell before **${boss.name}**.\n*The Calamity retreats… for now.*\n\n` +
            `**Combat Statistics:**\n${contribLines.join("\n")}\n\n` +
            `**TOTAL:** ${formatCombatStatsSummary(totalStats)}`
          )
          .setImage("attachment://raid-defeat.webp")
          .setFooter({ text: "CARTETHYIA  ·  Calamity Raid" })],
        files:      [new AttachmentBuilder(loseCard, { name: "raid-defeat.webp" })],
        components: [],
      }).catch(() => {});
    }

    await thread.setArchived(true).catch(() => {});
    setTimeout(() => thread.delete().catch(() => {}), 5 * 60 * 1000);

    if (alphaOptions) await alphaOptions.onComplete(won).catch((err: any) => console.error("[AlphaRaid] onComplete error:", err));
  };

  // ── Turn loop ─────────────────────────────────────────────────────────────
  // The existing boss response is kept in one helper so Alpha timeouts can
  // close a round through the exact same counter path as a real action.
  const resolveBossCounter = async (
    current: RaidParticipant,
    moveLine: string,
    forcedCritActive: boolean,
    isSwapAction: boolean,
  ): Promise<void> => {
      // ── Boss counter-attack (AoE vs all living players) ──────────────────────
      nextParticipant(raid);   // advance pointer (side effect: sets raid.currentIdx)

      // Milestone 3d: debuffs tick down at the START of resolving the boss's
      // turn — mirrors boss.ts's Milestone 3b Task 3 timing, so any WEAKENED
      // applied by the AoE below isn't touched until NEXT round's tick. Alpha
      // resolves one boss turn per party round, so every living participant's
      // debuffs tick here; normal raids keep their existing current-player tick.
      if (raid.isDevGuild) {
        const debuffTargets = alphaOptions
          ? raid.participants.filter(p => !p.isDefeated)
          : [current];
        for (const participant of debuffTargets) {
          const tickResult = tickDebuffs(participant.playerDebuffs);
          participant.playerDebuffs = tickResult.state;
        }
      }

      if (raid.shatterLeft > 0) {
        raid.shatterLeft--;
        if (raid.shatterLeft === 0) {
          raid.isShattered = false;
          raid.bossVib     = raid.bossVibMax;
          moveLine += "\n◇ Boss recovers from Shatter. Vibration bar reset.";
        } else {
          moveLine += `\n◇ Boss stunned (${raid.shatterLeft} turn${raid.shatterLeft > 1 ? "s" : ""} left).`;
        }
      } else {
        const enraged = !!alphaOptions && raid.bossHp / raid.bossHpMax <= 0.4;
        // Alpha Raid Phase 3 cadence: enrage -> real Ultimate, cooldown-ready
        // -> real Skill, else Basic (flavor-name-only, unchanged from Phase 2).
        // Normal /raid bosses (alphaOptions absent) keep Phase 2's fully
        // random tier pick, since they never had real-kit moves to gate.
        const moveIdx = !alphaOptions
          ? Math.floor(Math.random() * boss.moves.length)
          : enraged ? 2 : (raid.bossSkillCdTurns === 0 ? 1 : 0);
        const move = boss.moves[moveIdx]!;
        const enrageAtkMult = enraged ? 1.6 : 1;
        const bossWeakenActive = raid.bossWeakenTurnsLeft > 0;
        const feyraBossWeakenActive = raid.feyraBossWeakenTurnsLeft > 0;
        const alphaAtkBuffActive = !!alphaOptions && raid.bossAtkBuffTurnsLeft > 0;
        const alive   = raid.participants.filter(p => !p.isDefeated);
        if (enraged && alphaOptions) moveLine += `\n🔥 **${boss.name}** enrages, striking with everything it has!`;
        const dmgLines: string[] = [];

        // Alpha Raid Phase 3: run the real kit call for Skill/Ultimate tiers,
        // applying ONLY the generic base-interface fields — damageMult,
        // mechanic-state, and healResult.actions via applyAllyAction(). Never
        // reads a character-specific extension field (hpCost, enemy-facing
        // weaken, etc.) — that's the whole point: a brand-new character's
        // kit works here with zero new code, the same day it's added to
        // CHARACTER_KITS.
        let kitDamageMult = 1;
        if (alphaOptions && moveIdx > 0) {
          const bossKit = CHARACTER_KITS[alphaOptions.characterId];
          if (bossKit) {
            const ctx: CharacterCombatContext = {
              playerHp: raid.bossHp, playerHpMax: raid.bossHpMax,
              allyHp:   raid.bossHp, allyHpMax:   raid.bossHpMax,
              turn: raid.turn, isShattered: false,
              mechanicState: raid.bossMechanicState,
            };
            const kitLevels = {
              basicLevel: MAX_KIT_LEVEL, skillLevel: MAX_KIT_LEVEL, ultimateLevel: MAX_KIT_LEVEL,
              introLevel: MAX_KIT_LEVEL, forteLevel: MAX_KIT_LEVEL,
            };
            const healActions: AllyAction[] = [];
            if (moveIdx === 2) {
              const ult = bossKit.onUltimate(ctx, kitLevels, 0);
              raid.bossMechanicState = ult.newMechanicState;
              if (ult.moveLabel) moveLine += `\n⚡ ${ult.moveLabel}`;
              healActions.push(...ult.healResult.actions);
            } else {
              const sk = bossKit.onSkill(ctx, kitLevels, 0);
              raid.bossMechanicState = sk.newMechanicState;
              kitDamageMult = sk.damageMult;
              raid.bossSkillCdTurns = bossKit.skillCooldownTurns;
              if (sk.moveLabel) moveLine += `\n✦ ${sk.moveLabel}`;
            }
            for (const action of healActions) {
              const result = applyAllyAction(action, { hp: raid.bossHp, hpMax: raid.bossHpMax });
              if (result.hpDelta > 0) {
                raid.bossHp = Math.min(raid.bossHpMax, raid.bossHp + result.hpDelta);
                moveLine += `\n💚 **${boss.name}** heals for ${result.hpDelta}!`;
              }
              if (result.shieldDelta > 0) {
                raid.bossShieldHp = result.shieldDelta;
                raid.bossShieldTurnsLeft = 3;
                moveLine += `\n🛡 **${boss.name}** shields itself for ${result.shieldDelta}!`;
              }
              if (result.atkBuffPct > 0) {
                raid.bossAtkBuffPct = result.atkBuffPct;
                raid.bossAtkBuffTurnsLeft = 3;
                moveLine += `\n💢 **${boss.name}**'s ATK rises!`;
              }
              // critRateBuffPct/cleanseCount: no boss-side analog (bosses don't
              // crit-roll their own attacks, and take no debuffs today) —
              // intentional no-op, not a missing branch.
            }
          }
        }

        // aoeBase is computed AFTER the real-kit call above so kitDamageMult
        // (only known once a Skill cast resolves) can fold in — move.damage
        // stays the Phase 2 baseline (1.0/1.3/1.6 by tier), kitDamageMult
        // multiplies on top, defaulting to 1 for Basic/Ultimate/non-Alpha bosses.
        const aoeBase = Math.floor(raid.bossAtk * move.damage * kitDamageMult * 0.6 * enrageAtkMult * (alphaAtkBuffActive ? (1 + raid.bossAtkBuffPct) : 1) * (bossWeakenActive ? (1 - raid.bossWeakenPct) : 1) * (feyraBossWeakenActive ? (1 - raid.feyraBossWeakenPct) : 1)); // AoE = 60% of single-target
        // Milestone 3d: party-wide DEF bonuses (Attunement DEF-mode/Wellspring/
        // Forte) from whoever currently has their Solace active apply to
        // EVERY living participant's damage taken, not just the owner's.
        const party = raid.isDevGuild ? partyWideTeamBonuses(raid) : { atkMult: 1, critBonus: 0, defMult: 1 };

        for (const p of alive) {
          if (alphaOptions && move.effect === "ALPHA_SKILL_DEBUFF") {
            p.playerDebuffs = applyDebuff(p.playerDebuffs, "VULNERABLE", 0.15, 2);
          } else if (alphaOptions && move.effect === "ALPHA_ULT_DEBUFF") {
            p.playerDebuffs = applyDebuff(p.playerDebuffs, "WEAKENED", 0.25, 2);
          }

          // Milestone 3.5b: while this participant's Solace is defending,
          // damage reduction uses HER OWN DEF, not the player's own.
          const pDefendingWithAlly = raid.isDevGuild && p.activeUnit === "ally" && p.allySolaceStats !== null;
          const pActiveDef = pDefendingWithAlly ? p.allySolaceStats!.def : p.def;
          const pActiveBonuses = (p.activeUnit === "ally" && p.allyBonuses) ? p.allyBonuses : p.bonuses;
          const pRiloDefBuffMult = p.riloDefBuffTurnsLeft > 0 ? (1 + p.riloDefBuffPct) : 1;
          let bossDmg    = calcEnemyDamage(aoeBase, pActiveDef * party.defMult * pRiloDefBuffMult, 1.0);
          const shield   = elemFrostShield(pActiveBonuses.elementPassive, bossDmg);
          bossDmg        = shield.dmg;

          // Milestone 3d: while a participant's own Solace is active, AoE
          // damage routes into her ally HP pool instead of the participant's
          // own HP — depleting it is NOT a defeat, just a forced swap back.
          const hitsAlly = raid.isDevGuild && p.activeUnit === "ally";
          // Bug fix (2026-09-18): radRegen was previously computed off
          // p.hpMax unconditionally, even for an active ally with a
          // completely different (often much smaller) allyHpMax — inflating
          // the regen fraction whenever the player's own HP pool was larger
          // than their ally's. Worse, it was applied unconditionally right
          // after the damage subtraction, in the SAME block, before any KO
          // check ran — so a lethal hit that dropped HP to 0 got silently
          // revived by regen before the game ever noticed the unit had died.
          // A Spectro-passive (RADIANCE) unit — Solace herself included —
          // was therefore functionally unkillable via this AoE regardless of
          // level, exactly as reported: "level 1 Solace not even dying to a
          // raid boss... other person['s] Solace also not dying."
          const radRegen = elemRadianceRegen(pActiveBonuses.elementPassive, hitsAlly ? p.allyHpMax : p.hpMax);
          if (hitsAlly && p.activeAllyCharacterId === "rilo") {
            const rState = p.allyMechanicState as RiloMechanicState;
            const hitResult = riloOnHitTaken(rState, bossDmg, p.allyHp, p.allyHpMax, p.solaceConstellation);
            p.allyMechanicState = hitResult.newMechanicState;
            bossDmg = hitResult.actualDamageTaken;
            if (hitResult.forteGain > 0) p.solaceForte = addForteCharge(p.solaceForte, RILO_FORTE_CONFIG, hitResult.forteGain);
          }
          if (hitsAlly) {
            const hpBeforeDamage = p.allyHp;
            p.allyHp = Math.max(0, p.allyHp - bossDmg);
            recordDamageTaken(p.combatStats, hpBeforeDamage, p.allyHp);
            if (radRegen > 0 && p.allyHp > 0) {
              const hpBeforeRegen = p.allyHp;
              p.allyHp = Math.min(p.allyHpMax, p.allyHp + radRegen);
              recordDirectHeal(p.combatStats, hpBeforeRegen, p.allyHp);
            }
          } else {
            const hpBeforeDamage = p.hp;
            p.hp = Math.max(0, p.hp - bossDmg);
            recordDamageTaken(p.combatStats, hpBeforeDamage, p.hp);
            if (radRegen > 0 && p.hp > 0) {
              const hpBeforeRegen = p.hp;
              p.hp = Math.min(p.hpMax, p.hp + radRegen);
              recordDirectHeal(p.combatStats, hpBeforeRegen, p.hp);
            }
          }

          const pSetId = pActiveBonuses.activeNamedSetId;
          if (pSetId === "SMOLDERING_SOVEREIGN") smolderingSovereignOnDamageTaken(p.namedState);
          if (pSetId === "WINDSTRIDERS_LEGACY") windstridersLegacyOnBigHitTaken(p.namedState, bossDmg, p.hpMax);
          if (pSetId === "VOIDBORN_REMNANT" && p.hp > 0) {
            const frenzy = voidbornRemnantCheckFrenzy(p.namedState, p.hp, p.hpMax);
            if (frenzy.triggered) {
              p.havocFrenzyAtkMult = frenzy.atkMult; p.havocFrenzyLifesteal = frenzy.lifesteal; p.havocFrenzyDefIgnore = frenzy.defIgnorePct;
              dmgLines.push(`${p.name} 🌑Frenzy!`);
            }
          }
          if (pSetId === "RADIANT_CONVERGENCE" && p.hp > 0) {
            radiantConvergenceOnHitTaken(p.namedState, bossDmg, p.hpMax);
            const burst = radiantConvergenceCheckBurstHeal(p.namedState, p.hp, p.hpMax, pActiveBonuses.healingBonus);
            if (burst > 0) {
              const hpBefore = p.hp;
              p.hp = Math.min(p.hpMax, p.hp + burst);
              recordDirectHeal(p.combatStats, hpBefore, p.hp);
              dmgLines.push(`${p.name} +${burst}✨Fracture`);
            }
          }
          if (pSetId === "FROSTVEIL_BASTION" && p.hp > 0) {
            const counter = frostveilBastionOnHitTaken(p.namedState);
            if (counter.counterProc) {
              setRaidVibration(raid, p, raid.bossVib - Math.floor(raid.bossVibMax * counter.vibDrain));
              dmgLines.push(`${p.name} ❄️Counter-Frost`);
            }
            const panic = frostveilBastionCheckPanicShield(p.namedState, p.hp, p.hpMax);
            if (panic.triggered) {
              const hpBefore = p.hp;
              p.hp = Math.min(p.hpMax, p.hp + panic.shieldAmount);
              recordDirectHeal(p.combatStats, hpBefore, p.hp);
              p.glacioShieldTurnsLeft = panic.turnsLeft + 1;
              p.glacioShieldElemBonus = panic.elemDmgBonus;
              dmgLines.push(`${p.name} +${panic.shieldAmount}❄️Shield`);
            }
          }

          if (hitsAlly) {
            // Active ally HP hitting 0 falls back to the next alive position
            // in 1->2->3->1 order (not always the player) — this is NOT a
            // defeat unless every filled position is exhausted, at which
            // point the participant is genuinely out of the raid (matters for
            // rosters where the player has fully benched themselves, in which
            // case p.hp never takes damage on its own and would otherwise
            // never reach the isDefeated branch below).
            if (p.allyHp <= 0) {
              p.allyHp = 0;
              const koLabel = p.allyKit?.label ?? "ally";
              const fallback = nextAliveFallback(p.roster, p.activePosition, pos => raidPositionHp(p, pos));
              if (fallback === null) {
                p.isDefeated = true;
                dmgLines.push(`${p.name}'s ${koLabel} -${bossDmg} — team wiped, 💀 defeated!`);
              } else {
                const bundle = positionValue(p.roster, fallback) === "self" ? null : (p.allyBundles[fallback] ?? null);
                p.activePosition = fallback;
                p.activeUnit = bundle ? "ally" : "player";
                p.activeAllyCharacterId = bundle?.characterId ?? null;
                p.allyKit = bundle?.kit ?? null;
                p.allyHp = bundle?.hp ?? 0;
                p.allyHpMax = bundle?.hpMax ?? 0;
                p.allyMechanicState = bundle?.mechanicState ?? null;
                p.solaceBasicLevel = bundle?.basicLevel ?? 1;
                p.solaceSkillLevel = bundle?.skillLevel ?? 1;
                p.solaceUltimateLevel = bundle?.ultimateLevel ?? 1;
                p.solaceIntroLevel = bundle?.introLevel ?? 1;
                p.solaceForteLevel = bundle?.forteLevel ?? 1;
                p.solaceConstellation = bundle?.constellation ?? 0;
                p.allySolaceStats = bundle?.solaceStats ?? null;
                p.allyBonuses = bundle?.bonuses ?? null;
                const fallbackLabel = bundle ? bundle.kit.label : p.name;
                dmgLines.push(`${p.name}'s ${koLabel} -${bossDmg} — falls back to **${fallbackLabel}**!`);
              }
            } else {
              const suffix = shield.blocked ? " 🛡" : radRegen > 0 ? ` +${radRegen}✨` : "";
              dmgLines.push(`${p.name}'s ${p.allyKit?.label ?? "ally"} -${bossDmg}${suffix}`);
            }
          } else if (p.hp <= 0) {
            if (compositeHasSecondWind(p.bonuses.abilityEffects) && !p.secondWindUsed) {
              p.secondWindUsed = true; p.hp = 1;
              dmgLines.push(`${p.name} -${bossDmg} ✦UNDYING`);
            } else {
              p.hp = 0;
              // Same fallback the hitsAlly branch above already does — dying
              // while playing as yourself should check for an alive ally in
              // reserve before declaring defeat, exactly like dying while an
              // ally is active checks for the player (or another ally).
              // Previously this branch skipped straight to isDefeated, so a
              // player with a fully-healthy benched ally still got wiped.
              const fallback = nextAliveFallback(p.roster, p.activePosition, pos => raidPositionHp(p, pos));
              if (fallback === null) {
                p.isDefeated = true;
                dmgLines.push(`${p.name} -${bossDmg} — team wiped, 💀 defeated!`);
              } else {
                const bundle = positionValue(p.roster, fallback) === "self" ? null : (p.allyBundles[fallback] ?? null);
                p.activePosition = fallback;
                p.activeUnit = bundle ? "ally" : "player";
                p.activeAllyCharacterId = bundle?.characterId ?? null;
                p.allyKit = bundle?.kit ?? null;
                p.allyHp = bundle?.hp ?? 0;
                p.allyHpMax = bundle?.hpMax ?? 0;
                p.allyMechanicState = bundle?.mechanicState ?? null;
                p.solaceBasicLevel = bundle?.basicLevel ?? 1;
                p.solaceSkillLevel = bundle?.skillLevel ?? 1;
                p.solaceUltimateLevel = bundle?.ultimateLevel ?? 1;
                p.solaceIntroLevel = bundle?.introLevel ?? 1;
                p.solaceForteLevel = bundle?.forteLevel ?? 1;
                p.solaceConstellation = bundle?.constellation ?? 0;
                p.allySolaceStats = bundle?.solaceStats ?? null;
                p.allyBonuses = bundle?.bonuses ?? null;
                const fallbackLabel = bundle ? bundle.kit.label : p.name;
                dmgLines.push(`${p.name} -${bossDmg} — falls back to **${fallbackLabel}**!`);
              }
            }
          } else {
            const suffix = shield.blocked ? " 🛡" : radRegen > 0 ? ` +${radRegen}✨` : "";
            dmgLines.push(`${p.name} -${bossDmg}${suffix}`);
          }

          // Milestone 3d: WEAKENED — independent 25% roll per participant hit
          // by the AoE (not one shared roll for the whole AoE), matching the
          // recommendation to treat each hit as its own chance, since the AoE
          // already loops over every living participant individually.
          // Milestone 3.5a fix: gated on THIS participant's own hasSolace, not
          // raid.isDevGuild — a participant who never opted into team
          // mechanics via /team shouldn't be affected.
          if (p.hasSolace && !p.isDefeated && Math.random() < 0.25) {
            p.playerDebuffs = applyDebuff(p.playerDebuffs, "WEAKENED", 0.2, 2);
            dmgLines.push(`${p.name} WEAKENED`);
          }

          if (p.glacioShieldTurnsLeft > 0) p.glacioShieldTurnsLeft--;
          if (p.riloDefBuffTurnsLeft > 0) p.riloDefBuffTurnsLeft--;
          if (p.brenLingerTurnsLeft > 0) p.brenLingerTurnsLeft--;
          if (p.stormBuffTurnsLeft > 0) p.stormBuffTurnsLeft--;
          if (p.namedState.spectroFractureTurnsLeft > 0) p.namedState.spectroFractureTurnsLeft--;
        }
        moveLine += `\n◇ **${boss.name}** ${move.effect} (AoE) — ${dmgLines.join("  ·  ")}`;
        current.energy = Math.min(100, current.energy + 15);
      }

      finishPlayerActionState(raid, current, forcedCritActive, isSwapAction);
      if (raid.bossDefShredTurnsLeft > 0) raid.bossDefShredTurnsLeft--;
      if (raid.bossWeakenTurnsLeft > 0) raid.bossWeakenTurnsLeft--;
      if (raid.feyraBossWeakenTurnsLeft > 0) raid.feyraBossWeakenTurnsLeft--;
      if (raid.bossSkillCdTurns > 0) raid.bossSkillCdTurns--;
      if (raid.bossShieldTurnsLeft > 0) { raid.bossShieldTurnsLeft--; if (raid.bossShieldTurnsLeft === 0) raid.bossShieldHp = 0; }
      if (raid.bossAtkBuffTurnsLeft > 0) { raid.bossAtkBuffTurnsLeft--; if (raid.bossAtkBuffTurnsLeft === 0) raid.bossAtkBuffPct = 0; }

      // All defeated?
      if (raid.participants.every(p => p.isDefeated)) {
        await battleMsg.edit({ embeds: [raidEmbed(raid, boss, moveLine)], components: [] });
        await finishRaid(false);
        return;
      }

      if (alphaOptions) {
        raid.alphaRound = beginAlphaRound(raid.participants, raid.currentIdx);
        raid.currentIdx = raid.alphaRound.currentIndex;
      }

      raid.turn++;
      const nextP    = raid.participants[raid.currentIdx];
      const newMsg   = await thread.send({
        embeds:     [raidEmbed(raid, boss, moveLine)],
        components: nextP ? buildRaidButtons(nextP, raid.isDevGuild) : [],
      });
      await battleMsg.edit({ components: [] }).catch(() => {});
      battleMsg = newMsg;
      runRaidTurn();
  };
  const runRaidTurn = () => {
    if (activeRaids.get(channelId) !== raid) return; // ended by /raid end
    if (alphaOptions && !raid.alphaRound) {
      raid.alphaRound = beginAlphaRound(raid.participants, raid.currentIdx);
      raid.currentIdx = raid.alphaRound.currentIndex;
    }

    let current = raid.participants[raid.currentIdx];
    if (!current || current.isDefeated) {
      const next = alphaOptions
        ? (() => {
            raid.alphaRound = beginAlphaRound(raid.participants, raid.currentIdx);
            raid.currentIdx = raid.alphaRound.currentIndex;
            return raid.participants[raid.currentIdx] ?? null;
          })()
        : nextParticipant(raid);
      if (!next) { finishRaid(false); return; }
      current = next;
      runRaidTurn();
      return;
    }

    const collector = battleMsg.createMessageComponentCollector({
      time: TURN_TIMEOUT_MS,
      max:  1,
      filter: (b: any) => {
        if (b.user.id !== current.userId) {
          b.reply({ content: "It's not your turn.", flags: 64 }).catch(() => {});
          return false;
        }
        return true;
      },
    });

    const takeAction = async (btn: ButtonInteraction | StringSelectMenuInteraction) => {
      await btn.deferUpdate();
      if (activeRaids.get(channelId) !== raid) return; // ended by /raid end
      raid.skippedTurns = 0;
      const bossHpBeforeAction = raid.bossHp;

      // Swap is either a single button (raid_swap_<pos>) or a select menu
      // (raid_swap_select, value = position) depending on how many valid
      // swap targets buildRaidButtons found this render.
      const isSwapAction = btn.customId === "raid_swap_select" || btn.customId.startsWith("raid_swap_");
      const swapTargetPos: PositionIndex | null = btn.customId === "raid_swap_select"
        ? (Number((btn as StringSelectMenuInteraction).values[0]) as PositionIndex)
        : btn.customId.startsWith("raid_swap_")
        ? (Number(btn.customId.replace("raid_swap_", "")) as PositionIndex)
        : null;

      // Milestone 3.5b: whichever unit is currently acting uses ITS OWN full
      // bonus set (elemDmgBonus/lifesteal/elementPassive/echoSkill/named-set/
      // etc.), not always the player's own equipped grid. `let` since a swap
      // action reassigns current.activeUnit mid-handler and this needs to
      // reflect that for the rest of the turn.
      let activeBonuses = (current.activeUnit === "ally" && current.allyBonuses) ? current.allyBonuses : current.bonuses;

      const isWeak    = current.element === boss.weakness;
      const mySetId   = activeBonuses.activeNamedSetId;
      const havocFrenzyActive = mySetId === "VOIDBORN_REMNANT" && voidbornRemnantFrenzyActive(current.namedState);
      const havocAtkMult   = havocFrenzyActive ? current.havocFrenzyAtkMult : 1.0;
      const havocLifesteal = havocFrenzyActive ? current.havocFrenzyLifesteal : 0;
      const havocDefIgnore = havocFrenzyActive ? current.havocFrenzyDefIgnore : 0;
      // Use the live raid.bossDef; zero when shattered
      const defShredActive = raid.bossDefShredTurnsLeft > 0;
      const defVal    = raid.isShattered ? 0 : raid.bossDef * (1 - havocDefIgnore) * (defShredActive ? (1 - raid.bossDefShredPct) : 1);
      const extraElemBonus = current.glacioShieldTurnsLeft > 0 ? current.glacioShieldElemBonus : 0;
      const radCrit   = elemRadianceCrit(activeBonuses.elementPassive, current.hp, current.hpMax);
      const stormCritBuff = current.stormBuffTurnsLeft > 0 ? current.stormBuffCritBonus : 0;
      // Milestone 3.5b: while this participant's Solace is active, use HER
      // OWN resolved stats for offense — safe unconditionally since
      // activeUnit is guaranteed "player" whenever the player's own branches run.
      const currentIsAllyActing = current.activeUnit === "ally" && current.allySolaceStats !== null;
      const activeAtk      = currentIsAllyActing ? current.allySolaceStats!.atk      : current.atk;
      const activeCritDmg  = currentIsAllyActing ? current.allySolaceStats!.critDmg  : current.critDmg;
      const activeCritBase = currentIsAllyActing ? current.allySolaceStats!.critRate : current.critRate;
      const aCrit     = abilityCritRate(current.bonuses, Math.min(1, activeCritBase + radCrit + stormCritBuff), current.hp, current.hpMax);
      const vibMult   = abilityVib(current.bonuses);
      const bossHpPct = raid.bossHp / raid.bossHpMax;
      const forcedCritActive = current.nextCritArmed && btn.customId !== "raid_retreat";

      let radiantDmgMult = 1.0;
      // Captured now, appended after moveLine's branch-specific assignment
      // (which OVERWRITES moveLine, not appends) — see the append right
      // before the shared damage-tail block.
      let radiantTurnHealAmount = 0;
      if (mySetId === "RADIANT_CONVERGENCE") {
        const heal = radiantConvergenceOnTurnHeal(current.namedState, current.hpMax, activeBonuses.healingBonus);
        const hpBefore = current.hp;
        current.hp = Math.min(current.hpMax, current.hp + heal.healAmount);
        recordDirectHeal(current.combatStats, hpBefore, current.hp);
        radiantDmgMult = heal.dmgMult;
        radiantTurnHealAmount = heal.healAmount;
      }

      let moveLine  = "";
      let damage    = 0;
      let vibFrac   = 0;
      let moveType: "BASIC" | "SKILL" | "ULT" = "BASIC";
      let isCrit    = false;
      let forteAnnounce = "";
      // Convergence resets concertoEnergy to 0 — the generic per-move gain
      // below must skip granting anything back on the same turn, or
      // Convergence would silently refund a chunk of the bar it just spent
      // (built in from the start here, per boss.ts's Milestone 3a fix).
      let convergenceUsedThisTurn = false;

      // Any-to-any 3-position swap — always consumes the turn, falls through
      // to the shared tail below (AoE counter-attack / decrements / next-turn
      // send), same as every other action. Resolves BOTH outgoing and
      // incoming units independently by PositionIndex, since a swap can be
      // ally-to-ally (neither being the currently-active legacy-synced unit).
      if (isSwapAction && swapTargetPos !== null && raid.isDevGuild && current.hasSolace) {
        const outgoingIsPlayer = positionValue(current.roster, current.activePosition) === "self";
        const incomingIsPlayer = positionValue(current.roster, swapTargetPos) === "self";
        const incomingBundle = incomingIsPlayer ? null : (current.allyBundles[swapTargetPos] ?? null);
        const incomingCharacterId = incomingBundle?.characterId ?? null;
        const comboReady = current.concertoEnergy >= 100;

        if (comboReady && (outgoingIsPlayer || current.allyKit) && (incomingIsPlayer || incomingBundle)) {
          const incomingHpBefore = incomingIsPlayer ? current.hp : (incomingBundle?.hp ?? 0);
          const incomingHpMaxVal = incomingIsPlayer ? current.hpMax : (incomingBundle?.hpMax ?? 0);
          const incomingTarget: AllyActionTarget = { hp: incomingHpBefore, hpMax: incomingHpMaxVal };

          const outroEffect = outgoingIsPlayer ? PLAYER_SELF_OUTRO : current.allyKit!.outroEffect(current.solaceConstellation);
          const introEffect: IntroOutroEffect = incomingIsPlayer ? PLAYER_SELF_INTRO : incomingBundle!.kit.introEffect(incomingBundle!.introLevel, incomingBundle!.constellation);
          const outgoingHealingBonus = outgoingIsPlayer
            ? current.bonuses.healingBonus
            : (current.allyBonuses?.healingBonus ?? 0);
          const incomingHealingBonus = incomingIsPlayer
            ? current.bonuses.healingBonus
            : (incomingBundle?.bonuses.healingBonus ?? 0);
          const outroResult = resolveIntroOutroEffect(outroEffect, incomingTarget, outgoingHealingBonus);
          const introResult = resolveIntroOutroEffect(introEffect, incomingTarget, incomingHealingBonus);

          // Incoming-side mechanic grants — gated on the INCOMING unit's own
          // identity (not the outgoing unit's), fixing the same pre-existing
          // dead-code bug found in duel.ts: these were gated on
          // current.activeAllyCharacterId (the OUTGOING ally's id), which is
          // null whenever the player is the one swapping out, so Vesper/
          // Rilo's intro grants never actually fired in that case.
          let incomingMechanicState: unknown = incomingBundle?.mechanicState ?? null;
          if (!incomingIsPlayer && introEffect.newMechanicState && incomingCharacterId === "kaelith") {
            const grant = (introEffect.newMechanicState as any).grantStacksOnIntro as number | undefined;
            if (grant) {
              const cur = (incomingMechanicState as KaelithMechanicState).stacks;
              const cap = kaelithStackCap(incomingBundle!.constellation);
              incomingMechanicState = { ...(incomingMechanicState as KaelithMechanicState), stacks: Math.min(cap, cur + grant) };
            }
          }
          if (!outgoingIsPlayer && outroEffect.enemyDebuff) {
            // Raid's boss is one shared target — the debuff lands on the
            // raid-wide boss fields, not a per-participant one.
            raid.bossDefShredTurnsLeft = outroEffect.enemyDebuff.turns + 1;
            raid.bossDefShredPct = outroEffect.enemyDebuff.value;
          }
          if (!outgoingIsPlayer && outroEffect.newMechanicState && current.activeAllyCharacterId === "vesper") {
            const grantMark = (outroEffect.newMechanicState as any).grantMarkOnOutro === true;
            const charged = (outroEffect.newMechanicState as any).chargedMark === true;
            if (grantMark) {
              current.allyMechanicState = { ...(current.allyMechanicState as VesperMechanicState), markPresent: true, chargedMark: charged };
            }
          }
          if (!incomingIsPlayer && introEffect.newMechanicState && incomingCharacterId === "vesper") {
            const energyGrant = (introEffect.newMechanicState as any).grantEnergyOnIntro as number | undefined;
            if (energyGrant) current.energy = Math.min(100, current.energy + energyGrant);
          }
          let riloShieldTransferBonus = 0;
          if (!outgoingIsPlayer && outroEffect.newMechanicState && current.activeAllyCharacterId === "rilo") {
            const rOutgoing = current.allyMechanicState as RiloMechanicState;
            const transferFrac = (outroEffect.newMechanicState as any).grantShieldTransferOnOutro as number;
            riloShieldTransferBonus = Math.floor(rOutgoing.shield * transferFrac);
            if ((outroEffect.newMechanicState as any).grantDefBuffOnOutro) {
              current.riloDefBuffTurnsLeft = ((outroEffect.newMechanicState as any).defBuffTurns as number) + 1;
              current.riloDefBuffPct = 0.15;
            }
          }
          if (!incomingIsPlayer && introEffect.newMechanicState && incomingCharacterId === "rilo") {
            const grant = (introEffect.newMechanicState as any).grantShieldOnIntro as number | undefined;
            if (grant) {
              const rIncoming = incomingMechanicState as RiloMechanicState;
              incomingMechanicState = { ...rIncoming, shield: Math.min(riloMaxShield(incomingBundle!.constellation), rIncoming.shield + grant) };
            }
          }

          if (!incomingIsPlayer) current.nextCritArmed = true;

          const totalBonus = outroResult.hpDelta + introResult.hpDelta + outroResult.shieldDelta + introResult.shieldDelta + riloShieldTransferBonus;
          const incomingHpAfter = Math.min(incomingHpMaxVal, incomingHpBefore + totalBonus);
          const actualGain = incomingHpAfter - incomingHpBefore;
          recordDirectHeal(current.combatStats, incomingHpBefore, incomingHpAfter);

          // Commit the OUTGOING unit's final state into its bundle slot
          // BEFORE overwriting the legacy fields with the incoming unit.
          if (!outgoingIsPlayer && current.allyBundles[current.activePosition]) {
            current.allyBundles[current.activePosition]!.hp = current.allyHp;
            current.allyBundles[current.activePosition]!.mechanicState = current.allyMechanicState;
          }
          if (!incomingIsPlayer && incomingBundle) {
            incomingBundle.hp = incomingHpAfter;
            incomingBundle.mechanicState = incomingMechanicState;
          } else if (incomingIsPlayer) {
            current.hp = incomingHpAfter;
          }

          moveLine = actualGain > 0
            ? `🔄 ${current.name} swapped to **${incomingIsPlayer ? current.name : incomingBundle!.kit.label}** — Outro+Intro combo! +${actualGain} HP.`
            : `🔄 ${current.name} swapped to **${incomingIsPlayer ? current.name : incomingBundle!.kit.label}** — Outro+Intro combo! (already at full HP, no heal needed)`;
          current.concertoEnergy = addConcertoEnergy(0, 20); // headstart, matches CONCERTO_INTRO_HEADSTART in boss.ts
        } else {
          const incomingLabel = incomingIsPlayer ? current.name : (incomingBundle?.kit.label ?? "Ally");
          moveLine = `🔄 ${current.name} swapped to **${incomingLabel}** — Concerto Energy not full, no combo triggered.`;
          if (!outgoingIsPlayer && current.allyBundles[current.activePosition]) {
            current.allyBundles[current.activePosition]!.hp = current.allyHp;
            current.allyBundles[current.activePosition]!.mechanicState = current.allyMechanicState;
          }
        }

        // Resync the legacy fields from whichever position is now active.
        const finalBundle = incomingIsPlayer ? null : (current.allyBundles[swapTargetPos] ?? incomingBundle);
        current.activePosition = swapTargetPos;
        current.activeUnit = incomingIsPlayer ? "player" : "ally";
        current.activeAllyCharacterId = finalBundle?.characterId ?? null;
        current.allyKit = finalBundle?.kit ?? null;
        current.allyHp = finalBundle?.hp ?? 0;
        current.allyHpMax = finalBundle?.hpMax ?? 0;
        current.allyMechanicState = finalBundle?.mechanicState ?? null;
        current.solaceBasicLevel = finalBundle?.basicLevel ?? 1;
        current.solaceSkillLevel = finalBundle?.skillLevel ?? 1;
        current.solaceUltimateLevel = finalBundle?.ultimateLevel ?? 1;
        current.solaceIntroLevel = finalBundle?.introLevel ?? 1;
        current.solaceForteLevel = finalBundle?.forteLevel ?? 1;
        current.solaceConstellation = finalBundle?.constellation ?? 0;
        current.allySolaceStats = finalBundle?.solaceStats ?? null;
        current.allyBonuses = finalBundle?.bonuses ?? null;
        activeBonuses = (current.activeUnit === "ally" && current.allyBonuses) ? current.allyBonuses : current.bonuses;
      }

      if (btn.customId === "raid_retreat") {
        current.isDefeated = true;
        current.activeUnit = "player";
        moveLine = `${current.name} retreated from the raid.`;

      } else if (btn.customId === "raid_basic") {
        const windExplosion = mySetId === "WINDSTRIDERS_LEGACY"
          ? windstridersLegacyCheckExplosion(current.namedState) : { proc: false, guaranteedCrit: false, bonusMult: 1.0 };
        const smolderMult = mySetId === "SMOLDERING_SOVEREIGN" ? smolderingSovereignOnAction(current.namedState) : 1;
        const forcedCrit = forcedCritActive || windExplosion.guaranteedCrit;
        // Milestone 3d: party-wide Attunement/Wellspring/Forte bonuses from
        // whichever participant(s) currently have their Solace active, folded
        // into WHOEVER is acting this turn (not just the ally's own owner).
        const party = raid.isDevGuild ? partyWideTeamBonuses(raid) : { atkMult: 1, critBonus: 0, defMult: 1 };
        const weakenedMult = raid.isDevGuild ? getWeakenedMult(current.playerDebuffs) : 1;
        // Solace's own Basic ("Chime Strike") uses her own level-scaled
        // multiplier instead of the player's plain Basic — and gets Wellspring's
        // base +18% ATK on top, same as boss.ts's single-owner case.
        const isAllyActing = raid.isDevGuild && current.activeUnit === "ally";
        const isSolaceActing = isAllyActing && current.activeAllyCharacterId === "solace";
        const isKaelithActing = isAllyActing && current.activeAllyCharacterId === "kaelith";
        const isVesperActing = isAllyActing && current.activeAllyCharacterId === "vesper";
        const basicMoveMult = isAllyActing && current.allyKit ? current.allyKit.basicDamageMult(current.solaceBasicLevel) : 1.0;
        const wellspringSelfAtkMult = isSolaceActing && current.allySolaceStats?.hasWellspring ? getWellspringBaseAtkMult(current.allySolaceStats.wellspringRefinement!) : 1;
        const teamMult = weakenedMult * party.atkMult * wellspringSelfAtkMult * basicMoveMult;
        // Forte fills only from the active ally's own Basic Attack — announce
        // only on the turn a threshold is actually crossed (mirrors boss.ts).
        if (isSolaceActing) {
          const forteBefore = current.solaceForte;
          current.solaceForte = addForteCharge(current.solaceForte, SOLACE_FORTE_CONFIG, SOLACE_FORTE_GAIN_PER_BASIC);
          const wasHalf = forteBefore.charge >= SOLACE_FORTE_CONFIG.phaseThresholds[0] / 2;
          const isHalf  = current.solaceForte.charge >= SOLACE_FORTE_CONFIG.phaseThresholds[0] / 2 && !isForteMaxed(current.solaceForte, SOLACE_FORTE_CONFIG);
          if (isForteMaxed(current.solaceForte, SOLACE_FORTE_CONFIG) && !isForteMaxed(forteBefore, SOLACE_FORTE_CONFIG)) {
            forteAnnounce = `\n✨ Forte is **FULLY CHARGED** — next Convergence will be Empowered!`;
          } else if (isHalf && !wasHalf) {
            forteAnnounce = `\n✨ Forte is **HALF CHARGED**.`;
          }
        } else if (isKaelithActing) {
          const kState = current.allyMechanicState as KaelithMechanicState;
          const gain = kaelithBasicStackGain(current.solaceConstellation);
          const cap = kaelithStackCap(current.solaceConstellation);
          current.allyMechanicState = { ...kState, stacks: Math.min(cap, kState.stacks + gain) };
          forteAnnounce = `\n🌑 +${gain} stack${gain === 1 ? "" : "s"} (${(current.allyMechanicState as KaelithMechanicState).stacks}/${cap})`;

          const forteBefore = current.solaceForte;
          current.solaceForte = addForteCharge(current.solaceForte, KAELITH_FORTE_CONFIG, KAELITH_FORTE_GAIN_PER_BASIC);
          if (isForteMaxed(current.solaceForte, KAELITH_FORTE_CONFIG) && !isForteMaxed(forteBefore, KAELITH_FORTE_CONFIG)) {
            forteAnnounce += `\n✨ Forte is **FULLY CHARGED** — next Umbral Cataclysm will keep your stacks!`;
          }
        } else if (isVesperActing) {
          const vState = current.allyMechanicState as VesperMechanicState;
          current.allyMechanicState = { ...vState, markPresent: true };
          forteAnnounce = `\n⚡ Static Mark applied!`;

          const forteBefore = current.solaceForte;
          current.solaceForte = addForteCharge(current.solaceForte, VESPER_FORTE_CONFIG, VESPER_FORTE_GAIN_PER_BASIC);
          if (isForteMaxed(current.solaceForte, VESPER_FORTE_CONFIG) && !isForteMaxed(forteBefore, VESPER_FORTE_CONFIG)) {
            forteAnnounce += `\n✨ Forte is **FULLY CHARGED** — next Discharge will be an Arc Discharge!`;
          }
        }
        const isRiloActing = isAllyActing && current.activeAllyCharacterId === "rilo";
        const isRhovenActing = isAllyActing && current.activeAllyCharacterId === "rhoven";
        const isBrenActing = isAllyActing && current.activeAllyCharacterId === "bren";
        const isFeyraActing = isAllyActing && current.activeAllyCharacterId === "feyra";
        const brenLingerMult = (isBrenActing && current.brenLingerTurnsLeft > 0) ? (1 + current.brenLingerBonus) : 1;
        const r    = calcPlayerDamage(activeAtk * smolderMult * havocAtkMult * teamMult * brenLingerMult, defVal, forcedCrit ? 1 : Math.min(1, aCrit + party.critBonus), activeCritDmg, 1.0, isWeak, raid.isShattered);
        if (isRhovenActing) {
          const forteBefore = current.solaceForte;
          current.solaceForte = addForteCharge(current.solaceForte, RHOVEN_FORTE_CONFIG, RHOVEN_FORTE_GAIN_PER_BASIC);
          if (isForteMaxed(current.solaceForte, RHOVEN_FORTE_CONFIG) && !isForteMaxed(forteBefore, RHOVEN_FORTE_CONFIG)) {
            forteAnnounce += `\n✨ Forte is **FULLY CHARGED** — next Windward Step always crits!`;
          }
        }
        if (isBrenActing) {
          const forteBefore = current.solaceForte;
          current.solaceForte = addForteCharge(current.solaceForte, BREN_FORTE_CONFIG, BREN_FORTE_GAIN_PER_BASIC);
          if (isForteMaxed(current.solaceForte, BREN_FORTE_CONFIG) && !isForteMaxed(forteBefore, BREN_FORTE_CONFIG)) {
            forteAnnounce += `\n✨ Forte is **FULLY CHARGED** — next Bloodprice Cleave costs no HP!`;
          }
        }
        if (isFeyraActing) {
          const forteBefore = current.solaceForte;
          current.solaceForte = addForteCharge(current.solaceForte, FEYRA_FORTE_CONFIG, FEYRA_FORTE_GAIN_PER_BASIC);
          if (isForteMaxed(current.solaceForte, FEYRA_FORTE_CONFIG) && !isForteMaxed(forteBefore, FEYRA_FORTE_CONFIG)) {
            forteAnnounce += `\n✨ Forte is **FULLY CHARGED** — next Frostbind is guaranteed to crit!`;
          }
        }
        if (isRiloActing) {
          const rState = current.allyMechanicState as RiloMechanicState;
          const maxShield = riloMaxShield(current.solaceConstellation);
          const critBonus = r.isCrit ? Math.floor(RILO_SHIELD_GAIN_PER_BASIC * (current.solaceConstellation >= 1 ? 0.5 : 0)) : 0;
          current.allyMechanicState = { ...rState, shield: Math.min(maxShield, rState.shield + RILO_SHIELD_GAIN_PER_BASIC + critBonus) };
          forteAnnounce += `\n🛡️ +${RILO_SHIELD_GAIN_PER_BASIC + critBonus} Shield (${(current.allyMechanicState as RiloMechanicState).shield}/${maxShield})`;

          const forteBefore = current.solaceForte;
          current.solaceForte = addForteCharge(current.solaceForte, RILO_FORTE_CONFIG, RILO_FORTE_GAIN_PER_BASIC);
          if (isForteMaxed(current.solaceForte, RILO_FORTE_CONFIG) && !isForteMaxed(forteBefore, RILO_FORTE_CONFIG)) {
            forteAnnounce += `\n✨ Forte is **FULLY CHARGED** — next Guard Break will be Braced!`;
          }
        }
        let base   = Math.floor(r.damage * (1 + activeBonuses.elemDmgBonus + extraElemBonus) * radiantDmgMult);
        base       = Math.floor(base * elemWindstrideMult(activeBonuses.elementPassive, raid.turn, "BASIC"));
        if (mySetId === "WINDSTRIDERS_LEGACY") {
          base = windExplosion.proc
            ? Math.floor(base * (1 + windExplosion.bonusMult))
            : Math.floor(base * windstridersLegacyOnHit(current.namedState));
        }
        let thunderboltEnergy = 0;
        if (mySetId === "STORMCALLERS_OATH") {
          const tb = stormcallersOathOnBasic(current.namedState);
          if (tb.proc) { base += Math.floor(current.atk * tb.bonusMult); thunderboltEnergy = tb.bonusEnergy; }
        }
        const ign  = elemIgniteProc(activeBonuses.elementPassive, current.atk);
        if (mySetId === "RADIANT_CONVERGENCE" && r.isCrit) radiantConvergenceOnCrit(current.namedState, current.hp, current.hpMax);
        damage = base + ign.dmg; isCrit = r.isCrit; vibFrac = 0.3;
        moveLine = `${current.name} — ${isSolaceActing ? "✦ Chime Strike" : "Basic Attack"}${r.isCrit ? " **(CRIT)**" : ""}${isWeak ? " **(WEAK)**" : ""}${ign.tag ? `  ✦${ign.tag}` : ""}${forteAnnounce}`;
        current.energy = Math.min(100, current.energy + ENERGY_PER_TURN + Math.floor(activeBonuses.spdFlat / 20) + elemDischargeEnergy(activeBonuses.elementPassive, r.isCrit) + thunderboltEnergy);
        if (mySetId === "STORMCALLERS_OATH") stormcallersOathCheckThunderbolt(current.namedState, current.energy);

      } else if (raid.isDevGuild && current.activeUnit === "ally" && current.activeAllyCharacterId === "solace" && btn.customId === "raid_skill") {
        // Solace's Skill is Attunement — a mode cycle, not a damage move.
        // The ORIGINAL player Skill logic below is untouched and only runs
        // when this branch's condition is false.
        current.attunement.mode = cycleAttunementMode(current.attunement.mode);
        if (current.solaceConstellation >= 3) current.concertoEnergy = addConcertoEnergy(current.concertoEnergy, 25);
        // NOTE: WEAKENED deliberately NOT folded in here — it's a debuff on
        // the player, not on Solace, and this is her own Attunement-cycle hit.
        const crit = forcedCritActive || Math.random() < aCrit;
        const r = calcPlayerDamage(activeAtk * havocAtkMult, defVal, crit ? 1 : 0, activeCritDmg, 0.6, isWeak, raid.isShattered);
        const base = Math.floor(r.damage * (1 + activeBonuses.elemDmgBonus + extraElemBonus) * radiantDmgMult);
        damage = base; isCrit = r.isCrit; vibFrac = 0.3;
        moveLine = `${current.name} — ✦ Attunement — now in **${current.attunement.mode}** mode!`;

      } else if (raid.isDevGuild && current.activeUnit === "ally" && current.activeAllyCharacterId === "kaelith" && current.allyKit && btn.customId === "raid_skill") {
        const kState = current.allyMechanicState as KaelithMechanicState;
        if (kState.stacks <= 0) {
          moveLine = `${current.name} — 🌑 Umbral Detonation — no stacks to consume! (0 DMG bonus)`;
          damage = 0;
        } else {
          const crit = forcedCritActive || Math.random() < aCrit;
          const result = current.allyKit.onSkill(
            { playerHp: current.hp, playerHpMax: current.hpMax, allyHp: current.allyHp, allyHpMax: current.allyHpMax, turn: raid.turn, isShattered: raid.isShattered, mechanicState: kState },
            { basicLevel: current.solaceBasicLevel, skillLevel: current.solaceSkillLevel, ultimateLevel: current.solaceUltimateLevel, introLevel: current.solaceIntroLevel, forteLevel: current.solaceForteLevel },
            current.solaceConstellation,
          );
          current.allyMechanicState = result.newMechanicState;
          const r = calcPlayerDamage(activeAtk * havocAtkMult, defVal, crit ? 1 : 0, activeCritDmg, result.damageMult, isWeak, raid.isShattered);
          const base = Math.floor(r.damage * (1 + activeBonuses.elemDmgBonus + extraElemBonus) * radiantDmgMult);
          damage = base; isCrit = r.isCrit; vibFrac = result.vibFrac;
          moveLine = `${current.name} — 🌑 ${result.moveLabel}${crit ? " **(CRIT)**" : ""}`;
        }
        current.skillCd = current.allyKit.skillCooldownTurns;

      } else if (raid.isDevGuild && current.activeUnit === "ally" && current.activeAllyCharacterId === "vesper" && current.allyKit && btn.customId === "raid_skill") {
        const vState = current.allyMechanicState as VesperMechanicState;
        const crit = forcedCritActive || Math.random() < aCrit;
        const forteEmpowered = isForteMaxed(current.solaceForte, VESPER_FORTE_CONFIG);
        const result = current.allyKit.onSkill(
          { playerHp: current.hp, playerHpMax: current.hpMax, allyHp: current.allyHp, allyHpMax: current.allyHpMax, turn: raid.turn, isShattered: raid.isShattered, mechanicState: vState, forteEmpowered } as any,
          { basicLevel: current.solaceBasicLevel, skillLevel: current.solaceSkillLevel, ultimateLevel: current.solaceUltimateLevel, introLevel: current.solaceIntroLevel, forteLevel: current.solaceForteLevel },
          current.solaceConstellation,
        ) as VesperSkillResult;
        current.allyMechanicState = result.newMechanicState;
        if (forteEmpowered) current.solaceForte = resetForte();

        const effectiveDefVal = defVal * (1 - result.defIgnorePct);
        const perHit = calcPlayerDamage(activeAtk * havocAtkMult, effectiveDefVal, crit ? 1 : 0, activeCritDmg, result.damageMult / result.hits, isWeak, raid.isShattered);
        const perHitDmg = Math.floor(perHit.damage * (1 + activeBonuses.elemDmgBonus + extraElemBonus) * radiantDmgMult);

        if (result.hits > 1) {
          const hitLines = Array.from({ length: result.hits }, (_, i) => `Hit ${i + 1}: ${perHitDmg} dmg`).join("\n");
          damage = perHitDmg * result.hits;
          moveLine = `${current.name} — ⚡ ${result.moveLabel}\n${hitLines}\n**Total: ${damage} DMG**${crit ? " **(CRIT)**" : ""}`;
        } else {
          damage = perHitDmg;
          moveLine = `${current.name} — ⚡ ${result.moveLabel}${crit ? " **(CRIT)**" : ""}`;
        }
        isCrit = crit; vibFrac = result.vibFrac;

        if (!forteEmpowered) {
          const forteBefore = current.solaceForte;
          current.solaceForte = addForteCharge(current.solaceForte, VESPER_FORTE_CONFIG, VESPER_FORTE_GAIN_PER_BASIC);
          if (isForteMaxed(current.solaceForte, VESPER_FORTE_CONFIG) && !isForteMaxed(forteBefore, VESPER_FORTE_CONFIG)) {
            moveLine += `\n✨ Forte is **FULLY CHARGED** — next Discharge will be an Arc Discharge!`;
          }
        }
        current.skillCd = current.allyKit.skillCooldownTurns;

      } else if (raid.isDevGuild && current.activeUnit === "ally" && current.activeAllyCharacterId === "rilo" && current.allyKit && btn.customId === "raid_skill") {
        const rState = current.allyMechanicState as RiloMechanicState;
        const crit = true;
        const forteEmpowered = isForteMaxed(current.solaceForte, RILO_FORTE_CONFIG);
        const result = current.allyKit.onSkill(
          { playerHp: current.hp, playerHpMax: current.hpMax, allyHp: current.allyHp, allyHpMax: current.allyHpMax, turn: raid.turn, isShattered: raid.isShattered, mechanicState: rState, forteEmpowered } as any,
          { basicLevel: current.solaceBasicLevel, skillLevel: current.solaceSkillLevel, ultimateLevel: current.solaceUltimateLevel, introLevel: current.solaceIntroLevel, forteLevel: current.solaceForteLevel },
          current.solaceConstellation,
        ) as RiloSkillResult;
        current.allyMechanicState = result.newMechanicState;
        if (forteEmpowered) current.solaceForte = resetForte();

        const r = calcPlayerDamage(activeAtk, defVal, 1.0, activeCritDmg, result.damageMult, isWeak, raid.isShattered);
        damage = Math.floor(r.damage * (1 + activeBonuses.elemDmgBonus + extraElemBonus) * radiantDmgMult);
        moveLine = `${current.name} — 🛡️ ${result.moveLabel} **(CRIT)** (consumed ${result.shieldConsumed} Shield)`;
        if (result.defShredApplied) {
          raid.bossDefShredTurnsLeft = 2 + 1;
          raid.bossDefShredPct = RILO_C2_DEF_SHRED_PCT;
          moveLine += `\n❄️ Enemy DEF shredded 10% for 2 turns!`;
        }
        isCrit = crit; vibFrac = result.vibFrac;

        if (!forteEmpowered) {
          const forteBefore = current.solaceForte;
          current.solaceForte = addForteCharge(current.solaceForte, RILO_FORTE_CONFIG, RILO_FORTE_GAIN_PER_BASIC);
          if (isForteMaxed(current.solaceForte, RILO_FORTE_CONFIG) && !isForteMaxed(forteBefore, RILO_FORTE_CONFIG)) {
            moveLine += `\n✨ Forte is **FULLY CHARGED** — next Guard Break will be Braced!`;
          }
        }
        current.skillCd = current.allyKit.skillCooldownTurns;

      } else if (raid.isDevGuild && current.activeUnit === "ally" && current.activeAllyCharacterId === "rhoven" && current.allyKit && btn.customId === "raid_skill") {
        const rhState = current.allyMechanicState as RhovenMechanicState;
        const forteEmpowered = isForteMaxed(current.solaceForte, RHOVEN_FORTE_CONFIG);
        const c6DoubleHit = current.solaceConstellation >= 6 && rhState.tempoStacks >= rhovenMaxTempoStacks(current.solaceConstellation);
        const hits = c6DoubleHit ? 2 : 1;
        const result = current.allyKit.onSkill(
          { playerHp: current.hp, playerHpMax: current.hpMax, allyHp: current.allyHp, allyHpMax: current.allyHpMax, turn: raid.turn, isShattered: raid.isShattered, mechanicState: rhState },
          { basicLevel: current.solaceBasicLevel, skillLevel: current.solaceSkillLevel, ultimateLevel: current.solaceUltimateLevel, introLevel: current.solaceIntroLevel, forteLevel: current.solaceForteLevel },
          current.solaceConstellation,
        ) as RhovenSkillResult;
        current.allyMechanicState = result.newMechanicState;
        if (forteEmpowered) current.solaceForte = resetForte();

        const crit = forteEmpowered || result.forceCrit || Math.random() < aCrit;
        const perHit = calcPlayerDamage(activeAtk, defVal, crit ? 1 : 0, activeCritDmg, result.damageMult / hits, isWeak, raid.isShattered);
        const perHitDmg = Math.floor(perHit.damage * (1 + activeBonuses.elemDmgBonus + extraElemBonus) * radiantDmgMult);
        damage = perHitDmg * hits;
        isCrit = crit; vibFrac = result.vibFrac;
        if (hits > 1) {
          const hitLines = Array.from({ length: hits }, (_, i) => `Hit ${i + 1}: ${perHitDmg} dmg`).join("\n");
          moveLine = `${current.name} — 🌪️ ${result.moveLabel}${crit ? " **(CRIT)**" : ""}\n${hitLines}\n**Total: ${damage} DMG**`;
        } else {
          moveLine = `${current.name} — 🌪️ ${result.moveLabel}${crit ? " **(CRIT)**" : ""}`;
        }

        if (!forteEmpowered) {
          const forteBefore = current.solaceForte;
          current.solaceForte = addForteCharge(current.solaceForte, RHOVEN_FORTE_CONFIG, RHOVEN_FORTE_GAIN_PER_BASIC);
          if (isForteMaxed(current.solaceForte, RHOVEN_FORTE_CONFIG) && !isForteMaxed(forteBefore, RHOVEN_FORTE_CONFIG)) {
            moveLine += `\n✨ Forte is **FULLY CHARGED** — next Windward Step always crits!`;
          }
        }
        current.skillCd = current.allyKit.skillCooldownTurns;

      } else if (raid.isDevGuild && current.activeUnit === "ally" && current.activeAllyCharacterId === "bren" && current.allyKit && btn.customId === "raid_skill") {
        const brState = current.allyMechanicState as BrenMechanicState;
        const forteEmpowered = isForteMaxed(current.solaceForte, BREN_FORTE_CONFIG);
        const result = current.allyKit.onSkill(
          { playerHp: current.hp, playerHpMax: current.hpMax, allyHp: current.allyHp, allyHpMax: current.allyHpMax, turn: raid.turn, isShattered: raid.isShattered, mechanicState: brState, forteEmpowered } as any,
          { basicLevel: current.solaceBasicLevel, skillLevel: current.solaceSkillLevel, ultimateLevel: current.solaceUltimateLevel, introLevel: current.solaceIntroLevel, forteLevel: current.solaceForteLevel },
          current.solaceConstellation,
        ) as BrenSkillResult;
        current.allyMechanicState = result.newMechanicState;
        if (forteEmpowered) current.solaceForte = resetForte();

        const crit = Math.random() < aCrit;
        const r = calcPlayerDamage(activeAtk * result.damageMult, defVal, crit ? 1 : 0, activeCritDmg, 1.0, isWeak, raid.isShattered);
        damage = Math.floor(r.damage * (1 + activeBonuses.elemDmgBonus + extraElemBonus) * radiantDmgMult);
        isCrit = crit; vibFrac = result.vibFrac;
        moveLine = `${current.name} — 🩸 ${result.moveLabel}${crit ? " **(CRIT)**" : ""}${result.hpCost > 0 ? ` (spent ${result.hpCost} HP)` : ""}`;

        current.allyHp = Math.max(1, current.allyHp - result.hpCost);
        const lifestealPct = brenSkillLifestealPct(current.solaceConstellation);
        if (lifestealPct > 0) {
          const healed = Math.floor(damage * lifestealPct);
          const hpBeforeLifesteal = current.allyHp;
          current.allyHp = Math.min(current.allyHpMax, current.allyHp + healed);
          recordLifesteal(current.combatStats, hpBeforeLifesteal, current.allyHp);
          if (healed > 0) moveLine += `\n🩸 +${healed} HP (Lifesteal)`;
        }
        if (current.solaceConstellation >= 5) { current.brenLingerTurnsLeft = BREN_C5_LINGER_TURNS + 1; current.brenLingerBonus = BREN_C5_LINGER_BONUS; }

        if (!forteEmpowered) {
          const forteBefore = current.solaceForte;
          current.solaceForte = addForteCharge(forteBefore, BREN_FORTE_CONFIG, BREN_FORTE_GAIN_PER_BASIC);
          if (isForteMaxed(current.solaceForte, BREN_FORTE_CONFIG) && !isForteMaxed(forteBefore, BREN_FORTE_CONFIG)) {
            moveLine += `\n✨ Forte is **FULLY CHARGED** — next Bloodprice Cleave costs no HP!`;
          }
        }
        current.skillCd = current.allyKit.skillCooldownTurns;

      } else if (raid.isDevGuild && current.activeUnit === "ally" && current.activeAllyCharacterId === "feyra" && current.allyKit && btn.customId === "raid_skill") {
        const feState = current.allyMechanicState as FeyraMechanicState;
        const forteEmpowered = isForteMaxed(current.solaceForte, FEYRA_FORTE_CONFIG);
        const c6DoubleHit = current.solaceConstellation >= 6 && feState.frostStacks >= feyraMaxFrostStacks(current.solaceConstellation);
        const hits = c6DoubleHit ? 2 : 1;
        const result = current.allyKit.onSkill(
          { playerHp: current.hp, playerHpMax: current.hpMax, allyHp: current.allyHp, allyHpMax: current.allyHpMax, turn: raid.turn, isShattered: raid.isShattered, mechanicState: feState, forteEmpowered } as any,
          { basicLevel: current.solaceBasicLevel, skillLevel: current.solaceSkillLevel, ultimateLevel: current.solaceUltimateLevel, introLevel: current.solaceIntroLevel, forteLevel: current.solaceForteLevel },
          current.solaceConstellation,
        ) as FeyraSkillResult;
        current.allyMechanicState = result.newMechanicState;
        if (forteEmpowered) current.solaceForte = resetForte();

        const crit = result.forceCrit || Math.random() < aCrit;
        const perHit = calcPlayerDamage(activeAtk, defVal, crit ? 1 : 0, activeCritDmg, result.damageMult / hits, isWeak, raid.isShattered);
        const perHitDmg = Math.floor(perHit.damage * (1 + activeBonuses.elemDmgBonus + extraElemBonus) * radiantDmgMult);
        damage = perHitDmg * hits;
        isCrit = crit; vibFrac = result.vibFrac;
        if (hits > 1) {
          const hitLines = Array.from({ length: hits }, (_, i) => `Hit ${i + 1}: ${perHitDmg} dmg`).join("\n");
          moveLine = `${current.name} — ❄️ ${result.moveLabel}${crit ? " **(CRIT)**" : ""}\n${hitLines}\n**Total: ${damage} DMG**`;
        } else {
          moveLine = `${current.name} — ❄️ ${result.moveLabel}${crit ? " **(CRIT)**" : ""}`;
        }

        const weaken = feyraWeaken(current.solaceConstellation);
        raid.feyraBossWeakenTurnsLeft = weaken.weakenTurns;
        raid.feyraBossWeakenPct = weaken.weakenPct;
        moveLine += `\n◇ The boss is left **WEAKENED** *(-${Math.round(weaken.weakenPct * 100)}% ATK, ${weaken.weakenTurns} turns)*`;

        if (!forteEmpowered) {
          const forteBefore = current.solaceForte;
          current.solaceForte = addForteCharge(forteBefore, FEYRA_FORTE_CONFIG, FEYRA_FORTE_GAIN_PER_BASIC);
          if (isForteMaxed(current.solaceForte, FEYRA_FORTE_CONFIG) && !isForteMaxed(forteBefore, FEYRA_FORTE_CONFIG)) {
            moveLine += `\n✨ Forte is **FULLY CHARGED** — next Frostbind is guaranteed to crit!`;
          }
        }
        current.skillCd = current.allyKit.skillCooldownTurns;

      } else if (btn.customId === "raid_skill") {
        const smolderMult = mySetId === "SMOLDERING_SOVEREIGN" ? smolderingSovereignOnAction(current.namedState) : 1;
        const party = raid.isDevGuild ? partyWideTeamBonuses(raid) : { atkMult: 1, critBonus: 0, defMult: 1 };
        const weakenedMult = raid.isDevGuild ? getWeakenedMult(current.playerDebuffs) : 1;
        const teamMult = weakenedMult * party.atkMult;
        const r    = calcPlayerDamage(current.atk * smolderMult * havocAtkMult * teamMult, defVal, forcedCritActive ? 1 : Math.min(1, aCrit + 0.1 + party.critBonus), current.critDmg, 1.8, isWeak, raid.isShattered);
        let base   = Math.floor(r.damage * (1 + activeBonuses.elemDmgBonus + extraElemBonus) * radiantDmgMult);
        base       = Math.floor(base * elemWindstrideMult(activeBonuses.elementPassive, raid.turn, "SKILL"));
        if (mySetId === "WINDSTRIDERS_LEGACY") base = Math.floor(base * windstridersLegacyOnHit(current.namedState));
        if (mySetId === "SMOLDERING_SOVEREIGN") {
          const sov = smolderingSovereignOnSkill(current.namedState);
          if (sov.doubleHit) base = Math.floor(base * sov.bonusMult * 2);
        }
        const ign  = elemIgniteProc(activeBonuses.elementPassive, current.atk);
        if (mySetId === "RADIANT_CONVERGENCE" && r.isCrit) radiantConvergenceOnCrit(current.namedState, current.hp, current.hpMax);
        damage = base + ign.dmg; isCrit = r.isCrit; moveType = "SKILL"; vibFrac = 0.6;
        moveLine = `${current.name} — Resonance Skill${r.isCrit ? " **(CRIT)**" : ""}${isWeak ? " **(WEAK)**" : ""}${ign.tag ? `  ✦${ign.tag}` : ""}`;
        current.skillCd = effectiveSkillCooldown(current.bonuses, SKILL_CD);
        current.energy  = Math.min(100, current.energy + ENERGY_PER_TURN + Math.floor(activeBonuses.spdFlat / 20) + elemDischargeEnergy(activeBonuses.elementPassive, r.isCrit));

      } else if (btn.customId === "raid_ultimate" && !(raid.isDevGuild && current.activeUnit === "ally")) {
        const smolderMult = mySetId === "SMOLDERING_SOVEREIGN" ? smolderingSovereignOnAction(current.namedState) : 1;
        const party = raid.isDevGuild ? partyWideTeamBonuses(raid) : { atkMult: 1, critBonus: 0, defMult: 1 };
        const weakenedMult = raid.isDevGuild ? getWeakenedMult(current.playerDebuffs) : 1;
        const teamMult = weakenedMult * party.atkMult;
        const r  = calcPlayerDamage(current.atk * smolderMult * havocAtkMult * teamMult, defVal, 1.0, current.critDmg, 3.5, isWeak, raid.isShattered);
        let base = Math.floor(r.damage * (1 + activeBonuses.elemDmgBonus + extraElemBonus) * radiantDmgMult);
        if (mySetId === "WINDSTRIDERS_LEGACY") base = Math.floor(base * windstridersLegacyOnHit(current.namedState));
        if (mySetId === "RADIANT_CONVERGENCE") radiantConvergenceOnCrit(current.namedState, current.hp, current.hpMax);
        damage = base; isCrit = true; moveType = "ULT"; vibFrac = 0.8;
        moveLine = `${current.name} — ⚡ **ULTIMATE**${isWeak ? " **(WEAK)**" : ""}`;
        current.energy = 0;
        if (mySetId === "STORMCALLERS_OATH") {
          const surge = stormcallersOathOnUltimate();
          current.stormBuffTurnsLeft = surge.turnsLeft + 1;
          current.stormBuffCritBonus = surge.critRateBonus;
        }
      } else if (raid.isDevGuild && current.activeUnit === "ally" && current.activeAllyCharacterId === "solace" && btn.customId === "raid_ultimate") {
        // Solace's Ultimate (Convergence) spends Concerto Energy, not personal
        // Energy, and heals the WHOLE living party (not just the caster) —
        // this is the one place /raid genuinely diverges from boss.ts's
        // single-owner shape.
        const healPct = solaceConvergenceHealPct(current.solaceUltimateLevel, current.solaceConstellation);
        const healLines: string[] = [];
        for (const p of raid.participants.filter(pp => !pp.isDefeated)) {
          const bodyResult = resolveIntroOutroEffect({ actions: [
            { type: "HEAL_ALLY", value: healPct },
            { type: "CLEANSE_ALLY", value: solaceConvergenceCleanseCount(current.solaceConstellation) },
          ] }, { hp: p.hp, hpMax: p.hpMax }, activeBonuses.healingBonus);
          const allyResult = resolveIntroOutroEffect({ actions: [
            { type: "HEAL_ALLY", value: healPct },
          ] }, { hp: p.allyHp, hpMax: p.allyHpMax }, activeBonuses.healingBonus);

          const beforeBody = p.hp;
          p.hp = Math.min(p.hpMax, p.hp + bodyResult.hpDelta);
          const actualBody = p.hp - beforeBody;
          recordDirectHeal(p.combatStats, beforeBody, p.hp);

          const beforeAlly = p.allyHp;
          p.allyHp = Math.min(p.allyHpMax, p.allyHp + allyResult.hpDelta);
          const actualAlly = p.allyHp - beforeAlly;
          recordDirectHeal(p.combatStats, beforeAlly, p.allyHp);

          p.playerDebuffs = cleanseDebuffs(p.playerDebuffs, bodyResult.cleanseCount);

          if (actualBody > 0 || actualAlly > 0) {
            healLines.push(`${p.name} +${actualBody} HP${p.hasSolace ? `, ${p.allyKit?.label ?? "Solace"} +${actualAlly} HP` : ""}`);
          }
        }

        current.concertoEnergy = 0;
        convergenceUsedThisTurn = true;
        damage = 0; isCrit = false; moveType = "ULT";

        const healSummary = healLines.length > 0 ? healLines.join("  ·  ") : "party already at full HP";

        if (isForteMaxed(current.solaceForte, SOLACE_FORTE_CONFIG)) {
          current.forteEmpoweredTurnsLeft = solaceUltimateDoubleTurns(current.solaceConstellation) + 1; // +1 compensates for the same-round decrement
          current.attunementDoubleTurnsLeft = 0;
          current.solaceForte = resetForte();
          moveLine = `${current.name} — ⚡ **Empowered Convergence!** Team healed (${healSummary}), debuffs cleansed, ` +
            `**all 3 Attunement Modes empowered for ${solaceUltimateDoubleTurns(current.solaceConstellation)} turns!**`;
        } else {
          current.attunementDoubleTurnsLeft = solaceUltimateDoubleTurns(current.solaceConstellation) + 1; // +1 compensates for the same-round decrement
          current.forteEmpoweredTurnsLeft = 0;
          moveLine = `${current.name} — ⚡ **Convergence!** Team healed (${healSummary}), debuffs cleansed, ` +
            `**${current.attunement.mode ?? "no"} mode doubled for ${solaceUltimateDoubleTurns(current.solaceConstellation)} turns!**`;
        }
      } else if (raid.isDevGuild && current.activeUnit === "ally" && current.activeAllyCharacterId === "kaelith" && current.allyKit && btn.customId === "raid_ultimate") {
        const kState = current.allyMechanicState as KaelithMechanicState;
        const stacksConsumed = kState.stacks;

        const ultDamageMult = current.solaceConstellation >= 6
          ? stacksConsumed * (KAELITH_PER_STACK_ULT_BONUS * 1.6)
          : kaelithUltimateBaseMult(current.solaceUltimateLevel) + stacksConsumed * KAELITH_PER_STACK_ULT_BONUS;

        const result = current.allyKit.onUltimate(
          { playerHp: current.hp, playerHpMax: current.hpMax, allyHp: current.allyHp, allyHpMax: current.allyHpMax, turn: raid.turn, isShattered: raid.isShattered, mechanicState: kState },
          { basicLevel: current.solaceBasicLevel, skillLevel: current.solaceSkillLevel, ultimateLevel: current.solaceUltimateLevel, introLevel: current.solaceIntroLevel, forteLevel: current.solaceForteLevel },
          current.solaceConstellation,
        );
        current.allyMechanicState = result.newMechanicState;

        const r = calcPlayerDamage(activeAtk * havocAtkMult * ultDamageMult, defVal, 1.0, activeCritDmg, 1.0, isWeak, raid.isShattered);
        const base = Math.floor(r.damage * (1 + activeBonuses.elemDmgBonus + extraElemBonus) * radiantDmgMult);
        damage = base; isCrit = true; moveType = "ULT"; vibFrac = 0.8;
        moveLine = `${current.name} — 🌑 ${result.moveLabel}`;

        if (result.healResult.actions.length > 0) {
          const healResult = resolveIntroOutroEffect(result.healResult, { hp: current.allyHp, hpMax: current.allyHpMax }, activeBonuses.healingBonus);
          const hpBefore = current.allyHp;
          current.allyHp = Math.min(current.allyHpMax, current.allyHp + healResult.hpDelta);
          recordDirectHeal(current.combatStats, hpBefore, current.allyHp);
        }
        if (result.resetsConcertoEnergy) { current.concertoEnergy = 0; convergenceUsedThisTurn = true; }
      } else if (raid.isDevGuild && current.activeUnit === "ally" && current.activeAllyCharacterId === "vesper" && current.allyKit && btn.customId === "raid_ultimate") {
        const vState = current.allyMechanicState as VesperMechanicState;
        const consumedMark = vState.markPresent;
        const energyPct = Math.min(100, current.energy) / 100;
        const markBonus = consumedMark ? 0.8 : 0;
        const c6Bonus = current.solaceConstellation >= 6 ? vState.dischargesSinceUltimate * 0.15 : 0;
        const c3Bonus = current.solaceConstellation >= 3 ? energyPct * 0.5 : 0;
        const ultDamageMult = vesperUltimateBaseMult(current.solaceUltimateLevel) + markBonus + c6Bonus + c3Bonus;

        const result = current.allyKit.onUltimate(
          { playerHp: current.hp, playerHpMax: current.hpMax, allyHp: current.allyHp, allyHpMax: current.allyHpMax, turn: raid.turn, isShattered: raid.isShattered, mechanicState: vState, playerEnergy: current.energy, playerEnergyMax: 100 },
          { basicLevel: current.solaceBasicLevel, skillLevel: current.solaceSkillLevel, ultimateLevel: current.solaceUltimateLevel, introLevel: current.solaceIntroLevel, forteLevel: current.solaceForteLevel },
          current.solaceConstellation,
        );
        current.allyMechanicState = result.newMechanicState;

        const r = calcPlayerDamage(activeAtk * havocAtkMult * ultDamageMult, defVal, 1.0, activeCritDmg, 1.0, isWeak, raid.isShattered);
        const base = Math.floor(r.damage * (1 + activeBonuses.elemDmgBonus + extraElemBonus) * radiantDmgMult);
        damage = base; isCrit = true; moveType = "ULT"; vibFrac = 0.8;
        moveLine = `${current.name} — ⚡ ${result.moveLabel}`;
      } else if (raid.isDevGuild && current.activeUnit === "ally" && current.activeAllyCharacterId === "rilo" && current.allyKit && btn.customId === "raid_ultimate") {
        const rState = current.allyMechanicState as RiloMechanicState;
        const result = current.allyKit.onUltimate(
          { playerHp: current.hp, playerHpMax: current.hpMax, allyHp: current.allyHp, allyHpMax: current.allyHpMax, turn: raid.turn, isShattered: raid.isShattered, mechanicState: rState },
          { basicLevel: current.solaceBasicLevel, skillLevel: current.solaceSkillLevel, ultimateLevel: current.solaceUltimateLevel, introLevel: current.solaceIntroLevel, forteLevel: current.solaceForteLevel },
          current.solaceConstellation,
        );
        const maxShield = riloMaxShield(current.solaceConstellation);
        const c6DoubleHit = current.solaceConstellation >= 6 && rState.shield >= maxShield;
        const hits = c6DoubleHit ? 2 : 1;

        const perHit = calcPlayerDamage(activeAtk, defVal, 1.0, activeCritDmg, riloUltimateBaseMult(current.solaceUltimateLevel) / hits, isWeak, raid.isShattered);
        const perHitDmg = Math.floor(perHit.damage * (1 + activeBonuses.elemDmgBonus + extraElemBonus) * radiantDmgMult);
        const totalDmg = perHitDmg * hits;

        const c4Bonus = riloUltimateShieldFromDamage(totalDmg, current.solaceConstellation);
        current.allyMechanicState = {
          ...(result.newMechanicState as RiloMechanicState),
          shield: Math.min(maxShield, (result.newMechanicState as RiloMechanicState).shield + c4Bonus),
        };

        if (hits > 1) {
          const hitLines = Array.from({ length: hits }, (_, i) => `Hit ${i + 1}: ${perHitDmg} dmg`).join("\n");
          damage = totalDmg;
          moveLine = `${current.name} — 🛡️ ${result.moveLabel}\n${hitLines}\n**Total: ${damage} DMG**`;
        } else {
          damage = totalDmg;
          moveLine = `${current.name} — 🛡️ ${result.moveLabel} — ${damage} DMG`;
        }
        isCrit = true; moveType = "ULT"; vibFrac = 0.8;

        if (result.healResult.actions.length > 0) {
          current.playerDebuffs = cleanseDebuffs(current.playerDebuffs, 1);
        }
      } else if (raid.isDevGuild && current.activeUnit === "ally" && current.activeAllyCharacterId === "rhoven" && current.allyKit && btn.customId === "raid_ultimate") {
        const rhState = current.allyMechanicState as RhovenMechanicState;
        const weaken = rhovenUltimateWeaken(rhState, current.solaceConstellation);

        const result = current.allyKit.onUltimate(
          { playerHp: current.hp, playerHpMax: current.hpMax, allyHp: current.allyHp, allyHpMax: current.allyHpMax, turn: raid.turn, isShattered: raid.isShattered, mechanicState: rhState },
          { basicLevel: current.solaceBasicLevel, skillLevel: current.solaceSkillLevel, ultimateLevel: current.solaceUltimateLevel, introLevel: current.solaceIntroLevel, forteLevel: current.solaceForteLevel },
          current.solaceConstellation,
        );

        const perHit = calcPlayerDamage(activeAtk, defVal, 1.0, activeCritDmg, rhovenUltimateBaseMult(current.solaceUltimateLevel) * weaken.bonusDamageMult, isWeak, raid.isShattered);
        damage = Math.floor(perHit.damage * (1 + activeBonuses.elemDmgBonus + extraElemBonus) * radiantDmgMult);
        moveLine = `${current.name} — 🌪️ ${result.moveLabel} — ${damage} DMG`;
        isCrit = true; moveType = "ULT"; vibFrac = 0.8;

        current.allyMechanicState = current.solaceConstellation >= 4
          ? { ...(result.newMechanicState as RhovenMechanicState), tempoStacks: 1 }
          : result.newMechanicState;

        raid.bossWeakenTurnsLeft = weaken.weakenTurns;
        raid.bossWeakenPct = weaken.weakenPct;
        moveLine += `\n◇ The boss is left **WEAKENED** *(-${Math.round(weaken.weakenPct * 100)}% ATK, ${weaken.weakenTurns} turns)*`;

        if (result.resetsConcertoEnergy) { current.concertoEnergy = 0; convergenceUsedThisTurn = true; }
      } else if (raid.isDevGuild && current.activeUnit === "ally" && current.activeAllyCharacterId === "bren" && current.allyKit && btn.customId === "raid_ultimate") {
        const brState = current.allyMechanicState as BrenMechanicState;
        const result = current.allyKit.onUltimate(
          { playerHp: current.hp, playerHpMax: current.hpMax, allyHp: current.allyHp, allyHpMax: current.allyHpMax, turn: raid.turn, isShattered: raid.isShattered, mechanicState: brState },
          { basicLevel: current.solaceBasicLevel, skillLevel: current.solaceSkillLevel, ultimateLevel: current.solaceUltimateLevel, introLevel: current.solaceIntroLevel, forteLevel: current.solaceForteLevel },
          current.solaceConstellation,
        ) as BrenUltimateResult;
        current.allyMechanicState = result.newMechanicState;

        const perHit = calcPlayerDamage(activeAtk, defVal, 1.0, activeCritDmg, result.damageMult, isWeak, raid.isShattered);
        damage = Math.floor(perHit.damage * (1 + activeBonuses.elemDmgBonus + extraElemBonus) * radiantDmgMult);
        moveLine = `${current.name} — 🩸 ${result.moveLabel} — ${damage} DMG${result.hpCost > 0 ? ` (spent ${result.hpCost} HP)` : ""}`;
        isCrit = true; moveType = "ULT"; vibFrac = 0.8;

        current.allyHp = Math.max(1, current.allyHp - result.hpCost);
        if (result.healResult.actions.length > 0) {
          const healResult = resolveIntroOutroEffect(result.healResult, { hp: current.allyHp, hpMax: current.allyHpMax }, activeBonuses.healingBonus);
          const healed = Math.min(current.allyHpMax, current.allyHp + healResult.hpDelta) - current.allyHp;
          const hpBefore = current.allyHp;
          current.allyHp = Math.min(current.allyHpMax, current.allyHp + healResult.hpDelta);
          recordDirectHeal(current.combatStats, hpBefore, current.allyHp);
          if (healed > 0) moveLine += `\n🩸 +${healed} HP (Last Man Standing)`;
        }

        if (current.solaceConstellation >= 5) { current.brenLingerTurnsLeft = BREN_C5_LINGER_TURNS + 1; current.brenLingerBonus = BREN_C5_LINGER_BONUS; }
        if (result.resetsConcertoEnergy) { current.concertoEnergy = 0; convergenceUsedThisTurn = true; }
      } else if (raid.isDevGuild && current.activeUnit === "ally" && current.activeAllyCharacterId === "feyra" && current.allyKit && btn.customId === "raid_ultimate") {
        const feState = current.allyMechanicState as FeyraMechanicState;
        const result = current.allyKit.onUltimate(
          { playerHp: current.hp, playerHpMax: current.hpMax, allyHp: current.allyHp, allyHpMax: current.allyHpMax, turn: raid.turn, isShattered: raid.isShattered, mechanicState: feState },
          { basicLevel: current.solaceBasicLevel, skillLevel: current.solaceSkillLevel, ultimateLevel: current.solaceUltimateLevel, introLevel: current.solaceIntroLevel, forteLevel: current.solaceForteLevel },
          current.solaceConstellation,
        ) as FeyraUltimateResult;
        current.allyMechanicState = result.newMechanicState;

        const perHit = calcPlayerDamage(activeAtk, defVal, 1.0, activeCritDmg, result.damageMult, isWeak, raid.isShattered);
        damage = Math.floor(perHit.damage * (1 + activeBonuses.elemDmgBonus + extraElemBonus) * radiantDmgMult);
        moveLine = `${current.name} — ❄️ ${result.moveLabel} — ${damage} DMG`;
        isCrit = true; moveType = "ULT"; vibFrac = 0.8;

        const weaken = feyraWeaken(current.solaceConstellation);
        raid.feyraBossWeakenTurnsLeft = weaken.weakenTurns;
        raid.feyraBossWeakenPct = weaken.weakenPct;
        moveLine += `\n◇ The boss is left **WEAKENED** *(-${Math.round(weaken.weakenPct * 100)}% ATK, ${weaken.weakenTurns} turns)*`;

        if (result.healResult.actions.length > 0) {
          current.playerDebuffs = cleanseDebuffs(current.playerDebuffs, 1);
        }
        if (result.resetsConcertoEnergy) { current.concertoEnergy = 0; convergenceUsedThisTurn = true; }
      } else if (btn.customId === "raid_echoskill" && activeBonuses.echoSkill) {
        const def = activeBonuses.echoSkill;
        const echoCrit = forcedCritActive || def.kind === "GUARANTEED_CRIT" || Math.random() < aCrit;
        isCrit = echoCrit; moveType = "SKILL"; vibFrac = 0.5;
        const smolderMult = mySetId === "SMOLDERING_SOVEREIGN" ? smolderingSovereignOnAction(current.namedState) : 1;
        const r = calcPlayerDamage(current.atk * smolderMult * havocAtkMult, defVal, echoCrit ? 1 : 0, current.critDmg, echoSkillBaseMult(), isWeak, raid.isShattered);
        let base = Math.floor(r.damage * (1 + activeBonuses.elemDmgBonus + extraElemBonus) * radiantDmgMult);

        const result = applyEchoSkill(def, {
          atk: current.atk, enemyHp: raid.bossHp, enemyHpMax: raid.bossHpMax,
          playerHp: current.hp, playerHpMax: current.hpMax,
          playerEnergy: current.energy, turn: raid.turn, bossVibMax: raid.bossVibMax, crit: echoCrit,
        });
        base = Math.floor(base * result.dmgMult);
        if (result.doubleHit) base *= 2;
        if (result.noDamage) base = 0;

        let namedTriggerTag = "";
        if (def.kind === "NAMED_SET_TRIGGER" && mySetId === def.setId) {
          switch (def.setId) {
            case "SMOLDERING_SOVEREIGN":
              current.namedState.fusionAtkStacks = 4; current.namedState.fusionSkillDoubleArmed = true;
              namedTriggerTag = "ATK stacks maxed!";
              break;
            case "FROSTVEIL_BASTION": {
              // 4pc, instant: no real "incoming hit" to counter here, so this
              // drains the boss's vib bar directly (bypasses the 30% proc
              // chance and the "on being hit" requirement).
              const instantVibDrain = Math.floor(raid.bossVibMax * 0.20);
              setRaidVibration(raid, current, raid.bossVib - instantVibDrain);
              let tag = `Counter-Frost! -${instantVibDrain} vib`;
              if (!current.namedState.glacioShieldUsed) {
                current.namedState.glacioShieldUsed = true;
                const shieldAmt = Math.floor(current.hpMax * 0.28);
                const hpBefore = current.hp;
                current.hp = Math.min(current.hpMax, current.hp + shieldAmt);
                recordDirectHeal(current.combatStats, hpBefore, current.hp);
                current.glacioShieldTurnsLeft = 5; current.glacioShieldElemBonus = 0.22;
                tag += ` · +${shieldAmt} HP shield!`;
              }
              namedTriggerTag = tag;
              break;
            }
            case "STORMCALLERS_OATH": {
              // 4pc, instant: same bonus as the natural after-Ultimate proc.
              const surge = stormcallersOathOnUltimate();
              current.energy = Math.min(100, current.energy + surge.bonusEnergy);
              current.stormBuffTurnsLeft = surge.turnsLeft + 1;
              current.stormBuffCritBonus = surge.critRateBonus;
              current.namedState.electroThunderboltArmed = true;
              namedTriggerTag = `+${surge.bonusEnergy} Energy, +${Math.round(surge.critRateBonus * 100)}% Crit Rate! Thunderbolt armed!`;
              break;
            }
            case "WINDSTRIDERS_LEGACY":
              current.namedState.aeroWindstacks = 6;
              namedTriggerTag = "Windstacks maxed!";
              break;
            case "VOIDBORN_REMNANT": {
              // 4pc, instant: this hit itself deals the Shatter bonus DMG/heal,
              // as if it had just Shattered the enemy.
              const remnant  = voidbornRemnantOnShatter();
              const bonusDmg = Math.floor(current.atk * remnant.bonusMult);
                raid.bossHp    = Math.max(0, raid.bossHp - bonusDmg);
              const healAmt  = Math.floor(current.hpMax * remnant.healPct);
                const hpBefore = current.hp;
              current.hp     = Math.min(current.hpMax, current.hp + healAmt);
                recordDirectHeal(current.combatStats, hpBefore, current.hp);
              let tag = `+${bonusDmg} Shatter DMG! +${healAmt} HP`;
              if (!current.namedState.havocFrenzyUsed) {
                current.namedState.havocFrenzyUsed = true;
                current.namedState.havocFrenzyTurnsLeft = 4;
                current.havocFrenzyAtkMult = 1.25; current.havocFrenzyLifesteal = 0.15; current.havocFrenzyDefIgnore = 0.20;
                tag += " · Frenzy triggered!";
              }
              namedTriggerTag = tag;
              break;
            }
            case "RADIANT_CONVERGENCE":
              current.namedState.spectroHealStacks = 5;
              namedTriggerTag = "Heal-stacks maxed!";
              break;
          }
        }

        const ign = result.noDamage ? { dmg: 0, tag: "" } : elemIgniteProc(activeBonuses.elementPassive, current.atk);
        damage = base + ign.dmg;
        moveLine = `${current.name} — 🌀 ${def.name}${echoCrit ? " **(CRIT)**" : ""}${isWeak ? " **(WEAK)**" : ""}`;
        if (namedTriggerTag) moveLine += `\n✦ ${namedTriggerTag}`;
        if (ign.tag) moveLine += `  ✦${ign.tag}`;

        const echoEnGain = ENERGY_PER_TURN + Math.floor(activeBonuses.spdFlat / 20) + elemDischargeEnergy(activeBonuses.elementPassive, echoCrit) + result.bonusEnergy;
        current.echoSkillCd = (result.resetCdOnCrit && echoCrit) ? 0 : 4;
        current.energy = result.setEnergyFull ? 100 : Math.min(100, current.energy + echoEnGain);
        if (result.healHp > 0) {
          // Party-wide: the acting unit is the source of the heal, so its
          // Healing Bonus scales the same outgoing heal for every target.
          const healLines: string[] = [];
          for (const p of raid.participants) {
            if (p.isDefeated) continue;
            const scaledHeal = scaleOutgoingHealing(result.healHp, activeBonuses.healingBonus);
            if (positionValue(p.roster, p.activePosition) === "self") {
              const hpBefore = p.hp;
              p.hp = Math.min(p.hpMax, p.hp + scaledHeal);
              recordDirectHeal(p.combatStats, hpBefore, p.hp);
              healLines.push(`${p.name} +${scaledHeal}`);
            } else {
              const b = p.allyBundles[p.activePosition];
              if (b) {
                const hpBefore = b.hp;
                b.hp = Math.min(b.hpMax, b.hp + scaledHeal);
                recordDirectHeal(p.combatStats, hpBefore, b.hp);
                healLines.push(`${p.name}'s ${b.kit.label} +${scaledHeal}`);
              }
            }
          }
          if (healLines.length > 0) moveLine += `\n💚 Party heal: ${healLines.join("  ·  ")}`;
        }
        if (result.armsNextCrit) current.nextCritArmed = true;
        if (result.defShredTurns > 0) {
          raid.bossDefShredTurnsLeft = result.defShredTurns + 1;
          raid.bossDefShredPct = result.defShredPct;
        }
        if (!result.noDamage) {
          setRaidVibration(raid, current, raid.bossVib - result.extraVibDrain); // vibFrac-based drain applied below by the shared block
        }
      }
      const echoFlatLifesteal = (btn.customId === "raid_echoskill" && activeBonuses.echoSkill?.kind === "FLAT_LIFESTEAL")
        ? activeBonuses.echoSkill.pct : 0;
      if (radiantTurnHealAmount > 0) moveLine += `\n✨ Radiant Convergence — turn-heal +${radiantTurnHealAmount} HP!`;

      // Apply ability effects and element hooks (attack moves only)
      if (btn.customId !== "raid_retreat") {
        const ar = applyAbilityAttack(current.bonuses, damage, isCrit, {
          moveType, currentHp: current.hp, maxHp: current.hpMax,
          enemyHpPct: bossHpPct, turn: raid.turn, isFirstAction: current.firstAction,
        });
        damage = ar.dmg;
        if (ar.tag) moveLine += `  ✦${ar.tag}`;
        moveLine += ` — **${damage.toLocaleString()} DMG**`;
        const hpBeforeLifesteal = current.hp;
        const hpAfterLifesteal = applyLifesteal(activeBonuses.lifesteal + havocLifesteal + echoFlatLifesteal, damage, current.hp, current.hpMax);
        recordLifesteal(current.combatStats, hpBeforeLifesteal, hpAfterLifesteal);
        current.hp        = Math.min(current.hpMax, hpAfterLifesteal + ar.healHp);
        recordDirectHeal(current.combatStats, hpAfterLifesteal, current.hp);
        current.energy    = Math.min(100, current.energy + ar.bonusEnergy);
        current.firstAction = false;
        setRaidVibration(raid, current, raid.bossVib - Math.floor(damage * vibFrac * vibMult));

        if (raid.bossVib <= 0 && !raid.isShattered) {
          raid.isShattered  = true;
          raid.shatterLeft  = 2;
          recordShatter(current.combatStats);
          moveLine += "\n✦ **SHATTER!** Boss stunned — next 2 attacks guaranteed CRIT!";
          const voidHeal = elemVoidSurgeHeal(activeBonuses.elementPassive, current.hpMax);
          if (voidHeal > 0) {
            const hpBefore = current.hp;
            current.hp = Math.min(current.hpMax, current.hp + voidHeal);
            recordDirectHeal(current.combatStats, hpBefore, current.hp);
            moveLine  += `\n✦ **${current.name}'s Void Surge** — +${voidHeal} HP!`;
          }
          if (mySetId === "VOIDBORN_REMNANT") {
            const remnant  = voidbornRemnantOnShatter();
            const bonusDmg = Math.floor(current.atk * remnant.bonusMult);
            raid.bossHp    = Math.max(0, raid.bossHp - bonusDmg);
            const healAmt  = Math.floor(current.hpMax * remnant.healPct);
            const hpBefore = current.hp;
            current.hp     = Math.min(current.hpMax, current.hp + healAmt);
            recordDirectHeal(current.combatStats, hpBefore, current.hp);
            moveLine += `\n🌑 **${current.name}'s Voidborn Rupture** — +${bonusDmg} bonus DMG, +${healAmt} HP!`;
          }
        }
      }

      // Concerto Energy builds from combat actions, never from swapping —
      // and Convergence itself must not refund energy on the same turn it
      // spends the bar (see convergenceUsedThisTurn declaration above).
      const CONCERTO_GAIN_BY_MOVE: Record<string, number> = {
        raid_basic: 10, raid_skill: 20, raid_echoskill: 20, raid_ultimate: 35,
      };
      if (raid.isDevGuild && !convergenceUsedThisTurn) {
        let concertoGain = CONCERTO_GAIN_BY_MOVE[btn.customId] ?? 0;
        if (concertoGain > 0 && current.activeUnit === "ally" && current.allySolaceStats?.hasWellspring) concertoGain += getWellspringBaseEnergyBonus(current.allySolaceStats.wellspringRefinement);
        if (concertoGain > 0) current.concertoEnergy = addConcertoEnergy(current.concertoEnergy, concertoGain);
      }

      if (alphaOptions && Math.random() < alphaOptions.evasionChance) {
        damage = 0;
        moveLine += `\n◇ **${boss.name}** evades the strike!`;
      }

      if (alphaOptions && raid.bossShieldHp > 0 && damage > 0) {
        const absorbed = Math.min(raid.bossShieldHp, damage);
        raid.bossShieldHp -= absorbed;
        damage -= absorbed;
        moveLine += `\n🛡 **${boss.name}**'s shield absorbs ${absorbed} damage!`;
      }

      raid.bossHp       = Math.max(0, raid.bossHp - damage);
      const effectiveDamage = recordDamageDone(current.combatStats, bossHpBeforeAction, raid.bossHp);
      current.dmgDealt += effectiveDamage;

      // Victory
      if (raid.bossHp <= 0) {
        await battleMsg.edit({ embeds: [raidEmbed(raid, boss, moveLine)], components: [] });
        await finishRaid(true);
        return;
      }

      if (alphaOptions && raid.alphaRound) {
        raid.alphaRound = recordAlphaAction(raid.alphaRound, raid.participants, current.userId);
        if (!raid.alphaRound.roundComplete) {
          // Preserve the existing per-player energy/cooldown progression while
          // deferring only the boss response until every living player acts.
          current.energy = Math.min(100, current.energy + 15);
          finishPlayerActionState(raid, current, forcedCritActive, isSwapAction);
          raid.turn++;
          raid.currentIdx = raid.alphaRound.currentIndex;
          const nextP = raid.participants[raid.currentIdx];
          const newMsg = await thread.send({
            embeds: [raidEmbed(raid, boss, moveLine)],
            components: nextP ? buildRaidButtons(nextP, raid.isDevGuild) : [],
          });
          await battleMsg.edit({ components: [] }).catch(() => {});
          battleMsg = newMsg;
          runRaidTurn();
          return;
        }
      }

      await resolveBossCounter(current, moveLine, forcedCritActive, isSwapAction);
    };

    const onError = (err: unknown) => {
      console.error("[Raid] turn failed:", err);
      return abandonRaid("☄️  Something went wrong and this raid had to end. You can start a new one right away.");
    };
    collector.on("collect", (btn: any) => { takeAction(btn).catch(onError); });

    const turnEnded = async (reason: string) => {
      if (fightWasDeleted(reason)) { await abandonRaid("☄️  The raid's battle message was deleted, so the raid has ended."); return; }
      if (reason !== "time" || activeRaids.get(channelId) !== raid) return;
      raid.skippedTurns = (raid.skippedTurns ?? 0) + 1;
      if (raidIsAbandoned(raid.skippedTurns, raid.participants.filter(p => !p.isDefeated).length)) {
        await abandonRaid("☄️  Everyone has been away, so the raid has ended. No rewards were lost. Start a new one with `/raid start`.");
        return;
      }
      const skip  = `⏱ ${current.name} took too long — turn skipped.`;

      if (alphaOptions && raid.alphaRound) {
        current.skillCd = Math.max(0, current.skillCd - 1);
        raid.alphaRound = recordAlphaAction(raid.alphaRound, raid.participants, current.userId);
        if (!raid.alphaRound.roundComplete) {
          raid.turn++;
          raid.currentIdx = raid.alphaRound.currentIndex;
          const nextP = raid.participants[raid.currentIdx];
          const newMsg = await thread.send({
            embeds: [raidEmbed(raid, boss, skip)],
            components: nextP ? buildRaidButtons(nextP, raid.isDevGuild) : [],
          });
          await battleMsg.edit({ components: [] }).catch(() => {});
          battleMsg = newMsg;
          runRaidTurn();
          return;
        }

        await resolveBossCounter(current, skip, false, false);
        return;
      }

      current.skillCd = Math.max(0, current.skillCd - 1);
      nextParticipant(raid); // actually pass the turn on; without this an away player blocked everyone
      const nextP = raid.participants[raid.currentIdx];
      raid.turn++;
      const newMsg = await thread.send({
        embeds:     [raidEmbed(raid, boss, skip)],
        components: nextP ? buildRaidButtons(nextP, raid.isDevGuild) : [],
      });
      await battleMsg.edit({ components: [] }).catch(() => {});
      battleMsg = newMsg;
      runRaidTurn();
    };
    collector.on("end", (_, reason) => { turnEnded(reason).catch(onError); });
  };

  runRaidTurn();
}
