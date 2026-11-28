import { hearsWord, mentions, nameForms, ownPlaceWords, type Names } from "../agents/line-guard";

/**
 * Names the line guard cannot keep apart, or cannot see.
 *
 * The guard works on words. It hears a person in any word of their English name and in any
 * two characters of their Chinese one. So a roster is only safe when no word names two
 * things, no name is an everyday word, and nobody's role or manner names another person.
 * These checks use the guard's own rules, so they cannot disagree with it.
 *
 * One word may be shared, and only between rooms: "room". A "Boiler Room" and a "Luggage
 * Room" are told apart by their other word, and the guard asks a line for that word (see
 * `ownPlaceWords`). Without this a writer bends names to keep "room" out of all but one of
 * them: "Furnacehall", or a room called just "Boiler".
 *
 * The exemption is for that literal word in both names, and for nothing the guard merely
 * hears as it: "Luggage Rooms" beside "Boiler Room" is refused, as any two names that share
 * a word in different forms are.
 */

/** The words two rooms may both have. Each of the two must still have a word of its own. */
const SHARED_BY_ROOMS = new Set(["room"]);

/** English words that are also names. A suspect called May gets "May I go now?" refused. */
const EVERYDAY = new Set(
  "may will grace mark bill rose art hope joy faith dawn april june august summer autumn frank pat sue guy don rob rich drew chase hunter mason page penny ray rod sandy skip stone wade ward lane hall room hill park lake bell wood field west north south east young old long short white black brown green gray grey king queen prince lord lady major miles max norm bob jack tom dick harry sky rain storm star moon sun son man men boy girl miss low high day night dean earl duke".split(
    " ",
  ),
);

/** What the name checks read: the names, and each person's role and manner. */
export interface Roster extends Names {
  suspects: readonly { id: string; name: { en: string; zh: string }; role: { en: string; zh: string }; persona: { en: string; zh: string } }[];
}

export function nameProblems(c: Roster): string[] {
  const problems: string[] = [];
  const forms = nameForms(c);
  for (const f of forms) {
    if (f.kind !== "suspect") continue;
    if (f.en.length === 0) problems.push(`the guard cannot see the English name "${f.name.en}": no word of it has three letters`);
    if (f.zh.length === 0) problems.push(`the guard cannot see the Chinese name "${f.name.zh}": it needs at least two characters`);
    for (const word of f.en) if (EVERYDAY.has(word)) problems.push(`"${word}" in the name "${f.name.en}" is an everyday word, so ordinary lines would be refused`);
  }
  for (let i = 0; i < forms.length; i++) {
    for (let j = i + 1; j < forms.length; j++) {
      const a = forms[i]!;
      const b = forms[j]!;
      // A means may share a word with a place ("a key to the archive"); the guard allows for that.
      if ((a.kind === "location" && b.kind === "means") || (a.kind === "means" && b.kind === "location")) continue;
      // Two rooms may share "room" when both names have that very word and each has, besides
      // it, a word no other room has. That word is what the guard asks a line for, so the
      // shared one is left out of the comparison.
      const rooms = a.kind === "location" && b.kind === "location";
      const mayShare = (word: string) => rooms && SHARED_BY_ROOMS.has(word) && [a, b].every((f) => f.en.includes(word) && ownPlaceWords(c, f.id).length > 0);
      // Compared the way the guard matches, not word for word: it hears "collin" in "Collins".
      const shared = a.en.find((word) => !mayShare(word) && hearsWord(word, b.name.en)) ?? b.en.find((word) => !mayShare(word) && hearsWord(word, a.name.en));
      if (shared) problems.push(`"${a.name.en}" and "${b.name.en}" share the word "${shared}", so naming one would cover the other`);
      // Chinese: what identifies one must not appear inside the other. For a name written in
      // parts that is each whole part, so 艾德里克 and 乌尔夫里克 may both be in a roster though
      // they share 里克. The guard still hears 里克 as a name: someone else who says it is
      // refused. What it cannot do is tell which of the two was meant, so either of them, or
      // a line about either, may use it. That is the price of admitting transliterated names.
      const inside = a.zhOwn.find((piece) => b.name.zh.includes(piece)) ?? b.zhOwn.find((piece) => a.name.zh.includes(piece));
      if (inside) problems.push(`“${a.name.zh}”和“${b.name.zh}”都含有“${inside}”，说到一个就会被当成也说了另一个`);
    }
  }
  // A role or a manner that names a person puts that person in a suspect's mouth before any
  // question is asked.
  for (const found of namedInRoles(c)) {
    if (found.people.length > 0) problems.push(`the ${found.what} of "${found.who}" names a person (${found.people.join(", ")}): ${found.text}`);
  }
  return problems;
}

/** What each role and manner names from the case: people, and places or the means. */
function namedInRoles(c: Roster): { who: string; what: "role" | "persona"; text: string; people: string[]; other: string[] }[] {
  const personForms = new Set(nameForms(c).filter((f) => f.kind === "suspect").flatMap((f) => [...f.en, ...f.zh]));
  const out: ReturnType<typeof namedInRoles> = [];
  for (const s of c.suspects) {
    for (const [what, text] of [
      ["role", s.role],
      ["persona", s.persona],
    ] as const) {
      const named = mentions(c, `${text.en}\n${text.zh}`).filter((m) => !m.startsWith("time "));
      if (named.length === 0) continue;
      out.push({ who: s.name.en, what, text: `"${text.en}" / “${text.zh}”`, people: named.filter((m) => personForms.has(m)), other: named.filter((m) => !personForms.has(m)) });
    }
  }
  return out;
}

/**
 * Roles and manners that name a room or the means: "Deck Officer" on a boat with a deck.
 * These are allowed. The guard does not treat a role as something the speaker may name for
 * free, so the only cost is that a line repeating such a role is replaced by code's sentence.
 */
export function roleNotes(c: Roster): string[] {
  return namedInRoles(c)
    .filter((found) => found.other.length > 0)
    .map((found) => `the ${found.what} of "${found.who}" names a place or the means (${found.other.join(", ")}): a line that repeats it will be replaced by code's sentence`);
}
