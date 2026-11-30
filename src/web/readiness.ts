import { resolveApiKey } from "../runtime";
import { nanoToUsd } from "../spend/pricing";
import type { EnvelopeTotals } from "../spend/store";
import { ConfigError, readDeployedConfig, type DeployedConfig } from "./deployed";
import { envelopeClosed, ONE_REQUEST_NANO, roomNano } from "./model-state";

/**
 * Whether the deployed server would start a new game with the model on, and why not.
 *
 * It decides by the same rule as the deployed server (`model-state.ts`), so the check cannot
 * say "on" where the server would say "off".
 */
type Env = Record<string, string | undefined>;

export type StoreState =
  | { kind: "read"; totals: EnvelopeTotals; fixedNano: number; consistent: boolean }
  | { kind: "not-initialized" }
  | { kind: "corrupt" }
  | { kind: "unreachable" };

export interface ReadinessInput {
  env: Env;
  /** What the operator means to run. The server itself accepts any envelope name. */
  expect: { envelope: string; origin?: string | undefined };
  /** The envelope as read from the server's Redis, or null when the settings could not be read. */
  store: StoreState | null;
  /** What the live site says about a new game, read with one GET; null when not asked. */
  live?: { model: "on" | "off" } | { error: string } | null;
}

export interface Line {
  level: "ok" | "note" | "bad";
  en: string;
  zh: string;
}

export interface Readiness {
  lines: Line[];
  /** What this check expects a new game to get. */
  newGame: "on" | "off";
  problems: number;
}

const usd = (nano: number) => `$${nanoToUsd(nano).toFixed(6)}`;

/**
 * The deployed settings, checked without sending anything. Every line names a setting or a
 * number, never a secret: not the key, not the Redis address.
 */
