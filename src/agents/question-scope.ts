import type { Case } from "../case/schema";

/**
 * Whether a typed question is about the case at all. Code decides, from the question's words
 * and the case's public briefing only: the names of the people, the victim, the places, the
 * means and the times of interest, and the words anyone uses to ask about a death.
 *
 * It is used only to choose the hint shown under a reply that made no statement, so the
 * player can tell "ask someone else" from "ask about the case". It decides nothing in the
 * game, sends nothing, and reads nothing the player has not been told.
 */
export type QuestionScope = "case" | "off-case";

/** Words that make a question about a death in any case: where, when, who, what was seen, why. English ones match whole words. */
const CASE_WORDS_EN = [
  "murder", "murdered", "kill", "killed", "killer", "killing", "dead", "death", "die", "died", "body", "victim", "crime",
  "culprit", "weapon", "motive", "motives", "reason", "alibi", "where", "when", "time", "night", "tonight", "evening",
  "saw", "see", "seen", "heard", "hear", "noticed", "notice", "who", "why", "happened", "happen", "room", "evidence", "clue",
  "money", "owe", "owed", "debt", "jealous", "revenge", "inherit", "hate", "hated", "quarrel", "argue", "argued", "o'clock",
];
const CASE_WORDS_ZH = [
  "凶", "杀", "死", "尸", "案子", "案件", "命案", "案发", "遇害", "出事", "动机", "理由", "不在场", "在哪", "哪里", "哪儿", "去哪", "什么时候", "几点",
  "时间", "当时", "那时", "那晚", "昨晚", "今晚", "晚上", "看见", "看到", "听见", "听到", "注意到", "谁", "为什么",
  "发生", "房间", "证据", "线索", "钱", "欠", "债", "嫉妒", "报复", "遗产", "恨", "吵", "点钟",
];
/** A clock time in either language: 22:20, 10:20pm, 十点二十, 10点. */
const TIME = /\d{1,2}\s*[:：]\s*\d{2}|\d{1,2}\s*(?:am|pm|点)|[零一二两三四五六七八九十]+点/i;

const words = (text: string): string[] => text.toLowerCase().match(/[a-z][a-z'’]*/g) ?? [];
/** Words too common to mark a name: titles and the like. */
const NOT_A_NAME = new Set(["the", "and", "mr", "mrs", "ms", "dr", "miss"]);

/** The case's own names, as the briefing gives them: whole English words, and Chinese strings. */
function caseNames(c: Case): { en: Set<string>; zh: string[] } {
  const en = new Set<string>();
  const zh: string[] = [];
  const add = (name: { en: string; zh: string }, person = false) => {
    for (const w of words(name.en)) if (w.length >= 3 && !NOT_A_NAME.has(w)) en.add(w);
    zh.push(name.zh);
    // A Chinese name of three characters is often said without the surname. Not one that is a
    // surname and a title, such as 何先生: "先生" alone names nobody.
    if (person && name.zh.length === 3 && !/(?:先生|女士|小姐|太太|夫人|师傅)$/.test(name.zh)) zh.push(name.zh.slice(1));
  };
  for (const s of c.suspects) {
    add(s.name, true);
    add(s.role);
  }
  add(c.victim.name, true);
  for (const l of c.locations) add(l.name);
  for (const m of c.means) add(m.name);
  return { en, zh: zh.filter((x) => x.length >= 2) };
}

export function questionScope(c: Case, question: string): QuestionScope {
  const q = question.normalize("NFKC");
  if (TIME.test(q) || c.slots.some((slot) => q.includes(slot))) return "case";
  if (CASE_WORDS_ZH.some((w) => q.includes(w))) return "case";
  const names = caseNames(c);
  if (names.zh.some((name) => q.includes(name))) return "case";
  const en = new Set(CASE_WORDS_EN);
    return words(q).some((w) => {
    const plain = w.replace(/’/g, "'").replace(/'s$/, "");
    return en.has(plain) || names.en.has(plain);
  })
    ? "case"
    : "off-case";
}
