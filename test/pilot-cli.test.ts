import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createMetered, type TraceEvent } from "../src/metered";
import { FakeProvider } from "../src/provider/fake";
import type { ProviderRequest, ProviderResponse } from "../src/provider/types";
import { parseRunArgs } from "../src/run-args";
import { absoluteWorstNano, usdToNano } from "../src/spend/pricing";
import { memoryRunLock } from "../src/spend/run-lock";
import { MemorySpendStore } from "../src/spend/store";
import { lighthousePeople, lighthouseSkeleton } from "../src/writer/fixtures/lighthouse";
import { planPilot, type PilotConfig } from "../src/writer/pilot";
import { pilotCli, type PilotCliDeps, type PilotRuntime } from "../src/writer/pilot-cli";
import type { StoredAttempt } from "../src/writer/trial";

const usage = { inputTokens: 1_000, cachedTokens: 0, outputTokens: 500 };
const done = (value: unknown): ProviderResponse => ({ text: JSON.stringify(value), toolCalls: [], usage, finishReason: "stop" });
const names = (list: string) => list.split(/, | and /).map((n) => n.trim()).filter(Boolean);

/** A detective that reads only what it is shown: hear the keeper, inspect every record, accuse citing everything. */
function readingDetective(request: ProviderRequest): ProviderResponse {
  const brief = request.messages[0]!.content.split("\n");
  const lines = request.messages[1]!.content.split("\n");
  const act = (a: Record<string, unknown>) => done({ action: "accuse", topic: "none", inspection: "none", person: "none", cite: [], ...a });
  const note = lines.find((l) => l.includes(" is kept by "))!;
  const keeper = /is kept by (.+?)\. Hear/.exec(note)![1]!;
  const topic = lines.find((l) => /^- T\d+: ask /.test(l) && l.includes(`ask ${keeper}:`));
  if (topic) return act({ action: "ask", topic: topic.slice(2, topic.indexOf(":")) });
  const inspection = lines.find((l) => /^- I\d+: /.test(l));
  if (inspection) return act({ action: "inspect", inspection: inspection.slice(2, inspection.indexOf(":")) });
  const records = lines.filter((l) => /^- R\d+: /.test(l));
  const scene = /who was in the (.+?) is kept by/.exec(note)![1]!;
  const present = names(/\d\d:\d\d: (.+?) (?:was|were) here\./.exec(records.find((l) => l.toLowerCase().includes(`: ${scene}, `) && l.includes("here."))!)![1]!);
  const holders = names(/held by (.+?)\. Nobody else/.exec(records.find((l) => l.includes("held by"))!)![1]!);
  const motivated = records.filter((l) => l.includes("This is true of ")).flatMap((l) => names(/This is true of (.+?)\.$/.exec(l)![1]!));
  const culprit = present.filter((n) => holders.includes(n) && motivated.includes(n));
  const person = brief.find((l) => /^- P\d+: /.test(l) && l.includes(`: ${culprit[0]},`))!;
  return act({ action: "accuse", person: person.slice(2, person.indexOf(":")), cite: records.map((l) => l.slice(2, l.indexOf(":"))) });
}

