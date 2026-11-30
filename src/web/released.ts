import type { Case } from "../case/schema";
import { compilePlot } from "../writer/compile";
import { lighthousePeople, lighthouseSkeleton } from "../writer/fixtures/lighthouse";

/**
 * The lighthouse case as a file in `cases/released/`: the handwritten 20-person plot, put
 * together by the same code that puts a generated plot together.
 *
 * It is released as a file, like any case that is added to the deployed game, so the path a
 * released case takes (a file beside the function, read and put through the gate when the
 * server starts) is the path this one takes too. A test checks that the file in the
 * repository is exactly this text, so the file cannot drift from the plot it is made of.
 *
 * Its answer is public already: the replay that ships with the page plays it to the end.
 */
export const RELEASED_LIGHTHOUSE = "cases/released/lighthouse.json";

/**
 * Every file in `cases/released/`, in the order the library lists them. Releasing a case is a
 * person's decision: a test fails while the folder holds anything not named here.
 *
 * Besides the lighthouse, ten generated cases: of the 48 that the self-play detective solved,
 * these ten were shortlisted and approved for release. Each is the case as the writer made it,
 * with nothing of the run around it; one Chinese motive was corrected to say what the English
 * says.
 */
export const RELEASED_FILES = [
  "lighthouse.json",
  "scale-015.json",
  "scale-020.json",
  "scale-023.json",
  "scale-029.json",
  "scale-034.json",
  "scale-039.json",
  "scale-046.json",
  "scale-049.json",
  "scale-050.json",
  "scale-052.json",
] as const;

/** The ids of the released cases, in the library's order. */
export const RELEASED_IDS = RELEASED_FILES.map((name) => name.replace(/\.json$/, ""));

export function lighthouseCase(): Case {
  const built = compilePlot("lighthouse", lighthouseSkeleton, lighthousePeople);
  if (!built.ok) throw new Error(`the lighthouse plot does not compile: ${built.problems.join("; ")}`);
  return built.case;
}

/** The text of the released file. */
export const lighthouseFileText = (): string => `${JSON.stringify(lighthouseCase(), null, 2)}\n`;
