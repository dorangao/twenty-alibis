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
  expect: { envelope: string; origin?: string | undefined; limitNano?: number | undefined };
  /** The envelope as read from the server's Redis, or null when the settings could not be read. */
  store: StoreState | null;
  /** What the live site says about a new game, read with one GET; null when not asked. */
  live?: { model: "on" | "off" } | { error: LiveError } | null;
}

/** Why the live site could not be read. A fixed label: nothing from the reply or the error is shown. */
export type LiveError = "no-origin" | "timeout" | "network" | "http" | "unreadable";

export interface Line {
  level: "ok" | "note" | "bad";
  en: string;
  zh: string;
}

export interface Readiness {
  lines: Line[];
  /** What these settings predict a new game gets. A pulled file may lack a sensitive key the host has. */
  newGame: "on" | "off";
  /** What the live site said: not asked, asked but not read, or its answer. */
  live: "not-asked" | "unavailable" | "on" | "off";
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
    // Settings values and the operator's labels are not echoed: only whether they match.
    if (input.expect.origin === undefined) note("origin: not compared (give --origin)", "站点：未比较（可用 --origin 指定）");
    else if (config.origin === input.expect.origin) ok("origin: PUBLIC_ORIGIN matches --origin", "站点：PUBLIC_ORIGIN 与 --origin 一致");
    else bad("origin: PUBLIC_ORIGIN does not match --origin", "站点：PUBLIC_ORIGIN 与 --origin 不一致");
    if (config.envelope === input.expect.envelope) ok("envelope: SPEND_ENVELOPE matches the expected name", "额度名：SPEND_ENVELOPE 与预期一致");
    else bad("envelope: SPEND_ENVELOPE does not match the expected name", "额度名：SPEND_ENVELOPE 与预期不一致");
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
    const wanted = input.expect.limitNano;
    if (wanted === undefined) note("limit in force not compared with an amount (give --limit-usd)", "生效上限未与预期金额比较（可用 --limit-usd 指定）");
    else if (effective === wanted) ok(`limit in force equals --limit-usd (${usd(wanted)})`, `生效上限等于 --limit-usd（${usd(wanted)}）`);
    else bad(`limit in force is ${usd(effective)}, not --limit-usd (${usd(wanted)})`, `生效上限是 ${usd(effective)}，不是 --limit-usd（${usd(wanted)}）`);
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
    // The operator's notes are free text: only whether they are there is shown.
    if (closed === "suspended") bad("envelope is SUSPENDED; read why with `npm run spend -- status`", "额度已停用；原因请用 npm run spend -- status 查看");
    else if (closed === "not-authorized") note("paid requests: not authorized", "付费请求：未授权");
    else if (closed === "no-room") bad("envelope: no room for one more request", "额度：已不够再发一个请求");
    else ok("paid requests: authorized", "付费请求：已授权");
    if (closed) off.push("envelope");
  }

  const newGame = off.length === 0 ? "on" : "off";
  if (newGame === "on") ok("from these settings: a new game would start with the model ON", "按这些设置：新开的游戏会打开模型");
  else note("from these settings: a new game would start with the model off", "按这些设置：新开的游戏会关闭模型");

  const live = input.live;
  if (live && "error" in live) bad(`live site: could not read it (${live.error})`, `线上站点：无法读取（${live.error}）`);
  else if (live) {
    if (live.model === newGame) ok(`live site (observed, may be up to 5 s old): says the model is ${live.model}, as these settings predict`, `线上站点：模型${live.model === "on" ? "打开" : "关闭"}，与预期一致`);
    else if (newGame === "off" && off.every((reason) => reason === "key")) note(`live site (observed, may be up to 5 s old): says the model is ${live.model}; the difference is the key, which is on the host but not in these settings`, `线上站点：模型${live.model === "on" ? "打开" : "关闭"}；密钥在主机上，不在这些设置里`);
    else bad(`live site (observed, may be up to 5 s old): says the model is ${live.model}, but these settings predict ${newGame}`, `线上站点：模型${live.model === "on" ? "打开" : "关闭"}，与预期不符`);
  }

  const liveState = !live ? "not-asked" : "model" in live ? live.model : "unavailable";
  return { lines, newGame, live: liveState, problems: lines.filter((line) => line.level === "bad").length };
}

/** The closing lines: the count of problems, then what the settings predict and what the site said, each on its own. */
export function closingLines(result: Readiness): string[] {
  const zh = (model: "on" | "off") => (model === "on" ? "打开" : "关闭");
  const both = (en: string, zhText: string) => `${en} · ${zhText}`;
  const said = {
    "not-asked": both("The live site was not asked.", "没有询问线上站点。"),
    unavailable: both("The live site was asked but could not be read.", "询问了线上站点，但无法读取。"),
    on: both("The live site says the model is on.", "线上站点说模型打开。"),
    off: both("The live site says the model is off.", "线上站点说模型关闭。"),
  }[result.live];
  return [
    result.problems === 0 ? both("Nothing wrong.", "没有问题。") : both(`${result.problems} thing(s) to fix.`, `还有 ${result.problems} 项需要处理。`),
    both(`From these settings, a new game would start with the model ${result.newGame}.`, `按这些设置，新开的游戏会${zh(result.newGame)}模型。`),
    said,
  ];
}
