import { describe, expect, it } from "vitest";
import { questionScope } from "../src/agents/question-scope";
import { compilePlot } from "../src/writer/compile";
import { lighthousePeople, lighthouseSkeleton } from "../src/writer/fixtures/lighthouse";

const built = compilePlot("lighthouse", lighthouseSkeleton, lighthousePeople);
if (!built.ok) throw new Error(built.problems.join("; "));
const c = built.case;
const someone = c.suspects[0]!;

describe("whether a typed question is about the case", () => {
  it("is about the case when it asks where, when, who or why, in either language", () => {
    for (const q of [
      "出事的时候，大概十点二十，你人在哪儿？",
      "Where were you at 22:20?",
      "where were you at ten past ten",
      "Who did you see on the stairs?",
      "Why would anyone want him dead?",
      "那晚你听到什么动静了吗？",
      "你和死者之间有什么过节？",
      "10点20分你在干什么？",
    ])
      expect(questionScope(c, q), q).toBe("case");
  });

  it("is about the case when it names a person, a place or the means of this case", () => {
    expect(questionScope(c, `Tell me about ${someone.name.en.split(" ").at(-1)}'s temper.`)).toBe("case");
    expect(questionScope(c, `你觉得${someone.name.zh}这个人怎么样？`)).toBe("case");
    expect(questionScope(c, `你觉得${someone.name.zh.slice(1)}这个人怎么样？`)).toBe("case");
    expect(questionScope(c, `${c.locations[0]!.name.zh}平常谁去？`)).toBe("case");
    expect(questionScope(c, `Do you like the ${c.locations[0]!.name.en.toLowerCase()}?`)).toBe("case");
    expect(questionScope(c, `${c.means[0]!.name.zh}在谁手上？`)).toBe("case");
    expect(questionScope(c, `Tell me about ${c.victim.name.en}.`)).toBe("case");
  });

  it("is off the case when it touches none of that", () => {
    for (const q of ["你喜欢吃什么菜？", "What's your favourite song?", "今天天气不错吧", "How old are you?", "你的答案是什么"]) expect(questionScope(c, q), q).toBe("off-case");
  });

  it("does not take a bare title for a name", () => {
    // 何先生 is the victim; "先生" alone names nobody.
    expect(c.victim.name.zh.endsWith("先生") ? questionScope(c, "先生您好") : "off-case").toBe("off-case");
  });
});