/** The command line with only its runtime replaced: a fake provider behind the real spend guard, and a record of every call. */
async function setup(options: { envelope?: string; paid?: boolean; failOn?: string } = {}) {
  /** A request that never comes back: its outcome is unknown, and its hold is kept. */
  const lost = (): never => {
    throw new Error("connection lost");
  };
  const dir = mkdtempSync(join(tmpdir(), "pilot-cli-"));
  const config: Omit<PilotConfig, "game"> = { attempts: [1, 2].map((n) => ({ id: `p-${n}`, theme: `theme ${n}` })), suspects: 20, rooms: 5, dir, maxTurns: 27 };
  const provider = new FakeProvider((request) => (options.failOn && JSON.stringify(request.messages).includes(options.failOn) ? lost() : request.responseSchema?.name === "case_skeleton" ? done(lighthouseSkeleton) : request.responseSchema?.name === "case_people" ? done(lighthousePeople) : readingDetective(request)));
  const store = new MemorySpendStore();
  const envelope = options.envelope ?? "local";
  if (options.paid !== false) await store.allowPaid({ envelope, note: "test" });
  const trace: TraceEvent[] = [];
  const metered = createMetered({ inputBound: { tokensPerByte: 100 }, provider, store, envelope, limitNano: usdToNano(5), trace: (e) => trace.push(e) });
  const attempts = (): StoredAttempt[] => trace.filter((e) => ["settled", "retained", "settle-pending"].includes(e.outcome)).map((e) => ({ attemptId: e.attemptId, state: e.outcome === "settled" ? "settled" : "retained" }));
  const calls = { opened: 0, closed: 0 };
  const lock = memoryRunLock();
  const runtime = async (): Promise<PilotRuntime> => {
    calls.opened++;
    return { metered, store: { attempts: async () => attempts(), totals: (e) => store.totals(e) }, runLock: lock, config: { envelope }, close: async () => void calls.closed++ };
  };
  const cli = async (...argv: string[]) => {
    const lines: string[] = [];
    const code = await pilotCli(argv, { config, envelope: "local", runtime, print: (line) => lines.push(line) });
    return { code, out: lines.join("\n") };
  };
  /** The same command line with more of its options set: a run's limits, "--first". */
  const cliWith = async (extra: Partial<PilotCliDeps>, ...argv: string[]) => {
    const lines: string[] = [];
    const code = await pilotCli(argv, { config, envelope: "local", runtime, print: (line) => lines.push(line), ...extra });
    return { code, out: lines.join("\n") };
  };
  const withIds = (...ids: string[]) => pilotCli([], { config: { ...config, attempts: ids.map((id) => ({ id, theme: "x" })) }, envelope: "local", runtime, print: () => undefined });
  const sentIds = () => attempts().map((a) => a.attemptId);
  return { dir, config, provider, calls, cli, cliWith, sentIds, withIds };
}

describe("reading the arguments of a script that can spend", () => {
  const read = (...argv: string[]) => parseRunArgs(argv, { allowGame: true });

  it("reads the forms it knows", () => {
    expect(read()).toEqual({ ok: true, plan: false, game: 1 });
    expect(read("--plan")).toEqual({ ok: true, plan: true, game: 1 });
    expect(read("--game", "2")).toEqual({ ok: true, plan: false, game: 2 });
    expect(read("--game=2")).toEqual({ ok: true, plan: false, game: 2 });
    expect(read("--plan", "--game=12")).toEqual({ ok: true, plan: true, game: 12 });
    expect(read("--game", "3", "--plan")).toEqual({ ok: true, plan: true, game: 3 });
  });

  it("refuses everything else: unknown, mistyped, repeated, or a value it cannot read", () => {
    const bad: string[][] = [
      ["--plans"],
      ["-plan"],
      ["plan"],
      ["--Plan"],
      ["--plan=1"],
      ["--plan", "--plan"],
      ["--game"],
      ["--game="],
      ["--game", "--plan"],
      ["--game", "0"],
      ["--game", "-2"],
      ["--game", "02"],
      ["--game", "2.0"],
      ["--game", "1e1"],
      ["--game", " 2"],
      ["--game", "two"],
      ["--game", "9999999"],
      ["--game=2x"],
      ["--game", "1", "--game", "2"],
      ["--game=2", "--game=2"],
      ["--game", "2", "--game=3"],
      ["--games", "2"],
      ["--game2"],
      ["--game", "2", "extra"],
      ["2"],
      [""],
    ];
    for (const argv of bad) expect(read(...argv), argv.join(" ")).toMatchObject({ ok: false });
    // A script with no numbered games does not take the flag at all.
    expect(parseRunArgs(["--game", "2"], { allowGame: false })).toMatchObject({ ok: false });
    expect(parseRunArgs(["--game=2"], { allowGame: false })).toMatchObject({ ok: false });
    expect(parseRunArgs(["--plan"], { allowGame: false })).toEqual({ ok: true, plan: true, game: 1 });
  });
});

