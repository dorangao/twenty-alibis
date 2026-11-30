# Twenty Alibis · 二十条口供

A bilingual (English / 中文) murder mystery where every suspect is a [Muse Ember](https://dev.meta.ai/docs/muse-ember) agent, and code, not the model, owns the truth.

一款中英双语的推理游戏：每个嫌疑人都是一个 Muse Ember 智能体，而真相由代码掌握，不由模型决定。

> **Status: playable with the model off, on your own machine and on a hosted copy.** You can play a case from the briefing to the reveal in a terminal or in a browser, and watch a replay of a solved game; suspects' statements are then worded by code, and nothing is sent or spent. The hosted copy offers two handwritten cases and a replay of the lighthouse case. Bringing a case of your own works on your own machine only. The parts that use Muse Ember (suspects answering in their own words, the case writer, the self-play detective) exist, are tested with a stand-in provider, and have been run against the real model: in small measured batches, and in a scale run that tried a hundred settings.
>
> **状态：模型关闭时可以玩，在自己的机器上和一个托管的副本上都可以。** 可以在终端或浏览器里把一个案件从简报玩到真相公开，也可以观看一局已破解游戏的回放；此时嫌疑人的陈述由代码写成，不发送任何请求，也不花钱。托管的副本提供两个手写案件，以及灯塔案的一局回放。带上你自己的案件只能在自己的机器上用。用到 Muse Ember 的部分（嫌疑人用自己的话回答、案件写作、自我对局的侦探）已经写好，用替身模型测试过，也用真实模型实测过：既有小批量，也有试写一百个场景的规模运行。

## The idea · 核心思路

**Code owns the truth; Ember only performs it.**

- The hidden truth of a case lives in a JSON file that code validates. A suspect's prompt never contains it.
- A case is released only if a solver can prove, using nothing but actions a player really has, that exactly one suspect fits and everyone else is ruled out.
- Testimony can point you somewhere. Only authenticated records can rule anyone out.
- Every model request passes through one spend guard that reserves its worst-case cost before it is sent.

**真相归代码，Ember 只负责演。**

- 案件的隐藏真相存放在由代码校验的 JSON 文件里，嫌疑人的提示词中永远不包含它。
- 只有当求解器仅凭玩家真正能做的行动，就能证明恰好一人符合、其余人都被排除时，案件才会发布。
- 口供只能指路，只有经过认证的记录才能排除嫌疑。
- 每一次模型请求都要经过同一道额度保护，发送前先按最坏情况预留费用。

## What Muse Ember does here, and what we measured · Muse Ember 在这里做什么，实测如何

Every model call in this project is `muse-ember-1.0`. It does three jobs, and code checks each one.

| Job | What the model does | What code does with it |
|---|---|---|
| **Suspect** | Picks which topic a question is about by calling a `recall` tool, then says the statements that topic yields in its own voice | Serves only that suspect's own knowledge. The turn's statements come from the case file and the notebook is worded by code, so the model's sentence is never evidence. A guard compares the sentence with the case's known people, places, times and means and refuses one that strays; it works on words and cannot judge every change of meaning |
| **Case writer** | Writes a 20-person plot in two requests: the setting and people, then what happened | Builds all the evidence, then lets the validator, the solver and a quality gate decide whether the case is kept |
| **Detective** | Plays a case as a player would: one action a turn, chosen from what is open, in a strict schema | Runs the same game and the same scorer a player gets; a case counts as agent-solved only on a "solved" verdict |

What the runs so far showed. Each line is a measurement, between Nov 25 and 29, 2026. Most come from one small batch; a few pool several runs of the same thing, and the scale run pools four runs over a hundred settings. None of them is a rate.

| What | Measured |
|---|---|
| One typed question: two requests, choose the topic, then answer | $0.00031 and about 1.7 seconds in the first batch; $0.00032 to $0.00045, average $0.00040, in the later batch with the in-character prompt |
| Writing one 20-suspect case that every gate accepted: two requests | $0.0031 to $0.0040; 11 to 14 seconds for the three that were timed |
| The same once a plot also had to say why nobody saw the act: six attempts, in two runs of three | All six gave a reason that code let through. Five were accepted at once: $0.0036 to $0.0046 a case, 14 to 18 seconds. The other, a hotel plot, was refused after its first request because two of its rooms shared the word "room". Once that one word could be shared (see how a new case is written, below), it was finished from its saved first reply with one more request and accepted: $0.0045 for the whole attempt |
| The detective's own requests for one game played to a solved verdict | $0.0022, $0.0039 and $0.0057, in 6, 7 and 9 turns. The suspects' model was off in these games, and the cases had been written earlier: neither is in these figures |
| The same three model-written cases, one detective game each under the final rules | 3 of 3 solved |
| The scale run: a hundred new settings, each written as a case; the detective played the accepted ones up to fifty games | 92 of 100 accepted. 48 of the 48 games played to a verdict were solved, in 7 to 12 turns; 2 more were cut off at their second turn by a request whose outcome is unknown. $0.63 for the 629 requests that came back: $0.0032 to $0.0050 to write an accepted case (average $0.0040), $0.0032 to $0.0087 for a solved game (average $0.0049) |
| Lines told to "say it your way, add no fact" | of seven lines read, seven were in character with no added time, place, object or person |
| Reasoning effort "minimal" against "low", on two pairs of gossip prompts | 195 reasoning tokens against 606: about a third |
| Gossip with the model on, run once: three rounds on the 20-person lighthouse, eight speakers a round, each speaker's agent picking one of four people to tell | 24 of 24 replies were a usable choice and none was cut off. $0.0023 for the three rounds: $0.00074 to $0.00078 a round, $0.00005 to $0.00014 a choice. A request took 0.9 seconds at the median and 2.0 at the slowest; a round, sent four at a time, took 2.2 to 3.2 seconds |
| Second of two labelled requests sharing a long prefix | 7,796 of its 7,836 input tokens were cached (99.5%); it cost $0.000175 where the first cost $0.000824 |

Why this matters for the game: at these prices every suspect, the author and the detective can each be an agent. A typed question, a written case and the detective's side of a solved game each cost a fraction of a cent. What a whole live game costs a player who types every question has not been measured. Its questions, by the prices above, come to the number of questions times about $0.0004. Gossip, when it is on, adds requests of its own: about $0.0008 for a round of eight choices in the two runs so far. And the model follows tools and schemas closely enough that code can decide what counts as evidence without ever taking the model's sentence for it.

What these runs do not show, and what the design does about it:

- **A schema is not a guarantee.** One retry came back as text repeated to the output limit, not the object asked for. The turn loop treats any such reply as refused and falls back to a sentence worded by code.
- **Reasoning counts against the output limit.** With a limit that was too low, replies were cut off with no answer in them. Every request now sets its effort and a limit with room for the reasoning.
- **The writer has habits.** In six of six plots it made the first person it was shown the culprit. Code reorders the people and motives by a private random salt before and after that request, so a person's place in a finished case says nothing about the plot.
- **The line guard reads words, not meaning.** A line could still bend a fact in words the case's vocabulary does not hold. The promise rests on the notebook and the scorer, which never read the model's sentence.
- **The detective depends on how it is asked.** On the same three cases it solved none in the first setting, where two games ended on replies cut off at the output limit and one accused the right person too early; two after the limit was raised and the rules reworded, both at once; and all three once the rules of proof said plainly what a room's record does and does not show. Which change did what was not separated. It also asks more than it needs to: one to three questions a game that open nothing.
- **Generated Chinese reads like a translation** in places. The game's own words, the rules and the notebook are written by hand in both languages.
- **Gossip was measured for form, not for sense.** All 24 choices could be used; whether a speaker told the person that character would tell was not judged, and no reason was asked for. The first person offered was picked 10 times of 24, where an even spread would be 6, and one person was picked 5 of the 7 times they were offered. With 24 choices either may be chance. At the lowest effort, 2,569 of the 2,927 output tokens were still reasoning.
- **The reason nobody saw the act is checked for form, not for sense.** A plot must say, in one sentence, why nobody saw the act done, because other people may be in the room when the victim dies. Code checks that the sentence is there in both languages, and refuses one in which it recognizes a suspect's name, a suspect's listed role or a room's whole name, in either language, or a time in a form it reads (22:20, nine o'clock, at one in the morning, midnight). That is all code sees: a reason can still point at someone in words it does not know, so whether a reason is fair, and whether it is any good, is read by a person before a case is released. The first three plots written under the rule each gave a reason code let through, and in each of them two people besides the culprit were in the room. All three reasons followed the examples the prompt gave then: thick smoke twice, the lights failing once. The prompt then dropped its examples and asked for a reason that belongs to the setting. On the same three themes it got steam off a glassworks' quenching tanks, mountain fog coming through a hotel's vents, and a cannery venting steam. None repeats the old examples, and all three work the same way: steam or fog in the air hides everything through the whole building. That is one new plot a theme, so the change may have other causes, and six plots are not a rate; whether a larger set would read alike in this sentence is a risk, not a finding. The earlier plots in the table were written before the rule and have no such sentence: built again today they are refused.
- **The scale run is one run of a hundred settings, not a rate for every setting.** Eight were refused, each after its first request: a night that crossed midnight, two pairs of suspects who each shared a word in their names, a name that is an everyday word, two rooms sharing "hall", a reason that named a room, and two first replies cut off at the output limit. The prompt changed after the first ten. Under the wording used for the other ninety, 4 of 83 accepted cases used a key as the means, where 7 of the first 9 had, and 197 of 498 room names ended in " Room", down from 41 of 54; "Kitchen" and "Cellar" also appeared on their own. The reason nobody saw the act came from each setting, but most of them reused the same two ideas, something in the air or darkness; a few used glare, stacked crates or wax figures. Two requests came back with an unknown outcome, one of them an HTTP 500; each stopped the run, as it is built to, and was booked at the most it could have cost. The gates do not read for sense: victims' Chinese names cluster on two surnames and repeat, and a poisoning still explains why nobody saw it done. No generated case is in the public game until a person has read it.
- These are a handful of runs. They say what happened, not how often it will.

