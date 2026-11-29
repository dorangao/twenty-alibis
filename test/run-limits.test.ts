import { describe, expect, it } from "vitest";
import type { Metered, MeteredRequest, MeteredResult } from "../src/metered";
import { absoluteWorstNano, usdToNano } from "../src/spend/pricing";
import { dollarsToNano, limitedMetered, readRunLimits } from "../src/writer/run-limits";
import { SCALE_BOUND_ENV, SCALE_STOP_ENV, SCALE_THEMES, scaleAttempts } from "../src/writer/scale-themes";
import { ATTEMPT_ID } from "../src/writer/trial";

const names = { stop: "S", bound: "B" };

describe("a run's two limits are read from the person who starts it", () => {
  it("is null when neither is set, and both when both are", () => {
    expect(readRunLimits({}, names)).toEqual({ ok: true, limits: null });
    expect(readRunLimits({ S: "0.5", B: "1.25" }, names)).toEqual({ ok: true, limits: { stopNano: usdToNano(0.5), boundNano: usdToNano(1.25) } });
    expect(readRunLimits({ S: ".5", B: "1." }, names)).toEqual({ ok: true, limits: { stopNano: usdToNano(0.5), boundNano: usdToNano(1) } });
    expect(readRunLimits({ S: "1", B: "1" }, names)).toMatchObject({ ok: true });
  });

  it("refuses one without the other, anything that is not a plain amount above zero, and a bound under the stop", () => {
    const bad: Record<string, string | undefined>[] = [
      { S: "0.5" },
      { B: "1" },
      { S: "", B: "1" },
      { S: "0", B: "1" },
      { S: "0.0", B: "1" },
      { S: "-0.5", B: "1" },
      { S: "+0.5", B: "1" },
      { S: "1e-1", B: "1" },
      { S: "0x1", B: "1" },
      { S: "$0.5", B: "1" },
      { S: "0.5 ", B: "1" },
      { S: "0,5", B: "1" },
      { S: "half", B: "1" },
      { S: ".", B: "1" },
      { S: "Infinity", B: "1" },
      { S: "0.5", B: "NaN" },
      { S: "0.5", B: "0.4" },
      // Finer than a nanodollar: it would round to another amount, or to nothing.
      { S: "0.0000000001", B: "1" },
      { S: "0.5000000001", B: "1" },
      // A bound under its stop by less than a nanodollar would round to equal.
      { S: "0.5", B: "0.4999999999" },
      // Too large to count exactly, up to a number that reads as infinity.
      { S: "0.5", B: "1234567" },
      { S: "0.5", B: "9".repeat(309) },
      { S: "0.5", B: "1" + "0".repeat(400) + ".5" },
    ];
    for (const env of bad) expect(readRunLimits(env, names), JSON.stringify(env)).toMatchObject({ ok: false });
    expect(readRunLimits({ S: "0.5" }, names)).toMatchObject({ why: ["B is not set; both limits are needed", "没有设定 B；两个限额都需要"] });
    // A very long value is not printed back whole.
    const long = readRunLimits({ S: "0.5", B: "9".repeat(309) }, names);
    expect(long.ok === false && long.why[0].length).toBeLessThan(220);
  });

  it("reads an amount to whole nanodollars exactly", () => {
    expect(dollarsToNano("0.000000001")).toBe(1);
    expect(dollarsToNano("0.12")).toBe(120_000_000);
    expect(dollarsToNano("1.65")).toBe(1_650_000_000);
    expect(dollarsToNano("999999.999999999")).toBe(999_999_999_999_999);
    expect(dollarsToNano("007")).toBe(7_000_000_000);
    for (const text of ["", ".", "0", "0.000000000", "1e3", "-1", "0.0000000001", "1234567", "1,5", " 1", "1 ", "NaN", "Infinity"]) expect(dollarsToNano(text), text).toBeNull();
  });
});