describe("the pilot's command line", () => {
  it("an argument it cannot read ends it before anything is connected, planned or sent", async () => {
    const t = await setup();
    for (const argv of [["--plans"], ["--game=x"], ["--game", "1", "--game", "2"], ["--game", "2", "--plans"], ["--plan", "--plan"], ["--game"], ["--game", "0"], ["extra"]]) {
      const r = await t.cli(...argv);
      expect(r.code, argv.join(" ")).toBe(1);
      expect(r.out, argv.join(" ")).toContain("Nothing was sent");
    }
    expect(t.calls).toEqual({ opened: 0, closed: 0 });
    expect(t.provider.dispatched).toBe(0);
    expect(readdirSync(t.dir)).toEqual([]);
  });

  it("a config whose attempt names could collide is refused before anything is connected", async () => {
    const t = await setup();
    await expect(t.withIds("case", "case.g2")).rejects.toThrow(RangeError);
    await expect(t.withIds("case", "case:g2")).rejects.toThrow(RangeError);
    await expect(t.withIds("case", "case")).rejects.toThrow(/share the id/);
    expect(t.calls).toEqual({ opened: 0, closed: 0 });
    expect(t.provider.dispatched).toBe(0);
  });

  it("--game=2 means game 2: with no saved case it sends nothing, and never writes one", async () => {
    for (const argv of [["--game=2"], ["--game", "2"]]) {
      const t = await setup();
      const r = await t.cli(...argv);
      expect(r.code).toBe(0);
      expect(r.out).toContain("Game 2 of 2 saved cases. No case is written.");
      expect(r.out).toContain("A run now would send at most 0 request(s).");
      expect(t.provider.dispatched).toBe(0);
      expect(t.calls).toEqual({ opened: 1, closed: 1 });
    }
  });

  it("runs game 1, then game 2 on the saved cases with detective requests only", async () => {
    const t = await setup();
    const dry = await t.cli("--plan");
    expect(dry.code).toBe(0);
    expect(dry.out).toContain("A run now would send at most 58 request(s).");
    expect(t.provider.dispatched).toBe(0);

    const first = await t.cli();
    expect(first.code).toBe(0);
    expect(first.out).toContain("THIS RUN ONLY: wrote 2, of which accepted 2; played 2, of which solved 2.");
    expect(t.provider.dispatched).toBe(2 * (2 + 7));
    const afterFirst = t.sentIds();

    // A mistyped dry run of game 2 sends nothing. Before, it ran.
    const typo = await t.cli("--game", "2", "--plans");
    expect(typo.code).toBe(1);
    expect(t.provider.dispatched).toBe(18);
    // The dry run, spelled right, sends nothing either and says what a run would send.
    const plan = await t.cli("--game", "2", "--plan");
    expect(plan.code).toBe(0);
    expect(plan.out).toContain("A run now would send at most 54 request(s).");
    expect(t.provider.dispatched).toBe(18);

    const second = await t.cli("--game=2");
    expect(second.code).toBe(0);
    expect(second.out).toContain("THE PILOT SO FAR, GAME 2");
    expect(second.out).toContain("played 2, solved 2");
    const turns = (id: string) => [1, 2, 3, 4, 5, 6, 7].map((n) => `${id}:g2:d${n}`);
    expect(t.sentIds().slice(afterFirst.length)).toEqual([...turns("p-1"), ...turns("p-2")]);
    expect(t.provider.requests.slice(18).every((r) => r.responseSchema?.name === "detective_action")).toBe(true);

    // Each game once: both again send nothing.
    expect((await t.cli()).code).toBe(0);
    expect((await t.cli("--game", "2")).code).toBe(0);
    expect(t.provider.dispatched).toBe(18 + 14);
    // Every time it connected, it closed.
    expect(t.calls.opened).toBe(t.calls.closed);
  });

  it("sends nothing on another envelope, or without paid requests authorized", async () => {
    const other = await setup({ envelope: "deployed" });
    const wrong = await other.cli();
    expect(wrong.code).toBe(1);
    expect(wrong.out).toContain('uses the "local" envelope only');
    expect(other.provider.dispatched).toBe(0);
    expect(other.calls).toEqual({ opened: 1, closed: 1 });

    const shut = await setup({ paid: false });
    const refused = await shut.cli();
    expect(refused.code).toBe(1);
    expect(refused.out).toContain("Paid requests are not authorized on this envelope. Nothing was sent.");
    expect((await shut.cli("--plan")).code).toBe(0);
    expect(shut.provider.dispatched).toBe(0);
    expect(shut.calls).toEqual({ opened: 2, closed: 2 });
  });
});

