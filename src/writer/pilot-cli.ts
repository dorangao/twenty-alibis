import { DETECTIVE_OUTPUT_TOKENS } from "../agents/detective";
import type { Metered } from "../metered";
import { parseRunArgs } from "../run-args";
import { absoluteWorstNano, nanoToUsd } from "../spend/pricing";
import type { RunLock } from "../spend/run-lock";
import type { EnvelopeTotals } from "../spend/store";
import { pilotTotals, planPilot, runCounts, runPilot, type PilotConfig } from "./pilot";
import { limitedMetered, readRunLimits } from "./run-limits";
import { PEOPLE_OUTPUT_TOKENS, SKELETON_OUTPUT_TOKENS } from "./write";
import { checkAttempts, type StoredAttempt } from "./trial";

/** What the pilot's command line needs from the real spend guard. Tests hand it a fake. */
export interface PilotRuntime {
  metered: Metered;
  store: { attempts(envelope: string): Promise<readonly StoredAttempt[]>; totals(envelope: string): Promise<EnvelopeTotals> };
  runLock: RunLock;
  config: { envelope: string };
  close(): Promise<void>;
}

export interface PilotCliDeps {
  /** The pilot, without a game number: the arguments choose the game. */
  config: Omit<PilotConfig, "game">;
  /** The one envelope this pilot may use. */
  envelope: string;
  /** Connects to the spend guard. Called only once the arguments have been read and accepted. */
  runtime: () => Promise<PilotRuntime>;
  print: (line: string) => void;
  /** Whether "--first N" is taken: work on the first N attempts of the list only. */
  allowFirst?: boolean;
  /** Whether "--game N" is taken. True unless said otherwise. A series with a cap on its games takes none. */
  allowGame?: boolean;
  /** The most games the whole list may start, ever: see `PilotConfig.maxGames`. */
  maxGames?: number;
  /**
   * When given, a run needs two dollar limits from the person who starts it, read from
   * these two names in `env`, and has no default for either: see run-limits.ts. A plan may
   * be printed without them.
   */
  limits?: { env: Record<string, string | undefined>; stop: string; bound: string };
}

const both = (en: string, zh: string): string => `${en} · ${zh}`;

/**
 * The pilot's command line, as a function: read the arguments, say the plan, and run it if
 * that was asked for and is allowed. Returns the exit code.
 *
 * The arguments are read whole before anything else happens. An argument this does not know,
 * one given twice, or a game number it cannot read ends it there: nothing is connected,
 * nothing is planned, nothing is sent.
 */
