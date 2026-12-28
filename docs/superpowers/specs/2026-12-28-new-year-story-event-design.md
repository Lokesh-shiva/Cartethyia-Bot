# New Year story event: "The Last Night of the Year" (approved 2026-12-28)

**Why:** give every player, new or old, a reason to come back over New Year. It also introduces Feyra before Chapter 2.

**Player view:** `/story event`, Dec 31 to Jan 8. Five nodes: fight, lanterns puzzle, choice, bell sequence puzzle, boss.
No World Level or level requirement (only `/start`). Everyone plays as Feyra with fixed stats. One clear per player pays
1,000 Fractonite, 10 Fracture Keys and 20,000 Credits. No weapon, no World Level.

## Approaches considered
- Login bonus on `/daily`: smaller, but the owner preferred a story.
- Making it Chapter 2: rejected, since it would lock out most players and move the level cap.
- **Picked:** a separate event definition that runs on the existing story engine.

## Decisions
- `ChapterDefinition.event` marks an event. Events live in `EVENTS`, never in `CHAPTERS`, so `/story play` and chapter order are unaffected.
- `/story play` and `/story event` each resume only their own runs.
- Fights replace the player's stats, bonuses, element and level with the loaner's, so gear changes nothing.
- The run's HP is Feyra's HP. Losing does not end the run: she recovers and can retry the same node.
- The event opens from a `story_releases` row (chapterId 1000), so deploying the code opens nothing.
- It closes at a fixed time: 2027-01-08 18:30 UTC (midnight IST ending Jan 8). A run already started can still be finished afterwards.
- The choice changes only the ending text.
- Missing art falls back to a plain card; missing icons fall back to Chapter 1's.

**Failure would look like:** rewards paid twice, a new player unable to win, or Chapter 1 behaving differently.