本项目里每一次模型调用都是 `muse-ember-1.0`。它做三件事，每一件都由代码检查。

| 角色 | 模型做什么 | 代码怎么处理 |
|---|---|---|
| **嫌疑人** | 调用 `recall` 工具选出问题对应的话题，再用自己的口吻说出该话题给出的陈述 | 只提供这名嫌疑人自己知道的内容。这一轮的陈述来自案件文件，笔记本由代码写成，所以模型说的那句话永远不算证据。守卫把这句话和本案已知的人名、地点、时间和手段对照，越界的就拒绝；它只看字词，判断不了每一种含义上的变化 |
| **案件作者** | 用两次请求写出一个 20 人的剧情：先写场景和人物，再写发生了什么 | 生成全部证据，再由校验器、求解器和质量关决定是否保留 |
| **侦探** | 像玩家一样玩一个案件：每回合一个行动，只能从当前开放的选项里选，按严格的格式回答 | 走的是玩家的同一套游戏和同一个判分器；只有判为"已破解"才算智能体破案 |

目前的实测结果。每一行都是一次实测，时间在 2026 年 11 月 25 日至 29 日。多数来自一个小批量；少数合并了同一件事的几次运行，规模运行则合并了覆盖一百个场景的四次运行。都不是比率。

| 项目 | 实测 |
|---|---|
| 用自己的话问一个问题：两次请求，先选话题，再回答 | 第一批：$0.00031，约 1.7 秒；之后用带角色口吻的提示词那一批：$0.00032 到 $0.00045，平均 $0.00040 |
| 写出一个通过所有检查的 20 人案件：两次请求 | $0.0031 到 $0.0040；其中计了时的三个用了 11 到 14 秒 |
| 同样的事，在剧情还必须说明“为什么没人看见作案”之后：六次尝试，分两次运行，每次三个 | 六个都给出了代码放行的理由。其中五个一次通过：每个案件 $0.0036 到 $0.0046，用时 14 到 18 秒。另一个是旅馆题材的剧情，它在第一个请求之后被拒绝，原因是有两个房间的名字共用了“room”这个词。在这一个词允许共用之后（见下文“新案件怎么写出来”），它从保存下来的第一个回复接着写，多用一个请求就写完并通过了：整个尝试共 $0.0045 |
| 侦探把一局玩到"已破解"，只算侦探自己的请求 | $0.0022、$0.0039 和 $0.0057，分别用了 6、7、9 回合。这几局里嫌疑人的模型是关闭的，案件也是之前写好的：这两项都不在这些数字里 |
| 同样三个模型写的案件，按最终规则各由侦探玩一局 | 3 个全部破解 |
| 规模运行：一百个新场景，每个写成一份案件；通过的由侦探去破，最多五十局 | 100 个里通过 92 个。打到出结论的 48 局全部破解，用了 7 到 12 回合；另有 2 局在第二回合因请求结果不明被中断。返回的 629 个请求共 $0.63：写一个通过的案件 $0.0032 到 $0.0050（平均 $0.0040），破一局 $0.0032 到 $0.0087（平均 $0.0049） |
| 要求"用你的方式说，不要添加事实"的台词 | 读过的七句里，七句都符合角色，没有多出时间、地点、物品或人物 |
| 推理强度"minimal"对比"low"，两组成对的传话提示词 | 推理 token 195 对 606，约三分之一 |
| 开启模型的私下交谈，只运行了一次：在 20 人的灯塔案上跑三轮，每轮八位说话者，每位说话者的智能体从四个人里选一个来告诉 | 24 个回复全部是可用的选择，没有一个被截断。三轮共 $0.0023：每轮 $0.00074 到 $0.00078，每次选择 $0.00005 到 $0.00014。单个请求用时中位数 0.9 秒，最慢 2.0 秒；一轮每次同时发四个，用时 2.2 到 3.2 秒 |
| 两次共用长前缀且带缓存标签的请求中，第二次 | 它的 7,836 个输入 token 中有 7,796 个命中缓存（99.5%）；这次花费 $0.000175，第一次是 $0.000824 |