export async function pilotCli(argv: readonly string[], deps: PilotCliDeps): Promise<number> {
  const print = deps.print;
  const say = (en: string, zh: string): void => print(both(en, zh));
  const allowGame = deps.allowGame ?? true;
  const usage = [deps.allowFirst ? "[--first N]" : "", allowGame ? "[--game N]" : "", "[--plan]"].filter(Boolean).join(" ");
  const args = parseRunArgs(argv, { allowGame, allowFirst: deps.allowFirst ?? false });
  if (!args.ok) {
    say(`${args.why[0]}. Usage: ${usage}. Nothing was sent.`, `${args.why[1]}。用法：${usage}。未发送任何内容。`);
    return 1;
  }
  const game = args.game;
  if (args.first !== undefined && args.first > deps.config.attempts.length) {
    say(`--first ${args.first} is more than the ${deps.config.attempts.length} attempts there are. Nothing was sent.`, `--first ${args.first} 超过了总共 ${deps.config.attempts.length} 次尝试。未发送任何内容。`);
    return 1;
  }
  // The limits are read whole before anything is connected, like the arguments: one that cannot be read must not become no limit.
  const read = deps.limits ? readRunLimits(deps.limits.env, deps.limits) : null;
  if (read && !read.ok) {
    say(`${read.why[0]}. Nothing was sent.`, `${read.why[1]}。未发送任何内容。`);
    return 1;
  }
  const limits = read?.ok ? read.limits : null;
  if (deps.limits && !limits && !args.plan) {
    say(
      `A run needs both of its limits, set by the person running it: ${deps.limits.stop} and ${deps.limits.bound}. Neither has a default. Nothing was sent.`,
      `运行需要由操作者设定两个限额：${deps.limits.stop} 和 ${deps.limits.bound}。两者都没有默认值。未发送任何内容。`,
    );
    return 1;
  }
  // "--first N" narrows the work, not the safety checks: the whole list stays the series.
  const config: PilotConfig = {
    ...deps.config,
    attempts: args.first !== undefined ? deps.config.attempts.slice(0, args.first) : deps.config.attempts,
    series: deps.config.attempts,
    ...(deps.maxGames !== undefined ? { maxGames: deps.maxGames } : {}),
    game,
  };
  // A config this cannot run is refused here, before anything is connected.
  checkAttempts(config);
  const usd = (nano: number) => `$${nanoToUsd(nano).toFixed(6)}`;

  const runtime = await deps.runtime();
  const envelope = runtime.config.envelope;
  if (envelope !== deps.envelope) {
    say(`This pilot uses the "${deps.envelope}" envelope only; this terminal is set to "${envelope}". Nothing was sent.`, `本试跑只使用额度 "${deps.envelope}"，当前终端设置的是 "${envelope}"。未发送任何内容。`);
    await runtime.close();
    return 1;
  }
  const stored = await runtime.store.attempts(envelope);
  const plan = planPilot(config, stored);
  const paidOpen = Boolean((await runtime.store.totals(envelope)).paidAllowed);
  const perAttempt = (game === 1 ? 2 : 0) + config.maxTurns;
  /** The most the attempts in hand could ever send: every case written, and as many games as may be played. */
  const ceiling = config.attempts.length * (game === 1 ? 2 : 0) + Math.min(config.attempts.length, config.maxGames ?? config.attempts.length) * config.maxTurns;

  if (game === 1)
    say(
      `${config.attempts.length} attempts of ${config.suspects} suspects and ${config.rooms} rooms. Each sends at most ${perAttempt} requests: 2 to write the case, then up to ${config.maxTurns} detective turns. At most ${ceiling} requests in all, ever.`,
      `共 ${config.attempts.length} 次尝试，每次 ${config.suspects} 名嫌疑人、${config.rooms} 个房间。每次最多 ${perAttempt} 个请求：2 个用于写案件，之后侦探最多 ${config.maxTurns} 轮。总共最多 ${ceiling} 个请求，且只此一次。`,
    );
  else
    say(
      `Game ${game} of ${config.attempts.length} saved cases. No case is written. Each case gets up to ${config.maxTurns} detective turns of at most ${DETECTIVE_OUTPUT_TOKENS} output tokens each. At most ${config.attempts.length * perAttempt} requests in all for this game, ever.`,
      `${config.attempts.length} 份已保存案件的第 ${game} 局。不写任何案件。每份案件侦探最多 ${config.maxTurns} 轮，每轮输出最多 ${DETECTIVE_OUTPUT_TOKENS} 个 token。这一局总共最多 ${config.attempts.length * perAttempt} 个请求，且只此一次。`,
    );
  if (plan.games)
    say(
      `The whole list of ${deps.config.attempts.length} may start at most ${config.maxGames} games, ever, across runs and stages, counting any that were interrupted: ${plan.games.started} started so far, ${plan.games.left} left. A case written after that is saved and not played.`,
      `整个清单（${deps.config.attempts.length} 次尝试）最多开 ${config.maxGames} 局，跨运行、跨阶段只此一次，被中断的也算：目前已开 ${plan.games.started} 局，还剩 ${plan.games.left} 局。之后写出的案件只保存，不对局。`,
    );
  if (deps.limits) {
    // The holds of what this plan could send: a request that writes, and a detective turn. The largest is what the bound must leave room for beyond the stop.
    const writes = plan.rows.some((r) => r.writer.most > 0);
    const plays = plan.rows.some((r) => r.game.most > 0);
    const writerHold = absoluteWorstNano(Math.max(SKELETON_OUTPUT_TOKENS, PEOPLE_OUTPUT_TOKENS));
    const turnHold = absoluteWorstNano(DETECTIVE_OUTPUT_TOKENS);
    const holds = [...(writes ? [writerHold] : []), ...(plays ? [turnHold] : [])];
    const hold = holds.length > 0 ? Math.max(...holds) : Math.max(writerHold, turnHold);
    const smallest = holds.length > 0 ? Math.min(...holds) : Math.min(writerHold, turnHold);
    say(
      `What a request will be billed is not known before it is sent: the API limits output, not billed input. Requests go one at a time, and one holds up to ${usd(hold)} while it is out.`,
      `一个请求会被计多少费，发送之前无法确知：接口只限制输出，不限制计费的输入。请求一次只发一个，在途时最多保留 ${usd(hold)}。`,
    );
    if (limits) {
      say(
        `Limits set for this run, counting this run only: stop ${usd(limits.stopNano)} (once the run's committed spend reaches it, no further attempt is started; the stop never ends an attempt that has begun). Bound ${usd(limits.boundNano)} (no request is sent if the run's committed spend plus that request's full hold would pass it). Committed means confirmed cost, plus the full hold of any request whose cost is not confirmed.`,
        `本次运行设定的限额（只计本次运行）：停止线 ${usd(limits.stopNano)}（本次运行的已占用金额一到这个数，就不再开始新的尝试；停止线不会中断已经开始的尝试）。硬上限 ${usd(limits.boundNano)}（如果本次运行的已占用金额加上某个请求的全额保留会超过它，这个请求就不发送）。已占用 = 已确认的费用，加上费用未确认的请求的全额保留。`,
      );
      const room = limits.boundNano - limits.stopNano - hold;
      if (limits.boundNano < smallest) say(`With this bound not one request can be sent: the smallest hold is ${usd(smallest)}.`, `按这个硬上限，一个请求也发不出去：最小的一次保留也要 ${usd(smallest)}。`);
      else if (limits.boundNano < hold)
        say(
          `With this bound no request that writes a case can be sent (one holds ${usd(writerHold)}); a detective turn (${usd(turnHold)}) can.`,
          `按这个硬上限，写案件的请求发不出去（一次保留 ${usd(writerHold)}）；侦探的回合（${usd(turnHold)}）可以。`,
        );
      else if (room < 0)
        say(
          `The bound is less than one full hold above the stop, so requests will be refused by the bound before the stop is reached: from ${usd(limits.boundNano - hold)} of committed spend on. A request refused that way can end a case or a game half way.`,
          `硬上限比停止线高出不到一次全额保留，所以在到达停止线之前，请求就会被硬上限拒绝：已占用达到 ${usd(limits.boundNano - hold)} 之后就会这样。这样被拒绝的请求可能让一个案件或一局对局停在半途。`,
        );
      else
        say(
          `Past the stop there is room for ${usd(room)} more before the bound refuses a request. An attempt that needs more than that is ended half way by the bound: a case stays resumable from its saved skeleton, a game does not, since a game that has started is never started again.`,
          `越过停止线之后，在硬上限拒绝请求之前还有 ${usd(room)} 的空间。一次尝试如果需要的比这更多，就会被硬上限中途打断：案件可以从保存的骨架继续，对局不行，因为开过的对局不会再开。`,
        );
    } else {
      say(`No limits are set (${deps.limits.stop}, ${deps.limits.bound}), so a run would refuse to start.`, `没有设定限额（${deps.limits.stop}、${deps.limits.bound}），运行会拒绝开始。`);
    }
  }
  const blocked: [string, string] | null =
    plan.unresolved.length > 0
      ? ["blocked: requests of this pilot are unresolved", "受阻：本试跑有请求结果不明"]
      : !paidOpen
        ? ["blocked: paid requests are not authorized", "受阻：未授权付费请求"]
        : null;
  for (const row of plan.rows) {
    const writer = row.writer.kind === "closed" ? `writer closed (${row.writer.why[0]})` : row.writer.kind === "resume" ? "writer: 1 request from its saved skeleton" : "writer: 2 requests";
    const play = row.game.kind === "closed" ? `game closed (${row.game.why[0]})` : `game: up to ${row.game.most} requests`;
    const state = row.most === 0 ? both("nothing to send", "没有可发送的") : blocked ? both(...blocked) : both(`would send up to ${row.most}`, `最多发送 ${row.most} 个`);
    print(`  ${row.attempt.id}  ${state}  |  ${writer}; ${play}  |  ${row.attempt.theme}`);
  }
  // The plan's own total: with a cap on games it is less than the rows added up.
  const most = plan.unresolved.length > 0 ? 0 : plan.most;
  const unset = Boolean(deps.limits) && !limits;
  if (plan.unresolved.length > 0) {
    say(
      `${plan.unresolved.length} request(s) of this pilot have an unknown outcome (${plan.unresolved.map((a) => `${a.attemptId}: ${a.state}`).join(", ")}). Reconcile them with the dashboard first (npm run spend -- attempts). A run now would send nothing.`,
      `本试跑有 ${plan.unresolved.length} 个请求结果不明（${plan.unresolved.map((a) => `${a.attemptId}: ${a.state}`).join("，")}）。请先对照后台核对（npm run spend -- attempts）。现在运行不会发送任何内容。`,
    );
  } else if (unset) {
    say(
      `No limits are set${paidOpen ? "" : " and paid requests are not authorized"}, so a run now would refuse to start and send nothing. With both limits set${paidOpen ? "" : " and paid requests authorized by a person"}, a run would send at most ${most} request(s), and fewer if a limit is reached first.`,
      `没有设定限额${paidOpen ? "" : "，付费请求也未授权"}，所以现在运行会拒绝开始，不会发送任何内容。两个限额都设定${paidOpen ? "" : "、并经人授权付费请求"}之后，一次运行最多发送 ${most} 个请求；如果先碰到限额，会更少。`,
    );
  } else if (!paidOpen) {
    say(`Paid requests are not authorized, so a run now would send nothing. Once a person authorizes them, a run would send at most ${most} request(s).`, `未授权付费请求，现在运行不会发送任何内容。经人授权后，一次运行最多发送 ${most} 个请求。`);
  } else {
    say(`A run now would send at most ${most} request(s).`, `现在运行最多发送 ${most} 个请求。`);
  }

  if (args.plan || plan.unresolved.length > 0) {
    await runtime.close();
    return args.plan ? 0 : 1;
  }
  if (!paidOpen) {
    say("Paid requests are not authorized on this envelope. Nothing was sent.", "该额度未授权付费请求。未发送任何内容。");
    await runtime.close();
    return 1;
  }
  const before = await runtime.store.totals(envelope);
  say(`Envelope "${envelope}": ${usd(before.committedNano)} committed before the run.`, `额度 "${envelope}"：运行前已占用 ${usd(before.committedNano)}。`);

  const limited = limits ? limitedMetered(runtime.metered, limits) : null;
  const run = await runPilot(config, {
    metered: limited?.metered ?? runtime.metered,
    ...(limited ? { shouldStop: limited.stop } : {}),
    // The lease lives in the same Redis as the counter, so it holds across terminals and checkouts.
    lock: runtime.runLock,
    // Read again once this run holds the lease: the plan printed above was made before it.
    stored: () => runtime.store.attempts(envelope),
    onEntry: (entry) => {
      const { attempt, writer, game, ms } = entry;
      print(`\n${attempt.id}  ${attempt.theme}  (${ms} ms)`);
      if (writer) {
        for (const u of writer.usage) print(`  ${u.step.padEnd(16)} in ${u.inputTokens} (cached ${u.cachedTokens}) | out ${u.outputTokens} (reasoning ${u.reasoningTokens ?? "?"}) | finish ${u.finishReason ?? "?"}`);
        print(`  ${writer.accepted ? both("case ACCEPTED", "案件通过") : both(`case refused at: ${writer.failedAt}`, `案件未通过，停在：${writer.failedAt}`)} | ${writer.requests} request(s) | ${usd(writer.costNano)}`);
        for (const reason of writer.reasons.slice(0, 8)) print(`    - ${reason}`);
        for (const note of writer.notes) print(`    note: ${note}`);
        if (writer.case) print(`  ${writer.case.title.en} · ${writer.case.title.zh}`);
      }
      if (entry.unplayed) print(`  ${both("not played: the series has started all its games; the case is saved", "未对局：这一系列的对局已经全部开过；案件已保存")}`);
      if (game) {
        print(`  ${both(`detective: ${game.outcome}`, `侦探：${game.outcome}`)} | ${game.turns} turn(s), ${game.actions} action(s) | ${game.requests} request(s) | ${usd(game.costNano)}`);
        for (const step of game.steps) print(`    ${String(step.turn).padStart(2)}. ${step.used ? "" : "(not used) "}${step.did}`);
        if (game.verdict && game.outcome !== "solved") print(`    missing: ${game.verdict.missing.join(", ") || "nothing"} | not ruled out: ${game.verdict.open.length}`);
      }
    },
  });
  if (run.lockedBy) {
    say(`Another run of this pilot already holds the lease on this envelope. Nothing was sent.`, `另一个试跑进程已经占用这个额度的运行许可。未发送任何内容。`);
    await runtime.close();
    return 1;
  }
  if (run.blocked) {
    say("Requests of this pilot became unresolved before this run was admitted. Nothing was sent.", "在本次运行获准之前，本试跑已有请求结果不明。未发送任何内容。");
    await runtime.close();
    return 1;
  }
  if (run.stoppedBy === "run-stop" && limited && limits)
    say(
      `The stop was reached: this run has committed ${usd(limited.committedNano())}, and its stop is ${usd(limits.stopNano)}. No further attempt was started; the rest of the list is untouched and can be run later.`,
      `已到达停止线：本次运行已占用 ${usd(limited.committedNano())}，停止线是 ${usd(limits.stopNano)}。没有再开始后面的尝试；清单里剩下的没有动，可以以后再运行。`,
    );
  else if (run.stoppedBy) say(`STOPPED: ${run.stoppedBy}. No further attempt was started.`, `已停止：${run.stoppedBy}。没有再开始后面的尝试。`);
  if (limited) say(`This run committed ${usd(limited.committedNano())} by its own count.`, `按本次运行自己的计数，已占用 ${usd(limited.committedNano())}。`);

  print("");
  say("Summary", "汇总");
  const counts = runCounts(run);
  const requests = run.entries.reduce((sum, e) => sum + (e.writer?.requests ?? 0) + (e.game?.requests ?? 0), 0);
  const cost = run.entries.reduce((sum, e) => sum + (e.writer?.costNano ?? 0) + (e.game?.costNano ?? 0), 0);
  say(
    `THIS RUN ONLY: wrote ${counts.attempted}, of which accepted ${counts.accepted}; played ${counts.played}, of which solved ${counts.solved}. ${requests} request(s), ${usd(cost)} confirmed.`,
    `仅本次运行：写了 ${counts.attempted} 份，其中通过 ${counts.accepted} 份；对局 ${counts.played} 局，其中破案 ${counts.solved} 局。共 ${requests} 个请求，已确认费用 ${usd(cost)}。`,
  );
  // The state of the pilot, whichever runs did the work: made again from the saved replies and the store's records.
  const totals = await pilotTotals(config, await runtime.store.attempts(envelope));
  say(
    `THE PILOT SO FAR, GAME ${game}, rebuilt from the saved replies and the spend store: attempted ${totals.attempted}, accepted by the gates ${totals.accepted}, played ${totals.played}, solved ${totals.solved}.`,
    `试跑至今（第 ${game} 局，由已保存的回复和额度存储重建）：尝试 ${totals.attempted}，通过关卡 ${totals.accepted}，已对局 ${totals.played}，破案 ${totals.solved}。`,
  );
  for (const row of totals.rows) print(`  ${row.id}  ${row.attempted ? "attempted" : "not attempted"}  ${row.accepted ? "accepted" : "not accepted"}  ${row.game}${row.turns ? ` in ${row.turns} turn(s)` : ""}${row.note ? `  (${row.note})` : ""}`);
  const after = await runtime.store.totals(envelope);
  say(
    `Envelope now: settled ${usd(after.settledNano)}, kept for unknown outcomes ${usd(after.retainedNano)}, committed ${usd(after.committedNano)}.${after.suspended ? ` SUSPENDED: ${after.suspended}` : ""}`,
    `额度现状：已结算 ${usd(after.settledNano)}，结果不明而保留 ${usd(after.retainedNano)}，已占用 ${usd(after.committedNano)}。${after.suspended ? "额度已停用。" : ""}`,
  );
  await runtime.close();
  // Reaching the stop is the run ending as planned. Anything else that stopped it is trouble.
  return run.stoppedBy && run.stoppedBy !== "run-stop" ? 1 : 0;
}
