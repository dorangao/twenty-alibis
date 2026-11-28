import { hearsWord, mentions } from "../agents/line-guard";
import { nameProblems, type Roster } from "./names";
import { plotIds, type Skeleton, type SkeletonBrief } from "./plot";

/**
 * What can be known to be wrong with a skeleton before the second request is spent on it.
 *
 * The second request costs money and cannot fix the first: a room nobody can reach, a
 * roster the line guard cannot tell apart, the wrong number of people, or a reason for
 * nobody having seen the act that points at a suspect or a room will sink the case whatever
 * the plot is. So these are checked first, and a bad skeleton ends the attempt after one
 * request.
 */

/** Which rooms open onto which. A door works both ways, whichever room lists it. */
export function resolveDoors(skeleton: Skeleton): { doors: Map<string, Set<string>>; problems: string[] } {
  const ids = plotIds(skeleton);
  const problems: string[] = [];
  const roomByName = new Map(skeleton.rooms.map((r, i) => [r.name.en.trim().toLowerCase(), ids.rooms[i]!]));
  if (roomByName.size !== skeleton.rooms.length) problems.push("two rooms have the same English name");
  const doors = new Map<string, Set<string>>(ids.rooms.map((r) => [r, new Set<string>()]));
  skeleton.rooms.forEach((room, i) => {
    for (const name of room.doors) {
      const other = roomByName.get(name.trim().toLowerCase());
      if (!other) problems.push(`room "${room.name.en}" lists a door to "${name}", which is not a room`);
      else if (other !== ids.rooms[i]) {
        doors.get(ids.rooms[i]!)!.add(other);
        doors.get(other)!.add(ids.rooms[i]!);
      }
    }
  });
  return { doors, problems };
}

/** The skeleton as the name checks read it, under the ids the compiled case will use. */
export function skeletonRoster(skeleton: Skeleton): Roster {
  const ids = plotIds(skeleton);
  return {
    suspects: skeleton.suspects.map((s, i) => ({ id: ids.suspects[i]!, name: s.name, role: s.role, persona: s.persona })),
    locations: skeleton.rooms.map((r, i) => ({ id: ids.rooms[i]!, name: r.name })),
    means: [{ id: "m-01", name: skeleton.means }],
    slots: skeleton.slots,
  };
}

/**
 * What is wrong with the reason nobody saw the act (`victim.unseen`).
 *
 * The reason is written before the culprit and the room are chosen, and the briefing shows
 * it to the player as a fact. So it may not point at a suspect, by name or by the role the
 * roster gives them: code holds no fact that would make that true, and a role held by one
 * person names that person. It may not name a room: the death may happen in another. It may
 * not give a time: the death has its own.
 *
 * What code recognizes, and no more than this:
 *  - a suspect's name, the way the line guard hears one: any word of the English name, any
 *    two characters in a row of the Chinese one;
 *  - a role or a room by its whole name as listed, in either language, wherever it stands
 *    ("Gallery" inside a Chinese sentence counts). Not word by word: "nobody in the room
 *    could see" must not count as naming the "Lamp room". An ordinary word that is also a
 *    whole room name ("the passage of light", with a room called "Passage") is refused; that
 *    costs a rewrite now and then and is the safe side;
 *  - a time in the forms the line guard reads (22:20, nine o'clock, half past nine, noon,
 *    midnight, 九点, 半夜), and "one" as an hour when the half of the day is said with it
 *    ("at one in the morning", 凌晨一点). "At one point" is not a time.
 *
 * The victim's name is allowed: the victim is public, named in the same paragraph, and
 * points at nobody. A reason can still point at someone in words code does not know ("the
 * man with the oil can"). Whether a reason is fair, and whether it is any good, is read by a
 * person before a case is released.
 */
const ONE_AS_AN_HOUR = /\b(?:at|around|about|by|before|after|until|till)\s+one\s+(?:in\s+the\s+(?:morning|afternoon)|at\s+night)\b|(?:凌晨|上午|下午|午后|晚上|夜里|深夜)一[点點](?![点儿])/i;

export function unseenProblems(skeleton: Skeleton): string[] {
  const { unseen } = skeleton.victim;
  const both = `${unseen.en}\n${unseen.zh}`;
  const shown = `"${unseen.en}" / “${unseen.zh}”`;
  /** Is this listed name said whole, in either language, anywhere in the reason? */
  const said = (name: { en: string; zh: string }) => hearsWord(name.en.trim().toLowerCase(), both) || both.includes(name.zh.trim());
  const problems: string[] = [];
  const heard = mentions({ suspects: skeletonRoster(skeleton).suspects, locations: [], means: [], slots: [] }, both);
  const names = heard.filter((m) => !m.startsWith("time "));
  const times = heard.filter((m) => m.startsWith("time ")).map((t) => t.slice(5));
  if (times.length === 0 && ONE_AS_AN_HOUR.test(both)) times.push("1:00");
  if (names.length > 0) problems.push(`the reason nobody saw the act names a suspect (${names.join(", ")}): ${shown}`);
  const roles = [...new Set(skeleton.suspects.filter((s) => said(s.role)).map((s) => s.role.en))];
  if (roles.length > 0) problems.push(`the reason nobody saw the act names a suspect's role (${roles.join(", ")}): ${shown}`);
  const rooms = skeleton.rooms.filter((r) => said(r.name));
  if (rooms.length > 0) problems.push(`the reason nobody saw the act names a room (${rooms.map((r) => r.name.en).join(", ")}), and the room of the death is not chosen yet: ${shown}`);
  if (times.length > 0) problems.push(`the reason nobody saw the act gives a time (${times.join(", ")}): ${shown}`);
  return problems;
}

export function skeletonProblems(skeleton: Skeleton, brief?: SkeletonBrief): string[] {
  const problems: string[] = [];
  const ids = plotIds(skeleton);
  if (brief && skeleton.suspects.length !== brief.suspects) problems.push(`the skeleton has ${skeleton.suspects.length} suspects; ${brief.suspects} were asked for`);
  if (brief && skeleton.rooms.length !== brief.rooms) problems.push(`the skeleton has ${skeleton.rooms.length} rooms; ${brief.rooms} were asked for`);

  const { doors, problems: doorProblems } = resolveDoors(skeleton);
  problems.push(...doorProblems);
  // Every room must be reachable from the first: a room behind no door can hold nobody who moves.
  const reached = new Set<string>([ids.rooms[0]!]);
  for (const queue = [ids.rooms[0]!]; queue.length > 0; ) {
    for (const next of doors.get(queue.shift()!)!) {
      if (!reached.has(next)) {
        reached.add(next);
        queue.push(next);
      }
    }
  }
  skeleton.rooms.forEach((room, i) => {
    if (!reached.has(ids.rooms[i]!)) problems.push(`room "${room.name.en}" cannot be reached from "${skeleton.rooms[0]!.name.en}" through any doors`);
  });

  problems.push(...nameProblems(skeletonRoster(skeleton)));
  problems.push(...unseenProblems(skeleton));
  return problems;
}