export function readiness(input: ReadinessInput): Readiness {
  const lines: Line[] = [];
  const ok = (en: string, zh: string) => lines.push({ level: "ok", en, zh });
  const note = (en: string, zh: string) => lines.push({ level: "note", en, zh });
  const bad = (en: string, zh: string) => lines.push({ level: "bad", en, zh });
  const off: string[] = [];

  let config: DeployedConfig | null = null;
  try {
    config = readDeployedConfig(input.env);
  } catch (error) {
    // A ConfigError names the setting, never its value.
    const message = error instanceof ConfigError ? error.message : "the settings could not be read";
    bad(`settings: ${message}`, `设置：${message}`);
    off.push("settings");
  }

  if (config) {
    ok(`settings: read as the server reads them`, `设置：按服务器的方式读取成功`);
    if (input.expect.origin === undefined) note(`origin: ${config.origin}`, `站点：${config.origin}`);
    else if (config.origin === input.expect.origin) ok(`origin: ${config.origin}`, `站点：${config.origin}`);
    else bad(`origin: PUBLIC_ORIGIN is ${config.origin}, expected ${input.expect.origin}`, `站点：PUBLIC_ORIGIN 是 ${config.origin}，应为 ${input.expect.origin}`);
    if (config.envelope === input.expect.envelope) ok(`envelope: "${config.envelope}"`, `额度名："${config.envelope}"`);
    else bad(`envelope: SPEND_ENVELOPE is "${config.envelope}", expected "${input.expect.envelope}"`, `额度名：SPEND_ENVELOPE 是 "${config.envelope}"，应为 "${input.expect.envelope}"`);
    note(`configured limit (SPEND_LIMIT_USD): ${usd(config.limitNano)}`, `配置的上限（SPEND_LIMIT_USD）：${usd(config.limitNano)}`);
    const { sessionsPerVisitor, requestsPerVisitor, sessionsPerHour } = config.limits;
    note(`allowance: ${sessionsPerVisitor} games and ${requestsPerVisitor} model requests per visitor a day, ${sessionsPerHour} new games an hour`, `配额：每位访客每天 ${sessionsPerVisitor} 局、${requestsPerVisitor} 次模型请求，全站每小时 ${sessionsPerHour} 局新游戏`);
  }

  const key = resolveApiKey(input.env);
  if (key) ok(`API key: set as ${key.name}`, `密钥：已设置（${key.name}）`);
  else {
    note("API key: not in these settings (a variable marked sensitive is not pulled, so the host may still have it)", "密钥：这些设置里没有（标为敏感的变量不会被拉取，主机上可能仍有）");
    off.push("key");
  }
  if (input.env.EMBER_DISABLED === "1") {
    note("kill switch (EMBER_DISABLED) is ON", "总开关（EMBER_DISABLED）已打开");
    off.push("switch");
  } else ok("kill switch (EMBER_DISABLED) is off", "总开关（EMBER_DISABLED）未打开");

  const store = input.store;
  if (store === null) off.push("store");
  else if (store.kind === "unreachable") {
    bad("Redis: cannot reach it", "Redis：无法连接");
    off.push("store");
  } else if (store.kind === "not-initialized") {
    bad("envelope: not initialized in this Redis", "额度：在这个 Redis 中尚未初始化");
    off.push("store");
  } else if (store.kind === "corrupt") {
    bad("envelope: its record is damaged; reconcile it by hand", "额度：记录已损坏，须人工核对");
    off.push("store");
  } else if (config) {
    const { totals, fixedNano } = store;
    const effective = Math.min(config.limitNano, fixedNano);
    ok(`envelope: fixed limit ${usd(fixedNano)}; in force ${usd(effective)}`, `额度：固定上限 ${usd(fixedNano)}；生效上限 ${usd(effective)}`);
    if (fixedNano !== config.limitNano) note("SPEND_LIMIT_USD differs from the fixed limit; the lower one applies", "SPEND_LIMIT_USD 与固定上限不同，以较低者为准");
    if (store.consistent) ok("record: the totals equal what the attempt records add up to", "账目：合计与逐笔记录一致");
    else bad("record: the totals do not match the attempt records", "账目：合计与逐笔记录不一致");
    const room = roomNano(totals, config.limitNano, fixedNano);
    note(
      `committed ${usd(totals.committedNano)} (settled ${usd(totals.settledNano)}, in flight ${usd(totals.heldNano)}, kept for unknown outcomes ${usd(totals.retainedNano)}), requests ${totals.attempts}`,
      `已占用 ${usd(totals.committedNano)}（已结算 ${usd(totals.settledNano)}，进行中 ${usd(totals.heldNano)}，结果不明而保留 ${usd(totals.retainedNano)}），请求数 ${totals.attempts}`,
    );
    const fit = Math.max(0, Math.floor(room / ONE_REQUEST_NANO));
    note(`room ${usd(Math.max(0, room))}: ${fit} request(s) at ${usd(ONE_REQUEST_NANO)} each can be in flight at once`, `剩余 ${usd(Math.max(0, room))}：每次预留 ${usd(ONE_REQUEST_NANO)}，最多 ${fit} 个请求同时在途`);
    const closed = envelopeClosed(totals, config.limitNano, fixedNano);
    if (closed === "suspended") bad(`envelope is SUSPENDED: ${totals.suspended}`, "额度已停用");
    else if (closed === "not-authorized") note("paid requests: not authorized", "付费请求：未授权");
    else if (closed === "no-room") bad("envelope: no room for one more request", "额度：已不够再发一个请求");
    else ok(`paid requests: authorized (${totals.paidAllowed})`, "付费请求：已授权");
    if (closed) off.push("envelope");
  }

  const newGame = off.length === 0 ? "on" : "off";
  if (newGame === "on") ok("a new game would start with the model ON", "新开的游戏会打开模型");
  else note("a new game would start with the model off", "新开的游戏会关闭模型");

  const live = input.live;
  if (live && "error" in live) bad(`live site: could not read it (${live.error})`, "线上站点：无法读取");
  else if (live) {
    if (live.model === newGame) ok(`live site: says the model is ${live.model}, as expected`, `线上站点：模型${live.model === "on" ? "打开" : "关闭"}，与预期一致`);
    else if (newGame === "off" && off.every((reason) => reason === "key")) note(`live site: says the model is ${live.model}; the key is on the host, not in these settings`, `线上站点：模型${live.model === "on" ? "打开" : "关闭"}；密钥在主机上，不在这些设置里`);
    else bad(`live site: says the model is ${live.model}, expected ${newGame}`, `线上站点：模型${live.model === "on" ? "打开" : "关闭"}，与预期不符`);
  }

  return { lines, newGame, problems: lines.filter((line) => line.level === "bad").length };
}
