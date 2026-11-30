# Released cases · 已发布的案件

Case files in this folder are served by the deployed game, beside the handwritten case in
`src/case/fixtures/`. A file is listed only if it passes the gate when the server starts:
well formed, consistent, and provable by a player.

这个目录里的案件文件会由部署后的游戏提供，与 `src/case/fixtures/` 里的手写案件并列。
服务器启动时只列出通过检查的文件：格式正确、内容一致、玩家能够证明。

A case file holds its own answer. Only put a case here once it is meant to be public.

`lighthouse.json` is the handwritten 20-person plot (`src/writer/fixtures/lighthouse.ts`), put
together by the case writer's own code. `npm run release:lighthouse` writes it, and a test
fails while the file and the plot differ. Its answer was public already: the replay that
ships with the page plays it to the end.

The ten `scale-*.json` files were written by Muse Ember in the scale run, solved there by the
self-play detective. Ten of the 48 solved cases were shortlisted and approved for release. Each file is the
case alone, as the writer made it; one Chinese motive in `scale-034.json` was corrected to say
what the English says. `src/web/released.ts` names every file here, and a test fails while
the folder holds anything else. Their answers are in the files: play first.

案件文件包含它自己的答案。只有决定公开的案件才放在这里。

`lighthouse.json` 是手写的 20 人灯塔案（`src/writer/fixtures/lighthouse.ts`），由案件写作代码
自己拼装而成。`npm run release:lighthouse` 会写出它；文件与情节不一致时，有一项测试会失败。
它的答案本来就是公开的：页面自带的回放会把它一直放到结局。

十个 `scale-*.json` 文件由 Muse Ember 在规模运行中写成，在那里被自我对局的侦探破解。48 个已破解
案件中有十个列入候选，并获准发布。每个文件只有案件本身，和写作时一样；`scale-034.json` 里有一条
中文动机改成了与英文一致。`src/web/released.ts` 列出这里的每个文件，目录里多出别的文件时测试会
失败。答案就在文件里：先玩再看。
