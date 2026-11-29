import type { Metered } from "../metered";
import { absoluteWorstNano } from "../spend/pricing";

/**
 * Two limits on one run, given in dollars by the person who starts it.
 *
 * A long run sends many requests one after another. The spend guard already bounds each
 * request and the whole envelope; these two bound the run itself, and neither has a default.
 *
 *  - The bound is the hard one. Before a request is sent, the run's committed spend so far
 *    plus that request's full hold must not pass it; otherwise the request is refused here,
 *    before it reaches the spend guard, so its id is not used up. Committed means confirmed
 *    cost, plus the full hold of any request whose cost was not confirmed. What a request
 *    will be billed is not known before it is sent (the API limits output, not billed input),
 *    so the full hold is the only figure that can bound it.
 *  - The stop is the planned size of the run. It is looked at between attempts: once the
 *    run's committed spend has reached it, no further attempt is started. It never ends an
 *    attempt that has begun, so a run ends a little past its stop. Only the bound can end an
 *    attempt half way, and it will if the attempt needs more than the room left under it.
 *
 * Both count this run only: a second run starts its count at zero. What every run together
 * may spend is the envelope's limit, kept by the spend guard.
 */
export interface RunLimits {
  stopNano: number;
  boundNano: number;
}

export type ReadLimits = { ok: true; limits: RunLimits | null } | { ok: false; why: [en: string, zh: string] };

/**
 * A dollar amount as a person types it, read to whole nanodollars exactly: up to six digits
 * of dollars, at most one point, up to nine decimals, no sign, no exponent. Anything finer
 * than a nanodollar, anything too large to count exactly, and zero are refused: an amount
 * that cannot be held as typed must not become a different limit, or no limit.
 */
const DOLLARS = /^(\d{1,6})?(?:\.(\d{0,9}))?$/;
export function dollarsToNano(text: string): number | null {
  const match = DOLLARS.exec(text);
  if (!match || (match[1] === undefined && !match[2])) return null;
  const nano = Number(match[1] ?? "0") * 1_000_000_000 + Number((match[2] ?? "").padEnd(9, "0"));
  return Number.isSafeInteger(nano) && nano > 0 ? nano : null;
}

/** The two limits, read from the environment. `null` when neither is set: a plan may still be printed, a run may not start. */
export function readRunLimits(env: Record<string, string | undefined>, names: { stop: string; bound: string }): ReadLimits {
  const [stop, bound] = [env[names.stop], env[names.bound]];
  if (stop === undefined && bound === undefined) return { ok: true, limits: null };
  for (const [name, value] of [
    [names.stop, stop],
    [names.bound, bound],
  ] as const) {
    if (value === undefined) return { ok: false, why: [`${name} is not set; both limits are needed`, `没有设定 ${name}；两个限额都需要`] };
    if (dollarsToNano(value) === null)
      return {
        ok: false,
        why: [
          `${name} must be a dollar amount above zero with at most six digits of dollars and nine decimals, such as 0.5, not "${value.length > 40 ? `${value.slice(0, 40)}…` : value}"`,
          `${name} 必须是大于零的美元金额，整数部分最多六位、小数最多九位，例如 0.5，而不是 "${value.length > 40 ? `${value.slice(0, 40)}…` : value}"`,
        ],
      };
  }
  const limits = { stopNano: dollarsToNano(stop!)!, boundNano: dollarsToNano(bound!)! };
  if (limits.boundNano < limits.stopNano) return { ok: false, why: [`${names.bound} is below ${names.stop}`, `${names.bound} 小于 ${names.stop}`] };
  return { ok: true, limits };
}

export interface LimitedMetered {
  /** The same requests, each admitted only while the bound allows its full hold. */
  metered: Metered;
  /** What this run has committed so far: confirmed costs, plus the full hold of anything unconfirmed. */
  committedNano(): number;
  /** "run-stop" once the committed spend has reached the stop. Asked between attempts. */
  stop(): string | undefined;
}

/** Put a run's two limits in front of the spend guard. */
export function limitedMetered(metered: Metered, limits: RunLimits): LimitedMetered {
  let committed = 0;
  return {
    committedNano: () => committed,
    stop: () => (committed >= limits.stopNano ? "run-stop" : undefined),
    metered: async (request) => {
      const hold = absoluteWorstNano(request.maxOutputTokens);
      // Refused here, not by the guard: nothing is reserved and the request's id is still unused.
      if (committed + hold > limits.boundNano) return { ok: false, attemptId: request.attemptId, sent: false, reason: "run-bound" };
      // Counted as held while it is out. Requests of a run go one at a time, but nothing here depends on that.
      committed += hold;
      // If the guard ever threw, the outcome would be unknown and the hold stays counted.
      const result = await metered(request);
      if (result.ok) committed += (result.settled ? result.costNano : hold) - hold;
      else if (!result.sent) committed -= hold;
      // Sent with an unknown outcome: the full hold stays counted, as it stays charged.
      return result;
    },
  };
}
