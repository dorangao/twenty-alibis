/**
 * How the library shows each case it knows: who wrote it, and for a case Muse Ember wrote,
 * in how many turns the self-play detective solved it in the scale run (from its saved game).
 * The library lists cases in this order: two handwritten, then the ten written by Muse Ember,
 * the three that read best first. A case not named here (one on an author's own machine) is
 * shown after these, on a shelf of its own, with no author and no count.
 */
export const SHELF: readonly { id: string; by: "hand" | "model"; solvedIn?: number }[] = [
  { id: "archive-pass", by: "hand" },
  { id: "lighthouse", by: "hand" },
  { id: "scale-039", by: "model", solvedIn: 8 },
  { id: "scale-050", by: "model", solvedIn: 10 },
  { id: "scale-029", by: "model", solvedIn: 8 },
  { id: "scale-034", by: "model", solvedIn: 7 },
  { id: "scale-052", by: "model", solvedIn: 8 },
  { id: "scale-023", by: "model", solvedIn: 7 },
  { id: "scale-015", by: "model", solvedIn: 9 },
  { id: "scale-020", by: "model", solvedIn: 9 },
  { id: "scale-046", by: "model", solvedIn: 10 },
  { id: "scale-049", by: "model", solvedIn: 8 },
];