describe("the limits stand in front of the spend guard", () => {
  const request = (attemptId: string, maxOutputTokens = 1_000): MeteredRequest => ({ step: "t", promptId: "p", attemptId, messages: [{ role: "user", content: "q" }], maxOutputTokens });
  const HOLD = absoluteWorstNano(1_000);
  const settled = (attemptId: string, costNano: number): MeteredResult => ({ ok: true, attemptId, response: { text: "x", toolCalls: [] }, costNano, settled: true, breached: false });
  /** A guard that answers what it is told to, and counts what reached it. */
  const guard = (answer: (request: MeteredRequest) => MeteredResult) => {
    const seen: string[] = [];
    const metered: Metered = async (r) => {
      seen.push(r.attemptId);
      return answer(r);
    };
    return { metered, seen };
  };

  it("counts confirmed costs, and stops between attempts once the stop is reached", async () => {
    const g = guard((r) => settled(r.attemptId, 400));
    const run = limitedMetered(g.metered, { stopNano: 1_000, boundNano: HOLD + 10_000 });
    expect(run.stop()).toBeUndefined();
    await run.metered(request("a"));
    await run.metered(request("b"));
    expect(run.committedNano()).toBe(800);
    expect(run.stop()).toBeUndefined();
    await run.metered(request("c"));
    expect(run.committedNano()).toBe(1_200);
    expect(run.stop()).toBe("run-stop");
    // The stop does not refuse a request: it is for the caller to ask between attempts.
    expect(await run.metered(request("d"))).toMatchObject({ ok: true });
  });

  it("refuses a request whose full hold would pass the bound, without asking the guard", async () => {
    const g = guard((r) => settled(r.attemptId, 400));
    const run = limitedMetered(g.metered, { stopNano: 1, boundNano: HOLD + 500 });
    expect(await run.metered(request("a"))).toMatchObject({ ok: true });
    expect(await run.metered(request("b"))).toMatchObject({ ok: true });
    // 800 committed: one more hold would pass the bound.
    expect(await run.metered(request("c"))).toEqual({ ok: false, attemptId: "c", sent: false, reason: "run-bound" });
    expect(g.seen).toEqual(["a", "b"]);
    expect(run.committedNano()).toBe(800);
    // A request with a larger output limit has a larger hold, and is weighed by its own.
    const big = limitedMetered(guard((r) => settled(r.attemptId, 1)).metered, { stopNano: 1, boundNano: HOLD });
    expect(await big.metered(request("x", 2_000))).toMatchObject({ ok: false, reason: "run-bound" });
    expect(await big.metered(request("y", 1_000))).toMatchObject({ ok: true });
  });

  it("keeps the full hold for a cost that was not confirmed or an outcome that is unknown", async () => {
    const unsettled = limitedMetered(guard((r) => ({ ...settled(r.attemptId, 400), settled: false } as MeteredResult)).metered, { stopNano: 1, boundNano: 3 * HOLD });
    await unsettled.metered(request("a"));
    expect(unsettled.committedNano()).toBe(HOLD);
    const unknown = limitedMetered(guard((r) => ({ ok: false, attemptId: r.attemptId, sent: true, reason: "outcome-unknown" })).metered, { stopNano: 1, boundNano: 3 * HOLD });
    await unknown.metered(request("a"));
    await unknown.metered(request("b"));
    expect(unknown.committedNano()).toBe(2 * HOLD);
    // With two holds kept, a third no longer fits under three holds less one.
    const tight = limitedMetered(guard((r) => ({ ok: false, attemptId: r.attemptId, sent: true, reason: "outcome-unknown" })).metered, { stopNano: 1, boundNano: 3 * HOLD - 1 });
    await tight.metered(request("a"));
    await tight.metered(request("b"));
    expect(await tight.metered(request("c"))).toMatchObject({ ok: false, sent: false, reason: "run-bound" });
  });

  it("counts nothing for a request the guard itself refused", async () => {
    const g = guard((r) => ({ ok: false, attemptId: r.attemptId, sent: false, reason: "duplicate-attempt" }));
    const run = limitedMetered(g.metered, { stopNano: 1, boundNano: HOLD });
    expect(await run.metered(request("a"))).toMatchObject({ ok: false, reason: "duplicate-attempt" });
    expect(await run.metered(request("b"))).toMatchObject({ ok: false, reason: "duplicate-attempt" });
    expect(run.committedNano()).toBe(0);
    expect(g.seen).toEqual(["a", "b"]);
  });
});

describe("the scale run's settings", () => {
  it("are a hundred different one-line themes, in a fixed order, under plain ids", () => {
    expect(SCALE_THEMES).toHaveLength(100);
    expect(new Set(SCALE_THEMES.map((t) => t.toLowerCase())).size).toBe(100);
    for (const theme of SCALE_THEMES) {
      expect(theme, theme).toMatch(/^an? [a-z][a-z' -]+$/);
      expect(theme.length, theme).toBeLessThanOrEqual(80);
    }
    const attempts = scaleAttempts();
    expect(attempts.map((a) => a.id).slice(0, 3)).toEqual(["scale-001", "scale-002", "scale-003"]);
    expect(attempts.at(-1)).toEqual({ id: "scale-100", theme: "an umbrella factory in the week of the first rains" });
    expect(new Set(attempts.map((a) => a.id)).size).toBe(100);
    for (const a of attempts) expect(a.id).toMatch(ATTEMPT_ID);
    // No two themes begin with the same place.
    const places = SCALE_THEMES.map((t) => t.split(/ (?:on|during|cut off|stopped|moored|in|at|before|turned) /)[0]!);
    expect(new Set(places).size).toBe(100);
  });

  it("names its two limits", () => {
    expect([SCALE_STOP_ENV, SCALE_BOUND_ENV]).toEqual(["SCALE_RUN_STOP_USD", "SCALE_RUN_BOUND_USD"]);
  });
});
