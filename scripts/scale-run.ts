/**
 * The scale run: write a case for each of a hundred settings, and let the detective play the accepted ones, up to fifty games.
 * 规模运行：为一百个场景各写一份案件，通过检查的由侦探去破，最多五十局。
 *
 *   npm run scale -- --plan                 say exactly what a run would send now; sends nothing
 *   npm run scale -- --first 10 --plan      the same, for the first ten settings only
 *   npm run scale -- --first 10             run the first ten (needs the two limits and `npm run spend -- allow-paid "..."`)
 *   npm run scale                           run the whole list
 *
 * It is the pilot at a larger size: the same code writes, plays, saves every reply as it
 * arrives, and rebuilds every total from the saved replies and the spend store (see
 * src/writer/pilot.ts). Three things are added for a run this long:
 *
 *  - Two limits in dollars, set by the person who starts the run, with no default for either:
 *    SCALE_RUN_STOP_USD and SCALE_RUN_BOUND_USD (see src/writer/run-limits.ts). The stop is
 *    the planned size: once this run's committed spend reaches it, no further attempt is
 *    started. The bound is the hard limit: no request is sent if this run's committed spend
 *    plus that request's full hold would pass it.
 *  - "--first N" runs the list in stages: settings 1 to N. A later, larger N goes on from
 *    where the last run ended, because a request id is sent once, ever.
 *  - The settings are fixed in src/writer/scale-themes.ts, in order.
 *  - At most fifty games are started, ever, across runs and stages, counting any that were
 *    interrupted. A case written after that is saved and not played. There is no "--game N":
 *    a second game of a case would be a game more.
 *
 * It uses the "local" envelope only. Whether it may run at all is a person's decision, made
 * by authorizing paid requests and setting the two limits; nothing in this file grants either.
 */
import { createRuntime } from "../src/runtime";
import type { PilotConfig } from "../src/writer/pilot";
import { pilotCli } from "../src/writer/pilot-cli";
import { SCALE_BOUND_ENV, SCALE_MAX_GAMES, SCALE_STOP_ENV, scaleAttempts } from "../src/writer/scale-themes";

const config: Omit<PilotConfig, "game"> = {
  attempts: scaleAttempts(),
  suspects: 20,
  rooms: 6,
  dir: "cases/generated",
  // The same room to wander as the pilot had: solved games took 6 to 9 turns.
  maxTurns: 16,
};

process.exit(
  await pilotCli(process.argv.slice(2), {
    config,
    envelope: "local",
    runtime: () => createRuntime(process.env),
    print: (line) => console.log(line),
    allowFirst: true,
    allowGame: false,
    maxGames: SCALE_MAX_GAMES,
    limits: { env: process.env, stop: SCALE_STOP_ENV, bound: SCALE_BOUND_ENV },
  }),
);
