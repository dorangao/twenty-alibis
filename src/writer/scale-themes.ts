/**
 * The settings of the scale run: one line each, where and when.
 *
 * A hundred different places, each a building with rooms and a night on which something is
 * happening to it. They are written by hand so that no two cases start from the same place:
 * the writer repeats what it is shown, so variety has to come from here. A theme is all the
 * model is told about a case before it writes one; none of them names a real place.
 *
 * The order is the order of the run, and an attempt's id is its place in this list. Do not
 * reorder or edit a line once the run has begun: the id of a request is sent once, ever, and
 * a saved reply must still belong to the theme it was written for.
 */
export const SCALE_THEMES: readonly string[] = [
  "a salt works on the night the evaporation pans are fired",
  "a clockmakers' guild hall on the eve of its centenary",
  "a ferry terminal during a fog that has stopped every boat",
  "a puppet theatre on the night before a tour",
  "a mountain monastery guesthouse cut off by a washed-out bridge",
  "a seed bank during a week of power rationing",
  "a paper mill on the last shift before it closes for good",
  "a botanical conservatory on the night of a rare bloom",
  "a newspaper printing house on election night",
  "a silk-weaving workshop on the eve of a wedding order",
  "a canal lock-keeper's inn during a flood warning",
  "a desert caravan lodge during a sandstorm",
  "a whaling museum on the night of a donors' dinner",
  "a hilltop radio station during an ice storm",
  "a porcelain works on the night of a great firing",
  "a boarding school on the first night of the winter holidays",
  "a racing stable on the eve of the season's biggest race",
  "a planetarium on the night of an eclipse",
  "a shipyard office on the eve of a launch",
  "a hot-spring inn during a typhoon",
  "an opera house during a dress rehearsal",
  "a brewery on the night the first barrels are tapped",
  "a map library on the eve of a boundary hearing",
  "a circus's winter quarters during a blizzard",
  "a tidal mill cut off by a spring tide",
  "a perfume house on the night a new scent is judged",
  "a chess club on the last night of a tournament",
  "a border customs house during a strike",
  "a beekeepers' farmhouse on the night the hives are moved",
  "a cable-car station stopped by high wind",
  "a film studio on the last night of a shoot",
  "a pearl divers' cooperative on the night of the season's count",
  "a mountain weather station during a week of whiteout",
  "an auction house on the eve of a sale",
  "a houseboat hotel moored during a lock closure",
  "a tannery on the night before an inspector's visit",
  "a bell foundry on the night a great bell is cast",
  "a night market's storehouse during a blackout",
  "a ski lodge during an avalanche closure",
  "a tea house on a pilgrim road during the first snow",
  "an ice-cutting camp on a frozen lake",
  "a toy factory on the night before the holiday shipment",
  "a coastal lifeboat station during a gale",
  "a spice warehouse on the night a ship is unloaded",
  "a shipping company's archive on the eve of an audit",
  "a provincial museum on the night a loan exhibition arrives",
  "a cliffside sanatorium during a landslip",
  "a coaching inn on a mail road during a thaw flood",
  "a university laboratory during a holiday shutdown",
  "a fish market's ice house before dawn",
  "an olive press on the last night of the pressing",
  "a carpet-weaving house on the night a great carpet is cut from the loom",
  "a forest fire lookout station during a dry storm",
  "a telegraph office at a desert junction during a line failure",
  "a dye works on the night the river runs low",
  "a grain elevator during harvest week",
  "a hospital ship at anchor during quarantine",
  "a sugar refinery on the last night of the crush",
  "a watch factory on the eve of a patent hearing",
  "a cathedral workshop during the restoration of a great window",
  "a zoo's night house during a keepers' strike",
  "a river dam's control house during a release of water",
  "a slate quarry office on the night before a blast",
  "an island research station on the night the supply boat fails to come",
  "a tram depot on the last night of the old line",
  "a riverside laundry works during a water shortage",
  "a mushroom farm in old railway tunnels during an inspection",
  "a conservatory of music on the night before final examinations",
  "a hunting lodge on the first night of the season",
  "an antiquarian bookshop on the eve of a house clearance",
  "an ink makers' workshop on the night the soot is pressed",
  "a ropewalk on the eve of a navy order",
  "a stone-carvers' yard during a hard frost",
  "a railway signal school during a night exercise",
  "a mint on the night new coins are struck",
  "a jade-carving workshop on the eve of an exhibition",
  "a harbour pilot station during a week of storms",
  "a wax museum on the night before its reopening",
  "a distillery on the night of the excise count",
  "a village school turned polling station on the eve of a vote",
  "a courier relay inn on a mountain pass during a road closure",
  "a fishing lodge on a salmon river during a spate",
  "an embroidery academy on the night before a judging",
  "an aquarium during a pump failure",
  "an oasis date-packing house during the harvest",
  "a calligraphy school on the night a master's scroll is unveiled",
  "a mountain cheese dairy at the end of the summer pasture",
  "a seaside pier theatre on the last night of the season",
  "a cold-storage warehouse at a fishing port during a power cut",
  "a balloon works on the eve of a first flight",
  "a riverside tavern during a regatta",
  "a locksmiths' college on the night of a master's examination",
  "a lacquer workshop during the rainy season",
  "a mountain rescue post during a search",
  "a pumping station on reclaimed land during a breach of the dike",
  "a kite makers' hall on the eve of a festival",
  "a bathhouse in an old quarter on the night before its sale",
  "a model railway society's clubhouse on the eve of its exhibition",
  "a herbal dispensary on the night the year's ledgers are closed",
  "an umbrella factory in the week of the first rains",
];

/** The most games the scale run may start, ever, across runs and stages. A hundred cases may be written; fifty may be played. */
export const SCALE_MAX_GAMES = 50;

/** The names the operator gives the scale run's two limits under. Neither has a default: see run-limits.ts. */
export const SCALE_STOP_ENV = "SCALE_RUN_STOP_USD";
export const SCALE_BOUND_ENV = "SCALE_RUN_BOUND_USD";

/** The attempts of the scale run: "scale-001" to "scale-100", one for each theme, in order. */
export const scaleAttempts = (): { id: string; theme: string }[] => SCALE_THEMES.map((theme, i) => ({ id: `scale-${String(i + 1).padStart(3, "0")}`, theme }));
