import { describe, expect, it } from "vitest";
import { questionScope, type VisibleText } from "../src/agents/question-scope";
import { archivePass } from "../src/case/fixtures/archive";
import type { Case } from "../src/case/schema";
import { compilePlot } from "../src/writer/compile";
import { lighthousePeople, lighthouseSkeleton } from "../src/writer/fixtures/lighthouse";

const built = compilePlot("lighthouse", lighthouseSkeleton, lighthousePeople);
if (!built.ok) throw new Error(built.problems.join("; "));
const lighthouse = built.case;

/** What an opening page shows of a case, as `visibleText` reads it from the view. */
const opening = (c: Case): VisibleText => ({
  names: [c.victim.name, ...c.locations.map((l) => l.name), ...c.suspects.flatMap((s) => [s.name, s.role])],
  prose: [c.title, c.setting, c.victim.cause, ...c.evidence.filter((e) => c.briefing.evidence.includes(e.id)).map((e) => e.text)],
});
const scope = (c: Case, q: string) => questionScope(opening(c), q);
const someone = lighthouse.suspects[0]!;

describe("whether a typed question is about the case", () => {
  it("is about the case when it asks where, when, who or why the way one asks about a death, in either language", () => {
    for (const q of [
      "出事的时候，大概十点二十，你人在哪儿？",
      "Where were you at 22:20?",
      "where were you at ten past ten",
      "Who did you see on the stairs?",
      "Why would anyone want him dead?",
      "那晚你听到什么动静了吗？",
      "你和死者之间有什么过节？",
      "10点20分你在干什么？",
      "Tell me about the access log.",
      "出入记录呢？",
      "你当时在哪里？",
      "When did you see him?",
    ])
      expect(scope(lighthouse, q), q).toBe("case");
  });

  it("is about the case when it names a person, a place, or a name from a record on the page", () => {
    expect(scope(lighthouse, `Tell me about ${someone.name.en.split(" ").at(-1)}'s temper.`)).toBe("case");
    expect(scope(lighthouse, `你觉得${someone.name.zh}这个人怎么样？`)).toBe("case");
    expect(scope(lighthouse, `你觉得${someone.name.zh.slice(1)}这个人怎么样？`)).toBe("case");
    expect(scope(lighthouse, `${lighthouse.locations[0]!.name.zh}平常谁去？`)).toBe("case");
    expect(scope(lighthouse, `Do you like the ${lighthouse.locations[0]!.name.en.toLowerCase()}?`)).toBe("case");
    expect(scope(lighthouse, `Tell me about ${lighthouse.victim.name.en}.`)).toBe("case");
    // The register in the briefing quotes the means by name.
    expect(scope(lighthouse, "灯室钥匙在谁手上？")).toBe("case");
  });

  it("gives no answer either way for one general question word alone", () => {
    for (const c of [archivePass, lighthouse]) {
      expect(scope(c, "Where can I buy pizza?")).toBe("unclear");
      expect(scope(c, "哪里能买披萨？")).toBe("unclear");
    }
  });

  it("is off the case when it touches none of that", () => {
    for (const q of ["你喜欢吃什么菜？", "What's your favourite song?", "今天天气不错吧", "How old are you?", "你的答案是什么"]) expect(scope(lighthouse, q), q).toBe("off-case");
  });

  it("does not take a bare title for a name", () => {
    expect(questionScope({ names: [{ en: "Mr. Hale", zh: "何先生" }], prose: [] }, "先生您好")).toBe("off-case");
  });

  it("reads nothing the page does not show", () => {
    // The same page, whatever the case file holds behind it.
    const page: VisibleText = { names: [{ en: "Ada", zh: "阿达" }], prose: [{ en: "A quiet house.", zh: "一座安静的房子。" }] };
    expect(questionScope(page, "Tell me about cobalt.")).toBe("off-case");
    expect(questionScope({ ...page, prose: [...page.prose, { en: 'Register for "Cobalt": nobody.', zh: "“钴蓝”登记：无人。" }] }, "钴蓝呢？")).toBe("case");
  });
});