这对游戏意味着：按这样的价格，每个嫌疑人、作者和侦探都可以各是一个智能体。一个自己提的问题、写一个案件、侦探破一局所用的请求，各自都只要一美分的零头。玩家每个问题都自己打字的一整局要花多少，还没有实测过。其中提问的部分，按上面的单价，是问题数乘以约 $0.0004。开启私下交谈时，还要另加它自己的请求：在目前的两次运行里，一轮八次选择约 $0.0008。而且模型对工具和格式遵守得足够好，什么算证据可以完全由代码决定，从不以模型说的那句话为准。

这些运行没有说明的事，以及设计上的应对：

- **格式约束不是保证。** 有一次重试返回的是重复到输出上限的文字，而不是要求的对象。回合逻辑把这样的回复一律视为被拒绝，改用代码生成的句子。
- **推理占用输出上限。** 上限太低时，回复被截断，里面没有答案。现在每个请求都设定推理强度，并给推理留出余量。
- **作者有习惯。** 六个剧情里有六个把它看到的第一个人写成凶手。代码在那次请求前后各用一个不公开的随机盐把人物和动机重新排序，所以一个人在成品案件里的位置说明不了任何事。
- **台词守卫看的是字词，不是含义。** 一句台词仍然可能用案件词表里没有的说法把事实说歪。我们承诺的是笔记本和判分器，它们从不读模型说的那句话。
- **侦探的表现取决于怎么问它。** 同样三个案件：第一种设置下一个都没破，其中两局是回复在输出上限处被截断，一局是过早指认了正确的人；同时提高上限并改写规则之后破了两个；把证明规则里“房间记录说明什么、不说明什么”写清楚之后三个全破。哪一项改动起了什么作用，没有分开测。它问得也比需要的多：每局有一到三个问题没有打开任何新东西。
- **生成的中文有些地方读起来像翻译。** 游戏自己的文字、规则和笔记本是用两种语言手写的。
- **私下交谈测的是形式，不是合不合情理。** 24 次选择都可用；说话者选的是不是这个角色会去告诉的人，没有评判，也没有要求给出理由。排在第一位的候选人被选中 10 次（共 24 次），平均分布应是 6 次；有一个人 7 次出现在候选里，被选中 5 次。只有 24 次选择，这两点都可能是偶然。在最低推理强度下，2,927 个输出 token 里仍有 2,569 个是推理。
- **“为什么没人看见”这句理由，查的是形式，不是合不合情理。** 剧情必须用一句话说明为什么没有人看见作案，因为死者遇害时屋里可能还有别人。代码检查这句话是否存在、是否两种语言都有，并拒绝它能认出下列内容的理由：嫌疑人的名字、名单上嫌疑人的身份、房间的完整名称（中英文都算），或者它读得出的时间写法（22:20、九点、凌晨一点、午夜）。代码能看到的只有这些：理由仍然可能用它不认识的说法指向某个人，所以理由公不公平、好不好，要在案件发布之前由人来读。在这条规则下写出的头三个剧情，每个都给出了代码放行的理由，而且每个案发时屋里除了凶手都还有两个人。三句理由都跟着当时提示词里的例子走：两次是浓烟，一次是灯灭了。之后提示词去掉了例子，改为要求理由出自这个场景本身。在同样三个题材上，它写出的是：玻璃厂淬火槽冒出的蒸汽、从旅馆通风口涌进来的山雾、罐头厂排放的蒸汽。没有一句重复原来的例子，但三句的道理是同一个：空气里的蒸汽或雾让整栋建筑里什么都看不见。每个题材只有一个新剧情，所以这个变化也可能另有原因；六个剧情不是比率。更大的一批案件在这句话上会不会读起来很像，是一个风险，不是已经测到的结果。表里更早的剧情写在这条规则之前，里面没有这句话：今天重新生成会被拒绝。
- **规模运行是一次一百个场景的运行，不是对所有场景的比率。** 有八个在第一个请求之后被拒：一个跨过了午夜，两对嫌疑人的姓名各有一个词重合，一个名字是日常用词，两个房间共用“hall”，一个理由点了房间名，还有两个第一次回复在输出上限处被截断。提示词在前十个之后改过。按其余九十个所用的写法，通过的 83 个案件里只有 4 个的作案所需之物是钥匙（前 9 个里有 7 个是）；498 个房间名里有 197 个以“ Room”结尾，前面是 54 个里 41 个；“Kitchen”“Cellar”也单独出现过。“为什么没人看见”的理由都出自各自的场景，但大多重复两种思路：空气里有东西，或者一片黑暗；少数用的是强光、堆起的货箱或蜡像。有两个请求结果不明，其中一个是 HTTP 500；每次都按设计让运行停下，并按它可能花的最多金额记账。关卡不检查内容是否合理：死者的中文名集中在两个姓上并有重复，一个投毒案仍在解释为什么没人看见下手。生成的案件要经人读过才会进入公开版游戏。
- 这只是少量运行，说明的是发生过什么，不是会有多经常发生。

## What is here now · 目前已有

