import { ANSWER_OUTPUT_TOKENS } from "../agents/suspect-turn";
import { absoluteWorstNano } from "../spend/pricing";
import type { EnvelopeTotals } from "../spend/store";

/**
 * Whether the envelope admits a new request: the one rule the deployed server and the
 * operator's check both use for "is the model on?". The spend guard checks again at every
 * request; this only decides what a visitor is told and how a new game starts.
 */

/** The most one request can hold: an answer's worst case. With less room than this, none can be sent. */
export const ONE_REQUEST_NANO = absoluteWorstNano(ANSWER_OUTPUT_TOKENS);

/**
 * Why the envelope admits no new request, or null when it has room for one. The limit in force
 * is the smaller of the configured one and the one fixed when the envelope was made.
 */
export function envelopeClosed(totals: EnvelopeTotals, configuredNano: number, fixedNano: number): "suspended" | "not-authorized" | "no-room" | null {
  if (totals.suspended !== null) return "suspended";
  if (totals.paidAllowed === null) return "not-authorized";
  if (roomNano(totals, configuredNano, fixedNano) < ONE_REQUEST_NANO) return "no-room";
  return null;
}

export function roomNano(totals: EnvelopeTotals, configuredNano: number, fixedNano: number): number {
  return Math.min(configuredNano, fixedNano) - totals.committedNano;
}