describe("a long run: two limits from the operator, and stages", () => {
  const STOP = "RUN_STOP_USD";
  const BOUND = "RUN_BOUND_USD";
  const limits = (env: Record<string, string | undefined>): Partial<PilotCliDeps> => ({ allowFirst: true, limits: { env, stop: STOP, bound: BOUND } });
  /** What one request costs with the usage the fake provider reports, and what one whole attempt does: two to write, seven detective turns. */
  const REQUEST = 1_000 * 100 + 500 * 500;
  const ATTEMPT = 9 * REQUEST;
  const usd = (nano: number) => (nano / 1e9).toFixed(9);
  const WRITER_HOLD = absoluteWorstNano(8_000);

  it("reads --first only where it is taken, and only as a whole number", () => {
    const read = (...argv: string[]) => parseRunArgs(argv, { allowGame: true, allowFirst: true });
    expect(read("--first", "10")).toEqual({ ok: true, plan: false, game: 1, first: 10 });
    expect(read("--first=3", "--plan")).toEqual({ ok: true, plan: true, game: 1, first: 3 });
    expect(read("--plan")).toEqual({ ok: true, plan: true, game: 1 });
    for (const argv of [["--first"], ["--first="], ["--first", "0"], ["--first", "-1"], ["--first", "1.5"], ["--first", "01"], ["--first", "ten"], ["--first", "2", "--first", "3"], ["--first=2", "--first=2"], ["--firsts", "2"]]) {
      expect(read(...argv), argv.join(" ")).toMatchObject({ ok: false });
    }
    expect(parseRunArgs(["--first", "2"], { allowGame: true })).toMatchObject({ ok: false });
  });

  it("will not start a run without both limits, and connects to nothing", async () => {
    const t = await setup();
    for (const env of [{}, { [STOP]: "0.1" }, { [BOUND]: "0.5" }, { [STOP]: "abc", [BOUND]: "0.5" }, { [STOP]: "0.1", [BOUND]: "-1" }, { [STOP]: "0", [BOUND]: "1" }, { [STOP]: "1e-1", [BOUND]: "1" }, { [STOP]: "0.5", [BOUND]: "0.1" }, { [STOP]: "", [BOUND]: "1" }]) {
      const r = await t.cliWith(limits(env));
      expect(r.code, JSON.stringify(env)).toBe(1);
      expect(r.out, JSON.stringify(env)).toContain("Nothing was sent");
    }
    // A limit that cannot be read stops a plan too: it must not be taken for no limit.
    expect((await t.cliWith(limits({ [STOP]: "abc", [BOUND]: "0.5" }), "--plan")).code).toBe(1);
    expect(t.calls).toEqual({ opened: 0, closed: 0 });
    expect(t.provider.dispatched).toBe(0);
  });

  it("prints a plan without limits, and says a run would refuse to start", async () => {
    const t = await setup();
    const r = await t.cliWith(limits({}), "--plan");
    expect(r.code).toBe(0);
    expect(r.out).toContain(`No limits are set (${STOP}, ${BOUND}), so a run would refuse to start.`);
    expect(r.out).toContain("one holds up to $0.326573 while it is out");
    // The last line agrees with that: it does not say a run would send.
    expect(r.out).toContain("No limits are set, so a run now would refuse to start and send nothing. With both limits set, a run would send at most 58 request(s), and fewer if a limit is reached first.");
    expect(r.out).not.toContain("A run now would send at most");
    // And when paid requests are closed as well, it names both things a person has to do.
    const closed = await setup({ paid: false });
    expect((await closed.cliWith(limits({}), "--plan")).out).toContain("No limits are set and paid requests are not authorized, so a run now would refuse to start and send nothing. With both limits set and paid requests authorized by a person, a run would send at most 58 request(s)");
    expect(t.provider.dispatched).toBe(0);
  });

  it("says what the two limits mean, and how much room lies between them", async () => {
    const t = await setup();
    const r = await t.cliWith(limits({ [STOP]: "0.1", [BOUND]: "0.5" }), "--plan");
    expect(r.out).toContain("stop $0.100000 (once the run's committed spend reaches it, no further attempt is started; the stop never ends an attempt that has begun)");
    expect(r.out).toContain("Bound $0.500000 (no request is sent if the run's committed spend plus that request's full hold would pass it)");
    expect(r.out).toContain("Past the stop there is room for $0.073427 more before the bound refuses a request. An attempt that needs more than that is ended half way by the bound: a case stays resumable from its saved skeleton, a game does not");
    // A bound too close to the stop, or too small for one request, is said plainly.
    expect((await t.cliWith(limits({ [STOP]: "0.3", [BOUND]: "0.4" }), "--plan")).out).toContain("requests will be refused by the bound before the stop is reached: from $0.073427 of committed spend on");
    expect((await t.cliWith(limits({ [STOP]: "0.1", [BOUND]: "0.2" }), "--plan")).out).toContain("With this bound not one request can be sent: the smallest hold is $0.319073.");
    // Between the two sizes of hold, a detective turn fits and a request that writes does not.
    expect((await t.cliWith(limits({ [STOP]: "0.1", [BOUND]: "0.32" }), "--plan")).out).toContain("With this bound no request that writes a case can be sent (one holds $0.326573); a detective turn ($0.319073) can.");
    expect(t.provider.dispatched).toBe(0);
  });

  it("--first N plans and runs the first N attempts only, and a larger N goes on from there", async () => {
    const t = await setup();
    const env = { [STOP]: "1", [BOUND]: "2" };
    const plan = await t.cliWith(limits(env), "--first", "1", "--plan");
    expect(plan.out).toContain("1 attempts of 20 suspects");
    expect(plan.out).toContain("p-1");
    expect(plan.out).not.toContain("p-2");
    const too = await t.cliWith(limits(env), "--first", "3");
    expect(too.code).toBe(1);
    expect(too.out).toContain("--first 3 is more than the 2 attempts there are. Nothing was sent.");
    expect(t.calls.opened).toBe(1);

    const first = await t.cliWith(limits(env), "--first", "1");
    expect(first.code).toBe(0);
    expect(t.sentIds().every((id) => id.startsWith("p-1:"))).toBe(true);
    expect(t.sentIds()).toHaveLength(9);
    const both = await t.cliWith(limits(env), "--first", "2");
    expect(both.code).toBe(0);
    expect(t.sentIds().filter((id) => id.startsWith("p-2:"))).toHaveLength(9);
    // Nothing of the first attempt went out twice.
    expect(new Set(t.sentIds()).size).toBe(18);
    expect(t.provider.dispatched).toBe(18);
  });

  it("ends at the stop between attempts, with the attempt in progress finished", async () => {
    const t = await setup();
    // The stop is under the cost of one attempt: the first is finished, the second is never started.
    const env = { [STOP]: usd(ATTEMPT - 1), [BOUND]: "1" };
    const run = await t.cliWith(limits(env));
    expect(run.code).toBe(0);
    expect(run.out).toContain(`The stop was reached: this run has committed $${(ATTEMPT / 1e9).toFixed(6)}`);
    expect(run.out).toContain("the rest of the list is untouched and can be run later");
    expect(run.out).toContain(`This run committed $${(ATTEMPT / 1e9).toFixed(6)} by its own count.`);
    expect(t.sentIds()).toHaveLength(9);
    expect(t.sentIds().every((id) => id.startsWith("p-1:"))).toBe(true);
    // The limits count one run. The next run starts at zero and takes the next attempt.
    const next = await t.cliWith(limits(env));
    expect(next.code).toBe(0);
    expect(t.sentIds()).toHaveLength(18);
    expect(t.provider.dispatched).toBe(18);
  });

  it("refuses a request at the bound before the guard is asked, so its id is still unused", async () => {
    const t = await setup();
    // Room for the first request's hold and nothing more: the second request of the first attempt is refused.
    const tight = { [STOP]: "0.0001", [BOUND]: usd(WRITER_HOLD + REQUEST - 1) };
    const run = await t.cliWith(limits(tight));
    expect(run.code).toBe(1);
    expect(run.out).toContain("STOPPED: refused:run-bound. No further attempt was started.");
    expect(t.sentIds()).toEqual(["p-1:skeleton"]);
    expect(t.provider.dispatched).toBe(1);
    // The refused request was never reserved: a later run with room picks the attempt up from its saved skeleton.
    const plan = await t.cliWith(limits({ [STOP]: "1", [BOUND]: "2" }), "--first", "1", "--plan");
    expect(plan.out).toContain("writer: 1 request from its saved skeleton");
    const later = await t.cliWith(limits({ [STOP]: "1", [BOUND]: "2" }));
    expect(later.code).toBe(0);
    expect(new Set(t.sentIds()).size).toBe(18);
    expect(t.provider.dispatched).toBe(18);

    // A bound under one hold sends nothing at all.
    const none = await setup();
    const r = await none.cliWith(limits({ [STOP]: "0.1", [BOUND]: "0.2" }));
    expect(r.code).toBe(1);
    expect(none.provider.dispatched).toBe(0);
    expect(none.sentIds()).toEqual([]);
  });

  it("caps the games of the whole list, across runs and stages, and goes on writing", async () => {
    const t = await setup();
    const three = { ...t.config, attempts: [1, 2, 3].map((n) => ({ id: `p-${n}`, theme: `theme ${n}` })) };
    const series = (env: Record<string, string | undefined>): Partial<PilotCliDeps> => ({ ...limits(env), config: three, maxGames: 2, allowGame: false });
    const env = { [STOP]: "1", [BOUND]: "2" };
    const plan = await t.cliWith(series(env), "--plan");
    expect(plan.out).toContain("The whole list of 3 may start at most 2 games, ever, across runs and stages, counting any that were interrupted: 0 started so far, 2 left.");
    // Three cases to write, two games of up to 27 turns: 60, not 87.
    expect(plan.out).toContain("At most 60 requests in all, ever.");
    expect(plan.out).toContain("A run now would send at most 60 request(s).");
    // A series with a cap takes no "--game N": a second game of a case would be a game more.
    const again = await t.cliWith(series(env), "--game", "2");
    expect(again.code).toBe(1);
    expect(again.out).toContain('unknown argument "--game"');
    expect(again.out).toContain("Usage: [--first N] [--plan]");

    // In stages: the first stage plays one game, the second plays one more and writes the third case without playing it.
    expect((await t.cliWith(series(env), "--first", "1")).code).toBe(0);
    expect(t.sentIds()).toHaveLength(9);
    const rest = await t.cliWith(series(env), "--first", "3");
    expect(rest.code).toBe(0);
    expect(rest.out).toContain("not played: the series has started all its games; the case is saved");
    expect(t.sentIds().filter((id) => id.startsWith("p-2:"))).toHaveLength(9);
    expect(t.sentIds().filter((id) => id.startsWith("p-3:"))).toEqual(["p-3:skeleton", "p-3:people"]);
    expect(t.provider.dispatched).toBe(20);

    // Afterwards nothing is left to send, and the plan says why the third case has no game.
    const after = await t.cliWith(series(env), "--plan");
    expect(after.out).toContain("2 started so far, 0 left");
    expect(after.out).toContain("game closed (the series has started all 2 of its games)");
    expect((await t.cliWith(series(env))).code).toBe(0);
    expect(t.provider.dispatched).toBe(20);
  });

  it("counts a game that was started and interrupted, and looks at the whole list for it", () => {
    const t = { attempts: [{ id: "p-1", theme: "x" }], series: [1, 2, 3].map((n) => ({ id: `p-${n}`, theme: "x" })), suspects: 20, rooms: 5, dir: mkdtempSync(join(tmpdir(), "pilot-plan-")), maxTurns: 27, maxGames: 1 };
    const ok = (attemptId: string): StoredAttempt => ({ attemptId, state: "settled" });
    // p-3's game was begun in an earlier run and never finished: one settled turn, nothing saved. It was the series' one game.
    const plan = planPilot(t, [ok("p-3:skeleton"), ok("p-3:people"), ok("p-3:d1")]);
    expect(plan.games).toEqual({ started: 1, left: 0 });
    expect(plan.rows[0]!.game).toMatchObject({ kind: "closed", why: ["the series has started all 1 of its games", "这一系列的 1 局已经全部开过"] });
    // The case of p-1 may still be written.
    expect(plan.most).toBe(2);
    // Without a cap nothing is counted and every row may play.
    const open = planPilot({ ...t, maxGames: undefined as unknown as number }, []);
    expect(open.games).toBeUndefined();
    expect(open.most).toBe(29);
    expect(() => planPilot({ ...t, maxGames: -1 }, [])).toThrow(RangeError);
    expect(() => planPilot({ ...t, maxGames: 1.5 }, [])).toThrow(RangeError);
  });

  it("stops for an unresolved request anywhere in the list, not only among the first N", async () => {
    // The skeleton request of the second attempt never comes back: its outcome is unknown.
    const t = await setup({ failOn: "theme 2" });
    const env = { [STOP]: "1", [BOUND]: "2" };
    const first = await t.cliWith(limits(env), "--first", "2");
    expect(first.code).toBe(1);
    expect(t.sentIds().filter((id) => id.startsWith("p-2:"))).toEqual(["p-2:skeleton"]);
    const sent = t.provider.dispatched;
    // Asking for the first attempt only does not hide it.
    const plan = await t.cliWith(limits(env), "--first", "1", "--plan");
    expect(plan.out).toContain("1 request(s) of this pilot have an unknown outcome (p-2:skeleton: retained)");
    expect(plan.out).toContain("A run now would send nothing.");
    const run = await t.cliWith(limits(env), "--first", "1");
    expect(run.code).toBe(1);
    expect(t.provider.dispatched).toBe(sent);
    // The plan function itself: the work is narrowed, the check is not.
    const narrowed = planPilot({ ...t.config, attempts: t.config.attempts.slice(0, 1), series: t.config.attempts }, [{ attemptId: "p-2:skeleton", state: "retained" }]);
    expect(narrowed.unresolved).toEqual([{ attemptId: "p-2:skeleton", state: "retained" }]);
    expect(narrowed.most).toBe(0);
  });

  it("leaves the pilot as it was when no limits are asked for", async () => {
    const t = await setup();
    const r = await t.cli("--first", "1");
    expect(r.code).toBe(1);
    expect(r.out).toContain('unknown argument "--first"');
    expect((await t.cli()).code).toBe(0);
    expect(t.provider.dispatched).toBe(18);
  });
});