| Part | Where | What it does |
|---|---|---|
| Case contract | [`src/case/schema.ts`](src/case/schema.ts) | The shape of a case: hidden truth, testimony, evidence, and the actions a player can take |
| Validator | [`src/case/validate.ts`](src/case/validate.ts) | The truth is physically possible and points at one person; records are true; every false statement is a declared lie |
| Solver | [`src/case/solver.ts`](src/case/solver.ts) | The player proof. It never reads the hidden truth, and "unknown" never rules anyone out |
| A handwritten pair | [`src/case/fixtures/archive.ts`](src/case/fixtures/archive.ts) | One case that passes, and its twin with the same answer key that must be refused |
| Spend guard | [`src/metered.ts`](src/metered.ts), [`src/spend/`](src/spend) | Reserve, send once, settle. A request with an unknown outcome stays fully charged |
| Fake provider | [`src/provider/fake.ts`](src/provider/fake.ts) | Scripted model responses. Tests and CI use only this: no key, no network, no cost |
| Redis spend store | [`src/spend/redis-store.ts`](src/spend/redis-store.ts) | The same guard, durable: one record per budget, each check-and-reserve is one atomic script, the limit is fixed once set, and a damaged record refuses everything |
| Ember provider | [`src/provider/ember.ts`](src/provider/ember.ts) | The only real model client: one stateless request, no retry, no redirect, no streaming. Reached only through the spend guard |
| Suspect prompt | [`src/agents/suspect-prompt.ts`](src/agents/suspect-prompt.ts) | What a suspect is shown: the public briefing and its own voice. It learns what it may say only by calling `recall`, and a topic the player has not unlocked is not served |
| Suspect turn | [`src/agents/suspect-turn.ts`](src/agents/suspect-turn.ts) | One question, start to finish: at most three requests, and a line to show even when every request is refused |
| Line guard | [`src/agents/line-guard.ts`](src/agents/line-guard.ts) | Checks the model's wording against the statements of the turn, in English and Chinese |
| Rules of proof | [`src/case/proof.ts`](src/case/proof.ts) | What proves a suspect and what rules one out. The solver and the accusation scorer use this one object |
| Session | [`src/game/session.ts`](src/game/session.ts) | One player's game as plain data: questions, inspections, the notebook with its contradictions, the accusation and the reveal |
| Terminal game | [`src/game/terminal.ts`](src/game/terminal.ts), [`scripts/play.ts`](scripts/play.ts) | The whole game as lines of text, in English and Chinese. Playable with the model off |
| Detective | [`src/agents/detective.ts`](src/agents/detective.ts) | An agent that plays a case as a player does: it sees the notebook and what is open, picks one action a turn from that list only, and is scored by the same code. A case counts as agent-solved only when it earns a "solved" verdict |
| Pilot | [`src/writer/pilot.ts`](src/writer/pilot.ts) | Writes a case, then lets the detective play it, and keeps four counts apart: attempted, accepted by the gates, played, solved |
| Scale run | [`scripts/scale-run.ts`](scripts/scale-run.ts), [`src/writer/run-limits.ts`](src/writer/run-limits.ts) | The pilot at a larger size: a hundred hand-written settings and at most fifty games, run in stages (`--first N`) under two dollar limits that the person starting it must set, with no defaults. It has run: 92 of 100 cases accepted, 48 of 48 played games solved |
| Case writer | [`src/writer/`](src/writer) | Muse Ember writes a plot in two requests; code compiles it into a full case; the validator, the solver and a quality gate decide whether it is kept |

### The pair that defines "solvable" · 定义"可解"的一对案件

*The Archive at Nine* has eight suspects. Two of them hold a key and have a motive, and both say they were in the foyer at 21:00.

- **Pass:** the door log can be inspected. It places Ada in the archive and Ben in the foyer. One action proves the case, and Ada's claim is contradicted by a record.
- **Fail twin:** the same hidden truth and the same log, but the one action that reaches the log is removed. Ada and Ben both still fit, so the solver refuses the case, even though its answer key is perfectly consistent.

《九点的档案室》有八名嫌疑人，其中两人既有钥匙又有动机，都说自己 21:00 在门厅。保留"查看门禁记录"这一行动时案件可解；只删掉这一行动、案底完全不变时，两人都无法排除，求解器必须拒绝。

### What a suspect says, and what counts · 嫌疑人说的话，和算数的话

Muse Ember writes each suspect's line. Code decides what the line is allowed to be, and what goes in the notebook.

- **The statements come from the case file.** When a question lands on a topic, the turn's statements are the ones that topic yields. The model's reply cannot add one, drop one or change one.
- **The notebook is worded by code.** Each statement is rendered from its typed form, the same way every time, in both languages. Only the notebook counts as evidence.
- **The model's line is shown only if it passes the guard.** The guard knows the case's closed vocabulary: people, places, clock times however they are written ("21:00", "nine", "九点"), and the means. It refuses a line that names any of it beyond the turn's statements, leaves a statement's place, time, object or motive out, puts someone beside or outside a place instead of in it, puts a "not" beside a stated fact, names the wrong half of the day ("09:00" for 21:00), claims to have been alone, answers in the wrong language, or steps out of character.
- **One retry, then code speaks.** A refused line gets one retry. After that the player sees the code-rendered sentence.
- **With nothing to state, the model is not asked for a line.** When no topic fits a question, or the topic is still locked, the suspect gives one of a few fixed lines. A line with no statement behind it would have nothing to be checked against. Text the model sends with a tool call, or instead of one, is never shown.

The guard works on words, so it cannot judge meaning: a line could still bend a fact in words the vocabulary does not know. That is why the promise rests on the notebook and the solver, not on the line. Every turn records where its line came from and why any line was refused.

每个嫌疑人的台词由 Muse Ember 来写，但台词能不能用、笔记本里记什么，都由代码决定。一次提问落在哪个话题上，这一轮的陈述就是案件文件里该话题给出的陈述，模型不能增、删或改。笔记本里的句子由代码按固定方式生成，只有笔记本算证据。模型的台词要通过守卫才会显示：守卫认识本案的人名、地点、各种写法的时间和作案手段，凡是多提了、漏提了、把陈述说反了、声称"只有我一个人"、语言不对或者出戏的台词都会被拒绝。被拒绝后重试一次，再不行就显示代码生成的句子。问题对不上任何话题、或者话题还没解锁时，不让模型写台词，嫌疑人只说几句固定的话之一：没有陈述可对照的台词无从检查。守卫只看字词，判断不了含义，所以我们承诺的是笔记本和求解器，不是台词本身。每一轮都会记录台词的来源和被拒绝的原因。

### How an accusation is scored · 指认如何判分

A player names a suspect and cites evidence from the notebook. Code judges the cited evidence with the same rules the solver used to accept the case: it must prove opportunity, means and a motive for the accused, and rule out everyone else. Any set of held evidence that does so is accepted. What a suspect said proves nothing. The right name without the proof is reported as "right but unproven", with what is missing. The hidden truth is given out only after the accusation.

A session costs at most `sessionCap` actions. Hearing a topic again, asking a suspect the very same question again while it has the same topics open, or looking at a record again is free and sends nothing to the model: the saved result is returned. A question in other words is a new question. A topic heard in one language and asked for in the other is shown as code words it, since the model's own line exists in one language only.

