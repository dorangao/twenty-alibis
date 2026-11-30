/**
 * Checks the deployed server's settings, without sending a model request.
 *
 *   npm run doctor:deployed -- --env-file <file> [--origin <https origin>] [--envelope <name>] [--live]
 *
 * The file is the host's settings as pulled from it (for example with `vercel env pull`).
 * They are read into this check only: nothing from `.env.local` is mixed in, and nothing is
 * written to the process's environment. The check connects to the Redis those settings name
 * and only reads the spend envelope. With `--live` it also asks the site itself, with one GET
 * of the case list, whether a new game would start with the model on. It never prints a
 * secret: not the key, not the Redis address.
 *
 * 检查部署服务器的设置，不发起任何模型请求，也不打印密钥或 Redis 地址。
 */
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { connectRedis } from "../src/spend/redis-client";
import { EnvelopeCorruptError, EnvelopeNotInitializedError, RedisSpendStore } from "../src/spend/redis-store";
import { readDeployedConfig } from "../src/web/deployed";
import { readiness, type StoreState } from "../src/web/readiness";
import { both, say } from "./say";

function option(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  if (i === -1) return undefined;
  const value = process.argv[i + 1];
  if (value === undefined || value.startsWith("--")) throw new Error(`${name} needs a value`);
  return value;
}

const file = option("--env-file");
if (!file) {
  say("Give the host's settings with --env-file <file>.", "请用 --env-file <文件> 指定主机的设置。");
  process.exit(2);
}
const env: Record<string, string | undefined> = parseEnv(readFileSync(file, "utf8"));
const expect = { envelope: option("--envelope") ?? "deployed", origin: option("--origin") };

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

let live: { model: "on" | "off" } | { error: string } | null = null;
if (process.argv.includes("--live")) {
  const site = expect.origin ?? origin;
  if (!site) live = { error: "no origin to ask" };
  else {
    try {
      const reply = await fetch(`${site}/api/cases`, { signal: AbortSignal.timeout(10_000) });
      const body = (await reply.json()) as { model?: unknown };
      live = reply.ok && (body.model === "on" || body.model === "off") ? { model: body.model } : { error: `HTTP ${reply.status}` };
    } catch (error) {
      live = { error: (error as Error).name };
    }
  }
}

const result = readiness({ env, expect, store, live });
const mark = { ok: "  ok     ", note: "  note   ", bad: "  WRONG  " } as const;
for (const line of result.lines) console.log(`${mark[line.level]}${both(line.en, line.zh)}`);
console.log();
if (result.problems === 0) say(`Nothing wrong. A new game would start with the model ${result.newGame}.`, `没有问题。新开的游戏会${result.newGame === "on" ? "打开" : "关闭"}模型。`);
else say(`${result.problems} thing(s) to fix.`, `还有 ${result.problems} 项需要处理。`);
process.exit(result.problems === 0 ? 0 : 1);
