import type { Text } from "../case/schema";

/**
 * Whether a typed question is about the case. Code decides, from the question's words and
 * from what the player's page shows: nothing else of the case is read here, so two games
 * that look the same to the player get the same answer.
 *
 *  - "case": the question names something on the page (a person, a room, a quoted name in a
 *    record, a word from a record or a topic), gives a time, or asks the way one asks about
 *    a death ("where were you", "who went", a motive, a record, an alibi).
 *  - "unclear": only one general question word ("where", "who", "哪里"), as in "where can I
 *    buy pizza?". The page then gives neutral advice and claims nothing.
 *  - "off-case": none of that.
 *
 * It only chooses the hint under a reply that made no statement. It sends nothing and
 * decides nothing in the game.
 */
export type QuestionScope = "case" | "off-case" | "unclear";

/** What the player's page shows, split by kind. */
export interface VisibleText {
  /** Short names: people, roles, the victim, rooms. Matched whole, and by their words. */
  names: Text[];
  /** Sentences: the setting, the cause, records held, statements heard, topic and inspection labels. */
  prose: Text[];
}

/** Words and phrases that ask about a death in any case. Each one is enough. */
const STRONG_EN = new Set([
  "murder", "murdered", "kill", "killed", "killer", "killing", "dead", "death", "died", "body", "victim", "crime", "culprit",
  "weapon", "motive", "motives", "alibi", "evidence", "clue", "clues", "witness", "suspect", "suspects", "record", "records",
  "log", "logs", "register", "access", "owe", "owed", "debt", "revenge", "jealous", "inherit", "inheritance", "quarrel", "argued",
]);
const STRONG_EN_PHRASES = [
  /\bwhere (?:were|was|did|had) (?:you|he|she|they|\w+)\b/,
  /\bwho (?:was|were|went|came|did|saw|had|left|entered)\b/,
  /\b(?:did|do) you (?:see|hear|notice|go)\b/,
  /\bwhat did you (?:see|hear|do|notice)\b/,
  /\b(?:last|that) night\b/,
  /\bo'clock\b/,
];
const STRONG_ZH = [
  "凶", "杀", "死", "尸", "案子", "案件", "命案", "案发", "遇害", "出事", "动机", "不在场", "证据", "线索", "证人", "嫌疑",
  "记录", "登记", "出入", "进出", "欠", "债", "报复", "遗产", "那晚", "昨晚", "当时", "那时", "点钟",
];
/** Someone being somewhere, or seen: 你在哪、他当时在哪儿、看见了谁、谁进过. */
const STRONG_ZH_PHRASES = [/(?:你|他|她|谁|人)[^？?。，,]{0,3}在哪/, /(?:看见|看到|听见|听到)了?(?:谁|什么)/, /谁(?:去|来|进|出|在|拿|有)/];
/** General question words. One alone says little; two together are enough. */
const WEAK_EN = new Set(["where", "when", "who", "why", "time", "night", "tonight", "evening", "saw", "see", "seen", "heard", "hear", "noticed", "happened", "room", "money", "hate"]);
const WEAK_ZH = ["哪里", "哪儿", "在哪", "什么时候", "几点", "时间", "晚上", "今晚", "看见", "看到", "听见", "听到", "注意到", "谁", "为什么", "发生", "房间", "钱", "恨", "吵"];
/** A clock time in either language: 22:20, 10:20pm, 十点二十, 10点. */
const TIME = /\d{1,2}\s*[:：]\s*\d{2}|\d{1,2}\s*(?:am|pm|点)|[零一二两三四五六七八九十]+点/i;

const wordsOf = (text: string): string[] => (text.toLowerCase().match(/[a-z][a-z'’]*/g) ?? []).map((w) => w.replace(/’/g, "'").replace(/'s$/, ""));
const TITLES = new Set(["the", "and", "mr", "mrs", "ms", "dr", "miss"]);
/** Common words of five letters or more that prose on the page uses and that name nothing. */
const PLAIN = new Set([
  "about", "above", "after", "again", "against", "along", "among", "another", "anyone", "anything", "because", "before",
  "being", "below", "between", "could", "every", "everyone", "first", "found", "given", "having", "holds", "itself",
  "never", "nobody", "nothing", "other", "others", "their", "there", "these", "thing", "things", "those", "through",
  "under", "until", "where", "which", "while", "whose", "would", "written", "account", "listed", "someone", "something",
  "still", "think", "times", "today", "night", "evening", "there's", "doesn't", "didn't", "wasn't", "weren't",
]);
/** A name in quotation marks inside a record: “灯室钥匙”, "A key to the lamp room". */
const QUOTED = /[“"「『]([^”"」』]{2,24})[”"」』]/g;

/** The terms the page makes about this case, in both languages. */
function termsOf(visible: VisibleText): { en: Set<string>; zh: string[] } {
  const en = new Set<string>();
  const zh: string[] = [];
  for (const name of visible.names) {
    for (const w of wordsOf(name.en)) if (w.length >= 3 && !TITLES.has(w)) en.add(w);
    if (name.zh.length >= 2) zh.push(name.zh);
    // A Chinese name of three characters is often said without the surname. Not one that is a
    // surname and a title, such as 何先生: "先生" alone names nobody.
    if (/^\p{Script=Han}{3}$/u.test(name.zh) && !/(?:先生|女士|小姐|太太|夫人|师傅)$/.test(name.zh)) zh.push(name.zh.slice(1));
  }
  for (const text of visible.prose) {
    for (const w of wordsOf(text.en)) if (w.length >= 5 && !PLAIN.has(w)) en.add(w);
    for (const m of text.zh.matchAll(QUOTED)) zh.push(m[1]!);
    for (const m of text.en.matchAll(QUOTED)) for (const w of wordsOf(m[1]!)) if (w.length >= 3 && !TITLES.has(w)) en.add(w);
  }
  return { en, zh };
}

export function questionScope(visible: VisibleText, question: string): QuestionScope {
  const q = question.normalize("NFKC");
  const lower = q.toLowerCase().replace(/’/g, "'");
  const words = wordsOf(q);
  const terms = termsOf(visible);
  const strong =
    TIME.test(q) ||
    STRONG_ZH.some((w) => q.includes(w)) ||
    STRONG_ZH_PHRASES.some((p) => p.test(q)) ||
    STRONG_EN_PHRASES.some((p) => p.test(lower)) ||
    terms.zh.some((t) => q.includes(t)) ||
    words.some((w) => STRONG_EN.has(w) || terms.en.has(w));
  if (strong) return "case";
  const weak = new Set([...words.filter((w) => WEAK_EN.has(w)), ...WEAK_ZH.filter((w) => q.includes(w))]);
  // 在哪 is inside 在哪里 and 在哪儿: count the place once.
  if (weak.has("在哪") && (weak.has("哪里") || weak.has("哪儿"))) weak.delete("在哪");
  return weak.size >= 2 ? "case" : weak.size === 1 ? "unclear" : "off-case";
}