玩家点名一名嫌疑人，并从笔记本里引用证据。代码用求解器接受案件时的同一套规则来判定：引用的证据必须证明被指认者有机会、有手段、有动机，并排除其他所有人。任何满足这些条件的证据组合都被接受；嫌疑人说的话不能证明任何事。只说对名字而没有证明，会判为"说对了但未证明"，并指出缺什么。真相只在指认之后公开。重听一个话题、在话题没变的情况下向同一人问一模一样的问题、或再看一份记录，都不耗行动，也不会再调用模型；换一种说法就算新问题。用一种语言听过的话题换另一种语言重听时，显示的是代码生成的句子，因为模型的台词只有一种语言。

### Gossip between questions · 提问之间的私下交谈

In a game with gossip, every four actions the people in the house talk among themselves, up to three times (every two in a case with fewer than eight topics and inspections, such as the handwritten one). The truth does not move and nobody's own statement changes. What changes is who can repeat whose statement.

- **Code decides who speaks, what they pass on, and who they could tell.** Up to eight suspects speak in a round, in the case's order. Each passes on one statement of its own, and only one whose topic is open to the player at that moment. Each is offered up to four people who have not heard it from them.
- **The speaker's agent picks one of them, and that is all it does.** With the model on, each speaker who has two or more people to choose from is one Muse Ember request at minimal effort, at most four in flight at once, and the reply must name one letter. A speaker with only one person left to tell is not asked: code tells that person, and nothing is sent. It is shown the public case, its own voice, its own claim and the candidates' names: nothing of the hidden truth. A reply that is not one of the letters, or was cut off, tells nobody, and so does a request the spend guard refuses: in a game that began with the model on, code never steps in to pick for free. In a game that began with the model off, code tells the first candidate and nothing is sent.
- **The player is told who spoke with whom, not what was said.** The listener then has one more topic, "What did Ada tell you?". Asking it costs one action, sends nothing, and gives Ada's statement, attributed to her and worded by code.
- **Hearsay is a statement, so it proves nothing.** It can open what the statement opens, a record can contradict it, and a lie that reached the player this way counts as heard. An accusation still rests on records only.

Gossip only adds ways to reach statements the player could already reach, each for the one action it would have cost to ask the speaker. So any proof the solver found still works, and the shortest proof gets no shorter; what a player gains is a second person to ask. A test plays the solver's proof with rounds running, whoever is told.

Every game started in the browser has gossip, and so has the terminal game with `--gossip`. In the browser a round runs by itself as soon as it is due, and a panel lists who has spoken with whom. On a server, a round is written down as closed and empty before its first request goes out: if the server is lost in the middle, the game stands with that round over, the page says it did not finish, and its requests are never sent again. What such a round cost, if anything, only the spend guard's own count knows; the page counts it as one unfinished thing.

Gossip with the model on has been run once, as a trial, on Nov 27, 2026: three rounds on the lighthouse, 24 requests, each sent once, ever ([`src/trial/gossip-trial.ts`](src/trial/gossip-trial.ts); `npm run trial:gossip -- --plan` lists every request and sends nothing). All 24 replies were a usable choice and the three rounds cost $0.0023 together; the table near the top has the rest. The trial is closed now: its ids are in the spend store, so a second run sends nothing. A person has played gossip with the model on once, in a terminal game of the lighthouse: two rounds, 16 choices, all of them usable, $0.0017 together. The deployed game runs gossip with code choosing. What a request will be billed is not known before it is sent, because the API limits output and not billed input, so the trial keeps two limits apart, both set by the person who runs it: a stop against its own estimate of each request, which keeps an ordinary run small and bounds nothing, and a bound counted in the spend guard's full hold for every request in flight or unresolved, which is the one that limits the bill. The self-play detective plays without it, and a replay of one of its games is shown without it, as it was played.

开启"私下交谈"的一局里，每用掉四次行动，在场的人就会私下谈一轮，最多三轮（案件自带的话题和可查看项不到八个时，比如手写案件，改为每两次行动一轮）。真相不变，每个人自己的说法也不变；变的只是谁能转述谁的话。谁开口、转述哪一句、可以告诉哪几个人，都由代码决定：每轮最多八人依次开口，各转述自己的一句陈述，而且只能是此刻玩家本来就问得到的那一句；每人有至多四个还没听过这句话的人可选。模型开启时，由开口者的智能体从中选一个人，它只做这一件事：有两个以上的人可选时，每人一次最低推理强度的 Muse Ember 请求，同时最多四个，回复必须指明一个字母；只剩一个人可告诉时不问模型，由代码告诉那个人，不发送请求；它看到的是公开案情、自己的口吻、自己的说法和候选人的名字，看不到任何隐藏的真相。回复不是候选字母、被截断，或者请求被额度守卫拒绝，就谁也不告诉：开局时模型是开着的一局里，代码不会替它免费选人。开局时模型就关着的一局里，由代码告诉第一个候选人，不发送任何请求。玩家只会被告知谁找谁谈过，不会被告知谈了什么；听的人会多出一个话题"某某跟你说了什么？"，问它要用一次行动，不发送请求，得到的是那个人的陈述，注明出处，由代码写成。转述也只是陈述，不能证明任何事：它能打开那句陈述能打开的东西，记录可以与它矛盾，经由转述传到玩家耳中的谎言也算"听到了"，但指认仍然只凭记录。

私下交谈只会增加拿到陈述的途径，这些陈述玩家原本就拿得到，而且同样要用一次行动。所以求解器找到的证明依然有效，最短的证明也不会变得更短；玩家多出来的，是另一个可以问的人。有一项测试带着交谈轮次把求解器的证明走了一遍，不论话传给了谁。

在浏览器里开始的每一局都带私下交谈，终端游戏加上 `--gossip` 也是。浏览器里，一轮到点就自动进行，页面上有一栏列出谁找谁谈过。在服务器上，一轮在发出第一个请求之前，就先被记成"已结束、无人传话"：如果服务器中途丢失，这一局就停在这一轮已经结束的状态，页面会说明它没有完成，它的请求也不会再发一次。这样的一轮如果产生了费用，只有额度守卫自己的计数知道；页面把它算作一项"未完成"。

