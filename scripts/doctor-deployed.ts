/**
 * Checks the deployed server's settings, without sending a model request.
 *
 *   npm run doctor:deployed -- --settings <file> [--origin <https origin>] [--envelope <name>] [--limit-usd <dollars>] [--live]
 *
 * The file is the host's settings as pulled from it (for example with `vercel env pull`).
 * They are read into this check only: nothing from `.env.local` is mixed in, and nothing is
 * written to the process's environment. The check connects to the Redis those settings name
 * and only reads the spend envelope. With `--live` it also asks the site itself, with one GET
 * of the case list, whether a new game would start with the model on. It never prints a
 * secret: not the key, not the Redis address, and no free text from the settings or the
 * envelope (an operator's note is shown only as present or not).
 *
 * 检查部署服务器的设置，不发起任何模型请求，也不打印密钥或 Redis 地址。
 */
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { dollarsToNano } from "../src/writer/run-limits";
import { connectRedis } from "../src/spend/redis-client";
import { EnvelopeCorruptError, EnvelopeNotInitializedError, RedisSpendStore } from "../src/spend/redis-store";
import { readDeployedConfig } from "../src/web/deployed";
import { readiness, type LiveError, type StoreState } from "../src/web/readiness";
import { both, say } from "./say";

function option(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  if (i === -1) return undefined;
  const value = process.argv[i + 1];
  if (value === undefined || value.startsWith("--")) throw new Error(`${name} needs a value`);
  return value;
}

// Not "--env-file": Node itself acts on that name, even after the script's.
const file = option("--settings");
if (!file) {
  say("Give the host's settings with --settings <file>.", "请用 --settings <文件> 指定主机的设置。");
  process.exit(2);
}
let env: Record<string, string | undefined>;
try {
  env = parseEnv(readFileSync(file, "utf8"));
} catch {
  // The error could quote the file; neither it nor the path is shown.
  say("The settings file cannot be read.", "无法读取设置文件。");
  process.exit(2);
}
const limitUsd = option("--limit-usd");
const limitNano = limitUsd === undefined ? undefined : dollarsToNano(limitUsd);
if (limitNano === null) {
  say("--limit-usd must be a dollar amount above zero, such as 2.50", "--limit-usd 必须是大于零的美元金额，例如 2.50");
  process.exit(2);
}
const expect = { envelope: option("--envelope") ?? "deployed", origin: option("--origin"), limitNano };

say("Twenty Alibis: deployed settings check (no model request is made)", "二十条口供：部署设置检查（不会发起模型请求）");
console.log();

let store: StoreState | null = null;
let origin: string | null = null;
try {
  const config = readDeployedConfig(env);
  origin = config.origin;
  try {
    const redis = await connectRedis(config.redisUrl, { commandTimeoutMs: 5_000 });
    try {
      const spend = new RedisSpendStore(redis.runner);
      try {
        const { totals, limitNano } = await spend.snapshot(config.envelope);
        const audit = await spend.audit(config.envelope);
        store = { kind: "read", totals, fixedNano: limitNano, consistent: audit.consistent };
      } catch (error) {
        if (error instanceof EnvelopeCorruptError) store = { kind: "corrupt" };
        else if (error instanceof EnvelopeNotInitializedError) store = { kind: "not-initialized" };
        else throw error;
      }
    } finally {
      await redis.close();
    }
  } catch {
    // The message may quote the address; it is not shown.
    store ??= { kind: "unreachable" };
  }
} catch {
  // `readiness` reports which setting is wrong.
}

let live: { model: "on" | "off" } | { error: LiveError } | null = null;
if (process.argv.includes("--live")) {
  const site = expect.origin ?? origin;
  if (!site) live = { error: "no-origin" };
  else {
    try {
      const reply = await fetch(`${site}/api/cases`, { signal: AbortSignal.timeout(10_000), redirect: "error" });
      if (!reply.ok) live = { error: "http" };
      else {
        const body = (await reply.json().catch(() => null)) as { model?: unknown } | null;
        live = body?.model === "on" || body?.model === "off" ? { model: body.model } : { error: "unreadable" };
      }
    } catch (error) {
      live = { error: (error as Error).name === "TimeoutError" ? "timeout" : "network" };
    }
  }
}

const result = readiness({ env, expect, store, live });
const mark = { ok: "  ok     ", note: "  note   ", bad: "  WRONG  " } as const;
for (const line of result.lines) console.log(`${mark[line.level]}${both(line.en, line.zh)}`);
console.log();
const zh = (model: "on" | "off") => (model === "on" ? "打开" : "关闭");
const predicted = both(`From these settings, a new game would start with the model ${result.newGame}.`, `按这些设置，新开的游戏会${zh(result.newGame)}模型。`);
const said = result.liveModel ? both(`The live site says the model is ${result.liveModel}.`, `线上站点说模型${zh(result.liveModel)}。`) : both("The live site was not asked.", "没有询问线上站点。");
if (result.problems === 0) say("Nothing wrong.", "没有问题。");
else say(`${result.problems} thing(s) to fix.`, `还有 ${result.problems} 项需要处理。`);
console.log(predicted);
console.log(said);
process.exit(result.problems === 0 ? 0 : 1);