开启模型的私下交谈已经作为试验运行过一次，时间是 2026 年 11 月 27 日：在灯塔案上跑三轮，共 24 个请求，每个只发一次（[`src/trial/gossip-trial.ts`](src/trial/gossip-trial.ts)；`npm run trial:gossip -- --plan` 会列出每个请求，但不发送任何内容）。24 个回复全部是可用的选择，三轮一共花了 $0.0023；其余数字见靠近开头的表格。试验现在已经结束：它的请求编号都在额度存储里，再运行一次不会发送任何内容。开启模型的私下交谈由真人玩过一次，是在终端里玩灯塔案：两轮、16 次选择，全部可用，一共 $0.0017。部署的游戏里，告诉谁由代码决定。一个请求会被计多少费，发送之前无法确知，因为接口只限制输出、不限制计费的输入；所以试验把两个限额分开，都由运行它的人设定：一条停止线，对照试验自己对每个请求的估计，它让正常的运行保持很小，但不构成上限；一个硬上限，按额度守卫为每个在途或结果不明的请求保留的全额来计算，真正限制账单的是它。自我对弈的侦探不带私下交谈；它的对局做成回放时也不带，和当时玩的一样。

### How a new case is written · 新案件怎么写出来

**Muse Ember writes the plot. Code builds the evidence. The solver judges the result.**

1. **The plot, two requests.** First the skeleton: the setting, the rooms and their doors, the victim, what was needed to do it, the possible motives, and the people with their voices. It also says, in one sentence, why nobody saw the act done: other people may be in the room when the victim dies, the record of that room will show them, and a player would rightly ask why they saw nothing. Then what happened: who did it, where each person was in every time slot, who holds the means and who has which motive. The voices are written before the answer exists, and the second request can only choose among ids that code gave to the first.
   A skeleton that is already known to be bad (a room no door leads to, too few people, a name the line guard would confuse, a role that names another person, a reason for nobody having seen the act in which code recognizes a suspect's name or role, a room or a time) ends the attempt before the second request is spent.
   Two rooms may both be called "… Room", and that is the only word rooms may share. The line guard then holds a suspect's line to the room's other word: "I was in the room" does not say which room, so it does not count as the statement, and the sentence worded by code is shown instead. Before this, the writer bent room names to keep "room" out of all but one of them.
   Code reorders the people and the list of motives twice, by a private random salt: before the second request and after it. The salt is kept with the saved replies and is never part of the case; a seed made from the case's public id would let anyone who knows the model's habit work the order backwards. A model asked who did it tends to pick the first person on its list, and three real plots in a row did. It also names people in a recognizable order (two rosters ran through the alphabet), so the culprit was first by name as well. Reordering before the second request means the person the model sees first is not the one it named first; reordering after it means a person's place in the finished case says nothing about the plot.
2. **The compiler.** From the plot, code writes everything that is bookkeeping: the description of the death that the briefing shows, which is the cause followed by the reason nobody saw it; each suspect's statement about the time of death, with the culprit claiming the room next door; a register of who holds the means and who does not; the victim's papers, saying who had which motive and, for anyone who holds the means, that they had none; one record for every room, occupied or empty, of who was there. The record of the scene opens only after its keeper, named in the briefing, has been heard. Ids say what kind of thing something is and never whether it is true, so the id of a statement tells the model nothing about who is lying.
3. **The gates.** The validator and the solver decide whether the case is fair. A quality gate then asks what they do not: does the briefing leave at least three people to suspect, does the proof need an interview, and can the line guard tell every name apart.

A plot that fails is refused with its reasons. Nothing here calls a model in the test suite; a handwritten twenty-person plot stands in for one.

**剧情由 Muse Ember 写，证据由代码生成，求解器把关。** 模型分两次请求写剧情：先写场景、房间和门、死者、作案所需之物、可能的动机，以及每个人和他们的说话方式，还要用一句话说明为什么没有人看见作案（死者遇害时屋里可能还有别人，那个房间的记录会列出他们，玩家自然会问他们为什么什么都没看见）；再写发生了什么：谁是凶手、每人每个时段在哪、谁有手段、谁有哪种动机。说话方式写在答案出现之前，第二次请求只能从代码给第一次结果编的编号里选。这句理由写在凶手和房间选定之前，所以代码拒绝它能认出嫌疑人名字或身份、房间或时间的理由。代码据此生成全部"记账"的部分：简报里对死亡的描述（死因后面接上那句理由）、每人关于案发时间的陈述（凶手声称在隔壁房间）、手段登记、动机文件（包括"有手段但没有任何动机"的明确记录）、每个房间的在场记录。现场的记录要先听过简报里点名的保管人才能查看。之后由校验器和求解器判断案件是否公平，再由质量关检查三件事：简报是否至少留下三个可怀疑的人、证明是否需要问话、台词守卫能否分清每个名字。房间名之间只允许共用“Room”这一个词（比如两个房间都叫“某某 Room”）；这时台词守卫要求嫌疑人的台词说出这个房间自己的那个词：只说“我在 the room”分不清是哪一间，不算作出了这条陈述，会改用代码生成的句子。在这之前，写作模型会为了让“room”只出现在一个房间名里而把房间名写得很别扭。

## Run it · 运行

```bash
npm install
```

```bash
npm run check
```

`npm run check` runs the type check and all tests. Nothing in the test suite calls a model.

### Play the handwritten case in a terminal · 在终端里玩手写案件

```bash
npm run play
```

```bash
npm run play -- --zh
```

The model is off in both: nothing is sent and nothing is spent. You get the briefing, question the suspects from their topic menus, inspect records, read the notebook with its contradictions, accuse, and see the truth. With the model off a suspect's statement is worded by code; a question in your own words needs the model (`npm run play -- --live`, which sends a request only if a person authorized paid requests before the game started). An accusation names the records it rests on: `accuse ada 1 2 4`, or `accuse ada all`. Add `--gossip` for a game with gossip rounds (see above): in the handwritten case the first comes after two actions, and `talk` shows who has spoken with whom.

以上两条命令都不调用模型，不发送任何内容，也不花钱。可以看简报、从话题菜单里审问嫌疑人、查看记录、翻笔记本和其中的矛盾、指认、最后看真相。模型关闭时嫌疑人的陈述由代码转述；用自己的话提问需要模型（`npm run play -- --live`，只有在游戏开始前已有人授权付费请求时才会真的发送）。指认时要写明依据哪些记录：`accuse 艾达 1 2 4`，或 `accuse 艾达 all`。加上 `--gossip` 就是带私下交谈的一局（见上文）：手写案件里用掉两次行动后就有第一轮，`talk` 可以看谁找谁谈过。

### Play it in a browser · 在浏览器里玩

```bash
npm run dev
```

Then open the address it prints (http://localhost:5173). The model is off here too: nothing is sent and nothing is spent. Two cases are there to pick from, the same two the deployed game offers: the handwritten eight-person archive, and the handwritten 20-person lighthouse, which is released as a file in [`cases/released/`](cases/released/) and is long enough for several rounds of gossip. The lighthouse's answer is public, since the replay below plays it to the end; watch the replay afterwards if you want to solve it yourself. Pick a case, read the briefing and the rules of proof, question people from their topic menus, inspect records, watch the notebook mark what contradicts what, then accuse with the evidence you tick. The page has a language switch; a topic you have heard can be asked again in the other language at no cost.

The server keeps the case and your session. The page is sent only what you have been given or have found, under its own names (P3, T7, I2, E4), never the case file's. Your browser gets a cookie the page's scripts cannot read; that, not the address, is what lets you back into your game.

然后打开它打印出的地址（http://localhost:5173）。这里模型同样是关闭的：不发送任何内容，也不花钱。有两个案件可选，和部署后的游戏提供的一样：手写的 8 人档案室案，以及手写的 20 人灯塔案。灯塔案以文件形式发布在 [`cases/released/`](cases/released/) 里，篇幅足够进行好几轮私下交谈。它的答案是公开的，因为下面的回放会把它一直放到结局；想自己破案的话，请先玩再看回放。选一个案件，读案情简报和证明规则，从话题菜单里询问人物，查看记录，看笔记本标出哪些陈述与证据矛盾，然后勾选证据进行指认。页面可以切换语言；听过的话题可以用另一种语言再问一遍，不消耗行动。

案件和你的进度都保存在服务器上。页面只会收到你已经拿到或查到的内容，并且用的是页面自己的编号（P3、T7、I2、E4），不是案件文件里的编号。浏览器会拿到一个页面脚本读不到的 cookie；让你回到自己那一局的是它，而不是网址。

### Bring your own case · 带上你自己的案件

A case is one JSON file: the hidden truth, the people, what each will say, the records, and the actions a player has ([`src/case/schema.ts`](src/case/schema.ts)). To try one of your own:

```bash
npm run case -- example --id my-case
```

That writes the handwritten eight-suspect case to `cases/generated/my-case.json` under your name, to edit. It never writes over a file. Change the people, the rooms, who did it and the records, then put it through the gate:

```bash
npm run case -- check cases/generated/my-case.json
```

The gate is the same one every case passes: the file is well formed, its hidden truth holds together, and a player can prove it with the actions the case really offers. If it does not pass, the command says why: each reason in the gate's own English, then in Chinese with the ids to look for. Those reasons name the answer, so they are for you as the author; a player is only ever told that a file was refused. One name is taken: `index` is the list of replays, so a case cannot be called that.

A case that passes can be played three ways, all with the model off:

```bash
npm run play -- --case cases/generated/my-case.json
```

```bash
npm run dev
```

```bash
npm run replay:make -- --case cases/generated/my-case.json --solver --id my-case --out cases/generated/replays
```

The first plays it in the terminal (add `--zh` for Chinese). The second lists every case file in `cases/generated/` that passes the gate, beside the built-in case and the released ones, in the browser. The third makes a replay of it along the proof its own solver found, which the dev server then lists under Replays. `cases/generated/` is ignored by git: a case file holds its own answer.

Passing the gate means a case is fair to play. It is not the case writer's quality check, which also asks whether the briefing leaves enough people to suspect. And there is no upload on a hosted game: a case reaches a server only as a file its operator put there.

案件就是一个 JSON 文件：隐藏的真相、人物、每个人会说什么、各项记录，以及玩家能做的行动（[`src/case/schema.ts`](src/case/schema.ts)）。想试试自己的案件，按上面的命令依次来：

第一条命令把手写的八人案件以你起的名字写到 `cases/generated/my-case.json`，供你修改；它从不覆盖已有文件。改掉人物、房间、凶手和记录之后，用第二条命令过一遍检查。这道检查和所有案件要过的是同一道：文件格式正确、隐藏的真相自洽、玩家用案件真正提供的行动能够证明。没通过时命令会逐条说明原因：先是检查给出的英文原文，再是中文说明和要找的 id。原因里会提到答案，所以是给作者看的，玩家只会被告知文件未通过。有一个名字不能用：`index` 是回放列表的名称，案件不能叫这个。

通过的案件有三种玩法，都不需要模型：第三条命令在终端里玩（加 `--zh` 用中文）；第四条在浏览器里把 `cases/generated/` 中所有通过检查的案件文件和内置案件、已发布的案件一起列出来；第五条按案件自己的求解器找到的证明生成一个回放，之后开发服务器会把它列在"回放"里。git 忽略 `cases/generated/`：案件文件包含它自己的答案。

通过检查说明案件玩起来是公平的，但这不等于案件写作的质量检查（后者还会看简报是否留下足够多的可怀疑对象）。部署后的游戏没有上传功能：案件只能由运营者作为文件放到服务器上。

### Watch a replay · 观看回放

The page also lists replays: a solved game played back step by step. A replay is a plain file beside the page, so watching one asks nothing of the server, sends nothing and spends nothing, and it is there when the server is not. Each frame is the view a player would have been sent at that step, made by the same code that makes it for a live game; the answer is in the last frame only. A replay does give its case away.

The repository ships one: the handwritten 20-person lighthouse plot, played along the proof its own solver found (`web/public/replays/`). It is a game with gossip, so the round that falls due after its fourth action is a step of its own, with code choosing who is told. A test checks that this file is what the maker makes today.

```bash
npm run replay:make -- --builtin
npm run replay:make -- --case <case.json> --solver --id <name> --out <folder>
npm run replay:make -- --case <case.json> --detective <saved-replies.json> --id <name> --out <folder>
```

The third form replays a game the detective agent played: its saved replies are run through the detective's own code again, with no model, and the moves it made are played back. A replay is only made of a game the scorer calls solved. To look at one before publishing it, write it to `cases/generated/replays/`, which git ignores and no build contains; `npm run dev` lists what is there.

页面还会列出回放：一局已破解的游戏，一步一步重放。回放只是页面旁边的一个普通文件，所以观看时不向服务器要任何东西，不发送请求，也不花钱；服务器不在时它照样能看。每一帧都是玩家在那一步会收到的视图，由生成实时游戏视图的同一段代码生成；答案只在最后一帧。回放会揭示它那个案件的答案。

仓库自带一个回放：手写的 20 人灯塔案，按它自己的求解器找到的证明来走（`web/public/replays/`）。这是带私下交谈的一局，所以第四次行动之后到点的那一轮单独算一步，由代码决定告诉谁。有一项测试检查这个文件与今天生成器的产出一致。

上面第三种用法回放侦探智能体玩过的一局：把它保存下来的回复重新交给侦探自己的代码（不用模型），再把它走过的每一步重放出来。只有判分为"已破解"的一局才会生成回放。想在发布前先看看，就写到 `cases/generated/replays/`：git 忽略这个目录，任何构建都不包含它；`npm run dev` 会列出其中的回放。

### Build it for a host · 为托管平台构建

```bash
npm run build:vercel
```

This writes `.vercel/output/` in the layout Vercel reads: the page as static files, the game API as one bundled function, and a routes file that sends `/api/*` to it. It uploads and deploys nothing. The function is the same `handleRequest` the dev server uses, with its sessions, its visitor allowance and its usage trace kept in Redis, because a host runs many short-lived workers that share nothing else.

The deployed server reads its settings from the environment: `PUBLIC_ORIGIN` (the site's https origin; a request that changes something must come from exactly there), `REDIS_URL`, `SPEND_ENVELOPE`, `SPEND_LIMIT_USD`, and optionally `VISITOR_GAMES_PER_DAY`, `VISITOR_REQUESTS_PER_DAY`, `GAMES_PER_HOUR` and the model's key. It fails closed. Without its settings it answers every request with one fixed error. Without a key, or while paid requests are not authorized on the envelope, the model is off: games are played from the topic menus, worded by code, and nothing is sent. If a worker is lost in the middle of a question, the game stands where it was, the page says so, and the question's requests are never sent twice.

The tests copy the built function out of the repository, run it with plain Node and play a game against it (`test/deployed.test.ts`).

Before the model is turned on for the deployed game, `npm run doctor:deployed -- --settings <file> --origin <site> --limit-usd <dollars> --live` checks the host's settings as pulled from it: the origin, the envelope's name, the limit in force against the amount given, the switch, whether paid requests are authorized, and how many requests the envelope's room lets be in flight at once. It decides "would a new game start with the model on?" by the same rule the server uses, asks the site itself with one GET, and compares the two. It reads only; it sends no model request and prints no secret.

这条命令按 Vercel 读取的目录结构写出 `.vercel/output/`：页面是静态文件，游戏接口是一个打包好的函数，另有一个路由文件把 `/api/*` 交给它。它不上传也不部署任何东西。函数用的就是开发服务器的那个 `handleRequest`，只是会话、访客额度和用量记录都保存在 Redis 里，因为托管平台上是许多彼此不共享内存的短命进程。

部署后的服务器从环境变量读取设置：`PUBLIC_ORIGIN`（站点的 https 源；会改动数据的请求必须正好来自这里）、`REDIS_URL`、`SPEND_ENVELOPE`、`SPEND_LIMIT_USD`，以及可选的 `VISITOR_GAMES_PER_DAY`、`VISITOR_REQUESTS_PER_DAY`、`GAMES_PER_HOUR` 和模型密钥。它默认拒绝：没有设置时，对每个请求都只回一个固定的错误。没有密钥，或者该额度上尚未授权付费请求时，模型是关闭的：游戏靠话题菜单进行，回答由代码写成，不发送任何请求。如果进程在一个提问中途丢失，这一局停在原处，页面会说明，这个提问的请求绝不会发送第二次。

测试会把构建出的函数复制到仓库之外，用普通的 Node 运行，并对它玩一局（`test/deployed.test.ts`）。

在为部署版打开模型之前，`npm run doctor:deployed -- --settings <文件> --origin <站点> --limit-usd <金额> --live` 会检查从主机拉取的设置：站点、额度名、生效上限是否等于给定金额、总开关、是否已授权付费请求，以及按剩余额度最多能有几个请求同时在途。它用与服务器相同的规则判断"新开的游戏会不会打开模型"，再用一次 GET 询问站点本身，并比较两者。它只读取，不发起模型请求，也不打印任何密钥。

### The durable spend counter · 持久化的额度计数

The spend guard counts in Redis, so the count survives restarts and is shared by every process. For local work, Docker provides it:

```bash
npm run redis:up
```

```bash
npm run test:redis
```

`npm run test:redis` runs the same suite plus the Redis store tests, in a separate database with its own key prefix.

To prepare a real run, copy `env.example` to `.env.local`, fill it in, then:

```bash
npm run spend -- init
```

```bash
npm run doctor
```

`doctor` reports whether each setting is present and what the counter says. It makes no model request and never prints a secret. If the counter is ever lost (for example `docker compose down -v`) or damaged, the guard refuses every request until a person has dealt with it: a missing number is never treated as zero.

### What the guard does with a request · 一次请求的经过

1. It copies the request and encodes it to the exact text that will be sent. Only that text is used from then on.
2. It reserves the worst case in Redis. If the budget cannot cover that, or the budget is suspended, nothing is sent.
3. It checks the kill switch a second time, then sends the text once. No retry, no redirect.
4. It settles with the real cost from the reply.

**Real model calls are closed by default.** Having a key is not enough: a request that spends money is refused unless a person has authorized paid requests on that budget, and that authorization lives in Redis next to the counter.

```bash
npm run spend -- allow-paid "who said so, and for what"
```

**How much is reserved.** The guard assumes nothing about how many tokens a request becomes. For every request that spends money it reserves the most any request can cost: a full context window at the higher price plus the whole output limit, about $0.31. The difference comes back when the reply is settled. No measured ratio can shrink that reservation: a figure seen on some requests is not a maximum for the next one.

If a reply never arrives, arrives without usable usage figures, or is an HTTP error of any kind, the **full reservation stays charged**. The request reached the API, and nothing on this side proves it was free. Such holds are closed by hand against the dashboard:

```bash
npm run spend -- attempts retained
```

If a reply ever costs more than its reservation, or reports more input than the guard assumed possible, the budget is **suspended on the spot** and stays that way until a person resumes it. `npm run spend -- suspend "why"` does the same from any terminal.

一次请求会先被固定为将要发送的确切文本，再按最坏情况在 Redis 里预留额度，发送前第二次检查总开关，只发送一次，最后按实际费用结算。回复缺失、缺少用量数据或返回任何 HTTP 错误时，预留额全额保留，待人工对照后台核销。实际费用一旦超过预留额，该额度立即停用，直到人工恢复。

额度保护把计数存在 Redis 里，重启后不丢失，所有进程共用。本地用 Docker 启动。`doctor` 只报告各项设置是否存在以及当前计数，不发起任何模型请求，也不打印密钥。计数一旦丢失，在重新初始化之前所有请求都会被拒绝。

## Built during the Muse Ember Hackathon · 关于本项目

All code in this repository was written during the hackathon build window, Nov 23 – Dec 2, 2026. The game's AI runs only on `muse-ember-1.0` through the Meta Model API. Coding assistants (Claude Code and Codex) helped write the code.

本仓库全部代码写于黑客松开发期（2026 年 11 月 23 日至 12 月 2 日）。游戏中的 AI 只使用 Meta Model API 的 `muse-ember-1.0`。编码过程使用了编程助手（Claude Code 和 Codex）。

## License

[MIT](LICENSE) © 2026 Doran Gao
